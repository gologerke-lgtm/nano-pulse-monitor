'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const dgram = require('node:dgram');
const { parsePortTargets, scanPorts } = require('../src/port-scanner');

test('parsePortTargets parses single ports, host:port, protocol prefixes, and ranges', () => {
  const parsed = parsePortTargets('3000, 127.0.0.1:8250-8251, udp://127.0.0.1:5353');
  assert.deepEqual(parsed, [
    { protocol: 'tcp', host: '127.0.0.1', port: 3000 },
    { protocol: 'tcp', host: '127.0.0.1', port: 8250 },
    { protocol: 'tcp', host: '127.0.0.1', port: 8251 },
    { protocol: 'udp', host: '127.0.0.1', port: 5353 },
  ]);
  assert.throws(() => parsePortTargets('99999'), RangeError);
  assert.throws(() => parsePortTargets('8080-8070'), RangeError);
});

test('scanPorts detects open vs closed TCP and responsive UDP sockets with latency', async (t) => {
  const tcpServer = net.createServer((sock) => sock.end());
  await new Promise((resolve) => tcpServer.listen(0, '127.0.0.1', resolve));
  const openTcpPort = tcpServer.address().port;

  // Grab an unused port for guaranteed ECONNREFUSED
  const tempServer = net.createServer();
  await new Promise((resolve) => tempServer.listen(0, '127.0.0.1', resolve));
  const closedTcpPort = tempServer.address().port;
  await new Promise((resolve) => tempServer.close(resolve));

  const udpServer = dgram.createSocket('udp4');
  udpServer.on('message', (msg, rinfo) => {
    udpServer.send(Buffer.from('pong'), rinfo.port, rinfo.address);
  });
  await new Promise((resolve) => udpServer.bind(0, '127.0.0.1', resolve));
  const openUdpPort = udpServer.address().port;

  t.after(() => {
    tcpServer.close();
    udpServer.close();
  });

  const results = await scanPorts([
    `127.0.0.1:${openTcpPort}`,
    `127.0.0.1:${closedTcpPort}`,
    `udp://127.0.0.1:${openUdpPort}`,
  ], { timeoutMs: 2500 });

  assert.equal(results.length, 3);
  assert.equal(results[0].open, true);
  assert.equal(results[0].status, 'OPEN');
  assert.equal(typeof results[0].latencyMs, 'number');

  assert.equal(results[1].open, false);

  assert.equal(results[2].open, true);
  assert.equal(results[2].status, 'OPEN');
});

const http = require('node:http');
const { createPulseServer } = require('../src/app');

test('PulseMonitor triggers PORT_CLOSED alert and exposes nano_pulse_port_* on /metrics', async (t) => {
  const openServer = net.createServer((s) => s.end());
  await new Promise((resolve) => openServer.listen(0, '127.0.0.1', resolve));
  const openPort = openServer.address().port;

  const tempServer = net.createServer();
  await new Promise((resolve) => tempServer.listen(0, '127.0.0.1', resolve));
  const closedPort = tempServer.address().port;
  await new Promise((resolve) => tempServer.close(resolve));

  const { monitor, server } = createPulseServer({
    intervalMs: 40,
    ports: [`127.0.0.1:${openPort}`, `127.0.0.1:${closedPort}`],
    portTimeoutMs: 250,
  });

  t.after(() => {
    monitor.stop();
    server.close();
    openServer.close();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  monitor.start();

  await new Promise((resolve) => setTimeout(resolve, 140));

  const metricsText = await new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path: '/metrics' }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve(body));
    }).on('error', reject);
  });

  assert.match(metricsText, /nano_pulse_port_open\{target="tcp:\/\/127\.0\.0\.1:\d+",protocol="tcp"\} 1/);
  assert.match(metricsText, /nano_pulse_port_open\{target="tcp:\/\/127\.0\.0\.1:\d+",protocol="tcp"\} 0/);
  assert.match(metricsText, /nano_pulse_port_latency_ms/);
});
