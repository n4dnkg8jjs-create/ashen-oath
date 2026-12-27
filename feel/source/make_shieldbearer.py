"""The shieldbearer: a man-at-arms the corruption took, still behind his shield. A top-down pixel-art enemy in eight facings
(never mirrored): idle, walk, block (the shield takes a blow), bash, chop (over and round the shield), broken (the guard
knocked wide, open), hurt, death.

Run:  python3 make_shieldbearer.py [preview.png]   (make_boss.py, make_demon.py and make_brute.py beside it: the sculptor, the
                                                   materials and the decal passes; Pillow and numpy. A few minutes on four cores)
      ONLY=S,E python3 make_shieldbearer.py p.png  just those rows (and only the preview)
      ANIMS=idle,bash ...                          just those animations (preview only)
      Writes into ../sprites/enemies/shieldbearer/:
        shieldbearer_sheet.png    the man, 8 rows (S SE E NE N NW W SW) x 51 columns
        shieldbearer_shield.png   the shield on its own, toppling to the floor: a row per facing, 5 frames (upright -> flat on
                                  its back, the face up), what he drops when he dies
        shieldbearer_shadow.png, shieldbearer_sheet.json

A lean, hunched man about a third taller than the knight. The corruption went through him differently from the Forsworn: his
shield arm has grown into the shield's straps (the forearm gone black, roots of rot spreading out of it over the back of the
boards and creeping round the rim onto the face); his back has swollen into a pale, veined hump over his right shoulder; his
right eye socket has burst into an ember-lit growth pushing out under the rim of a dented nasal helm. A mail coif, a torn
hauberk, a rag of a surcoat, bare clawed feet. In his right hand a falchion.
The shield is the big medieval kite: a rounded top tapering to a point, as tall as the knight. Battered boards under a steel
rim, faded red paint with a pale cross on it, flaked to the wood in places, a dent and three claw gouges through the paint, an
iron boss at the crossing. It is a flat panel (the renderer's polygons, depth-tested against the body) lit as if curved, the rim
a ring of steel capsules round it so it never vanishes edge-on; its device, flaking and gouges are decals found per pixel in the
shield's own frame, so they stay on it as it turns and swings.

Built like the Forsworn (make_brute.py): a 3D rig posed every frame, sculpted from round shapes melted together, ray-marched to
pixels, three flat tones per material lit from the upper left, one near-black outline; frames 144 x 144, feet on row 104 at
column 72 (the Forsworn's frame, so his decal passes work unchanged here).
"""
import math, os, sys, json
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, put, ik, v, add, sub, scl, nrm, dot, cross, lerp,
                       roty, rotx, INK, LIGHT, fillpoly)
from make_demon import EYE, EYEW, EMBER, FIRE2, CRACK, CRACK2, seal, rotz
import make_brute as MB
from make_brute import (STEEL, BLADE, IRON, GRIP, MAIL, FACE, BRUISE, ROT, CLAW, LEATHER, SPUR, VEIN, separate, limb_marks,
                        ell_marks, bruise, _ell_unit, _poly_dist, _view_pts, rod, hk, smooth)

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'enemies', 'shieldbearer'))
W = H = 144
FX, FY = 72, 104
SCALE = 1.75
HS = 1.25                                                           # the head drawn a quarter bigger than the rig: it has to read

# ---------------------------------------------------------------- materials (the Forsworn's, and these)
# his skin: sallower than the Forsworn's ash, the same violet shade
SKIN = Mat(0x483a3a, 0x766458, 0x9e8a74, hi=0xb8a48a, line=0x20161f, rim=0xc0ae9c, cuts=(0.04, 0.42, 0.96), ao=0.3, rimcut=0.3)
HUMP = Mat(0x4c3a40, 0x7c6862, 0xa6928a, hi=0xc0ae9e, line=0x20161f, rim=0xc4b2aa, cuts=(0.02, 0.4, 0.92), ao=0.25, rimcut=0.3)
HSTEEL = Mat(0x1f2330, 0x3c4558, 0x67748c, hi=0xaab4c4, line=0x0e1018, rim=0x8e9cb2, cuts=(0.06, 0.48, 0.9), ao=0.2, rimcut=0.3)   # his helm and the rim: old steel, darker than the knight's
RIM = Mat(0x262a36, 0x4a5468, 0x7c889c, hi=0xc0cad6, line=0x0e1018, cuts=(0.0, 0.45, 0.86), ao=0.1)
LINEN = Mat(0x302820, 0x4a3e30, 0x65553f, line=0x1a1410, cuts=(-0.1, 0.35, 9), ao=0.3)          # the surcoat: undyed, filthy
# the shield's face: faded oxblood paint (dull, so the shader doesn't bloom it), its device a pale bone-ochre, bare wood where
# the paint is gone; its back: dark boards
PAINT = Mat(0x3a181b, 0x642824, 0x863c2e, hi=0x9c5038, line=0x170a0c, cuts=(-0.2, 0.28, 0.8))
DEVICE = Mat(0x6a5c48, 0x9c8a68, 0xb8a47e, hi=0xc8b48c, line=0x2a2018, cuts=(-0.2, 0.28, 0.8))
WOOD = Mat(0x2a1c14, 0x45301f, 0x5e432c, hi=0x6e5034, line=0x160e0a, cuts=(-0.2, 0.28, 0.8))
WOODB = Mat(0x22170f, 0x3a281a, 0x553c26, line=0x120c08, cuts=(-0.1, 0.38, 9), ao=0.2)
FALCH = Mat(0x343a4c, 0x667084, 0x9aa6b8, hi=0xdce2ea, line=0x101219, cuts=(0.0, 0.42, 0.86), ao=0.1)
GOUGE, GOUGE_LIP = (22, 12, 10), (150, 116, 80)
MB.SKIN = SKIN                                                      # (the Forsworn's bruise pass reads its module's skin)


def _wood_tex(d):
    """the back's boards: a dark seam every board, running down the shield"""
    return np.zeros(len(d['q']))


# ---------------------------------------------------------------- the animations
COLS = ([('idle', i) for i in range(8)] + [('walk', i) for i in range(10)] + [('block', i) for i in range(3)] +
        [('bash', i) for i in range(7)] + [('chop', i) for i in range(7)] + [('broken', i) for i in range(6)] +
        [('hurt', i) for i in range(2)] + [('death', i) for i in range(8)])
ANIMS = {}
_c = 0
for k, n, ms, loop in (('idle', 8, 150, True), ('walk', 10, 100, True), ('block', 3, [70, 140, 170], False),
                       ('bash', 7, [150, 230, 200, 70, 110, 160, 180], False),
                       ('chop', 7, [140, 230, 190, 60, 120, 160, 180], False),
                       ('broken', 6, [90, 140, 260, 260, 200, 200], False), ('hurt', 2, [90, 160], False),
                       ('death', 8, [90, 120, 140, 160, 120, 100, 120, 400], False)):
    ANIMS[k] = {'from': _c, 'frames': n, 'ms': ms, 'loop': loop}; _c += n

# drivers. sh: the shield's centre from the pelvis (turned with his yaw, not his lean: he holds it upright); syaw, spitch, sroll:
# its turn (syaw > 0: its face toward his left; spitch < 0: its top back); hR: the sword hand; wd: the falchion's direction
G0 = dict(sh=(0.8, 2.0, 6.2), syaw=-0.2, spitch=-0.24, sroll=0.0)
BASE = dict(crouch=0.32, lean=0.3, yaw=0.0, roll=0.0, lunge=0.0, sway=0.0, br=0.0, stride=0.0, legs=None, spread=0.0,
            hR=(-5.4, 8.0, 2.4), wd=(-0.15, -0.55, 0.82), hL=None, mouth=0.15, glow=0.5, hpitch=0.0, tremble=0.0,
            kneel=0.0, fall=0.0, side=0.0, shield=True, **G0)
BLOCK = [dict(sh=(1.5, 2.1, 4.0), spitch=-0.42, syaw=0.1, lean=0.08, lunge=-1.2, crouch=0.5, hpitch=0.35, mouth=0.7, glow=0.9,
              hR=(-5.6, 9.4, 1.8), wd=(-0.1, 0.8, 0.55), spread=0.5),
         dict(sh=(1.6, 1.6, 4.9), spitch=-0.24, lean=0.36, lunge=-0.7, crouch=0.62, hpitch=-0.05, mouth=0.4, glow=0.7, spread=0.6,
              hR=(-5.2, 9.6, 2.8)),
         dict(sh=(1.7, 1.7, 5.6), spitch=-0.17, lean=0.32, lunge=-0.3, crouch=0.45, mouth=0.2, spread=0.3)]
BASH = [dict(crouch=0.55, lean=0.42, yaw=0.22, sh=(2.2, 1.4, 4.8), syaw=0.3, spitch=-0.1, hR=(-5.2, 9.0, 1.0), wd=(-0.2, 0.7, 0.6), mouth=0.4, spread=0.4),
        dict(crouch=0.7, lean=0.5, yaw=0.48, lunge=-0.8, sh=(2.9, 1.1, 3.6), syaw=0.5, spitch=-0.06, hR=(-5.4, 8.0, -1.4), wd=(-0.3, 0.6, -0.5), mouth=1.0, glow=1.0, hpitch=0.1, spread=0.7),
        dict(crouch=0.72, lean=0.52, yaw=0.5, lunge=-0.9, sh=(2.9, 1.0, 3.5), syaw=0.52, spitch=-0.06, hR=(-5.4, 8.0, -1.5), wd=(-0.3, 0.6, -0.5), mouth=1.0, glow=1.0, hpitch=0.1, spread=0.7, tremble=1),
        dict(crouch=0.5, lean=0.55, yaw=-0.28, lunge=2.6, sh=(0.9, 1.9, 9.4), syaw=-0.08, spitch=-0.02, hR=(-5.0, 8.6, 1.0), wd=(-0.4, 0.5, 0.2), mouth=1.0, glow=1.0, spread=1.0),
        dict(crouch=0.46, lean=0.5, yaw=-0.32, lunge=3.4, sh=(0.7, 2.0, 10.0), syaw=-0.1, spitch=0.0, hR=(-5.0, 8.4, 1.6), wd=(-0.4, 0.5, 0.2), mouth=0.8, glow=0.9, spread=1.0),
        dict(crouch=0.45, lean=0.4, yaw=-0.12, lunge=2.4, sh=(1.3, 1.7, 7.4), syaw=0.05, spitch=-0.1, hR=(-5.0, 9.4, 2.6), mouth=0.4, glow=0.7, spread=0.7),
        dict(crouch=0.38, lean=0.32, yaw=0.0, lunge=1.2, sh=(1.6, 1.7, 6.2), mouth=0.2, spread=0.4)]
CHOP = [dict(hR=(-5.4, 14.6, 2.0), wd=(-0.25, 0.92, -0.2), sh=(1.9, 1.3, 5.8), crouch=0.34, lean=0.24, yaw=-0.12, mouth=0.4, spread=0.3),
        dict(hR=(-4.2, 18.4, -0.6), wd=(-0.1, 0.45, -0.88), sh=(2.2, 1.2, 5.6), syaw=0.22, crouch=0.28, lean=0.08, yaw=-0.34, lunge=-0.6, hpitch=0.22, mouth=0.9, glow=1.0, spread=0.5),
        dict(hR=(-4.1, 18.6, -1.0), wd=(-0.1, 0.4, -0.91), sh=(2.2, 1.2, 5.6), syaw=0.22, crouch=0.28, lean=0.04, yaw=-0.38, lunge=-0.8, hpitch=0.28, mouth=1.0, glow=1.0, spread=0.5, tremble=1),
        dict(hR=(-4.5, 14.8, 7.6), wd=(0.12, 0.05, 0.99), sh=(2.3, 0.9, 5.8), syaw=0.25, crouch=0.42, lean=0.42, yaw=0.22, lunge=1.4, mouth=1.0, glow=1.0, spread=0.9),
        dict(hR=(-4.2, 9.4, 8.8), wd=(0.22, -0.72, 0.66), sh=(2.3, 0.9, 5.7), syaw=0.25, crouch=0.62, lean=0.6, yaw=0.32, lunge=2.0, mouth=0.8, glow=0.9, spread=1.0, hpitch=-0.1),
        dict(hR=(-4.6, 9.2, 7.8), wd=(0.2, -0.6, 0.77), sh=(2.1, 1.1, 5.8), crouch=0.55, lean=0.5, yaw=0.24, lunge=1.6, mouth=0.4, glow=0.7, spread=0.8),
        dict(hR=(-5.0, 9.8, 4.6), wd=(0.12, 0.5, 0.86), crouch=0.4, lean=0.34, yaw=0.08, lunge=0.8, mouth=0.2, spread=0.4)]
BROKEN = [dict(sh=(6.6, 0.9, 2.4), syaw=1.25, spitch=0.15, sroll=0.35, yaw=0.42, lean=-0.06, lunge=-1.6, crouch=0.42, hpitch=0.45, mouth=1.0, glow=1.0, roll=-0.1,
               hR=(-8.0, 10.0, 0.6), wd=(-0.6, -0.3, 0.7), spread=0.7),
          dict(sh=(7.0, 0.1, 0.8), syaw=1.5, spitch=0.25, sroll=0.6, yaw=0.5, lean=0.06, lunge=-2.1, crouch=0.55, hpitch=0.3, mouth=0.8, glow=0.9, roll=-0.14,
               hR=(-7.6, 8.4, 1.2), wd=(-0.4, -0.7, 0.55), spread=0.9),
          dict(sh=(6.4, -0.8, 1.4), syaw=1.35, spitch=0.3, sroll=0.5, yaw=0.38, lean=0.38, lunge=-1.8, crouch=0.68, hpitch=-0.12, mouth=0.5, glow=0.7, roll=-0.06,
               hR=(-6.4, 6.4, 2.4), wd=(-0.1, -0.9, 0.4), spread=0.8),
          dict(sh=(6.3, -0.6, 1.8), syaw=1.32, spitch=0.28, sroll=0.48, yaw=0.32, lean=0.44, lunge=-1.6, crouch=0.72, hpitch=-0.2, mouth=0.7, glow=0.8, roll=-0.02, sway=0.4,
               hR=(-6.2, 6.2, 2.6), wd=(-0.1, -0.9, 0.4), spread=0.8, tremble=1),
          dict(sh=(4.4, 0.8, 4.0), syaw=0.8, spitch=0.0, sroll=0.2, yaw=0.18, lean=0.36, lunge=-1.0, crouch=0.55, hpitch=0.05, mouth=0.4, glow=0.7,
               hR=(-5.8, 8.4, 2.8), wd=(0.0, 0.3, 0.95), spread=0.5),
          dict(sh=(2.4, 1.5, 5.5), syaw=0.3, spitch=-0.1, yaw=0.05, lean=0.32, lunge=-0.5, crouch=0.42, mouth=0.25, glow=0.6, hR=(-5.2, 9.8, 3.2), spread=0.3)]
HURT = [dict(lean=0.1, lunge=-1.3, hpitch=0.38, mouth=0.7, crouch=0.42, sh=(1.8, 1.9, 4.6), spitch=-0.3, glow=0.9, hR=(-5.6, 9.6, 2.0)),
        dict(lean=0.26, lunge=-0.8, hpitch=0.15, mouth=0.35, crouch=0.48, sh=(1.7, 1.7, 5.2), spitch=-0.2)]
# dying: the shield is already gone from him (it drops on its own); his arm ends in torn roots. Thrown back, he reels, drops to
# his knees and goes over on his face
DEATH = [dict(shield=False, lean=-0.12, lunge=-1.8, hpitch=0.6, mouth=1.0, crouch=0.36, roll=0.1, hL=(7.4, 12.6, 0.6), hR=(-7.4, 12.0, 0.4), wd=(-0.5, 0.6, -0.3), glow=1.0, spread=0.6),
         dict(shield=False, lean=0.18, lunge=-2.3, hpitch=0.3, mouth=0.7, crouch=0.78, roll=0.06, yaw=-0.12, hL=(6.6, 9.0, 1.6), hR=(-6.6, 8.0, 2.0), wd=(-0.3, -0.5, 0.8), glow=0.7, spread=0.9),
         dict(shield=False, lean=0.4, lunge=-1.0, hpitch=-0.1, mouth=0.5, crouch=1.0, kneel=0.6, hL=(5.6, 5.0, 3.4), hR=(-5.8, 4.4, 3.6), wd=(0.2, -0.6, 0.77), glow=0.5),
         dict(shield=False, lean=0.55, lunge=0.0, hpitch=-0.35, mouth=0.4, crouch=1.0, kneel=1.0, hL=(4.8, 3.0, 5.0), hR=(-5.0, 2.6, 4.6), wd=(0.3, -0.5, 0.8), glow=0.4),
         dict(shield=False, lean=0.6, lunge=0.3, hpitch=-0.3, mouth=0.3, crouch=1.0, kneel=1.0, fall=0.4, side=0.25, hL=(5.4, 4.0, 6.0), hR=(-5.6, 6.0, 7.0), wd=(0.2, -0.3, 0.9), glow=0.3),
         dict(shield=False, lean=0.6, lunge=0.4, hpitch=-0.2, mouth=0.4, crouch=1.0, kneel=1.0, fall=0.95, side=0.25, hL=(5.0, 3.0, 8.0), hR=(-5.0, 9.0, 9.0), wd=(0.3, 0.0, 0.95), glow=0.25),
         dict(shield=False, lean=0.5, lunge=0.4, hpitch=0.1, mouth=0.6, crouch=1.0, kneel=1.0, fall=1.42, side=0.25, hL=(4.6, 3.0, 9.0), hR=(-4.6, 11.0, 10.4), wd=(0.4, 0.0, 0.9), glow=0.15),
         dict(shield=False, lean=0.5, lunge=0.4, hpitch=0.2, mouth=0.7, crouch=1.0, kneel=1.0, fall=1.56, side=0.25, hL=(4.6, 2.6, 9.4), hR=(-4.4, 11.4, 10.8), wd=(0.4, 0.0, 0.9), glow=0.0)]
TABLES = {'block': BLOCK, 'bash': BASH, 'chop': CHOP, 'broken': BROKEN, 'hurt': HURT, 'death': DEATH}


def drivers(kind, i):
    D = dict(BASE)
    if kind == 'idle':
        ph = i / 8 * 2 * math.pi; br = (1 - math.cos(ph)) / 2
        D.update(br=br, crouch=0.3 + 0.1 * br, lean=0.3 - 0.03 * br, hR=(-5.4, 8.0 + 0.4 * br, 2.4), sh=(0.8, 2.0 - 0.25 * br, 6.2),
                 glow=0.35 + 0.55 * br, mouth=0.12 + 0.2 * br, hpitch=0.05 * br)
    elif kind == 'walk':
        ph = i / 10 * 2 * math.pi; s, c = math.sin(ph), math.cos(ph)
        D.update(stride=1.0, legs=((s, max(0.0, c)), (-s, max(0.0, -c))), sway=0.6 * s, crouch=0.34 + 0.22 * math.sin(ph - 1.7) ** 2,
                 roll=0.06 * s, yaw=0.08 * s, lean=0.36, hR=(-5.4 + 0.2 * s, 8.0 + 0.3 * math.cos(2 * ph), 2.4 - 0.9 * s),
                 sh=(0.8, 2.0 + 0.25 * math.cos(2 * ph), 6.4), syaw=-0.2 - 0.05 * s, glow=0.6, mouth=0.25, hpitch=0.04 * c)
    else:
        T = TABLES[kind]; D.update(T[min(i, len(T) - 1)])
    if D['tremble']:
        D['lunge'] += 0.2 * D['tremble']; D['roll'] += 0.02 * D['tremble']
    return D


# ---------------------------------------------------------------- the pose
HIP = 10.6
THIGH, SHIN = 5.7, 5.4
UPL, FOL = 3.9, 3.7            # the shield arm
UPR, FOR = 4.1, 3.8            # the sword arm
# the kite shield, in its own frame (w: across, toward his left as he holds it; u: up it): a rounded top over the widest part,
# the sides curving in to the point
UT, UB, UW, W0 = 7.0, -10.4, 3.5, 5.0
L_GRIP, L_FALCH = 2.0, 9.4                                      # the falchion: grip, blade (rig units)


def shield_hw(u):
    if u >= UW: return W0 * math.sqrt(max(0.0, 1 - ((u - UW) / (UT - UW)) ** 2))
    s = (UW - u) / (UW - UB)
    return W0 * max(0.0, 1 - s ** 1.75)


def shield_outline(n=22):
    """the outline (w, u) round the shield: down his right side from the top, up his left; a bite out of the rim low on his left"""
    us = [UT - (UT - UB) * (1 - math.cos(k / n * math.pi)) / 2 for k in range(n + 1)]
    right = [(-shield_hw(u), u) for u in us]
    left = [(shield_hw(u), u) for u in reversed(us)]
    pts = right[:-1] + [(0.0, UB)] + left[1:-1]
    out = []
    for w_, u in pts:                                               # the bite: a notch hacked out of the edge
        if w_ > 0 and abs(u + 3.2) < 0.9: w_ -= 0.7 * (1 - abs(u + 3.2) / 0.9)
        out.append((w_, u))
    return out


def shield_frame(D, J, yaw):
    """the shield's centre and axes (w, u, n) from the drivers: held with the pelvis and his yaw, upright whatever his lean"""
    sx, sy, sz = D['sh']
    c = add(J['pel'], roty([sx, sy, sz], yaw * 0.85))
    ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    ax = [rotz(a, -D['sroll']) for a in ax]
    ax = [rotx(a, D['spitch']) for a in ax]
    ax = [roty(a, D['syaw'] + yaw * 0.85) for a in ax]
    return c, nrm(ax[0]), nrm(ax[1]), nrm(ax[2])


def pose(kind, i):
    D = drivers(kind, i); J = {'D': D}
    cr = D['crouch']; lean, yaw, roll, lunge = D['lean'], D['yaw'], D['roll'], D['lunge']
    kneel = D['kneel']
    py = HIP - 2.2 * cr - 4.0 * kneel + 0.35 * D['br']
    pel = v(D['sway'], py, lunge)
    T = lambda p: roty(rotz(rotx(p, lean, pel), roll, pel), yaw, pel)
    T0 = lambda p: roty(rotx(p, lean * 0.25, pel), yaw * 0.4, pel)
    J['pel'] = pel
    b = D['br']
    J['waist'] = T(add(pel, [0, 2.8, 0.2]))
    J['chest'] = T(add(pel, [0, 6.3 + 0.3 * b, 0.4]))
    J['hump'] = T(add(pel, [-1.6, 8.0 + 0.4 * b, -2.0]))
    J['neck'] = T(add(pel, [0.1, 8.6 + 0.3 * b, 1.6]))
    J['shL'] = T(add(pel, [4.1, 7.5 + 0.3 * b, 0.4]))
    J['shR'] = T(add(pel, [-4.2, 7.8 + 0.4 * b, 0.2]))
    J['belt'] = T(add(pel, [0, 1.3, 0.2]))
    hp = D['hpitch'] + 0.05 - 0.3 * (lean - 0.3)
    J['head'] = T(add(pel, [0.15, 10.2 + 0.3 * b - 0.5 * max(0, -D['hpitch']), 3.0 + 0.3 * lean]))
    ax = lambda d: roty(rotz(rotx(d, lean), roll), yaw)
    J['axes'] = (nrm(ax([1, 0, 0])), nrm(ax([0, 1, 0])), nrm(ax([0, 0, 1])))
    hs = J['axes'][0]; hu0 = nrm(ax([0, math.cos(-lean + hp + 0.2), -math.sin(-lean + hp + 0.2)]))
    hf = nrm(cross(hs, hu0)); hu = nrm(cross(hf, hs))
    J['haxes'] = (hs, hu, hf)
    for side in 'LR':
        o = 1 if side == 'L' else -1
        hip = T0(add(pel, [o * 2.6, -0.5, -0.2]))
        legs = D['legs'] or ((0.15, 0.0), (-0.12, 0.0))
        sw, lift = legs[0] if side == 'L' else legs[1]
        spread = D['spread']
        if kneel > 0:
            foot = lerp(v(o * (3.6 + 0.6 * spread), 1.2, 0.8), v(o * 3.4, 0.8, -5.0 + lunge * 0.5), kneel)
            pole = [o * 0.3, -0.4 * kneel, 1.0]
        else:
            foot = v(o * (3.4 + 0.8 * spread) + D['sway'] * 0.3, 1.2 + 2.0 * lift,
                     4.0 * sw * (1 if D['stride'] else 0.6) + lunge * 0.5 + (1.6 * spread if o > 0 else -1.2 * spread))
            pole = [o * 0.35, 0.0, 1.0]
        knee, foot = ik(hip, foot, THIGH, SHIN, pole)
        J['hip' + side], J['knee' + side], J['foot' + side] = hip, knee, foot
    # the shield and the arm that has grown into it
    J['shield'] = D['shield']
    if D['shield']:
        c, sw_, su_, sn_ = shield_frame(D, J, yaw)
        J['sc'], J['sw'], J['su'], J['sn'] = c, sw_, su_, sn_
        tL = add(add(c, scl(sn_, -1.0)), add(scl(sw_, 0.9), scl(su_, 0.6)))           # the hand: in the straps behind the boss
        el, hd = ik(J['shL'], tL, UPL, FOL, nrm([1.0, -0.6, -0.2]))
    else:
        el, hd = ik(J['shL'], list(D['hL']), UPL, FOL, nrm(add(J['axes'][0], [0, -0.4, -0.6])))
    J['elL'], J['handL'] = el, hd
    hR = list(D['hR'])
    if D['tremble']: hR = add(hR, [0, 0.2 * D['tremble'], 0])
    el, hd = ik(J['shR'], hR, UPR, FOR, nrm(add(scl(J['axes'][0], -1.4), [0, -0.5, -0.5])))
    J['elR'], J['handR'] = el, hd
    wd = nrm(list(D['wd'])); J['wd'] = wd
    w0 = cross([0, 1, 0], wd); w0 = nrm(w0) if dot(w0, w0) > 1e-4 else J['axes'][0]
    J['wflat'] = w0                                                                   # the blade's flat (its edge to -n)
    J['wedge'] = nrm(cross(wd, w0))
    J['guard'] = add(hd, scl(wd, 0.9))
    J['tip'] = add(hd, scl(wd, 0.9 + 0.3 + L_FALCH))
    if D['fall'] > 0:
        f = D['fall']; sd_ = D['side']; piv = v(-1.0 * sd_, 1.4, (J['kneeL'][2] + J['kneeR'][2]) / 2)
        dr = nrm([-0.8 * sd_, 0.0, 1.0 - 0.45 * sd_]); axr = nrm(cross([0, 1, 0], dr))
        lift = 2.0 * math.sin(f) * (1 - 0.3 * sd_)
        R_ = lambda p, a, about=(0, 0, 0): add(about, rod(sub(p, about), axr, a))
        for k in list(J):
            if k in ('D', 'axes', 'haxes', 'wd', 'wflat', 'wedge', 'shield') or not isinstance(J[k], list) or len(J[k]) != 3: continue
            if k.startswith('knee') or k.startswith('foot'): continue
            J[k] = add(R_(J[k], f, piv), [0, lift * (0.4 if k.startswith('hip') else 1.0), 0])
        J['axes'] = tuple(nrm(rod(a, axr, f)) for a in J['axes']); J['haxes'] = tuple(nrm(rod(a, axr, f)) for a in J['haxes'])
        J['wd'] = nrm(rod(J['wd'], axr, f)); J['wflat'] = nrm(rod(J['wflat'], axr, f)); J['wedge'] = nrm(rod(J['wedge'], axr, f))
        J['guard'] = add(J['handR'], scl(J['wd'], 0.9)); J['tip'] = add(J['handR'], scl(J['wd'], 1.2 + L_FALCH))
        for k in ('guard', 'tip'):
            if J[k][1] < 0.6: J[k] = [J[k][0], 0.6, J[k][2]]
    return J


# ---------------------------------------------------------------- the shield
def SP(J, w_, u, n_=0.0):
    return add(J['sc'], add(add(scl(J['sw'], w_), scl(J['su'], u)), scl(J['sn'], n_)))


def shield_local(J, p):
    r = sub(p, J['sc']); return dot(r, J['sw']), dot(r, J['su']), dot(r, J['sn'])


def shield(S, J, V, roots=True):
    """the kite shield: its face (or its back) a panel lit as if curved, a steel rim round it, an iron boss; behind it the
    straps and the roots of his arm"""
    viewer = [0, 0.5, 1.0]
    face_on = dot(V.n(J['sn']), viewer) > 0                          # is the painted face the side we see?
    J['face_on'] = face_on
    ol = shield_outline()
    pts = [SP(J, w_, u) for w_, u in ol]
    sn_v = V.n(J['sn'])
    base = dot(nrm(sn_v if face_on else scl(sn_v, -1)), LIGHT)

    def shade(xx, yy, z, back_):
        p = V.winv([xx, 0.5 * z - yy, z])
        w_, u, _ = shield_local(J, p)
        hw = max(0.4, shield_hw(u))
        a = 0.75 * w_ / W0                                             # curved: its sides bend back round him
        nc = add(scl(J['sn'], math.cos(a)), scl(J['sw'], math.sin(a)))
        if not face_on: nc = scl(nc, -1)
        s_ = dot(nrm(V.n(nc)), LIGHT) - base
        edge = hw - abs(w_)
        if face_on:
            if edge < 0.7 or u > UT - 0.6: s_ -= 0.16                  # grime along the rim
        else:
            if abs(((w_ + W0) % 2.3) - 1.15) > 1.0: s_ -= 0.45         # the boards' seams
        return s_
    S.poly(pts, PAINT if face_on else WOODB, shade=shade, tag='shield')
    # the rim: steel capsules round the outline (a little proud of the face)
    ids = []
    N = len(ol)
    for k in range(N):
        a0, a1 = ol[k], ol[(k + 1) % N]
        ids.append(S.cap(SP(J, a0[0], a0[1], 0.05), SP(J, a1[0], a1[1], 0.05), 0.52, 0.52, RIM, tag='rim'))
    for a, b in zip(ids, ids[1:] + ids[:1]): S.join(a, b, 0.3)
    J['rim_ids'] = ids
    # the boss at the crossing: an iron dome on the face; behind it, the grip
    J['boss'] = S.ell(SP(J, 0.0, 2.2, 0.35), (1.05, 1.05, 0.55), IRON, axes=(J['sw'], J['su'], J['sn']))
    # the straps behind: two enarmes across the back and the guige up to the top corners
    S.cap(SP(J, -2.6, 1.4, -0.6), SP(J, 3.2, 1.0, -0.6), 0.4, 0.4, LEATHER)
    S.cap(SP(J, -2.2, -1.6, -0.6), SP(J, 3.0, -1.4, -0.6), 0.4, 0.4, LEATHER)
    S.cap(SP(J, -3.4, 4.6, -0.5), SP(J, 0.0, 0.0, -0.5), 0.3, 0.3, LEATHER)
    S.cap(SP(J, 3.4, 4.6, -0.5), SP(J, 0.0, 0.0, -0.5), 0.3, 0.3, LEATHER)
    if roots:
        # the roots of his arm, spread out over the back boards (they grow out of the black forearm along the straps)
        R = []
        for (u0, w0_), path in (((0.6, 0.9), [(1.6, 3.0), (2.6, 4.6), (2.2, 6.0)]), ((0.6, 0.9), [(-1.0, 2.2), (-2.6, 2.8), (-3.4, 4.4)]),
                                ((0.6, 0.9), [(-1.2, -0.6), (-2.8, -2.0), (-2.6, -4.2)]), ((0.6, 0.9), [(2.2, -0.8), (3.2, -2.6), (2.4, -5.0), (1.4, -6.6)]),
                                ((0.6, 0.9), [(0.4, 2.8), (-0.6, 4.6)])):
            prev = SP(J, w0_, u0, -0.75); r0 = 0.5
            for k, (w_, u) in enumerate(path):
                q = SP(J, w_, u, -0.62); r1 = max(0.16, 0.5 - 0.12 * (k + 1))
                R.append(S.cap(prev, q, r0, r1, ROT)); prev = q; r0 = r1
        # and two that have crept round the rim at his left (by his elbow) onto the painted face
        for u0, path in ((1.2, [(0.25, 0.0), (-0.6, 0.4), (-1.5, 0.15), (-2.1, -0.4)]), (-1.4, [(0.2, 0.0), (-0.7, -0.3), (-1.4, -0.9)])):
            hw = shield_hw(u0); prev = SP(J, hw + 0.3, u0, -0.7); r0 = 0.42
            pts_ = [SP(J, hw + 0.45, u0, 0.15)] + [SP(J, hw + dw, u0 + du, 0.42) for dw, du in path]
            for k, q in enumerate(pts_):
                r1 = max(0.17, 0.42 - 0.07 * k)
                R.append(S.cap(prev, q, r0, r1, ROT)); prev = q; r0 = r1
        J['root_ids'] = R
        S.chain(R, 0.15)
    return ids


def shield_decals(F, key, S, J, V):
    """the face's paint: a pale cross (worn), flaking to bare wood at the bottom and at the edges, a dent, three claw gouges
    raking down through it; rivets in the rim. Found per pixel in the shield's own frame"""
    pid = None
    for k, pl in enumerate(S.polys):
        if pl.get('tag') == 'shield': pid = 10000 + k
    if pid is None or not J.get('face_on'): return
    ys, xs = np.nonzero((F.pid == pid) & (key >= 0))
    if not len(ys): return
    Q = _view_pts(F, ys, xs)
    pts = np.array([V.winv(list(q)) for q in Q])
    r = pts - np.array(J['sc'])
    w_ = r @ np.array(J['sw']); u = r @ np.array(J['su'])
    pal = {hk(c): i for i, c in enumerate(PAINT.t)}; pal[hk(PAINT.line)] = -1
    cur = key[ys, xs]
    idx = np.array([pal.get(int(c), -2) for c in cur])
    # the device: a pale cross, its arms meeting at the boss
    cross_ = ((np.abs(w_) < 1.0) & (u < 5.9) & (u > -7.2)) | ((np.abs(u - 2.2) < 0.9) & (np.abs(w_) < 4.2))
    # worn: a scrape across the cross where the paint has rubbed off it (a band, deliberate, not noise)
    scrape = np.abs((u - 0.9 * w_) - (-4.2)) < 0.55
    # flaked to the wood: the point, and two patches off the edges
    hw = np.array([shield_hw(x) for x in u])
    flake = (u < UB + 2.9 + 0.7 * np.sin(w_ * 2.4)) | ((w_ < -hw + 1.2) & (np.abs(u - 4.2) < 1.1))
    def remap(m, M):
        for i in range(4):
            sel = m & (idx == i); key[ys[sel], xs[sel]] = hk(M.t[i])
        sel = m & (idx == -1); key[ys[sel], xs[sel]] = hk(M.line)
    remap(cross_ & ~flake, DEVICE)
    remap(flake, WOOD)
    # a dent: a dark pit with a lit lower-right lip
    dd = np.hypot(w_ - 2.4, (u + 1.6) * 1.2)
    pit = (dd < 0.75); lip = (dd >= 0.75) & (dd < 1.2) & ((w_ - 2.4) + (u + 1.6) * -1 > 0.4)
    key[ys[pit], xs[pit]] = np.where(np.isin(key[ys[pit], xs[pit]], [hk(c) for c in DEVICE.t]), hk(DEVICE.t[0]), hk(PAINT.t[0]))
    key[ys[lip], xs[lip]] = np.where(np.isin(key[ys[lip], xs[lip]], [hk(c) for c in DEVICE.t]), hk(DEVICE.t[2]), hk(PAINT.t[2]))
    # claw gouges: three rakes from high on his right down toward the point, through the paint into the wood (a dark cut, a
    # splintered pale lip on its lower side)
    P = np.stack([w_, u], 1)
    for k in range(3):
        o = (k - 1) * 1.45
        a0 = np.array([-3.0 + o, 0.6 + o * 0.35]); a1 = np.array([-0.2 + o * 0.8, -5.4 + o * 0.3])
        ab = a1 - a0
        t = np.clip(((P - a0) @ ab) / (ab @ ab), 0, 1); dist = np.linalg.norm(P - (a0 + t[:, None] * ab), axis=1)
        nside = (P - a0) @ np.array([ab[1], -ab[0]]) / np.linalg.norm(ab)
        on = (t > 0.06 + 0.1 * k) & (t < 0.94 - 0.08 * (2 - k))
        core = (dist < 0.3) & on
        lipm = (dist >= 0.3) & (dist < 0.58) & (nside > 0) & on
        key[ys[lipm], xs[lipm]] = hk(GOUGE_LIP)
        key[ys[core], xs[core]] = hk(GOUGE)


def rim_rivets(F, key, S, J):
    """rivets round the rim: a light point every few capsules where the rim faces up"""
    ids = J.get('rim_ids') or []
    for n, rid in enumerate(ids):
        if n % 3: continue
        ys, xs = np.nonzero((F.pid == rid) & np.isin(key, [hk(c) for c in RIM.t[1:]]))
        if not len(ys): continue
        j = len(ys) // 2
        key[ys[j], xs[j]] = hk(RIM.t[3])


# ---------------------------------------------------------------- the falchion
def falchion(S, J):
    """a short heavy single-edged blade, broadening to a clipped point: a leather grip, an iron cross and pommel, the blade a
    flat panel (its edge ground bright, a dark fuller along the back) with a thin spine so it never vanishes edge-on"""
    wd, Hd, fl, ed = J['wd'], J['handR'], J['wflat'], J['wedge']
    S.cap(add(Hd, scl(wd, -1.4)), add(Hd, scl(wd, 0.8)), 0.42, 0.42, GRIP)
    S.ell(add(Hd, scl(wd, -1.7)), (0.62, 0.62, 0.62), IRON)
    g0 = J['guard']
    S.cap(add(g0, scl(fl, 1.7)), add(g0, scl(fl, -1.7)), 0.38, 0.38, IRON)
    b0 = add(g0, scl(wd, 0.3))
    L = L_FALCH
    # the edge (-ed side) swells toward the tip, the back (+ed) runs straight then is clipped down to the point
    edge = [(u, 0.9 + 0.75 * math.sin(min(1.0, u / 0.8) * math.pi / 2) ** 1.4) for u in [k / 20 for k in range(21)]]
    edge = [(u, w_ if u < 0.86 else w_ * (1 - (u - 0.86) / 0.14) ** 0.7) for u, w_ in edge]
    back = [(u, 0.62 if u < 0.7 else 0.62 * (1 - (u - 0.7) / 0.3)) for u in [k / 20 for k in range(21)]]
    pts = [add(add(b0, scl(wd, u * L)), scl(ed, -w_)) for u, w_ in edge]
    pts += [add(add(b0, scl(wd, u * L)), scl(ed, w_)) for u, w_ in reversed(back)]
    V = S.V

    def shade(xx, yy, z, back_):
        p = V.winv([xx, 0.5 * z - yy, z]); r = sub(p, b0)
        a = dot(r, ed); u = dot(r, wd) / L
        s_ = 0.0
        if a < -1.0: s_ += 0.85                                     # the ground edge
        elif a < -0.4: s_ += 0.15
        if 0.15 < a < 0.45 and u < 0.68: s_ -= 0.5                   # the fuller
        return s_
    pts = pts[-1:] + pts[:-1]                                       # (the panel's plane is taken from its first three points: not three in a row)
    S.poly(pts, FALCH, shade=shade)
    S.cap(b0, add(b0, scl(wd, L * 0.97)), 0.34, 0.22, FALCH)


# ---------------------------------------------------------------- the sculpt
def sculpt(theta, kind, i):
    V = View(theta, SCALE); J = pose(kind, i); S = Sculpt(V)
    S.neps = 1.3; S.aos = 0.7; S.smooth = 2
    D = J['D']; sx, up, fw = J['axes']; ax = (sx, up, fw)
    ids = {}
    pel, wst, chs, hmp = J['pel'], J['waist'], J['chest'], J['hump']
    # ---- the trunk: lean, under a torn hauberk
    ids['pel'] = S.ell(add(pel, scl(up, 0.5)), (3.5, 2.5, 2.7), MAIL, axes=ax)
    ids['waist'] = S.ell(wst, (3.1, 2.7, 2.5), MAIL, axes=ax)
    ids['chest'] = S.ell(chs, (3.8, 3.1, 2.8), MAIL, axes=ax)
    S.melt([ids['pel'], ids['waist'], ids['chest']], 1.5)
    # the hump: his back swollen up over the right shoulder, pale and veined, a boil of rot in it, two short spurs through it
    HM = lambda p: add(hmp, add(add(scl(sx, p[0]), scl(up, p[1])), scl(fw, p[2])))
    ids['hump'] = S.ell(hmp, (3.8, 3.4, 3.3), HUMP, axes=ax)
    ids['hump2'] = S.ell(HM((-1.2, 1.4, 0.6)), (2.6, 2.4, 2.5), HUMP, axes=ax)
    S.melt([ids['hump'], ids['hump2'], ids['chest']], 1.6)
    rots = []; hot = []
    for p, r, h in (((0.6, 2.2, -1.6), (1.5, 1.3, 1.4), True), ((-2.4, 0.4, -1.8), (1.2, 1.3, 1.1), False), ((1.8, -0.8, -2.4), (1.1, 1.0, 1.0), False)):
        k = S.ell(HM(p), r, ROT, axes=ax); S.join(k, ids['hump'], 0.9); rots.append(k)
        if h: hot.append(k)
    for p, d, L_, r0 in (((-0.6, 2.6, -1.0), (-0.3, 1.0, -0.5), 3.0, 0.7), ((-2.2, 1.8, -0.2), (-0.8, 0.9, -0.2), 2.4, 0.6)):
        a0 = HM(p); dd = nrm(add(add(scl(sx, d[0]), scl(up, d[1])), scl(fw, d[2])))
        k = S.cap(a0, add(a0, scl(dd, L_)), r0, 0.1, SPUR); S.join(k, ids['hump'], 0.4)
    # belt, the hauberk's skirt, the rag of a surcoat front and back
    ids['belt'] = S.tor(J['belt'], up, 3.3, 0.45, LEATHER)
    ids['skirt'] = S.ell(add(J['belt'], scl(up, -2.6)), (3.9, 2.6, 3.2), MAIL, axes=ax)
    S.join(ids['skirt'], ids['pel'], 0.8)
    for sgn, hw0, hw1, L_ in ((1, 1.7, 1.3, 5.2), (-1, 2.8, 2.4, 6.0)):
        top_c = add(J['belt'], add(scl(fw, sgn * 3.25), scl(up, 1.6)))
        bot = add(top_c, add(v(0, -L_, 0), scl(fw, sgn * (0.5 + 0.5 * D['lean']))))
        bot = [bot[0], max(bot[1], 0.8), bot[2]]
        if D['fall'] > 0: bot = add(top_c, scl(nrm(add(scl(fw, -0.2 * sgn), scl(up, -1.0))), L_))
        rag = [add(top_c, scl(sx, -hw0)), add(top_c, scl(sx, hw0))]
        ragb = [(-1.0, -0.4), (-0.62, 0.5), (-0.35, -0.9), (-0.05, 0.3), (0.25, -1.2), (0.55, 0.1), (0.8, -0.7), (1.0, 0.2)]
        if sgn < 0: ragb = [(-u, d) for u, d in reversed(ragb)]
        for u, dd in reversed(ragb):
            rag.append(add(add(bot, scl(sx, u * hw1)), v(0, -dd * (1.7 if sgn > 0 else 1.0), 0)))
        S.poly(rag, LINEN, shade=lambda x, y, z, back: -0.1)
    # ---- the head: a dented nasal helm over a mail coif, the face under it; his right eye burst into an ember-lit growth
    hs, hu, hf = J['haxes']; hd = J['head']
    HP = lambda f, u_, s_: add(hd, scl(add(add(scl(hf, f), scl(hu, u_)), scl(hs, s_)), HS))
    R_ = lambda r: tuple(x * HS for x in r)
    hax = (hs, hu, hf)
    ids['neck'] = S.cap(J['neck'], HP(-0.6, -0.8, 0.0), 1.8, 1.7, MAIL)
    S.join(ids['neck'], ids['chest'], 1.1); S.join(ids['neck'], ids['hump'], 1.0)
    ids['coif'] = S.ell(HP(-0.55, -0.1, 0.0), R_((2.35, 2.45, 2.25)), MAIL, axes=hax)
    ids['face'] = S.ell(HP(0.75, -0.35, 0.1), R_((1.55, 1.9, 1.55)), FACE, axes=hax)
    ids['jaw'] = S.ell(HP(0.9, -1.65 - 0.4 * D['mouth'], 0.1), R_((1.25, 0.85, 1.1)), FACE, axes=hax)
    S.melt([ids['face'], ids['jaw']], 0.8); S.join(ids['face'], ids['coif'], 0.35); S.join(ids['coif'], ids['neck'], 1.0)
    ids['helm'] = S.ell(HP(-0.3, 1.25, 0.0), R_((2.35, 1.55, 2.45)), HSTEEL, axes=hax)
    ids['cone'] = S.cap(HP(-0.35, 2.2, 0.0), HP(-0.7, 3.9, 0.0), 1.45 * HS, 0.22 * HS, HSTEEL)
    S.join(ids['helm'], ids['cone'], 0.6)
    ids['nasal'] = S.cap(HP(2.0, 1.0, 0.0), HP(2.25, -0.55, 0.0), 0.3 * HS, 0.26 * HS, HSTEEL)
    S.join(ids['nasal'], ids['helm'], 0.25)
    # the growth: a swelling bursting out of the right socket, pushing up the helm's rim
    ids['grow'] = S.ell(HP(1.05, 0.15, -0.95), R_((1.15, 1.15, 1.0)), ROT, axes=hax)
    ids['grow2'] = S.ell(HP(0.35, 0.95, -1.7), R_((0.85, 0.8, 0.85)), ROT, axes=hax)
    S.join(ids['grow'], ids['face'], 0.5); S.join(ids['grow2'], ids['grow'], 0.5); S.join(ids['grow2'], ids['coif'], 0.4)
    hot += [ids['grow']]; rots += [ids['grow'], ids['grow2']]
    # ---- the sword arm: torn mail on the upper arm, the bare forearm black-veined, a clawed hand
    s3, e3, h3 = J['shR'], J['elR'], J['handR']
    ids['upR'] = S.cap(s3, e3, 1.55, 1.3, MAIL)
    ids['foR'] = S.cap(e3, h3, 1.3, 1.0, SKIN)
    ids['handR'] = S.ell(add(h3, scl(J['wd'], -0.1)), (1.05, 0.95, 1.05), SKIN)
    S.join(ids['upR'], ids['chest'], 1.1); S.join(ids['upR'], ids['foR'], 0.6); S.join(ids['foR'], ids['handR'], 0.6)
    S.join(ids['upR'], ids['hump'], 0.6)
    # ---- the shield arm: mail at the shoulder, the forearm gone to rot, grown into the straps
    s3, e3, h3 = J['shL'], J['elL'], J['handL']
    ids['upL'] = S.cap(s3, e3, 1.5, 1.25, MAIL)
    ids['foL'] = S.cap(e3, h3, 1.3, 1.05, ROT)
    S.join(ids['upL'], ids['chest'], 1.1); S.join(ids['upL'], ids['foL'], 0.7)
    rots.append(ids['foL'])
    if not D['shield']:
        # torn free of the shield: the hand is a stump of black roots
        dd = nrm(sub(h3, e3)); side_ = nrm(cross(dd, [0, 1, 0])) if abs(dd[1]) < 0.95 else [1, 0, 0]
        for o_, lift in ((-1, 0.3), (0, -0.4), (1, 0.4), (0.5, 1.0)):
            a0 = add(h3, scl(dd, 0.3)); a1 = add(add(a0, scl(dd, 1.8)), add(scl(side_, 0.8 * o_), [0, lift * 0.6, 0]))
            S.join(S.cap(a0, a1, 0.5, 0.15, ROT), ids['foL'], 0.35)
    # ---- legs: mail to the knee, bare shins (the right one veined black), wide clawed feet
    for side in 'LR':
        o = 1 if side == 'L' else -1
        h_, k_, f_ = J['hip' + side], J['knee' + side], J['foot' + side]
        th = S.cap(h_, k_, 1.9, 1.5, MAIL)
        sh = S.cap(k_, add(f_, [0, 0.5, 0]), 1.35, 1.0, SKIN)
        S.join(th, ids['pel'], 1.5); S.join(th, sh, 0.8)
        ids['shin' + side] = sh
        fwf = nrm([fw[0], 0, fw[2]]) if D['fall'] == 0 else nrm(roty([0, 0, 1], D['yaw'] * 0.4))
        acr = nrm(cross([0, 1, 0], fwf))
        ft = S.ell(add(f_, add(scl(fwf, 1.1), [0, -0.2, 0])), (1.4, 0.8, 1.9), SKIN, axes=(acr, [0, 1, 0], fwf))
        S.join(ft, sh, 0.7)
        for dx in (-1, 0, 1):
            a0 = add(add(f_, scl(fwf, 2.5)), scl(acr, dx * 0.75)); a1 = add(add(a0, scl(fwf, 1.2)), [0, -0.5, 0])
            S.join(S.cap(a0, a1, 0.42, 0.1, CLAW), ft, 0.3)
    # ---- the claws of the sword hand, round the grip
    if True:
        h3 = J['handR']
        for o_ in (-1, 0, 1):
            c0 = add(add(h3, scl(J['wflat'], o_ * 0.55)), scl(J['wd'], 0.2 + 0.2 * o_))
            d_ = nrm(add(scl(J['wd'], 0.4), scl(J['wedge'], -1.0)))
            S.join(S.cap(add(c0, scl(d_, 1.0)), add(c0, scl(d_, 1.9)), 0.36, 0.1, CLAW), ids['handR'], 0.25)
    falchion(S, J)
    if D['shield']:
        shield(S, J, V)
    S.ids = ids; S.rots = rots
    glow = D['glow']

    def marks_dcl(F, key):
        limb_marks(F, key, ids['foR'], VEIN, (0.05, 0.9), 0.32, phase=0.4, n=2)
        limb_marks(F, key, ids['foL'], CRACK, (0.1, 0.85), 0.34, phase=1.0, n=1, hot=glow * 0.8)
        limb_marks(F, key, ids['shinR'], (30, 22, 34), (0.1, 0.8), 0.32, phase=0.9, n=2)
        for k_ in hot: ell_marks(F, key, k_, glow)
        bruise(F, key, rots + [ids['foL']])
        hump_veins(F, key, [ids['hump'], ids['hump2']])
    S.decals.append(marks_dcl)
    if D['shield']:
        S.decals.append(lambda F, key: shield_decals(F, key, S, J, V))
        S.decals.append(lambda F, key: rim_rivets(F, key, S, J))
    S.decals.append(lambda F, key: helm_marks(F, key, ids))
    S.decals.append(lambda F, key: face(F, key, S, J, V, ids, D))
    hd_ids = [ids[k_] for k_ in ('coif', 'face', 'jaw', 'helm', 'cone', 'nasal', 'grow', 'grow2')]
    armR = [ids[k_] for k_ in ('upR', 'foR', 'handR')]
    armL = [ids[k_] for k_ in ('upL', 'foL')]
    S.decals.insert(0, lambda F, key: separate(F, key, armL, 1.6))
    S.decals.insert(0, lambda F, key: separate(F, key, armR, 1.6))
    S.decals.insert(0, lambda F, key: separate(F, key, hd_ids, 1.4))
    if D['shield']:
        S.decals.insert(0, lambda F, key: separate_poly(F, key, S, 1.6))
    return S, J, V


def separate_poly(F, key, S, gap):
    """the shield's panel and rim stand off what is behind them: a dark line on the body along their edge"""
    front = [10000 + k for k, pl in enumerate(S.polys) if pl.get('tag') == 'shield'] + list(getattr(S, '_rim', []))
    rim = [i for i, p in enumerate(S.P) if p.get('tag') == 'rim']
    separate(F, key, front + rim, gap)


def hump_veins(F, key, eids):
    """dark veins over the pale hump: lines following its curve, branching out from the rot"""
    for eid in eids:
        ys, xs = np.nonzero((F.pid == eid) & np.isin(key, [hk(c) for c in HUMP.t]))
        if not len(ys): continue
        L = _ell_unit(F, eid, ys, xs)
        if L is None: continue
        lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1)); P = np.stack([lon, lat], 1)
        d = np.minimum(_poly_dist(P, [(-2.6, 0.9), (-2.0, 0.4), (-1.5, 0.5), (-0.9, 0.0), (-0.4, 0.15)]),
                       np.minimum(_poly_dist(P, [(-2.0, 0.4), (-2.2, -0.3), (-1.8, -0.8)]), _poly_dist(P, [(2.4, 0.6), (1.8, 0.1), (2.0, -0.5)])))
        m = d < 0.09
        key[ys[m], xs[m]] = hk(VEIN)


def helm_marks(F, key, ids):
    """the helm: dented, a rust-dark scar across it, its rim lit where it rolls over"""
    st = [hk(c) for c in HSTEEL.t] + [hk(HSTEEL.rim)]
    ys, xs = np.nonzero((F.pid == ids['helm']) & np.isin(key, st))
    if not len(ys): return
    L = _ell_unit(F, ids['helm'], ys, xs)
    lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1)); P = np.stack([lon, lat], 1)
    d = _poly_dist(P, [(0.7, 0.9), (0.3, 0.5), (0.4, 0.1)])
    m = d < 0.1; key[ys[m], xs[m]] = hk(HSTEEL.t[0])
    # the rolled rim: the lowest band of the helm, a lit line
    band = (lat < -0.55) & (lat > -0.85)
    kk = key[ys[band], xs[band]]
    key[ys[band], xs[band]] = np.where(kk == hk(HSTEEL.t[1]), hk(HSTEEL.t[2]), np.where(kk == hk(HSTEEL.t[0]), hk(HSTEEL.t[1]), kk))


def face(F, key, S, J, V, ids, D):
    hs, hu, hf = J['haxes']; hd = J['head']
    HP = lambda f, u_, s_: add(hd, scl(add(add(scl(hf, f), scl(hu, u_)), scl(hs, s_)), HS))
    if dot(V.n(hf), [0, 0.45, 0.9]) < -0.35: return                                # from behind: no face
    # the growth's eye: an ember in the swelling, white-hot when he's roused
    sp = onsurf(F, HP(1.9, 0.2, -1.05), add(scl(hf, 0.9), scl(hs, -0.4)), reach=6)
    q = visible(F, sp, FX, FY, tol=1.5, mats=(ROT, FACE, SKIN)) if sp else None
    if q:
        x, y = q
        put(key, x, y, EYEW if D['glow'] > 0.75 else EYE)
        if 0 <= x - 1 and key[y, x - 1] >= 0 and F.pid[y, x - 1] in (ids['grow'], ids['face']): put(key, x - 1, y, EYE)
        if y + 1 < H and key[y + 1, x] >= 0: put(key, x, y + 1, EMBER)
    # his other eye: a dark socket under the helm's rim, a dull pale point in it
    sp = onsurf(F, HP(2.0, 0.25, 0.75), add(scl(hf, 1.0), scl(hs, 0.35)), reach=6)
    q = visible(F, sp, FX, FY, tol=1.5, mats=(FACE, SKIN)) if sp else None
    if q:
        x, y = q
        put(key, x, y, (28, 18, 24))
        d_ = 1 if V.n(hs)[0] > 0 else -1
        if key[y, x + d_] >= 0 and F.pid[y, x + d_] == ids['face']: put(key, x + d_, y, (150, 132, 112))
    # the mouth: a slack dark slit, teeth showing when he roars
    sp = onsurf(F, HP(1.7, -1.55 - 0.3 * D['mouth'], 0.15), add(scl(hf, 1.0), scl(hu, -0.25)), reach=6)
    q = visible(F, sp, FX, FY, tol=1.5, mats=(FACE, SKIN)) if sp else None
    if q:
        x, y = q
        ws = 1
        rows = 1 + int(round(1.2 * D['mouth']))
        for dy in range(rows):
            for dx in range(-ws, ws + 1):
                if key[y + dy, x + dx] >= 0: put(key, x + dx, y + dy, (34, 10, 14) if not (D['mouth'] > 0.75 and dy == rows - 1 and dx == 0) else (168, 52, 24))
        if rows > 1:
            for dx in (-1, 1):
                if key[y, x + dx] >= 0: put(key, x + dx, y, (196, 180, 148))


# ---------------------------------------------------------------- the chop's smear
SMEARS = {('chop', 3): 0.8, ('chop', 4): 0.55, ('bash', 3): 0.0}
SM = [(58, 64, 84), (118, 130, 154), (178, 190, 208), (226, 232, 238)]


def smear(F, im, V, kind, i, J1):
    back = SMEARS.get((kind, i))
    if not back: return im
    J0 = pose(kind, i - 1)
    n = 12
    samples = []
    for k in range(n + 1):
        t = 1 - back + back * k / n
        h = lerp(J0['handR'], J1['handR'], t); d = nrm(lerp(J0['wd'], J1['wd'], t))
        L0 = 1.2 + L_FALCH
        tt = k / n; w = 0.12 + 0.4 * tt
        q = []
        for u in (1.0 - w, 1.0 - w * 0.45, 0.96, 1.03):
            p3 = add(h, scl(d, L0 * u))
            if p3[1] < 0.3: p3 = [p3[0], 0.3, p3[2]]
            q.append(p3)
        samples.append((k / n, q))
    a = np.array(im); Hh, Ww = a.shape[:2]
    dep = F.depth
    swordpix = np.isin(F.mat, [mi for mi, m in enumerate(F.mats) if m in (FALCH, IRON, GRIP)])

    class B:
        def __init__(s_): s_.d = {}

        def set(s_, x, y, c):
            x, y = int(round(x)) + FX, int(round(y)) + FY
            if 0 <= x < Ww and 0 <= y < Hh: s_.d[(x, y)] = c
    buf = B()
    P = V.p
    for k in range(n):
        (t0, q0), (t1, q1) = samples[k], samples[k + 1]
        dz = (V.depth(q0[1]) + V.depth(q1[1])) / 2
        for band, (j0, j1) in enumerate(((0, 1), (1, 2), (2, 3))):
            tone = (0 if t1 < 0.4 else 1) if band < 2 else (1 if t1 < 0.3 else 2 if t1 < 0.75 else 3)
            if band == 0 and t1 < 0.25: continue
            poly = [P(q0[j0]), P(q0[j1]), P(q1[j1]), P(q1[j0])]
            fillpoly(buf, poly, lambda x, y, c=(SM[tone], dz): c)
    for (x, y), (c, dz) in buf.d.items():
        if swordpix[y, x]: continue
        if a[y, x, 3] > 0 and dep[y, x] > dz - 0.5: continue
        a[y, x] = list(c) + [255]
    return Image.fromarray(a, 'RGBA')


def paint(theta, kind, i):
    S, J, V = sculpt(theta, kind, i)
    F = render(S, W, H, FX, FY)
    im = seal(finish(F, edge=2.4, minbit=5, slits=2))
    im = smear(F, im, V, kind, i, J)
    return im, J, V


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']


def pt(V, p, ref=None):
    a = V.w(p)
    return [round(a[0], 1), round(0.5 * a[2], 1), round(a[1], 1), (1 if ref is None or V.depth(p) > V.depth(ref) else 0)]


def points(d, kind, i):
    V = View(math.radians(DIRS[d]), SCALE); J = pose(kind, i)
    hp = V.p(J['head'])
    out = {'hand': pt(V, J['handR'], J['chest']), 'tip': pt(V, J['tip'], J['chest']), 'guard': pt(V, J['guard'], J['chest']),
           'head': [round(hp[0] + FX, 1), round(hp[1] + FY, 1)], 'chest': pt(V, J['chest'])}
    if J['shield']:
        out['shield'] = pt(V, J['sc'], J['chest'])
        n = J['sn']
        out['sface'] = round(math.atan2(-n[0], n[2]), 3)                    # the face's way, from his facing (+: toward his right)
        # the shield's axes on screen (pixels per rig unit across it and up it) and whether its face is toward the viewer
        sw = V.w(J['sw']); su = V.w(J['su'])
        out['saxes'] = [round(sw[0], 2), round(-sw[1] + 0.5 * sw[2], 2), round(su[0], 2), round(-su[1] + 0.5 * su[2], 2),
                        1 if dot(V.n(n), [0, 0.5, 1.0]) > 0 else 0]
    else:
        out['shield'] = None; out['sface'] = None; out['saxes'] = None
    return out


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 14.0) ** 2 + ((y + 0.5 - FY - 0.5) / 4.0) ** 2
            if d <= 1: p[x, y] = (20, 12, 18, 120 if d < 0.5 else 75)
    return im


# ---------------------------------------------------------------- the shield on its own, toppling (what he drops)
SH_W, SH_H = 64, 64
SH_FX, SH_FY = 32, 44
TOPPLE = [0.0, 0.35, 0.8, 1.25, 1.5708]


def shield_alone(theta, tilt):
    """the shield standing on its point where he let go of it, going over on its back (tilt 0: upright, pi/2: flat on the floor,
    the face up). Turned theta like him"""
    V = View(theta, SCALE); S = Sculpt(V); S.neps = 1.0; S.aos = 0.5
    # it pivots on its lower edge; flat, it lies a rim's thickness off the floor
    J = {}
    su = nrm([0, math.cos(tilt), -math.sin(tilt)]); sn = nrm([0, math.sin(tilt), math.cos(tilt)]); sw = [1, 0, 0]
    base = [0, 0.6, 0]
    c = add(base, scl(su, -UB))
    if tilt > 1.2: c = add(c, [0, 0.0, 0])
    J.update(sc=c, sw=sw, su=su, sn=sn)
    shield(S, J, V, roots=True)
    S.decals.append(lambda F, key: shield_decals(F, key, S, J, V))
    S.decals.append(lambda F, key: rim_rivets(F, key, S, J))
    F = render(S, SH_W, SH_H, SH_FX, SH_FY); F.FXY = (SH_FX, SH_FY)
    return seal(finish(F, edge=2.0, minbit=3, slits=1)), (V, J)


def _job(a):
    d, k, i = a
    im, J, V = paint(math.radians(DIRS[d]), k, i)
    return (d, k, i), im


def _sjob(a):
    d, t = a
    im, (V, J) = shield_alone(math.radians(DIRS[d]), TOPPLE[t])
    return (d, t), im


if __name__ == '__main__':
    only = os.environ.get('ONLY'); anims = os.environ.get('ANIMS')
    rows = only.split(',') if only else ROWS
    cols = [(k, i) for k, i in COLS if not anims or k in anims.split(',')]
    jobs = [(d, k, i) for d in rows for k, i in cols]
    from multiprocessing import Pool
    with Pool(4) as pool:
        F = dict(pool.map(_job, jobs, chunksize=2))
        SHJ = dict(pool.map(_sjob, [(d, t) for d in rows for t in range(len(TOPPLE))])) if (os.environ.get('SHIELD') or not (only or anims)) else {}
    sheet = Image.new('RGBA', (W * len(cols), H * len(rows)), (0, 0, 0, 0))
    for (d, k, i), im in F.items():
        sheet.paste(im, (cols.index((k, i)) * W, rows.index(d) * H))
    shs = Image.new('RGBA', (SH_W * len(TOPPLE), SH_H * len(rows)), (0, 0, 0, 0))
    for (d, t), im in SHJ.items(): shs.paste(im, (t * SH_W, rows.index(d) * SH_H))
    if len(sys.argv) > 1:
        Z = 2
        sheet.save(sys.argv[1].replace('.png', '_raw.png'))
        G = Image.new('RGBA', sheet.size, (70, 64, 72, 255)); G.alpha_composite(sheet)
        G.resize((G.width * Z, G.height * Z), Image.NEAREST).save(sys.argv[1])
        if SHJ:
            G = Image.new('RGBA', shs.size, (70, 64, 72, 255)); G.alpha_composite(shs)
            G.resize((G.width * 4, G.height * 4), Image.NEAREST).save(sys.argv[1].replace('.png', '_shield.png'))
    if not (only or anims):
        os.makedirs(OUT, exist_ok=True)
        sheet.save(os.path.join(OUT, 'shieldbearer_sheet.png'))
        shs.save(os.path.join(OUT, 'shieldbearer_shield.png'))
        shadow_img().save(os.path.join(OUT, 'shieldbearer_shadow.png'))
        fields = ('hand', 'tip', 'guard', 'head', 'chest', 'shield', 'sface', 'saxes')
        P = {d: {f: [] for f in fields} for d in ROWS}
        for d in ROWS:
            for k, i in COLS:
                q = points(d, k, i)
                for f in fields: P[d][f].append(q[f])
        json.dump({'image': 'shieldbearer_sheet.png', 'shadow': 'shieldbearer_shadow.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY},
                   'rows': ROWS, 'columns': ['%s %d' % (k, i + 1) for k, i in COLS], 'animations': ANIMS, 'head_r': [5, 5],
                   'strike': {'bash': {'tell': 1, 'shove': 3, 'to': 4}, 'chop': {'tell': 1, 'swing': 3, 'impact': 4}, 'block': {'impact': 0},
                              'broken': {'open': [2, 3]}},
                   'bands': {'body': [0, 30], 'head': [27, 38]},
                   'points': {'fields': ['x', 'g', 'h', 'front'], 'rows': P,
                              'notes': 'per row, per column: hand (sword hand), tip and guard of the falchion, chest, shield (its centre; null when he has none): '
                                       '[x across, g down the screen on the ground, h up, front: nearer the viewer than the chest]; head: its centre in frame '
                                       'pixels; sface: the way the shield\'s face looks, in radians from his facing (+ toward his right); saxes: the shield\'s '
                                       'across (toward his left) and up axes on screen [wx, wy, ux, uy] in pixels per rig unit, and 1 when its painted face is toward the viewer'},
                   'shield': {'image': 'shieldbearer_shield.png', 'frame': {'w': SH_W, 'h': SH_H}, 'anchor': {'x': SH_FX, 'y': SH_FY}, 'tilt': TOPPLE,
                              'notes': 'row: his facing (as the sheet); column: upright on its point -> flat on its back, face up (anchor: where its point stands)'},
                   'notes': ['every direction is the figure turned, not mirrored', 'death frames have no shield: he lets go of it as he dies (shieldbearer_shield.png)',
                             'bash: the shove lands from index 3; chop: the blade comes down on index 3, lands on 4']},
                  open(os.path.join(OUT, 'shieldbearer_sheet.json'), 'w'), indent=None, separators=(',', ':'))
    print('written shieldbearer', len(F), 'frames')
