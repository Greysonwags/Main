// Play-by-play football engine. Two lineups and an expected score go in;
// a final score, box score, scoring summary and drive log come out.
//
// The rate tables are 2026 regular-season league rates (Weeks 1-15) measured
// from nflverse play-by-play. tests/engine.test.mjs checks the results.

// ---------------------------------------------------------------- random

export function makeRng(seed) {
  let a = (seed ^ 0x9e3779b9) >>> 0, b = 0x243f6a88, c = 0xb7e15162, d = 1;
  const next = () => {
    const t = (a + b + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = ((c << 21) | (c >>> 11)) + t | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

const logit = p => Math.log(p / (1 - p));
const expit = x => 1 / (1 + Math.exp(-x));
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

// Sample a measured distribution from its quantiles.
function quantile(ps, vs, u) {
  let i = 1;
  while (ps[i] < u) i++;
  return vs[i - 1] + (vs[i] - vs[i - 1]) * (u - ps[i - 1]) / (ps[i] - ps[i - 1]);
}

// ---------------------------------------------------------------- league tables

const DIST = [1, 2, 3, 5, 7, 10, 15];
const distBucket = d => { let i = 0; while (i < 7 && d > DIST[i]) i++; return i; };
const PASS = [
  [.18, .18, .21, .33, .31, .44, .61, .76],
  [.20, .26, .28, .40, .58, .68, .84, .88],
  [.22, .54, .76, .92, .96, .96, .97, .90],
  [.16, .80, .90, .97, .98, .98, .98, .98],
].map(r => r.map(logit));
const NEUTRAL = logit(.565);
// Fourth-quarter pass share by score (rows) and time left (columns).
const LATE = [
  [.75, .78, .72, .78], [.96, .95, .84, .70], [.90, .79, .66, .63], [.85, .75, .57, .63], [.68, .53, .58, .53],
  [.24, .46, .55, .59], [.15, .41, .48, .50], [.12, .22, .37, .54], [.03, .13, .24, .34],
].map(r => r.map(p => logit(p) - NEUTRAL));
const LATE_DIFF = [-17, -9, -4, -1, 0, 3, 8, 16];

// How often teams go for it: yards to the end zone by yards to go.
const GO_YL = [3, 10, 20, 30, 40, 45, 50, 60, 70, 99], GO_DIST = [1, 2, 3, 5, 8];
const GO = [
  [1.00, .81, .46, 0, 0, 0], [.92, .75, .30, .12, 0, .02], [.77, .46, .40, .09, 0, .01], [.88, .48, .23, .11, .06, .03],
  [.86, .65, .60, .32, .13, .03], [.98, .93, .80, .50, .13, .07], [.94, .80, .42, .24, .04, .02],
  [.75, .28, .24, .02, .01, 0], [.47, .05, .08, .04, .03, .01], [.17, .02, .02, 0, 0, 0],
];

const RQ = [0, .01, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, .95, .98, .99, .995, 1];
const RUN_OPEN = [-9, -4, -2, 0, 1, 2, 3, 3, 4, 5, 7, 10, 14, 22, 29, 37.7, 76];
const RUN_SHORT = [-7, -4, -1, 0, 0, 1, 2, 2, 3, 4, 5, 8, 12, 19, 33, 42, 60];
const CQ = [0, .02, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, .95, .98, .995, 1];
const CATCH_YDS = {
  RB: [-8, -4, -1, 0, 2, 4, 5, 6, 7, 9, 11, 16, 22, 33, 50, 80],
  TE: [-4, 0, 2, 3, 5, 6, 7, 9, 10, 12, 16, 21, 28, 38, 53, 66],
  WR: [-8, 0, 2, 4, 6, 7, 9, 11, 13, 16, 21, 30, 42, 51.7, 64, 91],
};
CATCH_YDS.FB = CATCH_YDS.RB;
const CATCH_P = { RB: logit(.775), FB: logit(.74), TE: logit(.70), WR: logit(.618) };
const SACK_YDS = [-17, -13, -12, -10, -9, -8, -8, -7, -6, -5, -3, -1, 0, 0, 0, 0];
const SCRAMBLE = [0, 1, 1, 1, 3, 4, 5, 6, 8, 9, 11, 15, 20.5, 26, 38, 62];
const INT_AIR = [-12, -3.3, 1, 2.3, 5, 8, 10.2, 13, 16, 19, 25, 35.7, 42, 47, 55, 57];
const INT_RET = [0, 0, 0, 0, 0, 0, 0, 3, 8, 15, 21, 31.7, 40.3, 55.7, 92, 98];
const DPI = [1, 1.8, 3, 4, 5, 8, 11, 14, 17, 20, 24, 33, 37, 39.2, 47.6, 49];
const KO_START = [4, 14, 17, 20, 24, 26, 27.2, 29, 30, 32, 34, 39, 45, 60.7, 79.7, 95];
const PUNT_RET = [-3, -1, 0, 0, 1, 4, 7, 9, 11, 13, 15, 19.7, 24, 31, 53, 86];
const FG_D = [18, 29, 34, 39, 44, 49, 54, 58, 62, 68], FG_P = [.995, .975, .955, .94, .85, .78, .71, .66, .42, .15];
const SACK_DOWN = [.052, .057, .092, .098], INT_DOWN = [.021, .022, .028, .055];

function makeProb(dist) {
  if (dist <= FG_D[0]) return FG_P[0];
  let i = 1;
  while (i < FG_D.length - 1 && FG_D[i] < dist) i++;
  return clamp(FG_P[i - 1] + (FG_P[i] - FG_P[i - 1]) * (dist - FG_D[i - 1]) / (FG_D[i] - FG_D[i - 1]), 0, 1);
}

// ---------------------------------------------------------------- expected score -> offensive edge

// One unit of edge moves every offensive rate the way it moves in real games
// between weak and strong offenses.
const EDGE = { comp: .072, yards: .034, run: .046, sack: -.13, int: -.055 };

// A lineup's own style already moves scoring; these are the points each trait is
// worth in edge units, so that only the expected score decides team strength.
// Fitted by tests/fit.mjs.
export const FIT = {
  style: { qc: 3.014, qy: 9.780, qs: -1.393, qi: -0.965, lean: 0.976, ds: -1.509, di: -0.329, sc: 3.322, rec: 8.830, run: 4.039, k: 2.891 },
  // points = p0 + p1*z + p2*z^2 + p3*opp + p4*opp^2 + p5*z*opp
  pts: [21.6084, 2.0401, 0.0199, -0.2505, 0.0221, 0.0105],
};

export function styleOf(off, def) {
  let rec = 0, run = 0, tot = 0, ctot = 0;
  for (const s of off.sk) {
    rec += s[3] * (s[5] * .30 + Math.log(s[6]));
    tot += s[3];
    run += s[2] * Math.log(s[4]);
    ctot += s[2];
  }
  const q = off.qb;
  return {
    qc: q[1], qy: Math.log(q[2]), qs: Math.log(q[3]), qi: Math.log(q[4]), sc: q[5] - .049, lean: off.st[0],
    ds: Math.log(def.st[1]), di: Math.log(def.st[2]), rec: rec / (tot || 1), run: run / (ctot || 1),
    k: Math.log(off.k[1]),
  };
}

export const styleEdge = f => Object.keys(FIT.style).reduce((s, k) => s + FIT.style[k] * f[k], 0);

export const pointsFor = (z, o) => {
  const p = FIT.pts;
  return p[0] + p[1] * z + p[2] * z * z + p[3] * o + p[4] * o * o + p[5] * z * o;
};

// Find the edges [away, home] whose expected scores are the ones asked for.
export function solveEdges(away, home, ptsAway, ptsHome) {
  let a = (ptsAway - FIT.pts[0]) / FIT.pts[1], h = (ptsHome - FIT.pts[0]) / FIT.pts[1];
  for (let i = 0; i < 25; i++) {
    a += .8 * (ptsAway - pointsFor(a, h)) / FIT.pts[1];
    h += .8 * (ptsHome - pointsFor(h, a)) / FIT.pts[1];
  }
  return [a - styleEdge(styleOf(away, home)), h - styleEdge(styleOf(home, away))];
}

// ---------------------------------------------------------------- the game

const FORM = 1.1;      // how far a team's day can stray from its rating, in edge units (about 2 points)
const mmss = t => { t = Math.max(0, Math.round(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

/**
 * @param away,home  lineup records from lineups.json, plus .name (abbreviation)
 * @param edges      [away, home] from solveEdges
 * @param opt        {seed, names: id -> name, playoff, log}
 */
export function simulate(away, home, edges, opt) {
  const rnd = makeRng(opt.seed >>> 0), log = opt.log !== false, names = opt.names || (i => "#" + i);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185307 * rnd());
  const U = [away, home];
  const T = U.map((lu, i) => team(lu, U[1 - i], edges[i] + FORM * gauss()));

  // clock and field: yl = yards from the offense to the end zone
  let q = 1, t = 900, off = 0, yl = 65, down = 1, dist = 10, over = false;
  let otFirst = -1, otStage = 0;      // 1: first possession, 2: the answer, 3: sudden death
  let drive = null, pendingKick = -1;
  const score = [0, 0], line = [], scoring = [], drives = [];
  let toLeft = [3, 3];
  const nm = i => names(i);
  const spot = () => yl === 50 ? "50" : yl > 50 ? `${T[off].id} ${100 - yl}` : `${T[1 - off].id} ${yl}`;
  const secsHalf = () => q === 1 || q === 3 ? t + 900 : t;
  const secsGame = () => q >= 5 ? t : (4 - q) * 900 + t;

  function team(lu, opp, z) {
    const X = {
      id: lu.t, lu, z,
      pa: new Map(), ru: new Map(), rc: new Map(), fu: new Map(), df: new Map(), ki: new Map(), pu: new Map(), kr: new Map(), pr: new Map(),
      fdr: 0, fdp: 0, fdx: 0, c3: 0, a3: 0, c4: 0, a4: 0, plays: 0, pen: 0, penY: 0, to: 0, rz: 0, rzt: 0, top: 0,
      comp: EDGE.comp * z + lu.qb[1], ypc: Math.exp(EDGE.yards * z) * lu.qb[2], ypr: Math.exp(EDGE.run * z),
      sack: Math.exp(EDGE.sack * z) * lu.qb[3] * opp.st[1], int: Math.exp(EDGE.int * z) * lu.qb[4] * opp.st[2],
      scr: lu.qb[5], lean: lu.st[0], flag: lu.st[3],
      cw: [[lu.qb[0], lu.qb[6], lu.qb[7], "QB"], ...lu.sk.filter(s => s[2] > 0).map(s => [s[0], s[2], s[4], s[1]])],
      tw: lu.sk.filter(s => s[3] > 0),
    };
    X.cs = X.cw.reduce((s, c) => s + c[1], 0);
    X.ts = X.tw.reduce((s, c) => s + c[3], 0);
    X.dw = [3, 4, 5, 6, 7].map(c => lu.df.reduce((s, d) => s + d[c], 0));
    return X;
  }

  // ---- stat lines

  const bump = (m, id, n, i, v) => {
    let a = m.get(id);
    if (!a) m.set(id, a = new Array(n).fill(0));
    a[i] += v;
    return a;
  };
  const high = (a, i, v) => { if (v > a[i]) a[i] = v; };
  // defensive columns: tackles, solo, sacks, TFL, QB hits, PD, INT, INT yds, FF, FR, TD
  const def = (i, v, id) => bump(T[1 - off].df, id, 11, i, v);

  function pickDef(col, X = T[1 - off]) {
    let u = rnd() * X.dw[col];
    for (const d of X.lu.df) if ((u -= d[col + 3]) < 0) return d[0];
    return X.lu.df[0][0];
  }
  function tackle(tfl) {
    const a = pickDef(0);
    if (rnd() < .675) { def(0, 1, a); def(1, 1, a); if (tfl) def(3, 1, a); return a; }
    let b = pickDef(0);
    if (b === a) b = pickDef(0);
    def(0, 1, a);
    if (b !== a) def(0, 1, b); else def(1, 1, a);
    if (tfl) def(3, 1, a);
    return a;
  }

  // ---- clock

  const lateHalf = () => (q === 2 && t <= 120) || (q >= 4 && t <= 300);
  function hurry() {
    const d = score[off] - score[1 - off];
    if (q === 2) return t <= 120 && !(d > 16) && !(yl > 80 && t < 60);
    if (q === 4) return (d < 0 && (t <= 240 || (d < -8 && t <= 540))) || (d === 0 && t <= 110);
    if (q >= 5) return (d < 0 && t <= 240) || (d === 0 && t <= 110);
    return false;
  }

  // Run the clock for one snap. kind: stop (incomplete, score, change), oob, live
  function runClock(dur, kind) {
    const before = t;
    const use = s => { s = Math.min(s, t); t -= s; T[off].top += s; if (drive) drive.secs += s; };
    use(dur);
    if (q === 2 || q === 4) if (before > 120 && t <= 120) { t = Math.min(t, 120); return; }
    if (t <= 0 || kind === "stop") return;
    if (kind === "oob" && lateHalf()) return;
    const d = score[off] - score[1 - off], mine = hurry(), room = t;
    let wait;
    if (mine) {
      // Milk the clock before a kick to win; otherwise save time.
      const kickToWin = q >= 4 && d >= -2 && d <= 0 && yl <= 33;
      if (kickToWin && toLeft[off] > 0 && t <= 42) { use(Math.max(0, t - 4)); toLeft[off]--; return; }
      const urgent = t <= 60 || (t <= 110 && rnd() < .35);
      if (toLeft[off] > 0 && urgent && t > 1) { toLeft[off]--; return; }
      wait = t <= 120 ? 11 + 5 * rnd() : 17 + 8 * rnd();
    } else if (q >= 4 && d > 0 && t <= 300) {
      if (toLeft[1 - off] > 0 && t <= (d > 8 ? 240 : 175)) { toLeft[1 - off]--; return; }
      wait = 38 + 2 * rnd();
    } else {
      wait = clamp(35.8 + 4.5 * gauss(), 20, 42);
      if (kind === "oob") wait -= 6;
    }
    if ((q === 2 || q === 4) && room > 120 && t - wait <= 120) { use(t - 120); return; }
    use(wait);
  }

  // ---- drives and quarters

  function startDrive() {
    drive = { o: off, q, t, s: spot(), yl0: yl, n: 0, y: 0, secs: 0, r: "", p: [], rz: false };
    down = 1;
    dist = Math.min(10, yl);
    if (q >= 5 && otStage < 3) otStage++;
  }
  function endDrive(result) {
    if (!drive) return;
    drive.r = result;
    if (drive.rz) { T[drive.o].rz++; if (result === "Touchdown") T[drive.o].rzt++; }
    drives.push(drive);
    drive = null;
  }
  const say = s => { if (log && drive) drive.p.push([`${q > 4 ? "OT" : "Q" + q} ${mmss(t)}`, `${down === 1 ? "1st" : down === 2 ? "2nd" : down === 3 ? "3rd" : "4th"} & ${dist >= yl ? "goal" : dist}`, spot(), s]); };

  function addPoints(side, pts) {
    score[side] += pts;
    while (line.length < Math.min(q, 5)) line.push([0, 0]);
    line[Math.min(q, 5) - 1][side] += pts;
  }

  function turnover(newYl, result) {
    endDrive(result);
    off = 1 - off;
    yl = clamp(Math.round(newYl), 1, 99);
    settleOT();
    if (!over) startDrive();
  }

  // Overtime: both teams get the ball, then the next score wins.
  function settleOT() {
    if (q < 5 || over) return;
    if (score[0] !== score[1] && otStage >= 2) over = true;
  }

  // ---- kickoffs

  function kickoff(kicker, safety) {
    off = 1 - kicker;
    const d = score[kicker] - score[off];
    if (!safety && q === 4 && d < 0 && d >= -16 && (t <= 125 || (d < -8 && t <= 290)) && !(t > 60 && toLeft[kicker] === 3 && d >= -8)) {
      if (rnd() < .07) { off = kicker; yl = 53; } else yl = 45;      // onside
      t = Math.max(0, t - 3);
      if (t > 0) startDrive();
      return;
    }
    if (rnd() < .16) yl = safety ? 60 : 65;
    else {
      const X = T[off], r = pickShare(X.lu.kr);
      if (rnd() < .0027) {
        const c = Math.floor(rnd() * 8);
        const a = bump(X.kr, r, 4, 0, 1);
        a[1] += 100 - c; high(a, 2, 100 - c); a[3]++;
        t = Math.max(0, t - 12);
        if (q >= 5 && otStage < 3) otStage++;
        touchdown(off, `${nm(r)} ${100 - c} yd kickoff return`);
        return;
      }
      let start = Math.round(quantile(CQ, KO_START, rnd() * .985));
      if (safety) start = Math.min(start + 14, 70);
      const c = Math.min(start, Math.floor(rnd() * 9));
      const a = bump(X.kr, r, 4, 0, 1);
      a[1] += start - c; high(a, 2, start - c);
      coverage(T[kicker]);
      if (rnd() < .06) { X.pen++; X.penY += 10; start = Math.max(8, start - 10); }
      yl = 100 - start;
      t = Math.max(0, t - 5);
    }
    if (t > 0) startDrive();
  }
  // Coverage tackles go to the backups who play special teams.
  function coverage(X) {
    const pool = X.lu.df.slice(9);
    const id = pool[Math.floor(rnd() * pool.length)]?.[0] ?? X.lu.df[0][0], a = bump(X.df, id, 11, 0, 1);
    if (rnd() < .75) a[1]++;
    else bump(X.df, pool[Math.floor(rnd() * pool.length)][0], 11, 0, 1);
  }
  function pickShare(list) {
    let u = rnd() * list.reduce((s, x) => s + x[1], 0);
    for (const x of list) if ((u -= x[1]) < 0) return x[0];
    return list[0][0];
  }

  // ---- scoring

  function mark(side, kind, text) { scoring.push([Math.min(q, 5), mmss(t), side, kind, text, score[0], score[1]]); }

  function touchdown(side, text) {
    addPoints(side, 6);
    const last = scoring.length;
    mark(side, "TD", text);
    const done = () => { scoring[last][5] = score[0]; scoring[last][6] = score[1]; };
    const d = score[side] - score[1 - side];
    if (q >= 5 && (otStage >= 3 || (otStage === 2 && d > 0))) { over = true; pendingKick = -1; return done(); }
    if (q === 4 && t <= 0 && (d > 0 || d < -2)) { pendingKick = side; return done(); }
    const X = T[side];
    let two = rnd() < .035;
    if (q === 4) two = d === -2 || d === -5 || d === -10 || d === 1 || d === 5 || (d === -8 && rnd() < .45) || (d === -11 && t < 600) || (d === -1 && t < 60 && rnd() < .2);
    if (two) {
      if (rnd() < .5) {
        addPoints(side, 2);
        if (rnd() < .62) {
          const r = pickTarget(X, 3);
          scoring[last][4] += ` (${nm(X.lu.qb[0])} pass to ${nm(r[0])} for two)`;
        } else scoring[last][4] += ` (${nm(pickRunner(X, 2, 2)[0])} run for two)`;
      } else scoring[last][4] += " (two-point try failed)";
    } else {
      const k = X.lu.k, a = bump(X.ki, k[0], 5, 4, 1);
      if (rnd() < clamp(.951 + (k[1] - 1) * .3, .85, .99)) { a[3]++; addPoints(side, 1); scoring[last][4] += ` (${nm(k[0])} kick)`; }
      else scoring[last][4] += " (kick failed)";
    }
    done();
    pendingKick = side;
  }

  function fieldGoal() {
    const X = T[off], k = X.lu.k, d = yl + 18, a = bump(X.ki, k[0], 5, 1, 1);
    const block = rnd() < .017;
    const good = !block && rnd() < clamp(makeProb(d) * k[1], 0, .995);
    say(`${nm(k[0])} ${d}-yard field goal ${good ? "is good" : block ? "is blocked" : "misses"}`);
    runClock(4, "stop");
    if (good) {
      a[0]++; high(a, 2, d);
      addPoints(off, 3);
      mark(off, "FG", `${nm(k[0])} ${d} yd field goal`);
      const side = off, dd = score[off] - score[1 - off];
      endDrive("Field goal");
      if (q >= 5 && (otStage >= 3 || (otStage === 2 && dd !== 0))) { over = true; return; }
      pendingKick = side;
    } else turnover(100 - Math.min(80, yl + 8), "Missed field goal");
  }

  function punt() {
    const X = T[off], p = X.lu.p, a = bump(X.pu, p[0], 5, 0, 1);
    if (rnd() < .0045) { say(`${nm(p[0])} punt is blocked`); runClock(5, "stop"); return turnover(100 - Math.min(99, yl + 9), "Punt"); }
    const mean = yl <= 45 ? 35.4 : yl <= 50 ? 39.7 : yl <= 55 ? 43.4 : yl <= 60 ? 47.2 : 50.2;
    let y = Math.round(clamp(mean * p[1] + (yl <= 50 ? 5.5 : 8) * gauss(), 18, 78)), ret = 0;
    let tb = false, land = yl - y;
    if (land <= 0) {
      if (yl <= 60 && rnd() < .55) { land = 1 + Math.floor(rnd() * 9); y = yl - land; }
      else { tb = true; y = yl; land = 0; }
    }
    const R = T[1 - off];
    let start = tb ? 80 : 100 - land, text = `${nm(p[0])} punts ${y} yards`;
    a[1] += y; high(a, 2, y);
    if (tb) { a[4]++; text += ", touchback"; }
    else if (land > 8 && rnd() < (land < 20 ? .58 : .5)) {
      const r = R.lu.pr.length ? pickShare(R.lu.pr) : R.lu.qb[0];
      ret = rnd() < .0026 ? 200 : Math.round(quantile(CQ, PUNT_RET, rnd()));
      ret = Math.min(ret, 100 - land);
      const b = bump(R.pr, r, 4, 0, 1);
      b[1] += ret; high(b, 2, ret);
      if (ret === 100 - land) {
        b[3]++;
        say(`${text}, ${nm(r)} returns it ${ret} yards for a touchdown`);
        runClock(14, "stop");
        endDrive("Punt");
        off = 1 - off;
        if (q >= 5 && otStage < 3) otStage++;
        return touchdown(off, `${nm(r)} ${ret} yd punt return`);
      }
      start -= ret;
      coverage(X);
      text += `, ${nm(r)} returns it ${ret}`;
      if (rnd() < .11 && start < 88) { R.pen++; R.penY += 10; start = Math.min(99, start + 10); text += ", holding on the return"; }
    } else text += rnd() < .7 ? ", fair catch" : ", downed";
    if (!tb && start >= 80) a[3]++;
    say(text);
    runClock(8 + 2 * rnd(), "stop");
    turnover(start, "Punt");
  }

  // ---- choosing plays and players

  function pickRunner(X, yard, toGo) {
    const near = yard <= 5, sneak = toGo <= 1 || yard <= 2;
    let s = 0;
    const w = X.cw.map(c => {
      const v = c[1] * (c[3] === "QB" ? (sneak ? 2.0 : 1) : near && c[3] === "WR" ? .4 : 1);
      s += v;
      return v;
    });
    let u = rnd() * s;
    for (let i = 0; i < w.length; i++) if ((u -= w[i]) < 0) return X.cw[i];
    return X.cw[0];
  }
  function pickTarget(X, yard) {
    const near = yard <= 10;
    let s = 0;
    const w = X.tw.map(r => { const v = r[3] * (near ? (r[1] === "TE" ? 1.2 : r[1] === "RB" ? .75 : 1) : 1); s += v; return v; });
    let u = rnd() * s;
    for (let i = 0; i < w.length; i++) if ((u -= w[i]) < 0) return X.tw[i];
    return X.tw[0];
  }

  function wantsPass() {
    const X = T[off], d = score[off] - score[1 - off];
    let v = PASS[down - 1][distBucket(dist)] + X.lean * .9;
    if (yl <= 3) v -= down <= 2 ? .1 : .8; else if (yl <= 10) v -= .1; else if (yl >= 95) v -= .3;
    if (q >= 4) {
      let r = 0, c = t <= 120 ? 0 : t <= 300 ? 1 : t <= 600 ? 2 : 3;
      while (r < 8 && d > LATE_DIFF[r]) r++;
      v += LATE[r][c];
    } else if (q === 2 && t <= 120 && !(yl > 80 && t < 60)) v += t <= 60 ? 1.7 : .75;
    else if (d <= -17) v += .35; else if (d <= -9) v += .1; else if (d >= 17) v -= .2;
    return rnd() < expit(v);
  }

  function fourthDown() {
    const d = score[off] - score[1 - off], range = yl <= 37 || (yl <= 40 && rnd() < .8) || (yl <= 44 && rnd() < .15);
    const kick = range ? "fg" : "punt";
    let i = 0, j = 0;
    while (yl > GO_YL[i]) i++;
    while (j < 5 && dist > GO_DIST[j]) j++;
    const usual = rnd() < GO[i][j];
    if (q >= 5 && otStage === 2 && d < 0) return d >= -3 && yl <= 42 && !(dist <= 2 && usual) ? "fg" : "go";
    if (q >= 5 && otStage >= 2 && yl <= 37) return "fg";
    if (q === 4 && t <= 480 && d < 0) {
      if (d >= -3) {
        if (yl <= 40) return t > 60 && usual && dist <= 3 ? "go" : "fg";
        if (t <= 130) return yl <= 46 && t <= 15 ? "fg" : "go";
        return usual || rnd() < (t <= 240 ? .5 : .1) ? "go" : "punt";
      }
      if (d >= -8) {
        if (t <= 125) return "go";
        if (t <= 240) return usual || rnd() < (yl > 65 && dist > 7 ? .35 : .65) ? "go" : kick;
        return usual || rnd() < .2 ? "go" : kick;
      }
      if (t <= 125) return d >= -11 && yl <= 35 && dist > 5 && t > 20 ? "fg" : "go";
      return usual || rnd() < (t <= 240 ? .8 : .62) ? "go" : kick;
    }
    if (q === 4 && t <= 300 && d > 0 && d <= 8 && kick === "punt") return usual && rnd() < .5 ? "go" : "punt";
    return usual ? "go" : kick;
  }

  // ---- running one snap

  function gain(y, by, inBounds, dur) {
    // Move the ball, then handle first downs, fourth-down failures and the clock.
    const X = T[off];
    drive.y += y;
    yl -= y;
    dist -= y;
    const first = dist <= 0;
    if (down === 3) { X.a3++; if (first) X.c3++; }
    if (down === 4) { X.a4++; if (first) X.c4++; }
    if (first) { if (by === "r") X.fdr++; else X.fdp++; down = 1; dist = Math.min(10, yl); }
    else down++;
    if (yl <= 20) drive.rz = true;
    if (down > 4) { runClock(dur, "stop"); return turnover(100 - yl, "Turnover on downs"); }
    runClock(dur, inBounds);
  }

  function safety(text) {
    say(text);
    runClock(5, "stop");
    const side = off;
    addPoints(1 - off, 2);
    mark(1 - off, "SF", "Safety");
    endDrive("Safety");
    if (q >= 5) { over = true; return; }
    kickoff(side, true);
  }

  function lostBall(who, spotYl, text, kind) {
    // The defense recovers a fumble.
    const X = T[off], D = T[1 - off];
    X.to++;
    if (down === 3) X.a3++; else if (down === 4) X.a4++;
    const rec = pickDef(0);
    def(9, 1, rec);
    let start = 100 - spotYl;
    if (rnd() < .05) {
      def(10, 1, rec);
      const y = clamp(start, 1, 99);
      say(`${text}. ${nm(rec)} returns the fumble ${y} yards for a touchdown`);
      runClock(12, "stop");
      endDrive("Fumble");
      off = 1 - off;
      if (q >= 5 && otStage < 3) otStage++;
      return touchdown(off, `${nm(rec)} ${y} yd fumble return`);
    }
    start = clamp(start - (rnd() < .3 ? Math.floor(rnd() * 14) : 0), 1, 99);
    say(`${text}. ${nm(rec)} recovers for ${D.id}`);
    runClock(7, "stop");
    turnover(start, "Fumble");
  }

  function fumble(who, pf, pl, by) {
    // Returns 0 none, 1 kept, 2 lost
    const u = rnd();
    if (u >= pf) return 0;
    const a = bump(T[off].fu, who, 2, 0, 1), lost = u < pl;
    if (lost) a[1]++;
    if (rnd() < .78) def(8, 1, by);
    return lost ? 2 : 1;
  }

  function endScore(result, text, dur, by) {
    const X = T[off], side = off;
    if (down === 3) { X.a3++; X.c3++; }
    if (down === 4) { X.a4++; X.c4++; }
    if (by === "r") X.fdr++; else X.fdp++;
    drive.y += yl;
    drive.rz = drive.rz || yl <= 20;
    runClock(dur, "stop");
    endDrive(result);
    touchdown(side, text);
  }

  function run(kneel) {
    const X = T[off], qb = X.lu.qb;
    X.plays++; drive.n++;
    if (kneel) {
      bump(X.ru, qb[0], 4, 0, 1)[1] -= 1;
      say(`${nm(qb[0])} takes a knee`);
      drive.y -= 1; yl = Math.min(99, yl + 1); dist += 1;
      if (down === 3) X.a3++;
      if (down === 4) { runClock(4, "stop"); return turnover(100 - yl, "End of game"); }
      down++;
      const use = s => { s = Math.min(s, t); t -= s; X.top += s; drive.secs += s; };
      use(2);
      if (toLeft[1 - off] > 0 && q >= 4 && score[off] - score[1 - off] <= 8) toLeft[1 - off]--; else use(40);
      return;
    }
    const c = pickRunner(X, yl, dist), id = c[0];
    let y;
    if (yl <= 5) {
      const p = clamp([0, .55, .44, .33, .29, .27][yl] * (1 + .055 * (X.z)) * (.6 + .4 * c[2]), .05, .85);
      y = rnd() < p ? yl : Math.min(yl - 1, Math.round(quantile(RQ, RUN_SHORT, rnd() * .62)) - (rnd() < .35 ? 1 : 0));
    } else {
      y = quantile(RQ, dist <= 2 || yl <= 10 ? RUN_SHORT : RUN_OPEN, rnd());
      if (y > 0) y *= X.ypr * c[2] * (yl <= 20 ? .93 : 1);
      y = Math.min(yl, Math.round(y + (rnd() - .5) * .6));
    }
    const a = bump(X.ru, id, 4, 0, 1);
    a[1] += y;
    high(a, 3, y);
    if (y >= yl) {
      a[2]++;
      const n = yl;
      say(`${nm(id)} runs ${n} yard${n === 1 ? "" : "s"} for a touchdown`);
      return endScore("Touchdown", `${nm(id)} ${n} yd run`, 5 + n * .08, "r");
    }
    const by = tackle(y < 0 && rnd() < .9), text = `${nm(id)} runs for ${y === 0 ? "no gain" : y}${rnd() < .5 ? ` (${nm(by)})` : ""}`;
    if (yl - y >= 100) return safety(`${text}, tackled in the end zone`);
    const f = fumble(id, .0155, .0068, by);
    if (f === 2) { drive.y += y; return lostBall(id, yl - y, `${text}, fumbles`); }
    if (flagAfter()) return tack(y, "r", text);
    say(f ? `${text}, fumbles and recovers` : text);
    gain(y, "r", rnd() < .075 ? "oob" : "live", 5.5 + rnd() * 1.5);
  }

  // Personal fouls and roughing add 15 yards to the end of the play.
  const flagAfter = () => rnd() < .0082 * T[1 - off].flag;
  function tack(y, by, text) {
    const D = T[1 - off], X = T[off];
    const at = yl - y, p = Math.min(15, Math.floor(at / 2));
    D.pen++; D.penY += p;
    X.fdx++;
    say(`${text}. ${D.id} personal foul, ${p} yards`);
    if (down === 3) { X.a3++; if (y >= dist) X.c3++; }
    if (down === 4) { X.a4++; if (y >= dist) X.c4++; }
    drive.y += y;
    yl = Math.max(1, at - p);
    if (yl <= 20) drive.rz = true;
    down = 1; dist = Math.min(10, yl);
    runClock(6, "stop");
  }

  function pass() {
    const X = T[off], D = T[1 - off], qb = X.lu.qb[0], d4 = down - 1;
    X.plays++; drive.n++;
    const desperate = lateHalf() && hurry() && t < 120;
    // sack
    if (rnd() < clamp(SACK_DOWN[d4] * X.sack * .93, .012, .2)) {
      let y = Math.round(quantile(CQ, SACK_YDS, rnd()));
      const end = yl - y >= 100;
      if (end) y = yl - 100;
      const a = bump(X.pa, qb, 9, 6, 1);
      a[7] -= y;
      const by = pickDef(1);
      let who = nm(by);
      if (rnd() < .13) {
        let b2 = pickDef(1);
        if (b2 === by) b2 = pickDef(2);
        if (b2 !== by) {
          for (const i of [by, b2]) { def(2, .5, i); def(0, 1, i); def(4, 1, i); }
          def(3, 1, by);
          who += ` and ${nm(b2)}`;
        } else { def(2, 1, by); def(0, 1, by); def(1, 1, by); def(3, 1, by); def(4, 1, by); }
      } else { def(2, 1, by); def(0, 1, by); def(1, 1, by); def(3, 1, by); def(4, 1, by); }
      const text = `${nm(qb)} sacked by ${who} for ${y === 0 ? "no loss" : `a loss of ${-y}`}`;
      if (end) return safety(`${text} in the end zone`);
      const f = fumble(qb, .16, .06, by);
      if (f === 2) { drive.y += y; return lostBall(qb, yl - y, `${text}, fumbles`); }
      say(f ? `${text}, fumbles and recovers` : text);
      return gain(y, "p", "live", 6.5);
    }
    // scramble
    if (rnd() < X.scr * (down >= 3 ? 1.2 : .95) && !(desperate && t < 20)) {
      let y = Math.min(yl, Math.round(quantile(CQ, SCRAMBLE, rnd()) * X.lu.qb[7] * (yl <= 10 ? .7 : 1)));
      const a = bump(X.ru, qb, 4, 0, 1);
      a[1] += y; high(a, 3, y);
      if (y >= yl) { a[2]++; const n = yl; say(`${nm(qb)} scrambles ${n} yards for a touchdown`); return endScore("Touchdown", `${nm(qb)} ${n} yd run`, 7, "r"); }
      const oob = rnd() < .3, by = oob && rnd() < .3 ? 0 : tackle(false), text = `${nm(qb)} scrambles for ${y}`;
      const f = oob ? 0 : fumble(qb, .02, .006, by);
      if (f === 2) { drive.y += y; return lostBall(qb, yl - y, `${text}, fumbles`); }
      say(text);
      return gain(y, "r", oob ? "oob" : "live", 6.5);
    }
    if (rnd() < .088) def(4, 1, pickDef(2));                    // hit without a sack
    if (rnd() < .046 && !(down === 4)) {                       // thrown away
      bump(X.pa, qb, 9, 1, 1);
      say(`${nm(qb)} throws it away`);
      return gain(0, "p", "stop", 5);
    }
    const r = pickTarget(X, yl), id = r[0], pos = r[1];
    if (rnd() < .0165 * D.flag && yl > 1) {                      // interference
      const y = Math.min(yl - 1, Math.round(quantile(CQ, DPI, rnd())));
      X.plays--; drive.n--;
      D.pen++; D.penY += y; X.fdx++;
      say(`Incomplete to ${nm(id)}. ${D.id} pass interference, ${y} yards`);
      yl -= y; down = 1; dist = Math.min(10, yl);
      if (yl <= 20) drive.rz = true;
      return runClock(5, "stop");
    }
    const pInt = clamp(INT_DOWN[d4] * X.int * (desperate ? 1.5 : 1) * (yl <= 5 ? 1.2 : 1), .004, .12);
    const pc = expit(CATCH_P[pos] + .105 + X.comp + r[5] - (down >= 3 ? .28 : 0) - (yl <= 10 ? .42 : yl <= 20 ? .04 : 0)
      - (desperate ? .12 : 0) - (dist > 14 ? .05 : 0));
    const u = rnd(), a = bump(X.pa, qb, 9, 1, 1), c = bump(X.rc, id, 5, 1, 1);
    if (u < pInt) {
      a[5]++;
      X.to++;
      if (down === 3) X.a3++; else if (down === 4) X.a4++;
      const by = pickDef(3);
      def(6, 1, by); def(5, 1, by);
      const air = Math.min(yl + 9, Math.round(quantile(CQ, INT_AIR, rnd())));
      const at = yl - air;                                      // <= 0 is in the end zone
      let ret = Math.round(quantile(CQ, INT_RET, rnd()));
      if (at <= 0 && ret < 18) {
        say(`${nm(qb)} pass to ${nm(id)} intercepted by ${nm(by)} in the end zone`);
        runClock(6, "stop");
        return turnover(80, "Interception");
      }
      const go = 100 - at;
      if (ret >= go && rnd() < .85) {
        def(7, go, by); def(10, 1, by);
        say(`${nm(qb)} pass to ${nm(id)} intercepted by ${nm(by)}, returned ${go} yards for a touchdown`);
        runClock(12, "stop");
        endDrive("Interception");
        off = 1 - off;
        if (q >= 5 && otStage < 3) otStage++;
        return touchdown(off, `${nm(by)} ${go} yd interception return`);
      }
      ret = Math.min(ret, go - 1);
      def(7, ret, by);
      say(`${nm(qb)} pass to ${nm(id)} intercepted by ${nm(by)}${ret > 0 ? `, returned ${ret}` : ""}`);
      runClock(7, "stop");
      return turnover(go - ret, "Interception");
    }
    if (u >= pInt + (1 - pInt) * pc) {
      if (rnd() < .36) def(5, 1, pickDef(4));
      if (down < 4 && flagAfter()) { return tack(0, "p", `${nm(qb)} incomplete to ${nm(id)}`); }
      say(`${nm(qb)} incomplete to ${nm(id)}`);
      return gain(0, "p", "stop", 5);
    }
    let y = quantile(CQ, CATCH_YDS[pos], rnd());
    if (y > 0) y *= X.ypc * r[6] * (yl <= 20 ? .92 : 1) * (desperate ? 1.06 : 1);
    if (down >= 3 && y < dist && y > dist - 4 && rnd() < .35) y = dist;      // routes run to the sticks
    y = Math.min(yl, Math.round(y));
    a[0]++; a[3] += y; c[0]++; c[2] += y;
    high(a, 8, y); high(c, 4, y);
    if (y >= yl) {
      a[4]++; c[3]++;
      const n = yl;
      say(`${nm(qb)} to ${nm(id)}, ${n} yard${n === 1 ? "" : "s"} for a touchdown`);
      return endScore("Touchdown", `${nm(id)} ${n} yd pass from ${nm(qb)}`, 5.5 + n * .07, "p");
    }
    const oob = rnd() < (hurry() ? .3 : .19), by = oob && rnd() < .3 ? 0 : tackle(y < 0);
    const text = `${nm(qb)} to ${nm(id)} for ${y === 0 ? "no gain" : y}`;
    if (yl - y >= 100) return safety(`${text}, tackled in the end zone`);
    const f = oob ? 0 : fumble(id, .0185, .0098, by);
    if (f === 2) { drive.y += y; return lostBall(id, yl - y, `${text}, fumbles`); }
    if (flagAfter()) return tack(y, "p", text);
    say(f ? `${text}, fumbles and recovers` : text);
    gain(y, "p", oob ? "oob" : "live", 6 + rnd() * 1.5);
  }

  function snap() {
    const X = T[off], D = T[1 - off], d = score[off] - score[1 - off];
    // last-second kicks
    const helps = q === 2 || (q >= 4 && d <= 0 && d >= -3);
    if (helps && yl <= 40 && (t <= 5 || (t <= 14 && toLeft[off] === 0) || (t <= 8 && down >= 3))) return fieldGoal();
    // kneel out the clock
    if (q === 4 && d > 0 && t <= (4 - down) * 42 - (d <= 8 ? toLeft[1 - off] : 0) * 40 + (down < 4 ? 2 : 0)) return run(true);
    if (q === 2 && t <= 22 && yl > 65) return run(true);
    // flags before the snap
    const u = rnd();
    if (u < .036 * X.flag) {
      const y = Math.min(5, Math.floor((100 - yl) / 2));
      if (y > 0) {
        X.pen++; X.penY += y;
        say(`${X.id} ${u < .021 * X.flag ? "false start" : u < .029 * X.flag ? "delay of game" : "illegal formation"}, ${y} yards`);
        yl += y; dist += y;
        return;
      }
    } else if (u > 1 - .0098 * D.flag) {
      const y = Math.min(5, Math.floor(yl / 2));
      if (y > 0) {
        D.pen++; D.penY += y;
        say(`${D.id} offside, ${y} yards`);
        yl -= y; dist -= y;
        if (dist <= 0) { X.fdx++; down = 1; dist = Math.min(10, yl); }
        return;
      }
    }
    if (down === 4) {
      const c = fourthDown();
      if (c === "fg") return fieldGoal();
      if (c === "punt") return punt();
    }
    const p = wantsPass(), v = rnd();
    if (v < .0245 * X.flag) {
      const y = Math.min(10, Math.floor((100 - yl) / 2));
      if (y > 0 && down < 4) {
        X.pen++; X.penY += y;
        say(`${X.id} ${v < .021 ? "holding" : "illegal block"}, ${y} yards`);
        yl += y; dist += y;
        return runClock(5, "stop");
      }
    } else if (p && v > 1 - .0175 * D.flag) {
      const y = Math.min(5, Math.floor(yl / 2));
      if (y > 0) {
        D.pen++; D.penY += y; X.fdx++;
        say(`${D.id} ${v > 1 - .011 ? "defensive holding" : "illegal contact"}, ${y} yards`);
        yl -= y; down = 1; dist = Math.min(10, yl);
        return runClock(5, "stop");
      }
    }
    return p ? pass() : run(false);
  }

  // ---- the game itself

  const opener = rnd() < .5 ? 0 : 1;          // kicks off first
  kickoff(opener, false);
  let guard = 0;
  while (!over && guard++ < 700) {
    if (t <= 0) {
      if (q === 1 || q === 3) { q++; t = 900; if (pendingKick < 0) continue; }
      else if (q === 2) {
        endDrive("End of half");
        q = 3; t = 900; toLeft = [3, 3]; pendingKick = -1;
        kickoff(1 - opener, false);
        continue;
      } else if (q === 4) {
        endDrive("End of game");
        if (score[0] !== score[1]) break;
        q = 5; t = opt.playoff ? 900 : 600; toLeft = opt.playoff ? [3, 3] : [2, 2]; pendingKick = -1; otStage = 0;
        kickoff(rnd() < .5 ? 0 : 1, false);
        continue;
      } else {
        if (!opt.playoff || score[0] !== score[1]) { endDrive("End of game"); break; }
        q++; t = 900;                          // playoff overtime rolls on
      }
    }
    if (pendingKick >= 0) {
      const k = pendingKick;
      pendingKick = -1;
      settleOT();
      if (over) break;
      kickoff(k, false);
      if (!drive && t <= 0) continue;
      continue;
    }
    if (!drive) { if (t > 0) startDrive(); continue; }
    snap();
  }
  if (drive) endDrive("End of game");
  while (line.length < Math.max(4, Math.min(q, 5))) line.push([0, 0]);

  const res = { s: score, q: line, ot: q > 4 ? 1 : 0 };
  if (opt.points) return res;
  res.sc = scoring;
  res.dr = drives.map(d => [d.o, Math.min(d.q, 5), mmss(d.t), d.s, d.n, d.y, Math.round(d.secs), d.r].concat(log ? [d.p] : []));
  [res.a, res.h] = T.map(X => {
    const rows = m => [...m].map(([id, v]) => [id, ...v.map(x => Math.round(x * 2) / 2)]);
    const pa = rows(X.pa).map(r => [r[0], r[1], r[2], r[4], r[5], r[6], r[7], r[8], r[9]]);
    const ry = [...X.ru.values()].reduce((s, r) => s + r[1], 0), py = pa.reduce((s, r) => s + r[3], 0);
    const sk = pa.reduce((s, r) => s + r[6], 0), sy = pa.reduce((s, r) => s + r[7], 0);
    return {
      pa, ru: rows(X.ru).map(r => [r[0], r[1], r[2], r[3], r[4]]).sort((a, b) => b[1] - a[1] || b[2] - a[2]),
      rc: rows(X.rc).map(r => [r[0], r[1], r[2], r[3], r[4], r[5]]).sort((a, b) => b[3] - a[3] || b[1] - a[1]),
      fu: rows(X.fu), df: rows(X.df).sort((a, b) => b[1] - a[1] || b[2] - a[2]), ki: rows(X.ki).map(r => [r[0], r[1], r[2], r[3], r[4], r[5]]),
      pu: rows(X.pu), kr: rows(X.kr).sort((a, b) => b[1] - a[1]), pr: rows(X.pr),
      tm: [X.fdr, X.fdp, X.fdx, X.c3, X.a3, X.c4, X.a4, X.plays, py - sy, ry, sk, sy, X.pen, X.penY, X.to, X.rzt, X.rz, Math.round(X.top)],
    };
  });
  return res;
}
