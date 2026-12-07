# Feel lab: movement, combat, gore, on your sprite pack

Open `index.html` (straight from disk; no server needed) to start a **run**: an endless generated dungeon, the knight with the sword only.
`?seed=S` fixes the seed, `?depth=N` starts deeper, `?lab=1` is the old sandbox (the fixed dungeon, everything unlocked).
Open `index.html?test=NAME` to step a scripted test: combo, arterial, wall, weapons, spear, jstuck, spears, pathing, bloater, bosses, carnage, footprints, drying, movement, claws, dungeon, bossfight, slide, items, combos, traps, obstacles, collapse, gate, ui, death, blob, blobboss, gen, gendeep, routes, walls, props, loot, dark, spitter, rot, rotwhip, armour.
Recorded runs are in `tests/*.mp4` (the 60 fps sim captured at 30 fps). Current: `gen`, `props`, `loot`, `dark`, `spitter`, `rot`, `rotwhip`, `dungeon`, `traps`, `obstacles`, `collapse`, `gate`, `ui`, `death`, `spears`, `blob`, `blobboss`. The older ones were recorded before the new HUD, demon, javelin rules and effects.

Controls:
- WASD move, mouse aim, LMB attack/combo, hold RMB for a charged heavy, SPACE roll, E to open a chest.
- 1-4 or Q to switch weapon (sword, flail, halberd, javelin): only the ones he has found. Pressed mid-swing or mid-roll, it switches as that ends.
- 5 6 draughts, 7 8 books, when he carries them.
- Lab only (`?lab=1`): spawn Z demons, X bloaters, C monolith, V ram boss, B monolith boss; M switches to the clearing; R resets.
- L toggles lighting, F1 opens the live tuning panel (`[` `]` select, `-` `=` adjust).

## The run (src/gen.js, `enterLevel` / `startRun` / `nextFloor` in src/game.js)
- **A run** starts at depth 1 with the sword only. The stair through the dark arch at the head of the last room climbs to the next floor, built from the same seed one deeper; what he carries goes with him (javelins left lying on the floor don't). Every 4th floor ends in the boss chamber: grates spring up behind him and the stair out stays barred until the boss is dead. Death starts a fresh run with a new seed.
- **Floors branch.** Every floor climbs from the entry to the stair out, but not in one line. A **split** offers two ways on to the same room: the short way straight up through a trap room or a harder fight, the long way out by a side passage, up a column of rooms beside it (a vault, a long gallery, the chasm) and back in. Every split is a loop, so you can go up one way and come back down the other. Now and then the way steps sideways (an east-west run). Kinds of room: entry, pillars, hall, traps, round, chasm, dark, garden, crusher, ambush, fork, gate, key, vault, shrine, exit, boss.
- **The fork** is a split whose short stair has a cracked lintel. As you make for it, it gives way in stages: grit, the crack running, a groan, the shaking rising. Then blocks slam, bounce and chip, a dust cloud rolls out and hangs, and the blast throws you back. The heap stays; the long way round is the way on.
- **Off the way**: dead-end wings of one or two rooms hold the key, vaults and **shrines** (an altar whose water heals you once). Some vaults are **walled up**: look for cracked capstones and stones at a wall's foot; three blows, or a roll into it, bring the wall down.
- **Sound floors.** `Gen.verify(200, [1,2,3,4,6,9,12])` builds and floods 1400 floors: the key before the gate, every room reachable, every split's ways rejoining, every wing a true dead end, rock between all rooms. All 1400 pass.
- **Enemies are already there.** Each room is stocked when the floor is built, from a budget that grows with depth (about 5 a floor at depth 1, 16 at depth 4, 34 at depth 9) spent against `Gen.bestiary`. They stand, sleep or pace their beat, and wake when he walks in, comes into their sight, strikes one, or fights next door. No waves from nowhere.
- **Themes by depth.** Overgrowth climbs room by room toward a garden and falls away after it. Dark rooms from depth 2. Rot from depth 8, patchy at first, every room swallowed by about depth 13. The light dims as he goes down.
- **Crushers** (`src/traps.js`): stone rams lie in slots in a hall's side walls. Each shivers, shoots across, slams into the far wall and grinds back; whatever is in its lane is struck and thrown out, a demon is crushed. Cross behind one as it goes home.
- **Ambushes**: a room that looks empty until he is well inside; then iron grates spring up across its doorways and what was waiting rises out of the floor. The grates sink when it's over.
- **For other files**: `Gen.hooks` (build, paint, spawn, enter, clear) and `Gen.bestiary`. Paint hooks get `L.ground`, `L.face` and `L.top`.

## Props and overgrowth (src/props.js)
- **Torches** in iron brackets on the far wall only, by one rule: a pair either side of a doorway, and on a wall with no doorway one, two or three evenly spaced by its length. Soot, a warm light and embers. None in dark rooms; deeper down more rooms have gone out as a whole (dead brands in the brackets).
- **Bone piles** in the corners, some with a nasal helm, a rusted cuirass or an old sword stuck in.
- **Barrels and crates** in small groups against the walls, never in a doorway's way. Any blow, slide or javelin breaks them (staves, splinters, dust, the wreck left behind), and they may hold loot. No banners.
- **Overgrowth** (`room.theme.growth`, building up room by room so it is never sudden) follows the stone. Moisture is reckoned along the mortar from the walls' feet (wettest in corners, dry by doors), and the growth goes where it is. Moss fills the joints and heaps in hand-drawn mounds; at 3 it takes whole blocks and capstones. Grass grows in rows of blades from the feet, and in a garden covers whole flags but for the ways worn between the doors. Ivy hangs in clumps of leafy strands from the cornice; a garden's roots come down over the wall and run off along the joints. Ferns, tufts and mushroom clusters gather in the wettest nooks. 1: a few mounds at the feet; 2: moss up the mortar, ivy, ferns, mushrooms; 3: a garden, walls mostly green, dim glowing caps and spores. Tall growth parts as you walk through it.

## Loot (src/loot.js)
- **Armour.** He starts in plate (100 health). Mail and a nasal helm (80 health, a slightly faster run, much quicker to rise from a roll and to roll again) turn up in iron and black chests, and now and then at the foot of a bone pile deep in a floor. Walk over armour to put it on: what he wore drops at his feet, so he can change back. A small plate by the weapon plates shows which he wears; in mail the health bar is shorter, and the strength draught tears holes in the rings instead of cracking plate. In the lab H swaps them. `?test=armour`.
- **Chests** are placed by chance per room from the floor's seed: likeliest in vaults, after trap rooms, past the gate, and in the dark. A cleared ambush gives an iron chest and a fallen boss a reliquary. Three kinds: wooden, iron-bound, and a black gilt reliquary that holds two things. Near one, E opens it (on touch, stand at it and attack): the lock clicks, the lid lifts, light pours out, and what was inside rises and flies to him.
- **How many**: one chest at most on the first floor, two by depth 2, three by depth 4, four from depth 7. Nothing in the first quarter of a floor (chests, things lying about, or in barrels), half the odds in the next quarter: loot is earned by going in.
- **What's in them** gets better with depth: draughts and javelins early, then the flail, the halberd and more strength draughts. **Books** come only from iron or black chests: about one chest in forty on the first floor, about one in six by depth 10. A weapon or book he has becomes something else.
- **On the floor**: draughts, javelins and now and then a weapon lie about and turn up in barrels and crates; big enemies may drop a draught. Walk over one to take it; a toast names it.

## Dark rooms (src/sight.js)
Rooms with no torches are black except for the light he carries: a warm, flickering pool cut off by walls and pillars, so a pillar hides what is behind it. Demons' eyes and cracks, flames, the beam, glowing mushrooms and open chests light themselves. The dark eases in across the doorway. It works with and without the shader.

## Rot (src/corrupt.js)
- From depth 8 rooms rot by degrees, a room here and there at first. It breaks through at the foot of the walls and spreads along the mortar: veins far out, black roots nearer, heaps at the breaks, drawn flat (a dull violet rim, an ink outline, no highlights). 1: a few breaks and pustule clusters. 2: heaps along every wall's foot, pumping ropes down the far faces with film slung between, membranes across the corners. 3: the far walls swallowed block by block. No eyes, no mouths.
- **Wall tentacles** sleep as bulges in the growth and tear out when you come in. The tell is a coil to one side with the mouth open (a ring of teeth round a sucker) and a mark on the floor; then it cracks like a whip, the loop running down it and the tip snapping past the mark. If the mouth catches you it bites on and drags you to the wall (roll to break free). Hit while it's up, it pulls back in; caught lying spent, two cuts take it off and another grows. More and longer with the rot.

## The Gullet (src/blob.js, source/make_gullet.py)
A black mouth on four legs, rendered to its own sheet the way the demon and bloater are (8 directions; idle, walk, heave, spit, hurt): a domed skull over a deep jaw with yellowed teeth and fangs, four coal eyes. It keeps its distance and heaves (it rears back, its throat sac fills violet, the eyes go white-hot, the jaws part), then spits a gout of the monoliths' sludge where you're going. It backs off when you close and snaps when cornered; it is cut up like the demon. From depth 2.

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
- **Javelins: three of them.** He carries three (`player.spears`). A throw uses one; with none left, attack gives a dry knock and the empty marks blink over his head.
- **The bundle.** The spares ride on his back, one shaft each, tied with two leather bands (two plus the one in his hand with the javelin out; three with another weapon). Built in code per facing (`Knight.bundle`), behind him when he faces the camera and over his back when he faces away, following his bob.
- **Taking them back.** A javelin stuck in the ground stays until he walks over it. One that meets a wall rings off and lies at its foot. One lodged in a body goes down with the corpse and is pulled out by walking over it; if the body is cut apart, bursts or fades, it drops to the floor. A boss shakes one loose after 6 s. Javelins on the ground glint now and then.
- **Javelin impact.** It lands like a thrown weight: heavy knockback, a hop off the feet, a stagger. A normal throw stays stuck in the body it hits and is carried with it; a heavy throw bursts through up to three bodies and sticks in the last. Spear kills leave the body whole (a headshot takes the head about one time in twenty). A normal throw runs clean through a body about one time in three and flies on.
- **Stuck javelins are pinned to the body**, not the ground: the wound is kept relative to the head on the frame it was hit, so it stays in the chest as the body crouches or rears, and turns when it turns.
- **Javelin aim: no assistance.** No magnet, no cone, no leading, no homing. It flies to the cursor's world point: the ground there, or, with the cursor exactly on a body's own pixels, that spot on that body at that height (`Knight.PICK = false` makes it ground only). The dots show the true path; the end mark turns red where it would meet a head. Touch and pad throw straight along the aim, landing 130 px out.
  - A head hit one-shots anything but a boss (bosses take 2.5x); a body hit does 30, more than any other weapon's single hit.
  - Hits use each frame's own height bands (head found from the eyes, or under the horn roots from behind). Horns above the head are flown over, never block.
- **Bosses don't split.** The ram and the blob bosses come down whole.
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
  - Monolith and monolith boss: see The monoliths.
  - Ram boss: smash on column 18, roar.

## The dungeon (source/make_dungeon.py, `paintDungeon` in src/world.js)
Laid out the way top-down dungeon games do it (Enter the Gungeon was the reference):
- **Wall tops are the palest thing**: a band of capstones round every room that draws its shape, with black beyond.
- **Far walls show a face** under their top (cornice, block courses, plinth): 48 px in ordinary rooms, 280 px in the boss chamber (a string course every 96 px, six half pillars), so the bosses stand well under the wall head. Faces are lighter where the wall turns to the light.
- **Rooms are cut out of rock in 16 px blocks** by a function (`dungeon.solid`), so a round room is a stepped ring. Walls block walkers and catch blood like the cliffs do.
- **Wall tops are drawn in depth order with the bodies**, so a wall nearer the camera hides what is behind it.
- **Stairs** are a flight between two stone curbs: broad treads with a pale nose, risers in shade, darker toward the foot. They only climb north. A flight climbing east or west shows no risers in this view and reads as a flat texture.
- **Roof light** (`dungeon.sky`): daylight falling straight down, shown only as a soft pool where it lands.
- **Floors** (flagstones, bricks, damp flags) are dark and quiet; they use the nature layouts, so the ground code lays them unchanged.
- **Rooms** in the sandbox dungeon, climbing north: the entry hall; a room with four square stone pillars and the key's small side room off it; a long brick hall; the trap room; the fork; the chasm (the forced way round); the antechamber and the iron gate; the round room; the boss chamber, an apse 640 px across.
- **Trap room** (`src/traps.js`). Floor spikes fire in a wave that travels east: a plate ticks, stabs, holds and draws back, so you cross behind the wave. A row of flame jets sweeps the other way: embers and a hiss, then a column of fire. Both hurt demons as well as the knight (a demon on the plates is impaled whole).
- **The chasm.** Narrow bridges from island to island over a drop, and one broken span that a roll clears. Falling costs 12 and puts the knight back on the last firm ground; a demon knocked or lunging over the edge is gone. `dungeon.pits` in `dungeonArena` defines it; `paintPits` in `src/world.js` draws it.
- **The collapse.** The short stair from the fork to the antechamber has a cracked lintel. As the knight makes for it, dust falls, the crack runs and 38 dressed blocks drop, bounce and settle in the mouth (each one depth-sorted, so the lintel, the walls and the knight layer correctly). The way on is the long one: east over the chasm, then back west through a passage with two flame jets.
- **The iron gate** (`dungeon_door.png`, drawn by `make_dungeon.py`): black cast iron on two strap hinges, round bars with spear points, a mid rail, a studded kick plate, a lock box with a black keyhole and a ring pull. It shuts the antechamber until the knight brings the key (`dungeon_key.png`) from the side room. Then the key turns (a click, a spark at the lock), and the leaf swings north on its left hinges: slow as it breaks free, the swing, a knock against the passage wall, and it settles ajar. It is drawn from its own sprite a column at a time.
- **Moss** at the foot of the walls is grown by chance (clump width, height and spacing), not tiled.
- **Behind a wall** the knight's outline shows through it.

## The blood slide (src/player.js, `updateSlide`)
Spilled blood is slick. A roll that comes down in wet blood turns into a slide: he keeps his speed (and gains a little) while there is blood under him, steers in a slow arc, throws a red wake, bowls over any demon in the way (10 damage, knocked up and aside), and can cut out of it with an attack. On dry floor he scrubs to a stop. `TUNE.slideMax` caps the speed.

## Combos and the parry (src/player.js, `hitEnemy` in src/game.js)
- **Light, light, heavy = the cleave** (sword): no charge, a full circle round him, 1.25x damage.
- **Roll, then attack = the thrust**: he comes out of the roll driving at the mark (never through it); 1.6x damage.
- **Slide, then attack**: the cut carries the slide's speed; 1.5x damage.
- **The parry**: cut into a demon between its tell and its slash and the blades clash. It reels for 1.2 s, and for 2.6 s the next blow that lands on it kills it outright.

## Sounds (sounds/, src/audio.js, src/sfx.js, tools/bake_sounds.py)
Recorded CC0 sounds (about 130 takes from OpenGameArt, listed with links in `sounds/CREDITS.md`) play for almost every event, mostly with 2-6 variants that never repeat twice running and vary a little in pitch and level. They go through a mixer in `src/audio.js`: layered events (a heavy blow is flesh, bone, blade and a low boom), panning and distance from the knight, a generated stone-room reverb that grows with the room, per-event voice limits, ambience ducked under big moments, a glue compressor and a limiter. `src/sfx.js` places every monster's and trap's sounds where it stands, gives traps, gates, chests, barrels, the rot and the blobs their own sounds, and adds footsteps by surface (stone, grass, blood) with mail or plate, the stair down, a death sting, and the dungeon's ambience (a bed that darkens with depth, wind, drips, far rumbles, torch crackle, flame jets). `python3 tools/bake_sounds.py` packs `sounds/` into `src/sound_data.js`; `build DL` rebuilds the takes from the downloaded packs; `report` prints their levels. With no AudioContext everything is silent, and the old synth covers any take that can't be decoded.

## Inventory (src/items.js)
Four dark slots along the bottom edge (no numbers on them): `5` a healing draught (one use, +45), `6` a strength draught (one use: 12 s of 1.6x damage under a black aura while his health drains), `7` takes the Book of the Beam out or puts it away (out, a line of motes shows the aim and holding attack fires), `8` the Book of Weight (a well opens where he aims, drags demons, bodies and blood in for 1.5 s, then closes with a crunch: 22 damage and a throw; 9 s to read again). The draughts share a 6 s cooldown. R refills them in the lab.
- **In a run** he starts with nothing in the belt: draughts stack to three (shown as small stones, never numbers), books are found, and an empty slot refuses with a shudder.
- **Holding the book** is a real pose: `KNIGHT_BOOK=1 python3 make_knight.py sword` renders `sprites/knight/book/` (idle, walk, run with both hands out at the chest and nothing in them). The game lays the open book across his hands (drawn from above and turned the way he faces), draws the sheathed sword at his left hip, and turns him with the beam.
- The book turns to the exact aim angle, and the beam leaves from the page itself under an eight-pointed star.
- **Icons** are drawn with shading (`flask`, `tome` in src/items.js), 20 px in 30 px slots.
- **The beam** is a broad violet shaft (about 18 px) with a white heart, running pulses, a flare where it lands and its glow on the floor. It follows the aim slowly, burns what it crosses, lasts about 3 s and refills when the book is shut.

## The monoliths (src/blob.js)
Bodies rendered to sheets (`source/make_monolith2.py`); eye, maw, tentacles and vomit drawn in code. In the sandbox C spawns the small one, B the boss (`?test=blob`, `?test=blobboss`).
- **Colour.** Black: a neutral near-black in three flat tones, a little darker than the demon's hide, with a dull grey rim and a few small wet glints. The only hot colour is the eye. The heads are a dead grey, the vomit black with an oily sheen.
- **Body.** A tall column of black flesh: fat rolls stacked up it that swell in turn as it breathes, a foot spreading into the floor in roots, lumps on its flanks, a lumpy crown. Rendered like the demon and the Gullet in three facings, so it turns its eye toward the knight: idle, heave (before it vomits), rear (as an arm lashes), hurt, the death slump and the torn heap. The JSON says where the eye, maw, arm roots and heads are on every frame.
- **Eye.** A slit down a swollen almond of flesh under the brow, parting on an ember glow. It turns toward the knight, shuts to a seam to blink, is squeezed thin when hurt and opens wide when it attacks. In the boss's last stage it swells white-hot: the weak point.
- **Tentacles.** Long chains (78 px on the small one, 128 on the boss) that sway, rear over a mark on the floor, whip down on it and lie spent. Hit any low stretch twice (or once, heavily) and it is cut there: the stump sprays and pulls in, the cut length writhes and bleeds, another pushes out in a few seconds.
- **Vomit.** It convulses, then the sludge comes up in gulps, each a few big glossy black gobbets that fly in an arc, run together and splash smaller globs as they land. They pool into a solid puddle with a thick dark lip that slows and hurts for 5 s, then dries and fades.
- **The boss** (1600 health, three stages). Eight dead grey heads are sunk in it, more surfacing each stage; its tentacles are necks ending in heads, and each neck comes out of one and leaves a raw hole that closes again.
  - I: two necks, single lashes, short vomits, rooted.
  - Between stages it can't be hurt: it convulses, howls, throws the knight back and vomits around him, and new necks come out. It calls a bloater at II and two crawling heads at III.
  - II: it tears open; four necks, floor sweeps (roll through or back off), double lashes, vomit in a moving arc, and it drags itself after you.
  - III: six necks, barrages and paired sweeps, spreading pools, heads on spider legs from the maw. After each attack its swollen eye stands wide open for 1.9 s: hits then do double.
- **Death.** It sags, the eye rolls back, and it bursts: chunks, a flood, the eye rolling free, a torn heap.
- Cutting a neck takes 10 off the boss. A javelin in the small one's eye does 70, not a kill. The old sheet-driven `Monolith`, `MonolithBoss` and `Sludge` classes are still in `enemy.js` and `boss.js`, unused.

## The screen (src/ui.js)
- **Fonts.** Pirata One (titles), Silkscreen (labels), Tiny5 (fine print), all SIL OFL, embedded in `index.html` so the page works offline. Canvas text goes through `UI.text`: drawn once offscreen, alpha thresholded so glyphs are hard-edged, optional 1 px outline, drop shadow or banded fill, cached per string. Monospace stands in if a face fails.
- **Health.** Top left: the weapon in a gold medallion, a blood bar running out to a spear-point, a pale ghost of what was just lost that drains after a beat, quarter ticks, the strike meter under it, javelin pips and the key. Under a third of health the bar beats, the screen's edges redden and the colour thins.
- **Boss bar.** Top centre: the name between two rules, a long bar between horned stones, stage lines, three stage stones, the same ghost; it blinks pale and letterbox bars come in while the boss changes stage.
- **Hotbar.** Iron slots on a rail, no numbers: a stone over each lights when it can be used, a shade drains out as a cooldown runs, the slot flashes when ready, a gauge shows the beam's charge and the strength draught's time.
- **Title cards.** The place's name fades up as the game starts and on entering the boss chamber (`UI.showCard(title, sub, big)` for more). A kill count ticks at the top right.
- **In a run.** The depth on a tab under the medallion and on a title card naming the place as each floor starts, a plate for each weapon found (the one in hand lit), toasts for what he takes, a small map of the rooms walked into this floor, and the depth reached on the death screen.
- **Death.** At zero health the knight dies: hit-stop, slow motion, his body dropped by the gore system, the HUD gone, the colour drained, the dark closing round him, then THE OATH IS BROKEN with kills and time. R, click, Space or the touch attack button rises again. Enemies lose interest in a dead knight. Scripted tests stay immortal unless they set `Game.allowDeath = true`.

## Bosses (src/boss.js)
- Three stages each, at two thirds and one third of their health (ram 1500, monolith boss 1600). A blow can't carry past a stage line. Between stages the boss can't be hurt: it roars, throws the knight back and calls in lesser things.
- **Ram.** Stage II adds a charge (a tell, then a straight run; into a wall it's dazed and takes half again as much) and chains two smashes. Stage III is faster, chains three, and each smash sends a shockwave along the ground to roll through.
- The ram's idle and walk are drawn with an in-between after every key (12 and 16 frames), and so now are its smash (13 frames) and roar (10): `make_boss.py` renders them at fractional phases and the JSON's `keys` map each drawn frame back to its key. It sinks before a smash, stretches into it and flattens on landing; it leans into the charge and sways when dazed. Steam jets from its nostrils with each breath, harder when it is worked up.

## Look and feel
- **Post shader** (`src/post.js`, WebGL; `?post=0` for plain 2D).
  - Lights the scene with a light map: dark ambient, torch pools, hit flashes and a faint light on the knight.
  - Hot pixels (flames, eyes, cracks, spores, slash cores) light themselves and bloom.
  - Blooms in three widening passes (a tight glow over a broad soft halo); over-bright light rolls off through a soft shoulder instead of clipping.
  - Grades the image (S-curve, cool shadows, warm light) and adds a soft vignette. No grain.
  - A heavy blow or a kill pulls red and blue apart toward the screen's edges for a few frames (`FX.punch`).
  - `Post.sat` and `Post.fade` drain the colour and dim the picture (low health, death).
  - Scrolls by fractions of a pixel, so the camera glides instead of stepping.
- **Smooth motion.** The sim steps at a fixed 60 a second. Frames are drawn between the last two steps (camera, knight, demons, javelins), so motion is even on any display, 60, 120 or 144 Hz.
- **Effects** (`src/fx.js`).
  - A blow landing: one frame of solid white stretched along the cut, then a four-point star that opens out and hollows from the middle, cooling white to gold to orange, with three streaks thrown ahead of it.
  - Dust is two-tone cloud: it swells fast, then shrinks to nothing, lit from the upper left with a darker underside.
  - Sparks arc over and fall, cooling from white through their colour to dull red.
  - Shock rings burst out two pixels thick, thin to a line and break into dashes.
  - Embers lift off the demons' cracks (more as one winds up to strike) and scatter when one dies.
  - A boss flashes pale, not pure white, when hit: a white sprite that size bloomed into a cloud.
- **The strength draught** cracks his armour: dark cracks with a red glow open over the steel and close as it wears off.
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
- `make_demon.py`: the arms again. They merged with the trunk into one cloak-like block from the front; now they are longer and held a little out from the body with the elbows soft, so there is ground showing between arm and waist. The hands are dark fists with the claws hanging together (they spread to strike).
- `make_boss.py`: in-betweens for the ram's smash and roar (above).
- `make_knight.py`: `KNIGHT_ARMOUR=mail` paints the same skeleton, poses and holds as a conical nasal helm over a mail coif and face, a hauberk to the knee under the red surcoat, leather gloves and boots, the rings a regular texture tied to each body part. `KNIGHT_INSTALL=1` writes into `sprites/knight_mail/<weapon>/` (with `KNIGHT_BOOK=1` for the book pose). Hand positions are worked out on the plate, so `weapon_per_frame` matches exactly.
- `make_monolith2.py` (new): the monoliths' bodies, sheets and JSON in `sprites/enemies/monolith2/` and `monolith2_boss/` (the boss has one set of rows per stage).
- `make_gullet.py` (new): the gullet's sheet, shadow and JSON (with the mouth point per row and frame) in `sprites/enemies/gullet/`.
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
| `src/gen.js` | the floor generator, room stocking and waking, the run's hooks and bestiary; tests `gen`, `gendeep` |
| `src/props.js` | torches, bone piles, barrels and crates, overgrowth; test `props` |
| `src/loot.js` | chests, loot tables, floor pickups, armour pickups; tests `loot`, `armour` |
| `src/sfx.js` | sound hooks: footsteps, ambience, traps, props, monsters |
| `src/sight.js` | the dark rooms' light; test `dark` |
| `src/corrupt.js` | rot growth and wall tentacles; tests `rot`, `rotwhip` |
| `src/spear.js` | taking javelins back off corpses; the tests `spear`, `jstuck`, `spears` |
| `src/enemy.js` | shared hit reaction, demon, bloater (+ stain, spore cloud), monolith |
| `src/boss.js` | ram boss, boss stages (the old monolith boss and sludge, unused) |
| `src/blob.js` | the monolith and the monolith boss: sheet bodies, eye, tentacles, vomit, stages |
| `src/gore.js` | sprite slicing and deaths |
| `src/blood.js` | droplets, fluid floor, cliff spatter and drips, arterial spurts, gibs |
| `src/fx.js` | dust, sparks, embers, impact bursts, shock rings, slash arcs, afterimages |
| `src/traps.js` | spikes, flame jets, the chasm's falls, the collapse, the gate's swing, and their tests |
| `src/ui.js` | fonts, health, boss bar, hotbar, title cards, death and its screen |
| `src/game.js` | loop, hitstop/slow-mo, render order, sandbox, scripted tests |
| `tools/record.js` | step a test and save its frames: `node tools/record.js <test> <seconds> <outdir> [fps]` |
| `tools/gif.py` | turn frames into a GIF: `python3 tools/gif.py <framedir> <out.gif> [scale] [fps]` |
| `tools/bake.py` | build `src/pack_data.js` from `sprites/` |

To make an MP4 from recorded frames:

```
ffmpeg -framerate 30 -i <outdir>/%04d.png -vf "scale=iw*3:ih*3:flags=neighbor" -c:v libx264 -pix_fmt yuv420p -crf 18 out.mp4
```
