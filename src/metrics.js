const os = require('node:os');
const { monitorEventLoopDelay } = require('node:perf_hooks');

const loopMonitor = monitorEventLoopDelay({ resolution: 20 });
loopMonitor.enable();

let prevCpu = os.cpus();

function getCpuUsage() {
  const curr = os.cpus();
  let idleDiff = 0;
  let totalDiff = 0;

  for (let i = 0; i < curr.length; i++) {
    const prevTimes = prevCpu[i].times;
    const currTimes = curr[i].times;
    const prevTotal = Object.values(prevTimes).reduce((a, b) => a + b, 0);
    const currTotal = Object.values(currTimes).reduce((a, b) => a + b, 0);
    idleDiff += currTimes.idle - prevTimes.idle;
    totalDiff += currTotal - prevTotal;
  }

  prevCpu = curr;
  return totalDiff === 0 ? 0 : Number(((1 - idleDiff / totalDiff) * 100).toFixed(1));
}

function getEventLoopLag() {
  const toMs = (ns) => (Number.isFinite(ns) && ns > 0 ? Number((ns / 1e6).toFixed(2)) : 0);
  const stats = {
    p50Ms: toMs(loopMonitor.percentile(50)),
    p95Ms: toMs(loopMonitor.percentile(95)),
    p99Ms: toMs(loopMonitor.percentile(99)),
    maxMs: toMs(loopMonitor.max)
  };
  loopMonitor.reset();
  return stats;
}

function snapshot() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));

  return {
    ts: new Date().toLocaleTimeString(),
    isoTs: new Date().toISOString(),
    host: os.hostname(),
    platform: `${os.platform()}-${os.arch()}`,
    uptimeSec: Math.floor(os.uptime()),
    cpuPct: getCpuUsage(),
    memUsedMb: Math.round(usedMem / (1024 * 1024)),
    memTotalMb: Math.round(totalMem / (1024 * 1024)),
    memPct: Number(((usedMem / totalMem) * 100).toFixed(1)),
    processRssMb: rssMb,
    eventLoopLag: getEventLoopLag(),
    loadAvg: os.loadavg().map((n) => Number(n.toFixed(2)))
  };
}

/**
 * Fixed-capacity ring buffer for bounded time-series telemetry history.
 */
class TelemetryRingBuffer {
  constructor(capacity = 60) {
    this.capacity = capacity;
    this.items = [];
  }

  push(entry) {
    if (this.items.length >= this.capacity) {
      this.items.shift();
    }
    this.items.push(entry);
  }

  all() {
    return [...this.items];
  }
}

/**
 * Evaluates threshold rules with per-metric cooldowns to prevent alert storms.
 */
class AlertEvaluator {
  constructor({
    cpuPctMax = 85,
    memPctMax = 90,
    loopP99MaxMs = 100,
    cooldownMs = 30_000,
    maxAlerts = 50
  } = {}) {
    this.thresholds = { cpuPctMax, memPctMax, loopP99MaxMs };
    this.cooldownMs = cooldownMs;
    this.maxAlerts = maxAlerts;
    this.lastFired = new Map();
    this.history = [];
  }

  evaluate(snap) {
    const checks = [
      {
        metric: 'cpuPct',
        value: snap.cpuPct,
        threshold: this.thresholds.cpuPctMax,
        message: `CPU usage ${snap.cpuPct}% exceeded ${this.thresholds.cpuPctMax}%`
      },
      {
        metric: 'memPct',
        value: snap.memPct,
        threshold: this.thresholds.memPctMax,
        message: `Memory usage ${snap.memPct}% exceeded ${this.thresholds.memPctMax}%`
      },
      {
        metric: 'eventLoopLag.p99Ms',
        value: snap.eventLoopLag.p99Ms,
        threshold: this.thresholds.loopP99MaxMs,
        message: `Event loop p99 lag ${snap.eventLoopLag.p99Ms}ms exceeded ${this.thresholds.loopP99MaxMs}ms`
      }
    ];

    const triggered = [];
    const now = Date.now();

    for (const check of checks) {
      if (check.value > check.threshold) {
        const prev = this.lastFired.get(check.metric) || 0;
        if (now - prev >= this.cooldownMs) {
          this.lastFired.set(check.metric, now);
          const alert = {
            id: `${check.metric}-${now}`,
            ts: snap.isoTs,
            metric: check.metric,
            value: check.value,
            threshold: check.threshold,
            message: check.message
          };
          triggered.push(alert);
          if (this.history.length >= this.maxAlerts) this.history.shift();
          this.history.push(alert);
        }
      }
    }

    return triggered;
  }

  getAlerts() {
    return [...this.history];
  }
}

function toPrometheus(snap) {
  return [
    '# HELP nano_pulse_cpu_usage_percent System CPU utilization percentage',
    '# TYPE nano_pulse_cpu_usage_percent gauge',
    `nano_pulse_cpu_usage_percent ${snap.cpuPct}`,
    '# HELP nano_pulse_memory_usage_percent System RAM utilization percentage',
    '# TYPE nano_pulse_memory_usage_percent gauge',
    `nano_pulse_memory_usage_percent ${snap.memPct}`,
    '# HELP nano_pulse_process_rss_megabytes Node.js process RSS memory in MB',
    '# TYPE nano_pulse_process_rss_megabytes gauge',
    `nano_pulse_process_rss_megabytes ${snap.processRssMb}`,
    '# HELP nano_pulse_event_loop_p99_milliseconds Event loop p99 delay in ms',
    '# TYPE nano_pulse_event_loop_p99_milliseconds gauge',
    `nano_pulse_event_loop_p99_milliseconds ${snap.eventLoopLag.p99Ms}`,
    ''
  ].join('\n');
}

module.exports = {
  snapshot,
  TelemetryRingBuffer,
  AlertEvaluator,
  toPrometheus
};
