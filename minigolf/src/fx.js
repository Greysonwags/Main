/* Particles, confetti, ball trails and the aiming guide. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;

  /** Point particles; one pool draws solid puffs, another glowing sparks. */
  class Pool {
    constructor(max, additive) {
      this.max = max; this.live = [];
      const g = this.geo = new T.BufferGeometry();
      this.p = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.s = new Float32Array(max);
      g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('col', new T.BufferAttribute(this.c, 4).setUsage(T.DynamicDrawUsage));
      g.setAttribute('size', new T.BufferAttribute(this.s, 1).setUsage(T.DynamicDrawUsage));
      this.mat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending,
        uniforms: { h: { value: 600 }, m: { value: MG.Gfx.TEX.spark() } },
        vertexShader: 'attribute vec4 col; attribute float size; uniform float h; varying vec4 c; void main(){ c = col; vec4 p = modelViewMatrix * vec4(position,1.); gl_PointSize = size * h / max(.1,-p.z); gl_Position = projectionMatrix * p; }',
        fragmentShader: `varying vec4 c; uniform sampler2D m; void main(){ float a = ${additive ? 'texture2D(m, gl_PointCoord).a' : 'smoothstep(.5,.3,length(gl_PointCoord-.5))'}; if(a<.01) discard; gl_FragColor = vec4(c.rgb${additive ? '*1.8' : ''}, c.a*a); }`,
      });
      this.points = new T.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    }
    add(o) { if (this.live.length < this.max) { o.age = 0; o.rgb = new T.Color(o.color); this.live.push(o); } }
    update(dt) {
      let n = 0;
      for (const o of this.live) {
        o.age += dt;
        if (o.age >= o.life) continue;
        o.vy -= (o.g || 0) * dt;
        const k = Math.exp(-(o.drag || 0) * dt);
        o.vx *= k; o.vy *= k; o.vz *= k;
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        const u = o.age / o.life;
        this.p.set([o.x, o.y, o.z], n * 3);
        this.c.set([o.rgb.r, o.rgb.g, o.rgb.b, (o.alpha || 1) * (u < 0.1 ? u * 10 : 1 - (u - 0.1) / 0.9)], n * 4);
        this.s[n] = o.size * (1 + (o.grow || 0) * u);
        this.live[n++] = o;
      }
      this.live.length = n;
      this.geo.setDrawRange(0, n);
      for (const k of ['position', 'col', 'size']) this.geo.attributes[k].needsUpdate = true;
    }
  }

  class Trail {
    constructor(design) {
      this.n = 46; this.pts = [];
      const g = this.geo = new T.BufferGeometry(), n = this.n;
      this.p = new Float32Array(n * 6); this.c = new Float32Array(n * 8);
      g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('col', new T.BufferAttribute(this.c, 4).setUsage(T.DynamicDrawUsage));
      const idx = [];
      for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
      g.setIndex(idx);
      this.mesh = new T.Mesh(g, new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide,
        vertexShader: 'attribute vec4 col; varying vec4 c; void main(){ c = col; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec4 c; void main(){ gl_FragColor = c; }',
      }));
      this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
      this.set(design);
    }
    set(design) { this.design = design; this.colors = design.colors.map((c) => new T.Color(c)); }
    clear() { this.pts.length = 0; }
    update(dt, x, y, z, speed, camera, on) {
      for (const p of this.pts) p.a += dt;
      while (this.pts.length && this.pts[this.pts.length - 1].a > 0.55) this.pts.pop();
      const h = this.pts[0];
      if (on && speed > 0.8 && (!h || Math.hypot(h.x - x, h.y - y, h.z - z) > 0.05)) {
        // A jump means a teleport or a reset; do not draw a streak across it.
        if (h && Math.hypot(h.x - x, h.y - y, h.z - z) > 1.6) this.pts.length = 0;
        this.pts.unshift({ x, y, z, a: 0 });
        if (this.pts.length > this.n) this.pts.pop();
      }
      const m = this.pts.length, cam = camera.position, d = new T.Vector3(), v = new T.Vector3(), c = new T.Color();
      for (let i = 0; i < this.n; i++) {
        const q = this.pts[Math.min(i, m - 1)] || { x, y, z, a: 1 }, r = this.pts[Math.min(i + 1, m - 1)] || q, s = this.pts[Math.max(0, Math.min(i - 1, m - 1))] || q;
        d.set(s.x - r.x, s.y - r.y, s.z - r.z); v.set(cam.x - q.x, cam.y - q.y, cam.z - q.z); d.cross(v).normalize();
        const u = i / this.n, w = i < m ? 0.13 * (1 - u) * Math.max(0, 1 - q.a / 0.55) : 0;
        this.p.set([q.x + d.x * w, q.y + d.y * w, q.z + d.z * w, q.x - d.x * w, q.y - d.y * w, q.z - d.z * w], i * 6);
        const f = u * (this.colors.length - 1), k = Math.floor(f);
        c.copy(this.colors[k]).lerp(this.colors[Math.min(k + 1, this.colors.length - 1)], f - k);
        const al = 0.75 * (1 - u) * Math.max(0, 1 - q.a / 0.55);
        this.c.set([c.r, c.g, c.b, al, c.r, c.g, c.b, al], i * 8);
      }
      this.geo.attributes.position.needsUpdate = this.geo.attributes.col.needsUpdate = true;
    }
  }

  class Fx {
    constructor(scene) {
      this.group = new T.Group(); scene.add(this.group);
      this.puffs = new Pool(420, false); this.sparks = new Pool(520, true);
      this.group.add(this.puffs.points, this.sparks.points);
      this.makeConfetti(); this.makeGuide();
    }
    size(h) { this.puffs.mat.uniforms.h.value = this.sparks.mat.uniforms.h.value = h * 1.2; }

    burst(n, make) { for (let i = 0; i < n; i++) { const o = make(i); (o.glow ? this.sparks : this.puffs).add(o); } }
    ring(x, y, z, n, speed, up, o) {
      this.burst(n, (i) => { const a = (i / n) * MG.TAU + Math.random() * 0.4, s = speed * (0.6 + Math.random() * 0.7); return Object.assign({ x, y, z, vx: Math.cos(a) * s, vy: up * (0.5 + Math.random()), vz: Math.sin(a) * s, life: 0.6, size: 0.12, color: '#fff' }, typeof o === 'function' ? o(i) : o); });
    }
    dust(x, y, z, v, color) { this.ring(x, y, z, Math.min(14, 4 + v * 1.2), 0.5 + v * 0.12, 0.7, { color, life: 0.55, size: 0.13, grow: 1.4, alpha: 0.55, drag: 3 }); }
    knock(e, color) {
      this.burst(Math.min(12, 3 + e.v), () => ({ x: e.x, y: e.y, z: e.z, vx: (e.nx || 0) * 1.6 + (Math.random() - 0.5) * 2.4, vy: Math.random() * 2, vz: (e.nz || 0) * 1.6 + (Math.random() - 0.5) * 2.4, g: 6, life: 0.4, size: 0.065, color, glow: true }));
    }
    splash(x, y, z, kind) {
      const c = { sea: ['#ffffff', '#8fe4ea'], water: ['#ffffff', '#9fdcff'], lava: ['#ffd23f', '#ff5a1f'], sand: ['#f1cf94', '#e8c48c'], grass: ['#86c95c', '#dff0b8'], space: ['#b9c4ff', '#ff3fa4'] }[kind] || ['#fff', '#fff'];
      const glow = kind === 'lava' || kind === 'space';
      this.ring(x, y, z, 26, 1.7, 3.6, (i) => ({ color: c[i % 2], g: kind === 'space' ? 0 : 11, life: 0.9, size: 0.15, glow }));
      this.ring(x, y, z, 16, 0.7, 5, (i) => ({ color: c[(i + 1) % 2], g: kind === 'space' ? 0 : 11, life: 1, size: 0.1, glow }));
    }
    sparkle(x, y, z, color, n) { this.ring(x, y, z, n || 14, 1.5, 1.6, { color, life: 0.65, size: 0.15, drag: 2, glow: true }); }

    // --- confetti ---------------------------------------------------------------
    makeConfetti() {
      this.cn = 170; this.bits = [];
      this.conf = new T.InstancedMesh(new T.PlaneGeometry(0.1, 0.16), new T.MeshBasicMaterial({ side: T.DoubleSide }), this.cn);
      this.conf.frustumCulled = false; this.conf.visible = false;
      this.conf.setColorAt(0, new T.Color('#fff'));
      this.group.add(this.conf);
    }
    party(x, y, z, big) {
      const cols = ['#ff4d4d', '#ffd23f', '#4aa8ff', '#5fd06a', '#ff8ad0', '#ffffff'], c = new T.Color(), n = big ? this.cn : 70;
      this.bits = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * MG.TAU, s = Math.random() * (big ? 3.4 : 2.2);
        this.bits.push({ x, y: y + 0.1, z, vx: Math.cos(a) * s, vy: 4 + Math.random() * (big ? 5.5 : 3.5), vz: Math.sin(a) * s, r: Math.random() * 6, w: (Math.random() - 0.5) * 14, a: 0, l: 2 + Math.random() * 1.4, floor: y + 0.02 });
        this.conf.setColorAt(i, c.set(cols[i % cols.length]));
      }
      this.conf.count = n; this.conf.instanceColor.needsUpdate = true; this.conf.visible = true;
    }

    // --- aiming guide --------------------------------------------------------------
    makeGuide() {
      this.dots = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthTest: false }), 48);
      this.dots.frustumCulled = false; this.dots.renderOrder = 8; this.dots.count = 0;
      const s = new T.Shape([[-0.11, 0], [0.11, 0], [0.11, 0.62], [0.27, 0.62], [0, 1], [-0.27, 0.62], [-0.11, 0.62]].map((p) => new T.Vector2(p[0], p[1])));
      const g = new T.ShapeGeometry(s); g.rotateX(-Math.PI / 2);
      this.arrow = new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthTest: false }));
      this.arrow.renderOrder = 7; this.arrow.visible = false;
      this.halo = new T.Mesh(new T.RingGeometry(0.24, 0.3, 40), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthTest: false }));
      this.halo.rotation.x = -Math.PI / 2; this.halo.renderOrder = 6; this.halo.visible = false;
      this.group.add(this.dots, this.arrow, this.halo);
    }
    /** pts: preview positions; power 0..1; angle: heading in radians. */
    guide(b, angle, power, pts) {
      const on = power > 0, m = new T.Matrix4(), v = new T.Vector3(), q = new T.Quaternion();
      this.arrow.visible = on;
      if (on) {
        this.arrow.position.set(b.x + Math.sin(angle) * 0.26, b.y - 0.1, b.z - Math.cos(angle) * 0.26);
        this.arrow.rotation.y = -angle; this.arrow.scale.set(1 + power * 0.5, 1, 0.45 + power * 1.75);
        this.arrow.material.color.set(power < 0.5 ? '#ffffff' : '#ffe14d').lerp(new T.Color(power < 0.5 ? '#ffe14d' : '#ff4a2f'), (power * 2) % 1.0001);
      }
      const n = on ? Math.min(pts.length, 48) : 0;
      for (let i = 0; i < n; i++) { const s = 0.055 * (1 - (0.6 * i) / n); m.compose(v.set(pts[i][0], pts[i][1], pts[i][2]), q, new T.Vector3(s, s, s)); this.dots.setMatrixAt(i, m); }
      this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
    }
    ready(b, t, show, color) {
      this.halo.visible = show;
      if (!show) return;
      const k = (t * 0.9) % 1;
      this.halo.position.set(b.x, b.y - 0.12, b.z); this.halo.scale.setScalar(1 + k * 0.9);
      this.halo.material.opacity = 0.85 * (1 - k); this.halo.material.color.set(color || '#ffffff');
    }

    update(dt) {
      this.puffs.update(dt); this.sparks.update(dt);
      if (this.conf.visible) {
        const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(), v = new T.Vector3();
        let alive = false;
        this.bits.forEach((b, i) => {
          b.a += dt; b.vy -= 7 * dt; const k = Math.exp(-1.7 * dt); b.vx *= k; b.vz *= k; if (b.vy < -1.3) b.vy = -1.3;
          b.x += b.vx * dt + Math.sin(b.a * 5 + b.r) * dt * 0.4; b.y = Math.max(b.floor, b.y + b.vy * dt); b.z += b.vz * dt;
          if (b.y > b.floor) b.r += b.w * dt;
          const s = MG.clamp((b.l - b.a) * 3, 0, 1); if (s > 0) alive = true;
          m.compose(v.set(b.x, b.y, b.z), q.setFromEuler(e.set(b.y > b.floor ? b.r : Math.PI / 2, b.r * 0.7, 0)), one.setScalar(s || 0.0001)); this.conf.setMatrixAt(i, m);
        });
        this.conf.instanceMatrix.needsUpdate = true; if (!alive) this.conf.visible = false;
      }
    }
  }

  MG.Fx = Fx; MG.Trail = Trail;
})(typeof window !== 'undefined' ? window : globalThis);
