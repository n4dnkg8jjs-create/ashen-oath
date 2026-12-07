// FEEL — the two bosses: the black ram (8 directions) and the monolith boss (lash + sludge spit), and their entrance.
'use strict';

// Both bosses fight in three stages, at two thirds and one third of their health. A blow can't carry past a stage line: the
// boss stops there, can't be hurt while it gathers itself (a roar, a shockwave that throws the knight back, lesser things
// called in), and comes back faster with something new.
const Staged = {
  stageFloor() { return this.stage >= 3 ? 0 : this.maxHp * (this.stage === 1 ? 0.66 : 0.33); },
  stagedHurt(G, A, cut, away) {
    if (this.state === 'shift') { FX.spark(this.x, this.y - this.hitZ, away + Math.PI, 5, 160); Audio2.play('clang', 0.8); return false; }
    const fl = this.stageFloor(), B = fl > 0 ? Object.assign({}, A, { dmg: Math.max(1, Math.min(A.dmg, this.hp - fl)) }) : A;
    const killed = Enemy.prototype.hurt.call(this, G, B, cut, away);
    if (!killed && fl > 0 && this.hp <= fl + 0.5) this.beginShift(G);
    return killed;
  },
  summon(G, make, n, d0 = 70, d1 = 120) {
    for (let k = 0; k < n; k++) for (let q = 0; q < 20; q++) {
      const a = rr(0, TAU), d = rr(d0, d1), x = this.x + Math.cos(a) * d, y = this.y + Math.sin(a) * d * 0.8, e = make(x, y, k);
      if (!e) break;
      if (!G.arena.blocked(x, y, e.r + 2)) { G.enemies.push(e); FX.ring(x, y, 2, 18, 0.45, '#a03a50'); FX.puff(x, y, 8, 24, null, '#3a2a44'); break; }
    }
  },
};

// ------------------------------------------------------------------ the hit flash, white-hot
// A boss used to flash a pale grey (a whole silhouette that size in white blooms into a cloud). Now it flashes like the demons,
// but hot rather than white: the first frames the edge of the figure goes white-hot and the body under it a warm glow, then the
// glow cools off the hide in two steps and the hide shows through. The edge is two pixels in from the outline, cached per frame.
const BossFlash = {
  rim(S, col, row) {
    const R = S._rim || (S._rim = {}), key = col + ',' + row; let cv = R[key]; if (cv) return cv;
    const fw = S.fw, fh = S.fh, src = S.frame(col, row), d = src.getContext('2d').getImageData(0, 0, fw, fh).data;
    cv = makeCanvas(fw, fh); const g = cv.getContext('2d'), out = g.createImageData(fw, fh), o = out.data, A = i => d[i * 4 + 3] > 100;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const i = y * fw + x; if (!A(i)) continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, -2], [1, -1], [-1, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= fw || Y >= fh || !A(Y * fw + X)) { edge = true; break; } }
      if (edge) { o[i * 4] = 255; o[i * 4 + 1] = 250; o[i * 4 + 2] = 238; o[i * 4 + 3] = 255; }
    }
    g.putImageData(out, 0, 0); return (R[key] = cv);
  },
  // a single frame's canvas drawn the way Sheet.draw draws a cell (anchor, rotation, squash)
  cell(c, cv, ax, ay, x, y, o, alpha, tintCol) {
    c.globalAlpha = alpha;
    let src = cv;
    if (tintCol) { const k = '_t' + tintCol; src = cv[k] || (cv[k] = silhouetteOf(cv, tintCol)); }
    if (o && (o.rot || (o.sx && o.sx !== 1) || (o.sy && o.sy !== 1))) {
      c.save(); c.translate(Math.round(x), Math.round(y)); if (o.rot) c.rotate(o.rot); c.scale(o.sx || 1, o.sy || 1); c.drawImage(src, -ax, -ay); c.restore();
    } else c.drawImage(src, Math.round(x) - ax, Math.round(y) - ay);
    c.globalAlpha = 1;
  },
  // f: the flash's frames left (4 for a heavy blow, 3 else, counting down each step)
  draw(c, S, col, row, x, y, o, f) {
    if (f <= 0) return;
    const body = S.frame(col, row), rim = this.rim(S, col, row);
    if (f >= 3) { this.cell(c, body, S.ax, S.ay, x, y, o, 0.3, '#ffa860'); this.cell(c, rim, S.ax, S.ay, x, y, o, 1); }
    else if (f === 2) { this.cell(c, body, S.ax, S.ay, x, y, o, 0.2, '#ff7a30'); this.cell(c, rim, S.ax, S.ay, x, y, o, 0.75, '#ffc078'); }
    else this.cell(c, rim, S.ax, S.ay, x, y, o, 0.4, '#ff7a30');
  },
};
function silhouetteOf(cv, col) { const c = makeCanvas(cv.width, cv.height), x = c.getContext('2d'); x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; }

// ------------------------------------------------------------------ what a boss shakes loose
// A stone from the vault: its shadow on the floor and a ring of marks show where it will come down (the ring blinks hot
// just before), it tumbles down, smashes and lies as rubble for a while. dmg 0: only for show (a roar's).
const ROCKC = { ink: '#120e16', d: '#3c3442', m: '#5e5462', l: '#857a86', hi: '#a89ca4' };
class RamRock {
  constructor(x, y, delay = 0, o = {}) {
    this.x = x; this.y = y; this.t = -delay; this.T = o.T || 0.95; this.Z0 = o.z || 170; this.dmg = o.dmg === undefined ? 14 : o.dmg; this.R = o.R || 10;
    this.big = o.big !== undefined ? o.big : rnd() < 0.4; this.shape = (rnd() * 3) | 0; this.state = 'fall'; this.rest = 0; this.ph = rr(0, TAU);
    this.chips = []; this.marked = o.mark !== false;
  }
  get z() { const u = clamp(this.t / this.T, 0, 1); return this.Z0 * (1 - u * u); }
  // its ground part (the shadow, the mark): drawn under everything standing
  under() { const R = this; return { ground: true, update: () => R.state !== 'gone', draw: c => R.drawUnder(c) }; }
  update(dt, G) {
    this.t += dt;
    if (this.state === 'fall' && this.t >= this.T) {
      this.state = 'rest'; const P = G.player, near = Math.hypot(P.x - this.x, P.y - this.y) < 260;
      FX.puff(this.x, this.y, this.big ? 7 : 4, 50, null, '#6e6670'); FX.spark(this.x, this.y - 2, -Math.PI / 2, 4, 140, '#d8ccc0');
      for (let k = 0; k < 4; k++) this.chips.push({ x: this.x + rr(-7, 7), y: this.y + rr(-3, 4), s: rnd() < 0.5 ? 1 : 2 });
      if (near) { Cam.shake(this.big ? 0.16 : 0.1); Audio2.play(this.big ? 'stoneLand' : 'rock', rr(0.9, 1.2)); }
      if (this.dmg > 0 && P.alive && Math.hypot(P.x - this.x, (P.y - this.y) / 0.7) < this.R + P.r) P.hurt(G, this.dmg, Math.atan2(P.y - this.y, P.x - this.x));
      for (const e of G.enemies) if (!e.boss && !e.dead && e.mass < 50 && !e.tentacleEnd && this.dmg > 0 && Math.hypot(e.x - this.x, e.y - this.y) < this.R + e.r) e.hurt(G, { dmg: this.dmg, kb: 90 }, 0, Math.atan2(e.y - this.y, e.x - this.x));
    }
    if (this.state === 'rest') { this.rest += dt; if (this.rest > 5) { this.state = 'gone'; return false; } }
    return true;
  }
  drawUnder(c) {
    if (this.state !== 'fall' || this.t < 0) return;
    const u = clamp(this.t / this.T, 0, 1), x = Math.round(this.x), y = Math.round(this.y);
    // the shadow gathers as it comes down
    const rx = Math.round(2 + (this.big ? 6 : 4) * u), ry = Math.max(1, Math.round(rx * 0.5));
    c.fillStyle = `rgba(8,4,10,${(0.15 + 0.35 * u).toFixed(2)})`;
    for (let j = -ry; j <= ry; j++) { const hw = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.5)) ** 2)); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
    if (!this.marked || this.dmg <= 0) return;
    const R = this.R + 2, n = Math.ceil(R * 4); c.fillStyle = u > 0.72 ? (Game.frame % 6 < 3 ? '#ffe2b0' : '#e8703a') : '#c0482a';
    for (let j = 0; j < n; j++) { if (u < 0.5 && j % 2) continue; const a = j / n * TAU; c.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * 0.6), 1, 1); }
  }
  draw(c) {
    if (this.t < 0) return;
    const x = Math.round(this.x), z = this.state === 'fall' ? this.z : 0, y = Math.round(this.y - z), C = ROCKC, R = (col, a, b, w, h) => { c.fillStyle = col; c.fillRect(x + a, y + b, w, h); };
    if (this.state === 'rest') { const f = clamp((5 - this.rest) / 1, 0, 1); if (f < 1) c.globalAlpha = f; for (const p of this.chips) { c.fillStyle = C.d; c.fillRect(Math.round(p.x), Math.round(p.y), p.s, 1); } }
    // a chunk of masonry, three tones lit from the upper left; it tumbles (its shape flips) as it falls
    const sh = this.state === 'fall' ? (this.shape + Math.floor(this.t * 9)) % 3 : this.shape, b = this.big;
    const w = b ? 9 : 6, h = b ? 7 : 5, ox = -Math.floor(w / 2), oy = -h + 1;
    R(C.ink, ox + 1, oy, w - 2, h); R(C.ink, ox, oy + 1, w, h - 2);
    R(C.m, ox + 1, oy + 1, w - 2, h - 2);
    R(C.d, ox + 1, oy + h - 3, w - 2, 2); R(C.d, ox + w - 2, oy + 1, 1, h - 2);
    R(C.l, ox + 1, oy + 1, w - 3, 1); R(C.l, ox + 1, oy + 1, 1, h - 3);
    if (sh === 1) { R(C.ink, ox + w - 2, oy, 2, 2); R(C.d, ox + 2, oy + 2, 1, 1); }
    else if (sh === 2) { R(C.ink, ox, oy + h - 2, 2, 2); R(C.hi, ox + 2, oy + 1, 1, 1); }
    else { R(C.d, ox + Math.floor(w / 2), oy + 1, 1, h - 3); R(C.hi, ox + 1, oy + 1, 1, 1); }
    c.globalAlpha = 1;
  }
}
const dropRock = (G, x, y, delay, o) => { if (G.arena.solid(x, y)) return; const r = new RamRock(x, y, delay, o); G.hazards.push(r.under(), r); };

// Grit and dust shaken down out of the vault: thin streams that pour for a moment and clumps that burst on the floor, all over
// the view. Drawn over everything (it falls between the camera and the room).
class Grit {
  constructor(G, dur = 1.4, n = 9) {
    this.y = 1e9; this.t = 0; this.dur = dur; this.p = []; this.streams = [];
    for (let k = 0; k < n; k++) this.streams.push({ x: Cam.x + rr(8, W - 8), y: Cam.y + rr(30, H - 10), t0: rr(0, dur * 0.5), t1: rr(dur * 0.5, dur) });
  }
  update(dt, G) {
    this.t += dt;
    for (const s of this.streams) if (this.t > s.t0 && this.t < s.t1) for (let k = 0; k < 2; k++) this.p.push({ x: s.x + rr(-1.5, 1.5), y: s.y + rr(-2, 2), z: s.y - Cam.y + rr(0, 30), vz: -rr(80, 140), c: rnd() < 0.25 });
    if (this.t < this.dur && rnd() < dt * 26) { const x = Cam.x + rr(0, W), y = Cam.y + rr(20, H); this.p.push({ x, y, z: y - Cam.y + rr(10, 40), vz: -rr(40, 90), c: true, big: true }); }
    for (const p of this.p) { p.vz -= 420 * dt; p.z += p.vz * dt; if (p.z <= 0) { p.dead = true; if (p.big) FX.puff(p.x, p.y, 1, 14, null, '#7a6e66'); } }
    this.p = this.p.filter(p => !p.dead);
    return this.t < this.dur || this.p.length > 0;
  }
  draw(c) {
    for (const p of this.p) {
      const x = Math.round(p.x), y = Math.round(p.y - p.z);
      if (p.big) { c.fillStyle = '#2a2228'; c.fillRect(x - 1, y - 1, 3, 3); c.fillStyle = '#7e7270'; c.fillRect(x, y - 1, 1, 1); }
      else { c.fillStyle = p.c ? '#8a7e74' : '#bfb2a2'; c.fillRect(x, y, 1, 2); }
    }
  }
}

// A shock ring along the floor: the ground heaves up in a ring running out from where the ram struck, its leading edge
// ember-hot. Where it passes him he is hit unless he rolls through it (the frames of the roll are safe) or is clear of it.
class ShockRing {
  constructor(x, y, o = {}) {
    this.x = x; this.y = y; this.t = 0; this.v = o.v || 175; this.r0 = o.r0 || 14; this.Rmax = o.R || 150; this.dmg = o.dmg || 14; this.hit = false; this.ground = true;
    this.jag = []; for (let k = 0; k < 64; k++) this.jag.push(rnd() < 0.3 ? 1 : 0);
  }
  get R() { return this.r0 + this.v * this.t; }
  update(dt, G) {
    this.t += dt; const P = G.player, R = this.R;
    if (!this.hit && P.alive && R < this.Rmax && R > this.r0 + 12) {          // (not where it starts: that is the blow's own reach)
      const e = Math.hypot(P.x - this.x, (P.y - this.y) / 0.6);
      if (Math.abs(e - R) < 6 + P.r * 0.5 && P.hurt(G, this.dmg, Math.atan2(P.y - this.y, P.x - this.x))) this.hit = true;
    }
    return R < this.Rmax + 6;
  }
  draw(c) {
    const R = this.R, f = 1 - clamp((R - this.Rmax * 0.75) / (this.Rmax * 0.25), 0, 1), n = Math.ceil(R * 5);
    c.globalAlpha = 0.35 + 0.65 * f;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, j = this.jag[(i * 64 / n) | 0], cx = Math.cos(a), sy = Math.sin(a);
      const X = r => Math.round(this.x + cx * r), Y = r => Math.round(this.y + sy * r * 0.6);
      c.fillStyle = '#4a3c40'; c.fillRect(X(R - 3), Y(R - 3), 1, 1);                       // the heaved earth behind the front
      c.fillStyle = '#8a7268'; c.fillRect(X(R - 2 + j), Y(R - 2 + j), 1, 1);
      c.fillStyle = f > 0.6 ? '#ffb070' : '#e8703a'; c.fillRect(X(R + j), Y(R + j), 1, 1);  // the hot front
      if (j && f > 0.5) { c.fillStyle = '#c8502a'; c.fillRect(X(R + 1), Y(R + 1), 1, 1); }
    }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ THE BLACK RAM
// Per stage: how fast it walks, the rest between blows, how many smashes it chains, the charge's tell and speed, how often it
// leaps and charges, how many stones a wall brings down.
const RAMST = [null,
  { speed: 42, cd: [0.5, 0.95], combo: 0, wind: 0.62, v: 215, leap: [6, 8], charge: [99, 99], rocks: 0, turn: 3 },
  { speed: 52, cd: [0.35, 0.7], combo: 1, wind: 0.52, v: 240, leap: [4.8, 6.6], charge: [3.4, 5.2], rocks: 5, turn: 4 },
  { speed: 62, cd: [0.22, 0.45], combo: 2, wind: 0.42, v: 270, leap: [3.6, 5.2], charge: [2.6, 4], rocks: 7, turn: 5.5, stomp: [6, 8] }];

class Ram extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.boss;
    this.r = 15; this.height = 70; this.hitZ = 34; this.mass = 6; this.hp = this.maxHp = o.hp || 1875; this.maxPoise = this.poise = 90; this.stage = 1; this.chargeCd = 4; this.name = 'THE BLACK RAM';
    this.goreSize = 2.2; this.band = 1.6; this.speed = RAMST[1].speed; this.walkDist = 0; this.cd = 0.8; this.boss = true;
    this.state = o.dummy ? 'idle' : 'roar'; this.t = 0; this.roarCd = 9; this.leapCd = rr(3.5, 5); this.stompCd = 4; this.bounces = 0;
  }
  get S() { return RAMST[this.stage]; }
  interruptible() { return false; }
  hurt(G, A, cut, away) {
    if (this.engaged === false) return false;
    const open = this.state === 'dazed' || this.state === 'land';
    return this.stagedHurt(G, open ? Object.assign({}, A, { dmg: Math.round(A.dmg * (this.state === 'dazed' ? 1.5 : 1.25)) }) : A, cut, away);
  }
  beginShift(G) { this.stage++; this.state = 'shift'; this.t = 0; this.z = 0; this.vz = 0; this.roared = false; this.leapt = false; this.speed = this.S.speed; this.chargeCd = 1.2; this.leapCd = 2.5; this.stompCd = 2.2; G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5); }
  // the sheet's frame for an attack key (the attack has in-betweens: `keys` maps drawn frames to keys)
  keyCol(key) { const an = this.P.anim.attack, K = this.P.json.animations.attack.keys, i = K ? K.indexOf(key) : key; return an.from + Math.max(0, i); }
  // ---- the entrance (BossCine drives it): it kneels, head bowed, until he comes in; then it rises and roars
  slumber() { this.state = 'slumber'; this.t = 0; this.face = Math.PI / 2; this.vx = this.vy = 0; }
  introRise() { this.state = 'rise'; this.t = 0; Audio2.play('growl', 0.45); Audio2.play('bossRise', 0.8); }
  introRoar() { this.state = 'iroar'; this.t = 0; this.roared = false; }
  introFinish() { if (this.state === 'slumber' || this.state === 'rise' || this.state === 'iroar') { this.state = 'idle'; this.t = 0; } }
  engage() { this.engaged = true; this.dummy = false; this.asleep = false; this.state = 'chase'; this.t = 0; this.cd = 0.7; this.roarCd = rr(7, 10); this.leapCd = rr(2.5, 4); }
  introTick(dt, G) {
    const A = this.P.anim, rise = A.rise;
    if (this.state !== 'rise' && this.state !== 'iroar') this.state = 'slumber';
    this.fric(dt, 0.001);
    if (this.state === 'slumber') {
      this.face = Math.PI / 2; this.col = rise ? rise.from + (Math.sin(this.animT * 1.6) > 0.6 ? 1 : 0) : this.keyCol(0);
      if (rnd() < dt * 0.8) FX.ember(this.x + rr(-6, 6), this.y - rr(30, 40), 1, 6);
    } else if (this.state === 'rise') {
      const t0 = rise ? rise.starts[2] : 0, T = rise ? rise.total : 0.9; this.col = rise ? rise.col(Math.min(t0 + this.t, T - 0.01)) : (this.t < 0.45 ? this.keyCol(0) : this.keyCol(7));
      if (G.frame % 4 === 0) FX.puff(this.x + rr(-16, 16), this.y + rr(-2, 3), 1, 16, null, '#5a4c4a');
      if (this.t > 0.15 && !this.eyeLit) { this.eyeLit = true; const hp = this.headPoint(); if (hp) { FX.glint(hp.x - 3, hp.y + 2, 3, 0.4, 'eye'); FX.glint(hp.x + 3, hp.y + 2, 3, 0.4, 'eye'); Light.flash(hp.x, hp.y, 40, '255,120,40', 0.4); } }
      Cam.shake(0.03);
    } else {                                                 // the roar that shakes the vault: grit pours, stones come down round it
      const an = A.roar, RK = this.P.json.animations.roar.keys, i = RK ? RK[an.index(Math.min(this.t, an.total - 0.01))] : an.index(this.t); this.col = an.col(Math.min(this.t, an.total - 0.01));
      if (i >= 3 && !this.roared) {
        this.roared = true; Cam.shake(0.85); Audio2.play('bossRoar'); Audio2.play('caveIn', 0.7); FX.punch = 1;
        FX.ring(this.x, this.y - 30, 6, 120, 0.6, '#8a7a9a'); FX.ring(this.x, this.y, 10, 160, 0.8, '#ffb070'); Light.flash(this.x, this.y - 40, 150, '255,140,80', 0.45);
        G.hazards.push(new Grit(G, 1.8, 11));
        for (let k = 0; k < 7; k++) { const a = rr(0, TAU), d = rr(40, 150); dropRock(G, this.x + Math.cos(a) * d, this.y + Math.sin(a) * d * 0.7, rr(0.1, 1.1), { dmg: 0, mark: false }); }
        for (let k = 0; k < 18; k++) FX.puff(this.x + rr(-20, 20), this.y + rr(-4, 4), 1, rr(30, 70), null, '#6a5a54');
      }
    }
    this.row = rowOf(this.face);
  }
  update(dt, G) {
    const P = G.player, A = this.P.anim, S = this.S; this.t += dt; this.animT += dt; this.land = Math.max(0, (this.land || 0) - dt);
    if (this.engaged === false) { this.introTick(dt, G); this.physics(dt, G); return; }
    this.roarCd -= dt; this.chargeCd -= dt; this.leapCd -= dt; this.stompCd -= dt;
    // steam from its nostrils: two short jets with each breath, harder and faster when it's worked up
    const hot = this.state === 'wind' || this.state === 'shift' || this.state === 'charge' || this.state === 'leapWind' || this.stage >= 3, per = hot ? 26 : 62;
    if (G.frame % per < (hot ? 10 : 7) && G.frame % 2 === 0 && this.z < 2) {
      const hp = this.headPoint() || { x: this.x, y: this.y - 50 }, fx = Math.cos(this.face), fy = Math.sin(this.face);
      for (const sd of [-1, 1]) FX.dust.push({ x: hp.x + fx * 9 - fy * sd * 3, y: hp.y + 7 + fy * 5 + fx * sd * 2, z: 0, vx: fx * (hot ? 46 : 28) - fy * sd * 10, vy: fy * (hot ? 30 : 18) + fx * sd * 6, vz: 9, r: rr(1.2, 2.2), life: rr(0.3, 0.5), max: 0.5, col: '#cfc8d0' });
    }
    // in the last stage the fire in it shows: embers lift off its back
    if (this.stage >= 3 && rnd() < dt * 9) FX.ember(this.x + rr(-12, 12), this.y - this.z - rr(30, 56), 1, 18);
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    switch (this.state) {
      case 'idle': case 'chase': {
        if (this.dummy) { this.fric(dt, 0.001); this.col = A.idle.col(this.animT); break; }
        if (!P.alive) { this.fric(dt, 0.001); this.col = A.idle.col(this.animT); break; }
        this.state = 'chase'; this.face += angDiff(this.face, d > 60 ? this.chase(G, dt) : ang) * Math.min(1, dt * 5);
        if (d > 40) this.steer(dt, this.face, this.speed, 320); else this.fric(dt, 0.001);
        const los = () => G.nav(this.r).los(this.x, this.y, P.x, P.y);
        if (d < 58 && this.cd <= 0) this.startSmash(ang);
        else if (this.stage >= 2 && this.chargeCd <= 0 && d > 90 && los()) { this.state = 'wind'; this.t = 0; this.lock = ang; this.bounces = 0; Audio2.play('growl', 0.4); }
        else if (this.leapCd <= 0 && d > 70 && d < 260 && this.cd <= 0) this.startLeap(G);
        else if (this.stage >= 3 && this.stompCd <= 0 && d < 140 && this.cd <= 0) { this.state = 'stomp'; this.t = 0; this.slams = 0; Audio2.play('growl', 0.35); }
        else if (this.roarCd <= 0 && d > 90) { this.state = 'roar'; this.t = 0; this.roared = false; }
        const sp = Math.hypot(this.vx, this.vy);
        if (sp > 6) { this.walkDist += sp * dt; this.col = A.walk.from + Math.floor((this.walkDist / (this.speed * A.walk.total) % 1) * A.walk.n); }
        else this.col = A.idle.col(this.animT);
        break;
      }
      case 'attack': {
        // (the sheet has in-betweens: `keys` maps each drawn frame to its key pose, and the beats below are in keys)
        const an = A.attack, fi = an.index(this.t), K = this.P.json.animations.attack.keys, i = K ? K[fi] : fi, s = this.P.json.strike.key !== undefined ? this.P.json.strike.key : this.P.json.strike.frame;
        this.col = an.col(this.t); this.fric(dt, 0.0005);
        if (i < 2) this.lock += angDiff(this.lock, ang) * Math.min(1, dt * S.turn);
        this.face = this.lock;
        if (i >= s - 1 && i < s && !this.leapt) { this.leapt = true; this.vx = Math.cos(this.lock) * 130; this.vy = Math.sin(this.lock) * 130; }
        if (i >= s && !this.hitDone) {
          // the claws hit the ground in front of him
          this.hitDone = true;
          const ex = this.x + Math.cos(this.lock) * 36, ey = this.y + Math.sin(this.lock) * 30;
          Cam.shake(0.6); Cam.kick(this.lock, 3); G.hitstop = Math.max(G.hitstop, 4); Audio2.play('slam'); Audio2.play('hitHeavy');
          FX.ring(ex, ey, 4, 46, 0.35, '#c8b89a'); FX.puff(ex, ey, 16, 80); Light.flash(ex, ey, 80, '255,200,150', 0.15);
          if (Math.hypot(P.x - ex, P.y - ey) < 34 + P.r) P.hurt(G, this.stage >= 3 ? 28 : 24, Math.atan2(P.y - ey, P.x - ex));
          this.scatter(ex, ey, 60, 120);
          this.land = 0.16; G.decals.push(new ClawGouge(ex, ey, this.lock + Math.PI / 2)); FX.spark(ex, ey - 2, this.lock, 10, 240, '#ffd8a0');
          if (this.stage >= 3 && (this.combo >= this.S.combo || d > 120)) G.hazards.push(new ShockRing(ex, ey, { v: 185, R: 140, dmg: 12 }));   // (the last of a chain)
        }
        if (this.t >= an.total) {
          this.leapt = false;
          // later stages chain smashes: straight into another, re-aimed; the last stage may follow the chain with a leap
          if (this.combo < S.combo && d < 120) { this.combo++; this.t = an.start(K ? K.indexOf(1) : 1); this.hitDone = false; this.lock = ang; }
          else if (this.stage >= 3 && d > 60 && d < 240 && rnd() < 0.55) this.startLeap(G);
          else { this.state = 'chase'; this.cd = rr(S.cd[0], S.cd[1]); }
        }
        break;
      }
      case 'roar': {
        const an = A.roar, RK = this.P.json.animations.roar.keys, i = RK ? RK[an.index(this.t)] : an.index(this.t); this.col = an.col(this.t); this.fric(dt, 0.001); this.face = ang;
        if (i >= 3 && !this.roared) {
          this.roared = true; Cam.shake(0.5); Audio2.play('bossRoar'); FX.ring(this.x, this.y - 30, 6, 90, 0.5, '#8a7a9a');
          if (d < 90) { P.vx += Math.cos(ang) * 280; P.vy += Math.sin(ang) * 280; }
          if (this.stage >= 2) {                // the vault answers it: grit, and stones near him
            G.hazards.push(new Grit(G, 1, 6)); Audio2.play('rockfall', 0.6);
            for (let k = 0; k < this.stage; k++) dropRock(G, P.x + rr(-34, 34), P.y + rr(-24, 24), 0.2 + k * 0.3, { dmg: 14 });
          }
        }
        if (this.t >= an.total) { this.state = 'chase'; this.roared = false; this.roarCd = rr(8, 12); }
        break;
      }
      case 'stun': this.state = 'chase'; break;
      case 'shift': {                       // between stages: it can't be hurt; a long roar, the knight thrown back, lesser things called in
        const an = A.roar, RK = this.P.json.animations.roar.keys, ri = an.index(Math.min(this.t, an.total - 0.01)), i = RK ? RK[ri] : ri; this.col = an.col(Math.min(this.t, an.total - 0.01)); this.fric(dt, 0.0005); this.face = ang;
        if (G.frame % 5 === 0) FX.puff(this.x + rr(-14, 14), this.y + rr(-3, 3), 1, 26, -Math.PI / 2, '#5a3a40');
        if (i >= 3 && !this.roared) {
          this.roared = true; Cam.shake(0.9); Audio2.play('bossRoar'); Audio2.play('caveIn', 0.5); G.hitstop = Math.max(G.hitstop, 8);
          FX.ring(this.x, this.y - 20, 8, 150, 0.6, '#ff9a60'); FX.ring(this.x, this.y - 20, 6, 120, 0.5, '#8a7a9a'); Light.flash(this.x, this.y - 30, 140, '255,140,80', 0.4);
          if (d < 150) { P.vx += Math.cos(ang) * 420; P.vy += Math.sin(ang) * 420; }
          G.hazards.push(new Grit(G, 1.4, 9));
          // what it calls: demons, and a bloater (II) or a gullet (III) among them
          const mk = (x, y, k) => k === 0 && this.stage === 2 ? new Bloater(x, y) : k === 0 && this.stage === 3 && typeof Gullet !== 'undefined' ? new Gullet(x, y, { hp: 40 }) : new Demon(x, y, { hp: 46 });
          this.summon(G, (x, y, k) => { const e = mk(x, y, k); e.cd = rr(1, 2); return e; }, this.stage + 1);
        }
        if (this.t >= an.total + 0.4) { this.state = 'chase'; this.cd = 0.35; this.roarCd = rr(8, 12); }
        break;
      }
      case 'wind': {                        // the charge's tell: head down, pawing the ground, turning to keep the knight in line
        this.col = A.idle.col(this.animT * 2); this.fric(dt, 0.0005);
        this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 6); this.face = this.lock;
        if (G.frame % 6 === 0) { FX.puff(this.x - Math.cos(this.lock) * 12, this.y - Math.sin(this.lock) * 8, 3, 60, this.lock + Math.PI, '#6a5644'); Audio2.play('step', 2.2); }
        if (this.t > S.wind) { this.state = 'charge'; this.t = 0; this.hitP = false; Audio2.play('bossRoar', 1.5); Cam.shake(0.25); }
        break;
      }
      case 'skid': {                        // off the wall (the last stage): it skids round to face him, pawing, and goes again
        this.col = A.idle.col(this.animT * 3); this.fric(dt, 0.0002);
        this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 9); this.face = this.lock;
        if (G.frame % 4 === 0) FX.puff(this.x, this.y, 2, 40, this.lock + Math.PI, '#6a5644');
        if (this.t > 0.34) { this.state = 'charge'; this.t = 0; this.hitP = false; Audio2.play('growl', 1.4); }
        break;
      }
      case 'charge': {                      // a straight run that doesn't turn: step aside. It ends on the knight, a wall, or its legs
        const v = S.v; this.face = this.lock;
        this.steer(dt, this.lock, v, 1400); this.walkDist += v * dt; this.col = A.walk.from + Math.floor((this.walkDist / 60 % 1) * A.walk.n);
        if (G.frame % 2 === 0) { const col = this.col, row = this.row, x = this.x, y = this.y, Sh = this.P.sheet; FX.ghost(c => Sh.draw(c, col, row, x, y, { tint: '#3a0810', alpha: c.globalAlpha }), 0.18); }
        if (G.frame % 3 === 0) FX.puff(this.x, this.y, 2, 40, this.lock + Math.PI, '#6a5644');
        if (!this.hitP && Math.hypot(P.x - this.x, (P.y - this.y) * 1.2) < this.r + P.r + 6 && P.hurt(G, 28, this.lock)) { this.hitP = true; Cam.shake(0.7); }
        const ahead = G.arena.blocked(this.x + Math.cos(this.lock) * (this.r + 6), this.y + Math.sin(this.lock) * (this.r + 6) * 0.8, 4);
        if (ahead && this.t > 0.12) this.wallHit(G);
        else if (this.t > 1.3 || (this.hitP && this.t > 0.25)) { this.state = 'chase'; this.cd = 0.4; this.chargeCd = rr(S.charge[0], S.charge[1]); }
        break;
      }
      case 'dazed':                         // head ringing after the wall: it takes half again as much while it lasts
        this.col = A.idle.col(this.animT * 0.5); this.fric(dt, 0.001);
        if (G.frame % 20 === 0) { const hp = this.headPoint(); if (hp) FX.spark(hp.x + rr(-8, 8), hp.y - 6, -Math.PI / 2 + rr(-1, 1), 1, 40, '#ffe8a0'); }
        if (this.t > (this.stage === 3 ? 1.05 : 1.4)) { this.state = 'chase'; this.cd = 0.25; this.chargeCd = rr(S.charge[0] + 0.8, S.charge[1] + 0.8); }
        break;
      case 'leapWind': {                    // the leap's tell: it sinks low, arms back, and fixes on him
        this.col = this.keyCol(0); this.fric(dt, 0.0005); this.face = ang;
        this.aimLeap(G, dt, 1);
        if (G.frame % 5 === 0) FX.puff(this.x + rr(-12, 12), this.y + rr(-2, 3), 1, 30, null, '#6a5644');
        if (this.t > (this.stage >= 3 ? 0.38 : 0.48)) {
          this.state = 'leap'; this.t = 0; this.vz = 255; this.z = 0.1; this.airT = 2 * 255 / 500;
          Audio2.play('swingHeavy', 0.55); Audio2.play('growl', 0.7); FX.puff(this.x, this.y, 10, 60, null, '#6a5644'); Cam.shake(0.25);
        }
        break;
      }
      case 'leap': {                        // in the air: the mark on the floor follows him for a while, then it is set
        const u = this.t / this.airT; this.aimLeap(G, dt, u < 0.55 ? 1 : 0);
        const left = Math.max(0.05, this.airT - this.t), sp = Math.min(330, Math.hypot(this.tx - this.x, this.ty - this.y) / left), a = Math.atan2(this.ty - this.y, this.tx - this.x);
        this.vx = Math.cos(a) * sp; this.vy = Math.sin(a) * sp; this.face = a;
        this.col = this.vz > -60 ? this.keyCol(2) : this.keyCol(3);
        if (this.t > 0.15 && this.z <= 0) this.leapLand(G);
        break;
      }
      case 'land': {                        // landed: claws in the floor, pulling out (open to a counter)
        const an = A.attack, K = this.P.json.animations.attack.keys, t0 = an.start(K ? K.indexOf(4) : 4);
        this.col = an.col(Math.min(an.total - 0.01, t0 + this.t * 0.8)); this.fric(dt, 0.0003);
        if (this.t > (this.stage >= 3 ? 0.5 : 0.65)) { this.state = 'chase'; this.cd = rr(S.cd[0], S.cd[1]) + 0.2; this.leapCd = rr(S.leap[0], S.leap[1]); }
        break;
      }
      case 'stomp': {                       // the last stage: it rears, then beats the floor three times, a ring of heaved earth from each
        this.fric(dt, 0.0005); this.face = ang;
        const rear = 0.55, gap = 0.42, an = A.roar, K = this.P.json.animations.attack.keys, att = A.attack;
        if (this.t < rear) this.col = an.col(Math.min(this.t * 0.9, an.total - 0.01));
        else {
          const k = Math.floor((this.t - rear) / gap), u = (this.t - rear) - k * gap;
          this.col = u < 0.07 ? this.keyCol(3) : u < 0.2 ? this.keyCol(4) : this.keyCol(5);
          if (k < 3 && k >= this.slams) {
            this.slams = k + 1; this.land = 0.14;
            G.hazards.push(new ShockRing(this.x, this.y + 4, { v: 175, R: 160, dmg: 14 }));
            Cam.shake(0.45); Audio2.play('slam'); FX.puff(this.x, this.y + 4, 10, 70); Light.flash(this.x, this.y, 70, '255,160,90', 0.15);
            if (Math.hypot(P.x - this.x, P.y - this.y) < 30 + P.r) P.hurt(G, 18, ang);
          }
          if (k >= 3 && u > 0.3) { this.state = 'land'; this.t = 0.2; this.stompCd = rr(S.stomp[0], S.stomp[1]); }
        }
        break;
      }
    }
    this.physics(dt, G);
    this.row = rowOf(this.face);
  }
  startSmash(ang) { this.state = 'attack'; this.t = 0; this.hitDone = false; this.lock = ang; this.combo = 0; Audio2.play('growl', 0.5); }
  startLeap(G) { this.state = 'leapWind'; this.t = 0; this.tx = undefined; this.aimLeap(G, 1, 1); Audio2.play('growl', 0.6); }
  // where it will come down: where he is, a little ahead, followed at a limited speed (so a sprint at the end beats it)
  aimLeap(G, dt, follow) {
    const P = G.player, wx = P.x + P.vx * 0.25, wy = P.y + P.vy * 0.25;
    if (this.tx === undefined) { this.tx = wx; this.ty = wy; return; }
    if (!follow) return;
    const dx = wx - this.tx, dy = wy - this.ty, d = Math.hypot(dx, dy), m = 150 * dt;
    if (d > m) { this.tx += dx / d * m; this.ty += dy / d * m; } else { this.tx = wx; this.ty = wy; }
  }
  leapLand(G) {
    const P = G.player; this.z = 0; this.vz = 0; this.vx *= 0.1; this.vy *= 0.1; this.state = 'land'; this.t = 0; this.land = 0.2;
    Cam.shake(0.9); Cam.kick(Math.PI / 2, 4); G.hitstop = Math.max(G.hitstop, 5); Audio2.play('slam'); Audio2.play('hitHeavy'); Audio2.play('stoneLand', 0.8);
    FX.ring(this.x, this.y, 6, 60, 0.4, '#c8b89a'); FX.puff(this.x, this.y, 22, 100); Light.flash(this.x, this.y - 10, 100, '255,190,140', 0.2); FX.punch = 0.6;
    if (Math.hypot(P.x - this.x, (P.y - this.y) * 1.25) < 36 + P.r) P.hurt(G, 26, Math.atan2(P.y - this.y, P.x - this.x));
    this.scatter(this.x, this.y, 70, 150);
    G.decals.push(new ClawGouge(this.x, this.y + 4, 0)); G.decals.push(new ClawGouge(this.x + 6, this.y + 2, 1.4));
    if (this.stage >= 2) for (let k = 0; k < this.stage; k++) dropRock(G, P.x + rr(-40, 40), P.y + rr(-30, 30), 0.25 + k * 0.25, { dmg: 12 });
    if (this.stage >= 3) G.hazards.push(new ShockRing(this.x, this.y, { v: 185, R: 150, dmg: 12 }));
  }
  // off a wall: stones come down along it (and two near him), the dust; dazed, or in the last stage it turns and goes again
  wallHit(G) {
    const S = this.S, P = G.player;
    this.vx *= -0.3; this.vy *= -0.3; Cam.shake(0.9); Cam.kick(this.lock, 5); Audio2.play('slam'); Audio2.play('hitHeavy'); G.hitstop = Math.max(G.hitstop, 6);
    const ix = this.x + Math.cos(this.lock) * this.r, iy = this.y + Math.sin(this.lock) * this.r * 0.8;
    FX.puff(ix, iy, 18, 90, this.lock + Math.PI, '#8a8090'); FX.spark(ix, iy - 20, this.lock + Math.PI, 14, 260); Light.flash(ix, iy - 20, 90, '255,220,180', 0.2);
    if (S.rocks) {
      Audio2.play('rockfall', 0.8); G.hazards.push(new Grit(G, 0.9, 5));
      const back = this.lock + Math.PI;
      for (let k = 0; k < S.rocks; k++) { const a = back + rr(-1.3, 1.3), d = rr(20, 120); dropRock(G, ix + Math.cos(a) * d, iy + Math.sin(a) * d * 0.8, 0.15 + k * 0.09, { dmg: 14, big: k % 3 === 0 }); }
      for (let k = 0; k < 2; k++) dropRock(G, P.x + rr(-26, 26), P.y + rr(-20, 20), 0.35 + k * 0.3, { dmg: 14 });
    }
    if (this.stage >= 3 && this.bounces < 2) { this.bounces++; this.state = 'skid'; this.t = 0; }
    else { this.state = 'dazed'; this.t = 0; }
  }
  // gibs and bodies lying round a blow are thrown
  scatter(ex, ey, R, f) { for (const g of Blood.gibs) { const dd = Math.hypot(g.x - ex, g.y - ey); if (dd < R && dd > 0.1) { g.vx += (g.x - ex) / dd * f / g.mass; g.vy += (g.y - ey) / dd * f / g.mass; g.vz += f * 0.75 / g.mass; g.rest = false; } } }
  // the leap's mark under where it will come down
  drawShadow(c) {
    super.drawShadow(c);
    if (this.state !== 'leapWind' && this.state !== 'leap') return;
    const u = this.state === 'leap' ? this.t / this.airT : 0, set = this.state === 'leap' && u >= 0.55, x = Math.round(this.tx), y = Math.round(this.ty), R = 36;
    c.fillStyle = `rgba(10,4,10,${(0.12 + 0.3 * u).toFixed(2)})`;
    const rx = Math.round(8 + 18 * u), ry = Math.round(rx * 0.55);
    for (let j = -ry; j <= ry; j++) { const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
    const n = Math.ceil(R * 5); c.fillStyle = set ? (Game.frame % 6 < 3 ? '#ffe2b0' : '#e8703a') : '#c0482a';
    for (let j = 0; j < n; j++) { if (!set && j % 2) continue; const a = j / n * TAU; c.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * 0.8), 1, 1); }
  }
  // it moves like something heavy: it sinks before a smash and stretches into it, flattens as it lands, leans into a charge,
  // shudders while it gathers itself, sways when dazed; in the last stage its cracks burn through
  draw(c) {
    const A = this.P.anim; let sx = 1, sy = 1, rot = 0, ox = 0;
    if (this.state === 'attack') { const K = this.P.json.animations.attack.keys, fi = A.attack.index(this.t), i = K ? K[fi] : fi, s = this.P.json.strike.key !== undefined ? this.P.json.strike.key : this.P.json.strike.frame; if (i < s - 1) { sy = 0.94; sx = 1.05; } else if (i < s) { sy = 1.07; sx = 0.96; } }
    if (this.state === 'leapWind') { const k = clamp(this.t / 0.45, 0, 1); sy = 1 - 0.1 * k; sx = 1 + 0.08 * k; ox = Game.frame % 2 ? 1 : -1; }
    if (this.state === 'leap') { sy = this.vz > 0 ? 1.08 : 1.04; sx = this.vz > 0 ? 0.94 : 0.97; }
    if (this.land > 0) { const k = this.land / 0.16; sy = 1 - 0.12 * Math.min(1, k); sx = 1 + 0.1 * Math.min(1, k); }
    if (this.state === 'wind' || this.state === 'skid') { sy = 0.95; sx = 1.04; ox = Game.frame % 2 ? 1 : -1; rot = -0.05 * Math.sign(Math.cos(this.lock) || 1); }
    if (this.state === 'charge') rot = 0.07 * Math.sign(Math.cos(this.lock) || 1);
    if (this.state === 'shift' || this.state === 'rise') ox = Game.frame % 2 ? 1 : -1;
    if (this.state === 'dazed') rot = Math.sin(this.t * 7) * 0.07;
    if (this.state === 'slumber') { const b = Math.sin(this.animT * 1.6); sy = 1 - 0.015 * b; sx = 1 + 0.012 * b; }
    const x0 = this.x, f = this.flashF; this.x += ox; this.tilt += rot;
    this.flashF = 0; this.drawSprite(c, { sx, sy }); this.flashF = f;
    const o = { sx, sy, rot: this.tilt }, x = this.x + (this.jitter > 0 ? (Game.frame % 2 ? 1 : -1) : 0), y = this.y - this.z;
    if (this.stage >= 3 || this.state === 'shift') this.P.sheet.draw(c, this.col, this.row, this.x, y, { tint: '#c03018', alpha: (this.state === 'shift' ? 0.16 : 0.07) + 0.05 * Math.sin(Game.time * 9), sx, sy, rot: this.tilt });
    if (f > 0) BossFlash.draw(c, this.P.sheet, this.col, this.row, x, y, o, f);
    this.x = x0; this.tilt -= rot;
  }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    // a boss isn't cut in two: it comes down whole (a headshot may still take the ram's head)
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: A.headshot && A.style === 'decap' ? 'decap' : 'whole' }), cut, away, { size: 2.2, band: 1.6, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
    G.slow = 0.8; G.hitstop = Math.max(G.hitstop, 14); Cam.shake(0.9);
  }
}

// ------------------------------------------------------------------ THE ENTRANCE
// A run's boss waits with `engaged = false` (the HUD shows no bar for it). As the knight crosses into the chamber his hands are
// taken from him: he walks a few steps in, the grate slams shut behind him, letterbox bars slide in, the camera eases from him
// to the boss, which wakes (the ram rises from its kneel and roars the vault down; the monolith heaves up out of its black pool,
// its heads surface, its eye opens), a title card with its name slides in and out, the camera eases back, the bars go, and
// the bar fills. Attack, heavy or roll skips it after the first second. Game.cine is set while it plays.
const BossCine = {
  TITLES: { Ram: ['THE BLACK RAM', 'BREAKER OF THE GATE'], BlobBoss: ['THE MONOLITH', 'THE MAW THAT DROWNS'] },
  // the beats, in seconds: the grate, the camera out and back, the waking, the roar, the card, the end
  TIME: {
    Ram: { gate: 0.7, walk: 1.05, camOut: [0.8, 1.75], wake: 1.75, roar: 2.75, card: [3.05, 4.95], camBack: [4.8, 5.65], lbOut: 5.25, end: 5.7 },
    BlobBoss: { gate: 0.7, walk: 1.05, camOut: [0.8, 1.75], wake: 1.8, roar: 3.55, card: [3.75, 5.6], camBack: [5.45, 6.3], lbOut: 5.9, end: 6.35 },
  },
  held: false, grip: false, walk: null, aim: null, lb: 0, skipReq: false, camK: 0,       // (grip: a neck has him; his hands are taken too)
  active() { return !!(typeof Game !== 'undefined' && Game.cine && Game.cine.boss); },
  // the per-step check (after the game's step): a run's boss not yet met, and the knight coming into its chamber
  tick(G, dt) {
    if (G.paused) return;
    const C = G.cine;
    if (C && C.boss) return this.run(G, C, dt);
    this.lb = Math.max(0, this.lb - dt / 0.45); this.held = false; this.camK = Math.max(0, this.camK - dt / 0.6);
    const F = Gen.floor, P = G.player; if (!F || !P || !P.alive || G.trans) return;
    for (const q of F.rooms) {
      if (q.kind !== 'boss' || q.cineDone) continue;
      const b = q.enemies.find(e => e.boss && !e.dead && e.engaged === false); if (!b) { q.cineDone = true; continue; }
      if (P.x > q.x0 && P.x < q.x1 && P.y > q.y0 + 48 && P.y < q.y1 - 6) this.start(G, q, b);
    }
  },
  start(G, q, b) {
    q.cineDone = true; const P = G.player, kind = b instanceof Ram ? 'Ram' : 'BlobBoss';
    G.cine = { kind: 'boss', who: kind, boss: b, room: q, t: 0, T: this.TIME[kind], woke: false, roared: false, skip: -1, P0: { x: P.x, y: P.y } };
    this.held = true; this.skipReq = false; this.camK = 0;
    if (P.state === 'roll' || P.state === 'attack' || P.state === 'heavy') { P.state = 'move'; P.invuln = false; }
    Audio2.play('growl', 0.5);
  },
  run(G, C, dt) {
    const P = G.player, b = C.boss, T = C.T, q = C.room; C.t += dt; const t = C.t;
    if (b.dead || !G.enemies.includes(b) || !P.alive) { this.end(G, C); return; }
    this.held = true;
    if (this.skipReq && t > 1 && C.skip < 0) { C.skip = t; this.skipNow(G, C); }
    this.skipReq = false;
    // he walks a few steps in, then stands looking up at it
    const walking = t < T.walk && C.skip < 0;
    this.walk = walking ? { x: clamp((q.aisle - P.x) / 60, -0.3, 0.3), y: -0.55 } : { x: 0, y: 0 };
    this.aim = { x: b.x, y: b.y - 30 };
    // the grate slams down behind him
    if (t >= T.gate && !q.fight) { q.fight = true; Cam.shake(0.35); Audio2.play('portSlam'); const p = Ports.list && Ports.list.find(p => p.room === q.id); if (p) for (let k = 0; k < 8; k++) FX.puff(p.x + rr(0, p.w), p.y, 1, 30, -Math.PI / 2, '#6e6670'); }
    this.lb = C.skip >= 0 ? Math.max(0, 1 - (t - C.skip) / 0.4) : t < T.lbOut ? Math.min(1, t / 0.45) : Math.max(0, 1 - (t - T.lbOut) / 0.45);
    if (C.skip >= 0) { this.camK = Math.max(0, 1 - (t - C.skip) / 0.5) * C.k0; if (t - C.skip >= 0.5) this.end(G, C); return; }
    this.camK = t < T.camOut[0] ? 0 : t < T.camOut[1] ? easeInOutQuad((t - T.camOut[0]) / (T.camOut[1] - T.camOut[0])) : t < T.camBack[0] ? 1 : t < T.camBack[1] ? 1 - easeInOutQuad((t - T.camBack[0]) / (T.camBack[1] - T.camBack[0])) : 0;
    // the boss wakes
    if (t >= T.wake && !C.woke) { C.woke = true; b.introRise(G); }
    if (C.who === 'Ram' && t >= T.roar && !C.roared) { C.roared = true; b.introRoar(G); }
    if (C.who !== 'Ram' && b.introTick2) b.introTick2(G, t - T.wake, dt);
    if (t >= T.card[0] && !C.carded) { C.carded = true; Audio2.play(Audio2.EV && Audio2.EV.bossSting ? 'bossSting' : 'gateHit', 0.9); }
    if (t >= T.end) this.end(G, C);
  },
  skipNow(G, C) {
    const q = C.room; if (!q.fight) q.fight = true;
    C.k0 = this.camK; C.carded = true; C.woke = C.roared = true;
    C.boss.introFinish(G);
  },
  end(G, C) {
    const b = C.boss;
    if (!b.dead) { b.introFinish(G); b.engage(G); }
    if (C.room && !C.room.fight) C.room.fight = true;
    G.cine = null; this.held = false; this.walk = null; this.aim = null;
  },
  // the camera: between him and it, eased (Cam.update's target is replaced while it plays)
  camAt(tx, ty) {
    if (this.camK <= 0.001 || typeof Game === 'undefined') return null;
    const C = Game.cine, b = C && C.boss ? C.boss : this.lastB; if (!b) return null; this.lastB = b;
    const k = this.camK, bx = b.x, by = b.y - (b instanceof Ram ? 2 : 14);
    return { x: lerp(tx, bx, k), y: lerp(ty, by, k) };
  },
  // over the finished picture (screen space): the bars, and the title card
  draw(c, G) {
    const h = Math.round(this.lb * 26);
    if (h > 0) { c.fillStyle = '#050307'; c.fillRect(0, 0, W, h); c.fillRect(0, H - h, W, h); c.fillStyle = '#1a1420'; c.fillRect(0, h - 1, W, 1); c.fillRect(0, H - h, W, 1); }
    const C = G.cine; if (!C || !C.boss || C.skip >= 0 || typeof UI === 'undefined' || !UI.text) return;
    const [t0, t1] = C.T.card, t = C.t; if (t < t0 || t > t1) return;
    const u = t - t0, D = t1 - t0, inK = easeOutCubic(clamp(u / 0.55, 0, 1)), outK = clamp((u - (D - 0.5)) / 0.5, 0, 1), a = Math.min(clamp(u / 0.35, 0, 1), 1 - outK);
    const [name, epi] = this.TITLES[C.who] || [C.boss.name || 'BOSS', ''], L = UI.PAL || {}, y = 206;
    c.globalAlpha = a;
    const slide = Math.round((1 - inK) * -46 + easeInOutQuad(outK) * 46);
    const tw = UI.text(c, name, W / 2 + slide, y, { font: 'display', size: 32, align: 'center', track: 3, outline: L.k || '#0a080c', shadow: L.k || '#0a080c', bands: [[0.42, L.w || '#fff0d8'], [0.78, L.v || '#e0b070'], [1, L.u || '#a05a30']] });
    if (UI.rule) UI.rule(c, W / 2, y + 7, Math.round((tw / 2 + 10) * easeOutCubic(clamp((u - 0.25) / 0.8, 0, 1)) * (1 - outK)));
    c.globalAlpha = a * clamp((u - 0.45) / 0.45, 0, 1);
    UI.text(c, epi, W / 2 - slide, y + 20, { font: 'label', size: 8, align: 'center', track: 2, col: L.c || '#d8b070', outline: L.k || '#0a080c' });
    c.globalAlpha = 1;
  },
  // wired in once Game exists (blob.js calls this at its end)
  install() {
    const P0 = Input.poll;
    Input.poll = function (dt) {
      P0.call(this, dt);
      if (!BossCine.held && !BossCine.grip) return;
      if (BossCine.held && (this.buf.attack > 0 || this.buf.roll > 0 || this.buf.heavy > 0 || this.pressed.has('Space') || this.pressed.has('Escape'))) BossCine.skipReq = true;
      this.buf.attack = this.buf.heavy = this.buf.roll = 0; this.weapon = null;
      for (const k of [...this.pressed]) if (/^Digit|^Key[QE]$/.test(k)) this.pressed.delete(k);
    };
    const M0 = Input.move; Input.move = function () { return BossCine.held ? (BossCine.walk || { x: 0, y: 0 }) : BossCine.grip ? { x: 0, y: 0 } : M0.call(this); };
    const A0 = Input.aimWorld; Input.aimWorld = function () { return BossCine.held && BossCine.aim ? BossCine.aim : A0.call(this); };
    const H0 = Input.held; Input.held = function (a) { return BossCine.held || BossCine.grip ? false : H0.call(this, a); };
    const C0 = Cam.update; Cam.update = function (dt, tx, ty, b) { const q = BossCine.camAt(tx, ty); return C0.call(this, dt, q ? q.x : tx, q ? q.y : ty, b); };
    const U0 = Game.update; Game.update = function (dt) { U0.call(this, dt); BossCine.hud(this); BossCine.tick(this, dt); };
    const S0 = Game.setup; Game.setup = function (o) { this.cine = null; BossCine.held = BossCine.grip = false; BossCine.lb = 0; BossCine.camK = 0; BossCine.lastB = null; return S0.call(this, o); };
  },
  // the HUD is replaced by ui.js after this file loads: the overlay is hung on whatever Game.hud is now
  hud(G) {
    if (!G.hud || G.hud._cine) return;
    const h0 = G.hud; G.hud = function (c) { h0.call(this, c); BossCine.draw(c, this); }; Object.assign(G.hud, h0); G.hud._cine = true;   // (keeps the other wrappers' marks: each re-wraps when its own is missing)
  },
};

class MonolithBoss extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.mboss;
    this.r = 26; this.height = 150; this.hitZ = 60; this.mass = 99; this.hp = this.maxHp = o.hp || 1600; this.maxPoise = this.poise = 9999; this.stage = 1; this.name = 'THE MONOLITH';
    this.goreSize = 2.6; this.band = 2; this.cd = 1.2; this.boss = true;
  }
  interruptible() { return false; }
  hurt(G, A, cut, away) { return this.stagedHurt(G, A, cut, away); }
  beginShift(G) { this.stage++; this.prev = this.state; this.state = 'shift'; this.t = 0; this.roared = false; G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5); }
  // a frame pixel of this sheet -> world (ground) position
  world(px, py) { return { x: this.x + px - this.ax, y: this.y + py - this.ay }; }
  update(dt, G) {
    const P = G.player, A = this.P.anim, J = this.P.json.animations; this.t += dt; this.animT += dt;
    const d = Math.hypot(P.x - this.x, (P.y - this.y) * 1.2);
    if (this.state === 'shift') {           // between stages: it can't be hurt; it shudders, the ground heaves, sludge rains, bloaters crawl out
      this.col = A.idle.index(this.animT * 2.5); this.row = A.idle.row;
      if (this.t > 0.7 && !this.roared) {
        this.roared = true; Cam.shake(1); Audio2.play('bossRoar', 0.8); G.hitstop = Math.max(G.hitstop, 8);
        FX.ring(this.x, this.y, 10, 170, 0.7, '#b060d0'); FX.ring(this.x, this.y, 8, 130, 0.55, '#6a4a8a'); Light.flash(this.x, this.y - 50, 160, '190,120,255', 0.45);
        const a = Math.atan2(P.y - this.y, P.x - this.x); if (d < 170) { P.vx += Math.cos(a) * 420; P.vy += Math.sin(a) * 420; }
        for (let k = 0; k < 3 + this.stage; k++) G.hazards.push(new Sludge(this.x + rr(-20, 20), this.y - 20, 120, P.x + rr(-90, 90), P.y + rr(-70, 70)));
        this.summon(G, (x, y) => new Bloater(x, y), this.stage - 1, 90, 150);
      }
      if (this.t > 1.9) { this.state = 'idle'; this.animT = 0; this.cd = 0.5; }
      this.physics(dt, G); return;
    }
    if (this.state === 'lash' || this.state === 'spit') {
      const an = A[this.state], i = an.index(this.t); this.col = i; this.row = an.row;
      if (this.state === 'lash') for (const h of J.lash.hits) {
        if (i === h.frame && !this.done.has(h.frame)) {
          this.done.add(h.frame);
          const g = this.world(h.ground.x, h.ground.y);
          FX.puff(g.x, g.y, 8, 50); Cam.shake(0.25); Audio2.play('slam');
          if (Math.hypot(P.x - g.x, (P.y - g.y) * 1.3) < 22 + P.r) P.hurt(G, 18, Math.atan2(P.y - this.y, P.x - this.x));
        }
      } else for (const s of J.spit.spits) {
        if (i === s.frame && !this.done.has(s.frame)) {
          this.done.add(s.frame);
          const g = this.world(s.ground.x, s.ground.y);
          G.hazards.push(new Sludge(g.x, g.y, s.height, P.x + P.vx * 0.3, P.y + P.vy * 0.3));
          // later stages spit a spread: one more either side (stage 2), and one short and one long as well (stage 3)
          const a = Math.atan2(P.y - g.y, P.x - g.x), D = Math.hypot(P.x - g.x, P.y - g.y);
          if (this.stage >= 2) for (const o of [-0.5, 0.5]) G.hazards.push(new Sludge(g.x, g.y, s.height, g.x + Math.cos(a + o) * D, g.y + Math.sin(a + o) * D));
          if (this.stage >= 3) for (const k of [0.55, 1.45]) G.hazards.push(new Sludge(g.x, g.y, s.height, g.x + Math.cos(a) * D * k, g.y + Math.sin(a) * D * k));
          Audio2.play('splat', 0.7); Audio2.play('growl', 1.6);
        }
      }
      if (this.t >= an.total) {
        // the last stage chains: a lash straight into a spit, or the other way
        if (this.stage >= 3 && !this.chained) { this.chained = true; this.state = this.state === 'lash' ? 'spit' : 'lash'; this.t = 0; this.done = new Set(); }
        else { this.chained = false; this.state = 'idle'; this.animT = 0; this.cd = this.stage === 1 ? rr(0.6, 1.3) : this.stage === 2 ? rr(0.35, 0.8) : rr(0.2, 0.5); }
      }
    } else {
      this.col = A.idle.index(this.animT); this.row = A.idle.row;
      if (!this.dummy && this.cd <= 0) { this.state = d < 110 ? 'lash' : 'spit'; this.t = 0; this.done = new Set(); Audio2.play('bossRoar', 1.3); }
    }
    this.physics(dt, G);
  }
  drawShadow(c) { c.fillStyle = 'rgba(8,4,10,0.35)'; c.beginPath(); c.ellipse(Math.round(this.x), Math.round(this.y + 2), 40, 12, 0, 0, TAU); c.fill(); }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: 'whole' }), cut, away, { size: 2.6, band: 2, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
    G.slow = 0.8; G.hitstop = Math.max(G.hitstop, 14); Cam.shake(1);
  }
}

// a glob of sludge: ballistic flight that lands on the target, a splat, then a bubbling puddle that hurts
class Sludge {
  constructor(x, y, h, tx, ty) {
    const J = Pack.sludge.json, F = J.flight;
    this.x = x; this.y = y; this.h = h; this.t = 0; this.state = 'fly';
    const dist = Math.hypot(tx - x, ty - y), T = Math.max(0.25, dist / F.speed);
    this.vx = (tx - x) / T; this.vy = (ty - y) / T; this.g = F.gravity;
    this.vh = (F.gravity * T * T / 2 - h) / T;      // the pack's formula: lands on the target
    this.J = J; this.tick = 0;
  }
  update(dt, G) {
    this.t += dt; const P = G.player, J = this.J, S = Pack.sludge.anim;
    const inside = (rx, ry) => ((P.x - this.x) / rx) ** 2 + ((P.y - this.y) / ry) ** 2 <= 1;
    if (this.state === 'fly') {
      this.x += this.vx * dt; this.y += this.vy * dt; this.vh -= this.g * dt; this.h += this.vh * dt;
      if (this.h <= 0) {
        this.h = 0; this.state = 'splat'; this.t = 0; Audio2.play('splat'); Cam.shake(0.12);
        if (inside(J.impact.radius + P.r, J.impact.radius_y + P.r * 0.6)) P.hurt(G, 12, Math.atan2(P.y - this.y, P.x - this.x));
      }
    } else if (this.state === 'splat') { if (this.t >= S.splat.total) { this.state = 'puddle'; this.t = 0; } }
    else {
      if (inside(J.puddle.radius + P.r * 0.5, J.puddle.radius_y + P.r * 0.3)) { P.slow = 0.15; this.tick -= dt; if (this.tick <= 0) { this.tick = 0.5; P.hp = Math.max(1, P.hp - 1); } }
      if (this.t >= J.puddle.ms / 1000) return false;
    }
    return true;
  }
  draw(c) {
    const S = Pack.sludge, A = S.anim;
    if (this.state === 'fly') { S.sheet.glob_shadow.draw(c, 0, 0, this.x, this.y); S.sheet.glob.draw(c, A.glob.index(this.t), 0, this.x, this.y - this.h); }
    else if (this.state === 'splat') S.sheet.splat.draw(c, A.splat.index(this.t), 0, this.x, this.y);
    else {
      const left = this.J.puddle.ms / 1000 - this.t;
      if (left < A.puddle_dry.total) S.sheet.puddle_dry.draw(c, A.puddle_dry.index(A.puddle_dry.total - left), 0, this.x, this.y);
      else S.sheet.puddle.draw(c, A.puddle.index(this.t), 0, this.x, this.y);
    }
  }
  get ground() { return this.state !== 'fly'; }
}

Object.assign(Ram.prototype, Staged); Object.assign(MonolithBoss.prototype, Staged);
