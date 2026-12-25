// Plays whole nights without a screen and prints how they went.
//   node tests/balance.js [runs per hero] [frost] [hero]   (LOG=1 adds minute marks, VIEW=290x581 plays on a phone-shaped view,
//   META='{"might":5}' starts with hearth upgrades)
for (const f of ['util', 'data', 'world', 'sim']) require('../js/' + f + '.js');
const EE = globalThis.EE, runs = +process.argv[2] || 3, frost = +process.argv[3] || 0;
function play(hero, seed, skill, hearth) {
  const s = new EE.Sim({ hero, seed, frost, hearth }), mem = {}, R = EE.rng(seed + 5), log = [];
  if (process.env.VIEW) { const [hw, hh] = process.env.VIEW.split('x').map(Number); s.view = { hw, hh }; }
  let inp = { x: 0, y: 0 }, mark = 0, worst = 0;
  for (let i = 0; i < 60 * 60 * 16 && !s.over && !(s.won && s.dawn >= 1); i++) {
    if (i % (skill || 6) === 0) inp = EE.autopilot(s, mem);
    s.step(1 / 60, inp); inp.dash = false;
    s.ev.length = 0;
    worst = Math.max(worst, s.foes.length);
    while (s.pending) { s.pending--; const o = s.options(3); o.sort((a, b) => score(s, b) - score(s, a)); s.take(R() < 0.75 ? o[0] : o[Math.floor(R() * 3)] || o[0]); }
    while (s.gifts.length) { s.gifts.pop(); s.openGift(); }
    for (const v of [s.p.x, s.p.y, s.p.hp, s.xp]) if (!Number.isFinite(v)) throw new Error('NaN at ' + s.time);
    if (s.time >= mark) { log.push(`${Math.round(mark / 60)}m L${s.level} hp${Math.round(s.p.hp)} f${s.foes.length} k${s.kills}`); mark += 60; }
  }
  return { s, log, worst };
}
const score = EE.autoScore;
module.exports = { play };
if (require.main === module) {
  const t0 = Date.now(); const agg = {};
  for (const hero of process.argv[4] ? [process.argv[4]] : Object.keys(EE.data.heroes)) for (let r = 0; r < runs; r++) {
    const { s, log, worst } = play(hero, 100 + r * 17 + hero.length, 6, process.env.META ? JSON.parse(process.env.META) : {});
    const q = s.result();
    console.log(`${hero.padEnd(6)} ${q.won ? 'DAWN' : 'fell'} ${EE.fmtTime(q.time)} L${q.level} kills ${q.kills} coins ${q.coins} braz ${q.braziers} evo ${q.evolved} peak ${worst} bosses ${q.bosses.join('+') || '-'} ${(s.fights || []).join('/')}s | ${s.weapons.map((w) => w.id + w.lvl).join(' ')}`);
    if (process.env.LOG) console.log('   ' + log.join(' · '));
    for (const w of s.weapons) { const a = (agg[w.id] = agg[w.id] || { n: 0, share: 0 }); const tot = Object.values(q.tally).reduce((x, y) => x + y, 0); a.n++; a.share += q.tally[w.id] / tot || 0; }
  }
  console.log('damage share by weapon:', Object.entries(agg).map(([k, v]) => `${k} ${(100 * v.share / v.n).toFixed(0)}% (${v.n})`).join('  '));
  console.log('wall', ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
