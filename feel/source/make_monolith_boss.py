"""The monolith boss: a thicker, taller demonic monolith with a bigger eye, and thick tentacles that end in dark sculpted human heads
whose jaws drop open to spit black sludge.

Run:  python3 make_monolith_boss.py        (needs make_monolith.py and make_knight.py beside it)
Writes monolith_boss/: the sheet and its JSON, the sludge projectile sheet and its JSON, preview GIFs and NOTES_monolith_boss.md.

The body is make_monolith.py's, built bigger (Geo: 1.5 x as thick, 1.45 x as tall, the eye 1.75 x as big). The four tentacles are
round and organic, thick where they rise out of swellings of sludge on the body and tapering, shaded as cylinders (lit side, middle,
shade, an oily sheen); they are chains of points (Verlet, as the small monolith's, slower, with muscles pulling them toward a pose
that sways and writhes in slow S-curves).
Each ends in a human head, carved as if from wet black stone and seen in profile: the curve of the skull, the brow, an empty shadowed
socket, the nose, a gaunt cheek hollowed under the cheekbone, the ear, the chin. Near-black, with a cold rim of light on its upper
left (and a dimmer one along the face of a head turned from the light). The jaw is a separate piece: it drops as a real jaw does,
turning down and back about the hinge below the ear while it slides forward and down, the cheek stretching, and the mouth opens into
a dark hole (a scream), lined with teeth of the same stone. A glob of sludge swells in it and is spat out (the game spawns the
projectile then); it drools a moment and shuts.

As the small monolith: every pixel knows its depth and its part; where one part passes in front of another the pixel behind takes the
darker tone of the part in front; only the outer silhouette gets the near-black outline.

Sequences (15 frames a second, 66 ms a frame): idle (24, loops), lash (32), spit (32: three spits). Frames 192 x 224, base at (96, 180).
The sludge: a flying glob (6, wobbling, dripping), its shadow, a splat (7), a bubbling puddle (8, loops) and the puddle drying (5).
"""
import math, os, json, random
from PIL import Image
import make_monolith as mm
from make_monolith import Geo, Buf, P, DEPTH, zcap, zblob, finish, frame_image, draw_body, sludge_color, SLUDGE, SHEEN, BODY, EYE, DROP, clamp, tone

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'monolith_boss')

G = Geo(W=192, H=224, FX=96, FY=180, R=1.5, T=1.45, E=1.75)
G.spin = 0.0; G.vein_p = 6; G.ooze_w = (2 * math.pi * 2 / 24, 2 * math.pi * 2 / 24)       # everything on the body loops in 24 frames
G.eye_z = G.pole_r(G.EYE_H) + 8 * G.R                                                    # the heads can pass in front of the boss's eye
NI, NA = 24, 32                                       # idle frames; attack frames
FPS = 15.0; MS = 66
OM = 2 * math.pi / (NI / FPS)                          # the idle loop's angular frequency (radians a second)


def nrm(a):
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1e-9
    return [a[0] / l, a[1] / l, a[2] / l]
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def add(a, b, k=1.0): return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
def lerp(a, b, t): return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
def smooth(t): t = clamp(t, 0.0, 1.0); return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the heads: carved human heads in profile
# The head facing right, in its own pixels (x toward the face, y down). The ear is at about (-2.6, -12.4), the jaw's hinge just in
# front of and below it; the base of the neck (where the tentacle joins) is at BASE. A head facing left is the same, mirrored.
SKULL = [(-4.4, -7.0), (-5.8, -11.0), (-6.4, -15.0), (-6.2, -19.5), (-4.5, -23.0), (-1.4, -24.9), (2.4, -24.8), (5.8, -23.1),
         (7.9, -20.3), (9.0, -18.4), (10.4, -17.2), (9.6, -16.2), (8.2, -15.6), (9.6, -14.0), (11.2, -11.9), (12.9, -10.0),
         (11.3, -9.2), (9.9, -9.3), (9.3, -8.9), (10.0, -8.1), (9.5, -7.2), (6.2, -7.9), (3.0, -9.8), (-0.5, -11.5), (-2.4, -8.5)]
HINGE = (-0.5, -11.5)
JAW_A, JAW_T = 0.66, (0.8, 2.8)                      # wide open, the jaw turns 38 degrees about the hinge and slides forward and down
JAW = [(-0.5, -11.5), (-1.9, -8.5), (-1.6, -4.8), (2.8, -3.0), (6.4, -1.7), (9.2, -1.3), (10.7, -2.7), (10.2, -4.4), (9.0, -5.2),
       (9.8, -6.4), (9.3, -7.1), (6.2, -7.8), (3.0, -9.6)]
JW, JCORNER, JLIP, JMID = 4, 11, 10, 12               # in JAW: under the chin, the corner of the mouth, the lower lip, the cheek line
UCORNER, ULIP = (6.2, -7.9), (9.3, -7.2)              # the upper lip, and the corner of the mouth on the upper jaw
NECK_BACK = [(-3.4, 3.0), (-4.7, -7.5), (-2.6, -9.6)]
NECK_FRONT = [(3.6, 0.5), (2.8, 3.0)]
BASE = (-0.3, 3.0)
HEAD_CENTRE = (2.0, -14.0)
HEAD_S = 1.15                                         # pixels per unit: a head about 33 px from crown to the base of the neck
NECK_AXIS = math.atan2(-1.0, 0.15)                    # the neck's line, from its base up into the skull
HEADC = dict(deep=(9, 6, 12), deep2=(17, 11, 19), shade=(22, 20, 31), base=(35, 33, 47), light=(58, 60, 80), hi=(80, 86, 108),
             rim=(124, 141, 172), rim2=(98, 111, 140))


def inpoly(x, y, poly):
    c = False; n = len(poly)
    for i in range(n):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % n]
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay): c = not c
    return c


def jaw_xf(p, jaw):
    """a point of the shut jaw to where it is with the jaw open by 'jaw' (0..1): turned down and back about the hinge below the ear,
    and slid forward and down, as a real jaw opens"""
    a = jaw * JAW_A; ca, sa = math.cos(a), math.sin(a)
    x, y = p[0] - HINGE[0], p[1] - HINGE[1]
    return (HINGE[0] + x * ca - y * sa + JAW_T[0] * jaw, HINGE[1] + x * sa + y * ca + JAW_T[1] * jaw)


def jaw_inv(p, jaw):
    a = jaw * JAW_A; ca, sa = math.cos(a), math.sin(a)
    x, y = p[0] - HINGE[0] - JAW_T[0] * jaw, p[1] - HINGE[1] - JAW_T[1] * jaw
    return (HINGE[0] + x * ca + y * sa, HINGE[1] - x * sa + y * ca)


def ell(p, c, rx, ry):
    return ((p[0] - c[0]) / rx) ** 2 + ((p[1] - c[1]) / ry) ** 2


def nrm3(a):
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1e-9
    return (a[0] / l, a[1] / l, a[2] / l)


def ell_n(p, c, rx, ry, rz):
    u, v = (p[0] - c[0]) / rx, (p[1] - c[1]) / ry
    w = math.sqrt(max(0.0, 1 - u * u - v * v))
    return nrm3((u / rx, v / ry, w / rz))


def to_screen(p, m, ang, s=HEAD_S):
    """head coordinates to a pixel offset from the base of the neck: mirrored for a head facing left (m = -1), turned by ang
    (positive: the face nods down)"""
    x, y = m * (p[0] - BASE[0]) * s, (p[1] - BASE[1]) * s
    a = m * ang; ca, sa = math.cos(a), math.sin(a)
    return (x * ca - y * sa, x * sa + y * ca)


def head_pixels(jaw, m, ang, s=HEAD_S):
    """which part of the head each pixel (an offset from the base of the neck) shows, and where that is in head coordinates"""
    J = [jaw_xf(p, jaw) for p in JAW]
    cheek = [UCORNER, (2.0, -10.6), HINGE, J[JMID], J[JCORNER]]
    mouth = [ULIP, UCORNER, J[JCORNER], J[JLIP]]
    neck = NECK_BACK + [J[2], J[3], J[JW]] + NECK_FRONT
    polys = ([('mouth', mouth)] if jaw > 0.05 else []) + [('jaw', J), ('skull', SKULL), ('cheek', cheek), ('neck', neck)]
    corners = [to_screen(p, m, ang, s) for _, pl in polys for p in pl]
    x0, x1 = int(math.floor(min(c[0] for c in corners))) - 1, int(math.ceil(max(c[0] for c in corners))) + 1
    y0, y1 = int(math.floor(min(c[1] for c in corners))) - 1, int(math.ceil(max(c[1] for c in corners))) + 1
    ca, sa = math.cos(-m * ang), math.sin(-m * ang)
    out = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            lx, ly = (x * ca - y * sa) / s, (x * sa + y * ca) / s
            lx = lx * m + BASE[0]; ly = ly + BASE[1]
            for name, pl in polys:
                if inpoly(lx, ly, pl): out[(x, y)] = (name, lx, ly); break
    # a crack left between the pieces as the jaw turns (behind the hinge, under the ear) is flesh too: fill what the outside can't reach
    from collections import deque
    seen = set(); q = deque()
    for y in range(y0 - 1, y1 + 2):
        for x in (x0 - 1, x1 + 1): q.append((x, y)); seen.add((x, y))
    for x in range(x0 - 1, x1 + 2):
        for y in (y0 - 1, y1 + 1): q.append((x, y)); seen.add((x, y))
    while q:
        x, y = q.popleft()
        for X, Y in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if x0 - 1 <= X <= x1 + 1 and y0 - 1 <= Y <= y1 + 1 and (X, Y) not in seen and (X, Y) not in out:
                seen.add((X, Y)); q.append((X, Y))
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if (x, y) not in out and (x, y) not in seen:
                lx, ly = (x * ca - y * sa) / s, (x * sa + y * ca) / s
                out[(x, y)] = ('cheek', lx * m + BASE[0], ly + BASE[1])
    return out


def head_colours(px, jaw, m, ang):
    """shade the head as carved stone: each part a rounded form (the cranium an egg, the face a plane turned forward, the jaw and
    neck their own) lit from the upper left; the carving over it (the socket under the brow, the cheekbone and the hollow under it,
    the fold from nose to mouth, the ear, teeth in the open mouth); a cold rim of light on the upper left edge"""
    C = HEADC
    ca, sa = math.cos(m * ang), math.sin(m * ang)
    L = nrm3((-0.55, -0.62, 0.56))
    a = jaw * JAW_A; cj, sj = math.cos(a), math.sin(a)
    out = {}
    for (x, y), (part, lx, ly) in px.items():
        p = (lx, ly); jl = None
        if part == 'jaw':
            jl = jaw_inv(p, jaw)
            n = ell_n(jl, (4.5, -5.0), 7.5, 4.5, 5.5)
            if jl[0] > 7.5: n = nrm3((n[0] + 0.8, n[1], n[2]))
            if jl[1] < -6.5 and jl[0] < 6.0: n = ell_n(jl, (0.2, -14.8), 8.2, 11.0, 7.0)         # the ramus runs on with the cheek
            n = (n[0] * cj - n[1] * sj, n[0] * sj + n[1] * cj, n[2])                             # turned with the jaw
        elif part == 'neck':
            n = nrm3(((lx + 0.5) / 5.0, 0.15, 0.8))
        elif lx > 6.2 and ly > -19.5:
            n = nrm3((1.0, (ly + 13.0) / 16.0, 1.25))                                           # the face, a plane turned forward (and a little to us)
        else:
            n = ell_n(p, (0.2, -14.8), 8.2, 11.0, 7.0)
        nx, ny = m * n[0], n[1]                                                                  # to the screen: mirrored, turned
        ns = (nx * ca - ny * sa, nx * sa + ny * ca, n[2])
        lam = ns[0] * L[0] + ns[1] * L[1] + ns[2] * L[2]
        c = C['light'] if lam > 0.62 else C['base'] if lam > 0.22 else C['shade']
        if part == 'jaw':
            if jl[1] > -3.2 and jl[0] < 8.8: c = C['shade']                                      # under the jaw
            if jl[0] > 8.6 and -4.6 < jl[1] < -2.6: c = C['light'] if lam > 0.1 else C['base']    # the point of the chin
            if ell(jl, (2.6, -6.6), 2.4, 1.4) < 1: c = C['shade']                                # hollow under the cheekbone
        elif part == 'neck':
            c = C['shade'] if (ly > -6.5 or lx > -1.5) and c != C['light'] else c
            if ly > -3.5 and lx > 0.5: c = C['shade']                                            # in the jaw's shadow
        elif part == 'mouth':
            c = C['deep'] if lx < 8.4 else C['deep2']
            dU = ((lx - UCORNER[0]) * (ULIP[1] - UCORNER[1]) - (ly - UCORNER[1]) * (ULIP[0] - UCORNER[0])) / math.hypot(ULIP[0] - UCORNER[0], ULIP[1] - UCORNER[1])
            if -1.1 < dU < 0.05 and lx > UCORNER[0] + 0.6 and int(math.floor(lx * 1.2)) % 2 == 0: c = C['base']   # upper teeth
            jl = jaw_inv(p, jaw)
            if jl[1] > JAW[JLIP][1] - 1.0 and jl[0] > JAW[JCORNER][0] + 0.8 and int(math.floor(jl[0] * 1.2)) % 2 == 1: c = C['shade']   # lower teeth
        else:
            e = ell(p, (4.4, -8.5), 3.2, 1.7)
            if e < 1: c = C['deep2'] if e < 0.35 else C['shade']                                   # the hollow, sunken cheek
            if ell(p, (5.0, -11.4), 2.6, 0.95) < 1: c = C['light']                                 # the cheekbone
            if 5.6 < lx and -19.0 < ly < -16.9 and lx < 9.0: c = C['light'] if lam > 0.0 else C['base']   # the brow
            if ell(p, (7.1, -14.6), 2.0, 1.55) < 1: c = C['deep']                                  # the empty socket under it
            elif ell(p, (6.6, -14.4), 2.8, 2.1) < 1 and c == C['light']: c = C['base']
            if abs((lx - 9.6) - (ly + 14.0) * -0.82) < 0.75 and -14.0 < ly < -10.3: c = C['light']    # the ridge of the nose
            if 9.6 < lx < 11.6 and -9.7 < ly < -8.9: c = C['shade']                               # under the nose
            if part == 'skull' and abs((lx - 9.0) - (ly + 9.4) * 0.9) < 0.55 and -9.4 < ly < -7.6 and lx > 6.8: c = C['shade']   # nose to mouth
            if part == 'skull' and jaw < 0.05 and -7.9 < ly < -6.9 and 6.4 < lx < 9.3 and abs(ly - (-7.7 + (lx - 6.2) * 0.17)) < 0.55: c = C['deep']   # shut lips
            e = ell(p, (-2.6, -12.4), 1.4, 2.3)
            if 0.45 < e < 1.15: c = C['light'] if (ly < -13.0 and lx < -2.4 and e > 0.8) else C['shade']   # the ear
            elif e <= 0.45: c = C['base']
        out[(x, y)] = c
    res = dict(out)
    for (x, y), (part, lx, ly) in px.items():                                                    # the edge of light (not where the
        if part == 'neck' and ly > -5.5: continue                                                # tentacle joins the neck)
        nb = [(dx, dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if (x + dx, y + dy) not in px]
        if not nb or part == 'mouth': continue
        ox = sum(dx for dx, dy in nb); oy = sum(dy for dx, dy in nb)
        if -ox * 0.66 - oy * 0.75 > 0.3: res[(x, y)] = C['rim']
        elif lx > 5.5 and part in ('skull', 'jaw') and out[(x, y)] != C['deep']:
            res[(x, y)] = C['rim2'] if m > 0 else C['light']                                     # a dimmer edge on a face turned from the light
    return res


def head_angle(pts, m, nod):
    """how far the head is turned: it follows the line the tentacle comes in on (part way, never upside down) and nods"""
    (x0, y0), (x1, y1) = P(pts[-2]), P(pts[-1])
    tx, ty = m * (x1 - x0), y1 - y0
    a = math.atan2(ty, tx) - NECK_AXIS
    a = (a + math.pi) % (2 * math.pi) - math.pi
    return clamp(clamp(0.55 * a, -0.55, 0.75) + nod, -0.8, 1.05)


def mouth_local(jaw):
    J = [jaw_xf(p, jaw) for p in JAW]
    pts = [ULIP, UCORNER, J[JCORNER], J[JLIP]]
    return (sum(p[0] for p in pts) / 4 + 0.6, sum(p[1] for p in pts) / 4)


def draw_head(B, k, tip, m, ang, jaw, frame, glob=0.0, spray=0, drool=0.0):
    """the head on the end of tentacle k: its neck's base on the tentacle's tip"""
    ox, oy = P(tip); ox, oy = int(round(ox)), int(round(oy)); z = DEPTH(tip) + 4.0
    px = head_pixels(jaw, m, ang)
    cols = head_colours(px, jaw, m, ang)
    B.cur = ('t', k, 'head'); B.line = HEADC['shade']
    for (x, y), c in cols.items(): B.zset(ox + x, oy + y, c, z)
    mx, my = to_screen(mouth_local(jaw), m, ang)
    if glob > 0.02:                                                                             # the sludge welling up in its mouth, wet
        r = 1.3 + 2.2 * glob                                                                    # and catching the light at the lips
        B.cur = ('t', k, 'head')
        zblob(B, [tip[0] + mx, tip[1] - my, tip[2] + 0.4], r, r * 0.9, SLUDGE, zk=0.0,
              tex=lambda u, v, x, y: SHEEN[2] if (-0.75 < u < -0.2 and -0.75 < v < -0.3) else SHEEN[0] if u + v < -0.45 else 0)
    fx, fy = to_screen((HEAD_CENTRE[0] + 6.0, HEAD_CENTRE[1] + 8.0), m, ang)                    # out of the mouth, ahead and down
    gx, gy = to_screen((HEAD_CENTRE[0], HEAD_CENTRE[1]), m, ang)
    dx, dy = fx - gx, fy - gy; l = math.hypot(dx, dy) or 1.0; dx, dy = dx / l, dy / l
    if spray:                                                                                   # spat: a spray of droplets from the lips
        B.cur = DROP
        rnd = random.Random(k * 31 + spray)
        for j in range(4):
            d = 3.0 + 3.0 * spray + rnd.random() * 4.0; sd = (rnd.random() - 0.5) * 5.0
            q = [tip[0] + mx + dx * d - dy * sd, tip[1] - (my + dy * d + dx * sd), tip[2] + 1.0]
            rr = 1.1 if j else 1.5
            zblob(B, q, rr, rr, SLUDGE, zk=0.0, tex=lambda u, v, x, y: SHEEN[0] if u < 0 and v < 0 else 0)
    if drool > 0.02:                                                                            # a string of sludge hanging from the lower lip
        B.cur = ('t', k, 'head')
        lx, ly = to_screen(jaw_xf(JAW[JLIP], jaw), m, ang)
        a = [tip[0] + lx, tip[1] - ly, tip[2] + 0.5]
        b = [a[0], a[1] - 3.0 - 8.0 * drool, a[2]]
        zcap(B, a, b, 1.1, 0.7, SLUDGE)
        zblob(B, b, 1.3, 1.6, SLUDGE, tex=lambda u, v, x, y: SHEEN[2] if u < -0.2 and v < -0.2 else 0)
    B.cur = BODY; B.line = SLUDGE[0]


# ---------------------------------------------------------------- the tentacles
class Tendril:
    """a thick tentacle: a chain of points (Verlet) with gravity, damping, fixed segment lengths and bending stiffness. Muscles pull
    every point toward a pose (a curve that sways and writhes in slow loops) and, when it strikes, the tip toward a target; a slow
    wave runs along it at the idle loop's frequency, so the idle loops"""
    def __init__(self, h, phi, n, seg, w0, w1, seed, lift, upper, facing):
        r = G.pole_r(h) + 1.0 * G.R
        self.h, self.phi, self.upper, self.facing = h, phi, upper, facing
        self.root = [r * math.sin(phi), h, r * math.cos(phi)]
        self.hs = [math.sin(phi), 0.0, math.cos(phi)]                                          # straight out from the pole
        self.dir = nrm([math.sin(phi), lift, math.cos(phi)])
        self.side = nrm([math.cos(phi), 0.0, -math.sin(phi)])
        self.n, self.seg, self.w0, self.w1, self.seed = n, seg, w0, w1, seed
        self.p = [add(self.root, self.dir, seg * i) for i in range(n)]; self.q = [list(c) for c in self.p]
        self.pose = None; self.kpose = 0.0; self.target = None; self.wave = 1.0; self.stiff = 0.06; self.shape = 0.9

    def width(self, i):
        """its radius at point i: thick where it leaves the body, tapering to the neck"""
        u = i / (self.n - 1)
        return self.w0 + (self.w1 - self.w0) * u ** 0.75

    def step(self, dt, t):
        g = -70.0; damp = 0.93
        for i in range(2, self.n):
            p, q = self.p[i], self.q[i]
            v = [(p[k] - q[k]) * damp for k in range(3)]
            self.q[i] = list(p)
            w = i / (self.n - 1)
            f = [0.0, g * (0.3 + 0.7 * w), 0.0]
            if self.pose:
                kp = self.kpose * (0.35 + 0.65 * w)
                f = [f[k] + (self.pose[i][k] - p[k]) * kp for k in range(3)]
            if self.target:
                tx, ty, tz, k = self.target
                f[0] += (tx - p[0]) * k * w * w; f[1] += (ty - p[1]) * k * w * w; f[2] += (tz - p[2]) * k * w * w
            wv = math.sin(OM * t - i * 0.42 + self.seed) * 60 * (0.25 + w) * self.wave        # a slow wave travelling out along it
            f[0] += wv * self.side[0]; f[2] += wv * self.side[2]
            f[1] += math.cos(OM * t - i * 0.35 + self.seed * 1.3) * 40 * (0.25 + w) * self.wave
            self.p[i] = [p[k] + v[k] + f[k] * dt * dt for k in range(3)]
        for _ in range(10):
            self.p[0] = list(self.root)
            self.p[1] = add(self.root, self.dir, self.seg)                                   # it leaves the sludge pointing outward
            for i in range(2, self.n):
                a, b = self.p[i - 1], self.p[i]
                d = [b[k] - a[k] for k in range(3)]; L = math.sqrt(dot(d, d)) or 1e-6
                corr = (L - self.seg) / L
                if i == 2: self.p[i] = [b[k] - d[k] * corr for k in range(3)]
                else:
                    self.p[i - 1] = [a[k] + d[k] * corr * 0.5 for k in range(3)]; self.p[i] = [b[k] - d[k] * corr * 0.5 for k in range(3)]
            for i in range(2, self.n):                                                       # bending stiffness: toward the pose's own bend
                a, b, c = self.p[i - 2], self.p[i - 1], self.p[i]                            # (straight where it has none)
                want = [2 * b[k] - a[k] for k in range(3)]; s = self.stiff * (1 - i / self.n * 0.6)
                if self.pose and self.shape:
                    want = lerp(want, add(b, [self.pose[i][k] - self.pose[i - 1][k] for k in range(3)]), self.shape)
                self.p[i] = [c[k] + (want[k] - c[k]) * s for k in range(3)]


def bezier_pts(P0, P1, P2, P3, n, seg):
    """n points evenly spaced along a cubic curve, its whole length (the tentacle's own segments stay 'seg' long: the pose is only
    what its muscles pull toward)"""
    fine = []
    for i in range(301):
        u = i / 300; a, b, c, d = (1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3
        fine.append([a * P0[k] + b * P1[k] + c * P2[k] + d * P3[k] for k in range(3)])
    cum = [0.0]
    for i in range(1, len(fine)): cum.append(cum[-1] + math.sqrt(sum((fine[i][k] - fine[i - 1][k]) ** 2 for k in range(3))))
    out = []; j = 0
    for i in range(n):
        want = cum[-1] * i / (n - 1)
        while j < len(fine) - 2 and cum[j + 1] < want: j += 1
        t = (want - cum[j]) / max(1e-9, cum[j + 1] - cum[j])
        out.append(lerp(fine[j], fine[j + 1], clamp(t, 0.0, 1.0)))
    return out


def draw_tendril(B, C, k, pts, frame):
    """one round tentacle: the swelling of sludge it rises out of (part of the body, so it melts in with no line), then capsules
    along its points, thick at the root and tapering, a little uneven, shaded round with the oily sheen on its lit side"""
    n = len(pts)
    B.cur = BODY; B.line = SLUDGE[0]
    rr = C.w0 * 1.55
    zblob(B, pts[0], rr, rr * 0.86, SLUDGE, flat=0.35, tex=lambda u, v, x, y: sludge_color(0.75, x, y, frame) if u < -0.3 and v < -0.35 else 0)
    rad = [(C.width(i) + 1.8 * math.exp(-i / 1.4)) * (1 + 0.06 * math.sin(i * 1.9 + k * 2.3)) for i in range(n)]
    for i in range(n - 1):
        B.cur = ('t', k, i)
        r0, r1 = rad[i], rad[i + 1]
        zcap(B, pts[i], pts[i + 1], r0, r1, SLUDGE, flat=0.28,
             tex=lambda t, s, x, y, r0=r0: sludge_color(0.75, x, y, frame) if s < -0.5 and r0 > 1.6 else 0)
    B.cur = BODY


# ---------------------------------------------------------------- the choreography
def make_tendrils():
    # (height, angle round the pole, points, segment length, radius at the root and at the tip, wave seed, lift, upper, facing): two
    # under the crown, two low on the pole, never out of the eye; the heads on the left look left, those on the right look right
    return [Tendril(0.84 * G.POLE_H, -1.30, 15, 4.0, 5.6, 3.0, 0.0, 0.2, True, -1),
            Tendril(0.80 * G.POLE_H, 1.34, 15, 4.0, 5.6, 3.0, 2.1, 0.2, True, 1),
            Tendril(0.29 * G.POLE_H, -0.92, 17, 4.0, 6.0, 3.0, 4.0, -0.7, False, -1),
            Tendril(0.26 * G.POLE_H, 1.02, 17, 4.0, 6.0, 3.0, 5.3, -0.7, False, 1)]


def idle_pose(C, j, t, rear=0.0, reach=0.0):
    """the tentacle's resting curve: the upper ones rise and hold their heads up beside the crown, the lower ones sag to the ground and
    rear up again beside it like snakes; a slow S-shaped writhe runs along them, and they sway in slow loops. rear draws the head
    back and up, reach throws it forward"""
    hs = C.hs; ph = OM * t + j * 1.7
    sw = [5 * math.cos(ph), 3 * math.sin(ph + 0.6) + 1.5 * math.sin(2 * ph), 5 * math.sin(ph)]
    R0 = C.root
    if C.upper:
        P1 = [R0[0] + hs[0] * 18, R0[1] + 2, R0[2] + hs[2] * 18]
        P2 = [R0[0] + hs[0] * 34 + sw[0] * 0.4, R0[1] + 12 + sw[1] * 0.4, R0[2] + hs[2] * 34 + 4]
        P3 = [R0[0] + hs[0] * 30 + sw[0], R0[1] + 24 + sw[1], R0[2] + hs[2] * 30 + 14 + sw[2]]
    else:
        P1 = [R0[0] + hs[0] * 18, R0[1] - 16, R0[2] + hs[2] * 18 + 2]
        P2 = [R0[0] + hs[0] * 38 + sw[0] * 0.4, R0[1] - 24 + sw[1] * 0.3, R0[2] + hs[2] * 38 + 6]
        P3 = [R0[0] + hs[0] * 44 + sw[0], R0[1] - 6 + sw[1], R0[2] + hs[2] * 44 + 16 + sw[2]]
    if rear:                                                                                  # drawn back and up, ready to strike
        P2 = [P2[0] - hs[0] * 3 * rear, P2[1] + 6 * rear, P2[2] - 5 * rear]
        P3 = [P3[0] - hs[0] * 5 * rear, P3[1] + (10 if C.upper else 14) * rear, P3[2] - 10 * rear]
    if reach:                                                                                 # thrown forward at whatever stands before it
        P2 = [P2[0] - hs[0] * 3 * reach, P2[1] - 1 * reach, P2[2] + 6 * reach]
        P3 = [P3[0] - hs[0] * 8 * reach, P3[1] - (8 if C.upper else -4) * reach, P3[2] + 14 * reach]
    pts = bezier_pts(R0, P1, P2, P3, C.n, C.seg)
    for i in range(1, C.n):                                                                   # the writhe: an S-curve running out along it
        u = i / (C.n - 1)
        w = 3.5 * math.sin(2 * math.pi * 0.85 * u - OM * t + C.seed) * math.sin(math.pi * u)
        pts[i] = [pts[i][0] + C.side[0] * w, pts[i][1] + 0.6 * w, pts[i][2] + C.side[2] * w]
    return pts


def idle_nod(j, t):
    return 0.12 * math.sin(OM * t + j * 1.9)


def eye_idle(f):
    u = (f % NI) / NI
    look = (math.sin(u * 2 * math.pi) * 0.9, 0.35 * math.sin(u * 4 * math.pi + 0.6))
    open_ = 1.0 if (f % NI) not in (16, 17) else (0.05 if (f % NI) == 16 else 0.45)
    return look, open_, 0.0


def drips_at(clock):
    out = []
    for i in range(4):
        h, phi = (30 + 18 * i) * G.T, -0.6 + 0.55 * i
        L = (clock * 7.0 / 12.0 + i * 3.1) % 7.0                                               # each drip swells, lets a bead fall: twice a loop
        b = None
        if L > 5.0: b = h - 6.0 * G.T - (L - 5.0) * 9.0 * G.T
        out.append((h, phi, (min(L, 5.0) + 1.0) * G.T, b))
    return out


SPITS = [(2, 11), (1, 15), (0, 19)]                       # (tentacle, frame the glob leaves): low left, then upper right, then upper left
ATK_OFF = (NI - NA % NI) % NI                              # an attack runs on the idle's clock from here, so its last frame is the idle's
                                                           # last and idle frame 0 follows it


def simulate(kind):
    """run the sequence: per frame the clock, the tentacles' points, each head's state (jaw, nod, glob...) and the eye's"""
    tendrils = make_tendrils()
    dt = 1 / 120.0; sub = 8
    t = 0.0
    def drive(t):
        for j, C in enumerate(tendrils):
            C.pose = idle_pose(C, j, t); C.kpose = 40.0; C.target = None; C.wave = 1.0; C.shape = 0.9
    for f in range(NI * 4):                                                                   # settle into the idle's steady sway
        drive(t)
        for _ in range(sub):
            for C in tendrils: C.step(dt, t)
            t += dt
    idle_states = []
    for f in range(NI):
        idle_states.append(([[list(p) for p in C.p] for C in tendrils], [[list(q) for q in C.q] for C in tendrils], t))
        drive(t)
        for _ in range(sub):
            for C in tendrils: C.step(dt, t)
            t += dt
    if kind == 'idle':
        out = []
        for f in range(NI):
            pts, _, tt = idle_states[f]
            heads = [dict(mouth=0.0, nod=idle_nod(j, tt)) for j in range(len(tendrils))]
            look, open_, dil = eye_idle(f)
            out.append(dict(clock=f, pts=pts, heads=heads, look=look, open_=open_, dil=dil))
        return out
    # an attack starts from the idle at the frame its clock says
    for j, C in enumerate(tendrils):
        C.p = [list(p) for p in idle_states[ATK_OFF][0][j]]; C.q = [list(q) for q in idle_states[ATK_OFF][1][j]]
    t = idle_states[ATK_OFF][2]
    out = []
    for f in range(NA):
        clock = f + ATK_OFF
        heads = []
        look, open_, dil = eye_idle(clock)
        open_ = 1.0                                                                               # it never blinks while it attacks
        for j, C in enumerate(tendrils):
            rear = reach = 0.0; tgt = None; nod = idle_nod(j, t); mouth = glob = drool = 0.0; spray = 0; kp = 40.0; wave = 1.0; shape = 0.9
            if kind == 'lash':
                lash = {2: (10, 15, [8.0, 2.0, 60.0]), 3: (13, 18, [-8.0, 2.0, 60.0]), 0: (12, 17, [-50.0, 66.0, 44.0]), 1: (15, 20, [50.0, 64.0, 44.0])}[j]
                rear = smooth((f - 1) / 6) * (1 - smooth((f - lash[0] + 2) / 2))                    # all rear back, heads thrown back, jaws dropping
                wave = 1.0 + 1.2 * smooth((f - 2) / 4) * (1 - smooth((f - 22) / 6))
                mouth = 0.55 * smooth((f - 3) / 5) * (1 - smooth((f - 21) / 5))
                nod = -0.3 * rear
                if lash[0] <= f <= lash[1]:                                                       # then each lashes at whatever stands before it,
                    tgt = lash[2] + [150.0]; kp = 4.0; shape = 0.15; mouth = 1.0; nod = 0.3       # screaming
                elif f > lash[1]:                                                                 # and draws back to its pose
                    shape = 0.15 + 0.75 * smooth((f - lash[1]) / 5); kp = 4.0 + 36.0 * smooth((f - lash[1]) / 5)
                    nod = 0.3 * (1 - smooth((f - lash[1]) / 5))
                look = (0.1 * math.sin(f * 0.9), 0.6 if f > 7 else 0.25)
                dil = smooth((f - 2) / 5) * (1 - smooth((f - 24) / 6))
            else:                                                                                 # spit
                look = (0.12 * math.sin(f * 0.7), 0.5 if f > 4 else 0.2)
                dil = smooth((f - 3) / 5) * (1 - smooth((f - 25) / 5))
                me = [s_ for s_ in SPITS if s_[0] == j]
                if me:
                    s_ = me[0][1]
                    if s_ - 8 <= f < s_:                                                         # rears back, the head thrown back, the jaw
                        rear = smooth((f - (s_ - 8)) / 5)                                        # dropping, a glob welling up in the mouth
                        nod = -0.35 * rear
                        mouth = smooth((f - (s_ - 6)) / 4)
                        glob = smooth((f - (s_ - 5)) / 4)
                    elif s_ <= f <= s_ + 2:                                                      # lunges forward and down, and spits
                        reach = 1.0; kp = 45.0; mouth = 1.0; spray = f - s_ + 1; nod = 0.55 if C.upper else 0.22
                    elif s_ + 2 < f <= s_ + 8:                                                   # drools, the jaw closing, settling back
                        e = smooth((f - (s_ + 2)) / 5)
                        reach = 1 - e; mouth = 1.0 - e; nod = (0.55 if C.upper else 0.22) * (1 - e) + idle_nod(j, t) * e
                        drool = 1.0 - smooth((f - (s_ + 4)) / 4)
            C.pose = idle_pose(C, j, t, rear, reach); C.kpose = kp; C.target = tgt; C.wave = wave; C.shape = shape
            heads.append(dict(mouth=mouth, nod=nod, glob=glob, spray=spray, drool=drool))
        for _ in range(sub):
            for C in tendrils: C.step(dt, t)
            t += dt
        pts = [[list(p) for p in C.p] for C in tendrils]
        ease = smooth((f - (NA - 8)) / 7)                                                       # the last frames ease onto the idle's own poses
        ip, _, it = idle_states[clock % NI]
        if ease > 0:
            pts = [[lerp(pts[j][i], ip[j][i], ease) for i in range(len(pts[j]))] for j in range(len(tendrils))]
            ilook, iopen, idil = eye_idle(clock)
            look = (look[0] + (ilook[0] - look[0]) * ease, look[1] + (ilook[1] - look[1]) * ease); dil *= (1 - ease)
        for j, hd in enumerate(heads):
            hd['nod'] = hd['nod'] + (idle_nod(j, it) - hd['nod']) * ease; hd['mouth'] *= (1 - ease)
        out.append(dict(clock=clock, pts=pts, heads=heads, look=look, open_=open_, dil=dil))
    return out


HEAD_KEEP = (EYE, DROP) + tuple(('t', k, 'head') for k in range(4))       # drawn pixel by pixel: the clean-up leaves them be


def render_frame(st, tendrils):
    B = Buf(G)
    clock = st['clock']
    flow = -2 * math.pi * (clock % NI) / NI / 3.0                                                # the coils' swellings creep down, a loop a cycle
    draw_body(B, G, clock, flow, st['look'], st['open_'], st['dil'], drips_at(clock))
    for j, C in enumerate(tendrils):
        draw_tendril(B, C, j, st['pts'][j], clock)
    for j, C in enumerate(tendrils):
        hd = st['heads'][j]; pts = st['pts'][j]
        draw_head(B, j, pts[-1], C.facing, head_angle(pts, C.facing, hd['nod']), hd['mouth'], clock,
                  hd.get('glob', 0.0), hd.get('spray', 0), hd.get('drool', 0.0))
    finish(B, keep=HEAD_KEEP)
    return frame_image(B)


def head_point(st, tendrils, j, local):
    """a point of tentacle j's head in this frame (in head coordinates) as the frame pixel, the point on the ground under it and its height"""
    pts = st['pts'][j]; hd = st['heads'][j]; C = tendrils[j]
    ang = head_angle(pts, C.facing, hd['nod'])
    dx, dy = to_screen(local, C.facing, ang)
    tip = pts[-1]; sx, sy = P(tip)
    return dict(x=int(round(G.FX + round(sx) + dx)), y=int(round(G.FY + round(sy) + dy)),
                ground={'x': int(round(G.FX + round(sx) + dx)), 'y': int(round(G.FY + 0.5 * tip[2]))}, height=int(round(tip[1] - dy))), ang


def mouth_spawn(st, tendrils, j):
    """where the glob leaves tentacle j's mouth in this frame: the frame pixel, the ground under it, its height, the way the face points"""
    C = tendrils[j]; hd = st['heads'][j]
    d, ang = head_point(st, tendrils, j, mouth_local(hd['mouth']))
    fx, fy = C.facing * math.cos(ang), math.sin(ang); l = math.hypot(fx, fy) or 1
    d['facing'] = {'x': round(fx / l, 2), 'y': round(fy / l, 2)}
    return d


# ---------------------------------------------------------------- the sludge it spits: the glob in flight, the splat, the puddle
SLUDGE_ANIMS = [            # name, frame w, h, anchor x, y, frames, ms, loop
    ('glob', 24, 30, 12, 11, 6, 66, True),
    ('glob_shadow', 16, 8, 8, 4, 1, 66, True),
    ('splat', 48, 32, 24, 17, 7, 60, False),
    ('puddle', 40, 24, 20, 12, 8, 110, True),
    ('puddle_dry', 40, 24, 20, 12, 5, 100, False),
]


def small_buf(w, h, ax, ay):
    g = Geo(W=w, H=h, FX=ax, FY=ay); return Buf(g)


def gloss(u, v, x, y):
    """the oily light on a ball of sludge: a thin purple sheen along its upper left edge, a bright glint, a little teal light
    bounced up into its lower right"""
    d = u * u + v * v
    if -0.55 < u < -0.25 and -0.62 < v < -0.32: return SHEEN[2]
    if d > 0.5 and u + v < -0.75 and u < 0.2 and v < 0.2: return SHEEN[0]
    if u > 0.3 and v > 0.3 and d > 0.62: return (52, 74, 96)
    return 0


def glob_frame(k):
    """the flying glob: a ball of black sludge wobbling (squash and stretch, a lump rolling round it), drips hanging under it, one
    letting go and falling behind"""
    B = small_buf(24, 30, 12, 11)
    ph = 2 * math.pi * k / 6
    rx, ry = 5.6 + 0.5 * math.sin(ph), 5.2 - 0.5 * math.sin(ph)
    B.cur = BODY; B.line = SLUDGE[0]
    for (dx, L0, off) in ((-2.6, 2.5, 0), (3.0, 1.0, 3)):                                     # the drips: a neck stretching, a bead on it
        L = (k + off) % 6
        ln = L0 + min(L, 3) * 1.3
        mm.cap(B, dx, ry - 1.5, 1.1, dx * 1.05, ry + ln, 0.6, SLUDGE, shade=-0.2)
        mm.blob(B, dx * 1.05, ry + ln + 1.2, 1.4, 1.6, SLUDGE, shade=-0.15, tex=lambda u, v, x, y: SHEEN[0] if u < -0.3 and v < -0.3 else 0)
        if L >= 4:                                                                               # the bead let go: it falls behind
            B.cur = DROP
            mm.blob(B, dx * 1.1, ry + L0 + 4.5 + (L - 4) * 2.8, 1.3, 1.5, SLUDGE, shade=-0.15, tex=lambda u, v, x, y: SHEEN[0] if u < -0.3 and v < -0.3 else 0)
            B.cur = BODY
    la = ph + 0.8                                                                                # a lump rolling round it as it wobbles
    mm.blob(B, math.cos(la) * rx * 0.72, math.sin(la) * ry * 0.68, 2.6, 2.3, SLUDGE, flat=0.3, shade=-0.25)
    mm.blob(B, 0.0, 0.0, rx, ry, SLUDGE, flat=0.35, shade=-0.3, tex=gloss)
    finish(B)
    return frame_image(B)


def shadow_frame():
    im = Image.new('RGBA', (16, 8), (0, 0, 0, 0)); px = im.load()
    for y in range(8):
        for x in range(16):
            e = ((x - 7.5) / 6.6) ** 2 + ((y - 3.5) / 3.1) ** 2
            if e <= 1: px[x, y] = (20, 12, 18, 120 if e < 0.45 else 75)
    return im


def puddle_shape(B, rx, ry, k, seed, bubbles=True, lumps=0.0):
    """a puddle of sludge on the ground (an ellipse, flattened by the view), its edge wavering, an oily sheen across it"""
    rnd = random.Random(seed)
    lobes = [(rnd.uniform(0, 2 * math.pi), rnd.uniform(0.5, 0.9), rnd.uniform(2.2, 3.6)) for _ in range(6)]
    B.cur = BODY; B.line = SLUDGE[0]
    for y in range(-int(ry) - 3, int(ry) + 4):
        for x in range(-int(rx) - 4, int(rx) + 5):
            a = math.atan2(y / max(ry, 0.1), x / max(rx, 0.1))
            wob = 1 + 0.08 * math.sin(a * 3 + seed + k * 0.8) + 0.05 * math.sin(a * 5 - k * 1.1)
            e = (x / (rx * wob)) ** 2 + (y / (ry * wob)) ** 2
            if e > 1: continue
            lam = 0.05 - e * 0.3
            if x < -rx * 0.15 and y < -ry * 0.1 and 0.25 < e < 0.75: lam = 0.6                   # the sheen: a band on the upper left
            c = tone(SLUDGE, lam)
            if lam > 0.55: c = SHEEN[0] if (x + 2 * y + k) % 9 else SHEEN[1]
            B.set(x, y, c, 0.0)
    for (a, rr, sz) in lobes:                                                                    # lumps round its edge
        cx, cy = math.cos(a) * rx * rr, math.sin(a) * ry * rr
        mm.blob(B, cx, cy, sz * (1 + lumps) * rx / 13, sz * 0.55 * (1 + lumps) * rx / 13, SLUDGE, flat=0.5,
                tex=lambda u, v, x, y: SHEEN[0] if u < -0.4 and v < -0.4 else 0)


def bubble(B, x, y, r, stage):
    """a bubble swelling in the sludge (stage 0: a dome, lit on its upper left, a glint, a dark rim below), then popped (stage 2: a
    ring of sheen where it was)"""
    B.cur = DROP                                                                                  # (kept as drawn by the clean-up)
    if stage < 2:
        ry = max(1.0, r * 0.8)
        for yy in range(int(math.floor(y - ry - 1)), int(math.ceil(y + ry)) + 2):
            for xx in range(int(math.floor(x - r - 1)), int(math.ceil(x + r)) + 2):
                u, v = (xx - x) / (r + 0.4), (yy - y) / (ry + 0.4)
                d = u * u + v * v
                if d > 1:
                    if d < 1.7 and v > 0.2: B.set(xx, yy, SLUDGE[0], 0.0)                      # its shadow on the sludge below it
                    continue
                c = SHEEN[0] if (u + v < -0.5 and d > 0.3) else SLUDGE[5] if u + v < 0.2 else SLUDGE[4]
                B.set(xx, yy, c, 0.0)
        if r >= 1.5: B.set(x - r * 0.35, y - ry * 0.35, SHEEN[2], 0.0)
    else:
        for a in range(12):
            t = a / 12 * 2 * math.pi
            B.set(x + math.cos(t) * r * 1.3, y + math.sin(t) * r * 0.75, SHEEN[0] if math.sin(t) < 0.3 else SLUDGE[5], 0.0)
    B.cur = BODY


BUBBLES = [(-5, 0, 2.6, 0), (4, 1, 2.0, 3), (-1, 3, 1.6, 5), (7, -1, 1.5, 6)]               # x, y, size, the frame it starts


def puddle_frame(k, rx=13.0, ry=6.2, shrink=0.0, seed=7):
    B = small_buf(40, 24, 20, 12)
    puddle_shape(B, rx * (1 - shrink), ry * (1 - shrink), k, seed)
    for (bx, by, r, k0) in BUBBLES:                                                             # bubbles swell and pop, each in its turn
        st = (k - k0) % 8
        if shrink > 0.5: break
        if st < 3: bubble(B, bx * (1 - shrink), by * (1 - shrink), r * (0.5 + 0.35 * st), 0)
        elif st == 3: bubble(B, bx * (1 - shrink), by * (1 - shrink), r * 1.2, 2)
    finish(B)
    return frame_image(B)


def dry_frame(k):
    """the puddle drying up: it shrinks and breaks into smaller pools, then is gone"""
    B = small_buf(40, 24, 20, 12)
    s = (k + 1) / 5.0
    rnd = random.Random(19)
    if k < 4:
        puddle_shape(B, 13.0 * (1 - 0.55 * s), 6.2 * (1 - 0.55 * s), k, 7)
        for j in range(3):
            a = rnd.uniform(0, 2 * math.pi); d = rnd.uniform(0.75, 1.0)
            rr = max(0.0, 2.4 - 0.5 * k)
            if rr > 0.6: mm.blob(B, math.cos(a) * 12 * d, math.sin(a) * 5.5 * d, rr, rr * 0.6, SLUDGE, flat=0.5)
    else:
        for (x, y, r) in ((-3, 0, 1.6), (2, 1, 1.3)):
            mm.blob(B, x, y, r, r * 0.6, SLUDGE, flat=0.5)
    finish(B)
    return frame_image(B)


def splat_frame(k):
    """the glob landing: it squashes, bursts into a crown of spikes and a ring of droplets thrown up and out, they rain down round
    a puddle, which settles (the last frame is the puddle's first)"""
    B = small_buf(48, 32, 24, 17)
    rnd = random.Random(23)
    spikes = [(i / 9 * 2 * math.pi + rnd.uniform(-0.2, 0.2), rnd.uniform(0.8, 1.25)) for i in range(9)]
    drops = [(i / 7 * 2 * math.pi + rnd.uniform(-0.3, 0.3) + 0.3, rnd.uniform(0.85, 1.2), rnd.uniform(1.0, 1.6)) for i in range(7)]
    B.cur = BODY; B.line = SLUDGE[0]
    if k == 0:                                                                                  # contact: the ball squashed on the ground
        puddle_shape(B, 6.0, 3.0, 0, 3)
        mm.blob(B, 0, -2.5, 5.2, 3.6, SLUDGE, flat=0.25, tex=gloss)
    elif k <= 2:                                                                                # the burst: a crown of spikes, drops thrown up
        R = 9.0 + 3.0 * k
        puddle_shape(B, R * 0.8, R * 0.4, k, 3, lumps=0.2)
        for (a, l) in spikes:
            ex, ey = math.cos(a) * R * l, math.sin(a) * R * l * 0.5
            hgt = (3.0 if k == 1 else 1.5) * (0.5 + 0.5 * -math.sin(a))
            mm.cap(B, ex * 0.45, ey * 0.45, 1.8, ex, ey - hgt, 0.9, SLUDGE, flat=0.4, tex=lambda t, s_, x, y: SHEEN[0] if s_ < -0.4 and t < 0.6 else 0)
        B.cur = DROP
        for (a, d, r) in drops:
            dd = d * (12.0 + 5.0 * k); h = (5.0 if k == 1 else 6.5) * d
            mm.blob(B, math.cos(a) * dd, math.sin(a) * dd * 0.5 - h, r, r, SLUDGE, tex=lambda u, v, x, y: SHEEN[0] if u < -0.2 and v < -0.2 else 0)
    elif k <= 4:                                                                                # the drops fall back round it
        puddle_shape(B, 13.0 - (k - 3) * 0.3, 6.4, k, 7, lumps=0.25 if k == 3 else 0.1)
        B.cur = DROP
        for (a, d, r) in drops:
            dd = d * (19.0 + 1.0 * k)
            h = 3.5 * d if k == 3 else 0.0
            ry = r * (1.0 if k == 3 else 0.6)
            mm.blob(B, math.cos(a) * dd * (0.95 if k == 4 else 1.0), math.sin(a) * dd * 0.5 * (0.95 if k == 4 else 1.0) - h, r * (1.0 if k == 3 else 1.25), ry, SLUDGE, flat=0.4,
                    tex=lambda u, v, x, y: SHEEN[0] if u < -0.2 and v < -0.2 else 0)
    elif k == 5:                                                                                # the spots seep back toward the puddle
        puddle_shape(B, 13.0, 6.2, k, 7, lumps=0.05)
        B.cur = DROP
        for (a, d, r) in drops[::2]:
            dd = d * 16.5
            mm.blob(B, math.cos(a) * dd, math.sin(a) * dd * 0.5, r * 0.9, r * 0.5, SLUDGE, flat=0.5)
    else:
        puddle_shape(B, 13.0, 6.2, 0, 7)
        for (bx, by, r, k0) in BUBBLES:
            st = (0 - k0) % 8
            if st < 3: bubble(B, bx, by, r * (0.5 + 0.35 * st), 0)
            elif st == 3: bubble(B, bx, by, r * 1.2, 2)
    finish(B)
    return frame_image(B)


def sludge_frames():
    return {'glob': [glob_frame(k) for k in range(6)], 'glob_shadow': [shadow_frame()], 'splat': [splat_frame(k) for k in range(7)],
            'puddle': [puddle_frame(k) for k in range(8)], 'puddle_dry': [dry_frame(k) for k in range(5)]}


FLIGHT = dict(speed=130, gravity=400, up_speed=80, units='native pixels and seconds')
IMPACT = dict(radius=12, radius_y=6)
PUDDLE = dict(radius=12, radius_y=6, ms=3000)


def aim_up_speed(h0, dist, speed=FLIGHT['speed'], g=FLIGHT['gravity']):
    """the up speed that lands a glob spat from height h0 exactly 'dist' pixels away (along the ground) at 'speed'"""
    T = max(0.15, dist / speed)
    return (0.5 * g * T * T - h0) / T


def lash_hits(seq, tendrils):
    """for each lashing tentacle, the frame its head reaches furthest out in front, and where the head is then (its middle)"""
    hits = []
    for j, (f0, f1) in ((2, (10, 15)), (3, (13, 18)), (0, (12, 17)), (1, (15, 20))):
        best = max(range(f0, f1 + 2), key=lambda f: seq[f]['pts'][j][-1][2] - 0.3 * seq[f]['pts'][j][-1][1])
        d, _ = head_point(seq[best], tendrils, j, HEAD_CENTRE)
        hits.append(dict(frame=best, cable=CABLE_NAMES[j], **d))
    return sorted(hits, key=lambda h: h['frame'])


CABLE_NAMES = ['upper left', 'upper right', 'lower left', 'lower right']


def on_bg(im, scale, bg=(52, 58, 50, 255)):
    b = Image.new('RGBA', im.size, bg); b.alpha_composite(im)
    return b.resize((im.width * scale, im.height * scale), Image.NEAREST)


def save_gif(frames, path, ms):
    pal = [f.convert('RGB').convert('P', palette=Image.ADAPTIVE, colors=128) for f in frames]
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=ms, loop=0, disposal=2)


def spit_preview(spit, spits, sl):
    """the spit as the game would play it: each glob spawned at its mouth on its frame, flying an aimed arc to a mark in front,
    splatting and leaving a puddle; its shadow on the ground under it"""
    PAD_B, PAD_X = 96, 40
    CW, CH = G.W + 2 * PAD_X, G.H + PAD_B
    bx, by = PAD_X + G.FX, G.FY                                                                  # the monolith's base on the canvas
    marks = [(-46, 62), (40, 70), (-6, 84)]                                                      # where each glob is aimed (from the base)
    shots = []
    for (sp, mk) in zip(spits, marks):
        g0 = (sp['ground']['x'] - G.FX, sp['ground']['y'] - G.FY)
        dist = math.hypot(mk[0] - g0[0], mk[1] - g0[1])
        shots.append(dict(f0=sp['frame'], g0=g0, mk=mk, h0=sp['height'], up=aim_up_speed(sp['height'], dist), dist=dist))
    total = NA + 46
    out = []
    dt = MS / 1000.0
    for f in range(total):
        c = Image.new('RGBA', (CW, CH), (52, 58, 50, 255))
        layer = []
        for s_ in shots:
            k = f - s_['f0']
            if k < 0: continue
            T = s_['dist'] / FLIGHT['speed']; t = k * dt
            if t < T:
                u = t / T
                gx = s_['g0'][0] + (s_['mk'][0] - s_['g0'][0]) * u; gy = s_['g0'][1] + (s_['mk'][1] - s_['g0'][1]) * u
                h = s_['h0'] + s_['up'] * t - 0.5 * FLIGHT['gravity'] * t * t
                layer.append(('glob_shadow', gx, gy, 0)); layer.append(('glob', gx, gy - h, k % 6))
            else:
                kk = int((t - T) / dt)
                if kk < 7: layer.append(('splat', s_['mk'][0], s_['mk'][1], kk))
                elif kk < 7 + 24: layer.append(('puddle', s_['mk'][0], s_['mk'][1], (kk - 7) % 8))
                elif kk < 7 + 24 + 5: layer.append(('puddle_dry', s_['mk'][0], s_['mk'][1], kk - 31))
        for kind, x, y, k in layer:                                                              # what lies on the ground goes first
            if kind in ('glob_shadow', 'splat', 'puddle', 'puddle_dry'):
                a = [r for r in SLUDGE_ANIMS if r[0] == kind][0]
                c.alpha_composite(sl[kind][k], (int(round(bx + x - a[3])), int(round(by + y - a[4]))))
        c.alpha_composite(spit[min(f, NA - 1)] if f < NA else IDLE_FRAMES[(f - NA) % NI], (PAD_X, 0))
        for kind, x, y, k in layer:
            if kind == 'glob':
                c.alpha_composite(sl['glob'][k], (int(round(bx + x - 12)), int(round(by + y - 11))))
        out.append(c.resize((CW * 2, CH * 2), Image.NEAREST))
    return out


IDLE_FRAMES = []


def write_notes(J, SJ):
    A = J['animations']; SA = SJ['animations']
    spit_rows = '\n'.join('| %d | %s | (%d, %d) | %d | (%d, %d) |' % (s['frame'], s['cable'], s['x'], s['y'], s['height'], s['ground']['x'], s['ground']['y'])
                          for s in A['spit']['spits'])
    hit_rows = '\n'.join('| %d | %s | (%d, %d) | %d |' % (h['frame'], h['cable'], h['x'], h['y'], h['height']) for h in A['lash']['hits'])
    sl_rows = '\n'.join('| %s | %d | %d x %d | (%d, %d) | %d | %d | %s |' % (k, a['row'], a['frame']['w'], a['frame']['h'], a['anchor']['x'], a['anchor']['y'],
                                                                       a['frames'], a['ms'], 'loops' if a['loop'] else 'once') for k, a in SA.items())
    F, I, Pd = SJ['flight'], SJ['impact'], SJ['puddle']
    text = f"""# Monolith boss

The demonic monolith, built bigger: thicker and taller, with a larger eye and four thick, round tentacles. Each tentacle ends in a dark
human head, sculpted as if from wet black stone and seen in profile, with empty sockets. Its jaw drops open in a scream to spit globs of
black sludge. Made by `make_monolith_boss.py`, which reuses `make_monolith.py`.

Like every creature in the pack, it is one continuous surface. The tentacles rise out of swellings of sludge on the body with no seam.
Where one part passes in front of another, the parts are told apart by a darker tone, never by a black line. Only the outer silhouette
has the near-black outline. The heads are near-black with a cold rim of light on the upper left.

## Files

| file | what |
|---|---|
| `monolith_boss_sheet.png` | the boss: frames {J['frame']['w']} x {J['frame']['h']}, base (where it stands on the ground) at ({J['base']['x']}, {J['base']['y']}) |
| `monolith_boss_sheet.json` | its frame size, base, and each animation's row, frame count, ms and loop; the spit spawn points and lash hits |
| `sludge_sheet.png` | the spat sludge: the flying glob, its shadow, the splat, the puddle and the puddle drying, one animation a row |
| `sludge_sheet.json` | each sludge animation's row, `y` offset, frame size, anchor, frames, ms and loop; suggested flight, impact and puddle numbers |
| `preview_monolith_boss_idle.gif`, `_lash.gif`, `_spit.gif` | the three animations at 2x (the spit preview also shows the globs flying, landing and pooling as the game would play them) |
| `preview_sludge.gif` | the glob in flight, the splat, the puddle bubbling and drying, at 4x |

## The boss: animations

All at {A['idle']['ms']} ms a frame. The single view faces the camera.

| animation | row | frames | plays | what happens |
|---|---|---|---|---|
| idle | {A['idle']['row']} | {A['idle']['frames']} | loops | the eye looks about and blinks (frames 16-17); the tentacles sway and writhe, the heads nodding with their jaws shut |
| lash | {A['lash']['row']} | {A['lash']['frames']} | once | all four rear back with heads thrown back and jaws dropping, then lash in turn, screaming: the lower two sweep the ground in front, the upper two swing out to the sides |
| spit | {A['spit']['row']} | {A['spit']['frames']} | once | three heads, one after another, are thrown back as the jaw drops and a glob wells up in the mouth, then lunge forward and spit |

Both attacks end on the idle's last pose, so continue with idle frame 0.

### Spit: when and where to spawn the glob

On each spit frame the head lunges forward with its mouth wide open and empty, and a spray of droplets at the lips. Spawn the projectile
as that frame begins. The frame before still shows the glob in the mouth. The `cable` column (and JSON key) names the tentacle.

The table gives frame pixels, counted from the frame's top left. To place a point in the world, add (x - {J['base']['x']}, y - {J['base']['y']}) to the
monolith's position. `ground` is the point on the ground under the mouth, and `height` is how far above it the mouth is.

| frame | cable | mouth (x, y) | height | ground (x, y) |
|---|---|---|---|---|
{spit_rows}

### Lash: where the heads reach

The frame on which each head reaches furthest out, and where the middle of the head is then. Use these for the lash hitboxes.

| frame | cable | middle of the head (x, y) | height |
|---|---|---|---|
{hit_rows}

## The sludge (`sludge_sheet.png`)

| animation | row | frame | anchor | frames | ms | plays |
|---|---|---|---|---|---|---|
{sl_rows}

- **glob**: the flying projectile. Its anchor is its centre. It wobbles and drips, and does not turn with its direction.
- **glob_shadow**: draw it at the glob's ground point, under everything else.
- **splat**: plays where the glob lands; its anchor is the point of impact. Its last frame is puddle frame 0.
- **puddle**: loop it for the puddle's lifetime, then play **puddle_dry** once.

### Suggested numbers (native pixels and seconds)

- **Flight**, in the same terms as the knight's javelin:
  - speed {F['speed']} along the ground, gravity {F['gravity']}, up_speed {F['up_speed']} by default.
  - Spawn the glob at the mouth: its ground point is `ground`, and its height is `height`.
  - Each tick, move the ground point toward the target at `speed`, and change the height by `up_speed`, which loses `gravity` every second.
  - To land it on the player, use up_speed = (gravity * T * T / 2 - height) / T, with T = distance / speed.
  - The glob lands when its height reaches 0.
- **Impact**: damage whatever is within {I['radius']} x {I['radius_y']} px (an ellipse on screen, the size of the splat) of the point where it lands, once.
- **Puddle**: it lasts {Pd['ms']} ms, its last 500 ms being puddle_dry. Optionally hurt or slow whatever stands in it ({Pd['radius']} x {Pd['radius_y']} px), for example 1 damage every 500 ms.
"""
    open(os.path.join(OUT, 'NOTES_monolith_boss.md'), 'w').write(text)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    cables = make_tendrils()
    seqs = {k: simulate(k) for k in ('idle', 'lash', 'spit')}
    frames = {k: [render_frame(st, cables) for st in seqs[k]] for k in seqs}
    IDLE_FRAMES[:] = frames['idle']
    rows = [('idle', NI, True), ('lash', NA, False), ('spit', NA, False)]
    sheet = Image.new('RGBA', (G.W * NA, G.H * len(rows)), (0, 0, 0, 0))
    for r, (k, n, _) in enumerate(rows):
        for i, f in enumerate(frames[k]): sheet.paste(f, (i * G.W, r * G.H))
    sheet.save(os.path.join(OUT, 'monolith_boss_sheet.png'))
    spits = []
    for (j, f) in SPITS:
        sp = mouth_spawn(seqs['spit'][f], cables, j)
        spits.append(dict(frame=f, cable=CABLE_NAMES[j], **sp))
    hits = lash_hits(seqs['lash'], cables)
    J = {'image': 'monolith_boss_sheet.png', 'frame': {'w': G.W, 'h': G.H}, 'base': {'x': G.FX, 'y': G.FY},
         'animations': {
             'idle': {'row': 0, 'frames': NI, 'ms': MS, 'loop': True,
                      'notes': 'the eye looks about and blinks (frames 16-17); the four tentacles sway and writhe, the heads on them nodding, jaws shut'},
             'lash': {'row': 1, 'frames': NA, 'ms': MS, 'loop': False, 'hits': hits,
                      'notes': 'all four rear back, heads thrown back and jaws dropping (frames 1-8), then lash in turn, screaming: the lower two sweep across the ground '
                               'in front, the upper two out to the sides. hits: the frame each head reaches furthest out, where the middle of the head is then (x, y: frame '
                               'pixels; ground: the point under it; height above the ground); cable: which tentacle. '
                               'The last frame matches idle frame 23, so go on with idle frame 0.'},
             'spit': {'row': 2, 'frames': NA, 'ms': MS, 'loop': False, 'spits': spits, 'projectile': 'sludge_sheet.json',
                      'notes': 'three spits, one tentacle after another (cable: which). Over the 8 frames before its spit frame the head is thrown back, the jaw drops '
                               'and a glob wells up in the mouth; on the spit frame the head lunges forward, the mouth wide open with a spray at the lips: spawn the projectile '
                               'as that frame begins, at x, y (frame pixels from the top left, the middle of the open mouth), that is height pixels above the ground point '
                               'ground. facing: the way the face points, on screen (y down). The jaw closes over the next 6 frames, drooling. The last frame matches idle '
                               'frame 23, so go on with idle frame 0.'}},
         'cables': CABLE_NAMES,                                                     # the tentacles, in index order (key kept from the first version)
         'notes': 'frame pixels are counted from the top left of a frame; to place something in the world, add (x - base.x, y - base.y) to the monolith\'s position'}
    json.dump(J, open(os.path.join(OUT, 'monolith_boss_sheet.json'), 'w'), indent=1)
    # the sludge
    sl = sludge_frames()
    width = max(r[1] * r[5] for r in SLUDGE_ANIMS); height = sum(r[2] for r in SLUDGE_ANIMS)
    ssheet = Image.new('RGBA', (width, height), (0, 0, 0, 0)); y = 0; anims = {}
    for r, (name, w, h, ax, ay, n, ms, loop) in enumerate(SLUDGE_ANIMS):
        for i, f in enumerate(sl[name]): ssheet.paste(f, (i * w, y))
        anims[name] = {'row': r, 'y': y, 'frame': {'w': w, 'h': h}, 'anchor': {'x': ax, 'y': ay}, 'frames': n, 'ms': ms, 'loop': loop}
        y += h
    anims['glob']['notes'] = 'the glob in flight: anchor = its centre. Draw it height pixels above its ground point. It wobbles and drips; it is not turned with its direction.'
    anims['glob_shadow']['notes'] = 'draw on the ground point under the glob, before everything standing'
    anims['splat']['notes'] = 'where it lands: anchor = the point of impact on the ground. The burst and thrown drops are frames 1-3; the last frame is puddle frame 0.'
    anims['puddle']['notes'] = 'the puddle left behind, bubbling: loop it, then play puddle_dry'
    anims['puddle_dry']['notes'] = 'the puddle drying up and gone: play once at the end of the puddle\'s time'
    SJ = {'image': 'sludge_sheet.png', 'animations': anims,
          'flight': dict(FLIGHT, note='spawned at the mouth (monolith_boss_sheet.json, spit.spits): ground point = ground, height = height. Each tick move the ground '
                                      'point toward the target at speed and change height by up_speed, which loses gravity every second; it lands when height reaches 0. '
                                      'To land it on the player, use up_speed = (gravity * T * T / 2 - height) / T with T = distance / speed (distance along the ground). '
                                      'Draw glob_shadow at the ground point and glob height pixels above it.'),
          'impact': dict(IMPACT, note='on landing, damage what is within radius (an ellipse radius x radius_y on screen, as drawn) of the point of impact, once; play splat there'),
          'puddle': dict(PUDDLE, note='the puddle stays for ms (loop puddle, then play puddle_dry over its last 500 ms); optionally hurt or slow whatever stands in it '
                                      '(radius x radius_y on screen), e.g. 1 damage every 500 ms'),
          'notes': 'all in native pixels at 1x; each animation is one row of the image, starting y pixels down'}
    ssheet.save(os.path.join(OUT, 'sludge_sheet.png'))
    json.dump(SJ, open(os.path.join(OUT, 'sludge_sheet.json'), 'w'), indent=1)
    # previews
    save_gif([on_bg(f, 2) for f in frames['idle'] * 2], os.path.join(OUT, 'preview_monolith_boss_idle.gif'), MS)
    save_gif([on_bg(f, 2) for f in frames['lash'] + frames['idle']], os.path.join(OUT, 'preview_monolith_boss_lash.gif'), MS)
    save_gif(spit_preview(frames['spit'], spits, sl), os.path.join(OUT, 'preview_monolith_boss_spit.gif'), MS)
    seq = []
    for k in range(18): seq.append(sl['glob'][k % 6])
    seq += sl['splat'] + sl['puddle'] * 3 + sl['puddle_dry'] + [Image.new('RGBA', (8, 8), (0, 0, 0, 0))] * 4
    canvas = []
    for i, f in enumerate(seq):
        c = Image.new('RGBA', (64, 48), (52, 58, 50, 255))
        if i < 18:
            c.alpha_composite(sl['glob_shadow'][0], (32 - 8, 36 - 4)); c.alpha_composite(f, (32 - 12, 16 - 11 + int(2 * math.sin(i * 0.7))))
        elif f.width == 48: c.alpha_composite(f, (32 - 24, 36 - 17))
        elif f.width == 40: c.alpha_composite(f, (32 - 20, 36 - 12))
        canvas.append(c.resize((64 * 4, 48 * 4), Image.NEAREST))
    save_gif(canvas, os.path.join(OUT, 'preview_sludge.gif'), 80)
    write_notes(J, SJ)
    print('written monolith_boss:', ', '.join(sorted(os.listdir(OUT))))
