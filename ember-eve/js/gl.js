// WebGL2 renderer: one sprite atlas, batched quads, a lit snow shader with
// footprints, a light buffer, projected lantern shadows, bloom and grading.
(function (EE) {
  const VERT_BYTES = 28; // x y u v base | tint rgba8 | fx rgba8
  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

  // A growable list of quads that share a pass.
  class Layer {
    constructor(cap) {
      this.alloc(cap);
      this.n = 0;
    }
    alloc(cap) {
      const old = this.f32;
      this.cap = cap;
      this.buf = new ArrayBuffer(cap * 4 * VERT_BYTES);
      this.f32 = new Float32Array(this.buf);
      this.u32 = new Uint32Array(this.buf);
      if (old) this.f32.set(old);
    }
    // Four explicit corners: top-left, top-right, bottom-right, bottom-left.
    quad4(s, x0, y0, x1, y1, x2, y2, x3, y3, base, tint, fx) {
      if (this.n >= this.cap) this.alloc(this.cap * 2);
      const f = this.f32, u = this.u32;
      let i = this.n++ * 28;
      f[i] = x0; f[i + 1] = y0; f[i + 2] = s.u0; f[i + 3] = s.v0; f[i + 4] = base; u[i + 5] = tint; u[i + 6] = fx; i += 7;
      f[i] = x1; f[i + 1] = y1; f[i + 2] = s.u1; f[i + 3] = s.v0; f[i + 4] = base; u[i + 5] = tint; u[i + 6] = fx; i += 7;
      f[i] = x2; f[i + 1] = y2; f[i + 2] = s.u1; f[i + 3] = s.v1; f[i + 4] = base; u[i + 5] = tint; u[i + 6] = fx; i += 7;
      f[i] = x3; f[i + 1] = y3; f[i + 2] = s.u0; f[i + 3] = s.v1; f[i + 4] = base; u[i + 5] = tint; u[i + 6] = fx;
    }
    // Sprite placed by its anchor, scaled, rotated about the anchor.
    put(s, x, y, sx, sy, rot, base, tint, fx) {
      const l = -s.ax * sx, r = (s.w - s.ax) * sx, t = -s.ay * sy, b = (s.h - s.ay) * sy;
      if (rot) {
        const c = Math.cos(rot), n = Math.sin(rot);
        this.quad4(s,
          x + l * c - t * n, y + l * n + t * c,
          x + r * c - t * n, y + r * n + t * c,
          x + r * c - b * n, y + r * n + b * c,
          x + l * c - b * n, y + l * n + b * c, base, tint, fx);
      } else {
        this.quad4(s, x + l, y + t, x + r, y + t, x + r, y + b, x + l, y + b, base, tint, fx);
      }
    }
  }

  // rgba 0..1 to a packed little-endian uint32.
  EE.rgb = (r, g, b, a) => {
    const c = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
    return ((c(a === undefined ? 1 : a) << 24) | (c(b) << 16) | (c(g) << 8) | c(r)) >>> 0;
  };
  // fx channels: flash to white, additive, solid silhouette, unlit.
  EE.fx = (flash, add, solid, unlit) => EE.rgb(flash || 0, add || 0, solid || 0, unlit || 0);

  const SPRITE_VS = HEAD + `
layout(location=0) in vec2 p; layout(location=1) in vec2 uv; layout(location=2) in float base;
layout(location=3) in vec4 tint; layout(location=4) in vec4 fx;
uniform vec4 uCam; // centre x,y  scale to clip x,y
out vec2 vUv; out vec4 vTint; out vec4 vFx; out vec2 vWp; out float vBase;
void main(){ vUv=uv; vTint=tint; vFx=fx; vWp=p; vBase=base;
  gl_Position=vec4((p-uCam.xy)*uCam.zw,0.,1.); }`;

  // Lit sprites. The lantern is analytic so things standing in front of it go dark.
  const SPRITE_FS = HEAD + `
in vec2 vUv; in vec4 vTint; in vec4 vFx; in vec2 vWp; in float vBase; out vec4 o;
uniform sampler2D uTex; uniform sampler2D uLight; uniform vec4 uCam;
uniform vec3 uAmb; uniform vec4 uLan; uniform vec3 uLanCol; uniform float uRim;
void main(){
  vec4 t=texture(uTex,vUv);
  if(t.a<.004) discard;
  vec3 c=mix(t.rgb*vTint.rgb, vTint.rgb*t.a, vFx.b);
  vec2 lp=vec2(vWp.x, mix(vWp.y,vBase,.75));
  vec2 sp=(lp-uCam.xy)*uCam.zw*.5+.5;
  vec3 pt=texture(uLight,sp).rgb*2.;
  float d=length((lp-uLan.xy)*vec2(1.,1.18));
  float f=clamp(1.-d/uLan.z,0.,1.); f=f*f*(1.6-.6*f)*uLan.w;
  float back=mix(.22,1.,smoothstep(46.,-14.,vBase-uLan.y));
  vec3 lit=uAmb+pt+uLanCol*f*back;
  lit=mix(lit,vec3(1.),vFx.a);
  float mx=max(lit.r,max(lit.g,lit.b)); if(mx>.95) lit*=(.95+.35*(1.-exp(-(mx-.95)*1.3)))/mx;
  c*=lit;
  c=mix(c,vec3(1.,.98,.94)*t.a,vFx.r);
  float a=t.a*vTint.a;
  o=vec4(c*vTint.a, a*(1.-vFx.g));
}`;

  const FLAT_FS = HEAD + `
in vec2 vUv; in vec4 vTint; in vec4 vFx; in vec2 vWp; in float vBase; out vec4 o;
uniform sampler2D uTex;
void main(){ vec4 t=texture(uTex,vUv); vec3 c=mix(t.rgb*vTint.rgb,vTint.rgb*t.a,vFx.b);
  o=vec4(c*vTint.a,t.a*vTint.a*(1.-vFx.g)); }`;

  const FULL_VS = HEAD + `
out vec2 uv; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

  const GROUND_FS = HEAD + `
in vec2 uv; out vec4 o;
uniform vec4 uCam; uniform float uTime; uniform float uTrailSize;
uniform sampler2D uNoise, uTrail, uLight, uMask;
uniform vec3 uAmb; uniform vec4 uLan; uniform vec3 uLanCol; uniform vec4 uPt[6]; uniform vec3 uAur; uniform float uGlit;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 wp=(uv*2.-1.)/uCam.zw+uCam.xy;
  vec4 n1=texture(uNoise,wp/1340.);
  vec4 n2=texture(uNoise,wp.yx/470.+.37);
  vec4 n3=texture(uNoise,wp/118.+.11);
  vec2 g=(n1.rg-.5)*.85+(n2.rg-.5)*.34+(n3.rg-.5)*.10;
  // wind-combed ripples on the open drifts
  float rip=sin((wp.x*.35+wp.y*.92)*.115+n1.b*9.+n2.b*5.);
  float ripA=smoothstep(.45,.75,n1.b);
  g+=vec2(.3,.85)*rip*.075*ripA;
  float hgt=n1.b*.7+n2.b*.3;
  // frozen ponds
  float iceN=texture(uNoise,wp/6100.+.21).b*.8+n1.b*.2+n2.b*.05;
  float ice=smoothstep(.700,.712,iceN);
  float bank=smoothstep(.676,.700,iceN)*(1.-ice);
  // footprints and scuffs, stored in a wrapping texture
  vec2 tp=wp/uTrailSize; float e=1.4/uTrailSize;
  float t0=texture(uTrail,tp).r;
  vec2 tg=vec2(texture(uTrail,tp+vec2(e,0.)).r-texture(uTrail,tp-vec2(e,0.)).r,
               texture(uTrail,tp+vec2(0.,e)).r-texture(uTrail,tp-vec2(0.,e)).r);
  g+=tg*1.5*(1.-ice);
  float soot=texture(uTrail,tp).g;
  vec3 snow=mix(vec3(.84,.90,.96),vec3(.97,.985,1.),smoothstep(.25,.65,hgt));
  snow=mix(snow,snow*vec3(.66,.78,.92),t0*.62);
  snow=mix(snow,vec3(.62,.75,.86),bank*.55);
  // ice: deep teal with drifting snow and cracks
  float crack=abs(n2.b-.5); crack=smoothstep(.018,.0,crack)+.5*smoothstep(.012,0.,abs(n3.b-.5));
  vec3 iceC=mix(vec3(.16,.38,.46),vec3(.34,.60,.68),n2.b);
  iceC+=crack*vec3(.30,.36,.36);
  iceC=mix(iceC,snow,smoothstep(.56,.78,n2.b*.6+n3.b*.4)*.65);
  vec3 alb=mix(snow,iceC,ice);
  alb=mix(alb,vec3(.13,.12,.14),soot*.7);
  g*=mix(1.,.25,ice);
  vec2 sp=uv;
  vec3 pt=texture(uLight,sp).rgb*2.;
  vec2 m=texture(uMask,sp).rg;
  // moonlight from the upper left
  float moon=1.+dot(g,vec2(.62,.78))*.95;
  vec3 lit=uAmb*moon*(1.-.42*m.g);
  // lantern with relief and cast shadows
  vec2 ld=(uLan.xy-wp)*vec2(1.,1.18); float d=length(ld);
  float f=clamp(1.-d/uLan.z,0.,1.); f=f*f*(1.6-.6*f)*uLan.w;
  float rel=1.-dot(g,ld/max(d,30.))*1.25*smoothstep(0.,90.,d);
  lit+=uLanCol*f*max(rel,.12)*(1.-.80*m.r);
  float pr=1.;
  for(int i=0;i<6;i++){ vec2 q=uPt[i].xy-wp; float pd=length(q); pr-=dot(g,q/max(pd,20.))*uPt[i].w*clamp(1.-pd/uPt[i].z,0.,1.); }
  lit+=pt*clamp(pr,.35,1.8);
  // aurora washing over the snow
  float au=texture(uNoise,vec2(wp.x/2300.+uTime*.006,wp.y/900.-uTime*.012)).b;
  float au2=texture(uNoise,vec2(wp.x/1500.-uTime*.009,wp.y/700.+uTime*.008)).b;
  lit+=uAur*smoothstep(.45,.85,au*.6+au2*.55);
  // knee: snow glows but never burns out
  float mx=max(lit.r,max(lit.g,lit.b)); if(mx>.72) lit*=(.72+.36*(1.-exp(-(mx-.72)*1.5)))/mx;
  vec3 c=alb*lit;
  // mirror glints on ice, sparkles on snow
  c+=ice*uLanCol*f*smoothstep(.55,.9,n3.b+.25*n2.b)*.35;
  vec2 cell=floor(wp/2.6); float h=hash(cell);
  float tw=step(.9945,h)*pow(max(0.,sin(h*900.+uCam.x*.05+uCam.y*.04+uTime*1.4)),6.);
  c+=tw*(1.-ice)*(uLanCol*f*1.5+uAmb*.8)*uGlit;
  o=vec4(c,1.);
}`;

  const FADE_FS = HEAD + `out vec4 o; uniform vec4 uC; void main(){ o=uC; }`;

  const BRIGHT_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx;
vec3 s(vec2 d){ return texture(uTex,uv+d*uPx).rgb; }
void main(){ vec3 c=(s(vec2(-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.)))*.25;
  float l=max(c.r,max(c.g,c.b)); float k=max(0.,l-1.02)/max(l,1e-4); o=vec4(min(c*k,vec3(4.)),1.); }`;
  const DOWN_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx;
void main(){ vec3 c=texture(uTex,uv).rgb*4.;
  c+=texture(uTex,uv+uPx*vec2(-1.,-1.)).rgb+texture(uTex,uv+uPx*vec2(1.,-1.)).rgb+texture(uTex,uv+uPx*vec2(-1.,1.)).rgb+texture(uTex,uv+uPx).rgb;
  o=vec4(c/8.,1.); }`;
  const UP_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx;
void main(){ vec3 c=vec3(0.);
  c+=texture(uTex,uv+uPx*vec2(-2.,0.)).rgb+texture(uTex,uv+uPx*vec2(2.,0.)).rgb+texture(uTex,uv+uPx*vec2(0.,2.)).rgb+texture(uTex,uv+uPx*vec2(0.,-2.)).rgb;
  c+=2.*(texture(uTex,uv+uPx*vec2(-1.,1.)).rgb+texture(uTex,uv+uPx*vec2(1.,1.)).rgb+texture(uTex,uv+uPx*vec2(1.,-1.)).rgb+texture(uTex,uv+uPx*vec2(-1.,-1.)).rgb);
  o=vec4(c/12.,1.); }`;

  const FINAL_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D uTex,uBloom,uNoise; uniform vec4 uCam; uniform float uTime;
uniform vec3 uFog; uniform float uFogA; uniform vec4 uLan; uniform vec3 uHurt; uniform float uCold; uniform vec3 uGrade; uniform float uVig;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 q=uv-.5; vec3 c=texture(uTex,uv).rgb;
  vec2 wp=(uv*2.-1.)/uCam.zw+uCam.xy;
  // drifting mist that the lantern burns away
  float m=texture(uNoise,wp/1700.+vec2(uTime*.010,uTime*.004)).b*.6+texture(uNoise,wp/760.-vec2(uTime*.018,-uTime*.006)).b*.4;
  float d=length(wp-uLan.xy)/uLan.z;
  float fog=smoothstep(.42,.80,m)*uFogA*smoothstep(.25,1.15,d);
  c=mix(c,uFog,fog);
  c+=texture(uBloom,uv).rgb*.8;
  float r2=dot(q,q);
  c*=mix(1.,1.-uVig,smoothstep(.12,.62,r2));
  c*=uGrade;
  c=c*(1.+c*.12)/(1.+c*.42)*1.18; // soft shoulder
  // frost creeping in from the edges when cold or hurt
  float fr=texture(uNoise,uv*vec2(1.6,1.)*1.3).b*.6+texture(uNoise,uv*4.1).b*.4;
  float edge=smoothstep(.16,.52,r2+(fr-.5)*.22);
  c=mix(c,vec3(.80,.92,1.),edge*uCold*.75);
  c=mix(c,uHurt,edge*max(uHurt.r,0.)*.62);
  c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.018;
  o=vec4(c,1.);
}`;

  const TITLE_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D uNoise; uniform float uTime; uniform float uAspect; uniform float uDawn;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 p=vec2((uv.x-.5)*uAspect,1.-uv.y); // y: 0 top .. 1 bottom
  float y=p.y;
  vec3 top=mix(vec3(.018,.075,.125),vec3(.20,.32,.50),uDawn);
  vec3 mid=mix(vec3(.045,.215,.275),vec3(.96,.62,.50),uDawn);
  vec3 low=mix(vec3(.30,.52,.55),vec3(1.,.86,.62),uDawn);
  vec3 c=mix(top,mid,smoothstep(0.,.48,y)); c=mix(c,low,smoothstep(.40,.80,y));
  // stars
  vec2 g=p*vec2(95.,95.); vec2 id=floor(g); float h=hash(id);
  vec2 f=fract(g)-.5-(vec2(hash(id+7.),hash(id+13.))-.5)*.6;
  float st=smoothstep(.13,.0,length(f))*step(.93,h)*(.45+.55*sin(uTime*(1.+h*3.)+h*80.));
  c+=st*smoothstep(.62,.1,y)*vec3(.9,.96,1.)*(1.-uDawn);
  // aurora: hanging curtains, folded by noise
  float a=0.; vec3 ac=vec3(0.);
  for(int i=0;i<3;i++){
    float k=float(i);
    float w=texture(uNoise,vec2(p.x*.10+k*.31+uTime*.0045*(1.+k*.4),.13+k*.27)).b-.5;
    float w2=texture(uNoise,vec2(p.x*.42-k*.2-uTime*.010,.5+k*.17)).b-.5;
    float base=.33+k*.065+w*.52+w2*.10;
    float ray=texture(uNoise,vec2(p.x*1.9+w*2.+uTime*.012,.7+k*.1)).b;
    float dy=base-y;
    float v=smoothstep(-.012,.012,dy)*exp(-max(dy,0.)*(6.2-k*1.0))*(.35+1.25*ray*ray);
    ac+=v*mix(mix(vec3(.10,.85,.55),vec3(.20,.80,.78),k*.5),vec3(.62,.32,.72),smoothstep(.05,.34,dy))*(.62-k*.12);
  }
  c+=ac*(1.-uDawn);
  // moon
  vec2 mp=p-vec2(uAspect*.27,.205); float md=length(mp);
  float disc=smoothstep(.0705,.0675,md);
  float cr=texture(uNoise,mp*2.4+.3).b;
  float sea=smoothstep(.44,.60,cr)*.17+smoothstep(.03,.075,length(mp-vec2(.016,.014)))*.10;
  c=mix(c,vec3(.90,.93,.86)*(.94-sea),disc*(1.-uDawn*.8));
  c+=vec3(.40,.56,.56)*exp(-max(md-.069,0.)*11.)*.34*(1.-disc)*(1.-uDawn);
  // sun
  vec2 s=p-vec2(uAspect*.02,.70+.2*(1.-uDawn)); c+=vec3(1.,.72,.38)*exp(-length(s)*3.4)*uDawn*1.2;
  o=vec4(c,1.);
}`;

  class Renderer {
    constructor(canvas) {
      const gl = (this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }));
      if (!gl) throw new Error('webgl2');
      this.canvas = canvas;
      this.half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
      gl.getExtension('OES_texture_float_linear');
      this.prog = {
        sprite: this.program(SPRITE_VS, SPRITE_FS),
        flat: this.program(SPRITE_VS, FLAT_FS),
        ground: this.program(FULL_VS, GROUND_FS),
        fade: this.program(FULL_VS, FADE_FS),
        bright: this.program(FULL_VS, BRIGHT_FS),
        down: this.program(FULL_VS, DOWN_FS),
        up: this.program(FULL_VS, UP_FS),
        final: this.program(FULL_VS, FINAL_FS),
        title: this.program(FULL_VS, TITLE_FS),
      };
      this.layers = {};
      for (const [k, n] of Object.entries({ mask: 2048, moon: 1024, decal: 1024, sprite: 4096, glow: 4096, light: 512, text: 1024, trail: 512, soot: 64 })) this.layers[k] = new Layer(n);
      this.vao = gl.createVertexArray();
      this.vbo = gl.createBuffer();
      this.ibo = gl.createBuffer();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      this.vboSize = 0;
      const attr = (i, n, type, norm, off) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, type, norm, VERT_BYTES, off);
      };
      attr(0, 2, gl.FLOAT, false, 0);
      attr(1, 2, gl.FLOAT, false, 8);
      attr(2, 1, gl.FLOAT, false, 16);
      attr(3, 4, gl.UNSIGNED_BYTE, true, 20);
      attr(4, 4, gl.UNSIGNED_BYTE, true, 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      this.idxQuads = 0;
      this.empty = gl.createVertexArray();
      this.TRAIL = 2048; // world units covered by the footprint texture
      this.trail = this.target(1536, 1536, { wrap: gl.REPEAT });
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.trail.fb);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.noise = this.makeNoise();
      this.cam = { x: 0, y: 0, zoom: 1 };
      this.fadeT = 0;
      this.w = this.h = 0;
    }

    program(vs, fs) {
      const gl = this.gl, p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(t);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + src.slice(0, 200));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i).name;
        u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    }

    target(w, h, o = {}) {
      const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (o.half && this.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.wrap || gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.wrap || gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb, w, h };
    }

    makeNoise() {
      const n = EE.NOISE_N, gl = this.gl, tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, EE.noisePixels());
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    }

    texture(canvas, mip) {
      const gl = this.gl, tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    setAtlas(canvas) {
      this.atlas = this.texture(canvas, true);
    }

    resize(cssW, cssH, ratio) {
      const gl = this.gl;
      const w = Math.max(2, Math.round(cssW * ratio)), h = Math.max(2, Math.round(cssH * ratio));
      if (w === this.w && h === this.h) return;
      this.w = w;
      this.h = h;
      this.canvas.width = w;
      this.canvas.height = h;
      const drop = (t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };
      drop(this.scene); drop(this.light); drop(this.mask);
      (this.mips || []).forEach(drop);
      this.scene = this.target(w, h, { half: true });
      this.light = this.target(Math.ceil(w / 4), Math.ceil(h / 4), { half: true });
      this.mask = this.target(Math.ceil(w / 2), Math.ceil(h / 2));
      this.mips = [];
      for (let i = 0, mw = w >> 1, mh = h >> 1; i < 5 && mw > 8 && mh > 8; i++, mw >>= 1, mh >>= 1) this.mips.push(this.target(mw, mh, { half: true }));
    }

    use(name) {
      const pr = this.prog[name];
      this.gl.useProgram(pr.p);
      return pr.u;
    }
    bind(unit, tex, loc) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (loc) gl.uniform1i(loc, unit);
    }
    to(t) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
      gl.viewport(0, 0, t ? t.w : this.w, t ? t.h : this.h);
    }
    full() {
      const gl = this.gl;
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    draw(layer) {
      const n = layer.n;
      layer.n = 0;
      if (!n) return;
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      if (n > this.idxQuads) {
        const q = (this.idxQuads = Math.max(4096, n * 2)), idx = new Uint32Array(q * 6);
        for (let i = 0, j = 0, v = 0; i < q; i++, v += 4) { idx[j++] = v; idx[j++] = v + 1; idx[j++] = v + 2; idx[j++] = v; idx[j++] = v + 2; idx[j++] = v + 3; }
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(layer.buf, 0, n * 4 * VERT_BYTES), gl.STREAM_DRAW);
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_INT, 0);
    }

    camVec() {
      const z = this.cam.zoom; // css pixels per world unit times ratio
      return [this.cam.x, this.cam.y, (2 * z) / this.w, (-2 * z) / this.h];
    }

    // Draws a frame of play. env carries light colours and post settings.
    frame(env, dt) {
      const gl = this.gl, L = this.layers, cam = this.camVec();
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);

      // footprints
      const tc = [this.TRAIL / 2, this.TRAIL / 2, 2 / this.TRAIL, 2 / this.TRAIL];
      this.to(this.trail);
      this.fadeT += dt;
      if (this.fadeT > 0.16) {
        this.fadeT = 0;
        const u = this.use('fade');
        gl.uniform4f(u.uC, 1.01 / 255, 1.01 / 255, 0, 0);
        gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.full();
      }
      if (L.trail.n || L.soot.n) {
        const u = this.use('flat');
        gl.uniform4fv(u.uCam, tc);
        this.bind(0, this.atlas, u.uTex);
        gl.blendEquation(gl.MAX);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.colorMask(true, false, false, false);
        this.draw(L.trail);
        gl.colorMask(false, true, false, false);
        this.draw(L.soot);
        gl.colorMask(true, true, true, true);
      }
      gl.blendEquation(gl.FUNC_ADD);

      // point lights
      this.to(this.light);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      let u = this.use('flat');
      gl.uniform4fv(u.uCam, cam);
      this.bind(0, this.atlas, u.uTex);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.draw(L.light);

      // shadows: lantern in red, moon in green
      this.to(this.mask);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(gl.MAX);
      this.draw(L.mask);
      this.draw(L.moon);
      gl.blendEquation(gl.FUNC_ADD);

      // snow
      this.to(this.scene);
      gl.disable(gl.BLEND);
      u = this.use('ground');
      gl.uniform4fv(u.uCam, cam);
      gl.uniform1f(u.uTime, env.time);
      gl.uniform1f(u.uTrailSize, this.TRAIL);
      gl.uniform3fv(u.uAmb, env.amb);
      gl.uniform4fv(u.uLan, env.lan);
      gl.uniform3fv(u.uLanCol, env.lanCol);
      gl.uniform4fv(u.uPt, env.pts);
      gl.uniform3fv(u.uAur, env.aur);
      gl.uniform1f(u.uGlit, 1);
      this.bind(0, this.noise, u.uNoise);
      this.bind(1, this.trail.tex, u.uTrail);
      this.bind(2, this.light.tex, u.uLight);
      this.bind(3, this.mask.tex, u.uMask);
      this.full();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // lit sprites
      u = this.use('sprite');
      gl.uniform4fv(u.uCam, cam);
      gl.uniform3fv(u.uAmb, env.sprAmb);
      gl.uniform4fv(u.uLan, env.lan);
      gl.uniform3fv(u.uLanCol, env.lanCol);
      this.bind(0, this.atlas, u.uTex);
      this.bind(1, this.light.tex, u.uLight);
      this.draw(L.decal);
      this.draw(L.sprite);

      // glows, then readable text
      u = this.use('flat');
      gl.uniform4fv(u.uCam, cam);
      this.bind(0, this.atlas, u.uTex);
      this.draw(L.glow);
      this.draw(L.text);
      this.post(env, cam);
    }

    post(env, cam) {
      const gl = this.gl;
      gl.disable(gl.BLEND);
      let src = this.scene, u;
      for (let i = 0; i < this.mips.length; i++) {
        const t = this.mips[i];
        this.to(t);
        u = this.use(i ? 'down' : 'bright');
        gl.uniform2f(u.uPx, 0.5 / t.w, 0.5 / t.h);
        this.bind(0, src.tex, u.uTex);
        this.full();
        src = t;
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      u = this.use('up');
      for (let i = this.mips.length - 1; i > 0; i--) {
        this.to(this.mips[i - 1]);
        gl.uniform2f(u.uPx, 0.5 / this.mips[i].w, 0.5 / this.mips[i].h);
        this.bind(0, this.mips[i].tex, u.uTex);
        this.full();
      }
      gl.disable(gl.BLEND);
      this.to(null);
      u = this.use('final');
      this.bind(0, this.scene.tex, u.uTex);
      this.bind(1, this.mips[0].tex, u.uBloom);
      this.bind(2, this.noise, u.uNoise);
      gl.uniform4fv(u.uCam, cam);
      gl.uniform1f(u.uTime, env.time);
      gl.uniform3fv(u.uFog, env.fog);
      gl.uniform1f(u.uFogA, env.fogA);
      gl.uniform4fv(u.uLan, env.lan);
      gl.uniform3fv(u.uHurt, env.hurt);
      gl.uniform1f(u.uCold, env.cold);
      gl.uniform3fv(u.uGrade, env.grade);
      gl.uniform1f(u.uVig, env.vig);
      this.full();
      gl.enable(gl.BLEND);
    }

    // Title picture: painted sky shader, then textured parallax strips.
    title(time, dawn, strips, env) {
      const gl = this.gl, L = this.layers;
      this.to(this.scene);
      gl.disable(gl.BLEND);
      let u = this.use('title');
      this.bind(0, this.noise, u.uNoise);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uAspect, this.w / this.h);
      gl.uniform1f(u.uDawn, dawn);
      this.full();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const cam = this.camVec();
      u = this.use('flat');
      gl.uniform4fv(u.uCam, cam);
      for (const s of strips) {
        L.decal.quad4({ u0: 0, v0: 0, u1: 1, v1: 1 }, s.x, s.y, s.x + s.w, s.y, s.x + s.w, s.y + s.h, s.x, s.y + s.h, 0, s.tint, 0);
        this.bind(0, s.tex, u.uTex);
        this.draw(L.decal);
        if (s.after) {
          s.after(L.glow);
          this.bind(0, this.atlas, u.uTex);
          this.draw(L.glow);
        }
      }
      this.bind(0, this.atlas, u.uTex);
      this.draw(L.glow);
      this.post(env, cam);
    }
  }
  EE.Renderer = Renderer;
  EE.Layer = Layer;
})(globalThis.EE = globalThis.EE || {});
