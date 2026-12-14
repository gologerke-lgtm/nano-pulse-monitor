const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
const { createPulseServer, AlertManager } = require("../src/app");

test("PulseMonitor emits telemetry, disks, PIDs, /health, and /events SSE", async () => {
  const { monitor, server } = createPulseServer({
    intervalMs: 100,
    diskPaths: ["/"],
    pids: [process.pid],
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  const sample = await new Promise((resolve) => {
    const off = monitor.onSample((snap) => {
      off();
      resolve(snap);
    });
    monitor.start();
  });

  assert.equal(typeof sample.system.memPercent, "number");
  assert.equal(typeof sample.process.eventLoopP99Ms, "number");
  assert.equal(typeof sample.process.heapUsedMb, "number");
  assert.equal(sample.disks.length, 1);
  assert.equal(sample.disks[0].ok, true);
  assert.equal(sample.watchedPids.length, 1);
  assert.equal(sample.watchedPids[0].pid, process.pid);
  assert.equal(sample.watchedPids[0].alive, true);

  const res = await fetch(`http://127.0.0.1:${port}/health`);
  const body = await res.json();
  assert.ok([200, 503].includes(res.status));
  assert.equal(body.process.pid, process.pid);

  const alertsRes = await fetch(`http://127.0.0.1:${port}/alerts`);
  assert.equal(alertsRes.status, 200);
  const alertsBody = await alertsRes.json();
  assert.ok(Array.isArray(alertsBody.active));
  assert.ok(Array.isArray(alertsBody.history));

  const ac = new AbortController();
  const sseRes = await fetch(`http://127.0.0.1:${port}/events`, { signal: ac.signal });
  assert.equal(sseRes.headers.get("content-type"), "text/event-stream");

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (!buffer.includes("data: ")) {
    const { value } = await reader.read();
    buffer += decoder.decode(value, { stream: true });
  }
  ac.abort();

  const dataLine = buffer.split("\n").find((line) => line.startsWith("data: "));
  const parsed = JSON.parse(dataLine.slice(6));
  assert.equal(parsed.process.pid, process.pid);

  monitor.stop();
  await new Promise((resolve) => server.close(resolve));
});

test("PulseMonitor detects dead PIDs and down endpoints", async () => {
  const { monitor } = createPulseServer({
    intervalMs: 100,
    pids: [999999],
    endpoints: ["http://127.0.0.1:1"],
  });

  const sample = await new Promise((resolve) => {
    const off = monitor.onSample((snap) => {
      off();
      resolve(snap);
    });
    monitor.start();
  });

  monitor.stop();
  assert.equal(sample.status, "DEGRADED");
  assert.ok(sample.alerts.includes("PROCESS_DOWN"));
  assert.ok(sample.alerts.includes("ENDPOINT_DOWN"));
});

test("AlertManager enforces cooldowns and dispatches TRIGGERED/RESOLVED webhooks", async () => {
  const received = [];
  const hookServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      received.push(JSON.parse(raw));
      res.writeHead(200);
      res.end("ok");
    });
  });

  await new Promise((resolve) => hookServer.listen(0, resolve));
  const { port } = hookServer.address();

  const am = new AlertManager({
    webhookUrl: `http://127.0.0.1:${port}/hook`,
    cooldownMs: 60_000,
  });

  const baseSnap = {
    timestamp: new Date().toISOString(),
    process: { cpuPercent: 95, eventLoopP99Ms: 5 },
    system: { memPercent: 50 },
  };

  const ev1 = await am.evaluate({ ...baseSnap, status: "DEGRADED", alerts: ["HIGH_CPU"] });
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].type, "TRIGGERED");

  const ev2 = await am.evaluate({ ...baseSnap, status: "DEGRADED", alerts: ["HIGH_CPU"] });
  assert.equal(ev2.length, 0);

  const ev3 = await am.evaluate({ ...baseSnap, status: "HEALTHY", alerts: [] });
  assert.equal(ev3.length, 1);
  assert.equal(ev3[0].type, "RESOLVED");

  assert.equal(received.length, 2);
  assert.equal(received[0].events[0].type, "TRIGGERED");
  assert.equal(received[1].events[0].type, "RESOLVED");

  await new Promise((resolve) => hookServer.close(resolve));
});

test("CLI --help outputs usage flags cleanly", () => {
  const out = execFileSync(process.execPath, ["bin/cli.js", "--help"], { encoding: "utf8" });
  assert.match(out, /--port/);
  assert.match(out, /--disks/);
  assert.match(out, /--pids/);
  assert.match(out, /--webhook/);
});

test("GET /metrics exposes Prometheus text exposition format", async () => {
  const { monitor, server } = createPulseServer({
    intervalMs: 100,
    diskPaths: ["/"],
    pids: [process.pid],
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  await new Promise((resolve) => {
    const off = monitor.onSample(() => {
      off();
      resolve();
    });
    monitor.start();
  });

  const res = await fetch("http://127.0.0.1:" + port + "/metrics");
  assert.equal(res.status, 200);
  assert.ok(res.headers.get("content-type").includes("text/plain; version=0.0.4"));
  const body = await res.text();
  assert.ok(body.includes("# TYPE nano_pulse_up gauge"));
  assert.ok(body.includes("nano_pulse_disk_used_percent{path=\"/\"}"));
  assert.ok(body.includes("nano_pulse_watched_pid_up{pid=\"" + process.pid + "\"} 1"));

  monitor.stop();
  await new Promise((resolve) => server.close(resolve));
});
