// FEEL — loot: chests found by chance, what is in them, and what lies on the floor.
//   * chests, three kinds, each drawn here in code and opened with its lid on a hinge: a wooden chest (iron corners, a hasp),
//     an iron-bound one (studded straps, a heavy lock plate), and a black reliquary (lacquer, gilt edges, a red stone, red
//     velvet inside). Near one, a key cap shows over it (E; on touch, stand at it and press attack). It unlocks with a click,
//     the lid lifts and knocks back, light pours out of it, and what was inside rises, hangs a moment and flies to him.
//   * what is inside, by depth and kind of chest (seeded from the floor, so a seed gives the same chests): early on a
//     healing draught or javelins; deeper the flail, the halberd, the strength draught; the two books very rarely (about one
//     chest in forty on the first floor, a little more each floor down, and only from iron or black chests). A reliquary
//     gives two things. A weapon he already has, or a book he has, becomes something else.
//   * floor pickups: draughts, a bundle of javelins, now and then a weapon. They bob, glint, and are taken by walking over
//     them, with a toast naming them. Barrels and crates (Loot.fromProp) mostly hold nothing; big enemies rarely drop a
//     draught. What he can't carry stays where it lies.
// Placing: Gen.hooks.build (by chance per room: likeliest in a dead-end vault, after a trap room, past the gate, in the dark);
// a cleared ambush gives up an iron chest and a fallen boss a reliquary (Gen.hooks.clear).
'use strict';

// ------------------------------------------------------------------ the art
const LootArt = {
  cache: {},
  INK: 'rgb(20,16,26)',
  WOOD: { L: '#b48a52', A: '#96683a', B: '#72502c', C: '#563a22', d: '#3a2618', e: '#2a1a12' },
  IRON: { i: '#202028', I: '#3e404c', J: '#6a6e7e', K: '#a4a8b6', W: '#d4d8e2' },
  GOLD: { a: '#4a3216', b: '#8a672a', c: '#c79f4e', d: '#f2dc9a' },
  BLACK: { k: '#0e0b12', a: '#17121c', b: '#221b2a', c: '#30273a', d: '#463a52' },
  VELVET: { p: '#2a060c', q: '#5a0b11', r: '#8d1318', s: '#b9241f', t: '#e55a48' },
  // the kinds of chest: body width, height, lid thickness, feet; and the light inside
  SPEC: {
    wood: { wb: 22, hb: 8, t: 4, feet: 0, lo: 1, glow: ['#fff0c0', '#ffd27a', '#e0a040', '#a05a20'], light: '255,190,110', name: 'A WOODEN CHEST' },
    iron: { wb: 22, hb: 9, t: 4, feet: 0, lo: 1, glow: ['#ffffff', '#fff0c8', '#f0c870', '#b07a30'], light: '255,215,150', name: 'AN IRON-BOUND CHEST' },
    relic: { wb: 22, hb: 9, t: 5, feet: 2, lo: 1, glow: ['#ffffff', '#f2dcff', '#c890ff', '#7a3ad0'], light: '200,140,255', name: 'A BLACK RELIQUARY' },
  },
  D: 8, K: 0.75,                                  // the chest's depth (world px) and how much of it shows from above
  // a sprite from a map of pixels (y * 256 + x -> colour), 1 px ink outline; anchor (ax, ay)
  bake(g, w, h, ax, ay) { return PropArt.bake(g, w, h, ax, ay, true); },
  // ---- a chest with its lid open by th degrees (0 shut, ~105 thrown back). Anchor: the middle of its front foot.
  chest(tier, th) {
    const key = 'c|' + tier + '|' + th; if (this.cache[key]) return this.cache[key];
    const S = this.SPEC[tier], D = this.D, k = this.K, Hb = S.hb, T = S.t, ft = S.feet, lo = S.lo, wb = S.wb, Wl = wb + lo * 2;
    const Y0 = 34, g = new Map(), put = (x, y, col) => { if (col && x >= 0 && y >= 0) g.set(y * 256 + x, col); };
    const sy = (y, z) => (y - D) * k - z - ft + Y0;
    const a = th * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const P = (u, w) => sy(u * ca - w * sa, Hb + u * sa + w * ca);
    const M = this.mat[tier].bind(this);
    // a band of rows from yA to yB (v runs 0 at yA to 1 at yB), across x0..x1
    const band = (yA, yB, face, x0, x1) => {
      const ya = Math.round(Math.min(yA, yB)), yb = Math.round(Math.max(yA, yB)), n = Math.max(1, yb - ya);
      for (let r = ya; r < yb; r++) {
        const v = yB === yA ? 0 : clamp((r + 0.5 - yA) / (yB - yA), 0, 1), i = yA < yB ? r - ya : yb - 1 - r;
        for (let x = x0; x < x1; x++) put(x, r, M(face, x, Wl, i, n, v, th));
      }
    };
    band(sy(0, Hb), sy(D, Hb), 'cav', lo, lo + wb);                      // the inside (the lid covers it while shut)
    band(sy(D, Hb), sy(D, 0), 'front', lo, lo + wb);                     // the front of the box
    if (ft) for (const fx of [lo, lo + 1, lo + wb - 2, lo + wb - 1]) for (let j = 0; j < ft; j++) put(fx, Y0 - ft + j, M('foot', fx, Wl, j, ft, 0, th));
    if (k * ca - sa > 0) { band(P(0, T), P(D, T), 'top', 0, Wl); band(P(D, T), P(D, 0), 'lip', 0, Wl); }
    else { band(P(0, 0), P(D, 0), 'under', 0, Wl); band(P(D, T), P(D, 0), 'lip', 0, Wl); }
    const s = this.bake(g, Wl, Y0 + 1, Math.floor(Wl / 2), Y0);
    s.cav = [Math.round(sy(0, Hb)) + 1, Math.round(sy(D, Hb)) + 1, lo + 1, lo + wb + 1];      // where the inside shows (in the canvas)
    return (this.cache[key] = s);
  },
  // the materials: face, x across the chest (0..w-1, the lid's width; the box is a pixel narrower each side), row i of n
  // rows in the band, v 0..1 from back/top to front/bottom, th the lid's angle
  mat: {
    wood(f, x, w, i, n, v, th) {
      const W = this.WOOD, I = this.IRON, L = 1, R = w - 2, mid = w >> 1, strap = x === 4 || x === w - 6, strapE = x === 5 || x === w - 5;
      if (f === 'cav') return i === 0 ? W.B : i === 1 ? W.C : W.e;
      if (f === 'front') {
        if ((x <= L + 1 || x >= R - 1) && (i <= 1 || i >= n - 2)) return i === 0 || x === L ? I.J : I.I;          // iron corners
        if (x >= mid - 1 && x <= mid + 1 && i >= 1 && i <= 3) return i === 2 && x === mid ? I.i : x === mid - 1 ? I.J : I.I;     // the lock plate
        if (i === 0 || i === n - 1) return W.d;                             // shade under the lid; the foot
        if (strap) return I.I; if (strapE) return I.i;
        if (i % 3 === 0) return W.C;                                        // seams between the boards
        return x === L ? W.A : x === R ? W.C : x < L + 3 ? W.A : W.B;
      }
      if (f === 'top') {
        if (strap) return i === n - 1 ? I.K : I.J; if (strapE) return I.I;
        if (i === n - 1) return x === w - 1 ? W.A : W.L;                     // the rounded front edge catching the light
        if (i === 0) return x === 0 ? W.B : W.C;                            // (the lid curves away at the back)
        if (i === Math.round(n / 2)) return W.C;                            // a seam between the boards
        return x === 0 ? W.L : x === w - 1 ? W.B : i === n - 2 && x < w * 0.6 ? W.L : x < w * 0.45 ? W.A : W.B;
      }
      if (f === 'lip') {
        if (x >= mid - 1 && x <= mid + 1) return i === n - 1 ? I.i : x === mid - 1 ? I.J : I.I;               // the hasp
        if (strap) return I.J; if (strapE) return I.I;
        if (th > 40) return i === 0 ? W.A : W.C;
        return i === 0 ? W.L : i === n - 1 ? W.C : x === w - 1 ? W.C : W.B;
      }
      if (f === 'under') { if (x === 0 || x === w - 1) return W.B; if (strap || strapE) return W.d; return i % 3 === 1 ? W.e : W.d; }
      return W.d;
    },
    iron(f, x, w, i, n, v, th) {
      const W = this.WOOD, I = this.IRON, L = 1, R = w - 2, mid = w >> 1, strap = x === 5 || x === 6 || x === w - 7 || x === w - 6, lit = x === 5 || x === w - 7;
      if (f === 'cav') return i === 0 ? I.J : i === 1 ? W.C : W.e;
      if (f === 'front') {
        if (i === 0) return x === R ? I.I : I.J;                            // the iron rim along the top
        if (i === n - 1) return I.i;
        if (x >= mid - 2 && x <= mid + 2 && i >= 1 && i <= 5) {             // the lock: a heavy plate, a keyhole
          if (i === 1) return x === mid + 2 ? I.J : I.K;
          if (x === mid && (i === 3 || i === 4)) return I.i;
          return x === mid - 2 ? I.K : x === mid + 2 ? I.I : I.J;
        }
        if (x <= L + 1 || x >= R - 1) return x === L ? I.J : x === R ? I.i : I.I;
        if (strap) return lit && i % 3 === 2 ? I.K : lit ? I.J : I.I;
        if (i % 3 === 0) return W.d;
        return x < L + 5 ? W.B : x >= R - 2 ? W.d : W.C;
      }
      if (f === 'top') {
        if (i === n - 1) return x === w - 1 ? I.J : I.K;                    // the iron edge of the lid
        if (i === 0) return I.I;
        if (x === 0 || x === w - 1) return x === 0 ? I.J : I.I;
        if (strap) return lit && i % 2 === 1 ? I.W : lit ? I.J : I.I;
        return i % 2 ? W.B : x < 8 ? W.A : W.B;
      }
      if (f === 'lip') {
        if (x >= mid - 1 && x <= mid + 1) return i === n - 1 ? I.i : x === mid - 1 ? I.K : I.J;
        return i === 0 ? (th > 40 ? I.I : I.J) : i === n - 1 ? I.i : (x % 4 === 1 && i === 1 ? I.J : x === w - 1 ? I.i : I.I);
      }
      if (f === 'under') { if (x === 0 || x === w - 1 || i === 0) return I.I; if (strap) return I.i; return i % 2 ? W.e : W.d; }
      return I.i;
    },
    relic(f, x, w, i, n, v, th) {
      const B = this.BLACK, G = this.GOLD, V = this.VELVET, L = 1, R = w - 2, mid = w >> 1;
      if (f === 'cav') return i === 0 ? G.b : i < 3 ? V.q : V.p;
      if (f === 'foot') return x <= L ? G.c : G.b;
      if (f === 'front') {
        if (i === 0) return x === R ? G.b : G.c;                            // gilt rim
        if (i === n - 1) return G.a;
        if (x === L || x === R) return x === L ? G.c : G.b;
        if ((x === L + 1 || x === R - 1) && (i === 1 || i === n - 2)) return G.d;
        // a gilt sign on the front: a cross of light in a ring
        const dx = x - mid + 0.5, dy = i - (n - 1) / 2, r = Math.hypot(dx, dy * 1.1);
        if (r < 1) return G.d;
        if ((Math.abs(dx) < 0.6 && Math.abs(dy) < 3.6) || (Math.abs(dy) < 0.6 && Math.abs(dx) < 4.1)) return dx + dy < 0 ? G.d : G.c;
        if (r > 2.6 && r < 3.5 && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) return G.b;
        return x < L + 3 ? B.c : x === R - 1 ? B.a : B.b;
      }
      if (f === 'top') {
        if (i === n - 1) return x === w - 1 ? G.b : G.d;
        if (i === 0) return G.b;
        if (x === 0) return G.c; if (x === w - 1) return G.b;
        if ((x === 1 || x === w - 2) && (i === 1 || i === n - 2)) return G.c;
        if (x >= mid - 1 && x <= mid && i >= 1 && i <= n - 2) return x === mid - 1 ? G.d : G.c;    // a gilt rib down the middle
        return x < w * 0.4 ? (i === n - 2 ? B.d : B.c) : B.b;
      }
      if (f === 'lip') {
        if (x >= mid - 1 && x <= mid + 1 && i >= 1 && i <= 3) return (x === mid - 1 && i === 1) ? V.t : x === mid + 1 || i === 3 ? V.r : V.s;    // the red stone
        if (x === mid - 2 || x === mid + 2) return G.b;
        return i === 0 ? (th > 40 ? G.c : G.d) : i === n - 1 ? G.a : x === 0 ? G.c : x === w - 1 ? B.a : x < 4 ? B.c : B.b;
      }
      if (f === 'under') { if (x === 0 || x === w - 1 || i === 0) return G.b; return i % 2 ? V.q : V.r; }
      return B.k;
    },
  },

  // ---- the things in chests and on the floor, about 12 px, outlined
  ICON: {
    heal: [
      '...ccc...',
      '...cCc...',
      '...gWg...',
      '..gWwgg..',
      '.gWrrrrg.',
      'gWRrrrrqg',
      'gWRrrrrqg',
      'gRrrrrqqg',
      '.grrrqqg.',
      '..gqqqg..'],
    str: [
      '...ccc...',
      '...cCc...',
      '...gWg...',
      '..gWwgg..',
      '.gWmmmmg.',
      'gWVmmmmng',
      'gWVmmmnng',
      'gMmmmnnng',
      '.gmmnnng.',
      '..gnnng..'],
    javelin: [
      '..............Kk',
      '............KKJk',
      '.....o.....KKJk.',
      '....oO...hHJk...',
      '...oO..hHh......',
      '..oOohHh..KK....',
      '...hHhoO.KKJk...',
      '.hHh..oOKKJk....',
      'hHh...ohHJk.....',
      'h....hHh........',
      '....hHh.........',
      '...hh...........'],
    flail: [
      '.........K.K.',
      '........KJKJ.',
      '......J.KJJJK',
      '.....J..JJIJ.',
      '....J..K.II.K',
      '...J.........',
      '..o..........',
      '.hOo.........',
      'hHh..........',
      'Hh...........',
      'h............'],
    halberd: [
      '......K.',
      '..KK.KJ.',
      '.KKJKJ..',
      '.KJJhJJ.',
      '..KJhIJ.',
      '...Jh.J.',
      '....h...',
      '...hH...',
      '...hH...',
      '..hH....',
      '..hH....',
      '.hH.....',
      '.hH.....',
      'oO......'],
    // armour: a nasal helm over a mail hauberk (sleeves out, the rings in rows); the great helm over a breastplate with its cross
    mail: [
      '.....KJ......',
      '....KJJI.....',
      '...kIIJIk....',
      '..1111J111...',
      '.232323232...',
      '11111111111..',
      '23.hhhohh.32.',
      '11.1111111.1.',
      '...2323232...',
      '...1111111...',
      '...2323232...',
      '...3333333...'],
    plate: [
      '...KKKKKK....',
      '..KJJJJJJI...',
      '..KJJoJJJI...',
      '..kkkokkkk...',
      '..KJJoJJII...',
      '..IIIIIIII...',
      '.KJJ.....JIk.',
      'KJJJJoJJJJIIk',
      '.KJJoooJJIIk.',
      '.KJJJoJJJIIk.',
      '..KJJJJJIIk..',
      '...kkkkkkk...'],
    beam: [
      'MMMMMMMMMp',
      'MbcmmmmcbP',
      'Mcmm*mmmcP',
      'Mmm***mmmP',
      'Mm*****mmP',
      'Mmm***mmmP',
      'Mcmm*mmmcP',
      'MbcmmmmcbP',
      'MMMMMMMMMP',
      '.PPPPPPPPP'],
    weight: [
      'NNNNNNNNNp',
      'NbcnnnncbP',
      'Ncn~~~ncP.',
      'Nn~...~nnP',
      'Nn~...~nnP',
      'Nn~...~nnP',
      'Ncn~~~ncnP',
      'NbcnnnncbP',
      'NNNNNNNNNP',
      '.PPPPPPPPP'],
    sword: [
      '..........KW',
      '.........KWJ',
      '........KWJ.',
      '.......KWJ..',
      '......KWJ...',
      '.o...KWJ....',
      '.Oo.KWJ.....',
      '..OoWJ......',
      '...hOo......',
      '..hH.Oo.....',
      '.hH.........',
      'oO..........',],
    thorns: [
      'TTTTTTTTTp',
      'Tbuuxuuu!P',
      'Tuvvvvuu!P',
      'Txv.uuvxuP',
      'Tuvuxuvu.P',
      'Tuuvvvvu.P',
      'Tuxuuuvx.P',
      'Tbuvvvvub.',
      'TTTTTTTTTP',
      '.PPPPPPPPP',],
    chains: [
      'QQQQQQQQQp',
      'QK.qqqq.KP',
      'QJK.qq.KJP',
      'Qq.KJJK.qP',
      'Qqq.oO.qqP',
      'Qqq.OO.qqP',
      'Qq.KJJK.qP',
      'QJK.qq.KJP',
      'QQQQQQQQQP',
      '.PPPPPPPPP',],
    brig: [
      '.....KKJ.....',
      '....KJJJI....',
      '...KJJJJII...',
      'KKKKJJJJIIIII',
      '.kkkkkkkkkkk.',
      '..3rorrror3..',
      '.3rRrrrRrrr3.',
      '3rRoRrorRor3.',
      '3rRrrRrrRrr3.',
      '.3oRrorrorr3.',
      '..rRrrRrrRr..',
      '..qqqqqqqqq..',],
    leather: [
      '....hhhhh....',
      '...hHHHHhh...',
      '..hHHhhhHhh..',
      '..hHh.f.hHh..',
      '..hh.fFf.hh..',
      '.hhhh...hhhh.',
      'hHHHhhhhhHHh.',
      'hHlHHHHHHHhh.',
      '.hlHHoHHHhh..',
      '..hlHHHHHh...',
      '..hHHHHHHh...',
      '..hhhhhhhh...',],
    coin: [
      '...ab....',
      '..abcd...',
      '..bccd.ab',
      '...dd.abc',
      '.ab...bcc',
      'abcdab.dd',
      'bccdbcd..',
      '.ddbccd..',
      '....dd...',],
  },
  PAL: {
    c: '#b98a4a', C: '#d8a860', g: '#62788c', W: '#e4f0f8', w: '#9fb4c6', r: '#d02c34', R: '#f0584c', q: '#8a1420',
    m: '#3c2460', V: '#8a5ad0', M: '#c9a0f0', n: '#1e1230',
    K: '#c8ccd8', J: '#8e92a0', I: '#5a5c68', k: '#4a4c58', h: '#5a3a1e', H: '#8a6034', o: '#c79f4e', O: '#f2dc9a',
    b: '#c89a3a', '*': '#f0dcff', p: '#e8dcb8', P: '#b8a880', N: '#2a3a7a', '~': '#b8d0ff', '.': null,
    1: '#a6acb8', 2: '#737a8a', 3: '#454a58',
    T: '#3e1010', u: '#5a1a16', v: '#3a5a24', x: '#e4d8b0', '!': '#d02c2c', Q: '#18161c', l: '#c8905a', f: '#c88e6c', F: '#8a5a44',
  },
  // per-kind colours over PAL: the new draughts reuse the healing draught's flask, the brigandine's cloth is a dark red,
  // the coins are gold
  KPAL: {
    haste: { r: '#7a9e28', R: '#d8e86a', q: '#3e5a14', W: '#ffffff' },
    iron: { r: '#5a606e', R: '#a4aab8', q: '#2e3240', c: '#5a5c68', C: '#c8ccd8' },
    thorns: { b: '#b08a3a' },
    chains: { q: '#2e2c34', K: '#c8ccd8', J: '#8e92a0', o: '#c79f4e', O: '#f2dc9a' },
    brig: { r: '#7a2a24', R: '#a43a2e', o: '#e0b050', q: '#3a1410', k: '#3a3c48' },
    leather: { h: '#4a2c18', H: '#7a5030', l: '#a87848', o: '#c79f4e' },
    coin: { a: '#f2cf6a', b: '#c79f4e', c: '#b48a3e', d: '#8a672a' },
  },
  icon(kind) {
    return this.cache['i|' + kind] || (this.cache['i|' + kind] = (() => {
      if (kind === 'javelin' || kind === 'bundle') return this.bundleIcon();
      const rows = this.ICON[kind === 'haste' || kind === 'iron' ? 'heal' : kind] || this.ICON.heal, pal = Object.assign({}, this.PAL, this.KPAL[kind] || {});
      if (kind === 'beam') Object.assign(pal, { M: '#4a2470', m: '#6a3a98', b: '#f0d070', c: '#c89a3a' });
      if (kind === 'weight') Object.assign(pal, { n: '#16224a', b: '#e0e8ff', c: '#8aa0e0', '.': '#03040a' });
      const s = PropArt.text(rows.map(r => r.replace(/\./g, kind === 'weight' ? '.' : '.')), pal, 0, 0);
      if (kind === 'weight') {                                         // the black disc on its cover
        const c = s.cv.getContext('2d'); c.fillStyle = '#03040a'; c.fillRect(5, 5, 3, 3);
      }
      if (kind === 'haste') { const c = s.cv.getContext('2d'); c.fillStyle = '#eef2f0'; c.fillRect(4, 7, 2, 1); c.fillRect(6, 8, 1, 1); c.fillStyle = '#ffffff'; c.fillRect(5, 6, 1, 1); }   // a thread of quicksilver
      if (kind === 'iron') { const c = s.cv.getContext('2d'); c.fillStyle = '#e4e8f0'; c.fillRect(4, 1, 1, 1); c.fillRect(6, 1, 1, 1); c.fillStyle = '#8e92a0'; c.fillRect(2, 5, 7, 1); c.fillStyle = '#e4e8f0'; c.fillRect(3, 5, 1, 1); }   // rivets on the cap, a band
      s.ax = Math.floor(s.w / 2); s.ay = s.h - 1; return s;
    })());
  },
  // three javelins tied together, lying point up and to the right
  bundleIcon() {
    const s = PropArt.draw(17, 13, 8, 12, put => {
      for (let i = 2; i >= 0; i--) for (let q = 0; q <= 11; q++) {
        const x = 1 + q + i * 2, y = 12 - q - (i === 1 ? 1 : 0);
        if (q >= 9) { put(x, y, q === 11 ? '#e4e8f0' : '#c8ccd8'); put(x, y + 1, '#8e92a0'); if (q === 9) put(x - 1, y, '#8e92a0'); }
        else { put(x, y, i === 2 ? '#b07a44' : '#8a6034'); if (q === 4 || q === 5) put(x, y, q === 4 ? '#e2c27a' : '#a07a3a'); }
      }
    });
    s.ax = 8; s.ay = s.h - 1; return s;
  },
  // a four-pointed glint, size 2..4, white heart
  glint(c, x, y, s, col) {
    c.fillStyle = col || '#fff6dc';
    c.fillRect(x - s, y, s * 2 + 1, 1); c.fillRect(x, y - s, 1, s * 2 + 1);
    c.fillStyle = '#ffffff'; c.fillRect(x, y, 1, 1);
  },
  // a soft pool of light on the floor: three flat rings of low alpha (no gradients)
  pool(c, x, y, r, col, a) {
    if (a <= 0.01) return;
    c.fillStyle = col;
    for (const [f, al] of [[1, 0.25], [0.7, 0.35], [0.42, 0.5]]) {
      const R = r * f; c.globalAlpha = a * al;
      for (let j = -Math.ceil(R * 0.5); j <= Math.ceil(R * 0.5); j++) { const hw = Math.round(Math.sqrt(Math.max(0, R * R - (j * 2) * (j * 2)))); if (hw > 0) c.fillRect(Math.round(x) - hw, Math.round(y) + j, hw * 2, 1); }
    }
    c.globalAlpha = 1;
  },
};

// ------------------------------------------------------------------ what things are called
const LootInfo = {
  heal: { name: 'HEALING DRAUGHT', hint: '5 TO DRINK' },
  str: { name: 'STRENGTH DRAUGHT', hint: '6 TO DRINK' },
  javelin: { name: 'JAVELINS', hint: '4 TO TAKE THEM UP' },
  bundle: { name: 'A BUNDLE OF JAVELINS', hint: 'THREE TO THROW' },
  flail: { name: 'THE FLAIL', hint: '2 TO TAKE IT UP' },
  halberd: { name: 'THE HALBERD', hint: '3 TO TAKE IT UP' },
  beam: { name: 'THE BOOK OF THE BEAM', hint: '7 TO OPEN IT' },
  weight: { name: 'THE BOOK OF WEIGHT', hint: '8 TO READ IT' },
  mail: { name: 'MAIL AND A NASAL HELM', hint: 'LIGHTER: QUICKER ROLLS, LESS HEALTH' },
  plate: { name: 'THE PLATE HARNESS', hint: 'HEAVIER: MORE HEALTH, SLOWER ROLLS' },
  brig: { name: 'BRIGANDINE AND KETTLE HAT', hint: 'TAKES THE FIRST BLOW IN EVERY ROOM' },
  leather: { name: 'LEATHER AND HOOD', hint: 'QUIET AND QUICK: BUT A BLOW FROM BEHIND CUTS DEEP' },
  sword: { name: 'THE SWORD', hint: '1 OR 2 TO TAKE IT UP' },
  haste: { name: 'DRAUGHT OF QUICKSILVER', hint: 'TEN SECONDS QUICKER IN EVERYTHING' },
  iron: { name: 'DRAUGHT OF IRON SKIN', hint: 'THE NEXT THREE BLOWS RING OFF HIM' },
  thorns: { name: 'THE BOOK OF THORNS', hint: 'TO READ IT' },
  chains: { name: 'THE BOOK OF CHAINS', hint: 'TO READ IT' },
  coin: { name: 'COINS', hint: 'SPEND THEM WITH THE KEEPER' },
  winded: { name: 'WINDED', hint: '' },
};
// armour lies about as something he walks over to put on: what he wore is left lying where he stood
const ARMOURS = ['plate', 'mail', 'brig', 'leather'];
const WEAPON_KINDS = ['sword', 'flail', 'halberd', 'javelin', 'bundle'];

// ------------------------------------------------------------------ the chests and pickups of one arena
// One in Game.hazards per arena: it keeps the chests and what lies on the floor, draws their light on the floor, and hands
// what stands to the depth sort.
class LootField {
  constructor(A) { this.A = A; this.ground = true; this.y = 0; this.chests = []; this.drops = []; this.fly = []; this.fullT = 0; }
  update(dt, G) {
    if (G.arena !== this.A) return false;
    const P = G.player; this.fullT -= dt;
    // the chest he stands at: E opens it (touch: attack, see the Knight wrapper below)
    let near = null, nd = 1e9;
    for (const ch of this.chests) {
      ch.t += dt; if (ch.appear !== undefined) ch.appear += dt;
      if (ch.state === 'shut' && P.alive && (ch.appear === undefined || ch.appear > 0.8)) { const d = Math.hypot(P.x - ch.x, (P.y - ch.y) * 1.3); if (d < 34 && d < nd) { nd = d; near = ch; } }
      if (ch.state !== 'shut') this.stepOpen(G, ch, dt);
      if (ch.f) { ch.f.life = ch.f.max * ch.glowK; if (ch.glowK > 0.01 && !Light.flashes.includes(ch.f)) Light.flashes.push(ch.f); }
    }
    for (const ch of this.chests) ch.near = ch === near ? Math.min(1, (ch.near || 0) + dt * 6) : Math.max(0, (ch.near || 0) - dt * 6);
    this.nearest = near;
    if (near && Input.pressed.has('KeyE') && P.alive) Loot.open(near);
    // things in the air: out of a chest to him, or tossed onto the floor
    for (const f of this.fly) {
      f.t += dt;
      if (f.to === 'him') { if (f.t >= f.dur) { f.done = true; Loot.take(G, f.kind, f.from); } }
      else { f.vz -= 520 * dt; f.z += f.vz * dt; f.x += f.vx * dt; f.y += f.vy * dt; if (this.A.solid(f.x, f.y)) { f.x -= f.vx * dt; f.y -= f.vy * dt; f.vx *= -0.3; f.vy *= -0.3; }
        if (f.z <= 0) { f.z = 0; if (f.vz < -90) { f.vz *= -0.32; f.vx *= 0.5; f.vy *= 0.5; Audio2.play('step', 0.7); } else { f.done = true; this.drops.push({ x: f.x, y: f.y, kind: f.kind, t: 0, ph: f.ph || 0, wait: !!f.wait, n: f.n }); } } }
    }
    this.fly = this.fly.filter(f => !f.done);
    // pickups: walk over to take (what he can't carry stays). A weapon that would take the place of the one in his hand
    // waits for E (a key cap shows over it), so walking through a fight doesn't change his weapon for him.
    let swap = null, sd = 1e9;
    for (const d of this.drops) {
      d.t += dt;
      const dd = Math.hypot(P.x - d.x, (P.y - d.y) * 1.25);
      if (d.wait && dd > 22) d.wait = false;                                      // (what he just took off: not until he steps away and back)
      if (!P.alive || d.t < 0.35 || d.wait || dd > 13) continue;
      if (ARMOURS.includes(d.kind) && !Loot.canTake(d.kind)) continue;
      if (Loot.swapOnly(d.kind) && !Touch.on) { if (dd < sd) { sd = dd; swap = d; } continue; }
      if (Loot.canTake(d.kind)) { d.gone = true; Loot.take(G, d.kind, d); }
      else if (this.fullT <= 0) { this.fullT = 4; if (typeof UI !== 'undefined' && UI.toast) UI.toast(d.kind, 'NO ROOM FOR IT', Loot.why(d.kind), true); }
    }
    for (const d of this.drops) d.near = d === swap ? Math.min(1, (d.near || 0) + dt * 6) : Math.max(0, (d.near || 0) - dt * 6);
    if (swap && !Loot.fullHint && typeof UI !== 'undefined' && UI.toast && !Game.manual) { Loot.fullHint = true; UI.toast(swap.kind === 'bundle' ? 'javelin' : swap.kind, 'BOTH HANDS FULL', 'E TAKES IT IN PLACE OF THE ONE IN HIS HAND'); }
    if (swap && !near && Input.pressed.has('KeyE') && (P.state === 'move' || P.state === 'hurt')) { swap.gone = true; Loot.take(G, swap.kind, swap); }
    this.drops = this.drops.filter(d => !d.gone);
    // the bone piles: E at one turns it over (a rattle of bones, dust), and now and then there are coins in it
    this.piles(G, P, near || swap, dt);
    return true;
  }
  // the bone piles of this arena he stands at: E searches one (once). busy: a chest or a weapon claims E first
  piles(G, P, busy, dt) {
    if (typeof Props === 'undefined' || !Props.rooms || !(Loot.forced || Loot.onFloor())) { this.pileNear = null; return; }
    if (!this.pileList || this.pileFor !== this.A || (this.pileN = (this.pileN || 0) + 1) % 120 === 0) {
      this.pileFor = this.A; this.pileList = [];
      for (const R of Props.rooms) if (R.A === this.A) for (const st of R.stand || []) if (st.pile) { st.px = st.x + (st.sx > 0 ? 11 : -11); this.pileList.push(st); }
    }
    let best = null, bd = 1e9;
    for (const st of this.pileList) { if (st.searched) { st.near = Math.max(0, (st.near || 0) - dt * 6); continue; } const d = Math.hypot(P.x - st.px, (P.y - st.y) * 1.3); if (d < 22 && d < bd) { bd = d; best = st; } }
    for (const st of this.pileList) if (!st.searched) st.near = st === best && !busy ? Math.min(1, (st.near || 0) + dt * 6) : Math.max(0, (st.near || 0) - dt * 6);
    this.pileNear = this.pileList;
    if (best && !busy && P.alive && Input.pressed.has('KeyE')) Loot.search(G, best);
  }
  // the opening, by time since E: the lock clicks; the lid jumps, lifts and knocks back; light pours out; what was inside
  // rises out of it, hangs, and flies to him (or, if he can't carry it, drops beside the chest)
  stepOpen(G, ch, dt) {
    const t = ch.t, S = LootArt.SPEC[ch.tier];
    if (t < 0.22) ch.th = t > 0.12 ? 7 : 0;
    else { const u = clamp((t - 0.22) / 0.5, 0, 1), e = 1 - Math.pow(1 - u, 3); ch.th = 7 + e * 101; if (t > 0.72) ch.th = 108 - 6 * Math.sin(clamp((t - 0.72) / 0.22, 0, 1) * Math.PI) * (t < 0.94 ? 1 : 0) - (t >= 0.94 ? 3 : 0); }
    if (t >= 0.12 && !ch.clicked) { ch.clicked = true; Audio2.play('pickup', 0.55); FX.spark(ch.x, ch.y - 8, -Math.PI / 2, 4, 90, '#ffe6a0'); }
    if (t >= 0.24 && !ch.creak) { ch.creak = true; Audio2.play('chest'); FX.puff(ch.x, ch.y - 12, 4, 18, -Math.PI / 2, '#5a5048'); }
    if (t >= 0.74 && !ch.knock) { ch.knock = true; Audio2.play('step', 0.5); Cam.shake(0.08); }
    // the light: a burst as it opens, then a glow that settles to an ember
    ch.glowK = t < 0.22 ? 0 : t < 1.6 ? clamp((t - 0.22) / 0.4, 0, 1) * (1 + 0.25 * Math.sin(t * 9)) : Math.max(0.28, 1 - (t - 1.6) * 0.25) * (0.92 + 0.08 * Math.sin(t * 2.3));
    if (ch.state === 'opening' && t > 0.45 && G.frame % 3 === 0) FX.sparks.push({ x: ch.x + rr(-7, 7), y: ch.y - 14 - rr(0, 4), vx: rr(-6, 6), vy: rr(-46, -24), life: rr(0.4, 0.8), col: S.glow[1 + (G.frame % 2)] });
    // coins spill out over the lip as the light comes up
    if (t >= 0.5 && !ch.coined) { ch.coined = true; if (Loot.forced || Loot.onFloor()) { const k = Loot.chestCoins(ch.tier, Loot.depth(), Gen.rng('coins/' + ch.id + '/' + (ch.seed || 0))); Coins.drop(ch.x, ch.y + 1, k, { z: 12, spread: 0.7 }); } }
    // what was inside rises, in turn
    for (let i = 0; i < ch.out.length; i++) {
      const o = ch.out[i], t0 = 0.55 + i * 1.05;
      if (t < t0 || o.gone) continue;
      const u = t - t0; o.u = u;
      o.z = 14 + 20 * easeOutCubic(clamp(u / 0.55, 0, 1)) + (u > 0.55 ? Math.sin((u - 0.55) * 5) * 1.2 : 0);
      if (u > 0.5 && !o.flare) { o.flare = true; FX.ring(ch.x, ch.y - o.z, 2, 14, 0.3, S.glow[1]); Light.flash(ch.x, ch.y - o.z, 50, S.light, 0.35); Audio2.play('loot'); }
      if (u > 1.15) {
        o.gone = true;
        if (Loot.canTake(o.kind) && G.player.alive) this.fly.push({ to: 'him', kind: o.kind, x0: ch.x, y0: ch.y - o.z, t: 0, dur: 0.32, from: ch });
        else { const a = rr(0, TAU); this.fly.push({ kind: o.kind, x: ch.x, y: ch.y + 2, z: o.z, vx: Math.cos(a) * 30, vy: 34 + rr(0, 12), vz: 60 }); }
      }
    }
    if (ch.state === 'opening' && ch.out.every(o => o.gone) && t > 1.8) ch.state = 'open';
  }
  // on the floor: the shadows of what stands, the light pooling out of open chests
  draw(c) {
    const t = Game.time;
    for (const ch of this.chests) {
      const S = LootArt.SPEC[ch.tier], w = S.wb + 2, k = ch.appear !== undefined ? clamp(ch.appear / 0.6, 0, 1) : 1;
      c.globalAlpha = 0.36 * k; c.fillStyle = '#08060e';
      c.fillRect(Math.round(ch.x) - (w >> 1) - 1, Math.round(ch.y) - 1, w + 3, 3); c.fillRect(Math.round(ch.x) - (w >> 1) + 1, Math.round(ch.y) + 2, w - 1, 1);
      c.globalAlpha = 1;
      if (ch.glowK > 0.02) LootArt.pool(c, ch.x, ch.y + 1, 22 + 4 * Math.sin(t * 2), S.glow[2], 0.35 * Math.min(1, ch.glowK));
    }
    for (const d of this.drops) {                     // a pickup's shadow, swelling and shrinking with its bob
      const b = this.bob(d), w = b > 1 ? 4 : 5;
      c.fillStyle = 'rgba(8,6,14,0.4)'; c.fillRect(Math.round(d.x) - w, Math.round(d.y) - 1, w * 2 + 1, 2);
      if (Items.isBook(d.kind)) LootArt.pool(c, d.x, d.y, 12, { beam: '#b060f8', weight: '#6a8ae0', thorns: '#c04a3a', chains: '#8e92a0' }[d.kind], 0.3);
    }
    for (const f of this.fly) if (f.to !== 'him') { c.fillStyle = 'rgba(8,6,14,0.3)'; c.fillRect(Math.round(f.x) - 3, Math.round(f.y) - 1, 7, 2); }
  }
  bob(d) { return Math.round(1.5 + Math.sin(d.t * 3 + d.ph) * 1.5); }
  items(G, c, list) {
    const t = G.time;
    for (const ch of this.chests) {
      list.push([ch.y, () => this.drawChest(c, ch, t)]);
      for (const o of ch.out) if (!o.gone && o.z !== undefined) list.push([ch.y + 0.5, () => this.drawRising(c, ch, o, t)]);
      if (ch.near > 0 && ch.state === 'shut') list.push([ch.y + 1000, () => this.drawPrompt(c, ch, t)]);
    }
    for (const d of this.drops) { list.push([d.y, () => this.drawDrop(c, d, t)]); if (d.near > 0) list.push([d.y + 1000, () => this.drawPrompt(c, { x: d.x, y: d.y + 12, near: d.near }, t)]); }
    for (const st of this.pileNear || []) if (st.near > 0) list.push([st.y + 1000, () => this.drawPrompt(c, { x: st.px, y: st.y + 8, near: st.near }, t)]);
    for (const f of this.fly) {
      if (f.to === 'him') { const P = G.player, u = easeInOutQuad(clamp(f.t / f.dur, 0, 1)), x = lerp(f.x0, P.x, u), y = lerp(f.y0, P.y - 16, u) - Math.sin(u * Math.PI) * 10, s = LootArt.icon(f.kind);
        list.push([P.y + 0.5, () => { c.globalAlpha = 1 - u * 0.5; c.drawImage(s.cv, Math.round(x) - s.ax, Math.round(y) - s.ay); c.globalAlpha = 1; }]); }
      else { const s = LootArt.icon(f.kind); list.push([f.y, () => c.drawImage(s.cv, Math.round(f.x) - s.ax, Math.round(f.y - f.z) - s.ay)]); }
    }
  }
  drawChest(c, ch, t) {
    const S = LootArt.SPEC[ch.tier], th = Math.round((ch.th || 0) / 4) * 4, s = LootArt.chest(ch.tier, th);
    let x = Math.round(ch.x) - s.ax, y = Math.round(ch.y) - s.ay;
    if (ch.state !== 'shut' && ch.t > 0.12 && ch.t < 0.22) x += ch.t < 0.17 ? 1 : -1;           // the lock giving: a jolt
    if (ch.appear !== undefined && ch.appear < 0.6) {                                          // rising out of the floor (a cleared room's reward)
      const k = ch.appear / 0.6, hh = Math.round(s.h * easeOutCubic(k));
      c.drawImage(s.cv, 0, 0, s.w, hh, x, y + s.h - hh, s.w, hh); return;
    }
    c.drawImage(s.cv, x, y);
    if (ch.glowK > 0.02 && ch.th > 10) {                       // the light inside: the inside lit, shafts rising out of it
      const [r0, r1, x0, x1] = s.cav, G = S.glow, k = Math.min(1, ch.glowK);
      for (let r = r0 + 1; r < r1; r++) { c.globalAlpha = k * (0.5 + 0.4 * (r - r0) / Math.max(1, r1 - r0)); c.fillStyle = r === r1 - 1 ? G[1] : r > (r0 + r1) / 2 ? G[2] : G[3]; c.fillRect(x + x0 + 1, y + r, x1 - x0 - 2, 1); }
      c.globalAlpha = k * 0.8; c.fillStyle = G[0]; c.fillRect(x + x0 + Math.round((x1 - x0) * 0.3), y + r1 - 1, Math.round((x1 - x0) * 0.4), 1);      // a white heart down in it
      // a few thin shafts of light standing up out of it, flickering
      const w = x1 - x0 - 2;
      for (let q = 0; q < 5; q++) {
        const xx = x + x0 + 1 + Math.round((q + 0.5) * w / 5 + Math.sin(q * 2.3) * 1.5), f = 0.5 + 0.5 * Math.sin(t * (1.6 + q * 0.37) + q * 1.9);
        const h = Math.round((8 + (q % 3) * 4) * (0.6 + 0.4 * f) * (ch.state === 'opening' ? 1.4 : 1));
        c.globalAlpha = k * (0.12 + 0.12 * f); c.fillStyle = G[2]; c.fillRect(xx, y + r0 - h, 1, h);
        c.globalAlpha = k * (0.18 + 0.15 * f); c.fillStyle = G[1]; c.fillRect(xx, y + r0 - Math.round(h * 0.4), 1, Math.round(h * 0.4));
      }
      c.globalAlpha = 1;
    }
    if (ch.state === 'shut' && ch.tier !== 'wood') {          // gilt and iron catch the light now and then
      const p = (t * 0.7 + ch.ph) % 3; if (p < 0.25) LootArt.glint(c, x + (ch.tier === 'relic' ? s.ax : s.ax + 5), y + s.h - 13, p < 0.12 ? 2 : 1);
    }
  }
  drawRising(c, ch, o, t) {
    const s = LootArt.icon(o.kind), S = LootArt.SPEC[ch.tier], x = Math.round(ch.x), y = Math.round(ch.y - o.z);
    const k = clamp((o.u || 0) / 0.3, 0, 1);
    // a star of light behind it
    const R = 5 + Math.round(2 * Math.sin(t * 7)); c.globalAlpha = 0.5 * k; c.fillStyle = S.glow[2];
    c.fillRect(x - R - 3, y - 6, (R + 3) * 2 + 1, 1); c.fillRect(x, y - 6 - R - 3, 1, (R + 3) * 2 + 1);
    c.globalAlpha = 0.85 * k; c.fillStyle = S.glow[1]; c.fillRect(x - R, y - 6, R * 2 + 1, 1); c.fillRect(x, y - 6 - R, 1, R * 2 + 1);
    c.globalAlpha = k; c.drawImage(s.cv, x - s.ax, y - s.ay); c.globalAlpha = 1;
  }
  drawDrop(c, d, t) {
    const s = LootArt.icon(d.kind), b = this.bob(d), x = Math.round(d.x) - s.ax, y = Math.round(d.y) - s.ay - 2 - b;
    c.drawImage(s.cv, x, y);
    const p = (t * 0.8 + d.ph) % 2.2; if (p < 0.22) LootArt.glint(c, x + 3 + Math.round(d.ph * 3) % (s.w - 5), y + 2, p < 0.11 ? 2 : 1);
  }
  // the key cap over a chest he stands at: E (or, on touch, the attack mark)
  drawPrompt(c, ch, t) {
    const a = ch.near, x = Math.round(ch.x), y = Math.round(ch.y) - 34 - Math.round((1 - a) * 3) + (Math.floor(t * 2) % 2 ? 0 : 0);
    c.globalAlpha = a;
    const R = (col, xx, yy, w, h) => { c.fillStyle = col; c.fillRect(xx, yy, w, h); };
    R('#0a070c', x - 6, y - 5, 13, 13); R('#0a070c', x - 5, y - 6, 11, 15);
    R('#6a6471', x - 5, y - 5, 11, 12); R('#9c9692', x - 5, y - 5, 11, 1); R('#9c9692', x - 5, y - 5, 1, 11);
    R('#27222e', x - 5, y + 5, 11, 2); R('#433d4d', x - 4, y - 4, 9, 9);
    if (Touch.on) { R('#e9dfc4', x - 2, y - 2, 1, 1); R('#e9dfc4', x - 1, y - 1, 1, 1); R('#e9dfc4', x, y, 1, 1); R('#e9dfc4', x + 1, y + 1, 1, 1); R('#c79f4e', x - 2, y + 1, 2, 1); R('#c79f4e', x - 1, y + 2, 1, 1); }
    else if (typeof UI !== 'undefined' && UI.text) UI.text(c, 'E', x, y + 4, { font: 'label', size: 8, align: 'center', col: '#e9dfc4' });
    R('#0a070c', x - 1, y + 9, 3, 1); R('#0a070c', x, y + 10, 1, 1);
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ the rules
const Loot = {
  field: null, forced: false, made: 0,
  // the field of the current arena, made when first needed
  fieldOf(A) {
    if (this.field && this.field.A === A) { if (!Game.hazards.includes(this.field)) Game.hazards.push(this.field); return this.field; }
    this.field = new LootField(A); Game.hazards.push(this.field); return this.field;
  },
  // ---- what he has
  player() { return Game.player; },
  hasWeapon(kind) { const P = Game.player; if (!P) return false; return P.owns ? P.owns(kind) : true; },
  isBelt(kind) { return Items.isDraught(kind) || Items.isBook(kind); },
  armourOK(kind) { return typeof Knight !== 'undefined' && !!(Knight.ARMOUR && Knight.ARMOUR[kind]); },
  canTake(kind) {
    const P = Game.player; if (!P) return false;
    if (this.isBelt(kind)) return Items.canAdd(kind);
    if (kind === 'sword' || kind === 'flail' || kind === 'halberd') return !this.hasWeapon(kind);       // (both hands full: it's taken in place of the one in his hand)
    if (kind === 'javelin' || kind === 'bundle') return !this.hasWeapon('javelin') || P.spears < P.maxSpears;
    if (ARMOURS.includes(kind)) return (P.armour || 'plate') !== kind && typeof P.wear === 'function' && this.armourOK(kind);
    return false;
  },
  why(kind) {
    if (Items.isDraught(kind)) return Items.slotOf(kind) >= 0 ? 'THREE IS ALL HE CAN CARRY' : 'HIS BELT IS FULL';
    if (Items.isBook(kind)) return Items.slotOf(kind) >= 0 ? 'HE HAS IT ALREADY' : 'HIS BELT IS FULL';
    return kind === 'javelin' || kind === 'bundle' ? 'HIS QUIVER IS FULL' : 'HE HAS IT ALREADY';
  },
  // a weapon on the floor he could only take by putting down the one in his hand (then it waits for E, unless on touch)
  swapOnly(kind) { const P = Game.player; return WEAPON_KINDS.includes(kind) && P && P.handsFull && P.handsFull() && !this.hasWeapon(kind === 'bundle' ? 'javelin' : kind); },
  // put it in his hands: player.give for weapons (from: the drop or chest it came from: a dropped bundle keeps its count), draughts and books into Items
  grant(kind, from) {
    const P = Game.player; if (!P) return false;
    if (this.isBelt(kind)) return Items.add(kind);
    if (ARMOURS.includes(kind)) return this.wearIt(kind);
    const w = kind === 'bundle' ? 'javelin' : kind;
    const r = P.give(w, from && from.n !== undefined ? from.n : undefined); if (r === false) return false;
    this.swapped = typeof r === 'string' ? r : null;
    return true;
  },
  // the weapon he put down to take another: it drops at his feet, a pickup he can take back (n: a javelin bundle's count)
  dropWeapon(kind, n) {
    const P = Game.player; if (!P || !Game.arena) return;
    const F = this.fieldOf(Game.arena), a = (P.face || 0) + Math.PI + rr(-0.5, 0.5), A = Game.arena;
    let x = P.x + Math.cos(a) * 12, y = P.y + Math.sin(a) * 8; if (A.blocked && A.blocked(x, y, 4)) { x = P.x; y = P.y + 4; }
    F.fly.push({ kind: kind === 'javelin' ? 'javelin' : kind, n: kind === 'javelin' ? n : undefined, x: P.x, y: P.y, z: 14, vx: (x - P.x) * 3, vy: (y - P.y) * 3, vz: 80, ph: rr(0, 6), wait: true });
    Audio2.play('drop'); Audio2.play('clang', 0.6);
  },
  // the line under a thing's name in its toast: which key it's on
  hintFor(kind) {
    const P = Game.player, I = LootInfo[kind] || {};
    if (Items.isDraught(kind)) return (Items.keyOf(kind) || '?') + ' TO DRINK' + (kind === 'heal' || kind === 'str' ? '' : ':  ' + I.hint);
    if (Items.isBook(kind)) return (Items.keyOf(kind) || '?') + (kind === 'beam' ? ' TO OPEN IT' : ' TO READ IT');
    if (WEAPON_KINDS.includes(kind) && P && P.carry && !P.allArms) {
      const k = kind === 'bundle' ? 'javelin' : kind, i = P.carry.indexOf(k);
      if (this.swapped) return 'HE LEFT ' + (LootInfo[this.swapped === 'javelin' ? 'javelin' : this.swapped] || {}).name.replace(/^(THE|A) /, 'THE ') + ' AT HIS FEET';
      if (i >= 0 && kind !== 'bundle') return (i + 1) + ' TO TAKE IT UP   Q TO SWAP';
    }
    return I.hint || '';
  },
  // armour: he puts it on there and then (no asking), and what he wore drops at his feet, to be taken up again if he likes
  wearIt(kind) {
    const P = Game.player; if (!P || typeof P.wear !== 'function') return false;
    const old = P.armour || 'plate'; if (old === kind) return false;
    P.wear(kind);
    if (Game.arena) {
      const F = this.fieldOf(Game.arena), a = (P.face || 0) + Math.PI + 0.6, A = Game.arena;
      let x = P.x + Math.cos(a) * 9, y = P.y + Math.sin(a) * 6; if (A.blocked && A.blocked(x, y, 4)) { x = P.x; y = P.y + 4; }
      F.fly.push({ kind: old, x: P.x, y: P.y, z: 12, vx: (x - P.x) * 3, vy: (y - P.y) * 3, vz: 70, ph: rr(0, 6), wait: true });
    }
    FX.puff(P.x, P.y, 6, 26, null, '#6a6470'); Audio2.play('clang', 0.5); Audio2.play('step', 1.2);
    return true;
  },
  // taken: into his belt, a ring, a toast naming it
  take(G, kind, from) {
    const name = kind === 'javelin' && this.hasWeapon('javelin') ? 'bundle' : kind;
    this.swapped = null;
    if (!this.grant(kind, from)) return false;
    const P = G.player; Audio2.play('pickup', Items.isBook(kind) ? 0.8 : 1.1);
    FX.ring(P.x, P.y - 12, 3, 18, 0.3, { heal: '#ff8a8a', str: '#a070d0', haste: '#e0ec8a', iron: '#b4bac4', beam: '#c88aff', weight: '#8aa0e0', thorns: '#d06048', chains: '#a4a8b6' }[kind] || (ARMOURS.includes(kind) ? '#c8ccd8' : '#ffe08a'));
    Light.flash(P.x, P.y - 12, 36, '255,220,160', 0.2);
    if (typeof UI !== 'undefined' && UI.toast) UI.toast(kind, LootInfo[name].name, this.hintFor(name));
    if (WEAPON_KINDS.includes(kind) && !this.twoHint && P.carry && P.carry.length === 2 && !P.allArms && typeof UI !== 'undefined' && UI.toast) { this.twoHint = true; UI.toast('sword', 'TWO WEAPONS', '1 AND 2 FOR EACH HAND   Q SWAPS THEM'); }
    this.got = (this.got || 0) + 1;
    return true;
  },

  // ---- the tables
  // the kinds of chest at a depth (weights: wooden, iron-bound, reliquary). bias: +1 for a vault or a hard-won room
  tierAt(rng, depth, bias = 0) {
    const d = Math.max(1, depth) - 1 + bias * 3;
    const w = [Math.max(30, 80 - 4 * d), Math.min(45, 18 + 2.5 * d), Math.min(20, 2 + 1.2 * d)];
    let t = rng() * (w[0] + w[1] + w[2]);
    return (t -= w[0]) < 0 ? 'wood' : (t -= w[1]) < 0 ? 'iron' : 'relic';
  },
  // a book? (about one chest in forty on the first floor; only iron and black chests hold them)
  bookChance(tier, depth) { const d = Math.max(1, depth) - 1; return tier === 'iron' ? Math.min(0.2, 0.1 + 0.006 * d) : tier === 'relic' ? Math.min(0.6, 0.35 + 0.02 * d) : 0; },
  // (the new draughts come in from the second floor, commoner deeper; the brigandine and the leather are as rare as the mail)
  TABLE: {
    wood: d => ({ heal: 46, javelin: 30, str: d >= 2 ? 8 + 2 * d : 3, flail: d >= 2 ? 6 : 2, halberd: d >= 3 ? 5 : 0, sword: 2, haste: d >= 2 ? 4 + d : 1, iron: d >= 2 ? 3 + d : 1 }),
    iron: d => ({ heal: 28, str: 22, javelin: 16, flail: 14, halberd: d >= 2 ? 12 : 6, sword: 3, mail: 7, brig: 6, leather: 6, haste: 8 + d, iron: 8 + d }),
    relic: d => ({ str: 28, heal: 18, flail: 14, halberd: 14, javelin: 8, mail: 9, brig: 8, leather: 7, haste: 12 + d, iron: 12 + d }),
  },
  pick(rng, tab) { const ks = Object.keys(tab).filter(k => tab[k] > 0 && (!ARMOURS.includes(k) || this.armourOK(k))); let t = rng() * ks.reduce((s, k) => s + tab[k], 0); for (const k of ks) if ((t -= tab[k]) < 0) return k; return ks[0]; },
  // the books there are (thorns and chains only once src/books.js can cast them)
  books() { return typeof Books !== 'undefined' && Books.use ? ['beam', 'weight', 'thorns', 'chains'] : ['beam', 'weight']; },
  roll(rng, tier, depth) {
    if (rng() < this.bookChance(tier, depth)) { const B = this.books(); return B[Math.floor(rng() * B.length)]; }
    return this.pick(rng, this.TABLE[tier](depth));
  },
  // what a chest holds: one thing, or two from a reliquary (the second always a draught)
  contents(rng, tier, depth) { const a = [this.roll(rng, tier, depth)]; if (tier === 'relic') a.push(rng() < 0.55 ? 'heal' : 'str'); return a; },
  // the coins in a chest, by its kind and the depth
  chestCoins(tier, depth, rng) { const [a, b] = { wood: [3, 7], iron: [8, 15], relic: [18, 30] }[tier] || [3, 6]; return Math.round((a + rng() * (b - a)) * (1 + 0.15 * (Math.max(1, depth) - 1))); },
  // opened: a weapon he has (or a book he has) becomes something else, something he can carry if there is such a thing
  settle(ch) {
    const r = Gen.rng('open/' + ch.id + '/' + (ch.seed || 0));
    ch.out = ch.kinds.map(k => {
      if (this.canTake(k) || Items.isDraught(k)) return { kind: k };
      if (k === 'javelin' && !this.canTake(k)) { const alt = ['heal', 'str', 'haste', 'iron'].filter(q => this.canTake(q)); return { kind: alt.length ? r.pick(alt) : 'heal' }; }
      const alt = ['str', 'heal', 'haste', 'iron', 'javelin', 'flail', 'halberd'].filter(q => q !== k && this.canTake(q));
      return { kind: alt.length ? (alt.includes('str') && r() < 0.5 ? 'str' : r.pick(alt)) : 'heal' };
    });
  },
  open(ch) {
    if (!ch || ch.state !== 'shut') return;
    ch.state = 'opening'; ch.t = 0; ch.th = 0; this.settle(ch);
    this.opened = (this.opened || 0) + 1;
  },

  // ---- placing
  // a chest at (x, y): tier 'wood' | 'iron' | 'relic', kinds (default rolled), appear: rises out of the floor
  chest(A, x, y, tier, kinds, o = {}) {
    const F = this.fieldOf(A), S = LootArt.SPEC[tier], id = ++this.made;
    const ch = { id, x: Math.round(x), y: Math.round(y), tier, kinds: kinds || ['heal'], state: 'shut', t: 0, th: 0, glowK: 0, out: [], ph: (id * 0.77) % 3, seed: o.seed || 0, room: o.room || null,
      f: { x: Math.round(x), y: Math.round(y) - 8, r: tier === 'relic' ? 66 : 56, col: S.light, life: 0, max: 0.45 } };
    if (o.appear) ch.appear = 0;
    // it stands in the way, a little (a footprint like a crate's)
    const cells = []; for (let yy = ch.y - 5; yy <= ch.y + 1; yy++) for (let xx = ch.x - (S.wb >> 1); xx <= ch.x + (S.wb >> 1); xx++) { const i = yy * A.w + xx; if (xx >= 0 && yy >= 0 && xx < A.w && yy < A.h && !A.mask[i]) { A.mask[i] = 2; cells.push(i); } }
    ch.cells = cells; Game.navs = {};
    F.chests.push(ch); return ch;
  },
  // something lying on the floor; toss: thrown out from (x, y) in a little arc
  drop(A, x, y, kind, toss) {
    const F = this.fieldOf(A), ph = rr(0, 6);
    if (toss) { const a = rr(0, TAU), v = rr(20, 50); F.fly.push({ kind, x, y, z: 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: 120, ph }); }
    else F.drops.push({ x: Math.round(x), y: Math.round(y), kind, t: 1, ph });
  },
  // a broken barrel or crate: mostly nothing, sometimes a draught or javelins
  fromProp(x, y, kind) {
    if (!Game.arena || !(this.forced || this.onFloor())) return;
    const r = this.rng(), d = this.depth(), F = Gen.floor, q = F && Gen.roomAt(x, y);
    const k0 = q && F.spine ? this.early(this.along(q, F.spine)) : 1, roll = r() / Math.max(0.01, k0);      // (none at the start of a floor)
    const k = roll < 0.05 ? 'heal' : roll < 0.05 + (d >= 3 ? 0.03 : 0.01) ? 'str' : roll < 0.075 + (d >= 2 ? 0.015 : 0) ? (r() < 0.5 ? 'haste' : 'iron') : roll < 0.11 + (kind === 'crate' ? 0.03 : 0) ? 'javelin' : null;
    if (k) this.drop(Game.arena, x, y - 2, k, true);
    // and coins, more often than not something (a few, a few more deeper)
    if (r() < (kind === 'crate' ? 0.4 : 0.32)) Coins.drop(x, y - 2, Math.round((1 + r() * 3) * (1 + 0.1 * (d - 1))), { z: 6, spread: 0.6 });
  },
  // a bone pile turned over: bones rattle, dust, and in about half of them a few coins (more in the deeper floors)
  search(G, st) {
    st.searched = true; st.near = 0;
    const r = Gen.rng('pile/' + Math.round(st.x) + '/' + Math.round(st.y) + '/' + this.depth()), d = this.depth();
    FX.puff(st.px, st.y - 2, 7, 22, null, '#7a7064'); FX.puff(st.px, st.y - 6, 3, 14, -Math.PI / 2, '#a49a88');
    Knight.snd('bones', 1, () => { Audio2.play('rock', 1.5); Audio2.play('step', 1.3); });
    if (r() < 0.55) Coins.drop(st.px, st.y - 1, Math.round((2 + r() * 5) * (1 + 0.12 * (d - 1))), { z: 4, spread: 0.55 });
    else if (typeof UI !== 'undefined' && UI.toast && !this.pileHint) { this.pileHint = true; UI.toast('coin', 'NOTHING BUT BONES', 'OTHERS MAY HOLD MORE', true); }
  },
  onFloor() { const A = Game.arena; return !!(A && A.dun && A.dun.floor) || !!Game.run; },
  depth() { const A = Game.arena; return (Game.run && Game.run.depth) || (A && A.dun && A.dun.floor && A.dun.floor.depth) || 1; },
  rng() { const A = Game.arena, F = A && A.dun && A.dun.floor; if (!this._rng || this._rngFor !== A) { this._rngFor = A; this._rng = Gen.rng((F ? F.seed + '/' + F.depth : 'lab') + '/loot-drops'); } return this._rng; },

  // How far into the floor a room lies, 0 at the entry to 1 at the exit (a side room takes the place of the room it hangs
  // off), and what that does to the odds: nothing at all in the first stretch, half in the next, full from the middle on.
  // Loot is earned by going in, not handed out at the door.
  along(q, spine) {
    let i = spine.indexOf(q); if (i < 0 && q.next && q.next[0]) i = spine.indexOf(q.next[0]);
    return i < 0 ? 1 : i / Math.max(1, spine.length - 1);
  },
  early(t) { return t < 0.25 ? 0 : t < 0.5 ? 0.5 : 1; },
  // a whole floor: by chance per room (Gen.hooks.build)
  build(A, floor, rng0) {
    if (!floor || !floor.rooms) return;
    const depth = floor.depth || 1, rng = Gen.rng((floor.seed || 1) + '/' + depth + '/loot'), spine = floor.spine || floor.rooms;
    if (this.field && this.field.A !== A) this.field = null;
    let gatePast = false, n = 0; const cap = depth <= 1 ? 1 : depth <= 3 ? 2 : depth <= 6 ? 3 : 4;     // (one chest on the first floor, a few more deeper)
    const order = floor.rooms.filter(q => q.kind === 'vault').concat(spine, floor.rooms.filter(q => !spine.includes(q) && q.kind !== 'vault'));
    for (const q of order) {
      if (q.kind === 'gate') gatePast = true;
      const gp = gatePast || (q.kind === 'vault' && spine.indexOf(q.next && q.next[0]) > spine.findIndex(r => r.kind === 'gate'));
      const prev = spine[spine.indexOf(q) - 1], hard = prev && ['traps', 'crusher', 'chasm', 'fork'].includes(prev.kind);
      let p = { vault: 0.92, key: 0.22, entry: 0, exit: 0.14, boss: 0, gate: 0.1, landing: 0.12, traps: 0.06, crusher: 0.08, chasm: 0.1 }[q.kind];
      if (p === undefined) p = 0.13;
      if (hard) p += 0.3;
      if (gp && q.kind !== 'boss' && q.kind !== 'exit') p += 0.12;
      if (q.theme && q.theme.dark) p += 0.15;
      const far = this.along(q, spine); p *= q.kind === 'vault' && far >= 0.25 ? Math.max(0.5, this.early(far)) : this.early(far);
      const roll = rng(), bias = (q.kind === 'vault' ? 1 : 0) + (hard ? 0.5 : 0) + (gp ? 0.3 : 0);
      if (roll < p && n < cap) { const at = this.spot(A, q, rng); if (at) { const tier = this.tierAt(rng, depth, bias); this.chest(A, at.x, at.y, tier, this.contents(rng, tier, depth), { room: q, seed: floor.seed }); n++; } }
      // now and then something just lying on the floor
      const lie = rng();
      if (q.kind !== 'entry' && lie < 0.06 * this.early(far) && q.free && q.free.length > 2) {
        const f = q.free[q.free.length - 1 - (Math.floor(rng() * 2))], weapon = rng() < 0.08 + depth * 0.01;
        const k = weapon ? rng.pick(['flail', 'halberd', 'javelin']) : rng.pick(['heal', 'heal', 'javelin', depth >= 3 ? 'str' : 'heal', depth >= 2 ? 'haste' : 'heal', depth >= 2 ? 'iron' : 'heal']);
        if (f && !A.blocked(f.x, f.y, 6)) this.drop(A, f.x, f.y, k);
      }
    }
    try { this.onPiles(A, floor, spine); } catch (e) { console.warn('loot: no mail on the bones', e); }
  },
  // now and then a dead man's mail lies at the foot of a bone pile that wears a nasal helm, in the far half of a floor (its own
  // seed, so the rest of the floor's loot is as it was)
  onPiles(A, floor, spine) {
    if (typeof Props === 'undefined' || !Props.rooms || typeof PropArt === 'undefined') return;
    const depth = floor.depth || 1, rng = Gen.rng((floor.seed || 1) + '/' + depth + '/loot-mail');
    if (rng() > Math.min(0.5, 0.22 + 0.04 * depth)) return;                       // (most floors have none)
    const helmed = new Set(); for (const sh of [0, 1, 2]) for (const ex of ['helm', 'helm2']) for (const e of [false, true]) helmed.add(PropArt.pile(sh, ex, e));
    const cands = [];
    for (const PR of Props.rooms) {
      if (PR.A !== A || !PR.room || this.along(PR.room, spine) < 0.5) continue;
      for (const st of PR.stand) if (st.pile && helmed.has(st.s)) cands.push(st);
    }
    if (!cands.length) return;
    const st = rng.pick(cands), hx = st.x + (st.sx || 1) * 8, hy = st.y - 3;
    for (const [dx, dy] of [[0, 11], [(st.sx || 1) * 12, 4], [0, -11], [(st.sx || 1) * 14, -6]]) {
      const x = Math.round(hx + dx), y = Math.round(hy + dy);
      if (!A.blocked(x, y, 5) && !(A.pitNear && A.pitNear(x, y, 8))) { this.drop(A, x, y, 'mail'); this.pileMail = { x, y }; return; }
    }
  },
  // where in a room a chest stands: against the far wall if there's room there, else on open floor; clear of doors, props
  spot(A, q, rng) {
    const ok = (x, y) => !A.blocked(x, y, 13) && !A.blocked(x, y - 6, 12) && !(A.pitNear && A.pitNear(x, y, 14)) && !this.taken(x, y) && !(q.doors || []).some(d => Math.hypot(d.x - x, d.y - y) < 50) && !(q.avoid || []).some(a => x >= a[0] - 14 && x < a[2] + 14 && y >= a[1] - 14 && y < a[3] + 14);
    const wall = (q.wallN || []).filter(s => s.x1 - s.x0 >= 40);
    for (let k = 0; k < 8 && wall.length; k++) { const s = rng.pick(wall), x = Math.round(rng.range(s.x0 + 18, s.x1 - 18)), y = s.y + 16; if (ok(x, y)) return { x, y }; }
    for (const f of (q.free || []).slice().sort((a, b) => a.y - b.y).slice(0, 6)) if (ok(f.x, f.y)) return f;
    for (const f of q.free || []) if (ok(f.x, f.y)) return f;
    return null;
  },
  taken(x, y) {
    const F = this.field; if (F && F.chests.some(c => Math.hypot(c.x - x, c.y - y) < 40)) return true;
    if (typeof Props !== 'undefined' && Props.rooms) for (const R of Props.rooms) { for (const b of R.breaks || []) if (Math.hypot(b.x - x, b.y - y) < 24) return true; for (const s of R.stand || []) if (Math.hypot(s.x - x, s.y - y) < 22) return true; }
    return false;
  },
  // a cleared ambush gives up an iron chest; a fallen boss, a reliquary
  cleared(q) {
    if (!q || !Game.arena || !(q.kind === 'ambush' || q.kind === 'boss')) return;
    const depth = q.depth || this.depth(), rng = Gen.rng('cleared/' + q.id + '/' + depth), tier = q.kind === 'boss' ? 'relic' : rng() < 0.25 ? 'relic' : 'iron';
    const at = q.kind === 'boss' ? { x: q.cx, y: q.cy + 30 } : this.spot(Game.arena, q, rng) || { x: q.cx, y: q.cy };
    const ch = this.chest(Game.arena, at.x, at.y, tier, this.contents(rng, tier, depth), { room: q, appear: true });
    FX.puff(ch.x, ch.y, 10, 40, null, '#5a5048'); Cam.shake(0.25); Audio2.play('slam', 0.6); Light.flash(ch.x, ch.y - 10, 70, LootArt.SPEC[tier].light, 0.6);
  },
  // big things now and then drop a draught when they die
  kill(G, e) {
    if (!(this.forced || this.onFloor()) || !e || e.tentacleEnd) return;
    const r = this.rng(), d = this.depth(), big = e.elite || e.brute || (typeof Brute !== 'undefined' && e instanceof Brute) || e.mass >= 2.5, sc = 1 + 0.12 * (d - 1);
    // coins: a boss leaves a pile, an elite or a big thing a handful, the rest now and then a few
    if (e.boss) Coins.drop(e.x, e.y, Math.round((40 + r() * 20) * sc), { z: 16 });
    else if (big ? r() < 0.75 : r() < 0.22) Coins.drop(e.x, e.y, Math.round((big ? 5 + r() * 6 : 1 + r() * 2.5) * sc), { z: 12, spread: 0.7 });
    if (!(e.boss || big)) return;
    const p = e.boss ? 1 : 0.1;
    if (r() < p) this.drop(G.arena, e.x, e.y, e.boss ? 'str' : r() < 0.6 ? 'heal' : r() < 0.5 ? 'str' : r() < 0.5 ? 'haste' : 'iron', true);
  },
};

// ------------------------------------------------------------------ wiring
{
  if (typeof Gen !== 'undefined' && Gen.hooks) {
    Gen.hooks.build.push((A, floor, rng) => { try { Loot.build(A, floor, rng); } catch (e) { console.warn('loot: floor left bare', e); } });
    Gen.hooks.clear.push(q => { try { Loot.cleared(q); } catch (e) { console.warn('loot', e); } });
  }
  const setup0 = Game.setup;
  Game.setup = function (o) { setup0.call(this, o); if (Loot.field && Loot.field.A !== this.arena) Loot.field = null; Loot.forced = false; Loot._rng = null; };
  const onKill0 = Game.onKill;
  Game.onKill = function (e, A) { const r = onKill0.call(this, e, A); try { Loot.kill(this, e); } catch (err) { console.warn(err); } return r; };
  // the field rides in the hazards list; a boss or a spell may clear that list: put it back
  const update0 = Game.update;
  Game.update = function (dt) { const F = Loot.field; if (F && F.A === this.arena && this.hazards && !this.hazards.includes(F)) this.hazards.push(F); return update0.call(this, dt); };
  // what he wears goes with him up the stair (game.js carries health and weapons), and through the lab's reset
  const trans0 = Game.transUpdate;
  Game.transUpdate = function (dt) {
    const P0 = this.player, arm = P0 && P0.armour, r = trans0.call(this, dt);
    if (this.player !== P0 && arm && arm !== 'plate' && this.player && this.player.wear) this.player.wear(arm, true);
    return r;
  };
  const sandbox0 = Game.sandbox;
  Game.sandbox = function () {
    const P0 = this.player, arm = this.lab && P0 && P0.armour, r = sandbox0.apply(this, arguments);
    if (arm && arm !== 'plate' && this.player !== P0 && this.player && this.player.wear) { this.player.wear(arm); this.player.hp = this.player.maxHp; }
    return r;
  };
  // on touch there is no E: standing at a chest, attack opens it (and doesn't swing)
  const kUpdate = Knight.prototype.update;
  Knight.prototype.update = function (dt, G) {
    const F = Loot.field;
    if (F && F.nearest && this.alive && Touch.on && this.state === 'move' && Input.buffered('attack') && Math.hypot(this.x - F.nearest.x, (this.y - F.nearest.y) * 1.3) < 24) { Input.consume('attack'); Loot.open(F.nearest); }
    return kUpdate.call(this, dt, G);
  };
}

// ------------------------------------------------------------------ the test
// loot: the pillar room of the fixed dungeon with a chest of each kind against the walls (a book in the iron one), a
// draught, a bundle of javelins and a halberd on the floor. He starts with nothing but the sword, presses 5 with no draught
// (the slot shudders), opens each chest, picks things up, and drinks.
TESTS.loot = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2600, seed: 41 }); this.showItems = true;
  this.label = 'TEST  loot'; this.sub = 'three chests (wood, iron, black), a book, floor pickups, an empty slot refused';
  const P = this.player, A = this.arena; Loot.forced = true;
  Items.slots = [null, null, null, null, null, null];
  P.has = { sword: true, flail: false, halberd: false, javelin: false }; P.spears = 0;
  Loot.chest(A, 448, 2414, 'wood', ['heal']);
  Loot.chest(A, 512, 2414, 'iron', ['beam']);
  Loot.chest(A, 632, 2414, 'relic', ['flail', 'str']);
  Loot.drop(A, 440, 2584, 'heal'); Loot.drop(A, 520, 2604, 'javelin'); Loot.drop(A, 320, 2520, 'halberd');
  const route = [[480, 2600, 'no5'], [472, 2430, 'E'], [536, 2430, 'E'], [530, 2520], [608, 2520], [610, 2432, 'E'], [620, 2520], [530, 2520], [520, 2604], [440, 2584], [440, 2520], [320, 2520], [480, 2520, 'drink']];
  let i = 0, wait = 0;
  const key = (c, on) => { if (on) { Input.keys.add(c); Input.pressed.add(c); } else Input.keys.delete(c); };
  this.scriptTick = t => {
    aimAt(P.x, P.y - 40);
    if (wait > 0) { wait -= DT; S.move = { x: 0, y: 0 }; return; }
    const r = route[i]; if (!r) { S.move = { x: 0, y: 0 }; return; }
    if (goTo(r[0], r[1], 3)) {
      if (r[2] === 'E') { key('KeyE', true); wait = 2.4; }
      else if (r[2] === 'no5') { key('Digit5', true); wait = 0.8; }
      else if (r[2] === 'drink') { key(Items.KEYS[Items.slotOf('str')] || 'Digit6', true); wait = 1.5; }
      else wait = 0.4;
      i++;
    } else { key('KeyE', false); for (const k of Items.KEYS) key(k, false); }
  };
};

// armour: the pillar room. He finds mail in an iron chest and puts it on (the plate he wore drops at his feet), fights a demon
// in it, rolls (the quicker recovery), drinks the strength draught (the rings tear and the red glows in the tears), then walks
// back over the plate and swaps back.
TESTS.armour = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2560, seed: 41 }); this.showItems = true;
  this.label = 'TEST  armour'; this.sub = 'mail from an iron chest, a demon, rolls, the strength draught tearing the rings, back into plate';
  const P = this.player, A = this.arena; Loot.forced = true; P.armourSeen = true;
  Loot.chest(A, 512, 2414, 'iron', ['mail']);
  let ph = 'chest', wait = 0, T = 0, e = null, rolls = 0;
  const key = (c, on) => { if (on) { Input.keys.add(c); Input.pressed.add(c); } else Input.keys.delete(c); };
  const G = this; this.armourLog = [];
  this.scriptTick = t => {
    T += DT; key('KeyE', false); key('Digit6', false);
    if (wait > 0) { wait -= DT; S.move = { x: 0, y: 0 }; return; }
    if (ph === 'chest') { aimAt(P.x, P.y - 40); if (goTo(512, 2434, 3)) { key('KeyE', true); wait = 2.8; ph = 'worn'; } return; }
    if (ph === 'worn') { G.armourLog.push(['worn', P.armour, P.maxHp, Math.round(P.hp)]); ph = 'step'; T = 0; return; }
    if (ph === 'step') { aimAt(P.x, P.y + 40); if (goTo(470, 2500, 3) || T > 3) { e = new Demon(470, 2560, { hp: 40 }); e.cd = 1.2; G.enemies.push(e); ph = 'fight'; T = 0; } return; }
    if (ph === 'fight') {
      if (e.dead || T > 9) { G.armourLog.push(['fight', e.dead]); ph = 'roll'; T = 0; return; }
      aimAt(e.x, e.y - 10); const d = Math.hypot(e.x - P.x, e.y - P.y);
      if (d > 26) goTo(e.x, e.y, 3); else S.move = { x: 0, y: 0 };
      if (d < 34 && Math.floor(T / 0.3) !== Math.floor((T - DT) / 0.3)) press('attack');
      return;
    }
    if (ph === 'roll') {
      const dirs = [[1, 0], [-1, 0.3], [0, -1], [-0.6, 0.8]];
      if (rolls >= dirs.length) { ph = 'drink'; T = 0; return; }
      S.move = { x: dirs[rolls][0], y: dirs[rolls][1] };
      if (T > 0.45) { press('roll'); rolls++; T = 0; }
      return;
    }
    if (ph === 'drink') { S.move = { x: 0, y: 0 }; aimAt(P.x, P.y + 40); key('Digit6', true); wait = 4.5; ph = 'torn'; return; }
    if (ph === 'torn') { G.armourLog.push(['torn', Math.round(P.crackK * 100) / 100]); ph = 'back'; T = 0; return; }
    if (ph === 'back') {
      const d = Loot.field && Loot.field.drops.find(q => q.kind === 'plate');
      if (P.armour === 'plate') { G.armourLog.push(['back', P.armour, P.maxHp, Math.round(P.hp)]); ph = 'done'; return; }
      if (d) { aimAt(d.x, d.y); goTo(d.x, d.y, 2); } else S.move = { x: 0, y: 0 };
      return;
    }
    S.move = { x: 0, y: 0 }; aimAt(P.x, P.y + 40);
  };
};
