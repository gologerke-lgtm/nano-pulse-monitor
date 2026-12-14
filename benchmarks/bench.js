const { createPulseServer } = require('../src/app');

async function runBenchmark() {
  console.log('=== NANO-PULSE-MONITOR BENCHMARK ===\n');

  const { monitor, server } = createPulseServer({ intervalMs: 10 });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/health`;

  let samples = 0;
  const startSample = performance.now();
  await new Promise((resolve) => {
    const off = monitor.onSample(() => {
      samples++;
      if (samples >= 100) {
        off();
        resolve();
      }
    });
    monitor.start();
  });
  const sampleElapsedMs = performance.now() - startSample;

  const iterations = 1000;
  const latencies = [];
  const startHttp = performance.now();

  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    const res = await fetch(baseUrl);
    await res.text();
    latencies.push(performance.now() - t0);
  }

  const httpElapsedMs = performance.now() - startHttp;
  latencies.sort((a, b) => a - b);

  const avgMs = latencies.reduce((a, b) => a + b, 0) / iterations;
  const p50Ms = latencies[Math.floor(iterations * 0.5)];
  const p99Ms = latencies[Math.floor(iterations * 0.99)];
  const rps = Math.round((iterations / httpElapsedMs) * 1000);
  const rssMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);

  console.log(`Telemetry Sampling : 100 ticks in ${sampleElapsedMs.toFixed(2)} ms (${(sampleElapsedMs / 100).toFixed(2)} ms/tick)`);
  console.log(`HTTP Throughput    : ${rps.toLocaleString()} req/sec (${iterations} requests)`);
  console.log(`Latency (avg)      : ${avgMs.toFixed(3)} ms`);
  console.log(`Latency (p50)      : ${p50Ms.toFixed(3)} ms`);
  console.log(`Latency (p99)      : ${p99Ms.toFixed(3)} ms`);
  console.log(`Memory Footprint   : ${rssMb} MB RSS\n`);

  monitor.stop();
  await new Promise((resolve) => server.close(resolve));
}

runBenchmark().catch((err) => {
  console.error(err);
  process.exit(1);
});
