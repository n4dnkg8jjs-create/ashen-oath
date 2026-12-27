# Props: chest, torches, bones

Made by `make_props.py`; rebuild with `python3 make_props.py` (needs Pillow, and imports `make_knight.py` for the colour ramps and the view). Everything is native 1× pixel art in the knight's style:

- three flat tones a material, lit from the upper left
- a bold ink outline, and ink lines where one part passes in front of another
- the same oblique top-down view as the knight

The props are modelled in 3D and painted with a depth buffer, so the lines between parts come from what is actually in front.

Contact shadows are baked into the sprites, half transparent. The sconce has none, since it hangs on a wall. All sizes, anchors and timings are in `props.json`. The anchor is the pixel that stands on the ground point; for the sconce, it's the point where it's fixed to the wall.

## Chest — `chest.png`
- **Frames:** 48 × 48, anchor (24, 38).
- **Rows:** facings S (lock toward the camera), E, N (hinges toward the camera), W.
- **Columns, 11:**
  - `closed`
  - `opening 1–6` at 70, 60, 55, 55, 60, 80 ms. The lid swings to 110° and settles back.
  - `open 1–4`, a loop at 700, 80, 130, 80 ms. The gem on the gold glints: a small four-point star that grows and fades.
- **Model:** an oak box with two iron bands wrapping box and lid, corner plates, rivets and an iron rim. A lock plate with a keyhole sits on the front, with a hasp hanging from the lid over it. Each end has a carrying handle, and hinge knuckles run along the back.
- **Lid:** a half-barrel of nine staves on a real hinge along the back top edge. In every facing and every frame it stays attached there. Its inside is dark boards inside an iron rim.
- **Open:** you see the inner boards, a heap of coins standing a little proud of the rim, and a red gem.

## Standing torch — `torch_stand.png`, `torch_stand_glow.png`
- **Frames:** 8 at 32 × 64, anchor (16, 60), 90 ms a frame, looping.
- **Build:** an iron tripod grips a wooden pole with iron collars. The top of the pole is wound in tarred cloth, with an iron cup above holding burning tar. The cup's rim catches the firelight.
- **Flame:**
  - three tongues that rise and fall
  - deep red-orange, orange, yellow and a near-white core, with a dark-red rim instead of ink
  - scraps of flame that break off the top and rise
  - five embers drifting up and cooling
- **Loop:** every motion repeats exactly over the 8 frames. Measured change between neighbouring frames is 42–62 pixels, and the wrap from 7 back to 0 is 58, so there's no pop.
- **Glow:** 8 frames, 64 × 64, in flat alpha steps (a pixel-art glow) that breathe with the flame. Place it at `offset_from_anchor` in the JSON, under or over the scene.

## Wall sconce — `torch_sconce.png`, `torch_sconce_glow.png`
- **Frames:** 8 at 32 × 56, anchor (16, 38) = where it's fixed to the wall.
- **Rows:**
  - S: hangs on a north wall, facing the camera.
  - E and W: hang on walls seen from the side, where the plate is seen edge-on.
- **Build:** a riveted iron plate with a pointed top and a ridge, and two arms out to an iron cup. The torch leans out of the cup, its wrapped head burning with the same flame at 0.8 scale.
- **Glow:** 8 frames a row, with an offset per facing in the JSON.

## Bones — `bones_small.png` (40 × 28, anchor 20, 19), `bones_large.png` (64 × 40, anchor 32, 29)
- **Small:** a skull on two crossed femurs, two small bones beside them.
- **Large:**
  - a rib cage lying on its back (spine and arched ribs)
  - two femurs crossed under a front-facing skull
  - an arm bone behind
  - a second skull turned to the right
  - a loose jaw, vertebrae and finger bones scattered in front
- **Bones:** 3D capsules with knobbed (twin-knuckle) ends, in two bone tones (fresher and older), with a few dark rot patches. A ragged stain of dried blood is soaked into the ground under each pile.
- **Skulls:** a skull is only 8–10 pixels wide, so the faces are small pixel masks (front, three-quarter, profile, from above, mirrored as needed). They're shaded from the upper left and set into the 3D pile at their depth. Built from balls, the eye sockets merged into one smudge.

## Previews
- `preview_props.png` and `preview_props.gif` (3×): the knight with the chest opening, two standing torches, two sconces on a stone wall, and both bones piles on grass.

## Known weaknesses
- From its end (E/W), the chest is tall for its width: the half-barrel lid, which is longer than it is deep, recedes upward in this oblique view. It is correct for the projection but reads a little like an upright loaf. The front and back views are the strong ones.
- On the E/W sconce the wall plate is seen edge-on, so those two facings are mostly the torch, arm and cup.
- The torch body doesn't flicker with the flame; only the flame, embers and glow animate.
- The skulls' faces are hand-set pixel masks; everything else in the piles is modelled.
