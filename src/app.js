const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { snapshot } = require('./metrics');

function createApp() {
  return http.createServer((req, res) => {
    if (req.url === '/') {
      const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(html);
    }
    if (req.url === '/api/snapshot') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(snapshot()));
    }
    if (req.url === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });
      const send = () => res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
      send();
      const timer = setInterval(send, 1000);
      req.on('close', () => clearInterval(timer));
      return;
    }
    res.writeHead(404).end();
  });
}

if (require.main === module) {
  createApp().listen(4100, () => console.log('Nano Pulse running on http://localhost:4100'));
}
module.exports = { createApp };
