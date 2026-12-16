const { LatencyAlertManager } = require('./ai-alerts');
const aiAlerts = new LatencyAlertManager();
const { probeAllModels } = require('./ai-probe');
const http = require("node:http");
const { PulseMonitor } = require("./monitor");
const { AlertManager } = require("./alerts");
const { DASHBOARD_HTML } = require("./dashboard");
const { formatPrometheus } = require("./metrics");
const { RingBuffer } = require("./ring-buffer");

function createPulseServer(options = {}) {
  const monitor = new PulseMonitor(options);
  const alertManager = new AlertManager({
    webhookUrl: options.webhookUrl,
    cooldownMs: options.cooldownMs,
  });
  const sseClients = new Set();
  const history = new RingBuffer(options.historySize || 300);
  let latest = null;

  monitor.onSample(async (snap) => {
    const alertEvents = await alertManager.evaluate(snap);
    const enriched = { ...snap, alertEvents };
    latest = enriched;
    history.push(enriched);

    const payload = "data: " + JSON.stringify(enriched) + "\n\n";
    for (const res of sseClients) {
      res.write(payload);
    }
    if (options.onSample) options.onSample(enriched);
  });

  const server = http.createServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(DASHBOARD_HTML);
      return;
    }

    if (req.url === "/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      if (latest) {
        res.write("data: " + JSON.stringify(latest) + "\n\n");
      }
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    const parsedUrl = new URL(req.url, "http://localhost");
    if (parsedUrl.pathname === "/api/history") {
      const limitParam = Number(parsedUrl.searchParams.get("limit"));
      const points = Number.isInteger(limitParam) && limitParam > 0
        ? history.last(limitParam)
        : history.toArray();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        capacity: history.capacity,
        count: points.length,
        totalStored: history.size,
        summary: {
          cpuPercent: history.stats((p) => p.process?.cpuPercent),
          rssMb: history.stats((p) => p.process?.rssMb),
          eventLoopP99Ms: history.stats((p) => p.process?.eventLoopP99Ms),
        },
        points,
      }, null, 2));
      return;
    }

    
  if (req.method === 'GET' && req.url === '/api/ai-models') {
    probeAllModels()
      .then((report) => {
      report.alerts = aiAlerts.evaluate(report.models);
      report.thresholdMs = aiAlerts.thresholdMs;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(report, null, 2));
      })
      .catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      });
    return;
  }

  if (req.url === "/health") {
      if (!latest) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "INITIALIZING" }));
        return;
      }
      const code = latest.status === "HEALTHY" ? 200 : 503;
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(latest, null, 2));
      return;
    }

    if (req.url === "/metrics") {
      if (!latest) {
        res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("# INITIALIZING\n");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" });
      res.end(formatPrometheus(latest));
      return;
    }

    if (req.url === "/alerts") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            active: [...alertManager.activeAlerts],
            history: alertManager.history,
          },
          null,
          2
        )
      );
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not Found" }));
  });

  const origClose = server.close.bind(server);
  server.close = (cb) => {
    for (const client of sseClients) client.end();
    sseClients.clear();
    return origClose(cb);
  };

  return { monitor, alertManager, history, server };
}

module.exports = { createPulseServer, PulseMonitor, AlertManager, RingBuffer };
