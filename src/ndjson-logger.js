'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

class NdjsonLogger {
  constructor(filePath, options = {}) {
    if (!filePath || typeof filePath !== 'string') {
      throw new TypeError('NdjsonLogger requires a valid filePath');
    }
    this.filePath = path.resolve(filePath);
    this.maxBytes = options.maxBytes || 5 * 1024 * 1024; // 5 MB default rotation
    this.written = 0;

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (fs.existsSync(this.filePath)) {
      this.written = fs.statSync(this.filePath).size;
    }
    this.fd = fs.openSync(this.filePath, 'a');
  }

  write(snapshot) {
    if (this.fd === null) return false;
    const line = JSON.stringify(snapshot) + '\n';
    const buf = Buffer.from(line, 'utf8');

    if (this.written > 0 && this.written + buf.length > this.maxBytes) {
      this.#rotate();
    }

    fs.writeSync(this.fd, buf);
    this.written += buf.length;
    return true;
  }

  #rotate() {
    if (this.fd !== null) {
      fs.closeSync(this.fd);
      this.fd = null;
    }
    const rotatedPath = `${this.filePath}.1`;
    if (fs.existsSync(rotatedPath)) {
      fs.unlinkSync(rotatedPath);
    }
    if (fs.existsSync(this.filePath)) {
      fs.renameSync(this.filePath, rotatedPath);
    }
    this.written = 0;
    this.fd = fs.openSync(this.filePath, 'a');
  }

  async close() {
    if (this.fd !== null) {
      fs.closeSync(this.fd);
      this.fd = null;
    }
  }
}

async function replayNdjson(filePath, options = {}) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Telemetry log file not found: ${resolved}`);
  }

  const alertsOnly = Boolean(options.alertsOnly);
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : Infinity;

  const rl = readline.createInterface({
    input: fs.createReadStream(resolved, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  const records = [];
  let totalLines = 0;
  let malformedLines = 0;
  let maxCpu = 0;
  let maxLag = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    totalLines += 1;
    let snap;
    try {
      snap = JSON.parse(line);
    } catch (_) {
      malformedLines += 1;
      continue;
    }

    const cpu = Number(snap.process?.cpuPercent) || 0;
    const lag = Number(snap.process?.eventLoopP99Ms) || 0;
    if (cpu > maxCpu) maxCpu = cpu;
    if (lag > maxLag) maxLag = lag;

    const hasAlerts = Array.isArray(snap.alertEvents) && snap.alertEvents.length > 0;
    if (alertsOnly && !hasAlerts) continue;

    records.push(snap);
    if (records.length > limit) {
      records.shift();
    }
  }

  return {
    filePath: resolved,
    totalLines,
    malformedLines,
    matchedCount: records.length,
    peaks: { maxCpuPercent: maxCpu, maxEventLoopP99Ms: maxLag },
    records,
  };
}

function formatReplayTable(report) {
  const header = [
    `Replay: ${report.filePath}`,
    `Samples: ${report.totalLines} | Matched: ${report.matchedCount} | Peak CPU: ${report.peaks.maxCpuPercent}% | Peak Lag: ${report.peaks.maxEventLoopP99Ms}ms`,
    '-'.repeat(88),
    'TIMESTAMP                | STATUS   | CPU %  | MEM %  | LAG P99  | ALERTS',
    '-'.repeat(88),
  ];

  const rows = report.records.map((r) => {
    const ts = String(r.timestamp || 'N/A').padEnd(24);
    const st = String(r.status || 'UNKNOWN').padEnd(8);
    const cpu = `${Number(r.process?.cpuPercent ?? 0).toFixed(1)}%`.padEnd(6);
    const mem = `${Number(r.system?.memPercent ?? 0).toFixed(1)}%`.padEnd(6);
    const lag = `${Number(r.process?.eventLoopP99Ms ?? 0).toFixed(1)}ms`.padEnd(8);
    const alerts = Array.isArray(r.alertEvents) && r.alertEvents.length
      ? r.alertEvents.map((a) => `${a.type}:${a.alert}`).join(', ')
      : '-';
    return `${ts} | ${st} | ${cpu} | ${mem} | ${lag} | ${alerts}`;
  });

  if (rows.length === 0) {
    rows.push('(no matching telemetry records)');
  }

  return [...header, ...rows].join('\n');
}

module.exports = { NdjsonLogger, replayNdjson, formatReplayTable };
