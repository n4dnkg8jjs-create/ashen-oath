import sys
from plate import *
from kn_front import MATS as FM, DL

MATS = dict(FM)
MATS.update({
    'u': dict(ramp='steel', kind='cyl', base=-0.3),
    'k': dict(ramp='steel', kind='round', base=-0.22),
    'r': dict(ramp='steel', kind='cyl', base=-0.3),
    'o': dict(ramp='steel', kind='round', base=-0.3),
    'Y': dict(ramp='steel', kind='cyl', base=-0.18),   # back plate
    'c': dict(ramp='clothdk', kind='cyl', base=-0.05, bevel=0.15),  # tabard back flap
})

# facing EAST. Near (sword) arm is rigged separately; only the pauldron is here.
UP = [
    "................................",
    "...............HHH..............",
    "..............HHHHH.............",
    ".............HHHHHHH............",
    "............HHHHHHHHH...........",
    "...........HHHHHHHHHH...........",
    "...........HHHHHHHHHH...........",
    "...........HHHHHHHHHH...........",
    "...........HHHHHHHHHH...........",
    "...........HHHHHHHHHH...........",
    "............HHHHHHHHH...........",
    ".............GGGGGG.............",
    "..........CCYPPPPBBBB...........",
    ".........CCYPPPPPPPBBB..........",
    ".........CCPPPPPPPPPBBB.........",
    "........CCYPPPPPPPPPBTT.........",
    "........CCYPPPPPPPPPBTTT........",
    "........CCY#########TTTT........",
    ".......CCCYYQQQQQQ#BTTTT........",
    ".......CCCYYY#####BBTTTT........",
    ".......CCCYYYYBBBBBBTTTT........",
    "......CCCCcYYYBBBBBBTTTT........",
    "......CCCCcYYYBBBBBBTTT.........",
    "......CCCCcLLLLLLLLLTTT.........",
]
LOW = [
    "......CCCCcFFFFFFFFFTTT.........",
    ".....CCCCCc#########TTT.........",
    ".....CCCCCcFFFFFFFFFTTT.........",
    ".....CCCCCcSSSSSSSSTTTT.........",
    ".....CCCCCcSuuuSUUUUTTT.........",
    "....CCCCCC.uuuuUUUUUTT..........",
    "....CCCCCC.uuuuUUUUU............",
    "....CCCCC..uuuuUUUUU............",
    "....CCCCC..uuuuUUUUU............",
    "...CCCCC...kkkkKKKKKK...........",
    "...CCCCC...kkkkKKKKKK...........",
    "...CCCC.....kkk.KKKK............",
    "...CCCC....rrrrRRRRR............",
    "..CCCC.....rrrrRRRRR............",
    "..CCC......rrrrRRRRR............",
    "..CC.......rrrr.RRRR............",
    "..C.........rrr.RRRR............",
    ".C..........rrr.RRRR............",
    "............ooooOOOOOOO.........",
    "...........oooooOOOOOOOO........",
    "................................",
    "................................",
    "................................",
    "................................",
]
DET = [
    "................................",
    "................................",
    "................................",
    "................................",
    "................................",
    "..............ghhhhhH...........",
    "..............qoooooo...........",
    "...................h............",
    "...................h............",
    "................o.oh............",
    "...................h............",
    "................................",
    "................................",
    "..............w.................",
    ".............w..................",
    "................................",
    "................................",
    "................................",
    "................................",
    "................................",
    ".....................B..........",
    "....................BBB.........",
    ".....................B..........",
    ".................lGh............",
]

def side(up=None, low=None, det=None):
    reg = (up or UP) + (low or LOW)
    return render(reg, MATS, det or DET, DL, global_bias=lambda x, y: -0.36 - y / 48 * 0.3)

if __name__ == '__main__':
    sheet([[side()]], scale=10).save(sys.argv[1])
