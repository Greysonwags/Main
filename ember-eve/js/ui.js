// Everything made of HTML: the title menu, the cards, the shop and the readouts.
(function (EE) {
  const D = EE.data, { fmtTime, fmtNum, clamp } = EE, $ = (q, r) => (r || document).querySelector(q);

  // ------------------------------------------------------------------ knitting
  const STAR = ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'];
  const TREE = ['...#...', '..###..', '...#...', '..###..', '.#####.', '..###..', '.#####.', '#######', '...#...'];
  const band = () => { const w = 20, line = Array.from({ length: w }, (_, i) => (i % 2 ? '.' : '#')).join(''), gap = '.'.repeat(w); return [line, gap, ...STAR.map((r, i) => '.' + r + '.' + '.' + TREE[i] + '.'), gap, line]; };
  function knit(rows, ground, wool, s) { // every stitch is a little V
    const k = 2, h = s * 0.82, c = document.createElement('canvas'); c.width = Math.round(rows[0].length * s * k); c.height = Math.round(rows.length * h * k);
    const g = c.getContext('2d'); g.scale(c.width / (rows[0].length * s), c.height / (rows.length * h)); g.fillStyle = ground[1]; g.fillRect(0, 0, c.width, c.height);
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const on = r[x] === '#'; for (const q of [-1, 1]) { g.fillStyle = on ? wool[q > 0 ? 0 : 1] : ground[0]; g.save(); g.translate((x + 0.5 + q * 0.24) * s, (y + 0.5) * h); g.rotate(q * 0.5); g.beginPath(); g.ellipse(0, 0, s * 0.235, h * 0.62, 0, 0, 7); g.fill(); g.restore(); } } });
    return `url(${c.toDataURL()})`;
  }
  EE.knitVars = () => {
    const st = document.documentElement.style, W = ['#fdfefb', '#dbe6e4'];
    st.setProperty('--knit', knit(band(), ['#c92c37', '#94151f'], W, 5));
    st.setProperty('--knit2', knit(band(), ['#1f7a78', '#0f4c50'], W, 5));
    st.setProperty('--knitx', knit(['.#...#', '#.#.#.', '.#...#'], ['#d23540', '#97161f'], W, 6));
  };

  // ------------------------------------------------------------------ the logo
  EE.logo = (cv) => {
    const font = '800 306px "Grenze Gotisch", "Palatino Linotype", Georgia, serif', c = cv.getContext('2d'); c.font = font;
    const a = c.measureText('Ember').width, b = c.measureText('Eve').width, h = 590, w = Math.ceil(Math.max(a, b + 150) + 76); cv.width = w; cv.height = h;
    const lay = () => { const q = document.createElement('canvas'); q.width = w; q.height = h; const g = q.getContext('2d'); g.font = font; g.lineJoin = 'round'; return g; };
    const lines = [['Ember', 36, 262], ['Eve', Math.round((w - b) / 2) + 16, 520]], each = (g, f) => { for (const l of lines) f(g, ...l); };
    const fill = lay(); const gr = fill.createLinearGradient(0, 60, 0, 540); gr.addColorStop(0, '#ee4a45'); gr.addColorStop(0.46, '#bd2230'); gr.addColorStop(0.5, '#ee4a45'); gr.addColorStop(1, '#a81a28'); fill.fillStyle = gr; each(fill, (g, t, x, y) => g.fillText(t, x, y));
    // snow lies on every upward edge: the letters minus themselves moved down
    const snow = lay(); snow.fillStyle = '#fff'; each(snow, (g, t, x, y) => g.fillText(t, x, y)); snow.globalCompositeOperation = 'destination-out'; each(snow, (g, t, x, y) => { g.fillText(t, x, y + 15); g.fillText(t, x + 2, y + 18); });
    const cap = lay(); cap.lineWidth = 1; cap.shadowColor = '#fff'; cap.shadowBlur = 0; for (const [dx, dy] of [[0, -5], [-3, -3], [3, -3], [0, -1], [-4, 0], [4, 0], [0, 2]]) cap.drawImage(snow.canvas, dx, dy);
    const o = lay(); o.strokeStyle = '#0a2029'; o.lineWidth = 30; each(o, (g, t, x, y) => { g.strokeText(t, x, y); g.strokeText(t, x, y + 9); }); o.drawImage(fill.canvas, 0, 0); o.drawImage(cap.canvas, 0, 0);
    c.drawImage(o.canvas, 0, 0);
  };

  // ------------------------------------------------------------------ pieces
  const cache = {};
  const ico = (id, px) => { const k = id + px; if (!cache[k]) cache[k] = EE.iconCanvas(id, px).toDataURL(); return `<img src="${cache[k]}" width="${px}" height="${px}" alt="">`; };
  const pips = (n, max) => `<span class="pips" aria-label="${n} of ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
  const purse = () => `<div class="purse" title="Sixpences">${ico('sixpence', 26)}<span>${fmtNum(EE.save.coins)}</span></div>`;
  const wIcon = (id) => D.weapons[id].icon || id;
  const nameOf = (id) => (D.weapons[id] || D.passives[id] || {}).name;
  const SRC = { brazier: ['Braziers', 'flameicon'], bell: ['Found bells', 'bell'], bauble: ['Cracked baubles', 'ember'] };
  const FACE = { cat: 'cat_head', mari: 'mari_skull', krampus: 'kr_head', gnome: 'gnome0', gnomeb: 'gnomeb0', raven: 'raven0', wolf: 'wolf0', goat: 'goat0', nut: 'nut0', wight: 'wight0', kramp: 'kramp0', tannen: 'tannen0' };

  // What a card says about its other half.
  function pairLine(o, sim) {
    const w = D.weapons[o.id];
    if (o.kind === 'weapon' && w.evo) {
      const have = sim.passives.some((p) => p.id === w.pair);
      return `<div class="pair ${have ? 'have' : ''}">${ico(w.pair, 24)}<span>${have ? `You carry ${nameOf(w.pair)}. After level 6 this can become ${nameOf(w.evo)}.` : `Level 6 with ${nameOf(w.pair)}: ${nameOf(w.evo)}`}</span></div>`;
    }
    if (o.kind === 'passive' && o.lvl === 1) {
      const m = sim.weapons.find((q) => D.weapons[q.id].pair === o.id);
      if (m) return `<div class="pair have">${ico(m.id, 24)}<span>Needed for ${nameOf(m.id)} to become ${nameOf(D.weapons[m.id].evo)}.</span></div>`;
    }
    return '';
  }
  function card(o, i, sim, tag) {
    let icon = o.id, name, text, kind;
    if (o.kind === 'evo') { icon = wIcon(o.id); name = nameOf(o.id); text = D.weapons[o.id].desc; kind = `Evolves from ${nameOf(o.from)}`; }
    else if (o.kind === 'weapon') { name = nameOf(o.id); text = D.upText(o.id, o.lvl); kind = o.lvl === 1 ? 'New weapon' : `Level ${o.lvl}${pips(o.lvl, D.WMAX)}`; }
    else if (o.kind === 'passive') { const p = D.passives[o.id]; name = p.name; text = D.addText(p.add); kind = o.lvl === 1 ? 'New trinket' : `Level ${o.lvl}${pips(o.lvl, p.max)}`; }
    else if (o.kind === 'heal') { name = 'Warm up'; text = 'Recover 40 health.'; kind = 'Everything is full'; }
    else { name = 'Sixpences'; text = 'Fifteen for the purse.'; kind = 'Everything is full'; }
    const inner = `<span class="art">${ico(icon, 78)}${tag === 'button' && i < 9 ? `<kbd>${i + 1}</kbd>` : ''}</span><span class="txt"><span class="kind">${kind}</span><h3>${name}</h3><p>${text}</p>${tag === 'button' ? pairLine(o, sim) : ''}</span>`;
    return `<${tag} class="card ${o.kind}" style="--i:${i}" ${tag === 'button' ? `data-a="pick" data-v="${i}"` : ''}>${inner}</${tag}>`;
  }

  // ------------------------------------------------------------------ the class
  EE.UI = class {
    constructor(api) {
      this.api = api; this.name = ''; this.last = {}; this.at = 0;
      this.ov = $('#ov'); this.hudEl = $('#hud'); this.titleEl = $('#title');
      document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (b.closest('.pick, .giftbox') && performance.now() - this.at < 320) return; this.api.act(b.dataset.a, b.dataset.v, b); });
      document.addEventListener('input', (e) => { if (e.target.dataset.set) this.api.act('set', e.target.dataset.set, e.target); });
      this.buildHud();
    }
    show(name, html, side) {
      this.name = name; this.at = performance.now();
      this.ov.className = side ? 'side' : ''; this.ov.innerHTML = html; this.ov.hidden = false; this.ov.scrollTop = 0;
      const f = $('[data-focus]', this.ov) || $('button', this.ov); if (f) f.focus({ preventScroll: true });
    }
    hide() { this.name = ''; this.ov.hidden = true; this.ov.innerHTML = ''; }
    // Redraw in place, keeping the scroll position and the focused control.
    redo(html) { const a = document.activeElement, id = a && a.id, y = this.ov.scrollTop; this.ov.firstElementChild.outerHTML = html; this.ov.firstElementChild.style.animation = 'none'; this.ov.scrollTop = y; const f = id && document.getElementById(id); if (f) f.focus({ preventScroll: true }); }

    // ---------------------------------------------------------------- title
    title() {
      const S = EE.save, h = D.heroes[S.hero];
      this.titleEl.hidden = false;
      $('.foot', this.titleEl).innerHTML = `<div class="go"><button id="b-go" class="btn main big" data-a="start">Start the night</button><button id="b-hero" class="btn" data-a="heroes">${ico(S.hero + '_f0', 40)}<span>${h.name}${S.frostMax ? `, ${D.frost[S.frost].name.toLowerCase()} frost` : ''}<br><span style="font-weight:500;font-size:16px">Change</span></span></button></div>
        <div class="row more"><button class="btn" data-a="hearth">Hearth</button><button class="btn" data-a="almanac">Almanac</button><button class="btn" data-a="deeds">Deeds</button><button class="btn" data-a="settings">Settings</button></div>`;
      $('.purse', this.titleEl).innerHTML = `${ico('sixpence', 26)}<span>${fmtNum(S.coins)}</span>`;
    }
    heroes() {
      const S = EE.save, id = this.peek || S.hero, h = D.heroes[id], own = S.heroes.includes(id), f = S.frost, best = S.best[id];
      return `<div class="panel slim"><div class="in">
        <div class="heroes">${Object.keys(D.heroes).map((k) => `<button id="h-${k}" class="hero ${S.heroes.includes(k) ? '' : 'off'}" aria-pressed="${k === id}" data-a="peek" data-v="${k}">${ico(k + '_f0', 68)}<span>${S.heroes.includes(k) || !D.heroes[k].unlock ? D.heroes[k].name : '???'}</span></button>`).join('')}</div>
        <div class="who"><h3>${own || !h.unlock ? h.name : '???'} <small>${h.role}</small></h3><p>${h.text}</p>
          <div class="perk">${ico(h.weapon, 34)}<span>Starts with ${nameOf(h.weapon)}<br>${D.addText(h.stats)}</span></div>${best ? `<p class="lead">Longest night: ${fmtTime(best)}</p>` : ''}</div>
        ${own && S.frostMax ? `<div class="frost"><button id="f-dn" class="btn" data-a="frost" data-v="-1" ${f ? '' : 'disabled'} aria-label="Milder">&minus;</button><p><b>Frost ${f}: ${D.frost[f].name}</b>${D.frost[f].text}${f > 1 ? ' Adds to the levels below.' : ''}</p><button id="f-up" class="btn" data-a="frost" data-v="1" ${f < S.frostMax ? '' : 'disabled'} aria-label="Colder">+</button></div>` : ''}
        <div class="row">${own ? '<button id="h-go" class="btn main" data-a="start" data-focus>Start the night</button>' : h.unlock ? '<button class="btn" disabled>Beat the Yule Cat first</button>' : `<button id="h-buy" class="btn main" data-a="hire" data-v="${id}" ${S.coins >= h.cost ? '' : 'disabled'}>${ico('sixpence', 24)}Hire for ${h.cost}</button>`}<button id="h-x" class="btn" data-a="back">Back</button></div>
      </div></div>`;
    }
    hearth() {
      const S = EE.save;
      return `<div class="panel"><div class="in"><div class="top"><h2>The hearth</h2>${purse()}</div><p class="lead">Spend sixpences here. What you buy lasts for every night after.</p>
        <div class="shop">${Object.entries(D.hearth).map(([id, h]) => { const l = S.hearth[id] || 0, done = l >= h.max, c = D.hearthCost(id, l); return `<button id="s-${id}" class="item ${done ? 'done' : ''}" data-a="buy" data-v="${id}" ${done || S.coins < c ? 'disabled' : ''}>${ico(h.icon, 44)}<span><b>${h.name}</b>${D.addText(h.add)}<br>${pips(l, h.max)}</span><span class="cost">${done ? 'Full' : ico('sixpence', 20) + c}</span></button>`; }).join('')}</div>
        <div class="row"><button class="btn main" data-a="back" data-focus>Done</button></div></div></div>`;
    }
    almanac(tab) {
      const S = EE.save; this.tab = tab || 'foes';
      const foes = Object.entries(D.foes).map(([id, f]) => { const n = S.kills[id] || 0; return `<div class="item ${n ? '' : 'dim'}">${ico(FACE[id] || id, 46)}<span><b>${n ? f.name : 'Not met yet'}</b>${n ? f.text : 'Clear one to fill this page.'}</span><span class="cost">${n ? fmtNum(n) : ''}</span></div>`; }).join('');
      const rec = Object.entries(D.weapons).filter(([, w]) => w.evo).map(([id, w]) => `<div class="item recipe">${ico(id, 38)}<em>+</em>${ico(w.pair, 38)}<span><b>${nameOf(w.evo)}</b>${w.name} at level 6, with ${nameOf(w.pair)}. ${D.weapons[w.evo].desc}</span></div>`).join('');
      const tr = Object.entries(D.passives).map(([id, p]) => `<div class="item">${ico(id, 42)}<span><b>${p.name}</b>${p.desc} ${D.addText(p.add)} per level.</span></div>`).join('');
      return `<div class="panel teal"><div class="in"><div class="top"><h2>Almanac</h2><button class="btn" data-a="back">Close</button></div>
        <div class="tabs">${[['foes', 'Creatures'], ['rec', 'Weapons'], ['tr', 'Trinkets']].map(([k, t]) => `<button id="t-${k}" class="btn" aria-pressed="${k === this.tab}" data-a="tab" data-v="${k}" ${k === this.tab ? 'data-focus' : ''}>${t}</button>`).join('')}</div>
        <div class="shop ${this.tab === 'rec' ? 'wide' : ''}">${{ foes, rec, tr }[this.tab]}</div></div></div>`;
    }
    deeds() {
      const S = EE.save;
      return `<div class="panel teal"><div class="in"><div class="top"><h2>Deeds</h2><button class="btn" data-a="back" data-focus>Close</button></div><p class="lead">${S.deeds.length} of ${D.deeds.length} done. Each pays once.</p>
        <div class="shop">${D.deeds.map((d) => { const ok = S.deeds.includes(d.id); return `<div class="item ${ok ? 'done' : ''}">${ico(ok ? 'star' : 'gift', 40)}<span><b>${d.name}</b>${d.text}</span><span class="cost">${ok ? 'Done' : ico('sixpence', 20) + d.pay}</span></div>`; }).join('')}</div></div></div>`;
    }
    settings() {
      const s = EE.save.set, sw = (k, t, n) => `<div class="set"><span id="l-${k}">${t}<small>${n}</small></span><button id="w-${k}" class="sw" role="switch" aria-checked="${!!s[k]}" aria-labelledby="l-${k}" data-a="flip" data-v="${k}"></button></div>`, rg = (k, t) => `<label class="set" for="r-${k}"><span>${t}</span><input id="r-${k}" type="range" min="0" max="1" step="0.05" value="${s[k]}" data-set="${k}"></label>`;
      return `<div class="panel slim teal"><div class="in"><h2>Settings</h2><div>${rg('music', 'Music')}${rg('sfx', 'Sounds')}${sw('auto', 'Walk for me', 'The game steers and picks cards. Take over any time by moving.')}${sw('shake', 'Screen shake', 'Jolts on big hits.')}${sw('numbers', 'Damage numbers', 'Shown over whatever you hit.')}${sw('calm', 'Calm picture', 'No shake, softer flashes, steadier camera.')}</div>
        <div class="row"><button class="btn main" data-a="back" data-focus>Done</button>${this.wipeOk ? '<button id="s-wipe" class="btn" data-a="wipe">Yes, erase everything</button>' : '<button id="s-wipe" class="btn" data-a="askwipe">Erase progress</button>'}</div></div></div>`;
    }

    // ---------------------------------------------------------------- in the night
    level(sim, opts, auto) {
      return `<div class="pick"><h2>Level ${sim.level - sim.pending + 1}</h2>${auto ? '<div class="auto-bar"><i id="abar"></i></div>' : ''}<div class="cards">${opts.map((o, i) => card(o, i, sim, 'button')).join('')}</div>
        <div class="row"><button class="btn" data-a="reroll" ${sim.rerolls > 0 ? '' : 'disabled'}>Reroll (${sim.rerolls} left)</button><button class="btn" data-a="skip">Skip</button></div></div>`;
    }
    gift(got, auto) {
      return `<div class="giftbox"><h2>${got.length > 3 ? 'Five gifts at once!' : got.length > 1 ? 'Three gifts' : 'A gift'}</h2>${auto ? '<div class="auto-bar"><i id="abar"></i></div>' : ''}<div class="gifts">${got.map((o, i) => card(o, i * 2, null, 'div')).join('')}</div><button class="btn main" data-a="giftok" data-focus>Keep walking</button></div>`;
    }
    pause(sim) {
      const chips = [...sim.weapons.map((w) => { const d = D.weapons[w.id], ev = d.evolved; return `<span class="chip ${ev ? 'evo' : ''}">${ico(wIcon(w.id), 28)}${d.name}${ev ? '' : ' ' + w.lvl}</span>`; }), ...sim.passives.map((p) => `<span class="chip">${ico(p.id, 28)}${D.passives[p.id].name} ${p.lvl}</span>`)].join('');
      const next = sim.weapons.filter((w) => D.weapons[w.id].evo).map((w) => { const d = D.weapons[w.id], have = sim.passives.some((p) => p.id === d.pair); return `<div class="item recipe">${ico(w.id, 34)}<em>+</em>${ico(d.pair, 34)}<span><b>${nameOf(d.evo)}</b>${w.lvl < D.WMAX ? `${d.name} needs level 6` : `${d.name} is ready`}. ${have ? `You have ${nameOf(d.pair)}.` : `Find ${nameOf(d.pair)}.`}</span></div>`; }).join('');
      return `<div class="panel"><div class="in"><h2>Paused</h2><div class="row"><button class="btn main" data-a="resume" data-focus>Back to the snow</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="${this.quitOk ? 'quit' : 'askquit'}" id="p-quit">${this.quitOk ? 'Yes, end this night' : 'End the night'}</button></div>
        <div class="build">${chips}</div>${next ? `<div class="shop wide">${next}</div>` : ''}</div></div>`;
    }
    end(b, sim, auto) {
      const r = b.r, tot = Object.entries(r.tally).filter(([, v]) => v > 0).sort((a, c) => c[1] - a[1]), max = tot.length ? tot[0][1] : 1, first = r.won && !sim.endless;
      const got = [...b.unlock.map((u) => `<p>${ico(u.icon, 30)}<span>${u.text}</span></p>`), ...b.deeds.map((d) => `<p>${ico('star', 30)}<span>${d.name}. ${d.text}</span><em>${ico('sixpence', 20)}${d.pay}</em></p>`)].join('');
      return `<div class="panel end ${first ? 'slim' : ''}"><div class="in"><div class="top"><h2>${first ? 'The sun came up' : r.won ? 'A very long night' : 'The lantern went out'}</h2>${purse()}</div>
        <p class="lead">${first ? `${D.heroes[r.hero].name} walked the whole night and beat Krampus. The village is safe until next winter.` : `${D.heroes[r.hero].name} lasted ${fmtTime(r.time)}${b.best ? ', the longest yet' : ''}. Your sixpences are safe at the hearth.`}</p>
        <div class="row"><button class="btn main" data-a="start" data-focus>Another night</button>${first ? '<button class="btn" data-a="goon">Keep walking</button>' : ''}<button class="btn" data-a="hearth">Hearth</button><button class="btn" data-a="home">Title</button></div>
        ${auto ? '<p class="lead" id="anext"></p>' : ''}
        <div class="sum"><div><b>${fmtTime(r.time)}</b>survived</div><div><b>${r.level}</b>level</div><div><b>${fmtNum(r.kills)}</b>cleared</div><div><b>${fmtNum(r.coins)}</b>sixpences</div><div><b>${r.braziers}</b>braziers lit</div></div>
        <div class="halves">${got ? `<div><h3>New tonight</h3><div class="got">${got}</div></div>` : ''}<div><h3>What did the work</h3><div class="dmg">${tot.slice(0, 7).map(([k, v]) => { const w = D.weapons[k], s = SRC[k]; return `<div>${ico(w ? wIcon(k) : s ? s[1] : 'spark1', 26)}<span>${w ? w.name : s ? s[0] : 'Other'}</span><i class="${w && w.evolved ? 'evo' : ''}" style="width:${((100 * v) / max).toFixed(1)}%"></i><em>${short(v)}</em></div>`; }).join('')}</div></div></div></div></div>`;
    }

    // ---------------------------------------------------------------- readouts
    buildHud() {
      const pt = (k) => [10 + 130 * k, 34 - Math.sin(k * Math.PI) * 26];
      this.pt = pt;
      const path = Array.from({ length: 25 }, (_, i) => pt(i / 24).map((v) => v.toFixed(1)).join(' ')).join('L');
      this.hudEl.innerHTML = `<div class="xp" role="img" aria-label="Experience"><i></i><b></b></div>
        <div class="hl"><div class="slots" id="ws"></div><div class="slots sm" id="ps"></div></div>
        <div class="hm"><svg viewBox="0 0 150 40" aria-hidden="true"><path d="M${path}" fill="none" stroke="#06222c" stroke-opacity=".6" stroke-width="6" stroke-linecap="round"/><path d="M${path}" fill="none" stroke="#cfe6ea" stroke-opacity=".5" stroke-width="2.5" stroke-dasharray="2 5" stroke-linecap="round"/>
          ${D.events.filter((e) => e[1] === 'boss').map((e) => { const p = pt(e[0] / D.NIGHT); return `<circle cx="${p[0]}" cy="${p[1]}" r="4.6" fill="#c4242f" stroke="#06222c" stroke-width="2"/>`; }).join('')}
          <g transform="translate(140 34)"><circle r="6" fill="#f2b83f" stroke="#06222c" stroke-width="2"/></g><circle id="moon" r="8" fill="#f2f3e4" stroke="#06222c" stroke-width="2"/></svg><b id="clock"></b></div>
        <div class="hr"><div class="stats"><span id="k"></span><span id="c"></span><span id="z"></span></div><div class="hbs"><button class="hbtn" data-a="pause" aria-label="Pause"><svg width="18" height="20" aria-hidden="true"><path d="M3 2h4v16H3zM11 2h4v16h-4z" fill="currentColor"/></svg></button><button class="hbtn" id="autob" data-a="flip" data-v="auto" aria-label="Walk for me">Auto</button></div></div>
        <div class="boss" hidden><b></b><div><i></i></div></div><div class="say" aria-live="polite"></div><button class="dash" id="dash" aria-label="Dash">Dash</button>`;
      this.el = { xp: $('.xp i', this.hudEl), lv: $('.xp b', this.hudEl), ws: $('#ws'), ps: $('#ps'), moon: $('#moon'), arc: $('.hm svg', this.hudEl), clock: $('#clock'), k: $('#k'), c: $('#c'), z: $('#z'), boss: $('.boss', this.hudEl), say: $('.say', this.hudEl), dash: $('#dash'), auto: $('#autob') };
      this.el.bn = $('b', this.el.boss); this.el.bb = $('i', this.el.boss);
    }
    set(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }
    hud(sim) {
      const E = this.el, T = (e) => (v) => (e.textContent = v), H = (e) => (v) => (e.innerHTML = v);
      this.set('xp', clamp((100 * sim.xp) / sim.xpNext, 0, 100).toFixed(1), (v) => (E.xp.style.width = v + '%'));
      this.set('lv', 'Level ' + sim.level, T(E.lv));
      this.set('clock', sim.endless ? fmtTime(sim.time) : fmtTime(Math.max(0, Math.ceil(D.NIGHT - sim.t))), T(E.clock));
      this.set('arc', sim.endless, (v) => (E.arc.style.visibility = v ? 'hidden' : 'visible'));
      this.set('moon', this.pt(clamp(sim.t / D.NIGHT, 0, 1)).map((v) => v.toFixed(1)).join(), (v) => { const [x, y] = v.split(','); E.moon.setAttribute('cx', x); E.moon.setAttribute('cy', y); });
      this.set('k', sim.kills, (v) => (E.k.innerHTML = fmtNum(v) + ico('skull', 20))); this.set('c', sim.coins, (v) => (E.c.innerHTML = fmtNum(v) + ico('sixpence', 20))); this.set('z', sim.lit, (v) => (E.z.innerHTML = v + ico('flameicon', 20)));
      this.set('ws', sim.weapons.map((w) => w.id + w.lvl).join(), () => H(E.ws)(Array.from({ length: D.SLOTS }, (_, i) => { const w = sim.weapons[i]; if (!w) return '<span class="slot"></span>'; const ev = D.weapons[w.id].evolved; return `<span class="slot ${ev ? 'evo' : ''}">${ico(wIcon(w.id), 30)}${ev ? '' : pips(w.lvl, D.WMAX)}</span>`; }).join('')));
      this.set('ps', sim.passives.map((w) => w.id + w.lvl).join(), () => H(E.ps)(Array.from({ length: D.SLOTS }, (_, i) => { const w = sim.passives[i]; return w ? `<span class="slot">${ico(w.id, 22)}${pips(w.lvl, D.passives[w.id].max)}</span>` : '<span class="slot"></span>'; }).join('')));
      const b = sim.boss; this.set('bo', !!b, (v) => (E.boss.hidden = !v));
      if (b) { this.set('bn', b.def.name, T(E.bn)); this.set('bb', clamp((100 * b.hp) / b.max, 0, 100).toFixed(1), (v) => (E.bb.style.width = v + '%')); }
      this.set('da', Math.round(100 * (1 - clamp(sim.p.dashCd / (2.4 * (1 - Math.min(0.7, sim.st.dash))), 0, 1))), (v) => E.dash.style.setProperty('--k', v + '%'));
      this.set('au', !!EE.save.set.auto, (v) => E.auto.setAttribute('aria-pressed', v));
    }
    resetHud() { this.last = {}; this.el.say.innerHTML = ''; }
    say(text, kind) {
      const s = this.el.say; if (s.children.length > 2) s.firstElementChild.remove();
      const p = document.createElement('p'); p.textContent = text; if (kind) p.className = kind; s.append(p); setTimeout(() => p.remove(), kind === 'loud' ? 3800 : 3200);
    }
  };
  const short = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1) + 'm' : v >= 1e4 ? Math.round(v / 1e3) + 'k' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v)));
})(globalThis.EE = globalThis.EE || {});
