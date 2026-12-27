"""The demonic monolith: black sludge wrapped round a thick stone pole, one giant eye, tentacles that come out of it.

Run:  python3 make_monolith.py        (needs make_knight.py beside it: the same painter)

The pole is a cracked black stone cylinder with a broken top, seen from above as the rest of the game is. Glossy black sludge with an
oily sheen spirals round it, creeps downward, hangs in drips and pools at its foot. In the middle the sludge parts round one giant eye:
veined, a red iris, a slit pupil; it looks about, blinks, and widens when it strikes. The tentacles are simulated: each is a chain of
points with gravity, damping, fixed segment lengths and bending stiffness (Verlet), driven by a muscle force that steers its tip; they
burst out of the sludge, writhe, lash at whatever stands before it, and draw back in.

One surface, one outline (as make_boss.py): every pixel remembers its depth and the part that painted it. The body (pole, sludge, eye)
is painted back to front; the tentacles are depth-tested against it, so each one grows out of a swelling of sludge round its root and
melts into the body there with no line. Where a tentacle passes in front of the body or of another tentacle with a real depth gap, the
pixel behind takes the darker tone of the tentacle in front (never black); only the outer silhouette gets the near-black outline.

Frames 128 x 128, the base on row 120. Sequences: idle (16 frames), attack (32 frames), 15 frames a second.
make_monolith_boss.py builds the bigger boss variant on the same code (Geo scales the build).
"""
import math, os, random, time
from collections import deque
from PIL import Image

for _try in range(30):                     # make_knight.py may be half-saved by someone editing it: wait a moment and try again
    try:
        from make_knight import ramp, tone, cap, blob, fillpoly, clamp, HL, INK, q3
        break
    except Exception:
        if _try == 29: raise
        time.sleep(2)

HERE = os.path.dirname(os.path.abspath(__file__))

STONE = q3(ramp(0x44425a)); SHEEN = [(110, 74, 150), (64, 150, 160), (176, 140, 210)]
# the sludge: three flat tones and a highlight. Its shadow is kept clearly above the outline's ink, so a tentacle's shaded side never
# reads as a black line drawn round it
SLUDGE = [(29, 21, 40), (29, 21, 40), (42, 31, 57), (42, 31, 57), (60, 45, 80), (80, 60, 104)]
SCLERA = q3(ramp(0xe2d8a4)); IRIS = q3(ramp(0xd8361f)); VEIN = (150, 28, 40); FLESH = q3(ramp(0x7a2840)); ROOT = q3(ramp(0x302538))
BODY, EYE, DROP = ('body',), ('eye',), ('drop',)                 # the parts of the body, flying drops; a tentacle's segments are ('t', k, i)


class Geo:
    """the build: frame and buffer sizes, and how thick (R), tall (T) and wide-eyed (E) the monolith is. The boss scales these."""
    def __init__(self, W=128, H=128, FX=64, FY=120, R=1.0, T=1.0, E=1.0):
        self.W, self.H, self.FX, self.FY, self.R, self.T, self.E = W, H, FX, FY, R, T, E
        self.OX, self.OY = FX + 36, FY + 30                       # the scratch buffer is bigger than the frame (tentacles reach out)
        self.BW, self.BH = W + 72, H + 52
        self.POLE_H = 86.0 * T
        self.EYE_H = 50.0 * T
        self.spin = 1.0                                           # how far the coils turn with 'flow' (0: only their swellings creep)
        self.vein_p = 7                                           # frames between pulses running out along the veins
        self.ooze_w = (0.4, 0.5)                                  # how fast the ooze under the crown stretches (radians a frame)
        self.eye_z = 1000.0                                       # the eye's depth: in front of everything (nothing passes over it)

    def pole_r(self, h):
        u = h / self.T
        return self.R * (8.2 + 0.7 * math.sin(u * 0.31) + 0.5 * math.sin(u * 0.83 + 1.0)) - (0.8 * self.R if h > self.POLE_H - 6 * self.T else 0)

    def pole_top(self, phi):
        return self.POLE_H - self.T * (2.5 + 2.5 * (0.5 + 0.5 * math.sin(phi * 3 + 0.7)) + 2.0 * (h32(int((phi + 4) * 4)) > 0.7))


W = H = 128                                                       # the small monolith's frame (make_scene.py reads these)
FX, FY = 64, 120
GEO = Geo(W, H, FX, FY)
BW, BH, OX, OY = GEO.BW, GEO.BH, GEO.OX, GEO.OY


class Buf:
    """the scratch buffer: per pixel the colour, its depth toward the viewer, the part that painted it, and that part's darker tone
    (what the pixel behind it takes where the part passes in front of something)"""
    def __init__(self, g):
        self.g = g; self.BW, self.BH, self.OX, self.OY = g.BW, g.BH, g.OX, g.OY
        self.d = [[None] * g.BW for _ in range(g.BH)]
        self.z = [[-1e9] * g.BW for _ in range(g.BH)]
        self.p = [[None] * g.BW for _ in range(g.BH)]
        self.ln = [[None] * g.BW for _ in range(g.BH)]
        self.cur, self.zc, self.line = BODY, 0.0, SLUDGE[0]

    def set(self, x, y, c, z=None):
        """paint (back to front: always over what is there)"""
        x, y = int(round(x)) + self.OX, int(round(y)) + self.OY
        if 0 <= x < self.BW and 0 <= y < self.BH:
            self.d[y][x] = c; self.z[y][x] = self.zc if z is None else z; self.p[y][x] = self.cur; self.ln[y][x] = self.line

    def zset(self, x, y, c, z):
        """paint only where nothing nearer the viewer is already"""
        x, y = int(round(x)) + self.OX, int(round(y)) + self.OY
        if 0 <= x < self.BW and 0 <= y < self.BH and z >= self.z[y][x]:
            self.d[y][x] = c; self.z[y][x] = z; self.p[y][x] = self.cur; self.ln[y][x] = self.line

    def get(self, x, y):
        x, y = int(round(x)) + self.OX, int(round(y)) + self.OY
        return self.d[y][x] if 0 <= x < self.BW and 0 <= y < self.BH else None

    def darken(self, x, y):
        pass                                                     # no ink lines between parts: tone does that (sepline)


def h32(n):
    n = (n ^ 61) ^ (n >> 16); n = (n + (n << 3)) & 0xffffffff; n ^= n >> 4; n = (n * 0x27d4eb2d) & 0xffffffff; n ^= n >> 15
    return n / 4294967296.0


P = lambda q: (q[0], -q[1] + 0.5 * q[2])          # oblique: x right, y up, z toward us (depth halved)
DEPTH = lambda q: q[2] + 0.05 * q[1]


# ---------------------------------------------------------------- depth-tested shapes (the tentacles)
def zcap(B, a, b, r0, r1, T, flat=0.3, tex=None, shade=0.0):
    """a tapered capsule between two 3D points, shaded round as make_knight's cap, each pixel depth-tested: its depth is the axis'
    depth there plus the bulge toward the viewer"""
    (x0, y0), (x1, y1) = P(a), P(b); za, zb = DEPTH(a), DEPTH(b)
    dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy or 1e-6; L = math.sqrt(L2); R = max(r0, r1) + 1.5
    for y in range(math.floor(min(y0, y1) - R), math.ceil(max(y0, y1) + R) + 1):
        for x in range(math.floor(min(x0, x1) - R), math.ceil(max(x0, x1) + R) + 1):
            t = clamp(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1)
            cx, cy = x0 + dx * t, y0 + dy * t; r = r0 + (r1 - r0) * t; ox, oy = x - cx, y - cy; d = math.sqrt(ox * ox + oy * oy)
            if d > r: continue
            nx, ny = ox / (r + 0.5), oy / (r + 0.5); nz = math.sqrt(max(0, 1 - nx * nx - ny * ny))
            z = za + (zb - za) * t + nz * r
            lam = (nx * HL['x'] + ny * HL['y']) * (1 - flat) + nz * HL['z'] + shade; c = None
            if tex:
                s = (ox * -dy + oy * dx) / L / (r + 0.5); q = tex(t, s, x, y)
                if isinstance(q, tuple): c = q
                elif q: lam += q * 0.34
            B.zset(x, y, c or tone(T, lam), z)


def zblob(B, c3, rx, ry, T, flat=0.3, tex=None, shade=0.0, zk=1.0):
    """an ellipse shaded as a ball, depth-tested (its centre at the 3D point c3)"""
    cx, cy = P(c3); zc = DEPTH(c3); R = max(rx, ry) + 1.5
    for y in range(math.floor(cy - R), math.ceil(cy + R) + 1):
        for x in range(math.floor(cx - R), math.ceil(cx + R) + 1):
            u, v = (x - cx) / (rx + 0.3), (y - cy) / (ry + 0.3); d = u * u + v * v
            if d > 1: continue
            nz = math.sqrt(max(0, 1 - d)); lam = (u * HL['x'] + v * HL['y']) * (1 - flat) + nz * HL['z'] + shade; c = None
            if tex:
                q = tex(u, v, x, y)
                if isinstance(q, tuple): c = q
                elif q: lam += q * 0.34
            B.zset(x, y, c or tone(T, lam), zc + nz * max(rx, ry) * zk)


# ---------------------------------------------------------------- the finishing passes: one surface, one outline
def joined(p, q):
    """parts that grow from one another never get a line between them: the body and its eye, the body and a tentacle's first
    segments (it grows out of the sludge there), and a tentacle's segments near one another (a loop of it over itself still gets one)"""
    if p == DROP or q == DROP: return False
    bp, bq = p[0] != 't', q[0] != 't'
    if bp and bq: return True
    if bp != bq:
        t = q if bp else p
        return t[2] == 'root' or (isinstance(t[2], int) and t[2] <= 2)
    if p[1] != q[1]: return False
    a, b = p[2], q[2]
    if not isinstance(a, int) or not isinstance(b, int): return True     # a head and its own cable
    return abs(a - b) <= 3


def seplines(B, gap=2.5):
    """where one part passes in front of another with a real depth gap, the pixel behind takes the darker tone of the part in front:
    the parts are told apart by tone, never by a black line"""
    ch = []
    for y in range(1, B.BH - 1):
        for x in range(1, B.BW - 1):
            p = B.p[y][x]
            if p is None: continue
            for X, Y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                q = B.p[Y][X]
                if q is None or q == p or B.z[Y][X] - B.z[y][x] <= gap or joined(p, q): continue
                ch.append((x, y, B.ln[Y][X], q, B.z[Y][X] - 0.01)); break
    for x, y, c, q, z in ch:
        B.d[y][x] = c; B.p[y][x] = q; B.z[y][x] = z


def lum(c): return c[0] * 3 + c[1] * 4 + c[2]


def closegaps(B, slit=2, hole=12):
    """a crack of ground one or two pixels wide between two parts would turn into a black line once outlined: it closes in the
    darker of the colours either side (a crease). Small pockets of ground shut inside the figure fill with the darkest colour round them."""
    ch = []
    for horiz in (True, False):
        n1, n2 = (B.BH, B.BW) if horiz else (B.BW, B.BH)
        for i in range(n1):
            get = (lambda j: B.d[i][j]) if horiz else (lambda j: B.d[j][i])
            j = 0
            while j < n2:
                if get(j) is not None: j += 1; continue
                j0 = j
                while j < n2 and get(j) is None: j += 1
                if 0 < j0 and j < n2 and j - j0 <= slit:
                    a, b = get(j0 - 1), get(j)
                    pa = B.p[i][j0 - 1] if horiz else B.p[j0 - 1][i]; pb = B.p[i][j] if horiz else B.p[j][i]
                    if pa == DROP or pb == DROP: continue                                        # flying drops keep their gaps
                    c, pp = (a, pa) if lum(a) <= lum(b) else (b, pb)
                    for jj in range(j0, j): ch.append((i, jj, c, pp) if horiz else (jj, i, c, pp))
    for y, x, c, pp in ch:
        if B.d[y][x] is None: B.d[y][x] = c; B.p[y][x] = pp
    seen = [[False] * B.BW for _ in range(B.BH)]
    for y0 in range(B.BH):
        for x0 in range(B.BW):
            if seen[y0][x0] or B.d[y0][x0] is not None: continue
            q = deque([(x0, y0)]); seen[y0][x0] = True; reg = []; edge = False; rim = []
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if not (0 <= X < B.BW and 0 <= Y < B.BH): edge = True; continue
                    if B.d[Y][X] is not None: rim.append((B.d[Y][X], B.p[Y][X])); continue
                    if not seen[Y][X]: seen[Y][X] = True; q.append((X, Y))
            if not edge and len(reg) <= hole and all(r[1] != DROP for r in rim):
                c, pp = min(rim, key=lambda r: lum(r[0]))
                for x, y in reg: B.d[y][x] = c; B.p[y][x] = pp


def clean(B, passes=2, keep=(EYE, DROP)):
    """a lone pixel none of whose four neighbours shares its colour, where two or more of them agree, takes theirs (the eye and its
    veins are drawn pixel by pixel and are left alone); a one-pixel spur sticking out of the silhouette goes"""
    for _ in range(passes):
        ch = []
        for y in range(1, B.BH - 1):
            for x in range(1, B.BW - 1):
                c = B.d[y][x]
                if c is None or B.p[y][x] in keep: continue
                nb = [B.d[y][x - 1], B.d[y][x + 1], B.d[y - 1][x], B.d[y + 1][x]]
                nf = sum(1 for d in nb if d is not None)
                if nf <= 1: ch.append((x, y, None)); continue
                if c in nb: continue
                for d in nb:
                    if d is not None and nb.count(d) >= 2: ch.append((x, y, d)); break
        for x, y, d in ch:
            B.d[y][x] = d
            if d is None: B.p[y][x] = None
        if not ch: break


def outline(B):
    """one pixel of near-black ink round the whole silhouette, nowhere else"""
    add = []
    for y in range(1, B.BH - 1):
        for x in range(1, B.BW - 1):
            if B.d[y][x] is not None: continue
            for X, Y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                c = B.d[Y][X]
                if c is not None and c != INK:
                    add.append((x, y)); break
    for x, y in add: B.d[y][x] = INK


def pinholes(B, most=6):
    """a speck of ground shut inside the outline (a crack three pixels wide, its sides outlined) is a crevice, not a gap: ink it in"""
    seen = [[False] * B.BW for _ in range(B.BH)]
    for y0 in range(B.BH):
        for x0 in range(B.BW):
            if seen[y0][x0] or B.d[y0][x0] is not None: continue
            q = deque([(x0, y0)]); seen[y0][x0] = True; reg = []; edge = False
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if not (0 <= X < B.BW and 0 <= Y < B.BH): edge = True; continue
                    if not seen[Y][X] and B.d[Y][X] is None: seen[Y][X] = True; q.append((X, Y))
            if not edge and len(reg) <= most:
                for x, y in reg: B.d[y][x] = INK


def inner_ink(B):
    """ink with figure all round it (a pocket of ground too big to close, outlined on every side) is not outline: it takes the darkest
    colour beside it, a deep crevice rather than a black line"""
    for _ in range(4):
        ch = []
        for y in range(1, B.BH - 1):
            for x in range(1, B.BW - 1):
                if B.d[y][x] != INK: continue
                nb = [B.d[y + dy][x + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy]
                if any(c is None for c in nb): continue
                cs = [c for c in nb if c != INK]
                if cs: ch.append((x, y, min(cs, key=lum)))
        for x, y, c in ch: B.d[y][x] = c
        if not ch: break


def finish(B, keep=(EYE, DROP)):
    """tone lines where parts overlap, cracks and pockets closed, strays cleaned (which can open a pocket: close again), one outline"""
    seplines(B); closegaps(B); clean(B, keep=keep); closegaps(B); outline(B); pinholes(B); inner_ink(B)


def frame_image(B):
    g = B.g
    im = Image.new('RGBA', (g.W, g.H), (0, 0, 0, 0)); px = im.load()
    for y in range(g.H):
        for x in range(g.W):
            X, Y = x - g.FX + g.OX, y - g.FY + g.OY
            if 0 <= X < g.BW and 0 <= Y < g.BH:
                c = B.d[Y][X]
                if c is not None: px[x, y] = c + (255,)
    return im


# ---------------------------------------------------------------- the body
def draw_pole(B, g):
    """a cracked stone cylinder with a broken top, its crown seen from above; each pixel knows its depth"""
    R, Tt = g.R, g.T
    B.line = STONE[0]
    for y in range(int(-g.POLE_H - 8 * Tt), 6):
        for x in range(-int(14 * R), int(14 * R) + 1):
            hit = False; h = 0.0; phi = 0.0
            for _ in range(3):
                r = g.pole_r(clamp(h, 0, g.POLE_H))
                if abs(x) > r: break
                phi = math.asin(x / r); h = -y + 0.5 * r * math.cos(phi); hit = True
            if hit and 0 <= h <= g.pole_top(phi) and abs(x) <= g.pole_r(h):
                lam = -0.45 * math.sin(phi) + 0.5 * math.cos(phi) + 0.05
                n = h32(int(phi * 9 * R) * 131 + int(h * 0.7))
                if n > 0.86: lam -= 0.7                                                  # cracks running down it
                elif n > 0.8: lam += 0.25
                if int(h / Tt) % 13 == 0 and h32(int(phi * 5 * R) + int(h)) > 0.5: lam -= 0.5      # bedding lines in the stone
                B.set(x, y, tone(STONE, lam), g.pole_r(h) * math.cos(phi) + 0.05 * h)
            else:
                ht = g.pole_top(0)
                ex, ey = x / (g.pole_r(ht) + 0.2), (y + ht) / (0.5 * g.pole_r(ht) + 0.2)
                if ex * ex + ey * ey <= 1:                                                 # the broken crown, from above
                    n = h32(x * 7 + y * 13)
                    B.set(x, y, STONE[4] if n > 0.75 else STONE[3] if ex < 0 else STONE[2], 2 * (y + ht) + 0.05 * ht)


def coil_pts(g, flow, k0, turns=1.9, h0=4.0, h1=80.0, fat=1.0):
    """the sludge spiralling round the pole: points (3D) and thickness, swelling and thinning as it creeps"""
    out = []
    N = int(160 * max(g.T, g.R))
    for i in range(N):
        t = i / (N - 1)
        h = (h0 + (h1 - h0) * t) * g.T
        phi = 2 * math.pi * turns * t + k0 + flow * g.spin
        r = g.pole_r(h) + 1.4 * g.R
        th = g.R * fat * (2.6 + 2.2 * (0.5 + 0.5 * math.sin(t * 17 + k0 * 3 + flow * 3)) + 1.0 * math.sin(t * 5 + k0))
        out.append(((r * math.sin(phi), h, r * math.cos(phi)), th, phi))
    return out


def sludge_color(lam, x, y, frame):
    c = tone(SLUDGE, lam)
    if lam > 0.55:                                                                        # an oily sheen where the light catches: purple, now and then teal
        n = h32((x + y * 3 + frame // 3) // 3 * 977)
        return SHEEN[1] if n > 0.9 else SHEEN[0] if n > 0.45 else SLUDGE[5]
    return c


def draw_eye(B, g, look, open_, dil, frame):
    """the eye grows out of the pole: a swollen fleshy socket with lumps where it bulges out of the sludge, veins running from it
    across the sludge and the stone, thick wet lids, and the eyeball itself rounded like a ball, its iris and slit pupil following 'look'"""
    E = g.E
    B.cur = EYE; B.line = FLESH[0]; B.zc = g.pole_r(g.EYE_H) + 2 * g.R                     # the veins lie on the body's surface
    cx, cy = 0.0, -g.EYE_H + 0.5 * (g.pole_r(g.EYE_H) + 3 * g.R)
    ew, eh = 13.5 * E, 8.6 * E
    rnd = random.Random(11)
    # veins: a few, of different lengths, starting under the flesh and wandering out over the sludge and the stone, branching
    for k, (ang, ln) in enumerate(((-2.5, 16), (-1.7, 11), (-0.75, 19), (0.25, 9), (1.05, 14), (2.0, 18), (2.9, 8))):
        ln = int(ln * E)
        x, y = cx + math.cos(ang) * (ew * 0.8), cy + math.sin(ang) * (eh * 0.8)
        dx, dy = math.cos(ang), math.sin(ang) * 0.7
        for i in range(ln):
            dx += rnd.uniform(-0.5, 0.5) + 0.25 * math.sin(i * 0.7 / E + k); dy += rnd.uniform(-0.4, 0.4); l = math.hypot(dx, dy) or 1; dx, dy = dx / l, dy / l
            x += dx; y += dy
            thick = i < ln * 0.45
            B.set(x, y, (186, 44, 58) if (i + frame) % g.vein_p == 0 and thick else VEIN if i < ln * 0.7 else (92, 20, 34))
            if thick: B.set(x - dy * 0.9, y + dx * 0.9, (104, 20, 36))
            if thick and E > 1.3 and i < ln * 0.25: B.set(x + dy * 0.9, y - dx * 0.9, VEIN)
            if i == ln // 2 and k % 2 == 0:
                bx, by, bdx, bdy = x, y, dx - dy * 0.9, dy + dx * 0.9
                for j in range(ln // 3):
                    l = math.hypot(bdx, bdy) or 1; bx += bdx / l; by += bdy / l; bdx += rnd.uniform(-0.4, 0.4); B.set(bx, by, (92, 20, 34))
    # the socket: swollen flesh in lumps, wet on the upper left. Nothing passes over the small monolith's eye: its tentacles go behind
    B.zc = g.eye_z
    lumps = [(0, 0, ew + 4.4 * E, eh + 4.0 * E)] + [(math.cos(a_) * (ew + 2.2 * E), math.sin(a_) * (eh + 1.8 * E), rnd.uniform(2.6, 4.0) * E, rnd.uniform(2.2, 3.4) * E)
                                                  for a_ in [k / 9 * 2 * math.pi + 0.3 for k in range(9)]]
    for (ox_, oy_, rx, ry) in lumps:
        blob(B, cx + ox_, cy + oy_, rx, ry, FLESH, flat=0.3, tex=lambda u, v, x, y: (FLESH[5] if u < -0.5 and v < -0.45 else FLESH[4] if u < -0.3 and v < -0.3 else 0))
    B.cur = BODY; B.line = SLUDGE[0]
    for (ox_, oy_, rx, ry) in lumps[1:]:                                                      # sludge clinging over the flesh at the edges
        if rnd.random() < 0.5:
            blob(B, cx + ox_ * 1.25, cy + oy_ * 1.25, rx * 0.8, ry * 0.7, SLUDGE, tex=lambda u, v, x, y: sludge_color(0.75, x, y, frame) if u < -0.3 and v < -0.3 else 0)
    B.cur = EYE; B.line = FLESH[0]
    lid = max(1, int(round(E)))                                                             # the lids' thickness, in pixels
    if open_ < 0.08 and E > 1.3:                                                            # shut (the big eye): two swollen lids over the
        for y in range(int(cy - eh - 2), int(cy + eh + 3)):                                  # ball, meeting in a wet seam
            for x in range(int(cx - ew - 1), int(cx + ew + 2)):
                u = (x - cx) / ew
                if abs(u) > 1: continue
                lim = eh * (1 - u * u) ** 0.75; v = y - cy
                if not (-lim - 1 <= v <= lim * 0.92 + 1): continue
                seam = 0.5 * (1 - u * u) * 1.5 * E
                if abs(v - seam) < 0.6 * E: c = FLESH[0]
                elif v < seam:
                    k = (v + lim) / max(1.0, lim + seam)
                    c = FLESH[5] if (k < 0.3 and u < -0.1 and u > -0.75) else FLESH[4] if k < 0.55 and u < 0.35 else FLESH[3] if k < 0.85 else FLESH[2]
                else:
                    c = FLESH[3] if u < -0.2 and v < seam + 2.5 * E else FLESH[2]
                B.set(x, y, c)
        return
    if open_ < 0.08:
        for x in range(int(cx - ew), int(cx + ew) + 1):                                      # shut: the lids meet in a wet seam
            yy = cy + 0.5 * (1 - ((x - cx) / ew) ** 2) * 1.5 * E
            for k in range(lid): B.set(x, yy + k, FLESH[0])
            for k in range(lid): B.set(x, yy - 1 - k, FLESH[4])
        return
    ix, iy = cx + clamp(look[0], -1, 1) * 6.0 * E, cy + clamp(look[1], -1, 1) * 2.8 * E
    rI = 5.6 * E
    for y in range(int(cy - eh - 1), int(cy + eh + 2)):
        for x in range(int(cx - ew - 1), int(cx + ew + 2)):
            u = (x - cx) / ew
            if abs(u) > 1: continue
            lim = eh * open_ * (1 - u * u) ** 0.75
            v = y - cy
            if not (-lim <= v <= lim * 0.92): continue
            # the eyeball is round: lit toward the upper left, falling into shadow under the lids and toward the rim
            bx, by = (x - cx) / (ew * 0.95), (y - cy) / (eh * 1.25)
            ball = 0.85 - 0.75 * (bx * bx + by * by) - 0.35 * bx - 0.3 * by
            dI = math.hypot(x - ix, (y - iy) * 1.08)
            if dI <= rI:
                pw = (0.7 + dil * 1.4) * E
                if abs(x - ix) <= pw and abs(y - iy) <= rI * 0.95 * (1 - ((x - ix) / (pw + 1.2 * E)) ** 2) ** 0.5:
                    c = (12, 6, 10)
                elif dI > rI - 1.0 * E: c = IRIS[1]
                else: c = tone(IRIS, 0.15 + ball * 0.45 - 0.45 * ((dI / rI) ** 2) + (0.2 if (x + y) % 3 == 0 and E < 1.3 else 0))
                if (x - ix) < -1.2 * E and (y - iy) < -1.2 * E and (x - ix) > -3.4 * E and (y - iy) > -3.0 * E: c = (255, 250, 236)
            else:
                edge = abs(v) / max(0.5, lim)
                c = tone(SCLERA, ball - edge * 0.55)
                for (a0, a1, ph) in ((-0.95, -0.45, 0.4), (0.55, 0.95, 1.7), (-0.85, -0.6, 2.9), (0.7, 0.9, 4.0)):   # a few thin veins in the white
                    if a0 <= u <= a1 and abs(v - lim * 0.8 * math.sin(u * 7 + ph)) < 0.5 and edge > 0.25: c = VEIN
            B.set(x, y, c)
    for x in range(int(cx - ew), int(cx + ew) + 1):                                           # thick wet lids, the upper one catching the light
        u = (x - cx) / ew; lim = eh * open_ * (1 - u * u) ** 0.75
        for k in range(lid):
            B.set(x, cy - lim - 1 - k, FLESH[0]); B.set(x, cy - lim - 1 - lid - k, FLESH[4] if u < 0.1 else FLESH[2]); B.set(x, cy - lim - 1 - 2 * lid - k, FLESH[3])
            B.set(x, cy + lim * 0.92 + 1 + k, FLESH[1]); B.set(x, cy + lim * 0.92 + 1 + lid + k, FLESH[3] if u < -0.2 else FLESH[2])


def draw_body(B, g, frame, flow, look, open_, dil, drips):
    """the pool, the roots, the coils, the pole, the ooze and drips and the eye, painted back to front, each with its depth"""
    R, Tt = g.R, g.T
    parts = []
    def pool():
        B.line = SLUDGE[0]
        for y in range(-int(9 * R), int(9 * R)):
            for x in range(-int(26 * R), int(26 * R) + 1):
                e = (x / ((22 + 3 * math.sin(math.atan2(y, x) * 5 + 1)) * R)) ** 2 + (y / (7.5 * R)) ** 2
                if e <= 1:
                    lam = 0.1 - e * 0.4 + (0.6 if y < -2 * R and x < -4 * R and e > 0.3 else 0)
                    B.set(x, y, sludge_color(lam, x, y, frame), 2 * y)
    parts.append((-100, pool))
    rnd = random.Random(5)
    for k in range(8):
        ang = k / 8 * 2 * math.pi + rnd.uniform(-0.25, 0.25)
        ln = rnd.uniform(16, 30) * R; r0 = g.pole_r(3) - 0.5
        pts = [(r0 * math.sin(ang), 5.5 * Tt, r0 * math.cos(ang))]
        a_ = ang; x, z = pts[0][0], pts[0][2]
        for i in range(1, 9):
            a_ += rnd.uniform(-0.35, 0.35); st = ln / 8
            x += math.sin(a_) * st; z += math.cos(a_) * st
            y = (max(0.0, 5.5 - i * 1.6) + (0.6 if i % 3 == 1 else 0)) * Tt
            pts.append((x, y, z))
        br = None
        if rnd.random() < 0.7:                                                              # a branch off it
            j = rnd.randrange(3, 6); a2 = a_ + rnd.choice((-1, 1)) * rnd.uniform(0.6, 1.0)
            bx, bz = pts[j][0], pts[j][2]; br = [pts[j]]
            for i in range(4):
                bx += math.sin(a2) * 2.4 * R; bz += math.cos(a2) * 2.4 * R; a2 += rnd.uniform(-0.3, 0.3); br.append((bx, 0.2, bz))
        def rootdraw(pts=pts, br=br, k=k):
            B.line = ROOT[0]
            n = len(pts)
            for i in range(n - 1):
                A, Bq = P(pts[i]), P(pts[i + 1]); B.zc = DEPTH(pts[i]) + 2 * R
                ra = (3.2 * (1 - i / (n - 1)) + 0.5) * R; rb = (3.2 * (1 - (i + 1) / (n - 1)) + 0.5) * R
                cap(B, A[0], A[1], ra, Bq[0], Bq[1], rb, ROOT, flat=0.4, tex=lambda t, s_, x, y: (sludge_color(0.75, x, y, frame) if s_ < -0.5 else (-1 if (x * 3 + y) % 7 == 0 else 0)))
            if br:
                for i in range(len(br) - 1):
                    A, Bq = P(br[i]), P(br[i + 1]); B.zc = DEPTH(br[i]) + R
                    cap(B, A[0], A[1], (1.4 - i * 0.25) * R, Bq[0], Bq[1], (1.1 - i * 0.25) * R, ROOT, flat=0.4)
        mid = pts[3]
        parts.append(((-60 if mid[2] < 0 else 3), rootdraw))
    def coil_draw(front):
        B.line = SLUDGE[0]
        for seq in (coil_pts(g, flow, 0.0), coil_pts(g, flow, math.pi * 0.9, turns=1.4, h0=20, h1=74, fat=0.8)[int(10 * max(Tt, R)):int(150 * max(Tt, R))]):
            for i in range(len(seq) - 1):
                (a, ta, pa), (b, tb, pb) = seq[i], seq[i + 1]
                if (math.cos(pa) >= -0.05) != front: continue
                A, Bp = P(a), P(b); B.zc = DEPTH(a) + ta * 0.8
                cap(B, A[0], A[1], ta, Bp[0], Bp[1], tb, SLUDGE, tex=lambda t, s, x, y: sludge_color(0.75, x, y, frame) if s < -0.5 else 0)
    parts.append((-50, lambda: coil_draw(False)))
    parts.append((0, lambda: draw_pole(B, g)))
    parts.append((5, lambda: coil_draw(True)))
    def ooze():
        B.line = SLUDGE[0]
        top = g.pole_top(0)
        c = P((0, top + 1.0 * Tt, 0)); B.zc = 2 * R
        blob(B, c[0], c[1], g.pole_r(top) + 2.4 * R, 4.2 * R, SLUDGE, tex=lambda u, v, x, y: sludge_color(0.75, x, y, frame) if v < -0.4 and u < 0.3 else 0)
        rnd = random.Random(3)
        for i in range(9):                                                                   # globs clinging to the stone
            h = (10 + rnd.random() * 66) * Tt; phi = (rnd.random() - 0.5) * 2.4
            r = g.pole_r(h) + 1.0 * R; q = P((r * math.sin(phi), h, r * math.cos(phi))); B.zc = r * math.cos(phi) + 2 * R
            rr = (2.0 + rnd.random() * 2.4) * R
            blob(B, q[0], q[1], rr, rr * 0.9, SLUDGE, tex=lambda u, v, x, y: sludge_color(0.75, x, y, frame) if u < -0.25 and v < -0.25 else 0)
        for (phi, h0, ln) in ((-0.5, top, 16 + 3 * math.sin(frame * g.ooze_w[0])), (0.55, top - 2 * Tt, 11 + 2 * math.sin(frame * g.ooze_w[1] + 1)), (-0.15, 34 * Tt, 14)):
            ln *= Tt
            r = g.pole_r(h0) + 1.6 * R; B.zc = r * math.cos(phi) + 2 * R
            a = P((r * math.sin(phi), h0, r * math.cos(phi))); b = P((r * math.sin(phi), h0 - ln, r * math.cos(phi)))
            cap(B, a[0], a[1], 1.8 * R, b[0], b[1], 1.1 * R, SLUDGE, tex=lambda t, s_, x, y: sludge_color(0.75, x, y, frame) if s_ < -0.4 else 0)
            blob(B, b[0], b[1] + 0.8 * R, 1.6 * R, 1.9 * R, SLUDGE)
    parts.append((5.5, ooze))
    def drip_draw():
        B.line = SLUDGE[0]
        for (h, phi, ln, bead) in drips:
            r = g.pole_r(h) + 2.0 * R
            a = (r * math.sin(phi), h, r * math.cos(phi)); b = (a[0], h - ln, a[2])
            A, Bp = P(a), P(b); B.zc = DEPTH(a) + 1.5 * R
            cap(B, A[0], A[1], 1.1 * R, Bp[0], Bp[1], 0.6 * R, SLUDGE)
            blob(B, Bp[0], Bp[1] + 0.6 * R, 1.3 * R, 1.5 * R, SLUDGE, tex=lambda u, v, x, y: SHEEN[2] if u < -0.2 and v < -0.2 else 0)
            if bead is not None:
                c = P((a[0], bead, a[2])); blob(B, c[0], c[1], 1.1 * R, 1.3 * R, SLUDGE)
    parts.append((6, drip_draw))
    parts.append((1000, lambda: draw_eye(B, g, look, open_, dil, frame)))
    parts.sort(key=lambda p: p[0])
    for _, f in parts:
        B.cur = BODY; f()
    B.cur = BODY; B.line = SLUDGE[0]


# ---------------------------------------------------------------- the tentacles
class Tentacle:
    """a chain of points (Verlet): gravity, damping, fixed segment lengths, bending stiffness; a muscle force steers the tip"""
    def __init__(self, h, phi, n=20, seed=0, g=GEO, stiff=0.07, wave=1.0):
        r = g.pole_r(h) + 1.5 * g.R
        self.h, self.phi = h, phi
        self.root = [r * math.sin(phi), h, r * math.cos(phi)]
        self.dir = [math.sin(phi), 0.35, math.cos(phi)]; l = math.sqrt(sum(c * c for c in self.dir)); self.dir = [c / l for c in self.dir]
        self.n = n; self.seg = 0.0; self.seed = seed; self.stiff = stiff; self.wave = wave
        self.p = [list(self.root) for _ in range(n)]; self.q = [list(self.root) for _ in range(n)]
        self.target = None

    def step(self, dt, t):
        g = -90.0; damp = 0.95
        for i in range(1, self.n):
            p, q = self.p[i], self.q[i]
            vx, vy, vz = (p[0] - q[0]) * damp, (p[1] - q[1]) * damp, (p[2] - q[2]) * damp
            self.q[i] = list(p)
            w = i / (self.n - 1)
            fx = fy = fz = 0.0
            if self.target:                                                                  # the muscle: the tip is pulled toward its target
                tx, ty, tz, k = self.target
                fx += (tx - p[0]) * k * w * w; fy += (ty - p[1]) * k * w * w; fz += (tz - p[2]) * k * w * w
            wv = math.sin(t * 7.0 - i * 0.55 + self.seed) * 170 * (0.3 + w) * self.wave          # a wave travelling out along it: it writhes and curls
            fx += wv * self.dir[2]; fz += -wv * self.dir[0]; fy += math.cos(t * 5.1 - i * 0.45 + self.seed) * 110 * (0.3 + w) * self.wave
            self.p[i] = [p[0] + vx + fx * dt * dt, p[1] + vy + (g * (0.4 + 0.6 * w) + fy) * dt * dt, p[2] + vz + fz * dt * dt]
        for _ in range(10):
            self.p[0] = list(self.root)
            if self.seg > 0:
                self.p[1] = [self.root[k] + self.dir[k] * self.seg for k in range(3)]          # it leaves the sludge pointing outward
            for i in range(1, self.n):
                a, b = self.p[i - 1], self.p[i]
                d = [b[k] - a[k] for k in range(3)]; L = math.sqrt(sum(c * c for c in d)) or 1e-6
                corr = (L - self.seg) / L
                if i == 1: self.p[i] = [b[k] - d[k] * corr for k in range(3)]
                else:
                    self.p[i - 1] = [a[k] + d[k] * corr * 0.5 for k in range(3)]; self.p[i] = [b[k] - d[k] * corr * 0.5 for k in range(3)]
            for i in range(2, self.n):                                                       # bending stiffness: straighten toward the line of the last two
                a, b, c = self.p[i - 2], self.p[i - 1], self.p[i]
                want = [2 * b[k] - a[k] for k in range(3)]; s = self.stiff * (1 - i / self.n * 0.7)
                self.p[i] = [c[k] + (want[k] - c[k]) * s for k in range(3)]


def draw_collar(B, g, T, k, size, frame):
    """the swelling of sludge a tentacle bursts out of: part of the body, round the root, so the tentacle melts into it"""
    B.cur = BODY; B.line = SLUDGE[0]
    rr = size * g.R
    zblob(B, T.root, rr, rr * 0.86, SLUDGE, flat=0.35, tex=lambda u, v, x, y: sludge_color(0.75, x, y, frame) if u < -0.3 and v < -0.35 else 0)


def draw_tentacle(B, g, T, k, frame):
    """a round tentacle of sludge, thickest where it leaves the body (a flare into the collar), tapering to a point"""
    if T.seg < 0.15: return
    pts = T.p; n = T.n
    grow = min(1.0, T.seg / 3.2)
    draw_collar(B, g, T, k, (3.0 + 2.6 * grow), frame)
    B.line = SLUDGE[0]
    for i in range(n - 1):
        a, b = pts[i], pts[i + 1]
        rad = lambda j: (3.4 * (1 - j / (n - 1)) ** 0.9 + 0.35 + 1.6 * math.exp(-j / 1.3)) * (0.5 + 0.5 * grow) * g.R
        r0, r1 = rad(i), rad(i + 1)
        B.cur = ('t', k, i)
        zcap(B, a, b, r0, r1, SLUDGE,
             tex=lambda t, s, x, y, i=i, r0=r0: (sludge_color(0.75, x, y, frame) if s < -0.5 and r0 > 1.4 else
                                                 (SHEEN[0] if s > 0.45 and (i + int(t * 2)) % 3 == 0 and r0 > 2.0 and abs(t - 0.5) < 0.25 else 0)))
    B.cur = BODY


def render(frame, flow, look, open_, dil, tents, drips, g=GEO):
    B = Buf(g)
    draw_body(B, g, frame, flow, look, open_, dil, drips)
    for k, T in enumerate(tents): draw_tentacle(B, g, T, k, frame)
    finish(B)
    return frame_image(B)


def simulate(kind, nframes):
    """run the sequence and return its frames; 15 frames a second, the physics stepped at 120 a second"""
    g = GEO
    tents = []
    if kind == 'attack':
        # they come out of the sludge low on the pole, high under the crown and round its back: never out of the eye (which sits at about 42-58 in front)
        tents = [Tentacle(76, -1.35, seed=0.0), Tentacle(20, 1.3, seed=1.7), Tentacle(22, -0.75, seed=3.1), Tentacle(72, 2.1, seed=4.4), Tentacle(32, -2.4, seed=5.2)]
    frames = []
    t = 0.0; dt = 1 / 120.0; sub = 8
    drips = [(30 + 18 * i, -0.6 + 0.55 * i, 0.0, None) for i in range(4)]
    for f in range(nframes):
        u = f / nframes
        if kind == 'idle':
            look = (math.sin(u * 2 * math.pi) * 0.9, 0.35 * math.sin(u * 4 * math.pi + 0.6))
            open_ = 1.0 if not (11 <= f <= 12) else (0.05 if f == 11 else 0.45)
            dil = 0.0
        else:
            look = (0.15 * math.sin(f * 0.9), 0.55 if f > 8 else 0.2)
            open_ = 1.0; dil = clamp((f - 2) / 5, 0, 1) * (1 - clamp((f - 24) / 6, 0, 1))
            grow = clamp(f / 6, 0, 1) * (1 - clamp((f - 22) / 9, 0, 1))
            for j, T in enumerate(tents):
                T.seg = 2.6 * grow * (1.0 if j != 4 else 0.8)
                ang = t * (1.4 + 0.3 * j) + j * 1.3
                rest = [T.root[0] + T.dir[0] * 30 + 12 * math.cos(ang), T.root[1] + 10 + 10 * math.sin(ang * 1.3), T.root[2] + T.dir[2] * 30 + 12 * math.sin(ang)]
                k = 22.0
                if j == 2 and 12 <= f <= 17:                                                 # this one lashes at whatever stands before it
                    rest = [4.0, 0.0, 48.0]; k = 200.0
                if j == 0 and 15 <= f <= 19:
                    rest = [-12.0, 2.0, 42.0]; k = 170.0
                T.target = (rest[0], rest[1], rest[2], k)
        for _ in range(sub):
            for T in tents: T.step(dt, t)
            t += dt
        flow = -2 * math.pi * f / nframes / 2.4                                              # the coils creep down: one pitch every loop
        dr = []
        for i, (h, phi, ln, bead) in enumerate(drips):
            L = (f * 0.55 + i * 3.1) % 7.0                                                      # each drip swells, lets a bead fall, swells again
            b = None
            if L > 5.0: b = h - 6.0 - (L - 5.0) * 9.0
            dr.append((h, phi, min(L, 5.0) + 1.0, b))
        frames.append(render(f, flow, look, open_, dil, tents, dr))
    return frames


if __name__ == '__main__':
    import json
    idle, attack = simulate('idle', 16), simulate('attack', 32)
    W, H = GEO.W, GEO.H
    sheet = Image.new('RGBA', (W * 32, H * 2), (0, 0, 0, 0))
    for i, f in enumerate(idle): sheet.paste(f, (i * W, 0))
    for i, f in enumerate(attack): sheet.paste(f, (i * W, H))
    sheet.save(os.path.join(HERE, 'monolith_sheet.png'))
    json.dump({'image': 'monolith_sheet.png', 'frame': {'w': W, 'h': H}, 'base': {'x': GEO.FX, 'y': GEO.FY},
               'animations': {'idle': {'row': 0, 'frames': 16, 'ms': 66, 'loop': True},
                              'attack': {'row': 1, 'frames': 32, 'ms': 66, 'loop': False, 'notes': 'tentacles out by frame 6; the lash lands about frame 14-17; all back in by frame 31'}}},
              open(os.path.join(HERE, 'monolith_sheet.json'), 'w'), indent=1)
    bg = Image.new('RGBA', (W, H), (52, 58, 50, 255))
    def on(f):
        b = bg.copy(); b.alpha_composite(f); return b.resize((W * 3, H * 3), Image.NEAREST)
    seq = [on(f) for f in idle + idle + attack]
    pal = [f.convert('P', palette=Image.ADAPTIVE, colors=96) for f in seq]
    pal[0].save(os.path.join(HERE, 'preview_monolith.gif'), save_all=True, append_images=pal[1:], duration=66, loop=0, disposal=2)
    print('written monolith')
