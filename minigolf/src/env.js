/* The world around a hole: sky, light, terrain and scenery for each theme. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;
  const G = MG.Geom, X = MG.Gfx, P = MG.Props;
  const { mesh, merge, at, rockGeo, TEX } = X;
  const { cyl, sph, group } = P;

  const SKY_FRAG = `
    varying vec3 d; uniform vec3 top, mid, low, sun, sunDir; uniform float t; uniform int mode;
    float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
    float n(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.02+11.3; a*=.5; } return s; }
    void main(){
      vec3 v=normalize(d); float y=v.y;
      vec3 c=mix(low,mid,smoothstep(-.02,.24,y)); c=mix(c,top,smoothstep(.18,.85,y));
      float s=max(0.,dot(v,normalize(sunDir)));
      if(mode==0){ c+=sun*(pow(s,900.)*4.+pow(s,24.)*.22); }
      if(mode==1){
        c+=sun*(smoothstep(.9965,.9975,s)*2.6+pow(s,14.)*.4+pow(s,120.)*.5);
        float b=fbm(vec3(v.x*3.2/(y+.32),y*16.,v.z*3.2/(y+.32))); float band=smoothstep(.5,.72,b)*smoothstep(.0,.1,y)*smoothstep(.62,.2,y);
        c=mix(c,mix(vec3(1.,.62,.5),vec3(.42,.22,.45),smoothstep(.05,.45,y)),band*.75);
      }
      if(mode==2){
        vec3 p=v*3.; float a=fbm(p+fbm(p*1.7)); float b=fbm(p*1.4+9.);
        c+=vec3(.42,.08,.55)*smoothstep(.48,.85,a)*.9+vec3(.04,.32,.55)*smoothstep(.5,.9,b)*.8;
        for(int i=0;i<2;i++){ float q=i==0?90.:46.; vec3 g=v*q, k=floor(g); float r=h(k+float(i)*17.);
          if(r>.985){ float e=length(fract(g)-.5); float tw=.65+.35*sin(t*(1.+r*3.)+r*90.); c+=mix(vec3(.75,.85,1.),vec3(1.,.86,.7),h(k+3.))*smoothstep(.3,.0,e)*tw*(i==0?1.3:2.); } }
      }
      gl_FragColor=vec4(max(c,0.),1.); }`;

  function skyMesh(M, radius) {
    const th = M.theme, col = (c) => new T.Color(c);
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: col(th.sky[0]) }, mid: { value: col(th.sky[1]) }, low: { value: col(th.sky[2]) }, sun: { value: col(th.sun) }, sunDir: { value: new T.Vector3(...th.sunDir) }, t: { value: 0 }, mode: { value: M.id === 'meadow' ? 0 : M.id === 'cove' ? 1 : 2 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: SKY_FRAG,
    });
    const m = new T.Mesh(new T.SphereGeometry(radius, 48, 32), mat);
    m.frustumCulled = false; m.renderOrder = -10;
    return m;
  }

  class Env {
    constructor(world, M, renderer, quality) {
      this.world = world; this.M = M; this.group = new T.Group(); this.ticks = []; this.q = quality;
      this.seed = MG.hash(world.hole.name || 'hole');
      const b = this.bounds = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
      for (const F of world.floors) {
        const e = F.move ? F.move.to : [0, 0, 0];
        b.x0 = Math.min(b.x0, F.b.x0, F.b.x0 + e[0]); b.x1 = Math.max(b.x1, F.b.x1, F.b.x1 + e[0]);
        b.z0 = Math.min(b.z0, F.b.z0, F.b.z0 + e[2]); b.z1 = Math.max(b.z1, F.b.z1, F.b.z1 + e[2]);
      }
      this.cx = (b.x0 + b.x1) / 2; this.cz = (b.z0 + b.z1) / 2;
      this.span = Math.max(b.x1 - b.x0, b.z1 - b.z0);

      this.sky = skyMesh(M, 300);
      this.group.add(this.sky);
      this.reflections(renderer);
      this.light();
      ({ meadow: () => this.meadow(), cove: () => this.cove(), orbit: () => this.orbit() })[M.id]();
    }

    /** Image-based light from the sky itself, so balls and water reflect it. */
    reflections(renderer) {
      const s = new T.Scene(), sky = skyMesh(this.M, 50); s.add(sky);
      const floor = new T.Mesh(new T.SphereGeometry(48, 24, 12, 0, MG.TAU, Math.PI * 0.53, Math.PI * 0.47), new T.MeshBasicMaterial({ color: this.M.theme.hemi[1], side: T.BackSide }));
      s.add(floor);
      const gen = new T.PMREMGenerator(renderer);
      this.rt = gen.fromScene(s, 0.02);
      this.environment = this.rt.texture;
      gen.dispose(); for (const m of [sky, floor]) { m.geometry.dispose(); m.material.dispose(); }
    }

    light() {
      const th = this.M.theme, g = this.group;
      const sun = this.sun = new T.DirectionalLight(th.sun, th.sunPower);
      const d = new T.Vector3(...th.sunDir).normalize();
      sun.position.set(this.cx + d.x * 60, d.y * 60, this.cz + d.z * 60);
      sun.target.position.set(this.cx, 0, this.cz);
      sun.castShadow = true;
      const s = sun.shadow, r = this.span / 2 + 5;
      s.mapSize.set(this.q === 'low' ? 1024 : 2048, this.q === 'low' ? 1024 : 2048);
      Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 5, far: 130 });
      s.bias = -0.0004; s.normalBias = 0.025; s.radius = 3;
      g.add(sun, sun.target, new T.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]));
    }

    /** Distance from the nearest floor (0 when on it). */
    clear(x, z) {
      let best = Infinity;
      for (const F of this.world.floors) {
        if (this.world.onFloor(F, x, z)) return 0;
        best = Math.min(best, G.edgeDistance(F.poly, x, z));
        if (F.move) best = Math.min(best, G.edgeDistance(F.poly, x - F.move.to[0], z - F.move.to[2]), G.edgeDistance(F.poly, x - F.move.to[0] / 2, z - F.move.to[2] / 2));
      }
      for (const B of this.world.bodies) if (B.track) for (let i = 0; i < B.curve.P.length; i += 10) best = Math.min(best, Math.hypot(x - B.curve.P[i][0], z - B.curve.P[i][2]) - 0.4);
      return best;
    }

    /** Scatter points between two distances from the course. */
    scatter(n, near, far, r, gap) {
      const out = [], pad = far;
      for (let i = 0; i < n * 14 && out.length < n; i++) {
        const x = r.range(this.bounds.x0 - pad, this.bounds.x1 + pad), z = r.range(this.bounds.z0 - pad, this.bounds.z1 + pad), d = this.clear(x, z);
        if (d < near || d > far) continue;
        if (gap && out.some((p) => Math.hypot(p[0] - x, p[1] - z) < gap)) continue;
        out.push([x, z, d]);
      }
      return out;
    }
    instances(geo, mat, list, o) {
      if (!list.length) return null;
      const im = new T.InstancedMesh(geo, mat, list.length), c = new T.Color();
      list.forEach((e, i) => { im.setMatrixAt(i, e.m); if (e.c) im.setColorAt(i, c.set(e.c)); });
      im.castShadow = !(o && o.noCast); im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
      return im;
    }

    /** Rolling ground that stays flat and low under the course. */
    terrain(level, height, mat, size, seg) {
      const geo = new T.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position, uv = geo.attributes.uv;
      const f = (x, z) => level + height(x, z, this.clear(x, z));
      for (let i = 0; i < p.count; i++) {
        // Pack vertices towards the middle, where the camera is.
        const u = p.getX(i) / (size / 2), v = p.getZ(i) / (size / 2), k = (q) => (0.3 * q + 0.7 * q * q * q) * (size / 2);
        const x = this.cx + k(u), z = this.cz + k(v);
        p.setXYZ(i, x, f(x, z), z); uv.setXY(i, x * 0.12, z * 0.12);
      }
      geo.computeVertexNormals();
      const m = mesh(geo, mat, 0, 0, 0, { noCast: true });
      this.group.add(m);
      this.heightAt = f;
      return m;
    }

    // --- Clover Hollow -----------------------------------------------------------
    meadow() {
      const M = this.M, th = M.theme, r = MG.rng(this.seed), S = this.scatter.bind(this);
      const swell = (x, z) => Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.093) * 1.2 + Math.sin(x * 0.047 - z * 0.061) * 1.9;
      this.terrain(-0.5, (x, z, d) => {
        const k = MG.smooth((d - 1.5) / 15);
        return k * (1.1 + swell(x, z)) + MG.smooth((d - 26) / 40) * 7 * (0.6 + 0.4 * Math.sin(x * 0.05) * Math.cos(z * 0.06));
      }, M.mapped('ground', TEX.ground(th.ground), { roughness: 1, envMapIntensity: 0.25 }), 190, this.q === 'low' ? 70 : 110);
      const H = this.heightAt;

      // Trees: three silhouettes sharing one trunk.
      const spots = S(this.q === 'low' ? 34 : 62, 5, 36, r, 2.3), trunks = [], round = [], cone = [], tall = [];
      const greens = ['#4f9a4c', '#66ab52', '#3f8748', '#86b858', '#e8a93c'];
      for (const [x, z] of spots) {
        const y = H(x, z), s = r.range(0.85, 1.6), c = r.chance(0.07) ? greens[4] : r.pick(greens.slice(0, 4)), a = r.next() * 6;
        trunks.push({ m: at(x, y + 0.55 * s, z, 0, a, r.range(-0.05, 0.05), s) });
        (r.chance(0.45) ? round : r.chance(0.55) ? cone : tall).push({ m: at(x, y, z, 0, a, 0, s), c });
      }
      const leaf = M.flat('#ffffff', { roughness: 0.95, flatShading: true });
      this.instances(new T.CylinderGeometry(0.12, 0.19, 1.3, 7), M.flat('#8a5a3a', { roughness: 1 }), trunks);
      this.instances(merge([[rockGeo(0.95, 3), at(0, 1.85, 0)], [rockGeo(0.66, 4), at(0.52, 1.5, 0.3)], [rockGeo(0.6, 6), at(-0.5, 1.62, -0.2)], [rockGeo(0.56, 8), at(0.05, 2.45, 0.05)]]), leaf, round);
      this.instances(merge([[new T.ConeGeometry(1.02, 1.3, 9), at(0, 1.35, 0)], [new T.ConeGeometry(0.8, 1.15, 9), at(0, 2.05, 0)], [new T.ConeGeometry(0.52, 1, 9), at(0, 2.75, 0)]]), leaf, cone);
      this.instances(merge([[new T.SphereGeometry(0.62, 9, 9), at(0, 2.1, 0, 0, 0, 0, new T.Vector3(1, 2.05, 1))]]), leaf, tall);

      // Low growth close to the borders.
      const bush = S(46, 0.7, 7, r, 0.8).map(([x, z]) => ({ m: at(x, H(x, z) + 0.12, z, 0, r.next() * 6, 0, r.range(0.3, 0.62)), c: r.pick(greens.slice(0, 4)) }));
      this.instances(merge([[rockGeo(0.8, 12, 0.8), at(0, 0, 0)], [rockGeo(0.55, 14, 0.85), at(0.6, -0.05, 0.2)]]), leaf, bush);
      this.instances(rockGeo(0.4, 21, 0.7), M.flat('#ffffff', { roughness: 0.95, flatShading: true }), S(20, 0.6, 11, r, 1.2).map(([x, z]) => ({ m: at(x, H(x, z) + 0.05, z, r.next(), r.next() * 6, 0, r.range(0.5, 1.4)), c: r.pick(['#b9b4a6', '#a8a294', '#cbc5b4']) })));
      const flowers = S(this.q === 'low' ? 120 : 300, 0.35, 8, r).map(([x, z]) => ({ x, z, y: H(x, z), s: r.range(0.75, 1.35), c: r.pick(['#ffffff', '#ffd84a', '#ff7ab0', '#ff5a4a', '#b58cff']) }));
      this.instances(new T.CylinderGeometry(0.012, 0.016, 0.26, 4), M.flat('#4e9e3f'), flowers.map((f) => ({ m: at(f.x, f.y + 0.12, f.z, 0, 0, 0, f.s) })), { noCast: true });
      this.instances(merge([[new T.SphereGeometry(0.075, 8, 6), at(0, 0, 0, 0, 0, 0, new T.Vector3(1, 0.5, 1))]]), M.flat('#ffffff', { roughness: 0.7 }), flowers.map((f) => ({ m: at(f.x, f.y + 0.26 * f.s, f.z, 0, 0, 0, f.s), c: f.c })), { noCast: true });
      const blade = new T.ConeGeometry(0.035, 0.34, 3); blade.translate(0, 0.15, 0);
      const tuft = merge([[blade, at(0, 0, 0, 0.1, 0, 0.12)], [blade, at(0.05, 0, 0.03, -0.25, 1, -0.2)], [blade, at(-0.05, 0, 0.02, 0.2, 2, 0.35)]]);
      this.instances(tuft, M.flat('#ffffff', { roughness: 1 }), S(this.q === 'low' ? 200 : 620, 0.2, 9, r).map(([x, z]) => ({ m: at(x, H(x, z), z, 0, r.next() * 6, 0, r.range(0.7, 1.5)), c: r.pick(['#7aa84a', '#8dba58', '#6b9a42']) })), { noCast: true });

      this.fence(r); this.clouds(r, '#ffffff', 11, 26, 46);
    }

    /** White pickets on an arc behind the green. */
    fence(r) {
      const picks = [], railsG = [], M = this.M, c = this.world.cup, H = this.heightAt;
      const away = Math.atan2(c.z - this.world.tee.z, c.x - this.world.tee.x), R = 7.5;
      let last = null;
      for (let i = -13; i <= 13; i++) {
        const a = away + i * 0.075, x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R, y = H(x, z);
        if (this.clear(x, z) < 0.7) { last = null; continue; }
        picks.push({ m: at(x, y + 0.36, z, 0, -a, r.range(-0.03, 0.03)) });
        if (last) for (const h of [0.24, 0.52]) {
          const mx = (x + last[0]) / 2, mz = (z + last[1]) / 2, my = (y + last[2]) / 2, L = Math.hypot(x - last[0], z - last[1]);
          railsG.push([new T.BoxGeometry(L + 0.04, 0.07, 0.04), at(mx, my + h, mz, 0, -Math.atan2(z - last[1], x - last[0]), Math.atan2(y - last[2], L))]);
        }
        last = [x, z, y];
      }
      if (picks.length < 12) return; // a stray post or two looks like a mistake
      const pk = merge([[new T.BoxGeometry(0.05, 0.72, 0.13), at(0, 0, 0)], [new T.ConeGeometry(0.092, 0.12, 4), at(0, 0.42, 0, 0, Math.PI / 4, 0, new T.Vector3(0.55, 1, 1))]]);
      this.instances(pk, M.flat('#fffaf0', { roughness: 0.7 }), picks);
      if (railsG.length) this.group.add(mesh(merge(railsG), M.flat('#fffaf0', { roughness: 0.7 })));
    }

    clouds(r, color, n, y0, y1) {
      const puff = [], mat = new T.MeshStandardMaterial({ color, roughness: 1, emissive: color, emissiveIntensity: 0.25, fog: false, envMapIntensity: 0.4 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * MG.TAU + r.range(-0.2, 0.2), d = r.range(75, 125), x = this.cx + Math.cos(a) * d, z = this.cz + Math.sin(a) * d, y = r.range(y0, y1), s = r.range(3.5, 7);
        for (let k = 0; k < 6; k++) puff.push({ m: at(x + r.range(-1.7, 1.7) * s, y + r.range(-0.16, 0.34) * s, z + r.range(-0.6, 0.6) * s, 0, 0, 0, new T.Vector3(1.25, 0.72, 1).multiplyScalar(s * r.range(0.55, 1))) });
      }
      const im = new T.InstancedMesh(new T.SphereGeometry(1, 14, 10), mat, puff.length);
      puff.forEach((e, i) => im.setMatrixAt(i, e.m));
      im.frustumCulled = false;
      const g = new T.Group(); g.position.set(this.cx, 0, this.cz); im.position.set(-this.cx, 0, -this.cz); g.add(im);
      this.group.add(g);
      this.ticks.push((t) => { g.rotation.y = t * 0.004; });
    }

    // --- Cinder Cove ----------------------------------------------------------------
    cove() {
      const M = this.M, r = MG.rng(this.seed), kind = this.world.abyss;
      const sea = -1.25;
      this.volcano(r);
      if (kind === 'lava') {
        const lava = new T.PlaneGeometry(130, 130); lava.rotateX(-Math.PI / 2);
        const m = mesh(lava, M.lava(), this.cx, this.world.killY - 0.05, this.cz, { noCast: true, noReceive: true });
        this.group.add(m);
        const basin = this.terrain(this.world.killY - 1.2, (x, z, d) => MG.smooth((d - 4.2) / 6) * (2.6 + Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.9) + MG.smooth((d - 14) / 22) * 7, M.mapped('basalt', TEX.ground(['#51444f', '#453a45', '#61525c']), { roughness: 1, flatShading: true }), 150, 90);
        basin.castShadow = false;
        const H = this.heightAt;
        this.instances(rockGeo(0.7, 31, 1.1), M.flat('#ffffff', { roughness: 0.95, flatShading: true }), this.scatter(60, 1.2, 14, r, 1.3).map(([x, z, d]) => ({ m: at(x, Math.max(H(x, z), this.world.killY - 0.1), z, r.next(), r.next() * 6, r.next(), r.range(0.35, 1.3) * (d < 3 ? 0.6 : 1)), c: r.pick(['#4d4250', '#5c4f5e', '#40363f']) })));
        this.instances(new T.ConeGeometry(0.6, 3.4, 6), M.flat('#ffffff', { roughness: 0.95, flatShading: true }), this.scatter(26, 4.5, 20, r, 2).map(([x, z]) => ({ m: at(x, H(x, z) + 0.9, z, r.range(-0.15, 0.15), r.next() * 6, r.range(-0.15, 0.15), r.range(0.7, 1.9)), c: r.pick(['#4d4250', '#5c4f5e', '#40363f']) })));
        const glow = new T.PointLight('#ff6a24', 45, 40, 1.6); glow.position.set(this.cx, this.world.killY + 1.5, this.cz); this.group.add(glow);
        this.ticks.push((t) => { glow.intensity = 45 + Math.sin(t * 2.1) * 8 + Math.sin(t * 5.3) * 5; });
        this.embers = true;
        return;
      }
      const water = new T.PlaneGeometry(420, 420, 1, 1); water.rotateX(-Math.PI / 2);
      const uv = water.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 34, uv.getY(i) * 34);
      this.group.add(mesh(water, M.water({ scale: 1, bump: 0.3, rough: 0.24 }), this.cx, sea, this.cz, { noCast: true }));
      const beach = kind === 'sand';
      const isle = (x, z, d) => (beach
        ? -MG.smooth((d - 6) / 12) * 2.6 + MG.smooth((d - 1) / 5) * 0.25 * (1 + Math.sin(x * 0.8) * Math.cos(z * 0.7))
        : -2.4 + MG.smooth((d - 7) / 5) * (1.4 + 1.9 * Math.sin(x * 0.21 + this.seed) * Math.cos(z * 0.19)) - MG.smooth((d - 15) / 14) * 4);
      this.terrain(beach ? -0.5 : -0.9, isle, M.mapped('ground', TEX.ground(M.theme.ground), { roughness: 1, envMapIntensity: 0.3 }), 120, 100);
      const H = this.heightAt;
      const dry = (list) => list.filter(([x, z]) => H(x, z) > sea + 0.3);
      for (const [x, z] of dry(this.scatter(beach ? 20 : 34, 3.4, 15, r, 2)).slice(0, beach ? 13 : 12)) {
        const p = P.palm(M, r.range(2.8, 4.4), 0.2, Math.floor(r.next() * 99)); p.position.set(x, H(x, z) - 0.1, z); p.rotation.y = r.next() * 6; this.group.add(p);
      }
      this.instances(rockGeo(0.7, 31, 0.85), M.flat('#ffffff', { roughness: 0.95, flatShading: true }), this.scatter(46, beach ? 1.2 : 2.2, 15, r, 1.1).map(([x, z]) => ({ m: at(x, Math.max(H(x, z), sea - 0.15), z, r.next(), r.next() * 6, r.next(), r.range(0.25, 1.35)), c: r.pick(['#75687a', '#8a7a86', '#62566a']) })));
      if (beach) {
        this.instances(new T.ConeGeometry(0.03, 0.4, 4), M.flat('#7da44e', { roughness: 1 }), this.scatter(160, 0.4, 6, r).map(([x, z]) => ({ m: at(x, H(x, z) + 0.15, z, r.range(-0.35, 0.35), 0, r.range(-0.35, 0.35), r.range(0.7, 1.5)) })), { noCast: true });
        const shell = new T.SphereGeometry(0.09, 8, 6);
        this.instances(shell, M.flat('#ffffff', { roughness: 0.4 }), this.scatter(40, 0.5, 7, r).map(([x, z]) => ({ m: at(x, H(x, z), z, 0, r.next() * 6, 0, new T.Vector3(1, 0.5, 0.8).multiplyScalar(r.range(0.6, 1.3))), c: r.pick(['#fff2e0', '#ffc6b0', '#ffe0ec']) })), { noCast: true });
      }
    }

    volcano(r) {
      const M = this.M, tee = this.world.tee, cup = this.world.cup, L = Math.hypot(cup.x - tee.x, cup.z - tee.z) || 1;
      const x = this.cx + ((cup.x - tee.x) / L) * 78 - 26, z = this.cz + ((cup.z - tee.z) / L) * 78;
      const geo = new T.CylinderGeometry(6, 38, 34, 40, 10, true), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i) / 34 + 0.5, k = 1 - 0.32 * Math.sin(y * Math.PI) + Math.sin(a * 9) * 0.05 * (1 - y) + Math.sin(a * 5 + 2) * 0.05;
        p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const g = group(mesh(geo, M.flat('#6b4a68', { roughness: 1, flatShading: true }), 0, 15, 0, { noCast: true, noReceive: true }), mesh(new T.CircleGeometry(5.6, 30), M.glow('#ff7a2a', 2.4), 0, 31, 0, { rx: -Math.PI / 2, noCast: true }));
      for (let i = 0; i < 4; i++) {
        const a = -Math.PI / 2 + (i - 1.5) * 0.7 + r.range(-0.1, 0.1), pts = [];
        for (let k = 0; k <= 7; k++) { const y = 1 - k / 7 * r.range(0.62, 0.75), R = (38 - 32 * y) * (1 - 0.32 * Math.sin(y * Math.PI)); pts.push(new T.Vector3(Math.cos(a + Math.sin(k * 1.4 + i) * 0.07) * (R + 0.35), y * 34 - 2, -Math.sin(a + Math.sin(k * 1.4 + i) * 0.07) * (R + 0.35))); }
        g.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 30, 0.55, 6), M.glow('#ff6a24', 2.2), 0, 0, 0, { noCast: true, noReceive: true }));
      }
      const smoke = new T.MeshStandardMaterial({ color: '#7a5a78', roughness: 1, transparent: true, opacity: 0.55, fog: false, depthWrite: false });
      const puffs = [];
      for (let i = 0; i < 9; i++) { const m = mesh(sph(1, 14, 10), smoke, 0, 0, 0, { noCast: true, noReceive: true }); puffs.push(m); g.add(m); }
      this.ticks.push((t) => puffs.forEach((m, i) => { const k = (t * 0.02 + i / puffs.length) % 1; m.position.set(k * 16 + Math.sin(i * 3) * 2, 32 + k * 26, Math.cos(i * 5) * 2); m.scale.setScalar(3 + k * 9); m.visible = k < 0.97; }));
      g.position.set(x, -1, z);
      this.group.add(g);
    }

    // --- Neon Orbit -----------------------------------------------------------------
    orbit() {
      const M = this.M, r = MG.rng(this.seed);
      const big = group(mesh(sph(15, 48, 32), M.mapped('giant', TEX.planet('#ff7a8c', '#ffc27a', '#b03a8c', 12), { roughness: 0.85, fog: false, emissive: '#5a1a4a', emissiveIntensity: 0.35 }), 0, 0, 0, { noCast: true, noReceive: true }));
      const ring = new T.Mesh(new T.RingGeometry(19, 30, 96, 1), new T.ShaderMaterial({
        side: T.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; void main(){ float r=length(p.xy); float b=.5+.5*sin(r*5.); float k=smoothstep(19.,20.,r)*smoothstep(30.,27.,r); float gap=1.-smoothstep(.0,.35,.4-abs(r-24.8)); gl_FragColor=vec4(mix(vec3(1.,.72,.55),vec3(.9,.45,.75),b),k*gap*(.35+.4*b)); }',
      }));
      ring.rotation.x = Math.PI / 2 - 0.42; ring.rotation.y = 0.28; big.add(ring);
      const tee = this.world.tee, cup = this.world.cup, L = Math.hypot(cup.x - tee.x, cup.z - tee.z) || 1, fx = (cup.x - tee.x) / L, fz = (cup.z - tee.z) / L;
      big.position.set(this.cx + fx * 85 - fz * 34, 22, this.cz + fz * 85 + fx * 34);
      this.group.add(big);
      this.ticks.push((t) => { big.children[0].rotation.y = t * 0.02; });
      const moon = mesh(rockGeo(4, 3), M.flat('#a9a4d8', { roughness: 1, fog: false }), this.cx - fx * 20 + fz * 70, 30, this.cz - fz * 20 - fx * 70, { noCast: true }); this.group.add(moon);

      // A slow belt of rubble below and around the course.
      const rocks = [];
      for (let i = 0; i < 110; i++) {
        const a = r.next() * MG.TAU, d = this.span * 0.5 + r.range(5, 46), y = r.range(-22, 6) - (d < this.span * 0.5 + 9 ? 5 : 0);
        rocks.push({ x: Math.cos(a) * d, y, z: Math.sin(a) * d, s: r.range(0.2, 1.7), w: r.range(-0.4, 0.4), p: r.next() * 6 });
      }
      const im = new T.InstancedMesh(rockGeo(1, 41), M.flat('#ffffff', { roughness: 0.95, flatShading: true }), rocks.length), c = new T.Color();
      rocks.forEach((q, i) => im.setColorAt(i, c.set(r.pick(['#6a62a8', '#8379c4', '#574f92', '#a08fd8']))));
      im.frustumCulled = false; const belt = new T.Group(); belt.position.set(this.cx, 0, this.cz); belt.add(im); this.group.add(belt);
      const place = (t) => { rocks.forEach((q, i) => im.setMatrixAt(i, at(q.x, q.y + Math.sin(t * 0.3 + q.p) * 0.3, q.z, t * q.w, q.p, t * q.w * 0.6, q.s))); im.instanceMatrix.needsUpdate = true; };
      place(0);
      let n = 0;
      this.ticks.push((t) => { belt.rotation.y = t * 0.006; if (n++ % 2 === 0) place(t); });

      // Beacons hanging around the platforms.
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * MG.TAU, d = this.span * 0.5 + r.range(3.5, 8), col = i % 2 ? '#ff3fa4' : '#3ff0ff';
        const b = group(mesh(cyl(0.12, 0.05, 0.9, 10), M.flat('#dfe4ff', { metalness: 0.5, roughness: 0.3 })), mesh(new T.TorusGeometry(0.34, 0.045, 8, 26), M.glow(col, 2.4), 0, 0.1, 0, { rx: Math.PI / 2 }), mesh(sph(0.13, 14, 10), M.glow(col, 2.6), 0, 0.55, 0));
        const y = r.range(-1.6, 1.8); b.position.set(this.cx + Math.cos(a) * d, y, this.cz + Math.sin(a) * d);
        if (this.clear(b.position.x, b.position.z) < 1.6) continue;
        this.group.add(b);
        this.ticks.push((t) => { b.position.y = y + Math.sin(t * 0.9 + i) * 0.25; b.rotation.y = t * 0.6; });
      }
    }

    update(t, dt, camera) {
      this.sky.position.copy(camera.position);
      this.sky.material.uniforms.t.value = t;
      for (const f of this.ticks) f(t, dt);
    }
    dispose() { this.rt.dispose(); }
  }

  MG.Env = Env;
})(typeof window !== 'undefined' ? window : globalThis);
