"""Rigged demon sprites: HUSK, STALKER, BRUTE, PRIEST."""
import sys, math, os
from rig import Grid, fk, rimlight
from plate import render
from sk import sheet, export_js, ROOT, RAMPS

RAMPS['demon'] = ['d0', 'd1', 'd1', 'd2', 'd3', 'd4']
RAMPS['demonfar'] = ['d0', 'd0', 'd1', 'd1', 'd2', 'd3']
RAMPS['horn'] = ['k0', 'd1', 'd2', 'd3', 'b0']
RAMPS['claw'] = ['d2', 'b0', 'b0', 'b1']
RAMPS['flesh'] = ['x0', 'x1', 'x2', 'x3']

DMATS = {
    'B': dict(ramp='demon', kind='round', base=-0.05, bevel=0.35),
    'A': dict(ramp='demon', kind='cyl', base=-0.1, bevel=0.3),
    'P': dict(ramp='demon', kind='round', base=-0.15, bevel=0.3),
    'H': dict(ramp='demon', kind='round', base=0.0, bevel=0.35),
    'J': dict(ramp='demon', kind='round', base=-0.15, bevel=0.3),
    'N': dict(ramp='demon', kind='cyl', base=0.08, bevel=0.35),
    'n': dict(ramp='demonfar', kind='cyl', base=-0.1, bevel=0.2),
    'L': dict(ramp='demon', kind='cyl', base=0.04, bevel=0.35),
    'l': dict(ramp='demonfar', kind='cyl', base=-0.1, bevel=0.2),
    'S': dict(ramp='demon', kind='round', base=0.05, bevel=0.35),   # shoulder knot / muscle
    'h': dict(ramp='horn', kind='cyl', base=0.0, bevel=0.3),
    'C': dict(ramp='claw', kind='flat', base=0.0, bevel=0.2),
    'R': dict(ramp='robe', kind='cyl', base=0.0, bevel=0.2),
    'r': dict(ramp='robe', kind='cyl', base=-0.2, bevel=0.15),
}
DL = {}

def put(s, x, y, k):
    x, y = int(round(x)), int(round(y))
    if 0 <= x < s.w and 0 <= y < s.h and s.k[y][x] is not None: s.k[y][x] = k
def put_force(s, x, y, k):
    x, y = int(round(x)), int(round(y))
    if 0 <= x < s.w and 0 <= y < s.h: s.k[y][x] = k

def claws(g, wrist, a, n=3, L=4.5, spread=0.35, ch='C'):
    for i in range(n):
        aa = a + (i - (n - 1) / 2) * spread
        p1 = fk(wrist, aa, L * 0.6)
        p2 = fk(p1, aa + 0.5, L * 0.5)
        g.line(ch, wrist, p1); g.line(ch, p1, p2)

def finish(s, rim=True):
    s.outline('k0')
    if rim:
        rimlight(s, 'd4', dirs=((0, -1),), only={'d1', 'd2', 'd3'})
        rimlight(s, 'c1', dirs=((-1, 0),), only={'d1', 'd2'})
        # oily violet sheen on the very top-most rim pixels
        for y in range(s.h):
            for x in range(s.w):
                if s.k[y][x] == 'd4' and y > 0 and s.k[y-1][x] in (None, 'k0') and (x + y) % 3 == 0: s.k[y][x] = 'c2'
    return s

# =============================== HUSK ===============================
RAMPS['rag'] = ['k1', 'l0', 'l1', 'k3']
DMATS['T'] = dict(ramp='rag', kind='cyl', base=-0.05, bevel=0.2)

def husk(p):
    W, H = 40, 52
    g = Grid(W, H)
    bob = p.get('bob', 0)
    P = (18 + p.get('px', 0), 29 + bob)
    lean = p.get('lean', 0.28)
    C = (P[0] + math.sin(lean) * 8.6, P[1] - math.cos(lean) * 8.6)
    S = (C[0] + math.sin(lean) * 3.6, C[1] - math.cos(lean) * 3.6)
    hd = p.get('head', (0, 0))
    Hc = (S[0] + 2.2 + math.sin(lean) * 3 + hd[0], S[1] - 5.2 + hd[1])
    tw = p.get('twist', 0)

    def leg(hip, a, near):
        ch = 'L' if near else 'l'
        knee = fk(hip, a[0], 9.2); ank = fk(knee, a[1], 9.0)
        toe = (ank[0] + 3.6 * math.cos(a[2]), ank[1] + 3.6 * math.sin(a[2]) * 0.4)
        g.cap(ch, hip, knee, 2.2, 1.5, border=near)
        g.cap(ch, knee, ank, 1.4, 1.0, border=near)
        g.cap(ch, ank, toe, 1.1, 0.7, border=near)
        return toe
    def arm(sh, a, near):
        ch = 'N' if near else 'n'
        el = fk(sh, a[0], 8.6); wr = fk(el, a[1], 8.6)
        g.cap(ch, sh, el, 1.8, 1.3, border=near)
        g.cap(ch, el, wr, 1.3, 0.9, border=near)
        # long fingers ending in pale talons
        L = p.get('clawL', 5.0)
        for i in range(3):
            aa = a[2] + (i - 1) * 0.3
            f1 = fk(wr, aa, L * 0.55); f2 = fk(f1, aa + 0.45 * (1 if a[2] < 2 else -1), L * 0.5)
            g.line(ch, wr, f1); g.line('C', f1, f2)
        return el, wr

    fa = p.get('farArm', (-0.12, 0.08, 0.15)); na = p.get('nearArm', (0.12, 0.22, 0.3))
    fl = p.get('farLeg', (-0.08, 0.06, 0.0)); nl = p.get('nearLeg', (0.16, -0.02, 0.0))
    arm((S[0] - 2.6, S[1] + 0.8), fa, False)
    leg((P[0] - 1.2, P[1]), fl, False)
    # torso: ribcage, gaunt waist, pelvis
    g.ell('P', (P[0], P[1] - 0.3), 3.3, 2.4)
    g.cap('A', P, C, 1.9, 2.6)
    g.ell('B', (C[0] + 0.3, C[1] - 0.6), 4.0, 4.4, rot=-lean)
    # rags hanging from the hips
    g.poly('T', [(P[0] - 3.6, P[1] - 1.5), (P[0] + 3.8, P[1] - 1.5), (P[0] + 4.2 + tw, P[1] + 6), (P[0] + 2, P[1] + 4.5), (P[0] + 0.5 + tw, P[1] + 7.5), (P[0] - 1.5, P[1] + 4.6), (P[0] - 3.8 + tw, P[1] + 6.5)])
    leg((P[0] + 0.8, P[1] + 0.4), nl, True)
    # bony shoulders
    g.ell('S', (S[0] - 0.8, S[1] + 0.8), 3.6, 2.2, rot=-0.15)
    # neck + skull
    g.cap('A', (S[0] + 0.2, S[1] + 0.5), (Hc[0] - 0.8, Hc[1] + 2.5), 1.5, 1.3)
    g.ell('H', Hc, 3.0, 3.5, rot=0.15)
    jo = p.get('jaw', 0.0)
    g.poly('J', [(Hc[0] - 1.0, Hc[1] + 1.4), (Hc[0] + 3.0, Hc[1] + 1.2), (Hc[0] + 2.8, Hc[1] + 3.6 + jo), (Hc[0] + 0.5, Hc[1] + 4.2 + jo * 0.6), (Hc[0] - 1.2, Hc[1] + 3.0)])
    # crown of small horns along the back of the skull
    for (ox, oy, a, L) in ((-0.5, -3.0, -2.6, 3.2), (-2.0, -2.2, -2.2, 3.6), (-2.8, -0.6, -1.8, 2.8)):
        b = (Hc[0] + ox, Hc[1] + oy); t = fk(b, a, L)
        g.cap('h', b, t, 0.9, 0.4)
    el, wr = arm((S[0] + 0.6, S[1] + 1.0), na, True)

    s = render(g.rows(), DMATS, None, None, outline=None, gap='k0', global_bias=lambda x, y: -0.05 - y / H * 0.3)
    finish(s)
    # ---- details ----
    ex, ey = Hc[0] + 1.3, Hc[1] - 0.2
    put(s, ex, ey, 'e4'); put(s, ex + 1, ey, 'e3'); put(s, ex - 1, ey, 'k0'); put(s, ex, ey - 1, 'k0'); put(s, ex + 1, ey - 1, 'k0')
    put(s, ex, ey + 1, 'e1')
    # mouth: dark gash with teeth
    my = Hc[1] + 2.4 + jo * 0.5
    for i in range(3): put(s, Hc[0] + 0.3 + i, my, 'x1' if jo > 0.4 else 'k0')
    put(s, Hc[0] + 0.8, my - 1, 'b2'); put(s, Hc[0] + 2.2, my - 1, 'b1')
    if jo > 0.4: put(s, Hc[0] + 1.5, my + 1, 'b1')
    # ember crack down the sternum (emissive)
    cx, cy = C[0] + 1.6, C[1] - 2.6
    for (dx, dy, k) in ((0, 0, 'e1'), (0, 1, 'e2'), (1, 2, 'e3'), (0, 3, 'e2'), (1, 4, 'e1'), (-1, 2, 'e1')):
        put(s, cx + dx, cy + dy, k)
    # ribs
    for i in range(3):
        rx, ry = C[0] - 2.2, C[1] - 1.5 + i * 1.7
        put(s, rx, ry, 'd3'); put(s, rx + 1, ry + 0.3, 'd1')
    return s

def husk_set():
    idle = [husk({'jaw': 0.2}), husk({'jaw': 0.25, 'nearArm': (0.14, 0.24, 0.32)}),
            husk({'bob': 1, 'jaw': 0.5, 'lean': 0.31, 'nearArm': (0.16, 0.26, 0.34), 'farArm': (-0.1, 0.1, 0.17)}),
            husk({'bob': 1, 'jaw': 0.3, 'lean': 0.3})]
    walk = []
    for i in range(6):
        ph = i / 6 * math.tau
        sw = math.sin(ph); cw = math.cos(ph)
        nl = (0.05 + sw * 0.42, -0.05 + min(0, sw) * 0.7, 0.0)
        fl = (0.05 - sw * 0.42, -0.05 + min(0, -sw) * 0.7, 0.0)
        walk.append(husk({'bob': 1 if abs(cw) > 0.7 else 0, 'nearLeg': nl, 'farLeg': fl,
                          'nearArm': (0.12 - sw * 0.35, 0.25 - sw * 0.1, 0.35), 'farArm': (-0.1 + sw * 0.3, 0.15, 0.2),
                          'jaw': 0.3 + 0.3 * abs(sw), 'lean': 0.34, 'twist': sw * 0.8, 'head': (0, abs(cw) * 0.6)}))
    attack = [
        husk({'lean': 0.05, 'bob': -1, 'jaw': 1.0, 'nearArm': (2.9, 2.3, 1.9), 'farArm': (-0.5, -0.2, 0.1),
              'nearLeg': (0.25, -0.05, 0), 'farLeg': (-0.3, 0.05, 0), 'head': (-1, 0)}),
        husk({'lean': -0.05, 'bob': -1, 'jaw': 1.4, 'nearArm': (3.05, 2.5, 2.1), 'farArm': (-0.6, -0.3, 0.1),
              'nearLeg': (0.3, -0.05, 0), 'farLeg': (-0.35, 0.05, 0), 'head': (-1, 0)}),
        husk({'lean': 0.75, 'bob': 2, 'px': 3, 'jaw': 1.4, 'nearArm': (1.35, 1.0, 0.8), 'farArm': (0.7, 0.5, 0.5),
              'nearLeg': (0.65, -0.1, 0), 'farLeg': (-0.5, -0.4, 0), 'head': (1, 1), 'clawL': 6.0, 'twist': 1.5}),
        husk({'lean': 0.62, 'bob': 2, 'px': 3, 'jaw': 0.8, 'nearArm': (0.75, 0.35, 0.3), 'farArm': (0.5, 0.3, 0.3),
              'nearLeg': (0.6, -0.12, 0), 'farLeg': (-0.45, -0.35, 0), 'head': (1, 1), 'twist': 1.0}),
    ]
    hurt = [husk({'lean': -0.1, 'px': -2, 'jaw': 1.5, 'head': (-2, 0), 'nearArm': (-0.5, -0.2, -0.2), 'farArm': (-0.7, -0.4, -0.2),
                  'nearLeg': (0.3, 0.0, 0), 'farLeg': (-0.15, 0.05, 0), 'twist': -1})]
    return {'idle': idle, 'walk': walk, 'attack': attack, 'hurt': hurt}

# =============================== STALKER ===============================
def stalker(p):
    W, H = 56, 36
    g = Grid(W, H)
    bob = p.get('bob', 0)
    hip = (17 + p.get('px', 0), 18 + bob + p.get('hipy', 0))
    ch_ = (31 + p.get('px', 0), 19 + bob + p.get('chy', 0))
    head = (ch_[0] + 9 + p.get('hx', 0), ch_[1] + 0.5 + p.get('hy', 0))
    def limb(base, knee, foot, near, ch):
        c = ch if near else ch.lower()
        g.cap(c, base, knee, 1.8, 1.3, border=near)
        g.cap(c, knee, foot, 1.3, 0.8, border=near)
        g.line('C', foot, (foot[0] + 1.5, foot[1] + 0.5))
    L = p.get('limbs')  # list of 4 (knee, foot) offsets: far-hind, far-fore, near-hind, near-fore
    fh, ff, nh, nf = L
    limb(hip, (hip[0] + fh[0][0], hip[1] + fh[0][1]), (hip[0] + fh[1][0], hip[1] + fh[1][1]), False, 'L')
    limb(ch_, (ch_[0] + ff[0][0], ch_[1] + ff[0][1]), (ch_[0] + ff[1][0], ch_[1] + ff[1][1]), False, 'N')
    # spine: arched back
    g.cap('A', hip, ch_, 2.2, 3.0)
    g.ell('B', (ch_[0] - 2, ch_[1] - 1.5), 5.0, 3.6, rot=0.2)
    g.ell('P', hip, 3.2, 2.8)
    # vertebrae spikes along the back
    for i in range(5):
        t = i / 4; bx = hip[0] + (ch_[0] - hip[0]) * t - 1; by = hip[1] - 3.2 - math.sin(t * math.pi) * 1.2
        g.cap('h', (bx, by + 1), (bx - 1.2, by - 1.6 - (i % 2)), 0.8, 0.3)
    limb(hip, (hip[0] + nh[0][0], hip[1] + nh[0][1]), (hip[0] + nh[1][0], hip[1] + nh[1][1]), True, 'L')
    g.cap('A', (ch_[0] + 2, ch_[1] - 1), (head[0] - 2, head[1]), 1.8, 1.5)
    g.ell('H', head, 3.6, 2.6, rot=0.3)
    jo = p.get('jaw', 0.5)
    g.poly('J', [(head[0] - 1, head[1] + 1), (head[0] + 4.2, head[1] + 1.8 + jo), (head[0] + 3, head[1] + 3.2 + jo * 1.5), (head[0] - 1.5, head[1] + 2.6)])
    limb(ch_, (ch_[0] + nf[0][0], ch_[1] + nf[0][1]), (ch_[0] + nf[1][0], ch_[1] + nf[1][1]), True, 'N')
    sp = render(g.rows(), DMATS, None, None, outline=None, gap='k0', global_bias=lambda x, y: -0.05 - y / H * 0.2)
    finish(sp)
    ex, ey = head[0] + 1.6, head[1] - 0.6
    put(sp, ex, ey, 'e4'); put(sp, ex + 1, ey, 'e3'); put(sp, ex - 1, ey + 0.5, 'e2'); put(sp, ex - 2.5, ey + 0.4, 'e3')
    for i in range(4): put(sp, head[0] + 0.5 + i, head[1] + 2.0 + jo * (0.5 + i * 0.3), 'x2' if i % 2 else 'b1')
    for (dx, dy, k) in ((0, 0, 'e2'), (1, 0, 'e3'), (2, 1, 'e2'), (-1, 1, 'e1')):
        put(sp, ch_[0] - 3 + dx, ch_[1] - 1 + dy, k)
    return sp

def stalker_set():
    run = []
    for i in range(4):
        ph = i / 4 * math.tau
        a = math.sin(ph); b = -a
        la, lb = max(0, math.cos(ph)) * 3, max(0, -math.cos(ph)) * 3
        limbs = [
            ((-8 + a * 2, -7), (-12 + a * 5, 14 - la)),   # far hind
            ((7 + b * 2, -8), (11 + b * 5, 14 - lb)),     # far fore
            ((-7 + b * 2, -6), (-10 + b * 5, 15 - lb)),   # near hind
            ((8 + a * 2, -7), (13 + a * 5, 15 - la)),     # near fore
        ]
        run.append(stalker({'limbs': limbs, 'bob': 1 if i % 2 else 0, 'jaw': 0.6 + 0.4 * abs(a)}))
    crouch = stalker({'limbs': [((-9, -4), (-12, 13)), ((7, -5), (9, 13)), ((-8, -3), (-10, 14)), ((8, -4), (11, 14))], 'bob': 3, 'jaw': 1.4, 'hy': 1})
    leap = stalker({'limbs': [((-7, 1), (-15, 4)), ((7, -4), (15, -3)), ((-6, 2), (-14, 6)), ((8, -3), (16, -1))], 'bob': -3, 'jaw': 1.8, 'hy': -1, 'hx': 1})
    return {'run': run, 'crouch': [crouch], 'leap': [leap]}

# =============================== BRUTE ===============================
def brute(p):
    W, H = 64, 70
    g = Grid(W, H)
    bob = p.get('bob', 0)
    P = (28 + p.get('px', 0), 42 + bob)
    lean = p.get('lean', 0.3)
    C = (P[0] + math.sin(lean) * 12, P[1] - math.cos(lean) * 12)
    S = (C[0] + math.sin(lean) * 4, C[1] - math.cos(lean) * 4 + 1)
    Hc = (S[0] + 5 + p.get('hx', 0), S[1] - 1 + p.get('hy', 0))
    def leg(hip, a, near):
        ch = 'L' if near else 'l'
        knee = fk(hip, a[0], 10); ank = fk(knee, a[1], 10)
        g.cap(ch, hip, knee, 5.0, 4.0, border=near)
        g.cap(ch, knee, ank, 3.8, 3.0, border=near)
        g.ell(ch, (ank[0] + 2, ank[1] + 1), 4.2, 2.2)
    def arm(sh, a, near):
        ch = 'N' if near else 'n'
        el = fk(sh, a[0], 11); wr = fk(el, a[1], 10.5)
        g.cap(ch, sh, el, 4.6, 3.8, border=near)
        g.cap(ch, el, wr, 4.2, 3.4, border=near)
        g.ell(ch, fk(wr, a[1], 2.5), 4.0, 3.6, border=near)
        f = fk(wr, a[1], 4.5)
        for i in range(3): g.line('C', (f[0] - 2 + i * 2, f[1]), (f[0] - 2.5 + i * 2, f[1] + 2))
        return wr
    fa = p.get('farArm', (-0.25, 0.15)); na = p.get('nearArm', (0.25, 0.1))
    arm((S[0] - 6, S[1] + 2), fa, False)
    leg((P[0] - 3, P[1]), p.get('farLeg', (-0.15, 0.1)), False)
    g.ell('P', P, 7, 5)
    g.cap('A', P, C, 6, 8.5)
    g.ell('B', (C[0] + 1, C[1] - 1), 11, 8.5, rot=-lean * 0.6)
    leg((P[0] + 3, P[1] + 1), p.get('nearLeg', (0.2, -0.05)), True)
    g.ell('S', (S[0] - 2, S[1] + 1), 8, 5.5, rot=-0.2)
    g.ell('H', Hc, 4.2, 4.0)
    jo = p.get('jaw', 0.3)
    g.poly('J', [(Hc[0] - 2, Hc[1] + 1.5), (Hc[0] + 4.5, Hc[1] + 1.5), (Hc[0] + 4, Hc[1] + 5 + jo), (Hc[0] - 2, Hc[1] + 4.5)])
    # great horns curling forward
    for side, sx in ((0, -2.5), (1, 1.5)):
        b = (Hc[0] + sx, Hc[1] - 3)
        h1 = (b[0] - 3 + side * 2, b[1] - 5); h2 = (h1[0] + 4, h1[1] - 3.5); h3 = (h2[0] + 3.5, h2[1] + 1)
        g.cap('h', b, h1, 2.0, 1.6); g.cap('h', h1, h2, 1.6, 1.1); g.cap('h', h2, h3, 1.1, 0.5)
    arm((S[0] + 2, S[1] + 2.5), na, True)
    s = render(g.rows(), DMATS, None, None, outline=None, gap='k0', global_bias=lambda x, y: -0.05 - y / H * 0.25)
    finish(s)
    ex, ey = Hc[0] + 1.5, Hc[1] - 0.5
    for (dx, k) in ((0, 'e4'), (1, 'e3'), (2.5, 'e3'), (3.5, 'e2')): put(s, ex + dx, ey, k)
    put(s, ex, ey - 1, 'k0'); put(s, ex + 2.5, ey - 1, 'k0')
    for i in range(5): put(s, Hc[0] - 1 + i, Hc[1] + 3 + jo * 0.5, 'b2' if i % 2 == 0 else 'x2')
    # glowing rune-scar across chest
    cx, cy = C[0] + 1, C[1] - 2
    for (dx, dy, k) in ((-3, -1, 'e1'), (-2, 0, 'e2'), (-1, 0, 'e3'), (0, 1, 'e3'), (1, 1, 'e2'), (2, 2, 'e2'), (3, 2, 'e1'), (0, -1, 'e2'), (0, 3, 'e2'), (0, 4, 'e1')):
        put(s, cx + dx, cy + dy, k)
    return s

def brute_set():
    idle = [brute({}), brute({'bob': 1, 'jaw': 0.6, 'nearArm': (0.27, 0.12)})]
    walk = []
    for i in range(4):
        sw = math.sin(i / 4 * math.tau)
        walk.append(brute({'bob': i % 2, 'nearLeg': (0.05 + sw * 0.3, -0.05 + min(0, sw) * 0.4), 'farLeg': (0.05 - sw * 0.3, -0.05 + min(0, -sw) * 0.4),
                           'nearArm': (0.2 - sw * 0.2, 0.1), 'farArm': (-0.2 + sw * 0.2, 0.15)}))
    slam = [
        brute({'lean': -0.05, 'bob': -2, 'jaw': 1.4, 'nearArm': (3.0, 2.9), 'farArm': (2.8, 2.7), 'hy': -1}),
        brute({'lean': 0.95, 'bob': 3, 'px': 4, 'jaw': 1.0, 'nearArm': (1.3, 1.1), 'farArm': (1.1, 0.9), 'hy': 2, 'nearLeg': (0.45, -0.2), 'farLeg': (-0.35, -0.1)}),
    ]
    return {'idle': idle, 'walk': walk, 'slam': slam}

# =============================== PRIEST ===============================
RAMPS['robe'] = ['k1', 'c0', 'k2', 'c1', 'k3', 'c2']
def priest(p):
    W, H = 40, 54
    g = Grid(W, H)
    bob = p.get('bob', 0); sway = p.get('sway', 0)
    top = (19, 14 + bob)
    # robe: hood + flowing body with tattered hem
    hem = 50
    robe = [(top[0] - 3, top[1] - 2), (top[0] + 4, top[1] - 2), (top[0] + 7, top[1] + 8), (top[0] + 9, top[1] + 20), (top[0] + 11 + sway, hem - 1),
            (top[0] + 7 + sway, hem - 3), (top[0] + 5 + sway, hem), (top[0] + 1 + sway * 0.5, hem - 2), (top[0] - 2 + sway, hem), (top[0] - 5 + sway, hem - 3),
            (top[0] - 9 + sway, hem - 1), (top[0] - 8, top[1] + 18), (top[0] - 7, top[1] + 6)]
    far = p.get('farArm', (0.4, 0.6))
    sh = (top[0] - 4, top[1] + 6)
    el = fk(sh, far[0], 7); wr = fk(el, far[1], 6.5)
    g.cap('r', sh, el, 2.6, 2.4); g.cap('r', el, wr, 2.4, 2.8)
    g.poly('R', robe)
    # folds
    for fx in (-4, 0, 4):
        g.line('#', (top[0] + fx, top[1] + 14), (top[0] + fx * 1.4 + sway * 0.5, hem - 3))
    # hood/head
    Hc = (top[0] + 2.5, top[1] - 3)
    g.ell('R', Hc, 4.5, 5.2)
    g.ell('H', (Hc[0] + 1.8, Hc[1] + 1), 2.4, 3.0)   # skull face in hood
    # antlers
    for side in (-1, 1):
        b = (Hc[0] + side * 2.5 - 0.5, Hc[1] - 4)
        a1 = (b[0] + side * 3, b[1] - 5); a2 = (a1[0] + side * 2, a1[1] - 4)
        g.cap('h', b, a1, 1.1, 0.8); g.cap('h', a1, a2, 0.8, 0.4)
        t = (a1[0] + side * 3.5, a1[1] - 1); g.cap('h', (a1[0] + side * 0.5, a1[1] + 1), t, 0.7, 0.3)
        t2 = (b[0] + side * 3.8, b[1] - 1.5); g.cap('h', (b[0] + side * 1.5, b[1] - 1.8), t2, 0.6, 0.3)
    near = p.get('nearArm', (0.6, 0.9))
    sh2 = (top[0] + 4, top[1] + 6)
    el2 = fk(sh2, near[0], 7); wr2 = fk(el2, near[1], 6.5)
    g.cap('R', sh2, el2, 2.6, 2.4, border=True); g.cap('R', el2, wr2, 2.4, 3.0, border=True)
    hand = fk(wr2, near[1], 2.5)
    g.ell('N', hand, 1.6, 1.6)
    for i in range(3): g.line('C', hand, fk(hand, near[1] + (i - 1) * 0.5, 3))
    s = render(g.rows(), DMATS, None, None, outline=None, gap='c0', global_bias=lambda x, y: -0.05 - y / H * 0.2)
    finish(s)
    # face: hollow eyes with sickly glow
    fx_, fy_ = Hc[0] + 2, Hc[1] + 0.5
    put(s, fx_, fy_, 'v3'); put(s, fx_ + 1.5, fy_, 'v2'); put(s, fx_, fy_ + 1, 'v1')
    put(s, fx_ + 0.5, fy_ + 2.5, 'k0'); put(s, fx_ + 1.5, fy_ + 2.5, 'k0')
    # sigil on chest
    for (dx, dy, k) in ((0, 0, 'v2'), (0, 1, 'v3'), (0, 2, 'v2'), (-1, 1, 'v1'), (1, 1, 'v1'), (0, 3, 'v1')):
        put(s, top[0] + 1 + dx, top[1] + 9 + dy, k)
    orb = p.get('orb', 0)
    if orb:
        ox, oy = hand[0] + 1, hand[1] - 3
        for yy in range(-orb - 1, orb + 2):
            for xx in range(-orb - 1, orb + 2):
                d = math.hypot(xx, yy)
                if d <= orb + 0.5: put_force(s, ox + xx, oy + yy, 'v3' if d < orb * 0.5 else 'v2')
                elif d <= orb + 1.3: put_force(s, ox + xx, oy + yy, 'v1')
    return s

def priest_set():
    idle = [priest({'sway': 0}), priest({'sway': 1, 'bob': 1}), priest({'sway': 2, 'bob': 1}), priest({'sway': 1})]
    cast = [priest({'nearArm': (2.2, 2.6), 'orb': 1, 'sway': -1}), priest({'nearArm': (2.5, 2.9), 'orb': 2, 'sway': -2, 'bob': -1}),
            priest({'nearArm': (1.6, 1.4), 'orb': 0, 'sway': 1})]
    return {'idle': idle, 'cast': cast}

# =============================== THE ASHEN SOVEREIGN (boss) ===============================
RAMPS['iron'] = ['k1', 's0', 's1', 's2', 's3']
RAMPS['mantle'] = ['r0', 'r0', 'r1', 'r2', 'r3']
DMATS['M'] = dict(ramp='mantle', kind='cyl', base=-0.05, bevel=0.25)
DMATS['I'] = dict(ramp='iron', kind='flat', base=0.0, bevel=0.35)
DMATS['G'] = dict(ramp='horn', kind='cyl', base=0.1, bevel=0.3)

def sovereign(p):
    W, H = 132, 124
    g = Grid(W, H)
    bob = p.get('bob', 0)
    P = (52 + p.get('px', 0), 86 + bob)
    lean = p.get('lean', 0.12)
    C = (P[0] + math.sin(lean) * 14, P[1] - math.cos(lean) * 14)
    S = (C[0] + math.sin(lean) * 6, C[1] - math.cos(lean) * 6)
    Hc = (S[0] + 3 + p.get('hx', 0), S[1] - 7 + p.get('hy', 0))
    def leg(hip, a, near):
        ch = 'L' if near else 'l'
        knee = fk(hip, a[0], 13); ank = fk(knee, a[1], 13)
        g.cap(ch, hip, knee, 3.4, 2.4, border=near); g.cap(ch, knee, ank, 2.3, 1.6, border=near)
        g.cap(ch, ank, (ank[0] + 4.5, ank[1] + 0.6), 1.6, 1.0, border=near)
    def arm(sh, a, near):
        ch = 'N' if near else 'n'
        el = fk(sh, a[0], 13); wr = fk(el, a[1], 12.5)
        g.cap(ch, sh, el, 3.0, 2.2, border=near); g.cap(ch, el, wr, 2.2, 1.6, border=near)
        for i in range(4):
            aa = a[1] + (i - 1.5) * 0.28
            f = fk(wr, aa, 3.5); g.line(ch, wr, f); g.line('C', f, fk(f, aa + 0.5, 2.5))
        return wr
    fa = p.get('farArm', (-0.2, 0.2)); na = p.get('nearArm', (0.3, 0.5))
    # mantle behind
    mx = p.get('mantle', 0)
    g.poly('M', [(S[0] - 9, S[1] - 2), (S[0] + 4, S[1] - 2), (P[0] + 2, P[1] + 4), (P[0] - 3 + mx, P[1] + 22), (P[0] - 9 + mx, P[1] + 18), (P[0] - 14 + mx, P[1] + 24), (P[0] - 18 + mx * 1.4, P[1] + 16), (S[0] - 15, S[1] + 10)])
    arm((S[0] - 5, S[1] + 1), fa, False)
    leg((P[0] - 2, P[1]), p.get('farLeg', (-0.1, 0.05)), False)
    g.ell('P', P, 5, 3.6)
    g.cap('A', P, C, 3.4, 4.6)
    g.ell('B', (C[0] + 0.5, C[1] - 1), 7.5, 7, rot=-lean)
    # loin rags
    g.poly('T', [(P[0] - 6, P[1] - 1), (P[0] + 6, P[1] - 1), (P[0] + 7, P[1] + 10), (P[0] + 2, P[1] + 7), (P[0] - 1, P[1] + 12), (P[0] - 4, P[1] + 7), (P[0] - 7, P[1] + 10)])
    leg((P[0] + 2, P[1] + 1), p.get('nearLeg', (0.12, -0.02)), True)
    # mantle collar over shoulders
    g.ell('M', (S[0] - 2, S[1] + 1.5), 8.5, 4)
    g.cap('A', S, (Hc[0] - 1, Hc[1] + 3.5), 2.4, 2.0)
    g.ell('H', Hc, 4.2, 5.0, rot=0.1)
    jo = p.get('jaw', 0.3)
    g.poly('J', [(Hc[0] - 1.5, Hc[1] + 2), (Hc[0] + 4, Hc[1] + 1.5), (Hc[0] + 3.5, Hc[1] + 5 + jo), (Hc[0], Hc[1] + 6 + jo * 0.6), (Hc[0] - 2, Hc[1] + 4)])
    # crown of horns
    for (ox, a, L) in ((-3, -2.9, 9), (-1, -3.05, 11), (1.5, 3.05, 9), (3.2, 2.75, 7), (-4.5, -2.5, 7)):
        b = (Hc[0] + ox, Hc[1] - 3.5); t = fk(b, a, L)
        g.cap('G', b, t, 1.1, 0.4)
    # greatsword in the near hand
    sa = p.get('sword', 0.6)
    sh = (S[0] + 2, S[1] + 2)
    el = fk(sh, na[0], 13); wr = fk(el, na[1], 12.5)
    tip = fk(wr, sa, 44)
    perp = (math.cos(sa), -math.sin(sa))
    bw = 2.6
    g.poly('#', [(wr[0] - perp[0] * (bw + 1), wr[1] - perp[1] * (bw + 1)), (wr[0] + perp[0] * (bw + 1), wr[1] + perp[1] * (bw + 1)), (tip[0] + perp[0], tip[1] + perp[1]), (tip[0] - perp[0], tip[1] - perp[1])])
    g.poly('I', [(wr[0] - perp[0] * bw, wr[1] - perp[1] * bw), (wr[0] + perp[0] * bw, wr[1] + perp[1] * bw), (tip[0], tip[1]), (tip[0] - perp[0] * 0.5, tip[1] - perp[1] * 0.5)])
    gx = fk(wr, sa, 2)
    g.cap('G', (gx[0] - perp[0] * 6, gx[1] - perp[1] * 6), (gx[0] + perp[0] * 6, gx[1] + perp[1] * 6), 1.2, 1.2)  # crossguard
    arm(sh, na, True)
    s = render(g.rows(), DMATS, None, None, outline=None, gap='k0', global_bias=lambda x, y: -0.05 - y / H * 0.25)
    finish(s)
    # eyes, mouth, ember crown tips, chest core
    ex, ey = Hc[0] + 1.5, Hc[1] - 0.2
    for (dx, k) in ((0, 'e4'), (1, 'e3'), (2.6, 'e3'), (3.5, 'e2')): put(s, ex + dx, ey, k)
    put(s, ex, ey + 1, 'e1'); put(s, ex + 2.6, ey + 1, 'e1')
    for i in range(4): put(s, Hc[0] + i, Hc[1] + 3.5 + jo * 0.5, 'e2' if i % 2 else 'b2')
    for (ox, a, L) in ((-3, -2.9, 9), (-1, -3.05, 11), (1.5, 3.05, 9), (3.2, 2.75, 7), (-4.5, -2.5, 7)):
        t = fk((Hc[0] + ox, Hc[1] - 3.5), a, L); put(s, t[0], t[1], 'e3'); put(s, t[0], t[1] + 1, 'e1')
    cx, cy = C[0] + 1.5, C[1] - 3
    for (dx, dy, k) in ((0, 0, 'e3'), (1, 0, 'e4'), (0, 1, 'e4'), (1, 1, 'e3'), (-1, 0, 'e2'), (2, 1, 'e2'), (0, -1, 'e2'), (1, 2, 'e2'), (-2, 1, 'e1'), (3, 0, 'e1'), (0, 3, 'e1'), (1, -2, 'e1')):
        put(s, cx + dx, cy + dy, k)
    # rust + molten edge on sword
    for i in range(6, 44, 5):
        q = fk(wr, sa, i); put(s, q[0], q[1], 'l1')
    return s

def sovereign_set():
    idle = [sovereign({}), sovereign({'bob': 1, 'jaw': 0.6, 'mantle': 1})]
    walk = []
    for i in range(4):
        sw = math.sin(i / 4 * math.tau)
        walk.append(sovereign({'bob': i % 2, 'nearLeg': (0.1 + sw * 0.3, -0.02 + min(0, sw) * 0.4), 'farLeg': (-0.1 - sw * 0.3, 0.05 + min(0, -sw) * 0.4),
                               'mantle': -sw * 2, 'farArm': (-0.2 + sw * 0.2, 0.2), 'nearArm': (0.3 - sw * 0.1, 0.5), 'sword': 0.6 - sw * 0.05}))
    slam = [
        sovereign({'lean': -0.1, 'bob': -2, 'jaw': 1.4, 'nearArm': (2.9, 2.8), 'farArm': (2.7, 2.6), 'sword': 3.6, 'hy': -1, 'mantle': -2}),
        sovereign({'lean': 0.55, 'bob': 3, 'px': 3, 'jaw': 1.0, 'nearArm': (1.2, 1.3), 'farArm': (0.9, 1.0), 'sword': 1.25, 'nearLeg': (0.5, -0.2), 'farLeg': (-0.4, -0.1), 'mantle': 3}),
    ]
    return {'idle': idle, 'walk': walk, 'slam': slam}

def build_all():
    return {'husk': husk_set(), 'stalker': stalker_set(), 'brute': brute_set(), 'priest': priest_set(), 'sovereign': sovereign_set()}

def export():
    A = build_all()
    out = '// GENERATED by tools/sprite/demons_gen.py — palette-indexed grids\n'
    for k, v in A.items():
        out += export_js(k.upper() + '_GEN', v, None)
    open(os.path.join(ROOT, 'src', 'sprites', 'gen_demons.js'), 'w').write(out)
    # report feet rows
    for k, v in A.items():
        f = list(v.values())[0][0]
        rows = [y for y in range(f.h) if any(f.k[y])]
        cols = [x for x in range(f.w) if any(f.k[y][x] for y in range(f.h))]
        print(k, 'size', f.w, f.h, 'bottom', max(rows), 'xrange', min(cols), max(cols))

if __name__ == '__main__' and len(sys.argv) > 1 and sys.argv[1] == 'export':
    export(); sys.exit()
if __name__ == '__main__':
    A = build_all()
    st, br, pr = A['stalker'], A['brute'], A['priest']
    sheet([st['run'] + st['crouch'] + st['leap'], br['idle'] + br['slam'], pr['idle'] + pr['cast']], scale=4, small=2).save(sys.argv[1])
