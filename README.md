# nano-pulse-monitor

Ultra-lightweight, real-time system telemetry, event-loop health, and HTTP endpoint monitoring agent for Node.js. Built with native Node.js APIs (`node:os`, `node:perf_hooks`, `node:http`) for minimal overhead and instant health checks.

## Features

- **System & Process Telemetry**: Tracks CPU utilization, OS load averages, system memory pressure, and process RSS memory.
- **Event-Loop Health**: Measures `p99` event-loop delay using high-resolution histograms (`monitorEventLoopDelay`).
- **Active Endpoint Probing**: Concurrently checks upstream HTTP/HTTPS endpoints with built-in timeouts and latency tracking.
- **Live CLI Dashboard & `/health` JSON API**: Renders a live terminal status view while exposing a standard HTTP `200`/`503` health check endpoint.
- **Automated Threshold Alerts**: Flags `HIGH_CPU`, `HIGH_MEMORY`, `EVENT_LOOP_LAG`, and `ENDPOINT_DOWN` states automatically.

## Quick Start

### Run as a Standalone CLI & Health Server

```bash
PORT=3000 ENDPOINTS="https://example.com,https://httpbin.org" npm start
```

Query the live JSON telemetry endpoint:

```bash
curl -s http://localhost:3000/health
```

### Embed Programmatically

```javascript
const { createPulseServer } = require("./src/app");

const { monitor, server } = createPulseServer({
  intervalMs: 2000,
  cpuThreshold: 80,
  memThreshold: 85,
  lagThreshold: 40,
  endpoints: ["https://example.com"],
  onSample: (snapshot) => {
    if (snapshot.status !== "HEALTHY") {
      console.warn("Alert triggered:", snapshot.alerts);
    }
  },
});

monitor.start();
server.listen(3000);
```

## Testing & Benchmarks

```bash
npm test
node benchmarks/bench.js
```

## License

ISC

## Benchmark Results (WSL Ubuntu, Node v26.13.1)

| Metric | Result |
| :--- | :--- |
| **Telemetry Sampling** | 100 ticks in 1,808.58 ms (18.09 ms/tick) |
| **HTTP Throughput** | 57 req/sec (1,000 sequential `fetch` requests) |
| **Latency (p50 / avg / p99)** | 9.57 ms / 17.46 ms / 127.59 ms |
| **Memory Footprint** | 130.17 MB RSS |
