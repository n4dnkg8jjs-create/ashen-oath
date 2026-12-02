"""DEMONS v3 — hand-drawn region maps (each muscle/plate a region, '#' = dark
separation line), volume-shaded per region, then a hand-placed detail pass.
Front-facing with centred heads, mirrored halves + asymmetric details.
"""
import sys, math
from plate import render, mirror
from sk import RAMPS, sheet

RAMPS['demon'] = ['d0', 'd1', 'd2', 'd3', 'd4']
RAMPS['demonlit'] = ['d0', 'd1', 'd2', 'd3', 'd4']
RAMPS['horn'] = ['k0', 'd2', 'b0', 'b1', 'b2']
RAMPS['claw'] = ['d2', 'b0', 'b1', 'b2', 'b3']
RAMPS['rag'] = ['k1', 'l0', 'l1', 'l2']
RAMPS['robe'] = ['k0', 'k1', 'd1', 'c0', 'c1', 'c2']
RAMPS['hood'] = ['k0', 'k1', 'd1', 'c0', 'c1', 'c2']
RAMPS['mantle'] = ['r0', 'r1', 'r2', 'r3', 'r4']
RAMPS['iron'] = ['k0', 'k1', 'k2', 's0', 's1', 's2']
RAMPS['ironlit'] = ['k1', 'k2', 's0', 's1', 's2', 's3']
RAMPS['gold'] = ['g0', 'g1', 'g2', 'g3']

D = lambda base=0.0, kind='round', bevel=0.32, ramp='demon': dict(ramp=ramp, kind=kind, base=base, bevel=bevel)
MATS = {
    'h': D(0.05, 'cyl', 0.3, 'horn'),
    'H': D(0.05, 'round', 0.35, 'demonlit'),   # head
    'J': D(-0.15, 'round', 0.3),               # jaw
    'N': D(-0.2, 'cyl'),                       # neck
    'D': D(0.05, 'round', 0.35, 'demonlit'),   # deltoid
    'P': D(0.0, 'round', 0.35, 'demonlit'),    # pectoral
    'B': D(-0.05, 'hcyl', 0.3),                # rib
    'A': D(-0.1, 'round', 0.3),                # abdomen
    'U': D(0.0, 'cyl', 0.32),                  # upper arm
    'F': D(-0.05, 'cyl', 0.3),                 # forearm
    'C': D(0.0, 'cyl', 0.25, 'claw'),          # claws / bone
    'T': D(0.0, 'cyl', 0.32),                  # thigh
    'K': D(0.1, 'round', 0.3, 'demonlit'),     # knee
    'S': D(-0.08, 'cyl', 0.3),                 # shin
    'O': D(-0.1, 'round', 0.3),                # foot
    'R': D(0.0, 'cyl', 0.25, 'rag'),           # loin rag
    'W': D(0.0, 'round', 0.3, 'robe'),         # robe
    'Q': D(0.05, 'round', 0.3, 'hood'),        # hood
    'M': D(0.0, 'cyl', 0.25, 'mantle'),        # mantle
    'I': D(0.1, 'cyl', 0.4, 'ironlit'),        # iron (blackened)
    'G': D(0.05, 'round', 0.3, 'gold'),        # gold
}
DL = {'o': 'k0', 'E': 'e2', 'F': 'e3', 'R': 'e4', 'f': 'e1', 'k': 'x3', 'j': 'x2', 'i': 'x1', 'w': 'b3', 'W': 'b2', 'v': 'b1',
      'p': 'v1', 'P': 'v2', 'Q': 'v3', 'u': 'd4', 't': 'd3', 'q': 'd0', 'c': 'c2', 'C': 'c3', 'K': 'c4'}
GB = lambda H: (lambda x, y: -0.1 - y / H * 0.25)

def full_detail(rows, w):
    return [r.ljust(w, '.') for r in rows]

# =============================== HUSK ===============================
HUSK_UP = [
    "......h.........",
    ".....hh.........",
    "....hh..........",
    "....hh..........",
    "....hhh.........",
    ".....hhhh.......",
    "......hhhhHHHHHH",
    ".........HHHHHHH",
    ".........HHHHHHH",
    "..........HHHHHH",
    "..........HHHHHH",
    "..........#JJJJJ",
    "...........#JJJJ",
    "............#NNN",
    "......DDDD..#NNN",
    "....DDDDDDD#PPPP",
    "...DDDDDDDD#PPPP",
    "...DDDDDDD#PPPPP",
    "...DDDDDD#PPPPPP",
    "...#UUUU.#######",
    "...UUUUU..BBBBBB",
    "...UUUUU..######",
    "...UUUUU..BBBBBB",
    "...UUUUU...#####",
    "...UUUU....BBBBB",
    "..#####.....####",
    "..FFFFF.....AAAA",
    "..FFFFF.....AAAA",
]
HUSK_LOW = [
    "..FFFF.....#AAAA",
    "..FFFF....RRRRRR",
    ".FFFF....RRRRRRR",
    ".FFFF....RRRRRRR",
    ".CCCC....TTTRRRR",
    "CCCCCC...TTTT#RR",
    "C.C.CC..TTTTT..R",
    "C.C..C..TTTTT...",
    ".....C..TTTT....",
    "........KKKK....",
    "........KKKK....",
    "........SSS.....",
    ".......SSSS.....",
    ".......SSS......",
    "......OOOO......",
    ".....OOOOO......",
]
SWAP = {}
def mirror_det(half):
    return [r + r[::-1] for r in half]

def overlay(base, top):
    out = []
    for i in range(max(len(base), len(top))):
        a = base[i] if i < len(base) else '.' * 32
        t = top[i] if i < len(top) else '.' * 32
        out.append(''.join(tc if tc != '.' else ac for ac, tc in zip(a.ljust(32, '.'), t.ljust(32, '.'))))
    return out

HUSK_DET_HALF = [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "...........uu...",
    "...........ooo..",
    "...........qRFo.",
    "...........qEf..",
    "...........owkwk",
    "............jkkj",
    "............iwii",
    "................",
    "................",
    "........u.......",
    ".......u........",
]
HUSK_DET_ASYM = [
    "",
    "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
    "..............f.................",
    "..............Ef................",
    "...............F................",
    "...............Ef...............",
    "................E...............",
]
HUSK_DET = overlay(mirror_det(HUSK_DET_HALF), HUSK_DET_ASYM)

def husk_rows(up=None, low=None):
    return mirror(up or HUSK_UP) + mirror(low or HUSK_LOW)

def husk(up=None, low=None, det=None, dy=0):
    rows = husk_rows(up, low)
    rows = ['.' * 32] * dy + rows
    d = ['.' * 32] * dy + full_detail(det or HUSK_DET, 32)
    return render(rows, MATS, d, DL, gap='k0', global_bias=GB(len(rows)))

MATS.update({
    'X': D(-0.2, 'flat', 0.2),                 # wing membrane
    'x': D(0.0, 'cyl', 0.25, 'claw'),          # wing strut (bone)
    'Y': D(0.05, 'round', 0.35, 'demonlit'),   # fist / big muscle
    'Z': D(0.08, 'round', 0.35, 'demonlit'),   # trapezius
    'w': D(-0.1, 'cyl', 0.2, 'robe'),          # robe folds (dark)
    'a': D(0.0, 'cyl', 0.3, 'claw'),           # antler / bone ornament
    'r': D(-0.25, 'flat', 0.2, 'mantle'),      # mantle inner
    'b': D(0.1, 'cyl', 0.35, 'iron'),          # blade
    'g': D(0.0, 'cyl', 0.3, 'gold'),           # hilt / crown
})

def build(up, low, det, w, extra_bias=0.0):
    rows = mirror(up) + mirror(low)
    d = [r.ljust(w, '.') for r in det]
    H = len(rows)
    return render(rows, MATS, d, DL, gap='k0', global_bias=lambda x, y: -0.1 - y / H * 0.25 + extra_bias)

# =============================== IMP ===============================
IMP_UP = [
    "...h..........",
    "...hh.........",
    "....hh........",
    "....hhh..HHHHH",
    ".....hhHHHHHHH",
    "......HHHHHHHH",
    "......HHHHHHHH",
    "......HHHHHHHH",
    "......#JJJJJJJ",
    "x......#JJJJJJ",
    "xx.......#NNNN",
    "XxxXX.ZZZ#PPPP",
    "XXXxDDDDD#PPPP",
    "XXXXDDDDD#PPPP",
    ".XXXUUUU##AAAA",
    "..XXUUUU..AAAA",
    "...XUUU...#AAA",
]
IMP_LOW = [
    "....FFF..TTTTT",
    "....FFF.TTTTTT",
    "...FFF..TTTT#.",
    "...FFF..KKKK..",
    "..CCCC..SSS...",
    ".CCCCC.SSS....",
    ".C.C.C.SSS....",
    ".......OOOO...",
    "......OOOOO...",
]
IMP_DET_HALF = [
    "", "", "",
    "..............",
    "..........uu..",
    "..........ooo.",
    "........qRRFo.",
    ".........fEf..",
    ".......owkwkwk",
    "........jkkjkj",
    ".........iwiiw",
]
def imp_det():
    h = [r.ljust(14, '.') for r in IMP_DET_HALF]
    return [r + r[::-1] for r in h]

# =============================== BRUTE ===============================
BRUTE_UP = [
    "......h.................",
    ".....hh.................",
    "....hhh.................",
    "....hhh.................",
    "....hhhh................",
    ".....hhhh...............",
    "......hhhhh.............",
    "........hhhhhh....HHHHHH",
    "..........hhhhh.HHHHHHHH",
    "...........hhhh.HHHHHHHH",
    "......ZZZZZ.....HHHHHHHH",
    "....ZZZZZZZZZ...#JJJJJJJ",
    "...DDDDDZZZZZZZ..#JJJJJJ",
    "..DDDDDDD#ZZZZZZ#PPPPPPP",
    "..DDDDDDDD#ZZZZ#PPPPPPPP",
    ".DDDDDDDDDD####PPPPPPPPP",
    ".DDDDDDDDDD#PPPPPPPPPPPP",
    ".UUUUUU#DD#PPPPPPPPPPPPP",
    ".UUUUUUU##PPPPPPPPPPPPPP",
    ".UUUUUUU..#PPPPPPPPPPPPP",
    ".UUUUUUU...#############",
    ".UUUUUUU....AAAA#AAAAA#A",
    ".UUUUUU.....AAAA#AAAAA#A",
    ".#FFFFF.....####.######.",
    ".FFFFFFF....AAAA#AAAAA#A",
    "FFFFFFFF....AAAA#AAAAA#A",
    "FFFFFFFF.....###.#####..",
]
BRUTE_LOW = [
    "FFFFFFF.....AAAAA#AAAA#A",
    ".FFFFFF....RRRRRRRRRRRRR",
    "YYYYYYY...RRRRRRRRRRRRRR",
    "YYYYYYYY..RRRRRRRRRRRRRR",
    "YYYYYYYY..TTTTTTT#RRRRRR",
    "YYYYYYYY..TTTTTTTT#RRRRR",
    ".YYYYYY..TTTTTTTTT..RRR.",
    "..CCCC...TTTTTTTTT......",
    ".........TTTTTTTT.......",
    ".........TTTTTTTT.......",
    "..........KKKKKK........",
    "..........KKKKKK........",
    "..........SSSSSS........",
    "..........SSSSSS........",
    ".........SSSSSS.........",
    ".........SSSSSS.........",
    "........OOOOOOO.........",
    ".......OOOOOOOO.........",
]
BRUTE_DET_HALF = [
    "", "", "", "", "", "", "", "", "",
    "........................",
    ".................uuu....",
    ".................oooo...",
    "..................RRFo..",
    "..................qEf...",
    "........................",
    "...................owkwk",
    "....................jkkj",
    "....................iwiw",
]
BRUTE_DET_ASYM = [""] * 19 + [
    "..................f.........................f.....",
    "...................EF.....................FE......",
    ".....................FRF...............FRF........",
    "........................EFfE.......EfFE...........",
    "...........................EF..FE.................",
    "............................EFFE..................",
    ".............................RR...................",
    ".............................FE...................",
    ".............................fE...................",
]
def brute_det():
    h = [r.ljust(24, '.') for r in BRUTE_DET_HALF]
    return overlay48([r + r[::-1] for r in h], BRUTE_DET_ASYM)
def overlay48(base, top):
    out = []
    for i in range(max(len(base), len(top))):
        a = (base[i] if i < len(base) else '').ljust(48, '.')
        t = (top[i] if i < len(top) else '').ljust(48, '.')
        out.append(''.join(tc if tc != '.' else ac for ac, tc in zip(a, t)))
    return out

# =============================== HOLLOW PRIEST ===============================
PRIEST_UP = [
    "..a...........",
    "..a..a........",
    "...aa..a......",
    "....a.a.......",
    "....aa........",
    ".....aa.QQQQQQ",
    "......aQQQQQQQ",
    ".....QQQQQQQQQ",
    ".....QQQQ#####",
    ".....QQQ#HHHHH",
    ".....QQQ#HHHHH",
    ".....QQQ#HHHHH",
    ".....QQQQ#JJJJ",
    "....QQQQQQ#JJJ",
    "...WWWQQQQQQQQ",
    "..WWWWWWQQQQQQ",
    "..WWWWWWW#BBBB",
    ".WWWWWWWW#####",
    ".WWWWWWWW#BBBB",
    ".WWWWWWW.#####",
    "WWWWWWWW..BBBB",
    "WWWWWWW#..####",
    "WWWWWW#....AAA",
    "NN#WW#.....AAA",
    "NNNC#W...WWWWW",
    ".CCC#W..WWWWWW",
]
PRIEST_LOW = [
    ".C.C#WWWWWWWWW",
    "....WWWWWWWWWW",
    "....WWWWWWwWWW",
    "....WWWWWwWWWW",
    "...WWWWWWwWWWW",
    "...WWWWWwWWWWW",
    "...WWWWWWwWWWW",
    "..WWWWWWWwWWWW",
    "..WWWWWWwWWWWW",
    "..WWWWWWwWWWWW",
    ".WWWWWWWwWWWWW",
    ".WWWWWWWWwWWWW",
    ".WW.WWW.WWW.WW",
    ".W...W...W...W",
]
PRIEST_DET_HALF = [
    "", "", "", "", "", "", "", "",
    "..............",
    "..........qq..",
    "..........PQ..",
    "..........pP..",
    "...........ow.",
    "............iw",
]
PRIEST_DET_ASYM = [""] * 16 + [
    "..............pP..............",
    ".............pPQp.............",
    "..............Pp..............",
    "..............p...............",
]
def priest_det():
    h = [r.ljust(14, '.') for r in PRIEST_DET_HALF]
    base = [r + r[::-1] for r in h]
    out = []
    for i in range(max(len(base), len(PRIEST_DET_ASYM))):
        a = (base[i] if i < len(base) else '').ljust(28, '.')
        t = (PRIEST_DET_ASYM[i] if i < len(PRIEST_DET_ASYM) else '').ljust(28, '.')
        out.append(''.join(tc if tc != '.' else ac for ac, tc in zip(a, t)))
    return out

# =============================== IMP v2 (grid-drawn) ===============================
def imp_half(pose='idle', bob=0, wing=0):
    g = OGrid0(16, 34)
    B = bob
    # wings behind: bat membrane spread up/out
    wy = -wing
    g.poly('#', [(9, 13 + B), (2, 3 + wy), (0, 6 + wy), (1, 17 + B), (5, 15 + B), (6, 20 + B)])
    g.poly('X', [(9, 14 + B), (2, 5 + wy), (1, 7 + wy), (2, 16 + B), (5, 14 + B), (6, 19 + B)])
    g.line('x', (9, 13 + B), (2, 4 + wy)); g.line('x', (5, 9 + wy * 0.5 + B), (3, 15 + B))
    # tail curling to the side
    g.cap('#', (11, 23 + B), (4, 27), 1.8, 1.3); g.cap('T', (11, 23 + B), (4, 27), 1.0, 0.6)
    g.cap('#', (4, 27), (2, 23), 1.3, 1.0); g.cap('T', (4, 27), (2, 23), 0.7, 0.5)
    g.poly('C', [(1, 21), (3, 22), (2, 24)])
    # legs (crouched, knees out)
    g.cap('#', (13, 22 + B), (9, 26), 2.8, 2.3); g.cap('T', (13, 22 + B), (9, 26), 2.0, 1.6)
    g.cap('#', (9, 26), (10, 31), 2.1, 1.6); g.cap('S', (9, 26), (10, 31), 1.4, 1.0)
    g.poly('#', [(6, 30), (12, 30), (12, 33), (5, 33)]); g.poly('O', [(7, 31), (12, 31), (12, 32), (6, 32)])
    # torso: lean, ribbed
    g.poly('#', [(10, 12 + B), (16, 12 + B), (16, 24 + B), (12, 24 + B)])
    g.poly('P', [(11, 13 + B), (16, 13 + B), (16, 16 + B), (11, 16 + B)])
    g.poly('B', [(12, 17 + B), (16, 17 + B), (16, 18 + B), (12, 18 + B)])
    g.poly('B', [(12, 19 + B), (16, 19 + B), (16, 20 + B), (12, 20 + B)])
    g.poly('A', [(13, 21 + B), (16, 21 + B), (16, 23 + B), (13, 23 + B)])
    # arms: long, knuckles near the ground
    if pose == 'leap':
        g.cap('#', (10, 14 + B), (4, 9 + B), 2.2, 1.8); g.cap('U', (10, 14 + B), (4, 9 + B), 1.4, 1.1)
        g.cap('#', (4, 9 + B), (3, 2 + B), 1.8, 1.4); g.cap('F', (4, 9 + B), (3, 2 + B), 1.1, 0.8)
        for i in range(3): g.line('C', (3, 2 + B), (1 + i, -1 + B))
    else:
        g.cap('#', (10, 14 + B), (7, 20 + B), 2.2, 1.8); g.cap('U', (10, 14 + B), (7, 20 + B), 1.4, 1.1)
        g.cap('#', (7, 20 + B), (6, 27), 1.8, 1.4); g.cap('F', (7, 20 + B), (6, 27), 1.1, 0.8)
        for i in range(3): g.line('C', (6, 27), (4 + i, 30))
    # head: big ears, horns
    g.ell('#', (16, 8 + B), 6.2, 5.4); g.ell('H', (16, 8 + B), 5.2, 4.4)
    g.poly('#', [(11, 6 + B), (5, 3 + B), (11, 9 + B)]); g.poly('h', [(11, 6 + B), (7, 4 + B), (11, 8 + B)])   # ear
    g.cap('h', (13, 4 + B), (11, -2 + B), 1.2, 0.4)
    g.poly('J', [(12, 11 + B), (16, 11 + B), (16, 13 + B), (13, 13 + B)])
    return g

class OGrid0(Grid):
    OY = 4
    def set(self, x, y, ch): Grid.set(self, x, y + self.OY, ch)

def imp(pose='idle', bob=0, wing=0):
    g = imp_half(pose, bob, wing)
    half = g.rows(); rows = [r + r[::-1] for r in half]
    H = len(rows)
    d = [['.'] * 32 for _ in range(H)]
    def P(x, y, c):
        y += 4 + bob
        for xx in (x, 31 - x):
            if 0 <= y < H: d[y][xx] = c
    for (x, y, c) in ((13, 6, 'o'), (14, 7, 'o'), (13, 7, 'R'), (14, 8, 'F'), (13, 8, 'E'), (12, 5, 'u'),
                      (12, 11, 'o'), (13, 11, 'w'), (14, 11, 'k'), (15, 11, 'w'), (13, 12, 'j'), (14, 12, 'k'), (15, 12, 'j'), (14, 13, 'w')):
        P(x, y, c)
    return render(rows, MATS, [''.join(r) for r in d], DL, gap='k0', global_bias=lambda x, y: -0.1 - y / H * 0.2)

# =============================== PRIEST v2 (grid-drawn) ===============================
def priest_half(pose='idle', bob=0, sway=0):
    g = OGrid0(16, 54)
    B = bob
    # antlers
    for (base, pts) in (((11, 4 + B), [(8, -2 + B), (5, -5 + B)]), ((9, 0 + B), [(6, 0 + B)]), ((7, -3 + B), [(7, -7 + B)])):
        prev = base
        for p in pts:
            g.cap('a', prev, p, 0.9, 0.6); prev = p
    # robe body: bell with tattered hem
    S = sway
    g.poly('#', [(8, 14 + B), (16, 12 + B), (16, 50), (14, 48 + S), (11, 50 + S), (8, 47 + S), (5, 49 + S), (3, 46 + S), (6, 30)])
    g.poly('W', [(9, 15 + B), (16, 13 + B), (16, 49), (14, 47 + S), (11, 49 + S), (8, 46 + S), (5, 48 + S), (4, 45 + S), (7, 30)])
    g.line('w', (12, 26 + B), (10, 46 + S)); g.line('w', (14, 28 + B), (14, 47))
    # rib-cage visible in the robe opening
    g.poly('#', [(13, 16 + B), (16, 16 + B), (16, 25 + B), (14, 25 + B)])
    for yy in (17, 19, 21, 23): g.poly('B', [(14, yy + B), (16, yy + B), (16, yy + 1 + B), (14, yy + 1 + B)])
    # sleeves + bony hands
    if pose == 'cast':
        g.cap('#', (9, 17 + B), (4, 9 + B), 3.6, 3.2); g.cap('W', (9, 17 + B), (4, 9 + B), 2.8, 2.4)
        g.poly('C', [(2, 5 + B), (5, 6 + B), (4, 8 + B), (2, 8 + B)]); g.line('C', (2, 5 + B), (1, 3 + B)); g.line('C', (4, 5 + B), (4, 3 + B))
    else:
        g.cap('#', (9, 17 + B), (5, 30 + B), 3.6, 3.4); g.cap('W', (9, 17 + B), (5, 30 + B), 2.8, 2.6)
        g.cap('#', (4, 30 + B), (6, 30 + B), 3.6, 3.6); g.cap('r', (4, 30 + B), (6, 30 + B), 2.4, 2.4)
        g.poly('C', [(4, 32 + B), (7, 32 + B), (6, 35 + B), (4, 35 + B)]); g.line('C', (4, 35 + B), (3, 37 + B)); g.line('C', (6, 35 + B), (6, 37 + B))
    # hood with dark face opening
    g.poly('#', [(8, 2 + B), (16, -1 + B), (16, 16 + B), (7, 16 + B), (6, 8 + B)])
    g.poly('Q', [(9, 3 + B), (16, 0 + B), (16, 15 + B), (8, 15 + B), (7, 8 + B)])
    g.poly('#', [(11, 5 + B), (16, 4 + B), (16, 14 + B), (12, 14 + B), (11, 10 + B)])
    g.poly('H', [(12, 6 + B), (16, 5 + B), (16, 13 + B), (13, 13 + B), (12, 10 + B)])
    return g

def priest(pose='idle', bob=0, sway=0, orb=0):
    g = priest_half(pose, bob, sway)
    half = g.rows(); rows = [r + r[::-1] for r in half]
    H = len(rows)
    d = [['.'] * 32 for _ in range(H)]
    def P(x, y, c, mirror=True):
        y += 4 + bob
        for xx in ((x, 31 - x) if mirror else (x,)):
            if 0 <= y < H and 0 <= xx < 32: d[y][xx] = c
    for (x, y, c) in ((13, 8, 'o'), (14, 8, 'Q'), (14, 9, 'P'), (13, 9, 'p'), (14, 11, 'o'), (15, 12, 'W'), (14, 12, 'v')):
        P(x, y, c)
    for (x, y, c) in ((15, 18, 'p'), (16, 19, 'P'), (15, 20, 'Q'), (16, 21, 'P'), (15, 22, 'p')):
        P(x, y, c, False)
    if orb:
        cx, cy = 3, 3
        for yy in range(-orb - 1, orb + 2):
            for xx in range(-orb - 1, orb + 2):
                dd = math.hypot(xx, yy)
                k = 'Q' if dd < orb * 0.6 else 'P' if dd <= orb + 0.4 else 'p' if dd <= orb + 1.2 else None
                if k:
                    for X in (cx + xx, 31 - (cx + xx)):
                        Y = cy + yy + 4 + bob
                        if 0 <= Y < H and 0 <= X < 32: d[Y][X] = k
    return render(rows, MATS, [''.join(r) for r in d], DL, gap='k0', global_bias=lambda x, y: -0.1 - y / H * 0.2)

# =============================== THE ASHEN SOVEREIGN ===============================
from rig import Grid
class OGrid(Grid):
    OY = 18
    def set(self, x, y, ch):
        Grid.set(self, x, y + self.OY, ch)

def sovereign_half(pose='idle', bob=0):
    """draw the LEFT half (32 wide) with shape commands, then mirror"""
    g = OGrid(32, 84 + 18)
    B = bob
    # mantle behind everything (wide, tattered)
    g.poly('M', [(14, 17 + B), (31, 17 + B), (31, 80), (26, 78), (22, 82), (17, 77), (12, 81), (8, 76), (3, 80), (4, 50), (7, 26 + B)])
    g.poly('r', [(17, 30 + B), (31, 30 + B), (31, 76), (27, 74), (23, 77), (19, 73)])
    # legs (iron greaves) behind the sword
    g.poly('#', [(17, 52), (29, 52), (28, 76), (18, 76)])
    g.poly('I', [(18, 53), (28, 53), (27, 63), (19, 63)])
    g.ell('#', (23, 65), 5, 3)
    g.ell('Y', (23, 65), 4, 2.4)
    g.poly('I', [(19, 67), (27, 67), (26, 75), (20, 75)])
    g.poly('#', [(15, 75), (28, 75), (28, 80), (14, 80)])
    g.poly('I', [(16, 76), (27, 76), (27, 79), (15, 79)])
    # torso: breastplate + abdomen
    g.poly('#', [(17, 18 + B), (32, 18 + B), (32, 52), (19, 52), (17, 40 + B)])
    g.poly('I', [(19, 20 + B), (31, 20 + B), (31, 36 + B), (21, 36 + B), (19, 30 + B)])
    g.poly('A', [(21, 38 + B), (31, 38 + B), (31, 46), (22, 46)])
    # pauldrons (big, layered iron)
    g.ell('#', (13, 23 + B), 9, 6.5)
    g.ell('I', (13, 22 + B), 8, 5.2)
    g.poly('#', [(5, 27 + B), (20, 27 + B), (20, 29 + B), (5, 29 + B)])
    g.poly('I', [(6, 29 + B), (19, 29 + B), (18, 32 + B), (7, 32 + B)])
    # horns on pauldron
    g.cap('h', (8, 19 + B), (5, 12 + B), 1.3, 0.5)
    g.cap('h', (12, 18 + B), (11, 11 + B), 1.2, 0.4)
    # arms
    if pose == 'raise':
        g.cap('#', (11, 30 + B), (13, 14), 4.3, 3.8)
        g.cap('U', (11, 30 + B), (13, 14), 3.3, 2.8)
        g.cap('#', (13, 14), (24, 4), 3.8, 3.3)
        g.cap('F', (13, 14), (24, 4), 2.8, 2.4)
        g.ell('#', (27, 3), 5, 4); g.ell('Y', (27, 3), 4, 3)
    else:
        g.cap('#', (11, 31 + B), (12, 41 + B), 4.3, 3.8)
        g.cap('U', (11, 31 + B), (12, 41 + B), 3.3, 2.8)
        g.cap('#', (12, 41 + B), (23, 47), 3.8, 3.4)
        g.cap('F', (12, 41 + B), (23, 47), 2.8, 2.5)
        g.ell('#', (27, 46), 5, 4.5); g.ell('Y', (27, 46), 4, 3.5)
    # neck + head (skull-like, long face)
    g.poly('N', [(26, 15 + B), (32, 15 + B), (32, 19 + B), (27, 19 + B)])
    g.poly('#', [(22, 4 + B), (32, 4 + B), (32, 17 + B), (28, 17 + B), (23, 12 + B)])
    g.poly('H', [(23, 5 + B), (32, 5 + B), (32, 12 + B), (24, 11 + B)])
    g.poly('J', [(25, 13 + B), (32, 13 + B), (32, 16 + B), (28, 16 + B)])
    # crown: gold band + great horns sweeping out and up
    g.poly('#', [(21, 1 + B), (32, 1 + B), (32, 5 + B), (22, 5 + B)])
    g.poly('g', [(22, 2 + B), (32, 2 + B), (32, 4 + B), (22, 4 + B)])
    for (x, h) in ((24, 5), (28, 7), (31, 9)):
        g.line('g', (x, 1 + B), (x, 1 + B - h)); g.line('g', (x - 1, 1 + B), (x - 1, 2 + B - h * 0.6))
    g.cap('h', (22, 3 + B), (14, -2 + B), 1.8, 1.4)
    g.cap('h', (14, -2 + B), (10, -10 + B), 1.4, 0.9)
    g.cap('h', (10, -10 + B), (12, -16 + B), 0.9, 0.4)
    return g

def sovereign_sword(g, pose):
    if pose == 'raise':
        g.poly('#', [(27, -18), (32, -18), (32, 4), (27, 4)])
        g.poly('b', [(28, -17), (32, -17), (32, 3), (28, 3)])
        g.poly('#', [(18, 3), (32, 3), (32, 7), (18, 7)])
        g.poly('g', [(19, 4), (32, 4), (32, 6), (19, 6)])
        return
    # greatsword planted point-down at centre (cols 28..31 of the half -> 8 px blade)
    g.poly('#', [(27, 48), (32, 48), (32, 84), (30, 84)])
    g.poly('b', [(28, 50), (32, 50), (32, 83), (31, 83)])
    g.poly('#', [(16, 47), (32, 47), (32, 51), (16, 51)])
    g.poly('g', [(17, 48), (32, 48), (32, 50), (17, 50)])   # crossguard
    g.ell('#', (31, 41), 3.4, 3.4); g.ell('g', (31, 41), 2.4, 2.4)  # pommel

def sovereign(pose='idle', bob=0):
    g = sovereign_half(pose, bob)
    sovereign_sword(g, pose)
    half = g.rows()
    rows = [r + r[::-1] for r in half]
    # pad top for horns (they extend to negative y in the half drawing, so shift everything down)
    H = len(rows)
    det = ['.' * 64 for _ in range(H)]
    d = [list(r) for r in det]
    def P(x, y, c):
        y += 18
        for xx in (x, 63 - x):
            if 0 <= y < H: d[y][xx] = c
    yb = bob
    # eyes, brow, maw (mirrored)
    for (x, y, c) in ((26, 7, 'o'), (27, 7, 'o'), (28, 8, 'o'), (27, 8, 'R'), (28, 9, 'F'), (27, 9, 'E'), (29, 9, 'o'), (25, 6, 'u'), (26, 6, 'u'),
                      (27, 13, 'w'), (28, 13, 'k'), (29, 13, 'w'), (30, 13, 'k'), (31, 13, 'w'), (28, 14, 'j'), (29, 14, 'k'), (30, 14, 'j'), (31, 14, 'k'),
                      (29, 15, 'w'), (31, 15, 'i'), (24, 3, 'R'), (28, 3, 'R'), (31, 3, 'R')):
        P(x, y + yb, c)
    # molten core cracked into the breastplate (asymmetric)
    for (x, y, c) in ((31, 25, 'R'), (32, 25, 'R'), (31, 26, 'F'), (32, 26, 'F'), (30, 24, 'E'), (33, 27, 'E'), (29, 23, 'f'), (34, 28, 'f'),
                      (28, 22, 'f'), (33, 24, 'E'), (35, 23, 'f'), (30, 28, 'E'), (29, 30, 'f'), (32, 29, 'E'), (32, 31, 'f')):
        if 0 <= y + yb + 18 < H: d[y + yb + 18][x] = c
    if pose != 'raise':
        for y in range(70, 100, 3): d[y][31] = 'E' if y % 2 else 'f'   # heat along the fuller
    det = [''.join(r) for r in d]
    return render(rows, MATS, det, DL, gap='k0', global_bias=lambda x, y: -0.1 - y / H * 0.2)

if __name__ == '__main__' and len(sys.argv) > 2 and sys.argv[2] == 'boss':
    sheet([[sovereign(), sovereign('raise'), imp(), imp('leap', -2, 3), priest(), priest('cast', orb=2)]], scale=5, small=2).save(sys.argv[1])
    sys.exit()

if __name__ == '__main__' and len(sys.argv) > 2 and sys.argv[2] == 'roster':
    imp = build(IMP_UP, IMP_LOW, imp_det(), 28)
    brute = build(BRUTE_UP, BRUTE_LOW, brute_det(), 48)
    priest = build(PRIEST_UP, PRIEST_LOW, priest_det(), 28)
    sheet([[husk(), imp, brute, priest]], scale=6, small=2).save(sys.argv[1])
    sys.exit()
if __name__ == '__main__':
    sheet([[husk()]], scale=10).save(sys.argv[1])
