// FEEL — the screen furniture and the end of the knight.
//   * text: three faces (Pirata One for titles, Silkscreen for labels, Tiny5 for fine print), drawn through `UI.text`, which
//     renders a string once to an offscreen canvas, thresholds its alpha so every glyph is hard-edged, adds an outline or a
//     drop shadow, and keeps the result. If a face didn't load, monospace stands in.
//   * the HUD: the health housing with the weapon in its medallion, the boss bar, the hotbar, the key, the kill count
//   * cinema: title cards, letterbox bars at a boss's stage change and at death, red edges when he's nearly gone
//   * death: `Knight.hurt` no longer refills at zero. He goes down (hit-stop, slow motion, the gore system drops the body),
//     the dark closes in round him, and the death screen waits for R or a click. Scripted tests stay immortal unless they
//     set `Game.allowDeath = true`.
// Everything that animates is advanced in `UI.tick` (once per sim step), never in the draw, so tests stay deterministic.
'use strict';

const UI = {
  // one palette for all of it: black iron (violet in the shade, warm where the light catches), old gold, blood, bone
  PAL: {
    k: '#0a070c', 0: '#16121b', 1: '#27222e', 2: '#433d4d', 3: '#6a6471', 4: '#9c9692',
    a: '#4a3216', b: '#8a672a', c: '#c79f4e', d: '#f2dc9a',
    p: '#1c0509', q: '#5a0b11', r: '#8d1318', R: '#b9241f', S: '#e55a48',
    u: '#6f6558', v: '#aaa08a', w: '#e9dfc4',
    h: '#3c2416', H: '#6e4526', I: '#9a6a3a',
    x: '#566680', y: '#93a2b6', z: '#dbe2ea',
    m: '#3a1c5e', M: '#8a5ad0',
    f: '#c88e6c', F: '#8a5a44', e: '#28181e',
  },

  // ---------------------------------------------------------------- text
  fonts: {
    display: { fam: '"Pirata One"', ok: false, fb: s => 'bold ' + Math.max(8, Math.round(s * 0.62)) + 'px monospace' },
    label: { fam: '"Silkscreen"', ok: false, fb: s => s + 'px monospace' },
    tiny: { fam: '"Tiny5"', ok: false, fb: s => s + 'px monospace' },
  },
  cache: {}, cacheN: 0,
  // resolves when the faces are in (or have failed, or two seconds have gone by: the game never waits on a font for long)
  loadFonts() {
    const F = this.fonts;
    const one = k => { try { return document.fonts.load('16px ' + F[k].fam).then(a => { F[k].ok = a.length > 0; }, () => {}); } catch (e) { return Promise.resolve(); } };
    const all = Promise.all(Object.keys(F).map(one)).then(() => { this.cache = {}; this.cacheN = 0; });
    return Promise.race([all, new Promise(r => setTimeout(r, 2000))]);
  },
  hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; },
  // a string as a hard-edged sprite. o: font ('display' | 'label' | 'tiny'), size, col, bands ([[to, colour], ...] down the
  // glyphs' height, in place of col), outline (a colour: 1 px all round), shadow (a colour: 1 px down and right), track
  // (extra pixels between letters). Returns { cv, w, ox, oy }: the pen starts at (ox, oy) on the canvas, oy on the baseline.
  glyphs(s, o = {}) {
    const f = this.fonts[o.font || 'label'], size = o.size || 8, track = o.track || 0;
    const key = (o.font || 'label') + f.ok + '|' + size + '|' + track + '|' + (o.col || '') + '|' + (o.bands ? o.bands.join() : '') + '|' + (o.outline || '') + '|' + (o.shadow || '') + '|' + s;
    let g = this.cache[key]; if (g) return g;
    if (this.cacheN > 600) { this.cache = {}; this.cacheN = 0; }
    const font = f.ok ? size + 'px ' + f.fam : f.fb(size);
    if (!this.mctx) this.mctx = makeCanvas(4, 4).getContext('2d');
    const m = this.mctx; m.font = font;
    const chars = track ? Array.from(s) : [s], adv = chars.map(ch => m.measureText(ch).width + track);
    const w = Math.max(1, Math.ceil(adv.reduce((a, b) => a + b, 0) - track)), pad = 2, asc = Math.ceil(size * 1.05) + 1, desc = Math.ceil(size * 0.35) + 1;
    const cw = w + pad * 2 + 2, ch = asc + desc + pad * 2, cv = makeCanvas(cw, ch), x = cv.getContext('2d', { willReadFrequently: true });
    x.font = font; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
    let pen = pad; for (let i = 0; i < chars.length; i++) { x.fillText(chars[i], Math.round(pen), pad + asc); pen += adv[i]; }
    const img = x.getImageData(0, 0, cw, ch), d = img.data, on = new Uint8Array(cw * ch);
    let y0 = ch, y1 = 0;
    const thr = f.ok ? 112 : 64;                                    // (the stand-in face is thin at this size: keep more of it)
    for (let i = 0; i < cw * ch; i++) if (d[i * 4 + 3] >= thr) { on[i] = 1; const yy = (i / cw) | 0; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    const bands = (o.bands || [[1, o.col || '#e9dfc4']]).map(([to, c]) => [to, this.hex(c)]);
    const out = o.outline ? this.hex(o.outline) : null, sh = o.shadow ? this.hex(o.shadow) : null, at = (px, py) => px >= 0 && py >= 0 && px < cw && py < ch && on[py * cw + px];
    const solid = (px, py) => at(px, py) || (out && (at(px - 1, py) || at(px + 1, py) || at(px, py - 1) || at(px, py + 1)));
    for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
      const i = (py * cw + px) * 4; let col = null;
      if (on[py * cw + px]) { const t = (py - y0 + 0.5) / Math.max(1, y1 - y0 + 1); col = bands[bands.length - 1][1]; for (const [to, c] of bands) if (t <= to) { col = c; break; } }
      else if (out && solid(px, py)) col = out;
      else if (sh && (solid(px - 1, py - 1) || solid(px, py - 1))) col = sh;
      if (col) { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255; } else d[i + 3] = 0;
    }
    x.putImageData(img, 0, 0);
    g = this.cache[key] = { cv, w, ox: pad, oy: pad + asc }; this.cacheN++;
    return g;
  },
  // draw it: (x, y) is the left end (or the middle, or the right end: o.align) of the baseline. Returns its width.
  text(c, s, x, y, o = {}) {
    const g = this.glyphs(String(s), o), dx = o.align === 'center' ? -Math.round(g.w / 2) : o.align === 'right' ? -g.w : 0;
    c.drawImage(g.cv, Math.round(x) + dx - g.ox, Math.round(y) - g.oy);
    return g.w;
  },
  width(s, o) { return this.glyphs(String(s), o).w; },

  // ---------------------------------------------------------------- pixel art
  // rows of palette letters -> a canvas; outline: a 1 px near-black line round whatever was drawn
  art(rows, outline) {
    const h = rows.length, w = Math.max(...rows.map(r => r.length)), cv = makeCanvas(w, h), c = cv.getContext('2d');
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const col = this.PAL[r[x]]; if (col) { c.fillStyle = col; c.fillRect(x, y, 1, 1); } } });
    return outline ? this.outlined(cv) : cv;
  },
  outlined(src, col) {
    const w = src.width + 2, h = src.height + 2, cv = makeCanvas(w, h), c = cv.getContext('2d');
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) c.drawImage(src, dx, dy);
    c.globalCompositeOperation = 'source-in'; c.fillStyle = col || this.PAL.k; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over'; c.drawImage(src, 1, 1);
    return cv;
  },
  mirrored(src) { const cv = makeCanvas(src.width, src.height), c = cv.getContext('2d'); c.translate(src.width, 0); c.scale(-1, 1); c.drawImage(src, 0, 0); return cv; },
  build() {
    const A = this.A = {};
    // the four weapons, 14 x 14, carried point up and to the right
    A.sword = this.art([
      '............zz',
      '...........zzy',
      '..........zzy.',
      '.........zzy..',
      '........zzy...',
      '.......zzy....',
      '.d....zzy.....',
      '.cc..zzy......',
      '..cbzyx.......',
      '...cbx........',
      '..hIcbb.......',
      '.hI..cb.......',
      'cb............',
      'ba............'], true);
    A.flail = this.art([
      '..............',
      '.........Iy...',
      '........Ih.x..',
      '.......Ih..y..',
      '......Ih..x...',
      '.....Ih.4.3.4.',
      '....Ih...y44..',
      '...Ih...y4433.',
      '..Ih...4443324',
      '.Ih.....43322.',
      'ch.......322..',
      '........4.2.3.',
      '..............',
      '..............'], true);
    A.halberd = this.art([
      '....zz......z.',
      '...zyyz....zy.',
      '..zyyyxy..zy..',
      '..zyyxxxyIy...',
      '..zyyxxyIh....',
      '...zyyxIhyy...',
      '....zzIh.xyx..',
      '.....Ih...x...',
      '....Ih........',
      '...Ih.........',
      '..Ih..........',
      '.Ih...........',
      'ch............',
      '..............'], true);
    A.spear = this.art([
      '...........zzz',
      '..........zzzy',
      '..........zzyx',
      '.........Iyyx.',
      '........Ih....',
      '.......Ih.....',
      '......Ih......',
      '.....Ih.......',
      '....Ih........',
      '...Ih.........',
      '..cb..........',
      '.Ih...........',
      'ch............',
      '..............'], true);
    A.skull = this.art([
      '..wwwww..',
      '.wwwwwwv.',
      '.wwwwwwv.',
      '.wkkwkkv.',
      '.wkkwkkv.',
      '.vwwkwvu.',
      '..vwwvu..',
      '..wkwkv..',
      '..v.v.u..'], true);
    A.lock = this.art([
      '..3443..',
      '.34..32.',
      '.3....2.',
      'cccccccb',
      'cddccccb',
      'cckkccba',
      'ccckcbba',
      'cbbbbbaa',
      '.aaaaaa.'], true);
    // a javelin pip: its head up, lit or spent
    A.pip = this.art(['.z.', 'zzy', 'zyx', '.y.', '.I.', '.h.', '.h.'], true);
    A.pipOff = this.art(['.1.', '111', '110', '.1.', '.1.', '.0.', '.0.'], true);
    // the point at the far end of the health bar: a collar of gold, a neck, a leaf of iron with a red stone in it
    A.hpCap = this.art([
      '.......k......',
      '......k3k.....',
      'kkk..k43k.....',
      'dck..k433k....',
      'cbkkkk4333k...',
      'cb3333kSR33k..',
      'cb3222SSRr33k.',
      'cb2222SRRr223k',
      'cb2222RRrq222k',
      'ba2221Rrrq22k.',
      'ba1111krq22k..',
      'bakkkk2222k...',
      'bak..k222k....',
      'kkk..k21k.....',
      '......k1k.....',
      '.......k......']);
    // the boss bar's end: a horned bezel round a stone, its point outward (this one is the left end)
    A.bossCap = this.art([
      '..........kk....',
      '.........kdck...',
      '.....kk.kcbk....',
      '....kdckcbkkkkkk',
      '...kcbkkbbccccc3',
      '..kcbk44kbbbbbb2',
      '.kcbk4SSRkbaaaa1',
      'kdbk4SSRRrkbak..',
      'kcbk3SRRrqkbak..',
      '.kbak3RrqkbaaaaZ',
      '..kbak32kbbbbbb1',
      '...kbakkbaaaaaa0',
      '....kbakbakkkkkk',
      '.....kk.kbak....',
      '.........kbak...',
      '..........kk....'].map(r => r.replace('Z', '1')));
    A.bossCapR = this.mirrored(A.bossCap);
    // stage pips: a stone in a setting, cold, lit, and burning
    A.gemOff = this.art(['...k...', '..k2k..', '.k211k.', 'k21100k', '.k100k.', '..k0k..', '...k...']);
    A.gemOn = this.art(['...k...', '..kdk..', '.kdcck.', 'kdccbbk', '.kcbbk.', '..kbk..', '...k...']);
    A.gemHot = this.art(['...k...', '..kwk..', '.kwSSk.', 'kwSSRRk', '.kSRRk.', '..kRk..', '...k...']);
    // small weapons for the plates beside the medallion (what he has found), 10 x 10
    A.mini = {
      sword: this.art(['........zz', '.......zzy', '......zzy.', '.....zzy..', '.c..zzy...', '..czzy....', '...cb.....', '..hIcb....', '.hI...c...', 'cb........'], true),
      flail: this.art(['......4.4.', '.....4334.', '....I.333.', '...I..4.4.', '..I.......', '..I.......', '.I........', 'cI........', 'h.........', '..........'], true),
      halberd: this.art(['...z....z.', '..zyz..zy.', '..zyyxIy..', '...yyIhx..', '....Ih....', '...Ih.....', '..Ih......', '.Ih.......', 'Ih........', 'c.........'], true),
      // what he wears: the great helm (eye slit, gilt cross) or the nasal helm over a mail coif round his face
      plate: this.art(['.zzzzzzy.', 'zzyyyyyyx', 'zyyycyyyx', '0000c0000', 'yyyycyyyx', 'yyyycyyxx', 'xyyycyyxx', 'xyyyyyxxx', '.xxxxxxx.', '.........'], true),
      mail: this.art(['....z....', '...zyx...', '..zyyxx..', '.zyyyxxx.', 'x2222222x', '43eezee34', '34ffyfF43', '43fFFfF34', '3434F4343', '.4343434.'], true),
      spear: this.art(['.......zz.', '......zzy.', '......zyx.', '.....Iy...', '....Ih....', '...Ih.....', '..cb......', '.Ih.......', 'Ih........', 'h.........'], true),
      // the kettle hat's broad brim over a brigandine's red cloth and rivets; a leather hood round a shadowed face
      brig: this.art(['...zzy...', '..zyyyx..', '.zyyyyxx.', 'zzyyyyxxx', '.0000000.', '.qRcRRcq.', 'qRRRcRRRq', 'qRcRRRcRq', '.qRRcRRq.', '..qqqqq..'], true),
      leather: this.art(['...HHH...', '..HIIIH..', '.HIhhhIH.', '.Ih0f0hI.', '.Ih0F0hH.', 'HIhh0hhIH', 'HIIHHHIIH', '.HIIcIIH.', '..HIIIH..', '...hhh...'], true),
    };
    A.mini.javelin = A.mini.spear;
    A.medal = this.medallion(false); A.medalHot = this.medallion(true); A.medalSm = this.medallion(false, 20);
    // the purse: a little heap of coins, gold on bronze
    A.coin = this.art(['..cd.....', '.cddc....', '.bccb.cd.', '..bb.cddc', '.cd..bccb', 'cddcd.bb.', 'bccbddc..', '.bbbccb..', '...bbb...'], true);
    // the iron skin's pip (a small grey shield, lit or spent) and the brigandine's guard (gold)
    A.ironPip = this.art(['xyyyx', 'yzzyx', 'yzyyx', '.yyx.', '..x..'], true);
    A.ironOff = this.art(['01110', '12210', '12110', '.110.', '..0..'], true);
    A.guardPip = this.art(['bcccb', 'cddcb', 'cdccb', '.ccb.', '..b..'], true);
    A.slot = this.slotArt(false); A.slotOn = this.slotArt(true);
    // the red at the edges of the screen when he's nearly gone, and its beat
    const v = A.low = makeCanvas(W, H), vc = v.getContext('2d'); vc.save(); vc.translate(W / 2, H / 2); vc.scale(1, H / W);
    const gr = vc.createRadialGradient(0, 0, W * 0.3, 0, 0, W * 0.62); gr.addColorStop(0, 'rgba(150,10,14,0)'); gr.addColorStop(0.6, 'rgba(140,8,12,0.28)'); gr.addColorStop(1, 'rgba(120,4,8,0.8)');
    vc.fillStyle = gr; vc.fillRect(-W, -W, W * 2, W * 2); vc.restore();
    this.layer = makeCanvas(W, H); this.lctx = this.layer.getContext('2d');
  },
  // the medallion the weapon sits in: an eight-sided plate, a gold rim lit from the upper left, a dark field
  medallion(hot, n = 26) {
    const cv = makeCanvas(n, n), c = cv.getContext('2d'), P = this.PAL, h = n / 2, o = n < 26 ? 0.5 : 0;     // (the small one: a thinner rim)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x - (h - 0.5), v = y - (h - 0.5), au = Math.abs(u), av = Math.abs(v), m = Math.max(au, av, (au + av) / 1.42) + (13 - h);
      if (m > 13) continue;
      const side = (u + v) / (au + av + 0.001);                       // -1 toward the light .. +1 away from it
      let col;
      if (m > 12) col = P.k;
      else if (m > 11) col = side < -0.3 ? P.d : side > 0.55 ? P.a : P.c;
      else if (m > 10 + o) col = side < -0.75 ? P.c : side > 0.2 ? P.a : P.b;
      else if (m > 9 + o) col = P.k;
      else if (m > 8) col = hot ? (side < 0 ? '#2a070c' : P.q) : (side < 0 ? '#0e0b12' : P[2]);      // the field's lip: shade under the rim, light at its foot
      else col = hot ? '#36090e' : P[0];
      c.fillStyle = col; c.fillRect(x, y, 1, 1);
    }
    return cv;
  },
  // a hotbar slot, 30 x 30: black iron with cut corners, a bevelled rim (gold when what's in it is in use), studs at the corners
  slotArt(on) {
    const S = 30, cv = makeCanvas(S, S), c = cv.getContext('2d'), P = this.PAL, R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    R(P.k, 2, 0, S - 4, S); R(P.k, 0, 2, S, S - 4); R(P.k, 1, 1, S - 2, S - 2);
    const hi = on ? P.d : P[4], li = on ? P.c : P[3], mid = on ? P.b : P[2], lo = on ? P.a : P[1];
    R(mid, 2, 1, S - 4, S - 2); R(mid, 1, 2, S - 2, S - 4);
    R(li, 2, 1, S - 4, 1); R(li, 1, 2, 1, S - 4); R(lo, 2, S - 2, S - 4, 1); R(lo, S - 2, 2, 1, S - 4);
    R(hi, 2, 1, 4, 1); R(hi, 1, 2, 1, 4);
    R(P.k, 3, 3, S - 6, S - 6);
    R(P[0], 4, 4, S - 8, S - 8); R('#0e0b12', 4, 4, S - 8, 2); R('#1d1924', 4, S - 11, S - 8, 7); R(P[1], 4, S - 5, S - 8, 1);
    for (const [x, y] of [[2, 2], [S - 5, 2], [2, S - 5], [S - 5, S - 5]]) { R(P.k, x, y, 3, 3); R(on ? P.d : P.c, x, y, 2, 2); R(on ? P.b : P.a, x + 1, y + 1, 1, 1); }
    return cv;
  },

  // ---------------------------------------------------------------- state
  reset(G) {
    const P = G.player; Post.sat = 1; Post.fade = 0;
    Object.assign(this, { t: 0, runT: 0, kills: 0, killT: 9, hpGhost: P.hp, hpLast: P.hp, hpDelay: 0, hpHit: 9, low: 0, boss: null, lb: 0, dead: null,
      card: null, cardInit: false, zone: 0, toasts: [], spearMax: 0, wpn: P.weapon, wpnT: 9, slotCd: [0, 0, 0, 0, 0, 0], slotFlash: [9, 9, 9, 9, 9, 9], strikeWas: 1, strikeT: 9, hintT: 0,
      purse: typeof Coins !== 'undefined' ? Coins.n : 0, purseT: 9, cineK: 0, stFull: 9, stWas: P.st });
  },
  // which part of the dungeon he's in, read off the map itself (the layout is free to change): 1 once he stands under the
  // boss chamber's tall wall, else 0
  zoneOf(G) { const P = G.player, d = G.arena.dun; return d && d.wallH && d.wallH(P.x, P.y - 130) > 100 ? 1 : 0; },
  ZONES: [['THE UNDERCROFT', 'BELOW THE ASHEN KEEP'], ['THE BLACK CHAPEL', 'WHERE THE OATH WAS SWORN']],
  // a title card, for anything that wants one: UI.showCard('THE ROTUNDA') or UI.showCard('THE UNDERCROFT', 'BELOW THE ASHEN KEEP', true)
  showCard(title, sub, big) { if (!this.dead) this.card = { title, sub, big: !!big, t: big ? -0.3 : 0 }; },
  // a name for a floor of the run, by what it holds: a boss, rot, a garden, dark rooms, or only its depth
  PLACES: {
    boss: ['THE BLACK CHAPEL', 'THE HALL OF THE OATH', 'THE BONE NAVE'],
    rot: ['THE FESTERING DEEP', 'THE ROTTED HALLS', 'THE WEEPING CRYPTS'],
    garden: ['THE DROWNED GARDEN', 'THE ROOTED CLOISTER', 'THE MOSS VAULTS'],
    dark: ['THE UNLIT WARDS', 'THE BLIND CRYPTS', 'THE LIGHTLESS STAIR'],
    upper: ['THE UNDERCROFT', 'THE OSSUARY', 'THE OLD CISTERNS'],
    deep: ['THE KNIGHTS\' TOMBS', 'THE SUNKEN KEEP', 'THE ASH VAULTS', 'THE CHARNEL HALLS'],
  },
  placeName(F) {
    const R = F.rooms || [], r = Gen.rng(F.seed + '/' + F.depth + '/name'), P = this.PLACES;
    const rot = Math.max(0, ...R.map(q => (q.theme && q.theme.rot) || 0)), dark = R.filter(q => q.theme && q.theme.dark).length;
    return r.pick(F.boss ? P.boss : rot >= 2 ? P.rot : R.some(q => q.kind === 'garden') ? P.garden : dark >= 2 ? P.dark : F.depth <= 2 ? P.upper : P.deep);
  },
  // a short word over the hotbar for something taken: its picture, its name, a line under it. warn: a refusal (no room)
  toast(kind, title, sub, warn) {
    if (!this.toasts) this.toasts = [];
    this.toasts = this.toasts.filter(q => q.title !== title);
    this.toasts.push({ kind, title, sub, warn: !!warn, t: 0, life: warn ? 2.2 : 3 });
    if (this.toasts.length > 3) this.toasts.shift();
  },
  drawToasts(c, G) {
    const L = this.PAL, R = (col, x, y, w, h) => this.R(c, col, x, y, w, h), n = this.toasts.length;
    this.toasts.forEach((q, i) => {
      const a = Math.min(clamp(q.t / 0.15, 0, 1), clamp((q.life - q.t) / 0.5, 0, 1)), up = (n - 1 - i) * 25 + Math.round((1 - easeOutCubic(clamp(q.t / 0.3, 0, 1))) * -6);
      const to = { font: 'label', size: 8, col: q.warn ? L.v : L.w, track: 1 }, so = { font: 'tiny', size: 8, col: q.warn ? L.u : L.c };
      const tw = Math.max(this.width(q.title, to), q.sub ? this.width(q.sub, so) : 0), ic = q.kind && typeof LootArt !== 'undefined' ? LootArt.icon(q.kind) : null;
      const w = tw + (ic ? 30 : 16), h = 22, x = Math.round(W / 2 - w / 2), y = H - 66 - up;
      c.globalAlpha = a;
      R(L.k, x + 2, y, w - 4, h); R(L.k, x, y + 2, w, h - 4); R(L.k, x + 1, y + 1, w - 2, h - 2);
      R(L[2], x + 2, y + 1, w - 4, h - 2); R(L[2], x + 1, y + 2, w - 2, h - 4); R(L[3], x + 2, y + 1, w - 4, 1); R(L[1], x + 2, y + h - 2, w - 4, 1);
      R(L.k, x + 3, y + 3, w - 6, h - 6); R(L[0], x + 4, y + 4, w - 8, h - 8); R('#0e0b12', x + 4, y + 4, w - 8, 1);
      if (!q.warn) { R(L.c, x + 2, y + 1, 4, 1); R(L.c, x + 1, y + 2, 1, 4); R(L.d, x + 2, y + 2, 1, 1); }
      if (ic) { const fl = q.t < 0.25 && !q.warn; c.drawImage(ic.cv, x + 15 - ic.ax, y + Math.round(h / 2) + Math.round(ic.h / 2) - ic.h); if (fl) { c.globalAlpha = a * (1 - q.t / 0.25); R('#fff6dc', x + 4, y + 4, 22, h - 8); c.globalAlpha = a; } }
      const tx = x + (ic ? 26 : 8);
      this.text(c, q.title, tx, y + (q.sub ? 11 : 14), to);
      if (q.sub) this.text(c, q.sub, tx, y + 18, so);
    });
    c.globalAlpha = 1;
  },
  // once per sim step (it runs through hit-stop and slow motion, on the real clock; it stops while the game is paused)
  tick(G, dt) {
    const P = G.player; if (!P || this.t === undefined) return;
    this.t += dt; this.killT += dt; this.hpHit += dt; this.wpnT += dt; this.strikeT += dt;
    if (P.alive) this.runT += dt;
    // health, and the ghost of what was just lost: it hangs a moment, then drains after it
    if (this.hpLast - P.hp > 1.5) { this.hpDelay = 0.5; this.hpHit = 0; }
    if (P.hp >= this.hpGhost) this.hpGhost = P.hp;
    else if ((this.hpDelay -= dt) <= 0) this.hpGhost = Math.max(P.hp, this.hpGhost - Math.max(14, (this.hpGhost - P.hp) * 2.4) * dt);
    this.hpLast = P.hp;
    this.low = damp(this.low, P.alive ? clamp((0.34 - P.hp / P.maxHp) / 0.16, 0, 1) : 0, 6, dt);
    if (P.weapon !== this.wpn) { this.wpn = P.weapon; this.wpnT = 0; }
    this.armT = (this.armT === undefined ? 9 : this.armT) + dt; if (P.armour !== this.arm) { if (this.arm !== undefined) this.armT = 0; this.arm = P.armour; }
    if (typeof P.spears === 'number') this.spearMax = Math.max(this.spearMax, P.spears);
    const cd = P.alive ? P.cooldown().f : 1; if (cd >= 1 && this.strikeWas < 1) this.strikeT = 0; this.strikeWas = cd;
    for (let i = 0; i < 6; i++) { const v = Items.slots ? Items.cdFrac(i) : 0; if (!(v > 0) && this.slotCd[i] > 0) this.slotFlash[i] = 0; this.slotCd[i] = v; this.slotFlash[i] += dt; }
    // the purse counts up toward what he has (quickly for a heap); the stamina bar's blink as it fills again
    if (typeof Coins !== 'undefined') { const n = Coins.n; if (this.purse < n) { this.purse = Math.min(n, this.purse + Math.max(1, Math.ceil((n - this.purse) * 6 * dt))); } else this.purse = n; this.purseT += dt; }
    if (typeof P.st === 'number') { if (P.st >= P.maxSt && this.stWas < P.maxSt) this.stFull = 0; this.stWas = P.st; this.stFull += dt; }
    // a cinematic (a boss's entrance): the HUD goes
    this.cineK = damp(this.cineK || 0, G.cine ? 1 : 0, 7, dt); if (!G.cine && this.cineK < 0.01) this.cineK = 0;
    this.hintT = clamp(this.hintT + (G.dl && G.dl.s && G.dl.s.hint ? dt : -dt) / 0.18, 0, 1);
    // the boss on the bar: its ghost, the moment its stage turns, a short farewell when it falls
    let B = this.boss;
    if (B && B.gone === undefined && (B.e.dead || G.enemies.indexOf(B.e) < 0)) B.gone = 0;
    if (B && B.gone !== undefined) { B.gone += dt; if (B.gone > 1.1) B = this.boss = null; }
    if (!B) { const b = G.enemies.find(e => e.boss && !e.dead && e.engaged !== false); if (b) B = this.boss = { e: b, t: 0, ghost: b.hp, last: b.hp, hp: b.hp, delay: 0, hit: 9, stage: b.stage || 1, stageT: 9 }; }
    if (B) {
      const hp = B.gone !== undefined ? 0 : Math.max(0, B.e.hp);
      B.t += dt; B.hit += dt; B.stageT += dt;
      if (B.last - hp > 0.5) { B.delay = 0.55; B.hit = 0; }
      if (hp >= B.ghost) B.ghost = hp; else if ((B.delay -= dt) <= 0) B.ghost = Math.max(hp, B.ghost - Math.max(B.e.maxHp * 0.1, (B.ghost - hp) * 2.4) * dt);
      B.last = B.hp = hp;
      if ((B.e.stage || 1) !== B.stage) { B.stage = B.e.stage || 1; B.stageT = 0; }
    }
    // letterbox: in for a boss's stage change, and for good at death
    const lbT = this.dead ? 30 : G.enemies.some(e => e.boss && !e.dead && e.engaged !== false && e.state === 'shift') ? 14 : 0;
    this.lb = damp(this.lb, lbT, this.dead ? 3 : 8, dt); if (Math.abs(this.lb - lbT) < 0.08) this.lb = lbT;
    // title cards: the place's name as the game starts, and a smaller one as he climbs into each part of the dungeon
    const cards = !G.manual || G.uiTitles;
    if (!this.cardInit && G.run && Gen.floor) {                     // a floor of a run: its depth, and a name for the place by what it holds
      this.cardInit = true; this.zone = 9; const nm = this.placeName(Gen.floor);
      this.showCard('DEPTH ' + G.run.depth, nm, true); if (this.card) this.card.t = -0.6;
    }
    for (const q of this.toasts) q.t += dt;
    this.toasts = this.toasts.filter(q => q.t < q.life);
    if (!this.cardInit) {
      this.cardInit = true; this.zone = G.dl ? this.zoneOf(G) : 0;
      if (cards) { const z = this.ZONES[this.zone]; if (typeof G.uiTitles === 'string') this.showCard(G.uiTitles, z[1], true); else if (G.dl) this.showCard(z[0], z[1], true); else this.showCard('THE ASHEN CLEARING', 'A RUIN BETWEEN THE CLIFFS', true); }
    }
    if (cards && G.dl && P.alive) { const z = this.zoneOf(G); if (z > this.zone) { this.zone = z; this.showCard(this.ZONES[z][0], this.ZONES[z][1]); } }
    if (this.card) { this.card.t += dt; if (this.card.t > (this.card.big ? 4.8 : 3.6)) this.card = null; }
    // the shader's grade follows him down: colour thins when he's nearly gone, and drains (and the picture dims) once he's dead.
    // Dead, the body stays where it fell (it doesn't fade with the rest), and the camera settles on it.
    const D = this.dead;
    // (the title waits for the body to come to rest: D.title is when it comes up)
    const T0 = D ? (D.title === undefined ? 9 : D.title) : 0;
    Post.sat = D ? lerp(1, 0.3, easeInOutQuad(clamp((D.t - 0.25) / (T0 + 0.2), 0, 1))) : 1 - 0.3 * this.low;
    Post.fade = D ? 0.16 * easeInOutQuad(clamp((D.t - 0.6) / (T0 + 0.5), 0, 1)) : 0;
    if (D) {
      D.t += dt; P.hp = 0;
      for (const g of D.gibs) g.restT = 0;
      const g = D.gibs[0]; if (g) { P.x = damp(P.x, g.x, 2.5, dt); P.y = damp(P.y, g.y, 2.5, dt); }
      if (P.dying && D.title === undefined && P.dying.rest >= 0) D.title = Math.max(1.9, D.t + 0.4);
      if (D.title === undefined && D.t > 4) D.title = D.t;
      // the camera eases off him: it drifts to the middle of the body, slower and slower, and settles there
      const c = g ? { x: g.x, y: g.y - 8 } : typeof KnightDeath !== 'undefined' && P.dying ? KnightDeath.centre(P) : { x: P.x, y: P.y - 10 };
      D.body = c; const k = lerp(4, 1.2, clamp(D.t / 2.5, 0, 1)); D.cam.x = damp(D.cam.x, c.x, k, dt); D.cam.y = damp(D.cam.y, c.y - lerp(4, 30, easeInOutQuad(clamp((D.t - 0.8) / 2, 0, 1))), k, dt);     // (and rises off him, so he lies under the words)
      if (D.t >= T0 && !D.tolled) D.tolled = true;     // (no second toll here: src/sfx.js sounds the death's sting the moment he falls)
    }
  },

  // ---------------------------------------------------------------- death
  // dmg: the blow's size; how he dies is read off what dealt it (UI.cause, set while a hazard or a great beast acts; see the
  // wiring below), G.deathKind (tests), and the blow: front | thrown | burn | crush (see KnightDeath in src/player.js)
  deathKind(G, P, dmg) {
    if (G.deathKind) return G.deathKind;
    const c = this.cause;
    if (c === 'burn' || c === 'crush') return c;
    if (c === 'fall') return 'front';
    return (c === 'big' && dmg >= 16) || dmg >= 24 ? 'thrown' : 'front';
  },
  // the words under THE OATH IS BROKEN: how, and (if something stood over him) by what
  epitaph(G, P, kind) {
    const c = this.cause, near = G.enemies.filter(e => !e.dead && !e.untargetable).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
    const NAMES = [['Brute', 'THE FORSWORN'], ['Ram', 'THE RAM'], ['BlobBoss', 'THE MONOLITH'], ['MonolithBoss', 'THE MONOLITH'], ['Gullet', 'A GULLET'], ['Bloater', 'A BLOATER'], ['Monolith', 'A MONOLITH'], ['HeadCrawler', 'A CRAWLER'], ['Demon', 'A DEMON']];
    const cls = k => { try { return eval(k); } catch (e) { return undefined; } };
    let who = null; if (near && Math.hypot(near.x - P.x, near.y - P.y) < 90) for (const [k, n] of NAMES) { const C = cls(k); if (typeof C === 'function' && near instanceof C) { who = n; break; } }
    if (c === 'fall') return 'BROKEN BY THE FALL';
    if (kind === 'burn') return c === 'burn' && this.causeOf === 'fire' ? 'BURNED IN THE FLAMES' : who ? 'BURNED BY ' + who : 'EATEN BY THE BILE';
    if (kind === 'crush') return this.causeOf === 'stone' ? 'BURIED UNDER THE STONE' : 'CRUSHED IN THE WALL';
    return (kind === 'thrown' ? 'CAST DOWN' : 'STRUCK DOWN') + (who ? ' BY ' + who : '');
  },
  die(G, P, ang, dmg = 0) {
    if (this.dead) return;
    const kind = this.deathKind(G, P, dmg), epi = this.epitaph(G, P, kind);
    P.alive = false; P.hp = 0; P.state = 'dead'; P.vx = P.vy = 0; P.bookOut = false; P.sliding = false;
    Object.assign(Items, { out: false, beaming: false, end: null, aimEnd: null, healT: 0, strT: 0 });
    // he goes down on his own frames (KnightDeath, src/player.js), the way the blow sends him
    let gibs = [];
    if (!(typeof KnightDeath !== 'undefined' && KnightDeath.ok() && KnightDeath.start(G, P, ang, kind))) {
      // (no death sheets: the frame he died on, thrown back whole, toppling like a dead weight)
      const n = Blood.gibs.length, S = P.S.sheet;
      try { Gore.kill(G, P, S.frame(clamp(P.col, 0, S.cols - 1), P.row), S.ax, S.ay, { kb: 64, death: 'impale', style: 'impale' }, ang, ang); } catch (e) {}
      gibs = Blood.gibs.slice(n).filter(g => g.big);
      // (a dead weight: whatever lunges through him afterwards doesn't punt the body across the room)
      if (gibs[0]) { gibs[0].toppleDelay = 0.1; gibs[0].mass = 30; gibs[0].bleed = 0.22; }
    }
    // the blow itself: a spray off him the way it drove him
    if (kind !== 'burn') { Blood.spray(P.x, P.y, 16, ang, 0.6, 26, 210); Blood.mistPuff(P.x, P.y, 16, ang, 6, 60); }
    this.card = null;
    this.dead = { t: 0, gibs, kind, epi, x: P.x, y: P.y, cam: { x: P.x, y: P.y - 14 }, title: P.dying ? undefined : 1.9, coins: typeof Coins !== 'undefined' ? Coins.n : 0, kills: G.run ? Math.max(this.kills, G.run.kills || 0) : this.kills, time: G.run ? Math.max(this.runT, G.run.time || 0) : this.runT, depth: G.run ? G.run.depth : 0, tolled: false };
    G.hitstop = Math.max(G.hitstop, kind === 'thrown' || kind === 'crush' ? 16 : 20); G.slow = Math.max(G.slow, 1.4); G.hurtFlash = 0.42;
    Cam.shake(0.9); Cam.kick(ang, 7);
    Light.flash(P.x, P.y - 16, 44, '150,40,30', 0.12);
    // what stood over him is thrown back off the body by the blow's ring, and loses interest
    for (const e of G.enemies) {
      e.dummy = true;
      const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy) || 1;
      if (d < 54 && e.mass < 50) { const k = 270 * (1 - d / 80) / Math.max(1, e.mass); e.vx = dx / d * k; e.vy = dy / d * k; }
    }
  },

  // ---------------------------------------------------------------- drawing
  R(c, col, x, y, w, h) { c.fillStyle = col; c.fillRect(x, y, w, h); },
  // a trough of liquid: (x, y) its top left, w x h inside; f the fill and g its ghost (0..1); cols: the fill's rows, top down
  channel(c, x, y, w, h, f, g, cols, o = {}) {
    const P = this.PAL, R = (col, a, b, ww, hh) => { c.fillStyle = col; c.fillRect(a, b, ww, hh); };
    R(o.bg || P.p, x, y, w, h); R('#0e0306', x, y, w, 1);
    const fw = Math.round(w * f), gw = Math.round(w * g);
    const gc = o.ghost || ['#e6c88e', '#fff0c8', '#a8804a'];
    if (gw > fw) { R(gc[0], x + fw, y, gw - fw, h); R(gc[1], x + fw, y, gw - fw, 1); R(gc[2], x + fw, y + h - 1, gw - fw, 1); }
    if (fw > 0) {
      for (let j = 0; j < h; j++) R(cols[Math.min(j, cols.length - 1)], x, y + j, fw, 1);
      if (fw > 2 && fw < w) R(cols[0], x + fw - 1, y + 1, 1, h - 2);          // the lit edge where the level stands
    }
    for (const t of o.ticks || []) { const tx = x + Math.round(w * t); R(P.k, tx, y, 1, o.full ? h : 2); if (!o.full) R(P.k, tx, y + h - 1, 1, 1); }
  },
  beat(t) { const p = t % 1.05, e = x => x < 0 ? 0 : Math.exp(-x * 11); return Math.max(e(p), 0.7 * e(p - 0.26)); },   // a heart: two thumps and a rest

  // the health housing, top left: the weapon in hand in its medallion, the other one he carries in a smaller medallion
  // behind it, the blood bar running out of it to a point, the stamina bar slung under that, the strike meter under that,
  // and under those what he's carrying (his armour, javelins, the key)
  drawHealth(c, G, ox, oy) {
    const P = G.player, A = this.A, L = this.PAL, R = (col, x, y, w, h) => this.R(c, col, x, y, w, h);
    if (this.hpHit < 0.16) ox += Math.floor(this.hpHit * 40) % 2 ? 1 : -1;                    // it jolts when he's struck
    // (in mail, with less to lose, the bar is shorter)
    const cw = Math.round(76 * clamp((P.maxHp || 100) / 100, 0.6, 1.3)), bx = ox + 22, by = oy + 3, cx = bx + 6, f = clamp(P.hp / P.maxHp, 0, 1), g = clamp(this.hpGhost / P.maxHp, 0, 1);
    const hitF = this.hpHit < 0.1, beat = this.low > 0.02 ? this.beat(this.t) * this.low : 0, hot = beat > 0.45;
    // STAMINA: a gold channel slung under the blood bar in its own iron housing: a pale ghost of what was just spent that
    // drains after a beat, the housing flashing red when an action is refused, the fill blinking dull red while he's winded,
    // green-gold under the haste draught, a white blink when it's full again
    const sx = cx + 4, sy = by + 12, sw = Math.round(54 * clamp((P.maxSt || 100) / 100, 0.6, 1.4));
    if (typeof P.st === 'number') {
      const sf = clamp(P.st / P.maxSt, 0, 1), sg = clamp((P.stGhost || 0) / P.maxSt, 0, 1), fl = P.stFlash > 0 && Math.floor(P.stFlash * 16) % 2 === 0, wind = P.windT > 0;
      R(L.k, sx - 1, sy - 1, sw + 3, 7); R(L.k, sx + sw + 2, sy, 1, 5); R(L.k, sx + sw + 3, sy + 1, 1, 3);
      R(fl ? L.S : L[2], sx, sy - 1, sw + 2, 1); R(fl ? L.r : L[1], sx, sy + 5, sw + 2, 1);
      const haste = typeof Items !== 'undefined' && Items.hasteT > 0;
      const cols = wind ? (Math.floor(this.t * 6) % 2 ? ['#a8503a', '#7a2e22', '#5a1e18', '#3e120e'] : ['#7a2e22', '#5a1e18', '#3e120e', '#2a0a08'])
        : haste ? ['#f0f6b0', '#c8dc60', '#c8dc60', '#7a9228'] : [L.d, L.c, L.c, L.b];
      this.channel(c, sx + 1, sy, sw, 4, sf, Math.max(sf, sg), cols, { bg: '#100c08', ticks: [0.25, 0.5, 0.75], ghost: ['#c8604a', '#f0a080', '#8a3a2a'] });
      if (this.stFull < 0.14) { c.globalAlpha = 0.7 * (1 - this.stFull / 0.14); R('#fff6dc', sx + 1, sy, sw, 4); c.globalAlpha = 1; }
      // behind the guard (src/verbs.js): the housing turns to steel, a small kite shield at its head, and a blow taken on it flashes
      // the steel white; what it cost shows as the ghost draining after it
      if (P.state === 'guard' || P.state === 'parry') {
        const hot = P.blockFlash > 0 || P.state === 'parry', st = hot ? '#fff0d8' : '#a8b4c8', sd = hot ? '#d8c8a8' : '#5a6478';
        R(st, sx, sy - 1, sw + 2, 1); R(sd, sx, sy + 5, sw + 2, 1);
        const kx = sx - 7, ky = sy - 2;
        R(L.k, kx - 1, ky - 1, 7, 9); R(st, kx, ky, 5, 4); R(sd, kx + 1, ky + 4, 3, 2); R(sd, kx + 2, ky + 6, 1, 1); R(L.k, kx + 2, ky + 1, 1, 3);
      }
      R(L.c, sx - 1, sy - 1, 2, 1); R(L.d, sx - 1, sy - 1, 1, 1);
    }
    // the strike meter: a thread under the stamina: fills as a blow recovers, gold while a heavy charges, a blink when ready
    const kw = 40, ky = sy + 7, cd = P.alive ? P.cooldown() : { f: 0 };
    R(L.k, sx + 1, ky - 1, kw + 2, 3); R('#141018', sx + 2, ky, kw, 1);
    const sc = cd.charge ? (P.charged ? L.d : L.c) : cd.f < 1 ? L.u : this.strikeT < 0.12 ? '#ffffff' : L.v;
    const skf = Math.round(kw * clamp(cd.f, 0, 1)); if (skf > 0) R(sc, sx + 2, ky, skf, 1);
    // the bar's housing: an iron frame lit along the top, a rivet over each quarter, a gold collar where the point begins
    R(L.k, bx, by, cw + 7, 12);
    R(hitF ? L.w : L[3], bx + 1, by + 1, cw + 5, 1); R(hitF ? L.v : L[1], bx + 1, by + 10, cw + 5, 1);
    R(hitF ? L.w : L[4], cx, by + 1, 16, 1);
    this.channel(c, cx, by + 2, cw, 8, f, g, hot ? ['#ffb090', L.S, L.S, L.S, L.R, L.R, L.R, L.r] : [L.S, L.R, L.R, L.R, L.r, L.r, L.r, L.q], { ticks: [0.25, 0.5, 0.75] });
    for (const t of [0.25, 0.5, 0.75]) { R(L.c, cx + Math.round(cw * t), by + 1, 1, 1); R(L.a, cx + Math.round(cw * t), by + 10, 1, 1); }
    c.drawImage(A.hpCap, cx + cw, by - 2);
    // past the point: the iron skin's three pips while it holds, the brigandine's guard
    let px = cx + cw + 16;
    if (typeof Items !== 'undefined' && (Items.ironN > 0 || Items.ironHit > 0)) {
      for (let i = 0; i < Items.IRON_HITS; i++) { const on = i < Items.ironN, fresh = !on && i === Items.ironN && Items.ironHit > 0 && Math.floor(this.t * 20) % 2 === 0; c.drawImage(fresh ? A.guardPip : on ? A.ironPip : A.ironOff, px + i * 7, by + 1); }
      px += Items.IRON_HITS * 7 + 3;
    }
    if (P.guardMax > 0) for (let i = 0; i < P.guardMax; i++) c.drawImage(i < (P.guard || 0) ? A.guardPip : A.ironOff, px + i * 7, by + 1);
    // what he carries, under the bars: his armour, then javelins (when they're in his hand, or carried), then the key
    let ix = ox + 44; const iy = oy + 27;
    if ((G.run || P.armourSeen) && P.armour) {
      const y = iy - 1, plate = P.armour === 'plate', mini = A.mini[P.armour] || A.mini.plate;
      R(L.k, ix, y, 14, 14); R(L[3], ix + 1, y + 1, 12, 1); R(L[3], ix + 1, y + 1, 1, 12); R(L[1], ix + 1, y + 12, 12, 1); R(L[1], ix + 12, y + 1, 1, 12);
      R(L[4], ix + 1, y + 1, 1, 1); R(plate ? L[0] : '#1a1820', ix + 2, y + 2, 10, 10);
      c.drawImage(mini, ix + 1, y + 1);
      if (this.armT !== undefined && this.armT < 0.3) { c.globalAlpha = 0.6 * (1 - this.armT / 0.3); R('#fff6dc', ix + 2, y + 2, 10, 10); c.globalAlpha = 1; }
      ix += 18;
    }
    const javs = P.owns ? P.owns('spear') && (P.weapon === 'spear' || (P.carry || []).includes('javelin')) : P.weapon === 'spear';
    if (javs && typeof P.spears === 'number' && (P.maxSpears || P.spears)) {
      const n = Math.min(14, Math.max(this.spearMax, P.spears, P.maxSpears || 0));
      c.globalAlpha = P.weapon === 'spear' ? 1 : 0.6;
      for (let i = 0; i < n; i++) c.drawImage(i < P.spears ? A.pip : A.pipOff, ix + i * 5, iy);
      c.globalAlpha = 1; ix += n * 5 + 4;
    }
    this.keyAt = { x: ix, y: iy };
    // the other weapon he carries, in a smaller medallion tucked behind the big one (Q swaps them; it flares as they change)
    const off = P.offhand ? P.offhand() : null, mx = ox + 18, my = oy + 18;
    c.drawImage(A.medalSm, mx, my);
    if (off) {
      const k = off === 'javelin' ? 'spear' : off;
      c.globalAlpha = 0.85; c.drawImage(A.mini[k] || A.mini.sword, mx + 4 + (k === 'spear' ? 1 : 0), my + 5); c.globalAlpha = 1;
    } else { R(L[1], mx + 9, my + 7, 2, 6); R(L[1], mx + 7, my + 9, 6, 2); }                  // an empty hand: a dim mark
    if (P.noHandT > 0) { c.globalAlpha = 0.5; R(L.S, mx + 5, my + 5, 10, 10); c.globalAlpha = 1; }
    // the medallion, and the weapon in it (it hops and the rim flares as he changes weapon)
    let mox = ox; if (P.noHandT > 0) mox += Math.floor(P.noHandT * 30) % 2 ? 1 : -1;
    c.drawImage(hot ? A.medalHot : A.medal, mox, oy);
    const pop = this.wpnT < 0.14;
    if (pop || hitF) { c.globalAlpha = 0.5; R(pop ? L.d : L.S, mox + 5, oy + 5, 16, 16); c.globalAlpha = 1; }
    c.drawImage(A[P.weapon] || A.sword, mox + 5, oy + 5 - (pop ? 1 : 0));
    if (G.run) this.drawDepth(c, G.run.depth, ox + 9, oy + 27);
  },
  // the depth, on a tab hanging under the medallion: a little stair going down and the number
  drawDepth(c, d, cx, y) {
    const L = this.PAL, R = (col, x, yy, w, h) => this.R(c, col, x, yy, w, h), o = { font: 'label', size: 8, col: L.w };
    const tw = this.width(d, o), w = tw + 15, x = cx - Math.round(w / 2);
    R(L.k, x, y, w, 11); R(L.k, x + 1, y + 11, w - 2, 1);
    R(L[2], x + 1, y, w - 2, 10); R(L[3], x + 1, y, 1, 10); R(L[1], x + 1, y + 9, w - 2, 1); R(L[1], x + w - 2, y, 1, 10);
    R(L[0], x + 2, y + 1, w - 4, 8);
    for (const [a, b, ww, hh] of [[0, 0, 2, 1], [1, 1, 1, 1], [1, 2, 3, 1], [3, 3, 1, 1], [3, 4, 3, 1]]) { R(L.a, x + 3 + a, y + 3 + b, ww, hh + 1); }       // the stair, going down
    for (const [a, b, ww] of [[0, 0, 2], [1, 1, 1], [1, 2, 3], [3, 3, 1], [3, 4, 3]]) R(L.c, x + 3 + a, y + 2 + b, ww, 1);
    this.text(c, d, x + 11, y + 8, o);
  },

  // the boss, top centre: its name, a long bar between two horned stones, the stage lines across it, three stones for its stages
  drawBoss(c, G, top) {
    const B = this.boss; if (!B || B.e.engaged === false) return;
    const e = B.e, A = this.A, L = this.PAL, R = (col, x, y, w, h) => this.R(c, col, x, y, w, h);
    const w = 196, x0 = Math.round(W / 2 - w / 2), y0 = top + 24, st = B.stage, shift = B.gone === undefined && e.state === 'shift';
    const intro = easeOutCubic(clamp((B.t - 0.15) / 0.9, 0, 1)), a = B.gone !== undefined ? clamp(1 - (B.gone - 0.5) / 0.6, 0, 1) : clamp(B.t / 0.3, 0, 1);
    const f = clamp(B.hp / e.maxHp, 0, 1) * intro, g = clamp(B.ghost / e.maxHp, 0, 1) * intro, blink = shift && Math.floor(this.t * 10) % 2 === 0;
    c.globalAlpha = a;
    // the housing
    R(L.k, x0 - 2, y0 - 2, w + 4, 10);
    R(blink ? L.d : B.hit < 0.08 ? L.w : L[3], x0 - 1, y0 - 1, w + 2, 1); R(blink ? L.b : L[1], x0 - 1, y0 + 6, w + 2, 1);
    R(blink ? L.d : L[4], x0 + 2, y0 - 1, 30, 1);
    const cols = blink ? ['#fff6dc', '#ffe0b0', '#ffe0b0', '#f0b878', '#f0b878', '#c88848']
      : st === 1 ? [L.S, L.R, L.R, L.r, L.r, L.q] : st === 2 ? ['#f08a50', '#cf4a1e', '#cf4a1e', '#a0320f', '#a0320f', '#6a1c08'] : ['#ffc070', '#ee7a22', '#ee7a22', '#c04e10', '#c04e10', '#7a2a08'];
    this.channel(c, x0, y0, w, 6, f, g, cols, { ticks: [0.33, 0.66], full: true });
    for (const t of [0.33, 0.66]) { const tx = x0 + Math.round(w * t); R(L.c, tx, y0 - 1, 1, 1); R(L.a, tx, y0 + 6, 1, 1); }
    c.drawImage(A.bossCap, x0 - 16, y0 - 5); c.drawImage(A.bossCapR, x0 + w, y0 - 5);
    // three stones under the middle: one lights for each stage it has reached, the newest burning for a moment
    R(L.k, W / 2 - 19, y0 + 8, 38, 3); R(L.k, W / 2 - 17, y0 + 11, 34, 1); R(L[2], W / 2 - 18, y0 + 8, 36, 1); R(L[1], W / 2 - 18, y0 + 9, 36, 1);
    for (let i = 0; i < 3; i++) {
      const gx = W / 2 - 13 + i * 10, on = i < st, fresh = i === st - 1 && (B.stageT < 0.9 || shift) && Math.floor(this.t * 12) % 2 === 0;
      c.drawImage(on ? (fresh || st === 3 ? A.gemHot : A.gemOn) : A.gemOff, gx, y0 + 6);
    }
    // its name, between two rules
    const name = e.name || 'BOSS', tw = this.text(c, name, W / 2, y0 - 6, { font: 'display', size: 16, align: 'center', track: 1, outline: L.k, shadow: L.k,
      bands: shift ? [[0.5, '#fff0c8'], [1, '#f0a050']] : [[0.45, L.w], [0.8, L.v], [1, L.u]] });
    const half = Math.round(tw / 2) + 7, len = Math.round((w / 2 - half - 4) * intro);
    if (len > 3) for (const s of [-1, 1]) {
      const xa = W / 2 + s * half, xb = xa + s * len, lx = Math.min(xa, xb);
      R(L.k, lx - 1, y0 - 12, len + 2, 3); R(L.b, lx, y0 - 11, len, 1);
      R(L.k, xa - 2, y0 - 13, 5, 5); R(L.c, xa - 1, y0 - 12, 3, 3); R(L.d, xa - 1, y0 - 12, 1, 1); R(L.k, xa - 2, y0 - 13, 1, 1); R(L.k, xa + 2, y0 - 13, 1, 1); R(L.k, xa - 2, y0 - 9, 1, 1); R(L.k, xa + 2, y0 - 9, 1, 1);
    }
    c.globalAlpha = 1;
  },

  // the count of the slain, top right: it hops and flares as it ticks
  drawKills(c, G, top) {
    if (G.debug) return;
    const L = this.PAL, fresh = this.killT < 0.22, hop = this.killT < 0.07 ? 2 : this.killT < 0.14 ? 1 : 0;
    const left = Touch.on && !G.manual, x = left ? 8 : W - 8, y = (left ? 46 : 20) + top;
    const o = { font: 'display', size: 16, outline: L.k, shadow: L.k, bands: fresh ? [[0.5, '#fff6dc'], [1, L.d]] : this.kills ? [[0.45, L.w], [0.8, L.v], [1, L.u]] : [[1, L.u]] };
    const w = this.width(this.kills, o), tx = left ? x + 15 : x - w;
    this.text(c, this.kills, tx, y - hop, o);
    c.drawImage(this.A.skull, tx - 15, y - 12 - (hop ? 1 : 0));
    // the purse, beside it: a heap of coins and the count, ticking up as coins come in (it hops and flares gold)
    if (typeof Coins === 'undefined' || (!G.run && !this.purse && !G.showPurse)) return;
    const pf = this.purseT < 0.18, ph = this.purseT < 0.06 ? 1 : 0;
    const po = { font: 'display', size: 16, outline: L.k, shadow: L.k, bands: pf ? [[0.5, '#fff6dc'], [1, L.d]] : [[0.45, L.d], [0.8, L.c], [1, L.b]] };
    const pw = this.width(this.purse, po), ptx = left ? tx + w + 18 : tx - 22 - pw;
    this.text(c, this.purse, ptx, y - ph, po);
    c.drawImage(this.A.coin, ptx - 13, y - 11 - ph);
  },

  // a small map of the rooms he has walked into on this floor, top right under the count: each a dark slab with a pale
  // rim, the one he's in rimmed in gold, a blinking mark for him, the way out once he's seen it. A window over the floor
  // follows him (the floors climb north and are tall).
  drawMap(c, G, top) {
    const F = Gen.floor, P = G.player; if (!F || !G.run || !F.rooms || G.debug) return;
    const seen = F.rooms.filter(q => q.entered); if (!seen.length) return;
    const L = this.PAL, R = (col, x, y, w, h) => this.R(c, col, x, y, w, h), k = 1 / 24, mw = 44, mh = 58, x0 = W - mw - 6, y0 = 30 + top;
    const ox = P.x * k - mw / 2, oy = P.y * k - mh * 0.6, here = Gen.roomAt(P.x, P.y);
    c.globalAlpha = 0.78; R('#07050a', x0, y0, mw, mh); c.globalAlpha = 1;
    c.save(); c.beginPath(); c.rect(x0, y0, mw, mh); c.clip();
    const box = q => { const a = Math.round(q.x0 * k - ox), b = Math.round((q.y0 + 40) * k - oy), w = Math.max(3, Math.round((q.x1 - q.x0) * k)), h = Math.max(3, Math.round((q.y1 - q.y0 - 40) * k)); return [x0 + a, y0 + b, w, h]; };
    // the ways between rooms he's seen both ends of
    for (const q of seen) for (const n of q.next || []) if (n.entered && n.id > q.id) {
      const [ax, ay, aw, ah] = box(q), [bx, by, bw, bh] = box(n), mx1 = ax + aw / 2, my1 = ay + ah / 2, mx2 = bx + bw / 2, my2 = by + bh / 2;
      if (Math.abs(mx1 - mx2) < 2) R(L[2], Math.round(mx1) - 1, Math.round(Math.min(my1, my2)), 2, Math.round(Math.abs(my1 - my2)));
      else { R(L[2], Math.round(Math.min(mx1, mx2)), Math.round(my2) - 1, Math.round(Math.abs(mx1 - mx2)), 2); R(L[2], Math.round(mx1) - 1, Math.round(Math.min(my1, my2)), 2, Math.round(Math.abs(my1 - my2))); }
    }
    for (const q of seen) {
      const [x, y, w, h] = box(q), on = q === here;
      R(L.k, x - 1, y - 1, w + 2, h + 2); R(on ? L.c : q.theme && q.theme.dark ? L[2] : L[3], x, y, w, h); R(on ? '#2a1c12' : q.theme && q.theme.dark ? '#0e0b12' : L[1], x + 1, y + 1, w - 2, h - 2);
      if (q.cleared === false && q.enemies && q.enemies.some(e => !e.dead) && !on) R(L.r, x + Math.floor(w / 2), y + Math.floor(h / 2), 1, 1);
    }
    if (F.exit && F.rooms.some(q => q.entered && (q.kind === 'exit' || q.kind === 'boss'))) { const ex = x0 + Math.round(F.exit.x * k - ox), ey = y0 + Math.round(F.exit.y * k - oy); R(L.k, ex - 2, ey - 2, 5, 5); R(L.d, ex - 1, ey - 1, 3, 3); }
    if (Math.floor(this.t * 2.5) % 3) { const px = x0 + Math.round(P.x * k - ox), py = y0 + Math.round(P.y * k - oy); R(L.k, px - 1, py - 1, 3, 3); R(L.w, px, py, 1, 1); }
    c.restore();
    // its frame: thin iron with gold studs at the corners, the edges fading into the dark
    R(L.k, x0 - 1, y0 - 1, mw + 2, 1); R(L.k, x0 - 1, y0 + mh, mw + 2, 1); R(L.k, x0 - 1, y0, 1, mh); R(L.k, x0 + mw, y0, 1, mh);
    R(L[2], x0, y0, mw, 1); R(L[1], x0, y0 + mh - 1, mw, 1);
    for (const [a, b] of [[x0 - 1, y0 - 1], [x0 + mw - 2, y0 - 1], [x0 - 1, y0 + mh - 2], [x0 + mw - 2, y0 + mh - 2]]) { R(L.k, a - 1, b - 1, 5, 5); R(L.c, a, b, 3, 3); R(L.d, a, b, 1, 1); R(L.a, a + 2, b + 2, 1, 1); }
  },

  // the place's name: letters fading up under a rule that draws itself out from the middle
  drawCard(c, G) {
    const K = this.card; if (!K || K.t < 0) return;
    const L = this.PAL, T = K.big ? 4.8 : 3.6, a = Math.min(clamp(K.t / 0.7, 0, 1), clamp((T - K.t) / 0.9, 0, 1)), y = (K.big ? 84 : 76) + (G.manual && G.label ? 14 : 0) + Math.round((1 - easeOutCubic(clamp(K.t / 0.9, 0, 1))) * 4);
    c.globalAlpha = a;
    const tw = this.text(c, K.title, W / 2, y, { font: 'display', size: K.big ? 32 : 24, align: 'center', track: K.big ? 3 : 2, outline: L.k, shadow: L.k, bands: [[0.42, L.w], [0.78, L.v], [1, L.u]] });
    const half = Math.round((tw / 2 + 8) * easeOutCubic(clamp((K.t - 0.2) / 1.1, 0, 1)));
    this.rule(c, W / 2, y + 6, half);
    if (K.sub) { c.globalAlpha = a * clamp((K.t - 0.7) / 0.6, 0, 1); this.text(c, K.sub, W / 2, y + 20, { font: 'label', size: 8, align: 'center', track: 2, col: L.c, outline: L.k }); }
    c.globalAlpha = 1;
  },
  // a gold rule with a stone at its middle
  rule(c, x, y, half, stone) {
    const L = this.PAL, R = (col, a, b, w, h) => this.R(c, col, a, b, w, h);
    if (half > 4) { R(L.k, x - half - 1, y - 1, half * 2 + 2, 3); R(L.b, x - half, y, half * 2, 1); R(L.c, x - half, y, 3, 1); R(L.c, x + half - 3, y, 3, 1); }
    R(L.k, x - 2, y - 3, 5, 7); R(L.k, x - 3, y - 2, 7, 5); R(L.k, x - 4, y - 1, 9, 3);
    R(L.c, x - 1, y - 2, 3, 5); R(L.c, x - 2, y - 1, 5, 3); R(L.c, x - 3, y, 7, 1);
    R(stone || L.R, x - 1, y - 1, 3, 3); R(stone ? L.w : L.S, x - 1, y - 1, 1, 1);
  },

  drawLow(c) {
    if (this.low < 0.02) return;
    c.globalAlpha = this.low * (0.42 + 0.5 * this.beat(this.t)); c.drawImage(this.A.low, 0, 0); c.globalAlpha = 1;
  },
  drawLetterbox(c) {
    const h = Math.round(this.lb); if (h <= 0) return;
    this.R(c, '#050307', 0, 0, W, h); this.R(c, '#050307', 0, H - h, W, h);
  },
  // the dark closing in round where he fell
  drawDark(c, G) {
    const D = this.dead, T0 = D.title === undefined ? 9 : D.title, e = easeInOutQuad(clamp((D.t - 0.35) / (T0 + 0.4), 0, 1));
    const B = D.body || D.cam, sx = B.x - Cam.fx, sy = B.y - Cam.fy - 2;
    this.R(c, `rgba(46,2,6,${(0.26 * e).toFixed(3)})`, 0, 0, W, H);
    const r0 = lerp(320, 30, e), r1 = r0 + lerp(240, 170, e), gr = c.createRadialGradient(sx, sy, r0, sx, sy, r1);
    gr.addColorStop(0, 'rgba(5,3,7,0)'); gr.addColorStop(1, `rgba(5,3,7,${(0.93 * e).toFixed(3)})`);
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
  },
  drawDeath(c, G) {
    // the title rises into place as the body comes to rest; under it how he died (typed in), then what the run came to, the
    // figures counting up one after another; then the call to rise again, breathing slowly
    const D = this.dead, L = this.PAL; if (D.title === undefined) return; const t = D.t - D.title; if (t < 0) return;
    const a = clamp(t / 1.1, 0, 1), y = 88 + Math.round((1 - easeOutCubic(clamp(t / 1.3, 0, 1))) * 6);
    c.globalAlpha = a;
    const tw = this.text(c, 'THE OATH IS BROKEN', W / 2, y, { font: 'display', size: 32, align: 'center', track: 3, outline: L.k, shadow: L.k, bands: [[0.4, '#d8362c'], [0.75, L.R], [1, L.r]] });
    const ru = Math.round((tw / 2 + 10) * easeOutCubic(clamp((t - 0.3) / 1.2, 0, 1)));
    this.rule(c, W / 2, y + 7, ru, L.u);
    if (t > 0.3 && t < 1.5 && ru > 2) { c.globalAlpha = 1 - clamp((t - 0.9) / 0.6, 0, 1); this.R(c, '#fff0c8', W / 2 - ru, y + 7, 2, 1); this.R(c, '#fff0c8', W / 2 + ru - 2, y + 7, 2, 1); }
    if (D.epi) {
      const n = Math.floor(clamp((t - 0.55) / 0.035, 0, D.epi.length));
      c.globalAlpha = 1; if (n > 0) { const ow = this.width ? this.width(D.epi, { font: 'label', size: 8, track: 2 }) : 0; this.text(c, D.epi.slice(0, n), W / 2 - ow / 2, y + 21, { font: 'label', size: 8, track: 2, col: '#c86a5a', outline: L.k }); }
    }
    const cnt = (v, t0) => Math.round(v * easeOutCubic(clamp((t - t0) / 0.6, 0, 1)));
    const tm = cnt(D.time, 1.6), mm = Math.floor(tm / 60), ss = Math.floor(tm % 60), kl = cnt(D.kills, 1.2), cn = cnt(D.coins, 1.4);
    const line = (D.depth ? 'DEPTH ' + D.depth + '    ' : '') + kl + (D.kills === 1 ? ' DEMON' : ' DEMONS') + ' SLAIN    ' + (D.coins ? cn + (D.coins === 1 ? ' COIN' : ' COINS') + ' FOUND    ' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss + ' ENDURED';
    c.globalAlpha = clamp((t - 1.1) / 0.6, 0, 1);
    this.text(c, line, W / 2, y + (D.epi ? 35 : 23), { font: 'label', size: 8, align: 'center', track: 1, col: L.v, outline: L.k });
    if (t > 2.2) {
      c.globalAlpha = clamp((t - 2.2) / 0.6, 0, 1) * (0.55 + 0.45 * Math.sin(this.t * 2.4) ** 2);
      this.text(c, Touch.on ? 'TAP ATTACK TO RISE AGAIN' : 'PRESS R OR CLICK TO RISE AGAIN', W / 2, H - 42, { font: 'label', size: 8, align: 'center', track: 1, col: L.w, outline: L.k });
    }
    c.globalAlpha = 1;
  },

  // the hotbar: six iron slots on a rail along the bottom edge, on the keys 5 6 7 8 9 0 (the key cut small in each slot's
  // foot). A stone over each shows it can be used (over a draught's slot, one small stone for each he carries, of three); a
  // shade drains out of a slot as its cooldown runs, with a bright line at its edge, and the slot flashes when it's ready
  // again; a gauge along a slot's foot shows a draught's time left, the beam's charge, the iron skin's blows to come.
  SLOTGEM: { heal: ['#e55a48', '#b9241f'], str: ['#c9a0f0', '#8a5ad0'], haste: ['#eef6a8', '#9ab830'], iron: ['#dbe2ea', '#8a92a2'],
    beam: ['#f0dcff', '#b060f8'], weight: ['#b8d0ff', '#4a6ad0'], thorns: ['#f08a70', '#a8322a'], chains: ['#dbe2ea', '#6a6e7e'] },
  drawHotbar(G, c) {
    const I = Items, A = this.A, L = this.PAL, R = (col, x, y, w, h) => this.R(c, col, x, y, w, h);
    const S = 30, gap = 4, n = 6, tw = n * S + (n - 1) * gap, x0 = Math.round(W / 2 - tw / 2), y0 = H - S - 5;
    // the rail they're set in
    R(L.k, x0 - 9, y0 + S - 9, tw + 18, 6); R(L[2], x0 - 8, y0 + S - 8, tw + 16, 1); R(L[1], x0 - 8, y0 + S - 7, tw + 16, 2); R(L[0], x0 - 8, y0 + S - 5, tw + 16, 1);
    for (const s of [-1, 1]) { const ex = s < 0 ? x0 - 12 : x0 + tw + 9; R(L.k, ex, y0 + S - 8, 3, 4); R(L.c, s < 0 ? ex + 1 : ex, y0 + S - 7, 2, 2); R(L.a, s < 0 ? ex + 2 : ex, y0 + S - 6, 1, 1); }
    for (let i = 0; i < n; i++) {
      const q = I.slots && I.slots[i], k = q && q.k, draught = q && I.isDraught(k);
      const sh = I.refuse && I.refuse.slot === i ? Math.round(Math.sin(I.refuse.t * 70) * 1.6) : 0;      // a slot that can't answer shudders
      const x = x0 + i * (S + gap) + sh, fl = this.slotFlash[i], gem = this.SLOTGEM[k] || [L.w, L.v];
      const on = !!q && (draught ? I.active(k) : k === 'beam' ? I.out : k === 'weight' ? !!I.well : !!(typeof Books !== 'undefined' && Books.active && Books.active(k)));
      const have = !!q && (!draught || q.n > 0 || on), ready = have && I.ready(i, G), cdF = q ? I.cdFrac(i) : 0;
      c.drawImage(on ? A.slotOn : A.slot, x, y0);
      if (have) { c.globalAlpha = draught && q.n <= 0 ? 0.45 : 1; I.icon(c, x + 5, y0 + 4, k, G.time); c.globalAlpha = 1; }
      else if (sh) { c.globalAlpha = 0.5; R('#2a0a10', x + 4, y0 + 4, S - 8, S - 8); c.globalAlpha = 1; }
      if (cdF > 0 && have && !on) {                            // cooling: the shade, and the line where it stands
        const hh = Math.max(1, Math.round((S - 8) * clamp(cdF, 0, 1)));
        c.globalAlpha = 0.74; R('#06040a', x + 4, y0 + 4, S - 8, hh); c.globalAlpha = 1; R(L.c, x + 4, y0 + 3 + hh, S - 8, 1);
      }
      // a charge, or time left: a gauge along the foot of the slot
      const bar = !q ? undefined : k === 'str' && on ? I.strT / I.STR_TIME : k === 'haste' && on ? I.hasteT / I.HASTE_TIME : k === 'iron' && on ? I.ironT / I.IRON_TIME : k === 'beam' && (I.out || I.beam < 1) ? I.beam : undefined;
      if (bar !== undefined) {
        R(L.k, x + 4, y0 + S - 8, S - 8, 4); const bw = Math.round((S - 10) * clamp(bar, 0, 1));
        R('#1a1420', x + 5, y0 + S - 7, S - 10, 2); if (bw > 0) { R(gem[0], x + 5, y0 + S - 7, bw, 1); R(gem[1], x + 5, y0 + S - 6, bw, 1); }
      }
      if (fl < 0.22 && ready) { c.globalAlpha = 0.6 * (1 - fl / 0.22); R('#fff6dc', x + 4, y0 + 4, S - 8, S - 8); c.globalAlpha = 1; }
      // the key, small in the slot's lower right
      this.text(c, I.LABEL[i], x + S - 6, y0 + S - 4, { font: 'tiny', size: 8, col: ready ? L.v : L[3], align: 'center', shadow: L.k });
      // the stones over the slot
      if (draught) for (let j = 0; j < I.MAX; j++) {
        const px = x + S / 2 - 7 + j * 5, full = j < q.n, gl = full && ready;
        R(L.k, px - 1, y0 - 2, 5, 3); R(L.k, px, y0 - 3, 3, 5);
        R(gl ? gem[1] : full ? L[3] : L[1], px, y0 - 2, 3, 3); R(gl ? gem[0] : full ? L[4] : L[2], px, y0 - 2, 1, 1); if (!full) R(L[0], px + 1, y0 - 1, 1, 1);
      } else if (q) {
        const gx = x + S / 2 - 3;
        R(L.k, gx, y0 - 2, 6, 4); R(L.k, gx + 1, y0 - 3, 4, 6);
        R(ready ? gem[1] : L[1], gx + 1, y0 - 1, 4, 2); R(ready ? gem[1] : L[1], gx + 2, y0 - 2, 2, 4); R(ready ? gem[0] : L[2], gx + 2, y0 - 2, 1, 2); R(ready ? gem[0] : L[2], gx + 1, y0 - 1, 1, 1);
      }
    }
  },
  // the dungeon's part of it: the key hung under the health bar once he has it, and the word at the locked door
  drawDungeon(G, c) {
    const S = G.dl.s, L = this.PAL, R = (col, x, y, w, h) => this.R(c, col, x, y, w, h);
    if (S.key.taken && !S.door.unlocked && this.keyAt) {
      const { x, y } = this.keyAt;
      R(L.k, x, y - 1, 20, 11); R(L.k, x - 1, y, 22, 9); R(L[1], x, y, 20, 9); R(L[3], x, y, 20, 1); R(L[0], x + 1, y + 1, 18, 7); R('#0e0b12', x + 1, y + 1, 18, 1);
      c.drawImage(Pack.dungeon.key, x + 3, y + 1);
    }
    if (this.hintT > 0) {
      const o = { font: 'label', size: 8, col: L.w }, s = 'LOCKED.  IT NEEDS A KEY.', tw = this.width(s, o), w = tw + 30, x = Math.round(W / 2 - w / 2), y = H - 62 + Math.round((1 - this.hintT) * 4);
      c.globalAlpha = this.hintT;
      R(L.k, x + 2, y, w - 4, 15); R(L.k, x, y + 2, w, 11); R(L.k, x + 1, y + 1, w - 2, 13);
      R(L[2], x + 2, y + 1, w - 4, 13); R(L[2], x + 1, y + 2, w - 2, 11); R(L[3], x + 2, y + 1, w - 4, 1); R(L[1], x + 2, y + 13, w - 4, 1);
      R(L.k, x + 3, y + 3, w - 6, 9); R(L[0], x + 4, y + 4, w - 8, 7);
      c.drawImage(this.A.lock, x + 7, y + 2);
      this.text(c, s, x + 22, y + 11, o);
      c.globalAlpha = 1;
    }
  },

  // the whole of it, over the finished picture
  hud(G, c) {
    const P = G.player, D = this.dead, L = this.PAL; if (!P || !this.A) return;
    const top = G.manual && G.label ? (G.sub ? 20 : 11) : 0;                 // tests keep their two lines of caption at the top left
    this.drawLow(c); this.drawLetterbox(c); if (D) this.drawDark(c, G);
    const a = (D ? clamp(1 - (D.t - 0.3) / 0.8, 0, 1) : 1) * (1 - (this.cineK || 0));     // the HUD leaves as he dies, and for a cinematic
    if (a > 0) {
      const h = a < 1 ? this.lctx : c; if (a < 1) h.clearRect(0, 0, W, H);
      this.drawHealth(h, G, 5, 5 + top);
      if (G.dl) G.dl.hud(G, h);
      if (!G.manual || G.showItems) Items.hud(G, h);
      this.drawBoss(h, G, top);
      this.drawKills(h, G, top);
      this.drawMap(h, G, top);
      if (a < 1) { c.globalAlpha = a; c.drawImage(this.layer, 0, 0); c.globalAlpha = 1; }
    }
    if (a > 0.5 && this.toasts && this.toasts.length) { c.globalAlpha = 1; this.drawToasts(c, G); }
    this.drawCard(c, G); if (D) this.drawDeath(c, G);
    if (G.label) { this.text(c, G.label, 6, 11, { font: 'tiny', size: 8, col: L.w, shadow: L.k }); if (G.sub) this.text(c, G.sub, 6, 20, { font: 'tiny', size: 8, col: '#9a90a0', shadow: L.k }); }
    if (G.debug) {
      const keys = Object.keys(TUNE);
      c.fillStyle = 'rgba(8,6,10,0.88)'; c.fillRect(W - 122, 3, 119, keys.length * 7 + 14);
      this.text(c, '[ ] select    - = adjust', W - 118, 11, { font: 'tiny', size: 8, col: L.v });
      keys.forEach((k, i) => this.text(c, k + ': ' + (+TUNE[k].toFixed(3)), W - 118, 19 + i * 7, { font: 'tiny', size: 8, col: i === G.sel ? L.d : '#8a8090' }));
    }
  },
};

// ------------------------------------------------------------------ wiring it in
// (this file loads last: it replaces or wraps what it changes, and edits nothing else)
{
  // the sprites wait for the fonts, so the first frame is already drawn in them
  const fonts = UI.loadFonts(), load0 = Pack.load;
  Pack.load = function (done) { load0.call(this, () => { UI.build(); fonts.then(done, done); }); };

  const setup0 = Game.setup;
  Game.setup = function (o) { setup0.call(this, o); UI.reset(this); };
  const onKill0 = Game.onKill;
  Game.onKill = function (e, A) { UI.kills++; UI.killT = 0; return onKill0.call(this, e, A); };

  Game.hud = function (c) { UI.hud(this, c); };
  Items.hud = function (G, c) { UI.drawHotbar(G, c); };
  DunLogic.hud = function (G, c) { UI.drawDungeon(G, c); };

  // DEATH. At zero the knight dies. Scripted tests (Game.manual) keep the lab's old refill unless they set Game.allowDeath.
  const hurt0 = Knight.prototype.hurt;
  Knight.prototype.hurt = function (G, dmg, ang) {
    if (!this.alive) return false;
    const before = this.hp, hit = hurt0.call(this, G, dmg, ang);
    if (hit && before - dmg <= 0 && (!G.manual || G.allowDeath)) UI.die(G, this, ang, dmg);
    return hit;
  };
  // a dead knight does nothing and isn't drawn (his body is the gore system's now)
  const kUpdate = Knight.prototype.update;
  // (dead, he goes down on his death frames: KnightDeath, src/player.js; its clock runs on the real time, eased in)
  Knight.prototype.update = function (dt, G) {
    if (!this.alive) { this.t += dt; this.iframes = 0; this.flash = 0; if (this.dying) KnightDeath.update(G, this, G.slow > 0 ? dt / (G.slowScale || 1) : dt); return; }
    return kUpdate.call(this, dt, G);
  };
  for (const k of ['draw', 'drawShadow', 'drawAim', 'drawCooldown']) {
    const f = Knight.prototype[k];
    Knight.prototype[k] = function (...a) { if (this.alive) return f.apply(this, a); if (this.dying && k === 'draw') KnightDeath.draw(a[0], this); if (this.dying && k === 'drawShadow') KnightDeath.drawShadow(a[0], this); };
  }
  // the camera, once he is dead, follows UI.dead.cam (easing off and settling on the body) instead of him
  const cam0 = Cam.update; Cam.update = function (dt, tx, ty, b) { const D = UI.dead; if (D && D.cam) { tx = D.cam.x; ty = D.cam.y; } return cam0.call(this, dt, tx, ty, b); };
  // what is dealing a blow, for how he dies: flame and bile burn, the crusher and falling stone crush, the pit's fall breaks,
  // the great beasts throw him (UI.cause while their update runs)
  const causeOn = (o, m, cause, of) => { if (!o || typeof o[m] !== 'function') return; const f = o[m]; o[m] = function () { const c0 = UI.cause, o0 = UI.causeOf; UI.cause = cause; UI.causeOf = of; try { return f.apply(this, arguments); } finally { UI.cause = c0; UI.causeOf = o0; } }; };
  const glob = n => { try { return eval(n); } catch (e) { return undefined; } };
  for (const [n, cause, of] of [['FlameRow', 'burn', 'fire'], ['Crusher', 'crush', 'wall'], ['FloodWave', 'burn', 'bile'], ['BilePool', 'burn', 'bile'], ['Sludge', 'burn', 'bile'],
    ['Ram', 'big'], ['Brute', 'big'], ['BlobBoss', 'big'], ['MonolithBoss', 'big'], ['ShockRing', 'big'], ['Burrow', 'big']]) { const C = glob(n); if (C && C.prototype) causeOn(C.prototype, 'update', cause, of); }
  for (const [n, cause, of] of [['Rockfall', 'crush', 'stone'], ['Bile', 'burn', 'bile'], ['Pits', 'fall', 'pit']]) causeOn(glob(n), 'update', cause, of);
  const outline0 = Game.behindOutline; Game.behindOutline = function (c) { if (this.player.alive) outline0.call(this, c); };
  const bodies0 = Game.bodies; Game.bodies = function () { if (this.player.alive) bodies0.call(this); };
  const items0 = Items.update; Items.update = function (G, dt) { if (G.player.alive) return items0.call(this, G, dt); this.cd = Math.max(0, this.cd - dt); this.wellCd = Math.max(0, this.wellCd - dt); };

  const update0 = Game.update;
  Game.update = function (dt) {
    if (this.paused) return update0.call(this, dt);
    if (UI.dead) {
      this.waveT = 0;                                              // no new wave comes for a dead man
      for (const e of this.enemies) e.dummy = true;                // and what's here loses interest in him
      const again = Input.pressed.has('Enter') || Input.pressed.has('Space') || Input.buf.attack >= TUNE.bufferTime - 1e-6;
      if (!this.manual && UI.dead.title !== undefined && UI.dead.t > UI.dead.title + 1.9 && again) { Input.buf.attack = 0; this.sandbox(); }
    }
    const r = update0.call(this, dt);
    UI.tick(this, dt);
    return r;
  };

  // ---------------------------------------------------------------- tests
  // the HUD at work: the ram in the boss chamber with a pack of demons, both draughts drunk, the Book of Weight read
  TESTS.ui = function ({ S, press, aimAt, goTo, at }) {
    this.enterDungeon({ px: 480, py: 520 }); this.showItems = true; this.uiTitles = true; this.player.hp = 78;
    this.label = 'TEST 25  the HUD'; this.sub = 'health and its ghost, the weapon medallion, the hotbar, the boss bar through its stages, the kill count, a title card';
    this.enemies.push(new Ram(480, 380, { hp: 300 }));
    for (const [x, y] of [[400, 470], [560, 470], [480, 590]]) { const e = new Demon(x, y, { hp: 30 }); e.cd = 0.4; this.enemies.push(e); }
    TESTS.bot.call(this, S, press, aimAt, goTo, { range: 30 });
    const bot = this.scriptTick, key = (c, on) => { if (on) { Input.keys.add(c); Input.pressed.add(c); } else Input.keys.delete(c); };
    this.scriptTick = t => {
      bot(t);
      at(3.0, 's', () => key('Digit6', true)); at(3.2, 's2', () => key('Digit6', false));
      at(9.5, 'w', () => key('Digit8', true)); at(9.7, 'w2', () => key('Digit8', false));
      at(12.4, 'h', () => key('Digit5', true)); at(12.6, 'h2', () => key('Digit5', false));
      at(14, 'q', () => { Input.weapon = 'halberd'; });
    };
  };
  // kit: what he carries. In the pillar room with only the sword (as in a run): he walks over a flail (a free hand: it's
  // carried), then to a halberd (both hands full: E takes it, the flail drops at his feet), Q swaps, 1 and 2 take each hand.
  // Then he rolls until he is winded (the last roll is refused: the bar flashes, he shakes his head, he puffs), swings tired
  // at a demon, drinks each draught in turn (healing, strength, quicksilver, iron skin: the demon's blows ring off), reads
  // the books, and walks through a scatter of coins.
  TESTS.kit = function ({ S, press, aimAt, goTo, at }) {
    this.enterDungeon({ px: 480, py: 2600, seed: 41 }); this.showItems = true; this.stamina = true; this.showPurse = true;
    this.label = 'TEST  kit'; this.sub = 'two weapons carried (pick up, swap, Q, 1 2), stamina to empty, the six slots and each draught, coins';
    const P = this.player, A = this.arena, G = this; Loot.forced = true;
    P.has = { sword: true, flail: false, halberd: false, javelin: false }; P.spears = 0; P.hp = 70;
    Items.slots[0].n = 2;
    Loot.drop(A, 430, 2560, 'flail'); Loot.drop(A, 548, 2556, 'halberd');
    const key = (c, on) => { if (on) { Input.keys.add(c); Input.pressed.add(c); } else Input.keys.delete(c); };
    let ph = 'flail', T = 0, wait = 0, n = 0, e = null; G.kitLog = [];
    const log = w => G.kitLog.push([w, Math.round(G.t * 10) / 10, P.weapon, (P.carry || []).join('+'), Math.round(P.st)]);
    this.scriptTick = t => {
      T += DT; for (const k of ['KeyE', 'KeyQ'].concat(Items.KEYS)) key(k, false);
      if (wait > 0) { wait -= DT; S.move = { x: 0, y: 0 }; return; }
      if (ph === 'flail') { aimAt(P.x, P.y - 40); if (goTo(430, 2560, 2)) { ph = 'halb'; wait = 0.8; log('flail'); } return; }
      if (ph === 'halb') { if (goTo(548, 2556, 2)) { key('KeyE', true); ph = 'swap'; wait = 1.0; T = 0; } return; }
      if (ph === 'swap') {
        if (n === 0) log('halberd');
        const ks = ['KeyQ', 'Digit1', 'Digit2', 'KeyQ']; if (n >= ks.length) { ph = 'roll'; n = 0; T = 0; return; }
        Input._wkey = ks[n]; Input.weapon = Input.weapon || null; n++; wait = 0.7; S.move = { x: 0, y: 0 }; log(ks[n - 1]); return;
      }
      if (ph === 'roll') {
        const dirs = [[-1, 0], [1, 0], [-1, 0], [1, 0], [-1, 0], [1, 0], [-1, 0]];
        if (n >= dirs.length) { ph = 'tired'; T = 0; n = 0; e = new Demon(440, 2600, { hp: 80 }); e.cd = 2.5; G.enemies.push(e); return; }
        S.move = { x: dirs[n][0], y: dirs[n][1] }; aimAt(P.x + dirs[n][0] * 40, P.y);
        if (T > 0.42) { press('roll'); n++; T = 0; log('roll'); }
        return;
      }
      if (ph === 'tired') {
        aimAt(e.x, e.y - 10); const d = Math.hypot(e.x - P.x, e.y - P.y);
        if (d > 24) goTo(e.x, e.y, 3); else S.move = { x: 0, y: 0 };
        if (d < 32 && Math.floor(T / 0.45) !== Math.floor((T - DT) / 0.45)) { press('attack'); log('swing'); }
        if (T > 3.2) { ph = 'drink'; n = 0; T = 0; }
        return;
      }
      if (ph === 'drink') {
        S.move = { x: 0, y: 0 }; aimAt(e && !e.dead ? e.x : P.x, e && !e.dead ? e.y - 10 : P.y + 40);
        const order = [0, 1, 4, 'dash', 5];
        if (order[n] === 'dash') {                                    // quick on his feet under the haste: a loop and two rolls
          const a = T * 2.6; S.move = { x: Math.cos(a), y: Math.sin(a) }; aimAt(P.x + Math.cos(a) * 40, P.y + Math.sin(a) * 40);
          if (Math.abs(T - 1.2) < DT / 2 || Math.abs(T - 2.2) < DT / 2) press('roll');
          if (T > 3.2) { n++; T = 1.4; } return;
        }
        if (T > 1.4) { if (n >= order.length) { ph = 'iron'; T = 0; return; } Items.cd = 0; key(Items.KEYS[order[n]], true); log('drink ' + Items.slots[order[n]].k); n++; T = 0; }
        if (e && !e.dead && Math.hypot(e.x - P.x, e.y - P.y) < 30 && Math.floor(T / 0.3) !== Math.floor((T - DT) / 0.3)) press('attack');
        return;
      }
      if (ph === 'iron') {                                           // the demon gets its blows in: they ring off
        S.move = { x: 0, y: 0 };
        if (!e || e.dead) { e = new Demon(P.x + 40, P.y, { hp: 400 }); e.cd = 0.3; G.enemies.push(e); }
        aimAt(e.x, e.y - 10);
        if (Items.ironN <= 0 || T > 9) { log('iron gone'); e.hp = 30; ph = 'kill'; T = 0; }
        return;
      }
      if (ph === 'kill') {
        aimAt(e.x, e.y - 10); const d = Math.hypot(e.x - P.x, e.y - P.y);
        if (d > 24) goTo(e.x, e.y, 3); else S.move = { x: 0, y: 0 };
        if (d < 34 && Math.floor(T / 0.3) !== Math.floor((T - DT) / 0.3)) press('attack');
        if (e.dead || T > 5) { ph = 'books'; T = 0; n = 0; Coins.drop(P.x + 30, P.y - 30, 38, { z: 16 }); }
        return;
      }
      if (ph === 'books') {
        S.move = { x: 0, y: 0 }; aimAt(P.x + 60, P.y - 20);
        if (n === 0 && T > 0.5) { key('Digit8', true); n++; log('weight'); }
        if (n === 1 && T > 2.4) { if (typeof Books !== 'undefined' && Books.use) { Items.slots[4] = { k: 'thorns', n: 1 }; Items.slots[5] = { k: 'chains', n: 1 }; key('Digit9', true); log('thorns'); } n++; }
        if (n === 2 && T > 4.2) { if (typeof Books !== 'undefined' && Books.use) { key('Digit0', true); log('chains'); } n++; }
        if (n === 3 && T > 5.5) { ph = 'coins'; T = 0; }
        return;
      }
      if (ph === 'coins') { aimAt(P.x, P.y - 40); if (goTo(510, 2560, 2) || T > 3) { ph = 'done'; log('coins ' + Coins.n); } return; }
      S.move = { x: 0, y: 0 };
    };
  };
  // death2: each way he can die, one after another (six seconds each), in a different look, weapon and facing: struck down
  // from the front (plate, sword), thrown by a great blow (mail, halberd), burned (brigandine, flail), crushed (leather, javelin)
  TESTS.death2 = function ({ S, press, aimAt, goTo, at }) {
    const G = this, LIST = [['front', 'plate', 'sword', 0.4], ['thrown', 'mail', 'halberd', 2.6], ['burn', 'brig', 'flail', -1.2], ['crush', 'leather', 'spear', 1.9]];
    let cur = -1;
    const scene = k => {
      const [kind, look, wpn, ang] = LIST[k];
      G.setup({ arena: testArena({ trees: [], torches: [[250, 150], [420, 290]] }), px: 330, py: 215, seed: 17 + k, weapon: wpn });
      G.allowDeath = true; G.deathKind = kind; G.player.wear(look); G.player.aim = ang + Math.PI;
      G.label = 'TEST  death2  ' + (k + 1) + '/4  ' + kind.toUpperCase(); G.sub = 'his death by how he died: ' + look + ', ' + wpn;
      if (kind === 'burn') FX.ember(330, 200, 10, 30);
      const d = new Demon(330 - Math.cos(ang) * 30, 215 - Math.sin(ang) * 20, { dummy: true, hp: 60 }); if (kind === 'front' || kind === 'thrown') G.enemies.push(d);
    };
    this.scriptTick = t => {
      const k = Math.min(LIST.length - 1, Math.floor(t / 6));
      if (k !== cur) { cur = k; scene(k); G.segT = t; }
      S.move = { x: 0, y: 0 }; const ang = LIST[k][3], P = G.player;
      if (P.alive) aimAt(P.x - Math.cos(ang) * 40, P.y - Math.sin(ang) * 40);
      if (P.alive && t - G.segT > 0.6) P.hurt(G, 999, ang);
    };
  };
  // gore2: cutting things in half, everything that comes loose falls. A row of demons (facing every way; a sweep through the
  // body, a halberd's chop, a flail's crush, a limb, a head), gullets, a bloater, and three of the Forsworn,
  // each killed in turn by the blow named over it: every piece of a frame that is no longer joined to the piece it went with
  // (an arm hanging past the cut, a hand by the hip) drops away as a gib of its own and lies bleeding from where it was cut.
  TESTS.gore2 = function ({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena({ trees: [], rocks: [], torches: [[120, 300], [540, 210]] }), px: 330, py: 286, seed: 23 });
    this.label = 'TEST  gore2'; this.sub = 'cut in half: what comes loose falls (arms, hands, horns), every enemy, every blow';
    const P = this.player; P.invuln = true; if (typeof srand === 'function') srand(5);
    const B = { sweep: { death: 'sweep', weapon: 'sword', style: 'bisect' }, chop: { death: 'chop', weapon: 'halberd', style: 'split' }, crush: { death: 'crush', weapon: 'flail', style: 'crush' },
      limb: { death: 'sweep', weapon: 'sword', style: 'limb' }, decap: { death: 'sweep', weapon: 'sword', style: 'decap', finisher: true } };
    const L = [];
    const add = (e, row, blow, cut) => { e.dummy = true; e.face = angOfRow(row); e.row = row; e.hp = e.maxHp = 999; this.enemies.push(e); L.push({ e, blow, cut }); };
    [['sweep', 0], ['sweep', 2], ['sweep', 6], ['chop', 1], ['crush', 3], ['limb', 7], ['decap', 5], ['sweep', 4]].forEach(([b, r], k) => add(new Demon(134 + k * 56, 212), r, b, k % 2 ? Math.PI : 0));
    [['sweep', 0], ['chop', 2], ['crush', 6]].forEach(([b, r], k) => add(new Gullet(130 + k * 46, 280), r, b, k % 2 ? 0 : Math.PI));
    add(new Bloater(470, 282), 1, 'sweep', 0);
    if (typeof Brute !== 'undefined') [['sweep', 0], ['chop', 2], ['sweep', 6]].forEach(([b, r], k) => add(new Brute(190 + k * 140, 386, {}), r, b, k % 2 ? 0 : Math.PI));
    this.gore2 = L;
    this.scriptTick = t => {
      S.move = { x: 0, y: 0 }; aimAt(P.x, P.y + 40);
      L.forEach((q, k) => at(0.6 + k * 0.45, 'g' + k, () => {
        const e = q.e; if (e.dead) return; const away = Math.atan2(e.y - P.y, e.x - P.x) || 0;
        e.hp = 1; e.hurt(this, Object.assign({ dmg: 999, kb: 140, heavy: true, stop: 2, shake: 0.2, kick: 1 }, B[q.blow]), q.cut, away);
      }));
    };
  };
  // death: a knight with little left in him, two demons, no defence. The second blow kills him: hit-stop, slow motion, he
  // drops, the dark closes in, and the death screen comes up.
  TESTS.death = function ({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena({ trees: [], torches: [[250, 130], [430, 300]] }), px: 320, py: 215, seed: 17 });
    this.allowDeath = true; this.player.hp = 26;
    this.label = 'TEST 26  death'; this.sub = 'the low-health beat, the killing blow, the fall, the dark, the death screen';
    const a = new Demon(372, 215, { hp: 60 }), b = new Demon(262, 228, { hp: 60 }); a.cd = 0.5; b.cd = 1.9; this.enemies.push(a, b);
    this.scriptTick = t => { S.move = { x: 0, y: 0 }; aimAt(372, 205); };
  };
}
