'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { NdjsonLogger, replayNdjson, formatReplayTable } = require('../src/ndjson-logger');

test('NdjsonLogger rotates on maxBytes and replayNdjson filters alerts and limits', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nano-pulse-ndjson-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const logPath = path.join(tmpDir, 'telemetry.ndjson');
  const logger = new NdjsonLogger(logPath, { maxBytes: 240 });

  logger.write({
    timestamp: '2026-12-15T10:30:01.000Z',
    status: 'HEALTHY',
    system: { memPercent: 40.0 },
    process: { cpuPercent: 10.5, eventLoopP99Ms: 3.2 },
    alertEvents: [],
  });
  logger.write({
    timestamp: '2026-12-15T10:30:02.000Z',
    status: 'DEGRADED',
    system: { memPercent: 92.4 },
    process: { cpuPercent: 89.1, eventLoopP99Ms: 65.4 },
    alertEvents: [{ type: 'TRIGGERED', alert: 'HIGH_CPU' }],
  });
  logger.write({
    timestamp: '2026-12-15T10:30:03.000Z',
    status: 'HEALTHY',
    system: { memPercent: 44.2 },
    process: { cpuPercent: 14.0, eventLoopP99Ms: 4.8 },
    alertEvents: [],
  });

  await logger.close();
  assert.equal(fs.existsSync(`${logPath}.1`), true);

  // Verify rotated archive contains the DEGRADED alert snapshot
  const rotatedAlertReport = await replayNdjson(`${logPath}.1`, { alertsOnly: true });
  assert.equal(rotatedAlertReport.matchedCount, 1);
  assert.equal(rotatedAlertReport.records[0].status, 'DEGRADED');

  const table = formatReplayTable(rotatedAlertReport);
  assert.match(table, /HIGH_CPU/);

  // Verify active log file via CLI --replay --json
  const cliOut = execFileSync(process.execPath, [
    path.resolve(__dirname, '../bin/cli.js'),
    '--replay',
    logPath,
    '--json',
  ], { encoding: 'utf8' });

  const parsed = JSON.parse(cliOut);
  assert.equal(parsed.matchedCount, 1);
  assert.equal(parsed.records[0].timestamp, '2026-12-15T10:30:03.000Z');
});
