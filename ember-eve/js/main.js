// The loop, the controls and the order in which screens follow each other.
(function (EE) {
  const D = EE.data, S = EE.save, A = EE.audio, $ = (q) => document.querySelector(q), STEP = 1 / 60;
  const canvas = $('#game'), load = $('#load');
  let R, V, T, ui, sim = null, mode = 'title', acc = 0, last = 0, hold = 0, opts = [], autoT = 0, autoMax = 1, mem = {}, tick = 0, overT = 0, ratio = 1, slowN = 0, frames = 0, heat = 0, wake = 0, dash = false, back = 'title', bankd = null, tT = 0;
  const G = (EE.game = { get sim() { return sim; }, get mode() { return mode; }, get ratio() { return ratio; }, speed: 1 });

  // ------------------------------------------------------------------ controls
  const keys = new Set(), stick = { on: false, id: 0, x0: 0, y0: 0, x: 0, y: 0, el: null }, mouse = { on: false, x: 0, y: 0 };
  const DIR = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  const clearInput = () => { keys.clear(); mouse.on = false; endStick(); };
  function endStick() { stick.on = false; stick.x = stick.y = 0; if (stick.el) { stick.el.remove(); stick.el = null; } }
  const hands = () => { // what the player is asking for right now
    let x = 0, y = 0;
    for (const k of keys) if (DIR[k]) { x += DIR[k][0]; y += DIR[k][1]; }
    if (stick.on) { x += stick.x; y += stick.y; }
    if (mouse.on && V) { const p = sim.p, sx = innerWidth / 2 + (p.x - V.camX) * V.base, sy = innerHeight / 2 + (p.y - 16 - V.camY) * V.base, dx = mouse.x - sx, dy = mouse.y - sy, m = Math.hypot(dx, dy); if (m > 14) { x += dx / m; y += dy / m; } }
    const g = pad(); if (g) { const [a, b] = g.axes; if (Math.hypot(a, b) > 0.22) { x += a; y += b; } if (g.buttons[0].pressed && !pad.a) dash = true; pad.a = g.buttons[0].pressed; }
    const m = Math.hypot(x, y); return m > 1 ? { x: x / m, y: y / m } : { x, y };
  };
  const pad = () => { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of l) if (g && g.connected && g.axes.length >= 2) return g; return null; };
  let padWas = {};
  function padMenu() { // d-pad and A in the menus, Start to pause
    const g = pad(); if (!g) return; const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed), now = { s: b(9), a: b(0), b: b(1), l: b(14) || g.axes[0] < -0.6, r: b(15) || g.axes[0] > 0.6, u: b(12) || g.axes[1] < -0.6, d: b(13) || g.axes[1] > 0.6 }, hit = (k) => now[k] && !padWas[k];
    if (hit('s')) { if (mode === 'play') act('pause'); else if (mode === 'pause') act('resume'); }
    else if (mode !== 'play') { if (hit('l') || hit('u')) focusBy(-1); if (hit('r') || hit('d')) focusBy(1); if (hit('a') && document.activeElement) document.activeElement.click(); if (hit('b')) escape(); }
    padWas = now;
  }
  function focusBy(d) { const root = $('#ov').hidden ? $('#title') : $('#ov'), l = [...root.querySelectorAll('button:not(:disabled), input')].filter((e) => e.offsetParent !== null || e.getClientRects().length); if (!l.length) return; const i = l.indexOf(document.activeElement); l[(i + d + l.length) % l.length].focus(); }
  function escape() { if (mode === 'pause' && ui.name === 'pause') act('resume'); else if (ui.name && !['level', 'gift', 'end'].includes(ui.name)) act('back'); }

  addEventListener('keydown', (e) => {
    const c = e.code; if (e.ctrlKey || e.metaKey || e.altKey) return;
    document.body.classList.remove('touch');
    if (mode === 'play') {
      if (DIR[c]) { keys.add(c); e.preventDefault(); }
      else if (c === 'Space' || c.startsWith('Shift')) { if (!e.repeat) dash = true; e.preventDefault(); }
      else if ((c === 'Escape' || c === 'KeyP') && !e.repeat) act('pause');
      else if (c === 'KeyT' && !e.repeat) act('flip', 'auto');
      return;
    }
    if (DIR[c] && e.target.type !== 'range') { if (!e.repeat || ui.name !== 'level') focusBy(DIR[c][0] + DIR[c][1]); e.preventDefault(); return; }
    if (ui.name === 'level') { const n = /^(Digit|Numpad)([1-9])$/.exec(c); if (n && performance.now() - ui.at > 320) act('pick', n[2] - 1); else if (c === 'KeyR' && !e.repeat) act('reroll'); if (c === 'Space') e.preventDefault(); return; }
    if (c === 'Space' && ui.name === 'gift' && performance.now() - ui.at < 320) e.preventDefault();
    if ((c === 'Escape' || (c === 'KeyP' && mode === 'pause')) && !e.repeat) escape();
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); if (ui && ui.name === 'level' && e.code === 'Space') e.preventDefault(); });
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'play') return; e.preventDefault();
    if (e.pointerType === 'mouse') { if (e.button === 2) dash = true; else { mouse.on = true; mouse.x = e.clientX; mouse.y = e.clientY; } return; }
    document.body.classList.add('touch');
    if (stick.on) { dash = true; return; }
    Object.assign(stick, { on: true, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
    stick.el = document.createElement('div'); stick.el.id = 'stick'; stick.el.innerHTML = '<i></i>'; stick.el.style.left = e.clientX + 'px'; stick.el.style.top = e.clientY + 'px'; document.body.append(stick.el);
    try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* already gone */ }
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; if (mouse.on && !(e.buttons & 1)) mouse.on = false; return; }
    if (!stick.on || e.pointerId !== stick.id) return;
    let dx = e.clientX - stick.x0, dy = e.clientY - stick.y0; const m = Math.hypot(dx, dy), L = 46;
    if (m > L) { const k = (m - L) / m; if (m > L * 1.6) { stick.x0 += dx * (m - L * 1.6) / m; stick.y0 += dy * (m - L * 1.6) / m; stick.el.style.left = stick.x0 + 'px'; stick.el.style.top = stick.y0 + 'px'; } dx *= 1 - k; dy *= 1 - k; }
    stick.x = m < 7 ? 0 : dx / L; stick.y = m < 7 ? 0 : dy / L; stick.el.firstChild.style.transform = `translate(${dx}px,${dy}px)`;
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (e.pointerType === 'mouse') { if (e.button === 0) mouse.on = false; } else if (e.pointerId === stick.id) endStick(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ------------------------------------------------------------------ screens
  const panel = (n) => ui.show(n, ui[n](), n === 'heroes');
  const auto = () => S.set.auto;
  function act(a, v, el) {
    A.start(); A.volumes();
    switch (a) {
      case 'start': A.ui('go'); begin(); return;
      case 'heroes': ui.peek = S.hero; ui.titleEl.hidden = true; back = 'title'; panel('heroes'); break;
      case 'peek': ui.peek = v; if (S.heroes.includes(v)) { S.hero = v; EE.write(); } ui.redo(ui.heroes()); break;
      case 'frost': S.frost = EE.clamp(S.frost + +v, 0, S.frostMax); EE.write(); ui.redo(ui.heroes()); break;
      case 'hire': { const h = D.heroes[v]; if (S.coins < h.cost || S.heroes.includes(v)) return; S.coins -= h.cost; S.heroes.push(v); S.hero = v; EE.write(); A.ui('buy'); ui.redo(ui.heroes()); return; }
      case 'hearth': if (ui.name !== 'end') ui.titleEl.hidden = true; back = ui.name === 'end' ? 'end' : 'title'; panel('hearth'); break;
      case 'buy': { const l = S.hearth[v] || 0, c = D.hearthCost(v, l); if (l >= D.hearth[v].max || S.coins < c) { A.ui('no'); return; } S.coins -= c; S.hearth[v] = l + 1; EE.write(); A.ui('buy'); ui.redo(ui.hearth()); return; }
      case 'almanac': case 'deeds': ui.titleEl.hidden = true; back = 'title'; panel(a); break;
      case 'tab': ui.redo(ui.almanac(v)); break;
      case 'settings': back = ui.name === 'pause' ? 'pause' : 'title'; ui.titleEl.hidden = true; ui.wipeOk = false; panel('settings'); break;
      case 'askwipe': ui.wipeOk = true; ui.redo(ui.settings()); break;
      case 'wipe': EE.wipe(); ui.wipeOk = false; back = 'title'; if (sim) sim.banked = { coins: 0, killBy: {}, won: true }; home(); break;
      case 'set': S.set[v] = +el.value; A[v] = S.set[v]; A.volumes(); EE.write(); return;
      case 'flip': S.set[v] = !S.set[v]; applySet(); EE.write(); if (ui.name === 'settings') ui.redo(ui.settings()); if (v === 'auto' && mode === 'play') ui.say(S.set.auto ? 'Sit back. I will steer.' : 'Over to you.'); break;
      case 'back': ui.wipeOk = false; if (back === 'pause') { ui.quitOk = false; ui.show('pause', ui.pause(sim)); } else if (back === 'end') showEnd(); else { ui.hide(); ui.title(); } break;
      case 'pause': if (mode !== 'play' || sim.over) return; pause(); break;
      case 'resume': ui.hide(); mode = 'play'; last = 0; focusGame(); break;
      case 'askquit': ui.quitOk = true; ui.redo(ui.pause(sim)); break;
      case 'quit': finish(); break;
      case 'pick': { const o = opts[v]; if (!o || ui.name !== 'level') return; sim.pending--; sim.take(o); A.ui(o.kind === 'evo' ? 'gift' : 'buy'); next(); return; }
      case 'reroll': if (ui.name !== 'level' || sim.rerolls < 1) return; sim.rerolls--; offer(); break;
      case 'skip': sim.pending--; next(); break;
      case 'giftok': next(); break;
      case 'goon': ui.hide(); sim.goOn(); mode = 'play'; last = 0; hudOn(true); focusGame(); ui.say('Then walk on. The night has more.'); break;
      case 'home': home(); break;
    }
    A.ui('tap');
  }
  const focusGame = () => { clearInput(); if (document.activeElement) document.activeElement.blur(); canvas.focus({ preventScroll: true }); };
  const hudOn = (v) => { ui.hudEl.hidden = !v; };
  function applySet() { const s = S.set; A.music = s.music; A.sfx = s.sfx; A.volumes(); if (V) Object.assign(V.opts, { shake: s.shake, numbers: s.numbers, calm: s.calm }); }
  function begin() {
    ui.hide(); ui.titleEl.hidden = true;
    sim = new EE.Sim({ hero: S.hero, frost: S.frost, hearth: { ...S.hearth }, seed: G.seed });
    V.reset(sim); size(); ui.resetHud(); ui.hud(sim); hudOn(true);
    mode = 'play'; acc = 0; last = 0; hold = 0; overT = 0; mem = {}; heat = 0; tick = 0; bankd = null; dash = false; A.score('night'); focusGame();
    const touch = document.body.classList.contains('touch');
    if (!S.hints.move) { const say = (t, ms) => setTimeout(() => { if (mode === 'play') ui.say(t, 'hint'); }, ms); say(touch ? 'Drag anywhere to walk. Your weapons fire on their own.' : 'Walk with WASD, the arrows or a held mouse button. Weapons fire on their own.', 700); say(touch ? 'Tap Dash to slip through a crowd.' : 'Space dashes through a crowd.', 5200); S.hints.move = 1; EE.write(); }
    else ui.say('Last until the sun comes up');
  }
  function home() { sim = null; mode = 'title'; ui.hide(); hudOn(false); ui.title(); A.score('title'); if (!document.body.classList.contains('touch')) $('#b-go').focus({ preventScroll: true }); }
  function pause() { mode = 'pause'; clearInput(); ui.quitOk = false; ui.show('pause', ui.pause(sim)); }
  function finish() { const b = EE.bank(sim); if (bankd) { b.deeds = [...bankd.deeds, ...b.deeds]; b.unlock = [...bankd.unlock, ...b.unlock]; } bankd = b; mode = 'end'; tT = 0; hudOn(false); clearInput(); showEnd(); A.score(b.r.won && !sim.endless ? 'dawn' : 'title'); }
  const sunny = () => mode === 'end' && sim.won && !sim.endless;
  function showEnd() { ui.show('end', ui.end(bankd, sim, auto()), sunny()); autoT = autoMax = 14; }
  // Level cards first, then gifts, then back to the snow.
  function next() {
    hold = 0;
    if (sim.gifts.length) { sim.gifts.pop(); const got = sim.openGift(); mode = 'gift'; clearInput(); ui.show('gift', ui.gift(got, auto())); autoT = autoMax = 2.6 + got.length * 0.6; A.ui('gift'); }
    else if (sim.pending > 0) offer();
    else { ui.hide(); mode = 'play'; last = 0; focusGame(); }
    ui.hud(sim);
  }
  function offer() { opts = sim.options(3); mode = 'level'; clearInput(); ui.show('level', ui.level(sim, opts, auto())); autoT = autoMax = 3.2; }

  // ------------------------------------------------------------------ one frame
  const WHERE = { ring: 'They have you surrounded', stampede: 'Straw goats, charging', flock: 'Ravens overhead', pack: 'Wolves on the wind' };
  function hear(ev) {
    for (const e of ev) {
      if (e.t === 'boss') { ui.say(D.foes[e.a].name, 'loud'); ui.say(e.a === 'krampus' && !sim.endless ? 'He is holding the dawn back. Beat him.' : e.a === 'cat' ? 'Watch where the shadow lands' : e.a === 'mari' ? 'She charges in straight lines' : 'Again'); }
      else if (e.t === 'bossdown') { ui.say(e.a.kind === 'krampus' && !sim.endless ? 'Here comes the sun' : D.foes[e.a.kind].name + ' is beaten', 'loud'); }
      else if (e.t === 'horn') ui.say(WHERE[e.a] || 'Something is coming');
      else if (e.t === 'elite') ui.say(`A great ${D.foes[e.a].name.toLowerCase()} is carrying a gift`);
      else if (e.t === 'light') ui.say(`Brazier lit: +4% damage, and a warm place to stand`);
      else if (e.t === 'evolve') ui.say(D.weapons[e.a].name, 'loud');
      else if (e.t === 'revive') ui.say('Back on your feet', 'loud');
      else if (e.t === 'freeze') ui.say('The watch stops. So do they.');
    }
    if (!S.hints.fire && sim.near && sim.nearD < 260) { ui.say('Stand by the brazier to light it', 'hint'); S.hints.fire = 1; EE.write(); }
  }
  // Cards wait while the sun rises. If you walk on, they are still yours.
  const owed = () => (sim.pending || sim.gifts.length) && !(sim.won && !sim.endless);
  function play(dt) {
    let k = G.speed; if (V.slow > 0) k *= 1 - 0.72 * EE.sat(V.slow); if (hold > 0) k *= 0.25;
    const h = hands(), hd = h.x || h.y; wake = hd ? 1.2 : Math.max(0, wake - dt);
    acc = Math.min(acc + dt * k, STEP * 6 * Math.max(1, G.speed));
    while (acc >= STEP) {
      acc -= STEP;
      let inp = { x: h.x, y: h.y, dash };
      if (auto() && !wake && !dash) { if (tick % 5 === 0) G.pilot = EE.autopilot(sim, mem); inp = G.pilot || inp; }
      tick++; sim.step(STEP, inp); if (G.pilot) G.pilot.dash = false; dash = false;
      if (sim.over || (hold <= 0 && owed())) break;
    }
    V.update(dt * k);
    hear(sim.ev); A.events(sim.ev, sim.p.x, V.hw); sim.ev.length = 0;
    // music follows how bad things are
    let close = 0; for (const e of sim.foes) if (Math.abs(e.x - sim.p.x) < 320 && Math.abs(e.y - sim.p.y) < 240) close++;
    heat += (EE.clamp(0.1 + sim.time / 900 + close / 70 + (sim.p.hp < sim.st.maxhp * 0.35 ? 0.2 : 0), 0, 1) - heat) * Math.min(1, dt * 0.5); A.heat(heat);
    A.score(sim.won && !sim.endless ? 'dawn' : sim.boss ? 'boss' : 'night');
    if (sim.over) { if ((overT += dt) > 1.7) finish(); }
    else if (sim.won && !sim.endless && sim.dawn >= 1) { if ((overT += dt) > 1.4) { overT = 0; finish(); } }
    else if (owed()) { if (hold <= 0) hold = 0.42; else if ((hold -= dt * G.speed) <= 0) next(); }
    ui.hud(sim);
  }
  function autoCards(dt) {
    if (!auto()) return; autoT -= dt * G.speed; const b = $('#abar'); if (b) b.style.transform = `scaleX(${EE.sat(autoT / autoMax)})`;
    const n = $('#anext'); if (n) n.textContent = `Walking for you. The next night starts in ${Math.max(0, Math.ceil(autoT))}.`;
    if (autoT > 0) return; autoT = 1e9;
    if (ui.name === 'level') { let bi = 0; opts.forEach((o, i) => { if (EE.autoScore(sim, o) > EE.autoScore(sim, opts[bi])) bi = i; }); act('pick', bi); }
    else if (ui.name === 'gift') act('giftok'); else if (ui.name === 'end') act('start');
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    const raw = last ? (now - last) / 1000 : STEP, dt = Math.min(raw, 0.1); last = now; frames++;
    padMenu();
    if (!sim) { tT += dt; if (S.set.calm && frames % 2) return; T.draw(tT, ui.name === 'heroes' && ui.peek ? ui.peek : S.hero, 0, S.set.calm); return; }
    if (mode === 'play') { play(dt); watchSpeed(raw); }
    else { autoCards(dt); if (!sim) return; if (sunny()) { tT += dt; T.draw(tT + 40, sim.hero, EE.smooth(0, 1, tT / 5), S.set.calm); return; } if (mode !== 'end' && frames % 3) return; if (mode === 'end') V.update(sim.over ? dt : dt * 0.4); }
    if (sim) V.draw(mode === 'play' ? dt : 0.001);
  }
  // Drops the picture resolution a notch when frames come late, never the game speed.
  function watchSpeed(raw) { if (raw > 0.4) return; slowN += raw > 0.0235 ? 1 : -1.6; slowN = Math.max(0, slowN); if (slowN > 70 && ratio > 0.62) { slowN = 0; ratio = Math.max(0.6, ratio * 0.84); size(); } }
  function size(first) {
    const w = Math.max(240, innerWidth), h = Math.max(200, innerHeight);
    if (first) ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (w * h)));
    if (V) V.resize(w, h, ratio);
  }

  // ------------------------------------------------------------------ start
  const trouble = (t) => { load.classList.remove('off'); load.innerHTML = `<h1>Ember Eve</h1><p>${t}</p>`; };
  async function boot() {
    try { const f = document.fonts, w = (ms) => new Promise((r) => setTimeout(r, ms)); await Promise.race([Promise.all([f.load('800 40px "Grenze Gotisch"'), f.load('700 40px "Grenze Gotisch"'), f.load('700 20px "Alegreya Sans"'), f.load('500 20px "Alegreya Sans"')]), w(2500)]); } catch (e) { /* the fallbacks will do */ }
    await new Promise((r) => setTimeout(r, 30)); // let the loading words paint
    try { R = new EE.Renderer(canvas); } catch (e) { trouble('This game draws with WebGL 2, and this browser would not start it. Try a current Chrome, Edge, Firefox or Safari, or turn on hardware acceleration.'); return; }
    R.setAtlas(EE.bakeAtlas(4096)); V = new EE.View(R); T = new EE.Title(R);
    EE.knitVars(); EE.logo($('#logo')); ui = new EE.UI({ act }); G.ui = ui; G.act = act; G.view = V;
    applySet(); size(true); addEventListener('resize', () => size(true));
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); A.start(); A.volumes(); }, true);
    $('#dash').addEventListener('pointerdown', (e) => { e.preventDefault(); dash = true; });
    const away = () => { clearInput(); if (mode === 'play' && !(sim && sim.over)) pause(); };
    addEventListener('blur', () => { if (!auto()) away(); else clearInput(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { away(); A.suspend(true); } else A.suspend(false); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (sim && !sim.banked) EE.bank(sim); trouble('The graphics card dropped the picture. Your sixpences are saved. Reload the page to carry on.'); });
    home(); requestAnimationFrame(frame); load.classList.add('off'); setTimeout(() => { if (load.classList.contains('off')) load.hidden = true; }, 600);
    G.ready = true;
  }
  boot();
})(globalThis.EE = globalThis.EE || {});
