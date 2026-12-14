const os = require('node:os');
const { monitorEventLoopDelay } = require('node:perf_hooks');

class PulseMonitor {
  constructor(options = {}) {
    this.intervalMs = options.intervalMs || 1000;
    this.endpoints = options.endpoints || [];
    this.thresholds = {
      cpuPercent: options.cpuThreshold || 85,
      memPercent: options.memThreshold || 90,
      lagMs: options.lagThreshold || 50,
    };
    this.histogram = monitorEventLoopDelay({ resolution: 10 });
    this.lastCpu = process.cpuUsage();
    this.lastTime = process.hrtime.bigint();
    this.timer = null;
    this.listeners = new Set();
  }

  start() {
    if (this.timer) return;
    this.histogram.enable();
    this.#tick();
    this.timer = setInterval(() => this.#tick(), this.intervalMs);
    this.timer.unref();
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.histogram.disable();
  }

  onSample(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async #probeEndpoints() {
    if (!this.endpoints.length) return [];
    return Promise.all(
      this.endpoints.map(async (url) => {
        const start = performance.now();
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
          return {
            url,
            ok: res.ok,
            status: res.status,
            latencyMs: Number((performance.now() - start).toFixed(2)),
          };
        } catch (err) {
          return {
            url,
            ok: false,
            status: 0,
            error: err.name || 'ERR_PROBE',
            latencyMs: Number((performance.now() - start).toFixed(2)),
          };
        }
      })
    );
  }

  async #tick() {
    const now = process.hrtime.bigint();
    const elapsedMs = Math.max(Number(now - this.lastTime) / 1e6, 1);
    const cpuDiff = process.cpuUsage(this.lastCpu);

    this.lastTime = now;
    this.lastCpu = process.cpuUsage();

    const cpuUsedMs = (cpuDiff.user + cpuDiff.system) / 1000;
    const cpuPercent = Number(((cpuUsedMs / elapsedMs) * 100).toFixed(2));

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const memPercent = Number((((totalMem - freeMem) / totalMem) * 100).toFixed(2));
    const rssMb = Number((process.memoryUsage().rss / 1024 / 1024).toFixed(2));

    const p99LagMs = Number((this.histogram.percentile(99) / 1e6).toFixed(2));
    this.histogram.reset();

    const probes = await this.#probeEndpoints();
    const alerts = [];
    if (cpuPercent > this.thresholds.cpuPercent) alerts.push('HIGH_CPU');
    if (memPercent > this.thresholds.memPercent) alerts.push('HIGH_MEMORY');
    if (p99LagMs > this.thresholds.lagMs) alerts.push('EVENT_LOOP_LAG');
    if (probes.some((p) => !p.ok)) alerts.push('ENDPOINT_DOWN');

    const snapshot = {
      timestamp: new Date().toISOString(),
      status: alerts.length ? 'DEGRADED' : 'HEALTHY',
      alerts,
      system: {
        platform: os.platform(),
        loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
        memPercent,
        freeMemMb: Math.round(freeMem / 1024 / 1024),
      },
      process: {
        pid: process.pid,
        uptimeSec: Math.round(process.uptime()),
        cpuPercent,
        rssMb,
        eventLoopP99Ms: p99LagMs,
      },
      probes,
    };

    for (const fn of this.listeners) fn(snapshot);
  }
}

module.exports = { PulseMonitor };
