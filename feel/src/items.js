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
        if (Math.abs(-ex * s + ey * c) > e.r + 5) continue;
        e.hurt(G, { dmg: Math.round(7 * (this.strT > 0 ? this.STR_MULT : 1)), kb: 40, z: (e.hitZ || 14), death: 'impale', weapon: 'beam' }, this.bang, this.bang);
        FX.spark(e.x, e.y - (e.hitZ || 14), this.bang + Math.PI, 3, 150, '#ffe9a8'); Light.flash(e.x, e.y - 14, 26, '255,210,140', 0.1);
      }
      FX.spark(this.end[0], this.end[1], this.bang + Math.PI, 2, 120, '#ffd27a'); Audio2.play('orb', 1.4);
    }
    Light.flash(ox, oy, 40, '255,200,120', 0.05);
  },
  dmg(A) { return this.strT > 0 ? Object.assign({}, A, { dmg: Math.round(A.dmg * this.STR_MULT), kb: (A.kb || 100) * 1.2 }) : A; },
  // in the world: the black aura under and round him, and the beam
  drawUnder(G, c) {
    if (this.strT <= 0) return; const P = G.player, k = Math.min(1, this.strT / 1.5);
    c.globalAlpha = 0.5 * k; c.fillStyle = '#07050a';
    for (let y = -5; y <= 5; y++) { const hw = Math.round(Math.sqrt(1 - (y / 5.5) ** 2) * (13 + Math.sin(G.time * 6) * 1.5)); c.fillRect(Math.round(P.x) - hw, Math.round(P.y) + y, hw * 2, 1); }
    c.globalAlpha = 1;
  },
  drawOver(G, c) {
    if (!this.end) return; const [x0, y0] = this.o, [x1, y1] = this.end, L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L), fl = 0.8 + 0.2 * Math.sin(G.time * 40);
    const px = -(y1 - y0) / (L || 1), py = (x1 - x0) / (L || 1);
    for (let i = 0; i <= n; i++) {
      const t = i / (n || 1), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, w = 1 + (Math.sin(i * 0.5 - G.time * 30) > 0.6 ? 1 : 0);
      c.globalAlpha = 0.35 * fl; c.fillStyle = '#ff9a3a'; for (const k of [-2, 2]) c.fillRect(Math.round(x + px * k), Math.round(y + py * k), 1, 1);
      c.globalAlpha = 0.9; c.fillStyle = '#ffd98a'; for (const k of [-1, 1]) c.fillRect(Math.round(x + px * k), Math.round(y + py * k), 1, 1);
      c.globalAlpha = 1; c.fillStyle = '#ffffff'; c.fillRect(Math.round(x), Math.round(y), w, w);
    }
    c.fillStyle = '#ffffff'; c.fillRect(Math.round(x1) - 2, Math.round(y1) - 2, 4, 4); c.fillStyle = '#ffd98a'; c.fillRect(Math.round(x1) - 3, Math.round(y1) - 1, 6, 2); c.fillRect(Math.round(x1) - 1, Math.round(y1) - 3, 2, 6);
    // the open book in his off hand
    c.fillStyle = '#2a1408'; c.fillRect(Math.round(x0) - 4, Math.round(y0) - 2, 8, 5); c.fillStyle = '#e8dcb8'; c.fillRect(Math.round(x0) - 3, Math.round(y0) - 2, 3, 4); c.fillRect(Math.round(x0) + 1, Math.round(y0) - 2, 3, 4);
    c.fillStyle = '#ffd98a'; c.fillRect(Math.round(x0) - 1, Math.round(y0) - 1, 2, 2);
    c.globalAlpha = 1;
  },
  // the four slots: carved stone frames along the bottom of the screen
  hud(G, c) {
    const S = 24, gap = 4, n = 4, x0 = Math.round(W / 2 - (n * S + (n - 1) * gap) / 2), y0 = H - 56;
    const cdK = this.cd / this.POTION_CD;
    const slots = [{ k: '5', have: this.heal, cd: cdK, on: this.healT > 0, icon: 'heal' }, { k: '6', have: this.str, cd: cdK, on: this.strT > 0, icon: 'str', bar: this.strT / this.STR_TIME },
      { k: '7', have: 1, cd: 0, on: this.beaming, icon: 'beam', bar: this.beam }, { k: '8', have: 0, cd: 0, icon: 'none' }];
    slots.forEach((s, i) => {
      const x = x0 + i * (S + gap);
      c.fillStyle = '#0a080c'; c.fillRect(x - 1, y0 - 1, S + 2, S + 2);
      c.fillStyle = s.on ? '#c8a04a' : '#56505c'; c.fillRect(x, y0, S, S);                       // the frame: lit top and left, dark foot
      c.fillStyle = s.on ? '#f0d488' : '#7c7684'; c.fillRect(x, y0, S, 1); c.fillRect(x, y0, 1, S);
      c.fillStyle = '#2c2832'; c.fillRect(x + 1, y0 + S - 1, S - 1, 1); c.fillRect(x + S - 1, y0 + 1, 1, S - 1);
      c.fillStyle = '#17131c'; c.fillRect(x + 3, y0 + 3, S - 6, S - 6); c.fillStyle = '#0e0b12'; c.fillRect(x + 3, y0 + 3, S - 6, 1); c.fillRect(x + 3, y0 + 3, 1, S - 6);
      for (const [rx, ry] of [[1, 1], [S - 2, 1], [1, S - 2], [S - 2, S - 2]]) { c.fillStyle = '#9a94a2'; c.fillRect(x + rx, y0 + ry, 1, 1); }   // rivets
      const ix = x + 6, iy = y0 + 5; c.globalAlpha = s.have ? 1 : 0.22;
      if (s.icon === 'heal' || s.icon === 'str') {                                                 // a stoppered flask
        const liq = s.icon === 'heal' ? ['#7a1418', '#c8282c', '#ff6a5a'] : ['#08060c', '#1c1226', '#5a3a7a'];
        c.fillStyle = '#8a6a3a'; c.fillRect(ix + 4, iy, 4, 2); c.fillStyle = '#c8d4dc'; c.fillRect(ix + 4, iy + 2, 4, 3);
        c.fillStyle = '#c8d4dc'; c.fillRect(ix + 1, iy + 5, 10, 9); c.fillRect(ix + 2, iy + 4, 8, 11);
        c.fillStyle = liq[1]; c.fillRect(ix + 2, iy + 7, 8, 7); c.fillRect(ix + 3, iy + 14, 6, 1); c.fillStyle = liq[0]; c.fillRect(ix + 2, iy + 12, 8, 2);
        c.fillStyle = liq[2]; c.fillRect(ix + 3, iy + 7, 6, 1); c.fillStyle = '#ffffff'; c.fillRect(ix + 3, iy + 5, 1, 4);
      } else if (s.icon === 'beam') {                                                            // a clasped book, a burning sign on its cover
        c.fillStyle = '#2a1408'; c.fillRect(ix, iy + 1, 12, 14); c.fillStyle = '#6a3a18'; c.fillRect(ix + 1, iy + 2, 10, 12); c.fillStyle = '#8a5424'; c.fillRect(ix + 1, iy + 2, 10, 1);
        c.fillStyle = '#e8dcb8'; c.fillRect(ix + 11, iy + 3, 1, 10); c.fillStyle = '#c8a04a'; c.fillRect(ix + 1, iy + 7, 2, 2); c.fillRect(ix + 9, iy + 7, 2, 2);
        c.fillStyle = '#ffd98a'; c.fillRect(ix + 5, iy + 4, 2, 8); c.fillRect(ix + 3, iy + 7, 6, 2); c.fillStyle = '#ffffff'; c.fillRect(ix + 5, iy + 7, 2, 2);
      } else { c.globalAlpha = 0.35; c.fillStyle = '#56505c'; c.fillRect(ix + 2, iy + 3, 8, 10); c.fillStyle = '#17131c'; c.fillRect(ix + 3, iy + 4, 6, 8); }
      c.globalAlpha = 1;
      if (s.cd > 0 && s.have) { c.fillStyle = 'rgba(6,4,10,0.72)'; c.fillRect(x + 3, y0 + 3, S - 6, Math.round((S - 6) * s.cd)); }
      if (s.bar !== undefined && (s.on || s.bar < 1)) { c.fillStyle = '#0a080c'; c.fillRect(x + 3, y0 + S - 5, S - 6, 2); c.fillStyle = s.icon === 'str' ? '#8a5ab0' : '#ffd98a'; c.fillRect(x + 3, y0 + S - 5, Math.round((S - 6) * clamp(s.bar, 0, 1)), 2); }
      c.fillStyle = '#d8cfb4'; c.fillText(s.k, x + S - 7, y0 + S + 8);
    });
  },
};
