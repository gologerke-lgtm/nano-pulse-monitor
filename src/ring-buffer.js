'use strict';

class RingBuffer {
  constructor(capacity = 300) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError('RingBuffer capacity must be a positive integer');
    }
    this.capacity = capacity;
    this.buffer = new Array(capacity);
    this.head = 0;
    this.size = 0;
  }

  push(item) {
    this.buffer[this.head] = item;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) {
      this.size += 1;
    }
    return this.size;
  }

  clear() {
    this.buffer = new Array(this.capacity);
    this.head = 0;
    this.size = 0;
  }

  toArray() {
    if (this.size === 0) return [];
    const result = new Array(this.size);
    const start = (this.head - this.size + this.capacity) % this.capacity;
    for (let i = 0; i < this.size; i += 1) {
      result[i] = this.buffer[(start + i) % this.capacity];
    }
    return result;
  }

  last(n) {
    if (!Number.isInteger(n) || n <= 0 || this.size === 0) return [];
    const count = Math.min(n, this.size);
    const result = new Array(count);
    const start = (this.head - count + this.capacity) % this.capacity;
    for (let i = 0; i < count; i += 1) {
      result[i] = this.buffer[(start + i) % this.capacity];
    }
    return result;
  }

  stats(selector) {
    if (this.size === 0) {
      return { count: 0, min: null, max: null, avg: null };
    }
    const read = typeof selector === 'function' ? selector : (x) => x;
    const start = (this.head - this.size + this.capacity) % this.capacity;

    let count = 0;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;

    for (let i = 0; i < this.size; i += 1) {
      const val = read(this.buffer[(start + i) % this.capacity]);
      if (typeof val === 'number' && Number.isFinite(val)) {
        count += 1;
        if (val < min) min = val;
        if (val > max) max = val;
        sum += val;
      }
    }

    if (count === 0) {
      return { count: 0, min: null, max: null, avg: null };
    }

    return {
      count,
      min,
      max,
      avg: Number((sum / count).toFixed(4)),
    };
  }
}

module.exports = { RingBuffer };
