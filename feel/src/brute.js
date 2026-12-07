// FEEL — THE BRUTE (the Forsworn): an elite. A knight the corruption took and grew, half of him still in his plate.
// Drawn from its own sheets (source/make_brute.py: sculpted and rendered the way the demon and the Gullet are; eight facings;
// idle, walk, slam, sweep, charge, hurt, stagger, death): his right side swollen into ashen flesh going to black rot, an arm
// like a man's waist dragging a notched greatsword longer than the knight is tall; his left side a knight's still, a layered
// pauldron, half a breastplate, a vambrace and the wreck of a great helm with the swollen face pushing out of it.
//   He is slow and hits hard, and everything he does is told first:
//   * the slam: he heaves the sword up over his head (a glint runs off the point, a growl), brings it down and buries it in the
//     floor. It sticks there: he strains to wrench it free. That is the opening.
//   * the sweep: he winds the sword back (the glint), then cuts round in front of him: roll through it or get out of its reach.
//   * the charge: he drops his great shoulder (a roar), then runs. Into a wall, he is dazed.
//   * his plate: blows on his armoured side (his left, by the way he faces) spark off and do a third; each one chips the plate
//     (more cracks show) and a heavy blow or the flail chips it faster; the javelin goes through. Enough of them and the plate
//     tears off (it falls to the floor), he staggers and roars, and that side bleeds like the other.
//   * light blows don't stop him; heavy or charged ones stagger him (not mid-strike).
//   * dying, he drops the sword (it lies where it fell), and is cut apart in the heavy style or comes down on his face.
//   An elite has his own name plate and health bar over him once he is engaged (drawn on the HUD, below).
// Lab key N spawns one near the knight; ?test=brute.
'use strict';

// ------------------------------------------------------------------ the sheets
const BrutePack = () => {
  if (BrutePack.p) return BrutePack.p;
  const base = 'enemies/brute/', j = Pack.J(base + 'brute_sheet.json');
  if (!j) return null;
  const A = {}; for (const k in j.animations) A[k] = new Anim(j.animations[k]);
  const fw = j.frame.w, fh = j.frame.h, ax = j.feet.x, ay = j.feet.y, PR = j.points.rows;
  // the head is where the rig says it is (the ember cracks would fool the sheet's eye finder)
  const head = S => {
    S.headR = j.head_r;
    S.headC = (col, row) => { const h = PR[ROWS[row]] && PR[ROWS[row]].head[col]; return h ? [h[0], h[1]] : null; };
    S.parts = function (col, row) {
      const k = col + ',' + row; this._parts = this._parts || {};
      if (this._parts[k]) return this._parts[k];
      const d = this.frame(col, row).getContext('2d').getImageData(0, 0, fw, fh).data, m = new Uint8Array(fw * fh), hc = this.headC(col, row), [rx, ry] = this.headR;
      for (let i = 0; i < fw * fh; i++) if (d[i * 4 + 3] > 100) m[i] = hc && ((i % fw - hc[0]) / rx) ** 2 + (((i / fw) | 0) - hc[1]) ** 2 / (ry * ry) <= 1 ? 2 : 1;
      return (this._parts[k] = m);
    };
    return S;
  };
  const sheet = head(new Sheet(Pack.I(base + j.image), fw, fh, ax, ay)), broken = head(new Sheet(Pack.I(base + j.broken), fw, fh, ax, ay));
  // the plate's cracks, three levels (each canvas has every crack up to its level)
  const cracks = [null];
  const ci = Pack.I(base + j.cracks);
  if (ci) {
    const w = ci.width, h = ci.height, src = makeCanvas(w, h), sx = src.getContext('2d'); sx.drawImage(ci, 0, 0);
    const s = sx.getImageData(0, 0, w, h).data;
    for (let L = 1; L <= 3; L++) {
      const cv = makeCanvas(w, h), x = cv.getContext('2d'), im = x.createImageData(w, h), o = im.data;
      for (let i = 0; i < s.length; i += 4) if (s[i + 3] && 255 - s[i + 3] <= L) { o[i] = s[i]; o[i + 1] = s[i + 1]; o[i + 2] = s[i + 2]; o[i + 3] = 255; }
      x.putImageData(im, 0, 0); cracks.push(new Sheet(cv, fw, fh, ax, ay));
    }
  }
  const sw = j.sword, db = j.debris;
  return (BrutePack.p = { json: j, sheet, intact: sheet, broken, cracks, anim: A,
    shadow: new Sheet(Pack.I(base + j.shadow), fw, fh, ax, ay),
    sword: new Sheet(Pack.I(base + sw.image), sw.frame.w, sw.frame.h, sw.anchor.x, sw.anchor.y),
    debris: new Sheet(Pack.I(base + db.image), db.frame.w, db.frame.h, db.anchor.x, db.anchor.y) });
};

// the attacks as steps through the sheet: [frame of the animation, seconds, event fired on entering it]
const BRUTE_SEQ = {
  slam: [[0, 0.14], [1, 0.17], [2, 0.28, 'tell'], [3, 0.32], [4, 0.07, 'swing'], [5, 0.09, 'impact'], [6, 0.26], [7, 0.26, 'strain'], [6, 0.26], [7, 0.24, 'strain'], [8, 0.16, 'free'], [9, 0.26]],
  sweep: [[0, 0.16], [1, 0.28, 'tell'], [2, 0.3], [3, 0.07, 'swing'], [4, 0.06], [5, 0.08], [6, 0.16], [7, 0.24]],
  wind: [[0, 0.16], [1, 0.22, 'roar'], [2, 0.26, 'tell']],
  hurt: [[0, 0.1], [1, 0.4]],
  stagger: [[0, 0.12], [1, 0.18], [2, 0.24], [3, 0.3, 'roar'], [4, 0.32], [3, 0.14]],
  daze: [[0, 0.12], [1, 0.4], [2, 0.6], [1, 0.25]],
};

class Brute extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o);
    this.P = Object.assign({}, BrutePack());                                   // (its own: the sheet changes when the plate goes)
    this.r = 12; this.height = 54; this.hitZ = 28; this.mass = 6; this.hp = this.maxHp = o.hp || 260; this.goreSize = 1.9; this.band = 1.7;
    this.speed = o.speed || 31; this.walkDist = rr(0, 80); this.cd = rr(0.9, 1.5); this.chargeCd = rr(1.5, 3.5);
    this.armour = { hp: o.armour || 14, max: o.armour || 14, broken: false };
    this.elite = true; this.name = 'FORSWORN'; this.engaged = false; this.ghost = this.hp; this.hitT = 9; this.tactics = 'melee';
    this.face = o.face !== undefined ? o.face : Math.PI / 2; this.row = rowOf(this.face); this.col = this.P.anim.idle.from;
  }
  get crackLvl() { const A = this.armour; if (A.broken) return 0; const f = A.hp / A.max; return f > 0.78 ? 0 : f > 0.52 ? 1 : f > 0.26 ? 2 : 3; }
  // a point of the rig on this frame (from the JSON): world x, ground y, height
  pt(name, col = this.col, row = this.row) {
    const q = this.P.json.points.rows[ROWS[row]][name][col];
    return { x: this.x + q[0], y: this.y + q[1], h: q[2] + this.z, front: q[3] };
  }
  interruptible() {
    const s = this.state;
    if (s === 'slam') return this.step < 4 || (this.step >= 6 && this.step <= 9);                 // not in the downswing
    if (s === 'sweep') return this.step < 3;
    if (s === 'wind' || s === 'charge') return true;
    return s !== 'stagger' && s !== 'daze';
  }
  begin(state) {
    this.state = state; this.t = 0; this.step = 0; this.stepT = 0; this.hitDone = false; this.lock = this.face; this.bladeA = undefined;
    const sq = BRUTE_SEQ[state]; if (sq && sq[0][2]) this.event(sq[0][2], Game);
  }
  // advance an attack's steps; returns false once they have run out
  advance(dt, G) {
    const sq = BRUTE_SEQ[this.state]; this.stepT += dt;
    while (this.step < sq.length && this.stepT >= sq[this.step][1]) {
      this.stepT -= sq[this.step][1]; this.step++;
      if (this.step < sq.length && sq[this.step][2]) this.event(sq[this.step][2], G);
    }
    return this.step < sq.length;
  }
  get frameNo() { const sq = BRUTE_SEQ[this.state]; return sq[Math.min(this.step, sq.length - 1)][0]; }
  turnTo(a, rate, dt) { this.face += clamp(angDiff(this.face, a), -rate * dt, rate * dt); }

  update(dt, G) {
    const P = G.player, A = this.P.anim; this.t += dt; this.animT += dt; this.hitT += dt; this.chargeCd -= dt;
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    if (!this.engaged && !this.dummy && !this.asleep && !this.hidden && P.alive && d < 240) this.engaged = true;
    this.ghost = this.ghost > this.hp && this.hitT > 0.5 ? Math.max(this.hp, this.ghost - this.maxHp * dt * 0.5) : Math.max(this.ghost, this.hp);
    // the rot smoulders: embers lift off the great shoulder, more as he winds up
    if ((this.emberT = (this.emberT || rr(0.2, 1)) - dt * (this.state === 'slam' || this.state === 'sweep' || this.state === 'wind' ? 4 : 1)) <= 0) {
      this.emberT = rr(0.35, 0.9); const s = this.pt('chest'); FX.ember(s.x + rr(-8, 4), s.y - s.h - rr(2, 12), 1, 10);
    }
    switch (this.state) {
      case 'idle': case 'chase': this.think(G, dt, d, ang); break;
      case 'slam': {
        if (this.step <= 2) this.turnTo(ang, 2.0, dt);
        if (this.step >= 6 && this.step <= 9) { this.jitter = (this.stepT < 0.05) ? 1 : 0; }                  // straining at the buried blade
        this.fric(dt, 0.002);
        if (this.step === 4 && !this.lunged) { this.lunged = true; this.vx = Math.cos(this.face) * 70; this.vy = Math.sin(this.face) * 70; }
        if (!this.advance(dt, G)) this.after(G, 1.1);
        break;
      }
      case 'sweep': {
        if (this.step <= 1) this.turnTo(ang, 2.4, dt);
        this.fric(dt, 0.003);
        if (this.step === 3 && !this.lunged) { this.lunged = true; this.vx = Math.cos(this.face) * 80; this.vy = Math.sin(this.face) * 80; }
        const was = this.bladeA;
        if (this.step >= 3 && this.step <= 6) this.sweepHit(G, was);
        if (!this.advance(dt, G)) this.after(G, 0.9);
        break;
      }
      case 'wind': {                                                                   // dropping the shoulder before the charge
        this.turnTo(ang, 3.0, dt); this.fric(dt, 0.002);
        if (!this.advance(dt, G)) { this.state = 'charge'; this.t = 0; this.lock = this.face; this.hitDone = false; this.runDist = 0; Audio2.play('swingHeavy', 0.5, { x: this.x, y: this.y }); }
        break;
      }
      case 'charge': this.charging(G, dt); break;
      case 'skid': this.fric(dt, 0.03); if (this.t > 0.55) this.after(G, 0.5); break;
      case 'hurt': case 'stagger': case 'daze': {
        this.fric(dt, 0.004);
        if (!this.advance(dt, G)) { this.state = 'chase'; this.t = 0; this.cd = Math.max(this.cd, 0.5); if (typeof AI !== 'undefined' && AI.done) AI.done(this, G, 'stun'); }
        break;
      }
      case 'stun': this.state = 'hurt'; this.t = 0; this.step = 0; this.stepT = 0; break;     // (the base class's stagger)
    }
    this.physics(dt, G);
    this.frame(G, dt);
  }
  // lumbering after him, choosing what to do
  think(G, dt, d, ang) {
    const P = G.player;
    if (this.dummy || !P.alive) { if (!this.hunt) this.fric(dt, 0.002); else if (Math.hypot(this.vx, this.vy) > 4) this.face = Math.atan2(this.vy, this.vx); return; }
    this.state = 'chase';
    const nav = G.nav(this.r), sees = d < 280 && nav.los(this.x, this.y, P.x, P.y);
    const front = Math.abs(angDiff(this.face, ang)) < 0.7;
    // in a pack he takes his turn like the rest (src/ai.js: attack tokens; waiting, he keeps out on his slot round the knight)
    const pack = this.tactics === 'melee' && typeof AI !== 'undefined' && AI.melee ? AI.melee(this, G, dt, this.speed, 70) : null;
    if (pack && !pack.go) {
      if (pack.s > 0) { this.turnTo(d < 175 ? pack.face : pack.a, 2.6, dt); this.steer(dt, pack.a, pack.s, Math.min(pack.acc, 260)); } else { this.fric(dt, 0.004); this.turnTo(ang, 2.2, dt); }
      return;
    }
    if (this.cd <= 0 && sees && P.state !== 'dead') {
      if (d < 56 && front) { this.begin(rnd() < 0.5 ? 'slam' : 'sweep'); this.lunged = false; return; }
      if (d < 50) { this.begin('sweep'); this.lunged = false; return; }
      if (d < 86 && front && rnd() < dt * 6) { this.begin('slam'); this.lunged = false; return; }
      if (d > 96 && d < 200 && this.chargeCd <= 0 && front && this.clearRun(G, ang, d)) { this.begin('wind'); return; }
    }
    if (d > 38) {
      const a = this.chase(G, dt); this.turnTo(a, 2.6, dt);
      const lag = Math.abs(angDiff(this.face, a));
      this.steer(dt, this.face, this.speed * (lag > 1 ? 0.35 : 1), 220);
    } else { this.fric(dt, 0.004); this.turnTo(ang, 2.2, dt); }
  }
  after(G, cd) { this.state = 'chase'; this.t = 0; this.cd = rr(cd, cd + 0.6); this.lunged = false; if (typeof AI !== 'undefined' && AI.done) AI.done(this, G, 'struck'); }
  // is the way to him clear for a run? (no walls, no edges, no fellows in the way)
  clearRun(G, a, d) {
    const A = G.arena;
    for (let k = 14; k < d; k += 8) { const x = this.x + Math.cos(a) * k, y = this.y + Math.sin(a) * k; if (A.blocked(x, y, this.r) || (A.pitNear && A.pitNear(x, y, this.r + 4))) return false; }
    return true;
  }
  charging(G, dt) {
    const P = G.player, A = G.arena, a = Math.atan2(P.y - this.y, P.x - this.x);
    this.lock += clamp(angDiff(this.lock, a), -0.5 * dt, 0.5 * dt); this.face = this.lock;
    const sp = Math.min(190, 60 + this.t * 420);
    this.vx = Math.cos(this.lock) * sp; this.vy = Math.sin(this.lock) * sp; this.runDist += sp * dt;
    if ((this.dustT = (this.dustT || 0) - dt) <= 0) { this.dustT = 0.07; FX.puff(this.x - Math.cos(this.lock) * 8, this.y, 2, 26, this.lock + Math.PI, '#5a4a40'); }
    const ax = this.x + Math.cos(this.lock) * (this.r + 5), ay = this.y + Math.sin(this.lock) * (this.r + 5);
    if (!this.hitDone && Math.hypot(P.x - this.x, P.y - this.y) < this.r + P.r + 4) {
      this.hitDone = true;
      if (P.hurt(G, 18, this.lock)) {                                            // bowled over: thrown back and down a beat
        P.vx = Math.cos(this.lock) * 420; P.vy = Math.sin(this.lock) * 420; P.t = -0.5;
        Cam.shake(0.55); Cam.kick(this.lock, 6); Audio2.play('hitHeavy', 0.7, { x: P.x, y: P.y }); FX.puff(P.x, P.y, 8, 50, this.lock, '#6a5644');
        Blood.spray(P.x, P.y, 14, this.lock, 0.5, 14, 200);
      }
      this.state = 'skid'; this.t = 0; this.chargeCd = rr(5, 7); return;
    }
    // he barrels through the lesser ones
    for (const o of G.enemies) {
      if (o === this || o.dead || o.hidden || o.mass >= 6) continue;
      if (Math.hypot(o.x - ax, o.y - ay) < o.r + 8) { const k = 260 / (o.mass || 1); o.vx = Math.cos(this.lock) * k + rr(-60, 60); o.vy = Math.sin(this.lock) * k; if (o.mass < 3) o.vz = 80; }
    }
    if (A.blocked(ax, ay, 4)) {                                                     // into a wall: he's dazed
      this.vx = -Math.cos(this.lock) * 40; this.vy = -Math.sin(this.lock) * 40;
      Cam.shake(0.6); Audio2.play('stoneLand', 0.8, { x: ax, y: ay }); Audio2.play('growl', 0.55, { x: this.x, y: this.y });
      FX.puff(ax, ay, 12, 46, this.lock + Math.PI, '#6a5c56'); FX.spark(ax, ay - 20, this.lock + Math.PI, 6, 120, '#ffc070');
      this.begin('daze'); this.chargeCd = rr(5, 7); return;
    }
    if (this.runDist > 230 || this.t > 1.5 || (A.pitNear && A.pitNear(ax, ay, 6))) { this.state = 'skid'; this.t = 0; this.chargeCd = rr(4.5, 6.5); }
  }
  // the sweep: the blade's tip goes round; whatever its sweep crosses within its reach is cut
  bladeNow() {
    const sq = BRUTE_SEQ.sweep, from = this.P.anim.sweep.from, i = this.step, f0 = sq[Math.min(i, sq.length - 1)][0], f1 = sq[Math.min(i + 1, sq.length - 1)][0];
    const u = clamp(this.stepT / sq[Math.min(i, sq.length - 1)][1], 0, 1), a = this.pt('tip', from + f0), b = this.pt('tip', from + f1);
    const x = lerp(a.x, b.x, u) - this.x, y = lerp(a.y, b.y, u) - this.y;
    return { a: Math.atan2(y, x), r: Math.hypot(x, y), x: this.x + x, y: this.y + y, h: lerp(a.h, b.h, u) };
  }
  sweepHit(G, was) {
    const B = this.bladeNow(); this.bladeA = B.a;
    if ((this.trailT = (this.trailT || 0) - 1) <= 0) { this.trailT = 1; FX.spark(B.x, B.y - B.h, B.a + Math.PI / 2, 1, 60, '#ffd8a0'); }
    if (this.hitDone || was === undefined || this.step > 5) return;
    const P = G.player, pa = Math.atan2(P.y - this.y, P.x - this.x), pd = Math.hypot(P.x - this.x, P.y - this.y);
    const sweep = angDiff(was, B.a), rel = angDiff(was, pa);
    const crossed = Math.sign(sweep) === Math.sign(rel) && Math.abs(rel) <= Math.abs(sweep) + 0.08;
    if (crossed && pd < Math.max(B.r, 26) + P.r + 4) {
      this.hitDone = true;
      if (P.hurt(G, 22, pa)) {
        FX.scratch && FX.scratch(P.x, P.y - 15, B.a + Math.PI / 2); FX.spark(P.x, P.y - 14, pa, 8, 220, '#ffc070');
        Audio2.play('hitHeavy', 0.8, { x: P.x, y: P.y }); Cam.kick(pa, 5);
      }
    }
  }
  // the blade comes down: what is under it is struck, a ring goes out over the floor, the stone cracks
  impact(G) {
    const t = this.pt('tip', this.P.anim.slam.from + 5), g = this.pt('guard', this.P.anim.slam.from + 5);
    // where the blade meets the floor: along the blade from the guard to the tip, where it reaches the ground
    const u = g.h > 0.5 ? clamp(g.h / Math.max(0.5, g.h - t.h), 0, 1) : 0, ix = lerp(g.x, t.x, u), iy = lerp(g.y, t.y, u);
    this.slamAt = { x: ix, y: iy };
    const P = G.player;
    // the blade's line from the hand to where it went in, and a little round it
    const hx = g.x, hy = g.y, vx = ix - hx, vy = iy - hy, L2 = vx * vx + vy * vy || 1, k = clamp(((P.x - hx) * vx + (P.y - hy) * vy) / L2, 0, 1);
    const dl = Math.hypot(P.x - (hx + vx * k), P.y - (hy + vy * k)), dr = Math.hypot(P.x - ix, P.y - iy);
    if (dl < 9 + P.r || dr < 22 + P.r) { const a = Math.atan2(P.y - iy, P.x - ix); if (P.hurt(G, 28, dr < 3 ? this.face : a)) { Audio2.play('hitHeavy', 0.7, { x: P.x, y: P.y }); P.t = Math.min(P.t, -0.15); } }
    else if (dr < 44 + P.r) { const a = Math.atan2(P.y - iy, P.x - ix); P.vx += Math.cos(a) * 120; P.vy += Math.sin(a) * 120; }       // the shock shoves him
    // and the lesser ones round it
    for (const o of G.enemies) if (o !== this && !o.dead && !o.hidden && Math.hypot(o.x - ix, o.y - iy) < 22 + o.r) { const a = Math.atan2(o.y - iy, o.x - ix); G.hitEnemy(null, o, { dmg: 20, kb: 240, heavy: true, death: 'chop', stop: 1 }, a, a); }
    G.hitstop = Math.max(G.hitstop, 4); Cam.shake(0.75); Cam.kick(this.face, 3);
    FX.ring(ix, iy, 4, 46, 0.4, '#d8c8b0'); FX.puff(ix, iy, 16, 60, null, '#6a5c56'); FX.spark(ix, iy - 2, this.face, 12, 240, '#ffd08a'); FX.spark(ix, iy - 2, this.face + Math.PI, 6, 160, '#ff8a3a');
    Light.flash(ix, iy - 6, 70, '255,180,110', 0.22);
    Audio2.play('slam', 0.85, { x: ix, y: iy }); Audio2.play('clang', 0.55, { x: ix, y: iy });
    G.decals.push(new BruteScar(ix, iy, this.face));
    for (let n = 0; n < 6; n++) { const a = rr(0, TAU), s = rr(30, 90); FX.dust.push({ x: ix, y: iy, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rr(40, 110), r: rr(1, 2), life: 0.5, max: 0.5, col: '#4a4650' }); }
  }
  event(name, G) {
    const at = { x: this.x, y: this.y };
    if (name === 'tell') {                                       // the glint off the raised point, a deep growl, his eyes flare
      const t = this.pt('tip', this.P.anim[this.state === 'wind' ? 'charge' : this.state].from + this.frameNo);
      if (this.state !== 'wind') { FX.glint(t.x, t.y - t.h, 9, 0.28, 'steel'); Light.flash(t.x, t.y - t.h, 34, '255,220,170', 0.18); Audio2.play('glint', 0.8, at); }
      const hp = this.headPoint(); if (hp) { FX.glint(hp.x, hp.y, 4, 0.3, 'eye'); Light.flash(hp.x, hp.y, 18, '200,80,30', 0.14); }
      Audio2.play('growl', 0.55, at);
    } else if (name === 'roar') {
      Audio2.play('bossRoar', 0.8, at); Cam.shake(0.25);
      const hp = this.headPoint(); if (hp) { Light.flash(hp.x, hp.y, 24, '200,80,30', 0.18); FX.ring(hp.x, hp.y, 4, 22, 0.3, '#a8583a'); }
    } else if (name === 'swing') { Audio2.play('swingHeavy', 0.55, at); FX.puff(this.x, this.y, 5, 30, this.face + Math.PI, '#5a4a40'); }
    else if (name === 'impact') this.impact(G);
    else if (name === 'strain') { const s = this.slamAt || at; FX.puff(s.x, s.y, 3, 18, null, '#5a5058'); FX.spark(s.x, s.y - 1, rr(0, TAU), 2, 70, '#ffb070'); Audio2.play('grind', 1.3, { x: s.x, y: s.y }); }
    else if (name === 'free') { const s = this.slamAt || at; FX.puff(s.x, s.y, 8, 40, null, '#6a5c56'); Audio2.play('rock', 0.8, { x: s.x, y: s.y }); for (let k = 0; k < 4; k++) FX.dust.push({ x: s.x, y: s.y, z: 1, vx: rr(-40, 40), vy: rr(-20, 20), vz: rr(60, 120), r: 1, life: 0.5, max: 0.5, col: '#5a5058' }); }
  }
  // the sheet's frame for what he is doing
  frame(G, dt) {
    const A = this.P.anim, sp = Math.hypot(this.vx, this.vy), st = this.state;
    if (st === 'slam' || st === 'sweep') this.col = A[st].from + this.frameNo;
    else if (st === 'wind') this.col = A.charge.from + this.frameNo;
    else if (st === 'charge') { this.walkDist += sp * dt; this.col = A.run.from + Math.floor((this.walkDist / 60 % 1) * A.run.n); }
    else if (st === 'skid') this.col = A.charge.from + 2;
    else if (st === 'hurt') this.col = A.hurt.from + this.frameNo;
    else if (st === 'stagger' || st === 'daze') this.col = A.stagger.from + this.frameNo;
    else if (sp > 7) {
      const was = Math.floor(this.walkDist / 36);
      this.walkDist += sp * dt; this.col = A.walk.from + Math.floor((this.walkDist / 72 % 1) * A.walk.n);
      if (Math.floor(this.walkDist / 36) !== was) {                              // a heavy footfall
        Audio2.play('step', 0.62, { x: this.x, y: this.y }); FX.puff(this.x + rr(-5, 5), this.y + 1, 2, 12);
        if (Math.hypot(G.player.x - this.x, G.player.y - this.y) < 120) Cam.shake(0.05);
      }
      // the dragged point scrapes the floor: sparks, now and then a grind
      const t = this.pt('tip');
      if (t.h < 3 && (this.scrT = (this.scrT || 0) - dt) <= 0) { this.scrT = rr(0.07, 0.2); FX.spark(t.x, t.y - t.h, Math.atan2(this.vy, this.vx) + Math.PI + rr(-0.6, 0.6), rnd() < 0.3 ? 2 : 1, rr(50, 110), '#ffcf8a'); if (rnd() < 0.15) Audio2.play('grind', 1.8, { x: t.x, y: t.y, vol: 0.4 }); }
    } else this.col = A.idle.col(this.animT);
    if (st !== 'charge' && st !== 'skid') this.row = rowOf(this.face);
    else this.row = rowOf(this.lock);
  }

  // ---------------------------------------------------------------- getting hit
  // which side a blow comes from: his left is the plate (the way he faces, turned a quarter to the left on screen)
  plated(away) { if (this.armour.broken) return false; const rel = angDiff(this.face, away + Math.PI); return rel < -0.18 && rel > -2.8; }
  hurt(G, A, cut, away) {
    if (this.dead) return false;
    const pierce = A.weapon === 'spear' || A.death === 'impale', big = !!(A.heavy || A.finisher || A.charged), crush = A.death === 'crush';
    const plate = this.plated(away);
    let dmg = A.dmg;
    if (A.headshot) dmg = Math.min(dmg, 90);                                        // (a javelin in the face hurts; it doesn't fell him)
    this.engaged = true; this.hitT = 0;
    if (this.asleep || this.dummy) { /* the generator wakes him */ }
    const s = this.pt('shL'), sx = s.x, sy = s.y - s.h;
    if (plate) {
      const chip = pierce ? 2 : Math.max(1, A.dmg / 8) + (crush ? 1.5 : 0) + (A.charged ? 1 : 0);
      if (!pierce) dmg = Math.max(1, Math.round(dmg * 0.35));
      this.armour.hp -= chip;
      // it rings off the steel: sparks, a clang, no blood (but for a javelin through it)
      FX.spark(sx, sy, away + Math.PI + rr(-0.5, 0.5), big ? 14 : 9, big ? 260 : 200, '#fff0c8'); FX.spark(sx, sy, away + Math.PI, 5, 150, '#ffb050');
      FX.glint(sx, sy, big ? 8 : 6, 0.18, 'steel'); Light.flash(sx, sy, 34, '255,230,190', 0.12);
      Audio2.play('clang', big ? 0.75 : 0.95, { x: sx, y: sy });
      if (this.armour.hp <= 0) this.breakPlate(G, away);
    }
    this.hp -= dmg;
    this.flashF = big ? 4 : 3; this.jitter = 1;
    if (!plate || pierce) {
      this.wounds = Math.min(2, this.wounds + 0.3 + dmg / 50);
      const z = A.z || this.hitZ, spray = away + angDiff(away, cut) * 0.55, size = 1.3;
      Blood.spray(this.x, this.y, z, spray, 0.42, (big ? 34 : 20) * size, big ? 230 : 170);
      Blood.spray(this.x, this.y, z, cut, 0.25, (big ? 10 : 6) * size, 260, { vzMin: 40, vzMax: 90 });
      Blood.mistPuff(this.x, this.y, z, spray, big ? 7 : 4);
      if (rnd() < (big ? 0.7 : 0.25)) Gore.chunk(this.x, this.y, z, spray, rr(60, 140), { bleed: 0.8 });
    }
    // he barely moves for a light blow; a heavy one rocks him, and stops him if he isn't mid-strike
    const k = (A.kb || 120) / this.mass * (big ? 1 : 0.5);
    if (this.state !== 'charge') { this.vx += Math.cos(away) * k; this.vy += Math.sin(away) * k; }
    this.tilt = (Math.cos(away) >= 0 ? 1 : -1) * (big ? 0.12 : 0.05);
    if (this.hp <= 0) { this.dead = true; this.die(G, A, cut, away); G.onKill(this, A); return true; }
    if (this.state !== 'stagger' && big && this.interruptible() && this.hitT0 === undefined || (big && this.interruptible() && this.state !== 'stagger' && Game.time - this.hitT0 > 2.4)) { this.hitT0 = Game.time; this.begin('hurt'); this.lunged = false; }   // (then he shrugs off the next ones for a while)
    return false;
  }
  stagger(t) { if (this.interruptible() && this.state !== 'stagger') this.begin('hurt'); }       // (others' heavy effects)
  // the plate gives: it tears off and falls, he reels and roars, and that side is bare
  breakPlate(G, away) {
    const A = this.armour; if (A.broken) return; A.broken = true; A.hp = 0;
    const s = this.pt('shL'), c = this.pt('chest');
    this.P.sheet = this.P.broken;
    G.hazards.push(new BrutePlate(this, 'pauldron', s.x, s.y, s.h, away));
    G.hazards.push(new BrutePlate(this, 'breastplate', (s.x + c.x) / 2, (s.y + c.y) / 2, c.h, away + rr(-0.6, 0.6)));
    FX.spark(s.x, s.y - s.h, away, 20, 280, '#fff0c8'); FX.spark(s.x, s.y - s.h, away + Math.PI, 10, 200, '#ffb050'); FX.ring(s.x, s.y - s.h, 3, 30, 0.3, '#e8e0d0');
    Light.flash(s.x, s.y - s.h, 60, '255,230,190', 0.25); Cam.shake(0.5); G.hitstop = Math.max(G.hitstop, 7);
    Audio2.play('clang', 0.6, { x: s.x, y: s.y }); Audio2.play('gateHit', 1.4, { x: s.x, y: s.y });
    Blood.spray(this.x, this.y, s.h, away, 0.6, 26, 200);
    this.begin('stagger'); this.lunged = false; this.vx = Math.cos(away) * 60; this.vy = Math.sin(away) * 60;
  }
  die(G, A, cut, away) {
    const row = this.row, from = this.P.anim.death.from;
    // the sword goes: it falls from his hand and lies where it fell
    const g = this.pt('guard'), t = this.pt('tip');
    G.hazards.push(new BruteSword(g.x, g.y, Math.max(6, g.h), Math.atan2(t.y - g.y, t.x - g.x), away));
    // what he carried: coins, and better odds of something worth having than the rest
    const depth = (Game.run && Game.run.depth) || (Gen.floor && Gen.floor.depth) || 3;
    // (loot.js's Loot.kill already throws an elite's handful of coins on a floor: only if it doesn't, here)
    const lootCoins = typeof Loot !== 'undefined' && Loot.kill && /elite/.test(String(Loot.kill));
    try { if (!lootCoins && typeof Coins !== 'undefined' && Coins.drop) Coins.drop(this.x, this.y, 6 + Math.floor(depth * 1.2) + Math.floor(rnd() * 5), { z: 18, spread: 0.8 }); } catch (e) { console.warn(e); }
    try {
      if (typeof Loot !== 'undefined' && Loot.drop && Loot.roll && (Loot.forced || (Loot.onFloor && Loot.onFloor())) && Loot.rng()() < 0.5)
        Loot.drop(G.arena, this.x, this.y, Loot.roll(Loot.rng(), Loot.rng()() < 0.3 ? 'relic' : 'iron', depth), true);
    } catch (e) { console.warn(e); }
    FX.ember(this.x, this.y - this.z - 30, 16, 40);                               // the fire in the rot goes out
    Audio2.play('die', 0.6, { x: this.x, y: this.y }); Audio2.play('growl', 0.5, { x: this.x, y: this.y });
    const decisive = A.heavy || A.finisher || A.death === 'crush' || A.death === 'chop' || A.headshot || A.style;
    if (decisive && rnd() < 0.8) {
      // cut apart, from the first frame of his fall (the sword already gone from his hand)
      const fr = this.P.sheet.frame(from, row);
      Gore.kill(G, this, fr, this.ax, this.ay, A, cut, away, { size: this.goreSize, band: this.band, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
      for (let k = 0; k < 8; k++) Gore.chunk(this.x, this.y, 24, away + rr(-1.4, 1.4), rr(60, 200), { bleed: 1 });
      Blood.spray(this.x, this.y, 30, away, 0.9, 60, 260); Blood.splat(this.x, this.y, 9);
      Cam.shake(0.7);
    } else G.hazards.push(new BruteFall(this, away));
  }

  // ---------------------------------------------------------------- drawing
  drawShadow(c) { if (!this.hidden) this.P.shadow.draw(c, 0, 0, this.x, this.y, this.state === 'charge' ? { sx: 1.1 } : null); }
  drawSprite(c, o = {}) {
    let x = this.x;
    if (this.jitter > 0) x += Game.frame % 2 ? 1 : -1;
    const opt = Object.assign({ rot: this.tilt }, o), S = this.P.sheet, L = this.crackLvl, y = this.y - this.z;
    this.drawStuck(c, false);
    S.draw(c, this.col, this.row, x, y, opt);
    if (L > 0 && this.P.cracks[L]) this.P.cracks[L].draw(c, this.col, this.row, x, y, opt);
    this.drawStuck(c, true);
    if (this.flashF > 0) S.draw(c, this.col, this.row, x, y, Object.assign({}, opt, { tint: '#e8cfc0', alpha: this.flashF >= 3 ? 0.6 : 0.28 }));
  }
}

// ------------------------------------------------------------------ what he leaves
// he comes down on his face (the death frames), bleeding out, and lies there until the bodies fade
class BruteFall {
  constructor(e, away) {
    this.x = e.x; this.y = e.y; this.row = e.row; this.S = e.P.sheet; this.L = e.crackLvl; this.cracks = e.P.cracks; this.A = e.P.anim.death; this.t = 0; this.rest = 0;
    this.away = away; this.thud = false; this.stuck = e.stuck && e.stuck.length ? e.stuck.map(s => e.stuckNow(s)) : null;
    if (this.stuck) e.spearsOut = true;
  }
  update(dt, G) {
    this.t += dt;
    const i = this.A.index(this.t);
    if (this.t < 2.4 && rnd() < dt * 30) { const h = i < 4 ? 34 - i * 5 : 6; Blood.drop(this.x + rr(-4, 4), this.y + rr(-2, 2), h, Math.cos(this.away) * rr(20, 80) + rr(-20, 20), rr(-20, 20), rr(30, 90), rr(0.3, 0.8)); }
    if (i >= 6 && !this.thud) {                                                     // he hits the floor
      this.thud = true; Cam.shake(0.4); Audio2.play('stoneLand', 0.7, { x: this.x, y: this.y }); Audio2.play('splat', 0.8, { x: this.x, y: this.y });
      FX.puff(this.x, this.y + 10, 10, 40); Blood.splat(this.x, this.y + 8, 6); Blood.spray(this.x, this.y + 8, 4, rr(0, TAU), Math.PI, 30, 120, { vzMin: 30, vzMax: 90 });
      if (this.stuck) { for (const s of this.stuck) Javelin.fallFrom(G, { x: this.x, y: this.y, z: 0 }, s); this.stuck = null; }
    }
    if (this.t > this.A.total) {
      this.rest += dt;
      if (this.rest < 6 && rnd() < dt * 10) Blood.floor.deposit(Math.round(this.x + rr(-8, 8)), Math.round(this.y + rr(0, 14)), 0.6, Blood.time);
    }
    return this.rest < TUNE.bodyLife + 1.5;
  }
  draw(c) {
    const col = this.A.from + this.A.index(this.t), f = clamp(1 - (this.rest - TUNE.bodyLife) / 1.5, 0, 1), o = f < 1 ? { alpha: f } : undefined;
    this.S.draw(c, col, this.row, this.x, this.y, o);
    if (this.L > 0 && this.cracks[this.L]) this.cracks[this.L].draw(c, col, this.row, this.x, this.y, o);
  }
}

// the greatsword, dropped: it falls from his hand, rings on the stone and lies there
class BruteSword {
  constructor(x, y, z, a, away) {
    this.x = x; this.y = y; this.z = z; this.vz = 40; this.vx = Math.cos(away) * 30; this.vy = Math.sin(away) * 20; this.a = a; this.t = 0; this.ground = false;
    this.k = ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16; this.bounce = 0;
  }
  update(dt, G) {
    this.t += dt;
    if (!this.ground) {
      this.vz -= 520 * dt; this.z += this.vz * dt; const m = G.arena.move ? null : null;
      if (!G.arena.blocked(this.x + this.vx * dt, this.y + this.vy * dt, 3)) { this.x += this.vx * dt; this.y += this.vy * dt; }
      if (this.z <= 0) {
        this.z = 0;
        Audio2.play('clang', this.bounce ? 0.8 : 0.6, { x: this.x, y: this.y }); FX.spark(this.x, this.y, rr(0, TAU), this.bounce ? 3 : 7, 140, '#ffd8a0'); FX.puff(this.x, this.y, 4, 24);
        if (this.bounce++ < 1) { this.vz = 70; this.vx *= 0.4; this.vy *= 0.4; this.k = (this.k + (rnd() < 0.5 ? 1 : 15)) % 16; }
        else this.ground = true;
      }
    } else if ((this.gl = (this.gl || rr(2, 5)) - dt) <= 0) {                       // now and then the edge catches the light
      this.gl = rr(3, 7); const P = Game.player; if (P && Math.hypot(P.x - this.x, P.y - this.y) < 200) FX.glint(this.x + rr(-10, 10), this.y - 2, 4, 0.2, 'steel');
    }
    return true;
  }
  draw(c) { const S = BrutePack().sword; S.draw(c, this.k, 0, this.x, this.y - this.z); }
}

// a piece of his plate, torn off: it flies, tumbles, rings on the floor and lies there
class BrutePlate {
  constructor(e, piece, x, y, h, away) {
    const fr = BrutePack().json.debris.pieces[piece];
    this.frames = fr; this.i = Math.floor(rnd() * fr.length); this.x = x; this.y = y; this.z = Math.max(4, h); this.ground = false; this.t = 0;
    const a = away + rr(-0.5, 0.5), s = rr(70, 120); this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s * 0.7; this.vz = rr(110, 160); this.flip = 0; this.n = 0;
  }
  update(dt, G) {
    this.t += dt;
    if (this.ground) return true;
    this.vz -= 520 * dt; this.z += this.vz * dt;
    if (!G.arena.blocked(this.x + this.vx * dt, this.y + this.vy * dt, 3)) { this.x += this.vx * dt; this.y += this.vy * dt; } else { this.vx *= -0.4; this.vy *= -0.4; }
    if ((this.flip += dt) > 0.07) { this.flip = 0; this.i = (this.i + 1) % this.frames.length; }
    if (this.z <= 0) {
      this.z = 0; Audio2.play('clang', 1.1 + this.n * 0.15, { x: this.x, y: this.y }); FX.spark(this.x, this.y, rr(0, TAU), 4, 120, '#fff0c8'); FX.puff(this.x, this.y, 3, 20);
      if (this.n++ < 1) { this.vz = 60; this.vx *= 0.45; this.vy *= 0.45; } else this.ground = true;
    }
    return true;
  }
  draw(c) { BrutePack().debris.draw(c, this.frames[this.i], 0, this.x, this.y - this.z); }
}

// where the blade went into the floor: a split in the stone, glowing a moment from the blow, the chips round it
class BruteScar {
  constructor(x, y, a) {
    this.x = Math.round(x); this.y = Math.round(y); this.t = 0; this.lines = [];
    const n = 6;
    for (let k = 0; k < n; k++) {
      let ang = a + (k - (n - 1) / 2) * 0.9 + rr(-0.25, 0.25), px = 0, py = 0; const L = rr(7, 15), pts = [[0, 0]];
      for (let j = 0; j < L; j += 2) { ang += rr(-0.5, 0.5); px += Math.cos(ang) * 2; py += Math.sin(ang) * 1.3; pts.push([Math.round(px), Math.round(py)]); }
      this.lines.push(pts);
    }
  }
  update(dt) { this.t += dt; return this.t < TUNE.bloodLife + TUNE.bloodFade; }
  draw(c) {
    const f = clamp(1 - (this.t - TUNE.bloodLife) / TUNE.bloodFade, 0, 1), hot = clamp(1 - this.t / 1.2, 0, 1);
    c.globalAlpha = f * 0.85; c.fillStyle = '#100a0c'; c.fillRect(this.x - 2, this.y - 1, 5, 3); c.fillRect(this.x - 1, this.y - 2, 3, 5);
    for (const pts of this.lines) for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      c.globalAlpha = f * (i > pts.length - 3 ? 0.5 : 0.85); c.fillStyle = '#140c0e'; c.fillRect(this.x + x, this.y + y, 1, 1);
      c.globalAlpha = f * 0.4; c.fillStyle = '#9a8a7a'; c.fillRect(this.x + x, this.y + y - 1, 1, 1);
      if (hot > 0 && i < pts.length - 2) { c.globalAlpha = Math.min(1, hot * 1.3); c.fillStyle = hot > 0.6 ? '#ffb050' : hot > 0.3 ? '#e8602a' : '#a02a14'; c.fillRect(this.x + x, this.y + y, 1, 1); }
    }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ his name plate: over him, once he's engaged
const BruteHUD = {
  fade: new Map(), shown: [],
  draw(G, c) {
    if (!G.player || G.cine) return;
    const live = G.enemies.filter(e => e instanceof Brute && e.engaged && !e.dead && !e.hidden);
    for (const e of this.shown) if (e.dead && !live.includes(e) && !this.fade.has(e)) this.fade.set(e, 0);
    this.shown = live;
    const list = live.slice();
    for (const [e, t] of this.fade) { if (t > 0.8 || !G.enemies.length && t > 0.8) this.fade.delete(e); else { this.fade.set(e, t + 1 / 60); list.push(e); } }
    for (const e of list) {
      const a = e.dead ? clamp(1 - (this.fade.get(e) || 0) / 0.8, 0, 1) : clamp((e.plateT = (e.plateT || 0) + 1 / 60) / 0.3, 0, 1);
      const hp = e.headPoint() || { x: e.x, y: e.y - 56 };
      const sx = Math.round(hp.x - Cam.fx), sy = Math.round(Math.min(hp.y - 9, e.y - 50) - Cam.fy) - 8;
      if (sx < -40 || sx > W + 40 || sy < -10 || sy > H + 10) continue;
      this.plate(c, e, sx, sy, a);
    }
  },
  plate(c, e, x, y, a) {
    const R = (col, X, Y, w, h) => { c.fillStyle = col; c.fillRect(X, Y, w, h); }, w = 40, x0 = x - w / 2, f = clamp(e.hp / e.maxHp, 0, 1), g = clamp(e.ghost / e.maxHp, 0, 1);
    c.globalAlpha = a;
    // the name, small, over the bar
    if (typeof UI !== 'undefined' && UI.text) UI.text(c, e.name, x, y - 2, { font: 'tiny', size: 8, align: 'center', col: '#d8c8a8', outline: '#0a070c' });
    // the bar: an iron housing with a little horned cap at each end
    R('#0a070c', x0 - 1, y, w + 2, 5); R('#433d4d', x0, y, w, 1); R('#1c0509', x0, y + 1, w, 3);
    const fw = Math.round(w * f), gw = Math.round(w * g);
    if (gw > fw) R('#c8b8a0', x0 + fw, y + 1, gw - fw, 3);
    if (fw > 0) { R('#b9241f', x0, y + 1, fw, 1); R('#8d1318', x0, y + 2, fw, 1); R('#5a0b11', x0, y + 3, fw, 1); }
    if (e.hitT < 0.08 && fw > 0) R('#e9dfc4', x0, y + 1, fw, 1);
    for (const s of [-1, 1]) { const cx = s < 0 ? x0 - 3 : x0 + w + 1; R('#0a070c', cx, y - 1, 2, 7); R('#6a6471', cx + (s < 0 ? 1 : 0), y, 1, 5); R('#0a070c', cx + (s < 0 ? -1 : 2), y - 2, 1, 2); }
    // his plate: a steel line under the bar for what's left of it; gone, a broken red mark
    const A = e.armour, ay = y + 5;
    if (!A.broken) { const aw = Math.max(1, Math.round((w - 8) * A.hp / A.max)); R('#0a070c', x0 + 3, ay, w - 6, 3); R('#27222e', x0 + 4, ay + 1, w - 8, 1); R('#93a2b6', x0 + 4, ay + 1, aw, 1); R('#dbe2ea', x0 + 4, ay + 1, Math.min(aw, 3), 1); }
    else { R('#0a070c', x0 + 3, ay, 9, 3); R('#5a0b11', x0 + 4, ay + 1, 3, 1); R('#5a0b11', x0 + 8, ay + 1, 3, 1); }
    c.globalAlpha = 1;
  },
};
{
  // the HUD is replaced by ui.js after this file loads: wrap whichever Game.hud is in place when the page has loaded
  const wrap = () => { const h = Game.hud; if (h && !h._brute) { const f = function (c) { const r = h.call(this, c); try { BruteHUD.draw(this, c); } catch (err) { console.warn(err); } return r; }; Object.assign(f, h); f._brute = true; Game.hud = f; } };
  if (typeof document !== 'undefined' && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrap); else setTimeout(wrap, 0);
  const upd = Brute.prototype.update; Brute.prototype.update = function (dt, G) { if (!Game.hud._brute) wrap(); return upd.call(this, dt, G); };

  // lab key N: one near the knight
  const keys0 = Game.sandboxKeys;
  Game.sandboxKeys = function () {
    const r = keys0.apply(this, arguments);
    if (this.lab && Input.pressed.has('KeyN')) this.spawnAround((x, y) => { const e = new Brute(x, y, { hp: 260 }); e.face = Math.atan2(this.player.y - y, this.player.x - x); return e; }, 1, 110, 150);
    return r;
  };
}

// ------------------------------------------------------------------ in the dungeon: rare early, more common deep
// Costs 3 of a room's budget; its weight grows with depth. The spawn hook keeps it an elite: at most one in a room, and on a
// floor at most one at depth 3-5, two at 6-7, four at 8-9, five from 10 (an extra one becomes a demon).
Gen.bestiary.push({ name: 'brute', min: 3, cost: 3, w: d => d < 3 ? 0 : d < 6 ? 0.55 + (d - 3) * 0.2 : d < 8 ? 1.3 + (d - 6) * 0.6 : Math.min(5, 3.2 + (d - 8) * 0.4),
  make: (x, y, d) => new Brute(x, y, { hp: Math.round(200 + 20 * Math.min(d, 15)), armour: 12 + Math.min(8, d) }) });
{
  const seen = new WeakMap();
  Gen.hooks.spawn.push((q, r, list) => {
    const n0 = seen.get(r) || 0, depth = Gen._layDepth || 3, cap = depth < 6 ? 1 : depth < 8 ? 2 : depth < 10 ? 4 : 5;
    let n = n0, inRoom = 0;
    const demon = Gen.bestiary.find(e => e.name === 'demon');
    for (let i = 0; i < list.length; i++) {
      if (list[i].name !== 'brute') continue;
      if (inRoom >= 1 || n >= cap || q.kind === 'entry') { if (demon) list[i] = { name: 'demon', make: demon.make, x: list[i].x, y: list[i].y }; else list.splice(i--, 1); continue; }
      inRoom++; n++;
    }
    seen.set(r, n);
  });
  // (the hook isn't told the depth: catch it from the layout call)
  const lay0 = Gen.lay;
  Gen.lay = function (depth) { Gen._layDepth = depth; return lay0.apply(this, arguments); };
}

// ------------------------------------------------------------------ the test
// the brute in the entry hall: the knight goes at his armoured side (sparks, a third of the damage, the cracks), breaks the
// plate with heavy blows (it tears off, he staggers and roars), then rolls round to the flesh, keeps out of the slam and cuts
// him down when the sword is stuck
TESTS.brute = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 470, weapon: 'sword' }); this.label = 'TEST  the brute'; this.sub = 'plate sparks and cracks; it breaks off; slam (stuck), sweep, charge; he falls, the sword left';
  const P = this.player; this.showItems = false;
  const b = new Brute(480, 380, { hp: 220, armour: 12 }); b.face = Math.PI / 2; b.cd = 1.2; b.chargeCd = 0.5; b.engaged = true; this.enemies.push(b);
  this.brute = b; let ph = 0, t0 = 0, next = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 };
    if (b.dead) { if (t - (this.deadT = this.deadT || t) > 0.5) goTo(b.x + 40, b.y + 30); return; }
    aimAt(b.x, b.y - 20);
    const d = Math.hypot(b.x - P.x, b.y - P.y), side = b.face - Math.PI / 2;      // his armoured side
    const dodge = (b.state === 'slam' && b.step >= 2 && b.step <= 3 && b.stepT > 0.18) || (b.state === 'sweep' && b.step === 2 && b.stepT > 0.18) || (b.state === 'wind' && b.step === 2 && b.stepT > 0.15);
    if (dodge && P.state !== 'roll' && d < 120) { const a = Math.atan2(P.y - b.y, P.x - b.x) + (b.state === 'wind' ? 1.4 : 0.4); S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); return; }
    if (P.state === 'roll') return;
    if (ph === 0) { if (t > 1.6) ph = 1; return; }                                     // he sees him and comes
    if (ph === 1) {                                                                   // at the plate: light blows, then heavies
      const tx = b.x + Math.cos(side) * 30, ty = b.y + Math.sin(side) * 24;
      if (Math.hypot(tx - P.x, ty - P.y) > 8) goTo(tx, ty);
      else if (t > next) { if (b.armour.hp > b.armour.max * 0.45) { press('attack'); next = t + 0.3; } else { press('heavy'); next = t + 0.55; } }
      if (b.armour.broken) { ph = 2; t0 = t; }
      return;
    }
    // the plate is off: in at him, and hard when the blade is stuck
    const stuck = b.state === 'slam' && b.step >= 6;
    if (d > 30) goTo(b.x + Math.cos(side) * 26, b.y + Math.sin(side) * 22);
    if (d < 44 && t > next) { press(stuck ? 'heavy' : 'attack'); next = t + (stuck ? 0.5 : 0.3); }
  };
};

// a line-up to look at him by: the knight, a demon and a brute standing still, and a second brute going through his attacks
// on the empty floor beside them (he can't hurt the knight here)
TESTS.brutelook = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 440, py: 470, weapon: 'sword' }); this.label = 'TEST  the brute: a line-up'; this.sub = 'knight, demon, brute; a second brute slams, sweeps and charges';
  const P = this.player; P.invuln = true; P.face = Math.PI / 2;
  const d = new Demon(470, 470, { dummy: true }); d.face = Math.PI / 2; this.enemies.push(d);
  const b = new Brute(505, 472, { dummy: true }); b.face = Math.PI / 2; b.engaged = true; this.enemies.push(b);
  const c = new Brute(470, 380, {}); c.face = Math.PI / 2; c.engaged = true; c.cd = 0.6; this.enemies.push(c); this.brute2 = c;
  const seq = ['slam', 'sweep', 'wind', 'slam', 'sweep']; let k = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(470, 380); c.x = clamp(c.x, 420, 520); c.y = clamp(c.y, 340, 400);
    if ((c.state === 'chase' || c.state === 'idle') && c.cd <= 0) { c.face = Math.PI / 2 + (k % 3 - 1) * 0.6; c.begin(seq[k++ % seq.length]); c.lunged = false; c.chargeCd = 9; }
    else if (c.state === 'chase') { c.vx = 0; c.vy = 0; }
  };
};
