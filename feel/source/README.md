# Knight, enemies, environment and props: top-down pixel art

`SPRITES_GUIDE.md` explains every sheet: frame sizes, anchors, rows, columns, timings, autotile rules and the javelin throw. It is the
README of the download in `export/`.

## The look
- **Like the reference.** A near-black outline round each figure only. Inside it, parts are told apart by a darker tone of the part in
  front, never by black lines. Three flat tones a material with a strong lit side (upper left), and chunky clusters.
- **The knight** is short and stocky with a big great helm and a bold dark visor slit.
- **Weapons** are redrawn in the knight's own pixels every frame, at clean pixel-art angles:
  - a blade seen flat is three pixels wide; turned, it is two with a bright edge
  - nothing is stretched or scaled
  - the grip always sits inside the fist that holds it
  - each weapon's direction is chosen per view, so it always reads the way it really points
- **Monsters** are one continuous surface each, so limbs flow into the body without seams or lines.
- **Ground, cliffs, trees, tufts and rocks** are drawn directly as pixel art.

## Rebuilding
Requires Python 3 with Pillow; the boss and demon also need numpy. Each script writes its files next to it or into its folder.

| script | builds |
|---|---|
| `make_knight.py [weapon ...]` | the knight with the sword, flail, halberd and spear (javelin): idle, walk, run, dodge roll and attack in 8 directions; sheets at 1× and 4×, JSON, the javelin projectile and its shadow, the knight's shadow and 8-direction previews |
| `make_boss.py` | `boss/`: the ram-headed boss |
| `make_demon.py` | the demon (uses the boss's renderer) |
| `make_monolith.py` | the demonic monolith |
| `make_monolith_boss.py` | `monolith_boss/`: the monolith boss and the sludge it spits |
| `make_bloater.py` | the bloater, its spore cloud and stain (uses the boss's renderer) |
| `make_nature.py` | `nature/`: ground tiles, transitions, three kinds of cliff (grass ledge, dirt, rock), grass tufts, rocks, trees, decor |
| `make_props.py` | `props/`: chest, torches, bones |
| `make_scene.py` | `preview_scene.png` and `.gif`: everything together |
| `make_export.py` | `export/sprites/`, organised, with the guide, and `export/knight_sprites.zip` |
| `make_videos.py [name[:anim,...]]` | `export/videos/`: an MP4 of every animation (1080p, 60 fps, all eight directions, real speed then quarter speed, frames numbered) and `export/knight_videos.zip`. Needs ffmpeg |

Earlier versions of the knight's script are kept in `wip/`.
