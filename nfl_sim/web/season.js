// Standings, NFL tiebreakers and the playoff bracket.
// A result is {a, h, s: [away, home], w} for a finished regular-season game.

const pct = r => { const n = r[0] + r[1] + r[2]; return n ? (r[0] + r[2] / 2) / n : 0; };
const add = (r, mine, theirs) => { r[mine > theirs ? 0 : mine < theirs ? 1 : 2]++; };

export function standings(teams, results) {
  const T = new Map(teams.map(t => [t.id, {
    id: t.id, div: t.div, conf: t.div.slice(0, 3), all: [0, 0, 0], dv: [0, 0, 0], cf: [0, 0, 0], hm: [0, 0, 0], aw: [0, 0, 0],
    pf: 0, pa: 0, games: [], log: [],
  }]));
  for (const g of [...results].sort((x, y) => x.w - y.w)) {
    for (const [me, opp, i] of [[T.get(g.a), T.get(g.h), 0], [T.get(g.h), T.get(g.a), 1]]) {
      const m = g.s[i], o = g.s[1 - i];
      add(me.all, m, o);
      add(i ? me.hm : me.aw, m, o);
      if (me.div === opp.div) add(me.dv, m, o);
      if (me.conf === opp.conf) add(me.cf, m, o);
      me.pf += m;
      me.pa += o;
      me.games.push([opp.id, m, o]);
    }
  }
  const all = [...T.values()];
  for (const t of all) {
    t.pct = pct(t.all);
    const tot = [0, 0, 0], beat = [0, 0, 0];
    for (const [opp, m, o] of t.games) {
      const r = T.get(opp).all;
      for (let i = 0; i < 3; i++) { tot[i] += r[i]; if (m > o) beat[i] += r[i]; }
    }
    t.sos = pct(tot);
    t.sov = pct(beat);
    let n = 0, kind = "";
    for (const [, m, o] of [...t.games].reverse()) {
      const k = m > o ? "W" : m < o ? "L" : "T";
      if (!kind) kind = k;
      if (k !== kind) break;
      n++;
    }
    t.streak = kind ? kind + n : "";
  }
  // Combined ranking in points scored and allowed, a late tiebreaker.
  for (const c of ["AFC", "NFC"]) {
    const pool = all.filter(t => t.conf === c);
    for (const t of pool) t.rkc = 2 + pool.filter(u => u.pf > t.pf).length + pool.filter(u => u.pa < t.pa).length;
  }
  for (const t of all) t.rka = 2 + all.filter(u => u.pf > t.pf).length + all.filter(u => u.pa < t.pa).length;

  const divisions = {};
  for (const t of all) (divisions[t.div] ??= []).push(t);
  for (const d in divisions) divisions[d] = order(divisions[d], bestInDivision);
  const seeds = {};
  for (const c of ["AFC", "NFC"]) {
    const divs = Object.keys(divisions).filter(d => d.startsWith(c));
    const winners = order(divs.map(d => divisions[d][0]), bestWildCard);
    // Lower finishers wait behind the team above them in their own division.
    const queue = divs.map(d => divisions[d].slice(1)), rest = [];
    while (queue.some(q => q.length)) {
      const heads = queue.filter(q => q.length).map(q => q[0]);
      const b = pickBest(heads, bestWildCard);
      rest.push(b);
      queue.find(q => q[0] === b).shift();
    }
    seeds[c] = [...winners, ...rest];
    seeds[c].forEach((t, i) => { t.seed = i + 1; });
  }
  return { teams: T, divisions, seeds };
}

function pickBest(pool, tiebreak) {
  const top = Math.max(...pool.map(t => t.pct)), tied = pool.filter(t => Math.abs(t.pct - top) < 1e-9);
  return tied.length > 1 ? tiebreak(tied) : tied[0];
}

function order(pool, tiebreak) {
  const left = [...pool], out = [];
  while (left.length) {
    const b = pickBest(left, tiebreak);
    out.push(b);
    left.splice(left.indexOf(b), 1);
  }
  return out;
}

const versus = (t, ids) => {
  const r = [0, 0, 0];
  for (const [opp, m, o] of t.games) if (ids.has(opp)) add(r, m, o);
  return r;
};
const played = r => r[0] + r[1] + r[2];
const others = (t, group) => new Set(group.filter(u => u !== t).map(u => u.id));

function common(group) {
  const sets = group.map(t => new Set(t.games.map(g => g[0])));
  return new Set([...sets[0]].filter(id => sets.every(s => s.has(id))));
}

// Keep the teams with the best value; null means the step does not apply.
function best(group, value) {
  const v = group.map(value);
  if (v.some(x => x === null)) return group;
  const top = Math.max(...v);
  return group.filter((_, i) => Math.abs(v[i] - top) < 1e-9);
}

function run(group, steps, again) {
  for (const step of steps) {
    const kept = step(group);
    if (kept.length === 1) return kept[0];
    if (kept.length < group.length) return again(kept);      // fewer teams left: start over
  }
  return [...group].sort((a, b) => a.id < b.id ? -1 : 1)[0];     // stands in for the coin toss
}

const byCommon = min => g => {
  const ids = common(g);
  return best(g, t => { const r = versus(t, ids); return played(r) >= Math.max(min, 1) ? pct(r) : null; });
};
const lateSteps = [
  g => best(g, t => t.sov), g => best(g, t => t.sos), g => best(g, t => -t.rkc), g => best(g, t => -t.rka),
];
const netCommon = g => {
  const ids = common(g);
  return best(g, t => t.games.reduce((s, [o, m, x]) => s + (ids.has(o) ? m - x : 0), 0));
};
const net = g => best(g, t => t.pf - t.pa);

function bestInDivision(group) {
  return run(group, [
    g => best(g, t => { const r = versus(t, others(t, g)); return played(r) ? pct(r) : null; }),
    g => best(g, t => pct(t.dv)), byCommon(1), g => best(g, t => pct(t.cf)), ...lateSteps, netCommon, net,
  ], bestInDivision);
}

function bestWildCard(group) {
  const divs = new Set(group.map(t => t.div));
  if (divs.size === 1) return bestInDivision(group);
  if (divs.size < group.length) {
    // Only the best team from each division stays in the comparison.
    return bestWildCard([...divs].map(d => { const g = group.filter(t => t.div === d); return g.length > 1 ? bestInDivision(g) : g[0]; }));
  }
  const headToHead = g => {
    if (g.length === 2) return best(g, t => { const r = versus(t, others(t, g)); return played(r) ? pct(r) : null; });
    // Three or more: only a sweep counts.
    const rec = g.map(t => { const o = others(t, g), r = versus(t, o); return { all: [...o].every(id => t.games.some(x => x[0] === id)), r }; });
    const won = g.filter((_, i) => rec[i].all && rec[i].r[1] === 0 && rec[i].r[2] === 0);
    if (won.length === 1) return won;
    const lost = g.filter((_, i) => rec[i].all && rec[i].r[0] === 0 && rec[i].r[2] === 0);
    return lost.length === 1 ? g.filter(t => t !== lost[0]) : g;
  };
  return run(group, [headToHead, g => best(g, t => pct(t.cf)), byCommon(4), ...lateSteps, net], bestWildCard);
}

// ---------------------------------------------------------------- playoffs

export const ROUNDS = [
  { w: 19, key: "WC", name: "Wild card", short: "Wild card" },
  { w: 20, key: "DIV", name: "Divisional round", short: "Div. round" },
  { w: 21, key: "CON", name: "Conference championships", short: "Conf. title" },
  { w: 22, key: "SB", name: "Super Bowl", short: "Super Bowl" },
];

/**
 * Playoff games known so far. seeds: {AFC: [ids...], NFC: [ids...]};
 * winner(id) returns the winning team of a game id, or null.
 */
export function bracket(season, seeds, winner) {
  const games = [], make = (w, key, conf, a, h, n) => {
    const g = { id: `${season}_${key}_${a}_${h}`, w, a, h, conf, n: n ? 1 : 0, po: 1 };
    games.push(g);
    return g;
  };
  const champs = [];
  for (const c of ["AFC", "NFC"]) {
    const s = seeds[c], at = id => s.indexOf(id);
    const wc = [[6, 1], [5, 2], [4, 3]].map(([a, h]) => make(19, "WC", c, s[a], s[h]));
    const w1 = wc.map(g => winner(g.id));
    if (w1.some(x => !x)) continue;
    const left = [s[0], ...w1].sort((x, y) => at(x) - at(y));
    const dv = [make(20, "DIV", c, left[3], left[0]), make(20, "DIV", c, left[2], left[1])];
    const w2 = dv.map(g => winner(g.id));
    if (w2.some(x => !x)) continue;
    w2.sort((x, y) => at(x) - at(y));
    const cc = make(21, "CON", c, w2[1], w2[0]);
    const champ = winner(cc.id);
    if (champ) champs.push(champ);
  }
  if (champs.length === 2) make(22, "SB", "", champs[0], champs[1], true);
  return games;
}
