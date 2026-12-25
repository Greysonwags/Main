// Endless scenery. Chunks are generated from a seed when first needed, so the
// map is infinite and the same seed always gives the same woods.
(function (EE) {
  const CH = 480, BR = 3; // chunk size; one brazier per BR x BR chunks
  class World {
    constructor(seed) {
      this.seed = seed;
      this.chunks = new Map();
      this.braziers = new Map();
    }
    ice(x, y) {
      return EE.noiseAt(x / 6100 + 0.21, y / 6100 + 0.21) * 0.8 + EE.noiseAt(x / 1340, y / 1340) * 0.2 + EE.noiseAt(y / 470 + 0.37, x / 470 + 0.37) * 0.05;
    }
    onIce(x, y) { return this.ice(x, y) > 0.706; }

    brazierIn(rx, ry) {
      const k = rx + ',' + ry;
      let b = this.braziers.get(k);
      if (b === undefined) {
        const S = CH * BR, h = (n) => EE.hash(rx, ry, this.seed + n);
        let x = (rx + 0.2 + h(1) * 0.6) * S, y = (ry + 0.2 + h(2) * 0.6) * S;
        if (rx === 0 && ry === 0) { x = 430; y = 250; } // one close to the start
        b = { x, y, lit: 0, prog: 0, used: false, k };
        this.braziers.set(k, b);
      }
      return b;
    }
    nearBraziers(x, y, out) {
      const S = CH * BR, rx = Math.floor(x / S), ry = Math.floor(y / S);
      out.length = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) out.push(this.brazierIn(rx + i, ry + j));
      return out;
    }

    chunk(cx, cy) {
      const k = cx * 100003 + cy;
      let c = this.chunks.get(k);
      if (c) return c;
      if (this.chunks.size > 400) this.chunks.clear();
      c = { objs: [], solid: [] };
      this.chunks.set(k, c);
      const R = EE.rng((EE.hash(cx, cy, this.seed) * 4294967295) >>> 0), ox = cx * CH, oy = cy * CH;
      const bz = this.brazierIn(Math.floor(cx / BR), Math.floor(cy / BR));
      const free = (x, y, r) => {
        if (x * x + y * y < 150 * 150) return false;
        if (EE.hypot(x - bz.x, y - bz.y) < 105 + r) return false;
        for (const o of c.objs) if (EE.hypot(o.x - x, (o.y - y) * 1.3) < (o.gap || o.r) + r) return false;
        return true;
      };
      const add = (s, x, y, r, gap, o) => { const q = Object.assign({ s, x, y, r, gap, flip: R() < 0.5 ? -1 : 1, sc: 1, sway: 0 }, o); c.objs.push(q); if (r) c.solid.push(q); return q; };
      const pick = R(), mx = ox + CH / 2, my = oy + CH / 2;
      const icy = this.ice(mx, my) > 0.66;
      const far = mx * mx + my * my > 500 * 500;
      if (pick < 0.075 && !icy && far) { // a hamlet
        const x = mx + R.range(-70, 70), y = my - 40;
        if (free(x, y, 130)) {
          const h = R() < 0.5 ? 'house0' : 'house1';
          add(h, x, y, 0, 150, { flip: 1, light: 1 });
          for (let i = -3; i <= 3; i++) c.solid.push({ x: x + i * 27, y: y - 26, r: 30, r2: 1 });
          add('post', x + (R() < 0.5 ? -130 : 130), y + 54, 7, 20, { flip: 1, lamp: 1 });
          if (R() < 0.7) add('sled', x + R.range(-90, 90), y + 62, 14, 40);
          for (const s of [-1, 1]) if (R() < 0.7) add('fence', x + s * R.range(150, 170), y + 14, 0, 60, { flip: 1 });
        }
      } else if (pick < 0.115 && far) { // a ring of standing stones
        const n = 7, rr = 118;
        for (let i = 0; i < n; i++) { const a = (i / n) * EE.TAU + 0.3; add('stone', mx + Math.cos(a) * rr, my + Math.sin(a) * rr * 0.8, 15, 30, { rune: 1 }); }
      } else if (pick < 0.155 && !icy && far) { // an old churchyard
        for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) if (R() < 0.8) add('grave', mx - 110 + i * 72 + R.range(-6, 6), my - 40 + j * 86 + R.range(-6, 6), 11, 26, { flip: 1 });
        add('fence', mx, my - 108, 0, 60, { flip: 1 });
        add('birch1', mx + 150, my - 60, 9, 60);
      }
      // woods, thicker where the noise says so
      const den = EE.noiseAt(mx / 5200 + 0.63, my / 5200 + 0.17);
      const trees = Math.round(EE.lerp(0.5, 7.5, EE.smooth(0.34, 0.74, den)) + R() * 2);
      for (let i = 0; i < trees; i++) {
        const x = ox + R() * CH, y = oy + R() * CH;
        if (this.ice(x, y) > 0.685 || !free(x, y, 34)) continue;
        const b = R() < 0.14;
        add(b ? (R() < 0.5 ? 'birch0' : 'birch1') : 'pine' + R.int(0, 3), x, y, 12, 40, { sc: R.range(0.86, 1.14), sway: b ? 0.5 : 1 });
      }
      for (let i = 0; i < 4; i++) {
        const x = ox + R() * CH, y = oy + R() * CH;
        if (this.ice(x, y) > 0.69 || !free(x, y, 24)) continue;
        const p = R();
        if (p < 0.3) add('rock0', x, y, 27, 40); else if (p < 0.55) add('rock1', x, y, 18, 30); else if (p < 0.8) add('bush', x, y, 20, 34); else add('stump', x, y, 15, 26);
      }
      for (let i = 0; i < 3; i++) {
        const x = ox + R() * CH, y = oy + R() * CH;
        if (this.ice(x, y) > 0.68 || !free(x, y, 12)) continue;
        add('tuft', x, y, 0, 14, { sc: R.range(0.8, 1.2), flat: 1 });
      }
      return c;
    }
    // Visits every chunk touching a rectangle.
    each(x0, y0, x1, y1, fn) {
      for (let cy = Math.floor(y0 / CH); cy <= Math.floor(y1 / CH); cy++) for (let cx = Math.floor(x0 / CH); cx <= Math.floor(x1 / CH); cx++) fn(this.chunk(cx, cy));
    }
    // Pushes a circle out of anything solid. Returns true if it touched.
    collide(o, r) {
      let hit = false;
      const cx0 = Math.floor((o.x - 60) / CH), cx1 = Math.floor((o.x + 60) / CH), cy0 = Math.floor((o.y - 60) / CH), cy1 = Math.floor((o.y + 60) / CH);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const s = this.chunk(cx, cy).solid;
        for (let i = 0; i < s.length; i++) {
          const q = s[i], dx = o.x - q.x, dy = (o.y - q.y) * 1.25, m = q.r + r, d2 = dx * dx + dy * dy;
          if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2), p = (m - d) / d; o.x += dx * p; o.y += (dy * p) / 1.25; hit = true; }
        }
      }
      return hit;
    }
  }
  EE.World = World;
  EE.CHUNK = CH;
})(globalThis.EE = globalThis.EE || {});
