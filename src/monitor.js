const { NetworkMonitor } = require("./net-monitor");
const { scanPorts } = require("./port-scanner");
const fs = require("node:fs");
const os = require("node:os");
const { monitorEventLoopDelay } = require("node:perf_hooks");

class PulseMonitor {
  constructor(options = {}) {
    this.intervalMs = options.intervalMs || 1000;
    this.endpoints = options.endpoints || [];
    this.ports = options.ports || [];
    this.portTimeoutMs = options.portTimeoutMs || 800;
    this.networkMonitor = new NetworkMonitor({ interfaces: options.interfaces, includeLoopback: options.includeLoopback });
    this.diskPaths = options.diskPaths || ["/"];
    this.pids = (options.pids || []).map(Number).filter(Boolean);
    this.thresholds = {
      cpuPercent: options.cpuThreshold || 85,
      memPercent: options.memThreshold || 90,
      lagMs: options.lagThreshold || 50,
      diskPercent: options.diskThreshold || 90,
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

  #checkDisks() {
    return this.diskPaths.map((targetPath) => {
      try {
        const stats = fs.statfsSync(targetPath);
        const totalBytes = stats.blocks * stats.bsize;
        const freeBytes = stats.bavail * stats.bsize;
        const usedBytes = totalBytes - freeBytes;
        const usedPercent = totalBytes > 0
          ? Number(((usedBytes / totalBytes) * 100).toFixed(2))
          : 0;
        return {
          path: targetPath,
          ok: true,
          usedPercent,
          freeGb: Number((freeBytes / 1024 ** 3).toFixed(2)),
          totalGb: Number((totalBytes / 1024 ** 3).toFixed(2)),
        };
      } catch (err) {
        return {
          path: targetPath,
          ok: false,
          error: err.code || "ERR_DISK",
          usedPercent: 0,
          freeGb: 0,
          totalGb: 0,
        };
      }
    });
  }

  #checkPids() {
    const pageSize = 4096;
    return this.pids.map((pid) => {
      try {
        process.kill(pid, 0);
        let rssMb = null;
        try {
          const statm = fs.readFileSync("/proc/" + pid + "/statm", "utf8").trim().split(/\s+/);
          rssMb = Number(((Number(statm[1]) * pageSize) / 1024 / 1024).toFixed(2));
        } catch (_) {}
        return { pid, alive: true, rssMb };
      } catch (_) {
        return { pid, alive: false, rssMb: 0 };
      }
    });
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
            error: err.name || "ERR_PROBE",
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
    const memUsage = process.memoryUsage();
    const rssMb = Number((memUsage.rss / 1024 / 1024).toFixed(2));
    const heapUsedMb = Number((memUsage.heapUsed / 1024 / 1024).toFixed(2));
    const heapTotalMb = Number((memUsage.heapTotal / 1024 / 1024).toFixed(2));

    const p99LagMs = Number((this.histogram.percentile(99) / 1e6).toFixed(2));
    this.histogram.reset();

    const network = this.networkMonitor.sample();
    const [probes, ports] = await Promise.all([
      this.#probeEndpoints(),
      scanPorts(this.ports, { timeoutMs: this.portTimeoutMs }),
    ]);
    const disks = this.#checkDisks();
    const watchedPids = this.#checkPids();

    const alerts = [];
    if (cpuPercent > this.thresholds.cpuPercent) alerts.push("HIGH_CPU");
    if (memPercent > this.thresholds.memPercent) alerts.push("HIGH_MEMORY");
    if (p99LagMs > this.thresholds.lagMs) alerts.push("EVENT_LOOP_LAG");
    if (probes.some((p) => !p.ok)) alerts.push("ENDPOINT_DOWN");
    if (disks.some((d) => !d.ok || d.usedPercent > this.thresholds.diskPercent)) alerts.push("HIGH_DISK");
    if (watchedPids.some((p) => !p.alive)) alerts.push("PROCESS_DOWN");
    if (ports.some((pt) => !pt.open)) alerts.push("PORT_CLOSED");

    const snapshot = {
      timestamp: new Date().toISOString(),
      status: alerts.length ? "DEGRADED" : "HEALTHY",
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
        heapUsedMb,
        heapTotalMb,
        eventLoopP99Ms: p99LagMs,
      },
      disks,
      watchedPids,
      network,
      ports,
      probes,
    };

    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

module.exports = { PulseMonitor };
