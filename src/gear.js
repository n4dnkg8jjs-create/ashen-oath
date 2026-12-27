// FEEL — what the knight wears and carries (loaded after loot.js, coins.js and books.js; it wraps src/player.js and src/game.js,
// it doesn't edit them).
//   - The two lighter looks' rules: the brigandine's guard (the first blow in each room rings off it), the leather's quiet and its
//     blows from behind (double, with a dark slash).
//   - The sword put away: every sheet draws an empty scabbard on his left hip; while the sword is carried and not in his hand its hilt
//     stands in the scabbard's mouth (gear_per_frame in each sheet's JSON says where the mouth is on every frame).
//   - The other weapon on his back: the flail or the halberd slung across it, rendered by make_knight.py as a layer behind him and a
//     layer over him per facing (sprites/knight/back/), riding his chest point frame by frame. The javelins keep their bundle.
//   - The strength draught's cracks on the new looks: tears in the brigandine's cloth and rings and cracks in the kettle hat; split
//     leather and wool on the leather.
// Everything is composed into one frame-sized picture with him (as the javelin bundle is), so a hit flash, a blink, the outline
// through walls and the light all take it with him.
'use strict';

// ------------------------------------------------------------------ the looks
Knight.ARMOUR.brig = Object.assign({}, Knight.ARMOUR.brig, { maxHp: 90, run: 1, recover: 0.75, stam: 0.95, name: 'BRIGANDINE', guard: 1 });
Knight.ARMOUR.leather = Object.assign({}, Knight.ARMOUR.leather, { maxHp: 70, run: 1.1, recover: 0.35, stam: 0.8, name: 'LEATHER', stealth: 0.55, backstab: 2 });
if (typeof LootInfo !== 'undefined') {
  if (!LootInfo.brig) LootInfo.brig = { name: 'A BRIGANDINE AND A KETTLE HAT', hint: 'THE FIRST BLOW IN EACH ROOM RINGS OFF IT' };
  if (!LootInfo.leather) LootInfo.leather = { name: 'LEATHERS AND A HOOD', hint: 'QUIET AND QUICK: STRIKE THEM FROM BEHIND' };
}

const Gear = {
  REFILL: 20,                 // the lab (no rooms): the guard comes back after this long out of a fight
  BACK_ANGLE: 100 * DEG,      // a blow from more than this off the way the enemy faces is from behind
  // ---------------------------------------------------------------- the guard (brigandine)
  setLook(P, keep) {
    const A = Knight.ARMOUR[P.armour] || {};
    P.guardMax = A.guard || 0;
    if (!P.guardMax) P.guard = 0;
    else if (!keep || P.guard === undefined || P._guardLook !== P.armour) P.guard = P.guardMax;
    P._guardLook = P.armour;
    P.stealth = A.stealth || 0;
    P.quietT = 0;
  },
  refill(P, why) {
    if (!P || !P.guardMax || P.guard >= P.guardMax || !P.alive) return;
    P.guard = P.guardMax; P.guardFlash = 0.6;
    FX.ring(P.x, P.y - 14, 3, 12, 0.25, '#e8d2a0'); FX.spark(P.x - 4, P.y - 22, -Math.PI / 2, 4, 50, '#f4e0b0');
    Audio2.play('clang', 1.6);
  },
  // the blow rings off: sparks off the plates, a white-gold ring, a shove, no harm
  ring(G, P, ang) {
    P.guard--; P.quietT = 0; P.guardFlash = 0.5;
    P.iframes = Math.max(P.iframes || 0, 0.45);
    if (P.state === 'move' || P.state === 'hurt') { P.vx = Math.cos(ang) * 120; P.vy = Math.sin(ang) * 120; }
    const x = P.x - Math.cos(ang) * 4, y = P.y - 16;
    FX.spark(x, y, ang + Math.PI, 9, 190, '#fff2c8'); FX.spark(x, y, ang + Math.PI, 5, 120, '#ffc86a');
    FX.ring(x, y + 2, 2, 15, 0.2, '#ffe8b8');
    if (FX.glint) FX.glint(x, y, 3, 0.18);
    Light.flash(x, y, 40, '255,220,160', 0.12);
    G.hitstop = Math.max(G.hitstop || 0, 5); Cam.shake(0.25); Cam.kick(ang, 2);
    Audio2.play('clang', 1.3); Audio2.play('clang', 0.8);
  },
  // ---------------------------------------------------------------- the blow from behind (leather)
  backstab(P, e, A) {
    if (!P || P.armour !== 'leather' || !e || e.dead || !A || !(A.dmg > 0) || A.backstab) return A;
    if (!['sword', 'flail', 'halberd'].includes(A.weapon)) return A;               // (his blows: not a thrown javelin, not a book)
    if (!e.P || !e.P.sheet || e.P.sheet.rows !== 8 || typeof e.face !== 'number') return A;   // (only what has a front and a back)
    const to = Math.atan2(P.y - e.y, P.x - e.x);
    if (Math.abs(angDiff(e.face, to)) <= Gear.BACK_ANGLE) return A;
    Gear.slashFX(e, Math.atan2(e.y - P.y, e.x - P.x));
    return Object.assign({}, A, { dmg: A.dmg * (Knight.ARMOUR.leather.backstab || 2), backstab: true });
  },
  // a dark slash: an ink-black cut with a violet edge drawn across the body for a moment, black and wine sparks flung on
  slashFX(e, a) {
    const x0 = e.x, y0 = e.y - (e.hitZ || e.height * 0.5 || 14), ca = Math.cos(a + 0.9), sa = Math.sin(a + 0.9);
    FX.ghost(c => {
      for (let k = -9; k <= 9; k++) {
        const w = Math.round(2 - Math.abs(k) / 5), x = Math.round(x0 + ca * k), y = Math.round(y0 + sa * k * 0.8);
        c.fillStyle = '#5a2a6a'; c.fillRect(x - w - 1, y - 1, w * 2 + 3, 3);
        c.fillStyle = '#0c0610'; c.fillRect(x - w, y, w * 2 + 1, 1);
      }
    }, 0.16);
    FX.spark(x0, y0, a, 8, 170, '#2a0e22'); FX.spark(x0, y0, a, 5, 120, '#7a2a5a');
    Light.flash(x0, y0, 22, '90,40,110', 0.08);
  },
  // ---------------------------------------------------------------- what is drawn with him
  // the gear table of a sheet: Sheet -> { gear, cols } (cached; null for a sheet made before gear_per_frame)
  tab(S) {
    const M = Gear._tab || (Gear._tab = new Map());
    if (M.has(S)) return M.get(S);
    let r = null;
    for (const key of ['knight', 'knightMail', 'knightBrig', 'knightLeather']) {
      const K = Pack[key]; if (!K) continue;
      for (const w in K) if (K[w] && K[w].sheet === S && K[w].gear) { r = { gear: K[w].gear, cols: K[w].json.columns }; break; }
      if (r) break;
    }
    M.set(S, r); return r;
  },
  frameGear(S, col, row) {
    const T = Gear.tab(S); if (!T) return null;
    const nm = (T.cols[col] || '').split(' '); if (nm.length < 2) return null;
    return T.gear[ROWS[row] + '/' + nm[0] + (nm[1] - 1)] || null;
  },
  // what he has put away this frame: the carried weapons not in his hands (all of them while the book is out or his hands are empty)
  stowed(P) {
    const carry = P.carry || ['sword'], swinging = P.state === 'attack' || P.state === 'heavy';
    const empty = (P.bookOut && P.state === 'move') || (P.weapon === 'spear' && P.spears <= 0 && !swinging);
    const hand = empty ? null : (P.weapon === 'spear' ? 'javelin' : P.weapon);
    return carry.filter(k => k !== hand);
  },
  // the layers for his frame now: { g (the frame's gear row), hilt, back: [kinds] }, or null when there is nothing to add
  layers(P) {
    if (!Pack.ok) return null;
    const S = P.sheetNow(), g = Gear.frameGear(S, P.colNow(), P.row);
    if (!g) return null;
    const st = Gear.stowed(P), back = Pack.knightBack && Pack.knightBack.sheet[P.armour] ? st.filter(k => k === 'flail' || k === 'halberd') : [];
    return { S, g, hilt: st.includes('sword'), back: g[4] === null ? [] : back };
  },
  // the sword's hilt standing in the scabbard's mouth: the guard across the mouth, the grip wound in leather, the pommel; drawn in
  // the sword's own colours with the frames' ink outline, along the scabbard's line snapped to a clean pixel angle
  HILT: { gold: ['#744414', '#daa441', '#dbb46b', '#dfc593'], grip: ['#361c16', '#6e4430'], ink: '#100c16' },
  drawHilt(c, x0, y0, deg) {
    const a = Math.round(deg / 22.5) * 22.5 * DEG, ux = Math.sin(a), uy = -Math.cos(a), px = -uy, py = ux, H = Gear.HILT, pix = new Map();
    const put = (x, y, col) => pix.set(Math.round(x) + ',' + Math.round(y), [Math.round(x), Math.round(y), col]);
    const lit = px * -0.55 + py * -0.83 > 0 ? 1 : -1;                         // which side of the guard faces the light
    for (let k = 2; k <= 4; k++) put(x0 + ux * k, y0 + uy * k, k % 2 ? H.grip[1] : H.grip[0]);
    put(x0 + ux * 5, y0 + uy * 5, H.gold[2]); put(x0 + ux * 5.6 + px * 0.6 * lit, y0 + uy * 5.6 + py * 0.6 * lit, H.gold[3]);
    for (let k = -2; k <= 2; k++) put(x0 + ux * 1.2 + px * k, y0 + uy * 1.2 + py * k, k === 0 ? H.gold[3] : k * lit > 0 ? H.gold[2] : H.gold[1]);
    c.fillStyle = H.ink;
    for (const [x, y] of pix.values()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!pix.has((x + dx) + ',' + (y + dy))) c.fillRect(x + dx, y + dy, 1, 1);
    for (const [x, y, col] of pix.values()) { c.fillStyle = col; c.fillRect(x, y, 1, 1); }
  },
  // him, his bundle and his gear as one frame-sized picture (Knight.withBundle's work, with the layers under and over him)
  compose(S, col, row, B, bob, tint, crack, L, P) {
    const cv = Gear._cv || (Gear._cv = makeCanvas(S.fw, S.fh)), x = cv.getContext('2d');
    if (cv.width !== S.fw || cv.height !== S.fh) { cv.width = S.fw; cv.height = S.fh; }
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, S.fw, S.fh);
    const g = L && L.g, BK = Pack.knightBack, look = P && P.armour, bs = BK && BK.sheet[look];
    const back = (lay) => {
      if (!L || !bs) return;
      const anc = BK.json.anchor[look][ROWS[row]]; if (!anc) return;
      for (const k of L.back) { const ci = BK.json.columns.indexOf(k + '_' + lay); if (ci >= 0) x.drawImage(bs.img, ci * bs.fw, row * bs.fh, bs.fw, bs.fh, g[4] - anc[0], g[5] - anc[1], bs.fw, bs.fh); }
    };
    back('under');
    if (L && L.hilt && !g[3]) Gear.drawHilt(x, g[0], g[1], g[2]);
    const bx = B ? S.ax - B.ox + bob.dx : 0, by = B ? S.ay - B.oy + bob.dy : 0;
    if (B && !B.front) x.drawImage(B.cv, bx, by);
    x.drawImage(S.img, col * S.fw, S.oy + row * S.fh, S.fw, S.fh, 0, 0, S.fw, S.fh);
    if (crack) {
      if (look === 'brig' || look === 'leather') Gear.tears(x, S, col, row, crack.k, crack.bob, look);
      else (crack.mail ? Knight.drawTears : Knight.drawCracks)(x, S, col, row, crack.k, crack.bob);
    }
    if (B && B.front) x.drawImage(B.cv, bx, by);
    back('over');
    if (L && L.hilt && g[3]) Gear.drawHilt(x, g[0], g[1], g[2]);
    if (tint) { x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, S.fw, S.fh); x.globalCompositeOperation = 'source-over'; }
    return cv;
  },
  // ---------------------------------------------------------------- the strength draught on the new looks
  // The same idea as the plate's cracks and the mail's tears (src/player.js), on each look's own colours: a fixed pattern per facing
  // laid on his standing pose, drawn only on the material's pixels in the frame shown. The brigandine's cloth splits (rivets spring
  // out bright at the edges), the kettle hat cracks, its mail tears; the leather and the hood's wool split, pale fibres at the edges.
  SETS: {
    brig: [[9, 20, 20], [21, 44, 43], [32, 67, 65], [44, 90, 86], [58, 110, 102], [73, 128, 116], [27, 29, 34], [58, 63, 73], [90, 97, 113], [124, 132, 150], [149, 157, 169], [174, 181, 188],
      [25, 27, 31], [55, 58, 67], [85, 90, 102], [115, 122, 138], [141, 148, 158], [166, 172, 178]],
    leather: [[20, 10, 9], [44, 25, 20], [67, 40, 31], [90, 58, 42], [110, 75, 56], [129, 92, 71], [15, 17, 14], [33, 37, 30], [52, 57, 46], [71, 77, 62], [89, 95, 78], [106, 113, 95]],
  },
  EDGE: { brig: ['#e6c27a', '#b4bccb'], leather: ['#c4ac88', '#8e8268'] },
  set(look) { const C = Gear._sets || (Gear._sets = {}); return C[look] || (C[look] = new Set(Gear.SETS[look].map(([r, g, b]) => (r << 16) | (g << 8) | b))); },
  pattern(look, row) {
    const C = Gear._pat || (Gear._pat = {}), key = look + row; if (C[key]) return C[key];
    const K = look === 'brig' ? Pack.knightBrig : Pack.knightLeather, S = (K && K.book || Pack.knight.book).sheet;
    let sd = 7919 * (row + 3) + (look === 'brig' ? 31337 : 77711); const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    const m = Knight.armour(S, 0, row, Gear.set(look)), fw = S.fw, fh = S.fh, on = (x, y) => x >= 0 && y >= 0 && x < fw && y < fh && m[y * fw + x] === 1;
    const px = []; for (let i = 0; i < fw * fh; i++) if (m[i]) px.push([i % fw, (i / fw) | 0]);
    const out = [], seen = new Set(), put = (x, y, t, g) => { const k = x + ',' + y; if (seen.has(k)) return; seen.add(k); out.push({ x: x - S.ax, y: y - S.ay, t, g, i: out.length }); };
    if (!px.length) return (C[key] = out);
    const top = Math.min(...px.map(p => p[1])), bot = Math.max(...px.map(p => p[1])), H = bot - top;
    const pick = (y0, y1, side) => {
      const c = px.filter(p => p[1] >= y0 && p[1] <= y1 && !seen.has(p[0] + ',' + p[1])); if (!c.length) return null;
      if (side) { c.sort((a, b) => side * (b[0] - a[0])); return c[Math.min(c.length - 1, 2 + Math.floor(r() * 3))]; }
      return c[Math.floor(r() * c.length)];
    };
    const grow = (x, y, L, t0, dir) => {
      put(x, y, t0, true); let dx = dir;
      for (let i = 1; i <= L; i++) {
        const pref = (i + (r() < 0.3 ? 1 : 0)) % 2 ? [[0, 1], [dx, 0]] : [[dx, 0], [0, 1]];
        const opts = pref.concat([[-dx, 0]]).filter(([ax, ay]) => on(x + ax, y + ay) && !seen.has((x + ax) + ',' + (y + ay)));
        if (!opts.length) break;
        const [ax, ay] = opts[r() < 0.8 || opts.length === 1 ? 0 : 1]; x += ax; y += ay;
        put(x, y, t0 + i / L * 0.5, false);
        if (r() < 0.12) dx = -dx;
      }
    };
    const plan = [[top + 1, top + 4, 0, 6, 0, 1], [top + 2, top + 6, 0, 5, 0.2, -1], [top + Math.round(H * 0.35), top + Math.round(H * 0.5), -1, 5, 0.1, 1],
      [top + Math.round(H * 0.35), top + Math.round(H * 0.5), 1, 5, 0.3, -1], [top + Math.round(H * 0.5), top + Math.round(H * 0.68), -1, 5, 0.35, -1],
      [top + Math.round(H * 0.5), top + Math.round(H * 0.68), 1, 4, 0.25, 1], [top + Math.round(H * 0.4), top + Math.round(H * 0.6), 0, 5, 0.45, 1], [bot - 7, bot - 2, 0, 4, 0.55, -1]];
    for (const [y0, y1, side, L, t0, dir] of plan) { const p = pick(y0, y1, side); if (p) grow(p[0], p[1], L, t0, dir); }
    return (C[key] = out);
  },
  tears(c, S, col, row, k, bob, look) {
    const m = Knight.armour(S, col, row, Gear.set(look)), P = Gear.pattern(look, row), fw = S.fw, fh = S.fh, ox = S.ax + bob.dx, oy = S.ay + Math.round(bob.dy);
    const pulse = 0.5 + Math.sin(Game.time * 5) * 0.5, K = k * 1.15 - 0.05, on = (x, y) => x >= 0 && y >= 0 && x < fw && y < fh && m[y * fw + x], E = Gear.EDGE[look];
    const shown = new Set();
    for (const p of P) {
      if (p.t > K) continue;
      const x = ox + p.x, y = oy + p.y; if (!on(x, y)) continue;
      shown.add(x + y * fw);
      const ember = p.g || (p.i % 3 === 1 && k > 0.6);
      c.fillStyle = ember ? (p.g ? (pulse > 0.5 ? '#962818' : '#781e16') : '#4e1416') : '#0c080e'; c.fillRect(x, y, 1, 1);
    }
    for (const p of P) {                                                          // the torn edges catch the light
      if (p.t > K - 0.1 || p.i % 2) continue;
      const x = ox + p.x, y = oy + p.y; if (!shown.has(x + y * fw)) continue;
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
        const X = x + dx, Y = y + dy; if (!on(X, Y) || shown.has(X + Y * fw)) continue;
        c.fillStyle = E[(p.i >> 1) % 3 === 0 ? 0 : 1]; c.fillRect(X, Y, 1, 1); break;
      }
    }
  },
};

// ------------------------------------------------------------------ the wrappers
{
  const wear0 = Knight.prototype.wear;
  Knight.prototype.wear = function (kind, keep) { const r = wear0.call(this, kind, keep); if (r) Gear.setLook(this, keep); return r; };

  const hurt0 = Knight.prototype.hurt;
  Knight.prototype.hurt = function (G, dmg, ang) {
    if (this.guard > 0 && this.armour === 'brig' && this.alive && !(this.iframes > 0) && !this.invuln && dmg > 0) { Gear.ring(G, this, ang || 0); return false; }
    const r = hurt0.apply(this, arguments); if (r) this.quietT = 0; return r;
  };

  // the guard comes back: as each room is cleared (a run); after a while out of a fight where there are no rooms (the lab, tests)
  const upd0 = Knight.prototype.update;
  Knight.prototype.update = function (dt, G) {
    upd0.call(this, dt, G);
    if (this.guardFlash > 0) this.guardFlash -= dt;
    if (!this.guardMax || this.guard >= this.guardMax) { this.quietT = 0; return; }
    if (G.run && !G.lab && !G.manual) return;
    const busy = (G.enemies || []).some(e => !e.dead && !e.asleep && !e.dummy && Math.hypot(e.x - this.x, e.y - this.y) < 220);
    this.quietT = busy ? 0 : (this.quietT || 0) + dt;
    if (this.quietT >= (Gear.REFILL_NOW || Gear.REFILL)) { this.quietT = 0; Gear.refill(this, 'quiet'); }
  };
  if (typeof Gen !== 'undefined' && Gen.hooks && Gen.hooks.clear) Gen.hooks.clear.push(() => { if (Game.player) Gear.refill(Game.player, 'room'); });

  const hit0 = Game.hitEnemy;
  Game.hitEnemy = function (p, e, A, cut, away) {
    if (p && p === this.player) A = Gear.backstab(p, e, A);
    return hit0.call(this, p, e, A, cut, away);
  };

  // drawing: while he is drawn, his frame is composed with the layers (Knight.withBundle is taken over for the frame he is drawn
  // from; the plain path, which draws the sheet straight, is pointed at the same composition for that one call)
  const draw0 = Knight.prototype.draw;
  Knight.prototype.draw = function (ctx) {
    let L = null; try { L = Gear.layers(this); } catch (e) { L = null; }
    const crackOwn = (this.armour === 'brig' || this.armour === 'leather') && this.crackK > 0.01;
    if (!L && !crackOwn) return draw0.call(this, ctx);
    const any = L && (L.hilt || L.back.length);
    Gear.cur = { P: this, L: any ? L : null };
    const SH = this.sheetNow(), me = this;
    if (any) SH.draw = function (c, col, row, x, y, o) {
      const cv = Knight.withBundle(SH, col, row, null, null, o && o.tint, null);
      if (o && o.alpha !== undefined) c.globalAlpha = o.alpha;
      c.drawImage(cv, Math.round(x) - SH.ax, Math.round(y) - SH.ay);
      if (o && o.alpha !== undefined) c.globalAlpha = 1;
    };
    try { draw0.call(this, ctx); } finally { if (any) delete SH.draw; Gear.cur = null; }
  };
  const wb0 = Knight.withBundle;
  Knight.withBundle = function (S, col, row, B, bob, tint, crack) {
    const C = Gear.cur;
    if (!C) return wb0.apply(this, arguments);
    return Gear.compose(S, col, row, B, bob, tint, crack, C.L && S === C.L.S ? C.L : null, C.P);
  };
  // the book pose drew the sheathed sword in code: the sheets have the scabbard now, and the hilt comes with the layers
  const scab0 = Knight.prototype.drawScabbard;
  Knight.prototype.drawScabbard = function (c, a) { if (!Gear.tab(this.sheetNow())) return scab0.call(this, c, a); };

  // the outline through a wall: drawn from the whole picture, gear and all
  const bo0 = Game.behindOutline;
  if (bo0) Game.behindOutline = function (c) {
    const P = this.player; let L = null; try { L = Gear.layers(P); } catch (e) { L = null; }
    if (!L || !(L.hilt || L.back.length)) return bo0.call(this, c);
    const S = L.S, col = P.colNow(); Gear.cur = { P, L };
    let cv; try { cv = Knight.withBundle(S, col, P.row, null, null, null, null); } finally { Gear.cur = null; }
    const img = Gear._oimg || (Gear._oimg = makeCanvas(S.fw, S.fh)), ox = img.getContext('2d');
    if (img.width !== S.fw || img.height !== S.fh) { img.width = S.fw; img.height = S.fh; }
    ox.clearRect(0, 0, S.fw, S.fh); ox.drawImage(cv, 0, 0);
    const fake = { fw: S.fw, fh: S.fh, ax: S.ax, ay: S.ay, oy: 0, img, tinted(colr) {
      const t = Gear._otint || (Gear._otint = makeCanvas(S.fw, S.fh)), tx = t.getContext('2d');
      tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, S.fw, S.fh); tx.drawImage(img, 0, 0);
      tx.globalCompositeOperation = 'source-in'; tx.fillStyle = colr; tx.fillRect(0, 0, S.fw, S.fh); tx.globalCompositeOperation = 'source-over';
      return t;
    } };
    const S0 = P.S, c0 = P.col, r0 = P.row; P.S = { sheet: fake }; P.col = 0; P.row = 0;
    try { bo0.call(this, c); } finally { P.S = S0; P.col = c0; P.row = r0; }
  };
}

// ------------------------------------------------------------------ tests
// gear: the lab's pillar room. He walks a ring, swings, rolls, in each look in turn, with each weapon on his back or at his hip:
// plate with the sword in hand and the halberd slung, mail with the flail in hand and the sword sheathed, the brigandine with the
// halberd in hand and the flail slung (a demon's blow rings off his guard), leather with the javelins and the sword (a blow from
// behind). The strength draught for the cracks and tears at the end.
TESTS.gear = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2560, seed: 41 }); this.label = 'TEST  gear'; this.sub = 'four looks, the scabbard, the weapon on his back, the guard, a blow from behind';
  const G = this, P = this.player, x0 = P.x, y0 = P.y;
  G.gearLog = [];
  const legs = [['plate', 'sword', ['sword', 'halberd']], ['mail', 'flail', ['flail', 'sword']], ['brig', 'halberd', ['halberd', 'flail']], ['leather', 'sword', ['sword', 'javelin']]];
  let leg = -1, T = 0, ph = 'start', foe = null;
  const next = () => {
    leg++; T = 0; if (leg >= legs.length) { ph = 'str'; return; }
    const [arm, w, carry] = legs[leg];
    P.wear(arm); P.hp = P.maxHp; P.carry = carry.slice(); Input.weapon = w; P.spears = carry.includes('javelin') ? 3 : 0;
    G.gearLog.push(['look', arm, P.maxHp, P.guardMax || 0, P.stealth || 0]); ph = 'walk';
  };
  let last = 0;
  this.scriptTick = t => {
    const dt = Math.max(0, t - last); last = t;
    T += dt; S.move = { x: 0, y: 0 };
    if (ph === 'start') { if (T > 0.3) next(); return; }
    if (ph === 'walk') {                                                         // a slow ring round where he started, then a dash
      const a = T * 1.6; S.move = { x: Math.cos(a), y: Math.sin(a) }; aimAt(P.x + Math.cos(a) * 40, P.y + Math.sin(a) * 40);
      if (T > 4) { ph = 'fight'; T = 0; }
      return;
    }
    if (ph === 'fight') {
      if (T < 0.05) { aimAt(P.x + 40, P.y); press('attack'); }
      if (Math.abs(T - 0.9) < dt / 2) press('roll');
      if (Math.abs(T - 1.6) < dt / 2) { aimAt(P.x, P.y - 40); press('attack'); }
      const arm = legs[leg][0];
      if (arm === 'brig' && Math.abs(T - 2.2) < dt / 2) {                          // a blow on the guard: rings off, no harm
        const hp = P.hp, g0 = P.guard; P.iframes = 0; P.state = 'move'; P.invuln = false; const st = [P.state, P.invuln]; const r = P.hurt(G, 15, 0); G.gearLog.push(['guard', g0, P.guard, hp === P.hp, r, st]);
        P.iframes = 0; P.state = 'move'; P.invuln = false; const hp2 = P.hp; P.hurt(G, 15, 0); G.gearLog.push(['after', P.hp < hp2]); P.hp = P.maxHp;
      }
      if (arm === 'leather' && Math.abs(T - 2.2) < dt / 2 && typeof Demon !== 'undefined') {   // a demon with its back to him
        foe = new Demon(P.x + 22, P.y, {}); foe.face = 0; foe.asleep = true; foe.hp = foe.maxHp = 400; G.enemies.push(foe);
        const A = { dmg: 10, kb: 0, weapon: 'sword' }, hp = foe.hp;
        foe.x = P.x + 22; foe.y = P.y; foe.face = 0; G.hitEnemy(P, foe, Object.assign({}, A), 0, 0);
        const behind = hp - foe.hp; foe.face = Math.PI; const hp2 = foe.hp; G.hitEnemy(P, foe, Object.assign({}, A), 0, 0);
        G.gearLog.push(['backstab', behind, hp2 - foe.hp]); foe.hp = 0; foe.dead = true; G.enemies.splice(G.enemies.indexOf(foe), 1);
      }
      if (T > 3) next();
      return;
    }
    if (ph === 'str') {
      if (T < 0.05) { P.wear('brig'); P.carry = ['sword', 'halberd']; P.spears = 0; Input.weapon = 'sword'; if (typeof Items !== 'undefined') { Items.strT = Items.STR_TIME || 12; } }
      const a = T * 1.2; S.move = { x: Math.cos(a) * 0.5, y: Math.sin(a) * 0.5 };
      if (Math.abs(T - 4) < dt / 2) P.wear('leather');
      if (T > 8) { ph = 'done'; G.gearLog.push(['done']); }
    }
  };
};
