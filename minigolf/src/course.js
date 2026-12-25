/* Turns a compiled World into the thing you see: turf, borders, hazards, the
 * cup and flag, obstacles, rails and coins. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;
  const G = MG.Geom, X = MG.Gfx, P = MG.Props;
  const { mesh, TEX, patch, skirts, sweepWall, softBox, lathe } = X;
  const { group, cyl, sph } = P;

  const PORTAL_COLORS = [['#ff3fa4', '#5a1a8a'], ['#3dff9a', '#0f6a6a'], ['#ffb13f', '#a8322a']];

  class Course {
    constructor(world, M, o) {
      this.world = world; this.M = M; this.group = new T.Group();
      this.ticks = []; this.floorGroups = []; this.models = []; this.coins = [];
      this.groundY = -0.5;
      this.number = (o && o.number) || 1;
      for (const F of world.floors) this.floor(F);
      this.zones();
      this.bodies();
      for (const r of world.rails) this.loop(r);
      for (const p of world.portals) this.portal(p);
      world.cannons.forEach((c, i) => this.cannon(c, i));
      this.cup(); this.tee();
      for (const c of (o && o.noCoins ? [] : world.hole.coins)) this.coin(c);
    }
    add(obj, tick) {
      this.group.add(obj);
      obj.traverse((n) => { if (n.userData.tick) this.ticks.push(n.userData.tick); });
      if (tick) this.ticks.push(tick);
      return obj;
    }

    // --- floors ---------------------------------------------------------------
    floor(F) {
      const w = this.world, M = this.M, def = F.def, g = new T.Group();
      const H = (x, z) => w.heightAt(F, x, z);
      const cuts = w.pads.filter((z) => z.floor === F.i);
      let top = F.poly;
      for (const z of cuts) top = G.difference(top, z.poly);
      if (w.cup.floor === F.i) top = G.subtract(top, [G.circle(w.cup.x, w.cup.z, w.cupR + 0.015, { n: 40 })]);
      const ao = F.wall ? (x, z) => MG.lerp(0.62, 1, MG.smooth(G.edgeDistance(F.poly, x, z) / 0.55)) : () => 1;
      F.ao = ao;
      const wooden = def.mat === 'plank' || def.mat === 'deck' || def.mat === 'raft';
      const surface = wooden ? M.planks() : M.turf();
      const cell = F.flat ? 0.5 : 0.3;
      const turf = mesh(patch(top, H, { cell, ao, uv: wooden ? 0.42 : 0.5 }), surface, 0, 0, 0, { noCast: F.flat && !F.thin });
      g.add(turf);

      const skirtMat = def.mat === 'stone' ? M.stone() : wooden ? M.wood('#7a4b2a', 3) : M.skirt();
      const bottom = F.thin ? (x, z, h) => h - F.thin : () => this.groundY - 0.4;
      const step = F.flat ? 50 : 0.35;
      g.add(mesh(skirts(F.poly, H, bottom, step), skirtMat));
      if (F.thin) g.add(mesh(patch(F.poly, H, { cell: 1.2, dy: -F.thin, flip: true, uv: 0.4 }), skirtMat, 0, 0, 0, { noCast: true }));

      const wallMat = wooden ? M.wood('#9a6236', 1) : M.wall();
      for (const c of F.walls) {
        const drop = c.inner ? 0.02 : 0.06;
        g.add(mesh(sweepWall(c, H, F.wall, drop, step), wallMat));
        if (M.id === 'orbit') g.add(mesh(sweepWall(c, H, F.wall + 0.022, -(F.wall - 0.05), step, 0.05), M.glow(F.i % 2 ? '#ff3fa4' : '#3ff0ff', 1.7), 0, 0, 0, { noCast: true, noReceive: true }));
      }
      if (F.thin) this.supports(F, H, g);
      if (def.mat === 'raft') this.raftFloats(F, g);
      this.group.add(g);
      this.floorGroups[F.i] = g;
      if (F.move) this.ticks.push(() => g.position.set(F.ox, F.oy, F.oz));
    }

    /** Legs or thrusters that explain why a raised slab stays up. */
    supports(F, H, g) {
      if (F.move) return;
      const M = this.M, pts = [];
      for (const poly of F.poly) {
        const r = X.subdivide(poly[0].slice(0, -1), true, 2.6);
        for (const p of r) if (pts.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 2.1)) pts.push(p);
      }
      const c = [(F.b.x0 + F.b.x1) / 2, (F.b.z0 + F.b.z1) / 2];
      for (const p of pts) {
        // Step in from the edge so the legs stand under the slab.
        const d = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1, x = p[0] + ((c[0] - p[0]) / d) * 0.28, z = p[1] + ((c[1] - p[1]) / d) * 0.28, y = H(x, z) - F.thin;
        if (M.id === 'orbit') {
          if (pts.indexOf(p) % 2) continue;
          g.add(mesh(cyl(0.2, 0.12, 0.3, 14), M.flat('#8c90c8', { metalness: 0.6, roughness: 0.3 }), x, y - 0.12, z), mesh(sph(0.11, 12, 8), M.glow('#3ff0ff', 2.6), x, y - 0.3, z, { noCast: true }));
        } else if (this.world.floors.every((O) => O === F || !this.world.onFloor(O, x, z) || O.i > F.i)) {
          const h = y + 5;
          g.add(mesh(cyl(0.16, 0.2, h, 10), F.def.mat === 'stone' ? M.stone() : M.wood('#6a4226', 1), x, y - h / 2, z));
        }
      }
    }
    raftFloats(F, g) {
      for (const s of [-1, 0, 1]) {
        const w = F.b.x1 - F.b.x0, cx = (F.b.x0 + F.b.x1) / 2, cz = (F.b.z0 + F.b.z1) / 2;
        g.add(mesh(new T.CapsuleGeometry(0.24, w - 0.2, 6, 14), this.M.wood('#6a4226', 1), cx, F.y - 0.42, cz + s * 1.05, { rz: Math.PI / 2 }));
      }
    }

    // --- surfaces --------------------------------------------------------------
    zones() {
      const w = this.world, M = this.M;
      const only = (Z) => {
        let p = G.intersect(Z.poly, w.floors[Z.floor].poly);
        for (const O of w.pads) if (O.floor === Z.floor && O.i > Z.i) p = G.difference(p, O.poly);
        return w.cup.floor === Z.floor ? G.subtract(p, [G.circle(w.cup.x, w.cup.z, w.cupR + 0.015, { n: 40 })]) : p;
      };
      for (const Z of w.fields) if (Z.k === 'well') this.well(Z);
      for (const Z of w.pads) {
        const F = w.floors[Z.floor], H = (x, z) => w.heightAt(F, x, z), poly = only(Z), parent = this.floorGroups[F.i];
        if (!poly.length) continue;
        const ao = F.ao, put = (geo, mat, o) => { const m = mesh(geo, mat, 0, 0, 0, Object.assign({ noCast: true }, o)); parent.add(m); return m; };
        const lined = (kind) => { // texture coordinates that follow the pad's heading
          const [cx, cz] = Z.c, W = Math.min(Z.w, Z.d) || 1;
          return (x, z) => [((x - cx) * -Z.dz + (z - cz) * Z.dx) / Z.w + 0.5, ((x - cx) * Z.dx + (z - cz) * Z.dz) / (kind === 'belt' ? 1.2 : W)];
        };
        switch (Z.k) {
          case 'sand': {
            const dip = (x, z) => H(x, z) - 0.07 * MG.smooth(G.edgeDistance(Z.poly, x, z) / 0.35);
            put(patch(poly, dip, { cell: 0.22, ao, uv: 0.6 }), M.sand());
            break;
          }
          case 'rough': {
            put(patch(poly, H, { cell: 0.4, ao }), M.rough());
            parent.add(this.tufts(Z, H));
            break;
          }
          case 'water': case 'lava': {
            const dy = -0.11, mat = Z.skin === 'void' ? this.voidMat() : Z.k === 'lava' ? M.lava() : M.water({ scale: 0.5 });
            put(patch(poly, H, { cell: 0.5, dy }), mat, { noReceive: Z.k === 'lava' });
            put(skirts(poly, H, (x, z, h) => h + dy - 0.05, 0.4), M.get('rim' + Z.k, () => new T.MeshStandardMaterial({ color: Z.skin === 'void' ? '#1a0b33' : Z.k === 'lava' ? '#3a2226' : '#2a5a40', side: T.DoubleSide, roughness: 0.9 })));
            break;
          }
          case 'boost': case 'conveyor': {
            const belt = Z.k === 'conveyor', tex = (belt ? TEX.belt() : TEX.chevrons('#fff6c9', X.shade(M.theme.accent, 1))).clone();
            tex.needsUpdate = true;
            const mat = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: belt ? 0.25 : M.id === 'meadow' ? 0.35 : 0.9, roughness: 0.5 });
            put(patch(poly, H, { cell: 0.5, uvFn: lined(belt ? 'belt' : 'boost') }), mat);
            const sp = belt ? Z.speed / 1.2 : 1.6;
            this.ticks.push((t) => { tex.offset.y = -((t * sp) % 1); });
            break;
          }
          case 'bounce': {
            const g = group(), y = H(Z.c[0], Z.c[1]);
            const pad = group(mesh(cyl(Z.r * 0.86, Z.r * 0.86, 0.05, 32), M.flat(M.theme.accent, { roughness: 0.4 }), 0, 0, 0), mesh(new T.RingGeometry(Z.r * 0.3, Z.r * 0.55, 32), M.flat('#ffffff', { side: T.DoubleSide }), 0, 0.028, 0, { rx: -Math.PI / 2 }));
            g.add(pad, mesh(new T.TorusGeometry(Z.r * 0.95, 0.07, 10, 36), M.id === 'orbit' ? M.glow('#3ff0ff', 1.8) : M.flat('#fff6e4'), 0, 0.02, 0, { rx: Math.PI / 2 }));
            g.position.set(Z.c[0], y, Z.c[1]); parent.add(g);
            put(patch(poly, H, { cell: 0.5, dy: -0.03 }), M.flat('#23233a'));
            let k = 0; Z.pulse = () => { k = 1; };
            this.ticks.push((t, S, dt) => { k = Math.max(0, k - dt * 2.4); pad.position.y = Math.sin(k * 14) * k * 0.13; });
            break;
          }
          case 'button': {
            const y = H(Z.c[0], Z.c[1]);
            put(patch(poly, H, { cell: 0.5 }), M.flat('#2b2d3d'));
            const lamp = new T.MeshStandardMaterial({ color: '#701020', emissive: '#ff2f4d', emissiveIntensity: 1.3, roughness: 0.35 });
            const cap = mesh(lathe([[0.001, 0.11], [0.2, 0.09], [0.31, 0.02], [0.31, -0.06]], 28), lamp, Z.c[0], y, Z.c[1]);
            parent.add(cap, mesh(new T.TorusGeometry(0.38, 0.045, 8, 32), M.flat('#e8ebff', { metalness: 0.5, roughness: 0.3 }), Z.c[0], y + 0.01, Z.c[1], { rx: Math.PI / 2 }));
            this.ticks.push((t, S) => { const on = MG.flagLevel(S.flags, Z.flag, S.t, Z.hold); cap.position.y = y - 0.1 * on; lamp.emissive.set(on > 0.5 ? '#3dff8a' : '#ff2f4d'); });
            break;
          }
        }
      }
    }
    voidMat() {
      return this.M.get('void', () => new T.MeshBasicMaterial({ color: '#04000d' }));
    }
    tufts(Z, H) {
      const r = MG.rng(Z.i + 5), b = Z.b, spots = [];
      const n = Math.min(520, Math.round((b.x1 - b.x0) * (b.z1 - b.z0) * 120));
      for (let i = 0; i < n; i++) { const x = r.range(b.x0, b.x1), z = r.range(b.z0, b.z1); if (this.world.inZone(Z, x, z) && G.inside(this.world.floors[Z.floor].poly, x, z)) spots.push([x, z]); }
      const im = new T.InstancedMesh(new T.ConeGeometry(0.022, 0.16, 4), this.M.flat(X.shade(this.M.theme.rough, 1.25), { roughness: 1 }), spots.length), m = new T.Matrix4();
      spots.forEach(([x, z], i) => { m.copy(X.at(x, H(x, z) + 0.06, z, r.range(-0.4, 0.4), r.range(0, 6), r.range(-0.4, 0.4), r.range(0.6, 1.3))); im.setMatrixAt(i, m); });
      im.castShadow = false; im.receiveShadow = true;
      return im;
    }
    well(Z) {
      const F = this.world.topAt(Z.c[0], Z.c[1]), hole = Z.skin === 'hole';
      const mat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        uniforms: { t: { value: 0 }, c: { value: new T.Color(hole ? '#b06bff' : Z.skin === 'planet' ? '#4fc7ff' : '#ffb06b') } },
        vertexShader: 'varying vec2 u; void main(){ u = uv*2.-1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `varying vec2 u; uniform float t; uniform vec3 c;
          void main(){ float r=length(u); if(r>1.) discard; float a=atan(u.y,u.x);
            float ring=smoothstep(.86,1.,fract(r*4.+t*.55)); float sw=.5+.5*sin(a*3.+r*9.+t*2.2);
            float k=(ring*.55+sw*.16)*(1.-r)*1.25+smoothstep(.97,1.,r)*.35*smoothstep(1.,.985,r); gl_FragColor=vec4(c*k*1.3,k); }`,
      });
      const m = new T.Mesh(new T.CircleGeometry(Z.r, 64), mat);
      m.rotation.x = -Math.PI / 2; m.position.set(Z.c[0], F.h + 0.02, Z.c[1]);
      this.add(m, (t) => { mat.uniforms.t.value = t; });
      if (hole) {
        const disc = new T.Mesh(new T.RingGeometry(0.7, 1.15, 64, 1), new T.ShaderMaterial({
          transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: mat.uniforms,
          vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
          fragmentShader: 'varying vec3 p; uniform float t; void main(){ float r=length(p.xy), a=atan(p.y,p.x); float k=smoothstep(1.15,.72,r)*(.65+.35*sin(a*4.-t*6.+r*8.)); gl_FragColor=vec4(mix(vec3(1.,.3,.7),vec3(1.,.85,.6),k)*k*1.8,k); }',
        }));
        disc.rotation.x = -Math.PI / 2; disc.position.set(Z.c[0], F.h + 0.035, Z.c[1]); this.add(disc);
      }
    }

    // --- obstacles ---------------------------------------------------------------
    bodies() {
      for (const B of this.world.bodies) {
        const m = P.body(B, this.M);
        if (!m) { this.models[B.i] = null; continue; }
        const hold = new T.Group(); hold.add(m);
        P.applyPose(m, B, B.pose);
        this.models[B.i] = m;
        this.add(hold);
        const p = MG.newPose();
        if (B.moving) this.ticks.push((t, S) => P.applyPose(m, B, MG.pose(B, S.t, S.flags, p)));
      }
      for (const d of this.world.hole.decor) {
        const m = P.decor(d, this.M);
        if (!m) continue;
        const hold = new T.Group(); hold.add(m);
        hold.position.set(d.x || 0, 0, d.z || 0); hold.rotation.y = (-(d.rot || 0) * Math.PI) / 180;
        this.add(hold);
      }
    }
    hit(i) { const m = this.models[i]; if (m && m.userData.hit) m.userData.hit(); }

    // --- rails ---------------------------------------------------------------------
    loop(R) {
      const c = R.c, B = new X.Builder(), M = this.M, half = 0.55, L = [], Q = [], n = c.n;
      const v = (a) => new T.Vector3(a[0], a[1], a[2]);
      for (let i = 0; i <= n; i++) {
        const t = v(c.T[i]), k = v(c.K[MG.clamp(i, 3, n - 3)]).normalize(), side = new T.Vector3().crossVectors(t, k).normalize(), up = new T.Vector3().crossVectors(side, t).normalize();
        const p = v(c.P[i]).addScaledVector(up, -MG.BALL_R - 0.01), s = i * c.ds;
        const a = p.clone().addScaledVector(side, -half), b = p.clone().addScaledVector(side, half);
        B.v(a.x, a.y, a.z, up.x, up.y, up.z, 0, s * 0.5); B.v(b.x, b.y, b.z, up.x, up.y, up.z, 1, s * 0.5);
        if (i) { const q = i * 2; B.quad(q - 2, q - 1, q + 1, q); }
        if (i % 3 === 0 || i === n) { L.push(a.addScaledVector(up, 0.05)); Q.push(b.addScaledVector(up, 0.05)); }
      }
      const orbit = M.id === 'orbit';
      const deck = orbit ? M.flat('#3a46b8', { side: T.DoubleSide, roughness: 0.35, transparent: true, opacity: 0.82 }) : M.flat('#e4392f', { side: T.DoubleSide, roughness: 0.4 });
      const g = group(mesh(B.build(), deck));
      const rail = orbit ? M.glow('#3ff0ff', 1.8) : M.flat('#fff5e1', { roughness: 0.4 });
      for (const pts of [L, Q]) g.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), pts.length * 3, 0.055, 8), rail));
      // A frame each side holds the loop up.
      const mid = v(c.P[n >> 1]), pole = orbit ? M.flat('#dfe4ff', { metalness: 0.4, roughness: 0.3 }) : M.wood('#8a5a33', 1);
      for (const s of [-1, 1]) {
        const t = v(c.T[n >> 1]), side = new T.Vector3(-t.z, 0, t.x).normalize().multiplyScalar(s * (half + 0.17));
        const y0 = this.world.topAt(mid.x, mid.z).h - 0.4;
        g.add(mesh(cyl(0.07, 0.09, mid.y - y0 + 0.2, 10), pole, mid.x + side.x, (mid.y + y0) / 2 + 0.05, mid.z + side.z));
      }
      this.add(g);
    }
    // --- portals and cannons ----------------------------------------------------------
    portal(p) {
      const [c1, c2] = PORTAL_COLORS[p.color % 3], h = 0.6;
      const mat = new T.ShaderMaterial({
        transparent: true, side: T.DoubleSide, uniforms: { t: { value: 0 }, a: { value: new T.Color(c1) }, b: { value: new T.Color(c2) }, open: { value: p.open ? 1 : 0.35 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv*2.-1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `varying vec2 u; uniform float t, open; uniform vec3 a, b;
          void main(){ float r=length(u), g=atan(u.y,u.x); float s=sin(g*3.+r*10.-t*4.*open)*.5+.5; float s2=sin(g*5.-r*14.+t*3.)*.5+.5;
            vec3 c=mix(b,a,s*.7+s2*.3*r); c+=a*smoothstep(.35,0.,r)*1.4*open; gl_FragColor=vec4(c*(.7+open*.9),.94); }`,
      });
      const g = group(), disc = new T.Mesh(new T.CircleGeometry(1, 40), mat), rim = mesh(new T.TorusGeometry(1, 0.1, 12, 44), this.M.glow(c1, 2), 0, 0, 0, { noCast: true });
      for (const m of [disc, rim]) m.scale.set(p.w / 2, h, 1);
      const base = mesh(softBox(p.w + 0.35, 0.16, 0.42, 0.06), this.M.flat('#e8ebff', { roughness: 0.3, metalness: 0.3 }), 0, -h + 0.06, 0);
      g.add(disc, rim, base);
      g.position.set(p.x + p.nx * 0.1, p.y + h - 0.06, p.z + p.nz * 0.1); g.rotation.y = Math.atan2(p.nx, p.nz);
      this.add(g, (t) => { mat.uniforms.t.value = t; rim.scale.set((p.w / 2) * (1 + Math.sin(t * 3 + p.x) * 0.02), h * (1 + Math.cos(t * 3 + p.x) * 0.02), 1); });
    }
    cannon(C, i) {
      const M = this.M, orbit = M.id === 'orbit', iron = orbit ? M.flat('#e8ebff', { metalness: 0.4, roughness: 0.25 }) : M.flat('#3f4550', { metalness: 0.75, roughness: 0.35 }), trim = orbit ? M.glow('#ff3fa4', 1.8) : M.flat('#e0b354', { metalness: 0.75, roughness: 0.3 });
      const g = group(), yaw = group(), barrel = group();
      const hatch = mesh(new T.CircleGeometry(C.r + 0.06, 32), M.flat('#15131c'), 0, 0.012, 0, { rx: -Math.PI / 2, noCast: true });
      g.add(hatch, mesh(new T.TorusGeometry(C.r + 0.06, 0.05, 8, 36), trim, 0, 0.02, 0, { rx: Math.PI / 2 }));
      for (const s of [-1, 1]) {
        yaw.add(mesh(softBox(0.14, 0.95, 0.7, 0.05), orbit ? M.flat('#8c90c8', { metalness: 0.5, roughness: 0.3 }) : M.wood('#7a4b2a', 2), s * 0.52, 0.46, 0.05));
        yaw.add(mesh(cyl(0.3, 0.3, 0.1, 22), orbit ? trim : M.wood('#5b3a28', 2), s * 0.66, 0.3, 0.05, { rz: Math.PI / 2 }), mesh(cyl(0.09, 0.09, 0.14, 12), trim, s * 0.69, 0.3, 0.05, { rz: Math.PI / 2 }));
      }
      // The barrel points along -z before it is aimed.
      const tubeG = lathe([[0.001, -0.62], [0.26, -0.55], [0.36, -0.3], [0.33, 0.1], [0.27, 0.85], [0.33, 0.88], [0.33, 1.02], [0.2, 1.02], [0.2, 0.3], [0.001, 0.3]], 26);
      tubeG.rotateX(-Math.PI / 2);
      barrel.add(mesh(tubeG, iron), mesh(new T.TorusGeometry(0.345, 0.035, 8, 28), trim, 0, 0, -0.05), mesh(sph(0.1), trim, 0, 0, 0.68));
      barrel.position.y = 0.9; yaw.add(barrel); g.add(yaw);
      g.position.set(C.x, C.y - MG.BALL_R, C.z);
      let kick = 0; C.recoil = () => { kick = 1; };
      this.add(g, (t, S, dt) => {
        const v = this.world.cannonAim(C, S.t);
        yaw.rotation.y = Math.atan2(-v[0], -v[2]);
        barrel.rotation.x = Math.atan2(v[1], Math.hypot(v[0], v[2]));
        kick = Math.max(0, kick - dt * 2.5);
        barrel.position.z = kick * 0.3;
        const held = S.balls.find((b) => b.mode === 'held' && b.cannon === i);
        const puff = held ? 1 + Math.sin(t * 40) * 0.03 : 1;
        barrel.scale.set(puff, puff, 1);
      });
    }

    // --- cup, tee, coins -----------------------------------------------------------------
    cup() {
      const { x, y, z } = this.world.cup, R = this.world.cupR, M = this.M, g = group();
      const inner = new T.MeshStandardMaterial({ color: M.id === 'orbit' ? '#2a2266' : '#e9e2d2', side: T.BackSide, roughness: 0.8, vertexColors: false });
      g.add(mesh(new T.CylinderGeometry(R, R, 0.55, 40, 1, true), inner, 0, -0.275, 0, { noCast: true }), mesh(new T.CircleGeometry(R, 32), M.flat('#1c1a1a'), 0, -0.55, 0, { rx: -Math.PI / 2, noCast: true }));
      g.add(mesh(new T.TorusGeometry(R + 0.012, 0.022, 8, 48), M.id === 'orbit' ? M.glow('#ffffff', 1.6) : M.flat('#ffffff', { roughness: 0.4 }), 0, 0.004, 0, { rx: Math.PI / 2, noCast: true }));
      const flag = group(), cloth = new T.PlaneGeometry(0.92, 0.58, 12, 4), base = cloth.attributes.position.clone();
      const cm = new T.MeshStandardMaterial({ map: TEX.flag(String(this.number), M.theme.accent), side: T.DoubleSide, roughness: 0.85, emissive: M.theme.accent, emissiveIntensity: M.id === 'orbit' ? 0.35 : 0.06 });
      const cl = mesh(cloth, cm, 0.48, 1.98, 0);
      flag.add(mesh(cyl(0.028, 0.032, 2.75, 10), M.flat('#ffffff', { roughness: 0.35 }), 0, 0.92, 0), mesh(sph(0.055, 14, 10), M.flat('#ffcf3a', { metalness: 0.5, roughness: 0.3 }), 0, 2.31, 0), cl);
      g.add(flag); g.position.set(x, y, z);
      this.flag = { lift: 0, want: 0 };
      this.add(g, (t, S, dt) => {
        const p = cloth.attributes.position;
        for (let i = 0; i < p.count; i++) { const u = base.getX(i) / 0.92 + 0.5; p.setZ(i, Math.sin(t * 5 - u * 6) * 0.075 * u); p.setY(i, base.getY(i) - u * 0.05 + Math.sin(t * 3.4 - u * 4) * 0.018 * u); }
        p.needsUpdate = true;
        this.flag.lift += (this.flag.want - this.flag.lift) * MG.damp(6, dt);
        flag.position.y = this.flag.lift * 1.5;
      });
    }
    tee() {
      const { x, y, z } = this.world.tee, M = this.M;
      const mat = M.get('teeMat', () => new T.MeshStandardMaterial({ color: M.id === 'orbit' ? '#0d1030' : '#22503a', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      const s = new T.Shape(), w = 0.52, h = 0.4, r = 0.14;
      s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
      this.add(mesh(new T.ShapeGeometry(s), mat, x, y + 0.008, z, { rx: -Math.PI / 2, noCast: true }));
      for (const k of [-1, 1]) this.add(mesh(sph(0.075, 16, 12), M.flat(M.theme.accent, { roughness: 0.35 }), x + k * 0.72, y + 0.06, z));
    }
    coin(c) {
      const y = (c[2] !== undefined ? c[2] : this.world.topAt(c[0], c[1]).h) + 0.36;
      const M = this.M, gold = M.flat('#ffc52e', { metalness: 0.85, roughness: 0.22, emissive: '#ff9a00', emissiveIntensity: 0.28 });
      const face = cyl(0.2, 0.2, 0.05, 28); face.rotateX(Math.PI / 2);
      const star = new T.Shape();
      for (let i = 0; i < 10; i++) { const a = (i / 10) * MG.TAU + Math.PI / 2, r = i % 2 ? 0.055 : 0.125; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      const sg = new T.ExtrudeGeometry(star, { depth: 0.074, bevelEnabled: false }); sg.translate(0, 0, -0.037);
      const g = group(mesh(face, gold), mesh(new T.TorusGeometry(0.2, 0.03, 8, 30), gold), mesh(sg, M.flat('#fff0b0', { metalness: 0.6, roughness: 0.25, emissive: '#ffb300', emissiveIntensity: 0.4 })));
      const item = { x: c[0], y, z: c[1], got: false, gone: 0, g };
      this.coins.push(item);
      g.position.set(c[0], y, c[1]);
      this.add(g, (t, S, dt) => {
        g.rotation.y = t * 2.4 + c[0];
        g.position.y = y + Math.sin(t * 2.2 + c[1]) * 0.05;
        if (item.got) { item.gone = Math.min(1, item.gone + dt * 2.6); g.position.y = y + item.gone * 1.1; g.rotation.y = t * 14; g.scale.setScalar(Math.max(0.001, 1 - item.gone * item.gone)); g.visible = item.gone < 1; }
      });
    }

    /** t: display time, S: physics state (obstacles follow S.t), dt: frame time */
    update(t, S, dt) { for (const f of this.ticks) f(t, S, dt); }
  }

  MG.Course = Course;
})(typeof window !== 'undefined' ? window : globalThis);
