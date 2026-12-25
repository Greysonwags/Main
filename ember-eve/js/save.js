// Progress lives in this browser only. Everything still works if storage is refused.
(function (EE) {
  const KEY = 'ember-eve-1';
  const fresh = () => ({ v: 1, coins: 0, hearth: {}, heroes: ['wick'], hero: 'wick', frost: 0, frostMax: 0, best: {}, runs: 0, wins: 0, kills: {}, deeds: [], hints: {}, set: { music: 0.7, sfx: 0.8, shake: true, numbers: true, calm: false, auto: false } });
  const S = (EE.save = fresh());
  let old = null;
  try { old = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* no storage here */ }
  if (old && typeof old === 'object') { for (const k in S) if (k !== 'set' && old[k] !== undefined && typeof old[k] === typeof S[k] && old[k] !== null) S[k] = old[k]; for (const k in S.set) if (old.set && typeof old.set[k] === typeof S.set[k]) S.set[k] = old.set[k]; }
  else if (globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { S.set.calm = true; S.set.shake = false; }
  if (!EE.data.heroes[S.hero] || !S.heroes.includes(S.hero)) S.hero = 'wick';
  S.frostMax = EE.clamp(S.frostMax | 0, 0, 5); S.frost = EE.clamp(S.frost | 0, 0, S.frostMax);
  EE.write = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { return false; } };
  EE.wipe = () => { const set = S.set; for (const k in S) delete S[k]; Object.assign(S, fresh()); S.set = set; EE.write(); };

  // Pays out a finished night. Safe to call twice for one night (dawn, then a later fall).
  EE.bank = (sim) => {
    const D = EE.data, r = sim.result(), was = sim.banked || { coins: 0, killBy: {} }, out = { r, deeds: [], unlock: [], pay: 0 };
    S.coins += r.coins - was.coins;
    for (const k in r.killBy) S.kills[k] = (S.kills[k] || 0) + r.killBy[k] - (was.killBy[k] || 0);
    if (!sim.banked) S.runs++;
    if (r.won && !was.won) { S.wins++; if (r.frost >= S.frostMax && S.frostMax < 5) { S.frostMax = r.frost + 1; out.unlock.push({ icon: 'icicle', text: `Colder nights: you can now set the frost to ${D.frost[S.frostMax].name}` }); } }
    if (r.time > (S.best[r.hero] || 0)) { out.best = !!S.best[r.hero]; S.best[r.hero] = Math.floor(r.time); }
    if (r.bosses.includes('cat') && !S.heroes.includes('kit')) { S.heroes.push('kit'); out.unlock.push({ icon: 'kit_f0', text: 'Kit the stray will walk with you' }); }
    for (const d of D.deeds) if (!S.deeds.includes(d.id) && d.run(r) >= d.goal) { S.deeds.push(d.id); S.coins += d.pay; out.pay += d.pay; out.deeds.push(d); }
    sim.banked = { coins: r.coins, killBy: { ...r.killBy }, won: r.won };
    EE.write();
    return out;
  };
})(globalThis.EE = globalThis.EE || {});
