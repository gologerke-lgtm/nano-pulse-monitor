'use strict';

const net = require('node:net');
const dgram = require('node:dgram');
const { performance } = require('node:perf_hooks');

function parsePortTargets(input) {
  if (!input) return [];
  const items = Array.isArray(input)
    ? input
    : String(input).split(',').map((s) => s.trim()).filter(Boolean);

  const targets = [];

  for (const raw of items) {
    if (typeof raw === 'object' && raw !== null) {
      targets.push({
        protocol: (raw.protocol || 'tcp').toLowerCase(),
        host: raw.host || '127.0.0.1',
        port: Number(raw.port),
      });
      continue;
    }

    let str = String(raw).trim();
    let protocol = 'tcp';
    const protoMatch = str.match(/^(tcp|udp):\/\/(.+)$/i);
    if (protoMatch) {
      protocol = protoMatch[1].toLowerCase();
      str = protoMatch[2];
    }

    let host = '127.0.0.1';
    let portPart = str;
    const colonIdx = str.lastIndexOf(':');
    if (colonIdx !== -1) {
      host = str.slice(0, colonIdx) || '127.0.0.1';
      portPart = str.slice(colonIdx + 1);
    }

    const rangeMatch = portPart.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end > 65535 || start > end) {
        throw new RangeError(`Invalid port range: ${portPart}`);
      }
      for (let p = start; p <= end; p += 1) {
        targets.push({ protocol, host, port: p });
      }
    } else {
      const port = Number(portPart);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new RangeError(`Invalid port target: ${raw}`);
      }
      targets.push({ protocol, host, port });
    }
  }

  return targets;
}

function probeTcpPort(host, port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (open, status, error = null) => {
      if (settled) return;
      settled = true;
      const latencyMs = Number((performance.now() - start).toFixed(2));
      socket.destroy();
      resolve({
        target: `tcp://${host}:${port}`,
        protocol: 'tcp',
        host,
        port,
        open,
        status,
        latencyMs,
        ...(error ? { error } : {}),
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true, 'OPEN'));
    socket.once('timeout', () => finish(false, 'TIMEOUT', 'Connection timed out'));
    socket.once('error', (err) => finish(false, err.code || 'CLOSED', err.message));

    socket.connect(port, host);
  });
}

function probeUdpPort(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const start = performance.now();
    const client = dgram.createSocket(net.isIPv6(host) ? 'udp6' : 'udp4');
    let settled = false;
    let timer = null;

    const finish = (open, status, error = null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      const latencyMs = Number((performance.now() - start).toFixed(2));
      try {
        client.close();
      } catch (_) {
        // Ignore already-closed socket
      }
      resolve({
        target: `udp://${host}:${port}`,
        protocol: 'udp',
        host,
        port,
        open,
        status,
        latencyMs,
        ...(error ? { error } : {}),
      });
    };

    client.once('error', (err) => {
      finish(false, err.code || 'CLOSED', err.message);
    });

    client.once('message', () => {
      finish(true, 'OPEN');
    });

    timer = setTimeout(() => {
      // UDP is connectionless; lack of ICMP port unreachable within window indicates open|filtered
      finish(true, 'OPEN|FILTERED');
    }, timeoutMs);

    const payload = Buffer.from('nano-pulse-ping');
    client.send(payload, port, host, (err) => {
      if (err) {
        finish(false, err.code || 'SEND_ERROR', err.message);
      }
    });
  });
}

async function scanPorts(targetsInput, options = {}) {
  const targets = parsePortTargets(targetsInput);
  if (targets.length === 0) return [];

  const timeoutMs = options.timeoutMs || 1000;
  const concurrency = Math.max(1, options.concurrency || 25);
  const results = new Array(targets.length);
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const t = targets[idx];
      results[idx] = t.protocol === 'udp'
        ? await probeUdpPort(t.host, t.port, options.udpTimeoutMs || Math.min(timeoutMs, 400))
        : await probeTcpPort(t.host, t.port, timeoutMs);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

module.exports = {
  parsePortTargets,
  probeTcpPort,
  probeUdpPort,
  scanPorts,
};
