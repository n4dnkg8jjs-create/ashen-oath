import math, random, sys
from sk import *

W, H = 26, 34

def leg(s, hip, knee, ankle, toe_dir, near=True):
    ramp = 'steel' if near else 'steeldk'
    # thigh (cuisse)
    p = s.capsule(hip[0], hip[1], knee[0], knee[1], 2.0, 1.7, ramp, bias=-0.15)
    s.selout(p, ramp=ramp)
    # shin (greave)
    p2 = s.capsule(knee[0], knee[1], ankle[0], ankle[1], 1.6, 1.3, ramp, bias=-0.1)
    s.selout(p2, ramp=ramp)
    # poleyn (knee cop) - bright domed plate with a wing
    p3 = s.ellipse(knee[0] + 0.4 * toe_dir, knee[1], 1.6, 1.4, ramp, bias=0.05)
    s.selout(p3, ramp=ramp)
    # sabaton (pointed foot)
    fx = ankle[0]; fy = ankle[1]
    pts = [(fx - 1.8 * toe_dir, fy - 1.4), (fx + 0.8 * toe_dir, fy - 1.5), (fx + 3.8 * toe_dir, fy + 0.6), (fx + 3.8 * toe_dir, fy + 1.5), (fx - 2.0 * toe_dir, fy + 1.5)]
    if toe_dir < 0: pts = pts[::-1]
    p4 = s.poly(pts, ramp, bias=-0.15)
    s.selout(p4, ramp=ramp)

def knight_E(f=None):
    """f: pose dict"""
    f = f or {}
    bob = f.get('bob', 0)
    s = Spr(W, H)
    hx, hy = 12, 22 + bob           # hip
    sx, sy = 12.5, 14 + bob         # shoulder centre
    cape_sway = f.get('cape', 0)

    # ---- CAPE (behind) ----
    cpts = [(sx - 1, sy - 2.5), (sx + 1.5, sy - 1), (sx - 1.0, sy + 7), (sx - 2 + cape_sway * 0.5, sy + 13), (sx - 7.5 + cape_sway, sy + 13.5), (sx - 6.5 + cape_sway * 0.8, sy + 7), (sx - 4, sy + 1)]
    def cfold(x, y):
        return 0.35 * math.sin((x - y * 0.25) * 1.6)
    cp = s.poly(cpts, 'clothdk', bias=-0.05, fold=cfold)
    # tattered hem
    rnd = random.Random(7 + int(cape_sway * 3))
    for x in range(W):
        for y in range(H - 1, 0, -1):
            if s.p[y][x] == cp:
                if rnd.random() < 0.45: s.k[y][x] = None
                break
    s.selout(cp, ramp='clothdk')

    # ---- LEGS ----
    lf = f.get('legs', {'far': ((11, hy), (9.6, hy + 4.8), (9.2, 31)), 'near': ((13.4, hy), (14.9, hy + 4.8), (14.6, 31))})
    a, b, c = lf['far']; leg(s, a, b, c, 1, near=False)
    # tasset / chain skirt between legs
    sk = s.poly([(hx - 3.5, hy - 2), (hx + 3.8, hy - 2), (hx + 4.2, hy + 2.5), (hx - 3.8, hy + 2.5)], 'chain', bias=-0.05)
    for y in range(H):
        for x in range(W):
            if s.p[y][x] == sk and (x + y) % 2 == 0: s.k[y][x] = 's1'
    s.selout(sk, key='s0', sides='bottom')
    a, b, c = lf['near']; leg(s, a, b, c, 1, near=True)

    # ---- TORSO: breastplate ----
    tp = s.ellipse(sx + 0.8, sy + 3.4, 3.9, 4.8, 'steel', bias=-0.12)
    s.selout(tp, ramp='steel')
    # tabard front panel (crimson) over lower chest + skirt
    tb = s.poly([(sx + 0.8, sy + 2.0), (sx + 4.4, sy + 1.6), (sx + 4.9, sy + 7), (sx + 4.6, hy + 3.5), (sx + 1.2, hy + 3.5), (sx + 0.2, sy + 6)], 'cloth', bias=-0.05,
                fold=lambda x, y: 0.3 * math.sin(x * 1.9))
    s.selout(tb, ramp='cloth')
    # belt + buckle
    for x in range(int(sx - 3), int(sx + 6)):
        if s.k[hy - 2][x]: s.put(x, hy - 2, 'l1')
    s.put(sx + 3, hy - 2, 'g2'); s.put(sx + 4, hy - 2, 'g3'); s.put(sx + 3, hy - 3, 'g1')
    # bone cross on tabard
    cxx = int(sx + 3); cyy = int(sy + 4)
    for d in range(-1, 3): s.put(cxx, cyy + d, 'b2')
    s.put(cxx - 1, cyy, 'b2'); s.put(cxx + 1, cyy, 'b3')

    # ---- upper arm + pauldron ----
    ua = s.capsule(sx - 0.5, sy + 2, sx - 0.2, sy + 6.5, 1.6, 1.4, 'steel', bias=-0.15)
    s.selout(ua, ramp='steel')
    pa = s.ellipse(sx - 0.6, sy + 0.8, 3.7, 2.9, 'steel', bias=0.0, flat=0.1)
    # lames
    for x in range(int(sx - 5), int(sx + 4)):
        for ly in (int(sy + 1.8), int(sy + 3.3)):
            if s.p[ly][x] == pa: s.put(x, ly, 's1')
        if s.p[int(sy + 2.4)][x] == pa and s.k[int(sy + 2.4)][x] not in ('s1',): pass
    s.selout(pa, ramp='steel')
    s.put(sx - 0.5, sy - 1.5, 's5')  # specular

    # ---- gorget ----
    for x in range(int(sx - 1), int(sx + 4)):
        s.put(x, sy - 3, 'k2'); s.put(x, sy - 2, 's1' if x % 2 else 's0')

    # ---- GREAT HELM ----
    hcx, hcy = sx + 1.2, sy - 7.2 + f.get('head', 0)
    # cylinder body
    hp = s.newpart()
    for y in range(int(hcy - 3), int(hcy + 4)):
        for x in range(int(hcx - 3.8), int(hcx + 4.2)):
            nx = (x + 0.5 - hcx) / 4.1
            if abs(nx) > 1: continue
            top = y < hcy - 2
            nz = math.sqrt(max(0, 1 - nx * nx))
            nrm = norm((nx, -0.55 if top else 0.05, nz))
            i = sum(a * b for a, b in zip(nrm, LIGHT))
            s.put(x, y, s._ramp('steel', i, -0.12), hp)
    # domed top cap
    for x in range(int(hcx - 2.8), int(hcx + 3.5)):
        s.put(x, hcy - 4, 's3' if x < hcx else 's2', hp)
    s.put(hcx - 1, hcy - 4, 's4')
    # taper at the chin (front-bottom)
    s.put(hcx + 4.2, hcy + 4, None) if False else None
    s.selout(hp, ramp='steel')
    # eye slit (ocularium) — front half
    ey = int(hcy - 1)
    for x in range(int(hcx - 0.5), int(hcx + 4.2)):
        s.put(x, ey, 'k0')
        s.put(x, ey + 1, 's1' if s.k[ey + 1][x] else None)
    s.put(hcx - 1, ey, 's1')
    # brass cross: brow band + vertical strip at the face centre
    vx = int(hcx + 2.2)
    for y in range(int(hcy - 3), int(hcy + 4)):
        if y != ey: s.put(vx, y, 'g2' if y < ey else 'g1')
    for x in range(int(hcx - 0.5), int(hcx + 4.2)):
        s.put(x, ey - 1, 'g2' if x < vx else 'g1')
    s.put(vx, ey - 1, 'g3')
    # breathing holes
    for (x, y) in ((vx + 1, ey + 3), (vx + 1, ey + 2)):
        s.put(x, y, 'k0')
    # rivets on side
    s.put(hcx - 2, hcy + 2, 's3')

    # ---- PLUME / crest: horsehair flowing back ----
    ps = f.get('plume', 0)
    pts = [(hcx - 0.5, hcy - 5.4), (hcx + 1.5, hcy - 4.9), (hcx - 1.0, hcy - 3.6), (hcx - 3.8 + ps * 0.4, hcy - 1.5), (hcx - 6.5 + ps, hcy + 2.8), (hcx - 7.2 + ps, hcy - 0.2), (hcx - 4.8 + ps * 0.5, hcy - 4.4)]
    pl = s.poly(pts, 'cloth', bias=0.1, fold=lambda x, y: 0.4 * math.sin((x + y) * 1.7))
    s.selout(pl, ramp='cloth', sides='br')

    s.outline('k0')
    return s

if __name__ == '__main__':
    frames = [knight_E(), knight_E({'bob': 1, 'plume': 0.6, 'cape': 0.5})]
    sheet([frames], scale=10).save(sys.argv[1] if len(sys.argv) > 1 else '/tmp/k.png')
