// Refit how much each lineup trait is worth in points, then print the FIT
// block to paste into engine.js. Run after changing the engine's rates:
//   node nfl_sim/tools/fit.mjs [games]
import { readFileSync } from "node:fs";
import { simulate, styleOf, FIT } from "../web/engine.js";

const lineups = JSON.parse(readFileSync(new URL("../web/data/lineups.json", import.meta.url)));
const N = +process.argv[2] || 150000, keys = Object.keys(FIT.style);
let seed = 1;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

const X = [], Y = [];
for (let i = 0; i < N; i++) {
  const a = lineups[Math.floor(rand() * lineups.length)], h = lineups[Math.floor(rand() * lineups.length)];
  const e = [rand() * 11 - 5.5, rand() * 11 - 5.5];
  const r = simulate(a, h, e, { seed: i * 2654435761 % 4294967296, points: true, log: false });
  const fa = styleOf(a, h), fh = styleOf(h, a);
  X.push([e[0], e[1], fa, fh], [e[1], e[0], fh, fa]);
  Y.push(r.s[0], r.s[1]);
}

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = i + 1; r < n; r++) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i]; }
  return x;
}

// Gauss-Newton on points = poly(z + style, opponent z + style)
let c = keys.map(() => 0), p = [22, 3.5, 0, 0, 0, 0];
for (let it = 0; it < 8; it++) {
  const n = 6 + keys.length, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  let sse = 0;
  for (let i = 0; i < Y.length; i++) {
    const [ze, oe, f, g] = X[i];
    let z = ze, o = oe;
    keys.forEach((k, j) => { z += c[j] * f[k]; o += c[j] * g[k]; });
    const dz = p[1] + 2 * p[2] * z + p[5] * o, dop = p[3] + 2 * p[4] * o + p[5] * z;
    const J = [1, z, z * z, o, o * o, z * o, ...keys.map(k => dz * f[k] + dop * g[k])];
    const e = Y[i] - (p[0] + p[1] * z + p[2] * z * z + p[3] * o + p[4] * o * o + p[5] * z * o);
    sse += e * e;
    for (let r = 0; r < n; r++) { b[r] += J[r] * e; for (let s = r; s < n; s++) A[r][s] += J[r] * J[s]; }
  }
  for (let r = 0; r < n; r++) { A[r][r] += 1e-6; for (let s = 0; s < r; s++) A[r][s] = A[s][r]; }
  const d = solve(A, b);
  p = p.map((v, i) => v + d[i]);
  c = c.map((v, i) => v + d[6 + i]);
  console.error("pass", it, "spread of points around the fit", Math.sqrt(sse / Y.length).toFixed(3));
}
console.log("  style: { " + keys.map((k, i) => `${k}: ${c[i].toFixed(3)}`).join(", ") + " },");
console.log("  pts: [" + p.map(v => v.toFixed(4)).join(", ") + "],");
