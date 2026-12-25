/* Models for everything that stands, swings, rolls or spins on a hole. Each
 * builder matches the collision shape declared in parts.js. A model may carry
 * userData.tick(time, state) for its own small animation and userData.hit()
 * for a reaction when the ball strikes it. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;
  const X = MG.Gfx;
  const { mesh, softBox, lathe, merge, at, rockGeo, TEX } = X;
  const TAU = MG.TAU;

  const cyl = (r0, r1, h, seg) => new T.CylinderGeometry(r0, r1, h, seg || 18);
  const sph = (r, a, b) => new T.SphereGeometry(r, a || 20, b || 14);
  const group = (...kids) => { const g = new T.Group(); for (const k of kids) if (k) g.add(k); return g; };

  /** Slab with an arched tunnel cut through it, extruded along z. */
  function archBlock(w, h, d, gap, archH) {
    const s = new T.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(-gap / 2, 0); s.lineTo(-gap / 2, archH - gap / 2);
    s.absarc(0, archH - gap / 2, gap / 2, Math.PI, 0, true);
    s.lineTo(gap / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0);
    const g = new T.ExtrudeGeometry(s, { depth: d - 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, -d / 2 + 0.04);
    return g;
  }

  // --- landmark buildings ---------------------------------------------------
  const DECOR = {
    windmill(d, M) {
      const g = group(), cream = M.flat('#fff3dc', { roughness: 0.8 }), red = M.flat('#d8402f'), dark = M.flat('#6d4326');
      const archH = 1.02, baseH = 1.65;
      g.add(mesh(archBlock(d.w + 0.1, baseH, d.depth, d.gap, archH), M.mapped('millstone', TEX.stone('#d8c3a0'))));
      const ring = new T.TorusGeometry(d.gap / 2 + 0.06, 0.07, 8, 20, Math.PI);
      for (const s of [1, -1]) g.add(mesh(ring, red, 0, archH - d.gap / 2, (s * d.depth) / 2));
      const tower = new T.CylinderGeometry(0.72, 1.12, 2.1, 8, 1);
      g.add(mesh(tower, cream, 0, baseH + 1.02, 0, { ry: Math.PI / 8 }));
      g.add(mesh(new T.CylinderGeometry(1.16, 1.24, 0.14, 8), dark, 0, baseH + 0.03, 0, { ry: Math.PI / 8 }));
      g.add(mesh(new T.CylinderGeometry(0.78, 0.8, 0.12, 8), dark, 0, baseH + 2.06, 0, { ry: Math.PI / 8 }));
      g.add(mesh(lathe([[0.001, 0.95], [0.12, 0.85], [0.45, 0.45], [0.88, 0]], 16), red, 0, baseH + 2.1, 0));
      g.add(mesh(sph(0.09), M.flat('#ffcf3a', { roughness: 0.3, metalness: 0.5 }), 0, baseH + 3.08, 0));
      const win = M.glow('#ffd98a', 0.7);
      for (const [a, y] of [[0.9, 0.7], [-0.9, 1.3], [Math.PI, 0.9]]) {
        const w = group(mesh(softBox(0.34, 0.42, 0.08, 0.03), dark), mesh(softBox(0.24, 0.32, 0.1, 0.02), win));
        const r = 0.98 - y * 0.17;
        w.position.set(Math.sin(a) * r, baseH + y, Math.cos(a) * r); w.rotation.y = a; g.add(w);
      }
      g.add(mesh(cyl(0.09, 0.09, 1.1, 10), dark, 0, d.hub, d.depth / 2 - 0.2, { rx: Math.PI / 2 }));
      return g;
    },
    satellite(d, M) {
      const g = group(), shell = M.flat('#e8ebff', { roughness: 0.35, metalness: 0.25 }), dark = M.flat('#2b2a52', { roughness: 0.4, metalness: 0.5 });
      g.add(mesh(archBlock(d.w + 0.1, 1.5, d.depth, d.gap, 1.02), shell));
      const ring = new T.TorusGeometry(d.gap / 2 + 0.05, 0.05, 8, 24, Math.PI);
      for (const s of [1, -1]) g.add(mesh(ring, M.glow('#ff3fa4', 2.2), 0, 1.02 - d.gap / 2, (s * (d.depth + 0.04)) / 2));
      g.add(mesh(cyl(0.62, 0.85, 1.5, 20), dark, 0, 2.2, 0), mesh(cyl(0.64, 0.64, 0.12, 20), M.glow('#3ff0ff', 1.8), 0, 2.6, 0));
      const dish = group(mesh(lathe([[0.02, 0], [0.5, 0.1], [0.95, 0.42], [1, 0.42], [0.55, 0.04], [0.02, -0.06]], 28), shell), mesh(cyl(0.03, 0.03, 0.8, 8), dark, 0, 0.4, 0), mesh(sph(0.09), M.glow('#ff3fa4', 2.4), 0, 0.82, 0));
      dish.position.set(0, 3.15, 0); dish.rotation.set(-0.5, 0, 0.3); g.add(dish);
      dish.userData.tick = (t) => { dish.rotation.y = t * 0.4; };
      g.add(mesh(cyl(0.1, 0.1, 1.1, 10), dark, 0, d.hub, d.depth / 2 - 0.2, { rx: Math.PI / 2 }));
      return g;
    },
    gantry(d, M) {
      const g = group(), orbit = M.id === 'orbit';
      const post = orbit ? M.flat('#dfe4ff', { roughness: 0.35 }) : M.wood('#7a4b2a', 1);
      for (const s of [-1, 1]) {
        g.add(mesh(cyl(0.11, 0.14, d.h + 0.9, 10), post, s * d.w, (d.h + 0.1) / 2 - 0.3, 0));
        g.add(mesh(cyl(0.07, 0.07, 1, 8), post, s * (d.w - 0.32), d.h - 0.28, 0, { rz: s * 0.8 }));
      }
      g.add(mesh(cyl(0.11, 0.11, d.w * 2 + 0.6, 10), post, 0, d.h + 0.04, 0, { rz: Math.PI / 2 }));
      if (!orbit) for (const s of [-1, 1]) g.add(mesh(new T.TorusGeometry(0.14, 0.035, 6, 14), M.flat('#d9b98a'), s * 0.32, d.h + 0.04, 0, { ry: Math.PI / 2 }));
      g.position.y = d.y || 0;
      return g;
    },
    rails(d, M) {
      const g = group(), c = d.curve, tie = [], p = [0, 0, 0], tn = [0, 0, 0], n = Math.floor(c.len / 0.42);
      for (let i = 0; i < n; i++) {
        MG.curveAt(c, c.P, (i / n) * c.len, p); MG.curveAt(c, c.T, (i / n) * c.len, tn);
        tie.push([softBox(1, 0.05, 0.17, 0.02), at(p[0], p[1] + 0.012, p[2], 0, Math.atan2(tn[0], tn[2]), 0)]);
      }
      g.add(mesh(merge(tie), M.wood('#7b5230', 1), 0, 0, 0, { noCast: true }));
      for (const s of [-1, 1]) {
        const pts = c.P.slice(0, -1).filter((_, i) => i % 4 === 0).map((q, i) => { const tt = c.T[i * 4]; return new T.Vector3(q[0] - tt[2] * 0.3 * s, q[1] + 0.055, q[2] + tt[0] * 0.3 * s); });
        g.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), pts.length * 2, 0.026, 5, true), M.flat('#cfd6dd', { metalness: 0.85, roughness: 0.3 }), 0, 0, 0, { noCast: true }));
      }
      return g;
    },
    ship(d, M) {
      // Bow, stern rail and rigging around the deck of Gangplank.
      const g = group(), hull = M.wood('#6a3d22', 3), trim = M.flat('#e0b354', { metalness: 0.6, roughness: 0.35 });
      const sail = M.flat('#fff1d6', { side: T.DoubleSide, roughness: 0.95 });
      const sg = new T.PlaneGeometry(3.6, 2.1, 12, 8), p = sg.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 1.8, v = p.getY(i) / 1.05; p.setZ(i, -0.5 * (1 - u * u) * (1 - v * v * 0.6)); p.setX(i, p.getX(i) * (1 - 0.14 * (v * 0.5 + 0.5))); }
      sg.computeVertexNormals();
      g.add(mesh(cyl(0.06, 0.06, 4.2, 8), hull, 0, 4.75, 0.8, { rz: Math.PI / 2 }), mesh(cyl(0.05, 0.05, 3.5, 8), hull, 0, 2.75, 0.8, { rz: Math.PI / 2 }), mesh(sg, sail, 0, 3.72, 0.75));
      const skull = group(mesh(new T.CircleGeometry(0.42, 24), M.flat('#3a2530', { side: T.DoubleSide }), 0, 0, 0));
      skull.position.set(0, 3.78, 0.24); g.add(skull);
      for (const s of [-1, 1]) g.add(mesh(new T.CircleGeometry(0.1, 16), M.flat('#fff1d6', { side: T.DoubleSide }), s * 0.15, 3.82, 0.25));
      g.add(mesh(cyl(0.1, 0.14, 2.2, 10), hull, 0, -0.1, -5.7, { rx: -1.15 }), mesh(sph(0.16), trim, 0, 0.36, -6.7));
      const hs = new T.Shape([[-3.2, 4.1], [3.2, 4.1], [3.7, 1], [3.5, -2.4], [2.1, -5.1], [0, -6], [-2.1, -5.1], [-3.5, -2.4], [-3.7, 1]].map((q) => new T.Vector2(q[0], -q[1])));
      const hg = new T.ExtrudeGeometry(hs, { depth: 0.9, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.14, bevelSegments: 2 });
      hg.rotateX(-Math.PI / 2);
      g.add(mesh(hg, hull, 0, -1.55, 0));
      return g;
    },
  };

  // --- moving and standing bodies --------------------------------------------
  const BODY = {
    house: () => null, // drawn by its decor building

    rotor(B, M) {
      const g = group(), L = B.def.len, w = B.def.bw, orbit = B.def.skin === 'satellite';
      for (let i = 0; i < 4; i++) {
        const blade = group();
        if (orbit) {
          blade.add(mesh(softBox(w, L - 0.35, 0.05, 0.02), M.mapped('solar', TEX.metal('#2b48c9'), { metalness: 0.6, roughness: 0.25 }), 0, L / 2 + 0.17, 0));
          blade.add(mesh(softBox(w + 0.06, 0.05, 0.09, 0.02), M.glow('#3ff0ff', 2), 0, L, 0), mesh(cyl(0.035, 0.035, L, 8), M.flat('#dfe4ff'), 0, L / 2, 0.03));
        } else {
          const sail = i % 2 ? '#fff7e6' : '#e4392f';
          blade.add(mesh(softBox(0.07, L, 0.08, 0.02), M.wood('#8a5a33', 1), 0, L / 2, 0));
          blade.add(mesh(softBox(w - 0.02, L - 0.5, 0.035, 0.015), M.flat(sail, { roughness: 0.9 }), 0, L / 2 + 0.23, 0.01));
          for (let k = 0; k < 5; k++) blade.add(mesh(softBox(w + 0.03, 0.035, 0.06, 0.01), M.wood('#8a5a33', 1), 0, 0.5 + (k * (L - 0.54)) / 4, 0.03));
        }
        blade.rotation.z = (i * Math.PI) / 2; g.add(blade);
      }
      g.add(mesh(cyl(0.17, 0.2, 0.22, 16), orbit ? M.glow('#ff3fa4', 1.8) : M.flat('#ffcf3a', { roughness: 0.35 }), 0, 0, 0.05, { rx: Math.PI / 2 }));
      return g;
    },

    spinner(B, M) {
      const d = B.def, g = group(), neon = M.id === 'orbit';
      const hub = neon ? M.flat('#e8ebff', { roughness: 0.3, metalness: 0.3 }) : M.wood('#8a5a33', 1);
      g.add(mesh(cyl(0.18, 0.24, 0.66, 16), hub, 0, 0.23, 0), mesh(sph(0.19), neon ? M.glow('#ff3fa4', 2) : M.flat('#e4392f', { roughness: 0.4 }), 0, 0.56, 0));
      for (let i = 0; i < d.arms; i++) {
        const a = (i / d.arms) * TAU, arm = group();
        arm.add(mesh(new T.CapsuleGeometry(d.r, d.len - 0.05, 6, 14), neon ? M.glow('#3ff0ff', 1.7) : M.wood('#b0733f', 1), d.len / 2, d.h, 0, { rz: Math.PI / 2 }));
        if (!neon) for (const k of [0.45, 0.8]) arm.add(mesh(cyl(d.r + 0.012, d.r + 0.012, 0.13, 16), M.flat('#fff7e6'), d.len * k, d.h, 0, { rz: Math.PI / 2 }));
        arm.rotation.y = -a; g.add(arm);
      }
      return g;
    },

    slider(B, M) {
      const d = B.def, g = group();
      if (d.skin === 'crab') return crab(d, M);
      if (d.skin === 'ufo') {
        const body = group(
          mesh(lathe([[0.001, 0.02], [0.35, 0.06], [0.62, 0.2], [0.35, 0.32], [0.001, 0.36]], 28), M.flat('#cfd6ff', { metalness: 0.7, roughness: 0.25 })),
          mesh(sph(0.27, 20, 12), M.flat('#7dffcf', { roughness: 0.1, transparent: true, opacity: 0.75 }), 0, 0.34, 0));
        for (let i = 0; i < 8; i++) body.add(mesh(sph(0.045, 8, 6), M.glow(i % 2 ? '#ff3fa4' : '#ffe14d', 2.2), Math.cos((i / 8) * TAU) * 0.52, 0.2, Math.sin((i / 8) * TAU) * 0.52));
        body.scale.set(d.w / 1.24, 1.1, Math.max(0.6, d.d / 1.24)); g.add(body);
        body.userData.tick = (t) => { body.position.y = 0.03 + Math.sin(t * 5) * 0.03; body.rotation.z = Math.sin(t * 2.4) * 0.07; };
        return g;
      }
      if (d.skin === 'boulder') {
        const r = mesh(rockGeo(0.46, 5), M.flat('#564b58', { roughness: 0.95, flatShading: true }), 0, 0.4, 0);
        r.scale.set(d.w / 0.94, 0.95, Math.max(0.8, d.d / 0.94)); g.add(r);
        const vein = mesh(rockGeo(0.44, 6), M.glow('#ff5a1f', 1.6), 0, 0.4, 0); vein.scale.copy(r.scale); g.add(vein);
        let last = null;
        g.userData.tick = () => { const x = g.position.x + g.position.z; if (last !== null) { r.rotation.z -= (x - last) * 2.2; vein.rotation.z = r.rotation.z; } last = x; };
        return g;
      }
      g.add(mesh(softBox(d.w, d.h, d.d, 0.06), M.wood('#b98045', 3), 0, d.h / 2, 0));
      return g;
    },

    pendulum(B, M) {
      const d = B.def, g = group(), L = d.len, y = -L;
      if (d.skin === 'anchor') {
        const iron = M.flat('#4d5563', { metalness: 0.75, roughness: 0.4 }), rope = M.flat('#d9b98a', { roughness: 1 });
        g.add(mesh(cyl(0.05, 0.05, L - 0.85, 8), rope, 0, -(L - 0.85) / 2, 0));
        g.add(mesh(new T.TorusGeometry(0.13, 0.045, 8, 18), iron, 0, y + 0.76, 0), mesh(cyl(0.07, 0.09, 1, 12), iron, 0, y + 0.18, 0));
        g.add(mesh(cyl(0.055, 0.055, 0.62, 10), iron, 0, y + 0.48, 0, { rz: Math.PI / 2 }));
        g.add(mesh(new T.TorusGeometry(0.38, 0.085, 10, 24, Math.PI), iron, 0, y + 0.06, 0, { rz: Math.PI }));
        for (const s of [-1, 1]) g.add(mesh(new T.ConeGeometry(0.15, 0.3, 4), iron, s * 0.4, y + 0.13, 0, { rz: -s * 0.35 }));
      } else {
        g.add(mesh(cyl(0.04, 0.04, L, 8), M.flat('#dfe4ff', { metalness: 0.6, roughness: 0.3 }), 0, y / 2, 0), mesh(sph(d.r), M.glow('#ff3fa4', 1.4), 0, y, 0));
      }
      return g;
    },

    piston(B, M) {
      const d = B.def, g = group(), h = d.h;
      if (d.skin === 'laser') {
        const metal = M.flat('#e8ebff', { roughness: 0.3, metalness: 0.4 });
        for (const s of [-1, 1]) g.add(mesh(softBox(0.18, h, 0.3, 0.05), metal, (s * d.w) / 2, h / 2, 0));
        for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.028, 0.028, d.w - 0.1, 8), M.glow('#ff2f6d', 3), 0, 0.12 + i * 0.18, 0, { rz: Math.PI / 2, noCast: true }));
        return g;
      }
      if (d.skin === 'geyser') {
        g.add(mesh(softBox(d.w, h, d.d, 0.08), M.stone('#4d434f'), 0, h / 2, 0));
        for (let i = 0; i < 3; i++) g.add(mesh(softBox(0.06, h * 0.7, d.d + 0.03, 0.02), M.glow('#ff5a1f', 2), (i - 1) * d.w * 0.3, h / 2, 0, { rz: (i - 1) * 0.2 + 0.1 }));
        return g;
      }
      const stripe = M.mapped('hazard', hazardTex(), { roughness: 0.5, metalness: 0.2 });
      g.add(mesh(softBox(d.w, h, d.d, 0.06), stripe, 0, h / 2, 0), mesh(softBox(d.w + 0.06, 0.1, d.d + 0.06, 0.03), M.glow('#3ff0ff', 1.4), 0, h - 0.02, 0));
      return g;
    },

    gate(B, M) {
      const d = B.def, g = group(), light = new T.MeshStandardMaterial({ color: '#000', emissive: '#ff2f4d', emissiveIntensity: 2.4 });
      g.add(mesh(softBox(d.w, d.h, d.d, 0.05), M.mapped('hazard', hazardTex(), { roughness: 0.5, metalness: 0.2 }), 0, d.h / 2, 0));
      g.add(mesh(softBox(d.w * 0.55, 0.09, d.d + 0.05, 0.03), light, 0, d.h * 0.72, 0));
      g.userData.tick = (t, S) => { light.emissive.set(S && S.flags[B.flag.name] !== undefined ? '#3dff8a' : '#ff2f4d'); };
      return g;
    },

    bumper(B, M) {
      const d = B.def, g = group(), top = group();
      if (M.id === 'orbit') {
        const c = ['#ff3fa4', '#3ff0ff', '#ffe14d', '#8dff5a', '#b06bff'][B.i % 5], ringM = new T.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 1.6 });
        g.add(mesh(cyl(d.r * 0.82, d.r * 0.95, d.h, 24), M.flat('#f4f5ff', { roughness: 0.3 }), 0, d.h / 2, 0));
        g.add(mesh(new T.TorusGeometry(d.r * 0.92, 0.075, 10, 30), ringM, 0, d.h * 0.42, 0, { rx: Math.PI / 2 }));
        top.add(mesh(lathe([[0.001, 0.2], [d.r * 0.6, 0.15], [d.r * 1.02, 0], [d.r * 0.9, -0.06], [0.001, -0.06]], 28), M.flat(c, { roughness: 0.25, emissive: c, emissiveIntensity: 0.35 })));
        top.position.y = d.h; g.add(top);
        g.userData.flash = ringM;
      } else {
        g.add(mesh(cyl(d.r * 0.5, d.r * 0.66, d.h, 18), M.flat('#fff3dc'), 0, d.h / 2, 0));
        top.add(mesh(lathe([[0.001, 0.36], [d.r * 0.55, 0.3], [d.r * 1.05, 0.05], [d.r * 1.08, -0.05], [d.r * 0.5, -0.05]], 26), M.flat('#e4392f', { roughness: 0.4 })));
        for (let i = 0; i < 6; i++) top.add(mesh(sph(0.075, 10, 8), M.flat('#fff7e6'), Math.cos((i / 6) * TAU) * d.r * 0.68, 0.23, Math.sin((i / 6) * TAU) * d.r * 0.68));
        top.position.y = d.h * 0.7; g.add(top);
      }
      let punch = 0;
      g.userData.hit = () => { punch = 1; };
      g.userData.tick = (t, S, dt) => {
        punch = Math.max(0, punch - (dt || 0.016) * 4);
        const k = Math.sin(punch * Math.PI * 2.5) * punch;
        top.scale.set(1 + k * 0.28, 1 - k * 0.35, 1 + k * 0.28);
        if (g.userData.flash) g.userData.flash.emissiveIntensity = 1.6 + punch * 5;
      };
      return g;
    },

    block(B, M) {
      const d = B.def, g = group();
      if (d.skin === 'neonwall') {
        g.add(mesh(softBox(d.w, d.h, d.d, 0.08), M.flat('#e8ebff', { roughness: 0.3 }), 0, d.h / 2, 0), mesh(softBox(d.w * 0.4, 0.05, d.d * 0.94, 0.02), M.glow('#ff3fa4', 2.2), 0, d.h + 0.01, 0));
      } else if (d.skin === 'chest') {
        const wood = M.wood('#8c5427', 3), gold = M.flat('#f0b93a', { metalness: 0.8, roughness: 0.3 });
        g.add(mesh(softBox(d.w, d.h * 0.6, d.d, 0.04), wood, 0, d.h * 0.3, 0));
        const lid = mesh(new T.CylinderGeometry(d.d / 2, d.d / 2, d.w, 18, 1, false, 0, Math.PI), wood, 0, d.h * 0.6, 0); lid.rotation.z = Math.PI / 2; g.add(lid);
        for (const s of [-0.36, 0, 0.36]) g.add(mesh(new T.TorusGeometry(d.d / 2 + 0.005, 0.03, 6, 18, Math.PI), gold, s * d.w, d.h * 0.6, 0, { ry: Math.PI / 2 }));
        g.add(mesh(softBox(0.16, 0.18, 0.06, 0.02), gold, 0, d.h * 0.55, d.d / 2 + 0.01));
      } else g.add(mesh(softBox(d.w, d.h, d.d, 0.05), M.wood('#b98045', 3), 0, d.h / 2, 0));
      return g;
    },

    post(B, M) {
      const d = B.def, g = group(), r = d.r, h = d.h;
      switch (d.skin) {
        case 'mast':
          g.add(mesh(cyl(r * 0.42, r * 0.62, 6.2, 14), M.wood('#8a5a33', 1), 0, 2.6, 0), mesh(cyl(r, r * 1.04, 0.5, 18), M.wood('#5b3a28', 2), 0, 0.2, 0), mesh(new T.TorusGeometry(r, 0.05, 8, 22), M.flat('#e0b354', { metalness: 0.7, roughness: 0.3 }), 0, 0.44, 0, { rx: Math.PI / 2 }));
          break;
        case 'barrel': {
          const b = lathe([[0.001, 0], [r * 0.82, 0], [r, h * 0.5], [r * 0.82, h], [0.001, h]], 20);
          g.add(mesh(b, M.wood('#a4632f', 6), 0, 0, 0));
          for (const y of [0.18, 0.82]) g.add(mesh(new T.TorusGeometry(r * 0.92, 0.03, 6, 22), M.flat('#4d5563', { metalness: 0.7, roughness: 0.4 }), 0, h * y, 0, { rx: Math.PI / 2 }));
          break;
        }
        case 'palm': g.add(palm(M, 3.2, r, B.i)); break;
        case 'rock': g.add(mesh(rockGeo(r * 1.12, B.i + 3), M.flat('#5a4f5c', { roughness: 0.95, flatShading: true }), 0, r * 0.45, 0)); break;
        case 'asteroid': g.add(mesh(rockGeo(r * 1.12, B.i + 9), M.flat('#8f86b8', { roughness: 0.9, flatShading: true }), 0, r * 0.7, 0)); break;
        case 'planetA': case 'planetB': {
          const a = d.skin === 'planetA', p = mesh(sph(r, 32, 24), M.mapped(d.skin, a ? TEX.planet('#ff9a5c', '#ffd08a', '#d9543a', 4) : TEX.planet('#4fc7ff', '#2a6fe0', '#c6fff0', 7), { roughness: 0.7 }), 0, r * 0.75, 0);
          g.add(p);
          if (a) g.add(mesh(new T.RingGeometry(r * 1.25, r * 1.8, 48), M.flat('#ffe0b0', { side: T.DoubleSide, transparent: true, opacity: 0.75 }), 0, r * 0.75, 0, { rx: Math.PI / 2 - 0.35 }));
          g.userData.tick = (t) => { p.rotation.y = t * 0.35; };
          break;
        }
        default: // stump
          g.add(mesh(cyl(r, r * 1.12, h * 0.6, 16), M.wood('#8a5a33', 2), 0, h * 0.24, 0), mesh(cyl(r * 0.96, r * 0.96, 0.03, 16), M.flat('#e9c48d'), 0, h * 0.55, 0));
          g.add(mesh(cyl(r * 0.5, r * 0.5, 0.035, 16), M.flat('#d8ab6c'), 0, h * 0.553, 0));
      }
      return g;
    },

    car(B, M) {
      const g = group(), eng = B.def.engine, steel = M.flat('#39424e', { metalness: 0.6, roughness: 0.4 }), gold = M.flat('#f0b93a', { metalness: 0.7, roughness: 0.3 });
      const red = M.flat('#d8402f', { roughness: 0.35 }), green = M.flat('#2f7f5a', { roughness: 0.4 }), cream = M.flat('#fff3dc');
      // Local forward is -z, the way the track runs.
      g.add(mesh(softBox(0.62, 0.14, 1.16, 0.03), steel, 0, 0.2, 0));
      for (const z of [-0.36, 0.36]) for (const s of [-1, 1]) g.add(mesh(cyl(0.15, 0.15, 0.06, 18), eng ? red : steel, s * 0.33, 0.17, z, { rz: Math.PI / 2 }));
      if (eng) {
        g.add(mesh(cyl(0.25, 0.25, 0.72, 20), green, 0, 0.5, -0.2, { rx: Math.PI / 2 }), mesh(cyl(0.26, 0.26, 0.05, 20), gold, 0, 0.5, -0.55, { rx: Math.PI / 2 }));
        g.add(mesh(cyl(0.12, 0.07, 0.3, 14), steel, 0, 0.84, -0.38), mesh(sph(0.1, 14, 10), gold, 0, 0.75, -0.1));
        g.add(mesh(softBox(0.62, 0.62, 0.42, 0.05), red, 0, 0.58, 0.34), mesh(softBox(0.72, 0.07, 0.54, 0.03), cream, 0, 0.92, 0.34));
        g.add(mesh(softBox(0.4, 0.2, 0.44, 0.02), M.glow('#ffd98a', 0.9), 0, 0.68, 0.34));
        g.add(mesh(new T.ConeGeometry(0.32, 0.26, 4), gold, 0, 0.15, -0.66, { rx: -Math.PI / 2, ry: 0 }), mesh(sph(0.075, 12, 8), M.glow('#fff2b0', 2.4), 0, 0.66, -0.58));
        g.userData.smoke = new T.Vector3(0, 1.05, -0.38);
      } else {
        const c = B.i % 2 ? M.flat('#3676c9', { roughness: 0.4 }) : M.flat('#f0a53a', { roughness: 0.4 });
        g.add(mesh(softBox(0.62, 0.36, 1.02, 0.05), c, 0, 0.45, 0), mesh(softBox(0.66, 0.05, 1.06, 0.02), cream, 0, 0.63, 0));
        for (let i = 0; i < 7; i++) g.add(mesh(sph(0.115, 12, 9), M.flat(['#fff', '#ffe14d', '#ff7ab0', '#fff'][i % 4], { roughness: 0.4 }), ((i % 3) - 1) * 0.18, 0.7 + (i > 5 ? 0.12 : 0), (Math.floor(i / 3) - 0.8) * 0.3));
      }
      return g;
    },
  };

  let hazard;
  function hazardTex() {
    if (hazard) return hazard;
    const c = X.canvas(128, 128, (g, w, h) => {
      g.fillStyle = '#ffd23f'; g.fillRect(0, 0, w, h); g.fillStyle = '#23233a';
      for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 64, h); g.lineTo(i * 64 + 32, h); g.lineTo(i * 64 + 96 + 64, 0); g.lineTo(i * 64 + 128, 0); g.fill(); }
    });
    hazard = new T.CanvasTexture(c); hazard.colorSpace = T.SRGBColorSpace; hazard.wrapS = hazard.wrapT = T.RepeatWrapping;
    return hazard;
  }

  function crab(d, M) {
    const g = group(), sideways = d.d > d.w, body = group(), red = M.flat('#f0553a', { roughness: 0.45 }), pale = M.flat('#ffd2b0', { roughness: 0.6 }), black = M.flat('#20141a', { roughness: 0.2 }), white = M.flat('#ffffff', { roughness: 0.3 });
    const shell = mesh(sph(0.34, 24, 16), red, 0, 0.27, 0); shell.scale.set(1.18, 0.62, 0.82); body.add(shell);
    const belly = mesh(sph(0.3, 18, 12), pale, 0, 0.2, 0.02); belly.scale.set(1.1, 0.5, 0.8); body.add(belly);
    for (const s of [-1, 1]) {
      body.add(mesh(cyl(0.025, 0.03, 0.2, 8), red, s * 0.12, 0.5, 0.12), mesh(sph(0.075, 14, 10), white, s * 0.12, 0.62, 0.13), mesh(sph(0.04, 10, 8), black, s * 0.12, 0.63, 0.19));
      const claw = group(), c = mesh(sph(0.15, 16, 12), red, 0, 0, 0); c.scale.set(0.85, 0.75, 1.1); claw.add(c);
      const pinch = mesh(new T.ConeGeometry(0.07, 0.2, 8), red, 0.05, 0.03, 0.15, { rx: 1.4 }), pinch2 = mesh(new T.ConeGeometry(0.05, 0.17, 8), pale, -0.05, -0.02, 0.15, { rx: 1.4 });
      claw.add(pinch, pinch2); claw.position.set(s * 0.42, 0.24, 0.24); body.add(claw);
      claw.userData.tick = (t) => { claw.rotation.y = s * 0.3 + Math.sin(t * 5 + s) * 0.25; claw.position.y = 0.24 + Math.abs(Math.sin(t * 4 + s)) * 0.06; };
      for (let k = 0; k < 3; k++) {
        const leg = mesh(new T.CapsuleGeometry(0.032, 0.2, 4, 8), red, s * (0.36 + k * 0.02), 0.12, 0.08 - k * 0.14); body.add(leg);
        leg.userData.tick = (t) => { leg.rotation.z = s * (0.9 + Math.sin(t * 16 + k * 2 + s) * 0.35); };
      }
    }
    body.scale.setScalar(1.08);
    if (sideways) body.rotation.y = Math.PI / 2;
    g.add(body);
    return g;
  }

  function palm(M, h, r, seed) {
    const g = group(), q = MG.rng((seed || 0) + 77), lean = q.range(-0.25, 0.25), trunk = [], n = 8;
    let x = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n; x = lean * k * k * h * 0.6;
      trunk.push([new T.CylinderGeometry(r * (0.62 - k * 0.24), r * (0.8 - k * 0.24), h / n + 0.02, 10), at(x, (i + 0.5) * (h / n), 0)]);
    }
    g.add(mesh(merge(trunk), M.wood('#9a6b3f', 6)));
    const leaf = new T.PlaneGeometry(0.5, 1.7, 4, 9), p = leaf.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = (p.getY(i) + 0.85) / 1.7, u = p.getX(i) / 0.25, w = Math.sin(Math.min(1, v * 1.15) * Math.PI) * 0.9 + 0.08;
      p.setXYZ(i, u * 0.25 * w, 0.42 * Math.sin(v * 2.5) - v * v * 0.62 - Math.abs(u) * 0.09, v * 1.55);
    }
    leaf.computeVertexNormals();
    const leaves = [];
    for (let i = 0; i < 9; i++) leaves.push([leaf, at(x, h, 0, i % 2 ? 0.18 : -0.12, (i / 9) * TAU + q.next() * 0.3, 0)]);
    g.add(mesh(merge(leaves), M.flat('#3f9b4a', { side: T.DoubleSide, roughness: 0.8 })));
    for (let i = 0; i < 3; i++) g.add(mesh(sph(0.12, 12, 9), M.flat('#7a4b2a'), x + Math.cos(i * 2.1) * 0.16, h - 0.1, Math.sin(i * 2.1) * 0.16));
    return g;
  }

  /** Set a model from a body pose. */
  function applyPose(obj, B, p) {
    obj.position.set(p.x, p.y, p.z);
    obj.rotation.set(B.axis === 'x' ? p.spin : 0, -p.yaw, B.axis === 'z' ? p.spin : 0, 'YXZ');
  }

  MG.Props = {
    body(B, M) { const make = BODY[B.kind]; return make ? make(B, M) : null; },
    decor(d, M) { const make = DECOR[d.k]; return make ? make(d, M) : null; },
    applyPose, palm, group, cyl, sph, archBlock,
  };
})(typeof window !== 'undefined' ? window : globalThis);
