"""A knight for a top-down pixel-art game, in eight directions, with a sword, a flail, a halberd or a throwing javelin.

Run:  python3 make_knight.py [weapon ...]   (writes the sheets, the layered exports, the JSON and the previews next to this file)

The look follows the reference: a short stocky build with a big great helm and a bold dark visor slit, a near-black outline round the
whole figure only (inside it, parts are told apart by a darker tone of the part in front), three flat tones a material with a strong
lit side, chunky clusters. The figure is a 3D skeleton posed every frame and turned to each facing (never mirrored), painted with
MetroDefense's figure painter (hue-shifted ramps, shaded capsules and ellipses, a part-ID buffer that works out the lines between parts
from what is finally visible). Each weapon is one pixel-art sprite turned whole about the hand, at 4x, so its pixels tilt as squares;
its direction is chosen per view so it always reads the way it really points. Frames 96 x 96, feet at (48, 72).
"""
import math, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
W = H = 96
FX, FY = 48, 72                                  # where the feet stand in the frame
BW, BH, OX, OY = 96, 96, 48, 72                  # the scratch buffer, and where the feet are in it

# ---------------------------------------------------------------- colour (ported from pixhi.js)
def clamp(v, a, b): return a if v < a else b if v > b else v


def rgb2hsl(r, g, b):
    r, g, b = r / 255, g / 255, b / 255
    mx, mn = max(r, g, b), min(r, g, b); l = (mx + mn) / 2; h = s = 0
    if mx != mn:
        d = mx - mn; s = d / (2 - mx - mn) if l > 0.5 else d / (mx + mn)
        h = ((g - b) / d + (6 if g < b else 0)) if mx == r else ((b - r) / d + 2) if mx == g else ((r - g) / d + 4)
        h *= 60
    return h, s, l


def hsl2rgb(h, s, l):
    h = ((h % 360) + 360) % 360 / 360
    q = l * (1 + s) if l < 0.5 else l + s - l * s; p = 2 * l - q
    def f(t):
        t = (t + 1) % 1
        return p + (q - p) * 6 * t if t < 1 / 6 else q if t < 0.5 else p + (q - p) * (2 / 3 - t) * 6 if t < 2 / 3 else p
    return (round(f(h + 1 / 3) * 255), round(f(h) * 255), round(f(h - 1 / 3) * 255))


_RC = {}
def ramp(hexv, n=6):
    """six tones from one colour, darkest first, the base at index 3"""
    key = (hexv, n)
    if key in _RC: return _RC[key]
    h, s, l = rgb2hsl(hexv >> 16, (hexv >> 8) & 255, hexv & 255); out = []
    for i in range(n):
        k = i / (n - 1) - 0.6
        L = clamp(l * (1 + k * 1.3) if k < 0 else l + k * (0.2 + 0.5 * min(l, 1 - l)), 0.035, 0.92)
        to = 245 if k < 0 else 48
        dh = ((to - h + 540) % 360) - 180
        Hh = h + dh * abs(k) * (0.14 if k < 0 else 0.16)
        S = clamp(s * (1 + (-k * 0.12 if k < 0 else -k * 0.5)), 0, 1)
        out.append(hsl2rgb(Hh, S, L))
    _RC[key] = out
    return out


def tone(T, lam):
    return T[5 if lam > 0.8 else 4 if lam > 0.52 else 3 if lam > 0.12 else 2 if lam > -0.22 else 1 if lam > -0.6 else 0]


def mul(c, k): return (min(255, int(c[0] * k)), min(255, int(c[1] * k)), min(255, int(c[2] * k)))


INK = (16, 12, 22)                                  # the outline and the lines between parts
def q3(T):
    """three flat tones out of six (shadow, base, light) and a rare highlight, so the shading falls in chunky clusters"""
    return [T[1], T[1], T[3], T[3], T[4], T[5]]
def q3c(T, hi):
    """as q3, with the light a full step up and a near-white highlight: the light side of each form reads at a glance"""
    return [T[1], T[1], T[3], T[3], T[5], hi]
STEEL = q3c(ramp(0x8a98b2), (222, 228, 234)); BLADE = ramp(0xb4c2d4); DSTEEL = q3(ramp(0x5c6680)); RED = q3c(ramp(0xc22a3e), (232, 140, 140)); CREAM = q3(ramp(0xf0e2bc))
LEATHER = q3(ramp(0x6e4430)); WOOD = q3(ramp(0x7a4e2c)); GOLD = q3(ramp(0xdaa441)); IRON = q3(ramp(0x3a3f55))
IRON6 = ramp(0x3a3f55)
SEL = {}                                            # every tone of a material -> its darkest tone: the colour of that part's edge where it
for _T in (ramp(0x8a98b2), ramp(0xb4c2d4), ramp(0x5c6680), ramp(0xc22a3e), ramp(0xf0e2bc), ramp(0x6e4430), ramp(0x7a4e2c), ramp(0xdaa441), ramp(0x3a3f55)):
    for _c in _T: SEL.setdefault(_c, _T[0])         # passes in front of another part (inside the figure only tone separates shapes)
def selc(c):
    if c is None or c == INK: return INK
    if KEEPK and c in KSEL: return KSEL[c]
    return SEL.get(c) or (int(c[0] * 0.35 + INK[0] * 0.65), int(c[1] * 0.35 + INK[1] * 0.65), int(c[2] * 0.35 + INK[2] * 0.65))
# ---- the second look: KNIGHT_ARMOUR=mail. A conical nasal helm over a mail coif and a face, a mail hauberk to the knees under the
# same red surcoat, leather gloves and knee boots. Same skeleton, poses and weapon holds (only the painting differs).
ARMOUR = os.environ.get('KNIGHT_ARMOUR', 'plate')
MAILK = ARMOUR == 'mail'
# ---- the third and fourth looks. KNIGHT_ARMOUR=brig: a brigandine (a coat of deep blue-green cloth studded with brass rivet heads
# in rows, to mid-thigh) over mail sleeves and a mail skirt to the knee, a kettle hat (an iron cap with a wide brim, the face in its
# shadow, a mail aventail under it), steel gauntlets, plain boots. KNIGHT_ARMOUR=leather: a dark oiled leather jerkin with straps and a
# belt, a hood and a short shoulder cape up over his head (the face lost in it), linen-wrapped forearms, soft boots. No surcoat.
BRIGK = ARMOUR == 'brig'
LEATHK = ARMOUR == 'leather'
# ---- not a look of his: KNIGHT_ARMOUR=keeper renders the shopkeeper on this skeleton, in this painter (see keeper_pose, keeper_head
# and the KEEPK branches in paint): a worn leather jerkin with straps, pouches and a satchel under a heavy hooded travel cloak, no weapon
KEEPK = ARMOUR == 'keeper'
def set_armour(a):
    """switch the look (anim_nudge decides holds on the plate for every look, so they stay the same)"""
    global ARMOUR, MAILK, BRIGK, LEATHK, KEEPK
    ARMOUR = a; MAILK = a == 'mail'; BRIGK = a == 'brig'; LEATHK = a == 'leather'; KEEPK = a == 'keeper'
MAIL6 = ramp(0x737a8a)                              # the rings: a dull iron, warmer and darker than the plate's blue steel
HIRON6 = ramp(0x7c8496)                             # the helm's iron: forged, a little brighter than the rings
SKIN6 = ramp(0xc88e6c)                              # his face
BOOT = q3(ramp(0x6a4128)); BOOTD = q3(ramp(0x4a2e22)); GLOVE = q3(ramp(0x6c4632))
EYE = (40, 24, 34)                                  # the shadow under the brim, over his eyes
for _T in (MAIL6, HIRON6, SKIN6, ramp(0x6a4128), ramp(0x4a2e22), ramp(0x6c4632)):
    for _c in _T: SEL.setdefault(_c, _T[0])
MAILSET = set(MAIL6)
MAIL_HEM = 6.2                                      # the hauberk's hem: at the knee, over the boots' tops
# the rings, as a pixel artist draws mail this small: rows of little rings, each a lit top over a dark gap, every other row shifted
# half a ring. Read per pixel as a step up or down from the shading's own tone (so the light still falls across the whole form)
MAIL_PAT = [[1, 0, 1, -1], [0, -1, 0, 0]]
MAIL_PAT_ROWS = 2
def mail_px(lam, px, py, shift=0):
    b = 4 if lam > 0.52 else 3 if lam > 0.12 else 2 if lam > -0.22 else 1 if lam > -0.6 else 0
    row = MAIL_PAT[py % len(MAIL_PAT)]; o = row[(px + (2 if (py // len(MAIL_PAT)) % 2 else 0) + shift) % len(row)]
    if b == 0 and o < 0: o = 0                       # (the deepest shade stays one flat tone: no black specks)
    return MAIL6[clamp(b + o, 0, 5)]
def mailpost(ax, ay):
    """shading for a mail-covered part: the rings anchored to the part, so they travel with it instead of swimming"""
    ax, ay = int(round(ax)), int(round(ay))
    return lambda lam, x, y: mail_px(lam, int(round(x)) - ax, int(round(y)) - ay)


# the brigandine's cloth and its rivets: three flat tones of the cloth, and in rows (three apart, every other row shifted) a rivet head,
# a bright brass pixel with the cloth's own deepest tone under it, so each one stands up off the cloth
BRIG6 = ramp(0x2c5a56); BRIGQ = q3c(BRIG6, BRIG6[5]); BRIVET = ramp(0xd4a65a)
def brig_px(lam, px, py, plain=False):
    b = tone(BRIGQ, lam)
    if plain: return b
    r = py % 3; c = (px + (0 if (py // 3) % 2 else 2)) % 4
    if c == 0 and r == 0: return BRIVET[5] if lam > 0.52 else BRIVET[4] if lam > 0.12 else BRIVET[3] if lam > -0.3 else BRIVET[2]
    if c == 0 and r == 1: return BRIG6[0]
    return b
def brigpost(ax, ay):
    ax, ay = int(round(ax)), int(round(ay))
    return lambda lam, x, y: brig_px(lam, int(round(x)) - ax, int(round(y)) - ay)
# the leather look: the jerkin (dark oiled leather), its straps and belt (a warmer brown), the hood and cape (a dull green-grey wool),
# the linen wrapping the forearms, the breeches and soft boots
LEATH6 = ramp(0x5a3a2a); LEATH = q3c(LEATH6, LEATH6[5]); STRAP6 = ramp(0x8a5c34); STRAP = q3(STRAP6)
HOOD6 = ramp(0x474d3e); HOOD = q3c(HOOD6, HOOD6[5]); WRAP6 = ramp(0xa69a80); WRAP = q3(WRAP6)
TROUS = q3(ramp(0x3e3a3c)); SBOOT6 = ramp(0x54402e); SBOOT = q3(SBOOT6)
SHADE = (22, 16, 24)                                # the dark inside the hood, round the face
for _T in (BRIG6, BRIVET, LEATH6, STRAP6, HOOD6, WRAP6, ramp(0x3e3a3c), SBOOT6):
    for _c in _T: SEL.setdefault(_c, _T[0])
# the colours the game must read as each look's armour (for the strength draught's cracks and tears): the kettle hat's iron is HIRON6
BRIGSET = set(BRIG6)
NOCLEAN = set(BRIVET) | {BRIG6[0]}
# the keeper's cloth: a heavy wool cloak of weathered umber-grey (its lining a step darker), a jerkin of worn tan leather, darker
# straps, a paler satchel, a linen shirt's sleeves, dark breeches, scuffed boots, leather gloves, brass at the buckles
KCLOAK6 = ramp(0x40404e); KCLOAK = q3c(KCLOAK6, KCLOAK6[5]); KLINE = q3(ramp(0x2e2630))
KJERK6 = ramp(0x84583a); KJERK = q3c(KJERK6, KJERK6[5]); KSTRAP6 = ramp(0x4e3224); KSTRAP = q3(KSTRAP6)
KSATCH6 = ramp(0x9a7a50); KSATCH = q3c(KSATCH6, KSATCH6[5]); KSLEEVE = q3(ramp(0x6a6456))
KTROUS = q3(ramp(0x3c3436)); KBOOT6 = ramp(0x4c3426); KBOOT = q3(KBOOT6); KGLOVE = q3(ramp(0x6a4630))
KSTUB = (58, 40, 40)                                # the stubble on his jaw
KSEL = {}                                           # (their part edges, as SEL: kept apart so the knight's own looks never see them)
for _T in (KCLOAK6, ramp(0x2e2630), KJERK6, KSTRAP6, KSATCH6, ramp(0x6a6456), ramp(0x3c3436), KBOOT6, ramp(0x6a4630)):
    for _c in _T: KSEL.setdefault(_c, _T[0])


HL = {'x': -0.45, 'y': -0.7, 'z': 0.5}
LIMB, HELM, FLAT = 1.05, 1.45, 0.3
HELM_W, HELM_H = 1.55, 1.2                # the helm's width and height against the old build's        # the knight's chunkiness: limb thickness, helm size, how flat the shading is


# ---------------------------------------------------------------- the scratch buffer and the shaded shapes
class Buf:
    def __init__(self, ids=False):
        self.d = [[None] * BW for _ in range(BH)]
        self.ids = ids                                  # with ids, each pixel remembers the part that painted it, and the lines
        if ids: self.g = [[None] * BW for _ in range(BH)]; self.cur = None   # between parts are drawn afterwards (seplines)
        self.lines = set()

    def set(self, x, y, c):
        x, y = int(round(x)) + OX, int(round(y)) + OY
        if 0 <= x < BW and 0 <= y < BH:
            self.d[y][x] = c
            if self.ids: self.g[y][x] = self.cur

    def get(self, x, y):
        x, y = int(round(x)) + OX, int(round(y)) + OY
        return self.d[y][x] if 0 <= x < BW and 0 <= y < BH else None

    def darken(self, x, y):
        """where a part passes in front of another, the edge of the one behind becomes an ink line"""
        if self.ids: return
        x, y = int(x) + OX, int(y) + OY
        if 0 <= x < BW and 0 <= y < BH and self.d[y][x] is not None:
            self.d[y][x] = INK


def cap(B, x0, y0, r0, x1, y1, r1, T, sep=False, shade=0.0, flat=None, tex=None, clip=None, post=None):
    """a tapered capsule shaded as a rounded form (pixhi.js hCap)"""
    if flat is None: flat = FLAT
    dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy or 1e-6; L = math.sqrt(L2); R = max(r0, r1) + 1.5
    for y in range(math.floor(min(y0, y1) - R), math.ceil(max(y0, y1) + R) + 1):
        for x in range(math.floor(min(x0, x1) - R), math.ceil(max(x0, x1) + R) + 1):
            t = ((x - x0) * dx + (y - y0) * dy) / L2; t = clamp(t, 0, 1)
            cx, cy = x0 + dx * t, y0 + dy * t; r = r0 + (r1 - r0) * t; ox, oy = x - cx, y - cy; d = math.sqrt(ox * ox + oy * oy)
            if d > r:
                if sep and d <= r + 1.05: B.darken(x, y)
                continue
            if clip and not clip(x, y): continue
            nx, ny = ox / (r + 0.5), oy / (r + 0.5); nz = math.sqrt(max(0, 1 - nx * nx - ny * ny))
            lam = (nx * HL['x'] + ny * HL['y']) * (1 - flat) + nz * HL['z'] + shade; c = None
            if tex:
                s = (ox * -dy + oy * dx) / L / (r + 0.5); q = tex(t, s, x, y)
                if isinstance(q, tuple): c = q
                elif q: lam += q * 0.34
            B.set(x, y, c or (post(lam, x, y) if post else tone(T, lam)))


def blob(B, cx, cy, rx, ry, T, sep=False, shade=0.0, flat=None, tex=None, clip=None, post=None):
    """an ellipse shaded as a ball (pixhi.js hBlob)"""
    if flat is None: flat = FLAT
    R = max(rx, ry) + 1.5; k = 1 + 1.3 / min(rx, ry)
    for y in range(math.floor(cy - R), math.ceil(cy + R) + 1):
        for x in range(math.floor(cx - R), math.ceil(cx + R) + 1):
            u, v = (x - cx) / (rx + 0.3), (y - cy) / (ry + 0.3); d = u * u + v * v
            if d > 1:
                if sep and d < k * k: B.darken(x, y)
                continue
            if clip and not clip(x, y): continue
            nz = math.sqrt(max(0, 1 - d)); lam = (u * HL['x'] + v * HL['y']) * (1 - flat) + nz * HL['z'] + shade; c = None
            if tex:
                q = tex(u, v, x, y)
                if isinstance(q, tuple): c = q
                elif q: lam += q * 0.34
            B.set(x, y, c or (post(lam, x, y) if post else tone(T, lam)))


def fillpoly(B, pts, colf):
    """a filled polygon in buffer coordinates (pixel centres on integers); colf(x, y) gives the colour (or None to skip)"""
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


def clean(B, passes=2):
    """a lone pixel whose neighbours mostly agree on another colour takes theirs: the shading settles into clean clusters"""
    for _ in range(passes):
        ch = []
        for y in range(1, BH - 1):
            for x in range(1, BW - 1):
                c = B.d[y][x]
                if c is None or c == INK or (x, y) in getattr(B, 'lines', ()) or c in MAILSET or c in NOCLEAN: continue   # (the rings and rivets are a pattern, not specks)
                nb = [B.d[y][x - 1], B.d[y][x + 1], B.d[y - 1][x], B.d[y + 1][x]]
                if nb.count(c) >= 1: continue
                for d in nb:
                    if d is not None and d != INK and nb.count(d) >= 2: ch.append((x, y, d)); break
        for x, y, d in ch: B.d[y][x] = d


def plug(B):
    """a pixel showing through a seam in a part (where two of its pieces meet, or between rounded shapes) takes that part's colour:
    otherwise the part behind peeps through as a speck, and the line pass would turn it to ink. Repeated, so a seam two pixels
    wide closes too."""
    for _ in range(3):
        if not _plug_once(B): break


def _plug_once(B):
    ch = []
    for y in range(1, BH - 1):
        for x in range(1, BW - 1):
            g = B.g[y][x]
            nb = ((B.g[y][x - 1], B.d[y][x - 1]), (B.g[y][x + 1], B.d[y][x + 1]), (B.g[y - 1][x], B.d[y - 1][x]), (B.g[y + 1][x], B.d[y + 1][x]))
            for k, (h, c) in enumerate(nb):
                if h is None or (g is not None and (h[0] == g[0] or h[1] <= g[1])): continue
                opp = nb[k ^ 1][0]                                                   # the neighbour on the far side (left-right, up-down)
                if sum(1 for h2, _ in nb if h2 is not None and h2[0] == h[0]) >= 3 or (opp is not None and opp[0] == h[0]):
                    ch.append((x, y, h, c)); break
    for x, y, h, c in ch: B.d[y][x] = c; B.g[y][x] = h
    return bool(ch)


def line(B, a, b, c):
    n = max(1, int(math.ceil(max(abs(b[0] - a[0]), abs(b[1] - a[1])))))
    for i in range(n + 1):
        t = i / n; B.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, c)


def seplines(B, joined=(), ink=False):
    """the line where one part passes in front of another, worked out from what is finally visible: a pixel of the part behind,
    touching a part in front, turns to ink. A part that is covered later leaves no stray piece of line behind it. Parts in the same
    group never get a line between them; parts joined at a joint (elbow, hip) only when one is well in front of the other."""
    ch = []
    for y in range(1, BH - 1):
        for x in range(1, BW - 1):
            g = B.g[y][x]
            if g is None: continue
            for X, Y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                h = B.g[Y][X]
                if h is None or h[0] == g[0] or h[1] <= g[1]: continue
                k = frozenset((g[0], h[0]))
                if k in joined and h[1] - g[1] < joined[k]: continue
                ch.append((x, y, h, B.d[Y][X])); break
    for x, y, h, c in ch:                                        # the line belongs to the part in front: it is that part's edge, in its
        B.d[y][x] = INK if ink else selc(c); B.g[y][x] = h; B.lines.add((x, y))    # darkest tone (black only round the outside)


def outline(B):
    """the outline: one pixel of ink round everything"""
    add = []
    for y in range(1, BH - 1):
        for x in range(1, BW - 1):
            if B.d[y][x] is not None: continue
            for X, Y in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                c = B.d[Y][X]
                if c is not None and c != INK:
                    add.append((x, y, INK)); break
    for x, y, c in add: B.d[y][x] = c


def pinholes(B, most=2):
    """a pinhole of background shut in between parts (an arm hanging close to the hip) is a speck, not a gap: ink it in"""
    from collections import deque
    seen = [[False] * BW for _ in range(BH)]
    for y0 in range(BH):
        for x0 in range(BW):
            if seen[y0][x0] or B.d[y0][x0] is not None: continue
            q = deque([(x0, y0)]); seen[y0][x0] = True; reg = []; edge = False
            while q:
                x, y = q.popleft(); reg.append((x, y))
                for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if not (0 <= X < BW and 0 <= Y < BH): edge = True; continue
                    if not seen[Y][X] and B.d[Y][X] is None: seen[Y][X] = True; q.append((X, Y))
            if not edge and len(reg) <= most:
                for x, y in reg: B.d[y][x] = INK


# ---------------------------------------------------------------- 3D: the skeleton, posed and turned
def v(x, y, z): return [x, y, z]
def add(a, b): return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
def sub(a, b): return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
def scl(a, k): return [a[0] * k, a[1] * k, a[2] * k]
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def nrm(a):
    l = math.sqrt(dot(a, a)) or 1.0
    return [a[0] / l, a[1] / l, a[2] / l]
def cross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
def norm(a): return math.sqrt(dot(a, a))
def roty(p, ang, about=(0, 0, 0)):
    c, s = math.cos(ang), math.sin(ang); x, z = p[0] - about[0], p[2] - about[2]
    return [about[0] + x * c + z * s, p[1], about[2] - x * s + z * c]


def rotx(p, a, c):
    """p turned by a about the left-right axis through c: the top goes forward (a roll)"""
    y, z = p[1] - c[1], p[2] - c[2]; ca, sa = math.cos(a), math.sin(a)
    return [p[0], c[1] + y * ca - z * sa, c[2] + y * sa + z * ca]


class View:
    """turns local coordinates (x: his left, y: up, z: forward) by the facing angle and projects them (oblique, depth halved)"""
    def __init__(self, theta):
        self.c, self.s = math.cos(theta), math.sin(theta)

    def w(self, p):
        return [p[0] * self.c + p[2] * self.s, p[1], -p[0] * self.s + p[2] * self.c]

    def p(self, q):
        a = self.w(q); return (a[0], -a[1] + 0.5 * a[2])

    def depth(self, q):
        a = self.w(q); return a[2] + 0.05 * a[1]

    def n(self, d):
        return self.w(d)


View.dn = lambda self, d: (lambda a: a[2] + 0.05 * a[1])(self.n(d))     # how much nearer a direction leads


class RView(View):
    """a body rolling forward: points turned by a about his left-right axis through c, then seen as View sees them"""
    def __init__(self, theta, a, c, sq=None):
        View.__init__(self, theta); self.a, self.c3, self.sq = a, c, sq

    def w(self, q):
        r = View.w(self, rotx(q, self.a, self.c3))
        if self.sq is not None: r[1] *= self.sq                     # (a death: flattened under a weight)
        return r

    def n(self, d):
        return View.w(self, rotx(d, self.a, (0, 0, 0)))


def ik(S, Hd, upper, fore, pole):
    """two-bone reach: the elbow between shoulder S and hand Hd, bent toward the pole"""
    d = sub(Hd, S); L = math.sqrt(dot(d, d)) or 1e-6
    if L > upper + fore - 0.05:
        Hd = add(S, scl(d, (upper + fore - 0.05) / L)); d = sub(Hd, S); L = upper + fore - 0.05
    u = scl(d, 1 / L); a = (upper * upper - fore * fore + L * L) / (2 * L); h = math.sqrt(max(0, upper * upper - a * a))
    pp = sub(pole, scl(u, dot(pole, u))); pp = nrm(pp)
    return add(add(S, scl(u, a)), scl(pp, h)), Hd


# ---------------------------------------------------------------- the weapons' keys
# A key is in the body's own frame, before the stance lifts him: the main (right) hand 'h', the weapon's axis 'd' (from the main hand toward
# its head), the upper body's twist 'yaw' (degrees), the legs (hip, hip, knee bend, knee bend). Two-handed keys put the left hand on the
# shaft 'gl' units from the right hand toward the head; one-handed keys may place the free left hand 'hl'. The flail's keys add where its
# ball is pulled toward 'ball'.
# proportions: short and stocky with a big helm, after the reference. The keys below were written for a taller build; ck() moves a hand
# to the same place relative to its shoulder at this build's reach
LEG_T, LEG_S, HIP_Y = 5.0, 4.7, 11.7
CHEST_Y, SH_Y, NECK_Y, HEAD_Y, SH_X = 16.4, 19.2, 21.0, 25.4, 5.5
UPPER, FORE = 4.3, 4.0
ARMK = (UPPER + FORE) / 10.8
OLD_SH = {'R': (-5.9, 26.4, -0.4), 'L': (5.9, 26.4, -0.4)}
NEW_SH = {'R': (-SH_X, SH_Y, -0.3), 'L': (SH_X, SH_Y, -0.3)}
def ck(p, side='R'):
    o, n = OLD_SH[side], NEW_SH[side]
    return tuple(n[i] + (p[i] - o[i]) * ARMK for i in range(3))
def ty(y):
    """a height on the old, taller body (the surcoat's measurements) on this one"""
    return HIP_Y + (y - 17.0) * ((SH_Y - HIP_Y) / 9.4 if y >= 17.0 else 4.3 / 6.6)
GRIP = math.radians(72)          # the standard grip: the weapon leaves the fist on the thumb side at this angle to the forearm, in every frame

ARC_C, ARC_R = (-1.5, 22.6, 2.2), 6.0                                # far enough out that the fist passes in front of his chest
def arc_key(al, tilt=None):
    """a point on the sword's cut: it runs round in front of him and down, from high on his right to low on his left"""
    r = math.radians(al)
    y = ARC_C[1] + 2.6 * (-al / 75.0)                                   # higher while the blade is on his right
    tl = -0.12 - 0.35 * (al + 75) / 135 + 0.3 * max(0, -al - 40) / 35 if tilt is None else tilt
    return ((ARC_C[0] + ARC_R * math.sin(r), y, ARC_C[2] + ARC_R * math.cos(r)), (math.sin(r), tl, math.cos(r)), al)
ATTACK = [
    ((-7.0, 29.4, 0.2), (-0.22, 0.8, -0.56), None, -28, (4, -8, 10, 8)),              # raised: the sword up and back over the right shoulder
    arc_key(-75)[:3] + (-15, (10, -10, 12, 8)),                                       # the sweep begins on his right
    arc_key(-5)[:3] + (8, (18, -14, 12, 6)),                                          # the strike, straight ahead, a step in
    ((-1.0, 20.6, 7.0), (0.75, -0.45, 0.48), None, 40, (18, -14, 12, 6)),             # follow-through: the body turns, the blade sweeps to his left
    ((-1.4, 19.6, 6.8), (0.45, -0.72, 0.5), None, 22, (12, -10, 10, 6)),              # settling, the blade still out in front
    ((-5.4, 16.6, 3.4), (-0.2, -0.85, 0.48), None, 6, (-2, 6, 12, 13)),               # back down toward the hanging hold
]
# the free hand in a one-handed attack: thrown forward for balance as he winds up, drawn in to his side as he strikes; never behind him
FREE = [(5.4, 22.6, 5.4), (6.0, 21.6, 4.8), (6.8, 20.0, 3.4), (7.4, 19.2, 2.2), (7.2, 18.6, 2.8), (7.0, 18.0, 3.4)]
JAV_POISE = (0.0, 0.5, 0.87)        # the poised javelin: forward and well up (in the facing's frame, not turned with the body)
JAV_REST = (-0.12, 0.88, 0.46)       # the javelin at rest and on the move: upright, the point up and a little forward and out
LOW = (-0.3, -0.85, 0.43)           # the sword at rest: point down (pose then lays it along the forearm)

def K_(h, d, yaw, legs, **kw):
    if kw.pop('raw', False):                                                  # already in this build's measurements
        k = {'h': h, 'd': d, 'yaw': yaw, 'legs': legs}; k.update(kw); return k
    h2 = ck(h)
    if kw.get('hl'): kw['hl'] = ck(kw['hl'], 'L')
    if kw.get('ball'):                                                        # the ball where it was meant to fly, relative to the hand
        b = kw['ball']; kb = kw.pop('bk', 0.8)
        kw['ball'] = (h2[0] + (b[0] - h[0]) * kb, b[1] if b[1] < 5 else h2[1] + (b[1] - h[1]) * kb, h2[2] + (b[2] - h[2]) * kb)
    k = {'h': h2, 'd': d, 'yaw': yaw, 'legs': legs}; k.update(kw); return k

def K2(hr, hl, yaw, legs, **kw):
    """a two-handed key from where the hands go: the right high on the shaft, the left lower toward the butt"""
    hr2, hl2 = ck(hr), ck(hl, 'L'); dd = sub(list(hr2), list(hl2)); L = norm(dd)
    return K_(hr, tuple(scl(dd, 1 / L)), yaw, legs, gl=-L, **kw)

WEAPON_KEYS = {
    'sword': {
        'attack': [K_(a[0], a[1], a[3], a[4], arc=a[2], hl=FREE[i]) for i, a in enumerate(ATTACK)],
        'ms': [110, 45, 55, 70, 90, 110],
        'smear': (1, 2, 3), 'hit': 2},
    # the flail: the handle held out and up, the chain hanging from it. The attack is a great vertical swing on his right side, as his arms
    # are too short to whirl it over that helm: wound back low behind him, the ball flung up behind, over the top and down into the ground
    # in front of him, then drawn back
    'flail': {
        'attack': [K_((-6.6, 22.2, -2.0), (-0.2, 0.6, -0.77), -25, (4, -8, 10, 8), ball=(-9.0, 8.0, -12.0), hl=ck(FREE[0], 'L'), raw=True),
                   K_((-7.0, 26.0, -1.0), (-0.1, 0.95, -0.3), -15, (6, -10, 12, 8), ball=(-9.5, 31.0, -11.0), hl=ck(FREE[1], 'L'), raw=True),
                   K_((-6.6, 27.0, 1.6), (0.0, 0.9, 0.44), -5, (10, -10, 12, 8), ball=(-8.5, 41.0, 3.0), hl=ck(FREE[1], 'L'), raw=True),
                   K_((-5.8, 23.6, 5.2), (-0.15, 0.3, 0.94), 5, (14, -12, 12, 8), ball=(-8.5, 29.0, 15.5), hl=ck(FREE[2], 'L'), raw=True),
                   K_((-4.6, 17.5, 7.0), (-0.2, -0.5, 0.84), 12, (20, -16, 16, 8), ball=(-7.5, 2.4, 14.5), hl=FREE[3]),
                   K_((-6.0, 16.8, 5.0), (-0.3, -0.1, 0.95), 8, (12, -8, 14, 10), ball=(-8.5, 2.4, 12.5), hl=FREE[5])],
        'ms': [140, 70, 70, 70, 60, 160],
        'sim_ms': [170, 120, 120, 120, 170, 240],          # the simulation's own time per key: the ball gets there
        'smear': (1, 2, 3, 4), 'hit': 4},
    # the halberd: two hands, the right high on the shaft, the left low toward the butt ('gl' negative). An overhead chop: raised up and
    # back over the right shoulder, over the top, down through the front into the ground
    'halberd': {
        'attack': [K2((-2.8, 26.6, 5.6), (0.0, 22.2, 6.6), -18, (4, -8, 10, 8)),             # raised across him, the head up over his right
                   K2((-4.6, 30.6, 2.6), (-2.0, 26.0, 6.6), -26, (6, -10, 12, 8)),            # cocked back over the right shoulder
                   K2((-1.5, 27.6, 10.6), (-0.5, 23.4, 6.9), 2, (14, -12, 12, 6)),            # coming over, the head high in front
                   K2((-1.2, 21.0, 10.2), (-0.6, 23.8, 6.4), 8, (20, -16, 16, 8)),            # down into the ground in front of him
                   K2((-1.4, 21.6, 9.8), (-0.6, 24.0, 6.4), 6, (14, -10, 12, 8)),             # held there
                   K_((-3.8, 22.0, 5.2), (-0.25, 0.75, -0.6), 6, (-2, 6, 12, 13), hl=FREE[5])],
        'ms': [160, 90, 50, 80, 110, 150],
        'smear': (1, 2, 3), 'hit': 3},
    # the spear is a javelin, for throwing. At rest it is poised: held overhand above the right shoulder, the point forward and a little up,
    # the left arm out toward the mark, the left foot forward. The attack is the throw: drawn back, hurled past his head, let go (it leaves
    # the hand on attack 3), the arm following through across him, then a fresh javelin brought up to the poise
    'spear': {
        'stance': (12, -10, 12, 14), 'stance_yaw': -25,
        'attack': [K_((-8.0, 24.6, -6.0), (0.0, 0.42, 0.91), -40, (14, -12, 10, 16), hl=(7.8, 21.0, 6.4), dworld=True, raw=True),     # drawn back
                   K_((-7.4, 26.0, 0.5), (0.0, 0.3, 0.95), -5, (16, -14, 12, 8), hl=(6.4, 18.4, 2.6), dworld=True, raw=True),       # hurled past the helm
                   K_((-5.0, 24.4, 5.6), (0.0, 0.55, 0.83), 15, (20, -16, 14, 6), hl=(7.0, 16.6, 1.6), dworld=True, released=24.0, raw=True),
                   K_((-1.6, 18.0, 5.6), (0.25, -0.6, 0.76), 30, (18, -18, 12, 12), hl=(7.2, 15.6, 1.4), gone=True, raw=True),     # follow-through
                   K_((-4.2, 17.0, 4.0), (-0.3, -0.7, 0.65), 10, (10, -6, 12, 10), hl=(6.4, 14.6, 2.4), gone=True, raw=True),
                   K_((-8.4, 25.0, -3.2), (0.0, 0.5, 0.87), -20, (12, -10, 12, 14), hl=(7.6, 21.4, 6.6), dworld=True, raw=True)],  # a fresh one, poised
        'ms': [150, 60, 60, 90, 110, 140],
        'smear': (1, 2), 'hit': 2,
        'release': 2},
}


# ---------------------------------------------------------------- the verbs (KNIGHT_VERBS=1): the guard, the parry, a broken guard, the kick, the riposte
# Keyed like the attacks (the main hand 'h', the weapon's axis 'd', the twist 'yaw', the legs), all in this build's own measurements (x his
# left, y up, z forward; the right shoulder at (-5.5, 19.2, -0.3), an arm reaches 8.3), with more a key may say: 'hl' the free hand, 'gl'
# the other hand on the weapon that far along its axis (+ toward the head, - toward the butt), 'lean' the upper body forward (+) or back
# (-), 'bob' the body lowered (-), 'walk' the legs stepping at that phase of the walk (the guard held as he edges along), 'ball' where the
# flail's ball is pulled toward. Rendered for every look and weapon into sprites/knight/verbs/ by verbs_main.
#   guard    2  the weapon (or the haft, the shaft) raised across him as a bar: rising, held
#   gwalk    4  the guard held while he edges along (the legs stepping, the guard still)
#   ghit     2  a blow taken on the guard: driven back on his heels, then braced again
#   parry    3  the snap: the weapon struck out to meet the blow, flung wide by it, back to the guard
#   broken   3  the guard beaten aside: arms flung wide, reeling back, gathering himself
#   kick     5  a front kick (the weapon held clear): chambered, driven out, the contact, drawn back, set down
#   riposte  6  the finisher, by weapon: the sword's thrust and wrench, the flail brought down over his head, the halberd's chop, the
#               javelin driven in overhand
#   kneel    9  before an oath altar: down onto his right knee (4), head bowed, the weapon planted point-down before him (the sword's hilt
#               under both hands, the polearms upright, the flail laid by him), a breathing hold (2, looped), and up again (3)
VERBS = ['guard', 'gwalk', 'ghit', 'parry', 'broken', 'kick', 'riposte', 'kneel']
VERB_N = {'guard': 2, 'gwalk': 4, 'ghit': 2, 'parry': 3, 'broken': 3, 'kick': 5, 'riposte': 6, 'kneel': 9}
VERB_MS = {'guard': [60, 100], 'gwalk': [130, 130, 130, 130], 'ghit': [90, 120], 'parry': [50, 90, 120], 'broken': [90, 260, 200],
           'kick': [80, 60, 110, 90, 110], 'kneel': [110, 110, 120, 160, 600, 600, 120, 110, 110]}
# the kneel's legs (left thigh forward, the shin upright; the right knee down, its shin along the floor behind), lean, head, per frame
KNEEL_LEGS = [(26, 2, 36, 30), (52, -2, 62, 70), (72, -4, 78, 94), (80, -5, 82, 100), (80, -5, 82, 100), (80, -5, 82, 100), (64, -4, 70, 86), (40, 0, 48, 52), (14, 4, 22, 20)]
KNEEL_LEAN = [0.5, 0.9, 1.2, 1.4, 1.4, 1.5, 1.1, 0.7, 0.3]
KNEEL_HB = [-0.3, -0.8, -1.3, -1.7, -1.7, -2.0, -1.2, -0.6, -0.2]
KNEEL_K = [0.25, 0.6, 0.9, 1.0, 1.0, 1.0, 0.75, 0.4, 0.1]      # how far the weapon has come to its planted place


def KV(h, d, yaw, legs, **kw):
    """a verb key, in this build's measurements"""
    k = {'h': tuple(h), 'd': tuple(nrm(list(d))), 'yaw': yaw, 'legs': legs}; k.update(kw); return k


KICK_LEGS = [(-8, 72, 16, 112), (-10, 86, 18, 14), (-12, 82, 20, 4), (-8, 62, 16, 98), (-6, 18, 14, 22)]
KICK_LEAN = [-0.5, -1.3, -1.5, -0.7, -0.1]
KICK_YAW = [-8, -14, -16, -10, -2]
KICK_HL = [(6.4, 20.2, 4.6), (6.8, 21.0, 5.2), (6.8, 21.0, 5.4), (6.4, 20.4, 4.6), (6.6, 18.2, 3.6)]     # the free arm out before him, for balance


def _verb_keys(weapon):
    V = {}
    if weapon == 'sword':
        V['guard'] = [KV((-4.6, 18.8, 5.0), (0.7, 0.55, 0.45), -8, (-8, 10, 14, 16), hl=(5.6, 17.8, 4.2), lean=-0.1),
                      KV((-4.4, 20.4, 6.6), (0.96, 0.2, 0.18), -10, (-12, 12, 18, 20), gl=9.0, lean=-0.3)]        # half-sword: the blade a bar
        G = V['guard'][1]
        V['ghit'] = [KV((-3.6, 21.4, 3.8), (0.96, 0.28, 0.02), -2, (-24, 2, 30, 14), gl=8.6, lean=-1.8, bob=-0.6, hbob=0.6, lag=1.0),
                     KV((-4.2, 20.6, 5.8), (0.96, 0.22, 0.14), -8, (-16, 10, 22, 18), gl=9.0, lean=-0.8)]
        V['parry'] = [KV((-6.0, 22.6, 6.0), (-0.35, 0.85, 0.42), -22, (-10, 14, 16, 22), hl=(6.0, 18.0, 3.0), lag=1.0),
                      KV((-8.4, 21.2, 3.6), (-0.82, 0.48, 0.3), -38, (-14, 10, 20, 18), hl=(6.6, 17.0, 1.6), lean=-0.6, lag=0.8),
                      KV((-5.0, 20.0, 5.0), (0.45, 0.6, 0.6), -14, (-10, 12, 16, 18), hl=(5.6, 18.0, 4.0))]
        V['broken'] = [KV((-8.0, 24.4, -1.0), (-0.3, 0.6, -0.75), -26, (-24, 6, 34, 20), hl=(8.6, 21.0, -1.0), lean=-2.0, hbob=0.8, lag=1.0),
                       KV((-8.4, 17.2, 1.0), (-0.45, -0.7, -0.4), -10, (-10, 18, 36, 34), hl=(8.0, 16.2, 1.4), lean=-1.0, bob=-0.6),
                       KV((-7.0, 16.2, 3.0), (-0.2, -0.85, 0.48), 0, (-8, 10, 20, 22), hl=(7.0, 17.6, 3.4), lean=0.4)]
        kick = lambda i: dict(h=(-7.0, 20.6, 1.4), d=(-0.12, 0.9, 0.4))
        V['riposte'] = [KV((-6.6, 17.4, -1.6), (0.08, 0.1, 1.0), -32, (-10, 16, 18, 24), hl=(5.0, 19.6, 6.4), lean=-0.3),          # drawn back
                        KV((-2.6, 17.4, 7.8), (0.05, -0.08, 1.0), 18, (-34, 44, 16, 62), hl=(6.2, 18.0, 0.8), lean=2.2, lag=1.0),  # the thrust
                        KV((-1.6, 18.4, 7.0), (0.38, 0.22, 0.9), 26, (-34, 44, 16, 62), hl=(5.6, 19.6, 4.0), lean=2.4),             # the wrench
                        KV((1.4, 18.0, 5.6), (0.92, 0.06, 0.36), 42, (-26, 34, 18, 44), hl=(6.6, 17.0, 0.8), lean=1.4, lag=1.0),   # torn out
                        KV((2.4, 16.0, 4.6), (0.75, -0.55, 0.35), 34, (-16, 22, 14, 30), hl=(6.8, 17.0, 1.4), lean=0.8),
                        KV((-5.4, 16.6, 3.4), (-0.2, -0.85, 0.48), 6, (-2, 6, 12, 13), hl=(7.0, 18.0, 3.4))]
        V['_rip'] = {'ms': [120, 70, 150, 80, 100, 150], 'smear': (1, 3), 'hit': 1}
    elif weapon == 'flail':
        V['guard'] = [KV((-5.0, 19.4, 4.6), (0.5, 0.75, 0.42), -8, (-8, 10, 14, 16), hl=(5.4, 18.4, 4.4), lean=-0.1),
                      KV((-3.8, 21.4, 5.8), (0.72, 0.62, 0.3), -10, (-12, 12, 18, 20), hl=(3.0, 22.6, 6.4), lean=-0.3)]
        V['ghit'] = [KV((-3.2, 20.4, 4.4), (0.75, 0.6, 0.18), -4, (-20, 4, 26, 16), hl=(2.6, 21.6, 4.8), lean=-1.5, hbob=0.4, lag=1.0),
                     KV((-3.6, 21.0, 5.4), (0.73, 0.62, 0.26), -8, (-14, 10, 20, 18), hl=(2.8, 22.2, 5.8), lean=-0.6)]
        V['parry'] = [KV((-6.0, 22.6, 5.8), (-0.3, 0.9, 0.3), -22, (-10, 14, 16, 22), hl=(6.0, 18.0, 3.0), lag=1.0),
                      KV((-8.4, 21.0, 3.4), (-0.82, 0.5, 0.25), -38, (-14, 10, 20, 18), hl=(6.6, 17.0, 1.6), lean=-0.6, lag=0.8),
                      KV((-5.0, 20.4, 5.0), (0.4, 0.75, 0.5), -14, (-10, 12, 16, 18), hl=(5.6, 18.4, 4.2))]
        V['broken'] = [KV((-8.0, 24.4, -0.8), (-0.4, 0.75, -0.5), -26, (-24, 6, 34, 20), hl=(8.6, 21.0, -1.0), lean=-2.0, hbob=0.8, lag=1.0),
                       KV((-8.4, 17.8, 1.4), (-0.85, 0.3, -0.2), -10, (-10, 18, 36, 34), hl=(8.0, 16.2, 1.4), lean=-1.0, bob=-0.6),
                       KV((-7.4, 17.6, 3.0), (-0.87, 0.47, 0.13), 0, (-8, 10, 20, 22), hl=(7.0, 17.6, 3.4), lean=0.4)]
        kick = lambda i: dict(h=(-7.2, 20.8, 2.2), d=(-0.6, 0.72, 0.3))
        V['riposte'] = [KV((-6.0, 27.6, -1.6), (-0.1, 0.95, -0.3), -20, (6, -10, 12, 8), ball=(-8.0, 37.0, -10.0), hl=(5.6, 21.0, 4.0), lean=-0.6),
                        KV((-5.6, 28.0, 2.2), (0.0, 0.9, 0.44), -5, (10, -10, 12, 8), ball=(-7.0, 45.0, 4.0), hl=(5.6, 20.0, 4.2), lag=1.0),
                        KV((-4.0, 16.4, 7.6), (-0.2, -0.5, 0.84), 12, (26, -18, 24, 10), ball=(-6.0, 2.4, 14.5), hl=(6.4, 17.6, 2.4), lean=2.6, bob=-1.0, lag=1.0),
                        KV((-3.6, 15.2, 7.6), (-0.15, -0.72, 0.68), 14, (26, -18, 28, 12), ball=(-5.5, 2.4, 13.5), hl=(4.6, 15.8, 6.6), lean=2.8, bob=-1.2),
                        KV((-5.0, 19.2, 5.6), (-0.3, 0.2, 0.93), 8, (16, -10, 16, 10), ball=(-7.0, 7.0, 12.0), hl=(6.6, 17.6, 3.0), lean=1.2),
                        KV((-6.0, 16.8, 5.0), (-0.3, -0.1, 0.95), 6, (12, -8, 14, 10), ball=(-8.5, 2.4, 12.5), hl=(7.0, 18.0, 3.4))]
        V['_rip'] = {'ms': [130, 80, 70, 170, 120, 170], 'sim_ms': [200, 130, 110, 170, 160, 240], 'smear': (1, 2), 'hit': 2}
    elif weapon == 'halberd':
        V['guard'] = [KV((-4.8, 20.0, 5.2), (-0.7, 0.68, 0.2), -8, (-8, 10, 14, 16), gl=-8.0, lean=-0.1),
                      KV((-4.8, 22.4, 6.4), (-0.94, 0.27, 0.2), -10, (-12, 12, 18, 20), gl=-9.5, lean=-0.3)]       # the shaft a bar before him
        V['ghit'] = [KV((-4.2, 22.6, 4.2), (-0.94, 0.33, 0.04), -2, (-24, 2, 30, 14), gl=-9.0, lean=-1.8, bob=-0.6, hbob=0.6, lag=1.0),
                     KV((-4.6, 22.2, 5.8), (-0.94, 0.28, 0.16), -8, (-16, 10, 22, 18), gl=-9.4, lean=-0.8)]
        V['parry'] = [KV((-5.4, 22.8, 6.0), (-0.55, 0.8, 0.25), -22, (-10, 14, 16, 22), gl=-8.0, lag=1.0),
                      KV((-7.0, 22.0, 4.0), (-0.85, 0.4, -0.35), -38, (-14, 10, 20, 18), gl=-8.0, lean=-0.6, lag=0.8),
                      KV((-4.6, 21.0, 5.6), (-0.75, 0.62, 0.2), -14, (-10, 12, 16, 18), gl=-8.5)]
        V['broken'] = [KV((-6.4, 25.0, 0.0), (-0.45, 0.6, -0.65), -26, (-24, 6, 34, 20), gl=-7.0, lean=-2.0, hbob=0.8, lag=1.0),
                       KV((-7.4, 18.0, 1.6), (-0.6, -0.3, -0.75), -10, (-10, 18, 36, 34), hl=(8.0, 16.2, 1.4), lean=-1.0, bob=-0.6),
                       KV((-4.2, 20.0, 4.6), (-0.25, 0.75, -0.6), 0, (-8, 10, 20, 22), hl=(7.0, 17.6, 3.4), lean=0.4)]
        kick = lambda i: dict(h=(-5.0, 20.6, 3.6), d=(-0.3, 0.88, -0.36))
        V['riposte'] = [KV((-3.4, 28.4, 0.6), (-0.42, 0.7, -0.58), -20, (4, -8, 10, 8), gl=-6.0, lean=-0.8),                        # raised high
                        KV((-1.6, 27.6, 8.0), (-0.16, 0.8, 0.58), 0, (10, -10, 12, 8), gl=-6.0, lag=1.0),                           # over the top
                        KV((-1.2, 17.6, 9.0), (-0.1, -0.72, 0.68), 8, (24, -18, 22, 10), gl=-6.0, lean=2.6, bob=-1.0, lag=1.0),      # the chop
                        KV((-2.0, 16.6, 8.6), (-0.3, -0.68, 0.66), 14, (24, -18, 26, 12), gl=-6.0, lean=2.8, bob=-1.2),              # wrenched
                        KV((-2.6, 20.6, 8.0), (-0.35, -0.4, 0.85), 8, (14, -10, 16, 10), gl=-6.4, lean=1.4),                        # hauled free
                        KV((-4.2, 20.0, 4.6), (-0.25, 0.75, -0.6), 6, (-2, 6, 12, 13), hl=(7.0, 18.0, 3.4))]
        V['_rip'] = {'ms': [150, 70, 60, 170, 120, 170], 'smear': (1, 2), 'hit': 2}
    else:                                                                       # the javelin, kept in the hand
        V['guard'] = [KV((-5.0, 20.0, 5.0), (0.6, 0.72, 0.36), -8, (-8, 10, 14, 16), hl=(5.6, 18.0, 4.2), lean=-0.1),
                      KV((-4.0, 21.2, 6.0), (0.9, 0.4, 0.14), -10, (-12, 12, 18, 20), gl=7.0, lean=-0.3)]
        V['ghit'] = [KV((-3.2, 20.2, 4.4), (0.92, 0.36, 0.0), -4, (-20, 4, 26, 16), gl=6.8, lean=-1.5, hbob=0.4, lag=1.0),
                     KV((-3.6, 20.8, 5.4), (0.9, 0.4, 0.1), -8, (-14, 10, 20, 18), gl=7.0, lean=-0.6)]
        V['parry'] = [KV((-6.0, 22.6, 5.6), (-0.3, 0.9, 0.3), -22, (-10, 14, 16, 22), hl=(6.0, 18.0, 3.0), lag=1.0),
                      KV((-8.0, 21.6, 3.6), (-0.8, 0.55, 0.2), -38, (-14, 10, 20, 18), hl=(6.6, 17.0, 1.6), lean=-0.6, lag=0.8),
                      KV((-6.0, 20.8, 4.0), (-0.1, 0.9, 0.42), -14, (-10, 12, 16, 18), hl=(5.6, 18.0, 4.0))]
        V['broken'] = [KV((-8.0, 24.4, -0.8), (-0.3, 0.7, -0.65), -26, (-24, 6, 34, 20), hl=(8.6, 21.0, -1.0), lean=-2.0, hbob=0.8, lag=1.0),
                       KV((-8.4, 17.6, 1.2), (-0.5, 0.75, -0.4), -10, (-10, 18, 36, 34), hl=(8.0, 16.2, 1.4), lean=-1.0, bob=-0.6),
                       KV((-7.4, 19.6, 3.0), (-0.12, 0.88, 0.46), 0, (-8, 10, 20, 22), hl=(7.0, 17.6, 3.4), lean=0.4)]
        kick = lambda i: dict(h=(-7.4, 20.6, 2.0), d=(-0.12, 0.88, 0.46))
        V['riposte'] = [KV((-5.6, 26.0, 0.0), (0.0, -0.45, 0.9), -18, (-6, 12, 14, 18), hl=(5.0, 21.0, 5.0), lean=-0.4),             # raised overhand
                        KV((-2.6, 17.0, 7.6), (0.05, -0.55, 0.83), 14, (-30, 40, 16, 58), hl=(4.6, 18.0, 6.0), lean=2.2, lag=1.0),  # driven in
                        KV((-1.8, 15.8, 7.6), (0.05, -0.58, 0.81), 18, (-30, 40, 18, 60), gl=-5.0, lean=2.6, bob=-0.6),            # both hands on it
                        KV((-3.0, 19.4, 6.0), (0.1, -0.35, 0.93), 10, (-22, 30, 16, 40), gl=-5.0, lean=1.6),                      # twisted, drawn
                        KV((-5.0, 23.0, 3.0), (0.0, 0.3, 0.95), -5, (-10, 14, 14, 18), hl=(5.6, 19.0, 4.0), lean=0.4),
                        KV((-7.4, 20.8, 3.0), (-0.12, 0.88, 0.46), 0, (-6, 8, 12, 14), hl=(7.0, 17.8, 3.0))]
        V['_rip'] = {'ms': [130, 60, 150, 90, 100, 150], 'smear': (1,), 'hit': 1}
    g = V['guard'][1]
    V['gwalk'] = [dict(g, walk=w, lean=g.get('lean', 0) + 0.1) for w in (0, 2, 4, 6)]
    # the kneel: from the hold he carries it in (roughly) to where it is planted, by KNEEL_K
    if weapon == 'sword':   R0, P0, gl = ((-7.0, 16.0, 3.0), (-0.2, -0.85, 0.48)), ((-1.2, 19.4, 6.8), (0.02, -1.0, 0.06)), None
    elif weapon == 'flail': R0, P0, gl = ((-7.4, 19.4, 3.2), (-0.87, 0.47, 0.13)), ((-6.0, 16.0, 4.0), (-0.45, -0.75, 0.48)), None
    elif weapon == 'halberd': R0, P0, gl = ((-4.2, 20.0, 4.6), (-0.25, 0.75, -0.6)), ((-2.6, 21.0, 6.6), (-0.06, 1.0, 0.08)), -5.0
    else:                   R0, P0, gl = ((-7.4, 20.8, 3.0), (-0.12, 0.88, 0.46)), ((-2.8, 21.0, 6.6), (-0.04, 1.0, 0.1)), -5.0
    kn = []
    for i in range(9):
        k = KNEEL_K[i]; h = lerp3(R0[0], P0[0], k); d = nrm(list(lerp3(R0[1], P0[1], k)))
        kw = dict(lean=KNEEL_LEAN[i], hbob=KNEEL_HB[i], bob=-0.4 if i == 5 else 0.0)
        if weapon == 'sword' and k > 0.5: kw['gl'] = -1.6                                         # (the left hand over the right on the hilt)
        elif gl is not None and k > 0.5: kw['gl'] = gl
        else: kw['hl'] = lerp3((7.0, 17.8, 3.4), (4.6, 15.2, 5.6), k)                              # (the free hand on his raised knee)
        kn.append(KV(h, d, -4, KNEEL_LEGS[i], **kw))
    V['kneel'] = kn
    V['kick'] = [KV(kick(i)['h'], kick(i)['d'], KICK_YAW[i], KICK_LEGS[i], hl=KICK_HL[i], lean=KICK_LEAN[i], lag=0.8 if i in (1, 2) else 0.3) for i in range(5)]
    return V


_VK = {}
def vkeys(weapon, kind):
    """the keys of a verb ('v:guard'...) for a weapon"""
    if weapon not in _VK: _VK[weapon] = _verb_keys(weapon)
    return _VK[weapon][kind[2:]]


def vspec(weapon, kind):
    """a verb's timing, and which of its frames carry a swing's shine (smear) and the moment of contact (hit)"""
    v = kind[2:]
    if v == 'riposte': return vkeys(weapon, 'v:_rip')
    return {'ms': VERB_MS[v], 'smear': (1,) if v == 'parry' else (), 'hit': 1 if v in ('parry', 'kick') else -1}


# ---------------------------------------------------------------- moving: idle, walk, run, roll
# Legs as (hip angle forward, knee bend) per frame for the left leg; the right leg does the same half a cycle later.
# The walk: contact, down (the weight taken, lowest), passing (highest), up, and the same on the other foot.
WALK_L = [(24, 6), (14, 20), (0, 12), (-14, 8), (-24, 14), (-12, 34), (6, 46), (20, 22)]
WALK_BOB = [0, -1, 0, 0, 0, -1, 0, 0]
# The run: contact, down, push-off, flight (both feet off the ground), and again; leaning into it, the knee driven high in front and the
# heel kicked up behind, the surcoat's hem lifting as he leaves the ground and slapping down as he lands.
RUN_L = [(30, 16), (12, 38), (-26, 10), (-18, 70), (-4, 95), (28, 92), (50, 75), (44, 30)]
RUN_BOB = [0, -1, 0, 0, 0, -1, 0, 0]
RUN_AIR = [0, 0, 0.6, 1.8, 0, 0, 0.6, 1.8]
RUN_FLUT = [0, 0.3, 0, -0.9, 0, 0.3, 0, -0.9]
# The idle: he breathes, sinking a pixel and rising, the helm a frame behind.
IDLE_BOB, IDLE_HBOB = [0, 0, -1, -1, -1, 0], [0, 0, 0, -1, -1, -1]
# The dodge roll: a dive, tucked into a ball and tumbling once forward about his own left-right axis, landing in a crouch and rising.
ROLL_PHI = [16, 80, 150, 220, 290, 345, 360]
ROLL_LEGS = [((40, 90), (28, 78)), ((95, 150), (95, 150)), ((95, 150), (95, 150)), ((95, 150), (95, 150)), ((95, 150), (95, 150)),
             ((55, 112), (34, 86)), ((14, 42), (4, 30))]
ROLL_LEAN = [3.0, 4.0, 4.0, 4.0, 4.0, 2.4, 0.8]
ROLL_HEAD = [-0.5, -2.0, -2.0, -2.0, -2.0, -1.0, 0]
ROLL_TUCK = ((-3.4, 11.6, 5.8), (3.4, 11.6, 5.8))                               # arms hugging the knees
ROLL_HANDS = [((-4.6, 15.6, 6.6), (4.6, 15.6, 6.6)), ROLL_TUCK, ROLL_TUCK, ROLL_TUCK, ROLL_TUCK, ((-5.6, 9.8, 5.8), (5.6, 9.8, 5.8)), None]
ROLL_DIR = {'sword': (-0.25, -0.3, -0.92), 'flail': (-0.3, 0.2, -0.93), 'halberd': (-0.1, -0.25, -0.96), 'spear': (-0.1, -0.2, -0.97)}
ROLL_MS = [70, 55, 50, 50, 50, 60, 100]
# The looping moves are keyed on their original frames (idle 6, walk 8, run 8) and drawn with an in-between after each key (SUB),
# so they play twice as smoothly at the same speed. A frame index i shows phase i / SUB of the keys.
SUB = {'idle': 2, 'walk': 2, 'run': 2}
NFRAMES = {'idle': 6 * 2, 'walk': 8 * 2, 'run': 8 * 2, 'roll': 7, 'attack': 6}
KIND_MS = {'idle': [90] * 12, 'walk': [50] * 16, 'run': [35] * 16, 'roll': ROLL_MS}
NFRAMES.update({'v:' + _v: _n for _v, _n in VERB_N.items()})       # (the verbs: see VERBS)


def tab(T, p, n):
    """a keyed table read at a fractional phase p (looping over n keys): the in-between of the keys either side"""
    i0 = int(math.floor(p)) % n; i1 = (i0 + 1) % n; f = p - math.floor(p)
    a, b = T[i0], T[i1]
    if isinstance(a, (tuple, list)): return tuple(x + (y - x) * f for x, y in zip(a, b))
    return a + (b - a) * f


def lerp3(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# The sword at rest and on the move is never held rigid: the hand goes with the arm, and the blade, hanging loose in the grip, follows the
# hand a frame late, like a pendulum. Per frame: (out, up, forward) for the hand in his measurements, and (heading, pitch) in degrees added
# to the guard of the direction he faces (heading: more out to his right; pitch: point further down).
def sword_sway(kind, phase):
    """the sword at rest is held upright, the hand going with the arm. Per frame: (out, up, forward) for the hand, and how far the blade
    leans from upright toward his middle (or forward, seen side on), in steps of about 18 degrees on screen: 0 upright, 1 one step.
    It never leans out to his side."""
    if kind == 'walk':                                       # the arm swings with the stride; the blade dips forward a frame behind
        w = 2 * math.pi * phase / 8; s, l = math.cos(w), math.cos(w - 2 * math.pi / 8)
        return (0.0, 0.4 * s * s, 1.8 * s), 0.3 + 0.3 * l
    if kind == 'run':                                        # pumped: the blade tips forward as the arm drives forward, back upright
        w = 2 * math.pi * phase / 8; s, l = math.cos(w), math.cos(w - 2 * math.pi / 8)
        return (0.2 * s, 0.8 * s, 2.2 * s), 0.4 + 0.4 * l
    if kind == 'idle':                                       # breathing: it tips a step as he lets his breath out, a beat behind
        return (0.0, 0.0, tab((0.0, 0.3, 0.5, 0.3, 0.0, -0.2), phase, 6)), tab((0.0, 0.0, 0.15, 0.55, 0.55, 0.15), phase, 6)
    return (0.0, 0.0, 0.0), 0.0


def carry(weapon, up, bob, swing, mode='walk'):
    """the idle, walking and running hold of each weapon: main hand, axis (local, before the body's twist), and the free hand"""
    lift = lambda p: (p[0], p[1] + up + bob, p[2])
    if mode == 'run':                                       # arms pumping: the free arm swings hard and bent, the weapon arm against it
        t = (1 - swing) / 2                                 # 0: the free arm back, 1: forward
        hl = lift(lerp3((6.8, 13.6, -2.4), (4.8, 17.8, 5.4), t))
        if BOOK: return lift((-3.1, 19.0, 7.8)), LOW, lift((3.1, 19.0, 7.8))
        if weapon == 'sword': return lift((-7.6, 15.0, 3.0)), LOW, hl                                                    # carried low by his side (swayed in pose)
        if weapon == 'flail': return lift(lerp3((-7.2, 17.4, 4.2), (-7.6, 16.4, 1.6), t)), (-0.87, 0.47, 0.13), hl
        if weapon == 'spear': return lift((-7.4, 20.6, 3.0 + 0.8 * swing)), JAV_REST, hl                                 # carried upright, as at rest
        h = lift(ck((-3.6, 21.6, 4.2))); aim = lift(ck((-6.0, 29.6, -1.0)))                                             # the halberd shouldered
        return h, nrm(sub(list(aim), list(h))), hl
    hl = lift(ck((7.0, 17.8, 3.6 - 2.6 * swing), 'L'))                                 # the free hand by his hip, a little forward, ready
    if BOOK:                                                    # both hands out in front of his chest, palms up under an open book
        k = 0.25 * swing
        return lift((-3.1, 19.2, 7.6 + k)), LOW, lift((3.1, 19.2, 7.6 - k))
    if weapon == 'sword':
        h_ = lift((-7.6, 15.2, 2.6))                                                                         # the fist low at his side, the elbow a little bent
        return h_, LOW, hl
    if weapon == 'flail':                                       # the handle forward and up, the chain and ball hanging from it
        return lift(ck((-7.6, 19.6, 3.0 + 1.2 * swing))), (-0.87, 0.47 + 0.05 * swing, 0.13), hl
    if weapon == 'halberd':                                     # resting on the right shoulder: the hand in front of his chest, the head
        h = lift(ck((-3.6, 21.6, 4.2 + 0.8 * swing)))           # up and back over the shoulder
        aim = lift(ck((-6.0, 29.6, -1.0)))
        return h, nrm(sub(list(aim), list(h))), hl
    if weapon == 'spear':                                       # poised to throw: turned side-on to the mark, the arm cocked back with the
        if SAME_HOLD:                                           # one hold from every side: upright in his fist by the right shoulder, the point
            return lift((-7.4, 20.8, 3.0 + 0.6 * swing)), JAV_REST, hl   # up and a little forward (pointed at the mark it shrank to a stub seen from in front)
        aim = lift((7.6, 21.4, 6.6)) if mode == 'idle' else hl  # fist up behind the helm, the javelin pointing forward and well up, the left
        return lift((-8.4, 25.0, -3.2 + 0.6 * swing)), JAV_POISE, aim   # arm out at the mark (swinging free as he walks)


_CARRY = {}
def carry_turn(weapon, theta, cheat):
    """how far to turn a shouldered polearm about the vertical, from this side, so it shows at a good length instead of pointing at us:
    the smallest turn that keeps 62% of its length on screen (as a sprite artist angles it per direction)"""
    key = (weapon, round(theta, 4))
    if key in _CARRY: return _CARRY[key]
    V = View(theta); d = pose(0, 'idle', cheat, weapon)['wdir']; res = 0.0
    for k in range(0, 91, 3):
        done = False
        for sg in (1, -1):
            a = V.w(roty(d, math.radians(k * sg))); sx, sy = a[0], -a[1] + 0.5 * a[2]
            if math.hypot(sx, sy) >= 0.62: res = math.radians(k * sg); done = True; break
        if done: break
    _CARRY[key] = res
    return res




def read_ok(c, theta, want, keep_long=0.6, diag=False, fwd=None, side=0, vis=None):
    a = View(theta).w(c); sx, sy = a[0], -a[1] + 0.5 * a[2]; L = math.hypot(sx, sy)
    if L < keep_long: return False
    if vis is not None and vis(c) < 0.6: return False                   # most of it hidden behind him: it would read as no weapon at all
    if diag and abs(sx) / L < 0.45: return False                       # not upright, not hanging: a diagonal
    if fwd is not None and (sx * fwd[0] + sy * fwd[1]) / L < 0.3: return False   # pointing the way he faces, as he sees it on screen
    if side and sx * side < 0.2 * L: return False                       # toward the side of the screen he faces
    return want == 0 or (-sy / L) * want >= 0.25


def facing_screen(theta, yaw=0.0):
    """the way he faces, as a unit direction on screen"""
    a = View(theta).w(roty([0, 0, 1], yaw)); x, y = a[0], -a[1] + 0.5 * a[2]; L = math.hypot(x, y) or 1.0
    return (x / L, y / L)


def readable(d, theta, keep_long=0.6, level=0.15, diag=False, fwd=None, side=0, want=None, vis=None):
    """the weapon as a sprite artist would angle it for this view. This view's projection can draw a blade that points down and away
    from us as pointing up (and the other way round), or shrink one that points at us to a stub. Then it is turned about the vertical
    the least it takes, and failing that steepened, until it reads the way it really points and shows most of its length."""
    if want is None: want = 0 if fwd is not None else -1 if d[1] < -level else 1 if d[1] > level else 0   # (pointing forward comes first)
    ok = lambda c: read_ok(c, theta, want, keep_long, diag, fwd, side, vis)
    if ok(d): return d
    hz = math.hypot(d[0], d[2]) or 1e-6; pitch = math.atan2(d[1], hz); head = math.atan2(d[0], d[2])
    best = None
    steps = [(dp, (want or 0)) for dp in (0, 8, 16, 24, 32)] if want else [(0, 0)] + [(dp, sg_) for dp in (8, 16, 24, 32, 40) for sg_ in (-1, 1)]
    for dp, sgp in steps:                                                    # steeper toward where it points; a level one, either way
        p2 = pitch + math.radians(dp) * sgp
        for k in range(0, 121, 3):
            for sg in ((1, -1) if k else (1,)):
                h2 = head + math.radians(k * sg)
                c = [math.sin(h2) * math.cos(p2), math.sin(p2), math.cos(h2) * math.cos(p2)]
                if ok(c):
                    cost = k + 2.0 * dp
                    if best is None or cost < best[0]: best = (cost, c)
                    break
            if best is not None and best[0] <= k: break
    return best[1] if best else d


def _pen(body, pts, m):
    """how deep points sink into the body (0 when all are clear)"""
    return sum(max(0.0, 1.0 - body(q, m)) ** 2 for q in pts) if body else 0.0


def grip_arm(S, Hd, d, upper, fore, pole, body=None, back=None):
    """the arm for a weapon held in the standard grip: the forearm leaves the weapon's axis at GRIP, turned about the axis to where the
    elbow reaches the shoulder, stays out of his body and sits nearest its natural side; the hand gives way a little if it must, the
    grip never"""
    a = [1, 0, 0] if abs(d[0]) < 0.9 else [0, 1, 0]
    u = nrm(cross(d, a)); w = cross(d, u)
    mid = scl(add(S, Hd), 0.5); best = None
    for i in range(144):
        ps = i / 144 * 2 * math.pi
        n = add(scl(u, math.cos(ps)), scl(w, math.sin(ps)))
        f = add(scl(d, math.cos(GRIP)), scl(n, math.sin(GRIP)))                     # elbow to hand
        E = sub(Hd, scl(f, fore))
        E2 = add(S, scl(nrm(sub(E, S)), upper)); H2 = add(E2, scl(f, fore))           # where the arm really puts the hand
        cost = 8 * dot(sub(H2, Hd), sub(H2, Hd)) - 1.5 * dot(nrm(sub(E, mid)), pole)
        cost += 60 * (_pen(body, [E2, add(E2, scl(f, fore * 0.5)), add(S, scl(sub(E2, S), 0.7))], 1.1) + _pen(body, [H2], 0.8))
        if back: cost += back(E2)
        if best is None or cost < best[0]: best = (cost, f, E)
    _, f, E = best
    E = add(S, scl(nrm(sub(E, S)), upper))
    return E, add(E, scl(f, fore))


def ik_clear(S, Hd, upper, fore, pole, body, back=None):
    """two-bone reach as ik(), the elbow turned about the shoulder-hand line, if it must, until the arm stays out of his body"""
    ax = nrm(sub(Hd, S)); best = None
    for k in range(12):
        an = (k if k <= 6 else k - 12) * math.radians(30)
        pr = add(add(scl(pole, math.cos(an)), scl(cross(ax, pole), math.sin(an))), scl(ax, dot(ax, pole) * (1 - math.cos(an))))
        E, H = ik(S, Hd, upper, fore, pr)
        cost = 60 * _pen(body, [E, scl(add(E, H), 0.5), add(S, scl(sub(E, S), 0.7))], 1.1) + 0.3 * abs(an) + (back(E) if back else 0)
        if best is None or cost < best[0]: best = (cost, E, H)
    return best[1], best[2]


BOOK = bool(os.environ.get('KNIGHT_BOOK'))      # render the book-holding knight: both hands out at the chest, empty; the sword put away
SAME_HOLD = True      # the rest holds (idle, walk, run) and the whole flail attack are one pose in 3D, seen from eight sides: no per-view turning


def pose(phase, kind, cheat=0.0, weapon='sword', theta=None, nudge=None):
    """joints and the weapon in local coordinates for one frame. kind: 'idle' (6 frames), 'walk' (8), 'run' (8), 'roll' (7), 'attack' (6)"""
    WK = WEAPON_KEYS[weapon]
    J = {}
    VK = kind.startswith('v:')
    if SAME_HOLD and (kind in ('idle', 'walk', 'run') or weapon == 'flail'): theta = None      # (theta only ever turned the weapon for the view)
    hipy = HIP_Y
    swing = 0.0; bob = hbob = 0
    lean = air = drag = flut = 0.0; roll = 0.0
    if kind == 'walk':
        (aL, bL), (aR, bR) = tab(WALK_L, phase, 8), tab(WALK_L, phase + 4, 8)
        swing = math.cos(2 * math.pi * phase / 8); yaw = math.radians(5 * swing); lag = 0
        bob = hbob = tab(WALK_BOB, phase, 8); lean = 0.5; drag = -0.7; flut = 0.3 * bob
    elif kind == 'run':
        (aL, bL), (aR, bR) = tab(RUN_L, phase, 8), tab(RUN_L, phase + 4, 8)
        swing = math.cos(2 * math.pi * phase / 8); yaw = math.radians(8 * swing); lag = 0
        bob = hbob = tab(RUN_BOB, phase, 8); air = tab(RUN_AIR, phase, 8); lean = 2.2; drag = -1.9; flut = tab(RUN_FLUT, phase, 8)
    elif kind == 'roll':
        (aL, bL), (aR, bR) = ROLL_LEGS[phase]; yaw = 0.0; lag = 0
        roll = math.radians(ROLL_PHI[phase]) % (2 * math.pi); lean = ROLL_LEAN[phase]; hbob = ROLL_HEAD[phase]
    elif kind == 'attack':
        key = WK['attack'][phase]; aL, aR, bL, bR = key['legs']; yaw = math.radians(key['yaw']); lag = (0.3, -0.6, 0.4, 1.0, 0.6, 0.2)[phase]
    elif VK:                                                                    # a verb: keyed as an attack is, with a lean, a crouch, the walk's legs
        key = vkeys(weapon, kind)[int(round(phase))]; aL, aR, bL, bR = key['legs']; yaw = math.radians(key['yaw']); lag = key.get('lag', 0.3)
        lean = key.get('lean', 0.0); bob = key.get('bob', 0.0); hbob = key.get('hbob', 0.0) + bob
        if key.get('walk') is not None:                                         # edging along behind the guard: short steps, the knees soft
            w_ = key['walk']; (aL, bL), (aR, bR) = tab(WALK_L, w_, 8), tab(WALK_L, w_ + 4, 8)
            aL, aR = aL * 0.6 - 4, aR * 0.6 + 4; bL, bR = bL * 0.8 + 10, bR * 0.8 + 10; bob += tab(WALK_BOB, w_, 8); hbob = bob
    else:
        # the idle most action games use: a ready stance, feet apart and staggered (the weapon side forward), knees soft. It breathes in
        # whole pixels: the body sinks one pixel, then the head follows a frame later.
        aL, aR, bL, bR = WK.get('stance', (-7, 9, 13, 15))
        yaw = math.radians(WK.get('stance_yaw', 9)); lag = 0
        bob, hbob = tab(IDLE_BOB, phase, 6), tab(IDLE_HBOB, phase, 6)
        swing = 0.12 * math.sin(2 * math.pi * phase / 6)          # the weapon and the free hand drift a little with each breath
    yaw += cheat
    for side, a, b in (('L', aL, bL), ('R', aR, bR)):
        sx = 2.7 if side == 'L' else -2.7
        hip = v(sx, hipy, 0)
        ar, br = math.radians(a), math.radians(a - b)
        out = (0.85 if kind == 'idle' else 1.0 if kind == 'roll' else 0.45) * (1 if side == 'L' else -1)
        knee = add(hip, [out, -LEG_T * math.cos(ar), LEG_T * math.sin(ar)])
        ank = add(knee, [out, -LEG_S * math.cos(br), LEG_S * math.sin(br)])
        toe = add(ank, [1.1 * (1 if side == 'L' else -1), -1.0 + 0.8 * math.sin(math.radians(max(0, -a + b * 0.3))), 2.8])
        J['hip' + side], J['knee' + side], J['ank' + side], J['toe' + side] = hip, knee, ank, toe
    low = min(J['ankL'][1], J['ankR'][1]) - 2.0
    for k in list(J): J[k] = add(J[k], [0, -low + air, 0])
    up = -low + air
    pel = v(0, hipy + up, 0)
    J['pelvis'] = pel
    U = lambda p, wgt=1.0: roty(p, yaw * wgt, pel)
    J['chest'] = U(v(0, CHEST_Y + up + bob - 0.2 * lean, 0.4 + 0.6 * lean), 0.8)     # leaning into a run (or a roll) carries the upper
    J['neck'] = U(v(0, NECK_Y + up + hbob - 0.3 * lean, 0.6 + 1.0 * lean))         # body forward, the head most
    J['head'] = U(v(0, HEAD_Y + up + hbob - 0.4 * lean, 0.8 + 1.2 * lean))
    shR, shL = U(v(-SH_X, SH_Y + up + bob - 0.25 * lean, -0.3 + 0.7 * lean)), U(v(SH_X, SH_Y + up + bob - 0.25 * lean, -0.3 + 0.7 * lean))
    J['shR'], J['shL'] = shR, shL
    gl = None; ball = None
    if kind == 'attack' or VK:
        key = WK['attack'][phase] if not VK else vkeys(weapon, kind)[int(round(phase))]
        hb_ = bob if VK else 0.0                                                # (a verb's crouch takes the hands down with him)
        hr = U(v(key['h'][0], key['h'][1] + up + hb_, key['h'][2])); d = nrm(list(key['d']) if key.get('dworld') else roty(list(key['d']), yaw))
        gl = key.get('gl'); hlk = key.get('hl')
        hl = U(v(hlk[0], hlk[1] + up + hb_, hlk[2])) if hlk else None
        if 'ball' in key: ball = U(v(key['ball'][0], key['ball'][1] + up, key['ball'][2]))
        if VK: pass
        elif weapon == 'sword' and phase == 5 and theta is not None:              # the recovery settles toward the guard of this direction
            d = nrm(add(scl(d, 0.6), scl(roty([0.3, -0.92, 0.2], yaw), 0.4)))               # (point down, turning in)
        if weapon == 'halberd' and phase in (0, 5) and theta is not None:   # ...and the polearms toward their shouldered angle
            d = roty(d, carry_turn(weapon, theta, cheat) * (0.5 if phase == 0 else 0.8))
    elif kind == 'roll' and ROLL_HANDS[phase] is not None:                          # tucked: arms round the knees, the weapon held close
        a_, b_ = ROLL_HANDS[phase]
        hr = U(v(a_[0], a_[1] + up, a_[2])); hl = U(v(b_[0], b_[1] + up, b_[2])); d = nrm(list(ROLL_DIR[weapon]))
    else:
        h, dl, hlk = carry(weapon, up, bob, swing, 'idle' if kind in ('idle', 'roll') else kind)
        lz = 0.6 * lean
        hr = U(v(h[0], h[1], h[2] + lz)); d = nrm(list(dl) if weapon == 'spear' else roty(list(dl), yaw)); hl = U(v(hlk[0], hlk[1], hlk[2] + lz))
        if weapon == 'sword' and not BOOK:                               # the sword at rest hangs from his fist (see rest_dir)
            (ox, oy, oz), u = sword_sway(kind, phase)
            hr = U(v(h[0] + ox, h[1] + oy, h[2] + lz + oz))                   # his arm down by his side
            d = roty(list(REST_DOWN), yaw); J['rest'] = True
        if weapon == 'halberd' and theta is not None: d = roty(d, carry_turn(weapon, theta, cheat))
    # his body, as two ellipsoids (the barrel chest with its surcoat, the hips): hands, arms and weapons are kept out of it
    VOL = [(J['chest'], (5.1, 4.6, 4.8)), (v(0, HIP_Y + 0.2 + up, 0.0), (4.6, 3.0, 4.4)), (J['head'], (3.8 * HELM_W, 3.2 * HELM_H, 4.1 * HELM_W))]
    def body(p, m):
        best = 9.0
        for c, r in VOL:
            q = roty(sub(p, c), -yaw)
            best = min(best, math.sqrt((q[0] / (r[0] + m)) ** 2 + (q[1] / (r[1] + m)) ** 2 + (q[2] / (r[2] + m)) ** 2))
        return best
    def pushout(p, m):
        for c, r in VOL:
            q = roty(sub(p, c), -yaw); n = math.sqrt((q[0] / (r[0] + m)) ** 2 + (q[1] / (r[1] + m)) ** 2 + (q[2] / (r[2] + m)) ** 2)
            if n < 1: p = add(c, roty(scl(q, 1.0 / max(n, 1e-3)), yaw))
        return p
    def clear(h, dd, t0, t1):                                   # turn a weapon the least it takes to keep it out of his body
        ts_ = [t0 + (t1 - t0) * i / 8 for i in range(9)]
        hits = lambda x: _pen(body, [add(h, scl(x, t)) for t in ts_], 0.4)
        if hits(dd) == 0: return dd
        a = [1, 0, 0] if abs(dd[0]) < 0.9 else [0, 1, 0]; u = nrm(cross(dd, a)); w = cross(dd, u)
        outw = nrm(sub(h, J['chest'])); best = (hits(dd), dd)
        for ang in range(5, 80, 5):
            cands = []
            for k in range(16):
                n = add(scl(u, math.cos(k * math.pi / 8)), scl(w, math.sin(k * math.pi / 8)))
                c = nrm(add(scl(dd, math.cos(math.radians(ang))), scl(n, math.sin(math.radians(ang)))))
                hc = hits(c)
                if hc < best[0] and rok(c): best = (hc, c)
                if hc == 0 and rok(c): cands.append((-dot(n, outw), c))
            if cands: return min(cands)[1]
        return best[1]
    if nudge is not None: hr = add(hr, nudge); hl = add(hl, nudge) if (hl is not None and ((kind == 'attack' and 'gl' in WK['attack'][phase]) or (VK and 'gl' in vkeys(weapon, kind)[int(round(phase))]))) else hl
    rdo = theta is not None and kind != 'roll' and not (kind in ('idle', 'walk', 'run') and weapon == 'sword')   # (the sword's rest hold: rest_hold)
    lev = 0.32 if weapon == 'spear' else 0.15
    poised = weapon == 'spear' and not VK and (kind != 'attack' or phase in (0, 5))
    want0 = -1 if d[1] < -lev else 1 if d[1] > lev else 0
    # a javelin in hand (or just thrown) shows its point raised, up on screen, and out toward the side he faces: pointed at the camera it
    # would hide its head behind his fist and read as held backwards
    side = 0
    if weapon == 'spear' and theta is not None and not VK:
        want0 = 1; fx_ = facing_screen(theta)[0]; side = (1 if fx_ > 0 else -1) if abs(fx_) > 0.3 else 0
    # in a swing the blade must show: seen from behind, a blade swept round in front of him is lost behind his back, leaving only the smear
    vis = None
    if theta is not None and (kind == 'attack' or VK) and weapon in ('sword', 'halberd'):
        cam = [-math.sin(theta), 0.5, math.cos(theta)]                 # toward the camera, along which the screen point stays put
        reach0 = {'sword': SWORD_REACH, 'halberd': WSPEC['halberd']['reach']}[weapon]
        J['body'] = body; solid = solid_of(J)
        vis = lambda c, h0=hr: shown(solid, theta, h0, c, reach0)
    rok = (lambda c: read_ok(c, theta, want0, 0.6, poised, None, side, vis)) if rdo else (lambda c: True)
    if rdo: d = readable(d, theta, 0.6, lev, poised, None, side, want0, vis)
    hr = pushout(hr, 1.0)
    if hl is not None: hl = pushout(hl, 1.0)
    reach_ = {'sword': SWORD_REACH, 'flail': FLAIL_TIP, 'halberd': WSPEC['halberd']['reach'], 'spear': WSPEC['spear']['reach']}[weapon]
    if weapon in ('sword', 'flail') and not J.get('rest'):
        d = clear(hr, d, 3.0, reach_)
    elif kind == 'attack' or VK:
        d = clear(hr, d, (gl if (gl or 0) < 0 else 4.0) + 2.0 if (gl or 0) <= 0 else 3.0, reach_)
    poleR, poleL = roty([-1, -0.45, -0.35], yaw), roty([1, -0.45, -0.35], yaw)
    zback = {'run': -3.6, 'roll': -9.0}.get(kind, -1.2)          # (an arm pumping back in a run may go further)
    def back(E):                                                # an elbow folding round behind his back looks broken: avoid it
        z = roty(sub(E, pel), -yaw)[2]
        return 4.0 * max(0.0, zback - z) ** 2
    if weapon in ('sword', 'flail'):
        # one hand, the standard grip: the arm fits the weapon. If no arm fits without passing through him, the weapon tilts a little
        # (the least that works), never the grip.
        def armpen(E, H):
            return _pen(body, [E, scl(add(E, H), 0.5), add(shR, scl(sub(E, shR), 0.7))], 1.1) + _pen(body, [H], 0.8)
        if J.get('rest'):                                                  # at rest: the arm first, the blade hung from its fist
            E, H = ik(shR, hr, UPPER, FORE, poleR); d = rest_dir(E, H, yaw, theta)
        else: E, H = ik_clear(shR, hr, UPPER, FORE, poleR, body, back)     # a natural elbow, always: the weapon sits in the fist as it is
        best = (armpen(E, H), 0, E, H, d)
        if best[0] > 0.004 and not J.get('rest'):
            a = [1, 0, 0] if abs(d[0]) < 0.9 else [0, 1, 0]; u = nrm(cross(d, a)); w = cross(d, u)
            for ang in (8, 16, 24):
                for k in range(8):
                    n = add(scl(u, math.cos(k * math.pi / 4)), scl(w, math.sin(k * math.pi / 4)))
                    dd = nrm(add(scl(d, math.cos(math.radians(ang))), scl(n, math.sin(math.radians(ang)))))
                    if _pen(body, [add(hr, scl(dd, t)) for t in (4, 8, 12, 16)], 0.4) > 0 or not rok(dd): continue
                    E2, H2 = ik_clear(shR, hr, UPPER, FORE, poleR, body, back); pp = armpen(E2, H2)
                    if pp + 0.002 * ang < best[0] + 0.002 * best[1]: best = (pp, ang, E2, H2, dd)
                if best[0] <= 0.004: break
        _, _, J['elR'], J['handR'], d = best
    else:
        J['elR'], J['handR'] = ik_clear(shR, hr, UPPER, FORE, poleR, body, back)
    if gl is not None:                                                             # the other hand on the shaft, as near 'gl' as it reaches
        for gg in sorted([gl + k * 0.5 for k in range(-16, 17)], key=lambda g: abs(g - gl)):
            tL = add(J['handR'], scl(d, gg))
            if norm(sub(tL, shL)) <= UPPER + FORE - 0.15: break
        J['elL'], J['handL'] = ik_clear(shL, tL, UPPER, FORE, poleL, body, back); J['gl'] = gg
    else:
        J['elL'], J['handL'] = ik_clear(shL, hl, UPPER, FORE, poleL, body, back); J['gl'] = None
    J['grip'], J['wdir'] = J['handR'], d
    J['sword'] = d                                                                 # (the old name)
    J['wedge'] = nrm(scl(cross(d, roty([1, 0, 0], yaw)), -1))                      # the side a blade's edge faces (the halberd's axe)
    J['ballkey'] = ball
    J['body'] = body
    J['yaw'] = yaw; J['cheat'] = cheat; J['bob'] = bob; J['swing'] = swing; J['up'] = up; J['lag'] = lag; J['U'] = U; J['weapon'] = weapon
    J['lean'] = lean; J['drag'] = drag; J['flut'] = flut; J['roll'] = roll
    J['fine'] = bool(J.get('rest'))                                # (the rest hold: fine angles, one length)
    J['fineang'] = SAME_HOLD and kind in ('idle', 'walk', 'run')    # every rest hold steps through the fine angles, so a few degrees of sway never flips it
    if kind == 'roll':
        # the ball he makes turns about its middle; it rests on the ground: everything is lifted so its lowest point just touches
        pts = ('hipL', 'hipR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'toeL', 'toeR', 'pelvis', 'chest', 'neck', 'head', 'shR', 'shL', 'elR', 'elL', 'handR', 'handL')
        c = [0.0, sum(J[k][1] for k in ('pelvis', 'chest', 'kneeL', 'kneeR', 'head')) / 5, sum(J[k][2] for k in ('pelvis', 'chest', 'kneeL', 'kneeR', 'head')) / 5]
        rad = {'head': 4.6, 'chest': 4.4, 'pelvis': 3.4}
        lowy = min(rotx(J[k], roll, c)[1] - rad.get(k, 2.0) for k in pts)
        sh = 0.6 - lowy
        for k in pts + ('grip',): J[k] = add(J[k], [0, sh, 0])
        if J.get('ballkey') is not None: J['ballkey'] = add(J['ballkey'], [0, sh, 0])
        J['up'] = up + sh; J['rollc'] = add(c, [0, sh, 0])
    return J


# ---------------------------------------------------------------- the flail's chain, simulated
FLAIL_N, FLAIL_LEN, FLAIL_R, FLAIL_TIP = 6, 8.4, 2.2, 6.0
# the morningstar's head: an iron ball lit from the upper left, eight spikes with bright points, in two turns (spikes square, and turned
# half a step) swapped while it spins. H shine, A lit iron, a iron, s shade, d deep shade, T a spike's point, t a spike.
def _mace_art(turn):
    g = [['.'] * 11 for _ in range(11)]
    for y in range(11):
        for x in range(11):
            u, w_ = (x - 5) / 3.1, (y - 5) / 3.1
            if u * u + w_ * w_ <= 1.0:
                lam = -0.55 * u - 0.65 * w_ + 0.35 * (1 - u * u - w_ * w_)
                g[y][x] = 'H' if lam > 0.72 else 'A' if lam > 0.28 else 'a' if lam > -0.2 else 's' if lam > -0.55 else 'd'
    for k in range(8):                                                      # short studs; the ones toward the light catch it
        an = math.radians(k * 45 + turn)
        lit = -math.cos(an) * 0.55 - math.sin(an) * 0.65 > 0.15
        for rr, ch in ((3.9, 'T' if lit else 't'), (4.8, 'T' if lit else 's')):
            x_, y_ = int(round(5 + math.cos(an) * rr)), int(round(5 + math.sin(an) * rr))
            if g[y_][x_] == '.': g[y_][x_] = ch
    return [''.join(r) for r in g]
MACE_ART = [[                                                            # drawn by hand: a round iron head, studs all round
    ".....T.....",
    ".....t.....",
    "..T.aAa.t..",
    "...aAHAa...",
    "..aAHAaas..",
    "TtaAAaasstT",
    "..aAaaass..",
    "...aassd...",
    "..s.sdd.s..",
    ".....s.....",
    ".....d....."]] * 2
MACE_COL = None   # set once the colours exist          # links, chain length, ball radius, grip to the ring
_FSIM = {}
MACE_COL = {'H': BLADE[5], 'A': STEEL[3], 'a': IRON6[3], 's': IRON6[2], 'd': IRON6[1], 'T': STEEL[4], 't': STEEL[2]}


def _cr(p0, p1, p2, p3, t):
    """Catmull-Rom between p1 and p2"""
    t2, t3 = t * t, t * t * t
    return [0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3) for i in range(3)]


def flail_sim(kind, cheat, theta=None):
    """the chain and ball for every frame of an animation: Verlet points hanging from the ring at the head of the handle, which follows
    the keyed hand through time; gravity, a heavy ball, the ground, his body in the way, and in the attack a pull toward where the ball is
    meant to fly. Loops are run until they settle. Returns, per frame, the points (ring first, ball last) and the ball's path since the
    last frame."""
    key = (kind, round(cheat, 3), None if theta is None else round(theta, 4))
    if key in _FSIM: return _FSIM[key]
    nf = NFRAMES[kind]
    atk = kind == 'attack' or kind.startswith('v:')                                  # (a verb runs once from the rest, as the attack does)
    ms = WEAPON_KEYS['flail']['sim_ms'] if kind == 'attack' else (lambda S_: S_.get('sim_ms', S_['ms']))(vspec('flail', kind)) if atk else KIND_MS[kind]
    poses = [pose(i / SUB[kind] if kind in SUB else i, kind, cheat, 'flail', theta) for i in range(nf)]
    anc = [add(p_['grip'], scl(p_['wdir'], FLAIL_TIP)) for p_ in poses]
    anc = [rotx(a_, p_['roll'], p_['rollc']) if p_.get('roll') else a_ for a_, p_ in zip(anc, poses)]   # rolling: the handle turns with him
    tgt = [p_['ballkey'] for p_ in poses]
    if atk:
        rest = flail_sim('idle', cheat, theta)
        i0 = pose(0, 'idle', cheat, 'flail', theta); a_1 = add(i0['grip'], scl(i0['wdir'], FLAIL_TIP))
        seq = [a_1] + anc; tseq = [None] + tgt; times = [0]
        for m in ms: times.append(times[-1] + m)
        pts = [list(q) for q in rest[0]['pts']]
        loops = 1
    else:
        seq = anc + [anc[0]]; tseq = tgt + [tgt[0]]; times = [0]
        for m in ms: times.append(times[-1] + m)
        pts = [add(anc[0], [0, -FLAIL_LEN * i / FLAIL_N, 0.4 * i]) for i in range(FLAIL_N + 1)]
        loops = 6
    prev = [list(q) for q in pts]
    seg = FLAIL_LEN / FLAIL_N
    inv = [0.0] + [1.0] * (FLAIL_N - 1) + [0.22]                                     # the ring is held; the ball is heavy
    G = -218.0                                                                       # units/s^2 (a unit is about 4.5 cm)
    dt = 0.001
    out = [None] * nf
    pel = poses[0]['pelvis']
    def anchor_at(tm):
        for j in range(len(times) - 1):
            if times[j] <= tm <= times[j + 1]:
                t = (tm - times[j]) / max(1e-6, times[j + 1] - times[j])
                if atk:
                    p0 = seq[max(0, j - 1)]; p3 = seq[min(len(seq) - 1, j + 2)]
                else:
                    n = len(anc); p0 = anc[(j - 1) % n]; p3 = anc[(j + 2) % n]
                tg = None
                if tseq[j + 1] is not None:
                    tg = tseq[j + 1] if tseq[j] is None else [tseq[j][k] + (tseq[j + 1][k] - tseq[j][k]) * t for k in range(3)]
                return _cr(p0, seq[j], seq[j + 1], p3, t), tg
        return seq[-1], tseq[-1]
    path = []
    for lp in range(loops):
        tm = 0.0; fi = 1 if atk else 0
        while tm <= times[-1] + 1e-9:
            a, tg = anchor_at(tm)
            pts[0] = a
            for i in range(1, FLAIL_N + 1):                                          # Verlet: gravity, damping, the pull toward the target
                vel = sub(pts[i], prev[i]); acc = [0, G, 0]
                if i == FLAIL_N and tg is not None:
                    acc = add(acc, scl(sub(tg, pts[i]), 1500.0)); vel = scl(vel, 0.985)
                nxt = add(add(pts[i], scl(vel, 0.997)), scl(acc, dt * dt))
                prev[i] = pts[i]; pts[i] = nxt
            for _ in range(10):                                                      # the links keep their length
                for i in range(FLAIL_N):
                    a_, b_ = pts[i], pts[i + 1]; dd = sub(b_, a_); L = norm(dd) or 1e-6
                    wa, wb = inv[i], inv[i + 1]; c = (L - seg) / L / max(1e-6, wa + wb)
                    pts[i] = add(a_, scl(dd, wa * c)); pts[i + 1] = sub(b_, scl(dd, wb * c))
                for i in range(1, FLAIL_N + 1):                                      # the ground and his body
                    r = FLAIL_R if i == FLAIL_N else 0.5
                    if pts[i][1] < r: pts[i][1] = r
                    dx, dz = pts[i][0] - pel[0], pts[i][2] - pel[2]; rr = math.hypot(dx, dz); body = 5.0 + r
                    if 4 < pts[i][1] < 23 and rr < body:
                        k = body / max(rr, 1e-6); pts[i][0] = pel[0] + dx * k; pts[i][2] = pel[2] + dz * k
            path.append([q for q in pts[FLAIL_N]])
            tm += dt * 1000
            # record at each key time
            for j in range(len(times)):
                if abs(tm - times[j]) < 0.5 and (lp == loops - 1):
                    f = j - 1 if atk else j % nf
                    if 0 <= f < nf and out[f] is None:
                        trail = path[-int(ms[f] / (dt * 1000)) - 1:] if atk or j > 0 else path[-int(ms[-1] / (dt * 1000)) - 1:]
                        out[f] = {'pts': [list(q) for q in pts], 'trail': [list(q) for q in trail[::4]]}
            if len(path) > 4000: path = path[-2000:]
    for f in range(nf):
        if out[f] is None: out[f] = {'pts': [list(q) for q in pts], 'trail': []}
    _FSIM[key] = out
    return out


# ---------------------------------------------------------------- the knight
JOINED = {frozenset(('torso', 'tabard')): 99, frozenset(('hauberk', 'torso')): 99, frozenset(('hauberk', 'belt')): 99, frozenset(('tabard', 'belt')): 99, frozenset(('torso', 'belt')): 99, frozenset(('armL', 'foreL')): 2.0, frozenset(('armR', 'foreR')): 2.0,
          frozenset(('foreL', 'fistL')): 99, frozenset(('foreR', 'fistR')): 99, frozenset(('chain', 'ball')): 99, frozenset(('handle', 'fistR')): 99, frozenset(('handle', 'chain')): 99,
          frozenset(('torso', 'legL')): 1.5, frozenset(('torso', 'legR')): 1.5, frozenset(('helm', 'torso')): 0.0}

def brass(s):
    return tone(GOLD, 0.62 - 0.55 * s)



def solid_of(J):
    """his body as the camera sees it, for asking whether a point is hidden behind him: chest, hips and helm, and both legs"""
    body = J['body']
    legs = [(J['hip' + s_], J['knee' + s_]) for s_ in 'LR'] + [(J['knee' + s_], J['ank' + s_]) for s_ in 'LR']
    def seg_d(p, a, b):
        ab = sub(b, a); t = max(0.0, min(1.0, dot(sub(p, a), ab) / max(dot(ab, ab), 1e-9))); return norm(sub(p, add(a, scl(ab, t))))
    return lambda p: body(p, 0.3) < 1 or any(seg_d(p, a, b) < 2.0 for a, b in legs)


def shown(solid, theta, h0, c, reach, fs=(0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1.0)):
    """the share of a weapon's length (from the hand along c) that nothing of him hides from the camera"""
    cam = [-math.sin(theta), 0.5, math.cos(theta)]                     # toward the camera, along which the screen point stays put
    pts = [add(h0, scl(c, reach * f)) for f in fs]
    return sum(1 for q in pts if not any(solid(add(q, scl(cam, t))) for t in range(1, 15))) / len(pts)


def overlaid(solid, theta, h0, c, reach, fs=(0.45, 0.6, 0.75, 0.9, 1.0)):
    """the share of a weapon's length that lies over him on screen (in front of him or behind)"""
    cam = [-math.sin(theta), 0.5, math.cos(theta)]
    pts = [add(h0, scl(c, reach * f)) for f in fs]
    return sum(1 for q in pts if any(solid(add(q, scl(cam, t))) for t in range(-14, 15, 2))) / len(pts)


def rest_dir(E, H, yaw, theta):
    """the sword at rest: carried low in his fist, slanting down at about 45 degrees so its point stays well clear of the ground (hung
    straight down from the hip the blade reaches his feet, and with the arm swinging it reads as a walking cane). Which way it slants
    is chosen by the view so it never crosses him: out to his side seen from the front, trailing behind him seen side on, out to his
    side seen from behind. It still follows the forearm a little, so it swings with his fist."""
    fa = nrm(sub(H, E))
    if SAME_HOLD:                                # one hold from every side: the point down, out to his side and trailing a little,
        return nrm(add(scl(roty(nrm(list(REST_DOWN)), yaw), 0.7), scl(fa, 0.3)))    # (and it follows the forearm as the arm swings)
    if theta is not None:
        c = math.cos(theta)
        dirb = REST_SLANT['front'] if c > 0.35 else REST_SLANT['back'] if c < -0.35 else REST_SLANT['side' if math.sin(theta) > 0 else 'far']
        return nrm(add(scl(roty(nrm(list(dirb)), yaw), 0.8), scl(fa, 0.2)))
    inward = roty([1, 0, 0], yaw); fw = roty([0, 0, 1], yaw)
    # seen from behind (NE, N, NW), a blade turned in toward his legs crosses his back on screen whenever the arm swings back
    # toward the camera, and reads as cutting through him: there it hangs straight down by the outside of his leg instead
    cin = REST_COCK[1] if theta is None or math.cos(theta) > -0.35 else REST_BACK_IN if math.cos(theta) < -0.85 else 0.05
    d = nrm(add(add(fa, scl(inward, cin)), scl(fw, REST_COCK[0])))
    if d[1] > -0.75: d = nrm(add(d, [0, -0.75 - d[1], 0]))                     # (always down)
    return d


def low_dir(hd_, pt, yaw, swing=0.0):
    h, p_ = math.radians(hd_), math.radians(pt)
    return nrm(roty([-math.sin(h) * math.cos(p_), -math.sin(p_) + 0.06 * swing, math.cos(h) * math.cos(p_) + 0.12 * swing], yaw))


def paint(theta, fi, kind, weapon='sword', _nudge=None):
    phase = fi / SUB[kind] if kind in SUB else fi                 # (fi: the frame; phase: where it falls among the keys)
    V = View(theta)
    # seen from the side, the chest is turned a little toward us (the legs stay in profile), so both shoulders show, as sprite
    # artists draw a side view; otherwise helm, pauldron and arm stack up into a post
    cheat = -math.radians(22) * math.copysign(1, math.sin(theta)) if abs(math.cos(theta)) < 0.3 else 0.0
    DEAD = kind.startswith('d:')
    J = death_pose(phase, kind[2:], cheat) if DEAD else keeper_pose(phase, kind[2:], cheat) if KEEPK else pose(phase, kind, cheat, weapon, theta, _nudge)
    V0 = V
    if DEAD: V = RView(theta, J['roll'], J['rollc'], J['squash'])
    elif J.get('roll'): V = RView(theta, J['roll'], J['rollc'])          # tumbling: everything drawn turned with him
    B = Buf(True); B_[0] = B
    P = V.p
    U = J['U']; up = J['up']
    parts = []
    DFR = [0.0]
    DS = V.depth(J['grip'])          # how near the sword's grip is: parts nearer than this are drawn over the sword, the rest under it

    def legpart(side):
        far = V.depth(J['hip' + side]) < 0 and abs(math.sin(theta)) > 0.3
        sh = -0.3 if far else 0.0
        h, k, a, t = (P(J[n + side]) for n in ('hip', 'knee', 'ank', 'toe'))
        def draw():
            if BRIGK:                                     # mail over the thigh and knee (the skirt's), a plain boot to below the knee
                cap(B, h[0], h[1], 2.9 * LIMB, k[0], k[1], 2.2 * LIMB, STEEL, shade=sh, sep=not far, post=mailpost(*h))
                cap(B, k[0], k[1], 2.1 * LIMB, a[0], a[1], 1.8 * LIMB, BOOTD, shade=sh - 0.05,
                    tex=lambda t_, s_, x, y: 0.5 if t_ < 0.12 else (0.5 if s_ < -0.25 else 0))
                cap(B, a[0], a[1] - 0.7, 2.0 * LIMB, t[0], t[1] - 0.5, 1.5 * LIMB, BOOTD, shade=sh + 0.05)
                fw = V.n([0, 0, 1])
                blob(B, k[0] + fw[0] * 0.9, k[1] + 0.5 * fw[2] * 0.9 - 0.4, 1.9, 1.6, STEEL, shade=sh + 0.15, post=mailpost(*h))
                return
            if KEEPK:                                     # dark breeches, scuffed boots to mid-calf, turned down at the top
                cap(B, h[0], h[1], 2.6 * LIMB, k[0], k[1], 2.0 * LIMB, KTROUS, shade=sh, sep=not far)
                cap(B, k[0], k[1], 2.0 * LIMB, a[0], a[1], 1.75 * LIMB, KTROUS, shade=sh - 0.05)
                cap(B, k[0] + (a[0] - k[0]) * 0.45, k[1] + (a[1] - k[1]) * 0.45, 2.1 * LIMB, a[0], a[1], 1.85 * LIMB, KBOOT, shade=sh - 0.05,
                    tex=lambda t_, s_, x, y: (0.7 if t_ < 0.2 else (0.4 if s_ < -0.3 else 0)))
                cap(B, a[0], a[1] - 0.7, 1.95 * LIMB, t[0], t[1] - 0.5, 1.45 * LIMB, KBOOT, shade=sh - 0.1)
                return
            if LEATHK:                                    # breeches, and soft boots to the knee, slouched in a fold at the top
                cap(B, h[0], h[1], 2.6 * LIMB, k[0], k[1], 2.0 * LIMB, TROUS, shade=sh, sep=not far)
                cap(B, k[0], k[1], 2.15 * LIMB, a[0], a[1], 1.75 * LIMB, SBOOT, shade=sh - 0.05,
                    tex=lambda t_, s_, x, y: (0.8 if t_ < 0.16 else -0.9 if t_ < 0.24 else 0.5 if 0.55 < t_ < 0.62 else (0.4 if s_ < -0.3 else 0)))
                cap(B, a[0], a[1] - 0.7, 1.9 * LIMB, t[0], t[1] - 0.5, 1.4 * LIMB, SBOOT, shade=sh - 0.1)
                return
            if MAILK:                                     # mail over the thigh and knee; a leather boot to below the knee, its top turned down
                cap(B, h[0], h[1], 2.9 * LIMB, k[0], k[1], 2.2 * LIMB, STEEL, shade=sh, sep=not far, post=mailpost(*h))
                cap(B, k[0], k[1], 2.15 * LIMB, a[0], a[1], 1.8 * LIMB, BOOT, shade=sh - 0.05,
                    tex=lambda t_, s_, x, y: 0.9 if 0.12 < t_ < 0.3 else -1.2 if 0.3 <= t_ < 0.38 else (0.6 if s_ < -0.25 else 0))
                cap(B, a[0], a[1] - 0.7, 2.0 * LIMB, t[0], t[1] - 0.5, 1.5 * LIMB, BOOTD, shade=sh + 0.1)
                fw = V.n([0, 0, 1])
                blob(B, k[0] + fw[0] * 0.9, k[1] + 0.5 * fw[2] * 0.9 - 0.4, 1.9, 1.6, STEEL, shade=sh + 0.15, post=mailpost(*h))
                return
            cap(B, h[0], h[1], 2.9 * LIMB, k[0], k[1], 2.2 * LIMB, STEEL, shade=sh, sep=not far, tex=lambda t_, s_, x, y: -1 if t_ > 0.86 else 0)
            cap(B, k[0], k[1], 2.2 * LIMB, a[0], a[1], 1.8 * LIMB, STEEL, shade=sh - 0.05, tex=lambda t_, s_, x, y: 0.6 if 0.1 < t_ < 0.22 and s_ < -0.1 else 0)
            cap(B, a[0], a[1] - 0.7, 2.0 * LIMB, t[0], t[1] - 0.5, 1.5 * LIMB, DSTEEL, shade=sh + 0.1, tex=lambda t_, s_, x, y: -1 if int(t_ * 4) % 2 else 0)
            fw = V.n([0, 0, 1])
            blob(B, k[0] + fw[0] * 0.9, k[1] + 0.5 * fw[2] * 0.9 - 0.4, 2.0, 1.8, STEEL, shade=sh + 0.25,
                 tex=lambda u, v_, x, y: (brass(u) if abs(u) < 0.3 and abs(v_) < 0.3 else 0))
        parts.append((min(V.depth(J['knee' + side]), V.depth(J['hip' + side])) + 0.2, draw, 'leg' + side))

    def gauntlet(h, e, sh, far):
        """a mailed fist at the end of the forearm, laid along it: the cuff, the back of the hand, the knuckles catching the light"""
        dx, dy = h[0] - e[0], h[1] - e[1]; L = math.hypot(dx, dy) or 1; dx, dy = dx / L, dy / L
        cap(B, h[0] - dx * 0.6, h[1] - dy * 0.6, 2.25 * LIMB, h[0] + dx * 0.7, h[1] + dy * 0.7, 2.15 * LIMB, STEEL, shade=sh - 0.15,
            tex=lambda t, s_, x, y: (0.9 if t > 0.55 and s_ < -0.2 else 0))

    def armpart(side):
        """three parts sorted each on its own: the upper arm, the pauldron over the shoulder, the forearm ending in the fist. The arms
        hang outside the body and the tabard, so they sort a little forward of their centres; the pauldron sorts by its outer face."""
        S3, E3, H3 = J['sh' + side], J['el' + side], J['hand' + side]
        s, e, h = P(S3), P(E3), P(H3)
        far = V.depth(S3) < -1.5
        sh = -0.35 if far else 0.0
        mid = lambda a, b: scl(add(a, b), 0.5)
        def upper():
            if KEEPK: return cap(B, s[0], s[1] + 0.6, 2.0 * LIMB, e[0], e[1], 1.8 * LIMB, KSLEEVE, shade=sh)
            if MAILK or BRIGK: return cap(B, s[0], s[1] + 0.6, 2.1 * LIMB, e[0], e[1], 1.9 * LIMB, STEEL, shade=sh, post=mailpost(*s))
            if LEATHK: return cap(B, s[0], s[1] + 0.6, 2.05 * LIMB, e[0], e[1], 1.85 * LIMB, LEATH, shade=sh)
            cap(B, s[0], s[1] + 0.6, 2.1 * LIMB, e[0], e[1], 1.9 * LIMB, STEEL, shade=sh)
        def pauldron():                                                       # two lames, the lower edged in brass
            if KEEPK: return None                                             # (his shoulders are under the hood's mantle)
            if BRIGK:                                                         # (the brigandine: the coat's riveted shoulder)
                return blob(B, s[0], s[1] - 0.1, 2.5 * LIMB, 2.0 * LIMB, STEEL, shade=sh + 0.1, post=brigpost(*s))
            if LEATHK:                                                        # (the leather: a boiled-leather shoulder cap, under the cape)
                return blob(B, s[0], s[1] - 0.2, 2.4 * LIMB, 1.9 * LIMB, LEATH, shade=sh + 0.1)
            if MAILK:                                                         # (mail: the hauberk's shoulder, rounder and smaller)
                return blob(B, s[0], s[1] - 0.1, 2.6 * LIMB, 2.0 * LIMB, STEEL, shade=sh + 0.1, post=mailpost(*s))
            blob(B, s[0], s[1] - 0.2, 3.0 * LIMB, 2.2 * LIMB, STEEL, shade=sh + 0.15, tex=lambda u, v_, x, y: (brass(u) if v_ > 0.55 else 0))
        def fore():
            if KEEPK:                                                         # a laced leather bracer over the sleeve
                ex, ey = e; return cap(B, e[0], e[1], 1.85 * LIMB, h[0], h[1], 1.7 * LIMB, KJERK, shade=sh - 0.1,
                                       tex=lambda t, s_, x, y: (-1.0 if t < 0.18 else 0.5 if (t > 0.3 and t < 0.75 and (int(round(x - ex)) + int(round(y - ey))) % 3 == 0 and s_ < 0) else 0))
            if MAILK or BRIGK: return cap(B, e[0], e[1], 1.85 * LIMB, h[0], h[1], 1.75 * LIMB, STEEL, shade=sh, post=mailpost(*e))
            if LEATHK:                                                        # wrapped in linen strips, round and round down the arm
                ex, ey = e; return cap(B, e[0], e[1], 1.8 * LIMB, h[0], h[1], 1.65 * LIMB, WRAP, shade=sh - 0.05,
                                       tex=lambda t, s_, x, y: (-1.1 if (int(round(x - ex)) + int(round(y - ey)) * 2) % 3 == 0 else 0) if t > 0.12 else -0.6)
            cap(B, e[0], e[1], 1.85 * LIMB, h[0], h[1], 1.75 * LIMB, STEEL, shade=sh)
        def fist():
            if KEEPK:                                                         # a worn leather glove
                dx, dy = h[0] - e[0], h[1] - e[1]; L = math.hypot(dx, dy) or 1; dx, dy = dx / L, dy / L
                return cap(B, h[0] - dx * 0.4, h[1] - dy * 0.4, 1.8 * LIMB, h[0] + dx * 0.6, h[1] + dy * 0.6, 1.75 * LIMB, KGLOVE, shade=sh - 0.05,
                           tex=lambda t, s_, x, y: (0.9 if t > 0.55 and s_ < -0.2 else 0))
            if BRIGK: return gauntlet(h, e, sh, far)                          # steel gauntlets, as the plate's
            if LEATHK:                                                        # a dark leather glove, close-fitting
                dx, dy = h[0] - e[0], h[1] - e[1]; L = math.hypot(dx, dy) or 1; dx, dy = dx / L, dy / L
                return cap(B, h[0] - dx * 0.5, h[1] - dy * 0.5, 1.85 * LIMB, h[0] + dx * 0.6, h[1] + dy * 0.6, 1.8 * LIMB, LEATH, shade=sh - 0.1,
                           tex=lambda t, s_, x, y: (0.9 if t > 0.55 and s_ < -0.2 else 0))
            if MAILK:                                                         # a leather glove: a flared cuff over the sleeve, the fist
                dx, dy = h[0] - e[0], h[1] - e[1]; L = math.hypot(dx, dy) or 1; dx, dy = dx / L, dy / L
                cap(B, h[0] - dx * 1.1, h[1] - dy * 1.1, 1.95 * LIMB, h[0] - dx * 0.4, h[1] - dy * 0.4, 1.9 * LIMB, GLOVE, shade=sh - 0.2)
                return cap(B, h[0] - dx * 0.4, h[1] - dy * 0.4, 1.95 * LIMB, h[0] + dx * 0.6, h[1] + dy * 0.6, 1.85 * LIMB, GLOVE, shade=sh - 0.1,
                           tex=lambda t, s_, x, y: (0.9 if t > 0.55 and s_ < -0.2 else 0))
            gauntlet(h, e, sh, far)
        dfore = V.depth(mid(E3, H3)) + 2.5
        if roty(H3, -J['yaw'], J['pelvis'])[2] > 4.4:                         # the fist out in front of his chest: over the tabard
            dfore = max(dfore, V.depth(v(0, 14.5 + up, 4.0)) + 0.08)
        dup = V.depth(mid(S3, E3)) + 2.5
        if KEEPK:                                                             # under his cloak, but a hand held out before him is over it,
            near = V.depth(H3) > V.depth(J['chest']) + 0.3                             # and one raised before his face is over the hood
            if near and H3[1] > J['neck'][1] - 3.0: dfore = 60.0 + V.depth(H3) * 0.01
            elif near: dfore = 40.0 + V.depth(H3) * 0.01
        # (sort key, painter, group, true depth: what is tested against the sword's grip)
        parts.append((dup, upper, 'arm' + side, V.depth(mid(S3, E3))))
        parts.append((max(V.depth(S3) + 3.0, dup + 0.05), pauldron, 'paul' + side, V.depth(S3) + 1.0))      # always over its own arm
        parts.append((dfore, fore, 'fore' + side, V.depth(mid(E3, H3))))
        if side == 'R': DFR[0] = dfore
        parts.append((dfore + 0.01, fist, 'fist' + side, V.depth(H3)))                        # (over its own grip: see the front layer)

    def panel(pts3, colf, normal):
        n = V.n(normal)
        if n[2] < -0.05: return None
        pts = [P(q) for q in pts3]
        lam0 = n[0] * HL['x'] + n[2] * HL['z'] + 0.12
        return lambda: fillpoly(B, pts, lambda x, y: colf(x, y, lam0))

    # the torso: chest, waist and hips in plate, a mail collar at the throat
    c, pv = J['chest'], J['pelvis']
    def torso():
        pc, pp = P(c), P(pv)
        rw = lambda a, cz: math.sqrt((a * V.c) ** 2 + (cz * V.s) ** 2)
        mp = mailpost(*pc) if MAILK else brigpost(*pc) if BRIGK else None
        TT = KJERK if KEEPK else LEATH if LEATHK else STEEL
        blob(B, pp[0], pp[1] + 0.2, rw(4.5, 4.1), 2.3, TT, post=mp)
        blob(B, pp[0], pp[1] - 1.7, rw(3.9, 3.8), 2.0, TT, post=mp)
        blob(B, pc[0], pc[1] - 0.3, rw(5.2, 4.8), 3.9, TT, post=mp)        # a barrel breastplate: deep from the side as well
    parts.append((V.depth(c) - 0.01, torso, 'torso'))

    # the coat over it all: the red surcoat (plate, mail), the riveted brigandine (its rivets anchored to his chest so they ride with
    # him), the leather jerkin
    _pc = P(c); _ax, _ay = int(round(_pc[0])), int(round(_pc[1]))
    def coat(lam, x, y):
        if BRIGK: return brig_px(lam, int(round(x)) - _ax, int(round(y)) - _ay)
        if KEEPK: return tone(KJERK, lam)
        if LEATHK: return tone(LEATH, lam)
        return tone(RED, lam)
    # the tabard, front and back, wrapping round the sides; the flaps follow the thighs; a cream hem; the cross; the belt and its buckle
    for zf, nz in ((4.0, 1), (-4.0, -1)):
        sL = (J['kneeL'][2] - J['hipL'][2]) * 0.45; sR = (J['kneeR'][2] - J['hipR'][2]) * 0.45
        T0 = lambda x, y: U(v(x, ty(y) + up + J['bob'] * clamp((y - 18.0) / 8.6, 0, 1), zf + J['lean'] * 0.7 * clamp((y - 17.0) / 9.4, 0, 1)))
        dz_, fl_ = J['drag'] * (1.0 if nz < 0 else 0.3), J['flut']                 # the skirt streams back as he moves, its hem bounces
        Tb = lambda x, y: U(v(x, ty(y) + up, zf * 1.02), 0.4)
        TOP = 28.4                                                                 # up to the shoulders, under the pauldrons and the helm
        body = [T0(-4.4, TOP), T0(4.4, TOP), Tb(3.2, 18.0), Tb(-3.2, 18.0)]
        flapL = [Tb(-0.2, 18.0), Tb(3.3, 18.0), v(3.9, ty(10.4) + up + fl_, zf + sL + dz_), v(-0.1, ty(10.4) + up + fl_, zf + sL + dz_)]   # the front flaps
        flapR = [Tb(0.2, 18.0), Tb(-3.3, 18.0), v(-3.9, ty(10.4) + up + fl_, zf + sR + dz_), v(0.1, ty(10.4) + up + fl_, zf + sR + dz_)]    # meet at a fold
        ytop, ybot = P(T0(0, TOP))[1], P(v(0, ty(10.4) + up, zf))[1]
        if nz < 0:                                                                 # behind: one skirt, hanging whole like a cape
            flapL = [Tb(-3.3, 18.0), Tb(3.3, 18.0), v(3.9, ty(10.4) + up + fl_, zf + sL + dz_), v(-3.9, ty(10.4) + up + fl_, zf + sR + dz_)]; flapR = None
        for sx in (-1, 1):                                                         # (down to the belt: the skirt below is one piece)
            wing = [T0(sx * 4.2, TOP), U(v(sx * 4.9, ty(TOP - 1.2) + up, zf * 0.15)), U(v(sx * 4.3, ty(17.8) + up, zf * 0.15), 0.4), Tb(sx * 3.3, 17.8)]
            d = panel(wing, lambda x, y, lam: coat(lam - 0.05 - 0.4 * (y - ytop) / 18, x, y), [sx * 0.8, 0, nz * 0.6])
            if d: parts.append((V.depth(v(sx * 4.2, ty(18) + up, zf * 0.5)) + 0.01, d, 'tabard'))
        for quad, extra, fold in ((body, 0.08 if nz > 0 else -0.12, None),):
            if quad is None: continue
            fx = P(v(fold, ty(14) + up, zf))[0] if fold is not None else None
            def col(x, y, lam, extra=extra, fx=fx):
                g = 0.12 - 0.5 * (y - ytop) / max(1, ybot - ytop)
                if fx is not None and abs(x - fx) < 0.6 and y > ytop + (ybot - ytop) * 0.62: g -= 0.28
                return coat(lam + extra + g, x, y)
            d = panel(quad, col, [0, 0, nz])
            if d: parts.append((V.depth(v(0, ty(20) + up, zf)) + 0.02, d, 'tabard'))
        if KEEPK:                                                                  # the satchel's strap, from his right shoulder to his left hip,
            sq = [T0(-4.3, TOP - 0.6), T0(-2.7, TOP - 0.2), Tb(3.9, 18.2), Tb(2.3, 18.2)]  # a brass buckle on it; the jerkin's laced seam
            d = panel(sq, lambda x, y, lam: tone(KSTRAP, lam + 0.3), [0, 0, nz])
            if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.03, d, 'tabard'))
            if nz > 0:
                lq = [T0(0.55, TOP - 1.4), T0(1.15, TOP - 1.4), Tb(1.15, 18.9), Tb(0.55, 18.9)]
                d = panel(lq, lambda x, y, lam: tone(KJERK, lam - 0.9), [0, 0, 1])
                if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.025, d, 'tabard'))
                bq = [T0(-2.0, 24.2), T0(-0.8, 24.2), T0(-0.8, 23.0), T0(-2.0, 23.0)]
                d = panel(bq, lambda x, y, lam: tone(GOLD, lam + 0.1), [0, 0, 1])
                if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.035, d, 'tabard'))
        elif LEATHK:                                                               # the jerkin's straps: a baldric over the right shoulder
            sq = [T0(-4.2, TOP - 0.6), T0(-2.6, TOP - 0.2), Tb(3.7, 18.9), Tb(2.2, 18.9)]
            d = panel(sq, lambda x, y, lam: tone(STRAP, lam + 0.25), [0, 0, nz])
            if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.03, d, 'tabard'))
            if nz > 0:                                                             # and its brass buckle on the chest
                bq = [T0(-1.9, 24.6), T0(-0.7, 24.6), T0(-0.7, 23.2), T0(-1.9, 23.2)]
                d = panel(bq, lambda x, y, lam: tone(GOLD, lam + 0.1), [0, 0, 1])
                if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.035, d, 'tabard'))
        elif BRIGK:
            if nz > 0:                                                             # the coat closes down the front: a seam, strap and buckles
                for yy in (25.2, 21.8):
                    bq = [T0(-0.9, yy + 0.7), T0(0.9, yy + 0.7), T0(0.9, yy - 0.5), T0(-0.9, yy - 0.5)]
                    d = panel(bq, lambda x, y, lam: tone(LEATHER, lam + 0.15), [0, 0, 1])
                    if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.03, d, 'tabard'))
        elif nz > 0 and abs(math.cos(theta + J['yaw'])) > 0.85:                     # the cross, seen nearly flat on
            for q in ([T0(-0.95, 25.9), T0(0.95, 25.9), T0(0.95, 19.2), T0(-0.95, 19.2)], [T0(-3.0, 24.2), T0(3.0, 24.2), T0(3.0, 22.4), T0(-3.0, 22.4)]):
                d = panel(q, lambda x, y, lam: tone(CREAM, lam), [0, 0, 1])
                if d: parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.03, d, 'tabard'))
        elif nz > 0 and V.n([0, 0, 1])[2] > 0.2:                                   # turned: one-pixel bars, so it stays a cross
            n_ = V.n([0, 0, 1]); cc = tone(CREAM, n_[0] * HL['x'] + n_[2] * HL['z'] + 0.12)
            ends = [P(T0(0, 25.9)), P(T0(0, 19.4)), P(T0(-2.6, 23.4)), P(T0(2.6, 23.4))]
            parts.append((V.depth(v(0, ty(21) + up, zf)) + 0.03, lambda e=ends, c_=cc: (line(B, e[0], e[1], c_), line(B, e[2], e[3], c_)), 'tabard'))
        belt = [Tb(-3.6, 18.9), Tb(3.6, 18.9), Tb(3.6, 17.7), Tb(-3.6, 17.7)]
        d = panel(belt, lambda x, y, lam: tone(KSTRAP if KEEPK else STRAP if LEATHK else LEATHER, lam + 0.2), [0, 0, nz])
        if d: parts.append((V.depth(v(0, ty(18) + up, zf)) + 0.04, d, 'tabard'))
        if nz > 0:
            bk = [Tb(-0.8, 19.1), Tb(0.8, 19.1), Tb(0.8, 17.5), Tb(-0.8, 17.5)]
            d = panel(bk, lambda x, y, lam: tone(GOLD, lam + 0.2), [0, 0, 1])
            if d: parts.append((V.depth(v(0, ty(18) + up, zf)) + 0.05, d, 'tabard'))
    # the skirt: one piece of cloth hanging from the belt all the way round him. Its hem wraps his thighs (the outline round both, a
    # little loose), so it goes wherever his legs go, stride, kick, crouch or tumble, and never cuts through them or comes away from
    # them; behind, it streams back a little as he moves, and its hem bounces. Two folds down the front split it into flaps.
    NS = 24; yb = ty(17.8) + up; pv_ = J['pelvis']
    def skirt(yh, kind):
        def on_thigh(sd):
            hp, kn = J['hip' + sd], J['knee' + sd]
            t = (hp[1] - yh) / (hp[1] - kn[1]) if abs(hp[1] - kn[1]) > 1e-3 else 1.0
            return add(hp, scl(sub(kn, hp), clamp(t, 0.0, 1.0)))
        thg = [on_thigh('L'), on_thigh('R'), J['kneeL'], J['kneeR']]
        tops, hems, nrms = [], [], []
        for i in range(NS):
            ph = 2 * math.pi * (i + 0.5) / NS; n = [math.sin(ph), 0.0, math.cos(ph)]
            r = 1 / math.sqrt((n[0] / 4.1) ** 2 + (n[2] / 4.4) ** 2)
            for k, q in enumerate(thg):                                                # wrap the thighs (and a knee raised past the hem)
                if k >= 2 and q[1] < yh: continue
                r = max(r, (q[0] - pv_[0]) * n[0] + (q[2] - pv_[2]) * n[2] + (2.25 if kind == 'mail' else 2.1))
            back = max(0.0, -n[2])
            hems.append(v(pv_[0] + n[0] * r, yh + 0.6 * back * min(0.0, J['drag']) * 0.3, pv_[2] + n[2] * r + 0.55 * back * J['drag']))
            rt = 1 / math.sqrt((n[0] / 3.7) ** 2 + (n[2] / 4.15) ** 2)
            tops.append(U(v(n[0] * rt, yb, n[2] * rt), 0.4)); nrms.append(roty(n, J['yaw'] * 0.4))
        skirt_y0, skirt_y1 = P(v(0, yb, 0))[1], P(v(0, yh, 0))[1]
        anc = P(pv_)
        for i in range(NS):
            j = (i + 1) % NS
            nn = nrm(add(nrms[i], nrms[j])); fold = i in (NS // 2 - 1, NS - 1) and False
            quad = [tops[i], tops[j], hems[j], hems[i]]
            hemq = [lerp3(tops[i], hems[i], 0.84), lerp3(tops[j], hems[j], 0.84), hems[j], hems[i]]
            front_fold = abs(math.atan2(nn[0], nn[2]) - J['yaw'] * 0.4) < 0.17
            if kind == 'mail':                                                     # the hauberk's skirt, under the surcoat's, to the knee
                quad = [lerp3(tops[i], hems[i], 0.55), lerp3(tops[j], hems[j], 0.55), hems[j], hems[i]]
                d = panel(quad, lambda x, y, lam, ax=round(anc[0]), ay=round(anc[1]): mail_px(lam - 0.1 - 0.25 * (y - skirt_y0) / max(1, skirt_y1 - skirt_y0), x - ax, y - ay), nn)
                if d:
                    mid = scl(add(add(tops[i], tops[j]), add(hems[i], hems[j])), 0.25)
                    parts.append((V.depth(mid) + 0.34, d, 'hauberk'))
                continue
            def col(x, y, lam, ff=front_fold):
                g = 0.1 - 0.45 * (y - skirt_y0) / max(1, skirt_y1 - skirt_y0)
                return coat(lam + g - (0.3 if ff else 0.0), x, y)
            d = panel(quad, col, nn)
            if d:
                mid = scl(add(add(tops[i], tops[j]), add(hems[i], hems[j])), 0.25)
                parts.append((V.depth(mid) + 0.35, d, 'tabard'))
                hemc = (lambda x, y, lam: tone(KJERK, lam - 0.75)) if KEEPK else (lambda x, y, lam: tone(LEATHER, lam - 0.1)) if BRIGK else (lambda x, y, lam: tone(LEATH, lam - 0.75)) if LEATHK else (lambda x, y, lam: tone(CREAM, lam - 0.25))
                if LEATHK or KEEPK: hemq = [lerp3(tops[i], hems[i], 0.9), lerp3(tops[j], hems[j], 0.9), hems[j], hems[i]]
                dh = panel(hemq, hemc, nn)
                if dh: parts.append((V.depth(mid) + 0.36, dh, 'tabard'))
    if MAILK:                                                                      # the mail to the knee, the surcoat's skirt over it
        skirt(MAIL_HEM + up + J['flut'] * 0.6, 'mail'); skirt(ty(12.4) + up + J['flut'], 'red')
    elif BRIGK:                                                                    # the mail to the knee, the brigandine's skirt over it
        skirt(MAIL_HEM + up + J['flut'] * 0.6, 'mail'); skirt(ty(13.4) + up + J['flut'], 'red')
    elif KEEPK:                                                                    # the jerkin's skirt, to mid-thigh
        skirt(ty(12.0) + up, 'red')
    elif LEATHK:                                                                   # the jerkin's skirt, split, to mid-thigh
        skirt(ty(12.2) + up + J['flut'], 'red')
    else:
        skirt(ty(10.4) + up + J['flut'], 'red')
    for sx in (-1, 1):
        q = [v(sx * 3.4, ty(18.9) + up, 3.95), v(sx * 4.0, ty(18.9) + up, 0), v(sx * 3.4, ty(18.9) + up, -3.95), v(sx * 3.4, ty(17.7) + up, -3.95), v(sx * 4.0, ty(17.7) + up, 0), v(sx * 3.4, ty(17.7) + up, 3.95)]
        d = panel(q, lambda x, y, lam: tone(LEATHER, lam + 0.1), [sx, 0, 0])
        if d: parts.append((V.depth(v(sx * 4, ty(18) + up, 0)) + 0.03, d, 'belt'))

    legpart('L'); legpart('R'); armpart('L'); armpart('R')

    # the scabbard, on every look: a dark leather sheath with a steel locket and chape, hung from the belt on his left hip, the mouth
    # a little forward, the tip trailing down and back. It swings a little with his stride (a beat behind his left thigh), and tumbles
    # with him in a roll. It is drawn empty; the game draws the sword's hilt in its mouth when the sword is put away (scabbard_mouth).
    sm, sd_ = scabbard_line(J, kind, phase)
    st_ = add(sm, scl(sd_, SCAB_LEN)); smid = add(sm, scl(sd_, SCAB_LEN * 0.5))
    def scabbard(sm=sm, sd_=sd_):
        pts = [P(add(sm, scl(sd_, t))) for t in (0.0, 1.7, SCAB_LEN - 2.3, SCAB_LEN - 0.2)]
        cap(B, pts[1][0], pts[1][1], 0.95, pts[2][0], pts[2][1], 0.8, SCABL, shade=0.05, tex=lambda t_, s_, x, y: (0.7 if s_ < -0.35 else 0))
        cap(B, pts[2][0], pts[2][1], 0.85, pts[3][0], pts[3][1], 0.55, STEEL, shade=-0.05)                    # the chape
        cap(B, pts[0][0], pts[0][1], 1.15, pts[1][0], pts[1][1], 1.05, STEEL, shade=0.1)                     # the locket
    if not KEEPK: parts.append((V.depth(smid) + 0.3, scabbard, 'scab', V.depth(smid)))
    if KEEPK: keeper_cloak(J, V, P, parts, up)

    # the great helm, as worn in the thirteenth century: a riveted cylinder narrowing a little toward a flat crown plate (seen from above),
    # a medial ridge down the front, the eye slits split by a gilt cross-shaped reinforcement with a riveted brow band, breaths pierced
    # in the right cheek, rivets round the crown seam, a rolled lower edge. It is drawn as a true cylinder turned with the body.
    hd, nk = J['head'], J['neck']
    face = theta + J['yaw'] - 0.8 * J['cheat']             # the helm keeps looking the way he goes
    def helm_ball():
        a = P(hd); cx, cy = round(a[0]), a[1]; r = 3.75 * HELM_W * 0.98
        upv = V.n([0, 1, 0]); fwv = V.n(roty([0, 0, 1], J['yaw'])); rtv = cross(upv, fwv)
        for y in range(int(cy - r * 1.2) - 1, int(cy + r * 1.2) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                u = (x - cx) / r; w_ = -(y - cy) / (1.118 * r); q = 1 - u * u - w_ * w_
                if q < 0: continue
                s_ = math.sqrt(q); n = [u, w_ * 0.894 + s_ * 0.447, -w_ * 0.447 + s_ * 0.894]
                ly, lz, lx = dot(n, upv), dot(n, fwv), dot(n, rtv)
                lam = (-0.45 * n[0] + 0.7 * n[1]) * 0.7 + 0.5 * n[2] - 0.05
                gilt = tone(GOLD, 0.6 + 0.5 * lam)
                c = tone(STEEL, lam)
                if ly > 0.8: c = tone(STEEL, lam + 0.25)                                     # the crown plate
                elif ly < -0.78: c = tone(STEEL, lam - 0.4)                                  # the rolled lower edge
                if lz > 0.2 and 0.0 <= ly < 0.3 and abs(lx) > 0.12: c = INK                  # the eye slit
                elif lz > 0.35 and abs(lx) <= 0.12 and -0.62 < ly < 0.46: c = gilt            # the strap
                elif 0.3 <= ly < 0.46: c = gilt                                               # the brow band, all round
                B.set(x, y, c)

    def helm():
        if KEEPK: KEYES[:] = keeper_head(B, P(hd), face + J['K']['look'], J['K']); return
        if BRIGK or LEATHK:
            if J.get('roll') and 0.35 < J['roll'] < 2 * math.pi - 0.35: return ball_head(B, P(hd), V, J, ARMOUR)
            return (kettle_head if BRIGK else hood_head)(B, P(hd), face)
        if MAILK:
            if J.get('roll') and 0.35 < J['roll'] < 2 * math.pi - 0.35: return mail_ball(B, P(hd), V, J)
            return mail_head(B, P(hd), face)
        if J.get('roll') and 0.35 < J['roll'] < 2 * math.pi - 0.35: return helm_ball()
        a, b = P(hd), P(nk)
        blob(B, b[0], b[1] - 0.2, 2.7, 1.7, DSTEEL, shade=-0.1)                  # the mail coif at the throat
        cx, cy = round(a[0]), a[1]                         # on a whole pixel, so the face is drawn the same on both sides
        hb, ht = -3.0 * HELM_H, 2.6 * HELM_H
        r0 = HELM_W * math.hypot(3.75 * math.cos(face), 4.15 * math.sin(face)); r1 = r0 - 0.7     # oval: deeper front to back than across
        rad = lambda f: r0 + (r1 - r0) * f
        for y in range(int(cy - ht - 3), int(cy - hb + 4)):
            for x in range(int(cx - r0 - 2), int(cx + r0 + 3)):
                dx = x - cx; f = 0.5; ok = False
                for _ in range(4):
                    r = rad(clamp(f, 0, 1))
                    if abs(dx) > r: break
                    phi = math.asin(dx / r); h = cy - y + 0.5 * r * math.cos(phi); f = (h - hb) / (ht - hb); ok = True
                if ok and 0 <= f <= 1 and abs(dx) <= rad(f):
                    phi = math.asin(clamp(dx / rad(f), -1, 1))
                    d = (phi - face + math.pi) % (2 * math.pi) - math.pi; ad = abs(d); dd = math.degrees(d)
                    hy = cy - y + 0.5 * rad(0.55)          # height on the helm in pixels; the face's bands run in straight rows, as pixel art draws them
                    lam = -0.45 * math.sin(phi) + 0.5 * math.cos(phi) + 0.12 - 0.22 * (1 - f)
                    c = None
                    if f < 0.13: lam -= 0.4                                                    # the rolled lower edge
                    if ad < math.radians(4.5) and 0.05 < f < 0.97: lam += 0.35                 # the medial ridge
                    if f > 0.93 and int(round(dd / 22)) % 2 == 0 and f < 0.985: c = STEEL[5]   # rivets at the crown seam
                    gilt = tone(GOLD, 0.65 - 0.6 * math.sin(phi) - (0 if ad < math.radians(90) else 0.3))
                    if 0.0 <= hy < 2.0 and math.radians(8) < ad < math.radians(68):           # the eye slit: a bold dark band either side of
                        c = INK                                                                 # the strap, the helm's face as the hood's void
                    elif ad < math.radians(8) and hb + 0.8 <= hy < ht - 0.4:                 # the gilt strap down the middle of the face
                        c = gilt
                    elif 2.0 <= hy < 3.0:                                                       # the gilt brow band over the slit, all round
                        c = gilt
                    elif hb + 1.2 <= hy < -1.2 and math.radians(20) < ad < math.radians(52) and (x + y) % 2 == 0:
                        c = STEEL[0]                                                            # breaths pierced in both cheeks
                    B.set(x, y, c or tone(STEEL, lam))
                else:
                    ex, ey = dx / (r1 + 0.25), (y - (cy - ht)) / (0.5 * r1 + 0.25)
                    if ex * ex + ey * ey <= 1:                                                  # the crown plate, seen from above
                        rim = ex * ex + ey * ey > 0.5
                        B.set(x, y, STEEL[2] if rim and ey > -0.2 else STEEL[3] if rim else (STEEL[5] if ex < -0.15 and ey < 0.1 else STEEL[4]))
    parts.append((50.0 if KEEPK else V.depth(hd) + 3.0, helm, 'helm', V.depth(hd) + 0.5))                    # the head sits between the shoulders: over the pauldrons from any side

    # the flail's chain and ball are painted with the body, link by link, each sorted by how near it is
    if weapon == 'flail':
        fs = flail_sim(kind, cheat, theta)[fi]; fp_ = fs['pts']
        gH, dH = J['grip'], J['wdir']
        def handle(gH=gH, dH=dH):                                                   # a slim wooden haft, an iron ferrule and ring at its head
            a2, b2, c2 = P(sub(gH, scl(dH, 2.6))), P(add(gH, scl(dH, FLAIL_TIP - 1.6))), P(add(gH, scl(dH, FLAIL_TIP - 0.4)))
            cap(B, a2[0], a2[1], 0.85, b2[0], b2[1], 0.8, WOOD, tex=lambda t_, s_, x, y: -1 if t_ < 0.12 else 0)
            cap(B, b2[0], b2[1], 0.9, c2[0], c2[1], 0.9, DSTEEL, shade=0.2)
            r2 = P(fp_[0]); blob(B, r2[0], r2[1], 1.0, 1.0, STEEL, shade=0.1)
        hd_ = V.depth(add(gH, scl(dH, 2.0)))
        parts.append((DFR[0] + 0.005 if V.depth(dH) > 0 else DFR[0] - 0.005, handle, 'handle', hd_))   # in front of the fist only where it points at us
        # the chain, as pixel art draws one this small: a beaded line, a link seen flat (two pixels wide), a link edge on, a dark joint, over
        # and over, each pixel sorted by how near that part of the chain is
        sp = [V0.p(q) for q in fp_]
        step = 0
        for j in range(FLAIL_N):
            a2, b2 = sp[j], sp[j + 1]; L_ = math.hypot(b2[0] - a2[0], b2[1] - a2[1]); n_ = max(1, int(round(L_)))
            dl = ((b2[0] - a2[0]) / (L_ or 1), (b2[1] - a2[1]) / (L_ or 1)); nx_, ny_ = -dl[1], dl[0]
            for i in range(n_):
                t = i / n_
                if j == FLAIL_N - 1 and t > 0.55: break                         # stop at the ball
                c2 = (a2[0] + (b2[0] - a2[0]) * t, a2[1] + (b2[1] - a2[1]) * t)
                z3 = V0.depth(add(fp_[j], scl(sub(fp_[j + 1], fp_[j]), t)))
                ph_ = step % 3; step += 1
                def bead(c2=c2, ph_=ph_, nx_=nx_, ny_=ny_):
                    if ph_ == 0:
                        B.set(c2[0], c2[1], STEEL[5]); B.set(c2[0] + nx_, c2[1] + ny_, STEEL[3])
                    elif ph_ == 1: B.set(c2[0], c2[1], STEEL[4])
                    else: B.set(c2[0], c2[1], IRON6[1])
                parts.append((z3 + 0.5, bead, 'chain', z3))
        bc = fp_[FLAIL_N]
        def ball(bc=bc):                                                      # the morningstar's head: hand-drawn, stamped whole
            c2 = V0.p(bc); art = MACE_ART[(phase + (1 if kind == 'attack' else 0)) % 2] if kind == 'attack' else MACE_ART[0]
            cx_, cy_ = round(c2[0]) - 5, round(c2[1]) - 5
            for y_, row in enumerate(art):
                for x_, ch in enumerate(row):
                    if ch in MACE_COL: B.set(cx_ + x_, cy_ + y_, MACE_COL[ch])
        bd = V0.depth(bc)
        parts.append((bd + 0.6, ball, 'ball', bd))

    # the weapon is drawn after the body, as pixel art in the frame's own pixels (draw_weapon), then laid in by how near each of its pixels is
    WS = WSPEC[weapon]
    effect = None
    g3, sd = J['grip'], J['wdir']
    VKp = kind.startswith('v:')
    akey = WEAPON_KEYS[weapon]['attack'][phase] if kind == 'attack' else vkeys(weapon, kind)[phase] if VKp else ({'gone': True} if BOOK or KEEPK or DEAD else {})
    if akey.get('released'): g3 = add(g3, scl(sd, akey['released']))               # thrown: it has left the hand
    gs = P(g3)

    # the swing effect: where the business end went since the last key, as a band that shines
    effect = None
    WKk = WEAPON_KEYS[weapon]
    if VKp: WKk = dict(vspec(weapon, kind), attack=vkeys(weapon, kind))           # (a verb's swing shines as an attack's does)
    if (kind == 'attack' or VKp) and phase in WKk['smear']:
        ks = WKk['attack']
        k0, k1 = ks[phase - 1], ks[phase]
        y0, y1 = math.radians(k0['yaw']) + cheat, math.radians(k1['yaw']) + cheat
        Rs = WS['smear_r']
        if weapon == 'flail':
            tr = flail_sim(kind, cheat, theta)[phase]['trail']
            effect = shine_trail([V0.p(q) for q in tr], FLAIL_R, [V0.depth(q) for q in tr])
            if phase == WKk['hit'] and kind in ('attack', 'v:riposte'):
                gp = [fs['pts'][-1][0], 0.0, fs['pts'][-1][2]]; shine_impact(effect, P(gp), V.depth(gp))
        elif weapon == 'spear':
            effect = shine_thrust(P, g3, sd, WS['reach'], phase, V)
        else:
            # the keys say where the hand meant to be; the grip may have moved it a little. The band is shifted so it leaves from the
            # weapon as it really is, in the last frame and in this one.
            Jp = pose(phase - 1, kind, cheat, weapon, theta)
            def keytip(Jx, k):
                return add(roty(v(k['h'][0], k['h'][1] + Jx['up'], k['h'][2]), math.radians(k['yaw']) + cheat, Jx['pelvis']), scl(nrm(roty(list(k['d']), math.radians(k['yaw']) + cheat)), Rs + 0.5))
            off0 = sub(add(Jp['grip'], scl(Jp['wdir'], Rs + 0.5)), keytip(Jp, k0)); off1 = sub(add(J['grip'], scl(J['wdir'], Rs + 0.5)), keytip(J, k1))
            outer, inner, tv = [], [], []
            for i in range(17):
                t = i / 16
                if k0.get('arc') is not None and k1.get('arc') is not None:
                    hk, dk, _ = arc_key(k0['arc'] + (k1['arc'] - k0['arc']) * t); hk = ck(hk)
                else:
                    hk = [k0['h'][j] + (k1['h'][j] - k0['h'][j]) * t for j in range(3)]; dk = nrm([k0['d'][j] + (k1['d'][j] - k0['d'][j]) * t for j in range(3)])
                yw = y0 + (y1 - y0) * t
                hh = roty(v(hk[0], hk[1] + up, hk[2]), yw, J['pelvis']); dd = nrm(roty(list(dk), yw))
                w = WS["smear_w"] * (t ** 0.7)
                off = add(scl(off0, 1 - t), scl(off1, t))
                outer.append(add(add(hh, scl(dd, Rs + 0.5)), off)); inner.append(add(add(hh, scl(dd, Rs + 0.5 - w)), off)); tv.append(t)
            effect = shine_band([P(q) for q in outer], [P(q) for q in inner], tv, [V.depth(q) for q in outer], flash=phase == WKk['hit'])
            if weapon == 'halberd' and phase == (3 if kind == 'attack' else WKk['hit']) and kind in ('attack', 'v:riposte'):
                hp = add(J['grip'], scl(sd, Rs)); gp = [hp[0], 0.0, hp[2]]; shine_impact(effect, P(gp), V.depth(gp))

    # dust from his feet. Each puff is kicked up where a foot pushes off (in the run) or where he dives, rolls over the ground and lands
    # (in the roll); it swells and fades over the next frames and is left behind as he moves on (he is drawn in place, so it drifts back)
    puffs = []                                                          # (ground point, radius, alpha)
    def kick(p3, age, r0, drift, side=1.0):
        g = [p3[0], 0.6, p3[2] - 1.0 - drift * age]
        r = r0 * (1.0, 1.45, 1.7, 1.8)[age]; al = (255, 240, 200, 140)[age]
        puffs.append((g, r, al))
        puffs.append(([g[0] + side * (r * 1.1 + 1.2), 0.6, g[2] + 0.4], r * 0.75, al))     # it spreads out to the sides of his feet,
        puffs.append(([g[0] - side * (r * 1.0 + 1.0), 0.6, g[2] + 0.8], r * 0.6, al))      # so it shows round him from any side
        if age >= 1: puffs.append(([g[0] - side * r * 0.3, 0.6 + r * 1.1, g[2] - 0.8], r * 0.6, int(al * 0.85)))   # and one lifts off it
    if kind == 'run':
        for born, toe in ((2, 'toeL'), (6, 'toeR')):
            age = int((phase - born) % 8)                              # (the dust moves on with the keys)
            if age <= 3:
                Jb = pose(born, 'run', cheat, weapon) if age else J
                kick(Jb[toe], age, 2.0, 3.2, 1 if toe == 'toeL' else -1)
    if kind == 'roll':
        for born, r0, where in ((0, 2.4, 'feet'), (2, 1.9, 'ball'), (4, 2.0, 'ball'), (5, 2.6, 'land')):
            age = phase - born
            if not 0 <= age <= 3: continue
            Jb = J if age == 0 else pose(born, 'roll', cheat, weapon)
            if where == 'feet': kick(scl(add(Jb['toeL'], Jb['toeR']), 0.5), age, r0, 6.5)
            elif where == 'ball': kick([Jb['rollc'][0], 0, Jb['rollc'][2] - 2.0], age, r0, 6.5)
            else:
                for sx_ in (-1, 1): kick(add(Jb['pelvis'], [3.8 * sx_, 0, 0.8]), age, r0, 6.5, sx_)
    if puffs:
        if effect is None: effect = _Fx(Image.new('RGBA', (W, H), (0, 0, 0, 0)))
        for g, r, al in sorted(puffs, key=lambda q: V0.depth(q[0])):
            effect.cz = V0.depth(g); x_, y_ = V0.p(g); dust_puff(effect, x_, y_, r, al)

    # paint every part, nearest last, each pixel remembering its part; then the lines between parts, the clean-up and the outline
    parts.sort(key=lambda p: p[0])
    B.__init__(True)
    for pt in parts:
        B.cur = (pt[2], pt[0], pt[3] if len(pt) > 3 else pt[0]); pt[1]()
    plug(B)
    seplines(B, JOINED)
    clean(B)
    outline(B)
    pinholes(B)
    if KEEPK: keeper_decals(B, J, P, V)
    def tdepth(X, Y):
        g = B.g[Y][X]
        if g is not None: return g[2]
        ns = [B.g[Y + j][X + i][2] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)) if B.g[Y + j][X + i] is not None]
        return max(ns) if ns else -1e9
    # the weapon, and the frame put together pixel by pixel: where weapon and body meet, the nearer shows. A fist wraps the grip it holds,
    # so there the fist always shows: the grip goes into the hand and comes out the other side, and never cuts across the fingers.
    WP, winfo = ({}, None) if (weapon == 'flail' or akey.get('gone')) else draw_weapon(weapon, J, V, g3, sd)
    hands = [] if (akey.get('released') or akey.get('gone') or weapon == 'flail') else [('fistR', 0.0)]
    if J['gl'] is not None: hands.append(('fistL', J['gl']))
    body = Image.new('RGBA', (W, H), (0, 0, 0, 0)); bp = body.load()
    # the sword at rest, its fist on our side of him: it hangs over his legs and skirt, as a drawn sprite would lay it, never cut by them
    rest_front = bool(J.get('rest')) and V.depth(J['handR']) > V.depth(J['pelvis']) - 0.5
    for y in range(H):
        for x in range(W):
            X, Y = x - FX + OX, y - FY + OY
            b = B.d[Y][X]; w = WP.get((X, Y))
            c = b
            if w is not None:
                if b is None: c = w[0]
                else:
                    g = B.g[Y][X]; grp = g[0] if g else None
                    if not any(grp == f and abs(w[3] - a0) <= 2.6 for f, a0 in hands) and (w[1] >= tdepth(X, Y) or (rest_front and grp in LOWER)): c = w[0]
            if c is not None: bp[x, y] = c + (255,)
    for y in range(1, H - 1):                                               # a pinhole shut in between weapon and body: ink it
        for x in range(1, W - 1):
            if bp[x, y][3] == 0 and all(bp[x + i, y + j][3] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))): bp[x, y] = INK + (255,)
    ang = math.degrees(math.atan2(winfo['u'][0], -winfo['u'][1])) if winfo else 0.0
    sw = {'weapon': weapon, 'x': FX + round(gs[0]), 'y': FY + round(gs[1]), 'angle': round(ang, 1), 'hide': bool(akey.get('gone')),
          'released': bool(akey.get('released')), 'height': round(g3[1], 1)}
    # the swing effect, pixel by pixel: behind the knight where his body is nearer, over him where it is not
    sm_f = sm_b = None
    if effect is not None:
        sm_f = Image.new('RGBA', (W, H), (0, 0, 0, 0)); sm_b = Image.new('RGBA', (W, H), (0, 0, 0, 0)); pf, pb = sm_f.load(), sm_b.load()
        for (x, y), z in effect.z.items():
            c = effect.p[x, y]
            if not c[3]: continue
            X, Y = x - FX + OX, y - FY + OY
            if bp[x, y][3] and (B.d[Y][X] is not None and tdepth(X, Y) > z or (X, Y) in WP and WP[(X, Y)][1] > z): pb[x, y] = c
            else: pf[x, y] = c
    vis = {}
    for row in B.g:
        for g in row:
            if g is not None: vis[g[0]] = vis.get(g[0], 0) + 1
    res = {'body': body, 'sword': sw, 'weapon': weapon, 'smear': sm_f, 'smear_back': sm_b, 'vis': vis, 'J': J, 'nudge': _nudge, 'B': B}
    # where the scabbard's mouth is, which way a hilt in it would stand (degrees on screen, 0 up, clockwise), and whether it is on our
    # side of him; and his chest (the back anchor), or None while he tumbles
    mo = P(sm); hd3 = add(sm, scl(sd_, -3.0)); ho = P(hd3); ha = math.degrees(math.atan2(ho[0] - mo[0], -(ho[1] - mo[1])))
    tumble = kind == 'roll' and 1 <= phase <= 5
    chp = P(J['chest'])
    res['gear'] = [FX + round(mo[0]), FY + round(mo[1]), round(ha, 1), 1 if V.depth(hd3) > V.depth(J['pelvis']) else 0,
                   None if tumble else FX + round(chp[0]), None if tumble else FY + round(chp[1])]
    # a hand holding the weapon should show: if it is hidden behind him or his helm, it moves sideways on screen until it does. The move is
    # decided for the whole animation in this direction, never frame by frame, so the hand never jumps between one frame and the next
    if _nudge is None and weapon != 'flail' and not KEEPK and not DEAD:
        amt, sgn = anim_nudge(theta, kind, weapon)
        if amt: return paint(theta, fi, kind, weapon, scl([V.c, 0.0, V.s], amt * sgn))
    if DEAD:                                                                       # where things are on this frame, for the game
        pt = lambda q: [FX + round(P(q)[0]), FY + round(P(q)[1]), round(V.w(q)[1], 1)]
        gnd = lambda q: (lambda a: [FX + round(a[0]), FY + round(0.5 * a[2])])(V.w(q))
        res['dmeta'] = {'hand': pt(J['handR']), 'handL': pt(J['handL']), 'head': pt(J['head']), 'chest': pt(J['chest']), 'pool': gnd(scl(add(J['chest'], J['pelvis']), 0.5)), 'headG': gnd(J['head'])}
    res['held_ok'] = all(vis.get(f, 0) >= 5 for f in (['fistR'] + (['fistL'] if J['gl'] is not None else [])))
    res['side'] = 1 if P(J['handR'])[0] >= P(J['pelvis'])[0] else -1
    res['holding'] = not (weapon == 'flail' or akey.get('released') or akey.get('gone'))
    return res


# ---------------------------------------------------------------- the mail look's head
# The conical nasal helm over a mail coif, round a face: a surface of revolution about the head's upright axis, sampled densely
# and kept nearest-first, then coloured by where each point lies (height h above the head joint, angle d from the middle of the
# face). Top to bottom: the iron cone with a ridge down the front, a brim band with rivets, the nose bar down over the face, the
# face in the coif's opening (the eyes in deep shadow under the brim, the cheeks, the mouth), the coif round it all and its
# cape flaring over his shoulders.
HIRONQ = [HIRON6[1], HIRON6[1], HIRON6[3], HIRON6[3], HIRON6[5], (214, 222, 232)]
SKINQ = [SKIN6[1], SKIN6[2], SKIN6[3], SKIN6[3], SKIN6[4], SKIN6[4]]
MH = {'cape0': -4.6, 'cape1': -3.2, 'chin': -2.6, 'eye0': -0.8, 'brim0': 1.1, 'brim1': 2.3, 'tip': 7.4,
      'rc': 4.85, 'rcape': 5.8, 'rb': 5.2, 'rcone': 4.95, 'face': 40.0}
def mh_r(h):
    """the head's radius at height h, and how far its surface leans up (radians)"""
    if h < MH['cape1']:                                                     # the cape: flaring out over the shoulders
        f = (MH['cape1'] - h) / (MH['cape1'] - MH['cape0']); return MH['rc'] + (MH['rcape'] - MH['rc']) * f ** 1.4, math.atan((MH['rcape'] - MH['rc']) / (MH['cape1'] - MH['cape0']) * 1.2)
    if h < MH['brim0']:
        k = (h - MH['chin']) / (MH['brim0'] - MH['chin'])                    # (the head a touch rounder at the cheeks)
        return MH['rc'] + 0.15 * math.sin(clamp(k, 0, 1) * math.pi), 0.0
    if h < MH['brim1']: return MH['rb'], 0.0
    f = (h - MH['brim1']) / (MH['tip'] - MH['brim1'])                       # the cone, swelling a little before it narrows to the point
    r = MH["rcone"] * max(0.0, 1 - f) ** 0.85 * (1 + 0.12 * math.sin(f * math.pi))
    return max(0.35, r), math.radians(40 + 25 * f)
def mail_head(B, a, face):
    cx, cy = round(a[0]), a[1]; cyi = round(cy)
    FA = MH['face'] + 16 * abs(math.sin(face)) ** 2                           # (seen side on, more of the face shows: it reads as a profile)
    Z = {}
    h = MH['cape0']
    while h <= MH['tip'] + 1e-6:
        r, tilt = mh_r(h); ct, st = math.cos(tilt), math.sin(tilt)
        n_ = max(24, int(2 * math.pi * r * 2.2))
        for k in range(n_):
            psi = 2 * math.pi * k / n_
            cps, sps = math.cos(psi), math.sin(psi)
            d = (psi - face + math.pi) % (2 * math.pi) - math.pi; ad = abs(math.degrees(d))
            rr_ = r + (0.45 if (ad < 6 and MH['eye0'] - 0.8 <= h < MH['brim0']) else 0.0)    # the nose bar stands proud of the face
            x, y = cx + rr_ * sps, cy - h + 0.5 * rr_ * cps
            z = rr_ * cps * ct + 0.05 * h + st * 2.0
            X, Y = int(round(x)), int(round(y))
            if (X, Y) in Z and Z[(X, Y)][0] >= z: continue
            nx, up, nz = sps * ct, st, cps * ct
            lam = (-0.45 * nx + 0.7 * up) * (1 - FLAT) + 0.5 * (nz + 0.45 * up) + 0.05
            Z[(X, Y)] = (z, h, ad, lam, d, sps)
        h += 0.2
    for (X, Y), (z, h, ad, lam, d, sps) in Z.items():
        if h >= MH['brim1']:                                                       # the cone: dark forged iron, a bright streak on its lit side
            f = (h - MH['brim1']) / (MH['tip'] - MH['brim1'])                     # banded by hand, as a pixel artist shades a cone: a lit
            k = 4 if sps < -0.2 else 3 if sps < 0.42 else 1                         # flank, a mid front, a shaded flank, a streak of light
            if -0.78 < sps < -0.42 and 0.12 < f < 0.7: k = 5                        # down the lit side and the ridge down the front
            if ad < 6 and k < 5: k = min(5, k + 1)
            elif 6 <= ad < 12 and d > 0 and k > 1: k -= 1
            if f > 0.86: k = max(k, 3)
            c = HIRON6[k]
        elif h >= MH['brim0']:                                                     # the brim band, rivets round it
            c = HIRON6[3 if sps < -0.2 else 2 if sps < 0.45 else 1]
            if abs(h - (MH['brim0'] + MH['brim1']) / 2) < 0.35 and int(round((math.degrees(d) + 360) / 30)) % 2 == 0 and ad > 8: c = HIRON6[4] if lam > -0.1 else HIRON6[3]
        elif ad < 6 and MH['eye0'] - 0.8 <= h:                                     # the nose bar
            c = HIRON6[4] if lam > -0.1 else HIRON6[3]
        elif ad < FA and h >= MH['chin']:                                          # the face in the coif's opening
            if h >= MH['eye0']: c = EYE if ad < FA - 6 else MAIL6[1]               # the eyes in the brim's shadow
            elif h < MH['chin'] + 0.9 and ad < 18: c = SKIN6[1]                     # the mouth / the shadow under the lip
            else: c = tone(SKINQ, lam - 0.05 - 0.25 * (ad / FA) ** 2)
        else:                                                                      # the coif and its cape
            c = mail_px(lam - (0.15 if h < MH['cape1'] else 0.0), X - cx, Y - cyi)
        B.set(X, Y, c)


def mail_ball(B, a, V, J):
    """the head tucked in a roll: helm, coif and face on a ball turned with him (as helm_ball draws the great helm)"""
    cx, cy = round(a[0]), a[1]; r = 3.75 * HELM_W * 0.92; cyi = round(cy)
    upv = V.n([0, 1, 0]); fwv = V.n(roty([0, 0, 1], J['yaw'])); rtv = cross(upv, fwv)
    for y in range(int(cy - r * 1.2) - 1, int(cy + r * 1.2) + 2):
        for x in range(int(cx - r) - 1, int(cx + r) + 2):
            u = (x - cx) / r; w_ = -(y - cy) / (1.118 * r); q = 1 - u * u - w_ * w_
            if q < 0: continue
            s_ = math.sqrt(q); n = [u, w_ * 0.894 + s_ * 0.447, -w_ * 0.447 + s_ * 0.894]
            ly, lz, lx = dot(n, upv), dot(n, fwv), dot(n, rtv)
            lam = (-0.45 * n[0] + 0.7 * n[1]) * 0.7 + 0.5 * n[2] - 0.05
            if ly > 0.42: c = HIRON6[4 if lam > 0.38 else 3 if lam > -0.12 else 1]
            elif ly > 0.26: c = HIRON6[2 if lam > -0.1 else 1]
            elif lz > 0.35 and ly > -0.5 and abs(lx) < 0.6:
                c = tone(HIRONQ, lam + 0.2) if abs(lx) < 0.11 and ly > -0.2 else EYE if ly > 0.04 else tone(SKINQ, lam)
            else: c = mail_px(lam, x - cx, y - cyi)
            B.set(x, y, c)


# ---------------------------------------------------------------- the brigandine's kettle hat and the leather look's hood
# Both are surfaces of revolution about the head's upright axis, like the nasal helm, but drawn from a profile: a list of (radius,
# height) points walked in small steps, so a flat brim (radius changing, height not) is as easy as a dome. Each sample keeps its
# segment's name and its outward normal (from the profile's tangent), and the nearest sample wins each pixel.
def _revolve(a, face, prof, back=None):
    """{(X, Y): (z, seg, h, ad, lam, d, sps)} for the surface; prof: [(r, h, seg)] from the bottom up (seg names the stretch that ends
    at that point); back(h): how far the axis leans back from the face at height h (a hood's point)"""
    cx, cy = round(a[0]), a[1]
    fx, fz = math.sin(face), math.cos(face)
    Z = {}
    for i in range(len(prof) - 1):
        (r0, h0, _), (r1, h1, seg) = prof[i], prof[i + 1]
        L = math.hypot(r1 - r0, h1 - h0); n = max(1, int(L / 0.18))
        nr, nh = (h1 - h0) / (L or 1), -(r1 - r0) / (L or 1)            # outward normal of the stretch (walking up the outside)
        for j in range(n + 1):
            t = j / n; r = r0 + (r1 - r0) * t; h = h0 + (h1 - h0) * t
            ob = back(h) if back else 0.0
            ox, oz = -fx * ob, -fz * ob
            m = max(24, int(2 * math.pi * max(r, 0.3) * 2.4))
            for k in range(m):
                psi = 2 * math.pi * k / m; cps, sps = math.cos(psi), math.sin(psi)
                x, z0 = r * sps + ox, r * cps + oz
                X, Y = int(round(cx + x)), int(round(cy - h + 0.5 * z0))
                z = z0 + 0.05 * h
                if (X, Y) in Z and Z[(X, Y)][0] >= z: continue
                d = (psi - face + math.pi) % (2 * math.pi) - math.pi; ad = abs(math.degrees(d))
                nx, up, nz = sps * nr, nh, cps * nr
                lam = (-0.45 * nx + 0.7 * up) * (1 - FLAT) + 0.5 * (nz + 0.45 * up) + 0.05
                Z[(X, Y)] = (z, seg, h, ad, lam, d, sps)
    return Z


KH = {'cape0': -4.8, 'cape1': -3.2, 'chin': -2.6, 'brim': 0.35, 'rb': 7.6, 'cap': 4.4, 'capb': 1.0, 'caph': 4.4}
def kettle_head(B, a, face):
    cx, cyi = round(a[0]), round(a[1])
    br, rb = KH['brim'], KH['rb']
    dome = [(KH['cap'] * math.cos(math.radians(t)), KH['capb'] + KH['caph'] * math.sin(math.radians(t)), 'cap') for t in range(6, 91, 6)]
    prof = [(6.0, KH['cape0'], 'cape'), (4.8, KH['cape1'], 'cape'), (4.9, -1.0, 'coif'), (5.0, br - 0.25, 'coif'),
            (5.3, br - 0.2, 'under'), (rb, br - 0.6, 'under'), (rb + 0.2, br - 0.05, 'rim'),
            (rb - 0.5, br + 0.35, 'rim'), (KH['cap'] + 0.3, br + 0.65, 'brimtop'), (KH['cap'], KH['capb'], 'band')] + dome
    Z = _revolve(a, face, prof)
    FA = 44 + 16 * abs(math.sin(face)) ** 2
    for (X, Y), (z, seg, h, ad, lam, d, sps) in Z.items():
        if seg == 'cap':                                                       # the iron bowl: banded light, a comb down the middle
            k = 4 if sps < -0.25 else 3 if sps < 0.45 else 2
            if -0.8 < sps < -0.45 and h < KH['capb'] + KH['caph'] * 0.8: k = 5
            if (ad < 7 or ad > 173) and h > KH['capb'] + 0.6: k = min(5, k + 1)
            if h > KH['capb'] + KH['caph'] * 0.86: k = max(k, 4)
            c = HIRON6[k]
        elif seg == 'band':                                                    # where bowl meets brim: a dark seam, rivets in it
            c = HIRON6[1]
            if int(round((math.degrees(d) + 360) / 30)) % 2 == 0 and lam > -0.3: c = HIRON6[4]
        elif seg == 'brimtop':                                                 # the brim's flat: a step darker than the bowl
            c = HIRON6[2 if lam > 0.3 else 1]
        elif seg == 'rim':                                                     # the brim's turned edge catches the light
            c = HIRON6[5 if lam > 0.35 else 4 if lam > -0.05 else 2]
        elif seg == 'under':                                                   # under the brim: dark iron
            c = HIRON6[0]
        elif seg == 'coif' and ad < FA and h >= KH['chin']:                    # the face, in the brim's shadow
            if h >= -0.9: c = EYE if ad < FA - 8 else MAIL6[1]
            elif h < KH['chin'] + 0.8 and ad < 16: c = SKIN6[0]
            else: c = tone(SKINQ, lam - 0.45 - 0.3 * (ad / FA) ** 2)
        else:                                                                  # the aventail: mail round the face, over the shoulders
            c = mail_px(lam - (0.15 if seg == 'cape' else 0.0) - (0.25 if h > -0.5 else 0.0), X - cx, Y - cyi)
        B.set(X, Y, c)


HD = {'cape0': -5.6, 'cape1': -3.2, 'chin': -2.9, 'brow': 1.8}
def hood_head(B, a, face):
    cx, cyi = round(a[0]), round(a[1])
    prof = [(6.5, HD['cape0'], 'cape'), (6.2, -4.9, 'cape'), (5.2, -3.8, 'cape'), (4.6, HD['cape1'], 'cape'),
            (4.9, -1.6, 'hood'), (5.2, 0.2, 'hood'), (5.0, 1.7, 'hood'), (4.3, 2.9, 'hood'), (3.0, 3.9, 'hood'), (1.6, 4.8, 'hood'), (0.4, 5.6, 'hood')]
    back = lambda h: 0.0 if h < 1.4 else 0.95 * (h - 1.4)
    Z = _revolve(a, face, prof, back)
    FA = 50 + 14 * abs(math.sin(face)) ** 2
    for (X, Y), (z, seg, h, ad, lam, d, sps) in Z.items():
        open_ = seg == 'hood' and ad < FA and HD['chin'] - 0.4 <= h < HD['brow']
        if open_:
            if ad > FA - 9 or h > HD['brow'] - 0.6: c = tone(HOOD, lam + 0.35)   # the hood's folded edge round the opening
            elif h < -0.9 and ad < FA - 13: c = SKIN6[1] if h > HD['chin'] + 0.3 and ad < 10 else SKIN6[0]   # the jaw and mouth, just lit
            elif -0.9 <= h < -0.1 and ad < 5: c = SKIN6[1]                     # the tip of his nose
            else: c = SHADE                                                    # the dark inside
        elif seg == 'cape':                                                    # the cape: wool, its hem a shade darker, in under the hood
            c = tone(HOOD, lam - 0.1 - (0.45 if h < HD['cape0'] + 0.6 else 0.0) - (0.5 if h > -3.75 else 0.0))
        else:
            c = tone(HOOD, lam)
        B.set(X, Y, c)


def ball_head(B, a, V, J, look):
    """the head tucked in a roll, for the brigandine and leather looks: a ball turned with him (as mail_ball)"""
    cx, cy = round(a[0]), a[1]; r = 3.75 * HELM_W * (0.98 if look == 'brig' else 0.95); cyi = round(cy)
    upv = V.n([0, 1, 0]); fwv = V.n(roty([0, 0, 1], J['yaw'])); rtv = cross(upv, fwv)
    for y in range(int(cy - r * 1.2) - 1, int(cy + r * 1.2) + 2):
        for x in range(int(cx - r) - 1, int(cx + r) + 2):
            u = (x - cx) / r; w_ = -(y - cy) / (1.118 * r); q = 1 - u * u - w_ * w_
            if q < 0: continue
            s_ = math.sqrt(q); n = [u, w_ * 0.894 + s_ * 0.447, -w_ * 0.447 + s_ * 0.894]
            ly, lz, lx = dot(n, upv), dot(n, fwv), dot(n, rtv)
            lam = (-0.45 * n[0] + 0.7 * n[1]) * 0.7 + 0.5 * n[2] - 0.05
            if look == 'brig':
                if ly > 0.38: c = HIRON6[4 if lam > 0.38 else 3 if lam > -0.12 else 1]
                elif ly > 0.2: c = HIRON6[5 if lam > 0.3 else 3 if lam > -0.2 else 1]          # the brim's edge
                elif lz > 0.35 and ly > -0.5 and abs(lx) < 0.6: c = EYE if ly > -0.05 else tone(SKINQ, lam - 0.45)
                else: c = mail_px(lam, x - cx, y - cyi)
            else:
                if lz > 0.4 and -0.5 < ly < 0.45 and abs(lx) < 0.55: c = SHADE if abs(lx) < 0.42 and ly < 0.32 else tone(HOOD, lam + 0.35)
                else: c = tone(HOOD, lam)
            B.set(x, y, c)


# ---------------------------------------------------------------- the shopkeeper (KNIGHT_ARMOUR=keeper)
# The same skeleton, proportions and painter as the knight, posed by keeper_pose instead of pose: no weapon, his own idles. Kinds are
# passed to paint as 'k:<name>' (so the frame index is the key index). Per key: the breath (body, then head, a pixel), his weight
# shifting from foot to foot, a turn of the shoulders, a lean, the head's offsets and turn (look) and tilt (pitch, a nod), both hands
# (local: x his left, y up, z forward), the coin in his right hand, the eyes catching the light (0 none, 1 dim, 2 lit).
KEEP_KINDS = ['idle', 'talk', 'beckon', 'nod', 'flinch', 'glance']
KEEP_N = {'idle': 12, 'talk': 8, 'beckon': 8, 'nod': 6, 'flinch': 5, 'glance': 8}
KEEP_MS = {'idle': 150, 'talk': 120, 'beckon': [140, 110, 110, 130, 110, 110, 130, 180], 'nod': [110, 120, 220, 160, 130, 170],
           'flinch': [50, 70, 130, 180, 240], 'glance': [120, 110, 160, 300, 260, 150, 120, 160]}
K_RH = (-2.2, 14.4, 4.9)            # the right hand at rest: before his belly, a coin in its fingers
K_LH = (4.9, 13.0, 2.6)             # the left at rest: the thumb hooked in his belt by the satchel


def keeper_drv(kind, i):
    d = dict(bob=0.0, hbob=0.0, shift=0.0, yawd=0.0, lean=0.5, hx=0.0, hy=0.0, hz=0.0, look=0.0, pitch=0.0, eyes=0,
             hR=K_RH, hL=K_LH, coin=(0.0, 0.0, 0.0), legs=None)
    if kind == 'idle':                                   # breathing (he sinks a pixel, the head a beat later), his weight going from foot
        ph = 2 * math.pi * i / 12                        # to foot, and the coin: turned in his fingers, flipped once and caught
        d.update(bob=[0, 0, 0, -1, -1, -1, -1, 0, 0, 0, 0, 0][i], hbob=[0, 0, 0, 0, -1, -1, -1, -1, 0, 0, 0, 0][i], shift=0.55 * math.sin(ph),
                 yawd=math.radians(4) * math.sin(ph + 0.7))
        cy = [0, 0, 0, 0, 0, 0, 1.6, 3.6, 4.4, 3.0, 0.8, 0][i]
        d['coin'] = (0.0, cy, 0.0)
        if 5 <= i <= 10: d['hR'] = (K_RH[0], K_RH[1] + [0, 0, 0, 0, 0, 0.5, 0.9, 0.3, 0, 0.2, 0.6][i], K_RH[2])
    elif kind == 'talk':                                 # the head bobbing with the words, the left hand out palm up, opening and turning
        w = 2 * math.pi * i / 8
        d.update(hbob=[0, -0.6, 0, 0.3, 0, -0.6, 0, 0.3][i], pitch=[0, 0.25, 0, -0.15, 0, 0.25, 0, -0.15][i], yawd=math.radians(-6 + 4 * math.sin(w)),
                 hL=(4.4 + 1.2 * math.sin(w), 16.0 + 1.2 * math.sin(w + 1.1), 7.2 + 0.8 * math.cos(w)), hR=(-2.4, 14.6 + 0.6 * math.sin(w + 2.4), 5.0),
                 eyes=1 if i == 3 else 0, lean=0.8)
    elif kind == 'beckon':                               # the right hand up at his shoulder, curling twice toward himself
        cur = [0, 1, 0, 1, 0, 1, 0, 0][i]; up_ = [0.3, 1, 1, 1, 1, 1, 1, 0.4][i]
        d.update(hR=(-2.2 - 3.8 * up_ - 0.6 * cur, 14.4 + 4.6 * up_ - 1.2 * cur, 4.9 + (2.0 - 2.8 * cur) * up_), lean=0.6, yawd=math.radians(-14 * up_),
                 look=math.radians(6 * up_), hbob=-0.3 * cur, coin=None)
    elif kind == 'nod':                                  # a slow nod, a hand to his chest
        p = [0, 0.5, 1.0, 0.7, 0.3, 0][i]
        d.update(pitch=p, hbob=-1.0 * p, hz=0.5 * p, lean=0.5 + 0.6 * p, hR=(-1.9, 14.4 + 3.6 * min(1, i / 2.0) * (1 if i < 5 else 0.4), 4.9 - 0.6 * min(1, i / 2.0)))
    elif kind == 'flinch':                               # struck: he jerks back and ducks, the arms up before his face, then lowers them
        a = [0.6, 1, 1, 0.75, 0.35][i]
        d.update(lean=0.5 - 2.0 * a, hbob=-1.6 * a, bob=-0.6 * a, pitch=0.4 * a, look=math.radians(-25 * a), eyes=2 if i in (1, 2) else 0,
                 hR=(-2.4, 14.4 + 8.0 * a, 4.9 + 1.6 * a), hL=(2.6, 13.0 + 9.0 * a, 2.6 + 3.8 * a), yawd=math.radians(10 * a), coin=None)
    elif kind == 'glance':                               # a nervous look away over his right shoulder, the eyes catching the light, and back
        a = [0, 0.4, 0.85, 1, 1, 0.7, 0.3, 0][i]
        d.update(look=math.radians(-62 * a), yawd=math.radians(-10 * a), hx=-0.3 * a, eyes=[0, 0, 1, 2, 2, 1, 0, 0][i])
    return d


def keeper_pose(phase, kind, cheat=0.0):
    """the keeper's joints for one key (as pose returns them for the knight)"""
    i = int(round(phase)); D = keeper_drv(kind, i)
    J = {}
    sh = D['shift']
    aL, aR, bL, bR = -5 - 3 * sh, 6 + 3 * sh, 9 + 4 * max(0, sh), 9 + 4 * max(0, -sh)   # feet a little apart, the knees soft, the loaded leg straighter
    yaw = math.radians(5) + D['yawd'] + cheat
    for side, a, b in (('L', aL, bL), ('R', aR, bR)):
        sx = 2.7 if side == 'L' else -2.7
        hip = v(sx + 0.5 * sh, HIP_Y, 0)
        ar, br = math.radians(a), math.radians(a - b)
        out = 0.85 * (1 if side == 'L' else -1)
        knee = add(hip, [out - 0.25 * sh, -LEG_T * math.cos(ar), LEG_T * math.sin(ar)])
        ank = add(knee, [out - 0.25 * sh, -LEG_S * math.cos(br), LEG_S * math.sin(br)])
        toe = add(ank, [1.1 * (1 if side == 'L' else -1), -1.0 + 0.8 * math.sin(math.radians(max(0, -a + b * 0.3))), 2.8])
        J['hip' + side], J['knee' + side], J['ank' + side], J['toe' + side] = hip, knee, ank, toe
    low = min(J['ankL'][1], J['ankR'][1]) - 2.0
    for k in list(J): J[k] = add(J[k], [0, -low, 0])
    up = -low; bob, hbob, lean = D['bob'], D['hbob'], D['lean']
    pel = v(0.6 * sh, HIP_Y + up, 0)
    J['pelvis'] = pel
    U = lambda p, wgt=1.0: roty(p, yaw * wgt, pel)
    J['chest'] = U(v(0.7 * sh, CHEST_Y + up + bob - 0.2 * lean, 0.4 + 0.6 * lean), 0.8)
    J['neck'] = U(v(0.7 * sh, NECK_Y + up + hbob - 0.3 * lean, 0.6 + 1.0 * lean))
    J['head'] = U(v(0.7 * sh + D['hx'], HEAD_Y + up + hbob + D['hy'] - 0.4 * lean, 0.8 + 1.2 * lean + D['hz']))
    shR, shL = U(v(-SH_X + 0.7 * sh, SH_Y + up + bob - 0.25 * lean, -0.3 + 0.7 * lean)), U(v(SH_X + 0.7 * sh, SH_Y + up + bob - 0.25 * lean, -0.3 + 0.7 * lean))
    J['shR'], J['shL'] = shR, shL
    VOL = [(J['chest'], (5.1, 4.6, 4.8)), (v(0, HIP_Y + 0.2 + up, 0.0), (4.6, 3.0, 4.4)), (J['head'], (3.8 * HELM_W, 3.2 * HELM_H, 4.1 * HELM_W))]
    def body(p, m):
        best = 9.0
        for c, r in VOL:
            q = roty(sub(p, c), -yaw)
            best = min(best, math.sqrt((q[0] / (r[0] + m)) ** 2 + (q[1] / (r[1] + m)) ** 2 + (q[2] / (r[2] + m)) ** 2))
        return best
    def back(E):
        z = roty(sub(E, pel), -yaw)[2]
        return 4.0 * max(0.0, -1.2 - z) ** 2
    poleR, poleL = roty([-1, -0.45, -0.35], yaw), roty([1, -0.45, -0.35], yaw)
    lz = 0.6 * lean
    hr = U(v(D['hR'][0], D['hR'][1] + up + bob, D['hR'][2] + lz)); hl = U(v(D['hL'][0], D['hL'][1] + up + bob, D['hL'][2] + lz))
    J['elR'], J['handR'] = ik_clear(shR, hr, UPPER, FORE, poleR, body, back)
    J['elL'], J['handL'] = ik_clear(shL, hl, UPPER, FORE, poleL, body, back)
    J['coin'] = None if D['coin'] is None else add(J['handR'], list(D['coin']))
    J['grip'], J['wdir'] = J['handR'], [0.0, -1.0, 0.0]
    J['sword'] = J['wdir']; J['wedge'] = [1.0, 0.0, 0.0]; J['ballkey'] = None; J['gl'] = None
    J['body'] = body; J['yaw'] = yaw; J['cheat'] = cheat; J['bob'] = bob; J['swing'] = 0.0; J['up'] = up; J['lag'] = 0; J['U'] = U
    J['weapon'] = 'none'; J['lean'] = lean; J['drag'] = 0.0; J['flut'] = 0.0; J['roll'] = 0.0; J['fine'] = False; J['fineang'] = False
    J['K'] = D
    return J


# his head: a deep hood over a short mantle, its point falling back; inside the opening only shadow, the jaw below it lit a little
# (stubble), and when he looks up or about, two small eyes catching the light. Returns where the eyes are (drawn after the clean-up).
KH_ = {'cape0': -6.0, 'cape1': -3.3, 'chin': -3.1, 'brow': 1.9}
def keeper_head(B, a, face, K):
    pitch = K['pitch']; brow = KH_['brow'] - 1.1 * pitch; chin = KH_['chin'] - 0.5 * pitch
    prof = [(6.5, KH_['cape0'], 'cape'), (6.2, -5.2, 'cape'), (5.6, -4.2, 'cape'), (5.0, KH_['cape1'], 'cape'),
            (5.3, -1.8, 'hood'), (5.6, 0.2, 'hood'), (5.5, 1.8, 'hood'), (4.8, 2.8, 'hood'), (3.6, 3.6, 'hood'), (2.1, 4.1, 'hood'), (0.6, 4.4, 'hood')]
    back = lambda h: 0.0 if h < 0.8 else 1.5 * (h - 0.8)
    Z = _revolve(a, face, prof, back)
    FA = 44 + 14 * abs(math.sin(face)) ** 2
    eyes = []
    for (X, Y), (z, seg, h, ad, lam, d, sps) in Z.items():
        FAh = FA * (1 - 0.4 * clamp((h - (brow - 1.8)) / 1.8, 0, 1)) * (1 - 0.25 * clamp((chin + 0.6 - h) / 1.0, 0, 1))   # an arch, rounded below
        open_ = seg == 'hood' and ad < FAh and chin - 0.4 <= h < brow
        if open_:
            if ad > FAh - 7 or h > brow - 0.7: c = tone(KCLOAK, lam + 0.5)       # the hood's thick folded lip round the opening
            elif h < chin + 0.6 and ad < FAh - 14: c = SKIN6[1] if ad < 9 else SKIN6[0]   # the point of his jaw, just lit
            elif h < chin + 1.3 and ad < FAh - 13: c = KSTUB if (X + Y) % 2 else SKIN6[0]  # stubble up the jaw, into the dark
            else:
                c = SHADE
                if 0.0 <= h < 1.2 and 6 <= ad < 17 and h < brow - 0.8: eyes.append((X, Y, d, h, ad))
        elif seg == 'cape':
            c = tone(KCLOAK, lam + 0.05 - (0.3 if h > -3.7 else 0.0))
        else:
            c = tone(KCLOAK, 1.35 * lam - 0.08)
        B.set(X, Y, c)
    return eyes


# his cloak: heavy wool hung from his shoulders (under the hood's mantle) to mid-calf, open down the front, wider toward the hem, in
# long folds (the cloth's radius rippled round him, more toward the hem, so the facets fall into ridges of light and shade). Drawn as
# panels like the surcoat's skirt: the outside lit, the inside (seen through the opening, between his legs) the dark lining. The
# outside sorts over his upper arms; a hand held out before him sorts over it (see armpart). His satchel and belt pouches go with it.
def keeper_cloak(J, V, P, parts, up):
    K = J['K']; U = J['U']; lean = J['lean']
    yt = SH_Y + up + J['bob'] - 0.25 * lean - 1.0; zt = -0.3 + 0.7 * lean; yh = 4.4
    def opening(t): return 0.5 + 0.5 * t
    def ring(t, ph):
        rx = 6.3 + 2.3 * t ** 0.85; rz = 4.8 + 2.2 * t ** 0.85
        fold = 1 + (0.09 * math.cos(7 * ph + 0.8) + 0.04 * math.cos(12 * ph + 2.0)) * t ** 0.7
        y = yt + (yh - yt) * t
        z0 = zt * (1 - t) - 0.7 * t
        return U(v(0.7 * K['shift'] * (1 - t) + rx * math.sin(ph) * fold, y, z0 + rz * math.cos(ph) * fold), 0.8 * (1 - t) + 0.3 * t)
    NC, TS = 28, (0.0, 0.3, 0.62, 1.0)
    ytop_s, yhem_s = P(ring(0, math.pi))[1], P(ring(1, math.pi))[1]
    for r in range(len(TS) - 1):
        t0, t1 = TS[r], TS[r + 1]
        for j in range(NC):
            u0, u1 = j / NC, (j + 1) / NC
            ph = lambda u, t: opening(t) + u * (2 * math.pi - 2 * opening(t))
            q = [ring(t0, ph(u0, t0)), ring(t0, ph(u1, t0)), ring(t1, ph(u1, t1)), ring(t1, ph(u0, t1))]
            n3 = nrm(cross(sub(q[3], q[0]), sub(q[1], q[0])))
            n = V.n(n3); pts = [P(p_) for p_ in q]
            mid = scl(add(add(q[0], q[1]), add(q[2], q[3])), 0.25)
            edge = j == 0 or j == NC - 1
            if n[2] >= -0.05:                                                  # the outside, lit
                lam0 = n[0] * HL['x'] + n[2] * HL['z'] + 0.12
                def col(x, y, lam0=lam0, edge=edge, t1=t1, j=j):
                    g = 0.12 - 0.42 * (y - ytop_s) / max(1, yhem_s - ytop_s)
                    return tone(KCLOAK, lam0 + g + (0.3 if edge else 0.0) - (0.45 if j % 4 == 2 and t1 > 0.3 else 0.0))
                parts.append((V.depth(mid) + 3.0, (lambda pts=pts, col=col: fillpoly(B_[0], pts, lambda x, y: col(x, y))), 'cloak', V.depth(mid)))
            else:                                                              # the inside: the dark lining
                parts.append((V.depth(mid) - 0.6, (lambda pts=pts: fillpoly(B_[0], pts, lambda x, y: tone(KLINE, 0.2 - 0.5 * (y - ytop_s) / max(1, yhem_s - ytop_s)))), 'lining', V.depth(mid)))
    # the satchel on his left hip (a flap, a brass clasp), two pouches on his belt to the right
    sc = U(v(4.4, ty(15.6) + up, 2.4), 0.4); scp = P(sc)
    def satchel(scp=scp):
        blob(B_[0], scp[0], scp[1], 2.2, 1.9, KSATCH, shade=0.05, tex=lambda u, v_, x, y: (-1.0 if abs(v_ + 0.05) < 0.16 else 0.5 if v_ < -0.1 else 0))
        B_[0].set(scp[0], scp[1] + 0.4, tone(GOLD, 0.7))
    parts.append((V.depth(sc) + 0.45, satchel, 'satchel', V.depth(sc)))
    for (px, pz) in ((-2.4, 4.1), (-4.0, 2.2)):
        pc = U(v(px, ty(16.9) + up, pz), 0.4); pp = P(pc)
        parts.append((V.depth(pc) + 0.4, (lambda pp=pp: blob(B_[0], pp[0], pp[1], 1.25, 1.35, KJERK, shade=-0.05, tex=lambda u, v_, x, y: (-0.9 if v_ < -0.35 else 0))), 'pouch', V.depth(pc)))


B_ = [None]                                                     # (the buffer paint is drawing into, for the keeper's parts)
KEYES = []                                                      # (where his eyes are this frame: see keeper_head)
def keeper_decals(B, J, P, V):
    """after the clean-up (which would take single pixels for specks): the coin in his fingers or in the air, the glint of his eyes"""
    K = J['K']
    if J.get('coin') is not None and V.depth(J['handR']) > V.depth(J['chest']) - 0.5:
        x, y = (int(round(q)) for q in P(J['coin']))
        hand = P(J['handR']); air = J['coin'][1] - J['handR'][1] > 1.0
        if air:                                                                    # spinning: a bright edge or a face, outlined
            for i, j in ((-1, 0), (2, 0), (0, -1), (1, -1), (0, 1), (1, 1)):
                if B.get(x + i, y + j) is None: B.set(x + i, y + j, INK)
            B.set(x, y, (255, 226, 140)); B.set(x + 1, y, (196, 140, 52))
        else:
            B.set(x, y, (246, 210, 110)); B.set(x + 1, y, (184, 132, 48))
    if K['eyes'] and KEYES:
        for sgn in (1, -1):
            cand = [e for e in KEYES if (e[2] > 0) == (sgn > 0)]
            if not cand: continue
            X, Y, d, h, ad = min(cand, key=lambda e: abs(e[4] - 11) + 2.0 * abs(e[3] - 0.6))
            if B.get(X, Y) == SHADE: B.set(X, Y, (236, 196, 120) if K['eyes'] > 1 else (150, 112, 74))


# ---------------------------------------------------------------- his death (paint kinds 'd:<type>', KNIGHT_DEATH=1)
# The same skeleton, proportions and painter, posed by death_pose: no weapon in his hands (the game drops it as its own sprite), the
# whole body pitched about his left-right axis (as the roll turns him) once he goes over, and set down so its lowest point rests on the
# floor. Four ways to die, each its own strip, in all eight facings (the game shows the facing toward whatever killed him):
#   front   struck down from in front: he reels back a step, his knees go, he drops onto them, sways, and topples onto his face
#   thrown  a great blow takes him off his feet: thrown back through the air, onto his back, over his shoulders and down on his face
#   burn    fire or acid: hands to his helm, he folds, sinks to his knees, catches himself on his hands and curls up on the floor
#   crush   something comes down on him: he buckles under it, is driven down and lies spread flat
# Per key (local: x his left, y up, z forward): the legs (thigh angle forward, knee bend), how far the foot turns back as he kneels, the
# legs spread, the lean of the upper body, breath/head offsets, both hands, the pitch of the whole body (+ forward onto his face, -
# back) about a pivot ('feet', 'knees' or 'pelvis'), and a squash of his height once he lies flat (crushed).
DEATH_KINDS = ['front', 'thrown', 'burn', 'crush']
DEATH_N = {'front': 9, 'thrown': 8, 'burn': 8, 'crush': 4}
DEATH_MS = {'front': [90, 110, 120, 150, 260, 110, 80, 70, 200], 'thrown': [60, 90, 90, 110, 80, 80, 100, 200],
            'burn': [130, 150, 150, 220, 200, 160, 160, 300], 'crush': [70, 70, 80, 200]}


def death_drv(kind, i):
    d = dict(legs=(-6, 8, 8, 16), fk=0.0, splay=0.0, lean=0.5, bob=0.0, hbob=0.0, hR=(-5.6, 13.6, 2.4), hL=(5.6, 13.6, 2.4),
             pitch=0.0, pivot='feet', squash=1.0, yawd=0.0)
    kneel = lambda a, p, fk=60.0: dict(legs=(a, a + 3, a - p + 90, a - p + 93), fk=fk)
    if kind == 'front':
        K = [dict(legs=(-10, 12, 6, 22), lean=-1.6, hbob=0.6, hR=(-8.2, 16.4, 2.6), hL=(7.6, 18.2, 3.2), pitch=-7),     # the blow: he reels back
             dict(legs=(14, -14, 42, 26), lean=-0.6, bob=-0.5, hR=(-7.4, 13.2, 3.2), hL=(7.0, 14.4, 2.6), pitch=-4),     # a step back, the knees going
             dict(legs=(28, 26, 78, 72), lean=1.4, bob=-1.0, hbob=-0.6, hR=(-6.0, 10.6, 3.4), hL=(6.0, 10.8, 3.0)),   # sagging
             dict(kneel(4, 0), lean=1.0, hbob=-1.0, hR=(-6.2, 9.6, 1.6), hL=(6.2, 9.8, 1.4)),                         # down on his knees
             dict(kneel(4, 0), lean=2.6, hbob=-1.8, hR=(-5.2, 9.2, 3.8), hL=(5.0, 9.4, 3.4), yawd=math.radians(4)),     # swaying there
             dict(kneel(2, 22), lean=2.4, hbob=-1.6, hR=(-5.4, 11.2, 4.4), hL=(5.4, 11.4, 4.0), pitch=22, pivot='knees'),  # going over
             dict(kneel(0, 52), lean=1.4, hbob=-1.0, hR=(-5.8, 13.4, 3.4), hL=(6.6, 15.4, 4.2), pitch=52, pivot='knees'),
             dict(kneel(0, 86, 80), lean=0.2, hR=(-6.6, 12.6, 0.6), hL=(7.6, 22.6, 2.8), pitch=86, pivot='knees'),     # face down
             dict(kneel(0, 90, 85), splay=0.4, lean=0.0, hR=(-6.8, 12.2, 0.2), hL=(8.0, 23.4, 2.0), pitch=90, pivot='knees')]  # still
        d.update(K[i])
    elif kind == 'thrown':
        K = [dict(legs=(24, -6, 30, 14), lean=-1.8, hbob=0.8, hR=(-4.0, 21.0, 7.4), hL=(4.4, 22.0, 7.0), pitch=-18, pivot='pelvis'),   # struck
             dict(legs=(42, 30, 46, 52), lean=-1.0, hbob=0.6, hR=(-7.6, 25.0, 3.0), hL=(7.4, 26.0, 2.0), pitch=-46, pivot='pelvis'),  # in the air
             dict(legs=(52, 44, 62, 72), lean=-0.6, hR=(-8.8, 22.4, 0.4), hL=(8.8, 22.6, 0.2), pitch=-76, pivot='pelvis'),
             dict(legs=(34, 58, 44, 84), lean=-0.2, hR=(-9.4, 19.6, -0.6), hL=(9.2, 19.4, -1.0), pitch=-94, pivot='pelvis'),  # on his back
             dict(legs=(104, 100, 124, 126), lean=1.6, hR=(-3.6, 12.8, 6.4), hL=(3.6, 12.8, 6.4), pitch=-148, pivot='pelvis'),  # over
             dict(legs=(100, 96, 120, 122), lean=1.6, hR=(-3.6, 12.8, 6.4), hL=(3.6, 12.8, 6.4), pitch=-214, pivot='pelvis'),
             dict(legs=(36, 48, 50, 64), lean=0.6, hR=(-6.4, 19.0, 4.6), hL=(6.6, 19.4, 4.2), pitch=-262, pivot='pelvis'),     # onto his face
             dict(legs=(2, 12, 10, 26), splay=0.5, lean=0.0, hR=(-7.0, 13.4, 1.0), hL=(7.8, 23.6, 1.8), pitch=-271, pivot='pelvis')]
        d.update(K[i])
    elif kind == 'burn':
        K = [dict(legs=(-6, 8, 14, 22), lean=-0.8, hbob=0.4, hR=(-2.6, 24.6, 5.0), hL=(2.6, 24.8, 4.8)),             # hands to his helm
             dict(legs=(14, 18, 44, 48), lean=2.0, bob=-0.6, hbob=-0.8, hR=(-2.8, 23.4, 6.6), hL=(2.8, 23.6, 6.4), yawd=math.radians(-6)),
             dict(legs=(40, 36, 104, 100), lean=3.0, bob=-0.8, hbob=-1.2, hR=(-2.8, 21.6, 7.8), hL=(2.8, 21.8, 7.6), yawd=math.radians(5)),
             dict(kneel(6, 0), lean=3.4, hbob=-1.6, hR=(-2.8, 20.4, 8.4), hL=(2.8, 20.6, 8.2)),                          # on his knees
             dict(kneel(14, 20), lean=3.4, hbob=-1.6, hR=(-3.8, 13.6, 9.2), hL=(3.8, 13.8, 9.0), pitch=20, pivot='knees'), # falls forward
             dict(kneel(30, 46), lean=2.8, hbob=-1.2, hR=(-4.2, 12.0, 9.6), hL=(4.2, 12.2, 9.4), pitch=46, pivot='knees'),  # on his hands
             dict(kneel(56, 80, 70), lean=1.8, hbob=-0.8, hR=(-3.0, 15.4, 5.6), hL=(3.0, 15.6, 5.4), pitch=80, pivot='knees'),  # curled up
             dict(kneel(60, 85, 75), lean=1.8, hbob=-0.8, hR=(-3.0, 15.0, 5.2), hL=(3.0, 15.2, 5.0), pitch=85, pivot='knees')]
        d.update(K[i])
    elif kind == 'crush':
        K = [dict(legs=(36, 30, 84, 78), lean=2.6, bob=-1.0, hbob=-1.4, hR=(-4.8, 27.6, 2.2), hL=(4.8, 27.8, 2.0)),    # buckling under it
             dict(kneel(8, 44), lean=1.2, hR=(-9.0, 22.0, 2.2), hL=(9.0, 22.2, 2.0), pitch=44, pivot='knees', squash=0.82),
             dict(kneel(0, 90, 85), splay=2.0, lean=0.0, hR=(-10.2, 21.0, 0.2), hL=(10.2, 21.2, 0.0), pitch=90, pivot='knees', squash=0.62),
             dict(kneel(0, 90, 85), splay=2.5, lean=0.0, hR=(-10.6, 20.6, 0.0), hL=(10.6, 20.8, -0.2), pitch=90, pivot='knees', squash=0.52)]
        d.update(K[i])
    return d


def death_pose(phase, kind, cheat=0.0):
    """his joints for one key of a death (as pose returns them), with the whole body's pitch in J['roll'] about J['rollc']"""
    i = int(round(phase)); D = death_drv(kind, i)
    J = {}
    aL, aR, bL, bR = D['legs']
    yaw = math.radians(4) + D['yawd'] + cheat
    for side, a, b in (('L', aL, bL), ('R', aR, bR)):
        sg = 1 if side == 'L' else -1
        hip = v(2.7 * sg, HIP_Y, 0)
        ar, br = math.radians(a), math.radians(a - b)
        out = (0.85 + D['splay']) * sg
        knee = add(hip, [out, -LEG_T * math.cos(ar), LEG_T * math.sin(ar)])
        ank = add(knee, [out * 0.6, -LEG_S * math.cos(br), LEG_S * math.sin(br)])
        foot = rotx([1.1 * sg, -1.0 + 0.8 * math.sin(math.radians(max(0, -a + b * 0.3))) if D['fk'] == 0 else -1.0, 2.8], math.radians(b - a) * (1 if D['fk'] else 0) + math.radians(D['fk']), (0, 0, 0))
        J['hip' + side], J['knee' + side], J['ank' + side], J['toe' + side] = hip, knee, ank, add(ank, foot)
    low = min(J['ankL'][1], J['ankR'][1], J['kneeL'][1], J['kneeR'][1]) - 2.0
    for k in list(J): J[k] = add(J[k], [0, -low, 0])
    up = -low; bob, hbob, lean = D['bob'], D['hbob'], D['lean']
    pel = v(0, HIP_Y + up, 0)
    J['pelvis'] = pel
    U = lambda p, wgt=1.0: roty(p, yaw * wgt, pel)
    J['chest'] = U(v(0, CHEST_Y + up + bob - 0.2 * lean, 0.4 + 0.6 * lean), 0.8)
    J['neck'] = U(v(0, NECK_Y + up + hbob - 0.3 * lean, 0.6 + 1.0 * lean))
    J['head'] = U(v(0, HEAD_Y + up + hbob - 0.4 * lean, 0.8 + 1.2 * lean))
    shR, shL = U(v(-SH_X, SH_Y + up + bob - 0.25 * lean, -0.3 + 0.7 * lean)), U(v(SH_X, SH_Y + up + bob - 0.25 * lean, -0.3 + 0.7 * lean))
    J['shR'], J['shL'] = shR, shL
    VOL = [(J['chest'], (5.1, 4.6, 4.8)), (v(0, HIP_Y + 0.2 + up, 0.0), (4.6, 3.0, 4.4)), (J['head'], (3.8 * HELM_W, 3.2 * HELM_H, 4.1 * HELM_W))]
    def body(p, m):
        best = 9.0
        for c, r in VOL:
            q = roty(sub(p, c), -yaw)
            best = min(best, math.sqrt((q[0] / (r[0] + m)) ** 2 + (q[1] / (r[1] + m)) ** 2 + (q[2] / (r[2] + m)) ** 2))
        return best
    def back(E):
        z = roty(sub(E, pel), -yaw)[2]
        return 4.0 * max(0.0, -2.4 - z) ** 2
    poleR, poleL = roty([-1, -0.45, -0.35], yaw), roty([1, -0.45, -0.35], yaw)
    hr = U(v(D['hR'][0], D['hR'][1] + up + bob, D['hR'][2])); hl = U(v(D['hL'][0], D['hL'][1] + up + bob, D['hL'][2]))
    J['elR'], J['handR'] = ik_clear(shR, hr, UPPER, FORE, poleR, body, back)
    J['elL'], J['handL'] = ik_clear(shL, hl, UPPER, FORE, poleL, body, back)
    J['grip'], J['wdir'] = J['handR'], [0.0, -1.0, 0.0]
    J['sword'] = J['wdir']; J['wedge'] = [1.0, 0.0, 0.0]; J['ballkey'] = None; J['gl'] = None
    J['body'] = body; J['yaw'] = yaw; J['cheat'] = cheat; J['bob'] = bob; J['swing'] = 0.0; J['up'] = up; J['lag'] = 0; J['U'] = U
    J['weapon'] = 'none'; J['lean'] = lean; J['drag'] = 0.0; J['flut'] = 0.0; J['fine'] = False; J['fineang'] = False
    # over he goes: the whole body pitched about the pivot, then set down (or, in the air, its lowest point on the floor all the same:
    # the game lifts him), as the roll does
    roll = math.radians(D['pitch']) % (2 * math.pi)
    pts = ('hipL', 'hipR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'toeL', 'toeR', 'pelvis', 'chest', 'neck', 'head', 'shR', 'shL', 'elR', 'elL', 'handR', 'handL')
    if D['pivot'] == 'knees': c = scl(add(J['kneeL'], J['kneeR']), 0.5)
    elif D['pivot'] == 'pelvis': c = list(J['pelvis'])
    else: c = [0.0, 0.0, 0.0]
    c = [0.0, c[1], c[2]]
    rad = {'head': 4.4, 'chest': 4.2, 'pelvis': 3.2, 'toeL': 0.6, 'toeR': 0.6, 'handR': 1.4, 'handL': 1.4, 'elR': 1.6, 'elL': 1.6}
    sq = D['squash']
    lowy = min(rotx(J[k], roll, c)[1] * sq - rad.get(k, 2.0) * sq for k in pts)
    sh = (0.6 - lowy) / sq
    for k in pts + ('grip',): J[k] = add(J[k], [0, sh, 0])
    J['up'] = up + sh; J['roll'] = roll; J['rollc'] = add(c, [0, sh, 0]); J['squash'] = sq
    J['death'] = D
    return J


_NUDGE = {}
def anim_nudge(theta, kind, weapon):
    """how far (0, 2.5 or 4.5) and which way to move the hands sideways on screen for a whole animation in one direction: the least that
    shows every holding hand in every frame (or the most that helps)"""
    key = (round(theta, 4), kind, weapon)
    if key in _NUDGE: return _NUDGE[key]
    if weapon == 'sword' and kind in ('idle', 'walk', 'run'):
        _NUDGE[key] = (0.0, 1); return _NUDGE[key]                     # (the hold at rest is drawn as chosen: no nudging)
    if ARMOUR != 'plate':                                               # (every other look keeps the plate's holds exactly: decided on the plate)
        was = ARMOUR; set_armour('plate')
        try: res = anim_nudge(theta, kind, weapon)
        finally: set_armour(was)
        _NUDGE[key] = res; return res
    _NUDGE[key] = (0.0, 1)                                              # (while it is worked out)
    V = View(theta); Z = [0.0, 0.0, 0.0]
    frames = [paint(theta, ph, kind, weapon, Z) for ph in range(NFRAMES[kind])]
    held = [f for f in frames if f['holding']]
    if all(f['held_ok'] for f in held): return (0.0, 1)
    sgn = paint(theta, 0, 'idle', weapon, Z)['side'] if kind != 'idle' else frames[0]['side']   # one way for every animation this way
    res = (4.5, sgn)
    for amt in (2.5, 4.5):
        if all(paint(theta, ph, kind, weapon, scl([V.c, 0.0, V.s], amt * sgn))['held_ok'] for ph, f in enumerate(frames) if f['holding']):
            res = (amt, sgn); break
    _NUDGE[key] = res
    return res


# ---------------------------------------------------------------- the weapons, drawn as pixel art in the frame's own pixels
# Each weapon is a model along its axis, in art pixels from the main hand's grip: pieces with a start and an end along the axis, a half-width
# across the flat and a half-thickness, a material and a way of shading. In each frame the axis is projected, snapped to the nearest clean
# pixel angle (straight, 2:1, 1:1, 1:2) and each piece drawn as wide as it shows from this side: a blade seen flat is three pixels, seen edge
# on a single bright line. The weapon is re-drawn pixel by pixel as it turns; nothing is stretched. Pieces later in the list are drawn over
# earlier ones; the small fittings (grip, guard, pommel, socket) last.
WMODEL = {
    'sword':   [('blade', 3.4, 15.4, 1.3, 1.2, 0.3, 'blade', 'blade'), ('blade', 15.4, 18.4, 1.2, 0.0, 0.3, 'blade', 'blade'),
                ('grip', -2.3, 2.3, 0.5, 0.5, 0.5, 'leather', 'rod'), ('guard', 2.4, 3.4, 3.4, 3.4, 0.6, 'gold', 'bar'),
                ('pommel', -3.8, -2.4, 0.95, 0.95, 0.95, 'gold', 'ball')],
    'halberd': [('shaft', -11.0, 20.0, 0.5, 0.5, 0.5, 'wood', 'rod'), ('spike', 23.5, 33.0, 0.9, 0.0, 0.35, 'blade', 'blade'),
                ('grip', -2.4, 2.4, 0.5, 0.5, 0.5, 'leather', 'rod'), ('langet', 19.6, 23.6, 0.75, 0.75, 0.75, 'iron', 'rod'),
                ('butt', -12.4, -11.0, 0.75, 0.75, 0.75, 'iron', 'rod')],
    'spear':   [('shaft', -19.4, 11.4, 0.5, 0.5, 0.5, 'wood', 'rod'), ('head', 13.2, 16.8, 0.9, 1.6, 0.3, 'blade', 'blade'),
                ('head', 16.8, 24.4, 1.6, 0.0, 0.3, 'blade', 'blade'), ('grip', -2.4, 2.4, 0.5, 0.5, 0.5, 'leather', 'rod'),
                ('socket', 11.2, 13.4, 0.85, 0.85, 0.85, 'iron', 'rod'), ('butt', -20.6, -19.4, 0.5, 0.1, 0.5, 'iron', 'rod')],
}
# the halberd slung on his back is drawn a little short in the shaft (whole, it would stand from his heels to well over his helm)
WMODEL['halberd_back'] = [('shaft', -3.0, 20.0, 0.5, 0.5, 0.5, 'wood', 'rod'), ('spike', 23.5, 33.0, 0.9, 0.0, 0.35, 'blade', 'blade'),
                          ('langet', 19.6, 23.6, 0.75, 0.75, 0.75, 'iron', 'rod'), ('butt', -4.4, -3.0, 0.75, 0.75, 0.75, 'iron', 'rod')]
WMODEL_ACCENT = ('grip', 'guard', 'pommel', 'socket', 'butt', 'langet')
# the halberd's axe and its back fluke: plates in the plane of the shaft and the side the edge faces, as (along, out from the shaft)
AXE = [(20.4, 0.5), (19.0, 6.4), (20.4, 8.4), (24.0, 9.0), (27.6, 8.4), (29.0, 6.4), (27.6, 0.5)]
FLUKE = [(22.6, -0.5), (25.0, -4.6), (26.4, -0.5)]
LIGHT2 = (-0.55, -0.835)                                            # toward the light, on screen
CLEAN = [q * 90 + o for q in range(4) for o in (0.0, 26.565, 45.0, 63.435)] + [360.0]
MATS = None


# a finer set for the sword swaying at rest and on the move: 1:3 and 2:3 slopes as well, so a few degrees of sway steps a pixel
CLEAN_FINE = [q * 90 + o for q in range(4) for o in (0.0, 18.435, 26.565, 33.69, 45.0, 56.31, 63.435, 71.565)] + [360.0]


def snap_dir(ux, uy, fine=False):
    a = math.degrees(math.atan2(uy, ux)) % 360
    b = math.radians(min(CLEAN_FINE if fine else CLEAN, key=lambda c: abs(c - a)))
    return math.cos(b), math.sin(b)


def _inpoly(x, y, pts):
    c = False
    for i in range(len(pts)):
        (ax, ay), (bx, by) = pts[i], pts[(i + 1) % len(pts)]
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay): c = not c
    return c


def raster_weapon(weapon, gx, gy, us, Ls, fs, ns, wv, zg, dzu, dzw):
    """the weapon's pixels: {(x, y): (colour, depth, piece, along)} in screen pixels about the feet. Drawn as a pixel artist draws a blade
    at an angle: a clean centre line stepped along its major axis, and parallel copies of it one pixel over for its width (the lit edge
    toward the light, the shaded edge away). (gx, gy) is the grip on a pixel, us the snapped axis on screen, Ls its pixels per unit,
    fs/ns/wv the flat, thickness and edge-side axes on screen."""
    M = {'gold': GOLD, 'leather': LEATHER, 'wood': WOOD, 'iron': DSTEEL, 'blade': BLADE, 'steel': STEEL}
    px_, py_ = -us[1], us[0]
    sg = 1 if px_ * LIGHT2[0] + py_ * LIGHT2[1] > 0 else -1                 # the side of the axis toward the light
    fp = abs(fs[0] * px_ + fs[1] * py_)
    if abs(us[0]) > abs(us[1]) + 1e-6: o = (0, 1 if py_ > 0 else -1)      # one pixel over, across the line: up/down for a shallow line,
    else: o = (1 if px_ > 0 else -1, 0)                                    # left/right for a steep one
    lo = o if sg > 0 else (-o[0], -o[1]); so = (-lo[0], -lo[1])            # toward the light, and away from it
    Lc = max(Ls, 0.2)
    out = {}
    def put(x, y, c, a, nm):
        if (x, y) in out and out[(x, y)][2] in ('guard', 'pommel') and nm not in ('guard', 'pommel'): return   # the accents stay whole
        out[(x, y)] = (c, zg + a * dzu, nm, a)
    # one centre line for the whole weapon, a pixel per step along its major axis, so no piece ever breaks from the next; each step takes
    # the piece found there (the accents over the rest)
    mj = 0 if abs(us[0]) >= abs(us[1]) - 1e-6 else 1
    um = abs(us[mj]); slope = us[1 - mj] / um; sx_ = 1 if us[mj] > 0 else -1
    per = Lc * um                                                       # pixels along the major axis per unit
    pieces = WMODEL.get(weapon, [])
    amin, amax = min(p[1] for p in pieces), max(p[2] for p in pieces)
    plain = [p for p in pieces if p[7] in ('blade', 'rod')]
    order = sorted(plain, key=lambda p: 0 if p[0] in WMODEL_ACCENT else 1)
    special = {}                                                        # a guard and a pommel each get one step of their own, the nearest
    for p in pieces:                                                    # to their middle, however short the weapon is drawn
        if p[7] in ('bar', 'ball'): special[int(round((p[1] + p[2]) / 2 * per))] = p
    prev = None
    def fill(X, Y, c, a, nm):                                           # a diagonal step in a thin line: the corner filled on the lit side,
        if prev is None or X == prev[0] or Y == prev[1]: return         # so the outline never checkers it
        mx, my = (X + prev[0]) / 2, (Y + prev[1]) / 2
        c1, c2 = (X, prev[1]), (prev[0], Y)
        cc = c1 if (c1[0] - mx) * lo[0] + (c1[1] - my) * lo[1] > (c2[0] - mx) * lo[0] + (c2[1] - my) * lo[1] else c2
        if cc not in out: put(cc[0], cc[1], c, a, nm)
    for i in range(int(math.floor(amin * per)) - 1, int(math.ceil(amax * per)) + 2):
        a = i / per
        pc = special.get(i) or next((p for p in order if p[1] - 1e-6 <= a <= p[2] + 1e-6), None)
        if pc is None:                                                  # between pieces (where a guard is, on another step): the nearest
            near = min(plain, key=lambda p: max(p[1] - a, a - p[2], 0))
            if max(near[1] - a, a - near[2], 0) > 1.4: continue
            pc = near
        nm, a0, a1, wf0, wf1, wt, mat, sty = pc; T = M[mat]
        t = (a - a0) / (a1 - a0) if a1 > a0 else 0.0; wf = wf0 + (wf1 - wf0) * t
        m = i * sx_; n_ = int(math.floor(i * slope + 0.5))
        X, Y = (gx + m, gy + n_) if mj == 0 else (gx + n_, gy + m)
        if sty == 'blade':
            if wf >= 0.62:                                              # full width: three pixels, every frame, flat or turned
                if fp >= 0.45: c_lo, c_c, c_so = BLADE[4], BLADE[5], BLADE[2]     # flat: a lit edge, the bright ridge, a shaded edge
                else: c_lo, c_c, c_so = BLADE[5], BLADE[3], BLADE[1]               # turned: the bright edge toward the light, darker flat
                put(X + lo[0], Y + lo[1], c_lo, a, nm); put(X + so[0], Y + so[1], c_so, a, nm); put(X, Y, c_c, a, nm)
            elif wf >= 0.3:                                             # narrowing to the point
                put(X, Y, BLADE[5], a, nm); put(X + so[0], Y + so[1], BLADE[3], a, nm)
            else:
                put(X, Y, BLADE[5], a, nm); fill(X, Y, BLADE[4], a, nm)
        elif sty == 'rod':
            if wf <= 0.85:
                c = T[1] if mat == 'leather' and i % 2 else T[3]
                put(X, Y, c, a, nm); fill(X, Y, T[4] if mat != 'leather' else T[2], a, nm)
            else: put(X + lo[0], Y + lo[1], T[4], a, nm); put(X + so[0], Y + so[1], T[1], a, nm); put(X, Y, T[3], a, nm)
        elif sty == 'bar':                                              # the guard: a bar across the blade, two pixels deep on a diagonal
            hw = int(round(wf * (0.6 + 0.4 * fp)))
            pq = snap_dir(px_, py_)
            for k in range(-hw, hw + 1):
                c = T[5] if k == 0 else T[4] if k * sg > 0 else T[2]
                bx, by = int(round(X + pq[0] * k)), int(round(Y + pq[1] * k))
                put(bx, by, c, a, nm)
                if abs(pq[0]) > 0.2 and abs(pq[1]) > 0.2:               # on a diagonal: a second pixel toward the grip joins it up
                    put(bx - sx_, by, T[3], a, nm) if mj == 0 else put(bx, by - sx_, T[3], a, nm)
        elif sty == 'ball':                                             # the pommel: a little knob
            for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
                put(X + dx - (1 if us[0] > 0 else 0), Y + dy - (1 if us[1] > 0 else 0), T[4] if dx + dy == 0 else T[2] if dx + dy == 2 else T[3], a, nm)
        prev = (X, Y)
    if weapon.startswith('halberd'):                                            # the axe and the fluke: plates beside the shaft
        U = (us[0] * Lc, us[1] * Lc); Wv = list(wv)
        det = U[0] * Wv[1] - U[1] * Wv[0]
        if abs(det) < 0.35:                                                     # edge on: given a sliver of width so it never vanishes
            k = 0.35 * (1 if (Wv[0] * px_ + Wv[1] * py_) >= 0 else -1); Wv = [Wv[0] + px_ * k, Wv[1] + py_ * k]; det = U[0] * Wv[1] - U[1] * Wv[0]
        wl = math.hypot(*Wv) or 1.0
        lit = (Wv[0] * LIGHT2[0] + Wv[1] * LIGHT2[1]) > 0
        R_ = 12
        for y in range(int(gy + U[1] * 25) - R_ - 8, int(gy + U[1] * 25) + R_ + 9):
            for x in range(int(gx + U[0] * 25) - R_ - 8, int(gx + U[0] * 25) + R_ + 9):
                qx, qy = x - gx, y - gy
                aa = (qx * Wv[1] - qy * Wv[0]) / det; bb = (U[0] * qy - U[1] * qx) / det
                if _inpoly(aa, bb, AXE):
                    edge = not _inpoly(aa, bb + 1.1 / wl, AXE)
                    c = (236, 244, 252) if edge else STEEL[1] if bb < 1.6 else STEEL[4] if lit else STEEL[3]
                    out[(x, y)] = (c, zg + aa * dzu + bb * dzw, 'axe', aa)
                elif _inpoly(aa, bb, FLUKE):
                    out[(x, y)] = (BLADE[3] if lit else BLADE[2], zg + aa * dzu + bb * dzw, 'fluke', aa)
    # the outline, black, as the reference draws its weapons: one pixel round the whole, as near as the piece it outlines
    ring = {}
    for (x, y), (c, z, nm, a) in out.items():
        for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (x + i, y + j)
            if q in out: continue
            if q not in ring or z > ring[q][1]: ring[q] = (INK, z, 'outline', a)
    out.update(ring)
    return out


def draw_weapon(weapon, J, V, g3, sd):
    """the weapon for one frame, in buffer pixels: its axes from the pose, projected, the axis snapped to a clean pixel angle"""
    P = V.p
    gs = P(g3); t = V.n(sd); vx, vy = t[0], -t[1] + 0.5 * t[2]; Ls = math.hypot(vx, vy)
    if J.get('fine'): Ls = SWORD_REST_LEN                      # at rest and on the move the sword keeps one length, as a drawn sprite does
    us = snap_dir(vx, vy, bool(J.get('fine') or J.get('fineang'))) if Ls > 1e-4 else (0.0, 1.0)
    if weapon == 'sword':                                    # the blade's flat: its edges in line with the knuckles, as the grip holds it
        fa = sub(J['handR'], J['elR']); f = sub(fa, scl(sd, dot(fa, sd)))
    elif weapon.startswith('halberd'):
        f = J['wedge']
    else:
        f = cross(sd, [0, 1, 0])
    if norm(f) < 1e-3: f = cross(sd, [1, 0, 0])
    f = nrm(f); n = cross(sd, f)
    sv = lambda q: (lambda a: (a[0], -a[1] + 0.5 * a[2]))(V.n(q))
    wv = sv(J['wedge']) if weapon.startswith('halberd') else (0.0, 0.0)
    gx, gy = round(gs[0]), round(gs[1])
    pix = raster_weapon(weapon, gx, gy, us, Ls, sv(f), sv(n), wv, V.depth(g3), V.dn(sd), V.dn(J['wedge']))
    return {(x + OX, y + OY): v_ for (x, y), v_ in pix.items() if 0 <= x + OX < BW and 0 <= y + OY < BH}, {'u': us, 'L': Ls}


# ---------------------------------------------------------------- the scabbard
SCABL = q3(ramp(0x46291e)); SCAB_LEN = 14.0
for _c in ramp(0x46291e): SEL.setdefault(_c, ramp(0x46291e)[0])
SCAB_DIR = (0.42, -0.7, -0.58)                          # (his left, up, forward): mouth to tip, down and back and a little out
def scabbard_line(J, kind, phase):
    """the scabbard's mouth and its axis (mouth to tip) in the frame's local coordinates, turned with his hips; it swings a beat behind
    the stride (pitched back as his left thigh comes forward) and settles as he breathes"""
    up = J['up']; U = J['U']
    if kind == 'walk': sw = math.cos(2 * math.pi * (phase - 1.0) / 8); pitch, roll_ = 9 * sw, 3 * sw
    elif kind == 'run': sw = math.cos(2 * math.pi * (phase - 1.0) / 8); pitch, roll_ = 15 * sw, 6 * sw
    elif kind == 'attack': pitch, roll_ = (0, -4, -10, -12, -6, -2)[int(phase)], (0, 2, 6, 6, 3, 1)[int(phase)]
    elif kind == 'roll': pitch, roll_ = 0, 0
    else: pitch, roll_ = tab((0, 0, 1, 1.5, 1, 0), phase, 6), 0
    d = list(SCAB_DIR)
    if J.get('death'):                                                            # down: it falls in along his legs (not up off his back)
        k = clamp(abs(math.sin(J['roll'])) * 1.3, 0, 1); d = nrm([d[0], d[1], d[2] * (1 - k) + 0.25 * k])
    d = rotx(d, math.radians(pitch), (0, 0, 0))                                   # (pitch: about his left-right axis; + swings the tip down/forward)
    c, s_ = math.cos(math.radians(roll_)), math.sin(math.radians(roll_)); d = [d[0] * c - d[1] * s_, d[0] * s_ + d[1] * c, d[2]]
    m = U(v(4.8, ty(18.1) + up, 1.2), 0.4); d = nrm(roty(d, J['yaw'] * 0.4))
    return m, d


# per weapon: from the grip to the head (its reach), and its swing effect
WSPEC = {
    'sword':   {'reach': 18.4, 'smear_r': 18.0, 'smear_w': 9.0},
    'flail':   {'reach': FLAIL_TIP, 'smear_r': 0, 'smear_w': 0},
    'halberd': {'reach': 33.0, 'smear_r': 26.0, 'smear_w': 11.0},
    'spear':   {'reach': 24.4, 'smear_r': 24.4, 'smear_w': 0},
}
SWORD_REACH = WSPEC['sword']['reach']
LOWER = ('legL', 'legR', 'tabard', 'belt')
SWORD_REST_LEN = 0.8                                   # its length on screen (pixels a unit) in the idle, walk and run
# (his left, up, forward): see rest_dir. Side on, the point trails behind him (pointing forward from the fist it read as a knife);
# 'far' is side on with the sword hand on the far side, trailing a little flatter so the point clears his cape
REST_SLANT = {'front': (-0.42, -0.82, -0.28), 'side': (-0.16, -0.72, -0.68), 'far': (-0.12, -0.58, -0.8), 'back': (-0.55, -0.8, -0.1)}
REST_DOWN = (0.26, -0.74, 0.62)                        # (his left, up, forward): the sword at rest, one hold from every side: a normal grip, the blade carrying on the line of
                                                       # his forearm, point down and forward and tilted in toward his middle (straight down from the fist it read as a cane seen
                                                       # from the front; trailing behind the fist, as a reverse, knife grip)
REST_BACK_IN = -0.18                                   # the same, seen from behind: a touch out from his leg (see rest_dir)
REST_COCK = (0.15, 0.45)                               # the wrist: the hanging blade's point a touch forward, and in toward his legs


# ---------------------------------------------------------------- swing effects that shine
SH_EDGE, SH_CORE, SH_MID, SH_TAIL = (255, 255, 255), (246, 252, 255), (196, 236, 255), (112, 196, 255)
SH_GLOW, SH_INNER = (150, 214, 255), (92, 164, 236)


class _Fx:
    """an effect layer that remembers how near each of its pixels is, so it can pass behind the knight in one place and in front in another"""
    def __init__(self, im): self.im = im; self.p = im.load(); self.z = {}; self.cz = 0.0
    def put(self, x, y, c, a):
        X, Y = int(round(x)) + FX, int(round(y)) + FY
        if 0 <= X < W and 0 <= Y < H and a > self.p[X, Y][3]: self.p[X, Y] = tuple(c) + (int(a),); self.z[(X, Y)] = self.cz
    def set(self, x, y, c):
        if c: self.put(x, y, c[:3], c[3])


def _glint(fx, x, y, big):
    fx.put(x, y, SH_EDGE, 255)
    for k in ((1, 2) if big else (1,)):
        for i, j in ((k, 0), (-k, 0), (0, k), (0, -k)): fx.put(x + i, y + j, (255, 252, 226), 235 if k == 1 else 170)
    if big:
        for i, j in ((1, 1), (-1, 1), (1, -1), (-1, -1)): fx.put(x + i, y + j, SH_MID, 110)


def shine_band(outer, inner, tv, zs, flash=False):
    """the smear where the edge passed, as pixel art draws one: a solid crescent in stepped tones (a white-hot leading half, a bright
    sky-blue middle, a deeper blue tail), a white rim along its outer edge with a pale glow outside it, a blue line along its inner edge,
    glints at its head; on the frame the blow lands, a flash at the head"""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); fx = _Fx(im)
    for i in range(len(outer) - 1):
        t = tv[i + 1]; fx.cz = zs[i + 1]
        col, al = (SH_CORE, 255) if t > 0.55 else (SH_MID, 255) if t > 0.28 else (SH_TAIL, 225)
        fillpoly(fx, [outer[i], outer[i + 1], inner[i + 1], inner[i]], lambda x, y, col=col, al=al: col + (al,))
    def edge(pts, col, al, t0, off=None):
        for i in range(len(pts) - 1):
            a_, b_ = pts[i], pts[i + 1]; t = tv[i + 1]; fx.cz = zs[i + 1]
            if t < t0: continue
            n = max(1, int(max(abs(b_[0] - a_[0]), abs(b_[1] - a_[1])) * 2))
            for j in range(n + 1):
                u = j / n
                x_, y_ = a_[0] + (b_[0] - a_[0]) * u, a_[1] + (b_[1] - a_[1]) * u
                if off is not None:                                         # pushed one pixel outward, away from the inner edge
                    q = inner[i + 1]; dx, dy = x_ - q[0], y_ - q[1]; L = math.hypot(dx, dy) or 1; x_, y_ = x_ + dx / L * off, y_ + dy / L * off
                X, Y = int(round(x_)) + FX, int(round(y_)) + FY
                if 0 <= X < W and 0 <= Y < H and (off is None or fx.p[X, Y][3] == 0):
                    fx.p[X, Y] = tuple(col) + (al,); fx.z[(X, Y)] = fx.cz
    edge(outer, SH_GLOW, 150, 0.3, off=1.0)                                # the glow just outside it
    edge(inner, SH_INNER, 235, 0.2)
    edge(outer, SH_EDGE, 255, 0.15)
    fx.cz = zs[-1]; _glint(fx, *outer[-1], True)
    fx.cz = zs[len(outer) // 2]; _glint(fx, *outer[len(outer) // 2], False)
    if flash:                                                               # the blow lands: a four-pointed flash at the head, sparks
        hx, hy = outer[-1]; fx.cz = zs[-1] + 50
        for (dx, dy), L in (((1, 0), 6), ((-1, 0), 6), ((0, 1), 4), ((0, -1), 4)):
            for j in range(1, L + 1): fx.put(hx + dx * j, hy + dy * j, SH_EDGE if j < L - 1 else SH_MID, 255 if j < L else 200)
        for (dx, dy) in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
            for j in (1, 2): fx.put(hx + dx * j, hy + dy * j, (255, 244, 190), 255 if j == 1 else 200)
        for k in range(5):
            a = math.radians(30 + k * 72); fx.put(hx + math.cos(a) * 5, hy + math.sin(a) * 4, (255, 236, 150), 255)
    return fx


def dust_puff(fx, x0, y0, r, al=230):
    """a puff of dust as pixel art: a round cluster lit on its upper left, mid in the body, shaded below"""
    for y in range(int(math.floor(y0 - r)) - 1, int(math.ceil(y0 + r)) + 2):
        for x in range(int(math.floor(x0 - r)) - 1, int(math.ceil(x0 + r)) + 2):
            dx, dy = x - x0, (y - y0) * 1.25
            if dx * dx + dy * dy > r * r: continue
            k = -dx * 0.5 - dy * 0.8
            c = (238, 228, 206) if k > r * 0.35 else (206, 190, 162) if k > -r * 0.45 else (160, 142, 118)
            fx.put(x, y, c, al)


def shine_trail(pts2, r, zs):
    """the flail ball's path: a fat streak that thickens and brightens toward the ball, a hot core, a glint at its head"""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); fx = _Fx(im)
    k0 = len(pts2) // 3; pts2 = pts2[k0:]; zs = zs[k0:]
    if pts2:                                                                 # it trails the ball: stop short of it, never over it
        hx, hy = pts2[-1]
        keep = [i for i, (x, y) in enumerate(pts2) if math.hypot(x - hx, y - hy) > r + 2.2]
        if keep: pts2 = pts2[:keep[-1] + 1]; zs = zs[:keep[-1] + 1]
    n = len(pts2)
    for i, (x, y) in enumerate(pts2):
        t = (i + 1) / max(1, n); fx.cz = zs[i]
        rr = 0.3 + (r - 0.9) * t * t
        col = SH_TAIL if t < 0.35 else SH_MID if t < 0.75 else SH_CORE
        for yy in range(int(y - rr) - 1, int(y + rr) + 2):
            for xx in range(int(x - rr) - 1, int(x + rr) + 2):
                if (xx - x) ** 2 + (yy - y) ** 2 <= rr * rr: fx.put(xx, yy, col, 150 + 105 * t if t > 0.3 else 0)
        if t > 0.5: fx.put(x, y, SH_EDGE, 200)
    return fx


def shine_thrust(P, g3, sd, reach, phase, V):
    """the spear's thrust: speed lines streaming back from the point, and a glint at the point"""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); fx = _Fx(im)
    t3 = add(g3, scl(sd, reach)); b3 = add(g3, scl(sd, reach - (14 if phase == 1 else 18)))
    tip = P(t3); back = P(b3); zt, zb = V.depth(t3), V.depth(b3)
    dx, dy = tip[0] - back[0], tip[1] - back[1]; L = math.hypot(dx, dy) or 1
    nx, ny = -dy / L, dx / L
    for off, a0 in ((0, 1.0), (2.2, 0.75), (-2.2, 0.75)):
        n = int(L * 2) + 1
        for j in range(n + 1):
            u = j / n; fx.cz = zb + (zt - zb) * u * a0
            x, y = back[0] + dx * u * a0 + nx * off, back[1] + dy * u * a0 + ny * off
            fx.put(x, y, SH_EDGE if (off == 0 and u > 0.5) else SH_MID, 60 + 170 * u)
    fx.cz = zt; _glint(fx, *tip, True)
    return fx


def shine_impact(fx, p, z):
    """where a heavy blow lands: a burst of chunky dust puffs thrown out round it, sparks streaking up and out, a flash"""
    fx.cz = z; x0, y0 = p
    for k in range(7):
        a = math.radians(-20 + k * 40 + 180 * (k % 2))
        dust_puff(fx, x0 + math.cos(a) * 6.5, y0 + math.sin(a) * 2.6, 1.9 if k % 2 else 1.5)
    for a, L in ((-150, 4), (-118, 5), (-90, 6), (-62, 5), (-30, 4)):
        r = math.radians(a)
        for j in range(1, L + 1):
            fx.put(x0 + math.cos(r) * (1 + j), y0 + math.sin(r) * (1 + j) * 0.9, (255, 255, 255) if j == L else (255, 236, 150), 255)
    _glint(fx, x0, y0 - 1, True)


def compose(fr, Z):
    """a finished frame Z times the art's size: the swing effect where it passes behind him, the knight with his weapon, the effect over him"""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    if fr.get('smear_back') is not None: im.alpha_composite(fr['smear_back'])
    im.alpha_composite(fr['body'])
    if fr.get('smear') is not None: im.alpha_composite(fr['smear'])
    return im.resize((W * Z, H * Z), Image.NEAREST) if Z != 1 else im


DIRS = {'S': 0, 'SE': 45, 'E': 90, 'NE': 135, 'N': 180, 'NW': -135, 'W': -90, 'SW': -45}
ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']                       # rows of the sheet; S faces the camera
KINDS = ['idle', 'walk', 'run', 'roll', 'attack']
COLS = [(k, i) for k in KINDS for i in range(NFRAMES[k])]          # idle 1-6, walk 1-8, run 1-8, roll 1-7, attack 1-6
KFROM = {k: sum(NFRAMES[q] for q in KINDS[:KINDS.index(k)]) for k in KINDS}


def shadow_img():
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); p = im.load()
    for y in range(H):
        for x in range(W):
            d = ((x + 0.5 - FX) / 8.6) ** 2 + ((y + 0.5 - FY - 0.5) / 2.4) ** 2
            if d <= 1: p[x, y] = (20, 18, 32, 110 if d < 0.5 else 70)
    return im


def ground(w, h, seed=7):
    """a patch of top-down grass with a few stones, for the previews"""
    import random
    rnd = random.Random(seed)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 255)); p = im.load()
    G = ramp(0x4f7a3a)
    for y in range(h):
        for x in range(w):
            n = rnd.random(); p[x, y] = (G[3] if n < 0.8 else G[2] if n < 0.94 else G[4]) + (255,)
    for _ in range(w * h // 80):
        x, y = rnd.randrange(1, w - 1), rnd.randrange(1, h - 1)
        p[x, y] = G[4] + (255,); p[x, y - 1] = G[4] + (255,); p[x - 1, y + 1] = G[2] + (255,); p[x + 1, y + 1] = G[2] + (255,)
    S = ramp(0x8a8f96)
    for _ in range(w * h // 900):
        x, y = rnd.randrange(2, w - 5), rnd.randrange(2, h - 4)
        for dx, dy, i in ((1, 0, 4), (2, 0, 4), (0, 1, 4), (1, 1, 5), (2, 1, 3), (3, 1, 3), (0, 2, 3), (1, 2, 3), (2, 2, 2), (3, 2, 2), (1, 3, 1), (2, 3, 1)):
            p[x + dx, y + dy] = S[i] + (255,)
    return im


def gif(frames, path, ms):
    pal = [f.convert('P', palette=Image.ADAPTIVE, colors=96) for f in frames]
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=ms, loop=0, disposal=2)


def gif(frames, path, ms):
    pal = [f.convert('P', palette=Image.ADAPTIVE, colors=128) for f in frames]
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=ms, loop=0, disposal=2)


WEAPONS = ['sword', 'flail', 'halberd', 'spear']


PROJ_F = 52
def projectile_sheet(shadow=False):
    """the javelin in flight at 16 angles (0 = up, clockwise), drawn as in the frames, its grip at each frame's centre (native size);
    with shadow, its shadow on the ground: the same shape, flat and dark"""
    im = Image.new('RGBA', (PROJ_F * 16, PROJ_F), (0, 0, 0, 0)); p = im.load()
    for k in range(16):
        a = math.radians(k * 22.5); us = snap_dir(math.sin(a), -math.cos(a))
        pix = raster_weapon('spear', 0, 0, us, 1.0, (-us[1], us[0]), (0.0, 0.0), (0.0, 0.0), 0.0, 0.0, 0.0)
        for (x, y), (c, *_r) in pix.items():
            X, Y = k * PROJ_F + PROJ_F // 2 + x, PROJ_F // 2 + y
            if k * PROJ_F <= X < (k + 1) * PROJ_F and 0 <= Y < PROJ_F:
                if shadow:
                    if _r[1] != 'outline': p[X, Y] = (20, 18, 32, 96)
                else: p[X, Y] = c + (255,)
    return im


def anims(weapon):
    A = {k: {'from': KFROM[k], 'frames': NFRAMES[k], 'ms': (KIND_MS[k][0] if len(set(KIND_MS[k])) == 1 else KIND_MS[k]), 'loop': k in ('idle', 'walk', 'run')}
         for k in ('idle', 'walk', 'run', 'roll')}
    A['attack'] = {'from': KFROM['attack'], 'frames': 6, 'ms': WEAPON_KEYS[weapon]['ms'], 'loop': False}
    return A


# ---------------------------------------------------------------- what he carries on his back
# The weapon not in his hand rides on his back: the halberd slung across it (the head over his left shoulder, the butt by his right
# calf), the flail's handle up behind his left shoulder with the chain and ball hanging down his back, both on a strap from his right
# shoulder to his left hip. Drawn once per facing against his standing pose, lit and outlined as the frames are, and split pixel by
# pixel into what lies beyond his body (drawn under the frame) and what lies on our side of it (drawn over it). The game rides them
# on his chest point frame by frame (gear_per_frame), so they bob and lean with him.
BACK_COLS = ['flail_under', 'flail_over', 'halberd_under', 'halberd_over']
STRAPB = q3(ramp(0x7a5030))
def back_layers(theta):
    fr = paint(theta, 0, 'idle', 'sword'); B, J = fr['B'], fr['J']
    V = View(theta); P = V.p
    U = lambda p: roty(p, J['yaw'] * 0.8, J['pelvis']); up = J['up']
    L = lambda x, y, z: U(v(x, y + up, z))
    out = {}
    def merge(pix):
        for k, (c, z) in pix.items():
            if k not in out or z > out[k][1]: out[k] = (c, z)
    def painted(fn, z):
        b = Buf(); fn(b); return {(x - OX, y - OY): (b.d[y][x], z) for y in range(BH) for x in range(BW) if b.d[y][x] is not None}
    def strap(b):                                                           # (only ever seen on his back: see the split below)
        a, c_ = P(L(-4.4, 20.4, -4.9)), P(L(3.9, 12.6, -4.6))
        cap(b, a[0], a[1], 0.75, c_[0], c_[1], 0.75, STRAPB, shade=0.1)
    res = {}
    for weapon in ('flail', 'halberd'):
        out = {}
        sp = painted(strap, V.depth(L(0, 16.5, -4.8)))
        if weapon == 'halberd':
            d = nrm(roty([0.4, 0.9, -0.06], J['yaw'] * 0.8)); g3 = L(-3.4, 7.3, -6.0)
            wedge = nrm(cross(d, roty([0, 0, 1], J['yaw'] * 0.8)))
            pix = draw_weapon('halberd_back', {'wedge': wedge}, V, g3, d)[0]
            merge({(x - OX, y - OY): (q[0], q[1]) for (x, y), q in pix.items() if q[2] != 'outline'})
        else:
            T, R = L(7.2, 29.2, -5.2), L(2.7, 20.2, -6.0)
            def handle(b, T=T, R=R):
                a, c_, e = P(T), P(lerp3(R, T, 0.18)), P(R)
                cap(b, a[0], a[1], 0.85, c_[0], c_[1], 0.8, WOOD, tex=lambda t_, s_, x, y: -1 if t_ < 0.1 else 0)
                cap(b, c_[0], c_[1], 0.9, e[0], e[1], 0.9, DSTEEL, shade=0.2)
                blob(b, e[0], e[1] + 0.6, 1.0, 1.0, STEEL, shade=0.1)
            merge(painted(handle, V.depth(lerp3(R, T, 0.5)) - 0.1))
            ring = add(R, [0, -0.9, 0]); ball = add(ring, [-0.4, -FLAIL_LEN, -0.4])
            pts = [lerp3(ring, ball, i / 12.0) for i in range(12)]
            for i, q in enumerate(pts[:-3]):
                x_, y_ = P(q); ph = i % 3
                c = STEEL[5] if ph == 0 else STEEL[4] if ph == 1 else IRON6[1]
                merge({(int(round(x_)), int(round(y_))): (c, V.depth(q))})
            c2 = P(ball); art = MACE_ART[0]; cx_, cy_ = round(c2[0]) - 5, round(c2[1]) - 5
            merge({(cx_ + x_, cy_ + y_): (MACE_COL[ch], V.depth(ball)) for y_, row in enumerate(art) for x_, ch in enumerate(row) if ch in MACE_COL})
        wpx = dict(out)
        # the split: against his body's own parts at each pixel (not his arms, which move); off his body, against his middle
        cz = V.depth(J['chest'])
        def side(X, Y, z):
            gx, gy = X + OX, Y + OY
            g = B.g[gy][gx] if 0 <= gx < BW and 0 <= gy < BH else None
            if g is not None and not g[0].startswith(('arm', 'fore', 'fist')): return z > g[2] + 0.4
            return z > cz
        under, over = {}, {}
        for k, (c, z) in wpx.items(): (over if side(k[0], k[1], z) else under)[k] = c
        for k, (c, z) in sp.items():                                          # the strap where it lies on his back and nothing covers it
            if k not in wpx and side(k[0], k[1], z): over[k] = c
        allp = set(under) | set(over)
        for k in list(allp):                                                  # the outline: each ink pixel goes with the layer it edges
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (k[0] + dx, k[1] + dy)
                if q in allp: continue
                if k in over:
                    if q not in under: over.setdefault(q, INK)
                else: under.setdefault(q, INK)
        for k in list(over):                                                  # (an ink pixel claimed by both keeps to the near one)
            if over[k] == INK and under.get(k) == INK: under.pop(k)
        res[weapon] = (under, over)
    chp = P(J['chest'])
    return res, (FX + round(chp[0]), FY + round(chp[1]))


def back_sheet():
    im = Image.new('RGBA', (W * len(BACK_COLS), H * len(ROWS)), (0, 0, 0, 0)); px = im.load(); anc = {}
    for r, d in enumerate(ROWS):
        res, a = back_layers(math.radians(DIRS[d])); anc[d] = list(a)
        for j, name in enumerate(BACK_COLS):
            w, lay = name.split('_'); pix = res[w][0 if lay == 'under' else 1]
            for (x, y), c in pix.items():
                X, Y = x + FX, y + FY
                if 0 <= X < W and 0 <= Y < H: px[j * W + X, r * H + Y] = c + (255,)
    return im, anc


def save_png(im, path):
    """a sheet saved as an indexed PNG when it has 256 colours or fewer (lossless, and about a third the size: the pack is baked as
    data URIs). The swing effects' faint edges are snapped to a few alpha steps first if that is what it takes."""
    im = im.convert('RGBA')
    cs = im.getcolors(1 << 16)
    if cs is None or len(cs) > 256:
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if 0 < a < 255: px[x, y] = (r, g, b, max(16, min(255, int(round(a / 32.0)) * 32)))
        cs = im.getcolors(1 << 16)
    if cs is None or len(cs) > 256:
        im.save(path, optimize=True); return
    pal = [c for _, c in cs]; idx = {c: i for i, c in enumerate(pal)}
    P_ = Image.new('P', im.size); P_.putdata([idx[c] for c in (im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata())])
    flat = []
    for c in pal: flat += c[:3]
    P_.putpalette(flat)
    P_.save(path, optimize=True, transparency=bytes(c[3] for c in pal))


def keeper_main(OUT):
    """KNIGHT_ARMOUR=keeper: the shopkeeper's sheet (8 facings, his six animations), its shadow and JSON, into OUT; with KNIGHT_INSTALL=1
    into the pack at sprites/npc/keeper/. KNIGHT_PREVIEW=1 adds a 4x preview of every animation facing S and E."""
    import json
    cols = [(k, i) for k in KEEP_KINDS for i in range(KEEP_N[k])]
    sheet = Image.new('RGBA', (W * len(cols), H * len(ROWS)), (0, 0, 0, 0)); top = 0
    for r, d in enumerate(ROWS):
        for c, (k, i) in enumerate(cols):
            fr = paint(math.radians(DIRS[d]), i, 'k:' + k, 'sword')
            sheet.alpha_composite(fr['body'], (c * W, r * H))
            bb = fr['body'].getbbox()
            if bb: top = max(top, FY - bb[1])
    A, at = {}, 0
    for k in KEEP_KINDS:
        A[k] = {'from': at, 'frames': KEEP_N[k], 'ms': KEEP_MS[k], 'loop': k in ('idle', 'talk')}; at += KEEP_N[k]
    dst = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'npc', 'keeper')) if os.environ.get('KNIGHT_INSTALL') else OUT
    os.makedirs(dst, exist_ok=True)
    save_png(sheet, os.path.join(dst, 'keeper_sheet.png')); save_png(shadow_img(), os.path.join(dst, 'keeper_shadow.png'))
    json.dump({'note': 'the shopkeeper, rendered by source/make_knight.py (KNIGHT_ARMOUR=keeper) on the knight\'s skeleton, at his scale and in his painter: a worn leather jerkin with a strap, pouches and a satchel under a hooded travel cloak, the face lost in the hood. No weapon. top: how far above his feet the top of his hood reaches (pixels).',
               'image': 'keeper_sheet.png', 'shadow': 'keeper_shadow.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'top': top,
               'rows': ROWS, 'columns': ['%s %d' % (k, i + 1) for k, i in cols], 'animations': A}, open(os.path.join(dst, 'keeper_sheet.json'), 'w'), indent=1)
    print('keeper ->', dst, 'top', top)
    if os.environ.get('KNIGHT_PREVIEW'):
        Z = 4; rows = [ROWS.index(d) for d in ('S', 'SE', 'E', 'NE', 'N')]
        pv = Image.new('RGBA', (len(cols) * 40 * Z, len(rows) * 48 * Z), (44, 40, 48, 255))
        for rr_, r in enumerate(rows):
            for c in range(len(cols)):
                fr = sheet.crop((c * W + FX - 20, r * H + FY - 42, c * W + FX + 20, r * H + FY + 6))
                pv.alpha_composite(fr.resize((40 * Z, 48 * Z), Image.NEAREST), (c * 40 * Z, rr_ * 48 * Z))
        pv.save(os.path.join(OUT, 'keeper_preview_4x.png'))


DROP_F = 64
def dropped_sheet():
    """each weapon lying on the floor (sword, flail, halberd, javelin as rows), turned to 16 angles (0 = pointing up, clockwise), its
    middle at the middle of the frame: what falls from his hand when he dies"""
    im = Image.new('RGBA', (DROP_F * 16, DROP_F * 4), (0, 0, 0, 0)); p = im.load()
    for r, weapon in enumerate(WEAPONS):
        for k in range(16):
            a = math.radians(k * 22.5); us = snap_dir(math.sin(a), -math.cos(a))
            if weapon == 'flail':                                                  # the haft, the ring, a slack chain and the ball
                pix = {}; ux, uy = us; nx, ny = -uy, ux
                for t in range(-3, 9):
                    x, y = round(ux * t), round(uy * t)
                    pix[(x, y)] = ((WOOD[4] if t < 6 else DSTEEL[3]) if (x + y) % 2 else (WOOD[3] if t < 6 else DSTEEL[2]),)
                for i in range(10):                                                   # the chain lies in a loose curve
                    t = 9 + i * 0.9; sw = math.sin(i / 9 * math.pi) * 2.2
                    x, y = round(ux * t + nx * sw), round(uy * t + ny * sw)
                    pix[(x, y)] = ((STEEL[5], STEEL[4], IRON6[1])[i % 3],)
                bx, by = round(ux * 20.5), round(uy * 20.5); art = MACE_ART[k % 2]
                for y_, row in enumerate(art):
                    for x_, ch in enumerate(row):
                        if ch in MACE_COL: pix[(bx - 5 + x_, by - 5 + y_)] = (MACE_COL[ch],)
            else:
                wv = (-us[1], us[0]) if weapon == 'halberd' else (0.0, 0.0)            # (the axe lies flat, its edge out to one side)
                pix = raster_weapon(weapon, 0, 0, us, 1.0, (-us[1], us[0]), (0.0, 0.0), wv, 0.0, 0.0, 0.0)
            xs = [q[0] for q in pix]; ys = [q[1] for q in pix]
            ox, oy = DROP_F // 2 - (min(xs) + max(xs) + 1) // 2, DROP_F // 2 - (min(ys) + max(ys) + 1) // 2
            body = {q: c[0] for q, c in pix.items() if not (len(c) > 2 and c[2] == 'outline')}
            for (x, y), c in body.items():
                X, Y = k * DROP_F + x + ox, r * DROP_F + y + oy
                if k * DROP_F <= X < (k + 1) * DROP_F and r * DROP_F <= Y < (r + 1) * DROP_F: p[X, Y] = c + (255,)
            for (x, y) in body:                                                       # its own outline
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    q = (x + dx, y + dy)
                    if q in body: continue
                    X, Y = k * DROP_F + q[0] + ox, r * DROP_F + q[1] + oy
                    if k * DROP_F <= X < (k + 1) * DROP_F and r * DROP_F <= Y < (r + 1) * DROP_F and p[X, Y][3] == 0: p[X, Y] = INK + (255,)
    return im


def death_main(OUT):
    """KNIGHT_DEATH=1: this look's death sheet (8 facings; the four deaths one after another), merged into knight_death.json; the plate
    run also writes the dropped weapons. KNIGHT_INSTALL=1 puts them in sprites/knight/death/."""
    import json
    from concurrent.futures import ProcessPoolExecutor
    cols = [(k, i) for k in DEATH_KINDS for i in range(DEATH_N[k])]
    dst = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'knight', 'death')) if os.environ.get('KNIGHT_INSTALL') else OUT
    os.makedirs(dst, exist_ok=True)
    sheet = Image.new('RGBA', (W * len(cols), H * len(ROWS)), (0, 0, 0, 0)); meta = {}
    jobs = [(r, c, d, k, i) for r, d in enumerate(ROWS) for c, (k, i) in enumerate(cols)]
    with ProcessPoolExecutor(int(os.environ.get('KNIGHT_JOBS', '4'))) as ex:
        for (r, c, d, k, i), (body, m) in zip(jobs, ex.map(_death_frame, [(ARMOUR, d, k, i) for r, c, d, k, i in jobs])):
            sheet.alpha_composite(body, (c * W, r * H)); meta['%s/%s%d' % (d, k, i)] = m
    name = 'knight_death_%s.png' % ARMOUR
    save_png(sheet, os.path.join(dst, name))
    jp = os.path.join(dst, 'knight_death.json')
    js = json.load(open(jp)) if os.path.exists(jp) else {}
    A, at = {}, 0
    for k in DEATH_KINDS: A[k] = {'from': at, 'frames': DEATH_N[k], 'ms': DEATH_MS[k], 'loop': False}; at += DEATH_N[k]
    js.update({'note': 'his deaths, rendered by source/make_knight.py (KNIGHT_DEATH=1, per look) on his skeleton: front (struck down: reels, kneels, falls on his face), thrown (off his feet, onto his back, over and down on his face; the game lifts him through the air in the first keys), burn (hands to his helm, folds, curls up), crush (buckles, flattened). No weapon in hand: it falls as its own sprite (dropped). Per frame (native frame pixels): hand / handL / head / chest = [x, y, height above the floor], pool and headG = [x, y] on the floor under his middle and his head.',
               'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS, 'columns': ['%s %d' % (k, i + 1) for k, i in cols], 'animations': A, 'frames': meta})
    js.setdefault('images', {})[ARMOUR] = name
    if ARMOUR == 'plate':
        save_png(dropped_sheet(), os.path.join(dst, 'knight_dropped.png'))
        js['dropped'] = {'image': 'knight_dropped.png', 'frame': {'w': DROP_F, 'h': DROP_F}, 'rows': WEAPONS, 'angles': 16, 'angle_step': 22.5,
                         'note': 'row per weapon, frame k points k * 22.5 degrees (0 = up, clockwise), the weapon\'s middle at the frame centre'}
    json.dump(js, open(jp, 'w'), indent=1)
    print('death', ARMOUR, '->', dst)


def _death_frame(a):
    look, d, k, i = a
    set_armour(look)
    fr = paint(math.radians(DIRS[d]), i, 'd:' + k, 'sword')
    return fr['body'], fr['dmeta']


def verbs_main(OUT):
    """KNIGHT_VERBS=1: the verbs (see VERBS) for every look (KNIGHT_LOOKS=plate,mail,... to choose) and weapon (argv): one sheet per look and
    weapon, 8 facings, and per weapon a JSON with the columns, the animations, where the hand grips the weapon, the gear (as the main
    sheets have it) and the kicking foot. KNIGHT_INSTALL=1 puts them in sprites/knight/verbs/."""
    import json, sys
    from concurrent.futures import ProcessPoolExecutor
    looks = os.environ.get('KNIGHT_LOOKS', 'plate,mail,brig,leather').split(',')
    weapons = sys.argv[1:] or WEAPONS
    cols = [(v, i) for v in VERBS for i in range(VERB_N[v])]
    dst = os.path.normpath(os.path.join(HERE, '..', 'sprites', 'knight', 'verbs')) if os.environ.get('KNIGHT_INSTALL') else OUT
    os.makedirs(dst, exist_ok=True)
    jobs = [(look, w, d, v) for look in looks for w in weapons for d in ROWS for v in VERBS]
    sheets = {(look, w): Image.new('RGBA', (W * len(cols), H * len(ROWS)), (0, 0, 0, 0)) for look in looks for w in weapons}
    meta = {w: {} for w in weapons}; gear = {w: {} for w in weapons}; foot = {w: {} for w in weapons}
    with ProcessPoolExecutor(int(os.environ.get('KNIGHT_JOBS', '4'))) as ex:
        for (look, w, d, v), res in zip(jobs, ex.map(_verb_frames, jobs)):
            r = ROWS.index(d)
            for i, (im, m, g, ft) in enumerate(res):
                c = cols.index((v, i)); sheets[(look, w)].alpha_composite(im, (c * W, r * H))
                if look == looks[0]:
                    k = '%s/%s%d' % (d, v, i); meta[w][k] = m; gear[w][k] = g; foot[w][k] = ft
    for (look, w), im in sheets.items(): save_png(im, os.path.join(dst, 'knight_verbs_%s_%s.png' % (look, w)))
    for w in weapons:
        jp = os.path.join(dst, 'knight_verbs_%s.json' % w)
        js = json.load(open(jp)) if os.path.exists(jp) else {}
        A, at = {}, 0
        for v in VERBS: A[v] = {'from': at, 'frames': VERB_N[v], 'ms': vspec(w, 'v:' + v)['ms'], 'loop': v == 'gwalk'}; at += VERB_N[v]
        js.update({'note': 'the verbs, rendered by source/make_knight.py (KNIGHT_VERBS=1) on his skeleton, one sheet per look (images): guard (raised, held), gwalk (the guard held as he edges along), ghit (a blow taken on the guard), parry (the snap that meets a blow), broken (the guard beaten aside), kick (a front kick), riposte (the finisher). weapon_per_frame and gear_per_frame as in the main sheets; foot: the kicking foot [x, y, height] in native frame pixels.',
                   'weapon': w, 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'rows': ROWS, 'columns': ['%s %d' % (v, i + 1) for v, i in cols],
                   'animations': A, 'contact': {'parry': 1, 'kick': 2, 'riposte': vspec(w, 'v:riposte')['hit']},
                   'weapon_per_frame': {'frames': meta[w]}, 'gear_per_frame': {'frames': gear[w]}, 'foot': foot[w]})
        imgs = js.setdefault('images', {})
        for look in looks: imgs[look] = 'knight_verbs_%s_%s.png' % (look, w)
        json.dump(js, open(jp, 'w'), indent=1)
    print('verbs', looks, weapons, '->', dst)


def _verb_frames(a):
    look, w, d, v = a
    set_armour(look); out = []
    for i in range(VERB_N[v]):
        fr = paint(math.radians(DIRS[d]), i, 'v:' + v, w); sw = fr['sword']
        m = {'grip_x': sw['x'], 'grip_y': sw['y'], 'angle': sw['angle']}
        J = fr['J']; V = View(math.radians(DIRS[d])); q = J['toeR']; p_ = V.p(q)
        out.append((compose(fr, 1), m, fr['gear'], [FX + round(p_[0]), FY + round(p_[1]), round(q[1], 1)]))
    return out


if __name__ == '__main__':
    import json, sys
    only = sys.argv[1:] or WEAPONS
    OUT = os.environ.get('KNIGHT_OUT', HERE)            # (where the working sheets and previews go)
    if KEEPK: keeper_main(OUT); sys.exit(0)
    if os.environ.get('KNIGHT_DEATH'): death_main(OUT); sys.exit(0)
    if os.environ.get('KNIGHT_VERBS'): verbs_main(OUT); sys.exit(0)
    if os.environ.get('KNIGHT_BACK'):                   # KNIGHT_BACK=1: the slung weapons for this look -> sprites/knight/back/
        dst = os.path.join(HERE, '..', 'sprites', 'knight', 'back'); os.makedirs(dst, exist_ok=True)
        im, anc = back_sheet(); name = 'knight_back_%s.png' % ARMOUR
        save_png(im, os.path.join(dst, name))
        jp = os.path.join(dst, 'knight_back.json')
        js = json.load(open(jp)) if os.path.exists(jp) else {}
        js.update({'note': 'the weapon he is not holding, slung on his back, per look (images), per facing (rows S SE E NE N NW W SW): columns ' + ', '.join(BACK_COLS) + '. Each cell is a frame-sized layer (feet at feet); draw *_under before the knight\'s frame and *_over after it, shifted by (chest of the frame shown) - (anchor of the row): gear_per_frame in each sheet\'s JSON gives the chest.',
                   'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'columns': BACK_COLS, 'rows': ROWS})
        js.setdefault('images', {})[ARMOUR] = name; js.setdefault('anchor', {})[ARMOUR] = anc
        json.dump(js, open(jp, 'w'), indent=1)
        print('back', ARMOUR); sys.exit(0)
    Z = 4; Zp = 3
    sh = shadow_img()
    if ARMOUR == 'plate': sh.save(os.path.join(OUT, 'knight_shadow.png')); sh.resize((W * Z, H * Z), Image.NEAREST).save(os.path.join(OUT, 'knight_shadow_4x.png'))   # (the other looks share it)
    shp = sh.resize((W * Zp, H * Zp), Image.NEAREST)
    allF = {}
    for weapon in only:
        F = {(d, k, i): paint(math.radians(DIRS[d]), i, k, weapon) for d in ROWS for k, i in COLS}
        allF[weapon] = F
        pre = 'knight_' if weapon == 'sword' else 'knight_%s_' % weapon
        if BOOK: pre = 'knight_book_'
        if ARMOUR != 'plate': pre = 'knight_%s_%s_' % (ARMOUR, 'book' if BOOK else weapon)
        # the finished sheets: native size, and four times it
        sheet = Image.new('RGBA', (W * len(COLS), H * len(ROWS)), (0, 0, 0, 0))
        meta = {}; gear = {}
        for r, d in enumerate(ROWS):
            for c, (k, i) in enumerate(COLS):
                fr = F[(d, k, i)]; sheet.alpha_composite(compose(fr, 1), (c * W, r * H))
                sw = fr['sword']
                m = meta['%s/%s%d' % (d, k, i)] = {'grip_x': sw['x'], 'grip_y': sw['y'], 'angle': sw['angle']}
                if sw.get('hide'): m['hidden'] = True
                if sw.get('released'): m['released'] = True
                gear['%s/%s%d' % (d, k, i)] = fr['gear']
        save_png(sheet, os.path.join(OUT, pre + 'sheet_1x.png'))
        sheet.resize((sheet.width * Z, sheet.height * Z), Image.NEAREST).save(os.path.join(OUT, pre + 'sheet_4x.png'))
        extra = {}
        if weapon == 'spear':                                                      # the javelin in flight, and where it leaves his hand
            proj = projectile_sheet(); proj.save(os.path.join(OUT, 'spear_projectile.png'))
            proj.resize((proj.width * Z, proj.height * Z), Image.NEAREST).save(os.path.join(OUT, 'spear_projectile_4x.png'))
            psh = projectile_sheet(shadow=True); psh.save(os.path.join(OUT, 'spear_projectile_shadow.png'))
            psh.resize((psh.width * Z, psh.height * Z), Image.NEAREST).save(os.path.join(OUT, 'spear_projectile_shadow_4x.png'))
            rel = WEAPON_KEYS['spear']['release']; col = KFROM['attack'] + rel
            per = {}
            for d in ROWS:
                sw = F[(d, 'attack', rel)]['sword']
                per[d] = {'x': sw['x'], 'y': sw['y'], 'height': sw['height'], 'angle': sw['angle'], 'projectile_frame': int(round(sw['angle'] / 22.5)) % 16}
            extra['throw'] = {'release_column': col,
                              'note': 'On attack 3 (column %d) the javelin has just left his hand and is drawn in the frame. Spawn the projectile as that frame ends, at x, y (native frame pixels from the frame\'s top left: the javelin\'s grip point; multiply by 4 for the 4x sheet), heading along angle (degrees on screen, 0 = up, clockwise). In flight, show the projectile frame nearest the way it travels on screen. Attack 4 and 5 show an empty hand; attack 6 brings a fresh javelin up to the poise.' % col,
                              'per_direction': per,
                              'flight': {'speed': 230, 'up_speed': 140, 'gravity': 330, 'units': 'native pixels and seconds',
                                         'note': 'it flies in an arc, as a thrown javelin does: rising first, then dropping. Each tick: move its ground point the way he faced at speed; height starts at the direction\'s height and changes by up_speed, which loses gravity per second; it lands when height reaches 0. Draw the shadow (spear_projectile_shadow.png) at the ground point and the javelin height pixels above it, using the frame nearest its on-screen direction of travel (ground motion plus the change in height), so it tilts up as it climbs, levels at the top and points down as it falls.'},
                              'projectile': {'image': 'spear_projectile.png', 'image_4x': 'spear_projectile_4x.png', 'frame': {'w': PROJ_F, 'h': PROJ_F}, 'angles': 16, 'angle_step': 22.5,
                                             'pivot': {'x': PROJ_F // 2, 'y': PROJ_F // 2},
                                             'note': 'frame k shows the javelin pointing at k * 22.5 degrees (0 = up, clockwise), its grip at the frame centre; the 4x image is the same, four times larger'}}
        json.dump({'weapon': weapon, **extra,
                   'sheet': {'image': pre + 'sheet_1x.png', 'frame': {'w': W, 'h': H}, 'feet': {'x': FX, 'y': FY}, 'shadow': 'knight_shadow.png'},
                   'sheet_4x': {'image': pre + 'sheet_4x.png', 'frame': {'w': W * Z, 'h': H * Z}, 'feet': {'x': FX * Z, 'y': FY * Z}, 'shadow': 'knight_shadow_4x.png'},
                   'rows': ROWS, 'columns': ['%s %d' % (k, i + 1) for k, i in COLS],
                   'animations': anims(weapon),
                   'strike': {'animation': 'attack', 'frame': WEAPON_KEYS[weapon]['hit'], 'column': KFROM['attack'] + WEAPON_KEYS[weapon]['hit'],
                              'note': {'sword': 'the cut passes in front of him', 'flail': 'the ball slams the ground in front of him',
                                       'halberd': 'the axe bites the ground in front of him', 'spear': 'the javelin leaves his hand (see throw)'}[weapon]},
                   'weapon_per_frame': {'note': 'where the main hand grips the weapon (native frame pixels) and the angle it points on screen (0 = up, clockwise); hidden: no weapon in hand; released: the javelin has just left the hand',
                                        'frames': meta},
                   'gear_per_frame': {'note': 'per frame (native frame pixels): [mouth_x, mouth_y, hilt_angle, front, chest_x, chest_y]. mouth: the scabbard\'s mouth on his left hip (the sheets draw it empty); hilt_angle: the way a hilt put away in it stands out of the mouth (degrees on screen, 0 = up, clockwise); front: 1 if the hilt is on our side of him (draw it over him), 0 if beyond him (under him). chest: his chest, the anchor for what is slung on his back (null while he tumbles in the roll)',
                                      'frames': gear}},
                  open(os.path.join(OUT, pre + 'sheet.json'), 'w'), indent=1)
        if os.environ.get('KNIGHT_INSTALL'):                                       # straight into the pack: sprites/knight[_<look>]/<weapon>/
            name = 'book' if BOOK else weapon
            fold, base = ('knight', 'knight_%s_' % name) if ARMOUR == 'plate' else ('knight_' + ARMOUR, 'knight_%s_%s_' % (ARMOUR, name))
            shd = '../' if ARMOUR == 'plate' else '../../knight/'
            dst = os.path.join(HERE, '..', 'sprites', fold, name); os.makedirs(dst, exist_ok=True)
            js = json.load(open(os.path.join(OUT, pre + 'sheet.json')))
            js['weapon'] = name
            js['sheet']['image'] = base + 'sheet.png'; js['sheet']['shadow'] = shd + 'knight_shadow.png'
            save_png(sheet, os.path.join(dst, js['sheet']['image']))
            look = {'plate': 'in plate', 'mail': 'in mail', 'brig': 'in a brigandine and kettle hat', 'leather': 'in leather and a hood'}[ARMOUR]
            if BOOK:
                js.pop('sheet_4x', None)
                js['note'] = 'the knight %s holding an open book in both hands, the sword put away: idle, walk and run only. weapon_per_frame gives his right hand; the book lies across both hands.' % look
            else:
                js['sheet_4x']['image'] = base + 'sheet_4x.png'; js['sheet_4x']['shadow'] = shd + 'knight_shadow_4x.png'
                sheet.resize((sheet.width * Z, sheet.height * Z), Image.NEAREST).save(os.path.join(dst, js['sheet_4x']['image']))
            json.dump(js, open(os.path.join(dst, base + 'sheet.json'), 'w'), indent=1)
            print('installed', dst)
        print('built', weapon)

    def cf(F, d, k, i): return compose(F[(d, k, i)], Zp)
    if (ARMOUR != 'plate' or os.environ.get('KNIGHT_INSTALL')) and not os.environ.get('KNIGHT_PREVIEW'): allF = {}   # (no previews unless asked for)
    if 'sword' in allF:
        F = allF['sword']
        # the eight directions standing in a ring
        ring = ground(230, 190, 3).resize((230 * Zp, 190 * Zp), Image.NEAREST)
        for d in ROWS:
            ang = {'S': 90, 'SE': 45, 'E': 0, 'NE': -45, 'N': -90, 'NW': -135, 'W': 180, 'SW': 135}[d]
            x = round(115 + math.cos(math.radians(ang)) * 76 - FX); y = round(100 + math.sin(math.radians(ang)) * 56 - FY + 12)
            ring.alpha_composite(shp, (x * Zp, y * Zp)); ring.alpha_composite(cf(F, d, 'idle', 0), (x * Zp, y * Zp))
        ring.save(os.path.join(OUT, 'preview_ring.png'))
        # a walk round a loop on the grass
        G0 = ground(190, 150, 11).resize((190 * Zp, 150 * Zp), Image.NEAREST); frames = []; N = 96
        for t in range(N):
            a = t / N * 2 * math.pi
            x = 95 + math.cos(a) * 52; y = 84 + math.sin(a) * 36
            deg = math.degrees(math.atan2(math.cos(a) * 36 / 52, -math.sin(a))) % 360
            d = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][int((deg + 22.5) // 45) % 8]
            f = G0.copy(); fx, fy = round(x - FX), round(y - FY)
            f.alpha_composite(shp, (fx * Zp, fy * Zp)); f.alpha_composite(cf(F, d, 'walk', t % 8), (fx * Zp, fy * Zp))
            frames.append(f)
        gif(frames, os.path.join(OUT, 'preview_walk_loop.gif'), 100)
    # every weapon in all eight directions: walking, striking twice, standing
    for weapon, F in allF.items():
        A = anims(weapon)
        strip, ms = [], []
        seq = ([('idle', t % 6, 180) for t in range(12)] + [('walk', t % 8, 100) for t in range(16)] + [('run', t % 8, 70) for t in range(16)]
               + [('roll', i, ROLL_MS[i]) for i in range(7)] + [('run', t % 8, 70) for t in range(8)] + [('attack', i, A['attack']['ms'][i]) for i in range(6)] * 2)
        gw, gh = 8 * 56 + 40, 104
        G8 = ground(gw, gh, 5).resize((gw * Zp, gh * Zp), Image.NEAREST)
        for k, i, d_ms in seq:
            f = G8.copy()
            for j, d in enumerate(ROWS):
                x0, y0 = 20 + j * 56 + 28 - FX, 80 - FY
                f.alpha_composite(shp, (x0 * Zp, y0 * Zp)); f.alpha_composite(cf(F, d, k, i), (x0 * Zp, y0 * Zp))
            strip.append(f); ms.append(d_ms)
        gif(strip, os.path.join(OUT, 'preview_8dir.gif' if weapon == 'sword' else 'preview_8dir_%s.gif' % weapon), ms)
    print('written')
