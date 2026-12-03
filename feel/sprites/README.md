# Sprite pack: knight, enemies, environment, props

Top-down pixel art with a slight 3/4 tilt, lit from the upper left. Every sheet has a JSON file beside it with the same numbers as this guide, so your code can read them instead of hard-coding them.

## What's in the pack

Videos of every animation (all eight directions, real speed and quarter speed, frames numbered) come as a separate download, `knight_videos.zip`.

```
sprites/
  README.md                      this guide
  knight/
    knight_shadow.png            the knight's shadow (1x), and knight_shadow_4x.png
    preview_knight_weapons.png   all four weapons at a glance
    sword/    knight_sword_sheet.png, knight_sword_sheet_4x.png, knight_sword_sheet.json
    flail/    the same files for the flail
    halberd/  the same files for the halberd
    spear/    the same, plus spear_projectile.png and spear_projectile_shadow.png (the thrown javelin and its shadow, each also at 4x)
  enemies/
    boss/      the ram-headed boss: boss_sheet.png, its layers, boss_sheet.json, NOTES_boss.md, a preview
    demon/     the demon, a charred horned hunter: demon_sheet.png, demon_shadow.png, demon_sheet.json
    bloater/   the bloater: bloater_sheet.png, its shadow, spore cloud and stain, bloater_sheet.json, notes
    monolith/  the demonic monolith: monolith_sheet.png, monolith_sheet.json
    monolith_boss/  the monolith boss, its spat sludge (sludge_sheet.png), JSON, notes
  environment/ ground tiles, three kinds of cliff, grass tufts, rocks, trees, decor, nature.json, NOTES_nature.md, preview
  props/       chest, torches (with glows), bones, props.json, NOTES_props.md, a preview
  previews/    everything together in one scene
source/        the scripts that draw all of it (Python 3, Pillow, numpy), and their README
```

## Rules for every sprite

- **Scale.** Everything is drawn at 1× (one art pixel each). Draw it all at the same whole-number scale with nearest-neighbour filtering, never smoothed. The knight also comes ready at 4×, for an engine that wants big sheets.
- **Anchor.** Each sheet gives the pixel in the frame that stands on the ground (`feet`, `anchor` or `base`). Place that pixel on the character's map position, and sort sprites by that map y.
- **Shadows.** Where a separate shadow PNG exists, draw it first at the same anchor, then the sprite.
- **Eight directions.** Rows run S, SE, E, NE, N, NW, W, SW, where S faces the camera. Every direction is drawn on its own; none is a mirror of another.
  - To pick a row from a movement (dx, dy) in screen coordinates (y down): `row = round(degrees(atan2(dx, dy)) / 45) mod 8`.
- **Timing.** Each animation lists its frame durations in milliseconds: one number for all frames, or a list with one per frame. Idle and walk loop; attacks play once.

## Knight

| | sword | flail (chained morningstar) | halberd | spear (a throwing javelin) |
|---|---|---|---|---|
| idle, walk | arm down by his side, the sword hanging from his fist, point down and angled in toward his legs; it follows the fist as his arm swings; one length in every frame | handle held out to his side, the ball hanging clear of his leg | resting on the right shoulder | poised to throw: side-on, javelin raised, point up and forward, free arm aimed at the mark |
| run | the same hold, swinging with his arm as it pumps | held out, the ball bouncing on its chain | shouldered | carried up, ready |
| attack | raise, cut round the front, follow through, recover | wind back, swing up behind him and over the top, slam into the ground | raise across him, cock back, chop down into the ground | draw back, hurl, release (rising), follow through, take up a new javelin |
| hit lands on | attack 3 (column 31) | attack 5 (column 33) | attack 4 (column 32) | the javelin is released on attack 3 (column 31) |

- **Sheets.**
  - `knight_<weapon>_sheet.png`: frames 96 × 96, feet at (48, 72).
  - `_sheet_4x.png`: the same at 4×, frames 384 × 384, feet at (192, 288).
- **Columns:**

  | animation | columns | ms per frame | plays |
  |---|---|---|---|
  | idle | 0–5 | 180 | loops: breathing, the helm following a frame behind |
  | walk | 6–13 | 100 | loops: contact, down, passing, up on each foot |
  | run | 14–21 | 70 | loops: leaning in, a flight frame with both feet off the ground, arms pumping, the surcoat streaming back, dust kicked up as each foot pushes off |
  | roll | 22–28 | 70, 55, 50, 50, 50, 60, 100 | once: a dive, a tuck and one full tumble forward, a crouched landing with dust, rising |
  | attack | 29–34 | per weapon, below | once |

  | weapon | attack ms, frames 1–6 |
  |---|---|
  | sword | 110, 45, 55, 70, 90, 110 |
  | flail | 140, 70, 70, 70, 60, 160 |
  | halberd | 160, 90, 50, 80, 110, 150 |
  | spear | 150, 60, 60, 90, 110, 140 |

- **The roll in your game.** It is drawn in place: move the knight forward about 6–8 native pixels per frame while it plays. Frames 2–5 are the tumble (a good window for invulnerability).
- **Baked in.** The weapon and every effect are part of the frames: bright swing slashes (white-hot head, blue tail, a glow along the edge and a flash on the hit frame), sparks, dust rings, and dust kicked up by the run and the roll that swells and drifts behind him. Draw each frame as it is.
- **JSON** (`knight_<weapon>_sheet.json`):
  - `strike`: the hit frame from the table above.
  - `weapon_per_frame`: where the main hand grips the weapon in every frame, and the angle the weapon points on screen (0 = up, clockwise). Use them to place hitboxes.
  - Frames where no weapon is in his hand are marked `hidden`.
- **The javelin throw** (`throw` in `knight_spear_sheet.json`):
  - The javelin leaves his hand on attack 3 (column 31), angled up and climbing. That frame still draws it, just ahead of the hand.
  - When that frame ends, spawn a projectile at the `x, y` given for the direction he faces (native frame pixels; ×4 on the 4× sheet), at the given `height` above the ground.
  - **Flight:** it travels in an arc, rising first and then dropping, using the numbers in `flight`.
    - Each tick: move its ground point the way he faced at `speed`, and change its height by `up_speed`, which loses `gravity` every second. It lands when the height reaches 0.
    - Draw `spear_projectile_shadow.png` at the ground point, and the javelin `height` pixels above it.
    - Show the frame nearest its on-screen direction of travel, so it tilts up as it climbs, levels at the top and points down as it falls.
  - **Projectile sheets:** `spear_projectile.png` and its shadow each have 16 frames of 52 × 52, frame k pointing at k × 22.5° (0 = up, clockwise), turned about the grip at the frame centre (26, 26).
  - Attacks 4 and 5 show an empty hand, and attack 6 brings a fresh javelin up to the poise.

## Enemies

**Ram-headed boss** (`enemies/boss/`)
- **Frames:** 128 × 160, hooves at (64, 122), with `boss_shadow.png` underneath.
- **Columns:**
  - idle 0–5 (200 ms)
  - walk 6–13 (130 ms)
  - attack 14–21 (160, 150, 130, 50, 70, 160, 140, 160)
  - roar 22–27 (160, 140, 120, 220, 220, 180)
- **Hit:** the claws strike the ground on column 18.
- **Layers:** `boss_sheet.png` has everything baked. `boss_body.png` and `boss_fx.png` split the body from the smear and ground burst; `fx_order` in the JSON says, per frame, whether the effect goes in front of him or behind.

**Demon** (`enemies/demon/`)
- **Looks:** a gaunt, charred, near-black horned hunter with molten cracks, small burning eyes, ragged folded wings and a barbed tail.
- **Frames:** 64 × 64, feet at (32, 60), with `demon_shadow.png` underneath.
- **Columns:** idle 0–3 (260 ms), walk 4–9 (140 ms), attack 10–15 (110, 180, 70, 60, 110, 160).
- **Hit:** the slash lands on column 13. The claw trail is baked into attacks 4 and 5.

**Bloater** (`enemies/bloater/`)
- **Looks:** a bloated, rotting corpse of a demon: pallid, bruised hide with weeping sores, glowing acid-green spores and a lipless grin. When it gets near the player it swells until it pops.
- **Frames:** 96 × 96, feet at (48, 72) (the knight's frame and anchor), with `bloater_shadow.png` underneath.
  - As it swells, widen the shadow by `shadow.swell_scale_x`.
  - Hide the shadow from pop frame 2 on.
- **Columns:**
  - idle 0–5 (200, 190, 190, 230, 110, 150 ms, loops)
  - walk 6–13 (120 ms, loops)
  - swell 14–21 (150, 130, 120, 110, 100, 90, 60, 60 ms)
  - swell_hold 20–21 (60 ms, loops while it trembles at full size)
  - pop 22–28 (130, 50, 60, 70, 90, 110, 160 ms)
- **Behaviour** (`behaviour` in the JSON):
  - It walks at about 14 px a second.
  - Within `trigger_distance_px` (40) of the player, it plays the swell.
  - It holds the last two swell frames for `fuse_hold_ms`, then pops.
- **Damage:** the pop hurts the player within `pop.damage_radius_px` (32) of its feet, on pop frame 2 (column 23, the flash). Remove the bloater after the pop.
- **After the pop:**
  - Show `bloater_cloud.png` (96 × 64, anchor (48, 40)): a spore cloud that lingers (6 frames, loops) for `cloud.linger_ms`, then fades (4 frames).
  - Show `bloater_stain.png` (fresh, then dried) on the ground.
  - The last pop frame is exactly the fresh stain plus cloud frame 1, so the swap is seamless.

**Monolith** (`enemies/monolith/`)
- **Frames:** 128 × 128, base at (64, 120).
- **Rows:**
  - row 0 is the idle, 16 frames at 66 ms, looping: the eye looks about and blinks
  - row 1 is the attack, 32 frames at 66 ms: tentacles burst out, the lash lands around frames 14–17, and all are back in by frame 31

**Monolith boss** (`enemies/monolith_boss/`)
- **Frames:** 192 × 224, base at (96, 180); one view.
- **Looks:** a bigger, taller monolith with a larger eye. Four round, organic tentacles end in dark, stone-like human heads in profile, whose jaws drop open to scream and spit.
- **Rows** (66 ms per frame):
  - row 0 is the idle, 24 frames, looping
  - row 1 is the lash, 32 frames: the tentacles rear back and strike in turn, the heads screaming
  - row 2 is the spit, 32 frames: three heads throw back, drop their jaws and spit black sludge, one after another
- Both attacks end on the idle's pose: carry on with idle frame 0.
- **Lash hits:** `animations.lash.hits` lists each blow's frame and the pixel it lands on, for hitboxes.
- **Spit:** `animations.spit.spits` gives, for each spit, the frame (11, 15, 19), the mouth's pixel (`x, y`), the point on the ground under it and its `height`.
  - Spawn a glob as that frame starts, at the monolith's position + (x − 96, y − 180).
- **The sludge** (`sludge_sheet.png` and `sludge_sheet.json`), one row per animation:
  - a wobbling glob (6 frames, loops) and its shadow
  - a splat on impact (7 frames)
  - a bubbling puddle that hurts (8 frames, loops) and the puddle drying (5 frames)
- **Flight, damage and puddle:**
  - The glob flies like the javelin: move its ground point at `flight.speed`; its height starts at the mouth's `height` and changes by `up_speed`, which loses `gravity` every second.
  - To land it on the player: `up_speed = (gravity·T²/2 − height)/T`, where `T = distance / speed`.
  - Damage the player within `impact.radius` of where it lands.
  - Leave the puddle for `puddle.ms`.

## Environment (`environment/`, details in `nature.json`)

Tiles are 32 × 32. The ground is laid out by giving every map corner (vertex) a value; each cell then picks the tile that matches its four corners.

**Ground**
- Give each map corner a material: 0 grass, 1 dirt, 2 decay.
- A cell whose four corners agree takes `tiles_base.png`: row = material, any of 4 variants.
- A cell mixing materials takes `tiles_grass_dirt.png` or `tiles_dirt_decay.png`:
  - index `i = TL*1 + TR*2 + BL*4 + BR*8`, where a bit is set when that corner has the higher material
  - variant v (0 or 1) at column `v*4 + i % 4`, row `i // 4`
- Keep at least one dirt corner between grass and decay. They never meet directly.

**Cliffs: raised plateaus** (`tiles_cliff_grass.png`, `tiles_cliff_dirt.png`, `tiles_cliff_rock.png`)
- Three kinds:
  - **grass ledge:** a tufted grass lip over a face of rounded stones laid in courses
  - **dirt plateau:** a crisp lip over clear earth layers, with stones and root ends
  - **rocky cliff:** grass over its lip, big split stone blocks with grass on their ledges, and moss creeping up from the foot
- Give each map corner a height (0 low, 1 raised), with a separate height map for each kind; don't let two kinds touch.
- First draw the ground everywhere. Then go row by row from the top, and for each cell:
  - draw FACE[index of the cell above it], then TOP[index of the cell itself]
  - skip index 0
  - always use variant = map column % 2
- TOP tiles are rows 0–3 of the sheet; FACE tiles are rows 4–7 (column `v*4 + i % 4`, row `4 + i // 4`).
- The cliff face hangs one tile below the plateau's south edge. Treat both the top and the face as blocking for walkers on the low ground.

**Decor** (`decor.png`): small pieces to scatter, frames 24 × 24, anchor (12, 20), 2 rows × 8, read left to right:
- **Flat, lying on the ground (no outline):** pebbles ×2, yellow, white and pink flowers, fallen leaves, stepping stones ×2, a fallen branch.
- **Standing (outlined, shadow baked in; sort them like trees):** red and brown mushrooms, a stump, a log, a bush, a berry bush, a dead bush.

**Plants and rocks**

| sheet | frame | anchor | layout |
|---|---|---|---|
| `grass_tufts.png` | 24 × 20 | (12, 16) | rows living, dead × columns small, clump, leafy, flower. Scatter them over the grass tiles |
| `grass_tufts_wind.png` | 24 × 20 | (12, 16) | the 4 living tufts × 4 sway frames, 180 ms |
| `rocks.png` | 32 × 28 | (16, 21) | boulder, medium, small cluster, mossy boulder; shadow baked in |
| `trees.png` | 96 × 104 | (48, 96) | alive, dying, dead; shadow baked in |

- `trees_noshadow.png` and `trees_shadow.png` split each tree from its shadow, for drawing shadows on the ground layer.

## Props (`props/`, details in `props.json`)

| sheet | frame | anchor | contents |
|---|---|---|---|
| `chest.png` | 48 × 48 | (24, 38) | rows S, E, N, W; columns: closed, opening 1–6 (70, 60, 55, 55, 60, 80 ms), open 1–4 (a looping gem glint) |
| `torch_stand.png` | 32 × 64 | (16, 60) | an 8-frame flame, 90 ms, looping |
| `torch_sconce.png` | 32 × 56 | (16, 38) | rows S, E, W (the wall it hangs on); 8 frames, 90 ms |
| `bones_small.png` | 40 × 28 | (20, 19) | one pile |
| `bones_large.png` | 64 × 40 | (32, 29) | one pile |

- **Glows:** `torch_stand_glow.png` and `torch_sconce_glow.png` are separate. Draw each on the ground under its torch, or additively over everything. Their offsets from the anchor are in `props.json`.
