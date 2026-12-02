"""Environment props at the 24px-tile scale. Exported to src/sprites/gen_props.js"""
import sys, os, math, random
from rig import Grid, fk
from plate import render
from sk import RAMPS, sheet, export_js, ROOT, Spr

RAMPS['stone'] = ['t0', 't1', 't2', 't3', 't4', 't5']
RAMPS['iron'] = ['k1', 's0', 's1', 's2', 's3']
RAMPS['wood'] = ['k1', 'l0', 'l1', 'l2', 'l3']
RAMPS['deadwood'] = ['k0', 'k1', 'k2', 'k3', 'a3']
RAMPS['bone'] = ['b0', 'b1', 'b2', 'b3']
RAMPS['cloth'] = ['r0', 'r1', 'r2', 'r3', 'r4']
RAMPS['rag'] = ['k1', 'l0', 'l1', 'a3']
RAMPS['brass'] = ['g0', 'g1', 'g2', 'g3']
RAMPS['thorn'] = ['k0', 'c0', 'c1', 'd3', 'c2']
RAMPS['coal'] = ['k0', 'e0', 'e1', 'e2']

M = {
    'S': dict(ramp='stone', kind='cyl', base=-0.05, bevel=0.3),
    's': dict(ramp='stone', kind='flat', base=-0.1, bevel=0.35),
    'Q': dict(ramp='stone', kind='round', base=-0.05, bevel=0.3),
    'I': dict(ramp='iron', kind='cyl', base=0.0, bevel=0.3),
    'i': dict(ramp='iron', kind='hcyl', base=0.0, bevel=0.3),
    'W': dict(ramp='wood', kind='flat', base=0.0, bevel=0.3),
    'w': dict(ramp='wood', kind='cyl', base=0.0, bevel=0.3),
    'T': dict(ramp='deadwood', kind='cyl', base=0.0, bevel=0.35),
    'B': dict(ramp='bone', kind='round', base=0.0, bevel=0.3),
    'b': dict(ramp='bone', kind='cyl', base=-0.1, bevel=0.3),
    'R': dict(ramp='rag', kind='cyl', base=0.0, bevel=0.25),
    'C': dict(ramp='cloth', kind='cyl', base=0.0, bevel=0.25),
    'G': dict(ramp='brass', kind='round', base=0.0, bevel=0.3),
    'H': dict(ramp='thorn', kind='cyl', base=0.05, bevel=0.35),
    'K': dict(ramp='coal', kind='flat', base=0.1, bevel=0.2),
}
GB = lambda x, y: -0.15

def put(s, x, y, k):
    x, y = int(round(x)), int(round(y))
    if 0 <= x < s.w and 0 <= y < s.h: s.k[y][x] = k

def fin(g, bias=GB, rim=True):
    s = render(g.rows(), M, None, None, outline='k0', gap='k0', global_bias=bias)
    return s

# ---------- flames (emissive) ----------
def flame(w, h, seed, scale=1.0):
    rnd = random.Random(seed * 7 + 3)
    s = Spr(w, h)
    cx = w / 2 + rnd.uniform(-0.6, 0.6)
    ph = seed * 1.7
    tongues = []
    for i in range(3):
        tongues.append((cx + rnd.uniform(-w * 0.28, w * 0.28), rnd.uniform(0.0, 0.35) * h, rnd.uniform(0.6, 1.0)))
    for y in range(h):
        t = y / (h - 1)
        sway = math.sin(t * 4 + ph) * (1 - t) * w * 0.12
        half = (w / 2 - 0.5) * (t ** 0.75) * (1.0 - 0.25 * max(0, t - 0.8) / 0.2)
        for x in range(w):
            d = abs(x + 0.5 - cx - sway)
            v = (1 - d / half) if (half > 0.3 and d < half) else 0
            v *= min(1, t * 1.6)
            for (tx, ty, st) in tongues:
                if y < ty: continue
                tt = (y - ty) / (h - ty)
                tw = 0.6 + tt * w * 0.16 * st
                dd = abs(x + 0.5 - tx - math.sin(y * 0.7 + ph) * 1.2)
                if dd < tw: v = max(v, (1 - dd / tw) * (0.35 + 0.5 * tt))
            if v <= 0.05: continue
            core = v * (0.5 + 0.6 * t)
            k = 'e4' if core > 0.7 else 'e3' if core > 0.45 else 'e2' if core > 0.25 else 'e1'
            s.k[y][x] = k
    return s

# ---------- BRAZIER ----------
def brazier():
    g = Grid(24, 30)
    # tripod legs
    for (bx, fx) in ((8, 2), (16, 22), (12, 12)):
        g.cap('I', (bx, 10), (fx, 28), 0.9, 0.8)
    g.cap('I', (6, 21), (18, 21), 0.6, 0.6)   # cross ring
    # bowl
    g.poly('I', [(1, 3), (23, 3), (20, 10), (4, 10)])
    g.poly('i', [(0, 2), (24, 2), (24, 4), (0, 4)])  # rim
    g.poly('K', [(3, 2), (21, 2), (20, 3), (4, 3)])  # coals
    s = fin(g)
    for x in (5, 9, 14, 19): put(s, x, 2, 'e1')
    for x in (7, 12, 17): put(s, x, 2, 'e2')
    for x in range(2, 22, 4): put(s, x, 6, 's2')  # rivets
    return s

def sconce():
    g = Grid(12, 20)
    g.cap('w', (6, 4), (6, 16), 1.6, 1.2)          # torch shaft
    g.poly('i', [(3, 8), (9, 8), (9, 10), (3, 10)])  # iron collar
    g.cap('I', (6, 10), (6, 19), 0.8, 0.8)          # wall bracket
    g.poly('I', [(3, 18), (9, 18), (9, 20), (3, 20)])
    g.poly('R', [(4, 2), (8, 2), (8, 5), (4, 5)])   # pitch-soaked rag head
    s = fin(g)
    put(s, 5, 2, 'e1'); put(s, 6, 2, 'e2'); put(s, 7, 3, 'e1')
    return s

# ---------- CHEST ----------
def chest(open_=False):
    g = Grid(28, 24)
    # body
    g.poly('W', [(2, 11), (26, 11), (26, 22), (2, 22)])
    if not open_:
        g.poly('w', [(2, 4), (26, 4), (26, 11), (2, 11)])   # domed lid (cyl)
    else:
        g.poly('W', [(3, 0), (25, 0), (26, 6), (2, 6)])     # lid swung back
        g.poly('s', [(3, 7), (25, 7), (25, 11), (3, 11)])   # dark interior
    for x in (5, 22):
        g.poly('I', [(x, 4 if not open_ else 0), (x + 2, 4 if not open_ else 0), (x + 2, 22), (x, 22)])
    g.poly('i', [(2, 20), (26, 20), (26, 22), (2, 22)])
    s = fin(g)
    if not open_:
        for (x, y, k) in ((13, 10, 'g1'), (14, 10, 'g2'), (13, 11, 'g2'), (14, 11, 'g3'), (13, 12, 'g1'), (14, 12, 'g1'), (13, 13, 'k0'), (14, 13, 'g0')):
            put(s, x, y, k)
        for x in range(3, 26): put(s, x, 11, 'k1')
    else:
        for x in range(4, 25):
            for y in range(8, 11): put(s, x, y, 'k1')
        for (x, y, k) in ((7, 9, 'e3'), (8, 9, 'e2'), (12, 8, 'e4'), (13, 9, 'e3'), (17, 9, 'e2'), (20, 8, 'e3'), (10, 10, 'g2'), (15, 10, 'g3'), (19, 10, 'g2')):
            put(s, x, y, k)
    return s

# ---------- GRAVES ----------
def grave(kind):
    g = Grid(20, 28)
    if kind == 0:
        g.poly('s', [(4, 8), (16, 8), (16, 26), (4, 26)])
        g.ell('s', (10, 9), 6, 5)
        g.poly('S', [(2, 24), (18, 24), (18, 28), (2, 28)])
        s = fin(g)
        for y in range(10, 19): put(s, 10, y, 't1')
        for x in range(7, 14): put(s, x, 13, 't1')
        for (x, y) in ((6, 21), (7, 22), (13, 17), (14, 18), (14, 19)): put(s, x, y, 't0')  # cracks
        for (x, y) in ((5, 25), (6, 24), (15, 25)): put(s, x, y, 'v1')  # moss
    else:
        # celtic cross, leaning
        g.poly('s', [(8, 2), (12, 2), (12, 26), (8, 26)])
        g.poly('s', [(3, 7), (17, 7), (17, 11), (3, 11)])
        g.ell('S', (10, 9), 5.5, 5.5)
        g.ell('.', (10, 9), 3.0, 3.0)
        g.poly('s', [(8, 2), (12, 2), (12, 26), (8, 26)])
        g.poly('s', [(3, 7), (17, 7), (17, 11), (3, 11)])
        g.poly('S', [(4, 23), (16, 23), (17, 28), (3, 28)])
        s = fin(g)
        for y in range(12, 22): put(s, 10, y, 't1')
    return s

# ---------- DEAD TREE ----------
def tree():
    g = Grid(44, 58)
    rnd = random.Random(4)
    base = (22, 56)
    def branch(p, a, L, r, depth):
        e = fk(p, a, L)
        g.cap('T', p, e, r, max(0.5, r * 0.6))
        if depth < 4 and r > 0.7:
            for da in (-0.5 - rnd.random() * 0.3, 0.4 + rnd.random() * 0.3):
                branch(e, a + da, L * rnd.uniform(0.55, 0.75), r * 0.62, depth + 1)
    # roots
    for (dx, a) in ((-7, -1.1), (6, 1.2), (-2, -0.3)):
        g.cap('T', (22, 52), (22 + dx, 57), 2.2, 0.8)
    branch((22, 56), math.pi + 0.05, 20, 3.6, 0)
    s = fin(g, bias=lambda x, y: -0.1)
    return s

# ---------- IMPALED CORPSE ----------
def impaled():
    g = Grid(24, 50)
    g.cap('w', (12, 49), (12, 4), 1.4, 0.9)   # stake
    # corpse slumped over the stake
    g.cap('R', (12, 22), (12, 13), 3.4, 3.0)   # torso in rags
    g.cap('b', (10, 14), (6, 22), 1.1, 0.9); g.cap('b', (6, 22), (5, 28), 0.9, 0.8)   # dangling arm
    g.cap('b', (14, 14), (18, 20), 1.1, 0.9); g.cap('b', (18, 20), (19, 27), 0.9, 0.8)
    g.cap('b', (11, 22), (9, 31), 1.2, 1.0); g.cap('b', (9, 31), (10, 38), 1.0, 0.8)    # legs
    g.cap('b', (13, 22), (15, 30), 1.2, 1.0); g.cap('b', (15, 30), (14, 37), 1.0, 0.8)
    g.poly('R', [(8, 20), (16, 20), (17, 27), (13, 25), (11, 28), (7, 26)])   # rag skirt
    g.ell('B', (13, 10), 3, 3.2)   # skull, head lolled
    g.cap('w', (12, 9), (12, 1), 1.0, 0.7)   # stake tip through
    s = fin(g)
    put(s, 12, 9, 'k0'); put(s, 14, 9, 'k0'); put(s, 13, 12, 'k1')
    for y in range(14, 46, 3): put(s, 12, y, 'x2')
    for (x, y) in ((12, 2), (12, 3), (12, 5), (11, 24), (12, 26), (12, 30), (12, 34), (13, 40), (12, 47)): put(s, x, y, 'x3')
    return s

# ---------- BROKEN PILLAR ----------
def pillar():
    g = Grid(24, 44)
    g.poly('S', [(5, 8), (19, 8), (19, 37), (5, 37)])
    # jagged broken top
    g.poly('S', [(5, 8), (7, 4), (10, 6), (13, 1), (16, 5), (19, 3), (19, 8)])
    g.poly('s', [(2, 36), (22, 36), (22, 43), (2, 43)])   # plinth
    g.poly('s', [(3, 34), (21, 34), (21, 37), (3, 37)])
    s = fin(g)
    for x in (9, 15):
        for y in range(9, 34): put(s, x, y, 't1')   # flutes
    for (x, y) in ((17, 14), (16, 15), (16, 16), (7, 26), (8, 27), (12, 20)): put(s, x, y, 't0')
    for (x, y) in ((6, 33), (5, 30), (18, 33), (19, 31), (4, 35)): put(s, x, y, 'v1')
    return s

# ---------- BARRIER (bramble) ----------
def barrier(seed):
    rnd = random.Random(seed)
    g = Grid(28, 36)
    for i in range(7):
        x0 = 3 + i * 3.6 + rnd.uniform(-1, 1)
        p = (x0, 35)
        a = math.pi + rnd.uniform(-0.45, 0.45)
        L = rnd.uniform(18, 32)
        r = rnd.uniform(2.0, 3.0)
        pts = [p]
        for j in range(4):
            a += rnd.uniform(-0.4, 0.4)
            p = fk(p, a, L / 4); pts.append(p)
        for j in range(4):
            g.cap('H', pts[j], pts[j + 1], r * (1 - j / 4.5), r * (1 - (j + 1) / 4.5))
            # thorns
            tp = pts[j + 1]
            side = 1 if j % 2 else -1
            g.line('H', tp, fk(tp, a + side * 1.6, 3))
    s = fin(g, bias=lambda x, y: 0.0)
    # emissive corruption buds
    for _ in range(9):
        x, y = rnd.randint(3, 25), rnd.randint(4, 30)
        if s.k[y][x] not in (None, 'k0'): put(s, x, y, 'c4')
    return s

# ---------- STAIRS DOWN ----------
def stairs():
    g = Grid(56, 44)
    g.poly('s', [(2, 6), (54, 6), (52, 42), (4, 42)])   # rim stones
    s = fin(g)
    # pit with descending steps
    for i in range(9):
        y0 = 9 + i * 3
        inset = 7 + i
        x0, x1 = inset, 56 - inset
        for x in range(x0, x1):
            put(s, x, y0, 't3' if i < 4 else 't2' if i < 6 else 'k2')
            put(s, x, y0 + 1, 't1' if i < 6 else 'k1')
            put(s, x, y0 + 2, 'k1' if i < 6 else 'k0')
        put(s, x0 - 1, y0, 'k0'); put(s, x1, y0, 'k0')
    for x in range(17, 39):
        for y in range(36, 40):
            put(s, x, y, 'e0' if (x + y) % 4 == 0 else 'e1' if (x + y) % 3 else 'e2')
    for x in range(22, 34): put(s, x, 38, 'e2')
    for x in range(25, 31): put(s, x, 38, 'e3')
    return s

# ---------- SHRINE ----------
def shrine():
    g = Grid(48, 56)
    g.poly('s', [(4, 40), (44, 40), (44, 55), (4, 55)])    # altar base
    g.poly('S', [(2, 36), (46, 36), (46, 41), (2, 41)])    # slab
    # hooded saint statue
    g.poly('S', [(16, 36), (32, 36), (29, 14), (19, 14)])  # robe
    g.ell('Q', (24, 11), 5, 6)                              # hood
    g.cap('S', (19, 18), (24, 24), 2.0, 1.8); g.cap('S', (29, 18), (24, 24), 2.0, 1.8)   # arms meet at hands
    g.poly('C', [(8, 41), (40, 41), (38, 50), (34, 47), (30, 51), (26, 47), (22, 51), (18, 47), (14, 51), (10, 47)])   # crimson altar cloth
    s = fin(g)
    for (x, y) in ((22, 11), (23, 12), (25, 12), (26, 11)): put(s, x, y, 't0')
    # candles
    for cx in (7, 11, 37, 41):
        h = 4 + (cx % 3)
        for y in range(36 - h, 36): put(s, cx, y, 'b2'); put(s, cx + 1, y, 'b3' if y > 36 - h else 'b2')
        put(s, cx, 36 - h - 1, 'e3'); put(s, cx + 1, 36 - h - 2, 'e4')
    # soul flame cupped in the saint's hands
    for (x, y, k) in ((24, 22, 'u3'), (23, 21, 'u2'), (24, 21, 'u3'), (25, 21, 'u2'), (24, 20, 'u3'), (24, 19, 'u2'), (23, 23, 'u1'), (25, 23, 'u1')):
        put(s, x, y, k)
    return s

def bones():
    g = Grid(20, 10)
    for (a, b) in (((2, 7), (12, 5)), ((6, 3), (16, 8)), ((9, 8), (18, 6))):
        g.cap('b', a, b, 0.9, 0.9)
        g.ell('B', a, 1.4, 1.2); g.ell('B', b, 1.4, 1.2)
    g.ell('B', (14, 4), 3.2, 2.8)
    s = fin(g)
    put(s, 13, 4, 'k0'); put(s, 15, 4, 'k0'); put(s, 14, 6, 'k1')
    return s

def skull():
    g = Grid(10, 9)
    g.ell('B', (5, 4), 3.6, 3.4)
    g.poly('B', [(3, 6), (7, 6), (7, 8), (3, 8)])
    s = fin(g)
    put(s, 3, 4, 'k0'); put(s, 6, 4, 'k0'); put(s, 4, 6, 'k1'); put(s, 5, 7, 'k1')
    return s

def build():
    return {
        'brazier': [brazier()], 'fire': [flame(18, 22, i) for i in range(4)], 'sconce': [sconce()],
        'smallFire': [flame(9, 12, 10 + i) for i in range(4)],
        'chest': [chest(False)], 'chestOpen': [chest(True)],
        'grave': [grave(0), grave(1)], 'tree': [tree()], 'impaled': [impaled()], 'pillar': [pillar()],
        'barrier': [barrier(1), barrier(2)], 'stairs': [stairs()], 'shrine': [shrine()],
        'bones': [bones()], 'skull': [skull()],
    }

if __name__ == '__main__':
    A = build()
    out = '// GENERATED by tools/sprite/props_gen.py\n' + export_js('PROPS_GEN', A, None)
    open(os.path.join(ROOT, 'src', 'sprites', 'gen_props.js'), 'w').write(out)
    rows = [A['brazier'] + A['fire'] + A['sconce'] + A['smallFire'] + A['chest'] + A['chestOpen'] + A['bones'] + A['skull'],
            A['grave'] + A['tree'] + A['impaled'] + A['pillar'] + A['barrier'] + A['stairs'] + A['shrine']]
    sheet(rows, scale=4, small=2, bg=(40, 36, 44)).save(sys.argv[1])
