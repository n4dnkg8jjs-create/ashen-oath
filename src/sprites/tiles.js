// ENVIRONMENT — floor/wall tiles (hand-designed layouts + auto bevel shading) and props.
'use strict';

// Stone layouts: letters = individual stones, '.' = mortar. Auto-shaded per biome ramp.
const FLOOR_LAYOUTS = [
  [
  "AAAAAAA.BBBBBBB.",
  "AAAAAAA.BBBBBBB.",
  "AAAAAAA.BBBBBBB.",
  "AAAAAAA.BBBBBBB.",
  "AAAAAAA.BBBBBBB.",
  "AAAAAAA.BBBBBBB.",
  "AAAAAAA.BBBBBBB.",
  "................",
  "CCCC.DDDDDDDDDD.",
  "CCCC.DDDDDDDDDD.",
  "CCCC.DDDDDDDDDD.",
  "CCCC.DDDDDDDDDD.",
  "CCCC.DDDDDDDDDD.",
  "CCCC.DDDDDDDDDD.",
  "CCCC.DDDDDDDDDD.",
  "................",
  ],
  [
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "AAAAAAAAAAAAAAA.",
  "................",
  "BBBBBBBBB.CCCCC.",
  "BBBBBBBBB.CCCCC.",
  "BBBBBBBBB.CCCCC.",
  "BBBBBBBBB.CCCCC.",
  "................",
  ],
  [
  "AAAAA.BBBBBBBBB.",
  "AAAAA.BBBBBBBBB.",
  "AAAAA.BBBBBBBBB.",
  "AAAAA.BBBBBBBBB.",
  "AAAAA.BBBBBBBBB.",
  "AAAAA...........",
  "AAAAA.CCCCCCCCC.",
  "AAAAA.CCCCCCCCC.",
  "AAAAA.CCCCCCCCC.",
  "AAAAA.CCCCCCCCC.",
  "......CCCCCCCCC.",
  "DDDDD.CCCCCCCCC.",
  "DDDDD.CCCCCCCCC.",
  "DDDDD.CCCCCCCCC.",
  "DDDDD.CCCCCCCCC.",
  "................",
  ],
  [
  "AAA.BBBB.CCC.DD.",
  "AAA.BBBB.CCC.DD.",
  "AAA.BBBB.CCC.DD.",
  "....BBBB........",
  "EEEE....FFFF.GG.",
  "EEEE.HH.FFFF.GG.",
  "EEEE.HH.FFFF.GG.",
  "EEEE.HH.........",
  "......I.JJJJJ.KK.",
  "LLLL.III.JJJJ.KK",
  "LLLL.III.JJJJ.KK",
  "LLLL.....JJJJ...",
  "LLLL.MMM......NN",
  ".....MMM.OOOO.NN",
  "PPP..MMM.OOOO.NN",
  "PPP......OOOO...",
  ],
];

// Wall face brick courses (16 wide x 16 tall). Rows 0-2 are the cap ledge.
const WALL_FACE_LAYOUTS = [
  [
  "^^^^^^^^^^^^^^^^",
  "================",
  "................",
  "AAAAA.BBBBBBB.CC",
  "AAAAA.BBBBBBB.CC",
  "AAAAA.BBBBBBB.CC",
  "................",
  "DD.EEEEEE.FFFFF.",
  "DD.EEEEEE.FFFFF.",
  "DD.EEEEEE.FFFFF.",
  "................",
  "GGGGGG.HHHHH.III",
  "GGGGGG.HHHHH.III",
  "GGGGGG.HHHHH.III",
  "________________",
  "________________",
  ],
  [
  "^^^^^^^^^^^^^^^^",
  "================",
  "................",
  "AAAAAAA.BBBBB.CC",
  "AAAAAAA.BBBBB.CC",
  "AAAAAAA.BBBBB.CC",
  "................",
  "DDDD.EEEEE.FFFFF",
  "DDDD.EEEEE.FFFFF",
  "DDDD.EEEEE.FFFFF",
  "................",
  "G.HHHHHHH.IIIII.",
  "G.HHHHHHH.IIIII.",
  "G.HHHHHHH.IIIII.",
  "________________",
  "________________",
  ],
  [
  "^^^^^^^^^^^^^^^^",
  "================",
  "................",
  "AAA.BBBBBB.CCCCC",
  "AAA.BBBBBB.CCCCC",
  "AAA.BBBBBB.CCCCC",
  "................",
  "DDDDDDD.EEEE.FFF",
  "DDDDDDD.EEEE.FFF",
  "DDDDDDD.EEEE.FFF",
  "................",
  "GGGG.HHHHHH.IIII",
  "GGGG.HHHHHH.IIII",
  "GGGG.HHHHHH.IIII",
  "________________",
  "________________",
  ],
];

// Procedural flagstone layout: BSP-split the tile into stones; mortar on right/bottom edges.
function genStoneLayout(rng, S) {
  const g = []; for (let y = 0; y < S; y++) g.push(new Array(S).fill('.'));
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let li = 0;
  const split = (x, y, w, h, depth) => {
    const canV = w >= 14, canH = h >= 14;
    if ((canV || canH) && (depth < 1 || rng() < 0.45)) {
      if (canV && (!canH || rng() < 0.5)) { const c = 7 + Math.floor(rng() * (w - 13)); split(x, y, c, h, depth + 1); split(x + c, y, w - c, h, depth + 1); return; }
      if (canH) { const c = 7 + Math.floor(rng() * (h - 13)); split(x, y, w, c, depth + 1); split(x, y + c, w, h - c, depth + 1); return; }
    }
    const ch = letters[li++ % letters.length];
    for (let j = y; j < y + h - 1; j++) for (let i = x; i < x + w - 1; i++) g[j][i] = ch;
  };
  split(0, 0, S, S, 0);
  return g.map(r => r.join(''));
}
// Wall face: cap ledge then staggered brick courses
function genWallLayout(rng, S) {
  const rows = ['^'.repeat(S), '='.repeat(S), '.'.repeat(S)];
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let li = 0, course = 0;
  while (rows.length < S - 2) {
    const hgt = Math.min(4, S - 2 - rows.length - 1);
    if (hgt <= 0) break;
    let line = '', x = -(course % 2 ? 4 : 0) - Math.floor(rng() * 3);
    while (line.length < S) {
      const bw = 5 + Math.floor(rng() * 5);
      const ch = letters[li++ % letters.length];
      for (let i = 0; i < bw - 1; i++) line += ch;
      line += '.';
    }
    line = line.slice(0, S);
    for (let j = 0; j < hgt; j++) rows.push(line);
    rows.push('.'.repeat(S));
    course++;
  }
  while (rows.length < S) rows.push('_'.repeat(S));
  return rows.slice(0, S);
}

// ramp: array of 6 palette keys dark->light
function shadeLayout(layout, ramp, rng, opts = {}) {
  const w = layout[0].length, h = layout.length;
  const keys = new Array(w * h);
  const at = (x, y) => {
    x = (x + w) % w; y = (y + h) % h;
    return layout[y][x] || '.';
  };
  const stoneTone = {};
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = at(x, y);
    let lv;
    if (ch === '^') lv = 4;
    else if (ch === '=') lv = 3;
    else if (ch === '_') lv = (y === h - 1 ? 0 : 1);
    else if (ch === '.') lv = 0;
    else {
      if (stoneTone[ch] === undefined) stoneTone[ch] = rng() < 0.3 ? -1 : (rng() < 0.15 ? 1 : 0);
      const up = at(x, y - 1), dn = at(x, y + 1), lf = at(x - 1, y), rt = at(x + 1, y);
      const mort = c => c === '.' || c === '_' || c === '=' || c === '^';
      // chamfer corners
      if ((mort(up) || mort(dn)) && (mort(lf) || mort(rt)) && rng() < 0.7) lv = 1;
      else if (mort(up)) lv = 4;
      else if (mort(lf)) lv = 3;
      else if (mort(dn)) lv = 1;
      else if (mort(rt)) lv = 2;
      else {
        const r = rng();
        lv = r < 0.07 ? 2 : r < 0.09 ? 4 : 3;
      }
      if (lv >= 2) lv = clamp(lv + stoneTone[ch], 2, 4);
      if (opts.worn && lv === 4 && rng() < 0.4) lv = 3;
    }
    keys[y * w + x] = ramp[lv];
  }
  // occasional crack
  if (opts.crack && rng() < opts.crack) {
    let x = Math.floor(rng() * (w - 4)) + 2, y = Math.floor(rng() * (h - 4)) + 2;
    for (let i = 0; i < 12; i++) {
      if (at(x, y) !== '.') keys[y * w + x] = ramp[1];
      x += Math.floor(rng() * 3) - 1; y += rng() < 0.6 ? 1 : 0;
      if (x < 0 || y < 0 || x > w - 1 || y > h - 1) break;
    }
  }
  return keys;
}

// biome ramps (6 keys, dark->light)
const BIOMES = [
  { name: 'The Ashen Wastes', floor: ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'], wall: ['t0', 't1', 't2', 't3', 't4', 't5'], top: ['k1', 't0', 't1'], ambient: [0.075, 0.068, 0.095], fog: '#3a3440', vein: 0.25, ashFall: true },
  { name: 'The Blighted Cloister', floor: ['t0', 't1', 't2', 't3', 't4', 't5'], wall: ['c0', 't1', 't2', 't3', 't4', 'c3'], top: ['k1', 'c0', 't0'], ambient: [0.07, 0.06, 0.1], fog: '#3a2a44', vein: 0.6, ashFall: true },
  { name: 'The Ember Maw', floor: ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'], wall: ['k2', 'm1', 'm2', 'm3', 'm4', 'm5'], top: ['k1', 'm0', 'k2'], ambient: [0.1, 0.06, 0.06], fog: '#442a26', vein: 0.35, ashFall: true, embers: true },
];

// ----- PROPS -----
const PR = {
  '#': 'k0', 'z': 'k1', 'k': 'k2', 'K': 'k3',
  '1': 's0', '2': 's1', '3': 's2', '4': 's3', '5': 's4',
  'q': 't1', 't': 't2', 'T': 't3', 'y': 't4', 'Y': 't5',
  'a': 'a2', 'A': 'a3', 'Z': 'a4',
  'e': 'e2', 'E': 'e3', 'F': 'e4', 'r': 'e1', 'R': 'e0',
  'u': 'x1', 'i': 'x2', 'o': 'x3', 'p': 'x4', 'O': 'x0',
  'n': 'b1', 'b': 'b2', 'B': 'b3', 'm': 'b0',
  'l': 'l0', 'L': 'l1', 'w': 'l2', 'W': 'l3',
  'G': 'g0', 'g': 'g1', 'h': 'g2', 'H': 'g3',
  'c': 'c1', 'C': 'c2', 'v': 'c3', 'V': 'c4', 'x': 'c0',
  'd': 'r1', 'D': 'r2', 'f': 'r3', 'P': 'r4',
  'j': 'v2', 'J': 'v3', 'N': 'v1',
  's': 'u1', 'S': 'u2', 'Q': 'u3', 'U': 'u0',
  '6': 'd1', '7': 'd2', '8': 'd3', '9': 'd4',
};

const PROP_BRAZIER_FIRE = [
  [
  ".....F.....",
  ".....FE....",
  "....EFE.E..",
  "...eEFFEe..",
  "..eEEFFEEe.",
  "..reEEEEer.",
  ".RreeEeeerR",
  ],
  [
  "......E....",
  "....EF.....",
  "...eFFE....",
  "...EFFEe.E.",
  "..eEFFFEee.",
  "..reEEEEer.",
  ".RreeEEeerR",
  ],
  [
  "....E......",
  ".....FE....",
  "..E.EFFe...",
  "..eEFFEE...",
  "..eEEFEEe..",
  "..reEEEEer.",
  ".RreeEeeerR",
  ],
];
const PROP_BRAZIER = [
  "12344444321",
  ".123333321.",
  "..1222221..",
  "....121....",
  "....121....",
  "....232....",
  "...12.21...",
  "..12...21..",
  ".12.....21.",
  "12.......21",
];

const PROP_SCONCE = [ // mounted on a wall face; flame added separately
  "..lwl...",
  "..lWl...",
  ".1232...",
  ".1lwl1..",
  "..121...",
  "...12...",
  "....1...",
];
const PROP_SMALL_FLAME = [
  ["..F..", ".EFE.", ".eEe.", "..r.."],
  ["...F.", ".EF..", ".eEe.", "..r.."],
  [".F...", "..FE.", ".eEe.", "..r.."],
];

const PROP_CHEST = [
  "...llllllllll...",
  "..lLwwwwwwwwLl..",
  ".lLwWWWWWWWWwLl.",
  ".l2wWWWWWWWWw2l.",
  ".l3wwwwhhwwww3l.",
  ".l4333gHHg3334l.",
  ".l2LwwghhgwwL2l.",
  ".l3wWWWggWWWw3l.",
  ".l3wWWWWWWWWw3l.",
  ".l3wwwwwwwwww3l.",
  ".l4LLLLLLLLLL4l.",
  "..llllllllllll..",
];
const PROP_CHEST_OPEN = [
  "..llllllllllll..",
  ".lLwwwwwwwwwwLl.",
  ".l2wWWWWWWWWw2l.",
  ".l3LwwwwwwwwL3l.",
  ".l4zzzzzzzzzz4l.",
  ".l4zHEhzzhGzz4l.",
  ".l2LwwwwwwwwL2l.",
  ".l3wWWWggWWWw3l.",
  ".l3wWWWWWWWWw3l.",
  ".l3wwwwwwwwww3l.",
  ".l4LLLLLLLLLL4l.",
  "..llllllllllll..",
];

const PROP_SHRINE = [
  "...........Q............",
  "..........QSQ...........",
  ".........SQQQS..........",
  "..........SQS...........",
  "...........s............",
  "........................",
  "...F........y.......F...",
  "...E.......yYy......E...",
  "..BBB.....yYYYy....BBB..",
  "..BnB....qyTTTyq...BnB..",
  "..BnB.....tyyyt....BnB..",
  ".tyyyyyyyyyyyyyyyyyyyyt.",
  ".tYYYYYYYYYYYYYYYYYYYYt.",
  ".qtTTTTTTTTTTTTTTTTTTtq.",
  "..qtTdDfDDfDDfDDfDdTtq..",
  "..qtTdDDdDDdDDdDDdDdTtq.",
  "..qtTyTTTTTTTTTTTTTyTtq.",
  "..qtTTTTTTTyyTTTTTTTTtq.",
  "..qtTTTTTTyTTyTTTTTTTtq.",
  "..qtTTTTTTTyyTTTTTTTTtq.",
  ".qqtttttttttttttttttttqq",
  ".aAqqqqqqqqqqqqqqqqqqqAa",
];

const PROP_GRAVE = [
  "...tTTt...",
  "..tTyyTt..",
  ".tTyYqYyt.",
  ".tTyqqqyt.",
  ".tTyYqYyt.",
  ".tTyYqYyt.",
  ".tTyyyyyt.",
  ".tTyyyTyt.",
  ".tTTyyyTt.",
  ".qtTTTTtq.",
  "AaAqqqqaAA",
];
const PROP_GRAVE2 = [
  "..........",
  "..........",
  "....t.....",
  "...tTt....",
  ".tTTyTTt..",
  "...tyt....",
  "...tTt.T..",
  "...tTt.ty.",
  "...tTtqTy.",
  "..qtTtqqt.",
  "AaAqqqaAAa",
];

const PROP_TREE = [
  "..7...........7.....",
  "...7.......7..7.....",
  "...67.....67.7......",
  ".7..67...67.67...7..",
  "..7..67..6.67...7...",
  "...767.6.6767..67...",
  "......6766767.67....",
  ".7.....67768.67.....",
  "..767...6778867.....",
  "....667.67786.......",
  "......6667886.......",
  ".........6886.......",
  ".........6786.......",
  "........66786.......",
  "........67886.......",
  "........67786.......",
  "........67886.......",
  ".......667886.......",
  ".......678886.......",
  "......6678886.......",
  ".....66.67886.6.....",
  "....6..667786..6....",
  "...6..6.6.7.6...6...",
  "......AaAAaAaA......",
];

const PROP_IMPALED = [
  ".....m......",
  ".....n......",
  "....nBn.....",
  "....mbo.....",
  "..L.mni.L...",
  "...LwnwL....",
  "...Lwiw.....",
  "...wWoww....",
  "..lwWiWwl...",
  "..l.wow.l...",
  "....LoL.....",
  "....L.L.....",
  "...lL.Ll....",
  "...l.w.l....",
  ".....w......",
  ".....w..o...",
  ".....W......",
  ".....w..i...",
  ".....W......",
  ".....w......",
  "....lwl.....",
  "..aAAuAAa...",
];

const PROP_BONES = [
  "..B.....bn..",
  ".bBnb..nBb..",
  "..nmBbbBn.B.",
  ".BbnmnbBbnb.",
  "anmbBnbnmBnA",
];
const PROP_SKULL = [
  ".BBB.",
  "BbBBb",
  "B#b#B",
  ".nBn.",
  ".n.n.",
];
const PROP_RUBBLE = [
  "...tT...",
  "..tyYt.T",
  ".qtyTtqt",
  "qtTtqqtq",
];
const PROP_CANDLES = [
  "..........",
  "..B.......",
  "..B...B...",
  ".nBn..B.B.",
  ".nBnnnBnB.",
  "AannnnnnnA",
];
const PROP_BANNER = [
  ".1........",
  "121111111.",
  ".2dDDfDDd.",
  ".2dDfPfDd.",
  ".2dDDfDDd.",
  ".2dhHHhDd.",
  ".2dDhhDDd.",
  ".2dDDhDDd.",
  ".2dDDDDDd.",
  ".2dDDDDd..",
  ".2dDDDDd..",
  ".2dD.dDd..",
  ".2d..dD...",
  ".2...d....",
  ".2........",
  ".2........",
  ".2........",
  ".2........",
  ".2........",
  ".2........",
  ".2........",
  "a2a.......",
];
const PROP_PILLAR_BROKEN = [
  "..tTy.......",
  ".tTyYTt..T..",
  ".tTyYYt.tyt.",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyYt.....",
  ".qtTyTt.....",
  "qqtTTTtq....",
  "qtTyyyTtq.tq",
  "AaqqqqqqAaqA",
];
// Corruption bramble that seals doorways during combat (per tile).
const PROP_BARRIER = [
  "......V.........",
  ".....vC.....V...",
  "..V..cC....Cv...",
  "..vC.cC...cC..V.",
  "...Cc6C..cC..vC.",
  "...cC67..C..cC..",
  ".V..c67.6C.cC...",
  ".vC.c67c67cC..V.",
  "..CcC6767C6..vC.",
  "...c67.67C..cC..",
  "..Cc6.c67..cC...",
  ".c67..c6767C....",
  ".67..c67.67C..V.",
  "c67.c67...6CcvC.",
  "67.c67..c67.6C..",
  "7.c67..c67..67..",
  ".c6767c6767c6767",
  "c67676767676767c",
];

// The descent — a pit with stairs into red dark. 32x24
const PROP_STAIRS = [
  "......qqqqqqqqqqqqqqqqqqqq......",
  "....qqtTTTTTTTTTTTTTTTTTTtqq....",
  "...qtTyYYYYYYYYYYYYYYYYYYyTtq...",
  "..qtTyy#zzzzzzzzzzzzzzzz#yyTtq..",
  "..qtyy#zTTTTTTTTTTTTTTTTz#yytq..",
  "..qty#zzqqqqqqqqqqqqqqqqzz#ytq..",
  ".qtyy#zTTTTTTTTTTTTTTTTTTz#yytq.",
  ".qty#zzqqqqqqqqqqqqqqqqqqzz#ytq.",
  ".qty#zttttttttttttttttttttz#ytq.",
  ".qty#zkkkkkkkkkkkkkkkkkkkkz#ytq.",
  ".qty#zqqqqqqqqqqqqqqqqqqqqz#ytq.",
  ".qty#zkkkkkkkkkkkkkkkkkkkkz#ytq.",
  ".qty#zzkkkkkkkkkkkkkkkkkkzz#ytq.",
  ".qty#zzzRRRRRRRRRRRRRRRRzzz#ytq.",
  ".qty#zzRRrrrrrrrrrrrrrrRRzz#ytq.",
  ".qty#zzRrreeeeeeeeeeeerrRzz#ytq.",
  ".qty#zzRreeEEEEEEEEEEeerRzz#ytq.",
  ".qty#zzRreEEEFFFFFFEEEerRzz#ytq.",
  ".qty#zzRreEEFFFFFFFFEEerRzz#ytq.",
  "..qty#zRreeEEEEEEEEEEerRz#ytq...",
  "..qtyy#zRrrrrrrrrrrrrrRz#yytq...",
  "...qtyy##zzzzzzzzzzzzzz##yytq...",
  "....qqtyyyyyyyyyyyyyyyyyytqq....",
  "......qqqqqqqqqqqqqqqqqqqq......",
];

// ----- small FX sprites -----
const GIB_SPRITES = [
  ["79", "87"],
  [".8.", "797", "o8."],
  ["78o", "8io"],
  ["B.", "nb", ".n"],
  ["Bbn"],
  [".79.", "7898", "o87."],
  ["iop", "uio"],
  ["nB", "bn"],
];
const HUMAN_GIB_SPRITES = [ // knight bits (death)
  ["34", "23"],
  ["dD", "Df"],
  ["345", "234"],
];
const CINDER_SPR = [
  ["E", ],
  [".E.", "EFE", ".E."],
];
