"""The nature set for the knight's world: ground tiles, edge transitions, cliff (raised ground) tiles, grass tufts, trees, rocks.

Run:  python3 make_nature.py      (writes everything into nature/; needs only Pillow)

Everything is drawn directly as pixel art: hand-picked hue-shifted palettes (shadows lean to teal/purple, lights to yellow),
three or four flat tones per material, deliberate clusters (blade strokes, pebbles, leaf clumps, cobbles) placed by seeded
randomness under pixel-art rules, light from the upper left, a 1 px dark outline only around sprite silhouettes.
View: top down with a slight 3/4 tilt (things show a south face).
"""
import math, os, random, json
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'nature')
TS = 32                                                                    # tile size

# ================================================================ palette
INK = (16, 12, 22)                                                         # the characters' outline colour
# grass, darkest first: deep teal shadow, dark blade, base, lit blade, tip, sun-bleached tip
GR = [(26, 56, 52), (38, 88, 60), (56, 120, 60), (86, 150, 60), (138, 184, 72), (190, 212, 104)]
# dirt: deep shadow, dark, base, light, highlight
DI = [(62, 40, 48), (98, 64, 56), (136, 94, 66), (166, 124, 82), (196, 160, 108)]
# stone (rocks and pebbles): gap, dark, base, light, highlight
ST = [(44, 34, 48), (86, 74, 82), (124, 112, 112), (164, 154, 142), (204, 196, 176)]
# decay ground: sludge black, dark ash, ash, light ash, pale ash
DK = [(24, 17, 31), (50, 42, 60), (74, 66, 82), (100, 92, 104), (140, 132, 138)]
SHEEN = [(92, 60, 132), (138, 100, 186), (190, 160, 226)]
ROOT = [(52, 40, 46), (88, 72, 70), (126, 110, 98), (162, 150, 132)]
# leaves: outline-dark, shadow, base, light, highlight
LF = [(18, 38, 44), (32, 76, 64), (52, 114, 60), (92, 156, 56), (156, 200, 76)]
# bark: dark, base, light, highlight
BK = [(52, 32, 44), (86, 52, 54), (124, 80, 66), (164, 120, 90)]
# dead wood: dark, base, light, highlight
DW = [(56, 48, 58), (96, 88, 94), (138, 130, 126), (180, 172, 158)]
# dead grass: dark, base, light, tip
DG = [(64, 50, 44), (100, 84, 62), (136, 118, 82), (170, 154, 108), (198, 186, 142)]
SHADOW = (20, 18, 34, 92)                                                  # cast shadows, drawn over the ground
SHADOW2 = (20, 18, 34, 60)


# ================================================================ helpers
def h32(*a):
    """a repeatable hash to [0, 1)"""
    n = 0x9E3779B1
    for v in a: n = ((n ^ (int(v) & 0xffffffff)) * 0x85EBCA77) & 0xffffffff; n ^= n >> 13
    n = (n * 0xC2B2AE3D) & 0xffffffff; n ^= n >> 16
    return n / 4294967296.0


class Cv:
    """a pixel canvas: None = transparent, else an RGB or RGBA tuple"""
    def __init__(self, w, h, fill=None):
        self.w, self.h = w, h
        self.p = [[fill] * w for _ in range(h)]

    def get(self, x, y):
        return self.p[y][x] if 0 <= x < self.w and 0 <= y < self.h else None

    def set(self, x, y, c):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h: self.p[y][x] = c

    def image(self):
        im = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0)); px = im.load()
        for y in range(self.h):
            for x in range(self.w):
                c = self.p[y][x]
                if c is not None: px[x, y] = c if len(c) == 4 else c + (255,)
        return im

    def copy(self):
        c = Cv(self.w, self.h); c.p = [r[:] for r in self.p]; return c


# ================================================================ ground textures: seamless, and every variant fits every other
# A texture is a scatter of small deliberate stamps (blade strokes, pebbles, cracks) on a flat base, wrapped around the tile.
# Stamps that touch the outer band (BAND px from any edge) are the same in every variant of a material; each variant adds
# its own stamps only inside. So any two variants meet exactly, and each repeats onto itself.
BAND = 4


def tdist2(a, b):
    dx = abs(a[0] - b[0]) % TS; dy = abs(a[1] - b[1]) % TS
    dx = min(dx, TS - dx); dy = min(dy, TS - dy)
    return dx * dx + dy * dy


def in_band(px, band=BAND):
    """does a stamp touch the outer band? With a narrower band (sparse textures) a stamp that would cross the tile's edge
    counts as touching it too, so such stamps stay wholly inside the tile."""
    def near(x, y): return x % TS < band or x % TS >= TS - band or y % TS < band or y % TS >= TS - band
    def outside(x, y): return band < BAND and not (0 <= x < TS and 0 <= y < TS)
    return any(near(x, y) or outside(x, y) for x, y in px)


def scatter(mat, var, mind, make, tries=5000, count=(9999, 9999), band=BAND):
    """make(rng, x, y) -> a stamp: a list of (x, y, colour), drawn in order; or (stamp, radius) to space it by its size.
    Returns the stamps for (material, variant): the shared band ones, then this variant's own inside ones."""
    out = []
    for phase in (0, 1):                                                   # 0: the shared band, 1: this variant's inside
        rng = random.Random(9000 + mat * 101 + (0 if phase == 0 else 7 + var * 13))
        got = 0
        for _ in range(tries):
            if got >= count[phase]: break
            x, y = rng.randrange(TS), rng.randrange(TS)
            st = make(rng, x, y); r = mind / 2
            if isinstance(st, tuple): st, r = st
            if in_band([(a, b) for a, b, _ in st], band) != (phase == 0): continue
            if any(tdist2((x, y), (q[0], q[1])) < (r + q[3]) ** 2 for q in out): continue
            out.append((x, y, st, r)); got += 1
    out.sort(key=lambda s: s[1])
    return out


def paint_stamps(grid, stamps):
    for _, _, st, _ in stamps:
        for x, y, c in st: grid[y % TS][x % TS] = c


# ---- grass: a calm lawn. A flat mid-green base, broad patches a shade lighter or darker, and scattered little blade
# clusters (2-4 short strokes leaning left, up or right, each a lit tip over a darker root).
GR_LIGHT = (66, 132, 60)                                                   # the lighter patches
GR_DARK = (48, 108, 60)                                                    # the darker patches


def grass_patch(rng, x, y, col):
    """a soft-edged patch of lawn a shade off the base: a lumpy blob, no single stray pixels"""
    rx, ry = rng.uniform(3.5, 6.5), rng.uniform(2.2, 3.8)
    lobes = [(rng.uniform(-rx * 0.6, rx * 0.6), rng.uniform(-ry * 0.5, ry * 0.5), rng.uniform(0.55, 0.9)) for _ in range(3)]
    out = []
    for j in range(-int(ry) - 3, int(ry) + 4):
        for i in range(-int(rx) - 3, int(rx) + 4):
            inside = (i / rx) ** 2 + (j / ry) ** 2 <= 1 or \
                any(((i - a) / (rx * s)) ** 2 + ((j - b) / (ry * s)) ** 2 <= 1 for a, b, s in lobes)
            if inside: out.append((x + i, y + j, col))
    return out, max(rx, ry) + 1


def blade_cluster(rng, x, y, lit=False):
    """2-4 short blades side by side: a dark root, a lit stroke, a bright tip leaning left, up or right"""
    n = rng.choice((2, 2, 3, 3, 4))
    out = []; bx = 0
    for k in range(n):
        h = rng.choice((3, 4, 4)) if 0 < k < n - 1 else rng.choice((3, 3, 4))
        lean = -1 if k == 0 and rng.random() < 0.7 else 1 if k == n - 1 and rng.random() < 0.7 else rng.choice((0, 0, -1, 1))
        out.append((x + bx, y, GR[1]))                                     # the root in shade
        for t in range(1, h):
            X = x + bx + (lean if t == h - 1 else 0)
            out.append((X, y - t, (GR[4] if (lit or rng.random() < 0.5) else GR[3]) if t == h - 1 else GR[3]))
        bx += 2 if k < n - 1 else 0
    return out, 4.0


def tex_grass(var, raised=False):
    """raised: the plateau top, a touch lighter so it reads as higher ground"""
    base, light, dark = (GR_LIGHT, (78, 142, 60), GR[2]) if raised else (GR[2], GR_LIGHT, GR_DARK)
    g = [[base] * TS for _ in range(TS)]
    paint_stamps(g, scatter(10, var, 0, lambda r, x, y: grass_patch(r, x, y, light), count=(1, 2)))
    paint_stamps(g, scatter(11, var, 0, lambda r, x, y: grass_patch(r, x, y, dark), count=(0, 1)))
    paint_stamps(g, scatter(0, var, 0, lambda r, x, y: blade_cluster(r, x, y, raised), count=(3, 5)))
    return g


# ---- dirt: a flat base with clods, pebbles and little hollows
def pat(rows, ox, oy, cmap):
    """a stamp from a little picture: one character per pixel, '.' is empty"""
    return [(ox + i, oy + j, cmap[ch]) for j, r in enumerate(rows) for i, ch in enumerate(r) if ch != '.']


PEBBLES = [['.ab.', 'abbc', '.ccs', '..s.'], ['ab.', 'bcs', '.s.'], ['.abb.', 'abbbc', '.bccs', '..ss.'],
           ['ab....', 'bcs.ab', '.s..cs', '.....s'], ['.ab..', 'abcs.', '.s.ab', '...cs']]


def lump(rng, x, y, rx, ry, raised):
    """a clod or a dent: raised (a lit body over a shadowed lower edge) or sunk (a shadowed upper edge over a lit lower rim)"""
    cells = set()
    for j in range(-ry - 1, ry + 2):
        for i in range(-rx - 1, rx + 2):
            if (i / (rx + 0.4)) ** 2 + (j / (ry + 0.4)) ** 2 <= 1: cells.add((i, j))
    for c in list(cells):                                                  # nick a corner or two so it is not a perfect pill
        if (c[0] - 1, c[1]) not in cells or (c[0] + 1, c[1]) not in cells:
            if rng.random() < 0.25 and len(cells) > 5: cells.discard(c)
    out = []
    for (i, j) in sorted(cells, key=lambda c: (c[1], c[0])):
        below, above = (i, j + 1) not in cells, (i, j - 1) not in cells
        if raised: c = DI[1] if below else DI[4] if above and i < 0 and rng.random() < 0.6 else DI[3]
        else: c = DI[1] if above else DI[3] if below else None
        if c: out.append((x + i, y + j, c))
    return out


def dirt_bit(rng, x, y):
    r = rng.random()
    if r < 0.35:
        rx, ry = rng.choice(((2, 1), (3, 1), (2, 1), (1, 1)))
        return lump(rng, x, y, rx, ry, True), rx + 1.5
    if r < 0.5:
        return lump(rng, x, y, rng.choice((2, 3)), 1, False), 4
    if r < 0.85:
        cm = {'a': ST[4] if rng.random() < 0.5 else ST[3], 'b': ST[2], 'c': ST[1], 's': DI[1]}
        return pat(rng.choice(PEBBLES), x, y, cm), 3
    return pat(rng.choice((['nn'], ['n.', '.n'], ['nl'])), x, y, {'n': DI[1], 'l': DI[3]}), 2


def tex_dirt(var):
    g = [[DI[2]] * TS for _ in range(TS)]
    paint_stamps(g, scatter(1, var, 0, dirt_bit, count=(0, 9), band=1))   # sparse: kept off the edges
    return g


# ---- decay: dried ash cracked into slabs (dark cracks, the lower rim lit), flecks of pale ash, dark stains
def voronoi_cracks(seed, var, n=5):
    """a dried-mud crack network that wraps around the tile; only some borders between cells have cracked. Which ones is
    shared near the tile's edges and this variant's own inside."""
    rng = random.Random(seed)
    pts = []
    for _ in range(4000):
        p = (rng.uniform(0, TS), rng.uniform(0, TS))
        if all(tdist2(p, q) > 11.0 ** 2 for q in pts): pts.append(p)
        if len(pts) == n: break
    n = len(pts)
    on = [{}, {}]; rv = random.Random(seed + 1 + var)
    for i in range(n):
        for j in range(i + 1, n): on[0][(i, j)] = rng.random() < 0.6; on[1][(i, j)] = rv.random() < 0.6
    crack = [[False] * TS for _ in range(TS)]
    for y in range(TS):
        for x in range(TS):
            ds = sorted((tdist2((x + 0.5, y + 0.5), p), i) for i, p in enumerate(pts))
            e = math.sqrt(ds[1][0]) - math.sqrt(ds[0][0])
            a, b = sorted((ds[0][1], ds[1][1]))
            crack[y][x] = e < 1.0 and on[0 if in_band([(x, y)]) else 1][(a, b)]
    return crack


def decay_bit(rng, x, y):
    r = rng.random()
    if r < 0.6: return pat(rng.choice((['ab', '.b'], ['a.', 'bb'], ['ba'], ['.a', 'bb'])), x, y, {'a': DK[4], 'b': DK[3]})
    return pat(rng.choice((['.dd', 'dd.'], ['dd', 'dd'], ['ddd'])), x, y, {'d': DK[1]})


def tex_decay(var):
    g = [[DK[2]] * TS for _ in range(TS)]
    cr = voronoi_cracks(4242, var)
    for y in range(TS):
        for x in range(TS):
            if cr[y][x]: g[y][x] = DK[0]
    for y in range(TS):                                                    # the lower rim of each crack catches the light,
        for x in range(TS):                                                # the upper rim falls into shadow
            if g[y][x] == DK[0]: continue
            if g[(y - 1) % TS][x] == DK[0]: g[y][x] = DK[3]
            elif g[(y + 1) % TS][x] == DK[0]: g[y][x] = DK[1]
    paint_stamps(g, [s for s in scatter(2, var, 6.0, decay_bit) if all(g[b % TS][a % TS] == DK[2] for a, b, _ in s[2])])
    rng = random.Random(300 + var)
    if var in (1, 3):                                                      # a pool of the monolith's black sludge, oily sheen
        cx, cy = (15.5, 15.0) if var == 1 else (19.0, 12.0)
        rx, ry = (7.5, 4.6) if var == 1 else (5.0, 3.2)
        for y in range(5, TS - 5):
            for x in range(5, TS - 5):
                u, v = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
                d = u * u + v * v + 0.18 * math.sin(x * 1.7 + y) * (u * u + v * v > 0.5)
                if d < 1.0:
                    c = DK[0]
                    if -0.75 < u < -0.1 and -0.8 < v < -0.35 and d < 0.8: c = SHEEN[0]          # sheen across the top-left
                    if -0.55 < u < -0.3 and -0.65 < v < -0.4: c = SHEEN[1]
                    if 0.25 < u < 0.5 and 0.0 < v < 0.3: c = SHEEN[0]                           # a bubble
                    g[y][x] = c
                elif d < 1.45 and g[y][x] in (DK[2], DK[3]):
                    g[y][x] = DK[1] if v < 0.3 else DK[3]                  # the stained rim: dark above, a lit lip below
    if var in (2, 3):                                                      # dead roots crawling over the ash
        for r_ in range(2 if var == 2 else 1):
            x, y = rng.uniform(6, 10), rng.uniform(8, 22); a = rng.uniform(-0.4, 0.4)
            for st in range(15 if var == 2 else 9):
                X, Y = int(x), int(y)
                if 4 <= X < TS - 4 and 4 <= Y < TS - 4:
                    g[Y][X] = ROOT[2]; g[Y + 1][X] = ROOT[0]
                    if st % 4 == 1: g[Y - 1][X] = ROOT[3]
                x += math.cos(a); y += math.sin(a); a += rng.uniform(-0.5, 0.5)
                if st == 6:                                                 # a rootlet off to the side
                    bx_, by_ = x, y
                    for k in range(4):
                        bx_ += 0.7; by_ += 0.8
                        if 4 <= bx_ < TS - 4 and 4 <= by_ < TS - 4: g[int(by_)][int(bx_)] = ROOT[1]
    if var == 2:                                                           # a bleached bone splinter
        for dx in range(4): g[9][20 + dx] = (226, 218, 196) if dx else (240, 234, 216); g[10][20 + dx] = (132, 118, 108)
    return g


TEX = (tex_grass, tex_dirt, tex_decay)


# ================================================================ corner (Wang) transitions between two ground materials
# Index i = TL*1 + TR*2 + BL*4 + BR*8; a set bit means that corner is the second ("higher index") material.
# Each tile is split into quadrants by a vertical line near x = 16 and a horizontal line near y = 16; each quadrant takes its
# corner's material. The lines wobble a little inside the tile (per variant) but are exactly straight within 5 px of the
# tile's edges, the corners of the shape are rounded near the tile's centre only, and the fringe along an edge repeats every
# 32 px. So everything near a shared edge depends only on that edge's two corners: any tiles that share corners meet exactly.
EXT = 6                                                                    # how far past the tile the shape is worked out


def wobble(key, t):
    if t < 5 or t > 26: return 0
    s = (t - 5) / 21.0
    rng = random.Random(key)
    a1 = rng.choice((-1.6, -1.1, 1.1, 1.6)); a2 = rng.uniform(-0.8, 0.8)
    return int(round(a1 * math.sin(math.pi * s) + a2 * math.sin(2 * math.pi * s)))


DISC = [(i, j) for j in range(-4, 5) for i in range(-4, 5) if i * i + j * j <= 16.5]


def quad_mask(bits, key):
    """True where the FIRST material (bit clear) is, over the tile and EXT px around it"""
    TL, TR, BL, BR = [(bits >> k) & 1 for k in range(4)]
    def raw(x, y):
        L = x < 16 + wobble(key * 3 + 1, y); T = y < 16 + wobble(key * 3 + 2, x)
        return ((TL if L else TR) if T else (BL if L else BR)) == 0
    m = {}
    for y in range(-EXT - 1, TS + EXT + 1):
        for x in range(-EXT - 1, TS + EXT + 1):
            v = raw(x, y)
            if math.hypot(x + 0.5 - 16, y + 0.5 - 16) < 10:             # round the shape's corners, near the centre only
                n = sum(raw(x + i, y + j) for i, j in DISC)
                v = n * 2 > len(DISC)
            m[(x, y)] = v
    return m


def fringe_pattern(seed):
    """tooth lengths along an edge, one per pixel, repeating every 32 px: little blade tips"""
    rng = random.Random(seed); out = []
    while len(out) < TS:
        out += rng.choice(([1, 2, 1], [1, 2], [2, 1], [1], [0], [1, 1, 0], [0, 1, 2, 1], [1, 2, 2, 1]))
    return out[:TS]


def add_fringe(m, pat_h, pat_v):
    """grow the first material into the second by tooth lengths, along horizontal edges by x and vertical edges by y"""
    g = dict(m)
    for (x, y), v in m.items():
        if v: continue
        best = 0
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            if m.get((x + dx, y + dy)) is True:
                t = pat_h[x % TS] if dy else pat_v[y % TS]
                best = max(best, t)
        if best >= 1: g[(x, y)] = True
    for (x, y), v in m.items():                                           # second pixel of the longer teeth
        if v or g[(x, y)]: continue
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            if m.get((x + 2 * dx, y + 2 * dy)) is True and g.get((x + dx, y + dy)) and not m.get((x + dx, y + dy)):
                t = pat_h[x % TS] if dy else pat_v[y % TS]
                if t >= 2: g[(x, y)] = True
    return g


GD_FRINGE = (fringe_pattern(11), fringe_pattern(12))
DD_FRINGE = (fringe_pattern(21), fringe_pattern(22))


def grass_dirt_tile(bits, var):
    key = 1000 + bits * 7 + var * 131
    m = quad_mask(bits, key)
    g = add_fringe(m, *GD_FRINGE)
    G_, D_ = tex_grass(var), tex_dirt(var)
    G = lambda x, y: g.get((x, y), False)
    out = [[None] * TS for _ in range(TS)]
    for y in range(TS):
        for x in range(TS):
            if G(x, y):
                c = G_[y][x]
                if not G(x, y + 1) or not G(x + 1, y): c = GR[1]                # the lip in shadow: south and east edges
                elif not G(x, y - 1): c = GR[4] if not m[(x, y)] else GR[3]     # lit blade tips along north edges
                elif not G(x - 1, y): c = GR[3]
            else:
                c = D_[y][x]
                if G(x, y - 1): c = DI[0]                                          # the shadow under the grass lip
                elif G(x - 1, y) or (G(x, y - 2) and G(x - 1, y - 1)): c = DI[1]
            out[y][x] = c
    return out


def dirt_decay_tile(bits, var):
    """decay (bit set) creeping over the dirt: a black crust and jagged ash teeth, the dirt stained along it"""
    key = 5000 + bits * 7 + var * 131
    m = quad_mask(bits, key)                                               # True = dirt
    nd = {k: not v for k, v in m.items()}                                  # True = decay
    g = add_fringe(nd, *DD_FRINGE)
    D_, K_ = tex_dirt(var), tex_decay(var)
    K = lambda x, y: g.get((x, y), False)
    out = [[None] * TS for _ in range(TS)]
    for y in range(TS):
        for x in range(TS):
            if K(x, y):
                c = K_[y][x]
                edge = [not K(x + dx, y + dy) for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1))]
                if any(edge): c = DK[0]                                    # the crust
                elif not K(x, y - 2) or not K(x - 2, y): c = DK[1]
            else:
                c = D_[y][x]
                near = sum(K(x + dx, y + dy) for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)))
                if near: c = DI[1] if h32(7, x % TS, y % TS) < 0.75 else DI[0]   # stained earth along the crust
                elif K(x + 1, y + 1) or K(x - 1, y - 1): c = DI[1] if h32(8, x % TS, y % TS) < 0.4 else c
            out[y][x] = c
    return out


# ================================================================ sprites: shared helpers
LIGHT = (lambda v: tuple(c / math.sqrt(sum(q * q for q in v)) for c in v))((-0.55, -0.68, 0.55))   # screen x, y (down), toward us


def sphere_lam(x, y, cx, cy, r):
    dx, dy = (x + 0.5 - cx) / r, (y + 0.5 - cy) / r
    nz = math.sqrt(max(0.0, 1 - dx * dx - dy * dy))
    return dx * LIGHT[0] + dy * LIGHT[1] + nz * LIGHT[2]


def outline(cv, col=INK, skip=None):
    """a 1 px outline around everything opaque (4-neighbours)"""
    add = []
    for y in range(cv.h):
        for x in range(cv.w):
            if cv.p[y][x] is not None: continue
            for X, Y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                c = cv.get(X, Y)
                if c is not None and c != col and (skip is None or c not in skip): add.append((x, y)); break
    for x, y in add: cv.p[y][x] = col


def despeckle(cv, keep=(INK,), passes=2):
    """a lone pixel (no 4-neighbour of its colour) takes the colour most of its opaque neighbours share"""
    for _ in range(passes):
        ch = []
        for y in range(cv.h):
            for x in range(cv.w):
                c = cv.p[y][x]
                if c is None or c in keep: continue
                nb = [cv.get(x + dx, y + dy) for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1))]
                if c in nb: continue
                nb = [n for n in nb if n is not None and n not in keep]
                if len(nb) >= 3:
                    best = max(set(nb), key=nb.count)
                    if nb.count(best) >= 2: ch.append((x, y, best))
        for x, y, c in ch: cv.p[y][x] = c


def ellipse_shadow(w, h, cx, cy, rx, ry):
    """a soft cast shadow in two flat steps"""
    cv = Cv(w, h)
    for y in range(h):
        for x in range(w):
            d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2
            if d <= 1: cv.p[y][x] = SHADOW if d < 0.55 else SHADOW2
    return cv


def over(base, top):
    """top over base (both Cv); RGBA pixels of top blend"""
    for y in range(base.h):
        for x in range(base.w):
            c = top.p[y][x]
            if c is None: continue
            if len(c) == 4 and c[3] < 255:
                b = base.p[y][x]
                if b is None or len(b) == 4: base.p[y][x] = c if b is None else b
                else:
                    a = c[3] / 255.0
                    base.p[y][x] = tuple(int(round(b[k] * (1 - a) + c[k] * a)) for k in range(3))
            else: base.p[y][x] = c


# ================================================================ trees
TW_, TH_, TAX, TAY = 96, 104, 48, 96                                       # frame and anchor (the trunk's foot)

# one skeleton for all three states. Limbs are bent polylines with a radius at each end: (points, r0, r1)
LIMBS = [
    ([(48, 96), (48, 84), (47, 74)], 5.2, 3.8),                            # the trunk
    ([(47, 76), (41, 67), (34, 59), (28, 51)], 3.0, 1.3),                  # left limb
    ([(49, 76), (56, 66), (64, 57), (71, 48)], 3.0, 1.3),                  # right limb
    ([(48, 75), (51, 63), (49, 51), (51, 41)], 2.8, 1.2),                  # middle limb
    ([(34, 59), (36, 50), (34, 43)], 1.6, 0.9),
    ([(64, 57), (61, 48), (63, 41)], 1.6, 0.9),
    ([(49, 51), (43, 42), (41, 34)], 1.6, 0.9),
    ([(51, 41), (56, 33), (59, 27)], 1.4, 0.9),
]
TWIGS = [(28, 51, 22, 45), (28, 51, 26, 44), (34, 43, 31, 37), (34, 43, 36, 37), (71, 48, 77, 43), (71, 48, 72, 41),
         (63, 41, 66, 35), (41, 34, 38, 28), (41, 34, 43, 27), (59, 27, 57, 22), (59, 27, 63, 23)]
# roots: (x where it leaves the trunk, x of its tip, y of its tip); they splay out along the ground like fingers
ROOTS = [(44, 35, 97), (46, 42, 99), (51, 55, 99), (52, 61, 97)]
CLUMPS = [(48, 37, 12.5), (34, 44, 11), (62, 42, 11.5), (26, 57, 10), (70, 56, 10),
          (41, 53, 12), (57, 52, 12), (33, 66, 10), (48, 66, 11.5), (63, 66, 10)]


def draw_limb(cv, x0, y0, x1, y1, r0, r1, pal):
    """a tapering limb, lit on its upper-left side"""
    L = max(1.0, math.hypot(x1 - x0, y1 - y0)); ux, uy = (x1 - x0) / L, (y1 - y0) / L
    nx, ny = -uy, ux                                                       # the side normal
    if nx * LIGHT[0] + ny * LIGHT[1] < 0: nx, ny = -nx, -ny                # point it at the light
    xs = range(int(min(x0, x1) - r0 - 2), int(max(x0, x1) + r0 + 3))
    ys = range(int(min(y0, y1) - r0 - 2), int(max(y0, y1) + r0 + 3))
    for y in ys:
        for x in xs:
            px, py = x + 0.5 - x0, y + 0.5 - y0
            t = max(0.0, min(1.0, (px * ux + py * uy) / L)); r = r0 + (r1 - r0) * t
            s = px * nx + py * ny
            d = math.hypot(px - t * L * ux, py - t * L * uy)
            if d <= r:
                k = s / max(r, 0.8)
                c = pal[3] if k > 0.5 and r > 2.2 else pal[2] if k > -0.05 else pal[1] if k > -0.6 or r < 1.6 else pal[0]
                cv.set(x, y, c)


def draw_limbs(cv, pal, limbs):
    for pts, r0, r1 in limbs:
        segs = list(zip(pts, pts[1:])); L = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in segs); acc = 0
        for a, b in segs:
            l = math.hypot(b[0] - a[0], b[1] - a[1])
            ra, rb = r0 + (r1 - r0) * acc / L, r0 + (r1 - r0) * (acc + l) / L
            draw_limb(cv, a[0], a[1], b[0], b[1], ra, rb, pal); acc += l


def draw_trunk(cv, pal, limbs=LIMBS[:1]):
    draw_limbs(cv, pal, limbs)
    for (xs, xt, yt) in ROOTS:                                             # roots, from the trunk's foot out to their tips
        draw_limb(cv, xs + 0.5, TAY - 5, xt + 0.5, yt - 0.5, 2.3, 0.7, pal)
    for y in range(TAY - 20, TAY - 2):                                     # bark: a few dark furrows
        for x in (TAX - 2, TAX + 1, TAX + 3):
            c = cv.get(x, y)
            if c is not None and c != pal[3] and h32(5, x, y // 4) < 0.5: cv.set(x, y, pal[0] if x > TAX else pal[1])


def clump_r(i, ang, r):
    k = max(5, int(round(2 * math.pi * r / 5.5)))
    ph = h32(31, i) * math.pi
    return r - 1.0 + 2.0 * abs(math.cos(k * ang / 2 + ph)) ** 0.7


def tri(u):
    u = u % 1.0
    return 1 - abs(2 * u - 1)


def canopy(cv, clumps, pal, glob=(48, 50, 30), leafseed=1, keep=None):
    """the crown: one silhouette of leaf clumps. Each clump is lit on its upper left and dark underneath; where it sits in
    front of another clump the one behind falls into shade, so clumps part by tone alone. The borders between tones are
    zigzags of leaf tips, and a few lit leaves sparkle on top."""
    own = {}
    for i, (cx, cy, r) in enumerate(clumps):                               # back (top) clumps first, the front ones over them
        if keep is not None and i not in keep: continue
        for y in range(int(cy - r - 3), int(cy + r + 3)):
            for x in range(int(cx - r - 3), int(cx + r + 3)):
                dx, dy = x + 0.5 - cx, y + 0.5 - cy
                if math.hypot(dx, dy) <= clump_r(i, math.atan2(dy, dx), r): own[(x, y)] = i
    tone = {}
    for (x, y), i in own.items():
        cx, cy, r = clumps[i]
        lam = 0.72 * sphere_lam(x, y, cx, cy, r) + 0.28 * sphere_lam(x, y, glob[0], glob[1], glob[2])
        lam += 0.10 * (tri((x + 7 * i) / 5.0) - 0.5)                       # leaf tips hanging into the darker tone below
        t = 3 if lam > 0.84 else 2 if lam > 0.50 else 1 if lam > 0.10 else 0
        tone[(x, y)] = t
    for (x, y), i in own.items():                                          # a clump in front shades the one behind it
        j = own.get((x, y + 1)); j2 = own.get((x + 1, y + 2))
        if j is not None and j > i: tone[(x, y)] = 0
        elif j2 is not None and j2 > i: tone[(x, y)] = min(tone[(x, y)], 1)
    rng = random.Random(leafseed)                                          # a few lit leaves, spaced apart, on the lit sides
    LEAVES = [['.x', 'xx'], ['x.', 'xx'], ['xx', '.x'], ['x.x', 'xxx'], ['xx.', '.xx']]
    keys = sorted(own); rng.shuffle(keys); placed = []
    for (x, y) in keys:
        t = tone[(x, y)]
        if t not in (1, 2) or any((x - a) ** 2 + (y - b) ** 2 < 30 for a, b in placed): continue
        sh = rng.choice(LEAVES)
        cells = [(x + i, y + j) for j, rr in enumerate(sh) for i, ch in enumerate(rr) if ch == 'x']
        if not all(tone.get((a + da, b + db)) == t for a, b in cells for da in (-1, 0, 1) for db in (-1, 0, 1)): continue
        for a, b in cells:
            if (a, b + 1) not in cells: tone[(a, b + 1)] = t - 1                 # its shadowed underside
        for c in cells: tone[c] = t + 1
        placed.append((x, y))
    for (x, y), t in tone.items(): cv.set(x, y, pal[t + 1])
    return own


def crown_shade(cv, wood, clumps, depth=4):
    """the crown's shade on the wood just under it"""
    low = {}
    for i, (cx, cy, r) in enumerate(clumps):
        for x in range(int(cx - r - 2), int(cx + r + 3)):
            for y in range(int(cy + r + 2), int(cy - r - 3), -1):
                dx, dy = x + 0.5 - cx, y + 0.5 - cy
                if math.hypot(dx, dy) <= clump_r(i, math.atan2(dy, dx), r): low[x] = max(low.get(x, -1), y); break
    for x, yb in low.items():
        for y in range(yb + 1, yb + 1 + depth):
            c = cv.get(x, y)
            if c in wood: cv.set(x, y, wood[0] if y < yb + depth - 1 or c in (wood[0], wood[1]) else wood[1])


def draw_twig(cv, x0, y0, x1, y1, col):
    n = int(max(abs(x1 - x0), abs(y1 - y0)))
    for k in range(n + 1):
        t = k / max(1, n); cv.set(round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t), col)


DYING_PAL = [None, (82, 42, 44), (134, 74, 50), (180, 120, 60), (218, 172, 88)]
DYING_KEEP = (0, 2, 3, 5, 6, 7, 8, 9)                                     # two edge clumps gone: bare limbs stick out there
HOLES = [(41, 64, 3.5), (57, 62, 3.0), (49, 47, 3.0)]                     # and a few gaps where the limbs show through


def tree(state):
    cv = Cv(TW_, TH_)
    wood = BK if state == 'alive' else DW if state == 'dead' else [BK[0], (100, 66, 62), (138, 100, 82), (172, 140, 108)]
    twigs = []
    if state == 'alive':
        draw_trunk(cv, wood, LIMBS[:4])
        crown_shade(cv, wood, CLUMPS)
        canopy(cv, CLUMPS, LF)
    elif state == 'dying':                                                 # the same crown thinned, turned: the limbs show through
        draw_trunk(cv, wood, LIMBS)
        small = [(cx, cy + 1, r - 1.0) for cx, cy, r in CLUMPS]
        leaves = Cv(TW_, TH_)
        canopy(leaves, small, DYING_PAL, leafseed=3, keep=DYING_KEEP)
        for (hx, hy, hr) in HOLES:                                         # leafy holes, where the leaves have fallen
            for y in range(int(hy - hr - 2), int(hy + hr + 3)):
                for x in range(int(hx - hr - 2), int(hx + hr + 3)):
                    dx, dy = x + 0.5 - hx, y + 0.5 - hy
                    if math.hypot(dx, dy) <= clump_r(int(hx * 7 + hy), math.atan2(dy, dx), hr): leaves.set(x, y, None)
        despeckle(leaves)
        for y in range(TH_):                                               # the rim of each hole is the shaded underside
            for x in range(TW_):
                if leaves.p[y][x] is not None and leaves.get(x, y + 1) is None and leaves.get(x, y - 1) is not None:
                    leaves.p[y][x] = DYING_PAL[1]
        crown_shade(cv, wood, [small[i] for i in DYING_KEEP])
        over(cv, leaves)
        twigs = [TWIGS[k] for k in (0, 1, 2, 3, 4, 5, 9, 10)]
    else:                                                                  # dead: bare grey wood, one limb snapped off
        limbs = list(LIMBS)
        limbs[5] = ([(64, 57), (62, 51)], 1.6, 1.3)                         # the snapped limb: a stub
        draw_trunk(cv, wood, limbs)
        for (x, y) in ((49, 84), (50, 84), (49, 85), (50, 85), (50, 86)):  # a knot hole
            cv.set(x, y, wood[0])
        twigs = [t for k, t in enumerate(TWIGS) if k != 6]
    despeckle(cv)
    outline(cv)
    for (x0, y0, x1, y1) in twigs: draw_twig(cv, x0, y0, x1, y1, INK)
    sh = ellipse_shadow(TW_, TH_, TAX + 4, TAY - 1, 21 if state == 'alive' else 17, 5.5 if state == 'alive' else 4.5)
    over(sh, cv)
    if state == 'dying':                                                   # a few leaves fallen at its foot
        for (x, y) in ((33, 99), (60, 100), (66, 97)):
            sh.set(x, y, DYING_PAL[3]); sh.set(x + 1, y, DYING_PAL[2])
    return sh


# ================================================================ grass tufts: overlays on the grass texture
# Hand-placed pixels. Digits are tones of the grass tile's own ramp (living) or of the dead-grass ramp (dead): 1 dark,
# 2 base, 3 light, 4 tip, 5 bright tip; the bottom row of 1s is the dark-green line where the tuft meets the ground.
# Letters: w/p/q petals (light, base, shade), y the flower's heart, s a dead seed head.
UW, UH, UAX, UAY = 24, 20, 12, 16                                          # frame and anchor (where the tuft meets the ground)
TUFT_ART = {
    ('small', 'living'): """
...5....
.5.4..5.
.4.44.4.
.44343..
..4433..
.343332.
..21111.""",
    ('clump', 'living'): """
....5...5....
.5..4..54..5.
.4.54..4.4.4.
.44.4.44.44..
5.4434.4434.5
4.44344344.34
.444343343332
..4443333332.
.33443333322.
..22322222111
...11111111..""",
    ('leafy', 'living'): """
......5......
.5...545...5.
.45..454..54.
.445.444.543.
..4441414443.
55.4441444.33
4454.414.4433
.44441214443.
...4422233...
....11111....""",
    ('flower', 'living'): """
..w..........
.wyp.........
..qw.....w...
..3.....wyp..
..3.4....q...
.4.344...3.5.
.44.43..43.4.
..4434343.4..
.3443333332..
..22322211...
...11111.....""",
    ('small', 'dead'): """
....4....
.44.4.44.
4..343..4
...333...
..23332..
...111...""",
    ('clump', 'dead'): """
.....4.......
..44.4..44...
.4..434...4..
4..4.3.4...4.
..4.33.34...4
.4.333333.44.
...3333333...
..233333332..
...2222222...
....11111....""",
    ('leafy', 'dead'): """
......4......
.....434.....
..33.333.33..
.3443.3.3443.
34.3333333.43
4..3322233..4
...2222222...
....11111....""",
    ('flower', 'dead'): """
..ss.........
.ss.3....ss..
....3...3.ss.
....3...3....
..4.3..3..4..
.4.33.3.34...
...333333....
..2333332....
...22222.....
....111......""",
}
TUFT_PAL = {
    'living': {'1': GR[1], '2': GR[2], '3': GR[3], '4': GR[4], '5': GR[5], '0': GR[0],
               'w': (248, 244, 236), 'p': (222, 214, 222), 'q': (150, 120, 150), 'y': (232, 190, 74)},
    'dead': {'1': DG[0], '2': DG[1], '3': DG[2], '4': DG[3], '5': DG[4], '0': DG[0], 's': (104, 70, 50)},
}
TUFT_KINDS = ('small', 'clump', 'leafy', 'flower')


def tuft(kind, state, sway=0.0):
    """a tuft, its base row on the anchor; sway shears the upper rows sideways (wind)"""
    rows = TUFT_ART[(kind, state)].strip('\n').split('\n')
    w, h = max(len(r) for r in rows), len(rows)
    ox, oy = UAX - w // 2, UAY - h + 1
    cv = Cv(UW, UH)
    for j, r in enumerate(rows):
        up_ = (h - 1 - j) / (h - 1)                                        # 0 at the ground, 1 at the top
        dx = int(round(sway * max(0.0, up_ - 0.3) * 1.6))
        for i, ch in enumerate(r):
            if ch != '.': cv.set(ox + i + dx, oy + j, TUFT_PAL[state][ch])
    return cv


SWAY = [0.0, 1.0, 0.0, -1.0]


# ================================================================ cliffs: raised ground with a lip and a cobbled face
# Corner (Wang) tiles again: i = TL*1 + TR*2 + BL*4 + BR*8, a set bit means that map corner is RAISED. The raised top's
# outline runs along the tile midlines (rounded at corners) exactly like the ground transitions. Its south face hangs
# FH = 32 px below its south edge, so it ends on the next midline: the part inside the same cell is in the TOP tile, the
# part in the cell below is in the FACE tile, indexed by the index of the cell ABOVE it. Faces repeat every 64 px across,
# so the variant must be the map column's parity (v = column % 2) for both sets. Everything that is low ground is
# transparent: draw the ground layer first, then for each cell FACE[index of the cell above], then TOP[index of the cell].
FH = 32
SW = 3                                                                     # width of the short east / west side faces
WALL_INK = (40, 26, 38)                                                    # the dark line around a raised shape
CL_EXT = 8
# cliff stones: gap, dark, base, light, highlight
CS = [(46, 30, 40), (96, 76, 76), (138, 116, 100), (178, 158, 128), (214, 200, 164)]


def cliff_mask(bits):
    """True where the raised top is, for x in [-CL_EXT, TS + CL_EXT) and y in [-CL_EXT, 48)"""
    TL, TR, BL, BR = [(bits >> k) & 1 for k in range(4)]
    raw = lambda x, y: bool((TL if x < 16 else TR) if y < 16 else (BL if x < 16 else BR))
    m = {}
    for y in range(-CL_EXT, 48):
        for x in range(-CL_EXT, TS + CL_EXT):
            v = raw(x, y)
            if math.hypot(x + 0.5 - 16, y + 0.5 - 16) < 10:
                n = sum(raw(x + i, y + j) for i, j in DISC)
                v = n * 2 > len(DISC)
            m[(x, y)] = v
    return m


DE = (78, 48, 50)                                                          # compacted dark earth (between DI[0] and DI[1])


def cdist(a, b, n=64):
    d = abs(a - b) % n
    return min(d, n - d)


def rstone(f, x0, d0, w, h, pal, dark=False, hl=True):
    """a rounded stone laid in a course: lit along its top and left, shaded along its bottom and right"""
    cx, cy, rx, ry = x0 + w / 2.0, d0 + h / 2.0, w / 2.0, h / 2.0
    for j in range(h):
        for i in range(w):
            u, v = (x0 + i + 0.5 - cx) / rx, (d0 + j + 0.5 - cy) / ry
            if abs(u) ** 2.6 + abs(v) ** 2.6 > 1.0: continue
            lam = -0.5 * u - 0.9 * v
            t = 3 if lam > 0.45 else 2 if lam > -0.35 else 1
            if hl and -0.75 < u < -0.2 and -0.85 < v < -0.45: t = 4
            if dark: t = max(1, t - 1)
            if 0 <= d0 + j < len(f): f[d0 + j][(x0 + i) % 64] = pal[t]


def face_courses():
    """the grass ledge's face: rounded stones of one size laid in three courses, bonded like brickwork, in dark earth"""
    f = [[CS[0]] * 64 for _ in range(FH)]
    widths = [10, 11, 11, 10, 11, 11]
    for ci, (d0, hh, off) in enumerate(((6, 8, 0), (14, 8, 5), (22, 8, 2))):  # (top, height, bond offset)
        x = off
        for k, w in enumerate(widths):
            rstone(f, x, d0, w - 1, hh - 1, CS, dark=(ci == 2), hl=(ci < 2))
            x += w
    for x in range(64): f[FH - 1][x] = CS[0]; f[FH - 2][x] = CS[0] if f[FH - 2][x] in (CS[1],) and x % 2 else f[FH - 2][x]
    return f


def face_strata():
    """the dirt plateau's face: a lighter topsoil band with root ends under the lip, then compacted darker layers, each a
    little ledge (lit top row, shaded bottom row), with stones set in them on a steady rhythm"""
    f = [[DE] * 64 for _ in range(FH)]
    layers = [(3, 9, DI[2], DI[3], DI[1], 0), (9, 17, DI[1], DI[2], DI[0], 1), (17, 25, DE, DI[1], DI[0], 2), (25, 30, DE, DE, DI[0], 3)]
    def step(x, li):                                                       # a 1 px step every 16 px, out of phase per layer
        return 1 if ((x + 5 * li) // 16) % 2 else 0
    for x in range(64):
        for (a, b, body, topc, botc, li) in layers:
            a2, b2 = a + (step(x, li) if li else 0), b + step(x, li + 1)
            for d in range(a2, min(FH, b2)):
                f[d][x] = topc if d == a2 else botc if d == b2 - 1 else body
    for k, x in enumerate((12, 28, 44, 60)):                               # stones in the middle layer, big and small in turn
        w, h = (7, 5) if k % 2 == 0 else (5, 4)
        rstone(f, x - w // 2, 11 + (1 if k % 2 else 0), w, h, CS)
    for k, x in enumerate((4, 20, 36, 52)):                                # pebbles in the lower layer
        rstone(f, x, 19 + (k % 2), 5, 4, CS, dark=True, hl=False)
    for k, x in enumerate((7, 23, 39, 55)):                                # root ends out of the topsoil, tapering and curling
        shape = ((0, 2), (0, 2), (0, 2), (1, 1), (1, 1), (2, 1)) if k % 2 == 0 else ((0, 2), (0, 2), (0, 1), (-1, 1), (-1, 1), (-2, 1), (-2, 1))
        for j, (dx, w) in enumerate(shape):
            for i in range(w):
                f[7 + j][(x + dx + i) % 64] = ROOT[3] if i == 0 and w == 2 else ROOT[2] if j < len(shape) - 1 else ROOT[1]
    for x in range(64): f[FH - 1][x] = CS[0]; f[FH - 2][x] = DI[0]
    return f


def face_slabs():
    """the rock cliff's face: big chunky blocks in two rough courses (slanted joints, stepped tops), each with a crisp lit
    top face, a lit left edge and a shaded right facet, dark cracks between and across them, grass on two ledges, and moss
    creeping up from the foot"""
    f = [[ST[0]] * 64 for _ in range(FH)]
    # per course: top depth, height, offset, and blocks as (width, top step, joint slant, bottom inset, mark). One small
    # block, one long one, one set back at its foot; marks are a diagonal split with a branch or a chipped corner.
    SPLIT_A = ((5, 0), (5, 1), (6, 2), (6, 3), (7, 4), (8, 5), (8, 6), (9, 7), (8, 4))    # opens from the top face, a 1 px spur
    SPLIT_B = ((-2, 4), (-3, 5), (-4, 5), (-5, 6), (-6, 7), (-7, 7), (-8, 8), (-5, 5))     # runs in from the right edge
    courses = ((3, 14, 3, ((19, 0, 1, 0, SPLIT_A), (9, 1, -1, 0, None), (23, 0, 1, 0, 'chip_tr'), (13, 2, 0, 0, None))),
               (17, 13, 12, ((12, 1, -1, 0, 'chip_bl'), (25, 0, 1, 0, SPLIT_B), (13, 2, 0, 2, None), (14, 0, -1, 0, SPLIT_A))))
    for ci, (d0, hh, off, blocks) in enumerate(courses):
        x = off
        for k, (w, dt, sl, inset, mark) in enumerate(blocks):
            nsl = blocks[(k + 1) % len(blocks)][2]
            bot = hh - 1 - inset
            px = {}
            for j in range(dt, bot):
                xl = x + int(round(sl * j / hh)); xr = x + w - 1 + int(round(nsl * j / hh))
                for xx in range(xl, xr):
                    i = xx - xl; ww = xr - xl
                    if mark == 'chip_tr' and j - dt + (ww - 1 - i) < 4: continue           # a corner broken off
                    if mark == 'chip_bl' and (bot - 1 - j) + i < 4: continue
                    if j == dt: c = ST[4] if i < ww - 1 else ST[3]         # the crisp top face
                    elif j == dt + 1: c = ST[3]
                    elif i == 0: c = ST[3]                                 # lit left edge
                    elif j >= bot - 2 or i == ww - 1: c = ST[1]            # underside and right edge in shade
                    elif (i - ww * 0.55) > (j - dt) * 0.45: c = ST[1]      # the shaded right facet
                    else: c = ST[2]
                    px[(xx, j)] = c
            if mark == 'chip_tr':                                          # the fresh break catches the light along its edge
                for (xx, j), c in list(px.items()):
                    if (xx + 1, j) not in px and (xx, j - 1) not in px and j > dt: px[(xx, j)] = ST[3]
            if isinstance(mark, tuple):                                    # a split: dark, a lit lip on its right
                ox = x if mark is SPLIT_A else x + w - 1
                for (a, b) in mark:
                    q = (ox + a, dt + b)
                    if q in px:
                        px[q] = ST[0]
                        r_ = (q[0] + 1, q[1])
                        if px.get(r_) == ST[2]: px[r_] = ST[3]
            for (xx, j), c in px.items(): f[d0 + j][xx % 64] = c
            x += w
    for gx in (8, 46):                                                     # grass growing on two ledges of the lower course
        for i, hgt in enumerate((1, 2, 3, 2, 3, 1)):
            for j in range(hgt):
                f[17 - j][(gx + i) % 64] = GR[4] if j == hgt - 1 else GR[3] if j else GR[2]
    clumps = [(2, 5), (9, 3), (15, 6), (24, 4), (31, 5), (38, 3), (46, 6), (54, 4), (60, 3)]   # moss: (centre, height)
    for gx in range(64):
        c_, hh = min(clumps, key=lambda t: cdist(gx, t[0]))
        mh = int(round(max(0, max(h_ - cdist(gx, c) * 0.9 for c, h_ in clumps))))
        for j in range(mh):
            d = FH - 2 - j
            top_ = j == mh - 1
            f[d][gx] = GR[3] if top_ and cdist(gx, c_) <= 1 else GR[2] if top_ or j == mh - 2 else GR[1]
    for x in range(64): f[FH - 1][x] = GR[0] if f[FH - 2][x] in (GR[1], GR[2], GR[3]) else ST[0]
    return f


def lip_grass(thick=True):
    """the grass overhang along a ledge's lip, one column list per x of the 64 px repeat: a solid band with a lit top row,
    tufts hanging in a steady rhythm (lit left half), a few long blades over the face, then the dark line of its shadow"""
    tufts = [(3, 4), (11, 2), (18, 5), (26, 3), (34, 4), (42, 2), (50, 5), (58, 3)] if thick else \
            [(5, 1), (13, 3), (21, 1), (30, 2), (38, 4), (46, 1), (55, 3)]
    blades = {7: 10, 22: 9, 38: 10, 54: 9} if thick else {17: 7, 43: 8}
    base = 3 if thick else 2
    out = []
    for gx in range(64):
        c_, dep = min(tufts, key=lambda t: cdist(gx, t[0]))
        tooth = max(0, dep - cdist(gx, c_))
        left = (gx - c_) % 64 > 32
        col = []
        for d in range(base + tooth):
            if d == 0: c = GR[2]
            elif d < base: c = GR[1]
            else: c = GR[2] if left and d < base + tooth - 1 else GR[1]   # the tuft: lit on its left, shaded on its right
            if d == base + tooth - 1 and tooth >= 2: c = GR[0]             # its tip in shade
            col.append(c)
        if gx in blades:                                                   # a long blade hanging over the face
            for d in range(len(col), blades[gx]): col.append(GR[3] if d < blades[gx] - 1 else GR[4])
            col.append(WALL_INK)
        else:
            col.append(WALL_INK)
        out.append(col)
    return out


def lip_dirt():
    """a crisp earth lip: its lit front edge, a darker underside, two little clods hanging, a sharp shadow line"""
    out = []
    for gx in range(64):
        col = [DI[3], DI[2]]
        if gx % 32 in (13, 14, 15): col.append(DI[1])
        if gx % 32 == 14: col.append(DI[1])
        col.append(WALL_INK)
        out.append(col)
    return out


# each cliff kind: its top texture, face, lip, side-wall colours (gap, dark, base, light)
CLIFF_KINDS = {
    'grass': {'top': 'grass', 'face': face_courses(), 'lip': lip_grass(True), 'wall': CS},
    'dirt': {'top': 'dirt', 'face': face_strata(), 'lip': lip_dirt(), 'wall': CS},
    'rock': {'top': 'grass', 'face': face_slabs(), 'lip': lip_grass(False), 'wall': ST},
}
TOP_TEETH = fringe_pattern(35) + fringe_pattern(36)


def cliff_strip(bits, kind, var, full=False):
    """the 32 x 64 strip of a cell (rows 0-31) and the cell below it (rows 32-63): returns (top tile, face tile) grids"""
    m = cliff_mask(bits)
    top = lambda x, y: m.get((x, y), False) if y < 48 else False
    K_ = CLIFF_KINDS[kind]; grassy = K_['top'] == 'grass'
    tex = tex_grass(var, raised=True) if grassy else tex_dirt(var)
    P = GR if grassy else [DI[0], DI[1], DI[2], DI[3], DI[4], DI[4]]
    face, lip, WL = K_['face'], K_['lip'], K_['wall']
    X0 = var * 32                                                          # where this column sits in the 64 px repeat
    xs = range(-CL_EXT + 1, TS + CL_EXT - 1)
    cls = {}                                                               # what each pixel is: top, face (and its depth), ground
    for x in xs:
        last = None
        for y in range(-CL_EXT, 64 + 4):
            if top(x, y): cls[(x, y)] = ('top', 0); last = y
            elif last is not None and y - last - 1 < FH: cls[(x, y)] = ('face', y - last - 1)
            else: cls[(x, y)] = ('ground', 0)
    # Below the cell (rows 32+) only the face hanging from this cell's own south edge belongs to the FACE tile. Where the
    # top runs on into the cell below, that cell's own TOP tile draws it: those pixels are void here, and void neither
    # draws nor makes walls, outlines or shadows.
    void = set()
    for (x, y), (c_, d) in cls.items():
        if y >= 32 and (c_ == 'top' or (c_ == 'face' and y - d - 1 >= 32)): void.add((x, y))
    kind_at = lambda x, y: 'void' if (x, y) in void else cls.get((x, y), ('ground', 0))[0]
    solid = lambda x, y: kind_at(x, y) in ('top', 'face')

    def side(x, y):
        """the short side wall beside the raised shape: (k px out from it, east side?) or None"""
        for k in range(1, SW + 1):
            for east in (True, False):
                sx = x - k if east else x + k
                if not solid(sx, y) or any(solid(x - j if east else x + j, y) for j in range(0, k) if j > 0) or solid(x, y): continue
                yy = y                                                     # not beside the top's first rows: the wall starts
                while kind_at(sx, yy) == 'top': yy -= 1                    # a little below the north edge
                if kind_at(sx, y) == 'face' or y - yy >= 3: return k, east
        return None

    ttop = lambda x: TOP_TEETH[(x + X0) % 64]
    out = {}
    for y in range(-4, 68):
        for x in range(-4, TS + 4):
            c_, d = cls.get((x, y), ('ground', 0))
            col = None
            if (x, y) in void: col = '_void'
            elif c_ == 'top':
                col = tex[y % TS][x % TS]
                if not top(x, y + 1): col = P[4]                           # the lit rim along the south edge
                elif not top(x, y + 2): col = P[4] if grassy else P[3]
                elif not top(x, y + 3) and grassy: col = P[3]
                elif not top(x, y - 1): col = P[4] if grassy else P[3]           # north rim
                elif not top(x + 1, y): col = P[1]
                elif not top(x - 1, y): col = P[3]
            elif c_ == 'face':
                lc = lip[(x + X0) % 64]                                    # grass (or earth) hanging over the lip
                col = lc[d] if d < len(lc) else face[d][(x + X0) % 64]
            else:
                s = side(x, y)
                if s:
                    k, east = s
                    sy = (y + (0 if east else 2)) % 6
                    if k == SW: col = WALL_INK
                    elif east: col = WL[1] if sy else WL[0]
                    else: col = (WL[3] if k == 1 else WL[2]) if sy else WL[1]
                elif grassy and ttop(x) and any(top(x, y + j) for j in range(1, ttop(x) + 1)) and \
                        kind_at(x, y + 1) in ('top', 'ground') and top(x, y + ttop(x)) and not top(x, y):
                    col = P[4] if top(x, y + 1) else P[3]                  # blade tips poking up over the north edge
            out[(x, y)] = col
    # the dark line around the whole raised shape, where it meets the low ground (north, east, west)
    def filled(x, y, ty):                                                  # void counts as solid only for the TOP tile's rows
        v = out.get((x, y))
        return v is not None and v not in (SHADOW, SHADOW2) and not (v == '_void' and ty >= 32)
    ink = [(x, y) for y in range(-3, 67) for x in range(-3, TS + 3)
           if out.get((x, y)) is None and any(filled(x + dx, y + dy, y) for dx, dy in ((0, 1), (1, 0), (-1, 0)))
           and kind_at(x, y - 1) != 'face']
    for (x, y) in ink:
        out[(x, y)] = WALL_INK if kind_at(x, y + 1) != 'top' and kind_at(x - 1, y) != 'top' and kind_at(x + 1, y) != 'top' else P[0]
    # shadows on the low ground: under the face's foot and to the east of the shape
    for y in range(-2, 66):
        for x in range(-2, TS + 2):
            if out.get((x, y)) is not None: continue
            if any(kind_at(x, y - j) == 'face' for j in (1, 2, 3)) and kind_at(x, y - 1) != 'top': out[(x, y)] = SHADOW
            elif any(solid(x - k, y) for k in range(1, SW + 4)): out[(x, y)] = SHADOW2
    for k, v in out.items():
        if v == '_void': out[k] = None
    if full: return out
    g = [[out.get((x, y)) for x in range(TS)] for y in range(64)]
    return g[:32], g[32:]


# ================================================================ rocks
RW, RH, RAX, RAY = 32, 28, 16, 21                                          # frame and anchor (the middle of the rock's foot)
RK = ST
# each rock: lumps (cx, cy, rx, ry) relative to the anchor; cracks (x0, y0, x1, y1)
ROCKS = {
    'boulder': ([(-3, -6, 9.5, 7.0), (5, -4, 7.0, 5.5), (-8, -2, 5.5, 4.0)], [(-2, -9, 0, -5), (0, -5, -1, -2), (6, -6, 8, -3)]),
    'medium': ([(-1, -4, 6.5, 4.6), (3, -3, 4.5, 3.6)], [(1, -6, 2, -3)]),
    'cluster': ([(-5, -4, 4.4, 3.4)], [(-6, -6, -5, -4)]),
    'mossy': ([(-2, -6, 9.0, 7.0), (6, -3, 6.0, 4.5), (-8, -2, 5.0, 3.8)], [(4, -5, 6, -2)]),
}
CLUSTER_EXTRA = [[(4, -3, 3.4, 2.7)], [(-1, -1.6, 2.6, 2.0)]]                 # two more stones in the cluster, drawn in front


def draw_rock(cv, lumps, cracks, mossy=False, seed=1):
    """one rock: a lumpy silhouette, a lit flat-ish top, a shaded south face"""
    own = {}
    for i, (cx, cy, rx, ry) in enumerate(lumps):
        for y in range(int(RAY + cy - ry - 2), int(RAY + cy + ry + 3)):
            for x in range(int(RAX + cx - rx - 2), int(RAX + cx + rx + 3)):
                u, v = (x + 0.5 - RAX - cx) / rx, (y + 0.5 - RAY - cy) / ry
                if u * u + v * v <= 1.0 and y <= RAY: own[(x, y)] = i
    if not own: return
    ys = [p[1] for p in own]; y_top = min(ys)
    for (x, y), i in own.items():
        cx, cy, rx, ry = lumps[i]
        u, v = (x + 0.5 - RAX - cx) / rx, (y + 0.5 - RAY - cy) / ry
        nz = math.sqrt(max(0.0, 1 - u * u - v * v))
        lam = -0.55 * u - 0.75 * v * (1.4 if v < 0 else 0.8) + 0.35 * nz
        t = 4 if lam > 0.95 else 3 if lam > 0.45 else 2 if lam > -0.05 else 1
        if v > 0.55: t = min(t, 1)                                         # the south face, in shade
        cv.set(x, y, RK[t])
    for (x, y), i in own.items():                                          # a lump in front: the one behind darkens along it
        j = own.get((x, y + 1))
        if j is not None and j != i and lumps[j][1] > lumps[i][1] and cv.get(x, y) in (RK[2], RK[3], RK[4]): cv.set(x, y, RK[1])
    for (x0, y0, x1, y1) in cracks:                                        # cracks: dark, lit on their lower lip
        n = max(abs(x1 - x0), abs(y1 - y0))
        for k in range(n + 1):
            x = round(RAX + x0 + (x1 - x0) * k / n); y = round(RAY + y0 + (y1 - y0) * k / n)
            if (x, y) in own: cv.set(x, y, RK[0] if cv.get(x, y) != RK[1] else RK[0])
            if (x + 1, y) in own and (x + 1, y + 0) not in [(round(RAX + x0 + (x1 - x0) * q / n), round(RAY + y0 + (y1 - y0) * q / n)) for q in range(n + 1)]:
                if cv.get(x + 1, y) in (RK[2], RK[3]): cv.set(x + 1, y, RK[4] if cv.get(x + 1, y) == RK[3] else RK[3])
    if mossy:                                                              # moss on the top, hanging a little over the edge
        rng = random.Random(seed)
        for (x, y), i in own.items():
            c = cv.get(x, y)
            above = (x, y - 1) not in own
            depth = sum(1 for k in range(1, 6) if (x, y - k) in own)
            lim = 3 + int(2 * math.sin(x * 1.3) + 1.5 * math.sin(x * 0.55 + 1))
            if depth <= lim and c in (RK[2], RK[3], RK[4]):
                cv.set(x, y, GR[4] if above or depth == 0 else GR[3] if depth < lim - 1 else GR[2])
                if depth == lim and h32(seed, x) < 0.6: cv.set(x, y, GR[1])


def rock(kind):
    cv = Cv(RW, RH)
    lumps, cracks = ROCKS[kind]
    draw_rock(cv, lumps, cracks, mossy=(kind == 'mossy'))
    if kind == 'cluster':
        for ex in CLUSTER_EXTRA:
            draw_rock(cv, ex, [])
    despeckle(cv, keep=(INK, RK[0]))
    outline(cv)
    w = {'boulder': 13, 'medium': 9, 'cluster': 10, 'mossy': 13}[kind]
    sh = ellipse_shadow(RW, RH, RAX + 2, RAY + 0.5, w, 3.2)
    over(sh, cv)
    return sh


ROCK_KINDS = ('boulder', 'medium', 'cluster', 'mossy')


# ================================================================ decor: small 1x overlays to scatter
# Flat pieces lie on the ground (no outline, only a soft dark line at their foot); sprite pieces stand up (1 px outline,
# a small cast shadow). Hand-placed pixels; letters are colours (see DECOR_PAL), '_' is the soft base line.
DW_, DH_, DAX, DAY = 24, 24, 12, 20                                        # frame and anchor (the piece's foot)
DECOR_PAL = {'1': GR[1], '2': GR[2], '3': GR[3], '4': GR[4], '5': GR[5], '0': GR[0],
             'j': ST[0], 'k': ST[1], 'l': ST[2], 'm': ST[3], 'n': ST[4],
             'w': BK[0], 'x': BK[1], 'y': BK[2], 'z': BK[3], 'r': (204, 164, 112), 's': (166, 120, 80), 't': (126, 84, 62),
             'Y': (244, 212, 84), 'C': (250, 222, 120), 'W': (246, 242, 232), 'V': (186, 180, 198), 'P': (236, 146, 178),
             'Q': (180, 86, 128), 'R': (204, 58, 58), 'S': (240, 116, 92), 'T': (128, 34, 48), 'U': (236, 224, 200),
             'u': (186, 170, 152), 'b': (152, 100, 62), 'd': (194, 144, 92), 'e': (98, 60, 46),
             'f': (150, 72, 44), 'g': (204, 124, 52), 'h': (234, 182, 88), 'i': (112, 52, 42),
             '6': DW[0], '7': DW[1], '8': DW[2], '9': DW[3], '_': (20, 18, 34, 80)}
DECOR_ART = {
'pebbles': """
.mn........
mllk...mn..
lllk..mllk.
_kk_..lkkk.
.......__..""",
'pebbles2': """
..mmn....
.mllllk..
mlllllk.mn
.llllkk.lk
._kkkk__.__""",
'flowers_yellow': """
.Y.......
YCY...Y..
.Y3..YCY.
..3...Y..
.3.3..3..
..3.333..
..23332..
...___...""",
'flowers_white': """
...W.....
..WCV.W..
...V.WCV.
.W.3..V..
WCV3..3..
.V.3.33..
..23332..
...___...""",
'flowers_pink': """
..P......
.PCQ..P..
..Q..PCQ.
..3...Q..
.3.3..3..
..32333..
..23332..
...___...""",
'leaves': """
.hg.......
gfi...gh..
.i...hgf..
.......i..
..hg......
.gfi..hf..
..i...gi..""",
'stepping': """
...mmnnm....
.mmllllllm..
mllllllllllk
mllllllllllk
.kllllllllk.
..kkkkkkkk..
...______...""",
'stepping2': """
..mmn.......
.mllllk.....
mllllllk....
.lllllkk.mnm
..kkkkk.mllk
...___..lllk
.........kk.
.........__.""",
'mushrooms_red': """
...SSRR.......
..SWRRRR......
.SRRRWRRT.....
.RRRRRRRT.SSR.
..TTTTTT.SWRRT
....Uu...TTTT.
....Uu....Uu..
....Uu....Uu..""",
'mushrooms_brown': """
....dd.......
..ddbbbe.....
.dbbbbbbe.dd.
..eeeeee.dbbe
....Uu...eeee
...dbe....Uu.
..dbbbe...Uu.
...eUe....Uu.
....Uu.......""",
'stump': """
...xxxxxx...
.xsrrrrrrsx.
xsrrsssrrrsx
xrrsrrrsrrrx
xsrrsssrrrsx
yxssrrrrssxw
yyxxxxxxxxww
yyyxxxxxxwww
zyyxxxxxxxww
yzyxxxxxxwww
yy.yxxxxw.ww""",
'log': """
.rrr..............
rsssrzzzzyzzzzyyy.
rstsryyyyyyyyyyyxw
rsssrxxxxxxxxxxxxw
.rrrwwwwwwwwwwwww.""",
'branch': """
............88....
..7......887......
...878888777......
.....777...78.....
..........7.77....
...........___....""",
}
# (name, flat?) in sheet order: row 0 the flat pieces, row 1 the standing ones
DECOR = [('pebbles', True), ('pebbles2', True), ('flowers_yellow', True), ('flowers_white', True), ('flowers_pink', True),
         ('leaves', True), ('stepping', True), ('stepping2', True),
         ('branch', True), ('mushrooms_red', False), ('mushrooms_brown', False), ('stump', False), ('log', False),
         ('bush', False), ('bush_berries', False), ('bush_dead', False)]
BUSH = [(7, 15, 4.6), (17, 15, 4.6), (12, 11, 5.6), (12, 16, 5.2)]


def decor(name):
    flat = dict(DECOR)[name]
    cv = Cv(DW_, DH_)
    if name in ('bush', 'bush_berries'):
        canopy(cv, BUSH, LF, glob=(12, 14, 9), leafseed=7)
        if name == 'bush_berries':
            for (x, y) in ((8, 12), (14, 9), (16, 15), (10, 17), (5, 15), (13, 14)):
                cv.set(x, y, DECOR_PAL['R']); cv.set(x + 1, y, DECOR_PAL['T']); cv.set(x, y - 1, DECOR_PAL['S'])
    elif name == 'bush_dead':
        for (x0, y0, x1, y1) in ((11, 20, 5, 12), (12, 20, 10, 8), (12, 20, 15, 9), (13, 20, 19, 13)):
            draw_limb(cv, x0 + 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5, 1.0, 0.6, DW)
    else:
        rows = DECOR_ART[name].strip('\n').split('\n')
        w, h = max(len(r) for r in rows), len(rows)
        ox, oy = DAX - w // 2, DAY - h + 1
        for j, r in enumerate(rows):
            for i, ch in enumerate(r):
                if ch != '.': cv.set(ox + i, oy + j, DECOR_PAL[ch])
    if flat: return cv
    outline(cv, skip=(DECOR_PAL['_'],))
    if name == 'bush_dead':
        for (x0, y0, x1, y1) in ((5, 12, 2, 9), (5, 12, 5, 7), (10, 8, 8, 4), (10, 8, 12, 4), (15, 9, 15, 5), (15, 9, 18, 6),
                                 (19, 13, 22, 10), (19, 13, 20, 8), (8, 16, 4, 15)):
            draw_twig(cv, x0, y0, x1, y1, INK)
        for (x, y) in ((4, 8), (13, 4), (20, 9)): cv.set(x, y, DG[3]); cv.set(x + 1, y, DG[2])
    wid = {'mushrooms_red': 6, 'mushrooms_brown': 6, 'stump': 7, 'log': 9, 'bush': 9, 'bush_berries': 9, 'bush_dead': 6}[name]
    sh = ellipse_shadow(DW_, DH_, DAX + 1.5, DAY + 0.2, wid, 2.4)
    over(sh, cv)
    return sh


def decor_sheet():
    sh = Image.new('RGBA', (DW_ * 8, DH_ * 2))
    for k, (name, _) in enumerate(DECOR): sh.paste(decor(name).image(), ((k % 8) * DW_, (k // 8) * DH_))
    return sh


# ================================================================ sheets
def gimg(g):
    im = Image.new('RGBA', (len(g[0]), len(g)), (0, 0, 0, 0)); px = im.load()
    for y, r in enumerate(g):
        for x, c in enumerate(r):
            if c is not None: px[x, y] = c if len(c) == 4 else c + (255,)
    return im


def tile_sheets():
    base = Image.new('RGBA', (TS * 4, TS * 3))
    for m in range(3):
        for v in range(4): base.paste(gimg(TEX[m](v)), (v * TS, m * TS))
    gd = Image.new('RGBA', (TS * 8, TS * 4)); dd = Image.new('RGBA', (TS * 8, TS * 4))
    for v in range(2):                                                     # two variants: left block and right block
        for i in range(16):
            gd.paste(gimg(grass_dirt_tile(i, v)), ((v * 4 + i % 4) * TS, (i // 4) * TS))
            dd.paste(gimg(dirt_decay_tile(i, v)), ((v * 4 + i % 4) * TS, (i // 4) * TS))
    cliffs = {}
    for kind in ('grass', 'dirt', 'rock'):
        sh = Image.new('RGBA', (TS * 8, TS * 8))
        for v in range(2):
            for i in range(16):
                t, f = cliff_strip(i, kind, v)
                sh.paste(gimg(t), ((v * 4 + i % 4) * TS, (i // 4) * TS))       # top tiles: rows 0-3
                sh.paste(gimg(f), ((v * 4 + i % 4) * TS, (4 + i // 4) * TS))  # face tiles: rows 4-7
        cliffs[kind] = sh
    return base, gd, dd, cliffs


def tuft_sheets():
    st = Image.new('RGBA', (UW * 4, UH * 2))
    for r, state in enumerate(('living', 'dead')):
        for c, k in enumerate(TUFT_KINDS): st.paste(tuft(k, state).image(), (c * UW, r * UH))
    wind = Image.new('RGBA', (UW * 4, UH * 4))
    for r, k in enumerate(TUFT_KINDS):
        for c, s in enumerate(SWAY): wind.paste(tuft(k, 'living', s).image(), (c * UW, r * UH))
    return st, wind


def rock_sheet():
    sh = Image.new('RGBA', (RW * 4, RH))
    for c, k in enumerate(ROCK_KINDS): sh.paste(rock(k).image(), (c * RW, 0))
    return sh


TREE_STATES = ('alive', 'dying', 'dead')


def tree_sheets():
    full = Image.new('RGBA', (TW_ * 3, TH_)); bare = Image.new('RGBA', (TW_ * 3, TH_)); shad = Image.new('RGBA', (TW_ * 3, TH_))
    for c, s in enumerate(TREE_STATES):
        im = tree(s).image(); full.paste(im, (c * TW_, 0))
        px = im.load()
        b = Image.new('RGBA', (TW_, TH_)); s_ = Image.new('RGBA', (TW_, TH_)); pb, ps = b.load(), s_.load()
        for y in range(TH_):
            for x in range(TW_):
                p = px[x, y]
                if p[3] == 255: pb[x, y] = p
                elif p[3] > 0: ps[x, y] = p
        sh = tree_shadow(s)                                                # the whole shadow, also where the tree covers it
        bare.paste(b, (c * TW_, 0)); shad.paste(sh.image(), (c * TW_, 0))
    return full, bare, shad


def tree_shadow(state):
    return ellipse_shadow(TW_, TH_, TAX + 4, TAY - 1, 21 if state == 'alive' else 17, 5.5 if state == 'alive' else 4.5)


# ================================================================ placing tiles (the rules nature.json describes)
def ground_tile(sheets, corners, rnd):
    """corners: TL, TR, BL, BR materials (0 grass, 1 dirt, 2 decay) -> the 32 x 32 ground tile"""
    base, gd, dd = sheets
    if len(set(corners)) == 1:
        v = rnd.randrange(4)
        return base.crop((v * TS, corners[0] * TS, v * TS + TS, corners[0] * TS + TS))
    lo = min(corners); sheet = gd if lo == 0 else dd
    i = sum((1 << k) for k, m in enumerate(corners) if m > lo); v = rnd.randrange(2)
    return sheet.crop(((v * 4 + i % 4) * TS, (i // 4) * TS, (v * 4 + i % 4) * TS + TS, (i // 4) * TS + TS))


def cliff_tiles(sheet, h, col, row):
    """h: rows of vertex heights (0/1). Returns (face tile or None, top tile) for the cell; v = column parity"""
    def idx(c, r):
        if r < 0 or r >= len(h) - 1: return 0
        return h[r][c] + 2 * h[r][c + 1] + 4 * h[r + 1][c] + 8 * h[r + 1][c + 1]
    v = col % 2
    i, j = idx(col, row), idx(col, row - 1)
    crop = lambda k, blk: sheet.crop(((v * 4 + k % 4) * TS, (blk * 4 + k // 4) * TS, (v * 4 + k % 4) * TS + TS, (blk * 4 + k // 4) * TS + TS))
    return (crop(j, 1) if j else None), (crop(i, 0) if i else None)


# ================================================================ the preview: a small map that uses every set
PV_GROUND = [                                                              # map corners: . grass, d dirt, x decay
    "..............dddddd.",
    "..............ddxxdd.",
    ".............ddxxxxdd",
    "............dddxxxxdd",
    "...........dddddxxddd",
    "dddddddddddddddddd...",
    "dddddddddddd.ddd.....",
    "........dddd..dddd...",
    ".........ddd.ddddd...",
    ".........dd..dddddd..",
    ".........dd...dddd...",
    ".........dd..........",
    ".........dd..........",
]
PV_HILLS = {                                                               # map corners raised, one map per cliff kind
    'grass': ["....................."] + [".###................."] + [".####................"] * 2 + ["....................."] * 9,
    'rock': ["....................."] * 8 + [".##.................."] + [".#####..............."] * 2 + ["....................."] * 2,
    'dirt': ["....................."] * 8 + ["..............##....."] + [".............###....."] + ["....................."] * 3,
}


def preview(Z=3):
    base, gd, dd, cliffs = tile_sheets()
    tufts, wind = tuft_sheets(); rocks = rock_sheet(); trees, _, _ = tree_sheets(); dec = decor_sheet()
    grid = [[{'.': 0, 'd': 1, 'x': 2}[ch] for ch in r] for r in PV_GROUND]
    for r in range(len(grid)):                                             # grass never shares a tile with decay
        for c in range(len(grid[0])):
            if grid[r][c] == 0 and any(grid[rr][cc] == 2 for rr in range(max(0, r - 1), min(len(grid), r + 2))
                                       for cc in range(max(0, c - 1), min(len(grid[0]), c + 2))): grid[r][c] = 1
    hills = {k: [[1 if ch == '#' else 0 for ch in r] for r in v] for k, v in PV_HILLS.items()}
    W, H = len(grid[0]) - 1, len(grid) - 1
    rnd = random.Random(5)
    im = Image.new('RGBA', (W * TS, H * TS))
    for r in range(H):
        for c in range(W):
            im.paste(ground_tile((base, gd, dd), (grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1]), rnd), (c * TS, r * TS))
    for kind, hh in hills.items():
        for r in range(H):
            for c in range(W):
                f, t = cliff_tiles(cliffs[kind], hh, c, r)
                if f: im.alpha_composite(f, (c * TS, r * TS))
                if t: im.alpha_composite(t, (c * TS, r * TS))
    def mat(x, y):
        return grid[min(H, max(0, round(y / TS)))][min(W, max(0, round(x / TS)))]
    def on_top(x, y, hh):                                                  # the raised top: the nearest map corner is raised
        r, c = round(y / TS), round(x / TS)
        return 0 <= r <= H and 0 <= c <= W and hh[r][c] == 1
    def blocked(x, y, pad=4):                                              # on (or right beside) a cliff face or side wall
        for hh in hills.values():
            for dx in (-pad, 0, pad):
                X = x + dx
                if not on_top(X, y, hh) and any(on_top(X, y - k, hh) for k in range(1, FH + 4)): return True
            if on_top(x, y, hh) and not all(on_top(x + dx, y + dy, hh) for dx in (-pad, pad) for dy in (-pad, pad)): return True
        return False
    fr = lambda sheet, fw, fh, c, r=0: sheet.crop((c * fw, r * fh, c * fw + fw, r * fh + fh))
    D = {name: fr(dec, DW_, DH_, k % 8, k // 8) for k, (name, _) in enumerate(DECOR)}
    things = []                                                            # (foot y, x, image, anchor)
    for (x, y, s) in ((60, 100, 0), (112, 92, 0), (30, 222, 0), (150, 250, 0), (250, 120, 1), (196, 222, 1), (300, 40, 0),
                      (470, 80, 2), (520, 140, 2), (560, 70, 2), (380, 300, 0), (600, 330, 0), (70, 300, 0), (624, 210, 0)):
        if not blocked(x, y, 6): things.append((y, x, fr(trees, TW_, TH_, s), (TAX, TAY)))
    for (x, y, k) in ((170, 60, 0), (140, 180, 2), (420, 200, 1), (330, 262, 3), (566, 240, 0), (440, 120, 2), (160, 330, 3)):
        if not blocked(x, y, 8): things.append((y, x, fr(rocks, RW, RH, k), (RAX, RAY)))
    for (x, y, name) in ((304, 232, 'stepping'), (298, 262, 'stepping2'), (306, 294, 'stepping'), (299, 324, 'stepping2'),
                         (305, 356, 'stepping'),
                         (120, 112, 'stump'), (232, 270, 'log'), (336, 340, 'bush'), (268, 330, 'bush_berries'),
                         (420, 344, 'bush'), (510, 190, 'bush_dead'), (440, 64, 'bush_dead'), (390, 140, 'branch'),
                         (176, 236, 'mushrooms_red'), (92, 316, 'mushrooms_brown'), (630, 352, 'mushrooms_red'),
                         (262, 140, 'leaves'), (208, 236, 'leaves'), (300, 168, 'pebbles'), (350, 196, 'pebbles2'),
                         (498, 300, 'pebbles'), (360, 166, 'pebbles2')):
        if not blocked(x, y, 6): things.append((y, x, D[name], (DAX, DAY)))
    for _ in range(90):                                                    # flowers on the lawns
        x, y = rnd.randrange(8, W * TS - 8), rnd.randrange(12, H * TS - 4)
        if blocked(x, y, 6) or mat(x, y) != 0: continue
        if any(abs(x - t[1]) < 14 and abs(y - t[0]) < 10 for t in things): continue
        if rnd.random() < 0.25: things.append((y, x, D[rnd.choice(('flowers_yellow', 'flowers_white', 'flowers_pink'))], (DAX, DAY)))
    for _ in range(200):
        x, y = rnd.randrange(8, W * TS - 8), rnd.randrange(12, H * TS - 4)
        if blocked(x, y): continue
        m = mat(x, y)
        if m == 1 and rnd.random() < 0.85: continue
        state = 0 if m == 0 or any(on_top(x, y, hh) for hh in hills.values()) else 1
        if any(on_top(x, y, hills[k]) for k in ('dirt',)): state = 1
        k = rnd.choice((0, 0, 1, 1, 2, 3)) if state == 0 else rnd.choice((0, 0, 1, 2, 3))
        things.append((y, x, fr(tufts, UW, UH, k, state), (UAX, UAY)))
    try:                                                                   # the knight, for scale (read from his sheet)
        ks = Image.open(os.path.join(HERE, 'knight_sheet_4x.png')).convert('RGBA')
        kf = ks.crop((0, 0, 384, 384)).resize((96, 96), Image.NEAREST)
        ksh = Image.open(os.path.join(HERE, 'knight_shadow.png')).convert('RGBA')
        things.append((198, 300, kf, (48, 72), ksh))
    except Exception:
        pass
    for t in sorted(things, key=lambda t: t[0]):
        y, x, sp, (ax, ay) = t[:4]
        if len(t) > 4: im.alpha_composite(t[4], (x - ax, y - ay))
        im.alpha_composite(sp, (x - ax, y - ay))
    return im.resize((im.width * Z, im.height * Z), Image.NEAREST)


# ================================================================ what the sheets hold (written to nature.json)
META = {
    "tile": 32,
    "view": "top down with a slight 3/4 tilt (things show a south face); light from the upper left; all sheets are 1x pixel art",
    "anchors": "sprite anchors are (x, y) in the frame: the point that sits on the ground. Depth-sort sprites by the anchor's map y.",
    "tiles_base": {
        "image": "tiles_base.png", "tile": 32, "rows": ["grass", "dirt", "decay"],
        "columns": ["variant 0", "variant 1", "variant 2", "variant 3"],
        "note": "every tile repeats onto itself and any variant fits next to any other: grass and decay share their outer 4 px band "
                "across variants (strokes and cracks may cross the edge), dirt keeps its clods and pebbles off the edges. "
                "Decay variant 1 has a sludge pool, 2 dead roots and a bone splinter, 3 a small pool and a root."},
    "tiles_grass_dirt": {
        "image": "tiles_grass_dirt.png", "tile": 32, "materials": ["grass", "dirt"],
        "layout": "two 4 x 4 blocks: variant 0 on the left (columns 0-3), variant 1 on the right (columns 4-7); in a block, "
                  "tile index i is at column i % 4, row i // 4",
        "index": "i = TL*1 + TR*2 + BL*4 + BR*8 over the tile's four map corners; a set bit means that corner is dirt (the higher "
                 "material number). 0 is all grass, 15 all dirt. Either variant fits anywhere.",
        "look": "the grass edge is a jagged fringe of blade tips; the grass lip is dark on its south and east sides and casts a dark "
                "line onto the dirt below it and a lighter one to its right"},
    "tiles_dirt_decay": {
        "image": "tiles_dirt_decay.png", "tile": 32, "materials": ["dirt", "decay"], "layout": "as tiles_grass_dirt",
        "index": "as tiles_grass_dirt; a set bit means that corner is decay",
        "look": "decay creeps over the dirt with a black crust and jagged ash teeth; the dirt is stained along it"},
    "placing_ground": "Give each map corner (vertex) a material: 0 grass, 1 dirt, 2 decay. A cell whose four corners agree takes "
                      "tiles_base (row = material, any variant). A cell mixing grass and dirt takes tiles_grass_dirt, one mixing "
                      "dirt and decay takes tiles_dirt_decay, with i built from the corners as above (bit set = the corner has "
                      "the higher material). Grass and decay never share a cell: keep at least one dirt corner between them "
                      "(make any grass corner next to a decay corner, diagonals included, dirt).",
    "tiles_cliff_grass": {
        "image": "tiles_cliff_grass.png", "tile": 32,
        "layout": "8 x 8 tiles. Rows 0-3: TOP tiles; rows 4-7: FACE tiles. In each half, two 4 x 4 blocks: variant 0 in columns "
                  "0-3, variant 1 in columns 4-7; tile index i at column (variant*4 + i % 4), row (i // 4) for TOP and "
                  "(4 + i // 4) for FACE.",
        "index": "i = TL*1 + TR*2 + BL*4 + BR*8 over the cell's four map corners; a set bit means that corner is RAISED. "
                 "TOP tile: index of the cell itself. FACE tile: index of the cell directly ABOVE (north of) it.",
        "variant": "variant = the map column % 2, for both TOP and FACE (the face pattern repeats every 64 px, so neighbours must "
                   "alternate). Not free to choose.",
        "look": "a raised grass ledge, its top the lawn a shade lighter than the low ground: a broad lit rim, blade tips over its "
                "north edge, a dark line where it meets the low ground, short side walls on the west (lit) and east (shaded) "
                "edges, a thick tufted grass overhang along the south lip with long blades hanging over the face, then a 32 px "
                "face of rounded stones of one size laid in three bonded courses, a shadow at its foot"},
    "tiles_cliff_dirt": {
        "image": "tiles_cliff_dirt.png", "tile": 32, "layout": "as tiles_cliff_grass", "index": "as tiles_cliff_grass",
        "variant": "as tiles_cliff_grass",
        "look": "a dirt-topped plateau: a crisp lit lip, then earth strata: a lighter topsoil band with root ends, compacted "
                "darker layers (each a little ledge with a lit top row), stones and pebbles set on a steady 16 px rhythm, a "
                "clean shadow at the foot"},
    "tiles_cliff_rock": {
        "image": "tiles_cliff_rock.png", "tile": 32, "layout": "as tiles_cliff_grass", "index": "as tiles_cliff_grass",
        "variant": "as tiles_cliff_grass",
        "look": "a rocky cliff with a lawn on top: a thinner grass overhang in clumps, a face of big chunky grey blocks in two "
                "rough courses (crisp lit top faces, lit left edges, shaded right facets, dark zigzag cracks), grass growing "
                "on two ledges, and dark moss creeping up from the foot"},
    "placing_cliffs": "Give each map corner a height: 0 low, 1 raised (one height per cliff sheet; use a separate height map per "
                      "cliff kind - grass, dirt, rock - and don't let two kinds touch). Draw the ground layer first everywhere (the low ground "
                      "under a plateau is hidden by it). Then for every cell (row r, column c), top row first: draw "
                      "FACE[index of cell (r-1, c)] if that index is not 0, then TOP[index of cell (r, c)] if it is not 0, "
                      "both with variant c % 2. Index 0 tiles are empty; TOP 15 is a full raised top. A FACE tile holds only the face hanging from the cell above's own south edge (it is empty for indices 0, 4, 5, 8, 10 and 12-15). The raised top on screen "
                      "is the region within 16 px of raised corners; its south face fills the 32 px below its south edge, "
                      "so it ends on the next tile midline; side walls are 3 px wide. For walking: the top is a separate "
                      "level, and both the top and the face block the low ground. All low-ground pixels are transparent, "
                      "shadows are semi-transparent.",
    "grass_tufts": {
        "image": "grass_tufts.png", "frame": [24, 20], "anchor": [12, 16], "rows": ["living", "dead"],
        "columns": ["small", "clump", "leafy", "flower"],
        "note": "overlays to scatter on the grass texture (dead ones on dirt, decay or dead grass): the grass tile's own tones, "
                "only a dark-green (dead: dark brown) line along the bottom, no shadow. The anchor is the bottom row."},
    "grass_tufts_wind": {
        "image": "grass_tufts_wind.png", "frame": [24, 20], "anchor": [12, 16],
        "rows": ["living small", "living clump", "living leafy", "living flower"],
        "columns": ["sway 1 (rest)", "sway 2 (right)", "sway 3 (rest)", "sway 4 (left)"], "ms": 180,
        "note": "the upper rows lean a pixel; frame 1 equals the still tuft. Dead tufts have no wind frames."},
    "rocks": {
        "image": "rocks.png", "frame": [32, 28], "anchor": [16, 21], "columns": ["boulder", "medium", "small cluster", "mossy boulder"],
        "note": "soft cast shadow baked in (to the lower right)"},
    "trees": {
        "image": "trees.png", "frame": [96, 104], "anchor": [48, 96], "columns": ["alive", "dying", "dead"],
        "note": "one tree from one skeleton in three states, about 75 px tall (the knight is about 40); cast shadow baked in "
                "(semi-transparent, under the roots, to the lower right). trees_noshadow.png holds the same trees without "
                "it and trees_shadow.png the shadows alone (same frames and anchor), for an engine that draws shadows on "
                "the ground layer."},
    "decor": {
        "image": "decor.png", "frame": [24, 24], "anchor": [12, 20],
        "layout": "2 rows x 8 columns, read left to right, top to bottom",
        "order": [name for name, _ in DECOR],
        "flat": [name for name, flat in DECOR if flat],
        "standing": [name for name, flat in DECOR if not flat],
        "note": "small overlays to scatter. Flat pieces (pebbles, flowers in three colours, fallen leaves, stepping stones, a "
                "fallen branch) lie on the ground: no outline, only a soft semi-transparent dark line at their foot; draw "
                "them on the ground layer or sort them like sprites. Standing pieces (mushrooms, stump, log, bushes) have the "
                "1 px outline and a small cast shadow baked in; depth-sort them by the anchor like trees and rocks."},
    "trees_noshadow": {"image": "trees_noshadow.png", "frame": [96, 104], "anchor": [48, 96], "columns": ["alive", "dying", "dead"]},
    "trees_shadow": {"image": "trees_shadow.png", "frame": [96, 104], "anchor": [48, 96], "columns": ["alive", "dying", "dead"]},
    "changes_since_last_version": [
        "grass_tufts.png: was 3 rows (living, dying, dead) x 3 columns (small, medium, large); now 2 rows (living, dead) x "
        "4 columns (small, clump, leafy, flower); no baked contact shadow. Same frame and anchor.",
        "grass_tufts_wind.png: was 6 rows (living and dying, 3 sizes); now 4 rows (the 4 living tufts) x 4 frames, 180 ms.",
        "rocks.png: a 4th column, the mossy boulder.",
        "trees.png: same frame, anchor and columns; new trees_noshadow.png and trees_shadow.png.",
        "tiles_base / tiles_grass_dirt / tiles_dirt_decay: same layouts and index convention, redrawn.",
        "new: tiles_cliff_grass.png and tiles_cliff_dirt.png (raised plateaus), see placing_cliffs.",
        "round 3: tiles_cliff_grass.png and tiles_cliff_dirt.png redrawn (same layout and rules); new tiles_cliff_rock.png "
        "(same layout and rules); new decor.png.",
    ],
}

NOTES = """# Nature set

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
{weak}
"""
WEAK = """- The grass plateau top is only a shade lighter than the low lawn; the dirt plateau top is the same dirt as below. Both
  are set apart mainly by their rim, outline, walls and face.
- There is a single tree design (three states). Mirroring it would put its light on the wrong side.
- Cliff side walls are only 3 px, and only one height level is supported (no stacked cliffs).
- Cliff faces repeat every 64 px (two tiles), so a very long straight cliff shows the rhythm; the rock blocks and
  the strata are regular by design.
- Plateau outlines follow the tile midlines with rounded corners, so plateaus look blocky; the ground edges get a
  small per-variant wobble instead.
- A long straight grass/dirt or dirt/decay edge repeats its fringe every 32 px."""


def write_meta():
    json.dump(META, open(os.path.join(OUT, 'nature.json'), 'w'), indent=1)
    open(os.path.join(OUT, 'NOTES_nature.md'), 'w').write(NOTES.replace('{weak}', WEAK))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    base, gd, dd, cliffs = tile_sheets()
    base.save(os.path.join(OUT, 'tiles_base.png')); gd.save(os.path.join(OUT, 'tiles_grass_dirt.png'))
    dd.save(os.path.join(OUT, 'tiles_dirt_decay.png'))
    for k in ('grass', 'dirt', 'rock'): cliffs[k].save(os.path.join(OUT, 'tiles_cliff_%s.png' % k))
    decor_sheet().save(os.path.join(OUT, 'decor.png'))
    st, wind = tuft_sheets(); st.save(os.path.join(OUT, 'grass_tufts.png')); wind.save(os.path.join(OUT, 'grass_tufts_wind.png'))
    rock_sheet().save(os.path.join(OUT, 'rocks.png'))
    full, bare, shad = tree_sheets()
    full.save(os.path.join(OUT, 'trees.png')); bare.save(os.path.join(OUT, 'trees_noshadow.png')); shad.save(os.path.join(OUT, 'trees_shadow.png'))
    preview().save(os.path.join(OUT, 'preview_nature.png'))
    write_meta()
    print('written nature/')
