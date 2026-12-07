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
        if (P.alive && !air && !(G.dl && G.dl.falling) && this.on(P, s)) { c.t = 0; c.spr = this.grab(G.arena, s); Audio2.play('rock', 0.55); Cam.shake(0.15); }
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
    Audio2.play('caveIn', 0.45); Audio2.play('rock', 0.8); Cam.shake(0.4);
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
// What stands in the crypt, the chapel, the ossuary and the shop, and what is painted into the ruin, the bridge and the crypt's
// water. Painted things go into the floor's baked layers (Gen.hooks.paint, before the walls are laid over the floor);
// standing things (coffins, the altar, pews, candle stands, the shop's counter) are sprites drawn here in code from a few
// flat stone and wood tones, outlined, lit from the upper left, sorted with the bodies by their foot, solid at their
// footprint (mask 2, as a crate is). Furnish.build runs before the props are placed, so barrels keep off them.
const Furnish = {
  ST: ['#1c1822', '#3a3442', '#5a5462', '#7c7682', '#9e98a0', '#bcb6b4', '#d4cec6'],      // stone, dark to light
  WD: ['#2a1a10', '#4a2e1a', '#6a4426', '#8c5e34', '#a87a46', '#c49a62'],                    // wood
  WATER: [26, 40, 46],
  list: [], lights: [],
  sprite(key, w, h, ax, ay, fn) { return typeof PropArt !== 'undefined' ? PropArt.get('fu_' + key, () => PropArt.draw(w, h, ax, ay, fn)) : null; },
  // ---- the sprites
  // a stone coffin lying north-south: its lid (a cross, an effigy, slid ajar, cracked through) and its front with two panels;
  // in water its foot darkens
  sarc(v, wet) {
    const S = this.ST;
    return this.sprite('sarc' + v + (wet ? 'w' : ''), 26, 46, 12, 45, put => {
      const ox = v === 2 ? 2 : 0, oy = v === 2 ? 2 : 0;
      if (v === 2) for (let y = 0; y < 34; y++) for (let x = 1; x < 23; x++) put(x, y, '#07060a');                       // the dark inside, where the lid has slid
      for (let y = 34; y < 44; y++) for (let x = 1; x < 23; x++) {                                                         // the front
        let c = S[2]; if (y === 34) c = S[1]; else if (y === 43) c = S[1]; else if (x === 1) c = S[3]; else if (x === 22) c = S[1];
        const pan = (x >= 4 && x <= 10 || x >= 13 && x <= 19) && y >= 37 && y <= 41; if (pan) c = y === 37 ? S[0] : S[1];
        if (wet && y >= 41) c = y === 43 ? '#1c2a2e' : '#2c3c40';
        put(x, y, c);
      }
      for (let y = 0; y < 34; y++) for (let x = 1; x < 23; x++) {                                                         // the lid
        let c = S[3]; if (x === 1 || y === 0) c = S[4]; else if (x === 22 || y === 33) c = S[2];
        if ((x === 3 || x === 20) && y >= 2 && y <= 31 || (y === 2 || y === 31) && x >= 3 && x <= 20) c = S[2];
        if ((x === 4 && y >= 3 && y <= 30) || (y === 3 && x >= 4 && x <= 19)) c = S[4];
        if (v === 0 && ((x === 11 || x === 12) && y >= 7 && y <= 26 || (y === 12 || y === 13) && x >= 7 && x <= 16)) c = x === 12 || y === 13 ? S[2] : S[5];
        if (v === 1) { const hy = y - 7, bw = y < 11 ? Math.round(3 - Math.abs(hy - 1.5) * 0.6) : y < 29 ? Math.round(5 - (y - 11) * 0.12) : 0;
          if (y >= 6 && y < 11 && Math.abs(x - 11.5) <= bw) c = x < 11 ? S[5] : S[4];
          else if (y >= 11 && y < 29 && Math.abs(x - 11.5) <= bw) c = x - 11.5 > bw - 1.5 ? S[2] : x < 11 ? S[4] : S[3];
          if ((y === 17 || y === 18) && x >= 9 && x <= 14) c = y === 17 ? S[5] : S[2]; }
        if (v === 3 && Math.abs((y - 4) * 0.55 - (x - 5)) < 0.6 && y > 4 && y < 30) c = S[0];
        put(x + ox, y + oy, c);
      }
    });
  },
  // the altar: a block of pale stone under a white cloth with a red border, a candle at each end of it
  altar() {
    const S = this.ST;
    return this.sprite('altar', 48, 34, 24, 33, put => {
      for (let y = 18; y < 32; y++) for (let x = 1; x < 47; x++) { let c = y === 18 ? S[1] : y === 31 ? S[1] : x === 1 ? S[4] : x === 46 ? S[2] : S[3]; if ((x - 1) % 15 === 0 && y > 19) c = S[2]; put(x, y, c); }
      for (let y = 4; y < 18; y++) for (let x = 1; x < 47; x++) put(x, y, x === 1 || y === 4 ? S[6] : x === 46 || y === 17 ? S[4] : S[5]);
      for (let y = 5; y < 18; y++) for (let x = 9; x < 39; x++) put(x, y, x === 9 ? '#f2eadc' : x === 38 ? '#b8ae9c' : y === 5 ? '#f2eadc' : '#e0d6c4');      // the cloth over its top
      for (let y = 18; y < 28; y++) for (let x = 15; x < 33; x++) put(x, y, y >= 25 ? (y === 27 ? '#4a1414' : '#8a2a22') : x === 15 ? '#e8e0d0' : x === 32 ? '#a89e8c' : '#d0c6b4');  // its drape down the front
      for (const cx of [5, 42]) { for (let y = 0; y < 8; y++) { put(cx, y, '#efe4c8'); put(cx + 1, y, '#c8b890'); } put(cx - 1, 8, S[2]); put(cx, 8, S[2]); put(cx + 1, 8, S[2]); put(cx + 2, 8, S[2]); }
    });
  },
  // a candle stand of black iron: three feet, a shaft, a dish, a candle in it
  stand() {
    return this.sprite('stand', 9, 34, 4, 33, put => {
      const I = TrapArt.IRON;
      for (let y = 8; y < 31; y++) { put(4, y, I[3]); put(5, y, I[1]); }
      for (const [x, y] of [[1, 32], [2, 31], [3, 30], [7, 32], [6, 31], [4, 31], [5, 32]]) put(x, y, I[2]);
      for (let x = 1; x < 8; x++) put(x, 8, x < 3 ? I[4] : I[2]); for (let x = 2; x < 7; x++) put(x, 9, I[1]);
      for (let y = 1; y < 8; y++) { put(3, y, '#f0e6cc'); put(4, y, '#efe4c8'); put(5, y, '#c8b890'); }
    });
  },
  // a pew: a plank seat on two trestles, a back board along its south side
  pew(w) {
    const D = this.WD;
    return this.sprite('pew' + w, w + 2, 14, 0, 13, put => {
      for (let x = 1; x <= w; x++) { for (let y = 0; y < 5; y++) put(x, y, y === 0 ? D[5] : y === 4 ? D[2] : (x * 7 + y * 3) % 23 < 2 ? D[3] : D[4]); for (let y = 5; y < 11; y++) put(x, y, y === 5 ? D[4] : y === 10 ? D[1] : x === 1 ? D[3] : D[2]); }
      for (const x of [3, w - 2]) for (let y = 11; y < 13; y++) { put(x, y, D[1]); put(x + 1, y, D[0]); }
    });
  },
  // the shopkeeper's counter: planks along the mouth of his recess, its end toward us
  counter(h) {
    const D = this.WD;
    return this.sprite('counter' + h, 12, h + 12, 6, h + 11, put => {
      for (let y = 0; y < h; y++) for (let x = 1; x < 11; x++) put(x, y, x === 1 ? D[5] : x === 10 ? D[2] : x === 5 ? D[3] : y % 21 === 0 ? D[3] : D[4]);
      for (let y = h; y < h + 11; y++) for (let x = 1; x < 11; x++) put(x, y, y === h ? D[4] : y === h + 10 ? D[0] : x === 1 ? D[3] : (y - h) % 5 === 0 ? D[1] : D[2]);
    });
  },
  // ---- painting (Gen.hooks.paint)
  paint(A, F, L) {
    if (!F || !F.rooms) return;
    const g = L.ground, R = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
    const rng = Gen.rng(F.seed + '/' + F.depth + '/furnish');
    for (const q of F.rooms) {
      if (q.kind === 'ruin') this.paintRuin(A, q, g, R, rng);
      else if (q.kind === 'bridge') this.paintBridge(A, q, g, R, rng);
      else if (q.kind === 'crypt') this.paintWater(A, q, g, L.face, R, rng);
      else if (q.kind === 'ossuary') this.paintOssuary(A, q, g, L.face, R, rng);
      else if (q.kind === 'chapel') this.paintChapel(A, q, g, R, rng);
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
  // ankle-deep black water over the crypt's flags: the stone shows through it, darker and cold; a pale line where it meets a
  // wall or a coffin; slow long glints across it in a few places
  paintWater(A, q, g, face, R, rng) {
    const [x0, y0, x1, y1] = q.water, w = x1 - x0, h = y1 - y0, im = g.getImageData(x0, y0, w, h), d = im.data, Wc = this.WATER;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4, k = 0.56;
      d[o] = d[o] * (1 - k) + Wc[0] * k; d[o + 1] = d[o + 1] * (1 - k) + Wc[1] * k; d[o + 2] = d[o + 2] * (1 - k) + Wc[2] * k;
    }
    g.putImageData(im, x0, y0);
    // the waterline at the foot of every face, and round each coffin
    for (const st of q.wallN || []) { R(g, 'rgba(120,160,160,0.55)', st.x0, st.y, st.x1 - st.x0, 1); R(g, 'rgba(10,16,20,0.5)', st.x0, st.y + 1, st.x1 - st.x0, 1); }
    for (const c of q.sarcs || []) { R(g, 'rgba(120,160,160,0.5)', c.x - 1, c.y + 44, c.w + 2, 1); R(g, 'rgba(120,160,160,0.35)', c.x - 2, c.y + 12, 1, 32); R(g, 'rgba(120,160,160,0.35)', c.x + c.w + 1, c.y + 12, 1, 32); }
    // glints: long thin pale strokes lying across the water, in twos and threes
    for (let k = 0, n = Math.round(w * h / 2600); k < n; k++) {
      const x = rng.int(x0 + 8, x1 - 30), y = rng.int(y0 + 6, y1 - 6);
      if ((q.sarcs || []).some(c => x > c.x - 30 && x < c.x + c.w + 4 && y > c.y && y < c.y + 50)) continue;
      for (let j = 0, m = rng.int(1, 3); j < m; j++) R(g, j ? 'rgba(130,170,172,0.28)' : 'rgba(150,190,190,0.42)', x + rng.int(-4, 4), y + j * 3, rng.int(5, 14), 1);
    }
    // the wet foot of the walls (on the faces' layer): the stone darker for a hand above the water
    for (const st of q.wallN || []) R(face, 'rgba(10,20,24,0.35)', st.x0, st.y - 4, st.x1 - st.x0, 4);
  },
  // the ossuary: every face in the room is a wall of niches, a skull or a stack of bones in each
  paintOssuary(A, q, g, face, R, rng) {
    const niches = (x0, x1, top) => {
      for (const row of [11, 27]) for (let x = x0 + 4 + (row === 27 ? 7 : 0); x + 10 <= x1 - 3; x += 14) {
        const y = top + row;
        R(face, TrapArt.INK, x - 1, y - 1, 12, 11);
        R(face, 'rgb(14,11,18)', x + 2, y, 6, 1); R(face, 'rgb(14,11,18)', x + 1, y + 1, 8, 1); R(face, 'rgb(14,11,18)', x, y + 2, 10, 7);
        R(face, 'rgb(150,144,146)', x - 1, y + 9, 12, 1); R(face, 'rgb(100,95,102)', x - 1, y + 10, 12, 1);       // the sill
        const v = rng();
        if (v < 0.5) {                                                                                                // a skull
          const sx = x + 2 + rng.int(0, 1); R(face, '#b4a892', sx, y + 3, 6, 5); R(face, '#e2d8be', sx, y + 3, 5, 3); R(face, '#d0c6aa', sx + 1, y + 2, 4, 1);
          R(face, '#2c2432', sx + 1, y + 5, 1, 1); R(face, '#2c2432', sx + 3, y + 5, 1, 1); R(face, '#7e7470', sx + 2, y + 8, 3, 1);
        } else if (v < 0.85) {                                                                                       // long bones stacked
          for (let b = 0; b < 3; b++) { const by = y + 8 - b * 2; R(face, b % 2 ? '#c8bca0' : '#e2d8be', x + 1, by, 8, 1); R(face, '#e2d8be', x, by - 1, 1, 2); R(face, '#e2d8be', x + 9, by - 1, 1, 2); }
          if (rng.chance(0.4)) { R(face, '#e2d8be', x + 3, y + 2, 4, 2); R(face, '#2c2432', x + 4, y + 3, 1, 1); }
        }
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
  // the chapel: a worn red runner up the nave to a dais of pale flags in the crossing, where the altar stands
  paintChapel(A, q, g, R, rng) {
    const a = q.altar, C = q.cross, cx = Math.round((C.nx0 + C.nx1) / 2);
    const dx0 = a.x - 44, dy0 = a.y - 40, dx1 = a.x + 44, dy1 = a.y + 18;
    R(g, 'rgba(210,200,186,0.16)', dx0, dy0, dx1 - dx0, dy1 - dy0);
    R(g, 'rgba(230,222,210,0.45)', dx0, dy0, dx1 - dx0, 1); R(g, 'rgba(230,222,210,0.3)', dx0, dy0, 1, dy1 - dy0);
    R(g, 'rgba(14,10,20,0.55)', dx0, dy1, dx1 - dx0, 2); R(g, 'rgba(14,10,20,0.4)', dx1, dy0, 1, dy1 - dy0 + 2);
    for (let x = dx0 + 22; x < dx1; x += 22) R(g, 'rgba(20,16,26,0.35)', x, dy0 + 1, 1, dy1 - dy0 - 1);
    // the runner
    const ry0 = dy1 + 4, ry1 = q.y1 - 6;
    R(g, '#2a1418', cx - 11, ry0, 22, ry1 - ry0); R(g, '#45181a', cx - 10, ry0, 20, ry1 - ry0); R(g, '#5a2220', cx - 8, ry0, 16, ry1 - ry0);
    R(g, '#7a6236', cx - 9, ry0, 1, ry1 - ry0); R(g, '#7a6236', cx + 8, ry0, 1, ry1 - ry0);
    for (let y = ry0 + 10; y < ry1 - 6; y += 18) { R(g, '#7a6236', cx - 2, y, 4, 1); R(g, '#7a6236', cx - 1, y - 1, 2, 3); }
    for (let y = ry0; y < ry1; y += rng.int(14, 30)) R(g, 'rgba(30,24,30,0.35)', cx - 7 + rng.int(0, 8), y, rng.int(3, 7), rng.int(2, 4));       // worn through
    for (let x = cx - 10; x < cx + 10; x += 2) R(g, '#5a2220', x, ry0 - 2, 1, 2);
  },
  // the shop: a rug before the stall; shelves of jars on the back of the recess, a lantern hung in it
  paintShop(A, q, g, face, R, rng) {
    const N = q.nook, west = N.side === 'W', fx = west ? N.x1 + 4 : N.x0 - 64, ry0 = N.y0 + 44, ry1 = N.y1 + 14;
    R(g, '#2a1416', fx, ry0, 60, ry1 - ry0); R(g, '#6a2a1e', fx + 1, ry0 + 1, 58, ry1 - ry0 - 2); R(g, '#8a4a26', fx + 3, ry0 + 3, 54, ry1 - ry0 - 6); R(g, '#5a1e1a', fx + 5, ry0 + 5, 50, ry1 - ry0 - 10);
    for (let y = ry0 + 10; y < ry1 - 10; y += 12) { R(g, '#a8763a', fx + 28, y, 4, 1); R(g, '#a8763a', fx + 29, y - 1, 2, 3); }
    for (let x = fx + 2; x < fx + 58; x += 3) { R(g, '#b48a52', x, ry0 - 2, 1, 2); R(g, '#b48a52', x, ry1, 1, 2); }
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
    this.list = []; this.water = []; if (!F || !F.rooms) return;
    const put = (s, x, y, foot, o = {}) => { if (!s) return; const it = Object.assign({ s, x: Math.round(x), y: Math.round(y) }, o); this.list.push(it); if (foot) A.blockRect(foot[0], foot[1], foot[2], foot[3], 2); return it; };
    for (const q of F.rooms) {
      if (q.kind === 'crypt') { this.water.push(q.water); for (const c of q.sarcs || []) put(this.sarc(c.lid, true), c.x + 11, c.y + 45, [c.x, c.y + 14, c.x + c.w, c.y + 44]); }
      if (q.kind === 'chapel') {
        const a = q.altar; put(this.altar(), a.x, a.y + 8, [a.x - 22, a.y - 8, a.x + 22, a.y + 8], { candles: [[a.x - 19, a.y - 33], [a.x + 18, a.y - 33]] });
        for (const [dx, dy] of [[-50, -30], [50, -30], [-50, 14], [50, 14]]) { const x = a.x + dx, y = a.y + dy; put(this.stand(), x, y, [x - 3, y - 2, x + 4, y + 1], { candles: [[x - 1, y - 33]] }); A.lights.push({ x, y: y - 30, r: 54, ph: (x + y) % 6 }); }
        for (const p of q.pews || []) put(this.pew(p.w), p.x, p.y + 6, [p.x, p.y - 4, p.x + p.w + 1, p.y + 5]);
      }
      if (q.kind === 'shop') {
        const c = q.shop.counter, N = q.nook, h = c.y1 - c.y0;
        put(this.counter(h), (c.x0 + c.x1) / 2, c.y1 + 11, [c.x0 - 1, c.y0, c.x1 + 1, c.y1 + 2]);
        A.lights.push({ x: Math.round((N.x0 + N.x1) / 2), y: N.y0 + 14, r: 90, ph: 1 }); A.lights.push({ x: Math.round(q.cx), y: q.y0 + 120, r: 110, ph: 3 });
      }
    }
  },
  items(G, c, list) {
    for (const it of this.list) {
      if (!TrapArt.onCam(it.x, it.y, 60)) continue;
      list.push([it.y - 0.5, () => {
        c.drawImage(it.s.cv, it.x - it.s.ax, it.y - it.s.ay);
        for (const [x, y] of it.candles || []) { const f = Math.floor(G.time * 9 + x) % 3; c.fillStyle = '#ffb040'; c.fillRect(x, y - 3 - (f === 1 ? 1 : 0), 2, 3 + (f === 1 ? 1 : 0)); c.fillStyle = '#fff2c0'; c.fillRect(x, y - 2, 1, 2); }
      }]);
    }
  },
  // the water: he wades (slower), a ring spreads from each step, a splash from a roll
  wet(x, y) { return (this.water || []).some(w => x >= w[0] && x < w[2] && y >= w[1] && y < w[3]); },
  update(G, dt) {
    if (!this.water || !this.water.length) return;
    const P = G.player;
    for (const b of [P].concat(G.enemies)) {
      if (b.dead || b.z > 2 || !this.wet(b.x, b.y) || !TrapArt.onCam(b.x, b.y)) continue;
      const sp = Math.hypot(b.vx || 0, b.vy || 0); b._wade = (b._wade || 0) - dt * Math.min(2, sp / 50);
      if (sp > 20 && b._wade <= 0) { b._wade = 0.32; FX.ring(b.x, b.y + 1, 2, 9 + (b.r || 6) * 0.4, 0.55, '#5c8486'); if (b === P) Audio2.play('step', 0.25); }
      if (b === P && P.state === 'roll' && !P._splash) { P._splash = true; FX.ring(P.x, P.y, 3, 16, 0.5, '#7aa2a2'); for (let k = 0; k < 6; k++) FX.dust.push({ x: P.x + rr(-5, 5), y: P.y, z: 2, vx: rr(-30, 30), vy: rr(-10, 10), vz: rr(40, 90), r: rr(0.8, 1.6), life: 0.45, max: 0.45, col: '#8ab4b4' }); Audio2.play('splat', 0.35); }
      if (b === P && P.state !== 'roll') P._splash = false;
    }
  },
};
if (typeof Knight !== 'undefined' && Knight.prototype.runSpeed) {
  const rs = Knight.prototype.runSpeed;
  Knight.prototype.runSpeed = function () { const v = rs.apply(this, arguments); return Furnish.wet(this.x, this.y) ? v * 0.8 : v; };
}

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
        if (st === 1) { this.cracked = 0.45; Audio2.play('rock', 0.8); }
        if (st === 2) { this.cracked = 0.75; Audio2.play('rock', 0.65); this.chipOff(G); }
        if (st === 3) { this.cracked = 1; this.sag = 1; Audio2.play('rumble', 1.1); Audio2.play('rock', 0.5); Cam.kick(Math.PI / 2, 2); this.chipOff(G); }
      }
      if (see && rnd() < dt * [0, 10, 22, 60][st]) this.grain(st < 3 ? mx + 3 + rr(-3, 3) : rr(m.x0 + 4, m.x1 - 4));
      if (see && st === 3 && rnd() < dt * 5) for (let k = 0; k < 4; k++) this.grain(rr(m.x0 + 6, m.x1 - 6));
    }
    // ---- it breaks: the way shut, the blast shoves him back the way he came
    if (t >= B && !this.blocked) {
      this.blocked = true; this.sag = 2; G.arena.blockRect(m.x0, plane - 66, m.x1, plane + 13, 4); G.navs = {};
      Cam.shake(1.3); Cam.kick(Math.PI / 2 * this.from, 7); G.hitstop = Math.max(G.hitstop, 6); Audio2.play('caveIn', 1); Audio2.play('slam'); Audio2.play('hitHeavy');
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
// A vault walled up: the passage into it is filled with stone and looks like the rest of the side wall, but for the cracks
// across its capstones, a stone or two fallen at its foot and now and then a grain of grit. Three blows (or a roll into it)
// bring it down: each knocks chips and dust off it and opens the cracks further; the third drops it in a tumble of blocks
// and dust, and the way is open. The fill is drawn the way the painter would have drawn the wall had the passage never been
// cut (capstones within reach of open floor, ink beyond, black rock beyond that), only where that differs from what is
// painted, in 16 px rows sorted with the other wall tops.
// list: [{ x0, x1 (the passage between the two rooms), y (its floor line), s (1: the vault lies east of the host), room, host }]
const Crumble = {
  V: 5,
  init(G, list) {
    this.G = G; this.list = (list || []).map(o => Object.assign({ hits: 0, cd: 0, broken: false, t: 0, debris: [], spr: null }, o));
    for (const c of this.list) { this.block(G, c, true); c.spr = this.fill(G, c); c.hm = c.s > 0 ? c.x0 : c.x1; }
  },
  block(G, c, on) {
    const A = G.arena, M = A.mask, w = A.w;
    for (let y = c.y - 96; y < c.y; y++) for (let x = c.x0; x < c.x1; x++) { const i = y * w + x; if (on) { if (!M[i]) M[i] = this.V; } else if (M[i] === this.V) M[i] = 0; }
    G.navs = {};
  },
  // the wall as it would have been painted: { cv, x, y }
  fill(G, c) {
    const A = G.arena, dun = A.dun, D = Pack.dungeon, J = D.json, dep = J.wall_top.depth, pad = dep + 4;
    const rx = c.x0 - 24, ry = c.y - 96 - 24, rw = c.x1 - c.x0 + 48, rh = 96 + 48, ex = rx - pad, ey = ry - pad, ew = rw + pad * 2, eh = rh + pad * 2;
    if (!Crumble.TP) { const cv = makeCanvas(D.top.width, D.top.height), x = cv.getContext('2d'); x.drawImage(D.top, 0, 0); Crumble.TP = { d: x.getImageData(0, 0, D.top.width, D.top.height).data, w: D.top.width, h: D.top.height }; }
    const TP = Crumble.TP, blkS = (x, y) => dun.solid(((x / 16) | 0) * 16 + 8, ((y / 16) | 0) * 16 + 8);
    const real = new Uint8Array(ew * eh), now = new Uint8Array(ew * eh);
    for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) { const x = ex + i, y = ey + j, s = x < 0 || y < 0 || x >= A.w || y >= A.h || blkS(x, y) ? 1 : 0; real[j * ew + i] = s; now[j * ew + i] = s || (x >= c.x0 && x < c.x1 && y >= c.y - 96 && y < c.y) ? 1 : 0; }
    const dist = S => {
      const d = new Uint16Array(ew * eh); for (let k = 0; k < d.length; k++) d[k] = S[k] ? 999 : 0;
      for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) { const k = j * ew + i; if (!d[k]) continue; let v = d[k]; if (i > 0) v = Math.min(v, d[k - 1] + 1); if (j > 0) v = Math.min(v, d[k - ew] + 1); d[k] = v; }
      for (let j = eh - 1; j >= 0; j--) for (let i = ew - 1; i >= 0; i--) { const k = j * ew + i; if (!d[k]) continue; let v = d[k]; if (i < ew - 1) v = Math.min(v, d[k + 1] + 1); if (j < eh - 1) v = Math.min(v, d[k + ew] + 1); d[k] = v; }
      return d;
    };
    const dR = dist(real), dN = dist(now), cv = makeCanvas(rw, rh), g = cv.getContext('2d'), im = g.createImageData(rw, rh);
    const rim = J.wall_top.rim, ink = J.wall_top.ink, vd = J.wall_top.void, S = (i, j) => i < 0 || j < 0 || i >= ew || j >= eh || now[j * ew + i];
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
      const I = i + pad, Jj = j + pad, k = Jj * ew + I; if (!now[k]) continue;
      const cap = v => v > dep + 1 ? 2 : v > dep ? 1 : 0;
      if (real[k] && cap(dR[k]) === cap(dN[k]) && cap(dN[k]) === 2) continue;
      if (real[k] && dR[k] === dN[k]) continue;                                                   // (unchanged: leave what is painted, moss and all)
      const x = rx + i, y = ry + j, d = dN[k]; let col;
      if (d > dep + 1) col = vd; else if (d > dep) col = ink;
      else {
        const t = ((y % TP.h) * TP.w + (x % TP.w)) * 4; col = [TP.d[t], TP.d[t + 1], TP.d[t + 2]];
        if (!S(I, Jj + 1)) col = rim[0]; else if (!S(I, Jj - 1) || !S(I - 1, Jj) || !S(I + 1, Jj)) col = ink; else if (d === dep) col = [col[0] * 0.72, col[1] * 0.72, col[2] * 0.76];
      }
      const o = (j * rw + i) * 4; im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { cv, x: rx, y: ry, dep };
  },
  // a blow: does it reach the wall's face on the host's side?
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
    Cam.shake(0.25); Cam.kick(c.s > 0 ? 0 : Math.PI, 2); G.hitstop = Math.max(G.hitstop, 4);
    FX.spark(x, y - 10, c.s > 0 ? Math.PI : 0, 6, 120, '#c8c0b8'); for (let k = 0; k < 4; k++) FX.dust.push({ x: x - c.s * rr(2, 8), y: y + rr(-14, 14), z: rr(8, 30), vx: -c.s * rr(10, 30), vy: rr(-4, 4), vz: rr(-10, 10), r: rr(2, 3.5), life: 0.8, max: 0.8, col: '#8a8490' });
    for (let k = 0; k < 2 + c.hits; k++) c.debris.push(this.stone(c, rr(2, 3)));
    Audio2.play('rock', 0.9); Audio2.play('hit', 0.5);
    if (c.hits >= 3) this.collapse(G, c);
  },
  stone(c, s) { return { x: c.hm + c.s * rr(0, 10), y: c.y - rr(4, 44), z: rr(10, 40), vx: -c.s * rr(20, 80), vy: rr(-14, 20), vz: rr(20, 80), s: Math.round(s), w: Math.round(s + rr(0, 2)), shade: rr(0.75, 1.05), rest: false }; },
  collapse(G, c) {
    c.broken = true; c.t = 0; this.block(G, c, false);
    Cam.shake(0.7); Audio2.play('caveIn', 0.7); Audio2.play('slam', 0.8);
    for (let k = 0; k < 11; k++) { const d = this.stone(c, rr(2, 6)); d.vx *= 0.6; c.debris.push(d); }
    for (let k = 0; k < 14; k++) FX.dust.push({ x: c.hm + c.s * rr(-10, 30), y: c.y - rr(2, 46), z: rr(0, 20), vx: -c.s * rr(10, 50), vy: rr(-6, 10), vz: rr(0, 12), r: rr(3, 6), life: rr(1.2, 2.2), max: 2.2, col: rnd() < 0.5 ? '#8a8490' : '#6e6874' });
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
      if (!c.broken && TrapArt.onCam(c.hm, c.y) && rnd() < dt * 0.6) FX.dust.push({ x: c.hm - c.s * 2, y: c.y - rr(6, 40), z: rr(20, 40), vx: 0, vy: 0, vz: -26, r: 1, life: 0.8, max: 0.8, col: '#8a8490' });
      for (const d of c.debris) {
        if (d.rest) continue;
        d.vz -= 700 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        if (c.s > 0 ? d.x > c.x0 + 40 : d.x < c.x1 - 40) d.vx = -Math.abs(d.vx) * c.s;
        if (d.y > c.y - 2) { d.y = c.y - 2; d.vy = -Math.abs(d.vy) * 0.3; } if (d.y < c.y - 46) { d.y = c.y - 46; d.vy = Math.abs(d.vy) * 0.3; }
        if (d.z <= 0) { d.z = 0; if (d.vz < -50) { d.vz = -d.vz * 0.3; d.vx *= 0.5; d.vy *= 0.5; } else { d.vz = d.vx = d.vy = 0; d.rest = true; } }
      }
    }
  },
  ground(G, c) {
    for (const q of this.list) {
      if (!TrapArt.onCam(q.hm, q.y, 80)) continue;
      // a few stones fallen at its foot, and its cracks' grit on the flags
      if (!q.broken) { const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
        for (const [dx, dy, w] of [[-4, -6, 3], [-8, -22, 2], [-3, -31, 4], [-11, -12, 2]]) { const x = q.hm + q.s * dx - (q.s < 0 ? w : 0); R('rgb(34,28,40)', x, q.y + dy + 2, w + 1, 1); R('rgb(150,144,146)', x, q.y + dy, w, 2); R('rgb(100,95,102)', x, q.y + dy + 1, w, 1); } }
      for (const d of q.debris) if (d.z < 20) { c.fillStyle = `rgba(8,6,12,${(0.35 * (1 - d.z / 20)).toFixed(2)})`; c.fillRect(Math.round(d.x - d.w / 2), Math.round(d.y), d.w + 1, 1); }
    }
  },
  items(G, c, list) {
    for (const q of this.list) {
      if (!TrapArt.onCam(q.hm, q.y, 120)) continue;
      if (!q.broken || q.t < 0.12) {
        const F = q.spr;
        for (let y = Math.floor(F.y / 2) * 2; y < F.y + F.cv.height; y += 2) {            // (2 px rows, as the wall tops are sorted)
          const a = Math.max(y, F.y), b = Math.min(y + 2, F.y + F.cv.height); if (b <= a) continue;
          list.push([y + 1.52, () => { c.drawImage(F.cv, 0, a - F.y, F.cv.width, b - a, F.x, a, F.cv.width, b - a); }]);
        }
        // the cracks across its capstones, opening with each blow
        list.push([q.y - 0.4, () => this.cracks(c, q)]);
      }
      for (const d of q.debris) list.push([d.y + 0.2, () => {
        const x = Math.round(d.x - d.w / 2), y = Math.round(d.y - d.z) - d.s, v = d.shade;
        c.fillStyle = 'rgb(34,28,40)'; c.fillRect(x + 1, y + d.s, d.w, 1); c.fillRect(x + d.w, y + 1, 1, d.s);
        c.fillStyle = `rgb(${Math.round(160 * v)},${Math.round(154 * v)},${Math.round(155 * v)})`; c.fillRect(x, y, d.w, Math.max(1, d.s - 1));
        if (d.s > 1) { c.fillStyle = `rgb(${Math.round(104 * v)},${Math.round(99 * v)},${Math.round(106 * v)})`; c.fillRect(x, y + d.s - 1, d.w, 1); }
      }]);
    }
  },
  cracks(c, q) {
    const dep = q.spr.dep, R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); }, s = q.s, k = q.hits;
    const X = i => s > 0 ? q.hm + i : q.hm - 1 - i;                    // i: pixels into the wall top from its edge on the host's side
    const INK = TrapArt.INK, LIP = 'rgb(206,200,192)', VOID = 'rgb(7,6,10)';
    // a stone of the capstones pushed out toward the room, its shadow under it
    const py = q.y - 64; R('rgba(8,6,12,0.45)', s > 0 ? X(-3) : X(-1), py + 2, 3, 12); R(INK, s > 0 ? X(-2) : X(9), py - 1, 12, 13);
    R('rgb(150,144,147)', s > 0 ? X(-1) : X(8), py, 10, 4); R('rgb(108,103,109)', s > 0 ? X(-1) : X(8), py + 4, 10, 7); R(LIP, s > 0 ? X(-1) : X(8), py, 10, 1);
    // cracks running across the band, two pixels wide where they open, a pale lip on the lit side; each blow opens them further
    const runs = [[q.y - 90, [0, 1, 1, 0, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1]], [q.y - 44, [0, -1, 0, 1, 1, 0, -1, -1, 0, 1, 0, 1, 1, 0]], [q.y - 22, [1, 0, 0, -1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 0]], [q.y - 74, [0, 1, 0, 0, -1, -1, 0, 1, 0, 1, 0, 0, -1, 0]]];
    runs.forEach(([y0, d], n) => {
      if (n === 3 && k < 1) return;
      let y = y0; const len = n === 3 ? Math.min(dep, 6 + k * 3) : dep + 1;
      for (let i = 0; i < len; i++) { const w = i < len - 3 && (k >= 1 || i % 2) ? 2 : 1; R(INK, X(i), y, 1, w); if (i % 2 === 0) R(LIP, X(i), y - 1, 1, 1); y += d[i % d.length]; }
      if (k >= 2) { const yy = y0 + 1; R(VOID, s > 0 ? X(2) : X(5), yy, 4, 3); R(INK, s > 0 ? X(2) : X(5), yy + 3, 4, 1); }
    });
    // its joint with the wall either side: a dark seam down the edge it is set into
    R('rgba(20,16,26,0.55)', X(0), q.y - 94, 1, 92);
    if (k >= 1) for (let y = q.y - 92; y < q.y - 2; y += 11) R(INK, X(1 + (y % 3)), y, 2, 1);
  },
};

// ------------------------------------------------------------------ THE SHRINE
// A low stone altar against the far wall of a small room off the way, a basin of still water in its top and a candle at each
// end. The water heals him once, all the way: it flares, the candles gutter, and it is dark and dry after.
// list: [{ x, y (the altar's foot), room }]
const Shrines = {
  init(G, list) {
    this.list = (list || []).map(o => Object.assign({ used: false, t: 0, ph: rr(0, 6) }, o));
    for (const s of this.list) { G.arena.blockRect(s.x - 15, s.y - 12, s.x + 15, s.y + 1, 2); s.light = { x: s.x, y: s.y - 46, r: 58, ph: s.ph, shrine: true }; G.arena.lights.push(s.light); }
  },
  update(G, dt) {
    const P = G.player;
    for (const s of this.list) {
      if (s.used) { s.t += dt; if (s.light && s.t > 0.8) { const L = G.arena.lights, i = L.indexOf(s.light); if (i >= 0) L.splice(i, 1); s.light = null; } continue; }
      if (P.alive && P.hp < P.maxHp && Math.abs(P.x - s.x) < 30 && P.y > s.y - 2 && P.y < s.y + 20) {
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
    const lit = !s.used || s.t < 0.6, k = s.used ? clamp(1 - s.t / 0.6, 0, 1) : 1;
    R(I, x - 8, y - 24, 16, 3); R(lit ? 'rgb(52,78,112)' : 'rgb(30,28,36)', x - 7, y - 23, 14, 2);                                                  // the basin
    if (lit) { R('rgb(120,170,220)', x - 5, y - 23, 4, 1); if (Math.floor(t * 1.5 + s.ph) % 3 === 0) R('rgb(200,230,255)', x + 2, y - 23, 1, 1); }
    for (const cx of [x - 11, x + 9]) {                                                                                                           // the candles
      R(I, cx - 1, y - 30, 4, 6); R('rgb(206,196,170)', cx, y - 29, 2, 5); R('rgb(150,140,120)', cx + 1, y - 29, 1, 5);
      if (lit) { const f = Math.floor(t * 8 + cx) % 3; R('rgb(255,200,110)', cx, y - 32 - (f === 0 ? 1 : 0), 2, 2); if (k > 0.5) R('rgb(255,246,210)', cx, y - 31, 1, 1); }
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
