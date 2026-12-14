class AlertManager {
  constructor(options = {}) {
    this.webhookUrl = options.webhookUrl || null;
    this.cooldownMs = options.cooldownMs ?? 60_000;
    this.maxHistory = options.maxHistory || 50;
    this.lastFired = new Map();
    this.activeAlerts = new Set();
    this.history = [];
  }

  async evaluate(snapshot) {
    const current = new Set(snapshot.alerts || []);
    const now = Date.now();
    const events = [];

    // 1. Check newly triggered or cooldown-expired alerts
    for (const code of current) {
      const prevTime = this.lastFired.get(code) || 0;
      if (!this.activeAlerts.has(code) || now - prevTime >= this.cooldownMs) {
        this.lastFired.set(code, now);
        events.push({
          type: 'TRIGGERED',
          alert: code,
          status: snapshot.status,
          timestamp: snapshot.timestamp,
        });
      }
    }

    // 2. Check resolved alerts
    for (const code of this.activeAlerts) {
      if (!current.has(code)) {
        this.lastFired.delete(code);
        events.push({
          type: 'RESOLVED',
          alert: code,
          status: snapshot.status,
          timestamp: snapshot.timestamp,
        });
      }
    }

    this.activeAlerts = current;

    if (events.length) {
      this.history.unshift(...events);
      if (this.history.length > this.maxHistory) {
        this.history.length = this.maxHistory;
      }
      if (this.webhookUrl) {
        await this.#dispatchWebhook(events, snapshot);
      }
    }

    return events;
  }

  async #dispatchWebhook(events, snapshot) {
    try {
      await fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: 'nano-pulse-monitor',
          status: snapshot.status,
          timestamp: snapshot.timestamp,
          events,
          metrics: {
            cpuPercent: snapshot.process.cpuPercent,
            memPercent: snapshot.system.memPercent,
            eventLoopP99Ms: snapshot.process.eventLoopP99Ms,
          },
        }),
        signal: AbortSignal.timeout(3000),
      });
    } catch (_) {
      // Non-blocking: webhook failures must never crash the monitor loop
    }
  }
}

module.exports = { AlertManager };
