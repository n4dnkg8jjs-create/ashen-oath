import sys
from plate import *
from kn_front import MATS as FM, DL, mirror_detail

MATS = dict(FM)
MATS.update({
    'C': dict(ramp='cloth', kind='cyl', base=-0.05, bevel=0.15),
    'Y': dict(ramp='steel', kind='cyl', base=-0.1),
})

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
    ".......PPP##CCCC",
    ".....PPPPPP#CCCC",
    "....PPPPPPPPCCCC",
    "...PPPPPPPPPCCCC",
    "...PPPPPPPPPCCCC",
    "...#########CCCC",
    "....QQQQQQQCCCCC",
    "....#AAAA#CCCCCC",
    ".....AAAA#CCCCCC",
    ".....AAAA#CCCCCC",
    "....EEEEE#CCCCCC",
    "....EEEEE#CCCCCC",
]
LOW = [
    ".....VVVV#CCCCCC",
    ".....VVVV#CCCCCC",
    ".....VVV.CCCCCCC",
    ".....VVV.CCCCCCC",
    "....MMMMMCCCCCCC",
    "....MMMMMCCCCCCC",
    "....MMMMMCCCCCCC",
    ".....MMM.CCCCCCC",
    "........CCCCCCCC",
    "........CCCCCCCC",
    "........CCCCCCCC",
    "........CCC.CCC.",
    "........CC.KK.C.",
    ".........C.KKK..",
    ".........RRRRR..",
    ".........RRRRR..",
    ".........RRRRR..",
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
    "...............h",
    "...............h",
    "...............h",
    "...............h",
    "...............h",
    "...............h",
    "................",
    "................",
    "................",
    "........w.......",
    ".......w........",
] + ["................"] * 33

# cape folds: vertical fold lines drawn as darker cloth
FOLDS = {x: True for x in (11, 13, 15)}

def back():
    reg = mirror(UP + LOW)
    det = mirror_detail(DET)
    s = render(reg, MATS, det, DL, global_bias=lambda x, y: -0.36 - y / 48 * 0.3 - (0.14 if x >= 16 else 0.0))
    # fold shading on cape: alternate light/dark vertical folds
    for y in range(s.h):
        for x in range(s.w):
            k = s.k[y][x]
            if k in ('r1', 'r2', 'r3') and x in (12, 19) and y > 14: s.k[y][x] = {'r3': 'r2', 'r2': 'r1', 'r1': 'r0'}[k]
            if k in ('r1', 'r2') and x in (14, 17) and 14 < y < 40: s.k[y][x] = {'r2': 'r3', 'r1': 'r2'}[k]
    return s

if __name__ == '__main__':
    from kn_front import front
    from kn_side import side
    sheet([[front(), side(), back()]], scale=8).save(sys.argv[1])
