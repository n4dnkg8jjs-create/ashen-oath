"""Props for the knight's world: a treasure chest, a standing torch (and a wall sconce), and bones piles.

Run:  python3 make_props.py      (writes everything into props/)

Same finish as the knight, the demon and the monolith: MetroDefense's painter ported to Python. Each material is a hue-shifted ramp
reduced to three flat tones in chunky clusters, lit from the upper left. A bold ink outline goes round everything, and ink lines
mark wherever one part passes in front of another. The oblique top-down view is the knight's: screen = (x, -y + z / 2).

The props are modelled in 3D and painted with a depth buffer. Faces are planar polygons, bones are capsules and spheres, and each
pixel keeps its depth and the part it belongs to. The lines between parts come from that: a pixel turns to ink where the part next
to it is a different one and nearer. So the chest's lid really turns on its hinge, and bones lying across bones get clean edges.
"""
import math, os, json, time, random
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'props')


def _import_knight():
    for _ in range(30):                                   # the knight's script is edited in parallel: retry a half-written file
        try:
            import make_knight
            return make_knight
        except Exception:
            time.sleep(2)
    import make_knight
    return make_knight


K = _import_knight()
ramp, tone, q3, INK, View, clamp = K.ramp, K.tone, K.q3, K.INK, K.View, K.clamp
v, add, sub, scl, dot, nrm = K.v, K.add, K.sub, K.scl, K.dot, K.nrm
LV = nrm([-0.45, 0.7, 0.5])                               # the light, in view space (x right, y up, z toward us): upper left, front


def norm(a): return math.sqrt(dot(a, a))


# ---------------------------------------------------------------- the camera and the depth buffer
class Cam:
    """the knight's oblique view turned to a facing: screen = (x, -y + z/2); nearer = larger z + y/2"""
    def __init__(self, theta=0.0):
        self.V = View(theta)

    def w(self, q): return self.V.w(q)
    def p(self, q): a = self.V.w(q); return (a[0], -a[1] + 0.5 * a[2])
    def dep(self, q): a = self.V.w(q); return a[2] + 0.5 * a[1]
    def n(self, d): return self.V.w(d)
    def seen(self, n): nv = self.V.w(n); return 0.5 * nv[1] + nv[2] > 1e-6          # faces turned toward the camera


class ZB:
    """pixels with colour, depth and the part that painted them; (ox, oy) is where the prop's ground origin sits"""
    def __init__(self, w, h, ox, oy):
        self.w, self.h, self.ox, self.oy = w, h, ox, oy
        self.d = [[None] * w for _ in range(h)]
        self.z = [[-1e9] * w for _ in range(h)]
        self.g = [[None] * w for _ in range(h)]
        self.cur = None; self.zc = 0.0

    def put(self, x, y, c, z, g=None):
        X, Y = int(round(x)) + self.ox, int(round(y)) + self.oy
        if 0 <= X < self.w and 0 <= Y < self.h and z >= self.z[Y][X]:
            self.d[Y][X] = c; self.z[Y][X] = z; self.g[Y][X] = self.cur if g is None else g

    def set(self, x, y, c): self.put(x, y, c, self.zc)    # for the knight's cap/blob, at one depth
    def darken(self, x, y): pass

    def image(self, alpha=255):
        im = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0)); px = im.load()
        for y in range(self.h):
            for x in range(self.w):
                c = self.d[y][x]
                if c is not None: px[x, y] = c + (alpha,)
        return im


def zfill(B, pts, fn):
    """fill a screen polygon; fn(x, y) gives (colour, depth) or None"""
    ys = [p[1] for p in pts]
    for y in range(math.ceil(min(ys) - 0.5), math.floor(max(ys) + 0.5) + 1):
        xs = []
        for i in range(len(pts)):
            (ax, ay), (bx, by) = pts[i], pts[(i + 1) % len(pts)]
            if (ay <= y < by) or (by <= y < ay): xs.append(ax + (y - ay) * (bx - ax) / (by - ay))
        xs.sort()
        for a, b in zip(xs[0::2], xs[1::2]):
            for x in range(math.ceil(a - 0.5), math.ceil(b - 0.5)):
                r = fn(x, y)
                if r: B.put(x, y, r[0], r[1])


def zpoly(B, cam, pts, tex, normal, colf, group, back=None):
    """a planar polygon. pts: its corners where they are; tex: the same corners in the prop's own frame (for the pattern on it);
    colf(local point, light) gives the colour. Seen from behind it is skipped, or painted with back() (the inside of a shell)."""
    seen = cam.seen(normal)
    if not seen and back is None: return
    nv = cam.n(normal) if seen else scl(cam.n(normal), -1)
    lam = dot(nrm(nv), LV)
    f = colf if seen else back
    sp = [cam.p(q) for q in pts]
    E1 = (sp[1][0] - sp[0][0], sp[1][1] - sp[0][1]); E2 = (sp[-1][0] - sp[0][0], sp[-1][1] - sp[0][1])
    det = E1[0] * E2[1] - E1[1] * E2[0]
    if abs(det) < 1e-6: return
    d0 = cam.dep(pts[0]); d1 = cam.dep(pts[1]) - d0; d2 = cam.dep(pts[-1]) - d0
    t0, t1, t2 = tex[0], sub(tex[1], tex[0]), sub(tex[-1], tex[0])
    B.cur = group
    def fn(x, y):
        dx, dy = x - sp[0][0], y - sp[0][1]
        a = (dx * E2[1] - dy * E2[0]) / det; b = (E1[0] * dy - E1[1] * dx) / det
        c = f(add(add(t0, scl(t1, a)), scl(t2, b)), lam)
        return (c, d0 + a * d1 + b * d2) if c else None
    zfill(B, sp, fn)


def zsphere(B, cam, c, r, T, group, ry=None, flat=0.35, shade=0.0, tex=None):
    """a ball (an ellipsoid if ry differs) with depth; tex(view-space surface point, view normal, light) may give a colour"""
    cx, cy = cam.p(c); dc = cam.dep(c); cv = cam.w(c); ry = ry or r
    B.cur = group
    for y in range(math.floor(cy - ry - 1), math.ceil(cy + ry + 1) + 1):
        for x in range(math.floor(cx - r - 1), math.ceil(cx + r + 1) + 1):
            u, w = (x - cx) / (r + 0.3), (y - cy) / (ry + 0.3); d2 = u * u + w * w
            if d2 > 1: continue
            nz = math.sqrt(1 - d2)
            lam = (u * LV[0] + (-w) * LV[1]) * (1 - flat) + nz * LV[2] + shade
            col = None
            if tex:
                col = tex([cv[0] + u * r, cv[1] - w * ry, cv[2] + nz * r], [u, -w, nz], lam)
                if isinstance(col, (int, float)): lam += col; col = None
            B.put(x, y, col or tone(T, lam), dc + nz * min(r, ry))


def zcap(B, cam, p0, p1, r0, r1, T, group, flat=0.4, shade=0.0, tex=None):
    """a tapered capsule between two points, with depth; tex(t along, s across, lam) may give a colour or a light change"""
    a, b = cam.p(p0), cam.p(p1); da, db = cam.dep(p0), cam.dep(p1)
    dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy or 1e-6; L = math.sqrt(L2); R = max(r0, r1) + 1.5
    B.cur = group
    for y in range(math.floor(min(a[1], b[1]) - R), math.ceil(max(a[1], b[1]) + R) + 1):
        for x in range(math.floor(min(a[0], b[0]) - R), math.ceil(max(a[0], b[0]) + R) + 1):
            t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L2, 0, 1)
            cx, cy = a[0] + dx * t, a[1] + dy * t; r = r0 + (r1 - r0) * t; ox, oy = x - cx, y - cy; d = math.hypot(ox, oy)
            if d > r: continue
            nx, ny = ox / (r + 0.5), oy / (r + 0.5); nz = math.sqrt(max(0, 1 - nx * nx - ny * ny))
            lam = (nx * LV[0] - ny * LV[1]) * (1 - flat) + nz * LV[2] + shade
            col = None
            if tex:
                s = (ox * -dy + oy * dx) / L / (r + 0.5)
                col = tex(t, s, lam)
                if isinstance(col, (int, float)): lam += col; col = None
            B.put(x, y, col or tone(T, lam), da + (db - da) * t + nz * r)


# ---------------------------------------------------------------- the finish: seams, lines between parts, clean-up, outline
N4 = ((1, 0), (-1, 0), (0, 1), (0, -1))


def plug(B, passes=3):
    """a pixel of a part behind showing through a one-pixel seam of a nearer part takes that part (else it would be a speck)"""
    for _ in range(passes):
        ch = []
        for y in range(1, B.h - 1):
            for x in range(1, B.w - 1):
                g = B.g[y][x]; z = B.z[y][x]
                nb = [(B.g[y + j][x + i], B.d[y + j][x + i], B.z[y + j][x + i]) for i, j in N4]
                for k, (h, c, zz) in enumerate(nb):
                    if h is None or c is None or h == g or (B.d[y][x] is not None and zz <= z): continue
                    opp = nb[k ^ 1][0]
                    if sum(1 for q in nb if q[0] == h) >= 3 or opp == h:
                        ch.append((x, y, h, c, zz)); break
        for x, y, h, c, zz in ch: B.d[y][x] = c; B.g[y][x] = h; B.z[y][x] = zz
        if not ch: break


def lines(B, eps=0.5, same=None):
    """ink on the pixel behind wherever a different part is nearer next to it (by more than eps); same(g) lets one part also
    draw lines inside itself where its depth jumps a lot (a bone lying across itself)"""
    ch = []
    for y in range(1, B.h - 1):
        for x in range(1, B.w - 1):
            g = B.g[y][x]
            if B.d[y][x] is None or g is None: continue
            z = B.z[y][x]
            for i, j in N4:
                h = B.g[y + j][x + i]
                if h is None or B.d[y + j][x + i] is None: continue
                if B.z[y + j][x + i] > z + eps and (h != g or (same and same(g) and B.z[y + j][x + i] > z + 2.5)):
                    ch.append((x, y)); break
    for x, y in ch: B.d[y][x] = INK


def clean(B, passes=2, keep=()):
    for _ in range(passes):
        ch = []
        for y in range(1, B.h - 1):
            for x in range(1, B.w - 1):
                c = B.d[y][x]
                if c is None or c == INK or c in keep: continue
                nb = [B.d[y][x - 1], B.d[y][x + 1], B.d[y - 1][x], B.d[y + 1][x]]
                if nb.count(c) >= 1: continue
                for d in nb:
                    if d is not None and d != INK and nb.count(d) >= 2: ch.append((x, y, d)); break
        for x, y, d in ch: B.d[y][x] = d


def outline(B, col=INK):
    add_ = []
    for y in range(B.h):
        for x in range(B.w):
            if B.d[y][x] is not None: continue
            for i, j in N4:
                X, Y = x + i, y + j
                if 0 <= X < B.w and 0 <= Y < B.h and B.d[Y][X] is not None and B.d[Y][X] != col:
                    add_.append((x, y)); break
    for x, y in add_: B.d[y][x] = col; B.z[y][x] = -1e8


def pinholes(B, most=2):
    from collections import deque
    seen = [[False] * B.w for _ in range(B.h)]
    for y0 in range(B.h):
        for x0 in range(B.w):
            if seen[y0][x0] or B.d[y0][x0] is not None: continue
            q = deque([(x0, y0)]); seen[y0][x0] = True; reg = []; edge = False
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for i, j in N4:
                    X, Y = x + i, y + j
                    if not (0 <= X < B.w and 0 <= Y < B.h): edge = True; continue
                    if not seen[Y][X] and B.d[Y][X] is None: seen[Y][X] = True; q.append((X, Y))
            if not edge and len(reg) <= most:
                for x, y in reg: B.d[y][x] = INK


def finish(B, eps=0.5, same=None, keep=()):
    plug(B); lines(B, eps, same); clean(B, keep=keep); outline(B); pinholes(B)


def shadow(w, h, ox, oy, rx, ry, cx=0.0, cy=0.0, a_in=100, a_out=60):
    """a soft contact shadow, two flat steps of alpha, like the knight's"""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load()
    for y in range(h):
        for x in range(w):
            d = ((x + 0.5 - ox - cx) / rx) ** 2 + ((y + 0.5 - oy - cy) / ry) ** 2
            if d <= 1: px[x, y] = (20, 18, 32, a_in if d < 0.55 else a_out)
    return im


def with_shadow(sprite, sh):
    out = sh.copy(); out.alpha_composite(sprite); return out


# ================================================================ the treasure chest
WOODC = q3(ramp(0x8a5530)); WOODIN = q3(ramp(0x46291a)); IRON = q3(ramp(0x575d70)); IRONL = ramp(0x9aa2b6)
GOLDC = q3(ramp(0xe2aa3a)); GEM = ramp(0xd8283c)
CW2, CD2, CHB, CT = 9.5, 6.0, 8.0, 1.0                # half width, half depth, height of the box, thickness of its boards
CR = CD2                                               # the lid: half a cylinder across the box, as deep as the box
BANDS = (4.4, -4.4)                                    # the two iron bands, wrapping box and lid


def lid_xf(p, alpha):
    """the lid turns on its hinge, along the back top edge of the box"""
    dy, dz = p[1] - CHB, p[2] + CD2
    ca, sa = math.cos(alpha), math.sin(alpha)
    return [p[0], CHB + dy * ca + dz * sa, -CD2 - dy * sa + dz * ca]


def iron(lam, edge=False):
    return tone(IRON, lam - (0.35 if edge else -0.05))


def rivet(lam): return IRONL[5] if lam > -0.2 else IRONL[4]


def box_face_col(face):
    """colours on the outside of the box, from a point in the box's own frame (x across, y up, z toward its front)"""
    def f(p, lam):
        x, y, z = p
        u = x if face in ('front', 'back') else z                       # across the face
        span = CW2 if face in ('front', 'back') else CD2
        if y > CHB - 1.15:                                              # the iron rim round the top
            return rivet(lam) if face == 'front' and abs(abs(u) - (span - 0.6)) < 0.5 and False else iron(lam, y < CHB - 0.85)
        if abs(u) > span - 1.25:                                        # the corner plates
            if abs(abs(u) - (span - 0.6)) < 0.5 and (abs(y - 1.4) < 0.5 or abs(y - (CHB - 2.4)) < 0.5): return rivet(lam)
            return iron(lam, abs(u) < span - 0.95)
        if face in ('front', 'back'):
            for b in BANDS:
                if abs(x - b) < 1.05:
                    if abs(x - b) < 0.5 and (abs(y - 1.5) < 0.5 or abs(y - 4.5) < 0.5): return rivet(lam)
                    return iron(lam, abs(x - b) > 0.6)
        if face == 'front' and abs(x) < 1.85 and CHB - 5.6 < y < CHB - 0.9:     # the lock plate and its keyhole
            if abs(x) < 0.5 and CHB - 3.6 < y < CHB - 2.6: return INK
            if abs(x) < 0.3 and CHB - 4.5 < y <= CHB - 3.6: return INK
            if abs(x) > 1.35 or y < CHB - 5.1: return tone(IRONL, lam - 0.3)
            return tone(IRONL, lam + 0.1)
        if face in ('left', 'right') and abs(z) < 2.1 and 3.4 < y < 6.0:          # a carrying handle on each end: a bar on two mounts
            if abs(z) < 1.5 and 4.6 < y < 5.5: return tone(IRONL, lam)
            if abs(z) >= 1.5 and 4.0 < y < 5.9: return iron(lam, True)
            if abs(z) < 1.4 and 3.6 < y <= 4.6: return tone(WOODC, lam - 0.75)
        if y < 0.95: return tone(WOODC, lam - 0.55)                     # the bottom board in shadow
        if abs(y - 4.0) < 0.42: return tone(WOODC, lam - 0.7)           # the seam between the planks
        return tone(WOODC, lam)
    return f


def lid_col(p, lam):
    """the lid's outside, from a point on the closed lid: x across, angle round the barrel"""
    x, y, z = p
    th = math.atan2(y - CHB, z)                                          # 0 at the front edge, pi/2 on top, pi at the hinge
    for b in BANDS:
        if abs(x - b) < 1.05:
            if abs(x - b) < 0.5 and any(abs(th - a) < 0.13 for a in (0.55, 1.57, 2.55)): return rivet(lam)
            return iron(lam, abs(x - b) > 0.6)
    if th < 0.2: return iron(lam, th < 0.1)                               # the iron lip along the front edge
    if any(abs(th - a) < 0.07 for a in (0.85, 1.6, 2.35)): return tone(WOODC, lam - 0.7)     # seams between the staves
    side = -0.12 if x > 4.0 else 0.0                                      # the far end a touch darker (lit from the left)
    if lam < 0.3: return tone(WOODC, lam)                                 # turned away from us (side views, back): plain shading
    return WOODC[3] if th < 0.55 else WOODC[4] if (th < 1.05 or th > 1.55) else (WOODC[5] if side == 0 else WOODC[4])


def lid_in(p, lam):
    """the inside of the lid: dark boards, the iron edging round its rim, and the seams"""
    x, y, z = p
    th = math.atan2(y - CHB, z)
    if abs(x) > CW2 - 0.9 or th < 0.16: return iron(lam - 0.2)
    if any(abs(th - a) < 0.07 for a in (0.85, 1.6, 2.35)): return tone(WOODIN, lam - 0.8)
    return tone(WOODIN, lam - 0.1 + (0.25 if th < 0.6 else 0))


def gold_height(x, z):
    a = 1 - (x / (CW2 - CT)) ** 2; b = 1 - (z / (CD2 - CT)) ** 2
    return CHB - 0.6 + 2.8 * max(0, a) ** 0.7 * max(0, b) ** 0.9


COINS = []
_r = random.Random(4)
for i in range(60):
    COINS.append((_r.uniform(-CW2 + 1.5, CW2 - 1.5), _r.uniform(-CD2 + 1.5, CD2 - 1.5)))


def gold_col(p, lam):
    x, y, z = p
    for cx, cz in COINS:
        d = math.hypot((x - cx) * 0.8, (z - cz) * 1.25)
        if d < 0.75: return GOLDC[5] if (x - cx) < -0.1 and lam > -0.2 else tone(GOLDC, lam + 0.45)
        if d < 1.0: return tone(GOLDC, lam - 0.55)
    return tone(GOLDC, lam)


def chest_frame(theta, alpha_deg, glint=0):
    cam = Cam(math.radians(theta)); al = math.radians(alpha_deg)
    B = ZB(48, 48, 24, 38)
    W2, D2, HB, T = CW2, CD2, CHB, CT
    # the box: outside faces
    faces = [
        ('front', [v(-W2, 0, D2), v(W2, 0, D2), v(W2, HB, D2), v(-W2, HB, D2)], v(0, 0, 1)),
        ('back', [v(W2, 0, -D2), v(-W2, 0, -D2), v(-W2, HB, -D2), v(W2, HB, -D2)], v(0, 0, -1)),
        ('left', [v(-W2, 0, -D2), v(-W2, 0, D2), v(-W2, HB, D2), v(-W2, HB, -D2)], v(-1, 0, 0)),
        ('right', [v(W2, 0, D2), v(W2, 0, -D2), v(W2, HB, -D2), v(W2, HB, D2)], v(1, 0, 0)),
    ]
    for name, pts, n in faces:
        zpoly(B, cam, pts, pts, n, box_face_col(name), 'box')
    # the inside, seen when the lid is up: the boards, the rim along their tops, and the gold heaped in it
    if alpha_deg > 1:
        iw, idp = W2 - T, D2 - T
        inner = [
            ([v(-iw, 1, -idp), v(iw, 1, -idp), v(iw, HB, -idp), v(-iw, HB, -idp)], v(0, 0, 1)),
            ([v(iw, 1, idp), v(-iw, 1, idp), v(-iw, HB, idp), v(iw, HB, idp)], v(0, 0, -1)),
            ([v(-iw, 1, idp), v(-iw, 1, -idp), v(-iw, HB, -idp), v(-iw, HB, idp)], v(1, 0, 0)),
            ([v(iw, 1, -idp), v(iw, 1, idp), v(iw, HB, idp), v(iw, HB, -idp)], v(-1, 0, 0)),
        ]
        for pts, n in inner:
            zpoly(B, cam, pts, pts, n, lambda p, lam: tone(WOODIN, lam - (0.6 if abs(p[1] - 4.0) < 0.45 else 0.15)), 'inside')
        rim = [([v(-W2, HB, D2), v(W2, HB, D2), v(W2, HB, idp), v(-W2, HB, idp)]),
               ([v(-W2, HB, -idp), v(W2, HB, -idp), v(W2, HB, -D2), v(-W2, HB, -D2)]),
               ([v(-W2, HB, idp), v(-iw, HB, idp), v(-iw, HB, -idp), v(-W2, HB, -idp)]),
               ([v(iw, HB, idp), v(W2, HB, idp), v(W2, HB, -idp), v(iw, HB, -idp)])]
        for pts in rim:
            zpoly(B, cam, pts, pts, v(0, 1, 0), lambda p, lam: iron(lam + 0.25), 'box')
        # the gold: a heap of coins, a little proud of the rim in the middle
        st = 0.5
        xs = [-iw + i * st for i in range(int(2 * iw / st) + 1)]
        zs = [-idp + i * st for i in range(int(2 * idp / st) + 1)]
        for i in range(len(xs) - 1):
            for k in range(len(zs) - 1):
                x0, x1, z0, z1 = xs[i], xs[i + 1], zs[k], zs[k + 1]
                q = [v(x0, gold_height(x0, z1), z1), v(x1, gold_height(x1, z1), z1), v(x1, gold_height(x1, z0), z0), v(x0, gold_height(x0, z0), z0)]
                n = nrm([-(gold_height(x1, (z0 + z1) / 2) - gold_height(x0, (z0 + z1) / 2)) / st, 1.0,
                         -(gold_height((x0 + x1) / 2, z1) - gold_height((x0 + x1) / 2, z0)) / st])
                zpoly(B, cam, q, q, n, gold_col, 'gold')
        # a gem on the heap
        gp = v(2.6, gold_height(2.6, 0.6) + 0.5, 0.6)
        zsphere(B, cam, gp, 1.25, GEM, 'gem', flat=0.1,
                tex=lambda s, n, lam: (GEM[5] if n[0] < -0.2 and n[1] > 0.2 else GEM[4] if lam > 0.35 else GEM[2] if lam > -0.1 else GEM[1]))
    # the lid: staves round half a barrel, with its two ends, turned on the hinge
    NF = 9
    for i in range(NF):
        a0, a1 = math.pi * i / NF, math.pi * (i + 1) / NF
        loc = [v(-W2, HB + CR * math.sin(a0), CR * math.cos(a0)), v(W2, HB + CR * math.sin(a0), CR * math.cos(a0)),
               v(W2, HB + CR * math.sin(a1), CR * math.cos(a1)), v(-W2, HB + CR * math.sin(a1), CR * math.cos(a1))]
        am = (a0 + a1) / 2
        n = sub(lid_xf(v(0, HB + math.sin(am), math.cos(am)), al), lid_xf(v(0, HB, 0), al))
        zpoly(B, cam, [lid_xf(q, al) for q in loc], loc, n, lid_col, 'lid', back=lid_in)
    for sx in (-1, 1):
        ring = [v(sx * W2, HB + CR * math.sin(math.pi * i / 12), CR * math.cos(math.pi * i / 12)) for i in range(13)]
        ctr = v(sx * W2, HB, 0)
        n = sub(lid_xf(v(sx, HB, 0), al), lid_xf(v(0, HB, 0), al))
        for i in range(12):                                             # the end board, as a fan from the hinge line
            loc = [ctr, ring[i], ring[i + 1]]
            zpoly(B, cam, [lid_xf(q, al) for q in loc], loc, n,
                  lambda p, lam: (WOODC[4] if p[1] - HB > CR - 1.0 and lam > 0.2 else tone(WOODC, lam - 0.3)), 'lid',
                  back=lambda p, lam: tone(WOODIN, lam - 0.2))
    for b in BANDS:                                                     # the hinge knuckles on the back, on the turning line
        zcap(B, cam, v(b - 1.3, HB, -D2 - 0.2), v(b + 1.3, HB, -D2 - 0.2), 0.75, 0.75, IRON, 'hinge', flat=0.3)
    # the hasp hanging from the lid's front edge over the lock
    hl = [v(-0.9, HB - 1.9, D2 + 0.12), v(0.9, HB - 1.9, D2 + 0.12), v(0.9, HB + 0.4, D2 + 0.12), v(-0.9, HB + 0.4, D2 + 0.12)]
    zpoly(B, cam, [lid_xf(q, al) for q in hl], hl, sub(lid_xf(v(0, HB, 1), al), lid_xf(v(0, HB, 0), al)),
          lambda p, lam: tone(IRONL, lam - 0.35) if (abs(p[0]) > 0.55 or p[1] < HB - 2.0) else tone(IRONL, lam + 0.15), 'lid',
          back=lambda p, lam: iron(lam))
    finish(B, eps=0.6)
    img = B.image()
    if alpha_deg > 1 and glint:                                         # the gem's glint: a little four-point star
        gx, gy = cam.p(v(2.6, gold_height(2.6, 0.6) + 0.5, 0.6))
        gx, gy = round(gx) - 1 + B.ox, round(gy) - 1 + B.oy
        px = img.load(); W = (255, 250, 220, 255); Y = (255, 214, 120, 255)
        pts = {1: [(0, 0, W)], 2: [(0, 0, W), (1, 0, Y), (-1, 0, Y), (0, 1, Y), (0, -1, Y)],
               3: [(0, 0, W), (1, 0, W), (-1, 0, W), (0, 1, W), (0, -1, W), (2, 0, Y), (-2, 0, Y), (0, 2, Y), (0, -2, Y)]}[glint]
        for i, j, c in pts:
            if 0 <= gx + i < img.width and 0 <= gy + j < img.height: px[gx + i, gy + j] = c
    # the shadow, under the box's footprint as this facing shows it
    corners = [cam.p(v(sx * W2, 0, sz * D2)) for sx in (-1, 1) for sz in (-1, 1)]
    xs_, ys_ = [c[0] for c in corners], [c[1] for c in corners]
    sh = shadow(48, 48, 24, 38, (max(xs_) - min(xs_)) / 2 + 2.5, (max(ys_) - min(ys_)) / 2 + 2.0, (max(xs_) + min(xs_)) / 2, (max(ys_) + min(ys_)) / 2 + 0.5)
    return with_shadow(img, sh)


CHEST_FACINGS = {'S': 0, 'E': 90, 'N': 180, 'W': -90}
CHEST_FRAMES = [('closed', 0, 0)] + [('opening', a, 0) for a in (10, 28, 52, 78, 100, 110)] + [('open', 104, g) for g in (0, 1, 3, 1)]
CHEST_MS = [400] + [70, 60, 55, 55, 60, 80] + [700, 80, 130, 80]


# ================================================================ the torch: a standing torch and a wall sconce, with a living flame
IRN = q3(ramp(0x5b6176)); PLATE = q3(ramp(0x6a7086)); FIRELIT = q3(ramp(0xa0603a)); POLE = q3(ramp(0x6a4128)); TAR = q3(ramp(0x3b2b24)); CLOTH = q3(ramp(0xa08458))
F_EDGE, F_RED, F_ORA, F_YEL, F_CORE = (122, 24, 18), (206, 58, 26), (242, 132, 36), (255, 206, 72), (255, 246, 200)
TORCH_N = 8                                                       # frames in the flame's loop


def flame(t, scale=1.0, seed=0):
    """the flame for frame t of the loop, as {(dx, dy): colour} around its base (dy up is negative). Three tongues rise and fall on
    sines whose periods divide the loop, a scrap of flame breaks off the top and rises, embers drift up: all of it loops exactly."""
    ph = 2 * math.pi * t / TORCH_N; s_ = scale
    tongues = [(0.0, 3.3, 12.5 + 2.2 * math.sin(ph) + 1.0 * math.sin(2 * ph + 1.0), 1.1, 0.0),
               (-1.9, 2.1, 7.5 + 2.0 * math.sin(ph + 2.1), 1.3, 1.7),
               (1.9, 2.1, 8.0 + 2.0 * math.sin(ph + 4.0), 1.3, 3.4)]
    out = {}
    heat = {}
    for ox, w, h, A, phi in tongues:
        w, h = w * s_, h * s_
        for dy in range(0, int(h) + 2):
            f = dy / h
            if f > 1: continue
            hw = w * (1 - f) ** 0.85 * min(1.0, 0.6 + 1.6 * f)
            cx = ox * s_ + A * math.sin(ph + f * 2.6 + phi) * f ** 1.2
            for dx in range(int(cx - hw - 1), int(cx + hw + 2)):
                d = abs(dx - cx)
                if d <= hw:
                    hv = (1 - d / (hw + 0.6)) * (1 - f) ** 0.55
                    k = (dx, -dy)
                    heat[k] = max(heat.get(k, 0), hv)
    for k, hv in heat.items():
        out[k] = F_CORE if hv > 0.62 else F_YEL if hv > 0.42 else F_ORA if hv > 0.2 else F_RED
    for o in (0.0, 0.5):                                                 # scraps of flame breaking off the top and rising
        p = (t / TORCH_N + o) % 1.0
        if 0.08 < p < 0.8:
            cy = -(12.5 * s_ + 1 + p * 7 * s_); cx = 1.2 * math.sin(2 * math.pi * (p + o)) * s_
            r = 1.5 * (1 - p) * s_
            for dy in range(int(cy - r - 1), int(cy + r + 2)):
                for dx in range(int(cx - r - 1), int(cx + r + 2)):
                    if abs(dx - cx) + abs(dy - cy) * 0.8 <= r: out[(dx, dy)] = F_ORA if p < 0.35 else F_RED
    edge = {}
    for (x, y), c in out.items():                                        # a dark red rim on the flame, not ink: fire has no line
        for i, j in N4:
            if (x + i, y + j) not in out: edge[(x + i, y + j)] = F_EDGE
    for k, c in edge.items():
        if k[1] <= 1: out.setdefault(k, c)
    embers = {}
    rnd = random.Random(7 + seed)
    for i in range(5):                                                   # embers drifting up, cooling as they go
        o = i / 5 + rnd.uniform(0, 0.1); xo = rnd.uniform(-2.5, 2.5)
        p = (t / TORCH_N + o) % 1.0
        if p > 0.9: continue
        y = -(9 + p * 17) * s_; x = xo + 1.6 * math.sin(2 * math.pi * (p * 2 + o))
        embers[(round(x), round(y))] = F_YEL if p < 0.35 else F_ORA if p < 0.65 else F_RED
    return out, embers


def paint_flame(img, fx, fy, t, scale=1.0, seed=0):
    px = img.load(); fl, em = flame(t, scale, seed)
    for (dx, dy), c in list(em.items()) + list(fl.items()):
        x, y = fx + dx, fy + dy
        if 0 <= x < img.width and 0 <= y < img.height: px[x, y] = c + (255,)


def glow(t, w, h, cx, cy, R=19.0):
    """the light the flame throws, in flat steps of alpha (a pixel-art glow), breathing with the flame"""
    ph = 2 * math.pi * t / TORCH_N; R = R * (1 + 0.05 * math.sin(ph) + 0.03 * math.sin(2 * ph + 1.0))
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load()
    for y in range(h):
        for x in range(w):
            d = math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.15) / R
            a = 78 if d < 0.3 else 52 if d < 0.55 else 30 if d < 0.8 else 13 if d < 1.0 else 0
            if a: px[x, y] = (255, 168, 72, a)
    return im


def cone(B, cam, base, h, r0, r1, T, group, seg=16, rows=3, tex=None, tilt=None):
    """a cup or collar: a lathe of flat quads from radius r0 at its base to r1 at height h, open at the top.
    tilt (radians about x) leans it toward us. tex(frac up, angle, lam) may give a colour."""
    def at(y, r, a):
        q = v(r * math.cos(a), y, r * math.sin(a))
        if tilt:
            c, s_ = math.cos(tilt), math.sin(tilt); q = v(q[0], q[1] * c - q[2] * s_, q[1] * s_ + q[2] * c)
        return add(base, q)
    for i in range(rows):
        y0, y1 = h * i / rows, h * (i + 1) / rows
        ra, rb = r0 + (r1 - r0) * i / rows, r0 + (r1 - r0) * (i + 1) / rows
        for k in range(seg):
            a0, a1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
            q = [at(y0, ra, a0), at(y0, ra, a1), at(y1, rb, a1), at(y1, rb, a0)]
            am = (a0 + a1) / 2
            n = sub(at(0, 1, am), at(0, 0, am)); n = add(n, scl(sub(at(1, 0, 0), at(0, 0, 0)), -(r1 - r0) / h))
            fr = (i + 0.5) / rows
            zpoly(B, cam, q, q, n, (lambda fr_, am_: lambda p, lam: (tex(fr_, am_, lam) if tex else None) or tone(T, lam))(fr, am), group,
                  back=lambda p, lam: tone(T, lam - 0.6))


def torch_stand():
    """the standing torch, without its flame: an iron tripod gripping a wooden pole with iron collars, the top of the pole
    wound in tarred cloth, an iron cup on top full of burning tar. Returns the image and where the flame sits."""
    cam = Cam(0); B = ZB(32, 64, 16, 60)
    HC = 25.0                                                            # the cup's base
    for i, a in enumerate((90, 210, 330)):                               # the tripod
        r = math.radians(a); foot = v(4.6 * math.cos(r), 0.4, 4.6 * math.sin(r) * 0.9)
        zcap(B, cam, v(0.9 * math.cos(r), 6.5, 0.9 * math.sin(r)), foot, 0.75, 0.6, IRN, 'leg%d' % i, flat=0.3)
        zsphere(B, cam, foot, 1.0, IRN, 'leg%d' % i, ry=0.7, flat=0.3)
    zcap(B, cam, v(0, 1.5, 0), v(0, HC + 0.5, 0), 1.3, 1.2, POLE, 'pole', flat=0.35,
         tex=lambda t, s, lam: (-0.7 if abs((t * 24) % 5 - 2.5) < 0.35 and s > 0.1 else 0))           # grain
    def wrap(t, s, lam):                                                 # tarred cloth wound up the top of the pole
        k = (t * 3.2 - s * 0.55) % 1.0
        return tone(CLOTH, lam) if k < 0.42 else tone(TAR, lam + 0.15)
    zcap(B, cam, v(0, HC - 7.5, 0), v(0, HC - 0.2, 0), 1.55, 1.55, TAR, 'wrap', flat=0.3, tex=wrap)
    for y in (6.2, HC - 8.2):                                            # iron collars on the pole
        zcap(B, cam, v(0, y - 0.5, 0), v(0, y + 0.5, 0), 1.75, 1.75, IRN, 'collar', flat=0.3)
    # the cup: flaring iron, its upper rim lit by the fire
    cone(B, cam, v(0, HC, 0), 4.2, 1.7, 3.4, IRN, 'cup', rows=4,
         tex=lambda fr, am, lam: tone(FIRELIT, lam + 0.35) if fr > 0.7 and lam > -0.1 else None)
    rim = [v(3.45 * math.cos(2 * math.pi * k / 18), HC + 4.2, 3.45 * math.sin(2 * math.pi * k / 18)) for k in range(19)]
    for k in range(18):
        zcap(B, cam, rim[k], rim[k + 1], 0.5, 0.5, FIRELIT, 'cup', flat=0.2)
    # the burning tar heaped in the cup: glowing where it faces up
    zsphere(B, cam, v(0, HC + 3.9, 0), 3.0, TAR, 'tar', ry=1.2, flat=0.2,
            tex=lambda p, n, lam: F_YEL if n[1] > 0.75 else F_ORA if n[1] > 0.45 else F_RED if n[1] > 0.2 else None)
    finish(B, eps=0.45)
    img = B.image()
    sh = shadow(32, 64, 16, 60, 6.5, 2.4, 0, 0.6)
    fx, fy = cam.p(v(0, HC + 4.6, 0))
    return with_shadow(img, sh), (round(fx) + 16, round(fy) + 60)


def torch_sconce(theta=0):
    """a torch in an iron sconce on a wall: a riveted plate with a pointed top, an arm, a cup holding the torch, which leans
    out from the wall. The wall is the plane z = 0 and the sconce faces +z (toward us, hanging on a north wall)."""
    cam = Cam(math.radians(theta)); B = ZB(32, 56, 16, 38)
    pl = [v(-4.6, -6.5, 0.0), v(4.6, -6.5, 0.0), v(4.6, 5.0, 0.0), v(0.0, 9.0, 0.0), v(-4.6, 5.0, 0.0)]
    def plate(p, lam):
        x, y, z = p
        if any(abs(x - rx) < 0.55 and abs(y - ry) < 0.55 for rx, ry in ((-3.4, 4.2), (3.4, 4.2), (-3.4, -5.4), (3.4, -5.4), (0, 7.2))):
            return IRONL[5] if lam > 0 else IRONL[4]
        edge = abs(x) > 3.9 or y < -5.8 or y > 5.0 + 0.87 * (4.6 - abs(x)) - 0.9
        if abs(x) < 0.5 and -1.0 < y < 5.5: return tone(PLATE, lam - 0.45)                         # a ridge down the middle
        return tone(PLATE, lam - (0.45 if edge else -0.05))
    for i in range(1, 4):                                                # the plate as a fan (it has five corners)
        tri = [pl[0], pl[i], pl[i + 1]]
        zpoly(B, cam, tri, tri, v(0, 0, 1), plate, 'plate', back=plate)
    for sx in (-1, 1):                                                   # two arms out to the cup
        zcap(B, cam, v(sx * 2.4, -3.0, 0.3), v(sx * 1.2, -3.6, 3.6), 0.6, 0.55, IRN, 'arm', flat=0.3)
    tilt = math.radians(16)
    cb = v(0, -4.6, 3.9)
    cone(B, cam, cb, 2.6, 1.2, 2.0, IRN, 'cup', seg=12, rows=2, tilt=tilt,
         tex=lambda fr, am, lam: tone(FIRELIT, lam + 0.3) if fr > 0.6 and lam > 0 else None)
    up = v(0, math.cos(tilt), math.sin(tilt))
    base = add(cb, scl(up, -4.5)); hd0 = add(cb, scl(up, 1.6)); top = add(cb, scl(up, 7.0))
    zcap(B, cam, base, hd0, 0.95, 1.05, POLE, 'torch', flat=0.35)
    def wrap(t, s, lam):
        k = (t * 2.6 - s * 0.55) % 1.0
        return tone(CLOTH, lam) if k < 0.42 else tone(TAR, lam + 0.15)
    zcap(B, cam, hd0, top, 1.35, 1.75, TAR, 'head', flat=0.3, tex=wrap)
    zsphere(B, cam, top, 1.75, TAR, 'head', ry=0.9, flat=0.2, tex=lambda p, n, lam: F_YEL if n[1] > 0.7 else F_ORA if n[1] > 0.4 else F_RED if n[1] > 0.15 else None)
    finish(B, eps=0.45)
    img = B.image()
    fx, fy = cam.p(add(top, v(0, 0.6, 0)))
    return img, (round(fx) + 16, round(fy) + 38)

# ================================================================ bones piles
BONE = q3(ramp(0xd6caa6)); BONEO = q3(ramp(0xb3a27e)); SOCK = (38, 24, 22); BLOOD = ramp(0x5a1a18)


def rot_tex(seed, base=0.0):
    """age on a bone: a few darker patches and the odd fleck of dried blood"""
    rnd = random.Random(seed); spots = [(rnd.random(), rnd.uniform(-1, 1), rnd.uniform(0.06, 0.13)) for _ in range(3)]
    def f(t, s, lam):
        for st, ss, r in spots:
            if abs(t - st) < r and abs(s - ss) < 0.5: return base - 0.45
        return base
    return f


def long_bone(B, cam, a, b, r, T, g, knob=1.25, ends=('twin', 'twin'), seed=0):
    """a long bone: a shaft with knobbed ends (a ball, or twin knuckles across it)"""
    d = nrm(sub(b, a)); side = nrm([-d[2], 0, d[0]]) if abs(d[1]) < 0.9 else [1, 0, 0]
    zcap(B, cam, a, b, r, r * 0.9, T, g, flat=0.35, tex=rot_tex(seed))
    for p, kind in ((a, ends[0]), (b, ends[1])):
        if kind == 'ball':
            zsphere(B, cam, p, r * knob, T, g, flat=0.3)
        else:
            for sx in (-1, 1):
                zsphere(B, cam, add(p, scl(side, sx * r * 0.95)), r * knob * 0.85, T, g, flat=0.3)


# skulls are too small for balls to make a face: each facing is a little pixel mask, shaded from the upper left and set into the
# 3D pile at its depth. #: bone  S: socket  N: nose hole  T: tooth  G: gap between teeth  J: jaw
SKULLS = {
    'front': ["..#####..",
              ".#######.",
              "#########",
              "#SS###SS#",
              "#SS#N#SS#",
              ".###N###.",
              "..TGTGT..",
              "..JJJJJ.."],
    'three': ["...######..",
              "..########.",
              ".##########",
              "#S##SS#####",
              "#S##SS#####",
              "..#N######.",
              ".TGTG####..",
              "..JJJJ##..."],
    'side':  ["....#####..",
              "..########.",
              ".##########",
              "##SS#######",
              "#SS########",
              "N#########.",
              "TGT#####...",
              ".JJJJ#....."],
    'top':   ["..#####..",
              ".#######.",
              "#########",
              "#########",
              ".#S###S#.",
              "..#####..."],
}


def skull(B, cam, c, face, g, T=BONE, jaw=True, tilt=0.0):
    """a skull at c, looking along the angle face (0: toward us). Picks the mask for how it is turned to the camera,
    mirrors it to face left or right, and shades it from the upper left whichever way it faces."""
    rel = math.degrees(face) % 360
    if rel > 180: rel -= 360
    a = abs(rel)
    key = 'front' if a < 25 else 'three' if a < 65 else 'side' if a < 120 else 'top'
    rows = SKULLS[key]
    if rel > 0 and key in ('three', 'side'): rows = [r[::-1] for r in rows]              # looking to the right
    if not jaw: rows = [r.replace('J', '.') for r in rows]
    hgt, wid = len(rows), max(len(r) for r in rows)
    cx, cy = cam.p(c); dc = cam.dep(c)
    x0, y0 = round(cx - wid / 2), round(cy - hgt / 2)
    B.cur = g
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch == '.': continue
            u, w_ = (i + 0.5) / wid - 0.5, (j + 0.5) / hgt - 0.5
            lam = 0.75 - 1.1 * u - 1.0 * w_ - 0.9 * max(0, u * u + w_ * w_ - 0.12)
            col = {'S': SOCK, 'N': SOCK, 'G': SOCK, 'T': T[5] if lam > 0.3 else T[4]}.get(ch)
            if ch == 'J': lam -= 0.35
            if col is None: col = tone(T, lam)
            B.put(x0 + i, y0 + j, col, dc + 1.5 * (1 - 2 * (u * u + w_ * w_)))


def ribcage(B, cam, o, along, g, n=5, R=3.4, T=BONE):
    """a rib cage lying on its back: the spine along the ground, ribs arching up over it on both sides"""
    d = nrm(along); side = nrm([-d[2], 0, d[0]])
    for i in range(2 * n + 1):                                            # the spine: a row of vertebrae
        zsphere(B, cam, add(o, scl(d, i * 1.15)), 0.95, T, g, flat=0.3)
    for i in range(n):
        base = add(o, scl(d, 1.15 + i * 2.3)); rr = R * (0.75 + 0.35 * math.sin(math.pi * (i + 0.5) / n))
        for sx in (-1, 1):
            pts = []
            for k in range(8):
                a = math.radians(-10 + 120 * k / 7)
                pts.append(add(add(base, scl(side, sx * rr * math.cos(a) * 0.95)), v(0, rr * math.sin(a) * 0.85, 0)))
            for k in range(7):
                zcap(B, cam, pts[k], pts[k + 1], 0.75, 0.65, T, g + 'r%d%d' % (i, sx), flat=0.3)


def jaw_bone(B, cam, c, face, g, T=BONE):
    """a lower jaw lying loose: a U of bone opening away from its chin"""
    f = nrm([math.sin(face), 0, math.cos(face)]); side = [f[2], 0, -f[0]]
    pts = [add(c, add(scl(f, 1.6 * math.cos(a) - 0.6), scl(side, 2.3 * math.sin(a)))) for a in [math.radians(x) for x in range(-100, 101, 25)]]
    for k in range(len(pts) - 1):
        zcap(B, cam, pts[k], pts[k + 1], 0.7, 0.7, T, g, flat=0.3)


def small_bone(B, cam, a, b, g, T=BONE):
    zcap(B, cam, a, b, 0.55, 0.5, T, g, flat=0.3)
    zsphere(B, cam, a, 0.8, T, g, flat=0.3); zsphere(B, cam, b, 0.75, T, g, flat=0.3)


def stain(w, h, ox, oy, rx, ry, seed):
    """dried blood soaked into the ground under the pile, in two dark flat tones and ragged at the edge"""
    rnd = random.Random(seed); blobs = [(rnd.uniform(-rx * 0.6, rx * 0.6), rnd.uniform(-ry * 0.5, ry * 0.5), rnd.uniform(0.35, 0.7)) for _ in range(6)]
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load()
    for y in range(h):
        for x in range(w):
            X, Y = x + 0.5 - ox, y + 0.5 - oy
            f = max(1 - ((X - bx) / (rx * s_)) ** 2 - ((Y - by) / (ry * s_)) ** 2 for bx, by, s_ in blobs)
            f += 0.18 * math.sin(X * 1.7 + seed) * math.sin(Y * 2.3 - seed)
            if f > 0.0: px[x, y] = (BLOOD[2] if f > 0.4 else BLOOD[3]) + (150,)
    return im


def bones_pile(size):
    if size == 'small':
        w, h, ox, oy = 40, 28, 20, 19
        cam = Cam(0); B = ZB(w, h, ox, oy)
        long_bone(B, cam, v(-8.5, 1.0, -2.6), v(7.0, 1.0, 2.8), 1.0, BONEO, 'f1', seed=1)            # two femurs crossed
        long_bone(B, cam, v(-6.5, 1.5, 3.2), v(8.5, 1.5, -2.8), 1.0, BONE, 'f2', seed=2)
        skull(B, cam, v(0.2, 5.0, 1.2), math.radians(-8), 's1')
        small_bone(B, cam, v(9.4, 0.6, 3.6), v(12.6, 0.6, 2.2), 'b1')
        small_bone(B, cam, v(-12.6, 0.6, 2.4), v(-10.0, 0.6, 4.6), 'b2', BONEO)
        finish(B, eps=0.45)
        st = stain(w, h, ox, oy, 11.5, 4.4, 3); sh = shadow(w, h, ox, oy, 13.0, 4.4, 0, 0.5, 70, 40)
    else:
        w, h, ox, oy = 64, 40, 32, 29
        cam = Cam(0); B = ZB(w, h, ox, oy)
        ribcage(B, cam, v(-24.0, 1.0, -1.5), v(1, 0, 0.12), 'rc', n=3, R=4.2, T=BONEO)            # off to the left
        long_bone(B, cam, v(-9.5, 1.2, -3.2), v(7.5, 1.2, 3.4), 1.0, BONE, 'f1', seed=4)            # two femurs crossed
        long_bone(B, cam, v(-7.5, 1.7, 3.8), v(9.5, 1.7, -3.6), 1.0, BONEO, 'f2', seed=5)
        long_bone(B, cam, v(9.5, 1.0, -7.0), v(19.0, 1.0, -4.2), 0.8, BONEO, 'h1', seed=7)          # an arm bone behind
        skull(B, cam, v(0.0, 5.4, 1.4), math.radians(-8), 's1')                                    # on top of the cross
        skull(B, cam, v(15.5, 3.4, 1.8), math.radians(55), 's2', T=BONEO, jaw=False)                 # to the right, turned right
        jaw_bone(B, cam, v(-11.5, 0.7, 7.5), math.radians(-30), 'jw', BONEO)
        for i, (a_, b_) in enumerate([((17.0, 0.6, 8.0), (20.6, 0.6, 6.6)), ((-19.5, 0.6, 6.4), (-16.5, 0.6, 8.2)),
                                      ((4.6, 0.6, 9.4), (8.2, 0.6, 10.0)), ((22.5, 0.6, -2.0), (24.0, 0.6, 0.8))]):
            small_bone(B, cam, v(*a_), v(*b_), 'b%d' % i, BONE if i % 2 else BONEO)
        for i, p in enumerate([(-2.6, 0.8, 9.6), (12.0, 0.8, 9.0), (-15.2, 0.8, -4.0)]):              # loose vertebrae
            zsphere(B, cam, v(*p), 1.0, BONEO, 'vt%d' % i, flat=0.3)
        finish(B, eps=0.45)
        st = stain(w, h, ox, oy, 17.0, 5.6, 8); sh = shadow(w, h, ox, oy, 24.0, 6.6, -2, 0.5, 70, 40)
    out = st; out.alpha_composite(sh); out.alpha_composite(B.image())
    return out, (ox, oy)


def sheet(frames, fw, fh, rows=1):
    cols = len(frames) // rows
    im = Image.new('RGBA', (fw * cols, fh * rows), (0, 0, 0, 0))
    for i, f in enumerate(frames): im.paste(f, ((i % cols) * fw, (i // cols) * fh))
    return im


def torch_frames():
    body, (fx, fy) = torch_stand()
    frames, glows = [], []
    for t in range(TORCH_N):
        f = body.copy(); paint_flame(f, fx, fy, t); frames.append(f)
        glows.append(glow(t, 64, 64, 32, 32, R=21.0))
    return frames, glows, (fx, fy - 4)


def sconce_frames(theta):
    body, (fx, fy) = torch_sconce(theta)
    frames, glows = [], []
    for t in range(TORCH_N):
        f = body.copy(); paint_flame(f, fx, fy, t, 0.8, 1); frames.append(f)
        glows.append(glow(t, 64, 64, 32, 32, R=17.0))
    return frames, glows, (fx, fy - 3)


STONE = q3(ramp(0x6f6c7c))


def wall(w, h):
    """a strip of stone wall for the preview: coursed blocks, lit along their top edges, ink in the joints"""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load(); rnd = random.Random(2)
    bh = 6
    shade = {}
    for y in range(h):
        row = y // bh; off = 0 if row % 2 else 5
        for x in range(w):
            bx = (x + off) // 10
            k = (row, bx)
            if k not in shade: shade[k] = rnd.choice((-0.15, 0.0, 0.0, 0.12))
            yy, xx = y % bh, (x + off) % 10
            if yy == bh - 1 or xx == 9: c = INK
            elif yy == 0: c = STONE[4]
            elif xx == 0: c = STONE[3]
            elif yy == bh - 2 or xx == 8: c = STONE[1]
            else: c = tone(STONE, 0.3 + shade[k])
            px[x, y] = c + (255,)
    for x in range(w): px[x, h - 1] = INK + (255,)
    return im


def preview():
    Z = 3
    gw, gh = 210, 130
    base = K.ground(gw, gh, 9)
    wl = wall(gw, 30); base.alpha_composite(wl, (0, 0))
    for x in range(gw):                                                   # the wall's shadow on the ground
        for y in range(30, 33):
            c = base.getpixel((x, y)); base.putpixel((x, y), tuple(int(v_ * 0.72) for v_ in c[:3]) + (255,))
    torch_f, torch_g, tg = torch_frames()
    sc_f, sc_g, sg = sconce_frames(0)
    chest_by = {}
    for i, (n, a, g) in enumerate(CHEST_FRAMES): chest_by[i] = chest_frame(0, a, g)
    chest_e = chest_frame(90, 0, 0)
    small, (sox, soy) = bones_pile('small'); large, (lox, loy) = bones_pile('large')
    seq = [0] * 6 + list(range(1, 7)) + [7, 8, 9, 10] * 3
    frames = []
    for i, ci in enumerate(seq):
        t = i % TORCH_N
        g = base.copy()
        def put(im, x, y): g.alpha_composite(im, (x, y))
        for (x, y) in ((58, 20), (152, 20)):                               # the sconces on the wall, their glow first
            put(sc_g[t], x - 16 + sg[0] - 32, y - 38 + sg[1] - 32)
        for (x, y) in ((28, 92), (186, 104)):
            put(torch_g[t], x - 16 + tg[0] - 32, y - 60 + tg[1] - 32)
        for (x, y) in ((58, 20), (152, 20)): put(sc_f[t], x - 16, y - 38)
        put(large, 62 - lox, 112 - loy); put(small, 160 - sox, 122 - soy)
        put(chest_e, 176 - 24, 64 - 38)
        put(torch_f[t], 28 - 16, 92 - 60)
        put(chest_by[ci], 134 - 24, 92 - 38)
        put(torch_f[(t + 3) % TORCH_N], 186 - 16, 104 - 60)
        big = g.resize((gw * Z, gh * Z), Image.NEAREST)
        kn = K.compose(K.paint(0, (i // 3) % 4, 'idle'), Z)
        kx, ky = 100, 96
        sh = K.shadow_img().resize((K.W * Z, K.H * Z), Image.NEAREST)
        big.alpha_composite(sh, ((kx - K.FX) * Z, (ky - K.FY) * Z)); big.alpha_composite(kn, ((kx - K.FX) * Z, (ky - K.FY) * Z))
        frames.append(big)
    frames[18].save(os.path.join(OUT, 'preview_props.png'))
    pal = [f.convert('P', palette=Image.ADAPTIVE, colors=128) for f in frames]
    pal[0].save(os.path.join(OUT, 'preview_props.gif'), save_all=True, append_images=pal[1:], duration=[90] * len(frames), loop=0, disposal=2)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    meta = {'note': 'All sprites are native 1x pixel art. "anchor" is the pixel that sits on the ground point (for the sconce: '
                    'the point where it is fixed to the wall). Contact shadows are baked in, half transparent.'}
    # the chest: four facings, closed, opening, open with a glinting gem
    rows = []
    for fac, th in CHEST_FACINGS.items():
        rows += [chest_frame(th, a, g) for _, a, g in CHEST_FRAMES]
    sheet(rows, 48, 48, rows=4).save(os.path.join(OUT, 'chest.png'))
    meta['chest'] = {'image': 'chest.png', 'frame': {'w': 48, 'h': 48}, 'anchor': {'x': 24, 'y': 38}, 'rows': list(CHEST_FACINGS),
                     'columns': [n + ('' if n == 'closed' else ' %d' % (i if n == 'opening' else i - 6)) for i, (n, a, g) in enumerate(CHEST_FRAMES)],
                     'animations': {'closed': {'from': 0, 'frames': 1},
                                    'opening': {'from': 1, 'frames': 6, 'ms': CHEST_MS[1:7], 'note': 'the lid swings past and settles'},
                                    'open': {'from': 7, 'frames': 4, 'ms': CHEST_MS[7:], 'loop': True, 'note': 'the gem glints'}},
                     'facings': 'S: lock toward the camera; E/W: seen from its end; N: hinges toward the camera'}
    # the standing torch
    fr, gl, gpos = torch_frames()
    sheet(fr, 32, 64).save(os.path.join(OUT, 'torch_stand.png'))
    sheet(gl, 64, 64).save(os.path.join(OUT, 'torch_stand_glow.png'))
    meta['torch_stand'] = {'image': 'torch_stand.png', 'frame': {'w': 32, 'h': 64}, 'anchor': {'x': 16, 'y': 60}, 'frames': TORCH_N, 'ms': 90, 'loop': True,
                           'glow': {'image': 'torch_stand_glow.png', 'frame': {'w': 64, 'h': 64},
                                    'offset_from_anchor': {'x': gpos[0] - 16 - 32, 'y': gpos[1] - 60 - 32},
                                    'note': 'draw it over the ground under the torch, or additively over everything; same frame as the flame'}}
    # the wall sconce, on a north wall (S) and on side walls (E, W)
    sfr, sgl, gofs = [], [], {}
    for fac, th in (('S', 0), ('E', 90), ('W', -90)):
        f_, g_, gp = sconce_frames(th); sfr += f_; sgl += g_
        gofs[fac] = {'x': gp[0] - 16 - 32, 'y': gp[1] - 38 - 32}
    sheet(sfr, 32, 56, rows=3).save(os.path.join(OUT, 'torch_sconce.png'))
    sheet(sgl, 64, 64, rows=3).save(os.path.join(OUT, 'torch_sconce_glow.png'))
    meta['torch_sconce'] = {'image': 'torch_sconce.png', 'frame': {'w': 32, 'h': 56}, 'anchor': {'x': 16, 'y': 38}, 'rows': ['S', 'E', 'W'],
                            'frames': TORCH_N, 'ms': 90, 'loop': True,
                            'note': 'S hangs on a north wall facing the camera; E and W hang on walls seen from the side',
                            'glow': {'image': 'torch_sconce_glow.png', 'frame': {'w': 64, 'h': 64},
                                     'offset_from_anchor': gofs}}
    # bones
    for size in ('small', 'large'):
        im, (ox, oy) = bones_pile(size)
        im.save(os.path.join(OUT, 'bones_%s.png' % size))
        meta['bones_%s' % size] = {'image': 'bones_%s.png' % size, 'frame': {'w': im.width, 'h': im.height}, 'anchor': {'x': ox, 'y': oy}}
    json.dump(meta, open(os.path.join(OUT, 'props.json'), 'w'), indent=1)
    preview()
    print('written:', ', '.join(sorted(os.listdir(OUT))))
