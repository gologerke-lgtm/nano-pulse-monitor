# nano-pulse-monitor

[![CI](https://github.com/gologerke-lgtm/nano-pulse-monitor/actions/workflows/ci.yml/badge.svg)](https://github.com/gologerke-lgtm/nano-pulse-monitor/actions/workflows/ci.yml)

**Zero-dependency real-time system telemetry server and shielded HTTP endpoint monitor.**

Part of the zero-dependency **[nano-ops-cli](https://github.com/gologerke-lgtm/nano-ops-cli)** DevSecOps ecosystem.

## Installation

~~~bash
git clone https://github.com/gologerke-lgtm/nano-pulse-monitor.git
cd nano-pulse-monitor
npm link
~~~

## Usage

~~~js
const { createApp } = require("nano-pulse-monitor");

const app = createApp({ historyCapacity: 120 });
app.listen(4100, () => console.log("Nano Pulse Monitor listening on :4100"));
~~~

## Key Exports

* `createApp`

## Testing

~~~bash
npm test
~~~

## License

MIT
