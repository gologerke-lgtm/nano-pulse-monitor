const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { probeAllModels, clearHistory } = require('../src/ai-probe');

test('probeAllModels tracks rolling latency history and min/avg/max stats', async () => {
  clearHistory();

  const fastServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  const slowServer = http.createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
    }, 35);
  });

  await new Promise((r) => fastServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => slowServer.listen(0, '127.0.0.1', r));

  const fastPort = fastServer.address().port;
  const slowPort = slowServer.address().port;

  const targets = [
    { id: 'slow-model', name: 'Slow Model', url: `http://127.0.0.1:${slowPort}/v1/models` },
    { id: 'fast-model', name: 'Fast Model', url: `http://127.0.0.1:${fastPort}/v1/models` },
  ];

  try {
    await probeAllModels(targets);
    const secondReport = await probeAllModels(targets);

    assert.equal(secondReport.models.length, 2);
    assert.equal(secondReport.fastest, 'Fast Model');

    const fastResult = secondReport.models[1];
    assert.equal(fastResult.status, 'UP');
    assert.equal(fastResult.samples.length, 2);
    assert.ok(fastResult.minMs <= fastResult.avgMs);
    assert.ok(fastResult.avgMs <= fastResult.maxMs);
  } finally {
    fastServer.close();
    slowServer.close();
  }
});
