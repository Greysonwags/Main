// Small shared helpers. Everything hangs off the global EE object so the game
// runs from plain <script> tags (no build step) and the simulation runs in Node.
(function (EE) {
  const TAU = Math.PI * 2;
  EE.TAU = TAU;
  EE.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  EE.lerp = (a, b, t) => a + (b - a) * t;
  EE.sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  EE.smooth = (a, b, v) => {
    const t = EE.sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  EE.hypot = (x, y) => Math.sqrt(x * x + y * y);
  EE.angDiff = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  EE.easeOut = (t) => 1 - Math.pow(1 - t, 3);
  EE.easeBack = (t) => {
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  };

  // Seeded generator: the same seed always replays the same night.
  EE.rng = (seed) => {
    let a = seed >>> 0;
    const f = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.range = (lo, hi) => lo + f() * (hi - lo);
    f.int = (lo, hi) => Math.floor(lo + f() * (hi - lo + 1));
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    f.sign = () => (f() < 0.5 ? -1 : 1);
    return f;
  };

  // Stateless hash of a grid cell, used to place scenery without storing a map.
  EE.hash = (x, y, s) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // Tileable noise shared by the snow shader and world generation:
  // normal in rg, height in b.
  EE.NOISE_N = 256;
  let noisePx = null;
  EE.noisePixels = () => {
    if (noisePx) return noisePx;
    const n = EE.NOISE_N, h = new Float32Array(n * n);
    let amp = 1;
    for (let f = 4; f <= 64; f *= 2) {
      const v = (x, y) => EE.hash(((x % f) + f) % f, ((y % f) + f) % f, f * 17);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const fx = (x / n) * f, fy = (y / n) * f, ix = Math.floor(fx), iy = Math.floor(fy);
          let tx = fx - ix, ty = fy - iy;
          tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
          ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
          h[y * n + x] += amp * EE.lerp(EE.lerp(v(ix, iy), v(ix + 1, iy), tx), EE.lerp(v(ix, iy + 1), v(ix + 1, iy + 1), tx), ty);
        }
      amp *= 0.5;
    }
    let lo = 9, hi = -9;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const px = (noisePx = new Uint8Array(n * n * 4));
    const at = (x, y) => (h[((y + n) % n) * n + ((x + n) % n)] - lo) / (hi - lo);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        px[i] = EE.clamp(127.5 + (at(x - 1, y) - at(x + 1, y)) * 1300, 0, 255);
        px[i + 1] = EE.clamp(127.5 + (at(x, y - 1) - at(x, y + 1)) * 1300, 0, 255);
        px[i + 2] = at(x, y) * 255;
        px[i + 3] = 255;
      }
    return px;
  };
  // Bilinear height lookup matching the shader's texture() call.
  EE.noiseAt = (u, v) => {
    const n = EE.NOISE_N, px = EE.noisePixels();
    const x = (u - Math.floor(u)) * n - 0.5, y = (v - Math.floor(v)) * n - 0.5, ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy;
    const g = (a, b) => px[((((b % n) + n) % n) * n + (((a % n) + n) % n)) * 4 + 2] / 255;
    return EE.lerp(EE.lerp(g(ix, iy), g(ix + 1, iy), tx), EE.lerp(g(ix, iy + 1), g(ix + 1, iy + 1), tx), ty);
  };

  EE.fmtTime = (s) => {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  EE.fmtNum = (n) => Math.round(n).toLocaleString('en-US');

  // "#rrggbb" helpers for the sprite painter.
  const hex = (c) => {
    if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  };
  EE.hex = hex;
  EE.mix = (a, b, t) => {
    const x = hex(a), y = hex(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  EE.rgba = (c, a) => {
    const x = hex(c);
    return `rgba(${x[0]},${x[1]},${x[2]},${a})`;
  };
})(globalThis.EE = globalThis.EE || {});
