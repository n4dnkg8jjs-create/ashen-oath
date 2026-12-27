"""Build every knight animation frame and export to src/sprites/gen_knight.js"""
import sys, math, os
from plate import *
import kn_front as KF, kn_side as KS, kn_back as KB
from sk import export_js, sheet, ROOT

LEGCH = set('UKROukro')

def full(rows, w=32): return [r.ljust(w, '.') for r in rows]

def layer(base, top, dy=0, dx=0, skip='.'):
    """overlay `top` onto `base` (lists of strings) with offset"""
    out = [list(r) for r in base]
    for y, r in enumerate(top):
        yy = y + dy
        if not (0 <= yy < len(out)): continue
        for x, c in enumerate(r):
            xx = x + dx
            if c != skip and 0 <= xx < len(out[0]): out[yy][xx] = c
    return [''.join(r) for r in out]

def blank(w, h): return ['.' * w for _ in range(h)]

def strip(rows, chars):
    return [''.join('.' if c in chars else c for c in r) for r in rows]

def keep(rows, chars):
    return [''.join(c if c in chars else '.' for c in r) for r in rows]

def lift_leg(rows, x0, x1, ycut, amt):
    """front/back run: foreshorten one leg by deleting `amt` rows at ycut within cols x0..x1"""
    if amt <= 0: return rows
    g = [list(r) for r in rows]
    H = len(g)
    for x in range(x0, x1 + 1):
        col = [g[y][x] for y in range(H)]
        col = col[:ycut] + col[ycut + amt:] + ['.'] * amt
        for y in range(H): g[y][x] = col[y]
    return [''.join(r) for r in g]

def remove_arm(rows, xlo, xhi, ylo=17):
    return [''.join('.' if (xlo <= x <= xhi and y >= ylo and c in 'AEVM') else c for x, c in enumerate(r)) for y, r in enumerate(rows)]

# ---------------- FRONT / BACK ----------------
def fb_frames(mod, arm_side):
    up = mirror(mod.UP); low = mirror(mod.LOW)
    det = KF.mirror_detail(mod.DET)
    det = full(det) + blank(32, 48 - len(det))
    gb = lambda x, y: -0.36 - y / 48 * 0.3 - (0.14 if x >= 16 else 0.0)
    def make(shift=0, lifts=(0, 0), arm=True, cape=0):
        lo = low
        lo = lift_leg(lo, 8, 15, 8, lifts[0])
        lo = lift_leg(lo, 16, 23, 8, lifts[1])
        rows = layer(blank(32, 48), lo, 24)
        rows = layer(rows, up, shift)
        d = layer(blank(32, 48), det[:24], shift)
        if not arm:
            rows = remove_arm(rows, *( (0, 15) if arm_side == 'L' else (16, 31) ))
        s = render(rows, mod.MATS, d, KF.DL, global_bias=gb)
        if mod is KB: _fold(s)
        return s
    idle = [make(0), make(0), make(1), make(1)]
    idleNA = [make(0, arm=False), make(0, arm=False), make(1, arm=False), make(1, arm=False)]
    run_l = [(0, 3), (0, 2), (1, 0), (3, 0), (2, 0), (0, 1)]
    run_b = [0, 1, 0, 0, 1, 0]
    runNA = [make(run_b[i], run_l[i], arm=False) for i in range(6)]
    return idleNA, runNA, idle

def _fold(s):
    for y in range(s.h):
        for x in range(s.w):
            k = s.k[y][x]
            if k in ('r1', 'r2', 'r3') and x in (12, 19) and y > 14: s.k[y][x] = {'r3': 'r2', 'r2': 'r1', 'r1': 'r0'}[k]
            if k in ('r1', 'r2') and x in (14, 17) and 14 < y < 40: s.k[y][x] = {'r2': 'r3', 'r1': 'r2'}[k]

# ---------------- SIDE ----------------
def raster_leg(grid, hip, th, kb, near, ankle_lift=0):
    """th: thigh angle (rad, + = forward/right), kb: knee bend (rad, shin swings back)"""
    U, K, R, O = ('U', 'K', 'R', 'O') if near else ('u', 'k', 'r', 'o')
    LT, LS = 7.0, 8.6
    kx = hip[0] + math.sin(th) * LT; ky = hip[1] + math.cos(th) * LT
    sa = th - kb
    ax = kx + math.sin(sa) * LS; ay = ky + math.cos(sa) * LS
    def cap(x0, y0, x1, y1, r0, r1, ch):
        dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy or 1e-6
        for y in range(int(min(y0, y1) - 4), int(max(y0, y1) + 5)):
            for x in range(int(min(x0, x1) - 4), int(max(x0, x1) + 5)):
                if not (0 <= y < len(grid) and 0 <= x < len(grid[0])): continue
                px, py = x + 0.5, y + 0.5
                t = max(0, min(1, ((px - x0) * dx + (py - y0) * dy) / L2))
                r = r0 + (r1 - r0) * t
                if (px - x0 - dx * t) ** 2 + (py - y0 - dy * t) ** 2 <= r * r: grid[y][x] = ch
    cap(hip[0], hip[1], kx, ky, 2.7, 2.2, U)
    # calf bulge (behind the shin)
    bx, by = -math.cos(sa) * 0.9, math.sin(sa) * 0.9
    cap(kx + bx, ky + by + 1.5, kx + (ax - kx) * 0.55 + bx, ky + (ay - ky) * 0.55 + by, 2.1, 1.7, R)
    cap(kx, ky, ax, ay, 2.0, 1.5, R)
    cap(kx + math.cos(th) * 0.5, ky - math.sin(th) * 0.5, kx + math.cos(th) * 0.5, ky - math.sin(th) * 0.5, 2.3, 2.3, K)
    # sabaton: wedge pointing forward, rotated by foot angle
    fa = max(-0.6, min(0.9, sa * 0.8))  # toe-down when leg swings back
    c, s = math.cos(fa), math.sin(fa)
    pts = [(-2.2, -1.6), (1.0, -1.8), (5.6, 0.4), (5.6, 1.4), (-2.4, 1.4)]
    pp = [(ax + px * c - py * s, ay + 0.6 + px * s + py * c) for px, py in pts]
    for y in range(int(ay - 6), int(ay + 7)):
        for x in range(int(ax - 6), int(ax + 8)):
            if 0 <= y < len(grid) and 0 <= x < len(grid[0]):
                if pip(x + 0.5, y + 0.5, pp): grid[y][x] = O
    return (ax, ay)

def pip(x, y, pts):
    from sk import point_in_poly
    return point_in_poly(x, y, pts)

def side_frames():
    up = full(KS.UP); low = full(KS.LOW)
    det = full(KS.DET) + blank(32, 48 - len(KS.DET))
    gb = lambda x, y: -0.36 - y / 48 * 0.3
    low_noleg = strip(low, LEGCH)
    def make(shift=0, legs=None, cape_dx=0, plume=0):
        rows = blank(32, 48)
        cape = keep(layer(blank(32, 48), low_noleg, 24), 'C')
        cape_body = strip(layer(blank(32, 48), low_noleg, 24), 'C')
        if cape_dx:
            # sway lower cape: shift rows below 30 progressively
            cr = [list(r) for r in cape]
            out = blank(32, 48)
            for y in range(48):
                off = int(round(cape_dx * max(0, y - 28) / 14))
                out = layer(out, [''.join(cr[y])], y, off) if True else out
            cape = out
        rows = layer(rows, cape)
        if legs is None:
            rows = layer(rows, keep(layer(blank(32, 48), low, 24), LEGCH))
        else:
            g = [list(r) for r in rows]
            (fth, fkb), (nth, nkb) = legs
            raster_leg(g, (14.5, 29 + shift), fth, fkb, False)
            raster_leg(g, (16.5, 29 + shift), nth, nkb, True)
            rows = [''.join(r) for r in g]
        rows = layer(rows, cape_body, shift)
        rows = layer(rows, up, shift)
        d = layer(blank(32, 48), det[:24], shift)
        return render(rows, KS.MATS, d, KF.DL, global_bias=gb)
    idle = [make(0), make(0, cape_dx=-1), make(1, cape_dx=-1), make(1)]
    D = math.radians
    cyc = [  # (far thigh, far knee), (near thigh, near knee)
        ((D(-28), D(-62)), (D(30), D(-8))),
        ((D(-10), D(-85)), (D(18), D(-20))),
        ((D(22), D(-80)), (D(-2), D(-14))),
        ((D(30), D(-8)), (D(-28), D(-62))),
        ((D(18), D(-20)), (D(-10), D(-85))),
        ((D(-2), D(-14)), (D(22), D(-80))),
    ]
    bob = [0, 1, 0, 0, 1, 0]
    # knee bend sign: shin swings BACK relative to thigh -> subtract negative = we pass kb as positive bend
    run = [make(bob[i], legs=[(a, -b) for (a, b) in cyc[i]], cape_dx=-2 - (i % 3 == 1)) for i in range(6)]
    return idle, run

def ball():
    from rig import Grid
    g = Grid(26, 24)
    g.ell('C', (12, 12), 11, 10)            # cape wrapped around
    g.ell('Y', (11, 11), 8.5, 8)            # back plate
    g.ell('K', (17, 17), 3.2, 3)            # knee
    g.ell('R', (14, 20), 4, 2.2)            # shin
    g.ell('P', (10, 11), 5, 4.2)            # pauldron
    g.ell('H', (17, 8), 5, 5.2)             # helm tucked forward
    det = blank(26, 24)
    d = [list(r) for r in det]
    for x in range(15, 22): d[7][x] = 'h' if x != 18 else 'H'
    for x in range(16, 22): d[8][x] = 'o'
    for y in range(6, 13): d[y][19] = 'h'
    det = [''.join(r) for r in d]
    return render(g.rows(), KS.MATS, det, KF.DL, global_bias=lambda x, y: -0.36 - y / 24 * 0.2)

def kneel():
    up = full(KS.UP); low = full(KS.LOW)
    low_noleg = strip(low, LEGCH)
    rows = blank(32, 48)
    rows = layer(rows, keep(layer(blank(32, 48), low_noleg, 24), 'C'), 6)
    g = [list(r) for r in rows]
    D = math.radians
    raster_leg(g, (14.5, 35), D(10), D(100), False)    # far knee on ground
    raster_leg(g, (16.5, 35), D(85), D(85), True)      # near leg forward, shin down
    rows = [''.join(r) for r in g]
    rows = layer(rows, strip(layer(blank(32, 48), low_noleg, 24), 'C'), 6)
    rows = layer(rows, up, 7)
    det = full(KS.DET) + blank(32, 48 - len(KS.DET))
    d = layer(blank(32, 48), det[:24], 7)
    return render(rows, KS.MATS, d, KF.DL, global_bias=lambda x, y: -0.4 - y / 48 * 0.3)

def build():
    sIdle, sRun, sIdleArm = fb_frames(KF, 'L')
    nIdle, nRun, nIdleArm = fb_frames(KB, 'R')
    eIdle, eRun = side_frames()
    return {'S_idle': sIdle, 'S_run': sRun, 'N_idle': nIdle, 'N_run': nRun, 'E_idle': eIdle, 'E_run': eRun,
            'S_idleArm': sIdleArm[:1], 'N_idleArm': nIdleArm[:1], 'ball': [ball()], 'kneel': [kneel()]}

if __name__ == '__main__':
    A = build()
    sheet([A['ball'] + A['kneel'] + A['E_idle'][:1]], scale=6, small=2).save(sys.argv[1])
    js = export_js('KNIGHT_GEN', {k: v for k, v in A.items()}, None)
    open(os.path.join(ROOT, 'src', 'sprites', 'gen_knight.js'), 'w').write('// GENERATED by tools/sprite/kn_anim.py — palette-indexed grids\n' + js)
