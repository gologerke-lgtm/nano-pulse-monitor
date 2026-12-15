'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RingBuffer } = require('../src/ring-buffer');

test('RingBuffer initializes empty and validates capacity', () => {
  const rb = new RingBuffer(4);
  assert.equal(rb.capacity, 4);
  assert.equal(rb.size, 0);
  assert.deepEqual(rb.toArray(), []);
  assert.deepEqual(rb.last(2), []);
  assert.throws(() => new RingBuffer(0), RangeError);
  assert.throws(() => new RingBuffer(-5), RangeError);
});

test('RingBuffer overwrites oldest items on wrap-around while keeping chronological order', () => {
  const rb = new RingBuffer(3);
  rb.push(10);
  rb.push(20);
  rb.push(30);
  assert.deepEqual(rb.toArray(), [10, 20, 30]);

  rb.push(40);
  rb.push(50);
  assert.equal(rb.size, 3);
  assert.deepEqual(rb.toArray(), [30, 40, 50]);
  assert.deepEqual(rb.last(2), [40, 50]);
  assert.deepEqual(rb.last(10), [30, 40, 50]);
  assert.deepEqual(rb.last(0), []);
});

test('RingBuffer computes min, max, and avg via selector', () => {
  const rb = new RingBuffer(5);
  rb.push({ cpu: 12.5 });
  rb.push({ cpu: 45.0 });
  rb.push({ cpu: 22.5 });

  assert.deepEqual(rb.stats((item) => item.cpu), {
    count: 3,
    min: 12.5,
    max: 45,
    avg: 26.6667,
  });

  rb.clear();
  assert.equal(rb.size, 0);
  assert.deepEqual(rb.stats((item) => item.cpu), {
    count: 0,
    min: null,
    max: null,
    avg: null,
  });
});

const http = require('node:http');
const { createPulseServer } = require('../src/app');

test('GET /api/history returns bounded chronological telemetry snapshots', async (t) => {
  const { monitor, server } = createPulseServer({ intervalMs: 30, historySize: 4 });
  t.after(() => {
    monitor.stop();
    server.close();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  monitor.start();

  await new Promise((resolve) => setTimeout(resolve, 180));

  const fetchJson = (path) =>
    new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port, path }, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(body) }));
      }).on('error', reject);
    });

  const full = await fetchJson('/api/history');
  assert.equal(full.status, 200);
  assert.equal(full.data.capacity, 4);
  assert.ok(full.data.count >= 2 && full.data.count <= 4);

  const sliced = await fetchJson('/api/history?limit=2');
  assert.equal(sliced.status, 200);
  assert.equal(sliced.data.count, 2);
  assert.equal(sliced.data.points.length, 2);
});
