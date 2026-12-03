"""The bloater: a swollen demon for a top-down pixel-art game. It waddles at the player, swells up when it gets close and bursts.

Run:  python3 make_bloater.py      (needs make_boss.py beside it, for the sculptor; Pillow and numpy. About 20 seconds on four
                                    cores.)

A walking corpse blown up with spores: diseased and horrible, not cute. A great distended belly sags low and forward on short,
splayed legs, an apron of fat hanging over the groin in a fold of its own; its hide is a dead pallor (sallow yellow-grey with
violet shadows), blotched with olive rot and purple livor, marbled with dark veins and pitted with open sores that weep red with
a rim of pus. The rest of him is a darker bruised hide. He is hunched, the bones of his spine knobbing through the skin of the
back, a tumour swelling one shoulder; the head is small and sunk low off the front of the hump, lolling to one side: one eye a
bulging glowing ball, the other a pinprick in a dark pit, and no lips, the teeth bared in raw gums from corner to corner, the
bile glowing between them when it gapes. Two stubby yellowed horns, one snapped off short. The arms are withered little things
on that body, long knuckly fingers on the belly; a bald rat's tail drags behind. Pustules of spores grow in clusters all over him
(belly, flanks, back, hump, thighs, one on the scalp): domes in the hide, each capped with a disc of light that is dark green at
the rim, bright in the middle and white-hot at the core when it flares; they pulse in three groups so the glow ripples across
him, and the hide round a flaring one catches its light. The only hot colour is the sick acid yellow-green of the glow.

Movement: idle is a wheezing breath (a slow heave in, the belly rising and filling, then a quick breath out through the open mouth
that rattles the fat); walk is a heavy waddle, the body rolling over each planted foot and dropping as it lands. The belly, the head
and the tail are springy masses hung on the body and simulated, so they lag, overshoot and jiggle; the loops are run round and round
until they settle, so they close seamlessly. Seen from the side (E, W) he is turned a little toward us, his face more, so both legs
and the face read; the other six directions are the plain turn.

Swell (the game starts it when the player is near): over eight frames the belly and the pustules blow up (the pustules faster),
the hide stretches thin and pales to a jaundiced yellow, the rot blotches stretching and fading and the fold filling out, glowing
veins creep out from the pustules and join them up, the glow quickens to a flicker and climbs to white, the legs splay, the arms
are pushed out stiff and the head rides up on the fat, eyes bulging, mouth gaping on the glow between the teeth. The last two
frames are the biggest, trembling a pixel against each other, so the game can loop them.

Pop: the skin splits along the veins in white-hot tears; a ragged flash of spore-light; a ring of it racing over the ground out to
the damage radius; torn flaps of raw flesh and hide and the head flung out tumbling (sculpted and outlined like the body; the head
lands still grinning), globs of glowing slime sprayed out in arcs with streaks behind them; a cloud of spores billowing up hot and
cooling; the pieces landing in a splatter of dark gore with pools of glowing slime and streaks thrown out round it. The last frame
is exactly the stain plus the first frame of the lingering cloud, so the game can swap to those without a seam. Everything after
the split is the same in every direction. The cloud is sculpted too: a ring of billows melted into one rolling mass low over the
stain, lit like everything else, edged in a dark olive line (not ink: it is gas), a little see-through; glowing motes rise out of
it.

Built like the demon and the boss (see make_boss.py): a 3D skeleton posed every frame and turned to eight facings (never mirrored),
the flesh sculpted from round shapes melted into one surface, ray-marched to pixels, three flat tones per material lit from the
upper left, parts told apart inside by a darker tone (never a black line), one near-black outline round the whole figure. The glow
caps, the rot blotches (found per pixel from the point of the belly under it, so they stay on him and stretch as he swells), the
veins, the sores, the eyes and the mouth are decals laid on after the clean-up passes, so they are never eaten by them. An outline
pixel left shut inside the figure takes the dark round it (seal()), so no speck of black line is left inside.

Frames 96 x 96, feet on row 72 at column 48 (the knight's frame and anchor). The cloud and the stain are 96 x 64 with the ground
point at (48, 40): the bottom 64 rows of a bloater frame.
"""
import math, os, json, random
from collections import deque
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, catmull, ik, v, add, sub, scl, nrm, dot, cross, lerp,
                       roty, rotx, INK, LIGHT, ground)

HERE = os.path.dirname(os.path.abspath(__file__))
W = H = 96
FX, FY = 48, 72
CW, CH, CX, CY = 96, 64, 48, 40                                    # the cloud and the stain: the bottom 64 rows of a frame
SCALE = 1.35                                                       # pixels per unit of the rig
LIFT = 1.8                                                         # how much longer legs raise the body off the ground
EYEV = nrm([0.0, 0.5, 1.0])                                        # toward the viewer, in view coordinates


def hx(c): return (c[0] << 16) | (c[1] << 8) | c[2]
def mix(a, b, t): return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def rotz(p, a, about=(0, 0, 0)):
    """roll about the forward axis through 'about': a > 0 tips the top toward his right (-x)"""
    c, s = math.cos(a), math.sin(a); x, y = p[0] - about[0], p[1] - about[1]
    return [about[0] + x * c - y * s, about[1] + x * s + y * c, p[2]]


# ---------------------------------------------------------------- materials
# the hide: a dark, bruised purple-brown; the distended belly a dead pallor, sallow yellow-grey with violet shadows. Both stretch
# thinner and paler as he swells (four steps), the belly to a jaundiced yellow
HIDE_REST = [(24, 17, 24), (48, 34, 43), (74, 54, 62), (96, 72, 78)]
HIDE_TAUT = [(36, 28, 34), (66, 54, 57), (98, 84, 79), (124, 108, 96)]
BELLY_REST = [(38, 30, 40), (72, 64, 60), (104, 96, 74), (128, 118, 90)]
BELLY_TAUT = [(52, 50, 44), (100, 98, 74), (144, 142, 100), (176, 174, 126)]
# the rot in the belly's hide: blotches of it, in the same three tones (olive-green necrosis, and bruise-purple livor)
ROT = [(40, 46, 32), (74, 86, 52), (112, 124, 72), (138, 150, 92)]
LIVOR = [(42, 30, 50), (76, 56, 84), (110, 90, 112), (134, 116, 132)]
VEIN_DARK = (58, 46, 82)                                           # the veins under the hide, at rest
SORE, SORE2, PUS = (96, 26, 34), (58, 14, 24), (204, 190, 100)     # open sores: wet red, deep red, a rim of pus


def _ramp(lo, hi_, i, cuts):
    t = i / 3.0
    tn = [mix(a, b, t) for a, b in zip(lo, hi_)]
    return Mat(hx(tn[0]), hx(tn[1]), hx(tn[2]), hi=hx(tn[3]), line=hx(mix(tn[0], (20, 6, 16), 0.45)), cuts=cuts, ao=0.35)


HIDES = [_ramp(HIDE_REST, HIDE_TAUT, i, (0.08, 0.44 - 0.04 * i, 0.9 - 0.07 * i)) for i in range(4)]
# horn: yellowed and filthy, one of them snapped off; bone: the toe and finger nails, dirty
HORN = Mat(0x3a3226, 0x726448, 0xa89870, hi=0xcabc92, line=0x241e18, cuts=(-0.02, 0.45, 0.92), ao=0.15)
BONE = Mat(0x3c3428, 0x7a6c52, 0xb4a47c, line=0x261e1a, cuts=(0.0, 0.5, 9), ao=0.15)


def _horn_tex(d):
    u = d['u']
    return np.where(u < 0.3, -0.5, 0.0) + np.where((u * 5.0) % 1.0 < 0.25, -0.35, 0.0)


def _bone_tex(d):
    return d['t'] * 0.5


HORN.tex = _horn_tex; BONE.tex = _bone_tex
BELLIES = [_ramp(BELLY_REST, BELLY_TAUT, i, (0.1, 0.46 - 0.03 * i, 0.86 - 0.04 * i)) for i in range(4)]
HIDE = HIDES[0]
MEAT = Mat(0x40161c, 0x702a2e, 0x9c4c48, line=0x260c12, cuts=(0.0, 0.45, 9), ao=0.3)          # torn flesh, the inside of the hide
# the spores: lit from inside (by facing, not by the lamp), four levels of glow from dim to white-hot
SPORE_T = [[(96, 40, 16), (176, 78, 22), (226, 128, 36), (248, 186, 96)],      # an ember orange
           [(112, 46, 16), (204, 96, 26), (244, 150, 46), (255, 210, 130)],
           [(130, 54, 18), (226, 112, 30), (255, 172, 64), (255, 228, 170)],
           [(160, 70, 20), (246, 140, 40), (255, 204, 110), (255, 246, 222)]]


def _spore_tex(d):
    n = d['n']
    return -0.72 * (n @ np.array(LIGHT)) + 1.3 * (n @ np.array(EYEV)) - 0.2


SPORES = []
for tn in SPORE_T:
    m = Mat(hx(tn[0]), hx(tn[1]), hx(tn[2]), hi=hx(tn[3]), line=hx(mix(tn[0], (16, 24, 10), 0.4)), cuts=(0.42, 0.78, 1.08), ao=0.25)
    m.tex = _spore_tex
    SPORES.append(m)
EYE, EYEW = (250, 150, 44), (255, 226, 160)                        # the sick glow, in the eyes and the mouth as in the spores
MAW = (34, 10, 22)
GUM, TOOTH = (92, 34, 40), (198, 186, 146)                       # the lipless mouth: raw gums, yellowed teeth
BILE, BILE2 = (214, 104, 28), (250, 168, 64)
VEIN = [SPORE_T[0][0], SPORE_T[1][1], SPORE_T[2][1], SPORE_T[3][2]]   # the veins brighten as he swells
HALO = [(98, 64, 46), (136, 90, 60), (182, 124, 80)]               # hide lit by a flaring pustule, by how stretched it is

# ---------------------------------------------------------------- timing
FRAME_MS = {'idle': [200, 190, 190, 230, 110, 150], 'walk': [120] * 8,
            'swell': [150, 130, 120, 110, 100, 90, 60, 60], 'pop': [130, 50, 60, 70, 90, 110, 160]}
IDLE_B = [0.0, 0.35, 0.72, 1.0, 0.45, 0.08]                       # the breath, frame by frame: a slow wheezing heave in, a rattle out
SWELL_S = [0.1, 0.22, 0.36, 0.5, 0.64, 0.8, 1.0, 1.0]             # how swollen, frame by frame (the last two trembling at the top)
POP_T = [0.0, 0.04, 0.1, 0.18, 0.28, 0.42, 0.62]                  # the burst's own clock (seconds after the split), frame by frame


def cyc(keys, ph, loop=True):
    n = len(keys)
    if loop:
        i0 = int(math.floor(ph)) % n; i1 = (i0 + 1) % n
    else:
        ph = min(max(ph, 0.0), n - 1); i0 = min(int(ph), n - 1); i1 = min(i0 + 1, n - 1)
    f = ph - math.floor(ph); f = f * f * (3 - 2 * f)
    return keys[i0] + (keys[i1] - keys[i0]) * f


def drivers(phase, kind):
    """the scalar drivers of a pose at a (possibly fractional) phase"""
    d = dict(s=0.0, breath=0.0, bob=0.0, roll=0.0, sway=0.0, yaw=0.0, lean=0.06, legs={'L': (0.0, 0.0), 'R': (0.0, 0.0)},
             arm={'L': 0.0, 'R': 0.0}, open=0.0, hlift=0.0, hpitch=0.0, hsway=0.0, shake=0.0, rattle=0.0, rupture=False, t=0.0)
    if kind == 'walk':
        ph = phase / 8 * 2 * math.pi; s_, c_ = math.sin(ph), math.cos(ph)
        d['legs'] = {'L': (s_, max(0.0, c_) ** 1.3), 'R': (-s_, max(0.0, -c_) ** 1.3)}
        d['roll'] = 0.16 * math.cos(ph - 0.5)                              # rolling over onto the planted foot
        d['sway'] = -0.9 * math.cos(ph - 0.5)
        d['bob'] = -1.0 * math.sin(ph - 0.45) ** 2 + 0.3                   # dropping as each foot lands, a beat late
        d['yaw'] = math.radians(6 * s_)
        d['arm'] = {'L': -0.6 * s_, 'R': 0.6 * s_}
        d['hsway'] = 0.25 * math.cos(ph - 1.2)
        d['lean'] = 0.1
    elif kind == 'swell':
        s = cyc(SWELL_S, phase, loop=False)
        d['s'] = s
        d['open'] = min(1.0, s * 1.6)
        d['hpitch'] = 0.18 * s
        d['breath'] = 0.3
        if phase >= 5.5:                                                     # the top: trembling, one frame against the other
            d['shake'] = 1.0 if int(round(phase)) % 2 == 0 else -1.0
        d['lean'] = 0.02
    elif kind == 'pop':
        d['s'] = 1.12; d['open'] = 1.0; d['hpitch'] = 0.3; d['rupture'] = True; d['lean'] = 0.0; d['breath'] = 0.3
    else:
        b = cyc(IDLE_B, phase)
        d['breath'] = b
        d['bob'] = -0.25 * b
        d['hlift'] = 0.35 * b
        d['hpitch'] = 0.12 * b
        d['open'] = 1.0 if 3.6 < (phase % 6) < 5.4 else 0.0               # the wheeze out through the open mouth
        fr = int(round(phase)) % 6
        d['rattle'] = {4: 1.0, 5: -0.6}.get(fr, 0.0)                         # the breath out rattles the fat
        d['arm'] = {'L': 0.15 * b, 'R': 0.15 * b}
    d['t'] = phase
    return d


def ell_surf(E, dirn):
    """a point on an ellipsoid (centre, radii, axes) in the direction dirn of its own frame, and the outward normal there"""
    c, r, ax = E; u = nrm(dirn)
    p = c
    nn = [0.0, 0.0, 0.0]
    for i in range(3):
        p = add(p, scl(ax[i], r[i] * u[i])); nn = add(nn, scl(ax[i], u[i] / r[i]))
    return p, nrm(nn)


def pose(phase, kind):
    D = drivers(phase, kind); J = {'D': D}
    s = D['s']; b = D['breath']; up = D['bob']
    pel = v(D['sway'], 5.6 + LIFT + up + 1.0 * s, 0.0)
    roll, lean, yaw = D['roll'], D['lean'], D['yaw']
    T = lambda p: roty(rotz(rotx(p, lean, pel), roll, pel), yaw, pel)
    Tn = lambda d_: roty(rotz(rotx(d_, lean), roll), yaw)
    ax = (Tn([1, 0, 0]), Tn([0, 1, 0]), Tn([0, 0, 1]))
    J['axes'] = ax; J['T'] = T; J['pel'] = pel
    g = 1 + 1.05 * s; bb = 1 + 0.05 * b                                    # chubby at rest; the swell more than doubles the belly
    sx = D['sway']; y0 = up + 1.0 * s + LIFT
    # the trunk: one great belly hung low and forward, a narrower hump of fat over the shoulders set back on it, the rump behind;
    # the small head rests on the top of the belly in front of the hump, its chin sunk in the fat
    J['belly0'] = T(v(sx, 9.2 + y0 + 2.2 * s + 0.9 * b, 2.2 + 1.6 * s + 0.3 * b))
    J['bellyR'] = [7.2 * g * bb, 5.9 * g * (1 + 0.08 * b), 6.7 * g * bb]
    J['chest0'] = T(v(sx, 16.4 + y0 + 4.0 * s + 0.5 * b, -1.0 - 0.4 * s))
    J['chestR'] = [6.2 * (1 + 0.4 * s), 4.8 * (1 + 0.3 * s), 5.2 * (1 + 0.36 * s)]
    J['back0'] = T(v(sx, 11.2 + y0 + 1.6 * s + 0.25 * b, -2.6 - 0.9 * s))
    J['backR'] = [7.0 * (1 + 0.45 * s), 6.4 * (1 + 0.42 * s), 5.4 * (1 + 0.45 * s)]
    J['pel0'] = T(v(sx, 6.2 + LIFT + (y0 - LIFT) * 0.6, -1.8))
    J['pelR'] = [6.6 * (1 + 0.3 * s), 4.0 * (1 + 0.2 * s), 5.0 * (1 + 0.3 * s)]
    J['head'] = T(v(sx + D['hsway'] - 0.6, 19.0 + y0 + 6.0 * s + D['hlift'], 6.6 + 2.4 * s))     # hanging low off the front of the hump, askew
    J['jowl0'] = J['head']
    J['nape0'] = T(v(sx, 18.8 + y0 + 5.0 * s + 0.45 * b, 2.6 + 1.6 * s))
    J['napeR'] = [5.4 * (1 + 0.35 * s), 2.8 * (1 + 0.3 * s), 3.4 * (1 + 0.3 * s)]
    hp_ = D['hpitch'] - 0.12                                                    # the face hangs a little down, toward the ground ahead
    hs = Tn([1, 0, 0]); hu = nrm(Tn([0, math.cos(hp_), -math.sin(hp_)])); hf = nrm(Tn([0, math.sin(hp_), math.cos(hp_)]))
    ck = 0.24 - 0.1 * s                                                          # the head lolls to one side
    hs, hu = nrm(add(scl(hs, math.cos(ck)), scl(hu, math.sin(ck)))), nrm(add(scl(hu, math.cos(ck)), scl(hs, -math.sin(ck))))
    J['haxes'] = (hs, hu, hf)
    J['tail0'] = T(v(sx, 6.4 + LIFT + (y0 - LIFT) * 0.6, -6.0 - 0.8 * s))
    for side in 'LR':
        o = 1 if side == 'L' else -1
        J['sh' + side] = T(v(sx + o * (6.2 + 4.0 * s), 15.8 + y0 + 4.0 * s + 0.4 * b, 0.4))
        J['hip' + side] = T(v(sx + o * (4.6 + 1.8 * s), 5.6 + LIFT + (y0 - LIFT) * 0.5, 0.4))
    # the legs: short and splayed, the foot planted flat, toes forward
    for side in 'LR':
        o = 1 if side == 'L' else -1
        stride, lift = D['legs'][side]
        ft = v(o * (8.0 + 1.6 * s), 1.15 + lift * 2.4, 2.8 + stride * 2.6)
        hip = J['hip' + side]
        kn, an = ik(hip, ft, 4.3, 4.1, [o * 0.55, 0.1, 1.0])
        J['knee' + side], J['ankle' + side] = kn, an
        J['foot' + side] = add(an, [o * 0.15, -0.2, 0.9 + 0.3 * lift])
        J['toe' + side] = add(an, [o * 0.25, -0.55 + lift * 0.3, 2.9])
    J['s'] = s
    return J


# ---------------------------------------------------------------- secondary motion: the belly, the jowls and the tail, simulated
_SIM = {}


def secondary(kind):
    """springy masses hung on the body: the belly (heavy, slow), the jowls (light, quick), the tail tip. The loops run round and
    round until they settle; the swell and the pop start from a held idle. Returns each frame's offsets."""
    if kind in _SIM: return _SIM[kind]
    ms = FRAME_MS[kind]; n = len(ms)
    tl = []
    if kind in ('idle', 'walk'):
        for loop in range(4):
            for i in range(n): tl.append((kind, float(i), float(i + 1), ms[i] / 1000, i if loop == 3 else None))
    else:
        tl.append(('idle', 0.0, 0.0, 0.6, None))
        if kind == 'swell':
            for i in range(n): tl.append(('swell', float(i), float(min(i + 1, n - 1)), ms[i] / 1000, i))
        else:
            for i in range(n): tl.append(('pop', 0.0, 0.0, ms[i] / 1000, i))
    springs = {'belly': (150.0, 0.16, 1.0), 'jowl': (420.0, 0.2, 1.0), 'tail': (260.0, 0.18, 1.0)}
    J = pose(tl[0][1], tl[0][0])
    anc = lambda J_: {'belly': np.array(J_['belly0']), 'jowl': np.array(J_['jowl0']),
                      'tail': np.array(add(J_['tail0'], scl(J_['axes'][2], -4.0)))}
    A = anc(J); P = {k: A[k].copy() for k in A}; Vv = {k: np.zeros(3) for k in A}
    rec = {}; dt = 1 / 300.0
    for knd, p0, p1, dur, frame in tl:
        if frame is not None:
            J = pose(p0, knd); A = anc(J)
            rec[frame] = {k: list(P[k] - A[k]) for k in A}
        steps = max(1, int(round(dur / dt)))
        for s_ in range(steps):
            ph = p0 + (p1 - p0) * (s_ + 1) / steps
            if knd in ('idle', 'walk') and p1 >= n: ph = ph % n
            J = pose(ph, knd); A = anc(J)
            for k, (K, z, g) in springs.items():
                C = 2 * math.sqrt(K) * z
                acc = K * (A[k] - P[k]) - C * Vv[k]
                Vv[k] += acc * dt; P[k] += Vv[k] * dt
    _SIM[kind] = rec
    return rec


# ---------------------------------------------------------------- the pustules
# (anchor, direction in the anchor's own frame, size, pulse group): in clusters, as they grow
SPORE_SITES = [
    ('belly', (0.36, 0.26, 0.89), 2.2, 0), ('belly', (0.60, 0.02, 0.80), 1.2, 1), ('belly', (0.20, 0.52, 0.83), 1.0, 2),
    ('belly', (-0.44, -0.16, 0.88), 1.7, 1), ('belly', (-0.20, -0.46, 0.86), 1.1, 2), ('belly', (0.14, -0.64, 0.76), 1.3, 0),
    ('belly', (-0.62, 0.30, 0.72), 1.25, 2), ('belly', (0.44, -0.40, 0.80), 1.05, 1),
    ('belly', (0.96, -0.22, 0.20), 1.5, 2), ('belly', (-0.94, 0.02, 0.34), 1.35, 0), ('belly', (0.84, 0.12, -0.52), 1.25, 1),
    ('belly', (-0.82, -0.32, -0.48), 1.45, 2),
    ('back', (0.34, 0.34, -0.88), 2.0, 1), ('back', (0.62, 0.08, -0.78), 1.1, 2), ('back', (-0.38, 0.0, -0.92), 1.6, 0),
    ('back', (-0.14, -0.46, -0.88), 1.1, 1), ('back', (0.08, 0.72, -0.69), 1.0, 2),
    ('chest', (0.56, 0.8, -0.2), 1.2, 0), ('chest', (-0.5, 0.85, -0.3), 1.0, 1),
    ('thighL', (0.9, 0.2, 0.4), 1.0, 2), ('thighR', (-0.9, 0.1, 0.4), 0.9, 0),
    ('head', (0.5, 0.8, -0.3), 0.8, 1),
]
# veins that creep out across the stretched hide as he swells: (anchor, a path of directions, the swell they start at)
VEINS = [('belly', [(0.42, 0.32, 0.85), (0.2, 0.18, 0.96), (0.02, 0.02, 1.0), (-0.2, -0.06, 0.97), (-0.38, -0.12, 0.92)], 0.25),
         ('belly', [(0.42, 0.32, 0.85), (0.5, 0.0, 0.86), (0.42, -0.3, 0.86), (0.10, -0.52, 0.85)], 0.35),
         ('belly', [(-0.38, -0.12, 0.92), (-0.26, -0.40, 0.88), (-0.05, -0.62, 0.78)], 0.45),
         ('belly', [(0.62, 0.12, 0.78), (0.82, -0.02, 0.56), (0.92, -0.18, 0.30)], 0.4),
         ('belly', [(-0.12, 0.42, 0.90), (-0.40, 0.36, 0.84), (-0.66, 0.30, 0.68), (-0.90, 0.22, 0.32)], 0.3),
         ('belly', [(0.30, 0.55, 0.78), (0.1, 0.62, 0.78), (-0.12, 0.42, 0.90)], 0.55),
         ('belly', [(-0.52, -0.34, 0.80), (-0.8, -0.3, 0.5), (-0.85, -0.25, -0.40)], 0.6),
         ('back', [(0.32, 0.38, -0.86), (0.0, 0.2, -0.98), (-0.42, 0.05, -0.90)], 0.3),
         ('back', [(-0.42, 0.05, -0.90), (-0.3, -0.25, -0.92), (-0.16, -0.42, -0.88)], 0.45),
         ('back', [(0.32, 0.38, -0.86), (0.5, 0.0, -0.86), (0.55, -0.30, -0.78)], 0.5),
         ('back', [(0.05, 0.62, -0.78), (0.2, 0.5, -0.84), (0.32, 0.38, -0.86)], 0.6)]
# more veins, dark under the stretched hide only (they never glow): the marbling of a corpse
DARK_VEINS = [('belly', [(0.75, 0.45, 0.48), (0.55, 0.55, 0.62), (0.40, 0.48, 0.78), (0.42, 0.32, 0.85)]),
              ('belly', [(-0.2, -0.75, 0.62), (-0.32, -0.55, 0.77), (-0.44, -0.16, 0.88)]),
              ('belly', [(0.62, -0.62, 0.48), (0.44, -0.40, 0.80), (0.5, -0.1, 0.86)]),
              ('belly', [(-0.85, 0.42, 0.3), (-0.72, 0.2, 0.66), (-0.62, 0.30, 0.72)]),
              ('belly', [(-0.98, -0.12, -0.1), (-0.9, -0.4, 0.2), (-0.62, -0.5, 0.6)]),
              ('belly', [(0.97, 0.15, -0.15), (0.92, -0.25, 0.3), (0.62, -0.42, 0.66)]),
              ('back', [(-0.7, 0.3, -0.65), (-0.38, 0.0, -0.92), (-0.5, -0.4, -0.76)]),
              ('back', [(0.75, 0.3, -0.58), (0.62, 0.08, -0.78), (0.7, -0.35, -0.62)]),
              ('apron', [(-0.5, 0.2, 0.84), (-0.1, -0.2, 0.97), (0.35, 0.0, 0.94), (0.7, 0.3, 0.65)])]
# open sores weeping in the hide (anchor, direction, size 1 or 2)
SORES = [('belly', (-0.1, 0.38, 0.92), 2), ('belly', (0.7, -0.25, 0.66), 1), ('belly', (-0.68, -0.45, 0.58), 2),
         ('belly', (0.25, -0.2, 0.95), 1), ('apron', (-0.35, -0.1, 0.93), 1), ('back', (0.1, 0.2, -0.97), 2),
         ('back', (-0.62, -0.3, -0.72), 1), ('chest', (-0.7, 0.6, 0.3), 1), ('belly', (-0.97, 0.2, -0.1), 1),
         ('belly', (0.95, 0.3, -0.05), 2)]
# the tears the skin splits along when it bursts (only on the split frame, with all the veins blazing)
TEARS = [('belly', [(-0.7, 0.45, 0.55), (-0.45, 0.25, 0.85), (-0.15, 0.3, 0.94), (0.2, 0.18, 0.96)], 9),
         ('belly', [(0.02, 0.02, 1.0), (0.05, -0.3, 0.95), (-0.1, -0.6, 0.8), (-0.05, -0.85, 0.5)], 9),
         ('belly', [(0.62, 0.12, 0.78), (0.75, 0.4, 0.5), (0.6, 0.7, 0.35)], 9),
         ('belly', [(-0.9, 0.22, 0.32), (-0.95, -0.1, 0.1), (-0.85, -0.25, -0.40)], 9),
         ('back', [(-0.42, 0.05, -0.90), (-0.55, 0.45, -0.7), (-0.2, 0.7, -0.68)], 9),
         ('back', [(0.55, -0.30, -0.78), (0.3, -0.6, -0.75), (-0.16, -0.42, -0.88)], 9)]


def glow_level(kind, phase, grp):
    """how hard a pustule of a group glows in this frame: 0 dim .. 3 white-hot"""
    if kind == 'idle':
        w = (1 - math.cos(2 * math.pi * (phase / 6 - grp / 3))) / 2
        return int(round(w * 2))
    if kind == 'walk':
        w = (1 - math.cos(2 * math.pi * (phase / 8 - grp / 3))) / 2
        return int(round(w * 2))
    if kind == 'swell':
        s = cyc(SWELL_S, phase, loop=False)
        fast = (int(phase) + grp) % 2                                                       # flickering, faster and faster
        return min(3, int(1 + s * 1.6 + 0.6 * fast))
    return 3


# ---------------------------------------------------------------- the sculpt
def sculpt(theta, phase, kind):
    side = abs(math.cos(theta)) < 0.3                                               # seen from the side he turns a little toward us
    if side: theta -= math.radians(18) * math.copysign(1, math.sin(theta))           # (both legs show), his face further (below)
    V = View(theta, SCALE); J = pose(phase, kind); S = Sculpt(V)
    S.neps = 1.3; S.aos = 0.6
    D = J['D']; s = D['s']
    sec = secondary(kind)[int(round(phase))] if kind != 'pop' else {'belly': [0, 0, 0], 'jowl': [0, 0, 0], 'tail': [0, 0, 0]}
    sx, up, fw = J['axes']; ax = J['axes']
    lvl_h = min(3, int(round(s * 3 + (0.3 if D['rupture'] else 0))))
    HD = HIDES[lvl_h]; BL = BELLIES[lvl_h]
    shake = D['shake']
    jig = [sec['belly'][0] * 1.4, sec['belly'][1] * 1.7, sec['belly'][2] * 1.2]
    jig = add(jig, [0.45 * shake + 0.3 * D['rattle'], -0.25 * abs(D['rattle']), 0])
    sq = max(-0.12, min(0.12, 0.07 * jig[1] + 0.03 * shake))
    bc = add(J['belly0'], jig)
    bR = [J['bellyR'][0] * (1 - sq * 0.5), J['bellyR'][1] * (1 + sq), J['bellyR'][2] * (1 - sq * 0.5)]
    E = {}
    E['belly'] = (bc, bR, ax)
    E['chest'] = (add(J['chest0'], scl(jig, 0.3)), J['chestR'], ax)
    E['back'] = (add(J['back0'], scl(jig, 0.5)), J['backR'], ax)
    E['pel'] = (J['pel0'], J['pelR'], ax)
    ids = {k: S.ell(E[k][0], E[k][1], BL if k == 'belly' else HD, axes=ax) for k in ('belly', 'chest', 'back', 'pel')}
    # the belly sags: an apron of fat hangs over the groin in a fold of its own, a crease of shadow above it (it fills out and the
    # crease closes as he swells)
    E['apron'] = (add(bc, add(scl(up, -bR[1] * (0.52 - 0.15 * s)), scl(fw, bR[2] * (0.5 - 0.12 * s)))), [bR[0] * 0.8, bR[1] * 0.46, bR[2] * 0.56], ax)
    ids['apron'] = S.ell(E['apron'][0], E['apron'][1], BL, axes=ax)
    if s > 0.45: S.join(ids['apron'], ids['belly'], 2.0 * (s - 0.45))
    kf = 3.0 + 2.0 * s                                                               # the folds melt away as he swells
    S.join(ids['belly'], ids['chest'], kf); S.join(ids['belly'], ids['back'], 3.4 + s); S.join(ids['belly'], ids['pel'], 3.0)
    S.join(ids['chest'], ids['back'], 3.4); S.join(ids['pel'], ids['back'], 3.0)
    # ---- bone showing through: the knobs of the spine down the hunched back; and a tumour swelling one shoulder
    for anc, dn, r_ in (('chest', (0.0, 0.92, -0.38), 1.0), ('chest', (0.0, 0.55, -0.83), 1.05), ('chest', (0.0, 0.12, -0.99), 1.0),
                        ('back', (0.0, 0.45, -0.89), 0.95), ('back', (0.0, 0.0, -1.0), 0.85), ('back', (0.0, -0.42, -0.9), 0.7)):
        p, n = ell_surf(E[anc], dn)
        S.join(S.ell(add(p, scl(n, 0.1)), (r_ * 1.1, r_, r_), BONE, axes=ax), ids[anc], 0.5)
    tp_, tn_ = ell_surf(E['chest'], (0.72, 0.6, -0.35))
    ids['tumour'] = S.ell(add(tp_, scl(tn_, 0.6)), (2.7 * (1 + 0.3 * s), 2.4 * (1 + 0.3 * s), 2.6 * (1 + 0.3 * s)), HD, axes=ax)
    S.join(ids['tumour'], ids['chest'], 1.4)
    E['tumour'] = (add(tp_, scl(tn_, 0.6)), (2.7 * (1 + 0.3 * s), 2.4 * (1 + 0.3 * s), 2.6 * (1 + 0.3 * s)), ax)
    # ---- the head: small, resting on the belly in front of the hump; a heavy brow over slanted eyes, a wide slack jaw on a
    # double chin, two stubby horns. Melted into the hump behind it only, so a crease of shadow parts the chin from the belly.
    hd = add(J['head'], add(scl(sec['jowl'], 1.1), [0.35 * shake, 0, 0]))
    hs, hu, hf = J['haxes']
    cheat = -math.radians(17) * math.copysign(1, math.sin(theta)) if side else 0.0
    if cheat: hs, hu, hf = roty(hs, cheat), roty(hu, cheat), roty(hf, cheat)
    hp = lambda f, u_, s_=0.0: add(hd, add(add(scl(hf, f), scl(hu, u_)), scl(hs, s_)))
    hax = (hs, hu, hf)
    h_sk = S.ell(hp(-0.4, 0.4), (2.7, 2.5, 2.6), HD, axes=hax)                       # a small, shrunken skull
    h_br = S.ell(hp(1.2, 1.0), (2.8, 1.0, 1.4), HD, axes=hax)
    h_jw = S.ell(hp(1.1, -1.1), (3.3, 1.7, 2.2), HD, axes=hax)                       # a wide lipless jaw
    h_ch = S.ell(hp(0.3, -2.1), (3.2, 1.4, 2.2), HD, axes=hax)                       # wattles of fat under it
    S.melt([h_sk, h_br, h_jw], 1.0); S.join(h_ch, h_jw, 0.8); S.join(h_sk, ids['chest'], 1.6); S.join(h_ch, ids['chest'], 1.2)
    nape = S.ell(add(J['nape0'], scl(sec['jowl'], 0.5)), J['napeR'], HD, axes=ax)                 # the roll of fat behind the head
    S.join(nape, ids['chest'], 2.2); S.join(nape, h_sk, 1.0)
    E['head'] = (hp(-0.4, 0.4), (2.7, 2.5, 2.6), hax)
    head_ids = {h_sk, h_br, h_jw, h_ch}
    for o in (-1, 1):                                                                # stubby horns, the right one snapped off short
        L_ = 4 if o > 0 else 2
        pts, rads = catmull([hp(*q) for q in ((0.7, 1.4, o * 1.5), (0.4, 2.6, o * 2.2), (-0.4, 3.6, o * 2.7), (-1.5, 4.1, o * 2.8))][:L_],
                            [0.85, 0.7, 0.5, 0.25][:L_ - 1] + [0.25 if o > 0 else 0.62], 2)
        hids = []; acc = 0.0
        tot = sum(math.sqrt(dot(sub(pts[i + 1], pts[i]), sub(pts[i + 1], pts[i]))) for i in range(len(pts) - 1))
        for i in range(len(pts) - 1):
            L = math.sqrt(dot(sub(pts[i + 1], pts[i]), sub(pts[i + 1], pts[i])))
            hids.append(S.cap(pts[i], pts[i + 1], rads[i], rads[i + 1], HORN, u0=acc / tot, u1=(acc + L) / tot)); acc += L
        S.chain(hids, 0.6); S.join(hids[0], h_sk, 0.8); S.join(hids[0], h_br, 0.8)
    # ---- arms: small, hanging from the hump down the flanks, the hands resting on the belly (pushed out stiff as it swells)
    for side in 'LR':
        o = 1 if side == 'L' else -1
        sh = add(J['sh' + side], scl(jig, 0.3))
        a = D['arm'][side]
        tgt, nn = ell_surf((bc, bR, ax), (o * 0.97, -0.05 + 0.08 * a, 0.18 + 0.3 * a))
        hand = add(tgt, scl(nn, 2.4))
        if s > 0:                                                            # pushed out stiff by the swelling
            out_ = add(sh, add(add(scl(sx, o * 5.6), scl(up, -3.2)), scl(fw, 2.6)))
            hand = lerp(hand, out_, min(1.0, s * 1.3))
        el, hdp = ik(sh, hand, 5.0, 4.6, add(scl(sx, o * 1.4), add(scl(up, -0.2), scl(fw, -0.6))))
        a_sh = S.ell(sh, (2.5, 2.3, 2.5), HD, axes=ax)                                   # thick, flabby arms hanging down his flanks
        a_up = S.cap(sh, el, 1.8, 1.4, HD)
        a_fo = S.cap(el, hdp, 1.4, 1.15, HD)
        S.join(a_sh, ids['chest'], 2.0); S.join(a_sh, ids['back'], 1.4); S.join(a_sh, a_up, 1.4); S.join(a_up, a_fo, 1.2)
        cl = nrm(sub(hdp, el))
        acr = nrm(cross(cl, nn)) if abs(dot(cl, nn)) < 0.95 else sx
        a_hd = S.ell(add(hdp, scl(cl, 0.6)), (1.2, 0.8, 1.2), HD, axes=(acr, nrm(cross(cl, acr)), cl))
        S.join(a_hd, a_fo, 0.8)
        for fo in (-1.0, 0.0, 1.0):                                                   # long knuckly fingers, black nails
            b0 = add(add(hdp, scl(cl, 1.2)), scl(acr, fo * 0.7))
            k3 = add(b0, add(scl(cl, 1.4), scl(acr, fo * 0.3)))
            t3 = add(k3, add(scl(cl, 0.8), scl(nn, -0.9)))
            f1 = S.cap(b0, k3, 0.5, 0.42, HD); S.join(f1, a_hd, 0.4)
            S.join(S.cap(k3, t3, 0.42, 0.2, BONE), f1, 0.25)
    # ---- legs: short thick thighs splayed out from under the belly, stumpy shins, broad flat feet with three bone toes
    for side in 'LR':
        o = 1 if side == 'L' else -1
        h_, k_, a_, f_, t_ = (J[n + side] for n in ('hip', 'knee', 'ankle', 'foot', 'toe'))
        l_th = S.cap(h_, k_, 2.9, 2.3, HD)
        l_sh = S.cap(k_, a_, 2.2, 1.8, HD)
        l_ft = S.ell(f_, (2.3, 1.2, 2.6), HD, axes=(roty([1, 0, 0], D['yaw'] * 0.3), [0, 1, 0], roty([0, 0, 1], D['yaw'] * 0.3)))
        S.join(l_th, ids['pel'], 2.4); S.join(l_th, ids['belly'], 1.6); S.join(l_th, l_sh, 1.5); S.join(l_sh, l_ft, 1.2)
        E['thigh' + side] = (lerp(h_, k_, 0.45), (2.7, 2.7, 2.7), ax); ids['thigh' + side] = l_th
        ac_ = roty([1, 0, 0], D['yaw'] * 0.3)
        for dx in (-1, 0, 1):
            a0 = add(add(f_, scl(ac_, dx * 0.95)), [0, -0.1, 1.2]); a1 = add(add(t_, scl(ac_, dx * 1.25)), [0, 0.05, 0])
            S.join(S.cap(a0, a1, 0.62, 0.18, BONE), l_ft, 0.5)
    # ---- the tail: short, thick, a little spade, swinging after the body
    t0 = J['tail0']
    tw = sec['tail']
    tp = [t0]
    for k, d_ in enumerate(([0, -0.35, -1.0], [0, 0.0, -1.0], [0, 0.45, -0.85])):
        dd = add(roty(d_, D['yaw'] * 0.5), scl(tw, 0.25 * (k + 1)))
        tp.append(add(tp[-1], scl(nrm(dd), 1.7)))
    rs_ = [1.2, 0.85, 0.62, 0.45]
    tids = [S.cap(tp[i], tp[i + 1], rs_[i], rs_[i + 1], HD) for i in range(3)]
    S.chain(tids, 0.7); S.join(tids[0], ids['pel'], 1.4); S.join(tids[0], ids['back'], 1.2)
    d_ = nrm(sub(tp[-1], tp[-2])); e_ = tp[-1]
    S.join(S.cap(e_, add(add(e_, scl(d_, 1.8)), [0, -0.5, 0]), 0.45, 0.3, HD), tids[-1], 0.4)      # a bald rat's tail, dragging
    # ---- the pustules: domes of hide melted into the body, swelling faster than it; their glowing caps are decals (below)
    sp_info = []
    for k, (anc, dn, sz, grp) in enumerate(SPORE_SITES):
        if anc not in E: continue
        p, n = ell_surf(E[anc], dn)
        lv = glow_level(kind, phase, grp)
        rs = sz * 1.12 * (1 + 0.62 * s) * (1.0 + 0.05 * (lv - 1))
        t1 = nrm(cross(n, [0, 1, 0]) if abs(n[1]) < 0.95 else [1, 0, 0]); t2 = nrm(cross(n, t1))
        c = add(p, scl(n, rs * 0.45))
        pid = S.ell(c, (rs, rs, rs * 0.9), BL if anc == 'belly' else HD, axes=(t1, t2, n))
        par = ids.get(anc, h_sk if anc == 'head' else None)
        if par is not None: S.join(pid, par, rs * 0.55)
        sp_info.append((pid, c, n, rs, lv))
    S.sp_info = sp_info
    S.HD = HD; S.BL = BL
    torso = set(ids.values())

    # ---- decals: the veins, the pustules' hot cores and the hide they light, the eyes and the mouth
    def path_px(F, anc, path):
        scr = []
        for dn in path:
            p, n = ell_surf(E[anc], dn)
            sp = onsurf(F, p, n, reach=5)
            scr.append(visible(F, sp, FX, FY, tol=3.0) if sp else None)
        return scr

    def mottle_dcl(F, key):
        """the rot: blotches of olive necrosis and purple livor in the belly's hide, fixed to it (they stretch as it swells)"""
        bi = F.mats.index(BL) if BL in F.mats else -1
        if bi < 0: return
        tone_of = {hx(c): i for i, c in enumerate(BL.t)}
        ys, xs = np.nonzero((F.mat == bi) & np.isin(key, list(tone_of)))
        if not len(ys): return
        Y = ys - FY; Z = (F.depth[ys, xs] + 0.05 * Y) / 1.025
        k = V.k; x, y, z = (xs - FX) / k, (0.5 * Z - Y) / k, Z / k
        P = np.stack([x * V.c - z * V.s, y, x * V.s + z * V.c], 1) - np.array(bc)
        u = np.stack([P @ np.array(ax[i]) / bR[i] for i in range(3)], 1)
        n = (np.sin(3.3 * u[:, 0] + 1.3) * np.sin(2.9 * u[:, 1] + 0.4) * np.sin(3.1 * u[:, 2] + 2.1)
             + 0.6 * np.sin(5.7 * u[:, 0] - 4.1 * u[:, 2] + 0.8) * np.sin(4.9 * u[:, 1] + 1.9))
        fade = 1.0 - 0.6 * s
        for m_, ramp in ((n > 0.42 / max(fade, 0.3), ROT), (n < -0.5 / max(fade, 0.3), LIVOR)):
            for yy, xx in zip(ys[m_], xs[m_]):
                key[yy, xx] = hx(ramp[tone_of[key[yy, xx]]])

    def sores_dcl(F, key):
        """open sores: a wet red pit, a deeper red in it, pus on its lit rim"""
        if D['rupture']: return
        for anc, dn, sz in SORES:
            if anc not in E: continue
            p, n = ell_surf(E[anc], dn)
            sp = onsurf(F, p, n, reach=5)
            q = visible(F, sp, FX, FY, tol=2.5) if sp else None
            if q is None or F.mat[q[1], q[0]] < 0 or F.mats[F.mat[q[1], q[0]]] not in (HD, BL): continue
            if dot(V.n(n), EYEV) < 0.25: continue
            x, y = q
            pix = [(0, 0, SORE2), (1, 0, SORE), (0, 1, SORE), (-1, -1, PUS), (0, -1, PUS)] if sz == 1 else \
                  [(0, 0, SORE2), (1, 0, SORE2), (0, 1, SORE), (1, 1, SORE), (-1, 0, SORE), (2, 0, SORE), (-1, -1, PUS), (0, -1, PUS), (1, -1, PUS)]
            for dx, dy, c in pix:
                X, Y_ = x + dx, y + dy
                if 0 <= Y_ < H and 0 <= X < W and F.mat[Y_, X] >= 0 and F.mats[F.mat[Y_, X]] in (HD, BL): key[Y_, X] = hx(c)

    def veins_dcl(F, key):
        skin_i = [F.mats.index(m) for m in (HD, BL) if m in F.mats]
        if not D['rupture']:                                                         # under the hide, dark: the marbling of a corpse
            okd = torso | {q[0] for q in sp_info}
            for anc, path, *_ in VEINS + DARK_VEINS:
                if anc not in E: continue
                scr = path_px(F, anc, path)
                for a, b_ in zip(scr, scr[1:]):
                    if a is None or b_ is None: continue
                    n_ = max(abs(b_[0] - a[0]), abs(b_[1] - a[1]), 1)
                    for j in range(n_ + 1):
                        x = int(round(a[0] + (b_[0] - a[0]) * j / n_)); y = int(round(a[1] + (b_[1] - a[1]) * j / n_))
                        if 0 <= y < H and 0 <= x < W and key[y, x] >= 0 and F.mat[y, x] in skin_i and F.pid[y, x] in okd:
                            key[y, x] = hx(VEIN_DARK)
        if s < 0.2 and not D['rupture']: return
        lv_ = min(3, int(s * 3.2 + (1 if D['rupture'] else 0)))
        okp = torso | {q[0] for q in sp_info}                                           # over the hide and the pustules' domes
        col = VEIN[lv_]; col2 = SPORE_T[max(0, lv_ - 1)][0]; thick = s >= 0.6 or D['rupture']
        if D['rupture']: col, col2 = FLASH[3], FLASH[1]                                  # splitting: white-hot, edged in acid
        for anc, path, s0 in VEINS + (TEARS if D['rupture'] else []):
            f = 1.0 if D['rupture'] else max(0.0, min(1.0, (s - s0) / 0.35))
            if f <= 0: continue
            scr = []
            for dn in path:
                p, n = ell_surf(E[anc], dn)
                sp = onsurf(F, p, n, reach=5)
                scr.append(visible(F, sp, FX, FY, tol=3.0) if sp else None)
            segs = [(scr[i], scr[i + 1]) for i in range(len(scr) - 1)]
            tot = len(segs) * f
            for i, (a, b_) in enumerate(segs):
                if a is None or b_ is None or i >= tot: continue
                fr = min(1.0, tot - i)
                n_ = max(abs(b_[0] - a[0]), abs(b_[1] - a[1]), 1)
                for j in range(int(n_ * fr) + 1):
                    x = int(round(a[0] + (b_[0] - a[0]) * j / n_)); y = int(round(a[1] + (b_[1] - a[1]) * j / n_))
                    if 0 <= y < H and 0 <= x < W and key[y, x] >= 0 and F.mat[y, x] in skin_i and F.pid[y, x] in okp:
                        key[y, x] = hx(col)
                        if thick and y + 1 < H and F.mat[y + 1, x] in skin_i and F.pid[y + 1, x] in okp and key[y + 1, x] != hx(col):
                            key[y + 1, x] = hx(col2)

    def spores_dcl(F, key):
        """each pustule's glowing cap, a disc on its dome foreshortened by how it faces us: a dark green rim, the glow, a brighter
        middle and (flaring) a hot core. Drawn only where the dome is the surface seen. The hide round a flaring cap catches its light."""
        lit = np.zeros((H, W), int) - 1
        for pid, c, n, rs, lv in sp_info:
            T_ = SPORE_T[lv]
            apex = add(c, scl(n, rs * 0.85))
            a3 = V.w(apex); axs, ays = a3[0] + FX, -a3[1] + 0.5 * a3[2] + FY; dap = a3[2] + 0.05 * a3[1]
            nv = V.n(n); f = dot(nv, EYEV)
            if f < 0.34: continue
            u = (nv[0], -nv[1] + 0.5 * nv[2]); L = math.hypot(*u)
            u = (u[0] / L, u[1] / L) if L > 1e-6 else (1.0, 0.0)
            r = max(1.6, rs * SCALE * 0.95); ru = r * max(0.4, f)
            for yy in range(int(ays - r - 2), int(ays + r + 3)):
                for xx in range(int(axs - r - 2), int(axs + r + 3)):
                    if not (0 <= yy < H and 0 <= xx < W) or key[yy, xx] < 0: continue
                    if abs(F.depth[yy, xx] - dap) > rs * SCALE * 1.4: continue
                    dx, dy = xx + 0.5 - axs - 0.5, yy + 0.5 - ays - 0.5
                    du = dx * u[0] + dy * u[1]; dv = -dx * u[1] + dy * u[0]
                    q = (du / ru) ** 2 + (dv / r) ** 2
                    if q < 0.16 and lv >= 2: c_ = T_[3]
                    elif q < 0.42: c_ = T_[2]
                    elif q < 0.8: c_ = T_[1]
                    elif q < 1.25: c_ = T_[0]
                    else: continue
                    key[yy, xx] = hx(c_); lit[yy, xx] = max(lit[yy, xx], lv)
        halo = hx(HALO[min(2, lvl_h)])
        hl = []
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                if lit[y, x] >= 0 or key[y, x] < 0: continue
                if F.mat[y, x] < 0 or F.mats[F.mat[y, x]] not in (HD, BL): continue
                if any(lit[y + dy, x + dx] >= 2 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))): hl.append((y, x))
        for y, x in hl: key[y, x] = halo

    def face_dcl(F, key):
        """mismatched eyes (his left a bulging glowing ball, his right a sunken pinprick) and a lipless mouth: the teeth bared in
        raw gums from corner to corner, clenched, and the bile glowing between them when it gapes"""
        if dot(V.n(hf), [0, 0.45, 0.9]) < -0.35: return
        eyes = []
        for o in (-1, 1):
            sp = onsurf(F, hp(1.8, 0.35, o * 1.15), add(add(scl(hf, 0.85), scl(hs, o * 0.35)), scl(hu, -0.1)), reach=5)
            if sp is None: continue
            q = visible(F, sp, FX, FY, tol=3.0, mats=(HD,))
            if q is None or F.pid[q[1], q[0]] not in head_ids: continue
            eyes.append((o, q))
        sp = onsurf(F, hp(2.4, -1.25), add(hf, scl(hu, -0.15)), reach=5)
        q = visible(F, sp, FX, FY, tol=3.0, mats=(HD,)) if sp else None
        if q is not None and F.pid[q[1], q[0]] in head_ids:
            x, y = q
            ws = max(1, int(round(abs(V.n(hs)[0]) * 2.6)))
            op = D['open']
            gap = 2 if (op > 0.5 and (s > 0.6 or D['rupture'])) else 1 if op > 0.5 else 0
            for dx in range(-ws, ws + 1):
                put_(key, x + dx, y - 1, GUM); put_(key, x + dx, y + 2 + gap, GUM)        # raw gums above and below, no lips
                tooth = (dx + ws) % 2 == 0
                put_(key, x + dx, y, TOOTH if tooth else MAW)
                for g_ in range(gap): put_(key, x + dx, y + 1 + g_, BILE2 if (g_ == 0 and abs(dx) < ws) else BILE if abs(dx) < ws else MAW)
                put_(key, x + dx, y + 1 + gap, TOOTH if tooth else MAW)
            put_(key, x - ws - 1, y, GUM); put_(key, x + ws + 1, y + gap + 1, GUM)       # the corners pulled back askew
        for o, (x, y) in eyes:
            inner = -1 if V.n(hs)[0] * o > 0 else 1
            for dx, dy in ((0, -1), (-inner, -1), (inner, 0), (-inner, 0)): put_(key, x + dx, y + dy, HD.line)   # a dark pit
            if o > 0 or s > 0.5 or D['rupture']:                                         # the big one bulges out of it
                put_(key, x, y, EYEW); put_(key, x - inner, y, EYE); put_(key, x, y + 1, EYE)
            else:
                put_(key, x, y, EYE)

    S.decals += [mottle_dcl, veins_dcl, sores_dcl, spores_dcl, face_dcl]
    return S, J, V


def put_(key, x, y, c):
    if 0 <= y < key.shape[0] and 0 <= x < key.shape[1] and key[y, x] >= 0: key[y, x] = hx(c)



def seal(im):
    """an outline pixel shut inside the figure (a notch where two parts meet, all eight round it filled) is not part of the
    silhouette: it takes the darkest colour round it instead, so no speck of black line is left inside"""
    a = np.array(im); al = a[:, :, 3] > 0
    ink = al & (a[:, :, 0] == INK[0]) & (a[:, :, 1] == INK[1]) & (a[:, :, 2] == INK[2])
    for _ in range(2):
        p = np.pad(al, 1)
        shut = ink & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:] & p[:-2, :-2] & p[2:, 2:] & p[:-2, 2:] & p[2:, :-2]
        ys, xs = np.nonzero(shut)
        if not len(ys): break
        for y, x in zip(ys, xs):
            nb = [a[y + dy, x + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx) and not ink[y + dy, x + dx]]
            if nb: a[y, x] = min(nb, key=lambda c: int(c[0]) * 3 + int(c[1]) * 4 + int(c[2]))
        ink = al & (a[:, :, 0] == INK[0]) & (a[:, :, 1] == INK[1]) & (a[:, :, 2] == INK[2])
    return Image.fromarray(a, 'RGBA')


def paint_body(theta, phase, kind):
    S, J, V = sculpt(theta, phase, kind)
    F = render(S, W, H, FX, FY)
    im = seal(finish(F, edge=1.8, minbit=4, slits=2))
    D = J['D']
    if D['shake']:                                                                         # trembling: the whole figure a pixel aside
        im = im.transform(im.size, Image.AFFINE, (1, 0, -D['shake'], 0, 1, 0), Image.NEAREST)
    return im


# ================================================================ the burst (the same in every direction: a burst has no facing)
GORE = [(36, 16, 22), (62, 28, 34), (90, 46, 48)]                  # the dark of the splatter: edge, body, wet light
SLIME = [(110, 46, 16), (196, 96, 28), (244, 158, 56)]            # the spore slime in it
CLOUD = [(104, 64, 40), (156, 98, 56), (206, 144, 88)]            # the spore cloud: shadow, body, light (a smoky rust-orange)
CLOUD_EDGE = (56, 34, 24)
CLOUD_HOT = [(180, 88, 30), (236, 140, 50), (255, 206, 130)]       # the cloud while it is still lit by the burst
FLASH = [(130, 54, 18), (232, 120, 34), (255, 196, 110), (255, 246, 226)]   # dark rim, ember, pale, white core
G_ = 230.0                                                         # gravity of the pieces (rig units per second squared)
BURST_C = [0.0, 14.0 + 1.8, 3.4]                                         # the belly's centre at the burst (rig units, world)
CLOUD_A = 176                                                      # the cloud is a gas: drawn a little see-through, in flat tones


class Layer:
    """a flat pixel layer in frame coordinates, with the feet at (fx, fy); keeps each pixel's tone index and owner so overlapping
    puffs can be told apart by tone"""
    def __init__(self, w=W, h=H, fx=FX, fy=FY):
        self.w, self.h, self.fx, self.fy = w, h, fx, fy
        self.key = np.full((h, w), -1, np.int64); self.own = np.full((h, w), -1, int); self.tone = np.full((h, w), -1, int)

    def set(self, x, y, c, own=-1, tone=-1):
        x, y = int(math.floor(x + 0.5)) + self.fx, int(math.floor(y + 0.5)) + self.fy
        if 0 <= x < self.w and 0 <= y < self.h:
            self.key[y, x] = hx(c); self.own[y, x] = own; self.tone[y, x] = tone

    def blob(self, cx, cy, r, T, squash=0.8, own=-1, lit=True):
        """a lump in three tones lit from the upper left (or, lit=False, glowing from its middle)"""
        R = int(math.ceil(r)) + 1
        for yy in range(-R, R + 1):
            for xx in range(-R, R + 1):
                u, w_ = (xx + 0.5 - (cx - math.floor(cx))) / (r + 0.25), (yy + 0.5 - (cy - math.floor(cy))) / (r * squash + 0.25)
                d2 = u * u + w_ * w_
                if d2 > 1: continue
                if lit:
                    lam = -0.62 * u - 0.78 * w_ + 0.25 * (1 - d2)
                    t = 2 if lam > 0.3 else 1 if lam > -0.4 else 0
                else:
                    t = 2 if d2 < 0.25 else 1 if d2 < 0.65 else 0
                self.set(math.floor(cx) + xx, math.floor(cy) + yy, T[t], own, t)

    def ground_ellipse(self, cx, cy, rx, ry, c, wob=None, own=-1):
        R = int(math.ceil(rx)) + 2
        for yy in range(-int(ry) - 2, int(ry) + 3):
            for xx in range(-R, R + 1):
                a = math.atan2(yy / max(ry, 0.5), xx / max(rx, 0.5))
                k = 1.0 + (wob(a) if wob else 0.0)
                if (xx / (rx * k)) ** 2 + (yy / (ry * k)) ** 2 <= 1: self.set(cx + xx, cy + yy, c, own)

    def darken_behind(self, T, edge):
        """where a puff in front overlaps one behind, the one behind drops a tone along the meeting (never a black line)"""
        ch = []
        for y in range(1, self.h - 1):
            for x in range(1, self.w - 1):
                o = self.own[y, x]
                if o < 0: continue
                if any(self.own[y + dy, x + dx] > o for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    t = self.tone[y, x]
                    ch.append((y, x, T[t - 1] if t > 0 else edge))
        for y, x, c in ch: self.key[y, x] = hx(c)

    def outline(self, c):
        f = self.key >= 0
        o = np.zeros_like(f)
        o[:, :-1] |= f[:, 1:]; o[:, 1:] |= f[:, :-1]; o[:-1, :] |= f[1:, :]; o[1:, :] |= f[:-1, :]
        o &= ~f
        self.key[o] = hx(c)

    def image(self):
        im = np.zeros((self.h, self.w, 4), np.uint8); k = np.where(self.key >= 0, self.key, 0)
        im[:, :, 0] = (k >> 16) & 255; im[:, :, 1] = (k >> 8) & 255; im[:, :, 2] = k & 255; im[:, :, 3] = np.where(self.key >= 0, 255, 0)
        return Image.fromarray(im, 'RGBA')


def scr(p):
    """a world point (rig units; x right, y up, z toward the viewer) to frame offsets from the feet, in pixels"""
    return p[0] * SCALE, (-p[1] + 0.5 * p[2]) * SCALE


def _rnd(seed):
    return random.Random(seed)


DRAG = 4.0                                                         # the air slows the pieces: thrown hard, they ease out


def _flight(p0, vel, t, rest=0.4):
    """a thrown point: across, fast and slowing in the air; up and down, under gravity. It stops (with a short skid) when it
    reaches the ground. Returns (position, landed)."""
    vy = vel[1]; y0 = p0[1] - rest
    tl = (vy + math.sqrt(vy * vy + 2 * G_ * max(y0, 0.0))) / G_
    tt = min(t, tl)
    h = (1 - math.exp(-DRAG * tt)) / DRAG
    if t >= tl: h += 0.1 * math.exp(-DRAG * tl) * (1 - math.exp(-(t - tl) * 12))
    pos = [p0[0] + vel[0] * h, p0[1] + vy * tt - 0.5 * G_ * tt * tt if t < tl else rest, p0[2] + vel[2] * h]
    return pos, t >= tl


# the pieces flung out: torn flaps of raw flesh and of hide, and the head
def _pieces():
    r = _rnd(11); out = []
    n = 9
    for k in range(n):
        az = k / n * 2 * math.pi + r.uniform(-0.25, 0.25)
        el = r.uniform(0.15, 0.75)
        d = [math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)]
        sp = r.uniform(62, 100)
        out.append(dict(kind='flap', p0=add(BURST_C, scl(d, 8.0)), vel=[d[0] * sp, r.uniform(8, 20), d[2] * sp * 0.6],
                        size=r.uniform(1.7, 2.6), spin=nrm([r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)]), w=r.uniform(14, 26),
                        az=az, belly=k % 3 != 0))
    out.append(dict(kind='head', p0=[0.0, 21.0, 6.0], vel=[-40.0, 30.0, 36.0], size=1.0, spin=nrm([0.3, 0.2, 1.0]), w=13.0, az=0.6))
    return out


PIECES = _pieces()


def _spin(axes, axis, ang):
    """turn a frame of axes about an axis (Rodrigues)"""
    c, s_ = math.cos(ang), math.sin(ang)
    out = []
    for a in axes:
        out.append(add(add(scl(a, c), scl(cross(axis, a), s_)), scl(axis, dot(axis, a) * (1 - c))))
    return out


def pieces_img(t, front=None):
    """the flung pieces at time t after the split, sculpted and outlined like the body"""
    V = View(0.0, SCALE); S = Sculpt(V); S.neps = 1.0; S.aos = 0.5
    BLt, HDt = MEAT, HIDES[1]
    for pc in PIECES:
        rest = 0.5 if pc['kind'] == 'flap' else 2.6
        p, landed = _flight(pc['p0'], pc['vel'], t, rest)
        if front is not None and (p[2] > 5.0) != front: continue
        ang = pc['w'] * (t if not landed else 0)
        if landed:
            fl = [[math.cos(pc['az']), 0, -math.sin(pc['az'])], [0, 1, 0], [math.sin(pc['az']), 0, math.cos(pc['az'])]]
            axes = _spin(fl, nrm([math.cos(pc['az'] * 3), 0, math.sin(pc['az'] * 3)]), 0.5)          # lying askew, one edge curled up
        else:
            d0 = nrm([math.cos(pc['az']), 0.4, math.sin(pc['az'])])
            t1 = nrm(cross(d0, [0, 1, 0])); t2 = nrm(cross(t1, d0))
            axes = _spin([t1, d0, t2], pc['spin'], ang)
        if pc['kind'] == 'flap':
            z = pc['size']
            m_ = BLt if pc['belly'] else HDt
            a0 = S.ell(p, (z * 1.15, 0.5, z * 0.8), m_, axes=axes)                         # a torn flap of hide, its edge curled up
            cu = _spin(axes, axes[2], 1.0)
            a1 = S.ell(add(add(p, scl(axes[0], z * 0.95)), scl(axes[1], z * 0.35)), (z * 0.55, 0.45, z * 0.7), m_, axes=cu)
            S.join(a0, a1, 0.5)
        else:
            hs, hu, hf = axes[0], axes[1], axes[2]
            if landed:                                                                   # come to rest upright, in profile, staring off
                hf = nrm([-1.0, 0.1, 0.45]); hs = nrm(cross([0.15, 1.0, 0.0], hf)); hu = nrm(cross(hf, hs))
            hp = lambda f, u_, s_=0.0: add(p, add(add(scl(hf, f), scl(hu, u_)), scl(hs, s_)))
            hax = (hs, hu, hf)
            ids = [S.ell(hp(-0.4, 0.4), (2.7, 2.5, 2.6), HDt, axes=hax), S.ell(hp(1.2, 1.0), (2.8, 1.0, 1.4), HDt, axes=hax),
                   S.ell(hp(1.1, -1.1), (3.3, 1.7, 2.2), HDt, axes=hax)]                  # the same small head, the same snapped horn
            S.melt(ids, 1.0)
            for o in (-1, 1):
                L_ = 4 if o > 0 else 2
                pts, rads = catmull([hp(*q) for q in ((0.7, 1.4, o * 1.5), (0.4, 2.6, o * 2.2), (-0.4, 3.6, o * 2.7), (-1.5, 4.1, o * 2.8))][:L_],
                                    [0.85, 0.7, 0.5, 0.25][:L_ - 1] + [0.25 if o > 0 else 0.62], 2)
                hid = [S.cap(pts[i], pts[i + 1], rads[i], rads[i + 1], HORN, u0=i / (len(pts) - 1), u1=(i + 1) / (len(pts) - 1)) for i in range(len(pts) - 1)]
                S.chain(hid, 0.6); S.join(hid[0], ids[0], 0.8)
            if landed:                                                                   # the bared teeth still grinning
                mp = hp(2.5, -1.2); hid_ = set(ids)
                def grin(F, key, mp=mp, hid_=hid_):
                    sp = onsurf(F, mp, hf, reach=4)
                    q = visible(F, sp, FX, FY, tol=3.0) if sp else None
                    if q is None or F.pid[q[1], q[0]] not in hid_: return
                    x, y = q
                    for dx in range(-1, 2):
                        put_(key, x + dx, y - 1, GUM); put_(key, x + dx, y, TOOTH if dx != 0 else MAW); put_(key, x + dx, y + 1, GUM)
                S.decals.append(grin)
    F = render(S, W, H, FX, FY)
    return finish(F, edge=1.8, minbit=0, slits=1)


# the spray: globs of glowing slime thrown out in arcs, splatting where they land
def _globs():
    r = _rnd(5); out = []
    n = 20
    for k in range(n):
        az = k / n * 2 * math.pi + r.uniform(-0.15, 0.15)
        sp = r.uniform(54, 90)
        out.append(dict(p0=add(BURST_C, [math.cos(az) * 8.0, r.uniform(-2, 4), math.sin(az) * 7.0]),
                        vel=[math.cos(az) * sp, r.uniform(10, 34), math.sin(az) * sp * 0.62], big=k % 3 == 0))
    return out


GLOBS = _globs()


def _wob(seed, amp=0.18, n=5):
    r = _rnd(seed); ph = [r.uniform(0, 6.28) for _ in range(3)]
    return lambda a: amp * (0.6 * math.sin(n * a + ph[0]) + 0.3 * math.sin((n + 2) * a + ph[1]) + 0.25 * math.sin(3 * a + ph[2]))


def stain_layer(t, fresh=True, w=W, h=H, fx=FX, fy=FY):
    """the splatter on the ground at time t after the split (t large: the finished stain): dark gore with pools of glowing slime
    in it, splats flung out where the globs landed"""
    L = Layer(w, h, fx, fy)
    grow = max(0.0, min(1.0, (t - 0.05) / 0.3))
    if grow <= 0: return L
    k = 0.45 + 0.55 * grow
    r = _rnd(17)
    for j in range(9):                                                                    # streaks of gore thrown out, ending in drops
        a = j / 9 * 2 * math.pi + r.uniform(-0.2, 0.2); Ls = r.uniform(19, 27) * k
        for q in range(int(Ls)):
            f = q / Ls; x = math.cos(a) * (12 + q) * (0.6 + 0.4 * k); y = math.sin(a) * (5 + q * 0.45) * (0.6 + 0.4 * k) + 1
            if q < Ls * 0.7: L.set(x, y, GORE[1]); L.set(x, y + 1, GORE[0])
            elif q > Ls * 0.85: L.set(x, y, GORE[1]); L.set(x + 1, y, GORE[1]); L.set(x, y + 1, GORE[0]); L.set(x + 1, y + 1, GORE[0]); break
    L.ground_ellipse(0, 1, 21 * k, 9 * k, GORE[0], _wob(1, 0.2, 5))
    L.ground_ellipse(-1, 1, 19 * k, 7.6 * k, GORE[1], _wob(1, 0.2, 5))
    for i, (dx, dy, rx, ry) in enumerate(((-8, -1, 6.5, 2.6), (8, 2, 7.0, 2.8), (1, 4, 5, 1.8))):
        L.ground_ellipse(dx * k, dy * k, rx * k, ry * k, GORE[2] if i == 0 else GORE[1], _wob(10 + i, 0.25, 3))
    for i, (dx, dy, rx, ry) in enumerate(((-2, 0, 9.0, 3.6), (10, -2, 5.0, 2.0), (-12, 2, 4.2, 1.8))):         # the slime pools
        L.ground_ellipse(dx * k, dy * k, rx * k, ry * k, SLIME[0], _wob(20 + i, 0.2, 4))
        L.ground_ellipse(dx * k - 0.5, dy * k - 0.4, (rx - 1.5) * k, (ry - 0.8) * k, SLIME[1] if fresh else SLIME[0], _wob(20 + i, 0.2, 4))
        if fresh: L.ground_ellipse(dx * k - rx * 0.35 * k, dy * k - ry * 0.4 * k, 1.6, 0.6, SLIME[2])
    for g in GLOBS:                                                                       # splats where the globs came down
        p, landed = _flight(g['p0'], g['vel'], t, 0.0)
        if not landed: continue
        x, y = scr(p)
        d = math.hypot(x, y * 2) or 1
        ux, uy = x / d, y / d
        x, y = round(x), round(y)
        if not g['big']: continue                                                    # the small ones soak away
        for dx, dy, c in ((-1, 0, GORE[1]), (0, 0, SLIME[1]), (1, 0, SLIME[1]), (2, 0, GORE[1]), (-1, 1, GORE[0]), (0, 1, GORE[1]),
                          (1, 1, GORE[1]), (2, 1, GORE[0]), (0, -1, GORE[1]), (1, -1, GORE[0])):
            L.set(x + dx, y + dy, c if fresh or c not in SLIME else SLIME[0])
    return L


# the cloud's billows (rig units: x across, height, z toward the viewer, radius), melted into one rolling mass
CLOUD_PUFFS = [(-13, 3.0, 0, 4.2), (-7, 3.4, 5, 4.4), (2, 3.2, 7, 4.6), (10, 3.4, 4, 4.2), (14.5, 3.0, -2, 3.8), (8, 3.8, -7, 4.2),
               (-2, 4.0, -8, 4.4), (-10, 3.6, -6, 4.0), (0, 6.6, -1, 5.0), (-5.5, 7.6, 1, 3.6), (5.5, 7.9, 0, 3.4)]
CLOUDS = [Mat(hx(mix(a[0], b[0], t)), hx(mix(a[1], b[1], t)), hx(mix(a[2], b[2], t)), line=hx(mix(a[0], b[0], t)), cuts=(0.16, 0.56, 9), ao=0.6)
          for t in (0.0, 0.5, 1.0) for a, b in [(CLOUD, CLOUD_HOT)]]


def cloud_layer(f, formed=1.0, hot=0.0, fade=0.0, w=W, h=H, fx=FX, fy=FY, n_frames=6):
    """the spore cloud: fat billows melted into one rolling mass (sculpted and lit like the body), churning low over the splatter,
    glowing motes rising out of it. f: the frame of its loop; formed: how far it has billowed out (the burst); hot: still lit by
    the burst; fade: breaking up, rising and thinning (0..1). Returns the cloud (its edge an olive line, not ink) and the motes."""
    V = View(0.0, SCALE); S = Sculpt(V); S.neps = 1.6; S.aos = 0.8
    M_ = CLOUDS[min(2, int(round(hot * 2)))]
    ph = 2 * math.pi * f / n_frames
    ids = []
    for k, (x, y, z, r) in enumerate(CLOUD_PUFFS):
        if fade > 0.45 and k in (1, 5, 8, 3): continue
        if fade > 0.75 and k in (2, 4, 7, 9): continue
        sc = 0.35 + 0.65 * formed
        c = [x * sc + 0.5 * math.cos(ph + k * 0.9), y * (0.6 + 0.4 * formed) + 0.6 * math.sin(ph + k * 1.3), z * sc]
        r_ = r * (0.4 + 0.6 * formed) + 0.45 * math.sin(ph + k * 2.1)
        if fade:
            r_ *= 1 - 0.5 * fade; c[1] += 5 * fade; c[0] *= 1 + 0.5 * fade
        ids.append(S.ell(c, (r_, r_ * 0.8, r_), M_, bump=(0.3, 0.9) if r_ > 3.0 else None))
    S.melt(ids, 1.6 * (1 - 0.5 * fade))
    if not ids: return Layer(w, h, fx, fy), Layer(w, h, fx, fy)
    F = render(S, w, h, fx, fy)
    im = np.array(finish(F, edge=9.0, minbit=0, slits=2))
    L = Layer(w, h, fx, fy)
    on = im[:, :, 3] > 0
    k_ = (im[:, :, 0].astype(np.int64) << 16) | (im[:, :, 1].astype(np.int64) << 8) | im[:, :, 2]
    k_ = np.where(k_ == hx(INK), hx(CLOUD_EDGE), k_)
    L.key = np.where(on, k_, -1)
    L.alpha = int(CLOUD_A * (1 - 0.55 * fade))
    # the motes: little glowing spores rising and twinkling, each round once per loop
    r = _rnd(3)
    nm = 8 if not fade else int(8 * (1 - fade))
    M = Layer(w, h, fx, fy)
    for k in range(nm):
        x0 = r.uniform(-20, 20) * formed; y0 = r.uniform(-3, 3); off = r.uniform(0, 1)
        u = (f / n_frames + off) % 1.0
        x = x0 + 1.5 * math.sin(2 * math.pi * u * 2 + k)
        y = y0 - 6 - 18 * u
        c = SPORE_T[3][3] if (k + f) % 3 == 0 else SPORE_T[2][2]
        for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            M.set(x + dx, y + dy, c if (dx, dy) == (0, 0) else SPORE_T[2][1])
    return L, M


def cloud_img(*a, **kw):
    L, M = cloud_layer(*a, **kw)
    im = L.image(); arr = np.array(im); arr[:, :, 3] = np.where(arr[:, :, 3] > 0, L.alpha, 0); im = Image.fromarray(arr, 'RGBA')
    im.alpha_composite(M.image())
    return im


def tidy(im):
    """a pinhole of ground shut in by four pixels takes the darkest of them; a pixel with nothing round it goes"""
    a = np.array(im); al = a[:, :, 3] > 0
    for _ in range(2):
        p = np.pad(al, 1)
        hole = ~al & p[1:-1, :-2] & p[1:-1, 2:] & p[:-2, 1:-1] & p[2:, 1:-1]
        for y, x in zip(*np.nonzero(hole)):
            nb = [a[y, x - 1], a[y, x + 1], a[y - 1, x], a[y + 1, x]]
            a[y, x] = min(nb, key=lambda c: int(c[0]) + int(c[1]) + int(c[2]))
        al = a[:, :, 3] > 0
    p = np.pad(al, 1)
    nb = sum(p[1 + dy:1 + dy + al.shape[0], 1 + dx:1 + dx + al.shape[1]] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)
    a[al & (nb == 0)] = 0
    return Image.fromarray(a, 'RGBA')


def burst_frame(i):
    """pop frames 1.. (the split, frame 0, is the body): flash, ring, pieces, spray, cloud and splatter at the burst's clock"""
    t = POP_T[i]
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    last = i == len(POP_T) - 1
    im.alpha_composite(stain_layer(t if not last else 9.0).image())
    G = Layer()                                                                           # the ring of spore-light racing over the ground
    rings = {1: (15, [FLASH[1], FLASH[2], FLASH[3]], 0), 2: (25, [FLASH[0], FLASH[1], FLASH[2]], 0), 3: (32, [FLASH[0], FLASH[1]], 5),
             4: (37, [CLOUD[0]], 7)}
    if i in rings:
        rr, tones, gaps = rings[i]
        n = max(24, int(rr * 7))
        for k in range(n):
            a = k / n * 2 * math.pi
            if gaps and int((a + 0.3) / (2 * math.pi) * gaps * 2) % 2: continue
            for dr, c in enumerate(tones):
                G.set(math.cos(a) * (rr - dr), math.sin(a) * (rr * 0.5 - dr * 0.5) + 1, c)
    im.alpha_composite(G.image())
    tt = t if not last else 9.0
    im.alpha_composite(pieces_img(tt, front=False))
    if i >= 2:
        formed = [0, 0, 0.45, 0.7, 0.88, 1.0, 1.0][i]
        hot = [0, 0, 1.0, 0.6, 0.3, 0.1, 0.0][i]
        im.alpha_composite(cloud_img(0, formed, hot))
    im.alpha_composite(pieces_img(tt, front=True))
    A = Layer()
    for g in GLOBS:                                                                       # the spray in the air, with a streak behind each glob
        p, landed = _flight(g['p0'], g['vel'], t, 0.0)
        if landed or i == 0: continue
        q, _ = _flight(g['p0'], g['vel'], max(0.0, t - 0.025), 0.0)
        x, y = scr(p); x0, y0 = scr(q)
        n_ = int(max(abs(x - x0), abs(y - y0)))
        for j in range(n_):
            A.set(x0 + (x - x0) * j / n_, y0 + (y - y0) * j / n_, SPORE_T[1][0] if j < n_ / 2 else SPORE_T[2][1])
        rr = 1.6 if g['big'] else 1.1
        A.blob(x, y, rr, [SPORE_T[2][1], SPORE_T[3][1], SPORE_T[3][3]], squash=1.0, lit=False)
    if i == 1:                                                                            # the flash: a ragged star of light where he was
        cx, cy = scr(BURST_C)
        wob = _wob(7, 0.3, 7)
        for yy in range(-32, 33):
            for xx in range(-36, 37):
                a = math.atan2(yy, xx); k = 1 + wob(a)
                d = math.hypot(xx / (27 * k), yy / (23 * k))
                if d > 1: continue
                A.set(cx + xx, cy + yy, FLASH[3] if d < 0.4 else FLASH[2] if d < 0.64 else FLASH[1] if d < 0.86 else FLASH[0])
    im.alpha_composite(A.image())
    return tidy(im)


def paint(theta, phase, kind):
    if kind == 'pop' and phase >= 1: return burst_frame(phase)
    return paint_body(theta, phase, kind)


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']
COLS = [('idle', i) for i in range(6)] + [('walk', i) for i in range(8)] + [('swell', i) for i in range(8)] + [('pop', i) for i in range(7)]
ANIMS = {'idle': {'from': 0, 'frames': 6, 'ms': FRAME_MS['idle'], 'loop': True},
         'walk': {'from': 6, 'frames': 8, 'ms': 120, 'loop': True},
         'swell': {'from': 14, 'frames': 8, 'ms': FRAME_MS['swell'], 'loop': False},
         'swell_hold': {'from': 20, 'frames': 2, 'ms': 60, 'loop': True},
         'pop': {'from': 22, 'frames': 7, 'ms': FRAME_MS['pop'], 'loop': False}}
CLOUD_MS, FADE_MS = 150, [130, 130, 150, 170]
SWELL_SHADOW = [round(1 + 0.42 * x, 2) for x in SWELL_S]                           # how much wider the shadow is, swell frame by frame


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 15.0) ** 2 + ((y + 0.5 - FY - 0.5) / 4.2) ** 2
            if d <= 1: p[x, y] = (20, 12, 18, 120 if d < 0.5 else 75)
    return im


def cloud_frames():
    """the lingering cloud (6 looping) and its fading (4), in 96 x 64 frames: the bottom 64 rows of a bloater frame"""
    out = [cloud_img(f) for f in range(6)] + [cloud_img(f % 6, fade=fd) for f, fd in zip(range(4), (0.25, 0.5, 0.72, 0.9))]
    return [tidy(im).crop((0, H - CH, W, H)) for im in out]


def stain_frames():
    """the corpse left on the ground: the splatter with the landed pieces; fresh (the slime still glowing) and dried"""
    out = []
    for fresh in (True, False):
        im = stain_layer(9.0, fresh).image(); im.alpha_composite(pieces_img(9.0))
        out.append(tidy(im).crop((0, H - CH, W, H)))
    return out


def _job(a):
    d, k, i = a
    return (d, k, i), paint(math.radians(DIRS[d]), i, k)


def build(procs=4):
    jobs = [(d, k, i) for d in ROWS for k, i in COLS if not (k == 'pop' and i >= 1)]
    try:
        from multiprocessing import Pool
        with Pool(procs) as pool: F = dict(pool.map(_job, jobs, chunksize=4))
    except Exception:
        F = dict(_job(j) for j in jobs)
    for i in range(1, 7):
        b = burst_frame(i)
        for d in ROWS: F[(d, 'pop', i)] = b
    return F


if __name__ == '__main__':
    F = build()
    sheet = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    for r, d in enumerate(ROWS):
        for c, (k, i) in enumerate(COLS): sheet.paste(F[(d, k, i)], (c * W, r * H))
    sheet.save(os.path.join(HERE, 'bloater_sheet.png'))
    sh = shadow_img(); sh.save(os.path.join(HERE, 'bloater_shadow.png'))
    CF = cloud_frames(); SF = stain_frames()
    cs = Image.new('RGBA', (CW * len(CF), CH), (0, 0, 0, 0))
    for i, im in enumerate(CF): cs.paste(im, (i * CW, 0))
    cs.save(os.path.join(HERE, 'bloater_cloud.png'))
    ss = Image.new('RGBA', (CW * len(SF), CH), (0, 0, 0, 0))
    for i, im in enumerate(SF): ss.paste(im, (i * CW, 0))
    ss.save(os.path.join(HERE, 'bloater_stain.png'))
    pop_col = ANIMS['pop']['from']
    json.dump({'image': 'bloater_sheet.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS,
               'columns': ['idle %d' % (i + 1) for i in range(6)] + ['walk %d' % (i + 1) for i in range(8)] +
                          ['swell %d' % (i + 1) for i in range(8)] + ['pop %d' % (i + 1) for i in range(7)],
               'animations': ANIMS,
               'shadow': {'image': 'bloater_shadow.png', 'swell_scale_x': SWELL_SHADOW, 'hide_from_pop_frame': 1,
                          'note': 'draw it under every frame at the feet; during swell widen it by swell_scale_x (per swell frame); from pop 2 (index 1) on, drop it: the stain takes its place'},
               'behaviour': {'walk_speed_px_per_s': 14, 'trigger_distance_px': 40, 'fuse_hold_ms': 360,
                             'ms_from_trigger_to_blast': sum(FRAME_MS['swell']) + 360 + FRAME_MS['pop'][0],
                             'note': 'walk at the player at walk_speed_px_per_s (the feet do not slide at that speed); when the player is within trigger_distance_px of the feet, play swell once, then loop swell_hold for fuse_hold_ms (longer to give the player more time to run), then pop. Once it starts swelling it cannot stop.'},
               'pop': {'damage_frame': 1, 'damage_column': pop_col + 1, 'damage_radius_px': 32, 'damage_center': 'feet',
                       'remove_after_frame': 6,
                       'note': 'pop 1 (index 0) is the skin splitting; the flash on pop 2 (index 1, column %d) is the blast: hurt the player if within damage_radius_px of the feet. The ring on the ground reaches that radius on pop 4. From pop 2 on the frames are the same in every row (a burst has no facing). Pop 7 is exactly the stain (fresh) under the first cloud frame: when it ends, remove the bloater and spawn bloater_stain.png and bloater_cloud.png at its feet.' % (pop_col + 1)},
               'cloud': {'image': 'bloater_cloud.png', 'frame': {'w': CW, 'h': CH}, 'anchor': {'x': CX, 'y': CY},
                         'animations': {'linger': {'from': 0, 'frames': 6, 'ms': CLOUD_MS, 'loop': True},
                                        'fade': {'from': 6, 'frames': 4, 'ms': FADE_MS, 'loop': False}},
                         'linger_ms': 4000, 'radius_px': 26,
                         'note': 'spawn at the feet when the pop ends; loop linger for linger_ms, then play fade once and remove it. Draw it above the ground and the stain, sorted at its anchor y like a sprite; its puffs are already a little see-through. Suggested: while the player is within radius_px, poison or slow them.'},
               'stain': {'image': 'bloater_stain.png', 'frame': {'w': CW, 'h': CH}, 'anchor': {'x': CX, 'y': CY},
                         'columns': ['fresh', 'dried'], 'fresh_ms': 4000,
                         'note': 'a ground decal: draw it with the ground, under everything. Show fresh while the cloud lingers, then dried (or fade it out whenever you like).'},
               'notes': ['every direction is the figure turned, not mirrored',
                         'feet anchor is the knight\'s (48, 72) in a 96 x 96 frame; the cloud and stain frames are the bottom 64 rows of a frame, so their anchor (48, 40) is the same ground point',
                         'idle: a slow wheeze in and a rattling breath out; walk: a waddle with the belly and jowls simulated as springy masses',
                         'swell: 8 frames growing to its biggest; the last two (swell_hold) tremble against each other and can loop',
                         'spores pulse in three groups in idle and walk, flicker faster and brighter through the swell']},
              open(os.path.join(HERE, 'bloater_sheet.json'), 'w'), indent=1)
    # the preview: all eight directions (two rows of four) on light grass, 3x: walk, idle, swell, hold, pop, the cloud lingering and fading
    Z = 3; SPX, SPY = 100, 92
    GW_, GH_ = 4 * SPX + 8, 2 * SPY + 16
    G = ground(GW_, GH_, 9, dark=False)
    seq = [('walk', t % 8, 120) for t in range(16)] + [('idle', t % 6, FRAME_MS['idle'][t % 6]) for t in range(6)] + \
          [('swell', i, FRAME_MS['swell'][i]) for i in range(8)] + [('swell', 6 + t % 2, 60) for t in range(6)] + \
          [('pop', i, FRAME_MS['pop'][i]) for i in range(7)] + [('cloud', t % 6, CLOUD_MS) for t in range(12)] + \
          [('fade', i, FADE_MS[i]) for i in range(4)] + [('stain', 1, 500)]
    frames, ms = [], []
    for k, i, d_ms in seq:
        f = G.copy()
        for j, d in enumerate(ROWS):
            x0, y0 = 4 + (j % 4) * SPX, 4 + (j // 4) * SPY - 8
            if k in ('cloud', 'fade', 'stain'):
                f.alpha_composite(SF[0 if k != 'stain' else 1], (x0, y0 + H - CH))
                if k != 'stain': f.alpha_composite(CF[i if k == 'cloud' else 6 + i], (x0, y0 + H - CH))
                continue
            if not (k == 'pop' and i >= 1):
                s_ = sh
                if k == 'swell':
                    sc = SWELL_SHADOW[i]; s_ = sh.resize((int(W * sc), H), Image.NEAREST); s_ = s_.crop(((s_.width - W) // 2, 0, (s_.width - W) // 2 + W, H))
                f.alpha_composite(s_, (x0, y0))
            f.alpha_composite(F[(d, k, i)], (x0, y0))
        frames.append(f.resize((GW_ * Z, GH_ * Z), Image.NEAREST)); ms.append(d_ms)
    pal = [fr.convert('P', palette=Image.ADAPTIVE, colors=128) for fr in frames]
    pal[0].save(os.path.join(HERE, 'preview_bloater_8dir.gif'), save_all=True, append_images=pal[1:], duration=ms, loop=0, disposal=2)
    print('written bloater')
