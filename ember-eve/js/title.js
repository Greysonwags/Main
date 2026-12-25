// The title picture: a shader sky with aurora, then painted hills in parallax.
// The picture is 900 units tall; its width follows the window.
(function (EE) {
  const { mix, rgba, rgb, fx, TAU } = EE;
  const W = 2400;
  const sheet = (w, h, k) => { const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k); return [c, g]; };
  const stampDef = (g, name, x, y, s, flip) => { const d = EE.defs[name]; g.save(); g.translate(x, y); g.scale((flip ? -1 : 1) * s, s); d.draw(g); g.restore(); };
  // ground lines, shared by painting and by where the hero stands
  const nearY = (x) => 560 + 34 * Math.sin(x * 0.0021 + 0.5) + 14 * Math.sin(x * 0.0062 + 1.2);
  const midY = (x) => 474 + 30 * Math.sin(x * 0.0033 + 2.1) + 11 * Math.sin(x * 0.011);

  EE.Title = class {
    constructor(r) {
      this.r = r;
      this.L = [this.mountains(), this.forest(), this.village(), this.near()].map(([c, y, par]) => ({ tex: r.texture(c, false), w: W, h: (c.height * W) / c.width, y, par }));
      const f = this.frame();
      this.fr = { tex: r.texture(f, false), w: 520, h: 900 };
      this.eyes = [];
      const R = EE.rng(9);
      for (let i = 0; i < 9; i++) this.eyes.push({ x: R.range(-1, 1), y: R.range(0, 1), p: R() * 20, s: R.range(0.7, 1.1), c: R.pick([[1, 0.83, 0.3], [1, 0.5, 0.25], [0.5, 0.95, 1]]) });
      this.flakes = []; for (let i = 0; i < 170; i++) this.flakes.push([R(), R(), R.range(0.4, 1.5), R() * TAU]);
    }
    mountains() {
      const [c, g] = sheet(W, 520, 0.75), R = EE.rng(4);
      for (const [base, amp, col, lit] of [[250, 200, '#2b6673', '#5d9aa3'], [330, 150, '#225562', '#4b8590']]) {
        const pts = []; let x = -60; while (x < W + 60) { pts.push([x, base + 40 - R.range(0.2, 1) * amp]); x += R.range(70, 130); pts.push([x, base + 40 - R.range(0, 0.35) * amp]); x += R.range(60, 110); }
        g.beginPath(); g.moveTo(-60, 560); for (const p of pts) g.lineTo(p[0], p[1]); g.lineTo(W + 60, 560); g.closePath(); const q = g.createLinearGradient(0, base - amp, 0, 520); q.addColorStop(0, col); q.addColorStop(1, '#5c959c'); g.fillStyle = q; g.fill();
        for (let i = 0; i < pts.length - 1; i += 2) { const p = pts[i], a = pts[i - 1] || [p[0] - 90, base + 40], h = (a[1] - p[1]) * 0.62; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + (a[0] - p[0]) * 0.62, p[1] + h); g.lineTo(p[0] - 22, p[1] + h * 0.72); g.lineTo(p[0] - 10, p[1] + h * 0.95); g.lineTo(p[0] + 7, p[1] + h * 0.6); g.closePath(); g.fillStyle = lit; g.fill(); }
      }
      return [c, 150, 0.1];
    }
    forest() {
      const [c, g] = sheet(W, 420, 0.8), R = EE.rng(21);
      for (const [y, col, n, hmin, hmax] of [[150, '#2d6670', 190, 40, 76], [196, '#1f515c', 150, 56, 108], [250, '#174551', 120, 70, 140]]) {
        g.fillStyle = col;
        for (let i = 0; i < n; i++) { const x = (i / n) * W + R.range(-12, 12), h = R.range(hmin, hmax), w = h * 0.24, b = y + 26 * Math.sin(x * 0.004 + y); g.beginPath(); g.moveTo(x, b - h); for (let k = 1; k <= 4; k++) { g.lineTo(x + w * (k / 4) * 1.1, b - h + (h * k) / 4.3); g.lineTo(x + w * (k / 4) * 0.62, b - h + (h * k) / 4.5); } for (let k = 4; k >= 1; k--) { g.lineTo(x - w * (k / 4) * 0.62, b - h + (h * k) / 4.5); g.lineTo(x - w * (k / 4) * 1.1, b - h + (h * k) / 4.3); } g.closePath(); g.fill(); }
        g.beginPath(); g.moveTo(0, 420); for (let x = 0; x <= W; x += 20) g.lineTo(x, y - 6 + 26 * Math.sin(x * 0.004 + y)); g.lineTo(W, 420); g.fill();
      }
      const m = g.createLinearGradient(0, 150, 0, 420); m.addColorStop(0, 'rgba(150,205,208,0)'); m.addColorStop(1, 'rgba(150,205,208,.6)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = m; g.fillRect(0, 0, W, 420);
      return [c, 270, 0.22];
    }
    slope(g, f, y0, h, top, bot) {
      g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= W; x += 12) g.lineTo(x, f(x - W / 2) - y0); g.lineTo(W, h); g.closePath();
      const q = g.createLinearGradient(0, 40, 0, h); q.addColorStop(0, top); q.addColorStop(1, bot); g.fillStyle = q; g.fill();
    }
    village() {
      const y0 = 260, h = 520, [c, g] = sheet(W, h, 1.25), R = EE.rng(33), at = (x) => midY(x) - y0;
      this.slope(g, midY, y0, h, '#a9d3db', '#6fa7b6');
      g.save(); g.translate(W / 2, 0);
      const trees = []; for (let i = 0; i < 46; i++) { const x = R.range(-1190, 1190); if (Math.abs(x + 20) < 330 && R() < 0.8) continue; trees.push([x, R.range(-6, 26), R.range(0.42, 0.66), R.int(0, 3)]); }
      const homes = [[-250, 6, 0.44, 0], [-120, -6, 0.4, 1], [30, 2, 0.46, 1], [190, 8, 0.42, 0], [310, 20, 0.46, 1], [-420, 22, 0.44, 1], [560, 16, 0.42, 0], [-690, 18, 0.42, 0]];
      // church
      const cx = -46, cy = at(-46) - 8; g.fillStyle = '#2d5a66'; g.strokeStyle = '#0d2229'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx - 17, cy); g.lineTo(cx - 17, cy - 104); g.lineTo(cx, cy - 186); g.lineTo(cx + 17, cy - 104); g.lineTo(cx + 17, cy); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#e2f1f3'; g.beginPath(); g.moveTo(cx - 20, cy - 101); g.lineTo(cx, cy - 188); g.lineTo(cx + 4, cy - 150); g.lineTo(cx - 4, cy - 101); g.closePath(); g.fill();
      g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(cx, cy - 86, 6, 0, TAU); g.fill(); g.fillRect(cx - 4, cy - 62, 8, 20); g.strokeStyle = '#0d2229'; g.beginPath(); g.moveTo(cx, cy - 186); g.lineTo(cx, cy - 204); g.moveTo(cx - 6, cy - 197); g.lineTo(cx + 6, cy - 197); g.stroke();
      const all = [...trees.map((t) => ({ y: at(t[0]) + t[1], f: () => stampDef(g, 'pine' + t[3], t[0], at(t[0]) + t[1], t[2]) })), ...homes.map((q) => ({ y: at(q[0]) + q[1], f: () => stampDef(g, 'house' + q[3], q[0], at(q[0]) + q[1], q[2]) }))].sort((a, b) => a.y - b.y);
      for (const a of all) a.f();
      // window light spilling on the snow
      for (const q of homes) for (const s of [-1, 1]) { const x = q[0] + s * 56 * q[2], y = at(q[0]) + q[1] + 14, k = g.createRadialGradient(x, y, 0, x, y, 40); k.addColorStop(0, 'rgba(255,190,96,.55)'); k.addColorStop(1, 'rgba(255,190,96,0)'); g.fillStyle = k; g.save(); g.translate(0, y * 0.55); g.scale(1, 0.45); g.fillRect(x - 40, y - 40, 80, 80); g.restore(); }
      g.restore();
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(40,104,122,.30)'; g.fillRect(0, 0, W, h);
      const m = g.createLinearGradient(0, 250, 0, h); m.addColorStop(0, 'rgba(160,212,216,0)'); m.addColorStop(1, 'rgba(160,212,216,.55)'); g.fillStyle = m; g.fillRect(0, 0, W, h);
      this.homes = homes.map((q) => [q[0], midY(q[0]) + q[1], q[2]]);
      return [c, y0, 0.45];
    }
    near() {
      const y0 = 250, h = 1000, [c, g] = sheet(W, h, 1.25), R = EE.rng(57), at = (x) => nearY(x) - y0;
      this.slope(g, nearY, y0, h, '#cfe8ee', '#4d8799');
      // long soft drifts
      for (let i = 0; i < 26; i++) { const x = R.range(0, W), y = at(x - W / 2) + R.range(26, 330), w = R.range(160, 460); g.beginPath(); g.moveTo(x - w, y + 26); g.quadraticCurveTo(x - w * 0.1, y - R.range(14, 34), x + w, y + 20); g.quadraticCurveTo(x, y + 44, x - w, y + 26); const q = g.createLinearGradient(0, y - 20, 0, y + 36); q.addColorStop(0, 'rgba(236,248,250,.5)'); q.addColorStop(1, 'rgba(70,128,150,.0)'); g.fillStyle = q; g.fill(); }
      g.save(); g.translate(W / 2, 0);
      const put = [];
      for (let i = 0; i < 40; i++) { const s = R.sign(), x = s * R.range(400, 1190), dy = R.range(-4, 90); put.push(['pine' + R.int(0, 3), x, at(x) + dy, R.range(0.85, 1.3)]); }
      for (const [n, x, dy, s] of [['fence', -330, 8, 0.9], ['fence', -226, 12, 0.9], ['stump', 330, 40, 1], ['rock0', -400, 60, 1], ['bush', 372, 16, 0.95], ['sled', -300, 58, 0.95], ['stone', 480, 66, 1.05]]) put.push([n, x, at(x) + dy, s]);
      put.sort((a, b) => a[2] - b[2]);
      for (const p of put) { g.fillStyle = 'rgba(24,72,92,.26)'; g.beginPath(); g.ellipse(p[1] + 26 * p[3], p[2] + 5, 54 * p[3], 10 * p[3], 0.1, 0, TAU); g.fill(); stampDef(g, ...p); }
      g.restore();
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(18,70,92,.30)'; g.fillRect(0, 0, W, h);
      const m = g.createLinearGradient(0, 420, 0, h); m.addColorStop(0, 'rgba(9,40,52,0)'); m.addColorStop(1, 'rgba(9,40,52,.92)'); g.fillStyle = m; g.fillRect(0, 0, W, h);
      return [c, y0, 0.8];
    }
    frame() { // dark boughs that lean in from the side
      const [c, g] = sheet(520, 900, 0.8);
      stampDef(g, 'pine3', 60, 900, 3.7); stampDef(g, 'pine1', 236, 930, 2.5); stampDef(g, 'pine0', -10, 640, 2.6);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(6,30,40,.80)'; g.fillRect(0, 0, 520, 900);
      return c;
    }

    draw(t, hero, dawn, calm) {
      const sun = dawn || 0, r = this.r, S = EE.spr, asp = r.w / r.h, tall = asp < 0.8, H = tall ? 760 : 900, w = H * asp;
      const drift = calm ? 0 : Math.sin(t * 0.07) * 26;
      r.cam.zoom = r.h / H; r.cam.x = 0; r.cam.y = tall ? 492 + EE.clamp((780 - innerHeight) * 0.18, 0, 30) : 450;
      const top = r.cam.y - H / 2, hx = tall ? 0 : w * 0.2, hs = tall ? 1.55 : 2.05;
      const strips = this.L.map((l, i) => ({ tex: l.tex, x: -W / 2 + drift * l.par, y: l.y, w: l.w, h: l.h, tint: rgb(1, 1 - sun * 0.17, 1 - sun * (0.21 - i * 0.02)), after: null, i }));
      const gl = (L, s, x, y, k, c, a, add) => L.put(S[s], x, y, k, k, 0, 0, rgb(c[0], c[1], c[2], a), fx(0, add === undefined ? 1 : add, 0, 1));
      strips[2].after = (L) => {
        const dx = drift * 0.45;
        for (const [x, y, s] of this.homes) { for (const q of [-1, 1]) gl(L, 'glow', x + dx + q * 56 * s, y - 40 * s, 0.42, [1, 0.7, 0.3], 0.55 + 0.05 * Math.sin(t * 3 + x)); for (let i = 0; i < 5; i++) { const k = ((t * 0.16 + i / 5 + x) % 1 + 1) % 1; L.put(S.puff, x + dx + 47 * s + k * 34, y - 178 * s - k * 74, 0.16 + k * 0.6, 0.16 + k * 0.5, k * 2, 0, rgb(0.72, 0.86, 0.9, 0.34 * (1 - k)), 0); } }
      };
      strips[3].after = (L) => {
        const dx = drift * 0.8, x = hx, gy = nearY(x - dx) + 30, fl = 1 + 0.03 * Math.sin(t * 11) + 0.02 * Math.sin(t * 23), lx = x + 41 * hs * 0.93, ly = gy - 40 * hs;
        // eyes in the wood
        for (const e of this.eyes) { const sx = Math.sign(e.x) * (Math.max(260, w * 0.24) + Math.abs(e.x) * w * 0.26), k = Math.max(0, Math.sin(t * 0.5 + e.p)) ** 3, bl = Math.sin(t * 1.7 + e.p * 3) > 0.97 ? 0 : 1, y = nearY(sx) - 26 - e.y * 40; for (const q of [-5, 5]) { gl(L, 'glow', sx + q * e.s, y, 0.13, e.c, 0.8 * k * bl); L.put(S.eye, sx + q * e.s, y, 0.42 * e.s, 0.42 * e.s, 0, 0, rgb(...e.c, k * bl), UN); } }
        // lantern light pooling on the snow
        L.put(S.light, lx - 10, gy + 14, 3.6 * fl, 0.95 * fl, 0, 0, rgb(1, 0.6, 0.24, 0.30 * (1 - sun * 0.8)), fx(0, 0.62, 0, 1));
        gl(L, 'light', lx, ly, 2.0 * fl, [1, 0.5, 0.18], 0.13);
        L.put(S.blob, x + 14, gy + 3, 1.6 * hs * 0.6, 0.9 * hs * 0.6, 0, 0, rgb(0.05, 0.2, 0.28, 0.55), fx(0, 0, 1, 1));
        const kit = hero === 'kit', br = 1 + Math.sin(t * 2.2) * 0.008, lit = rgb(0.98, 0.9, 0.84);
        // scarf
        const col = { wick: [[0.95, 0.88, 0.78], [0.74, 0.14, 0.18]], bram: [[0.86, 0.68, 0.3], [0.34, 0.23, 0.42]], tilda: [[0.12, 0.45, 0.44], [0.95, 0.9, 0.8]], oskar: [[0.74, 0.14, 0.18], [0.92, 0.88, 0.82]], kit: [[0.74, 0.14, 0.18], [0.6, 0.1, 0.15]] }[hero];
        let sx = x - 5 * hs, sy = gy - (kit ? 24 : 37) * hs; for (let i = 0; i < 9; i++) { const a = Math.PI + 0.35 + Math.sin(t * 2.6 - i * 0.55) * 0.28 + i * 0.03, nx = sx + Math.cos(a) * 6.4 * hs, ny = sy - Math.sin(a) * 6.4 * hs * 0.8; L.put(S.scarf, (sx + nx) / 2, (sy + ny) / 2, 0.66 * hs, 0.92 * hs, Math.atan2(ny - sy, nx - sx), 0, rgb(...col[(i >> 1) & 1]), 0); sx = nx; sy = ny; }
        L.put(S[hero + '_f0'], x, gy, hs, hs * br, 0, 0, lit, 0);
        const px = x + (kit ? 13 : 17) * hs, py = gy - (kit ? 24 : 26) * hs; let ex = px + 21 * hs * 0.9, ey = py - 13 * hs * 0.9; if (kit) { ex = px + 4 * hs; ey = py + 2 * hs; } else L.put(S.pole, px, py, 0.5 * hs, 0.8 * hs, -0.55, 0, lit, 0);
        const sw = Math.sin(t * 1.5) * 0.09, k = (kit ? 0.62 : 0.86) * hs; L.put(S.lantern, ex, ey, k, k, sw, 0, WH, 0); const bx = ex - Math.sin(sw) * 18 * k, by = ey + Math.cos(sw) * 18 * k;
        gl(L, 'glow', bx, by, 2.2 * fl, [1, 0.5, 0.16], 0.34); gl(L, 'glow', bx, by, 0.5 * fl, [1, 0.86, 0.5], 0.55);
        if (!kit) L.put(S.mitten, px, py, hs, hs, 0, 0, lit, 0);
      };
      const fw = Math.min(this.fr.w * 0.86, w * 0.3), fh = (this.fr.h * fw) / this.fr.w, fy = top + H - fh + 24;
      if (!tall) { strips.push({ tex: this.fr.tex, x: -w / 2 - fw * 0.36 + drift * 1.3, y: fy, w: fw, h: fh, tint: WH }); strips.push({ tex: this.fr.tex, x: w / 2 + fw * 0.36 + drift * 1.3, y: fy, w: -fw, h: fh, tint: WH }); }
      const L = r.layers.glow; // snow in front of everything
      strips[strips.length - 1].after = ((prev) => (l) => { if (prev) prev(l); for (const f of this.flakes) { const y = top - 20 + ((f[1] * (H + 40) + t * 40 * f[2]) % (H + 40)), x = -w / 2 + (((f[0] * w + t * 22 * f[2] + Math.sin(t + f[3]) * 16) % w) + w) % w; l.put(S.dot, x, y, 0.13 * f[2], 0.13 * f[2], 0, 0, rgb(1, 1, 1, 0.75), 0); } })(strips[strips.length - 1].after);
      r.title(t, sun, strips, { time: t, fog: [0, 0, 0], fogA: 0, lan: [0, 0, 1, 0], hurt: [0, 0, 0], cold: 0, grade: [1 + sun * 0.34, 1 + sun * 0.2, 1 + sun * 0.12], vig: 0.5 - sun * 0.2 });
    }
  };
  const WH = rgb(1, 1, 1), UN = fx(0, 0, 0, 1);
})(globalThis.EE = globalThis.EE || {});
