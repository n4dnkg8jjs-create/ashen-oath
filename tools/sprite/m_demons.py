"""DEMONS — 3D models on posed skeletons, rendered by sdf.py.
Black flesh (demon ramp) + rim light, ember eyes/cracks, bone claws & horns.
"""
import math, sys
import numpy as np
from sdf import *

DIRS = {'S': 0.0, 'SE': -math.pi / 4, 'E': -math.pi / 2, 'NE': -3 * math.pi / 4, 'N': math.pi}

def chain(S, pts, radii, mat, group, k=1.0):
    for i in range(len(pts) - 1):
        S.add(lambda P, a=pts[i], b=pts[i + 1], ra=radii[i], rb=radii[i + 1]: sd_capsule(P, a, b, ra, rb), mat, group, k)

def fk(p, yaw, pitch, L):
    """direction: pitch from straight down (0) toward forward +z (+), yaw rotates around y"""
    d = V(math.sin(yaw) * math.sin(pitch), -math.cos(pitch), math.cos(yaw) * math.sin(pitch))
    return p + d * L

def bend(p0, p1, L1, L2, pole, flip=1):
    """2-bone IK: joint between p0 and p1, bending toward pole direction"""
    d = p1 - p0; dist = np.linalg.norm(d)
    dist = min(dist, L1 + L2 - 0.01)
    dn = d / (np.linalg.norm(d) + 1e-9)
    a = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)
    a = math.acos(max(-1, min(1, a)))
    pole = pole - dn * (pole @ dn); pole = pole / (np.linalg.norm(pole) + 1e-9)
    return p0 + (dn * math.cos(a) + pole * math.sin(a)) * L1

# =============================================================== HUSK
def husk_scene(p=None):
    q = dict(lean=0.42, bob=0.0, jaw=0.35, lstep=0.0, rstep=0.0, lhand=None, rhand=None, head_pitch=0.15, breath=0.0, twist=0.0, crouch=0.0)
    if p: q.update(p)
    S = Scene()
    B = q['bob'] - q['crouch']
    pel = V(0, 21 + B, 0)
    ln = q['lean']; tw = q['twist']
    spine = V(math.sin(tw) * 2, math.cos(ln), math.sin(ln))
    chest = pel + spine * 12.5
    neck = chest + V(0, 4.5, 3.0)
    head = neck + V(0, 3.0 + q['breath'] * 0.3, 4.2)
    R_t = rotX(-ln) @ rotY(tw)
    # ---------- legs (bony, slightly bent) ----------
    for side, step in ((-1, q['lstep']), (1, q['rstep'])):
        hip = pel + V(side * 3.6, -1, 0)
        foot = V(side * 4.6, 1.2, step * 7.5)
        foot = foot + V(0, max(0.0, -math.cos(step * 1.5)) * 0 + max(0, abs(step) < 0.2 and 0 or 0), 0)
        lift = max(0.0, q.get('lift' + ('l' if side < 0 else 'r'), 0.0))
        foot = foot + V(0, lift, 0)
        knee = bend(hip, foot, 10.5, 10.5, V(0, 0, 1))
        chain(S, [hip, knee, foot], [3.0, 2.0, 1.5], 'demon', 'leg%d' % side, 1.2)
        S.add(lambda P, c=foot + V(0, -0.6, 2.2): sd_ellipsoid(P, c, V(2.0, 1.2, 3.4)), 'demon', 'leg%d' % side, 1.0)
        for t in (-1, 0, 1):
            a = foot + V(t * 1.2, -0.6, 4.6); b = a + V(t * 0.4, -0.8, 1.8)
            S.add(lambda P, a=a, b=b: sd_capsule(P, a, b, 0.6, 0.25), 'claw')
    # ---------- torso ----------
    S.add(lambda P, c=pel: sd_ellipsoid(P, c, V(5.6, 3.6, 4.2)), 'demon', 'body', 2.0)
    S.add(lambda P, a=pel, b=chest: sd_capsule(P, a, b, 3.6, 4.4), 'demon', 'body', 2.0)
    rib_c = chest - spine * 2.5
    def chest_mat(P):
        rel = (P - rib_c) @ R_t
        x, y, z = rel[:, 0], rel[:, 1], rel[:, 2]
        crack = (z > 2.5) & (np.abs(x - 0.6 * np.sin(y * 1.3) - 0.8) < 0.65) & (y > -4.5) & (y < 4.5)
        return np.where(crack, 'ember', 'demon')
    S.add(lambda P, c=rib_c: sd_ellipsoid(P, c, V(7.4, 6.2 + q['breath'] * 0.3, 5.4), R=R_t.T), chest_mat, 'body', 2.0)
    for i in range(4):   # ribs ridges
        yy = -3.2 + i * 1.9
        S.add(lambda P, c=rib_c + R_t.T @ V(0, yy, 0.0): sd_torus(P, c, 6.6 - abs(i - 1.5) * 0.5, 0.55, Rm=R_t.T @ rotX(math.pi / 2) @ rotX(-math.pi / 2)), 'demon', 'body', 0.8)
    sh = {}
    for side in (-1, 1):
        sh[side] = chest + R_t.T @ V(side * 7.0, 0.5, -0.5)
        S.add(lambda P, c=sh[side]: sd_sphere(P, c, 3.4), 'demon', 'body', 2.2)
    S.add(lambda P, a=chest, b=neck: sd_capsule(P, a, b, 3.0, 2.2), 'demon', 'body', 1.5)
    # ---------- arms (long, clawed) ----------
    for side in (-1, 1):
        hand = q['lhand' if side < 0 else 'rhand']
        if hand is None: hand = V(side * 9.5, 8.5 + B, 6.0)
        el = bend(sh[side], hand, 10.5, 10.5, V(side * 0.6, 0, -1))
        chain(S, [sh[side], el, hand], [2.5, 1.9, 1.6], 'demon', 'arm%d' % side, 1.0)
        S.add(lambda P, c=hand: sd_ellipsoid(P, c, V(2.1, 2.4, 2.1)), 'demon', 'arm%d' % side, 1.0)
        dvec = nrm(hand - el)
        for t in (-1, 0, 1):
            off = V(t * 1.3, 0, 0)
            a = hand + dvec * 1.5 + off
            b = a + dvec * 3.5 + V(t * 0.6, 0, 0)
            c2 = b + nrm(dvec + V(0, 0, 0.8)) * 3.0
            S.add(lambda P, a=a, b=b: sd_capsule(P, a, b, 0.7, 0.45), 'claw')
            S.add(lambda P, a=b, b=c2: sd_capsule(P, a, b, 0.45, 0.15), 'claw')
    # ---------- head ----------
    hp = q['head_pitch']
    Rh = rotX(hp)
    S.add(lambda P, c=head: sd_ellipsoid(P, c, V(4.4, 4.6, 4.8), R=Rh), 'demon', 'head', 1.0)
    S.add(lambda P, c=head + V(0, 1.6, 2.6): sd_ellipsoid(P, c, V(4.4, 1.4, 2.4)), 'demon', 'head', 1.0)   # brow ridge
    jo = q['jaw']
    jaw_c = head + V(0, -3.2 - jo * 0.8, 2.4 + jo * 0.3)
    S.add(lambda P, c=jaw_c: sd_ellipsoid(P, c, V(3.6, 1.8, 3.2), R=rotX(jo * 0.4)), 'demon', 'head', 0.8)
    # maw (dark red) + teeth
    S.add(lambda P, c=head + V(0, -1.8 - jo * 0.4, 3.6): sd_ellipsoid(P, c, V(3.0, 0.9 + jo * 0.6, 1.6)), 'maw')
    for t in (-2, -1, 0, 1, 2):
        a = head + V(t * 1.15, -1.0, 4.9 - abs(t) * 0.35)
        S.add(lambda P, a=a, b=a + V(0, -1.3, 0): sd_capsule(P, a, b, 0.45, 0.15), 'teeth')
        a2 = jaw_c + V(t * 1.1, 1.5, 2.4 - abs(t) * 0.3)
        S.add(lambda P, a=a2, b=a2 + V(0, 1.1, 0): sd_capsule(P, a, b, 0.4, 0.12), 'teeth')
    for side in (-1, 1):   # eyes
        S.add(lambda P, c=head + V(side * 1.9, 0.6, 4.2): sd_ellipsoid(P, c, V(1.15, 0.7, 0.8)), 'ember')
    # horns sweeping back then up
    for side in (-1, 1):
        b0 = head + V(side * 2.8, 3.0, 0.5)
        pts = [b0, b0 + V(side * 2.5, 2.0, -2.0), b0 + V(side * 3.8, 5.0, -4.5), b0 + V(side * 3.2, 8.5, -5.5)]
        chain(S, pts, [1.4, 1.1, 0.75, 0.25], 'horn', 'horn%d' % side, 0.4)
    # loin rag
    S.add(lambda P, c=pel + V(0, -2.5, 4.2): sd_sheet(P, c, V(3.6, 3.6, 0.4), R=rotX(-0.15), bend=0.05, folds=0.4, hem=1.4, seed=2), 'rag')
    return S

def husk_frames(yaw, FW=64, FH=72, OX=32, OY=64):
    R = lambda q: render(husk_scene(q), FW, FH, OX, OY, yaw=yaw, ss=2)
    idle = [R(dict(breath=b, bob=-0.3 * b, jaw=0.3 + 0.15 * b)) for b in (0, 0.6, 1, 0.6)]
    walk = []
    for i in range(6):
        ph = i / 6 * math.tau; s = math.sin(ph)
        walk.append(R(dict(lstep=s, rstep=-s, liftl=max(0, math.cos(ph)) * 2.2, liftr=max(0, -math.cos(ph)) * 2.2,
                           bob=abs(math.sin(ph)) * 0.8 - 0.4, twist=0.12 * s, jaw=0.4,
                           lhand=V(-9.5, 8.5, 6 - 4 * s), rhand=V(9.5, 8.5, 6 + 4 * s))))
    attack = [
        R(dict(lean=0.1, jaw=1.2, head_pitch=-0.25, lstep=-0.5, rstep=0.3, rhand=V(10, 33, -6), lhand=V(-10, 26, -3), twist=-0.35)),
        R(dict(lean=0.75, jaw=1.4, head_pitch=0.3, lstep=0.6, rstep=-0.6, rhand=V(-3, 10, 15), lhand=V(-11, 12, 5), twist=0.4, crouch=2)),
        R(dict(lean=0.65, jaw=0.8, head_pitch=0.2, lstep=0.5, rstep=-0.5, rhand=V(-6, 8, 11), lhand=V(-10, 10, 6), twist=0.3, crouch=1.5)),
    ]
    hurt = [R(dict(lean=0.05, jaw=1.3, head_pitch=-0.5, lhand=V(-10, 14, -2), rhand=V(10, 14, -2), crouch=0.5))]
    return dict(idle=idle, walk=walk, attack=attack, hurt=hurt)

# =============================================================== IMP
def imp_scene(p=None):
    q = dict(bob=0.0, lean=0.75, jaw=0.6, wing=0.0, stride=0.0, crouch=0.0, arms=0.0, tail=0.0, leap=0.0)
    if p: q.update(p)
    S = Scene()
    B = q['bob'] - q['crouch']
    pel = V(0, 14 + B, 0)
    ln = q['lean']
    spine = V(0, math.cos(ln), math.sin(ln))
    chest = pel + spine * 8.5
    head = chest + V(0, 4.0, 4.5 + q['leap'] * 1.5)
    Rt = rotX(-ln)
    # legs: crouched digitigrade
    for side in (-1, 1):
        st = q['stride'] * side
        hip = pel + V(side * 3.2, 0, 0)
        foot = V(side * 5.0, 1.0 + max(0, st) * 2.0, st * 5.5 - q['leap'] * 6) + V(0, q['leap'] * 4, 0)
        knee = bend(hip, foot, 7.5, 8.0, V(side * 0.5, 0.3, 1))
        chain(S, [hip, knee, foot], [2.6, 1.7, 1.3], 'demon', 'leg%d' % side, 1.0)
        S.add(lambda P, c=foot + V(0, -0.4, 1.6): sd_ellipsoid(P, c, V(1.6, 1.0, 2.8)), 'demon', 'leg%d' % side, 1.0)
        for t in (-1, 0, 1):
            a = foot + V(t * 1.0, -0.5, 3.8)
            S.add(lambda P, a=a, b=a + V(0, -0.6, 1.4): sd_capsule(P, a, b, 0.5, 0.2), 'claw')
    # body
    S.add(lambda P, c=pel: sd_ellipsoid(P, c, V(4.2, 3.2, 3.6)), 'demon', 'body', 1.8)
    S.add(lambda P, a=pel, b=chest: sd_capsule(P, a, b, 3.2, 4.2), 'demon', 'body', 1.8)
    def chest_mat(P):
        rel = (P - chest) @ Rt
        crack = (rel[:, 2] > 2.2) & (np.abs(rel[:, 0] + 0.5 * np.sin(rel[:, 1] * 1.8)) < 0.55) & (np.abs(rel[:, 1]) < 3.2)
        return np.where(crack, 'ember', 'demon')
    S.add(lambda P, c=chest: sd_ellipsoid(P, c, V(5.6, 4.6, 4.4), R=Rt.T), chest_mat, 'body', 1.8)
    # tail
    tw = q['tail']
    pts = [pel + V(0, -0.5, -3), pel + V(2 + tw, -2, -8), pel + V(5 + tw * 2, 0, -12), pel + V(4 + tw * 3, 4, -15)]
    chain(S, pts, [1.6, 1.1, 0.8, 0.5], 'demon', 'tail', 0.8)
    S.add(lambda P, c=pts[-1] + V(0, 1.2, -0.6): sd_ellipsoid(P, c, V(1.5, 1.8, 0.6)), 'claw')
    # wings (membrane sheets + bone struts)
    for side in (-1, 1):
        root = chest + V(side * 3.5, 2.5, -3.0)
        w = q['wing']
        tip = root + V(side * 13, 10 + w * 7, -5)
        mid = root + V(side * 7, 9 + w * 5, -4)
        chain(S, [root, mid, tip], [1.1, 0.8, 0.3], 'demon', 'wing%d' % side, 0.5)
        c = root + V(side * 6.5, 4.0 + w * 3, -4.2)
        Rw = rotY(-side * 0.35) @ rotZ(side * (0.5 + w * 0.35))
        S.add(lambda P, c=c, Rw=Rw: sd_sheet(P, c, V(6.5, 5.0, 0.4), R=Rw, bend=0.02, folds=0.0, hem=2.8, seed=0.7), 'wing')
    # arms
    sh = {s2: chest + Rt.T @ V(s2 * 5.0, 1.0, 0) for s2 in (-1, 1)}
    for side in (-1, 1):
        hand = V(side * 6.5, 4 + B + q['arms'] * 8, 8 + q['arms'] * 4 + q['leap'] * 6)
        el = bend(sh[side], hand, 6.5, 6.5, V(side, 0, -0.5))
        chain(S, [sh[side], el, hand], [1.9, 1.4, 1.2], 'demon', 'arm%d' % side, 0.9)
        dv = nrm(hand - el)
        for t in (-1, 0, 1):
            a = hand + dv * 1.0 + V(t * 1.0, 0, 0)
            S.add(lambda P, a=a, b=a + dv * 3.2 + V(t * 0.5, -0.6, 0.8): sd_capsule(P, a, b, 0.55, 0.15), 'claw')
    # head: big, round, grinning
    S.add(lambda P, c=head: sd_ellipsoid(P, c, V(4.6, 4.2, 4.4)), 'demon', 'head', 1.0)
    jo = q['jaw']
    S.add(lambda P, c=head + V(0, -2.4 - jo * 0.6, 1.6): sd_ellipsoid(P, c, V(4.0, 1.6, 3.4)), 'demon', 'head', 0.8)
    S.add(lambda P, c=head + V(0, -1.3 - jo * 0.3, 3.4): sd_ellipsoid(P, c, V(3.4, 0.7 + jo * 0.5, 1.5)), 'maw')
    for t in (-2.5, -1.25, 0, 1.25, 2.5):
        a = head + V(t, -0.6, 4.3 - abs(t) * 0.35)
        S.add(lambda P, a=a: sd_capsule(P, a, a + V(0, -1.0, 0.1), 0.42, 0.1), 'teeth')
    for side in (-1, 1):
        S.add(lambda P, c=head + V(side * 1.8, 1.0, 3.6): sd_ellipsoid(P, c, V(1.2, 0.8, 0.8)), 'ember')
        # pointed ears + horns
        e0 = head + V(side * 4.0, 0.8, -0.5)
        chain(S, [e0, e0 + V(side * 3.5, 2.5, -1.5)], [1.3, 0.3], 'demon', 'ear%d' % side, 0.5)
        h0 = head + V(side * 2.0, 3.4, 0.5)
        chain(S, [h0, h0 + V(side * 1.0, 2.8, -1.5), h0 + V(side * 0.5, 4.5, -3.2)], [1.0, 0.6, 0.2], 'horn', 'horn%d' % side, 0.3)
    return S

def imp_frames(yaw, FW=72, FH=64, OX=36, OY=56):
    R = lambda q: render(imp_scene(q), FW, FH, OX, OY, yaw=yaw, scale=1.3)
    run = [R(dict(stride=math.sin(i / 4 * math.tau), bob=abs(math.cos(i / 4 * math.tau)) * 1.5 - 0.5,
                  wing=0.25 * math.sin(i / 4 * math.tau), tail=math.sin(i / 4 * math.tau), jaw=0.7)) for i in range(4)]
    crouch = [R(dict(crouch=4, lean=1.0, jaw=1.3, wing=0.5, arms=-0.2))]
    leap = [R(dict(leap=1.0, lean=1.25, jaw=1.6, wing=0.9, arms=0.6, tail=1.5, bob=4))]
    return dict(run=run, crouch=crouch, leap=leap)

# =============================================================== BRUTE
def brute_scene(p=None):
    q = dict(bob=0.0, jaw=0.4, lstep=0.0, rstep=0.0, fists=None, lean=0.35, crouch=0.0, breath=0.0)
    if p: q.update(p)
    S = Scene()
    B = q['bob'] - q['crouch']
    pel = V(0, 22 + B, 0)
    ln = q['lean']; Rt = rotX(-ln)
    spine = V(0, math.cos(ln), math.sin(ln))
    chest = pel + spine * 14
    head = chest + V(0, 3.0, 8.5)
    for side, step in ((-1, q['lstep']), (1, q['rstep'])):
        hip = pel + V(side * 6.5, 0, 0)
        foot = V(side * 8.0, 2.0 + max(0.0, step) * 2, step * 7)
        knee = bend(hip, foot, 11, 11, V(0, 0, 1))
        chain(S, [hip, knee, foot], [5.5, 4.2, 3.3], 'demon', 'leg%d' % side, 1.5)
        S.add(lambda P, c=foot + V(0, -0.5, 2.5): sd_ellipsoid(P, c, V(4.0, 2.4, 5.0)), 'demon', 'leg%d' % side, 1.5)
        for t in (-1, 0, 1):
            a = foot + V(t * 2.0, -1.0, 6.8)
            S.add(lambda P, a=a: sd_capsule(P, a, a + V(0, -0.8, 1.8), 0.9, 0.3), 'claw')
    S.add(lambda P, c=pel: sd_ellipsoid(P, c, V(9.0, 6.0, 7.0)), 'demon', 'body', 3.0)
    S.add(lambda P, a=pel, b=chest: sd_capsule(P, a, b, 7.5, 10), 'demon', 'body', 3.0)
    def chest_mat(P):
        rel = (P - chest) @ Rt
        x, y, z = rel[:, 0], rel[:, 1], rel[:, 2]
        front = z > 4
        rune = front & ((np.abs(np.abs(x) - (3.5 - y * 0.6)) < 0.7) & (y > -6) & (y < 4) | ((np.abs(y + 1.5) < 0.6) & (np.abs(x) < 4.5)) | ((np.abs(x) < 0.6) & (y < -1) & (y > -8)))
        return np.where(rune, 'ember', 'demon')
    S.add(lambda P, c=chest: sd_ellipsoid(P, c, V(13.5, 10.5 + q['breath'] * 0.4, 9.5), R=Rt.T), chest_mat, 'body', 3.0)
    sh = {}
    for side in (-1, 1):
        sh[side] = chest + Rt.T @ V(side * 13, 4, -1)
        S.add(lambda P, c=sh[side]: sd_sphere(P, c, 7.0), 'demon', 'body', 3.0)   # huge shoulders
        # spines on the shoulders
        for k, off in enumerate((V(-1, 5.5, -2), V(1.5, 5, -4.5))):
            a = sh[side] + V(side * off[0], off[1], off[2])
            S.add(lambda P, a=a, b=a + V(side * 1.5, 4.5, -2): sd_capsule(P, a, b, 1.3, 0.2), 'horn')
    S.add(lambda P, c=chest + V(0, 4, -3): sd_ellipsoid(P, c, V(9, 5, 7)), 'demon', 'body', 3.0)   # hump
    fists = q['fists']
    for side in (-1, 1):
        f = fists[side] if fists else V(side * 16, 13 + B, 7)
        el = bend(sh[side], f, 12, 12, V(side, -0.2, -0.6))
        chain(S, [sh[side], el, f], [5.2, 4.6, 4.2], 'demon', 'arm%d' % side, 1.5)
        S.add(lambda P, c=f: sd_ellipsoid(P, c, V(5.2, 5.0, 5.2)), 'demon', 'arm%d' % side, 1.5)
        for t in (-1, 0, 1):
            a = f + V(t * 2.4, -2.5, 4)
            S.add(lambda P, a=a: sd_capsule(P, a, a + V(0, -1.2, 1.2), 1.0, 0.35), 'claw')
    # small head sunk low, with great forward-curving horns
    S.add(lambda P, c=head: sd_ellipsoid(P, c, V(5.0, 4.8, 5.2)), 'demon', 'head', 1.5)
    jo = q['jaw']
    S.add(lambda P, c=head + V(0, -3.4 - jo, 2.5): sd_ellipsoid(P, c, V(5.2, 2.4, 4.2)), 'demon', 'head', 1.2)
    S.add(lambda P, c=head + V(0, -2.2 - jo * 0.5, 4.4): sd_ellipsoid(P, c, V(4.0, 0.9 + jo * 0.7, 1.8)), 'maw')
    for t in (-3, -1.5, 0, 1.5, 3):
        a = head + V(t, -3.8 - jo, 6.2 - abs(t) * 0.3)
        S.add(lambda P, a=a: sd_capsule(P, a, a + V(0, 2.0, 0), 0.6, 0.15), 'teeth')   # tusks up from the jaw
    for side in (-1, 1):
        S.add(lambda P, c=head + V(side * 2.2, 0.8, 4.4): sd_ellipsoid(P, c, V(1.3, 0.8, 0.8)), 'ember')
        h0 = head + V(side * 4.0, 2.5, 0)
        pts = [h0, h0 + V(side * 5, 2.5, -1), h0 + V(side * 9, 6, 1), h0 + V(side * 9.5, 10, 5), h0 + V(side * 7.5, 11.5, 8)]
        chain(S, pts, [2.3, 1.9, 1.5, 1.0, 0.3], 'horn', 'horn%d' % side, 0.5)
    S.add(lambda P, c=pel + V(0, -3, 6.5): sd_sheet(P, c, V(6, 5, 0.6), R=rotX(-0.2), folds=0.6, hem=2, seed=4), 'rag')
    return S

def brute_frames(yaw, FW=96, FH=92, OX=48, OY=82):
    R = lambda q: render(brute_scene(q), FW, FH, OX, OY, yaw=yaw)
    idle = [R(dict(breath=0)), R(dict(breath=1, bob=-0.6, jaw=0.6))]
    walk = []
    for i in range(4):
        s = math.sin(i / 4 * math.tau)
        walk.append(R(dict(lstep=s, rstep=-s, bob=abs(s) * 1 - 0.5, fists={-1: V(-16, 13, 7 - 5 * s), 1: V(16, 13, 7 + 5 * s)})))
    slam = [R(dict(lean=-0.2, jaw=1.4, fists={-1: V(-13, 46, -7), 1: V(13, 46, -7)}, bob=1)),
            R(dict(lean=0.95, jaw=1.0, crouch=5, lstep=0.4, rstep=-0.3, fists={-1: V(-6, 5, 22), 1: V(6, 5, 22)}))]
    return dict(idle=idle, walk=walk, slam=slam)

# =============================================================== HOLLOW PRIEST
def priest_scene(p=None):
    q = dict(bob=0.0, sway=0.0, cast=0.0, orb=0.0)
    if p: q.update(p)
    S = Scene()
    B = q['bob']; sw = q['sway']
    chest = V(sw * 0.5, 31 + B, 0)
    head = chest + V(0, 9, 1.5)
    # robe: flared cone with folds and ragged hem
    def robe_d(P):
        c = V(sw * 0.2, 0, 0)
        q2 = P - c
        y = q2[:, 1]
        r = 5.5 + np.clip((30 - y) / 30, 0, 1) ** 1.3 * 7.5
        ang = np.arctan2(q2[:, 2], q2[:, 0])
        r = r + np.sin(ang * 7 + sw) * 0.6 * np.clip((30 - y) / 30, 0, 1)
        d_side = np.sqrt(q2[:, 0] ** 2 + q2[:, 2] ** 2) - r
        hem = 0.6 + np.abs(np.sin(ang * 5 + 1.3)) * 2.2
        d_y = np.maximum(hem - y, y - 31)
        return np.maximum(d_side, d_y) * 0.7
    S.add(robe_d, 'robe', 'body', 2.0)
    S.add(lambda P, c=chest: sd_ellipsoid(P, c, V(7.2, 6.0, 5.6)), 'robe', 'body', 2.0)
    # ribs showing through a torn opening + sickly sigil
    S.add(lambda P, c=chest + V(0, -1, 4.8): sd_ellipsoid(P, c, V(2.6, 4.0, 1.4)), lambda P: np.where(np.abs(np.sin((P[:, 1] - chest[1]) * 2.2)) > 0.55, 'bone', 'black'))
    S.add(lambda P, c=chest + V(0, 1.5, 6.0): sd_ellipsoid(P, c, V(1.2, 1.2, 0.6)), 'blight')
    # sleeves + skeletal hands
    for side in (-1, 1):
        sh = chest + V(side * 6.5, 2, 0)
        if side == 1 and q['cast'] > 0:
            hand = sh + V(2.5, 9 * q['cast'] + 2, 6 - q['cast'] * 1)
        else:
            hand = sh + V(side * 1.5, -11, 4.5)
        el = bend(sh, hand, 7, 7.5, V(side, 0, -1))
        chain(S, [sh, el, hand], [2.6, 2.9, 3.6], 'robe', 'arm%d' % side, 1.0)
        dv = nrm(hand - el)
        hb = hand + dv * 2.2
        S.add(lambda P, c=hb: sd_ellipsoid(P, c, V(1.4, 1.6, 1.4)), 'bone')
        for t in (-1, 0, 1):
            a = hb + dv * 0.8 + V(t * 0.8, 0, 0)
            S.add(lambda P, a=a, b=a + dv * 3.0 + V(t * 0.4, 0, 0.6): sd_capsule(P, a, b, 0.4, 0.15), 'bone')
        if side == 1 and q['orb'] > 0:
            S.add(lambda P, c=hb + dv * 4.5 + V(0, 2, 0), r=q['orb']: sd_sphere(P, c, r), 'blight')
    # hood (shell) with a void face and two sickly eyes
    S.add(lambda P, c=head: sd_ellipsoid(P, c, V(5.6, 6.2, 5.8)), 'hood', 'hood', 1.0)
    S.add(lambda P, c=head + V(0, 3.5, -3): sd_ellipsoid(P, c, V(3.0, 4.5, 3.0)), 'hood', 'hood', 2.0)   # pointed back
    S.sub(lambda P, c=head + V(0, -0.8, 5.6): sd_ellipsoid(P, c, V(3.4, 4.0, 3.2)))
    S.add(lambda P, c=head + V(0, -0.8, 1.2): sd_ellipsoid(P, c, V(3.3, 3.8, 3.0)), 'black')
    for side in (-1, 1):
        S.add(lambda P, c=head + V(side * 1.4, 0.0, 3.9): sd_sphere(P, c, 0.75), 'blight')
        # antlers through the hood
        a0 = head + V(side * 3.5, 4.0, -0.5)
        a1 = a0 + V(side * 3.0, 5.0, -1.0); a2 = a1 + V(side * 3.5, 4.0, -2.0); a3 = a1 + V(side * 0.5, 4.5, 1.5)
        a4 = a0 + V(side * 1.5, 2.5, 0) ; a5 = a4 + V(side * 3.5, 1.5, 1.5)
        chain(S, [a0, a1, a2], [1.0, 0.7, 0.25], 'horn', 'ant%d' % side, 0.4)
        chain(S, [a1, a3], [0.6, 0.2], 'horn', 'ant%d' % side, 0.3)
        chain(S, [a4, a5], [0.6, 0.2], 'horn', 'ant%d' % side, 0.3)
    return S

def priest_frames(yaw, FW=56, FH=76, OX=28, OY=68):
    R = lambda q: render(priest_scene(q), FW, FH, OX, OY, yaw=yaw)
    idle = [R(dict(sway=math.sin(i / 4 * math.tau) * 1.2, bob=-abs(math.sin(i / 4 * math.tau)) * 0.6)) for i in range(4)]
    cast = [R(dict(cast=0.6, orb=1.2)), R(dict(cast=1.0, orb=2.2, bob=0.5)), R(dict(cast=0.3, orb=0.0))]
    return dict(idle=idle, cast=cast)

# =============================================================== THE ASHEN SOVEREIGN
def basis(ydir, hint=V(0, 0, 1)):
    y = nrm(ydir); x = nrm(np.cross(hint, y)) if abs(hint @ y) < 0.95 else nrm(np.cross(V(1, 0, 0), y))
    z = np.cross(x, y)
    return np.stack([x, y, z], 1)   # columns = local axes

def sovereign_scene(p=None):
    q = dict(bob=0.0, lstep=0.0, rstep=0.0, lean=0.1, jaw=0.4, sword='plant', breath=0.0, crouch=0.0, cape=0.0)
    if p: q.update(p)
    S = Scene()
    B = q['bob'] - q['crouch']
    pel = V(0, 25 + B, 0)
    ln = q['lean']; Rt = rotX(-ln)
    spine = V(0, math.cos(ln), math.sin(ln))
    chest = pel + spine * 13
    head = chest + V(0, 15.5, 2.5 + ln * 5)
    # legs: blackened iron
    for side, step in ((-1, q['lstep']), (1, q['rstep'])):
        hip = pel + V(side * 5, -1, 0)
        foot = V(side * 6.0, 2.2 + max(0.0, step) * 2, step * 7)
        knee = bend(hip, foot, 12, 12, V(0, 0, 1))
        chain(S, [hip, knee, foot], [4.4, 3.6, 3.0], 'iron', 'leg%d' % side, 1.0)
        S.add(lambda P, c=knee + V(0, 0, 2): sd_ellipsoid(P, c, V(3.8, 3.4, 3.0)), 'iron')
        S.add(lambda P, c=foot + V(0, -0.8, 2.2): sd_ellipsoid(P, c, V(3.4, 2.2, 5.0)), 'iron')
    # skirt of lames + loin cloth
    for i, (y, r) in enumerate(((27.5, 9.5), (25.0, 10.2), (22.5, 10.8))):
        S.add(lambda P, c=pel + V(0, y - 25, 0), r=r: sd_cyl(P, c, r, 1.2, rr=1.0), 'iron')
    S.add(lambda P, c=pel + V(0, -5, 10.5): sd_sheet(P, c, V(5, 7.5, 0.5), R=rotX(-0.15), folds=0.5, hem=2.5, seed=3), 'mantle')
    # cuirass with a cracked molten core
    def core_mat(P):
        rel = (P - chest) @ Rt
        x, y, z = rel[:, 0], rel[:, 1], rel[:, 2]
        r = np.sqrt(x ** 2 + (y - 1) ** 2)
        core = (z > 5) & (r < 2.2)
        crack = (z > 4) & (((np.abs(np.sin(np.arctan2(y - 1, x) * 3.0)) < 0.18) & (r < 6.5)) )
        gold = (z > 3) & (np.abs(y + 6.2) < 0.8)
        return np.where(core, 'ember', np.where(crack, 'emberdim', np.where(gold, 'gold', 'iron')))
    S.add(lambda P, c=chest: sd_ellipsoid(P, c, V(12, 10.5 + q['breath'] * 0.3, 8.5), R=Rt.T), core_mat, 'torso', 2.0)
    S.add(lambda P, c=pel + spine * 5: sd_ellipsoid(P, c, V(9.5, 6, 7)), 'iron', 'torso', 2.0)
    # mantle (big crimson cloak) + dark fur collar
    cp = q['cape']
    S.add(lambda P, c=chest + V(0, -8, -10 - cp): sd_sheet(P, c, V(14 + cp, 21, 0.9), R=rotX(0.12 + cp * 0.05), bend=-0.035, folds=1.3, fold_f=0.8, hem=3.5, seed=cp), 'mantle')
    S.add(lambda P, c=chest + V(0, 9.5, -1.5): sd_torus(P, c, 7.5, 2.6), 'demon', 'collar', 1.0)
    S.add(lambda P, a=chest + V(0, 9, 0), b=head + V(0, -4, -1): sd_capsule(P, a, b, 3.6, 3.0), 'demon', 'collar', 1.0)
    sh = {}
    for side in (-1, 1):
        sh[side] = chest + Rt.T @ V(side * 13.5, 6, -0.5)
        S.add(lambda P, c=sh[side], s=side: sd_ellipsoid(P, c, V(7.4, 5.2, 7.0), R=rotZ(s * 0.35)), 'iron')
        S.add(lambda P, c=sh[side] + V(side * 1.2, -3.8, 0), s=side: sd_ellipsoid(P, c, V(6.6, 3.2, 6.4), R=rotZ(s * 0.45)), 'iron')
        for k, off in enumerate((V(-2.5, 4.0, 1.5), V(1.0, 4.5, -1.5), V(3.5, 3.0, 1.0))):
            a0 = sh[side] + V(side * off[0], off[1], off[2])
            S.add(lambda P, a=a0, b=a0 + V(side * 1.2, 5.5 - k, -0.5): sd_capsule(P, a, b, 1.2, 0.15), 'horn')
    # arms + greatsword
    sw = q['sword']
    if sw == 'plant':
        grip = chest + V(0, -7, 11); blade_dir = nrm(V(0, -1, 0.12)); hands = [grip + V(-1.8, 1.5, 0), grip + V(1.8, 0, 0)]
    elif sw == 'carry':
        grip = V(14, 16 + B, 7); blade_dir = nrm(V(0.2, -0.3, 1)); hands = [None, grip]
    elif sw == 'raise':
        grip = head + V(0, 8, -6); blade_dir = nrm(V(0, 0.6, -1)); hands = [grip + V(-1.8, 0, 0), grip + V(1.8, 0, 0)]
    else:  # 'slam'
        grip = pel + V(0, -2, 16); blade_dir = nrm(V(0, -0.35, 1)); hands = [grip + V(-1.8, 0, -1.5), grip + V(1.8, 0, 0)]
    for side, hnd in zip((-1, 1), hands):
        if hnd is None: hnd = V(side * 15, 14 + B, 5)
        el = bend(sh[side], hnd, 11, 11, V(side, -0.3, -0.8))
        chain(S, [sh[side], el, hnd], [3.6, 3.1, 2.8], 'iron', 'arm%d' % side, 1.0)
        S.add(lambda P, c=el: sd_sphere(P, c, 3.4), 'iron')
        S.add(lambda P, c=hnd: sd_ellipsoid(P, c, V(3.2, 3.4, 3.2)), 'iron')
    Rb = basis(blade_dir)
    L = 30 if sw == 'plant' else 38
    def blade_mat(P):
        rel = (P - grip) @ Rb
        edge = np.abs(rel[:, 0]) > 2.1
        return np.where(edge, 'ember', 'steeldk')
    S.add(lambda P, c=grip + blade_dir * (4 + L / 2): sd_box(P, c, V(2.9, L / 2, 0.7), R=Rb, rr=0.3), blade_mat)
    S.add(lambda P, c=grip + blade_dir * (L + 4): sd_ellipsoid(P, c, V(2.0, 3.5, 0.7), R=Rb), blade_mat)
    S.add(lambda P, c=grip + blade_dir * 3.2: sd_box(P, c, V(8.5, 1.2, 1.4), R=Rb, rr=0.5), 'gold')   # crossguard
    S.add(lambda P, c=grip - blade_dir * 2.5: sd_box(P, c, V(1.3, 5.0, 1.3), R=Rb, rr=0.5), 'leather')
    S.add(lambda P, c=grip - blade_dir * 8.0: sd_sphere(P, c, 2.2), 'gold')
    # head: horned demon skull, crown, ember eyes, maw
    S.add(lambda P, c=head: sd_ellipsoid(P, c, V(5.6, 6.2, 5.6)), 'demon', 'head', 1.0)
    jo = q['jaw']
    S.add(lambda P, c=head + V(0, -4.4 - jo * 0.8, 2.6): sd_ellipsoid(P, c, V(4.4, 2.4, 3.8)), 'demon', 'head', 1.0)
    S.add(lambda P, c=head + V(0, -2.9 - jo * 0.4, 4.6): sd_ellipsoid(P, c, V(3.6, 0.9 + jo * 0.6, 1.8)), 'maw')
    for t in (-2.4, -1.2, 0, 1.2, 2.4):
        a0 = head + V(t, -2.2, 5.8 - abs(t) * 0.35)
        S.add(lambda P, a=a0: sd_capsule(P, a, a + V(0, -1.4, 0), 0.5, 0.12), 'teeth')
    for side in (-1, 1):
        S.add(lambda P, c=head + V(side * 2.2, 0.4, 5.0): sd_ellipsoid(P, c, V(1.4, 0.8, 0.9)), 'ember')
        h0 = head + V(side * 4.5, 3.5, -0.5)
        pts = [h0, h0 + V(side * 6, 2, -2), h0 + V(side * 10, 7, -2), h0 + V(side * 10, 13, 1), h0 + V(side * 8, 16, 3)]
        chain(S, pts, [2.4, 2.0, 1.5, 0.9, 0.25], 'horn', 'horn%d' % side, 0.5)
    S.add(lambda P, c=head + V(0, 4.8, 0): sd_torus(P, c, 5.4, 1.0), 'gold')
    for k in range(7):
        ang = k / 7 * math.tau + 0.2
        b0 = head + V(math.sin(ang) * 5.4, 5.2, math.cos(ang) * 5.4)
        h = 4.5 if k in (0, 6) else 3.2
        S.add(lambda P, a=b0, b=b0 + V(0, h, 0): sd_capsule(P, a, b, 0.9, 0.2), 'gold')
    return S

def sovereign_frames(yaw, FW=176, FH=176, OX=88, OY=146, scale=1.45):
    R = lambda q: render(sovereign_scene(q), FW, FH, OX, OY, yaw=yaw, scale=scale)
    idle = [R(dict()), R(dict(breath=1, bob=-0.5, jaw=0.6, cape=0.5))]
    walk = []
    for i in range(4):
        s = math.sin(i / 4 * math.tau)
        walk.append(R(dict(lstep=s, rstep=-s, bob=abs(s) - 0.5, sword='carry', cape=0.6 + 0.3 * s)))
    slam = [R(dict(sword='raise', lean=-0.1, jaw=1.3, bob=1)), R(dict(sword='slam', lean=0.5, crouch=4, jaw=1.0, lstep=0.4, rstep=-0.4, cape=1))]
    return dict(idle=idle, walk=walk, slam=slam)

if __name__ == '__main__':
    which = sys.argv[2] if len(sys.argv) > 2 else 'husk'
    import time; t0 = time.time()
    if which == 'husk':
        fr = [render(husk_scene(), 64, 72, 32, 64, yaw=y) for y in DIRS.values()]
        F = husk_frames(DIRS['SE'])
        contact([fr, F['walk'][:3] + F['attack'] + F['hurt']], scale=6).save(sys.argv[1])
    if which == 'boss':
        F = sovereign_frames(DIRS['SE'])
        contact([F['idle'][:1] + F['walk'][:1] + F['slam']], scale=3).save(sys.argv[1])
    if which == 'others':
        y = DIRS['SE']
        I = imp_frames(y); Bf = brute_frames(y); Pf = priest_frames(y)
        contact([I['run'] + I['crouch'] + I['leap'], Bf['idle'][:1] + Bf['walk'][:1] + Bf['slam'], Pf['idle'][:2] + Pf['cast'][:2]], scale=4).save(sys.argv[1])
    print('t', round(time.time() - t0, 1))
