/* The game itself: loading holes, taking turns, aiming, the camera, computer
 * players, scoring and replays. ui.js draws every panel; this file only tells
 * it what happened. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const T = root.THREE;
  const { clamp, lerp, smooth, damp, TAU, DT, BALL_R } = MG;

  const LIMIT_OVER = 6; // strokes over par before a player picks up
  const BOTS = {
    // Over a full round these average about +1.5, +0.3 and -1 per hole.
    easy: { label: 'Casual', aim: 0.08, power: 0.18, coarse: 30, refine: 10, rash: true },
    mid: { label: 'Club', aim: 0.045, power: 0.11, coarse: 45, refine: 15 },
    hard: { label: 'Tour pro', aim: 0.016, power: 0.04, coarse: 90, refine: 60 },
  };

  const PERKS = [
    { id: 'cup', name: 'Generous cup', text: 'The cup grows by a quarter.', max: 2 },
    { id: 'magnet', name: 'Magnetic cup', text: 'Slow balls near the cup drift towards it.', max: 2 },
    { id: 'sight', name: 'Long sight', text: 'The aiming guide reaches much further.', max: 2 },
    { id: 'strokes', name: 'Spare strokes', text: 'Bank four extra strokes now.', max: 9 },
    { id: 'rewind', name: 'Rewind', text: 'Take back one stroke on every hole.', max: 2 },
    { id: 'dry', name: 'Dry socks', text: 'Hazards no longer cost a penalty stroke.', max: 1 },
    { id: 'soft', name: 'Padded borders', text: 'Walls take most of the bounce out of the ball.', max: 1 },
    { id: 'ghost', name: 'Phase shift', text: 'Pass straight through moving obstacles for three holes.', max: 9 },
    { id: 'purse', name: 'Deep pockets', text: 'Coins are worth double for the rest of the run.', max: 1 },
  ];

  const resultName = (strokes, par) => {
    if (strokes === 1) return 'Hole in one!';
    const d = strokes - par;
    return d <= -3 ? 'Albatross!' : d === -2 ? 'Eagle!' : d === -1 ? 'Birdie!' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : `${d} over`;
  };

  class Game {
    constructor(canvas, save, sound) {
      this.canvas = canvas; this.save = save; this.sound = sound;
      const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
      r.toneMapping = T.NoToneMapping;
      this.post = new MG.Post(r);
      this.camera = new T.PerspectiveCamera(46, 1, 0.1, 700);
      this.rig = { mode: 'menu', yaw: 0, pitch: 0.48, dist: 5.4, x: 0, y: 0, z: 0, wantDist: 5.4, touched: 0, t: 0, shake: 0, pos: new T.Vector3(0, 8, 10), look: new T.Vector3(), k: 1 };
      this.jobs = []; this.time = 0; this.acc = 0; this.slow = 1; this.phase = 'idle'; this.paused = false;
      this.pointers = new Map(); this.aim = null; this.hole = null; this.round = null;
      this.frameMs = 16; this.level = 'high'; this.fade = 1; this.fadeTo = 1;
      this.bindInput();
      root.addEventListener('resize', () => this.resize());
      this.resize();
      let last = performance.now();
      const loop = (now) => {
        root.requestAnimationFrame(loop);
        const raw = (now - last) / 1000; last = now;
        if (document.hidden) return;
        this.watchSpeed(raw * 1000);
        this.frame(Math.min(raw, 0.05));
      };
      root.requestAnimationFrame(loop);
    }

    // --- display ----------------------------------------------------------------
    quality() { const q = this.save.data.settings.quality; return q === 'auto' ? this.level : q; }
    resize() {
      const w = this.canvas.clientWidth || root.innerWidth, h = this.canvas.clientHeight || root.innerHeight, q = this.quality();
      const pr = Math.min(root.devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.25 : 0.85);
      this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
      const W = Math.max(2, Math.floor(w * pr)), H = Math.max(2, Math.floor(h * pr));
      this.post.setSize(W, H, q);
      this.w = w; this.h = h; this.camera.aspect = w / h;
      this.camera.fov = w < h ? 58 : 46; this.camera.updateProjectionMatrix();
      if (this.hole) this.hole.fx.size(H);
      this.pxH = H;
    }
    /** On automatic quality, step down if frames stay slow. */
    watchSpeed(ms) {
      if (ms > 250) return;
      this.frameMs += (ms - this.frameMs) * 0.03;
      if (this.save.data.settings.quality !== 'auto' || !this.hole || this.time - (this.hole.born || 0) < 4) return;
      if (this.frameMs > 34 && this.level !== 'low') { this.level = this.level === 'high' ? 'medium' : 'low'; this.frameMs = 20; this.hole.born = this.time; this.resize(); }
    }

    // --- holes ----------------------------------------------------------------------
    load(design, number, mods, o) {
      this.unload();
      const world = new MG.World(design, mods), M = new MG.Gfx.Materials(design.theme), scene = new T.Scene();
      const course = new MG.Course(world, M, Object.assign({ number }, o));
      const env = new MG.Env(world, M, this.renderer, this.quality());
      scene.add(course.group, env.group);
      scene.environment = env.environment;
      const th = M.theme;
      scene.fog = new T.Fog(th.fog, th.fogNear, th.fogFar);
      Object.assign(this.post.look, { bloom: th.bloom, exposure: th.exposure, sat: th.sat });
      const fx = new MG.Fx(scene); fx.size(this.pxH);
      this.hole = { design, world, M, scene, course, env, fx, S: world.newState(), views: [], born: this.time, embers: env.embers };
      this.renderer.compile(scene, this.camera);
      this.sound.play(design.theme);
      this.acc = 0; this.slow = 1; this.drama = null; this.replay = null; this.record = [];
    }
    unload() {
      if (!this.hole) return;
      const h = this.hole;
      h.scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.isInstancedMesh) n.dispose(); });
      h.env.dispose(); h.M.dispose(); h.env.sun.shadow.map && h.env.sun.shadow.map.dispose();
      this.hole = null; this.renderer.renderLists.dispose();
    }
    /** Fade out, swap the scene while the screen is dark, fade back in. */
    transition(work) {
      this.phase = 'fade'; this.fadeTo = 1; this.afterFade = () => { work(); this.fadeTo = 0; };
    }

    addView(player) {
      const h = this.hole, mat = MG.Balls.material(player.skin, player.color, h.design.theme);
      const mesh = new T.Mesh(new T.SphereGeometry(BALL_R, 36, 24), mat); mesh.castShadow = true; mesh.receiveShadow = true;
      // A flat copy drawn only where something hides the ball, so it is never lost behind a windmill.
      const ghost = new T.Mesh(mesh.geometry, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.34, depthFunc: T.GreaterDepth, depthWrite: false })); ghost.renderOrder = 3;
      const trail = new MG.Trail(MG.Balls.TRAILS.find((t) => t.id === player.trail) || MG.Balls.TRAILS[0]);
      h.scene.add(mesh, ghost, trail.mesh);
      player.view = { mesh, ghost, trail, x: 0, y: 0, z: 0, sunk: 0 };
      h.views.push(player.view);
    }

    // --- rounds -----------------------------------------------------------------------
    /** config: { mode, key, title, holes, players, seed, theme } */
    start(config) {
      this.jobs = [];
      const R = this.round = Object.assign({ idx: 0, mods: {}, perks: {}, coins: 0, log: [] }, config);
      if (!config.resumed) R.players.forEach((p) => { p.scores = []; p.gained = 0; });
      if (R.mode === 'gauntlet' && !config.resumed) Object.assign(R, { bank: 8, cleared: 0, ghostLeft: 0 });
      this.ui.closeAll();
      this.nextHole(true);
    }
    get solo() { return this.round && this.round.players.length === 1; }
    get player() { return this.round && this.round.players[this.turn]; }

    /** Generated modes prepare the following hole while the current one is played. */
    prepare(i) {
      const R = this.round;
      if (R.holes[i] || (R.pending && R.pending.i === i)) return;
      const theme = R.mode === 'daily' ? ['meadow', 'cove', 'orbit'][i % 3] : ['meadow', 'cove', 'orbit'][Math.floor(i / 2) % 3];
      const gen = MG.Gen.make((R.seed + i * 104729) >>> 0, R.mode === 'daily' ? 3 + i * 2 : i, theme);
      const p = R.pending = { i };
      this.job(gen, (hole) => { if (this.round === R) { R.holes[i] = hole; if (R.pending === p) R.pending = null; } });
    }
    nextHole(first) {
      const R = this.round, i = R.idx;
      if (R.mode === 'gauntlet' || R.mode === 'daily') this.prepare(i);
      if (!R.holes[i]) { this.ui.wait('Laying out the next hole'); this.phase = 'wait'; return; }
      this.ui.wait(null);
      const design = R.holes[i];
      const mods = Object.assign({}, R.mods, { ghost: R.ghostLeft > 0 });
      if (R.mode !== 'demo') this.remember(i);
      this.transition(() => {
        this.load(design, this.number(), mods);
        this.limit = design.par + LIMIT_OVER;
        R.players.forEach((p) => { p.strokes = 0; p.state = 'waiting'; p.ball = null; p.rewinds = R.perks.rewind || 0; p.coinBits = 0; this.addView(p); });
        this.turn = (i % R.players.length) - 1;
        this.phase = 'intro'; this.rig.mode = 'intro'; this.rig.t = 0;
        this.ui.hole(this.holeInfo());
        if (R.mode === 'demo') { this.rig.mode = 'menu'; this.nextTurn(); }
        else if (first && R.title) this.ui.toast(R.title);
      });
    }
    /** Practice keeps a hole's place on the tour; other rounds count from one. */
    number() { const R = this.round; return R.mode === 'practice' ? R.holes[0].id + 1 : R.idx + 1; }
    holeInfo() {
      const R = this.round, d = this.hole.design;
      return { mode: R.mode, number: this.number(), total: R.mode === 'gauntlet' || R.mode === 'practice' ? null : R.count || R.holes.length, name: d.name, par: d.par, tip: d.tip, theme: d.theme };
    }
    skipIntro() { if (this.phase === 'intro' && this.rig.t > 0.15) this.nextTurn(); }

    nextTurn() {
      const P = this.round.players;
      for (let k = 1; k <= P.length; k++) {
        const i = (this.turn + k + P.length) % P.length;
        if (P[i].state === 'done') continue;
        this.turn = i;
        this.beginTurn();
        return;
      }
      this.holeOver();
    }
    beginTurn() {
      const p = this.player, { world, S } = this.hole;
      if (p.state === 'waiting') {
        // Find a free spot on the mat if somebody is still sitting there.
        let x = world.tee.x, z = world.tee.z;
        for (const [ox, oz] of [[0, 0], [0.36, 0], [-0.36, 0], [0, 0.36], [0.36, 0.36], [-0.36, 0.36]]) {
          if (S.balls.every((b) => Math.hypot(b.x - world.tee.x - ox, b.z - world.tee.z - oz) > 0.32)) { x += ox; z += oz; break; }
        }
        p.ball = world.newBall(x, z, world.tee.y); p.ball.owner = this.turn;
        S.balls.push(p.ball); p.state = 'on';
        Object.assign(p.view, { x: p.ball.x, y: p.ball.y, z: p.ball.z }); p.view.trail.clear();
      }
      if (this.rig.mode !== 'menu') {
        this.rig.mode = 'play';
        this.rig.yaw = this.nearestYaw(MG.Solver.routeAngle(world, p.ball, S.flags));
        this.rig.pitch = 0.48; this.rig.wantDist = this.w < this.h ? 6.4 : 5.4;
      }
      this.ui.turn(p, this.turn);
      if (p.bot) { this.phase = 'think'; this.think(p); } else { this.phase = 'aim'; this.keyAim = null; }
      this.ui.scores();
    }
    nearestYaw(a) { const d = ((a - this.rig.yaw + Math.PI * 3) % TAU) - Math.PI; return this.rig.yaw + (d < -Math.PI ? d + TAU : d); }

    // --- strokes ------------------------------------------------------------------------
    strike(angle, power) {
      const p = this.player, h = this.hole, b = p.ball, speed = MG.powerToSpeed(power), R = this.round;
      p.strokes++;
      if (!p.bot) { this.save.data.stats.strokes++; }
      this.undo = { strokes: p.strokes - 1 };
      h.world.strike(h.S, b, angle, speed);
      this.phase = 'roll'; this.rollTime = 0; this.settled = 0; this.aim = null; this.keyAim = null;
      h.fx.guide(b, 0, 0, []); this.ui.power(null);
      this.sound.putt(speed); h.fx.dust(b.x, b.y - 0.1, b.z, speed * 0.6, h.M.theme.dust);
      this.record = [];
      if (R.mode === 'gauntlet') { R.bank--; }
      this.ui.scores();
      // Look ahead: if this stroke drops from a distance, slow down for the finish.
      this.drama = null;
      const i = h.S.balls.indexOf(b), C = MG.World.clone(h.S), dist = Math.hypot(b.x - h.world.cup.x, b.z - h.world.cup.z);
      if (h.world.settle(C, i, 16) === 'holed' && dist > 2.2) this.drama = { at: C.t, long: dist > 5 || p.strokes === 1 };
    }

    /** The active ball and everyone it disturbed have come to rest. */
    strokeDone() {
      const p = this.player, R = this.round;
      this.slow = 1; this.drama = null;
      if (this.rig.mode === 'cup') this.rig.mode = R.mode === 'demo' ? 'menu' : 'play';
      if (p.state !== 'done' && p.strokes >= this.limit) this.pickUp(p);
      if (R.mode === 'gauntlet' && R.bank <= 0 && p.state !== 'done') { this.gauntletOver(); return; }
      const wait = p.state === 'done' && R.mode !== 'demo' ? 1.7 : 0.05;
      this.phase = 'pause'; this.pauseFor(wait, () => this.nextTurn());
    }
    pickUp(p) {
      p.strokes = this.limit; p.state = 'done'; this.removeBall(p);
      this.ui.banner('Picked up', `${p.name} stops at ${this.limit}`, 'over');
    }
    removeBall(p) { const S = this.hole.S, i = S.balls.indexOf(p.ball); if (i >= 0) S.balls.splice(i, 1); }
    pauseFor(s, fn) { this.waitLeft = s; this.waitFn = fn; }

    sank(p) {
      const h = this.hole, R = this.round, par = h.design.par, own = p === this.player;
      p.state = 'done'; p.strokes = Math.max(1, p.strokes);
      const ace = p.strokes === 1, diff = p.strokes - par, name = resultName(p.strokes, par);
      this.removeBall(p); p.view.sunk = 0.001;
      this.sound.sink(diff, ace);
      if (R.mode === 'demo') return;
      h.fx.sparkle(h.world.cup.x, h.world.cup.y + 0.1, h.world.cup.z, h.M.theme.accent, 18);
      if (diff < 0 || ace) { h.fx.party(h.world.cup.x, h.world.cup.y, h.world.cup.z, ace || diff < -1); this.shake(0.2); }
      this.ui.banner(name, own ? (R.players.length > 1 ? p.name : `${p.strokes} ${p.strokes === 1 ? 'stroke' : 'strokes'}, par ${par}`) : `${p.name} was knocked in`, ace ? 'ace' : diff < 0 ? 'under' : diff === 0 ? 'par' : 'over');
      if (!p.bot) { const s = this.save.data.stats; s.holes++; if (ace) s.aces++; }
      p.ace = ace;
    }
    hazard(b, kind) {
      const p = this.round.players.find((q) => q.ball === b); if (!p) return;
      const own = p === this.player && this.phase === 'roll', h = this.hole;
      this.sound.out(kind);
      h.fx.splash(b.x, Math.max(b.y, h.world.killY), b.z, kind);
      p.view.mesh.visible = p.view.ghost.visible = false;
      p.lost = 1.0;
      if (own && this.round.mode !== 'demo') {
        const free = this.round.perks.dry;
        if (!free) { p.strokes++; if (this.round.mode === 'gauntlet') this.round.bank--; }
        this.ui.toast({ water: 'Splash!', sea: 'Overboard!', lava: 'Toasted!', space: 'Lost in orbit!', sand: 'Off the course!', grass: 'Off the course!' }[kind] + (free ? ' No penalty.' : ' One penalty stroke.'), 'bad');
        if (!p.bot) this.save.data.stats.splashes++;
        this.ui.scores();
      }
    }
    useRewind() {
      const p = this.player;
      if (this.phase !== 'aim' || !p.rewinds || !p.strokes || !this.undo) return;
      p.rewinds--; const back = p.strokes - this.undo.strokes; p.strokes = this.undo.strokes; if (this.round.mode === 'gauntlet') this.round.bank += back;
      this.undo = null; this.hole.world.restore(this.hole.S, p.ball); p.view.trail.clear(); this.sound.portal();
      this.ui.toast('Stroke taken back'); this.ui.scores(); this.ui.turn(p, this.turn);
    }

    // --- end of a hole and of a round ---------------------------------------------------------
    holeOver() {
      const R = this.round, h = this.hole, d = h.design;
      this.phase = 'card';
      R.players.forEach((p) => { p.scores[R.idx] = p.strokes; });
      if (R.mode === 'demo') { this.pauseFor(1.2, () => this.demo()); this.phase = 'pause'; return; }
      const me = R.players.find((p) => !p.bot), info = this.holeInfo();
      if (me && typeof d.id === 'number' && R.mode !== 'gauntlet') Object.assign(info, this.save.hole(d.id, me.strokes, d.par, me.coinBits));
      else if (me) info.stars = MG.starsFor(me.strokes, d.par);
      if (me) { info.gained = info.stars; this.save.data.purse += info.stars; me.gained += info.stars; }
      if (R.mode === 'gauntlet') {
        R.cleared++; R.ghostLeft = Math.max(0, R.ghostLeft - 1);
        this.save.data.stats.deep = Math.max(this.save.data.stats.deep, R.cleared);
        this.prepare(R.idx + 1);
        info.cleared = R.cleared; info.cut = Math.floor((R.idx + 1) / 6);
        if (R.cleared % 2 === 0) info.perks = this.offerPerks();
      }
      info.last = R.mode !== 'gauntlet' && R.idx + 1 >= (R.count || R.holes.length);
      info.canReplay = !!(me && this.record.length > 40);
      if (R.mode === 'daily' && !info.last) this.prepare(R.idx + 1);
      if (R.mode !== 'gauntlet' && !info.last) this.remember(R.idx + 1);
      this.save.write(); this.ui.award(this.save.check());
      if (me && me.ace && this.solo && this.record.length > 40) { this.playReplay(() => this.ui.card(info)); return; }
      this.ui.card(info);
    }
    offerPerks() {
      const R = this.round, r = MG.rng(R.seed + R.idx * 31), open = PERKS.filter((p) => (R.perks[p.id] || 0) < p.max);
      return r.shuffle(open).slice(0, 3);
    }
    takePerk(id) {
      const R = this.round; R.perks[id] = (R.perks[id] || 0) + 1;
      const n = R.perks[id];
      if (id === 'cup') R.mods.cup = 1 + 0.25 * n;
      if (id === 'magnet') R.mods.magnet = 9 * n;
      if (id === 'strokes') R.bank += 4;
      if (id === 'soft') R.mods.bounce = 0.35;
      if (id === 'ghost') R.ghostLeft = 3;
    }
    /** Called by the scorecard's main button. */
    advance() {
      const R = this.round;
      if (R.mode === 'gauntlet') { R.idx++; if (R.holes[R.idx]) this.addPar(); this.nextHole(); return; }
      if (R.idx + 1 >= (R.count || R.holes.length)) { this.roundOver(); return; }
      R.idx++; this.nextHole();
    }
    /** Strokes granted for a Gauntlet hole: its par, less one more every six holes. */
    grant(i) { return Math.max(1, this.round.holes[i].par - Math.floor(i / 6)); }
    addPar() { const R = this.round; if (R.paid === R.idx) return; R.paid = R.idx; R.bank += this.grant(R.idx); }
    roundOver() {
      const R = this.round, me = R.players.find((p) => !p.bot), sum = (p) => p.scores.reduce((a, b) => a + b, 0), par = R.holes.slice(0, R.count || R.holes.length).reduce((a, h) => a + h.par, 0);
      this.phase = 'done'; this.save.data.resume = null;
      const table = R.players.map((p) => ({ p, total: sum(p) })).sort((a, b) => a.total - b.total), out = { par, table, mode: R.mode, key: R.key };
      if (me && R.mode === 'tour') out.record = this.save.round(R.key, sum(me));
      if (me && R.mode === 'daily') { const best = this.save.data.daily[R.key]; out.record = !best || sum(me) < best; if (out.record) this.save.data.daily[R.key] = sum(me); }
      if (table.length > 1 && !table[0].p.bot && table.some((t) => t.p.bot) && table[0].total < table[1].total) this.save.data.stats.wins++;
      this.save.write(); this.ui.award(this.save.check()); this.sound.fanfare();
      this.ui.final(out);
    }
    gauntletOver() {
      const R = this.round; this.phase = 'done'; this.save.data.resume = null;
      this.save.data.stats.deep = Math.max(this.save.data.stats.deep, R.cleared);
      const best = this.save.data.stats.deep; this.save.write(); this.sound.deny();
      this.ui.gauntletEnd({ cleared: R.cleared, best, gained: R.players[0].gained });
    }

    /** Keep enough to pick the round up again after the page closes. */
    remember(idx) {
      const R = this.round;
      if (R.mode === 'practice') return;
      this.save.data.resume = {
        mode: R.mode, key: R.key, title: R.title, idx, seed: R.seed, count: R.count, bank: R.bank, cleared: R.cleared, perks: Object.assign({}, R.perks), mods: Object.assign({}, R.mods), ghostLeft: R.ghostLeft, paid: R.paid,
        ids: R.mode === 'tour' ? R.holes.map((h) => h.id) : null,
        players: R.players.map((p) => ({ name: p.name, color: p.color, skin: p.skin, trail: p.trail, bot: p.bot, scores: p.scores.slice(0, idx), gained: p.gained })),
      };
      this.save.write();
    }
    resume() {
      const s = this.save.data.resume; if (!s) return false;
      this.start(Object.assign({}, s, { resumed: true, holes: s.ids ? s.ids.map((i) => MG.HOLES[i]) : [], players: s.players.map((p) => Object.assign({}, p)) }));
      return true;
    }
    restartHole() { const R = this.round; if (!R) return; R.players.forEach((p) => { p.scores.length = R.idx; }); this.ui.closeAll(); this.nextHole(); }

    /** Behind the menu, two computer players keep the course busy. */
    demo() {
      this.jobs = [];
      const picks = [0, 2, 4, 5, 6, 8, 11, 12, 15, 17].filter((i) => i !== this.lastDemo), i = picks[Math.floor(Math.random() * picks.length)];
      const pick = this.lastDemo === undefined ? 2 : i;
      this.lastDemo = pick;
      this.round = { mode: 'demo', idx: 0, holes: [MG.HOLES[pick]], mods: {}, perks: {}, players: [{ name: 'Dot', color: '#ffd23f', skin: 'classic', trail: 'mint', bot: 'hard', scores: [], gained: 0 }, { name: 'Chip', color: '#ff5a4a', skin: 'classic', trail: 'candy', bot: 'mid', scores: [], gained: 0 }] };
      this.nextHole();
    }

    // --- computer players -------------------------------------------------------------------------
    job(gen, done) { this.jobs.push({ gen, done }); }
    runJobs(ms) {
      const end = performance.now() + ms;
      while (this.jobs.length && performance.now() < end) {
        const j = this.jobs[0], r = j.gen.next();
        if (r.done) { this.jobs.shift(); j.done(r.value); }
      }
    }
    think(p) {
      const h = this.hole, S = MG.World.clone(h.S), i = h.S.balls.indexOf(p.ball), k = BOTS[p.bot] || BOTS.mid, hole = this.hole, t0 = S.t;
      const lead = 1.5;
      const waits = [0, 0.4, 0.9, 1.4, 2, 2.8, 3.6].concat(h.design.patience ? [4.6, 5.7, 6.8, 7.9, 9] : []);
      const gen = MG.Solver.plan(h.world, S, i, { waits: waits.map((w) => w + lead), coarse: k.coarse, refine: k.refine, steady: k.rash ? null : k });
      this.job(gen, (shot) => {
        if (this.hole !== hole || this.player !== p) return;
        const g = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * Math.random()); };
        this.plan = { at: t0 + shot.wait, angle: shot.angle + g() * k.aim, power: clamp(MG.speedToPower(shot.speed * (1 + g() * k.power)), 0.02, 1) };
      });
    }
    /** Animate the bot drawing back, then play at the planned moment. */
    botTurn(dt) {
      const pl = this.plan, h = this.hole, b = this.player.ball;
      if (!pl) return;
      const left = pl.at - h.S.t, k = smooth(1 - clamp((left - 0.05) / 0.8, 0, 1));
      if (this.rig.mode === 'play') this.rig.yaw += (this.nearestYaw(pl.angle) - this.rig.yaw) * damp(3, dt);
      if (k > 0) h.fx.guide(b, pl.angle, pl.power * k, []);
      if (left <= 0) { this.plan = null; this.strike(pl.angle, pl.power); }
    }

    // --- input ----------------------------------------------------------------------------------------
    screenOf(x, y, z) { const v = new T.Vector3(x, y, z).project(this.camera); return [(v.x * 0.5 + 0.5) * this.w, (0.5 - v.y * 0.5) * this.h, v.z]; }
    bindInput() {
      const c = this.canvas, at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('pointerdown', (e) => {
        this.sound.start();
        const [x, y] = at(e);
        try { c.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
        this.pointers.set(e.pointerId, { x, y });
        if (this.replay) { this.endReplay(); return; }
        if (this.phase === 'intro') { this.skipIntro(); return; }
        if (this.pointers.size === 2) { this.cancelAim(); return; }
        if (this.phase === 'aim' && e.button === 0) {
          const b = this.player.ball, s = this.screenOf(b.x, b.y, b.z), near = Math.max(62, this.h * 0.12);
          if (Math.hypot(s[0] - x, s[1] - y) < near) { this.aim = { id: e.pointerId, x0: x, y0: y, power: 0, angle: this.rig.yaw }; c.style.cursor = 'grabbing'; }
        }
      });
      c.addEventListener('pointermove', (e) => {
        const p = this.pointers.get(e.pointerId), [x, y] = at(e);
        if (!p) { this.hover(x, y); return; }
        const dx = x - p.x, dy = y - p.y;
        if (this.pointers.size === 2) {
          const o = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)[1];
          const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(x - o.x, y - o.y);
          if (d0 > 4) this.zoom(d0 / d1);
          this.orbit(dx / 2, dy / 2);
        } else if (this.aim && this.aim.id === e.pointerId) this.pull(x, y);
        else this.orbit(dx, dy);
        p.x = x; p.y = y;
      });
      const up = (e) => {
        this.pointers.delete(e.pointerId);
        if (this.aim && this.aim.id === e.pointerId) { const a = this.aim; if (e.type === 'pointerup' && a.power > 0 && this.phase === 'aim') this.strike(a.angle, a.power); else this.cancelAim(); }
        c.style.cursor = '';
      };
      c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
      c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016)); }, { passive: false });
      root.addEventListener('keydown', (e) => this.key(e, true));
      root.addEventListener('keyup', (e) => this.key(e, false));
      this.keys = {};
    }
    hover(x, y) {
      if (this.phase !== 'aim' || !this.player.ball) return;
      const b = this.player.ball, s = this.screenOf(b.x, b.y, b.z);
      this.canvas.style.cursor = Math.hypot(s[0] - x, s[1] - y) < Math.max(62, this.h * 0.12) ? 'grab' : '';
    }
    orbit(dx, dy) {
      const k = this.save.data.settings.sens;
      this.rig.yaw += dx * 0.0056 * k; this.rig.pitch = clamp(this.rig.pitch + dy * 0.0042 * k, 0.12, 1.45); this.rig.touched = this.time;
    }
    zoom(f) { this.rig.wantDist = clamp(this.rig.wantDist * f, 2.4, 16); }
    pull(x, y) {
      const a = this.aim, vx = a.x0 - x, vy = -(a.y0 - y), len = Math.hypot(vx, vy);
      const full = clamp(Math.min(this.h * 0.36, this.w * 0.62), 130, 320);
      // Undo the tilt of the view, so the line on the turf follows the finger.
      const tilt = Math.max(0.3, Math.sin(this.rig.pitch + 0.12));
      a.power = len < 12 ? 0 : clamp((len - 12) / full, 0.01, 1);
      if (len >= 12) a.angle = this.rig.yaw + Math.atan2(vx, vy / tilt);
    }
    cancelAim() { this.aim = null; if (this.hole && this.player && this.player.ball) this.hole.fx.guide(this.player.ball, 0, 0, []); if (this.ui) this.ui.power(null); }
    key(e, down) {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.key === ' ' ? 'space' : e.key.toLowerCase();
      if (down && !e.repeat) {
        if (k === 'escape') { if (this.aim || this.charge) { this.cancelAim(); this.charge = null; } else this.ui.togglePause(); }
        if (this.ui.busy()) return;
        if (k === 'm') this.toggleMap();
        if (k === 'space') { if (this.replay) this.endReplay(); else if (this.phase === 'intro') this.skipIntro(); else if (this.phase === 'aim' && !this.aim) { this.sound.start(); this.charge = { t: 0 }; } }
      }
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'space'].includes(k) && this.round && this.round.mode !== 'demo' && !this.ui.busy()) e.preventDefault();
      if (!down && k === 'space' && this.charge && this.phase === 'aim') { const c = this.charge; this.charge = null; this.strike(this.rig.yaw, Math.max(0.02, c.power)); }
      this.keys[k] = down;
    }
    toggleMap() {
      if (!this.hole || !['play', 'map'].includes(this.rig.mode)) return;
      this.rig.mode = this.rig.mode === 'map' ? 'play' : 'map'; this.sound.whoosh();
    }

    // --- replays ------------------------------------------------------------------------------------------
    playReplay(done) {
      if (this.record.length < 10) { done(); return; }
      this.replay = { i: 0, done, data: this.record, cam: 0, sank: false }; this.rig.mode = 'replay'; this.rig.k = 1;
      const v = (this.round.players.find((p) => !p.bot) || this.player).view; this.replay.view = v; v.mesh.visible = true; v.sunk = 0; v.trail.clear();
      this.ui.replay(true);
    }
    endReplay() { const r = this.replay; if (!r) return; this.replay = null; r.view.mesh.visible = r.view.ghost.visible = false; this.rig.mode = 'cup'; this.ui.replay(false); r.done(); }

    // --- per frame -----------------------------------------------------------------------------------------
    frame(dt) {
      this.time += dt;
      this.fade += (this.fadeTo - this.fade) * damp(this.fadeTo ? 14 : 5, dt);
      if (this.afterFade && this.fade > 0.97) { const f = this.afterFade; this.afterFade = null; f(); this.fade = 1; }
      this.post.final.uniforms.fade.value = this.fade < 0.004 ? 0 : this.fade;
      this.runJobs(this.phase === 'wait' ? 24 : this.phase === 'think' ? 9 : 3.5);
      if (this.phase === 'wait' && this.round.holes[this.round.idx]) { if (this.round.mode === 'gauntlet') this.addPar(); this.nextHole(); }
      const h = this.hole;
      if (!h) return;
      if (!this.paused) this.play(dt);
      h.M.update(this.time, dt);
      h.fx.update(this.paused ? 0 : dt);
      if (h.embers && Math.random() < dt * 14) h.fx.sparks.add({ x: h.env.cx + (Math.random() - 0.5) * h.env.span * 1.3, y: h.world.killY, z: h.env.cz + (Math.random() - 0.5) * h.env.span * 1.3, vx: 0.2, vy: 0.9 + Math.random(), vz: 0.1, life: 2.6, size: 0.07, color: '#ff7a2a' });
      this.moveCamera(dt);
      h.env.update(this.time, dt, this.camera);
      this.post.render(h.scene, this.camera);
      this.ui.tick(this);
    }

    play(dt) {
      const h = this.hole;
      if (this.replay) { this.stepReplay(dt); return; }
      if (this.drama && this.phase === 'roll') {
        const left = this.drama.at - h.S.t, on = left < (this.drama.long ? 0.95 : 0.4) && left > -0.05;
        this.slow += ((on ? 0.36 : 1) - this.slow) * damp(9, dt);
        if (on && this.drama.long && this.rig.mode === 'play') this.rig.mode = 'cup';
      } else this.slow += (1 - this.slow) * damp(8, dt);
      this.acc += dt * this.slow;
      const ev = [];
      while (this.acc >= DT) {
        this.acc -= DT; ev.length = 0;
        // A ball caught in an endless loop is gradually calmed down.
        if (this.phase === 'roll' && this.rollTime > 15) for (const b of h.S.balls) { const k = 1 - DT * 0.5; b.vx *= k; b.vz *= k; }
        h.world.step(h.S, ev);
        if (this.phase === 'roll') {
          this.rollTime += DT;
          const b = this.player.ball;
          if (this.record.length < 9000) this.record.push([h.S.t, b.x, b.y, b.z]);
          this.pickCoins(b);
        }
        for (const e of ev) this.onEvent(e);
      }
      h.course.update(this.time, h.S, dt);
      this.moveBalls(dt);
      this.flow(dt);
    }

    flow(dt) {
      const h = this.hole, R = this.round;
      if (this.waitFn) { this.waitLeft -= dt; if (this.waitLeft <= 0) { const f = this.waitFn; this.waitFn = null; f(); return; } }
      for (const p of R.players) if (p.lost) {
        p.lost -= dt;
        if (p.lost <= 0) { p.lost = 0; if (p.state === 'on') { h.world.restore(h.S, p.ball); p.view.trail.clear(); p.view.mesh.visible = true; p.view.ghost.visible = true; Object.assign(p.view, { x: p.ball.x, y: p.ball.y, z: p.ball.z }); } }
      }
      if (this.phase === 'intro') { this.rig.t += dt; if (this.rig.t > 4.2) this.nextTurn(); }
      if (this.phase === 'think') this.botTurn(dt);
      if (this.phase === 'aim') this.aiming(dt);
      if (this.phase === 'roll') {
        const calm = h.S.balls.every((b) => b.mode === 'free' && b.rest) && !R.players.some((p) => p.lost > 0);
        this.settled = calm ? this.settled + dt : 0;
        if (this.rollTime > 28) { for (const p of R.players) if (p.ball && p.state === 'on' && !p.ball.rest) h.world.restore(h.S, p.ball); this.rollTime = 0; if (R.mode !== 'demo') this.ui.toast('That one got stuck, so play it again from here.'); }
        if (this.settled > 0.22) this.strokeDone();
      }
      const act = this.player && this.player.ball;
      if (act && this.phase === 'roll' && act.mode !== 'holed') { const near = Math.hypot(act.x - h.world.cup.x, act.z - h.world.cup.z) < 3.2; h.course.flag.want = near ? 1 : 0; } else if (this.phase === 'aim') h.course.flag.want = act && Math.hypot(act.x - h.world.cup.x, act.z - h.world.cup.z) < 1.3 ? 1 : 0;
    }

    aiming(dt) {
      const h = this.hole, b = this.player.ball, k = this.keys;
      if (!b.rest) { h.fx.guide(b, 0, 0, []); this.ui.power(null); return; } // nudged by something: wait
      const turn = (k.arrowright || k.d ? 1 : 0) - (k.arrowleft || k.a ? 1 : 0), tip = (k.arrowup || k.w ? 1 : 0) - (k.arrowdown || k.s ? 1 : 0);
      if (!this.ui.busy()) {
        if (turn) { this.rig.yaw += turn * dt * (k.shift ? 0.25 : 1.3); this.rig.touched = this.time; this.keyAim = true; }
        if (tip) this.rig.pitch = clamp(this.rig.pitch + tip * dt * 0.9, 0.12, 1.45);
      }
      let angle = this.rig.yaw, power = 0;
      if (this.charge) { this.charge.t += dt; const u = (this.charge.t * 0.62) % 2; this.charge.power = power = u < 1 ? u : 2 - u; }
      else if (this.aim) { angle = this.aim.angle; power = this.aim.power; }
      else if (this.keyAim) power = 0.3;
      if (power > 0) {
        h.fx.guide(b, angle, power, this.preview(b, angle, MG.powerToSpeed(power)));
        const s = this.screenOf(b.x, b.y, b.z); this.ui.power(this.charge || this.aim ? power : null, s[0], s[1]);
      } else { h.fx.guide(b, 0, 0, []); this.ui.power(null); }
    }
    /** Where the ball would go, for the first stretch only. */
    preview(b, angle, speed) {
      const h = this.hole, C = MG.World.clone(h.S), i = h.S.balls.indexOf(b), c = C.balls[i], out = [];
      const reach = 4.6 * (1 + 0.8 * (this.round.perks.sight || 0));
      h.world.strike(C, c, angle, speed);
      let run = 0, last = [c.x, c.y, c.z], since = 0;
      for (let n = 0; n < 700 && run < reach && c.mode === 'free'; n++) {
        h.world.step(C, null);
        const d = Math.hypot(c.x - last[0], c.y - last[1], c.z - last[2]);
        run += d; since += d; last = [c.x, c.y, c.z];
        if (since > 0.24) { since = 0; out.push(last); }
        if (c.rest) break;
      }
      return out;
    }

    pickCoins(b) {
      const p = this.player, h = this.hole;
      if (p.bot || this.round.mode === 'demo') return;
      h.course.coins.forEach((c, i) => {
        if (c.got || Math.abs(c.x - b.x) > 0.42 || Math.abs(c.z - b.z) > 0.42 || Math.abs(c.y - b.y) > 0.6) return;
        c.got = true; p.coinBits |= 1 << i;
        const k = this.round.perks.purse ? 2 : 1;
        this.save.data.purse += k; this.save.data.stats.coins++; p.gained += k;
        this.sound.coin(); h.fx.sparkle(c.x, c.y, c.z, '#ffd23f', 16);
      });
    }

    onEvent(e) {
      const h = this.hole, th = h.M.theme, quiet = this.round.mode === 'demo', s = this.sound;
      switch (e.type) {
        case 'wall': if (!quiet) s.wall(e.v); if (e.v > 3) h.fx.knock(e, th.glow || '#fff3d0'); if (e.v > 11) this.shake(0.07); break;
        case 'body':
          h.course.hit(e.i);
          if (e.kick) { if (!quiet) s.bumper(); h.fx.sparkle(e.x, e.y, e.z, th.glow || '#ffe14d', 12); this.shake(0.08); } else { if (!quiet) s.thud(e.v); if (e.v > 2.5) h.fx.knock(e, '#ffe9c0'); }
          break;
        case 'land': if (!quiet) s.land(e.v); h.fx.dust(e.x, e.y - 0.1, e.z, e.v, th.dust); if (e.v > 7) this.shake(0.12); break;
        case 'rim': if (!quiet) s.rim(e.v); break;
        case 'hole': { const p = this.round.players.find((q) => q.ball === e.b); if (p && p.state !== 'done') this.sank(p); break; }
        case 'out': this.hazard(e.b, e.kind); break;
        case 'ball': if (!quiet) s.ball(e.v); h.fx.knock(e, '#ffffff'); break;
        case 'boing': if (!quiet) s.boing(); for (const z of h.world.pads) if (z.pulse && h.world.inZone(z, e.x, e.z)) z.pulse(); h.fx.ring(e.x, e.y - 0.1, e.z, 14, 2, 1, { color: th.glow || '#fff', glow: true, life: 0.4 }); break;
        case 'zone': if (e.kind === 'boost') { if (!quiet) s.boost(); h.fx.ring(e.x, e.y, e.z, 12, 1.4, 1.2, { color: '#ffe14d', glow: true, life: 0.45 }); } else if (e.kind === 'sand') h.fx.dust(e.x, e.y - 0.1, e.z, Math.min(9, e.v), th.sand); break;
        case 'portal': if (!quiet) s.portal(); for (const q of [e.from, e]) h.fx.ring(q.x, q.y, q.z, 20, 2, 1.4, { color: ['#ff3fa4', '#3dff9a', '#ffb13f'][e.color % 3], glow: true, life: 0.6 }); this.rig.snap = 0.4; break;
        case 'load': if (!quiet) s.load(); break;
        case 'fire': { if (!quiet) s.fire(); const C = h.world.cannons[0]; if (C.recoil) C.recoil(); this.shake(0.3); h.fx.ring(e.x, e.y, e.z, 26, 2.4, 1.6, { color: '#efe6dc', life: 0.9, size: 0.34, grow: 1.8, drag: 2.5, alpha: 0.7 }); h.fx.sparkle(e.x, e.y, e.z, '#ffb03f', 24); break; }
        case 'button': if (!quiet) s.button(); h.fx.sparkle(e.x, e.y, e.z, '#3dff8a', 22); if (!quiet) this.ui.toast('Gate open'); break;
        case 'rail': if (!quiet) s.whoosh(); break;
        case 'fall': if (!quiet) this.ui.toast('Not fast enough!'); break;
      }
    }

    moveBalls(dt) {
      const h = this.hole, q = new T.Quaternion(), ax = new T.Vector3();
      for (const p of this.round.players) {
        const v = p.view, b = p.ball;
        if (!v) continue;
        if (!b || p.state === 'waiting') { v.mesh.visible = v.ghost.visible = false; continue; }
        if (p.state === 'done') {
          // Sinking into the cup, then gone.
          if (v.sunk) { v.sunk += dt; b.y = Math.max(h.world.cup.y - 0.4, b.y - dt * 2.4); v.mesh.position.set(b.x, b.y, b.z); if (v.sunk > 1.2) { v.sunk = 0; v.mesh.visible = false; } } else v.mesh.visible = false;
          v.ghost.visible = false; v.trail.update(dt, b.x, b.y, b.z, 0, this.camera, false);
          continue;
        }
        const dx = b.x - v.x, dy = b.y - v.y, dz = b.z - v.z, d = Math.hypot(dx, dz);
        if (d > 1e-5 && d < 1.5) { ax.set(dz / d, 0, -dx / d); q.setFromAxisAngle(ax, Math.hypot(dx, dy, dz) / BALL_R); v.mesh.quaternion.premultiply(q); }
        v.x = b.x; v.y = b.y; v.z = b.z;
        v.mesh.position.set(b.x, b.y, b.z); v.ghost.position.copy(v.mesh.position); v.ghost.quaternion.copy(v.mesh.quaternion);
        const hidden = p.lost > 0 || b.mode === 'held';
        v.mesh.visible = !hidden; v.ghost.visible = !hidden;
        const sp = Math.hypot(b.vx, b.vy, b.vz), act = p === this.player;
        v.trail.update(dt, b.x, b.y, b.z, sp, this.camera, !hidden);
        const design = v.trail.design;
        if (design.sparks && sp > 3 && !hidden && Math.random() < dt * 40) h.fx.sparks.add({ x: b.x, y: b.y, z: b.z, vx: (Math.random() - 0.5) * 0.7, vy: Math.random() * 0.9, vz: (Math.random() - 0.5) * 0.7, life: 0.6, size: 0.1, color: design.sparks });
        if (act && this.round.mode !== 'demo') {
          const zone = b.zone >= 0 && b.grounded ? h.world.zones[b.zone].k : '';
          const mat = b.floor >= 0 ? h.world.floors[b.floor].def.mat : '';
          this.sound.roll(b.mode === 'rail' ? sp : b.grounded ? sp : 0, b.mode === 'rail' ? 'rail' : zone === 'sand' ? 'sand' : /plank|deck|raft/.test(mat || '') ? 'wood' : 'turf');
          if (zone === 'sand' && sp > 2 && Math.random() < dt * 30) h.fx.dust(b.x, b.y - 0.1, b.z, 0.5, h.M.theme.sand);
        }
      }
      const p = this.player, show = this.phase === 'aim' && p && p.ball && p.ball.rest && !this.aim && !this.charge;
      if (p && p.ball) h.fx.ready(p.ball, this.time, !!show, p.color);
    }

    stepReplay(dt) {
      const r = this.replay, d = r.data, h = this.hole, end = d.length - 1;
      const left = (end - r.i) * DT, rate = left < 1.1 ? 0.4 : 0.85;
      r.i = Math.min(end, r.i + (dt * rate) / DT);
      const f = d[Math.floor(r.i)], v = r.view, sp = r.i > 6 ? Math.hypot(f[1] - d[Math.floor(r.i) - 6][1], f[2] - d[Math.floor(r.i) - 6][2], f[3] - d[Math.floor(r.i) - 6][3]) / (6 * DT) : 0;
      const S = { t: f[0], flags: h.S.flags, balls: [] };
      for (const F of h.world.floors) if (F.move) h.world.floorMotion(F, S.t);
      h.course.update(this.time, S, dt);
      v.mesh.position.set(f[1], f[2], f[3]); v.ghost.position.copy(v.mesh.position); v.trail.update(dt, f[1], f[2], f[3], sp, this.camera, true);
      r.pos = f; r.left = left;
      if (r.i >= end) { if (!r.sank) { r.sank = true; r.hold = 1.1; this.sound.sink(-2, false); h.fx.party(h.world.cup.x, h.world.cup.y, h.world.cup.z, true); } r.hold -= dt; if (r.hold <= 0) this.endReplay(); }
    }

    // --- camera ----------------------------------------------------------------------------------------------
    /** Straight-ish down, far enough back that the whole hole fits. */
    overhead(pos, look) {
      const e = this.hole.env, b = e.bounds, yaw = this.rig.yaw, s = Math.sin(yaw), c = Math.cos(yaw), tilt = 0.36, ty = Math.tan((this.camera.fov * Math.PI) / 360) * 0.86, tx = ty * this.camera.aspect;
      const cp = Math.cos(tilt), sp = Math.sin(tilt); let L = 8;
      for (const x of [b.x0 - 0.3, b.x1 + 0.3]) for (const z of [b.z0 - 0.3, b.z1 + 0.3]) {
        const dx = x - e.cx, dz = z - e.cz, side = dx * c + dz * s, fwd = dx * s - dz * c; // along the screen
        L = Math.max(L, Math.abs(side) / tx - fwd * sp, Math.abs(fwd * cp) / ty - fwd * sp);
      }
      pos.set(e.cx - s * sp * L, cp * L, e.cz + c * sp * L); look.set(e.cx, 0, e.cz);
    }
    shake(k) { if (this.save.data.settings.shake) this.rig.shake = Math.min(0.4, this.rig.shake + k); }
    moveCamera(dt) {
      const g = this.rig, h = this.hole, w = h.world, c = this.camera, pos = new T.Vector3(), look = new T.Vector3();
      let rate = 9;
      const b = this.player && this.player.ball;
      g.dist += (g.wantDist - g.dist) * damp(8, dt);
      if (g.mode === 'menu') {
        const a = this.time * 0.07 + 0.6, L = h.env.span * 0.62 + 4.5;
        pos.set(h.env.cx + Math.sin(a) * L, L * 0.62, h.env.cz + Math.cos(a) * L);
        look.set(h.env.cx, 0.2, h.env.cz);
        // On wide screens the menu sits on the left, so look a little left of the course.
        if (this.w > 860) { const side = new T.Vector3(Math.cos(a), 0, -Math.sin(a)); look.addScaledVector(side, -L * 0.3); }
        else look.y -= L * 0.1;
        rate = 3;
      } else if (g.mode === 'intro') {
        // Sweep the route backwards, from above the cup to behind the tee.
        const u = smooth(clamp((g.t - 0.7) / 3.2, 0, 1)), R = w.route, s = R.len * u;
        let i = 0; while (i < R.pts.length - 2 && R.rest[i + 1] > s) i++;
        i = R.pts.length - 2; while (i > 0 && R.rest[i] < s) i--;
        const A = R.pts[i + 1], B = R.pts[i], seg = R.rest[i] - R.rest[i + 1] || 1, k = clamp((s - R.rest[i + 1]) / seg, 0, 1);
        const p = [lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)], tee = w.tee;
        const back = Math.atan2(h.env.cx - tee.x, -(h.env.cz - tee.z)), a = lerp(back + 0.7, MG.Solver.routeAngle(w, { x: tee.x, y: tee.y + BALL_R, z: tee.z }, {}), u), D = lerp(7.4, 5.6, u);
        pos.set(p[0] - Math.sin(a) * D, p[1] + lerp(5.4, 2.9, u), p[2] + Math.cos(a) * D); look.set(p[0], p[1] + 0.3, p[2]);
        g.yaw = a; rate = g.t < 0.05 ? 1000 : 3.2;
      } else if (g.mode === 'map') {
        this.overhead(pos, look); rate = 6;
      } else if (g.mode === 'cup') {
        const q = w.cup, s = b || w.tee, a = Math.atan2(q.x - s.x, -(q.z - s.z)) + 2.45;
        if (g.cupYaw === undefined || !this.drama) g.cupYaw = g.cupYaw === undefined ? a : g.cupYaw + dt * 0.25;
        pos.set(q.x - Math.sin(g.cupYaw) * 2.7, q.y + 1.25, q.z + Math.cos(g.cupYaw) * 2.7);
        if (this.phase === 'roll' && b) look.set(lerp(q.x, b.x, 0.35), q.y + 0.2, lerp(q.z, b.z, 0.35)); else look.set(q.x, q.y + 0.45, q.z);
        rate = 6;
      } else if (g.mode === 'replay' && this.replay && this.replay.pos) {
        const r = this.replay, f = r.pos;
        if (r.left < 1.15) { const q = w.cup, a = this.time * 0.3; pos.set(q.x + Math.sin(a) * 2.4, q.y + 1.05, q.z + Math.cos(a) * 2.4); look.set(lerp(q.x, f[1], 0.4), q.y + 0.2, lerp(q.z, f[3], 0.4)); rate = 7; }
        else { const j = Math.max(0, Math.floor(r.i) - 90), o = r.data[j], a = Math.atan2(f[1] - o[1], -(f[3] - o[3])) + 0.9; const D = this.w < this.h ? 5.4 : 4; pos.set(f[1] - Math.sin(a) * D, f[2] + D * 0.45, f[3] + Math.cos(a) * D); look.set(f[1], f[2] + 0.2, f[3]); rate = 3.2; }
      } else {
        const v = b || { x: w.tee.x, y: w.tee.y, z: w.tee.z, vx: 0, vz: 0 }, sp = Math.hypot(v.vx, v.vz), fly = b && (b.mode === 'held' || (!b.grounded && b.mode === 'free' && b.y - w.cup.y > 0.8));
        // Drift round behind a rolling ball unless the player is steering the view.
        if (this.phase === 'roll' && sp > 2.2 && this.time - g.touched > 1.2 && b.mode !== 'rail') g.yaw += (this.nearestYaw(Math.atan2(v.vx, -v.vz)) - g.yaw) * damp(1.5, dt);
        if (b && b.mode === 'held') { const aim = w.cannonAim(w.cannons[b.cannon], h.S.t); g.yaw += (this.nearestYaw(Math.atan2(aim[0], -aim[2])) - g.yaw) * damp(3, dt); }
        // Swing out to the side to watch a ball go round a loop.
        const loop = b && b.mode === 'rail' && w.rails[b.rail].kind === 'loop' ? 1 : 0;
        g.side = (g.side || 0) + (loop - (g.side || 0)) * damp(loop ? 6 : 2.2, dt);
        const yaw = g.yaw + g.side * 1.15, pitch = lerp(g.pitch, 0.16, g.side);
        const D = g.dist * (1 + Math.min(0.35, sp * 0.018)) * (fly ? 1.5 : 1) * (1 + g.side * 0.45), cp = Math.cos(pitch), spn = Math.sin(pitch), fx = Math.sin(yaw), fz = -Math.cos(yaw);
        const ahead = 1.35 * cp;
        g.x += (v.x - g.x) * damp(fly ? 8 : 13, dt); g.y += (v.y - g.y) * damp(7, dt); g.z += (v.z - g.z) * damp(fly ? 8 : 13, dt);
        if (Math.hypot(v.x - g.x, v.z - g.z) > 7) { g.x = v.x; g.y = v.y; g.z = v.z; }
        look.set(g.x + fx * ahead, g.y + 0.25, g.z + fz * ahead);
        pos.set(g.x - fx * D * cp, g.y + 0.35 + D * spn, g.z - fz * D * cp);
        rate = g.blend !== undefined && g.blend < 1 ? 5 : 40;
      }
      if (g.last !== g.mode) { if (g.mode === 'cup') g.cupYaw = undefined; g.last = g.mode; g.blend = 0; }
      g.blend = Math.min(1, (g.blend || 0) + dt * 1.3);
      if (g.mode === 'play') rate = lerp(4.5, 60, smooth(g.blend));
      if (h.env.heightAt) pos.y = Math.max(pos.y, h.env.heightAt(pos.x, pos.z) + 0.6);
      if (g.reset !== h) { g.reset = h; rate = 1e4; }
      g.pos.lerp(pos, damp(rate, dt)); g.look.lerp(look, damp(rate, dt));
      g.shake *= Math.exp(-7 * dt);
      const sh = g.shake, t = this.time * 47;
      c.position.set(g.pos.x + Math.sin(t) * sh * 0.4, g.pos.y + Math.sin(t * 1.3 + 1) * sh * 0.4, g.pos.z + Math.cos(t * 0.9) * sh * 0.4);
      c.lookAt(g.look); c.updateMatrixWorld();
    }
  }

  Object.assign(MG, { Game, PERKS, BOTS, resultName });
})(typeof window !== 'undefined' ? window : globalThis);
