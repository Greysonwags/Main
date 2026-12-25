/* All sound is synthesised here: effects from short envelopes and filtered
 * noise, music from a small sequencer that writes its own tune per world. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const clamp = MG.clamp;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const SONGS = {
    meadow: { bpm: 102, chords: [[60, 64, 67], [65, 69, 72], [57, 60, 64], [55, 59, 62]], scale: [0, 2, 4, 7, 9], root: 72, lead: 'whistle', pluck: 'uke', drum: 'shaker', swing: 0.12 },
    cove: { bpm: 94, chords: [[62, 65, 69], [60, 64, 67], [58, 62, 65], [57, 61, 64]], scale: [0, 2, 3, 5, 7, 9, 10], root: 74, lead: 'marimba', pluck: 'marimba', drum: 'conga', swing: 0.06 },
    orbit: { bpm: 112, chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], scale: [0, 3, 5, 7, 10], root: 69, lead: 'glass', pluck: 'arp', drum: 'kit', swing: 0 },
  };

  class Sound {
    constructor(settings) { this.settings = settings; this.ctx = null; this.theme = null; this.lastWall = 0; }

    /** Browsers only allow audio after a gesture, so this runs on the first one. */
    start() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      const c = this.ctx = new AC();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(c.destination);
      this.sfx = c.createGain(); this.music = c.createGain(); this.wet = c.createGain();
      this.sfx.connect(comp); this.music.connect(comp);
      const rv = c.createConvolver(), n = c.sampleRate * 1.3, buf = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
      rv.buffer = buf; this.wet.gain.value = 0.22; this.wet.connect(rv); rv.connect(comp);
      this.sfx.connect(this.wet);
      const noise = this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = noise.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      // A looping rumble whose level and pitch follow the rolling ball.
      const roll = c.createBufferSource(); roll.buffer = noise; roll.loop = true;
      this.rollF = c.createBiquadFilter(); this.rollF.type = 'bandpass'; this.rollF.Q.value = 0.9; this.rollF.frequency.value = 300;
      this.rollG = c.createGain(); this.rollG.gain.value = 0;
      roll.connect(this.rollF); this.rollF.connect(this.rollG); this.rollG.connect(this.sfx); roll.start();
      this.volumes();
      if (this.theme) this.play(this.theme);
    }
    volumes() {
      if (!this.ctx) return;
      this.sfx.gain.value = Math.pow(this.settings.sound, 1.6) * 2.6;
      this.music.gain.value = Math.pow(this.settings.music, 1.6) * 0.85;
    }

    // --- voices --------------------------------------------------------------
    tone(o) {
      const c = this.ctx; if (!c) return;
      const t = (o.at || c.currentTime) + (o.delay || 0), osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.slide || o.len));
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.len);
      let out = osc;
      if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t + o.len); f.Q.value = o.q || 0.7; osc.connect(f); out = f; }
      out.connect(g); g.connect(o.bus || this.sfx);
      osc.start(t); osc.stop(t + o.len + 0.05);
    }
    hiss(o) {
      const c = this.ctx; if (!c) return;
      const t = (o.at || c.currentTime) + (o.delay || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noiseBuf; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.f, t);
      if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.len);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.v, t + (o.a || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.len);
      s.connect(f); f.connect(g); g.connect(o.bus || this.sfx); s.start(t, Math.random()); s.stop(t + o.len + 0.05);
    }

    // --- effects ----------------------------------------------------------------
    putt(v) { const k = clamp(v / 18, 0.12, 1); this.hiss({ f: 2400, len: 0.04, v: 0.5 * k, q: 1.4 }); this.tone({ f: 560, to: 210, len: 0.09, v: 0.5 * k, type: 'triangle' }); this.tone({ f: 1500, len: 0.03, v: 0.16 * k }); }
    wall(v) {
      if (!this.ctx || this.ctx.currentTime - this.lastWall < 0.03) return;
      this.lastWall = this.ctx.currentTime;
      const k = clamp(v / 12, 0.05, 1), d = 0.94 + Math.random() * 0.12;
      if (this.theme === 'orbit') { this.tone({ f: 620 * d, to: 380, len: 0.16, v: 0.24 * k, type: 'triangle' }); this.tone({ f: 1240 * d, len: 0.22, v: 0.1 * k }); }
      else { this.tone({ f: 330 * d, to: 240, len: 0.09, v: 0.45 * k, type: 'triangle' }); this.tone({ f: 760 * d, len: 0.05, v: 0.2 * k }); this.hiss({ f: 1500, len: 0.03, v: 0.25 * k }); }
    }
    thud(v) { const k = clamp(v / 10, 0.08, 1); this.tone({ f: 170, to: 80, len: 0.13, v: 0.5 * k }); this.hiss({ f: 500, len: 0.06, v: 0.3 * k }); }
    land(v) { const k = clamp(v / 9, 0.08, 1); this.tone({ f: 130, to: 65, len: 0.12, v: 0.5 * k }); this.hiss({ f: 900, to: 300, len: 0.09, v: 0.22 * k }); }
    bumper() { const n = 60 + Math.floor(Math.random() * 5) * 3; this.tone({ f: hz(n), to: hz(n + 19), slide: 0.09, len: 0.22, v: 0.3, type: 'square', lp: 2600 }); this.tone({ f: hz(n + 24), len: 0.3, v: 0.14 }); this.hiss({ f: 3000, len: 0.04, v: 0.25 }); }
    ball(v) { const k = clamp(v / 8, 0.1, 1); this.tone({ f: 1900, to: 1500, len: 0.06, v: 0.4 * k }); this.hiss({ f: 4200, len: 0.02, v: 0.35 * k }); }
    boing() { this.tone({ f: 170, to: 560, slide: 0.22, len: 0.36, v: 0.4, type: 'triangle' }); this.tone({ f: 340, to: 1120, slide: 0.22, len: 0.3, v: 0.14 }); }
    boost() { this.hiss({ f: 500, to: 3800, len: 0.42, v: 0.34, q: 1.6 }); this.tone({ f: 130, to: 520, len: 0.4, v: 0.16, type: 'sawtooth', lp: 1200 }); }
    portal() { for (let i = 0; i < 5; i++) this.tone({ f: hz(70 + i * 4), to: hz(82 + i * 4), len: 0.3, v: 0.12, delay: i * 0.035 }); this.hiss({ f: 800, to: 5000, len: 0.35, v: 0.12, q: 3 }); }
    load() { for (let i = 0; i < 5; i++) this.hiss({ f: 1700 + i * 200, len: 0.04, v: 0.3, delay: i * 0.13, q: 4 }); this.tone({ f: 90, to: 160, len: 0.75, v: 0.2 }); }
    fire() { this.tone({ f: 150, to: 36, len: 0.55, v: 0.95 }); this.hiss({ f: 1600, to: 130, len: 0.6, v: 0.85, type: 'lowpass' }); }
    button() { this.tone({ f: 220, len: 0.07, v: 0.35, type: 'square', lp: 900 }); [67, 71, 74, 79].forEach((n, i) => this.tone({ f: hz(n), len: 0.2, v: 0.2, delay: 0.09 + i * 0.07, type: 'triangle' })); }
    coin() { this.tone({ f: hz(83), len: 0.09, v: 0.2, type: 'square', lp: 5000 }); this.tone({ f: hz(88), len: 0.38, v: 0.22, delay: 0.075, type: 'square', lp: 5000 }); }
    whoosh() { this.hiss({ f: 380, to: 1500, len: 0.55, v: 0.22, q: 1.2 }); }
    rim(v) { this.tone({ f: 1100, len: 0.12, v: 0.3 * clamp(v / 6, 0.2, 1), type: 'triangle' }); this.hiss({ f: 2800, len: 0.03, v: 0.2 }); }
    out(kind) {
      if (kind === 'lava') { this.hiss({ f: 5200, to: 900, len: 1.1, v: 0.4, q: 0.6 }); this.tone({ f: 120, to: 50, len: 0.5, v: 0.5 }); }
      else if (kind === 'space') { this.tone({ f: 940, to: 90, len: 1.1, v: 0.26, type: 'triangle' }); this.tone({ f: 950, to: 85, len: 1.1, v: 0.1, type: 'sawtooth', lp: 900 }); }
      else if (kind === 'grass' || kind === 'sand') { this.hiss({ f: 1400, to: 500, len: 0.3, v: 0.4 }); this.tone({ f: hz(55), to: hz(50), len: 0.35, v: 0.25, delay: 0.12, type: 'triangle' }); }
      else { this.hiss({ f: 1900, to: 260, len: 0.6, v: 0.75, q: 0.7 }); this.tone({ f: 260, to: 90, len: 0.25, v: 0.4 }); for (let i = 0; i < 4; i++) this.tone({ f: 380 + Math.random() * 500, to: 900 + Math.random() * 400, len: 0.09, v: 0.12, delay: 0.25 + i * 0.09 }); }
    }
    sink(diff, ace) {
      for (let i = 0; i < 4; i++) this.tone({ f: 420 - i * 45, to: 300 - i * 40, len: 0.07, v: 0.4 - i * 0.07, delay: i * 0.075, type: 'triangle' });
      this.tone({ f: 120, to: 70, len: 0.2, v: 0.5, delay: 0.27 });
      const run = ace ? [72, 76, 79, 84, 88, 91, 96] : diff < 0 ? [72, 76, 79, 84, 88] : diff === 0 ? [72, 76, 79] : diff < 3 ? [69, 72] : [64, 60];
      run.forEach((n, i) => { this.tone({ f: hz(n), len: 0.5, v: 0.24, delay: 0.42 + i * 0.09, type: 'triangle' }); this.tone({ f: hz(n + 12), len: 0.35, v: 0.08, delay: 0.42 + i * 0.09 }); });
      if (diff < 0 || ace) for (let i = 0; i < (ace ? 40 : 18); i++) this.hiss({ f: 1100 + Math.random() * 1700, len: 0.045, v: 0.05 + Math.random() * 0.08, delay: 0.6 + Math.random() * (ace ? 1.9 : 1.1), q: 1.8 });
    }
    star(i) { [79, 83, 88][i] && this.tone({ f: hz([79, 83, 88][i]), len: 0.5, v: 0.26, type: 'triangle' }); }
    click() { this.tone({ f: 720, to: 520, len: 0.05, v: 0.2, type: 'triangle' }); }
    deny() { this.tone({ f: 180, to: 130, len: 0.18, v: 0.25, type: 'square', lp: 700 }); }
    fanfare() { [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]].forEach((ch, i) => ch.forEach((n) => this.tone({ f: hz(n + 12), len: i === 3 ? 1.4 : 0.26, v: 0.15, delay: i * 0.2, type: 'triangle' }))); }
    roll(speed, surface) {
      if (!this.ctx) return;
      const k = clamp(speed / 14, 0, 1), t = this.ctx.currentTime, loud = surface === 'rail' ? 0.34 : surface === 'sand' ? 0.3 : 0.13;
      this.rollG.gain.setTargetAtTime(speed < 0.12 ? 0 : loud * Math.pow(k, 0.7), t, 0.05);
      this.rollF.frequency.setTargetAtTime((surface === 'rail' ? 700 : surface === 'sand' ? 1600 : surface === 'wood' ? 420 : 260) + k * 900, t, 0.05);
    }

    // --- music -------------------------------------------------------------------
    play(theme) {
      if (this.theme === theme && this.timer) return;
      this.theme = theme;
      if (!this.ctx) return;
      this.stop();
      const song = this.song = SONGS[theme], r = MG.rng(MG.hash(theme) + 3);
      // Two motifs, each a bar of eighth notes given as steps up the scale.
      const motif = () => { let s = r.int(0, 4); return Array.from({ length: 8 }, (_, i) => { s = clamp(s + r.pick([-2, -1, -1, 0, 1, 1, 2]), -1, song.scale.length + 2); return r.chance(i % 2 ? 0.42 : 0.72) ? s : null; }); };
      this.motifs = [motif(), motif(), motif()];
      this.step = 0; this.next = this.ctx.currentTime + 0.15;
      this.timer = setInterval(() => this.schedule(), 90);
    }
    stop() { clearInterval(this.timer); this.timer = null; }
    schedule() {
      const c = this.ctx;
      if (c.state !== 'running') return;
      if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05; // tab was asleep
      while (this.next < c.currentTime + 0.35) {
        const s = this.song, len = 60 / s.bpm / 4;
        if (this.settings.music > 0) this.sixteenth(this.step, this.next + (this.step % 4 === 2 ? len * s.swing * 2 : 0), len);
        this.next += len; this.step++;
      }
    }
    voice(kind, m, t, v, len) {
      const b = this.music, f = hz(m);
      if (kind === 'uke') { this.tone({ at: t, f, len: 0.45, v: v * 0.5, type: 'triangle', bus: b, lp: 2600, lpTo: 500 }); this.tone({ at: t, f: f * 2, len: 0.16, v: v * 0.16, type: 'triangle', bus: b }); }
      else if (kind === 'marimba') { this.tone({ at: t, f, len: 0.42, v: v * 0.6, bus: b }); this.tone({ at: t, f: f * 3.9, len: 0.08, v: v * 0.18, bus: b }); }
      else if (kind === 'arp') this.tone({ at: t, f, len: 0.2, v: v * 0.28, type: 'sawtooth', bus: b, lp: 1900, lpTo: 300, q: 6 });
      else if (kind === 'whistle') { this.tone({ at: t, f, len: len * 1.5, v: v * 0.34, bus: b, a: 0.03 }); this.tone({ at: t, f: f * 2.003, len: len, v: v * 0.05, bus: b, a: 0.03 }); }
      else if (kind === 'glass') { this.tone({ at: t, f, len: 1.1, v: v * 0.24, bus: b, a: 0.01 }); this.tone({ at: t, f: f * 2.76, len: 0.5, v: v * 0.06, bus: b }); }
    }
    sixteenth(i, t, len) {
      const s = this.song, bar = Math.floor(i / 16), q = i % 16, ch = s.chords[bar % 4], b = this.music, sect = Math.floor(bar / 8) % 4;
      if (q === 0 || q === 10) this.tone({ at: t, f: hz(ch[0] - 24 + (q && bar % 2 ? 7 : 0)), len: 0.42, v: 0.36, type: 'triangle', bus: b, lp: 700 });
      if (s.pluck === 'arp') { this.voice('arp', ch[[0, 1, 2, 1][q % 4]] + (q % 8 > 3 ? 12 : 0), t, sect === 2 ? 0.5 : 0.8); if (q === 0) for (const n of ch) this.tone({ at: t, f: hz(n), len: len * 15, v: 0.07, type: 'sawtooth', bus: b, a: 0.4, lp: 700 }); }
      else if ([0, 3, 6, 8, 11, 14].includes(q)) { const n = q % 8 === 0 ? ch : [ch[(q >> 1) % 3]]; n.forEach((m, k) => this.voice(s.pluck, m + (s.pluck === 'marimba' ? 0 : 12), t + k * 0.012, 0.5)); }
      if (s.drum === 'shaker' && q % 2 === 0) this.hiss({ at: t, f: 6500, len: 0.05, v: q % 4 === 2 ? 0.12 : 0.05, bus: b, type: 'highpass' });
      if (s.drum === 'conga' && [0, 3, 6, 10, 12, 14].includes(q)) this.tone({ at: t, f: q % 6 === 0 ? 180 : 260, to: q % 6 === 0 ? 120 : 200, len: 0.14, v: 0.24, bus: b });
      if (s.drum === 'kit') { if (q % 8 === 0) this.tone({ at: t, f: 130, to: 42, len: 0.2, v: 0.5, bus: b }); if (q % 8 === 4) this.hiss({ at: t, f: 1900, len: 0.12, v: 0.18, bus: b }); if (q % 2) this.hiss({ at: t, f: 8000, len: 0.03, v: 0.06, bus: b, type: 'highpass' }); }
      if (sect && q % 2 === 0) {
        const m = this.motifs[(bar % 4 === 3 ? 2 : bar % 2) % 3][q / 2];
        if (m !== null) { const n = s.scale.length, oct = Math.floor(m / n); this.voice(s.lead, s.root + s.scale[((m % n) + n) % n] + oct * 12, t, 0.75, len * 2); }
      }
    }
  }
  MG.Sound = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
