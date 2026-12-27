// FEEL — the shopkeeper and his stall, in a run's safe room (room kind 'shop', from src/gen.js) or in the lab (K).
//   * the keeper: a lean trader in a worn leather jerkin under a hooded travel cloak, his face lost in the hood's shadow. His sheet
//     is rendered like the knight's, on the knight's skeleton and in his painter (source/make_knight.py, KNIGHT_ARMOUR=keeper, run by
//     source/make_keeper.py): idle with a coin flipped, talk, beckon, a nod, a flinch, a nervous glance. He stands in the room's
//     nook behind its counter and turns to the knight.
//   * the stall: a low trestle table along the counter on a worn rug, his wares in a row down it (the loot icons: draughts, books,
//     weapons laid on it, armour hung on a little stand), each with a small price tag on the knight's side. The table is drawn in
//     2 px rows sorted with the bodies, so the knight can pass behind, before and beside it. The ware he stands at gets a warm rim.
//   * buying: at the table's open side, level with a ware, a card at the top of the screen names it, says what it does and what it
//     costs; E buys (on touch, attack). Coins come off `Coins`; things go through `Loot.take` (draughts, books, weapons, armour,
//     javelins) or are services that change him for the rest of the run (whetstone, gambeson, bellows lung, mending).
//   * talk: a bubble by his hood (kept off the knight, the table, the card and the HUD), typed out a letter at a time with a soft
//     murmur, the line picked by what is happening (arrival, a later visit, browsing, buying, too poor, leaving, struck, idle
//     mutters, uneasy lines deeper down), never the same line twice running. Strike him and he flinches, remembers it, and his
//     prices go up by a quarter. He can't be killed.
// Hooks: Gen.hooks.build opens a stall in every 'shop' room; Props.hitBy and Props.at are wrapped so blows and javelins find
// him. The HUD part (bubble, card) is drawn by Shop.hud, called from src/menu.js's HUD wrapper. Tests: shop, shop2.
'use strict';

const Shop = {
  // ---------------------------------------------------------------- what he sells
  // base prices at depth 1 (they rise 7% a floor); kind: 'loot' things go through Loot.take, 'svc' are services
  WARES: {
    heal: { kind: 'loot', base: 24, name: 'HEALING DRAUGHT', desc: 'MENDS 45 HEALTH. CARRY THREE.' },
    str: { kind: 'loot', base: 34, name: 'STRENGTH DRAUGHT', desc: 'TWELVE SECONDS OF HARDER BLOWS.' },
    haste: { kind: 'loot', base: 30, name: 'HASTE DRAUGHT', desc: 'QUICKER FEET, QUICKER BREATH.' },
    iron: { kind: 'loot', base: 34, name: 'IRON SKIN DRAUGHT', desc: 'BLOWS RING OFF HIM FOR A WHILE.' },
    javelin: { kind: 'loot', base: 20, name: 'A BUNDLE OF JAVELINS', desc: 'THREE TO THROW.' },
    flail: { kind: 'loot', base: 58, name: 'THE FLAIL', desc: 'A BALL ON A CHAIN. SLOW, CRUSHING.' },
    halberd: { kind: 'loot', base: 66, name: 'THE HALBERD', desc: 'LONG REACH, A SPLITTING CHOP.' },
    sword: { kind: 'loot', base: 48, name: 'THE SWORD', desc: 'QUICK CUTS, A SWEEPING ARC.' },
    mail: { kind: 'loot', base: 78, name: 'MAIL AND A NASAL HELM', desc: 'LIGHTER: QUICKER ROLLS, LESS HEALTH.' },
    plate: { kind: 'loot', base: 92, name: 'THE PLATE HARNESS', desc: 'HEAVIER: MORE HEALTH, SLOWER ROLLS.' },
    brig: { kind: 'loot', base: 88, name: 'BRIGANDINE AND KETTLE HAT', desc: 'A GUARD THAT EATS THE FIRST HIT IN A ROOM.' },
    leather: { kind: 'loot', base: 70, name: 'LEATHERS AND A HOOD', desc: 'QUIET FEET. CRUEL FROM BEHIND.' },
    beam: { kind: 'loot', base: 130, name: 'THE BOOK OF THE BEAM', desc: 'A BURNING BEAM WHERE HE AIMS.' },
    weight: { kind: 'loot', base: 130, name: 'THE BOOK OF WEIGHT', desc: 'A WELL THAT DRAGS THEM IN, THEN CRUSHES.' },
    thorns: { kind: 'loot', base: 130, name: 'THE BOOK OF THORNS', desc: 'THORNS BURST FROM THE GROUND.' },
    chains: { kind: 'loot', base: 130, name: 'THE BOOK OF CHAINS', desc: 'CHAINS THAT BIND WHAT THEY CATCH.' },
    whet: { kind: 'svc', base: 62, name: 'WHETSTONE', desc: '+12% DAMAGE FOR THE REST OF THE RUN.' },
    gambeson: { kind: 'svc', base: 52, name: 'THICK GAMBESON', desc: '+15 MAXIMUM HEALTH FOR THE RUN.' },
    bellows: { kind: 'svc', base: 46, name: 'BELLOWS LUNG', desc: '+20 MAXIMUM STAMINA FOR THE RUN.' },
    mend: { kind: 'svc', base: 26, name: 'MEND', desc: 'HE STITCHES YOU WHOLE. FULL HEALTH.' },
  },
  price(key, depth, markup = 1) { return Math.max(1, Math.round(this.WARES[key].base * (1 + 0.07 * (Math.max(1, depth) - 1)) * markup)); },
  // is a kind real in this build? (the newer draughts, books and armours come in with other files)
  known(k) {
    const W = this.WARES[k]; if (!W) return false;
    if (W.kind === 'svc') return true;
    if (['mail', 'plate', 'brig', 'leather'].includes(k)) return typeof Knight !== 'undefined' && Knight.ARMOUR && !!Knight.ARMOUR[k];
    return typeof LootInfo !== 'undefined' && !!LootInfo[k === 'javelin' ? 'bundle' : k] && !!LootInfo[k];
  },
  // 4-5 wares, random per shop, better deeper: a draught always, a service always, then from the rest
  stock(rng, depth, n) {
    const P = Game.player, out = [], has = k => out.includes(k);
    const add = k => { if (k && !has(k) && this.known(k)) out.push(k); };
    const pick = (arr, w) => { const a = arr.filter(k => this.known(k) && !has(k)); if (!a.length) return null; if (!w) return a[Math.floor(rng() * a.length)]; let t = rng() * a.reduce((s, k) => s + (w[k] || 1), 0); for (const k of a) if ((t -= (w[k] || 1)) < 0) return k; return a[0]; };
    add(pick(['heal', 'heal', 'str', 'haste', 'iron'].filter((k, i, A) => A.indexOf(k) === i), { heal: 4, str: 2, haste: 1.5, iron: 1.5 }));
    add(pick(['whet', 'gambeson', 'bellows', 'mend']));
    const carry = (P && P.carry) || ['sword'], arm = (P && P.armour) || 'plate';
    const weapons = ['flail', 'halberd', 'sword'].filter(k => !carry.includes(k));
    const armours = ['mail', 'brig', 'leather', 'plate'].filter(k => k !== arm);
    const books = ['beam', 'weight', 'thorns', 'chains'].filter(k => !(typeof Items !== 'undefined' && Items.books && Items.books[k]));
    let guard = 0;
    while (out.length < n && guard++ < 40) {
      const r = rng();
      if (r < 0.2) add(pick(['heal', 'str', 'haste', 'iron']));
      else if (r < 0.36) add(carry.includes('javelin') || depth > 1 || rng() < 0.6 ? 'javelin' : null);
      else if (r < 0.56) add(pick(weapons));
      else if (r < 0.72) add(pick(armours));
      else if (r < 0.72 + Math.min(0.12, 0.03 + 0.01 * depth)) add(pick(books));
      else add(pick(['whet', 'gambeson', 'bellows', 'mend']));
    }
    return out;
  },
  // the run's lasting upgrades (bought services): { dmg, hp, st }. In the lab they live here.
  lab: { dmg: 0, hp: 0, st: 0 },
  up() { const R = Game.run; if (!R) return this.lab; return R.up || (R.up = { dmg: 0, hp: 0, st: 0 }); },

  // ---------------------------------------------------------------- what he says
  LINES: {
    arrive: ['Ah, welcome! I didn\'t expect a knight in this terrible underground!'],
    again: ['You again. Still breathing, I see.', 'Back so soon? The dark must be treating you gently.', 'Ah. The knight. I\'d half wagered you\'d be bones by now.',
      'Still in one piece. Mostly. Come, look.'],
    browse: ['Look all you like. Looking\'s free. Nothing else is.', 'Take your time. Time\'s the one thing down here that\'s cheap.',
      'Mind your fingers on that. Sharp, or cursed. Possibly both.', 'All honest goods. Honestly come by... near enough.'],
    buy: ['A fine choice. It\'ll serve you better than it served its last owner.', 'Sold. Don\'t ask where it came from.',
      'Done. A pleasure, doing business with the living.', 'Yours. No returns. Its last owner can\'t vouch for it either.'],
    poor: ['Coin first, sir knight. The dark doesn\'t do credit.', 'Short, are we? The deep has coin enough. Go and fetch some.',
      'I don\'t trade on promises. Promises don\'t keep long down here.'],
    full: ['You\'ve no room for it. I won\'t sell a man what he can\'t carry.', 'Your belt\'s full, sir knight. Use something first.'],
    whole: ['You\'re whole. Save your coin for when you\'re not.'],
    leave: ['Mind the deep. It minds you.', 'Go careful. I\'d hate to lose a customer.', 'If you meet my last supplier, don\'t mention my name.'],
    hit1: ['...I\'ll remember that.'],
    hit: ['Strike me again and the prices will be the least of it.', 'Steady! I\'m the only friend you\'ve got down here.', 'Have a care. I bruise, and I bill for it.'],
    mutter: ['Hear that? No. Nor did I. Good.', 'Something scratches at the walls. Every night. If it is night.', 'Coin\'s heavy down here. Funny. Lighter up top.',
      'Don\'t mind me. Just counting. Always counting.'],
    deep: ['This far down even the rats have gone quiet.', 'You\'ve come deep. Deeper than the last one did.', 'The stone sweats here. I don\'t like it when the stone sweats.'],
    rot: ['The rot\'s in the walls now. It breathes, if you listen.', 'Don\'t touch the black stuff. I watched it eat a man\'s boot. Then the man.',
      'I\'ll not stay much longer. The rot\'s started looking at me.'],
    soldout: ['Cleaned me out. I\'ll have to go and find... more stock.'],
    // about a ware, when he lingers over it
    whet: ['A whetstone. Keep your edge and you might keep your head.'], gambeson: ['Quilted thick. Turns a claw, mostly.'],
    bellows: ['For the lungs. Run further, scream longer.'], mend: ['I\'ve a needle and some gut. I\'ll stitch you whole.'],
    book: ['Don\'t read it aloud. Not in here.'], armour: ['It fit its last owner well. Right up to the end.'],
    weapon: ['Still sharp. The fellow before you never got the chance.'],
  },
  recent: [],
  // a line from a pool, never one of the last few said
  line(pool) {
    const L = this.LINES[pool] || this.LINES.mutter, fresh = L.filter(s => !this.recent.includes(s)), s = (fresh.length ? fresh : L)[Math.floor(rnd() * (fresh.length ? fresh : L).length)];
    this.recent.push(s); if (this.recent.length > 8) this.recent.shift();
    return s;
  },
  // the first greeting is said once a run (once a session in the lab)
  met() { const R = Game.run; return R ? !!R.shopMet : !!this.labMet; },
  setMet() { if (Game.run) Game.run.shopMet = true; else this.labMet = true; },

  // ---------------------------------------------------------------- art (built on first use, in the props' house style)
  art: {},
  keeper() {
    if (this.art.k !== undefined) return this.art.k;
    const j = Pack.J('npc/keeper/keeper_sheet.json'), img = j && Pack.I('npc/keeper/' + j.image);
    if (!j || !img) return (this.art.k = null);
    const A = {}; for (const k in j.animations) A[k] = new Anim(j.animations[k]);
    return (this.art.k = { json: j, sheet: new Sheet(img, j.frame.w, j.frame.h, j.feet.x, j.feet.y), shadow: new Sheet(Pack.I('npc/keeper/' + j.shadow), j.frame.w, j.frame.h, j.feet.x, j.feet.y), anim: A, top: j.top || 34 });
  },
  // the lantern: iron cap and frame, amber glass, a flame with a white-hot heart (three flickers)
  lantern(f) {
    return PropArt.get('shopLantern' + f, () => {
      const P = { k: '#0a070c', 1: '#26262e', 2: '#4a4c58', 3: '#7e8292', 4: '#a4a8b6', a: '#a8642a', A: '#d08a3a', y: '#f4c45a', w: '#fff2c8' };
      const flame = [['.yy.', 'ywwy', 'yway', '.yy.'], ['..y.', '.yw.', 'yway', '.yy.'], ['.y..', '.wy.', 'ywwy', '.yy.']][f];
      const rows = ['...44...', '...33...', '..2332..', '.234432.', '.111111.', '.1aAAa1.', '.1aAAa1.', '.1aAAa1.', '.1aaaa1.', '.111111.', '..2332..', '...22...'];
      const R = rows.map(r => r.split(''));
      flame.forEach((r, j) => { for (let i = 0; i < 4; i++) if (r[i] !== '.') R[5 + j][2 + i] = r[i]; });
      return PropArt.text(R.map(r => r.join('')), P, 4, 0);
    });
  },
  // the post he hangs it from: a pole with an iron arm and a hook; side: +1 the arm reaches right, -1 left
  post(side) {
    return PropArt.get('shopPost' + side, () => PropArt.draw(12, 40, side > 0 ? 2 : 9, 39, put => {
      const x = side > 0 ? 2 : 9, W_ = PropArt.WOOD, I = PropArt.IRON;
      for (let y = 4; y < 40; y++) { put(x - 1, y, W_.B); put(x, y, y % 9 === 3 ? W_.C : W_.A); put(x + 1, y, W_.C); }
      put(x - 1, 39, W_.C); put(x + 2, 39, W_.C); put(x - 2, 39, W_.d);
      for (let k = 0; k <= 7; k++) { const xx = x + side * k; put(xx, 4, I.J); put(xx, 5, I.I); }
      put(x, 3, I.K); put(x + side * 7, 6, I.I); put(x + side * 7, 7, I.J);
    }));
  },
  // a crate of stock with a sack and a bottle on it
  crate() {
    return PropArt.get('shopCrate', () => {
      const P = PropArt.CRATEP, w = 18, th = 5, h = 19;
      return PropArt.layers(w, h + 7, 9, h + 6, [put => {
        for (let y = 0; y < th; y++) for (let x = 0; x < w; x++) put(x, y + 7, x % 6 === 5 ? P.top[2] : y === 0 || x === 0 ? P.top[0] : P.top[1]);
        for (let x = 0; x < w; x++) put(x, th + 7, x < w - 2 ? P.frame[0] : P.frame[1]);
        for (let y = th + 1; y < h; y++) for (let x = 0; x < w; x++) {
          const fr = x < 2 || x >= w - 2 || y < th + 3 || y >= h - 2;
          put(x, y + 7, fr ? (x >= w - 2 ? P.frame[2] : x < 1 || y === th + 1 ? P.frame[0] : P.frame[1]) : (y - th) % 3 === 2 ? P.front[2] : P.front[x < w / 2 ? 0 : 1]);
        }
      }, put => {                                                             // a grain sack slumped on the lid
        const S = ['#b8a27a', '#94805c', '#6e5c42'];
        for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const u = (x - 4) / 4.5, v = (y - 5) / 4.2; if (u * u + v * v > 1) continue; put(x + 2, y + 2, u + v < -0.5 ? S[0] : u + v < 0.6 ? S[1] : S[2]); }
        put(6, 1, S[2]); put(6, 2, S[1]); put(5, 2, S[2]);
      }, put => {                                                             // a dark bottle
        const B = ['#4a6a5a', '#2c4038', '#1a2622'];
        for (let y = 3; y < 11; y++) for (let x = 0; x < 4; x++) put(x + 12, y, x === 0 ? B[0] : x < 3 ? B[1] : B[2]);
        put(13, 1, B[1]); put(13, 2, B[1]); put(14, 1, B[2]); put(14, 2, B[2]); put(13, 0, '#8a6034'); put(12, 4, '#9ac0a8');
      }]);
    });
  },
  INK: '#0c0a10',
  // the trestle table, l long (north-south) and w across, its top 7 px up: three worn planks running its length, lit from the upper
  // left; along the keeper's half a runner of dark wool with a stitched edge, its end hanging over the table's south end; under the
  // south end its thickness and the trestle's legs and stretcher. Canvas rows: the outline, the top (l rows), the end face (7 rows).
  table(w, l, dir) {
    return PropArt.get('shopTable' + w + 'x' + l + (dir > 0 ? 'e' : 'w'), () => {
      const D = ['#1a120e', '#2a1d16', '#3a281c', '#4a3424', '#58402c', '#6a4e36'], H = TABLE.H;
      const C = ['#1a1820', '#24222c', '#2e2c38', '#3a3846'], ST = '#6e6048';
      const rx0 = dir > 0 ? 3 : w - 21, rx1 = rx0 + 18;                                          // the runner, under the wares
      return PropArt.draw(w, l + H, 0, 0, put => {
        for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) {
          const pl = Math.floor(x / 8), sx = x % 8;                                                  // planks across, 8 px each, a seam
          let c = sx === 7 && x < w - 1 ? D[1] : x === 0 ? D[5] : x === w - 1 ? D[2] : y === 0 ? D[5] : y === l - 1 ? D[3] : D[4];
          if (c === D[4] && ((x * 13 + y * 7 + pl * 5) % 37 === 0 || (y + pl * 11) % 23 === 0 && sx > 1 && sx < 6)) c = D[3];   // grain
          if (c === D[4] && sx === 1 && (y + pl * 9) % 17 < 6) c = D[5];                             // the worn, lit edge of each plank
          if (x >= rx0 && x < rx1) {                                                                  // the runner
            const ex = x === rx0 || x === rx1 - 1, st = (x === rx0 + 1 || x === rx1 - 2) && y % 2 === 0;
            c = ex ? C[0] : st ? ST : x === rx0 + 2 ? C[3] : x >= rx1 - 3 ? C[1] : C[2];
            if (!ex && !st && (x * 5 + y * 3) % 29 === 0) c = C[1];
          }
          put(x, y, c);
        }
        for (let y = l; y < l + 2; y++) for (let x = 0; x < w; x++) put(x, y, y === l ? D[2] : D[1]);   // the top's thickness, end on
        for (let x = rx0; x < rx1; x++) for (let y = l; y < l + 4; y++) put(x, y, x === rx0 || x === rx1 - 1 ? C[0] : y === l + 3 ? (x % 2 ? C[0] : C[1]) : C[1]);   // the runner's end, hanging
        for (const lx of [2, w - 4]) for (let y = l + 2; y < l + H; y++) { put(lx, y, D[2]); put(lx + 1, y, D[0]); }   // the trestle's legs
        for (let x = 4; x < w - 4; x++) if (x < rx0 || x >= rx1) put(x, l + 4, D[0]);                  // its stretcher, in the dark under
      });
    });
  },
  // a worn rug: a dark madder field inside a darker border, a running stitch round it, a row of faded lozenges down its middle, worn
  // patches, its corners frayed off and a fringe at each end (w x h, the fringe inside that)
  rug(w, h) {
    return PropArt.get('shopRug' + w + 'x' + h, () => {
      const F = ['#2a1a1c', '#382224', '#432a2a', '#4e3230'], B = ['#1e1418', '#281a1e'], P = ['#5e4230', '#6e5038'], ST = '#7a6448', FR = ['#5a4c3c', '#3e3428'];
      return PropArt.draw(w, h, 0, 0, put => {
        const y0 = 3, y1 = h - 3, cx = Math.floor(w / 2);
        for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
          if ((x === 0 || x === w - 1) && (y === y0 || y === y1 - 1)) continue;                       // the corners worn round
          const bx = Math.min(x, w - 1 - x), byy = Math.min(y - y0, y1 - 1 - y), b = Math.min(bx, byy);
          let c = b < 3 ? (b === 0 ? B[0] : B[1]) : F[2];
          if (b === 3 && (x + y) % 2 === 0) c = ST;                                                    // the running stitch
          if (b >= 4) {
            const ly = (y - y0 - 6) % 14, ax = Math.abs(x - cx), ay = Math.abs(ly - 6);                // lozenges down the middle
            if (y > y0 + 5 && y < y1 - 6 && ax + ay === 5) c = P[0];
            else if (y > y0 + 5 && y < y1 - 6 && ax + ay === 1) c = P[1];
            else if (b === 4) c = F[1];
            else if ((x * 7 + y * 13) % 41 === 0 || (x * 3 + y * 5) % 53 < 2) c = F[3];                // the nap, here and there
            if (((x - 9) * (x - 9)) / 30 + ((y - h * 0.62) * (y - h * 0.62)) / 60 < 1 && c === F[2]) c = F[1];   // worn thin where feet go
          }
          put(x, y, c);
        }
        for (const [ya, yb] of [[0, y0], [y1, h]]) for (let x = 2; x < w - 2; x += 2) for (let y = ya; y < yb; y++) if (!((x * 5) % 7 === 0 && y === (ya ? yb - 1 : ya))) put(x, y, y === (ya ? yb - 1 : ya) ? FR[1] : FR[0]);   // the fringe
      }, false);
    });
  },
  // where a ware lay, after it is sold: the runner a shade darker, unfaded
  lay(c, w, by, dir) { c.fillStyle = 'rgba(14,8,12,0.35)'; c.fillRect(w.x - 4, by - 3, 9, 3); c.fillRect(w.x - 3, by - 4, 7, 1); },
  // a little stand for armour: a post and a crossbar, the armour hung on it
  stand(c, x, by) {
    const R = (col, a, b, ww, hh) => { c.fillStyle = col; c.fillRect(a, b, ww, hh); };
    R(this.INK, x - 4, by - 1, 9, 2); R('#5e3c22', x - 3, by - 1, 7, 1);
    R(this.INK, x - 1, by - 15, 3, 15); R('#7a5030', x, by - 15, 1, 15);
  },
  // the warm rim round the ware he is at: its silhouette, a pixel out all round
  rim(s) {
    return s._rim || (s._rim = (() => {
      const g = makeCanvas(s.cv.width + 2, s.cv.height + 2), x = g.getContext('2d');
      for (const [i, j] of [[0, 1], [2, 1], [1, 0], [1, 2]]) x.drawImage(s.cv, i, j);
      x.globalCompositeOperation = 'source-in'; x.fillStyle = '#f2d890'; x.fillRect(0, 0, g.width, g.height);
      return g;
    })());
  },
  // figures 3 x 5, for the tags
  DIG: { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001011001111', 4: '101101111001001', 5: '111100111001111',
    6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111' },
  digits(c, s, x, y, col) {
    c.fillStyle = col;
    for (let i = 0; i < s.length; i++) { const g = this.DIG[s[i]]; if (!g) continue; for (let k = 0; k < 15; k++) if (g[k] === '1') c.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1); }
  },
  // a coin, for tags and panels (5 x 5)
  coin(c, x, y) {
    const R = (col, a, b, w, h) => { c.fillStyle = col; c.fillRect(x + a, y + b, w, h); };
    R('#2a1c0c', 1, 0, 3, 5); R('#2a1c0c', 0, 1, 5, 3); R('#c08a2a', 1, 1, 3, 3); R('#f0cc60', 1, 1, 2, 1); R('#f0cc60', 1, 2, 1, 1); R('#8a5e1c', 3, 3, 1, 1);
  },
  // the services' icons, drawn like the loot icons (about 14 px)
  svcIcon(k) {
    return PropArt.get('shopSvc' + k, () => {
      const P = { k: '#0a070c', 1: '#27222e', 2: '#4a4c58', 3: '#7e8292', 4: '#a4a8b6', 5: '#dbe2ea', h: '#3c2416', H: '#6e4526', I: '#9a6a3a', J: '#c08a54',
        r: '#8d1318', R: '#d02c34', S: '#f0584c', u: '#6f6558', v: '#aaa08a', w: '#e9dfc4', g: '#c79f4e', G: '#f2dc9a', b: '#5a3a1e', B: '#8a6034' };
      const rows = {
        whet: ['.........5..', '........54..', '.......54...', '......54....', '..44444443..', '.4333333332.', '43333333322.', '3222222221..', '.111111111..'],
        gambeson: ['...vv..vv...', '..vwvvvvwv..', '.vwvuvvuvwv.', 'vwvvvvvvvvvu', 'vvuvvuvvuvvu', '.vvvvvvvvvu.', '.vuvvuvvuvu.', '.vvvvvvvvvu.', '.vuvvuvvuvu.', '.vvvvvvvvuu.', '..uuuuuuuu..'],
        bellows: ['.....33.....', '.....22.....', '....IJJI....', '...IJJJJH...', '..IJIJJIJH..', '..HIHIIHIH..', '.IJIJJIJJIH.', '.HHHHHHHHHH.', '..hhhhhhhh..', '...bb..bb...', '...bb..bb...'],
        mend: ['.........4..', '........4...', '.......3....', '..RRR.3RR...', '.RSSRR3SRR..', '.RSRRRRRrr..', '..RRRRRRr...', '...RRRRr....', '....RRr.....', '.....r......'],
      }[k];
      const s = PropArt.text(rows, P, 6, rows.length - 1); s.ax = Math.floor(s.w / 2); s.ay = s.h - 1; return s;
    });
  },
  icon(key) {
    if (this.WARES[key] && this.WARES[key].kind === 'svc') return this.svcIcon(key);
    if (typeof LootArt === 'undefined') return null;
    try { return LootArt.icon(key === 'javelin' ? 'bundle' : key); } catch (e) { return null; }
  },

  // ---------------------------------------------------------------- opening a stall
  stalls() { return (Game.hazards || []).filter(h => h instanceof Stall); },
  open(G, o) { const s = new Stall(G, o); G.hazards.push(s); return s; },
  // a 'shop' room of a generated floor: the rooms file says where he stands and where his wares go (q.shop, q.wares); if
  // it doesn't, they're put by the west wall
  fromRoom(G, q, rng, depth) {
    const sp = q.shop || { x: q.x0 + 30, y: Math.round((q.y0 + 48 + q.y1) / 2), side: 'W' };
    const dir = sp.side === 'E' ? -1 : 1;
    let wares = (q.wares || []).map(w => ({ x: w.x, y: w.y }));
    if (wares.length < 3) { wares = []; for (let i = 0; i < 4; i++) wares.push({ x: sp.x + dir * 34, y: sp.y - 27 + i * 18 }); }
    const st = this.open(G, { x: sp.x, y: sp.y, side: sp.side || 'W', wares, depth, rng, room: q, counter: sp.counter || null });
    q.wares = st.wares.map((w, i) => { const [x, y] = st.standAt(i); return { x, y: y - 6 }; });     // (where he stands to buy each: Gen.audit asks for these)
    return st;
  },
  // the lab (K): a stall beside the knight, facing him, and a purse to spend
  labSpawn(G) {
    for (const s of this.stalls()) { s.gone = true; s.clear(G); }
    G.hazards = G.hazards.filter(h => !(h instanceof Stall));
    const P = G.player, A = G.arena;
    let best = null;
    for (const dx of [96, -96, 120, -120, 80, -80]) for (const dy of [-30, 0, 30]) {
      const x = Math.round(P.x + dx), y = Math.round(P.y + dy), side = dx > 0 ? 'E' : 'W', dir = dx > 0 ? -1 : 1;
      let ok = true;
      for (let yy = -42; yy <= 42 && ok; yy += 6) for (let xx = -22; xx <= 70 && ok; xx += 6) if (A.blocked(x + dir * xx, y + yy, 2) || (A.pitNear && A.pitNear(x + dir * xx, y + yy, 2))) ok = false;
      if (ok) { best = { x, y, side, dir }; break; }
      if (best) break;
    }
    if (!best) best = { x: Math.round(P.x + 96), y: Math.round(P.y), side: 'E', dir: -1 };
    const wares = [{}, {}, {}, {}];
    if (Coins.n < 150) Coins.add(150 - Coins.n);
    const s = this.open(G, { x: best.x, y: best.y, side: best.side, wares, depth: (Game.level && Game.level.depth) || 1, rng: Gen.rng('lab-shop/' + Math.floor(rnd() * 1e6)), lab: true });
    FX.puff(s.x, s.y, 8, 26, null, '#5a5048'); Light.flash(s.x, s.y - 20, 60, '255,200,120', 0.3);
    return s;
  },

  // ---------------------------------------------------------------- the HUD: his speech, the ware's panel
  hud(G, c) {
    if (!G.arena) return;
    for (const s of this.stalls()) if (s.A === G.arena) s.hud(G, c);
  },
  // the panel's frame, the toasts' iron plate
  plate(c, x, y, w, h, gold) {
    const L = UI.PAL, R = (col, a, b, ww, hh) => { c.fillStyle = col; c.fillRect(a, b, ww, hh); };
    R(L.k, x + 2, y, w - 4, h); R(L.k, x, y + 2, w, h - 4); R(L.k, x + 1, y + 1, w - 2, h - 2);
    R(L[2], x + 2, y + 1, w - 4, h - 2); R(L[2], x + 1, y + 2, w - 2, h - 4); R(L[3], x + 2, y + 1, w - 4, 1); R(L[1], x + 2, y + h - 2, w - 4, 1);
    R(L.k, x + 3, y + 3, w - 6, h - 6); R(L[0], x + 4, y + 4, w - 8, h - 8); R('#0e0b12', x + 4, y + 4, w - 8, 1);
    if (gold) { R(L.c, x + 2, y + 1, 4, 1); R(L.c, x + 1, y + 2, 1, 4); R(L.d, x + 2, y + 2, 1, 1); R(L.c, x + w - 6, y + h - 2, 4, 1); R(L.c, x + w - 2, y + h - 6, 1, 4); }
  },
  // split a line into rows no wider than w (Tiny5 at 8 px)
  wrap(s, w) {
    const o = { font: 'tiny', size: 8 }, out = []; let cur = '';
    for (const word of s.split(' ')) { const t = cur ? cur + ' ' + word : word; if (cur && UI.width(t, o) > w) { out.push(cur); cur = word; } else cur = t; }
    if (cur) out.push(cur); return out;
  },
};

// ------------------------------------------------------------------ the stall: the keeper, his table of wares, and (in the lab) his crate and lantern
// Layout (all in world pixels). The keeper stands in the room's nook behind its counter (or, in the lab, behind his table); before
// the counter, toward the room, a low trestle table runs along it with his wares in a row down its length, each with a small paper
// price tag on the knight's side. The table is solid; the knight shops from its open side, and walks round its ends.
// Depth: the table is drawn in 2 px rows, each sorted at the ground y it stands on (its south end face at its south edge), so the
// knight passing behind it (north), before it (south) or beside it is cut by exactly the rows in front of him. Each ware is sorted
// at its own foot on the table top, after the rows under it; its tag lies north of its foot, so no later row covers it.
const TABLE = { W: 32, H: 7, PITCH: 14 };                           // width across, height of its top, the spacing of the wares
class Stall {
  // o: { x, y (where he stands), side 'W' | 'E' (the wall at his back), wares: [{x, y}] (how many), depth, rng, room?, counter?, lab? }
  constructor(G, o) {
    this.A = G.arena; this.ground = true; this.y = o.y; this.x = o.x; this.side = o.side; this.dir = o.side === 'E' ? -1 : 1;
    this.room = o.room || null; this.lab = !!o.lab; this.depth = o.depth || 1; this.markup = 1; this.struckN = 0;
    this.face = this.dir > 0 ? 0 : Math.PI; this.row = rowOf(this.face); this.anim = 'idle'; this.at = rr(0, 2); this.hitT = 9;
    const keys = Shop.stock(o.rng || rnd, this.depth, Math.min(5, Math.max(3, (o.wares || []).length || 4)));
    const n = keys.length, d = this.dir, TL = n * TABLE.PITCH + 8;
    // the table: against the room's counter if there is one (its keeper's side 3 px off the counter), else just before him
    const C = o.counter || null; this.counter = C;
    const near = C ? (d > 0 ? C.x1 + 3 : C.x0 - 3) : this.x + d * 12;
    const ty0 = Math.round((C ? (C.y0 + C.y1) / 2 : this.y - 4) - TL / 2);
    this.T = { x0: d > 0 ? near : near - TABLE.W, x1: d > 0 ? near + TABLE.W : near, y0: ty0, y1: ty0 + TL, H: TABLE.H, n };
    const T = this.T;
    // the wares down its length, toward his side of it; a tag on the knight's side of each
    this.wares = keys.map((key, i) => ({ key, x: d > 0 ? T.x0 + 10 : T.x1 - 10, y: T.y0 + 12 + i * TABLE.PITCH, sold: false, flash: 0, seen: false, ph: i * 1.7 }));
    // the lantern on its post beside him, the crate at his back (the lab: a room has its own lantern, shelves and counter)
    this.own = !C;
    this.lx = this.x + d * 2; this.ly = T.y0 - 5; this.cx = this.x - d * 9; this.cy = this.y - 13;
    if (C && o.room && o.room.nook) { const N = o.room.nook; this.cx = d > 0 ? N.x0 + 11 : N.x1 - 11; this.cy = N.y0 + 64; }
    this.light = this.own ? { x: this.lx + d * 7, y: this.ly - 30, r: 96, ph: rr(0, 6), shop: true } : null;
    if (this.light) this.A.lights.push(this.light);
    const A = this.A; this.blocks = [];
    const bl = (x0, y0, x1, y1) => { const r = [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)]; if (r[2] <= r[0] || r[3] <= r[1]) return; this.blocks.push(r); A.blockRect(r[0], r[1], r[2], r[3], 2); };
    // solid: the table (to the counter, so no sliver of floor is left between them, and a hair proud on the open side), him, his things
    bl(C ? Math.min(T.x0, C.x1) - (d > 0 ? 0 : 0) : T.x0 - 1, T.y0 - 1, C ? Math.max(T.x1, C.x0) + 0 : T.x1 + 1, T.y1 + 1);
    if (d > 0) bl(T.x1, T.y0, T.x1 + 2, T.y1); else bl(T.x0 - 2, T.y0, T.x0, T.y1);
    if (C && d > 0) bl(C.x1, T.y0, T.x0, T.y1); if (C && d < 0) bl(T.x1, T.y0, C.x0, T.y1);
    bl(this.x - 6, this.y - 5, this.x + 6, this.y + 2); bl(this.cx - 9, this.cy - 6, this.cx + 9, this.cy + 1);
    if (this.own) bl(this.lx - 2, this.ly - 3, this.lx + 2, this.ly + 1);
    G.navs = {};
    this.say = null; this.quiet = 1.5; this.inside = false; this.visitT = 0; this.muttT = rr(14, 22); this.glanceT = rr(6, 11);
    this.sel = null; this.selT = 0; this.tagT = 0; this.bought = 0; this.hl = 0;
  }
  get kp() { return Shop.keeper(); }
  // taken down (the lab's K again): his light out, his footprint walkable again
  clear(G) {
    if (this.cleared) return; this.cleared = true;
    if (this.light) { const i = this.A.lights.indexOf(this.light); if (i >= 0) this.A.lights.splice(i, 1); }
    const M = this.A.mask, w = this.A.w;
    for (const [x0, y0, x1, y1] of this.blocks) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (M[y * w + x] === 2) M[y * w + x] = 0;
    if (G) G.navs = {};
  }
  // the rug the table stands on, the knight's side of it to stand on: in a shop room, over the room's own (traps.js paints one there)
  rugRect() {
    const T = this.T, d = this.dir, N = this.room && this.room.nook;
    if (N && this.counter) { const fx = d > 0 ? N.x1 + 4 : N.x0 - 64; return { x0: fx - 2, y0: N.y0 + 41, x1: fx + 62, y1: N.y1 + 17 }; }
    return d > 0 ? { x0: T.x0 - 4, y0: T.y0 - 8, x1: T.x1 + 30, y1: T.y1 + 10 } : { x0: T.x0 - 30, y0: T.y0 - 8, x1: T.x1 + 4, y1: T.y1 + 10 };
  }
  priceOf(w) { return Shop.price(w.key, this.depth, this.markup); }
  // where the knight stands to buy ware i: at the table's open side, level with it
  standAt(i) { const w = this.wares[i], T = this.T; return [this.dir > 0 ? T.x1 + 10 : T.x0 - 10, w.y + 3]; }
  // ---- speech
  speak(pool, anim) {
    const s = typeof pool === 'string' && Shop.LINES[pool] ? Shop.line(pool) : pool;
    this.say = { text: s, rows: Shop.wrap(s, 118), n: 0, acc: 0, t: 0, hold: 2.2 + s.length * 0.035, blip: 0 };
    this.quiet = 0; this.muttT = rr(16, 26);
    if (anim) this.play(anim);
  }
  play(a) { this.anim = a; this.at = 0; }
  murmur(ch) {
    if (!Audio2.ctx || !Audio2.tone) return;
    const k = ch.toLowerCase().charCodeAt(0) % 7;
    try { Audio2.tone({ dur: 0.055, f0: 150 + k * 9, f1: 118 + k * 5, type: 'triangle', vol: 0.05, a: 0.006, verb: 0.12 }); } catch (e) {}
  }
  // ---- buying
  buy(G, w) {
    const P = G.player, W = Shop.WARES[w.key], cost = this.priceOf(w);
    if (!Coins.can(cost)) { Audio2.play('refuse'); w.flash = -0.5; this.speak('poor', 'glance'); return false; }
    let ok = false;
    if (W.kind === 'svc') {
      const U = Shop.up();
      if (w.key === 'mend') { if (P.hp >= P.maxHp - 0.5) { Audio2.play('refuse'); this.speak('whole'); return false; } P.hp = P.maxHp; ok = true; }
      else if (w.key === 'whet') { U.dmg = (U.dmg || 0) + 0.12; ok = true; }
      else if (w.key === 'gambeson') { U.hp = (U.hp || 0) + 15; P.maxHp += 15; P.hp += 15; ok = true; }
      else if (w.key === 'bellows') { U.st = (U.st || 0) + 20; P.maxSt = (P.maxSt || 100) + 20; P.st = P.maxSt; ok = true; }
      if (ok && typeof UI !== 'undefined' && UI.toast) UI.toast('svc:' + w.key, W.name, W.desc);
      if (ok) { Audio2.play('pickup', 0.9); FX.ring(P.x, P.y - 12, 3, 20, 0.35, '#f2dc9a'); Light.flash(P.x, P.y - 12, 40, '255,220,160', 0.2); }
    } else {
      try { ok = typeof Loot !== 'undefined' ? Loot.take(G, w.key, 'shop') : false; } catch (e) { console.warn('shop', e); ok = false; }
    }
    if (!ok) { Audio2.play('refuse'); w.flash = -0.5; this.speak('full', 'glance'); return false; }
    Coins.spend(cost); w.sold = true; this.bought++;
    Audio2.play('keys', 1.1); for (let i = 0; i < 5; i++) FX.sparks.push({ x: w.x + rr(-3, 3), y: w.y - this.T.H - 6, vx: rr(-30, 30), vy: rr(-60, -20), life: 0.35, col: '#f2cc60' });
    if (this.wares.every(q => q.sold)) this.speak('soldout', 'nod'); else this.speak('buy', 'nod');
    return true;
  }
  // ---- struck by the knight: he flinches, remembers it, and his prices go up by a quarter (once)
  struck(G, dir) {
    if (this.hitT < 0.5) return;
    this.hitT = 0; this.struckN++; this.play('flinch');
    FX.puff(this.x, this.y - 14, 4, 24, dir, '#6a5a4a'); Audio2.play('step', 0.7); Audio2.play('refuse', 0.8); Cam.shake(0.15);
    if (this.markup === 1) { this.markup = 1.25; for (const w of this.wares) w.flash = -0.8; this.speak('hit1'); this.say.hold += 1; }
    else this.speak('hit');
  }
  // the ware he is at: within reach of the table's open side, level with it (from the ends, the end ware)
  pick(P) {
    const T = this.T, d = this.dir, edge = d > 0 ? T.x1 : T.x0, out = (P.x - edge) * d;
    if (out < -2 || out > 26 || P.y < T.y0 - 16 || P.y > T.y1 + 20) return null;
    let sel = null, bd = 1e9;
    for (const w of this.wares) { if (w.sold) continue; const dd = Math.abs(P.y - 3 - w.y); if (dd < bd) { bd = dd; sel = w; } }
    return bd <= 11 ? sel : null;
  }
  // ---- each step
  update(dt, G) {
    if (this.gone || G.arena !== this.A) { if (this.gone) this.clear(G); return false; }
    const P = G.player, KP = this.kp;
    this.at += dt; this.hitT += dt; this.quiet += dt; this.tagT += dt;
    for (const w of this.wares) w.flash = w.flash < 0 ? Math.min(0, w.flash + dt) : Math.max(0, w.flash - dt);
    // the animation: one-shots go back to talking (while he talks) or to idle
    if (KP && this.anim !== 'idle' && this.anim !== 'talk') { const A = KP.anim[this.anim]; if (A && this.at >= A.total) this.play(this.say && this.say.n < this.say.text.length ? 'talk' : 'idle'); }
    if (this.anim === 'talk' && (!this.say || this.say.n >= this.say.text.length)) this.play('idle');
    // he turns to the knight, never to the wall at his back, and not too eagerly
    if (P && P.alive) {
      let a = Math.atan2(P.y - this.y, P.x - this.x), base = this.dir > 0 ? 0 : Math.PI;
      const off = clamp(angDiff(base, a), -1.95, 1.95); a = base + off;
      if (this.anim !== 'glance' && this.anim !== 'flinch') { this.face += clamp(angDiff(this.face, a), -4 * dt, 4 * dt); const r = rowOf(this.face); if (r !== this.row && Math.abs(angDiff(this.face, (90 - r * 45) * DEG)) < 0.32) this.row = r; }
    }
    // speech: typed out a letter at a time, a murmur every other letter, a beat at the stops
    const S = this.say;
    if (S) {
      S.t += dt;
      if (S.n < S.text.length) {
        S.acc += dt;
        for (;;) {
          const ch = S.text[S.n], wait = 1 / 34 + ('.!?'.includes(S.text[S.n - 1] || '') ? 0.2 : ',;'.includes(S.text[S.n - 1] || '') ? 0.1 : 0);
          if (S.acc < wait || S.n >= S.text.length) break;
          S.acc -= wait; S.n++;
          if (ch && /[a-z]/i.test(ch) && (S.blip++ % 2 === 0)) this.murmur(ch);
        }
        if (this.anim === 'idle') this.play('talk');
      } else if ((S.hold -= dt) <= 0) this.say = null;
    }
    if (!P) return true;
    // in his room or not: arriving, leaving
    const inside = this.room ? Gen.roomAt(P.x, P.y) === this.room : Math.hypot(P.x - this.x, P.y - this.y) < 150;
    if (inside && !this.inside && P.alive) {
      this.inside = true; this.visitT = 0;
      if (!this.greeted) { this.greeted = true; this.speak(Shop.met() ? 'again' : 'arrive', 'beckon'); Shop.setMet(); }
    } else if (!inside && this.inside) {
      this.inside = false;
      if (this.visitT > 2.5 && P.alive) this.speak('leave', 'nod');
    }
    if (this.inside) this.visitT += dt;
    // the ware he stands at
    const sel = P.alive ? this.pick(P) : null;
    if (sel !== this.sel) { this.sel = sel; this.selT = 0; if (sel) Audio2.play('ui', 0.6); }
    else this.selT += dt;
    this.hl = sel ? Math.min(1, this.hl + dt * 6) : Math.max(0, this.hl - dt * 6);
    if (sel && P.alive) {
      if (!sel.seen && this.selT > 1.1 && this.quiet > 4 && !this.say) {
        sel.seen = true;
        const k = sel.key, pool = Shop.LINES[k] ? k : ['beam', 'weight', 'thorns', 'chains'].includes(k) ? 'book' : ['mail', 'plate', 'brig', 'leather'].includes(k) ? 'armour' : ['flail', 'halberd', 'sword'].includes(k) ? 'weapon' : 'browse';
        if (rnd() < 0.75) this.speak(rnd() < 0.6 ? pool : 'browse');
      }
      if (Input.pressed.has('KeyE') && P.state !== 'roll') this.buy(G, sel);
    }
    // idle mutters, deeper down uneasy; a nervous look away now and then
    if (this.inside && !this.say && P.alive) {
      if ((this.muttT -= dt) <= 0) {
        const d = this.depth, pool = d >= 8 && rnd() < 0.6 ? 'rot' : d >= 5 && rnd() < 0.6 ? 'deep' : 'mutter';
        this.speak(pool, rnd() < 0.5 ? 'glance' : null);
      }
      if ((this.glanceT -= dt) <= 0 && this.anim === 'idle') { this.glanceT = rr(7, 13); this.play('glance'); }
    }
    return true;
  }
  // ---- drawing, on the ground: the table's shadow (light from the upper left: it falls to the right and down), his own
  draw(c) {
    const T = this.T, R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    const rg = this.rugRect(), rs = Shop.rug(rg.x1 - rg.x0, rg.y1 - rg.y0); c.drawImage(rs.cv, rg.x0 - 1, rg.y0 - 1);
    R('rgba(10,6,12,0.42)', T.x0 + 2, T.y0 + 2, T.x1 - T.x0, T.y1 - T.y0 + 1);
    R('rgba(10,6,12,0.3)', T.x0 + 1, T.y1 + 1, T.x1 - T.x0 + 2, 2);
    const KP = this.kp;
    if (KP) KP.shadow.draw(c, 0, 0, this.x, this.y);
    R('rgba(14,8,14,0.35)', this.cx - 8, this.cy - 1, 19, 3);
    if (this.own) { R('rgba(14,8,14,0.35)', this.lx - 3, this.ly - 1, 7, 2); if (typeof LootArt !== 'undefined') LootArt.pool(c, this.lx + this.dir * 7, this.ly + 10, 30, '#ffb060', 0.16); }
  }
  items(G, c, list) {
    const KP = this.kp, t = G.time, T = this.T;
    // the crate of stock at his back
    const cr = Shop.crate(); list.push([this.cy, () => c.drawImage(cr.cv, Math.round(this.cx) - cr.ax, Math.round(this.cy) - cr.ay)]);
    // (the lab) the post and the lantern swinging a little on its hook
    if (this.own) list.push([this.ly, () => {
      const po = Shop.post(this.dir); c.drawImage(po.cv, Math.round(this.lx) - po.ax, Math.round(this.ly) - po.ay);
      const hx = Math.round(this.lx + this.dir * 7), hy = Math.round(this.ly - 31), sw = Math.round(Math.sin(t * 1.3 + this.light.ph) * 0.6);
      c.fillStyle = '#26262e'; c.fillRect(hx, hy, 1, 3);
      const L = Shop.lantern(Math.floor(t * 9 + this.light.ph * 3) % 3); c.drawImage(L.cv, hx + sw - L.ax, hy + 3 - L.ay);
    }]);
    // the keeper
    if (KP) list.push([this.y, () => {
      const A = KP.anim[this.anim] || KP.anim.idle, col = A.col(this.at), fl = this.hitT < 0.08;
      KP.sheet.draw(c, col, this.row, this.x, this.y, fl ? { tint: '#e8d8c8' } : undefined);
    }]);
    // the table, in rows of 2 px, each at the ground y it stands on
    const tb = Shop.table(T.x1 - T.x0, T.y1 - T.y0, this.dir), ox = T.x0 - 1, oy = T.y0 - T.H - 1, top = T.y1 - T.y0;
    for (let r = 0; r < tb.h; r += 2) {
      const gy = Math.min(T.y0 + r - 1, T.y1) + (r - 1 >= top ? 0.4 : 0);
      list.push([gy, () => c.drawImage(tb.cv, 0, r, tb.w, 2, ox, oy + r, tb.w, 2)]);
    }
    // the wares on it, a hair over their row; the one he is at with a warm rim; a glint now and then
    for (const w of this.wares) {
      list.push([w.y + 0.2, () => {
        const by = w.y - T.H;
        if (w.sold) { Shop.lay(c, w, by, this.dir); return; }
        this.tag(c, w, by, w === this.sel);
        const s = Shop.icon(w.key); if (!s) return;
        const stand = ['mail', 'plate', 'brig', 'leather'].includes(w.key), ix = w.x - s.ax, iy = by - s.ay - (stand ? 3 : 0) + (w === this.sel && this.hl > 0.5 ? -1 : 0);
        if (stand) Shop.stand(c, w.x, by);
        if (w === this.sel && this.hl > 0) { const g = Shop.rim(s); c.globalAlpha = 0.85 * this.hl; c.drawImage(g, ix - 1, iy - 1); c.globalAlpha = 1; }
        c.drawImage(s.cv, ix, iy);
        const p = (t * 0.6 + w.ph) % 3.2; if (p < 0.2 && typeof LootArt !== 'undefined') LootArt.glint(c, ix + 3 + Math.round(w.ph * 3) % Math.max(1, s.w - 6), iy + 3, p < 0.1 ? 2 : 1);
      }]);
    }
  }
  // a small paper tag on the table's open edge, tied to its ware with a thread, every other one a little in: the price in tiny figures,
  // brighter for the ware he is at; it flashes red a moment when it can't be had or when he has raised it, and is inked red marked up
  tag(c, w, by, on) {
    const s = String(this.priceOf(w)), tw = s.length * 4 + 1, d = this.dir;
    const st = this.wares.indexOf(w) % 2 ? 2 : 0, x = d > 0 ? this.T.x1 - 3 - st - tw : this.T.x0 + 3 + st, y = by - 8 + (st ? 1 : 0);
    const R = (col, a, b, ww, hh) => { c.fillStyle = col; c.fillRect(a, b, ww, hh); };
    const red = w.flash < 0 && Math.floor(w.flash * 10) % 2 === 0;
    const sx = d > 0 ? x - 1 : x + tw;                                   // the thread back to the ware
    R('#3a2a22', Math.min(sx, w.x + d * 4), y + 3, Math.abs(sx - (w.x + d * 4)) + 1, 1);
    R(Shop.INK, x - 1, y - 1, tw + 2, 9);
    R(red ? '#a83a30' : on ? '#a08e6e' : '#7a6c56', x, y, tw, 7); R(red ? '#6e2420' : on ? '#7a6c56' : '#5a4e40', x, y + 6, tw, 1);
    R(red ? '#c85646' : on ? '#b8a684' : '#8c7e64', x, y, tw, 1);
    Shop.digits(c, s, x + 1, y + 1, red ? '#f4e0c0' : this.markup > 1 ? '#6e1812' : '#24180f');
  }
  // ---- the HUD: his speech in a bubble over his hood, kept off the knight; the ware he is at on a card at the top of the screen
  hud(G, c) {
    const L = UI.PAL, KP = this.kp, cx = Cam.fx, cy = Cam.fy, P = G.player;
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const knight = { x: Math.round(P.x - cx) - 12, y: Math.round(P.y - cy) - 40, w: 24, h: 44 };
    const T = this.T, table = { x: Math.round(T.x0 - cx), y: Math.round(T.y0 - T.H - 16 - cy), w: T.x1 - T.x0, h: T.y1 - T.y0 + T.H + 16 };
    const avoid = [knight, table, { x: 0, y: 0, w: 172, h: 58 }, { x: W - 64, y: 0, w: 64, h: 100 }, { x: 0, y: H - 46, w: W, h: 46 }];
    // the panel: name, what it does, the price against his purse
    const w = this.sel; let panel = null;
    if (w && P.alive) {
      const Wd = Shop.WARES[w.key], cost = this.priceOf(w), can = Coins.can(cost), K = { font: 'label', size: 8, col: L.w, track: 1 }, D = { font: 'tiny', size: 8, col: L.v };
      const keyTxt = Touch.on ? 'ATTACK TO BUY' : 'E TO BUY';
      const bw = Math.max(UI.width(Wd.name, K), UI.width(Wd.desc, D), UI.width(String(cost), K) + 90) + 36, bh = 40;
      const e = clamp(this.selT / 0.15, 0, 1), bx = Math.round(W / 2 - bw / 2), by = 6 - Math.round((1 - e) * 3);
      panel = { x: bx, y: by, w: bw, h: bh }; avoid.push(panel);
      c.globalAlpha = e;
      Shop.plate(c, bx, by, bw, bh, true);
      const s = Shop.icon(w.key); if (s) c.drawImage(s.cv, bx + 15 - s.ax, by + 24 - s.ay);
      UI.text(c, Wd.name, bx + 28, by + 13, K);
      UI.text(c, Wd.desc, bx + 28, by + 22, D);
      Shop.coin(c, bx + 28, by + 27);
      UI.text(c, String(cost), bx + 36, by + 32, { font: 'label', size: 8, col: can ? L.d : '#e55a48', outline: L.k });
      if (this.markup > 1) UI.text(c, 'MARKED UP', bx + 40 + UI.width(String(cost), { font: 'label', size: 8 }), by + 32, { font: 'tiny', size: 8, col: '#b9241f' });
      UI.text(c, can ? keyTxt : 'NOT ENOUGH COIN', bx + bw - 7, by + 32, { font: 'tiny', size: 8, align: 'right', col: can ? L.c : L.u });
      c.globalAlpha = 1;
    }
    const S = this.say;
    if (!S) return;
    const top = (KP ? KP.top : 34), sx = Math.round(this.x - cx), sy = Math.round(this.y - top - cy) - 4;
    const o = { font: 'tiny', size: 8, col: L.w };
    const wMax = Math.max(...S.rows.map(r => UI.width(r, o))), bw = wMax + 12, bh = S.rows.length * 9 + 7;
    // where it goes: over his hood if that is clear; else slid toward his wall, raised, or (last) below him; never off the screen
    const fit = (bx, by) => ({ x: clamp(bx, 3, W - bw - 3), y: clamp(by, 3, H - bh - 48), w: bw, h: bh });
    const base = sx - Math.round(bw / 2), away = -this.dir;
    const cands = [fit(base, sy - bh - 4), fit(base + away * Math.round(bw / 2 - 10), sy - bh - 4), fit(base + away * (bw - 18), sy - bh - 4),
      fit(base, knight.y - bh - 6), fit(base + away * Math.round(bw / 2 - 10), knight.y - bh - 6), fit(base, sy - bh - 26), fit(base, Math.round(this.y - cy) + 10)];
    const B = cands.find(q => !avoid.some(a => hit(q, a))) || cands.find(q => !hit(q, knight) && !(panel && hit(q, panel))) || cands[0];
    const bx = B.x, by = B.y;
    const a = Math.min(1, S.t / 0.12, S.n >= S.text.length ? clamp(S.hold / 0.35, 0, 1) : 1);
    c.globalAlpha = a;
    const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    R(L.k, bx + 1, by, bw - 2, bh); R(L.k, bx, by + 1, bw, bh - 2);
    R('#1e1820', bx + 1, by + 1, bw - 2, bh - 2); R('#2c2430', bx + 2, by + 1, bw - 4, 1); R('#130f16', bx + 2, by + bh - 2, bw - 4, 1);
    R(L.b, bx + 2, by + 2, 3, 1); R(L.b, bx + 2, by + 2, 1, 3);                                       // a gilt corner
    // the tail, toward his hood (down from above him, up from below him)
    const tx = clamp(sx, bx + 6, bx + bw - 7);
    if (by + bh <= sy + 2) {
      R(L.k, tx - 3, by + bh - 1, 7, 2); R('#1e1820', tx - 2, by + bh - 2, 5, 2); R(L.k, tx - 2, by + bh + 1, 5, 1); R('#1e1820', tx - 1, by + bh, 3, 1); R(L.k, tx - 1, by + bh + 2, 3, 1); R('#1e1820', tx, by + bh + 1, 1, 1); R(L.k, tx, by + bh + 3, 1, 1);
    } else if (by > sy + top) {
      R(L.k, tx - 3, by - 1, 7, 2); R('#1e1820', tx - 2, by, 5, 2); R(L.k, tx - 2, by - 2, 5, 1); R('#1e1820', tx - 1, by - 1, 3, 1); R(L.k, tx - 1, by - 3, 3, 1); R('#1e1820', tx, by - 2, 1, 1); R(L.k, tx, by - 4, 1, 1);
    }
    let left = S.n;
    S.rows.forEach((r, i) => {
      if (left <= 0) return;
      const part = r.slice(0, left); left -= r.length + 1;
      UI.text(c, part, bx + 6, by + 10 + i * 9, o);
    });
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ wiring
{
  // a stall in every shop room of a generated floor
  if (typeof Gen !== 'undefined' && Gen.hooks) Gen.hooks.build.push((A, F, rng) => {
    for (const q of F.rooms || []) if (q.kind === 'shop') { try { Shop.fromRoom(Game, q, rng, F.depth); } catch (e) { console.warn('shop: no stall', e); } }
  });
  // the services' pictures in the toasts
  if (typeof LootArt !== 'undefined') { const icon0 = LootArt.icon; LootArt.icon = function (kind) { return typeof kind === 'string' && kind.startsWith('svc:') ? Shop.svcIcon(kind.slice(4)) : icon0.call(this, kind); }; }
  // blows and rolls find him through the barrels' door; a javelin through the one for things in its flight
  if (typeof Props !== 'undefined') {
    const hitBy0 = Props.hitBy;
    Props.hitBy = function (G, test, dir) {
      let n = hitBy0.apply(this, arguments) || 0;
      for (const s of Shop.stalls()) if (!s.gone && test(s.x, s.y, 7)) { s.struck(G, dir); n++; }
      return n;
    };
    for (const k in hitBy0) Props.hitBy[k] = hitBy0[k];
    const at0 = Props.at;
    Props.at = function (G, x, y, z) {
      const r = at0.apply(this, arguments); if (r) return r;
      for (const s of Shop.stalls()) if (!s.gone && z < 30 && Math.abs(s.x - x) < 7 && Math.abs(s.y - y) < 6) return { room: { smash: (G2, b, dir) => s.struck(G2, dir) }, b: s };
      return null;
    };
  }
  // what he sold lasts the run: the whetstone in every blow, the gambeson through a change of armour, the lung on each floor
  const hit0 = Game.hitEnemy;
  Game.hitEnemy = function (p, e, A, cut, away) {
    const U = Shop.up(); if (p === this.player && U.dmg > 0 && A && A.dmg) A = Object.assign({}, A, { dmg: Math.round(A.dmg * (1 + U.dmg)) });
    return hit0.call(this, p, e, A, cut, away);
  };
  const wear0 = Knight.prototype.wear;
  Knight.prototype.wear = function (kind, keep) { const r = wear0.call(this, kind, keep); const U = Shop.up(); if (r !== false && U.hp > 0) { this.maxHp += U.hp; if (!keep) this.hp = Math.min(this.maxHp, this.hp + U.hp); } return r; };
  const setup0 = Game.setup;
  Game.setup = function (o) {
    const r = setup0.call(this, o), U = Shop.up(), P = this.player;
    if (!this.run) Shop.lab = { dmg: 0, hp: 0, st: 0 };
    else if (P && U) { if (U.st > 0) { P.maxSt = (P.maxSt || 100) + U.st; P.st = P.maxSt; } if (U.hp > 0) { P.maxHp += U.hp; P.hp = P.maxHp; } }
    return r;
  };
  // the lab: K opens a stall beside him
  const keys0 = Game.sandboxKeys;
  Game.sandboxKeys = function () { const r = keys0.call(this); if (this.lab && Input.pressed.has('KeyK') && this.arena) Shop.labSpawn(this); return r; };
  // on touch there is no E: standing at a ware, attack buys it (and doesn't swing)
  const kUpdate = Knight.prototype.update;
  Knight.prototype.update = function (dt, G) {
    if (this.alive && Touch.on && this.state === 'move' && Input.buffered('attack')) for (const s of Shop.stalls()) if (s.sel) { Input.consume('attack'); s.buy(G, s.sel); break; }
    return kUpdate.call(this, dt, G);
  };
}

// ------------------------------------------------------------------ the tests
// shop: the pillar room of the fixed dungeon with a stall against its east side and 60 coins. He walks in (the greeting),
// lingers over a ware (the panel; a word about it), buys the cheapest thing he can (a nod), tries one he can't afford (the
// refusal), goes round the table's end and strikes the keeper (a flinch; the prices go up), and walks out (a farewell).
TESTS.shop = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2610, seed: 41 }); this.showItems = true;
  this.label = 'TEST  shop'; this.sub = 'the keeper: greeting, the ware panel, a purchase, too poor, struck (prices up), farewell';
  const P = this.player; Shop.labMet = false; Shop.recent = [];
  Coins.n = 60;
  const st = Shop.open(this, { x: 652, y: 2494, side: 'E', depth: 2, rng: Gen.rng('shoptest'), wares: [{}, {}, {}, {}], lab: true });
  st.wares[0].key = 'heal'; st.wares[1].key = 'whet'; st.wares[2].key = 'halberd'; st.wares[3].key = 'mend';
  P.hp = 60;
  const G = this; G.shopLog = [];
  const key = (c, on) => { if (on) { Input.keys.add(c); Input.pressed.add(c); } else Input.keys.delete(c); };
  let ph = 0, T = 0;
  const at_ = i => st.standAt(i), Tb = st.T;
  this.scriptTick = t => {
    T += DT; key('KeyE', false);
    const go = (x, y) => goTo(x, y, 2);
    if (ph === 0) { aimAt(st.x, st.y); if (go(540, 2556) && T > 1.5) { ph = 0.5; T = 0; } return; }
    if (ph === 0.5) { aimAt(st.x, st.y); if (go(Tb.x0 - 14, Tb.y1 + 6) && T > 4.5) { ph = 1; T = 0; } return; }      // in: the greeting
    if (ph === 1) { aimAt(st.x, st.y); if (go(...at_(1)) && T > 3.4) { ph = 2; T = 0; } return; }                   // at the whetstone (the panel, a word)
    if (ph === 2) { aimAt(st.x, st.y); if (go(...at_(0)) && T > 1.4) { key('KeyE', true); G.shopLog.push(['heal', Coins.n]); ph = 3; T = 0; } return; }   // buys a draught
    if (ph === 3) { aimAt(st.x, st.y); if (go(...at_(2)) && T > 3.6) { key('KeyE', true); G.shopLog.push(['halberd?', Coins.n]); ph = 4; T = 0; } return; }  // the halberd: too dear
    if (ph === 4) { aimAt(st.x, st.y); if (T > 3.4 && go(Tb.x0 - 12, Tb.y1 + 12)) { ph = 4.3; T = 0; } return; }   // round the table's south end
    if (ph === 4.3) { aimAt(st.x, st.y); if (go(st.x, Tb.y1 + 12)) { ph = 4.6; T = 0; } return; }
    if (ph === 4.6) { aimAt(st.x, st.y); go(st.x - 2, st.y + 12); if (T > 0.8) { press('attack'); ph = 5; T = 0; } return; }   // strikes him
    if (ph === 5) { aimAt(st.x, st.y); S.move = { x: 0, y: 0 }; if (T > 3.6) { G.shopLog.push(['markup', st.markup, Coins.n]); ph = 6; T = 0; } return; }
    if (ph === 6) { aimAt(480, 2700); if (go(Tb.x0 - 12, Tb.y1 + 12)) ph = 6.5; return; }
    if (ph === 6.5) { aimAt(480, 2700); if (go(540, 2556)) ph = 7; return; }
    if (ph === 7) { aimAt(480, 2700); go(480, 2700); return; }                                                     // out: the farewell
  };
};
// shop2: a real shop room (a floor built with one, depth 3) and the knight walked all round the stall: in along the room, up the
// table's open side past every ware (the rim, the panel), round its north end and back along behind it as far as the counter lets
// him, round the south end, and out; then the same close in front and behind the keeper's nook. For the depth sorting, the speech
// bubble and the panel: G.shopTour logs where he went and what was selected.
TESTS.shop2 = function ({ S, aimAt, goTo }) {
  const f = Gen.tourSeed('shop', 3); this.level = null; this.enterFloor(3, f.seed); this.player.invuln = true;
  const R = Gen.floor.rooms[f.id], P = this.player, st = Shop.stalls().find(s => s.room === R);
  this.enemies = this.enemies.filter(e => e.room !== R); R.enemies.length = 0;
  const sd = R.doors.find(d => d.dir === 's'); P.x = P._px = sd.x; P.y = P._py = sd.y - 14; Cam.snap(P.x, P.y - 14);
  this.label = 'TEST  shop2'; this.sub = 'round the stall on every side: the table, the wares, the keeper, the bubble and the panel';
  Coins.n = 40; Shop.labMet = false; Shop.recent = [];
  const T = st.T, d = st.dir, open = d > 0 ? T.x1 + 9 : T.x0 - 9, far = d > 0 ? T.x1 + 40 : T.x0 - 40;
  const pts = [[far, T.y1 + 26], [open, T.y1 + 10]];
  for (let i = st.wares.length - 1; i >= 0; i--) pts.push(st.standAt(i));
  pts.push([open, T.y0 - 10], [(T.x0 + T.x1) / 2, T.y0 - 8], [d > 0 ? T.x0 + 4 : T.x1 - 4, T.y0 - 8], [open, T.y0 - 10], [open + d * 6, (T.y0 + T.y1) / 2],
    [open, T.y1 + 8], [(T.x0 + T.x1) / 2, T.y1 + 8], [d > 0 ? T.x0 + 2 : T.x1 - 2, T.y1 + 9], [far, T.y1 + 14], [sd.x, sd.y - 20]);
  const G = this; G.shopTour = []; let i = 0, wait = 0;
  this.scriptTick = t => {
    aimAt(st.x, st.y);
    if (i >= pts.length) { S.move = { x: 0, y: 0 }; return; }
    if (wait > 0) { wait -= DT; S.move = { x: 0, y: 0 }; return; }
    if (goTo(pts[i][0], pts[i][1], 2)) { G.shopTour.push([i, Math.round(P.x), Math.round(P.y), st.sel ? st.sel.key : null]); i++; wait = 0.7; }
  };
};
