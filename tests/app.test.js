const test = require('node:test');
const assert = require('node:assert/strict');
const { createPulseServer } = require('../src/app');

test('PulseMonitor emits telemetry and serves /health', async () => {
  const { monitor, server } = createPulseServer({ intervalMs: 100 });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  const sample = await new Promise((resolve) => {
    const off = monitor.onSample((snap) => {
      off();
      resolve(snap);
    });
    monitor.start();
  });

  assert.equal(typeof sample.system.memPercent, 'number');
  assert.equal(typeof sample.process.eventLoopP99Ms, 'number');

  const res = await fetch(`http://127.0.0.1:${port}/health`);
  const body = await res.json();
  assert.ok([200, 503].includes(res.status));
  assert.equal(body.process.pid, process.pid);

  monitor.stop();
  await new Promise((resolve) => server.close(resolve));
});
