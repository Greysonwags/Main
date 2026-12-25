// The data on disk must be able to finish the season. Run after every refresh;
// skipped when no data has been built. NFL_DATA points it at another folder.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { simulate, solveEdges } from "../nfl_sim/web/engine.js";
import { bracket, standings } from "../nfl_sim/web/season.js";

const dir = process.env.NFL_DATA ? pathToFileURL(process.env.NFL_DATA + "/") : new URL("../nfl_sim/web/data/", import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name + ".json", dir)));

test("the built data plays through the Super Bowl", { skip: !existsSync(new URL("meta.json", dir)) }, () => {
  const [teams, games, players, [meta]] = ["teams", "games", "players", "meta"].map(read);
  const lineups = new Map(read("lineups").map(l => [l.t + l.w, l]));
  const play = (g, seed) => {
    const a = lineups.get(g.a + Math.min(g.w, 18)), h = lineups.get(g.h + Math.min(g.w, 18)), [avg, edge] = meta.league[Math.min(g.w, 18) - 1];
    const lined = g.sp != null && g.to != null, half = g.n ? 0 : edge / 2;
    const pts = lined ? [(g.to - g.sp) / 2, (g.to + g.sp) / 2] : [avg + a.r[0] - h.r[1] - half, avg + h.r[0] - a.r[1] + half];
    assert.ok(pts.every(p => p > 3 && p < 50), `${g.id ?? g.a + g.h}: expected score ${pts}`);
    const r = simulate(a, h, solveEdges(a, h, ...pts), { seed, playoff: !!g.po, names: i => players[i][0] });
    for (const box of [r.a, r.h]) for (const k in box) if (k !== "tm") for (const row of box[k]) assert.ok(players[row[0]], `${g.id}: unknown player`);
    return r.s;
  };
  const open = games.filter(g => !g.f);
  for (let season = 0; season < 5; season++) {
    const results = games.map((g, i) => ({ a: g.a, h: g.h, w: g.w, s: g.f ? g.f.slice(0, 2) : play(g, season * 1000 + i) }));
    const table = standings(teams, results), seeds = { AFC: table.seeds.AFC.map(t => t.id), NFC: table.seeds.NFC.map(t => t.id) };
    const won = new Map();
    for (let round = 0; round < 4; round++) {
      for (const g of bracket(meta.season, seeds, id => won.get(id) ?? null)) {
        if (g.a && g.h && !won.has(g.id)) { const s = play({ ...g, po: 1 }, season * 1000 + 500 + won.size); won.set(g.id, s[0] > s[1] ? g.a : g.h); }
      }
    }
    assert.equal(won.size, 13, "playoff games");
  }
  console.log(`${games.length - open.length} real results, ${open.length} games to play`);
});
