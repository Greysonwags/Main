/* Drawing toolkit: painted canvas textures, a material cache per theme and the
 * geometry builders the course and props are made from. Nothing is loaded from
 * image files; every surface is generated here. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;
  const G = MG.Geom;

  // ---------------------------------------------------------------------------
  // Themes
  // ---------------------------------------------------------------------------
  const THEMES = {
    meadow: {
      sky: ['#2a7fd8', '#7fc4f4', '#d8f1fb'], fog: '#bfe3f2', fogNear: 45, fogFar: 170, sat: 0.96,
      sun: '#fff0cf', sunPower: 3.1, sunDir: [-0.55, 0.85, 0.42], hemi: ['#cfeaff', '#86b45c', 1.15], env: 0.55, exposure: 0.98,
      turf: ['#3da35d', '#339552'], rough: '#256e3c', wall: '#fff1d8', skirt: '#b9553e', skirtKind: 'brick', ground: ['#98c65f', '#84b751', '#b4d674'],
      sand: '#f0d9a2', water: ['#3aa7dd', '#1c6fb4'], accent: '#e4392f', bloom: 0.25, dust: '#e9dfb8',
    },
    cove: {
      sky: ['#3a2b6b', '#c4567a', '#ffb067'], fog: '#e58a6a', fogNear: 40, fogFar: 170,
      sun: '#ffb877', sat: 1.08, sunPower: 3.0, sunDir: [-0.75, 0.52, -0.42], hemi: ['#d9b0dc', '#8a6470', 1.6], env: 0.65, exposure: 1.12,
      turf: ['#3f9c74', '#378f6a'], rough: '#256b52', wall: '#8a5531', skirt: '#5b3a28', skirtKind: 'timber', ground: ['#e8c48c', '#d9ad74', '#f2d8a4'],
      sand: '#f1cf94', water: ['#1b8f98', '#0a4f66'], accent: '#ff7a2f', bloom: 0.55, dust: '#e8c79a',
    },
    orbit: {
      sky: ['#080818', '#1b1145', '#3d1a63'], fog: '#120c33', fogNear: 60, fogFar: 220,
      sun: '#cfd8ff', sat: 1.12, sunPower: 2.1, sunDir: [0.5, 0.85, 0.35], hemi: ['#7a7dff', '#4a1f66', 1.3], env: 0.75, exposure: 1.05,
      turf: ['#27358f', '#222e80'], rough: '#1a2060', wall: '#dfe4ff', skirt: '#2c2a55', skirtKind: 'metal', ground: ['#222', '#222', '#222'],
      sand: '#b7a6e6', water: ['#7c3bff', '#2a0a66'], accent: '#ff3fa4', bloom: 0.85, dust: '#b9c4ff', glow: '#3ff0ff',
    },
  };

  // ---------------------------------------------------------------------------
  // Canvas textures
  // ---------------------------------------------------------------------------
  const texCache = new Map();
  function canvas(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    return c;
  }
  function texture(key, w, h, draw, o) {
    if (texCache.has(key)) return texCache.get(key);
    const t = new T.CanvasTexture(canvas(w, h, draw));
    o = o || {};
    t.wrapS = t.wrapT = o.clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping;
    if (!o.data) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    texCache.set(key, t);
    return t;
  }
  const shade = (hex, k) => {
    const c = new T.Color(hex);
    const hsl = {};
    c.getHSL(hsl, T.SRGBColorSpace);
    c.setHSL(hsl.h, hsl.s, MG.clamp(hsl.l * k, 0, 1), T.SRGBColorSpace);
    return '#' + c.getHexString();
  };
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };

  /** Speckle that tiles: marks near an edge are repeated on the far side. */
  function speckle(g, w, h, n, seed, fn) {
    const r = MG.rng(seed);
    for (let i = 0; i < n; i++) {
      const x = r.next() * w, y = r.next() * h, st = r;
      const s0 = st.next(), s1 = st.next(), s2 = st.next();
      for (const ox of [0, x < 24 ? w : x > w - 24 ? -w : 0]) for (const oy of [0, y < 24 ? h : y > h - 24 ? -h : 0]) {
        fn(g, x + ox, y + oy, s0, s1, s2);
      }
    }
  }

  const TEX = {
    /** Mown turf: 2 x 2 world units per tile, one light and one dark stripe. */
    turf(a, b) {
      return texture('turf' + a + b, 512, 512, (g, w, h) => {
        g.fillStyle = a; g.fillRect(0, 0, w, h / 2);
        g.fillStyle = b; g.fillRect(0, h / 2, w, h / 2);
        speckle(g, w, h, 9000, 11, (c, x, y, s0, s1, s2) => {
          c.strokeStyle = s0 < 0.5 ? rgba(shade(b, 0.72), 0.32) : rgba(shade(a, 1.3), 0.3);
          c.lineWidth = 1;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + (s1 - 0.5) * 5, y - 3 - s2 * 5); c.stroke();
        });
      });
    },
    grid(a, b, glow) {
      return texture('grid' + a, 512, 512, (g, w, h) => {
        g.fillStyle = a; g.fillRect(0, 0, w, h);
        g.fillStyle = b; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2);
        speckle(g, w, h, 3000, 5, (c, x, y, s0, s1) => { c.fillStyle = rgba(s0 < 0.5 ? '#ffffff' : '#000000', 0.05); c.fillRect(x, y, 1 + s1 * 2, 1 + s1 * 2); });
        g.strokeStyle = rgba(glow, 0.5); g.lineWidth = 3;
        for (const p of [0, w / 2, w]) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
      });
    },
    gridGlow(glow) {
      return texture('gridGlow' + glow, 512, 512, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        for (const [lw, al] of [[10, 0.12], [5, 0.3], [2, 0.9]]) {
          g.strokeStyle = rgba(glow, al); g.lineWidth = lw;
          for (const p of [0, w / 2, w]) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
        }
      });
    },
    brick(c) {
      return texture('brick' + c, 256, 256, (g, w, h) => {
        g.fillStyle = '#d9c3ad'; g.fillRect(0, 0, w, h);
        const r = MG.rng(3);
        for (let row = 0; row < 8; row++) for (let i = -1; i < 4; i++) {
          g.fillStyle = shade(c, 0.85 + r.next() * 0.35);
          g.fillRect(i * 64 + (row % 2) * 32 + 2, row * 32 + 2, 60, 28);
        }
        speckle(g, w, h, 900, 8, (q, x, y, s0) => { q.fillStyle = rgba(s0 < 0.5 ? '#000000' : '#ffffff', 0.08); q.fillRect(x, y, 2, 2); });
      });
    },
    wood(c, planks) {
      return texture('wood' + c + planks, 512, 512, (g, w, h) => {
        const r = MG.rng(21), n = planks || 4, ph = h / n;
        for (let i = 0; i < n; i++) {
          g.fillStyle = shade(c, 0.88 + r.next() * 0.26);
          g.fillRect(0, i * ph, w, ph);
          for (let k = 0; k < 22; k++) {
            const y = i * ph + r.next() * ph, a = r.range(2, 7), f = r.int(1, 3);
            g.strokeStyle = rgba(shade(c, r.chance(0.7) ? 0.62 : 1.35), 0.24);
            g.lineWidth = r.range(0.6, 2.2);
            g.beginPath();
            for (let x = 0; x <= w; x += 16) g.lineTo(x, MG.clamp(y + Math.sin((x / w) * MG.TAU * f + k) * a, i * ph + 2, (i + 1) * ph - 2));
            g.stroke();
          }
          g.fillStyle = rgba(shade(c, 0.35), 0.75); g.fillRect(0, i * ph, w, 4);
          g.fillStyle = rgba('#ffffff', 0.12); g.fillRect(0, i * ph + 4, w, 2);
        }
      });
    },
    stone(c) {
      return texture('stone' + c, 512, 512, (g, w, h) => {
        g.fillStyle = shade(c, 0.6); g.fillRect(0, 0, w, h);
        const r = MG.rng(17);
        for (let row = 0; row < 5; row++) {
          let x = -40 + r.next() * 40;
          while (x < w) {
            const bw = r.range(70, 140), y = (row * h) / 5;
            g.fillStyle = shade(c, r.range(0.85, 1.2));
            for (const ox of [0, -w, w]) { g.beginPath(); g.roundRect(x + 4 + ox, y + 4, bw - 8, h / 5 - 8, 14); g.fill(); }
            x += bw;
          }
        }
        speckle(g, w, h, 3000, 9, (q, x, y, s0, s1) => { q.fillStyle = rgba(s0 < 0.5 ? '#000000' : '#ffffff', 0.09); q.fillRect(x, y, 1 + s1 * 3, 1 + s1 * 3); });
      });
    },
    metal(c) {
      return texture('metal' + c, 256, 256, (g, w, h) => {
        g.fillStyle = c; g.fillRect(0, 0, w, h);
        g.strokeStyle = rgba('#000000', 0.45); g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
        g.strokeStyle = rgba('#ffffff', 0.14); g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10);
        g.fillStyle = rgba('#ffffff', 0.35);
        for (const x of [18, w - 18]) for (const y of [18, h - 18]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
      });
    },
    sand(c) {
      return texture('sand' + c, 256, 256, (g, w, h) => {
        g.fillStyle = c; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) {
          g.strokeStyle = rgba(shade(c, 0.8), 0.5); g.lineWidth = 5; g.beginPath();
          for (let x = 0; x <= w; x += 8) g.lineTo(x, i * 32 + 16 + Math.sin((x / w) * MG.TAU * 2 + i) * 5);
          g.stroke();
        }
        speckle(g, w, h, 5000, 13, (q, x, y, s0, s1) => { q.fillStyle = rgba(s0 < 0.6 ? shade(c, 0.7) : '#ffffff', 0.35); q.fillRect(x, y, 1 + s1, 1 + s1); });
      });
    },
    ground(cols) {
      return texture('ground' + cols, 512, 512, (g, w, h) => {
        g.fillStyle = cols[0]; g.fillRect(0, 0, w, h);
        const r = MG.rng(4);
        for (let i = 0; i < 60; i++) {
          const x = r.next() * w, y = r.next() * h, s = r.range(30, 90), c = r.pick(cols);
          for (const ox of [0, w, -w]) for (const oy of [0, h, -h]) {
            const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
            gr.addColorStop(0, rgba(c, 0.4)); gr.addColorStop(1, rgba(c, 0));
            g.fillStyle = gr; g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
          }
        }
        speckle(g, w, h, 6000, 6, (q, x, y, s0, s1, s2) => {
          q.strokeStyle = rgba(shade(cols[s0 < 0.5 ? 1 : 2], s0 < 0.5 ? 0.85 : 1.05), 0.4); q.lineWidth = 1.2;
          q.beginPath(); q.moveTo(x, y); q.lineTo(x + (s1 - 0.5) * 4, y - 3 - s2 * 4); q.stroke();
        });
      });
    },
    /** Tileable ripples as a normal map, for water and other wobbling surfaces. */
    ripples() {
      return texture('ripples', 256, 256, (g, w, h) => {
        const H = new Float32Array(w * h), r = MG.rng(9), waves = [];
        for (let i = 0; i < 26; i++) waves.push([r.int(-7, 7), r.int(-7, 7), r.next() * MG.TAU, r.range(0.4, 1)]);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let v = 0;
          for (const [fx, fy, p, a] of waves) v += a * Math.sin(((fx * x) / w + (fy * y) / h) * MG.TAU + p);
          H[y * w + x] = v;
        }
        const img = g.createImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const dx = H[y * w + ((x + 1) % w)] - H[y * w + ((x + w - 1) % w)], dy = H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x];
          const l = Math.hypot(dx, dy, 2.2), i = (y * w + x) * 4;
          img.data[i] = (-dx / l) * 127 + 128; img.data[i + 1] = (-dy / l) * 127 + 128; img.data[i + 2] = (2.2 / l) * 127 + 128; img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
      }, { data: true });
    },
    /** Hex-packed golf ball dimples as a bump map. */
    dimples() {
      return texture('dimples', 1024, 512, (g, w, h) => {
        g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
        const rows = 17;
        for (let j = 0; j < rows; j++) {
          const v = (j + 0.5) / rows, lat = Math.sin(v * Math.PI), n = Math.max(3, Math.round(34 * lat));
          for (let i = 0; i < n; i++) {
            const x = ((i + (j % 2) * 0.5) / n) * w, y = v * h, ry = h / rows / 2.35, rx = Math.min(w / 2, ry / Math.max(0.12, lat));
            g.save(); g.translate(x, y); g.scale(rx / ry, 1);
            const gr = g.createRadialGradient(0, 0, 0, 0, 0, ry);
            gr.addColorStop(0, '#333'); gr.addColorStop(0.7, '#777'); gr.addColorStop(1, '#fff');
            g.fillStyle = gr; g.beginPath(); g.arc(0, 0, ry, 0, 7); g.fill(); g.restore();
          }
        }
      }, { data: true });
    },
    chevrons(c, bg) {
      return texture('chev' + c + bg, 256, 256, (g, w, h) => {
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.strokeStyle = c; g.lineWidth = 34; g.lineJoin = 'miter';
        for (const y of [-64, 64, 192, 320]) { g.beginPath(); g.moveTo(20, y + 70); g.lineTo(w / 2, y - 10); g.lineTo(w - 20, y + 70); g.stroke(); }
      });
    },
    belt() {
      return texture('belt', 256, 256, (g, w, h) => {
        g.fillStyle = '#2b2d3d'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#3a3d52'; for (let i = 0; i < 8; i++) g.fillRect(0, i * 32, w, 18);
        g.strokeStyle = '#ffd23f'; g.lineWidth = 16;
        for (const y of [0, 128, 256]) { g.beginPath(); g.moveTo(70, y + 40); g.lineTo(w / 2, y - 6); g.lineTo(w - 70, y + 40); g.stroke(); }
      });
    },
    flag(text, c) {
      return texture('flag' + text + c, 256, 160, (g, w, h) => {
        g.fillStyle = c; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.95)';
        g.font = '110px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, w / 2, h / 2 + 8);
      });
    },
    spark() {
      return texture('spark', 64, 64, (g) => {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      }, { clamp: true });
    },
    planet(a, b, c, seed) {
      return texture('planet' + a + b + seed, 512, 256, (g, w, h) => {
        g.fillStyle = a; g.fillRect(0, 0, w, h);
        const r = MG.rng(seed || 1);
        for (let i = 0; i < 26; i++) {
          const y = r.next() * h, t = r.range(4, 26);
          g.fillStyle = rgba(r.pick([b, c, a]), r.range(0.3, 0.8)); g.beginPath();
          for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin((x / w) * MG.TAU * 2 + i) * 5);
          for (let x = w; x >= 0; x -= 16) g.lineTo(x, y + t + Math.sin((x / w) * MG.TAU * 3 + i) * 5);
          g.fill();
        }
        g.fillStyle = rgba(c, 0.85); g.beginPath(); g.ellipse(w * 0.62, h * 0.6, 40, 18, 0, 0, 7); g.fill();
      });
    },
  };

  // ---------------------------------------------------------------------------
  // Materials
  // ---------------------------------------------------------------------------
  class Materials {
    constructor(themeId) {
      this.id = themeId;
      this.theme = THEMES[themeId];
      this.cache = new Map();
      this.animated = []; // textures that scroll: { tex, x, y }
    }
    get(key, make) {
      if (!this.cache.has(key)) this.cache.set(key, make());
      return this.cache.get(key);
    }
    /** Plain coloured surface. */
    flat(color, o) {
      o = o || {};
      return this.get('flat' + color + JSON.stringify(o), () => new T.MeshStandardMaterial(Object.assign({
        color, roughness: 0.75, metalness: 0, envMapIntensity: this.theme.env,
      }, o)));
    }
    glow(color, power) {
      return this.get('glow' + color + power, () => new T.MeshStandardMaterial({
        color: '#000', emissive: color, emissiveIntensity: power || 1.6, roughness: 0.4, envMapIntensity: 0.2,
      }));
    }
    mapped(key, map, o) {
      return this.get('map' + key, () => new T.MeshStandardMaterial(Object.assign({ map, roughness: 0.85, metalness: 0, envMapIntensity: this.theme.env }, o)));
    }
    turf() {
      const th = this.theme;
      if (this.id === 'orbit') {
        return this.mapped('turf', TEX.grid(th.turf[0], th.turf[1], th.glow), { vertexColors: true, emissiveMap: TEX.gridGlow(th.glow), emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.55 });
      }
      return this.mapped('turf', TEX.turf(th.turf[0], th.turf[1]), { vertexColors: true, roughness: 1, envMapIntensity: th.env * 0.5 });
    }
    rough() { return this.mapped('rough', TEX.turf(this.theme.rough, shade(this.theme.rough, 0.93)), { vertexColors: true, roughness: 1 }); }
    planks() { return this.mapped('planks', TEX.wood('#b07a48', 4), { vertexColors: true, roughness: 0.8 }); }
    wall() {
      if (this.id === 'orbit') return this.flat(this.theme.wall, { roughness: 0.35, metalness: 0.1, emissive: '#4b5cff', emissiveIntensity: 0.25 });
      if (this.id === 'cove') return this.mapped('wall', TEX.wood(this.theme.wall, 2), { roughness: 0.65 });
      return this.flat(this.theme.wall, { roughness: 0.5 });
    }
    skirt() {
      const th = this.theme;
      if (th.skirtKind === 'brick') return this.mapped('skirt', TEX.brick(th.skirt));
      if (th.skirtKind === 'timber') return this.mapped('skirt', TEX.wood(th.skirt, 3));
      return this.mapped('skirt', TEX.metal(th.skirt), { roughness: 0.45, metalness: 0.4 });
    }
    stone(c) { return this.mapped('stone' + c, TEX.stone(c || '#5d5563')); }
    wood(c, n) { return this.mapped('wood' + c + n, TEX.wood(c, n || 1), { roughness: 0.75 }); }
    sand() { return this.mapped('sand', TEX.sand(this.theme.sand), { vertexColors: true, roughness: 1 }); }
    /** Liquid with two sets of scrolling ripples and a fresnel rim. */
    water(o) {
      o = Object.assign({ deep: this.theme.water[1], shallow: this.theme.water[0], scale: 0.35, glow: 0, bump: 0.5, rough: 0.12 }, o);
      return this.get('water' + JSON.stringify(o), () => {
        const n = TEX.ripples().clone(); n.needsUpdate = true;
        this.animated.push({ tex: n, x: 0.018, y: 0.026 });
        n.repeat.set(o.scale, o.scale);
        return new T.MeshPhysicalMaterial({
          color: o.shallow, normalMap: n, normalScale: new T.Vector2(o.bump, o.bump), roughness: o.rough, metalness: 0,
          envMapIntensity: 1.3, clearcoat: 0.5, emissive: o.deep, emissiveIntensity: 0.35 + o.glow,
        });
      });
    }
    lava() {
      return this.get('lava', () => {
        const m = new T.ShaderMaterial({
          uniforms: { t: { value: 0 }, fogColor: { value: new T.Color(this.theme.fog) } },
          vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
          fragmentShader: `varying vec3 w; uniform float t;
            float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
            float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
            float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
            void main(){ vec2 p=w.xz*.55; float a=fbm(p+vec2(t*.05,t*.03)); float b=fbm(p*1.7-vec2(t*.04,-t*.06)+a*2.);
              float crust=smoothstep(.3,.5,b); vec3 hot=mix(vec3(1.15,.16,.02),vec3(1.7,.62,.08),smoothstep(.4,.16,b));
              vec3 c=mix(hot,vec3(.09,.025,.03)+vec3(.12,.02,.01)*n(p*5.),crust); gl_FragColor=vec4(c,1.); }`,
        });
        this.tick = (time) => { m.uniforms.t.value = time; };
        return m;
      });
    }
    update(time, dt) {
      for (const a of this.animated) { a.tex.offset.x += a.x * dt; a.tex.offset.y += a.y * dt; }
      if (this.tick) this.tick(time);
    }
    dispose() { for (const m of this.cache.values()) m.dispose(); this.cache.clear(); }
  }

  // ---------------------------------------------------------------------------
  // Geometry builders
  // ---------------------------------------------------------------------------
  class Builder {
    constructor(colors) { this.p = []; this.n = []; this.u = []; this.c = colors ? [] : null; this.idx = []; }
    v(x, y, z, nx, ny, nz, u, v, c) {
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v);
      if (this.c) this.c.push(c, c, c);
      return this.p.length / 3 - 1;
    }
    tri(a, b, c) { this.idx.push(a, b, c); }
    quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
    build() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
      if (this.c) g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
      g.setIndex(this.idx);
      return g;
    }
  }

  /**
   * Mesh a multipolygon over a height function by cutting it into grid cells.
   * o: { cell, dy, flip, uv, uvFn(x, z), ao(x, z) }
   */
  function patch(multi, height, o) {
    o = Object.assign({ cell: 0.4, dy: 0, uv: 0.5 }, o);
    const B = new Builder(!!o.ao), b = G.bounds(multi), cell = o.cell, e = 0.03;
    const x0 = b.x0 - 0.0137, z0 = b.z0 - 0.0171;
    const nx = Math.ceil((b.x1 - x0) / cell), nz = Math.ceil((b.z1 - z0) / cell);
    const vert = (x, z) => {
      const y = height(x, z) + o.dy;
      let a = -(height(x + e, z) - height(x - e, z)) / (2 * e), c = -(height(x, z + e) - height(x, z - e)) / (2 * e);
      const l = Math.hypot(a, 1, c), s = o.flip ? -1 : 1;
      const t = o.uvFn ? o.uvFn(x, z) : [x * o.uv, -z * o.uv];
      return B.v(x, y, z, (s * a) / l, s / l, (s * c) / l, t[0], t[1], o.ao ? o.ao(x, z) : 1);
    };
    const tri = (p, q, r) => {
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
      if (Math.abs(area) < 1e-9) return;
      const A = vert(p[0], p[1]), C = vert(q[0], q[1]), D = vert(r[0], r[1]);
      if (area < 0 !== !!o.flip) B.tri(A, C, D); else B.tri(A, D, C);
    };
    for (let j = 0; j < nz; j++) {
      const za = z0 + j * cell, zb = za + cell;
      let row = null;
      for (let i = 0; i < nx; i++) {
        const xa = x0 + i * cell, xb = xa + cell, cx = xa + cell / 2, cz = za + cell / 2;
        const d = G.edgeDistance(multi, cx, cz);
        if (d > cell * 0.72) {
          if (!G.inside(multi, cx, cz)) continue;
          tri([xa, za], [xb, za], [xb, zb]); tri([xa, za], [xb, zb], [xa, zb]);
          continue;
        }
        if (!row) row = G.intersect(multi, [[[[b.x0 - 1, za], [b.x1 + 1, za], [b.x1 + 1, zb], [b.x0 - 1, zb], [b.x0 - 1, za]]]]);
        for (const poly of G.intersect(row, [[[[xa, za], [xb, za], [xb, zb], [xa, zb], [xa, za]]]])) {
          const rings = poly.map((r) => r.slice(0, -1).map((p) => new T.Vector2(p[0], p[1])));
          const flat = rings.flat();
          for (const f of T.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) tri(flat[f[0]].toArray(), flat[f[1]].toArray(), flat[f[2]].toArray());
        }
      }
    }
    return B.build();
  }

  /** Split long edges so a strip can follow a curved floor. */
  function subdivide(pts, closed, step) {
    const out = [], n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / step));
      for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
    }
    if (!closed) out.push(pts[n - 1].slice());
    return out;
  }

  /** Rounded border swept along a chain, sitting on height(x, z). */
  function sweepWall(chain, height, top, drop, step, radius) {
    const B = new Builder(), r = radius || MG.WALL_R, arc = 6;
    const pts = subdivide(chain.pts, chain.closed, step), n = pts.length;
    // Profile: side offset, height, normal side, normal up, texture v.
    const prof = [[-r, -drop, -1, 0, 0]];
    for (let i = 0; i <= arc; i++) {
      const a = Math.PI * (1 - i / arc);
      prof.push([Math.cos(a) * r, top - r + Math.sin(a) * r, Math.cos(a), Math.sin(a), 0.4 + (i / arc) * 0.2]);
    }
    prof.push([r, -drop, 1, 0, 1]);
    const dir = (i) => {
      const a = pts[(i + n) % n], b = pts[(i + 1 + n) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    };
    const segs = chain.closed ? n : n - 1;
    let run = 0;
    const joint = (i) => { // miter vector and whether the corner is soft
      const d1 = chain.closed || i < n - 1 ? dir(i) : dir(i - 1), d0 = chain.closed || i > 0 ? dir(i - 1) : d1;
      const n0 = [-d0[1], d0[0]], n1 = [-d1[1], d1[0]];
      let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
      const l2 = mx * mx + mz * mz, k = 2 / Math.max(0.35, l2);
      return { m: [mx * k, mz * k], soft: n0[0] * n1[0] + n0[1] * n1[1] > 0.8 };
    };
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], d = dir(i), nn = [-d[1], d[0]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ja = joint(i), jb = joint((i + 1) % n);
      const ringAt = (p, j, u) => {
        const h = height(p[0], p[1]), ln = Math.hypot(j.m[0], j.m[1]), nm = j.soft ? [j.m[0] / ln, j.m[1] / ln] : nn;
        return prof.map(([s, y, ns, ny, v]) => B.v(p[0] + j.m[0] * s, h + y, p[1] + j.m[1] * s, nm[0] * ns, ny, nm[1] * ns, u, v));
      };
      const A = ringAt(a, ja, run * 0.5), C = ringAt(b, jb, (run + L) * 0.5);
      for (let k = 0; k < prof.length - 1; k++) B.quad(A[k], A[k + 1], C[k + 1], C[k]);
      run += L;
    }
    if (!chain.closed) {
      // Rounded ends: turn half the profile around the end point.
      for (const end of [0, n - 1]) {
        const p = pts[end], d = end ? dir(n - 2) : dir(0).map((v) => -v), nn = [-d[1], d[0]], h = height(p[0], p[1]);
        const half = prof.slice(0, 1 + arc / 2 + 1), rings = [];
        for (let k = 0; k <= 6; k++) {
          const a = (k / 6) * Math.PI, ox = -nn[0] * Math.cos(a) + d[0] * Math.sin(a), oz = -nn[1] * Math.cos(a) + d[1] * Math.sin(a);
          rings.push(half.map(([s, y, ns, ny, v]) => B.v(p[0] + ox * -s, h + y, p[1] + oz * -s, ox * -ns, ny, oz * -ns, k * 0.05, v)));
        }
        for (let k = 0; k < 6; k++) for (let q = 0; q < half.length - 1; q++) B.quad(rings[k][q], rings[k][q + 1], rings[k + 1][q + 1], rings[k + 1][q]);
      }
    }
    return B.build();
  }

  /** Vertical faces hanging from every edge of a polygon. */
  function skirts(multi, height, bottom, step) {
    const B = new Builder();
    for (const poly of multi) for (const ringPts of poly) {
      const pts = subdivide(ringPts.slice(0, -1), true, step), n = pts.length;
      let run = 0;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-5) continue;
        const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, ha = height(a[0], a[1]), hb = height(b[0], b[1]);
        const ba = bottom(a[0], a[1], ha), bb = bottom(b[0], b[1], hb), k = 0.8;
        const q = [B.v(a[0], ha, a[1], nx, 0, nz, run * k, ha * k), B.v(b[0], hb, b[1], nx, 0, nz, (run + L) * k, hb * k),
          B.v(b[0], bb, b[1], nx, 0, nz, (run + L) * k, bb * k), B.v(a[0], ba, a[1], nx, 0, nz, run * k, ba * k)];
        B.quad(q[0], q[1], q[2], q[3]);
        run += L;
      }
    }
    return B.build();
  }

  /** Box with softened edges. */
  const boxCache = new Map();
  function softBox(w, h, d, r) {
    r = Math.min(r === undefined ? 0.06 : r, w / 2.01, h / 2.01, d / 2.01);
    const key = [w, h, d, r].map((v) => v.toFixed(3)).join();
    if (boxCache.has(key)) return boxCache.get(key);
    const seg = 3, g = new T.BoxGeometry(w, h, d, seg * 2 + 1, seg * 2 + 1, seg * 2 + 1);
    const p = g.attributes.position, nr = g.attributes.normal, v = new T.Vector3(), c = new T.Vector3();
    const inner = new T.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
    // Pull the grid lines out to the edges, then round them onto a sphere of radius r.
    const warp = (q, half, k) => { const i = Math.round((q / half + 1) * (seg + 0.5)); return i <= seg ? -half + (r * i) / seg * k : half - (r * (seg * 2 + 1 - i)) / seg * k; };
    for (let i = 0; i < p.count; i++) {
      v.set(warp(p.getX(i), w / 2, 1), warp(p.getY(i), h / 2, 1), warp(p.getZ(i), d / 2, 1));
      c.copy(v).clamp(inner.clone().negate(), inner);
      const out = v.clone().sub(c);
      if (out.lengthSq() < 1e-12) out.set(nr.getX(i), nr.getY(i), nr.getZ(i));
      out.normalize();
      p.setXYZ(i, c.x + out.x * r, c.y + out.y * r, c.z + out.z * r);
      nr.setXYZ(i, out.x, out.y, out.z);
    }
    boxCache.set(key, g);
    return g;
  }

  /** Merge geometries (position, normal, uv) into one, applying a matrix to each. */
  function merge(list) {
    const p = [], n = [], u = [], idx = [], v = new T.Vector3(), nm = new T.Matrix3();
    for (const [g, m] of list) {
      const base = p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      if (m) nm.getNormalMatrix(m);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i); if (m) v.applyMatrix4(m); p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i); if (m) v.applyMatrix3(nm).normalize(); n.push(v.x, v.y, v.z);
        u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
      else for (let i = 0; i < P.count; i++) idx.push(base + i);
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    out.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
    out.setIndex(idx);
    return out;
  }
  const at = (x, y, z, rx, ry, rz, s) => new T.Matrix4().compose(
    new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')),
    s && s.isVector3 ? s : new T.Vector3(s || 1, s || 1, s || 1));

  /** Lumpy rock: a sphere pushed around by a few seeded bulges. */
  function rockGeo(r, seed, squash) {
    const g = new T.IcosahedronGeometry(r, 2), q = MG.rng(seed), p = g.attributes.position, v = new T.Vector3();
    const dirs = [];
    for (let i = 0; i < 7; i++) dirs.push([new T.Vector3(q.next() - 0.5, q.next() - 0.5, q.next() - 0.5).normalize(), q.range(-0.28, 0.3)]);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const u = v.clone().normalize();
      let k = 1;
      for (const [d, a] of dirs) k += a * Math.pow(Math.max(0, u.dot(d)), 3);
      v.multiplyScalar(k); v.y *= squash || 1;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }

  function mesh(geo, mat, x, y, z, o) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = !(o && o.noCast);
    m.receiveShadow = !(o && o.noReceive);
    if (o && o.rx) m.rotation.x = o.rx;
    if (o && o.ry) m.rotation.y = o.ry;
    if (o && o.rz) m.rotation.z = o.rz;
    if (o && o.s) m.scale.setScalar(o.s);
    return m;
  }
  const lathe = (pts, seg) => new T.LatheGeometry(pts.map((p) => new T.Vector2(p[0], p[1])), seg || 20);

  MG.Gfx = { THEMES, TEX, Materials, Builder, patch, sweepWall, skirts, subdivide, softBox, merge, at, rockGeo, mesh, lathe, shade, rgba, canvas };
})(typeof window !== 'undefined' ? window : globalThis);
