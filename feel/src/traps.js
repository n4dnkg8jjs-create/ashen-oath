// FEEL — what the dungeon does to whoever walks through it: floor spikes, flame jets, the chasm, the stairway that comes
// down, and the iron gate swinging on its hinges. All of it is drawn here in code, in the dungeon's stone and iron (flat
// tones, lit top-left edges, dark joints). Traps hurt demons as well as the knight: luring them in is the point.
'use strict';

const TrapArt = {
  IRON: ['rgb(8,8,12)', 'rgb(22,22,28)', 'rgb(38,38,46)', 'rgb(62,62,72)', 'rgb(96,98,110)', 'rgb(142,146,160)'],
  WALL: ['rgb(30,26,36)', 'rgb(60,55,65)', 'rgb(84,79,88)', 'rgb(108,103,109)', 'rgb(138,133,134)', 'rgb(170,164,162)'],
  BLOOD: ['rgb(60,6,10)', 'rgb(98,14,18)', 'rgb(150,46,42)'],
  INK: 'rgb(20,16,26)',
  onCam(x, y, m = 48) { return x > Cam.fx - m && x < Cam.fx + W + m && y > Cam.fy - m && y < Cam.fy + H + m + 40; },
  nearPlayer(G, x, y, d = 230) { const P = G.player; return Math.abs(P.x - x) < d && Math.abs(P.y - y) < d * 0.75; },
  // a soft see-through puff, the way FX draws dust (kept here so a cloud can be sorted in front of what it hides)
  puff(c, x, y, R, col, a) {
    c.fillStyle = col; c.globalAlpha = a; x = Math.round(x); y = Math.round(y);
    for (let j = -Math.floor(R); j <= R; j++) { const hw = Math.floor(Math.sqrt(Math.max(0, R * R - j * j))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
    c.globalAlpha = 1;
  },
};

// ------------------------------------------------------------------ FLOOR SPIKES
// Iron-bound plates set in the floor, nine holes each. A plate ticks (a click, its lip lifts, the points show in the holes),
// then the spikes stab up, hold, and draw back slowly. The plates fire in a wave that travels across the field, so there is
// always a lane that has just gone down: wait for the wave to pass, then cross behind it.
// o: { x0, y0, cols, rows, step (s between neighbouring columns), dir (1: the wave runs east), period }
class SpikeField {
  constructor(G, o) {
    this.ground = true; this.o = o; this.x0 = o.x0; this.y0 = o.y0; this.y = o.y0;
    this.T = o.period || o.cols * o.step; this.TELL = 0.55; this.STAB = 0.07; this.HOLD = 0.8; this.BACK = 0.42;
    this.plates = []; this.kills = 0;
    for (let r = 0; r < o.rows; r++) for (let c = 0; c < o.cols; c++) {
      if (o.skip && o.skip(c, r)) continue;
      this.plates.push({ x: o.x0 + c * 32 + 2, y: o.y0 + r * 32 + 2, c, r, off: -(o.dir < 0 ? o.cols - 1 - c : c) * o.step - (o.rowStep || 0) * r, ext: 0, tell: 0, was: 9, blood: 0, hit: new Set() });
    }
    const g = G.arena.floorC.getContext('2d'), P = SpikeField.plate();
    for (const p of this.plates) {
      g.drawImage(P, p.x, p.y);
      if (rnd() < 0.4) {                               // old blood dried round a hole or two: it has done this before
        g.fillStyle = 'rgb(52,14,16)';
        for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) { const hx = p.x + 6 + Math.floor(rnd() * 3) * 7, hy = p.y + 5 + Math.floor(rnd() * 3) * 7; g.fillRect(hx - 1, hy + 4, 4 + Math.floor(rnd() * 3), 1); g.fillRect(hx + 3, hy + 1, 1, 3); if (rnd() < 0.5) g.fillRect(hx + 1, hy + 5, 2, 1); }
      }
    }
    this.x1 = o.x0 + o.cols * 32; this.y1 = o.y0 + o.rows * 32;
  }
  static plate() {
    if (SpikeField._plate) return SpikeField._plate;
    const cv = makeCanvas(28, 28), c = cv.getContext('2d'), I = TrapArt.IRON, R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    R(TrapArt.INK, 0, 0, 28, 28);
    R(I[3], 1, 1, 26, 26); R(I[4], 1, 1, 26, 1); R(I[4], 1, 1, 1, 26); R(I[2], 1, 26, 26, 1); R(I[2], 26, 1, 1, 26); R(I[5], 1, 1, 2, 1); R(I[2], 2, 2, 24, 24);      // the iron band
    R(I[0], 3, 3, 22, 22);
    R('rgb(50,48,60)', 4, 4, 20, 20); R('rgb(72,70,82)', 4, 4, 20, 1); R('rgb(62,60,72)', 4, 5, 1, 19); R('rgb(38,36,48)', 4, 23, 20, 1); R('rgb(42,40,52)', 23, 4, 1, 20);   // the slab
    for (const [x, y] of [[2, 2], [25, 2], [2, 25], [25, 25]]) R(I[4], x, y, 1, 1);                                                             // rivets
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const x = 6 + i * 7, y = 5 + j * 7; R(I[0], x, y, 3, 3); R('rgb(28,26,36)', x - 1, y, 1, 3); R('rgb(92,90,100)', x, y + 3, 3, 1); }   // holes, a lit lip under each
    return (SpikeField._plate = cv);
  }
  // one spike h px tall (a cached sprite, 5 wide: the outline, a lit left side, the right in shade), its upper part bloodied
  static spike(h, bl) {
    const key = h + '_' + bl; SpikeField._sp = SpikeField._sp || {};
    if (SpikeField._sp[key]) return SpikeField._sp[key];
    const cv = makeCanvas(5, h + 1), c = cv.getContext('2d'), I = TrapArt.IRON, B = TrapArt.BLOOD, red = Math.round(h * [0, 0.3, 0.55, 0.8][bl]);
    for (let k = 0; k < h; k++) {                    // k: rows down from the tip
      const y = k + 1, w = k < 4 ? 1 : k < 9 ? 2 : 3, x = w === 3 ? 1 : w === 2 ? 1 : 2;
      c.fillStyle = TrapArt.INK; c.fillRect(x - 1, y - (k === 0 ? 1 : 0), w + 2, 1 + (k === 0 ? 1 : 0));
      const wet = k < red, tones = wet ? [B[2], B[1], B[0]] : [k < 2 ? 'rgb(206,210,220)' : 'rgb(170,174,190)', 'rgb(110,114,130)', I[3]];      // pale steel: it has to show against the dark plates
      for (let i = 0; i < w; i++) { c.fillStyle = tones[w === 1 ? 0 : w === 2 ? i : i]; c.fillRect(x + i, y, 1, 1); }
      if (wet && k === red - 1 && w > 1) { c.fillStyle = B[0]; c.fillRect(x, y, 1, 1); }      // the ragged lower edge of the blood
    }
    return (SpikeField._sp[key] = cv);
  }
  phase(p) { return (((Game.time + p.off) % this.T) + this.T) % this.T; }
  // seconds until anything between x0 and x1 next stabs (0 if it is up now): what a careful walker waits on
  clearFor(x0, x1) {
    let m = 99;
    for (const p of this.plates) {
      if (p.x + 28 < x0 || p.x > x1) continue;
      const q = this.phase(p); if (q >= this.TELL && q < this.TELL + this.STAB + this.HOLD + this.BACK) return 0;
      m = Math.min(m, (this.TELL - q + this.T) % this.T);
    }
    return m;
  }
  update(dt, G) {
    const T = this.T, t1 = this.TELL, t2 = t1 + this.STAB, t3 = t2 + this.HOLD, t4 = t3 + this.BACK, P = G.player;
    const near = TrapArt.nearPlayer(G, (this.x0 + this.x1) / 2, (this.y0 + this.y1) / 2, 150 + (this.x1 - this.x0) / 2);
    let click = false, shing = false;
    for (const p of this.plates) {
      const q = this.phase(p), ph = q < t1 ? 0 : q < t2 ? 1 : q < t3 ? 2 : q < t4 ? 3 : 4, was = p.was; p.was = ph;
      p.tell = ph === 0 ? Math.min(1, q / 0.06) : 0;
      p.ext = ph === 1 ? 1.14 * (q - t1) / this.STAB : ph === 2 ? 1 + 0.14 * Math.max(0, 1 - (q - t2) / 0.09) : ph === 3 ? 1 - Math.pow((q - t3) / this.BACK, 1.6) : 0;
      if (ph === 0 && was !== 0) { p.hit.clear(); if (near && TrapArt.nearPlayer(G, p.x + 14, p.y + 14, 200)) { click = true; if (TrapArt.onCam(p.x, p.y) && rnd() < 0.5) FX.puff(p.x + rr(4, 24), p.y + rr(4, 24), 1, 8, null, '#5a5660'); } }
      if (ph === 1 && was === 0 && near && TrapArt.nearPlayer(G, p.x + 14, p.y + 14, 200)) shing = true;
      if (ph === 4 && was === 3) p.blood *= 0.72;                                                // each stroke wipes some of it off in the holes
      if (p.ext < 0.5) continue;
      // whatever stands on the plate while the points are up is run through, once a stroke
      const cx = p.x + 14, cy = p.y + 14, on = o => o.x > p.x - 2 && o.x < p.x + 30 && o.y > p.y - 1 && o.y < p.y + 30 && !(o.z > 10);
      if (!p.hit.has(P) && on(P) && !(G.dl && G.dl.falling)) {
        p.hit.add(P);
        const a = Math.hypot(P.x - cx, P.y - cy) > 2 ? Math.atan2(P.y - cy, P.x - cx) : P.moveDir + Math.PI;
        if (P.hurt(G, 16, a)) { p.blood = Math.max(p.blood, 0.7); Blood.spray(P.x, P.y, 6, -Math.PI / 2, 1.3, 10, 80, { vzMin: 80, vzMax: 170 }); Audio2.play('hit'); }
      }
      for (const e of G.enemies) {
        if (e.dead || e.untargetable || p.hit.has(e) || !on(e)) continue;
        p.hit.add(e);
        const away = Math.hypot(e.x - cx, e.y - cy) > 1 ? Math.atan2(e.y - cy, e.x - cx) : rr(0, TAU);
        const killed = e.hurt(G, { dmg: 45, kb: 26 * (e.mass || 1), heavy: true, death: 'impale', weapon: 'spikes', z: 8 }, -Math.PI / 2, away);
        p.blood = 1; if (killed) this.kills++;
        for (const o of this.plates) if (o !== p && Math.abs(o.x - p.x) < 34 && Math.abs(o.y - p.y) < 34 && o.ext > 0.5) o.blood = Math.max(o.blood, 0.5);
        Blood.spray(e.x, e.y, 8, -Math.PI / 2, 1.4, 18, 90, { vzMin: 110, vzMax: 230 }); Blood.splat(e.x, e.y, 2.5);
        if (TrapArt.onCam(e.x, e.y)) { G.hitstop = Math.max(G.hitstop, killed ? 7 : 4); Cam.shake(killed ? 0.4 : 0.22); FX.spark(e.x, e.y - 6, -Math.PI / 2, 6, 160, '#d8dce8'); Light.flash(e.x, e.y - 10, 34, '200,90,70', 0.12); }
        Audio2.play(killed ? 'hitHeavy' : 'hit'); if (!killed) Audio2.play('splat');
      }
      // blood runs down the iron and drips off
      if (p.blood > 0.35 && p.ext > 0.9 && rnd() < dt * 5 * p.blood) Blood.drop(p.x + 7 + Math.floor(rr(0, 3)) * 7, p.y + 8 + Math.floor(rr(0, 3)) * 7, rr(6, 13), rr(-6, 6), rr(-4, 4), 0, rr(0.12, 0.3));
    }
    if (click) Audio2.play('step', 1.9);
    if (shing) { Audio2.play('swing', 1.7); Audio2.play('glint'); }
    return true;
  }
  // on the floor: the ticking plate's lifted lip and the points showing in its holes (the rest is baked into the floor)
  draw(c) {
    const I = TrapArt.IRON;
    for (const p of this.plates) {
      if (!(p.tell > 0 || p.ext > 0) || !TrapArt.onCam(p.x + 14, p.y + 14)) continue;
      const q = this.phase(p), glint = p.ext <= 0 && q < 0.14;                       // the tick: the band catches the light for a moment
      c.fillStyle = glint ? 'rgb(190,192,204)' : 'rgb(124,124,138)'; c.fillRect(p.x + 1, p.y, 26, 1); c.fillRect(p.x, p.y + 1, 1, 26);
      if (glint) { c.fillStyle = 'rgb(124,124,138)'; c.fillRect(p.x + 1, p.y + 1, 26, 1); c.fillRect(p.x + 1, p.y + 2, 1, 25); }
      c.fillStyle = 'rgb(8,6,12)'; c.fillRect(p.x + 1, p.y + 27, 27, 1); c.fillRect(p.x + 27, p.y + 2, 1, 25);
    }
  }
  // standing: each row of spikes sorts with the bodies, so a demon on the plate has points in front of it and behind
  items(G, c, list) {
    for (const p of this.plates) {
      if (p.ext <= 0 && !(p.tell > 0) || !TrapArt.onCam(p.x + 14, p.y + 14)) continue;
      const h = p.ext > 0 ? Math.max(3, Math.round(p.ext * 17)) : 3, bl = p.ext > 0.3 ? Math.min(3, Math.ceil(p.blood * 3 - 0.2)) : 0, S = SpikeField.spike(h, Math.max(0, bl));
      for (let j = 0; j < 3; j++) { const by = p.y + 8 + j * 7; list.push([by + 0.3, () => { for (let i = 0; i < 3; i++) c.drawImage(S, p.x + 5 + i * 7, by - h - 1); }]); }
    }
  }
}

// ------------------------------------------------------------------ FLAME JETS
// A row of iron grates. Each hisses and glows (embers in the slots, a lick of flame), then throws up a column of fire for a
// second and more, then dies back to smoke. They fire in a wave along the row; the fire is a wall with a moving gap.
// o: { x0, y, n, pitch, pitchY (for a row running down the screen: a gate of fire across a passage), step, dir, period }
class FlameRow {
  constructor(G, o) {
    this.ground = true; this.o = o; this.y = o.y; this.T = o.period || o.n * o.step; this.TELL = 0.75; this.FIRE = 1.25; this.DIE = 0.3; this.H = 46;
    this.jets = []; this.kills = 0;
    for (let k = 0; k < o.n; k++) { if (o.skip && o.skip(k)) continue; this.jets.push({ x: o.x0 + k * o.pitch, y: o.y + k * (o.pitchY || 0), off: -(o.dir < 0 ? o.n - 1 - k : k) * o.step, lvl: 0, was: 9, seed: k * 1.7, tick: 0 }); }
    const g = G.arena.floorC.getContext('2d'), GR = FlameRow.grate();
    for (const j of this.jets) {
      // soot scorched into the flags round the grate, then the grate itself
      g.fillStyle = 'rgba(8,6,10,0.3)'; for (const [w, h] of [[30, 16], [26, 20], [34, 10]]) g.fillRect(j.x - w / 2, j.y - h / 2, w, h);
      g.drawImage(GR, j.x - 10, j.y - 6);
    }
    this.x0 = o.x0; this.x1 = o.x0 + (o.n - 1) * o.pitch; this.yc = o.y + (o.n - 1) * (o.pitchY || 0) / 2;
  }
  static grate() {
    if (FlameRow._gr) return FlameRow._gr;
    const cv = makeCanvas(20, 12), c = cv.getContext('2d'), I = TrapArt.IRON, R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    R(TrapArt.INK, 0, 0, 20, 12); R(I[2], 1, 1, 18, 10); R(I[4], 1, 1, 18, 1); R(I[3], 1, 2, 1, 9); R(I[1], 1, 10, 18, 1); R(I[1], 18, 2, 1, 8);
    for (let k = 0; k < 4; k++) { const x = 3 + k * 4; R(I[0], x, 3, 2, 6); R(I[3], x + 2, 3, 1, 6); R(I[1], x - 1, 3, 1, 6); }      // four slots between bars
    return (FlameRow._gr = cv);
  }
  phase(j) { return (((Game.time + j.off) % this.T) + this.T) % this.T; }
  clearFor(x0, x1) {
    let m = 99;
    for (const j of this.jets) {
      if (j.x + 12 < x0 || j.x - 12 > x1) continue;
      const q = this.phase(j); if (q >= this.TELL - 0.05 && q < this.TELL + this.FIRE + this.DIE) return 0;
      m = Math.min(m, (this.TELL - q + this.T) % this.T);
    }
    return m;
  }
  update(dt, G) {
    const t1 = this.TELL, t2 = t1 + this.FIRE, t3 = t2 + this.DIE, P = G.player;
    const near = TrapArt.nearPlayer(G, (this.x0 + this.x1) / 2, this.yc, 170 + (this.x1 - this.x0) / 2);
    let hiss = false, roar = false;
    for (const j of this.jets) {
      const q = this.phase(j), ph = q < t1 ? 0 : q < t2 ? 1 : q < t3 ? 2 : 3, was = j.was; j.was = ph; j.q = q; j.ph = ph;
      // lvl: 0 cold .. 1 a full column; the tell is a low lick that grows
      j.lvl = ph === 0 ? 0.1 + 0.12 * (q / t1) : ph === 1 ? Math.min(1, 0.3 + (q - t1) / 0.1) : ph === 2 ? 0.8 * (1 - (q - t2) / this.DIE) : 0;
      const see = TrapArt.onCam(j.x, j.y, 70);
      if (ph === 0 && was !== 0 && near && see) hiss = true;
      if (ph === 1 && was === 0 && near && see) { roar = true; FX.puff(j.x, j.y, 3, 26, null, '#4a3028'); }
      if (ph === 0 && see && rnd() < dt * 9) FX.spark(j.x + rr(-6, 6), j.y - 1, -Math.PI / 2, 1, 70, rnd() < 0.5 ? '#ff8a2a' : '#ffc060');
      if (ph === 1 && see) {
        if (G.frame % 4 === Math.round(j.seed * 3) % 4) Light.flash(j.x, j.y - 18, 74, '255,112,36', 0.16);
        if (rnd() < dt * 10) FX.spark(j.x + rr(-5, 5), j.y - rr(20, this.H), -Math.PI / 2 + rr(-0.3, 0.3), 1, 110, '#ffb040');
        if (rnd() < dt * 7) FX.dust.push({ x: j.x + rr(-4, 4), y: j.y, z: this.H + rr(-4, 8), vx: rr(-8, 8), vy: 0, vz: rr(30, 50), r: rr(1.6, 3), life: 0.7, max: 0.7, col: '#2c2630' });
      }
      if (ph === 2 && see && rnd() < dt * 14) FX.dust.push({ x: j.x + rr(-5, 5), y: j.y, z: rr(4, 26), vx: rr(-6, 6), vy: 0, vz: rr(24, 40), r: rr(1.6, 3.2), life: 0.8, max: 0.8, col: '#3a343c' });
      if (ph !== 1) continue;
      // in the fire: the knight is thrown out of it; a demon burns for as long as it stands there
      const inF = o => Math.abs(o.x - j.x) < 10 + (o.r || 6) * 0.4 && o.y > j.y - 8 && o.y < j.y + 7 && !(o.z > 40);
      if (inF(P) && !(G.dl && G.dl.falling)) {
        const a = Math.hypot(P.x - j.x, P.y - j.y) > 2 ? Math.atan2((P.y - j.y) * 2, P.x - j.x) : P.moveDir + Math.PI;
        if (P.hurt(G, 14, a)) { FX.spark(P.x, P.y - 14, -Math.PI / 2, 10, 150, '#ffb040'); Light.flash(P.x, P.y - 12, 50, '255,160,70', 0.25); }
      }
      j.tick -= dt;
      if (j.tick <= 0) for (const e of G.enemies) {
        if (e.dead || e.untargetable || !inF(e)) continue;
        j.tick = 0.3;
        const away = Math.atan2((e.y - j.y) * 2 + 0.01, e.x - j.x);
        const killed = e.hurt(G, { dmg: 15, kb: 50 * (e.mass || 1), death: 'impale', weapon: 'fire', z: 14 }, -Math.PI / 2, away);
        if (killed) this.kills++;
        e.burnT = 1.2; FX.spark(e.x, e.y - 16, -Math.PI / 2, 8, 150, '#ffb040'); Audio2.play('hit', 0.8);
        if (killed) for (let k = 0; k < 6; k++) FX.dust.push({ x: e.x + rr(-6, 6), y: e.y, z: rr(4, 26), vx: rr(-10, 10), vy: 0, vz: rr(20, 44), r: rr(2, 3.6), life: 0.9, max: 0.9, col: '#2c2630' });
      }
    }
    for (const e of G.enemies) if (e.burnT > 0) { e.burnT -= dt; if (rnd() < dt * 16) FX.spark(e.x + rr(-5, 5), e.y - rr(6, 28), -Math.PI / 2, 1, 80, rnd() < 0.5 ? '#ff8a2a' : '#ffd070'); if (rnd() < dt * 8) FX.dust.push({ x: e.x + rr(-4, 4), y: e.y, z: rr(18, 34), vx: 0, vy: 0, vz: rr(20, 36), r: rr(1.4, 2.4), life: 0.5, max: 0.5, col: '#2c2630' }); }
    if (hiss) Audio2.play('blink', 1);
    if (roar) { Audio2.play('swingHeavy', 0.6); Audio2.play('cast', 0.5); }
    return true;
  }
  // on the floor: embers glowing in the slots, and the fire's light on the flags
  draw(c) {
    for (const j of this.jets) {
      if (!(j.lvl > 0) || !TrapArt.onCam(j.x, j.y)) continue;
      const tq = Math.floor(Game.time * 14);
      for (let k = 0; k < 4; k++) for (let r = 0; r < 3; r++) {
        const v = (Math.sin(tq * 1.9 + k * 2.3 + r * 1.1 + j.seed) + 1) / 2 * (0.5 + j.lvl);
        c.fillStyle = v > 1.1 ? '#ffd070' : v > 0.75 ? '#ff8a2a' : v > 0.4 ? '#d0401c' : '#7a1c0c'; c.fillRect(j.x - 7 + k * 4, j.y - 3 + r * 2, 2, 2);
      }
    }
  }
  items(G, c, list) {
    for (const j of this.jets) { if (j.lvl > 0 && TrapArt.onCam(j.x, j.y, 70)) list.push([j.y + 4, () => FlameRow.flame(c, j.x, j.y, Math.round(this.H * j.lvl), 5 + 9 * Math.min(1, j.lvl * 1.4), j.seed)]); }
  }
  // a column of fire in four flat tones (deep red, orange, yellow, a pale heart), two pixels to a row, swaying more toward
  // the top, with a few torn-off tongues above it; it moves in steps (14 a second), like a drawn flame
  static flame(c, x, y, Hf, wb, seed) {
    const tq = Math.floor(Game.time * 14) / 14, L = [['#a02614', 1, 1], ['#ec6a1c', 0.7, 0.86], ['#ffb43a', 0.42, 0.62], ['#ffe9a8', 0.18, 0.36]];
    if (Hf < 3) return;
    for (const [col, wk, hk] of L) {
      c.fillStyle = col;
      for (let j = 0; j < Hf * hk; j += 2) {
        const u = j / Hf, prof = u < 0.12 ? 0.72 + u * 2.3 : Math.pow(1 - (u - 0.12) / 0.88, 0.85);
        const sway = Math.sin(tq * 11 + j * 0.21 + seed) * u * 3.5 + Math.sin(tq * 23 + j * 0.5 + seed * 2) * u * 1.6;
        const w = Math.max(wk === 1 ? 1 : 0, Math.round(wb * prof * wk * (1 + 0.2 * Math.sin(tq * 17 + j * 0.4 + seed))));
        if (w > 0) c.fillRect(Math.round(x + sway - w / 2), y - j - 1, w, 2);
      }
    }
    if (Hf > 20) for (let k = 0; k < 3; k++) {
      const q = (tq * 2.4 + k / 3 + seed * 0.37) % 1, s = q < 0.4 ? 3 : q < 0.75 ? 2 : 1;
      c.fillStyle = q < 0.5 ? '#ec6a1c' : '#a02614'; c.fillRect(Math.round(x + Math.sin(k * 2.1 + seed + tq * 3) * 4 - s / 2), Math.round(y - Hf * (0.8 + q * 0.45)), s, s + 1);
    }
  }
}

// ------------------------------------------------------------------ THE CHASM
// Whatever ends up over a pit goes down it. The knight comes back at the last firm ground he stood on, hurt; a demon knocked
// or lunging over the edge is gone for good; bodies and pieces go the same way. A roll carries him over a short gap.
const Pits = {
  init(G) { this.G = G; this.fallers = []; this.pf = null; this.safe = { x: G.player.x, y: G.player.y }; this.deaths = 0; this.falls = 0; if (!this.tmp) { this.tmp = makeCanvas(200, 150); this.tx = this.tmp.getContext('2d'); } },
  deep(A, x, y, m) { return A.pitAt(x, y) && A.pitAt(x - m, y) && A.pitAt(x + m, y) && A.pitAt(x, y - m) && A.pitAt(x, y + m); },
  pitOf(A, x, y) { return (A.pits || []).find(p => x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1) || null; },
  update(G, dt) {
    const A = G.arena, P = G.player; if (!A.pitM) return;
    if (!this.pf) {
      const air = P.state === 'roll' && !P.sliding;
      // the last firm ground: never a pier that is cracking under him
      if (!air && !A.pitNear(P.x, P.y, 6) && !Ruins.unsafe(P.x, P.y)) { this.safe.x = P.x; this.safe.y = P.y; }
      if (!air && this.deep(A, P.x, P.y, 2)) {
        // over the edge. Into the ruin's dark it is a long way down: he drops out of sight, a beat, a thud far below, and he
        // is back at the last firm ground with half of him gone (it can kill him)
        const pit = this.pitOf(A, P.x, P.y), far = !!(pit && pit.ruin);
        this.pf = { t: 0, x: P.x, y: P.y, done: false, far, T: far ? 1.75 : 0.95 }; this.falls++; G.dl.falling = true; P.vx = P.vy = 0; P.state = 'move'; P.leap = null;
        Audio2.play('roll'); FX.puff(P.x, P.y, 5, 22, null, '#8a8490');
        if (far) { Audio2.play('hurt', 0.5); Cam.shake(0.2); for (let k = 0; k < 6; k++) FX.dust.push({ x: P.x + rr(-8, 8), y: P.y + rr(-2, 4), z: rr(0, 6), vx: rr(-10, 10), vy: rr(-4, 4), vz: rr(-40, -10), r: rr(1, 2), life: 0.8, max: 0.8, col: '#6e6874' }); }
      }
    } else {
      const f = this.pf; f.t += dt; P.x = f.x; P.y = f.y; P.z = -360 * f.t * f.t - 20 * f.t;
      if (!f.far && f.t > 0.62 && !f.thud) { f.thud = true; Audio2.play('hit', 0.6); Cam.shake(0.3); }
      if (f.far && f.t > 1.2 && !f.thud) { f.thud = true; Audio2.play('hitHeavy', 0.22); Audio2.play('step', 0.3); Cam.shake(0.12); G.hurtFlash = Math.max(G.hurtFlash, 0.25); }
      if (f.t > f.T) {
        // back on the edge he left, the worse for it
        const a = Math.atan2(this.safe.y - f.y, this.safe.x - f.x), dmg = f.far ? Math.ceil(P.maxHp / 2) : 12;
        P.x = this.safe.x; P.y = this.safe.y; P.z = 0; P._px = P.x; P._py = P.y; this.pf = null; G.dl.falling = false;
        const iron = typeof Items !== 'undefined' ? Items.ironBlock : null; if (iron) Items.ironBlock = null;          // (a fall is no blow to ring off)
        P.iframes = 0;
        try { if (P.hurt(G, dmg, a)) { P.iframes = 1.2; } } finally { if (iron) Items.ironBlock = iron; }
        P.vx = P.vy = 0;
        FX.puff(P.x, P.y, 6, 24); FX.ring(P.x, P.y, 2, 14, 0.3, '#b8b0a0');
        if (f.far) { G.hurtFlash = Math.max(G.hurtFlash, 0.5); Cam.shake(0.5); Light.flash(P.x, P.y - 12, 50, '200,60,50', 0.3); }
      }
    }
    for (const e of G.enemies) {
      if (e.dead || e.boss || e.z > 2 || !this.deep(A, e.x, e.y, 1)) continue;
      e.dead = true; this.deaths++; G.onKill(e); if (e.rake) { e.rake.emitting = false; e.rake = null; }
      this.fallers.push({ kind: 'e', o: e, t: 0, x: e.x, y: e.y }); Audio2.play('shriek'); FX.puff(e.x, e.y, 4, 20, null, '#8a8490');
    }
    for (let k = Blood.gibs.length - 1; k >= 0; k--) {
      const g = Blood.gibs[k]; if (g.z > 1 || !A.pitAt(g.x, g.y)) continue;
      Blood.gibs.splice(k, 1); Blood.spurts = Blood.spurts.filter(s => s.host !== g); this.fallers.push({ kind: 'g', o: g, t: 0, x: g.x, y: g.y });
    }
    for (const j of G.javelins) if (j.stuck && A.pitAt(j.x, j.y)) j.life = 0;
    for (const f of this.fallers) {
      f.t += dt; f.o.z = -360 * f.t * f.t - 20 * f.t;
      if (f.kind === 'e' && f.t > 0.75 && !f.thud) { f.thud = true; Audio2.play('splat'); Audio2.play('step', 0.5); FX.dust.push({ x: f.x, y: f.y + 30, z: 0, vx: 0, vy: -4, vz: 6, r: 3, life: 0.7, max: 0.7, col: '#4a4650' }); }
    }
    this.fallers = this.fallers.filter(f => f.t < 0.9);
  },
  // a falling thing: above the line of its feet it stands in front of whatever is north of it; below that line it has gone
  // under the floor, so it shows only where the dark is, sinking into it
  drawFalling(c, x, y, z, draw) {
    const A = this.G.arena, p = A.pits.find(q => x >= q.x0 - 4 && x < q.x1 + 4 && y >= q.y0 - 4 && y < q.y1 + 4); if (!p) return;
    const yl = Math.round(y), T = this.tx, tw = 200, th = 150, x0 = Math.round(x) - tw / 2;
    c.save(); c.beginPath(); c.rect(x0, yl - 120, tw, 120); c.clip(); draw(c); c.restore();
    T.setTransform(1, 0, 0, 1, 0, 0); T.globalCompositeOperation = 'source-over'; T.globalAlpha = 1; T.clearRect(0, 0, tw, th);
    T.setTransform(1, 0, 0, 1, -x0, -yl); draw(T); T.setTransform(1, 0, 0, 1, 0, 0);
    T.globalCompositeOperation = 'destination-in'; T.drawImage(p.maskC, p.x0 - x0, p.y0 - yl);
    T.globalCompositeOperation = 'source-atop'; T.fillStyle = `rgba(7,6,10,${clamp(-z / 110, 0, 1).toFixed(2)})`; T.fillRect(0, 0, tw, th);
    T.globalCompositeOperation = 'source-over';
    c.drawImage(this.tmp, x0, yl);
  },
  items(G, c, list) {
    for (const f of this.fallers) list.push([f.y + 0.2, () => this.drawFalling(c, f.x, f.y, f.o.z, f.kind === 'e' ? k => f.o.draw(k) : k => Blood.drawGib(k, f.o))]);
    if (this.pf) { const P = G.player; list.push([this.pf.y + 0.2, () => this.drawFalling(c, P.x, P.y, P.z, k => P.draw(k))]); }
  },
};

// ------------------------------------------------------------------ THE RUIN: piers that give way, and the leap
// Some of a ruin's piers are cracked through (a hairline crack across the top and a loose chip or two: Furnish paints them).
// A moment after he lands on one it starts to go: it shudders, grit runs off its edges into the dark, the cracks open; then
// it drops away whole, falling and darkening into the pit, and whatever is still on it goes with it. It never comes back
// (the generator never needs one for the way across). The safe point he comes back to after a fall is never on one.
const Ruins = {
  SHAKE: 0.75,
  init(G) {
    this.G = G; this.list = []; const F = Gen.floor, A = G.arena; if (!F || !A.pitM) return;
    for (const q of F.rooms) for (const s of q.isles || []) if (s.crumble) this.list.push({ s, room: q, t: -1, gone: false, fall: 0, spr: null });
  },
  on(o, s, m = 1) { return o.x > s.x0 - m && o.x < s.x1 + m && o.y > s.y0 - m && o.y < s.y1 + m; },
  unsafe(x, y) { return (this.list || []).some(c => !c.gone && x > c.s.x0 - 4 && x < c.s.x1 + 4 && y > c.s.y0 - 4 && y < c.s.y1 + 4); },
  update(G, dt) {
    const P = G.player, air = P.state === 'roll' && !P.sliding;
    for (const c of this.list) {
      if (c.gone) { c.fall += dt; continue; }
      const s = c.s;
      if (c.t < 0) {
        if (P.alive && !air && !(G.dl && G.dl.falling) && this.on(P, s)) { c.t = 0; c.spr = this.grab(G.arena, s); Audio2.play('stoneCrack', 0.95, { x: s.x, y: s.y }); Audio2.play('rock', 0.55); Cam.shake(0.15); }
        continue;
      }
      c.t += dt;
      if (TrapArt.onCam(s.x, s.y) && rnd() < dt * (10 + 30 * c.t)) {               // grit off its edges, down into the dark
        const side = rnd() < 0.5, x = side ? (rnd() < 0.5 ? s.x0 : s.x1) : rr(s.x0, s.x1), y = side ? rr(s.y0, s.y1) : s.y1;
        FX.dust.push({ x, y: y + 1, z: 0, vx: rr(-4, 4), vy: rr(0, 6), vz: rr(-60, -20), r: rr(0.8, 1.6), life: 0.7, max: 0.7, col: rnd() < 0.5 ? '#8a8490' : '#5e5866' });
      }
      if (c.t > this.SHAKE) this.drop(G, c);
    }
  },
  // the pier's picture: its top and the shaft under it, from the baked floor
  grab(A, s) {
    const x0 = s.x0 - 2, y0 = s.y0 - 2, w = s.x1 - s.x0 + 4, h = s.y1 - s.y0 + 64, cv = makeCanvas(w, h), g = cv.getContext('2d');
    g.drawImage(A.floorC, x0, y0, w, h, 0, 0, w, h);
    // only what is the pier: the top, and the shaft as far down as nothing else stands in the way
    const im = g.getImageData(0, 0, w, h), D = im.data, M = A.pitM;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = x0 + i, y = y0 + j, top = x >= s.x0 - 1 && x < s.x1 + 1 && y >= s.y0 - 1 && y < s.y1 + 4;
      let shaft = false; if (!top && x >= s.x0 && x < s.x1 && y >= s.y1) { shaft = true; for (let yy = s.y1 + 3; yy <= y; yy++) if (!M[yy * A.w + x]) { shaft = false; break; } }
      if (!top && !shaft) D[(j * w + i) * 4 + 3] = 0;
    }
    g.putImageData(im, 0, 0);
    return { cv, x: x0, y: y0 };
  },
  drop(G, c) {
    const A = G.arena, s = c.s, w = A.w, P = A.pits.find(p => s.x >= p.x0 && s.x < p.x1 && s.y >= p.y0 && s.y < p.y1);
    c.gone = true; c.fall = 0;
    // the hole it leaves: nothing underfoot, and the dark where it stood (its top and its shaft)
    const g = A.floorC.getContext('2d'), VD = 'rgb(7,6,10)';
    for (let x = s.x0 - 2; x < s.x1 + 2; x++) {
      let y = s.y0 - 2; for (; y < s.y1 + 3; y++) { const i = y * w + x; if (!A.mask[i]) { A.pitM[i] = 1; if (A.brM) A.brM[i] = 0; } }
      let y2 = y; while (y2 < s.y1 + 140 && A.pitM[y2 * w + x]) y2++;
      g.fillStyle = VD; g.fillRect(x, s.y0 - 2, 1, y2 - (s.y0 - 2));
    }
    if (P && P.maskC) { const mc = P.maskC.getContext('2d'); mc.fillStyle = '#000'; mc.fillRect(s.x0 - 2 - P.x0, s.y0 - 2 - P.y0, s.x1 - s.x0 + 4, s.y1 - s.y0 + 5); }
    G.navs = {};
    Audio2.play('crumbleBreak', 0.8, { x: s.x, y: s.y, vol: 0.75 }); Cam.shake(0.4);
    for (let k = 0; k < 10; k++) FX.dust.push({ x: rr(s.x0, s.x1), y: rr(s.y0, s.y1), z: rr(0, 8), vx: rr(-20, 20), vy: rr(-8, 8), vz: rr(0, 20), r: rr(2, 4), life: rr(0.6, 1.1), max: 1.1, col: rnd() < 0.5 ? '#8a8490' : '#6e6874' });
  },
  // a pier giving way: shaking in place (drawn over the baked one), its cracks opening; then dropping into the dark
  ground(G, c) {
    for (const q of this.list) {
      const s = q.s; if (!q.spr || !TrapArt.onCam(s.x, s.y, 80)) continue;
      if (!q.gone) {
        const k = q.t / this.SHAKE, j = k > 0.25 ? (Math.floor(G.time * 40) % 2 ? 1 : -1) * (k > 0.7 ? 1 : 0.5) : 0;
        if (j) { c.fillStyle = 'rgb(7,6,10)'; c.fillRect(s.x0 - 1, s.y0 - 1, s.x1 - s.x0 + 2, s.y1 - s.y0 + 2); c.drawImage(q.spr.cv, q.spr.x + Math.round(j), q.spr.y); }
        this.cracks(c, s, k);
      } else if (q.fall < 1.3) {
        const z = -(320 * q.fall * q.fall + 30 * q.fall), spr = q.spr, b = s.y1;
        Pits.drawFalling(c, (s.x0 + s.x1) / 2, b, z, k => k.drawImage(spr.cv, spr.x, spr.y - z));
      }
    }
  },
  // cracks across the top, opening as it goes (k 0..1)
  cracks(c, s, k) {
    const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); }, cx = Math.round((s.x0 + s.x1) / 2), cy = Math.round((s.y0 + s.y1) / 2), n = Math.round(4 + k * 10);
    for (const [dx, dy] of [[1, 0.4], [-1, -0.3], [0.3, 1], [-0.5, -1]]) {
      let x = cx, y = cy; for (let i = 0; i < n; i++) { x += dx; y += dy * ((i % 2) ? 1 : 0.5); if (x <= s.x0 + 1 || x >= s.x1 - 1 || y <= s.y0 + 1 || y >= s.y1 - 1) break; R(TrapArt.INK, Math.round(x), Math.round(y), k > 0.5 ? 2 : 1, 1); }
    }
  },
};

// THE LEAP. A roll begun toward a drop (one within a stride ahead of him) is a leap: the same tumble, but up off the floor in
// an arc (his height, his shadow left on the ground below him) and carried further and straight, about 52 px, so it clears
// a gap a roll would not; he comes down in a puff of dust. A roll on flat ground stays a roll. It is paid for as a roll is.
// How far: to the first firm ground over the gap and a stride onto it (26..56 px), so a short hop onto a small pier doesn't
// carry him off its far side; a gap wider than that he falls short of.
const Leap = {
  MAX: 56, H: 13,
  // the leap's length if there is a drop ahead along a (one starting within a stride), else 0
  ahead(A, x, y, a) {
    if (!A || !A.pitM) return 0;
    const c = Math.cos(a), s = Math.sin(a); let d0 = -1;
    for (let d = 4; d <= 22 && d0 < 0; d += 2) if (A.pitAt(x + c * d, y + s * d) && A.pitAt(x + c * (d + 2), y + s * (d + 2))) d0 = d;
    if (d0 < 0) return 0;
    for (let d = d0; d <= this.MAX + 6; d++) {
      let firm = true; for (let k = 0; k < 4 && firm; k++) if (A.pitAt(x + c * (d + k), y + s * (d + k)) || A.solid(x + c * (d + k), y + s * (d + k))) firm = false;
      if (firm) return clamp(d + 10, 26, this.MAX);
    }
    return this.MAX;
  },
};
if (typeof Knight !== 'undefined') {
  const sr = Knight.prototype.startRoll, ur = Knight.prototype.updateRoll;
  Knight.prototype.startRoll = function (mv, G) {
    const r = sr.apply(this, arguments); G = G || Game;
    const d = this.state === 'roll' && G.arena ? Leap.ahead(G.arena, this.x, this.y, this.rollDir) : 0;
    this.leap = d ? { dir: this.rollDir, up: true, dist: d } : null;
    if (this.leap) { Audio2.play('step', 0.5); FX.puff(this.x, this.y, 3, 22, this.rollDir + Math.PI); }
    return r;
  };
  Knight.prototype.updateRoll = function (dt, mv, G) {
    const L = this.leap;
    if (!L || this.sliding) return ur.apply(this, arguments);
    const r = ur.call(this, dt, { x: 0, y: 0 }, G), k = Math.min(1, this.t / TUNE.rollTime);        // (no steering in the air)
    if (this.state === 'roll' && k < 1) {
      this.rollDir = L.dir; this.face = L.dir; const v = L.dist / TUNE.rollTime;
      this.vx = Math.cos(L.dir) * v; this.vy = Math.sin(L.dir) * v; this.z = 4 * Leap.H * (0.6 + 0.4 * L.dist / Leap.MAX) * k * (1 - k);
    } else {
      this.z = 0;
      if (L.up) { L.up = false; FX.puff(this.x, this.y, 6, 30); FX.puff(this.x, this.y, 3, 18, L.dir); Audio2.play('step', 0.8); }
      if (this.state !== 'roll') this.leap = null;
    }
    return r;
  };
}

// ------------------------------------------------------------------ THE NEW ROOMS' FURNISHINGS
// What is painted into the ruin, the bridge, the ossuary and the shop, and what stands in the shop. Painted things go into the
// floor's baked layers (Gen.hooks.paint, before the walls are laid over the floor); standing things (the shop's counter) are
// sprites drawn here in code from a few flat tones, outlined, lit from the upper left, sorted with the bodies by their foot,
// solid at their footprint (mask 2, as a crate is). Furnish.build runs before the props are placed, so barrels keep off them.
const Furnish = {
  ST: ['#1c1822', '#3a3442', '#5a5462', '#7c7682', '#9e98a0', '#bcb6b4', '#d4cec6'],      // stone, dark to light
  WD: ['#2a1a10', '#4a2e1a', '#6a4426', '#8c5e34', '#a87a46', '#c49a62'],                    // wood
  list: [], lights: [],
  sprite(key, w, h, ax, ay, fn) { return typeof PropArt !== 'undefined' ? PropArt.get('fu_' + key, () => PropArt.draw(w, h, ax, ay, fn)) : null; },
  // ---- the sprites
  // the shopkeeper's counter: a board along the mouth of his recess on two trestles, its end toward us. The props' dark wood
  // (it stands in the nook's lamplight: the pale tones would glow): planks laid lengthwise, a lit west edge, a shaded east one,
  // the joints and a nail or two; the end grain and the trestle's legs under it
  counter(h) {
    const D = ['#281a10', '#3a2616', '#503620', '#72502c', '#86603a', '#96683a'];
    return this.sprite('counter' + h, 12, h + 12, 6, h + 11, put => {
      for (let y = 0; y < h; y++) for (let x = 1; x < 11; x++) {
        let c = x === 1 ? D[4] : x === 2 ? D[5] : x === 10 ? D[1] : x === 9 ? D[2] : x === 5 || x === 6 ? (x === 5 ? D[2] : D[4]) : D[3];
        if (y === 0) c = x < 9 ? D[5] : D[3];
        if ((y + (x < 6 ? 0 : 9)) % 23 === 22 && x > 1 && x < 10) c = D[1];                                  // the boards' butt joints, staggered
        if ((y % 23 === 4 || y % 23 === 17) && (x === 3 || x === 8)) c = '#9a9ca6';                          // nails
        put(x, y, c);
      }
      for (let y = h; y < h + 6; y++) for (let x = 1; x < 11; x++) put(x, y, y === h ? D[4] : y === h + 5 ? D[0] : x === 1 ? D[3] : x >= 9 ? D[1] : (x === 5 || x === 6) ? D[1] : D[2]);   // the end of the boards
      for (let y = h + 6; y < h + 11; y++) for (const x of [2, 3, 8, 9]) put(x, y, x === 2 || x === 8 ? D[2] : D[0]);   // the trestle's legs
    });
  },
  // what lies in an ossuary niche (10 x 9 inside): a skull facing out or turned, long bones stacked under a skull's dome, bones
  // crossed before a skull, ribs and a spine, a jaw and a bone; drawn with the bone piles' own pieces (PropArt), each outlined
  niche(k) {
    if (typeof PropArt === 'undefined') return { cv: makeCanvas(1, 1) };
    const A = PropArt, B = A.BONEP;
    return A.get('niche' + k, () => A.layers(10, 9, 0, 0, [
      [p => A.skull(p, 1, 2, 'front')],
      [p => A.skull(p, 2, 2, 'right')],
      [p => A.skull(p, 1, 2, 'left')],
      [p => A.bone(p, 1, 7, 8, 7), p => A.bone(p, 0, 5, 7, 5), p => A.skull(p, 3, 1, 'dome')],
      [p => A.skull(p, 2, 1, 'front'), p => A.bone(p, 0, 7, 9, 5), p => A.bone(p, 1, 5, 8, 8)],
      [p => A.rib(p, 1, 5, 6), p => A.rib(p, 2, 7, 6), p => A.spine(p, 1, 8, 4), p => { p(7, 2, B.L); p(8, 2, B.H); p(7, 3, B.M); p(8, 3, B.S); }],
    ][k]));
  },
  // ---- painting (Gen.hooks.paint)
  paint(A, F, L) {
    if (!F || !F.rooms) return;
    const g = L.ground, R = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
    const rng = Gen.rng(F.seed + '/' + F.depth + '/furnish');
    for (const q of F.rooms) {
      if (q.kind === 'ruin') this.paintRuin(A, q, g, R, rng);
      else if (q.kind === 'bridge') this.paintBridge(A, q, g, R, rng);
      else if (q.kind === 'ossuary') this.paintOssuary(A, q, g, L.face, R, rng);
      else if (q.kind === 'shop') this.paintShop(A, q, g, L.face, R, rng);
    }
  },
  // rubble: a few small stones, outlined, lit on top
  rubble(g, R, x, y, n, rng, dark = 1) {
    for (let k = 0; k < n; k++) {
      const sx = Math.round(x + rng.range(-6, 6)), sy = Math.round(y + rng.range(-3, 3)), w = rng.int(2, 4), h = rng.int(1, 2), v = dark;
      R(g, TrapArt.INK, sx - 1, sy - 1, w + 2, h + 2); R(g, `rgb(${150 * v | 0},${144 * v | 0},${146 * v | 0})`, sx, sy, w, 1); if (h > 1) R(g, `rgb(${100 * v | 0},${95 * v | 0},${102 * v | 0})`, sx, sy + 1, w, h - 1);
    }
  },
  crack(g, R, x, y, len, dir, rng, w = 1) {
    let cx = x, cy = y;
    for (let i = 0; i < len; i++) { R(g, TrapArt.INK, cx, cy, w, 1); if (i % 3 === 0) R(g, 'rgba(190,184,180,0.55)', cx + (dir > 0 ? -1 : 1), cy - 1, 1, 1); cx += dir; if (rng.chance(0.45)) cy += rng.chance(0.5) ? 1 : -1; }
  },
  paintRuin(A, q, g, R, rng) {
    const P = (A.pits || []).find(p => p.ruin && p.x0 === q.x0 && p.y0 === q.ledges.yN); if (!P) return;
    // the piers: old masonry, cracked, a few loose stones; the cracked-through ones a little more broken (the tell)
    for (const s of q.isles) {
      const w = s.x1 - s.x0, h = s.y1 - s.y0;
      if (rng.chance(0.6)) this.crack(g, R, s.x0 + rng.int(4, Math.max(5, w - 10)), s.y0 + rng.int(4, Math.max(5, h - 6)), rng.int(4, 8), rng.chance(0.5) ? 1 : -1, rng);
      if (rng.chance(0.5)) this.rubble(g, R, s.x0 + rng.int(6, Math.max(7, w - 6)), s.y0 + rng.int(5, Math.max(6, h - 5)), rng.int(1, 2), rng);
      if (s.crumble) {
        const y = Math.round((s.y0 + s.y1) / 2) + rng.int(-3, 3);
        this.crack(g, R, s.x0 + 3, y, w - 6, 1, rng, 1);                                                       // a crack right across it
        this.crack(g, R, Math.round((s.x0 + s.x1) / 2), s.y0 + 4, Math.max(3, Math.floor(h / 3)), rng.chance(0.5) ? 1 : -1, rng);
        R(g, 'rgb(7,6,10)', s.x1 - 4, s.y0 + 3, 2, 2); R(g, 'rgb(7,6,10)', s.x0 + 3, s.y1 - 6, 2, 1);                   // chips gone, the dark showing
        this.rubble(g, R, s.x0 + w * 0.3, s.y1 - 5, 2, rng);
      }
    }
    // the ledges' broken edges: cracks running back from the rim, stones lying at it
    for (const yy of [q.ledges.yN, q.ledges.yS]) for (let x = q.x0 + rng.int(8, 30); x < q.x1 - 10; x += rng.int(28, 60)) {
      const north = yy === q.ledges.yN; this.crack(g, R, x, north ? yy - 3 : yy + 3, rng.int(5, 10), rng.chance(0.5) ? 1 : -1, rng);
      if (rng.chance(0.5)) this.rubble(g, R, x + rng.int(-8, 8), north ? yy - 7 : yy + 8, rng.int(1, 3), rng);
    }
  },
  paintBridge(A, q, g, R, rng) {
    const P = (A.pits || []).find(p => p.span && p.x0 === q.x0 && p.y0 === q.ledges.yN); if (!P) return;
    const b = P.bridges[0];
    // the span's flags: a joint every 12 px across it, a crack here and there, a lip of stone broken off its edges
    for (let y = b[1] + 6; y < b[3] - 2; y += 12) { R(g, 'rgba(20,16,26,0.55)', b[0] + 1, y, b[2] - b[0] - 2, 1); R(g, 'rgba(200,194,188,0.25)', b[0] + 1, y + 1, b[2] - b[0] - 2, 1); }
    for (let y = b[1] + rng.int(10, 30); y < b[3] - 10; y += rng.int(30, 60)) this.crack(g, R, b[0] + rng.int(6, 20), y, rng.int(4, 9), rng.chance(0.5) ? 1 : -1, rng);
    for (const yy of [q.ledges.yN, q.ledges.yS]) for (let x = q.x0 + rng.int(8, 30); x < q.x1 - 10; x += rng.int(30, 64)) if (x < b[0] - 16 || x > b[2] + 8) this.rubble(g, R, x, yy === q.ledges.yN ? yy - 6 : yy + 7, rng.int(1, 2), rng);
  },
  // the ossuary: every face in the room is a wall of niches, a skull or a stack of bones in each
  paintOssuary(A, q, g, face, R, rng) {
    const niches = (x0, x1, top) => {
      for (const row of [11, 27]) for (let x = x0 + 4 + (row === 27 ? 7 : 0); x + 10 <= x1 - 3; x += 14) {
        const y = top + row;
        R(face, TrapArt.INK, x - 1, y - 1, 12, 11);
        R(face, 'rgb(14,11,18)', x + 2, y, 6, 1); R(face, 'rgb(14,11,18)', x + 1, y + 1, 8, 1); R(face, 'rgb(14,11,18)', x, y + 2, 10, 7);
        R(face, 'rgb(150,144,146)', x - 1, y + 9, 12, 1); R(face, 'rgb(100,95,102)', x - 1, y + 10, 12, 1);       // the sill
        // what lies in it: the bone piles' own skulls, long bones, ribs (PropArt), in the niche's shade
        const v = rng(), k = v < 0.24 ? 0 : v < 0.4 ? 1 : v < 0.52 ? 2 : v < 0.7 ? 3 : v < 0.82 ? 4 : v < 0.9 ? 5 : -1;
        if (k >= 0) { const sp = this.niche(k); face.drawImage(sp.cv, x - 1, y - 1); }
        R(face, 'rgba(10,8,14,0.35)', x, y, 10, 2);                                                              // the shade under its head
      }
    };
    for (const sh of q.shelves || []) niches(sh[0], sh[2], sh[3]);
    for (const st of q.wallN || []) niches(st.x0, st.x1, st.y - 48);
    // bones scattered over the floor, more toward the walls
    if (typeof PropArt !== 'undefined') for (let k = 0, n = rng.int(6, 11); k < n; k++) {
      const x = rng.int(q.x0 + 10, q.x1 - 10), y = rng.int(q.y0 + 56, q.y1 - 8);
      if (!A.dun.floor.grid.clearAt(x, y, 6)) continue;
      const sp = PropArt.stray(rng.int(0, 3)); g.drawImage(sp.cv, x - sp.ax, y - sp.ay);
    }
  },
  // the shop: shelves of jars on the back of the recess, a lantern hung in it
  paintShop(A, q, g, face, R, rng) {
    const N = q.nook, west = N.side === 'W';                                                         // (the rug before the stall is the shop's own)
    // the recess's back wall: two shelves with pots and bottles
    const bx0 = N.x0 + 4, bx1 = N.x1 - 4;
    for (const sy of [N.y0 + 18, N.y0 + 34]) {
      R(face, '#4a2e1a', bx0, sy, bx1 - bx0, 2); R(face, '#8c5e34', bx0, sy, bx1 - bx0, 1); R(face, 'rgba(10,8,14,0.4)', bx0, sy + 2, bx1 - bx0, 2);
      for (let x = bx0 + 2; x < bx1 - 3; x += rng.int(5, 8)) { const h = rng.int(3, 6), col = rng.pick(['#3a6a4a', '#6a3a2a', '#4a4a7a', '#8a7a4a', '#5a5a5a']); R(face, TrapArt.INK, x - 1, sy - h - 1, 5, h + 1); R(face, col, x, sy - h, 3, h); R(face, 'rgba(255,255,255,0.35)', x, sy - h, 1, Math.max(1, h - 2)); }
    }
    // a lantern on a chain from the recess's ceiling
    const lx = Math.round((N.x0 + N.x1) / 2) + (west ? 6 : -6);
    for (let y = N.y0; y < N.y0 + 8; y++) R(face, y % 2 ? '#3e3e4a' : '#5e606c', lx, y, 1, 1);
    R(face, TrapArt.INK, lx - 3, N.y0 + 8, 7, 9); R(face, '#5e606c', lx - 2, N.y0 + 9, 5, 1); R(face, '#ffd890', lx - 2, N.y0 + 10, 5, 5); R(face, '#fff4d0', lx - 1, N.y0 + 11, 2, 3); R(face, '#3e3e4a', lx - 2, N.y0 + 15, 5, 1);
  },
  // ---- standing things (Gen.hooks.build, before the props)
  build(A, F) {
    this.list = []; if (!F || !F.rooms) return;
    const put = (s, x, y, foot, o = {}) => { if (!s) return; const it = Object.assign({ s, x: Math.round(x), y: Math.round(y) }, o); this.list.push(it); if (foot) A.blockRect(foot[0], foot[1], foot[2], foot[3], 2); return it; };
    for (const q of F.rooms) {
      if (q.kind === 'shop') {
        const c = q.shop.counter, N = q.nook, h = c.y1 - c.y0;
        put(this.counter(h), (c.x0 + c.x1) / 2, c.y1 + 11, [c.x0 - 1, c.y0, c.x1 + 1, c.y1 + 2], { rows: h });      // (long north to south: sorted a row at a time)
        A.lights.push({ x: Math.round((N.x0 + N.x1) / 2), y: N.y0 + 14, r: 90, ph: 1 }); A.lights.push({ x: Math.round(q.cx), y: q.y0 + 120, r: 110, ph: 3 });
      }
    }
  },
  items(G, c, list) {
    for (const it of this.list) {
      if (!TrapArt.onCam(it.x, it.y, 60)) continue;
      if (it.rows) {
        // a thing lying long north to south (the counter): its top in 2 px rows, each sorted by the ground it stands over, so
        // a body beside its north end is not drawn under its south end; its end face with its foot
        const S = it.s, x0 = it.x - S.ax, y0 = it.y - S.ay;
        for (let j = 0; j < it.rows; j += 2) list.push([y0 + j + 1.6, () => c.drawImage(S.cv, 0, j, S.w, Math.min(2, it.rows - j), x0, y0 + j, S.w, Math.min(2, it.rows - j))]);
        list.push([it.y - 11.5, () => c.drawImage(S.cv, 0, it.rows, S.w, S.h - it.rows, x0, y0 + it.rows, S.w, S.h - it.rows)]);
        continue;
      }
      list.push([it.y - 0.5, () => {
        c.drawImage(it.s.cv, it.x - it.s.ax, it.y - it.s.ay);
        for (const [x, y] of it.candles || []) { const f = Math.floor(G.time * 9 + x) % 3; c.fillStyle = '#ffb040'; c.fillRect(x, y - 3 - (f === 1 ? 1 : 0), 2, 3 + (f === 1 ? 1 : 0)); c.fillStyle = '#fff2c0'; c.fillRect(x, y - 2, 1, 2); }
      }]);
    }
  },
};

// ------------------------------------------------------------------ WATER
// A low stretch of a floor under dark still water (where: Gen's floor.flood). Painted into the floor once, flag by flag: each
// flag (found from the tile laid there: Arena.groutAt) lies at its own depth, the mortar round it a little lower, so the water
// takes the floor's own shapes. Out from the lowest part: damp stone, then the joints run wet (thin puddles in the mortar),
// then the lowest flags go under, ankle-deep with the joints showing through, then deeper, where the flags all but vanish. A
// wet darker band on the stone at its edge, a thin lit rim on the water at the stone. Every frame over that: a murk over the
// deeper water (blood spilt in it thins), slow ripples, the torches and the bodies in it reflected as broken highlights, rings
// where something wades or a drip falls from the roof, splashes. Wading is slower the deeper it is, for demons too
// (Arena.move asks A.wadeK). Bands: 1 damp, 2 wetter, 3 mortar puddle, 4 ankle-deep, 5 shin-deep, 6 deep.
const Water = {
  W: [18, 38, 44],                                     // the water's own tone: cold, near black, a little green-blue
  RIM: [122, 152, 150], RIM2: [80, 106, 108], DARK: [10, 16, 20],     // the lit rim where it meets stone, its fainter run, the near edge
  band(x, y) { const T = this.T; if (!T || (Game.arena && Game.arena.water !== T)) return 0; x = x | 0; y = y | 0; x -= T.x0; y -= T.y0; return x < 0 || y < 0 || x >= T.w || y >= T.h ? 0 : T.b[y * T.w + x]; },
  wet(x, y) { return this.band(x, y) >= 4; },
  // ---- painting (Gen.hooks.paint, after the rooms are furnished: bones and stones in it lie under the water)
  paint(A, F, L) {
    A.water = null; const fl = F && F.flood, PI = A.paintInfo; if (!fl || !PI || !fl.basins.length) return;
    const w = A.w, h = A.h, ok = new Set(fl.rooms), ph = fl.ph;
    const wander = (x, y) => 0.08 * Math.sin(x * 0.043 + ph[0]) * Math.cos(y * 0.049 + ph[1]) + 0.05 * Math.sin((x + y) * 0.071 + ph[2]) + 0.035 * Math.sin(x * 0.12 - y * 0.1 + ph[3]);
    const D0 = (x, y) => { let m = -9; for (const b of fl.basins) { const v = b.L - Math.hypot(x - b.x, (y - b.y) * 1.12) / b.R; if (v > m) m = v; } return m + wander(x, y); };
    // where it may lie: the wet rooms and the flat ways between them, as far as a basin reaches
    const boxes = []; for (const q of F.rooms) if (ok.has(q.id)) boxes.push([q.x0, q.y0, q.x1, q.y1]); for (const k of fl.conns) boxes.push(k.slice());
    const use = boxes.filter(b => fl.basins.some(o => Math.hypot(Math.max(b[0] - o.x, 0, o.x - b[2]), Math.max(b[1] - o.y, 0, o.y - b[3])) < (o.L + 0.4) * o.R));
    if (!use.length) return;
    let X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9; for (const b of use) { X0 = Math.min(X0, b[0]); Y0 = Math.min(Y0, b[1]); X1 = Math.max(X1, b[2]); Y1 = Math.max(Y1, b[3]); }
    X0 = Math.max(0, X0 - 2); Y0 = Math.max(0, Y0 - 2); X1 = Math.min(w, X1 + 2); Y1 = Math.min(h, Y1 + 2);
    const bw = X1 - X0, bh = Y1 - Y0, N = bw * bh, cand = new Uint8Array(N), gr = new Uint8Array(N);
    // (only as far out as any basin could reach: a box per basin, and the joints read straight from the tiles laid)
    const gw8 = Math.ceil(bw / 8) + 1, gh8 = Math.ceil(bh / 8) + 1, c8 = new Float32Array(gw8 * gh8), n8 = new Uint8Array(gw8 * gh8);
    for (let gy = 0; gy < gh8; gy++) for (let gx = 0; gx < gw8; gx++) c8[gy * gw8 + gx] = D0(X0 + gx * 8 + 4, Y0 + gy * 8 + 4);
    for (let gy = 0; gy < gh8; gy++) for (let gx = 0; gx < gw8; gx++) { let m = -9; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = gx + dx, yy = gy + dy; if (xx >= 0 && yy >= 0 && xx < gw8 && yy < gh8) m = Math.max(m, c8[yy * gw8 + xx]); } n8[gy * gw8 + gx] = m > -0.42 ? 1 : 0; }
    const TS = A.tileSrc, T = A.T, LM = (A.tileImg || []).map(im => im ? Arena.lum(im) : null), PM = A.pitM, SO = PI.solid, FD = PI.fd;
    for (const b of use) for (let y = Math.max(b[1], Y0); y < Math.min(b[3], Y1); y++) {
      const r = (y / T) | 0, row8 = ((y - Y0) >> 3) * gw8;
      for (let x = Math.max(b[0], X0); x < Math.min(b[2], X1); x++) {
        if (n8[row8 + ((x - X0) >> 3)] !== 1) continue;
        const gi = y * w + x; if (SO[gi] || FD[gi] >= 0 || (PM && PM[gi])) continue;
        const i = (y - Y0) * bw + x - X0; cand[i] = 1;
        const c = (x / T) | 0, v = TS ? TS[r * A.cols + c] : 0, Lm = LM[v >> 10];
        if (Lm) gr[i] = Lm.d[(((v >> 5) & 31) * T + y - r * T) * Lm.w + (v & 31) * T + x - c * T] < 43 ? 1 : 0;
      }
    }
    for (const s of A.dun.stairs || []) for (let y = s.y - 2; y < s.y + s.h + 3; y++) for (let x = s.x - 1; x < s.x + s.w + 1; x++) { const i = (y - Y0) * bw + x - X0; if (x >= X0 && x < X1 && y >= Y0 && y < Y1) cand[i] = 0; }
    // the flags: each a run of stone between joints, at the depth of the floor at its middle (a hair either way: laid unevenly)
    const lab = new Int32Array(N).fill(-1), sd = [], st = [], q = new Int32Array(N);
    for (let i0 = 0; i0 < N; i0++) {
      if (!cand[i0] || gr[i0] || lab[i0] >= 0) continue;
      const id = sd.length; let qn = 0; q[qn++] = i0; lab[i0] = id; let sx = 0, sy = 0, n = 0;
      while (qn) {
        const i = q[--qn], x = i % bw, y = (i - x) / bw; sx += x; sy += y; n++;
        if (x > 0) { const j = i - 1; if (cand[j] && !gr[j] && lab[j] < 0) { lab[j] = id; q[qn++] = j; } }
        if (x < bw - 1) { const j = i + 1; if (cand[j] && !gr[j] && lab[j] < 0) { lab[j] = id; q[qn++] = j; } }
        if (y > 0) { const j = i - bw; if (cand[j] && !gr[j] && lab[j] < 0) { lab[j] = id; q[qn++] = j; } }
        if (y < bh - 1) { const j = i + bw; if (cand[j] && !gr[j] && lab[j] < 0) { lab[j] = id; q[qn++] = j; } }
      }
      const cx = X0 + sx / n, cy = Y0 + sy / n, hsh = Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453;
      sd.push(n > 1600 ? null : D0(cx, cy) + ((hsh - Math.floor(hsh)) - 0.5) * 0.2); st.push(n);
    }
    const dd = new Float32Array(N).fill(-9), OX = [1, -1, 0, 0, 2, -2, 0, 0], OY = [0, 0, 1, -1, 0, 0, 2, -2];
    for (let i = 0; i < N; i++) if (cand[i] && !gr[i]) { const v = sd[lab[i]]; dd[i] = v === null ? D0(X0 + (i % bw & ~7) + 4, Y0 + ((i / bw) | 0 & ~7) + 4) : v; }
    // the mortar: a little lower than the flags either side of it
    for (let i = 0; i < N; i++) {
      if (!cand[i] || !gr[i]) continue; let m = -9; const x = i % bw;
      for (let k = 0; k < 8; k++) { const xx = x + OX[k], j = i + OY[k] * bw + OX[k]; if (xx >= 0 && xx < bw && j >= 0 && j < N && cand[j] && !gr[j] && dd[j] > m) m = dd[j]; }
      dd[i] = (m > -9 ? m : D0(X0 + x, Y0 + ((i / bw) | 0))) + 0.15;
    }
    // the bands
    const B = new Uint8Array(N), stoneUnder = i => cand[i] && !gr[i] && dd[i] > 0;
    for (let i = 0; i < N; i++) {
      if (!cand[i]) continue; const d = dd[i];
      if (d <= -0.16) continue;
      if (d <= 0) { B[i] = d <= -0.07 ? 1 : 2; continue; }
      if (!gr[i]) { B[i] = d <= 0.14 ? 4 : d <= 0.33 ? 5 : 6; continue; }
      // a joint: water if a flag beside it is under, else a puddle in the mortar
      const x = i % bw; let under = false;
      for (let k = 0; k < 8 && !under; k++) { const xx = x + OX[k], j = i + OY[k] * bw + OX[k]; if (xx >= 0 && xx < bw && j >= 0 && j < N && stoneUnder(j)) under = true; }
      B[i] = under ? (d <= 0.23 ? 4 : d <= 0.42 ? 5 : 6) : 3;
    }
    // ---- into the floor
    const g = L.ground, im = g.getImageData(X0, Y0, bw, bh), P = im.data, Wc = this.W;
    const water = i => B[i] >= 4, isFloor = i => cand[i] === 1;
    const mix = (o, c, k) => { P[o] += (c[0] - P[o]) * k; P[o + 1] += (c[1] - P[o + 1]) * k; P[o + 2] += (c[2] - P[o + 2]) * k; };
    const mul = (o, r, g_, b) => { P[o] *= r; P[o + 1] *= g_; P[o + 2] *= b; };
    // how near the water each dry pixel is (the wet band round it: two pixels)
    const near = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (water(i)) { const x = i % bw, y = (i - x) / bw; if (x > 0 && x < bw - 1 && y > 0 && y < bh - 1 && water(i - 1) && water(i + 1) && water(i - bw) && water(i + bw)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue; const j = yy * bw + xx, k = Math.max(Math.abs(dx), Math.abs(dy)); if (!water(j) && isFloor(j) && (!near[j] || near[j] > k)) near[j] = k; } }
    for (let i = 0; i < N; i++) {
      if (!cand[i]) continue; const o = i * 4, b = B[i], x = i % bw, y = (i / bw) | 0;
      if (b === 1) mul(o, 0.87, 0.88, 0.93);
      else if (b === 2) { if (gr[i]) mix(o, Wc, 0.45); else mul(o, 0.77, 0.79, 0.86); }
      else if (b === 3) {                                                                                     // a puddle in a joint: dark, a glint along its top now and then
        mix(o, Wc, 0.62);
        const run = (y > 0 && cand[i - bw] && !gr[i - bw]) ? x : (x > 0 && cand[i - 1] && !gr[i - 1]) ? y : -1;   // (a glint along a joint, broken)
        if (run >= 0 && (run + ((x * 7 + y * 3) >> 3)) % 9 === 0) mix(o, this.RIM2, 0.6);
      } else if (b >= 4) mix(o, Wc, b === 4 ? 0.5 : b === 5 ? 0.58 : 0.64);
      if (b < 4 && near[i]) { if (near[i] === 1) mul(o, 0.74, 0.75, 0.8); else mul(o, 0.85, 0.86, 0.9); }   // the wet band on the stone at its edge
    }
    // the rim: a thin lit line on the water where it meets stone (brighter on its far, north side, where the light lies on it)
    for (let i = 0; i < N; i++) {
      if (!water(i)) continue; const x = i % bw, y = (i / bw) | 0, o = i * 4;
      const n = y > 0 && !water(i - bw), s = y < bh - 1 && !water(i + bw), wv = x > 0 && !water(i - 1), e = x < bw - 1 && !water(i + 1);
      if (n) mix(o, this.RIM, 0.85); else if (wv) mix(o, this.RIM2, 0.75); else if (s || e) mix(o, this.DARK, 0.55);
    }
    g.putImageData(im, X0, Y0);
    // what is kept: the bands (wading, ripples, rings), the murk over the deeper water, the water as a mask (reflections)
    const veil = makeCanvas(bw, bh), vc = veil.getContext('2d'), vi = vc.createImageData(bw, bh), mask = makeCanvas(bw, bh), mc = mask.getContext('2d'), mi = mc.createImageData(bw, bh);
    for (let i = 0; i < N; i++) {
      const b = B[i]; if (b < 4) continue; const o = i * 4, x = i % bw, y = (i / bw) | 0;
      mi.data[o + 3] = 255;
      const edge = (y > 0 && !water(i - bw)) || (x > 0 && !water(i - 1)) || (y < bh - 1 && !water(i + bw)) || (x < bw - 1 && !water(i + 1));
      if (b >= 5 && !edge) { vi.data[o] = Wc[0]; vi.data[o + 1] = Wc[1]; vi.data[o + 2] = Wc[2]; vi.data[o + 3] = b === 5 ? 92 : 150; }
    }
    vc.putImageData(vi, 0, 0); mc.putImageData(mi, 0, 0);
    A.water = { b: B, x0: X0, y0: Y0, w: bw, h: bh, veil, mask, deep: B.reduce((t, v) => t + (v >= 5), 0) };
  },

  // ---- in play
  init(G) {
    const A = G.arena; this.G = G; this.T = A.water || null; this.rings = []; this.drops = []; this.spl = []; this.glints = []; this.refl = []; this.dripT = 1;
    if (!this.T) { A.wadeK = null; return; }
    const T = this.T;
    A.wadeK = e => { if (e.z > 2) return 1; const b = this.band(e.x, e.y); return b >= 6 ? 0.6 : b === 5 ? 0.73 : b === 4 ? 0.86 : 1; };
    // slow ripples: places on the deeper water, a short pale stroke that comes and goes
    const r = Gen.rng((Gen.floor ? Gen.floor.seed + '/' + Gen.floor.depth : 'w') + '/water');
    for (let k = 0, n = Math.min(160, Math.round(T.deep / 900) + 4), t = 0; k < n && t < n * 20; t++) {
      const x = T.x0 + r.int(4, T.w - 8), y = T.y0 + r.int(2, T.h - 3); if (this.band(x, y) < 5 || this.band(x + 6, y) < 5) continue;
      this.glints.push({ x, y, len: r.int(3, 6), ph: r.range(0, 9), per: r.range(4.5, 8), dx: r.range(-1.2, 1.2) }); k++;
    }
    // the torches over it: a light on a wall's face whose reflection falls in the water
    for (const L of A.lights) {
      if (!A.solid(L.x, L.y)) continue; let f = L.y; while (f < L.y + 90 && A.solid(L.x, f)) f++;
      const ry = f + Math.round((f - L.y) * 0.85); if (this.band(L.x, ry) >= 4 || this.band(L.x, ry - 6) >= 4) this.refl.push({ L, x: Math.round(L.x), y: ry, ph: L.ph || 0 });
    }
    if (!this.tmp) { this.tmp = makeCanvas(64, 64); this.tx = this.tmp.getContext('2d'); }
  },
  ring(x, y, r1, life, k = 1) { if (this.T && this.rings.length < 60) this.rings.push({ x, y, r1, life, t: 0, k }); },
  splash(x, y, n, sp = 1) { for (let k = 0; k < n && this.spl.length < 80; k++) { const a = rr(0, TAU); this.spl.push({ x: x + rr(-3, 3), y: y + rr(-1, 2), z: rr(1, 4), vx: Math.cos(a) * rr(10, 40) * sp, vy: Math.sin(a) * rr(4, 14) * sp, vz: rr(40, 90) * sp, t: 0 }); } },
  update(G, dt) {
    if (!this.T) return;
    for (const q of this.rings) q.t += dt; this.rings = this.rings.filter(q => q.t < q.life);
    for (const d of this.spl) { d.t += dt; d.vz -= 420 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; }
    this.spl = this.spl.filter(d => d.z > 0 && d.t < 1.2);
    // whatever wades: a ring at each stride (bigger the deeper), a wash of spray off a run or a roll in the deeper water
    for (const b of [G.player].concat(G.enemies)) {
      if (!b || b.dead || b.hidden || b.z > 2 || !TrapArt.onCam(b.x, b.y)) continue;
      const k = this.band(b.x, b.y); if (k < 4) { b._wd = 0; continue; }
      const sp = Math.hypot(b.vx || 0, b.vy || 0), big = (b.r || 6) / 6;
      b._wd = (b._wd || 0) - dt * (sp > 12 ? Math.min(2.4, sp / 40) : 0.5);
      if (b._wd <= 0) {
        b._wd = sp > 12 ? 0.34 : 1.3;
        this.ring(b.x + rr(-2, 2), b.y + 1, (5 + (k - 4) * 3) * big * (sp > 12 ? 1 : 0.7), sp > 12 ? 0.9 : 1.4, sp > 12 ? 1 : 0.6);
        if (sp > 60 && k >= 5) this.splash(b.x, b.y, 2 + (k - 4) * 2, 0.8);
        if (b !== G.player && sp > 20 && rnd() < 0.5) Audio2.play('stepWet', 1.1 - big * 0.1, { x: b.x, y: b.y, vol: 0.35 });
      }
      if (b === G.player) {
        if (b.state === 'roll' && !b._wsp) { b._wsp = true; this.splash(b.x, b.y, 4 + (k - 4) * 3, 1.1); this.ring(b.x, b.y, 12 + (k - 4) * 3, 1, 1); Audio2.play('splat', 0.7, { vol: 0.45 }); }
        if (b.state !== 'roll') b._wsp = false;
      }
    }
    // drips from the roof, on the water in view: a bead falling, a ring, a tick
    if ((this.dripT -= dt) <= 0) {
      this.dripT = rr(0.6, 2.2);
      for (let t = 0; t < 12; t++) {
        const x = Math.round(Cam.fx + rr(10, W - 10)), y = Math.round(Cam.fy + rr(10, H - 10)); if (this.band(x, y) < 4) continue;
        this.drops.push({ x, y, z: rr(70, 110), vz: 0 }); break;
      }
    }
    for (const d of this.drops) { d.vz -= 520 * dt; d.z += d.vz * dt; if (d.z <= 0 && !d.done) { d.done = true; this.ring(d.x, d.y, 7, 1.3, 0.8); this.splash(d.x, d.y, 2, 0.35); Audio2.play('drip', rr(0.85, 1.2), { x: d.x, y: d.y, vol: 0.55 }); } }
    this.drops = this.drops.filter(d => !d.done);
  },
  // on the floor, over the blood: the murk, ripples, reflections, rings
  ground(G, c) {
    const T = this.T; if (!T) return;
    const vx0 = Math.floor(Cam.fx) - 2, vy0 = Math.floor(Cam.fy) - 2, sx = Math.max(vx0, T.x0), sy = Math.max(vy0, T.y0), ex = Math.min(vx0 + W + 4, T.x0 + T.w), ey = Math.min(vy0 + H + 4, T.y0 + T.h);
    if (ex <= sx || ey <= sy) return;
    c.drawImage(T.veil, sx - T.x0, sy - T.y0, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy);
    const t = G.time, px = (x, y, col) => { if (this.band(x, y) >= 4) { c.fillStyle = col; c.fillRect(x, y, 1, 1); } };
    // the bodies in it, upside down under their feet, dark and broken into drifting strokes
    let nr = 0;                                                                                       // (six at most: each costs a read-back)
    for (const b of [G.player].concat(G.enemies)) {
      if (nr >= 6 || !b || b.dead || b.hidden || !b.draw || (b === G.player && G.dl && G.dl.falling) || !TrapArt.onCam(b.x, b.y, 30)) continue;
      if (this.band(b.x, b.y + 6) < 4 && this.band(b.x, b.y + 14) < 4 && this.band(b.x, b.y + 1) < 4) continue;
      this.reflect(c, b, t); nr++;
    }
    // the torches: a broken column of warm strokes under each, wavering
    for (const r of this.refl) {
      if (!TrapArt.onCam(r.x, r.y, 20)) continue; const fl = Math.floor(t * 9 + r.ph * 3) % 3;
      for (let j = -4; j <= 5; j++) {
        if ((j + Math.floor(t * 3 + r.ph)) % 4 === 0) continue;
        const wv = [1, 2, 3, 3, 4, 3, 3, 2, 2, 1][j + 4] + (fl === 1 && Math.abs(j) < 2 ? 1 : 0), ox = Math.round(Math.sin(t * 1.7 + j * 1.3 + r.ph) * 1.3), y = r.y + j * 2;
        const col = Math.abs(j) <= 1 ? 'rgb(214,142,64)' : Math.abs(j) <= 3 ? 'rgb(150,86,40)' : 'rgb(96,58,34)';
        for (let i = 0; i < wv; i++) px(r.x - (wv >> 1) + i + ox, y, col);
      }
    }
    // ripples: a short pale stroke drifting and fading in steps
    for (const g of this.glints) {
      if (!TrapArt.onCam(g.x, g.y, 8)) continue;
      const u = ((t + g.ph) % g.per) / g.per; if (u > 0.5) continue;
      const k = Math.sin(u / 0.5 * Math.PI), x = Math.round(g.x + g.dx * u * 6), len = Math.max(1, Math.round(g.len * (0.4 + 0.6 * k)));
      const col = k > 0.75 ? 'rgb(104,132,136)' : k > 0.35 ? 'rgb(72,96,100)' : 'rgb(46,64,68)';
      for (let i = 0; i < len; i++) px(x + i, g.y, col);
      if (k > 0.5 && len > 3) for (let i = 1; i < len - 2; i++) px(x + i + 1, g.y + 2, 'rgb(46,64,68)');
    }
    // rings: an ellipse a pixel wide, pale as it opens, breaking up as it fades
    for (const q of this.rings) {
      const u = q.t / q.life, R = 1.5 + (q.r1 - 1.5) * (1 - Math.pow(1 - u, 2)), n = Math.ceil(R * 6.5);
      const col = u < 0.3 ? (q.k >= 1 ? 'rgb(130,156,158)' : 'rgb(104,130,134)') : u < 0.65 ? 'rgb(84,108,112)' : 'rgb(56,74,78)';
      for (let i = 0; i < n; i++) {
        if (u > 0.55 && (i >> 1) % 3 === 0) continue;
        const a = i / n * TAU; px(Math.round(q.x + Math.cos(a) * R), Math.round(q.y + Math.sin(a) * R * 0.5), col);
      }
      if (u < 0.25 && q.k >= 1) px(Math.round(q.x), Math.round(q.y), 'rgb(150,174,176)');
    }
  },
  // a body's reflection: its sprite drawn upside down from its feet into a scratch canvas, cut to the water, darkened, then laid
  // down a row at a time, each row nudged sideways by a slow wave and every third one left out
  reflect(c, b, t) {
    const T = this.T, tw = 64, th = 56, x0 = Math.round(b.x) - 32, fy = Math.round(b.y) + 1, X = this.tx;
    X.setTransform(1, 0, 0, 1, 0, 0); X.globalCompositeOperation = 'source-over'; X.globalAlpha = 1; X.clearRect(0, 0, tw, th);
    X.setTransform(1, 0, 0, -1, -x0, fy + (b.z || 0) * 2);
    try { b.draw(X); } catch (e) {}
    X.setTransform(1, 0, 0, 1, 0, 0);
    X.globalCompositeOperation = 'destination-in'; X.drawImage(T.mask, x0 - T.x0, fy - T.y0, tw, th, 0, 0, tw, th);
    X.globalCompositeOperation = 'source-over';
    // what of it shows: its lit parts as pale strokes, the rest as a dark shape in the water, fading with distance from the feet
    const im = X.getImageData(0, 0, tw, th), d = im.data;
    const tq = Math.floor(t * 2.5);
    for (let j = 0; j < th; j++) {
      const fade = j < 5 ? 1 : Math.max(0, 1 - (j - 5) / (th * 0.7)), rowGap = (j + tq) % 4 === 3;
      for (let i = 0; i < tw; i++) {
        const o = (j * tw + i) * 4; if (d[o + 3] < 100) { d[o + 3] = 0; continue; }
        const L = d[o] * 0.3 + d[o + 1] * 0.55 + d[o + 2] * 0.15, sat = Math.max(d[o], d[o + 1], d[o + 2]) - Math.min(d[o], d[o + 1], d[o + 2]);
        const broken = ((((i + (j * 7) % 5 + tq) >> 2) + j) % 3) === 0;                                // (lit parts in short strokes)
        if (L > 150 || (sat > 90 && L > 75)) { const warm = d[o] > d[o + 2] + 40; d[o] = warm ? 140 : 104; d[o + 1] = warm ? 96 : 132; d[o + 2] = warm ? 66 : 134; d[o + 3] = broken || rowGap ? 0 : Math.round(170 * fade); }
        else { d[o] = 6; d[o + 1] = 12; d[o + 2] = 16; d[o + 3] = rowGap ? 0 : Math.round(110 * fade); }
      }
    }
    X.putImageData(im, 0, 0);
    for (let j = 0; j < th; j++) {
      const ox = Math.round(Math.sin(t * 1.9 + j * 0.5) * (j < 4 ? 0 : 0.7 + j * 0.02));
      c.drawImage(this.tmp, 0, j, tw, 1, x0 + ox, fy + j, tw, 1);
    }
  },
  // standing: the water's surface round the legs of whatever wades in the deeper part, and the spray in the air
  items(G, c, list) {
    if (!this.T) return;
    for (const b of [G.player].concat(G.enemies)) {
      if (!b || b.dead || b.hidden || b.z > 2 || (b === G.player && G.dl && G.dl.falling) || !TrapArt.onCam(b.x, b.y)) continue;
      const k = this.band(b.x, b.y); if (k < 5) continue;
      const hw = Math.round((b.r || 6) * 1.1) + 2, d = k === 6 ? 3 : 2, x = Math.round(b.x), y = Math.round(b.y), ph = Math.floor(G.time * 5);
      list.push([b.y + 0.05, () => {
        for (let j = 0; j < d; j++) for (let i = -hw + j; i <= hw - j; i++) { if (!this.wet(x + i, y - j) && !this.wet(x + i, y + 1)) continue; c.fillStyle = j === d - 1 ? ((i + ph) % 4 === 0 ? 'rgb(132,158,160)' : 'rgb(78,102,106)') : 'rgb(24,36,42)'; c.fillRect(x + i, y - j, 1, 1); }
      }]);
    }
    for (const d of this.spl) list.push([d.y, () => { c.fillStyle = d.t < 0.25 ? 'rgb(150,176,178)' : 'rgb(100,126,130)'; c.fillRect(Math.round(d.x), Math.round(d.y - d.z), 1, d.vz > 30 ? 2 : 1); }]);
    for (const d of this.drops) list.push([d.y, () => { c.fillStyle = 'rgb(150,176,178)'; c.fillRect(d.x, Math.round(d.y - d.z), 1, 2); }]);
  },
};

// ------------------------------------------------------------------ THE COLLAPSE
// The short stairway: its mouth has a lintel across it, already cracked, and now and then a grain of grit runs from the crack.
// As the knight makes for it, it gives way in stages: the crack ticks further and grit trickles, a chip drops off the face,
// the roof groans and the lintel sags a pixel while grit pours, the ground shakes harder all the while; then it breaks. Dressed
// blocks drop out of the dark, heavy and fast (a smear behind the big ones), slam down, bounce, and knock chips off themselves
// that skitter out over the floor; they pile into a heap that chokes the mouth between its two walls, deepest in the middle,
// with stones spilled forward onto the room's floor. The blast of it shoves him back the way he came. A thick cloud of dust
// rolls out along the floor, hangs, and thins; what settles of it greys the tops of the stones and the flags in front.
// Every block, chip and grain is its own piece, sorted with everything else, so the knight, the walls and the lintel hide them
// and are hidden by them as they should be; the cloud is drawn as one mass (lobes lit from the upper left over a shaded skirt),
// in two layers: what is in the mouth, and what has rolled out into the room.
// m: { x0, x1, top (the wall's edge over the mouth), y (the floor line the wall stands on) }
const Rockfall = {
  BREAK: 1.05,
  DUST: ['rgb(56,50,62)', 'rgb(104,98,108)', 'rgb(146,140,144)', 'rgb(160,154,156)'],
  init(G, m) {
    this.m = m; this.blocks = []; this.chips = []; this.grains = []; this.dust = []; this.t = -1; this.cracked = 0.18; this.sag = 0; this.stage = 0;
    this.blocked = false; this.settled = false; this.settleT = 0; this.from = 1; this.G = G;
    // the heap, planned before it falls: big blocks first and deepest in, each resting on what is already under it
    const plane = m.y, w0 = m.x0, w1 = m.x1, mx = (w0 + w1) / 2, top = [], N = 46;
    for (let k = 0; k < N; k++) {
      const stair = k >= N - 3, cls = k < 11 ? 0 : k < 25 ? 1 : k < N - 3 ? 2 : 1;
      const w = Math.round([rr(18, 25), rr(11, 16), rr(6, 9)][cls]), d = Math.round([rr(9, 12), rr(6, 8), rr(4, 5)][cls]), h = Math.round([rr(11, 15), rr(7, 10), rr(4, 6)][cls]);
      let best = null;
      for (let q = 0; q < 24; q++) {
        const spill = !stair && cls > 0 && rnd() < (cls === 2 ? 0.45 : 0.22);
        const y = Math.round(stair ? plane - rr(64, 112) : spill ? plane + d + rr(0, 7) : plane - rr(0, 1) * rr(0, 40)), x = Math.round(spill ? rr(w0 - 4, w1 + 4) : rr(w0 + w / 2 + 1, w1 - w / 2 - 1));
        let z = 0; for (const b of top) if (Math.min(b.x + b.w / 2, x + w / 2) - Math.max(b.x - b.w / 2, x - w / 2) > 2 && Math.min(b.y, y) - Math.max(b.y - b.d, y - d) > 1) z = Math.max(z, b.rz + b.h);
        const cap = spill ? 0 : stair ? 8 : 46 - (plane - y) * 0.5 - Math.abs(x - mx) * 0.12;        // the heap stands highest in the middle of the mouth, under the lintel
        if (z + h > cap && q < 23) continue;
        const sc = z + Math.abs(x - mx) * 0.06 + (cls === 0 && z > 0 ? 8 : 0);
        if (!best || sc < best.sc) best = { x, y, z, sc };
      }
      const b = { x: best.x, y: best.y, w, d, h, rz: best.z, z: 150 + rr(0, 110) + k * 2, vz: -rr(40, 120), t0: this.BREAK + (stair ? rr(0.15, 0.9) : 0.02 + k * 0.034 + rr(0, 0.05)), landed: false, rest: false, spr: null, cls,
        shade: stair ? rr(0.62, 0.72) : clamp(0.8 + (best.y - (plane - 50)) / 60 * 0.24 + rr(-0.06, 0.06), 0.66, 1.06), chip: rnd() < 0.4 ? (rnd() < 0.5 ? 1 : 2) : 0, crack: rnd() < 0.3, tilt: cls === 0 ? 0 : Math.round(rr(-1.4, 1.4)) };
      top.push(b); this.blocks.push(b);
    }
    // the talus: stones that roll off the heap and come to rest out on the room's floor
    for (let k = 0; k < 9; k++) {
      const s = rnd() < 0.5, w = Math.round(s ? rr(3, 5) : rr(5, 8)), d = Math.round(s ? 2 : rr(3, 4)), h = Math.round(s ? rr(2, 3) : rr(3, 5)), y = Math.round(plane + d + 2 + rr(0, 20));
      const x = Math.round(mx + rr(-1, 1) * (w1 - w0) * (0.5 + (y - plane) / 40));
      this.blocks.push({ x, y, w, d, h, rz: 0, z: 40 + rr(0, 50), vz: -rr(20, 60), t0: this.BREAK + 0.45 + rr(0, 0.7), landed: false, rest: false, spr: null, cls: 3, shade: rr(0.86, 1.02), chip: 0, crack: false, tilt: 0 });
    }
  },
  // a dressed block seen from the front and above: its top lit, its face a step darker with a pale upper edge, the right
  // side and the foot in shade, an ink line round it; some have a corner knocked off or a crack down the face
  sprite(b) {
    if (b.spr) return b.spr;
    const W_ = b.w, D_ = b.d, H_ = b.h, cv = makeCanvas(W_ + 2, D_ + H_ + 2 + 2), c = cv.getContext('2d');
    const T = [[22, 18, 28], [52, 47, 58], [80, 75, 85], [106, 101, 108], [150, 144, 147], [186, 180, 177]], col = t => { const v = T[t].map(q => Math.round(q * (t ? b.shade : 1))); return `rgb(${v})`; };
    const yo = 2;
    for (let i = 0; i < W_; i++) {
      const dy = b.tilt ? Math.round(b.tilt * (i / W_ - 0.5) * 2) : 0, x = 1 + i;
      c.fillStyle = col(0); c.fillRect(x, yo + dy - 1 + 1, 1, D_ + H_ + 2 - 1);
      if (i === 0 || i === W_ - 1) { c.fillRect(x + (i ? 1 : -1), yo + dy + 1, 1, D_ + H_); }
      for (let j = 0; j < D_; j++) { c.fillStyle = col(j === 0 || i === 0 ? 5 : i === W_ - 1 ? 3 : 4); c.fillRect(x, yo + dy + 1 + j, 1, 1); }
      for (let j = 0; j < H_; j++) { c.fillStyle = col(j === 0 ? 3 : j === H_ - 1 || i >= W_ - 2 ? 1 : i === 0 ? 3 : 2); c.fillRect(x, yo + dy + 1 + D_ + j, 1, 1); }
    }
    if (b.crack) { let x = 1 + Math.round(W_ * 0.3 + (b.w % 5)); for (let j = 1; j < H_ - 1; j++) { c.fillStyle = col(0); c.fillRect(x, yo + 1 + D_ + j, 1, 1); if (j % 3 === 2) x += (j % 2 ? 1 : -1); } }
    if (b.chip) { const r = b.chip === 1; for (let j = 0; j < 4; j++) c.clearRect(r ? W_ + 1 - (3 - j) : 0, yo + j, r ? 5 : 4 - j, 1); c.fillStyle = col(0); for (let j = 0; j < 4; j++) c.fillRect(r ? W_ - (3 - j) : 4 - j, yo + j + 1, 1, 1); }
    return (b.spr = cv);
  },
  start(G) { this.t = 0; this.from = G.player.y > this.m.y - 30 ? 1 : -1; Audio2.play('rumble', 0.8); Audio2.play('bossRoar', 0.5); },
  // how high the heap stands at a ground point (what a chip lands on)
  floorAt(x, y) { let z = 0; for (const b of this.blocks) if (b.landed && x >= b.x - b.w / 2 && x < b.x + b.w / 2 && y >= b.y - b.d && y <= b.y + 1) z = Math.max(z, b.rz + b.h); return z; },
  update(G, dt) {
    const m = this.m, plane = m.y, mx = (m.x0 + m.x1) / 2, P = G.player, see = TrapArt.onCam(mx, plane, 120);
    for (const d of this.dust) {
      d.life -= dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z = Math.max(0, d.z + d.vz * dt);
      const f = Math.pow(d.drag, dt); d.vx *= f; d.vy *= f; d.vz *= Math.pow(0.4, dt);
      d.x += Math.sin(G.time * 0.7 + d.ph) * dt * 2.5;                                                  // hanging: a slow stir
      if (d.y < plane - 2 && (d.x < m.x0 + 2 || d.x > m.x1 - 2)) { d.y = plane - 1; d.vy = Math.abs(d.vy); }      // (not into the walls either side of the mouth)
    }
    this.dust = this.dust.filter(d => d.life > 0);
    for (const g of this.grains) { g.vz -= 520 * dt; g.z += g.vz * dt; if (g.z <= 0) g.dead = true; }
    this.grains = this.grains.filter(g => !g.dead);
    this.chipStep(dt);
    if (this.t < 0) {                               // before: now and then a grain of grit from the crack
      if (see && rnd() < dt * 1.3) this.grain(mx + 3 + rr(-2, 2));
      return;
    }
    if (this.settled) { this.settleT += dt; return; }
    this.t += dt; const t = this.t, B = this.BREAK;
    // ---- the build-up: the crack runs in stages, grit trickles then pours, a groan, the shaking grows
    if (t < B) {
      const u = t / B; Cam.trauma = Math.max(Cam.trauma, 0.2 + 0.4 * u * u);          // (a level the shaking is held at, rising)
      const st = t < 0.35 ? 1 : t < 0.7 ? 2 : 3;
      if (st !== this.stage) {
        this.stage = st;
        if (st === 1) { this.cracked = 0.45; Audio2.play('stoneCrack', 0.92); Audio2.play('rock', 0.8); }
        if (st === 2) { this.cracked = 0.75; Audio2.play('stoneCrack', 1.04); Audio2.play('rock', 0.65); this.chipOff(G); }
        if (st === 3) { this.cracked = 1; this.sag = 1; Audio2.play('rumble', 1.1); Audio2.play('rock', 0.5); Cam.kick(Math.PI / 2, 2); this.chipOff(G); }
      }
      if (see && rnd() < dt * [0, 10, 22, 60][st]) this.grain(st < 3 ? mx + 3 + rr(-3, 3) : rr(m.x0 + 4, m.x1 - 4));
      if (see && st === 3 && rnd() < dt * 5) for (let k = 0; k < 4; k++) this.grain(rr(m.x0 + 6, m.x1 - 6));
    }
    // ---- it breaks: the way shut, the blast shoves him back the way he came
    if (t >= B && !this.blocked) {
      this.blocked = true; this.sag = 2; G.arena.blockRect(m.x0, plane - 66, m.x1, plane + 13, 4); G.navs = {};
      Cam.shake(1.3); Cam.kick(Math.PI / 2 * this.from, 7); G.hitstop = Math.max(G.hitstop, 6); Audio2.play('caveIn', 1); Audio2.play('crumbleBreak', 0.78); Audio2.play('slam'); Audio2.play('hitHeavy');
      if (P.alive && !(G.dl && G.dl.falling)) {
        const caught = P.x > m.x0 - 8 && P.x < m.x1 + 8 && P.y > plane - 70 && P.y < plane + 18, dn = Math.hypot(P.x - mx, (P.y - plane) * 1.3);
        if (caught) { const up = this.from < 0; P.x = clamp(P.x, m.x0 + 8, m.x1 - 8); P.y = up ? plane - 74 : plane + 22; P._px = P.x; P._py = P.y; P.hurt(G, 8, up ? -Math.PI / 2 : Math.PI / 2); }      // caught under it: thrown clear, back the way he came
        else if (dn < 96 && P.state !== 'roll') { const a = Math.atan2((P.y - plane) || this.from, P.x - mx), k = 1 - dn / 96; P.state = 'hurt'; P.t = 0; P.vx = Math.cos(a) * (90 + 150 * k); P.vy = Math.sin(a) * (120 + 180 * k); }
      }
      for (const e of G.enemies) if (!e.dead && e.x > m.x0 - 6 && e.x < m.x1 + 6 && e.y > plane - 70 && e.y < plane + 10) { if (e.boss) e.y = plane + 14; else e.hurt(G, { dmg: 999, kb: 60, heavy: true, death: 'crush', weapon: 'rockfall' }, Math.PI / 2, Math.PI / 2); }
      // the lintel's two halves come apart: shards of it, and the first of the dust thrown out
      for (let k = 0; k < 7; k++) this.chips.push(this.chipAt(mx + rr(-10, 10), plane + rr(-2, 2), rr(30, 40), rr(-60, 60), rr(10, 70), rr(-20, 80), Math.round(rr(2, 4))));
      for (let k = 0; k < 4; k++) this.cloud(rr(m.x0 + 4, m.x1 - 4), plane + rr(-4, 4), rr(0, 5), rr(3.5, 5.5), rr(-40, 40), rr(20, 60) * (this.from > 0 ? 1 : 0.4), rr(2.2, 3.4), rr(1.5, 1.8));   // (a low puff: the stone falling above it must stay in view)
    }
    // ---- the blocks: they drop, slam, bounce and settle
    let all = true, n = 0;
    for (const b of this.blocks) {
      if (t < b.t0) { all = false; continue; }
      if (b.rest) continue; all = false;
      b.vz -= 1350 * dt; b.z += b.vz * dt;
      if (b.z <= b.rz) {
        b.z = b.rz;
        if (-b.vz > 90) {
          const hard = -b.vz > 280, first = !b.landed; b.vz = -b.vz * (hard ? 0.24 : 0.17); b.z += 0.01;
          if (first) {
            b.landed = true; const big = b.cls === 0, mid = b.cls === 1;
            Cam.shake(big ? 0.35 : mid ? 0.14 : 0.05); if (n++ < 2 && b.cls < 3) Audio2.play(big ? 'slam' : 'step', big ? 1.2 : 0.5);
            if (b.cls === 3 && rnd() < 0.5) Audio2.play('rock', 0.4);
            // a slam knocks chips off it, and throws the dust up and out along the floor
            for (let k = 0, nc = big ? Math.round(rr(3, 5)) : mid ? Math.round(rr(1, 2)) : 0; k < nc; k++) this.chips.push(this.chipAt(b.x + rr(-b.w / 2, b.w / 2), b.y + rr(-1, 2), b.rz + rr(2, b.h), rr(-55, 55), rr(8, 60), rr(50, 140), Math.round(rr(2, big ? 4 : 3))));
            if (b.cls < 3) for (let k = 0; k < (big ? 1 : 0); k++) this.cloud(b.x + rr(-b.w / 2, b.w / 2), b.y + rr(-2, 3), Math.min(10, b.rz) + rr(0, 4), big ? rr(5, 7) : rr(3.5, 5), rr(-34, 34), rr(6, 46), rr(2.4, 4.2), big ? rr(1.8, 2.3) : 1.8);
            if (big && b.rz === 0 && TrapArt.onCam(b.x, b.y)) for (let k = 0; k < 2; k++) this.grain(b.x + rr(-6, 6), b.y, rr(4, 10), rr(40, 90));
          }
        } else { b.vz = 0; b.rest = true; }
      }
    }
    // the cloud keeps rolling out of the mouth while the heap settles
    if (t > B + 0.35 && t < B + 1.6 && G.frame % 7 === 0) this.cloud(rr(m.x0 + 4, m.x1 - 4), plane + rr(-18, 4), rr(2, 12), rr(4.5, 7), rr(-24, 24), rr(10, 50) * (this.from > 0 ? 1 : 0.5), rr(2.6, 4.2), rr(1.7, 2.2));
    if (all && t > B + 0.5 && !this.chips.some(c => !c.rest)) {
      this.settled = true;
      for (let k = 0; k < 6; k++) this.cloud(rr(m.x0 - 6, m.x1 + 6), plane + rr(-4, 18), rr(0, 6), rr(5, 7), rr(-14, 14), rr(2, 12), rr(3, 4.6), rr(1.4, 1.8));
    }
  },
  // a grain of grit dropping from under the lintel
  grain(x, y = this.m.y + 1, z = rr(34, 38), vz = -rr(0, 30)) { if (this.grains.length < 90) this.grains.push({ x: Math.round(x), y, z, vz, l: rnd() < 0.4 ? 2 : 1, c: rnd() < 0.5 ? 'rgb(178,170,166)' : 'rgb(140,134,138)' }); },
  // a chip off the lintel's face, falling in front of it
  chipOff(G) { const m = this.m, x = (m.x0 + m.x1) / 2 + rr(-6, 8); this.chips.push(this.chipAt(x, m.y + 1, 34, rr(-15, 15), rr(4, 16), 10, 3)); for (let k = 0; k < 6; k++) this.grain(x + rr(-3, 3)); },
  chipAt(x, y, z, vx, vy, vz, s) { return { x, y, z, vx, vy, vz, s, w: s + (rnd() < 0.5 ? 1 : 0), shade: rr(0.75, 1.05), rest: false }; },
  // the chips skitter, bounce and come to rest: on the heap if they land on it, else on the floor (never into a wall)
  chipStep(dt) {
    const m = this.m, plane = m.y;
    for (const c of this.chips) {
      if (c.rest) continue;
      c.vz -= 720 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y < plane + 1) { if (c.x < m.x0 + 2 || c.x > m.x1 - 2) { if (c.y > plane - 4) { c.y = plane + 2; c.vy = Math.abs(c.vy) * 0.4; } else c.x = clamp(c.x, m.x0 + 2, m.x1 - 2); } }
      if (c.y < plane - 70) { c.y = plane - 70; c.vy = 0; }
      const g = this.floorAt(c.x, c.y);
      if (c.z <= g) { c.z = g; if (c.vz < -50) { c.vz = -c.vz * 0.34; c.vx *= 0.55; c.vy *= 0.55; } else { c.vz = c.vx = c.vy = 0; c.rest = true; } }
    }
    if (this.chips.length > 90) this.chips.splice(0, this.chips.length - 90);
  },
  cloud(x, y, z, r, vx, vy, life, grow = 1.8) { if (this.dust.length < 150) this.dust.push({ x, y, z, r0: r, r1: r * grow, vx, vy, vz: rr(1, 6), life, max: life, drag: rr(0.12, 0.3), ph: rr(0, 6) }); },
  // a stepped disc of one tone (a lobe of the cloud)
  disc(c, x, y, R, col) {
    if (R < 0.8) return; c.fillStyle = col; x = Math.round(x); y = Math.round(y);
    for (let j = -Math.floor(R); j <= R; j++) { const hw = Math.floor(Math.sqrt(Math.max(0, R * R - j * j)) + 0.25); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
  },
  // the cloud, one layer: every lobe's shaded skirt, then their bodies, then the lit sides, drawn into a buffer as one mass
  // and laid over the scene see-through
  drawCloud(c, list) {
    if (!list.length) return;
    if (!this.buf) { this.buf = makeCanvas(300, 260); this.bx = this.buf.getContext('2d'); }
    const m = this.m, ox = Math.round((m.x0 + m.x1) / 2) - 150, oy = m.y - 170, X = this.bx, D = this.DUST;
    X.clearRect(0, 0, 300, 260);
    const R = d => { const u = 1 - d.life / d.max, k = d.life < d.max * 0.3 ? Math.sqrt(d.life / (d.max * 0.3)) : 1; return (d.r0 + (d.r1 - d.r0) * (1 - (1 - u) * (1 - u))) * k; };
    // (one mass: the skirt in shade shows only along its lower right, the lit rim only along its upper left, the body flat)
    const L = list.map(d => [d.x - ox, d.y - d.z - oy, R(d)]).filter(q => q[2] >= 3);
    // The puffs are joined into one shape first, and only that shape's outline is lit and shaded, so no puff's own edge shows
    // inside the mass (the cloud reads as one rolling body of dust, not a heap of bubbles): the union in shade; the union
    // moved up-left in the body tone over it (leaving the shade only along the lower right); the lit rim along the upper
    // left (the union less itself moved down-right), laid on last.
    const all = (ctx, dx, dy, col) => { for (const [x, y, r] of L) this.disc(ctx, x + dx, y + dy, r, col); };
    if (!this.buf2) { this.buf2 = makeCanvas(300, 260); this.bx2 = this.buf2.getContext('2d'); }
    const Y = this.bx2; Y.clearRect(0, 0, 300, 260);
    all(X, 0, 0, D[0]);
    X.globalCompositeOperation = 'source-atop'; all(X, -1, -2, D[1]); X.globalCompositeOperation = 'source-over';
    all(Y, 0, 0, D[2]); Y.globalCompositeOperation = 'destination-out'; all(Y, 1, 1, '#000'); Y.globalCompositeOperation = 'source-over';
    X.drawImage(this.buf2, 0, 0);
    c.globalAlpha = 0.7; c.drawImage(this.buf, ox, oy); c.globalAlpha = 1;      // (a little see-through: the blocks and the knight show through it)
  },
  ground(G, c) {
    if (!TrapArt.onCam((this.m.x0 + this.m.x1) / 2, this.m.y, 120)) return;
    const m = this.m, mx = (m.x0 + m.x1) / 2;
    // the lintel's shade on the floor under it
    c.fillStyle = 'rgba(8,6,12,0.4)'; c.fillRect(m.x0, m.top + 10, m.x1 - m.x0, 3); c.fillStyle = 'rgba(8,6,12,0.2)'; c.fillRect(m.x0, m.top + 13, m.x1 - m.x0, 3);
    // the dust that has settled on the flags in front: a pale fan, thickest at the heap's foot
    if (this.blocked) {
      const k = clamp((this.t - this.BREAK) / 3, 0, 1) * 0.16, w = m.x1 - m.x0;
      c.fillStyle = this.DUST[3];
      for (const [dy, hw, a] of [[3, w / 2 + 16, 1], [9, w / 2 + 26, 0.8], [16, w / 2 + 30, 0.55], [24, w / 2 + 24, 0.35], [31, w / 2 + 12, 0.2]]) { c.globalAlpha = k * a; c.fillRect(Math.round(mx - hw), m.y + dy - 3, Math.round(hw * 2), 7); }
      c.globalAlpha = 1;
    }
    for (const b of this.blocks) {
      if (this.t < b.t0) continue;
      const k = clamp(1 - (b.z - b.rz) / 120, 0, 1), inside = b.y - b.d < m.y, x0 = Math.round(b.x - b.w / 2), x1 = x0 + b.w + 3;
      if (b.rz > 0 && b.landed) continue;
      c.fillStyle = `rgba(8,6,12,${(0.5 * k).toFixed(2)})`;
      const a = inside ? Math.max(m.x0, x0) : x0, e = inside ? Math.min(m.x1, x1) : x1; if (e > a) { c.fillRect(a, b.y - 1, e - a, 3); c.fillRect(a + 1, b.y + 2, e - a - 1, 1); }
    }
    for (const q of this.chips) if (q.z < 30) { c.fillStyle = `rgba(8,6,12,${(0.35 * (1 - q.z / 30)).toFixed(2)})`; c.fillRect(Math.round(q.x - q.w / 2), Math.round(q.y), q.w + 1, 1); }
  },
  items(G, c, list) {
    const m = this.m, plane = m.y; if (!TrapArt.onCam((m.x0 + m.x1) / 2, plane, 260)) return;
    list.push([plane - 0.5, () => this.lintel(c)]);
    for (const g of this.grains) list.push([g.y + 0.3, () => { c.fillStyle = g.c; c.fillRect(g.x, Math.round(g.y - g.z) - g.l, 1, g.l); }]);
    const dustK = clamp(this.settleT / 2.5, 0, 1);
    for (const b of this.blocks) {
      if (this.t < b.t0) continue;
      const S = this.sprite(b), inside = b.y - b.d < plane && b.z < 46;
      // in the air above the walls it is in front of everything it crosses; lower, it belongs to the row it will land in
      list.push([b.z > 46 ? Math.max(b.y, plane) + 30 + b.rz * 0.01 : b.y + b.rz * 0.01, () => {
        const x = Math.round(b.x - b.w / 2) - 1, y = Math.round(b.y - b.z) - b.h - b.d - 3;
        if (inside) { c.save(); c.beginPath(); c.rect(m.x0, y - 24, m.x1 - m.x0, S.height + 30); c.clip(); }
        // falling fast: a smear of its faces above it
        if (!b.landed && b.vz < -220 && b.cls < 3) {
          const L = Math.min(18, Math.round(-b.vz * 0.02)), T = this.sprite(b);
          c.globalAlpha = 0.3; c.drawImage(T, 0, b.d + 2, T.width, 3, x, y - L, T.width, L); c.globalAlpha = 0.5; c.drawImage(T, 0, 2, T.width, 2, x, y - Math.ceil(L / 3), T.width, Math.ceil(L / 3)); c.globalAlpha = 1;
        }
        c.drawImage(S, x, y);
        // dust settling on its top
        if (dustK > 0 && b.rest) { c.globalAlpha = 0.45 * dustK; c.fillStyle = this.DUST[3]; c.fillRect(x + 2, y + 3, b.w - 2, Math.max(1, b.d - 1)); c.globalAlpha = 1; }
        if (inside) c.restore();
      }]);
    }
    for (const q of this.chips) list.push([q.y + 0.2, () => {
      const x = Math.round(q.x - q.w / 2), y = Math.round(q.y - q.z) - q.s, v = q.shade;
      c.fillStyle = 'rgb(34,28,40)'; c.fillRect(x + 1, y + q.s, q.w, 1); c.fillRect(x + q.w, y + 1, 1, q.s);           // its shade side and foot
      c.fillStyle = `rgb(${Math.round(160 * v)},${Math.round(154 * v)},${Math.round(155 * v)})`; c.fillRect(x, y, q.w, Math.max(1, q.s - 1));
      if (q.s > 1) { c.fillStyle = `rgb(${Math.round(104 * v)},${Math.round(99 * v)},${Math.round(106 * v)})`; c.fillRect(x, y + q.s - 1, q.w, 1); c.fillRect(x + q.w - 1, y + 1, 1, q.s - 1); }
    }]);
    // the cloud: what is still in the mouth, and what has rolled out into the room
    const inM = this.dust.filter(d => d.y < plane), out = this.dust.filter(d => d.y >= plane);
    if (inM.length) list.push([plane - 0.3, () => this.drawCloud(c, inM)]);
    if (out.length) list.push([plane + 18, () => this.drawCloud(c, out)]);
  },
  // the beam over the mouth: capstones on top like the walls either side, the cornice carried across its face, its
  // underside in shade. Cracked before (the crack runs further at each stage, a branch at the third, the halves sag a pixel
  // just before it goes); broken through after, the two halves dropped toward the break
  lintel(c) {
    const m = this.m, D = Pack.dungeon, J = D.json, dep = J.wall_top.depth, w = m.x1 - m.x0, k = this.cracked, cx = Math.round(w * 0.56), sag = this.sag === 2 ? 2 : 0;
    const half = (sx, sw, dy) => {
      if (sw <= 0) return; const x = m.x0 + sx, y = m.top - dep + dy;
      c.drawImage(D.top, (x % 64 + 64) % 64, ((m.top - dep) % 64 + 64) % 64, Math.min(sw, 64 - (x % 64 + 64) % 64), dep, x, y, Math.min(sw, 64 - (x % 64 + 64) % 64), dep);
      const done = Math.min(sw, 64 - (x % 64 + 64) % 64); if (done < sw) c.drawImage(D.top, 0, ((m.top - dep) % 64 + 64) % 64, sw - done, dep, x + done, y, sw - done, dep);
      c.fillStyle = `rgb(${J.wall_top.ink})`; c.fillRect(x, y - 1, sw, 1);                      // its back edge against the dark of the stair
      c.fillStyle = `rgb(${J.wall_top.rim[0]})`; c.fillRect(x, y + dep - 1, sw, 1);               // the lit lip
      c.drawImage(D.face, (x % 64 + 64) % 64, 0, Math.min(sw, 64 - (x % 64 + 64) % 64), 6, x, y + dep, Math.min(sw, 64 - (x % 64 + 64) % 64), 6);
      if (done < sw) c.drawImage(D.face, 0, 0, sw - done, 6, x + done, y + dep, sw - done, 6);
      c.fillStyle = TrapArt.WALL[1]; c.fillRect(x, y + dep + 6, sw, 3); c.fillStyle = TrapArt.WALL[0]; c.fillRect(x, y + dep + 9, sw, 1);
    };
    half(0, cx, 0); half(cx, w - cx, 0);
    if (this.sag === 1) { half(cx - 6, 6, 1); half(cx, 7, 1); c.fillStyle = TrapArt.INK; c.fillRect(m.x0 + cx - 6, m.top + 10, 13, 1); }
    if (sag) {                                     // broken through: both halves hang toward the break, a bite gone from the edge
      half(cx - 12, 12, 1); half(cx, 14, 2); half(cx - 4, 4, 2);
      c.fillStyle = 'rgb(7,6,10)'; c.fillRect(m.x0 + cx - 2, m.top + 7, 4, 5); c.fillRect(m.x0 + cx - 4, m.top + 10, 8, 2);
    }
    // the crack: a jagged dark line from the back edge down across the top and the face, a pale lip beside it
    const n = Math.round((dep + 10) * k); let x = m.x0 + cx;
    for (let j = 0; j < n; j++) {
      const y = m.top - dep + j + (sag && j > 4 ? 1 : 0);
      c.fillStyle = TrapArt.INK; c.fillRect(x, y, sag ? 2 : 1, 1); if (j % 2 === 0 && j < dep) { c.fillStyle = 'rgb(206,200,192)'; c.fillRect(x + (sag ? 2 : 1), y, 1, 1); }
      x += [0, 1, 0, -1, -1, 0, 1, 1, 0, -1][j % 10];
    }
    if (k > 0.6) { const nb = Math.round(9 * clamp((k - 0.6) / 0.4, 0, 1)); let x2 = m.x0 + cx - 9; for (let j = 9 - nb; j < 9; j++) { c.fillStyle = TrapArt.INK; c.fillRect(x2 + j, m.top - 8 + [0, 0, 1, 1, 1, 2, 2, 3, 3][j], 1, 1); } }
    if (k > 0.9) { let x3 = m.x0 + cx + 2; for (let j = 0; j < 7; j++) { c.fillStyle = TrapArt.INK; c.fillRect(x3 + j, m.top + 2 + [0, 1, 1, 2, 2, 3, 4][j], 1, 1); } }
  },
};

// ------------------------------------------------------------------ THE IRON GATE
// It opens like a door: the key goes in and turns (a click, a spark at the lock, the leaf drops on its hinges), then the leaf
// swings north about its left edge: slow as it breaks free, then the swing, a knock against the passage wall and a small
// bounce back. Drawn from the gate's own sprite a column at a time: column i stands at hinge + i cos(a), carried up the
// screen by i sin(a) / 2, darker as it turns from the light. Each run of columns sorts on its own, so the knight walking
// through passes in front of the far end and behind the near.
const Gate = {
  KEY: 0.55, SWING: 1.6, MAX: 91, REST: 74,          // (it comes to rest a little off the wall, so the open leaf still shows as a door and not a line)
  // where the keyhole is on whatever gate sprite the pack holds: a short upright slot of black with pale iron close on both sides
  lock() {
    const D = Pack.dungeon.door; if (this._lk && this._lkSrc === D) return this._lk;
    const w = D.width, h = D.height, cv = makeCanvas(w, h), c = cv.getContext('2d'); c.drawImage(D, 0, 0);
    const d = c.getImageData(0, 0, w, h).data, sum = (x, y) => x < 0 || y < 0 || x >= w || y >= h || d[(y * w + x) * 4 + 3] < 200 ? -1 : d[(y * w + x) * 4] + d[(y * w + x) * 4 + 1] + d[(y * w + x) * 4 + 2];
    let n = 0, sx = 0, sy = 0;
    for (let y = 2; y < h - 6; y++) for (let x = 3; x < w - 3; x++) {
      let run = 0; while (run < 8 && sum(x, y + run) >= 0 && sum(x, y + run) < 24) run++;
      if (run < 4 || run > 7) continue;
      const pale = q => sum(q, y + 1) > 105; if (!((pale(x - 2) || pale(x - 3)) && (pale(x + 2) || pale(x + 3)))) continue;
      n++; sx += x; sy += y + run / 2;
    }
    this._lkSrc = D; return (this._lk = n ? { x: Math.round(sx / n), y: Math.round(sy / n) } : { x: w >> 1, y: h >> 1 });
  },
  angle(t) {                                   // degrees open, t seconds after the key went in
    const u = clamp((t - this.KEY) / this.SWING, 0, 1);
    if (u < 0.2) return 4 * Math.pow(u / 0.2, 2);
    if (u < 0.74) { const s = (u - 0.2) / 0.54, e = s < 0.5 ? 2 * s * s : 1 - Math.pow(-2 * s + 2, 2) / 2; return 4 + (this.MAX - 4) * e; }
    const v = (u - 0.74) / 0.26; return this.MAX - (this.MAX - this.REST) * (1 - Math.pow(1 - v, 2)) - 4 * Math.sin(Math.PI * 2 * v) * (1 - v);
  },
  dark() {
    const D = Pack.dungeon.door; if (this._d && this._src === D) return this._d;
    const cv = makeCanvas(D.width, D.height), c = cv.getContext('2d'); c.drawImage(D, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(6,5,12,0.72)'; c.fillRect(0, 0, D.width, D.height);
    this._src = D; return (this._d = cv);
  },
  update(G, D, dt) {
    if (!D.unlocked || D.open >= 1) return;
    const t0 = D.t; D.t += dt; const t = D.t, ev = q => t0 < q && t >= q, L = this.lock(), lx = D.x + L.x, ly = D.y - Pack.dungeon.door.height + L.y;
    if (ev(0.22)) { Audio2.play('chest', 1.5); FX.spark(lx, ly, Math.PI / 2, 6, 90, '#ffd27a'); Light.flash(lx, ly, 30, '255,220,140', 0.2); }
    if (ev(0.4)) { Audio2.play('clang', 0.6); Cam.shake(0.12); FX.puff(D.x + 4, D.y, 2, 14); FX.puff(D.x + 60, D.y, 2, 14); }
    if (ev(this.KEY)) Audio2.play('door', 1);
    const a0 = D.ang; D.ang = this.angle(t);
    if (t > this.KEY && D.ang < 60 && G.frame % 6 === 0) Cam.shake(0.04);
    if (!D.clear && D.ang > 64) { D.clear = true; G.arena.unblock(3); G.navs = {}; }
    if (a0 < this.MAX - 0.5 && D.ang >= this.MAX - 0.5 && !D.hitStop) {                         // the leaf meets the wall
      D.hitStop = true; Audio2.play('clang', 0.8); Audio2.play('step', 0.5); Cam.shake(0.3); Cam.kick(Math.PI, 2);
      const ex = D.x + 2, ey = D.y - 30; FX.puff(ex, ey, 5, 24, 0, '#8a8490'); FX.spark(ex + 2, ey - 20, 0, 5, 110, '#d8dce8');
    }
    if (t >= this.KEY + this.SWING) { D.open = 1; D.ang = this.REST; } else D.open = Math.min(0.99, t / (this.KEY + this.SWING));
  },
  items(G, c, list, D) {
    const img = Pack.dungeon.door, w = img.width, h = img.height, t = D.t || 0;
    if (!TrapArt.onCam(D.x + 32, D.y - 24, 120)) return;
    const a = (D.ang || 0) * DEG, ca = Math.cos(a), sa = Math.sin(a), drop = D.unlocked && t >= 0.4 && t < this.KEY ? 1 : 0, dk = this.dark(), sh = Math.min(0.85, sa * 0.9);
    const run = (i0, i1) => () => {
      c.save(); c.beginPath(); c.rect(D.x, D.y - h - 40, w, h + 42); c.clip();
      for (let i = i1 - 1; i >= i0; i--) {                       // far columns first, so the near ones cover them as the leaf closes up
        const x = D.x + Math.round(i * ca), y = D.y - h - Math.round(i * sa * 0.5) + drop;
        c.drawImage(img, i, 0, 1, h, x, y, 1, h);
        if (sh > 0.02) { c.globalAlpha = sh; c.drawImage(dk, i, 0, 1, h, x, y, 1, h); c.globalAlpha = 1; }
      }
      c.restore();
    };
    if (a < 0.02) list.push([D.y, run(0, w)]);
    else for (let i = 0; i < w; i += 8) list.push([D.y - (i + 4) * sa * 0.5 - 0.3, run(i, Math.min(w, i + 8))]);
    // the leaf's shadow lying on the floor beside it
    if (a > 0.05) list.push([D.y - w * sa * 0.5 - 2, () => { c.fillStyle = 'rgba(8,6,12,0.3)'; for (let i = 0; i < w; i += 4) c.fillRect(D.x + Math.round(i * ca) + 1, D.y - Math.round(i * sa * 0.5), Math.max(2, Math.round(4 * ca) + 2), 2); }]);
    // the key in the lock: pushed in, then turned on its side
    if (D.unlocked && t < this.KEY) {
      const K = Pack.dungeon.key, turned = t >= 0.22, L = this.lock(), kx = D.x + L.x, ky = D.y - h + L.y + drop;
      list.push([D.y + 0.2, () => { c.save(); c.translate(kx, ky); if (turned) c.rotate(Math.PI / 2); c.drawImage(K, 0, 0, 6, K.height, -3, -3 - (t < 0.12 ? 2 : 0), 6, K.height); c.restore(); }]);
    }
  },
};

// ------------------------------------------------------------------ THE CRUSHERS
// A hall with stone rams housed in its side walls. Each is a dressed block as deep as its lane, shod in iron at the head, lying
// in a slot in the wall with its head just showing. It shivers (grit from the joint, a grinding), shoots across the hall,
// slams into the far wall, holds, and grinds back. Whatever is in the lane as the head goes by is struck and thrown out of it
// (a demon is crushed). The way through is behind one as it draws back.
// o: { x0, x1 (the hall's two walls), y (the lane's south edge on the floor), d (the lane's depth), side (0: out of the west
//   wall), phase (s), rest (s between strokes) }
class Crusher {
  constructor(G, o) {
    this.o = o; this.x0 = o.x0; this.x1 = o.x1; this.y = o.y; this.d = o.d || 34; this.side = o.side ? 1 : 0; this.H = 24; this.REST_OUT = 6;
    this.TELL = 0.6; this.OUT = 0.2; this.HOLD = 0.45; this.BACK = 1.1; this.REST = o.rest || 1.4;
    this.T = this.TELL + this.OUT + this.HOLD + this.BACK + this.REST; this.off = o.phase || 0;
    this.ext = 0; this.tell = 0; this.was = 9; this.hit = new Set(); this.kills = 0; this.blood = 0; this.ground = true; this.mk = 0;
    this.wall(G);
  }
  phase() { return (((Game.time + this.off) % this.T) + this.T) % this.T; }
  // seconds until the ram next stirs (0 while it is shivering, out, or not yet home)
  clearFor() { const q = this.phase(), t4 = this.TELL + this.OUT + this.HOLD + this.BACK; return q < t4 ? 0 : this.T - q; }
  // seconds the lane stays clear for a walker crossing it (the head nearly home counts as clear)
  safeFor() { const q = this.phase(), t3 = this.TELL + this.OUT + this.HOLD; return q < t3 + this.BACK * 0.7 ? 0 : this.T - q; }
  // where its head is: the block runs from its wall to here (it always shows a little, at rest)
  head(ext = this.ext) { const L = this.REST_OUT + ext * (this.x1 - this.x0 - this.REST_OUT); return this.side ? this.x1 - L : this.x0 + L; }
  span(ext = this.ext) { const h = Math.round(this.head(ext)); return this.side ? [h, this.x1] : [this.x0, h]; }
  // the block is solid: the stretch of the lane it fills is walled off in the collision mask (and opened as it draws back)
  wall(G) {
    const A = G.arena, M = A.mask, w = A.w, [a, b] = this.span(), y0 = this.y - this.d + 3, y1 = this.y - 1, V = 6;
    if (this.mk && this.mk[0] === a && this.mk[1] === b) return;
    if (this.mk) for (let y = y0; y < y1; y++) for (let x = this.mk[0]; x < this.mk[1]; x++) { const i = y * w + x; if (M[i] === V) M[i] = 0; }
    for (let y = y0; y < y1; y++) for (let x = a; x < b; x++) { const i = y * w + x; if (!M[i]) M[i] = V; }
    this.mk = [a, b];
  }
  inLane(o) { return o.y > this.y - this.d - 3 && o.y < this.y + 6 && !(o.z > 30); }
  // thrown out of the lane, north or south, whichever side it was nearer
  throwOut(G, o, r) {
    const up = o.y < this.y - this.d / 2, ny = up ? this.y - this.d - r - 2 : this.y + r + 3;
    if (!G.arena.blocked(o.x, ny, r)) o.y = ny;
    return up ? -Math.PI / 2 : Math.PI / 2;
  }
  update(dt, G) {
    const q = this.phase(), t1 = this.TELL, t2 = t1 + this.OUT, t3 = t2 + this.HOLD, t4 = t3 + this.BACK, P = G.player;
    const ph = q < t1 ? 0 : q < t2 ? 1 : q < t3 ? 2 : q < t4 ? 3 : 4, was = this.was, e0 = this.ext; this.was = ph;
    this.ext = ph === 1 ? Math.pow((q - t1) / this.OUT, 1.6) : ph === 2 ? 1 : ph === 3 ? 1 - easeInOutQuad((q - t3) / this.BACK) : 0;
    this.tell = ph === 0 ? q / t1 : 0;
    const hx = this.head(), my = this.y - this.d / 2, see = TrapArt.onCam(hx, my, 60), near = TrapArt.nearPlayer(G, (this.x0 + this.x1) / 2, my, 240);
    if (ph === 0 && was !== 0) { this.hit.clear(); if (near) Audio2.play('step', 0.45); }
    if (ph === 0 && see && rnd() < dt * (4 + 14 * this.tell)) FX.dust.push({ x: this.head() + (this.side ? -2 : 2), y: this.y - rr(2, this.d - 4), z: rr(2, this.H), vx: (this.side ? -1 : 1) * rr(4, 14), vy: 0, vz: rr(-6, 6), r: rr(0.9, 1.6), life: 0.5, max: 0.5, col: '#8a8490' });
    if (ph === 1 && was === 0 && near) Audio2.play('swingHeavy', 0.55);
    if (ph === 2 && was === 1) {                                   // home: it meets the far wall
      if (near) { Audio2.play('slam', 0.9); Cam.shake(see ? 0.45 : 0.15); }
      if (see) { const fx = this.side ? this.x0 : this.x1; for (let k = 0; k < 5; k++) FX.dust.push({ x: fx + (this.side ? rr(2, 10) : -rr(2, 10)), y: this.y - rr(0, this.d), z: rr(2, this.H + 4), vx: (this.side ? 1 : -1) * rr(10, 40), vy: rr(-8, 8), vz: rr(4, 24), r: rr(1.6, 3.2), life: 0.8, max: 0.8, col: '#8a8490' }); FX.spark(fx, this.y - this.d / 2, this.side ? 0 : Math.PI, 6, 150, '#d8d0c4'); }
    }
    if (ph === 3 && was === 2 && near) Audio2.play('step', 0.4);
    // the sweep: what the head passes over this step
    if (this.ext > e0) {
      const a = Math.min(this.head(e0), hx), b = Math.max(this.head(e0), hx), dir = this.side ? Math.PI : 0;
      const struck = (o, r) => this.inLane(o) && o.x + r > a - 2 && o.x - r < b + 2 && !this.hit.has(o);
      if (struck(P, P.r || 6) && !(G.dl && G.dl.falling)) {
        this.hit.add(P); const ang = this.throwOut(G, P, P.r || 6);
        if (P.hurt(G, 22, ang)) { this.blood = Math.min(1, this.blood + 0.5); Blood.spray(P.x, P.y, 10, dir, 1.1, 14, 120); }
        P.vx = Math.cos(dir) * 120; P.vy = Math.sin(ang) * 160;
      }
      for (const e of G.enemies) {
        if (e.dead || e.untargetable || !struck(e, e.r || 6)) continue;
        this.hit.add(e);
        const ang = e.boss ? this.throwOut(G, e, e.r || 6) : (e.y < this.y - this.d / 2 ? -Math.PI / 2 : Math.PI / 2);
        const killed = e.boss ? false : e.hurt(G, { dmg: 70, kb: 90 * (e.mass || 1), heavy: true, death: 'crush', weapon: 'crusher', z: 10 }, dir, dir);
        if (!killed && !e.dead) { this.throwOut(G, e, e.r || 6); e.vx = Math.cos(dir) * 140; e.vy = Math.sin(ang) * 140; }
        else this.kills++;
        this.blood = 1; Blood.spray(e.x, e.y, 10, dir, 1.2, 20, 140); Blood.splat(e.x, e.y, 2);
        if (TrapArt.onCam(e.x, e.y)) { G.hitstop = Math.max(G.hitstop, killed ? 6 : 3); Cam.shake(0.35); Audio2.play(killed ? 'hitHeavy' : 'hit'); }
      }
    }
    if (ph === 4 && was === 3) this.blood *= 0.8;
    this.wall(G);
    return true;
  }
  // on the floor: its shadow, while it is out
  draw(c) {
    const [a, b] = this.span(); if (b - a < 2 || !TrapArt.onCam((a + b) / 2, this.y, (b - a) / 2 + 40)) return;
    c.fillStyle = 'rgba(8,6,12,0.42)'; c.fillRect(a, this.y, b - a, 2); c.fillStyle = 'rgba(8,6,12,0.2)'; c.fillRect(a + 1, this.y + 2, b - a - 1, 2);
  }
  items(G, c, list) {
    const [a, b] = this.span(); if (!TrapArt.onCam((a + b) / 2, this.y - 30, (b - a) / 2 + 40)) return;
    list.push([this.y - 0.2, () => this.drawRam(c)]);
  }
  // the ram: a dressed block seen from above and the front. Its top lit, joints every block; its front a step darker, a pale
  // arris along the top, a dark foot; iron straps round it; the head shod in iron, rivets, blood on it when it has struck
  drawRam(c) {
    let [a, b] = this.span(); const sh = this.tell > 0.35 ? (Math.floor(Game.time * 30) % 2 ? 1 : 0) : 0, d = this.d, Hf = this.H, y = this.y, R = (col, x, y_, w, h) => { if (w > 0 && h > 0) { c.fillStyle = col; c.fillRect(x, y_, w, h); } };
    if (this.tell > 0) { const poke = Math.round(this.tell * this.tell * 3); if (this.side) a -= poke + sh; else b += poke + sh; }
    const top = y - d - Hf, mid = y - Hf, W_ = TrapArt.WALL, I = TrapArt.IRON, hx = this.side ? a : b, dir = this.side ? 1 : -1;
    c.save(); c.beginPath(); c.rect(this.x0, top - 2, this.x1 - this.x0, d + Hf + 4); c.clip();
    R(TrapArt.INK, a, top - 1, b - a, d + Hf + 1);
    R(W_[4], a, top, b - a, d - 1); R(W_[5], a, top, b - a, 1); R(W_[3], a, top + d - 3, b - a, 2);    // the top, its far arris catching the light
    R(W_[0], a, mid - 1, b - a, 1);
    R(W_[2], a, mid, b - a, Hf - 1); R(W_[3], a, mid, b - a, 2); R(W_[1], a, y - 4, b - a, 2); R(W_[0], a, y - 2, b - a, 1);    // the front, a pale arris, a dark foot
    // joints: the blocks it is built of, counted back from the head so they travel with it
    for (let k = 1; k < 20; k++) {
      const jx = hx + dir * (k * 44 - 8); if (jx <= a || jx >= b) continue;
      R(W_[2], jx, top + 1, 1, d - 3); R(W_[5], jx + 1, top + 1, 1, d - 3); R(W_[1], jx, mid + 2, 1, Hf - 4); R(W_[3], jx + 1, mid + 2, 1, Hf - 5);
      const sx = hx + dir * (k * 44 + 14); if (sx > a + 2 && sx < b - 6) { R(I[1], sx, top, 4, d + Hf - 2); R(I[3], sx, top, 4, 1); R(I[2], sx, mid, 4, 1); R(I[4], sx, top + 1, 1, d - 2); R(I[5], sx + 1, mid + 4, 1, 1); R(I[5], sx + 1, y - 6, 1, 1); }
    }
    R(W_[1], a, mid + Math.round(Hf / 2), b - a, 1);                                                // a course line across the front
    // the head: iron, 7 px
    const h0 = this.side ? a : b - 7;
    R(I[2], h0, top, 7, d - 1); R(I[3], h0, top, 7, 1); R(I[1], h0, mid, 7, Hf - 1); R(I[3], h0, mid, 7, 1); R(I[0], h0, y - 2, 7, 1);
    R(I[4], h0 + (this.side ? 0 : 6), top, 1, d + Hf - 2);
    for (const ry of [top + 4, top + d - 6, mid + 5, y - 7]) R(I[5], h0 + 3, ry, 1, 1);
    if (this.blood > 0.1) { const B = TrapArt.BLOOD, n = Math.round(this.blood * 9); for (let k = 0; k < n; k++) { const ry = mid + 2 + ((k * 7) % (Hf - 4)), rw = 2 + (k % 3); R(k % 2 ? B[1] : B[0], this.side ? h0 : h0 + 7 - rw, ry, rw, 1 + (k % 2)); } R(B[1], h0 + (this.side ? 0 : 5), mid + 3, 2, Math.round(Hf * 0.6 * this.blood)); }
    c.restore();
  }
  // the static marks of it, painted once into the baked layers: its housing in the wall top, the scored lane, the far wall cracked
  static paint(o, L, depth) {
    const d = o.d || 34, Hf = 24, y = o.y, side = o.side ? 1 : 0, wx = side ? o.x1 : o.x0 - depth, top = y - d - Hf, g = L.ground, t = L.top, W_ = TrapArt.WALL, I = TrapArt.IRON;
    const R = (c, col, x, y_, w, h) => { c.fillStyle = col; c.fillRect(x, y_, w, h); };
    // the housing: a slot in the wall's top with the ram's back lying in it, in shade
    R(t, TrapArt.INK, wx, top - 1, depth, d + Hf + 1);
    R(t, 'rgb(46,41,52)', wx + 1, top, depth - 2, d - 2); R(t, 'rgb(64,59,70)', wx + 1, top, depth - 2, 1);
    R(t, 'rgb(34,30,40)', wx + 1, top + d - 1, depth - 2, Hf - 1);
    for (let k = 0; k < 3; k++) R(t, 'rgb(28,24,34)', wx + 3 + k * 5, top + 2, 1, d - 4);
    // the lane: two worn grooves and the scrape between, and where it meets the far wall, scarred stone
    for (const gy of [y - d + 2, y - 2]) { R(g, 'rgba(8,6,12,0.32)', o.x0, gy, o.x1 - o.x0, 1); R(g, 'rgba(150,146,150,0.08)', o.x0, gy + 1, o.x1 - o.x0, 1); }
    for (let x = o.x0 + 6; x < o.x1 - 6; x += 9 + ((x * 7) % 5)) R(g, 'rgba(8,6,12,0.14)', x, y - d + 6 + ((x * 13) % (d - 12)), 4 + (x % 3), 1);
    const fx = side ? o.x0 - depth : o.x1;
    for (let k = 0; k < 7; k++) { const cx = fx + 2 + ((k * 5) % (depth - 4)), cy = top + 3 + ((k * 11) % (d + Hf - 8)); R(t, TrapArt.INK, cx, cy, 1, 3 + (k % 3)); R(t, 'rgb(206,200,192)', cx + 1, cy, 1, 1); }
  }
}

// ------------------------------------------------------------------ PORTCULLISES
// Iron grates set in slots across doorways. A shut one stands from the floor slot with its spear points up; one that opens
// sinks back into its slot, grinding. An ambush room's grates spring up behind the knight once he is in (and the room's
// sleepers rise); they sink again when the room is cleared. The boss chamber's are shut on the stair out until the boss is
// dead, and spring shut behind him on the way in.
// p: { x (left), y (the floor line its slot is cut along), w, room (id: it follows that room's fight), boss (open once the
//   floor's boss is dead), shut (starts shut) }
const Ports = {
  HT: 44,
  init(G, list) {
    this.list = (list || []).map(o => Object.assign({ w: 64, lvl: o.shut ? 1 : 0, blocked: false, was: o.shut ? 1 : 0 }, o));
    for (const p of this.list) if (p.lvl >= 1) this.block(G, p, true);
  },
  block(G, p, on) {
    const A = G.arena, M = A.mask, w = A.w, V = 7;
    for (let y = p.y - 7; y < p.y + 3; y++) for (let x = p.x; x < p.x + p.w; x++) { const i = y * w + x; if (on) { if (!M[i]) M[i] = V; } else if (M[i] === V) M[i] = 0; }
    p.blocked = on; G.navs = {};
  },
  update(G, dt) {
    const F = Gen.floor;
    for (const p of this.list) {
      let want = p.lvl >= 0.5 ? 1 : 0;
      if (p.boss) want = G.enemies.some(e => e.boss && !e.dead) ? 1 : 0;
      else if (F && p.room !== undefined) { const q = F.rooms[p.room]; want = q && q.fight ? 1 : 0; }
      const lv = p.lvl;
      p.lvl = want ? Math.min(1, p.lvl + dt / 0.2) : Math.max(0, p.lvl - dt / 1.1);
      const near = TrapArt.nearPlayer(G, p.x + p.w / 2, p.y, 260);
      if (want && lv <= 0) {                                       // it springs up: a clang, sparks off the slot
        for (const e of G.enemies) if (!e.dead && e.x > p.x - 4 && e.x < p.x + p.w + 4 && Math.abs(e.y - p.y) < 8) e.y = p.y + (e.y < p.y ? -10 : 10);
        { const P = G.player, q = F && p.room !== undefined ? F.rooms[p.room] : null;            // never shut him inside the bars: out to the room's side of the slot
          if (P && P.x > p.x - 6 && P.x < p.x + p.w + 6 && Math.abs(P.y - p.y) < 11) { const up = q ? q.cy < p.y : P.y < p.y; P.y = p.y + (up ? -13 : 13); P._py = P.y; } }
        if (near) { Audio2.play('clang', 0.7); Audio2.play('slam', 0.6); Cam.shake(0.3); }
        if (TrapArt.onCam(p.x, p.y)) for (let k = 0; k < 3; k++) FX.spark(p.x + rr(4, p.w - 4), p.y - 2, -Math.PI / 2, 2, 110, '#d8dce8');
      }
      if (!want && lv >= 1 && near) Audio2.play('door', 0.8);
      if (p.lvl >= 0.5 && !p.blocked) this.block(G, p, true);
      if (p.lvl < 0.5 && p.blocked) this.block(G, p, false);
      if (!want && p.lvl > 0 && G.frame % 6 === 0 && TrapArt.onCam(p.x, p.y)) FX.puff(p.x + rr(4, p.w - 4), p.y, 1, 8, null, '#5a5660');
    }
  },
  items(G, c, list) {
    for (const p of this.list) if (p.lvl > 0 && TrapArt.onCam(p.x + p.w / 2, p.y - 20, p.w)) list.push([p.y + 0.4, () => this.drawGrate(c, p)]);
  },
  // the grate: round bars three wide on an 8 px pitch, a 1 px outline, lit on the left; two flat straps riveted across;
  // spear points at the top. lvl: how much of it stands out of the slot (it is drawn from its top down to the floor line)
  drawGrate(c, p) {
    const I = TrapArt.IRON, Hs = Math.round(this.HT * p.lvl), y0 = p.y - Hs, n = Math.floor(p.w / 8), R = (col, x, y, w, h) => { const yy = Math.max(y, y0), hh = Math.min(y + h, p.y) - yy; if (w > 0 && hh > 0) { c.fillStyle = col; c.fillRect(x, yy, w, hh); } };
    if (Hs < 1) return;
    for (const sy of [10, 27]) { R(TrapArt.INK, p.x, y0 + sy - 1, p.w, 5); R(I[2], p.x + 1, y0 + sy, p.w - 2, 3); R(I[4], p.x + 1, y0 + sy, p.w - 2, 1); R(I[1], p.x + 1, y0 + sy + 2, p.w - 2, 1); }
    for (let k = 0; k < n; k++) {
      const x = p.x + 3 + k * 8;
      R(TrapArt.INK, x - 1, y0 + 4, 5, Hs);
      R(I[4], x, y0 + 4, 1, Hs); R(I[3], x + 1, y0 + 4, 1, Hs); R(I[1], x + 2, y0 + 4, 1, Hs);
      R(TrapArt.INK, x, y0, 3, 4); R(TrapArt.INK, x + 1, y0 - 1, 1, 1); R(I[5], x + 1, y0, 1, 2); R(I[4], x, y0 + 2, 1, 2); R(I[2], x + 2, y0 + 2, 1, 2);
      for (const sy of [10, 27]) { R(I[5], x + 1, y0 + sy + 1, 1, 1); }
    }
    R('rgba(8,6,12,0.5)', p.x, p.y - 2, p.w, 2);                                                  // where it stands in the slot
  },
  // the slot it lives in, painted into the floor: an iron-lined groove with a hole for each bar
  paint(p, g) {
    const I = TrapArt.IRON, w = p.w || 64, R = (col, x, y, ww, h) => { g.fillStyle = col; g.fillRect(x, y, ww, h); };
    R(TrapArt.INK, p.x, p.y - 3, w, 5); R(I[2], p.x, p.y - 3, w, 1); R(I[3], p.x, p.y + 1, w, 1);
    for (let k = 0; k < Math.floor(w / 8); k++) { R(I[0], p.x + 3 + k * 8, p.y - 2, 3, 3); R(I[1], p.x + 3 + k * 8, p.y - 2, 3, 1); }
    R(I[4], p.x, p.y + 2, w, 1); R('rgba(8,6,12,0.3)', p.x, p.y + 3, w, 1);
  },
};

// ------------------------------------------------------------------ THE CRUMBLING WALL
// A vault walled up. The passage into it is there to see, a doorway in the side wall like any other, its floor and its far
// wall running on dim into the dark beyond; but its mouth has been filled, later and badly: a block of rough rubble set in
// the doorway, warmer and darker than the dressed stone round it, small stones in crooked courses, the mortar crumbling out
// of the joints, a crack down it and near its head a hole where a stone has fallen out, dark behind, with a cold draught of
// grit drifting out of it. Stones lie fallen at its foot. Three blows (or a roll into it) bring it down: each knocks chips off
// it and opens the cracks; the third breaks it: its stones tumble back into the passage and out at its mouth, bounce and
// lie there, a cloud of dust rolls out and the way on is open. The block is drawn as a wall is in this view: its top over
// the passage's far wall, its front face standing on the passage floor, sorted with the bodies by its foot.
// list: [{ x0, x1 (the passage between the two rooms), y (its floor line), s (1: the vault lies east of the host), room, host }]
const Crumble = {
  V: 5, IW: 18,
  TOP: { j: 'rgb(44,38,44)', s: 'rgb(108,99,96)', b: 'rgb(136,126,118)', l: 'rgb(160,150,140)', h: 'rgb(180,170,158)', lip: 'rgb(200,192,182)' },
  FACE: { j: 'rgb(22,18,24)', s: [64, 56, 56], b: [90, 80, 76], l: [116, 106, 98], h: [134, 124, 114] },
  init(G, list) {
    this.G = G; this.list = (list || []).map(o => Object.assign({ hits: 0, cd: 0, broken: false, t: 0, debris: [], blocks: [], motes: [], dust: [] }, o));
    for (const c of this.list) {
      c.hm = c.s > 0 ? c.x0 : c.x1; c.ix0 = c.s > 0 ? c.x0 : c.x1 - this.IW; c.ix1 = c.ix0 + this.IW;
      c.rng = Gen.rng('crumble/' + c.x0 + '/' + c.y);
      this.block(G, c, true); c.spr = this.sprite(c); this.dim(G, c); this.plan(c);
      c.fx = Object.assign(Object.create(Rockfall), { m: { x0: c.ix0 - 30, x1: c.ix1 + 30, y: c.y }, dust: c.dust, buf: null, buf2: null });
    }
  },
  // only the block's footprint is shut (the passage floor under its face); the rest of the passage is passage
  block(G, c, on) {
    const A = G.arena, M = A.mask, w = A.w;
    for (let y = c.y - 96; y < c.y; y++) for (let x = c.ix0; x < c.ix1; x++) { const i = y * w + x; if (on) { if (!M[i]) M[i] = this.V; } else if (M[i] === this.V) M[i] = 0; }
    G.navs = {};
  },
  // the passage beyond it: no light reaches it, it is a step darker (baked into the floor)
  dim(G, c) {
    const g = G.arena.floorC.getContext('2d'), a = c.s > 0 ? c.ix1 : c.x0, b = c.s > 0 ? c.x1 : c.ix0;
    g.fillStyle = 'rgba(6,5,10,0.3)'; g.fillRect(a, c.y - 96, b - a, 96);
    const n = Math.min(10, b - a); g.fillStyle = 'rgba(6,5,10,0.22)'; g.fillRect(c.s > 0 ? a : b - n, c.y - 96, n, 96);      // (deepest right behind it)
  },
  // the block: its top (IW x 48) over its face (IW x 48), an ink line round it; { cv, x, y, hole: [x, y] }
  sprite(c) {
    const W_ = this.IW, r = c.rng, cv = makeCanvas(W_ + 2, 98), g = cv.getContext('2d'), T = this.TOP, F = this.FACE;
    const R = (col, x, y, w, h) => { g.fillStyle = Array.isArray(col) ? `rgb(${col.map(v => Math.round(v)).join(',')})` : col; g.fillRect(x, y, w, h); };
    R(TrapArt.INK, 0, 0, W_ + 2, 98);
    // the top: rough stones of a chance size in crooked rows, dark joints, each lit along its upper left
    for (let y = 1; y < 49;) {
      const rh = Math.min(49 - y, r.int(5, 9)); let x = 1 - r.int(0, 4);
      while (x < W_ + 1) {
        const sw = r.int(4, 9), x0 = Math.max(1, x), x1 = Math.min(W_ + 1, x + sw), hh = rh - 1 - (r.chance(0.3) ? 1 : 0);
        if (x1 - x0 >= 2) {
          R(T.b, x0, y, x1 - x0 - 1, hh); R(T.l, x0, y, x1 - x0 - 1, 1); R(T.l, x0, y, 1, hh); R(T.s, x1 - 2, y + 1, 1, hh - 1); R(T.s, x0 + 1, y + hh - 1, x1 - x0 - 2, 1);
          if (r.chance(0.25)) R(T.h, x0 + 1, y + 1, 2, 1);
          if (r.chance(0.2)) R(T.j, x1 - 3, y + hh - 2, 2, 2);                                        // a corner knocked off
        }
        x += sw;
      }
      y += rh;
    }
    R(T.j, 1, 1, W_, 1);                                                                              // where it meets the old capstones
    R(T.lip, 1, 48, W_, 1);                                                                           // the lit lip over its face
    // the face: small rough stones in crooked courses, the joints crumbling, darker toward its foot
    const k = y => 1 - 0.24 * Math.pow((y - 49) / 48, 1.5), tone = (t, y) => t.map(v => v * k(y));
    for (let y = 49; y < 97;) {
      const rh = Math.min(97 - y, r.int(5, 7)); let x = 1 - r.int(0, 5);
      while (x < W_ + 1) {
        const sw = r.int(4, 8), x0 = Math.max(1, x), x1 = Math.min(W_ + 1, x + sw), hh = rh - 1;
        if (x1 - x0 >= 2) {
          R(tone(F.b, y), x0, y, x1 - x0 - 1, hh); R(tone(F.l, y), x0, y, x1 - x0 - 1, 1); R(tone(F.l, y), x0, y, 1, hh); R(tone(F.s, y), x0 + 1, y + hh - 1, x1 - x0 - 2, 1); R(tone(F.s, y), x1 - 2, y + 1, 1, hh - 1);
          if (r.chance(0.3)) R(F.j, r.chance(0.5) ? x0 : x1 - 2, y + hh - 1, 1, 1);                 // mortar gone from a corner
          if (r.chance(0.15)) R(tone(F.h, y), x0 + 1, y + 1, 1, 1);
        }
        x += sw;
      }
      if (r.chance(0.5)) { const gx = r.int(2, W_ - 3); R(F.j, gx, y + rh - 1, r.int(2, 4), 1); }    // a joint washed out wider
      y += rh;
    }
    // a hole near its head where a stone has fallen out, the dark behind it; a crack running down from it
    const hx = c.s > 0 ? r.int(7, 10) : r.int(W_ - 12, W_ - 9), hy = r.int(53, 57);
    R(TrapArt.INK, hx - 1, hy - 1, 6, 5); R('rgb(4,3,6)', hx, hy, 4, 3); R('rgb(10,8,12)', hx, hy, 4, 1); R(tone(F.s, hy), hx - 1, hy + 4, 6, 1);
    let cx = hx + 1; for (let y = hy + 4; y < 92; y++) { R(F.j, cx, y, 1, 1); if (y % 2 === 0) R(tone(F.h, y), cx - 1, y, 1, 1); if (r.chance(0.35)) cx += r.chance(0.5) ? 1 : -1; cx = clamp(cx, 2, W_ - 1); }
    // wet and dark at its foot
    R('rgba(14,10,16,0.35)', 1, 92, W_, 5);
    // the doorway it fills: dressed stone, as the walls are, down both sides of it and a lintel over its face (the rubble sits
    // inside the old frame)
    const WT = [[46, 40, 54], [116, 110, 118], [150, 144, 148], [178, 172, 170]], WF = TrapArt.WALL;
    for (const x of [1, W_ - 1]) {
      R(WT[2], x, 2, 2, 46); R(x === 1 ? WT[3] : WT[1], x === 1 ? x : x + 1, 2, 1, 46);
      for (let y = 9; y < 48; y += 13) R(WT[0], x, y, 2, 1);
      R(WF[2], x, 53, 2, 44); R(x === 1 ? WF[3] : WF[1], x === 1 ? x : x + 1, 53, 1, 44);
      for (let y = 62; y < 97; y += 11) R(WF[0], x, y, 2, 1);
    }
    R(WF[0], 3, 2, 1, 46); R(WF[0], W_ - 2, 2, 1, 46); R(WF[0], 3, 53, 1, 44); R(WF[0], W_ - 2, 53, 1, 44);     // (the joint where the rubble meets the frame)
    R(WF[3], 1, 49, W_, 1); R(WF[2], 1, 50, W_, 2); R(WF[1], 1, 52, W_, 1); R(WF[0], 1, 53, W_, 1);              // the lintel
    return { cv, x: c.ix0 - 1, y: c.y - 97, hole: [c.ix0 + hx - 1 + 2, c.y - 97 + hy + 1] };
  },
  // its stones as they will fall: each a block (Rockfall's), where it sits in the wall, and where it comes to rest
  plan(c) {
    const r = c.rng, s = c.s;
    for (let k = 0; k < 16; k++) {
      const cls = k < 5 ? 0 : k < 11 ? 1 : 2, w = [r.int(7, 10), r.int(5, 7), r.int(3, 5)][cls], d = [r.int(4, 6), r.int(3, 5), 2][cls], h = [r.int(5, 7), r.int(4, 5), r.int(2, 4)][cls];
      const back = r.chance(0.72);                                                                   // (most fall back into the passage)
      c.blocks.push({ x: r.range(c.ix0 + 3, c.ix1 - 3), y: c.y - r.range(6, 44), z: r.range(0, 60), w, d, h, rz: 0, vx: (back ? s : -s) * r.range(20, 95), vy: r.range(-14, 14), vz: r.range(10, 70),
        t0: r.range(0, 0.18), rest: false, landed: false, spr: null, cls, shade: r.range(0.78, 0.98), chip: r.chance(0.4) ? r.int(1, 2) : 0, crack: r.chance(0.3), tilt: cls ? r.int(-1, 1) : 0 });
    }
  },
  // a blow: does it reach the block's face on the host's side?
  struck(G, test, dir) {
    let n = 0;
    for (const c of this.list) {
      if (c.broken || c.cd > 0) continue;
      const x = c.hm - c.s * 3; let hit = false;
      for (let y = c.y - 44; y <= c.y - 4 && !hit; y += 8) if (test(x, y, 7)) hit = true;
      if (hit) { this.hit(G, c); n++; }
    }
    return n;
  },
  hit(G, c) {
    c.hits++; c.cd = 0.25; const x = c.hm - c.s * 2, y = c.y - 20;
    Cam.shake(0.25 + c.hits * 0.06); Cam.kick(c.s > 0 ? 0 : Math.PI, 2); G.hitstop = Math.max(G.hitstop, 4);
    FX.spark(x, y - 10, c.s > 0 ? Math.PI : 0, 6, 120, '#c8c0b8'); for (let k = 0; k < 3 + c.hits; k++) FX.dust.push({ x: x - c.s * rr(2, 8), y: y + rr(-14, 14), z: rr(8, 30), vx: -c.s * rr(10, 30), vy: rr(-4, 4), vz: rr(-10, 10), r: rr(2, 3.5), life: 0.8, max: 0.8, col: '#8a7e78' });
    for (let k = 0; k < 2 + c.hits; k++) c.debris.push(this.stone(c, rr(1.5, 3)));
    if (c.hits < 3) for (let k = 0; k < 6 + c.hits * 6; k++) c.motes.push(this.mote(c, true));          // grit pours out of the hole
    if (c.hits >= 3) this.collapse(G, c); else Audio2.play('crumbleHit', 0.92 + c.hits * 0.06, { x: c.hm, y: c.y - 20, vol: 0.9 + c.hits * 0.12 });
  },
  stone(c, s) { return { x: c.hm + c.s * rr(0, 6), y: c.y - rr(4, 44), z: rr(10, 40), vx: -c.s * rr(20, 80), vy: rr(-14, 20), vz: rr(20, 80), s: Math.round(s), w: Math.round(s + rr(0, 2)), shade: rr(0.75, 1.05), rest: false }; },
  mote(c, burst) { const [x, hy] = c.spr.hole, y = c.y - rr(0.5, 3); return { x: x + rr(-1, 2), y, z: y - hy + rr(-1, 1), vx: -c.s * (burst ? rr(15, 45) : rr(5, 14)), vy: rr(-2, 3), vz: burst ? rr(-30, 10) : rr(-6, 2), t: 0, life: burst ? rr(0.5, 1.1) : rr(1.6, 2.8), c: rnd() < 0.5 ? 'rgb(150,142,140)' : 'rgb(112,106,108)' }; },
  collapse(G, c) {
    c.broken = true; c.t = 0; this.block(G, c, false);
    Cam.shake(0.8); Cam.kick(c.s > 0 ? 0 : Math.PI, 4); G.hitstop = Math.max(G.hitstop, 6);
    Audio2.play('crumbleBreak', 1, { x: c.hm, y: c.y - 20 });
    for (let k = 0; k < 8; k++) { const d = this.stone(c, rr(2, 4)); d.vx *= 0.6; c.debris.push(d); }
    // the dust: out of the mouth into the room, and back down the passage
    for (let k = 0; k < 9; k++) c.fx.cloud(c.hm + c.s * rr(-4, 14), c.y - rr(4, 40), rr(0, 10), rr(3.5, 6), -c.s * rr(10, 46), rr(-6, 8), rr(1.6, 2.6), rr(1.5, 1.9));
    for (let k = 0; k < 5; k++) c.fx.cloud(c.hm + c.s * rr(16, 40), c.y - rr(8, 40), rr(0, 8), rr(3, 5), c.s * rr(8, 30), rr(-4, 4), rr(1.4, 2.2), rr(1.4, 1.7));
    Light.flash(c.hm, c.y - 30, 50, '200,190,170', 0.2);
    const F = Gen.floor, q = F && F.rooms[c.room]; if (q && Gen.wake) Gen.wake(G, q, 'quiet');
  },
  update(G, dt) {
    if (!this.list.length) return;
    // the blows come in through the barrels' and crates' door (Props.hitBy): taken over once Props is there
    if (typeof Props !== 'undefined' && Props.hitBy && !Props.hitBy._crumble) { const o = Props.hitBy, f = function (G2, test, dir) { return (o.apply(this, arguments) || 0) + Crumble.struck(G2, test, dir); }; Object.assign(f, o); f._crumble = true; Props.hitBy = f; }
    const P = G.player;
    for (const c of this.list) {
      c.cd -= dt; if (c.broken) c.t += dt;
      // a roll into it does it too
      if (!c.broken && c.cd <= 0 && P.state === 'roll' && Math.abs(P.x - c.hm) < 12 && P.y > c.y - 50 && P.y < c.y + 4 && Math.sign(Math.cos(P.rollDir || 0)) === c.s) this.hit(G, c);
      // the draught: grit drifting out of the hole
      const see = TrapArt.onCam(c.hm, c.y, 60);
      if (!c.broken && see && rnd() < dt * 2.2) c.motes.push(this.mote(c, false));
      for (const m of c.motes) { m.t += dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z = Math.max(0, m.z + m.vz * dt); m.vx *= Math.pow(0.6, dt); }
      c.motes = c.motes.filter(m => m.t < m.life && m.z > 0);
      for (const d of c.debris) {
        if (d.rest) continue;
        d.vz -= 700 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        if (d.y > c.y - 2) { d.y = c.y - 2; d.vy = -Math.abs(d.vy) * 0.3; } if (d.y < c.y - 46) { d.y = c.y - 46; d.vy = Math.abs(d.vy) * 0.3; }
        if (d.z <= 0) { d.z = 0; if (d.vz < -50) { d.vz = -d.vz * 0.3; d.vx *= 0.5; d.vy *= 0.5; } else { d.vz = d.vx = d.vy = 0; d.rest = true; } }
      }
      // its stones coming down: out of the wall, tumbling, bouncing, a knock off each, a tick as the small ones settle
      if (c.broken) for (const b of c.blocks) {
        if (b.rest || c.t < b.t0) continue;
        b.vz -= 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const lo = c.s > 0 ? c.x0 - 26 : c.x0 + 6, hi = c.s > 0 ? c.x1 - 6 : c.x1 + 26;
        if (b.x < lo) { b.x = lo; b.vx = Math.abs(b.vx) * 0.3; } if (b.x > hi) { b.x = hi; b.vx = -Math.abs(b.vx) * 0.3; }
        const inP = b.x > c.x0 && b.x < c.x1;                                                        // (in the passage: between its walls)
        if (inP) { if (b.y > c.y - 3) { b.y = c.y - 3; b.vy = -Math.abs(b.vy) * 0.3; } if (b.y < c.y - 46 + b.d) { b.y = c.y - 46 + b.d; b.vy = Math.abs(b.vy) * 0.3; } }
        if (b.z <= 0) {
          b.z = 0;
          if (b.vz < -70) { b.vz = -b.vz * (b.cls ? 0.3 : 0.22); b.vx *= 0.55; b.vy *= 0.55; if (!b.landed) { b.landed = true; if (b.cls === 0 && TrapArt.onCam(b.x, b.y)) { Cam.shake(0.12); FX.puff(b.x, b.y, 2, 10, null, '#6e6470'); } } }
          else { b.vz = 0; b.vx *= Math.pow(0.02, dt); b.vy *= Math.pow(0.02, dt); if (Math.abs(b.vx) < 4) { b.vx = b.vy = 0; b.rest = true; } }
        }
      }
      // the dust cloud: rolls out, slows, hangs, thins
      for (const d of c.dust) { d.life -= dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z = Math.max(0, d.z + d.vz * dt); const f = Math.pow(d.drag, dt); d.vx *= f; d.vy *= f; d.vz *= Math.pow(0.4, dt); d.x += Math.sin(G.time * 0.7 + d.ph) * dt * 2.5; }
      for (let i = c.dust.length - 1; i >= 0; i--) if (c.dust[i].life <= 0) c.dust.splice(i, 1);
    }
  },
  ground(G, c) {
    for (const q of this.list) {
      if (!TrapArt.onCam(q.hm, q.y, 80)) continue;
      // a few stones fallen at its foot, the grit of its cracks on the flags
      if (!q.broken) { const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
        for (const [dx, dy, w] of [[-4, -6, 3], [-8, -22, 2], [-3, -31, 4], [-11, -12, 2], [-6, -40, 2]]) { const x = q.hm + q.s * dx - (q.s < 0 ? w : 0); R('rgb(34,28,40)', x, q.y + dy + 2, w + 1, 1); R('rgb(124,114,108)', x, q.y + dy, w, 2); R('rgb(90,80,76)', x, q.y + dy + 1, w, 1); } }
      for (const d of q.debris) if (d.z < 20) { c.fillStyle = `rgba(8,6,12,${(0.35 * (1 - d.z / 20)).toFixed(2)})`; c.fillRect(Math.round(d.x - d.w / 2), Math.round(d.y), d.w + 1, 1); }
      for (const b of q.blocks) if (q.broken && q.t >= b.t0 && b.z < 30) { c.fillStyle = `rgba(8,6,12,${(0.4 * (1 - b.z / 30)).toFixed(2)})`; c.fillRect(Math.round(b.x - b.w / 2), Math.round(b.y) - 1, b.w + 1, 2); }
    }
  },
  items(G, c, list) {
    for (const q of this.list) {
      if (!TrapArt.onCam(q.hm, q.y, 120)) continue;
      if (!q.broken) {
        const F = q.spr;
        list.push([q.y - 0.5, () => { c.drawImage(F.cv, F.x, F.y); this.cracks(c, q); }]);
      }
      for (const b of q.blocks) {
        if (!q.broken || q.t < b.t0) continue;
        const S = Rockfall.sprite(b);
        list.push([b.y + 0.1, () => c.drawImage(S, Math.round(b.x - b.w / 2) - 1, Math.round(b.y - b.z) - b.h - b.d - 3)]);
      }
      for (const d of q.debris) list.push([d.y + 0.2, () => {
        const x = Math.round(d.x - d.w / 2), y = Math.round(d.y - d.z) - d.s, v = d.shade;
        c.fillStyle = 'rgb(34,28,40)'; c.fillRect(x + 1, y + d.s, d.w, 1); c.fillRect(x + d.w, y + 1, 1, d.s);
        c.fillStyle = `rgb(${Math.round(150 * v)},${Math.round(140 * v)},${Math.round(134 * v)})`; c.fillRect(x, y, d.w, Math.max(1, d.s - 1));
        if (d.s > 1) { c.fillStyle = `rgb(${Math.round(100 * v)},${Math.round(90 * v)},${Math.round(88 * v)})`; c.fillRect(x, y + d.s - 1, d.w, 1); }
      }]);
      for (const m of q.motes) list.push([m.y + 0.3, () => { c.globalAlpha = clamp(Math.min(m.t / 0.2, (m.life - m.t) / 0.5), 0, 1) * 0.8; c.fillStyle = m.c; c.fillRect(Math.round(m.x), Math.round(m.y - m.z), 1, 1); c.globalAlpha = 1; }]);
      if (q.dust.length) { const inP = q.dust.filter(d => (d.x - q.hm) * q.s > 0), out = q.dust.filter(d => (d.x - q.hm) * q.s <= 0); if (inP.length) list.push([q.y - 0.3, () => q.fx.drawCloud(c, inP)]); if (out.length) list.push([q.y + 12, () => q.fx.drawCloud(c, out)]); }
    }
  },
  // the blows: cracks spreading over its face from where it is struck, a chip out, the hole torn wider
  cracks(c, q) {
    const k = q.hits; if (!k) return;
    const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); }, INK = TrapArt.INK, LIP = 'rgb(150,140,130)', [hx, hy] = q.spr.hole;
    const runs = [[[0, 1], [1, 1], [0, 1], [1, 1], [1, 0], [0, 1], [1, 1], [0, 1], [-1, 1], [0, 1], [1, 1], [0, 1]], [[-1, 1], [0, 1], [-1, 1], [-1, 0], [0, 1], [-1, 1], [0, 1], [0, 1], [-1, 1], [0, 1]], [[1, 0], [1, 1], [1, 0], [0, 1], [1, 1], [1, 0], [0, 1]]];
    runs.forEach((run, n) => {
      if (n > k) return; let x = hx + (n === 1 ? -1 : 2), y = hy + 3; const len = Math.min(run.length, 4 + k * 4);
      for (let i = 0; i < len; i++) { const [dx, dy] = run[i]; x += dx * (q.s > 0 ? 1 : -1); y += dy; if (x <= q.ix0 || x >= q.ix1) break; R(INK, x, y, k >= 2 ? 2 : 1, 1); if (i % 2) R(LIP, x - 1, y, 1, 1); }
    });
    if (k >= 2) { R(INK, hx - 2, hy - 2, 8, 6); R('rgb(4,3,6)', hx - 1, hy - 1, 6, 4); }                         // the hole torn wider
    R('rgba(150,140,130,0.5)', q.s > 0 ? q.ix0 : q.ix1 - 1, q.y - 46, 1, 44);                                    // its edge scraped pale
  },
};

// ------------------------------------------------------------------ THE SHRINE
// A low stone altar against the far wall of a small room off the way, a basin of still water in its top and a candle at each
// end. The water heals him once, all the way: it flares, the candles gutter, and it is dark and dry after.
// list: [{ x, y (the altar's foot), room }]
// Shrines.add puts one down; Shrines.mends(P) says whether the water may heal him (always). s.flame, if set, colours its candles.
const Shrines = {
  init(G, list) {
    this.list = [];
    for (const o of list || []) this.add(G, o);
  },
  add(G, o) {
    const s = Object.assign({ used: false, t: 0, ph: rr(0, 6) }, o); this.list.push(s);
    G.arena.blockRect(s.x - 15, s.y - 12, s.x + 15, s.y + 1, 2); s.light = { x: s.x, y: s.y - 46, r: 58, ph: s.ph, shrine: true }; G.arena.lights.push(s.light);
    return s;
  },
  mends(P) { return true; },
  update(G, dt) {
    const P = G.player;
    for (const s of this.list) {
      if (s.used) { s.t += dt; if (s.light && s.t > 0.8 && !s.flame) { const L = G.arena.lights, i = L.indexOf(s.light); if (i >= 0) L.splice(i, 1); s.light = null; } continue; }
      if (P.alive && P.hp < P.maxHp && Math.abs(P.x - s.x) < 30 && P.y > s.y - 2 && P.y < s.y + 20 && this.mends(P)) {
        s.used = true; s.t = 0; P.hp = P.maxHp;
        Audio2.play('heal', 1); Audio2.play('pickup', 0.7); Light.flash(s.x, s.y - 14, 90, '160,200,255', 0.6);
        FX.ring(s.x, s.y - 12, 3, 22, 0.5, '#b8d8ff'); FX.ring(P.x, P.y - 12, 2, 18, 0.4, '#d8e8ff');
        for (let k = 0; k < 8; k++) FX.spark(s.x + rr(-8, 8), s.y - 14, -Math.PI / 2 + rr(-0.5, 0.5), 1, 70, '#cfe4ff');
      }
    }
  },
  items(G, c, list) { for (const s of this.list) if (TrapArt.onCam(s.x, s.y, 60)) list.push([s.y, () => this.draw(c, s, G.time)]); },
  // the altar: a plinth, a block with a carved sun on its face (lit left, shade right), a slab on top with the basin let into
  // it, a candle stub at each end
  draw(c, s, t) {
    const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); }, W_ = TrapArt.WALL, x = s.x, y = s.y, I = TrapArt.INK;
    R('rgba(8,6,12,0.35)', x - 15, y, 31, 2);
    R(I, x - 15, y - 5, 30, 5); R(W_[2], x - 14, y - 4, 28, 3); R(W_[3], x - 14, y - 4, 28, 1); R(W_[1], x + 12, y - 4, 2, 3);                 // the plinth
    R(I, x - 12, y - 18, 24, 14); R(W_[2], x - 11, y - 17, 22, 13); R(W_[3], x - 11, y - 17, 2, 13); R(W_[1], x + 8, y - 17, 3, 13);          // the block
    R(W_[1], x - 3, y - 14, 6, 6); R(W_[3], x - 2, y - 13, 4, 4); R(W_[1], x - 1, y - 12, 2, 2); R(W_[1], x - 1, y - 16, 2, 1); R(W_[1], x - 1, y - 7, 2, 1); R(W_[1], x - 6, y - 11, 1, 2); R(W_[1], x + 5, y - 11, 1, 2);   // a sun cut in it
    R(I, x - 14, y - 25, 28, 8); R(W_[4], x - 13, y - 24, 26, 3); R(W_[5], x - 13, y - 24, 26, 1); R(W_[3], x - 13, y - 21, 26, 3); R(W_[1], x - 13, y - 19, 26, 1);  // the slab
    const F = s.flame, lit = !s.used || s.t < 0.6 || !!F, k = s.used && !F ? clamp(1 - s.t / 0.6, 0, 1) : 1;
    const wet = !s.used || s.t < 0.6;
    R(I, x - 8, y - 24, 16, 3); R(wet ? 'rgb(52,78,112)' : 'rgb(30,28,36)', x - 7, y - 23, 14, 2);                                                  // the basin
    if (wet) { R('rgb(120,170,220)', x - 5, y - 23, 4, 1); if (Math.floor(t * 1.5 + s.ph) % 3 === 0) R('rgb(200,230,255)', x + 2, y - 23, 1, 1); }
    else if (F) { R(F[0], x - 6, y - 23, 12, 1); if (Math.floor(t * 1.5 + s.ph) % 3 === 0) R(F[1], x - 2, y - 23, 2, 1); }                     // (dry, an oath's glow in it)
    for (const cx of [x - 11, x + 9]) {                                                                                                           // the candles
      R(I, cx - 1, y - 30, 4, 6); R('rgb(206,196,170)', cx, y - 29, 2, 5); R('rgb(150,140,120)', cx + 1, y - 29, 1, 5);
      if (lit && F) {                                                     // an oath sworn here: a taller flame in its colour
        const f = Math.floor(t * 8 + cx) % 3, h = f === 0 ? 5 : f === 1 ? 4 : 3;
        R(F[0], cx, y - 30 - h, 2, h); R(F[1], cx, y - 29 - h, 2, h - 1); R(F[2], cx + (f === 2 ? 1 : 0), y - 30 - h, 1, 1); R(F[2], cx, y - 31, 1, 1);
      } else if (lit) { const f = Math.floor(t * 8 + cx) % 3; R('rgb(255,200,110)', cx, y - 32 - (f === 0 ? 1 : 0), 2, 2); if (k > 0.5) R('rgb(255,246,210)', cx, y - 31, 1, 1); }
    }
  },
};

// ------------------------------------------------------------------ tests
// the trap room: the knight waits out the spike wave and crosses behind it, then the fire; then a demon comes after him
// over the plates and is run through
TESTS.traps = function ({ S, press, aimAt, goTo, at }) {
  const d = this.dungeonArena(), F = d.logic.spikes[0], J = d.logic.jets[0];
  this.enterDungeon({ px: 480, py: F.y0 + F.rows * 32 + 36 });
  this.label = 'TEST 21  trap room'; this.sub = 'spikes in a travelling wave: tick, stab, hold, draw back;  flame jets;  a demon lured onto the plates';
  const field = this.dl.fields[0], jets = this.dl.jets[0], yS = F.y0 + F.rows * 32 + 14, yM = F.y0 - 22, yN = J.y - 40;
  let step = 0, demon = null, t1 = 0;
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 }; aimAt(P.x, P.y - 60);
    if (t < 1.2) return;
    if (step === 0) { if (goTo(470, yS, 3)) step = 1; }
    else if (step === 1) { if (field.clearFor(P.x - 9, P.x + 9) > 1.5 && field.clearFor(P.x - 9, P.x + 9) < 2.6) step = 2; }           // just behind the wave
    else if (step === 2) { if (goTo(470, yM, 3)) step = 3; }
    else if (step === 3) { if (jets.clearFor(P.x - 12, P.x + 12) > 1.0) step = 4; }
    else if (step === 4) { if (goTo(470, yN, 3)) { step = 5; t1 = t; } }
    else if (step === 5) {
      aimAt(P.x, P.y + 60);
      // it sets out so that the wave catches it in the middle of the field
      const c = field.clearFor(477, 495);
      if (!demon && t > t1 + 0.8 && c > 1.75 && c < 1.9) { demon = new Demon(486, yS + 12, { hp: 40 }); demon.cd = 9; this.enemies.push(demon); FX.ring(demon.x, demon.y, 2, 16, 0.4, '#743660'); FX.puff(demon.x, demon.y, 6, 20, null, '#3a2a44'); }
      if (demon && demon.dead && !this.second && t > (this.dT = this.dT || t) + 2.2) { this.second = new Demon(424, yM + 6, { hp: 25 }); this.second.cd = 9; this.enemies.push(this.second); FX.ring(this.second.x, this.second.y, 2, 16, 0.4, '#743660'); FX.puff(this.second.x, this.second.y, 6, 20, null, '#3a2a44'); }
    }
    this.spikeKills = field.kills; this.fireKills = jets.kills;
  };
};
// the chasm: across the first bridge, a demon cut off the island into the dark, a step too far (down he goes, and back,
// hurt), then the broken bridge taken at a roll
TESTS.obstacles = function ({ S, press, aimAt, goTo, at }) {
  const d = this.dungeonArena(), W_ = d.logic.walk;
  this.enterDungeon({ px: W_.start[0], py: W_.start[1] });
  this.label = 'TEST 22  the chasm'; this.sub = 'narrow bridges over a drop; a demon knocked in; a fall (hurt, back at the edge); a roll over the broken span';
  const dm = new Demon(W_.demon[0], W_.demon[1], { dummy: true, hp: 200 }); this.enemies.push(dm);
  let step = 0, k = 0, t1 = 0; const hp0 = this.player.hp;
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 };
    if (step === 0) { aimAt(P.x + 40, P.y - 30); if (goTo(W_.toIsland[k][0], W_.toIsland[k][1], 3)) { k++; if (k >= W_.toIsland.length) { step = 1; t1 = t; } } }
    else if (step === 1) {                                              // the demon on the island: cut it over the edge
      aimAt(dm.x, dm.y - 12);
      if (!dm.dead) { at(t1 + 0.3, 'a1', () => press('attack')); at(t1 + 0.62, 'a2', () => press('attack')); at(t1 + 0.94, 'a3', () => press('attack')); at(t1 + 1.6, 'a4', () => press('attack')); at(t1 + 2.0, 'a5', () => press('attack')); }
      if (t > t1 + 2.2) { step = 2; t1 = t; }
    }
    else if (step === 2) { aimAt(P.x - 40, P.y); S.move = { x: W_.stepOff[0], y: W_.stepOff[1] }; if (this.dl.falling) step = 3; if (t > t1 + 3) step = 3; }
    else if (step === 3) { if (!this.dl.falling) { step = 4; t1 = t; k = 0; } }
    else if (step === 4) { if (t > t1 + 0.9 && goTo(W_.toGap[k][0], W_.toGap[k][1], 2)) { k++; if (k >= W_.toGap.length) { step = 5; t1 = t; } } }
    else if (step === 5) { aimAt(P.x, P.y - 60); S.move = { x: 0, y: -1 }; at(t1 + 0.02, 'roll', () => press('roll')); if (t > t1 + 0.6) { step = 6; k = 0; } }
    else if (step === 6) { aimAt(P.x - 40, P.y); if (k < W_.out.length && goTo(W_.out[k][0], W_.out[k][1], 3)) k++; }
    this.pitDeaths = Pits.deaths; this.falls = Pits.falls; this.hpLost = hp0 - P.hp;
  };
};
// the short stair coming down, seen from the left of its mouth, then from the right, then from below (he pushes at the heap)
TESTS.collapse = function ({ S, press, aimAt, goTo, at }) {
  const C = this.dungeonArena().logic.collapse, mx = (C.x0 + C.x1) / 2;
  this.enterDungeon({ px: mx - 96, py: C.y + 70 }); this.player.invuln = true;
  this.label = 'TEST 23  the collapse'; this.sub = 'the cracked lintel, dust, blocks dropping and settling into the mouth; seen from the left, the right and below';
  const path = [[mx - 50, C.y + 30], ['wait'], [mx - 46, C.y + 12], ['hold', 1.2], [mx - 30, C.y + 34], [mx + 30, C.y + 34], [mx + 46, C.y + 12], ['hold', 1.2], [mx, C.y + 30], [mx, C.y - 20], ['hold', 1.0], [mx - 20, C.y + 40]];
  let k = 0, t1 = 0;
  this.scriptTick = t => {
    const P = this.player, p = path[k]; S.move = { x: 0, y: 0 }; aimAt(mx, C.y - 20);
    if (t < 0.8 || !p) return;
    if (p[0] === 'wait') { if (this.dl.s.col.done) { k++; t1 = t; } }
    else if (p[0] === 'hold') { if (t > t1 + p[1]) k++; }
    else if (goTo(p[0], p[1], 3) || (p[1] < C.y && t > t1 + 1.2)) { k++; t1 = t; }
  };
};
// the iron gate: the key turns, the leaf swings north on its hinges, knocks on the wall and settles; he walks through and back
TESTS.gate = function ({ S, press, aimAt, goTo, at }) {
  const D = this.dungeonArena().logic.door;
  this.enterDungeon({ px: D.x - 30, py: D.y + 50 }); this.dl.s.key.taken = true;
  this.label = 'TEST 24  the iron gate'; this.sub = 'the key turns in the lock; the gate swings open on its hinges; through it and back';
  const path = [[D.x + 34, D.y + 16], ['open'], ['hold', 0.5], [D.x + 22, D.y - 16], [D.x + 14, D.y - 52], ['hold', 0.5], [D.x + 40, D.y - 30], [D.x + 34, D.y + 24]];
  let k = 0, t1 = 0;
  this.scriptTick = t => {
    const P = this.player, p = path[k]; S.move = { x: 0, y: 0 }; aimAt(P.x, P.y - 60);
    if (t < 0.5 || !p) return;
    if (p[0] === 'open') { if (this.dl.s.door.open >= 1) { k++; t1 = t; } }
    else if (p[0] === 'hold') { if (t > t1 + p[1]) k++; }
    else if (goTo(p[0], p[1], 3)) { k++; t1 = t; }
  };
};
// a vault walled up behind a crumbling wall: three blows bring it down and he walks in; then a shrine's water heals him
TESTS.walls = function ({ S, press, aimAt, goTo, at }) {
  let seed = null; for (let k = 0; k < 120 && !seed; k++) { const d = Gen.build(3, 'walls-' + k); if (!Gen.check(d) && d.logic.crumbles.length && d.logic.shrines.length) seed = 'walls-' + k; }
  this.level = null; this.enterFloor(3, seed); this.player.invuln = true;
  for (const e of this.enemies) { e.asleep = true; e.dummy = true; } Gen.wake = () => 0;           // (no fight: the walls are the point)
  const c = Crumble.list[0], F = Gen.floor, host = F.rooms[c.host], sh = Shrines.list[0], P = this.player;
  P.x = c.hm - c.s * 40; P.y = c.y - 22; P._px = P.x; P._py = P.y; Cam.snap(P.x, P.y - 14);
  this.label = 'TEST 32  a crumbling wall, a shrine'; this.sub = 'three blows bring the walled-up passage down; the shrine\'s water heals him once';
  let step = 0, t1 = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(c.hm + c.s * 20, c.y - 22);
    if (step === 0) { if (goTo(c.hm - c.s * 14, c.y - 22, 2)) { step = 1; t1 = t; } }
    else if (step === 1) { at(t1 + 0.3, 'a1', () => press('attack')); at(t1 + 1.1, 'a2', () => press('attack')); at(t1 + 1.9, 'a3', () => press('attack')); at(t1 + 2.7, 'a4', () => press('attack')); if (c.broken && t > t1 + 4.2) { step = 2; t1 = t; } if (t > t1 + 6) step = 2; }
    else if (step === 2) { if (goTo(c.hm + c.s * 60, c.y - 22, 3) || t > t1 + 3) { step = 3; t1 = t; } }
    else if (step === 3) { at(t1 + 0.6, 'tp', () => { P.x = sh.x + 30; P.y = sh.y + 40; P._px = P.x; P._py = P.y; Cam.snap(P.x, P.y - 14); P.invuln = false; P.hp = 40; this.hpBefore = P.hp; }); if (t > t1 + 0.7 && goTo(sh.x + 26, sh.y + 8, 2)) { step = 4; t1 = t; } }
    else if (step === 4) { aimAt(sh.x, sh.y - 20); this.hpAfter = P.hp; }
    this.broken = c.broken; this.hits = c.hits;
  };
};
// the ruin: a floor with one, walked by the walker (it leaps from pier to pier); then the knight steps off a pier on purpose
// and falls (half his health, back at the last firm ground), and goes on across
TESTS.parkour = function (args) {
  const pick = () => { for (let k = 0; k < 80; k++) { const s = 'ruin-' + k, d = Gen.build(4, s); if (Gen.check(d)) continue; const q = d.floor.rooms.find(q => q.kind === 'ruin' && !q.post); if (q && q.isles.some(i => i.crumble)) return s; } return 'ruin-0'; };
  const seed = pick(); this.level = null; this.enterFloor(4, seed); const P = this.player, F = Gen.floor, R = F.rooms.find(q => q.kind === 'ruin');
  this.label = 'TEST  parkour'; this.sub = 'the ruin: leap pier to pier over the dark, a cracked one gives way, a fall costs half'; this.ruin = R; this.parkour = { falls: 0, leaps: 0, hp0: 0, hp1: 0 };
  const walk = Gen.walker(this, args, { via: () => [{ x: Math.round(R.cx), y: Math.round((R.y0 + 48 + R.ledges.yN) / 2), what: 'across', done: () => P.y < R.ledges.yN - 6 }] });
  // start at the ruin's south door; once on the second pier of the way, step off it (once); then on to the north ledge
  const sd = R.doors.find(d => d.dir === 's'); P.x = P._px = sd.x; P.y = P._py = sd.y - 20; Cam.snap(P.x, P.y - 14);
  const way = R.isles.filter(i => !i.side && !i.twin && !i.crumble); let phase = 0, t0 = 0;
  for (const e of this.enemies) if (e.room === R) e.dummy = true;
  this.scriptTick = t => {
    const pk = this.parkour, W = this.walkState;
    if (phase === 0) { walk(t); P.invuln = false; P.iframes = 1; const i2 = way[1] || way[0]; if (i2 && Ruins.on(P, i2, -2) && P.state === 'move') { phase = 1; t0 = t; pk.hp0 = P.hp; } }
    else if (phase === 1) { args.S.move = { x: 1, y: 0 }; P.invuln = false; if (this.dl.falling) { phase = 2; pk.falls++; } if (t - t0 > 3) phase = 3; }
    else if (phase === 2) { args.S.move = { x: 0, y: 0 }; if (!this.dl.falling) { pk.hp1 = P.hp; phase = 3; } }
    else if (phase === 3) { walk(t); P.invuln = true; if (P.y < R.ledges.yN - 6) phase = 4; }
    else args.S.move = { x: 0, y: 0 };
    pk.leaps = W ? W.leaps || 0 : 0; pk.y = Math.round(P.y); pk.done = P.y < R.ledges.yN;
  };
};
// water: a floor with a flooded stretch; the knight wades in from its dry edge to the deepest part (slower and slower), stands
// (his reflection, the drips), rolls through it (spray), and a demon wades after him
Water.seed = function (depth = 3) { for (let k = 0; k < 80; k++) { const s = 'water-' + k, d = Gen.build(depth, s); if (Gen.check(d) || !d.floor.flood) continue; const f = d.floor.flood; if (f.basins[0].L > 0.66) return s; } return 'water-0'; };
TESTS.water = function ({ S, press, aimAt, goTo, at }) {
  const seed = Water.seed(3); this.level = null; this.enterFloor(3, seed); const P = this.player, F = Gen.floor, b = F.flood.basins[0], q = F.rooms[F.flood.room];
  P.invuln = true; for (const e of this.enemies) { e.asleep = true; e.dummy = true; } this.enemies = this.enemies.filter(e => e.room !== q);
  this.label = 'TEST  water'; this.sub = 'a flooded stretch: damp stone, mortar puddles, ankle-deep, deep; wading, ripples, reflections, drips';
  // from the room's dry side toward the basin
  const A = this.arena; let deep = { x: b.x, y: b.y }, bd = -1;
  for (let y = q.y0 + 60; y < q.y1 - 8; y += 4) for (let x = q.x0 + 8; x < q.x1 - 8; x += 4) { const k = Water.band(x, y); if (k > bd && !A.blocked(x, y, 8)) { bd = k; deep = { x, y }; } }
  // (the dry floor nearest the deep water, a little way off)
  const dry = q.free.filter(f => Water.band(f.x, f.y) <= 1 && Math.hypot(f.x - deep.x, f.y - deep.y) > 50);
  const st = dry.sort((u, v) => Math.hypot(u.x - deep.x, u.y - deep.y) - Math.hypot(v.x - deep.x, v.y - deep.y))[0] || { x: q.x0 + 30, y: q.y1 - 20 };
  P.x = P._px = st.x; P.y = P._py = st.y; Cam.snap(P.x, P.y - 14);
  this.water = { start: st, deep, band: bd, slow: [] };
  const path = [[deep.x, deep.y, 'in'], ['hold', 3.5], ['demon'], ['roll', st.x, st.y], [st.x, st.y, 'out'], ['hold', 1.5]];
  let k = 0, t1 = 0, dm = null;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(P.x + 30, P.y + 10); const p = path[k]; if (!p || t < 0.6) return;
    const v = Math.hypot(P.vx, P.vy); if (v > 5 && P.state === 'move') this.water.slow.push([Water.band(P.x, P.y), Math.round(Math.hypot(P.x - (P._lx || P.x), P.y - (P._ly || P.y)) * 600) / 10]);
    P._lx = P.x; P._ly = P.y;
    if (p[0] === 'hold') { if (t > t1 + p[1]) { k++; t1 = t; } }
    else if (p[0] === 'demon') { dm = new Demon(st.x, st.y, { hp: 60 }); dm.cd = 9; this.enemies.push(dm); k++; t1 = t; }
    else if (p[0] === 'roll') { const dx = p[1] - P.x, dy = p[2] - P.y, d = Math.hypot(dx, dy) || 1; S.move = { x: dx / d, y: dy / d }; if (t > t1 + 0.3 && P.state === 'move') { press('roll'); k++; t1 = t; } }
    else if (goTo(p[0], p[1], 4) || t > t1 + 8) { k++; t1 = t; }
  };
};
