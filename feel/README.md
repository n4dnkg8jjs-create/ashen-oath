# Feel lab: movement, combat, gore, on your sprite pack

Open `index.html` (straight from disk; no server needed) to play the sandbox.
Open `index.html?test=NAME` to step a scripted test: combo, arterial, wall, weapons, spear, jstuck, pathing, bloater, bosses, carnage, footprints, drying, movement, claws, dungeon, bossfight, slide, items, combos.
Recorded runs of every test are in `tests/*.mp4` (3x, the 60 fps sim captured at 30 fps; `claws` and `spear` at the full 60).

Controls:
- WASD move, mouse aim, LMB attack/combo, hold RMB for a charged heavy, SPACE roll.
- 1-4 or Q to switch weapon (sword, flail, halberd, javelin; pressed mid-swing or mid-roll, it switches as that ends), E to open the chest.
- Spawn: Z demons, X bloaters, C monolith, V ram boss, B monolith boss.
- M switches between the dungeon (the default; `?map=clearing` starts in the clearing) and the clearing.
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
  - It points along its on-screen direction at its exact angle, so it turns smoothly through the arc. The pack's 16 frames would snap 22.5 degrees at a time, so the game builds every angle (64 steps) from the pack's own east-facing frame: a pixel-perfect shaft, the head and butt cap three wide, a 1 px outline, lit from the upper left.
  - Its shadow lies along its path on the ground and shortens as it tips up or down. A faint streak of disturbed air trails off the butt.
  - It sticks in the ground where it lands.
- **Javelin impact.** It lands like a thrown weight: heavy knockback, a hop off the feet, a stagger. A normal throw stays stuck in the body it hits, carried with it, and goes down with the corpse; a heavy throw bursts through up to three bodies and sticks in the last. Spear kills leave the body whole (a headshot takes the head about one time in twenty). A normal throw runs clean through a body about one time in three and flies on.
- **Stuck javelins are pinned to the body**, not the ground: the wound is kept relative to the head on the frame it was hit, so it stays in the chest as the body crouches or rears, and turns when it turns.
- **Aim assist.** With nothing under the cursor it takes the demon nearest the line you aim along; in flight the javelin bends a little toward its mark and re-judges its drop.
- **Bosses don't split.** The ram and the monolith boss come down whole.
- **Javelin aim** (forgiving):
  - The demon nearest the cursor (within a magnet radius) is the target. Near or above its head means a headshot aim, otherwise its chest.
  - The throw leads a walking target. The flight is 1.35x the pack's speed, so the arc is flatter. The hit cylinder is generous.
- **Javelin aim, details.**
  - With the spear equipped, dots show the throw's arc. Point at a demon to aim at that height on it: the end mark turns red over the head.
  - A head hit one-shots anything but a boss (bosses take 2.5x); a body hit does 30, more than any other weapon's single hit.
  - Hits use each frame's own height bands (head found from the eyes, or under the horn roots from behind). Horns and wing tips above the head are flown over, never block.
- **Demon attack effects** (`attackFX` / `slashFX` in `src/enemy.js`, drawn in `src/fx.js`). The sheet has no baked slash; the game draws it from `claw_path` in the demon's JSON (the talon tip every quarter phase, per direction).
  - The tell: its eyes flare as it gathers itself, then a glint rings off the raised talons. That's the moment to roll.
  - The pounce: dust kicked back from its feet, dark afterimages trailing the lunge.
  - The slash: a three-talon rake swept along the claw's real path, white-hot at the head cooling through gold and orange to ember red, a translucent smear between the talons. It's drawn behind or in front of the body as the claw passes. Embers fly off.
  - A hit: three claw marks flash across the knight, sparks, and a pale warm hurt flash. A pure white flash would bloom into a blot in the shader and hide the marks.
  - A miss: the talons gouge the ground ahead of where the lunge stops. Three furrows glow, cool to pale scratches, and fade with the blood.
- **Pathfinding.** One flow field per body size over the walkable map, rebuilt toward the knight a few times a second. Bodies walk straight at him when the way is clear, round rocks and cliffs when it isn't, and sidestep if they stall. Pushing into round obstacles glides round them instead of sticking.
- **Enemies.**
  - Demon: chase/attack on its sheet, the hit on the sheet's strike frame.
  - Bloater: trigger distance, swell, fuse, then pop on column 23. The blast chains into other bloaters. Stain and spore cloud follow (slows and chips the knight).
  - Monolith: lashes on frames 14-17.
  - Ram boss: smash on column 18, roar.
  - Monolith boss: lash hits and sludge spits from the JSON. Globs splat, then a puddle hurts while it bubbles.

## The dungeon (source/make_dungeon.py, `paintDungeon` in src/world.js)
Laid out the way top-down dungeon games do it (Enter the Gungeon was the reference):
- **Wall tops are the palest thing**: a band of capstones round every room that draws its shape, with black beyond.
- **Far walls show a face** under their top (cornice, block courses, plinth): 48 px in ordinary rooms, 128 px in the boss chamber, with half pillars. Faces are lighter where the wall turns to the light.
- **Rooms are cut out of rock in 16 px blocks** by a function (`dungeon.solid`), so a round room is a stepped ring. Walls block walkers and catch blood like the cliffs do.
- **Wall tops are drawn in depth order with the bodies**, so a wall nearer the camera hides what is behind it.
- **Stairs** are a flight between two stone curbs: broad treads with a pale nose, risers in shade, darker toward the foot. They only climb north. A flight climbing east or west shows no risers in this view and reads as a flat texture.
- **Roof light** (`dungeon.sky`): daylight falling straight down, shown only as a soft pool where it lands.
- **Floors** (flagstones, bricks, damp flags) are dark and quiet; they use the nature layouts, so the ground code lays them unchanged.
- **Rooms** in the sandbox dungeon, climbing north: the entry hall; a room with four square stone pillars and a small side room off it; a long brick hall; a room that forks into two stairways; an antechamber; the round room; the boss chamber (far wall 190 px).
- **The collapse.** As the knight nears the left stairway the roof groans, dust falls, and it comes down in a heap of blocks. The right one is the way on.
- **The iron door** (`dungeon_door.png`, drawn by `make_dungeon.py`): black cast iron, seven bars, two riveted cross bars, one lock with a brass keyhole. It shuts the antechamber until the knight brings the key (`dungeon_key.png`) from the side room; then it lifts into the lintel.
- **Moss** at the foot of the walls is grown by chance (clump width, height and spacing), not tiled.
- **Behind a wall** the knight's outline shows through it.

## The blood slide (src/player.js, `updateSlide`)
Spilled blood is slick. A roll that comes down in wet blood turns into a slide: he keeps his speed (and gains a little) while there is blood under him, steers in a slow arc, throws a red wake, bowls over any demon in the way (10 damage, knocked up and aside), and can cut out of it with an attack. On dry floor he scrubs to a stop. `TUNE.slideMax` caps the speed.

## Combos and the parry (src/player.js, `hitEnemy` in src/game.js)
- **Light, light, heavy = the cleave** (sword): no charge, a full circle round him, 1.25x damage.
- **Roll, then attack = the thrust**: he comes out of the roll driving at the mark (never through it); 1.6x damage.
- **Slide, then attack**: the cut carries the slide's speed; 1.5x damage.
- **The parry**: cut into a demon between its tell and its slash and the blades clash. It reels for 1.2 s, and for 2.6 s the next blow that lands on it kills it outright.

## Sounds (sounds/, tools/bake_sounds.py)
Recorded CC0 sounds (rubberduck's packs on OpenGameArt; see `sounds/CREDITS.md`) play for swings, hits, clangs, growls, the boss roar, deaths, hurt, pickups, the lock, spells, slams and the book. Steps, gore, splats, the roll and the beam's tick are still synthesised, and everything falls back to the synth where a browser can't decode OGG. `python3 tools/bake_sounds.py` packs `sounds/*.ogg` into `src/sound_data.js`.

## Inventory (src/items.js)
Four dark slots along the bottom edge (no numbers on them): `5` a healing draught (one use, +45), `6` a strength draught (one use: 12 s of 1.6x damage under a black aura while his health drains), `7` takes the Book of the Beam out or puts it away (out, a line of motes shows the aim and holding attack fires), `8` the Book of Weight (a well opens where he aims, drags demons, bodies and blood in for 1.5 s, then closes with a crunch: 22 damage and a throw; 9 s to read again). The draughts share a 6 s cooldown. R refills them in the lab.
- **Holding the book** is a real pose: `KNIGHT_BOOK=1 python3 make_knight.py sword` renders `sprites/knight/book/` (idle, walk, run with both hands out at the chest and nothing in them). The game lays the open book across his hands (drawn from above and turned the way he faces), draws the sheathed sword at his left hip, and turns him with the beam.
- The book turns to the exact aim angle, and the beam leaves from the page itself under an eight-pointed star.
- **Icons** are drawn with shading (`flask`, `tome` in src/items.js), 20 px in 30 px slots.
- **The beam** is a broad violet shaft (about 18 px) with a white heart, running pulses, a flare where it lands and its glow on the floor. It follows the aim slowly, burns what it crosses, lasts about 3 s and refills when the book is shut.

## Bosses (src/boss.js)
- Three stages each, at two thirds and one third of their health (ram 1500, monolith 1600). A blow can't carry past a stage line. Between stages the boss can't be hurt: it roars, throws the knight back and calls in lesser things.
- **Ram.** Stage II adds a charge (a tell, then a straight run; into a wall it's dazed and takes half again as much) and chains two smashes. Stage III is faster, chains three, and each smash sends a shockwave along the ground to roll through.
- **Monolith.** Stage II spits a spread of three and attacks sooner. Stage III spits five and chains a lash into a spit.
- The ram's idle and walk are drawn with an in-between after every key (12 and 16 frames). It sinks before a smash, stretches into it and flattens on landing; it leans into the charge and sways when dazed. Its attack and roar frames are the pack's, unchanged.

## Look and feel
- **Post shader** (`src/post.js`, WebGL; `?post=0` for plain 2D).
  - Lights the scene with a light map: dark ambient, torch pools, hit flashes and a faint light on the knight.
  - Hot pixels (flames, eyes, cracks, spores, slash cores) light themselves and bloom.
  - Grades the image (S-curve, cool shadows, warm light) and adds a soft vignette. No grain.
  - Scrolls by fractions of a pixel, so the camera glides instead of stepping.
- **Smooth motion.** The sim steps at a fixed 60 a second. Frames are drawn between the last two steps (camera, knight, demons, javelins), so motion is even on any display, 60, 120 or 144 Hz.
- **Strike meter.** A bar under the knight fills while a strike recovers (gold while a heavy charges) and blinks when the next one is ready. The same bar sits under the health bar.
- **Clean-up.** Stains fade `bloodLife` (20 s) after they were last freshened, over `bloodFade` (6 s). Bodies and chunks fade `bodyLife` (9 s) after they come to rest. Bloater stains go too.
- **Stuck javelins.** The point is buried, a short stub slants back toward the thrower, and its shadow lies on the ground. Seen in 3/4, one that flew up the screen no longer stands upright like a staff.

## Regenerated sprites (source/)
`source/` holds the pack's generator scripts. Three were changed (several times) and re-rendered, then copied into `sprites/` and baked:
- `make_demon.py`: a lighter charcoal hide with a brighter violet rim light, so the demon reads on dark ground.
- `make_knight.py`: idle, walk and run are drawn with an in-between after each key frame (12, 16 and 16 frames at the same speed), the tables read at fractional phases (`tab`). Attacks and the roll are unchanged.
- `make_demon.py`: upright (head carried over the shoulders, not thrust out), arms of a natural length hanging clear of a slimmer torso in their own lighter ash tone, idle and walk with in-betweens (8 and 12 frames).
- `make_bloater.py`: orange spores, veins, eyes, burst flash, slime and cloud.
- `make_knight.py`: the sword at rest (idle, walk, run) is carried low at about 45 degrees instead of hanging straight down from the hip (where its point reached his feet and read as a walking cane). It slants out to his side from the front, forward from the side, out and away from behind, so it never crosses his back.
- `make_knight.py`: every rest hold (idle, walk, run) is now one pose in 3D seen from eight sides (`SAME_HOLD`); the per-view turning is off. Sword: a normal fist grip, the blade carrying on the line of the forearm, point down and forward and tilted in toward his middle. Halberd: shouldered. Javelin: upright by the shoulder. Flail: handle out to his right, the ball hanging beside him; its whole attack is the same overhead swing in every direction, landing a little to the weapon side so it shows from behind.
- `make_demon.py`: rebuilt to read at a glance: no wings, tail or spines; a bigger horned head, thick limbs and big clawed hands; three well separated tones with a bright cold rim. A longer stride and deeper breathing; the attack has an in-between after each key (12 frames, `sub: 2` in the JSON).
- `make_bloater.py`: chubby at rest on longer legs with thick arms hanging at its sides (the belly more than doubles through the swell, so the blast size is unchanged), darker hide and belly.
- `make_demon.py`: the arms hang naturally at its sides, nearly straight from the shoulder and a little away from the body, the elbow soft and bending back. They used to go out from the shoulder and down in an L. They're thinner, and the shoulders smaller.
- `make_demon.py`: the claw crescent is no longer baked into the attack frames (`BAKE_SWIPE = False`); the JSON gets `claw_path` for the game to draw the slash from instead.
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
| `src/core.js` | resolution (480x270), `TUNE` (every feel number), buffered input, spring/shake camera |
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
