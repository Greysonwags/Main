/* Shared helpers. Every file in src/ is a plain script that hangs its exports
 * off one global, MG, so the game runs from a double-clicked index.html and the
 * same files load unchanged in Node for the tests. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const smoother = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
  /** Frame-rate independent approach factor. */
  const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

  /** Heading in degrees to a direction on the ground: 0 = forward (-z), 90 = right (+x). */
  const heading = (deg) => {
    const a = (deg * Math.PI) / 180;
    return [Math.sin(a), -Math.cos(a)];
  };

  /** Small seeded generator (mulberry32) with a few conveniences. */
  function rng(seed) {
    let s = seed >>> 0;
    const next = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      range: (a, b) => a + (b - a) * next(),
      int: (a, b) => Math.floor(a + (b - a + 1) * next()),
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      chance: (p) => next() < p,
      gauss: () => {
        let u = 0;
        while (u < 1e-9) u = next();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * next());
      },
      shuffle: (arr) => {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      },
    };
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  Object.assign(MG, { TAU, clamp, lerp, smooth, smoother, damp, heading, rng, hash });
})(typeof window !== 'undefined' ? window : globalThis);
