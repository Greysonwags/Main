// Standings and seeding against the real 2020-2025 seasons (results and
// final places from nflverse, stored in nfl_seasons.json).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { standings, bracket } from "../nfl_sim/web/season.js";

const DIVS = {
  "AFC East": "BUF MIA NE NYJ", "AFC North": "BAL CIN CLE PIT", "AFC South": "HOU IND JAX TEN", "AFC West": "DEN KC LV LAC",
  "NFC East": "DAL NYG PHI WAS", "NFC North": "CHI DET GB MIN", "NFC South": "ATL CAR NO TB", "NFC West": "ARI LA SEA SF",
};
const teams = Object.entries(DIVS).flatMap(([div, ids]) => ids.split(" ").map(id => ({ id, div })));

const seasons = JSON.parse(readFileSync(new URL("./nfl_seasons.json", import.meta.url)));

for (const { season, games, teams: real } of seasons) {
  test(`${season}: records, division places and seeds match`, () => {
    const res = games.map(g => { const [a, h, w, x, y] = g.split(" "); return { a, h, w: +w, s: [+x, +y] }; });
    const st = standings(teams, res);
    for (const [id, [w, l, t, place, seed]] of Object.entries(real)) {
      const got = st.teams.get(id);
      assert.deepEqual(got.all, [w, l, t], `${id} record`);
      assert.equal(st.divisions[got.div].indexOf(got) + 1, place, `${id} division place`);
      if (seed) assert.equal(got.seed, seed, `${id} seed`);
    }
  });
}

test("bracket reseeds after the wild-card round", () => {
  const seeds = { AFC: ["A1", "A2", "A3", "A4", "A5", "A6", "A7"], NFC: ["N1", "N2", "N3", "N4", "N5", "N6", "N7"] };
  const won = {};
  const play = pick => { for (const g of bracket(2026, seeds, id => won[id])) won[g.id] ??= pick(g); };
  assert.equal(bracket(2026, seeds, id => won[id]).length, 6);
  play(g => g.a);                                   // every road team wins: 7, 6 and 5 advance
  const div = bracket(2026, seeds, id => won[id]).filter(g => g.w === 20 && g.conf === "AFC");
  assert.deepEqual(div.map(g => [g.a, g.h]), [["A7", "A1"], ["A6", "A5"]]);
  play(g => g.h);
  play(g => g.h);
  const sb = bracket(2026, seeds, id => won[id]).find(g => g.w === 22);
  assert.deepEqual([sb.a, sb.h, sb.n], ["A1", "N1", 1]);
});
