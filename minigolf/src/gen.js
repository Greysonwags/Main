/* Builds new holes for the Gauntlet and the daily round. A hole is a walk of
 * straight legs with a feature on each; before it is handed out, the solver
 * has to finish it within par + 1. The same seed always gives the same hole. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const { rect: R, circle: C, lane: L, ellipse: E } = MG.Geom;
  const P = MG.Parts;

  const NAMES = {
    meadow: [['Crooked', 'Sleepy', 'Mossy', 'Blustery', 'Upside-down', 'Barefoot', 'Wandering', 'Buttered'], ['Lane', 'Acre', 'Hedgerow', 'Paddock', 'Orchard', 'Turnpike', 'Picnic', 'Haystack']],
    cove: [['Salty', 'Barnacled', 'Smouldering', 'Shipwrecked', 'Tidal', 'Sunburnt', 'Rusty', 'Restless'], ['Jetty', 'Lagoon', 'Shoal', 'Cutlass', 'Hammock', 'Lookout', 'Reef', 'Bilge']],
    orbit: [['Weightless', 'Magnetic', 'Static', 'Retrograde', 'Sleepless', 'Chrome', 'Distant', 'Feedback'], ['Airlock', 'Antenna', 'Corridor', 'Eclipse', 'Arcade', 'Signal', 'Satellite', 'Turnstile']],
  };
  const W = 3;
  const dirOf = (h) => { const d = MG.heading(h); return [Math.round(d[0]), Math.round(d[1])]; };

  /** One attempt. Returns a hole design or null if the walk ran into itself. */
  function draft(seed, level, theme) {
    const r = MG.rng(seed), hard = MG.clamp(level / 12, 0, 1);
    const legs = Math.min(5, 1 + r.int(level < 2 ? 0 : 1, 1 + Math.round(1 + hard * 2)));
    const pts = [[0, 0]], heads = [];
    let head = 0;
    for (let i = 0; i < legs; i++) {
      if (i) head += r.chance(0.5) ? 90 : -90;
      if (Math.abs(head) > 180) return null;
      const d = dirOf(head), len = r.range(legs === 1 ? 10 : 6, legs === 1 ? 15 : 9.5), a = pts[pts.length - 1];
      pts.push([a[0] + d[0] * len, a[1] + d[1] * len]); heads.push(head);
    }
    // Legs that are not neighbours must keep clear of each other.
    const boxes = pts.slice(1).map((b, i) => [Math.min(pts[i][0], b[0]) - 2.2, Math.min(pts[i][1], b[1]) - 2.2, Math.max(pts[i][0], b[0]) + 2.2, Math.max(pts[i][1], b[1]) + 2.2]);
    const end = pts[legs], gr = r.range(2.3, 3.1);
    boxes.push([end[0] - gr - 0.4, end[1] - gr - 0.4, end[0] + gr + 0.4, end[1] + gr + 0.4]);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 2; j < boxes.length; j++) {
      if (i === legs - 1 && j === legs) continue;
      const a = boxes[i], b = boxes[j];
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) return null;
    }

    const orbit = theme === 'orbit', abyss = orbit ? 'space' : theme === 'meadow' ? 'grass' : r.pick(['sand', 'sea', 'lava', 'sand']);
    const raised = abyss === 'sea' || abyss === 'lava' || orbit;
    const floor = { add: [L([[pts[0][0], pts[0][1] + 1.5], ...pts.slice(1)], W, { join: 'square' }), C(end[0], end[1], gr)], cut: [], feats: [], gaps: [], wall: orbit ? 0.4 : 0.34 };
    if (raised) { floor.thin = 0.5; floor.mat = abyss === 'lava' ? 'stone' : undefined; }
    const parts = [], coins = [];
    let threat = 0;

    for (let i = 0; i < legs; i++) {
      const a = pts[i], b = pts[i + 1], d = dirOf(heads[i]), s = [-d[1], d[0]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const at = (f, side) => [a[0] + d[0] * f + s[0] * side, a[1] + d[1] * f + s[1] * side];
      // Chamfer the outside of the bend so a firm putt can bank around it.
      if (i < legs - 1 && r.chance(0.75)) {
        const n = dirOf(heads[i + 1]), k = r.range(1.5, 2.2), c = [b[0] + (d[0] - n[0]) * (W / 2), b[1] + (d[1] - n[1]) * (W / 2)];
        const out = 0.1, o = [c[0] + (d[0] - n[0]) * out, c[1] + (d[1] - n[1]) * out];
        floor.cut.push(MG.Geom.poly([o, [o[0] - d[0] * (k + 2 * out), o[1] - d[1] * (k + 2 * out)], [o[0] + n[0] * (k + 2 * out), o[1] + n[1] * (k + 2 * out)]]));
      }
      const from = i ? 2.4 : 2.6, to = len - (i === legs - 1 ? gr + 0.3 : 2.1), room = to - from;
      if (room < 0.8) continue;
      const mid = from + room * r.range(0.35, 0.65), m = at(mid, 0);
      const wide = room > 2.6;
      const later = pts.slice(i + 1), sooner = pts.slice(0, i + 1);
      const canClimb = room > 3 && later.every((p) => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] > len - 0.1) && sooner.every((p) => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] < 0.1);
      const menu = [
        [3, () => floor.feats.push({ k: 'hill', c: at(mid, r.range(-0.5, 0.5)), r: r.range(1.1, 1.6), h: r.range(0.25, 0.45) })],
        [3, () => { const h = r.range(0.25, 0.4 + hard * 0.35); floor.feats.push({ k: 'ridge', a: at(mid, -2), b: at(mid, 2), w: 0.9 + h, h }); threat += 0.3; }],
        [2, () => { const q = r.chance(0.5) ? 1 : -1; parts.push(P.sand(E(...at(mid, q * 0.75), 0.75, 0.95))); if (wide) parts.push(P.sand(E(...at(mid + 1.6, -q * 0.8), 0.7, 0.75))); }],
        [2, () => { const q = r.chance(0.5) ? 1 : -1, z = orbit ? [{ zones: [{ k: 'water', skin: 'void', s: C(...at(mid, q * 0.95), 0.6) }] }] : [abyss === 'lava' ? P.lava(C(...at(mid, q * 0.95), 0.7)) : P.water(C(...at(mid, q * 0.95), 0.7))]; parts.push(...z); threat += 0.5; }],
        [2 + hard * 3, () => { parts.push(P.spinner(m[0], m[1], { len: 1.12, speed: r.range(1.2, 1.8 + hard) * (r.chance(0.5) ? 1 : -1), arms: r.chance(0.25 + hard * 0.3) ? 3 : 2, skin: orbit ? 'neon' : 'log' })); threat += 0.8; }],
        [2 + hard * 3, () => {
          const p0 = at(mid, -0.95), t = [s[0] * 1.9, s[1] * 1.9], across = d[0] === 0;
          parts.push(P.slider(p0[0], p0[1], across ? 1 : 0.65, across ? 0.65 : 1, t, r.range(2.2, 3.4 - hard), { skin: orbit ? 'ufo' : theme === 'cove' ? r.pick(['crab', 'boulder']) : 'crate', h: 0.5, phase: r.next() })); threat += 0.8;
        }],
        [2, () => { parts.push(P.bumper(...at(mid, -0.75), { r: 0.33, kick: 5 }), P.bumper(...at(mid + (wide ? 1.1 : 0), 0.75), { r: 0.33, kick: 5 })); threat += 0.4; }],
        [1 + hard * 2, () => { parts.push(P.piston(m[0], m[1], W - 0.3, 0.35, r.range(2.6, 3.6), { rot: heads[i], skin: orbit ? 'laser' : 'geyser', dwell: 0.55, phase: r.next() })); threat += 0.7; }],
        [wide && theme !== 'cove' ? 2 : 0, () => { parts.push(P.windmill(m[0], m[1], heads[i], { speed: r.range(0.9, 1.3 + hard * 0.5), skin: orbit ? 'satellite' : 'windmill', phase: r.next() * 6 })); threat += 0.9; }],
        [orbit ? 2 : 0, () => { parts.push(P.belt(m[0], m[1], Math.min(2.4, room), W - 0.25, heads[i] + (r.chance(0.5) ? 90 : -90), r.range(2, 3.4))); threat += 0.4; }],
        [orbit ? 2 : 0, () => { parts.push(P.well(m[0], m[1], 1.9, r.range(10, 18), { skin: 'planet' }), P.post(m[0], m[1], 0.42, { skin: r.pick(['planetA', 'planetB']), h: 0.8 })); threat += 0.6; }],
        [canClimb ? 3 : 0, () => { floor.feats.push({ k: 'ramp', a: at(from - 0.5, 0), b: at(to, 0), h: r.range(0.45, 0.9) * (r.chance(0.55) ? 1 : -1) * Math.min(1, room / 4) }); threat += 0.3; }],
        [raised && wide ? 1 + hard * 2 : 0, () => { const g = at(mid, 0), across = d[0] === 0, span = Math.min(room * 0.6, 2.4); floor.gaps.push(R(g[0], g[1], across ? 5 : span, across ? span : 5)); threat += 0.5; }],
      ].filter((q) => q[0] > 0);
      if (i === 0 && level < 1 && legs > 1) { /* an easy first leg */ } else {
        let pick = r.next() * menu.reduce((t, q) => t + q[0], 0);
        for (const [w, fn] of menu) { pick -= w; if (pick <= 0) { fn(); break; } }
      }
      coins.push(at(MG.lerp(from, to, r.next()), r.range(-0.95, 0.95)));
    }

    // The green
    const ha = heads[legs - 1], off = r.range(-0.9, 0.9), cd = dirOf(ha), cup = [end[0] - cd[1] * off + cd[0] * r.range(0, gr - 1.4), end[1] + cd[0] * off + cd[1] * r.range(0, gr - 1.4)];
    floor.feats.push({ k: 'bowl', c: cup, r: 1.1, h: 0.05 });
    if (r.chance(0.35 + hard * 0.4)) parts.push(P.post(end[0] + cd[1] * Math.sign(off || 1) * 1.2, end[1] - cd[0] * Math.sign(off || 1) * 1.2, 0.27, { skin: orbit ? 'asteroid' : theme === 'cove' ? 'rock' : 'stump' }));
    while (coins.length < 3) coins.push([end[0] + r.range(-1.2, 1.2), end[1] + r.range(-1.2, 1.2)]);

    const names = NAMES[theme];
    return MG.hole({
      id: 'g' + seed, name: r.pick(names[0]) + ' ' + r.pick(names[1]), theme, abyss,
      killY: abyss === 'space' ? -6 : abyss === 'sea' ? -1.1 : abyss === 'lava' ? -1.2 : -0.45 - (floor.feats.some((f) => f.k === 'ramp' && f.h < 0) ? 1 : 0),
      g: orbit ? 15 : 20, par: MG.clamp(Math.round(1.5 + (legs - 1) * 0.6 + threat * 0.45), 2, 5),
      tee: [0, 0.2], cup, floors: [floor], parts, coins: coins.slice(0, 3), route: [[0, 0.2], ...pts.slice(1, -1), end, cup],
    });
  }

  /** Generator: yields while working, returns a hole that is known to be beatable. */
  function* make(seed, level, theme) {
    for (let k = 0; k < 400; k++) {
      const d = draft((seed + k * 7919) >>> 0, level, theme);
      yield;
      if (!d) continue;
      let w;
      try { w = new MG.World(d); } catch (e) { continue; } // a shape the clipper rejects
      yield;
      if (w.cup.floor < 0 || G_EDGE(w) < 0.75) continue;
      const g = MG.Solver.solve(w, { maxStrokes: d.par + 1, tries: 60, width: 4, seed: seed & 1023 });
      let q = g.next(), n = 0;
      while (!q.done && n++ < 1100) { yield; q = g.next(); }
      if (!q.done) continue;
      if (q.value) { d.solved = q.value.strokes; return d; }
    }
    return MG.HOLES[seed % 3]; // practically unreachable; keeps a run going regardless
  }
  const G_EDGE = (w) => MG.Geom.edgeDistance(w.floors[w.cup.floor].poly, w.cup.x, w.cup.z);

  MG.Gen = { draft, make };
})(typeof window !== 'undefined' ? window : globalThis);
