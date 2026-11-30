(() => {
  "use strict";
  const AOS = window.AOS = {};
  AOS.TAU = Math.PI * 2;
  AOS.clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  AOS.formatTime = time => {
    const seconds = Math.floor(Math.max(0, time));
    return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  };

  class Pool {
    constructor(capacity) {
      this.items = [];
      this.free = Array.from({ length: capacity }, () => ({ slot: -1 }));
    }

    use(fields) {
      const item = this.free.pop();
      if (!item) return null;
      Object.assign(item, fields);
      item.slot = this.items.length;
      this.items.push(item);
      return item;
    }

    remove(item) {
      const index = item.slot;
      if (index < 0 || this.items[index] !== item) return false;
      const tail = this.items.pop();
      if (tail !== item) {
        tail.slot = index;
        this.items[index] = tail;
      }
      item.slot = -1;
      this.free.push(item);
      return true;
    }

    clear() {
      for (const item of this.items) {
        item.slot = -1;
        this.free.push(item);
      }
      this.items.length = 0;
    }
  }

  class Grid {
    constructor(size = 124) {
      this.size = size;
      this.buckets = new Map();
      this.recycled = [];
    }

    key(x, y) {
      return x * 1048576 + y;
    }

    rebuild(items) {
      for (const bucket of this.buckets.values()) {
        bucket.length = 0;
        this.recycled.push(bucket);
      }
      this.buckets.clear();
      for (const enemy of items) {
        const key = this.key(Math.floor(enemy.x / this.size), Math.floor(enemy.y / this.size));
        let cell = this.buckets.get(key);
        if (!cell) {
          cell = this.recycled.pop() || [];
          this.buckets.set(key, cell);
        }
        cell.push(enemy, enemy.id);
      }
    }

    query(x, y, radius, out) {
      out.length = 0;
      const loX = Math.floor((x - radius) / this.size);
      const hiX = Math.floor((x + radius) / this.size);
      const loY = Math.floor((y - radius) / this.size);
      const hiY = Math.floor((y + radius) / this.size);
      for (let cy = loY; cy <= hiY; cy++) {
        for (let cx = loX; cx <= hiX; cx++) {
          const bucket = this.buckets.get(this.key(cx, cy));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i += 2) {
            const enemy = bucket[i];
            if (enemy.slot >= 0 && enemy.id === bucket[i + 1]) out.push(enemy);
          }
        }
      }
      return out;
    }
  }

  Object.assign(AOS, { Pool, Grid });
})();
