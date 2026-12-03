# Feel lab: movement, combat, gore, on your sprite pack

Open `index.html` (straight from disk; no server needed) to play the sandbox.
Open `index.html?test=NAME` to step a scripted test: combo, arterial, wall, weapons, spear, pathing, bloater, bosses, carnage, footprints, drying, movement.
Recorded runs of every test are in `tests/*.mp4` (3x, 60 fps sim captured at 30 fps).

Controls:
- WASD move, mouse aim, LMB attack/combo, hold RMB for a charged heavy, SPACE roll.
- 1-4 or Q to switch weapon (sword, flail, halberd, javelin), E to open the chest.
- Spawn: Z demons, X bloaters, C monolith, V ram boss, B monolith boss.
- L toggles lighting, R resets, F1 opens the live tuning panel (`[` `]` select, `-` `=` adjust).

## Your sprites
- `sprites/` is the pack exactly as delivered (guide in `sprites/README.md`).
- After changing anything in it, run `python3 tools/bake.py`.
  - This writes `src/pack_data.js`: every 1x PNG as a data URI plus every JSON.
  - Browsers refuse `fetch()` and canvas pixel reads for `file://` images, and the gore needs pixel reads.
- `src/pack.js` reads the JSON. Frame sizes, anchors, rows (S, SE, E, NE, N, NW, W, SW), per-frame ms, strike frames, `weapon_per_frame`, the javelin's `throw` data and the bloater/sludge behaviour all come from the pack, not from hard-coded numbers.

## How the sheets drive the feel
- **Knight.**
  - Walk and run cycles advance with distance travelled, so the feet don't slide. Footprints land on the contact frames.
  - The roll plays the sheet's dive/tumble/landing, moving `rollDist` over the tumble. The tumble frames are the i-frames.
  - The landing frame cancels into anything.
- **Attacks.**
  - Each hit plays the 6-frame attack strip with its own timing. The first hit is the sheet's; later combo hits shave the wind-up.
  - Damage lands on the sheet's `strike` frame, with a lunge into it that never overshoots the target.
  - Hit shapes: sword is an arc in front, flail is a circle where the ball lands, halberd is a line out to the blade.
  - Holding the heavy freezes the wind-up frame. It trembles, flashes once charged and sparks at the `weapon_per_frame` grip.
- **Javelin.**
  - Spawns at the per-direction release point as the release frame ends.
  - Flies with the pack's speed and gravity. Its lift is solved so it arrives at chest height on the target (the sludge spit's formula).
  - The projectile frame follows its on-screen direction. It sticks in the ground where it lands.
- **Javelin aim.**
  - With the spear equipped, dots show the throw's arc. Point at a demon to aim at that height on it: the end mark turns red over the head.
  - A head hit one-shots anything but a boss (bosses take 2.5x); a body hit does 30, more than any other weapon's single hit.
  - Hits use each frame's own height bands (head found from the eyes, or under the horn roots from behind). Horns and wing tips above the head are flown over, never block.
- **Pathfinding.** One flow field per body size over the walkable map, rebuilt toward the knight a few times a second. Bodies walk straight at him when the way is clear, round rocks and cliffs when it isn't, and sidestep if they stall. Pushing into round obstacles glides round them instead of sticking.
- **Enemies.**
  - Demon: chase/attack on its sheet, hit on column 13.
  - Bloater: trigger distance, swell, fuse, then pop on column 23. The blast chains into other bloaters. Stain and spore cloud follow (slows and chips the knight).
  - Monolith: lashes on frames 14-17.
  - Ram boss: smash on column 18, roar.
  - Monolith boss: lash hits and sludge spits from the JSON. Globs splat, then a puddle hurts while it bubbles.

## Regenerated sprites (source/)
`source/` holds the pack's generator scripts. Three were changed and re-rendered, then copied into `sprites/` and baked:
- `make_demon.py`: a lighter charcoal hide with a brighter violet rim light, so the demon reads on dark ground.
- `make_knight.py`: the sword at rest (idle, walk, run) is carried low at about 45 degrees instead of hanging straight down from the hip (where its point reached his feet and read as a walking cane). It slants out to his side from the front, forward from the side, out and away from behind, so it never crosses his back.
- `make_bloater.py`: chubby at rest on longer legs with thick arms hanging at its sides (the belly more than doubles through the swell, so the blast size is unchanged), darker hide and belly.
Run a script from `source/` (Python 3, Pillow, numpy), copy its sheet, shadow and JSON into `sprites/enemies/<name>/`, then `python3 tools/bake.py`.

## Gore (src/gore.js, src/blood.js)
- **Dismemberment works on any sprite.**
  - The frame a creature dies on is cut along the weapon's line.
  - Sword: decapitation, bisection or a limb. Halberd: split top to bottom. Flail: the top bursts. Javelin: thrown back whole.
- **Each piece gets a torn cross-section.**
  - Dark rim, wet meat, and the spine at the middle of the cut.
  - The lower piece of a horizontal cut shows its cut face as a disc of meat seen from above.
- **Pieces are physical gibs.**
  - Bodies pivot on their base, stand a beat pumping a heartbeat arterial spurt, then topple with a thud.
- **Blood.**
  - Droplets fly in 3D and land as directional splats. Pools flow over a hidden height field, gloss while wet and dry to crust.
  - Footprints, smears and kicked gibs leave trails.
  - Drops hitting a cliff face stick at the height they hit and run down in stick-slip drips into the pool at its foot. The faces come from the tiles' own pixels.

## Files
| file | what it holds |
|---|---|
| `src/core.js` | resolution (640x360), `TUNE` (every feel number), buffered input, spring/shake camera |
| `src/pack.js` | sheet loader, `Sheet` (draw / tint / frame), `Anim` (per-frame ms), 8-direction rows |
| `src/world.js` | the arena from the environment pack (corner materials, cliffs per the rules, props), collision and cliff faces from tile alpha, the light layer |
| `src/player.js` | the knight and the four weapons, the javelin |
| `src/enemy.js` | shared hit reaction, demon, bloater (+ stain, spore cloud), monolith |
| `src/boss.js` | ram boss, monolith boss, sludge |
| `src/gore.js` | sprite slicing and deaths |
| `src/blood.js` | droplets, fluid floor, cliff spatter and drips, arterial spurts, gibs |
| `src/fx.js` | dust, sparks, impact stars, afterimages |
| `src/game.js` | loop, hitstop/slow-mo, render order, sandbox, scripted tests |
| `tools/record.js` | step a test and save its frames: `node tools/record.js <test> <seconds> <outdir> [fps]` |
| `tools/gif.py` | turn frames into a GIF: `python3 tools/gif.py <framedir> <out.gif> [scale] [fps]` |
| `tools/bake.py` | build `src/pack_data.js` from `sprites/` |

To make an MP4 from recorded frames:

```
ffmpeg -framerate 30 -i <outdir>/%04d.png -vf "scale=iw*3:ih*3:flags=neighbor" -c:v libx264 -pix_fmt yuv420p -crf 18 out.mp4
```
