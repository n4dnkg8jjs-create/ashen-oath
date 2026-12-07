"""The shopkeeper: a lean, wary trader in worn leather under a heavy travel cloak, for a top-down pixel-art game. He stands in
a nook of the safe room and turns toward the knight; his face is lost in the shadow of his hood.

Run:  python3 make_keeper.py [preview.png]     (needs make_boss.py and make_demon.py beside it, for the sculptor and the
                                                 clean-up; Pillow and numpy. Under a minute on four cores.)
      Writes keeper_sheet.png, keeper_shadow.png and keeper_sheet.json into ../sprites/npc/keeper/.

The figure: a long-legged, narrow-shouldered man, a little hunched, in a leather jerkin with a belt of pouches and a strap across
the chest to a satchel on his left hip; dark breeches, boots to mid-calf. Over it all a heavy wool travel cloak hangs from a short
shoulder mantle in long folds to the calf, worn open in front, the hem ragged. The hood is deep: inside its lip there is only
shadow, and below it the lower jaw shows, unshaven. Now and then two small eyes catch the light in the dark.

Animations (8 directions, every one the figure turned, never mirrored):
  idle   12  breathing, his weight shifting from foot to foot, a coin rolled over the knuckles and flipped once
  talk    8  the head bobbing as he speaks, the jaw working, his left hand out palm up
  beckon  8  the right hand raised, curling twice toward himself: come in, come in
  glance  8  a nervous look away over his right shoulder, the eyes showing as the head turns, and back
  nod     6  a slow nod, a hand to his chest (on a sale)
  flinch  5  struck: he recoils, ducks, the arms up before his face

Built like the demon and the gullet (see make_boss.py): a 3D rig posed every frame, round shapes melted into one surface,
ray-marched to pixels, three flat tones per material lit from the upper left, one near-black outline round the figure. The
cloak is a curtain of long tapered folds melted together, so it falls in real ridges. The eyes and the coin are decals laid on
after the clean-up.

Frames 64 x 64, feet on row 56 at column 32.
"""
import math, os, sys, json
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, put, ik, v, add, sub, scl, nrm, dot, lerp,
                       roty, rotx, INK, catmull)
from make_demon import seal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'npc', 'keeper'))
W = H = int(os.environ.get("KW", "64"))
FX, FY = W // 2, W * 7 // 8
SCALE = float(os.environ.get("KSCALE", "1.2"))

# materials: warm leathers (the shadows lean violet), a dusty brown-grey wool cloak, dark breeches, the face's shadow
LEATHER = Mat(0x2a1a1e, 0x5a3626, 0x8c5a36, hi=0xb47c4a, line=0x180d10, cuts=(0.05, 0.5, 0.93), ao=0.3)
STRAP = Mat(0x1e1216, 0x3a2219, 0x62402a, line=0x120a0c, cuts=(0.0, 0.45, 9), ao=0.2)
SATCHEL = Mat(0x33221e, 0x6a4a30, 0x9a7448, line=0x1c1210, cuts=(0.0, 0.5, 9), ao=0.25)
CLOAK = Mat(0x1a1b22, 0x363a38, 0x5a6058, hi=0x7c8274, line=0x0e0f14, rim=0x8e9688, cuts=(0.02, 0.46, 0.95), ao=0.35, rimcut=0.42)
CLOTH = Mat(0x17141c, 0x2a2530, 0x413a44, line=0x0e0b11, cuts=(0.05, 0.5, 9), ao=0.3)
SLEEVE = Mat(0x241c22, 0x43342e, 0x66523e, line=0x140e12, cuts=(0.05, 0.5, 9), ao=0.25)
BOOT = Mat(0x18101a, 0x30201e, 0x4e3428, line=0x0e080c, cuts=(0.05, 0.5, 9), ao=0.25)
GLOVE = Mat(0x3a2420, 0x74503a, 0xa47a56, line=0x1e1012, cuts=(-0.1, 0.4, 9), ao=0.1)
SKIN = Mat(0x4a2c2c, 0x82543e, 0xa8745a, line=0x2a1618, cuts=(0.1, 0.55, 9), ao=0.1)
SHADE = Mat(0x0f0c13, 0x141018, 0x19141d, line=0x0f0c13, cuts=(-0.2, 0.55, 9), ao=0.0)
BRASS = Mat(0x4a3416, 0x8e6a2a, 0xd0a848, line=0x2a1c0c, cuts=(0.0, 0.45, 9), ao=0.1)
STUBBLE = (52, 34, 34)
EYE_DIM, EYE_LIT = (120, 96, 70), (206, 178, 120)
COIN = ((150, 104, 40), (226, 184, 80), (255, 236, 170))

# ---------------------------------------------------------------- the animations
COLS = [('idle', i) for i in range(12)] + [('talk', i) for i in range(8)] + [('beckon', i) for i in range(8)] + \
       [('glance', i) for i in range(8)] + [('nod', i) for i in range(6)] + [('flinch', i) for i in range(5)]
ANIMS = {}
_c = 0
for _k, _n, _ms in (('idle', 12, 160), ('talk', 8, 115), ('beckon', 8, [120, 110, 110, 120, 110, 120, 110, 150]),
                    ('glance', 8, [120, 110, 150, 260, 220, 140, 120, 140]), ('nod', 6, [100, 120, 200, 140, 120, 140]),
                    ('flinch', 5, [50, 70, 110, 150, 200])):
    ANIMS[_k] = {'from': _c, 'frames': _n, 'ms': _ms, 'loop': _k in ('idle', 'talk')}; _c += _n

R_COIN = (-1.5, 15.4, 3.4)          # the right hand at rest: before his belly, the coin on its knuckles
L_BELT = (3.3, 13.3, 2.4)           # the left hand at rest: the thumb hooked in his belt by the satchel


def drivers(kind, i):
    d = dict(breath=0.0, shift=0.0, hyaw=0.0, hpitch=0.06, htilt=0.0, lean=0.12, back=0.0, duck=0.0, jaw=0.0, eyes=0, sway=0.0,
             hR=R_COIN, hL=L_BELT, coin=('rest', 0), twist=0.0, curl=0.0)
    if kind == 'idle':
        ph = i / 12 * 2 * math.pi; br = (1 - math.cos(ph)) / 2
        d.update(breath=br, shift=0.45 * math.sin(ph), sway=0.35 * math.sin(ph + 0.6), hpitch=0.06 + 0.04 * br)
        # the coin: on the knuckles, rolled, flipped up and caught
        cs = [('rest', 0), ('rest', 0), ('rest', 1), ('rest', 2), ('rest', 1), ('flip', 1), ('flip', 2), ('flip', 3), ('flip', 2),
              ('flip', 1), ('rest', 0), ('rest', 0)][i]
        hr = list(R_COIN)
        if cs[0] == 'flip': hr[1] += [0, 0.5, 0.9, 1.0, 0.7, 0.3][cs[1]]
        d.update(coin=cs, hR=tuple(hr))
        if i in (2, 3): d['eyes'] = 1                                         # a glint as he looks up from the coin
        if i in (6, 7, 8): d['hpitch'] = 0.18                                 # watching it fall
    elif kind == 'talk':
        ph = i / 8 * 2 * math.pi
        d.update(jaw=[0.1, 0.8, 0.3, 1.0, 0.2, 0.7, 0.0, 0.5][i], hpitch=0.16 + 0.07 * math.sin(2 * ph), htilt=0.08 * math.sin(ph),
                 hyaw=0.06 * math.sin(ph), breath=0.5 + 0.3 * math.sin(ph), sway=0.2 * math.sin(ph),
                 eyes=1 if i in (1, 2, 5) else 0)
        g = 0.5 - 0.5 * math.cos(ph)                                          # the open hand rising and falling as he talks
        d['hL'] = (4.6 + 0.6 * g, 16.4 + 2.2 * g, 5.4 + 0.9 * g)
        d['twist'] = 0.06 * math.sin(ph)
    elif kind == 'beckon':
        rise = [0.4, 0.85, 1, 1, 1, 1, 1, 0.6][i]; cu = [0, 0, 0, 1, 0, 1, 0, 0][i]
        hr = lerp(list(R_COIN), [-4.0, 22.4, 5.4], rise)
        if cu: hr = add(hr, [0.6, -0.6, -1.6])
        d.update(hR=tuple(hr), curl=cu, hpitch=0.1, htilt=-0.12 * rise, eyes=1 if i in (2, 3, 4) else 0, jaw=0.25 * rise,
                 twist=-0.12 * rise, coin=('none', 0))
    elif kind == 'glance':
        t = [0.0, 0.45, 0.85, 1.0, 1.0, 0.8, 0.4, 0.1][i]
        d.update(hyaw=-1.15 * t, hpitch=0.12 + 0.12 * t, twist=-0.18 * t, eyes=2 if 0.3 < t < 0.95 else (1 if t >= 0.95 else 0),
                 shift=-0.4 * t, hR=tuple(lerp(list(R_COIN), [-1.2, 17.4, 3.3], t)), coin=('rest', 0), sway=-0.3 * t)
    elif kind == 'nod':
        d.update(hpitch=[0.22, 0.46, 0.62, 0.48, 0.3, 0.2][i], lean=0.12 + 0.07 * [0, 1, 1.4, 1, 0.5, 0][i], eyes=1 if i in (0, 4, 5) else 0)
        t = [0.5, 1, 1, 1, 0.8, 0.4][i]
        d['hL'] = tuple(lerp(list(L_BELT), [1.4, 18.6, 3.3], t))
    elif kind == 'flinch':
        k = [1.0, 1.0, 0.8, 0.5, 0.2][i]
        d.update(back=-1.3 * k, duck=1.3 * k, lean=0.12 + 0.25 * k, hpitch=0.2 + 0.4 * k, hyaw=0.35 * k, twist=0.2 * k,
                 hR=tuple(lerp(list(R_COIN), [-1.0, 22.0, 4.6], k)), hL=tuple(lerp(list(L_BELT), [1.6, 21.0, 4.2], k)),
                 coin=('none', 0), sway=-0.6 * k)
    return d


# ---------------------------------------------------------------- the sculpt
def sculpt(theta, kind, i):
    D = drivers(kind, i)
    V = View(theta, SCALE); S = Sculpt(V); S.neps = 0.9; S.aos = 0.5
    sh, duck, back = D['shift'], D['duck'], D['back']
    pelvis = v(0.45 * sh, 12.4 - 0.55 * duck, back * 0.5)
    lean, tw = D['lean'], D['twist']
    br = D['breath']

    def Tb(p):                                                       # a point on the upper body: twisted, leaned forward from the pelvis
        q = add(pelvis, p); q = roty(q, tw, pelvis); return rotx(q, lean, pelvis)
    ax_b = tuple(nrm(sub(Tb(a), Tb([0, 0, 0]))) for a in ([1, 0, 0], [0, 1, 0], [0, 0, 1]))
    neck = [0, 10.9, 0.1]                                            # (upper-body local, above the pelvis)

    def Th(p):                                                       # a point on the head: turned and bowed about the neck
        q = sub(p, [0, 12.4, 0])                                     # p is given in standing heights: make it pelvis-local
        q = roty(q, D['hyaw'], neck)
        c, s_ = math.cos(D['htilt']), math.sin(D['htilt'])           # tilt (roll) about z through the neck
        x, y = q[0] - neck[0], q[1] - neck[1]; q = [neck[0] + x * c - y * s_, neck[1] + x * s_ + y * c, q[2]]
        q = rotx(q, D['hpitch'], neck)
        return Tb(q)
    ax_h = tuple(nrm(sub(Th(a), Th([0, 0, 0]))) for a in ([1, 0, 0], [0, 1, 0], [0, 0, 1]))
    B = lambda p: Tb(sub(p, [0, 12.4, 0]))                           # a point on the upper body, given in standing heights
    ids = {}
    # ---- the trunk: a lean chest in the jerkin, a narrow waist, the hips
    ids['chest'] = S.ell(B([0, 18.6, 0.2]), (3.6 + 0.15 * br, 3.3, 2.35 + 0.2 * br), LEATHER, axes=ax_b)
    ids['waist'] = S.ell(B([0, 15.2, 0.1]), (2.9, 2.6, 2.05), LEATHER, axes=ax_b)
    ids['hips'] = S.ell(add(pelvis, [0, 0.2, 0]), (3.0, 1.9, 2.15), CLOTH)
    S.melt([ids['chest'], ids['waist']], 1.6); S.join(ids['waist'], ids['hips'], 1.2)
    ids['neck'] = S.cap(B([0, 21.2, 0.0]), Th([0, 24.0, 0.6]), 1.3, 1.1, SKIN)
    S.join(ids['neck'], ids['chest'], 0.8)
    # the belt, its buckle and pouches
    ids['belt'] = S.ell(B([0, 13.3, 0.15]), (3.25, 0.7, 2.35), STRAP, axes=ax_b)
    S.ell(B([0.3, 13.3, 2.45]), (0.75, 0.6, 0.35), BRASS, axes=ax_b)
    for (px, py, pz, r) in ((-2.3, 12.3, 1.9, (1.0, 1.15, 0.75)), (-3.1, 12.6, 0.4, (0.8, 1.0, 0.9)), (1.6, 12.4, 2.1, (0.75, 0.9, 0.6))):
        k = S.ell(B([px, py, pz]), r, SATCHEL if px < 0 else STRAP, axes=ax_b); S.join(k, ids['belt'], 0.3)
    # the strap across his chest from the right shoulder to the satchel on his left hip
    pts = [B([-3.4, 21.0, 0.9]), B([-1.2, 18.6, 2.55]), B([1.4, 16.0, 2.45]), B([3.0, 13.6, 2.2])]
    pp, rr = catmull(pts, [0.5] * 4, 2)
    prev = None
    for a, b in zip(pp, pp[1:]):
        k = S.cap(a, b, 0.5, 0.5, STRAP); S.join(k, prev, 0.2); prev = k
    ids['satchel'] = S.ell(B([3.4, 11.6, 2.0]), (1.7, 1.9, 1.15), SATCHEL, axes=ax_b)
    ids['flap'] = S.ell(B([3.4, 12.5, 2.3]), (1.75, 0.9, 1.1), STRAP, axes=ax_b)
    # ---- the legs: dark breeches, boots to mid-calf; the weight on one leg, the other knee easy
    for o in (-1, 1):
        hip = add(pelvis, [o * 1.6, -0.6, 0])
        load = 0.5 + 0.5 * sh * o                                    # 1: this leg takes his weight
        foot = v(o * 2.0, 0.9, 0.2 + 0.5 * (1 - load) + back * 0.3)
        knee, foot = ik(hip, foot, 6.0, 5.6, [0, 0, 1])
        th = S.cap(hip, knee, 1.55, 1.15, CLOTH); S.join(th, ids['hips'], 1.0)
        mid = lerp(knee, foot, 0.25)
        sh_ = S.cap(knee, mid, 1.1, 1.05, CLOTH); S.join(sh_, th, 0.6)
        bt = S.cap(mid, add(foot, [0, 0.2, 0]), 1.2, 1.05, BOOT)
        toe = S.ell(add(foot, [0, -0.2, 1.1]), (1.15, 0.85, 1.9), BOOT); S.join(toe, bt, 0.6)
        S.tor(mid, [0, 1, 0], 1.15, 0.35, BOOT)                     # the boot top's turned-down cuff
    # ---- the arms: in sleeves, gloved hands (the right one with a coin)
    for side in 'RL':
        o = -1 if side == 'R' else 1
        s3 = B([o * 3.9, 20.6, -0.2])
        hd = list(D['h' + side]); hd = B(hd)
        el, hd = ik(s3, hd, 4.6, 4.4, [o * 0.6, -0.5, -0.8])
        a_up = S.cap(s3, el, 1.2, 1.0, SLEEVE); S.join(a_up, ids['chest'], 1.2)
        a_fo = S.cap(el, hd, 1.0, 0.85, SLEEVE); S.join(a_up, a_fo, 0.6)
        fw = nrm(sub(hd, el))
        hand = S.ell(add(hd, scl(fw, 0.5)), (1.05, 0.9, 1.15), GLOVE); S.join(hand, a_fo, 0.4)
        S.tor(add(hd, scl(fw, -0.5)), fw, 0.95, 0.32, GLOVE)        # the glove's cuff
        if side == 'R' and D['curl']:                                # beckoning: the fingers curl back toward him
            f0 = add(hd, scl(fw, 1.2)); f1 = add(f0, [0.3, 0.5, -0.8]); S.join(S.cap(f0, f1, 0.42, 0.35, GLOVE), hand, 0.3)
        elif side == 'R' and kind == 'beckon':
            f0 = add(hd, scl(fw, 1.2)); f1 = add(f0, scl(fw, 1.1)); S.join(S.cap(f0, f1, 0.42, 0.35, GLOVE), hand, 0.3)
        ids['hand' + side] = hd
    # ---- the head under the hood: the hood a deep cowl, its lip arched round an opening full of shadow; the jaw below it
    ids['hood'] = S.ell(Th([0, 26.6, -0.7]), (3.2, 3.5, 3.45), CLOAK, axes=ax_h)
    ids['peak'] = S.cap(Th([0, 28.3, -2.4]), Th([0, 27.0, -4.8]), 1.5, 0.6, CLOAK)        # the cowl's point falling back
    S.join(ids['peak'], ids['hood'], 1.2)
    ids['shade'] = S.ell(Th([0, 25.5, 2.25]), (2.5, 2.9, 1.05), SHADE, axes=ax_h)
    arch = []
    for k in range(9):
        a = math.radians(-116 + 29 * k)
        arch.append(Th([2.75 * math.sin(a), 25.3 + 2.95 * math.cos(a), 3.1 - 0.5 * (1 - math.cos(a))]))
    prev = None
    for a, b in zip(arch, arch[1:]):
        k = S.cap(a, b, 0.62, 0.62, CLOAK); S.join(k, prev, 0.5); S.join(k, ids['hood'], 0.8); prev = k
    jo = D['jaw']
    ids['jaw'] = S.ell(Th([0, 23.45 - 0.25 * jo, 2.75 + 0.15 * jo]), (1.75, 1.15, 1.25), SKIN, axes=ax_h)
    # ---- the cloak: a short mantle over the shoulders, the hood rising from it, long folds to the calf, open in front
    ids['mantle'] = S.ell(B([0, 20.2, -0.45]), (4.7, 1.95, 3.2), CLOAK, axes=ax_b)
    S.join(ids['mantle'], ids['hood'], 1.6)
    folds = []
    angs = [72, 94, 116, 138, 160, 180, -160, -140, -122, -106]       # open in front, thrown back further on his right (the coin hand)
    for n_, a_ in enumerate(angs):
        a = math.radians(a_); s_, c_ = math.sin(a), math.cos(a)
        top = B([4.6 * s_, 20.0, 3.0 * c_ - 0.5])
        lng = (n_ % 3 == 1) * 0.8 + (n_ % 2) * 0.4                   # a worn, uneven hem
        sw = D['sway'] * (0.6 + 0.4 * (1 - c_)) + 0.4 * D['back']
        bot = v(5.3 * s_ + 0.35 * sw + pelvis[0] * 0.5, 4.2 - lng, 3.9 * c_ - 1.3 + pelvis[2] * 0.6 + 0.25 * sw * c_)
        r1 = 1.3 if n_ % 2 else 1.75
        k = S.cap(top, bot, 1.05, r1, CLOAK); S.join(k, ids['mantle'], 1.5); folds.append(k)
    S.chain(folds, 0.55)
    # ---- the decals: two small eyes in the dark (only now and then), stubble, the coin
    def dcl(F, key):
        sm = F.mats.index(SHADE) if SHADE in F.mats else -1
        km = F.mats.index(SKIN) if SKIN in F.mats else -1
        # stubble: the jaw's lowest skin pixels, and a dark line where the jaw meets the shade above
        if km >= 0:
            for x in range(F.W):
                col = [y for y in range(F.H) if F.mat[y, x] == km and key[y, x] >= 0]
                if not col: continue
                yb = max(col)
                if F.mat[min(F.H - 1, yb + 1), x] != km: put(key, x, yb, STUBBLE)
                yt = min(col)
                if sm >= 0 and F.mat[max(0, yt - 1), x] == sm and len(col) >= 3: put(key, x, yt, SHADE.t[2])
            if jo > 0.45:                                            # the mouth, a dark seam across the chin as he talks
                q = visible(F, Th([0, 23.75, 3.65]), FX, FY, tol=1.6, mats=(SKIN,))
                if q:
                    for dx in (-1, 0, 1):
                        if F.mat[q[1], q[0] + dx] == km: put(key, q[0] + dx, q[1], (40, 20, 22))
        if D['eyes'] and sm >= 0:
            for o in (-1, 1):
                if D['eyes'] == 2 and o == 1: continue
                q3 = Th([o * 0.85, 25.6, 3.4])
                a = V.w(q3); px, py = int(round(a[0])) + FX, int(round(-a[1] + 0.5 * a[2])) + FY
                if 0 <= px < F.W and 0 <= py < F.H and F.mat[py, px] == sm and V.n(nrm(sub(Th([0, 0, 1]), Th([0, 0, 0]))))[2] > -0.2:
                    put(key, px, py, EYE_LIT if D['eyes'] == 1 else EYE_DIM)
        cs = D['coin']
        if cs[0] != 'none':
            hd = ids['handR']; up = [0, 1.2 + (cs[1] * 1.6 if cs[0] == 'flip' else 0), 0.6]
            a = V.w(add(hd, up)); px, py = int(round(a[0])) + FX, int(round(-a[1] + 0.5 * a[2])) + FY
            hid = visible(F, hd, FX, FY, tol=2.5) is None and cs[0] == 'rest'
            if not hid:
                face = (cs[1] % 2 == 0) if cs[0] == 'rest' else cs[1] in (1, 3)
                if face: put(key, px, py, COIN[1]); put(key, px + 1, py, COIN[0])
                else: put(key, px, py, COIN[1])
    S.decals.append(dcl)
    J = dict(D=D, head=Th([0, 30.2, 0]))
    return S, J, V


def paint(theta, kind, i):
    S, J, V = sculpt(theta, kind, i)
    F = render(S, W, H, FX, FY)
    return seal(finish(F, edge=2.0, minbit=4, slits=2)), J, V


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 8.5) ** 2 + ((y + 0.5 - FY + 0.5) / 3.0) ** 2
            if d <= 1: p[x, y] = (20, 12, 18, 120 if d < 0.5 else 75)
    return im


def _job(a):
    d, k, i = a
    return (d, k, i), paint(math.radians(DIRS[d]), k, i)[0]


if __name__ == '__main__':
    jobs = [(d, k, i) for d in ROWS for k, i in COLS]
    only = os.environ.get('ONLY')                                     # (ONLY=S,E: just those rows, for a quick look)
    if only: jobs = [j for j in jobs if j[0] in only.split(',')]
    kinds = os.environ.get('KINDS')
    if kinds: jobs = [j for j in jobs if j[1] in kinds.split(',')]
    try:
        from multiprocessing import Pool
        with Pool(4) as pool: F = dict(pool.map(_job, jobs, chunksize=2))
    except Exception:
        F = dict(_job(j) for j in jobs)
    sheet = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    for r, d in enumerate(ROWS):
        for c, (k, i) in enumerate(COLS):
            if (d, k, i) in F: sheet.paste(F[(d, k, i)], (c * W, r * H))
    if len(sys.argv) > 1:                                             # a zoomed look over a dull ground
        Z = 4; G = Image.new('RGBA', sheet.size, (58, 54, 60, 255)); G.alpha_composite(sheet)
        G.resize((sheet.width * Z, sheet.height * Z), Image.NEAREST).save(sys.argv[1])
    if not only and not kinds:
        os.makedirs(OUT, exist_ok=True)
        sheet.save(os.path.join(OUT, 'keeper_sheet.png'))
        shadow_img().save(os.path.join(OUT, 'keeper_shadow.png'))
        a = np.array(sheet)[:, :W, 3]                                 # the top of his hood in the first idle frame (for the speech bubble)
        top = int(min(np.nonzero(a[:H].any(1))[0]))
        json.dump({'image': 'keeper_sheet.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS,
                   'columns': ['%s %d' % (k, i + 1) for k, i in COLS], 'animations': ANIMS, 'shadow': 'keeper_shadow.png',
                   'top': FY - top,
                   'notes': ['every direction is the figure turned, not mirrored', 'keeper_shadow.png goes under every frame',
                             'top: the height of his hood above his feet in pixels (where his speech hangs)']},
                  open(os.path.join(OUT, 'keeper_sheet.json'), 'w'), indent=1)
    print('written keeper', len(F), 'frames')
