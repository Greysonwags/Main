# Loopy Links

A 3D mini golf game that runs in the browser. No build step and no network
access needed: open `index.html` and play.

![The Old Miller, hole 3](docs/screenshot.jpg)

## What is in it

- **The tour**: eighteen handmade holes in three worlds. Clover Hollow has
  windmills, humps, a train and a loop. Cinder Cove has rafts, crabs, a cannon
  and a volcano. Neon Orbit has low gravity, wormholes, planets and a pinball
  table.
- **One to four players**, any of them people sharing the device or computer
  players at three strengths. Balls collide, and being knocked in counts.
- **The Gauntlet**: endless generated holes with a limited bank of strokes and
  a choice of perks after every second hole.
- **Daily three**: a new three-hole round each day, picked by the date.
- Coins, 13 balls, 6 trails, 16 badges, replays, and sound and music that are
  synthesised as you play.

Progress is saved in the browser. A round can be picked up later from the start
of the hole you left.

## Controls

| | Mouse or touch | Keyboard |
| --- | --- | --- |
| Putt | press on the ball, pull back, let go | hold <kbd>Space</kbd>, let go |
| Aim | direction of the pull | <kbd>←</kbd> <kbd>→</kbd>, with <kbd>Shift</kbd> for fine steps |
| Look | drag anywhere else | <kbd>↑</kbd> <kbd>↓</kbd> |
| Zoom | wheel or pinch | |
| Map, pause | buttons at the top right | <kbd>M</kbd>, <kbd>Esc</kbd> |

## Tests

```bash
node tests/run.js
```

This needs only Node. It checks the physics rules, proves that each of the
eighteen holes can be finished within par, and does the same for a set of
generated holes.

## How it is put together

Plain scripts, loaded in order by `index.html`, that share one global `MG`.

| File | Job |
| --- | --- |
| `src/physics.js` | Ball, floors, walls, moving parts, loops, portals, cannons. Fixed steps of 1/240 s, so the same putt always ends in the same place. |
| `src/parts.js`, `src/holes.js` | Obstacles, and the eighteen holes built from them. |
| `src/solver.js` | Finds strokes by playing them through the physics. Used by the computer players, the generator and the tests. |
| `src/gen.js` | Builds new holes and only hands out ones the solver has finished. |
| `src/gfx.js`, `props.js`, `course.js`, `env.js`, `post.js`, `balls.js`, `fx.js` | Everything drawn in 3D. Textures and models are made in code. |
| `src/audio.js` | Sound effects and music. |
| `src/game.js` | Rounds, turns, aiming, camera, replays. |
| `src/ui.js`, `css/style.css` | Menus, scorecards and the display during play. |
| `src/save.js` | Saved progress and badges. |

To add a hole, append a design to `HOLES` in `src/holes.js` and run the tests.

## Credits

Bundled in `vendor/` and `fonts/`, each with its licence:
[three.js](https://threejs.org) r159,
[polygon-clipping](https://github.com/mfogel/polygon-clipping), and the typefaces
[Bungee](https://fonts.google.com/specimen/Bungee) and
[Figtree](https://fonts.google.com/specimen/Figtree).
