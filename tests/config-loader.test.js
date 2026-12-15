'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadConfigFile } = require('../src/config-loader');

test('loadConfigFile parses JSON and key-value config formats', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nano-pulse-cfg-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const jsonPath = path.join(tmpDir, 'pulse.json');
  fs.writeFileSync(jsonPath, JSON.stringify({
    port: 4000,
    intervalMs: 500,
    ports: ['3000', 'udp://127.0.0.1:5353'],
    ifaces: 'eth0,wlan0',
    pids: [101, 202],
  }));

  const jsonCfg = loadConfigFile(jsonPath);
  assert.equal(jsonCfg.port, 4000);
  assert.equal(jsonCfg.intervalMs, 500);
  assert.deepEqual(jsonCfg.ports, ['3000', 'udp://127.0.0.1:5353']);
  assert.deepEqual(jsonCfg.interfaces, ['eth0', 'wlan0']);
  assert.deepEqual(jsonCfg.pids, [101, 202]);

  const kvPath = path.join(tmpDir, 'pulse.conf');
  fs.writeFileSync(kvPath, `# comment
port = 4050
disks = /,/home
`);
  const kvCfg = loadConfigFile(kvPath);
  assert.equal(kvCfg.port, 4050);
  assert.deepEqual(kvCfg.diskPaths, ['/', '/home']);
});
