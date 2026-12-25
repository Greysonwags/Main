/* 2D shapes on the ground plane (x, z). Hole designs are written with these
 * constructors, and everything downstream (walls, meshes, hazard tests) works
 * on the polygons they turn into. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const PC = root.polygonClipping;

  const G = {};

  // --- constructors -------------------------------------------------------
  G.rect = (cx, cz, w, d, o) => Object.assign({ k: 'rect', cx, cz, w, d }, o);
  G.circle = (cx, cz, r, o) => Object.assign({ k: 'circle', cx, cz, r }, o);
  G.poly = (pts) => ({ k: 'poly', pts });
  /** A ribbon of constant width along a polyline. join: 'round' or 'square'. */
  G.lane = (pts, w, o) => Object.assign({ k: 'lane', pts, w, join: 'round' }, o);
  /** Part of a ring around (cx, cz), from heading a0 to heading a1 in degrees. */
  G.band = (cx, cz, r0, r1, a0, a1) => ({ k: 'band', cx, cz, r0, r1, a0, a1 });
  G.ellipse = (cx, cz, rx, rz, rot) => ({ k: 'ellipse', cx, cz, rx, rz, rot: rot || 0 });

  // --- to polygons --------------------------------------------------------
  const close = (pts) => {
    const a = pts[0], b = pts[pts.length - 1];
    if (a[0] !== b[0] || a[1] !== b[1]) pts.push([a[0], a[1]]);
    return pts;
  };
  // Snapping to a fine grid keeps the clipper away from near-coincident edges.
  const snap = (ring) => close(ring.map((p) => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]));

  function rectRing(cx, cz, w, d, rot, r) {
    const hw = w / 2, hd = d / 2;
    const pts = [];
    if (r) {
      r = Math.min(r, hw, hd);
      const corner = (x, z, a0) => {
        for (let i = 0; i <= 8; i++) {
          const a = a0 + (i / 8) * (Math.PI / 2);
          pts.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
        }
      };
      corner(hw - r, hd - r, 0);
      corner(-hw + r, hd - r, Math.PI / 2);
      corner(-hw + r, -hd + r, Math.PI);
      corner(hw - r, -hd + r, Math.PI * 1.5);
    } else pts.push([hw, hd], [-hw, hd], [-hw, -hd], [hw, -hd]);
    const a = ((rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    // Positive rot turns clockwise seen from above, matching headings.
    return pts.map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
  }

  function ring(shape) {
    switch (shape.k) {
      case 'rect':
        return [rectRing(shape.cx, shape.cz, shape.w, shape.d, shape.rot, shape.r)];
      case 'circle': {
        const n = shape.n || Math.max(20, Math.min(72, Math.round(shape.r * 18)));
        const pts = [];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * MG.TAU;
          pts.push([shape.cx + Math.cos(a) * shape.r, shape.cz + Math.sin(a) * shape.r]);
        }
        return [pts];
      }
      case 'ellipse': {
        const pts = [], a0 = (shape.rot * Math.PI) / 180, c = Math.cos(a0), s = Math.sin(a0);
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * MG.TAU, x = Math.cos(a) * shape.rx, z = Math.sin(a) * shape.rz;
          pts.push([shape.cx + x * c - z * s, shape.cz + x * s + z * c]);
        }
        return [pts];
      }
      case 'poly':
        return [shape.pts.map((p) => p.slice())];
      case 'band': {
        const pts = [];
        const n = Math.max(6, Math.ceil(Math.abs(shape.a1 - shape.a0) / 5));
        for (let i = 0; i <= n; i++) {
          const h = MG.heading(MG.lerp(shape.a0, shape.a1, i / n));
          pts.push([shape.cx + h[0] * shape.r1, shape.cz + h[1] * shape.r1]);
        }
        for (let i = n; i >= 0; i--) {
          const h = MG.heading(MG.lerp(shape.a0, shape.a1, i / n));
          pts.push([shape.cx + h[0] * shape.r0, shape.cz + h[1] * shape.r0]);
        }
        return [pts];
      }
      case 'lane': {
        const out = [];
        const { pts, w } = shape;
        for (let i = 0; i < pts.length - 1; i++) {
          let [ax, az] = pts[i], [bx, bz] = pts[i + 1];
          const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
          if (shape.join === 'square') {
            if (i > 0) { ax -= (ux * w) / 2; az -= (uz * w) / 2; }
            if (i < pts.length - 2) { bx += (ux * w) / 2; bz += (uz * w) / 2; }
          }
          const nx = (-uz * w) / 2, nz = (ux * w) / 2;
          out.push([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]]);
          if (shape.join === 'round' && i > 0) {
            out.push(ring(G.circle(pts[i][0], pts[i][1], w / 2, { n: 36 }))[0]);
          }
        }
        return out;
      }
    }
    throw new Error('Unknown shape ' + shape.k);
  }

  /** Union of a list of shapes as a multipolygon: [[outer, hole, ...], ...]. */
  G.union = (shapes) => {
    const polys = [];
    for (const s of shapes) for (const r of ring(s)) polys.push([snap(r)]);
    if (!polys.length) return [];
    return PC.union(polys[0], ...polys.slice(1));
  };
  G.subtract = (multi, shapes) => {
    if (!shapes || !shapes.length || !multi.length) return multi;
    return PC.difference(multi, G.union(shapes));
  };
  G.intersect = (a, b) => (a.length && b.length ? PC.intersection(a, b) : []);
  G.difference = (a, b) => (a.length && b.length ? PC.difference(a, b) : a);

  // --- queries --------------------------------------------------------------
  G.inside = (multi, x, z) => {
    let inside = false;
    for (let p = 0; p < multi.length; p++) {
      const poly = multi[p];
      for (let r = 0; r < poly.length; r++) {
        const ringPts = poly[r];
        for (let i = 0, j = ringPts.length - 1; i < ringPts.length; j = i++) {
          const zi = ringPts[i][1], zj = ringPts[j][1];
          if (zi > z !== zj > z) {
            const xi = ringPts[i][0], xj = ringPts[j][0];
            if (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
          }
        }
      }
    }
    return inside;
  };

  G.bounds = (multi) => {
    const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (const poly of multi) for (const p of poly[0]) {
      if (p[0] < b.x0) b.x0 = p[0];
      if (p[0] > b.x1) b.x1 = p[0];
      if (p[1] < b.z0) b.z0 = p[1];
      if (p[1] > b.z1) b.z1 = p[1];
    }
    return b;
  };

  /** Distance from a point to the nearest edge of a multipolygon. */
  G.edgeDistance = (multi, x, z) => {
    let best = Infinity;
    for (const poly of multi) for (const r of poly) for (let i = 0; i < r.length - 1; i++) {
      const ax = r[i][0], az = r[i][1], dx = r[i + 1][0] - ax, dz = r[i + 1][1] - az;
      const L2 = dx * dx + dz * dz;
      const t = L2 ? MG.clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1) : 0;
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) best = d;
    }
    return best;
  };

  /** Keep the stretches of an edge where removed(x, z) is false. Returns [t0, t1] pairs. */
  G.keepIntervals = (ax, az, bx, bz, removed) => {
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(2, Math.ceil(L / 0.08));
    const at = (t) => removed(ax + (bx - ax) * t, az + (bz - az) * t);
    const out = [];
    // Sampling just inside the ends avoids deciding on shared corner points.
    const e = Math.min(1e-3, 0.001 / Math.max(L, 1e-6));
    let prevT = e, prev = at(e), start = prev ? null : 0;
    for (let i = 1; i <= n; i++) {
      const t = i === n ? 1 - e : i / n;
      const cur = at(t);
      if (cur !== prev) {
        let lo = prevT, hi = t;
        for (let k = 0; k < 12; k++) {
          const m = (lo + hi) / 2;
          if (at(m) === prev) lo = m; else hi = m;
        }
        const x = (lo + hi) / 2;
        if (cur) { out.push([start, x]); start = null; } else start = x;
      }
      prev = cur;
      prevT = t;
    }
    if (start !== null) out.push([start, 1]);
    return out.filter(([a, b]) => (b - a) * L > 0.02);
  };

  MG.Geom = G;
})(typeof window !== 'undefined' ? window : globalThis);
