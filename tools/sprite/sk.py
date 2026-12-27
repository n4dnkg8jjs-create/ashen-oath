"""Sprite construction kit.
Shaded primitives -> palette-key grids -> JS grid export + PNG previews.
The output grids are plain palette-indexed pixel art (editable by hand / Aseprite).
"""
import re, math, os, json
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_src = open(os.path.join(ROOT, 'src', 'palette.js')).read()
PAL = {k: v for k, v in re.findall(r"(\w+): '(#[0-9a-fA-F]{6})'", _src)}

def rgb(k):
    h = PAL[k]; return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16))

def norm(v):
    l = math.sqrt(sum(c * c for c in v)) or 1
    return tuple(c / l for c in v)

LIGHT = norm((-0.55, -0.75, 0.62))   # key light: top-left-front

RAMPS = {
    'steel': ['s0', 's1', 's2', 's3', 's4', 's5'],
    'steeldk': ['s0', 's0', 's1', 's2', 's3', 's4'],
    'cloth': ['r0', 'r1', 'r2', 'r3', 'r4'],
    'clothdk': ['r0', 'r0', 'r1', 'r2', 'r3'],
    'leather': ['l0', 'l1', 'l2', 'l3'],
    'brass': ['g0', 'g1', 'g2', 'g3'],
    'demon': ['d0', 'd1', 'd2', 'd3', 'd4'],
    'demondk': ['d0', 'd0', 'd1', 'd2', 'd3'],
    'bone': ['b0', 'b1', 'b2', 'b3'],
    'chain': ['s0', 's1', 's2', 's3'],
    'robe': ['c0', 'd1', 'c1', 'd2', 'c2'],
}

class Spr:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.k = [[None] * w for _ in range(h)]
        self.p = [[0] * w for _ in range(h)]   # part id
        self.n = [[None] * w for _ in range(h)]  # stored normal (for rim pass)
        self.pid = 0

    def inb(self, x, y): return 0 <= x < self.w and 0 <= y < self.h
    def get(self, x, y): return self.k[y][x] if self.inb(x, y) else None
    def put(self, x, y, key, part=None, normal=None):
        x, y = int(round(x)), int(round(y))
        if not self.inb(x, y): return
        self.k[y][x] = key
        if part is not None: self.p[y][x] = part
        if normal is not None: self.n[y][x] = normal
    def newpart(self):
        self.pid += 1; return self.pid

    def _ramp(self, ramp, inten, bias=0.0, spec=True):
        r = RAMPS[ramp] if isinstance(ramp, str) else ramp
        t = max(0.0, min(0.999, inten * 0.5 + 0.5 + bias))
        n = len(r)
        idx = int(t ** 1.15 * n)
        if not spec: idx = min(idx, n - 2)
        return r[max(0, min(n - 1, idx))]

    # ---- shaded ellipsoid ----
    def ellipse(self, cx, cy, rx, ry, ramp, bias=0.0, spec=True, part=None, light=LIGHT, flat=0.0):
        part = part or self.newpart()
        for y in range(int(cy - ry - 1), int(cy + ry + 2)):
            for x in range(int(cx - rx - 1), int(cx + rx + 2)):
                nx, ny = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
                d = nx * nx + ny * ny
                if d > 1: continue
                nz = math.sqrt(max(0, 1 - d))
                nrm = norm((nx * (1 - flat), ny * (1 - flat), nz + flat))
                i = sum(a * b for a, b in zip(nrm, light))
                self.put(x, y, self._ramp(ramp, i, bias, spec), part, nrm)
        return part

    # ---- tapered capsule (limbs) ----
    def capsule(self, x0, y0, x1, y1, r0, r1, ramp, bias=0.0, spec=True, part=None, light=LIGHT):
        part = part or self.newpart()
        dx, dy = x1 - x0, y1 - y0
        L2 = dx * dx + dy * dy or 1e-6
        R = max(r0, r1)
        for y in range(int(min(y0, y1) - R - 1), int(max(y0, y1) + R + 2)):
            for x in range(int(min(x0, x1) - R - 1), int(max(x0, x1) + R + 2)):
                px, py = x + 0.5, y + 0.5
                t = max(0, min(1, ((px - x0) * dx + (py - y0) * dy) / L2))
                qx, qy = x0 + dx * t, y0 + dy * t
                r = r0 + (r1 - r0) * t
                ex, ey = px - qx, py - qy
                d = math.sqrt(ex * ex + ey * ey)
                if d > r: continue
                nx, ny = ex / r, ey / r
                nz = math.sqrt(max(0, 1 - nx * nx - ny * ny))
                nrm = norm((nx, ny, nz))
                i = sum(a * b for a, b in zip(nrm, light))
                self.put(x, y, self._ramp(ramp, i, bias, spec), part, nrm)
        return part

    # ---- polygon with bevel shading (fold/plate) ----
    def poly(self, pts, ramp, bias=0.0, part=None, bevel=True, fold=None, light=LIGHT):
        """fold: optional function(x,y)->extra intensity (for cloth folds)"""
        part = part or self.newpart()
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        cells = []
        for y in range(int(min(ys)) - 1, int(max(ys)) + 2):
            for x in range(int(min(xs)) - 1, int(max(xs)) + 2):
                if point_in_poly(x + 0.5, y + 0.5, pts): cells.append((x, y))
        S = set(cells)
        for (x, y) in cells:
            i = 0.15
            if bevel:
                if (x, y - 1) not in S: i += 0.55
                elif (x - 1, y) not in S: i += 0.3
                if (x, y + 1) not in S: i -= 0.6
                elif (x + 1, y) not in S: i -= 0.3
            if fold: i += fold(x, y)
            self.put(x, y, self._ramp(ramp, i, bias, True), part, (0, 0, 1))
        return part

    def line(self, x0, y0, x1, y1, key, part=None):
        x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err = dx + dy
        while True:
            self.put(x0, y0, key, part)
            if x0 == x1 and y0 == y1: break
            e2 = 2 * err
            if e2 >= dy: err += dy; x0 += sx
            if e2 <= dx: err += dx; y0 += sy

    def rect(self, x, y, w, h, key, part=None):
        for j in range(h):
            for i in range(w): self.put(x + i, y + j, key, part)

    # selective outline: darken boundary pixels of a part
    def selout(self, part, key=None, sides='all', ramp=None):
        out = []
        for y in range(self.h):
            for x in range(self.w):
                if self.p[y][x] != part or self.k[y][x] is None: continue
                nb = []
                if sides in ('all', 'bottom'): nb += [(0, 1)]
                if sides in ('all', 'right'): nb += [(1, 0)]
                if sides == 'all': nb += [(-1, 0), (0, -1)]
                if sides == 'br': nb = [(1, 0), (0, 1)]
                if sides == 'bl': nb = [(-1, 0), (0, 1)]
                for (dx, dy) in nb:
                    xx, yy = x + dx, y + dy
                    if not self.inb(xx, yy) or self.p[yy][xx] != part:
                        out.append((x, y)); break
        for (x, y) in out:
            if key: self.k[y][x] = key
            elif ramp:
                r = RAMPS[ramp]; cur = self.k[y][x]
                self.k[y][x] = r[max(0, (r.index(cur) if cur in r else 1) - 2)]

    # rim light: edge pixels whose neighbour in direction d is empty
    def rim(self, key, d=(1, -1), parts=None, needs_normal=True, key2=None):
        pts = []
        for y in range(self.h):
            for x in range(self.w):
                if self.k[y][x] is None: continue
                if parts and self.p[y][x] not in parts: continue
                xx, yy = x + d[0], y + d[1]
                x2, y2 = x + d[0], y
                x3, y3 = x, y + d[1]
                empty = lambda a, b: not self.inb(a, b) or self.k[b][a] is None
                if empty(x2, y2) or (d[1] != 0 and empty(x3, y3) and empty(xx, yy)):
                    pts.append((x, y))
        for (x, y) in pts: self.k[y][x] = key
        return pts

    def outline(self, key='k0'):
        add = []
        for y in range(self.h):
            for x in range(self.w):
                if self.k[y][x] is not None: continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    xx, yy = x + dx, y + dy
                    if self.inb(xx, yy) and self.k[yy][xx] is not None and self.k[yy][xx] != '__':
                        add.append((x, y)); break
        for (x, y) in add: self.k[y][x] = key; self.p[y][x] = -1

    def clean_orphans(self):
        """remove single isolated pixels (noise)"""
        for y in range(self.h):
            for x in range(self.w):
                if self.k[y][x] is None: continue
                n = sum(1 for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)) if self.inb(x+dx,y+dy) and self.k[y+dy][x+dx] is not None)
                if n == 0: self.k[y][x] = None

    def copy(self):
        s = Spr(self.w, self.h)
        s.k = [r[:] for r in self.k]; s.p = [r[:] for r in self.p]; s.pid = self.pid
        return s

    def image(self, scale=1, bg=None):
        im = Image.new('RGBA', (self.w, self.h), bg or (0, 0, 0, 0))
        px = im.load()
        for y in range(self.h):
            for x in range(self.w):
                if self.k[y][x]: px[x, y] = rgb(self.k[y][x]) + (255,)
        return im.resize((self.w * scale, self.h * scale), Image.NEAREST)


def point_in_poly(x, y, pts):
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]; xj, yj = pts[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside

# ---------------- export ----------------
CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!$%&*+-=?@^_~:;<>/|"

def export_js(name, groups, path):
    """groups: {anim: [Spr,...]}  -> const NAME = {legend, anims:{anim:[rows...]}}"""
    keys = []
    for frames in groups.values():
        for s in frames:
            for row in s.k:
                for k in row:
                    if k and k not in keys: keys.append(k)
    legend = {CHARS[i]: k for i, k in enumerate(keys)}
    inv = {v: c for c, v in legend.items()}
    lines = [f"const {name} = {{", f"  legend: {json.dumps(legend)},", "  anims: {"]
    for anim, frames in groups.items():
        lines.append(f"    {anim}: [")
        for s in frames:
            lines.append("      [")
            for row in s.k:
                lines.append('        "' + ''.join(inv[k] if k else '.' for k in row) + '",')
            lines.append("      ],")
        lines.append("    ],")
    lines.append("  },")
    lines.append("};")
    return '\n'.join(lines) + '\n'

def sheet(frames_rows, scale=6, bg=(58, 52, 64), pad=6, small=2):
    """frames_rows: list of lists of Spr. Returns PIL image with big + small copies."""
    W = 0; H = 0
    for row in frames_rows:
        W = max(W, sum(s.w * scale + pad for s in row) + pad)
        H += max(s.h for s in row) * (scale + small) + pad * 3
    im = Image.new('RGB', (W, H), bg)
    y = pad
    for row in frames_rows:
        x = pad; mh = max(s.h for s in row)
        for s in row:
            im.paste(s.image(scale), (x, y), s.image(scale))
            sm = s.image(small)
            im.paste(sm, (x, y + mh * scale + pad), sm)
            x += s.w * scale + pad
        y += mh * (scale + small) + pad * 3
    return im
