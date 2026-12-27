"""Skeletal rasterizer -> region maps for the plate shader."""
import math
from sk import point_in_poly

class Grid:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.g = [['.'] * w for _ in range(h)]
    def rows(self): return [''.join(r) for r in self.g]
    def set(self, x, y, ch):
        if 0 <= x < self.w and 0 <= y < self.h: self.g[y][x] = ch
    def cap(self, ch, p0, p1, r0, r1, border=False):
        (x0, y0), (x1, y1) = p0, p1
        if border: self.cap('#', p0, p1, r0 + 1.0, r1 + 1.0)
        dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy or 1e-6
        R = max(r0, r1) + 1
        for y in range(int(min(y0, y1) - R), int(max(y0, y1) + R + 1)):
            for x in range(int(min(x0, x1) - R), int(max(x0, x1) + R + 1)):
                px, py = x + 0.5, y + 0.5
                t = max(0, min(1, ((px - x0) * dx + (py - y0) * dy) / L2))
                r = r0 + (r1 - r0) * t
                if (px - x0 - dx * t) ** 2 + (py - y0 - dy * t) ** 2 <= r * r: self.set(x, y, ch)
    def ell(self, ch, c, rx, ry, rot=0.0, border=False):
        if border: self.ell('#', c, rx + 1, ry + 1, rot)
        cx, cy = c; cr, sr = math.cos(rot), math.sin(rot)
        R = max(rx, ry) + 1
        for y in range(int(cy - R), int(cy + R + 1)):
            for x in range(int(cx - R), int(cx + R + 1)):
                dx, dy = x + 0.5 - cx, y + 0.5 - cy
                u = dx * cr + dy * sr; v = -dx * sr + dy * cr
                if (u / rx) ** 2 + (v / ry) ** 2 <= 1: self.set(x, y, ch)
    def poly(self, ch, pts, border=False):
        if border:
            cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
            big = [(cx + (x - cx) * 1.0 + (1 if x > cx else -1), cy + (y - cy) * 1.0 + (1 if y > cy else -1)) for x, y in pts]
            self.poly('#', big)
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        for y in range(int(min(ys)) - 1, int(max(ys)) + 2):
            for x in range(int(min(xs)) - 1, int(max(xs)) + 2):
                if point_in_poly(x + 0.5, y + 0.5, pts): self.set(x, y, ch)
    def line(self, ch, p0, p1):
        x0, y0 = map(lambda v: int(round(v)), p0); x1, y1 = map(lambda v: int(round(v)), p1)
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err = dx + dy
        while True:
            self.set(x0, y0, ch)
            if x0 == x1 and y0 == y1: break
            e2 = 2 * err
            if e2 >= dy: err += dy; x0 += sx
            if e2 <= dx: err += dx; y0 += sy

def fk(p, a, L):
    """forward kinematics: from point p, angle a (0 = down, + = toward +x), length L"""
    return (p[0] + math.sin(a) * L, p[1] + math.cos(a) * L)

def rimlight(s, key='c3', key2=None, dirs=((0, -1), (-1, 0)), only=None):
    """after rendering: pixels whose neighbour in dir is outline/empty get a rim colour"""
    pts = []
    for y in range(s.h):
        for x in range(s.w):
            k = s.k[y][x]
            if k is None or k == 'k0': continue
            if only and k not in only: continue
            for dx, dy in dirs:
                xx, yy = x + dx, y + dy
                if not (0 <= xx < s.w and 0 <= yy < s.h) or s.k[yy][xx] in (None, 'k0'):
                    pts.append((x, y)); break
    for x, y in pts: s.k[y][x] = key
    return pts
