const http = require("node:http");
const { PulseMonitor } = require("./monitor");
const { AlertManager } = require("./alerts");
const { DASHBOARD_HTML } = require("./dashboard");
const { formatPrometheus } = require("./metrics");

function createPulseServer(options = {}) {
  const monitor = new PulseMonitor(options);
  const alertManager = new AlertManager({
    webhookUrl: options.webhookUrl,
    cooldownMs: options.cooldownMs,
  });
  const sseClients = new Set();
  let latest = null;

  monitor.onSample(async (snap) => {
    const alertEvents = await alertManager.evaluate(snap);
    const enriched = { ...snap, alertEvents };
    latest = enriched;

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

  return { monitor, alertManager, server };
}

module.exports = { createPulseServer, PulseMonitor, AlertManager };
