"""Dungeon set, in the nature set's style and view (32 px tiles, top down with a slight 3/4 tilt so walls show a south face, light
from the upper left). No props: floors, walls, half pillars and stairs only.

Run:  python3 make_dungeon.py        (needs only Pillow; writes into dungeon/)

Drawn the way make_nature.py draws: one hue-shifted stone palette for the whole set (shadows lean violet, lights lean warm), a few
flat tones per material, a calm flat base with a few deliberate marks (a crack with a lit lip, a chipped corner, a worn patch), no
dither, no noise. Floors are the lightest thing so fights and blood read on them; wall faces a step darker with a crisp lit top to
every block (the rock cliff's idiom); wall tops nearly black, so a room reads as cut out of solid rock.

Floors use the nature layouts, so the game's ground code lays them unchanged:
  dungeon_floor.png          rows: flagstones, bricks, old damp flags; 4 variants each, any variant beside any other
  dungeon_flags_bricks.png   16-tile corner set (flagstones 0 / bricks 1), 2 variants: tile i at column v*4 + i%4, row i//4,
  dungeon_bricks_damp.png    i = TL + 2 TR + 4 BL + 8 BR, a set bit = the higher material. Never flagstones + damp in one cell.
Walls are not tiles but textures the game extrudes, so rooms can be any shape (round rooms, tall boss walls):
  dungeon_wall_face.png      64 px wide, repeating: a cornice (the top CORNICE rows), two block courses (the next COURSES rows,
                             repeated down the wall), a plinth (the last PLINTH rows). A wall H px high draws the cornice, courses
                             to fill, then the plinth.
  dungeon_wall_top.png       64 x 64, repeating: the capstones on top of the walls. The game lays them 'depth' px deep round every
                             room and leaves the rock beyond black.
  dungeon_pilaster.png       a half pillar on a wall face: capital (top CAPITAL rows), shaft (SHAFT rows, repeated), base (BASE rows)
  dungeon_stairs.png         64 x 8, repeating both ways: steps climbing away from the viewer (north); one step every 8 px.
                             Stairs only run north-south: in this view a flight climbing east or west shows no risers and reads flat.
"""
import os, json, random
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'dungeon')
TS = 32
# one stone, three values of it: (joint, shade, base, light, highlight)
# (as the dungeon games do it: the floor dark and quiet so fighters and blood stand out on it; the wall faces a step lighter;
# the wall tops the palest thing in the room, a broad pale border that draws the room's shape against the black outside)
FL = [(34, 31, 40), (54, 51, 60), (68, 65, 73), (84, 81, 87), (106, 103, 106)]           # flagstones
BR = [(36, 29, 37), (56, 48, 54), (70, 61, 64), (86, 77, 76), (106, 97, 94)]             # bricks: a touch warmer
DP = [(28, 26, 36), (44, 43, 55), (58, 57, 68), (72, 71, 82), (92, 91, 98)]              # old damp flags: darker, cooler
WL = [(30, 26, 36), (60, 55, 65), (84, 79, 88), (108, 103, 109), (138, 133, 134)]        # wall faces
CP = [(46, 40, 54), (116, 110, 118), (150, 144, 148), (178, 172, 170), (206, 200, 192)]  # wall tops: joint, shade, base, light, highlight
MOSS = [(30, 62, 54), (44, 92, 60), (64, 122, 62)]
CORNICE, COURSES, PLINTH = 6, 24, 9
CAPITAL, SHAFT, BASE = 7, 12, 8


def grid(w, h, c): return [[c] * w for _ in range(h)]


def save(g, name):
    h, w = len(g), len(g[0]); im = Image.new('RGBA', (w, h)); px = im.load()
    for y in range(h):
        for x in range(w):
            c = g[y][x]
            if c is not None: px[x, y] = c if len(c) == 4 else c + (255,)
    im.save(os.path.join(OUT, name)); return im


def put(g, x, y, c):
    if 0 <= y < len(g) and 0 <= x < len(g[0]): g[y][x] = c


# ---------------------------------------------------------------- floors
def slab(g, x0, y0, x1, y1, P, rng, marks=1.0, bevel=True):
    """one flagstone filling [x0,x1) x [y0,y1): the joint on its top and left (its neighbours close the other two sides), a flat
    face, a thin lit edge along its top and a shaded one along its bottom, and now and then one deliberate mark"""
    J, S, B, L, H = P
    # every stone is its own piece: its face a touch lighter or darker than its neighbours' (never a pattern laid on top)
    k = rng.choice((-6, -3, 0, 0, 3, 6)); sh = lambda c, d=0: tuple(max(0, min(255, v + k + d)) for v in c)
    B, L, S = sh(B), sh(L), sh(S)
    for x in range(x0, x1): put(g, x, y0, J)
    for y in range(y0, y1): put(g, x0, y, J)
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1): put(g, x, y, B)
    w, h = x1 - x0, y1 - y0
    if bevel:
        for x in range(x0 + 1, x1): put(g, x, y0 + 1, L); put(g, x, y1 - 1, S)
        for y in range(y0 + 2, y1 - 1): put(g, x1 - 1, y, S); put(g, x0 + 1, y, sh(P[2], 5))
        put(g, x0 + 1, y0 + 1, H)
        # worn round at the corners, and the foot's shade carried a pixel up the right side: a chunky, dressed block
        for (cx, cy) in ((x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)):
            if rng.random() < 0.7: put(g, cx, cy, J if rng.random() < 0.5 else S)
        if w >= 14 and h >= 14:                                                # a second, softer shade inside the foot
            for x in range(x0 + 3, x1 - 2): put(g, x, y1 - 2, sh(P[2], -4))
    r = rng.random() / max(marks, 1e-6)
    if r < 0.12:                                                         # a crack: in from an edge, the lit lip under it
        x, y = (rng.randint(x0 + 3, x1 - 4), y0 + 1) if rng.random() < 0.5 else (x0 + 1, rng.randint(y0 + 3, y1 - 4))
        down = y == y0 + 1
        for k in range(rng.randint(4, min(9, (h if down else w) - 4))):
            if not (x0 < x < x1 - 1 and y0 < y < y1 - 1): break
            put(g, x, y, J)
            if g[y + 1][x] == B: put(g, x, y + 1, L)
            if down: y += 1; x += rng.choice((-1, 0, 0, 1))
            else: x += 1; y += rng.choice((-1, 0, 0, 1))
    elif r < 0.40:                                                         # a chipped corner
        cx, cy = rng.choice(((x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)))
        sx, sy = (1 if cx == x0 + 1 else -1), (1 if cy == y0 + 1 else -1)
        for (i, j) in ((0, 0), (1, 0), (0, 1), (2, 0)): put(g, cx + sx * i, cy + sy * j, J)
        put(g, cx + sx * 1, cy + sy * 1, S)
    elif r < 0.48 and w >= 10:                                             # grit: a pebble and its shadow
        x, y = rng.randint(x0 + 3, x1 - 4), rng.randint(y0 + 3, y1 - 4)
        put(g, x, y, H); put(g, x + 1, y, L); put(g, x, y + 1, S); put(g, x + 1, y + 1, J)


LAYOUTS = {0: [(0, 0, 32, 32)], 1: [(0, 0, 32, 16), (0, 16, 32, 32)], 2: [(0, 0, 16, 32), (16, 0, 32, 32)],
           3: [(0, 0, 32, 16), (0, 16, 16, 32), (16, 16, 32, 32)]}


def flags(g, rects, P, rng, damp=False):
    for (x0, y0, x1, y1) in rects:
        slab(g, x0, y0, x1, y1, P, rng, marks=1.5 if damp else 1.0)
        if damp:                                                           # moss creeping along a joint
            if rng.random() < 0.55:
                x = rng.randint(x0, x1 - 6)
                for i in range(rng.randint(3, 7)): put(g, x + i, y0, MOSS[1] if i % 3 else MOSS[2]); put(g, x + i, y0 + 1, MOSS[0]) if rng.random() < 0.4 else None
            if rng.random() < 0.4:
                y = rng.randint(y0, y1 - 5)
                for i in range(rng.randint(3, 6)): put(g, x0, y + i, MOSS[1] if i % 2 else MOSS[0])


def bricks(g, qx0, qy0, qx1, qy1, rng):
    """worn bricks, 16 x 8, in a running bond that carries on from tile to tile; only the part inside the given rectangle"""
    J, S, B, L, H = BR
    for row in range(qy0 // 8, (qy1 + 7) // 8):
        y0 = row * 8; off = 8 if row % 2 else 0
        for bx in range(-off, 32, 16):
            dark = rng.random() < 0.16; chip = rng.random() < 0.1
            for y in range(max(y0, qy0), min(y0 + 8, qy1)):
                for x in range(max(bx, qx0), min(bx + 16, qx1)):
                    i, j = x - bx, y - y0
                    c = J if (j == 0 or i == 0) else L if j == 1 and not dark else S if j == 7 else (S if dark else B)
                    if chip and i >= 13 and j <= 2 and (15 - i) + j < 3: c = J
                    put(g, x, y, c)


def floor_tile(mat, v, seed, quads=None):
    rng = random.Random(seed); g = grid(TS, TS, FL[2])
    Q = [(0, 0, 16, 16), (16, 0, 32, 16), (0, 16, 16, 32), (16, 16, 32, 32)]
    if quads is None:
        if mat == 0: flags(g, LAYOUTS[v], FL, rng)
        elif mat == 1: bricks(g, 0, 0, 32, 32, rng)
        else: flags(g, LAYOUTS[v], DP, rng, damp=True)
        return g
    for q, m in zip(Q, quads):
        if m == 0: flags(g, [q], FL, rng)
        elif m == 1: bricks(g, *q, rng)
        else: flags(g, [q], DP, rng, damp=True)
    return g


# ---------------------------------------------------------------- walls
def block(g, x0, y0, w, h, P, rng, wrap=64, mark=None):
    """a dressed block in a course (the rock cliff's idiom): a crisp lit top face, a lit left edge, the right edge and underside
    in shade, the gap round it; wraps horizontally"""
    J, S, B, L, H = P
    for j in range(h):
        for i in range(w):
            x = (x0 + i) % wrap
            if i == w - 1 or j == h - 1: c = J
            elif j == 0: c = H if i < w - 3 else L
            elif i == 0: c = L
            elif j == h - 2 or i == w - 2: c = S
            else: c = B
            if mark == 'chip' and i >= w - 5 and j <= 3 and (w - 2 - i) + j < 3: c = J
            put(g, x, y0 + j, c)
    if mark == 'crack':
        x, y = x0 + rng.randint(4, w - 6), y0 + 1
        for k in range(h - 3):
            put(g, x % wrap, y, J)
            if g[y][(x + 1) % wrap] == B: put(g, (x + 1) % wrap, y, L)
            y += 1; x += rng.choice((-1, 0, 1))


def wall_face():
    rng = random.Random(7); H = CORNICE + COURSES + PLINTH; g = grid(64, H, WL[0])
    J, S, B, L, Hh = WL
    # the cornice: a lit band standing proud of the wall, its shadow under it
    for x in range(64):
        g[0][x] = Hh; g[1][x] = L; g[2][x] = L; g[3][x] = B; g[4][x] = S; g[5][x] = J
        if x % 16 == 15: g[1][x] = B; g[2][x] = B; g[3][x] = S
    # two courses of big blocks, bonded
    for ci, (off, ws) in enumerate(((0, (22, 20, 22)), (11, (20, 24, 20)))):
        x = off
        for k, w in enumerate(ws):
            block(g, x, CORNICE + ci * 12, w, 12, WL, rng, mark={(0, 1): 'crack', (1, 2): 'chip'}.get((ci, k)))
            x += w
    for (sx, L0, wd) in ((7, 9, 2), (29, 6, 1), (44, 11, 2), (58, 5, 1)):     # damp streaks run down from under the cornice
        for j in range(L0):
            for i in range(wd):
                c = g[CORNICE + 1 + j][(sx + i) % 64]
                if c in (B, L, Hh): g[CORNICE + 1 + j][(sx + i) % 64] = S if c == B else B
    # the plinth: a course standing a little proud, lit along its top, dark and damp at the foot
    y0 = CORNICE + COURSES
    for x in range(64): g[y0][x] = Hh if x % 32 else L
    for x in range(64):
        for j in range(1, PLINTH):
            c = L if j == 1 else B if j < 5 else S if j < PLINTH - 1 else J
            if x % 32 == 31: c = J if j > 0 else c
            if x % 32 == 0 and 1 < j < PLINTH - 1: c = L
            g[y0 + j][x] = c
    return g


def wall_top():
    """the top of the walls: pale capstones, 16 px deep, in a broken bond; each with a lit top and left edge and a shaded foot"""
    rng = random.Random(3); g = grid(64, 64, CP[2]); J, S, B, L, H = CP
    for row in range(4):
        y0 = row * 16; x = (0, 9, 4, 13)[row]
        for w in ((20, 24, 20), (24, 18, 22), (22, 20, 22), (18, 24, 22))[row]:
            for j in range(16):
                for i in range(w):
                    c = J if (i == 0 or j == 0) else H if j == 1 and i < w - 3 else L if (j == 1 or i == 1) else S if (j == 15 or i == w - 1) else B
                    g[y0 + j][(x + i) % 64] = c
            if rng.random() < 0.3:                                             # a chipped corner
                for (i, j) in ((w - 1, 1), (w - 2, 1), (w - 1, 2)): g[y0 + j][(x + i) % 64] = J
            x += w
    return g


def pilaster():
    """a half pillar, 16 px wide (the shaft 12, its capital and base the full 16)"""
    J, S, B, L, Hh = WL; H = CAPITAL + SHAFT + BASE; g = grid(16, H, None)
    def band(y, x0, x1, top):
        for x in range(x0, x1):
            t = (x - x0) / (x1 - x0 - 1)
            c = J if x in (x0, x1 - 1) else Hh if top and t < 0.6 else L if t < 0.35 else B if t < 0.7 else S
            g[y][x] = c
    for j in range(CAPITAL):
        if j < 4: band(j, 0, 16, j == 0)
        else: band(j, 1, 15, False)
        if j == 3:
            for x in range(1, 15): g[j][x] = S
    for j in range(SHAFT):
        y = CAPITAL + j; band(y, 2, 14, False)
        if j == SHAFT - 1:
            for x in range(3, 13): g[y][x] = J
        if j == 0:
            for x in range(3, 9): g[y][x] = Hh
    for j in range(BASE):
        y = CAPITAL + SHAFT + j
        if j < 2: band(y, 1, 15, j == 0)
        else: band(y, 0, 16, j == 2)
        if j == BASE - 1:
            for x in range(16): g[y][x] = J
    return g


STEP = 10


def stairs():
    """steps climbing north, one every STEP px: a broad flat tread of two stones, its nose worn pale, the riser under it in
    shade and darkest where it meets the tread below (so each step reads as a block standing on the next)"""
    J, S, B, L, Hh = FL; g = grid(64, STEP, B); rng = random.Random(11)
    for x in range(64):
        col = [B, B, (B[0] + 5, B[1] + 5, B[2] + 5), L, L, Hh, S, (S[0] - 8, S[1] - 8, S[2] - 6), (J[0] + 6, J[1] + 6, J[2] + 8), J]
        for y in range(STEP): g[y][x] = col[y]
        if x % 32 == 9: g[0][x] = g[1][x] = g[2][x] = g[3][x] = g[4][x] = S; g[6][x] = g[7][x] = J        # the joint between a step's two stones
        if x % 32 == 10: g[1][x] = g[2][x] = g[3][x] = L
    for (x, y) in ((20, 5), (21, 5), (47, 5), (3, 5)): g[y][x] = L                                          # chips out of the nose
    return g


def curb():
    """the low stone curb down each side of a flight: 6 px wide, STEP tall, stepping down with the stairs"""
    J, S, B, L, Hh = CP; g = grid(6, STEP, B)
    for y in range(STEP):
        row = [J, L, B, B, S, J]
        for x in range(6): g[y][x] = row[x]
    for x in range(1, 5): g[0][x] = Hh; g[STEP - 1][x] = J; g[STEP - 2][x] = S
    return g


IRON = [(8, 8, 12), (22, 22, 28), (38, 38, 46), (62, 62, 72), (96, 98, 110)]              # black cast iron: outline .. glint
BRASS = [(70, 46, 16), (150, 104, 36), (212, 164, 64), (246, 220, 130)]


def door():
    """a black cast-iron door, 64 x 48 (the height of a wall face), hinged on its left: a heavy riveted frame; round bars with
    spear points under the top rail; a mid rail; a solid riveted kick plate along the foot; three long strap hinges reaching in
    from the hinge post; and on the free (right) edge a box lock with a black keyhole and a ring pull under it. Lit from the
    upper left; a little rust where water sits."""
    Hh = 48; g = grid(64, Hh, None); K, D, B, L, H = IRON; RUST = (78, 42, 26); RUST2 = (52, 30, 22)
    def box(x0, y0, x1, y1, face=B):                                           # a bevelled plate
        for y in range(y0, y1):
            for x in range(x0, x1):
                e = x in (x0, x1 - 1) or y in (y0, y1 - 1)
                g[y][x] = K if e else H if (x == x0 + 1 and y == y0 + 1) else L if (x == x0 + 1 or y == y0 + 1) else D if (x == x1 - 2 or y == y1 - 2) else face
    def rivet(x, y): g[y][x] = H; g[y + 1][x] = D
    box(0, 0, 64, Hh, None)                                                     # the frame: four stiles as plates, open between
    for y in range(Hh):
        for x in range(64):
            if 5 <= x < 59 and 5 <= y < Hh - 5: g[y][x] = None
    box(0, 0, 6, Hh); box(58, 0, 64, Hh); box(0, 0, 64, 6); box(0, Hh - 6, 64, Hh)
    for (x, y) in ((2, 2), (60, 2), (2, Hh - 4), (60, Hh - 4), (31, 2), (31, Hh - 4), (2, 23), (60, 12), (60, 38)): rivet(x, y)
    for bx in range(10, 56, 7):                                                 # round bars: glint, body, shade; spear points up top
        for y in range(8, Hh - 14):
            g[y][bx - 1] = K; g[y][bx] = H if y % 8 == 3 else L; g[y][bx + 1] = B; g[y][bx + 2] = D; g[y][bx + 3] = K
        for (dx, dy, c) in ((1, -1, L), (0, -1, K), (2, -1, K), (1, -2, H), (0, -2, K), (2, -2, K), (1, -3, K)): g[8 + dy][bx + dx] = c
    box(5, 20, 59, 25)                                                          # the mid rail, riveted at every bar
    for bx in range(10, 56, 7): rivet(bx + 1, 21)
    box(5, Hh - 15, 59, Hh - 5, D)                                              # the kick plate: solid, studded, rust along its foot
    for x in range(9, 57, 6): rivet(x, Hh - 13); rivet(x + 3, Hh - 9)
    for x in range(7, 57):
        if (x * 7) % 5 < 2: g[Hh - 7][x] = RUST if (x * 3) % 4 else RUST2
    for hy in (9, 22, 36):                                                      # strap hinges: a knuckle on the post, a long strap to a point
        for j in range(4): g[hy + j][0] = K; g[hy + j][1] = H if j == 0 else L; g[hy + j][2] = B; g[hy + j][3] = D
        for x in range(4, 22):
            t = 1 if x > 18 else 0
            g[hy - 1 + t][x] = K; g[hy][x] = L if not t else K; g[hy + 1][x] = B; g[hy + 2][x] = D if not t else K; g[hy + 3 - t][x] = K
        g[hy + 1][22] = K; g[hy + 1][23] = K; g[hy][22] = K
        rivet(8, hy); rivet(15, hy)
    box(44, 14, 58, 31)                                                         # the lock case on the free edge
    for (x, y) in ((46, 16), (55, 16), (46, 27), (55, 27)): rivet(x, y)
    for (x, y) in ((50, 19), (51, 19), (52, 19), (50, 20), (51, 20), (52, 20), (50, 21), (51, 21), (52, 21), (51, 22), (51, 23), (51, 24), (51, 25)): g[y][x] = (0, 0, 0)   # the keyhole, black
    for (x, y) in ((49, 18), (50, 18), (51, 18), (52, 18), (53, 18), (49, 19), (49, 20), (49, 21)): g[y][x] = H                      # its lit rim
    for (x, y, c) in ((48, 33, K), (49, 32, L), (50, 32, L), (51, 32, L), (52, 32, B), (53, 33, B), (53, 34, B), (53, 35, D), (52, 36, D), (51, 37, D), (50, 37, D), (49, 36, D), (48, 35, L), (48, 34, L),
                      (47, 34, K), (54, 34, K), (50, 38, K), (51, 38, K), (50, 31, K), (51, 31, K)): g[y][x] = c      # the ring pull
    return g


def key():
    """the key, 14 x 8: a brass ring bow, a long shank, two teeth"""
    g = grid(14, 8, None); O = (40, 26, 10)
    art = ["..OOO.........", ".OhbO.........", "OhO.bOOOOOOOO.", "Ob..bhhbbbbbbO", "ObO.bOOOObObO.", ".ObbO...ObObO.", "..OOO....O.O..", ".............."]
    for y, r in enumerate(art):
        for x, ch in enumerate(r):
            if ch != '.': g[y][x] = O if ch == 'O' else BRASS[3] if ch == 'h' else BRASS[2]
    return g


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    base = grid(TS * 4, TS * 3, None)
    for m in range(3):
        for v in range(4):
            t = floor_tile(m, v, 100 + m * 10 + v)
            for y in range(TS):
                for x in range(TS): base[m * TS + y][v * TS + x] = t[y][x]
    save(base, 'dungeon_floor.png')
    for name, lo, hi in (('dungeon_flags_bricks.png', 0, 1), ('dungeon_bricks_damp.png', 1, 2)):
        g = grid(TS * 8, TS * 4, None)
        for v in range(2):
            for i in range(16):
                t = floor_tile(None, v, 500 + hi * 100 + v * 37 + i, [hi if (i >> b) & 1 else lo for b in range(4)])
                for y in range(TS):
                    for x in range(TS): g[(i // 4) * TS + y][(v * 4 + i % 4) * TS + x] = t[y][x]
        save(g, name)
    save(wall_face(), 'dungeon_wall_face.png'); save(wall_top(), 'dungeon_wall_top.png'); save(pilaster(), 'dungeon_pilaster.png')
    save(stairs(), 'dungeon_stairs.png'); save(curb(), 'dungeon_stairs_curb.png')
    save(door(), 'dungeon_door.png'); save(key(), 'dungeon_key.png')
    json.dump({'tile': TS, 'view': 'top down with a slight 3/4 tilt; light from the upper left; 1x pixel art; no props',
               'floor': {'image': 'dungeon_floor.png', 'rows': ['flagstones', 'bricks', 'damp'], 'variants': 4},
               'edges': {'flags_bricks': 'dungeon_flags_bricks.png', 'bricks_damp': 'dungeon_bricks_damp.png'},
               'wall_face': {'image': 'dungeon_wall_face.png', 'period': 64, 'cornice': CORNICE, 'courses': COURSES, 'plinth': PLINTH},
               'wall_top': {'image': 'dungeon_wall_top.png', 'period': 64, 'depth': 18, 'rim': [list(CP[4]), list(CP[3])], 'ink': [20, 16, 26], 'void': [7, 6, 10]},
               'pilaster': {'image': 'dungeon_pilaster.png', 'w': 16, 'capital': CAPITAL, 'shaft': SHAFT, 'base': BASE},
               'door': {'image': 'dungeon_door.png', 'w': 64, 'h': 48, 'note': 'stands in a 64 px doorway, its foot on the floor line; opening, it lifts into the lintel'}, 'key': {'image': 'dungeon_key.png'},
               'stairs': {'north': 'dungeon_stairs.png', 'curb': 'dungeon_stairs_curb.png', 'step': STEP},
               'notes': ['walls are extruded by the game: every pixel of floor within H px below a wall edge shows the face, the '
                         'row of the face chosen by its distance below the edge (cornice at the top, plinth at the foot)']},
              open(os.path.join(OUT, 'dungeon.json'), 'w'), indent=1)
    print('written dungeon set')
