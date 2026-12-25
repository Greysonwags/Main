/* node tests/run.js
 * Checks the physics rules, the eighteen holes and the hole generator without
 * a browser. The slow part, solving every hole, is shared between threads. */
'use strict';
const { Worker, isMainThread, parentPort } = require('worker_threads');
const os = require('os');
const MG = require('./load.js');
const { World, Geom: G, Solver, HOLES } = MG;

const near = (a, b, e, what) => { if (Math.abs(a - b) > e) throw new Error(`${what}: expected about ${b}, got ${a}`); };
const is = (c, what) => { if (!c) throw new Error(what); };
/** A plain strip, with whatever a test adds to it. */
const strip = (o) => Object.assign(MG.hole(Object.assign({ name: 'Test', theme: 'meadow', world: 0, par: 3, tee: [0, 0], cup: [0, -18], floors: [{ add: [G.rect(0, -9, 4, 22)] }], route: [[0, 0], [0, -18]] }, o)));
const shoot = (hole, angle, speed, mods, maxTime) => {
  const w = new World(hole, mods), S = w.newState(), b = w.newBall(w.tee.x, w.tee.z, w.tee.y), ev = [];
  S.balls.push(b); w.strike(S, b, angle, speed);
  return { how: w.settle(S, 0, maxTime || 20, ev), b, w, S, ev };
};

const checks = {
  'a putt rolls straight and stops': () => { const r = shoot(strip(), 0, 6); is(r.how === 'rest', r.how); near(r.b.x, 0, 1e-6, 'sideways drift'); is(r.b.z < -3 && r.b.z > -16, 'stopped at ' + r.b.z); },
  'harder putts go further': () => { const z = [3, 5, 7].map((v) => shoot(strip(), 0, v).b.z); is(z[0] > z[1] && z[1] > z[2], z.join()); },
  'the same putt always ends in the same place': () => { const a = shoot(HOLES[12], 0.02, 17).b, b = shoot(HOLES[12], 0.02, 17).b; is(a.x === b.x && a.z === b.z, 'runs differ'); },
  'walls reflect the ball and take some speed': () => { const r = shoot(strip(), Math.PI / 4, 9), hit = r.ev.find((e) => e.type === 'wall'); is(hit, 'no wall hit'); is(Math.abs(r.b.x) < 2, 'left the strip'); },
  'a slow ball drops, a fast one jumps the cup': () => { const near2 = strip({ cup: [0, -3], route: [[0, 0], [0, -3]] }); is(shoot(near2, 0, 4.4).how === 'holed', 'slow ball stayed out'); const ev = shoot(near2, 0, 17).ev, i = ev.findIndex((e) => e.type === 'hole'); is(i < 0 || ev.slice(0, i).some((e) => e.type === 'wall'), 'fast ball dropped on the first pass'); },
  'water counts as out and the ball comes back': () => { const r = shoot(strip({ parts: [MG.Parts.water(G.rect(0, -6, 4, 2))] }), 0, 9); is(r.how === 'out', r.how); r.w.restore(r.S, r.b); near(r.b.z, 0, 0.05, 'ball returned'); },
  'sand slows the ball': () => { const a = shoot(strip(), 0, 7).b.z, b = shoot(strip({ parts: [MG.Parts.sand(G.rect(0, -5, 4, 3))] }), 0, 7).b.z; is(b > a + 1, `${a} and ${b}`); },
  'balls push each other': () => { const w = new World(strip()), S = w.newState(), a = w.newBall(0, 0, 0), b = w.newBall(0, -2, 0); S.balls.push(a, b); w.strike(S, a, 0, 6); w.settle(S, 0, 20); is(b.z < -3, 'second ball at ' + b.z); },
  'the wide cup perk catches more': () => { const h = strip({ cup: [0.42, -3], route: [[0, 0], [0.42, -3]] }); is(shoot(h, 0, 4).how !== 'holed' && shoot(h, 0, 4, { cup: 1.5 }).how === 'holed', 'no difference'); },
  'phase shift passes through moving things only': () => { const h = strip({ parts: [MG.Parts.slider(0, -4, 3, 0.5, [0.1, 0], 3)] }); is(shoot(h, 0, 6).ev.some((e) => e.type === 'body'), 'slider missed'); is(!shoot(h, 0, 6, { ghost: true }).ev.some((e) => e.type === 'body'), 'slider still solid'); },
  'every hole has a name, par, tip, three coins and a cup on the floor': () => {
    is(HOLES.length === 18, HOLES.length + ' holes');
    for (const h of HOLES) { const w = new World(h); is(h.name && h.tip && h.par >= 2 && h.coins.length === 3, h.name + ' is incomplete'); is(w.cup.floor >= 0 && G.edgeDistance(w.floors[w.cup.floor].poly, w.cup.x, w.cup.z) > 0.6, h.name + ': cup too close to an edge'); }
  },
  'every pad lies on the platform it belongs to': () => {
    const area = (m) => m.reduce((a, p) => a + p.reduce((s, r, i) => { let t = 0; for (let k = 0; k < r.length - 1; k++) t += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1]; return s + (i ? -1 : 1) * Math.abs(t / 2); }, 0), 0);
    for (const h of HOLES) { const w = new World(h); for (const z of w.pads) is(area(G.intersect(z.poly, w.floors[z.floor].poly)) > area(z.poly) * 0.6, `${h.name}: ${z.k} belongs to platform ${z.floor} but lies elsewhere`); }
  },
  'the generator repeats itself for the same seed': () => { const a = Solver.run(MG.Gen.make(4242, 5, 'cove')), b = Solver.run(MG.Gen.make(4242, 5, 'cove')); is(JSON.stringify(a) === JSON.stringify(b), 'holes differ'); },
};
const solveHole = (i) => { const h = HOLES[i], s = Solver.run(Solver.solve(new World(h), { maxStrokes: h.par, tries: 110, width: 6 })); is(s, `${h.name} has no solution within par ${h.par}`); return `${h.name} can be finished in ${s.strokes}, par ${h.par}`; };
const makeHole = (k) => { const theme = ['meadow', 'cove', 'orbit'][k % 3], h = Solver.run(MG.Gen.make(900 + k * 77, k, theme)); is(String(h.id)[0] === 'g', 'generator gave up'); is(h.solved <= h.par + 1, 'too hard'); return `generated hole ${k + 1}, ${h.name}, can be finished in ${h.solved}, par ${h.par}`; };

if (isMainThread) {
  const jobs = [...Object.keys(checks).map((k) => ['check', k]), ...[16, 9, 17, 14, 13, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15].map((i) => ['solve', i]), ...Array.from({ length: 12 }, (_, k) => ['make', k])];
  const total = jobs.length, t0 = Date.now(); let failed = 0, left = Math.min(total, Math.max(1, os.cpus().length));
  for (let n = left; n > 0; n--) {
    const w = new Worker(__filename), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); if (!--left) { console.log(`\n${total - failed} of ${total} passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`); process.exitCode = failed ? 1 : 0; } } };
    w.on('message', (m) => { if (m.text) { if (!m.ok) failed++; console.log((m.ok ? 'ok    ' : 'FAIL  ') + m.text); } next(); });
  }
} else {
  parentPort.on('message', ([kind, k]) => {
    try { const text = kind === 'check' ? (checks[k](), k) : kind === 'solve' ? solveHole(k) : makeHole(k); parentPort.postMessage({ ok: true, text }); } catch (e) { parentPort.postMessage({ ok: false, text: (kind === 'check' ? k + ': ' : '') + e.message }); }
  });
  parentPort.postMessage({});
}
