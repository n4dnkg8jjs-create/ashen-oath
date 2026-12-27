# Feel lab: movement, combat, gore, on your sprite pack

Open `index.html` (straight from disk; no server needed) to start a **run**: an endless generated dungeon, the knight with the sword only.
`?seed=S` fixes the seed, `?depth=N` starts deeper, `?lab=1` is the old sandbox (the fixed dungeon, everything unlocked).
Open `index.html?test=NAME` to step a scripted test: combo, arterial, wall, weapons, spear, jstuck, spears, pathing, bloater, bosses, carnage, footprints, drying, movement, claws, dungeon, bossfight, slide, items, combos, traps, obstacles, collapse, gate, ui, death, blob, blobboss, gen, gendeep, routes, walls, props, loot, dark, spitter, rot, rotwhip, armour.
Recorded runs are in `tests/*.mp4` (the 60 fps sim captured at 30 fps). Current: `gen`, `props`, `loot`, `dark`, `spitter`, `rot`, `rotwhip`, `dungeon`, `traps`, `obstacles`, `collapse`, `gate`, `ui`, `death`, `spears`, `blob`, `blobboss`. The older ones were recorded before the new HUD, demon, javelin rules and effects.

Controls:
- WASD move, mouse aim, LMB attack/combo (J; on a foe off balance it is a riposte), hold RMB for a charged heavy, SPACE roll (a roll toward a drop is a leap), hold SHIFT to guard (press it as a blow lands to parry), F or middle mouse to kick, E to open a chest, search bones or swap a weapon.
- 1 and 2 take the weapon in each hand, Q swaps (he carries two at most). In the lab 1-4 call up any weapon.
- 5 6 7 8 9 0: the six belt slots. Esc or P pauses; F11 toggles full screen.
- Lab only (`?lab=1`): spawn Z demons, X bloaters, C monolith, V ram boss, B monolith boss, N the Forsworn, G an elite, Y a Shieldbearer; K opens a shop stall (with 150 coins); H cycles the armour; T puts the books of thorns and chains in 9 and 0; M switches to the clearing; R resets.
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
- **Bone piles** may hold an arming sword (driven point-first, lying across, or snapped), a faded heater shield, a broken spear, a dented nasal helm on a skull, or a rusted cuirass. E searches one (coins now and then). Rot kills the moss and chokes the torches.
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
- From depth 8 rooms rot by degrees. Black flesh breaks out at the corners and the walls' feet in lobed heaps (up the face, a lip over the floor). Roots run out along the mortar and thin to hair-thin veins, the stone soaked dark round them; they climb faces and pillars. From rot 2, skin hangs from the far walls' cornice in folded, dripping sheets, and membranes span the far corners. Coloured like the monoliths: neutral near-black, a grey rim, wet glints; the only warm things are the pores, which pulse slowly like coals. Blisters breathe and a beat runs out along the big roots. The rot kills the moss and chokes the torches. Safe rooms rot no further than 1.
- **Wall tentacles** sleep in a breathing sac with a puckered socket: ringed and black, a pale sucker-lined belly, a lamprey's mouth (rows of hooked bone-yellow teeth on wet red). The tell is half a second, drawn back along the lane with the mouth dilating, then a lunge with a smear; a hit stops time a moment and the mouth bites on and drags (roll free). Cut, the stump pumps and the cut length writhes, gasping. Tests `rot`, `rotwhip`.

## The Gullet (src/blob.js, source/make_gullet.py)
A black mouth on four legs, rendered to its own sheet the way the demon and bloater are (8 directions; idle, walk, heave, spit, hurt): a domed skull over a deep jaw with yellowed teeth and fangs, four coal eyes. It keeps its distance and heaves (it rears back, its throat sac fills violet, the eyes go white-hot, the jaws part), then spits a gout of the monoliths' sludge where you're going. It backs off when you close and snaps when cornered; it is cut up like the demon. From depth 2.

## Two weapons, stamina, armour (src/player.js, src/gear.js)
- **Two weapons.** He carries two at most, one in each hand: 1 and 2 take each, Q swaps. A weapon found with a hand free is carried; with both full, E takes it in place of the one in his hand (a chest's comes to his hand at once) and that one drops at his feet to be taken back. A javelin bundle keeps its count. The other weapon shows in a small medallion behind the big one. Test `kit`.
- **The scabbard** hangs on his left hip in every sheet and swings with his stride; when the sword is carried but not in hand its hilt stands in the scabbard's mouth (`gear_per_frame` in each sheet's JSON). **The other weapon rides on his back**: the halberd slung across it, or the flail's handle up behind his shoulder with the ball hanging, on a strap (`KNIGHT_BACK=1 make_knight.py`: a layer under him and one over him per facing, riding his chest frame by frame, hidden while he tumbles). The javelins keep their bundle.
- **Stamina** (the gold bar under the health bar): a roll costs 22, a blow 7-12 by weapon, a heavy twice that. It comes back at 32 a second after a 0.6 s pause, slower while charging, cheaper in lighter armour. At nothing he is winded for a moment: no rolls (a refused roll flashes the bar and he shakes his head), slower, weaker blows. Tests keep infinite stamina unless they set `Game.stamina`.
- **Four looks.** Plate (100 health); mail and a nasal helm (80, quicker); a brigandine and a kettle hat (90: a blue-green coat studded with brass rivets over mail; the first blow in each room rings off it, shown as a gold pip that comes back when a room is cleared); leather and a hood (70, 1.1x run, quick rolls, quiet: enemies sense him at 45% of the range, and blows from behind an enemy do double with a dark slash). `KNIGHT_ARMOUR=brig|leather KNIGHT_INSTALL=1 python3 make_knight.py`. The strength draught tears each in its own way. Test `gear`.

## Coins and the shop (src/coins.js, src/shop.js, source/make_keeper.py)
- **Coins** (`Coins.drop(x, y, k)`): gold (5) and bronze (1) pieces burst out, bounce, spin, settle and glint, and are pulled in with a chink when he comes near. From chests (by kind and depth), kills (elites more, bosses a pile), barrels and crates, and bone piles (E searches one). The purse sits beside the kill count and goes with him floor to floor (`Game.run.coins`; carrying them over between runs comes later). Test `coins`.
- **The shop:** a safe stall room on depths 3, 6, 9 and 12 (sometimes 2, 5, 8, 11). A hooded keeper stands in a nook in its side wall, drawn like the knight on his skeleton (`KNIGHT_ARMOUR=keeper make_knight.py`, or `source/make_keeper.py`): a worn leather jerkin, a strap, pouches and a satchel under a heavy charcoal cloak, his face lost in the hood but for the jaw and, when he glances about, a glint of eyes. He idles turning a coin, talks, beckons, nods, flinches and glances away, in eight facings. Before his counter a low trestle table on a worn rug holds his wares in a row (draughts, books, weapons laid on it, armour on a little stand), each with a small paper price tag; the ware you're level with gets a warm rim and its card shows at the top of the screen; E buys. Services: Whetstone +12% damage, Thick Gambeson +15 health, Bellows Lung +20 stamina (for the run), Mend. Prices rise with depth. Tests `shop`, `shop2`.
- He talks in a bubble, a letter at a time with a low murmur (about forty lines: a greeting, words about what you look at, thanks, a refusal when you're short, farewells, mutters, uneasy lines deeper down). Strike him and he flinches and remembers: that shop's prices go up a quarter. He can't be killed. `?shoproom=1` puts a shop second on the first floor; test `shop`.

## The Forsworn (src/brute.js, source/make_brute.py)
An elite: a knight the corruption took and grew. His grown side is a heap of ashen muscle higher than his head, the back behind it gone to black rot with bone spurs breaking out, bruising where they meet; his man's side is dark cold plate with lit edges; his head hangs low in a split great helm, an ember in the slit, the swollen face bursting out of the other half. He drags a broad notched greatsword longer than the knight is tall. Rendered like the demon in 8 directions; slam and sweep leave smears, and dying he drops to his knees and topples onto his plate side. Every move is drawn at its real speed, densely where it's fast: the slam's crouch and heave, the blade held high over his right shoulder, one smeared arc, the weight carried on down, three heaves at the stuck blade and the wrench free; the sweep's coil (hips first), a smeared arc and a step carried round after it; a lumbering stride with the sword's point jumping and sparking on the stone; the charge's roar, pounding run and braced skid; a shaking roar when the plate tears off; a dazed head-shake after a wall; dying, he drops to his knees, sways and goes over. The frame timings live in the sheet's JSON. `?test=bruteanim` shows them all. A stagger from outside his own hit handling (a javelin lodging, the Book of Chains binding him) plays his hurt once, on the same 2.4 s shrug-off as a heavy blow, never restarting it and never over the plate's roar or a daze (it used to restart every frame under the chains and freeze him). Test `brutestagger`.
- Slow, hits hard, tells everything: the slam (a glint, a growl; the blade buried in the floor and stuck there a moment: the opening), the sweep (roll through it), the shoulder charge (a roar, then a run that bowls him over; into a wall he is dazed).
- His left side is plate: blows there spark, do a third and chip it (cracks in three steps; heavy blows and the flail chip faster, the javelin goes through). Enough and it tears off and that side bleeds like the other. Light blows don't stop him; heavy ones do. He joins the pack's attack tokens.
- Dying he drops the sword where it falls. Coins and a better chance of loot. A name plate over him once engaged. Placed, not rolled: one for certain on the second or third floor of a run (off the main way, or guarding the key or the gate, carrying it if the key is carried), then about one a floor from the fourth, two by the eighth, up to three; one to a room. `Gen.census()` counts them. Tests `brute`, `brutelook`.

## Enemy minds (src/ai.js)
- **Senses.** They see in a cone the way they face (150 px; a watcher 190; in a dark room only as far as his lantern). Being seen fills faster when he moves, swings or carries his light into the dark, and deeper down; slower when he stands still or wears leather. Walk plainly into a sleeper's room in front of it and it has him within a beat. **Hearing:** plate clanks (his steps carry 48 px; mail 35, leather 14); a faint sound turns heads, and while he moves about a room the sleepers in it turn their heads more often, often his way.
- **Waking** is a beat (the head snaps round, a growl, a pause, then it comes). Blows landing in a room wake all of it; a heavy blow or a kill is heard next door if that room's doorway is near; struck, or seeing one of its own fall, it always wakes. Some are **watchers**, standing guard facing the doorways. Lost, they go to where they lost him and search in a widening ring (7-11 s), then go back. Tests `senses`, `wake2`.
- **The pack.** Attack tokens: one or two go in at a time (a feint, the strike, then off again); the rest circle out of his reach on his flanks and back. His wind-up makes those in front step back or dodge. They steer round pits, armed spikes, fire, bile, crushers and his swing; gullets won't spit through a fellow; bloaters come on behind the others.
- **Never in a wall.** Bodies push apart through the collision, sleepers start on clear floor, anything overlapping a wall (or a gib inside one) is put at the nearest place it fits. Tests `ai`, `senses`; `?senses=1` draws what they sense.

## Elites and the Shieldbearer (src/brute.js `Elite`, src/shieldbearer.js, source/make_shieldbearer.py)
- From the second floor, one to four mobs a floor come as elites, with a name plate and more coins, and only a few kinds each: demons frenzied, hulking or warded; gullets frenzied or rotting; bloaters hulking or rotting (iron plate is for the men the rot took). **Frenzied:** ember veins, quicker, strikes in combos. **Hulking:** a third bigger, hits harder and throws him. **Rotting:** sores; leaves a trail of bile and bursts in it. **Warded:** a sigil and a chain of light to a bound fellow, who takes its blows. Lab key G; tests `elites`, `elitelook`.
- **The Shieldbearer:** a man-at-arms the corruption took, still behind his shield: lean and hunched, a third taller than the knight, his shield arm grown into the straps, a swollen hump, an ember-lit growth bursting from one eye under a nasal helm, a falchion. The shield is a big kite (faded red, a pale cross, claw gouges). Blows within 70 deg of its face ring off it: no damage, the knight pushed back, the guard (the steel bar over him) worn down; heavy and charged blows chip much more, the flail most. Broken, the shield is knocked wide and he is open for about 1.6 s. Javelins from the front stick in the boards. He turns slowly to keep the shield on the knight: circle him or roll past for his back. He bashes and chops round the shield's edge, both told by a glint and a growl. Dying he lets go of the shield; it topples and stays. From depth 2, as the room's guard nearest a doorway, sometimes with a gullet behind him. Lab key Y; tests `shield`, `shieldlook`.

## New rooms and hidden keys (src/gen.js, src/traps.js, src/game.js)
- **The ruin:** a room whose floor has fallen in, leaving only the tops of its piers. A roll toward a drop becomes a leap that carries to the next firm ground; cracked piers give way a moment after he lands. A fall costs half his health and puts him back on the last solid pier. Test `parkour`.
- **Ossuary** (a maze of shelf walls packed with skulls and bones in their niches), **bridge** (one span over a drop, with a rear guard that climbs up behind him). Every ruin pier stands on its own shaft of masonry going down into the dark. Test `rooms2`.
- **Water:** now and then a low stretch of a floor lies under still black water: deep in the lowest part of a room, shallower out from there, then puddles in the mortar and damp stone, following the floor's own joints. It can run on through a doorway, and the rooms round it have damp patches. Wading is slower the deeper it is, for demons too. Ripples, drips that ring the surface, rings and spray where something wades, torches and bodies reflected as broken strokes. Test `water`.
- **Crumbling walls:** a vault's doorway filled with rough rubble set in the old dressed frame; the passage shows dim beyond it and grit drifts from a hole near its head. Three blows crack it open and bring it down, its stones tumbling back into the passage. Test `walls`.
- **Walls in front:** a wall's top and its face sort with the bodies by the floor line the wall stands on, so side walls, doorway jambs, a passage's far wall and the steps of a round room hide the part of a body behind them; the knight's outline shows through.
- **Hidden keys:** under bones (stand and press E), in one of a huddle of urns, lying unlit in a dark room, behind a crumbling wall, carried by the strongest enemy in a room before the gate, or on a ruin's side island; each with a glint or scratch marks as a tell. Test `keys`.
- **Pillars** are drawn standing and sorted with the bodies: only their footprint is solid, so he can walk behind them. Wall tops are sorted in 2 px rows. `Gen.audit(G)` checks a built floor as played: everything reachable, no open floor out of his reach.

## Boss entrances (src/boss.js)
- A run's boss chamber is dark until he comes. Crossing in, he walks a few steps into the dark, the grate crashes down behind him and a low drone sets in. Six braziers catch a pair at a time toward the far end; the camera follows the light to the boss and pushes in (a real zoom in the post shader). The ram rises from its kneel, snapping the chains that bound it to rings in the floor and cracking the flags under its fists; its roar slows the world and blows dust and embers outward. The monolith's pool boils, the column tears up through the floor, heads gasp out of its skin, and its eye snaps open with a flash. Its name stamps in letter by letter over an ember wipe, then the camera snaps back as the bar fills. About 7 s; attack, heavy or roll skips it after a second. Tests `bossintro`, `bossintro2`.
- Run bosses have a quarter more health. **Ram:** a leaping slam whose mark follows him then sets; a charge that brings stones down off the wall (in stage III it skids round and charges again); a stage III stomp sending rings to roll through; enraged chains ending in a leap. **Monolith:** a neck that burrows and bursts up under him (cut it where it went in); a flood wave with gaps; a grab that lifts him and slams him; heads that tear free and crawl. A hit now flashes white-hot at the edge and cools off the hide. Tests `rammoves`, `blobmoves`, `ramduel`, `blobduel`.

## Menus and the screen (src/menu.js, `Screen` in src/core.js)
- A title screen drawn on the game canvas over the run's first floor (Descend, Feel Lab, Controls, Settings); Esc or P pauses (resume, restart, controls, settings, main menu). Volume and screen shake are kept between visits. `?test=`, `?lab=1`, `?depth=`, `?seed=` go straight in.
- The canvas fills the window, at a whole-number scale when one nearly fills it and the exact fit otherwise, letterboxed in near-black. F11 toggles full screen.

## Guard, parry, riposte, kick (src/verbs.js; poses by `KNIGHT_VERBS=1 make_knight.py` into sprites/knight/verbs/)
- **The guard:** hold Shift to raise his weapon across him and edge along slowly (42% pace). Blows from the front (within about 75 deg) cost stamina by weight (x1.1 light, x1.5 medium, x2.2 heavy) and push him back a step; a heavy one, or one he hasn't the breath for, beats the guard aside (he reels 0.55 s and 30% gets through). Stamina comes back at a third behind it. Roll is Space alone now.
- **The parry:** guard in the last 0.17 s before a blow lands and it rings off: no stamina, sparks, a hit-stop, and the attacker is knocked off balance (a cracked guard over it). Pressing again within half a second narrows the window to 0.07 s. Cutting into a demon's wind-up is the same clash. Bosses need three.
- **Unblockable** blows warn with a red glint: the Forsworn's slam and charge, the ram's charge, leap and stomp, the monoliths' sweeps and grabs, bile and vomit, bloaters, traps. Roll.
- **The riposte:** attack a foe that is off balance (parried, a Shieldbearer's guard broken, kicked into a wall, the Forsworn staggered or stripped of his plate, the ram dazed) within about 46 px: the sword's thrust and wrench, the flail overhead, the halberd's chop, the javelin stab, a beat of slow motion and a camera push, and he can't be hurt during it. It kills most things; elites lose a third, bosses an eighth.
- **The kick** (F or middle mouse, 14 stamina, 3 damage): a shove by weight (a demon flies about 90 px). Into a wall: off balance. Off ledges and into the ruin's drop, onto spikes, into fire, crushers and bile, into each other (bowling, up to three deep). It batters a Shieldbearer's guard, barely moves the Forsworn (staggers him once his plate is gone), doesn't move bosses. Barrels roll and crates slide, and break where they stop.
- Against his guard, demons feint, wait or press; the Forsworn slams and the Shieldbearer bashes. A faint steel arc on the floor shows the guard's reach; the stamina housing turns steel while guarding. Tests `parry`, `kick`, `riposte`.

## Music (music/, src/music.js, tools/make_music.py, source/music/)
- Played from real recorded CC0 instruments (VSCO 2 CE, VCSL, a Freesound crowd choir; music/CREDITS.md) by a sampler in `tools/make_music.py`, from text scores in `source/music/*.score`, into Ogg loops with their loop points in `music/music.json` (mirrored into src/music.js).
- The title plays the oath's theme (D Aeolian). Each depth band has its floor music: the upper halls (D Dorian), the deep (A Phrygian), the rot (F# Locrian). A combat layer in the same tempo and key fades in while enemies are awake near him and out 4 s after the fight. The keeper's room has its own tune; the floor's music resumes where it left off.
- Each boss's entrance sting lands its blow on the title card; its fight music has one section per stage (the Black Ram: E Phrygian riffs, timpani and low brass; the Monolith: clusters and a pounding pulse rising a semitone each stage), changed on the next bar line; a resolution plays on the kill. Death and the stair down have stings. Pausing dips the music; the loudest sounds duck it.
- Music plays on media elements (it works from file://) after the first click or key. Settings has its own MUSIC slider. `Music.log` records every change; `?test=music` walks every state. Rebuild: `python3 -I tools/make_music.py render DL [names]`; `check DL OUT` (waveforms, spectrograms, loudness, loop seams); `keys DL OUT` (every instrument's pitch).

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
- **Batch 4:** the beam hums while held, catches with a whump, burns on a seamless designed loop, sizzles on flesh and stops with a hot snap; books open with cover, pages, leather and a deep thrum; the well groans. His hurt is an armour clank, a body thud and a grunt that never repeats twice running; a heavy blow brings a real cry and a crunch, and a heartbeat comes in below a third of his health. Coins, draughts, chains and thorns have their own; the wall whip cracks like a whip; footsteps follow the armour. `bake_sounds.py design` renders the synthesised takes from numpy.
Recorded CC0 sounds (about 130 takes from OpenGameArt, listed with links in `sounds/CREDITS.md`) play for almost every event, mostly with 2-6 variants that never repeat twice running and vary a little in pitch and level. They go through a mixer in `src/audio.js`: layered events (a heavy blow is flesh, bone, blade and a low boom), panning and distance from the knight, a generated stone-room reverb that grows with the room, per-event voice limits, ambience ducked under big moments, a glue compressor and a limiter. `src/sfx.js` places every monster's and trap's sounds where it stands, gives traps, gates, chests, barrels, the rot and the blobs their own sounds, and adds footsteps by surface (stone, grass, blood) with mail or plate, the stair down, a death sting, and the dungeon's ambience (a bed that darkens with depth, wind, drips, far rumbles, torch crackle, flame jets). `python3 tools/bake_sounds.py` packs `sounds/` into `src/sound_data.js`; `build DL` rebuilds the takes from the downloaded packs; `report` prints their levels. With no AudioContext everything is silent, and the old synth covers any take that can't be decoded.

## Inventory (src/items.js)
Six slots along the bottom edge on 5 6 7 8 9 0. Any slot holds anything: draughts (healing +45, strength, quicksilver, iron skin) stack to three, books (the Beam, Weight, Thorns, Chains) one each; a new kind goes in the first empty slot, and with the belt full a find stays where it lies. In the lab and the tests the belt starts heal, strength, beam, weight, quicksilver, iron skin (T swaps 9 and 0 for thorns and chains).
- **Quicksilver:** 10 s at 1.35x pace, blows and rising, breath back twice as fast, green-gold afterimages, a tired wobble after. **Iron skin:** a grey-iron shell takes the next three blows whole (a clang and a crack each, shattering on the third) or lasts 15 s. The draughts share a cooldown.
- **Book of Thorns** (src/books.js): he slams the book toward his aim; a seam cracks out along the floor with a red glow in it, then a wave of black-iron thorns with bone points bursts up along it (about 170 px), runs through what stands there (24, lifted and held on the point, bleeding), stands a beat, cracks and sinks, and leaves broken floor that fades. 7 s to read again.
- **Book of Chains:** barbed chains shoot from the pages to up to four enemies in front of him, latch and bind them for 2.5 s (they can't strike and are dragged toward him while the chains sag, snap taut and rattle), then yank (8) and shatter into falling links. A boss is only slowed. 10 s. Test `books2`.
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
- **Tentacles** (`Limb`): long ropes, 205 px on the small monolith and 290 px on the boss's necks, simulated with momentum, gravity, floor friction and muscles bending them joint by joint (stiff at the root, loose at the tip); walls and pillars slide them round. They lie in coils, uncoil and feel along the floor at the knight, gather into an S with the front raised over the mark, and the lash runs the S down the length so the tip slaps the mark (only that hurts); spent, they lie slack and snap back. Cut one anywhere from root to near the tip; the cut length writhes. Every tube on screen is rastered into one atlas a frame. Test `limbs`.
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
- **The ram's chains.** It kneels bound by four chains from iron rings let into the floor. As it rises they snap; what is left of each drops as loose links at its ring and stays there (fading after about half a minute), never following it.
- **The monolith's flood.** A heavy wall of black sludge rolls across the chamber: an oily back with broken, flowing highlights, a curling frothing lip, a near-black face, tongues of sludge running out ragged ahead of it with their shadows, teardrop globs thrown off the crest that splat with a lit rim, splashes where it meets walls and pillars. Behind it the floor is soaked black, glossy at first, then draining in patches. The gaps stay dry with stained edges: those are the safe lanes.
- **The ram's blows** (`RamFX`): its smash leaves a crater (a broken hole, flags heaved up beside it, cracks that glow ember and cool, a stain that stays about 10 s), stones thrown on arcs that lie as rubble, and a ring of dust rolling out. The leap shows where it will land as a pool of shade with its shadow darkening in it; the landing is the smash, bigger. The charge throws dust and sparks off its feet; into a wall it bursts stone and dust. The stomp's rings are the floor heaving. The roar is a pressure wave that drives dust, embers and gibs outward. Stones from the vault show a growing shadow and sifting grit before they land. Test `ramfx`.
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
- **What comes loose** (`Gore.islands`): after every cut, each part of the frame no longer joined to its piece falls away as its own gib and lies bleeding from its cut end: an arm hanging past the cut, a hand by the hip, a forearm welded to the thigh by a thin neck. Scraps become blood. Test `gore2`.
- **His death** (`KnightDeath` in src/player.js; frames by `KNIGHT_DEATH=1 make_knight.py`, sprites/knight/death/), four ways by what killed him: struck down (reels, drops to his knees, falls on his face); thrown by a great blow (the Ram, the Forsworn, the bosses, any blow of 24+: through the air, onto his back, over and down); burned by flame or bile (hands to his helm, he curls up blackening and smoking); crushed (flattened in a burst of blood). His weapon falls from his hand, clatters and stays; blood pools out under him. The death screen waits for him to come to rest, eases onto the body, and types how he died under THE OATH IS BROKEN; the figures count up and the call to rise comes last. Tests `death`, `death2`.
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
| `src/coins.js` | the purse and coin drops; test `coins` |
| `src/books.js` | the books of thorns and chains; test `books2` |
| `src/gear.js` | the brigandine and leather rules, the scabbard's hilt and the weapon on his back; test `gear` |
| `src/brute.js` | the Forsworn, and the elite modifiers (`Elite`); tests `brute`, `brutelook`, `elites`, `elitelook` |
| `src/verbs.js` | guard, parry, riposte, kick; tests `parry`, `kick`, `riposte` |
| `src/music.js` | the music engine (tracks in music/); test `music` |
| `src/shieldbearer.js` | the Shieldbearer; tests `shield`, `shieldlook` |
| `src/ai.js` | senses, waking, attack tokens, hazard steering, unsticking; tests `ai`, `senses` |
| `src/shop.js` | the shopkeeper, his wares and lines; test `shop` |
| `src/menu.js` | title, pause, controls, settings; the screen fit |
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
