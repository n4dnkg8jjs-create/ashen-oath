// FEEL — the four inventory slots at the bottom of the screen, and what's in them.
//   5  a healing draught: one use; mends 45 over a second and a half
//   6  a strength draught: one use; twelve seconds of harder blows under a black aura, and it eats at his health while it lasts
//   7  an ancient book, the Book of the Beam: held open, it throws a beam the way he aims (it swings round slowly, and he
//      walks slowly); it burns what it crosses. Its pages hold about three seconds, and fill again when it's shut.
//   8  a second book's place, empty for now
// The two draughts share a cooldown: one can't be drunk straight after the other. R (reset) refills them in the lab.
'use strict';

const Items = {
  reset() { this.heal = 1; this.str = 1; this.cd = 0; this.healT = 0; this.strT = 0; this.beam = 1; this.beaming = false; this.bang = 0; this.tick = 0; this.end = null; },
  POTION_CD: 6, STR_TIME: 12, STR_MULT: 1.6,
  update(G, dt) {
    const P = G.player, K = Input.pressed; this.cd = Math.max(0, this.cd - dt);
    if (K.has('Digit5') && this.heal && this.cd <= 0 && P.hp < P.maxHp) { this.heal = 0; this.cd = this.POTION_CD; this.healT = 1.5; Audio2.play('heal'); FX.ring(P.x, P.y - 12, 2, 22, 0.4, '#ff8a8a'); }
    if (K.has('Digit6') && this.str && this.cd <= 0) { this.str = 0; this.cd = this.POTION_CD; this.strT = this.STR_TIME; Audio2.play('charged'); Audio2.play('growl', 0.6); Cam.shake(0.3); FX.ring(P.x, P.y - 12, 4, 40, 0.5, '#2a1830'); }
    if (this.healT > 0) { this.healT -= dt; P.hp = Math.min(P.maxHp, P.hp + 30 * dt); if (G.frame % 4 === 0) FX.sparks.push({ x: P.x + rr(-7, 7), y: P.y - rr(2, 24), vx: 0, vy: -40, life: 0.3, col: '#ff9a9a' }); }
    if (this.strT > 0) {                    // the black aura: dark motes rising round him, and his health draining to pay for it
      this.strT -= dt; P.hp = Math.max(1, P.hp - 2.2 * dt);
      if (G.frame % 2 === 0) FX.dust.push({ x: P.x + rr(-9, 9), y: P.y + rr(-3, 2), z: rr(0, 6), vx: rr(-6, 6), vy: 0, vz: rr(30, 60), r: rr(1.2, 2.4), life: 0.5, max: 0.5, col: '#0c0810' });
    }
    // the book of the beam
    const want = Input.keys.has('Digit7') && this.beam > 0.02 && P.alive && P.state === 'move';
    if (want && !this.beaming) { this.bang = P.aim; Audio2.play('cast'); }
    this.beaming = want; P.bookOut = want;
    if (!want) { this.beam = Math.min(1, this.beam + dt / 5); this.end = null; return; }
    this.beam -= dt / 3; P.slow = 0.1;
    this.bang += clamp(angDiff(this.bang, P.aim), -2.4 * dt, 2.4 * dt);
    P.face = this.bang; P.row = rowOf(this.bang);                 // he turns with the book: it's always held out the way the beam goes
    const bp = P.bookPos(), c = Math.cos(this.bang), s = Math.sin(this.bang), ox = bp.x + c * 13, oy = bp.y - 5 + s * 6, gy = P.y - oy;     // (gy: how far the beam rides above the floor)
    let L = 0; for (; L < 330; L += 3) if (G.arena.solid(ox + c * L, oy + gy + s * L)) break;        // as far as the first wall
    this.o = [ox, oy]; this.end = [ox + c * L, oy + s * L]; this.gy = gy;
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.1;
      for (const e of G.enemies) {
        if (e.dead || e.untargetable) continue;
        const ex = e.x - ox, ey = e.y - gy - oy, t = ex * c + ey * s; if (t < 0 || t > L) continue;
        if (Math.abs(-ex * s + ey * c) > e.r + 12) continue;
        e.hurt(G, { dmg: Math.round(7 * (this.strT > 0 ? this.STR_MULT : 1)), kb: 40, z: (e.hitZ || 14), death: 'impale', weapon: 'beam' }, this.bang, this.bang);
        FX.spark(e.x, e.y - (e.hitZ || 14), this.bang + rr(-1.4, 1.4), 4, 190, '#e8c8ff'); Light.flash(e.x, e.y - 14, 34, '190,120,255', 0.12);
      }
      FX.spark(this.end[0], this.end[1], this.bang + Math.PI, 5, 200, '#d8a8ff'); FX.spark(ox + c * rr(20, L), oy + s * rr(20, L), this.bang + rr(-1.5, 1.5), 1, 90, '#c890ff'); Audio2.play('orb', 1.4); Cam.shake(0.05);
    }
    if (G.frame % 3 === 0) for (let q = 0.3; q <= 1; q += 0.35) Light.flash(ox + c * L * q, oy + gy + s * L * q, 54, '110,60,170', 0.06);
  },
  dmg(A) { return this.strT > 0 ? Object.assign({}, A, { dmg: Math.round(A.dmg * this.STR_MULT), kb: (A.kb || 100) * 1.2 }) : A; },
  // in the world: the black aura under and round him, and the beam
  drawUnder(G, c) {
    if (this.strT <= 0) return; const P = G.player, k = Math.min(1, this.strT / 1.5);
    c.globalAlpha = 0.5 * k; c.fillStyle = '#07050a';
    for (let y = -5; y <= 5; y++) { const hw = Math.round(Math.sqrt(1 - (y / 5.5) ** 2) * (13 + Math.sin(G.time * 6) * 1.5)); c.fillRect(Math.round(P.x) - hw, Math.round(P.y) + y, hw * 2, 1); }
    c.globalAlpha = 1;
  },
  // the book, seen from above and turned the way he faces: a thick tome lying open across his hands, its spine pointing ahead,
  // two cream pages ruled with script, gilt corners on a violet cover, a sign burning on the page while it's read
  drawBook(c, p, a, t) {
    const ux = Math.cos(a), uy = Math.sin(a) * 0.7, vx = -Math.sin(a), vy = Math.cos(a) * 0.7, det = ux * vy - uy * vx || 1e-6, HL = 5.2, HW = 8.2;
    const lit = this.beaming, flip = Math.floor(t * 9) % 4;
    for (let pass = 0; pass < 2; pass++) for (let y = -11; y <= 13; y++) for (let x = -12; x <= 12; x++) {
      const yy = y - (pass ? 0 : 2), s_ = (x * vy - yy * vx) / det, w = (ux * yy - uy * x) / det;      // along the spine, across the pages
      if (Math.abs(s_) > HL || Math.abs(w) > HW) continue;
      let col;
      if (!pass) col = (Math.abs(s_) > HL - 0.9 || Math.abs(w) > HW - 0.9) ? '#0c0612' : '#cdbf9c';             // the block of pages and the cover's edge, below
      else if (Math.abs(s_) > HL - 1 || Math.abs(w) > HW - 1) col = (Math.abs(s_) > HL - 2.2 && Math.abs(w) > HW - 2.2) ? '#e0b050' : '#4a2470';   // cover rim, gilt corners
      else if (Math.abs(w) < 0.7) col = '#8a7a5c';                                                         // the gutter
      else { const ln = Math.round(s_ + 20) % 2 === 0 && Math.abs(w) > 1.6 && Math.abs(w) < HW - 2.2;
        col = ln ? (lit ? '#8a3ad0' : '#8a7a5c') : w * (vx + vy) < 0 ? '#e6dcc0' : '#d2c6a4';
        if (lit && Math.hypot(s_, Math.abs(w) - 3.8) < 1.5) col = '#d8a8ff'; }
      c.fillStyle = col; c.fillRect(Math.round(p.x) + x, Math.round(p.y) + y, 1, 1);
    }
    if (lit) { c.fillStyle = '#efe6cc'; const k = (flip - 1.5) * 1.6; c.fillRect(Math.round(p.x + vx * k - 1), Math.round(p.y + vy * k - 4 - (flip % 2)), 2, 3);       // a page lifting in the draught
      for (let q = 0; q < 6; q++) { const f = (t * 1.5 + q / 6) % 1; c.globalAlpha = 1 - f; c.fillStyle = q % 2 ? '#e0b8ff' : '#ffffff'; c.fillRect(Math.round(p.x - 7 + q * 2.8 + Math.sin(t * 4 + q) * 2), Math.round(p.y - 3 - f * 16), 1, 1); } c.globalAlpha = 1; }
  },
  // the beam: a broad shaft of violet light, white down its heart, lilac then purple toward its edges, pulses running out
  // along it, a turning flare where it leaves the page and a bigger one where it lands, and its glow on the floor beneath
  drawOver(G, c) {
    if (!this.end) return;
    const [x0, y0] = this.o, [x1, y1] = this.end, L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, px = -uy, py = ux, t = G.time;
    c.globalAlpha = 0.16; c.fillStyle = '#a050ff';                                    // its light on the floor
    for (let i = 0; i <= L; i += 2) { const hw = 9 + Math.sin(i * 0.1 - t * 20) * 2; c.fillRect(Math.round(x0 + ux * i - hw), Math.round(y0 + this.gy + uy * i - 2), Math.round(hw * 2), 5); }
    for (let pass = 0; pass < 3; pass++) for (let i = 2; i <= L; i += 0.5) {      // outer glow first, the white heart last, so nothing speckles it
      const x = x0 + ux * i, y = y0 + uy * i, pulse = Math.sin(i * 0.13 - t * 24), wob = Math.sin(i * 0.045 + t * 8) * 1.2;
      const half = 9 + pulse * 2.2 + (i < 26 ? (i - 26) * 0.3 : 0) + (L - i < 14 ? (14 - (L - i)) * 0.6 : 0);
      for (let k = -Math.ceil(half); k <= Math.ceil(half); k++) {
        const d = Math.abs(k), e = Math.abs(k + wob); if (e > half || (d < 1.5 ? 2 : d < 5.4 ? 1 : 0) !== pass) continue;           // (only the outer edge wavers; the bands inside are solid)
        if (d < 1.5) { c.globalAlpha = 1; c.fillStyle = '#ffffff'; }
        else if (d < 3.0) { c.globalAlpha = 1; c.fillStyle = '#e2c4ff'; }
        else if (d < 5.4) { c.globalAlpha = 0.9; c.fillStyle = '#b060f8'; }
        else if (d < 7.8) { c.globalAlpha = 0.6; c.fillStyle = '#7a28d8'; }
        else { c.globalAlpha = 0.3 * (1 - (e - 7.8) / Math.max(0.5, half - 7.8)) + 0.06; c.fillStyle = '#4a14a0'; }
        c.fillRect(Math.round(x + px * k), Math.round(y + py * k), 1, 1);
      }
      if (pass === 2 && i % 1 === 0 && (i + Math.floor(t * 70)) % 17 === 0) { c.globalAlpha = 0.9; c.fillStyle = '#f0dcff'; const o = half + 2 + ((i * 7) % 5); c.fillRect(Math.round(x + px * o), Math.round(y + py * o), 1, 1); c.fillRect(Math.round(x - px * (o + 1)), Math.round(y - py * (o + 1)), 1, 1); }
    }
    const flare = (fx, fy, R, n) => {
      c.globalAlpha = 0.5; c.fillStyle = '#8a3ae0'; for (let y = -R; y <= R; y++) { const hw = Math.round(Math.sqrt(R * R - y * y)); c.fillRect(Math.round(fx) - hw, Math.round(fy) + y, hw * 2, 1); }
      c.globalAlpha = 1;
      for (let q = 0; q < n; q++) { const a = q / n * TAU + t * 3, len = R * (q % 2 ? 1.2 : 2.1) * (0.85 + 0.15 * Math.sin(t * 30 + q)); c.fillStyle = q % 2 ? '#d8a8ff' : '#ffffff'; for (let j = 0; j < len; j++) c.fillRect(Math.round(fx + Math.cos(a) * j), Math.round(fy + Math.sin(a) * j * 0.85), j < len * 0.45 ? 2 : 1, j < len * 0.45 ? 2 : 1); }
      const r2 = Math.round(R * 0.6); c.fillStyle = '#ffffff'; for (let y = -r2; y <= r2; y++) { const hw = Math.round(Math.sqrt(r2 * r2 - y * y)); c.fillRect(Math.round(fx) - hw, Math.round(fy) + y, hw * 2, 1); }
    };
    flare(x1, y1, 12, 12);
    c.fillStyle = '#e2c4ff'; for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + t * 4; for (let j = 2; j < 6; j++) c.fillRect(Math.round(x0 + Math.cos(a) * j), Math.round(y0 + Math.sin(a) * j * 0.85), 1, 1); }
    c.globalAlpha = 1;
  },
  ICON: {
    flask: ['....kkkk....', '....kcck....', '....kcck....', '...kkggkk...', '...kg..gk...', '..kkg..gkk..', '.kgg....ggk.', 'kgwaaaaaa.gk', 'kgwlllllllgk', 'kgwlblllllgk', 'kg.llllbllgk', 'kgdllllllDgk', '.kgddddddgk.', '..kkggggkk..', '....kkkk....'],
    book: ['.kkkkkkkkkkk..', 'kbbbbbbbbbbbk.', 'kbyBBBBBBBybkp', 'kbBBBBsBBBBbkp', 'kbBBBsSsBBBbkp', 'kbBBsSWSsBBbkp', 'kbBsSWWWSsBbkp', 'kbBBsSWSsBBbkp', 'kbBBBsSsBBBbkp', 'kbBBBBsBBBBbkp', 'kbyBBBBBBBybkp', 'kbbbbbbbbbbbkp', '.kkkkkkkkkkkp.', '..pppppppppp..'],
  },
  icon(c, rows, pal, x, y) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const col = pal[rows[j][i]]; if (col) { c.fillStyle = col; c.fillRect(x + i, y + j, 1, 1); } } },
  // the hotbar, in the manner of dungeon crawlers: dark square slots along the bottom edge, a pale rim, cut corners, the key
  // on a tab at each slot's top left, the item large inside, a shade that drains away as a cooldown runs out
  hud(G, c) {
    const S = 26, gap = 5, n = 4, x0 = Math.round(W / 2 - (n * S + (n - 1) * gap) / 2), y0 = H - S - 5, cdK = this.cd / this.POTION_CD;
    const glass = { k: '#0c0a10', c: '#a8783a', g: '#b8c8d4', w: '#ffffff' };
    const slots = [{ k: '5', have: this.heal, cd: cdK, on: this.healT > 0, art: 'flask', pal: Object.assign({ a: '#ff9a8a', l: '#d83038', b: '#ff7a6a', d: '#8a1420', D: '#a81c28' }, glass) },
      { k: '6', have: this.str, cd: cdK, on: this.strT > 0, art: 'flask', bar: this.strT / this.STR_TIME, pal: Object.assign({ a: '#7a4aa8', l: '#1a1024', b: '#5a3a8a', d: '#060408', D: '#0c0812' }, glass) },
      { k: '7', have: 1, cd: 0, on: this.beaming, art: 'book', bar: this.beam, pal: { k: '#0c0612', b: '#5a3080', B: '#3a1c52', y: '#e0b050', s: '#8a3ad0', S: '#c88aff', W: '#f6e8ff', p: '#e8dcb8' } },
      { k: '8', have: 0, cd: 0, art: null }];
    slots.forEach((s, i) => {
      const x = x0 + i * (S + gap), rim = s.on ? '#ffd98a' : '#8e92a0', rim2 = s.on ? '#c8a04a' : '#50535e';
      c.fillStyle = 'rgba(4,4,8,0.55)'; c.fillRect(x - 2, y0 - 1, S + 4, S + 4);                 // the drop shadow
      c.fillStyle = '#08080c'; c.fillRect(x - 1, y0, S + 2, S); c.fillRect(x, y0 - 1, S, S + 2);   // black edge, corners cut
      c.fillStyle = rim2; c.fillRect(x, y0 + 1, S, S - 2); c.fillRect(x + 1, y0, S - 2, S);
      c.fillStyle = rim; c.fillRect(x + 1, y0, S - 2, 1); c.fillRect(x, y0 + 1, 1, S - 2);
      c.fillStyle = '#1b1c24'; c.fillRect(x + 2, y0 + 2, S - 4, S - 4);                           // the well
      c.fillStyle = '#24262f'; c.fillRect(x + 2, y0 + S - 9, S - 4, 7); c.fillStyle = '#111218'; c.fillRect(x + 2, y0 + 2, S - 4, 1); c.fillRect(x + 2, y0 + 2, 1, S - 4);
      if (s.art) { c.globalAlpha = s.have ? 1 : 0.2; const R = this.ICON[s.art]; this.icon(c, R, s.pal, x + Math.round((S - R[0].length) / 2), y0 + Math.round((S - R.length) / 2) + 1); c.globalAlpha = 1; }
      else { c.fillStyle = '#2c2e38'; c.fillRect(x + 11, y0 + 8, 4, 10); c.fillRect(x + 8, y0 + 11, 10, 4); }                       // an empty place
      if (s.on) { c.globalAlpha = 0.25 + 0.15 * Math.sin(G.time * 8); c.fillStyle = '#ffd98a'; c.fillRect(x + 2, y0 + 2, S - 4, S - 4); c.globalAlpha = 1; }
      if (s.cd > 0 && s.have) { c.fillStyle = 'rgba(4,4,8,0.75)'; c.fillRect(x + 2, y0 + 2, S - 4, Math.round((S - 4) * s.cd)); }
      if (s.bar !== undefined && (s.on || s.bar < 1)) { c.fillStyle = '#08080c'; c.fillRect(x + 2, y0 + S - 5, S - 4, 3); c.fillStyle = s.art === 'book' ? '#c88aff' : '#a070d0'; c.fillRect(x + 2, y0 + S - 4, Math.round((S - 4) * clamp(s.bar, 0, 1)), 1); }
    });
  },
};
