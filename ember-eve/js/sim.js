// The rules of the night. No drawing, no sound, no DOM: it takes input and dt,
// and leaves a list of events in `ev` for the view and audio to react to.
(function (EE) {
  const { TAU, clamp, hypot, data: D } = EE;
  const GRID = 64, GN = 46, GO = (GN / 2) * GRID; // broad-phase grid centred on the player
  const near = new Int32Array(1024);

  class Sim {
    constructor(o = {}) {
      this.seed = (o.seed === undefined ? Math.random() * 1e9 : o.seed) >>> 0;
      this.rand = EE.rng(this.seed);
      this.world = new EE.World(this.seed % 9973);
      this.hero = o.hero || 'wick';
      this.frost = o.frost || 0;
      this.hearth = o.hearth || {};
      this.view = { hw: 640, hh: 360 };
      this.t = 0; // seconds of night, pauses at the darkest hour while Krampus stands
      this.time = 0; // real seconds played
      this.ev = [];
      this.foes = [];
      this.shots = [];
      this.eshots = [];
      this.zones = [];
      this.guards = [];
      this.drops = [];
      this.warns = [];
      this.rings = [];
      this.falls = [];
      this.id = 1;
      this.kills = 0; this.coins = 0; this.lit = 0; this.straw = 0; this.evolved = 0; this.bosses = []; this.killBy = {};
      this.tally = {}; this.level = 1; this.xp = 0; this.pending = 0; this.gifts = [];
      this.over = false; this.won = false; this.dawn = 0; this.endless = false; this.boss = null;
      this.evI = 0; this.spawnAcc = 0; this.near = null; this.brz = [];
      this.mod = { hp: 1, dmg: 1, rate: 1, spd: 1, boss: 1, heal: 1 };
      for (let i = 1; i <= this.frost; i++) for (const k in this.mod) this.mod[k] += D.frost[i][k] || 0;
      this.p = { x: 0, y: 0, vx: 0, vy: 0, hp: 100, inv: 0, dash: 0, dashCd: 0, dx: 1, dy: 0, face: 1, up: false, walk: 0, moving: 0, chill: 0, hurtT: 0, aim: 0 };
      this.weapons = []; this.passives = [];
      this.head = new Int32Array(GN * GN);
      this.next = new Int32Array(2048);
      this.recalc();
      this.p.hp = this.st.maxhp;
      this.rerolls = 1 + this.st.reroll;
      this.revives = this.st.revive;
      this.addWeapon(D.heroes[this.hero].weapon);
      this.xpNext = this.need(1);
    }

    need(l) { return Math.round(5 + (l - 1) * 5.6 + Math.max(0, l - 9) * 5.5 + Math.max(0, l - 20) * 13 + Math.max(0, l - 32) * 20); }
    emit(t, x, y, a, b, c) { this.ev.push({ t, x, y, a, b, c }); }

    recalc() {
      const s = { might: 1, area: 1, haste: 0, speed: 1, dur: 1, amount: 0, armor: 0, regen: 0, maxhp: 100, magnet: 1, growth: 1, crit: 0.05, greed: 1, dash: 0, reroll: 0, revive: 0 };
      const add = (o, n) => { for (const k in o) s[k] += o[k] * n; };
      add(D.heroes[this.hero].stats, 1);
      for (const k in this.hearth) if (D.hearth[k]) add(D.hearth[k].add, this.hearth[k]);
      for (const p of this.passives) add(D.passives[p.id].add, p.lvl);
      s.might += this.lit * 0.04;
      s.haste = Math.min(0.6, s.haste);
      const old = this.st;
      this.st = s;
      if (old && s.maxhp > old.maxhp) this.p.hp += s.maxhp - old.maxhp;
      for (const w of this.weapons) this.calcWeapon(w);
    }
    calcWeapon(w) {
      const d = D.weapons[w.id], q = Object.assign({}, d.base);
      if (d.up) for (let i = 0; i < w.lvl - 1; i++) for (const k in d.up[i]) q[k] += d.up[i][k];
      const s = this.st;
      if (q.cd) q.cd *= 1 - s.haste;
      if (q.r) q.r *= s.area;
      if (q.size) q.size *= s.area;
      if (q.dur) q.dur *= s.dur;
      if (q.slow) q.slow *= s.dur;
      if (q.n) q.n += s.amount;
      if (q.spin) q.spin *= 1 + s.haste * 0.6;
      w.s = q;
    }
    addWeapon(id) { const w = { id, lvl: 1, t: 0.4, a: 0, q: 0, qt: 0, s: null }; this.weapons.push(w); this.calcWeapon(w); return w; }

    // ------------------------------------------------------------ level-ups
    evoReady() {
      return this.weapons.filter((w) => D.weapons[w.id].evo && w.lvl >= D.WMAX && this.passives.some((p) => p.id === D.weapons[w.id].pair));
    }
    options(n) {
      const R = this.rand, out = [], pool = [];
      for (const w of this.evoReady()) out.push({ kind: 'evo', id: D.weapons[w.id].evo, from: w.id });
      for (const w of this.weapons) { const d = D.weapons[w.id]; if (d.up && w.lvl < D.WMAX) pool.push([{ kind: 'weapon', id: w.id, lvl: w.lvl + 1 }, 1.35]); }
      for (const p of this.passives) if (p.lvl < D.passives[p.id].max) pool.push([{ kind: 'passive', id: p.id, lvl: p.lvl + 1 }, 1]);
      if (this.weapons.length < D.SLOTS) for (const id in D.weapons) if (!D.weapons[id].evolved && !this.weapons.some((w) => w.id === id || D.weapons[w.id].evolved === id)) pool.push([{ kind: 'weapon', id, lvl: 1 }, this.weapons.length < 3 ? 0.75 : 0.5]);
      if (this.passives.length < D.SLOTS) for (const id in D.passives) if (!this.passives.some((p) => p.id === id)) {
        const wanted = this.weapons.some((w) => D.weapons[w.id].pair === id);
        pool.push([{ kind: 'passive', id, lvl: 1 }, wanted ? 0.95 : id === 'wicks' ? 0.3 : 0.42]);
      }
      while (out.length < n && pool.length) {
        let tot = 0; for (const q of pool) tot += q[1];
        let r = R() * tot, i = 0;
        while (i < pool.length - 1 && (r -= pool[i][1]) > 0) i++;
        out.push(pool.splice(i, 1)[0][0]);
      }
      if (out.length < n) out.push({ kind: 'heal', id: 'cocoa' });
      if (out.length < n) out.push({ kind: 'coins', id: 'coin' });
      return out.slice(0, n);
    }
    take(o) {
      if (o.kind === 'evo') {
        const w = this.weapons.find((q) => q.id === o.from);
        w.id = o.id; w.lvl = 1; w.t = 0; w.q = 0; this.evolved++;
        this.tally[o.id] = this.tally[o.id] || 0;
        this.emit('evolve', this.p.x, this.p.y, o.id);
      } else if (o.kind === 'weapon') {
        const w = this.weapons.find((q) => q.id === o.id);
        if (w) w.lvl++; else this.addWeapon(o.id);
      } else if (o.kind === 'passive') {
        const p = this.passives.find((q) => q.id === o.id);
        if (p) p.lvl++; else this.passives.push({ id: o.id, lvl: 1 });
      } else if (o.kind === 'heal') this.heal(40);
      else if (o.kind === 'coins') this.coins += 15;
      this.recalc();
    }
    // What a gift holds: upgrades to things you already carry.
    openGift() {
      const n = this.rand() < 0.07 ? 5 : this.rand() < 0.3 ? 3 : 1, got = [];
      for (let i = 0; i < n; i++) {
        const e = this.evoReady()[0];
        const have = this.options(12).filter((o) => o.kind === 'evo' || (o.lvl > 1 && (o.kind === 'weapon' || o.kind === 'passive')));
        const o = e ? { kind: 'evo', id: D.weapons[e.id].evo, from: e.id } : have.length ? have[Math.floor(this.rand() * have.length)] : { kind: 'coins', id: 'coin' };
        this.take(o);
        got.push(o);
      }
      this.coins += 5;
      return got;
    }

    gainXp(v) {
      this.xp += v * this.st.growth;
      while (this.xp >= this.xpNext) { this.xp -= this.xpNext; this.level++; this.pending++; this.xpNext = this.need(this.level); this.emit('level', this.p.x, this.p.y); }
    }
    heal(v) {
      const p = this.p, was = p.hp;
      p.hp = Math.min(this.st.maxhp, p.hp + v * this.mod.heal);
      if (p.hp - was >= 1) this.emit('heal', p.x, p.y, p.hp - was);
    }

    // ------------------------------------------------------------ neighbours
    buildGrid() {
      this.head.fill(-1);
      this.gx = this.p.x - GO; this.gy = this.p.y - GO;
      const f = this.foes;
      if (this.next.length < f.length) this.next = new Int32Array(f.length * 2);
      for (let i = 0; i < f.length; i++) {
        const cx = clamp(((f[i].x - this.gx) / GRID) | 0, 0, GN - 1), cy = clamp(((f[i].y - this.gy) / GRID) | 0, 0, GN - 1), k = cy * GN + cx;
        this.next[i] = this.head[k]; this.head[k] = i;
      }
    }
    // Fills `near` with foes whose body touches the circle; returns how many.
    query(x, y, r) {
      const f = this.foes, m = r + 60;
      const x0 = clamp(((x - m - this.gx) / GRID) | 0, 0, GN - 1), x1 = clamp(((x + m - this.gx) / GRID) | 0, 0, GN - 1), y0 = clamp(((y - m - this.gy) / GRID) | 0, 0, GN - 1), y1 = clamp(((y + m - this.gy) / GRID) | 0, 0, GN - 1);
      let n = 0;
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (let i = this.head[cy * GN + cx]; i >= 0; i = this.next[i]) {
        const e = f[i];
        if (!e || e.dead || e.under) continue;
        const dx = e.x - x, dy = e.y - y, q = r + e.r;
        if (dx * dx + dy * dy < q * q && n < 1024) near[n++] = i;
      }
      return n;
    }
    nearest(x, y, max, skip) {
      let best = null, bd = max * max;
      for (const e of this.foes) {
        if (e.dead || e.under || (skip && skip.includes(e.id))) continue;
        const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }
    onScreen(e) { return Math.abs(e.x - this.p.x) < this.view.hw && Math.abs(e.y - this.p.y) < this.view.hh; }

    // ------------------------------------------------------------ hurting things
    hit(e, dmg, src, o) {
      if (e.dead) return;
      let v = dmg * this.st.might * (0.9 + this.rand() * 0.2), crit = false;
      if (this.rand() < this.st.crit) { v *= 2; crit = true; }
      if (e.stun > 0 || e.slow > 0) v *= 1.1; // brittle with cold
      v = Math.max(1, v);
      e.hp -= v; e.flash = 1;
      this.tally[src] = (this.tally[src] || 0) + Math.min(v, v + e.hp);
      if (o) {
        if (o.kb && !e.boss) { const d = hypot(e.x - o.x, e.y - o.y) || 1, k = o.kb / e.mass; if (!e.ghost) { e.kx += ((e.x - o.x) / d) * k; e.ky += ((e.y - o.y) / d) * k; } }
        if (o.burn) this.burn(e, o.burn, src);
        if (o.slow) e.slow = Math.max(e.slow, o.slow);
        if (o.stun) e.stun = Math.max(e.stun, e.boss ? o.stun * 0.2 : o.stun);
      }
      this.emit('hit', e.x, e.y - e.r, v, crit, e);
      if (e.hp <= 0) this.kill(e, src);
    }
    burn(e, dps, src) {
      if (e.straw && !e.burnT) this.straw++;
      e.burn = Math.max(e.burn, dps * (e.straw ? 2.5 : 1)); e.burnT = 2.6; e.burnSrc = src;
    }
    kill(e, src) {
      if (e.dead) return;
      e.dead = true; this.kills++;
      this.killBy[e.kind] = (this.killBy[e.kind] || 0) + 1;
      this.emit('die', e.x, e.y, e);
      const R = this.rand;
      if (e.boss) { this.bossDown(e); return; }
      this.drop('spark', e.x, e.y, e.elite ? e.xp * 6 : e.xp);
      if (e.elite) { this.drop('gift', e.x, e.y + 6); for (let i = 0; i < 4; i++) this.drop('coin', e.x + R.range(-24, 24), e.y + R.range(-24, 24)); }
      else {
        const r = R();
        if (r < 0.022 * this.st.greed) this.drop('coin', e.x, e.y);
        else if (r > 0.9945) this.drop('cocoa', e.x, e.y);
        else if (r > 0.9925) this.drop(R.pick(['horseshoe', 'watch', 'bell', 'horseshoe']), e.x, e.y);
      }
      if (e.def.split) for (const s of [-1, 0, 1]) { const q = this.spawn('snowhead', e.x + s * 16, e.y + 4); q.kx = s * 190; q.ky = -Math.abs(s) * 40; }
      if (e.straw && e.burnT > 0) { this.zones.push({ k: 'fire', x: e.x, y: e.y, r: 34, t: 0, life: 2.4, dmg: 7, tick: 0, src: e.burnSrc || 'ember' }); }
      if (e.kind === 'bauble') this.pop(e);
    }
    pop(e) {
      this.emit('boom', e.x, e.y, 74, 'bauble');
      if (hypot(this.p.x - e.x, this.p.y - e.y) < 74 + 8) this.hurt(e.dmg);
      const n = this.query(e.x, e.y, 74);
      const list = []; for (let i = 0; i < n; i++) list.push(this.foes[near[i]]);
      for (const f of list) if (f !== e) this.hit(f, 22, 'bauble', { kb: 160, x: e.x, y: e.y });
    }
    bossDown(e) {
      this.boss = null; this.bosses.push(e.kind); (this.fights = this.fights || []).push(Math.round(this.time - this.bossAt));
      this.warns.length = 0; this.rings.length = 0; this.eshots.length = 0;
      this.emit('bossdown', e.x, e.y, e);
      for (let i = 0; i < 14; i++) this.drop('spark', e.x + this.rand.range(-90, 90), e.y + this.rand.range(-70, 70), e.xp / 5);
      for (let i = 0; i < 12; i++) this.drop('coin', e.x + this.rand.range(-100, 100), e.y + this.rand.range(-70, 70));
      this.drop('gift', e.x, e.y + 10); this.drop('cocoa', e.x + 40, e.y + 20);
      if (e.kind === 'krampus' && !this.won) { this.won = true; this.dawnAt = this.time; for (const f of this.foes) if (!f.dead && f !== e) { f.dead = true; this.emit('die', f.x, f.y, f); } }
    }
    hurt(v, chill) {
      const p = this.p;
      if (p.inv > 0 || p.dash > 0 || this.over || this.won && !this.endless) return false;
      v = Math.max(1, v * this.mod.dmg - this.st.armor);
      p.hp -= v; p.inv = 0.55; p.hurtT = 1;
      if (chill) p.chill = 1.4;
      this.emit('hurt', p.x, p.y, v);
      if (p.hp <= 0) {
        if (this.revives > 0) { this.revives--; p.hp = this.st.maxhp * 0.6; p.inv = 2.5; this.emit('revive', p.x, p.y); this.blast(p.x, p.y, 320, 80, 'ember', { kb: 700 }); }
        else { p.hp = 0; this.over = true; this.emit('dead', p.x, p.y); }
      }
      return true;
    }
    blast(x, y, r, dmg, src, o = {}) {
      const n = this.query(x, y, r), list = [];
      for (let i = 0; i < n; i++) list.push(this.foes[near[i]]);
      o.x = x; o.y = y;
      for (const e of list) this.hit(e, dmg, src, o);
      return n;
    }
    drop(k, x, y, v) {
      if (k === 'spark' && this.drops.length > 340) { // merge into a nearby spark when the snow is littered
        for (const d of this.drops) if (d.k === 'spark' && !d.pull) { d.v += v; d.tier = d.v >= 25 ? 2 : d.v >= 5 ? 1 : 0; return; }
      }
      const a = this.rand() * TAU;
      this.drops.push({ k, x, y, v: v || 0, tier: v >= 25 ? 2 : v >= 5 ? 1 : 0, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, z: 0, vz: 130, pull: 0, t: 0 });
    }

    // ------------------------------------------------------------ spawning
    hpScale() { const m = this.time / 60; return (1 + m * 0.16 + m * m * 0.034 + (this.endless ? Math.pow(Math.max(0, m - 10), 1.6) * 0.5 : 0)) * this.mod.hp; }
    spawn(kind, x, y, elite) {
      const d = D.foes[kind], R = this.rand;
      const hp = d.hp * (d.boss ? this.mod.boss * (this.endless ? 1 + (this.time / 60 - 9) * 0.5 : 1) : this.hpScale()) * (elite ? 11 : 1);
      const e = { id: this.id++, kind, def: d, x, y, vx: 0, vy: 0, kx: 0, ky: 0, hp, max: hp, r: d.r * (elite ? 1.55 : 1), spd: d.spd * R.range(0.9, 1.1) * this.mod.spd * (elite ? 0.92 : 1), dmg: d.dmg * (1 + this.time / 1500) * (elite ? 1.4 : 1), xp: d.xp, mass: d.mass * (elite ? 6 : 1), ai: d.ai, boss: d.boss || 0, elite: elite ? 1 : 0, ghost: d.ghost, straw: d.straw, flash: 0, burn: 0, burnT: 0, slow: 0, stun: 0, face: 1, ph: R(), st: 0, tm: R.range(0.5, 2.5), a: R() * TAU, z: d.fly || 0, tick: R() * 0.25, leafT: 0, dead: false };
      this.foes.push(e);
      return e;
    }
    edge(m) { // a point just outside the view, off the ice of the screen edge
      const { hw, hh } = this.view, R = this.rand, p = this.p, w = hw + (m || 50), h = hh + (m || 50);
      return R() < w / (w + h) ? { x: p.x + R.range(-w, w), y: p.y + R.sign() * h + (R() < 0.5 ? 20 : 0) } : { x: p.x + R.sign() * w, y: p.y + R.range(-h, h) };
    }
    pickMix(mix) { let t = 0; for (const k in mix) t += mix[k]; let r = this.rand() * t; for (const k in mix) if ((r -= mix[k]) <= 0) return k; return Object.keys(mix)[0]; }
    director(dt) {
      if (this.won && !this.endless) return;
      const m = this.endless ? 4 + (Math.floor(this.time / 60) % 6) : Math.min(D.waves.length - 1, Math.floor(this.t / 60)), w = D.waves[m];
      const alive = this.foes.length, more = this.mod.rate * (this.endless ? 1.3 : 1);
      this.spawnAcc += w.rate * more * dt;
      if (alive < w.min * more) this.spawnAcc += dt * 7;
      const cap = 330;
      while (this.spawnAcc >= 1) { this.spawnAcc--; if (this.foes.length < cap) { const q = this.edge(); this.spawn(this.pickMix(w.mix), q.x, q.y); } }
      if (!this.endless) while (this.evI < D.events.length && D.events[this.evI][0] <= this.t) this.event(...D.events[this.evI++].slice(1));
      else if (this.time > (this.nextEv || 0)) { this.nextEv = this.time + 26; const r = this.rand; const n = Math.floor(this.time / 60); if (!this.boss && this.time > (this.nextBoss || (this.nextBoss = this.time + 100))) { this.nextBoss = this.time + 150; this.event('boss', r.pick(['cat', 'mari', 'krampus'])); } else this.event(...r.pick([['elite', 'kramp'], ['elite', 'goat'], ['ring', 'kramp', 20 + n], ['stampede', 'goat', 10 + n], ['pack', 'wolf', 12 + n], ['flock', 'raven', 24 + n]])); }
    }
    event(what, kind, n) {
      const R = this.rand, p = this.p, { hw, hh } = this.view, dist = hypot(hw, hh) * 0.86;
      if (what === 'elite') { const q = this.edge(80); this.spawn(kind, q.x, q.y, true); this.emit('elite', q.x, q.y, kind); }
      else if (what === 'boss') { const a = R() * TAU, e = this.spawn(kind, p.x + Math.cos(a) * dist, p.y + Math.sin(a) * dist); this.boss = e; this.bossAt = this.time; e.bt = 1.6; e.bs = 'walk'; e.n = 0; this.emit('boss', e.x, e.y, kind); }
      else if (what === 'grove') { for (let i = 0; i < n; i++) { const q = this.edge(90), e = this.spawn(kind, q.x, q.y); e.under = true; e.st = 2; } }
      else if (what === 'ring') { const r = Math.min(hw, hh) * 0.5 + hypot(hw, hh) * 0.42; for (let i = 0; i < n; i++) { const a = (i / n) * TAU; this.spawn(kind, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); } this.emit('horn', p.x, p.y, 'ring'); }
      else {
        const a = R() * TAU, cx = p.x + Math.cos(a) * (dist + 60), cy = p.y + Math.sin(a) * (dist + 60);
        for (let i = 0; i < n; i++) {
          const e = this.spawn(kind, cx + R.range(-90, 90), cy + R.range(-90, 90));
          if (what === 'stampede') { e.st = 3; e.a = a + Math.PI + R.range(-0.08, 0.08); e.tm = 4.2; }
          if (what === 'flock') e.a = a + Math.PI;
        }
        this.emit('horn', p.x, p.y, what);
      }
    }

    // ------------------------------------------------------------ one step
    step(dt, inp) {
      const p = this.p;
      if (this.over) return;
      this.time += dt;
      if (!this.won) { if (this.t < D.NIGHT || !this.boss) this.t = Math.min(D.NIGHT, this.t + dt); }
      else if (!this.endless) this.dawn = Math.min(1, this.dawn + dt / 5);
      this.movePlayer(dt, inp);
      this.buildGrid();
      this.director(dt);
      this.stepBraziers(dt);
      this.stepFoes(dt);
      this.buildGrid();
      this.stepWeapons(dt);
      this.stepShots(dt);
      this.stepGuards(dt);
      this.stepZones(dt);
      this.stepDrops(dt);
      // compact the dead
      const f = this.foes; let j = 0;
      for (let i = 0; i < f.length; i++) if (!f[i].dead) f[j++] = f[i];
      f.length = j;
    }

    movePlayer(dt, inp) {
      const p = this.p, s = this.st;
      let ix = inp.x || 0, iy = inp.y || 0; const m = hypot(ix, iy);
      if (m > 1) { ix /= m; iy /= m; }
      p.inv = Math.max(0, p.inv - dt); p.dashCd = Math.max(0, p.dashCd - dt); p.chill = Math.max(0, p.chill - dt); p.hurtT = Math.max(0, p.hurtT - dt * 2.5);
      p.ice = this.world.onIce(p.x, p.y);
      if (m > 0.1) { p.dx = ix / (m > 1 ? 1 : m); p.dy = iy / (m > 1 ? 1 : m); }
      if (inp.dash && p.dashCd <= 0) { p.dash = 0.2; p.inv = Math.max(p.inv, 0.34); p.dashCd = 2.4 * (1 - Math.min(0.7, s.dash)); this.emit('dash', p.x, p.y, p.dx, p.dy); }
      const spd = 168 * s.speed * (p.chill > 0 ? 0.62 : 1) * (p.ice ? 1.12 : 1);
      if (p.dash > 0) { p.dash -= dt; p.vx = p.dx * 620; p.vy = p.dy * 620; }
      else { const k = 1 - Math.exp(-dt * (p.ice && this.hero !== 'tilda' ? 2.6 : 14)); p.vx += (ix * spd - p.vx) * k; p.vy += (iy * spd - p.vy) * k; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      this.world.collide(p, 11);
      const v = hypot(p.vx, p.vy); p.moving = v;
      if (m > 0.1) { if (Math.abs(ix) > 0.15) p.face = ix > 0 ? 1 : -1; p.up = iy < -0.5 && Math.abs(iy) > Math.abs(ix); }
      p.walk += (dt * v) / 62;
      if (s.regen) p.hp = Math.min(s.maxhp, p.hp + s.regen * this.mod.heal * dt);
    }

    stepBraziers(dt) {
      const p = this.p;
      this.world.nearBraziers(p.x, p.y, this.brz);
      let best = null, bd = 1e12;
      for (const b of this.brz) {
        const d = hypot(b.x - p.x, b.y - p.y);
        if (b.lit > 0) {
          b.lit -= dt;
          if (d < 150) p.hp = Math.min(this.st.maxhp, p.hp + 3 * this.mod.heal * dt);
        }
        if (b.used) continue;
        if (d < bd) { bd = d; best = b; }
        if (d < 92 && !(this.won && !this.endless)) {
          b.prog += dt / 2.6; b.on = 1;
          if (b.prog >= 1) this.light(b);
        } else { b.on = 0; b.prog = Math.max(0, b.prog - dt * 0.25); }
      }
      this.near = best; this.nearD = Math.sqrt(bd * bd);
    }
    light(b) {
      b.used = true; b.lit = 26; b.on = 0; this.lit++;
      this.recalc(); this.heal(25);
      this.emit('light', b.x, b.y);
      this.blast(b.x, b.y, 260, 45, 'brazier', { kb: 620, burn: 8 });
      this.zones.push({ k: 'brazier', x: b.x, y: b.y, r: 135, t: 0, life: 26, dmg: 9, tick: 0, src: 'brazier' });
      for (let i = 0; i < 5; i++) this.drop('coin', b.x + this.rand.range(-40, 40), b.y + 30 + this.rand.range(-10, 30));
      this.drop('spark', b.x + 20, b.y + 50, Math.max(6, this.xpNext * 0.45));
    }

    // ------------------------------------------------------------ creatures
    stepFoes(dt) {
      const p = this.p, f = this.foes, R = this.rand, { hw, hh } = this.view, farX = hw + 340, farY = hh + 340;
      const frozen = this.freeze > 0; if (frozen) this.freeze -= dt;
      for (let i = 0; i < f.length; i++) {
        const e = f[i];
        if (e.dead) continue;
        e.flash = Math.max(0, e.flash - dt * 7);
        if (e.slow > 0) e.slow -= dt;
        if (e.stun > 0) e.stun -= dt;
        if (e.burnT > 0) {
          e.burnT -= dt; e.btk = (e.btk || 0) + dt;
          if (e.btk > 0.4) { e.btk = 0; const v = e.burn * 0.4 * this.st.might; e.hp -= v; this.tally[e.burnSrc] = (this.tally[e.burnSrc] || 0) + v; this.emit('burn', e.x, e.y, e); if (e.hp <= 0) { this.kill(e, e.burnSrc); continue; } }
          if (e.burnT <= 0) { e.burn = 0; e.burnT = 0; }
        }
        let dx = p.x - e.x, dy = p.y - e.y, d = hypot(dx, dy) || 1;
        if (e.boss) { this.stepBoss(e, dt, dx, dy, d); }
        else {
          // stragglers are quietly brought round to the other side
          if (Math.abs(dx) > farX || Math.abs(dy) > farY) { if (e.st === 3) { e.dead = true; continue; } const q = this.edge(); e.x = q.x; e.y = q.y; e.st = e.under ? 2 : 0; continue; }
          const slow = (e.slow > 0 ? 0.55 : 1) * (frozen || e.stun > 0 ? 0 : 1), sp = e.spd * slow;
          let mx = dx / d, my = dy / d, k = 1;
          e.tm -= dt * (slow ? 1 : 0);
          switch (e.ai) {
            case 'flit': { const w = Math.sin(this.time * 2.2 + e.ph * 9) * 0.9; const c = Math.cos(w), s = Math.sin(w), x = mx; mx = mx * c - my * s; my = x * s + my * c; k = 1 + Math.sin(this.time * 3 + e.ph * 7) * 0.25; break; }
            case 'lunge':
              if (e.st === 0) { if (d < 210 && e.tm <= 0) { e.st = 1; e.tm = 0.5; e.a = Math.atan2(dy, dx); } }
              else if (e.st === 1) { k = 0; if (e.tm <= 0) { e.st = 2; e.tm = 0.42; } }
              else { mx = Math.cos(e.a); my = Math.sin(e.a); k = 4.2; if (e.tm <= 0) { e.st = 0; e.tm = R.range(1.6, 3); } }
              break;
            case 'ram':
              if (e.st === 0) { if (d < 330 && e.tm <= 0) { e.st = 1; e.tm = 0.65; e.a = Math.atan2(dy, dx); } }
              else if (e.st === 1) { k = -0.25; if (e.tm <= 0) { e.st = 2; e.tm = 1.05; } }
              else { mx = Math.cos(e.a); my = Math.sin(e.a); k = e.st === 3 ? 3.4 : 4; if (e.tm <= 0) { if (e.st === 3 && Math.abs(dx) > hw) { e.dead = true; continue; } e.st = 0; e.tm = R.range(1.8, 3.2); } }
              break;
            case 'shoot':
              if (d < 330 && d > 90) { k = 0; if (e.tm <= 0) { e.tm = R.range(2.3, 3.4); this.eshots.push({ k: 'nut', x: e.x, y: e.y - 24, vx: mx * 205, vy: my * 205, r: 8, dmg: e.dmg, life: 3.4, a: 0 }); this.emit('spit', e.x, e.y); e.kx -= mx * 60; e.ky -= my * 60; } else if (e.tm < 0.5) e.st = 1; else e.st = 0; } else e.st = 0;
              break;
            case 'bomb':
              if (e.st === 0 && d < 62) { e.st = 1; e.tm = 0.75; this.emit('fuse', e.x, e.y); }
              if (e.st === 1) { k = 0.25; if (e.tm <= 0) { e.dead = true; this.kills++; this.killBy.bauble = (this.killBy.bauble || 0) + 1; this.emit('die', e.x, e.y, e); this.pop(e); this.drop('spark', e.x, e.y, e.xp); continue; } }
              break;
            case 'hop':
              if (e.st === 0) { if (d < 240 && e.tm <= 0) { e.st = 1; e.tm = 0.55; const h = Math.min(d, 170); e.jx = mx * h / 0.55; e.jy = my * h / 0.55; } }
              else { k = 0; if (slow) { e.x += e.jx * dt; e.y += e.jy * dt; } e.z = Math.sin((1 - e.tm / 0.55) * Math.PI) * 58; if (e.tm <= 0) { e.z = 0; e.st = 0; e.tm = R.range(1.4, 2.8); this.emit('thud', e.x, e.y); } }
              break;
            case 'ambush': // stands among the pines until you walk past it
              if (e.under) { k = 0; if (d < 128) { e.under = false; e.st = 1; e.tm = 0.55; this.emit('growl', e.x, e.y); } }
              else if (e.st === 1) { k = 0; if (e.tm <= 0) e.st = 0; }
              else k = 1.75;
              break;
          }
          e.vx = mx * sp * k; e.vy = my * sp * k;
          // keep bodies apart
          const cx = clamp(((e.x - this.gx) / GRID) | 0, 0, GN - 1), cy = clamp(((e.y - this.gy) / GRID) | 0, 0, GN - 1);
          if (e.st < 2 || e.ai === 'chase') {
            let c = 0;
            for (let j = this.head[cy * GN + cx]; j >= 0 && c < 9; j = this.next[j]) {
              const o = f[j]; if (o === e || !o || o.dead) continue; c++;
              const ox = e.x - o.x, oy = e.y - o.y, m = (e.r + o.r) * 0.92, q = ox * ox + oy * oy;
              if (q < m * m && q > 0.01) { const l = Math.sqrt(q), push = ((m - l) / l) * 5 * (o.mass > e.mass ? 1.5 : 1); e.vx += ox * push; e.vy += oy * push; }
            }
          }
          e.x += (e.vx + e.kx) * dt; e.y += (e.vy + e.ky) * dt;
          const fr = Math.exp(-dt * 7); e.kx *= fr; e.ky *= fr;
          if (!e.ghost && !e.def.fly && e.ai !== 'ambush' && ((i + ((this.time * 60) | 0)) & 1)) this.world.collide(e, e.r * 0.6);
          if (Math.abs(dx) > 4) e.face = e.st >= 2 && (e.ai === 'ram' || e.ai === 'lunge') ? (Math.cos(e.a) > 0 ? 1 : -1) : dx > 0 ? 1 : -1;
          e.ph += (hypot(e.vx, e.vy) * dt) / (e.def.fly ? 60 : 46 + e.r) + (e.ghost || e.def.fly ? dt * 1.6 : 0);
        }
        // touching you
        dx = p.x - e.x; dy = p.y - e.y;
        const m = e.r * 0.82 + 10;
        if (dx * dx + dy * dy < m * m && e.z < 30 && !frozen && e.stun <= 0 && !e.under && e.ai !== 'bomb') this.hurt(e.dmg, e.def.chill);
      }
    }

    // ------------------------------------------------------------ bosses
    warnCircle(x, y, r, t, fn) { this.warns.push({ k: 'circle', x, y, r, t: 0, max: t, fn }); }
    warnLine(x, y, a, len, w, t, fn) { this.warns.push({ k: 'line', x, y, a, len, w, t: 0, max: t, fn }); }
    fan(kind, x, y, a, n, spread, spd, dmg, r, o) { for (let i = 0; i < n; i++) { const q = a + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0); this.eshots.push(Object.assign({ k: kind, x, y, vx: Math.cos(q) * spd, vy: Math.sin(q) * spd, r, dmg, life: 4, a: q }, o)); } }
    stepBoss(e, dt, dx, dy, d) {
      const p = this.p, R = this.rand, rage = e.hp < e.max * 0.45 ? 1 : 0, q = rage ? 0.74 : 1;
      const spd = e.spd * (e.slow > 0 ? 0.8 : 1);
      e.bt -= dt; e.ph += dt; e.under = false; e.rage = rage;
      const walk = (k) => { const s = spd * k * (d > 600 ? 2.6 : 1); if (d > 30) { e.x += (dx / d) * s * dt; e.y += (dy / d) * s * dt; } e.wk = (e.wk || 0) + (s * dt) / 70; if (Math.abs(dx) > 12) e.face = dx > 0 ? 1 : -1; };
      const next = (s, t) => { e.bs = s; e.bt = t; };
      if (e.kind === 'cat') {
        if (e.bs === 'walk') { walk(1); if (e.bt <= 0) { e.n++; if (e.n % 4 === 0) { next('hiss', 0.9); this.emit('hiss', e.x, e.y); } else if (d < 150) { next('swipe', 0.45); e.aim = Math.atan2(dy, dx); } else { e.k = rage ? 3 : 1 + (e.n % 2); next('crouch', 0.55 * q); } } }
        else if (e.bs === 'crouch') { if (Math.abs(dx) > 12) e.face = dx > 0 ? 1 : -1; if (e.bt <= 0) { e.x0 = e.x; e.y0 = e.y; e.x1 = p.x + p.vx * 0.35; e.y1 = p.y + p.vy * 0.35; const m = hypot(e.x1 - e.x, e.y1 - e.y); if (m > 520) { e.x1 = e.x + ((e.x1 - e.x) / m) * 520; e.y1 = e.y + ((e.y1 - e.y) / m) * 520; } this.warnCircle(e.x1, e.y1, 104, 0.8 * q); e.lt = 0.8 * q; next('leap', e.lt); this.emit('leap', e.x, e.y); } }
        else if (e.bs === 'leap') { const t = clamp(1 - e.bt / e.lt, 0, 1); e.x = EE.lerp(e.x0, e.x1, t); e.y = EE.lerp(e.y0, e.y1, t); e.z = Math.sin(t * Math.PI) * 190; e.under = e.z > 70; if (e.bt <= 0) { e.z = 0; this.emit('slam', e.x, e.y, 104); if (hypot(p.x - e.x, p.y - e.y) < 110) this.hurt(e.dmg * 1.15); if (rage) this.fan('claw', e.x, e.y, 0, 10, TAU * 0.9, 190, e.dmg * 0.6, 12); if (--e.k > 0) next('crouch', 0.3); else next('walk', R.range(1.6, 2.4) * q); } }
        else if (e.bs === 'swipe') { if (e.bt <= 0) { this.fan('claw', e.x + Math.cos(e.aim) * 40, e.y + Math.sin(e.aim) * 40, e.aim, rage ? 7 : 5, 1.3, 300, e.dmg * 0.7, 13, { life: 1.6 }); this.emit('swipe', e.x, e.y); next('walk', 1.3 * q); } }
        else if (e.bs === 'hiss') { if (e.bt <= 0) { for (let i = 0; i < (rage ? 12 : 8); i++) { const a = R() * TAU; this.spawn('raven', e.x + Math.cos(a) * 80, e.y + Math.sin(a) * 80); } next('walk', 1.6); } }
      } else if (e.kind === 'mari') {
        if (e.bs === 'walk') { walk(0.9); if (e.bt <= 0) { e.n++; const c = e.n % 3; if (d > 640) { next('fade', 0.7); this.emit('fade', e.x, e.y); } else if (c === 1) { e.k = rage ? 3 : 2; next('aim', 0.01); } else if (c === 2) { e.k = rage ? 6 : 4; next('ribbons', 0.4); } else { next('toll', 1); this.emit('bigbell', e.x, e.y); } } }
        else if (e.bs === 'aim') { if (e.bt <= 0) { e.aim = Math.atan2(dy + p.vy * 0.3, dx + p.vx * 0.3); e.face = Math.cos(e.aim) > 0 ? 1 : -1; this.warnLine(e.x, e.y, e.aim, 700, 78, 0.85 * q); e.lt = 0.85 * q; next('rear', e.lt); this.emit('neigh', e.x, e.y); } }
        else if (e.bs === 'rear') { if (e.bt <= 0) next('charge', 0.62); }
        else if (e.bs === 'charge') { e.x += Math.cos(e.aim) * 1130 * dt; e.y += Math.sin(e.aim) * 1130 * dt; e.wk = (e.wk || 0) + dt * 5; if ((e.tk = (e.tk || 0) - dt) < 0) { e.tk = 0.05; this.emit('trample', e.x, e.y); } if (e.bt <= 0) { if (--e.k > 0) next('aim', 0.35); else next('walk', R.range(1.2, 2) * q); } }
        else if (e.bs === 'ribbons') { if (e.bt <= 0) { const n = rage ? 16 : 12; this.fan('ribbon', e.x, e.y - 30, e.k * 0.21, n, TAU * (1 - 1 / n), 168, e.dmg * 0.62, 11, { life: 5 }); this.emit('whip', e.x, e.y); if (--e.k > 0) next('ribbons', 0.52 * q); else next('walk', 1.8 * q); } }
        else if (e.bs === 'toll') { if (e.bt <= 0) { for (let i = 0; i < (rage ? 12 : 8); i++) { const a = (i / (rage ? 12 : 8)) * TAU; this.spawn('wight', p.x + Math.cos(a) * 300, p.y + Math.sin(a) * 300); } next('walk', 2.2 * q); } }
        else if (e.bs === 'fade') { e.under = true; if (e.bt <= 0) { const a = Math.atan2(p.vy, p.vx) + R.range(-0.5, 0.5); e.x = p.x + Math.cos(a) * 330; e.y = p.y + Math.sin(a) * 330; this.emit('fade', e.x, e.y); next('walk', 0.6); } }
      } else if (e.kind === 'krampus') {
        if (e.bs === 'walk') { walk(rage ? 1.25 : 1); if (e.bt <= 0) { e.n++; const c = e.n % 5; if (c === 1) { e.k = rage ? 4 : 3; next('coal', 0.55); } else if (c === 2) { next('windup', 0.7 * q); this.emit('growl', e.x, e.y); } else if (c === 3) { e.aim = Math.atan2(dy + p.vy * 0.35, dx + p.vx * 0.35); this.warnLine(e.x, e.y, e.aim, 620, 52, 0.8 * q); next('hook', 0.8 * q); this.emit('chain', e.x, e.y); } else if (c === 4) { next('call', 0.8); this.emit('growl', e.x, e.y); } else { e.k = rage ? 7 : 5; next('birch', 0.2); } } }
        else if (e.bs === 'coal') { if (e.bt <= 0) { this.fan('coal', e.x, e.y - 40, Math.atan2(dy, dx), rage ? 7 : 5, 1.05, 235, e.dmg * 0.62, 11); this.emit('whip', e.x, e.y); if (--e.k > 0) next('coal', 0.42 * q); else next('walk', 1.4 * q); } }
        else if (e.bs === 'windup') { if (e.bt <= 0) { this.emit('slam', e.x, e.y, 130); if (d < 120) this.hurt(e.dmg); for (let i = 0; i < (rage ? 3 : 2); i++) this.rings.push({ x: e.x, y: e.y, r: 60 - i * 130, spd: 330, w: 26, max: 640, dmg: e.dmg * 0.8 }); next('walk', 1.7 * q); } }
        else if (e.bs === 'hook') { if (e.bt <= 0) { const a = e.aim, lx = p.x - e.x, ly = p.y - e.y, al = lx * Math.cos(a) + ly * Math.sin(a), off = Math.abs(-lx * Math.sin(a) + ly * Math.cos(a)); this.emit('hook', e.x, e.y, a, 620); if (al > 0 && al < 620 && off < 34 && this.hurt(e.dmg * 0.7)) { p.vx = -Math.cos(a) * 900; p.vy = -Math.sin(a) * 900; p.x -= Math.cos(a) * Math.max(0, al - 150); p.y -= Math.sin(a) * Math.max(0, al - 150); p.chill = 0.8; } next('walk', 0.9 * q); } }
        else if (e.bs === 'call') { if (e.bt <= 0) { for (let i = 0; i < (rage ? 12 : 8); i++) { const a = R() * TAU; const s = this.spawn('kramp', e.x + Math.cos(a) * 110, e.y + Math.sin(a) * 90); s.kx = Math.cos(a) * 200; s.ky = Math.sin(a) * 200; } next('walk', 1.8 * q); } }
        else if (e.bs === 'birch') { if (e.bt <= 0) { const a = R() * TAU, m = R.range(0, 90); this.warnCircle(p.x + p.vx * 0.5 + Math.cos(a) * m, p.y + p.vy * 0.5 + Math.sin(a) * m, 74, 0.85, 'strike'); if (--e.k > 0) next('birch', 0.26 * q); else next('walk', 1.6 * q); } }
      }
      if (e.bs !== 'charge' && e.bs !== 'leap') { e.kx = e.ky = 0; }
    }

    // ------------------------------------------------------------ weapons
    stepWeapons(dt) {
      if (this.won && !this.endless) return;
      for (const w of this.weapons) { w.t -= dt; this['w_' + w.id](w, w.s, dt); }
    }
    volley(w, s, dt, gap, fire) {
      if (w.t <= 0 && w.q <= 0) { w.t = s.cd; w.q = s.n; w.qt = 0; w.i = 0; }
      if (w.q > 0) { w.qt -= dt; while (w.q > 0 && w.qt <= 0) { w.qt += gap; w.q--; if (fire(w.i++) === false) { w.q = 0; w.t = 0.15; } } }
    }
    shot(o) { this.shots.push(Object.assign({ x: this.p.x, y: this.p.y - 22, r: 9, pierce: 0, life: 1.4, hits: [], a: 0, t: 0 }, o)); }
    aimAt(e) { return Math.atan2(e.y - e.r * 0.4 - (this.p.y - 22), e.x - this.p.x); }
    w_match(w, s, dt) {
      this.volley(w, s, dt, 0.075, (i) => {
        if (i % 3 === 0 || !w.tg || w.tg.dead) w.tg = this.nearest(this.p.x, this.p.y, 520);
        if (!w.tg) return false;
        const a = this.aimAt(w.tg) + (i ? this.rand.range(-0.13, 0.13) : 0), evo = w.id === 'roman';
        this.shot({ k: evo ? 'candle' : 'match', vx: Math.cos(a) * s.spd, vy: Math.sin(a) * s.spd, a, dmg: s.dmg, pierce: s.pierce, burn: s.burn, src: w.id, boom: evo ? s.r : 0, hue: i % 4, r: 9 * this.st.area });
        this.emit('shoot', this.p.x, this.p.y, evo ? 'candle' : 'match');
      });
    }
    w_roman(w, s, dt) { this.w_match(w, s, dt); }
    w_bells(w, s, dt) {
      this.volley(w, s, dt, 0.3, () => {
        this.emit('ring', this.p.x, this.p.y, s.r, w.id);
        this.blast(this.p.x, this.p.y, s.r, s.dmg, w.id, { kb: s.kb, stun: s.stun });
        if (s.heal) this.p.hp = Math.min(this.st.maxhp, this.p.hp + s.heal * this.mod.heal);
      });
    }
    w_toll(w, s, dt) { this.w_bells(w, s, dt); }
    w_holly(w, s, dt) {
      const p = this.p, evo = w.id === 'crown', rings = evo ? 2 : 1;
      w.a += s.spin * dt; w.leaves = w.leaves || []; w.leaves.length = 0;
      for (let g = 0; g < rings; g++) {
        const n = evo ? Math.ceil(s.n / 2) : s.n, rr = s.r * (g ? 1.62 : 1), dir = g ? -0.8 : 1;
        for (let i = 0; i < n; i++) {
          const a = w.a * dir + (i / n) * TAU, x = p.x + Math.cos(a) * rr, y = p.y - 8 + Math.sin(a) * rr * 0.92;
          w.leaves.push({ x, y, a: a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2), s: s.size / 14 });
          const c = this.query(x, y, s.size), list = [];
          for (let k = 0; k < c; k++) list.push(this.foes[near[k]]);
          for (const e of list) if (e.leafT <= this.time) { e.leafT = this.time + 0.36; this.hit(e, s.dmg, w.id, { kb: 70, x: p.x, y: p.y }); this.emit('leaf', x, y); }
          if (evo) for (const q of this.eshots) if (hypot(q.x - x, q.y - y) < s.size + q.r) { q.life = 0; this.emit('puff', q.x, q.y); }
        }
      }
    }
    w_crown(w, s, dt) { this.w_holly(w, s, dt); }
    crowded(max) { // the thickest of a few random picks
      let best = null, bn = -1;
      const c = this.foes; if (!c.length) return null;
      for (let i = 0; i < 6; i++) { const e = c[Math.floor(this.rand() * c.length)]; if (!e || e.dead || e.under || hypot(e.x - this.p.x, e.y - this.p.y) > max) continue; const n = this.query(e.x, e.y, 60); if (n > bn) { bn = n; best = e; } }
      return best;
    }
    w_globe(w, s, dt) {
      this.volley(w, s, dt, 0.16, () => {
        const e = this.crowded(430); if (!e) return false;
        this.falls.push({ k: 'globe', x0: this.p.x, y0: this.p.y - 20, x: e.x + e.vx * 0.5, y: e.y + e.vy * 0.5, t: 0, max: 0.62, dmg: s.dmg, r: s.r, slow: s.slow, src: w.id, dur: s.dur });
        this.emit('lob', this.p.x, this.p.y);
      });
    }
    w_shaken(w, s, dt) { this.w_globe(w, s, dt); }
    w_ginger(w, s, dt) {
      this.volley(w, s, dt, 0.18, () => {
        if (this.guards.length > 40) return false;
        const a = this.rand() * TAU;
        this.guards.push({ x: this.p.x + Math.cos(a) * 26, y: this.p.y + Math.sin(a) * 20, dmg: s.dmg, r: s.r, spd: s.spd, life: 9, gen: 0, src: w.id, ph: this.rand(), face: 1, sc: 1 });
        this.emit('guard', this.p.x, this.p.y);
      });
    }
    w_batch(w, s, dt) { this.w_ginger(w, s, dt); }
    w_cane(w, s, dt) {
      this.volley(w, s, dt, 0.14, (i) => {
        const e = this.nearest(this.p.x, this.p.y, 480); if (!e) return false;
        const a = this.aimAt(e) + (i ? ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.55) : 0);
        this.shot({ k: 'cane', vx: Math.cos(a) * s.spd, vy: Math.sin(a) * s.spd, a, dmg: s.dmg, pierce: 1e9, src: w.id, r: s.size, life: 4, back: 0, spd: s.spd });
        this.emit('throw', this.p.x, this.p.y);
      });
    }
    w_cyclone(w, s, dt) {
      this.volley(w, s, dt, 0, (i) => { w.a += i ? TAU / s.n : 0.55; this.shot({ k: 'spiral', a0: w.a, vx: 0, vy: 0, a: 0, dmg: s.dmg, pierce: 1e9, src: w.id, r: s.size, life: 2.3, rad: 34 }); });
    }
    w_star(w, s, dt) {
      this.volley(w, s, dt, 0.13, () => {
        const c = this.foes.filter((e) => !e.dead && !e.under && this.onScreen(e)); if (!c.length) return false;
        const e = this.rand.pick(c);
        this.falls.push({ k: 'star', x: e.x + e.vx * 0.35, y: e.y + e.vy * 0.35, t: 0, max: 0.42, dmg: s.dmg, r: s.r, src: w.id, chain: w.id === 'north' ? 2 : 0 });
      });
    }
    w_north(w, s, dt) { this.w_star(w, s, dt); }
    w_ember(w, s, dt) {
      const p = this.p; w.d = (w.d || 0) + p.moving * dt; w.t2 = (w.t2 || 0) + dt;
      const gap = s.r * 0.9;
      if (w.d > gap || w.t2 > 0.7) {
        w.d = 0; w.t2 = 0;
        for (let i = 0; i <= Math.min(2, this.st.amount); i++) this.zones.push({ k: w.id, x: p.x + (i ? this.rand.range(-30, 30) : 0), y: p.y + 2 + (i ? this.rand.range(-24, 24) : 0), r: s.r, t: 0, life: s.dur, dmg: s.dmg, tick: 0, src: w.id, blast: w.id === 'wildfire' });
      }
    }
    w_wildfire(w, s, dt) { this.w_ember(w, s, dt); }
    w_icicle(w, s, dt) {
      this.volley(w, s, dt, 0.09, (i) => {
        const p = this.p;
        if (i % 2 === 0) { const e = this.crowded(460) || this.nearest(p.x, p.y, 520); if (!e) return false; w.a = this.aimAt(e); }
        const a = w.a + (i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.16 : 0);
        this.shot({ k: 'icicle', vx: Math.cos(a) * s.spd, vy: Math.sin(a) * s.spd, a, dmg: s.dmg, pierce: 1e9, slow: s.slow, src: w.id, r: s.size, life: 0.95 });
        this.emit('ice', p.x, p.y);
      });
    }
    w_glacier(w, s, dt) {
      this.volley(w, s, dt, 0, (i) => {
        const p = this.p;
        if (i === 0) { const e = this.crowded(340) || this.nearest(p.x, p.y, 520); if (!e) return false; w.a = Math.atan2(e.y - p.y, e.x - p.x); }
        const base = w.a + [0, Math.PI, Math.PI / 2, -Math.PI / 2][i % 4];
        for (let k = 1; k <= 7; k++) this.falls.push({ k: 'spire', x: p.x + Math.cos(base) * k * 46, y: p.y + Math.sin(base) * k * 46, t: -k * 0.045, max: 0.06, dmg: s.dmg, r: s.size, slow: s.slow, stun: s.stun, src: w.id });
        this.emit('ice', p.x, p.y);
      });
    }

    // ------------------------------------------------------------ things in flight
    stepShots(dt) {
      const p = this.p;
      let j = 0;
      for (const s of this.shots) {
        s.life -= dt; s.t += dt;
        if (s.k === 'cane') {
          if (!s.back) { const f = Math.exp(-dt * 2.4); s.vx *= f; s.vy *= f; if (hypot(s.vx, s.vy) < 95) { s.back = 1; s.hits.length = 0; } }
          else { const dx = p.x - s.x, dy = p.y - 20 - s.y, d = hypot(dx, dy) || 1, v = Math.min(620, 120 + s.t * 330); s.vx = (dx / d) * v; s.vy = (dy / d) * v; if (d < 22) s.life = 0; }
        } else if (s.k === 'spiral') { s.rad += dt * 135; const a = s.a0 + s.t * 4.2 * (90 / (60 + s.rad * 0.35)); s.x = p.x + Math.cos(a) * s.rad; s.y = p.y - 10 + Math.sin(a) * s.rad * 0.92; if (s.t > (s.rs || 0.8)) { s.rs = s.t + 0.8; s.hits.length = 0; } }
        s.x += s.vx * dt; s.y += s.vy * dt;
        const n = this.query(s.x, s.y + (s.k === 'cane' || s.k === 'spiral' ? 6 : 12), s.r), list = [];
        for (let i = 0; i < n; i++) list.push(this.foes[near[i]]);
        for (const e of list) {
          if (e.dead || s.hits.includes(e.id)) continue;
          s.hits.push(e.id);
          this.hit(e, s.dmg, s.src, { kb: 60, x: s.x - s.vx * 0.05, y: s.y - s.vy * 0.05, burn: s.burn, slow: s.slow });
          if (s.boom) { this.emit('boom', s.x, s.y, s.boom, 'candle', s.hue); this.blast(s.x, s.y + 10, s.boom, s.dmg * 0.55, s.src, { kb: 90 }); }
          if (s.pierce-- <= 0) { s.life = 0; break; }
        }
        if (s.life > 0) this.shots[j++] = s;
      }
      this.shots.length = j;
      j = 0;
      for (const f of this.falls) {
        f.t += dt;
        if (f.t < f.max) { this.falls[j++] = f; continue; }
        const o = { kb: 110, slow: f.slow, stun: f.stun };
        this.emit('boom', f.x, f.y, f.r, f.k);
        this.blast(f.x, f.y, f.r, f.dmg, f.src, o);
        if (f.k === 'globe' && f.src === 'shaken') this.zones.push({ k: 'blizzard', x: f.x, y: f.y, r: f.r * 1.2, t: 0, life: f.dur, dmg: f.dmg * 0.2, tick: 0, src: f.src });
        if (f.chain > 0) { for (let i = 0; i < 2; i++) { const a = this.rand() * TAU; this.falls[j++] = { k: 'star', x: f.x + Math.cos(a) * 84, y: f.y + Math.sin(a) * 84, t: 0.1 - i * 0.1, max: 0.36, dmg: f.dmg * 0.5, r: f.r * 0.8, src: f.src, chain: 0 }; } this.zones.push({ k: 'fire', x: f.x, y: f.y, r: 34, t: 0, life: 1.8, dmg: f.dmg * 0.14, tick: 0, src: f.src }); }
      }
      this.falls.length = j;
      j = 0;
      for (const s of this.eshots) {
        s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
        if (hypot(s.x - p.x, s.y - (p.y - 16)) < s.r + 10 && this.hurt(s.dmg)) s.life = 0;
        if (s.life > 0) this.eshots[j++] = s;
      }
      this.eshots.length = j;
      j = 0;
      for (const w of this.warns) { w.t += dt; if (w.t < w.max) { this.warns[j++] = w; continue; } if (w.fn === 'strike') { this.emit('strike', w.x, w.y, w.r); if (hypot(p.x - w.x, p.y - w.y) < w.r + 6 && this.boss) this.hurt(this.boss.dmg * 0.8); } }
      this.warns.length = j;
      j = 0;
      for (const r of this.rings) { const was = r.r; r.r += r.spd * dt; const d = hypot(p.x - r.x, p.y - r.y); if (r.r > 0 && d > was - r.w * 0.5 && d < r.r + r.w * 0.5) this.hurt(r.dmg); if (r.r < r.max) this.rings[j++] = r; }
      this.rings.length = j;
    }
    stepGuards(dt) {
      let j = 0; const born = [];
      for (const g of this.guards) {
        g.life -= dt;
        if (!g.tg || g.tg.dead || (g.rt = (g.rt || 0) - dt) < 0) { g.tg = this.nearest(g.x, g.y, 460); g.rt = 0.5; }
        let tx = this.p.x - g.x, ty = this.p.y - g.y, m = hypot(tx, ty) || 1, k = m > 70 ? 0.8 : 0;
        if (g.tg) { tx = g.tg.x - g.x; ty = g.tg.y - g.y; m = hypot(tx, ty) || 1; k = 1; }
        g.x += (tx / m) * g.spd * k * dt; g.y += (ty / m) * g.spd * k * dt; g.ph += dt * k * 3.2; if (Math.abs(tx) > 3) g.face = tx > 0 ? 1 : -1;
        if ((g.tg && m < g.tg.r + 14) || g.life <= 0) {
          this.emit('boom', g.x, g.y, g.r, 'ginger'); this.blast(g.x, g.y, g.r, g.dmg, g.src, { kb: 170 });
          if (g.src === 'batch' && g.gen === 0) for (let i = 0; i < 2; i++) born.push({ x: g.x + (i ? 16 : -16), y: g.y, dmg: g.dmg * 0.45, r: g.r * 0.7, spd: g.spd * 1.15, life: 5, gen: 1, src: g.src, ph: 0, face: 1, sc: 0.68, rt: 0.5 });
          continue;
        }
        this.guards[j++] = g;
      }
      this.guards.length = j;
      for (const b of born) this.guards.push(b);
    }
    stepZones(dt) {
      let j = 0;
      for (const z of this.zones) {
        z.t += dt; z.tick -= dt;
        if (z.k === 'blizzard') { const n = this.query(z.x, z.y, z.r * 1.25); for (let i = 0; i < n; i++) { const e = this.foes[near[i]]; if (e.boss || e.ghost) continue; const dx = z.x - e.x, dy = z.y - e.y, d = hypot(dx, dy) || 1; e.x += (dx / d) * 74 * dt + (-dy / d) * 60 * dt; e.y += (dy / d) * 74 * dt + (dx / d) * 60 * dt; e.slow = Math.max(e.slow, 0.5); } }
        if (z.tick <= 0) {
          z.tick = 0.4;
          const n = this.query(z.x, z.y, z.r), list = [];
          for (let i = 0; i < n; i++) list.push(this.foes[near[i]]);
          const hot = z.k !== 'blizzard';
          for (const e of list) { if (hot) { if (e.hotT > this.time) continue; e.hotT = this.time + 0.32; if (e.straw) this.burn(e, z.dmg, z.src); } this.hit(e, z.dmg, z.src); }
        }
        if (z.t < z.life) { this.zones[j++] = z; continue; }
        if (z.blast) { this.emit('boom', z.x, z.y, z.r * 1.25, 'fire'); this.blast(z.x, z.y, z.r * 1.25, z.dmg * 1.6, z.src, { kb: 80 }); }
      }
      this.zones.length = j;
    }
    stepDrops(dt) {
      const p = this.p, reach = 62 * this.st.magnet, dawn = this.won && !this.endless;
      let j = 0;
      for (const d of this.drops) {
        d.t += dt;
        if (d.vz || d.z > 0) { d.vz -= 520 * dt; d.z += d.vz * dt; d.x += d.vx * dt; d.y += d.vy * dt; if (d.z <= 0) { d.z = 0; d.vz = 0; } }
        const dx = p.x - d.x, dy = p.y - 8 - d.y, m = hypot(dx, dy) || 1;
        const solid = d.k === 'gift';
        if (!d.pull && d.t > 0.3 && !solid && (m < reach * (d.k === 'spark' || d.k === 'coin' ? 1 : 0.75) || dawn)) d.pull = 0.01;
        if (d.pull) { d.pull += dt; const v = Math.min(m / dt, 120 + d.pull * 1500); d.x += (dx / m) * v * dt; d.y += (dy / m) * v * dt; }
        if (m < (solid ? 30 : 15)) { this.grab(d); continue; }
        if (d.t < 90 || d.k !== 'spark') this.drops[j++] = d; else if (m < 900) this.drops[j++] = d;
      }
      this.drops.length = j;
    }
    grab(d) {
      this.emit('grab', d.x, d.y, d.k, d.tier);
      switch (d.k) {
        case 'spark': this.gainXp(d.v); break;
        case 'coin': this.coins++; break;
        case 'cocoa': this.heal(30); break;
        case 'gift': this.gifts.push(1); break;
        case 'horseshoe': for (const q of this.drops) if (q.k === 'spark' || q.k === 'coin') q.pull = q.pull || 0.01; break;
        case 'watch': this.freeze = 5; this.emit('freeze', d.x, d.y); break;
        case 'bell': this.emit('clear', this.p.x, this.p.y); for (const e of this.foes.slice()) if (!e.dead && this.onScreen(e)) this.hit(e, e.boss || e.elite ? 220 : 9999, 'bell', { kb: 200, x: this.p.x, y: this.p.y }); break;
      }
    }

    // Carry on after dawn: the sun gives up and the night never ends.
    goOn() { this.endless = true; this.dawn = 0; this.nextEv = this.time + 8; }

    result() {
      return { hero: this.hero, frost: this.frost, won: this.won, time: this.time, level: this.level, kills: this.kills, coins: this.coins, braziers: this.lit, straw: this.straw, evolved: this.evolved, bosses: this.bosses.slice(), killBy: this.killBy, tally: this.tally, weapons: this.weapons.map((w) => ({ id: w.id, lvl: w.lvl })), passives: this.passives.map((q) => ({ ...q })) };
    }
  }
  EE.Sim = Sim;

  // How much the autoplayer wants an upgrade.
  EE.autoScore = (s, o) => {
    if (o.kind === 'evo') return 9;
    if (o.kind === 'weapon') return o.lvl > 1 ? 3 + o.lvl * 0.2 : s.weapons.length < 4 ? 4 : 1.5;
    if (o.kind === 'passive') return s.weapons.some((w) => D.weapons[w.id].pair === o.id) && o.lvl === 1 ? 3.6 : o.id === 'wicks' ? 3.5 : 2;
    return 0;
  };

  // A simple autoplayer. Used by the balance tests and by the attract mode.
  EE.autopilot = (sim, mem) => {
    const p = sim.p; let fx = 0, fy = 0;
    for (const e of sim.foes) { const dx = p.x - e.x, dy = p.y - e.y, d = hypot(dx, dy) || 1, R = e.boss ? 260 : 130 + e.r; if (d < R) { const k = Math.pow((R - d) / R, 1.5) * (e.boss ? 5 : 1.6 + e.dmg * 0.05); fx += (dx / d) * k; fy += (dy / d) * k; } }
    for (const s of sim.eshots) { const dx = p.x - s.x, dy = p.y - s.y, d = hypot(dx, dy) || 1; if (d < 120) { fx += (-s.vy / 200) * Math.sign(dx * -s.vy + dy * s.vx || 1) * 1.2 + (dx / d) * 0.5; fy += (s.vx / 200) * Math.sign(dx * -s.vy + dy * s.vx || 1) * 1.2 + (dy / d) * 0.5; } }
    for (const w of sim.warns) { if (w.k === 'circle') { const dx = p.x - w.x, dy = p.y - w.y, d = hypot(dx, dy) || 1; if (d < w.r + 30) { fx += (dx / d) * 6; fy += (dy / d) * 6; } } else { const c = Math.cos(w.a), s = Math.sin(w.a), o = -(p.x - w.x) * s + (p.y - w.y) * c; if (Math.abs(o) < w.w) { const k = o >= 0 ? 6 : -6; fx += -s * k; fy += c * k; } } }
    let best = null, bv = 0;
    for (const d of sim.drops) { const m = hypot(d.x - p.x, d.y - p.y); if (m > 420) continue; const v = (d.k === 'gift' ? 400 : d.k === 'cocoa' ? (p.hp < sim.st.maxhp * 0.6 ? 500 : 20) : d.k === 'spark' ? 24 + d.v * 6 : 60) / (m + 60); if (v > bv) { bv = v; best = d; } }
    if (best) { const m = hypot(best.x - p.x, best.y - p.y) || 1; fx += ((best.x - p.x) / m) * 0.75; fy += ((best.y - p.y) / m) * 0.75; }
    else if (sim.near) { const m = hypot(sim.near.x - p.x, sim.near.y - p.y) || 1; if (m > 50) { fx += ((sim.near.x - p.x) / m) * 0.6; fy += ((sim.near.y - p.y) / m) * 0.6; } }
    mem.x = EE.lerp(mem.x || 0, fx, 0.25); mem.y = EE.lerp(mem.y || 0, fy, 0.25);
    const m = hypot(mem.x, mem.y); const o = { x: 0, y: 0, dash: m > 2.6 };
    if (m > 0.12) { o.x = mem.x / Math.max(m, 0.6); o.y = mem.y / Math.max(m, 0.6); }
    return o;
  };
})(globalThis.EE = globalThis.EE || {});
