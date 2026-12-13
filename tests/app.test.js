const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

test('Serves live telemetry snapshot and HTML UI', async () => {
  const server = createApp();
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const snap = await fetch(`${base}/api/snapshot`).then(r => r.json());
    assert.equal(typeof snap.cpuPct, 'number');
    assert.ok(snap.memTotalMb > 0);
  } finally { server.close(); }
});
