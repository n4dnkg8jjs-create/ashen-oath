"""DEMONS — hand-pixeled, facing right. Black bodies (q r s t u = dark->lit),
violet sheen U, ember eyes R/F/E, maw k/j with w teeth, bone claws w/W/v.
"""
import sys
from hand import *

HUSK = check('husk', [
    "..........................",
    "..........u....u..........",
    "..........tu...tu.........",
    "...........ts...ts........",
    "...........sts..sts.......",
    "............sttttst.......",
    "...........sttuuuttt......",
    "..........stuuUuutttt.....",
    "......rsssttuutttRFtr.....",
    ".....rsttttttttttEftr.....",
    "....rstuuttttttsjkkjq.....",
    "....rstuUutttssswkwks.....",
    "...rstuuuttttssrjjjr......",
    "...rsttttEtttssrqqq.......",
    "...rsttttEFttsrrtt........",
    "...rrstttFtttsrrstt.......",
    "....rssttEttsrr.rstt......",
    "....rrssstssrr...rstt.....",
    ".....rrssssrr....rsst.....",
    ".....rsstssrr.....rst.....",
    "....rsst.rsst.....rstt....",
    "....rst...rst......rst....",
    "...rst....rst......rsst...",
    "...rst.....rst.....rrst...",
    "...rss.....rst......rss...",
    "..rsst.....rsst....vWwwW..",
    "..rrssr....rrsst...v.W.w..",
    ".qrrrsq....qrrrsq.........",
    "..........................",
])

if __name__ == '__main__':
    im = Img(len(HUSK[0]), len(HUSK)); im.paste(HUSK, 0, 0); im.outline()
    sheet([[im]], scale=12).save(sys.argv[1])
