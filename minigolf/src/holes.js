/* The eighteen holes. Coordinates are [x, z] with the tee near the origin and
 * play heading towards -z. Heights are in the same units as lengths; the ball
 * is 0.3 across and the cup 0.6. */
(function (root) {
  'use strict';
  const MG = (root.MG = root.MG || {});
  const { rect: R, circle: C, lane: L, poly: Y, band: B, ellipse: E } = MG.Geom;
  const P = MG.Parts;

  const WORLDS = [
    { id: 'meadow', name: 'Clover Hollow', blurb: 'Windmills, humps and a train that keeps its own timetable.' },
    { id: 'cove', name: 'Cinder Cove', blurb: 'Rafts, cannons and a volcano with a cup in its crater.' },
    { id: 'orbit', name: 'Neon Orbit', blurb: 'Weak gravity, strong opinions. Mind the wormholes.' },
  ];

  const HOLES = [
    // ------------------------------------------------------------ Clover Hollow
    {
      name: 'Warm Welcome', world: 0, par: 2,
      tip: 'Drag back from the ball, aim with the dotted line, let go.',
      tee: [0, 0], cup: [0.5, -12.3],
      floors: [{
        add: [R(0, -4.6, 3, 11.6), C(0, -11.6, 2.8)],
        feats: [{ k: 'hill', c: [0, -5.6], r: [1.7, 1.6], h: 0.4 }, { k: 'bowl', c: [0.5, -12.3], r: 1.5, h: 0.07 }],
      }],
      parts: [P.post(-1.75, -11.1, 0.26, { skin: 'stump' }), P.rough(E(1.9, -10.6, 0.7, 1))],
      coins: [[-1, -5.6], [1, -5.6], [-0.9, -13.2]],
      route: [[0, 0], [0, -9], [0.5, -12.3]],
    },
    {
      name: 'Elbow Room', world: 0, par: 2,
      tip: 'That angled corner is there for a reason.',
      tee: [0.3, 0], cup: [8.4, -9.25],
      floors: [{ add: [Y([[-1.5, 1.2], [1.5, 1.2], [1.5, -7.9], [10, -7.9], [10, -11], [0.9, -11], [-1.5, -8.6]])],
        feats: [{ k: 'ridge', a: [5.4, -11.2], b: [5.4, -7.7], w: 1, h: 0.16 }] }],
      parts: [P.sand(R(3, -8.45, 2, 1.1, { r: 0.4 })), P.post(6.9, -9.9, 0.24)],
      coins: [[-1.05, -4], [3, -10.5], [9.4, -10.4]],
      route: [[0.3, 0], [0.2, -9.5], [8.4, -9.25]],
    },
    {
      name: 'The Old Miller', world: 0, par: 3,
      tip: 'Count the sails, then trust yourself.',
      tee: [0, 0.2], cup: [-1.5, -16.1],
      floors: [{ add: [R(0, -5.1, 3, 12.6), C(0, -14.4, 3.5)],
        feats: [{ k: 'hill', c: [-0.1, -13.7], r: [1.5, 1.1], h: 0.42, rot: 25 }, { k: 'bowl', c: [-1.5, -16.1], r: 1.3, h: 0.06 }] }],
      parts: [
        P.windmill(0, -7.2, 0, { speed: 1.05 }),
        P.water(E(2, -15.4, 0.8, 1.15, 20)),
        P.rough(E(-2.5, -13.4, 0.6, 1.1, -10)),
      ],
      coins: [[-1.1, -3], [0, -7.2], [1.7, -12.7]],
      route: [[0, 0.2], [0, -10.5], [-1.5, -16.1]],
    },
    {
      name: 'Camelback', world: 0, par: 3,
      tip: 'Every hump is a little ruder than the last.',
      tee: [0, 0.3], cup: [0, -17.6],
      floors: [{ add: [R(0, -6.8, 3, 16.2), C(0, -16.8, 3)],
        feats: [
          { k: 'ridge', a: [-2, -3.4], b: [2, -3.4], w: 1.3, h: 0.32 },
          { k: 'ridge', a: [-2, -7], b: [2, -7], w: 1.45, h: 0.55 },
          { k: 'ridge', a: [-2, -11], b: [2, -11], w: 1.7, h: 0.85 },
          { k: 'bowl', c: [0, -17.1], r: 2.6, h: 0.34 }],
      }],
      parts: [P.water(E(-1.25, -5.2, 0.62, 0.55)), P.water(E(1.25, -9, 0.62, 0.6)), P.water(E(-1.25, -13, 0.6, 0.5))],
      coins: [[0.9, -5.2], [-0.9, -9], [0, -11]],
      route: [[0, 0.3], [0, -17.6]],
    },
    {
      name: 'The 5:15 Express', world: 0, par: 3,
      tip: 'It does not stop. Not even for golf.',
      tee: [0, 0.4], cup: [7.2, -1.6],
      floors: [{ add: [L([[0, 1.4], [0, -13], [7.2, -13], [7.2, -3]], 3, { join: 'square' }), C(7.2, -2.4, 2.3)],
        cut: [Y([[-1.6, -12.2], [-1.6, -14.6], [0.8, -14.6]]), Y([[6.4, -14.6], [8.8, -14.6], [8.8, -12.2]])],
        gaps: [R(0, -4.6, 4, 1.15), R(0, -9.4, 4, 1.15), R(7.2, -4.9, 5, 1.15), R(7.2, -9.4, 4, 1.15)],
        feats: [{ k: 'bowl', c: [7.2, -1.6], r: 1.6, h: 0.08 }] }],
      parts: [
        P.train([[-1.5, -4.6], [3.6, -4.6], [9.2, -4.9], [11, -5.4], [11.6, -7.1], [11, -8.9], [9.2, -9.4], [3.6, -9.4], [-1.5, -9.4], [-3.3, -8.9], [-3.9, -7], [-3.3, -5.1]], 4.6, 4),
        P.post(3.6, -13, 0.3, { skin: 'stump' }), P.sand(E(5.6, -11.9, 0.7, 0.4)),
      ],
      coins: [[0, -7], [3.6, -14], [7.2, -7.1]],
      route: [[0, 0.4], [0, -12.8], [7.2, -12.8], [7.2, -1.6]],
    },
    {
      name: 'Loop-de-Loop', world: 0, par: 3,
      tip: 'Hit the arrows straight and hang on.',
      tee: [0, 0.4], cup: [-3.9, -17.6],
      floors: [
        { add: [Y([[-1.4, 1.6], [1.4, 1.6], [1.4, -5], [0.85, -6.4], [0.85, -9.6], [-0.85, -9.6], [-0.85, -6.4], [-1.4, -5]])], wall: 0.4 },
        { add: [Y([[1.05, -7.2], [2.75, -7.2], [2.75, -9], [3.3, -10.5], [3.3, -14.6], [0.6, -14.6], [0.6, -10.5], [1.05, -9]]),
          B(-0.6, -14.6, 1.2, 3.9, 0, 90), R(-3.2, -17.15, 5.3, 2.7), C(-3.9, -17.1, 2.35)], wall: 0.45,
          feats: [{ k: 'bank', c: [-0.6, -14.6], r0: 1.8, r1: 3.9, h: 0.75, a0: 0, a1: 90, fade: 30 }, { k: 'ramp', a: [-0.9, -17], b: [-3, -17], h: 0.35 }, { k: 'bowl', c: [-3.9, -17.6], r: 1.5, h: 0.08 }] },
      ],
      parts: [P.boost(0, -4.4, 1.3, 1.8, 0, 15.5), P.loop(0, -8, 0, 1.9, 1.9)],
      coins: [[0, -4.4], [2, -12.4], [-5.2, -15.9]],
      route: [[0, 0.4], [0, -8], [1.9, -8.4], [1.95, -14.6], [-0.6, -17.15], [-3.9, -17.6]],
    },

    // -------------------------------------------------------------- Cinder Cove
    {
      name: 'Gangplank', world: 1, par: 3, abyss: 'sea', killY: -1.1,
      tip: 'The anchor swings on a steady beat. So should you.',
      tee: [0, 0.2], cup: [1.4, -17.2],
      floors: [
        { add: [R(0, -0.9, 4.2, 4.6)], thin: 0.35, mat: 'dock' },
        { add: [R(0, -6.6, 1.7, 7.6)], thin: 0.25, wall: 0, mat: 'plank' },
        { add: [Y([[-2.6, -10], [2.6, -10], [3.1, -13], [2.9, -16.4], [1.7, -18.9], [-1.7, -18.9], [-2.9, -16.4], [-3.1, -13]])], thin: 0.5, mat: 'deck',
          feats: [{ k: 'bowl', c: [1.4, -17.2], r: 1.2, h: 0.05 }] },
      ],
      parts: [
        P.pendulum(0, -6.6, 0, { h: 3.4, amp: 0.7, period: 2.9, skin: 'anchor' }),
        P.post(0, -13.2, 0.34, { skin: 'mast', h: 3.5 }), P.post(-1.7, -15.4, 0.36, { skin: 'barrel' }), P.post(1.9, -14.4, 0.36, { skin: 'barrel' }),
        P.block(-0.2, -16.3, 1, 0.8, { rot: 18, skin: 'chest' }), P.decor('ship', 0, -14, {}),
      ],
      coins: [[0, -8.4], [-2.2, -12], [-0.4, -17.9]],
      route: [[0, 0.2], [0, -10.6], [1, -13.4], [1.4, -17.2]],
    },
    {
      name: 'Powder Keg', world: 1, par: 3, abyss: 'sea', killY: -1.1,
      tip: 'The cannon never sits still. Choose when to roll in.',
      tee: [0, 0.4], cup: [-1.9, -25.6],
      floors: [
        { add: [R(0, -3.6, 3.2, 10), C(0, -8.6, 1.9)], thin: 0.4, mat: 'dock',
          feats: [{ k: 'bowl', c: [0, -8.6], r: 1.7, h: 0.22 }] },
        { add: [C(0, -24, 4.2)], mat: 'turf', wall: 0.45, thin: 0.6,
          feats: [{ k: 'hill', c: [0.5, -23.6], r: 1.7, h: 0.4 }, { k: 'bowl', c: [-1.9, -25.6], r: 1.5, h: 0.1 }] },
      ],
      cannons: [{ x: 0, z: -8.6, to: [0, -22.4], sweep: { to: [2.3, 0], period: 3.4 }, time: 1.35, r: 0.46 }],
      parts: [
        P.slider(-1.05, -4.4, 0.9, 0.6, [2.1, 0], 3.2, { skin: 'crab', h: 0.45 }),
        P.sand(E(2.2, -25.4, 0.9, 1.2, 25), { f: 1 }), P.post(-0.2, -26.9, 0.3, { skin: 'palm', h: 2.6 }),
      ],
      coins: [[1, -2.4], [-1.7, -22.4], [0.9, -26.6]],
      route: [[0, 0.4], [0, -8.6], [0, -22.4], [-1.9, -25.6]],
    },
    {
      name: 'Crab Walk', world: 1, par: 4, abyss: 'sand', killY: -0.45,
      tip: 'They only go sideways. Use that.',
      tee: [0, 0.4], cup: [-0.3, -16.2],
      floors: [{
        add: [L([[0, 1.6], [0, -7.4], [6.4, -7.4], [6.4, -16], [-0.3, -16]], 3.2, { join: 'square' }), C(-0.5, -16, 2.2)],
        cut: [Y([[-1.7, -6.8], [-1.7, -9.1], [0.6, -9.1]]), Y([[8.1, -8.2], [8.1, -5.7], [5.6, -5.7]]), Y([[8.1, -15.2], [8.1, -17.7], [5.6, -17.7]])],
        feats: [{ k: 'hill', c: [6.4, -11.6], r: [2.2, 1.4], h: 0.3 }],
      }],
      parts: [
        P.slider(-1, -3.6, 1, 0.65, [2, 0], 2.8, { skin: 'crab', h: 0.45 }),
        P.slider(3.3, -6.4, 0.65, 1, [0, -2], 2.5, { skin: 'crab', h: 0.45, phase: 0.3 }),
        P.slider(5.4, -13.6, 1, 0.65, [2, 0], 2.2, { skin: 'crab', h: 0.45, phase: 0.6 }),
        P.slider(2.7, -15, 0.65, 1, [0, -2], 2.9, { skin: 'crab', h: 0.45, phase: 0.1 }),
        P.sand(E(1.6, -6.4, 0.6, 0.4)), P.sand(E(4.6, -16.9, 1.1, 0.5)), P.post(-1.7, -14.9, 0.3, { skin: 'rock' }),
      ],
      coins: [[1.1, -4.8], [6.4, -9.6], [-1.6, -17]],
      route: [[0, 0.4], [0, -7.3], [6.4, -7.3], [6.4, -16], [-0.3, -16.2]],
    },
    {
      name: 'Ferry Tale', world: 1, par: 3, patience: 9, abyss: 'lava', killY: -0.95,
      tip: 'Board while it waits, then get off at the far side.',
      tee: [0, 0.4], cup: [-2.6, -21.4],
      floors: [
        { add: [R(0, -2, 3.2, 7.2)], gaps: [R(0, -5.6, 2.9, 0.6)], thin: 0.5, mat: 'stone' },
        { add: [R(0, -7.68, 3.2, 4)], gaps: [R(0, -5.68, 2.9, 0.5), R(0, -9.68, 2.9, 0.5)], thin: 0.3, mat: 'raft',
          move: { to: [0, 0, -5.46], period: 10, dwell: 0.5 }, wall: 0.3 },
        { add: [R(0, -17.4, 3.2, 4.4), C(-1.2, -20.4, 3.1)], gaps: [R(0, -15.2, 2.9, 0.6)], thin: 0.5, mat: 'stone',
          feats: [{ k: 'hill', c: [-0.6, -19.8], r: 1.4, h: 0.3 }, { k: 'bowl', c: [-2.6, -21.4], r: 1.3, h: 0.07 }] },
      ],
      parts: [P.post(-1.1, -3.4, 0.28, { skin: 'rock' }), P.post(0.9, -22.2, 0.3, { skin: 'rock' }), P.sand(E(0.8, -21.1, 0.7, 0.5), { f: 2 }), P.rough(R(0, -7.9, 2.6, 2.2, { r: 0.3 }), { f: 1 })],
      coins: [[1, -4.6], [0, -12.2, 0], [1.1, -19.4]],
      route: [[0, 0.4], [0, -7.7], [0, -13.2], [0, -17], [-2.6, -21.4]],
    },
    {
      name: 'Lava Flume', world: 1, par: 3, abyss: 'lava', killY: -1.4,
      tip: 'Gravity does the driving. You just steer.',
      tee: [0, 0.4, 3], cup: [0.6, -25.6],
      floors: [{
        y: 3, thin: 0.6, mat: 'stone', wall: 0.32,
        add: [R(0, -1, 2.8, 5.2), L([[0, -2], [0, -6], [4.4, -11], [4.4, -15], [0.4, -20]], 2.7), C(0.4, -24, 3.2), L([[0.4, -20], [0.4, -23]], 2.7)],
        gaps: [R(4.4, -13, 4, 2.2), R(0, -5, 4, 1.4)],
        feats: [
          { k: 'ramp', a: [0, -3.2], b: [0, -20.6], h: -3, ease: 'lin' },
          { k: 'trough', a: [0, -4], b: [0, -6], w: 1.35, h: 0.18 },
          { k: 'trough', a: [4.4, -11.5], b: [4.4, -14.6], w: 1.35, h: 0.18 },
          { k: 'bowl', c: [0.6, -25.6], r: 1.4, h: 0.08 }],
      }],
      parts: [
        P.piston(2.2, -8.5, 1.5, 0.45, 3, { rot: 138, skin: 'geyser', dwell: 0.5, y: 1.75, h: 0.9 }),
        P.piston(2.4, -17.5, 1.5, 0.45, 2.6, { rot: 219, skin: 'geyser', dwell: 0.5, phase: 0.4, y: 0.15, h: 0.9 }),
        P.post(-1.2, -23.4, 0.32, { skin: 'rock' }), P.lava(E(2.2, -23.2, 0.7, 0.9)),
      ],
      coins: [[0, -5.2], [4.4, -13], [-1.4, -25.8]],
      route: [[0, 0.4], [0, -6], [4.4, -11], [4.4, -15], [0.4, -20], [0.6, -25.6]],
    },
    {
      name: 'Mount Grumble', world: 1, par: 3, abyss: 'sand', killY: -0.45,
      tip: 'Too soft rolls back. Too hard flies over. Find the middle.',
      tee: [0, 0.4], cup: [0, -15],
      floors: [{
        add: [R(0, -3.2, 3, 9.4), C(0, -15, 7.6)], wall: 0.45,
        feats: [{ k: 'cone', c: [0, -15], r: 5.6, top: 2.05, h: 1.4 }, { k: 'bowl', c: [0, -15], r: 1.95, h: 0.5 }],
      }],
      parts: [
        P.lava([B(0, -15, 6.2, 7.2, 60, 95), B(0, -15, 6.2, 7.2, 265, 300)]),
        P.slider(-1, -4.6, 1, 0.65, [2, 0], 2.6, { skin: 'boulder', h: 0.7 }),
        P.post(2.5, -12.6, 0.34, { skin: 'rock' }), P.post(-2.4, -17.6, 0.34, { skin: 'rock' }), P.post(-3, -12.9, 0.3, { skin: 'rock' }),
      ],
      coins: [[1.1, -1.8], [0, -21.6], [6.6, -15.6]],
      route: [[0, 0.4], [0, -8.6], [0, -15]],
    },

    // --------------------------------------------------------------- Neon Orbit
    {
      name: 'Tilt', world: 2, par: 3, g: 15, abyss: 'space', killY: -6,
      tip: 'Pull the plunger, then let the bumpers argue about it.',
      tee: [4.6, 0.2], cup: [-0.6, -0.4],
      floors: [{
        thin: 0.5, wall: 0.45,
        add: [Y([[-4, 1.4], [3.7, 1.4], [3.7, 1.4], [5.5, 1.4], [5.5, -11.4], [-4, -11.4]]), B(0.75, -11.4, 0, 4.75, -90, 90)],
        inner: [[[3.7, 1.4], [3.7, -9.4]], [[-4, -2.4], [-1.9, -0.75]], [[3.7, -2.4], [0.7, -0.75]]],
        feats: [{ k: 'ramp', a: [0, 0.6], b: [0, -14], h: 2.7, ease: 'lin' }],
      }],
      parts: [
        P.bumper(-1.6, -9.8), P.bumper(1.5, -10.4), P.bumper(0, -7.6), P.bumper(-2.6, -6.4, { r: 0.36 }), P.bumper(2.4, -6.6, { r: 0.36 }),
        P.spinner(-0.2, -4, { len: 1.05, speed: 2.2, skin: 'neon' }),
      ],
      coins: [[-3.2, -11], [0.7, -13.6], [2.9, -3.6]],
      route: [[4.6, 0.2], [4.6, -11], [0.7, -14.2], [-0.6, -5.4], [-0.6, -0.4]],
    },
    {
      name: 'Wormhole Roulette', world: 2, par: 3, g: 14, abyss: 'space', killY: -6,
      tip: 'Three doors. One is kind, one is long, one is rude.',
      tee: [0, 0.4], cup: [14.6, -13.4],
      floors: [
        { add: [Y([[-1.6, 1.6], [1.6, 1.6], [1.6, -2.4], [4.6, -5.6], [4.6, -8.4], [-4.6, -8.4], [-4.6, -5.6], [-1.6, -2.4]])], thin: 0.5 },
        { add: [L([[14.6, 1], [14.6, -7]], 3), C(14.6, -11.6, 3.4)], thin: 0.5,
          feats: [{ k: 'hill', c: [14.6, -10.6], r: 1.7, h: 0.35 }, { k: 'bowl', c: [14.6, -13.4], r: 1.3, h: 0.07 }] },
        { add: [L([[7.6, -14.4], [7.6, -10.4], [11.9, -10.4]], 2.4, { join: 'square' })], cut: [Y([[6.3, -10.8], [6.3, -9.1], [8, -9.1]])], thin: 0.5 },
      ],
      portals: [
        { a: [3, -8.4, 180], b: [-4.6, -7, 90], w: 1.25, color: 0, oneWay: true },
        { a: [0, -8.4, 180], b: [14.6, 1, 0], w: 1.25, color: 1, oneWay: true },
        { a: [-3, -8.4, 180], b: [7.6, -14.4, 180], w: 1.25, color: 2, oneWay: true },
      ],
      parts: [
        P.spinner(0, -5.4, { len: 0.95, speed: 1.4, skin: 'neon' }),
        P.slider(13.7, -3.2, 1.1, 0.5, [1.8, 0], 2.6, { skin: 'ufo', h: 0.5 }), P.piston(14.6, -6, 2.8, 0.3, 3, { skin: 'laser', dwell: 0.55 }),
        P.post(12.6, -13, 0.3, { skin: 'asteroid' }), P.boost(7.6, -12.6, 1.1, 1.2, 180, 9, { f: 2 }),
      ],
      coins: [[3.6, -6.4], [14.6, -1.4], [16.8, -12.4]],
      route: [[0, 0.4], [0, -8.2], [14.6, 0.6], [14.6, -8], [14.6, -13.4]],
    },
    {
      name: 'Moon Hop', world: 2, par: 4, g: 9, abyss: 'space', killY: -6,
      tip: 'Low gravity. Long jumps. No refunds.',
      tee: [0, 0.4], cup: [1.2, -29.6],
      floors: [
        { add: [R(0, -4, 3, 11.2)], gaps: [R(0, -9.6, 2.7, 0.6)], thin: 0.5, feats: [{ k: 'ramp', a: [0, -6.4], b: [0, -11.6], h: 1.6 }] },
        { add: [Y([[-2.4, -13.4], [2.4, -13.4], [2.4, -17.2], [1.4, -19.4], [1.4, -21.9], [-1.4, -21.9], [-1.4, -19.4], [-2.4, -17.2]])], gaps: [R(0, -13.4, 4.5, 0.6)], thin: 0.5, wall: 0.5 },
        { add: [C(0, -28.4, 4.1)], y: 1.4, thin: 0.5, wall: 0.7, gaps: [R(0, -24.4, 5.4, 1.4)], feats: [{ k: 'bowl', c: [0.6, -29], r: 3.4, h: 0.4 }] },
      ],
      parts: [P.spring(0, -20.6, 1.15, 7.2, { f: 1 }), P.post(-1.6, -15.6, 0.3, { skin: 'asteroid' }), P.post(1.6, -15.6, 0.3, { skin: 'asteroid' }), P.spinner(-1.6, -28.8, { len: 0.85, speed: 1.6, skin: 'neon' })],
      coins: [[0, -11.9, 1.6], [1.7, -16.8], [0, -23.4, 2.6]],
      route: [[0, 0.4], [0, -9.4], [0, -15], [0, -20.6], [0, -26], [1.2, -29.6]],
    },
    {
      name: 'Slingshot', world: 2, par: 3, g: 14, abyss: 'space', killY: -6,
      tip: 'Planets pull. The dark one does not give back.',
      tee: [-3.4, 0.2], cup: [3.2, -17.6],
      floors: [{ add: [R(0, -8.8, 10.4, 20.6, { r: 2.6 })], thin: 0.5, wall: 0.4, feats: [{ k: 'bowl', c: [3.2, -17.6], r: 1.3, h: 0.07 }] }],
      parts: [
        P.well(-1.6, -6, 3.6, 20, { skin: 'ringed' }), P.post(-1.6, -6, 0.8, { skin: 'planetA', h: 1 }),
        P.well(3, -10.6, 3.2, 18, { skin: 'planet' }), P.post(3, -10.6, 0.7, { skin: 'planetB', h: 1 }),
        P.well(-2.4, -13.8, 3, 26, { skin: 'hole' }), { zones: [{ k: 'water', skin: 'void', s: C(-2.4, -13.8, 0.72) }] },
        P.block(0.2, -15.2, 0.4, 3, { rot: 24, skin: 'neonwall' }),
      ],
      coins: [[-4.2, -8.6], [0.8, -8], [-0.2, -18.2]],
      route: [[-3.4, 0.2], [-4.2, -6], [0.6, -9], [0.8, -13], [3.2, -17.6]],
    },
    {
      name: 'Night Shift', world: 2, par: 5, g: 16, abyss: 'space', killY: -6,
      tip: 'The button opens the gate. The belts have other plans.',
      tee: [0, 0.4], cup: [-6.6, -14],
      floors: [{
        thin: 0.5, wall: 0.4,
        add: [R(0, -4.4, 3.2, 11.6), R(1.6, -9.6, 8.4, 4.4), R(4.2, -4.4, 3.2, 8), R(-1.2, -14.1, 14, 4.6), C(-6.6, -14, 2.5)],
        cut: [R(2.1, -3.8, 1, 7.6)],
        inner: [[[-2.6, -11.8], [-0.7, -11.8]], [[0.7, -11.8], [5.8, -11.8]]],
        feats: [{ k: 'bowl', c: [-6.6, -14], r: 1.4, h: 0.08 }],
      }],
      parts: [
        P.belt(0, -4.2, 2.2, 2.9, 90, 3.4), P.button(4.2, -1.6, 'shift'), P.gate(0, -11.8, 1.4, 0, 'shift'),
        P.belt(4.2, -5.6, 2.9, 2, 0, 2.6),
        P.piston(-2.2, -14.1, 0.5, 4.3, 2.8, { skin: 'crusher', dwell: 0.45, h: 1 }), P.belt(2.2, -15.2, 1.6, 4, 90, 3),
      ],
      coins: [[4.2, -0.9], [5.2, -14.2], [-0.9, -15.6]],
      route: [[0, 0.4], [0, -9.4], [4.2, -9.4], [4.2, -1.6]],
      routeAfter: { flag: 'shift', pts: [[4.2, -1.6], [4.2, -9.4], [0, -10.6], [0, -13.6], [-6.6, -14]] },
    },
    {
      name: 'The Grand Contraption', world: 2, par: 4, g: 16, abyss: 'space', killY: -6,
      tip: 'Everything at once. Breathe out, then putt.',
      tee: [0, 0.4], cup: [-9.8, -8.6],
      floors: [
        { add: [R(0, -4.4, 3, 12), Y([[-0.95, -10], [0.95, -10], [0.95, -14.4], [-0.95, -14.4]])], thin: 0.5, wall: 0.4 },
        { add: [L([[2.1, -12], [2.1, -18.4], [7, -18.4]], 2.2, { join: 'square' }), C(8, -18.4, 1.8)], cut: [Y([[0.9, -17.4], [0.9, -19.7], [3.2, -19.7]])], thin: 0.5, wall: 0.45, feats: [{ k: 'bowl', c: [8, -18.4], r: 1.6, h: 0.2 }] },
        { add: [C(-9.4, -9.6, 3.9)], thin: 0.6, wall: 0.55, y: 0, feats: [{ k: 'bowl', c: [-9.8, -8.6], r: 2.4, h: 0.3 }] },
      ],
      cannons: [{ x: 8, z: -18.4, to: [-9.4, -10.4], sweep: { to: [0, 1.8], period: 3.2 }, time: 1.8, r: 0.5 }],
      parts: [
        P.windmill(0, -4.6, 0, { speed: 1.25, skin: 'satellite' }), P.boost(0, -8.6, 1.4, 1.6, 0, 15), P.loop(0, -12.6, 0, 1.9, 2.1),
        P.spinner(5.2, -18.4, { len: 0.8, speed: 1.6, skin: 'neon' }), P.bumper(-11.4, -11.4, { r: 0.36 }), P.bumper(-7.6, -7.4, { r: 0.36 }),
      ],
      coins: [[0, -8.6], [2.1, -16.6], [-9, -12.4]],
      route: [[0, 0.4], [0, -12.6], [2.1, -13], [2.1, -18.4], [8, -18.4], [-9.4, -10.4], [-9.8, -8.6]],
    },
  ];

  MG.WORLDS = WORLDS;
  MG.HOLES = HOLES.map((h, i) => MG.hole(Object.assign({ id: i, theme: WORLDS[h.world].id }, h)));
})(typeof window !== 'undefined' ? window : globalThis);
