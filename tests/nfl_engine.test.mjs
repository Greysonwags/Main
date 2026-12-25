// Every simulated game must add up, and scores must follow the lines.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, solveEdges } from "../nfl_sim/web/engine.js";

const lineups = JSON.parse(readFileSync(new URL("./nfl_lineups.json", import.meta.url)));
const pairs = lineups.flatMap((a, i) => lineups.filter((_, j) => j !== i).map(h => [a, h]));
const col = (rows, i) => rows.reduce((s, r) => s + r[i], 0);
const lines = [[24, 21], [13, 30], [31, 27], [17, 17], [20, 26.5]];

test("box scores add up in 3,000 games", () => {
  for (let n = 0; n < 3000; n++) {
    const [a, h] = pairs[n % pairs.length], pts = lines[n % lines.length], playoff = n % 4 === 0;
    const r = simulate(a, h, solveEdges(a, h, ...pts), { seed: n * 7 + 1, playoff });
    const at = `game ${n}`, [s0, s1] = r.s;
    assert.deepEqual([col(r.q, 0), col(r.q, 1)], [s0, s1], `${at}: quarters`);
    if (r.sc.length) assert.deepEqual(r.sc.at(-1).slice(5), [s0, s1], `${at}: scoring summary`);
    if (playoff) assert.notEqual(s0, s1, `${at}: playoff tie`);
    if (r.ot) assert.equal(col(r.q.slice(0, 4), 0), col(r.q.slice(0, 4), 1), `${at}: overtime without a tie`);
    let prev = [0, 0];
    for (const x of r.sc) { assert.ok(x[5] >= prev[0] && x[6] >= prev[1], `${at}: score went down`); prev = x.slice(5); }
    for (const [i, [me, opp]] of [[r.a, r.h], [r.h, r.a]].entries()) {
      const [fdr, fdp, , c3, a3, c4, a4, plays, net, rush, sacks, sackYds, , , to, rzTd, rz] = me.tm;
      assert.equal(col(me.pa, 1), col(me.rc, 1), `${at}: completions and catches`);
      assert.equal(col(me.pa, 3), col(me.rc, 3), `${at}: passing and receiving yards`);
      assert.equal(col(me.pa, 4), col(me.rc, 4), `${at}: passing and receiving touchdowns`);
      assert.equal(net, col(me.pa, 3) - sackYds, `${at}: net passing`);
      assert.equal(rush, col(me.ru, 2), `${at}: rushing`);
      assert.equal(plays, col(me.pa, 2) + sacks + col(me.ru, 1), `${at}: play count`);
      assert.equal(sacks, col(opp.df, 3), `${at}: sacks`);
      assert.equal(col(me.pa, 5), col(opp.df, 7), `${at}: interceptions`);
      assert.equal(col(me.fu, 2), col(opp.df, 10), `${at}: fumbles lost and recovered`);
      assert.equal(to, col(me.pa, 5) + col(me.fu, 2), `${at}: turnovers`);
      assert.ok(c3 <= a3 && c4 <= a4 && rzTd <= rz, `${at}: rates over 100%`);
      assert.ok(fdr + fdp <= plays, `${at}: first downs`);
      const td = r.sc.filter(x => x[2] === i && x[3] === "TD"), two = td.filter(x => / for two\)/.test(x[4])).length;
      const safeties = r.sc.filter(x => x[2] === i && x[3] === "SF").length;
      assert.equal(r.s[i], td.length * 6 + two * 2 + col(me.ki, 4) + col(me.ki, 1) * 3 + safeties * 2, `${at}: points`);
      const made = col(me.pa, 4) + col(me.ru, 3) + col(me.df, 11) + col(me.kr, 4) + col(me.pr, 4);
      assert.equal(td.length, made, `${at}: touchdowns by category`);
      for (const p of me.df) assert.ok(p[2] <= p[1], `${at}: solo tackles above total`);
    }
    const clock = r.a.tm[17] + r.h.tm[17];
    assert.ok(clock > 3300 && (r.ot || clock <= 3602), `${at}: possession adds to ${clock}s`);
  }
});

test("average scores land on the expected ones", () => {
  for (const [k, pts] of lines.entries()) {
    const [a, h] = pairs[k * 5 % pairs.length], e = solveEdges(a, h, ...pts), N = 5000;
    let x = 0, y = 0;
    for (let n = 0; n < N; n++) { const r = simulate(a, h, e, { seed: n * 31 + k, points: true, log: false }); x += r.s[0]; y += r.s[1]; }
    assert.ok(Math.abs(x / N - pts[0]) < 1.5, `${a.t}: ${x / N} vs ${pts[0]}`);
    assert.ok(Math.abs(y / N - pts[1]) < 1.5, `${h.t}: ${y / N} vs ${pts[1]}`);
  }
});

test("a seed always gives the same game", () => {
  const [a, h] = pairs[0], e = solveEdges(a, h, 24, 21);
  assert.deepEqual(simulate(a, h, e, { seed: 5 }), simulate(a, h, e, { seed: 5 }));
  assert.notDeepEqual(simulate(a, h, e, { seed: 5 }).dr, simulate(a, h, e, { seed: 6 }).dr);
});
