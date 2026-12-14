const http = require('node:http');
const { PulseMonitor } = require('./monitor');
const { DASHBOARD_HTML } = require('./dashboard');

function createPulseServer(options = {}) {
  const monitor = new PulseMonitor(options);
  let latest = null;

  monitor.onSample((snap) => {
    latest = snap;
    if (options.onSample) options.onSample(snap);
  });

  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(DASHBOARD_HTML);
      return;
    }
    if (req.url === '/health') {
      if (!latest) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'INITIALIZING' }));
        return;
      }
      const code = latest.status === 'HEALTHY' ? 200 : 503;
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(latest, null, 2));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  });

  return { monitor, server };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const endpoints = process.env.ENDPOINTS ? process.env.ENDPOINTS.split(',') : [];
  const { monitor, server } = createPulseServer({
    intervalMs: 1000,
    endpoints,
    onSample: (snap) => {
      process.stdout.write('\x1Bc');
      console.log(`=== NANO PULSE MONITOR [${snap.status}] | :${port} ===`);
      console.log(`Time      : ${snap.timestamp}`);
      console.log(`CPU Usage : ${snap.process.cpuPercent}% | Load: ${snap.system.loadAvg.join(', ')}`);
      console.log(`Memory    : ${snap.system.memPercent}% sys | ${snap.process.rssMb} MB RSS`);
      console.log(`Loop Lag  : ${snap.process.eventLoopP99Ms} ms (p99)`);
      if (snap.probes.length) {
        console.log('Endpoints :');
        snap.probes.forEach((p) => console.log(`  - ${p.url} -> ${p.status} (${p.latencyMs}ms)`));
      }
      if (snap.alerts.length) console.log(`Alerts    : ${snap.alerts.join(', ')}`);
    },
  });

  monitor.start();
  server.listen(port);
}

module.exports = { createPulseServer, PulseMonitor };
