const http = require('node:http');
const https = require('node:https');
const { performance } = require('node:perf_hooks');

const DEFAULT_ENDPOINTS = [
  {
    id: 'openai-astra',
    name: 'OpenAI (GPT-6.3 Astra)',
    url: 'https://openai.com',
    envKey: 'OPENAI_API_KEY',
  },
  {
    id: 'anthropic-fable',
    name: 'Anthropic (Claude Fable 5.2)',
    url: 'https://anthropic.com',
    envKey: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'google-gemini',
    name: 'Google (Gemini 4 Neon)',
    url: 'https://googleapis.com',
    envKey: 'GEMINI_API_KEY',
  },
  {
    id: 'deepseek-v4',
    name: 'DeepSeek (V4.1-Flash)',
    url: 'https://deepseek.com',
    envKey: 'DEEPSEEK_API_KEY',
  },
];

const MAX_HISTORY = 30;
const latencyHistory = new Map();

function recordSample(id, ttfbMs) {
  if (!latencyHistory.has(id)) {
    latencyHistory.set(id, []);
  }
  const list = latencyHistory.get(id);
  list.push(ttfbMs);
  if (list.length > MAX_HISTORY) {
    list.shift();
  }
  const valid = list.filter((v) => typeof v === 'number');
  if (valid.length === 0) {
    return { samples: [...list], minMs: null, maxMs: null, avgMs: null };
  }
  const minMs = Math.min(...valid);
  const maxMs = Math.max(...valid);
  const avgMs = Math.round(valid.reduce((sum, n) => sum + n, 0) / valid.length);
  return { samples: [...list], minMs, maxMs, avgMs };
}

function clearHistory() {
  latencyHistory.clear();
}

function probeEndpoint(target, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const start = performance.now();
    let ttfb = null;

    const parsed = new URL(target.url);
    const client = parsed.protocol === 'http:' ? http : https;
    const headers = { 'User-Agent': 'nano-pulse-monitor/1.0' };
    const apiKey = target.envKey ? process.env[target.envKey] : null;

    if (apiKey) {
      if (target.id.startsWith('anthropic')) {
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else if (target.id.startsWith('google')) {
        parsed.searchParams.set('key', apiKey);
      } else {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }
    }

    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        ttfb = Math.round(performance.now() - start);
        res.resume();
        res.on('end', () => {
          const totalMs = Math.round(performance.now() - start);
          const reachable = res.statusCode < 500;
          const stats = recordSample(target.id, ttfb);
          resolve({
            id: target.id,
            name: target.name,
            status: reachable ? 'UP' : 'DEGRADED',
            httpCode: res.statusCode,
            authenticated: Boolean(apiKey && res.statusCode === 200),
            ttfbMs: ttfb,
            totalMs,
            ...stats,
            checkedAt: new Date().toISOString(),
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      const stats = recordSample(target.id, null);
      resolve({
        id: target.id,
        name: target.name,
        status: 'TIMEOUT',
        httpCode: 0,
        authenticated: false,
        ttfbMs: null,
        totalMs: timeoutMs,
        ...stats,
        checkedAt: new Date().toISOString(),
      });
    });

    req.on('error', (err) => {
      const stats = recordSample(target.id, null);
      resolve({
        id: target.id,
        name: target.name,
        status: 'DOWN',
        httpCode: 0,
        authenticated: false,
        ttfbMs: null,
        totalMs: Math.round(performance.now() - start),
        error: err.code || err.message,
        ...stats,
        checkedAt: new Date().toISOString(),
      });
    });

    req.end();
  });
}

async function probeAllModels(endpoints = DEFAULT_ENDPOINTS, timeoutMs = 5000) {
  const results = await Promise.all(
    endpoints.map((ep) => probeEndpoint(ep, timeoutMs))
  );
  const fastest =
    [...results]
      .filter((r) => r.ttfbMs !== null)
      .sort((a, b) => a.ttfbMs - b.ttfbMs)[0]?.name || 'None';

  return {
    timestamp: new Date().toISOString(),
    fastest,
    models: results,
  };
}

module.exports = {
  probeEndpoint,
  probeAllModels,
  clearHistory,
  DEFAULT_ENDPOINTS,
};
