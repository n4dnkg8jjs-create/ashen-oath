"""The monoliths' bodies, rendered the way the demon, the bloater and the gullet are, for a top-down pixel-art game.

Run:  python3 make_monolith2.py [small|boss|all] [preview.png]     (needs make_boss.py and make_demon.py beside it; Pillow, numpy.
                                                                     The small one takes about a minute on four cores, the boss
                                                                     several.)
      Writes monolith2_sheet.png and .json into ../sprites/enemies/monolith2/, and monolith2_boss_sheet.png and .json into
      ../sprites/enemies/monolith2_boss/.

A tall standing column of black flesh, like the old monoliths: rolls of fat stacked up its height, each swelling in turn from the
bottom up as it breathes, a foot that spreads into the floor in thick roots, lumps on its flanks where the arms come out, warts,
and a heap of lumps for a crown. Under the crown a heavy brow juts over a dark socket (the eye is painted in by the game: it has
to follow the knight, blink and squeeze); lower down a thick-lipped seam of a mouth (the game opens it to pour). The boss is the
same thing half as big again, with dead grey heads sunk into it, more of them surfacing with each stage.

Colour: black, not purple. A neutral near-black hide in three flat tones a little darker than the demon's, a dull grey rim where
the light catches the upper-left edge, a rare small wet glint. The sunken heads are a dead grey. Nothing here glows: the hot
colour is the eye, which the game paints.

Built like the demon (see make_boss.py): sculpted from round shapes melted into one surface, ray-marched to pixels, three flat
tones per material lit from the upper left, parts told apart by a darker tone where one passes in front of another, a near-black
outline. It is nearly symmetric and rooted, so it is drawn in three facings only: turned 32 degrees to its left, straight on, 32
degrees to its right (rows L, C, R); the game turns it so the eye faces the knight.

Columns: idle (8, breathing), heave (6, the convulsion before it vomits; it loops), rear (4, tensing as an arm rears to lash),
hurt (2), die (8: it sags and spreads, then swells to burst), heap (1: what is left, torn open).
The boss has three sets of rows, one per stage (its heads surface): stage 1 and 2 rows have no die or heap frames.

The JSON gives, per row and frame, where things are, in pixels from the feet: the eye (x, y on screen, how much it is turned
away: the width's factor), the maw (x, y, width factor), each arm's root (x across, g down the screen on the ground, h up: the
gullet's mouth uses the same fields) and, for the boss, each head (x, g, h and screen x, y, and how squarely it faces us).
"""
import math, os, sys, json
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, put, v, add, sub, scl, nrm, dot, lerp, INK)
from make_demon import seal
import make_boss

# lit from the upper left like the rest, but more from above: each roll then reads as a lit top over a dark undercut
make_boss.LIGHT = nrm([-0.52, 0.74, 0.43])

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- materials
# neutral near-black, three flat tones a little darker than the demon's hide, a dull grey rim, a rare small wet glint
HIDE = Mat(0x121112, 0x201e1f, 0x3c3837, line=0x0b0a0a, rim=0x76726f, cuts=(0.12, 0.76, 9), ao=0.3, rimcut=0.3)
LIP = Mat(0x161414, 0x272323, 0x443e3c, line=0x0b0a0a, rim=0x76726f, cuts=(0.1, 0.55, 9), ao=0.3, rimcut=0.4)
SOCKET = Mat(0x0a0909, 0x100e0f, 0x171516, line=0x070606, cuts=(0.2, 0.9, 9), ao=0.0)
SEAM = Mat(0x0a0808, 0x0e0b0c, 0x141112, line=0x060505, cuts=(0.2, 0.9, 9), ao=0.0)
FACE = Mat(0x2c2b2c, 0x484647, 0x666364, hi=0x8a8684, line=0x1a1919, cuts=(0.12, 0.56, 0.97), ao=0.35)     # the sunken heads: a dead grey
RAW = Mat(0x3a0a0e, 0x6c1418, 0x8e2622, hi=0xb4503e, line=0x22060a, cuts=(0.05, 0.5, 0.92), ao=0.3)
BONE = Mat(0x5a5246, 0x8e826c, 0xbcae90, line=0x302a24, cuts=(0.0, 0.5, 9), ao=0.1)
INK2 = (8, 7, 8)                                                    # its outline: a neutral black (the pack's ink is violet)
PIT = (10, 8, 9)                                                    # the heads' sockets and mouths
PITR = (36, 12, 14)                                                 # the deepest of a gaping mouth
GLINT = (150, 146, 140)                                             # a wet glint: small, only where the light is square on

# ---------------------------------------------------------------- the two creatures, in pixels (the rig's unit is a pixel)
SMALL = dict(
    name='monolith2', W=88, H=100, FX=44, FY=90, scale=1.0,
    foot=(19, 4.5, 15), roots=(6, 16.0, (6.0, 3.0, 4.6)),
    rolls=[(9, 18.8, 6.4), (23, 16.6, 6.0), (37, 17.6, 6.4), (51, 15.4, 5.6), (63, 15.2, 5.4)],
    crown=[((0, 69.5, 0), (10.0, 5.0, 8.8)), ((-7.5, 71.5, 3.5), (5.4, 4.6, 5.0)), ((7.0, 72.5, 2.5), (5.2, 4.6, 5.0)), ((8.0, 72, -5), (4.8, 4.2, 4.6)),
           ((-7.0, 72.5, -5), (5.0, 4.4, 4.8)), ((0.5, 74, 6.5), (4.4, 3.8, 4.0)), ((-1.0, 76.5, -1.0), (5.6, 4.0, 5.2)), ((3.0, 78.5, 1.0), (3.4, 3.0, 3.2))],
    flank=[(-1, 28, 0.5, (5.0, 6.0, 5.0)), (1, 30, 0.5, (4.6, 5.4, 4.6)), (0.3, 50, -1, (4.4, 5.0, 4.4))],      # side lumps: (side or angle, height, z shift, r)
    warts=[(-0.9, 15, 2.8), (0.95, 39, 2.4), (-1.0, 51, 2.2)],
    eye=dict(h=53, rx=6.6, ry=4.6),                                 # where the socket is, and the eyeball the game paints in it
    maw=dict(h=31, w=8.0),
    slots=[('L', -1.45, 28, 0.6), ('R', 1.45, 30, 0.6), ('B', 2.75, 50, 0.4)],   # the arms' roots: (name, angle round the column, height, out)
    faces=[],
)
BOSS = dict(
    name='monolith2_boss', W=150, H=142, FX=75, FY=122, scale=1.0,
    foot=(36, 7.0, 27), roots=(8, 30.0, (10.0, 5.0, 7.5)),
    rolls=[(10, 27.0, 11.0), (28, 25.0, 11.0), (46, 25.6, 11.0), (64, 23.4, 10.5), (80, 21.0, 9.5), (92, 18.2, 8.0)],
    crown=[((0, 98, 0), (14.0, 9.0, 12.0)), ((-11, 102, 2), (8.0, 7.0, 8.0)), ((10, 104, -2), (8.0, 7.0, 8.0)), ((1, 110, 1), (6.4, 5.0, 6.0)),
           ((-17, 96, -3), (6.0, 5.4, 6.0)), ((17, 95, 4), (5.6, 5.0, 5.6)), ((-4, 106, -7), (5.0, 4.4, 5.0))],
    flank=[(-1, 34, 0, (8.0, 9.0, 8.0)), (1, 38, 0, (7.4, 8.4, 7.4)), (-1, 70, -2, (6.0, 7.0, 6.0)), (1, 74, -2, (6.0, 7.0, 6.0))],
    warts=[(-0.9, 18, 3.4), (0.8, 14, 3.2), (-1.2, 52, 3.0), (1.15, 56, 2.8), (-0.3, 88, 2.6), (0.55, 90, 2.6), (-1.0, 84, 3.0), (1.3, 22, 3.0),
           (0.15, 20, 2.6), (-0.6, 64, 2.4)],
    eye=dict(h=79, rx=10.0, ry=7.0),
    maw=dict(h=47, w=13.0),
    slots=[],
    # the sunken heads: (angle round the column, height, size, tilt, stage it surfaces in)
    faces=[(-0.72, 25, 7.0, -0.15, 1), (0.78, 29, 7.0, 0.12, 1), (-0.64, 62, 6.6, 0.12, 1), (0.7, 59, 6.4, -0.1, 1),
           (-0.38, 95, 6.0, 0.08, 2), (0.3, 13, 6.2, 0.0, 2), (0.55, 94, 5.8, -0.1, 3), (-1.3, 42, 6.2, 0.0, 3)],
)

# ---------------------------------------------------------------- the animations: drivers per frame
COLS = [('idle', i) for i in range(8)] + [('heave', i) for i in range(6)] + [('rear', i) for i in range(4)] + \
       [('hurt', i) for i in range(2)] + [('die', i) for i in range(8)] + [('heap', 0)]
ANIMS = {'idle': {'from': 0, 'frames': 8, 'ms': 150, 'loop': True},
         'heave': {'from': 8, 'frames': 6, 'ms': 70, 'loop': True},
         'rear': {'from': 14, 'frames': 4, 'ms': 90, 'loop': False},
         'hurt': {'from': 18, 'frames': 2, 'ms': [80, 140], 'loop': False},
         'die': {'from': 20, 'frames': 8, 'ms': 110, 'loop': False},
         'heap': {'from': 28, 'frames': 1, 'ms': 1000, 'loop': False}}
FACINGS = [('L', -32), ('C', 0), ('R', 32)]


def drivers(kind, i):
    """per frame: the breath wave's phase and strength, a convulsion, height and width scale, lean (z), sway (x), the sag"""
    d = dict(ph=0.0, br=1.0, conv=0.0, hs=1.0, ws=1.0, lean=0.0, sway=0.0, sag=0.0, swell=0.0, gape=0.0, heap=False, fgape=0.0)
    if kind == 'idle':
        d.update(ph=i / 8 * 2 * math.pi, sway=0.9 * math.sin(i / 8 * 2 * math.pi + 0.6))
    elif kind == 'heave':
        ph = i / 6 * 2 * math.pi
        d.update(ph=ph * 2, br=1.6, conv=1.0, hs=1.0 - 0.035 * (1 + math.cos(ph)), ws=1.0 + 0.04 * (1 + math.cos(ph)),
                 sway=1.6 * math.sin(ph * 2), lean=-1.2 + 1.4 * math.sin(ph), gape=0.6, fgape=1.0)
    elif kind == 'rear':
        u = [0.35, 0.7, 1.0, 1.0][i]
        d.update(ph=1.2, hs=1.0 + 0.05 * u, ws=1.0 - 0.035 * u, lean=-2.2 * u, sway=0.3 * math.sin(i * 2.1), fgape=0.5 * u)
    elif kind == 'hurt':
        d.update(ph=2.0, hs=[0.92, 0.97][i], ws=[1.07, 1.02][i], lean=[-2.4, -1.0][i], fgape=1.0)
    elif kind == 'die':
        u = (i + 1) / 6.0
        if i < 6: d.update(ph=i * 0.9, br=1.2, conv=0.6, sag=min(1.0, u), hs=1.0 - 0.36 * min(1.0, u) ** 1.3, ws=1.0 + 0.2 * min(1.0, u), lean=3.5 * u, sway=-7 * u ** 1.5 + 1.2 * math.sin(i * 2.3), fgape=1.0)
        else: d.update(ph=i * 1.4, br=2.0, conv=1.0, sag=1.0, hs=0.64 + 0.05 * (i - 5), ws=1.22 + 0.07 * (i - 5), swell=(i - 5) / 2, lean=3.5, sway=-7, fgape=1.0)
    elif kind == 'heap':
        d.update(heap=True, sag=1.0)
    return d


def ring(r, a, h, out=0.0):
    """a point on a column of radius r at angle a round it (0: straight at the viewer, + to its left... its own x), height h"""
    return [r * math.sin(a), h, r * math.cos(a) + out]


def colr(P, D, h):
    """the column's radius at height h (before the frame's width scale): the nearest rolls, as the sculpt has them"""
    best = 0.0
    for k, (hk, r, ry) in enumerate(P['rolls']):
        hh = hk * D['hs']; u = (h - hh) / (ry * D['hs'] * 1.6)
        if abs(u) < 1: best = max(best, r * roll_amp(P, D, k) * math.sqrt(1 - u * u))
    return best * D['ws']


def roll_amp(P, D, k):
    """a roll's swell this frame: the breath runs up the column from the foot; a convulsion makes them pulse hard"""
    n = len(P['rolls'])
    a = 1.0 + 0.035 * D['br'] * math.sin(D['ph'] - k * 1.05)
    a += 0.05 * D['conv'] * math.sin(D['ph'] * 1.5 + k * 2.0)
    a += 0.08 * D['swell'] * (1 - abs(k - n * 0.4) / n)
    a *= 1 + D['sag'] * (0.12 + 0.16 * (1 - k / n))                # sagging: it spreads, the lower rolls most
    return a


# ---------------------------------------------------------------- the sculpt
def sculpt(P, theta, kind, i, stage=3):
    D = drivers(kind, i)
    V = View(theta, P['scale']); S = Sculpt(V); S.neps = 1.8; S.aos = 1.0 if P is SMALL else 1.6; S.smooth = 2
    hs, ws = D['hs'], D['ws']
    sx = lambda h: D['sway'] * (h / 80.0) ** 2 * (1.4 if P is BOSS else 1.0)
    lz = lambda h: D['lean'] * (h / 80.0) * (1.4 if P is BOSS else 1.0)
    at = lambda p: [p[0] + sx(p[1]), p[1], p[2] + lz(p[1])]         # sway and lean: more the higher it is
    J = {}
    if D['heap']: return heap(P, S, V, D)
    # ---- the foot spreading into the floor, and its roots
    F = P['foot']
    foot = S.ell([0, F[1] * 0.4, 0], (F[0] * ws * (1 + 0.15 * D['sag']), F[1], F[2] * ws * (1 + 0.15 * D['sag'])), HIDE)
    roots = []
    nr, rr_, rs = P['roots']
    for k in range(nr):
        a = (k + 0.5) / nr * 2 * math.pi + 0.25
        c = ring(rr_ * ws * (1 + 0.2 * D['sag']), a, rs[1] * 0.45)
        ax = ([math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)])
        q = S.ell(c, (rs[0] * (0.8 + 0.3 * ((k * 7) % 3) / 2), rs[1], rs[2]), HIDE, axes=ax); roots.append(q); S.join(q, foot, rs[1] * 1.4)
    # ---- the rolls up its height
    rolls = []
    n = len(P['rolls'])
    # a core up its middle, and the rolls round it: fat folds that droop at the front and overhang the one below, each a little
    # off true (a deep crease under each, where the next one tucks in)
    hT = P['rolls'][-1][0] * hs
    core = S.cap(at([0, 2, 0]), at([0, hT, 0]), P['rolls'][0][1] * 0.62 * ws, P['rolls'][-1][1] * 0.64 * ws, HIDE)
    S.join(core, foot, P['rolls'][0][2] * 1.2)
    for k, (hk, r, ry) in enumerate(P['rolls']):
        a = roll_amp(P, D, k); h = hk * hs - D['sag'] * (k * 1.5); dr = 0.14 + 0.05 * (k % 2) + 0.12 * D['sag']
        tl = D['sag'] * (0.16, -0.22, 0.14, -0.26, 0.2, -0.15)[k % 6]           # sagging, the rolls slump every which way
        ax = ([math.cos(tl), math.sin(tl), 0], [-math.sin(tl) * math.cos(dr), math.cos(tl) * math.cos(dr), math.sin(dr)], [0, -math.sin(dr), math.cos(dr)])
        ox = (0.7 if k % 2 else -0.6) * P['rolls'][0][2] / 7.0
        ox += D['sag'] * (2.5, -3.5, 4.0, -3.0, 3.5, -2.0)[k % 6] * P['rolls'][0][2] / 7.0
        q = S.ell(at([ox, h, 0.4]), (r * a * ws, ry * hs * (1 + 0.1 * D['sag']), r * a * ws * 0.94), HIDE, axes=ax)
        rolls.append(q); S.join(q, core, ry * 0.3)
    S.join(rolls[0], foot, P['rolls'][0][2] * 0.9)
    for q in roots: S.join(q, rolls[0], 2.0); S.join(q, core, 2.0)
    top = rolls[-1]
    # ---- the crown: a heap of lumps
    for k, (c, r) in enumerate(P['crown']):
        c2 = [c[0] * ws - D['sag'] * 7 * P['rolls'][0][2] / 7.0, c[1] * hs - D['sag'] * 9 * (P['scale']), c[2] + D['sag'] * 3]
        if D['conv']: c2[1] += 0.8 * math.sin(D['ph'] * 1.5 + k * 1.7)
        q = S.ell(at(c2), (r[0] * ws, r[1], r[2] * ws), HIDE)
        S.join(q, top, min(r) * 0.5); S.join(q, core, min(r) * 0.4)
    # ---- lumps on its flanks (where the small one's arms come out), warts
    def surf_pt(a, h, out=0.0):
        r = colr(P, D, h * hs) * 0.98
        return at(ring(r + out, a, h * hs))
    for (sd, h, zs, r) in P['flank']:
        a = sd * 1.5 if abs(sd) == 1 else sd * math.pi
        c = surf_pt(a, h, -min(r) * 0.45); c[2] += zs
        q = S.ell(c, r, HIDE)
        for rl in rolls: S.join(q, rl, min(r) * 0.55)
    for (a, h, r) in P['warts']:
        q = S.ell(surf_pt(a, h, -r * 0.35), (r, r * 0.85, r), HIDE)
        S.join(q, min(rolls, key=lambda rl: abs(S.P[rl]['c'][1] - h * hs)), r * 0.7)
    # ---- the socket under a heavy brow, bags under it
    E = P['eye']; eh = E['h'] * hs - D['sag'] * 7; er = colr(P, D, eh)
    ex, ey = E['rx'], E['ry']
    sock = S.ell(at([0, eh, er - ey * 0.25]), (ex + 0.6, ey + 0.4, ey * 0.8), SOCKET)
    brow = S.ell(at([0, eh + ey * 0.95, er + 0.2]), (ex * 1.2, ey * 0.42, ey * 0.75), HIDE)
    bag = [S.ell(at([o * ex * 0.55, eh - ey * 0.95, er - 0.3]), (ex * 0.65, ey * 0.36, ey * 0.62), HIDE) for o in (-1, 1)]
    nearest = min(rolls, key=lambda rl: abs(S.P[rl]['c'][1] - eh))
    S.join(brow, nearest, 2.4); S.join(brow, top, 1.4)
    for b in bag: S.join(b, nearest, 2.0); S.join(b, brow, 1.2)
    # ---- the maw: a seam between two thick lips
    M = P['maw']; mh = M['h'] * hs - D['sag'] * 5; mr = colr(P, D, mh); mw = M['w']
    g = D['gape'] * (2.2 if P is BOSS else 1.4)
    up = S.ell(at([0, mh + 1.3 + g * 0.5, mr - 0.6]), (mw, 1.5 * (P['scale']) + (0.6 if P is BOSS else 0), 2.2), LIP)
    lo = S.ell(at([0, mh - 1.5 - g * 0.5, mr - 0.4]), (mw * 0.92, 1.7 + (0.7 if P is BOSS else 0), 2.4), LIP)
    seam = S.ell(at([0, mh, mr - 1.6]), (mw * 0.96, 0.9 + g * 0.6, 2.0), SEAM)
    nm = min(rolls, key=lambda rl: abs(S.P[rl]['c'][1] - mh))
    S.join(up, nm, 1.8); S.join(lo, nm, 1.8)
    # ---- the boss's sunken heads: dead grey skulls set into the flesh, each in its own pit
    faces = []
    for k, (a, h, R, tilt, st) in enumerate(P['faces']):
        hh = h * hs - D['sag'] * (h / 12.0); r = colr(P, D, hh)
        if st > stage:                                              # not up yet: a swelling under the skin where it will come
            q = S.ell(at(ring(r - R * 0.25, a, hh)), (R + 1.4, R + 1.8, R), HIDE); S.join(q, min(rolls, key=lambda rl: abs(S.P[rl]['c'][1] - hh)), 2.4)
            faces.append(None); continue
        c = at(ring(r - R * 0.42, a, hh))
        ax = ([math.cos(a), 0, -math.sin(a)], [math.sin(tilt) * 0.3, 1, 0], [math.sin(a), 0, math.cos(a)])
        sk = S.ell(c, (R * 0.95, R * 1.08, R * 0.9), FACE, axes=ax)
        jw = S.ell(add(c, scl(ax[1], -R * 0.75)), (R * 0.62, R * 0.5, R * 0.7), FACE, axes=ax); S.join(jw, sk, R * 0.5)
        rim = S.ell(at(ring(r - R * 0.2, a, hh + R * 0.95)), (R * 1.05, R * 0.4, R * 0.6), HIDE, axes=ax)      # the flesh lapping over its brow
        nr_ = min(rolls, key=lambda rl: abs(S.P[rl]['c'][1] - hh)); S.join(rim, nr_, 2.0)
        faces.append(dict(c=c, R=R, a=a, ax=ax, tilt=tilt))
    # ---- decals: the heads' sockets and gaping mouths
    def faces_dcl(F, key):
        for f in faces:
            if f is None: continue
            c, R, ax = f['c'], f['R'], f['ax']
            fwd = ax[2]; up_ = ax[1]; side = ax[0]
            if V.n(fwd)[2] < 0.3: continue                                  # (turned away: its features are round the side)
            def spot(dx, dy):
                q3 = add(add(c, scl(side, dx)), scl(up_, dy)); out = nrm(add(fwd, scl(up_, 0.1)))
                sp = onsurf(F, q3, out, reach=R * 2.2)
                return visible(F, sp, P['FX'], P['FY'], tol=1.6, mats=(FACE,)) if sp else None
            ew = 1 if R < 5.4 else 2
            for o in (-1, 1):                                       # sockets under the brow, dragged down at the outer corner
                q = spot(o * R * 0.4, R * 0.22)
                if q is None: continue
                x, y = q
                for k in range(ew): put(key, x + (k * o if ew > 1 else 0), y, PIT); put(key, x + (k * o if ew > 1 else 0), y + 1, PIT)
                put(key, x + o * ew, y + 2, PIT) if ew > 1 else put(key, x + o, y + 1, PIT)
            q = spot(0, -R * 0.05)                                  # the nose: a hole
            if q: put(key, q[0], q[1], PIT)
            q = spot(0, -R * 0.55)                                  # the mouth stretched open
            if q:
                x, y = q; gp = 2 + int(round(D['fgape'] * (1 if R < 5.4 else 2)))
                for yy in range(gp):
                    for xx in (-1, 0, 1):
                        if abs(xx) == 1 and (yy == 0 or yy == gp - 1): continue
                        put(key, x + xx, y + yy, PITR if (xx == 0 and 0 < yy < gp - 1) else PIT)
    S.decals.append(faces_dcl)
    # ---- small wet glints: one on the lit upper left of each roll, where the light catches it squarely
    def glint_dcl(F, key):
        for k, rl in enumerate(rolls):
            c = S.P[rl]['c']; r = S.P[rl]['r']
            for a, dh in ((-0.75, 0.55),) if k % 2 == 0 else ((-0.55, 0.6),):
                aa = a - V.s * 0.9                                       # (keep it on the side toward the light as it turns)
                q3 = [c[0] + r[0] * 0.8 * math.sin(aa), c[1] + r[1] * dh, c[2] + r[2] * 0.8 * math.cos(aa)]
                sp = onsurf(F, q3, [math.sin(aa) * 0.6, 0.8, math.cos(aa) * 0.6], reach=8)
                q = visible(F, sp, P['FX'], P['FY'], tol=1.6, mats=(HIDE,)) if sp else None
                if q is None: continue
                x, y = q
                if key[y, x] != (HIDE.t[2][0] << 16 | HIDE.t[2][1] << 8 | HIDE.t[2][2]): continue
                put(key, x, y, GLINT)
                if key[y, x + 1] == key[y, x - 1] or P is BOSS: put(key, x + 1, y, GLINT)
    S.decals.append(glint_dcl)
    # ---- what the game needs to know: the eye, the maw, the arms' roots, the heads
    J['eye'] = at([0, eh, er + 0.4]); J['eyeR'] = (ex, ey)
    J['maw'] = at([0, mh, mr + 0.6])
    J['slots'] = []
    for (nm_, a, h, out) in P['slots']:
        J['slots'].append(surf_pt(a, h, out * 3))
    J['faces'] = [(f['c'] if f else at(ring(colr(P, D, h * hs) - R * 0.42, a, h * hs))) for f, (a, h, R, tilt, st) in zip(faces, P['faces'])]
    J['facefwd'] = [ring(1, a, 0) for (a, h, R, tilt, st) in P['faces']]
    J['D'] = D
    return S, J, V


def heap(P, S, V, D):
    """what is left: a low torn mound, raw meat across its top, a rib or two, slumped rolls spread round it"""
    F = P['foot']; k = F[0] / 19.0
    foot = S.ell([0, F[1] * 0.4, 0], (F[0] * 1.25, F[1], F[2] * 1.25), HIDE)
    lobes = []
    for j in range(7):
        a = j / 7 * 2 * math.pi + 0.4; rr_ = F[0] * (0.85 + 0.12 * ((j * 5) % 3))
        c = ring(rr_ * 0.85, a, 4.5 * k)
        q = S.ell(c, (7 * k, 4.6 * k, 6 * k), HIDE); S.join(q, foot, 3 * k); lobes.append(q)
    mound = S.ell([0, 7 * k, 0], (F[0] * 0.95, 8 * k, F[2] * 0.95), HIDE); S.join(mound, foot, 4 * k)
    for q in lobes: S.join(q, mound, 2.5 * k)
    meat = S.ell([0, 13 * k, 1 * k], (F[0] * 0.62, 3.5 * k, F[2] * 0.6), RAW); S.join(meat, mound, 2.0 * k)
    for j in range(4):
        a = j / 4 * 2 * math.pi + 0.8
        q = S.ell(ring(F[0] * 0.32, a, 14.5 * k), (3.2 * k, 2.2 * k, 3.0 * k), RAW); S.join(q, meat, 1.4 * k)
    for o in (-1, 1):                                              # ribs standing out of it
        for j in range(2):
            b0 = [o * (4 + 4 * j) * k, 12 * k, (2 - 3 * j) * k]; b1 = add(b0, [o * 3 * k, 6 * k, 1 * k])
            S.cap(b0, b1, 1.0 * k, 0.6 * k, BONE)
    return S, dict(eye=[0, 10 * k, 0], eyeR=(1, 1), maw=[0, 8 * k, 0], slots=[[0, 6 * k, 0] for _ in P['slots']],
                   faces=[[0, 6 * k, 0] for _ in P['faces']], facefwd=[[0, 0, 1] for _ in P['faces']], D=D), V


def recolour_ink(im):
    a = np.array(im); m = (a[:, :, 3] > 0) & (a[:, :, 0] == INK[0]) & (a[:, :, 1] == INK[1]) & (a[:, :, 2] == INK[2])
    a[m, 0], a[m, 1], a[m, 2] = INK2
    return Image.fromarray(a, 'RGBA')


def paint(P, theta, kind, i, stage=3):
    S, J, V = sculpt(P, theta, kind, i, stage)
    F = render(S, P['W'], P['H'], P['FX'], P['FY'])
    return recolour_ink(seal(finish(F, edge=2.4 if P is SMALL else 3.0, minbit=6, slits=2))), J, V


def scr(V, p):
    a = V.w(p); return [round(a[0], 1), round(-a[1] + 0.5 * a[2], 1)]


def xgh(V, p):
    a = V.w(p); return [round(a[0], 1), round(0.5 * a[2], 1), round(a[1], 1)]


def points(P, theta, kind, i, stage=3):
    S, J, V = sculpt(P, theta, kind, i, stage)
    turn = lambda d: round(max(0.2, V.n(d)[2]), 2)                    # how squarely a thing faces us (1: straight on)
    o = dict(eye=scr(V, J['eye']) + [turn([0, 0, 1])] + xgh(V, J['eye']), maw=scr(V, J['maw']) + [turn([0, 0, 1])] + xgh(V, J['maw']))
    o['slots'] = [xgh(V, p) for p in J['slots']]
    o['faces'] = [xgh(V, p) + scr(V, p) + [round(V.n(d)[2], 2)] for p, d in zip(J['faces'], J['facefwd'])]
    return o


ROWSETS = {}


def jobs_for(P):
    out = []
    stages = [1, 2, 3] if P is BOSS else [3]
    for st in stages:
        for rn, deg in FACINGS:
            for c, (k, i) in enumerate(COLS):
                if st < 3 and k in ('die', 'heap'): continue
                out.append((P['name'], st, rn, deg, c, k, i))
    return out


def _job(a):
    name, st, rn, deg, c, k, i = a
    P = SMALL if name == SMALL['name'] else BOSS
    im, J, V = paint(P, math.radians(deg), k, i, st)
    return a, np.array(im), points(P, math.radians(deg), k, i, st)


def build(P, preview=None, only=None):
    jobs = jobs_for(P)
    if only: jobs = [j for j in jobs if only(j)]
    from multiprocessing import Pool
    with Pool(4) as pool: R = pool.map(_job, jobs, chunksize=1)
    stages = [1, 2, 3] if P is BOSS else [3]
    rows = [('%s%d' % (rn, st) if P is BOSS else rn) for st in stages for rn, _ in FACINGS]
    W, H = P['W'], P['H']
    sheet = Image.new('RGBA', (W * len(COLS), H * len(rows)), (0, 0, 0, 0))
    pts = {r: [None] * len(COLS) for r in rows}
    for (name, st, rn, deg, c, k, i), im, pt in R:
        r = '%s%d' % (rn, st) if P is BOSS else rn
        sheet.paste(Image.fromarray(im, 'RGBA'), (c * W, rows.index(r) * H)); pts[r][c] = pt
    if preview:
        Z = 3; G = Image.new('RGBA', sheet.size, (92, 90, 96, 255)); G.alpha_composite(sheet)
        G.resize((sheet.width * Z, sheet.height * Z), Image.NEAREST).save(preview)
    if only: return sheet, pts
    out = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'enemies', P['name']))
    os.makedirs(out, exist_ok=True)
    sheet.save(os.path.join(out, P['name'] + '_sheet.png'))
    json.dump({'image': P['name'] + '_sheet.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': P['FX'], 'y': P['FY']}, 'rows': rows,
               'facings': {rn: deg for rn, deg in FACINGS}, 'columns': ['%s %d' % (k, i + 1) for k, i in COLS], 'animations': ANIMS,
               'eye': P['eye'], 'maw': P['maw'], 'slots': [s[0] for s in P['slots']],
               'faces': [{'stage': f[4], 'R': f[2]} for f in P['faces']],
               'points': pts,
               'notes': ['rows: facings L (turned 32 deg to screen left), C, R; the boss has one set per stage (L1 C1 R1 L2 ...)',
                         'stage 1 and 2 rows of the boss have no die or heap frames',
                         'points per row and column, in pixels from the feet: eye and maw [x, y on screen, width factor, x, g, h], '
                         'slots [x, g, h] (g: down the screen on the ground, h: up), faces [x, g, h, sx, sy, facing]',
                         'the eye and the maw are painted by the game over the socket and the seam']},
              open(os.path.join(out, P['name'] + '_sheet.json'), 'w'), separators=(',', ':'))
    print('written', P['name'], len(R), 'frames')
    return sheet, pts


if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    prev = sys.argv[2] if len(sys.argv) > 2 else None
    quick = os.environ.get('QUICK')                                   # QUICK=1: a few frames to look at, nothing written
    for P in ([SMALL] if which == 'small' else [BOSS] if which == 'boss' else [SMALL, BOSS]):
        only = (lambda j: j[4] in (0, 3, 8, 11, 14, 17, 18, 20, 24, 27, 28) and (j[1] == 3)) if quick else None
        build(P, prev and prev.replace('.png', '_' + P['name'] + '.png'), only)
