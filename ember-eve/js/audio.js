// All sound is synthesised at load: a few seconds of rendered samples, played
// back at different pitches. The score is a small sequencer built around the
// four-note bell figure from Leontovych's "Shchedryk" (1916).
(function (EE) {
  const TAU = Math.PI * 2;
  const A = (EE.audio = { on: false, music: 0.6, sfx: 0.8 });
  let ctx, master, musBus, sfxBus, rev, wind, buf = {}, timer = null;
  const last = {};
  const noise = () => Math.random() * 2 - 1;

  // name: [seconds, function(t, i, state) -> sample]
  const bell = (parts, d) => (t) => { let v = 0; for (const [r, a, k] of parts) v += Math.sin(TAU * r * t) * a * Math.exp(-t * k * d); return v; };
  const lp = (c) => { let y = 0; return (x) => (y += (x - y) * c); };
  const hp = (c) => { const l = lp(c); return (x) => x - l(x); };
  const mk = {
    box: [1.7, () => bell([[440, 0.5, 3.2], [880, 0.16, 5], [1322, 0.1, 7], [2380, 0.09, 13], [3960, 0.04, 22]], 1)],
    tube: [3.4, () => bell([[220, 0.3, 1.2], [440, 0.4, 1.3], [528, 0.2, 1.9], [662, 0.14, 2.2], [884, 0.16, 2.6], [1190, 0.08, 4], [1770, 0.05, 6]], 1)],
    deep: [4.5, () => bell([[55, 0.5, 0.7], [110, 0.42, 0.8], [131, 0.26, 1], [165, 0.2, 1.3], [221, 0.2, 1.6], [297, 0.1, 2.4], [443, 0.07, 3.6]], 1)],
    pluck: [1.4, () => { const n = 401, d = new Float32Array(n), f = lp(0.5); for (let i = 0; i < n; i++) d[i] = f(noise()); let p = 0; return () => { const q = (p + 1) % n, v = d[p]; d[p] = (d[p] + d[q]) * 0.4975; p = q; return v * 0.9; }; }],
    drum: [0.6, () => { const f = lp(0.12); return (t) => Math.sin(TAU * (54 * t + 5.2 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 8) * 0.95 + f(noise()) * Math.exp(-t * 42) * 1.1; }],
    tap: [0.16, () => { const f = lp(0.35); return (t) => f(noise()) * Math.exp(-t * 46) * 0.8 + Math.sin(TAU * 190 * t) * Math.exp(-t * 40) * 0.3; }],
    sleigh: [0.24, () => { const f = hp(0.55); return (t) => f(noise()) * Math.exp(-t * 21) * 0.34 + (Math.sin(TAU * 6130 * t) + Math.sin(TAU * 7420 * t) + Math.sin(TAU * 5210 * t)) * 0.06 * Math.exp(-t * 15); }],
    strike: [0.14, () => { const f = hp(0.25); return (t) => f(noise()) * Math.exp(-t * 34) * Math.min(1, t * 300) * 0.5; }],
    crunch: [0.16, () => { const f = lp(0.22), g = hp(0.05); return (t) => g(f(noise() * (Math.random() < 0.5 ? 1 : 0.2))) * Math.exp(-t * 25) * 1.6; }],
    thump: [0.2, () => { const f = lp(0.1); return (t) => Math.sin(TAU * (92 * t + 2 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 22) * 0.7 + f(noise()) * Math.exp(-t * 30) * 0.8; }],
    boom: [0.75, () => { const f = lp(0.07); return (t) => f(noise()) * Math.exp(-t * 7) * 2.3 + Math.sin(TAU * (48 * t + 4 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 6) * 0.8; }],
    fire: [0.9, () => { const f = lp(0.16); return (t) => f(noise()) * Math.sin(Math.min(1, t * 4) * 1.57) * Math.exp(-t * 4) * 1.7; }],
    whoosh: [0.32, () => { let y = 0; return (t) => { const c = 0.05 + 0.3 * Math.sin((t / 0.32) * Math.PI); y += (noise() - y) * c; return y * Math.sin((t / 0.32) * Math.PI) * 1.1; }; }],
    ice: [0.6, () => bell([[1870, 0.25, 8], [2790, 0.2, 10], [4130, 0.15, 14], [5630, 0.1, 18]], 1)],
    ting: [0.4, () => bell([[2640, 0.3, 11], [3960, 0.18, 14], [5290, 0.08, 18]], 1)],
    fall: [0.46, () => { let p = 0; return (t, i, sr) => { p += (1900 - 2700 * t) / sr; return Math.sin(TAU * p) * 0.2 * Math.sin((t / 0.46) * Math.PI); }; }],
    horn: [2.2, () => { let p = 0, q = 0, r = 0; const f = lp(0.1); return (t, i, sr) => { const b = 98 * (1 + 0.004 * Math.sin(t * 31)); p += b / sr; q += (b * 1.498) / sr; r += (b * 1.004) / sr; const s = (x) => 2 * (x % 1) - 1; return f(s(p) + s(q) * 0.6 + s(r)) * Math.min(1, t * 5) * Math.min(1, (2.2 - t) * 1.4) * 0.62; }; }],
    growl: [1.1, () => { let p = 0; const f = lp(0.13); return (t, i, sr) => { p += (62 + 16 * Math.sin(t * 5)) / sr; return f((2 * (p % 1) - 1) * (0.6 + 0.4 * Math.sin(TAU * 27 * t)) + noise() * 0.35) * Math.sin((t / 1.1) * Math.PI) * 1.3; }; }],
    hiss: [0.9, () => { const f = hp(0.4); return (t) => f(noise()) * Math.min(1, t * 9) * Math.exp(-t * 2.6) * 0.42; }],
    neigh: [0.95, () => { let p = 0; const f = lp(0.3); return (t, i, sr) => { p += (780 - 330 * t + 90 * Math.sin(TAU * 13 * t)) / sr; return f((2 * (p % 1) - 1) * 0.6 + noise() * 0.12) * Math.min(1, t * 14) * Math.exp(-t * 1.8) * 0.5; }; }],
    chain: [0.5, () => { const f = hp(0.5); return (t) => f(noise()) * (Math.sin(t * 150) > 0.3 ? 1 : 0.15) * Math.exp(-t * 4) * 0.35 + Math.sin(TAU * 2310 * t) * 0.08 * Math.exp(-t * 6); }],
    hurt: [0.3, () => { const f = lp(0.2); let p = 0; return (t, i, sr) => { p += (210 - 420 * t) / sr; return Math.sin(TAU * p) * Math.exp(-t * 11) * 0.7 + f(noise()) * Math.exp(-t * 24) * 0.9; }; }],
    tick: [0.05, () => (t) => Math.sin(TAU * 1500 * t) * Math.exp(-t * 110) * 0.35],
  };

  const render = (name) => {
    const [d, f] = mk[name], sr = ctx.sampleRate, n = Math.floor(d * sr), b = ctx.createBuffer(1, n, sr), o = b.getChannelData(0), g = f();
    for (let i = 0; i < n; i++) { const t = i / sr; o[i] = Math.max(-1, Math.min(1, g(t, i, sr))) * Math.min(1, (n - i) / 400); }
    return (buf[name] = b);
  };
  const play = (name, vol, rate, when, bus, pan, wet) => {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf[name] || render(name);
    s.playbackRate.value = rate || 1;
    g.gain.value = vol;
    s.connect(g);
    let out = g;
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); out = p; }
    out.connect(bus);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; out.connect(w); w.connect(rev); }
    s.start(when || 0);
  };

  A.start = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    A.build(ctx);
    A.on = true;
    clearInterval(timer);
    timer = setInterval(sequence, 60);
    // render the rest of the samples a little at a time
    const names = Object.keys(mk); const next = () => { const n = names.shift(); if (!n) return; if (!buf[n]) render(n); setTimeout(next, 12); }; next();
  };
  A.build = (c) => {
    ctx = c;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.85; master.connect(comp); comp.connect(ctx.destination);
    musBus = ctx.createGain(); sfxBus = ctx.createGain(); musBus.connect(master); sfxBus.connect(master);
    rev = ctx.createConvolver(); const n = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let y = 0; for (let i = 0; i < n; i++) { y += (noise() - y) * 0.45; d[i] = y * Math.pow(1 - i / n, 2.8); } }
    rev.buffer = ir; const rg = ctx.createGain(); rg.gain.value = 0.5; rev.connect(rg); rg.connect(master);
    // wind
    const wb = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), wd = wb.getChannelData(0); let y = 0; for (let i = 0; i < wd.length; i++) { y += (noise() - y) * 0.04; wd[i] = y * 3 * Math.min(1, i / 9000, (wd.length - i) / 9000); }
    const ws = ctx.createBufferSource(); ws.buffer = wb; ws.loop = true; const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 480; wf.Q.value = 1.1; wind = ctx.createGain(); wind.gain.value = 0.12;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 260; lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    ws.connect(wf); wf.connect(wind); wind.connect(sfxBus); ws.start();
    A.volumes();
  };
  A.volumes = () => { if (!ctx) return; const t = ctx.currentTime; musBus.gain.setTargetAtTime(A.music * LOUD[mode], t, 0.3); sfxBus.gain.setTargetAtTime(A.sfx, t, 0.05); };
  A.suspend = (v) => { if (ctx) v ? ctx.suspend() : ctx.resume(); };

  // ------------------------------------------------------------------ score
  // Notes are semitones from A4. One bar is six eighths.
  const N = { D3: -31 + 12, G2: -26, F2: -28, Eb2: -30, D2: -31, C2: -33, Bb1: -35, A1: -36, G3: -14, A3: -12, Bb3: -11, C4: -9, D4: -7, Eb4: -6, F4: -4, Gb4: -3, G4: -2, A4: 0, Bb4: 1, C5: 3, D5: 5, Eb5: 6, F5: 8, G5: 10, A5: 12, Bb5: 13 };
  const os = (a, b, c) => [[0, a], [2, b], [3, a], [4, c]];
  const ch = { Gm: ['G3', 'Bb3', 'D4'], F: ['F4', 'A3', 'C4'], Eb: ['Eb4', 'G3', 'Bb3'], D: ['D4', 'Gb4', 'A3'], Cm: ['C4', 'Eb4', 'G3'], Bb: ['Bb3', 'D4', 'F4'] };
  const bar = (m, bass, c, hi) => ({ m, bass, c, hi });
  const SEC = {
    A: [bar(os('Bb4', 'A4', 'G4'), 'G2', 'Gm'), bar(os('Bb4', 'A4', 'G4'), 'F2', 'F'), bar(os('Bb4', 'A4', 'G4'), 'Eb2', 'Eb'), bar(os('Bb4', 'A4', 'G4'), 'D2', 'D')],
    B: [bar(os('D5', 'C5', 'Bb4'), 'G2', 'Gm', os('Bb5', 'A5', 'G5')), bar(os('D5', 'C5', 'Bb4'), 'F2', 'F'), bar(os('D5', 'C5', 'Bb4'), 'Eb2', 'Eb', os('Bb5', 'A5', 'G5')), bar(os('D5', 'C5', 'Bb4'), 'D2', 'D')],
    C: [bar([[0, 'G5'], [2, 'F5'], [3, 'Eb5'], [4, 'D5']], 'Eb2', 'Eb'), bar([[0, 'Eb5'], [2, 'D5'], [3, 'C5'], [4, 'Bb4']], 'C2', 'Cm'), bar([[0, 'C5'], [2, 'Bb4'], [3, 'A4'], [4, 'G4']], 'A1', 'F'), bar([[0, 'A4'], [2, 'Bb4'], [3, 'C5'], [4, 'D5']], 'D2', 'D')],
    E: [bar([[0, 'D4'], [1, 'G4'], [2, 'A4'], [3, 'Bb4'], [4, 'C5'], [5, 'D5']], 'Bb1', 'Bb'), bar([[0, 'Eb5'], [2, 'D5'], [4, 'C5']], 'C2', 'Cm'), bar([[0, 'D4'], [1, 'Gb4'], [2, 'A4'], [3, 'C5'], [4, 'Bb4'], [5, 'A4']], 'D2', 'D'), bar(os('Bb4', 'A4', 'G4'), 'G2', 'Gm')],
    W: [bar(os('D5', 'C5', 'Bb4'), 'Bb1', 'Bb'), bar(os('C5', 'Bb4', 'A4'), 'F2', 'F'), bar(os('Bb4', 'A4', 'G4'), 'G2', 'Gm'), bar([[0, 'G4'], [2, 'A4'], [4, 'Bb4']], 'Eb2', 'Eb')],
  };
  const ORDER = { title: 'AACWAEBW', night: 'AABACCBEAABWCEBB', boss: 'ABABCEAB', dawn: 'WWCW' };
  const LOUD = { title: 2.4, night: 1.4, boss: 1.1, dawn: 1.8 }; // evens out how full each arrangement is
  const TEMPO = { title: 0.31, night: 0.198, boss: 0.168, dawn: 0.27 };
  let mode = 'title', heat = 0, pos = 0, nextT = 0, secI = 0, barI = 0;
  const f = (n) => Math.pow(2, N[n] / 12);
  A.score = (m) => { if (m === mode) return; mode = m; A.volumes(); secI = 0; barI = 0; pos = 0; if (ctx) nextT = Math.max(nextT, ctx.currentTime + 0.08); };
  A.heat = (h) => { heat = h; }; // 0 calm .. 1 frantic
  function pad(notes, t, d, v) {
    for (const n of notes) for (const det of [-6, 5]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 440 * f(n); o.detune.value = det; l.type = 'lowpass'; l.frequency.value = 620 + heat * 700; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * 0.35); g.gain.linearRampToValueAtTime(0, t + d * 1.12);
      o.connect(l); l.connect(g); g.connect(musBus); const w = ctx.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(rev); o.start(t); o.stop(t + d * 1.15);
    }
  }
  A.stepAt = (t) => { // one eighth note
    const ord = ORDER[mode], sec = SEC[ord[secI % ord.length]], b = sec[barI], E = TEMPO[mode], h = mode === 'boss' ? 1 : mode === 'night' ? heat : 0;
    const accent = pos === 0 ? 1.12 : 0.9;
    for (const [p, n] of b.m) if (p === pos) {
      play('box', (mode === 'boss' ? 0.2 : 0.25) * accent, f(n), t, musBus, 0.18, 0.5);
      if (h > 0.45) play('pluck', 0.2 * accent, f(n) * 2, t, musBus, -0.25, 0.15);
      if (mode === 'boss') play('pluck', 0.34 * accent, f(n), t, musBus, -0.1, 0.1);
    }
    if (b.hi && h > 0.3) for (const [p, n] of b.hi) if (p === pos) play('box', 0.11, f(n), t + 0.012, musBus, 0.5, 0.7);
    if (pos === 0) {
      if (mode !== 'title' || barI % 2 === 0) play('pluck', mode === 'title' ? 0.3 : 0.5, 4 * f(b.bass), t, musBus, 0, 0.25);
      if (mode === 'title' || mode === 'dawn' || h > 0.12) pad(ch[b.c], t, E * 6, mode === 'title' ? 0.012 : mode === 'dawn' ? 0.02 : 0.009 + 0.008 * h);
      if (barI === 0 && (mode === 'dawn' || h > 0.6)) play('tube', 0.22, f(b.bass) * 8, t, musBus, 0, 0.7);
    }
    if (h > 0.2 && pos === 3 && mode !== 'title') play('pluck', 0.22, 4 * f(b.bass) * 1.5, t, musBus, 0, 0.1);
    if (mode === 'night' || mode === 'boss') {
      if (h > 0.08 && pos % 2 === 0) play('sleigh', 0.16 + 0.1 * h, 1, t, musBus, 0.3, 0.1);
      if (h > 0.55 && pos % 2) play('sleigh', 0.08, 1.12, t, musBus, 0.3);
      if (h > 0.28 && pos === 0) play('drum', 0.42 + 0.2 * h, 1, t, musBus, 0, 0.2);
      if (h > 0.5 && (pos === 3 || (mode === 'boss' && pos === 5))) play('drum', 0.26 + 0.12 * h, 1.28, t, musBus, 0, 0.15);
      if (h > 0.7 && (pos === 2 || pos === 4)) play('tap', 0.22, 1, t, musBus, -0.2);
      if (mode === 'boss' && pos === 0 && barI % 2 === 0) play('deep', 0.3, f(b.bass) * 4 * (440 / 440), t, musBus, 0, 0.4);
    } else if (mode === 'title' && pos === 0 && barI === 0) play('sleigh', 0.08, 0.95, t, musBus, 0.3, 0.4);
    if (++pos > 5) { pos = 0; if (++barI > 3) { barI = 0; secI++; } }
    return E;
  };
  function sequence() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (nextT < now) nextT = now + 0.05;
    while (nextT < now + 0.28) nextT += A.stepAt(nextT);
  }

  // ------------------------------------------------------------------ effects
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]; // G minor pentatonic from G
  let chain = 0, chainT = 0;
  const say = (name, vol, rate, gap, pan, wet) => { const t = ctx.currentTime; if (t - (last[name] || -9) < (gap || 0.03)) return; last[name] = t; play(name, vol, rate, 0, sfxBus, pan, wet); };
  const vary = (v) => 1 + (Math.random() - 0.5) * (v || 0.16);
  const semi = (n) => Math.pow(2, n / 12);
  const arp = (notes, gap, vol, name) => notes.forEach((n, i) => play(name || 'box', vol, semi(n), ctx.currentTime + i * gap, sfxBus, 0, 0.5));
  A.events = (evs, px, hw) => {
    if (!A.on || !ctx) return;
    for (const e of evs) {
      const pan = ((e.x - px) / hw) * 0.6;
      switch (e.t) {
        case 'shoot': say(e.b === 'candle' ? 'whoosh' : 'strike', 0.16, vary(0.3) * (e.b === 'candle' ? 1.6 : 1), 0.05, pan); break;
        case 'hit': say('thump', e.b ? 0.24 : 0.12, vary(0.3) * (e.b ? 0.8 : 1.25), 0.045, pan); break;
        case 'die': if (!e.a.boss) say('crunch', 0.24, vary(0.4), 0.04, pan); break;
        case 'boom': say(e.b === 'globe' || e.b === 'spire' ? 'ice' : 'boom', e.b === 'spire' ? 0.1 : e.b === 'globe' ? 0.2 : 0.26, vary(0.25) * (e.b === 'candle' ? 1.7 : e.b === 'star' ? 1.35 : 1), 0.06, pan, 0.12); break;
        case 'ring': if (e.b === 'toll') say('deep', 0.4, 2 * semi(-2), 0.12, 0, 0.4); else { say('tube', 0.14, 4 * semi(-2) * vary(0.02), 0.1, 0, 0.3); say('sleigh', 0.3, 1, 0.08); } break;
        case 'lob': case 'throw': say('whoosh', 0.16, vary(0.2) * 1.4, 0.07, pan); break;
        case 'guard': say('box', 0.12, semi(-9) * vary(0.1), 0.08, pan); break;
        case 'ice': say('ice', 0.12, vary(0.2) * 0.8, 0.08, pan); break;
        case 'grab':
          if (e.a === 'spark') { const t = ctx.currentTime; chain = t - chainT < 0.6 ? Math.min(chain + 1, 9) : 0; if (t - (last.sp || -9) > 0.045) { last.sp = t; play('box', 0.13 + 0.04 * e.b, semi(-2 + PENTA[chain]) * 2, 0, sfxBus, 0.1, 0.25); } chainT = t; }
          else if (e.a === 'coin') say('ting', 0.2, vary(0.06), 0.05); else if (e.a !== 'gift') arp([-2, 5, 10], 0.07, 0.22);
          break;
        case 'level': arp([-2, 1, 5, 10, 13], 0.06, 0.26); break;
        case 'evolve': arp([-14, -7, -2, 1, 5, 10, 13, 17], 0.07, 0.3); say('deep', 0.4, 2, 0.1, 0, 0.5); break;
        case 'heal': say('box', 0.12, semi(8), 0.3, 0, 0.4); break;
        case 'hurt': say('hurt', 0.5, vary(0.12), 0.1); break;
        case 'dash': say('whoosh', 0.3, 1, 0.1); break;
        case 'light': say('fire', 0.6, 1, 0.1, pan, 0.2); arp([-14, -7, -2, 3, 5, 10], 0.09, 0.24); break;
        case 'lamp': say('strike', 0.2, 0.8, 0.05, pan); say('box', 0.16, semi(10), 0.05, pan, 0.6); break;
        case 'slam': case 'strike': say('boom', e.t === 'slam' ? 0.7 : 0.4, 0.7, 0.05, pan, 0.2); break;
        case 'boss': say('horn', 0.55, 0.75, 0.5, 0, 0.6); say('drum', 0.8, 0.7, 0.2, 0, 0.4); break;
        case 'bossdown': say('boom', 0.8, 0.5, 0.1, 0, 0.5); arp([-14, -7, -2, 5, 10, 17], 0.1, 0.3, 'tube'); break;
        case 'elite': say('tube', 0.24, 1.5, 0.3, 0, 0.6); break;
        case 'horn': say('horn', 0.3, 1, 0.5, 0, 0.8); break;
        case 'hiss': say('hiss', 0.7, 1, 0.2, pan, 0.2); break;
        case 'leap': case 'swipe': say('whoosh', 0.5, 0.6, 0.1, pan); break;
        case 'neigh': say('neigh', 0.42, vary(0.1), 0.2, pan, 0.5); break;
        case 'bigbell': say('deep', 0.6, 1.5, 0.2, 0, 0.6); break;
        case 'growl': say('growl', 0.7, vary(0.1), 0.2, pan, 0.3); break;
        case 'whip': say('strike', 0.4, 0.6, 0.06, pan); break;
        case 'chain': case 'hook': say('chain', 0.6, e.t === 'hook' ? 1.3 : 0.9, 0.1, pan, 0.2); break;
        case 'fade': say('ice', 0.3, 0.45, 0.1, pan, 0.6); break;
        case 'fuse': say('tick', 0.5, 1.4, 0.08, pan); break;
        case 'spit': say('tap', 0.4, 0.8, 0.06, pan); break;
        case 'clear': say('deep', 0.7, 2.4, 0.1, 0, 0.7); say('tube', 0.4, 2, 0.1, 0, 0.6); break;
        case 'freeze': say('ice', 0.4, 0.6, 0.1, 0, 0.7); break;
        case 'revive': say('fire', 0.7, 0.8, 0.1, 0, 0.4); arp([-14, -7, -2, 5, 10], 0.1, 0.3); break;
        case 'dead': arp([10, 5, 1, -2, -7, -14], 0.18, 0.3); say('deep', 0.6, 1, 0.1, 0, 0.6); break;
      }
    }
  };
  A.ui = (k) => { if (!A.on || !ctx) return; if (k === 'buy') arp([-2, 5, 10], 0.05, 0.24); else if (k === 'no') say('tap', 0.4, 0.6, 0.05); else if (k === 'gift') arp([-2, 1, 5, 8, 10, 13, 17, 22], 0.07, 0.24); else if (k === 'go') { arp([-14, -2, 5, 10], 0.08, 0.26); say('fire', 0.4, 1.2, 0.05, 0, 0.3); } else say('tick', 0.4, 1, 0.02); };
  // For tests: render `sec` seconds of a mode offline and report levels.
  A.probe = async (m, hot, sec) => { const o = new OfflineAudioContext(2, 44100 * sec, 44100); buf = {}; const keep = [ctx, master, musBus, sfxBus, rev, wind]; A.build(o); mode = m; heat = hot; pos = secI = barI = 0; let t = 0.05; while (t < sec) t += A.stepAt(t); const b = await o.startRendering(); let pk = 0, sq = 0; const d = b.getChannelData(0); for (const v of d) { pk = Math.max(pk, Math.abs(v)); sq += v * v; } [ctx, master, musBus, sfxBus, rev, wind] = keep; buf = {}; return { mode: m, heat: hot, peak: +pk.toFixed(3), rmsDb: +(10 * Math.log10(sq / d.length)).toFixed(1) }; };
})(globalThis.EE = globalThis.EE || {});
