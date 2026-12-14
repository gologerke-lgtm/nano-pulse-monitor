const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

test('Serves live telemetry snapshot, event-loop lag, and HTML UI', async () => {
  const server = createApp();
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const snap = await fetch(`${base}/api/snapshot`).then((r) => r.json());
    assert.equal(typeof snap.cpuPct, 'number');
    assert.ok(snap.memTotalMb > 0);
    assert.equal(typeof snap.processRssMb, 'number');
    assert.equal(typeof snap.eventLoopLag.p99Ms, 'number');

    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
  } finally {
    server.close();
  }
});

test('Records bounded ring-buffer history and exposes Prometheus /metrics', async () => {
  const server = createApp({ historyCapacity: 2 });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fetch(`${base}/api/snapshot`);
    await fetch(`${base}/api/snapshot`);
    await fetch(`${base}/api/snapshot`);

    const hist = await fetch(`${base}/api/history`).then((r) => r.json());
    assert.equal(hist.count, 2);

    const prom = await fetch(`${base}/metrics`).then((r) => r.text());
    assert.match(prom, /nano_pulse_cpu_usage_percent/);
    assert.match(prom, /nano_pulse_event_loop_p99_milliseconds/);
  } finally {
    server.close();
  }
});

test('Fires threshold alerts with cooldown deduplication', async () => {
  const fired = [];
  const server = createApp({
    alerts: { memPctMax: 0.1, cpuPctMax: 1000, loopP99MaxMs: 100_000, cooldownMs: 60_000 },
    onAlert: (a) => fired.push(a)
  });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fetch(`${base}/api/snapshot`);
    await fetch(`${base}/api/snapshot`);

    assert.equal(fired.length, 1);
    assert.equal(fired[0].metric, 'memPct');

    const alertsResp = await fetch(`${base}/api/alerts`).then((r) => r.json());
    assert.equal(alertsResp.alerts.length, 1);
  } finally {
    server.close();
  }
});

test('Enforces nano-shield security headers and per-IP rate limiting', async () => {
  const server = createApp({ rateLimitMax: 2, rateLimitWindowMs: 10_000 });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r1 = await fetch(`${base}/health`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r1.headers.get('x-frame-options'), 'DENY');
    assert.equal(r1.headers.get('x-ratelimit-remaining'), '1');

    const r2 = await fetch(`${base}/health`);
    assert.equal(r2.status, 200);

    const r3 = await fetch(`${base}/health`);
    assert.equal(r3.status, 429);
  } finally {
    server.close();
  }
});
