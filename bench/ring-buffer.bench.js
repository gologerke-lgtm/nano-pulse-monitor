'use strict';

const { performance } = require('node:perf_hooks');
const { RingBuffer } = require('../src/ring-buffer');

const ITERATIONS = 1_000_000;
const rb = new RingBuffer(300);

// Warm up V8 JIT
for (let i = 0; i < 10_000; i += 1) {
  rb.push({ ts: i, cpu: i % 100 });
}
rb.clear();

if (global.gc) global.gc();
const heapBefore = process.memoryUsage().heapUsed;
const t0 = performance.now();

for (let i = 0; i < ITERATIONS; i += 1) {
  rb.push({ ts: i, cpu: i % 100 });
}

const elapsedMs = performance.now() - t0;
const stats = rb.stats((p) => p.cpu);
if (global.gc) global.gc();
const heapAfter = process.memoryUsage().heapUsed;

console.log(JSON.stringify({
  iterations: ITERATIONS,
  capacity: rb.capacity,
  finalSize: rb.size,
  elapsedMs: Number(elapsedMs.toFixed(2)),
  opsPerSec: Math.round(ITERATIONS / (elapsedMs / 1000)),
  heapDeltaKb: Number(((heapAfter - heapBefore) / 1024).toFixed(2)),
  sampleStats: stats,
}, null, 2));
