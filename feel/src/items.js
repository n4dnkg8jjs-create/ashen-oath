// FEEL — the four inventory slots at the bottom of the screen, and what's in them.
//   5  a healing draught: one use; mends 45 over a second and a half
//   6  a strength draught: one use; twelve seconds of harder blows under a black aura, and it eats at his health while it lasts
//   7  an ancient book, the Book of the Beam: held open, it throws a beam the way he aims (it swings round slowly, and he
//      walks slowly); it burns what it crosses. Its pages hold about three seconds, and fill again when it's shut.
//   8  the Book of Weight: a well opens where he aims, drags everything in, then closes with a crunch (9 s to read again)
// The two draughts share a cooldown: one can't be drunk straight after the other. R (reset) refills them in the lab.
// What he carries: `Items.heal` and `Items.str` are counts (up to three of each), `Items.books = { beam, weight }`. In the lab and in
// tests he has one of each draught and both books, as ever. In a run (`Game.run`) he starts with nothing; what he finds
// (src/loot.js calls `Items.add`) stays with him from floor to floor. A slot with nothing in it can't be used: it shudders.
'use strict';

const Items = {
  reset() {
    this.well = null; this.wellCd = 0; this.out = false; this.aimEnd = null; this.cd = 0; this.healT = 0; this.strT = 0; this.beam = 1; this.beaming = false; this.bang = 0; this.tick = 0; this.end = null; this.refuse = null; this.refused = 0;
    const run = Game.run || null;
    if (!run) { this.heal = 1; this.str = 1; this.books = { beam: true, weight: true }; this.carried = null; }                    // the lab, the tests
    else if (this.carried !== run) { this.carried = run; this.heal = 0; this.str = 0; this.books = { beam: false, weight: false }; }   // a new run: empty-handed
  },
  POTION_CD: 6, STR_TIME: 12, STR_MULT: 1.6, MAX: 3,
  // put something in his belt: 'heal' | 'str' (a draught, up to MAX of each), 'beam' | 'weight' (a book). False if he can't carry it.
  add(kind) {
    if (kind === 'heal' || kind === 'str') { if (this[kind] >= this.MAX) return false; this[kind]++; return true; }
    if (kind === 'beam' || kind === 'weight') { if (this.books[kind]) return false; this.books[kind] = true; return true; }
    return false;
  },
  // a key pressed for a slot that can't answer (empty, cooling, no need): the slot shudders (the HUD reads `refuse`)
  no(slot) { this.refuse = { slot, t: 0.3 }; this.refused++; Audio2.play('step', 0.55); },
  update(G, dt) {
    const P = G.player, K = Input.pressed; this.cd = Math.max(0, this.cd - dt);
    if (this.refuse && (this.refuse.t -= dt) <= 0) this.refuse = null;
    if (K.has('Digit5') && !(this.heal > 0 && this.cd <= 0 && P.hp < P.maxHp)) this.no(0);
    if (K.has('Digit6') && !(this.str > 0 && this.cd <= 0 && this.strT <= 0)) this.no(1);
    if (K.has('Digit7') && !this.books.beam) this.no(2);
    if (K.has('Digit8') && !(this.books.weight && this.wellCd <= 0)) this.no(3);
    if (K.has('Digit5') && this.heal > 0 && this.cd <= 0 && P.hp < P.maxHp) { this.heal--; this.cd = this.POTION_CD; this.healT = 1.5; Audio2.play('heal'); FX.ring(P.x, P.y - 12, 2, 22, 0.4, '#ff8a8a'); }
    if (K.has('Digit6') && this.str > 0 && this.cd <= 0 && this.strT <= 0) { this.str--; this.cd = this.POTION_CD; this.strT = this.STR_TIME; Audio2.play('charged'); Audio2.play('growl', 0.6); Cam.shake(0.3); FX.ring(P.x, P.y - 12, 4, 40, 0.5, '#2a1830'); }
    if (this.healT > 0) { this.healT -= dt; P.hp = Math.min(P.maxHp, P.hp + 30 * dt); if (G.frame % 4 === 0) FX.sparks.push({ x: P.x + rr(-7, 7), y: P.y - rr(2, 24), vx: 0, vy: -40, life: 0.3, col: '#ff9a9a' }); }
    if (this.strT > 0) {                    // the black aura: dark motes rising round him, and his health draining to pay for it
      this.strT -= dt; P.hp = Math.max(1, P.hp - 2.2 * dt);
      if (G.frame % 2 === 0) FX.dust.push({ x: P.x + rr(-9, 9), y: P.y + rr(-3, 2), z: rr(0, 6), vx: rr(-6, 6), vy: 0, vz: rr(30, 60), r: rr(1.2, 2.4), life: 0.5, max: 0.5, col: '#0c0810' });
    }
    // the Book of Weight (8): a well of weight opens where he aims. For a second and a half it drags every demon, loose body
    // and drop of blood in toward its heart; then it closes with a crunch that hurts what it gathered and throws it back out.
    this.wellCd = Math.max(0, this.wellCd - dt);
    if (K.has('Digit8') && this.books.weight && this.wellCd <= 0 && P.alive) {
      const aw = Input.aimWorld(), d = aw && aw.x !== undefined ? Math.min(150, Math.hypot(aw.x - P.x, aw.y - P.y)) : 90, a = aw && aw.x !== undefined ? Math.atan2(aw.y - P.y, aw.x - P.x) : P.aim;
      this.well = { x: P.x + Math.cos(a) * d, y: P.y + Math.sin(a) * d, t: 0 }; this.wellCd = 9; Audio2.play('book'); Audio2.play('cast', 0.6); Cam.shake(0.2);
    }
    if (this.well) {
      const Wl = this.well; Wl.t += dt;
      if (Math.floor(Wl.t / 0.18) !== Math.floor((Wl.t - dt) / 0.18)) { FX.ring(Wl.x, Wl.y, 62, 6, 0.4, '#8a3ae0'); FX.ring(Wl.x, Wl.y, 44, 4, 0.3, '#e2c4ff'); }
      const pull = (o, k) => { const dx = Wl.x - o.x, dy = Wl.y - o.y, d = Math.hypot(dx, dy); if (d > 110 || d < 3) return; o.vx = (o.vx || 0) * 0.86 + dx / d * k * dt; o.vy = (o.vy || 0) * 0.86 + dy / d * k * dt; };
      for (const e of G.enemies) if (!e.dead && e.mass < 50) pull(e, 5200);
      for (const g of Blood.gibs) { g.rest = false; pull(g, 4200); }
      for (const dr of Blood.drops) pull(dr, 6000);
      if (Wl.t > 1.5) {
        for (const e of G.enemies) { const d = Math.hypot(e.x - Wl.x, e.y - Wl.y); if (e.dead || d > 46) continue; const a = Math.atan2(e.y - Wl.y, e.x - Wl.x); G.hitEnemy(P, e, { dmg: 22, kb: 380, heavy: true, stop: 2, shake: 0.3, kick: 2, death: 'crush', weapon: 'well', z: 12 }, a, a); }
        FX.ring(Wl.x, Wl.y, 6, 70, 0.35, '#e2c4ff'); FX.ring(Wl.x, Wl.y, 4, 54, 0.3, '#8a3ae0'); Light.flash(Wl.x, Wl.y, 90, '170,100,255', 0.3); Cam.shake(0.7); Audio2.play('slam'); this.well = null;
      }
    }
    // the Book of the Beam: 7 takes it out (the sword goes back in its scabbard) or puts it away. Out, he holds it open the
    // way he aims and a line of motes shows where the beam will go; holding attack fires it. A roll or a blow shuts it.
    if (K.has('Digit7') && this.books.beam && P.state === 'move') { this.out = !this.out; this.bang = P.aim; Audio2.play('book', this.out ? 1 : 0.8); FX.puff(P.x, P.y - 14, 3, 16, null, '#6a3a98'); }
    if (this.out && P.state !== 'move') this.out = false;
    P.bookOut = this.out;
    if (!this.out) { this.beaming = false; this.beam = Math.min(1, this.beam + dt / 5); this.end = null; this.aimEnd = null; return; }
    const fireHeld = Input.scripted ? !!(Input.scripted.held && Input.scripted.held.has('attack')) : !!Input.mouse.down[0];
    const fire = fireHeld && this.beam > 0.02;
    this.bang += clamp(angDiff(this.bang, P.aim), -(fire ? 2.4 : 7) * dt, (fire ? 2.4 : 7) * dt);
    P.face = this.bang; P.row = rowOf(this.bang);                 // he turns with the book: it's held out the way the beam goes
    const bp = P.bookPos(), c = Math.cos(this.bang), s = Math.sin(this.bang), ox = bp.x + c * 2, oy = bp.y - 3, gy = P.y - oy;     // out of the page itself
    let L = 0; for (; L < 330; L += 3) if (G.arena.solid(ox + c * L, oy + gy + s * L)) break;        // as far as the first wall
    this.o = [ox, oy]; this.gy = gy; this.aimEnd = [ox + c * L, oy + s * L];
    if (fire && !this.beaming) Audio2.play('cast');
    this.beaming = fire;
    if (!fire) { this.beam = Math.min(1, this.beam + dt / 5); this.end = null; return; }
    this.beam -= dt / 3; P.slow = 0.1; this.end = this.aimEnd;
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
    if (this.well) {                        // the well: a black heart on the floor, a violet rim, the light bent in round it
      const Wl = this.well, R = 9 + Math.sin(Wl.t * 20) * 1.5 + Wl.t * 3;
      for (let y = -Math.ceil(R); y <= R; y++) { const hw = Math.round(Math.sqrt(Math.max(0, R * R - y * y)) * 1.25); c.fillStyle = Math.abs(y) > R - 2 ? '#8a3ae0' : '#050308'; c.fillRect(Math.round(Wl.x) - hw, Math.round(Wl.y + y * 0.8), hw * 2, 1); }
      c.fillStyle = '#e2c4ff'; for (let q = 0; q < 10; q++) { const a = q / 10 * TAU + Wl.t * 6, rr_ = (R + 14) * (1 - ((Wl.t * 1.4 + q * 0.1) % 1)) + R; c.fillRect(Math.round(Wl.x + Math.cos(a) * rr_ * 1.25), Math.round(Wl.y + Math.sin(a) * rr_ * 0.8), 1, 1); }
    }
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
  star(c, x, y, R, t) {                 // an eight-pointed star of light, turning slowly, pulsing
    const k = 0.85 + 0.15 * Math.sin(t * 14); c.globalAlpha = 0.4; c.fillStyle = '#9a4af0';
    for (let j = -4; j <= 4; j++) { const hw = Math.round(Math.sqrt(16 - j * j) * 1.1); c.fillRect(Math.round(x) - hw, Math.round(y) + j, hw * 2 + 1, 1); }
    c.globalAlpha = 1;
    for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 + t * 0.9, len = (q % 2 ? R * 0.5 : R) * k; for (let j = 0; j <= len; j++) { c.fillStyle = j < len * 0.35 ? '#ffffff' : j < len * 0.7 ? '#e2c4ff' : '#b060f8'; c.fillRect(Math.round(x + Math.cos(a) * j), Math.round(y + Math.sin(a) * j * 0.85), 1, 1); } }
    c.fillStyle = '#ffffff'; c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
  },
  drawOver(G, c) {
    if (this.out && !this.end && this.aimEnd) {             // where the beam will go: motes strung from the page to the first wall
      const [ax, ay] = this.o, [bx, by] = this.aimEnd, L = Math.hypot(bx - ax, by - ay) || 1, ph = (G.time * 30) % 7;
      for (let i = 10 + ph; i < L - 3; i += 7) { const x = Math.round(ax + (bx - ax) * i / L), y = Math.round(ay + (by - ay) * i / L); c.fillStyle = '#1a0a2c'; c.fillRect(x, y + 1, 2, 2); c.fillStyle = i % 14 < 7 ? '#e2c4ff' : '#b060f8'; c.fillRect(x, y, 2, 2); }
      c.fillStyle = '#e2c4ff'; for (let q = 0; q < 12; q++) { const a = q / 12 * TAU; c.fillRect(Math.round(bx + Math.cos(a) * 5), Math.round(by + Math.sin(a) * 4), 1, 1); }
      this.star(c, ax, ay, 5, G.time);
    }
    if (!this.end) return;
    const [x0, y0] = this.o, [x1, y1] = this.end, L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, px = -uy, py = ux, t = G.time;
    c.globalAlpha = 0.16; c.fillStyle = '#a050ff';                                    // its light on the floor
    for (let i = 0; i <= L; i += 2) { const hw = 9 + Math.sin(i * 0.1 - t * 20) * 2; c.fillRect(Math.round(x0 + ux * i - hw), Math.round(y0 + this.gy + uy * i - 2), Math.round(hw * 2), 5); }
    for (let pass = 0; pass < 3; pass++) for (let i = 2; i <= L; i += 0.5) {      // outer glow first, the white heart last, so nothing speckles it
      const x = x0 + ux * i, y = y0 + uy * i, pulse = Math.sin(i * 0.13 - t * 24), wob = Math.sin(i * 0.045 + t * 8) * 1.2;
      const half = 9 + pulse * 2.2 + (i < 22 ? (i - 22) * 0.34 : 0) + (L - i < 14 ? (14 - (L - i)) * 0.6 : 0);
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
    this.star(c, x0, y0, 11, t);                           // the star burning on the page, where the beam is born
    c.globalAlpha = 1;
  },
  // a round-bellied flask, 20 x 22: a corked neck with a lip, thick glass lit from the upper left, the draught inside in three
  // tones under a bright meniscus, a long glint down the glass, bubbles
  flask(c, x, y, P) {
    const cx = x + 10, cy = y + 14, R = 7.5, px = (i, j, col) => { c.fillStyle = col; c.fillRect(i, j, 1, 1); };
    for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) {
      const r = Math.hypot(i + 0.5, j + 0.5); if (r > R) continue;
      let col;
      if (r > R - 1) col = '#0c0a10';
      else if (r > R - 2.1) col = i + j < -3 ? '#e4f0f8' : i + j < 4 ? '#9fb4c6' : '#62788c';
      else if (j < -3) col = '#28303c';
      else if (j === -3) col = P[3];
      else { const t = i * 0.55 + j * 0.85; col = t < -1.5 ? P[2] : t < 3.2 ? P[1] : P[0]; }
      px(cx + i, cy + j, col);
    }
    for (let j = 0; j < 5; j++) { px(cx - 3, y + 3 + j, '#0c0a10'); px(cx + 2, y + 3 + j, '#0c0a10'); px(cx - 2, y + 3 + j, '#e4f0f8'); px(cx - 1, y + 3 + j, '#9fb4c6'); px(cx, y + 3 + j, '#9fb4c6'); px(cx + 1, y + 3 + j, '#62788c'); }
    for (let i = -4; i <= 3; i++) { px(cx + i, y + 3, i === -4 || i === 3 ? '#0c0a10' : i < 0 ? '#e4f0f8' : '#9fb4c6'); px(cx + i, y + 2, '#0c0a10'); }
    for (let j = 0; j < 3; j++) for (let i = -2; i <= 1; i++) px(cx + i, y - 1 + j, j === 0 && i < 1 ? '#d8a860' : i === 1 || j === 2 ? '#7a5628' : '#b98a4a');
    for (let i = -3; i <= 2; i++) px(cx + i, y - 2, '#0c0a10'); px(cx - 3, y - 1, '#0c0a10'); px(cx - 3, y, '#0c0a10'); px(cx + 2, y - 1, '#0c0a10'); px(cx + 2, y, '#0c0a10');
    for (let j = 0; j < 5; j++) px(cx - 4, cy - 2 + j, '#ffffff'); px(cx - 3, cy + 3, '#ffffff'); px(cx - 5, cy, '#ffffff');
    px(cx + 1, cy + 1, P[3]); px(cx + 3, cy + 3, P[3]); px(cx - 1, cy + 4, P[3]); px(cx + 2, cy - 1, P[2]);
    if (P[4]) { for (const [i, j] of [[-1, -5], [0, -7], [1, -9], [-1, -10]]) px(cx + i + Math.round(Math.sin(Game.time * 3 + j) * 0.6), y + j + 2, P[4]); }   // a dark fume off the strength draught
  },
  // an ancient tome, 18 x 22: a violet cover banded in gold with studded corners, a star burning on it, the page block showing
  // down its right and along its foot, a ribbon marking the place
  tome(c, x, y, t, alt) {
    const px = (i, j, col) => { c.fillStyle = col; c.fillRect(x + i, y + j, 1, 1); };
    for (let j = 0; j < 21; j++) for (let i = 0; i < 16; i++) {
      const e = i === 0 || j === 0 || i === 15 || j === 20;
      let col = e ? '#0c0612' : i < 3 ? (j % 7 === 3 ? '#c89a3a' : '#2a1444') : j === 1 ? '#7a48b0' : i === 14 || j === 19 ? '#341a56' : '#4c2678';
      if (!e && i >= 4 && (i === 5 || i === 13 || j === 3 || j === 17) && i >= 5 && i <= 13 && j >= 3 && j <= 17) col = (i === 5 || j === 3) ? '#f0d070' : '#b8862c';
      px(i, j, col);
    }
    for (const [i, j] of [[4, 2], [13, 2], [4, 17], [13, 17]]) { px(i, j, '#f0d070'); px(i + 1, j, '#c89a3a'); px(i, j + 1, '#c89a3a'); px(i + 1, j + 1, '#8a6420'); }
    for (let j = 2; j < 21; j++) { px(16, j, j % 2 ? '#e8dcb8' : '#b8a880'); px(17, j, '#0c0612'); }
    for (let i = 2; i < 17; i++) { px(i, 21, i % 3 ? '#e8dcb8' : '#b8a880'); px(i, 22, '#0c0612'); }
    const k = 0.8 + 0.2 * Math.sin(t * 5), sx = 9, sy = 10;
    for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4, len = (q % 2 ? 2.2 : 4.6) * k; for (let d = 0; d <= len; d++) px(Math.round(sx + Math.cos(a) * d), Math.round(sy + Math.sin(a) * d), d < 1.2 ? '#ffffff' : d < 3 ? '#e2c4ff' : '#b060f8'); }
    if (alt) {                              // the Book of Weight: the same binding gone dark blue, a black disc ringed in light on its cover
      c.globalAlpha *= 0.55; c.fillStyle = '#04122a'; c.fillRect(x + 4, y + 2, 10, 16); c.globalAlpha /= 0.55;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const r = Math.hypot(i, j); if (r <= 4.2) px(9 + i, 10 + j, r > 3.1 ? '#b8d0ff' : r > 2.2 ? '#4a6ad0' : '#03040a'); }
    }
    px(11, 20, '#c8282c'); px(11, 21, '#c8282c'); px(11, 22, '#8a1420'); px(12, 22, '#c8282c');
  },
  // the hotbar: dark square slots along the bottom edge, a pale rim, cut corners, the item large inside, a shade that drains
  // away as a cooldown runs out. No numbers. (src/ui.js replaces this with its own; this plain one is what shows without it.)
  hud(G, c) {
    const S = 30, gap = 5, n = 4, x0 = Math.round(W / 2 - (n * S + (n - 1) * gap) / 2), y0 = H - S - 4, cdK = this.cd / this.POTION_CD;
    const slots = [{ have: this.heal || this.healT > 0, cd: cdK, on: this.healT > 0, draw: (x, y) => this.flask(c, x, y, ['#8a1420', '#d02c34', '#f0584c', '#ff9a8a']) },
      { have: this.str || this.strT > 0, cd: cdK, on: this.strT > 0, bar: this.strT / this.STR_TIME, col: '#a070d0', draw: (x, y) => this.flask(c, x, y, ['#07050c', '#1e1230', '#3c2460', '#8a5ad0', '#5a3a8a']) },
      { have: this.books.beam, cd: 0, on: this.out, bar: this.beam, col: '#c88aff', draw: (x, y) => this.tome(c, x + 1, y, G.time) },
      { have: this.books.weight, cd: this.wellCd / 9, on: !!this.well, draw: (x, y) => this.tome(c, x + 1, y, G.time, true) }];
    slots.forEach((s, i) => {
      const x = x0 + i * (S + gap), rim = s.on ? '#ffd98a' : '#8e92a0', rim2 = s.on ? '#c8a04a' : '#50535e';
      c.fillStyle = 'rgba(4,4,8,0.55)'; c.fillRect(x - 2, y0 - 1, S + 4, S + 4);
      c.fillStyle = '#08080c'; c.fillRect(x - 1, y0, S + 2, S); c.fillRect(x, y0 - 1, S, S + 2);
      c.fillStyle = rim2; c.fillRect(x, y0 + 1, S, S - 2); c.fillRect(x + 1, y0, S - 2, S);
      c.fillStyle = rim; c.fillRect(x + 1, y0, S - 2, 1); c.fillRect(x, y0 + 1, 1, S - 2);
      c.fillStyle = '#1b1c24'; c.fillRect(x + 2, y0 + 2, S - 4, S - 4);
      c.fillStyle = '#262832'; c.fillRect(x + 2, y0 + S - 11, S - 4, 9); c.fillStyle = '#101117'; c.fillRect(x + 2, y0 + 2, S - 4, 1); c.fillRect(x + 2, y0 + 2, 1, S - 4);
      if (s.draw) { c.globalAlpha = s.have ? 1 : 0.18; s.draw(x + 5, y0 + 5); c.globalAlpha = 1; }
      else { c.fillStyle = '#2c2e38'; c.fillRect(x + 13, y0 + 9, 4, 12); c.fillRect(x + 9, y0 + 13, 12, 4); }
      if (s.cd > 0 && s.have && !s.on) { c.fillStyle = 'rgba(4,4,8,0.75)'; c.fillRect(x + 2, y0 + 2, S - 4, Math.round((S - 4) * s.cd)); }
      if (s.bar !== undefined && (s.on || s.bar < 1)) { c.fillStyle = '#08080c'; c.fillRect(x + 2, y0 + S - 5, S - 4, 3); c.fillStyle = s.col; c.fillRect(x + 2, y0 + S - 4, Math.round((S - 4) * clamp(s.bar, 0, 1)), 1); }
    });
  },
};
