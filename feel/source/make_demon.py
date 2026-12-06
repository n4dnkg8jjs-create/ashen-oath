"""A demon for a top-down pixel-art game: a gaunt, charred hunter with torn wings. Eight directions; idle, walk, claw attack.

Run:  python3 make_demon.py        (needs make_boss.py beside it, for the sculptor and the effects; Pillow and numpy)

Built to frighten, not to charm. A starved, sinewy thing burnt nearly black, its hide charred and split so that molten light
shows through: a fissure down the spine and one down the breastbone, branching round the ribs, and more zigzagging down the
arms and thighs. He stalks low and lopsided, the body pitched forward, a little rolled to one side, the head thrust out ahead of
high bony shoulders and cocked; long thin arms hang nearly to the ground, the near one a little raised and forward, each hand
three long hooked talons, black to the pale point. A pinched, starved waist under a deep ribcage; jagged spines down the back,
spurs off the shoulders, elbows and hocks. The head is small, a long skull under a heavy brow, the eyes two small coals deep in
black sockets under a V of brow; the long jaw is lined with teeth, two fangs over the lip and a furnace behind them that opens
when he strikes. Long, ridged horns sweep out wide from the temples, then up and back, the points hooking in, a spur on each.
The wings are torn black rags on bony fingers, folded down his back like a ragged cloak, snapping open wide as he rears to
strike; the tail is a thin bony whip dragging low, ending in a barbed stinger.

Colour: the hide is a charred, desaturated near-black (a cool grey-violet in the light, so the form reads), a dull rim of
light on the upper-left edge keeping the silhouette off the ground; horns of dirty bone, the spines and spurs darker, charred.
The only hot colours are the eyes, the maw and the cracks.

Movement: the body moves with weight (it drops and the legs bend as each foot takes it, the head lags a beat behind, the whole
body leans into the attack), and the tail and the wings' finger tips are simulated as springy chains driven by the body, so they
lag, follow through and whip. The looping animations are simulated round their loop until they settle, so the loop is seamless.
The cracks smoulder brighter with each breath in the idle and burn white-hot through the strike.

Built like the boss (see make_boss.py): a 3D skeleton posed every frame and turned to eight facings (never mirrored), the flesh
sculpted from round shapes melted into one surface, ray-marched to pixels, tone edges only inside, one near-black outline round the
whole figure. The wings' membranes are flat panels depth-tested against the body. The cracks are found per pixel from the point
of the trunk (or limb) under it, in the body's own frame, so they stay put on him as he moves; they, the ribs, the eyes and the
maw are decals laid on after the clean-up passes. An outline pixel left shut inside the figure takes the dark round it (seal()),
so no speck of black line is left inside. The attack's slash leaves a solid claw crescent (white-hot head, orange body, dark red
tail) and 2x2 embers, baked into the sheet.

Frames 64 x 64, feet on row 60 at column 32.
"""
import math, os, json
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, put, catmull, ik, v, add, sub, scl, nrm, dot, cross, lerp,
                       roty, rotx, INK, ground, FxBuf, fx_crescent, fx_spark)

HERE = os.path.dirname(os.path.abspath(__file__))
W = H = 64
FX, FY = 32, 60

# materials: a charred near-black hide with a dull rim of light, dark ridged horns with dirty bone points, yellowed bone talons
# and teeth, torn wings blacker than the hide
# Built to read at a glance in a fight: a plain, heavy, human shape (no wings, tail or spines to muddle the outline), a big horned
# head, thick limbs and big clawed hands; black hide in three well separated flat tones (little occlusion mottling), a bright
# cold rim on the lit side so the black shape stands off dark ground, hot eyes, maw and cracks.
WINGS = TAIL = SPINES = SPURS = False
HS = 1.38                                         # the head, scaled up: the face has to read at 64 px
SKIN = Mat(0x17111b, 0x33283a, 0x6a5a6c, hi=0x9a8a94, line=0x0b080d, rim=0xb4a8d8, cuts=(0.16, 0.6, 0.985), ao=0.22, rimcut=0.3)
# the arms a shade lighter, ash over char, so they read against the body they hang beside
ARM = Mat(0x241b2a, 0x4a3c52, 0x857384, hi=0xac9ca6, line=0x0b080d, rim=0xbcb0de, cuts=(0.16, 0.6, 0.985), ao=0.2, rimcut=0.28)
HORN = Mat(0x4a3a34, 0x8c7a64, 0xc2ae8a, hi=0xe6d8b4, line=0x2a1e1e, cuts=(-0.02, 0.42, 0.9), ao=0.15)
BONE = Mat(0x3a302e, 0x7a6a58, 0xcab896, line=0x241c20, cuts=(0.0, 0.5, 9), ao=0.15)
SPUR = Mat(0x2a2026, 0x4a3c3e, 0x766460, line=0x100b0e, cuts=(0.0, 0.45, 9), ao=0.15)   # spines and spurs: charred bone, dark
WBONE = Mat(0x221a24, 0x3a2e36, 0x5e4c52, line=0x0f0b10, cuts=(0.05, 0.5, 9), ao=0.15)
WING = Mat(0x1a121a, 0x2e222c, 0x4a3842, line=0x0b080b, cuts=(-0.05, 0.32, 9), ao=0.1)
EYE, EYEW = (255, 132, 30), (255, 236, 150)                       # the hot accents: eyes, maw, cracks
FIRE, FIRE2, EMBER = (255, 112, 30), (255, 210, 110), (120, 34, 24)
CRACK, CRACK2 = (214, 70, 24), (255, 150, 44)                   # the cracks: smouldering, hotter at the core
MAW = (36, 8, 12)
TOOTH = (214, 200, 164)
BAKE_SWIPE = False      # the game draws the slash itself (from 'claw_path' in the JSON), so the sheet's attack frames are left clean
SWIPE = [(150, 30, 26), (255, 118, 30), (255, 240, 196)]          # the claw crescent: dark red tail, orange body, white-hot head


def _horn_tex(d):
    u = d['u']
    ridge = np.where((u * 7.0) % 1.0 < 0.28, -0.45, 0.0)                       # ridged, ring after ring
    return ridge + np.where(u < 0.18, -0.5, 0.0) + np.where(u > 0.8, 0.9, 0.0)   # black at the root, a dirty bone point


def _bone_tex(d):
    return d['t'] * 0.5


def _talon_tex(d):
    u = d['u']
    return np.where(u < 0.18, -0.6, np.where(u > 0.6, 0.7, 0.2))                  # dark only at the root: a long pale claw


HORN.tex = _horn_tex; BONE.tex = _talon_tex; SPUR.tex = _bone_tex

HIP = 13.0
SCALE = 1.3                                       # pixels per unit of the rig
UPPER, FORE = 5.1, 5.3                            # arms of a natural length (they used to hang to the ground)
FRAME_MS = {'idle': [260] * 4, 'walk': [140] * 6, 'attack': [110, 180, 70, 60, 110, 160]}     # the keys
SUB = {'idle': 2, 'walk': 2, 'attack': 2}                     # the loops are drawn with an in-between after each key: twice as smooth, same speed
# attack keys: (raise of the right claw, lunge, twist in degrees, wings flared, crouch, wing flap)
ATK = [(-0.35, -0.3, -16, 0.5, 0.8, -0.2),      # wind-up: the claw drawn back low, the weight back, the wings opening
       (1.0, 0.05, -32, 1.0, 0.3, 0.55),        # rearing: the claw high, wings spread wide
       (0.7, 0.75, -20, 0.9, 0.2, 0.25),        # the pounce: driving forward
       (-0.85, 1.25, 24, 0.5, 1.0, -0.5),       # the slash: the claw rakes across and down, the body thrown in after it
       (-1.0, 1.05, 36, 0.2, 1.2, -0.3),        # follow-through
       (-0.3, 0.45, 10, 0.3, 0.7, 0.0)]         # recovering


def rotz(p, a, about=(0, 0, 0)):
    """roll about the forward axis through 'about': a > 0 tips the top toward his right (-x)"""
    c, s = math.cos(a), math.sin(a); x, y = p[0] - about[0], p[1] - about[1]
    return [about[0] + x * c - y * s, about[1] + x * s + y * c, p[2]]


def drivers(phase, kind):
    """the scalar drivers of a pose at a (possibly fractional) phase"""
    d = dict(legs={'L': (0.12, 0.0), 'R': (-0.1, 0.0)}, crouch=0.22, lean=0.26, yaw=0.0, sway=0.0, dip=0.0, hsway=0.0, arm={'L': 0.0, 'R': 0.0},
             claw=None, lunge=0.0, flap=0.0, flare=0.3, breath=0.0, open=0.3, lash=0.3, hpitch=0.0, roll=0.03, cock=0.1, glow=0.5)
    if kind == 'walk':
        ph = phase / 6 * 2 * math.pi; s_, c_ = math.sin(ph), math.cos(ph)
        d['legs'] = {'L': (s_, max(0.0, c_)), 'R': (-s_, max(0.0, -c_))}
        d['crouch'] = 0.2 + 0.5 * math.sin(ph - 1.9) ** 2                       # the weight lands a beat after each foot plants: the legs give
        d['sway'] = 1.0 * math.sin(ph - 0.4); d['yaw'] = math.radians(11 * s_)       # the shoulders turn against the hips, a prowl
        d['dip'] = 0.9 * math.sin(ph - 2.4) ** 2                                  # the head lags behind the body's drop
        d['arm'] = {'L': -1.25 * s_, 'R': 1.25 * s_}; d['lean'] = 0.3 + 0.05 * math.cos(2 * ph)
        d['flap'] = 0.22 * math.sin(2 * ph - 2.2); d['lash'] = 0.25
        d['roll'] = 0.03 + 0.03 * math.sin(ph - 0.5); d['cock'] = 0.08 + 0.03 * math.sin(ph)
        d['glow'] = 0.5
    elif kind == 'attack':
        i0 = min(int(phase), 5); i1 = min(i0 + 1, 5); f_ = phase - i0
        r_, l_, yw, fl, cr, fp = (a + (b - a) * f_ for a, b in zip(ATK[i0], ATK[i1]))
        d.update(claw=r_, lunge=l_, yaw=math.radians(yw), flare=fl, crouch=cr, flap=fp, lean=0.3 + 0.28 * l_,
                 legs={'L': (0.55 * l_, 0.0), 'R': (-0.5 * l_, 0.0)}, arm={'L': -0.4 * l_, 'R': 0.0}, lash=0.15,
                 open=1.0 if 0.6 < phase < 4.6 else 0.3, hpitch=0.3 * max(0.0, r_) - 0.1 * l_, dip=-0.4 * l_,
                 roll=0.04, cock=0.06, glow=1.0 if 1.6 < phase < 4.6 else 0.7)
    else:
        ph = phase / 4 * 2 * math.pi
        br = (1 - math.cos(ph)) / 2
        d.update(breath=0.8 * br, crouch=0.2 + 0.2 * br, hsway=0.5 * math.sin(ph), arm={'L': 0.16 * math.sin(ph), 'R': -0.16 * math.sin(ph - 0.9)},
                 flap=0.16 * math.sin(ph - 0.6), lash=0.35, dip=0.25 * math.sin(ph - 0.8), cock=0.1 + 0.05 * math.sin(ph - 1.2),
                 glow=br)
    return d


def pose(phase, kind):
    D = drivers(phase, kind); J = {}; kind_ = kind
    cr = D['crouch']
    # the legs: hip, the knee forward and out, the hock back, a long foot up on its toes, talons forward
    for side, (sw, lift) in D['legs'].items():
        o = 1 if side == 'L' else -1
        hip = v(o * 2.2 + D['sway'] * 0.3, HIP, -1.0)
        t1 = 0.6 + 0.35 * cr + lift * 0.75; t2 = 0.8 + 0.45 * cr + lift * 0.75; t3 = 0.35 + 0.15 * cr + lift * 0.3
        knee = add(hip, [o * 0.8, -5.4 * math.cos(t1), 5.4 * math.sin(t1)])
        hock = add(knee, [o * 0.0, -4.9 * math.cos(t2), -4.9 * math.sin(t2)])
        ball = add(hock, [o * -0.2, -3.8 * math.cos(t3), 3.8 * math.sin(t3) - 0.6])
        a = -sw * (0.44 if kind_ == 'walk' else 0.3)                                  # a long stalking stride
        J['hip' + side] = hip
        J['knee' + side], J['hock' + side], J['ball' + side] = (rotx(p, a, hip) for p in (knee, hock, ball))
        J['toe' + side] = add(J['ball' + side], [o * 0.2, -0.25 + lift * 0.4, 1.5])                  # the toes stay flat to the ground
    low = min(J['ballL'][1], J['ballR'][1]) - 1.2
    for k_ in list(J): J[k_] = add(J[k_], [0, -low, 0])
    up = -low; yaw = D['yaw']; lean = D['lean']; l_ = D['lunge']; roll = D['roll']
    pel = v(D['sway'], HIP + up, -0.3 + l_ * 1.0)
    T = lambda p: roty(rotz(rotx(p, lean, pel), roll, pel), yaw, pel)
    b = D['breath']
    J['pelvis'] = pel
    J['waist'] = T(v(D['sway'] * 0.6, HIP + up + 3.6, 0.2 + l_))
    J['chest'] = T(v(D['sway'] * 0.3, HIP + up + 7.8 + b * 0.5, 0.9 + l_))
    J['hump'] = T(v(0, HIP + up + 8.8 + b * 0.4, -0.7 + l_))
    J['neck'] = T(v(0, HIP + up + 11.2, 1.7 + l_))
    J['head'] = T(v(D['sway'] * 0.2 + D['hsway'], HIP + up + 14.0 - D['dip'] + b * 0.3, 3.3 + l_))   # carried over the shoulders, a little forward
    J['tail0'] = T(v(0, HIP + up + 0.9, -2.6 + l_))
    for side in 'LR':
        o = 1 if side == 'L' else -1
        J['sh' + side] = T(v(o * 6.5, HIP + up + 9.2 + b * 0.4, 1.0 + l_))
        J['wroot' + side] = T(v(o * 2.0, HIP + up + 9.2, -1.6 + l_))
    # the hands: the left hangs long and low, talons near the ground; the right is held up and in, bent, ready; or the right rakes
    U = lambda p: roty(p, yaw, pel)
    for side in 'LR':
        o = 1 if side == 'L' else -1
        a = D['arm'][side]
        if D['claw'] is not None and side == 'R':
            r_ = D['claw']
            hand = U(v(-6.0 + 4.5 * max(0, -r_), HIP + up + 6.0 + 10.0 * max(0, r_) - 5.6 * max(0, -r_), 4.0 + 6.0 * (1 - abs(r_)) + 2.4 * max(0, -r_) + l_ * 1.8))
            cl = nrm(roty([0.2 + 0.8 * max(0, -r_), -0.2 + 1.1 * r_, 0.8 - 0.3 * abs(r_)], yaw))
        elif D['claw'] is not None:                                                    # the free hand in the attack: held out, talons spread
            hand = U(v(7.0, HIP + up + 0.6, 5.6 + l_ * 1.4))
            cl = nrm(roty([0.25, -0.45, 0.85], yaw))
        else:                                                                          # both arms hang straight down by its sides, swinging with the stride
            sh = J['sh' + side]                                                        # the hand under the shoulder, a little out and forward: the arm
            hand = U(v(o * 10.3 + D['sway'] * 0.4, sh[1] - 8.7 + 1.2 * max(a, 0.0) + 0.3 * cr, sh[2] + 0.5 + 3.0 * a))   # nearly straight and a little
            cl = nrm(roty([o * -0.3, -0.92, 0.22 + 0.35 * a], yaw))                     # away from the body, the elbow soft and bending back (not out in an L)
        pole = roty([o * 1.1, -0.1, -1.0], yaw) if D['claw'] is None else roty([o * 2.0, -0.2, -0.7], yaw)
        el, hd = ik(J['sh' + side], hand, UPPER, FORE, pole)
        J['el' + side], J['hand' + side], J['claw' + side] = el, hd, cl
    J['D'] = D; J['up'] = up
    ax = lambda d_: roty(rotz(rotx(d_, lean), roll), yaw)
    J['axes'] = (ax([1, 0, 0]), ax([0, 1, 0]), ax([0, 0, 1]))
    ph_ = D['hpitch'] + 0.08 - 0.2 * (lean - 0.5)                                 # the head glares ahead from low down, cocked to one side
    hs, hu, hf = roty([1, 0, 0], yaw), nrm(roty([0, math.cos(ph_), -math.sin(ph_)], yaw)), nrm(roty([0, math.sin(ph_), math.cos(ph_)], yaw))
    c_, s_ = math.cos(D['cock']), math.sin(D['cock'])
    hs, hu = nrm(add(scl(hs, c_), scl(hu, s_))), nrm(add(scl(hu, c_), scl(hs, -s_)))
    J['haxes'] = (hs, hu, hf)
    return J


# ---------------------------------------------------------------- secondary motion: the tail and the wings' finger tips, simulated
TAIL_L = [2.1, 2.1, 2.0, 1.9, 1.8, 1.7, 1.6]
TAIL_K = [420.0, 320.0, 240.0, 170.0, 120.0, 90.0, 70.0]


def tail_rest(J, t, w=3.4):
    """the tail's rest direction per segment (back and down, low along the ground, the end lifting), with a slow lash travelling
    down it (w: its pace, a whole number of lashes per loop so the loop closes)"""
    D = J['D']; yw = D['yaw'] * 0.6
    out = []
    for k in range(len(TAIL_L)):
        lash = D['lash'] * math.sin(t * w - 0.8 * k) * (0.4 + 0.25 * k)
        out.append(nrm(roty([lash + 0.1 * k, -1.4 + 0.2 * k, -1.0], yw)))
    return out


def wing_rest(J, o):
    """the wing's wrist (driven) and its three finger tips' rest positions. Folded (at rest), the wrist is a hooked spur at the
    shoulder and the torn membrane hangs down his back like a ragged cloak; flared (the attack), they snap open wide and high."""
    D = J['D']; sx, upb, fwb = J['axes']
    flap, flare = D['flap'], D['flare']
    f_ = max(0.0, flare - 0.3) / 0.7                                               # 0 folded .. 1 spread
    out = nrm(add(scl(sx, o * (0.4 + 0.5 * f_)), scl(fwb, -0.92 + 0.6 * f_)))
    upw = [0.0, 1.0, 0.0]
    root = J['wroot' + ('L' if o > 0 else 'R')]
    wrist = add(root, add(scl(upw, 1.0 + 6.0 * f_ + 1.0 * flap), scl(out, 2.6 + 3.4 * f_)))
    tips = [add(wrist, add(scl(out, 2.8 + 4.4 * f_), scl(upw, -1.6 + 4.8 * f_ + flap * 1.5))),
            add(wrist, add(scl(out, 2.4 + 3.0 * f_), scl(upw, -7.4 + 4.2 * f_ + flap))),
            add(wrist, add(scl(out, 0.8 + 1.0 * f_), scl(upw, -10.2 + 2.2 * f_ + flap * 0.5)))]
    base = add(root, add(scl(out, 0.6), scl(upw, -4.4)))
    return root, wrist, tips, base, out, upw


_SIM = {}


def secondary(kind):
    """simulate the tail and the wing tips through the animation (the loops round and round until they settle; the attack from a
    held idle), and keep their positions at each frame of the sheet"""
    if kind in _SIM: return _SIM[kind]
    ms = FRAME_MS[kind]; n = len(ms); sb = SUB.get(kind, 1)
    timeline = []                                                                   # (kind, phase0, phase1, seconds, record frame or None)
    if kind == 'attack':
        timeline.append(('idle', 0.0, 0.0, 0.6, None))
        for i in range(n): timeline.append(('attack', float(i), float(min(i + 1, n - 1)) if i < n - 1 else float(n - 1), ms[i] / 1000, i))
    else:
        for loop in range(4):                                                         # recorded at every drawn frame (keys and in-betweens)
            for j in range(n * sb): timeline.append((kind, j / sb, (j + 1) / sb, ms[j // sb] / 1000 / sb, j if loop == 3 else None))
    J = pose(timeline[0][1], timeline[0][0])
    # the tail chain
    P = [J['tail0']]
    for k, d in enumerate(tail_rest(J, 0.0, 3.4)): P.append(add(P[-1], scl(d, TAIL_L[k])))
    P = np.array(P); Vt = np.zeros_like(P)
    WT = {o: np.array(wing_rest(J, o)[2]) for o in (-1, 1)}; WV = {o: np.zeros((3, 3)) for o in (-1, 1)}
    rec = {}
    t = 0.0; dt = 1 / 300.0
    w = 3.4 if kind == 'attack' else 2 * math.pi / (sum(ms) / 1000.0)
    for knd, p0, p1, dur, frame in timeline:
        if frame is not None:
            rec[frame] = dict(tail=[list(p) for p in P], tips={o: [list(q) for q in WT[o]] for o in (-1, 1)})
        steps = max(1, int(round(dur / dt)))
        for s_ in range(steps):
            ph = p0 + (p1 - p0) * (s_ + 1) / steps
            if knd != 'attack' and p1 >= n: ph = ph % n
            J = pose(ph, knd); t += dt
            P[0] = J['tail0']
            rest = tail_rest(J, t, w)
            for k in range(1, len(P)):
                tgt = P[k - 1] + np.array(rest[k - 1]) * TAIL_L[k - 1]
                K = TAIL_K[k - 1]; C = 2 * math.sqrt(K) * 0.3
                acc = K * (tgt - P[k]) - C * Vt[k] + np.array([0, -8.0, 0])
                Vt[k] += acc * dt; P[k] += Vt[k] * dt
                dv = P[k] - P[k - 1]; L = np.linalg.norm(dv) or 1.0
                fixed = P[k - 1] + dv / L * TAIL_L[k - 1]
                Vt[k] += (fixed - P[k]) / dt * 0.5; P[k] = fixed
                if P[k][1] < 0.6: P[k][1] = 0.6; Vt[k][1] = max(0.0, Vt[k][1])        # it drags on the ground, never under it
            for o in (-1, 1):
                root, wrist, tips, base, out, upw = wing_rest(J, o)
                wr = np.array(wrist)
                for j in range(3):
                    tg = np.array(tips[j]); K = 260.0; C = 2 * math.sqrt(K) * 0.3
                    acc = K * (tg - WT[o][j]) - C * WV[o][j] + np.array([0, -4.0, 0])
                    WV[o][j] += acc * dt; WT[o][j] += WV[o][j] * dt
                    L0 = np.linalg.norm(tg - wr); dv = WT[o][j] - wr; L = np.linalg.norm(dv) or 1.0
                    WT[o][j] = wr + dv / L * L0
    _SIM[kind] = rec
    return rec


def _path(S, pts, rads, mat, k=0.6):
    """a smooth tapered tube along points (horns, spines): capsules chained, the u parameter running root to tip"""
    ids = []; acc = 0.0
    tot = sum(math.sqrt(dot(sub(pts[i + 1], pts[i]), sub(pts[i + 1], pts[i]))) for i in range(len(pts) - 1)) or 1.0
    for i in range(len(pts) - 1):
        L = math.sqrt(dot(sub(pts[i + 1], pts[i]), sub(pts[i + 1], pts[i])))
        ids.append(S.cap(pts[i], pts[i + 1], rads[i], rads[i + 1], mat, u0=acc / tot, u1=(acc + L) / tot)); acc += L
    S.chain(ids, k)
    return ids


# ---------------------------------------------------------------- the sculpt
def sculpt(theta, fi, kind):
    phase = fi / SUB[kind] if kind in SUB else fi                                 # (fi: the drawn frame; phase: where it falls among the keys)
    V = View(theta, SCALE); J = pose(phase, kind); S = Sculpt(V)
    S.neps = 1.1; S.aos = 0.6
    D = J['D']; sec = secondary(kind)[fi] if (WINGS or TAIL) else None
    sx, up, fw = J['axes']; ax = (sx, up, fw)
    pel, wst, chs, hmp, nck, hd = J['pelvis'], J['waist'], J['chest'], J['hump'], J['neck'], J['head']
    # ---- the trunk: a deep bony ribcage, a hunched back, a pinched starved waist, narrow hips
    t_pel = S.ell(add(pel, [0, 0.4, 0]), (3.2, 2.4, 2.7), SKIN, axes=ax)
    t_wst = S.ell(wst, (2.3, 2.7, 2.0), SKIN, axes=ax)
    t_chs = S.ell(chs, (4.5, 3.8, 3.3), SKIN, axes=ax)
    t_hmp = S.ell(hmp, (4.6, 2.5, 2.7), SKIN, axes=ax)
    t_nck = S.cap(nck, add(hd, scl(fw, -2.0)), 2.0, 1.7, SKIN)
    S.melt([t_chs, t_hmp], 2.0); S.join(t_wst, t_chs, 1.6); S.join(t_wst, t_pel, 1.4); S.join(t_wst, t_hmp, 1.2)
    S.join(t_nck, t_chs, 1.4); S.join(t_nck, t_hmp, 1.6)
    S.ids = dict(chest=t_chs, waist=t_wst, hump=t_hmp, pelvis=t_pel); S.limbs = []
    # jagged spines down the back, biggest between the shoulders
    spines = [(0.0, 1.35, 3.4), (0.28, 1.15, 2.8), (0.52, 0.95, 2.3), (0.76, 0.8, 1.8), (1.0, 0.65, 1.4)]
    for i, (k, r0, L) in enumerate(spines if SPINES else ()):
        b0 = add(lerp(add(hmp, scl(up, 1.6)), add(pel, scl(fw, -1.2)), k), scl(fw, -1.6 - 0.4 * (1 - k)))
        tipd = nrm(add(scl(fw, -1.0), scl(up, 0.9 - 0.3 * k)))
        p1 = add(b0, scl(tipd, L)); p2 = add(p1, add(scl(tipd, L * 0.35), scl(up, -L * 0.18)))
        ids = _path(S, [b0, p1, p2], [r0, r0 * 0.6, 0.25], SPUR, 0.3)
        S.join(ids[0], t_hmp if k < 0.4 else t_wst if k < 0.8 else t_pel, 0.7)
    # ---- arms: high bony shoulders with spurs, long thin sinewy arms, a spur at the elbow, hands of three long hooked talons
    for side in 'LR':
        o = 1 if side == 'L' else -1
        s3, e3, h3, cl = J['sh' + side], J['el' + side], J['hand' + side], J['claw' + side]
        a_sh = S.ell(add(s3, scl(up, 0.4)), (2.5, 2.3, 2.4), SKIN, axes=ax)
        a_up = S.cap(s3, e3, 1.6, 1.15, ARM)                                           # a strong arm, tapering to the wrist
        mid = lerp(e3, h3, 0.38)
        a_fo = S.cap(e3, mid, 1.15, 1.2, ARM)
        S.limbs.append((a_up, 1 if side == 'L' else -1, 0.0)); S.limbs.append((a_fo, 1 if side == 'L' else -1, 1.3))
        a_wr = S.cap(mid, h3, 1.2, 0.8, ARM)
        S.join(a_sh, t_chs, 1.8); S.join(a_sh, t_hmp, 1.6); S.join(a_sh, a_up, 1.1); S.join(a_up, a_fo, 0.8); S.join(a_fo, a_wr, 0.8)
        sp0 = add(s3, add(scl(up, 1.4), scl(sx, o * 0.9)))                        # the shoulder spur, up, out and back: a jag in the outline
        spd = nrm(add(add(scl(up, 1.0), scl(fw, -0.6)), scl(sx, o * 0.75)))
        if SPURS:
            ids = _path(S, [sp0, add(sp0, scl(spd, 2.6)), add(add(sp0, scl(spd, 3.8)), add(scl(fw, -0.5), scl(up, 0.4)))], [0.95, 0.55, 0.3], SPUR, 0.3)
            S.join(ids[0], a_sh, 0.6)
            ed = nrm(sub(e3, lerp(s3, h3, 0.5)))                                     # the elbow spur, pointing out behind the bend
            ids = _path(S, [e3, add(e3, scl(ed, 2.2))], [0.65, 0.06], SPUR, 0.3)
            S.join(ids[0], a_up, 0.5)
        across = nrm(cross(cl, [0, 1, 0])) if abs(cl[1]) < 0.97 else sx
        if dot(across, sx) < 0: across = scl(across, -1)
        dn = nrm(cross(cl, across))
        hc = add(h3, scl(cl, 0.8))
        splay = 1.0 if D['claw'] is not None else 0.5                                  # at rest the fingers hang together; they spread to strike
        a_hd = S.ell(hc, (1.6, 1.15, 1.45), ARM, axes=(across, dn, cl))                 # a narrow palm: the claws are what reads
        S.join(a_hd, a_wr, 1.0)
        for fo in (-1.0, 0.0, 1.0):                                                     # splayed like a rake, so each talon reads
            b0 = add(hc, add(scl(across, fo * (0.75 + 0.3 * splay)), scl(cl, 0.9)))                 # three fingers fanned well apart, each a long pale claw
            k3 = add(b0, add(scl(cl, 1.2), add(scl(across, fo * 1.0 * splay), [0, -0.1, 0])))
            m3 = add(k3, add(add(scl(cl, 1.5 + 0.4 * splay), scl(across, fo * 0.7 * splay)), [0, -0.3, 0]))
            t3 = add(m3, add(scl(cl, 1.1), [0, -0.8, 0]))                             # hooking down at the point
            c1 = S.cap(b0, k3, 0.5, 0.42, ARM)
            c2 = _path(S, [k3, m3, t3], [0.46, 0.38, 0.2], BONE, 0.2)
            S.join(c1, a_hd, 0.6); S.join(c1, c2[0], 0.3)
    # ---- legs: wiry thighs, thin shins bending back at the hock (a spur there), long feet up on the toes, hooked talons
    for side in 'LR':
        o = 1 if side == 'L' else -1
        h_, k_, c_, b_, t_ = (J[n + side] for n in ('hip', 'knee', 'hock', 'ball', 'toe'))
        l_th = S.cap(h_, k_, 2.5, 1.7, SKIN)
        S.limbs.append((l_th, o, 0.7))
        l_sh = S.cap(k_, c_, 1.55, 1.1, SKIN)
        l_ft = S.cap(c_, b_, 1.15, 1.0, SKIN)
        S.join(l_th, t_pel, 1.8); S.join(l_th, l_sh, 1.0); S.join(l_sh, l_ft, 0.8)
        hd_ = nrm(add(sub(c_, lerp(k_, b_, 0.5)), [0, 0.3, 0]))
        if SPURS:
            ids = _path(S, [c_, add(c_, scl(hd_, 1.9))], [0.55, 0.05], SPUR, 0.3)
            S.join(ids[0], l_sh, 0.4)
        fw_ = roty([0, 0, 1], D['yaw'] * 0.3); ac_ = roty([1, 0, 0], D['yaw'] * 0.3)
        for dx in (-1, 0, 1):
            a0 = add(b_, scl(ac_, dx * 0.7)); a1 = add(add(t_, scl(ac_, dx * 1.2)), [0, 0.1, 0]); a2 = add(add(a1, scl(fw_, 0.4)), [0, -0.4, 0])
            ids = _path(S, [a0, a1, a2], [0.5, 0.3, 0.06], SPUR, 0.25)
            S.join(ids[0], l_ft, 0.5)
    # ---- the tail (simulated): a bony whip, a barbed stinger at the end
    if TAIL:
        tp = sec['tail']; rs = [0.95, 0.75, 0.6, 0.5, 0.42, 0.36, 0.32, 0.28]
        tids = [S.cap(tp[i], tp[i + 1], rs[i], rs[i + 1], SKIN) for i in range(len(tp) - 1)]
        S.chain(tids, 0.7); S.join(tids[0], t_pel, 1.2)
        d_ = nrm(sub(tp[-1], tp[-2])); pp = nrm(cross(d_, [0, 1, 0]) if abs(d_[1]) < 0.95 else [1, 0, 0])
        e_ = tp[-1]
        st = _path(S, [e_, add(e_, scl(d_, 1.8)), add(add(e_, scl(d_, 3.2)), [0, 0.5, 0])], [0.55, 0.35, 0.05], BONE, 0.3)
        S.join(st[0], tids[-1], 0.4)
        for o in (-1, 1):                                                               # the barbs, raked back
            bb = add(e_, scl(d_, 1.0))
            S.join(_path(S, [bb, add(add(bb, scl(pp, o * 1.4)), scl(d_, -1.0))], [0.35, 0.05], BONE, 0.2)[0], st[0], 0.3)
    # ---- the head: small, low and forward, cocked; a long skull, a heavy brow, gaunt cheeks, a long toothed jaw; ridged horns
    hs, hu, hf = J['haxes']
    hp = lambda f, u_, s=0.0: add(hd, scl(add(add(scl(hf, f), scl(hu, u_ + 0.25)), scl(hs, s)), HS))       # (the whole head scaled about its joint)
    hr_ = lambda r: tuple(q * HS for q in r) if isinstance(r, tuple) else r * HS
    hax = (hs, hu, hf)
    op = D['open']
    h_sk = S.ell(hp(-0.8, 0.5), hr_((2.6, 2.4, 2.8)), SKIN, axes=hax)                      # the skull: narrow
    h_br = S.ell(hp(1.0, 1.05), hr_((3.0, 0.95, 1.5)), SKIN, axes=hax)                     # the brow: a heavy shelf jutting over the eyes
    h_ck = [S.ell(hp(1.0, -0.3, o * 1.6), hr_((1.0, 1.0, 1.3)), SKIN, axes=hax) for o in (-1, 1)]   # gaunt cheekbones
    h_mz = S.cap(hp(1.0, -0.2), hp(3.4, -0.8), hr_(1.6), hr_(1.2), SKIN)                     # the long upper jaw
    ja = 0.12 + 0.45 * op                                                          # the jaw hangs open
    jd = nrm(add(scl(hf, math.cos(ja)), scl(hu, -math.sin(ja))))
    j0 = hp(-0.2, -1.3)
    h_jw = S.cap(j0, add(j0, scl(jd, 3.2 * HS)), hr_(1.25), hr_(0.9), SKIN)
    S.melt([h_sk, h_br, h_mz] + h_ck, 1.0); S.join(h_jw, h_sk, 0.9); S.join(h_jw, h_ck[0], 0.6); S.join(h_jw, h_ck[1], 0.6)
    S.join(h_sk, t_nck, 1.0)
    S.ids.update(head={h_sk, h_br, h_mz, h_jw, *h_ck}, jaw=h_jw, muzzle=h_mz)
    for o in (-1, 1):
        pts, rads = catmull([hp(*q) for q in ((0.3, 1.3, o * 1.7), (-0.3, 2.0, o * 3.4), (-1.0, 2.9, o * 4.6), (-1.5, 4.2, o * 5.2),
                                              (-1.4, 5.7, o * 5.2), (-0.6, 7.0, o * 4.6), (0.7, 7.9, o * 3.8))],
                            [1.1, 1.05, 0.98, 0.9, 0.78, 0.62, 0.34], 2)                                 # thick at the root: bull horns, bold in the outline                                    # out wide, then up, the points hooking in
        ids = _path(S, pts, rads, HORN, 0.5)
        S.join(ids[0], h_sk, 0.7); S.join(ids[0], h_br, 0.7)
        for k_, L in (((5, 1.3), (8, 1.1)) if SPURS else ()):                           # jagged spurs off the outer curve
            q = pts[k_]; dd = nrm(sub(pts[k_ + 1], pts[k_]))
            sd = nrm(add(add(scl(hu, 1.0), scl(hs, o * 0.6)), scl(dd, -0.3)))
            S.join(_path(S, [q, add(q, scl(sd, L))], [0.5, 0.25], HORN, 0.2)[0], ids[k_], 0.3)
    # ---- the wings: the arm bone and three fingers (their tips simulated) ending in hooks, the membrane torn to rags between them
    for o in ((-1, 1) if WINGS else ()):
        root, wrist, _, base, out, upw = wing_rest(J, o)
        f1, f2, f3 = sec['tips'][o]
        fo_ = max(0.0, D['flare'] - 0.3) / 0.7                                       # how far the wing is open
        def rag(a, b, inward, depth):
            """a torn edge from a to b: pulled in toward the wrist, notched deep"""
            pts = []
            n_ = len(depth)
            for i in range(1, n_ + 1):
                t = i / (n_ + 1)
                pts.append(lerp(lerp(a, b, t), wrist, inward + depth[i - 1]))
            return pts
        mem = [base, root, wrist, f1] + rag(f1, f2, 0.04, (0.3, 0.04, 0.34, 0.08)) + [f2] + rag(f2, f3, 0.03, (0.32, 0.04, 0.26)) + [f3] + \
              rag(f3, base, 0.0, (0.18, 0.0, 0.22))                                  # (from the base: the panel's plane is taken from its first three points)
        S.poly(mem, WING, shade=lambda x, y, z, back: 0.0)
        b1 = S.cap(root, wrist, 0.85, 0.6, WBONE)
        S.join(b1, t_hmp, 1.0)
        for j, f_ in enumerate((f1, f2, f3)):                                       # the fingers run on past the rags, to hooked points
            fd = nrm(sub(f_, wrist)); e_ = add(f_, scl(fd, (1.6 - 0.3 * j) * fo_))
            fb = S.cap(wrist, e_, 0.5, 0.25, WBONE)
            S.join(fb, b1, 0.4)
            if fo_ > 0.3: S.join(_path(S, [e_, add(add(e_, scl(fd, 0.9)), scl(out, 0.7))], [0.3, 0.05], SPUR, 0.2)[0], fb, 0.2)
        S.join(_path(S, [wrist, add(wrist, add(scl(upw, 1.6), scl(out, -0.3))), add(wrist, add(scl(upw, 2.2), scl(out, -1.1)))], [0.6, 0.4, 0.2], SPUR, 0.3)[0], b1, 0.4)
    # ---- decals: ribs through the hide, molten cracks, coals for eyes deep in black sockets, the long toothed maw
    glow = D['glow']

    def ribs_dcl(F, key):
        """the ribs: three grooves a side curving down round the ribcage from the breastbone, in the hide's own darker tones"""
        chest_id = S.ids['chest']
        dark = {(SKIN.t[1]): SKIN.t[0], (SKIN.t[2]): SKIN.t[1], (SKIN.t[3]): SKIN.t[2], (SKIN.t[0]): SKIN.line}
        hk = {(c[0] << 16) | (c[1] << 8) | c[2]: d_ for c, d_ in dark.items()}
        for o in (-1, 1):
            for r in range(3):
                pts = [(o * (0.9 + 0.2 * r), 0.9 - 1.35 * r), (o * 2.3, 0.6 - 1.45 * r), (o * 3.5, 0.0 - 1.5 * r), (o * 4.2, -0.8 - 1.4 * r)]
                scr = []
                for a_, b_ in pts:
                    q3 = add(add(chs, scl(sx, a_)), scl(up, b_))
                    outd = nrm(add(scl(fw, 1.0), scl(sx, a_ * 0.25)))
                    sp = onsurf(F, q3, outd, reach=6)
                    scr.append(visible(F, sp, FX, FY, tol=1.0, mats=(SKIN,)) if sp else None)
                for i in range(len(scr) - 1):
                    a, b2 = scr[i], scr[i + 1]
                    if a is None or b2 is None: continue
                    n_ = max(abs(b2[0] - a[0]), abs(b2[1] - a[1]), 1)
                    for j in range(n_ + 1):
                        x = int(round(a[0] + (b2[0] - a[0]) * j / n_)); y = int(round(a[1] + (b2[1] - a[1]) * j / n_))
                        if 0 <= y < H and 0 <= x < W and key[y, x] in hk and F.pid[y, x] in (chest_id, S.ids['waist']):
                            key[y, x] = (lambda c: (c[0] << 16) | (c[1] << 8) | c[2])(hk[key[y, x]])

    def face_dcl(F, key):
        if dot(V.n(hf), [0, 0.45, 0.9]) < -0.3: return
        head = S.ids['head']
        for o in (-1, 1):
            sp = onsurf(F, hp(1.9, 0.3, o * 0.95), add(add(scl(hf, 0.85), scl(hs, o * 0.3)), scl(hu, -0.1)), reach=6)
            if sp is None: continue
            q = visible(F, sp, FX, FY, tol=1.2, mats=(SKIN,))
            if q is None or F.pid[q[1], q[0]] not in head: continue
            x, y = q
            inner = -1 if V.n(hs)[0] * o > 0 else 1                                    # toward the middle of the face, on screen
            for dx, dy in ((0, -1), (inner, -1), (inner, 0), (-inner, -2), (-inner, 0), (0, 1), (-inner, 1)):   # a black socket under a V brow
                if 0 <= y + dy < H and 0 <= x + dx < W and key[y + dy, x + dx] >= 0: put(key, x + dx, y + dy, SKIN.line)
            put(key, x, y, EYEW); put(key, x - inner, y, EYEW); put(key, x - inner, y - 1, EYE); put(key, x - 2 * inner, y - 1, EYE)   # a coal, slanted: the outer end raised
            if 0 <= y + 1 < H and key[y + 1, x - inner] >= 0: put(key, x - inner, y + 1, EMBER)   # its glow under it
        q = None
        cam = [-0.9 * V.s, 0.45, 0.9 * V.c]                                            # toward the viewer, in his coordinates
        for mp in (hp(3.3, -1.25), hp(3.0, -1.0), hp(2.6, -0.85)):                     # (in profile the lowest one can fall off the edge)
            sp = onsurf(F, mp, nrm(add(scl(hf, 0.7), add(scl(cam, 0.7), scl(hu, -0.15)))), reach=6)
            q = visible(F, sp, FX, FY, tol=1.2, mats=(SKIN,)) if sp else None
            if q is not None and F.pid[q[1], q[0]] in head: break
            q = None
        if q is None: return
        x, y = q
        ws = max(1, int(round(abs(V.n(hs)[0]) * 2.2)))
        side = abs(V.n(hs)[0]) < 0.5                                                   # seen from the side: the jaw's line runs across
        if op > 0.8:                                                                   # gaping: a furnace inside, teeth top and bottom, long fangs
            rows = 4
            for dy in range(rows):
                for dx in range(-ws, ws + 1):
                    put(key, x + dx, y + dy, FIRE2 if (abs(dx) < ws and dy in (1, 2)) else FIRE if abs(dx) < ws else MAW)
            for dx in range(-ws, ws + 1):
                if (dx + ws) % 2 == 0: put(key, x + dx, y, TOOTH)
                if (dx + ws) % 2 == 1: put(key, x + dx, y + rows - 1, TOOTH)
            for dx in (-ws, ws):
                put(key, x + dx, y + 1, TOOTH)
            if side:
                d_ = 1 if V.n(hf)[0] > 0 else -1
                for k in range(3): put(key, x + d_ * (ws + 1) - d_ * k, y + 1 + k // 2, MAW)
        else:                                                                          # closed: a hot seam, teeth along it, fangs hanging over the lip
            for dx in range(-ws, ws + 1):
                put(key, x + dx, y, FIRE if abs(dx) < ws else MAW)
                if (dx + ws) % 2 == 1 and abs(dx) < ws: put(key, x + dx, y + 1, TOOTH)
            for dx in (-ws, ws):
                put(key, x + dx, y + 1, TOOTH); put(key, x + dx, y + 2, TOOTH)
    S.decals.append(face_dcl)

    def cracks_dcl(F, key):
        lava(F, key, J, V, [S.ids[k] for k in ('chest', 'waist', 'hump', 'pelvis')], glow, S.limbs)
    S.decals.insert(0, cracks_dcl)
    S.decals.insert(0, ribs_dcl)
    return S, J, V


SKINK = [(c[0] << 16) | (c[1] << 8) | c[2] for c in SKIN.t + ARM.t]           # (the cracks run down the arms too)


def body_local(F, ys, xs, J, V):
    """the rig point under each pixel, in the trunk's own frame (so the cracks stay put on him as he moves)"""
    X = xs - FX; Y = ys - FY; dep = F.depth[ys, xs]; Z = (dep + 0.05 * Y) / 1.025
    k = V.k; x, y, z = X / k, (0.5 * Z - Y) / k, Z / k
    P = np.stack([x * V.c - z * V.s, y, x * V.s + z * V.c], 1) - np.array(J['pelvis'])
    D = J['D']
    cy, sy_ = math.cos(D['yaw']), math.sin(D['yaw']); cz, sz = math.cos(D['roll']), math.sin(D['roll']); cx, sx_ = math.cos(D['lean']), math.sin(D['lean'])
    Ry = np.array([[cy, 0, sy_], [0, 1, 0], [-sy_, 0, cy]]); Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]); Rx = np.array([[1, 0, 0], [0, cx, -sx_], [0, sx_, cx]])
    T = Ry @ Rz @ Rx
    return P @ T                                                                   # = T^-1 p for each row


# the molten fissures across the trunk, as polylines on it: (angle round the trunk in radians from the middle of the back (or of
# the front), height up the trunk in rig units). R turns the angle into rig units on the surface.
FISSURE_R = 3.8
FISSURES_BACK = [[(0.05, 1.2), (-0.1, 3.2), (0.08, 5.2), (-0.08, 7.2), (0.1, 9.2), (-0.02, 11.4)],       # down the spine
                 [(0.08, 7.0), (0.45, 6.3), (0.85, 6.8), (1.3, 5.8), (1.55, 6.1)],
                 [(-0.06, 4.9), (-0.45, 4.3), (-0.85, 3.0), (-1.3, 3.3)],
                 [(0.04, 9.6), (-0.4, 10.3), (-0.85, 9.9), (-1.1, 10.4)],
                 [(0.06, 2.8), (0.5, 2.3), (0.8, 1.2)]]
FISSURES_FRONT = [[(-0.06, 9.4), (0.08, 7.9), (-0.06, 6.4), (0.1, 4.9), (-0.02, 3.2), (0.08, 1.8)],     # down the breastbone
                  [(0.06, 7.2), (0.45, 6.7), (0.9, 7.0), (1.35, 6.2), (1.7, 6.5)],
                  [(-0.04, 5.6), (-0.5, 5.1), (-0.95, 5.4), (-1.45, 4.6)],
                  [(0.1, 3.6), (0.55, 3.1), (0.9, 2.2)]]


def _seg_dist(P, pts):
    """distance from each 2D point to a polyline"""
    d = np.full(len(P), 1e9)
    for (ax_, ay_), (bx_, by_) in zip(pts, pts[1:]):
        a = np.array([ax_ * FISSURE_R, ay_]); b = np.array([bx_ * FISSURE_R, by_]); ab = b - a
        t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        d = np.minimum(d, np.linalg.norm(P - (a + t[:, None] * ab), axis=1))
    return d


def lava(F, key, J, V, pids, glow, limbs=()):
    """molten light in fissures split through the charred hide: down the spine and the breastbone, branching round the ribs; a
    hotter core along the middle, the hide beside them smouldering. glow (0..1) brightens it (the breath; the strike)."""
    sel = np.isin(F.pid, pids) & np.isin(key, SKINK)
    ys, xs = np.nonzero(sel)
    if not len(ys): return
    bl = body_local(F, ys, xs, J, V)
    ab = np.arctan2(bl[:, 0], -(bl[:, 2] + 0.3)); af = np.arctan2(bl[:, 0], bl[:, 2] - 0.6)
    d = np.full(len(ys), 1e9)
    back = np.abs(ab) < 1.9; front = ~back
    Pb = np.stack([ab * FISSURE_R, bl[:, 1]], 1); Pf = np.stack([af * FISSURE_R, bl[:, 1]], 1)
    for f in FISSURES_BACK: d = np.where(back, np.minimum(d, _seg_dist(Pb, f)), d)
    for f in FISSURES_FRONT: d = np.where(front, np.minimum(d, _seg_dist(Pf, f)), d)
    on = d < 0.5
    core = on & (d < 0.2) & (glow > 0.45)
    crack = np.zeros(key.shape, bool); crack[ys[on], xs[on]] = True
    hotm = np.zeros(key.shape, bool); hotm[ys[core], xs[core]] = True
    # and a fissure running down the outer side of each upper arm, forearm and thigh, zigzagging
    G = F.G; pos = {int(c): k for k, c in enumerate(G['ci'])}
    fwv = np.array(V.n(J['axes'][2]))
    for pid, o, ph in limbs:
        sel = (F.pid == pid) & np.isin(key, SKINK)
        ly, lx = np.nonzero(sel)
        if not len(ly) or pid not in pos: continue
        k = pos[pid]; A = G['A'][k]; BA = G['BA'][k]; L = math.sqrt(G['BB'][k])
        Y = ly - FY; Z = (F.depth[ly, lx] + 0.05 * Y) / 1.025
        Q = np.stack([lx - FX, 0.5 * Z - Y, Z], 1)
        t = np.clip(((Q - A) @ BA) / G['BB'][k], 0, 1)
        r = Q - A - t[:, None] * BA
        ax_ = BA / L; ref = fwv - ax_ * (fwv @ ax_); ref /= (np.linalg.norm(ref) or 1.0); oth = np.cross(ax_, ref)
        ang = np.arctan2(r @ oth, r @ ref)
        tgt = o * 0.8 + 0.4 * np.sin(t * 7.0 + ph)                                # down the front-outer side, zigzagging
        da = np.abs((ang - tgt + np.pi) % (2 * np.pi) - np.pi) * np.linalg.norm(r, axis=1) / V.k
        m = (da < 0.42) & (t > 0.12) & (t < 0.9)
        crack[ly[m], lx[m]] = True
        hotm[ly[m & (da < 0.16) & (glow > 0.45)], lx[m & (da < 0.16) & (glow > 0.45)]] = True
    # no lone specks: a crack pixel needs a crack neighbour (eight round)
    pc = np.pad(crack, 1)
    nb = sum(pc[1 + dy:1 + dy + H, 1 + dx:1 + dx + W] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy)
    crack &= nb > 0
    hk = lambda c: (c[0] << 16) | (c[1] << 8) | c[2]
    if glow > 0.25:                                                                # the hide beside a crack smoulders
        pc = np.pad(crack, 1)
        near = (pc[1:-1, :-2] | pc[1:-1, 2:] | pc[:-2, 1:-1] | pc[2:, 1:-1]) & ~crack & np.isin(key, SKINK[1:])
        key[near] = hk(EMBER)
    key[crack] = hk(CRACK)
    key[crack & hotm] = hk(FIRE2 if glow > 0.9 else CRACK2)


def swipe(J, V, phase):
    """the slash's crescent: a solid band swept by the three talons from the rear-up to this frame, white-hot at its head, orange
    in its body, dark red at the tail, with 2x2 embers thrown off ahead"""
    if phase not in (3, 4): return None, True
    F = FxBuf(W, H, FX, FY)
    p0 = 1.5 if phase == 3 else 2.5
    samples = []; zs = []
    for i in range(15):
        t = i / 14
        Jt = pose(p0 + (phase - p0) * t, 'attack')
        h, cl = Jt['handR'], Jt['clawR']
        acr = nrm(cross(cl, [0, 1, 0]) if abs(cl[1]) < 0.97 else [1, 0, 0])
        tip = add(h, scl(cl, 5.6)); inn = add(h, scl(cl, 5.6 - (2.0 + 6.0 * t ** 1.2)))
        samples.append((t, [(add(tip, scl(acr, f * 2.0)), add(inn, scl(acr, f * 1.4))) for f in (-1, 1)]))
        if i == 10: zs.append(V.depth(tip))
    P = V.p
    fx_crescent(F, P, samples, SWIPE, core_from=0.66)
    a, b = P(samples[-1][1][0][0]), P(samples[-4][1][0][0]); dx, dy = a[0] - b[0], a[1] - b[1]; L = math.hypot(dx, dy) or 1
    for j, (f, side) in enumerate(((0.6, 2), (1.2, -2), (1.8, 1)) if phase == 3 else ((0.4, -2), (1.0, 2))):
        fx_spark(F, a[0] + dx / L * 3 * f + (-dy / L) * side, a[1] + dy / L * 3 * f + (dx / L) * side, FIRE2 if j == 0 else FIRE, FIRE if j == 0 else None)
    return F.image(lambda c: 255), sum(zs) / len(zs) > V.depth(J['chest'])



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


def paint(theta, phase, kind):
    S, J, V = sculpt(theta, phase, kind)
    F = render(S, W, H, FX, FY)
    body = seal(finish(F, edge=2.4, minbit=4, slits=2))
    if kind != 'attack' or not BAKE_SWIPE: return body
    sw, front = swipe(J, V, phase)
    if sw is None: return body
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    if not front: im.alpha_composite(sw)
    im.alpha_composite(body)
    if front: im.alpha_composite(sw)
    return im


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']
COLS = [('idle', i) for i in range(8)] + [('walk', i) for i in range(12)] + [('attack', i) for i in range(12)]
ANIMS = {'idle': {'from': 0, 'frames': 8, 'ms': 130}, 'walk': {'from': 8, 'frames': 12, 'ms': 70}, 'attack': {'from': 20, 'frames': 12, 'ms': [55, 55, 90, 90, 35, 35, 30, 30, 55, 55, 80, 80], 'sub': 2}}   # (sub: drawn frames per key; the game's phases are keys)


def claw_path():
    """the striking claw's talon tip through the attack, for the game to draw the slash from: per direction, every quarter
    phase from 0 to 5, [x, g, h, front] in pixels from the feet: x across the screen, g down the screen on the ground (toward
    the viewer), h the height above the ground (so on screen the tip is at x, g - h), front 1 when it is nearer the viewer
    than the chest (draw the slash over the body) else 0"""
    out = {}
    for d in ROWS:
        V = View(math.radians(DIRS[d]), SCALE); pts = []
        for i in range(21):
            J = pose(i * 0.25, 'attack')
            tip = add(J['handR'], scl(J['clawR'], 5.6)); a = V.w(tip)
            pts.append([round(a[0], 1), round(0.5 * a[2], 1), round(a[1], 1), 1 if V.depth(tip) > V.depth(J['chest']) else 0])
        out[d] = pts
    return out


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 12.0) ** 2 + ((y + 0.5 - FY - 0.5) / 3.2) ** 2
            if d <= 1: p[x, y] = (20, 12, 18, 120 if d < 0.5 else 75)
    return im


def _job(a):
    d, k, i = a
    return (d, k, i), paint(math.radians(DIRS[d]), i, k)


if __name__ == '__main__':
    jobs = [(d, k, i) for d in ROWS for k, i in COLS]
    try:
        from multiprocessing import Pool
        with Pool(4) as pool: F = dict(pool.map(_job, jobs, chunksize=4))
    except Exception:
        F = dict(_job(j) for j in jobs)
    sheet = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    for r, d in enumerate(ROWS):
        for c, (k, i) in enumerate(COLS): sheet.paste(F[(d, k, i)], (c * W, r * H))
    sheet.save(os.path.join(HERE, 'demon_sheet.png'))
    sh = shadow_img(); sh.save(os.path.join(HERE, 'demon_shadow.png'))
    json.dump({'image': 'demon_sheet.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS,
               'columns': ['idle %d' % (i + 1) for i in range(8)] + ['walk %d' % (i + 1) for i in range(12)] + ['attack %d' % (i + 1) for i in range(12)],
               'animations': ANIMS, 'shadow': 'demon_shadow.png', 'strike': {'animation': 'attack', 'frame': 6, 'key': 3, 'column': ANIMS['attack']['from'] + 6},
               'claw_path': {'step': 0.25, 'rows': claw_path(), 'fields': ['x', 'g', 'h', 'front']},
               'notes': ['every direction is the figure turned, not mirrored', 'demon_shadow.png goes under every frame',
                         'the slash lands on attack 7 (index 6, key 3)' + ('; its claw crescent is baked into attack 4 and 5' if BAKE_SWIPE else
                         '; the sheet has no baked slash: the game draws it along claw_path (the talon tip every quarter phase)')]},
              open(os.path.join(HERE, 'demon_sheet.json'), 'w'), indent=1)
    Z = 3
    G = ground(8 * 60 + 8, 70, 9, dark=False).resize(((8 * 60 + 8) * Z, 70 * Z), Image.NEAREST)
    shz = sh.resize((W * Z, H * Z), Image.NEAREST)
    seq = [('walk', t % 12, 70) for t in range(24)] + [('attack', i, ANIMS['attack']['ms'][i]) for i in range(12)] * 2 + [('idle', t % 8, 130) for t in range(16)]
    frames, ms = [], []
    for k, i, d_ms in seq:
        f = G.copy()
        for j, d in enumerate(ROWS):
            f.alpha_composite(shz, ((j * 60 - 2) * Z, 4 * Z)); f.alpha_composite(F[(d, k, i)].resize((W * Z, H * Z), Image.NEAREST), ((j * 60 - 2) * Z, 4 * Z))
        frames.append(f); ms.append(d_ms)
    pal = [f.convert('P', palette=Image.ADAPTIVE, colors=128) for f in frames]
    pal[0].save(os.path.join(HERE, 'preview_demon_8dir.gif'), save_all=True, append_images=pal[1:], duration=ms, loop=0, disposal=2)
    print('written demon')
