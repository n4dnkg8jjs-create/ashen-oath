"""THE KNIGHT — 3D model on a posed skeleton, rendered to pixel art by sdf.py"""
import math, sys
import numpy as np
from sdf import *

def lerp3(a, b, t): return a + (b - a) * t

def leg_chain(hip, thigh_pitch, knee_bend, side):
    """pitch: + swings leg forward (+z). returns knee, ankle"""
    th = thigh_pitch
    knee = hip + V(side * 0.4, -10.2 * math.cos(th), 10.2 * math.sin(th))
    sh = th - knee_bend
    ankle = knee + V(0, -9.8 * math.cos(sh), 9.8 * math.sin(sh))
    return knee, ankle

def knight_scene(pose=None, sword_arm=False):
    p = dict(bob=0.0, breath=0.0, lt=0.0, lk=0.05, rt=0.0, rk=0.05, lift_l=0.0, lift_r=0.0,
             arm_swing=0.0, lean=0.0, cape=0.0, head_tilt=0.0, crouch=0.0)
    if pose: p.update(pose)
    S = Scene()
    B = p['bob'] - p['crouch']
    br = p['breath']
    ln = p['lean']            # forward lean (z shift of upper body)
    def up(v): return v + V(0, B, ln * (v[1] - 24) / 24 * 3)  # upper-body transform
    # ---------------- legs ----------------
    for side, th, kb, lift in ((-1, p['lt'], p['lk'], p['lift_l']), (1, p['rt'], p['rk'], p['lift_r'])):
        hip = V(side * 4.2, 22.5 + B * 0.6 + lift, 0)
        knee, ankle = leg_chain(hip, th, kb, side)
        knee = knee + V(0, lift * 0.3, 0)
        S.add(lambda P, a=hip, b=knee: sd_capsule(P, a, b, 3.6, 3.1), 'steel', 'leg%d' % side, 1.0)
        S.add(lambda P, a=knee, b=ankle: sd_capsule(P, a, b, 3.0, 2.5), 'steel', 'shin%d' % side, 0.6)
        kp = knee + V(0, 0.2, 1.4)
        S.add(lambda P, c=kp: sd_ellipsoid(P, c, V(3.3, 3.0, 2.6)), 'steel')
        S.add(lambda P, c=kp + V(side * 2.6, 0, -0.4): sd_ellipsoid(P, c, V(1.0, 2.4, 2.0)), 'steeldk')   # poleyn wing
        sp = ankle + V(0, -1.4, 1.8)
        fa = math.atan2(*(ankle - knee)[[2, 1]][::-1]) if False else 0
        S.add(lambda P, c=sp: sd_ellipsoid(P, c, V(2.7, 1.7, 4.6)), 'steeldk')                     # sabaton
        S.add(lambda P, c=ankle + V(0, 0.6, 0): sd_cyl(P, c, 2.6, 1.0, rr=0.6), 'steeldk')
    # ---------------- skirt of lames + tabard ----------------
    for i, (y, r) in enumerate(((26.4, 8.2), (24.3, 8.8), (22.2, 9.2))):
        S.add(lambda P, c=up(V(0, y, 0)), r=r: sd_cyl(P, c, r, 1.0, rr=0.9), 'steel')
    # tabard: front + back panels hanging below the belt
    def tab_mat(P):
        x = P[:, 0]; y = P[:, 1] - B
        return np.where((np.abs(x) < 1.0) & (y > 16) & (y < 23), 'bone', 'cloth')
    S.add(lambda P, c=up(V(0, 20.5, 8.6)): sd_sheet(P, c, V(4.4, 6.0, 0.5), R=rotX(-0.12), bend=0.03, folds=0.3, hem=1.2, seed=1), tab_mat)
    # ---------------- torso (surcoat painted over the cuirass) ----------------
    def torso_mat(P):
        x = P[:, 0]; y = P[:, 1] - B; z = P[:, 2]
        front = z > 2.5
        surcoat = front & (np.abs(x) < 4.6 + (y - 28) * 0.06) & (y < 39.5)
        cross = surcoat & (((np.abs(x) < 1.0) & (y > 28) & (y < 38)) | ((np.abs(y - 35) < 0.95) & (np.abs(x) < 3.3)))
        return np.where(cross, 'bone', np.where(surcoat, 'cloth', 'steel'))
    S.add(lambda P, c=up(V(0, 34.2 + br * 0.4, 0.6)): sd_ellipsoid(P, c, V(9.4, 8.6, 6.6)), torso_mat, 'torso', 1.5)
    S.add(lambda P, c=up(V(0, 29.0, 0.2)): sd_ellipsoid(P, c, V(8.0, 4.6, 6.0)), torso_mat, 'torso', 1.5)
    S.add(lambda P, c=up(V(0, 27.6, 0)): sd_torus(P, c, 8.3, 1.0), 'leather')                               # belt
    S.add(lambda P, c=up(V(0, 27.6, 9.2)): sd_box(P, c, V(1.5, 1.3, 0.6), rr=0.3), 'brass')                # buckle
    S.add(lambda P, c=up(V(0, 42.6 + br * 0.5, 0)): sd_cyl(P, c, 5.4, 1.7, rr=1.0), 'steeldk')              # gorget
    # ---------------- cape ----------------
    cp = p['cape']
    S.add(lambda P, c=up(V(0, 27.5, -7.6 - cp * 1.5)): sd_sheet(P, c, V(9.6 + cp * 0.5, 13.5, 0.7), R=rotX(0.16 + cp * 0.25), bend=-0.045, folds=0.9, fold_f=1.1, hem=2.2, seed=cp), 'cloth')
    S.add(lambda P, c=up(V(0, 40.8, -5.0)): sd_ellipsoid(P, c, V(10.8, 2.6, 3.4)), 'cloth')                 # cape collar
    # ---------------- pauldrons + arms ----------------
    for side in (-1, 1):
        sh = up(V(side * 10.2, 40.2 + br * 0.6, 0))
        S.add(lambda P, c=sh, s=side: sd_ellipsoid(P, c, V(6.2, 4.4, 6.0), R=rotZ(s * 0.38)), 'steel')
        S.add(lambda P, c=sh + V(side * 1.0, -3.2, 0), s=side: sd_ellipsoid(P, c, V(5.6, 2.8, 5.6), R=rotZ(s * 0.45)), 'steel')
        if side == -1 and not sword_arm:
            continue
        sw = p['arm_swing'] * side
        el = sh + V(side * 1.2, -8.5, math.sin(sw) * 3)
        wr = el + V(side * 0.2, -7.6, math.sin(sw) * 4 + 1.5)
        S.add(lambda P, a=sh + V(0, -2, 0), b=el: sd_capsule(P, a, b, 2.6, 2.3), 'steel', 'arm%d' % side, 0.6)
        S.add(lambda P, c=el: sd_sphere(P, c, 2.7), 'steeldk')
        S.add(lambda P, a=el, b=wr: sd_capsule(P, a, b, 2.3, 2.0), 'steel', 'farm%d' % side, 0.6)
        S.add(lambda P, c=wr + V(0, -1.2, 0.3): sd_ellipsoid(P, c, V(2.6, 3.0, 2.8)), 'steeldk')
    # ---------------- great helm ----------------
    hc = up(V(0, 51.2 + br * 0.5 + p['head_tilt'], 0.4))
    S.add(lambda P, c=hc: sd_cyl(P, c, 8.0, 7.6, rr=2.8), 'steel', 'helm', 0.0)
    S.add(lambda P, c=hc + V(0, -0.5, 5.2): sd_ellipsoid(P, c, V(6.4, 7.4, 3.3)), 'steel', 'helm', 1.2)   # face plate bulge
    S.add(lambda P, c=hc + V(0, 8.0, 0): sd_ellipsoid(P, c, V(1.3, 1.3, 6.4)), 'brass')                   # crest mount
    # plume (horsehair crest flowing back)
    pts = [hc + V(0, 8.8, 3.0), hc + V(0, 10.0, -1.5), hc + V(0, 8.8, -6.0), hc + V(0, 5.2, -9.5 - cp), hc + V(0, 0.5, -11.0 - cp * 1.5)]
    rad = [2.4, 3.2, 3.0, 2.5, 1.8]
    for i in range(len(pts) - 1):
        S.add(lambda P, a=pts[i], b=pts[i + 1], ra=rad[i], rb=rad[i + 1]: sd_capsule(P, a, b, ra, rb), 'cloth', 'plume', 1.0)
    def helm_mat(P):
        x = P[:, 0]; y = P[:, 1] - hc[1]; z = P[:, 2] - hc[2]
        front = z > 3.2
        slit = front & (np.abs(y - 0.4) < 1.15) & (np.abs(x) < 6.0) & (np.abs(x) > 0.9)
        cross = front & ((np.abs(x) < 1.0) | ((np.abs(y - 2.4) < 0.8) & (np.abs(x) < 6.6)))
        holes = front & (x > 2.0) & (x < 5.0) & (y < -2) & (y > -5) & ((np.round(x) + np.round(y)) % 2 == 0)
        lip = front & (y > -1.75) & (y <= -0.75) & (np.abs(x) < 6.0) & (np.abs(x) > 0.9)
        return np.where(slit | holes, 'black', np.where(cross, 'brass', np.where(lip, 'steelhi', 'steel')))
    # re-tag helm parts with the brass cross material
    for i, part in enumerate(S.parts):
        if part[2] == 'helm': S.parts[i] = (part[0], helm_mat, part[2], part[3])
    # visor slit + breaths (carved)

    return S

class Xform:
    """rotate/translate a whole scene (for rolls, falls)"""
    def __init__(self, scene, R, pivot, offset=V(0, 0, 0)):
        self.s = scene; self.R = R; self.pv = pivot; self.off = offset; self.parts = scene.parts
    def eval(self, P, want_mat=False):
        Q = (P - self.pv - self.off) @ self.R + self.pv
        return self.s.eval(Q, want_mat)

DIRS = {'S': 0.0, 'SE': -math.pi / 4, 'E': -math.pi / 2, 'NE': -3 * math.pi / 4, 'N': math.pi}
FW, FH, OX, OY = 60, 72, 30, 64

def run_pose(i, n=8):
    ph = i / n * math.tau
    s = math.sin(ph)
    return dict(lt=0.62 * s, rt=-0.62 * s,
                lk=0.1 + max(0.0, -math.sin(ph)) * 1.1 + 0.15, rk=0.1 + max(0.0, math.sin(ph)) * 1.1 + 0.15,
                lift_l=max(0, -math.cos(ph)) * 0.0, bob=abs(math.cos(ph)) * 1.2 - 0.6, arm_swing=-0.7 * s,
                lean=0.25, cape=0.7 + 0.25 * math.sin(ph * 2), breath=0.0)

def build_all():
    A = {}
    for d, yaw in DIRS.items():
        R = lambda sc: render(sc, FW, FH, OX, OY, yaw=yaw, ss=2)
        A[d + '_idle'] = [R(knight_scene(dict(breath=b, bob=-0.25 * b, cape=0.1 * b))) for b in (0.0, 0.5, 1.0, 0.5)]
        A[d + '_run'] = [R(knight_scene(run_pose(i))) for i in range(8)]
        A[d + '_hurt'] = [R(knight_scene(dict(lean=-0.35, head_tilt=0.6, lt=0.2, rt=-0.25, cape=0.4)))]
        A[d + '_attack'] = [R(knight_scene(dict(lean=0.45, crouch=1.0, lt=0.35, lk=0.5, rt=-0.3, rk=0.3, cape=0.5)))]
    # kneel / fallen / roll: side view only (flipped for west)
    yaw = DIRS['E']
    kneel = knight_scene(dict(lt=1.25, lk=1.55, rt=-0.15, rk=2.0, crouch=7.5, lean=0.5, cape=0.2, head_tilt=-0.6))
    A['kneel'] = [render(kneel, FW, FH, OX, OY, yaw=yaw)]
    fall = Xform(knight_scene(dict(lean=-0.1, cape=0.0, lt=0.2, rt=-0.1)), rotX(math.pi / 2 - 0.08), V(0, 4, 0), V(0, 0, 0))
    A['dead'] = [render(fall, 80, 48, 40, 40, yaw=DIRS['SE'] + 0.3)]
    ball = knight_scene(dict(lt=1.7, lk=2.4, rt=1.6, rk=2.4, crouch=11, lean=1.4, cape=0.2, arm_swing=1.2))
    A['roll'] = [render(Xform(ball, rotX(-k * math.pi / 2), V(0, 16, 2)), 56, 56, 28, 50, yaw=yaw) for k in range(4)]
    return A

def shoulder_px(yaw, side=-1):
    """screen offset (relative to the feet anchor) of the sword shoulder + whether it is camera-near"""
    Rm = rotY(yaw) @ rotX(-PITCH)
    right = Rm @ V(1, 0, 0); upv = Rm @ V(0, 1, 0); fwd = Rm @ V(0, 0, 1)
    p = V(side * 10.2, 37.5, 0.5)
    return [round(float(p @ right), 1), round(float(-(p @ upv)), 1), 1 if float(p @ fwd) > -2 else 0]

if __name__ == '__main__' and len(sys.argv) > 2 and sys.argv[2] == 'quick':
    fr = [render(knight_scene(), FW, FH, OX, OY, yaw=y) for y in (0, -math.pi / 4, -math.pi / 2, math.pi)]
    contact([fr], scale=6).save(sys.argv[1]); sys.exit()

if __name__ == '__main__' and len(sys.argv) > 2 and sys.argv[2] == 'all':
    import time, json, os
    t0 = time.time()
    A = build_all()
    print('rendered', sum(len(v) for v in A.values()), 'frames in', round(time.time() - t0, 1), 's')
    rows = [A['S_idle'][:1] + A['SE_idle'][:1] + A['E_idle'][:1] + A['NE_idle'][:1] + A['N_idle'][:1] + A['kneel'] + A['dead'],
            A['E_run'], A['S_run'], A['E_hurt'] + A['E_attack'] + A['SE_attack'] + A['roll']]
    contact(rows, scale=4).save(sys.argv[1])
    import pickle; pickle.dump(A, open('/tmp/claude-0/-home-user/253d9b63-bf08-5307-ae41-8197dbaac859/scratchpad/knightA.pkl', 'wb'))
    sys.exit()

if __name__ == '__main__':
    import time
    frames = []
    t0 = time.time()
    for yaw in (0, -math.pi / 4, -math.pi / 2, -3 * math.pi / 4, math.pi):
        rows = render(knight_scene(), 56, 68, 28, 62, yaw=yaw, ss=2)
        frames.append(rows)
    print('time', time.time() - t0)
    contact([frames], scale=6).save(sys.argv[1])
