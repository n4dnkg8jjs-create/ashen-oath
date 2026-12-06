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
    const want = Input.keys.has('Digit7') && this.beam > 0.02 && P.alive && P.state !== 'roll' && P.state !== 'hurt';
    if (want && !this.beaming) { this.bang = P.aim; Audio2.play('cast'); }
    this.beaming = want;
    if (!want) { this.beam = Math.min(1, this.beam + dt / 5); this.end = null; return; }
    this.beam -= dt / 3; P.slow = 0.1;
    this.bang += clamp(angDiff(this.bang, P.aim), -2.4 * dt, 2.4 * dt);
    const ox = P.x + Math.cos(this.bang) * 9, oy = P.y - 15 + Math.sin(this.bang) * 6, c = Math.cos(this.bang), s = Math.sin(this.bang);
    let L = 0; for (; L < 330; L += 3) if (G.arena.solid(ox + c * L, oy + 15 + s * L)) break;        // as far as the first wall
    this.o = [ox, oy]; this.end = [ox + c * L, oy + s * L];
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.1;
      for (const e of G.enemies) {
        if (e.dead || e.untargetable) continue;
        const ex = e.x - ox, ey = e.y - (e.hitZ || 14) * 0.6 - oy, t = ex * c + ey * s; if (t < 0 || t > L) continue;
        if (Math.abs(-ex * s + ey * c) > e.r + 9) continue;
        e.hurt(G, { dmg: Math.round(7 * (this.strT > 0 ? this.STR_MULT : 1)), kb: 40, z: (e.hitZ || 14), death: 'impale', weapon: 'beam' }, this.bang, this.bang);
        FX.spark(e.x, e.y - (e.hitZ || 14), this.bang + Math.PI, 3, 150, '#ffe9a8'); Light.flash(e.x, e.y - 14, 26, '255,210,140', 0.1);
      }
      FX.spark(this.end[0], this.end[1], this.bang + Math.PI, 2, 120, '#ffd27a'); Audio2.play('orb', 1.4);
    }
    Light.flash(ox, oy, 54, '255,200,120', 0.05); for (let q = 0.25; q <= 1; q += 0.25) Light.flash(ox + c * L * q, oy + 15 + s * L * q, 46, '255,180,90', 0.05);
  },
  dmg(A) { return this.strT > 0 ? Object.assign({}, A, { dmg: Math.round(A.dmg * this.STR_MULT), kb: (A.kb || 100) * 1.2 }) : A; },
  // in the world: the black aura under and round him, and the beam
  drawUnder(G, c) {
    if (this.strT <= 0) return; const P = G.player, k = Math.min(1, this.strT / 1.5);
    c.globalAlpha = 0.5 * k; c.fillStyle = '#07050a';
    for (let y = -5; y <= 5; y++) { const hw = Math.round(Math.sqrt(1 - (y / 5.5) ** 2) * (13 + Math.sin(G.time * 6) * 1.5)); c.fillRect(Math.round(P.x) - hw, Math.round(P.y) + y, hw * 2, 1); }
    c.globalAlpha = 1;
  },
  // the beam: a wide shaft of light, white-hot down its middle, gold then orange toward its edges, pulses running out along it,
  // a flare where it leaves the book and a bigger one where it lands. And the book: open, held out ahead of him, hovering
  // a little off his hand, its pages turning and lit from inside.
  drawOver(G, c) {
    if (!this.end) return;
    const [x0, y0] = this.o, [x1, y1] = this.end, L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, px = -uy, py = ux, t = G.time;
    const bx = x0 + ux * 6, by = y0 + uy * 4 + Math.sin(t * 5) * 1.5;
    for (let i = 4; i <= L; i++) {
      const x = bx + ux * i, y = by + uy * i, pulse = Math.sin(i * 0.16 - t * 26), wob = Math.sin(i * 0.05 + t * 9) * 0.8;
      const half = 5.2 + pulse * 1.3 + (i < 14 ? (14 - i) * 0.35 : 0) + (L - i < 10 ? (10 - (L - i)) * 0.5 : 0);
      for (let k = -Math.ceil(half); k <= Math.ceil(half); k++) {
        const a = Math.abs(k + wob); if (a > half) continue;
        const X = Math.round(x + px * k), Y = Math.round(y + py * k);
        if (a < 1.6) { c.globalAlpha = 1; c.fillStyle = '#ffffff'; }
        else if (a < 2.9) { c.globalAlpha = 0.95; c.fillStyle = '#fff0b4'; }
        else if (a < 4.2) { c.globalAlpha = 0.7; c.fillStyle = '#ffc24a'; }
        else { c.globalAlpha = 0.34 * (1 - (a - 4.2) / Math.max(0.5, half - 4.2)) + 0.08; c.fillStyle = '#ff7a22'; }
        c.fillRect(X, Y, 1, 1);
      }
      if ((i + Math.floor(t * 60)) % 23 === 0) { c.globalAlpha = 0.9; c.fillStyle = '#fff6d0'; c.fillRect(Math.round(x + px * (half + 2)), Math.round(y + py * (half + 2)), 1, 1); c.fillRect(Math.round(x - px * (half + 3)), Math.round(y - py * (half + 3)), 1, 1); }
    }
    const flare = (fx, fy, R, n) => {      // a many-pointed burst, turning
      c.globalAlpha = 0.5; c.fillStyle = '#ff9a3a'; for (let y = -R; y <= R; y++) { const hw = Math.round(Math.sqrt(R * R - y * y)); c.fillRect(Math.round(fx) - hw, Math.round(fy) + y, hw * 2, 1); }
      c.globalAlpha = 1;
      for (let q = 0; q < n; q++) { const a = q / n * TAU + t * 3, len = R * (q % 2 ? 1.1 : 1.9) * (0.85 + 0.15 * Math.sin(t * 30 + q)); c.fillStyle = q % 2 ? '#ffd98a' : '#ffffff'; for (let j = 0; j < len; j++) c.fillRect(Math.round(fx + Math.cos(a) * j), Math.round(fy + Math.sin(a) * j * 0.85), j < len * 0.4 ? 2 : 1, j < len * 0.4 ? 2 : 1); }
      const r2 = Math.round(R * 0.55); c.fillStyle = '#ffffff'; for (let y = -r2; y <= r2; y++) { const hw = Math.round(Math.sqrt(r2 * r2 - y * y)); c.fillRect(Math.round(fx) - hw, Math.round(fy) + y, hw * 2, 1); }
    };
    flare(x1, y1, 7, 10); flare(bx + ux * 5, by + uy * 5, 4, 8);
    // the open book
    const X = Math.round(bx), Y = Math.round(by), flip = Math.floor(t * 10) % 2;
    c.globalAlpha = 0.3; c.fillStyle = '#07050a'; c.fillRect(X - 6, Math.round(y0) + 16, 12, 2); c.globalAlpha = 1;
    c.fillStyle = '#1c0e06'; c.fillRect(X - 8, Y - 4, 16, 9);                                   // the cover's edge
    c.fillStyle = '#6a3a18'; c.fillRect(X - 7, Y + 4, 14, 1);
    c.fillStyle = '#f4ecd0'; c.fillRect(X - 7, Y - 4, 6, 8); c.fillRect(X + 1, Y - 4, 6, 8);    // two lit pages
    c.fillStyle = '#c8b88a'; c.fillRect(X - 1, Y - 4, 2, 8); c.fillRect(X - 7, Y + 3, 6, 1); c.fillRect(X + 1, Y + 3, 6, 1);
    c.fillStyle = '#a08a5a'; for (let r = 0; r < 3; r++) { c.fillRect(X - 6, Y - 3 + r * 2, 4, 1); c.fillRect(X + 2, Y - 3 + r * 2, 4, 1); }
    c.fillStyle = '#fff6d0'; c.fillRect(X + (flip ? 1 : -3), Y - 6, 2, 3);                      // a page lifting
    c.fillStyle = '#c8a04a'; c.fillRect(X - 8, Y - 4, 1, 1); c.fillRect(X + 7, Y - 4, 1, 1); c.fillRect(X - 8, Y + 4, 1, 1); c.fillRect(X + 7, Y + 4, 1, 1);
    for (let q = 0; q < 5; q++) { const f = (t * 1.6 + q * 0.2) % 1; c.globalAlpha = 1 - f; c.fillStyle = '#ffe9a8'; c.fillRect(X - 6 + q * 3 + Math.round(Math.sin(t * 4 + q) * 1.5), Math.round(Y - 6 - f * 12), 1, 1); }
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
      { k: '7', have: 1, cd: 0, on: this.beaming, art: 'book', bar: this.beam, pal: { k: '#140a04', b: '#8a5424', B: '#5a3014', y: '#e0b050', s: '#c87a20', S: '#ffc24a', W: '#fff6d0', p: '#e8dcb8' } },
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
      if (s.bar !== undefined && (s.on || s.bar < 1)) { c.fillStyle = '#08080c'; c.fillRect(x + 2, y0 + S - 5, S - 4, 3); c.fillStyle = s.art === 'book' ? '#ffd98a' : '#a070d0'; c.fillRect(x + 2, y0 + S - 4, Math.round((S - 4) * clamp(s.bar, 0, 1)), 1); }
      c.fillStyle = '#08080c'; c.fillRect(x - 3, y0 - 4, 9, 9); c.fillStyle = s.on ? '#ffd98a' : '#c8cad4'; c.fillRect(x - 2, y0 - 3, 7, 7);     // the key's tab
      c.fillStyle = '#101018'; c.fillText(s.k, x - 1, y0 + 3);
    });
  },
};
