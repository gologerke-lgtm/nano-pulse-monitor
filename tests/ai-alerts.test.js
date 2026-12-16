const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { LatencyAlertManager } = require('../src/ai-alerts');

test('LatencyAlertManager triggers on spike, respects cooldown, and resolves on recovery', async () => {
  const notifications = [];
  const receivedWebhooks = [];

  const webhookServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      receivedWebhooks.push(JSON.parse(raw));
      res.writeHead(200);
      res.end('ok');
    });
  });

  await new Promise((r) => webhookServer.listen(0, '127.0.0.1', r));
  const port = webhookServer.address().port;

  try {
    const mgr = new LatencyAlertManager({
      thresholdMs: 500,
      cooldownMs: 30000,
      webhookUrl: `http://127.0.0.1:${port}/hook`,
      notifier: (title, msg) => notifications.push({ title, msg }),
    });

    // 1. Spike above 500ms -> TRIGGERED
    const ev1 = mgr.evaluate([{ id: 'openai-astra', name: 'OpenAI', status: 'UP', ttfbMs: 850 }], 1000);
    assert.equal(ev1.length, 1);
    assert.equal(ev1[0].type, 'TRIGGERED');
    assert.equal(notifications.length, 1);

    // 2. Repeated spike within 30s cooldown -> suppressed
    const ev2 = mgr.evaluate([{ id: 'openai-astra', name: 'OpenAI', status: 'UP', ttfbMs: 920 }], 5000);
    assert.equal(ev2.length, 0);

    // 3. Recovery below 500ms -> RESOLVED immediately
    const ev3 = mgr.evaluate([{ id: 'openai-astra', name: 'OpenAI', status: 'UP', ttfbMs: 240 }], 10000);
    assert.equal(ev3.length, 1);
    assert.equal(ev3[0].type, 'RESOLVED');

    await new Promise((r) => setTimeout(r, 80));
    assert.equal(receivedWebhooks.length, 2);
    assert.equal(receivedWebhooks[0].type, 'TRIGGERED');
    assert.equal(receivedWebhooks[1].type, 'RESOLVED');
  } finally {
    webhookServer.close();
  }
});
