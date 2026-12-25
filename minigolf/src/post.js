/* Final image: scene -> bloom -> tone curve and vignette -> screen. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;

  const VERT = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const pass = (frag, uniforms) => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

  class Post {
    constructor(renderer) {
      this.r = renderer;
      this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), null);
      this.quad.frustumCulled = false;
      this.scene = new T.Scene(); this.scene.add(this.quad);
      this.levels = 5;
      this.look = { bloom: 0.5, exposure: 1, vignette: 0.28, sat: 1 };
      this.bright = pass(`varying vec2 u; uniform sampler2D m; uniform vec2 px;
        void main(){ vec3 c=vec3(0.); for(int x=0;x<2;x++) for(int y=0;y<2;y++) c+=min(texture2D(m,u+(vec2(x,y)-.5)*px).rgb,vec3(6.)); c*=.25;
          float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.95,1.7,l); gl_FragColor=vec4(c,1.); }`, { m: { value: null }, px: { value: new T.Vector2() } });
      this.down = pass(`varying vec2 u; uniform sampler2D m; uniform vec2 px;
        void main(){ vec3 c=texture2D(m,u).rgb*4.; c+=texture2D(m,u-px).rgb+texture2D(m,u+px).rgb+texture2D(m,u+vec2(px.x,-px.y)).rgb+texture2D(m,u-vec2(px.x,-px.y)).rgb; gl_FragColor=vec4(c/8.,1.); }`, { m: { value: null }, px: { value: new T.Vector2() } });
      this.up = pass(`varying vec2 u; uniform sampler2D m, n; uniform vec2 px;
        void main(){ vec3 c=texture2D(m,u+vec2(-px.x*2.,0.)).rgb+texture2D(m,u+vec2(px.x*2.,0.)).rgb+texture2D(m,u+vec2(0.,px.y*2.)).rgb+texture2D(m,u-vec2(0.,px.y*2.)).rgb;
          c+=2.*(texture2D(m,u+vec2(-px.x,px.y)).rgb+texture2D(m,u+px).rgb+texture2D(m,u-px).rgb+texture2D(m,u+vec2(px.x,-px.y)).rgb); gl_FragColor=vec4(c/12.*.85+texture2D(n,u).rgb,1.); }`, { m: { value: null }, n: { value: null }, px: { value: new T.Vector2() } });
      this.final = pass(`varying vec2 u; uniform sampler2D m, b; uniform float bloom, exposure, vignette, fade, sat; uniform vec3 fadeColor;
        vec3 tone(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
        void main(){ vec3 c=texture2D(m,u).rgb+texture2D(b,u).rgb*bloom; c*=exposure*.72; c=tone(c);
          float g=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),mix(vec3(g),c,sat));
          vec2 q=u-.5; c*=1.-vignette*smoothstep(.25,.95,length(q)*1.25);
          c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
          c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
          gl_FragColor=vec4(mix(c,fadeColor,fade),1.); }`,
        { m: { value: null }, b: { value: null }, bloom: { value: 0 }, exposure: { value: 1 }, vignette: { value: 0.3 }, sat: { value: 1 }, fade: { value: 0 }, fadeColor: { value: new T.Color('#0b1020') } });
    }

    setSize(w, h, quality) {
      this.dispose();
      const half = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false };
      this.main = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: quality === 'low' ? 0 : 4 });
      this.useBloom = quality !== 'low';
      this.chain = []; this.ups = [];
      if (this.useBloom) for (let i = 0; i < this.levels; i++) {
        const a = Math.max(2, w >> (i + 1)), b = Math.max(2, h >> (i + 1));
        this.chain.push(new T.WebGLRenderTarget(a, b, half));
        if (i < this.levels - 1) this.ups.push(new T.WebGLRenderTarget(a, b, half));
      }
    }
    dispose() {
      if (this.main) for (const t of [this.main, ...this.chain, ...this.ups]) t.dispose();
      this.main = null;
    }
    blit(mat, target) {
      this.quad.material = mat;
      this.r.setRenderTarget(target);
      this.r.render(this.scene, this.cam);
    }
    render(scene, camera) {
      const r = this.r, px = (m, t) => m.uniforms.px.value.set(1 / t.width, 1 / t.height);
      r.setRenderTarget(this.main);
      r.render(scene, camera);
      const f = this.final.uniforms;
      if (this.useBloom && this.look.bloom > 0) {
        this.bright.uniforms.m.value = this.main.texture; px(this.bright, this.main);
        this.blit(this.bright, this.chain[0]);
        for (let i = 1; i < this.levels; i++) { this.down.uniforms.m.value = this.chain[i - 1].texture; px(this.down, this.chain[i - 1]); this.blit(this.down, this.chain[i]); }
        let src = this.chain[this.levels - 1];
        for (let i = this.levels - 2; i >= 0; i--) {
          this.up.uniforms.m.value = src.texture; this.up.uniforms.n.value = this.chain[i].texture; px(this.up, src);
          this.blit(this.up, this.ups[i]); src = this.ups[i];
        }
        f.b.value = src.texture; f.bloom.value = this.look.bloom;
      } else { f.b.value = this.main.texture; f.bloom.value = 0; }
      f.m.value = this.main.texture; f.exposure.value = this.look.exposure; f.vignette.value = this.look.vignette; f.sat.value = this.look.sat;
      this.blit(this.final, null);
    }
  }
  MG.Post = Post;
})(typeof window !== 'undefined' ? window : globalThis);
