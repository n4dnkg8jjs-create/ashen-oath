# Bloater

A walking corpse blown up with spores. He waddles at the player, swells up when he gets close, and bursts in a blast of spores that hurts the player and leaves a lingering spore cloud and a corpse stain.

Built by `make_bloater.py`, which uses the sculpting renderer in `make_boss.py`. Run `python3 make_bloater.py`; it takes about 20 seconds on four cores.

## Look

- **Hide.** Diseased and dead, not pink.
  - The distended belly is a dead pallor: sallow yellow-grey with violet shadows. It is blotched with olive rot and purple livor, marbled with dark veins, and pitted with open sores that weep red with a rim of pus.
  - The rest of him is a darker, bruised purple-brown hide, so the belly still separates from the hump, arms, head and legs at a glance.
- **Body.**
  - A great belly sags low and forward on short, splayed legs. An apron of fat hangs over the groin in a fold of its own.
  - He is hunched. The knobs of his spine show through the skin of the back, and a tumour swells one shoulder.
  - Withered little arms with long knuckly fingers rest on the belly. A bald rat's tail drags behind.
- **Head.** Small, sunk low off the front of the hump and lolling to one side.
  - One eye is a bulging glowing ball; the other is a pinprick in a dark pit.
  - No lips: the teeth are bared in raw gums from corner to corner, and the bile glows between them when he gapes.
  - Two stubby yellowed horns, one snapped off short.
- **Glow.** The only hot colour is a sick acid yellow-green:
  - the pustules
  - the eyes
  - the mouth
  - and, while he swells, the veins
- **Pustules.** 22 spore pustules sit in clusters on the belly, flanks, back, hump, thighs and scalp.
  - Each is a dome in the hide with a disc of light on it: dark green rim, bright middle, and a white-hot core when it flares.
  - The hide round a flaring pustule catches its light.
  - In idle and walk they pulse in three groups, so the glow ripples across him.
- **Swell.** The hide stretches thin and pales to a jaundiced yellow, the rot blotches stretch and fade, and glowing veins creep out between the pustules.
- **Directions.** Every direction is the figure turned, never mirrored.
  - In E and W he is turned a little toward the camera, and his face a little more, so both legs and the face read.

## Files

| file | contents |
|---|---|
| `bloater_sheet.png` | the main sheet: frames 96 × 96, feet at (48, 72) (the knight's frame and anchor); rows S, SE, E, NE, N, NW, W, SW; 29 columns |
| `bloater_sheet.json` | everything below, for code to read |
| `bloater_shadow.png` | 96 × 96, same anchor; an ellipse to draw under the bloater |
| `bloater_cloud.png` | the lingering spore cloud: 10 frames of 96 × 64, ground point at (48, 40) |
| `bloater_stain.png` | the corpse stain: 2 frames of 96 × 64 (fresh, dried), ground point at (48, 40) |
| `preview_bloater_8dir.gif` | all eight directions: walk, idle, swell, hold, pop, cloud lingering and fading, stain |

The cloud and stain frames are the bottom 64 rows of a bloater frame. Their anchor (48, 40) is the same ground point as the bloater's feet (48, 72).

## Columns

| animation | columns | ms | plays |
|---|---|---|---|
| idle | 0–5 | 200, 190, 190, 230, 110, 150 | loops: a slow wheezing heave in, then a quick rattling breath out through the open mouth |
| walk | 6–13 | 120 | loops: a waddle, rolling onto each planted foot; the belly, head and tail jiggle (simulated) |
| swell | 14–21 | 150, 130, 120, 110, 100, 90, 60, 60 | once: grows to his biggest |
| swell_hold | 20–21 | 60 | loops: the last two swell frames, trembling a pixel against each other |
| pop | 22–28 | 130, 50, 60, 70, 90, 110, 160 | once: split, flash (damage), burst, debris, the cloud settling, the stain |

Pop, frame by frame:

1. The skin splits along the veins in white-hot tears.
2. A ragged flash of spore-light. **This is the damage frame (column 23).**
3. A ring of light races over the ground; the head and flaps of raw flesh and hide fly out; globs of slime spray out in arcs; a hot cloud billows up.
4. The ring reaches the damage radius; the pieces are falling.
5. The ring fades; the pieces land.
6. The cloud settles; the splatter has spread.
7. Exactly the fresh stain under cloud frame 1.

Pop frames 2–7 are the same in every row, because a burst has no facing.

## In the game

1. **Walk** at the player at about 14 px/s at 1× (the feet don't slide at that speed). Use the row nearest the movement direction: `row = round(degrees(atan2(dx, dy)) / 45) mod 8`.
2. **Trigger.** When the player comes within **40 px** of his feet, stop and play **swell** once. He cannot stop swelling once it has started.
3. **Fuse.** Loop **swell_hold** for about **360 ms** (lengthen it for an easier game), then play **pop**.
4. **Damage.** On pop frame 2 (index 1, column 23), damage the player if they are within **32 px** of the feet. The ring on the ground reaches that radius on pop 4, so the hit matches what the player sees.
5. **Shadow.**
   - During idle, walk and swell, draw `bloater_shadow.png` at the feet.
   - Through the swell, widen it by `shadow.swell_scale_x` (×1.04 up to ×1.42).
   - Drop it from pop 2 on.
6. **After the pop.** When pop ends (after frame 7), remove the bloater and spawn two objects at its feet:
   - **Stain** (`bloater_stain.png`): a ground decal, drawn with the ground under everything. Show *fresh* for about 4 s, then *dried*, or fade it whenever you like.
   - **Cloud** (`bloater_cloud.png`): loop `linger` (frames 0–5, 150 ms) for about **4000 ms**, then play `fade` (frames 6–9, 130, 130, 150, 170 ms) once and remove it.
     - Draw it above the stain, sorted at its anchor y like a sprite.
     - Its billows are already about 70% opaque, so things behind show through.
     - Suggested hazard: poison or slow the player while they are within **26 px** of its anchor.

From the trigger to the blast takes about 1.3 s (swell 760 ms + hold 360 ms + split 130 ms), so a player who starts running at once can get out of the 32 px radius.

## Tuning

Everything is drawn in code; the numbers to change are near the top of `make_bloater.py`:

- `HIDE_REST` / `HIDE_TAUT` and `BELLY_REST` / `BELLY_TAUT`: the hide and belly colours, at rest and fully stretched.
- `SPORE_T`: the four glow levels.
- `SPORE_SITES`: where the pustules are and how big.
- `VEINS` / `TEARS`: the vein and split paths.
- `FRAME_MS`, `IDLE_B` and `SWELL_S`: the timing, the breath, and the swell curve.
- In the burst section:
  - `CLOUD`, `CLOUD_A` and `CLOUD_PUFFS`: the cloud's colours, opacity and billows.
  - `GORE` and `SLIME`: the stain's colours.
  - `_pieces()` and `_globs()`: the debris.
