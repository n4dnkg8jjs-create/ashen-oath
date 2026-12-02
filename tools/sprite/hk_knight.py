"""THE KNIGHT — hand-pixeled, 3/4 view facing right (flipped for left).
Chibi roguelike proportions: big great helm, short sturdy body, short legs.
Legend: 1-6 steel (dark->light), a-e crimson, g/h/H brass, l/m/n leather, w/W bone-white
"""
import sys
from hand import *

W, H = 28, 34

HELM = check('helm', [
    "...4556655h4..",
    ".456665355h44.",
    "4566555355h443",
    "4565555344h443",
    "45555543hhHhh3",
    "45555443xxxxx3",
    "4555444323g332",
    "4554444344h443",
    "4546444344h4x3",
    "4444443344h4x3",
    "3444433333g332",
    ".233332222g22.",
])

PLUME = check('plume', [
    "........cdee..",
    "......bcddeee.",
    "....abccdd....",
    "...abcc.......",
    "..abcc........",
    "..abc.........",
    ".abc..........",
    ".ab...........",
    ".ab...........",
    "a.............",
])

TORSO = check('torso', [
    "....2344432...",
    "..234555544...",
    ".2345dde5543..",
    ".234cdwdc443..",
    ".234cwwwc432..",
    ".234cdwdc432..",
    ".123cdwdc322..",
    ".12nmmhHmm22..",
    "..2cddddcc2...",
    "..2cdcdcdc2...",
])

PAULDRON = check('pauldron', [
    "..3455..",
    ".345665.",
    "3455555.",
    "3444444.",
    "233333..",
    ".2332...",
    ".233....",
    "..12....",
])

CAPE = check('cape', [
    "....bb..",
    "...bcc..",
    "..bcdc..",
    "..bcdc..",
    ".bccdc..",
    ".bcdcc..",
    "abcdcb..",
    "abcdcb..",
    "abccdb..",
    "abcdcb..",
    "a.bcc.b.",
    "a..b....",
])

LEGS_IDLE = check('legs_idle', [
    "..2344..2344..",
    "..2345..2345..",
    "..3566..3566..",
    "..2344..2344..",
    "..23444.23444.",
    "..12222.12222.",
])

LEG = ["2344", "2345", "3566", "2344", "23444", "12222"]
LEG_BACK = ["1233", "1234", "2455", "1233", "12333", "11111"]

def leg_rows(pat, dxs, lift=0, w=18, x0=0, drop=()):
    """build leg rows by offsetting each hand-shaded row; drop removes rows (bent leg)"""
    rows = ['.' * w for _ in range(6)]
    out = [list(r) for r in rows]
    src = [r for i, r in enumerate(pat) if i not in drop]
    dx2 = [d for i, d in enumerate(dxs) if i not in drop]
    for i, (r, d) in enumerate(zip(src, dx2)):
        y = i + (6 - len(src)) - lift
        if y < 0: continue
        for j, c in enumerate(r):
            x = x0 + d + j
            if 0 <= x < w and 0 <= y < 6: out[y][x] = c
    return [''.join(r) for r in out]

def legs(back, front):
    """back/front: (dxs, lift, drop)"""
    b = leg_rows(LEG_BACK, back[0], back[1], x0=4, drop=back[2] if len(back) > 2 else ())
    f = leg_rows(LEG, front[0], front[1], x0=10, drop=front[2] if len(front) > 2 else ())
    out = []
    for rb, rf in zip(b, f):
        out.append(''.join(cf if cf != '.' else cb for cb, cf in zip(rb, rf)))
    return out

S0 = [0] * 6
RUN_LEGS = [
    legs(([0, -1, -2, -3, -4, -5], 0), ([0, 1, 2, 3, 4, 5], 0)),           # stride
    legs(([0, -1, -2, -2, -3, -3], 1, (2,)), ([0, 1, 1, 2, 2, 2], 0)),      # down
    legs(([0, 0, -1, -1, -1, 0], 2, (2, 3)), ([0, 0, 0, 0, 0, 0], 0)),      # pass (back leg lifts)
    legs(([0, 1, 2, 3, 4, 5], 0), ([0, -1, -2, -3, -4, -5], 0)),           # stride other
    legs(([0, 1, 1, 2, 2, 2], 0), ([0, -1, -2, -2, -3, -3], 1, (2,))),
    legs(([0, 0, 0, 0, 0, 0], 0), ([0, 0, -1, -1, -1, 0], 2, (2, 3))),
]
IDLE_LEGS = legs((S0, 0), (S0, 0))
KNEEL_LEGS = legs(([0, -1, -2, -2, -2, -2], 0, (1, 2)), ([0, 1, 2, 3, 3, 3], 0, (3,)))

def knight(legs=None, bob=0, cape_dx=0, lean=0, plume_dx=0, helm_dy=0):
    legs = legs or IDLE_LEGS
    layers = [
        (CAPE, 3 + cape_dx, 17 + bob),
        (legs, 4, 27),
        (TORSO, 7 + lean, 17 + bob),
        (HELM, 9 + lean, 5 + bob + helm_dy),
        (PLUME, 4 + lean + plume_dx, 2 + bob + helm_dy),
        (PAULDRON, 5 + lean, 17 + bob),
    ]
    return frame(W, H, layers)

BALL = check('ball', [
    "......bbccdd......",
    "....bccddddeed....",
    "...bcd455665ded...",
    "..bcd45666553 dd..".replace(' ', '5'),
    ".bcd4566555h44 d..".replace(' ', '3'),
    ".bc45555543hHhg3..",
    "bcc4555544xxxx33..",
    "bcd45544423g3321..",
    "bcd4544444h4x31...",
    "bcdd344433g3322...",
    ".bcdd2cdwdc321....",
    ".bccd3cwwwc32.....",
    "..bccd2cdc2344....",
    "...bccd22323444...",
    "....bbcc1122221...",
    "......bbcc........",
])

def build():
    idle = [knight(), knight(), knight(bob=1, plume_dx=0), knight(bob=1, cape_dx=0)]
    run = [knight(legs=RUN_LEGS[i], bob=[0, 1, 0, 0, 1, 0][i], cape_dx=-1 if i % 3 != 2 else 0, lean=1, plume_dx=-1) for i in range(6)]
    hurt = [knight(lean=-1, helm_dy=-1, plume_dx=1)]
    attack = [knight(lean=1, bob=1)]
    kneel = [knight(legs=KNEEL_LEGS, bob=3)]
    ball = Img(18, 16); ball.paste(BALL, 0, 0); ball.outline()
    return {'idle': idle, 'run': run, 'hurt': hurt, 'attack': attack, 'kneel': kneel, 'ball': [ball]}

if __name__ == '__main__':
    A = build()
    sheet([A['idle'] + A['hurt'] + A['attack'] + A['kneel'], A['run'] + A['ball']], scale=7).save(sys.argv[1])
