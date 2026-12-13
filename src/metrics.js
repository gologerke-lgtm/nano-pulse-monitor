const os = require('node:os');

let prevCpu = os.cpus();

function getCpuUsage() {
  const curr = os.cpus();
  let idleDiff = 0, totalDiff = 0;
  for (let i = 0; i < curr.length; i++) {
    const p = prevCpu[i].times, c = curr[i].times;
    const pTot = p.user + p.nice + p.sys + p.idle + p.irq;
    const cTot = c.user + c.nice + c.sys + c.idle + c.irq;
    idleDiff += c.idle - p.idle;
    totalDiff += cTot - pTot;
  }
  prevCpu = curr;
  return totalDiff === 0 ? 0 : Number(((1 - idleDiff / totalDiff) * 100).toFixed(1));
}

function snapshot() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  return {
    ts: new Date().toLocaleTimeString(),
    host: os.hostname(),
    platform: `${os.platform()}-${os.arch()}`,
    uptimeSec: Math.floor(os.uptime()),
    cpuPct: getCpuUsage(),
    memUsedMb: Math.round(usedMem / 1024 / 1024),
    memTotalMb: Math.round(totalMem / 1024 / 1024),
    memPct: Number(((usedMem / totalMem) * 100).toFixed(1)),
    loadAvg: os.loadavg().map(n => Number(n.toFixed(2)))
  };
}

module.exports = { snapshot };
