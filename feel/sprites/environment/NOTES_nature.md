# Nature set

Built by `make_nature.py` (`python3 make_nature.py` in the knight folder; needs only Pillow). Everything is drawn
directly as pixel art: hand-picked hue-shifted palettes (shadows lean teal or purple, lights lean yellow), three or
four flat tones per material, deliberate clusters (blade strokes, clods, leaf clumps, cobbles), light from the upper
left. Sprites (trees, rocks) have a 1 px near-black outline round the silhouette only; tufts only a dark-green line at
the bottom; ground tiles none. The exact frames, anchors and index rules are in `nature.json`.

## Ground: `tiles_base.png`
32 x 32. Rows: grass, dirt, decay. Columns: 4 variants; any variant fits next to any other.
- Grass: a calm lawn: a flat mid-green base, soft patches a shade lighter or darker, and scattered little clusters
  of 2-4 short blades (a dark root, a lit tip, leaning left, up or right).
- Dirt: flat earth with a few clods, pebbles and scuffed hollows.
- Decay: ashen ground split by dark cracks (lit lower rims), pale ash flecks; variants add a black sludge pool with a
  purple sheen, dead roots, a bone splinter.

## Edges: `tiles_grass_dirt.png`, `tiles_dirt_decay.png`
16-tile corner (Wang) sets, two variants each, unchanged layout: variant 0 in columns 0-3, variant 1 in columns 4-7;
tile `i` at column `i % 4`, row `i // 4`. `i = TL*1 + TR*2 + BL*4 + BR*8`, a set bit = that corner has the higher
material (dirt in grass/dirt, decay in dirt/decay).
- Give each map corner a material (0 grass, 1 dirt, 2 decay). Four equal corners: a base tile. Grass + dirt: the
  grass/dirt set. Dirt + decay: the dirt/decay set. Never grass + decay in one cell.
- Grass edges are a jagged fringe of blade tips, the lip dark on its south/east side, with a dark shadow line on the
  dirt under it. Decay edges are a black crust with ash teeth and a stained dirt margin.

## Raised ground: `tiles_cliff_grass.png`, `tiles_cliff_dirt.png`, `tiles_cliff_rock.png`
Corner tiles again, a set bit = that map corner is raised. 8 x 8 tiles: rows 0-3 are TOP tiles, rows 4-7 FACE tiles,
each half laid out like the edge sets (variant 0 in columns 0-3, variant 1 in columns 4-7).
- Draw the ground layer first. Then for each cell (row r, column c), top row first:
  1. `FACE[index of the cell above, (r-1, c)]`, if that index is not 0;
  2. `TOP[index of this cell]`, if not 0.
- Use variant `c % 2` for both (the face pattern repeats every 64 px).
- A FACE tile holds only the face hanging from the cell above's own south edge (empty for indices 0, 4, 5, 8, 10 and 12-15).
- The raised top is the area within 16 px of raised corners; its cobbled south face hangs one tile (32 px) below its
  south edge, ending on the next tile midline. Side walls are 3 px. Low ground is transparent, shadows are
  semi-transparent. Both the top and the face block walkers on the low ground.
- One height map per kind (grass, dirt, rock); don't let two kinds touch.
- Grass ledge: the lawn a shade lighter on top, a broad lit rim, a thick tufted grass overhang with long blades
  hanging over the face, rounded stones of one size in three bonded courses.
- Dirt plateau: a crisp lit lip, then strata: a lighter topsoil band with root ends, darker compacted layers with
  stones on a steady rhythm, a clean shadow at the foot.
- Rocky cliff: lawn on top with a clumpy grass overhang, big grey blocks with crisp lit tops and zigzag cracks in two
  rough courses, grass on a couple of ledges, dark moss creeping up from the foot.

## Sprites
| file | frame | anchor | layout |
|---|---|---|---|
| `grass_tufts.png` | 24 x 20 | (12, 16) | rows: living, dead; columns: small, clump, leafy plant, flower |
| `grass_tufts_wind.png` | 24 x 20 | (12, 16) | rows: the 4 living tufts; columns: 4 sway frames, 180 ms each |
| `rocks.png` | 32 x 28 | (16, 21) | columns: boulder, medium, small cluster, mossy boulder; shadow baked in |
| `trees.png` | 96 x 104 | (48, 96) | columns: alive, dying, dead; shadow baked in |
| `trees_noshadow.png`, `trees_shadow.png` | 96 x 104 | (48, 96) | the same trees without the shadow, and the shadow alone |
| `decor.png` | 24 x 24 | (12, 20) | 2 rows x 8, in order: pebbles, pebbles2, flowers_yellow, flowers_white, flowers_pink, leaves, stepping, stepping2, branch, mushrooms_red, mushrooms_brown, stump, log, bush, bush_berries, bush_dead |

- Decor: the first nine are flat (no outline, a soft dark line at the foot); the last seven stand up (outline, small
  shadow) and are depth-sorted like rocks.

- Tufts use the grass tile's own tones, so they sit in the grass instead of on it. There is no dying stage any more.
- Trees: one skeleton. Alive is one leafy crown of clumps, each lit on its upper left and dark underneath, parted by
  tone, with a few lit leaves; dying is the same crown thinned and browned, limbs showing through, bare twigs, fallen
  leaves; dead is the bare grey limbs with one snapped off and a knot hole.

## Changed layouts
`grass_tufts.png` and `grass_tufts_wind.png` changed (see the table); `rocks.png` gained a 4th column; the cliff sheets,
`decor.png` and the two tree extras are new. The grass and dirt cliff sheets were redrawn without layout changes.
Everything else keeps its old layout.

## Preview
`preview_nature.png` (3x) is a 20 x 12 tile map built with the rules above: grass with tufts and flowers, a dirt path
with stepping stones, a decay patch with dead trees and dead bushes, a grass ledge with trees on it, a rocky cliff
(with an inner corner), a dirt plateau (with a step), dying trees by the path, rocks, decor, and the knight for scale.

## Known weaknesses
- The grass plateau top is only a shade lighter than the low lawn; the dirt plateau top is the same dirt as below. Both
  are set apart mainly by their rim, outline, walls and face.
- There is a single tree design (three states). Mirroring it would put its light on the wrong side.
- Cliff side walls are only 3 px, and only one height level is supported (no stacked cliffs).
- Cliff faces repeat every 64 px (two tiles), so a very long straight cliff shows the rhythm; the rock blocks and
  the strata are regular by design.
- Plateau outlines follow the tile midlines with rounded corners, so plateaus look blocky; the ground edges get a
  small per-variant wobble instead.
- A long straight grass/dirt or dirt/decay edge repeats its fringe every 32 px.
