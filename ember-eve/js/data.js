// Everything that is a number or a name. Upgrade text is generated from the
// numbers, so what a card says is always what it does.
(function (EE) {
  const D = (EE.data = {});
  const pct = (v) => Math.round(Math.abs(v) * 100) + '%';

  // Weapon stats. `up` holds the additions for levels 2 to 6.
  D.weapons = {
    match: { name: 'Matchsticks', noun: ['match', 'matches'], pair: 'flint', evo: 'roman', desc: 'Strikes a burning match at the nearest creature.', base: { dmg: 14, cd: 0.95, n: 1, pierce: 0, spd: 470, burn: 4 }, up: [{ n: 1 }, { dmg: 5, burn: 2 }, { pierce: 1, cd: -0.1 }, { n: 1, dmg: 3 }, { n: 1, dmg: 6, burn: 4 }] },
    bells: { name: 'Sleigh Bells', noun: ['ring', 'rings'], pair: 'cocoa', evo: 'toll', desc: 'Rings out around you and shoves the pack back.', base: { dmg: 12, cd: 1.8, n: 1, r: 110, kb: 210 }, up: [{ dmg: 5 }, { r: 16, kb: 40 }, { cd: -0.3, dmg: 4 }, { r: 18, dmg: 5 }, { n: 1, dmg: 5 }] },
    holly: { name: 'Holly Wreath', noun: ['leaf', 'leaves'], pair: 'scarfi', evo: 'crown', desc: 'Thorned leaves circle you and cut whatever they touch.', base: { dmg: 10, n: 2, r: 78, size: 14, spin: 2.7 }, up: [{ n: 1 }, { dmg: 5 }, { n: 1, r: 8 }, { dmg: 6, spin: 0.4 }, { n: 2 }] },
    globe: { name: 'Snow Globe', noun: ['globe', 'globes'], pair: 'wax', evo: 'shaken', desc: 'Lobs a globe that bursts and chills everything near it.', base: { dmg: 24, cd: 2.6, n: 1, r: 72, slow: 1.8 }, up: [{ dmg: 9 }, { r: 14, slow: 0.4 }, { n: 1 }, { dmg: 13, cd: -0.3 }, { n: 1, r: 10 }] },
    ginger: { name: 'Gingerbread Guard', noun: ['guard', 'guards'], pair: 'key', evo: 'batch', desc: 'Baked soldiers run at the enemy and go off with a bang.', base: { dmg: 30, cd: 3.4, n: 1, r: 58, spd: 190 }, up: [{ n: 1 }, { dmg: 12 }, { cd: -0.5, r: 8 }, { n: 1, dmg: 8 }, { n: 1, dmg: 12 }] },
    cane: { name: 'Candy Cane', noun: ['cane', 'canes'], pair: 'skate', evo: 'cyclone', desc: 'Flies out, cuts through everything, and comes back.', base: { dmg: 17, cd: 1.75, n: 1, spd: 420, size: 20 }, up: [{ dmg: 7 }, { n: 1 }, { size: 5, dmg: 5 }, { cd: -0.25, dmg: 6 }, { n: 1, dmg: 6 }] },
    star: { name: 'Falling Star', noun: ['star', 'stars'], pair: 'sixpence', evo: 'north', desc: 'Pulls a star out of the sky onto a random creature.', base: { dmg: 30, cd: 2.0, n: 1, r: 48 }, up: [{ n: 1 }, { dmg: 13 }, { r: 10, cd: -0.2 }, { n: 1, dmg: 8 }, { n: 1, dmg: 14 }] },
    ember: { name: 'Hearth Trail', noun: ['ember', 'embers'], pair: 'ribbon', evo: 'wildfire', desc: 'Your footsteps leave coals that burn anything crossing them.', base: { dmg: 8, r: 27, dur: 2.6 }, up: [{ dmg: 4 }, { r: 6, dur: 0.4 }, { dmg: 5 }, { r: 6, dur: 0.6 }, { dmg: 9 }] },
    icicle: { name: 'Icicle Lance', noun: ['lance', 'lances'], pair: 'horseshoe', evo: 'glacier', desc: 'Hurls ice through the thickest part of the crowd.', base: { dmg: 27, cd: 1.6, n: 1, spd: 640, slow: 0.9, size: 13 }, up: [{ dmg: 10 }, { n: 1 }, { cd: -0.25, size: 3 }, { dmg: 14 }, { n: 1, dmg: 8 }] },
    // Evolutions replace the weapon they grew from.
    roman: { evolved: 'match', name: 'Roman Candle', noun: ['shot', 'shots'], icon: 'match', desc: 'A stream of fireworks. Every shot bursts.', base: { dmg: 30, cd: 0.62, n: 4, pierce: 1, spd: 560, burn: 14, r: 52 } },
    toll: { evolved: 'bells', name: 'Midnight Toll', noun: ['ring', 'rings'], icon: 'bells', desc: 'One vast bell. It stuns the crowd and warms you with every stroke.', base: { dmg: 46, cd: 1.5, n: 2, r: 215, kb: 230, stun: 0.55, heal: 0.6 } },
    crown: { evolved: 'holly', name: 'Evergreen Crown', noun: ['leaf', 'leaves'], icon: 'holly', desc: 'Two wreaths turn against each other and swat shots from the air.', base: { dmg: 44, n: 14, r: 96, size: 19, spin: 3.5 } },
    shaken: { evolved: 'globe', name: 'Shaken World', noun: ['globe', 'globes'], icon: 'globe', desc: 'Each globe opens a blizzard that drags creatures into its eye.', base: { dmg: 60, cd: 2.1, n: 2, r: 118, slow: 2.4, dur: 2.8 } },
    batch: { evolved: 'ginger', name: 'The Whole Batch', noun: ['guard', 'guards'], icon: 'ginger', desc: 'When a guard goes off, two smaller ones climb out of the crumbs.', base: { dmg: 74, cd: 2.4, n: 4, r: 74, spd: 235 } },
    cyclone: { evolved: 'cane', name: 'Peppermint Cyclone', noun: ['cane', 'canes'], icon: 'cane', desc: 'Giant canes spiral out from you without stopping.', base: { dmg: 40, cd: 0.5, n: 2, size: 34, spd: 400 } },
    north: { evolved: 'star', name: 'North Star', noun: ['star', 'stars'], icon: 'star', desc: 'Every star splits into three and leaves the snow burning.', base: { dmg: 82, cd: 1.4, n: 4, r: 66 } },
    wildfire: { evolved: 'ember', name: 'Wildfire', noun: ['ember', 'embers'], icon: 'ember', desc: 'The trail roars up behind you, and each coal ends in a blast.', base: { dmg: 27, r: 46, dur: 3.2 } },
    glacier: { evolved: 'icicle', name: 'Glacier', noun: ['wall', 'walls'], icon: 'icicle', desc: 'Walls of ice erupt through the crowd on both sides and freeze what they hit.', base: { dmg: 110, cd: 1.25, n: 2, size: 44, slow: 2, stun: 0.8 } },
  };
  D.WMAX = 6;

  // Passive trinkets. `add` is applied once per level.
  D.passives = {
    flint: { name: 'Flint', max: 5, add: { might: 0.1 }, desc: 'Everything you throw hits harder.' },
    wax: { name: 'Beeswax', max: 5, add: { area: 0.1 }, desc: 'Bigger blasts, rings and blades.' },
    key: { name: 'Clockwork Key', max: 5, add: { haste: 0.08 }, desc: 'Wound tighter. Weapons fire sooner.' },
    skate: { name: 'Skates', max: 5, add: { speed: 0.08 }, desc: 'Move faster.' },
    scarfi: { name: 'Wool Scarf', max: 5, add: { armor: 1, maxhp: 12 }, desc: 'Knitted thick against teeth and weather.' },
    cocoa: { name: 'Cocoa', max: 5, add: { regen: 0.4 }, desc: 'Something hot. You heal over time.' },
    horseshoe: { name: 'Horseshoe', max: 5, add: { magnet: 0.3, growth: 0.06 }, desc: 'Sparks come to you from further off.' },
    sixpence: { name: 'Lucky Sixpence', max: 5, add: { crit: 0.07, greed: 0.12 }, desc: 'Some blows land twice as hard.' },
    ribbon: { name: 'Long Ribbon', max: 5, add: { dur: 0.14 }, desc: 'Fires, frosts and chills last longer.' },
    wicks: { name: 'Twin Wicks', max: 2, add: { amount: 1 }, desc: 'One more of everything you throw.' },
  };
  D.SLOTS = 5;

  D.statText = {
    might: (v) => `+${pct(v)} damage`, area: (v) => `+${pct(v)} size`, haste: (v) => `${pct(v)} faster attacks`, speed: (v) => `+${pct(v)} move speed`,
    armor: (v) => `+${v} armour`, maxhp: (v) => `+${v} health`, regen: (v) => `+${v.toFixed(1)} health per second`, magnet: (v) => `+${pct(v)} pickup reach`,
    growth: (v) => `+${pct(v)} experience`, crit: (v) => `+${pct(v)} critical chance`, greed: (v) => `+${pct(v)} sixpences`, dur: (v) => `+${pct(v)} duration`,
    amount: (v) => `+${v} to every volley`, dash: (v) => `dash returns ${pct(v)} sooner`, reroll: (v) => `+${v} reroll${v > 1 ? 's' : ''} each night`, revive: () => 'get up once when you fall', luck: (v) => `+${pct(v)} better gifts`,
  };
  const wText = {
    dmg: (v) => `+${v} damage`, n: (v, w) => `+${v} ${w.noun[v > 1 ? 1 : 0]}`, cd: (v) => `ready ${Math.abs(v)}s sooner`, r: (v) => `+${v} radius`, kb: () => 'harder shove',
    pierce: (v) => `passes through ${v} more`, burn: (v) => `+${v} burn per second`, size: () => 'larger', spin: () => 'spins faster', slow: (v) => `chills ${v}s longer`, dur: (v) => `lasts ${v}s longer`,
  };
  D.upText = (id, lvl) => { // text for going to `lvl`
    const w = D.weapons[id];
    if (lvl === 1) return w.desc;
    const t = Object.entries(w.up[lvl - 2]).map(([k, v]) => wText[k](v, w)).join(', ');
    return t[0].toUpperCase() + t.slice(1);
  };
  D.addText = (add) => { const t = Object.entries(add).map(([k, v]) => D.statText[k](v)).join(', '); return t[0].toUpperCase() + t.slice(1); };

  D.heroes = {
    wick: { name: 'Wick', role: 'Lamplighter', weapon: 'match', cost: 0, stats: { area: 0.1 }, text: 'Walks the lamps every night. Steady hands, warm coat.' },
    bram: { name: 'Bram', role: 'Bell-ringer', weapon: 'bells', cost: 120, stats: { maxhp: 40, armor: 1, speed: -0.08 }, text: 'Forty winters in the belfry. Hard to move, harder to hush.' },
    tilda: { name: 'Tilda', role: 'Skater', weapon: 'cane', cost: 260, stats: { speed: 0.18, dash: 0.3, maxhp: -15 }, text: 'Never once been caught. Does not slide on ice.' },
    oskar: { name: 'Oskar', role: 'Baker', weapon: 'ginger', cost: 420, stats: { haste: 0.1, regen: 0.3 }, text: 'Up at three regardless. Brought the whole tray.' },
    kit: { name: 'Kit', role: 'Stray', weapon: 'star', cost: 0, unlock: 'cat', stats: { crit: 0.15, speed: 0.1, maxhp: -25 }, text: 'Followed you home after the big one ran. Beat the Yule Cat to meet Kit.' },
  };

  // Permanent upgrades bought with sixpences at the hearth.
  D.hearth = {
    might: { name: 'Seasoned Kindling', icon: 'flint', max: 5, cost: 40, add: { might: 0.05 } },
    maxhp: { name: 'Hearty Supper', icon: 'ginger', max: 5, cost: 30, add: { maxhp: 10 } },
    armor: { name: 'Darned Socks', icon: 'scarfi', max: 3, cost: 80, add: { armor: 1 } },
    regen: { name: 'Second Helping', icon: 'cocoa', max: 4, cost: 50, add: { regen: 0.2 } },
    speed: { name: 'Greased Runners', icon: 'skate', max: 4, cost: 45, add: { speed: 0.04 } },
    haste: { name: 'Oiled Springs', icon: 'key', max: 4, cost: 70, add: { haste: 0.03 } },
    magnet: { name: 'Lucky Nail', icon: 'horseshoe', max: 4, cost: 30, add: { magnet: 0.2 } },
    growth: { name: 'Winter Tales', icon: 'wax', max: 5, cost: 45, add: { growth: 0.05 } },
    greed: { name: 'Deep Pockets', icon: 'sixpence', max: 5, cost: 35, add: { greed: 0.15 } },
    dash: { name: 'Quick Step', icon: 'ribbon', max: 3, cost: 60, add: { dash: 0.12 } },
    reroll: { name: 'Change of Heart', icon: 'globe', max: 3, cost: 70, add: { reroll: 1 } },
    revive: { name: 'Banked Embers', icon: 'ember', max: 1, cost: 320, add: { revive: 1 } },
  };
  D.hearthCost = (id, lvl) => Math.round((D.hearth[id].cost * (1 + lvl * 0.9)) / 5) * 5;

  // Creatures. hp grows with the hour; see sim.hpScale.
  D.foes = {
    gnome: { name: 'Sour Gnome', hp: 12, spd: 58, dmg: 7, r: 13, xp: 1, mass: 1, ai: 'chase', fr: 4, text: 'Nobody left porridge out this year. They noticed.' },
    gnomeb: { name: 'Bitter Gnome', hp: 32, spd: 64, dmg: 9, r: 13, xp: 2, mass: 1.2, ai: 'chase', fr: 4, text: 'The same gnome, a few winters further along.' },
    raven: { name: 'Hunger Raven', hp: 8, spd: 130, dmg: 5, r: 12, xp: 1, mass: 0.6, ai: 'flit', fr: 4, fly: 26, text: 'Comes in flocks, leaves with buttons.' },
    wolf: { name: 'Snowlight Wolf', hp: 28, spd: 82, dmg: 10, r: 16, xp: 2, mass: 1.3, ai: 'lunge', fr: 6, text: 'Crouches first. That is your warning.' },
    goat: { name: 'Straw Goat', hp: 62, spd: 72, dmg: 15, r: 19, xp: 3, mass: 2, ai: 'ram', fr: 6, straw: 1, text: 'Built for the square, woke up angry. Burns very well.' },
    snowman: { name: 'Grudge Snowman', hp: 105, spd: 44, dmg: 16, r: 23, xp: 4, mass: 3, ai: 'chase', fr: 0, split: 1, text: 'Knock it down and the pieces keep coming.' },
    snowhead: { name: 'Rolling Head', hp: 16, spd: 104, dmg: 8, r: 14, xp: 1, mass: 0.8, ai: 'chase', fr: 0, roll: 1, text: 'Still furious about the carrot.' },
    nut: { name: 'Nutcracker', hp: 66, spd: 56, dmg: 12, r: 16, xp: 4, mass: 2, ai: 'shoot', fr: 4, text: 'Stops, aims, spits. Keep moving.' },
    wight: { name: 'Frost Wight', hp: 50, spd: 80, dmg: 10, r: 16, xp: 3, mass: 99, ai: 'chase', fr: 4, ghost: 1, chill: 1, text: 'Cannot be shoved. Its touch slows you.' },
    bauble: { name: 'Cracked Bauble', hp: 30, spd: 82, dmg: 22, r: 17, xp: 2, mass: 1, ai: 'bomb', fr: 0, roll: 1, text: 'Rolls close, rattles, then goes off. Hurts its friends too.' },
    kramp: { name: 'Krampling', hp: 88, spd: 100, dmg: 15, r: 16, xp: 4, mass: 1.6, ai: 'hop', fr: 4, text: 'Learning the family trade.' },
    tannen: { name: 'Wrong Tree', hp: 340, spd: 50, dmg: 21, r: 27, xp: 14, mass: 9, ai: 'ambush', fr: 4, text: 'It was not there yesterday. Look for the blink before you walk past.' },
    cat: { name: 'The Yule Cat', hp: 1350, spd: 88, dmg: 16, r: 58, xp: 60, mass: 99, boss: 1, ai: 'cat', text: 'Eats anyone who got no new clothes. Watch where the shadow lands.' },
    mari: { name: 'Mari Lwyd', hp: 9000, spd: 78, dmg: 23, r: 46, xp: 110, mass: 99, boss: 1, ai: 'mari', text: 'The grey mare comes to the door with bells and riddles. She charges in straight lines.' },
    krampus: { name: 'Krampus', hp: 36000, spd: 84, dmg: 27, r: 54, xp: 200, mass: 99, boss: 1, ai: 'krampus', text: 'He holds the dawn back with one hand. Beat him and the sun comes up.' },
  };

  // One entry per minute: creatures per second, crowd floor, and the mix.
  D.waves = [
    { rate: 1.3, min: 14, mix: { gnome: 1 } },
    { rate: 1.9, min: 28, mix: { gnome: 6, raven: 2 } },
    { rate: 2.3, min: 40, mix: { gnome: 6, wolf: 2, raven: 1 } },
    { rate: 1.9, min: 34, mix: { gnome: 3, gnomeb: 3, raven: 2 } },
    { rate: 3.8, min: 84, mix: { gnomeb: 5, snowman: 1.4, bauble: 1.6 } },
    { rate: 4.6, min: 108, mix: { goat: 2.2, gnomeb: 5, nut: 1.2, raven: 2 } },
    { rate: 3.6, min: 84, mix: { wight: 3, gnomeb: 4, snowman: 1 } },
    { rate: 5.8, min: 150, mix: { wolf: 4, wight: 2.4, gnomeb: 3, snowman: 1.4, bauble: 1.4 } },
    { rate: 6.8, min: 180, mix: { kramp: 3, nut: 1.4, goat: 2, gnomeb: 4, wolf: 1 } },
    { rate: 5.2, min: 130, mix: { kramp: 3, wight: 2, bauble: 1, snowman: 1, gnomeb: 2 } },
  ];
  // Set pieces: [second, what, creature, count]
  D.events = [
    [40, 'flock', 'raven', 9], [75, 'elite', 'gnome'], [105, 'ring', 'gnome', 26], [135, 'pack', 'wolf', 5], [155, 'elite', 'gnomeb'],
    [180, 'boss', 'cat'], [205, 'grove', 'tannen', 3], [215, 'flock', 'raven', 16], [245, 'elite', 'snowman'], [265, 'ring', 'gnomeb', 30], [290, 'stampede', 'goat', 9],
    [310, 'elite', 'nut'], [330, 'flock', 'raven', 22], [345, 'stampede', 'goat', 12], [360, 'boss', 'mari'], [390, 'grove', 'tannen', 5], [405, 'ring', 'wight', 22], [430, 'elite', 'goat'], [450, 'pack', 'wolf', 16],
    [470, 'elite', 'wight'], [490, 'stampede', 'goat', 16], [500, 'grove', 'tannen', 6], [510, 'elite', 'kramp'], [522, 'ring', 'kramp', 18], [540, 'boss', 'krampus'],
  ];
  D.NIGHT = 600;

  // Each frost level adds one more line. They stack.
  D.frost = [
    { name: 'Mild', text: 'The usual night.' },
    { name: 'Crisp', text: 'Creatures have 35% more health.', hp: 0.35 },
    { name: 'Bitter', text: 'Creatures hit 35% harder.', dmg: 0.35 },
    { name: 'Biting', text: 'A third more creatures.', rate: 0.33 },
    { name: 'Savage', text: 'Creatures are 12% faster.', spd: 0.12 },
    { name: 'Deathly', text: 'Bosses have 70% more health and you heal half as much.', boss: 0.7, heal: -0.5 },
  ];

  // Goals. `v` reads progress from a finished run or the save file.
  D.deeds = [
    { id: 'k500', name: 'Hold the lane', text: 'Clear 500 creatures in one night', pay: 30, run: (r) => r.kills, goal: 500 },
    { id: 'braz3', name: 'Keep them lit', text: 'Light 3 braziers in one night', pay: 30, run: (r) => r.braziers, goal: 3 },
    { id: 'evo', name: 'Something new', text: 'Evolve a weapon', pay: 40, run: (r) => r.evolved, goal: 1 },
    { id: 'cat', name: 'New socks', text: 'Beat the Yule Cat', pay: 50, run: (r) => r.bosses.includes('cat') | 0, goal: 1 },
    { id: 'mari', name: 'Out-riddled', text: 'Beat Mari Lwyd', pay: 80, run: (r) => r.bosses.includes('mari') | 0, goal: 1 },
    { id: 'dawn', name: 'First light', text: 'Beat Krampus and see the dawn', pay: 150, run: (r) => r.won | 0, goal: 1 },
    { id: 'straw', name: 'Bonfire', text: 'Set fire to 60 straw goats in one night', pay: 60, run: (r) => r.straw, goal: 60 },
    { id: 'evo3', name: 'Full regalia', text: 'Evolve 3 weapons in one night', pay: 90, run: (r) => r.evolved, goal: 3 },
    { id: 'braz7', name: 'String of lights', text: 'Light 7 braziers in one night', pay: 80, run: (r) => r.braziers, goal: 7 },
    { id: 'k3000', name: 'Quiet by morning', text: 'Clear 3,000 creatures in one night', pay: 90, run: (r) => r.kills, goal: 3000 },
    { id: 'frost3', name: 'Thick coat', text: 'See the dawn on Biting or colder', pay: 200, run: (r) => (r.won && r.frost >= 3) | 0, goal: 1 },
    { id: 'polar', name: 'Polar night', text: 'Last 15 minutes in one run', pay: 150, run: (r) => Math.floor(r.time / 60), goal: 15 },
  ];
})(globalThis.EE = globalThis.EE || {});
