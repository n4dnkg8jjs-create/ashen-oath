# Feel lab: movement, combat, gore (art-free)

Open `index.html` to play the sandbox. Open `index.html?test=carnage` (or combo, arterial, wall, footprints, drying, movement) to step a scripted test.
Controls: WASD move, mouse aim, LMB combo, hold RMB for a charged heavy, SPACE roll, R reset, F1 live tuning panel (`[` `]` select, `-` `=` adjust).

## Files
- `src/core.js`: resolution, `TUNE` (every feel number), buffered input, spring/shake camera
- `src/player.js`: knight controller: accel/turn/skid, lean, squash, roll + i-frames, combo/heavy, cancel windows, aim assist, swept-arc hits
- `src/enemy.js`: placeholder demon built from parts, hit reactions, dismemberment (decap / bisect / limb)
- `src/blood.js`: droplets, directional splats, floor fluid sim (flow, gloss, drying), wall spatter + drips, arterial spurts, mist, footprints, gibs
- `src/fx.js`: dust, sparks, impact stars, slash arcs/marks, afterimages
- `src/game.js`: loop, hitstop/slow-mo orchestration, render order, scripted tests
- `tools/record.js` + `tools/gif.py`: deterministic test recording

## Dropping in your sprites
- Knight: replace `Knight.makeSprite()` / `drawBody()` / `drawSword()`. The body is drawn anchored at the feet, rotated for lean/roll and scaled for squash.
- Enemy: replace the `PART` canvases (head, torso, arms, legs, and the `*Cut` variants with a raw cross-section). `die()` turns them into gibs.
- Gibs take any canvas and are rotated at draw time (mixels allowed).
