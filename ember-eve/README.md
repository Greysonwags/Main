# Ember Eve

A midwinter survival game that runs in the browser. You are a lamplighter on the longest night of the year. You walk, your weapons fire on their own, and everything out of the old stories wants your lantern. Beat Krampus and the sun comes up.

There is nothing to install and nothing to build. Open `index.html` in a current browser with WebGL 2.

## Playing

| | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Walk | WASD, arrows, or hold the mouse button | drag anywhere | left stick |
| Dash | Space, Shift, or right click | Dash button, or tap with a second finger | A |
| Choose a card | 1 to 3, or arrows and Enter | tap | d-pad and A |
| Reroll | R | tap | d-pad and A |
| Pause | Esc or P | pause button | Start |
| Walk for me | T | Auto button | |

- Pick upgrades when you level up. A weapon at level 6 evolves if you also carry its partner trinket. The Almanac on the title screen lists every pair.
- Stand by a brazier to light it. It heals you and adds 4% damage for the rest of the night.
- Sixpences survive a loss. Spend them at the Hearth on permanent upgrades, or to hire another hero.
- "Walk for me" steers and picks cards by itself, if you would rather watch.

Progress is saved in the browser you play in. It does not follow you to another device.

## The code

Plain scripts, loaded in order by `index.html`. The graphics are drawn in code when the page loads and the sound is synthesised, so there are no image or audio files. The two typefaces, Grenze Gotisch and Alegreya Sans, come from Google Fonts, with system fallbacks.

| File | What it does |
|---|---|
| `js/data.js` | Every number and name: weapons, trinkets, creatures, waves, deeds |
| `js/sim.js` | The rules. Runs without a screen |
| `js/world.js` | The endless snowfield, made from a seed |
| `js/gl.js` | WebGL 2 renderer: lighting, shadows, footprints, bloom, aurora |
| `js/art.js` | Every sprite and icon, as drawing code |
| `js/view.js` | Turns the state of the rules into a picture |
| `js/title.js` | The title scene and the sunrise |
| `js/audio.js` | Instruments, sound effects and the score |
| `js/ui.js`, `css/style.css` | Menus, cards and readouts |
| `js/save.js` | Saved progress and payouts |
| `js/main.js` | The loop, the controls, and the order of screens |

The music is an arrangement written for this game around the four-note figure of Mykola Leontovych's "Shchedryk", first performed in 1916.

`node tests/balance.js 3` plays three whole nights with each hero using the built-in autoplayer and prints how they went. Use it after changing a number in `data.js`.
