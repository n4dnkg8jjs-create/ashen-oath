"""The brute: an elite for a top-down pixel-art game. A knight the corruption took and grew: half of him still in his plate, the
other half swollen into something else. Eight directions; idle, walk, slam, sweep, charge, hurt, stagger, death.

Run:  python3 make_brute.py [preview.png]     (needs make_boss.py and make_demon.py beside it, for the sculptor, the materials
                                               and the clean-up; Pillow and numpy. Several minutes on four cores.)
      ONLY=S,E python3 make_brute.py p.png     just those rows (and only the preview).
      ANIMS=idle,slam ...                       just those animations (preview only).
      Writes into ../sprites/enemies/brute/:
        brute_sheet.png    the brute with his plate on
        brute_broken.png   the same frames with the pauldron and the half breastplate torn off (what is under them shows)
        brute_cracks.png   the cracks in the plate, over brute_sheet.png: three levels, the level in the alpha (255 - level)
        brute_sword.png    the greatsword lying on the floor, 16 angles (what he drops when he dies)
        brute_debris.png   the plate's pieces lying on the floor (48 px frames): the pauldron and the breastplate, 4 turns each,
                           every other one turned over (the dark hollow inside a lit rolled rim), so a tumbling piece flips
        brute_shadow.png, brute_sheet.json

A man about one and a half times the knight's height, hunched and lopsided. His right side has grown: the shoulder a great
swollen mass of ashen flesh (a slab of pectoral, a deltoid, a trapezius heaped up to the neck) rising higher than his head, the
back behind it gone to black rot, lumped, with charred bone spurs breaking out of it; the arm thick as a man's waist, the skin
bruising into the rot (a band of bruised tones where they meet) and black from the elbow down, embers in a few of the rot's
cracks (the only hot accent besides the eyes); the hand is a black clawed thing that drags a huge broad notched greatsword (a
dark fuller, a bright ground edge, bites out of the edge, a down-turned iron cross). His left side is still a knight's, smaller:
a domed pauldron cop and two lames (each with its own rolled edge catching the light), the left half of a breastplate, a plate
vambrace and gauntlet, a knee cop, all dented, dark cold steel. His head hangs low and forward between them in the wreck of a
great helm, drawn a fifth bigger than the rig so it reads: the left half steel with a brow ridge over the slit and a coal in
it; the right half the swollen face bursting out (an ember eye, an underslung jaw of yellowed teeth). Dark iron mail over his
belly and hips, a filthy tabard rag on a leather belt; bare, clawed feet. Values: the knight stays the brightest thing; the
flesh is a warm mid grey, the steel darker and cold, the rot near black.

Inner lines stand the head off the shoulders, the arms off the trunk and the plate off the flesh. The swings carry smears
(stepped crescents swept by the blade from the last key, behind whatever of him is nearer). The slam raises the blade nearly
upright over his right shoulder (seen in every facing) and buries it a little to his right; dying, he reels, drops to his
knees and the weight of the grown side takes him over, forward and onto his plate side, the great arm on top.

Built exactly like the demon and the Gullet (see make_boss.py): a 3D rig posed every frame and turned to eight facings (never
mirrored), sculpted from round shapes melted into one surface, ray-marched to pixels, three flat tones per material lit from the
upper left, one near-black outline. The blade is a flat panel (notched, a fuller down it, a bright edge), depth-tested against
the body, with a thin spine so it never vanishes edge-on. Veins, cracks, eyes, the slit and the mouth are decals laid on after
the clean-up passes, found per pixel in the body's own frame so they stay put on him.

Frames 144 x 144, feet on row 104 at column 72.
"""
import math, os, sys, json
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, put, ik, v, add, sub, scl, nrm, dot, cross, lerp,
                       roty, rotx, INK, ground)
from make_demon import EYE, EYEW, EMBER, FIRE2, CRACK, CRACK2, seal, rotz

SPUR = Mat(0x2a2026, 0x4e403e, 0x7c6a60, hi=0xa8947e, line=0x100b0e, cuts=(0.0, 0.45, 0.9), ao=0.15)   # bone spurs breaking out of the hump: charred, a pale tip

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'enemies', 'brute'))
W = H = 144
FX, FY = 72, 104
SCALE = 1.6                                                       # pixels per unit of the rig
HS = 1.22                                                         # the head, scaled up: it has to read at 1x

# ---------------------------------------------------------------- materials
# the plate: old dull steel, darker and dirtier than the knight's (he stays the brightest thing), cool in the shade
STEEL = Mat(0x232838, 0x434e64, 0x74829a, hi=0xc4cedc, line=0x10121c, rim=0xa6b4c8, cuts=(0.08, 0.5, 0.9), ao=0.2, rimcut=0.3)
# the greatsword: the same steel gone darker, its edge ground bright
BLADE = Mat(0x2c3142, 0x4e586c, 0x7e8a9e, hi=0xd2dae4, line=0x101219, cuts=(0.0, 0.42, 0.86), ao=0.1)
IRON = Mat(0x1f1d26, 0x3a3842, 0x5e5a64, line=0x110f16, cuts=(0.05, 0.5, 9), ao=0.2)
GRIP = Mat(0x22140f, 0x3c2418, 0x5a3a24, line=0x140a08, cuts=(0.05, 0.5, 9), ao=0.2)
# the mail: dark rings, a row texture (rows of rings, not noise)
MAIL = Mat(0x1c1a20, 0x332f38, 0x4f4a54, hi=0x6c6670, line=0x100e14, cuts=(0.02, 0.45, 0.9), ao=0.3)
# ashen skin: grey-pale with violet shadow; the rot: the demons' near-black hide with its cold rim
SKIN = Mat(0x4a383c, 0x77625e, 0xa28e82, hi=0xbeaa96, line=0x20161f, rim=0xc4b2aa, cuts=(0.04, 0.42, 0.96), ao=0.3, rimcut=0.3)
FACE = Mat(0x5a4446, 0x86706a, 0xae9a8c, hi=0xc8b4a0, line=0x20161f, rim=0xc4b2aa, cuts=(-0.08, 0.34, 0.86), ao=0.08, rimcut=0.3)   # (the face: little occlusion, it has to read)
BRUISE = Mat(0x2a1e2e, 0x45354a, 0x66546a, hi=0x7e6c80, line=0x140e16, cuts=(0.06, 0.48, 0.94), ao=0.3)   # the skin going over to the rot
ROT = Mat(0x17111b, 0x2e2436, 0x5a4c5e, hi=0x857688, line=0x0b080d, rim=0xa498c4, cuts=(0.12, 0.6, 0.97), ao=0.2, rimcut=0.3)
CLAW = Mat(0x3a302e, 0x7a6a58, 0xcab896, line=0x241c20, cuts=(0.0, 0.5, 9), ao=0.15)
CLOTH = Mat(0x3a1418, 0x5e2224, 0x86342e, line=0x1c080a, cuts=(-0.1, 0.35, 9), ao=0.3)        # the tabard: what was his red, filthy
LEATHER = Mat(0x1c120e, 0x352218, 0x55382a, line=0x100a08, cuts=(0.05, 0.5, 9), ao=0.3)
TOOTH = (214, 200, 164)
MAWC = (40, 10, 14)
VEIN = (52, 34, 60)                                                # the veins in the pale: a dark bruised violet
ARMOUR = (STEEL,)
DSTEEL = Mat(0x262a3a, 0x48536a, 0x7a879e, hi=0xbcc6d4, line=0x10121c, rim=0x9eacc0, cuts=(0.05, 0.5, 0.92), ao=0.2, rimcut=0.3)   # (the pieces on the floor: dulled, so they don't read as pale stones)
hk = lambda c: (c[0] << 16) | (c[1] << 8) | c[2]


def _mail_tex(d):
    """rows of rings: every other row of pixels a shade darker, the rows following the part they hang on"""
    q = d['q']
    return np.where((np.floor((q[:, 1] - 0.5 * q[:, 2]) / 1.0) % 2) == 0, -0.22, 0.0)


MAIL.tex = _mail_tex


def _steel_tex(d):
    return d['ao'] * -0.2


def smooth(t): return t * t * (3 - 2 * t)


def hdir(a, up=0.0):
    """a direction on the ground plane turned a radians from straight ahead toward his right (-x), tipped up by 'up'"""
    return nrm([-math.sin(a), up, math.cos(a)])


L_BLADE = 30.0                                                      # the blade (rig units): ~44 px, longer than the knight is tall
L_GUARD = 1.5                                                       # from the hand to the guard


def rest_dir(Hd, a, up_extra=0.0):
    """the sword's direction from the hand Hd so its tip rests on the ground, turned a from ahead toward his right"""
    Lt = L_GUARD + 0.4 + L_BLADE
    s = clamp_((Hd[1] - 0.35) / Lt, -1, 1)
    c = math.sqrt(1 - s * s)
    return nrm([-math.sin(a) * c, -s + up_extra, math.cos(a) * c])


def rod(p, k, a):
    """p turned a radians about the unit axis k"""
    c, s_ = math.cos(a), math.sin(a); kx = cross(k, p); kd = dot(k, p)
    return [p[j] * c + kx[j] * s_ + k[j] * kd * (1 - c) for j in range(3)]


def clamp_(x, a, b): return a if x < a else b if x > b else x


# ---------------------------------------------------------------- the animations
COLS = ([('idle', i) for i in range(8)] + [('walk', i) for i in range(12)] + [('slam', i) for i in range(10)] +
        [('sweep', i) for i in range(8)] + [('charge', i) for i in range(9)] + [('hurt', i) for i in range(2)] +
        [('stagger', i) for i in range(5)] + [('death', i) for i in range(8)])
ANIMS = {}
_c = 0
for k, n, ms, loop in (('idle', 8, 150, True), ('walk', 12, 95, True),
                       ('slam', 10, [140, 160, 260, 260, 70, 90, 260, 260, 150, 180], False),
                       ('sweep', 8, [150, 260, 260, 70, 60, 90, 160, 200], False),
                       ('charge', 9, [150, 170, 200, 80, 80, 80, 80, 80, 80], False),
                       ('hurt', 2, [90, 160], False), ('stagger', 5, [120, 160, 200, 240, 260], False),
                       ('death', 8, [90, 130, 150, 180, 120, 90, 120, 400], False)):
    ANIMS[k] = {'from': _c, 'frames': n, 'ms': ms, 'loop': loop}; _c += n
ANIMS['run'] = {'from': ANIMS['charge']['from'] + 3, 'frames': 6, 'ms': 80, 'loop': True}

# keys for the attacks. hR: the right (great) hand; sd: the sword's direction (None: resting on the floor, turned 'rest' from
# ahead toward his right); two: the left hand on the grip too; hL: the left hand's place when it isn't
BASE = dict(crouch=0.35, lean=0.34, yaw=0.0, roll=0.07, lunge=0.0, sway=0.0, hR=(-14.4, 6.6, 4.0), sd=None, rest=0.62, bw=0.1,
            two=False, hL=(8.4, 7.4, 1.2), mouth=0.15, glow=0.5, hpitch=0.0, tremble=0.0, fall=0.0, side=0.0, kneel=0.0, sword=True, br=0.0,
            stride=0.0, legs=None, spread=0.0)
SLAM = [dict(hR=(-8.0, 8.4, 7.2), rest=0.3, two=True, lean=0.58, crouch=0.72, yaw=0.15, mouth=0.3, hpitch=-0.1, spread=0.4),   # gather: down, both hands on the grip
        dict(hR=(-9.0, 18.0, 2.6), sd=(-0.7, 0.62, -0.3), two=True, lean=0.3, crouch=0.45, yaw=-0.25, mouth=0.5, glow=0.7, bw=0.55, spread=0.5),   # heave it up his right side
        dict(hR=(-4.6, 28.0, 0.0), sd=(-0.4, 0.88, -0.2), two=True, lean=0.05, crouch=0.25, yaw=-0.35, lunge=-1.0, mouth=0.8, glow=0.9, bw=0.55, hpitch=0.25, spread=0.6),   # raised high over the right shoulder (the tell)
        dict(hR=(-4.4, 28.4, -0.8), sd=(-0.42, 0.8, -0.42), two=True, lean=-0.06, crouch=0.2, yaw=-0.42, lunge=-1.5, mouth=1.0, glow=1.0, bw=0.55, hpitch=0.38, tremble=1, spread=0.7),   # arched back to the limit
        dict(hR=(-4.0, 21.0, 7.6), sd=(-0.3, 0.6, 0.74), two=True, lean=0.4, crouch=0.45, yaw=0.0, lunge=1.0, mouth=1.0, glow=1.0, bw=0.05, spread=0.9),   # the downswing
        dict(hR=(-4.2, 9.0, 9.8), sd=(-0.3, -0.7, 0.65), two=True, lean=0.76, crouch=0.98, yaw=0.15, lunge=2.6, mouth=1.0, glow=1.0, bw=0.05, hpitch=-0.15, spread=1.0),   # buried
        dict(hR=(-4.2, 9.2, 9.2), sd=(-0.3, -0.72, 0.63), two=True, lean=0.6, crouch=0.9, yaw=0.12, lunge=1.8, mouth=0.7, glow=0.8, bw=0.05, tremble=1, spread=1.0),
        dict(hR=(-4.2, 9.8, 8.8), sd=(-0.3, -0.72, 0.63), two=True, lean=0.48, crouch=0.8, yaw=0.08, lunge=1.2, mouth=0.9, glow=0.8, bw=0.05, tremble=-1, spread=1.0, hpitch=0.2),
        dict(hR=(-4.6, 12.5, 7.2), sd=(-0.28, -0.2, 0.94), two=True, lean=0.36, crouch=0.55, lunge=0.6, mouth=0.4, glow=0.6, bw=0.2, spread=0.5),   # wrenched free
        dict(hR=(-11.0, 8.6, 5.0), rest=0.45, two=False, lean=0.36, crouch=0.4)]
SWEEP = [dict(hR=(-10.0, 12.0, -1.5), sd=(-0.8, 0.12, -0.6), yaw=-0.5, crouch=0.5, hL=(8.6, 12.5, 3.5), mouth=0.4, bw=0.0),
         dict(hR=(-8.6, 13.0, -5.0), sd=(-0.5, 0.18, -0.85), yaw=-0.85, crouch=0.62, hL=(9.4, 13.5, 5.0), mouth=0.8, glow=1.0, bw=0.0, spread=0.6),
         dict(hR=(-8.4, 13.4, -5.4), sd=(-0.46, 0.2, -0.86), yaw=-0.9, crouch=0.64, hL=(9.6, 13.8, 5.2), mouth=0.9, glow=1.0, bw=0.0, spread=0.6, tremble=1),
         dict(hR=(-10.4, 11.0, 3.4), sd=(-0.96, 0.0, 0.3), yaw=-0.4, crouch=0.6, lunge=0.8, hL=(9.0, 11.0, 1.0), mouth=1.0, glow=1.0, bw=0.0, spread=0.8),
         dict(hR=(-2.0, 10.4, 9.6), sd=(0.0, -0.04, 1.0), yaw=0.25, crouch=0.62, lunge=1.6, hL=(9.0, 10.0, -2.5), mouth=1.0, glow=1.0, bw=0.0, spread=1.0),
         dict(hR=(7.0, 10.0, 6.4), sd=(0.95, -0.06, 0.3), yaw=0.8, crouch=0.58, lunge=1.4, hL=(8.0, 9.0, -5.0), mouth=0.8, glow=0.8, bw=0.0, spread=0.9),
         dict(hR=(8.2, 9.0, 0.6), sd=(0.72, -0.16, -0.68), yaw=0.95, crouch=0.5, lunge=1.0, hL=(7.0, 8.0, -5.0), mouth=0.5, glow=0.7, bw=0.1, spread=0.7),
         dict(hR=(-6.4, 8.6, 4.4), rest=0.55, yaw=0.25, crouch=0.4, lunge=0.3, mouth=0.2)]
CHARGE = [dict(crouch=0.7, lean=0.6, yaw=0.45, hR=(-9.2, 7.0, -2.6), rest=2.35, hL=(6.6, 9.0, 4.0), mouth=0.5, glow=0.7, hpitch=-0.2, spread=0.6, bw=0.15),
          dict(crouch=0.88, lean=0.72, yaw=0.6, hR=(-9.4, 6.6, -3.4), rest=2.45, hL=(6.0, 9.4, 4.6), mouth=1.0, glow=1.0, hpitch=0.15, spread=0.9, bw=0.15, tremble=1),
          dict(crouch=0.95, lean=0.78, yaw=0.66, hR=(-9.4, 6.4, -3.8), rest=2.5, hL=(5.8, 9.4, 4.8), mouth=0.9, glow=1.0, hpitch=-0.1, spread=1.0, bw=0.15, legs=((0.5, 0.0), (-0.7, 0.0)))]
HURT = [dict(lean=0.14, lunge=-1.4, hpitch=0.35, mouth=0.6, crouch=0.3, roll=0.0, hL=(9.4, 9.0, -1.0)),
        dict(lean=0.24, lunge=-0.9, hpitch=0.2, mouth=0.3, crouch=0.4, roll=0.03)]
STAGGER = [dict(lean=0.08, lunge=-1.8, roll=-0.22, yaw=-0.4, hpitch=0.4, mouth=0.8, hL=(11.0, 14.0, -2.0), crouch=0.4, glow=0.9, legs=((-0.4, 0.0), (0.3, 0.0))),
           dict(lean=0.3, lunge=-2.2, roll=-0.14, yaw=-0.25, hpitch=0.1, mouth=0.5, hL=(10.4, 10.0, -1.0), crouch=0.75, glow=0.7, legs=((-0.5, 0.0), (0.4, 0.0))),
           dict(lean=0.5, lunge=-1.6, roll=0.04, yaw=-0.1, hpitch=-0.2, mouth=0.3, crouch=0.8, glow=0.6),
           dict(lean=0.04, lunge=-1.2, roll=0.0, yaw=0.0, hpitch=0.65, mouth=1.0, crouch=0.45, glow=1.0, hL=(10.6, 12.6, 2.4), hR=(-11.2, 9.2, 3.2), rest=0.9, spread=0.8),
           dict(lean=0.06, lunge=-1.2, roll=0.0, yaw=0.0, hpitch=0.7, mouth=1.0, crouch=0.45, glow=1.0, hL=(10.8, 13.0, 2.6), hR=(-11.4, 9.6, 3.4), rest=0.9, spread=0.8, tremble=1)]
# dying: the blow throws his head back, he reels, drops to his knees, sways, then the weight of the grown side takes him over
# onto it (forward and to his right): the great arm flung out, the plate side up, the head lolling
DEATH = [dict(lean=-0.05, lunge=-1.8, hpitch=0.6, mouth=1.0, crouch=0.35, roll=-0.1, hL=(10.8, 14.0, -1.0), hR=(-15.0, 13.0, 1.0), sword=False, glow=1.0, spread=0.6),
         dict(lean=0.2, lunge=-2.4, hpitch=0.3, mouth=0.7, crouch=0.8, roll=-0.06, yaw=0.15, hL=(9.6, 9.0, 0.5), hR=(-14.0, 7.0, 2.0), sword=False, glow=0.7, spread=1.0),
         dict(lean=0.42, lunge=-1.0, hpitch=-0.1, mouth=0.5, crouch=1.0, kneel=0.6, roll=0.04, hL=(8.6, 5.0, 3.0), hR=(-12.0, 3.4, 3.0), sword=False, glow=0.5),
         dict(lean=0.56, lunge=0.0, hpitch=-0.35, mouth=0.4, crouch=1.0, kneel=1.0, roll=-0.08, hL=(7.4, 3.0, 5.0), hR=(-12.0, 2.0, 4.0), sword=False, glow=0.4),
         dict(lean=0.6, lunge=0.3, hpitch=-0.3, mouth=0.3, crouch=1.0, kneel=1.0, fall=0.4, side=-0.7, hL=(8.0, 4.0, 6.0), hR=(-12.0, 9.0, 8.0), sword=False, glow=0.3),
         dict(lean=0.6, lunge=0.4, hpitch=-0.2, mouth=0.4, crouch=1.0, kneel=1.0, fall=0.95, side=-0.7, hL=(7.0, 3.0, 8.0), hR=(-10.0, 12.0, 11.0), sword=False, glow=0.25),
         dict(lean=0.5, lunge=0.4, hpitch=0.1, mouth=0.6, crouch=1.0, kneel=1.0, fall=1.42, side=-0.7, hL=(6.0, 3.0, 9.0), hR=(-6.0, 14.0, 14.0), sword=False, glow=0.15),
         dict(lean=0.5, lunge=0.4, hpitch=0.2, mouth=0.7, crouch=1.0, kneel=1.0, fall=1.56, side=-0.7, hL=(6.0, 2.6, 9.4), hR=(-5.0, 14.6, 14.6), sword=False, glow=0.0)]
TABLES = {'slam': SLAM, 'sweep': SWEEP, 'charge': CHARGE, 'hurt': HURT, 'stagger': STAGGER, 'death': DEATH}


def drivers(kind, i):
    D = dict(BASE)
    if kind == 'idle':
        ph = i / 8 * 2 * math.pi; br = (1 - math.cos(ph)) / 2
        D.update(br=br, crouch=0.33 + 0.12 * br, lean=0.36 - 0.05 * br, hR=(-14.4, 6.6 + 0.6 * br, 4.0), hL=(8.4, 7.4 + 0.5 * br, 1.2 - 0.3 * br),
                 glow=0.35 + 0.5 * br, mouth=0.15 + 0.3 * br, hpitch=0.06 * br)
    elif kind == 'walk' or (kind == 'charge' and i >= 3):
        run = kind == 'charge'
        ph = (i if not run else i - 3) / (12 if not run else 6) * 2 * math.pi; s, c = math.sin(ph), math.cos(ph)
        D.update(stride=1.0 if not run else 1.5, legs=((s, max(0.0, c)), (-s, max(0.0, -c))), sway=1.1 * s if not run else 0.4 * s,
                 crouch=(0.32 + 0.32 * math.sin(ph - 1.7) ** 2) if not run else (0.55 + 0.3 * math.sin(ph - 1.4) ** 2),
                 roll=0.07 + 0.1 * s if not run else 0.05 + 0.05 * s, yaw=0.13 * s if not run else 0.6 + 0.08 * s,
                 lean=0.38 + 0.03 * math.cos(2 * ph) if not run else 0.78, glow=0.5 if not run else 0.9,
                 hR=(-9.4 + 0.3 * s, 7.2 + 0.4 * math.cos(2 * ph), -1.2 + 1.2 * s) if not run else (-9.4, 6.6, -4.0 + 0.6 * s),
                 rest=2.55 if not run else 2.65, bw=0.15,
                 hL=(8.2, 7.6, 1.2 - 3.6 * s) if not run else (5.8, 9.6, 4.6 + 1.2 * s), mouth=0.2 if not run else 0.85,
                 hpitch=0.04 * c if not run else -0.15)
    else:
        T = TABLES[kind]; k = T[min(i, len(T) - 1)]
        D.update(k)
        if kind == 'charge': D['legs'] = k.get('legs')
    if D['tremble']:
        D['lunge'] += 0.25 * D['tremble']; D['roll'] += 0.02 * D['tremble']
    return D


# ---------------------------------------------------------------- the pose
HIP = 14.0
THIGH, SHIN = 7.4, 7.2
UPR, FOR = 7.4, 7.0            # the great arm
UPL, FOL = 5.4, 5.2            # the man's arm


def pose(kind, i, broken=False):
    D = drivers(kind, i); J = {'D': D}
    cr = D['crouch']; lean, yaw, roll, lunge = D['lean'], D['yaw'], D['roll'], D['lunge']
    kneel = D['kneel']
    py = HIP - 2.6 * cr - 4.6 * kneel + 0.5 * D['br']
    pel = v(D['sway'], py, lunge)
    T = lambda p: roty(rotz(rotx(p, lean, pel), roll, pel), yaw, pel)           # the trunk's frame
    T0 = lambda p: roty(rotx(p, lean * 0.25, pel), yaw * 0.4, pel)              # the hips': they follow the trunk a little
    J['pel'] = pel
    b = D['br']
    J['waist'] = T(add(pel, [0, 3.6, 0.3]))
    J['chest'] = T(add(pel, [0, 8.6 + 0.4 * b, 0.6]))
    J['hump'] = T(add(pel, [-1.6, 11.4 + 0.5 * b, -2.0]))
    J['neck'] = T(add(pel, [0.8, 11.6 + 0.4 * b, 2.4]))
    J['shR'] = T(add(pel, [-8.6, 11.0 + 0.7 * b, 0.4]))
    J['massR'] = T(add(pel, [-5.6, 12.2 + 0.8 * b, -0.8]))
    J['shL'] = T(add(pel, [7.0, 8.8 + 0.4 * b, 0.2]))
    J['belt'] = T(add(pel, [0, 1.6, 0.2]))
    # the head: low and forward between the shoulders, shifted to the man's side by the growth
    hp = D['hpitch'] + 0.05 - 0.25 * (lean - 0.34)
    J['head'] = T(add(pel, [0.4, 13.0 + 0.3 * b - 0.6 * max(0, -D['hpitch']), 7.2 + 0.4 * lean]))
    ax = lambda d: roty(rotz(rotx(d, lean), roll), yaw)
    J['axes'] = (nrm(ax([1, 0, 0])), nrm(ax([0, 1, 0])), nrm(ax([0, 0, 1])))
    hs = J['axes'][0]; hu0 = nrm(ax([0, math.cos(-lean + hp + 0.25), -math.sin(-lean + hp + 0.25)]))
    hf = nrm(cross(hs, hu0)); hu = nrm(cross(hf, hs))
    J['haxes'] = (hs, hu, hf)
    # legs: hip, knee forward and out, foot planted; kneeling folds them under
    for side in 'LR':
        o = 1 if side == 'L' else -1
        hip = T0(add(pel, [o * 3.4, -0.6, -0.2]))
        legs = D['legs'] or ((0.12, 0.0), (-0.15, 0.0))
        sw, lift = legs[0] if side == 'L' else legs[1]
        st = D['stride'] or 1.0
        spread = D['spread']
        if kneel > 0:
            foot = lerp(v(o * (4.6 + 0.8 * spread), 1.4, 1.0), v(o * 4.4, 0.9, -6.2 + lunge * 0.5), kneel)
            pole = [o * 0.3, -0.4 * kneel, 1.0]
        else:
            foot = v(o * (4.7 + 1.0 * spread) + D['sway'] * 0.3, 1.4 + 2.4 * lift, 5.0 * sw * st * (1 if D['stride'] else 0.6) + lunge * 0.45 + (1.5 * spread if o < 0 else -1.0 * spread))
            pole = [o * 0.45, 0.0, 1.0]
        knee, foot = ik(hip, foot, THIGH, SHIN, pole)
        J['hip' + side], J['knee' + side], J['foot' + side] = hip, knee, foot
    # arms: the great right arm and the man's left
    hR = list(D['hR'])
    if D['sword']:
        sd = nrm(list(D['sd'])) if D['sd'] is not None else rest_dir(hR, D['rest'])
    else:
        sd = nrm([-0.3, -0.6, 0.7])
    J['sd'] = sd
    if D['tremble']:
        hR = add(hR, [0, 0.25 * D['tremble'], 0])
    el, hd = ik(J['shR'], hR, UPR, FOR, nrm(add(scl(J['axes'][0], -1.6), [0, -0.2, -0.7])))
    J['elR'], J['handR'] = el, hd
    if D['two'] and D['sword']:
        tL = add(hd, scl(sd, -2.2))
    else:
        tL = list(D['hL'])
    el, hd2 = ik(J['shL'], tL, UPL, FOL, nrm(add(J['axes'][0], [0, -0.4, -0.7])))
    J['elL'], J['handL'] = el, hd2
    # the sword: grip, guard, blade; its flat turned by bw (0: the flat to the sky, 1: the edge down)
    H_ = J['handR']
    w0 = cross([0, 1, 0], sd); w0 = nrm(w0) if dot(w0, w0) > 1e-4 else J['axes'][0]
    n0 = nrm(cross(sd, w0))
    bw = D['bw'] * math.pi / 2
    J['bwid'] = nrm(add(scl(w0, math.cos(bw)), scl(n0, math.sin(bw))))
    J['guard'] = add(H_, scl(sd, L_GUARD))
    J['pommel'] = add(H_, scl(sd, -3.0))
    J['tip'] = add(H_, scl(sd, L_GUARD + 0.4 + L_BLADE))
    # dying: he comes down forward, pivoting at the knees
    if D['fall'] > 0:
        # he goes over toward 'side' (0: on his face, 1: onto his right side), pivoting at the knees; the folded legs follow late
        f = D['fall']; sd_ = D['side']; piv = v(-1.0 * sd_, 1.6, (J['kneeL'][2] + J['kneeR'][2]) / 2)
        dr = nrm([-0.8 * sd_, 0.0, 1.0 - 0.45 * sd_]); axr = nrm(cross([0, 1, 0], dr))
        lift = 2.8 * math.sin(f) * (1 - 0.3 * sd_)
        R_ = lambda p, a, about=(0, 0, 0): add(about, rod(sub(p, about), axr, a))
        fl = 0.0                                                            # (the folded legs stay where they knelt)
        for k in list(J):
            if k in ('D', 'axes', 'haxes', 'sd', 'bwid') or not isinstance(J[k], list) or len(J[k]) != 3: continue
            if k.startswith('knee') or k.startswith('foot'):
                if fl > 0: J[k] = R_(J[k], fl, piv)
                continue
            J[k] = add(R_(J[k], f, piv), [0, lift * (0.4 if k.startswith('hip') else 1.0), 0])
        J['axes'] = tuple(nrm(rod(a, axr, f)) for a in J['axes']); J['haxes'] = tuple(nrm(rod(a, axr, f)) for a in J['haxes'])
    J['broken'] = broken
    return J


# ---------------------------------------------------------------- the sculpt
def sculpt(theta, kind, i, broken=False, crack_out=None):
    V = View(theta, SCALE); J = pose(kind, i, broken); S = Sculpt(V)
    S.neps = 1.4; S.aos = 0.7; S.smooth = 2
    D = J['D']; sx, up, fw = J['axes']; ax = (sx, up, fw)
    ids = {}
    pel, wst, chs, hmp = J['pel'], J['waist'], J['chest'], J['hump']
    # ---- the trunk: a heavy gut and chest under the torn hauberk; his right half swollen through it
    ids['pel'] = S.ell(add(pel, scl(up, 0.6)), (4.6, 3.2, 3.6), MAIL, axes=ax)
    ids['waist'] = S.ell(wst, (4.4, 3.4, 3.7), MAIL, axes=ax)
    ids['chest'] = S.ell(chs, (5.0, 4.0, 3.9), MAIL, axes=ax)
    ids['gut'] = S.ell(add(add(wst, scl(fw, 1.0)), scl(up, 0.6)), (3.8, 3.2, 3.4), MAIL, axes=ax)
    S.melt([ids['pel'], ids['waist'], ids['chest'], ids['gut']], 1.8)
    # the swollen flesh: the right breast and side, the back, the great shoulder (pale, rot creeping over its top)
    # the swollen flesh: the right breast (a slab of muscle), the hunched back, the great shoulder: a mass higher than his
    # head, lumped with grown muscle, the rot breaking out over its top and the bone spurs through it
    MR = lambda p: add(J['massR'], add(add(scl(sx, p[0]), scl(up, p[1])), scl(fw, p[2])))
    ids['fleshR'] = S.ell(add(add(chs, scl(sx, -2.8)), add(scl(fw, 1.4), scl(up, 0.6))), (4.0, 3.6, 3.0), SKIN, axes=ax)   # the pectoral
    ids['hump'] = S.ell(hmp, (5.6, 4.2, 4.2), ROT, axes=ax)                                       # the back: gone to rot
    ids['massR'] = S.ell(J['massR'], (5.8, 5.0, 5.2), SKIN, axes=ax)
    ids['delt'] = S.ell(MR((-2.8, -0.6, 1.4)), (3.6, 3.8, 3.4), SKIN, axes=ax)                                   # the deltoid over the arm
    ids['trap'] = S.ell(MR((2.6, 2.4, 0.6)), (3.2, 2.2, 3.0), BRUISE, axes=ax)                                    # the trapezius up to the neck
    S.melt([ids['fleshR'], ids['hump'], ids['massR'], ids['chest']], 1.9); S.join(ids['massR'], ids['waist'], 1.2)
    S.join(ids['delt'], ids['massR'], 1.0); S.join(ids['trap'], ids['massR'], 1.2); S.join(ids['trap'], ids['hump'], 1.2)
    S.join(ids['delt'], ids['fleshR'], 0.9)
    rots = []; hot = []
    # rot lumps: (where on the mass, radii, hot): the big ones split on embers, the rest just black
    for p, r, h in (((-1.0, 4.4, -1.4), (2.8, 2.0, 2.6), True), ((2.4, 3.0, -2.8), (2.3, 1.7, 2.2), False), ((-4.2, 1.8, -0.8), (2.0, 2.4, 2.2), False),
                    ((-2.2, 3.4, 2.4), (1.8, 1.5, 1.8), False), ((0.8, 0.0, -4.6), (2.4, 2.2, 1.8), True), ((4.2, 1.2, -3.6), (1.9, 1.6, 1.7), False),
                    ((-5.4, -1.6, 1.6), (1.6, 1.9, 1.6), False)):
        k = S.ell(MR(p), r, ROT, axes=ax); S.join(k, ids['massR'], 1.2); rots.append(k)
        if h: hot.append(k)
    S.join(rots[1], ids['hump'], 1.0); S.join(rots[5], ids['hump'], 1.0)
    # bone spurs through the hump and the shoulder: they break the line of his back
    for p, d, L_, r0 in (((-0.8, 4.2, -1.6), (-0.3, 1.0, -0.4), 6.4, 1.35), ((1.8, 3.4, -3.0), (0.15, 0.9, -0.7), 5.6, 1.25),
                         ((3.8, 1.8, -3.8), (0.4, 0.7, -0.9), 4.6, 1.1), ((-3.6, 3.0, 0.0), (-0.85, 0.9, -0.1), 4.8, 1.15),
                         ((-0.2, 1.0, -5.0), (0.0, 0.5, -1.0), 4.0, 1.0)):
        a0 = MR(p); dd = nrm(add(add(scl(sx, d[0]), scl(up, d[1])), scl(fw, d[2])))
        k = S.cap(a0, add(a0, scl(dd, L_)), r0, 0.12, SPUR); S.join(k, ids['massR'], 0.5)
    # the man's side: the half breastplate over the left of the chest, the layered pauldron (torn off when broken)
    plate = []
    if not broken:
        ids['bplate'] = S.ell(add(add(chs, scl(sx, 2.2)), add(scl(fw, 1.6), scl(up, 0.2))), (3.4, 4.0, 3.2), STEEL, axes=ax)
        S.join(ids['bplate'], ids['chest'], 0.5); plate.append(ids['bplate'])
        # the pauldron: a domed cop and two lames under it, flared, each with its own edge (not melted into each other)
        pa = (nrm(add(sx, scl(up, -0.6))), nrm(add(up, scl(sx, 0.6))), fw)
        ids['paul'] = S.ell(add(J['shL'], add(scl(up, 1.4), scl(sx, 0.2))), (3.2, 1.5, 3.3), STEEL, axes=pa)
        ids['paul2'] = S.ell(add(J['shL'], add(scl(up, 0.0), scl(sx, 1.5))), (2.7, 1.0, 3.0), STEEL, axes=pa)
        ids['paul3'] = S.ell(add(J['shL'], add(scl(up, -1.3), scl(sx, 2.4))), (2.2, 0.9, 2.6), STEEL, axes=pa)
        S.join(ids['paul'], ids['chest'], 0.6)
        plate += [ids['paul'], ids['paul2'], ids['paul3']]
    else:
        ids['shLm'] = S.ell(add(J['shL'], scl(up, 0.6)), (2.6, 2.2, 2.6), SKIN, axes=ax)            # what was under it: skin
        S.join(ids['shLm'], ids['chest'], 1.4)
        k = S.ell(add(J['shL'], add(scl(up, 1.4), scl(sx, -0.6))), (1.5, 1.1, 1.6), ROT, axes=ax); S.join(k, ids['shLm'], 0.8)   # the rot already in it
        ids['tornL'] = S.ell(add(add(chs, scl(sx, 2.6)), add(scl(fw, 1.4), scl(up, 0.9))), (2.0, 2.4, 1.8), SKIN, axes=ax)
        S.join(ids['tornL'], ids['chest'], 1.0)
    # belt and tabard: a leather belt, the hauberk's skirt hanging torn under it, a filthy rag down the front
    bn = up
    ids['belt'] = S.tor(J['belt'], bn, 4.4, 0.6, LEATHER)
    ids['skirt'] = S.ell(add(J['belt'], scl(up, -3.2)), (5.3, 3.2, 4.5), MAIL, axes=ax)
    S.join(ids['skirt'], ids['pel'], 1.0)
    ids['buckle'] = S.ell(add(J['belt'], add(scl(fw, 4.5), scl(sx, 0.8))), (0.8, 0.7, 0.4), IRON, axes=ax)
    swing = 0.0
    if D['legs'] and D['stride']: swing = 1.6 * (D['legs'][0][0])
    top_c = add(J['belt'], add(scl(fw, 4.3), scl(up, 0.4)))
    flat_s = nrm(add(sx, scl(fw, 0.0)))
    bot = add(top_c, add(v(0, -7.2, 0), add(scl(fw, 0.8 + 0.6 * D['lean']), scl(sx, swing * 0.2))))
    bot = [bot[0], max(bot[1], 1.0), bot[2]]
    if D['fall'] > 0:
        bot = add(top_c, scl(nrm(add(scl(fw, -0.2), scl(up, -1.0))), 7.0))
    hw0, hw1 = 2.3, 2.0
    rag = [add(top_c, scl(flat_s, -hw0)), add(top_c, scl(flat_s, hw0))]
    ragb = [(-1.0, 0.0), (-0.66, -0.9), (-0.4, 0.15), (-0.1, -1.1), (0.15, 0.0), (0.45, -0.6), (0.7, 0.3), (1.0, -0.5)]
    for u, dd in reversed(ragb):
        rag.append(add(add(bot, scl(flat_s, u * hw1)), v(0, -dd, 0)))
    rag = [add(p, v(0, 0, 0)) for p in rag]
    S.poly(rag[:2] + rag[2:], CLOTH, shade=lambda x, y, z, back: -0.15)
    # ---- the head in the wreck of the great helm: steel on the left half, the swollen face pushing out of the right
    hs, hu, hf = J['haxes']; hd = J['head']
    HP = lambda f, u_, s_: add(hd, scl(add(add(scl(hf, f), scl(hu, u_)), scl(hs, s_)), HS))
    hax = (hs, hu, hf)
    ids['neck'] = S.cap(J['neck'], HP(-1.0, -0.6, 0.0), 2.6, 2.3, SKIN)
    S.join(ids['neck'], ids['chest'], 1.4); S.join(ids['neck'], ids['hump'], 1.4)
    # the great helm's left half: a flat-topped can, a brow ridge over the slit (its edge catches the light)
    R_ = lambda r: tuple(x * HS for x in r)
    ids['helm'] = S.ell(HP(0.2, 0.6, 1.2), R_((2.7, 3.4, 3.1)), STEEL, axes=hax)
    ids['helmtop'] = S.ell(HP(0.0, 2.8, 1.0), R_((2.5, 0.9, 2.8)), STEEL, axes=hax)
    S.join(ids['helm'], ids['helmtop'], 0.8)
    ids['brow'] = S.cap(HP(2.7, 1.7, 2.7), HP(2.9, 1.7, -0.3), 0.6 * HS, 0.5 * HS, STEEL); S.join(ids['brow'], ids['helm'], 0.4)
    # the right half: the swollen face bursting out of it, a bulging cheek, an underslung jaw that hangs open
    ids['face'] = S.ell(HP(0.8, 0.5, -1.6), R_((2.6, 3.0, 2.6)), FACE, axes=hax)
    ids['cheek'] = S.ell(HP(1.5, -0.2, -2.9), R_((1.7, 2.0, 1.8)), FACE, axes=hax)
    ids['jaw'] = S.ell(HP(1.9, -2.2 - 0.9 * D['mouth'], -0.7), R_((2.6, 1.4, 2.1)), FACE, axes=hax)
    S.melt([ids['face'], ids['cheek'], ids['jaw']], 1.1); S.join(ids['face'], ids['neck'], 1.2); S.join(ids['jaw'], ids['neck'], 1.0)
    S.join(ids['face'], ids['helm'], 0.5)
    k = S.ell(HP(-0.6, 2.0, -2.4), (1.6, 1.5, 1.6), ROT, axes=hax); S.join(k, ids['face'], 0.8); rots.append(k)
    # ---- the great right arm: pale and swollen at the shoulder, black rot from the elbow down, a clawed black hand
    s3, e3, h3 = J['shR'], J['elR'], J['handR']
    ids['upR'] = S.cap(s3, e3, 4.2, 3.2, SKIN)
    ids['foR'] = S.cap(e3, lerp(e3, h3, 0.55), 3.3, 3.4, ROT)
    ids['wrR'] = S.cap(lerp(e3, h3, 0.55), h3, 3.3, 2.4, ROT)
    ids['handR'] = S.ell(add(h3, scl(J['sd'], 0.2)), (3.0, 2.6, 2.8), ROT)
    S.join(ids['upR'], ids['massR'], 1.1); S.join(ids['upR'], ids['foR'], 1.2); S.join(ids['foR'], ids['wrR'], 1.0); S.join(ids['wrR'], ids['handR'], 1.0)
    k = S.ell(lerp(s3, e3, 0.8), (2.0, 1.8, 2.0), ROT); S.join(k, ids['upR'], 1.0); rots.append(k)     # the rot climbing past the elbow
    for o_ in (-1, 0, 1):                                                        # claws curled round the grip
        c0 = add(add(h3, scl(J['bwid'], o_ * 0.9)), scl(J['sd'], 0.3 + 0.3 * o_))
        d_ = nrm(add(scl(J['sd'], 0.5), cross(J['bwid'], J['sd'])))
        S.join(S.cap(add(c0, scl(d_, 1.6)), add(c0, scl(d_, 3.0)), 0.55, 0.15, CLAW), ids['handR'], 0.3)
    # ---- the man's left arm in plate: mail on the upper arm, a vambrace, a gauntlet
    s3, e3, h3 = J['shL'], J['elL'], J['handL']
    ids['upL'] = S.cap(s3, e3, 1.6, 1.35, MAIL)
    ids['foL'] = S.cap(e3, h3, 1.45, 1.2, STEEL)
    ids['elbL'] = S.ell(e3, (1.5, 1.5, 1.5), STEEL)
    ids['handL'] = S.ell(add(h3, scl(nrm(sub(h3, e3)), 0.6)), (1.25, 1.15, 1.3), STEEL)
    S.join(ids['upL'], ids['chest'], 1.4); S.join(ids['upL'], ids['foL'], 0.6); S.join(ids['foL'], ids['handL'], 0.6)
    # ---- legs: bare ashen thighs and shins, a knee cop on the left, wide clawed feet
    for side in 'LR':
        o = 1 if side == 'L' else -1
        h_, k_, f_ = J['hip' + side], J['knee' + side], J['foot' + side]
        th = S.cap(h_, k_, 2.9 if o < 0 else 2.6, 2.2, MAIL)
        sh = S.cap(k_, add(f_, [0, 0.6, 0]), 2.1 if o < 0 else 1.8, 1.5, ROT if o < 0 else SKIN)
        S.join(th, ids['pel'], 2.0); S.join(th, sh, 1.0)
        if o > 0:
            S.join(S.ell(add(k_, scl(nrm(sub(k_, lerp(h_, f_, 0.5))), 0.9)), (1.8, 1.7, 1.7), STEEL), th, 0.3)
        fwf = nrm([fw[0], 0, fw[2]]) if D['fall'] == 0 else fw
        if D['fall'] > 0: fwf = nrm(roty([0, 0, 1], D['yaw'] * 0.4))
        acr = nrm(cross([0, 1, 0], fwf))
        ft = S.ell(add(f_, add(scl(fwf, 1.6), [0, -0.2, 0])), (2.0, 1.1, 2.7), ROT if o < 0 else SKIN, axes=(acr, [0, 1, 0], fwf))
        S.join(ft, sh, 0.9)
        for dx in (-1, 0, 1):
            a0 = add(add(f_, scl(fwf, 3.6)), scl(acr, dx * 1.05)); a1 = add(add(a0, scl(fwf, 1.6)), [0, -0.6, 0])
            S.join(S.cap(a0, a1, 0.55, 0.12, CLAW), ft, 0.4)
    # ---- the greatsword
    if D['sword']:
        sword(S, J)
    S.ids = ids; S.plate = plate; S.rots = rots
    # ---- decals: veins, the rot's embers, the plate's dents, the face
    glow = D['glow']

    def marks_dcl(F, key):
        limb_marks(F, key, ids['upR'], VEIN, (0.25, 0.95), 0.35, phase=0.6, n=3)
        limb_marks(F, key, ids['foR'], CRACK, (0.1, 0.95), 0.36, phase=1.4, n=2, hot=glow)
        limb_marks(F, key, ids['wrR'], CRACK, (0.05, 0.8), 0.36, phase=0.2, n=1, hot=glow)
        for k_ in hot: ell_marks(F, key, k_, glow)
        bruise(F, key, rots + [ids['hump'], ids['foR']])
    S.decals.append(marks_dcl)

    def plate_dcl(F, key):
        plate_marks(F, key, S, crack_out)
        rolled(F, key, plate + [ids['brow']])
    if not broken: S.decals.append(plate_dcl)
    if broken:
        S.decals.append(lambda F, key: torn_edges(F, key, ids))

    def face_dcl(F, key):
        face(F, key, S, J, V, ids, D)
    # inner lines where a part stands in front of the body: the head off the shoulders, the arms off the trunk, the plate off the flesh
    hd_ids = [ids[k_] for k_ in ('helm', 'helmtop', 'brow', 'face', 'cheek', 'jaw')] + [rots[-1]]
    arm_ids = [ids[k_] for k_ in ('upR', 'foR', 'wrR', 'handR')]
    armL = [ids[k_] for k_ in ('upL', 'foL', 'elbL', 'handL')]
    S.decals.insert(0, lambda F, key: separate(F, key, plate, 2.0))
    S.decals.insert(0, lambda F, key: separate(F, key, armL, 2.0))
    S.decals.insert(0, lambda F, key: separate(F, key, arm_ids, 2.2))
    S.decals.insert(0, lambda F, key: separate(F, key, hd_ids, 1.6))
    S.decals.append(face_dcl)
    return S, J, V


def sword(S, J):
    """the greatsword in the right hand: a leather grip, an iron guard and pommel, a long flat notched blade with a fuller and a
    ground edge (a panel, its tip sunk into the floor when it's planted), a thin spine so it never vanishes edge-on"""
    sd, wv, Hd = J['sd'], J['bwid'], J['handR']
    S.cap(add(Hd, scl(sd, -2.8)), add(Hd, scl(sd, 1.2)), 0.7, 0.7, GRIP)
    S.ell(add(Hd, scl(sd, -3.4)), (1.15, 1.15, 1.15), IRON)
    # a broad iron cross, its arms turned down toward the blade
    g0 = J['guard']
    S.cap(add(g0, add(scl(wv, 3.6), scl(sd, 0.6))), add(g0, scl(wv, 1.0)), 0.55, 0.75, IRON)
    S.cap(add(g0, add(scl(wv, -3.6), scl(sd, 0.6))), add(g0, scl(wv, -1.0)), 0.55, 0.75, IRON)
    S.cap(add(g0, scl(wv, 1.1)), add(g0, scl(wv, -1.1)), 0.8, 0.8, IRON)
    b0 = add(J['guard'], scl(sd, 0.4))
    hw0, hw1 = 2.7, 2.1
    L = L_BLADE
    edge = []                                                       # the cutting edge (+w side) from hilt to point, with notches bitten out of it
    notches = ((0.22, 1.1), (0.43, 1.4), (0.52, 0.7), (0.71, 1.2))
    n_ = 60
    us = [k / n_ * 0.88 for k in range(n_ + 1)]
    for u in us:
        hw = hw0 + (hw1 - hw0) * u / 0.88
        nd = 0.0
        for nc, dp in notches:
            if abs(u - nc) < 0.028: nd = max(nd, dp * (1 - abs(u - nc) / 0.028 * 0.5))
        edge.append((u, hw - nd))
    back = [(u, hw0 + (hw1 - hw0) * u / 0.88 - (0.9 if abs(u - 0.33) < 0.022 else 0.0)) for u in us]
    pts = [add(add(b0, scl(sd, u * L)), scl(wv, w_)) for u, w_ in edge]
    pts.append(add(b0, scl(sd, L)))                                   # the point
    pts += [add(add(b0, scl(sd, u * L)), scl(wv, -w_)) for u, w_ in reversed(back)]
    # a planted blade is sunk in the floor: cut the panel where it goes under
    def clip(poly):
        out = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            ia, ib = a[1] >= 0.2, b[1] >= 0.2
            if ia: out.append(a)
            if ia != ib:
                t = (0.2 - a[1]) / (b[1] - a[1]); out.append(lerp(a, b, t))
        return out
    pts = clip(pts)
    if len(pts) > 3: pts = pts[-1:] + pts[:-1]                      # (the renderer takes the panel's plane from its first three points: not three in a row)
    V = S.V
    nrm3 = nrm(cross(sd, wv))

    def shade(xx, yy, z, back_):
        p = V.winv([xx, 0.5 * z - yy, z]); r = sub(p, b0)
        a = dot(r, wv); u = dot(r, sd) / L
        s_ = 0.0
        if abs(a + 0.2) < 0.5 and 0.03 < u < 0.7: s_ -= 0.5            # the fuller: a dark groove
        if a > 1.35: s_ += 0.9                                        # the ground edge: a bright line
        elif a > 0.5: s_ += 0.12
        if a < -1.5: s_ -= 0.3
        if u > 0.9: s_ += 0.4
        return s_
    if len(pts) >= 3: S.poly(pts, BLADE, shade=shade)
    tip = J['tip']
    if tip[1] < 0.2:
        t = (0.2 - b0[1]) / (tip[1] - b0[1]) if abs(tip[1] - b0[1]) > 1e-6 else 1.0
        tip = lerp(b0, tip, clamp_(t, 0, 1))
    S.cap(b0, add(b0, scl(sub(tip, b0), 0.96)), 0.68, 0.45, BLADE)


# ---------------------------------------------------------------- decals
SEP = (26, 16, 24)


def rolled(F, key, pids):
    """the plate's rolled edges: where a lame ends over what is under it, its lip catches the light (a line of the light tone,
    the highlight where it faces up)"""
    st = [hk(c) for c in STEEL.t]
    for pid in pids:
        A = (F.pid == pid) & np.isin(key, st + [hk(STEEL.rim)])
        if not A.any(): continue
        below = np.zeros(key.shape, bool); below[:-1] = (F.pid[1:] != pid) & (key[1:] >= 0)
        edge = A & below
        nb = np.zeros(key.shape, bool); nb[:, 1:] |= edge[:, :-1]; nb[:, :-1] |= edge[:, 1:]
        edge &= nb                                                                    # (a run, not a speck)
        key[edge & (key == st[0])] = st[1]
        key[edge & np.isin(key, [st[1], st[2]])] = st[3]


def separate(F, key, front, gap):
    """a dark line on whatever lies well behind the given parts, along their edge (so they stand off what is behind them)"""
    A = np.isin(F.pid, front) & (key >= 0)
    if not A.any(): return
    g = gap * SCALE
    D_ = F.depth; Hh, Ww = key.shape
    hit = np.zeros(key.shape, bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        a = np.zeros(key.shape, bool); dn = np.full(key.shape, -1e9)
        ys0, ys1 = max(0, -dy), Hh - max(0, dy); xs0, xs1 = max(0, -dx), Ww - max(0, dx)
        a[ys0 + dy:ys1 + dy, xs0 + dx:xs1 + dx] = A[ys0:ys1, xs0:xs1]           # a pixel whose neighbour (-dy,-dx) is in front
        dn[ys0 + dy:ys1 + dy, xs0 + dx:xs1 + dx] = D_[ys0:ys1, xs0:xs1]
        hit |= a & ~A & (key >= 0) & (F.pid >= 0) & (D_ < dn - g)
    key[hit] = hk(SEP)


def _view_pts(F, ys, xs):
    fx, fy = getattr(F, 'FXY', (FX, FY))
    Y = ys - fy; Z = (F.depth[ys, xs] + 0.05 * Y) / 1.025
    return np.stack([xs - fx, 0.5 * Z - Y, Z], 1)


def _cap_coords(F, pid, ys, xs):
    """for pixels on a capsule: how far along it (0..1) and the angle round it (from the view's forward)"""
    G = F.G; pos = {int(c): k for k, c in enumerate(G['ci'])}
    if pid not in pos: return None
    k = pos[pid]; A = G['A'][k]; BA = G['BA'][k]
    Q = _view_pts(F, ys, xs)
    t = np.clip(((Q - A) @ BA) / G['BB'][k], 0, 1)
    r = Q - A - t[:, None] * BA
    ax_ = BA / math.sqrt(G['BB'][k])
    ref = np.array([0.0, 1.0, 0.0]); ref = ref - ax_ * (ref @ ax_)
    if np.linalg.norm(ref) < 1e-3: ref = np.array([1.0, 0, 0]) - ax_ * ax_[0]
    ref /= np.linalg.norm(ref); oth = np.cross(ax_, ref)
    return t, np.arctan2(r @ oth, r @ ref), np.linalg.norm(r, axis=1)


def limb_marks(F, key, pid, col, span, width, phase=0.0, n=2, hot=None):
    """zigzag lines down a limb (veins, the rot's cracks): n of them spaced round it, in the limb's own frame"""
    sel = F.pid == pid
    ys, xs = np.nonzero(sel)
    if not len(ys): return
    cc = _cap_coords(F, pid, ys, xs)
    if cc is None: return
    t, ang, rad = cc
    m = np.zeros(len(ys), bool); core = np.zeros(len(ys), bool)
    for j in range(n):
        tgt = phase + j * 2 * math.pi / n + 0.45 * np.sin(t * 9.0 + j * 2.1 + phase)
        da = np.abs((ang - tgt + np.pi) % (2 * np.pi) - np.pi) * rad / SCALE
        on = (da < width) & (t > span[0]) & (t < span[1])
        m |= on; core |= on & (da < width * 0.4)
    mk = np.zeros(key.shape, bool); mk[ys[m], xs[m]] = True
    pc = np.pad(mk, 1); nb = sum(pc[1 + dy:1 + dy + H, 1 + dx:1 + dx + W] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy)
    mk &= nb > 0
    if hot is None:
        key[mk] = hk(col); return
    if hot > 0.3:
        pc = np.pad(mk, 1)
        near = (pc[1:-1, :-2] | pc[1:-1, 2:] | pc[:-2, 1:-1] | pc[2:, 1:-1]) & ~mk & (F.pid == pid)
        key[near] = hk(EMBER)
    key[mk] = hk(col)
    cm = np.zeros(key.shape, bool); cm[ys[core], xs[core]] = True
    key[mk & cm & (hot > 0.55)] = hk(FIRE2 if hot > 0.95 else CRACK2)


def _ell_unit(F, eid, ys, xs):
    G = F.G; pos = {int(c): k for k, c in enumerate(G['ei'])}
    if eid not in pos: return None
    k = pos[eid]
    Q = _view_pts(F, ys, xs)
    L = np.einsum('ij,nj->ni', G['AX'][k], Q - G['C'][k]) / G['RAD'][k]
    L /= np.maximum(np.linalg.norm(L, axis=1)[:, None], 1e-9)
    return L


def _poly_dist(P, pts):
    d = np.full(len(P), 1e9)
    for a, b in zip(pts, pts[1:]):
        a = np.array(a, float); b = np.array(b, float); ab = b - a
        t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        d = np.minimum(d, np.linalg.norm(P - (a + t[:, None] * ab), axis=1))
    return d


def ell_marks(F, key, eid, glow):
    """the rot's lumps split open on embers"""
    ys, xs = np.nonzero(F.pid == eid)
    if not len(ys): return
    L = _ell_unit(F, eid, ys, xs)
    if L is None: return
    lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1))
    P = np.stack([lon, lat], 1)
    d = np.minimum(_poly_dist(P, [(-1.4, 0.2), (-0.6, 0.55), (0.1, 0.35), (0.8, 0.7)]), _poly_dist(P, [(-0.2, 0.42), (0.1, -0.2), (0.5, -0.45)]))
    m = d < 0.16
    mk = np.zeros(key.shape, bool); mk[ys[m], xs[m]] = True
    if glow > 0.3:
        pc = np.pad(mk, 1); near = (pc[1:-1, :-2] | pc[1:-1, 2:] | pc[:-2, 1:-1] | pc[2:, 1:-1]) & ~mk & (F.pid == eid)
        key[near] = hk(EMBER)
    key[mk] = hk(CRACK)
    cm = np.zeros(key.shape, bool); cm[ys[m & (d < 0.07)], xs[m & (d < 0.07)]] = True
    key[mk & cm & (glow > 0.55)] = hk(CRACK2)


def bruise(F, key, rot_ids):
    """the skin going over to the rot: a band of bruised tones along where they meet, reaching further in fingers"""
    rot = np.isin(F.pid, rot_ids) & (key >= 0)
    sk = {hk(c): hk(BRUISE.t[i]) for i, c in enumerate(SKIN.t)}
    skin = np.isin(key, list(sk))
    d = np.full(key.shape, 99.0); d[rot] = 0
    cur = rot.copy()
    for n in range(1, 5):
        p = np.pad(cur, 1); cur = cur | p[1:-1, :-2] | p[1:-1, 2:] | p[:-2, 1:-1] | p[2:, 1:-1]
        d[cur & (d > n)] = n
    yy, xx = np.mgrid[0:key.shape[0], 0:key.shape[1]]
    reach = 1.0 + 1.0 * (np.sin(xx * 0.9 + yy * 0.35) > 0.5) + 1.0 * (np.sin(yy * 1.3 - xx * 0.5) > 0.75)
    m = skin & (d <= reach) & (d > 0)
    for a, b in sk.items(): key[m & (key == a)] = b


def flesh_veins(F, key, eids, rots):
    """dark veins in the pale running out from where the rot has it: pixels of pale skin within a short reach of a rot pixel,
    on lines following the flesh (a few, branching)"""
    skin = np.isin(F.pid, eids) & np.isin(key, [hk(c) for c in SKIN.t])
    rot = np.isin(F.pid, rots)
    if not rot.any(): return
    for eid in eids:
        ys, xs = np.nonzero(skin & (F.pid == eid))
        if not len(ys): continue
        L = _ell_unit(F, eid, ys, xs)
        if L is None: continue
        lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1))
        wav = np.sin(lon * 5.0 + lat * 3.0) * 0.5 + np.sin(lat * 7.0 - lon * 2.0) * 0.5
        m = np.abs(wav) < 0.09
        mk = np.zeros(key.shape, bool); mk[ys[m], xs[m]] = True
        # only near the rot
        near = rot.copy()
        for _ in range(5):
            p = np.pad(near, 1); near = near | p[1:-1, :-2] | p[1:-1, 2:] | p[:-2, 1:-1] | p[2:, 1:-1]
        mk &= near
        pc = np.pad(mk, 1); nb = sum(pc[1 + dy:1 + dy + H, 1 + dx:1 + dx + W] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy)
        mk &= nb > 0
        key[mk] = hk(VEIN)


# the cracks in the plate, on each piece in its own unit sphere (lon, lat): (level, polyline). Level 1 shows at the first chips,
# 3 when it is about to go. They are kept apart from the sheet (brute_cracks.png), the game draws the levels it has reached.
CRACKS = {
    'bplate': [(1, [(0.15, 0.55), (0.35, 0.3), (0.3, 0.05), (0.5, -0.15)]),
               (2, [(0.3, 0.05), (0.75, 0.15), (1.0, 0.0)]), (2, [(0.5, -0.15), (0.45, -0.5), (0.65, -0.75)]),
               (3, [(-0.1, 0.7), (0.15, 0.55)]), (3, [(0.35, 0.3), (0.8, 0.55), (1.1, 0.5)]), (3, [(0.45, -0.5), (0.0, -0.55), (-0.2, -0.8)]),
               (3, [(0.75, 0.15), (0.95, -0.35), (1.3, -0.4)])],
    'paul': [(1, [(0.6, 0.9), (0.9, 0.55), (0.85, 0.2), (1.2, -0.1)]), (1, [(0.2, 0.6), (0.6, 0.9)]), (2, [(0.9, 0.55), (1.4, 0.5), (1.7, 0.7)]),
             (2, [(0.85, 0.2), (0.6, -0.1)]), (3, [(0.0, 0.8), (0.6, 0.9)]), (3, [(1.4, 0.5), (1.5, 0.1), (2.0, -0.1)]),
             (3, [(0.3, 0.4), (0.6, -0.1), (0.4, -0.5)])],
    'paul2': [(2, [(0.6, 0.6), (0.9, 0.1)]), (3, [(1.2, 0.6), (1.4, 0.0), (1.8, -0.3)])],
}
CRK_DARK = (22, 20, 30)
CRK_LIP = (186, 192, 204)
CRK_HOT = (214, 70, 24)


def plate_marks(F, key, S, out):
    """the plate's dents (baked: a darker pit with a lit rim), and its cracks by level into 'out' (not into the sheet)"""
    steel = np.isin(key, [hk(c) for c in STEEL.t] + [hk(STEEL.rim)])
    names = {S.ids['bplate']: 'bplate', S.ids['paul']: 'paul', S.ids['paul2']: 'paul2'}
    if 'paul3' in S.ids: names[S.ids['paul3']] = 'paul2'
    lvl = np.zeros(key.shape, int); hot = np.zeros(key.shape, bool)
    for eid, nm in names.items():
        ys, xs = np.nonzero((F.pid == eid) & steel)
        if not len(ys): continue
        L = _ell_unit(F, eid, ys, xs)
        if L is None: continue
        lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1))
        P = np.stack([lon, lat], 1)
        for level, pl in CRACKS[nm]:
            d = _poly_dist(P, pl)
            m = d < (0.12 if level == 1 else 0.1)
            cur = lvl[ys[m], xs[m]]
            lvl[ys[m], xs[m]] = np.where((cur == 0) | (cur > level), level, cur)
            if level == 3:
                h_ = d < 0.03
                hot[ys[h_], xs[h_]] = True
        # dents: a couple of pits (a darker tone, lit on the lower right lip)
        for c_lon, c_lat in ((0.5, 0.35), (0.95, -0.4)) if nm == 'bplate' else ((1.1, 0.5),) if nm == 'paul' else ():
            dd = np.hypot(lon - c_lon, lat - c_lat)
            pit = dd < 0.16
            kk = key[ys[pit], xs[pit]]
            key[ys[pit], xs[pit]] = np.where(kk == hk(STEEL.t[2]), hk(STEEL.t[1]), np.where(kk == hk(STEEL.t[1]), hk(STEEL.t[0]), kk))
    if out is None: return
    # thin the crack mask to lines: drop pixels with no crack neighbour (no specks)
    m = lvl > 0
    H_, W_ = key.shape
    pc = np.pad(m, 1); nb = sum(pc[1 + dy:1 + dy + H_, 1 + dx:1 + dx + W_] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy)
    m &= nb > 0
    for y, x in zip(*np.nonzero(m)):
        out.append((x, y, CRK_HOT if hot[y, x] and lvl[y, x] == 3 else CRK_DARK, lvl[y, x]))
        # the lip below/right of a crack catches the light (only on plate, not on another crack)
        for dx, dy in ((1, 1), (0, 1)):
            X, Y = x + dx, y + dy
            if 0 <= X < W_ and 0 <= Y < H_ and steel[Y, X] and not m[Y, X] and F.pid[Y, X] in names:
                out.append((X, Y, CRK_LIP, lvl[y, x])); break


def torn_edges(F, key, ids):
    """where the plate was torn away: raw red marks in the skin under it"""
    for eid in (ids.get('tornL'), ids.get('shLm')):
        if eid is None: continue
        ys, xs = np.nonzero((F.pid == eid) & np.isin(key, [hk(c) for c in SKIN.t]))
        if not len(ys): continue
        L = _ell_unit(F, eid, ys, xs)
        lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1))
        d = np.minimum(_poly_dist(np.stack([lon, lat], 1), [(-0.4, 0.5), (0.2, 0.2), (0.7, 0.45), (1.2, 0.1)]),
                       _poly_dist(np.stack([lon, lat], 1), [(0.0, -0.3), (0.6, -0.1), (1.0, -0.5)]))
        m = d < 0.13
        key[ys[m], xs[m]] = hk((120, 26, 30))
        m2 = d < 0.05
        key[ys[m2], xs[m2]] = hk((176, 52, 44))


def face(F, key, S, J, V, ids, D):
    hs, hu, hf = J['haxes']; hd = J['head']
    HP = lambda f, u_, s_: add(hd, scl(add(add(scl(hf, f), scl(hu, u_)), scl(hs, s_)), HS))
    # the helm is split where the face has pushed out of it: a crack running back over its crown, a dent in its brow
    steel = np.isin(key, [hk(c) for c in STEEL.t] + [hk(STEEL.rim)])
    for eid in (ids['helm'], ids['helmtop']):
        ys, xs = np.nonzero((F.pid == eid) & steel)
        if not len(ys): continue
        L = _ell_unit(F, eid, ys, xs)
        lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1)); P = np.stack([lon, lat], 1)
        d = np.minimum(_poly_dist(P, [(-0.55, 0.1), (-0.3, 0.6), (-0.6, 1.0), (-0.9, 1.5), (-2.4, 1.2)]), _poly_dist(P, [(-0.3, 0.6), (0.2, 0.75)]))
        m = d < (0.09 if eid == ids['helm'] else 0.14)
        key[ys[m], xs[m]] = hk(CRK_DARK)
        dn = np.hypot(lon - 0.35, lat - 0.45) < 0.2
        kk = key[ys[dn & ~m], xs[dn & ~m]]
        key[ys[dn & ~m], xs[dn & ~m]] = np.where(kk == hk(STEEL.t[2]), hk(STEEL.t[1]), np.where(kk == hk(STEEL.t[1]), hk(STEEL.t[0]), kk))
    if dot(V.n(hf), [0, 0.45, 0.9]) < -0.35: return                                # from behind: no face
    # the helm's eye slit: a dark bar across the steel, a dim coal behind it
    for f_ in (3.0, 2.8, 2.5):
        sp = onsurf(F, HP(f_, 0.9, 1.5), add(scl(hf, 1.0), scl(hs, 0.4)), reach=6)
        q = visible(F, sp, FX, FY, tol=1.4, mats=(STEEL,)) if sp else None
        if q and F.pid[q[1], q[0]] in (ids['helm'], ids['helmtop']): break
        q = None
    if q:
        x, y = q
        sw = 1 if abs(V.n(hs)[0]) > 0.5 else 0
        d_ = 1 if V.n(hs)[0] > 0 else -1
        for dx in range(-1, 3):
            xx = x + dx * d_
            if 0 <= xx < W and F.pid[y, xx] in (ids['helm'], ids['helmtop']): put(key, xx, y, STEEL.line)
        put(key, x + d_, y, EYE if D['glow'] > 0.6 else EMBER)
        if sw and 0 <= y + 1 < H and F.pid[y + 1, x] in (ids['helm'],): put(key, x, y + 1, STEEL.t[0])
        # the breath holes: a short vertical seam below
        for dy in (2, 3):
            if 0 <= y + dy < H and F.pid[y + dy, x - d_ * 0] == ids['helm']: put(key, x, y + dy, STEEL.t[0])
    # the swollen face's eye: an ember, bulging, under a ridge of flesh
    sp = onsurf(F, HP(2.4, 0.7, -1.9), add(scl(hf, 0.85), scl(hs, -0.45)), reach=6)
    q = visible(F, sp, FX, FY, tol=1.4, mats=(SKIN, FACE, ROT)) if sp else None
    if q:
        x, y = q
        put(key, x, y - 1, SKIN.line)
        if 0 <= x + 1 < W and key[y - 1, x + 1] >= 0: put(key, x + 1, y - 1, SKIN.line)
        put(key, x, y, EYEW if D['glow'] > 0.7 else EYE)
        if key[y, x + 1] >= 0: put(key, x + 1, y, EYE)
        if y + 1 < H and key[y + 1, x] >= 0: put(key, x, y + 1, EMBER)
    # the mouth: an underslung jaw of yellowed teeth, opening on the dark (a furnace when he roars)
    for f_, u_ in ((2.9, -1.7), (2.6, -1.9), (2.2, -2.0)):
        sp = onsurf(F, HP(f_, u_ - 0.4 * D['mouth'], -0.6), add(scl(hf, 1.0), scl(hu, -0.2)), reach=6)
        q = visible(F, sp, FX, FY, tol=1.4, mats=(SKIN, FACE, ROT)) if sp else None
        if q and F.pid[q[1], q[0]] in (ids['jaw'], ids['face'], ids['cheek']): break
        q = None
    if q:
        x, y = q
        ws = 2 if abs(V.n(hs)[0]) > 0.5 else 1
        rows = 1 + int(round(2 * D['mouth']))
        for dy in range(rows):
            for dx in range(-ws, ws + 1):
                c = MAWC
                if D['mouth'] > 0.75 and dy == rows // 2 and abs(dx) < ws: c = (210, 70, 26)
                put(key, x + dx, y + dy, c)
        for dx in range(-ws, ws + 1):
            if (dx + ws) % 2 == 0: put(key, x + dx, y, TOOTH)
            if rows > 1 and (dx + ws) % 2 == 1: put(key, x + dx, y + rows - 1, TOOTH)
        put(key, x - ws - 1, y + rows, TOOTH) if rows > 1 else None
        put(key, x + ws + 1, y - 1, TOOTH)


# ---------------------------------------------------------------- render
# the swings' smears: (anim, frame) -> how much of the way from the previous key the smear reaches back (1: all of it)
SMEARS = {('slam', 4): 0.75, ('sweep', 3): 0.55, ('sweep', 4): 0.8, ('sweep', 5): 0.8, ('sweep', 6): 0.35}
SM = [(58, 64, 84), (118, 130, 154), (178, 190, 208), (226, 232, 238)]          # dark tail, body, leading edge, the hot line at the edge


def smear(F, im, V, kind, i, J1):
    """a solid crescent swept by the blade from the previous key to this one: stepped tones (dark at the tail, pale toward the
    blade, a bright line along the path of the point), drawn behind what is nearer than it and never over the sword itself"""
    back = SMEARS.get((kind, i))
    if not back: return im
    J0 = pose(kind, i - 1)
    n = 14
    def blade(t):
        h = lerp(J0['handR'], J1['handR'], t); d = nrm(lerp(J0['sd'], J1['sd'], t))
        return h, d
    samples = []
    for k in range(n + 1):
        t = 1 - back + back * k / n
        h, d = blade(t)
        L0 = L_GUARD + 0.4 + L_BLADE
        q = []
        tt = k / n; w = 0.1 + 0.34 * tt                                              # the band widens from the tail to the blade
        for u in (1.0 - w, 1.0 - w * 0.45, 0.97, 1.03):
            p3 = add(h, scl(d, L0 * u))
            if p3[1] < 0.3: p3 = [p3[0], 0.3, p3[2]]
            q.append(p3)
        samples.append((k / n, q))
    a = np.array(im); Hh, Ww = a.shape[:2]
    dep = F.depth
    sword_m = set(id(m) for m in (BLADE, IRON, GRIP))
    swordpix = np.isin(F.mat, [mi for mi, m in enumerate(F.mats) if id(m) in sword_m])
    from make_boss import fillpoly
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
        if a[y, x, 3] > 0 and dep[y, x] > dz - 0.5: continue                      # something of him is in front of the smear
        if a[y, x, 3] > 0 and tuple(a[y, x, :3]) == INK and dep[y, x] < -1e8:     # (his outline next to it: keep it)
            continue
        a[y, x] = list(c) + [255]
    return Image.fromarray(a, 'RGBA')


def paint(theta, kind, i, broken=False):
    cr = []
    S, J, V = sculpt(theta, kind, i, broken, None if broken else cr)
    F = render(S, W, H, FX, FY)
    im = seal(finish(F, edge=2.4, minbit=6, slits=2))
    im = smear(F, im, V, kind, i, J)
    ck = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    a = np.array(im)
    if cr:
        p = ck.load()
        for x, y, c, lv in cr:
            if a[y, x, 3] > 0 and tuple(a[y, x, :3]) != INK: p[x, y] = c + (255 - int(lv),)
    return im, ck, J, V


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']


def pt(V, p, ref=None):
    """[x across, g down the screen on the ground, h up, front] in pixels from the feet"""
    a = V.w(p)
    return [round(a[0], 1), round(0.5 * a[2], 1), round(a[1], 1), (1 if ref is None or V.depth(p) > V.depth(ref) else 0)]


def points(d, kind, i):
    V = View(math.radians(DIRS[d]), SCALE); J = pose(kind, i)
    hp = V.p(J['head']);
    return {'hand': pt(V, J['handR'], J['chest']), 'tip': pt(V, J['tip'], J['chest']), 'guard': pt(V, J['guard'], J['chest']),
            'head': [round(hp[0] + FX, 1), round(hp[1] + FY, 1)], 'shL': pt(V, J['shL'], J['chest']), 'chest': pt(V, J['chest'])}


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 19.0) ** 2 + ((y + 0.5 - FY - 0.5) / 5.0) ** 2
            if d <= 1: p[x, y] = (20, 12, 18, 120 if d < 0.5 else 75)
    return im


# ---------------------------------------------------------------- the dropped sword and the plate's pieces
SW_W, SW_H = 96, 64


def sword_lying(ang):
    """the sword lying flat on the floor, turned ang (0: point to the east, turning clockwise on screen)"""
    V = View(0.0, SCALE); S = Sculpt(V); S.neps = 1.0; S.aos = 0.5
    t = math.atan2(2 * math.sin(ang), math.cos(ang))               # (on screen the floor's depth is halved)
    sd = nrm([math.cos(t), 0.0, math.sin(t)])                       # (screen east = +x; screen south = +z)
    wv = nrm(cross([0, 1, 0], sd))
    J = {'sd': sd, 'bwid': wv, 'handR': add(scl(sd, -14.0), [0, 0.7, 0])}
    J['guard'] = add(J['handR'], scl(sd, L_GUARD)); J['tip'] = add(J['handR'], scl(sd, L_GUARD + 0.4 + L_BLADE))
    sword(S, J)
    F = render(S, SW_W, SW_H, SW_W // 2, SW_H // 2)
    return seal(finish(F, edge=2.0, minbit=3, slits=1))


DB_W = DB_H = 48


def debris(piece, ang, inside=False):
    """a piece of the plate lying on the floor, a little askew: the pauldron (two lames, rivets) or the half breastplate (its
    keel down the middle), dented and cracked right through, the dark of its hollow showing under the raised edge"""
    V = View(ang, SCALE); S = Sculpt(V); S.neps = 1.0; S.aos = 0.5
    cr = []
    tilt = (nrm([1, 0.35, 0]), nrm([-0.35, 1, 0]), nrm([0, 0, 1]))
    if piece == 'paul':
        S.ids = {'paul': S.ell([0, 0.0, 0], (6.2, 2.0, 6.0), DSTEEL, axes=tilt), 'paul2': S.ell([3.2, -0.5, -4.0], (4.8, 1.5, 4.2), DSTEEL, axes=tilt), 'bplate': -1}
    else:
        S.ids = {'bplate': S.ell([0, 0.0, 0], (5.6, 1.9, 7.2), DSTEEL, axes=tilt), 'paul': -1, 'paul2': -2}
        k = S.cap([0.7, 1.9, -5.8], [0.7, 1.9, 5.8], 0.7, 0.7, DSTEEL); S.join(k, S.ids['bplate'], 0.8)
    S.decals.append(lambda F, key: plate_marks(F, key, S, cr))

    def worn(F, key):
        # a lame's step line, rivets round the rim, and a split right through it (wide, so it reads lying on the floor)
        for eid in (S.ids['paul'], S.ids['paul2'], S.ids['bplate']):
            ys, xs = np.nonzero((F.pid == eid) & (key >= 0))
            if eid < 0 or not len(ys): continue
            L = _ell_unit(F, eid, ys, xs)
            if L is None: continue
            lon = np.arctan2(L[:, 0], L[:, 2]); lat = np.arcsin(np.clip(L[:, 1], -1, 1))
            step = np.abs(lat - 0.55) < 0.08
            riv = (np.abs(lat - 0.2) < 0.12) & (np.abs(((lon + 3.3) % 0.8) - 0.4) < 0.11)
            split = _poly_dist(np.stack([lon, lat], 1), [(-2.6, 0.2), (-1.2, 0.9), (0.0, 1.2), (0.9, 0.7), (2.2, 0.3)]) < 0.13
            key[ys[step], xs[step]] = hk(DSTEEL.t[0])
            key[ys[riv], xs[riv]] = hk(DSTEEL.t[3])
            key[ys[split], xs[split]] = hk(CRK_DARK)
    S.decals.append(worn)

    def bake(F, key):
        for x, y, c, lv in cr:
            if key[y, x] >= 0: put(key, x, y, c if c != CRK_HOT else CRK_DARK)
    S.decals.append(bake)

    def hollow(F, key):
        # turned over: the inside of the shell, dark, inside a lit rolled rim with its rivets
        fig = key >= 0
        inner = fig.copy()
        for _ in range(2):
            p = np.pad(inner, 1); inner = inner & p[1:-1, :-2] & p[1:-1, 2:] & p[:-2, 1:-1] & p[2:, 1:-1]
        rim = fig & ~inner
        lit = np.isin(key, [hk(DSTEEL.t[2]), hk(DSTEEL.t[3]), hk(DSTEEL.rim)])
        key[inner] = np.where(lit[inner], hk(DSTEEL.t[0]), hk(DSTEEL.line))
        p = np.pad(inner, 1); deep = inner & p[:-2, 1:-1] & p[1:-1, :-2]
        key[inner & ~deep] = hk(DSTEEL.t[0])
        ys, xs = np.nonzero(rim)
        for n, (y, x) in enumerate(zip(ys, xs)):
            if (x + 2 * y) % 5 == 0: key[y, x] = hk(DSTEEL.t[3])
            elif y < np.mean(ys): key[y, x] = hk(DSTEEL.t[2])
    if inside: S.decals.append(hollow)
    F = render(S, DB_W, DB_H, DB_W // 2, DB_H // 2 + 4); F.FXY = (DB_W // 2, DB_H // 2 + 4)
    return seal(finish(F, edge=2.0, minbit=3, slits=1))


def _job(a):
    d, k, i, br = a
    im, ck, J, V = paint(math.radians(DIRS[d]), k, i, br)
    return (d, k, i, br), (im, ck)


if __name__ == '__main__':
    only = os.environ.get('ONLY'); anims = os.environ.get('ANIMS'); brk = os.environ.get('BROKEN')
    rows = only.split(',') if only else ROWS
    cols = [(k, i) for k, i in COLS if not anims or k in anims.split(',')]
    variants = [False, True] if not (only or anims) else ([True] if brk == '1' else [False, True] if brk == 'both' else [False])
    jobs = [(d, k, i, br) for br in variants for d in rows for k, i in cols]
    extras = os.environ.get('EXTRAS') == '1'
    if extras: jobs = []
    from multiprocessing import Pool
    with Pool(4) as pool: F = dict(pool.map(_job, jobs, chunksize=2))
    sheets = {br: Image.new('RGBA', (W * len(cols), H * len(rows)), (0, 0, 0, 0)) for br in variants}
    cks = Image.new('RGBA', (W * len(cols), H * len(rows)), (0, 0, 0, 0))
    for (d, k, i, br), (im, ck) in F.items():
        r = rows.index(d); c = cols.index((k, i))
        sheets[br].paste(im, (c * W, r * H))
        if not br: cks.paste(ck, (c * W, r * H))
    if len(sys.argv) > 1 and not extras:                              # a zoomed look over a dull ground
        Z = 2
        for br in variants:
            G = Image.new('RGBA', sheets[br].size, (70, 64, 72, 255)); G.alpha_composite(sheets[br])
            if not br and os.environ.get('CRACKS'): G.alpha_composite(Image.fromarray(np.where((np.array(cks)[:, :, 3:] > 0), np.concatenate([np.array(cks)[:, :, :3], np.full(cks.size[::-1] + (1,), 255, np.uint8)], 2), 0).astype(np.uint8), 'RGBA'))
            G.resize((G.width * Z, G.height * Z), Image.NEAREST).save(sys.argv[1].replace('.png', '_broken.png') if br else sys.argv[1])
    if not (only or anims):
        os.makedirs(OUT, exist_ok=True)
        if not extras:
            sheets[False].save(os.path.join(OUT, 'brute_sheet.png')); sheets[True].save(os.path.join(OUT, 'brute_broken.png'))
            cks.save(os.path.join(OUT, 'brute_cracks.png'))
        shadow_img().save(os.path.join(OUT, 'brute_shadow.png'))
        sw = Image.new('RGBA', (SW_W * 16, SW_H), (0, 0, 0, 0))
        for k in range(16): sw.paste(sword_lying(k * math.pi / 8), (k * SW_W, 0))
        sw.save(os.path.join(OUT, 'brute_sword.png'))
        db = Image.new('RGBA', (DB_W * 8, DB_H), (0, 0, 0, 0))
        for j, (pc, a) in enumerate([(p_, a_) for p_ in ('paul', 'bplate') for a_ in (0.3, 1.9, 3.4, 4.9)]): db.paste(debris(pc, a, inside=j % 2 == 1), (j * DB_W, 0))
        db.save(os.path.join(OUT, 'brute_debris.png'))
        P = {d: {f: [] for f in ('hand', 'tip', 'guard', 'head', 'shL', 'chest')} for d in ROWS}
        for d in ROWS:
            for k, i in COLS:
                q = points(d, k, i)
                for f in q: P[d][f].append(q[f])
        json.dump({'image': 'brute_sheet.png', 'broken': 'brute_broken.png', 'cracks': 'brute_cracks.png', 'shadow': 'brute_shadow.png',
                   'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS, 'columns': ['%s %d' % (k, i + 1) for k, i in COLS],
                   'animations': ANIMS, 'head_r': [6, 6],
                   'strike': {'slam': {'raise': 2, 'impact': 5, 'free': 8}, 'sweep': {'glint': 1, 'from': 3, 'to': 6}, 'charge': {'run': 3}},
                   'points': {'fields': ['x', 'g', 'h', 'front'], 'rows': P,
                              'notes': 'per row, per column of the sheet: hand (the great hand), tip and guard of the sword, shL (the armoured shoulder), chest: [x across, g down the screen on the ground, h up, front: nearer the viewer than the chest]; head: its centre in frame pixels'},
                   'sword': {'image': 'brute_sword.png', 'frame': {'w': SW_W, 'h': SW_H}, 'anchor': {'x': SW_W // 2, 'y': SW_H // 2}, 'angles': 16, 'notes': 'frame k: the point toward screen angle k * 22.5 deg (0 east, clockwise)'},
                   'debris': {'image': 'brute_debris.png', 'frame': {'w': DB_W, 'h': DB_H}, 'anchor': {'x': DB_W // 2, 'y': DB_H // 2 + 4}, 'pieces': {'pauldron': [0, 1, 2, 3], 'breastplate': [4, 5, 6, 7]}},
                   'notes': ['every direction is the figure turned, not mirrored', 'brute_broken.png: the same frames with the pauldron and half breastplate gone',
                             'brute_cracks.png: crack pixels over brute_sheet.png; alpha 255 - level (1..3): draw the levels reached',
                             'slam: the blade sinks into the floor on frame 6 (index 5) and is stuck through index 7; sweep: the cut runs from index 3 to 6',
                             'death frames have no sword: he drops it as he dies (brute_sword.png lies where it fell)']},
                  open(os.path.join(OUT, 'brute_sheet.json'), 'w'), indent=None, separators=(',', ':'))
    print('written brute', len(F), 'frames')
