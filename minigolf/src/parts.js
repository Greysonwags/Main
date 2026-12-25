/* Building blocks for holes: obstacles bundled with their physics and the
 * details the renderer needs to dress them. Each returns { bodies, zones,
 * decor, ... } and MG.hole() merges those into one hole design. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const { heading } = MG;
  const P = {};

  const box = (x, y, z, w, h, d) => ({ k: 'box', x, y, z, hx: w / 2, hy: h / 2, hz: d / 2 });
  const place = (x, z, rot, side, fwd) => {
    const f = heading(rot), s = heading(rot + 90);
    return [x + s[0] * side + f[0] * fwd, z + s[1] * side + f[1] * fwd];
  };

  /** Windmill straddling a lane. The ball drives through the arch along rot. */
  P.windmill = (x, z, rot, o) => {
    o = Object.assign({ w: 3, gap: 1.1, depth: 1.5, h: 2.7, speed: 1.15, len: 2.05, skin: 'windmill' }, o);
    const sw = (o.w - o.gap) / 2, off = o.gap / 2 + sw / 2, hub = o.len + 0.12;
    const [rx, rz] = place(x, z, rot, 0, -o.depth / 2 - 0.3);
    const L = o.len, bw = 0.5;
    return {
      bodies: [
        { kind: 'house', x, z, rot, y: o.y, e: 0.55, hide: true, prims: [
          box(-off, o.h / 2, 0, sw, o.h, o.depth), box(off, o.h / 2, 0, sw, o.h, o.depth), box(0, 1.5, 0, o.gap, 1.4, o.depth)] },
        { kind: 'rotor', skin: o.skin, x: rx, z: rz, rot, axis: 'z', y: (o.y || 0) + hub, e: 0.4, len: L, bw, spin: { speed: o.speed, phase: o.phase || 0 }, prims: [
          box(0, L / 2, 0, bw, L, 0.12), box(0, -L / 2, 0, bw, L, 0.12), box(L / 2, 0, 0, L, bw, 0.12), box(-L / 2, 0, 0, L, bw, 0.12)] },
      ],
      decor: [Object.assign({ k: o.skin, x, z, rot, hub }, o)],
    };
  };

  /** Bar turning flat above the turf around a post. */
  P.spinner = (x, z, o) => {
    o = Object.assign({ len: 1.3, arms: 2, speed: 1.4, r: 0.13, h: 0.2, phase: 0, skin: 'log' }, o);
    const prims = [{ k: 'cyl', x: 0, z: 0, y0: -0.2, y1: 0.55, r: 0.2 }];
    for (let i = 0; i < o.arms; i++) {
      const a = (i / o.arms) * MG.TAU;
      prims.push({ k: 'cap', a: [0, o.h, 0], b: [Math.cos(a) * o.len, o.h, Math.sin(a) * o.len], r: o.r });
    }
    return { bodies: [Object.assign({}, o, { kind: 'spinner', x, z, y: o.y, axis: 'y', e: 0.45, prims, spin: { speed: o.speed, phase: o.phase } })] };
  };

  /** Block that slides from (x, z) by to = [dx, dz] and back. */
  P.slider = (x, z, w, d, to, period, o) => {
    o = Object.assign({ h: 0.6, phase: 0, dwell: 0, skin: 'crate', rot: 0 }, o);
    return { bodies: [Object.assign({}, o, {
      kind: 'slider', x, z, rot: o.rot, w, d, e: 0.55, prims: [box(0, o.h / 2, 0, w, o.h, d)],
      path: { to: [to[0], 0, to[1]], period, phase: o.phase, dwell: o.dwell } })] };
  };

  /** Weight on an arm swinging across the lane (sideways relative to rot). */
  P.pendulum = (x, z, rot, o) => {
    o = Object.assign({ h: 3, amp: 0.75, period: 2.8, phase: 0, r: 0.42, skin: 'anchor', frame: 1.9 }, o);
    const len = o.h - o.r - 0.06, base = o.y || 0;
    return { bodies: [Object.assign({}, o, {
      kind: 'pendulum', x, z, y: base + o.h, rot, axis: 'z', e: 0.6, len,
      prims: [{ k: 'sph', x: 0, y: -len, z: 0, r: o.r }, { k: 'cap', a: [0, 0, 0], b: [0, -len, 0], r: 0.07 }],
      swing: { amp: o.amp, period: o.period, phase: o.phase } })],
      decor: [{ k: 'gantry', x, z, rot, h: o.h, w: o.frame, y: base, skin: o.skin }] };
  };

  /** Barrier that rises and sinks on a timer. */
  P.piston = (x, z, w, d, period, o) => {
    o = Object.assign({ h: 0.8, phase: 0, dwell: 0.6, rot: 0, skin: 'piston' }, o);
    return { bodies: [Object.assign({}, o, {
      kind: 'piston', x, z, rot: o.rot, w, d, e: 0.4, prims: [box(0, o.h / 2 - 0.02, 0, w, o.h, d)],
      path: { to: [0, -o.h - 0.05, 0], period, phase: o.phase, dwell: o.dwell } })] };
  };

  /** Barrier held shut until a button sets its flag. */
  P.gate = (x, z, w, rot, flag, o) => {
    o = Object.assign({ h: 0.8, skin: 'gate', hold: 0 }, o);
    return { bodies: [Object.assign({}, o, {
      kind: 'gate', x, z, rot, w, d: 0.24, e: 0.5, prims: [box(0, o.h / 2, 0, w, o.h, 0.24)],
      flag: { name: flag, to: [0, -o.h - 0.1, 0], hold: o.hold } })] };
  };
  P.button = (x, z, flag, o) => ({ zones: [Object.assign({ k: 'button', s: MG.Geom.circle(x, z, 0.42), c: [x, z], flag }, o)] });

  /** Round post that throws the ball back harder than it arrived. */
  P.bumper = (x, z, o) => {
    o = Object.assign({ r: 0.42, kick: 6.5, h: 0.55, skin: 'mushroom' }, o);
    return { bodies: [Object.assign({}, o, { kind: 'bumper', x, z, e: 0.9, prims: [{ k: 'cyl', x: 0, z: 0, y0: -0.3, y1: o.h, r: o.r }] })] };
  };

  P.block = (x, z, w, d, o) => {
    o = Object.assign({ h: 0.6, rot: 0, skin: 'crate' }, o);
    return { bodies: [Object.assign({}, o, { kind: 'block', x, z, w, d, e: 0.6, prims: [box(0, o.h / 2, 0, w, o.h, d)] })] };
  };
  P.post = (x, z, r, o) => {
    o = Object.assign({ h: 0.8, skin: 'stump' }, o);
    return { bodies: [Object.assign({}, o, { kind: 'post', x, z, r, e: 0.6, prims: [{ k: 'cyl', x: 0, z: 0, y0: -0.4, y1: o.h, r }] })] };
  };

  /** Train running a closed track. cars counts the engine. */
  P.train = (pts, speed, cars, o) => {
    o = Object.assign({ skin: 'steam', y: 0 }, o);
    const c = MG.curve(pts.map((p) => [p[0], o.y, p[1]]), true);
    const bodies = [];
    for (let i = 0; i < cars; i++) {
      bodies.push(Object.assign({}, o, { kind: 'car', engine: i === 0, y: undefined, e: 0.5, prims: [box(0, 0.42, 0, 0.72, 0.84, 1.15)], track: { curve: c, speed, offset: -i * 1.38 + (o.offset || 0) } }));
    }
    return { bodies, decor: [{ k: 'rails', curve: c, skin: o.skin }] };
  };

  /** Vertical loop along rot from (x, z), leaving shift to the right. */
  P.loop = (x, z, rot, R, shift, o) => ({ rails: [Object.assign({ kind: 'loop', dense: true, pts: MG.loopPoints(x, z, rot, R, shift, o && o.y), gate: 0.62, R }, o)] });

  const G = MG.Geom;
  P.sand = (s, o) => ({ zones: [Object.assign({ k: 'sand', s }, o)] });
  P.rough = (s, o) => ({ zones: [Object.assign({ k: 'rough', s }, o)] });
  P.water = (s, o) => ({ zones: [Object.assign({ k: 'water', s }, o)] });
  P.lava = (s, o) => ({ zones: [Object.assign({ k: 'lava', s }, o)] });
  P.boost = (x, z, w, d, dir, speed, o) => ({ zones: [Object.assign({ k: 'boost', s: G.rect(x, z, w, d, { rot: dir }), c: [x, z], w, d, dir, speed }, o)] });
  P.belt = (x, z, w, d, dir, speed, o) => ({ zones: [Object.assign({ k: 'conveyor', s: G.rect(x, z, w, d, { rot: dir }), c: [x, z], w, d, dir, speed }, o)] });
  P.spring = (x, z, r, v, o) => ({ zones: [Object.assign({ k: 'bounce', s: G.circle(x, z, r), c: [x, z], r, v }, o)] });
  P.well = (x, z, r, force, o) => ({ zones: [Object.assign({ k: 'well', c: [x, z], r, force }, o)] });
  P.decor = (k, x, z, o) => ({ decor: [Object.assign({ k, x, z }, o)] });

  /** Merge a design's parts into flat lists. */
  MG.hole = (d) => {
    const h = Object.assign({ bodies: [], zones: [], rails: [], decor: [], portals: [], cannons: [], coins: [] }, d);
    for (const part of d.parts || []) {
      for (const key of Object.keys(part)) h[key] = (h[key] || []).concat(part[key]);
    }
    delete h.parts;
    return h;
  };
  MG.Parts = P;
})(typeof window !== 'undefined' ? window : globalThis);
