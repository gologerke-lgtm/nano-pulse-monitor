'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseProcNetDev, NetworkMonitor } = require('../src/net-monitor');

const SAMPLE_1 = [
  'Inter-|   Receive                                                |  Transmit',
  ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
  '    lo: 1000000    1000    0    0    0     0          0         0  1000000    1000    0    0    0     0       0          0',
  '  eth0: 2048000    2000    1    0    0     0          0         0  1024000    1500    0    0    0     0       0          0',
].join('\n');

const SAMPLE_2 = [
  'Inter-|   Receive                                                |  Transmit',
  ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
  '    lo: 2000000    2000    0    0    0     0          0         0  2000000    2000    0    0    0     0       0          0',
  '  eth0: 2560000    2500    1    0    0     0          0         0  1280000    1800    0    0    0     0       0          0',
].join('\n');

test('parseProcNetDev extracts interface byte and error counters', () => {
  const parsed = parseProcNetDev(SAMPLE_1);
  assert.equal(parsed.size, 2);
  assert.equal(parsed.get('eth0').rxBytes, 2048000);
  assert.equal(parsed.get('eth0').txBytes, 1024000);
  assert.equal(parsed.get('eth0').rxErrors, 1);
});

test('NetworkMonitor computes RX/TX KB/s deltas and excludes loopback by default', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nano-pulse-net-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const procFile = path.join(tmpDir, 'dev');
  fs.writeFileSync(procFile, SAMPLE_1);

  const netMon = new NetworkMonitor({ procPath: procFile });
  const first = netMon.sample();
  assert.equal(first.interfaces.length, 1);
  assert.equal(first.interfaces[0].name, 'eth0');
  assert.equal(first.totalRxKBps, 0);

  await new Promise((resolve) => setTimeout(resolve, 100));
  fs.writeFileSync(procFile, SAMPLE_2);

  const second = netMon.sample();
  assert.ok(second.totalRxKBps > 0, 'expected positive RX KB/s');
  assert.ok(second.totalTxKBps > 0, 'expected positive TX KB/s');
  assert.equal(second.interfaces[0].name, 'eth0');
});
