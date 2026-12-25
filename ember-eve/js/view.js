// Turns a Sim into a picture: camera, light, shadows, particles, weather.
(function (EE) {
  const { TAU, clamp, lerp, hypot, smooth, rgb, fx } = EE;
  const WHITE = rgb(1, 1, 1, 1), UNLIT = fx(0, 0, 0, 1), LIT = 0;
  // Sky keyframes over the night: [progress, ambient, aurora, fog, fog amount, grade]
  const SKY = [
    [0, [0.72, 0.56, 0.68], [0, 0, 0], [0.7, 0.55, 0.66], 0.16, [1.04, 0.98, 1.0]],
    [0.13, [0.45, 0.58, 0.76], [0, 0.02, 0.02], [0.42, 0.56, 0.7], 0.22, [1, 1, 1.02]],
    [0.4, [0.31, 0.49, 0.64], [0, 0.05, 0.05], [0.28, 0.47, 0.6], 0.3, [0.98, 1, 1.03]],
    [0.62, [0.25, 0.44, 0.56], [0.03, 0.26, 0.19], [0.24, 0.46, 0.53], 0.3, [0.97, 1.02, 1.02]],
    [0.84, [0.26, 0.42, 0.56], [0.09, 0.24, 0.27], [0.26, 0.42, 0.55], 0.32, [0.99, 1.01, 1.03]],
    [0.92, [0.44, 0.32, 0.46], [0.12, 0.02, 0.05], [0.44, 0.28, 0.38], 0.4, [1.05, 0.97, 0.99]],
    [1, [0.46, 0.31, 0.43], [0.14, 0.02, 0.05], [0.48, 0.27, 0.35], 0.42, [1.06, 0.96, 0.98]],
  ];
  const DAWN = [1, [1.02, 0.86, 0.80], [0, 0, 0], [1.0, 0.82, 0.68], 0.10, [1.14, 1.04, 1.0]];
  const mixSky = (a, b, t) => a.map((v, i) => (Array.isArray(v) ? v.map((q, k) => lerp(q, b[i][k], t)) : lerp(v, b[i], t)));
  const SCARF = { wick: [[0.95, 0.9, 0.8], [0.77, 0.14, 0.18]], bram: [[0.89, 0.71, 0.31], [0.35, 0.24, 0.43]], tilda: [[0.12, 0.48, 0.47], [1, 0.96, 0.87]], oskar: [[0.77, 0.14, 0.18], [0.96, 0.94, 0.9]], kit: [[0.77, 0.14, 0.18], [0.62, 0.1, 0.15]] };
  const HUES = [[1, 0.35, 0.3], [1, 0.82, 0.3], [0.35, 0.95, 0.8], [1, 0.55, 0.85]];

  class View {
    constructor(r) {
      this.r = r;
      this.S = EE.spr;
      this.items = [];
      this.time = 0;
      this.opts = { shake: true, numbers: true, calm: false };
      this.flakes = [];
      const R = EE.rng(3);
      for (let i = 0; i < 260; i++) this.flakes.push({ x: R() * 4000, y: R() * 4000, d: R.range(0.75, 1.5), s: R.range(1.2, 3), k: R(), w: R() * TAU });
      this.env = { time: 0, amb: [0, 0, 0], sprAmb: [0, 0, 0], lan: [0, 0, 1, 0], lanCol: [0.95, 0.56, 0.24], pts: new Float32Array(24), aur: [0, 0, 0], fog: [0, 0, 0], fogA: 0, hurt: [0, 0, 0], cold: 0, grade: [1, 1, 1], vig: 0.42 };
      this.reset(null);
    }
    reset(sim) {
      this.sim = sim;
      this.parts = []; this.corpses = []; this.nums = []; this.pulses = []; this.ghosts = [];
      this.shake = 0; this.kick = [0, 0]; this.flash = 0; this.lamp = { a: 0, v: 0 }; this.scarf = null; this.camX = 0; this.camY = 0; this.zoomK = 1; this.slow = 0; this.stepD = 0; this.foot = 1; this.pvx = 0; this.dawnFlash = 0; this.hurtPulse = 0; this.wind = 0;
      if (sim) { this.camX = sim.p.x; this.camY = sim.p.y - 20; }
    }
    resize(w, h, ratio) {
      this.r.resize(w, h, ratio);
      this.cssW = w; this.cssH = h; this.ratio = ratio;
      this.base = clamp(Math.pow((w * h) / (1180 * 664), 0.43), 0.55, 2.2);
      this.hw = w / this.base / 2; this.hh = h / this.base / 2;
      if (this.sim) this.sim.view = { hw: this.hw, hh: this.hh };
    }

    // ---------------------------------------------------------- particles
    part(s, x, y, o) {
      if (this.parts.length > 1400) return;
      this.parts.push(Object.assign({ s, x, y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 1, life: 0.6, t: 0, a: 0, va: 0, s0: 1, s1: 0, sy: 1, c: [1, 1, 1], al: 1, add: 1, glow: 1 }, o));
    }
    burst(n, fn) { if (this.parts.length > 900) n = Math.ceil(n * 0.4); for (let i = 0; i < n; i++) fn(i, Math.random() * TAU, Math.random()); }
    snowPuff(x, y, n, pow) {
      this.burst(n, (i, a, r) => this.part('puff', x + Math.cos(a) * 6, y + Math.sin(a) * 4, { vx: Math.cos(a) * pow * r, vy: Math.sin(a) * pow * r * 0.6, vz: 20 + r * 50, g: 60, drag: 3, life: 0.45 + r * 0.4, s0: 0.25, s1: 0.75, al: 0.6, add: 0, glow: 0, a, va: r - 0.5, c: [0.95, 0.98, 1] }));
    }
    sparks(x, y, n, pow, c, z) {
      this.burst(n, (i, a, r) => this.part('streak', x, y, { z: z || 8, vx: Math.cos(a) * pow * (0.4 + r), vy: Math.sin(a) * pow * (0.4 + r) * 0.8, vz: r * 160, g: 420, drag: 2.4, life: 0.25 + r * 0.3, s0: 0.34, s1: 0.05, sy: 0.6, c, dir: 1 }));
    }
    num(x, y, v, c, sc) { if (!this.opts.numbers) return; if (this.nums.length > 70) this.nums.shift(); this.nums.push({ x: x + (Math.random() - 0.5) * 14, y, s: String(Math.max(1, Math.round(v))), c, sc, t: 0 }); }
    bump(v, x, y) { if (this.opts.shake && !this.opts.calm) { this.shake = Math.min(1, this.shake + v); } }
    pulse(x, y, r, c, life, o) { this.pulses.push(Object.assign({ x, y, r, c, life, t: 0, s: 'ring', from: 0.25 }, o)); }

    onEvents(evs) {
      const S = this.sim;
      for (const e of evs) {
        const { x, y } = e;
        switch (e.t) {
          case 'hit':
            if (e.a >= 1) this.num(x, y - 18, e.a, e.b ? [1, 0.82, 0.25] : [1, 1, 1], e.b ? 1.05 : 0.72);
            if (Math.random() < 0.5) this.part('glow', x, y - 6, { life: 0.12, s0: 0.35, s1: 0.1, c: [1, 0.9, 0.7], al: 0.8 });
            break;
          case 'burn': this.part('flame', x + (Math.random() - 0.5) * 16, y - 4, { add: 0.2, vz: 50, life: 0.4, s0: 0.35, s1: 0.05, c: [1, 0.5, 0.15] }); break;
          case 'die': this.death(e.a); break;
          case 'boom': this.boom(e); break;
          case 'ring': {
            const big = e.b === 'toll', c = big ? [1, 0.84, 0.45] : [1, 0.86, 0.5];
            this.pulse(x, y - 6, e.a, c, big ? 0.55 : 0.4, { al: 0.85 }); this.pulse(x, y - 6, e.a * 0.8, c, big ? 0.6 : 0.46, { al: 0.4 });
            this.burst(big ? 18 : 9, (i, a, r) => this.part('spark0', x + Math.cos(a) * e.a * 0.4, y + Math.sin(a) * e.a * 0.4, { vx: Math.cos(a) * e.a * 1.6, vy: Math.sin(a) * e.a * 1.5, drag: 2.6, life: 0.4, s0: 0.45, s1: 0, z: 10, a: r * 3 }));
            break;
          }
          case 'shoot': this.part('glow', x + S.p.face * 14, y - 26, { life: 0.09, s0: 0.5, s1: 0.2, c: [1, 0.7, 0.3], al: 0.7 }); break;
          case 'level': this.pulse(x, y - 10, 150, [1, 0.9, 0.55], 0.7, {}); this.burst(26, (i, a, r) => this.part('spark0', x, y - 20, { vx: Math.cos(a) * 210 * (0.5 + r), vy: Math.sin(a) * 190 * (0.5 + r), vz: 90, g: 160, drag: 2, life: 0.9, s0: 0.7, s1: 0, a: r * 6, va: 5 })); break;
          case 'evolve': this.dawnFlash = 0.5; this.bump(0.5); this.pulse(x, y - 10, 420, [1, 0.85, 0.5], 1, {}); this.pulse(x, y - 10, 260, [1, 0.6, 0.4], 0.8, {}); this.burst(60, (i, a, r) => this.part('spark' + (i % 3), x, y - 20, { vx: Math.cos(a) * 420 * (0.3 + r), vy: Math.sin(a) * 380 * (0.3 + r), vz: 160 * r, g: 200, drag: 2, life: 1.3, s0: 1, s1: 0, a: r * 6, va: 6 })); break;
          case 'heal': this.num(x, y - 70, e.a, [0.5, 1, 0.6], 0.9); this.burst(8, (i, a, r) => this.part('glow', x + Math.cos(a) * 16, y - 20 + Math.sin(a) * 10, { vz: 60 + r * 40, life: 0.7, s0: 0.22, s1: 0, c: [0.5, 1, 0.6] })); break;
          case 'hurt': this.bump(0.34); this.hurtPulse = 1; this.num(x, y - 74, e.a, [1, 0.36, 0.3], 1.05); this.sparks(x, y - 20, 9, 200, [1, 0.35, 0.3], 20); break;
          case 'revive': this.dawnFlash = 0.7; this.pulse(x, y, 380, [1, 0.6, 0.25], 0.9, {}); this.fire(x, y, 40, 240); break;
          case 'dash': this.snowPuff(x, y, 9, 130); break;
          case 'grab': this.burst(e.a === 'gift' ? 24 : 4, (i, a, r) => this.part('glow', x, y - 8, { vx: Math.cos(a) * 80 * (e.a === 'gift' ? 2.4 : 1), vy: Math.sin(a) * 70 * (e.a === 'gift' ? 2.4 : 1), life: 0.3 + r * 0.2, s0: 0.16, s1: 0, c: e.a === 'coin' ? [0.85, 0.95, 1] : [[1, 0.8, 0.35], [1, 0.5, 0.45], [0.5, 1, 0.85]][e.b || 0] })); break;
          case 'light': this.bump(0.45); this.dawnFlash = Math.max(this.dawnFlash, 0.35); this.pulse(x, y - 10, 270, [1, 0.68, 0.3], 0.75, {}); this.fire(x, y - 34, 46, 260); break;
          case 'lamp': this.part('glow', x, y, { life: 0.4, s0: 1.2, s1: 0.3, c: [1, 0.8, 0.45] }); this.sparks(x, y, 8, 90, [1, 0.8, 0.4], 0); break;
          case 'slam': this.bump(0.75); this.pulse(x, y, e.a * 1.35, [0.85, 0.95, 1], 0.5, {}); this.snowPuff(x, y, 30, 330); this.stampSoot(x, y, 0, e.a); this.burst(14, (i, a, r) => this.part('shard', x, y, { vx: Math.cos(a) * 260 * r, vy: Math.sin(a) * 200 * r, vz: 160 + 160 * r, g: 620, life: 0.8, s0: 0.8, s1: 0.4, a: r * 6, va: 8, add: 0, glow: 0, c: [0.85, 0.95, 1] })); break;
          case 'strike': this.bump(0.3); this.pulse(x, y, e.a, [1, 0.5, 0.35], 0.3, {}); this.snowPuff(x, y, 12, 190); for (let i = 0; i < 4; i++) this.part('kr_birch', x + (i - 1.5) * 14, y, { life: 0.28, s0: 0.75, s1: 0.75, al: 1, add: 0, glow: 0, a: (i - 1.5) * 0.2 }); break;
          case 'hook': for (let i = 0; i < 26; i++) this.part('chain', x + Math.cos(e.a) * i * 24, y - 20 + Math.sin(e.a) * i * 24, { life: 0.3, s0: 1.3, s1: 1.3, a: e.a, add: 0, glow: 0 }); this.bump(0.25); break;
          case 'trample': this.snowPuff(x, y, 5, 160); break;
          case 'thud': this.snowPuff(x, y, 4, 90); break;
          case 'fade': this.burst(22, (i, a, r) => this.part('puff', x + Math.cos(a) * 40 * r, y - r * 150, { vx: Math.cos(a) * 60, vz: 20, life: 0.8, s0: 1, s1: 1.8, al: 0.5, add: 0, glow: 0.4, c: [0.7, 0.95, 1] })); break;
          case 'clear': this.dawnFlash = 0.6; this.bump(0.6); this.pulse(x, y, 900, [1, 0.88, 0.5], 0.8, {}); break;
          case 'freeze': this.dawnFlash = 0.25; this.pulse(x, y, 900, [0.6, 0.95, 1], 0.9, {}); break;
          case 'bossdown': this.bump(1); this.slow = 1; this.dawnFlash = 0.9; for (let i = 0; i < 3; i++) this.pulse(x, y - 30, 300 + i * 190, i === 1 ? [1, 0.6, 0.4] : [1, 0.9, 0.6], 0.8 + i * 0.25, {}); this.snowPuff(x, y, 40, 420); this.fire(x, y - 40, 60, 330); break;
          case 'boss': this.bump(0.6); break;
          case 'puff': this.snowPuff(x, y, 2, 40); break;
          case 'leaf': if (Math.random() < 0.6) this.part('straw', x, y, { vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, vz: 60, g: 300, life: 0.4, s0: 0.7, s1: 0.2, a: Math.random() * 6, va: 9, c: [0.35, 0.75, 0.45], add: 0, glow: 0 }); break;
        }
      }
    }
    fire(x, y, n, pow) {
      this.burst(n, (i, a, r) => this.part('flame', x, y, { add: 0.25, vx: Math.cos(a) * pow * r, vy: Math.sin(a) * pow * r * 0.7, vz: 50 + 130 * r, g: -40, drag: 2.8, life: 0.4 + r * 0.6, s0: 0.5 + r * 0.6, s1: 0, c: r > 0.6 ? [1, 0.82, 0.35] : [1, 0.42, 0.12], a: (r - 0.5) * 0.6 }));
      this.sparks(x, y, n / 2, pow * 1.4, [1, 0.75, 0.3], 14);
    }
    boom(e) {
      const { x, y } = e, r = e.a, k = e.b;
      const c = { globe: [0.7, 0.95, 1], spire: [0.6, 0.92, 1], star: [1, 0.86, 0.4], ginger: [1, 0.62, 0.3], candle: HUES[e.c || 0], bauble: [0.5, 1, 0.8], fire: [1, 0.5, 0.18] }[k] || [1, 0.8, 0.4];
      this.pulse(x, y, r, c, 0.3, { al: 0.9 });
      // a crowd of blasts at once should light the snow, not white it out
      if (k !== 'spire' && this.flashes.length < 5) { const f = 1 / (1 + this.flashes.length * 0.5); this.part('glow', x, y - 8, { life: 0.2, s0: r / 36, s1: r / 60, c, al: 0.55 * f }); this.flashes.push({ x, y, r: r * 2.6, c, t: 0.2 * f }); }
      if (k === 'globe') { this.snowPuff(x, y, 9, 150); this.burst(9, (i, a, q) => this.part('flake' + (i & 1), x, y, { vx: Math.cos(a) * 190 * q, vy: Math.sin(a) * 160 * q, vz: 70, g: 120, drag: 2, life: 0.8, s0: 0.55, s1: 0.1, a: q * 6, va: 4, c: [0.85, 0.97, 1] })); }
      else if (k === 'spire') { this.part('spire', x, y + 8, { life: 0.55, s0: 0.62, s1: 0.62, rise: 1, add: 0, glow: 0, flip: Math.random() < 0.5 ? -1 : 1 }); this.snowPuff(x, y, 2, 80); }
      else if (k === 'star') { this.sparks(x, y, 9, 260, c, 6); this.burst(5, (i, a, q) => this.part('spark0', x, y, { vx: Math.cos(a) * 160 * q, vy: Math.sin(a) * 130 * q, vz: 120 * q, g: 260, life: 0.6, s0: 0.7, s1: 0, va: 6 })); this.r.layers.soot.put(this.S.scorch, ...this.wrap(x, y), 0.7, 0.55, 0, 0, rgb(0, 0.7, 0), fx(0, 0, 1, 0)); }
      else if (k === 'ginger') { this.fire(x, y - 6, 7, 170); this.burst(6, (i, a, q) => this.part('shard', x, y, { vx: Math.cos(a) * 180 * q, vy: Math.sin(a) * 150 * q, vz: 130, g: 480, life: 0.6, s0: 0.6, s1: 0.3, a: q * 6, va: 9, add: 0, glow: 0, c: [0.75, 0.48, 0.24] })); }
      else if (k === 'candle') { this.sparks(x, y, 10, 250, c, 10); }
      else if (k === 'bauble') { this.sparks(x, y, 10, 260, c, 8); this.bump(0.14); this.burst(8, (i, a, q) => this.part('shard', x, y, { vx: Math.cos(a) * 240 * q, vy: Math.sin(a) * 200 * q, vz: 150, g: 520, life: 0.6, s0: 0.7, s1: 0.4, a: q * 6, va: 12, add: 0, glow: 0, c: i % 2 ? [0.3, 0.7, 0.58] : [0.95, 0.84, 0.5] })); }
      else if (k === 'fire') this.fire(x, y, 8, 150);
    }
    death(e) {
      const { x, y } = e, S = this.sim, p = S.p;
      if (e.boss) { this.corpses.push({ e, x, y, vx: 0, vy: 0, z: 0, vz: 0, rot: 0, vr: 0, t: 0, life: 1.4 }); return; }
      if (Math.abs(x - p.x) > this.hw + 60 || Math.abs(y - p.y) > this.hh + 80) return;
      const d = hypot(x - p.x, y - p.y) || 1, k = 150 + Math.random() * 90;
      if (this.corpses.length < 130) this.corpses.push({ e, x, y, vx: ((x - p.x) / d) * k + e.kx * 0.4, vy: ((y - p.y) / d) * k * 0.7 + e.ky * 0.4, z: e.z || 0, vz: 150, rot: 0, vr: ((x > p.x ? 1 : -1) * (4 + Math.random() * 5)), t: 0, life: 0.42 });
      this.snowPuff(x, y, 3, 90);
      const bits = { gnome: [[0.17, 0.43, 0.45], 'shard', 3], gnomeb: [[0.36, 0.23, 0.39], 'shard', 3], raven: [[0.14, 0.2, 0.26], 'feather', 5], wolf: [[0.34, 0.42, 0.46], 'feather', 4], goat: [[0.86, 0.66, 0.29], 'straw', 10], snowman: [[0.92, 0.96, 1], 'dot', 9], snowhead: [[0.92, 0.96, 1], 'dot', 6], nut: [[0.15, 0.34, 0.48], 'shard', 6], wight: [[0.6, 0.9, 0.95], 'puff', 4], kramp: [[0.35, 0.2, 0.22], 'shard', 5], tannen: [[0.11, 0.33, 0.31], 'straw', 16] }[e.kind];
      if (bits) this.burst(bits[2], (i, a, r) => this.part(bits[1], x, y - 14, { vx: Math.cos(a) * 160 * r, vy: Math.sin(a) * 130 * r, vz: 90 + 110 * r, g: 520, life: 0.55 + r * 0.3, s0: bits[1] === 'dot' ? 0.4 : 0.75, s1: 0.2, a: r * 6, va: 9 * (r - 0.5), add: 0, glow: 0, c: bits[0] }));
      if (e.burnT > 0) this.fire(x, y - 8, e.straw ? 14 : 5, 130);
      if (e.elite) { this.bump(0.35); this.pulse(x, y, 170, [1, 0.85, 0.4], 0.5, {}); }
    }

    // Position in the wrapping footprint texture.
    wrap(x, y) { const T = this.r.TRAIL; return [((x % T) + T) % T, ((y % T) + T) % T]; }
    stamp(x, y, sx, sy, rot, v) { const [a, b] = this.wrap(x, y); this.r.layers.trail.put(this.S.foot, a, b, sx, sy, rot, 0, rgb(v, 0, 0), fx(0, 0, 1, 0)); }
    stampSoot(x, y, v, r) { for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; this.stamp(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.5, r / 30, r / 34, a, 0.55); } }

    // ---------------------------------------------------------- time passing
    update(dt) {
      const S = this.sim, p = S.p;
      this.time += dt;
      this.flashes = (this.flashes || []).filter((f) => (f.t -= dt) > 0);
      if (S.ev.length) { this.onEvents(S.ev); }
      const lead = this.opts.calm ? 0 : 0.16, k = 1 - Math.exp(-dt * 6);
      this.camX += (p.x + p.vx * lead - this.camX) * k; this.camY += (p.y - 22 + p.vy * lead - this.camY) * k;
      this.shake = Math.max(0, this.shake - dt * 2.4); this.dawnFlash = Math.max(0, this.dawnFlash - dt * 1.6); this.hurtPulse = Math.max(0, this.hurtPulse - dt * 1.8); this.slow = Math.max(0, this.slow - dt * 1.4);
      this.wind = Math.sin(this.time * 0.31) * 0.6 + Math.sin(this.time * 0.13 + 2) * 0.7;
      // particles
      let j = 0;
      for (const q of this.parts) {
        q.t += dt; if (q.t >= q.life) continue;
        const f = Math.exp(-dt * q.drag); q.vx *= f; q.vy *= f; q.vz -= q.g * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.z < 0) { q.z = 0; q.vz *= -0.35; q.vx *= 0.6; q.vy *= 0.6; }
        q.a += q.va * dt; this.parts[j++] = q;
      }
      this.parts.length = j; j = 0;
      for (const c of this.corpses) { c.t += dt; if (c.t >= c.life) continue; c.vz -= 620 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z = Math.max(0, c.z + c.vz * dt); c.rot += c.vr * dt; this.corpses[j++] = c; }
      this.corpses.length = j; j = 0;
      for (const n of this.nums) { n.t += dt; if (n.t < 0.75) this.nums[j++] = n; }
      this.nums.length = j; j = 0;
      for (const n of this.pulses) { n.t += dt; if (n.t < n.life) this.pulses[j++] = n; }
      this.pulses.length = j; j = 0;
      for (const n of this.ghosts) { n.t += dt; if (n.t < 0.28) this.ghosts[j++] = n; }
      this.ghosts.length = j;
      if (p.dash > 0) this.ghosts.push({ x: p.x, y: p.y, t: 0, f: this.heroFrame(), face: p.face });
      // lantern on its hook: a damped pendulum driven by your acceleration
      const ax = (p.vx - this.pvx) / Math.max(dt, 1e-3); this.pvx = p.vx;
      this.lamp.v += (-this.lamp.a * 70 - this.lamp.v * 3.4 - clamp(ax, -2600, 2600) * 0.012 + this.wind * 1.2) * dt; this.lamp.a = clamp(this.lamp.a + this.lamp.v * dt, -1, 1);
      this.tail(dt);
      // footprints
      if (!p.ice) {
        this.stepD += p.moving * dt;
        if (this.stepD > (S.hero === 'tilda' ? 5 : 17)) { this.stepD = 0; this.foot *= -1; const a = Math.atan2(p.vy, p.vx), o = this.foot * 6; if (S.hero === 'tilda') { this.stamp(p.x + Math.cos(a + 1.57) * 6, p.y + Math.sin(a + 1.57) * 5, 0.35, 0.7, a + 1.57, 0.8); this.stamp(p.x - Math.cos(a + 1.57) * 6, p.y - Math.sin(a + 1.57) * 5, 0.35, 0.7, a + 1.57, 0.8); } else this.stamp(p.x + Math.cos(a + 1.57) * o, p.y + Math.sin(a + 1.57) * o * 0.8, 0.8, 0.75, a + 1.57, 0.95); }
      }
      for (const e of S.foes) { if (e.def.fly || e.ghost || e.z > 4) continue; const q = Math.floor(e.ph * 2); if (q !== e.fq) { e.fq = q; if (Math.abs(e.x - p.x) < this.hw && Math.abs(e.y - p.y) < this.hh) this.stamp(e.x + (q & 1 ? 5 : -5), e.y, e.def.roll || e.kind === 'snowman' ? e.r / 11 : e.r / 26, e.r / 28, 0, e.boss ? 0.9 : 0.6); } }
      if (S.boss && S.boss.z < 5 && S.boss.wk !== undefined) { const q = Math.floor(S.boss.wk * 2); if (q !== S.boss.wq) { S.boss.wq = q; this.stamp(S.boss.x + (q & 1 ? 26 : -26), S.boss.y, 2, 1.8, 0, 0.9); } }
    }
    // Scarf tail as a verlet chain.
    tail(dt) {
      const p = this.sim.p, n = 8, L = 6.2, ax = p.x - p.face * 5, ay = p.y - (this.sim.hero === 'kit' ? 23 : 37);
      if (!this.scarf) { this.scarf = []; for (let i = 0; i < n; i++) this.scarf.push({ x: ax - i * L, y: ay, px: ax - i * L, py: ay }); }
      const c = this.scarf, h = Math.min(dt, 1 / 30);
      c[0].x = ax; c[0].y = ay;
      for (let i = 1; i < n; i++) { const q = c[i], vx = (q.x - q.px) * 0.93, vy = (q.y - q.py) * 0.93; q.px = q.x; q.py = q.y; q.x += vx + (this.wind * 260 - p.face * 90 + Math.sin(this.time * 7 + i * 0.9) * 130) * h * h * (i * 0.35); q.y += vy + (300 + Math.cos(this.time * 6 + i) * 120) * h * h; }
      for (let k = 0; k < 4; k++) for (let i = 1; i < n; i++) { const a = c[i - 1], b = c[i], dx = b.x - a.x, dy = b.y - a.y, d = hypot(dx, dy) || 1, m = (d - L) / d; if (i === 1) { b.x -= dx * m; b.y -= dy * m; } else { a.x += dx * m * 0.5; a.y += dy * m * 0.5; b.x -= dx * m * 0.5; b.y -= dy * m * 0.5; } }
    }
    heroFrame() { const p = this.sim.p; const f = p.moving > 18 ? Math.floor(p.walk * 6) % 6 : 0; return `${this.sim.hero}_${p.up ? 'b' : 'f'}${f}`; }

    // ---------------------------------------------------------- shadows and light
    shadow(s, x, y, sc, lift) {
      const L = this.r.layers, lan = this.env.lan, v1 = s.v0 + ((s.v1 - s.v0) * Math.min(s.h, s.ay + 3)) / s.h, sh = this._sh || (this._sh = {});
      sh.u0 = s.u0; sh.u1 = s.u1; sh.v0 = s.v0; sh.v1 = v1;
      const h = s.ay * sc, w = s.w * sc * 0.5, z = lift || 0;
      // moon: always down and to the right
      const mx = 0.62, my = 0.36, bx = x + z * mx, by = y + z * my;
      const qx = 0.5 * w, qy = -0.72 * w; // across the shadow, not along it
      L.moon.quad4(sh, bx + mx * h + qx, by + my * h + qy, bx + mx * h - qx, by + my * h - qy, bx - qx, by - qy * 0.8, bx + qx, by + qy * 0.8, 0, rgb(0, this.moonK, 0), fx(0, 0, 1, 0));
      const dx = x - lan[0], dy = y - lan[1], d = hypot(dx, dy);
      if (d < lan[2] * 1.02 && d > 6 && lan[3] > 0.05) {
        const ux = dx / d, uy = dy / d, len = Math.min(h * (0.45 + d / 150), 330), k = Math.min(1, (1 - d / (lan[2] * 1.05)) * 2.2), px = -uy * w * 0.82, py = ux * w * 0.62, g = 1 + len / 260, ox = x + ux * z, oy = y + uy * z * 0.8;
        L.mask.quad4(sh, ox + ux * len - px * g, oy + uy * len - py * g, ox + ux * len + px * g, oy + uy * len + py * g, ox + px, oy + py, ox - px, oy - py, 0, rgb(k, 0, 0), fx(0, 0, 1, 0));
      }
    }
    blob(x, y, r, k) { this.r.layers.moon.put(this.S.blob, x, y, r / 26, r / 26, 0, 0, rgb(0, k === undefined ? 1 : k, 0), fx(0, 0, 1, 0)); }
    light(x, y, r, c, k) {
      const s = r / 128;
      this.r.layers.light.put(this.S.light, x, y, s, s * 0.86, 0, 0, rgb(c[0] * k * 0.5, c[1] * k * 0.5, c[2] * k * 0.5), 0);
      if (this.nPts < 6 && r > 90) { const p = this.env.pts, i = this.nPts++ * 4; p[i] = x; p[i + 1] = y; p[i + 2] = r; p[i + 3] = 0.9; }
    }

    // ---------------------------------------------------------- the frame
    draw(dt) {
      const S = this.sim, p = S.p, L = this.r.layers, spr = this.S, T = this.time, env = this.env;
      const shk = this.shake * this.shake * 15, ox = Math.sin(T * 71) * shk, oy = Math.cos(T * 83) * shk;
      this.r.cam.x = this.camX + ox; this.r.cam.y = this.camY + oy; this.r.cam.zoom = this.base * this.ratio;
      const x0 = this.camX - this.hw, x1 = this.camX + this.hw, y0 = this.camY - this.hh, y1 = this.camY + this.hh;
      // sky
      const k = S.t / EE.data.NIGHT; let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= k) i++;
      let sky = mixSky(SKY[i], SKY[i + 1], clamp((k - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]), 0, 1));
      if (S.endless) sky = SKY[4]; else if (S.dawn > 0) sky = mixSky(sky, DAWN, EE.easeOut(S.dawn));
      env.time = T; env.amb = sky[1]; env.sprAmb = sky[1].map((v) => v * 1.06 + 0.1);
      env.aur = sky[2]; env.fog = sky[3]; env.fogA = sky[4]; env.grade = sky[5].map((v) => v * (1 + this.dawnFlash * (this.opts.calm ? 0.15 : 0.55)));
      const low = clamp(1 - p.hp / S.st.maxhp / 0.35, 0, 1);
      const pulse = Math.max(this.hurtPulse, low * (0.55 + 0.25 * Math.sin(T * 5)));
      env.hurt = [0.62 * (pulse > 0 ? 1 : 0), 0.07, 0.1].map((v) => v); env.hurt[0] *= Math.min(1, pulse * 1.4);
      env.cold = Math.max(p.chill * 0.6, S.freeze > 0 ? 0.55 : 0);
      this.moonK = S.dawn > 0 ? 0.5 + S.dawn * 0.4 : 0.62;
      this.nPts = 0; env.pts.fill(0);
      // your lantern
      const fl = 1 + Math.sin(T * 11) * 0.018 + Math.sin(T * 23.7) * 0.014;
      const hand = this.lanternAt();
      env.lan = [hand.x, p.y + 2, (285 + 9 * Math.min(12, S.lit)) * Math.sqrt(S.st.area) * fl, (S.over ? 0.35 : 1.12) * (1 - S.dawn * 0.75)];

      const items = this.items; items.length = 0;
      // scenery
      S.world.each(x0 - 130, y0 - 40, x1 + 130, y1 + 230, (c) => { for (const o of c.objs) if (o.x > x0 - 140 && o.x < x1 + 140 && o.y > y0 - 30 && o.y < y1 + 230) { if (o.flat) this.flat(o); else items.push({ y: o.y, k: 0, o }); } });
      for (const b of S.brz) if (b.x > x0 - 200 && b.x < x1 + 200 && b.y > y0 - 200 && b.y < y1 + 200) items.push({ y: b.y, k: 1, o: b });
      for (const e of S.foes) if (e.boss || (e.x > x0 - 80 && e.x < x1 + 80 && e.y > y0 - 50 && e.y < y1 + 130)) items.push({ y: e.y, k: e.boss ? 3 : 2, o: e });
      for (const c of this.corpses) items.push({ y: c.y, k: 4, o: c });
      for (const d of S.drops) if (d.x > x0 - 20 && d.x < x1 + 20 && d.y > y0 - 20 && d.y < y1 + 40) items.push({ y: d.y, k: 5, o: d });
      for (const g of S.guards) items.push({ y: g.y, k: 6, o: g });
      items.push({ y: p.y, k: 7, o: p });
      items.sort((a, b) => a.y - b.y);
      this.ground(x0, y0, x1, y1);
      for (const q of items) switch (q.k) {
        case 0: this.scenery(q.o); break;
        case 1: this.brazier(q.o); break;
        case 2: this.foe(q.o); break;
        case 3: this['b_' + q.o.kind](q.o, 0, 1); break;
        case 4: this.corpse(q.o); break;
        case 5: this.pickup(q.o); break;
        case 6: this.guard(q.o); break;
        case 7: if (!S.over || this.time) this.player(p); break;
      }
      this.air();
      this.particles();
      this.weather(x0, y0);
      this.text();
      this.r.frame(env, dt);
    }

    flat(o) { const s = this.S[o.s]; this.r.layers.decal.put(s, o.x, o.y, o.flip * o.sc, o.sc, 0, o.y, WHITE, LIT); }
    scenery(o) {
      const S = this.sim, p = S.p, s = this.S[o.s], T = this.time, sc = o.sc, L = this.r.layers;
      const w = s.w * sc * 0.36, tall = s.ay * sc;
      // fade what you walk behind
      const hid = tall > 70 && p.y < o.y - 4 && p.y > o.y - tall * 0.86 && Math.abs(p.x - o.x) < w + 12;
      o.fade = lerp(o.fade === undefined ? 1 : o.fade, hid ? 0.42 : 1, 0.12);
      this.shadow(s, o.x, o.y, sc);
      const sway = o.sway ? (Math.sin(T * 1.1 + o.x * 0.013 + o.y * 0.02) * 1.6 + this.wind * 2.4) * o.sway * sc : 0;
      const l = o.x - (o.flip > 0 ? s.ax : s.w - s.ax) * sc, r = l + s.w * sc, t = o.y - s.ay * sc, b = t + s.h * sc, q = o.flip > 0 ? s : (o.fs || (o.fs = { u0: s.u1, u1: s.u0, v0: s.v0, v1: s.v1 }));
      L.sprite.quad4(q, l + sway, t, r + sway, t, r, b, l, b, o.y, rgb(1, 1, 1, o.fade), LIT);
      if (o.light) { // house windows
        for (const k of [-56, 56]) { L.glow.put(this.S.glow, o.x + k, o.y - 40, 0.9, 0.9, 0, 0, rgb(1, 0.62, 0.25, 0.42 * o.fade), fx(0, 1, 0, 1)); this.light(o.x + k * 1.05, o.y + 26, 150, [1, 0.6, 0.28], 0.85); }
        if (Math.random() < 0.05) this.part('puff', o.x + 47 * 1, o.y - 176, { vx: 8 + this.wind * 12, vz: 22, life: 3.4, s0: 0.3, s1: 1.4, al: 0.42, add: 0, glow: 0.2, c: [0.72, 0.8, 0.88], va: 0.3, drag: 0 });
      } else if (o.lamp) { // lamps light as the lamplighter goes by
        if (!o.on && hypot(p.x - o.x, p.y - o.y) < 84) { o.on = 0.01; S.emit('lamp', o.x, o.y - 96); }
        if (o.on) { o.on = Math.min(1, o.on + 0.05); const f = o.on * (0.94 + 0.06 * Math.sin(T * 9 + o.x)); L.glow.put(this.S.glow, o.x, o.y - 96, 0.75, 0.75, 0, 0, rgb(1, 0.76, 0.4, 0.95 * f), fx(0, 1, 0, 1)); this.light(o.x, o.y + 4, 215, [1, 0.68, 0.34], 1 * f); }
      } else if (o.rune) L.glow.put(this.S.glow, o.x, o.y - 38, 0.55, 0.7, 0, 0, rgb(0.3, 0.95, 0.9, 0.16 + 0.12 * Math.sin(T * 1.6 + o.x)), fx(0, 1, 0, 1));
    }
    flames(x, y, h, n, k) {
      const L = this.r.layers.glow, f = this.S.flame, T = this.time;
      for (let i = 0; i < n; i++) { const ph = T * (5 + i * 1.3) + i * 2.1, w = 0.8 + 0.25 * Math.sin(ph * 1.7), q = h * (0.8 + 0.3 * Math.sin(ph)); L.put(f, x + (i - (n - 1) / 2) * h * 0.36 + Math.sin(ph) * 2, y, (h / 46) * w, q / 40, Math.sin(ph * 0.8) * 0.14 + this.wind * 0.08, 0, rgb(1, 0.34, 0.08, 0.85 * k), fx(0, 0.2, 1, 1)); L.put(f, x + (i - (n - 1) / 2) * h * 0.26, y + 1, (h / 82) * w, q / 62, 0, 0, rgb(1.0, 0.84, 0.36, k), fx(0, 0.3, 1, 1)); }
    }
    brazier(b) {
      const s = this.S.brazier, L = this.r.layers;
      this.shadow(s, b.x, b.y, 1.1); this.blob(b.x, b.y, 24);
      L.sprite.put(s, b.x, b.y, 1.1, 1.1, 0, b.y, WHITE, LIT);
      if (b.lit > 0) { const k = Math.min(1, b.lit / 4); this.flames(b.x, b.y - 40, 40, 3, 0.4 + 0.6 * k); this.light(b.x, b.y + 4, 330, [1, 0.6, 0.27], 1.25 * k + 0.3); if (Math.random() < 0.3) this.part('dot', b.x + (Math.random() - 0.5) * 30, b.y - 50, { vz: 70, vx: this.wind * 20, life: 1.2, s0: 0.09, s1: 0.02, c: [1, 0.6, 0.2] }); }
      else if (b.used) { L.glow.put(this.S.glow, b.x, b.y - 40, 0.5, 0.25, 0, 0, rgb(1, 0.35, 0.1, 0.5 + 0.12 * Math.sin(this.time * 3)), fx(0, 1, 0, 1)); this.light(b.x, b.y, 120, [1, 0.45, 0.2], 0.4); }
      else if (b.prog > 0) { this.flames(b.x, b.y - 40, 14 + 20 * b.prog, 2, b.prog); this.light(b.x, b.y, 80 + 160 * b.prog, [1, 0.6, 0.27], b.prog); }
    }

    // Marks on the snow: zones, warnings, rings, glows under elites.
    ground(x0, y0, x1, y1) {
      const S = this.sim, L = this.r.layers, spr = this.S, T = this.time, D = L.decal;
      for (const z of S.zones) {
        const k = Math.min(1, z.t * 6, (z.life - z.t) * 2.5);
        if (z.k === 'ember' || z.k === 'fire' || z.k === 'wildfire') {
          if (z.x < x0 - 60 || z.x > x1 + 60 || z.y < y0 - 60 || z.y > y1 + 60) continue;
          if (!z.st) { z.st = 1; L.soot.put(spr.scorch, ...this.wrap(z.x, z.y), z.r / 26, z.r / 32, 0, 0, rgb(0, 0.75, 0), fx(0, 0, 1, 0)); }
          const big = z.k === 'wildfire' ? 1.5 : 1;
          D.put(spr.glow, z.x, z.y, z.r / 40, z.r / 54, 0, 0, rgb(1, 0.4, 0.1, 0.34 * k), fx(0, 0.3, 1, 1));
          this.flames(z.x, z.y + 5, 19 * big * (0.75 + 0.25 * Math.sin(T * 6 + z.x)), 2, k * 0.9);
          this.light(z.x, z.y, z.r * 3, [1, 0.5, 0.2], 0.36 * k);
        } else if (z.k === 'blizzard') {
          D.put(spr.disc, z.x, z.y, z.r / 122, z.r / 122, 0, 0, rgb(0.75, 0.93, 1, 0.2 * k), UNLIT);
          for (let i = 0; i < 3; i++) if (Math.random() < 0.9) { const a = Math.random() * TAU, r = z.r * (0.35 + Math.random() * 0.7); this.part(Math.random() < 0.3 ? 'flake0' : 'streak', z.x + Math.cos(a) * r, z.y + Math.sin(a) * r * 0.9, { vx: -Math.sin(a) * 290, vy: Math.cos(a) * 250, vz: 30, life: 0.42, s0: 0.45, s1: 0.1, sy: 0.7, c: [0.8, 0.95, 1], al: 0.75, dir: 1, drag: 0.5 }); }
          this.light(z.x, z.y, z.r * 1.6, [0.4, 0.75, 1], 0.4 * k);
        } else if (z.k === 'brazier') D.put(spr.dash, z.x, z.y, z.r / 122, z.r / 122, T * 0.16, 0, rgb(1, 0.72, 0.34, 0.55 * k), UNLIT);
      }
      const b = S.near;
      if (b && !b.used) { // the circle to stand in
        const on = b.on ? 1 : 0.5; D.put(spr.dash, b.x, b.y, 92 / 122, 92 / 122, T * 0.2, 0, rgb(1, 0.86, 0.55, 0.62 * on), UNLIT);
        if (b.prog > 0) { const n = Math.round(b.prog * 36); for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / 36) * TAU; D.put(spr.px, b.x + Math.cos(a) * 80, b.y + Math.sin(a) * 80, 1.15, 0.8, a + Math.PI / 2, 0, rgb(1, 0.68, 0.28, 1), UNLIT); } }
      }
      for (const w of S.warns) {
        const q = w.t / w.max, blink = 0.75 + 0.25 * Math.sin(q * 30);
        if (w.k === 'circle') { D.put(spr.disc, w.x, w.y, w.r / 122, w.r / 122, 0, 0, rgb(0.86, 0.12, 0.16, 0.42 * blink), UNLIT); D.put(spr.disc, w.x, w.y, (w.r / 122) * q, (w.r / 122) * q, 0, 0, rgb(0.95, 0.2, 0.2, 0.42), UNLIT); }
        else { const c = Math.cos(w.a), n = Math.sin(w.a), hw = w.w / 2; const quad = (len, a) => D.quad4(spr.px, w.x - n * hw, w.y + c * hw, w.x - n * hw + c * len, w.y + c * hw + n * len, w.x + n * hw + c * len, w.y - c * hw + n * len, w.x + n * hw, w.y - c * hw, 0, rgb(0.9, 0.14, 0.18, a), UNLIT); quad(w.len, 0.3 * blink); quad(w.len * q, 0.3); }
      }
      for (const r of S.rings) if (r.r > 0) { // a thin band: only the edge hurts
        const n = Math.min(150, Math.ceil(r.r / 5) + 12), seg = (TAU * r.r) / n / 8 * 1.15, a = 0.55 + 0.45 * (1 - r.r / r.max);
        for (let i = 0; i < n; i++) { const q = (i / n) * TAU, c = Math.cos(q), t = Math.sin(q); D.put(spr.px, r.x + c * r.r, r.y + t * r.r, seg, r.w / 8, q + Math.PI / 2, 0, rgb(0.9, 0.14, 0.16, 0.45 * a), UNLIT); D.put(spr.px, r.x + c * r.r, r.y + t * r.r, seg, 0.7, q + Math.PI / 2, 0, rgb(1, 0.75, 0.6, a), UNLIT); }
        if (Math.random() < 0.8) { const q = Math.random() * TAU; this.snowPuff(r.x + Math.cos(q) * r.r, r.y + Math.sin(q) * r.r, 2, 60); }
      }
      for (const q of this.pulses) { const t = q.t / q.life, r = q.r * lerp(q.from, 1, EE.easeOut(t)) / 119; L.glow.put(spr[q.s], q.x, q.y, r, r, 0, 0, rgb(q.c[0], q.c[1], q.c[2], (1 - t) * (q.al || 0.8)), fx(0, 0.8, 0, 1)); }
      for (const f of this.flashes) this.light(f.x, f.y, f.r, f.c, f.t * 5);
    }

    // ---------------------------------------------------------- creatures
    pose(e, o) { // sprite name and squash for a creature
      const t = e.ph * TAU, d = e.def; o.rot = 0; o.sx = 1; o.sy = 1; o.dy = 0;
      let n = e.kind;
      if (d.fr) n += Math.floor(((e.ph % 1) + 1) % 1 * d.fr) % d.fr;
      if (d.roll) { o.rot = e.ph * 4.4 * e.face; o.dy = -e.r * 0.9; if (e.st === 1) { const s = Math.sin(e.tm * 60) * 0.1; o.sx = 1.1 + s; o.sy = 1.1 - s; } }
      else if (e.kind === 'snowman') { const h = Math.abs(Math.sin(t)); o.dy = -h * 7; o.sy = 0.95 + h * 0.08; o.sx = 1.05 - h * 0.08; o.rot = Math.sin(t) * 0.05; }
      else if (e.ghost) o.dy = -8 + Math.sin(t) * 5;
      else if (e.kind === 'gnome' || e.kind === 'gnomeb') { o.rot = Math.sin(t) * 0.09; o.dy = -Math.abs(Math.sin(t)) * 3; }
      else if (e.kind === 'nut') { o.rot = Math.sin(t) * 0.05; if (e.st === 1) o.rot = -0.12 * e.face; }
      if (e.ai === 'lunge') { if (e.st === 1) { o.sy = 0.78; o.sx = 1.1; n = 'wolf0'; } else if (e.st === 2) { o.sx = 1.16; o.sy = 0.94; } }
      if (e.ai === 'ram' && e.st === 1) { o.rot = 0.16 * e.face; o.dx = Math.sin(e.tm * 70) * 1.6; n = 'goat0'; }
      if (e.ai === 'hop' && e.st === 1) { o.rot = 0.2 * e.face; }
      if (e.ai === 'ambush' && e.st === 1) { o.rot = Math.sin(e.tm * 70) * 0.05; o.sy = 1.05; }
      return n;
    }
    foe(e) {
      const o = this._o || (this._o = {}), L = this.r.layers; o.dx = 0;
      if (e.under) { // a tree like any other, apart from the blink
        const q = this.S.pine0; this.shadow(q, e.x, e.y, 1); this.blob(e.x, e.y, 30); L.sprite.put(q, e.x, e.y, 1, 1, Math.sin(this.time * 0.9 + e.id) * 0.008, e.y, WHITE, 0);
        const k = Math.sin(this.time * 0.8 + e.id * 1.7) > 0.72 ? 1 : 0; if (k) for (const i of [-10, 10]) { L.glow.put(this.S.glow, e.x + i, e.y - 76, 0.16, 0.12, 0, 0, rgb(1, 0.5, 0.2, 0.9), fx(0, 1, 0, 1)); L.glow.put(this.S.dot, e.x + i, e.y - 76, 0.16, 0.12, 0, 0, rgb(1, 0.72, 0.35, 1), fx(0, 0, 0, 1)); }
        return;
      }
      const s = this.S[this.pose(e, o)], sc = e.elite ? 1.55 : 1, z = e.z || 0;
      if (s === undefined) return;
      if (!e.def.roll) this.shadow(s, e.x, e.y, sc, z); this.blob(e.x + z * 0.4, e.y + z * 0.2, e.r * (z > 20 ? 0.7 : 1.05), z > 20 ? 0.6 : 1);
      if (e.elite) { L.decal.put(this.S.glow, e.x, e.y, e.r / 15, e.r / 22, 0, 0, rgb(1, 0.78, 0.3, 0.7 + 0.2 * Math.sin(this.time * 5)), fx(0, 0.7, 1, 1)); L.decal.put(this.S.dash, e.x, e.y, (e.r * 1.6) / 122, (e.r * 1.25) / 122, this.time, 0, rgb(1, 0.85, 0.45, 0.9), UNLIT); }
      let tint = WHITE, f = fx(e.flash * 0.6, 0, 0, 0);
      const cold = this.sim.freeze > 0 || e.stun > 0;
      if (cold) { tint = rgb(0.6, 0.88, 1); f = fx(e.flash * 0.85, 0, 0.5, 0.1); } else if (e.slow > 0) tint = rgb(0.62, 0.86, 1); else if (e.burnT > 0) tint = rgb(1, 0.72, 0.55);
      const h = e.flash * 0.1;
      const x = e.x + o.dx, y = e.y + o.dy - z;
      if (e.ghost) tint = cold ? tint : rgb(1, 1, 1, 0.86);
      L.sprite.put(s, x, y, e.face * sc * (o.sx + h), sc * (o.sy - h), o.rot, e.y, tint, f);
      if (e.ghost) { L.glow.put(this.S.glow, e.x, y - 50 * sc, 0.5 * sc, 0.5 * sc, 0, 0, rgb(0.4, 0.95, 1, 0.3), fx(0, 1, 0, 1)); }
      if (e.burnT > 0) { L.glow.put(this.S.flame, e.x, e.y - 6, 0.5 * sc, 0.55 * sc * (1 + 0.2 * Math.sin(this.time * 17 + e.id)), 0, 0, rgb(1, 0.42, 0.1, 0.72), fx(0, 0.25, 1, 1)); if (e.id % 3 === 0) this.light(e.x, e.y, 90, [1, 0.5, 0.2], 0.45); }
      if (e.kind === 'bauble' && e.st === 1) { L.glow.put(this.S.glow, e.x, e.y - 14, 0.8, 0.8, 0, 0, rgb(1, 0.3, 0.2, 0.5 + 0.5 * Math.sin(e.tm * 40)), fx(0, 1, 0, 1)); L.decal.put(this.S.disc, e.x, e.y, 74 / 122, 74 / 122, 0, 0, rgb(0.9, 0.14, 0.18, 0.28), UNLIT); }
      if (e.kind === 'nut' && e.st === 1) L.glow.put(this.S.glow, e.x + e.face * 2, e.y - 56, 0.3, 0.3, 0, 0, rgb(1, 0.3, 0.2, 0.9), fx(0, 1, 0, 1));
      if (e.elite && e.hp < e.max) this.bar(e.x, e.y + 12, 46, e.hp / e.max, [1, 0.78, 0.3]);
    }
    bar(x, y, w, k, c) { const L = this.r.layers.text, s = this.S.px; L.put(s, x, y, (w + 4) / 8, 1, 0, 0, rgb(0.05, 0.13, 0.16, 0.92), 0); L.put(s, x - (w * (1 - k)) / 2, y, (w * k) / 8, 0.55, 0, 0, rgb(c[0], c[1], c[2], 1), 0); }
    corpse(c) {
      const e = c.e, t = c.t / c.life, L = this.r.layers;
      if (e.boss) { const q = Object.assign({}, e, { x: c.x + Math.sin(c.t * 60) * 3 * (1 - t), y: c.y }); this['b_' + e.kind](q, 0.3 + t * 0.7, 1 - smooth(0.5, 1, t)); if (Math.random() < 0.7) this.fire(c.x + (Math.random() - 0.5) * 120, c.y - Math.random() * 120, 3, 90); return; }
      const o = this._o || (this._o = {}); const s = this.S[this.pose(e, o)]; if (!s) return;
      const sc = (e.elite ? 1.55 : 1) * (1 - t * 0.35), up = s.h * 0.35;
      L.sprite.put({ u0: s.u0, u1: s.u1, v0: s.v0, v1: s.v1, w: s.w, h: s.h, ax: s.w / 2, ay: s.h * 0.55 }, c.x, c.y - c.z - up, e.face * sc, sc, c.rot, c.y, rgb(0.86, 0.95, 1, 1 - t * t), fx(Math.max(0, 0.7 - t * 2), 0, 0.25 + t * 0.6, 0.15));
    }

    // Boss puppets. f: extra flash, al: opacity.
    bp(n, x, y, sx, sy, rot, base, f, al, tint) { this.r.layers.sprite.put(this.S[n], x, y, sx, sy, rot || 0, base, tint || rgb(1, 1, 1, al), f); }
    b_cat(e, fl, al) {
      const F = e.face, z = e.z || 0, T = this.time, w = (e.wk || 0) * TAU, f = fx(Math.max(e.flash * 0.3, fl), 0, 0, 0), air = e.bs === 'leap', cr = e.bs === 'crouch' ? 1 : 0;
      const y = e.y - z, by = y - 58 + cr * 20 + Math.sin(w * 2) * 2, x = e.x;
      this.blob(e.x, e.y, 104 - z * 0.2, 1); this.shadow(this.S.cat_body, e.x, e.y + 8, 0.9, z);
      // tail
      for (let i = 0; i < 9; i++) { const q = i / 8, a = Math.sin(T * 2.2 - i * 0.45) * 0.5; this.bp('cat_tail', x - F * (92 + Math.sin(q * 1.9) * 58 + a * 10), by - 12 - q * 104 + a * 16 * q, 0.92 - q * 0.36, 0.92 - q * 0.36, 0, e.y - 4, f, al); }
      const paw = (px, ph, far) => { const l = air ? 0 : Math.max(0, Math.sin(w + ph)) * 13, sw = air ? F * (px * F > 0 ? 30 : -34) : Math.cos(w + ph) * 12; this.bp('cat_paw', x + px + sw, y - l + (far ? -9 : 5) - (air ? 16 : 0), F, (cr ? 0.75 : 1) * (far ? 0.92 : 1), air ? -F * (px * F > 0 ? 0.75 : -0.75) : 0, e.y, far ? fx(e.flash * 0.5, 0, 0, 0) : f, al, far ? rgb(0.7, 0.72, 0.76, al) : null); };
      paw(F * 58, 0, 1); paw(-F * 52, 2.6, 1);
      this.bp('cat_body', x, by + 22, F, (cr ? 0.9 : 1) * (1 + Math.sin(T * 2.4) * 0.012), air ? -F * 0.1 : 0, e.y, f, al);
      paw(F * 78, 3.1); paw(-F * 74, 5.6);
      const hx = x + F * (104 + (e.bs === 'swipe' ? 16 : 0)), hy = by - 26 + cr * 14 + Math.sin(T * 1.7) * 2;
      this.bp('cat_head', hx, hy, F, 1, F * (Math.sin(T * 1.3) * 0.04 + (e.bs === 'hiss' ? -0.14 : 0)), e.y + 2, f, al);
      for (const s of [-1, 1]) this.r.layers.glow.put(this.S.glow, hx + s * 33, hy - 10, 0.7, 0.55, 0, 0, rgb(1, 0.72, 0.15, (0.42 + 0.2 * e.rage) * al), fx(0, 1, 0, 1));
      this.light(hx, e.y + 10, 170, [1, 0.7, 0.2], 0.4 * al);
    }
    b_mari(e, fl, al) {
      const F = e.face, T = this.time, f = fx(Math.max(e.flash * 0.3, fl), 0, 0, 0), ch = e.bs === 'charge', rear = e.bs === 'rear';
      if (e.bs === 'fade') al *= 0.25;
      const lean = (ch ? 0.34 : rear ? -0.2 : 0.03) * F, y = e.y + Math.sin(T * 3) * 2, x = e.x, bob = Math.sin((e.wk || 0) * TAU) * 4;
      this.blob(e.x, e.y, 66); this.shadow(this.S.mari_body0, e.x, e.y, 0.9);
      const fr = Math.floor(T * 7) % 4;
      const hx = x + Math.sin(lean) * 196 + F * 14, hy = y - 188 * Math.cos(lean) + bob;
      // ribbons streaming from the crown
      const cols = [[0.83, 0.15, 0.2], [0.85, 0.62, 0.2], [0.17, 0.5, 0.5], [0.83, 0.15, 0.2], [0.93, 0.93, 0.9]];
      for (let k = 0; k < 5; k++) for (let i = 0; i < 9; i++) { const q = i / 9, wv = Math.sin(T * 4.4 - i * 0.6 + k) * 9 * q, bx = hx - F * (24 + q * (66 + k * 9) * (ch ? 1.7 : 1)), byy = hy - 34 + k * 7 + q * q * (ch ? 20 : 78) + wv; this.r.layers.sprite.put(this.S.scarf, bx, byy, 0.95, 0.85, F * (ch ? 0.1 : 0.7 * q) + wv * 0.03, e.y - 3, rgb(...cols[k], al), f); }
      this.bp('mari_body' + fr, x, y, F, 1, lean, e.y, f, al);
      const jaw = ch ? 0.5 : e.bs === 'toll' ? 0.34 + 0.2 * Math.sin(T * 26) : e.bs === 'ribbons' ? 0.4 : 0.1 + 0.08 * Math.sin(T * 5), tilt = lean * 0.6 + (rear ? -0.3 * F : 0.12 * F);
      const jx = hx + F * 8, jy = hy + 14;
      this.bp('mari_jaw', jx, jy, F, 1, tilt + jaw * F, e.y, f, al);
      this.bp('mari_skull', hx, hy, F, 1, tilt, e.y + 1, f, al);
      const c = Math.cos(tilt), s = Math.sin(tilt), ex = hx + F * 16 * c + 17 * s, ey = hy + F * 16 * s - 17 * c;
      this.r.layers.glow.put(this.S.glow, ex, ey, 0.95, 0.95, 0, 0, rgb(0.3, 0.95, 1, (0.6 + 0.25 * Math.sin(T * 6)) * al), fx(0, 1, 0, 1));
      this.light(hx, e.y + 10, 230, [0.3, 0.8, 1], (0.5 + 0.35 * e.rage) * al);
    }
    b_krampus(e, fl, al) {
      const F = e.face, T = this.time, w = (e.wk || 0) * TAU, f = fx(Math.max(e.flash * 0.3, fl), 0, 0, 0), st = e.bs;
      const up = st === 'windup' ? Math.sin(Math.min(1, 1 - e.bt / 0.7) * Math.PI * 0.5) : 0, bob = Math.sin(w * 2) * 4, y = e.y - up * 40, x = e.x;
      this.blob(e.x, e.y, 80); this.shadow(this.S.kr_body, e.x, e.y, 1.05, up * 40);
      const by = y + bob * 0.4;
      const arm = (s, rot, tool) => {
        const ax = x + s * 66, ay = by - 138 + bob * 0.5;
        this.bp('kr_arm', ax, ay, s, 1.08, rot, e.y, f, al);
        const l = 80, hx = ax - Math.sin(rot) * l, hy = ay + Math.cos(rot) * l;
        if (tool === 'birch') this.bp('kr_birch', hx, hy + 4, 1, 1, rot * 0.3 + (st === 'birch' ? Math.sin(T * 24) * 0.8 : Math.sin(T * 2) * 0.1), e.y + 1, f, al);
        else for (let i = 0; i < 7; i++) this.bp('chain', hx + Math.sin(T * 3 + i * 0.5) * i * 2.4, hy + 6 + i * 13, 1.1, 1.1, 1.57 + Math.sin(T * 3 + i * 0.5) * 0.3, e.y, f, al);
      };
      const swing = Math.sin(w) * 0.28, raise = st === 'windup' || st === 'call' ? 2.5 : st === 'birch' ? 2.2 : 0;
      arm(-F, F * (raise ? -raise : swing - 0.15) * -1, st === 'hook' || st === 'coal' ? 'chain' : 'chain');
      this.bp('kr_body', x, by, F, 1 + Math.sin(T * 2) * 0.01, Math.sin(w) * 0.03, e.y, f, al);
      arm(F, F * (raise ? -raise : st === 'coal' ? -1.4 + Math.sin(T * 14) * 0.5 : -swing - 0.15), 'birch');
      const hx = x + F * 6, hy = by - 172 + bob;
      this.bp('kr_head', hx, hy, F, 1, Math.sin(T * 1.6) * 0.05 + (st === 'call' ? -0.16 * F : 0), e.y + 2, f, al);
      for (const s of [-1, 1]) this.r.layers.glow.put(this.S.glow, hx + s * 18, hy - 8, 0.7, 0.6, 0, 0, rgb(1, 0.5, 0.12, (0.7 + 0.3 * Math.sin(T * 9)) * al), fx(0, 1, 0, 1));
      this.light(e.x, e.y + 8, 260 + 90 * e.rage, [1, 0.32, 0.16], (0.55 + 0.4 * e.rage) * al);
      if (e.rage && Math.random() < 0.5) this.part('dot', x + (Math.random() - 0.5) * 130, y - Math.random() * 160, { vz: 90, life: 0.9, s0: 0.12, s1: 0.02, c: [1, 0.45, 0.15] });
    }

    guard(g) { const s = this.S['ging' + (Math.floor(g.ph * 4) % 4)]; this.shadow(s, g.x, g.y, g.sc); this.blob(g.x, g.y, 11 * g.sc); this.r.layers.sprite.put(s, g.x, g.y - Math.abs(Math.sin(g.ph * 6)) * 3, g.face * g.sc, g.sc, Math.sin(g.ph * 6) * 0.1, g.y, WHITE, fx(g.life < 1 ? 0.4 + 0.4 * Math.sin(g.life * 40) : 0, 0, 0, 0.25)); }
    pickup(d) {
      const L = this.r.layers, T = this.time, bob = Math.sin(T * 3.4 + d.x * 0.1) * 2.4, z = d.z + 8 + bob;
      if (d.k === 'spark') { const s = this.S['spark' + d.tier], k = 0.8 + 0.12 * Math.sin(T * 6 + d.y), c = [[1, 0.75, 0.25], [1, 0.4, 0.4], [0.35, 1, 0.85]][d.tier]; this.blob(d.x, d.y + 3, 6, 0.7); L.glow.put(this.S.glow, d.x, d.y - z, 0.34 + d.tier * 0.12, 0.34 + d.tier * 0.12, 0, 0, rgb(...c, 0.5), fx(0, 1, 0, 1)); L.glow.put(s, d.x, d.y - z, k, k, Math.sin(T * 2 + d.x) * 0.24, 0, WHITE, UNLIT); return; }
      const s = this.S[d.k], sc = d.k === 'coin' ? 0.72 * Math.max(0.2, Math.abs(Math.cos(T * 3 + d.x))) : 1, big = d.k === 'gift' ? 1.15 + 0.05 * Math.sin(T * 6) : d.k === 'coin' ? 0.72 : 0.95;
      this.blob(d.x, d.y + 4, 11, 0.9);
      if (d.k !== 'coin') { L.glow.put(this.S.glow, d.x, d.y - z, 0.95, 0.95, 0, 0, rgb(1, 0.8, 0.4, 0.4 + 0.12 * Math.sin(T * 4)), fx(0, 1, 0, 1)); this.light(d.x, d.y, 110, [1, 0.75, 0.4], 0.5); }
      if (d.k === 'gift') L.glow.put(this.S.beam, d.x, d.y - 4, 1.3, 1.5, 0, 0, rgb(1, 0.8, 0.4, 0.42), fx(0, 1, 0, 1));
      L.sprite.put(s, d.x, d.y - z, d.k === 'coin' ? sc : big, big, 0, d.y, WHITE, fx(0, 0, 0, 0.6));
    }

    lanternAt() {
      const p = this.sim.p, kit = this.sim.hero === 'kit', b = Math.abs(Math.sin(p.walk * TAU)) * 2.4;
      if (kit) return { x: p.x + p.face * 17, y: p.y - 21 - b, px: p.x + p.face * 12, py: p.y - 24 - b, a: this.lamp.a };
      const hx = p.x + p.face * 17, hy = p.y - 25 - b;
      return { x: hx + p.face * 21, y: hy - 13, px: hx, py: hy, a: this.lamp.a };
    }
    player(p) {
      const S = this.sim, L = this.r.layers, T = this.time, s = this.S[this.heroFrame()], kit = S.hero === 'kit';
      const run = p.moving > 18 ? 1 : 0, b = run * Math.abs(Math.sin(p.walk * TAU)) * 2.4, br = run ? 0 : Math.sin(T * 2.4) * 0.012;
      if (S.over) { // down in the snow
        this.blob(p.x, p.y, 26); L.sprite.put(this.S[S.hero + '_f0'], p.x + 20, p.y - 6, 1, 1, 1.45, p.y, rgb(0.8, 0.9, 1), LIT); return;
      }
      this.shadow(s, p.x, p.y, 0.92); this.blob(p.x, p.y, 16);
      for (const g of this.ghosts) L.sprite.put(this.S[g.f], g.x, g.y, g.face, 1, 0, g.y, rgb(1, 0.72, 0.42, 0.4 * (1 - g.t / 0.28)), fx(0, 0.5, 1, 1));
      const h = this.lanternAt();
      const lantern = () => {
        if (!kit) L.sprite.put(this.S.pole, h.px, h.py, p.face * 0.52, 0.8, p.face * -0.55, p.y, WHITE, LIT);
        const k = kit ? 0.62 : 0.86; L.sprite.put(this.S.lantern, h.x, h.y, k, k, h.a, p.y, WHITE, fx(0, 0, 0, 0.55));
        const gx = h.x - Math.sin(h.a) * 18 * k, gy = h.y + Math.cos(h.a) * 18 * k, f = 1 + 0.06 * Math.sin(T * 13);
        L.glow.put(this.S.glow, gx, gy, 1.0 * f, 1.0 * f, 0, 0, rgb(1, 0.62, 0.22, 0.34 * (1 - S.dawn * 0.6)), fx(0, 1, 0, 1)); L.glow.put(this.S.glow, gx, gy, 0.2 * f, 0.2 * f, 0, 0, rgb(1, 0.92, 0.7, 0.8), fx(0, 1, 0, 1));
        if (!kit) L.sprite.put(this.S.mitten, h.px, h.py, 1, 1, 0, p.y, WHITE, LIT);
      };
      const tail = () => { const c = this.scarf, col = SCARF[S.hero]; if (c) for (let i = c.length - 1; i > 0; i--) { const a = c[i - 1], q = c[i]; L.sprite.put(this.S.scarf, (a.x + q.x) / 2, (a.y + q.y) / 2 - b, 0.62, (kit ? 0.72 : 0.95), Math.atan2(q.y - a.y, q.x - a.x), p.y, rgb(...col[i >> 1 & 1]), LIT); } };
      const blink = p.inv > 0 && p.dash <= 0 && Math.sin(T * 40) > 0.2 ? 0.45 : 1;
      if (p.up) lantern(); else tail();
      const tint = p.chill > 0 ? rgb(0.66, 0.86, 1, blink) : rgb(1, 1, 1, blink);
      L.sprite.put(s, p.x, p.y - b, p.face * (1 - br), 1 + br, run ? p.vx * 0.00035 : 0, p.y, tint, fx(p.hurtT * 0.8, 0, 0, 0.08));
      if (p.up) tail(); else lantern();
      this.bar(p.x, p.y + 13, 42, clamp(p.hp / S.st.maxhp, 0, 1), p.hp < S.st.maxhp * 0.35 ? [1, 0.32, 0.26] : [0.55, 0.92, 0.6]);
      if (p.dashCd > 0) this.bar(p.x, p.y + 20, 42, 1 - p.dashCd / (2.4 * (1 - Math.min(0.7, S.st.dash))), [0.75, 0.92, 1]);
      // which way to the next brazier
      const n = S.near;
      if (n && !n.used && !(S.won && !S.endless)) { const dx = n.x - p.x, dy = n.y - p.y, d = hypot(dx, dy); if (d > 230) { const a = Math.atan2(dy, dx), q = 78 + Math.sin(T * 4) * 4; L.text.put(this.S.arrow, p.x + Math.cos(a) * q, p.y - 24 + Math.sin(a) * q, 0.8, 0.8, a, 0, rgb(1, 0.72, 0.32, 0.92), 0); } }
    }

    // Things in the air: shots, leaves, falling stars, enemy fire.
    air() {
      const S = this.sim, L = this.r.layers, G = L.glow, sp = this.S, T = this.time;
      for (const w of S.weapons) if (w.leaves) for (const f of w.leaves) { this.blob(f.x, f.y + 18, 8, 0.6); L.sprite.put(sp.p_leaf, f.x, f.y, f.s, f.s, f.a, f.y + 30, WHITE, fx(0, 0, 0, 0.45)); if (w.id === 'crown') G.put(sp.glow, f.x, f.y, 0.42, 0.42, 0, 0, rgb(0.4, 1, 0.55, 0.28), fx(0, 1, 0, 1)); }
      let lights = 0;
      for (const s of S.shots) {
        if (s.k === 'match') { G.put(sp.glow, s.x, s.y, 0.6, 0.6, 0, 0, rgb(1, 0.55, 0.2, 0.7), fx(0, 1, 0, 1)); G.put(sp.p_match, s.x, s.y, 1, 1, s.a, 0, WHITE, UNLIT); if (Math.random() < 0.5) this.part('dot', s.x, s.y, { life: 0.3, s0: 0.14, s1: 0, c: [1, 0.55, 0.2], vz: 10 }); if (lights++ < 14) this.light(s.x, s.y + 20, 110, [1, 0.55, 0.22], 0.55); }
        else if (s.k === 'candle') { const c = HUES[s.hue]; G.put(sp.glow, s.x, s.y, 0.8, 0.8, 0, 0, rgb(...c, 0.9), fx(0, 1, 0, 1)); G.put(sp.dot, s.x, s.y, 0.36, 0.36, 0, 0, rgb(1, 1, 0.92), fx(0, 0.6, 0, 1)); this.part('dot', s.x, s.y, { life: 0.35, s0: 0.2, s1: 0, c, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40 }); if (lights++ < 14) this.light(s.x, s.y + 20, 130, c, 0.6); }
        else if (s.k === 'cane' || s.k === 'spiral') { const k = s.r / 20; this.blob(s.x, s.y + 24, s.r * 0.7, 0.6); L.sprite.put(sp.p_cane, s.x, s.y, k, k, s.t * 17, s.y + 30, rgb(1, 1, 1, clamp(hypot(s.x - this.sim.p.x, s.y - this.sim.p.y) / 120, 0.3, 1)), fx(0, 0, 0, 0.5)); if (Math.random() < 0.4) this.part('p_cane', s.x, s.y, { life: 0.16, s0: k, s1: k * 0.9, a: s.t * 17 - 0.6, al: 0.28, add: 0.5 }); }
        else if (s.k === 'icicle') { const k = s.r / 12; this.blob(s.x, s.y + 24, 13, 0.6); L.sprite.put(sp.p_icicle, s.x, s.y, k, k, s.a, s.y + 30, WHITE, fx(0, 0, 0, 0.6)); this.part('dot', s.x - Math.cos(s.a) * 20, s.y - Math.sin(s.a) * 20, { life: 0.3, s0: 0.12, s1: 0, c: [0.6, 0.92, 1], vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50 }); if (lights++ < 14) this.light(s.x, s.y + 20, 90, [0.4, 0.85, 1], 0.4); }
      }
      for (const f of S.falls) {
        if (f.t < 0) continue; const t = f.t / f.max;
        if (f.k === 'globe') { const x = lerp(f.x0, f.x, t), y = lerp(f.y0, f.y, t), z = Math.sin(t * Math.PI) * 110; this.blob(x, y, 9, 0.7); L.sprite.put(sp.p_globe, x, y - z, 0.95, 0.95, t * 7, y, WHITE, fx(0, 0, 0, 0.5)); }
        else if (f.k === 'star') { const q = t * t, x = f.x + (1 - q) * 170, y = f.y - (1 - q) * 430; L.decal.put(sp.glow, f.x, f.y, (f.r / 50) * t, (f.r / 66) * t, 0, 0, rgb(1, 0.8, 0.35, 0.55), fx(0, 0.8, 1, 1)); G.put(sp.streak, x + 26, y - 66, 2.6, 2.4, 1.95 - Math.PI + Math.PI, 0, rgb(1, 0.8, 0.35, 0.9), fx(0, 1, 0, 1)); G.put(sp.glow, x, y, 0.9, 0.9, 0, 0, rgb(1, 0.8, 0.35, 0.9), fx(0, 1, 0, 1)); G.put(sp.p_star, x, y, 0.75, 0.75, t * 9, 0, WHITE, UNLIT); }
      }
      for (const s of S.eshots) {
        const c = { nut: [1, 0.45, 0.25], claw: [0.9, 0.95, 1], ribbon: [1, 0.3, 0.35], coal: [1, 0.42, 0.15] }[s.k];
        this.blob(s.x, s.y + 18, s.r, 0.8); G.put(sp.glow, s.x, s.y, s.r / 15, s.r / 15, 0, 0, rgb(...c, 0.75), fx(0, 1, 0, 1));
        if (s.k === 'claw') G.put(sp.p_claw, s.x, s.y, 0.62, 0.62, s.a + 2.4, 0, WHITE, UNLIT); else L.sprite.put(sp['p_' + s.k], s.x, s.y, s.r / 9, s.r / 9, s.k === 'ribbon' ? s.a : T * 9, s.y + 30, WHITE, fx(0, 0, 0, 0.7));
      }
    }
    particles() {
      const L = this.r.layers;
      for (const q of this.parts) {
        const t = q.t / q.life, s = lerp(q.s0, q.s1, t), sp = this.S[q.s]; if (!sp) continue;
        const a = q.al * (q.rise ? 1 - smooth(0.7, 1, t) : 1 - t * t), rot = q.dir ? Math.atan2(q.vy - q.vz * 0.6, q.vx) : q.a, y = q.y - q.z;
        if (q.rise) { const k = EE.easeBack(clamp(t * 4, 0, 1)); L.sprite.put(sp, q.x, y, s * q.flip, s * k, 0, q.y, rgb(1, 1, 1, a), fx(0, 0, 0, 0.35)); continue; }
        const col = rgb(q.c[0], q.c[1], q.c[2], a);
        if (q.glow >= 1) L.glow.put(sp, q.x, y, s, s * q.sy, rot, 0, col, fx(0, q.add, 0, 1)); else L.sprite.put(sp, q.x, y, s, s * q.sy, rot, q.y, col, fx(0, q.add, 0, q.glow));
      }
    }
    weather(x0, y0) {
      const L = this.r.layers.sprite, W = this.hw * 2 + 120, H = this.hh * 2 + 120, T = this.time, storm = this.sim.dawn > 0 ? 0.35 : clamp(0.55 + this.sim.t / 900, 0, 1.2), n = Math.floor(this.flakes.length * Math.min(1, storm) * Math.min(1, (W * H) / 9e5));
      for (let i = 0; i < n; i++) {
        const f = this.flakes[i], sx = f.x + this.camX * (1 - f.d) + (this.wind * 46 + 26) * T * f.d + Math.sin(T * 1.3 + f.w) * 14, sy = f.y + this.camY * (1 - f.d) + T * (46 + f.s * 16) * f.d;
        const x = x0 - 60 + ((((sx - x0) % W) + W) % W), y = y0 - 60 + ((((sy - y0) % H) + H) % H), k = (f.s * f.d) / 13;
        if (f.k > 0.93) L.put(this.S.flake0, x, y, k * 1.5, k * 1.5, T + f.w, y - 60, rgb(1, 1, 1, 0.8), fx(0, 0, 0, 0.12)); else L.put(this.S.dot, x, y, k * 0.52, k * 0.52, 0, y - 60, rgb(1, 1, 1, 0.82), fx(0, 0, 0, 0.14));
      }
    }
    text() {
      const L = this.r.layers.text;
      for (const n of this.nums) { const t = n.t / 0.75, pop = n.sc * (t < 0.14 ? EE.easeBack(t / 0.14) : 1), a = 1 - smooth(0.6, 1, t), y = n.y - 30 * EE.easeOut(t), c = rgb(n.c[0], n.c[1], n.c[2], a), w = 10.4 * pop, x = n.x - ((n.s.length - 1) * w) / 2; for (let i = 0; i < n.s.length; i++) L.put(this.S['n' + n.s[i]], x + i * w, y, pop * 0.86, pop * 0.86, 0, 0, c, 0); }
    }
  }
  EE.View = View;
})(globalThis.EE = globalThis.EE || {});
