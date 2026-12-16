const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>nano-pulse-monitor v1.5.0</title>
  <style>
    :root { --bg: #0d1117; --card: #161b22; --border: #30363d; --text: #e6edf3; --muted: #8b949e; --ok: #3fb950; --warn: #f85149; --accent: #58a6ff; }
    * { box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    body { margin: 0; padding: 24px; background: var(--bg); color: var(--text); }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 24px; }
    .meta { display: flex; align-items: center; gap: 10px; }
    .stream-pill { font-size: 11px; padding: 3px 8px; border-radius: 4px; background: rgba(88,166,255,0.12); color: var(--accent); border: 1px solid var(--accent); }
    .badge { padding: 4px 12px; border-radius: 999px; font-weight: bold; font-size: 13px; }
    .HEALTHY { background: rgba(63,185,80,0.15); color: var(--ok); border: 1px solid var(--ok); }
    .DEGRADED { background: rgba(248,81,73,0.15); color: var(--warn); border: 1px solid var(--warn); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
    .label { color: var(--muted); font-size: 12px; text-transform: uppercase; margin-bottom: 8px; display: flex; justify-content: space-between; }
    .val { font-size: 26px; font-weight: bold; }
    .sub { color: var(--muted); font-size: 12px; margin-top: 6px; }
    .spark { width: 100%; height: 42px; margin-top: 12px; display: block; overflow: visible; }
    .bar-bg { width: 100%; height: 8px; background: #21262d; border-radius: 4px; margin-top: 14px; overflow: hidden; }
    .bar-fill { height: 100%; background: var(--ok); transition: width 0.25s ease; }
    table { width: 100%; border-collapse: collapse; background: var(--card); border: 1px solid var(--border); border-radius: 8px; overflow: hidden; margin-bottom: 20px; }
    th, td { text-align: left; padding: 11px 14px; border-bottom: 1px solid var(--border); font-size: 13px; }
    th { color: var(--muted); font-size: 11px; text-transform: uppercase; }
    .section-title { font-size: 12px; text-transform: uppercase; color: var(--muted); margin: 0 0 8px 0; }
  </style>
</head>
<body>
  <header>
    <div>
      <strong style="font-size:18px;">NANO PULSE MONITOR <span style="color:var(--muted);font-size:13px;">v1.5.0</span></strong>
      <div class="sub" id="ts">Connecting to /events stream...</div>
    </div>
    <div class="meta">
      <span id="stream" class="stream-pill">SSE: CONNECTING</span>
      <span id="status" class="badge HEALTHY">INITIALIZING</span>
    </div>
  </header>

  <div class="grid">
    <div class="card">
      <div class="label"><span>Process CPU</span><span>60s</span></div>
      <div class="val" id="cpu">--%</div>
      <div class="sub" id="load">Load: --</div>
      <svg id="spark-cpu" class="spark" viewBox="0 0 240 42" preserveAspectRatio="none"></svg>
    </div>
    <div class="card">
      <div class="label"><span>System Memory</span><span>60s</span></div>
      <div class="val" id="mem">--%</div>
      <div class="sub" id="rss">RSS: -- MB | Heap: --</div>
      <svg id="spark-mem" class="spark" viewBox="0 0 240 42" preserveAspectRatio="none"></svg>
    </div>
    <div class="card">
      <div class="label"><span>Event Loop p99</span><span>60s</span></div>
      <div class="val" id="lag">-- ms</div>
      <div class="sub" id="uptime">Uptime: --s</div>
      <svg id="spark-lag" class="spark" viewBox="0 0 240 42" preserveAspectRatio="none"></svg>
    </div>
    <div class="card">
      <div class="label"><span>Primary Disk</span><span id="disk-path">/</span></div>
      <div class="val" id="disk">--%</div>
      <div class="sub" id="disk-free">Free: -- GB</div>
      <div class="bar-bg"><div id="disk-bar" class="bar-fill" style="width:0%"></div></div>
    </div>
  </div>

  <div class="two-col">
    <div>
      <h3 class="section-title">Watched Processes (PIDs)</h3>
      <table>
        <thead><tr><th>PID</th><th>State</th><th>RSS Memory</th></tr></thead>
        <tbody id="pids"><tr><td colspan="3" style="color:var(--muted)">No PIDs watched (--pids)</td></tr></tbody>
      </table>
    </div>
    <div>
      <h3 class="section-title">Recent Alert Transitions</h3>
      <table>
        <thead><tr><th>Event</th><th>Alert</th><th>Time</th></tr></thead>
        <tbody id="alert-log"><tr><td colspan="3" style="color:var(--muted)">No alert transitions yet</td></tr></tbody>
      </table>
    </div>
  </div>

  <h3 class="section-title">Network Interfaces (RX / TX)</h3>
  <table>
    <thead><tr><th>Interface</th><th>RX Rate</th><th>TX Rate</th><th>Total (RX / TX)</th></tr></thead>
    <tbody id="net-ifaces"><tr><td colspan="4" style="color:var(--muted)">Sampling /proc/net/dev...</td></tr></tbody>
  </table>

  <h3 class="section-title">TCP/UDP Port Scanner</h3>
  <table>
    <thead><tr><th>Target</th><th>Status</th><th>Latency</th></tr></thead>
    <tbody id="ports"><tr><td colspan="3" style="color:var(--muted)">No ports configured (--ports)</td></tr></tbody>
  </table>

  <h3 class="section-title">HTTP Endpoint Probes</h3>
  <table>
    <thead><tr><th>Endpoint</th><th>Status</th><th>Latency</th></tr></thead>
    <tbody id="probes"><tr><td colspan="3" style="color:var(--muted)">No endpoints configured (--endpoints)</td></tr></tbody>
  </table>

  <script>
    const MAX_TICKS = 60;
    const history = { cpu: [], mem: [], lag: [] };
    const alertEvents = [];

    function pushTick(arr, val) {
      arr.push(Number(val) || 0);
      if (arr.length > MAX_TICKS) arr.shift();
    }

    function drawSpark(svgId, data, color, fixedMax) {
      const svg = document.getElementById(svgId);
      if (!svg || data.length === 0) return;
      const w = 240, h = 42, pad = 3;
      const min = 0;
      const max = fixedMax || Math.max(...data, 1);
      const span = Math.max(max - min, 0.001);
      const stepX = w / (MAX_TICKS - 1);
      const offset = MAX_TICKS - data.length;

      const pts = data.map((v, i) => {
        const x = ((offset + i) * stepX).toFixed(1);
        const norm = Math.min(Math.max((v - min) / span, 0), 1);
        const y = (h - pad - norm * (h - pad * 2)).toFixed(1);
        return x + ',' + y;
      });

      const firstX = (offset * stepX).toFixed(1);
      const area = firstX + ',' + h + ' ' + pts.join(' ') + ' ' + w + ',' + h;

      svg.innerHTML =
        '<polygon points="' + area + '" fill="' + color + '" fill-opacity="0.14" />' +
        '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />';
    }

    function renderAlertLog() {
      const logBody = document.getElementById('alert-log');
      if (!alertEvents.length) return;
      logBody.innerHTML = alertEvents.slice(0, 8).map(ev =>
        '<tr><td style="color:' + (ev.type === 'RESOLVED' ? 'var(--ok)' : 'var(--warn)') + '">' + ev.type + '</td>' +
        '<td>' + ev.alert + '</td><td style="color:var(--muted)">' + ev.timestamp.slice(11, 19) + 'Z</td></tr>'
      ).join('');
    }

    function render(d) {
      document.getElementById('ts').textContent = d.timestamp;
      const badge = document.getElementById('status');
      badge.textContent = d.alerts.length ? d.status + ' (' + d.alerts.join(', ') + ')' : d.status;
      badge.className = 'badge ' + d.status;

      document.getElementById('cpu').textContent = d.process.cpuPercent + '%';
      document.getElementById('load').textContent = 'Load: ' + d.system.loadAvg.join(', ');
      document.getElementById('mem').textContent = d.system.memPercent + '%';
      document.getElementById('rss').textContent = 'RSS: ' + d.process.rssMb + ' MB | Heap: ' + d.process.heapUsedMb + '/' + d.process.heapTotalMb + ' MB';
      document.getElementById('lag').textContent = d.process.eventLoopP99Ms + ' ms';
      document.getElementById('uptime').textContent = 'Uptime: ' + d.process.uptimeSec + 's';

      if (d.disks && d.disks.length) {
        const primary = d.disks[0];
        document.getElementById('disk-path').textContent = primary.path;
        document.getElementById('disk').textContent = primary.usedPercent + '%';
        document.getElementById('disk-free').textContent = 'Free: ' + primary.freeGb + ' / ' + primary.totalGb + ' GB';
        const bar = document.getElementById('disk-bar');
        bar.style.width = Math.min(primary.usedPercent, 100) + '%';
        bar.style.background = primary.usedPercent > 90 ? 'var(--warn)' : 'var(--ok)';
      }

      if (d.network && d.network.interfaces && d.network.interfaces.length) {
        document.getElementById('net-ifaces').innerHTML = d.network.interfaces.map(nic =>
          '<tr><td>' + nic.name + '</td><td style="color:var(--ok)">' + nic.rxKBps + ' KB/s</td><td>' + nic.txKBps + ' KB/s</td><td style="color:var(--muted)">' + nic.rxMbTotal + ' / ' + nic.txMbTotal + ' MB</td></tr>'
        ).join('');
      }

      if (d.ports && d.ports.length) {
        document.getElementById('ports').innerHTML = d.ports.map(pt =>
          '<tr><td>' + pt.target + '</td><td style="color:' + (pt.open ? 'var(--ok)' : 'var(--warn)') + '">' + pt.status + '</td><td>' + pt.latencyMs + ' ms</td></tr>'
        ).join('');
      }

      if (d.watchedPids && d.watchedPids.length) {
        document.getElementById('pids').innerHTML = d.watchedPids.map(p =>
          '<tr><td>' + p.pid + '</td><td style="color:' + (p.alive ? 'var(--ok)' : 'var(--warn)') + '">' + (p.alive ? 'UP' : 'DOWN') + '</td>' +
          '<td>' + (p.rssMb !== null ? p.rssMb + ' MB' : 'n/a') + '</td></tr>'
        ).join('');
      }

      if (d.alertEvents && d.alertEvents.length) {
        alertEvents.unshift(...d.alertEvents);
        renderAlertLog();
      }

      pushTick(history.cpu, d.process.cpuPercent);
      pushTick(history.mem, d.system.memPercent);
      pushTick(history.lag, d.process.eventLoopP99Ms);

      drawSpark('spark-cpu', history.cpu, '#58a6ff', 100);
      drawSpark('spark-mem', history.mem, '#3fb950', 100);
      drawSpark('spark-lag', history.lag, d.process.eventLoopP99Ms > 50 ? '#f85149' : '#d2a8ff', null);

      const tbody = document.getElementById('probes');
      if (d.probes && d.probes.length) {
        tbody.innerHTML = d.probes.map(p =>
          '<tr><td>' + p.url + '</td><td style="color:' + (p.ok ? 'var(--ok)' : 'var(--warn)') + '">' + (p.status || p.error) + '</td><td>' + p.latencyMs + ' ms</td></tr>'
        ).join('');
      }
    }

    fetch('/api/history?limit=' + MAX_TICKS).then(r => r.json()).then(res => {
        if (res.points && res.points.length) {
          for (const pt of res.points) {
            pushTick(history.cpu, pt.process && pt.process.cpuPercent);
            pushTick(history.mem, pt.system && pt.system.memPercent);
            pushTick(history.lag, pt.process && pt.process.eventLoopP99Ms);
          }
          render(res.points[res.points.length - 1]);
        }
      }).catch(() => {});

      fetch('/alerts').then(r => r.json()).then(data => {
      if (data.history && data.history.length) {
        alertEvents.push(...data.history);
        renderAlertLog();
      }
    }).catch(() => {});

    const streamEl = document.getElementById('stream');
    const es = new EventSource('/events');
    es.onopen = () => { streamEl.textContent = 'SSE: LIVE'; };
    es.onerror = () => { streamEl.textContent = 'SSE: RECONNECTING'; };
    es.onmessage = (e) => {
      try { render(JSON.parse(e.data)); } catch (_) {}
    };
  </script>

<div id="ai-models-box" style="max-width:1400px;margin:16px auto;padding:16px;border:1px solid #1e293b;border-radius:8px;background:#0b1220;color:#e2e8f0;font-family:monospace">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
    <span style="font-size:11px;letter-spacing:0.08em;color:#94a3b8;text-transform:uppercase">AI FRONTIER ENDPOINT LATENCY (30-SAMPLE ROLLING)</span>
    <span id="ai-fastest" style="color:#38bdf8;font-size:12px">Probing...</span>
  </div>
  <div id="ai-list" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;font-size:13px">Loading...</div>
</div>
<script>
function renderAISparkline(samples, isUp) {
  const pts = (samples || []).filter(v => typeof v === 'number');
  if (!pts.length) return '<svg width="96" height="22"></svg>';
  const w = 96, h = 22, pad = 2;
  const min = Math.min(...pts), max = Math.max(...pts), span = Math.max(max - min, 1);
  const coords = pts.map((v, i) => {
    const x = pts.length === 1 ? w / 2 : pad + (i / (pts.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  const color = isUp ? '#38bdf8' : '#f87171';
  const last = coords.split(' ').pop().split(',');
  return '<svg width="' + w + '" height="' + h + '" style="background:#0f172a;border-radius:4px">' +
    (pts.length > 1 ? '<polyline fill="none" stroke="' + color + '" stroke-width="1.6" points="' + coords + '"/>' : '') +
    '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="2.3" fill="' + color + '"/></svg>';
}
async function refreshAIModels() {
  try {
    const res = await fetch('/api/ai-models');
    const data = await res.json();
    document.getElementById('ai-fastest').textContent = 'Fastest: ' + data.fastest + ' (limit ' + (data.thresholdMs || 900) + 'ms)';
    document.getElementById('ai-list').innerHTML = data.models.map(m => {
      const badge = m.status === 'UP' ? '<span style="color:#4ade80">[UP]</span>' : '<span style="color:#f87171">[' + m.status + ']</span>';
      const stats = m.avgMs !== null ? 'min ' + m.minMs + ' / avg ' + m.avgMs + ' / max ' + m.maxMs + ' ms' : 'no samples';
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px;border:1px solid #1e293b;border-radius:6px;background:#0f172a80">' +
        '<div>' + badge + ' <strong>' + m.name + '</strong><br><span style="color:#64748b;font-size:11px">' + stats + '</span></div>' +
        '<div style="display:flex;align-items:center;gap:8px">' + renderAISparkline(m.samples, m.status === 'UP') +
        '<b style="min-width:56px;text-align:right">' + (m.ttfbMs !== null ? m.ttfbMs + ' ms' : 'N/A') + '</b></div></div>';
    }).join('');
  } catch (e) {
    document.getElementById('ai-list').textContent = 'Probe error: ' + e.message;
  }
}
refreshAIModels();
setInterval(refreshAIModels, 10000);
</script>
</body>
</html>`;

module.exports = { DASHBOARD_HTML };
