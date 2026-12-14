# nano-pulse-monitor

Zero-dependency real-time Node.js system telemetry, event-loop lag monitor, Prometheus metrics exporter, and live SSE dashboard.

## Features

- **Live Telemetry & Event-Loop Lag**: Streams CPU utilization, system RAM, Node.js process RSS, load averages, and `perf_hooks` event-loop delay percentiles (`p50`, `p95`, `p99`, `max`) over Server-Sent Events (`/events`).
- **Bounded Ring-Buffer History (`GET /api/history`)**: Stores recent telemetry snapshots in fixed O(1) memory and pre-populates the live canvas chart on load.
- **Threshold Alerting with Cooldown (`GET /api/alerts`)**: Evaluates CPU, memory, and event-loop lag thresholds with per-metric cooldown deduplication.
- **Prometheus & Health Endpoints (`GET /metrics`, `GET /health`)**: Exposes OpenMetrics/Prometheus text gauges and JSON health probes with zero external dependencies.

## Quick Start

~~~bash
npm start
# Open http://localhost:4100
~~~

## Test

~~~bash
npm test
~~~
