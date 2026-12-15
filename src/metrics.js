function escapeLabel(val) {
  return String(val)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, "\\\"")
    .replace(/\n/g, "\\n");
}

function formatPrometheus(snap) {
  if (!snap) return "# No samples collected yet\n";

  const lines = [
    "# HELP nano_pulse_up Health status (1 = HEALTHY, 0 = DEGRADED)",
    "# TYPE nano_pulse_up gauge",
    `nano_pulse_up ${snap.status === "HEALTHY" ? 1 : 0}`,

    "# HELP nano_pulse_cpu_percent Process CPU utilization percentage",
    "# TYPE nano_pulse_cpu_percent gauge",
    `nano_pulse_cpu_percent ${snap.process.cpuPercent}`,

    "# HELP nano_pulse_system_memory_percent System memory utilization percentage",
    "# TYPE nano_pulse_system_memory_percent gauge",
    `nano_pulse_system_memory_percent ${snap.system.memPercent}`,

    "# HELP nano_pulse_process_rss_bytes Process resident set size in bytes",
    "# TYPE nano_pulse_process_rss_bytes gauge",
    `nano_pulse_process_rss_bytes ${Math.round(snap.process.rssMb * 1024 * 1024)}`,

    "# HELP nano_pulse_process_heap_used_bytes V8 heap used in bytes",
    "# TYPE nano_pulse_process_heap_used_bytes gauge",
    `nano_pulse_process_heap_used_bytes ${Math.round(snap.process.heapUsedMb * 1024 * 1024)}`,

    "# HELP nano_pulse_event_loop_p99_ms Event loop p99 delay in milliseconds",
    "# TYPE nano_pulse_event_loop_p99_ms gauge",
    `nano_pulse_event_loop_p99_ms ${snap.process.eventLoopP99Ms}`,

    "# HELP nano_pulse_active_alerts Number of currently firing alerts",
    "# TYPE nano_pulse_active_alerts gauge",
    `nano_pulse_active_alerts ${snap.alerts.length}`,
  ];

  if (snap.disks && snap.disks.length) {
    lines.push(
      "# HELP nano_pulse_disk_used_percent Filesystem disk usage percentage",
      "# TYPE nano_pulse_disk_used_percent gauge"
    );
    for (const d of snap.disks) {
      lines.push(`nano_pulse_disk_used_percent{path="${escapeLabel(d.path)}"} ${d.usedPercent}`);
    }
  }

  if (snap.watchedPids && snap.watchedPids.length) {
    lines.push(
      "# HELP nano_pulse_watched_pid_up Watched process liveness (1 = UP, 0 = DOWN)",
      "# TYPE nano_pulse_watched_pid_up gauge"
    );
    for (const p of snap.watchedPids) {
      lines.push(`nano_pulse_watched_pid_up{pid="${escapeLabel(p.pid)}"} ${p.alive ? 1 : 0}`);
    }
  }

  if (snap.probes && snap.probes.length) {
    lines.push(
      "# HELP nano_pulse_probe_latency_ms HTTP endpoint probe latency in milliseconds",
      "# TYPE nano_pulse_probe_latency_ms gauge"
    );
    for (const pr of snap.probes) {
      lines.push(`nano_pulse_probe_latency_ms{url="${escapeLabel(pr.url)}",ok="${pr.ok}"} ${pr.latencyMs}`);
    }
  }

  if (snap.ports && snap.ports.length) {
    lines.push(
      "# HELP nano_pulse_port_open TCP/UDP target port state (1 = OPEN, 0 = CLOSED/TIMEOUT)",
      "# TYPE nano_pulse_port_open gauge"
    );
    for (const pt of snap.ports) {
      lines.push(`nano_pulse_port_open{target="${escapeLabel(pt.target)}",protocol="${escapeLabel(pt.protocol)}"} ${pt.open ? 1 : 0}`);
    }
    lines.push(
      "# HELP nano_pulse_port_latency_ms TCP/UDP socket probe latency in milliseconds",
      "# TYPE nano_pulse_port_latency_ms gauge"
    );
    for (const pt of snap.ports) {
      lines.push(`nano_pulse_port_latency_ms{target="${escapeLabel(pt.target)}",protocol="${escapeLabel(pt.protocol)}"} ${pt.latencyMs}`);
    }
  }

  if (snap.network && Array.isArray(snap.network.interfaces)) {
    lines.push(
      "# HELP nano_pulse_net_rx_kbps Network interface receive rate in KB/s",
      "# TYPE nano_pulse_net_rx_kbps gauge"
    );
    for (const nic of snap.network.interfaces) {
      lines.push(`nano_pulse_net_rx_kbps{interface="${escapeLabel(nic.name)}"} ${nic.rxKBps}`);
    }
    lines.push(
      "# HELP nano_pulse_net_tx_kbps Network interface transmit rate in KB/s",
      "# TYPE nano_pulse_net_tx_kbps gauge"
    );
    for (const nic of snap.network.interfaces) {
      lines.push(`nano_pulse_net_tx_kbps{interface="${escapeLabel(nic.name)}"} ${nic.txKBps}`);
    }
  }

  return lines.join("\n") + "\n";
}

module.exports = { formatPrometheus };
