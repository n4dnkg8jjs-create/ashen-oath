"""Hand-pixeled sprite parts + composition helpers.
Every pixel here is placed by hand in a character grid. Parts are layered into
frames (classic part-based pixel animation), then a 1px outline is added.
"""
import os, sys, json
from PIL import Image
from sk import PAL, rgb, ROOT

# shared legend (single char -> palette key)
L = {
    'x': 'k0', 'z': 'k1', 'y': 'k2',
    '1': 's0', '2': 's1', '3': 's2', '4': 's3', '5': 's4', '6': 's5',
    'a': 'r0', 'b': 'r1', 'c': 'r2', 'd': 'r3', 'e': 'r4',
    'G': 'g0', 'g': 'g1', 'h': 'g2', 'H': 'g3',
    'l': 'l0', 'm': 'l1', 'n': 'l2', 'N': 'l3',
    'w': 'b3', 'W': 'b2', 'v': 'b1', 'V': 'b0',
    # demon flesh
    'q': 'd0', 'r': 'd1', 's': 'd2', 't': 'd3', 'u': 'd4', 'U': 'c2', 'Y': 'c3',
    # ember / glow
    'E': 'e2', 'F': 'e3', 'R': 'e4', 'f': 'e1', 'D': 'e0',
    # blood
    'i': 'x1', 'j': 'x2', 'k': 'x3', 'I': 'x4',
    # sickly
    'p': 'v1', 'P': 'v2', 'Q': 'v3',
    # corruption
    'C': 'c1', 'O': 'c0', 'K': 'c4',
}

class Img:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.g = [[None] * w for _ in range(h)]
    def paste(self, rows, ox, oy, flip=False):
        for y, r in enumerate(rows):
            if flip: r = r[::-1]
            for x, c in enumerate(r):
                if c in '. ': continue
                xx, yy = ox + x, oy + y
                if 0 <= xx < self.w and 0 <= yy < self.h:
                    self.g[yy][xx] = None if c == '_' else c
        return self
    def outline(self, ch='x'):
        add = []
        for y in range(self.h):
            for x in range(self.w):
                if self.g[y][x] is not None: continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < self.w and 0 <= yy < self.h and self.g[yy][xx] not in (None, ch):
                        add.append((x, y)); break
        for x, y in add: self.g[y][x] = ch
        return self
    def rows(self): return [''.join(c or '.' for c in r) for r in self.g]
    def image(self, scale=1):
        im = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        px = im.load()
        for y in range(self.h):
            for x in range(self.w):
                c = self.g[y][x]
                if c: px[x, y] = rgb(L[c]) + (255,)
        return im.resize((self.w * scale, self.h * scale), Image.NEAREST)

def check(name, rows):
    w = len(rows[0])
    for i, r in enumerate(rows):
        assert len(r) == w, f'{name} row {i} len {len(r)} != {w}: {r!r}'
        for c in r:
            assert c in '._ ' or c in L, f'{name} row {i} bad char {c!r}'
    return rows

def frame(w, h, layers, outline=True):
    im = Img(w, h)
    for (rows, ox, oy) in layers:
        im.paste(rows, ox, oy)
    if outline: im.outline()
    return im

def sheet(rows_of_imgs, scale=8, bg=(52, 46, 56), pad=8, small=3):
    W = max(sum(i.w * scale + pad for i in row) for row in rows_of_imgs) + pad
    H = sum(max(i.h for i in row) * (scale + small) + pad * 3 for row in rows_of_imgs)
    out = Image.new('RGB', (W, H), bg)
    y = pad
    for row in rows_of_imgs:
        x = pad; mh = max(i.h for i in row)
        for i in row:
            a = i.image(scale); out.paste(a, (x, y), a)
            b = i.image(small); out.paste(b, (x, y + mh * scale + pad), b)
            x += i.w * scale + pad
        y += mh * (scale + small) + pad * 3
    return out

def export(name, anims, anchor, path):
    """anims: {anim: [Img]} -> JS const with shared legend"""
    used = sorted({c for fr in sum(anims.values(), []) for r in fr.rows() for c in r if c != '.'})
    legend = {c: L[c] for c in used}
    out = [f'const {name} = {{', f'  ox: {anchor[0]}, oy: {anchor[1]},', f'  legend: {json.dumps(legend)},', '  anims: {']
    for a, frs in anims.items():
        out.append(f'    {a}: [')
        for fr in frs:
            out.append('      [' + ', '.join(json.dumps(r) for r in fr.rows()) + '],')
        out.append('    ],')
    out.append('  },')
    out.append('};')
    return '\n'.join(out) + '\n'
