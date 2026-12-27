import sys
from plate import *

STEEL = 'steel'
MATS = {
    'H': dict(ramp=STEEL, kind='round', base=0.02, bevel=0.25),
    'G': dict(ramp=STEEL, kind='cyl', base=-0.2),
    'P': dict(ramp=STEEL, kind='round', base=0.04),
    'Q': dict(ramp=STEEL, kind='hcyl', base=-0.08),
    'B': dict(ramp=STEEL, kind='cyl', base=0.0),
    'A': dict(ramp=STEEL, kind='cyl', base=-0.12),
    'E': dict(ramp=STEEL, kind='round', base=0.06),
    'V': dict(ramp=STEEL, kind='cyl', base=-0.05),
    'M': dict(ramp=STEEL, kind='round', base=-0.08),
    'L': dict(ramp='leather', kind='hcyl', base=-0.05),
    'F': dict(ramp=STEEL, kind='hcyl', base=-0.06),
    'S': dict(ramp='cloth', kind='cyl', base=0.0, bevel=0.2),
    'U': dict(ramp=STEEL, kind='cyl', base=-0.04),
    'K': dict(ramp=STEEL, kind='round', base=0.1),
    'R': dict(ramp=STEEL, kind='cyl', base=0.0),
    'O': dict(ramp=STEEL, kind='round', base=-0.06),
    'C': dict(ramp='clothdk', kind='flat', base=-0.12, bevel=0.15),
    'T': dict(ramp='cloth', kind='cyl', base=0.12, bevel=0.2),
}
DL = {'o': 'k0', 'q': 's0', 'g': 'g1', 'h': 'g2', 'H': 'g3', 'G': 'g0', 'w': 's5', 'x': 's4', '3': 's2', '2': 's1',
      'r': 'r1', 'R': 'r2', 'b': 'b2', 'B': 'b3', 'l': 'l0'}
SWAP = {'H': 'h', 'h': 'g', 'g': 'G', 'x': '3', 'w': 'x', 'R': 'r', 'B': 'b'}

def mirror_detail(half):
    out = []
    for r in half:
        out.append(r + ''.join(SWAP.get(c, c) for c in r[::-1]))
    return out

UP = [
    "................",
    "..............HH",
    ".............HHH",
    "............HHHH",
    "...........HHHHH",
    "...........HHHHH",
    "...........HHHHH",
    "...........HHHHH",
    "...........HHHHH",
    "...........HHHHH",
    "............HHHH",
    "............GGGG",
    ".......PPP##GGGG",
    ".....PPPPPP#BBBB",
    "....PPPPPPPP#BBB",
    "...PPPPPPPPP#BTT",
    "...PPPPPPPPP#TTT",
    "...#########BTTT",
    "....QQQQQQQ#BTTT",
    "....#AAAA##BBTTT",
    ".....AAAA#BBBTTT",
    ".....AAAA#BBBTTT",
    "....EEEEE#BBBTTT",
    "....EEEEE##BBTTT",
]
LOW = [
    ".....VVVV.#LLLLL",
    ".....VVVV.#FFTTT",
    ".....VVV..#FFTTT",
    ".....VVV..#FFTTT",
    "....MMMMM.#SSTTT",
    "....MMMMM.SSSSTT",
    "....MMMMM.SUUUTT",
    ".....MMM..UUUUUT",
    "..........UUUU..",
    "..........UUUU..",
    "..........UUUU..",
    ".........KKKKK..",
    ".........KKKKK..",
    "..........KKK...",
    ".........RRRRR.C",
    ".........RRRRR.C",
    ".........RRRRR.C",
    "..........RRRR..",
    "..........RRRR..",
    "..........RRR...",
    ".........OOOOO..",
    "........OOOOOO..",
    "................",
    "................",
]
DET = [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "...........ghhhH",
    "...........qoooh",
    "...............h",
    ".............o.h",
    "............o..h",
    "................",
    "................",
    "........w.......",
    ".......w........",
    "................",
    "................",
    "................",
    "...............B",
    "..............BB",
    "...............B",
    "...............B",
    "...............b",
    "................",
    "..........lGh....",
]

def front(regions_half=None, det_half=None):
    reg = mirror(regions_half or (UP + LOW))
    det = mirror_detail(det_half or DET)
    return render(reg, MATS, det, DL, global_bias=lambda x, y: -0.36 - y / 48 * 0.3 - (0.14 if x >= 16 else 0.0))

if __name__ == '__main__':
    f = front()
    sheet([[f]], scale=10).save(sys.argv[1])
