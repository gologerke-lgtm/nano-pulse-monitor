const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>nano-pulse-monitor</title>
  <style>
    :root { --bg: #0d1117; --card: #161b22; --border: #30363d; --text: #e6edf3; --muted: #8b949e; --ok: #3fb950; --warn: #f85149; }
    * { box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    body { margin: 0; padding: 24px; background: var(--bg); color: var(--text); }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 24px; }
    .badge { padding: 4px 12px; border-radius: 999px; font-weight: bold; font-size: 13px; }
    .HEALTHY { background: rgba(63,185,80,0.15); color: var(--ok); border: 1px solid var(--ok); }
    .DEGRADED { background: rgba(248,81,73,0.15); color: var(--warn); border: 1px solid var(--warn); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
    .label { color: var(--muted); font-size: 12px; text-transform: uppercase; margin-bottom: 8px; }
    .val { font-size: 26px; font-weight: bold; }
    .sub { color: var(--muted); font-size: 12px; margin-top: 6px; }
    table { width: 100%; border-collapse: collapse; background: var(--card); border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
    th, td { text-align: left; padding: 12px 16px; border-bottom: 1px solid var(--border); font-size: 14px; }
    th { color: var(--muted); font-size: 12px; text-transform: uppercase; }
  </style>
</head>
<body>
  <header>
    <div>
      <strong style="font-size:18px;">NANO PULSE MONITOR</strong>
      <div class="sub" id="ts">Connecting...</div>
    </div>
    <span id="status" class="badge HEALTHY">INITIALIZING</span>
  </header>
  <div class="grid">
    <div class="card"><div class="label">Process CPU</div><div class="val" id="cpu">--%</div><div class="sub" id="load">Load: --</div></div>
    <div class="card"><div class="label">System Memory</div><div class="val" id="mem">--%</div><div class="sub" id="rss">RSS: -- MB</div></div>
    <div class="card"><div class="label">Event Loop p99</div><div class="val" id="lag">-- ms</div><div class="sub" id="uptime">Uptime: --s</div></div>
  </div>
  <table>
    <thead><tr><th>Endpoint</th><th>Status</th><th>Latency</th></tr></thead>
    <tbody id="probes"><tr><td colspan="3" style="color:var(--muted)">No active probes</td></tr></tbody>
  </table>
  <script>
    async function refresh() {
      try {
        const res = await fetch('/health');
        const d = await res.json();
        document.getElementById('ts').textContent = d.timestamp;
        const badge = document.getElementById('status');
        badge.textContent = d.alerts.length ? d.status + ' (' + d.alerts.join(', ') + ')' : d.status;
        badge.className = 'badge ' + d.status;
        document.getElementById('cpu').textContent = d.process.cpuPercent + '%';
        document.getElementById('load').textContent = 'Load: ' + d.system.loadAvg.join(', ');
        document.getElementById('mem').textContent = d.system.memPercent + '%';
        document.getElementById('rss').textContent = 'RSS: ' + d.process.rssMb + ' MB';
        document.getElementById('lag').textContent = d.process.eventLoopP99Ms + ' ms';
        document.getElementById('uptime').textContent = 'Uptime: ' + d.process.uptimeSec + 's';
        const tbody = document.getElementById('probes');
        if (d.probes && d.probes.length) {
          tbody.innerHTML = d.probes.map(p =>
            '<tr><td>' + p.url + '</td><td style="color:' + (p.ok ? 'var(--ok)' : 'var(--warn)') + '">' + (p.status || p.error) + '</td><td>' + p.latencyMs + ' ms</td></tr>'
          ).join('');
        }
      } catch (e) {}
    }
    refresh();
    setInterval(refresh, 1000);
  </script>
</body>
</html>`;

module.exports = { DASHBOARD_HTML };
