# nano-pulse-monitor v1.5.0

Real-time, low-overhead system, process, disk, and HTTP endpoint telemetry monitor with Server-Sent Events (SSE), bounded time-series history, cooldown-deduplicated webhook alerting, rotating NDJSON logging, and a live SVG sparkline dashboard.

## Features
- **System & Process Telemetry**: CPU %, load average, system memory, RSS, V8 heap usage, and event-loop p99 lag (`perf_hooks`).
- **Bounded Time-Series Ring Buffer**: O(1) circular buffer (`RingBuffer`) storing recent snapshots in memory, hydrating dashboard sparklines on load, and serving summary stats via `/api/history`.
- **Rotating NDJSON Logger & CLI Replay**: Stream snapshots to size-rotated NDJSON logs (`--log-file`) and inspect historical peaks or alert transitions offline (`--replay`).
- **Filesystem Disk Monitoring**: Native `fs.statfsSync` usage and free space checks across configurable mount paths (`HIGH_DISK` alert).
- **External PID Tracking**: Live process liveness and `/proc/[pid]/statm` RSS memory tracking (`PROCESS_DOWN` alert).
- **TCP/UDP Port & Socket Latency Scanner**: Concurrent TCP handshake & UDP reachability probing (`--ports`) with latency tracking (`PORT_CLOSED` alert).
- **HTTP Endpoint Probes**: Concurrent latency and status checks with `AbortSignal.timeout` (`ENDPOINT_DOWN` alert).
- **Cooldown & Recovery Alerting**: Deduplicated `TRIGGERED` and `RESOLVED` webhook notifications + `/alerts` history endpoint.
- **Live SVG Dashboard**: Real-time 60-sample sparklines, disk progress bar, watched PIDs table, and alert transition log at `/`.

## Quick Start

```bash
node bin/cli.js --port 3000 --disks / --pids $$ --endpoints https://example.com --log-file ./logs/pulse.ndjson
```

### CLI Options
| Flag | Env Var | Default | Description |
| :--- | :--- | :--- | :--- |
| `-p, --port` | `PORT` | `3000` | HTTP server port |
| `-i, --interval` | `INTERVAL_MS` | `1000` | Sampling interval in milliseconds |
| `-e, --endpoints` | `ENDPOINTS` | `""` | Comma-separated HTTP URLs to probe |
| `--ports` | `WATCH_PORTS` | `""` | Comma-separated TCP/UDP targets (e.g. `3000,udp://127.0.0.1:5353`) |
| `-d, --disks` | `DISK_PATHS` | `"/"` | Comma-separated mount paths to monitor |
| `--pids` | `WATCH_PIDS` | `""` | Comma-separated process IDs to watch |
| `-w, --webhook` | `WEBHOOK_URL` | `""` | Webhook URL for alert transitions |
| `-l, --log-file` | `LOG_FILE` | `""` | Append rotating NDJSON telemetry snapshots to file |
| `-r, --replay` | — | `""` | Replay and summarize an NDJSON telemetry log file |
| `--alerts-only` | — | `false` | Filter `--replay` output to snapshots with alerts |
| `--limit` | — | — | Show only the last N records during `--replay` |
| `--json` | — | `false` | Stream newline-delimited JSON (or JSON replay output) |

## HTTP Endpoints
- `GET /` — Live HTML + SVG sparkline dashboard (hydrated from `/api/history`)
- `GET /events` — Server-Sent Events (`text/event-stream`) live telemetry stream
- `GET /health` — Latest JSON snapshot (`200` when `HEALTHY`, `503` when `DEGRADED`)
- `GET /api/history?limit=60` — Bounded chronological snapshots and `min`/`max`/`avg` summary stats
- `GET /alerts` — Active alerts and recent `TRIGGERED`/`RESOLVED` event history
- `GET /metrics` — Prometheus-compatible (`text/plain; version=0.0.4`) metrics exposition

## Testing & Benchmarks
```bash
npm test
npm run stress
node bench/ring-buffer.bench.js
```

## AI Frontier Endpoint Profiler & Alerts

`nano-pulse-monitor` includes a zero-dependency latency profiler (`src/ai-probe.js`) and alert engine (`src/ai-alerts.js`) that tracks Time-to-First-Byte (TTFB) across major AI providers (`OpenAI`, `Anthropic`, `Google`, `DeepSeek`) with a 30-sample rolling history and live SVG sparklines on the dashboard.

### Endpoints & CLI
- `GET /api/ai-models` — Probes all configured AI endpoints concurrently, updates rolling `min`/`avg`/`max` latency stats, and evaluates alert thresholds.
- `node bin/cli.js --ai-models` — Runs a one-off terminal latency benchmark table.

### Alert Configuration
- `AI_LATENCY_THRESHOLD_MS` — TTFB spike threshold in milliseconds (default: `900`).
- `AI_ALERT_COOLDOWN_MS` — Minimum cooldown between repeated alerts per endpoint in milliseconds (default: `60000`).
- `AI_ALERT_WEBHOOK_URL` — Optional HTTP/HTTPS webhook URL to receive `TRIGGERED` and `RESOLVED` JSON payloads.
- `AI_DESKTOP_ALERTS` — Set to `false` to disable native desktop notifications (enabled by default).
