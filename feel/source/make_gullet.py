"""The gullet: a black mouth on four legs that spits the monoliths' sludge, for a top-down pixel-art game. Eight directions;
idle, walk, heave (the tell), spit, hurt.

Run:  python3 make_gullet.py [preview.png]     (needs make_boss.py and make_demon.py beside it, for the sculptor, the
                                                 materials and the clean-up; Pillow and numpy. About a minute on four cores.)
      Writes gullet_sheet.png, gullet_shadow.png and gullet_sheet.json into ../sprites/enemies/gullet/.

Smaller than a man and nearly all mouth. A low, heavy head on four legs: a broad domed skull that is the upper jaw, a deep
slab of a lower jaw under it, hinged far back behind a hunched neck, so that when it opens the whole front of it comes apart.
Even shut it reads as a mouth: a heavy upper lip runs right round the front, two long fangs hang over the lower lip from its
corners and a row of hooked teeth shows along the seam. Inside it is a wet red throat with a tongue in the floor of it. Four
small coal eyes sit in a cluster high on the dome under a heavy brow; they flare as it heaves. The legs are short and thick,
the elbows and knees carried out to the sides like a crocodile's, the body slung low between them; the front feet end in
hooked claws. Under the lower jaw a throat sac hangs slack.

The heave (the tell, 8 frames): it plants its feet, rears back, and the sac fills: it swells, stretching thin and violet with
the black stuff in it, a lump climbs up into the throat, the eyes go white-hot; on the last frames the jaws part on the sludge
welling up between the teeth. The spit (5 frames): it throws its head forward, jaws wide, a glob of the sludge leaving the lips;
the sac empties. Hurt (2 frames): a flinch, squashed and recoiling, the jaws clenched and the eyes screwed shut.

Built exactly like the demon and the bloater (see make_boss.py): a 3D rig posed every frame and turned to eight facings (never
mirrored), the flesh sculpted from round shapes melted into one surface, ray-marched to pixels, three flat tones per material lit
from the upper left, parts told apart inside by a darker tone, the demon's charcoal hide with its cold rim of light, one
near-black outline round the whole figure. The eyes are decals laid on after the clean-up passes.

Frames 64 x 64, feet on row 46 at column 32 (seen from the side the near feet come well below it).
"""
import math, os, sys, json
import numpy as np
from PIL import Image
from make_boss import (Sculpt, Mat, View, render, finish, visible, onsurf, put, ik, v, add, sub, scl, nrm, dot, cross, lerp,
                       roty, rotx, INK, ground)
from make_demon import SKIN, EYE, EYEW, EMBER, seal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'enemies', 'gullet'))
W = H = 64
FX, FY = 32, 46
SCALE = 1.3                                                       # pixels per unit of the rig

# materials: the demon's hide; a wet red throat and tongue; yellowed teeth; the sac stretched thin and violet over the sludge in it
HIDE = Mat(0x17111b, 0x33283a, 0x6a5a6c, hi=0x9a8a94, line=0x0b080d, rim=0xb4a8d8, cuts=(0.3, 0.8, 0.99), ao=0.22, rimcut=0.3)   # the demon's hide (its tones and rim), lit a little lower: it is seen from above
GUM = Mat(0x2a0810, 0x5a1420, 0x86262c, line=0x16040a, cuts=(0.0, 0.5, 9), ao=0.2)
THROAT = Mat(0x1c060c, 0x4a1019, 0x7c2129, line=0x12040a, cuts=(0.0, 0.5, 9), ao=0.25)
TONGUE = Mat(0x4c1420, 0x84303a, 0xb45a56, line=0x2a0a12, cuts=(0.05, 0.5, 9), ao=0.2)
TEETH = Mat(0x5c5040, 0xa8987a, 0xddd0aa, line=0x2e261e, cuts=(-0.55, 0.0, 9), ao=0.05)
SAC = Mat(0x1c1528, 0x302548, 0x4e3c72, hi=0x7c66ac, line=0x0b080d, rim=0x9e8cd6, cuts=(0.12, 0.55, 0.93), ao=0.2, rimcut=0.3)
BILE = Mat(0x09070f, 0x18122a, 0x33264f, hi=0x8c76c4, line=0x06040a, cuts=(0.2, 0.62, 0.9), ao=0.1)
EYE_HOT = (255, 250, 214)

# ---------------------------------------------------------------- the animations: drivers per frame
COLS = [('idle', i) for i in range(6)] + [('walk', i) for i in range(8)] + [('heave', i) for i in range(8)] + \
       [('spit', i) for i in range(5)] + [('hurt', i) for i in range(2)]
ANIMS = {'idle': {'from': 0, 'frames': 6, 'ms': 160, 'loop': True},
         'walk': {'from': 6, 'frames': 8, 'ms': 85, 'loop': True},
         'heave': {'from': 14, 'frames': 8, 'ms': [120, 110, 110, 110, 110, 110, 110, 120], 'loop': False},
         'spit': {'from': 22, 'frames': 5, 'ms': [50, 60, 70, 80, 90], 'loop': False},
         'hurt': {'from': 27, 'frames': 2, 'ms': [90, 140], 'loop': False}}
# the heave frame by frame: how far reared back, the sac, the lump in the throat, the jaws, the sludge in the mouth, eye heat
HEAVE = [  # rear, sac, lump, open, bile, hot, crouch
    (0.10, 0.10, -1.0, 0.00, 0.0, 0.2, 0.30),
    (0.22, 0.28, 0.00, 0.00, 0.0, 0.4, 0.55),
    (0.30, 0.46, 0.25, 0.02, 0.0, 0.55, 0.65),
    (0.36, 0.64, 0.50, 0.00, 0.0, 0.7, 0.7),
    (0.42, 0.80, 0.75, 0.06, 0.2, 0.85, 0.75),
    (0.47, 0.92, 1.00, 0.16, 0.5, 1.0, 0.8),
    (0.50, 1.00, -1.0, 0.30, 0.8, 1.0, 0.82),
    (0.53, 1.00, -1.0, 0.40, 1.0, 1.0, 0.85)]
SPIT = [  # lunge, pitch (down), open, sac, glob out (0 none), hot
    (1.0, -0.20, 1.00, 0.55, 1.0, 1.0),
    (1.4, -0.28, 1.00, 0.30, 2.0, 0.9),
    (1.1, -0.22, 0.85, 0.15, 3.0, 0.7),
    (0.6, -0.10, 0.50, 0.05, 0.0, 0.5),
    (0.2, 0.00, 0.22, 0.00, 0.0, 0.35)]


def drivers(kind, i):
    d = dict(open=0.24, pitch=0.0, lunge=0.0, sac=0.0, lump=-1.0, bile=0.0, glob=0.0, hot=0.25, crouch=0.0, gait=None, bob=0.0,
             squash=1.0, shut=False, breath=0.0, swell=0.0, spread=0.0, sway=0.0)
    if kind == 'idle':
        ph = i / 6 * 2 * math.pi; br = (1 - math.cos(ph)) / 2
        d.update(open=0.2 + 0.14 * max(0.0, math.sin(ph - 0.4)) ** 2, breath=br, sac=0.06 + 0.1 * br, bob=0.25 * br, pitch=0.03 * br, hot=0.2 + 0.15 * br)
    elif kind == 'walk':
        ph = i / 8 * 2 * math.pi
        d.update(gait=ph, bob=0.45 * abs(math.sin(ph)), open=0.22 + 0.05 * math.sin(2 * ph), sway=0.35 * math.sin(ph), pitch=-0.04 + 0.03 * math.cos(2 * ph))
    elif kind == 'heave':
        r_, s_, l_, o_, b_, h_, c_ = HEAVE[i]
        d.update(pitch=r_, sac=s_, lump=l_, open=o_, bile=b_, hot=h_, crouch=c_, swell=0.06 * s_, spread=0.7 * c_, lunge=-0.6 * r_)
    elif kind == 'spit':
        l_, p_, o_, s_, g_, h_ = SPIT[i]
        d.update(lunge=l_, pitch=p_, open=o_, sac=s_, glob=g_, bile=0.6 if g_ else 0.2 * o_, hot=h_, crouch=0.5 - 0.1 * i, spread=0.6 - 0.1 * i)
    elif kind == 'hurt':
        d.update(pitch=[0.22, 0.12][i], lunge=[-1.2, -0.7][i], squash=[0.86, 0.94][i], open=0.0, shut=True, hot=0.0, crouch=[0.6, 0.3][i])
    return d


# ---------------------------------------------------------------- the sculpt
B0 = 6.0                                                            # the jaw hinge's height at rest


def sculpt(theta, kind, i):
    D = drivers(kind, i)
    V = View(theta, SCALE); S = Sculpt(V); S.neps = 1.0; S.aos = 0.6
    B = B0 - 0.9 * D['crouch'] + D['bob']
    sw = 1.0 + D['swell']; sq = D['squash']
    core = v(D['sway'] * 0.4, B, D['lunge'])                       # the body's pivot
    pitch = D['pitch']                                              # + rears back (nose up), - throws it forward and down
    Tb = lambda p: rotx(p, -pitch, core)                           # (rotx: a > 0 leans the top forward)
    hinge = Tb(add(core, [0, 0.6, -4.2]))
    op = D['open']
    ha, ja = 0.07 + 0.62 * op, 0.05 + 0.3 * op                     # the dome lifts back from the hinge; the jaw drops
    Th = lambda p: rotx(Tb(add(core, p)), -ha, hinge)              # a point on the head (upper jaw), body-local
    Tj = lambda p: rotx(Tb(add(core, p)), ja, hinge)               # a point on the lower jaw
    ax_h = tuple(nrm(sub(Th(a), Th([0, 0, 0]))) for a in ([1, 0, 0], [0, 1, 0], [0, 0, 1]))
    ax_j = tuple(nrm(sub(Tj(a), Tj([0, 0, 0]))) for a in ([1, 0, 0], [0, 1, 0], [0, 0, 1]))
    ax_b = tuple(nrm(sub(Tb(add(core, a)), core)) for a in ([1, 0, 0], [0, 1, 0], [0, 0, 1]))
    r3 = lambda a, b, c: (a * sw, b * sw * sq, c * sw)
    ids = {}
    # ---- the lower jaw: a deep slab, the chin jutting; its lip a rim the lower teeth stand in
    ids['jaw'] = S.ell(Tj([0, -1.6, 3.4]), r3(8.6, 2.8, 8.0), HIDE, axes=ax_j)
    ids['chin'] = S.ell(Tj([0, -1.0, 9.0]), r3(7.0, 2.2, 2.1), HIDE, axes=ax_j)
    for o in (-1, 1): ids['jl%d' % o] = S.ell(Tj([o * 6.8, -1.3, 3.8]), r3(2.2, 1.7, 4.0), HIDE, axes=ax_j)        # the jowls
    S.melt([ids['jaw'], ids['chin'], ids['jl-1'], ids['jl1']], 1.6)
    ids['gum'] = S.ell(Tj([0, 0.2, 8.2]), (7.2, 0.9, 1.9), GUM, axes=ax_j); S.join(ids['gum'], ids['chin'], 0.5)
    # ---- the head: the domed skull that is the upper jaw, a heavy brow over the eyes, a thick upper lip right round the front
    ids['dome'] = S.ell(Th([0, 2.3, 2.0]), r3(8.9, 3.9, 8.4), HIDE, axes=ax_h)
    ids['brow'] = S.ell(Th([0, 4.3, 5.8]), r3(6.0, 1.4, 2.6), HIDE, axes=ax_h)
    ids['lip'] = S.ell(Th([0, 0.8, 7.8]), r3(7.9, 1.6, 2.6), HIDE, axes=ax_h)
    for o in (-1, 1): ids['ul%d' % o] = S.ell(Th([o * 6.8, 1.5, 2.8]), r3(2.0, 1.3, 4.2), HIDE, axes=ax_h)
    S.melt([ids['dome'], ids['brow'], ids['lip'], ids['ul-1'], ids['ul1']], 1.7)
    for o, p in ((1, (2.6, 6.2, 0.2)), (-1, (-3.0, 6.0, -1.6)), (1, (-0.6, 6.6, -2.4))):                       # lumps on the crown
        k = S.ell(Th(list(p)), (1.4, 1.1, 1.4), HIDE, axes=ax_h); S.join(k, ids['dome'], 1.0)
    # ---- the neck and the hunched back behind the hinge, the haunches either side
    ids['hump'] = S.ell(Tb(add(core, [0, 0.9, -5.0])), r3(6.8, 3.6, 4.6), HIDE, axes=ax_b)
    S.join(ids['hump'], ids['dome'], 2.4); S.join(ids['hump'], ids['jaw'], 2.0)
    for o in (-1, 1):
        ids['hn%d' % o] = S.ell(Tb(add(core, [o * 5.8, 0.2, -4.2])), r3(3.0, 3.0, 3.2), HIDE, axes=ax_b)
        S.join(ids['hn%d' % o], ids['hump'], 1.8); S.join(ids['hn%d' % o], ids['jaw'], 1.2)
    # ---- inside: the throat, the tongue in the floor of it, the sludge welling up as it heaves
    mid = lambda p: lerp(Th(p), Tj(p), 0.5)
    ax_m = tuple(nrm(lerp(a, b, 0.5)) for a, b in zip(ax_h, ax_j))
    ids['throat'] = S.ell(mid([0, 0.2, 2.4]), (8.3, 1.4 + 3.2 * op, 6.8), THROAT, axes=ax_m)
    ids['tongue'] = S.ell(Tj([0, -0.2, 3.6 + 1.2 * op]), (3.0, 1.0, 3.0), TONGUE, axes=ax_j)
    S.join(ids['tongue'], ids['throat'], 0.6)
    if D['bile'] > 0:
        b_ = D['bile']
        ids['bile'] = S.ell(Tj([0, -0.4 + 1.3 * b_, 2.6 + 1.0 * b_]), (5.2, 0.9 + 1.4 * b_, 4.6), BILE, axes=ax_j)
    if D['glob'] > 0:                                               # the gout leaving the lips
        g = D['glob']; c = mid([0, 0.6, 6.6 + 2.6 * g])
        ids['glob'] = S.ell(c, (2.6 + 0.5 * g, 2.2 + 0.3 * g, 2.4 + 1.2 * g), BILE, axes=ax_m)
        if g < 2.5: S.join(ids['glob'], ids.get('bile', ids['tongue']), 1.0)
    # ---- the teeth: hooked, yellowed, along the seam; two long fangs from the corners of the upper lip
    def tooth(root, dirn, L, r, mat_axes):
        tip = add(root, scl(dirn, L)); hook = add(tip, scl(mat_axes[2], 0.35 * L))
        a = S.cap(root, tip, r, r * 0.45, TEETH); b = S.cap(tip, hook, r * 0.45, 0.12, TEETH); S.join(a, b, 0.2)
        return a
    dn_h = nrm(sub(Th([0, -1, 0]), Th([0, 0, 0]))); up_j = nrm(sub(Tj([0, 1, 0]), Tj([0, 0, 0])))
    for k in range(9):
        a = math.radians(-84 + 21 * k); fang = k in (2, 6)
        root = Th([7.3 * math.sin(a), -0.3, 2.4 + 6.2 * math.cos(a)])
        t = tooth(root, dn_h, 3.0 if fang else 1.9, 0.85 if fang else 0.7, ax_h); S.join(t, ids['lip'], 0.5)
    for k in range(9):
        a = math.radians(-80 + 20 * k)
        root = Tj([6.8 * math.sin(a), -0.5, 3.2 + 6.2 * math.cos(a)])
        t = tooth(root, up_j, 1.8, 0.62, ax_j); S.join(t, ids['chin'], 0.4)
    # ---- the throat sac under the jaw, the lump climbing into it
    sc = D['sac']
    ids['sac'] = S.ell(Tj([0, -3.4 - 1.6 * sc, 0.8 + 0.6 * sc]), (3.6 + 2.6 * sc, 1.6 + 2.0 * sc, 3.8 + 1.8 * sc), SAC if sc > 0.2 else HIDE, axes=ax_j)
    S.join(ids['sac'], ids['jaw'], 1.6 - 0.6 * sc)
    if D['lump'] >= 0:
        u = D['lump']; c = lerp(Tb(add(core, [0, -0.6, -4.4])), Tj([0, -3.0, 0.2]), u)
        k = S.ell(c, (2.6 + 0.6 * u, 2.2 + 0.6 * u, 2.6), SAC, axes=ax_b); S.join(k, ids['sac'], 1.4); S.join(k, ids['hump'], 1.2)
    # ---- the legs: thick, short, elbows and knees carried out to the sides; the body slung between them
    gait = D['gait']; spread = D['spread']
    for fb, z0, zf in (('f', 2.8, 6.4), ('b', -3.9, -5.6)):
        for o in (-1, 1):
            ph = 0.0 if gait is None else gait + (0 if (fb == 'f') == (o > 0) else math.pi)
            st = 0.0 if gait is None else 2.4 * math.sin(ph); lift = 0.0 if gait is None else 1.5 * max(0.0, math.cos(ph))
            hip = Tb(add(core, [o * 6.4, -1.2, z0]))
            foot = v(o * (12.6 + 1.2 * spread) + D['sway'] * 0.3, 0.8 + lift, zf + st + D['lunge'] * 0.4)
            knee, foot = ik(hip, foot, 5.2, 6.2, [o * 1.0, 0.7, 0.2 if fb == 'f' else -0.2])
            th = S.ell(lerp(hip, knee, 0.35), (2.6, 2.4, 2.6), HIDE, axes=ax_b)
            up_ = S.cap(hip, knee, 2.1, 1.5, HIDE); lo_ = S.cap(knee, foot, 1.5, 1.0, HIDE)
            S.join(th, up_, 1.2); S.join(up_, lo_, 0.8); S.join(th, ids['hn%d' % o] if fb == 'b' else ids['jaw'], 1.6)
            pad = S.ell(add(foot, [0, -0.2, 0.5]), (1.4, 0.8, 1.7), HIDE); S.join(pad, lo_, 0.6)
            for dx in ((-0.6, 0.6) if fb == 'f' else (0.0,)):
                c0 = add(foot, [dx, -0.1, 1.4]); c1 = add(c0, [dx * 0.4, -0.5, 1.2])
                S.join(S.cap(c0, c1, 0.42, 0.12, TEETH), pad, 0.25)
    # ---- the eyes: four coals high on the dome under the brow (decals, after the clean-up), screwed shut when hurt
    def eyes_dcl(F, key):
        fwd = nrm(sub(Th([0, 0, 1]), Th([0, 0, 0])))
        if V.n(fwd)[2] + 0.5 * V.n(fwd)[1] < -0.55: return          # (from behind: no eyes to see)
        hot = D['hot']
        core_c = EYE_HOT if hot > 0.8 else EYEW if hot > 0.45 else EYE
        for (x, y, z, big) in ((1.8, 3.4, 7.9, 1), (-1.8, 3.4, 7.9, 1), (4.6, 3.7, 6.7, 0), (-4.6, 3.7, 6.7, 0)):
            q3 = Th([x, y, z]); out = nrm(add(sub(Th([x * 0.3, y + 0.3, z + 1]), Th([0, y, z])), [0, 0.2, 0]))
            sp = onsurf(F, q3, out, reach=6)
            q = visible(F, sp, FX, FY, tol=1.4, mats=(HIDE,)) if sp else None
            if q is None: continue
            px, py = q
            if D['shut']:
                put(key, px, py, HIDE.line); put(key, px + 1, py, HIDE.line); continue
            put(key, px, py - 1, HIDE.line)                           # the socket under the brow
            if big:
                cx_ = V.p(Th([0, y, z]))[0] + FX; ox = 1 if px > cx_ + 0.5 else -1 if px < cx_ - 0.5 else 0
                put(key, px, py, core_c)
                if ox and abs(px + ox - cx_) > 1 and key[py, px + ox] >= 0: put(key, px + ox, py, EYE)
                put(key, px, py + 1, EMBER if hot < 0.8 else EYE)
            else:
                put(key, px, py, EYE if hot < 0.6 else core_c)
    S.decals.append(eyes_dcl)
    S.ids = ids
    J = dict(mouth=mid([0, 0.4, 8.4]), D=D)
    return S, J, V


def paint(theta, kind, i):
    S, J, V = sculpt(theta, kind, i)
    F = render(S, W, H, FX, FY)
    return seal(finish(F, edge=2.2, minbit=4, slits=2)), J, V


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']


def mouth_point(d, kind, i):
    """the lips' middle in pixels from the feet: [x across, g down the screen on the ground, h up], like the demon's claw_path"""
    S, J, V = sculpt(math.radians(DIRS[d]), kind, i)
    a = V.w(J['mouth']); return [round(a[0], 1), round(0.5 * a[2], 1), round(a[1], 1)]


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 15.0) ** 2 + ((y + 0.5 - FY + 1.0) / 4.4) ** 2
            if d <= 1: p[x, y] = (20, 12, 18, 120 if d < 0.5 else 75)
    return im


def _job(a):
    d, k, i = a
    return (d, k, i), paint(math.radians(DIRS[d]), k, i)[0]


if __name__ == '__main__':
    jobs = [(d, k, i) for d in ROWS for k, i in COLS]
    only = os.environ.get('ONLY')                                     # (ONLY=S,E: just those rows, for a quick look)
    if only: jobs = [j for j in jobs if j[0] in only.split(',')]
    try:
        from multiprocessing import Pool
        with Pool(4) as pool: F = dict(pool.map(_job, jobs, chunksize=4))
    except Exception:
        F = dict(_job(j) for j in jobs)
    sheet = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    for r, d in enumerate(ROWS):
        for c, (k, i) in enumerate(COLS):
            if (d, k, i) in F: sheet.paste(F[(d, k, i)], (c * W, r * H))
    if len(sys.argv) > 1:                                             # a zoomed look over a dull ground
        Z = 3; G = Image.new('RGBA', sheet.size, (70, 64, 72, 255)); G.alpha_composite(sheet)
        G.resize((sheet.width * Z, sheet.height * Z), Image.NEAREST).save(sys.argv[1])
    if not only:
        os.makedirs(OUT, exist_ok=True)
        sheet.save(os.path.join(OUT, 'gullet_sheet.png'))
        shadow_img().save(os.path.join(OUT, 'gullet_shadow.png'))
        mouth = {d: {k: [mouth_point(d, k, i) for i in range(ANIMS[k]['frames'])] for k in ('idle', 'spit', 'heave')} for d in ROWS}
        json.dump({'image': 'gullet_sheet.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS,
                   'columns': ['%s %d' % (k, i + 1) for k, i in COLS], 'animations': ANIMS, 'shadow': 'gullet_shadow.png',
                   'mouth': {'fields': ['x', 'g', 'h'], 'rows': mouth},
                   'notes': ['every direction is the figure turned, not mirrored', 'gullet_shadow.png goes under every frame',
                             'heave is the tell (eyes white-hot from frame 6); spit frame 1 is the gout leaving the lips: spawn it then',
                             'mouth: the middle of the lips per row and frame, in pixels from the feet (x across, g down the screen, h up)']},
                  open(os.path.join(OUT, 'gullet_sheet.json'), 'w'), indent=1)
    print('written gullet', len(F), 'frames')
