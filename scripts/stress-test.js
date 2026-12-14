#!/usr/bin/env node
const { parseArgs } = require("node:util");
const { createPulseServer } = require("../src/app");

const { values } = parseArgs({
  options: {
    url: { type: "string", short: "u", default: "http://127.0.0.1:3000" },
    requests: { type: "string", short: "n", default: "200" },
    concurrency: { type: "string", short: "c", default: "20" },
    spike: { type: "boolean", default: false },
  },
});

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(Math.ceil((p / 100) * sorted.length) - 1, sorted.length - 1);
  return Number(sorted[Math.max(0, idx)].toFixed(2));
}

async function runLoad(baseUrl, total, concurrency) {
  const latencies = [];
  let okCount = 0;
  let errCount = 0;
  let cursor = 0;

  const startWall = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= total) break;
        const t0 = performance.now();
        try {
          const res = await fetch(baseUrl + "/health", { signal: AbortSignal.timeout(3000) });
          await res.arrayBuffer();
          latencies.push(performance.now() - t0);
          if ([200, 503].includes(res.status)) okCount++;
          else errCount++;
        } catch (_) {
          latencies.push(performance.now() - t0);
          errCount++;
        }
      }
    })
  );
  const totalMs = Number((performance.now() - startWall).toFixed(2));
  latencies.sort((a, b) => a - b);

  console.log("=== HTTP BURST LOAD REPORT ===");
  console.log("Target      :", baseUrl + "/health");
  console.log("Requests    :", total, "(concurrency:", concurrency + ")");
  console.log("Succeeded   :", okCount, "| Failed:", errCount);
  console.log("Throughput  :", Math.round((total / totalMs) * 1000), "req/sec");
  console.log("Latency ms  : p50=" + percentile(latencies, 50) + " | p95=" + percentile(latencies, 95) + " | p99=" + percentile(latencies, 99));
}

async function runAlertTransitionCheck() {
  console.log("\n=== CONTROLLED ALERT TRANSITION CHECK ===");
  const { monitor, alertManager, server } = createPulseServer({
    intervalMs: 100,
    lagThreshold: 15,
  });
  await new Promise((r) => server.listen(0, r));
  monitor.start();

  // Wait for healthy baseline
  await new Promise((r) => setTimeout(r, 150));

  // Block event loop for 45ms to trigger EVENT_LOOP_LAG
  const blockEnd = performance.now() + 45;
  while (performance.now() < blockEnd) {}

  await new Promise((r) => setTimeout(r, 150));
  // Allow next tick to recover cleanly
  await new Promise((r) => setTimeout(r, 180));

  monitor.stop();
  await new Promise((r) => server.close(r));

  const types = alertManager.history.map((e) => e.type + ":" + e.alert);
  console.log("Transitions :", types.join(" -> ") || "none");
  if (!types.includes("TRIGGERED:EVENT_LOOP_LAG") || !types.includes("RESOLVED:EVENT_LOOP_LAG")) {
    throw new Error("Expected TRIGGERED and RESOLVED EVENT_LOOP_LAG transitions");
  }
  console.log("Verification: PASS (TRIGGERED -> RESOLVED cycle verified)");
}

(async () => {
  await runLoad(values.url, Number(values.requests), Number(values.concurrency));
  if (values.spike) {
    await runAlertTransitionCheck();
  }
})().catch((err) => {
  console.error("Stress test failed:", err.message);
  process.exit(1);
});
