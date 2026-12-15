'use strict';

const fs = require('node:fs');
const os = require('node:os');
const { performance } = require('node:perf_hooks');

function parseProcNetDev(raw) {
  const result = new Map();
  const lines = String(raw).split('\n');

  for (let i = 2; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const iface = line.slice(0, colonIdx).trim();
    const cols = line.slice(colonIdx + 1).trim().split(/\s+/).map(Number);
    if (cols.length < 16 || cols.some((n) => Number.isNaN(n))) continue;

    result.set(iface, {
      rxBytes: cols[0],
      rxPackets: cols[1],
      rxErrors: cols[2],
      rxDrops: cols[3],
      txBytes: cols[8],
      txPackets: cols[9],
      txErrors: cols[10],
      txDrops: cols[11],
    });
  }

  return result;
}

class NetworkMonitor {
  constructor(options = {}) {
    this.procPath = options.procPath || '/proc/net/dev';
    this.includeLoopback = Boolean(options.includeLoopback);
    this.interfacesFilter = Array.isArray(options.interfaces) && options.interfaces.length > 0
      ? new Set(options.interfaces)
      : null;
    this.prevCounters = null;
    this.prevTimestampMs = null;
  }

  #readCounters() {
    if (fs.existsSync(this.procPath)) {
      const raw = fs.readFileSync(this.procPath, 'utf8');
      return parseProcNetDev(raw);
    }
    const fallback = new Map();
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
      fallback.set(name, {
        rxBytes: 0,
        rxPackets: 0,
        rxErrors: 0,
        rxDrops: 0,
        txBytes: 0,
        txPackets: 0,
        txErrors: 0,
        txDrops: 0,
      });
    }
    return fallback;
  }

  sample() {
    const nowMs = performance.now();
    const current = this.#readCounters();
    const elapsedSec = this.prevTimestampMs !== null
      ? Math.max((nowMs - this.prevTimestampMs) / 1000, 0.001)
      : 0;

    const interfaces = [];
    let totalRxKBps = 0;
    let totalTxKBps = 0;

    for (const [name, stats] of current.entries()) {
      if (!this.includeLoopback && name === 'lo') continue;
      if (this.interfacesFilter && !this.interfacesFilter.has(name)) continue;

      let rxKBps = 0;
      let txKBps = 0;

      if (this.prevCounters && this.prevCounters.has(name) && elapsedSec > 0) {
        const prev = this.prevCounters.get(name);
        const rxDelta = Math.max(0, stats.rxBytes - prev.rxBytes);
        const txDelta = Math.max(0, stats.txBytes - prev.txBytes);
        rxKBps = Number(((rxDelta / 1024) / elapsedSec).toFixed(2));
        txKBps = Number(((txDelta / 1024) / elapsedSec).toFixed(2));
      }

      totalRxKBps += rxKBps;
      totalTxKBps += txKBps;

      interfaces.push({
        name,
        rxKBps,
        txKBps,
        rxMbTotal: Number((stats.rxBytes / (1024 * 1024)).toFixed(2)),
        txMbTotal: Number((stats.txBytes / (1024 * 1024)).toFixed(2)),
        rxErrors: stats.rxErrors,
        txErrors: stats.txErrors,
      });
    }

    this.prevCounters = current;
    this.prevTimestampMs = nowMs;

    return {
      totalRxKBps: Number(totalRxKBps.toFixed(2)),
      totalTxKBps: Number(totalTxKBps.toFixed(2)),
      interfaces,
    };
  }
}

module.exports = { parseProcNetDev, NetworkMonitor };
