import { simulate, solveEdges } from "./engine.js";
import { standings, bracket, ROUNDS } from "./season.js";
import * as store from "./store.js";

const $ = s => document.querySelector(s), view = $("#view");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LAST = 18, MAX_EXTRA = 12;

const S = {
  teams: new Map(), games: [], byId: new Map(), players: [], lineups: null, boxes: null, meta: null,
  start: "now", results: new Map(), extra: [], picks: { a: "", h: "", aw: LAST, hw: LAST, n: false },
  week: 1, alt: false, saved: true,
};
let cache = null;                       // standings and bracket for the current results

// ---------------------------------------------------------------- data

async function json(name) {
  const r = await fetch(`data/${name}.json`);
  if (!r.ok) throw new Error(`${name}.json: ${r.status}`);
  return r.json();
}
const lineups = async () => S.lineups ??= new Map((await json("lineups")).map(l => [l.t + l.w, l]));
const boxes = async () => S.boxes ??= new Map((await json("boxes")).map(b => [b.g, b]));

const team = id => S.teams.get(id);
const full = id => { const t = team(id); return `${t.city} ${t.name}`; };
const colors = id => { const t = team(id); return `--c:${t.c};--c2:${t.c2};--t:${t.ink}`; };
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const l = .2126 * r + .7152 * g + .0722 * b;
  return 1.05 / (l + .05) >= (l + .05) / .054 ? "#ffffff" : "#0b0f0c";
}

// ---------------------------------------------------------------- season state

const realStands = g => g.f && (S.start === "now" || g.w < S.start);
const sim = g => S.results.get(g.id);
const scoreOf = g => sim(g)?.s ?? (realStands(g) ? g.f : null);
const status = g => sim(g) ? "sim" : realStands(g) ? "real" : "open";
const winner = g => { const s = scoreOf(g); return !s || s[0] === s[1] ? null : s[0] > s[1] ? g.a : g.h; };

function state() {
  if (cache) return cache;
  const done = (through, score = scoreOf) => S.games.filter(g => g.w <= through && score(g)).map(g => ({ a: g.a, h: g.h, w: g.w, s: score(g) }));
  const table = standings([...S.teams.values()], done(LAST));
  const complete = S.games.every(scoreOf);
  const seeds = { AFC: table.seeds.AFC.map(t => t.id), NFC: table.seeds.NFC.map(t => t.id) };
  const po = complete ? bracket(S.meta.season, seeds, id => { const r = S.results.get(id); return r ? r.s[0] > r.s[1] ? r.a0 : r.h0 : null; }) : [];
  const byWeek = new Map();
  cache = {
    table, complete, seeds, po,
    record(id, wk, real) {               // record after a given week, in this season or in real life
      const key = wk + (real ? "real" : "");
      if (!byWeek.has(key)) byWeek.set(key, standings([...S.teams.values()], done(wk, real ? g => g.f : scoreOf)).teams);
      return byWeek.get(key).get(id).all;
    },
  };
  return cache;
}
const weekGames = w => w <= LAST ? S.games.filter(g => g.w === w) : state().po.filter(g => g.w === w);
const findGame = id => S.byId.get(id) ?? state().po.find(g => g.id === id) ?? S.extra.find(g => g.id === id);
const rec = r => r[2] ? r.join("-") : `${r[0]}-${r[1]}`;
const weekName = w => w <= LAST ? `Week ${w}` : ROUNDS[w - LAST - 1].name;

// ---------------------------------------------------------------- simulating

// Expected points: this game's own spread and total, or both teams' ratings
// (which come from their other spreads and totals) when there is no line.
function expected(g) {
  if (g.sp != null && g.to != null) return { pts: [(g.to - g.sp) / 2, (g.to + g.sp) / 2], line: true };
  const aw = Math.min(g.aw ?? g.w, LAST), hw = Math.min(g.hw ?? g.w, LAST);
  const a = S.lineups?.get(g.a + aw)?.r, h = S.lineups?.get(g.h + hw)?.r;
  if (!a || !h) return null;
  const [avg, edge] = S.meta.league[Math.max(aw, hw) - 1], half = g.n ? 0 : edge / 2;
  const clip = v => Math.min(38, Math.max(9, v));
  return { pts: [clip(avg + a[0] - h[1] - half), clip(avg + h[0] - a[1] + half)], line: false };
}

function favorite(g) {
  const e = expected(g);
  if (!e) return "";
  const m = Math.round((e.pts[1] - e.pts[0]) * 2) / 2;
  if (Math.abs(m) < .5) return "Even matchup";
  return `${team(m > 0 ? g.h : g.a).name} favored by ${Math.abs(m)}`;
}

function play(g) {
  const a = S.lineups.get(g.a + Math.min(g.aw ?? g.w, LAST)), h = S.lineups.get(g.h + Math.min(g.hw ?? g.w, LAST));
  const e = expected(g), seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const r = simulate(a, h, solveEdges(a, h, ...e.pts), { seed, playoff: !!g.po, names: i => S.players[i][0] });
  // Keep names inside the saved game so later data updates cannot change it.
  const at = new Map(), n = [], ref = i => { if (!at.has(i)) { at.set(i, n.length); n.push(S.players[i].slice(0, 2)); } return at.get(i); };
  for (const box of [r.a, r.h]) for (const k in box) if (k !== "tm") for (const row of box[k]) row[0] = ref(row[0]);
  r.lu = [a, h].map(l => ({ s: [l.s[0], l.s[1].map(([p, i]) => [p, ref(i)])], o: l.o.map(([i, x, y]) => [ref(i), x, y]) }));
  return Object.assign(r, { n, a0: g.a, h0: g.h, at: Date.now() });
}

async function runGames(list) {
  await lineups();
  const fresh = [];
  for (const g of list) {
    const r = play(g);
    S.results.set(g.id, r);
    fresh.push(["g:" + g.id, r]);
  }
  cache = null;
  const lost = prune();
  await save(fresh, lost);
}

// A changed result can change the bracket; forget playoff games that no longer exist.
function prune() {
  const gone = [], live = new Set(state().po.map(g => g.id));
  for (const id of [...S.results.keys()]) if (!S.byId.has(id) && !live.has(id)) { S.results.delete(id); gone.push("g:" + id); }
  if (gone.length) cache = null;
  return gone;
}

async function save(entries, lost = []) {
  try {
    if (entries.length) await store.put(entries);
    if (lost.length) await store.drop(lost);
    S.saved = true;
  } catch { S.saved = false; toast("This browser is not letting the season save. It will last until you close the page."); }
}

async function simWeek(w) {
  const open = weekGames(w).filter(g => status(g) === "open");
  await runGames(open);
  return open.length;
}

async function simRest() {
  await runGames(S.games.filter(g => status(g) === "open"));
  for (const r of ROUNDS) await runGames(weekGames(r.w).filter(g => status(g) === "open"));
}

// ---------------------------------------------------------------- shared pieces

function dates(g) {
  if (g.po || !g.d) return "";
  const [y, m, d] = g.d.split("-").map(Number), day = new Date(y, m - 1, d);
  const [hh, mm] = g.tm.split(":").map(Number);
  return `${day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"} ET`;
}
const stamp = iso => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const gameHref = g => "#game-" + g.id.replaceAll("_", "-");

function tile(g) {
  const s = scoreOf(g), st = status(g), w = winner(g), wk = Math.min(g.w, LAST);
  const side = (id, i) => {
    const seed = g.po ? `No. ${state().table.teams.get(id).seed} seed` : rec(state().record(id, wk));
    return `<div class="side${w && w !== id ? " lost" : ""}" style="${colors(id)}"><div><strong>${esc(team(id).name)}</strong><span>${esc(team(id).city)}, ${seed}</span></div><em>${s ? s[i] : ""}</em></div>`;
  };
  const ot = st === "sim" ? sim(g).ot : st === "real" ? g.f[2] : 0;
  const foot = st === "open"
    ? `<span>${dates(g) ? `<b>${dates(g)}</b><br>` : ""}${esc(favorite(g))}</span><button class="go" data-sim="${esc(g.id)}">Sim</button>`
    : `<span><span class="tag ${st}">${st === "sim" ? "Simulated" : "Real"}</span> Final${ot ? ", overtime" : ""}</span><a href="${gameHref(g)}">Box score</a>`;
  return `<article class="tile"><a href="${gameHref(g)}" aria-label="${esc(full(g.a))} at ${esc(full(g.h))}">${side(g.a, 0)}${side(g.h, 1)}</a><footer>${foot}</footer></article>`;
}

const BALL = `<svg class="ball" viewBox="0 0 60 36" aria-hidden="true"><path d="M2 18C12 3 24 1 30 1s18 2 28 17C48 33 36 35 30 35S12 33 2 18z" fill="#8a4a21"/><path d="M11 8c4 6 4 14 0 20M49 8c-4 6-4 14 0 20" stroke="#fff" stroke-width="3" fill="none"/><path d="M20 18h20M24 14v8M30 14v8M36 14v8" stroke="#fff" stroke-width="2.4"/></svg>`;

function drawField(tab) {
  $("#turf").classList.toggle("compact", tab !== "scores");
  const po = state().po, cell = (w, label, cls = "") => {
    const list = weekGames(w), n = k => list.filter(g => status(g) === k).length;
    const note = !list.length ? "" : n("open") === list.length ? "to play" : n("open") ? `${list.length - n("open")} of ${list.length}` : n("sim") === list.length ? "sim" : n("sim") ? "mixed" : "real";
    const on = tab === "scores" && S.week === w;
    return `<button type="button" data-week="${w}" class="${cls} ${!list.length || n("open") ? "open" : ""}" ${on ? `aria-current="true"` : ""} aria-label="${weekName(w)}${note ? ", " + note : ""}">${on ? BALL : ""}<b>${label}</b><small>${note}</small></button>`;
  };
  $("#field").innerHTML = Array.from({ length: LAST }, (_, i) => cell(i + 1, i + 1)).join("") + ROUNDS.map(r => cell(r.w, r.short, "ez")).join("");
  const on = $("#field [aria-current]"), f = $("#field");
  if (on) f.scrollLeft = on.offsetLeft - f.clientWidth / 2 + on.offsetWidth / 2;
}

function drawStart() {
  const played = Math.max(1, ...S.games.filter(g => g.f).map(g => g.w)), next = Math.min(LAST, S.games.find(g => !g.f)?.w ?? LAST);
  const upTo = Math.max(played, next);
  $("#start").innerHTML = `<option value="now">Right now, keep every real result</option>` +
    Array.from({ length: upTo }, (_, i) => `<option value="${i + 1}">Week ${i + 1}${i ? `, real results through Week ${i}` : ", all 18 weeks simulated"}</option>`).join("");
  $("#start").value = String(S.start);
}

// ---------------------------------------------------------------- views

function scoresView() {
  const w = S.week, list = weekGames(w), open = list.filter(g => status(g) === "open").length;
  const seasonOpen = !state().complete || state().po.some(g => status(g) === "open") || !state().po.some(g => g.w === 22);
  const count = k => list.filter(g => status(g) === k).length;
  const bits = [count("real") && `${count("real")} real`, count("sim") && `${count("sim")} simulated`, open && `${open} to play`].filter(Boolean).join(", ");
  let body;
  if (!list.length) {
    const left = S.games.filter(g => !scoreOf(g)).length;
    body = `<p class="wait">${left ? `The playoff field is set once all 272 games are played. ${left} to go.` : "Finish the round before this one to set these matchups."}</p>`;
  } else {
    const on = new Set(list.flatMap(g => [g.a, g.h])), byes = w <= LAST ? [...S.teams.keys()].filter(t => !on.has(t)) : [];
    body = `<div class="tiles">${list.map(tile).join("")}</div>${byes.length ? `<p class="byes">On a bye: ${byes.map(t => esc(team(t).name)).join(", ")}</p>` : ""}`;
  }
  view.innerHTML = `<div class="head"><div><h1>${weekName(w)}</h1><p>${bits}</p></div><div class="row">
    ${open ? `<button class="go" data-act="week">Sim ${w <= LAST ? "Week " + w : "this round"}</button>` : ""}
    ${seasonOpen ? `<button class="ghost" data-act="rest">Sim through the Super Bowl</button>` : ""}</div></div>${champion()}${body}`;
}

function champion() {
  if (S.week !== 22) return "";
  const g = state().po.find(x => x.w === 22), w = g && winner(g);
  if (!w) return "";
  const r = state().table.teams.get(w), s = scoreOf(g);
  return `<div class="champ" style="${colors(w)}"><h1>${esc(full(w))}</h1><p>Your ${S.meta.season} champions, ${Math.max(...s)}-${Math.min(...s)} in the Super Bowl after a ${rec(r.all)} season</p></div>`;
}

function standingsView() {
  const { table } = state(), pc = v => v.toFixed(3).replace(/^0/, "");
  const block = d => `<section><h2>${d}</h2><div class="scroll"><table><thead><tr><th class="name">Team</th><th>W-L</th><th>Pct</th><th>PF</th><th>PA</th><th>Div</th><th>Conf</th><th>Streak</th></tr></thead><tbody>${table.divisions[d].map(t =>
    `<tr><td class="name"><span class="club" style="${colors(t.id)}">${esc(team(t.id).name)}${t.seed <= 7 && t.pf ? ` <span class="seed">${t.seed}</span>` : ""}</span></td><td><b>${rec(t.all)}</b></td><td>${pc(t.pct)}</td><td>${t.pf}</td><td>${t.pa}</td><td>${rec(t.dv)}</td><td>${rec(t.cf)}</td><td>${t.streak}</td></tr>`).join("")}</tbody></table></div></section>`;
  const n = S.games.filter(scoreOf).length;
  view.innerHTML = `<div class="head"><div><h1>Standings</h1><p>${n} of 272 games played. The green number is the team's playoff seed ${state().complete ? "" : "if the season ended here"}.</p></div></div>
    <div class="divs">${["East", "North", "South", "West"].flatMap(d => ["AFC " + d, "NFC " + d]).map(block).join("")}</div>`;
}

function playoffsView() {
  const st = state();
  if (!st.complete) {
    const pre = c => { const s = st.seeds[c]; return `<section><h2>${c}</h2><table><tbody>${s.slice(0, 7).map((id, i) => `<tr><td><span class="club" style="${colors(id)}">${i + 1}. ${esc(full(id))}</span></td><td>${rec(st.table.teams.get(id).all)}</td><td>${i ? `${i < 4 ? "hosts" : "at"} No. ${8 - i}` : "bye"}</td></tr>`).join("")}</tbody></table></section>`; };
    const left = S.games.filter(g => !scoreOf(g)).length;
    view.innerHTML = `<div class="head"><div><h1>Playoff picture</h1><p>If the season ended here. ${left} regular-season games left.</p></div><div class="row"><button class="go" data-act="rest">Sim through the Super Bowl</button></div></div><div class="divs">${pre("AFC")}${pre("NFC")}</div>`;
    return;
  }
  const sb = st.po.find(g => g.w === 22), done = sb && scoreOf(sb), next = ROUNDS.find(r => weekGames(r.w).some(g => status(g) === "open"));
  const wk = S.week;
  S.week = 22;
  const top = champion();
  S.week = wk;
  view.innerHTML = `<div class="head"><div><h1>Playoffs</h1><p>${done ? "Season complete." : `Next: ${next.name.toLowerCase().replace("super bowl", "the Super Bowl")}.`}</p></div><div class="row">${done ? "" : `<button class="go" data-act="round" data-w="${next.w}">Sim ${next.w === 22 ? "the Super Bowl" : "this round"}</button><button class="ghost" data-act="rest">Sim through the Super Bowl</button>`}</div></div>${top}
    <div class="rounds">${ROUNDS.map(r => `<section class="round"><h3>${r.name}</h3>${weekGames(r.w).map(tile).join("") || `<p class="soft">Waiting on earlier games</p>`}</section>`).join("")}</div>`;
}

function matchupView() {
  const p = S.picks, ids = [...S.teams.keys()].sort((x, y) => team(x).name.localeCompare(team(y).name, "en", { numeric: true })), latest = Math.min(LAST, S.meta.rosterWeek);
  p.a ||= S.games.find(g => !g.f)?.a ?? "BUF";
  p.h ||= S.games.find(g => !g.f)?.h ?? "KC";
  const pick = (k, label, cls) => {
    const id = p[k], wk = Math.min(p[k + "w"], latest), lu = S.lineups?.get(id + wk);
    return `<div class="half ${cls}" style="${colors(id)}"><div class="in"><h2>${esc(full(id))}</h2>
      <label>${label}<select id="pick-${k}">${ids.map(t => `<option value="${t}"${t === id ? " selected" : ""}>${esc(team(t).name)}</option>`).join("")}</select></label>
      <label>Lineup from<select id="pick-${k}w">${Array.from({ length: latest }, (_, i) => latest - i).map(w => `<option value="${w}"${w === wk ? " selected" : ""}>${w === latest ? `Latest (Week ${w})` : `Week ${w}`}</option>`).join("")}</select></label>
      <small>${lu ? `Quarterback: ${esc(S.players[lu.qb[0]][0])}` : ""}</small></div></div>`;
  };
  const g = { a: p.a, h: p.h, aw: Math.min(p.aw, latest), hw: Math.min(p.hw, latest), n: p.n ? 1 : 0, w: LAST };
  view.innerHTML = `<div class="head"><div><h1>Any matchup</h1><p>Pick two teams from any week. It won't touch your season.</p></div></div>
    <div class="full"><div class="pick">${pick("a", "Away team", "a")}${pick("h", "Home team", "h")}</div></div>
    <div class="mid-bar"><div><h3>${p.a === p.h ? "A team against itself" : esc(S.lineups ? favorite(g) : "")}</h3><label><input type="checkbox" id="pick-n"${p.n ? " checked" : ""}> Neutral field</label></div><button class="go" data-act="extra">Sim this game</button></div>
    ${S.extra.length ? `<h2>Recent matchups</h2><div class="tiles" style="margin-top:14px">${S.extra.map(tileExtra).join("")}</div>` : ""}`;
  if (!S.lineups) lineups().then(() => { if (route().tab === "matchup") matchupView(); });
}

function tileExtra(g) {
  const s = g.r.s;
  const side = (id, i, w) => `<div class="side${s[i] < s[1 - i] ? " lost" : ""}" style="${colors(id)}"><div><strong>${esc(team(id).name)}</strong><span>Week ${w} lineup</span></div><em>${s[i]}</em></div>`;
  return `<article class="tile"><a href="${gameHref(g)}">${side(g.a, 0, g.aw)}${side(g.h, 1, g.hw)}</a><footer><span><span class="tag sim">Simulated</span> Final${g.r.ot ? ", overtime" : ""}</span><a href="${gameHref(g)}">Box score</a></footer></article>`;
}

// ---------------------------------------------------------------- one game

function hero(g, s, label, real) {
  const lost = i => s && s[i] < s[1 - i] ? " lost" : "";
  const sub = id => g.x ? `Week ${id === "a" ? g.aw : g.hw} lineup` : g.po ? `No. ${state().table.teams.get(g[id]).seed} seed` : rec(state().record(g[id], Math.min(g.w, LAST), real));
  const half = (k, i) => {
    const name = `<div><small>${esc(team(g[k]).city)}</small><h2>${esc(team(g[k]).name)}</h2><small>${sub(k)}</small></div>`, pts = `<div class="pts">${s ? s[i] : ""}</div>`;
    return `<div class="half ${k}${lost(i)}" style="${colors(g[k])}"><div class="in">${i ? pts + name : name + pts}</div></div>`;
  };
  return `<div class="full"><div class="hero">${half("a", 0)}${half("h", 1)}<div class="mid"><span>${label}</span></div></div></div>`;
}

const rating = (c, a, y, td, i) => {
  const k = v => Math.min(2.375, Math.max(0, v));
  return a ? (k((c / a - .3) * 5) + k((y / a - 3) * .25) + k(td / a * 20) + k(2.375 - i / a * 25)) / 6 * 100 : 0;
};
const per = (y, n) => n ? (y / n).toFixed(1) : "0.0";
const num = v => v ? String(v) : "0";

// [title, key, headers, row -> cells, totals]
const SHEETS = [
  ["Passing", "pa", ["C/Att", "Yds", "TD", "Int", "Sacked", "Long", "Rate"], r => [`${r[1]}/${r[2]}`, r[3], r[4], r[5], r[6] ? `${r[6]}-${r[7]}` : "0", r[8], rating(r[1], r[2], r[3], r[4], r[5]).toFixed(1)]],
  ["Rushing", "ru", ["Car", "Yds", "Avg", "TD", "Long"], r => [r[1], r[2], per(r[2], r[1]), r[3], r[4]], [1, 2, 3]],
  ["Receiving", "rc", ["Rec", "Tgt", "Yds", "Avg", "TD", "Long"], r => [r[1], r[2], r[3], per(r[3], r[1]), r[4], r[5]], [1, 2, 3, 4]],
  ["Defense", "df", ["Tkl", "Solo", "Sack", "TFL", "PD", "Int", "FF", "FR", "TD"], r => [r[1], r[2], num(r[3]), r[4], r[6], r[7], r[9], r[10], r[11]], [1, 2, 3, 4, 6, 7, 9, 10, 11]],
  ["Kicking", "ki", ["FG", "Long", "XP", "Pts"], r => [`${r[1]}/${r[2]}`, r[3], `${r[4]}/${r[5]}`, r[1] * 3 + r[4]]],
  ["Punting", "pu", ["No", "Yds", "Avg", "Long", "In 20", "TB"], r => [r[1], r[2], per(r[2], r[1]), r[3], r[4], r[5]]],
  ["Kick returns", "kr", ["No", "Yds", "Avg", "Long", "TD"], r => [r[1], r[2], per(r[2], r[1]), r[3], r[4]]],
  ["Punt returns", "pr", ["No", "Yds", "Avg", "Long", "TD"], r => [r[1], r[2], per(r[2], r[1]), r[3], r[4]]],
  ["Fumbles", "fu", ["Fum", "Lost"], r => [r[1], r[2]]],
];

function sheet([title, key, heads, cells, sums], box, who) {
  const rows = box[key];
  if (!rows.length) return key === "fu" || key === "pr" || key === "kr" ? "" : `<div class="grp"><h3>${title}</h3><p class="soft">None</p></div>`;
  let foot = "";
  if (sums && rows.length > 1) {
    const t = rows[0].map((_, i) => i && sums.includes(i) ? rows.reduce((s, r) => s + r[i], 0) : 0);
    const c = cells(t).map((v, i) => heads[i] === "Long" ? "" : v);
    foot = `<tfoot><tr><td class="name">Team</td>${c.map(v => `<td>${v}</td>`).join("")}</tr></tfoot>`;
  }
  return `<div class="grp"><h3>${title}</h3><div class="scroll"><table><thead><tr><th class="name">Player</th>${heads.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => {
    const p = who(r[0]);
    return `<tr><td class="name">${esc(p[0])} <small>${esc(p[1])}</small></td>${cells(r).map(v => `<td${/^0(\.0|\/0)?$/.test(v) ? ` class="z"` : ""}>${v}</td>`).join("")}</tr>`;
  }).join("")}</tbody>${foot}</table></div></div>`;
}

function compare(g, A, H) {
  const a = A.tm, h = H.tm, yd = t => t[8] + t[9], fd = t => t[0] + t[1] + t[2], top = t => `${Math.floor(t[17] / 60)}:${String(t[17] % 60).padStart(2, "0")}`;
  const cmp = b => b.pa.reduce((s, r) => [s[0] + r[1], s[1] + r[2]], [0, 0]).join("/"), car = b => b.ru.reduce((s, r) => s + r[1], 0);
  const rows = [
    ["Total yards", yd(a), yd(h)], ["Yards per play", per(yd(a), a[7]), per(yd(h), h[7])], ["Net passing yards", a[8], h[8]], ["Completions", cmp(A), cmp(H)],
    ["Rushing yards", a[9], h[9]], ["Carries", car(A), car(H)], ["First downs", fd(a), fd(h)], ["Third downs", `${a[3]}/${a[4]}`, `${h[3]}/${h[4]}`],
    ["Fourth downs", `${a[5]}/${a[6]}`, `${h[5]}/${h[6]}`], ["Red zone touchdowns", `${a[15]}/${a[16]}`, `${h[15]}/${h[16]}`], ["Sacks allowed", a[10], h[10]],
    ["Turnovers", a[14], h[14]], ["Penalties", `${a[12]} for ${a[13]}`, `${h[12]} for ${h[13]}`], ["Possession", top(a), top(h), a[17], h[17]],
  ];
  return `<div class="versus">${rows.map(([n, x, y, bx, by]) => {
    const v = [bx ?? parseFloat(x), by ?? parseFloat(y)].map(z => Math.max(0, z || 0)), t = v[0] + v[1];
    return `<div class="r"><b>${x}</b><span>${n}</span><b>${y}</b><div class="bar">${t ? `<i class="edge" style="${colors(g.a)};width:${v[0] / t * 100}%"></i><i class="edge" style="${colors(g.h)};width:${v[1] / t * 100}%"></i>` : ""}</div></div>`;
  }).join("")}</div>`;
}

function boxView(g, r, who, real) {
  const ids = [g.a, g.h], qs = r.q.map((_, i) => i < 4 ? i + 1 : "OT");
  const chip = i => `<i style="${colors(ids[i])}">${ids[i]}</i>`;
  let last = 0;
  const scoring = r.sc.length ? `<ul class="score">${r.sc.map(([q, t, side, , text, a, h]) => {
    const head = q !== last ? `<li class="q" style="display:block">${q > 4 ? "Overtime" : ["", "First", "Second", "Third", "Fourth"][q] + " quarter"}</li>` : "";
    last = q;
    return `${head}<li>${chip(side)}<div>${esc(text)}<small>${t} left</small></div><b>${a}-${h}</b></li>`;
  }).join("")}</ul>` : `<p class="soft">No scoring.</p>`;
  const drives = r.dr.map(d => {
    const [o, q, t, from, n, y, secs, res, plays] = d, good = /Touchdown|Field goal/.test(res) && !/Missed|Opp/.test(res);
    const inner = `<summary>${chip(o)}<span class="${good ? "points" : ""}"><b>${esc(res)}</b></span><span class="soft">${n} play${n === 1 ? "" : "s"}, ${y} yards, ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}</span>${plays?.length ? `<span class="more"></span>` : "<span></span>"}</summary>`;
    return plays?.length
      ? `<details class="drive">${inner}<ul class="plays"><li><span>${q > 4 ? "OT" : "Q" + q} ${t}</span>Drive starts at ${esc(from)}</li>${plays.map(p => `<li><span>${esc(p[0])}, ${esc(p[1])}<br>at ${esc(p[2])}</span>${esc(p[3])}</li>`).join("")}</ul></details>`
      : `<details class="drive fixed">${inner}</details>`;
  }).join("");
  return `<div class="two block"><section><h2>Score by quarter</h2><div class="scroll"><table class="linescore"><thead><tr><th>Team</th>${qs.map(q => `<th>${q}</th>`).join("")}<th>Final</th></tr></thead><tbody>${ids.map((id, i) =>
      `<tr><td><span class="club" style="${colors(id)}">${esc(team(id).name)}</span></td>${r.q.map(x => `<td>${x[i]}</td>`).join("")}<td>${r.s[i]}</td></tr>`).join("")}</tbody></table></div>
      <h2 style="margin:28px 0 12px">Team stats</h2>${compare(g, r.a, r.h)}</section>
    <section><h2>How they scored</h2>${scoring}</section></div>
    <section class="block" id="box"><h2>Box score</h2><div class="two">${[[g.a, r.a], [g.h, r.h]].map(([id, b]) => `<div><div class="cap" style="${colors(id)}">${esc(full(id))}</div>${SHEETS.map(s => sheet(s, b, who)).join("")}</div>`).join("")}</div></section>
    <section class="block"><h2>Drives</h2>${real ? "" : `<p class="soft" style="margin-bottom:8px">Open a drive to see every play.</p>`}${drives}</section>`;
}

function lineupBlock(g, lu, who, past) {
  const col = (id, l) => {
    const li = ([p, i]) => `<li><span>${p}</span>${esc(who(i)[0])}</li>`, [n, men] = l.s;
    return `<div><div class="cap" style="${colors(id)}">${esc(full(id))}</div><h3>Offense</h3><ul class="men">${men.slice(0, n).map(li).join("")}</ul><h3 style="margin-top:18px">Defense</h3><ul class="men">${men.slice(n).map(li).join("")}</ul>
      ${l.o.length ? `<p class="out"><b>Out:</b> ${l.o.map(([i, s, why]) => `${esc(who(i)[0])} (${esc(s === "Reserve" ? "injured reserve or similar list" : why || s.toLowerCase()).toLowerCase()})`).join(", ").replaceAll("injured reserve or similar list", "reserve list")}</p>` : ""}</div>`;
  };
  return `<section class="block"><h2>Starting lineups</h2><p class="soft" style="margin-bottom:12px">${past}</p><div class="two">${col(g.a, lu[0])}${col(g.h, lu[1])}</div></section>`;
}

async function gameView(id) {
  const g = S.extra.find(x => x.id === id) ?? findGame(id);
  if (!g) { location.hash = "#scores"; return; }
  const mine = g.x ? g.r : sim(g), st = g.x ? "sim" : status(g), key = location.hash;
  const hasReal = !!g.b && !g.x, showReal = st === "real" || (hasReal && S.alt);
  const back = g.x ? `<a class="back" href="#matchup">Back to matchups</a>` : `<a class="back" href="#scores-${g.w}">Back to ${weekName(g.w)}</a>`;
  const where = [g.x ? (g.n ? "Neutral field" : `At ${full(g.h)}`) : dates(g) || (g.n ? "Neutral field" : ""), g.v].filter(Boolean).map(esc).join(", ");
  const seg = hasReal && mine ? `<div class="seg" role="group" aria-label="Which result to show"><button data-act="alt" data-v="0" aria-pressed="${!S.alt}">Your sim</button><button data-act="alt" data-v="1" aria-pressed="${S.alt}">Real game</button></div>` : "";
  const again = !showReal && mine ? `<button class="ghost" data-act="again" data-id="${esc(id)}">Sim again</button>` : "";
  const who = i => S.players[i];
  await lineups();
  if (location.hash !== key) return;
  const lu = [S.lineups.get(g.a + Math.min(g.aw ?? g.w, LAST)), S.lineups.get(g.h + Math.min(g.hw ?? g.w, LAST))];
  const note = g.w > S.meta.rosterWeek || g.po ? `Latest lineups, as of ${stamp(S.meta.fetched)}.` : g.f ? "Depth chart and inactives for that week." : `As of ${stamp(S.meta.fetched)}.`;

  if (showReal) {
    const label = `Real final${g.f[2] ? ", overtime" : ""}`;
    view.innerHTML = `${back}${hero(g, g.f, label, true)}<div class="under"><p class="soft">${where}</p>${seg}</div><div id="body"><p class="wait">Loading box score…</p></div>`;
    try {
      const b = (await boxes()).get(g.id);
      if (location.hash !== key) return;
      $("#body").innerHTML = (b ? boxView(g, { ...b, s: g.f }, who, true) : `<p class="wait">The score is in, but the full box score isn't published yet.</p>`) + lineupBlock(g, lu, who, note);
    } catch { $("#body").innerHTML = `<p class="wait">Could not load this box score. Reload the page to try again.</p>`; }
    return;
  }
  if (!mine) {
    const e = expected(g);
    view.innerHTML = `${back}${hero(g, null, esc(favorite(g)))}<div class="under"><div><h3>Expected score: ${esc(team(g.a).name)} ${e.pts[0].toFixed(0)}, ${esc(team(g.h).name)} ${e.pts[1].toFixed(0)}</h3><p class="soft">${where ? where + ". " : ""}${e.line ? "From this game's point spread and total." : "No line posted yet, so this comes from both teams' recent lines."}</p></div><button class="go" data-sim="${esc(g.id)}">Sim this game</button></div>${lineupBlock(g, lu, who, note)}`;
    return;
  }
  const own = i => mine.n[i];
  view.innerHTML = `${back}${hero(g, mine.s, `Simulated final${mine.ot ? ", overtime" : ""}`)}<div class="under"><p class="soft">${where}${hasReal ? `${where ? ". " : ""}Real result: ${esc(team(g.a).name)} ${g.f[0]}, ${esc(team(g.h).name)} ${g.f[1]}` : ""}</p><div class="row">${seg}${again}</div></div>${boxView(g, mine, own, false)}${lineupBlock(g, mine.lu, own, g.x ? `${team(g.a).name} from Week ${g.aw}, ${team(g.h).name} from Week ${g.hw}.` : note)}`;
}

// ---------------------------------------------------------------- routing and events

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith("game-")) return { tab: "game", id: h.slice(5).replaceAll("-", "_") };
  const m = /^scores-(\d+)$/.exec(h);
  if (m) S.week = Math.min(22, Math.max(1, +m[1]));
  return { tab: ["standings", "playoffs", "matchup"].includes(h) ? h : "scores" };
}

let lastHash = null;
async function draw() {
  const r = route();
  const on = r.tab !== "game" ? r.tab : r.id.startsWith("x") ? "matchup" : "scores";
  for (const a of document.querySelectorAll(".top nav a")) a.dataset.tab === on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  drawField(r.tab);
  const moved = lastHash !== null && lastHash !== location.hash;
  if (moved) S.alt = false;
  lastHash = location.hash;
  if (r.tab === "scores") scoresView();
  else if (r.tab === "standings") standingsView();
  else if (r.tab === "playoffs") playoffsView();
  else if (r.tab === "matchup") matchupView();
  else await gameView(r.id);
  if (moved && (r.tab !== "scores" || scrollY > 500)) scrollTo(0, 0);
}

let toastTimer;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 3600);
}

function confirmBox(title, text, yes) {
  const d = $("#ask");
  d.querySelector("h2").textContent = title;
  d.querySelector("p").textContent = text;
  d.querySelector("[value=yes]").textContent = yes;
  d.returnValue = "";
  d.showModal();
  return new Promise(ok => d.addEventListener("close", () => ok(d.returnValue === "yes"), { once: true }));
}

const currentWeek = () => S.start === "now" ? S.games.find(g => !g.f)?.w ?? LAST : S.start;
const saveSettings = () => save([["settings", { start: S.start, picks: S.picks }]]);

async function restart(start) {
  const n = S.results.size;
  if (n && !await confirmBox("Start a new season?", `This clears ${n} simulated game${n === 1 ? "" : "s"}. Real results are not affected.`, "Start new season")) {
    $("#start").value = String(S.start);
    return;
  }
  const keys = [...S.results.keys()].map(k => "g:" + k);
  S.results.clear();
  S.start = start;
  cache = null;
  await save([["settings", { start: S.start, picks: S.picks }]], keys);
  S.week = currentWeek();
  if (location.hash === `#scores-${S.week}`) draw(); else location.hash = `#scores-${S.week}`;
}

let busy = false;
async function act(button, job) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  try { await job(); } catch (e) { console.error(e); toast("That didn't finish. Reload the page and try again."); }
  busy = false;
}

document.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) {
    if (e.target.closest("details.fixed summary")) e.preventDefault();
    return;
  }
  if (b.dataset.week) { location.hash = `#scores-${b.dataset.week}`; return; }
  if (b.dataset.sim) return act(b, async () => { await runGames([findGame(b.dataset.sim)]); await draw(); });
  switch (b.dataset.act) {
    case "week": return act(b, async () => { const n = await simWeek(S.week); await draw(); toast(`${n} game${n === 1 ? "" : "s"} simulated`); });
    case "round": return act(b, async () => { await simWeek(+b.dataset.w); await draw(); });
    case "rest": return act(b, async () => { await simRest(); if (route().tab === "playoffs") await draw(); else location.hash = "#playoffs"; });
    case "again": return act(b, async () => {
      const x = S.extra.find(g => g.id === b.dataset.id);
      if (x) { await lineups(); x.r = play(x); await save([["extra", S.extra]]); } else await runGames([findGame(b.dataset.id)]);
      await draw();
      toast("Played again with a new result");
    });
    case "alt": S.alt = b.dataset.v === "1"; return draw();
    case "extra": return act(b, async () => {
      await lineups();
      const p = S.picks, latest = Math.min(LAST, S.meta.rosterWeek), g = { id: "x" + Date.now().toString(36), x: 1, a: p.a, h: p.h, aw: Math.min(p.aw, latest), hw: Math.min(p.hw, latest), n: p.n ? 1 : 0, w: LAST };
      g.r = play(g);
      S.extra = [g, ...S.extra].slice(0, MAX_EXTRA);
      await save([["extra", S.extra]]);
      location.hash = gameHref(g);
    });
  }
  if (b.id === "reset") restart(S.start);
});

document.addEventListener("change", e => {
  const id = e.target.id;
  if (id === "start") return restart(e.target.value === "now" ? "now" : +e.target.value);
  const m = /^pick-(a|h|aw|hw|n)$/.exec(id);
  if (!m) return;
  // "Latest" is stored as the last week so that it keeps meaning the latest.
  const wk = +e.target.value;
  S.picks[m[1]] = m[1] === "n" ? e.target.checked : m[1].endsWith("w") ? (wk === S.meta.rosterWeek ? LAST : wk) : e.target.value;
  saveSettings();
  matchupView();
  $("#" + id)?.focus();
});
addEventListener("hashchange", draw);

async function boot() {
  try {
    const [teams, games, players, meta] = await Promise.all(["teams", "games", "players", "meta"].map(json));
    for (const t of teams) S.teams.set(t.id, { ...t, ink: inkOn(t.c) });
    S.games = games;
    S.byId = new Map(games.map(g => [g.id, g]));
    S.players = players;
    S.meta = meta[0];
  } catch (e) {
    console.error(e);
    view.innerHTML = `<p class="wait">The season data didn't load. Reload the page to try again.</p>`;
    return;
  }
  await store.open();
  const kept = await store.load().catch(() => new Map());
  const set = kept.get("settings");
  if (set) { S.start = set.start; Object.assign(S.picks, set.picks); }
  S.extra = kept.get("extra") ?? [];
  for (const [k, v] of kept) if (k.startsWith("g:")) S.results.set(k.slice(2), v);
  prune();
  S.week = currentWeek();
  const next = [...Array(22)].map((_, i) => i + 1).find(w => weekGames(w).some(g => status(g) === "open"));
  if (S.results.size && next) S.week = next;
  $("#foot").innerHTML = `<p>Lineups, injuries and lines updated ${esc(stamp(S.meta.fetched))}. Games through this week use that week's real lineup and line; later ones use the latest available.</p><p>Simulated scores and stats are made up. Data comes from the open nflverse project. Not affiliated with the NFL.</p>`;
  drawStart();
  await draw();
  lineups().then(() => { if (route().tab === "scores") scoresView(); }).catch(() => {});
}
boot();
