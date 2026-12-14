const test = require('node:test');
const assert = require('node:assert/strict');
const { createPulseServer } = require('../src/app');

test('PulseMonitor emits telemetry, serves /health, and streams /events via SSE', async () => {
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

  const ac = new AbortController();
  const sseRes = await fetch(`http://127.0.0.1:${port}/events`, { signal: ac.signal });
  assert.equal(sseRes.headers.get('content-type'), 'text/event-stream');

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (!buffer.includes('data: ')) {
    const { value } = await reader.read();
    buffer += decoder.decode(value, { stream: true });
  }
  ac.abort();

  const dataLine = buffer.split('\n').find((line) => line.startsWith('data: '));
  const parsed = JSON.parse(dataLine.slice(6));
  assert.equal(parsed.process.pid, process.pid);

  monitor.stop();
  await new Promise((resolve) => server.close(resolve));
});
