#!/usr/bin/env node
const { parseArgs } = require('node:util');
const { createPulseServer } = require('../src/app');
const { NdjsonLogger, replayNdjson, formatReplayTable } = require('../src/ndjson-logger');
const { loadConfigFile } = require('../src/config-loader');

const { values } = parseArgs({
  options: {
    config: { type: 'string', short: 'c' },
    port: { type: 'string', short: 'p' },
    interval: { type: 'string', short: 'i' },
    endpoints: { type: 'string', short: 'e' },
    ports: { type: 'string' },
    ifaces: { type: 'string' },
    disks: { type: 'string', short: 'd' },
    pids: { type: 'string' },
    webhook: { type: 'string', short: 'w' },
    'log-file': { type: 'string', short: 'l' },
    replay: { type: 'string', short: 'r' },
    'alerts-only': { type: 'boolean', default: false },
    limit: { type: 'string' },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(`Usage: nano-pulse [options]

Options:
  -c, --config <path>       Load options from a .json or key=value config file
  -p, --port <number>       HTTP port (default: 3000 or PORT env)
  -i, --interval <ms>       Sampling interval in ms (default: 1000)
  -e, --endpoints <urls>    Comma-separated HTTP URLs to probe
      --ports <targets>     Comma-separated TCP/UDP ports (e.g. 3000,udp://127.0.0.1:5353)
      --ifaces <names>      Comma-separated network interfaces (default: all non-loopback)
  -d, --disks <paths>       Comma-separated filesystem paths (default: /)
      --pids <ids>          Comma-separated process IDs to watch
  -w, --webhook <url>       Webhook URL for TRIGGERED/RESOLVED alerts
  -l, --log-file <path>     Append rotating NDJSON telemetry snapshots to file
  -r, --replay <path>       Replay and summarize an NDJSON telemetry log file
      --alerts-only         Filter --replay output to snapshots with alerts
      --limit <n>           Show only the last N records during --replay
      --json                Stream newline-delimited JSON snapshots (or JSON replay)
  -h, --help                Show this help message`);
  process.exit(0);
}

async function main() {
  if (values.replay) {
    const limit = values.limit ? Number(values.limit) : undefined;
    const report = await replayNdjson(values.replay, {
      alertsOnly: values['alerts-only'],
      limit,
    });
    if (values.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatReplayTable(report));
    }
    return;
  }

  const splitCsv = (val) => (val ? val.split(',').map((s) => s.trim()).filter(Boolean) : []);
  const cfgPath = values.config || process.env.PULSE_CONFIG;
  const cfg = cfgPath ? loadConfigFile(cfgPath) : {};

  const port = Number(values.port || process.env.PORT || cfg.port || 3000);
  const intervalMs = Number(values.interval || process.env.INTERVAL_MS || cfg.intervalMs || 1000);
  const endpoints = values.endpoints || process.env.ENDPOINTS ? splitCsv(values.endpoints || process.env.ENDPOINTS) : (cfg.endpoints || []);
  const ports = values.ports || process.env.WATCH_PORTS ? splitCsv(values.ports || process.env.WATCH_PORTS) : (cfg.ports || []);
  const interfaces = values.ifaces || process.env.NET_IFACES ? splitCsv(values.ifaces || process.env.NET_IFACES) : (cfg.interfaces || []);
  const diskPaths = values.disks || process.env.DISK_PATHS ? splitCsv(values.disks || process.env.DISK_PATHS) : (cfg.diskPaths || ['/']);
  const pids = values.pids || process.env.WATCH_PIDS ? splitCsv(values.pids || process.env.WATCH_PIDS).map(Number) : (cfg.pids || []);
  const webhookUrl = values.webhook || process.env.WEBHOOK_URL || cfg.webhookUrl || null;
  const logFile = values['log-file'] || process.env.LOG_FILE || cfg.logFile || null;
  const logger = logFile ? new NdjsonLogger(logFile) : null;

  const { monitor, server } = createPulseServer({
    intervalMs,
    endpoints,
    ports,
    interfaces,
    diskPaths,
    pids,
    webhookUrl,
    onSample: (snap) => {
      if (logger) {
        logger.write(snap);
      }
      if (values.json) {
        console.log(JSON.stringify(snap));
        return;
      }
      process.stdout.write('\x1Bc');
      console.log(`=== NANO PULSE MONITOR [${snap.status}] | :${port} (SSE Live) ===`);
      console.log(`Time    : ${snap.timestamp}`);
      console.log(`CPU/Load: ${snap.process.cpuPercent}% | Load: ${snap.system.loadAvg.join(', ')}`);
      console.log(`Memory  : ${snap.system.memPercent}% sys | ${snap.process.rssMb} MB RSS (${snap.process.heapUsedMb}/${snap.process.heapTotalMb} MB heap)`);
      console.log(`Loop Lag: ${snap.process.eventLoopP99Ms} ms (p99)`);
      if (snap.network) {
        console.log(`Network : RX ${snap.network.totalRxKBps} KB/s | TX ${snap.network.totalTxKBps} KB/s`);
      }

      if (snap.disks.length) {
        const diskStr = snap.disks.map((d) => `${d.path} ${d.usedPercent}% (${d.freeGb}GB free)`).join(' | ');
        console.log(`Disks   : ${diskStr}`);
      }
      if (snap.watchedPids.length) {
        const pidStr = snap.watchedPids.map((p) => `PID ${p.pid}: ${p.alive ? `UP (${p.rssMb ?? '?'}MB)` : 'DOWN'}`).join(' | ');
        console.log(`PIDs    : ${pidStr}`);
      }
      if (snap.ports && snap.ports.length) {
        const portStr = snap.ports.map((pt) => `${pt.target} -> ${pt.status} (${pt.latencyMs}ms)`).join(" | ");
        console.log(`Ports   : ${portStr}`);
      }
      if (snap.probes.length) {
        console.log('Endpoints:');
        snap.probes.forEach((p) => console.log(`  - ${p.url} -> ${p.status} (${p.latencyMs}ms)`));
      }
      if (snap.alerts.length) {
        console.log(`Alerts  : ${snap.alerts.join(', ')}`);
      }
    },
  });

  const shutdown = async () => {
    monitor.stop();
    if (logger) await logger.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  monitor.start();
  server.listen(port);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
