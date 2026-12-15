'use strict';

const fs = require('node:fs');
const path = require('node:path');

function parseSimpleKvConfig(raw) {
  const out = {};
  for (const line of String(raw).split(new RegExp(String.fromCharCode(10)))) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;
    const eqIdx = trimmed.indexOf('='); const sep = eqIdx !== -1 ? eqIdx : trimmed.indexOf(':');
    if (sep === -1) continue;
    const key = trimmed.slice(0, sep).trim();
    let val = trimmed.slice(sep + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val === 'true') out[key] = true;
    else if (val === 'false') out[key] = false;
    else if (val !== '' && !Number.isNaN(Number(val))) out[key] = Number(val);
    else out[key] = val;
  }
  return out;
}

function loadConfigFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Config file not found: ${resolved}`);
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  const ext = path.extname(resolved).toLowerCase();
  const parsed = ext === '.json' ? JSON.parse(raw) : parseSimpleKvConfig(raw);

  const normalizeList = (v) => {
    if (!v) return undefined;
    if (Array.isArray(v)) return v.map(String);
    return String(v).split(',').map((s) => s.trim()).filter(Boolean);
  };

  return {
    ...(parsed.port !== undefined ? { port: Number(parsed.port) } : {}),
    ...(parsed.intervalMs !== undefined || parsed.interval !== undefined
      ? { intervalMs: Number(parsed.intervalMs ?? parsed.interval) }
      : {}),
    ...(parsed.historySize !== undefined ? { historySize: Number(parsed.historySize) } : {}),
    ...(parsed.webhookUrl !== undefined || parsed.webhook !== undefined
      ? { webhookUrl: String(parsed.webhookUrl ?? parsed.webhook) }
      : {}),
    ...(parsed.logFile !== undefined || parsed['log-file'] !== undefined
      ? { logFile: String(parsed.logFile ?? parsed['log-file']) }
      : {}),
    ...(parsed.endpoints !== undefined ? { endpoints: normalizeList(parsed.endpoints) } : {}),
    ...(parsed.disks !== undefined || parsed.diskPaths !== undefined
      ? { diskPaths: normalizeList(parsed.diskPaths ?? parsed.disks) }
      : {}),
    ...(parsed.ports !== undefined ? { ports: normalizeList(parsed.ports) } : {}),
    ...(parsed.ifaces !== undefined || parsed.interfaces !== undefined
      ? { interfaces: normalizeList(parsed.interfaces ?? parsed.ifaces) }
      : {}),
    ...(parsed.pids !== undefined
      ? { pids: normalizeList(parsed.pids).map(Number) }
      : {}),
  };
}

module.exports = { loadConfigFile, parseSimpleKvConfig };
