const http = require('node:http');
const https = require('node:https');
const { execFile } = require('node:child_process');

class LatencyAlertManager {
  constructor(options = {}) {
    this.thresholdMs = Number(options.thresholdMs || process.env.AI_LATENCY_THRESHOLD_MS || 900);
    this.cooldownMs = Number(options.cooldownMs || process.env.AI_ALERT_COOLDOWN_MS || 60000);
    this.webhookUrl = options.webhookUrl ?? process.env.AI_ALERT_WEBHOOK_URL ?? '';
    this.desktopEnabled = options.desktopEnabled ?? process.env.AI_DESKTOP_ALERTS !== 'false';
    this.notifier = options.notifier || defaultDesktopNotify;
    this.sender = options.sender || defaultSendWebhook;
    this.state = new Map(); // id -> { active: boolean, lastSentAt: number }
  }

  evaluate(models, now = Date.now()) {
    const events = [];

    for (const m of models) {
      const prev = this.state.get(m.id) || { active: false, lastSentAt: 0 };
      const isDown = m.status !== 'UP';
      const isSlow = typeof m.ttfbMs === 'number' && m.ttfbMs > this.thresholdMs;
      const breached = isDown || isSlow;

      if (breached) {
        const cooledDown = now - prev.lastSentAt >= this.cooldownMs;
        if (!prev.active || cooledDown) {
          const reason = isDown
            ? `Endpoint ${m.status} (HTTP ${m.httpCode || 'ERR'})`
            : `Latency spike ${m.ttfbMs}ms > ${this.thresholdMs}ms`;
          const event = {
            type: 'TRIGGERED',
            id: m.id,
            name: m.name,
            ttfbMs: m.ttfbMs,
            thresholdMs: this.thresholdMs,
            reason,
            timestamp: new Date(now).toISOString(),
          };
          events.push(event);
          this.state.set(m.id, { active: true, lastSentAt: now });
          this.dispatch(event);
        }
      } else if (prev.active) {
        const event = {
          type: 'RESOLVED',
          id: m.id,
          name: m.name,
          ttfbMs: m.ttfbMs,
          thresholdMs: this.thresholdMs,
          reason: `Recovered (${m.ttfbMs}ms <= ${this.thresholdMs}ms)`,
          timestamp: new Date(now).toISOString(),
        };
        events.push(event);
        this.state.set(m.id, { active: false, lastSentAt: now });
        this.dispatch(event);
      }
    }

    return events;
  }

  dispatch(event) {
    const title = `[nano-pulse] ${event.type}: ${event.name}`;
    if (this.desktopEnabled) {
      this.notifier(title, event.reason);
    }
    if (this.webhookUrl) {
      this.sender(this.webhookUrl, event);
    }
  }
}

function defaultDesktopNotify(title, message) {
  const safeTitle = String(title).replace(/'/g, "''");
  const safeMsg = String(message).replace(/'/g, "''");
  const psScript = [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null;",
    "$tpl = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);",
    `$tpl.SelectSingleNode('//text[@id="1"]').InnerText = '${safeTitle}';`,
    `$tpl.SelectSingleNode('//text[@id="2"]').InnerText = '${safeMsg}';`,
    "$toast = [Windows.UI.Notifications.ToastNotification]::new($tpl);",
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('nano-pulse-monitor').Show($toast);"
  ].join(' ');

  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], () => {
    // Ignore errors when running in headless CI or non-WSL environments
  });
}

function defaultSendWebhook(webhookUrl, payload) {
  try {
    const parsed = new URL(webhookUrl);
    const client = parsed.protocol === 'http:' ? http : https;
    const body = JSON.stringify({
      text: `[${payload.type}] ${payload.name}: ${payload.reason}`,
      ...payload,
    });
    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 4000,
      },
      (res) => res.resume()
    );
    req.on('error', () => {});
    req.write(body);
    req.end();
  } catch {
    // Ignore malformed URLs safely
  }
}

module.exports = { LatencyAlertManager };
