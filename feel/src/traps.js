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
  update(G, dt) {
    const A = G.arena, P = G.player; if (!A.pitM) return;
    if (!this.pf) {
      const air = P.state === 'roll' && !P.sliding;
      if (!air && !A.pitNear(P.x, P.y, 6)) { this.safe.x = P.x; this.safe.y = P.y; }
      if (!air && this.deep(A, P.x, P.y, 2)) {
        this.pf = { t: 0, x: P.x, y: P.y, done: false }; this.falls++; G.dl.falling = true; P.vx = P.vy = 0; P.state = 'move';
        Audio2.play('roll'); FX.puff(P.x, P.y, 5, 22, null, '#8a8490');
      }
    } else {
      const f = this.pf; f.t += dt; P.x = f.x; P.y = f.y; P.z = -360 * f.t * f.t - 20 * f.t;
      if (f.t > 0.62 && !f.thud) { f.thud = true; Audio2.play('hit', 0.6); Cam.shake(0.3); }
      if (f.t > 0.95) {
        // back on the edge he left, the worse for it
        const a = Math.atan2(this.safe.y - f.y, this.safe.x - f.x);
        P.x = this.safe.x; P.y = this.safe.y; P.z = 0; P._px = P.x; P._py = P.y; this.pf = null; G.dl.falling = false;
        P.iframes = 0; if (P.hurt(G, 12, a)) { P.iframes = 1.2; } P.vx = P.vy = 0;
        FX.puff(P.x, P.y, 6, 24); FX.ring(P.x, P.y, 2, 14, 0.3, '#b8b0a0');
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

// ------------------------------------------------------------------ THE COLLAPSE
// The short stairway: its mouth has a lintel across it, already cracked. As the knight makes for it dust runs from the crack,
// the roof groans, and then it comes down: dressed blocks drop out of the dark one after another, land, knock and settle
// into a heap that chokes the mouth between its two walls (each block its own piece, sorted with everything else, so the
// knight, the walls and the lintel hide it and are hidden by it as they should be). The dust hangs, then clears.
// m: { x0, x1, top (the wall's edge over the mouth), y (the floor line the wall stands on) }
const Rockfall = {
  init(G, m) {
    this.m = m; this.blocks = []; this.dust = []; this.t = -1; this.cracked = 0; this.blocked = false; this.settled = false;
    // the heap, planned before it falls: big blocks first and deepest in, each resting on what is already under it
    const plane = m.y, w0 = m.x0, w1 = m.x1, top = [], N = 38;
    for (let k = 0; k < N; k++) {
      const stair = k >= 32, cls = k < 10 ? 0 : k < 22 ? 1 : k < 32 ? 2 : (k % 2 ? 1 : 2);
      const w = Math.round([rr(18, 25), rr(11, 16), rr(6, 9)][cls]), d = Math.round([rr(9, 12), rr(6, 8), rr(4, 5)][cls]), h = Math.round([rr(11, 15), rr(7, 10), rr(4, 6)][cls]);
      let best = null;
      for (let q = 0; q < 24; q++) {
        const spill = !stair && cls > 0 && rnd() < (cls === 2 ? 0.4 : 0.2);
        const y = Math.round(stair ? plane - rr(60, 116) : spill ? plane + d + rr(0, 5) : plane - rr(0, 1) * rr(0, 40)), x = Math.round(spill ? rr(w0 - 2, w1 + 2) : rr(w0 + w / 2 + 1, w1 - w / 2 - 1));
        let z = 0; for (const b of top) if (Math.min(b.x + b.w / 2, x + w / 2) - Math.max(b.x - b.w / 2, x - w / 2) > 2 && Math.min(b.y, y) - Math.max(b.y - b.d, y - d) > 1) z = Math.max(z, b.rz + b.h);
        const cap = spill ? 0 : stair ? 8 : 45 - (plane - y) * 0.5;                 // the heap stands highest in the mouth, under the lintel
        if (z + h > cap && q < 23) continue;
        const sc = z + Math.abs(x - (w0 + w1) / 2) * 0.06 + (cls === 0 && z > 0 ? 8 : 0);
        if (!best || sc < best.sc) best = { x, y, z, sc };
      }
      const b = { x: best.x, y: best.y, w, d, h, rz: best.z, z: 170 + rr(0, 90) + k * 2, vz: 0, t0: 0.72 + (stair ? rr(0.1, 0.9) : k * 0.042 + rr(0, 0.05)), landed: false, rest: false, spr: null,
        shade: clamp(0.8 + (best.y - (plane - 50)) / 60 * 0.24 + rr(-0.05, 0.05), 0.66, 1.06), chip: rnd() < 0.4 ? (rnd() < 0.5 ? 1 : 2) : 0, crack: rnd() < 0.3, tilt: cls === 0 ? 0 : Math.round(rr(-1.4, 1.4)) };
      top.push(b); this.blocks.push(b);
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
  start(G) { this.t = 0; Audio2.play('bossRoar', 0.5); },
  update(G, dt) {
    const m = this.m, plane = m.y, mx = (m.x0 + m.x1) / 2, P = G.player;
    for (const d of this.dust) { d.life -= dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; const f = Math.pow(0.12, dt); d.vx *= f; d.vy *= f; d.vz *= Math.pow(0.3, dt); }
    this.dust = this.dust.filter(d => d.life > 0);
    if (this.t < 0) {                               // before: now and then a thread of dust from the crack
      if (TrapArt.onCam(mx, plane) && rnd() < dt * 1.2) FX.dust.push({ x: mx + 3 + rr(-2, 2), y: plane - 2, z: 36, vx: 0, vy: 0, vz: -22, r: 1.2, life: 0.9, max: 0.9, col: '#8a8490' });
      return;
    }
    if (this.settled) return;
    this.t += dt; const t = this.t;
    if (t < 2.3) Cam.shake(t < 0.7 ? 0.1 + t * 0.3 : 0.16);
    // the warning: dust and grit pour from the lintel, the crack runs across it
    if (t < 0.9 && G.frame % 2 === 0) { const x = rr(m.x0 + 4, m.x1 - 4); FX.dust.push({ x, y: plane - rr(0, 6), z: 38, vx: rr(-4, 4), vy: 0, vz: -rr(40, 90), r: rr(1, 1.8), life: 0.5, max: 0.5, col: '#9a94a0' }); }
    if (t < 0.9 && G.frame % 5 === 0) this.grit(rr(m.x0 + 6, m.x1 - 6), plane - rr(2, 20));
    this.cracked = Math.max(this.cracked, clamp(t / 0.6, 0, 1));
    if (t >= 0.66 && !this.blocked) {
      this.blocked = true; G.arena.blockRect(m.x0, plane - 66, m.x1, plane + 13, 4); G.navs = {};
      Cam.shake(1); Cam.kick(Math.PI / 2, 6); G.hitstop = Math.max(G.hitstop, 5); Audio2.play('slam'); Audio2.play('hitHeavy');
      if (P.x > m.x0 - 8 && P.x < m.x1 + 8 && P.y > plane - 70 && P.y < plane + 18) { const up = P.y < plane - 28; P.y = up ? plane - 74 : plane + 22; P.hurt(G, 8, up ? -Math.PI / 2 : Math.PI / 2); }      // caught under it: thrown clear, to whichever side he was nearer
      for (const e of G.enemies) if (!e.dead && e.x > m.x0 - 6 && e.x < m.x1 + 6 && e.y > plane - 70 && e.y < plane + 10) { if (e.boss) e.y = plane + 14; else e.hurt(G, { dmg: 999, kb: 60, heavy: true, death: 'crush', weapon: 'rockfall' }, Math.PI / 2, Math.PI / 2); }
    }
    let all = true, n = 0;
    for (const b of this.blocks) {
      if (t < b.t0) { all = false; continue; }
      if (b.rest) continue; all = false;
      b.vz -= 900 * dt; b.z += b.vz * dt;
      if (b.z <= b.rz) {
        b.z = b.rz;
        if (-b.vz > 70) {
          const hard = -b.vz > 260; b.vz = -b.vz * (hard ? 0.26 : 0.2); b.z += 0.01;
          if (!b.landed) {
            b.landed = true; const big = b.w > 15;
            Cam.shake(big ? 0.5 : 0.2); if (n++ < 2) Audio2.play(big ? 'slam' : 'step', big ? 1.2 : 0.5);
            for (let k = 0; k < (big ? 5 : 2); k++) this.cloud(b.x + rr(-b.w / 2, b.w / 2), b.y + rr(-2, 3), b.rz + rr(0, 6), big ? rr(3.5, 6.5) : rr(2, 3.5), rr(-26, 26), rr(-4, 12), rr(1.4, 2.8));
            if (big) for (let k = 0; k < 2; k++) this.grit(b.x + rr(-8, 8), b.y + rr(-2, 4));
            if (b.rz === 0 && TrapArt.onCam(b.x, b.y)) FX.puff(b.x, b.y, 4, 34, Math.PI / 2, '#8a8490');
          }
        } else { b.vz = 0; b.rest = true; }
      }
    }
    if (t > 0.66 && t < 2.2 && G.frame % 4 === 0) this.cloud(rr(m.x0, m.x1), plane + rr(-30, 8), rr(6, 34), rr(3, 6), rr(-10, 10), rr(0, 10), rr(1.6, 3));
    if (all && t > 1) { this.settled = true; for (let k = 0; k < 6; k++) this.cloud(rr(m.x0 - 6, m.x1 + 6), plane + rr(-10, 12), rr(2, 30), rr(4, 7), rr(-8, 8), rr(2, 8), rr(2.4, 3.6)); }
  },
  cloud(x, y, z, r, vx, vy, life) { this.dust.push({ x, y, z, vx, vy, vz: rr(2, 9), r, life, max: life, col: rnd() < 0.5 ? '#8a8490' : '#6e6874' }); },
  // grit and small stones knocked loose (they bounce on the flags as sparks of pale stone do)
  grit(x, y) { FX.spark(x, y, Math.PI / 2, 2, 90, '#b8b2b0'); },
  ground(G, c) {
    if (!TrapArt.onCam((this.m.x0 + this.m.x1) / 2, this.m.y, 120)) return;
    const m = this.m;
    // the lintel's shade on the floor under it
    c.fillStyle = 'rgba(8,6,12,0.4)'; c.fillRect(m.x0, m.top + 10, m.x1 - m.x0, 3); c.fillStyle = 'rgba(8,6,12,0.2)'; c.fillRect(m.x0, m.top + 13, m.x1 - m.x0, 3);
    for (const b of this.blocks) {
      if (this.t < b.t0 || b.rz > 0) continue;
      const k = clamp(1 - (b.z - b.rz) / 120, 0, 1), inside = b.y - b.d < m.y, x0 = Math.round(b.x - b.w / 2), x1 = x0 + b.w + 3;
      c.fillStyle = `rgba(8,6,12,${(0.5 * k).toFixed(2)})`;
      const a = inside ? Math.max(m.x0, x0) : x0, e = inside ? Math.min(m.x1, x1) : x1; if (e > a) { c.fillRect(a, b.y - 1, e - a, 3); c.fillRect(a + 1, b.y + 2, e - a - 1, 1); }
    }
  },
  items(G, c, list) {
    const m = this.m, plane = m.y; if (!TrapArt.onCam((m.x0 + m.x1) / 2, plane, 260)) return;
    list.push([plane - 0.5, () => this.lintel(c)]);
    if (this.t < 0) return;
    for (const b of this.blocks) {
      if (this.t < b.t0) continue;
      const S = this.sprite(b), inside = b.y - b.d < plane && b.z < 46;
      // in the air above the walls it is in front of everything it crosses; lower, it belongs to the row it will land in
      list.push([b.z > 46 ? Math.max(b.y, plane) + 30 + b.rz * 0.01 : b.y + b.rz * 0.01, () => {
        const x = Math.round(b.x - b.w / 2) - 1, y = Math.round(b.y - b.z) - b.h - b.d - 3;
        if (inside) { c.save(); c.beginPath(); c.rect(m.x0, y - 4, m.x1 - m.x0, S.height + 8); c.clip(); c.drawImage(S, x, y); c.restore(); } else c.drawImage(S, x, y);
      }]);
    }
    for (const d of this.dust) list.push([d.y + 24, () => TrapArt.puff(c, d.x, d.y - d.z, d.r * (1.6 - 0.6 * d.life / d.max), d.col, 0.5 * Math.min(1, d.life / d.max * 1.6))]);
  },
  // the beam over the mouth: capstones on top like the walls either side, the cornice carried across its face, its
  // underside in shade. Cracked before; broken through after, the two halves dropped a little toward the break
  lintel(c) {
    const m = this.m, D = Pack.dungeon, J = D.json, dep = J.wall_top.depth, w = m.x1 - m.x0, k = this.cracked, cx = Math.round(w * 0.56), sag = this.t >= 0.66 ? 2 : 0;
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
    if (sag) {                                     // broken through: both halves hang toward the break, a bite gone from the edge
      half(cx - 12, 12, 1); half(cx, 14, 2); half(cx - 4, 4, 2);
      c.fillStyle = 'rgb(7,6,10)'; c.fillRect(m.x0 + cx - 2, m.top + 7, 4, 5); c.fillRect(m.x0 + cx - 4, m.top + 10, 8, 2);
    }
    // the crack: a jagged dark line from the back edge down across the top and the face, a pale lip beside it
    const n = Math.round((dep + 10) * (0.45 + 0.55 * k)); let x = m.x0 + cx;
    for (let j = 0; j < n; j++) {
      const y = m.top - dep + j + (sag && j > 4 ? 1 : 0);
      c.fillStyle = TrapArt.INK; c.fillRect(x, y, sag ? 2 : 1, 1); if (j % 2 === 0 && j < dep) { c.fillStyle = 'rgb(206,200,192)'; c.fillRect(x + (sag ? 2 : 1), y, 1, 1); }
      x += [0, 1, 0, -1, -1, 0, 1, 1, 0, -1][j % 10];
    }
    if (k > 0.5) { let x2 = m.x0 + cx - 9; for (let j = 0; j < 9; j++) { c.fillStyle = TrapArt.INK; c.fillRect(x2 + j, m.top - 8 + [0, 0, 1, 1, 1, 2, 2, 3, 3][j], 1, 1); } }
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
  const path = [[mx - 50, C.y + 30], ['wait'], [mx - 46, C.y + 12], ['hold', 1.2], [mx + 46, C.y + 12], ['hold', 1.2], [mx, C.y + 30], [mx, C.y - 20], ['hold', 1.0], [mx - 20, C.y + 40]];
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
