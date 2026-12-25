// Sprite painter. Every picture in the game is drawn here with canvas paths,
// baked once into an atlas at load. Units match world units; feet sit at 0,0.
(function (EE) {
  const { mix, rgba, TAU } = EE;
  const INK = '#0d2229';
  const defs = {}; // name -> {w,h,ax,ay,s,draw}
  const def = (name, w, h, ax, ay, draw, s) => { defs[name] = { w, h, ax, ay, draw, s: s || 3 }; };

  const P = (d) => new Path2D(d);
  // Smooth closed or open curve through points.
  const curve = (pts, open) => {
    const p = new Path2D(), n = pts.length;
    const at = (i) => (open ? pts[EE.clamp(i, 0, n - 1)] : pts[((i % n) + n) % n]);
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < (open ? n - 1 : n); i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), k = 1 / 6;
      p.bezierCurveTo(b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k, c[0] - (d[0] - b[0]) * k, c[1] - (d[1] - b[1]) * k, c[0], c[1]);
    }
    if (!open) p.closePath();
    return p;
  };
  const oval = (x, y, rx, ry, r) => { const p = new Path2D(); p.ellipse(x, y, rx, ry === undefined ? rx : ry, r || 0, 0, TAU); return p; };
  const rrect = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
  const poly = (...pts) => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return p; };

  // Base colour, a shadow plane on the lower right, a light edge on the upper left, ink line.
  function paint(c, path, base, o = {}) {
    const d = o.d === undefined ? 4 : o.d, ol = o.ol === undefined ? 1.5 : o.ol;
    if (ol) { c.lineJoin = c.lineCap = 'round'; c.strokeStyle = o.ink || INK; c.lineWidth = ol * 2; c.stroke(path); }
    c.fillStyle = base;
    c.fill(path);
    if (d) {
      c.save();
      c.clip(path);
      const sh = new Path2D();
      sh.rect(-400, -600, 1000, 1000);
      sh.addPath(path, new DOMMatrix([1, 0, 0, 1, -d, -d * 0.7]));
      c.fillStyle = o.sh || rgba(INK, 0.34);
      c.fill(sh, 'evenodd');
      const hi = new Path2D();
      hi.rect(-400, -600, 1000, 1000);
      const e = o.e === undefined ? 1.3 : o.e;
      hi.addPath(path, new DOMMatrix([1, 0, 0, 1, e, e]));
      c.fillStyle = o.hi || 'rgba(255,255,255,.34)';
      c.fill(hi, 'evenodd');
      c.restore();
    }
  }
  const line = (c, path, col, w, cap) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = cap || 'round'; c.lineJoin = 'round'; c.stroke(path); };
  const inkLine = (c, path, col, w) => { line(c, path, INK, w + 2.6); line(c, path, col, w); };
  const dot = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  const eyes = (c, x, y, gap, r, col, glow) => {
    for (const s of [-1, 1]) {
      if (glow) { const g = c.createRadialGradient(x + s * gap, y, 0, x + s * gap, y, r * 3.2); g.addColorStop(0, rgba(col, 0.7)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(x + s * gap - r * 4, y - r * 4, r * 8, r * 8); }
    }
    for (const s of [-1, 1]) dot(c, x + s * gap, y, r, col);
  };
  const fur = (c, x0, y0, x1, y1, n, r, col) => {
    const p = new Path2D();
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * r * 0.6; p.moveTo(x + r, y); p.arc(x, y, r * (i % 2 ? 1 : 0.86), 0, TAU); }
    line(c, p, INK, 2.6); c.fillStyle = col; c.fill(p);
    c.save(); c.clip(p); c.fillStyle = rgba('#3c6b80', 0.3); const q = new Path2D(); q.rect(-400, -600, 1000, 1000); q.addPath(p, new DOMMatrix([1, 0, 0, 1, -1.4, -1.6])); c.fill(q, 'evenodd'); c.restore();
  };

  // ---------------------------------------------------------------- heroes
  const boots = (c, t, col, w) => {
    const a = Math.sin(t * TAU), lift = [Math.max(0, a), Math.max(0, -a)];
    [-1, 1].forEach((s, i) => {
      const x = s * (w || 7), y = -lift[i] * 6;
      paint(c, P(`M${x - 5} ${y - 11}h10l1.5 6q3 1 2.4 5.5h-15q-1-7 1.1-11.500z`), col, { d: 2, ol: 1.4 });
    });
  };
  const face = (c, y, o = {}) => {
    paint(c, oval(0, y, 10.5, 10), o.skin || '#f3c9a5', { d: 3, ol: 1.2 });
    for (const s of [-1, 1]) {
      dot(c, s * 4 + 1, y - 0.5, 1.55, '#16282e');
      dot(c, s * 4 + 0.5, y - 1.1, 0.5, '#fff');
      dot(c, s * 6.8 + 0.6, y + 3.4, 2.1, 'rgba(222,86,74,.42)');
    }
    if (!o.noMouth) line(c, P(`M-1.500 ${y + 4.300}q2.500 2 4.600 0`), '#7d3a34', 1.2);
  };
  const heroes = {
    wick(c, t, back) {
      boots(c, t, '#4b2f2a');
      const sway = Math.sin(t * TAU) * 1.5;
      paint(c, P(`M-9 -41C-17 -30 -21 -17 ${-21 + sway} -8q5 3.500 10.500 1.600q5.500 3 10.500 .600q6 2.600 10.800-.400q5 1.400 ${10 - sway}-2.200C21-18 17-31 9-41z`), '#c4242f', { d: 6 });
      line(c, P(`M${-20 + sway} -11q5 3.500 10 1.600q5.500 3 10.500 .600q6 2.600 10.800-.400q5 1.400 8.500-2`), '#f4e6cf', 1.6);
      if (!back) { line(c, P('M0 -36V-10'), '#8f1521', 1.6); dot(c, 0, -30, 1.9, '#f0c565'); dot(c, 0, -22, 1.9, '#f0c565'); }
      if (!back) face(c, -47);
      const hood = back
        ? P('M-15 -42C-18 -58 -9 -67 2 -68C8 -76 15 -75 19 -69C13 -70 12 -65 14 -60C17 -54 17 -47 15 -42Q0 -34 -15 -42z')
        : P('M-15 -41C-19 -58 -10 -67 2 -68C8 -77 16 -76 20 -69C14 -70 12 -65 14 -60C18 -53 17 -46 15 -41C12 -39 10 -40 9 -43C12 -52 7 -57 0 -57C-8 -57 -12 -51 -9 -43C-10 -40 -12 -39 -15 -41z');
      paint(c, hood, '#d42f38', { d: 5 });
      if (!back) line(c, P('M-9.500 -43C-12.500 -52 -8 -58 0 -58C8 -58 12.500 -52 9.500 -43'), '#fbf3e4', 3);
      dot(c, 19, -68, 3.6, INK); dot(c, 19, -68, 2.6, '#fbf3e4');
      if (back) line(c, P('M-3 -60q4 7 3 17'), '#8f1521', 1.4);
    },
    bram(c, t, back) {
      boots(c, t, '#2e2624', 9);
      const s = Math.sin(t * TAU);
      paint(c, P(`M-14 -40C-24 -30 -26 -16 -23 -7Q0 2 23 -7C26 -16 24 -30 14 -40z`), '#5a3d6e', { d: 7 });
      line(c, P('M-23.500 -13Q0 -4 23.500 -13'), '#e2b650', 2.4);
      if (!back) {
        paint(c, P('M-6 -15h12v6h-12z'), '#e2b650', { d: 2, ol: 1.2 });
        face(c, -47, { skin: '#eab893', noMouth: 1 });
        paint(c, curve([[-13, -46], [-10, -41], [0, -43], [10, -41], [13, -46], [14, -34], [7, -24], [0, -19 + s], [-7, -24], [-14, -34]]), '#f1f3ee', { d: 5 });
        line(c, P('M-6 -34q2 6 5 9M5 -35q0 6-2 10M-1 -36v6'), '#b9c9cc', 1.2);
        paint(c, curve([[-8, -41], [-1, -43], [0, -41], [1, -43], [8, -41], [4, -38], [0, -39], [-4, -38]]), '#fff', { d: 0, ol: 1 });
        dot(c, 0, -44, 2.6, '#d98367');
      }
      if (back) paint(c, oval(0, -46, 12, 11), '#d9c2a2', { d: 3 });
      paint(c, P('M-14 -55Q-15 -73 0 -73Q15 -73 14 -55Q0 -50 -14 -55z'), '#7a5236', { d: 5 });
      fur(c, -13, -57, 13, -57, 7, 4.2, '#d9c2a2');
      if (back) fur(c, -11, -42, 11, -42, 6, 4.4, '#d9c2a2');
      else for (const q of [-1, 1]) paint(c, oval(q * 13.5, -46, 3.8, 7), '#d9c2a2', { d: 2, ol: 1.3 });
    },
    tilda(c, t, back) {
      const a = Math.sin(t * TAU);
      [-1, 1].forEach((s, i) => {
        const x = s * 7 + (i ? a : -a) * 4, y = -Math.max(0, i ? a : -a) * 5;
        line(c, P(`M${x - 7} ${y}h14`), '#e9f4f7', 2.4);
        paint(c, P(`M${x - 4} ${y - 13}h9l1 7q3 1 2 4.500h-12z`), '#f4f0e6', { d: 2, ol: 1.4 });
      });
      paint(c, P('M-9 -38C-13 -30 -18 -22 -19 -13Q0 -5 19 -13C18 -22 13 -30 9 -38z'), '#e5a72c', { d: 5 });
      line(c, P('M-17.500 -18Q0 -10 17.500 -18'), '#8c2f3b', 2.2);
      line(c, P('M-15 -23q2 3 4 0t4 0t4 0t4 0t4 0t4 0t4 0'), '#fff6de', 1.3);
      if (!back) face(c, -45, { skin: '#c98d63' });
      else paint(c, oval(0, -46, 11.5, 11), '#4a2b20', { d: 3 });
      paint(c, rrect(-12, -39, 24, 7, 3.5), '#1f7a78', { d: 2 });
      paint(c, P('M-13 -48Q-14 -65 0 -65Q14 -65 13 -48Q0 -54 -13 -48z'), '#1f7a78', { d: 4 });
      line(c, P('M-12.500 -51Q0 -57 12.500 -51'), '#fff6de', 3.2);
      line(c, P('M-9 -58l3 -3 3 3 3 -3 3 3 3 -3 3 3'), '#e5a72c', 1.4);
      dot(c, 0, -67, 5.6, INK); dot(c, 0, -67, 4.4, '#fff6de');
      for (const s of [-1, 1]) {
        const x = s * 12;
        for (let k = 0; k < 4; k++) paint(c, oval(x + s * k * 0.6, -44 + k * 4.6, 3, 3), '#4a2b20', { d: 1.4, ol: 1, e: 0.8 });
        dot(c, x + s * 2, -26, 2, '#c4242f');
      }
    },
    oskar(c, t, back) {
      boots(c, t, '#5b4636', 8);
      paint(c, P('M-12 -39C-20 -28 -21 -16 -20 -8Q0 0 20 -8C21 -16 20 -28 12 -39z'), '#7b5a3f', { d: 6 });
      if (!back) {
        paint(c, P('M-9 -34L9 -34L14 -9Q0 -3 -14 -9z'), '#f6f1e6', { d: 4, ol: 1.2 });
        paint(c, P('M-6 -21h12v7q-6 3-12 0z'), '#e8dfcd', { d: 0, ol: 0.8, ink: '#b8a88b' });
        face(c, -46, { skin: '#f0c09a', noMouth: 1 });
        paint(c, P('M0 -42C-4 -45 -11 -43 -14 -38C-9 -37 -4 -37 0 -40C4 -37 9 -37 14 -38C11 -43 4 -45 0 -42z'), '#6b3c1f', { d: 2, ol: 1.1 });
        dot(c, 0, -44, 2.3, '#e08e70');
      } else line(c, P('M-13 -30Q0 -26 13 -30M0 -28l-5 7M0 -28l5 7'), '#f6f1e6', 2.4);
      if (back) { paint(c, oval(0, -46, 11, 10.5), '#6b3c1f', { d: 3 }); paint(c, rrect(-9, -39, 18, 4, 2), '#f6f1e6', { d: 1 }); }
      c.translate(0, -4);
      paint(c, curve([[-11, -52], [-17, -60], [-13, -69], [-4, -71], [3, -74], [12, -70], [17, -61], [11, -52], [0, -50]]), '#fdfaf2', { d: 5 });
      paint(c, P('M-12 -54Q0 -49 12 -54V-48Q0 -43 -12 -48z'), '#fdfaf2', { d: 3 });
    },
    kit(c, t, back) {
      const a = Math.sin(t * TAU), b = Math.cos(t * TAU);
      const leg = (x, y) => paint(c, P(`M${x - 3.500} ${y - 14}h7l.500 11q1.500 1 1 3h-8q-1.500-1-.500-3z`), '#25323a', { d: 1.6, ol: 1.3 });
      line(c, P(`M-14 -20C-24 -22 -28 ${-32 + a * 3} -21 ${-40 + a * 3}`), INK, 8); line(c, P(`M-14 -20C-24 -22 -28 ${-32 + a * 3} -21 ${-40 + a * 3}`), '#25323a', 5.4);
      dot(c, -21, -40 + a * 3, 2.7, '#f2f5f1');
      leg(-10 + a * 3, -Math.max(0, b) * 4); leg(8 - a * 3, -Math.max(0, -b) * 4);
      paint(c, curve([[-16, -22], [-8, -28], [6, -27], [14, -22], [13, -13], [0, -10], [-14, -12]]), '#2d3b44', { d: 5 });
      leg(-6 - a * 3, -Math.max(0, -b) * 4); leg(12 + a * 3, -Math.max(0, b) * 4);
      paint(c, P('M-9 -40L-11 -55L-1 -47zM13 -40L16 -55L5 -47z'), '#2d3b44', { d: 2 });
      paint(c, oval(2, -36, 14, 12), '#2d3b44', { d: 4 });
      if (!back) {
        c.fillStyle = '#d98a86'; c.fill(P('M-8 -45L-9 -51L-4 -47zM12 -45L14 -51L8 -47z'));
        for (const x of [-3.5, 8]) { c.fillStyle = '#ffd34d'; c.fill(oval(x, -37, 3.6, 4)); c.fillStyle = '#0c1a1f'; c.fill(oval(x + 0.6, -37, 1.4, 3.2)); dot(c, x - 0.8, -38.6, 1, '#fff'); }
        c.fillStyle = '#e58f86'; c.fill(P('M.800 -31.500h3.400l-1.700 2z'));
        line(c, P('M2.500 -29.500q-2 2.500-4 1M2.500 -29.500q2 2.500 4 1'), '#8fa3a8', 1);
        line(c, P('M-9 -32l-8 -1.500M-9 -30l-7 1.500M14 -32l8 -1.500M14 -30l7 1.500'), 'rgba(235,245,245,.7)', 0.8);
      }
      paint(c, P('M-10 -28Q2 -21 14 -28V-23Q2 -16 -10 -23z'), '#c4242f', { d: 2, ol: 1.3 });
      paint(c, P('M-8 -24l-6 9 6 2 5 -8z'), '#c4242f', { d: 2, ol: 1.3 });
    },
  };
  EE.heroIds = Object.keys(heroes);
  for (const id of EE.heroIds)
    for (const [k, back] of [['f', false], ['b', true]])
      for (let i = 0; i < 6; i++) def(`${id}_${k}${i}`, 72, 92, 36, 86, (c) => heroes[id](c, i / 6, back), 3);

  def('lantern', 30, 40, 15, 4, (c) => {
    line(c, P('M0 0q0 3 0 5'), INK, 3); line(c, oval(0, 6, 4.5, 4), INK, 2.4);
    paint(c, P('M-7 12L-4 8H4L7 12z'), '#3a4a4e', { d: 1.5, ol: 1.3 });
    const g = c.createRadialGradient(0, 20, 1, 0, 20, 10); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.5, '#ffd76a'); g.addColorStop(1, '#f08c2c');
    c.fillStyle = INK; c.fill(rrect(-8.5, 11, 17, 18, 3)); c.fillStyle = g; c.fill(rrect(-7, 12, 14, 16, 2));
    c.fillStyle = '#fff'; c.fill(P('M0 14C4 19 3.500 25 0 25C-3.500 25 -4 19 0 14z'));
    line(c, P('M-3 12v16M3 12v16'), 'rgba(58,74,78,.55)', 1.1);
    paint(c, rrect(-8, 28, 16, 4, 1.5), '#3a4a4e', { d: 1, ol: 1.3 });
  }, 4);
  def('pole', 60, 8, 4, 4, (c) => { inkLine(c, P('M0 0H50'), '#8a5a36', 2.6); }, 3);
  def('mitten', 14, 14, 7, 7, (c) => paint(c, oval(0, 0, 4.4, 4), '#f4e6cf', { d: 1.4, ol: 1.3 }), 4);
  def('scarf', 14, 10, 7, 5, (c) => { c.fillStyle = INK; c.fill(rrect(-7, -4.6, 14, 9.2, 2)); c.fillStyle = '#fff'; c.fillRect(-7, -3.3, 14, 6.6); c.fillStyle = 'rgba(13,34,41,.25)'; c.fillRect(-7, 0.8, 14, 2.5); }, 4);

  // ---------------------------------------------------------------- creatures
  // Garden gnomes gone sour: tall hat over the eyes, great beard.
  const gnome = (c, t, hat, coat, beard) => {
    const a = Math.sin(t * TAU), sw = a * 1.8;
    [-1, 1].forEach((s, i) => paint(c, oval(s * 6 + 1, -3 - Math.max(0, i ? a : -a) * 4, 6, 3.6), '#2b2322', { d: 1.5, ol: 1.3 }));
    paint(c, curve([[-13, -24], [-15, -8], [0, -4], [15, -8], [13, -24], [0, -30]]), coat, { d: 5 });
    [-1, 1].forEach((s) => paint(c, oval(s * 14.5, -15 + s * sw, 4, 4), '#c8b79c', { d: 1.4, ol: 1.3 }));
    paint(c, curve([[-12, -28], [0, -30], [12, -28], [12, -18], [6, -9], [sw, -3], [-6, -9], [-12, -18]]), beard, { d: 4 });
    line(c, P(`M-6 -21q1 6 4 9M6 -21q-1 6-4 9M0 -20v9`), rgba(INK, 0.28), 1.1);
    paint(c, oval(1, -27, 4.2, 3.4), '#c9826c', { d: 1.6, ol: 1.2 });
    paint(c, P(`M-15 -29C-13 -42 -6 -50 ${3 + sw} -66C${12 + sw} -62 ${9 + sw} -56 10 -50C13 -42 15 -36 16 -29Q0 -22 -15 -29z`), hat, { d: 5 });
    line(c, P('M-15 -30Q0 -23 16 -30'), rgba('#ffffff', 0.32), 2);
    eyes(c, 1, -28.5, 7, 1.7, '#ffe27a', true);
  };
  for (let i = 0; i < 4; i++) {
    def(`gnome${i}`, 48, 76, 24, 70, (c) => gnome(c, i / 4, '#2c6e73', '#5d6d6a', '#d9ded6'));
    def(`gnomeb${i}`, 48, 76, 24, 70, (c) => gnome(c, i / 4, '#5b3b63', '#6a5866', '#b9b2ad'));
  }

  for (let i = 0; i < 4; i++) def(`raven${i}`, 78, 62, 39, 34, (c) => {
    const f = [-24, -10, 12, -4][i];
    const wing = (s) => {
      const p = curve([[s * 4, -4], [s * 16, -6 + f * 0.55], [s * 34, -2 + f], [s * 30, 5 + f * 0.8], [s * 24, 5 + f * 0.6], [s * 20, 10 + f * 0.4], [s * 13, 8 + f * 0.2], [s * 6, 8]]);
      paint(c, p, '#1d2b36', { d: 4, hi: 'rgba(130,180,205,.5)' });
    };
    wing(-1);
    paint(c, P('M-10 2L-26 6L-22 11L-8 9z'), '#1d2b36', { d: 2 });
    paint(c, curve([[-12, 4], [-2, -6], [10, -8], [17, -5], [15, 2], [5, 10], [-6, 11]]), '#263844', { d: 4 });
    paint(c, P('M15 -7L27 -2L15 0z'), '#59646a', { d: 1.5, ol: 1.3 });
    wing(1);
    dot(c, 12, -4, 2.3, '#ff6a4a'); dot(c, 12.4, -4.2, 0.9, '#fff');
  });

  // Four-legged runner used by wolf and goat. p: 0..1 gallop phase.
  const legs = (c, p, xs, y0, len, col, w, far) => {
    xs.forEach((x, i) => {
      const ph = p + (i ? 0.5 : 0) + (far ? 0.12 : 0), a = Math.sin(ph * TAU) * 0.75, lift = Math.max(0, Math.cos(ph * TAU)) * 0.3;
      const kx = x + Math.sin(a) * len * 0.5, ky = y0 + Math.cos(a) * len * 0.5;
      const fx = kx + Math.sin(a * 0.4 - lift * 2.2) * len * 0.5, fy = ky + Math.cos(a * 0.4 - lift * 2.2) * len * 0.5;
      inkLine(c, P(`M${x} ${y0}L${kx} ${ky}L${fx} ${fy}l3 0`), far ? mix(col, INK, 0.45) : col, w);
    });
  };
  for (let i = 0; i < 6; i++) def(`wolf${i}`, 104, 66, 50, 60, (c) => {
    const p = i / 6, bob = Math.sin(p * TAU) * 2.5, col = '#566a76';
    c.translate(0, bob * 0.4);
    legs(c, p, [-20, 16], -22, 24, col, 5, true);
    paint(c, curve([[-26, -30], [-38, -36 + bob], [-46, -30 + bob], [-40, -25 + bob], [-28, -23]]), col, { d: 3 });
    paint(c, curve([[-28, -32], [-14, -36], [4, -40], [18, -42], [26, -34], [22, -22], [8, -18], [-10, -20], [-26, -20]]), col, { d: 7 });
    paint(c, P('M-22 -35l5 -5 3 4 5 -6 4 5 5 -7 4 5 6 -7 4 6 4 -5 3 9L-10 -30z'), '#38505c', { d: 0, ol: 1.2 });
    legs(c, p, [-20, 16], -22, 24, col, 5.6);
    paint(c, P('M16 -46L15 -58L24 -49z'), '#38505c', { d: 1.5, ol: 1.3 });
    paint(c, curve([[14, -42], [22, -51], [32, -48], [46, -38], [47, -33], [36, -30], [26, -29], [17, -31]]), col, { d: 4 });
    paint(c, P('M34 -31L46 -32L42 -26L33 -27z'), '#8f2f36', { d: 0, ol: 1.1 });
    c.fillStyle = '#f3f7f4'; c.fill(P('M36 -31.500l2 4 2 -4zM41 -32l2 4 1.500 -4z'));
    dot(c, 47, -36.5, 2, INK);
    eyes(c, 32, -42, 0, 1.9, '#ffcf4a', true);
  });

  // The straw Yule goat, tied with red ribbon.
  for (let i = 0; i < 6; i++) def(`goat${i}`, 92, 92, 42, 84, (c) => {
    const p = i / 6, st = '#dba94a', dk = '#a87327';
    legs(c, p, [-20, 14], -28, 30, st, 6, true);
    const body = curve([[-28, -46], [-10, -50], [12, -50], [22, -44], [22, -28], [8, -24], [-14, -24], [-28, -28]]);
    paint(c, body, st, { d: 7 });
    c.save(); c.clip(body);
    for (let k = 0; k < 13; k++) line(c, P(`M${-30 + k * 1.2} ${-50 + k * 2.2}q26 ${k % 2 ? 3 : -2} 54 ${k % 3}`), k % 2 ? dk : '#f3d386', 1.1);
    c.restore();
    legs(c, p, [-20, 14], -28, 30, st, 6.6);
    for (const x of [-15, 6]) { const r = P(`M${x} -50.500q4 13 0 26`); inkLine(c, r, '#c4242f', 4); }
    paint(c, P('M-28 -44l-9 -7 3 9 -7 0 9 7z'), st, { d: 2 });
    paint(c, curve([[14, -46], [18, -62], [26, -70], [38, -62], [43, -52], [36, -49], [28, -50], [24, -38]]), st, { d: 5 });
    paint(c, P('M34 -49l-1 12 -5 -9z'), '#f3d386', { d: 1, ol: 1.2 });
    for (const o of [4, 0]) { const h = P(`M${25 - o} -69C${18 - o} -84 ${2 - o} -84 ${1 - o} -70C${1 - o} -63 ${7 - o} -61 ${10 - o} -65`); inkLine(c, h, o ? dk : '#f0cf7c', 5); }
    line(c, P('M20 -58l14 6M22 -50l10 5'), '#c4242f', 2.4);
    eyes(c, 32, -60, 0, 2.1, '#ff5a36', true);
  });

  const snowBall = (c, x, y, r) => paint(c, oval(x, y, r, r * 0.94), '#eaf4f8', { d: r * 0.36, sh: 'rgba(66,120,148,.55)', ol: 1.7 });
  const snowFace = (c, y) => {
    for (const s of [-1, 1]) { line(c, P(`M${s * 9.500} ${y - 6}L${s * 3} ${y - 3}`), INK, 2.4); dot(c, s * 5.4, y, 2.7, INK); dot(c, s * 5.4, y, 1.1, '#6ff0ff'); }
    paint(c, P(`M0 ${y + 1}L17 ${y + 5}L0 ${y + 6}z`), '#ec7a25', { d: 1.6, ol: 1.2 });
    for (let k = 0; k < 5; k++) dot(c, -6 + k * 3, y + 9.5 - Math.sin((k / 4) * Math.PI) * 2.4, 1.3, INK);
  };
  def('snowman', 96, 118, 48, 110, (c) => {
    snowBall(c, 0, -18, 26);
    snowBall(c, 0, -48, 19);
    inkLine(c, P('M-16 -50L-36 -62M-28 -57L-33 -50M-31 -59L-32 -68'), '#5a4030', 2.8);
    inkLine(c, P('M16 -50L38 -58M29 -55L36 -48M31 -56L35 -66'), '#5a4030', 2.8);
    [-46, -38, -22].forEach((y) => { dot(c, 1, y, 2.6, INK); dot(c, 0.2, y - 0.8, 0.8, '#7d95a0'); });
    snowBall(c, 0, -72, 15);
    paint(c, P('M-15 -61Q0 -52 15 -61V-55Q0 -46 -15 -55z'), '#2c6e73', { d: 2 });
    paint(c, P('M-13 -57l-5 17 8 2 4 -16z'), '#2c6e73', { d: 2 });
    snowFace(c, -73);
    paint(c, P('M-17 -82Q0 -76 17 -82L16 -86H-16z'), '#29343c', { d: 1.5 });
    paint(c, P('M-11 -85L-12 -101Q0 -104 13 -100L11 -85Q0 -81 -11 -85z'), '#34424b', { d: 4 });
    line(c, P('M-11 -88Q0 -84 11 -88'), '#c9a24a', 3, 'butt');
  }, 2.8);
  def('snowhead', 46, 46, 23, 23, (c) => { snowBall(c, 0, 0, 17); snowFace(c, -3); }, 3);

  for (let i = 0; i < 4; i++) def(`nut${i}`, 68, 112, 32, 105, (c) => {
    const a = Math.sin((i / 4) * TAU);
    [-1, 1].forEach((s, k) => { const l = Math.max(0, k ? a : -a) * 5; paint(c, rrect(s * 6 - 5, -28 - l, 10, 20, 2), '#eee6d4', { d: 2 }); paint(c, P(`M${s * 6 - 5.500} ${-12 - l}h11v8l3 4h-14z`), '#23272c', { d: 2 }); });
    paint(c, P('M-14 -54H14L16 -25Q0 -20 -16 -25z'), '#27567a', { d: 5 });
    for (const y of [-48, -41, -34]) { line(c, P(`M-9 ${y}H9`), '#e0b64f', 2.4); dot(c, -9, y, 2, '#f7dd8c'); dot(c, 9, y, 2, '#f7dd8c'); }
    [-1, 1].forEach((s) => { paint(c, rrect(s * 18 - 4.5, -53, 9, 24, 4), '#27567a', { d: 2 }); paint(c, oval(s * 17, -54, 7, 4), '#e0b64f', { d: 2, ol: 1.3 }); dot(c, s * 18, -27, 4, INK); dot(c, s * 18, -27, 2.9, '#f0c8a4'); });
    inkLine(c, P('M21 -26V-78'), '#8a5a36', 3); paint(c, P('M19 -78l2 -13 2 13z'), '#cfdbe0', { d: 0, ol: 1.2 });
    paint(c, rrect(-12, -76, 24, 24, 5), '#f0c8a4', { d: 4 });
    paint(c, rrect(-8, -62, 16, 11, 2), '#fff', { d: 0, ol: 1.4 }); line(c, P('M-8 -56.500H8M-4 -62v11M0 -62v11M4 -62v11'), INK, 1);
    line(c, P('M-9 -64Q-4 -68 0 -64.500Q4 -68 9 -64'), '#2c2320', 3);
    for (const s of [-1, 1]) { dot(c, s * 5, -70, 2.6, '#fff'); dot(c, s * 5 + 0.6, -70, 1.3, '#e23a2e'); line(c, P(`M${s * 9} -75.500L${s * 2.500} -73`), '#2c2320', 2); }
    paint(c, P('M-13 -75V-94Q0 -98 13 -94V-75Q0 -71 -13 -75z'), '#1e2a33', { d: 4 }); line(c, P('M-13 -78Q0 -74 13 -78'), '#e0b64f', 2.6, 'butt');
    paint(c, P('M0 -92l3 5 5 .500 -4 3.500 1.500 5 -5.500 -3 -5.500 3 1.500 -5 -4 -3.500 5 -.500z'), '#e0b64f', { d: 0, ol: 1 });
  });

  for (let i = 0; i < 4; i++) def(`wight${i}`, 70, 92, 35, 84, (c) => {
    const t = (i / 4) * TAU, pts = [[-14, -62], [0, -76], [14, -62], [20, -36]];
    for (let k = 0; k <= 6; k++) { const x = 22 - k * 7.3; pts.push([x, (k % 2 ? -16 : -2) + Math.sin(t + k * 1.7) * 5]); }
    pts.push([-20, -36]);
    const p = curve(pts), g = c.createLinearGradient(0, -76, 0, 4);
    g.addColorStop(0, '#9fd9e2'); g.addColorStop(0.55, 'rgba(92,170,190,.86)'); g.addColorStop(1, 'rgba(70,140,170,0)');
    line(c, p, 'rgba(13,48,60,.5)', 3); c.fillStyle = g; c.fill(p);
    line(c, P('M-9 -46q2 16-2 28M8 -44q-2 14 3 26M-1 -40v22'), 'rgba(16,66,84,.35)', 2);
    paint(c, curve([[-11, -58], [0, -70], [11, -58], [9, -48], [0, -42], [-9, -48]]), '#0e2c38', { d: 0, ol: 0 });
    eyes(c, 0, -57, 4.4, 2.5, '#d8fdff', true);
    line(c, P('M-4 -49q4 -3 8 0'), '#8fe6f0', 1.6);
    for (const s of [-1, 1]) paint(c, curve([[s * 16, -46], [s * 27, -44 + Math.sin(t) * 3], [s * 31, -36 + Math.sin(t) * 3], [s * 24, -34], [s * 15, -36]]), '#8ccfda', { d: 2, ol: 1.2, ink: 'rgba(13,48,60,.6)' });
  });

  def('bauble', 50, 56, 25, 28, (c) => {
    paint(c, rrect(-5, -25, 10, 7, 1.5), '#e0b64f', { d: 1.5 }); line(c, oval(0, -26, 3, 3), INK, 2);
    const b = oval(0, 0, 19, 19);
    paint(c, b, '#2f7f6c', { d: 7 });
    c.save(); c.clip(b); line(c, P('M-20 -4l5 5 5 -5 5 5 5 -5 5 5 5 -5 5 5 5 -5'), '#f0d487', 3); line(c, P('M-20 7H20M-20 -10H20'), '#f0d487', 2); c.restore();
    line(c, P('M-4 -18l4 8 -5 6 7 7 -3 9 5 6'), INK, 2.2); line(c, P('M0 -10l8 -3M2 3l9 3M-1 12l-9 1'), INK, 1.6);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.fill(oval(-8, -9, 3.4, 5, 0.7));
  });

  for (let i = 0; i < 4; i++) def(`kramp${i}`, 80, 96, 40, 90, (c) => {
    const a = Math.sin((i / 4) * TAU), col = '#4a3437';
    const tl = P(`M-10 -20C-24 -14 -30 ${-26 + a * 3} -25 ${-34 + a * 3}`); inkLine(c, tl, col, 3); paint(c, P(`M-25 ${-34 + a * 3}l-5 -5 8 -4 2 8z`), '#b02a35', { d: 0, ol: 1.2 });
    [-1, 1].forEach((s, k) => { const l = Math.max(0, k ? a : -a) * 5; inkLine(c, P(`M${s * 6} -22L${s * 9} ${-12 - l}L${s * 7} ${-4 - l}`), col, 5); paint(c, P(`M${s * 7 - 5} ${-l}l1.500 -6h7l1.500 6z`), '#1c1a1d', { d: 0, ol: 1.2 }); });
    paint(c, curve([[-12, -44], [0, -48], [12, -44], [13, -28], [0, -18], [-13, -28]]), col, { d: 5 });
    line(c, P('M-6 -34l3 4 3 -4 3 4 3 -4'), '#7b595a', 1.8);
    [-1, 1].forEach((s) => { inkLine(c, P(`M${s * 12} -41L${s * 21} ${-33 + s * a * 4}L${s * 26} ${-42 + s * a * 4}`), col, 4.4); line(c, P(`M${s * 26} ${-42 + s * a * 4}l${s * 5} -3m${-s * 5} 3l${s * 2} -6m${-s * 2} 6l${s * 5} 2`), '#e9dcc4', 1.8); });
    paint(c, curve([[-12, -56], [0, -66], [12, -56], [9, -44], [0, -39], [-9, -44]]), col, { d: 4 });
    [-1, 1].forEach((s) => paint(c, P(`M${s * 5} -62C${s * 8} -74 ${s * 18} -72 ${s * 16} -80C${s * 26} -72 ${s * 18} -60 ${s * 11} -57z`), '#d6c29a', { d: 2 }));
    eyes(c, 1, -54, 5, 2.2, '#ffb02e', true);
    paint(c, P('M-6 -47Q1 -44 8 -47L5 -41Q1 -39 -3 -41z'), '#1c1012', { d: 0, ol: 1 }); c.fillStyle = '#fff'; c.fill(P('M-4 -46.500l1.500 3 1.500 -2.500zM3 -46l1.500 2.500 1.500 -3z'));
    paint(c, P('M0 -41l3 17 -7 -8z'), '#c4242f', { d: 0, ol: 1.1 });
  });

  // Fir tree with intent. Looks like scenery until it stands up.
  const firBody = (c, seed, h, w, tiers, col, lean) => {
    const R = EE.rng(seed);
    paint(c, P(`M-5 0L-4 -16H4L5 0q-5 2-10 0z`), '#5a4030', { d: 3 });
    for (let k = 0; k < tiers; k++) {
      const t = k / tiers, y = -12 - t * (h - 34), ww = w * (1 - t * 0.78), th = (h / tiers) * 1.55, x = lean * t * t;
      const n = 7, pts = [];
      for (let i = 0; i <= n; i++) { const u = i / n, dx = (u - 0.5) * 2 * ww; pts.push([x + dx + R.range(-1.5, 1.5), y + (i % 2 ? -5 : 3) - Math.abs(dx) * 0.10 + R.range(-1.5, 1.5)]); }
      let d = `M${x + lean * 0.12} ${y - th}C${x + ww * 0.3} ${y - th * 0.52} ${x + ww * 0.66} ${y - th * 0.24} ${pts[n][0]} ${pts[n][1]}`;
      for (let i = n - 1; i >= 0; i--) d += `Q${(pts[i][0] + pts[i + 1][0]) / 2} ${Math.max(pts[i][1], pts[i + 1][1]) + 2} ${pts[i][0]} ${pts[i][1]}`;
      d += `C${x - ww * 0.66} ${y - th * 0.24} ${x - ww * 0.3} ${y - th * 0.52} ${x + lean * 0.12} ${y - th}z`;
      const p = P(d), base = mix(col, '#2f7d74', t * 0.35);
      paint(c, p, base, { d: Math.max(4, ww * 0.26), sh: 'rgba(5,28,38,.5)', hi: 'rgba(150,225,215,.35)' });
      // snow lying on the boughs
      c.save(); c.clip(p);
      let s = `M${x} ${y - th - 6}C${x + ww * 0.34} ${y - th * 0.5} ${x + ww * 0.7} ${y - th * 0.24} ${x + ww * 1.08} ${y - 2}L${x + ww * 0.78} ${y - 1 - R.range(0, 5)}`;
      const m = 5; for (let i = 0; i <= m; i++) { const u = 0.7 - (i / m) * 1.5; s += `Q${x + ww * (u + 0.14)} ${y - th * 0.30 - R.range(0, 6) + Math.abs(u) * 9} ${x + ww * u} ${y - th * 0.36 + (i % 2 ? 5 : -4) + Math.abs(u) * 12}`; }
      s += `L${x - ww * 1.08} ${y - 2}C${x - ww * 0.7} ${y - th * 0.24} ${x - ww * 0.34} ${y - th * 0.5} ${x} ${y - th - 6}z`;
      const sp = P(s); c.fillStyle = '#e6f2f6'; c.fill(sp); c.save(); c.clip(sp); c.fillStyle = 'rgba(96,150,178,.55)'; c.fillRect(x + ww * 0.12, y - th - 10, ww * 2, th * 2); c.restore();
      c.restore();
    }
  };
  [[11, 150, 46, 4, '#1c5550', 3], [23, 190, 54, 5, '#1a4d4d', -5], [37, 118, 40, 3, '#23605a', 2], [58, 214, 50, 6, '#174645', 6]].forEach((a, i) => def(`pine${i}`, a[2] * 2 + 24, a[1] + 26, a[2] + 12, a[1] + 14, (c) => firBody(c, ...a), 2.2));
  for (let i = 0; i < 4; i++) def(`tannen${i}`, 124, 176, 62, 164, (c) => {
    const a = Math.sin((i / 4) * TAU);
    [-1, 1].forEach((s, k) => { const l = Math.max(0, k ? a : -a) * 8; inkLine(c, P(`M${s * 5} -24C${s * 16} -20 ${s * 18} ${-10 - l} ${s * 16} ${-2 - l}m0 0l${s * 11} 3m${-s * 11} -3l${-s * 5} 4m${s * 5} -4l${s * 5} 5`), '#5a4030', 5); });
    c.save(); c.translate(0, -14); c.rotate(a * 0.03); firBody(c, 91, 142, 48, 4, '#1c5550', a * 5);
    paint(c, P('M-17 -62q6 -9 13 0q-6 5-13 0z'), '#071a1e', { d: 0, ol: 0 }); paint(c, P('M5 -62q7 -9 13 0q-7 5-13 0z'), '#071a1e', { d: 0, ol: 0 });
    eyes(c, 0.5, -62, 11, 2.7, '#ff8a3a', true);
    paint(c, P('M-20 -46l6 -5 5 5 5 -6 5 6 5 -6 5 6 6 -5 4 5q-20 17-41 0z'), '#071a1e', { d: 0, ol: 0 });
    c.restore();
    [-1, 1].forEach((s) => inkLine(c, P(`M${s * 26} -62C${s * 42} -62 ${s * 48} ${-72 + a * s * 6} ${s * 52} ${-82 + a * s * 6}m0 0l${s * 5} -9m${-s * 5} 9l${s * 8} -1m${-s * 8} 1l${-s * 3} -10`), '#5a4030', 3.6));
  }, 2.4);

  // ---------------------------------------------------------------- bosses, in parts
  def('cat_body', 250, 140, 125, 92, (c) => {
    const b = curve([[-104, -18], [-84, -58], [-34, -74], [20, -68], [70, -72], [106, -40], [102, 2], [58, 24], [-20, 22], [-82, 26]]);
    paint(c, b, '#1f2b35', { d: 22, sh: 'rgba(4,12,18,.6)', hi: 'rgba(140,190,215,.45)', e: 2.4, ol: 2.4 });
    c.save(); c.clip(b); for (let k = 0; k < 9; k++) line(c, P(`M${-84 + k * 20} -80q10 26 ${k % 2 ? 4 : -2} 44`), 'rgba(92,128,148,.34)', 5); c.restore();
    for (let k = 0; k < 12; k++) line(c, P(`M${-92 + k * 16} ${-44 - Math.sin(k / 3.5) * 24}l-5 -9`), '#1f2b35', 5);
  }, 1.8);
  def('cat_head', 176, 160, 80, 92, (c) => {
    paint(c, P('M-62 -34L-72 -86L-22 -58zM62 -36L78 -84L24 -58z'), '#1f2b35', { d: 7, hi: 'rgba(140,190,215,.5)', e: 2, ol: 2.4 });
    c.fillStyle = '#7e3b47'; c.fill(P('M-56 -42L-63 -72L-34 -55zM56 -44L67 -70L35 -56z'));
    paint(c, curve([[-74, 2], [-62, -42], [-22, -60], [22, -60], [62, -42], [76, 2], [54, 36], [18, 52], [-16, 52], [-52, 36]]), '#273642', { d: 16, sh: 'rgba(4,12,18,.55)', hi: 'rgba(140,190,215,.5)', e: 2.2, ol: 2.4 });
    line(c, P('M-10 -56l2 20M0 -58v24M10 -56l-2 20'), 'rgba(100,140,160,.45)', 5);
    for (const s of [-1, 1]) {
      const e = P(`M${s * 12} -6C${s * 20} -28 ${s * 44} -30 ${s * 54} -14C${s * 46} 6 ${s * 24} 10 ${s * 12} -6z`), g = c.createRadialGradient(s * 33, -10, 2, s * 33, -10, 24);
      g.addColorStop(0, '#fff6a8'); g.addColorStop(0.6, '#ffc928'); g.addColorStop(1, '#e87a14'); line(c, e, '#0a141a', 6); c.fillStyle = g; c.fill(e);
      c.fillStyle = '#0a141a'; c.fill(oval(s * 32, -11, 4, 13)); dot(c, s * 32 - 6, -17, 3, '#fff');
      for (const k of [-1, 0, 1]) line(c, P(`M${s * 34} ${22 + k * 5}Q${s * 64} ${18 + k * 9} ${s * 88} ${20 + k * 16}`), 'rgba(225,240,245,.75)', 1.6);
    }
    paint(c, curve([[-24, 18], [0, 10], [24, 18], [22, 34], [0, 40], [-22, 34]]), '#40525e', { d: 5, ol: 0 });
    c.fillStyle = '#d9727a'; c.fill(P('M-8 10H8L0 19z'));
    paint(c, P('M-20 30Q0 22 20 30Q16 48 0 48Q-16 48 -20 30z'), '#4a0f1a', { d: 0, ol: 2 });
    c.fillStyle = '#fff'; c.fill(P('M-16 29l4 13 5 -14zM16 29l-4 13 -5 -14zM-6 47l3 -7 3 7zM1 47l3 -7 3 7z'));
  }, 2);
  def('cat_paw', 52, 80, 26, 62, (c) => {
    paint(c, P('M-15 -56Q0 -62 15 -56L17 -14Q24 -8 22 4Q0 12 -22 4Q-24 -8 -17 -14z'), '#1b2630', { d: 9, sh: 'rgba(4,12,18,.6)', hi: 'rgba(140,190,215,.45)', ol: 2.2 });
    line(c, P('M-8 -6v11M7 -6v11'), 'rgba(120,160,180,.6)', 2.4);
    c.fillStyle = '#eef6f8'; c.fill(P('M-18 4l3 8 4 -7zM-3 7l3 8 4 -8zM12 5l4 7 3 -9z'));
  }, 1.8);
  def('cat_tail', 36, 36, 18, 18, (c) => paint(c, oval(0, 0, 14, 14), '#1f2b35', { d: 6, sh: 'rgba(4,12,18,.5)', hi: 'rgba(140,190,215,.4)', ol: 2 }), 1.8);

  // Mari Lwyd: the horse skull under a white sheet, hung with ribbons and bells.
  for (let i = 0; i < 4; i++) def(`mari_body${i}`, 190, 236, 95, 224, (c) => {
    const t = (i / 4) * TAU, pts = [[-26, -204], [8, -216], [40, -196], [58, -140], [68, -74]];
    for (let k = 0; k <= 9; k++) pts.push([76 - k * 16.8, (k % 2 ? -14 : 0) + Math.sin(t + k * 1.3) * 5]);
    pts.push([-66, -74], [-50, -142]);
    const p = curve(pts);
    paint(c, p, '#e4e8e2', { d: 26, sh: 'rgba(52,86,104,.55)', e: 3, ol: 2.6 });
    c.save(); c.clip(p);
    for (let k = 0; k < 7; k++) line(c, P(`M${-20 + k * 8} -196Q${-40 + k * 14 + Math.sin(t + k) * 5} -100 ${-62 + k * 22} 6`), 'rgba(60,98,116,.32)', 4);
    for (let k = 0; k < 6; k++) { const x = -48 + k * 19, y = -52 + ((k * 37) % 23); c.fillStyle = ['#b02a35', '#2c6e73', '#d59f35'][k % 3]; c.fill(P(`M${x} ${y}l6 -8 6 8 -6 8z`)); }
    c.restore();
    for (let k = 0; k < 5; k++) { const x = -44 + k * 22, y = -148 + Math.abs(k - 2) * -7; dot(c, x, y, 7.5, INK); dot(c, x, y, 5.8, '#e2b650'); dot(c, x - 1.6, y - 2, 1.6, '#fff3c4'); line(c, P(`M${x - 4} ${y + 1.500}h8`), INK, 1.6); }
  }, 1.8);
  def('mari_skull', 180, 124, 52, 82, (c) => {
    const p = curve([[-38, -24], [-14, -46], [22, -44], [52, -24], [92, -8], [112, 4], [110, 18], [84, 20], [46, 14], [16, 20], [-18, 22], [-40, 4]]);
    paint(c, p, '#ede6d2', { d: 11, sh: 'rgba(96,84,66,.5)', e: 2, ol: 2.6 });
    paint(c, curve([[2, -26], [18, -32], [32, -22], [26, -8], [10, -4], [0, -12]]), '#121e24', { d: 0, ol: 1 });
    const g = c.createRadialGradient(16, -17, 1, 16, -17, 15); g.addColorStop(0, '#dffcff'); g.addColorStop(0.35, '#46d6e6'); g.addColorStop(1, 'rgba(30,150,170,0)'); c.fillStyle = g; c.fillRect(-4, -36, 42, 40);
    paint(c, curve([[92, -4], [104, 0], [106, 8], [96, 6]]), '#121e24', { d: 0, ol: 0.5 });
    line(c, P('M34 -14Q60 2 88 4M-20 -10Q-6 4 14 6'), 'rgba(96,84,66,.6)', 2);
    for (let k = 0; k < 8; k++) paint(c, rrect(44 + k * 8, 14 + k * 0.4, 6.6, 10, 2), '#fffaf0', { d: 0, ol: 1 });
    paint(c, P('M-24 -40L-34 -66L-8 -48zM2 -46L0 -70L20 -48z'), '#ede6d2', { d: 4, ol: 2 });
    // holly crown
    for (let k = 0; k < 5; k++) { c.save(); c.translate(-22 + k * 12, -42 - Math.sin((k / 4) * Math.PI) * 6); c.rotate(-0.6 + k * 0.35); paint(c, P('M0 0Q3 -4 1 -8Q6 -8 6 -14Q11 -11 14 -17Q17 -8 13 -2Q8 4 0 0z'), '#2c7a4c', { d: 2, ol: 1.2 }); c.restore(); }
    for (const [x, y] of [[-8, -46], [2, -50], [9, -46]]) { dot(c, x, y, 5, INK); dot(c, x, y, 3.8, '#d4262f'); dot(c, x - 1.2, y - 1.2, 1.1, '#fff'); }
  }, 2);
  def('mari_jaw', 120, 44, 14, 12, (c) => {
    paint(c, curve([[-6, -4], [14, 2], [50, 6], [86, 4], [94, 12], [84, 20], [44, 20], [8, 14], [-8, 6]]), '#e0d7bf', { d: 6, sh: 'rgba(96,84,66,.5)', ol: 2.4 });
    for (let k = 0; k < 7; k++) paint(c, rrect(30 + k * 8, -2 + k * 0.3, 6.4, 9, 2), '#fffaf0', { d: 0, ol: 1 });
  }, 2);

  def('kr_body', 220, 210, 110, 190, (c) => {
    [-1, 1].forEach((s) => {
      paint(c, curve([[s * 14, -78], [s * 52, -76], [s * 60, -48], [s * 44, -28], [s * 52, -12], [s * 34, -8], [s * 18, -34]]), '#3b2a2c', { d: 10, sh: 'rgba(8,6,10,.6)', ol: 2.4 });
      paint(c, P(`M${s * 28} 2L${s * 32} -16H${s * 54}L${s * 60} 2z`), '#17161a', { d: 3, ol: 2 });
    });
    paint(c, curve([[-62, -148], [-24, -168], [24, -168], [62, -148], [70, -104], [48, -64], [0, -52], [-48, -64], [-70, -104]]), '#4a3437', { d: 20, sh: 'rgba(8,6,10,.55)', hi: 'rgba(220,170,150,.35)', e: 2.4, ol: 2.6 });
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7 - r; k++) line(c, P(`M${-42 + r * 7 + k * 14} ${-136 + r * 18}l5 9 5 -9`), '#76585a', 2.6);
    line(c, P('M-64 -140Q-20 -96 40 -62'), INK, 14); line(c, P('M-64 -140Q-20 -96 40 -62'), '#6e2028', 10);
    for (let k = 0; k < 5; k++) { const t = 0.12 + k * 0.19, x = -64 * (1 - t) * (1 - t) - 40 * t * (1 - t) + 40 * t * t, y = -140 * (1 - t) * (1 - t) - 192 * t * (1 - t) - 62 * t * t; dot(c, x, y, 7, INK); dot(c, x, y, 5.4, '#e2b650'); dot(c, x - 1.5, y - 1.7, 1.5, '#fff3c4'); }
    paint(c, P('M-50 -68Q0 -46 50 -68L54 -54Q0 -30 -54 -54z'), '#2a2024', { d: 4, ol: 2 }); paint(c, rrect(-11, -62, 22, 18, 3), '#e2b650', { d: 4, ol: 1.8 });
  }, 1.8);
  def('kr_head', 210, 220, 105, 130, (c) => {
    [-1, 1].forEach((s) => {
      const h = P(`M${s * 18} -38C${s * 22} -78 ${s * 62} -82 ${s * 66} -112C${s * 68} -120 ${s * 76} -120 ${s * 78} -112C${s * 92} -72 ${s * 68} -34 ${s * 38} -20z`);
      paint(c, h, '#cdb88d', { d: 9, sh: 'rgba(70,46,28,.6)', e: 2, ol: 2.4 }); c.save(); c.clip(h); for (let k = 0; k < 8; k++) line(c, P(`M${s * (22 + k * 8)} ${-30 - k * 10}q${s * 14} -10 ${s * 26} 6`), 'rgba(80,54,34,.55)', 2.4); c.restore();
      paint(c, P(`M${s * 38} -18L${s * 74} -28L${s * 44} 4z`), '#4a3437', { d: 4, ol: 2 });
    });
    paint(c, curve([[-42, -22], [-24, -44], [24, -44], [42, -22], [40, 14], [22, 40], [0, 48], [-22, 40], [-40, 14]]), '#5a3e40', { d: 13, sh: 'rgba(8,6,10,.5)', hi: 'rgba(240,190,160,.4)', e: 2.2, ol: 2.6 });
    line(c, P('M-34 -22Q-18 -26 -7 -11M34 -22Q18 -26 7 -11'), '#1c1012', 8);
    for (const s of [-1, 1]) { const g = c.createRadialGradient(s * 18, -8, 1, s * 18, -8, 15); g.addColorStop(0, '#fff2a0'); g.addColorStop(0.4, '#ff8a1e'); g.addColorStop(1, 'rgba(230,60,10,0)'); c.fillStyle = g; c.fillRect(s * 18 - 16, -24, 32, 32); dot(c, s * 18, -8, 5, '#ffe680'); dot(c, s * 18, -8, 2, '#3a0d06'); }
    paint(c, curve([[-9, -4], [0, -12], [9, -4], [11, 8], [0, 13], [-11, 8]]), '#6f4c4c', { d: 4, ol: 1.4 });
    paint(c, P('M-28 14Q0 24 28 14Q24 40 0 42Q-24 40 -28 14z'), '#200a0e', { d: 0, ol: 2 });
    c.fillStyle = '#f7efdc'; c.fill(P('M-25 15l4 12 5 -9 4 8 5 -7 4 7 3 -7 3 7 4 -7 5 7 4 -8 5 9 4 -12Q0 25 -25 15zM-16 38l3 -9 4 10zM16 38l-3 -9 -4 10z'));
    paint(c, P('M-7 32Q0 26 8 32Q13 52 5 72Q2 82 -4 70Q-9 50 -7 32z'), '#d4262f', { d: 5, ol: 1.8 }); line(c, P('M1 36q3 14 0 30'), '#8f1521', 2);
    paint(c, P('M-26 34L-16 40L-14 62L-28 48zM26 34L18 40L18 58L30 48z'), '#2c2022', { d: 2, ol: 1.6 });
  }, 2);
  def('kr_arm', 60, 112, 28, 14, (c) => {
    paint(c, curve([[-16, -4], [2, -11], [18, -2], [19, 26], [14, 56], [18, 72], [4, 84], [-12, 76], [-13, 52], [-18, 26]]), '#4a3437', { d: 10, sh: 'rgba(8,6,10,.55)', hi: 'rgba(220,170,150,.35)', ol: 2.4 });
    for (let k = 0; k < 4; k++) line(c, P(`M${-10 + (k % 2) * 7} ${8 + k * 14}l5 8 5 -8`), '#76585a', 2.4);
    for (const x of [-10, 0, 10]) paint(c, P(`M${x - 3.500} 76l3.500 16 3.500 -16z`), '#e9dcc4', { d: 0, ol: 1.5 });
  }, 1.8);
  def('kr_birch', 60, 130, 30, 118, (c) => {
    for (let k = -4; k <= 4; k++) inkLine(c, P(`M0 -30Q${k * 3} -70 ${k * 6.500} ${-108 + Math.abs(k) * 4}m0 0m${-k * 1.400} 22l${k > 0 ? 7 : -7} -9`), k % 2 ? '#8a5f3e' : '#6b452c', 2);
    inkLine(c, P('M0 6V-40'), '#6b452c', 9); inkLine(c, P('M-6 -34H6M-6 -26H6'), '#c4242f', 4);
  }, 1.8);
  def('chain', 22, 14, 11, 7, (c) => { line(c, rrect(-8, -4, 16, 8, 4), INK, 5); line(c, rrect(-8, -4, 16, 8, 4), '#9fb0b6', 2.4); }, 3);

  // ---------------------------------------------------------------- scenery
  const birch = (seed) => (c) => {
    const R = EE.rng(seed);
    const limb = (x, y, a, l, w, n) => {
      const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
      const p = P(`M${x} ${y}Q${(x + x2) / 2 + R.range(-4, 4)} ${(y + y2) / 2} ${x2} ${y2}`);
      if (n > 0) for (let i = 0; i < (n > 2 ? 3 : 2); i++) limb(x + (x2 - x) * R.range(0.5, 1), y + (y2 - y) * R.range(0.5, 1), a + R.sign() * R.range(0.3, 0.8), l * R.range(0.5, 0.72), w * 0.55, n - 1);
      line(c, p, INK, w + 2.4); line(c, p, n > 1 ? '#c5d0ce' : '#6f7f82', w);
      if (n > 1) { c.save(); c.translate(-w * 0.18, 0); line(c, p, '#eef4f1', w * 0.4); c.restore(); }
    };
    limb(0, 0, -Math.PI / 2 + R.range(-0.08, 0.08), 74, 8, 4);
    for (let k = 0; k < 7; k++) line(c, P(`M-3 ${-6 - k * 9}h${3 + (k % 3) * 1.500}`), '#3c4b4f', 2);
  };
  def('birch0', 180, 172, 90, 160, birch(5), 2.2);
  def('birch1', 180, 172, 90, 160, birch(12), 2.2);
  def('stump', 60, 46, 30, 36, (c) => {
    paint(c, P('M-18 -24Q-16 -8 -24 0Q0 9 24 0Q16 -8 18 -24z'), '#6a4a34', { d: 7 });
    paint(c, oval(0, -24, 18.5, 7), '#c99f6b', { d: 0 }); line(c, oval(0, -24, 11, 4), '#9a7143', 1.5); line(c, oval(0, -24, 5, 2), '#9a7143', 1.5);
    paint(c, curve([[-19, -25], [-10, -33], [4, -32], [10, -27], [0, -24], [-10, -21]]), '#eff7fa', { d: 2, sh: 'rgba(96,150,178,.5)', ol: 1.2 });
  }, 2.4);
  const rock = (pts, snow, w, h) => (c) => { paint(c, poly(...pts), '#6d8088', { d: 9, sh: 'rgba(16,40,52,.45)', ol: 2 }); line(c, P(`M${pts[1][0]} ${pts[1][1]}L${w * 0.05} ${-h * 0.35}L${w * 0.3} ${-2}`), 'rgba(16,40,52,.35)', 2); paint(c, curve(snow), '#eff7fa', { d: 3, sh: 'rgba(96,150,178,.55)', ol: 1.6 }); };
  def('rock0', 84, 62, 42, 52, rock([[-34, 2], [-30, -24], [-8, -42], [18, -36], [34, -14], [32, 4], [0, 8]], [[-29, -25], [-9, -45], [18, -39], [28, -23], [14, -27], [4, -22], [-8, -29], [-18, -22]], 68, 44), 2.2);
  def('rock1', 60, 46, 30, 36, rock([[-24, 2], [-22, -16], [-4, -26], [16, -22], [24, -4], [18, 4], [0, 6]], [[-21, -17], [-4, -29], [16, -25], [20, -14], [8, -17], [-6, -13]], 48, 28), 2.2);
  def('bush', 76, 60, 38, 50, (c) => {
    paint(c, curve([[-30, 0], [-32, -18], [-18, -34], [2, -40], [22, -32], [32, -14], [28, 2], [0, 6]]), '#24604f', { d: 9 });
    const R = EE.rng(8); for (let k = 0; k < 16; k++) { const x = R.range(-24, 24), y = R.range(-28, 0); line(c, P(`M${x} ${y}q3 -5 7 -3`), '#3c8a6b', 2.2); }
    for (let k = 0; k < 9; k++) { const x = R.range(-24, 24), y = R.range(-24, -2); dot(c, x, y, 3.8, INK); dot(c, x, y, 2.8, '#d4262f'); dot(c, x - 0.8, y - 0.9, 0.8, '#fff'); }
    paint(c, curve([[-30, -20], [-17, -37], [2, -43], [22, -35], [28, -22], [14, -28], [2, -25], [-8, -31], [-18, -23]]), '#eff7fa', { d: 3, sh: 'rgba(96,150,178,.55)', ol: 1.5 });
  }, 2.4);
  def('fence', 120, 58, 60, 48, (c) => {
    for (const y of [-14, -28]) paint(c, P(`M-56 ${y}L56 ${y + 3}v6L-56 ${y + 6}z`), '#7a5a42', { d: 2 });
    for (const [x, r] of [[-44, -0.05], [-15, 0.04], [14, -0.02], [44, 0.08]]) { c.save(); c.translate(x, 0); c.rotate(r); paint(c, P('M-5 2V-36L0 -42L5 -36V2z'), '#8a6850', { d: 3 }); paint(c, P('M-6.500 -35Q0 -48 6.500 -35Q0 -32 -6.500 -35z'), '#eff7fa', { d: 1.5, ol: 1.2 }); c.restore(); }
  }, 2.2);
  def('stone', 62, 96, 31, 86, (c) => {
    paint(c, curve([[-22, 0], [-24, -40], [-16, -70], [2, -78], [18, -66], [22, -36], [22, 0], [0, 6]]), '#61757f', { d: 10, sh: 'rgba(16,40,52,.5)', ol: 2 });
    line(c, P('M-6 -56v18M-6 -56l8 6 -8 5M6 -40v18M6 -31l-9 -5M-8 -24v14M-8 -17h9'), '#16343f', 3.4); line(c, P('M-6 -56v18M-6 -56l8 6 -8 5M6 -40v18M6 -31l-9 -5M-8 -24v14M-8 -17h9'), '#7fe0dd', 1.5);
    paint(c, curve([[-18, -66], [-12, -78], [3, -84], [17, -74], [20, -62], [8, -66], [-4, -62]]), '#eff7fa', { d: 3, sh: 'rgba(96,150,178,.55)', ol: 1.5 });
  }, 2.2);
  const house = (wall, roof, flip) => (c) => {
    if (flip) c.scale(-1, 1);
    paint(c, poly([-88, 0], [-88, -72], [88, -72], [88, 0]), wall, { d: 0, ol: 2.4 });
    c.fillStyle = rgba(INK, 0.3); c.fillRect(24, -72, 64, 72);
    for (let k = 0; k < 6; k++) line(c, P(`M-88 ${-10 - k * 12}H88`), rgba(INK, 0.22), 1.6);
    for (const x of [-88, -24, 24, 88]) paint(c, poly([x - 4, 0], [x - 4, -74], [x + 4, -74], [x + 4, 0]), '#efe7d6', { d: 1.5, ol: 1.5 });
    const win = (x) => { paint(c, rrect(x - 17, -58, 34, 34, 2), '#efe7d6', { d: 2, ol: 1.8 }); const g = c.createLinearGradient(0, -56, 0, -26); g.addColorStop(0, '#ffe9a0'); g.addColorStop(1, '#ff9d3c'); c.fillStyle = g; c.fillRect(x - 13, -54, 26, 26); line(c, P(`M${x} -54v26M${x - 13} -41h26`), '#8a5a36', 2.4); paint(c, P(`M${x - 20} -24h40v5h-40z`), '#eff7fa', { d: 0, ol: 1.4 }); };
    win(-56); win(56);
    paint(c, P('M-15 0V-46Q0 -58 15 -46V0z'), '#7d2630', { d: 4, ol: 2 }); dot(c, 9, -22, 2, '#e2b650');
    line(c, oval(0, -36, 6.5, 6.5), '#2c7a4c', 4.4); dot(c, 0, -29, 2.2, '#d4262f');
    paint(c, poly([34, -128], [34, -176], [60, -176], [60, -118]), '#8a5148', { d: 6, ol: 2 }); paint(c, P('M31 -176q16 -9 32 0v5h-32z'), '#eff7fa', { d: 2, ol: 1.6 });
    const rf = P('M-104 -66L-62 -146Q0 -154 62 -146L104 -66Q0 -58 -104 -66z');
    paint(c, rf, roof, { d: 0, ol: 2.4 });
    c.save(); c.clip(rf); c.fillStyle = '#e9f4f8'; c.fill(curve([[-110, -78], [-64, -152], [0, -160], [64, -152], [110, -76], [92, -86], [70, -80], [48, -92], [22, -82], [0, -90], [-26, -80], [-52, -92], [-78, -82]])); c.fillStyle = 'rgba(96,150,178,.42)'; c.fill(poly([14, -160], [62, -156], [112, -70], [34, -78])); c.restore();
    for (let k = 0; k < 13; k++) { const x = -96 + k * 16, l = 6 + ((k * 7) % 11); c.fillStyle = 'rgba(205,238,248,.95)'; c.fill(P(`M${x - 3} -66h6l-3 ${l}z`)); }
  };
  def('house0', 224, 200, 112, 186, house('#8e2f35', '#3f525b'), 2);
  def('house1', 224, 200, 112, 186, house('#33656e', '#4d4048', true), 2);
  def('post', 40, 124, 20, 116, (c) => {
    paint(c, P('M-3 0V-84H3V0q-3 2-6 0z'), '#33454d', { d: 2 }); paint(c, P('M-7 2l2 -10h10l2 10z'), '#33454d', { d: 2 });
    paint(c, P('M-10 -88L-7 -104H7L10 -88z'), '#5d6f74', { d: 3 }); line(c, P('M0 -104v16'), '#33454d', 1.8);
    paint(c, P('M-10 -103Q0 -118 10 -103z'), '#33454d', { d: 2 }); paint(c, P('M-10 -105Q0 -120 10 -105Q0 -110 -10 -105z'), '#eff7fa', { d: 0, ol: 1.2 });
  }, 2.2);
  def('sled', 86, 56, 43, 46, (c) => {
    inkLine(c, P('M-34 -2H26Q38 -4 34 -18'), '#46565c', 3); inkLine(c, P('M-22 -2V-16M14 -2V-16'), '#7a5a42', 3.4);
    paint(c, P('M-36 -22H28V-15H-36z'), '#c4242f', { d: 2 });
    paint(c, rrect(-30, -42, 24, 20, 2), '#2c6e73', { d: 4 }); line(c, P('M-18 -42v20M-30 -32h24'), '#f0d487', 3, 'butt'); paint(c, rrect(-4, -38, 20, 16, 2), '#e5a72c', { d: 4 }); line(c, P('M6 -38v16'), '#c4242f', 3, 'butt');
    paint(c, curve([[-31, -42], [-20, -48], [-6, -44], [-6, -40], [-20, -39]]), '#eff7fa', { d: 0, ol: 1.2 });
  }, 2.4);
  def('grave', 44, 56, 22, 46, (c) => { paint(c, P('M-15 2V-28Q-14 -42 0 -42Q14 -42 15 -28V2q-15 4-30 0z'), '#74878f', { d: 6 }); line(c, P('M0 -34v18M-7 -28H7'), '#2d434d', 3); paint(c, curve([[-15, -30], [-10, -42], [0, -46], [11, -42], [15, -30], [4, -36], [-6, -34]]), '#eff7fa', { d: 1.5, ol: 1.3 }); }, 2.4);
  def('tuft', 36, 30, 18, 26, (c) => { for (const [a, l] of [[-0.6, 16], [-0.3, 22], [0, 18], [0.25, 23], [0.55, 15]]) line(c, P(`M${a * 8} 0Q${a * 12} ${-l * 0.6} ${a * 24} ${-l}`), a % 0.5 ? '#8a7a55' : '#b39d6b', 1.8); c.fillStyle = '#f1f8fb'; c.fill(oval(0, 1, 11, 3.4)); }, 2.4);
  def('brazier', 74, 66, 37, 58, (c) => {
    inkLine(c, P('M-16 0L-9 -24M16 0L9 -24M0 4V-22'), '#46565c', 4);
    paint(c, P('M-27 -40Q-23 -19 0 -18Q23 -19 27 -40z'), '#54666e', { d: 7 }); paint(c, oval(0, -40, 27.5, 8), '#1c2a30', { d: 0, ol: 2 });
    for (const [x, y, r] of [[-10, -41, 0.3], [6, -42, -0.4], [-2, -45, 0.1]]) { c.save(); c.translate(x, y); c.rotate(r); paint(c, rrect(-13, -3.5, 26, 7, 3), '#7a5a42', { d: 2, ol: 1.4 }); c.restore(); }
    line(c, P('M-21 -31Q0 -22 21 -31'), '#e2b650', 2);
  }, 2.6);

  // ---------------------------------------------------------------- things to pick up and throw
  const starPath = (r, r2, n, rot) => { const p = new Path2D(); for (let i = 0; i < n * 2; i++) { const a = (rot || -Math.PI / 2) + (i * Math.PI) / n, q = i % 2 ? r2 : r; p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } p.closePath(); return p; };
  EE.starPath = starPath;
  [['spark0', '#ffd257', '#b9630f'], ['spark1', '#ff7d6b', '#9c1f3a'], ['spark2', '#8cf0d8', '#0f6b72']].forEach(([n, a, b], i) => def(n, 26 + i * 4, 26 + i * 4, 13 + i * 2, 13 + i * 2, (c) => {
    const r = 8.5 + i * 2; paint(c, starPath(r, r * 0.42, 4), a, { d: 2.4, sh: rgba(b, 0.7), hi: 'rgba(255,255,255,.8)', ol: 1.5, ink: b }); dot(c, 0, 0, 2.1, '#fff');
  }, 4));
  const icons = {
    coin(c) { paint(c, oval(0, 0, 10, 10), '#cfdbe0', { d: 3, ol: 1.5 }); line(c, oval(0, 0, 6.8, 6.8), '#83979f', 1.2); c.fillStyle = '#6d828b'; c.fill(starPath(4.6, 2, 5)); },
    cocoa(c) { line(c, P('M8 -2q8 0 6 7t-8 4'), INK, 5.4); line(c, P('M8 -2q8 0 6 7t-8 4'), '#c4242f', 2.8); paint(c, P('M-11 -6H9L7 12Q-1 15 -9 12z'), '#c4242f', { d: 4 }); line(c, P('M-9.500 4l3 -3 3 3 3 -3 3 3 3 -3 2 2'), '#fff', 1.6); paint(c, oval(-1, -6, 10, 3.4), '#5b3520', { d: 0, ol: 1.4 }); c.fillStyle = '#fff'; c.fill(rrect(-6, -9.5, 5.5, 5, 1.5)); c.fill(rrect(1, -9, 5, 4.6, 1.5)); line(c, P('M-5 -14q-2 -3 0 -5M2 -14q2 -3 0 -6'), 'rgba(255,255,255,.85)', 1.8); },
    gift(c) { paint(c, rrect(-14, -8, 28, 21, 2), '#c4242f', { d: 6 }); paint(c, rrect(-16, -13, 32, 8, 2), '#d8343d', { d: 3 }); c.fillStyle = '#f4d374'; c.fillRect(-3, -13, 6, 26); c.fillStyle = 'rgba(13,34,41,.25)'; c.fillRect(1, -13, 2, 26); paint(c, P('M0 -13C-6 -24 -17 -22 -12 -14Q-8 -11 0 -13C6 -24 17 -22 12 -14Q8 -11 0 -13z'), '#f4d374', { d: 2, ol: 1.4 }); },
    horseshoe(c) { const p = P('M-9 11C-16 -4 -9 -13 0 -13C9 -13 16 -4 9 11'); line(c, p, INK, 9.6); line(c, p, '#a9bac1', 6.6); line(c, p, '#dfe9ec', 1.6); for (const [x, y] of [[-10, 3], [-8, -7], [8, -7], [10, 3]]) dot(c, x, y, 1.3, INK); },
    watch(c) { paint(c, rrect(-3, -17, 6, 5, 1), '#e2b650', { d: 1 }); paint(c, oval(0, 1, 13, 13), '#e2b650', { d: 4 }); paint(c, oval(0, 1, 9.6, 9.6), '#f3fafb', { d: 0, ol: 1 }); line(c, P('M0 1V-6M0 1l5 3'), INK, 2); for (let i = 0; i < 12; i += 3) dot(c, Math.cos((i / 12) * TAU) * 7.6, 1 + Math.sin((i / 12) * TAU) * 7.6, 1, INK); },
    bell(c) { line(c, oval(0, -14, 3.4, 3.4), INK, 3); paint(c, P('M-4 -12Q-11 -8 -11 3L-15 9Q0 14 15 9L11 3Q11 -8 4 -12Q0 -14 -4 -12z'), '#e2b650', { d: 6 }); line(c, P('M-12 5Q0 9 12 5'), '#a87327', 2); dot(c, 0, 13, 4, INK); dot(c, 0, 13, 2.8, '#c89232'); },
    match(c) { c.save(); c.rotate(0.7); inkLine(c, P('M0 15V-7'), '#e8c48a', 4); paint(c, oval(0, -9, 4, 5), '#c4242f', { d: 1.5 }); c.restore(); c.fillStyle = '#ff8a2a'; c.fill(P('M8 -20C15 -13 15 -4 7 -3C0 -3 -1 -9 4 -12C4 -9 6 -8 7 -9C9 -12 6 -15 8 -20z')); c.fillStyle = '#fff0a0'; c.fill(P('M8 -12C11 -8 10 -4.500 7 -4.500C4 -4.500 4 -8 6 -9z')); },
    bells(c) { line(c, P('M-15 -9Q0 -18 15 -9'), INK, 6); line(c, P('M-15 -9Q0 -18 15 -9'), '#c4242f', 3.4); for (const [x, y, r] of [[-10, -1, 6.6], [10, -1, 6.6], [0, 5, 8]]) { paint(c, oval(x, y, r, r), '#e2b650', { d: 3 }); line(c, P(`M${x - r * 0.6} ${y + r * 0.2}H${x + r * 0.6}M${x} ${y + r * 0.2}v${r * 0.5}`), INK, 1.6); } },
    holly(c) { for (const s of [-1, 1]) { c.save(); c.scale(s, 1); c.rotate(-0.35); paint(c, P('M0 2Q3 -3 1 -6Q7 -5 8 -10Q12 -6 17 -9Q16 -4 20 -1Q15 1 14 6Q10 3 6 7Q5 3 0 2z'), '#2c7a4c', { d: 3 }); line(c, P('M1 1.500L17 -2'), '#8fd0a0', 1.4); c.restore(); } for (const [x, y] of [[-4, 7], [4, 7], [0, 1]]) { dot(c, x, y, 5, INK); dot(c, x, y, 3.8, '#d4262f'); dot(c, x - 1, y - 1.2, 1.1, '#fff'); } },
    globe(c) { paint(c, oval(0, -3, 13.5, 13.5), '#a9dbe8', { d: 0 }); c.save(); c.clip(oval(0, -3, 13.5, 13.5)); c.fillStyle = '#f4fafc'; c.fillRect(-15, 3, 30, 12); c.fillStyle = '#23605a'; c.fill(P('M-2 -13L6 -1H3L9 6H-13L-7 -1H-10z')); for (const [x, y] of [[-9, -9], [7, -8], [-6, 0], [9, 0], [0, -14]]) dot(c, x, y, 1.3, '#fff'); c.restore(); c.fillStyle = 'rgba(255,255,255,.7)'; c.fill(oval(-7, -9, 2, 4, 0.6)); paint(c, P('M-11 8H11L14 15H-14z'), '#7a5236', { d: 3 }); },
    ginger(c) { paint(c, P('M0 -17a7.500 7.500 0 0 1 5.500 12.500L14 -5a3.600 3.600 0 0 1 0 7.200L7 3L12 12a3.700 3.700 0 0 1 -7 3L0 8L-5 15a3.700 3.700 0 0 1 -7 -3L-7 3L-14 2.200a3.600 3.600 0 0 1 0 -7.200L-5.500 -4.500A7.500 7.500 0 0 1 0 -17z'), '#c07a3c', { d: 4 }); dot(c, -2.8, -11, 1.3, INK); dot(c, 2.8, -11, 1.3, INK); line(c, P('M-3 -7.500q3 2.500 6 0'), '#fff', 1.4); dot(c, 0, -2, 1.5, '#c4242f'); dot(c, 0, 3, 1.5, '#2c7a4c'); line(c, P('M-13 -3.500v4M13 -3.500v4M-10.500 11l4 2M10.500 11l-4 2'), '#fff', 1.6); },
    cane(c) { const p = P('M-6 15L4 -6C8 -15 -5 -20 -9 -11'); line(c, p, INK, 8.4); line(c, p, '#fff', 5.8); c.save(); c.setLineDash([4.4, 4.4]); line(c, p, '#d4262f', 5.8, 'butt'); c.restore(); },
    star(c) { paint(c, starPath(16, 7, 5), '#ffd257', { d: 5, sh: 'rgba(190,96,16,.6)' }); c.fillStyle = '#fff7cf'; c.fill(starPath(7, 3, 5)); },
    ember(c) { paint(c, P('M0 -18C10 -8 15 -1 12 7C10 14 4 16 0 16C-6 16 -13 12 -12 4C-11 -2 -7 -4 -6 -10C-3 -8 -2 -6 -2 -4C1 -8 2 -12 0 -18z'), '#f0702a', { d: 5, sh: 'rgba(170,24,30,.6)' }); c.fillStyle = '#ffd257'; c.fill(P('M1 -4C7 2 8 7 5 11C2 14 -5 13 -6 7C-6 4 -3 3 -2 0C0 1 1 -1 1 -4z')); c.fillStyle = '#fff9d8'; c.fill(oval(0, 9, 2.6, 3.4)); },
    icicle(c) { c.save(); c.rotate(-0.75); paint(c, P('M-15 -4L-10 -7L19 0L-10 7L-15 4z'), '#8fdcec', { d: 4, sh: 'rgba(24,96,130,.5)' }); line(c, P('M-10 -3L8 -.500'), '#fff', 1.6); c.restore(); paint(c, P('M-9 14L-13 5L-7 9L-6 3L-3 10z'), '#c5f0f7', { d: 1, ol: 1.2 }); },
    flint(c) { paint(c, poly([-14, 4], [-9, -9], [3, -13], [8, -3], [1, 9], [-9, 12]), '#5d6f78', { d: 5 }); line(c, P('M-9 -8L-3 1L-8 11M-3 1L7 -3'), 'rgba(255,255,255,.35)', 1.4); c.fillStyle = '#ffd257'; for (const [x, y, r] of [[13, -9, 6], [14, 5, 4], [7, 12, 3.4]]) { c.save(); c.translate(x, y); c.fill(starPath(r, r * 0.35, 4)); c.restore(); } },
    scarfi(c) { paint(c, P('M-13 -8Q0 2 13 -8V0Q0 10 -13 0z'), '#c4242f', { d: 3 }); paint(c, P('M2 2L10 0L13 15L3 17z'), '#c4242f', { d: 3 }); line(c, P('M4 6l7 -1.500M5 11l7 -1.500'), '#fff', 1.8); line(c, P('M-9 -4l2 6M-3 -1l1 6'), '#fff', 1.8); line(c, P('M4 17v3M7.500 16.500v3M11.500 16v3'), '#c4242f', 1.6); },
    wax(c) { paint(c, rrect(-8, -5, 16, 21, 2), '#f0cf7c', { d: 5 }); paint(c, P('M-8 -4Q0 -9 8 -4V2q-2 4-4 0q-2 -3-4 2q-3 5-5 -1q-1 -2-3 0z'), '#fbe7b0', { d: 0, ol: 1.2 }); line(c, P('M0 -7v-4'), INK, 2); c.fillStyle = '#ff9a34'; c.fill(P('M0 -20C5 -14 4 -9 0 -9C-4 -9 -5 -14 0 -20z')); dot(c, 0, -11.5, 1.8, '#fff6c0'); },
    key(c) { line(c, oval(-5.5, -9, 5, 5), INK, 7); line(c, oval(5.5, -9, 5, 5), INK, 7); line(c, oval(-5.5, -9, 5, 5), '#e2b650', 4); line(c, oval(5.5, -9, 5, 5), '#e2b650', 4); inkLine(c, P('M0 -5V15M0 9H7M0 14H7'), '#e2b650', 4); },
    skate(c) { line(c, P('M-14 14H11Q16 13 15 8'), INK, 5); line(c, P('M-14 14H11Q16 13 15 8'), '#cfe3ea', 2.6); line(c, P('M-7 14V9M7 14V9'), INK, 3); paint(c, P('M-11 9V-14H1V-4Q12 -3 13 9z'), '#f4f0e6', { d: 4 }); line(c, P('M-3 -10h6M-2 -5h7M0 0h8'), '#c4242f', 1.8); },
    sixpence(c) { icons.coin(c); c.fillStyle = '#fff'; c.save(); c.translate(9, -9); c.fill(starPath(6, 1.6, 4)); c.restore(); },
    ribbon(c) { paint(c, P('M0 0C-9 -14 -19 -9 -15 0C-13 6 -5 5 0 0C9 -14 19 -9 15 0C13 6 5 5 0 0z'), '#3a8f94', { d: 4 }); paint(c, P('M-1 1L-9 16L-3 14L1 3zM1 1L9 16L3 14L-1 3z'), '#3a8f94', { d: 2 }); paint(c, rrect(-4, -4, 8, 8, 2), '#58b0b2', { d: 2 }); },
    wicks(c) { for (const x of [-6, 6]) { paint(c, rrect(x - 4.5, -3, 9, 18, 1.5), '#f3efe2', { d: 3 }); line(c, P(`M${x} -4v-3`), INK, 1.8); c.fillStyle = '#ff9a34'; c.fill(P(`M${x} -17C${x + 5} -11 ${x + 4} -6 ${x} -6C${x - 4} -6 ${x - 5} -11 ${x} -17z`)); dot(c, x, -8.5, 1.8, '#fff6c0'); } },
    skull(c) { paint(c, P('M-11 -2C-12 -14 12 -14 11 -2C11 3 7 4 7 9H-7C-7 4 -11 3 -11 -2z'), '#ede6d2', { d: 3 }); dot(c, -4.5, -2, 3, INK); dot(c, 4.5, -2, 3, INK); line(c, P('M-3 9V5M0 9V5M3 9V5'), INK, 1.4); },
    flameicon(c) { icons.ember(c); },
  };
  EE.icons = icons;
  for (const n of ['coin', 'cocoa', 'gift', 'horseshoe', 'watch', 'bell']) def(n, 42, 46, 21, 24, icons[n], 3.4);

  def('p_match', 44, 18, 30, 9, (c) => { inkLine(c, P('M-22 0H4'), '#e8c48a', 3); c.fillStyle = '#ff7d22'; c.fill(P('M-10 0C-4 -8 6 -7 11 0C6 7 -4 8 -10 0z')); c.fillStyle = '#ffe27a'; c.fill(P('M-4 0C0 -5 6 -4 9 0C6 4 0 5 -4 0z')); c.fillStyle = '#fff'; c.fill(oval(5, 0, 3, 2)); }, 3);
  def('p_leaf', 40, 28, 18, 14, (c) => { paint(c, P('M-14 1Q-9 -2 -9 -8Q-3 -5 1 -10Q5 -5 12 -7Q11 -2 18 0Q11 3 12 8Q5 5 1 10Q-3 6 -9 8Q-9 3 -14 1z'), '#2f8a53', { d: 4 }); line(c, P('M-14 0H15'), '#a3dcb0', 1.5); dot(c, -14, 0, 4.4, INK); dot(c, -14, 0, 3.2, '#d4262f'); }, 3);
  def('p_globe', 40, 44, 20, 24, (c) => icons.globe(c), 3);
  def('p_cane', 44, 50, 22, 25, (c) => icons.cane(c), 3);
  def('p_star', 44, 44, 22, 22, (c) => icons.star(c), 3);
  def('p_icicle', 70, 22, 44, 11, (c) => { paint(c, P('M-40 -5L-34 -8L24 0L-34 8L-40 5z'), '#9be4f2', { d: 5, sh: 'rgba(24,96,130,.5)', hi: 'rgba(255,255,255,.9)' }); line(c, P('M-32 -3L6 -.500'), '#fff', 1.8); }, 3);
  def('spire', 60, 110, 30, 100, (c) => { paint(c, poly([-22, 4], [-26, -26], [-14, -40], [-6, 4]), '#74cbe0', { d: 4, sh: 'rgba(24,96,130,.5)' }); paint(c, poly([6, 4], [16, -48], [26, -22], [22, 4]), '#74cbe0', { d: 4, sh: 'rgba(24,96,130,.5)' }); paint(c, poly([-14, 6], [-10, -52], [2, -94], [13, -46], [13, 6]), '#a6e8f4', { d: 9, sh: 'rgba(24,96,130,.5)', hi: 'rgba(255,255,255,.9)', e: 2 }); line(c, P('M-3 -4L1 -66'), '#fff', 2); }, 2.4);
  for (let i = 0; i < 4; i++) def(`ging${i}`, 44, 52, 22, 46, (c) => {
    const a = Math.sin((i / 4) * TAU);
    [-1, 1].forEach((s, k) => paint(c, oval(s * 5, -4 - Math.max(0, k ? a : -a) * 5, 4.6, 5), '#b06a30', { d: 2 }));
    [-1, 1].forEach((s) => { paint(c, oval(s * 13, -19 + s * a * 4, 5, 4), '#c07a3c', { d: 2 }); line(c, P(`M${s * 14} ${-21.500 + s * a * 4}v5`), '#fff', 1.6); });
    paint(c, curve([[-10, -24], [10, -24], [10, -8], [0, -4], [-10, -8]]), '#c07a3c', { d: 4 });
    dot(c, 0, -19, 1.8, '#c4242f'); dot(c, 0, -13, 1.8, '#2c7a4c');
    paint(c, oval(0, -33, 10.5, 10), '#c98545', { d: 4 }); dot(c, -2.6, -34, 1.7, INK); dot(c, 4.6, -34, 1.7, INK); line(c, P('M-2.500 -29q3.500 3.500 7 0'), '#fff', 1.8); line(c, P('M-7 -40q3 -3 6 0t6 0'), '#fff', 1.6);
  }, 3);
  def('p_nut', 24, 24, 12, 12, (c) => { paint(c, oval(0, 0, 8, 7.2), '#9b6636', { d: 3 }); line(c, P('M-7 0Q0 -4 7 0'), '#5c3a1c', 1.6); }, 3.4);
  def('p_ribbon', 40, 22, 20, 11, (c) => { paint(c, P('M-17 -3Q-9 -11 0 -3Q9 5 17 -3V4Q9 12 0 4Q-9 -4 -17 4z'), '#d4262f', { d: 3 }); }, 3);
  def('p_coal', 26, 26, 13, 13, (c) => { paint(c, poly([-9, 2], [-6, -8], [4, -9], [10, -1], [6, 8], [-4, 9]), '#2a2a30', { d: 4 }); line(c, P('M-5 -3l5 3 5 -4M0 0l-1 6'), '#ff7a2a', 1.8); }, 3.4);
  def('p_claw', 60, 60, 30, 30, (c) => { for (const o of [-14, 0, 14]) { c.fillStyle = 'rgba(255,255,255,.92)'; c.fill(P(`M${o - 12} -24Q${o + 8} -4 ${o + 8} 24Q${o - 6} 0 ${o - 12} -24z`)); } }, 2.4);

  // ---------------------------------------------------------------- effects
  const glow = (name, size, stops) => def(name, size, size, size / 2, size / 2, (c) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, size / 2); stops.forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`)); c.fillStyle = g; c.fillRect(-size / 2, -size / 2, size, size); }, 1);
  glow('light', 256, [[0, 1], [0.12, 0.86], [0.3, 0.52], [0.55, 0.2], [0.8, 0.045], [1, 0]]);
  glow('glow', 128, [[0, 1], [0.2, 0.55], [0.5, 0.14], [1, 0]]);
  glow('dot', 32, [[0, 1], [0.5, 1], [0.75, 0.6], [1, 0]]);
  glow('soft', 64, [[0, 0.9], [0.4, 0.55], [1, 0]]);
  def('blob', 64, 32, 32, 16, (c) => { c.scale(1, 0.5); const g = c.createRadialGradient(0, 0, 0, 0, 0, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); }, 2);
  def('px', 8, 8, 4, 4, (c) => { c.fillStyle = '#fff'; c.fillRect(-4, -4, 8, 8); }, 2);
  def('streak', 64, 10, 32, 5, (c) => { const g = c.createLinearGradient(-32, 0, 32, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.75, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = g; c.fill(P('M-32 0Q20 -5 30 0Q20 5 -32 0z')); }, 2);
  def('flame', 44, 60, 22, 48, (c) => { c.fillStyle = '#fff'; const g = c.createRadialGradient(0, -10, 2, 0, -14, 34); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fill(P('M0 -44C6 -30 18 -20 15 -4C13 8 -13 8 -15 -4C-17 -18 -4 -24 0 -44z')); }, 2);
  def('puff', 64, 64, 32, 32, (c) => { for (const [x, y, r] of [[-8, 4, 17], [9, 6, 15], [0, -8, 17], [-3, 2, 20]]) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.7, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); } }, 2);
  def('ring', 256, 256, 128, 128, (c) => { const g = c.createRadialGradient(0, 0, 92, 0, 0, 127); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,.55)'); g.addColorStop(0.93, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-128, -128, 256, 256); }, 1.4);
  def('dash', 256, 256, 128, 128, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 6; c.setLineDash([24, 16.2]); c.beginPath(); c.arc(0, 0, 122, 0, TAU); c.stroke(); }, 1.4);
  def('disc', 256, 256, 128, 128, (c) => { c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(0, 0, 120, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, 122, 0, TAU); c.stroke(); }, 1.4);
  def('beam', 32, 128, 16, 128, (c) => { const g = c.createLinearGradient(-16, 0, 16, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-16, -128, 32, 128); c.globalCompositeOperation = 'destination-in'; const v = c.createLinearGradient(0, -128, 0, 0); v.addColorStop(0, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = v; c.fillRect(-16, -128, 32, 128); }, 2);
  const flake = (n) => (c) => { for (let i = 0; i < 6; i++) { c.save(); c.rotate((i / 6) * TAU); line(c, P('M0 0V-13'), '#fff', 1.8); if (n) line(c, P('M0 -8l4 -4M0 -8l-4 -4M0 -4.500l3 -3M0 -4.500l-3 -3'), '#fff', 1.4); else { line(c, P('M0 -7l3.500 -3.500M0 -7l-3.500 -3.500'), '#fff', 1.6); dot(c, 0, -13, 1.6, '#fff'); } c.restore(); } };
  def('flake0', 32, 32, 16, 16, flake(0), 3); def('flake1', 32, 32, 16, 16, flake(1), 3);
  def('shard', 18, 24, 9, 12, (c) => { c.fillStyle = '#fff'; c.fill(poly([-5, 8], [-3, -7], [2, -11], [6, 3], [1, 10])); c.fillStyle = 'rgba(60,130,160,.45)'; c.fill(poly([0, 9], [2, -11], [6, 3], [1, 10])); }, 3);
  def('foot', 16, 22, 8, 11, (c) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 9); g.addColorStop(0, '#fff'); g.addColorStop(0.7, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.scale(0.8, 1.1); c.fillRect(-9, -9, 18, 18); }, 2);
  def('scorch', 64, 64, 32, 32, (c) => { const R = EE.rng(4); for (let i = 0; i < 40; i++) { const a = R() * TAU, r = R() * 20; const g = c.createRadialGradient(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(a) * r, 11); g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); } }, 2);
  def('straw', 20, 6, 10, 3, (c) => { line(c, P('M-8 0Q0 -2 8 0'), '#fff', 2.2); }, 3);
  def('feather', 26, 12, 13, 6, (c) => { c.fillStyle = '#fff'; c.fill(P('M-11 0Q0 -6 11 -1Q0 5 -11 0z')); line(c, P('M-11 0H9'), 'rgba(20,40,50,.6)', 1); }, 3);
  def('eye', 14, 14, 7, 7, (c) => { dot(c, 0, 0, 4, '#fff'); }, 3);
  def('arrow', 34, 34, 17, 17, (c) => paint(c, P('M13 0L-9 -11L-4 0L-9 11z'), '#ffffff', { d: 0, ol: 2.6 }), 3);
  for (const [i, ch] of [...'0123456789!+'].entries()) def('n' + ch, 15, 22, 7.5, 11, (c) => { c.font = '800 20px "Alegreya Sans", "Trebuchet MS", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 4.6; c.strokeStyle = INK; c.strokeText(ch, 0, 1); c.fillStyle = '#fff'; c.fillText(ch, 0, 1); }, 3);

  // ---------------------------------------------------------------- atlas
  EE.defs = defs;
  EE.bakeAtlas = (maxSize) => {
    const W = Math.min(4096, maxSize), pad = 4, list = Object.entries(defs).map(([name, d]) => ({ name, d, pw: Math.ceil(d.w * d.s), ph: Math.ceil(d.h * d.s) }));
    list.sort((a, b) => b.ph - a.ph);
    let x = pad, y = pad, row = 0;
    for (const e of list) {
      if (x + e.pw + pad > W) { x = pad; y += row + pad; row = 0; }
      e.x = x; e.y = y; x += e.pw + pad; row = Math.max(row, e.ph);
    }
    const H = y + row + pad, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), out = {};
    for (const e of list) {
      const { d } = e;
      c.save();
      c.beginPath(); c.rect(e.x, e.y, e.pw, e.ph); c.clip();
      c.translate(e.x, e.y); c.scale(d.s, d.s); c.translate(d.ax, d.ay);
      d.draw(c);
      c.restore();
      out[e.name] = { w: d.w, h: d.h, ax: d.ax, ay: d.ay, u0: e.x / W, v0: e.y / H, u1: (e.x + e.pw) / W, v1: (e.y + e.ph) / H };
    }
    EE.spr = out;
    return cv;
  };

  // Draws a sprite or icon centred into a fresh canvas for the menus.
  EE.iconCanvas = (id, px, view) => {
    const cv = document.createElement('canvas'), dpr = 2;
    cv.width = cv.height = px * dpr;
    const c = cv.getContext('2d');
    if (icons[id]) { const s = (px * dpr) / 42; c.translate(cv.width / 2, cv.height / 2 + s); c.scale(s, s); icons[id](c); }
    else { const d = defs[id], s = ((px * dpr) / Math.max(d.w, d.h)) * (view || 1); c.translate(cv.width / 2 + (d.ax - d.w / 2) * s, cv.height / 2 + (d.ay - d.h / 2) * s); c.scale(s, s); d.draw(c); }
    cv.style.width = cv.style.height = px + 'px';
    cv.setAttribute('aria-hidden', 'true');
    return cv;
  };
})(globalThis.EE = globalThis.EE || {});
