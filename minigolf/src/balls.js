/* Ball designs and trails, and what it takes to unlock them. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;

  const TINTS = ['#ffffff', '#ffd23f', '#ff5a4a', '#4aa8ff', '#5fd06a', '#ff8ad0', '#b58cff', '#ff9a3c'];

  const face = (g, x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  /** Painters work on a 512 x 256 map that wraps around the ball. */
  const PAINT = {
    beach(g, w, h) { ['#ffffff', '#ff4d4d', '#ffffff', '#ffd23f', '#ffffff', '#3a9bff'].forEach((c, i) => { g.fillStyle = c; g.fillRect((i * w) / 6, 0, w / 6 + 1, h); }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, 20); g.fillRect(0, h - 20, w, 20); },
    eight(g, w, h) { g.fillStyle = '#16161c'; g.fillRect(0, 0, w, h); for (const x of [w * 0.25, w * 0.75]) { face(g, x, h / 2, 46, '#fff'); g.fillStyle = '#16161c'; g.font = '900 68px Figtree, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('8', x, h / 2 + 4); } },
    melon(g, w, h) { g.fillStyle = '#2f9a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#145c2c'; for (let i = 0; i < 9; i++) { g.beginPath(); for (let y = 0; y <= h; y += 8) g.lineTo((i * w) / 9 + Math.sin(y * 0.09 + i) * 7, y); for (let y = h; y >= 0; y -= 8) g.lineTo((i * w) / 9 + 24 + Math.sin(y * 0.13 + i * 2) * 8, y); g.fill(); } },
    basket(g, w, h) { g.fillStyle = '#e8772e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a1a14'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); for (const x of [0, w / 2, w]) { g.moveTo(x, 0); g.lineTo(x, h); } g.stroke(); for (const s of [w * 0.25, w * 0.75]) { g.beginPath(); g.ellipse(s, h / 2, 58, 96, 0, 0, 7); g.stroke(); } },
    soccer(g, w, h) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1c1c24'; for (let j = 0; j < 4; j++) { const n = [3, 6, 6, 3][j], y = h * (0.14 + j * 0.24); for (let i = 0; i < n; i++) { const x = ((i + (j % 2) * 0.5) / n) * w, sx = 1 / Math.max(0.35, Math.sin((y / h) * Math.PI)); g.beginPath(); for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 - 1.57; g.lineTo(x + Math.cos(a) * 21 * sx, y + Math.sin(a) * 21); } g.fill(); } } },
    eye(g, w, h) { g.fillStyle = '#fffaf4'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(220,60,60,.5)'; g.lineWidth = 2; const r = MG.rng(5); for (let i = 0; i < 26; i++) { let x = r.next() * w, y = r.chance(0.5) ? 0 : h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += r.range(-14, 14); y += (y > h / 2 ? -1 : 1) * r.range(8, 17); g.lineTo(x, y); } g.stroke(); } face(g, w / 2, h / 2, 50, '#2a7fc4'); face(g, w / 2, h / 2, 42, '#58b8f0'); face(g, w / 2, h / 2, 23, '#0c0c12'); face(g, w / 2 + 13, h / 2 - 13, 9, '#fff'); },
    smile(g, w, h) { g.fillStyle = '#ffd23f'; g.fillRect(0, 0, w, h); face(g, w / 2 - 30, h / 2 - 20, 11, '#2a1a14'); face(g, w / 2 + 30, h / 2 - 20, 11, '#2a1a14'); g.strokeStyle = '#2a1a14'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.arc(w / 2, h / 2 + 2, 38, 0.35, 2.8); g.stroke(); },
    marble(g, w, h) { g.fillStyle = '#eef0f6'; g.fillRect(0, 0, w, h); const r = MG.rng(8); for (let i = 0; i < 24; i++) { g.strokeStyle = r.chance(0.25) ? 'rgba(212,160,60,.75)' : 'rgba(70,80,110,.4)'; g.lineWidth = r.range(1, 5); g.beginPath(); const y = r.next() * h, a = r.range(10, 40), f = r.int(1, 3); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin((x / w) * 6.283 * f + i) * a + Math.sin((x / w) * 6.283 * 5 + i) * 5); g.stroke(); } },
    earth(g, w, h) { g.fillStyle = '#2a78d0'; g.fillRect(0, 0, w, h); g.fillStyle = '#5bb85a'; const r = MG.rng(19); for (let i = 0; i < 7; i++) { const x = r.next() * w, y = r.range(50, h - 50); for (let k = 0; k < 9; k++) for (const o of [0, w, -w]) face(g, x + r.range(-34, 34) + o, y + r.range(-24, 24), r.range(9, 24), '#5bb85a'); } g.fillStyle = '#f4faff'; g.fillRect(0, 0, w, 24); g.fillRect(0, h - 20, w, 20); g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse(r.next() * w, r.range(35, h - 35), r.range(20, 54), r.range(4, 9), 0, 0, 7); g.fill(); } },
    disco(g, w, h) { const r = MG.rng(3); for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { const v = r.range(0.55, 1); g.fillStyle = `rgb(${205 * v + 40},${210 * v + 40},${225 * v + 30})`; g.fillRect((x * w) / 32 + 1, (y * h) / 16 + 1, w / 32 - 2, h / 16 - 2); } },
    lava(g, w, h) { g.fillStyle = '#1d1216'; g.fillRect(0, 0, w, h); const r = MG.rng(2); for (let i = 0; i < 40; i++) { g.strokeStyle = r.pick(['#ff5a1f', '#ffb03f', '#ff3a12']); g.lineWidth = r.range(2, 7); g.beginPath(); let x = r.next() * w, y = r.next() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += r.range(-34, 34); y += r.range(-22, 22); g.lineTo(x, y); } g.stroke(); } },
  };

  const SKINS = [
    { id: 'classic', name: 'Clubhouse', cost: 0 },
    { id: 'beach', name: 'Beach ball', cost: 12 },
    { id: 'smile', name: 'Cheery', cost: 15 },
    { id: 'melon', name: 'Watermelon', cost: 18 },
    { id: 'basket', name: 'Hoops', cost: 20 },
    { id: 'soccer', name: 'Striker', cost: 20 },
    { id: 'eight', name: 'Eight ball', cost: 25 },
    { id: 'eye', name: 'Lookout', cost: 30 },
    { id: 'marble', name: 'Marble', cost: 35 },
    { id: 'earth', name: 'Small world', cost: 40, unlock: { stat: 'worlds', n: 1, text: 'Finish any six-hole course' } },
    { id: 'disco', name: 'Mirror ball', cost: 45, unlock: { stat: 'aces', n: 3, text: 'Make three holes-in-one' } },
    { id: 'lava', name: 'Molten core', cost: 50, unlock: { stat: 'deep', n: 8, text: 'Reach hole 8 in the Gauntlet' } },
    { id: 'gold', name: 'Solid gold', cost: 90, unlock: { stat: 'stars', n: 40, text: 'Collect 40 stars' } },
  ];
  const TRAILS = [
    { id: 'chalk', name: 'Chalk', cost: 0, colors: ['#ffffff'] },
    { id: 'mint', name: 'Mint', cost: 10, colors: ['#7dffcf', '#2fae8a'] },
    { id: 'ember', name: 'Ember', cost: 20, colors: ['#ffe14d', '#ff5a1f', '#a3122a'], sparks: '#ff8a2f' },
    { id: 'comet', name: 'Comet', cost: 25, colors: ['#ffffff', '#4fc7ff', '#3a3aff'], sparks: '#bfe8ff' },
    { id: 'candy', name: 'Candy', cost: 25, colors: ['#ff8ad0', '#ffffff', '#ff8ad0', '#ffffff'] },
    { id: 'rainbow', name: 'Rainbow', cost: 40, colors: ['#ff4d4d', '#ffb03f', '#ffe14d', '#5fd06a', '#4aa8ff', '#b58cff'], unlock: { stat: 'coins', n: 30, text: 'Pick up 30 coins on the tour' } },
  ];

  const cache = new Map();
  function material(skin, tint, env) {
    const key = skin + tint + env;
    if (cache.has(key)) return cache.get(key);
    let m;
    const base = { roughness: 0.28, metalness: 0, envMapIntensity: 0.9, clearcoat: 0.6, clearcoatRoughness: 0.2 };
    if (skin === 'classic' || !PAINT[skin]) {
      m = new T.MeshPhysicalMaterial(Object.assign(base, { color: skin === 'gold' ? '#ffbf2f' : tint, bumpMap: MG.Gfx.TEX.dimples(), bumpScale: 2.2 }));
      if (skin === 'gold') Object.assign(m, { metalness: 1, roughness: 0.2, envMapIntensity: 1.6 });
    } else {
      const map = new T.CanvasTexture(MG.Gfx.canvas(512, 256, PAINT[skin]));
      map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; map.wrapS = T.RepeatWrapping;
      m = new T.MeshPhysicalMaterial(Object.assign(base, { map }));
      if (skin === 'disco') Object.assign(m, { metalness: 1, roughness: 0.12, envMapIntensity: 1.8 });
      if (skin === 'lava') { m.emissiveMap = map; m.emissive = new T.Color('#ffffff'); m.emissiveIntensity = 1.4; }
    }
    cache.set(key, m);
    return m;
  }
  /** Flat preview of a skin for the locker, as a data URL. */
  function swatch(skin, tint) {
    const c = MG.Gfx.canvas(96, 96, (g) => {
      g.save(); g.beginPath(); g.arc(48, 48, 44, 0, 7); g.clip();
      if (PAINT[skin]) {
        const src = MG.Gfx.canvas(512, 256, PAINT[skin]);
        const from = skin === 'eight' ? 16 : skin === 'eye' || skin === 'smile' ? 144 : 130;
        g.drawImage(src, from, 16, 224, 224, 4, 4, 88, 88);
      } else {
        g.fillStyle = skin === 'gold' ? '#ffbf2f' : tint; g.fillRect(0, 0, 96, 96);
        g.fillStyle = 'rgba(0,0,0,.12)';
        for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { g.beginPath(); g.arc(4 + x * 11 + (y % 2) * 5.5, 4 + y * 11, 3.1, 0, 7); g.fill(); }
      }
      const sh = g.createRadialGradient(36, 30, 6, 48, 48, 48);
      sh.addColorStop(0, 'rgba(255,255,255,.65)'); sh.addColorStop(0.35, 'rgba(255,255,255,.05)'); sh.addColorStop(1, 'rgba(10,10,40,.42)');
      g.fillStyle = sh; g.fillRect(0, 0, 96, 96); g.restore();
    });
    return c.toDataURL();
  }

  MG.Balls = { SKINS, TRAILS, TINTS, material, swatch };
})(typeof window !== 'undefined' ? window : globalThis);
