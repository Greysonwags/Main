/* Ball physics. No rendering and no DOM in here: the game, the aim preview, the
 * computer players and the Node tests all run this same code, and a given
 * state always produces the same result.
 *
 * A World is a compiled hole and never changes while balls roll. Everything
 * that does change lives in a State ({ t, flags, balls }) that can be cloned,
 * which is what lets the game look ahead. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const G = MG.Geom;
  const { clamp, smooth, heading, TAU } = MG;

  const DT = 1 / 240;
  const BALL_R = 0.15;
  const WALL_R = 0.12;
  const CUP_R = 0.3;
  const MAX_SPEED = 21;

  // Rolling resistance (units/s^2) and speed-proportional drag for each surface.
  const SURFACES = {
    turf: { roll: 1.9, drag: 0.26 },
    rough: { roll: 4.6, drag: 0.7 },
    sand: { roll: 9.5, drag: 1.6 },
    goo: { roll: 5, drag: 4.5 },
    boost: { roll: 0.4, drag: 0.02 },
    conveyor: { roll: 13, drag: 0.5 },
    bounce: { roll: 1.2, drag: 0.2 },
    button: { roll: 1.9, drag: 0.26 },
    water: { roll: 6, drag: 4 },
    lava: { roll: 6, drag: 4 },
  };
  const HAZARD = { water: true, lava: true };

  // ---------------------------------------------------------------------------
  // Height features. Each compiles to a function (x, z) => height to add.
  // ---------------------------------------------------------------------------
  const FEATURES = {
    /** Rise h between a and b, then stay there. ease: 'smooth' (default) or 'lin'. */
    ramp(f) {
      const [ax, az] = f.a, dx = f.b[0] - ax, dz = f.b[1] - az, L2 = dx * dx + dz * dz;
      const ease = f.ease === 'lin' ? (t) => clamp(t, 0, 1) : smooth;
      return (x, z) => f.h * ease(((x - ax) * dx + (z - az) * dz) / L2);
    },
    /** Rounded mound (or dip, with a negative h). r is a radius or [rx, rz]. */
    hill(f) {
      const rx = Array.isArray(f.r) ? f.r[0] : f.r, rz = Array.isArray(f.r) ? f.r[1] : f.r;
      const a = ((f.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      return (x, z) => {
        const dx = x - f.c[0], dz = z - f.c[1];
        const u = (dx * c + dz * s) / rx, v = (-dx * s + dz * c) / rz, d2 = u * u + v * v;
        return d2 >= 1 ? 0 : f.h * (0.5 + 0.5 * Math.cos(Math.PI * Math.sqrt(d2)));
      };
    },
    /** Hump along the segment a-b with half-width w. */
    ridge(f) {
      const [ax, az] = f.a, dx = f.b[0] - ax, dz = f.b[1] - az, L2 = dx * dx + dz * dz;
      return (x, z) => {
        const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t) / f.w;
        return d >= 1 ? 0 : f.h * (0.5 + 0.5 * Math.cos(Math.PI * d));
      };
    },
    /** Funnel: a parabolic dish of depth h and radius r. */
    bowl(f) {
      return (x, z) => {
        const d2 = ((x - f.c[0]) ** 2 + (z - f.c[1]) ** 2) / (f.r * f.r);
        return d2 >= 1 ? 0 : f.h * (d2 - 1);
      };
    },
    /** Cone from radius r up to a plateau of radius top. */
    cone(f) {
      return (x, z) => {
        const d = Math.hypot(x - f.c[0], z - f.c[1]);
        return f.h * smooth((f.r - d) / (f.r - f.top));
      };
    },
    /** Banked curve: rises from radius r0 outward to r1, between headings a0 and a1. */
    bank(f) {
      const mid = (f.a0 + f.a1) / 2, half = Math.abs(f.a1 - f.a0) / 2, fade = f.fade || 20;
      return (x, z) => {
        const dx = x - f.c[0], dz = z - f.c[1], d = Math.hypot(dx, dz);
        if (d <= f.r0) return 0;
        let a = (Math.atan2(dx, -dz) * 180) / Math.PI - mid;
        a = Math.abs(((a + 540) % 360) - 180);
        const k = smooth((half + fade - a) / fade);
        if (!k) return 0;
        const u = Math.min(1.2, (d - f.r0) / (f.r1 - f.r0));
        return f.h * u * u * k;
      };
    },
    /** Half-pipe along a-b: height grows with the square of the sideways distance. */
    trough(f) {
      const [ax, az] = f.a, L = Math.hypot(f.b[0] - ax, f.b[1] - az);
      const ux = (f.b[0] - ax) / L, uz = (f.b[1] - az) / L, fade = f.fade || 1.5;
      return (x, z) => {
        const along = (x - ax) * ux + (z - az) * uz;
        const k = smooth((along + fade) / fade) * smooth((L + fade - along) / fade);
        const side = ((x - ax) * -uz + (z - az) * ux) / f.w;
        return f.h * Math.min(side * side, 1.5) * k;
      };
    },
    /** Rolling swell from a to b with n crests. */
    wave(f) {
      const [ax, az] = f.a, dx = f.b[0] - ax, dz = f.b[1] - az, L2 = dx * dx + dz * dz;
      return (x, z) => {
        const t = ((x - ax) * dx + (z - az) * dz) / L2;
        return t <= 0 || t >= 1 ? 0 : f.h * (0.5 - 0.5 * Math.cos(TAU * f.n * t));
      };
    },
  };

  // ---------------------------------------------------------------------------
  // Curves with an even arc-length table, for loops and trains.
  // ---------------------------------------------------------------------------
  function curve(pts, closed, dense) {
    const raw = [];
    if (dense) for (const p of pts) raw.push(p.slice());
    else {
      const n = pts.length;
      const at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
        for (let k = 0; k < 24; k++) {
          const t = k / 24, t2 = t * t, t3 = t2 * t;
          raw.push([0, 1, 2].map((c) =>
            0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
              (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3)));
        }
      }
      raw.push((closed ? pts[0] : pts[n - 1]).slice());
    }
    const cum = [0];
    for (let i = 1; i < raw.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]));
    }
    const len = cum[cum.length - 1], n = Math.max(8, Math.ceil(len / 0.06)), ds = len / n;
    const P = [];
    for (let i = 0, j = 0; i <= n; i++) {
      const s = i * ds;
      while (j < raw.length - 2 && cum[j + 1] < s) j++;
      const t = clamp((s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]), 0, 1);
      P.push([0, 1, 2].map((c) => raw[j][c] + (raw[j + 1][c] - raw[j][c]) * t));
    }
    const T = P.map((_, i) => {
      const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n, i + 1)];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
      return d.map((v) => v / l);
    });
    // Curvature vector dT/ds: its length is 1/radius and it points to the centre.
    const K = T.map((_, i) => {
      const a = T[Math.max(0, i - 2)], b = T[Math.min(n, i + 2)], span = (Math.min(n, i + 2) - Math.max(0, i - 2)) * ds;
      return [0, 1, 2].map((c) => (b[c] - a[c]) / span);
    });
    return { P, T, K, len, n, ds, closed: !!closed };
  }
  function curveAt(c, table, s, out) {
    let u = s / c.ds;
    if (c.closed) u = ((u % c.n) + c.n) % c.n;
    else u = clamp(u, 0, c.n);
    const i = Math.min(c.n - 1, Math.floor(u)), t = u - i, a = table[i], b = table[i + 1];
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
    return out;
  }

  /** Points for a vertical loop entered at (x, z) along a heading, drifting sideways by shift. */
  function loopPoints(x, z, deg, R, shift, y) {
    const f = heading(deg), s = heading(deg + 90), pts = [], n = 72, base = (y || 0) + BALL_R;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, fwd = R * Math.sin(a), side = shift * smooth(i / n);
      pts.push([x + f[0] * fwd + s[0] * side, base + R * (1 - Math.cos(a)), z + f[1] * fwd + s[1] * side]);
    }
    return pts;
  }

  // ---------------------------------------------------------------------------
  // Bodies: rigid groups of primitives that may move.
  // ---------------------------------------------------------------------------
  const newPose = () => ({ x: 0, y: 0, z: 0, cy: 1, sy: 0, cs: 1, ss: 0, yaw: 0, spin: 0 });
  const wrap01 = (v) => v - Math.floor(v);

  /** 0..1..0 cycle. dwell is the share of the cycle spent waiting at the two ends. */
  function cycle(u, dwell) {
    u = wrap01(u);
    if (!dwell) return 0.5 - 0.5 * Math.cos(TAU * u);
    const mv = (1 - dwell) / 2, d = dwell / 2;
    if (u < d) return 0;
    if (u < d + mv) return smooth((u - d) / mv);
    if (u < 2 * d + mv) return 1;
    return 1 - smooth((u - 2 * d - mv) / mv);
  }

  function pose(B, t, flags, o) {
    let x = B.x, y = B.y, z = B.z, yaw = B.yaw, spin = 0;
    if (B.path) {
      const k = cycle(t / B.path.period + (B.path.phase || 0), B.path.dwell);
      x += B.path.to[0] * k; y += B.path.to[1] * k; z += B.path.to[2] * k;
    }
    if (B.flag) {
      const k = flagLevel(flags, B.flag.name, t, B.flag.hold);
      x += B.flag.to[0] * k; y += B.flag.to[1] * k; z += B.flag.to[2] * k;
    }
    if (B.track) {
      const s = B.track.speed * t + B.track.offset;
      curveAt(B.curve, B.curve.P, s, tmpA);
      curveAt(B.curve, B.curve.T, s, tmpB);
      x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
      yaw = Math.atan2(tmpB[0], -tmpB[2]);
    }
    if (B.spin) spin = B.spin.speed * t + (B.spin.phase || 0);
    if (B.swing) spin = B.swing.amp * Math.sin(TAU * (t / B.swing.period + (B.swing.phase || 0)));
    if (B.axis === 'y') { yaw += spin; spin = 0; }
    o.x = x; o.y = y; o.z = z;
    o.yaw = yaw; o.spin = spin;
    o.cy = Math.cos(yaw); o.sy = Math.sin(yaw);
    o.cs = Math.cos(spin); o.ss = Math.sin(spin);
    return o;
  }

  function flagLevel(flags, name, t, hold) {
    const t0 = flags && flags[name];
    if (t0 === undefined) return 0;
    const up = smooth((t - t0) / 0.7);
    return hold ? up * (1 - smooth((t - t0 - hold) / 0.7)) : up;
  }

  const toWorld = (p, axis, lx, ly, lz, out) => {
    if (axis === 'z') { const x = lx * p.cs - ly * p.ss; ly = lx * p.ss + ly * p.cs; lx = x; }
    else if (axis === 'x') { const y = ly * p.cs - lz * p.ss; lz = ly * p.ss + lz * p.cs; ly = y; }
    out[0] = p.x + lx * p.cy - lz * p.sy;
    out[1] = p.y + ly;
    out[2] = p.z + lx * p.sy + lz * p.cy;
    return out;
  };
  const dirToWorld = (p, axis, lx, ly, lz, out) => {
    toWorld(p, axis, lx, ly, lz, out);
    out[0] -= p.x; out[1] -= p.y; out[2] -= p.z;
    return out;
  };
  const toLocal = (p, axis, wx, wy, wz, out) => {
    const dx = wx - p.x, dz = wz - p.z;
    let x = dx * p.cy + dz * p.sy, y = wy - p.y, z = -dx * p.sy + dz * p.cy;
    if (axis === 'z') { const nx = x * p.cs + y * p.ss; y = -x * p.ss + y * p.cs; x = nx; }
    else if (axis === 'x') { const ny = y * p.cs + z * p.ss; z = -y * p.ss + z * p.cs; y = ny; }
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  };

  const tmpA = [0, 0, 0], tmpB = [0, 0, 0], tmpC = [0, 0, 0], tmpD = [0, 0, 0];
  const hit = { d: 0, nx: 0, ny: 0, nz: 0 };

  /** Signed distance and outward normal from a primitive's surface to point q (body space). */
  function primDistance(p, q) {
    let dx, dy, dz, l;
    if (p.k === 'box') {
      dx = q[0] - p.x; dy = q[1] - p.y; dz = q[2] - p.z;
      const ex = clamp(dx, -p.hx, p.hx), ey = clamp(dy, -p.hy, p.hy), ez = clamp(dz, -p.hz, p.hz);
      const ox = dx - ex, oy = dy - ey, oz = dz - ez;
      l = Math.hypot(ox, oy, oz);
      if (l > 1e-9) { hit.d = l; hit.nx = ox / l; hit.ny = oy / l; hit.nz = oz / l; return; }
      const px = p.hx - Math.abs(dx), py = p.hy - Math.abs(dy), pz = p.hz - Math.abs(dz);
      hit.nx = hit.ny = hit.nz = 0;
      if (px <= pz && px <= py) { hit.d = -px; hit.nx = Math.sign(dx) || 1; }
      else if (pz <= py) { hit.d = -pz; hit.nz = Math.sign(dz) || 1; }
      else { hit.d = -py; hit.ny = Math.sign(dy) || 1; }
      return;
    }
    if (p.k === 'cyl') {
      dx = q[0] - p.x; dz = q[2] - p.z;
      const rad = Math.hypot(dx, dz) || 1e-9, over = rad - p.r;
      const up = q[1] > p.y1 ? q[1] - p.y1 : q[1] < p.y0 ? q[1] - p.y0 : 0;
      if (up === 0) {
        if (over < 0 && p.y1 - q[1] < -over) { hit.d = q[1] - p.y1; hit.nx = hit.nz = 0; hit.ny = 1; return; }
        hit.d = over; hit.nx = dx / rad; hit.ny = 0; hit.nz = dz / rad; return;
      }
      if (over <= 0) { hit.d = Math.abs(up); hit.nx = hit.nz = 0; hit.ny = Math.sign(up); return; }
      l = Math.hypot(over, up);
      hit.d = l; hit.nx = ((dx / rad) * over) / l; hit.ny = up / l; hit.nz = ((dz / rad) * over) / l;
      return;
    }
    if (p.k === 'cap') {
      const ux = p.b[0] - p.a[0], uy = p.b[1] - p.a[1], uz = p.b[2] - p.a[2];
      const t = clamp(((q[0] - p.a[0]) * ux + (q[1] - p.a[1]) * uy + (q[2] - p.a[2]) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1);
      dx = q[0] - p.a[0] - ux * t; dy = q[1] - p.a[1] - uy * t; dz = q[2] - p.a[2] - uz * t;
    } else { dx = q[0] - p.x; dy = q[1] - p.y; dz = q[2] - p.z; }
    l = Math.hypot(dx, dy, dz) || 1e-9;
    hit.d = l - p.r; hit.nx = dx / l; hit.ny = dy / l; hit.nz = dz / l;
  }

  function primReach(p) {
    switch (p.k) {
      case 'box': return Math.hypot(Math.abs(p.x) + p.hx, Math.abs(p.y) + p.hy, Math.abs(p.z) + p.hz);
      case 'cyl': return Math.hypot(Math.hypot(p.x, p.z) + p.r, Math.max(Math.abs(p.y0), Math.abs(p.y1)));
      case 'cap': return Math.max(Math.hypot(...p.a), Math.hypot(...p.b)) + p.r;
      default: return Math.hypot(p.x, p.y, p.z) + p.r;
    }
  }

  // ---------------------------------------------------------------------------
  // World
  // ---------------------------------------------------------------------------
  class World {
    /** @param hole hole design (see holes.js)  @param mods optional rule tweaks (perks) */
    constructor(hole, mods) {
      this.hole = hole;
      this.mods = Object.assign({ cup: 1, roll: 1, bounce: 1, magnet: 0, ghost: false }, mods);
      this.g = hole.g || 20;
      this.cupR = CUP_R * this.mods.cup;
      this.floors = hole.floors.map((f, i) => this.compileFloor(f, i));
      this.killY = hole.killY !== undefined ? hole.killY : -0.45;
      this.abyss = hole.abyss || 'grass';
      this.tee = { x: hole.tee[0], z: hole.tee[1] };
      this.tee.y = this.topAt(this.tee.x, this.tee.z, hole.tee[2]).h;
      const c = this.topAt(hole.cup[0], hole.cup[1], hole.cup[2]);
      this.cup = { x: hole.cup[0], z: hole.cup[1], y: c.h, floor: c.i };
      this.buildWalls();
      this.zones = (hole.zones || []).map((z, i) => this.compileZone(z, i));
      this.fields = this.zones.filter((z) => z.k === 'well');
      this.pads = this.zones.filter((z) => z.k !== 'well');
      this.bodies = (hole.bodies || []).map((b, i) => this.compileBody(b, i));
      this.rails = (hole.rails || []).map((r, i) => this.compileRail(r, i));
      this.portals = [];
      for (const p of hole.portals || []) this.addPortal(p);
      this.cannons = (hole.cannons || []).map((c0) => this.compileCannon(c0));
      this.compileRoute();
    }

    // --- compile ------------------------------------------------------------
    compileFloor(f, i) {
      const poly = G.subtract(G.union(f.add), f.cut);
      const F = {
        i, def: f, poly, y: f.y || 0,
        feats: (f.feats || []).map((d) => FEATURES[d.k](d)),
        flat: !(f.feats && f.feats.length),
        wall: f.wall === undefined ? 0.3 : f.wall,
        thin: !!f.thin, depth: f.thin ? f.thin : 40,
        move: f.move || null, b: G.bounds(poly),
        ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0,
      };
      // Coarse inside/outside/edge raster so most queries skip the polygon test.
      const cell = 0.25, b = F.b, nx = Math.ceil((b.x1 - b.x0) / cell) + 1, nz = Math.ceil((b.z1 - b.z0) / cell) + 1;
      const grid = new Uint8Array(nx * nz);
      for (let gz = 0; gz < nz; gz++) for (let gx = 0; gx < nx; gx++) {
        const x = b.x0 + (gx + 0.5) * cell, z = b.z0 + (gz + 0.5) * cell;
        grid[gz * nx + gx] = G.edgeDistance(poly, x, z) < cell * 0.75 ? 2 : G.inside(poly, x, z) ? 1 : 0;
      }
      F.grid = grid; F.nx = nx; F.nz = nz; F.cell = cell;
      return F;
    }
    onFloor(F, x, z) {
      const b = F.b;
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
      const c = F.grid[(((z - b.z0) / F.cell) | 0) * F.nx + (((x - b.x0) / F.cell) | 0)];
      return c === 2 ? G.inside(F.poly, x, z) : c === 1;
    }
    /** Floor height in the floor's own frame (before any motion offset). */
    heightAt(F, x, z) {
      let h = F.y;
      for (let i = 0; i < F.feats.length; i++) h += F.feats[i](x, z);
      return h;
    }
    /** Highest floor at a point, optionally the one nearest to height y. */
    topAt(x, z, y) {
      let best = { i: -1, h: -Infinity };
      for (const F of this.floors) {
        if (!this.onFloor(F, x, z)) continue;
        const h = this.heightAt(F, x, z);
        if (y === undefined ? h > best.h : Math.abs(h - y) < Math.abs(best.h - y)) best = { i: F.i, h };
      }
      if (best.i < 0) best.h = y === undefined ? 0 : y;
      return best;
    }

    buildWalls() {
      const joinedTo = (F, x, z) => {
        for (const O of this.floors) {
          if (O === F || O.move !== F.move || !this.onFloor(O, x, z)) continue;
          if (Math.abs(this.heightAt(O, x, z) - this.heightAt(F, x, z)) < 0.4 && G.edgeDistance(O.poly, x, z) > 0.015) return true;
        }
        return false;
      };
      this.segs = [];
      for (const F of this.floors) {
        const gaps = G.union(F.def.gaps || []);
        const open = (x, z) => gaps.length > 0 && G.inside(gaps, x, z);
        F.walls = []; // chains of [x, z] for the renderer
        for (const poly of F.poly) for (const ringPts of poly) {
          const pieces = [];
          for (let i = 0; i < ringPts.length - 1; i++) {
            const a = ringPts[i], b = ringPts[i + 1];
            const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            for (const [t0, t1] of G.keepIntervals(a[0], a[1], b[0], b[1], (x, z) => joinedTo(F, x, z))) {
              const p = at(t0), q = at(t1);
              const kept = F.wall ? G.keepIntervals(p[0], p[1], q[0], q[1], open) : [];
              const sub = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
              let last = 0;
              for (const [u0, u1] of kept) {
                if (u0 - last > 1e-6) this.addSeg(F, sub(last), sub(u0), -0.04, 0.05);
                this.addSeg(F, sub(u0), sub(u1), F.wall, WALL_R);
                pieces.push([sub(u0), sub(u1)]);
                last = u1;
              }
              if (1 - last > 1e-6) this.addSeg(F, sub(last), q, -0.04, 0.05);
            }
          }
          chain(pieces, F.walls);
        }
        for (const w of F.def.inner || []) {
          for (let i = 0; i < w.length - 1; i++) this.addSeg(F, w[i], w[i + 1], F.wall || 0.3, WALL_R);
          F.walls.push({ pts: w.map((p) => p.slice()), closed: false, inner: true });
        }
      }
      // Bucket the fixed walls; those on moving floors are checked directly.
      this.moving = this.segs.filter((s) => s.F.move);
      const cell = 1, grid = new Map(), reach = BALL_R + WALL_R + 0.06;
      for (const s of this.segs) {
        if (s.F.move) continue;
        const x0 = Math.floor((Math.min(s.ax, s.bx) - reach) / cell), x1 = Math.floor((Math.max(s.ax, s.bx) + reach) / cell);
        const z0 = Math.floor((Math.min(s.az, s.bz) - reach) / cell), z1 = Math.floor((Math.max(s.az, s.bz) + reach) / cell);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
          const cx = (gx + 0.5) * cell, cz = (gz + 0.5) * cell;
          const t = clamp(((cx - s.ax) * s.dx + (cz - s.az) * s.dz) / s.L2, 0, 1);
          if (Math.hypot(cx - s.ax - s.dx * t, cz - s.az - s.dz * t) > cell * 0.71 + reach) continue;
          const key = gx * 4096 + gz;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(s);
        }
      }
      this.wallGrid = grid;
    }
    addSeg(F, a, b, top, r) {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
      if (L2 < 1e-8) return;
      this.segs.push({ F, ax: a[0], az: a[1], bx: b[0], bz: b[1], dx, dz, L2, top, r });
    }

    compileZone(z, i) {
      const Z = Object.assign({ i }, z);
      if (z.k === 'well') return Z;
      Z.poly = G.union(Array.isArray(z.s) ? z.s : [z.s]);
      Z.b = G.bounds(Z.poly);
      Z.floor = z.f || 0;
      const surf = SURFACES[z.k] || SURFACES.turf;
      Z.roll = surf.roll; Z.drag = surf.drag;
      if (z.dir !== undefined) { const h = heading(z.dir); Z.dx = h[0]; Z.dz = h[1]; }
      return Z;
    }
    inZone(Z, x, z) {
      const b = Z.b;
      return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && G.inside(Z.poly, x, z);
    }

    compileBody(d, i) {
      const B = {
        i, def: d, x: d.x || 0, z: d.z || 0, y: d.y !== undefined ? d.y : this.topAt(d.x || 0, d.z || 0).h, yaw: ((d.rot || 0) * Math.PI) / 180,
        axis: d.axis || 'y', spin: d.spin, swing: d.swing, path: d.path, flag: d.flag, track: d.track,
        prims: d.prims, e: d.e === undefined ? 0.6 : d.e, kick: d.kick || 0, kind: d.kind,
        moving: !!(d.spin || d.swing || d.path || d.flag || d.track), pose: newPose(), prev: newPose(),
      };
      B.R = Math.max(...d.prims.map(primReach)) + BALL_R;
      let cx = B.x, cy = B.y, cz = B.z, reach = B.R;
      for (const m of [d.path, d.flag]) if (m) {
        cx += m.to[0] / 2; cy += m.to[1] / 2; cz += m.to[2] / 2;
        reach += Math.hypot(...m.to) / 2;
      }
      if (d.track) {
        B.curve = d.track.curve;
        const xs = B.curve.P.map((p) => p[0]), zs = B.curve.P.map((p) => p[2]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
        cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; cy = B.curve.P[0][1];
        reach += Math.hypot(x1 - x0, z1 - z0) / 2;
      }
      B.cx = cx; B.cy = cy; B.cz = cz; B.reach2 = reach * reach;
      pose(B, 0, null, B.pose);
      return B;
    }

    compileRail(r, i) {
      const c = curve(r.pts, false, r.dense);
      const R = { i, def: r, c, kind: r.kind, gate: r.gate || 0.5, oneWay: !!r.oneWay, drop: r.drop || 0, speed: r.speed || 0, open: r.kind === 'loop' };
      const flat = (T) => { const l = Math.hypot(T[0], T[2]) || 1; return [T[0] / l, T[2] / l]; };
      R.t0 = flat(c.T[0]); R.t1 = flat(c.T[c.n]);
      R.p0 = c.P[0]; R.p1 = c.P[c.n];
      return R;
    }

    addPortal(p) {
      const side = (q, w) => {
        const h = heading(q[2]);
        return { x: q[0], z: q[1], y: this.topAt(q[0] + h[0] * 0.3, q[1] + h[1] * 0.3, q[3]).h, nx: h[0], nz: h[1], w };
      };
      const A = side(p.a, p.w || 1.2), B = side(p.b, p.w || 1.2);
      A.to = B; A.color = B.color = p.color || 0; A.open = true; B.open = !p.oneWay;
      if (!p.oneWay) B.to = A;
      if (p.exit) A.exit = p.exit; // minimum speed on the way out
      this.portals.push(A, B);
    }

    compileCannon(c) {
      const y = this.topAt(c.x, c.z, c.y).h + BALL_R, T = c.time || 1.1;
      const from = [c.x, y + 0.9, c.z], to = [c.to[0], this.topAt(c.to[0], c.to[1], c.to[2]).h + BALL_R, c.to[1]];
      return {
        def: c, x: c.x, y, z: c.z, r: c.r || 0.5, delay: c.delay || 0.9, from, T, sweep: c.sweep || null,
        v: [(to[0] - from[0]) / T, (to[1] - from[1]) / T + (this.g * T) / 2, (to[2] - from[2]) / T],
      };
    }

    /** The intended path, used for scoring progress, camera sweeps and first aim. */
    compileRoute() {
      this.route = this.measureRoute(this.hole.route || [this.hole.tee, this.hole.cup]);
      // Some holes point somewhere else once a button has been pressed.
      const after = this.hole.routeAfter;
      if (after) this.route.after = Object.assign({ flag: after.flag }, this.measureRoute(after.pts));
    }
    measureRoute(list) {
      const pts = list.map((p) => {
        const y = p[2] !== undefined ? p[2] : this.topAt(p[0], p[1]).h;
        return [p[0], y, p[1]];
      });
      const rest = new Array(pts.length).fill(0);
      for (let i = pts.length - 2; i >= 0; i--) {
        rest[i] = rest[i + 1] + Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][2] - pts[i][2]);
      }
      return { pts, rest, len: rest[0] };
    }
    routeFor(flags) {
      const a = this.route.after;
      return a && flags && flags[a.flag] !== undefined ? a : this.route;
    }
    /** Remaining route length from a position (0 at the cup). */
    remaining(x, y, z, flags) {
      const route = this.routeFor(flags), { pts, rest } = route;
      const extra = this.route.after && route === this.route ? this.route.after.len : 0;
      let best = Infinity, left = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1e-9;
        const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / L2, 0, 1);
        const off = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t, 2 * (y - BALL_R - a[1] - (b[1] - a[1]) * t));
        if (off < best - 1e-6) { best = off; left = extra + rest[i + 1] + Math.sqrt(L2) * (1 - t) + off; }
      }
      return left;
    }

    // --- state ---------------------------------------------------------------
    newState() { return { t: 0, flags: {}, balls: [] }; }
    newBall(x, z, y) {
      const h = this.topAt(x, z, y).h;
      return {
        x, y: h + BALL_R, z, vx: 0, vy: 0, vz: 0, mode: 'free', floor: -1, grounded: false,
        still: 1, rest: true, zone: -1, rail: -1, s: 0, rv: 0, ox: 0, oy: 0, oz: 0,
        hold: 0, cannon: -1, noRail: 0, noPortal: 0, top: 0, safe: { x, y: h + BALL_R, z, floor: -1 },
      };
    }
    static clone(S) {
      return {
        t: S.t, flags: Object.assign({}, S.flags),
        balls: S.balls.map((b) => { const c = Object.assign({}, b); c.safe = Object.assign({}, b.safe); return c; }),
      };
    }
    strike(S, b, angle, speed) {
      const F = this.floors[b.floor];
      b.safe.floor = F && F.move ? b.floor : -1;
      if (b.safe.floor >= 0) this.floorMotion(F, S.t);
      b.safe.x = b.x - (b.safe.floor >= 0 ? F.ox : 0);
      b.safe.y = b.y - (b.safe.floor >= 0 ? F.oy : 0);
      b.safe.z = b.z - (b.safe.floor >= 0 ? F.oz : 0);
      b.vx += Math.sin(angle) * speed;
      b.vz -= Math.cos(angle) * speed;
      b.rest = false; b.still = 0; b.top = 0;
    }
    /** Put a ball back where its last stroke was played from. */
    restore(S, b) {
      let { x, y, z } = b.safe;
      if (b.safe.floor >= 0) {
        const F = this.floors[b.safe.floor];
        this.floorMotion(F, S.t);
        x += F.ox; y += F.oy; z += F.oz;
      }
      Object.assign(b, { x, y: y + 0.02, z, vx: 0, vy: 0, vz: 0, mode: 'free', rail: -1, cannon: -1, still: 0, rest: false, zone: -1, noPortal: S.t + 0.3, noRail: S.t + 0.3 });
    }

    // --- stepping ------------------------------------------------------------
    floorMotion(F, t) {
      const m = F.move;
      const k = cycle(t / m.period + (m.phase || 0), m.dwell);
      F.ox = m.to[0] * k; F.oy = m.to[1] * k; F.oz = m.to[2] * k;
      const k0 = cycle((t - DT) / m.period + (m.phase || 0), m.dwell), v = (k - k0) / DT;
      F.vx = m.to[0] * v; F.vy = m.to[1] * v; F.vz = m.to[2] * v;
    }

    /** Advance everything by one fixed step. ev, if given, collects what happened. */
    step(S, ev) {
      S.t += DT;
      for (const F of this.floors) if (F.move) this.floorMotion(F, S.t);
      this.poseTime = -1; // body poses are computed on demand for this instant
      const n = S.balls.length;
      for (let i = 0; i < n; i++) {
        const b = S.balls[i];
        switch (b.mode) {
          case 'free': this.stepFree(S, b, ev); break;
          case 'rail': this.stepRail(S, b, ev); break;
          case 'held':
            if (S.t >= b.hold) this.fire(S, b, ev);
            break;
        }
      }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) this.collideBalls(S.balls[i], S.balls[j], ev);
    }

    support(b) {
      let best = null, bh = -Infinity;
      this.ceiling = null;
      for (let i = 0; i < this.floors.length; i++) {
        const F = this.floors[i], x = b.x - F.ox, z = b.z - F.oz;
        if (!this.onFloor(F, x, z)) continue;
        const h = this.heightAt(F, x, z) + F.oy;
        if (h <= b.y + 0.03) { if (h > bh) { bh = h; best = F; } }
        else if (F.thin && b.y + BALL_R > h - F.thin && b.y < h - F.thin * 0.7) { this.ceiling = h - F.thin; }
      }
      this.supportH = bh;
      return best;
    }

    padAt(F, x, z) {
      for (let i = this.pads.length - 1; i >= 0; i--) {
        const Z = this.pads[i];
        if (Z.floor === F.i && this.inZone(Z, x, z)) return Z;
      }
      return null;
    }

    stepFree(S, b, ev) {
      const wasX = b.x, wasZ = b.z;
      let ax = 0, ay = -this.g, az = 0;
      for (const Z of this.fields) {
        const dx = Z.c[0] - b.x, dz = Z.c[1] - b.z, d = Math.hypot(dx, dz);
        if (d < Z.r && d > 1e-4 && Math.abs(b.y - (Z.y || 0)) < 2.5) {
          const f = Z.force * (1 - d / Z.r);
          ax += (dx / d) * f; az += (dz / d) * f;
        }
      }
      if (this.mods.magnet) {
        const dx = this.cup.x - b.x, dz = this.cup.z - b.z, d = Math.hypot(dx, dz);
        const v = Math.hypot(b.vx, b.vz);
        if (d < 2.4 && d > 0.01 && v > 0.05 && v < 9 && Math.abs(b.y - this.cup.y) < 0.6) {
          const f = this.mods.magnet * (1 - d / 2.4);
          ax += (dx / d) * f; az += (dz / d) * f;
        }
      }
      b.vx += ax * DT; b.vy += ay * DT; b.vz += az * DT;
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      if (sp > 34) { const k = 34 / sp; b.vx *= k; b.vy *= k; b.vz *= k; }
      if (sp > b.top) b.top = sp;
      b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;

      // Cup
      const cdx = b.x - this.cup.x, cdz = b.z - this.cup.z, cd = Math.hypot(cdx, cdz), cy = this.cup.y;
      const overCup = cd < this.cupR && b.y > cy - 0.8 && b.y < cy + 0.5;
      const F = this.support(b);
      b.grounded = false;
      let fvx = 0, fvy = 0, fvz = 0, zone = null;

      if (overCup && (!F || F.i === this.cup.floor || F.oy + F.y < cy - 0.5)) {
        b.vy -= this.g * 0.5 * DT; // the drop bites a little harder than open air
        const nx = cdx / (cd || 1), nz = cdz / (cd || 1);
        if (b.y > cy) {
          const gap = this.cupR - cd, d = Math.hypot(gap, b.y - cy);
          if (d < BALL_R) {
            const ux = (-nx * gap) / (d || 1), uz = (-nz * gap) / (d || 1), uy = (b.y - cy) / (d || 1);
            const pen = BALL_R - d;
            b.x += ux * pen; b.y += uy * pen; b.z += uz * pen;
            const vn = b.vx * ux + b.vy * uy + b.vz * uz;
            if (vn < 0) {
              const e = -vn > 1.5 ? 1.35 : 1;
              b.vx -= e * vn * ux; b.vy -= e * vn * uy; b.vz -= e * vn * uz;
              if (ev && -vn > 1.2) ev.push({ type: 'rim', b, x: b.x, y: b.y, z: b.z, v: -vn });
            }
          }
        } else if (cd > this.cupR - BALL_R) {
          b.x = this.cup.x + nx * (this.cupR - BALL_R); b.z = this.cup.z + nz * (this.cupR - BALL_R);
          const vn = b.vx * nx + b.vz * nz;
          if (vn > 0) { b.vx -= 1.4 * vn * nx; b.vz -= 1.4 * vn * nz; }
        }
        if (b.y < cy - BALL_R * 0.8) {
          b.mode = 'holed'; b.rest = false;
          if (ev) ev.push({ type: 'hole', b, x: b.x, y: b.y, z: b.z, v: Math.hypot(b.vx, b.vz) });
          return;
        }
      } else if (F) {
        fvx = F.vx; fvy = F.vy; fvz = F.vz;
        const lx = b.x - F.ox, lz = b.z - F.oz, h = this.supportH;
        let nx = 0, ny = 1, nz = 0;
        if (!F.flat) {
          const e = 0.015;
          nx = -(this.heightAt(F, lx + e, lz) - this.heightAt(F, lx - e, lz)) / (2 * e);
          nz = -(this.heightAt(F, lx, lz + e) - this.heightAt(F, lx, lz - e)) / (2 * e);
          const l = Math.sqrt(nx * nx + 1 + nz * nz);
          nx /= l; ny = 1 / l; nz /= l;
        }
        const rest = h + BALL_R / ny, gap = b.y - rest;
        if (gap <= 0.004) {
          b.grounded = true; b.floor = F.i;
          zone = this.padAt(F, lx, lz);
          if (gap <= 0) {
            b.y = rest;
            const vn = (b.vx - fvx) * nx + (b.vy - fvy) * ny + (b.vz - fvz) * nz;
            if (vn < 0) {
              const e = -vn > 2.4 ? 1.36 : 1;
              b.vx -= e * vn * nx; b.vy -= e * vn * ny; b.vz -= e * vn * nz;
              if (ev && -vn > 1.6) ev.push({ type: 'land', b, x: b.x, y: b.y, z: b.z, v: -vn, zone: zone && zone.k });
            }
          }
          if (zone && HAZARD[zone.k]) { this.out(b, zone.k, ev); return; }
          this.roll(S, b, F, zone, fvx, fvy, fvz, ny, ev);
        }
      }
      if (this.ceiling !== null && !overCup && b.y + BALL_R > this.ceiling) {
        b.y = this.ceiling - BALL_R;
        if (b.vy > 0) b.vy *= -0.3;
      }
      const zi = zone ? zone.i : -1;
      if (zi !== b.zone && b.grounded) {
        b.zone = zi;
        if (ev && zone) ev.push({ type: 'zone', b, kind: zone.k, x: b.x, y: b.y, z: b.z, v: sp });
      }

      this.collideBodies(S, b, ev);
      this.collideWalls(b, ev);
      if (this.portals.length && S.t > b.noPortal) this.tryPortals(S, b, wasX, wasZ, ev);
      if (this.rails.length && S.t > b.noRail && b.mode === 'free') this.tryRails(S, b, ev);
      for (let i = 0; i < this.cannons.length; i++) {
        const C = this.cannons[i];
        if (b.mode === 'free' && Math.hypot(b.x - C.x, b.z - C.z) < C.r && Math.abs(b.y - C.y) < 0.5) {
          Object.assign(b, { mode: 'held', hold: S.t + C.delay, cannon: i, x: C.x, z: C.z, vx: 0, vy: 0, vz: 0 });
          if (ev) ev.push({ type: 'load', b, x: C.x, y: C.y, z: C.z, i });
        }
      }

      if (b.y < this.killY + BALL_R && b.mode === 'free' && !overCup && !(b.grounded && F)) { this.out(b, this.abyss, ev); return; }

      // At rest: slow relative to whatever it is standing on, for a moment.
      const rel = Math.hypot(b.vx - fvx, b.vy - fvy, b.vz - fvz);
      if (b.grounded && rel < 0.05) b.still += DT; else b.still = 0;
      b.rest = b.still > 0.15;
    }

    roll(S, b, F, zone, fvx, fvy, fvz, ny, ev) {
      let roll = SURFACES.turf.roll * (this.hole.roll || 1) * this.mods.roll, drag = SURFACES.turf.drag;
      let bx = fvx, bz = fvz;
      if (zone) {
        roll = zone.k === 'button' ? roll : zone.roll; drag = zone.drag;
        if (zone.k === 'conveyor') { bx += zone.dx * zone.speed; bz += zone.dz * zone.speed; }
        if (zone.k === 'boost') {
          const along = b.vx * zone.dx + b.vz * zone.dz;
          if (along < zone.speed) { const a = Math.min(70 * DT, zone.speed - along); b.vx += zone.dx * a; b.vz += zone.dz * a; }
        }
        if (zone.k === 'bounce') {
          b.vy = zone.v; b.y += 0.01; b.grounded = false;
          if (zone.push) { b.vx += zone.dx * zone.push; b.vz += zone.dz * zone.push; }
          if (ev) ev.push({ type: 'boing', b, x: b.x, y: b.y, z: b.z, v: zone.v });
          return;
        }
        if (zone.k === 'button' && (S.flags[zone.flag] === undefined || (zone.hold && S.t > S.flags[zone.flag] + zone.hold + 0.7))) {
          S.flags[zone.flag] = S.t;
          if (ev) ev.push({ type: 'button', b, flag: zone.flag, x: b.x, y: b.y, z: b.z });
        }
      }
      const rx = b.vx - bx, ry = b.vy - fvy, rz = b.vz - bz, v = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (v < 1e-7) return;
      const k = Math.max(0, 1 - ((roll * ny + drag * v) * DT) / v);
      b.vx = bx + rx * k; b.vy = fvy + ry * k; b.vz = bz + rz * k;
    }

    out(b, kind, ev) {
      b.mode = 'out'; b.rest = false; b.outKind = kind;
      if (ev) ev.push({ type: 'out', b, kind, x: b.x, y: b.y, z: b.z });
    }

    collideWalls(b, ev) {
      const list = this.wallGrid.get(Math.floor(b.x) * 4096 + Math.floor(b.z));
      if (list) for (let i = 0; i < list.length; i++) this.collideSeg(b, list[i], ev);
      for (let i = 0; i < this.moving.length; i++) this.collideSeg(b, this.moving[i], ev);
    }
    collideSeg(b, s, ev) {
      const F = s.F, px = b.x - F.ox - s.ax, pz = b.z - F.oz - s.az;
      let t = (px * s.dx + pz * s.dz) / s.L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = s.dx * t, qz = s.dz * t, ex = px - qx, ez = pz - qz, R = BALL_R + s.r;
      const d2 = ex * ex + ez * ez;
      if (d2 >= R * R) return;
      const h = this.heightAt(F, s.ax + qx, s.az + qz) + F.oy;
      const top = h + s.top - s.r, base = h - F.depth;
      const cy = b.y > top ? top : b.y < base ? base : b.y, ey = b.y - cy;
      const d = Math.sqrt(d2 + ey * ey);
      if (d >= R || d < 1e-9) return;
      const nx = ex / d, ny = ey / d, nz = ez / d, pen = R - d;
      b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
      const vn = (b.vx - F.vx) * nx + (b.vy - F.vy) * ny + (b.vz - F.vz) * nz;
      if (vn >= 0) return;
      const e = -vn < 0.35 ? 1 : 1 + 0.74 * Math.min(1.25, this.mods.bounce);
      b.vx -= e * vn * nx; b.vy -= e * vn * ny; b.vz -= e * vn * nz;
      if (ev && -vn > 0.5) ev.push({ type: 'wall', b, x: b.x - nx * BALL_R, y: b.y, z: b.z - nz * BALL_R, nx, nz, v: -vn });
    }

    collideBodies(S, b, ev) {
      for (let i = 0; i < this.bodies.length; i++) {
        const B = this.bodies[i];
        const dx = b.x - B.cx, dy = b.y - B.cy, dz = b.z - B.cz;
        if (dx * dx + dy * dy + dz * dz > B.reach2) continue;
        if (B.moving) {
          if (this.mods.ghost) continue;
          pose(B, S.t, S.flags, B.pose);
        }
        const p = B.pose, px = b.x - p.x, py = b.y - p.y, pz = b.z - p.z;
        if (px * px + py * py + pz * pz > B.R * B.R) continue;
        for (let k = 0; k < B.prims.length; k++) {
          toLocal(p, B.axis, b.x, b.y, b.z, tmpA);
          primDistance(B.prims[k], tmpA);
          const pen = BALL_R - hit.d;
          if (pen <= 0) continue;
          // Contact point in body space, for the surface velocity there.
          const cx = tmpA[0] - hit.nx * hit.d, cy = tmpA[1] - hit.ny * hit.d, cz = tmpA[2] - hit.nz * hit.d;
          dirToWorld(p, B.axis, hit.nx, hit.ny, hit.nz, tmpC);
          const nx = tmpC[0], ny = tmpC[1], nz = tmpC[2];
          let vx = 0, vy = 0, vz = 0;
          if (B.moving) {
            pose(B, S.t - DT, S.flags, B.prev);
            toWorld(p, B.axis, cx, cy, cz, tmpC);
            toWorld(B.prev, B.axis, cx, cy, cz, tmpD);
            vx = (tmpC[0] - tmpD[0]) / DT; vy = (tmpC[1] - tmpD[1]) / DT; vz = (tmpC[2] - tmpD[2]) / DT;
          }
          b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
          const vn = (b.vx - vx) * nx + (b.vy - vy) * ny + (b.vz - vz) * nz;
          if (vn >= 0) continue;
          let j = -(1 + (-vn < 0.35 ? 0 : B.e)) * vn;
          if (B.kick && ny < 0.6) j = Math.max(j, -vn + B.kick);
          b.vx += j * nx; b.vy += j * ny; b.vz += j * nz;
          if (ny > 0.7) b.grounded = b.grounded || -vn < 1;
          if (ev && -vn > 0.5) ev.push({ type: 'body', kind: B.kind, i: B.i, b, kick: !!B.kick, x: b.x - nx * BALL_R, y: b.y, z: b.z - nz * BALL_R, nx, nz, v: -vn });
        }
      }
    }

    tryPortals(S, b, x0, z0, ev) {
      for (const P of this.portals) {
        if (!P.open || Math.abs(b.y - BALL_R - P.y) > 1) continue;
        const d1 = (b.x - P.x) * P.nx + (b.z - P.z) * P.nz, d0 = (x0 - P.x) * P.nx + (z0 - P.z) * P.nz;
        const side = (b.x - P.x) * -P.nz + (b.z - P.z) * P.nx;
        // The gate sits just proud of the wall it hangs on, so the ball reaches it first.
        if (d1 > 0.3 || d1 < 0 || d0 < d1 || Math.abs(side) > P.w / 2) continue;
        const Q = P.to;
        let vn = -(b.vx * P.nx + b.vz * P.nz), vs = b.vx * -P.nz + b.vz * P.nx;
        if (vn <= 0) continue;
        if (P.exit) { const k = Math.max(1, P.exit / Math.max(0.01, Math.hypot(vn, vs))); vn *= k; vs *= k; }
        const from = { x: b.x, y: b.y, z: b.z };
        b.vx = Q.nx * vn - -Q.nz * vs; b.vz = Q.nz * vn - Q.nx * vs;
        b.x = Q.x + Q.nx * 0.42 - -Q.nz * side * 0.8; b.z = Q.z + Q.nz * 0.42 - Q.nx * side * 0.8;
        b.y = Q.y + BALL_R + (from.y - BALL_R - P.y); b.noPortal = S.t + 0.25;
        if (ev) ev.push({ type: 'portal', b, from, x: b.x, y: b.y, z: b.z, color: P.color });
        return;
      }
    }

    tryRails(S, b, ev) {
      for (const R of this.rails) {
        if (R.drop) {
          const v = Math.hypot(b.vx, b.vz), d = Math.hypot(b.x - R.p0[0], b.z - R.p0[2]);
          if (d < R.drop && v < 13 && Math.abs(b.y - R.p0[1]) < 0.35) { this.board(S, b, R, 0, Math.max(2.5, v), ev); return; }
          continue;
        }
        for (let end = 0; end < (R.oneWay ? 1 : 2); end++) {
          const p = end ? R.p1 : R.p0, t = end ? R.t1 : R.t0, sgn = end ? -1 : 1;
          const dx = b.x - p[0], dz = b.z - p[2], along = (dx * t[0] + dz * t[1]) * sgn;
          if (along < 0 || along > 0.4 || Math.abs(dx * -t[1] + dz * t[0]) > R.gate || Math.abs(b.y - p[1]) > 0.35) continue;
          const v = b.vx * t[0] + b.vz * t[1];
          if (v * sgn < 0.4) continue;
          this.board(S, b, R, end ? R.c.len - 0.001 : 0.001, sgn * Math.hypot(b.vx, b.vz), ev);
          return;
        }
      }
    }
    board(S, b, R, s, v, ev) {
      curveAt(R.c, R.c.P, s, tmpA);
      Object.assign(b, { mode: 'rail', rail: R.i, s, rv: v, ox: b.x - tmpA[0], oy: b.y - tmpA[1], oz: b.z - tmpA[2], rest: false, still: 0 });
      if (ev) ev.push({ type: 'rail', kind: R.kind, i: R.i, b, x: b.x, y: b.y, z: b.z, v: Math.abs(v) });
    }

    stepRail(S, b, ev) {
      const R = this.rails[b.rail], c = R.c;
      curveAt(c, c.T, b.s, tmpB);
      b.rv -= this.g * tmpB[1] * DT;
      const fr = 0.35;
      b.rv -= Math.sign(b.rv) * Math.min(Math.abs(b.rv), fr * DT);
      if (R.speed) b.rv += (R.speed - b.rv) * (1 - Math.exp(-4 * DT));
      b.s += b.rv * DT;
      const done = b.s >= c.len ? 1 : b.s <= 0 ? -1 : 0;
      const s = clamp(b.s, 0, c.len);
      curveAt(c, c.P, s, tmpA);
      curveAt(c, c.T, s, tmpB);
      const k = Math.exp(-9 * DT);
      b.ox *= k; b.oy *= k; b.oz *= k;
      b.x = tmpA[0] + b.ox; b.y = tmpA[1] + b.oy; b.z = tmpA[2] + b.oz;
      b.vx = tmpB[0] * b.rv; b.vy = tmpB[1] * b.rv; b.vz = tmpB[2] * b.rv;
      const sp = Math.abs(b.rv);
      if (sp > b.top) b.top = sp;
      if (done) {
        b.mode = 'free'; b.rail = -1; b.noRail = S.t + 0.2; b.vy = Math.max(0, b.vy);
        if (R.drop && done < 0) { b.vx = b.vz = 0; }
        if (ev) ev.push({ type: 'unrail', kind: R.kind, i: R.i, b, back: done < 0, x: b.x, y: b.y, z: b.z, v: sp });
        return;
      }
      if (R.open) {
        // On an open loop the ball stays up only while it presses on the track.
        curveAt(c, c.K, s, tmpC);
        const kap = Math.hypot(tmpC[0], tmpC[1], tmpC[2]);
        if (kap > 1e-4 && b.rv * b.rv * kap + (this.g * tmpC[1]) / kap < 0) {
          b.mode = 'free'; b.rail = -1; b.noRail = S.t + 0.5;
          if (ev) ev.push({ type: 'fall', i: R.i, b, x: b.x, y: b.y, z: b.z, v: sp });
        }
      }
    }

    /** Launch velocity of a cannon at time t; a sweeping cannon swings its aim. */
    cannonAim(C, t) {
      const k = C.sweep ? Math.sin((TAU * t) / C.sweep.period) / C.T : 0;
      return [C.v[0] + (C.sweep ? C.sweep.to[0] * k : 0), C.v[1], C.v[2] + (C.sweep ? C.sweep.to[1] * k : 0)];
    }
    fire(S, b, ev) {
      const C = this.cannons[b.cannon], v = this.cannonAim(C, S.t);
      Object.assign(b, { mode: 'free', x: C.from[0], y: C.from[1], z: C.from[2], vx: v[0], vy: v[1], vz: v[2], cannon: -1, grounded: false, still: 0 });
      if (ev) ev.push({ type: 'fire', b, x: b.x, y: b.y, z: b.z, v: Math.hypot(...C.v) });
    }

    collideBalls(a, b, ev) {
      if (a.mode !== 'free' || b.mode !== 'free') return;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= 4 * BALL_R * BALL_R || d2 < 1e-9) return;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = (2 * BALL_R - d) / 2;
      a.x -= nx * pen; a.z -= nz * pen; b.x += nx * pen; b.z += nz * pen;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
      if (vn >= 0) return;
      const j = (-(1 + 0.88) * vn) / 2;
      a.vx -= j * nx; a.vy -= j * ny; a.vz -= j * nz;
      b.vx += j * nx; b.vy += j * ny; b.vz += j * nz;
      if (ev && -vn > 0.3) ev.push({ type: 'ball', b: a, other: b, x: a.x + nx * BALL_R, y: a.y, z: a.z + nz * BALL_R, v: -vn });
    }

    /** Run a state forward until ball i settles. Mutates S. Returns how it ended. */
    settle(S, i, maxTime, ev) {
      const b = S.balls[i], end = S.t + (maxTime || 20);
      while (S.t < end) {
        this.step(S, ev);
        if (b.mode === 'holed' || b.mode === 'out') return b.mode;
        if (b.mode === 'free' && b.rest) return 'rest';
      }
      return 'timeout';
    }
  }

  /** Join wall pieces that share end points into chains, for smooth meshes. */
  function chain(pieces, out) {
    if (!pieces.length) return;
    const near = (a, b) => Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-3;
    const chains = [];
    let cur = null;
    for (const [a, b] of pieces) {
      if (cur && near(cur[cur.length - 1], a)) cur.push(b);
      else { cur = [a, b]; chains.push(cur); }
    }
    if (chains.length > 1 && near(chains[chains.length - 1][chains[chains.length - 1].length - 1], chains[0][0])) {
      const last = chains.pop();
      chains[0] = last.concat(chains[0].slice(1));
    }
    for (const c of chains) {
      let L = 0;
      for (let i = 1; i < c.length; i++) L += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]);
      if (L < 0.07) continue;
      const closed = c.length > 3 && near(c[0], c[c.length - 1]);
      if (closed) c.pop();
      out.push({ pts: c, closed });
    }
  }

  /** Stroke strength 0..1 to launch speed. Gentle at the bottom for short putts. */
  const powerToSpeed = (p) => 0.7 + (MAX_SPEED - 0.7) * Math.pow(clamp(p, 0, 1), 1.55);
  const speedToPower = (v) => Math.pow(clamp((v - 0.7) / (MAX_SPEED - 0.7), 0, 1), 1 / 1.55);

  Object.assign(MG, {
    World, DT, BALL_R, WALL_R, CUP_R, MAX_SPEED, SURFACES, curve, curveAt, loopPoints, cycle, pose, newPose, flagLevel,
    powerToSpeed, speedToPower,
  });
})(typeof window !== 'undefined' ? window : globalThis);
