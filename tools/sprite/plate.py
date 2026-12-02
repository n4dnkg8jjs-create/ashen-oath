"""Plate-region sprite pipeline.

Author a sprite as a REGION MAP: each letter is a plate / body part, '#' is a dark
gap between plates, '.' is empty. Each connected component of a letter is shaded
as its own volume (round / cylinder / flat) with a consistent top-left key light,
bevelled edges and selective darkening. A DETAIL overlay then adds hand-placed
pixels (eye slits, rivets, specular glints, trim).
"""
import math
from sk import Spr, PAL, RAMPS, norm, sheet, export_js

L = norm((-0.6, -0.8, 0.55))

def mirror(half_rows, center_odd=False):
    """left half -> full symmetric rows"""
    out = []
    for r in half_rows:
        if center_odd: out.append(r + r[-2::-1])
        else: out.append(r + r[::-1])
    return out

def components(grid, ch):
    h, w = len(grid), len(grid[0])
    seen = set(); comps = []
    for y in range(h):
        for x in range(w):
            if grid[y][x] != ch or (x, y) in seen: continue
            stack = [(x, y)]; comp = []; seen.add((x, y))
            while stack:
                cx, cy = stack.pop(); comp.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen and grid[ny][nx] == ch:
                        seen.add((nx, ny)); stack.append((nx, ny))
            comps.append(comp)
    return comps

def render(regions, mats, detail=None, dlegend=None, outline='k0', gap='s0', global_bias=None, w=None):
    """regions: list of strings. mats: {ch: dict(ramp=, base=0, kind='round'|'cyl'|'flat'|'hcyl', bevel=0.3, spec=True)}"""
    w = w or max(len(r) for r in regions)
    grid = [list(r.ljust(w, '.')) for r in regions]
    h = len(grid)
    s = Spr(w, h)
    for y in range(h):
        for x in range(w):
            if grid[y][x] == '#': s.k[y][x] = gap; s.p[y][x] = -2
    for ch, m in mats.items():
        ramp = RAMPS[m['ramp']] if isinstance(m['ramp'], str) else m['ramp']
        kind = m.get('kind', 'cyl'); base = m.get('base', 0.0); bev = m.get('bevel', 0.3)
        for comp in components(grid, ch):
            S = set(comp)
            xs = [p[0] for p in comp]; ys = [p[1] for p in comp]
            x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
            cx, cy = (x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2
            rx, ry = max(1, (x1 - x0 + 1) / 2), max(1, (y1 - y0 + 1) / 2)
            rows = {}
            for (x, y) in comp:
                a, b = rows.get(y, (99, -1)); rows[y] = (min(a, x), max(b, x))
            cols = {}
            for (x, y) in comp:
                a, b = cols.get(x, (99, -1)); cols[x] = (min(a, y), max(b, y))
            pid = s.newpart()
            for (x, y) in comp:
                if kind == 'round':
                    u = (x + 0.5 - cx) / rx; v = (y + 0.5 - cy) / ry
                    nz = math.sqrt(max(0.05, 1 - min(1, u * u + v * v)))
                    n = norm((u, v, nz))
                elif kind == 'cyl':
                    a, b = rows[y]
                    u = 2 * (x + 0.5 - a) / (b - a + 1) - 1
                    v = (y + 0.5 - cy) / ry
                    n = norm((u * 0.95, v * 0.35 - 0.1, math.sqrt(max(0.05, 1 - u * u))))
                elif kind == 'hcyl':  # horizontal band (faulds, belts)
                    a, b = cols[x]
                    v = 2 * (y + 0.5 - a) / (b - a + 1) - 1
                    u = (x + 0.5 - cx) / rx
                    n = norm((u * 0.5, v * 0.95, math.sqrt(max(0.05, 1 - v * v))))
                else:
                    n = norm((0, -0.15, 1))
                i = sum(p * q for p, q in zip(n, L))
                # bevel: lit top / left rims, shadowed bottom / right
                up = (x, y - 1) in S; dn = (x, y + 1) in S; lf = (x - 1, y) in S; rt = (x + 1, y) in S
                if not up: i += bev
                elif not lf: i += bev * 0.5
                if not dn: i -= bev * 1.2
                elif not rt: i -= bev * 0.6
                if global_bias: i += global_bias(x, y)
                t = max(0.0, min(0.999, i * 0.5 + 0.5 + base))
                k = ramp[min(len(ramp) - 1, int(t * len(ramp)))]
                if not m.get('spec', True) and k == ramp[-1]: k = ramp[-2]
                s.k[y][x] = k; s.p[y][x] = pid
    if detail:
        for y, row in enumerate(detail):
            for x, c in enumerate(row):
                if c in '. ': continue
                if x < w and y < h:
                    s.k[y][x] = None if c == '_' else dlegend[c]
    if outline: s.outline(outline)
    return s
