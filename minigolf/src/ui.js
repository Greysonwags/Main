/* Everything drawn with HTML: menus, the scorecard, the locker and the display
 * during play. Buttons carry data-act; click() below maps them to actions. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const doc = root.document;
  const $ = (id) => doc.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plus = (n) => (n > 0 ? '+' + n : n === 0 ? 'Even' : '\u2212' + -n);
  const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const PATHS = {
    pause: '<path d="M8 5v14M16 5v14"/>', map: '<path d="M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20"/>', back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
    undo: '<path d="M8 5 3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-4"/>', add: '<path d="M12 5v14M5 12h14"/>', flag: '<path d="M7 21V3l11 4.5L7 12"/>', star: '<path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/>',
    skull: '<path d="M5 12a7 7 0 1 1 14 0c0 2.4-1 3.6-2.5 4.5V20h-9v-3.500C6 15.600 5 14.400 5 12zM9.500 11.500v.5M14.500 11.500v.5M10.500 20v-2M13.500 20v-2"/>', sun: '<circle cx="12" cy="12" r="4.200"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400"/>', play: '<path d="M7 4.500v15l12-7.500z"/>',
    medal: '<circle cx="12" cy="15" r="5.500"/><path d="M8.500 10 5 3h5l2 5 2-5h5l-3.500 7"/>', cup: '<ellipse cx="12" cy="16" rx="8.500" ry="4"/><path d="M12 16V3l6 2.700L12 8.500"/>', magnet: '<path d="M5 4v8a7 7 0 0 0 14 0V4h-4.500v8a2.500 2.500 0 0 1-5 0V4zM5 8h4.500M14.500 8H19"/>', sight: '<circle cx="4.500" cy="19" r="2"/><path d="M8 15.500l1-1M12 11.500l1-1M16 7.500l4-4M15.500 3.500H20V8"/>',
    strokes: '<circle cx="8" cy="8" r="4.500"/><circle cx="16.500" cy="15.500" r="4.500"/><path d="M17 4v5M14.500 6.500h5"/>', rewind: '<path d="M8 5 3.500 9.500 8 14M4 9.500h10a5.500 5.500 0 0 1 0 11h-4"/>', dry: '<path d="M8 3h7v10l5 3.500c1.500 1.500.5 4.500-2 4.500h-5L8 16z M8 7h7"/>', soft: '<path d="M4 8c0-2 1.500-3 3-2.500 3 1 7 1 10 0 1.500-.5 3 .5 3 2.500-1 3-1 5 0 8 0 2-1.500 3-3 2.500-3-1-7-1-10 0-1.500.5-3-.5-3-2.500 1-3 1-5 0-8z"/>',
    ghost: '<path d="M5 20V10a7 7 0 0 1 14 0v10l-2.500-2-2.200 2-2.300-2-2.300 2-2.200-2zM9.500 10v1M14.500 10v1"/>', purse: '<path d="M8 8h8l3 8c.8 3-1 5-3.500 5h-7C6 21 4.200 19 5 16zM8 8 6.500 3.500 10 5l2-2 2 2 3.500-1.500L16 8M12 11.500v5"/>',
  };
  const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;
  const stars = (n, big) => `<span class="${big ? 'big ' : ''}stars" role="img" aria-label="${many(n, 'star')} of 3">${[0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${i < n ? 'on' : ''}" style="--n:${i}">${PATHS.star}</svg>`).join('')}</span>`;
  const purse = (n) => `<span class="purse"><i class="coin"></i>${n}</span>`;
  const dot = (c) => `<i class="dot" style="--c:${c}"></i>`;

  const LOGO = `<svg class="logo" viewBox="0 0 440 232" role="img" aria-label="Loopy Links">
    <path d="M104 120v112M322 120v112" stroke="#17263b" stroke-width="15"/>
    <rect x="8" y="10" width="372" height="124" rx="26" fill="#17263b"/><rect x="13" y="8" width="362" height="116" rx="23" fill="#e4392f"/>
    <path class="bulb a" stroke="#fff6c9" d="M36 20H352a11 11 0 0 1 11 11V101a11 11 0 0 1-11 11H36a11 11 0 0 1-11-11V31a11 11 0 0 1 11-11z"/><path class="bulb b" stroke="#c98a1c" d="M36 20H352a11 11 0 0 1 11 11V101a11 11 0 0 1-11 11H36a11 11 0 0 1-11-11V31a11 11 0 0 1 11-11z"/>
    <g font-size="74" fill="#fff8ea"><text x="45" y="93">L</text><text x="238" y="93">PY</text></g>
    <circle cx="123" cy="66" r="29" fill="#fff"/><g fill="#d5dbe6"><circle cx="112" cy="54" r="4"/><circle cx="125" cy="50" r="4"/><circle cx="138" cy="57" r="4"/><circle cx="106" cy="67" r="4"/><circle cx="119" cy="65" r="4"/><circle cx="132" cy="70" r="4"/><circle cx="113" cy="80" r="4"/><circle cx="127" cy="84" r="4"/></g>
    <circle cx="199" cy="66" r="29" fill="#2f9a55"/><ellipse cx="199" cy="76" rx="16" ry="8" fill="#0f2c1b"/><path d="M199 76V22" stroke="#fff8ea" stroke-width="5" stroke-linecap="round"/><path d="M201 22l25 10-25 11z" fill="#ffd23f"/>
    <path d="M66 126H352l70 40-70 40H66z" fill="#17263b"/><path d="M71 124H350l64 38-64 38H71z" fill="#ffd23f"/><text x="96" y="186" font-size="66" fill="#17263b">LINKS</text></svg>`;

  const HOW = [
    ['Putt', 'Press on the ball, pull back and let go. The further you pull, the harder it goes.', '<circle cx="34" cy="34" r="9" fill="#fff"/><path d="M34 34L12 58" stroke="#ffd23f" stroke-width="5"/><path d="M42 26l6-6M53 15l5-5" stroke="#fff" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round"/>'],
    ['Look around', 'Drag anywhere else to turn the view. Pinch or scroll to zoom. The map button shows the hole from above.', '<circle cx="46" cy="34" r="8" fill="#fff"/><path d="M20 34a26 15 0 0 1 52 0M72 34l-7-6M72 34l5-8" fill="none" stroke="#ffd23f" stroke-width="5" stroke-linecap="round"/>'],
    ['Time it', 'Windmills, rafts and gates move on a steady beat. Watch a full turn before you go.', '<path d="M46 12v44M24 34h44" stroke="#fff" stroke-width="9" stroke-linecap="round"/><circle cx="46" cy="34" r="8" fill="#e4392f"/>'],
    ['Stay dry', 'Water, lava and open space cost one penalty stroke, and the ball goes back to where you hit it from.', '<ellipse cx="46" cy="44" rx="34" ry="13" fill="#3fa0e8"/><circle cx="46" cy="32" r="9" fill="#fff"/>'],
    ['Earn coins', 'Pick them up on the course and win them with stars. Spend them on balls and trails in the locker.', '<circle cx="46" cy="34" r="17" fill="#ffd23f" stroke="#17263b" stroke-width="4"/>'],
  ];

  /** Small plan of a hole, drawn from the same shapes the physics uses. */
  const plans = new Map();
  function plan(h) {
    if (plans.has(h.id)) return plans.get(h.id);
    const G = MG.Geom, turf = ['#7fd06a', '#efc56e', '#7a5cff'][h.world], ring = (r) => 'M' + r.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z';
    const path = (m) => m.map((p) => p.map(ring).join('')).join('');
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, body = '';
    for (const f of h.floors) {
      const m = G.subtract(G.union(f.add), f.cut), b = G.bounds(m), far = f.move && f.move.to ? f.move.to : null;
      x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); z0 = Math.min(z0, b.z0); z1 = Math.max(z1, b.z1);
      body += `<path d="${path(m)}" fill="${turf}" fill-rule="evenodd" ${far ? 'opacity=".75"' : ''}/>`;
    }
    const fill = { sand: '#f3dc9c', water: '#3fa0e8', lava: '#ff6a2a', rough: '#3f8f4a' };
    for (const z of h.zones) if (fill[z.k] && z.s) body += `<path d="${path(G.union([].concat(z.s)))}" fill="${fill[z.k]}"/>`;
    for (const p of h.portals) for (const q of [p.a, p.b]) if (q) body += `<circle cx="${q.x !== undefined ? q.x : q[0]}" cy="${q.z !== undefined ? q.z : q[1]}" r=".8" fill="none" stroke="#fff" stroke-width=".4"/>`;
    const span = Math.max(x1 - x0, z1 - z0), r = span * 0.045;
    body += `<circle cx="${h.tee[0]}" cy="${h.tee[1]}" r="${r}" fill="#fff"/><circle cx="${h.cup[0]}" cy="${h.cup[1]}" r="${r}" fill="#17263b"/><path d="M${h.cup[0]} ${h.cup[1]}v${-r * 4}l${r * 2.4} ${r * 1.1}l${-r * 2.4} ${r * 1.1}" fill="#e4392f" stroke="#17263b" stroke-width="${r * 0.35}"/>`;

    const pad = span * 0.05, svg = `<svg class="plan" viewBox="${x0 - pad} ${z0 - pad} ${x1 - x0 + pad * 2} ${z1 - z0 + pad * 2}" aria-hidden="true">${body}</svg>`;
    plans.set(h.id, svg);
    return svg;
  }

  class UI {
    constructor(game, save, sound) {
      Object.assign(this, { game, save, sound }); game.ui = this;
      this.seats = [{ name: save.data.name, bot: '', color: save.data.tint }];
      this.back = null; this.act = {};
      $('map').innerHTML = icon('map'); $('pause').innerHTML = icon('pause');
      doc.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) { sound.start(); this.click(b.dataset.act, b.dataset.v, b); } });
      doc.addEventListener('input', (e) => this.changed(e.target)); doc.addEventListener('change', (e) => this.changed(e.target));
      doc.addEventListener('keydown', (e) => {
        if ($('sheet').hidden) return;
        if (e.key === 'Escape') { e.stopPropagation(); const x = $('sheet').querySelector('[data-act=close]'); if (x) x.click(); }
      });
      $('view').addEventListener('pointerdown', () => { if (doc.activeElement && doc.activeElement !== $('view')) doc.activeElement.blur(); });
    }

    // --- clicks --------------------------------------------------------------
    click(act, v, el) {
      const g = this.game, d = this.save.data;
      if (!['pause', 'map'].includes(act)) this.sound.click();
      switch (act) {
        case 'tour': this.courses(); break;
        case 'gauntlet': this.gauntlet(); break;
        case 'gauntlet-go': g.start({ mode: 'gauntlet', key: 'gauntlet', title: 'The Gauntlet', holes: [], seed: Math.floor(Math.random() * 1e9), players: [this.me()] }); break;
        case 'daily': { const k = this.today(); g.start({ mode: 'daily', key: k, title: `Daily three, ${this.dayName()}`, holes: [], count: 3, seed: MG.hash('daily ' + k), players: [this.me()] }); break; }
        case 'resume': g.resume(); break;
        case 'course': {
          const ids = v === 'all' ? MG.HOLES : MG.HOLES.filter((h) => 'w' + h.world === v);
          g.start({ mode: 'tour', key: v, title: v === 'all' ? 'The full eighteen' : MG.WORLDS[+v[1]].name, holes: ids.slice(), players: this.team() }); break;
        }
        case 'hole': g.start({ mode: 'practice', key: 'practice', holes: [MG.HOLES[+v]], players: this.team() }); break;
        case 'locker': this.locker(); break;
        case 'records': this.records(); break;
        case 'settings': this.settings(); break;
        case 'help': this.help(); break;
        case 'close': { const b = this.back; this.back = null; this.shut(); if (b) b(); break; }
        case 'pause': this.togglePause(); break;
        case 'map': g.toggleMap(); break;
        case 'rewind': g.useRewind(); break;
        case 'quit': g.paused = false; this.shut(); this.menu(); break;
        case 'restart': g.paused = false; g.restartHole(); break;
        case 'next': this.shut(); g.advance(); break;
        case 'again': this.shut(); g.restartHole(); break;
        case 'hop': { this.shut(); g.round.holes = [MG.HOLES[+v]]; g.restartHole(); break; }
        case 'replay': { const info = this.info; this.shut(); g.playReplay(() => this.card(info, true)); break; }
        case 'perk': g.takePerk(v); this.shut(); g.advance(); break;
        case 'copy': this.copy(el); break;
        case 'seat-add': this.seats.push({ name: 'Player ' + (this.seats.length + 1), bot: '', color: this.freeColor() }); this.drawSeats(); $('seat-' + (this.seats.length - 1)).select(); break;
        case 'seat-cut': this.seats.splice(+v, 1); this.drawSeats(); break;
        case 'seat-color': { const s = this.seats[+v], T = MG.Balls.TINTS; do s.color = T[(T.indexOf(s.color) + 1) % T.length]; while (this.seats.some((o) => o !== s && o.color === s.color)); if (+v === 0) { d.tint = s.color; this.save.write(); } this.drawSeats(); break; }
        case 'skin': case 'trail': this.pick(act, v); break;
        case 'tint': d.tint = v; this.seats[0].color = v; this.save.write(); this.locker(); break;
        case 'full': { const r = doc.documentElement; Promise.resolve(doc.fullscreenElement ? doc.exitFullscreen() : r.requestFullscreen ? r.requestFullscreen() : Promise.reject()).catch(() => this.toast('Full screen is not available here')); break; }
        case 'reset': if (el.dataset.sure) { this.save.reset(); this.sound.volumes(); this.toast('Progress cleared'); this.settings(); } else { el.dataset.sure = 1; el.textContent = 'Really clear it all?'; } break;
      }
    }
    changed(el) {
      const s = this.save.data.settings, seat = /^seat-(\d)$/.exec(el.id), bot = /^kind-(\d)$/.exec(el.id);
      if (seat) { this.seats[+seat[1]].name = el.value.slice(0, 14); if (+seat[1] === 0) { this.save.data.name = el.value.slice(0, 14) || 'You'; this.save.write(); } return; }
      if (bot) { const p = this.seats[+bot[1]], names = ['Dot', 'Chip', 'Bogart', 'Divot']; if (el.value && !p.bot && /^Player \d$/.test(p.name)) p.name = names[+bot[1]]; p.bot = el.value; const n = $('seat-' + bot[1]); if (n) n.value = p.name; return; }
      const key = { 's-sound': 'sound', 's-music': 'music', 's-sens': 'sens', 's-shake': 'shake', 's-quality': 'quality' }[el.id];
      if (!key) return;
      s[key] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
      if (key === 'quality') this.game.resize();
      this.sound.volumes(); this.save.write();
    }

    // --- helpers ---------------------------------------------------------------
    me() { const d = this.save.data; return { name: d.name || 'You', color: d.tint, skin: d.skin, trail: d.trail, bot: '' }; }
    team() {
      return this.seats.map((s, i) => Object.assign(i === 0 ? this.me() : { skin: 'classic', trail: s.bot ? 'mint' : 'chalk' }, { name: s.name.trim() || (i ? 'Player ' + (i + 1) : 'You'), color: s.color, bot: s.bot }));
    }
    freeColor() { return MG.Balls.TINTS.find((c) => !this.seats.some((s) => s.color === c)) || '#ffffff'; }
    today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    dayName() { return new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric' }); }

    sheet(html, o) {
      o = o || {};
      const s = $('sheet'); s.className = o.clear ? 'clear' : ''; s.hidden = false;
      const old = s.querySelector('.body'), keep = o.keep && old ? old.scrollTop : 0, focus = o.keep && doc.activeElement ? doc.activeElement.dataset : null;
      s.innerHTML = `<section class="paper" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(o.title || 'Panel')}" style="--w:${o.w || 560}px${o.keep ? ';animation:none' : ''}">${o.title ? `<header><h2>${esc(o.title)}</h2>${o.extra || ''}${o.close === false ? '' : `<button class="x" data-act="close" aria-label="Close">${icon('close')}</button>`}</header>` : ''}<div class="body">${html}</div>${o.foot ? `<footer>${o.foot}</footer>` : ''}</section>`;
      $('hud').inert = $('menu').inert = true;
      if (keep) s.querySelector('.body').scrollTop = keep;
      const again = focus && focus.act && [...s.querySelectorAll('[data-act]')].find((b) => b.dataset.act === focus.act && b.dataset.v === focus.v);
      (again || s.querySelector('[data-first]') || s.querySelector('.paper')).focus({ preventScroll: true });
    }
    shut() { $('sheet').hidden = true; $('sheet').innerHTML = ''; $('hud').inert = $('menu').inert = false; }
    closeAll() { this.shut(); this.back = null; $('menu').hidden = true; this.game.paused = false; this.clearPlay(); }
    clearPlay() { this.replay(false); $('hud').hidden = true; $('title').className = ''; $('banner').innerHTML = ''; $('hint').textContent = ''; this.power(null); clearTimeout(this.tipTimer); }
    busy() { return !$('sheet').hidden || !$('menu').hidden; }

    // --- menu ----------------------------------------------------------------------
    menu() {
      const d = this.save.data, k = this.today(), r = d.resume, best = d.daily[k], star = MG.countStars(d);
      this.clearPlay(); this.wait(null);
      const label = r ? (r.mode === 'gauntlet' ? `The Gauntlet, hole ${r.idx + 1}` : `${r.mode === 'daily' ? 'Daily three' : r.title}, hole ${r.idx + 1} of ${r.count || (r.ids || []).length}`) : '';
      const row = (act, cls, pic, bg, name, text, side) => `<button class="mode ${cls}" data-act="${act}"><i class="pic ${bg}">${icon(pic)}</i><span><b>${name}</b><small>${text}</small></span><em>${side || ''}</em></button>`;
      $('menu').innerHTML = `<div class="col">${LOGO}<h1 hidden>Loopy Links</h1><div class="modes">
        ${r ? row('resume', 'back', 'play', '', 'Carry on', esc(label)) : ''}
        ${row('tour', 'main', 'flag', '', 'Play the tour', 'Three courses, eighteen holes, up to four players', star ? `${star} of 54<br>stars` : '')}
        ${row('gauntlet', '', 'skull', 'night', 'The Gauntlet', 'New holes forever, until the strokes run out', d.stats.deep ? `Best<br>${many(d.stats.deep, 'hole')}` : '')}
        ${row('daily', '', 'sun', 'turf', 'Daily three', `Today\u2019s holes, ${this.dayName()}`, best ? `Best<br>${best}` : '')}
        </div><nav class="links" aria-label="More"><button class="btn" data-act="locker">Locker ${purse(d.purse)}</button><button class="btn" data-act="records">Records</button><button class="btn" data-act="help">How to play</button><button class="btn" data-act="settings">Settings</button></nav></div>`;
      $('menu').hidden = false;
      this.game.paused = false;
      if (!this.game.round || this.game.round.mode !== 'demo') this.game.demo();
    }

    courses() {
      const d = this.save.data;
      const tile = (h) => { const s = d.holes[h.id]; return `<button class="tile" data-act="hole" data-v="${h.id}" aria-label="Practise hole ${h.id + 1}, ${esc(h.name)}, par ${h.par}${s && s.best ? ', best ' + s.best : ''}">${plan(h)}<b>${esc(h.name)}</b>${stars(s && s.best ? MG.starsFor(s.best, h.par) : 0)}</button>`; };
      const world = (w, i) => { const par = MG.coursePar('w' + i), best = d.rounds['w' + i]; return `<section class="world ${w.id}"><div class="top"><div><h3>${esc(w.name)}</h3><p>${esc(w.blurb)}</p></div><button class="btn" data-act="course" data-v="w${i}">Play all six</button></div><div class="tiles">${MG.HOLES.filter((h) => h.world === i).map(tile).join('')}</div><p style="margin-top:12px">Par ${par}${best ? `, your best ${best} (${plus(best - par)})` : ''}</p></section>`; };
      const best = d.rounds.all, par = MG.coursePar('all');
      this.sheet(`<h3>Who is playing?</h3><div class="who" id="who"></div>${MG.WORLDS.map(world).join('')}<p class="note">Tap a single hole to practise it on its own.</p>`, { title: 'The tour', w: 900, foot: `<span class="note" style="flex:1">All eighteen, par ${par}${best ? `. Your best: ${best}` : ''}</span><button class="btn go" data-act="course" data-v="all">Play all 18</button>` });
      this.drawSeats();
    }
    drawSeats() {
      const opts = [['', 'Person'], ['easy', MG.BOTS.easy.label + ' bot'], ['mid', MG.BOTS.mid.label + ' bot'], ['hard', MG.BOTS.hard.label]];
      $('who').innerHTML = this.seats.map((s, i) => `<div class="seat"><button data-act="seat-color" data-v="${i}" aria-label="Change ball colour for ${esc(s.name)}"><i class="dot" style="--c:${s.color};display:block"></i></button><input id="seat-${i}" value="${esc(s.name)}" maxlength="14" aria-label="Name of player ${i + 1}" autocomplete="off">${i ? `<select id="kind-${i}" aria-label="Player ${i + 1} is a">${opts.map((o) => `<option value="${o[0]}" ${o[0] === s.bot ? 'selected' : ''}>${o[1]}</option>`).join('')}</select><button class="x" data-act="seat-cut" data-v="${i}" aria-label="Remove ${esc(s.name)}">${icon('close')}</button>` : ''}</div>`).join('') + (this.seats.length < 4 ? `<button class="add" data-act="seat-add">${icon('add')}Add a player or bot</button>` : '');
    }
    gauntlet() {
      this.sheet(`<div class="how">${[['Strokes are your lives', 'You start with eight, and every new hole adds its par. After six holes the top-up shrinks by one, and again every six after that. Run out and the run is over.'], ['Pick a perk', 'After every second hole, choose one of three upgrades. They stack.'], ['It gets worse', 'Each hole is new, longer and meaner than the one before. All of them can be finished: the computer checks each hole by playing it first.']].map((r) => `<p><b>${r[0]}.</b> ${r[1]}</p>`).join('')}</div>`, { title: 'The Gauntlet', w: 480, foot: `<button class="btn go" data-act="gauntlet-go" data-first>Start a run</button>` });
    }

    locker() {
      const d = this.save.data, B = MG.Balls;
      const item = (kind, it, art) => {
        const own = d[kind + 's'].includes(it.id), open = this.save.canBuy(it), on = d[kind] === it.id;
        return `<button class="item ${own || open ? '' : 'shut'}" data-act="${kind}" data-v="${it.id}" aria-pressed="${on}">${art}<b>${esc(it.name)}</b>${on ? '<small>In use</small>' : own ? '<small>Tap to use</small>' : open ? purse(it.cost) : `<small>${esc(it.unlock.text)}</small>`}</button>`;
      };
      this.sheet(`<h3>Balls</h3><div class="grid">${B.SKINS.map((s) => item('skin', s, `<img src="${B.swatch(s.id, d.tint)}" alt="">`)).join('')}</div>
        <h3>Clubhouse ball colour</h3><div class="tints">${B.TINTS.map((c, i) => `<button data-act="tint" data-v="${c}" aria-pressed="${d.tint === c}" aria-label="Colour ${i + 1}">${dot(c)}</button>`).join('')}</div>
        <h3>Trails</h3><div class="grid">${B.TRAILS.map((t) => item('trail', t, `<i class="ribbon" style="background:linear-gradient(90deg,${t.colors.length > 1 ? t.colors.join(',') : t.colors[0] + ',' + t.colors[0]})"></i>`)).join('')}</div>`, { title: 'Locker', w: 760, extra: purse(d.purse), keep: this.at === 'locker' && !$('sheet').hidden });
      this.at = 'locker';
    }
    pick(kind, id) {
      const d = this.save.data, it = MG.Balls[kind === 'skin' ? 'SKINS' : 'TRAILS'].find((s) => s.id === id), have = d[kind + 's'];
      if (!have.includes(id)) {
        if (!this.save.canBuy(it)) { this.sound.deny(); this.toast(it.unlock.text + ' to unlock this'); return; }
        if (d.purse < it.cost) { this.sound.deny(); this.toast(`You need ${many(it.cost - d.purse, 'more coin')}`); return; }
        d.purse -= it.cost; have.push(id); this.sound.star(2); this.toast(`${it.name} is yours`);
      }
      d[kind] = id; this.save.write(); this.locker();
    }

    records() {
      const d = this.save.data, s = d.stats, course = (k) => (d.rounds[k] ? `${d.rounds[k]}` : '\u2013');
      this.sheet(`<div class="facts"><div><b>${MG.countStars(d)}</b>of 54 stars</div><div><b>${s.holes}</b>holes played</div><div><b>${s.aces}</b>aces</div><div><b>${s.coins}</b>coins found</div><div><b>${s.splashes}</b>balls lost</div><div><b>${s.deep}</b>Gauntlet best</div></div>
        <h3>Best rounds</h3><div class="facts">${MG.WORLDS.map((w, i) => `<div><b>${course('w' + i)}</b>${esc(w.name)}, par ${MG.coursePar('w' + i)}</div>`).join('')}<div><b>${course('all')}</b>All eighteen, par ${MG.coursePar('all')}</div></div>
        <h3>Badges, ${d.done.length} of ${MG.ACHIEVEMENTS.length}</h3><div class="badges">${MG.ACHIEVEMENTS.map((a) => `<div class="badge ${d.done.includes(a.id) ? 'got' : ''}">${icon('medal')}<span><b>${esc(a.name)}</b>${esc(a.text)}</span></div>`).join('')}</div>`, { title: 'Records', w: 760 });
      this.at = 'records';
    }

    settings() {
      const s = this.save.data.settings, slide = (id, name, v, max, min) => `<label class="field" for="${id}">${name}<input id="${id}" type="range" min="${min || 0}" max="${max}" step="0.05" value="${v}"></label>`;
      this.sheet(`${slide('s-sound', 'Sound effects', s.sound, 1)}${slide('s-music', 'Music', s.music, 1)}${slide('s-sens', '<span>Turning speed<small>How fast the view follows a drag</small></span>', s.sens, 2, 0.4)}
        <label class="field" for="s-quality"><span>Picture quality<small>Lower it if the game stutters</small></span><select id="s-quality">${[['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']].map((q) => `<option value="${q[0]}" ${q[0] === s.quality ? 'selected' : ''}>${q[1]}</option>`).join('')}</select></label>
        <label class="field" for="s-shake"><span>Camera shake</span><input id="s-shake" type="checkbox" ${s.shake ? 'checked' : ''}></label>
        <div class="row" style="margin-top:18px"><button class="btn" data-act="full">Full screen</button><button class="btn quiet" data-act="reset">Clear all progress</button></div>`, { title: 'Settings', w: 520 });
      this.at = 'settings';
    }
    help() {
      this.sheet(`<div class="how">${HOW.map((h) => `<div><svg viewBox="0 0 92 68" aria-hidden="true">${h[2]}</svg><p><b>${h[0]}.</b> ${h[1]}</p></div>`).join('')}</div>
        <h3>Keyboard</h3><p class="note keys"><kbd>&larr;</kbd> <kbd>&rarr;</kbd> aim, with <kbd>Shift</kbd> for fine steps. <kbd>&uarr;</kbd> <kbd>&darr;</kbd> tilt the view. Hold <kbd>Space</kbd> to build power and let go to putt. <kbd>M</kbd> map, <kbd>Esc</kbd> cancel or pause.</p>
        <h3>Scoring</h3><p class="note">A hole ends six strokes over par. Finish it in par for two stars, or one under for three. If someone knocks your ball in, it counts.</p>`, { title: 'How to play', w: 600 });
      this.at = 'help';
    }

    togglePause() {
      const g = this.game, R = g.round;
      if (!R || R.mode === 'demo') return;
      if (g.paused) { g.paused = false; this.back = null; this.shut(); return; }
      if (!$('sheet').hidden || g.replay || ['card', 'done', 'wait', 'fade'].includes(g.phase)) return;
      g.cancelAim(); g.charge = null; g.paused = true; this.sound.click(); this.sound.roll(0, 'turf');
      this.pauseSheet();
    }
    pauseSheet() {
      const g = this.game, R = g.round, keep = R.mode !== 'practice';
      const sub = (fn) => () => { fn.call(this); this.back = () => this.pauseSheet(); };
      this.back = () => { g.paused = false; };
      this.sheet(`<div class="modes"><button class="btn go" data-act="close" data-first>Keep playing</button>${R.mode === 'practice' ? '<button class="btn" data-act="restart">Restart this hole</button>' : ''}<button class="btn" data-act="p-help">How to play</button><button class="btn" data-act="p-settings">Settings</button><button class="btn" data-act="quit">Leave for the clubhouse</button></div>${keep ? '<p class="note" style="margin-top:14px">You can carry on later from the start of this hole.</p>' : ''}`, { title: 'Paused', w: 400 });
      $('sheet').querySelector('[data-act=p-help]').onclick = sub(this.help); $('sheet').querySelector('[data-act=p-settings]').onclick = sub(this.settings);
    }

    // --- in play -----------------------------------------------------------------------
    wait(text) { $('wait').hidden = !text; if (text) $('wait').lastElementChild.textContent = text; }
    hole(info) {
      this.info = info; const demo = info.mode === 'demo';
      $('hud').hidden = demo; if (demo) return;
      const t = $('title');
      t.innerHTML = `<b>Hole ${info.number}</b><h2>${esc(info.name)}</h2><p>Par ${info.par}</p>`; void t.offsetWidth; t.className = 'on';
      $('hint').textContent = 'Tap to start';
      this.scores();
    }
    turn(p) {
      if (this.game.round.mode === 'demo') return;
      $('title').className = '';
      const g = this.game, R = g.round, first = p.strokes === 0, d = this.save.data;
      clearTimeout(this.tipTimer);
      const teach = !d.seen.putt && !p.bot;
      $('hint').textContent = p.bot ? `${p.name} is lining it up` : teach ? 'Press on the ball, pull back and let go. Drag anywhere else to look around.' : R.players.length > 1 ? `${p.name}, your turn` : first && this.info.tip ? this.info.tip : '';
      if (!p.bot && !teach) this.tipTimer = setTimeout(() => { $('hint').textContent = ''; }, 4500);
      const b = $('rewind'); b.hidden = !p.rewinds; b.disabled = !p.strokes; b.style.opacity = p.strokes ? 1 : 0.5; b.innerHTML = icon('undo') + `<em>${p.rewinds}</em>`; b.setAttribute('aria-label', `Take back the last stroke, ${p.rewinds} left`);
    }
    scores() {
      const g = this.game, R = g.round; if (!R || R.mode === 'demo' || !this.info) return;
      const i = this.info, p = g.player || R.players[0], done = (q) => q.scores.slice(0, R.idx).reduce((a, b, k) => a + b - R.holes[k].par, 0);
      const solo = R.players.length === 1, k = p.strokes, state = g.phase === 'roll' ? `Stroke ${k}` : `Stroke ${k + 1}`;
      if (g.phase === 'roll' && !p.bot) { this.save.data.seen.putt = 1; $('hint').textContent = ''; }
      const total = solo && R.idx && R.mode !== 'gauntlet' ? `, ${plus(done(p))}` : '';
      $('plate').innerHTML = `<div class="no" aria-label="Hole ${i.number}">${i.number}</div><div class="about"><b>${esc(i.name)}</b><span>Par ${i.par}. ${solo ? state : `Hole ${i.number}${i.total ? ` of ${i.total}` : ''}`}${total}</span></div>${R.mode === 'gauntlet' ? `<div class="bank ${R.bank <= 3 ? 'low' : ''}"><strong>${Math.max(0, R.bank)}</strong>left</div>` : ''}`;
      $('chips').innerHTML = solo ? '' : R.players.map((q, n) => `<div class="chip ${n === g.turn ? 'on' : ''} ${q.state === 'done' ? 'done' : ''}">${dot(q.color)}<span>${esc(q.name)}</span><b>${q.strokes}</b>${R.idx ? `<small>${plus(done(q))}</small>` : ''}</div>`).join('');
    }
    power(p, x, y) {
      const el = $('power'), show = p !== null && p !== undefined;
      if (el.hidden === show) el.hidden = !show;
      if (show) { el.textContent = Math.round(p * 100) + '%'; el.style.transform = `translate(${MG.clamp(x + 34, 8, this.game.w - 96)}px, ${Math.max(70, y - 74)}px)`; }
    }
    toast(text, kind, html) {
      const t = doc.createElement('div'); t.className = 'toast ' + (kind || ''); if (html) t.innerHTML = html; else t.textContent = text;
      const box = $('toasts'); while (box.children.length > 2) box.firstChild.remove();
      box.append(t); setTimeout(() => t.remove(), kind === 'won' ? 5000 : 3000);
    }
    award(list) { list.forEach((a, i) => setTimeout(() => { this.toast('', 'won', `${icon('medal')}<span>${esc(a.name)}<small>${esc(a.text)}. Five coins.</small></span>`); this.sound.star(i % 3); }, 700 + i * 900)); }
    banner(big, small, kind) {
      if (this.game.round.mode === 'demo') return;
      const el = doc.createElement('div'); el.className = kind; el.innerHTML = `<h2>${esc(big)}</h2>${small ? `<p>${esc(small)}</p>` : ''}`; $('banner').replaceChildren(el);
      setTimeout(() => el.remove(), 1900);
    }
    replay(on) { $('reel').hidden = !on; if (this.game.round && this.game.round.mode !== 'demo') $('hud').hidden = on; }

    // --- after a hole ----------------------------------------------------------------------
    card(info, quiet) {
      this.info = info; $('hint').textContent = ''; $('hud').hidden = false; $('banner').innerHTML = '';
      const g = this.game, R = g.round, solo = R.players.length === 1, me = R.players.find((p) => !p.bot), d = this.save.data;
      const limit = me && me.strokes >= g.limit;
      const title = solo ? (limit ? 'Next time' : MG.resultName(me.strokes, info.par)) : `Hole ${info.number}`;
      let html = '';
      if (me) html += stars(info.stars || 0, true);
      if (solo) html += `<p style="text-align:center;font-weight:700;margin-bottom:10px">${many(me.strokes, 'stroke')}, par ${info.par}${info.best && R.mode !== 'gauntlet' ? '. New best!' : ''}</p>`;
      else html += this.standings(R.players.map((p) => ({ p, total: p.scores.reduce((a, b) => a + b, 0), hole: p.strokes })).sort((a, b) => a.total - b.total));
      if (R.mode === 'gauntlet') html += info.perks ? `<h3>Pick a perk</h3><div class="perks">${info.perks.map((k, n) => `<button class="perk" data-act="perk" data-v="${k.id}" ${n ? '' : 'data-first'}>${icon(k.id)}<b>${esc(k.name)}</b><span>${esc(k.text)}</span></button>`).join('')}</div>` : `<p style="text-align:center">${many(info.cleared, 'hole')} cleared, ${many(R.bank, 'stroke')} left. The next hole adds its par${info.cut ? `, minus ${info.cut}` : ''}.</p>`;
      const bits = me ? me.coinBits : 0, n = [0, 1, 2].filter((k) => bits & (1 << k)).length;
      const foot = `<span class="note row" style="flex:1 1 150px;gap:8px">${purse(d.purse)}${n ? `<span>${many(n, 'coin')} on this hole</span>` : ''}</span>${info.canReplay ? '<button class="btn" data-act="replay">Replay</button>' : ''}`;
      if (R.mode === 'practice') { const id = R.holes[0].id, nx = (id + 1) % 18; html += ''; this.sheet(html, { title, w: 640, close: false, clear: true, foot: `${foot}<button class="btn" data-act="quit">Clubhouse</button><button class="btn" data-act="hop" data-v="${nx}">Next hole</button><button class="btn go" data-act="again" data-first>Again</button>` }); }
      else this.sheet(html, { title, w: 540, close: false, clear: true, foot: foot + (info.perks ? '' : `<button class="btn go" data-act="next" data-first>${info.last ? 'Scorecard' : 'Next hole'}</button>`) });
      if (!quiet && me) for (let k = 0; k < (info.stars || 0); k++) setTimeout(() => this.sound.star(k), 160 + k * 220);
    }
    standings(rows) { return `<ol class="list">${rows.map((r) => `<li class="${r.total === rows[0].total ? 'top' : ''}">${dot(r.p.color)}<span>${esc(r.p.name)}</span><small>${r.hole !== undefined ? 'this hole ' + r.hole : ''}</small><b>${r.total}</b></li>`).join('')}</ol>`; }
    marks(s, par) { const d = s - par; return `<span class="mark ${s === 1 || d < -1 ? 'eagle' : d === -1 ? 'birdie' : d > 0 ? 'bogey' : ''}">${s}</span>`; }
    final(o) {
      const g = this.game, R = g.round, H = R.holes.slice(0, R.count || R.holes.length), sum = (a) => a.reduce((x, y) => x + y, 0), blocks = [];
      for (let i = 0; i < H.length; i += 6) blocks.push([i, H.slice(i, i + 6)]);
      const tables = blocks.map(([i, hs]) => `<table class="score"><thead><tr><th scope="col">Hole</th>${hs.map((h, k) => `<th scope="col">${i + k + 1}</th>`).join('')}<th scope="col">Total</th></tr></thead><tbody><tr class="par"><th scope="row">Par</th>${hs.map((h) => `<td>${h.par}</td>`).join('')}<td>${sum(hs.map((h) => h.par))}</td></tr>${o.table.map((t) => `<tr><th scope="row">${esc(t.p.name)}</th>${hs.map((h, k) => `<td>${this.marks(t.p.scores[i + k], h.par)}</td>`).join('')}<td>${sum(t.p.scores.slice(i, i + hs.length))}</td></tr>`).join('')}</tbody></table>`).join('');
      const w = o.table[0], tie = o.table.length > 1 && o.table[1].total === w.total, title = o.table.length > 1 ? (tie ? 'A tie at the top' : w.p.name === 'You' ? 'You win!' : `${w.p.name} wins!`) : o.record ? 'New best round!' : 'Round complete';
      this.result = o; this.clearPlay();
      this.sheet(`<p style="font-weight:700;margin-bottom:12px">${esc(R.title || '')}: ${o.table.length > 1 ? 'winning score' : 'you took'} ${w.total}, ${w.total === o.par ? 'level par' : `${Math.abs(w.total - o.par)} ${w.total < o.par ? 'under' : 'over'} par`}.</p>${o.table.length > 1 ? this.standings(o.table) + '<br>' : ''}${tables}`, { title, w: 640, close: false, foot: `${o.mode === 'daily' ? '<button class="btn" data-act="copy">Copy result</button>' : ''}<button class="btn go" data-act="quit" data-first>Clubhouse</button>` });
      if (o.table.some((t) => !t.p.bot)) { const h = g.hole; if (h) h.fx.party(h.world.cup.x, h.world.cup.y, h.world.cup.z, true); }
    }
    copy(el) {
      const o = this.result, s = o.table[0].p.scores, text = `Loopy Links daily three, ${this.dayName()}: ${o.table[0].total} strokes (${s.join(', ')}), par ${o.par}`;
      const ok = () => { el.textContent = 'Copied'; };
      try { navigator.clipboard.writeText(text).then(ok, () => this.toast(text)); } catch (e) { this.toast(text); }
    }
    gauntletEnd(o) {
      this.clearPlay();
      this.sheet(`<div class="facts"><div><b>${o.cleared}</b>holes cleared</div><div><b>${o.best}</b>your best</div><div><b>${o.gained}</b>coins earned</div></div>`, { title: o.cleared && o.cleared >= o.best ? 'Your best run yet' : 'Out of strokes', w: 460, close: false, foot: '<button class="btn" data-act="quit">Clubhouse</button><button class="btn go" data-act="gauntlet-go" data-first>Try again</button>' });
    }
    tick(g) { const m = $('map'), on = String(g.rig.mode === 'map'); if (m.getAttribute('aria-pressed') !== on) m.setAttribute('aria-pressed', on); }
  }

  /** Start once fonts are in, since signs on the course are painted with them. */
  async function boot() {
    const done = () => { const b = $('boot'); b.className = 'off'; setTimeout(() => b.remove(), 700); };
    try { await Promise.race([Promise.all(['400 40px Bungee', '700 20px Figtree', '900 20px Figtree'].map((f) => doc.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* the fallback fonts will do */ }
    const save = new MG.Save(), sound = new MG.Sound(save.data.settings);
    let game;
    try { game = new MG.Game($('view'), save, sound); } catch (e) {
      $('boot').innerHTML = '<p class="fail">This game needs WebGL, and the browser could not start it. Turning on hardware acceleration in the browser settings usually helps.</p>'; if (root.console) console.warn(e); return;
    }
    const ui = new UI(game, save, sound); root.loopy = { game, ui, save, sound };
    const start = (was) => { if (!(was && was.playing && game.resume())) ui.menu(); done(); }, hot = root.claude && root.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(() => ({ playing: !!(game.round && !['demo', 'practice'].includes(game.round.mode) && save.data.resume) }));
    if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || null);
  }
  MG.UI = UI;
  if (doc) boot();
})(typeof window !== 'undefined' ? window : globalThis);
