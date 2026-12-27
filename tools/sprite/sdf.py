"""3D -> pixel-art renderer (the Dead Cells approach, in miniature).

Characters are modelled from signed-distance primitives (capsules, ellipsoids,
rounded boxes...) placed on a posed skeleton, ray-marched through an
orthographic top-down 3/4 camera, toon-shaded into palette ramps, and reduced
to clean pixel clusters with a silhouette outline. Fully vectorised numpy.
"""
import numpy as np, math
from PIL import Image
from sk import PAL, rgb

# ------------------------------------------------------------------ math
def V(*a): return np.array(a, dtype=np.float64)
def nrm(v): return v / (np.linalg.norm(v) + 1e-9)
def rotY(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rotX(a):
    c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def rotZ(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

# ------------------------------------------------------------------ primitives (P: (N,3))
def sd_sphere(P, c, r): return np.linalg.norm(P - c, axis=1) - r
def sd_ellipsoid(P, c, rad, R=None):
    q = P - c
    if R is not None: q = q @ R          # world -> local (R columns are local axes)
    q = q / rad
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm(q / rad, axis=1)
    return k0 * (k0 - 1.0) / (k1 + 1e-9)
def sd_capsule(P, a, b, ra, rb):
    """round cone between a (radius ra) and b (radius rb)"""
    ba = b - a; l2 = ba @ ba + 1e-9
    pa = P - a
    h = np.clip((pa @ ba) / l2, 0, 1)
    r = ra + (rb - ra) * h
    return np.linalg.norm(pa - np.outer(h, ba), axis=1) - r
def sd_box(P, c, half, R=None, rr=0.0):
    q = P - c
    if R is not None: q = q @ R
    d = np.abs(q) - (half - rr)
    return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(np.max(d, axis=1), 0) - rr
def sd_cyl(P, c, r, h, R=None, rr=0.0):
    """vertical (local y) capped cylinder, radius r, half-height h"""
    q = P - c
    if R is not None: q = q @ R
    d0 = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2) - (r - rr)
    d1 = np.abs(q[:, 1]) - (h - rr)
    return np.minimum(np.maximum(d0, d1), 0) + np.sqrt(np.maximum(d0, 0) ** 2 + np.maximum(d1, 0) ** 2) - rr
def sd_torus(P, c, R0, r, Rm=None):
    q = P - c
    if Rm is not None: q = q @ Rm
    a = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2) - R0
    return np.sqrt(a ** 2 + q[:, 1] ** 2) - r

def sd_sheet(P, c, half, R=None, bend=0.0, folds=0.0, fold_f=0.9, hem=0.0, seed=0.0):
    """cloth sheet in local xy plane: bends around +z, vertical folds, ragged bottom hem"""
    q = P - c
    if R is not None: q = q @ R
    x, y, z = q[:, 0], q[:, 1], q[:, 2]
    z = z + bend * x * x + folds * np.sin(x * fold_f + seed) * np.clip((half[1] - y) / (2 * half[1]), 0.2, 1)
    yb = -half[1] + hem * (0.5 + 0.5 * np.sin(x * 1.7 + seed * 3) * np.sign(np.sin(x * 0.85 + seed)))
    hy = (half[1] - yb) / 2; cy = (half[1] + yb) / 2
    qq = np.stack([x, y - cy, z], 1)
    d = np.abs(qq) - np.stack([np.full_like(x, half[0]), hy, np.full_like(x, half[2])], 1)
    return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(np.max(d, axis=1), 0) - 0.3

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)

# ------------------------------------------------------------------ scene
class Scene:
    """parts: (fn(P)->d, mat, group, k). Parts in the same group are smooth-unioned (k);
    groups are hard-unioned. mat may be a string or fn(P)->array of material indices."""
    def __init__(self):
        self.parts = []; self.subs = []
    def add(self, fn, mat, group=None, k=0.0):
        self.parts.append((fn, mat, group, k)); return self
    def sub(self, fn, k=0.0, only=None):
        """carve fn out of everything (or only parts whose mat is in `only`)"""
        self.subs.append((fn, k, only)); return self

    def eval(self, P, want_mat=False):
        N = len(P)
        groups = {}
        for i, (fn, mat, grp, k) in enumerate(self.parts):
            d = fn(P)
            key = grp if grp is not None else ('_', i)
            if key in groups:
                gd, gm, gk = groups[key]
                if k > 0:
                    nd = smin(gd, d, k)
                else:
                    nd = np.minimum(gd, d)
                if want_mat:
                    gm = np.where(d < gd, i, gm)
                groups[key] = (nd, gm, k)
            else:
                groups[key] = (d, np.full(N, i), k)
        D = np.full(N, 1e9); M = np.zeros(N, dtype=int)
        for gd, gm, _ in groups.values():
            if want_mat: M = np.where(gd < D, gm, M)
            D = np.minimum(D, gd)
        for fn, k, only in self.subs:
            D = np.maximum(D, -fn(P))
        return (D, M) if want_mat else D

    def _matname(self, i, P):
        m = self.parts[i][1]
        return m if isinstance(m, str) else 'fn'

# ------------------------------------------------------------------ materials (palette ramps, dark->light)
RAMP = {
    'steel': ['s0', 's1', 's2', 's3', 's4', 's5'],
    'steeldk': ['k1', 's0', 's1', 's2', 's3', 's4'],
    'cloth': ['r0', 'r1', 'r2', 'r3', 'r4'],
    'brass': ['g0', 'g1', 'g2', 'g3'],
    'leather': ['l0', 'l1', 'l2', 'l3'],
    'bone': ['b0', 'b1', 'b2', 'b3'],
    'demon': ['k0', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'],
    'horn': ['k0', 'd1', 'd3', 'b0', 'b1', 'b2'],
    'claw': ['d1', 'b0', 'b1', 'b2', 'b3'],
    'rag': ['k1', 'l0', 'l1', 'l2'],
    'iron': ['k0', 'k1', 'k2', 's0', 's1', 's2', 's3'],
    'robe': ['k0', 'k1', 'd1', 'd2', 'c1', 'c2', 'c3'],
    'mantle': ['x0', 'r0', 'r1', 'r2', 'r3', 'r4'],
    'wing': ['k0', 'x0', 'r0', 'r1', 'r2', 'r3'],
    'hood': ['k0', 'k1', 'd1', 'd2', 'c1', 'c2', 'c3'],
    'maw2': ['x0', 'x1', 'x2'],
    'gold': ['g0', 'g1', 'g2', 'g3'],
    'black': ['k0', 'k0', 'k1'],
    'steelhi': ['s3', 's4', 's5', 's5'],
    # emissive (flat, unlit)
    'ember': ['e2', 'e3', 'e4'],
    'emberdim': ['e0', 'e1', 'e2'],
    'blight': ['v1', 'v2', 'v3'],
    'soul': ['u1', 'u2', 'u3'],
    'maw': ['x0', 'x1', 'x2', 'x3'],
    'teeth': ['b1', 'b2', 'b3'],
}
SHINY = {'steel': 0.9, 'steeldk': 0.7, 'iron': 0.6, 'brass': 0.8, 'gold': 0.9, 'horn': 0.35, 'claw': 0.4, 'demon': 0.75, 'teeth': 0.3}
RIMBOOST = {'demon': 1.6, 'horn': 1.0, 'robe': 1.8, 'hood': 1.8, 'wing': 1.4}
MATBIAS = {'robe': 0.08, 'hood': 0.1, 'wing': 0.1, 'demon': 0.03}
EMISSIVE = {'ember', 'emberdim', 'blight', 'soul'}

# per-material band thresholds (shadow|base, base|light)
FLAT_T = {'steel': (0.3, 0.8), 'steeldk': (0.28, 0.78), 'demon': (0.2, 0.5), 'iron': (0.25, 0.7), 'cloth': (0.25, 0.72),
          'robe': (0.2, 0.55), 'hood': (0.2, 0.55), 'wing': (0.2, 0.55), 'horn': (0.25, 0.6)}
# flat 2D cel tones per material: [line, shadow, base, light, highlight]
TONES = {
    'steel': ['s0', 's2', 's3', 's4', 's5'],
    'steeldk': ['s0', 's1', 's2', 's3', 's4'],
    'steelhi': ['s2', 's4', 's4', 's5', 's5'],
    'cloth': ['r0', 'r1', 'r2', 'r3', 'r4'],
    'brass': ['g0', 'g0', 'g1', 'g2', 'g3'],
    'gold': ['g0', 'g1', 'g2', 'g3', 'g3'],
    'leather': ['l0', 'l0', 'l1', 'l2', 'l3'],
    'bone': ['b0', 'b0', 'b1', 'b2', 'b3'],
    'demon': ['k0', 'd0', 'd2', 'd4', 'd5'],
    'horn': ['k0', 'd2', 'b0', 'b1', 'b2'],
    'claw': ['d1', 'b0', 'b1', 'b2', 'b3'],
    'rag': ['k1', 'l0', 'l1', 'l2', 'l3'],
    'iron': ['k0', 'k1', 's0', 's1', 's3'],
    'robe': ['k0', 'k1', 'd2', 'c1', 'c2'],
    'hood': ['k0', 'k1', 'd2', 'c1', 'c2'],
    'mantle': ['x0', 'r0', 'r1', 'r2', 'r3'],
    'wing': ['k0', 'x0', 'r0', 'r1', 'r2'],
    'black': ['k0', 'k0', 'k0', 'k1', 'k1'],
    'maw': ['x0', 'x0', 'x1', 'x2', 'x3'],
    'teeth': ['b0', 'b1', 'b2', 'b3', 'b3'],
}

# ------------------------------------------------------------------ camera + render
PITCH = math.radians(32)   # camera looks down this much

def render(scene, w, h, ox, oy, yaw=0.0, ss=2, light=None, outline=True, fn_mat=None, ambient=0.1,
           rim=0.55, ao=True, bands_bias=None, scale=1.0, style='flat'):
    """Orthographic camera. 1 world unit = 1 pixel. (ox, oy) = pixel of world origin
    (character feet). yaw rotates the CAMERA around the character (facing directions).
    Returns rows of palette keys (None = empty)."""
    # camera basis (world): looking along -fwd
    R = rotY(yaw) @ rotX(-PITCH)
    right = R @ V(1, 0, 0); up = R @ V(0, 1, 0); fwd = R @ V(0, 0, 1)   # fwd points from scene toward camera
    W2, H2 = w * ss, h * ss
    xs = ((np.arange(W2) + 0.5) / ss - ox) / scale
    ys = (oy - (np.arange(H2) + 0.5) / ss) / scale
    X, Y = np.meshgrid(xs, ys)
    X = X.ravel(); Y = Y.ravel()
    origin = np.outer(X, right) + np.outer(Y, up) + fwd * 200
    dirv = -fwd
    N = len(X)
    t = np.zeros(N); hit = np.zeros(N, bool); alive = np.ones(N, bool)
    for it in range(110):
        idx = np.nonzero(alive)[0]
        if len(idx) == 0: break
        P = origin[idx] + np.outer(t[idx], dirv)
        d = scene.eval(P)
        t[idx] += d * 0.9
        done = d < 0.02
        hit[idx[done]] = True
        far = t[idx] > 400
        alive[idx[done | far]] = False
    keys = np.full(N, None, dtype=object)
    gids = np.full(N, -1)
    hi = np.nonzero(hit)[0]
    if len(hi):
        P = origin[hi] + np.outer(t[hi], dirv)
        _, M = scene.eval(P, want_mat=True)
        gmap = {}
        gid_of = []
        for i, part in enumerate(scene.parts):
            key = part[2] if part[2] is not None else ('_', i)
            gmap.setdefault(key, len(gmap)); gid_of.append(gmap[key])
        gids[hi] = np.array(gid_of)[M]
        e = 0.35
        nx = scene.eval(P + V(e, 0, 0)) - scene.eval(P - V(e, 0, 0))
        ny = scene.eval(P + V(0, e, 0)) - scene.eval(P - V(0, e, 0))
        nz = scene.eval(P + V(0, 0, e)) - scene.eval(P - V(0, 0, e))
        Nn = np.stack([nx, ny, nz], 1); Nn /= (np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-9)
        # lights in camera space -> world: key from upper-left-front, rim from behind-right
        Lk = nrm(-0.5 * right + 0.62 * up + 0.8 * fwd) if light is None else light
        Lr = nrm(0.6 * right + 0.5 * up - 0.7 * fwd)
        Vd = fwd
        lam = np.clip(Nn @ Lk, 0, 1)
        Hh = nrm(Lk + Vd)
        spec = np.clip(Nn @ Hh, 0, 1) ** 28
        rimv = np.clip(Nn @ Lr, 0, 1) * (1 - np.clip(Nn @ Vd, 0, 1)) ** 1.5
        occl = np.ones(len(hi))
        if ao:
            for k, wgt in ((2.0, 0.5), (4.5, 0.3), (8.0, 0.2)):
                dd = scene.eval(P + Nn * k)
                occl -= wgt * np.clip((k - dd) / k, 0, 1) * 0.9
            occl = np.clip(occl, 0.2, 1)
        # top-down sky term (things facing up are lit by ambient)
        sky = np.clip(Nn @ V(0, 1, 0), 0, 1) * 0.15
        out = np.empty(len(hi), dtype=object)
        names = np.empty(len(hi), dtype=object)
        for m_i in np.unique(M):
            sel = np.nonzero(M == m_i)[0]
            m = scene.parts[m_i][1]
            if callable(m): names[sel] = m(P[sel])
            else: names[sel] = m
        for m in set(names):
            sel = np.nonzero(names == m)[0]
            ramp = RAMP[m]; n = len(ramp)
            if style == 'flat' and m in TONES:
                T = np.array(TONES[m], dtype=object)
                sh = SHINY.get(m, 0.0)
                L0 = lam[sel] * (0.6 + 0.4 * occl[sel])
                t1, t2 = FLAT_T.get(m, (0.22, 0.66))
                band = np.where(L0 < t1, 1, np.where(L0 < t2, 2, 3))
                band = np.where((rimv[sel] > 0.42) & (band < 3), band + 1, band)
                band = np.where(occl[sel] < 0.45, np.minimum(band, 1), band)
                if sh > 0.5: band = np.where(spec[sel] > 0.55, 4, band)
                elif sh > 0: band = np.where((spec[sel] > 0.8) & (band == 3), 4, band)
                out[sel] = T[band]
                continue
            if m in EMISSIVE:
                v = 0.45 + 0.55 * lam[sel]
            else:
                sh = SHINY.get(m, 0.0)
                v = ambient + sky[sel] + 0.62 * lam[sel] * np.sqrt(occl[sel])
                v = v * (0.45 + 0.55 * occl[sel])
                v = v + rim * rimv[sel] * 0.7 * RIMBOOST.get(m, 1.0) + sh * spec[sel] * 1.2
                v = v + MATBIAS.get(m, 0.0)
                if bands_bias: v = v + bands_bias(m)
            idx = np.clip((np.clip(v, 0, 0.999) * n).astype(int), 0, n - 1)
            out[sel] = np.array(ramp, dtype=object)[idx]
        keys[hi] = out
    # downsample ss x ss by majority vote (keeps clean clusters, no blending)
    keys = keys.reshape(H2, W2); gids = gids.reshape(H2, W2); tt = t.reshape(H2, W2)
    rows = []; G = np.full((h, w), -1); Dp = np.full((h, w), 1e9)
    for y in range(h):
        row = []
        for x in range(w):
            blk = keys[y * ss:(y + 1) * ss, x * ss:(x + 1) * ss].ravel()
            gb = gids[y * ss:(y + 1) * ss, x * ss:(x + 1) * ss].ravel()
            tb = tt[y * ss:(y + 1) * ss, x * ss:(x + 1) * ss].ravel()
            filled = [k for k in blk if k is not None]
            if len(filled) * 2 < len(blk) + (1 if ss > 1 else 0):
                row.append(None); continue
            cnt = {}
            for k in filled: cnt[k] = cnt.get(k, 0) + 1
            win = max(cnt.items(), key=lambda kv: kv[1])[0]
            row.append(win)
            j = [i for i, k in enumerate(blk) if k == win][0]
            G[y, x] = gb[j]; Dp[y, x] = tb[j]
        rows.append(row)
    if style == 'flat':
        rows = smooth_clusters(rows)
        rows = internal_lines(rows, G, Dp)
    if outline: rows = add_outline(rows)
    rows = cleanup(rows)
    return rows

LINE_OF = {}
for _m, _t in TONES.items():
    for _k in _t: LINE_OF.setdefault(_k, _t[0])

def internal_lines(rows, G, D, thresh=2.2):
    """dark contour where one part passes in front of another (2D hand-drawn look)"""
    h, w = len(rows), len(rows[0])
    out = [r[:] for r in rows]
    for y in range(h):
        for x in range(w):
            k = rows[y][x]
            if k is None or G[y, x] < 0: continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                xx, yy = x + dx, y + dy
                if not (0 <= xx < w and 0 <= yy < h) or rows[yy][xx] is None: continue
                if G[yy, xx] != G[y, x] and D[y, x] > D[yy, xx] + thresh:
                    out[y][x] = LINE_OF.get(k, 'k0'); break
    return out

def smooth_clusters(rows):
    """mode filter inside each colour family: kills 1-px speckle between shade bands"""
    h, w = len(rows), len(rows[0])
    fam = {}
    for m, t in TONES.items():
        for k in t: fam.setdefault(k, m)
    out = [r[:] for r in rows]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            k = rows[y][x]
            if k is None: continue
            f = fam.get(k)
            nb = [rows[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1))]
            same = sum(1 for n in nb if n == k)
            if same <= 1:
                cand = {}
                for n in nb:
                    if n is not None and n != k and fam.get(n) == f: cand[n] = cand.get(n, 0) + 1
                if cand:
                    best = max(cand.items(), key=lambda kv: kv[1])
                    if best[1] >= 4: out[y][x] = best[0]
    return out

def add_outline(rows, key='k0'):
    h, w = len(rows), len(rows[0])
    out = [r[:] for r in rows]
    for y in range(h):
        for x in range(w):
            if rows[y][x] is not None: continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                xx, yy = x + dx, y + dy
                if 0 <= xx < w and 0 <= yy < h and rows[yy][xx] not in (None, key):
                    out[y][x] = key; break
    return out

def cleanup(rows):
    """replace isolated single pixels (all 4 neighbours share another colour) -> that colour"""
    h, w = len(rows), len(rows[0])
    out = [r[:] for r in rows]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            c = rows[y][x]
            if c is None: continue
            nb = [rows[y - 1][x], rows[y + 1][x], rows[y][x - 1], rows[y][x + 1]]
            if nb[0] == nb[1] == nb[2] == nb[3] and nb[0] != c and nb[0] is not None:
                out[y][x] = nb[0]
    return out

def to_image(rows, scale=1, bg=None):
    h, w = len(rows), len(rows[0])
    im = Image.new('RGBA', (w, h), bg or (0, 0, 0, 0))
    px = im.load()
    for y in range(h):
        for x in range(w):
            if rows[y][x]: px[x, y] = rgb(rows[y][x]) + (255,)
    return im.resize((w * scale, h * scale), Image.NEAREST)

def contact(rows_list, scale=4, bg=(52, 46, 56), pad=6, small=2):
    """rows_list: list of list of rows-grids"""
    W = max(sum(len(g[0]) * scale + pad for g in row) for row in rows_list) + pad
    Hh = sum(max(len(g) for g in row) * (scale + small) + pad * 3 for row in rows_list)
    out = Image.new('RGB', (W, Hh), bg)
    y = pad
    for row in rows_list:
        x = pad; mh = max(len(g) for g in row)
        for g in row:
            a = to_image(g, scale); out.paste(a, (x, y), a)
            b = to_image(g, small); out.paste(b, (x, y + mh * scale + pad), b)
            x += len(g[0]) * scale + pad
        y += mh * (scale + small) + pad * 3
    return out
