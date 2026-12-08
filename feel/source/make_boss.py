"""The demon boss: a hulking horned brute with the head of a black ram, for a top-down pixel-art game.

Run:  python3 make_boss.py        (stands alone: needs only Pillow and numpy. The previews put the knight beside him for scale,
                                    read from knight_sheet.json and its sheet if they are there.)

Built short and heavy in the chunky style of the reference: a big black ram's head with dark eyes in deep sockets (a dull glint
in each), great ridged horns curling back, down and round beside the face and out to pale points, a hump of black wool over the
shoulders, a barrel chest, long thick arms ending in heavy three-clawed hands, iron manacles, a tattered hide loincloth on an
iron belt, short ram's legs bending back at the hock onto cloven hooves.

How it is made (the 'sculptor', below, is shared with make_demon.py):
  - A 3D skeleton is posed every frame and turned to eight facings (never mirrored).
  - The body is sculpted on it from round shapes (tapered capsules, ellipsoids, tori), each of a material. Parts that grow from one
    another (arm from shoulder, thigh from hip, neck from chest, horn segment from horn segment) melt together with a smooth union,
    so the whole flesh is ONE surface with one continuous shading: no seam and no line where a limb meets the body.
  - A ray is marched through every pixel to that surface (sphere tracing a signed distance field); its normal is lit from the upper
    left, the light smoothed a pixel within each sheet of surface and cut into the material's three flat tones (and a rare
    highlight), with a little ambient occlusion in real creases only; a majority filter settles the tones into chunky clusters.
  - Inside the figure, shapes are told apart by tone only: where a limb passes in front of the body with a real depth gap, the
    pixel behind drops one tone of its own material and the limb's lit edge lifts. No black lines inside.
  - Stray pixels are cleaned, thin cracks and pinholes of ground closed, a cool rim of light laid on the upper-left edge of the
    hide, and one near-black outline goes round the whole figure.

Animations: idle (6, breathing, head bobbing), walk (8, heavy, the weight rolling from hoof to hoof), attack (8, a two-handed
overhead claw smash: crouch, raise, peak, smash, impact, hold, recover, settle; solid claw crescents, then a slam: flash, shock
ring, cracks, rubble and dust that grows and breaks up), roar (6).
Frames 128 wide x 160 tall, hooves on row 122 at column 64.
"""
import math, os, json, sys
from collections import deque
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'boss')


# ================================================================ small vector helpers (the knight's rig conventions, kept here so this stands alone)
def clamp(x, a, b): return a if x < a else b if x > b else x
def v(x, y, z): return [x, y, z]
def add(a, b): return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
def sub(a, b): return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
def scl(a, k): return [a[0] * k, a[1] * k, a[2] * k]
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
def lerp(a, b, t): return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]


def nrm(a):
    l = math.sqrt(dot(a, a)) or 1.0
    return [a[0] / l, a[1] / l, a[2] / l]


def roty(p, ang, about=(0, 0, 0)):
    c, s = math.cos(ang), math.sin(ang); x, z = p[0] - about[0], p[2] - about[2]
    return [about[0] + x * c + z * s, p[1], about[2] - x * s + z * c]


def rotx(p, a, about=(0, 0, 0)):
    """pitch about the x axis through 'about': a > 0 leans the top forward"""
    c, s = math.cos(a), math.sin(a); y, z = p[1] - about[1], p[2] - about[2]
    return [p[0], about[1] + y * c - z * s, about[2] + y * s + z * c]


class View:
    """turns local coordinates (x: his left, y: up, z: forward) by the facing angle and projects them (oblique, depth halved):
    screen x = x', screen y = -y' + z'/2. In view coordinates x is right on screen, y up, z toward the viewer."""
    def __init__(self, theta, k=1.0):
        self.c, self.s, self.k = math.cos(theta), math.sin(theta), k             # k: pixels per unit of the rig

    def w(self, p):
        k = self.k
        return [(p[0] * self.c + p[2] * self.s) * k, p[1] * k, (-p[0] * self.s + p[2] * self.c) * k]

    def winv(self, a):
        k = self.k; x, y, z = a[0] / k, a[1] / k, a[2] / k
        return [x * self.c - z * self.s, y, x * self.s + z * self.c]

    def p(self, q):
        a = self.w(q); return (a[0], -a[1] + 0.5 * a[2])

    def depth(self, q):
        a = self.w(q); return a[2] + 0.05 * a[1]

    def n(self, d):
        return [d[0] * self.c + d[2] * self.s, d[1], -d[0] * self.s + d[2] * self.c]


def ik(S, Hd, upper, fore, pole):
    """two-bone reach: the elbow between shoulder S and hand Hd, bent toward the pole"""
    d = sub(Hd, S); L = math.sqrt(dot(d, d)) or 1e-6
    if L > upper + fore - 0.05:
        Hd = add(S, scl(d, (upper + fore - 0.05) / L)); d = sub(Hd, S); L = upper + fore - 0.05
    u = scl(d, 1 / L); a = (upper * upper - fore * fore + L * L) / (2 * L); h = math.sqrt(max(0, upper * upper - a * a))
    pp = sub(pole, scl(u, dot(pole, u))); pp = nrm(pp)
    return add(add(S, scl(u, a)), scl(pp, h)), Hd


def hexc(h): return ((h >> 16) & 255, (h >> 8) & 255, h & 255)


INK = (14, 10, 20)                      # the one outline round the whole figure
LIGHT = nrm([-0.74, 0.56, 0.36])        # the light, from the upper left, a little in front (view coordinates): a strong split
EYE = nrm([0.0, 0.5, 1.0])              # toward the viewer


class Mat:
    """a material: three flat tones (shadow, base, light), an optional rare highlight, the darker tone used where something passes
    in front of it, and an optional rim tone for the lit outer edge. cuts are the light levels between the tones."""
    def __init__(self, dark, base, light, hi=None, line=None, rim=None, cuts=(-0.05, 0.40, 0.88), ao=0.55, tex=None, rimcut=0.35):
        self.t = [hexc(dark), hexc(base), hexc(light), hexc(hi) if hi is not None else hexc(light)]
        self.hasHi = hi is not None
        self.line = hexc(line) if line is not None else tuple(max(0, int(c * 0.7)) for c in self.t[0])
        self.rim = hexc(rim) if rim is not None else None
        self.cuts = cuts; self.ao = ao; self.tex = tex; self.rimcut = rimcut


# ================================================================ the sculptor: round shapes in 3D, melted together, ray-marched to pixels
class Sculpt:
    """Shapes are given in the creature's own coordinates (x left, y up, z forward) and turned by the View.
    cap: a tapered capsule; ell: an ellipsoid with its own axes; tor: a torus (a ring: manacles, belts).
    join(i, j, k) melts two shapes together with a smooth union of radius k (only joined shapes melt: a hand brushing the thigh
    does not grow into it). bump=(amp, freq) roughens a shape into lumps (wool curls)."""
    def __init__(self, V):
        self.V = V; self.P = []; self.J = []; self.polys = []; self.decals = []
        self.neps = 0.5; self.aos = 1.0; self.smooth = 1; self.mode = 1                # the step for normals (bigger: smoother, chunkier light) and the reach of the occlusion

    def _add(self, d):
        self.P.append(d); return len(self.P) - 1

    def cap(self, a, b, r0, r1, mat, u0=0.0, u1=1.0, bump=None, tag=None):
        return self._add(dict(k=0, a=a, b=b, r0=r0, r1=r1, mat=mat, u0=u0, u1=u1, bump=bump, tag=tag))

    def ell(self, c, r, mat, axes=None, bump=None, tag=None):
        axes = axes or ([1, 0, 0], [0, 1, 0], [0, 0, 1])
        return self._add(dict(k=1, c=c, r=r, ax=[nrm(a) for a in axes], mat=mat, bump=bump, tag=tag, u0=0.0, u1=0.0))

    def tor(self, c, n, R, r, mat, tag=None):
        return self._add(dict(k=2, c=c, n=nrm(n), R=R, r=r, mat=mat, bump=None, tag=tag, u0=0.0, u1=0.0))

    def join(self, i, j, k):
        if i is not None and j is not None: self.J.append((i, j, k))

    def melt(self, ids, k):
        ids = [i for i in ids if i is not None]
        for a in range(len(ids)):
            for b in range(a + 1, len(ids)): self.J.append((ids[a], ids[b], k))

    def chain(self, ids, k):
        for a, b in zip(ids, ids[1:]): self.join(a, b, k)

    def poly(self, pts3, mat, shade=None, tag=None, two_sided=True):
        """a flat panel (cloth, a wing's membrane): a polygon in 3D, depth-tested against the sculpted surface"""
        self.polys.append(dict(pts=pts3, mat=mat, shade=shade, tag=tag, two=two_sided))


class Frame:
    """what the renderer leaves for the finishing passes: per pixel the material, tone, depth, shape and normal"""
    pass


def _compile(S):
    V = S.V
    c, s, kk = V.c, V.s, V.k
    Rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])                   # the turn, as a matrix
    R = Rot * kk                                                         # V.w: the turn and the scale
    n = len(S.P)
    kind = np.array([p['k'] for p in S.P])
    G = dict(n=n, kind=kind, R=Rot, k=kk)
    ci = np.nonzero(kind == 0)[0]; ei = np.nonzero(kind == 1)[0]; ti = np.nonzero(kind == 2)[0]
    G['ci'], G['ei'], G['ti'] = ci, ei, ti
    if len(ci):
        G['A'] = np.array([S.P[i]['a'] for i in ci]) @ R.T; G['B'] = np.array([S.P[i]['b'] for i in ci]) @ R.T
        G['R0'] = np.array([S.P[i]['r0'] for i in ci]) * kk; G['R1'] = np.array([S.P[i]['r1'] for i in ci]) * kk
        BA = G['B'] - G['A']; G['BA'] = BA; G['BB'] = np.maximum((BA * BA).sum(1), 1e-9)
    if len(ei):
        G['C'] = np.array([S.P[i]['c'] for i in ei]) @ R.T
        G['AX'] = np.einsum('nij,kj->nik', np.array([S.P[i]['ax'] for i in ei]), Rot)   # rows: the local axes in view coordinates
        G['RAD'] = np.array([S.P[i]['r'] for i in ei]) * kk
    if len(ti):
        G['TC'] = np.array([S.P[i]['c'] for i in ti]) @ R.T; G['TN'] = np.array([S.P[i]['n'] for i in ti]) @ Rot.T
        G['TR'] = np.array([S.P[i]['R'] for i in ti]) * kk; G['Tr'] = np.array([S.P[i]['r'] for i in ti]) * kk
    # each shape's centre (for bumps and textures) and bounding sphere
    cen = np.zeros((n, 3)); rad = np.zeros(n)
    for k, i in enumerate(ci):
        cen[i] = (G['A'][k] + G['B'][k]) / 2; rad[i] = math.sqrt(G['BB'][k]) / 2 + max(G['R0'][k], G['R1'][k])
    for k, i in enumerate(ei):
        cen[i] = G['C'][k]; rad[i] = G['RAD'][k].max()
    for k, i in enumerate(ti):
        cen[i] = G['TC'][k]; rad[i] = G['TR'][k] + G['Tr'][k]
    bump = np.zeros((n, 2))
    for i, p in enumerate(S.P):
        if p['bump']: bump[i] = (p['bump'][0] * kk, p['bump'][1] / kk)
    kmax = np.zeros(n)
    for a, b, k in S.J: kmax[a] = max(kmax[a], k * kk); kmax[b] = max(kmax[b], k * kk)
    G['cen'] = cen; G['brad'] = rad + bump[:, 0] + kmax * 0.3 + 0.6; G['bump'] = bump
    G['bi'] = np.nonzero(bump[:, 0] > 0)[0]
    if S.J:
        G['JI'] = np.array([j[0] for j in S.J]); G['JJ'] = np.array([j[1] for j in S.J]); G['JK'] = np.array([j[2] for j in S.J], float) * kk
    G['mat'] = [p['mat'] for p in S.P]
    G['u0'] = np.array([p['u0'] for p in S.P]); G['u1'] = np.array([p['u1'] for p in S.P])
    return G


def _field(G, Q, sub_=None):
    """the distance from each point Q (N,3) to every shape (n,N), and to the melted whole (N,)"""
    N = len(Q); D = np.empty((G['n'], N))
    ci, ei, ti = G['ci'], G['ei'], G['ti']
    if len(ci):
        PA = Q[None, :, :] - G['A'][:, None, :]
        h = np.clip((PA * G['BA'][:, None, :]).sum(2) / G['BB'][:, None], 0, 1)
        dv = PA - G['BA'][:, None, :] * h[:, :, None]
        D[ci] = np.sqrt((dv * dv).sum(2)) - (G['R0'][:, None] + (G['R1'] - G['R0'])[:, None] * h)
    if len(ei):
        L = np.einsum('nij,npj->npi', G['AX'], Q[None, :, :] - G['C'][:, None, :])
        r = G['RAD'][:, None, :]
        k0 = np.sqrt(((L / r) ** 2).sum(2)); k1 = np.sqrt(((L / (r * r)) ** 2).sum(2))
        D[ei] = k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)
    if len(ti):
        q = Q[None, :, :] - G['TC'][:, None, :]
        y = (q * G['TN'][:, None, :]).sum(2)
        xz = np.sqrt(np.maximum((q * q).sum(2) - y * y, 0))
        D[ti] = np.sqrt((xz - G['TR'][:, None]) ** 2 + y * y) - G['Tr'][:, None]
    bi = G['bi']
    if len(bi):
        R = G['R']; q = Q[None, :, :] - G['cen'][bi][:, None, :]
        lq = q @ R                                                   # back to the creature's own turn: the lumps stay on him as he turns
        f = G['bump'][bi, 1][:, None]
        b = np.sin(lq[:, :, 0] * f + 0.3) * np.sin(lq[:, :, 1] * f * 1.1 + 1.1) * np.sin(lq[:, :, 2] * f + 2.0)
        D[bi] -= G['bump'][bi, 0][:, None] * (b * 0.8 + 0.25)
    d = D.min(0)
    if 'JI' in G:
        a = D[G['JI']]; b = D[G['JJ']]; k = G['JK'][:, None]
        h = np.maximum(k - np.abs(a - b), 0) / k
        d = np.minimum(d, (np.minimum(a, b) - h * h * k * 0.25).min(0))
    return d, D


def render(S, W, H, FX, FY):
    """march a ray through every pixel to the sculpted surface; light it; leave per-pixel material, tone, depth, shape, normal"""
    G = _compile(S)
    F = Frame(); F.W, F.H = W, H
    F.mat = np.full((H, W), -1, int); F.tone = np.zeros((H, W), int); F.depth = np.full((H, W), -1e9); F.pid = np.full((H, W), -1, int)
    F.nrm = np.zeros((H, W, 3)); F.mats = []; F.lam = np.zeros((H, W))
    mats = []
    for m in G['mat']:
        if m not in mats: mats.append(m)
    for p_ in S.polys:
        if p_['mat'] not in mats: mats.append(p_['mat'])
    F.mats = mats; mid = {id(m): i for i, m in enumerate(mats)}
    F.S = S; F.G = G
    if G['n'] == 0: return F
    ys, xs = np.mgrid[0:H, 0:W]
    X = (xs - FX).ravel().astype(float); Y = (ys - FY).ravel().astype(float)
    # each ray against each shape's bounding sphere: where to start marching, and where to give up
    cen, br = G['cen'], G['brad']
    oy = -Y[None, :] - cen[:, 1][:, None]; oz = -cen[:, 2][:, None]; ox = X[None, :] - cen[:, 0][:, None]
    b = oy + 2 * oz; c0 = ox * ox + oy * oy + oz * oz - br[:, None] ** 2
    disc = b * b - 5.0 * c0
    hitb = disc > 0; sq = np.sqrt(np.maximum(disc, 0))
    zhi = np.where(hitb, (-b + sq) / 2.5, -1e9); zlo = np.where(hitb, (-b - sq) / 2.5, 1e9)
    act = hitb.any(0)
    idx = np.nonzero(act)[0]
    Z = zhi.max(0)[idx]; Zend = zlo.min(0)[idx] - 1.0
    Xa, Ya = X[idx], Y[idx]
    hit = np.zeros(len(idx), bool); live = np.ones(len(idx), bool)
    K5 = math.sqrt(1.25)
    for it in range(90):
        li = np.nonzero(live)[0]
        if not len(li): break
        Q = np.stack([Xa[li], 0.5 * Z[li] - Ya[li], Z[li]], 1)
        d, _ = _field(G, Q)
        h_ = d < 0.03
        hit[li[h_]] = True; live[li[h_]] = False
        Z[li] -= np.maximum(d, 0.03) * 0.72 / K5
        out = Z[li] < Zend[li]
        live[li[out]] = False
    hi = np.nonzero(hit)[0]
    if not len(hi): return F
    Zh = Z[hi]; Xh = Xa[hi]; Yh = Ya[hi]
    Q = np.stack([Xh, 0.5 * Zh - Yh, Zh], 1)
    e = S.neps
    gx = _field(G, Q + [e, 0, 0])[0] - _field(G, Q - [e, 0, 0])[0]
    gy = _field(G, Q + [0, e, 0])[0] - _field(G, Q - [0, e, 0])[0]
    gz = _field(G, Q + [0, 0, e])[0] - _field(G, Q - [0, 0, e])[0]
    Nn = np.stack([gx, gy, gz], 1); Nn /= np.maximum(np.linalg.norm(Nn, axis=1)[:, None], 1e-9)
    _, D = _field(G, Q)
    pid = D.argmin(0)
    # ambient occlusion: how much of the field closes in just off the surface (the creases where limbs meet the body)
    ao = np.zeros(len(hi))
    for hh, w in ((1.2, 0.5), (2.6, 0.3), (4.5, 0.2)):
        hh *= S.aos
        dd, _ = _field(G, Q + Nn * hh)
        ao += w * np.clip((hh - dd) / hh - 0.2, 0, 1) / 0.8                 # a dead zone: smooth round forms stay clean, only real creases darken
    lam = Nn @ np.array(LIGHT)
    # each shape's own parameter along it (u) and the hit point in its own frame (for textures)
    t_ = np.zeros(len(hi))
    ci = G['ci']
    if len(ci):
        pos = np.full(G['n'], -1); pos[ci] = np.arange(len(ci))
        m = G['kind'][pid] == 0
        k = pos[pid[m]]
        PA = Q[m] - G['A'][k]
        t_[m] = np.clip((PA * G['BA'][k]).sum(1) / G['BB'][k], 0, 1)
    u = G['u0'][pid] + (G['u1'][pid] - G['u0'][pid]) * t_
    loc = (Q - G['cen'][pid]) @ G['R']
    matidx = np.array([mid[id(G['mat'][p])] for p in pid])
    # the light on the surface, smoothed a little across the screen within one material and one sheet of surface (no smoothing
    # across a depth step): the tone boundaries then run as clean curves instead of breaking into stripes where the light is even
    flat = idx[hi]
    base = np.zeros(len(hi)); texo = np.zeros(len(hi))
    for mi, M in enumerate(mats):
        sel = matidx == mi
        if not sel.any(): continue
        base[sel] = lam[sel] - ao[sel] * M.ao
        if M.tex is not None:
            texo[sel] = M.tex(dict(u=u[sel], t=t_[sel], loc=loc[sel], n=Nn[sel], X=Xh[sel], Y=Yh[sel], pid=pid[sel], q=Q[sel], ao=ao[sel], S=S))
    dep = Zh + 0.05 * (0.5 * Zh - Yh)
    Lg = np.full(H * W, np.nan); Lg[flat] = base; Lg = Lg.reshape(H, W)
    Mg = np.full(H * W, -1); Mg[flat] = matidx; Mg = Mg.reshape(H, W)
    Dg = np.full(H * W, -1e9); Dg[flat] = dep; Dg = Dg.reshape(H, W)
    for _ in range(S.smooth):
        acc = np.where(np.isnan(Lg), 0, Lg) * 2.0; cnt = np.where(np.isnan(Lg), 0, 2.0)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = lambda a, fill: np.pad(a, 1, constant_values=fill)[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
            Ln, Mn, Dn = sh(Lg, np.nan), sh(Mg, -1), sh(Dg, -1e9)
            ok = (Mn == Mg) & (np.abs(Dn - Dg) < 1.6 * S.V.k) & ~np.isnan(Ln)
            acc += np.where(ok, Ln, 0); cnt += ok
        Lg = np.where(np.isnan(Lg), np.nan, acc / np.maximum(cnt, 1e-9))
    base = Lg.ravel()[flat]
    tone = np.zeros(len(hi), int)
    for mi, M in enumerate(mats):
        sel = matidx == mi
        if not sel.any(): continue
        L = base[sel] + texo[sel]
        c0_, c1_, c2_ = M.cuts
        tn = np.where(L < c0_, 0, np.where(L < c1_, 1, np.where(L < c2_, 2, 3)))
        if not M.hasHi: tn = np.minimum(tn, 2)
        tone[sel] = tn
        F.lam.ravel()[flat[sel]] = L
    F.mat.ravel()[flat] = matidx; F.tone.ravel()[flat] = tone; F.depth.ravel()[flat] = dep
    F.pid.ravel()[flat] = pid; F.nrm.reshape(-1, 3)[flat] = Nn
    F.ao = np.zeros((H, W)); F.ao.ravel()[flat] = ao
    # flat panels: rasterised, each pixel's depth from the panel's plane, depth-tested against the surface
    V = S.V
    for k, pl in enumerate(S.polys):
        pts3 = [V.w(q) for q in pl['pts']]
        pts = [(q[0], -q[1] + 0.5 * q[2]) for q in pts3]
        nn = nrm(cross(sub(pts3[1], pts3[0]), sub(pts3[2], pts3[0])))
        if dot(nn, EYE) < 0: nn = scl(nn, -1)
        back = False
        if abs(nn[2] + 0.5 * nn[1]) < 1e-3: continue
        # plane: nn . (p - p0) = 0 with p = (x, 0.5 z - y, z)  ->  solve for z
        p0 = pts3[0]
        def zat(x, y):
            return (nn[0] * (p0[0] - x) + nn[1] * (p0[1] + y) + nn[2] * p0[2]) / (nn[1] * 0.5 + nn[2])
        ys_ = [p[1] for p in pts]
        for yy in range(math.ceil(min(ys_) - 0.5), math.floor(max(ys_) + 0.5) + 1):
            xs_ = []
            for i in range(len(pts)):
                (ax, ay), (bx, by) = pts[i], pts[(i + 1) % len(pts)]
                if (ay <= yy < by) or (by <= yy < ay): xs_.append(ax + (yy - ay) * (bx - ax) / (by - ay))
            xs_.sort()
            for a, b_ in zip(xs_[0::2], xs_[1::2]):
                for xx in range(math.ceil(a - 0.5), math.ceil(b_ - 0.5)):
                    px, py = xx + FX, yy + FY
                    if not (0 <= px < W and 0 <= py < H): continue
                    z = zat(xx, yy); dpt = z + 0.05 * (0.5 * z - yy)
                    if dpt <= F.depth[py, px]: continue
                    lamp = dot(nn, LIGHT) * (0.6 if back else 1.0) - (0.35 if back else 0)
                    if pl['shade']: lamp += pl['shade'](xx, yy, z, back)
                    M = pl['mat']; c0_, c1_, c2_ = M.cuts
                    tn = 0 if lamp < c0_ else 1 if lamp < c1_ else 2 if (lamp < c2_ or not M.hasHi) else 3
                    F.mat[py, px] = mid[id(M)]; F.tone[py, px] = tn; F.depth[py, px] = dpt; F.pid[py, px] = 10000 + k
                    F.nrm[py, px] = nn; F.lam[py, px] = lamp
    return F


def joined_pairs(S):
    J = set()
    for a, b, k in S.J: J.add((a, b)); J.add((b, a))
    return J


def finish(F, edge=3.0, rimdirs=((-1, 0), (0, -1)), holes=10, minbit=8, lift_edges=True, slits=2):
    """the finishing passes on a rendered frame; returns an RGBA image (the frame's size).
    1. tone edges where one shape passes in front of another with a real depth gap: the pixel behind drops one tone
    2. stray pixels take their neighbours' colour; pinholes of ground shut inside the figure are filled
    3. the rim light on the upper-left outer edge of materials that have one
    4. decals (eyes, nostrils, mouth) on top
    5. one near-black outline round the whole figure"""
    H, W = F.H, F.W
    mat, tone, dep, pid = F.mat.copy(), F.tone.copy(), F.depth, F.pid
    J = joined_pairs(F.S)
    fig = mat >= 0
    drop = np.zeros((H, W), bool); lift = np.zeros((H, W), bool)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        for y in range(max(0, -dy), min(H, H - dy)):
            for x in range(max(0, -dx), min(W, W - dx)):
                if not fig[y, x] or not fig[y + dy, x + dx]: continue
                g = dep[y + dy, x + dx] - dep[y, x]                       # the neighbour is in front of this pixel by g
                if g <= edge: continue
                a, b = pid[y, x], pid[y + dy, x + dx]
                if a == b: continue
                if (a, b) in J and g < edge * 2.2: continue
                drop[y, x] = True
                # the part in front: its edge toward the light (the far pixel is to its left or above) catches the light
                if (dx, dy) in ((1, 0), (0, 1)) and lift_edges:
                    n = F.nrm[y + dy, x + dx]
                    if -0.7 * n[0] + 0.7 * n[1] > 0.15: lift[y + dy, x + dx] = True
    tone = np.where(drop, tone - 1, tone)                               # -1 means the material's darkest 'line' tone
    tone = np.where(lift & ~drop, np.maximum(tone, 2), tone)
    # chunky clusters: a pixel whose tone most of its eight neighbours (same material, same sheet of surface) disagree with takes theirs
    for _ in range(F.S.mode):
        ch = []
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                m_ = mat[y, x]
                if m_ < 0 or drop[y, x]: continue
                cnt = {}; nn = 0
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        if not dx and not dy: continue
                        if mat[y + dy, x + dx] != m_ or abs(dep[y + dy, x + dx] - dep[y, x]) > edge: continue
                        t = tone[y + dy, x + dx]; cnt[t] = cnt.get(t, 0) + 1; nn += 1
                if nn < 6 or cnt.get(tone[y, x], 0) >= 3: continue
                best = max(cnt, key=cnt.get)
                if cnt[best] >= 5: ch.append((y, x, best))
        for y, x, t in ch: tone[y, x] = t
    # colours
    col = np.zeros((H, W, 3), int)
    for mi, M in enumerate(F.mats):
        for t, c in ((-1, M.line), (0, M.t[0]), (1, M.t[1]), (2, M.t[2]), (3, M.t[3])):
            sel = (mat == mi) & (tone == t)
            col[sel] = c
    key = np.where(fig, (col[:, :, 0] << 16) | (col[:, :, 1] << 8) | col[:, :, 2], -1)
    # stray pixels: a pixel none of whose four neighbours shares its colour, where two or more of them agree, takes theirs
    for _ in range(3):
        ch = []
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                k = key[y, x]
                if k < 0: continue
                nb = [key[y, x - 1], key[y, x + 1], key[y - 1, x], key[y + 1, x]]
                if k in nb: continue
                best = None
                for c in nb:
                    if c >= 0 and nb.count(c) >= 2: best = c; break
                if best is not None: ch.append((y, x, best))
        for y, x, c in ch: key[y, x] = c
        if not ch: break
    # a one-pixel spur sticking out of the silhouette goes; a one-pixel notch into it fills
    for _ in range(2):
        rm, ad = [], []
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                nb = [key[y, x - 1], key[y, x + 1], key[y - 1, x], key[y + 1, x]]
                nf = sum(1 for c in nb if c >= 0)
                if key[y, x] >= 0 and nf <= 1: rm.append((y, x))
                elif key[y, x] < 0 and nf >= 3:
                    cs = [c for c in nb if c >= 0]; ad.append((y, x, max(set(cs), key=cs.count)))
        for y, x in rm: key[y, x] = -1
        for y, x, c in ad: key[y, x] = c
    # slits: a one-pixel crack of ground between two parts (an arm hanging against the flank) would become a black line inside
    # the figure once outlined; it closes instead, in the darker of the two colours either side (a crease, not a line)
    lum = lambda c: ((c >> 16) & 255) * 3 + ((c >> 8) & 255) * 4 + (c & 255)
    if slits:
        ch = []
        for horiz in (True, False):
            n1, n2 = (H, W) if horiz else (W, H)
            for i in range(n1):
                line = key[i, :] if horiz else key[:, i]
                j = 0
                while j < n2:
                    if line[j] >= 0: j += 1; continue
                    j0 = j
                    while j < n2 and line[j] < 0: j += 1
                    if 0 < j0 and j < n2 and j - j0 <= slits:                              # a run of ground no wider than 'slits', figure both ends
                        c = min(line[j0 - 1], line[j], key=lum)
                        for jj in range(j0, j): ch.append((i, jj, c) if horiz else (jj, i, c))
        for y, x, c in ch: key[y, x] = c
    # pinholes: small pockets of ground shut inside the figure take the darkest colour round them
    seen = np.zeros((H, W), bool)
    for y0 in range(H):
        for x0 in range(W):
            if seen[y0, x0] or key[y0, x0] >= 0: continue
            q = deque([(x0, y0)]); seen[y0, x0] = True; reg = []; edge_ = False; rim_ = []
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if not (0 <= X < W and 0 <= Y < H): edge_ = True; continue
                    if key[Y, X] >= 0: rim_.append(key[Y, X]); continue
                    if not seen[Y, X]: seen[Y, X] = True; q.append((X, Y))
            inner = sum(1 for x, y in reg if all(key[Y, X] < 0 for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)) if 0 <= X < W and 0 <= Y < H))
            if not edge_ and (len(reg) <= holes or inner <= 3):                                  # small, or only a speck of ground would show inside its outline
                dk = min(rim_, key=lambda c: ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255))
                for x, y in reg: key[y, x] = dk
    # bits cut off from the body (a strip of hem, the tip of a claw) by less than a pixel are dropped if they are tiny
    lab = np.full((H, W), -1, int); comps = []
    for y0 in range(H):
        for x0 in range(W):
            if key[y0, x0] < 0 or lab[y0, x0] >= 0: continue
            q = deque([(x0, y0)]); lab[y0, x0] = len(comps); reg = []
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1), (x + 1, y + 1), (x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1)):
                    if 0 <= X < W and 0 <= Y < H and key[Y, X] >= 0 and lab[Y, X] < 0: lab[Y, X] = len(comps); q.append((X, Y))
            comps.append(reg)
    if comps:
        big = max(len(c) for c in comps)
        for c in comps:
            if len(c) < big and len(c) <= minbit:
                for x, y in c: key[y, x] = -1
    fig = key >= 0
    # the rim light: the outer edge facing the light, on materials that have one
    rimc = {}
    for mi, M in enumerate(F.mats):
        if M.rim is None: continue
        for t in (-1, 0, 1, 2, 3):
            c = M.line if t == -1 else M.t[t]
            rimc[(c[0] << 16) | (c[1] << 8) | c[2]] = M
    if rimc:
        Nn = F.nrm
        ch = []
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                k = key[y, x]
                if k < 0 or k not in rimc: continue
                M = rimc[k]
                if F.mat[y, x] < 0: continue
                if not any(key[y + dy, x + dx] < 0 for dx, dy in rimdirs): continue
                n = Nn[y, x]
                if -0.75 * n[0] + 0.66 * n[1] < M.rimcut: continue
                ch.append((y, x, M.rim))
        for y, x, c in ch: key[y, x] = (c[0] << 16) | (c[1] << 8) | c[2]
    # decals
    for dcl in F.S.decals:
        dcl(F, key)
    fig = key >= 0
    # the outline
    out = np.zeros((H, W), bool)
    out[:, :-1] |= fig[:, 1:]; out[:, 1:] |= fig[:, :-1]; out[:-1, :] |= fig[1:, :]; out[1:, :] |= fig[:-1, :]
    out &= ~fig
    im = np.zeros((H, W, 4), np.uint8)
    kk = np.where(fig, key, 0)
    im[:, :, 0] = (kk >> 16) & 255; im[:, :, 1] = (kk >> 8) & 255; im[:, :, 2] = kk & 255; im[:, :, 3] = np.where(fig, 255, 0)
    im[out] = INK + (255,)
    # a lone pixel of ground left between outline pixels (a crack running diagonally between two parts) is inked
    a = im[:, :, 3] > 0
    shut = ~a.copy()
    shut[1:-1, 1:-1] &= a[:-2, 1:-1] & a[2:, 1:-1] & a[1:-1, :-2] & a[1:-1, 2:]
    shut[0, :] = shut[-1, :] = False; shut[:, 0] = shut[:, -1] = False
    im[shut] = INK + (255,)
    a = im[:, :, 3] > 0                                                     # and a speck of two pixels of ground shut in by the outline
    seen = a.copy()
    for y0 in range(1, H - 1):
        for x0 in range(1, W - 1):
            if seen[y0, x0]: continue
            q = deque([(x0, y0)]); seen[y0, x0] = True; reg = []; open_ = False
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if not (0 <= X < W and 0 <= Y < H) or X in (0, W - 1) or Y in (0, H - 1): open_ = True; continue
                    if not seen[Y, X]: seen[Y, X] = True; q.append((X, Y))
            if not open_ and len(reg) <= 2:
                for x, y in reg: im[y, x] = INK + (255,)
    return Image.fromarray(im, 'RGBA')


def visible(F, q3, FX, FY, tol=1.2, mats=None):
    """is this point of the creature on the visible surface? (its depth against what was rendered at its pixel, and, if given,
    the material seen there: an eye under a horn's curl is hidden)"""
    V = F.S.V; a = V.w(q3); sx, sy = a[0], -a[1] + 0.5 * a[2]
    px, py = int(round(sx)) + FX, int(round(sy)) + FY
    if not (0 <= px < F.W and 0 <= py < F.H): return None
    d = a[2] + 0.05 * a[1]
    if F.mat[py, px] < 0 or abs(F.depth[py, px] - d) > tol: return None
    if mats is not None and F.mats[F.mat[py, px]] not in mats: return None
    return px, py


def onsurf(F, q3, out3, reach=9.0):
    """the point of the sculpted surface found by coming in from outside along out3 toward q3 (in the creature's coordinates)"""
    V = F.S.V; G = F.G
    q = np.array(V.w(q3), float); o = np.array(V.n(nrm(out3)), float)
    reach *= V.k
    t = 0.0
    for _ in range(60):
        p = q + o * (reach - t)
        d = float(_field(G, p[None, :])[0][0])
        if d < 0.05: break
        t += d * 0.8
        if t > reach + 4: return None
    return V.winv(list(p))                                             # view coordinates -> the creature's


def catmull(pts, rads, n):
    """a smooth path through the points (and radii along it), n pieces between each pair"""
    P = [pts[0]] + pts + [pts[-1]]; R = [rads[0]] + rads + [rads[-1]]
    out, ro = [], []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n; t2, t3 = t * t, t * t * t
            c = [0.5 * (2 * P[i][j] + (-P[i - 1][j] + P[i + 1][j]) * t + (2 * P[i - 1][j] - 5 * P[i][j] + 4 * P[i + 1][j] - P[i + 2][j]) * t2
                        + (-P[i - 1][j] + 3 * P[i][j] - 3 * P[i + 1][j] + P[i + 2][j]) * t3) for j in range(3)]
            out.append(c); ro.append(R[i] + (R[i + 1] - R[i]) * t)
    out.append(pts[-1]); ro.append(rads[-1])
    return out, ro


def put(key, x, y, c):
    if 0 <= y < key.shape[0] and 0 <= x < key.shape[1]:
        key[y, x] = (c[0] << 16) | (c[1] << 8) | c[2]


# ================================================================ the boss
W, H = 128, 160
FX, FY = 64, 122                                   # where the hooves stand in the frame: room above for the raised claws, below for the strike in front
SC = 1.2                                           # the skeleton is built in a man's units and scaled up

# materials. Near-black hide: cool purple-blue in the shadow, a little warmer in the light, a cool rim on the lit edge so he reads on
# dark ground. The face's short hair is a shade lighter than the hide so the eyes, black, still read.
HIDE = Mat(0x17131e, 0x2a2436, 0x48405a, line=0x17131e, rim=0x6a7aa4, cuts=(0.10, 0.55, 9), ao=0.6, rimcut=0.62)
WOOL = Mat(0x14101b, 0x242031, 0x413a54, line=0x14101b, rim=0x5e6c98, cuts=(0.08, 0.50, 9), ao=0.5, rimcut=0.62)
FACE = Mat(0x282236, 0x3e3650, 0x5a5272, hi=0x7a7298, line=0x201a2c, rim=0x7888b0, cuts=(0.05, 0.50, 0.93), ao=0.5, rimcut=0.62)
HORN = Mat(0x6a4a50, 0xa47e66, 0xd0b084, hi=0xecdcae, line=0x42303c, cuts=(0.02, 0.45, 0.86), ao=0.45)
CLAW = Mat(0x5a4a52, 0x9e8e84, 0xd4c8ac, hi=0xf2ead2, line=0x342838, cuts=(0.0, 0.45, 0.85), ao=0.3)
HOOF = Mat(0x1a141c, 0x30272f, 0x4c4048, line=0x1a141c, cuts=(0.1, 0.55, 9), ao=0.4)
IRON = Mat(0x24232f, 0x3f3f51, 0x6a6c80, hi=0xa4a8b8, line=0x16151e, cuts=(0.05, 0.50, 0.88), ao=0.3)
BLACKIRON = Mat(0x15131c, 0x26232f, 0x3e3a4a, hi=0x7a7686, line=0x0e0c14, rim=0x5a6488, cuts=(0.10, 0.52, 0.90), ao=0.3, rimcut=0.6)   # his pauldrons: blackened, a cold rim
CLOTH = Mat(0x3a2027, 0x5c3430, 0x80503c, line=0x26141c, cuts=(0.0, 0.42, 9), ao=0.5)
MOUTH = (78, 24, 36)
GLINT = (176, 170, 198)                                                            # (the old dull glint, no longer used)
EMBER = (232, 96, 32); EMBER_HI = (255, 196, 96); EMBER_LO = (150, 44, 22)          # the fire in him: his eyes, and cracks in the hide that glow


def _horn_tex(d):
    u = d['u']                                                                      # along the horn, in ridge widths
    rid = (u % 1.0) < 0.26
    return np.where(rid & (u < 10.5), -0.5, 0.0) + np.where(u > 11.0, 0.35, 0.0)


def _claw_tex(d):
    return d['t'] * 0.55


def _iron_tex(d):
    tag = [d['S'].P[p]['tag'] for p in d['pid']]
    lq = d['loc']
    ang = np.arctan2(lq[:, 0], lq[:, 2])
    links = (np.floor(ang / (2 * math.pi) * 22) % 2) == 0
    return np.where(np.array([t == 'belt' for t in tag]) & links, -0.45, 0.0)


HORN.tex = _horn_tex; CLAW.tex = _claw_tex; IRON.tex = _iron_tex


# ================================================================ the pose
# Built short and heavy: short ram's legs, a great barrel of a body, long thick arms, a big head between the shoulders.
HIP = 24.5                                         # hip height in the rig's units
LEG = (8.2, 7.6, 5.4, 2.6)                         # thigh, shin to the hock, cannon, hoof
UPPER, FORE = 11.5, 12.5

# The attack keys: hands (x, y, z) of the two hands' meeting point in the body's frame, before lean; claws point along 'cd';
# forward lean, crouch, head pitch up, twist, legs (swing L, swing R), jaw, hands' spread
ATTACK = [
    dict(hand=(-2, 20, -9), cd=(0, -0.6, -0.8), lean=0.32, crouch=2.4, hp=-0.25, yaw=-10, legs=(0.25, -0.2), jaw=0.2, spread=12.0),   # gathering: crouched, arms down and back
    dict(hand=(-4, 60, -1), cd=(0, 0.9, -0.3), lean=-0.10, crouch=0.8, hp=0.35, yaw=-18, legs=(0.3, -0.2), jaw=0.6, spread=10.0),     # the arms go up, the body winding to his right
    dict(hand=(-6, 63, -7), cd=(0, 0.55, -0.85), lean=-0.24, crouch=0.4, hp=0.5, yaw=-24, legs=(0.3, -0.25), jaw=1.0, spread=11.0),   # the peak, leaning back, roaring
    dict(hand=(-1, 42, 19), cd=(0, -0.35, 0.95), lean=0.30, crouch=1.6, hp=-0.1, yaw=-6, legs=(0.5, -0.35), jaw=0.8, spread=8.0),     # the smash, fast, unwinding
    dict(hand=(2, 4, 21), cd=(0, -0.9, 0.45), lean=0.78, crouch=4.6, hp=-0.15, yaw=8, legs=(0.6, -0.45), jaw=0.7, spread=9.0),        # impact: claws in the ground
    dict(hand=(2, 6, 20), cd=(0, -0.85, 0.5), lean=0.70, crouch=4.2, hp=0.05, yaw=8, legs=(0.6, -0.45), jaw=0.4, spread=9.5),         # holding there
    dict(hand=(1, 18, 14), cd=(0, -0.8, 0.4), lean=0.42, crouch=2.4, hp=0.0, yaw=4, legs=(0.4, -0.3), jaw=0.2, spread=12.0),          # pulling out
    dict(hand=(0, 22, 7), cd=(0, -0.9, 0.3), lean=0.22, crouch=1.0, hp=0.0, yaw=0, legs=(0.15, -0.1), jaw=0.1, spread=17.0),          # settling back
]
ATTACK_MS = [160, 150, 130, 50, 70, 160, 140, 160]


def _keyed(T, phase):
    i0 = int(math.floor(phase)); i1 = min(i0 + 1, len(T) - 1); f = phase - i0
    if f < 1e-6: return T[i0]
    a, b = T[i0], T[i1]; out = {}
    for k in a:
        out[k] = tuple(x + (y - x) * f for x, y in zip(a[k], b[k])) if isinstance(a[k], tuple) else a[k] + (b[k] - a[k]) * f
    return out
ROAR = [
    dict(lean=0.25, hp=-0.25, jaw=0.2, arms=0.0), dict(lean=0.05, hp=0.2, jaw=0.6, arms=0.5), dict(lean=-0.2, hp=0.55, jaw=1.0, arms=1.0),
    dict(lean=-0.22, hp=0.6, jaw=1.0, arms=1.0), dict(lean=-0.15, hp=0.5, jaw=0.9, arms=0.85), dict(lean=0.1, hp=0.1, jaw=0.4, arms=0.3)]
ROAR_MS = [160, 140, 120, 220, 220, 180]
# The rise (the boss chamber's entrance): down on one knee, the other foot planted, hunched over his fists on the floor with his
# head bowed; he stirs, lifts his head, pushes up off his fists and stands. kn: how far down on the knee (1 kneeling, 0 standing).
# Hands here are where they are in the rig, not leaned with the body (on the floor, then at his sides).
RISE = [
    dict(kn=1.0, hand=(0, 2.6, 15.5), cd=(0, -0.8, 0.6), lean=0.86, hp=-0.62, jaw=0.0, spread=18.0),
    dict(kn=1.0, hand=(0, 2.6, 15.2), cd=(0, -0.8, 0.6), lean=0.80, hp=-0.50, jaw=0.08, spread=18.5),
    dict(kn=0.95, hand=(0, 2.6, 15.0), cd=(0, -0.8, 0.6), lean=0.72, hp=0.0, jaw=0.35, spread=19.0),
    dict(kn=0.6, hand=(0, 8.0, 14.0), cd=(0, -0.85, 0.5), lean=0.52, hp=0.15, jaw=0.25, spread=24.0),
    dict(kn=0.18, hand=(0, 16.0, 10.0), cd=(0, -0.85, 0.5), lean=0.22, hp=0.35, jaw=0.4, spread=34.0),
    dict(kn=0.0, hand=(0, 21.0, 7.0), cd=(0, -0.85, 0.5), lean=0.12, hp=0.1, jaw=0.2, spread=40.0),
]
RISE_MS = [450, 450, 230, 210, 210, 250]
KNEEL_PEL = 13.1                                   # the pelvis's height kneeling
# the legs kneeling, from the hip: L the planted foot (thigh forward, the hoof flat in front), R the knee on the floor, the shin back
KNEEL_LEG = {'L': [(1.5, 1.0, 7.0), (0.3, -6.5, 1.0), (0.2, -4.2, 0.6), (0.2, -2.0, 1.2)],
             'R': [(-1.0, -9.1, 3.0), (-0.3, -0.8, -7.2), (-0.2, -0.6, -4.8), (-0.2, -1.2, -1.6)]}


def pose(phase, kind, cheat=0.0):
    J = {}
    lean = 0.12; crouch = 0.0; hp = 0.0; yaw = 0.0; jaw = 0.15; sway = 0.0; bob = 0.0; hbob = 0.0
    legsw = {'L': 0.06, 'R': -0.04}; lift = {'L': 0.0, 'R': 0.0}
    if kind == 'idle':
        ph = phase / 6 * 2 * math.pi; br = (1 - math.cos(ph)) / 2
        bob = -1.0 * br; hbob = -1.0 * ((1 - math.cos(ph - 0.9)) / 2); lean = 0.12 + 0.03 * br; jaw = 0.15 + 0.15 * br
        armsw = 0.0; armlift = br
    elif kind == 'walk':
        ph = phase / 8 * 2 * math.pi; s_, c_ = math.sin(ph), math.cos(ph)
        legsw = {'L': 0.42 * s_, 'R': -0.42 * s_}; lift = {'L': max(0.0, c_) ** 1.5 * 2.6, 'R': max(0.0, -c_) ** 1.5 * 2.6}
        sway = 1.6 * s_; bob = -1.2 * abs(s_) + 0.4; hbob = -0.8 * abs(math.sin(ph - 0.6)); yaw = math.radians(-7 * s_); lean = 0.18
        armsw = s_; armlift = 0.0
    elif kind == 'attack':
        k = _keyed(ATTACK, phase); lean = k['lean']; crouch = k['crouch']; hp = k['hp']; yaw = math.radians(k['yaw']); jaw = k['jaw']
        legsw = {'L': k['legs'][0], 'R': k['legs'][1]}; armsw = 0.0; armlift = 0.0
    elif kind == 'rise':
        k = _keyed(RISE, phase); lean = k['lean']; hp = k['hp']; jaw = k['jaw']; armsw = 0.0; armlift = 0.0
    else:                                                   # roar
        k = _keyed(ROAR, phase); lean = k['lean']; hp = k['hp']; jaw = k['jaw']; armsw = 0.0; armlift = 0.0
    yaw += cheat
    # legs: the ram's leg. Hip, knee forward, the hock bending back, the cannon down to the fetlock, the cloven hoof
    for side in 'LR':
        o = 1 if side == 'L' else -1
        a = legsw[side]; lf = lift[side]
        hip = v(o * 7.4 + sway * 0.4, HIP - crouch, -0.5)
        knee = add(hip, [o * 1.2, -LEG[0] * math.cos(a + 0.25) + lf * 0.8, LEG[0] * math.sin(a + 0.25) + 1.6 + crouch * 0.4 + lf * 1.1])
        hock = add(knee, [o * 0.3, -LEG[1] + lf * 1.0 + crouch * 0.3, -4.8 - crouch * 0.3 + a * 2.6 + lf * 0.5])
        fet = add(hock, [o * 0.2, -LEG[2] + lf * 0.8, 1.5 + a * 3.2 + lf * 1.2])
        hoof = add(fet, [o * 0.2, -LEG[3] + lf * 0.4, 1.4 + a * 1.0])
        J['hip' + side], J['knee' + side], J['hock' + side], J['fet' + side], J['hoof' + side] = hip, knee, hock, fet, hoof
    low = min(J['hoofL'][1], J['hoofR'][1]) - 1.4
    for k_ in list(J): J[k_] = add(J[k_], [0, -low, 0])
    up = -low
    if kind == 'rise':                                      # down on one knee: the legs drawn from the kneel toward the stance
        kn = _keyed(RISE, phase)['kn']
        for side in 'LR':
            o = 1 if side == 'L' else -1
            p_ = v(o * 7.4, KNEEL_PEL, -0.5)
            for n_, d_ in zip(('hip', 'knee', 'hock', 'fet', 'hoof'), [(0, 0, 0)] + KNEEL_LEG[side]):
                p_ = add(p_, [d_[0] * (o if side == 'L' else 1), d_[1], d_[2]])
                J[n_ + side] = lerp(J[n_ + side], p_, kn)
        up += (KNEEL_PEL - (HIP + up)) * kn
    pel = v(sway, HIP - crouch + up, 0)
    J['pelvis'] = pel
    T = lambda p, wl=1.0, wy=1.0: roty(rotx(p, lean * wl, pel), yaw * wy, pel)
    J['waist'] = T(v(sway * 0.6, HIP + 6.0 - crouch + up + bob * 0.4, 0.8), 0.8, 0.6)
    J['chest'] = T(v(sway * 0.3, HIP + 14.0 - crouch + up + bob, 2.0))
    J['hump'] = T(v(sway * 0.2, HIP + 17.5 - crouch + up + bob, -2.8))
    J['neck'] = T(v(sway * 0.2, HIP + 19.0 - crouch + up + bob, 4.0))
    J['head'] = T(v(sway * 0.2, HIP + 25.5 - crouch + up + bob + hbob + hp * 3.0, 8.0 - hp * 2.0))
    for side in 'LR':
        o = 1 if side == 'L' else -1
        J['sh' + side] = T(v(o * 15.0 + sway * 0.2, HIP + 18.0 - crouch + up + bob * 1.1 + (armlift * 0.6 if kind == 'idle' else 0), 0.6))
    # the hands
    if kind == 'attack':
        k = _keyed(ATTACK, phase); hx, hy, hz = k['hand']; sp = k['spread']
        for side in 'LR':
            o = 1 if side == 'L' else -1
            J['handT' + side] = T(v(hx + o * sp * 0.5 + sway, hy - crouch + up, hz), 0.5)
            J['claw' + side] = nrm(roty(list(k['cd']), yaw))
    elif kind == 'rise':
        k = _keyed(RISE, phase); hx, hy, hz = k['hand']; sp = k['spread']
        for side in 'LR':
            o = 1 if side == 'L' else -1
            J['handT' + side] = v(hx + o * sp * 0.5, hy, hz)
            J['claw' + side] = nrm(list(k['cd']))
    elif kind == 'roar':
        ar = _keyed(ROAR, phase)['arms']
        for side in 'LR':
            o = 1 if side == 'L' else -1
            J['handT' + side] = T(v(o * (21.0 + 8.0 * ar), 21.0 + 18.0 * ar - crouch + up, 5.0 + 2.0 * ar), 0.4)
            J['claw' + side] = nrm(roty([o * 0.6 * ar, -0.8 + 1.1 * ar, 0.5], yaw))
    else:
        for side in 'LR':
            o = 1 if side == 'L' else -1
            sw = armsw * (1 if side == 'R' else -1)
            J['handT' + side] = T(v(o * 20.0 + sway * 0.5, 21.5 + up + bob * 0.8 - crouch, 7.0 + 6.0 * sw), 0.4)
            J['claw' + side] = nrm(roty([o * 0.1, -0.85, 0.5 + 0.35 * sw], yaw))
    for side in 'LR':
        o = 1 if side == 'L' else -1
        J['el' + side], J['hand' + side] = ik(J['sh' + side], J['handT' + side], UPPER, FORE, roty([o * 1.4, -0.3, -1.0], yaw))
    for k_ in list(J):
        if not k_.startswith('claw'): J[k_] = scl(J[k_], SC)
    J['cheat'] = cheat; J['yaw'] = yaw; J['lean'] = lean; J['hp'] = hp; J['jaw'] = jaw; J['up'] = up * SC
    return J


# ================================================================ the sculpt: his body on the skeleton, one melted surface
def body_axes(J, wl=1.0, wy=1.0):
    """his torso's own axes (to his left, up, forward), leaning and twisting with him"""
    ln, yw = J['lean'] * wl, J['yaw'] * wy
    return roty([1, 0, 0], yw), roty(rotx([0, 1, 0], ln), yw), roty(rotx([0, 0, 1], ln), yw)


def head_axes(J):
    hpch = J['hp'] - 0.40 - J['lean'] * 0.5                                                    # the face hangs down and forward
    yh = J['yaw'] - 0.85 * J['cheat']                                                           # the head keeps looking the way he goes
    fwd = nrm(roty([0, math.sin(hpch), math.cos(hpch)], yh))
    upv = nrm(roty([0, math.cos(hpch), -math.sin(hpch)], yh))
    return fwd, upv, roty([1, 0, 0], yh), nrm(roty([0, 0, 1], yh))


def sculpt(theta, phase, kind):
    # seen from the side the chest turns a little toward us (legs and head stay in profile): else he is a post
    cheat = -math.radians(24) * math.copysign(1, math.sin(theta)) if abs(math.cos(theta)) < 0.3 else 0.0
    V = View(theta); J = pose(phase, kind, cheat); S = Sculpt(V)
    yaw = J['yaw']
    sx, up, fw = body_axes(J)
    sx2, up2, fw2 = body_axes(J, 0.5, 0.6)
    pel, wst, chs, hmp, nck, hd = J['pelvis'], J['waist'], J['chest'], J['hump'], J['neck'], J['head']
    WOOLB = (0.7, 1.15)

    # ---- the trunk: pelvis, belly, the barrel of the chest, the slabs of the pectorals, the hump of wool over the shoulders
    t_pel = S.ell(add(pel, scl(up2, 0.8)), (9.4, 6.8, 7.2), HIDE, axes=(sx2, up2, fw2))
    t_wst = S.ell(wst, (8.8, 7.6, 7.6), HIDE, axes=(sx2, up2, fw2))
    t_chs = S.ell(add(chs, scl(fw, 0.6)), (13.6, 10.4, 9.4), HIDE, axes=(sx, up, fw))
    pecs = [S.ell(add(add(add(chs, scl(sx, o * 6.0)), scl(up, 2.6)), scl(fw, 6.4)), (6.4, 4.8, 3.8), HIDE, axes=(sx, up, fw)) for o in (-1, 1)]
    t_hmp = S.ell(add(hmp, scl(up, 1.0)), (14.0, 8.0, 8.6), WOOL, axes=(sx, up, fw), bump=WOOLB)
    t_nck = S.cap(nck, add(hd, scl(up, -2.0)), 6.8, 5.8, HIDE)
    S.melt([t_pel, t_wst, t_chs], 4.0)
    for p_ in pecs: S.join(p_, t_chs, 3.0)
    S.join(t_hmp, t_chs, 3.5); S.join(t_nck, t_chs, 3.0); S.join(t_nck, t_hmp, 2.5)
    S.tor(add(nck, add(scl(up, -0.6), scl(fw, 1.6))), add(up, scl(fw, 0.5)), 8.0, 1.9, IRON, tag='collar')         # a slave's iron collar

    # ---- arms: the great knot of the shoulder, the upper arm, the heavy forearm, the clawed hand, the iron manacle
    for side in 'LR':
        o = 1 if side == 'L' else -1
        s3, e3, h3 = J['sh' + side], J['el' + side], J['hand' + side]
        cl = J['claw' + side]
        a_sh = S.ell(add(s3, scl(up, 0.8)), (7.4, 7.0, 7.2), HIDE, axes=(sx, up, fw))
        a_up = S.cap(s3, e3, 5.8, 4.8, HIDE)
        a_fo = S.cap(e3, lerp(e3, h3, 0.5), 5.2, 5.8, HIDE)
        a_wr = S.cap(lerp(e3, h3, 0.5), h3, 5.8, 4.2, HIDE)
        S.join(a_sh, t_chs, 3.5); S.join(a_sh, t_hmp, 2.5); S.join(a_sh, a_up, 3.0); S.join(a_up, a_fo, 2.5); S.join(a_fo, a_wr, 2.5)
        for p_ in pecs: S.join(a_sh, p_, 2.5)
        # the hand: a heavy palm and three thick fingers, each ending in a long pale hooked claw
        across = cross(cl, [0, 1, 0]) if abs(cl[1]) < 0.97 else roty([1, 0, 0], yaw)
        across = nrm(across)
        if dot(across, roty([1, 0, 0], yaw)) < 0: across = scl(across, -1)
        upn = nrm(cross(cl, across))
        hc = add(h3, scl(cl, 2.0))
        a_hd = S.ell(hc, (4.8, 3.8, 4.4), HIDE, axes=(across, upn, cl))
        S.join(a_hd, a_wr, 2.5)
        for fo in (-1.0, 0.0, 1.0):
            b0 = add(hc, add(scl(across, fo * 2.9), scl(cl, 2.4)))
            k3 = add(b0, add(scl(cl, 2.6), scl(across, fo * 0.6)))
            t3 = add(k3, add(scl(cl, 4.0), [0, -1.4, 0]))
            f_ = S.cap(b0, k3, 2.2, 1.9, HIDE)
            c_ = S.cap(k3, t3, 1.75, 0.45, CLAW)
            S.join(f_, a_hd, 2.0); S.join(c_, f_, 1.0)
        S.tor(lerp(e3, h3, 0.76), sub(h3, e3), 5.4, 1.5, IRON, tag='manacle')
        # a pauldron of black iron over the shoulder, two lames, two spikes on the top one (strapped on, not grown: not melted)
        ua = nrm(add(up, scl(sx, o * 0.55))); xa = nrm(sub(scl(sx, o), scl(ua, dot(scl(sx, o), ua))))
        S.ell(add(add(s3, scl(ua, 5.6)), scl(xa, 0.6)), (6.6, 2.2, 6.6), BLACKIRON, axes=(xa, ua, fw), tag='pauldron')
        S.ell(add(add(s3, scl(ua, 2.6)), scl(xa, 4.4)), (4.2, 1.8, 5.8), BLACKIRON, axes=(xa, ua, fw), tag='pauldron')
        for fz in (-2.2, 2.2):
            b_ = add(add(s3, scl(ua, 7.0)), add(scl(fw, fz), scl(xa, 0.6)))
            S.cap(b_, add(b_, add(scl(ua, 5.6), scl(xa, 2.4))), 1.3, 0.3, CLAW)

    # ---- legs: a heavy thigh, the shin to the backward-bending hock, the shaggy cannon, the cloven hoof
    for side in 'LR':
        o = 1 if side == 'L' else -1
        h_, k_, c_, f_, o_ = (J[n + side] for n in ('hip', 'knee', 'hock', 'fet', 'hoof'))
        l_th = S.cap(h_, k_, 7.6, 5.4, HIDE)
        l_sh = S.cap(k_, c_, 5.0, 3.4, HIDE)
        l_cn = S.cap(add(c_, [0, -0.8, 0]), f_, 3.6, 3.4, WOOL, bump=(0.55, 1.4))
        l_ft = S.ell(add(f_, [0, 0.4, 0.3]), (4.0, 2.8, 4.0), WOOL, bump=(0.55, 1.4))
        S.join(l_th, t_pel, 4.0); S.join(l_th, t_wst, 3.0); S.join(l_th, l_sh, 2.5)
        S.join(l_sh, l_cn, 2.0); S.join(l_cn, l_ft, 2.0)
        fwd_ = roty([0, 0, 1], yaw * 0.3); acr = roty([1, 0, 0], yaw * 0.3)
        for dx in (-1, 1):                                                                              # two toes, split
            tc = add(add(o_, scl(acr, dx * 1.7)), add(scl(fwd_, 1.6), [0, 0.5, 0]))
            S.ell(tc, (1.75, 1.9, 3.0), HOOF, axes=(acr, [0, 1, 0], fwd_))

    # ---- the loincloth on an iron belt, front and back, torn at the hem
    def loinpanel(zf, nz):
        Tl = lambda x, y, z: roty(rotx(v(pel[0] + x, y, z), J['lean'] * 0.3, pel), yaw * 0.6, pel)
        sL = (J['kneeL'][2] - J['hipL'][2]) * 0.3; sR = (J['kneeR'][2] - J['hipR'][2]) * 0.3
        top = pel[1] + 3.0; bot = pel[1] - 14.5
        pts3 = [Tl(-6.6, top, pel[2] + zf), Tl(6.6, top, pel[2] + zf)]
        hem = [(6.2, 0.4), (4.4, 3.8), (2.0, -0.4), (-0.6, 3.2), (-2.8, -0.2), (-5.0, 2.8), (-6.2, 0.6)]
        for x, dy in hem:
            dz = sL if x > 0 else sR
            pts3.append(roty(v(pel[0] + x, bot + dy, pel[2] + zf * 1.12 + dz * nz), yaw * 0.6, pel))
        y0 = top
        def shade(x, y, z, back):
            return -0.03 * (y - (-y0)) * 0 + (-0.5 if (int(math.floor((x + 40) / 3.0)) % 3 == 0) else 0.0)
        S.poly(pts3, CLOTH, shade=shade)
    loinpanel(8.2, 1); loinpanel(-8.2, -1)
    S.tor(add(pel, scl(up2, 3.4)), up2, 9.0, 1.5, IRON, tag='belt')

    # ---- the head: a black ram's, big. Woolly crown, the long Roman-nosed face hung low, deep eyes under a heavy brow, the jaw, a beard
    fwd, upv, perp, hfwd = head_axes(J)
    jaw = J['jaw']
    hp = lambda f, u, s=0.0: add(hd, add(add(scl(fwd, f), scl(upv, u)), scl(perp, s)))
    hax = (perp, upv, fwd)
    h_cr = S.ell(hp(-0.8, 1.4), (8.4, 7.8, 8.0), WOOL, axes=hax, bump=WOOLB)                            # the woolly crown
    h_fc = S.cap(hp(2.6, 1.0), hp(13.4, -1.2), 6.2, 4.2, FACE)                                           # the long face
    h_br = S.cap(hp(5.0, 3.8), hp(12.0, 1.9), 3.8, 3.0, FACE)                                            # the Roman bridge, bowed
    h_ns = S.ell(hp(13.6, -1.5), (3.9, 3.2, 2.8), FACE, axes=hax)                                         # the bare nose
    h_jw = S.cap(hp(4.0, -3.8), hp(11.8, -4.2 - jaw * 3.6), 4.0, 2.8, FACE)                               # the lower jaw
    h_bd = S.cap(hp(5.6, -6.4 - jaw), hp(7.0, -10.8 - jaw * 1.8), 3.4, 1.4, WOOL, bump=(0.5, 1.5))       # the beard
    h_ebr = [S.ell(hp(6.2, 3.8, o * 4.3), (3.0, 2.0, 3.4), FACE, axes=hax) for o in (-1, 1)]             # the brows over the eyes
    S.melt([h_cr, h_fc, h_br, h_ns], 2.5); S.join(h_fc, h_jw, 2.0); S.join(h_jw, h_bd, 1.8); S.join(h_fc, h_bd, 1.4)
    for e_ in h_ebr: S.join(e_, h_fc, 2.0); S.join(e_, h_cr, 1.5); S.join(e_, h_br, 1.5)
    S.join(h_cr, t_hmp, 3.0); S.join(h_cr, t_nck, 2.5); S.join(h_fc, t_nck, 2.0)

    # ---- the horns: thick and ridged, rising from the crown, out and back, down round behind the ear, forward under it and out to
    # the points. A path drawn by hand in the head's own frame (out, up, forward) and smoothed.
    ph0 = J['hp'] - J['lean'] * 0.5; yh = J['yaw'] - 0.85 * J['cheat']
    hu = nrm(roty([0, math.cos(ph0), -math.sin(ph0)], yh)); hf = nrm(roty([0, math.sin(ph0), math.cos(ph0)], yh))
    HPATH = [(3.2, 6.0, -0.4), (6.6, 8.8, -3.2), (9.8, 8.2, -7.4), (11.6, 3.4, -9.2), (12.4, -2.4, -6.8), (12.6, -4.8, -1.8),
             (13.0, -2.4, 2.6), (15.4, 0.8, 4.8), (18.0, 2.2, 5.0)]
    HRAD = [3.5, 3.4, 3.2, 2.9, 2.7, 2.5, 2.1, 1.5, 0.6]
    for side in 'LR':
        o = 1 if side == 'L' else -1
        hpt = lambda x, y, z: add(hd, add(add(scl(perp, o * x), scl(hu, y)), scl(hf, z)))
        pts, rads = catmull([hpt(*p_) for p_ in HPATH], HRAD, 3)
        ids = []; acc = 0.0
        for i in range(len(pts) - 1):
            L = math.sqrt(dot(sub(pts[i + 1], pts[i]), sub(pts[i + 1], pts[i])))
            ids.append(S.cap(pts[i], pts[i + 1], rads[i], rads[i + 1], HORN, u0=acc / 3.4, u1=(acc + L) / 3.4)); acc += L
        S.chain(ids, 1.5)
        S.join(ids[0], h_cr, 2.0)

    # ---- the decals: eyes in deep sockets under the brow with a dull glint, nostrils, the mouth when the jaw drops
    def eyes_dcl(F, key):
        for o in (-1, 1):
            sp = onsurf(F, hp(6.6, 2.4, o * 3.2), add(add(scl(perp, o * 0.55), scl(fwd, 0.55)), scl(upv, 0.6)))
            if sp is None: continue
            q = visible(F, sp, FX, FY, tol=0.9, mats=(FACE,))
            if q is None: continue
            x, y = q
            sd = 1 if V.n(perp)[0] * o > 0 else -1                                               # the outer corner, on screen
            lit = lambda X, Y: 0 <= Y < key.shape[0] and 0 <= X < key.shape[1] and key[Y, X] >= 0
            for dx, dy in ((-sd, -1), (0, -1), (sd, -1), (sd * 2, -1)):                             # the heavy brow over it catches the light
                if lit(x + dx, y + dy): put(key, x + dx, y + dy, FACE.t[2])
            for dx, dy in ((-sd, 2), (0, 2), (sd, 2)):                                           # the cheek under it, a shade lighter than the face
                if lit(x + dx, y + dy): put(key, x + dx, y + dy, FACE.t[1])
            for dx, dy in ((-sd, 0), (0, 0), (sd, 0), (-sd, 1), (0, 1), (sd, 1)):                # a deep socket, three wide
                put(key, x + dx, y + dy, INK)
            put(key, x - sd, y, EMBER_HI); put(key, x, y, EMBER)                                  # the coals in them, hottest on the inner side
    S.decals.append(eyes_dcl)

    def mouth_dcl(F, key):
        if V.n(fwd)[2] < -0.2: return
        for o in (-1, 1):
            q = visible(F, hp(14.8, -1.9, o * 1.6), FX, FY, tol=2.0, mats=(FACE,))
            if q: put(key, q[0], q[1], INK)
        if jaw > 0.3:
            for i in range(6):
                tt = i / 5
                q = visible(F, hp(5.0 + 5.4 * tt, -2.8 - jaw * (1.0 + 1.0 * tt)), FX, FY, tol=3.0, mats=(FACE,))
                if q:
                    put(key, q[0], q[1], MOUTH)
                    if jaw > 0.7: put(key, q[0], q[1] + 1, MOUTH)
    S.decals.append(mouth_dcl)

    # ---- the fire under the hide: a few cracks that glow, on the forearms and the belly (small: the hot pixels bloom)
    def crack_dcl(F, key):
        def line(pts, out):
            prev = None
            for i, p3 in enumerate(pts):
                sp = onsurf(F, p3, out, reach=12.0)
                q = visible(F, sp, FX, FY, tol=1.0, mats=(HIDE,)) if sp is not None else None
                if q and prev:
                    (x0, y0), (x1, y1) = prev, q; n = max(abs(x1 - x0), abs(y1 - y0))
                    for j in range(n + 1):
                        X = int(round(x0 + (x1 - x0) * j / max(1, n))); Y = int(round(y0 + (y1 - y0) * j / max(1, n)))
                        put(key, X, Y, EMBER if (i + j) % 3 else EMBER_HI)
                    put(key, x0 + (1 if x1 >= x0 else -1), y0 + 1, EMBER_LO)
                prev = q
        for side in 'LR':
            o = 1 if side == 'L' else -1
            e3, h3 = J['el' + side], J['hand' + side]
            ax_ = sub(h3, e3); pp = nrm(cross(ax_, [0, 1, 0])) if abs(nrm(ax_)[1]) < 0.95 else [1, 0, 0]
            out = nrm(add(add(fw, scl(sx, o * 0.6)), scl(up, 0.2)))
            line([add(lerp(e3, h3, u), scl(pp, j)) for u, j in ((0.2, 0.0), (0.34, 1.2 * o), (0.46, -0.4 * o), (0.6, 0.8 * o))], out)
        bc = add(add(wst, scl(fw, 6.0)), scl(up, 3.0))
        line([add(bc, add(scl(sx, a_), scl(up, b_))) for a_, b_ in ((-1.0, 4.2), (0.4, 2.4), (-0.4, 0.6), (0.8, -1.2), (0.2, -2.8))], fw)
        line([add(bc, add(scl(sx, a_), scl(up, b_))) for a_, b_ in ((0.4, 2.4), (2.4, 1.6), (3.2, 0.2))], fw)
    S.decals.append(crack_dcl)
    return S, J, V


# ================================================================ the attack's effects (their own layers)
class FxBuf:
    """a flat scratch layer in frame pixels, the hooves' point at (FX, FY)"""
    def __init__(self, W_, H_, FX_, FY_):
        self.W, self.H, self.FX, self.FY = W_, H_, FX_, FY_; self.d = {}

    def set(self, x, y, c):
        x, y = int(round(x)) + self.FX, int(round(y)) + self.FY
        if 0 <= x < self.W and 0 <= y < self.H: self.d[(x, y)] = c

    def image(self, alpha):
        im = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0)); p = im.load()
        for (x, y), c in self.d.items(): p[x, y] = tuple(c[0]) + (alpha(c),) if isinstance(c[0], tuple) else tuple(c) + (alpha(c),)
        return im


def fillpoly(B, pts, colf):
    """a filled polygon (pixel centres on integers); colf(x, y) gives the colour (or None to skip)"""
    ys = [p[1] for p in pts]
    for y in range(math.ceil(min(ys) - 0.5), math.floor(max(ys) + 0.5) + 1):
        xs = []
        for i in range(len(pts)):
            (ax, ay), (bx, by) = pts[i], pts[(i + 1) % len(pts)]
            if (ay <= y < by) or (by <= y < ay): xs.append(ax + (y - ay) * (bx - ax) / (by - ay))
        xs.sort()
        for a, b in zip(xs[0::2], xs[1::2]):
            for x in range(math.ceil(a - 0.5), math.ceil(b - 0.5)):
                c = colf(x, y)
                if c: B.set(x, y, c)


def hull(pts):
    pts = sorted(set((round(x, 2), round(y, 2)) for x, y in pts))
    if len(pts) < 3: return pts
    def half(seq):
        h_ = []
        for p_ in seq:
            while len(h_) >= 2 and (h_[-1][0] - h_[-2][0]) * (p_[1] - h_[-2][1]) - (h_[-1][1] - h_[-2][1]) * (p_[0] - h_[-2][0]) <= 0: h_.pop()
            h_.append(p_)
        return h_
    lo, hi = half(pts), half(pts[::-1])
    return lo[:-1] + hi[:-1]


# ---- bold pixel-art effects, shared with the demon: hard edges, stepped tones, full opacity, chunky 2x2 sparks, 3-tone puffs
def fx_crescent(F, P, samples, T, core_from=0.7):
    """a solid swing crescent. samples: oldest first, each (t, [(tip3, inner3), ...]) with t from 0 (tail) to 1 (head); the band
    spans every tip/inner pair. T = (dark, tint, core): the tail and inner edge dark, the body a saturated tint, a hot core along
    the leading edge toward the head. Stepped, no gradients."""
    dark, tint, core = T
    def band(i, f0, f1):
        pts = []
        for j in (i, i + 1):
            for tip, inn in samples[j][1]:
                pts += [P(lerp(tip, inn, f0)), P(lerp(tip, inn, f1))]
        return hull(pts)
    n = len(samples) - 1
    for i in range(n):                                                         # the whole band: dark at the tail, tint after
        t1 = samples[i + 1][0]
        poly = band(i, 0.0, 1.0)
        if len(poly) >= 3: fillpoly(F, poly, lambda x, y, c=(dark if t1 < 0.3 else tint): c)
    for i in range(n):                                                         # the inner edge stays dark along the body
        t1 = samples[i + 1][0]
        if t1 < 0.3: continue
        poly = band(i, 0.72, 1.0)
        if len(poly) >= 3: fillpoly(F, poly, lambda x, y: dark)
    for i in range(n):                                                         # the leading edge: tint into the tail, a hot core toward the head
        t1 = samples[i + 1][0]
        if t1 < 0.15: continue
        if t1 >= core_from:
            poly = band(i, 0.0, 0.14 + 0.22 * (t1 - core_from) / (1 - core_from))
            if len(poly) >= 3: fillpoly(F, poly, lambda x, y: core)
        else:
            poly = band(i, 0.0, 0.3)
            if len(poly) >= 3: fillpoly(F, poly, lambda x, y: tint)


def fx_spark(F, x, y, c, c2=None):
    """a chunky 2x2 spark (with a 1-pixel cross of a second colour round it, if given)"""
    for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)): F.set(x + dx, y + dy, c)
    if c2:
        for dx, dy in ((-1, 0), (2, 1), (1, -1), (0, 2)): F.set(x + dx, y + dy, c2)


def fx_blob(F, cx, cy, r, T, squash=0.75):
    """a 3-tone lump lit from the upper left (dust, smoke, a rock)"""
    R = int(math.ceil(r)) + 1
    for yy in range(-R, R + 1):
        for xx in range(-R, R + 1):
            u, w = (xx + 0.5) / (r + 0.25), (yy + 0.5) / (r * squash + 0.25)
            if u * u + w * w > 1: continue
            lam = -0.62 * u - 0.78 * w
            F.set(cx + xx, cy + yy, T[2] if lam > 0.3 else T[1] if lam > -0.35 else T[0])


def fx_puff(F, cx, cy, r, T, age, seed=0, rise=0.0):
    """a dust puff that grows and breaks up as it ages (0: one fat lump; 1: three; 2: a scatter of small ones drifting apart)"""
    rnd = [((seed * 7919 + k * 104729) % 997) / 997.0 for k in range(12)]
    if age < 0.5:
        fx_blob(F, cx, cy - rise, r, T)
    elif age < 1.5:
        for k in range(3):
            a = rnd[k] * 6.28 + k * 2.1
            fx_blob(F, cx + math.cos(a) * r * 0.75, cy - rise + math.sin(a) * r * 0.4, r * 0.72, T)
    else:
        for k in range(3):
            a = rnd[k] * 1.5 + k * 2.09
            fx_blob(F, cx + math.cos(a) * r * 1.1, cy - rise + math.sin(a) * r * 0.55 - rnd[k + 5] * r * 0.5, max(1.5, r * 0.62), T)


def fx_rock(F, x, y, T, big=False):
    """a chunk of rubble: 2x2 (or 3x3), light top-left, dark bottom-right"""
    if big:
        for dx, dy, i in ((0, 0, 2), (1, 0, 2), (2, 0, 1), (0, 1, 2), (1, 1, 1), (2, 1, 0), (0, 2, 1), (1, 2, 0), (2, 2, 0)): F.set(x + dx, y + dy, T[i])
    else:
        for dx, dy, i in ((0, 0, 2), (1, 0, 1), (0, 1, 1), (1, 1, 0)): F.set(x + dx, y + dy, T[i])


def fx_ring(F, cx, cy, r, tones, gaps=0, seed=0, squash=0.5):
    """a thick shock ring on the ground, its bands in stepped tones (outermost first); gaps breaks it into arcs"""
    n = max(24, int(r * 7))
    for k in range(n):
        a = k / n * 2 * math.pi
        if gaps and int((a + seed) / (2 * math.pi) * gaps * 2) % 2: continue
        for dr, c in enumerate(tones):                                         # each band a pixel thick on screen, across and down alike
            F.set(cx + math.cos(a) * (r - dr), cy + math.sin(a) * (r * squash - dr), c)


def fx_crack(F, cx, cy, a, L, c, glow=None, seed=0):
    """a crack in the ground running out from the strike: two pixels wide near the middle, one at the end, jagged"""
    x, y = cx, cy
    for j in range(int(L)):
        aj = a + 0.45 * math.sin(j * 1.7 + seed)
        x += math.cos(aj); y += math.sin(aj) * 0.5
        F.set(x, y, glow if (glow and j < L * 0.45) else c)
        if j < L * 0.55: F.set(x, y + 1, c)


SM = [(30, 24, 36), (66, 38, 40), (228, 122, 62)]                            # the boss's swing: its own near-black at the tail, a smoked ember body, an ember edge
DUST = [(92, 76, 84), (146, 128, 124), (196, 180, 166)]
ROCK = [(40, 32, 44), (76, 64, 76), (118, 104, 108)]
CRACK = (24, 16, 30)


def _swing_samples(J, phase, n=16):
    """the claw points' path from the previous attack key to this one, both hands"""
    k0, k1 = ATTACK[phase - 1], ATTACK[phase]
    pel_ = J['pelvis']; out = []
    for i in range(n + 1):
        t = i / n
        hk = [k0['hand'][j] + (k1['hand'][j] - k0['hand'][j]) * t for j in range(3)]
        cd = nrm([k0['cd'][j] + (k1['cd'][j] - k0['cd'][j]) * t for j in range(3)])
        cr = k0['crouch'] + (k1['crouch'] - k0['crouch']) * t
        ln = k0['lean'] + (k1['lean'] - k0['lean']) * t
        sp = k0['spread'] + (k1['spread'] - k0['spread']) * t
        yw = math.radians(k0['yaw'] + (k1['yaw'] - k0['yaw']) * t) + J['cheat']
        pc = scl(pel_, 1 / SC); pairs = []
        for o in (-1, 1):
            hand3 = scl(roty(rotx(v(hk[0] + o * (sp * 0.5) * (0.4 + 0.6 * t) + pc[0], hk[1] - cr + J['up'] / SC, hk[2]), ln * 0.5, pc), yw, pc), SC)
            cdw = roty(cd, yw)
            acr = nrm(cross(cdw, [0, 1, 0])) if abs(cdw[1]) < 0.95 else roty([1, 0, 0], yw)
            tip3 = add(hand3, scl(cdw, 13.0))
            if tip3[1] < 1.0: tip3[1] = 1.0
            w = 11.0 * (t ** 1.1) + 2.0
            inn3 = add(hand3, scl(cdw, 13.0 - w))
            pairs.append([(add(tip3, scl(acr, f * 3.2)), add(inn3, scl(acr, f * 2.6))) for f in (-1, 1)])   # one hand's three claws: a band this wide
        out.append((t, pairs))
    return out


def effects(J, V, phase):
    """the swing: a solid crescent swept by both hands' claws (smash, impact), an ember leading edge, a smoked ember body,
    its own near-black at the tail; 2x2 sparks thrown off the claws. The slam (impact to settle): a white flash, a thick shock ring that
    spreads and breaks into arcs, then into clumps of dust; cracks running out through the ground; rubble flung up and falling;
    dust puffs that grow and break up. Each effect lies in front of him or behind him by its own depth."""
    P = V.p; yaw = J['yaw']
    smear = burst = None; smear_front = burst_front = True
    if phase in (3, 4):
        F = FxBuf(W, H, FX, FY)
        sm = _swing_samples(J, phase)
        hands = [[(t, pr[h]) for t, pr in sm] for h in (0, 1)]
        far = sorted(hands, key=lambda hs: V.depth(hs[-1][1][0][0]))                           # the far hand's crescent first
        for hs in far: fx_crescent(F, P, hs, SM)
        last = [hs[-1][1][0] for hs in hands]; prev = [hs[-4][1][0] for hs in hands]
        for k, ((tip, _), (tp0, _)) in enumerate(zip(last, prev)):                             # sparks thrown off ahead of the claws
            a, b = P(tip), P(tp0); dx, dy = a[0] - b[0], a[1] - b[1]; L = math.hypot(dx, dy) or 1
            for j, (f, side) in enumerate(((0.5, 3), (1.1, -3), (1.6, 2))):
                x = a[0] + dx / L * 4 * f + (-dy / L) * side; y = a[1] + dy / L * 4 * f + (dx / L) * side
                fx_spark(F, x, y, SM[2] if j == 0 else SM[1], SM[1] if j == 0 else None)
        mid3 = scl(add(sm[10][1][0][0][0], sm[10][1][1][0][0]), 0.5)
        smear_front = V.depth(mid3) > V.depth(J['chest']) - 0.5
        smear = F.image(lambda c: 255)
    if phase in (4, 5, 6, 7):
        F = FxBuf(W, H, FX, FY)
        hit = scl(add(J['handL'], J['handR']), 0.5); hit = add(hit, scl(roty([0, 0, 1], yaw), 6.0)); hit[1] = 0.0
        hc = P(hit); cx, cy = hc
        age = phase - 4
        for ci in range(7):                                                                      # the cracks, there from the impact on
            a = ci / 7 * 2 * math.pi + 0.4
            fx_crack(F, cx, cy, a, 9 + (ci * 37 % 6) + min(age, 1) * 3, CRACK, glow=SM[1] if age == 0 else None, seed=ci)
        if age == 0:                                                                             # the flash (fx layer only: not baked into the sheet)
            for yy in range(-8, 9):
                for xx in range(-16, 17):
                    d2 = (xx / 16.0) ** 2 + (yy / 8.0) ** 2
                    if d2 <= 1: F.set(cx + xx, cy + yy, SM[2] if d2 < 0.22 else SM[1] if d2 < 0.6 else SM[0])
            fx_ring(F, cx, cy, 17, [SM[0], SM[1], SM[2]])
            for k, (dx, dy) in enumerate(((-12, -9), (11, -10), (-3, -14), (15, -4), (-16, -3))):  # sparks flying out of the flash
                fx_spark(F, cx + dx, cy + dy, SM[2] if k % 2 == 0 else SM[1], SM[1] if k % 2 == 0 else None)
            for dx, dy, big in ((-9, -6, True), (8, -7, False), (2, -10, True), (13, -3, False), (-14, -2, False)):
                fx_rock(F, cx + dx, cy + dy, ROCK, big)
        elif age == 1:
            fx_ring(F, cx, cy, 24, [DUST[2], DUST[1], DUST[0]], gaps=4, seed=0.4)
            for k, (dx, dy, r) in enumerate(((-13, -4, 6.0), (13, -5, 5.4), (0, -8, 5.0), (-22, 1, 4.2), (22, 0, 4.0))):
                fx_puff(F, cx + dx, cy + dy, r, DUST, 0, seed=k, rise=2)
            for dx, dy, big in ((-12, -14, True), (10, -16, False), (3, -19, True), (17, -9, False), (-19, -8, False)):
                fx_rock(F, cx + dx, cy + dy, ROCK, big)
            for dx, dy in ((-6, -12), (7, -11)): fx_spark(F, cx + dx, cy + dy, SM[1])
        elif age == 2:
            fx_ring(F, cx, cy, 29, [DUST[1], DUST[0]], gaps=6, seed=1.1)
            for k, (dx, dy, r) in enumerate(((-16, -7, 6.4), (16, -8, 6.0), (0, -12, 5.4), (-27, 0, 4.6), (27, -1, 4.4))):
                fx_puff(F, cx + dx, cy + dy, r, DUST, 1, seed=k, rise=4)
            for dx, dy, big in ((-14, -8, False), (12, -9, True), (4, -6, False), (20, -2, False), (-22, -1, True)):
                fx_rock(F, cx + dx, cy + dy, ROCK, big)
        else:
            for k, (dx, dy, r) in enumerate(((-18, -10, 5.6), (18, -11, 5.2), (0, -16, 4.8), (-29, -3, 4.0), (29, -4, 3.8))):
                fx_puff(F, cx + dx, cy + dy, r, DUST, 2, seed=k, rise=5)
            for dx, dy in ((-15, 0), (13, 1), (21, 2), (-23, 1)): fx_rock(F, cx + dx, cy + dy, ROCK)
        burst_front = V.depth(hit) > V.depth(J['pelvis'])
        burst = F.image(lambda c: 255)
    return smear, smear_front, burst, burst_front


# ================================================================ a frame, the sheet, the previews
def paint(theta, phase, kind):
    S, J, V = sculpt(theta, phase, kind)
    F = render(S, W, H, FX, FY)
    body = finish(F)
    smear = burst = None; sf = bf = True
    if kind == 'attack':
        if phase == int(phase): smear, sf, burst, bf = effects(J, V, int(phase))
        elif phase > 4: _, _, burst, bf = effects(sculpt(theta, int(phase), kind)[1], V, int(phase))
    return {'body': body, 'smear': smear, 'smear_front': sf, 'burst': burst, 'burst_front': bf}


def paint_body(theta, phase, kind):
    return paint(theta, phase, kind)['body']


def compose(fr):
    """the body with its swing: behind him or in front of him by its own depth. (The ground burst is not baked in: the game
    draws the crater, the stone and the dust itself, in the world. It is still in boss_fx.png, for reference.)"""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for key in ('smear',):
        if fr[key] is not None and not fr[key + '_front']: im.alpha_composite(fr[key])
    im.alpha_composite(fr['body'])
    for key in ('smear',):
        if fr[key] is not None and fr[key + '_front']: im.alpha_composite(fr[key])
    return im


def fx_layer(fr):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for key in ('burst', 'smear'):
        if fr[key] is not None: im.alpha_composite(fr[key])
    return im


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']                       # rows of the sheet; S faces the camera
# the loops are drawn with an in-between after every key (fractional phases): twice as smooth at the same speed
ATTACK_PH = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 5.5, 6, 6.5, 7]
ROAR_PH = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 4.5, 5]
RISE_PH = [0, 1, 2, 2.5, 3, 3.5, 4, 4.5, 5]


def _ms(keys_ms, phases):
    """each drawn frame's time: a key's time shared between it and the in-between after it"""
    out = []
    for j, ph in enumerate(phases):
        k = int(ph); halved = (ph != k) or (j + 1 < len(phases) and phases[j + 1] == k + 0.5)
        out.append(int(round(keys_ms[k] / (2 if halved else 1))))
    return out


COLS = [('idle', i / 2) for i in range(12)] + [('walk', i / 2) for i in range(16)] + [('attack', p) for p in ATTACK_PH] + [('roar', p) for p in ROAR_PH] + [('rise', p) for p in RISE_PH]
ANIMS = {'idle': {'from': 0, 'frames': 12, 'ms': 100}, 'walk': {'from': 12, 'frames': 16, 'ms': 65},
         'attack': {'from': 28, 'frames': len(ATTACK_PH), 'ms': _ms(ATTACK_MS, ATTACK_PH), 'keys': ATTACK_PH},
         'roar': {'from': 28 + len(ATTACK_PH), 'frames': len(ROAR_PH), 'ms': _ms(ROAR_MS, ROAR_PH), 'keys': ROAR_PH},
         'rise': {'from': 28 + len(ATTACK_PH) + len(ROAR_PH), 'frames': len(RISE_PH), 'ms': _ms(RISE_MS, RISE_PH), 'keys': RISE_PH}}


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 24.0) ** 2 + ((y + 0.5 - FY - 0.5) / 6.0) ** 2
            if d <= 1: p[x, y] = (16, 10, 18, 125 if d < 0.5 else 80)
    return im


def ground(w, h, seed=7, dark=True):
    """a patch of top-down grass for the previews: flat clusters, no noise"""
    import random
    rnd = random.Random(seed)
    G = [(38, 58, 44), (48, 72, 50), (62, 88, 58)] if dark else [(62, 98, 58), (78, 118, 66), (98, 138, 78)]
    im = Image.new('RGBA', (w, h), G[1] + (255,)); p = im.load()
    for _ in range(w * h // 60):
        x, y = rnd.randrange(1, w - 3), rnd.randrange(1, h - 2)
        c = G[2] if rnd.random() < 0.5 else G[0]
        for dx, dy in ((0, 0), (1, 0), (1, -1) if c == G[2] else (1, 1)):
            p[x + dx, y + dy] = c + (255,)
    return im


def knight_still(row='S'):
    """the knight from his finished sheet (only to stand beside the boss for scale); None if it is not there"""
    try:
        js = json.load(open(os.path.join(HERE, 'knight_sheet.json')))
        info = js.get('baked', js)
        im = Image.open(os.path.join(HERE, info['image'])).convert('RGBA')
        fw, fh = info['frame']['w'], info['frame']['h']; fx, fy = info['feet']['x'], info['feet']['y']
        r = js['rows'].index(row)
        fr = im.crop((0, r * fh, fw, r * fh + fh))
        z = int(info.get('scale', 4 if '4x' in info['image'] else 1))
        fr = fr.resize((fw // z, fh // z), Image.NEAREST)
        return fr, fx // z, fy // z
    except Exception:
        return None


def _paint_job(args):
    d, k, i = args
    return (d, k, i), paint(math.radians(DIRS[d]), i, k)


def build_all(procs=4):
    jobs = [(d, k, i) for d in ROWS for k, i in COLS]
    try:
        from multiprocessing import Pool
        with Pool(procs) as pool:
            return dict(pool.map(_paint_job, jobs, chunksize=4))
    except Exception:
        return dict(_paint_job(j) for j in jobs)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    F = build_all()
    sheet = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    fxs = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    body = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
    fxmeta = {}
    for r, d in enumerate(ROWS):
        for c, (k, i) in enumerate(COLS):
            fr = F[(d, k, i)]
            sheet.paste(compose(fr), (c * W, r * H)); body.paste(fr['body'], (c * W, r * H))
            if fr['smear'] is not None or fr['burst'] is not None:
                fxs.paste(fx_layer(fr), (c * W, r * H))
                fxmeta['%s/%s%s' % (d, k, i)] = {kk: ('front' if fr[kk + '_front'] else 'behind') for kk in ('smear', 'burst') if fr[kk] is not None}
    sheet.save(os.path.join(OUT, 'boss_sheet.png')); body.save(os.path.join(OUT, 'boss_body.png')); fxs.save(os.path.join(OUT, 'boss_fx.png'))
    sh = shadow_img(); sh.save(os.path.join(OUT, 'boss_shadow.png'))
    json.dump({'image': 'boss_sheet.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS,
               'columns': ['idle %d' % (i + 1) for i in range(12)] + ['walk %d' % (i + 1) for i in range(16)] + ['attack %d' % (i + 1) for i in range(len(ATTACK_PH))] + ['roar %d' % (i + 1) for i in range(len(ROAR_PH))] + ['rise %d' % (i + 1) for i in range(len(RISE_PH))],
               'animations': ANIMS, 'shadow': 'boss_shadow.png',
               'layers': {'body': 'boss_body.png', 'fx': 'boss_fx.png', 'fx_order': fxmeta,
                          'note': 'boss_sheet.png has the body and its swing (smear) put together already; the ground burst is not in it (the game draws its own crater). The layers are there for an engine that wants to draw them itself; fx_order says, frame by frame, whether each goes in front of the body or behind it.'},
               'strike': {'animation': 'attack', 'frame': ATTACK_PH.index(4), 'key': 4, 'column': ANIMS['attack']['from'] + ATTACK_PH.index(4)},
               'notes': ['every direction is the figure turned, not mirrored', 'boss_shadow.png goes under every frame', 'the claws strike the ground on attack 5 (index 4): time the hit to it']},
              open(os.path.join(OUT, 'boss_sheet.json'), 'w'), indent=1)
    # previews: all eight at 3x on dark ground, cycling walk, attack, roar, idle; the knight beside them for scale
    Z = 3
    GH = 170; FL = 130                                                                           # the ground's height, and the row the hooves stand on
    G = ground(8 * 84 + 40, GH, 4).resize(((8 * 84 + 40) * Z, GH * Z), Image.NEAREST)
    shz = sh.resize((W * Z, H * Z), Image.NEAREST)
    kn = knight_still('S')
    seq = [('walk', t % 8, 130) for t in range(16)] + [('attack', i, ATTACK_MS[i]) for i in range(8)] * 2 + [('roar', i, ROAR_MS[i]) for i in range(6)] + [('idle', t % 6, 200) for t in range(12)]
    frames, ms = [], []
    for k, i, d_ms in seq:
        f = G.copy()
        if kn: f.alpha_composite(kn[0].resize((kn[0].width * Z, kn[0].height * Z), Image.NEAREST), ((20 - kn[1]) * Z, (FL - kn[2]) * Z))
        for j, d in enumerate(ROWS):
            x0 = 40 + j * 84 - 22
            f.alpha_composite(shz, (x0 * Z, (FL - FY) * Z)); f.alpha_composite(compose(F[(d, k, i)]).resize((W * Z, H * Z), Image.NEAREST), (x0 * Z, (FL - FY) * Z))
        frames.append(f); ms.append(d_ms)
    pal = [fr_.convert('P', palette=Image.ADAPTIVE, colors=160) for fr_ in frames]
    pal[0].save(os.path.join(OUT, 'preview_boss_8dir.gif'), save_all=True, append_images=pal[1:], duration=ms, loop=0, disposal=2)
    # a still: the boss facing south-west roaring, the knight facing him, on dark ground
    Sg = ground(200, 150, 21).resize((200 * Z, 150 * Z), Image.NEAREST)
    bx, by = 128, 128
    Sg.alpha_composite(shz, ((bx - FX) * Z, (by - FY) * Z)); Sg.alpha_composite(compose(F[('SW', 'roar', 3)]).resize((W * Z, H * Z), Image.NEAREST), ((bx - FX) * Z, (by - FY) * Z))
    kn2 = knight_still('NE')
    if kn2:
        kx, ky = 52, 136
        Sg.alpha_composite(kn2[0].resize((kn2[0].width * Z, kn2[0].height * Z), Image.NEAREST), ((kx - kn2[1]) * Z, (ky - kn2[2]) * Z))
    Sg.save(os.path.join(OUT, 'preview_boss.png'))
    print('written boss')
