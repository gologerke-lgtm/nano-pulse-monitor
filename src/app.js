const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createShield } = require('nano-shield');
const {
  snapshot,
  TelemetryRingBuffer,
  AlertEvaluator,
  toPrometheus
} = require('./metrics');

const INDEX_HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

function createApp(options = {}) {
  const history = new TelemetryRingBuffer(options.historyCapacity || 60);
  const evaluator = new AlertEvaluator(options.alerts);
  const shield = createShield({
    rateLimitMax: options.rateLimitMax ?? (Number(process.env.PULSE_RATE_LIMIT_MAX) || 120),
    rateLimitWindowMs: options.rateLimitWindowMs ?? (Number(process.env.PULSE_RATE_LIMIT_WINDOW_MS) || 60_000),
    customHeaders: {
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
      ...(options.customHeaders || {})
    }
  });

  function collect() {
    const snap = snapshot();
    history.push(snap);
    const newAlerts = evaluator.evaluate(snap);
    if (typeof options.onAlert === 'function') {
      for (const alert of newAlerts) options.onAlert(alert);
    }
    return snap;
  }

  return http.createServer((req, res) => {
    shield(req, res, () => {
      if (req.url === '/' || req.url === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(INDEX_HTML);
      }

      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: 'ok', uptimeSec: Math.floor(process.uptime()) }));
      }

      if (req.url === '/api/snapshot') {
        const snap = collect();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(snap));
      }

      if (req.url === '/api/history') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ count: history.all().length, samples: history.all() }));
      }

      if (req.url === '/api/alerts') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ thresholds: evaluator.thresholds, alerts: evaluator.getAlerts() }));
      }

      if (req.url === '/metrics') {
        const snap = collect();
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        return res.end(toPrometheus(snap));
      }

      if (req.url === '/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });
        const send = () => res.write(`data: ${JSON.stringify(collect())}\n\n`);
        send();
        const timer = setInterval(send, 1000);
        req.on('close', () => clearInterval(timer));
        return;
      }

      res.writeHead(404).end();
    });
  });
}

if (require.main === module) {
  createApp().listen(4100, () => console.log('Nano Pulse (Shielded) running on http://localhost:4100'));
}

module.exports = { createApp };
