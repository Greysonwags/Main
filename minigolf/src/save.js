/* Progress kept in this browser. Everything still works if storage is blocked;
 * it just forgets when the page closes. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const KEY = 'loopy-links-1';

  const fresh = () => ({
    v: 1,
    settings: { sound: 0.8, music: 0.5, quality: 'auto', sens: 1, shake: true },
    purse: 0, skins: ['classic'], trails: ['chalk'], skin: 'classic', trail: 'chalk', tint: '#ffffff', name: 'You',
    holes: {}, // id -> { best, coins: bitmask }
    rounds: {}, // course key -> best total
    stats: { strokes: 0, holes: 0, aces: 0, coins: 0, splashes: 0, deep: 0, wins: 0, putts: 0 },
    daily: {}, // date -> best total
    done: [], // achievement ids
    resume: null, seen: {},
  });

  const ACHIEVEMENTS = [
    { id: 'first', name: 'On the board', text: 'Finish a hole', test: (s) => s.stats.holes >= 1 },
    { id: 'ace', name: 'Hole in one', text: 'Sink a tee shot', test: (s) => s.stats.aces >= 1 },
    { id: 'ace5', name: 'Sharpshooter', text: 'Make five holes-in-one', test: (s) => s.stats.aces >= 5 },
    { id: 'meadow', name: 'Clover picker', text: 'Finish Clover Hollow', test: (s) => 'w0' in s.rounds },
    { id: 'cove', name: 'Sea legs', text: 'Finish Cinder Cove', test: (s) => 'w1' in s.rounds },
    { id: 'orbit', name: 'Escape velocity', text: 'Finish Neon Orbit', test: (s) => 'w2' in s.rounds },
    { id: 'all', name: 'Full round', text: 'Finish all eighteen in one go', test: (s) => 'all' in s.rounds },
    { id: 'under', name: 'In the red', text: 'Finish any course under par', test: (s) => Object.entries(s.rounds).some(([k, v]) => v < MG.coursePar(k)) },
    { id: 'coins', name: 'Loose change', text: 'Pick up 25 coins', test: (s) => s.stats.coins >= 25 },
    { id: 'rich', name: 'Treasure map', text: 'Find every coin on the tour', test: (s) => MG.HOLES.every((h) => s.holes[h.id] && s.holes[h.id].coins === 7) },
    { id: 'swim', name: 'Lost and found', text: 'Lose ten balls to hazards', test: (s) => s.stats.splashes >= 10 },
    { id: 'deep5', name: 'Survivor', text: 'Clear five Gauntlet holes in one run', test: (s) => s.stats.deep >= 5 },
    { id: 'deep12', name: 'Unshakeable', text: 'Clear twelve Gauntlet holes in one run', test: (s) => s.stats.deep >= 12 },
    { id: 'daily', name: 'Regular', text: 'Play three daily rounds', test: (s) => Object.keys(s.daily).length >= 3 },
    { id: 'win', name: 'Beat the bots', text: 'Win a round against a computer player', test: (s) => s.stats.wins >= 1 },
    { id: 'stars', name: 'Constellation', text: 'Earn all 54 stars', test: (s) => MG.countStars(s) >= 54 },
  ];

  /** Par for a course key: w0..w2 or all. */
  MG.coursePar = (key) => MG.HOLES.filter((h) => key === 'all' || 'w' + h.world === key).reduce((a, h) => a + h.par, 0);
  MG.starsFor = (strokes, par) => (strokes <= Math.max(1, par - 1) ? 3 : strokes <= par ? 2 : 1);
  MG.countStars = (s, world) => MG.HOLES.reduce((a, h) => a + (s.holes[h.id] && s.holes[h.id].best && (world === undefined || h.world === world) ? MG.starsFor(s.holes[h.id].best, h.par) : 0), 0);

  class Save {
    constructor() {
      this.data = fresh();
      try {
        const raw = JSON.parse(root.localStorage.getItem(KEY));
        if (raw && raw.v === 1) {
          const d = this.data;
          for (const k of Object.keys(d)) if (raw[k] !== undefined) d[k] = d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) ? Object.assign(d[k], raw[k]) : raw[k];
        }
      } catch (e) { /* private mode or a damaged entry: start fresh */ }
    }
    write() { try { root.localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage unavailable */ } }
    reset() { const s = this.data.settings; this.data = fresh(); this.data.settings = s; this.write(); }

    stat(name) {
      const d = this.data;
      if (name === 'worlds') return ['w0', 'w1', 'w2'].filter((k) => k in d.rounds).length;
      if (name === 'stars') return MG.countStars(d);
      return d.stats[name] || 0;
    }
    /** A finished tour hole. Returns { stars, best: true if it is a new record }. */
    hole(id, strokes, par, coinBits) {
      const h = this.data.holes[id] || (this.data.holes[id] = { best: 0, coins: 0 }), better = !h.best || strokes < h.best;
      if (better) h.best = strokes;
      h.coins |= coinBits;
      return { stars: MG.starsFor(strokes, par), best: better };
    }
    round(key, total) { if (!(key in this.data.rounds) || total < this.data.rounds[key]) { this.data.rounds[key] = total; return true; } return false; }
    /** Newly met achievements since the last call. */
    check() {
      const got = ACHIEVEMENTS.filter((a) => !this.data.done.includes(a.id) && a.test(this.data));
      for (const a of got) { this.data.done.push(a.id); this.data.purse += 5; }
      if (got.length) this.write();
      return got;
    }
    canBuy(item) { return !item.unlock || this.stat(item.unlock.stat) >= item.unlock.n; }
  }

  MG.Save = Save; MG.ACHIEVEMENTS = ACHIEVEMENTS;
})(typeof window !== 'undefined' ? window : globalThis);
