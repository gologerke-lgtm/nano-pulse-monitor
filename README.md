# nano-pulse-monitor v1.2.0

Real-time, low-overhead system, process, disk, and HTTP endpoint telemetry monitor with Server-Sent Events (SSE), cooldown-deduplicated webhook alerting, and a live SVG sparkline dashboard.

## Features
- **System & Process Telemetry**: CPU %, load average, system memory, RSS, V8 heap usage, and event-loop p99 lag (`perf_hooks`).
- **Filesystem Disk Monitoring**: Native `fs.statfsSync` usage and free space checks across configurable mount paths (`HIGH_DISK` alert).
- **External PID Tracking**: Live process liveness and `/proc/[pid]/statm` RSS memory tracking (`PROCESS_DOWN` alert).
- **HTTP Endpoint Probes**: Concurrent latency and status checks with `AbortSignal.timeout` (`ENDPOINT_DOWN` alert).
- **Cooldown & Recovery Alerting**: Deduplicated `TRIGGERED` and `RESOLVED` webhook notifications + `/alerts` history endpoint.
- **Live SVG Dashboard**: Real-time 60-sample sparklines, disk progress bar, watched PIDs table, and alert transition log at `/`.

## Quick Start

```bash
node bin/cli.js --port 3000 --disks / --pids $$ --endpoints https://example.com
```

### CLI Options
| Flag | Env Var | Default | Description |
| :--- | :--- | :--- | :--- |
| `-p, --port` | `PORT` | `3000` | HTTP server port |
| `-i, --interval` | `INTERVAL_MS` | `1000` | Sampling interval in milliseconds |
| `-e, --endpoints` | `ENDPOINTS` | `""` | Comma-separated HTTP URLs to probe |
| `-d, --disks` | `DISK_PATHS` | `"/"` | Comma-separated mount paths to monitor |
| `--pids` | `WATCH_PIDS` | `""` | Comma-separated process IDs to watch |
| `-w, --webhook` | `WEBHOOK_URL` | `""` | Webhook URL for alert transitions |
| `--json` | — | `false` | Stream newline-delimited JSON to stdout |

## HTTP Endpoints
- `GET /` — Live HTML + SVG sparkline dashboard
- `GET /events` — Server-Sent Events (`text/event-stream`) live telemetry stream
- `GET /health` — Latest JSON snapshot (`200` when `HEALTHY`, `503` when `DEGRADED`)
- `GET /alerts` — Active alerts and recent `TRIGGERED`/`RESOLVED` event history
- `GET /metrics` — Prometheus-compatible (`text/plain; version=0.0.4`) metrics exposition

## Testing
```bash
npm test
npm run stress
```
