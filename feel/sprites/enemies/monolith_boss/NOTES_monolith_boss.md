# Monolith boss

The demonic monolith, built bigger: thicker and taller, with a larger eye and four thick, round tentacles. Each tentacle ends in a dark
human head, sculpted as if from wet black stone and seen in profile, with empty sockets. Its jaw drops open in a scream to spit globs of
black sludge. Made by `make_monolith_boss.py`, which reuses `make_monolith.py`.

Like every creature in the pack, it is one continuous surface. The tentacles rise out of swellings of sludge on the body with no seam.
Where one part passes in front of another, the parts are told apart by a darker tone, never by a black line. Only the outer silhouette
has the near-black outline. The heads are near-black with a cold rim of light on the upper left.

## Files

| file | what |
|---|---|
| `monolith_boss_sheet.png` | the boss: frames 192 x 224, base (where it stands on the ground) at (96, 180) |
| `monolith_boss_sheet.json` | its frame size, base, and each animation's row, frame count, ms and loop; the spit spawn points and lash hits |
| `sludge_sheet.png` | the spat sludge: the flying glob, its shadow, the splat, the puddle and the puddle drying, one animation a row |
| `sludge_sheet.json` | each sludge animation's row, `y` offset, frame size, anchor, frames, ms and loop; suggested flight, impact and puddle numbers |
| `preview_monolith_boss_idle.gif`, `_lash.gif`, `_spit.gif` | the three animations at 2x (the spit preview also shows the globs flying, landing and pooling as the game would play them) |
| `preview_sludge.gif` | the glob in flight, the splat, the puddle bubbling and drying, at 4x |

## The boss: animations

All at 66 ms a frame. The single view faces the camera.

| animation | row | frames | plays | what happens |
|---|---|---|---|---|
| idle | 0 | 24 | loops | the eye looks about and blinks (frames 16-17); the tentacles sway and writhe, the heads nodding with their jaws shut |
| lash | 1 | 32 | once | all four rear back with heads thrown back and jaws dropping, then lash in turn, screaming: the lower two sweep the ground in front, the upper two swing out to the sides |
| spit | 2 | 32 | once | three heads, one after another, are thrown back as the jaw drops and a glob wells up in the mouth, then lunge forward and spit |

Both attacks end on the idle's last pose, so continue with idle frame 0.

### Spit: when and where to spawn the glob

On each spit frame the head lunges forward with its mouth wide open and empty, and a spray of droplets at the lips. Spawn the projectile
as that frame begins. The frame before still shows the glob in the mouth. The `cable` column (and JSON key) names the tentacle.

The table gives frame pixels, counted from the frame's top left. To place a point in the world, add (x - 96, y - 180) to the
monolith's position. `ground` is the point on the ground under the mouth, and `height` is how far above it the mouth is.

| frame | cable | mouth (x, y) | height | ground (x, y) |
|---|---|---|---|---|
| 11 | lower left | (45, 171) | 38 | (45, 209) |
| 15 | upper right | (136, 78) | 118 | (136, 197) |
| 19 | upper left | (48, 78) | 124 | (48, 202) |

### Lash: where the heads reach

The frame on which each head reaches furthest out, and where the middle of the head is then. Use these for the lash hitboxes.

| frame | cable | middle of the head (x, y) | height |
|---|---|---|---|
| 13 | upper left | (54, 88) | 109 |
| 15 | lower left | (45, 194) | 13 |
| 16 | lower right | (117, 167) | 41 |
| 17 | upper right | (138, 95) | 101 |

## The sludge (`sludge_sheet.png`)

| animation | row | frame | anchor | frames | ms | plays |
|---|---|---|---|---|---|---|
| glob | 0 | 24 x 30 | (12, 11) | 6 | 66 | loops |
| glob_shadow | 1 | 16 x 8 | (8, 4) | 1 | 66 | loops |
| splat | 2 | 48 x 32 | (24, 17) | 7 | 60 | once |
| puddle | 3 | 40 x 24 | (20, 12) | 8 | 110 | loops |
| puddle_dry | 4 | 40 x 24 | (20, 12) | 5 | 100 | once |

- **glob**: the flying projectile. Its anchor is its centre. It wobbles and drips, and does not turn with its direction.
- **glob_shadow**: draw it at the glob's ground point, under everything else.
- **splat**: plays where the glob lands; its anchor is the point of impact. Its last frame is puddle frame 0.
- **puddle**: loop it for the puddle's lifetime, then play **puddle_dry** once.

### Suggested numbers (native pixels and seconds)

- **Flight**, in the same terms as the knight's javelin:
  - speed 130 along the ground, gravity 400, up_speed 80 by default.
  - Spawn the glob at the mouth: its ground point is `ground`, and its height is `height`.
  - Each tick, move the ground point toward the target at `speed`, and change the height by `up_speed`, which loses `gravity` every second.
  - To land it on the player, use up_speed = (gravity * T * T / 2 - height) / T, with T = distance / speed.
  - The glob lands when its height reaches 0.
- **Impact**: damage whatever is within 12 x 6 px (an ellipse on screen, the size of the splat) of the point where it lands, once.
- **Puddle**: it lasts 3000 ms, its last 500 ms being puddle_dry. Optionally hurt or slow whatever stands in it (12 x 6 px), for example 1 damage every 500 ms.
