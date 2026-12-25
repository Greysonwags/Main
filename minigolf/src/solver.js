/* Shot planning by trial: play many candidate strokes through the real physics
 * and keep the good ones. Computer players use it with their aim smudged, the
 * endless mode uses it to prove a generated hole can be finished, and the
 * tests use it on the eighteen holes. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});

  /** Lower is better. Holed beats everything; hazards cost about a stroke. */
  function score(world, b, how, strokeCost, flags) {
    if (how === 'holed') return -100;
    if (how === 'out' || how === 'timeout') return 60 + strokeCost;
    return world.remaining(b.x, b.y, b.z, flags);
  }

  /** Play one stroke on a copy of the state, starting `wait` seconds from now. */
  function tryShot(world, S, i, angle, speed, wait, maxTime) {
    const C = MG.World.clone(S);
    // Only the shooter matters for planning, but others can be in the way.
    for (let t = 0; t < wait; t += MG.DT) world.step(C, null);
    const b = C.balls[i];
    if (b.mode !== 'free') return { how: 'out', C, b };
    world.strike(C, b, angle, speed);
    const how = world.settle(C, i, maxTime || 14, null);
    return { how, C, b };
  }

  /** Direction from the ball towards the next bend in the route. */
  function routeAngle(world, b, flags, ahead) {
    const route = world.routeFor(flags), { pts, rest } = route;
    const left = world.remaining(b.x, b.y, b.z, flags) - (world.route.after && route === world.route ? world.route.after.len : 0);
    let i = 0;
    while (i < pts.length - 2 && rest[i + 1] > left - (ahead || 0.8)) i++;
    const p = pts[i + 1];
    return Math.atan2(p[0] - b.x, -(p[2] - b.z));
  }

  /**
   * Generator that searches for a stroke. Yields between simulations so the
   * caller can spread the work over frames; returns the best shot found.
   * opts: { waits, coarse, refine, rand, enough, steady }
   * With steady = { aim, power }, the best few strokes are replayed with that
   * much wobble and the one with the lowest expected score wins, so a player
   * who knows their limits lays up instead of going for a one-in-ten miracle.
   */
  function* plan(world, S, i, opts) {
    const o = Object.assign({ waits: [0], coarse: 90, refine: 60, rand: Math.random, enough: -100 }, opts);
    const b0 = S.balls[i], results = [];
    const cupA = Math.atan2(world.cup.x - b0.x, -(world.cup.z - b0.z)), cupD = Math.hypot(world.cup.x - b0.x, world.cup.z - b0.z);
    const ahead = routeAngle(world, b0, S.flags);
    const test = (angle, speed, wait) => {
      const r = tryShot(world, S, i, angle, speed, wait);
      const s = score(world, r.b, r.how, 20, r.C.flags);
      const res = { angle, speed, wait, score: s, how: r.how };
      results.push(res);
      return res;
    };
    const need = o.steady ? 4 : 1, done = () => results.filter((r) => r.score <= o.enough).length >= need;
    const pickWait = () => o.waits[Math.floor(o.rand() * o.waits.length)];

    // Straight at the cup when it is close, at a few speeds.
    if (cupD < 9) {
      for (const k of [1, 1.25, 1.6, 0.85]) {
        test(cupA, Math.min(MG.MAX_SPEED, k * Math.sqrt(2 * 2.4 * cupD + 1.2)), o.waits[0]);
        yield results.length;
        if (done()) break;
      }
    }
    const speeds = [4, 6.5, 9, 11.5, 14.5, 18, 21];
    for (let n = 0; n < o.coarse && !done(); n++) {
      // Two thirds of the search looks down the route, the rest anywhere.
      const angle = n % 3 < 2 ? ahead + (o.rand() - 0.5) * 1.1 : o.rand() * MG.TAU;
      test(angle, speeds[n % speeds.length] * (0.88 + o.rand() * 0.24), pickWait());
      yield results.length;
    }
    for (let n = 0; n < o.refine && !done(); n++) {
      results.sort((a, b) => a.score - b.score);
      const base = results[Math.floor(o.rand() * Math.min(6, results.length))], k = 1 - (0.75 * n) / o.refine;
      test(base.angle + (o.rand() - 0.5) * 0.24 * k, MG.clamp(base.speed * (1 + (o.rand() - 0.5) * 0.3 * k), 0.7, MG.MAX_SPEED), o.rand() < 0.7 ? base.wait : pickWait());
      yield results.length;
    }
    results.sort((a, b) => a.score - b.score);
    if (!o.steady) return results[0];
    const picks = [], gauss = () => { let s = 0; for (let k = 0; k < 6; k++) s += o.rand(); return (s - 3) * 1.41; };
    for (const r of results) if (picks.length < 9 && picks.every((p) => Math.abs(p.angle - r.angle) > 0.02 || Math.abs(p.speed - r.speed) > r.speed * 0.06)) picks.push(r);
    const toGo = (left) => 1 + left / 13, here = toGo(world.remaining(b0.x, b0.y, b0.z, S.flags));
    for (const p of picks) {
      let sum = 0;
      for (let k = 0; k < 6; k++) {
        const r = tryShot(world, S, i, p.angle + gauss() * o.steady.aim, p.speed * (1 + gauss() * o.steady.power), p.wait);
        sum += r.how === 'holed' ? 0 : r.how === 'rest' ? toGo(world.remaining(r.b.x, r.b.y, r.b.z, r.C.flags)) : 1 + here;
        yield results.length;
      }
      p.value = sum;
    }
    picks.sort((a, b) => a.value - b.value);
    return picks[0];
  }

  /**
   * Beam search for a full solution. Returns { strokes, line } or null.
   * Yields after every simulation, like plan().
   */
  function* solve(world, opts) {
    const o = Object.assign({ maxStrokes: 5, width: 6, tries: 90, seed: 1, waits: [0, 0.6, 1.2, 1.8, 2.5, 3.3, 4.4, 6] }, opts);
    const rnd = MG.rng(o.seed);
    const S0 = world.newState();
    S0.balls.push(world.newBall(world.tee.x, world.tee.z, world.tee.y));
    for (let t = 0; t < 0.4; t += MG.DT) world.step(S0, null);
    let beam = [{ S: S0, line: [], left: world.route.len }];
    for (let stroke = 1; stroke <= o.maxStrokes; stroke++) {
      const next = [];
      for (const node of beam) {
        const b0 = node.S.balls[0], ahead = routeAngle(world, b0, node.S.flags);
        const cupA = Math.atan2(world.cup.x - b0.x, -(world.cup.z - b0.z)), cupD = Math.hypot(world.cup.x - b0.x, world.cup.z - b0.z);
        const local = [];
        for (let n = 0; n < o.tries; n++) {
          let angle, speed, wait = o.waits[Math.floor(rnd.next() * o.waits.length)];
          if (n < 10 && cupD < 11) { angle = cupA + rnd.gauss() * 0.03; speed = Math.sqrt(4.8 * cupD + 1.2) * (0.9 + rnd.next() * 0.9); }
          else if (n < o.tries * 0.45) { angle = ahead + rnd.gauss() * 0.22; speed = 2.5 + rnd.next() * 18.5; }
          else if (n < o.tries * 0.65 || !local.length) { angle = rnd.next() * MG.TAU; speed = 2.5 + rnd.next() * 18.5; }
          else {
            local.sort((a, b) => a.left - b.left);
            const g = local[Math.floor(rnd.next() * Math.min(5, local.length))].shot;
            angle = g.angle + rnd.gauss() * 0.04; speed = MG.clamp(g.speed * (1 + rnd.gauss() * 0.08), 0.8, MG.MAX_SPEED);
            if (rnd.next() < 0.7) wait = g.wait;
          }
          speed = Math.min(speed, MG.MAX_SPEED);
          const r = tryShot(world, node.S, 0, angle, speed, wait);
          yield stroke;
          const shot = { angle, speed, wait };
          if (r.how === 'holed') return { strokes: stroke, line: node.line.concat(shot) };
          if (r.how === 'rest') local.push({ S: r.C, line: node.line.concat(shot), left: world.remaining(r.b.x, r.b.y, r.b.z, r.C.flags), shot });
        }
        next.push(...local);
      }
      // Keep the best, but not several copies of the same resting place.
      next.sort((a, b) => a.left - b.left);
      const kept = [];
      for (const c of next) {
        const b = c.S.balls[0];
        if (kept.every((k) => Math.hypot(k.S.balls[0].x - b.x, k.S.balls[0].z - b.z) > 0.8)) kept.push(c);
        if (kept.length >= o.width) break;
      }
      if (!kept.length) return null;
      beam = kept;
    }
    return null;
  }

  const run = (gen) => { let r = gen.next(); while (!r.done) r = gen.next(); return r.value; };

  MG.Solver = { plan, solve, tryShot, routeAngle, run };
})(typeof window !== 'undefined' ? window : globalThis);
