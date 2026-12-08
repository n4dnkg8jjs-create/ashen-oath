# Demon boss: the black ram

`python3 make_boss.py` rebuilds everything in this folder (about 45 s on 4 cores). It needs only Pillow and numpy. `make_knight.py` is not imported; the previews read the knight from `knight_sheet.json` / its sheet, only to stand him beside the boss for scale (if that file is missing the previews just leave him out).

`make_boss.py` also holds the **sculptor** (the renderer) that `make_demon.py` uses.

## What he is
- A hulking brute about 70 px tall to the top of the horns, built short and heavy in the chunky style of the reference: short ram's legs, a great barrel of a body, long thick arms, a big head set between the shoulders.
- **Head:** a black ram's, big and readable.
  - A woolly crown, a long Roman-nosed face hung forward and down, a heavy brow, a lower jaw that drops for the roar and the strike, and a wool beard.
  - The face's short hair is a shade lighter than the hide so the eyes read: each eye is a deep black socket three pixels wide under a lit brow, with one dull grey-violet glint. Nothing glows. They read from the front, three-quarters and side.
- **Horns:** thick, ridged ram's horns. They rise from the crown, go out and back, down round behind the ear, forward under it and out to pale points. The coil flares outward, so from the front each horn frames the face as a big "C"; from the side it is the full spiral.
- **Body:** a hump of black wool over the shoulders and up the back of the neck, a barrel chest with heavy pectorals, huge shoulders and forearms, heavy hands with three thick fingers ending in long pale claws, iron manacles at the wrists, a tattered hide loincloth on an iron belt, ram's legs bending back at the hock, shaggy black wool below, cloven hooves.
- **Armour and fire (batch 4):** a pauldron of blackened iron on each shoulder (two lames, a cold rim light, two bone spikes on the top one), an iron slave's collar at the base of the neck. His eyes are coals now (two hot pixels in each socket), and a few cracks in the hide glow ember on the forearms and the belly: small, so they bloom without blowing out.
- **Palette:** near-black hide (cool purple-blue in the shadow, slightly warmer in the light), old-horn tan horns, pale claws, dark iron, rust-brown hide cloth. A cool blue rim of light on the lit (upper-left) outer edge of the hide keeps him readable on dark ground.
- Dropped from the previous version, as small details that fought the chunky style: the hanging chain links and the ember cracks in the hide.

## How it is drawn (the sculptor)
- **Rig:** a 3D skeleton posed every frame and turned to eight facings, never mirrored. Seen from the side the chest turns a little toward the viewer, the legs and head stay in profile.
- **One surface:** the body is sculpted on the skeleton from round shapes (tapered capsules, ellipsoids, tori), each of a material. Parts that grow from one another (shoulder and chest, upper arm and shoulder, forearm and upper arm, hand and wrist, thigh and pelvis, neck and chest, crown and hump, horn segment and horn segment) are melted together with a smooth union (a smooth minimum of their distance fields). Parts that merely touch (a hand against the thigh) are not melted, so they don't grow into each other.
- **Rendering:** a ray is marched through every pixel to that surface (sphere tracing). Its normal comes from the field, so the shading runs continuously over shoulder, arm and chest with no seam. The light is from the upper left, a little in front, giving a strong split. A little ambient occlusion darkens real creases only (smooth forms stay clean). The light is smoothed a pixel across the screen within one material and one sheet of surface, then cut into the material's three flat tones (and a rare highlight). A majority filter then settles the tones into chunky clusters.
- **Inside the figure, tone only:**
  - Where a part passes in front of another with a real depth gap (an arm in front of the chest), the pixel behind drops one tone of its own material.
  - The part in front gets its light-facing edge lifted to its light tone.
  - There are no black lines inside the figure. The only near-black pixels inside are the eye sockets, nostrils and mouth.
- **Clean-up:** stray single pixels take their neighbours' colour, one-pixel spurs and notches on the silhouette are smoothed, cracks of ground one or two pixels wide between two parts close in the darker of the two colours, small pockets of ground shut inside the figure are filled, and tiny cut-off bits are dropped.
- **Outline:** the cool rim light, then the decals (eyes, nostrils, mouth), then one near-black outline round the whole figure.
- **Flat panels:** the loincloth's panels are flat polygons in 3D, depth-tested against the sculpted surface.

## Files
| file | what |
|---|---|
| `boss_sheet.png` | the finished sheet, 1×: 28 columns × 8 rows of 128 × 160 frames, body and effects together |
| `boss_body.png`, `boss_fx.png` | the same frames split: the body alone, and the effects alone (swing smear, ground burst). The sheet has the smear baked in but not the burst: the game draws the crater, stones and dust itself (`RamFX` in src/boss.js) |
| `boss_shadow.png` | the shadow to draw under every frame (128 × 160, same anchor) |
| `boss_sheet.json` | rows, columns, animations and timings, frame size, feet anchor; `layers.fx_order` says per frame whether each effect goes in front of the body or behind it; `strike` names the strike frame |
| `preview_boss_8dir.gif` | all eight facings at 3×, cycling walk, attack ×2, roar, idle, with the knight for scale |
| `preview_boss.png` | a still at 3×: the boss roaring at the knight |
| `preview_boss_before_after.png` | the old sheet and the new, side by side, several poses in all eight facings |
| `preview_boss_fx_before_after.png` | the attack's effects, old and new, smash to settle |

- **Rows:** S, SE, E, NE, N, NW, W, SW.
- **Hooves:** at (64, 122) in each frame, unchanged. The frame is tall so the raised claws fit above and the strike in front fits below.

| animation | columns | timing |
|---|---|---|
| idle | 0–5 | 200 ms: heavy breathing, the head bobbing a frame behind the body |
| walk | 6–13 | 130 ms: slow, the weight rolling from hoof to hoof, the body twisting |
| attack | 14–21 | 160, 150, 130, 50, 70, 160, 140, 160 ms: gather (crouch, arms back), raise, peak (leaning back, jaw open), smash, impact, hold, pull out, settle |
| roar | 22–27 | 160, 140, 120, 220, 220, 180 ms: head thrown up, jaw wide, arms spread |
| rise | 51–59 | keys 0–5 (450, 450, 230, 210, 210, 250 ms, in-betweens after keys 2–4): down on one knee (the other hoof planted, hunched over his fists, head bowed: keys 0 and 1 breathe), he lifts his head, pushes off his fists and stands. The boss chamber's entrance: he waits in keys 0–1 and plays from key 2 |

- **The strike:** the claws hit the ground on attack column 18 (index 4 of the attack). Time the damage to it.

## The attack's effects
Bold pixel-art effects: solid shapes with hard edges, three stepped tones each, full opacity (no faint low-alpha streaks, no gradients). The drawing helpers (`fx_crescent`, `fx_spark`, `fx_puff`, `fx_rock`, `fx_ring`, `fx_crack`) live in `make_boss.py` and the demon uses them too.
- **Smear (smash and impact, attack 4 and 5):** one solid crescent per hand, swept by its three claws from the raised key down to this one. Colours step from his own near-black at the tail and along the inner edge, to a smoked ember-brown in the body, to an ember edge along the leading edge toward the head (no violet). Chunky 2x2 sparks are thrown off ahead of the claws.
- **Ground slam (impact to settle, attack 5 to 8): in `boss_fx.png` only, for reference; the game draws its own crater, thrown stones and dust ring.**
  - **Impact:** a white-hot flash with a violet halo, a violet shock ring three bands thick, and glowing cracks running out. Sparks and rubble fly up.
  - **Hold:** the ring spreads as thick dust arcs. Dust puffs (three-tone lumps lit from the upper left) billow up and rubble is flung higher.
  - **Pull out:** the ring spreads further and breaks up. The puffs grow and split into three, and the rubble falls.
  - **Settle:** the puffs have broken into small drifting clumps and a few stones lie on the ground.
  - The dark cracks stay in the ground from the impact to the settle.
- **Layering:** each effect lies in front of him or behind him by its own depth. `fx_order` in the JSON gives this per frame, and now also lists the settle frame (attack 8), which has dust.

## Checked by looking
- Contact sheets of all eight facings for idle, walk, attack (gather, peak, smash, impact, pull out) and roar at 2–3×.
- Close-ups of the head at 6–8× in front, both three-quarters and the side.
- An automated scan of every frame for stray specks (none), single pixels unlike all eight neighbours (mostly one-pixel diagonal rim and claw lines, which are meant), pockets of ground shut inside (only real gaps, e.g. between an arm and the flank, remain) and near-black pixels inside the silhouette (at most 11 a frame: the two eye sockets and the nostrils).

## Weaknesses
- **From the side:** the horn's coil covers most of the head, so the face reads only as the muzzle poking out in front of it.
- **Peak of the attack, seen from behind (N, NE, NW):** the two raised hands are dark lumps with the pale claw points showing as dots.
- **The hide is still a dark violet-navy rather than true black.** That is needed for the three tones to read on dark ground. To make him blacker, darken `HIDE` and `WOOL` at the top of the boss section of `make_boss.py`; the rim light keeps the silhouette.
- **Small shapes are left out:** the fingers are three thick ones, and the chain belt is a plain iron band.
