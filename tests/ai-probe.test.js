const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { probeAllModels } = require('../src/ai-probe');

test('probeAllModels measures local HTTP endpoints and identifies fastest', async () => {
  const fastServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  const slowServer = http.createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
    }, 40);
  });

  await new Promise((r) => fastServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => slowServer.listen(0, '127.0.0.1', r));

  const fastPort = fastServer.address().port;
  const slowPort = slowServer.address().port;

  try {
    const report = await probeAllModels([
      { id: 'slow-model', name: 'Slow Model', url: `http://127.0.0.1:${slowPort}/v1/models` },
      { id: 'fast-model', name: 'Fast Model', url: `http://127.0.0.1:${fastPort}/v1/models` },
    ]);

    assert.equal(report.models.length, 2);
    assert.equal(report.fastest, 'Fast Model');
    assert.equal(report.models[0].status, 'UP');
    assert.equal(report.models[1].status, 'UP');
    assert.ok(typeof report.models[1].ttfbMs === 'number');
  } finally {
    fastServer.close();
    slowServer.close();
  }
});
