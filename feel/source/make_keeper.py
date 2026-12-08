"""The shopkeeper, for a top-down pixel-art game: a lean, wary trader in a worn leather jerkin (a strap across it to a satchel on his
left hip, pouches on his belt) under a heavy hooded travel cloak, his face lost in the hood's shadow but for the jaw and, now and
then, two small eyes catching the light. No weapon; a coin in his fingers.

He is drawn the way the knight is, so the two read as one game: make_knight.py's skeleton, proportions, painter, palette rules and
outline, with its keeper look (KNIGHT_ARMOUR=keeper: see keeper_pose, keeper_head and keeper_cloak there). This script just runs it.

Run:  python3 make_keeper.py          writes keeper_sheet.png, keeper_shadow.png and keeper_sheet.json into ../sprites/npc/keeper/
      (KNIGHT_PREVIEW=1 KNIGHT_OUT=dir also writes a 4x preview there; leave out the install with KEEPER_DRY=1)

Animations (8 directions S SE E NE N NW W SW, every one the figure turned, never mirrored), frames 96 x 96, feet at (48, 72):
  idle   12  breathing (the body sinks a pixel, the head a beat later), his weight going from foot to foot, the coin flipped once
  talk    8  the head bobbing with the words, the left hand out palm up
  beckon  8  the right hand up by his shoulder, curling twice toward himself
  nod     6  a slow nod, a hand to his chest
  flinch  5  struck: he jerks back and ducks, the arms up before his face
  glance  8  a nervous look away over his right shoulder, the eyes catching the light, and back
"""
import os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
if __name__ == '__main__':
    env = dict(os.environ, KNIGHT_ARMOUR='keeper')
    if not os.environ.get('KEEPER_DRY'): env['KNIGHT_INSTALL'] = '1'
    sys.exit(subprocess.call([sys.executable, os.path.join(HERE, 'make_knight.py')], env=env))
