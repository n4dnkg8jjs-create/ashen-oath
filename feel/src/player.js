// FEEL — the knight, played on the sprite pack's sheets (idle / walk / run / roll / attack in 8 directions).
// The sheet's own timings drive everything: the strike frame is where damage lands, the roll's
// tumble frames are the i-frames, contact frames place footprints. Weapon slashes are baked into
// the frames, so nothing is drawn over them.
'use strict';

// Per-weapon combat data. ms: frame durations of the 6 attack frames for that hit (the sheet's own
// timing is the first entry; later hits shave the wind-up since the weapon is already moving).
// chain: frame index from which a buffered attack starts the next hit; rollCancel / walkOut likewise.
const WEAPONS = {
  sword: {
    hit: 'arc', reach: 34, half: 1.3, chain: 3, rollCancel: 3, walkOut: 5, charge: 0, death: 'sweep',
    combo: [
      { ms: [100, 45, 55, 80, 105, 130], dmg: 12, kb: 90, lunge: 150, shake: 0.18, kick: 2 },
      { ms: [55, 40, 50, 80, 105, 130], dmg: 12, kb: 90, lunge: 150, shake: 0.18, kick: 2 },
      { ms: [125, 50, 60, 100, 140, 175], dmg: 24, kb: 330, lunge: 200, stop: 3, shake: 0.38, kick: 3.5, finisher: true },
    ],
    heavy: { ms: [110, 40, 50, 85, 115, 150], dmg: 30, kb: 390, lunge: 250, stop: 4, shake: 0.55, kick: 4.5, heavy: true },
  },
  flail: {
    hit: 'slam', reach: 22, radius: 20, chain: 5, rollCancel: 4, walkOut: 5, charge: 2, death: 'crush',
    combo: [
      { ms: [140, 70, 70, 70, 60, 160], dmg: 22, kb: 270, lunge: 110, stop: 2, shake: 0.36, kick: 3, finisher: true },
      { ms: [100, 55, 60, 65, 60, 170], dmg: 26, kb: 300, lunge: 110, stop: 3, shake: 0.42, kick: 3.5, finisher: true },
    ],
    heavy: { ms: [120, 60, 60, 60, 60, 180], dmg: 40, kb: 420, lunge: 90, stop: 5, shake: 0.6, kick: 5, heavy: true, quake: 44 },
  },
  halberd: {
    hit: 'chop', reach: 40, width: 12, chain: 4, rollCancel: 4, walkOut: 5, charge: 1, death: 'chop',
    combo: [
      { ms: [160, 90, 50, 80, 110, 150], dmg: 20, kb: 230, lunge: 110, stop: 2, shake: 0.3, kick: 3 },
      { ms: [110, 80, 50, 80, 110, 150], dmg: 28, kb: 320, lunge: 140, stop: 3, shake: 0.42, kick: 4, finisher: true },
    ],
    heavy: { ms: [140, 70, 45, 90, 120, 160], dmg: 42, kb: 420, lunge: 170, stop: 5, shake: 0.6, kick: 5, heavy: true, quake: 36 },
  },
  spear: {
    hit: 'throw', chain: 5, rollCancel: 3, walkOut: 4, charge: 1, death: 'impale',
    combo: [{ ms: [150, 60, 60, 90, 110, 140], dmg: 30, kb: 330, stop: 5, shake: 0.42, kick: 4 }],
    heavy: { ms: [120, 50, 55, 90, 110, 140], dmg: 46, kb: 460, stop: 6, shake: 0.6, kick: 5, heavy: true, pierce: 3, speed: 1.4 },
  },
};
const WEAPON_ORDER = ['sword', 'flail', 'halberd', 'spear'];

class Knight {
  constructor(x, y, weapon = 'sword') {
    this.x = x; this.y = y; this.z = 0; this.vx = 0; this.vy = 0; this.r = 6;
    this.hp = 100; this.maxHp = 100; this.alive = true; this.h = 34;
    this.state = 'move'; this.t = 0; this.animT = 0; this.dist = 0;
    this.face = Math.PI / 2; this.aim = Math.PI / 2; this.moveDir = Math.PI / 2; this.row = 0;
    this.iframes = 0; this.flash = 0; this.rollCd = 0; this.bloodFeet = 0; this.slow = 0;
    this.combo = 0; this.hitSet = new Set(); this.cur = null; this.charge = 0; this.charged = false;
    this.anim = 'idle'; this.col = 0; this.atkIdx = 0;
    this.setWeapon(weapon);
  }
  setWeapon(w) {
    this.weapon = w; this.W = WEAPONS[w]; this.S = Pack.knight[w];
    // an Anim for every hit: the sheet's attack strip with that hit's timing
    const base = this.S.json.animations.attack;
    for (const A of [...this.W.combo, this.W.heavy]) A.anim = new Anim(Object.assign({}, base, { ms: A.ms }));
    this.strikeIdx = this.S.strike.frame;
  }

  // ---------------------------------------------------------------- update
  update(dt, G) {
    this.t += dt; this.animT += dt; this.iframes -= dt; this.flash -= dt; this.rollCd -= dt; this.slow -= dt;
    const mv = Input.move(), moving = Math.hypot(mv.x, mv.y) > 0.15;
    if (moving) this.moveDir = Math.atan2(mv.y, mv.x);
    const aw = Input.aimWorld();
    if (aw) this.aim = aw.dir !== undefined ? aw.dir : Math.atan2(aw.y - (this.y - 14), aw.x - this.x);
    else if (moving) this.aim = this.moveDir;
    if (Input.weapon) {                     // a switch asked for mid-swing or mid-roll waits for it to finish (it used to be dropped)
      if (Input.weapon === this.weapon) Input.weapon = null;
      else if (this.state === 'move' || this.state === 'hurt') { this.setWeapon(Input.weapon); FX.puff(this.x, this.y, 3, 14); Audio2.play('pickup'); Input.weapon = null; }
    }
    switch (this.state) {
      case 'move': this.updateMove(dt, mv, moving, G); break;
      case 'roll': this.updateRoll(dt, mv, G); break;
      case 'attack': this.updateAttack(dt, mv, G); break;
      case 'heavy': this.updateHeavy(dt, mv, G); break;
      case 'hurt':
        this.fric(dt, 0.004);
        if (this.t > 0.22) this.state = 'move';
        else if (this.t > 0.1 && Input.buffered('roll')) this.startRoll(mv, G);
        break;
    }
    const col = G.arena.move(this, this.vx * dt, this.vy * dt, this.r);
    if (this.state === 'roll' && (col.hitX || col.hitY)) { this.vx *= col.hitX ? -0.2 : 1; this.vy *= col.hitY ? -0.2 : 1; }
    Blood.kick(this.x, this.y, this.r + 2, this.vx, this.vy);
    this.pickFrame(dt, moving);
  }
  fric(dt, k) { const f = Math.pow(k, dt); this.vx *= f; this.vy *= f; }

  // which frame of the sheet to show, and the events tied to frames (footsteps)
  pickFrame(dt, moving) {
    const A = this.S.anim, sp = Math.hypot(this.vx, this.vy);
    let col, anim;
    if (this.state === 'roll') { anim = 'roll'; col = this.sliding ? A.roll.from + 5 : A.roll.col(this.t * TUNE.rollAnim); }   // (sliding: held low on the landing frame)
    else if (this.state === 'attack' || this.state === 'heavy') { anim = 'attack'; col = this.atkCol; }
    else if (this.state === 'hurt') { anim = 'idle'; col = A.idle.from; }
    else {
      if (moving) this.face = this.moveDir;
      if (sp < 10) { anim = 'idle'; col = A.idle.col(this.animT); this.dist = 0; }
      else {
        // walk / run cycles advance with distance travelled, so the feet don't slide
        this.dist += sp * dt;
        const run = sp > TUNE.runSpeed * 0.62, a = run ? A.run : A.walk;
        const cycle = run ? TUNE.runSpeed * a.total : TUNE.runSpeed * 0.5 * a.total;
        const i = Math.floor((this.dist / cycle % 1) * a.n);
        anim = run ? 'run' : 'walk'; col = a.from + i;
        if ((i === 0 || i === a.n / 2) && col !== this.col) this.footstep(i === 0 ? 1 : -1, sp);
      }
    }
    this.anim = anim; this.col = col;
    this.row = rowOf(this.face);
  }
  footstep(side, sp) {
    const a = this.face, fx = this.x - Math.sin(a) * side * 3, fy = this.y + Math.cos(a) * side * 1.5;
    Blood.footstep(this, Math.round(fx), Math.round(fy), a);
    Audio2.play('step', this.bloodFeet > 0.1 ? 0.7 : 1);
    if (this.bloodFeet > 0.1) Audio2.play('splat');
  }

  updateMove(dt, mv, moving, G) {
    this.bonus = null; this.wide = false;
    if (this.bookOut) { Input.consume('attack'); Input.consume('heavy'); }     // with the book out, attack fires the beam; no swings
    const S = TUNE.runSpeed * (this.slow > 0 ? 0.6 : 1), tx = mv.x * S, ty = mv.y * S;
    const dot = this.vx * tx + this.vy * ty, sp = Math.hypot(this.vx, this.vy);
    let acc = moving ? S / TUNE.accelTime : S / TUNE.decelTime;
    if (moving && dot < 0) {                       // reversing: skid + turn boost
      acc *= TUNE.turnBoost;
      if (sp > S * 0.6 && !(this.skid > 0)) { this.skid = 0.12; FX.puff(this.x, this.y, 5, 35, Math.atan2(this.vy, this.vx)); Audio2.play('step', 1.4); }
    }
    if (this.skid > 0) this.skid -= dt;
    const dx = tx - this.vx, dy = ty - this.vy, dl = Math.hypot(dx, dy);
    if (dl > 0) { const st = Math.min(dl, acc * dt); this.vx += dx / dl * st; this.vy += dy / dl * st; }
    if (Input.buffered('roll') && this.rollCd <= 0) return this.startRoll(mv, G);
    if (Input.consume('attack')) return this.startAttack(0, G);
    if (Input.consume('heavy')) return this.startHeavy(G);
  }

  // ---------------------------------------------------------------- roll (the sheet's dive / tumble / landing)
  startRoll(mv, G) {
    Input.consume('roll');
    const has = Math.hypot(mv.x, mv.y) > 0.2;
    this.rollDir = has ? Math.atan2(mv.y, mv.x) : this.face;
    this.state = 'roll'; this.t = 0; this.rollPrev = 0; this.face = this.rollDir; this.landed = false;
    Audio2.play('roll');
  }
  // how much wet blood is under his feet (0 dry .. about 8 a pool)
  slick() {
    const F = Blood.floor, x0 = Math.round(this.x), y0 = Math.round(this.y); let s = 0;
    for (let dy = -2; dy <= 2; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= F.w || y >= F.h) continue;
      const i = y * F.w + x; s += Math.min(1, F.amt[i] * 2) * F.wetAt(i, Blood.time);
    }
    return s;
  }
  // THE BLOOD SLIDE. Spilled blood is slick: a roll that comes down in wet blood turns into a slide. He keeps his speed (and
  // gains a little) for as long as there's blood under him, steers in a slow arc, throws a red wake off both sides, bowls
  // over any demon in the way, and can cut out of it with an attack that carries the speed. On dry floor he scrubs to a stop.
  updateSlide(dt, mv, G) {
    this.slideT += dt; const on = this.slick() > 0.5;
    this.slideV = on ? Math.min(TUNE.slideMax, this.slideV + 150 * dt) : this.slideV * Math.pow(0.012, dt);
    if (Math.hypot(mv.x, mv.y) > 0.2) this.rollDir += clamp(angDiff(this.rollDir, Math.atan2(mv.y, mv.x)), -2.4 * dt, 2.4 * dt);
    this.face = this.rollDir; this.vx = Math.cos(this.rollDir) * this.slideV; this.vy = Math.sin(this.rollDir) * this.slideV;
    this.invuln = this.slideT < 0.3;
    if (Math.floor(this.slideT / 0.035) !== Math.floor((this.slideT - dt) / 0.035)) {
      const x = this.x, y = this.y, col = this.col, row = this.row, S = this.S.sheet, side = this.rollDir + Math.PI / 2;
      FX.ghost(ctx => S.draw(ctx, col, row, x, y, { tint: '#5a0c14' }), 0.2);
      if (on) for (const sgn of [1, -1]) Blood.spray(this.x, this.y, 2, this.rollDir + Math.PI + sgn * 0.7, 0.35, 3, 120, { vzMin: 30, vzMax: 90 });
      else FX.puff(this.x, this.y, 2, 30, this.rollDir + Math.PI, '#6a5c56');
      Blood.floor.deposit(Math.round(this.x - Math.cos(this.rollDir) * 4), Math.round(this.y - Math.sin(this.rollDir) * 3), 0.2, Blood.time);
    }
    for (const e of G.enemies) {            // bowled over: thrown aside and up, a little hurt, once each a slide
      if (e.dead || e.untargetable || this.slideHit.has(e) || Math.hypot(e.x - this.x, (e.y - this.y) * 1.2) > e.r + this.r + 5) continue;
      this.slideHit.add(e);
      const away = Math.atan2(e.y - this.y, e.x - this.x), A = { dmg: 10, kb: 320, heavy: true, stop: 2, shake: 0.3, kick: 2, death: 'sweep', weapon: 'slide', z: 8 };
      G.hitEnemy(this, e, A, this.rollDir, away + angDiff(away, this.rollDir) * 0.5);
      if (!e.dead && e.mass < 50) e.vz = Math.max(e.vz || 0, 120);
      this.slideV *= e.mass >= 50 ? 0.3 : 0.88;
    }
    const ahead = G.arena.blocked(this.x + Math.cos(this.rollDir) * (this.r + 3), this.y + Math.sin(this.rollDir) * (this.r + 3) * 0.8, 3);
    if (Input.consume('attack')) { this.sliding = false; this.endRoll(); this.startAttack(0, G); this.bonus = { dmg: 1.5, kb: 1.6 }; this.vx = Math.cos(this.rollDir) * 150; this.vy = Math.sin(this.rollDir) * 150; return; }   // COMBO: slide, attack
    if (Input.consume('heavy')) { this.sliding = false; this.endRoll(); return this.startHeavy(G); }
    if (this.slideV < 62 || this.slideT > 2.2 || (ahead && this.slideT > 0.1)) {
      this.sliding = false; this.endRoll(); FX.puff(this.x, this.y, 4, 26, this.rollDir);
      this.vx = Math.cos(this.rollDir) * Math.min(this.slideV, TUNE.runSpeed) * 0.7; this.vy = Math.sin(this.rollDir) * Math.min(this.slideV, TUNE.runSpeed) * 0.7;
    }
  }
  updateRoll(dt, mv, G) {
    if (this.sliding) return this.updateSlide(dt, mv, G);
    const T = TUNE.rollTime, k = Math.min(1, this.t / T), has = Math.hypot(mv.x, mv.y) > 0.3;
    if (k > 0.55 && this.slick() > 1.4) {     // down in wet blood: the roll becomes a slide
      this.sliding = true; this.slideT = 0; this.slideV = Math.max(TUNE.rollDist / T * 0.9, 175); this.slideHit = new Set(); Audio2.play('splat', 0.6); Audio2.play('roll', 0.7);
      Blood.spray(this.x, this.y, 2, this.rollDir, 0.6, 10, 160, { vzMin: 40, vzMax: 110 });
      return this.updateSlide(dt, mv, G);
    }
    if (k < 1 && Math.hypot(mv.x, mv.y) > 0.2) { this.rollDir += clamp(angDiff(this.rollDir, Math.atan2(mv.y, mv.x)), -TUNE.rollSteer * dt, TUNE.rollSteer * dt); this.face = this.rollDir; }
    const pos = TUNE.rollDist * easeOutQuad(k), d = (pos - this.rollPrev) / dt; this.rollPrev = pos;
    this.vx = Math.cos(this.rollDir) * d; this.vy = Math.sin(this.rollDir) * d;
    this.invuln = this.t >= TUNE.rollIFrom && this.t <= TUNE.rollITo;
    if (k < 0.9 && Math.floor(this.t / 0.04) !== Math.floor((this.t - dt) / 0.04)) {
      const x = this.x, y = this.y, col = this.col, row = this.row, S = this.S.sheet;
      FX.ghost(ctx => S.draw(ctx, col, row, x, y, { tint: '#4a1a22' }), 0.15);
    }
    if (k < 1) { if (k > 0.75 && Input.consume('attack')) { this.endRoll(); this.startAttack(0, G); return this.thrust(); } return; }
    // landing / rising frames: cancellable into anything
    const rec = this.t - T;
    if (!this.landed) { this.landed = true; FX.puff(this.x, this.y, 2, 14); }
    if (rec > 0.02) {
      if (Input.consume('attack')) { this.endRoll(); this.startAttack(0, G); return this.thrust(); }
      if (Input.consume('heavy')) { this.endRoll(); return this.startHeavy(G); }
    }
    if (rec > TUNE.rollRecover || (rec > 0.04 && has)) {
      this.endRoll();
      if (has) { this.vx = Math.cos(this.rollDir) * TUNE.runSpeed * 0.6; this.vy = Math.sin(this.rollDir) * TUNE.runSpeed * 0.6; }
    }
  }
  // COMBO: roll, attack = a lunging thrust: he comes out of the roll driving forward, and the blow lands half again as hard
  thrust() {
    const tg = this.pickTarget(Game, this.atk), d = tg ? Math.hypot(tg.x - this.x, tg.y - this.y) : 999, v = clamp((d - 24) * 6, 20, 190);   // (never through the mark)
    this.bonus = { dmg: 1.6, kb: 1.6 }; this.vx = Math.cos(this.atk) * v; this.vy = Math.sin(this.atk) * v;
    FX.ring(this.x, this.y - 10, 2, 16, 0.18, '#eef4f8'); FX.puff(this.x, this.y, 3, 40, this.atk + Math.PI);
  }
  endRoll() { this.state = 'move'; this.invuln = false; this.rollCd = TUNE.rollCooldown; this.landed = false; this.sliding = false; }

  // ---------------------------------------------------------------- attacks
  pickTarget(G, dir) {
    // soft aim-assist: bend the attack toward the best enemy inside a cone
    let best = null, bs = 1e9; const reach = (this.W.reach || 60) + TUNE.magnetRange;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable) continue;
      const dx = e.x - this.x, dy = e.y - this.y, d = Math.hypot(dx, dy) - e.r;
      if (d > reach * (this.W.hit === 'throw' ? 3 : 1)) continue;
      const da = Math.abs(angDiff(dir, Math.atan2(dy, dx)));
      if (da > TUNE.magnetAngle) continue;
      const score = d + da * 40;
      if (score < bs) { bs = score; best = e; }
    }
    return best;
  }
  aimDir(G, dir, k = 0.8) {
    const tg = this.pickTarget(G, dir); this.target = tg;
    return tg ? dir + angDiff(dir, Math.atan2(tg.y - this.y, tg.x - this.x)) * k : dir;
  }
  resetSwing() { this.hitSet.clear(); this.struck = false; this.thrown = false; this.lunged = false; }
  startAttack(i, G) {
    this.state = 'attack'; this.t = 0; this.combo = i; this.cur = this.W.combo[i]; this.charged = false; this.resetSwing();
    this.atk = this.W.hit === 'throw' ? this.javelinPlan(G).dir : this.aimDir(G, this.aim); this.face = this.atk; this.atkCol = this.cur.anim.col(0); this.atkIdx = 0;
    this.vx *= 0.25; this.vy *= 0.25;
  }
  startHeavy(G) {
    this.state = 'heavy'; this.t = 0; this.phase = 'charge'; this.charge = 0; this.charged = false; this.cur = this.W.heavy; this.resetSwing();
    this.atk = this.aim; this.face = this.atk; this.atkCol = this.cur.anim.col(this.cur.anim.start(this.W.charge)); this.atkIdx = this.W.charge;
    this.vx *= 0.3; this.vy *= 0.3; Audio2.play('charge');
  }
  // shared driver: plays the attack strip, lunges into the strike frame, lands the hit on it
  swing(dt, A, G, power = 1, t0 = 0) {
    const an = A.anim, t = this.t + t0, s = this.strikeIdx, i = an.index(t);
    this.atkCol = an.col(t); this.face = this.atk; this.atkIdx = i;
    const strikeT = an.start(s);
    if (t < strikeT - 0.07) {
      // anticipation: tiny pull-back, keep tracking the aim early in the wind-up
      if (this.W.hit === 'throw') { this.atk = this.javelinPlan(G, this.row).dir; this.face = this.atk; }      // keeps tracking the aim until release
      else if (t < strikeT * 0.5) { this.atk += angDiff(this.atk, this.aim) * Math.min(1, dt * 14) * (this.target ? 0.3 : 1); this.face = this.atk; }
      this.vx = approach(this.vx, -Math.cos(this.atk) * 14, 900 * dt); this.vy = approach(this.vy, -Math.sin(this.atk) * 14, 900 * dt);
      return 'wind';
    }
    if (!this.lunged) {
      this.lunged = true;
      Audio2.play(A.heavy || A.finisher ? 'swingHeavy' : 'swing', 1 + this.combo * 0.07);
      let L = (A.lunge || 0) * Math.min(power, 1.3);           // lunge, but never past the target
      if (this.target && !this.target.dead) { const d = Math.hypot(this.target.x - this.x, this.target.y - this.y) - this.target.r - 10; L = clamp(d * 7, 0, L); }
      this.vx = Math.cos(this.atk) * L; this.vy = Math.sin(this.atk) * L;
    }
    if (t < strikeT) { this.fric(dt, 0.002); return 'wind'; }
    const hitEnd = an.end(s) + (this.W.hit === 'arc' ? an.dur[s + 1] * 0.5 : 0);
    if (t < hitEnd || !this.struck) {
      if (!this.struck) { this.struck = true; this.onStrike(A, G, power); }
      this.fric(dt, 0.0006);
      if (this.W.hit === 'arc') this.hits(G, A, power);
      return 'act';
    }
    if (this.W.hit === 'throw' && !this.thrown) { this.thrown = true; this.throwJavelin(G, A, power); }
    this.fric(dt, 0.0015);
    return t < an.total ? 'rec' : 'done';
  }
  onStrike(A, G, power) {
    const W = this.W;
    if (W.hit !== 'slam' && W.hit !== 'chop') return;
    const reach = W.hit === 'slam' ? W.reach : W.reach * 0.8;
    const ex = this.x + Math.cos(this.atk) * reach, ey = this.y + Math.sin(this.atk) * reach * 0.9;
    FX.puff(ex, ey, W.hit === 'slam' ? 8 : 5, 45); Cam.shake(W.hit === 'slam' ? 0.22 : 0.14); Cam.kick(this.atk, 1.5); Audio2.play('slam');
    Light.flash(ex, ey, 34, '160,140,120', 0.1);
    this.hits(G, A, power);
    if (A.quake && this.charged) {
      FX.ring(ex, ey, 3, A.quake, 0.3, '#ffd28a'); FX.puff(ex, ey, 14, 70); Cam.shake(0.3);
      for (const e of G.enemies) if (!e.dead && !this.hitSet.has(e) && Math.hypot(e.x - ex, e.y - ey) < A.quake + e.r) {
        this.hitSet.add(e); const a = Math.atan2(e.y - ey, e.x - ex);
        G.hitEnemy(this, e, { dmg: 14, kb: 260, shake: 0.2, kick: 2, stop: 2, heavy: true, death: W.death }, a, a);
      }
    }
  }
  // ---------------------------------------------------------------- javelin aim
  // Where a throw made now goes: the release point for the facing it implies (the pack's
  // per-direction data), and the lift that brings it onto the aimed point with the pack's speed
  // and gravity. Pointing at a demon aims at that spot on its body (point at the head for a
  // headshot; horns count as aiming at the head under them); pointing at the ground lands it there.
  // Touch: the assisted target's chest.
  javelinPlan(G, rowLock) {
    const A = this.charged ? this.W.heavy : this.W.combo[0], F = Pack.javelin.json.flight;
    const sp = F.speed * TUNE.javSpeed * (A.speed || 1) * (this.charged ? 1.25 : 1);
    const aw = Input.aimWorld();
    let tg = null, head = false, gx, gy;
    if (aw && aw.x !== undefined) {
      const t = G.aimTarget(aw.x, aw.y);                  // magnet: the demon nearest the cursor, head or body
      if (t) { tg = t.e; head = t.head; }
      else {
        // nothing under the cursor: the demon nearest the line you're aiming along (a narrow cone), else the ground there
        const d0 = Math.atan2(aw.y - (this.y - 14), aw.x - this.x); let bs = 0.2;
        for (const e of G.enemies) {
          if (e.dead || e.untargetable) continue;
          const d = Math.hypot(e.x - this.x, e.y - this.y); if (d > 340 || d < 12) continue;
          const da = Math.abs(angDiff(d0, Math.atan2(e.y - 14 - (this.y - 14), e.x - this.x))) + d * 0.0002;
          if (da < bs) { bs = da; tg = e; }
        }
        if (!tg) { gx = aw.x; gy = aw.y; }
      }
    } else {
      const d0 = aw && aw.dir !== undefined ? aw.dir : this.aim;
      tg = this.pickTarget(G, d0);
      if (!tg) { gx = this.x + Math.cos(d0) * 170; gy = this.y + Math.sin(d0) * 170; }
    }
    const row0 = rowLock !== undefined ? rowLock : rowOf(Math.atan2((tg ? tg.y : gy) - this.y, (tg ? tg.x : gx) - this.x));
    const pd = Pack.javelin.json.per_direction[ROWS[row0]];
    const sx = this.x + pd.x - 48, sy = this.y + pd.y - 72 + pd.height;
    let tx = gx, ty = gy, hz = 0, T = 0;
    if (tg) {
      // head: the middle of the head; body: the chest. Lead a moving target by the flight time.
      const B = tg.P.sheet.bands(tg.col, tg.row);
      // (a body throw aims high on the body: running a little high still hits, the head)
      hz = head && B.head ? (B.head[0] + B.head[1]) / 2 : B.head ? Math.max(5, B.head[0] - 1.5) : tg.hitZ;
      tx = tg.x; ty = tg.y;
      // lead only a body that's walking (not one sliding from a hit, which is about to stop)
      const walking = tg.state === 'chase', vs = Math.hypot(tg.vx, tg.vy), cap = Math.min(vs, (tg.speed || 50) * 1.1) / (vs || 1);
      const lvx = walking ? tg.vx * cap : 0, lvy = walking ? tg.vy * cap : 0;
      for (let k = 0; k < 3; k++) {
        T = Math.max(14, Math.hypot(tx - sx, ty - sy) - (tg.r + 4)) / sp;
        tx = tg.x + lvx * T; ty = tg.y + lvy * T;
      }
    } else T = Math.max(14, Math.hypot(tx - sx, ty - sy)) / sp;
    const dir = Math.atan2(ty - sy, tx - sx);
    const vh = Math.min(F.up_speed * 1.4, (hz - pd.height + F.gravity * T * T / 2) / T);   // long throws may lob a little higher than the sheet's
    return { x: sx, y: sy, h: pd.height, dir, vx: Math.cos(dir) * sp, vy: Math.sin(dir) * sp, vh, g: F.gravity, row: row0, tg, head, hz };
  }
  throwJavelin(G, A, power) { G.javelins.push(new Javelin(this.javelinPlan(G, this.row), A)); }
  // aiming dots: the throw's arc, stopping on whatever it would hit first (red on a head)
  drawAim(c, G) {
    if (this.weapon !== 'spear' || this.state === 'roll' || this.state === 'hurt' || (this.state === 'attack' && this.thrown)) return;
    const p = this.javelinPlan(G, this.state === 'move' ? undefined : this.row), dt = 1 / 60;
    let x = p.x, y = p.y, h = p.h, vh = p.vh, end = null;
    for (let i = 1; i < 150; i++) {
      x += p.vx * dt; y += p.vy * dt; vh -= p.g * dt; h += vh * dt;
      const hit = Javelin.probe(G, x, y, h, null);
      if (hit) { end = { x, y: y - h, part: hit.part }; break; }
      if (h <= 0 || (G.arena.solid(x, y) && h < 30)) { end = { x, y, ground: true }; break; }
      if (i % 4 === 0 && i > 3) {       // 2 px dots with a dark drop, so they read on any ground
        const dx = Math.round(x), dy = Math.round(y - h);
        c.globalAlpha = Math.max(0.45, 1 - i / 150);
        c.fillStyle = '#100a0c'; c.fillRect(dx, dy + 1, 2, 2);
        c.fillStyle = '#f1e6c8'; c.fillRect(dx, dy, 2, 2);
      }
    }
    c.globalAlpha = 1;
    if (!end) return;
    const ex = Math.round(end.x), ey = Math.round(end.y);
    if (end.ground) { c.fillStyle = '#e9dfc4'; for (const [dx, dy] of [[-3, 0], [3, 0], [-2, -1], [2, -1], [-2, 1], [2, 1], [0, -2], [0, 2], [-1, -2], [1, 2], [1, -2], [-1, 2]]) c.fillRect(ex + dx, ey + dy, 1, 1); return; }
    const col = end.part === 2 ? '#ff3b2e' : '#e9dfc4', r = end.part === 2 ? 4 : 3;
    c.fillStyle = '#0c080a'; c.fillRect(ex - r - 1, ey - 1, r * 2 + 3, 3); c.fillRect(ex - 1, ey - r - 1, 3, r * 2 + 3);
    c.fillStyle = col; c.fillRect(ex - r, ey, r * 2 + 1, 1); c.fillRect(ex, ey - r, 1, r * 2 + 1);
    if (end.part === 2) { c.fillStyle = '#0c080a'; c.fillRect(ex, ey, 1, 1); }
  }
  updateAttack(dt, mv, G) {
    const A = this.cur, ph = this.swing(dt, A, G), i = this.atkIdx, W = this.W;
    if (ph === 'wind' && this.t < A.anim.dur[0] * 0.5 && Input.buffered('roll') && this.rollCd <= 0) return this.startRoll(mv, G);
    if (i >= W.rollCancel && ph !== 'act' && Input.buffered('roll')) return this.startRoll(mv, G);
    if (i >= W.chain && ph !== 'act' && Input.buffered('attack')) {
      const next = this.combo + 1;
      if (next < W.combo.length) { Input.consume('attack'); return this.startAttack(next, G); }
      if (ph === 'done' || i >= 5) { Input.consume('attack'); return this.startAttack(0, G); }
    }
    if (i >= W.chain && ph !== 'act' && Input.consume('heavy')) {
      this.startHeavy(G);
      if (this.combo >= 1 && W.hit === 'arc') {       // COMBO: light, light, heavy = the cleave: no charge, a full circle, everything round him
        this.charge = 0.6; this.charged = true; this.phase = 'swing'; this.t = 0; this.wide = true; this.bonus = { dmg: 1.25, kb: 1.5 };
        FX.ring(this.x, this.y - 10, 6, 40, 0.25, '#eef4f8'); Audio2.play('swingHeavy'); Cam.shake(0.2);
      }
      return;
    }
    if (i >= W.walkOut && ph !== 'act' && Math.hypot(mv.x, mv.y) > 0.3) { this.state = 'move'; return; }   // walk-out cancel
    if (ph === 'done') this.state = 'move';
  }
  updateHeavy(dt, mv, G) {
    if (this.phase === 'charge') {
      this.charge += dt;
      this.atk += angDiff(this.atk, this.aim) * Math.min(1, dt * 12); this.face = this.atk;
      this.vx = approach(this.vx, mv.x * 26, 700 * dt); this.vy = approach(this.vy, mv.y * 26, 700 * dt);
      const g = this.grip();
      if (this.charge > 0.5 && !this.charged) { this.charged = true; Audio2.play('charged'); FX.spark(g.x, g.y, -Math.PI / 2, 10, 120); FX.ring(this.x, this.y, 2, 18, 0.25, '#ffd28a'); this.flash = 0.06; Light.flash(g.x, g.y, 40, '255,210,140', 0.2); }
      if (this.charged && rnd() < dt * 20) FX.spark(g.x + rr(-2, 2), g.y + rr(-2, 2), -Math.PI / 2 + rr(-1, 1), 1, 40, '#ffd28a');
      if (this.W.hit === 'throw') { this.atk = this.javelinPlan(G).dir; this.face = this.atk; }
      if (!Input.held('heavy') || this.charge > 1.2) { this.phase = 'swing'; this.t = 0; if (this.W.hit !== 'throw') this.atk = this.aimDir(G, this.atk, 0.6); this.face = this.atk; }
      if (Input.buffered('roll')) return this.startRoll(mv, G);
      return;
    }
    const power = this.charged ? 1.5 : 1 + this.charge * 0.6;
    const ph = this.swing(dt, this.cur, G, power, this.cur.anim.start(this.W.charge));
    if (this.atkIdx >= this.W.rollCancel && ph !== 'act' && Input.buffered('roll')) return this.startRoll(mv, G);
    if (ph === 'done' || (this.atkIdx >= this.W.walkOut && ph !== 'act' && Math.hypot(mv.x, mv.y) > 0.3)) this.state = 'move';
  }
  // where the main hand is in the current frame (weapon_per_frame), in world space
  grip() {
    const idx = this.col - this.S.anim[this.anim].from;
    const f = this.S.wpf[`${ROWS[this.row]}/${this.anim}${idx}`];
    return f ? { x: this.x + f.grip_x - 48, y: this.y + f.grip_y - 72, a: wAng(f.angle) } : { x: this.x, y: this.y - 14, a: 0 };
  }
  // hit shapes on the ground plane: sword = an arc in front, flail = the ball's landing circle, halberd = a line out to the blade
  hits(G, A, power) {
    const W = this.W, a = this.atk, c = Math.cos(a), s = Math.sin(a);
    for (const e of G.enemies) {
      if (e.dead || this.hitSet.has(e)) continue;
      const dx = e.x - this.x, dy = e.y - this.y, d = Math.hypot(dx, dy);
      let ok = false;
      if (W.hit === 'arc') ok = d - e.r <= W.reach + (power > 1.3 ? 4 : 0) && (Math.abs(angDiff(a, Math.atan2(dy, dx))) <= (this.wide ? 3.2 : W.half) + Math.atan2(e.r, Math.max(d, 1)) || d < e.r + 8);
      else if (W.hit === 'slam') ok = Math.hypot(e.x - (this.x + c * W.reach), e.y - (this.y + s * W.reach * 0.9)) <= W.radius * (power > 1.3 ? 1.25 : 1) + e.r;
      else if (W.hit === 'chop') { const u = dx * c + dy * s, v = -dx * s + dy * c; ok = u > -4 && u < W.reach + e.r && Math.abs(v) < W.width / 2 + e.r; }
      if (!ok) continue;
      this.hitSet.add(e);
      // the way the weapon travels through the body: a sweep crosses it, a chop or slam drives into it
      const cut = W.hit === 'arc' ? a + Math.PI / 2 : a;
      G.hitEnemy(this, e, Object.assign({}, A, { dmg: Math.round(A.dmg * power), kb: A.kb * power, death: W.death, weapon: this.weapon, charged: this.charged }), cut, Math.atan2(dy, dx));
    }
  }

  hurt(G, dmg, ang) {
    if (!this.alive || this.iframes > 0 || this.invuln) return false;
    this.hp -= dmg; this.iframes = 0.7; this.flash = 0.1; this.state = 'hurt'; this.t = 0;
    this.vx = Math.cos(ang) * 210; this.vy = Math.sin(ang) * 210;
    G.hitstop = Math.max(G.hitstop, 6); Cam.shake(0.45); Cam.kick(ang, 4); G.hurtFlash = 0.3;
    Blood.spray(this.x, this.y, 16, ang, 0.7, 14, 150); Blood.mistPuff(this.x, this.y, 16, ang, 3);
    FX.spark(this.x, this.y - 16, ang, 8, 160); Audio2.play('hurt');
    if (this.hp <= 0) { this.hp = this.maxHp; G.hurtFlash = 0.6; }     // the lab never ends: refill
    return true;
  }

  // how ready the next strike is: 0 just swung .. 1 ready (the chain frame); a heavy shows its charge
  cooldown() {
    if (this.state === 'heavy' && this.phase === 'charge') return { f: Math.min(1, this.charge / 0.5), charge: true };
    if ((this.state === 'attack' || this.state === 'heavy') && this.cur) {
      const an = this.cur.anim, t0 = this.state === 'heavy' ? an.start(this.W.charge) : 0, tc = an.start(this.W.chain);
      return { f: clamp(this.t / Math.max(0.01, tc - t0), 0, 1) };
    }
    return { f: 1 };
  }
  // the meter under his feet: shown while a strike recovers or a heavy charges, a blink when it's ready
  drawCooldown(c) {
    const cd = this.cooldown(), x = Math.round(this.x) - 8, y = Math.round(this.y) + 6;
    if (cd.f < 1 || cd.charge) { this.cdShow = 0.12; this.cdWas = true; }
    else if (this.cdWas) { this.cdWas = false; this.cdBlink = 0.1; }
    if (this.cdBlink > 0) { this.cdBlink -= 1 / 60; c.fillStyle = '#fff6e0'; c.fillRect(x - 1, y - 1, 18, 4); return; }
    if (!(cd.f < 1 || cd.charge)) return;
    c.fillStyle = '#120a0e'; c.fillRect(x - 1, y - 1, 18, 4);
    c.fillStyle = cd.charge ? (this.charged ? '#ffd28a' : '#c08a3a') : '#e9dfc4';
    c.fillRect(x, y, Math.round(16 * cd.f), 2);
  }
  // ---------------------------------------------------------------- draw
  draw(ctx) {
    const blink = this.iframes > 0 && Math.floor(this.iframes * 24) % 2 === 0;
    // charging: a one-pixel tremble, and a pulsing white-hot flash once charged
    let jx = 0;
    // holding the book: the sheet drawn with both hands out and no sword (it's sheathed at his left hip), the open book
    // laid across his hands; in front of him when he faces us, beyond him when he faces away
    const book = this.bookOut && this.state === 'move', SH = book ? Pack.knight.book.sheet : this.S.sheet, fa = angOfRow(this.row);
    if (book) { const far = Math.cos(fa - Math.PI / 2) * 0 + Math.sin(fa - Math.PI / 2) < -0.2; if (far) this.drawScabbard(ctx, fa); if (Math.sin(fa) < -0.3) Items.drawBook(ctx, this.bookPos(), Items.bang, Game.time); }
    if (this.state === 'heavy' && this.phase === 'charge' && this.charge > 0.25) jx = Game.frame % 2 ? 1 : -1;
    const white = this.charged && this.state === 'heavy' && this.phase === 'charge' && Math.floor(this.charge * 10) % 3 === 0;
    const o = white ? { tint: '#ffffff' } : blink && !(this.flash > 0) ? { alpha: 0.5 } : null;
    SH.draw(ctx, this.col, this.row, this.x + jx, this.y - this.z, o);
    // hurt: a pale, warm flash over him (not pure white, which the shader would bloom into a blot hiding the claw marks)
    if (this.flash > 0) SH.draw(ctx, this.col, this.row, this.x + jx, this.y - this.z, { tint: '#ecc0b4', alpha: 0.8 });
    if (book) { if (!(Math.sin(fa - Math.PI / 2) < -0.2)) this.drawScabbard(ctx, fa); if (!(Math.sin(fa) < -0.3)) Items.drawBook(ctx, this.bookPos(), Items.bang, Game.time); }
  }
  // where the open book sits: across both hands (the sheet gives his right hand; the left is the same distance the other side)
  bookPos() {
    const B = Pack.knight.book, name = (B.json.columns[this.col] || 'idle 1').split(' '), f = B.wpf[ROWS[this.row] + '/' + name[0] + (name[1] - 1)] || { grip_x: 48, grip_y: 54 };
    const a = angOfRow(this.row), lx = Math.cos(a - Math.PI / 2), ly = Math.sin(a - Math.PI / 2) * 0.5;
    const b = Items.bang === undefined ? a : Items.bang;
    return { x: this.x - 48 + f.grip_x + lx * 3.2 + Math.cos(b) * 3, y: this.y - this.z - 72 + f.grip_y + ly * 3.2 + Math.sin(b) * 1.6 - 3 };
  }
  // the sword, put away: its scabbard hanging back from his left hip, the hilt standing up out of it
  drawScabbard(c, a) {
    const lx = Math.cos(a - Math.PI / 2), ly = Math.sin(a - Math.PI / 2), hx = this.x + lx * 5.5 - Math.cos(a) * 1, hy = this.y - this.z - 15 + ly * 2.5;
    const dx = -Math.cos(a) * 0.62 + lx * 0.12, dy = -Math.sin(a) * 0.3 + 0.78, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    for (let k = -4; k <= 11; k++) {
      const x = Math.round(hx + ux * k), y = Math.round(hy + uy * k);
      c.fillStyle = '#100c16'; c.fillRect(x - 1, y - 1, 3, 3);
    }
    for (let k = -4; k <= 11; k++) {
      const x = Math.round(hx + ux * k), y = Math.round(hy + uy * k);
      c.fillStyle = k < -2 ? '#b8c4d0' : k === -2 ? '#e0b050' : k > 9 ? '#b08a3a' : '#4a2c1c'; c.fillRect(x, y, 1, 1);
      if (k === -2) { c.fillStyle = '#e0b050'; c.fillRect(Math.round(x - uy * 2), Math.round(y + ux * 2), 1, 1); c.fillRect(Math.round(x + uy * 2), Math.round(y - ux * 2), 1, 1); }
    }
  }
  drawShadow(ctx) { Pack.knightShadow.draw(ctx, 0, 0, this.x, this.y); }
}

// ------------------------------------------------------------------ the thrown javelin
class Javelin {
  constructor(p, A) {
    this.x = p.x; this.y = p.y; this.h = p.h; this.dir = p.dir; this.A = A;
    this.vx = p.vx; this.vy = p.vy; this.vh = p.vh; this.g = p.g;
    this.pierce = A.pierce || 1; this.hit = new Set(); this.stuck = false; this.t = 0; this.frame = 0;
    this.ang = Math.atan2(this.vy - this.vh, this.vx); this.trail = [];
    this.tg = p.tg || null; this.aimHead = !!p.head;
  }
  // The pack draws the javelin in 16 directions. In flight it turns smoothly through its arc, so it's drawn at its
  // exact angle instead (64 steps): built from the pack's own east-facing frame, one pixel-perfect line for the shaft
  // with its head and butt cap three wide and a 1 px outline, lit from the upper left like the pack's frames.
  static profile() {
    if (Javelin._prof) return Javelin._prof;
    const sh = Pack.javelin.sheet, fr = sh.frame(4, 0), d = fr.getContext('2d').getImageData(0, 0, sh.fw, sh.fh).data, fw = sh.fw, cy = sh.ay;
    const px = (x, y) => { const i = (y * fw + x) * 4; return d[i + 3] ? [d[i], d[i + 1], d[i + 2]] : null; };
    const ink = px(4, cy - 2) || [16, 12, 22], same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const side = (x, y) => { const c = px(x, y); return c && !same(c, ink) ? c : null; };
    const prof = []; let u0 = -1;
    for (let x = 0; x < fw; x++) {
      const c = side(x, cy); if (!c) continue;
      if (u0 < 0) u0 = x;
      const a = side(x, cy - 1), b = side(x, cy + 1);
      prof.push({ c, hi: a, lo: b });                                       // hi: the lit side (top in the east frame), lo: the shade
    }
    const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
    for (const q of prof) { q.c = rgb(q.c); q.hi = q.hi && rgb(q.hi); q.lo = q.lo && rgb(q.lo); }
    return (Javelin._prof = { prof, uc: sh.ax - u0, ink: rgb(ink), cache: {} });
  }
  // a canvas (56 x 56, the javelin's middle at 28,28) of the javelin pointing along screen angle a. shadow: drawn flat in the
  // shadow colour, k: shortened to k of its length (a shadow foreshortens as the javelin tips up)
  static sprite(a, shadow = false, k = 1) {
    const P = Javelin.profile(), n = 64, q = ((Math.round(a / TAU * n) % n) + n) % n, kq = Math.round(k * 4) / 4, key = q + (shadow ? 's' + kq : '');
    if (P.cache[key]) return P.cache[key];
    const A = q / n * TAU, dx = Math.cos(A) * kq, dy = Math.sin(A) * kq, S = 56, C = 28, cv = makeCanvas(S, S), c = cv.getContext('2d');
    const grid = new Map(), put = (x, y, col) => { if (x >= 1 && y >= 1 && x < S - 1 && y < S - 1) grid.set(y * S + x, col); };
    const majX = Math.abs(dx) >= Math.abs(dy), N = P.prof.length;
    // the lit side: the perpendicular facing up-left, snapped to the minor axis so the three-wide parts stay crisp
    const nx = dy, ny = -dx, lit = (nx + ny) < 0 ? 1 : -1, ox = majX ? 0 : Math.sign(nx) * lit || 1, oy = majX ? Math.sign(ny) * lit || 1 : 0;
    const t0 = -P.uc, t1 = N - 1 - P.uc, m0 = majX ? dx : dy;
    const a0 = Math.round(t0 * m0), a1 = Math.round(t1 * m0), st = a1 >= a0 ? 1 : -1;
    for (let M = a0; M !== a1 + st; M += st) {
      const t = M / (m0 || 1e-6), u = clamp(Math.round(t + P.uc), 0, N - 1), pr = P.prof[u];
      const x = C + (majX ? M : Math.round(t * dx)), y = C + (majX ? Math.round(t * dy) : M);
      put(x, y, pr.c);
      if (pr.hi) put(x + ox, y + oy, pr.hi);
      if (pr.lo) put(x - ox, y - oy, pr.lo);
    }
    if (shadow) { c.fillStyle = 'rgba(20,18,32,0.38)'; for (const k_ of grid.keys()) c.fillRect(k_ % S, (k_ / S) | 0, 1, 1); }
    else {
      c.fillStyle = P.ink;
      for (const k_ of grid.keys()) { const x = k_ % S, y = (k_ / S) | 0; for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!grid.has((y + ey) * S + x + ex)) c.fillRect(x + ex, y + ey, 1, 1); }
      for (const [k_, col] of grid) { c.fillStyle = col; c.fillRect(k_ % S, (k_ / S) | 0, 1, 1); }
    }
    return (P.cache[key] = cv);
  }
  // what a javelin at ground (x,y), height h touches: the sprite's own pixels at that point on
  // screen, for bodies standing at about that depth. Horns are passed through.
  // Bodies are standing cylinders with height bands taken from the frame they're on: below the head
  // is body, the head's own height is a headshot, and above the body (horns) it flies over.
  static probe(G, x, y, h, skip) {
    let best = null;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable || (skip && skip.has(e))) continue;
      if (Math.hypot(e.x - x, (e.y - y) * 1.2) > e.r + 5) continue;       // a forgiving cylinder
      const B = e.P.sheet.bands(e.col, e.row), hh = h - e.z;
      if (hh > B.top + 1 || hh < -2) continue;
      const part = B.head && hh >= B.head[0] - 1 && hh <= B.head[1] + 1 ? 2 : 1;
      if (!best || e.y > best.e.y) best = { e, part };
    }
    return best;
  }
  update(dt, G) {
    this.t += dt;
    if (this.stuck) { this.life -= dt; return this.life > 0; }
    const px = this.x, py = this.y - this.h, n = 4;
    for (let k = 0; k < n; k++) {
      const d = dt / n;
      this.home(d);
      this.x += this.vx * d; this.y += this.vy * d; this.vh -= this.g * d; this.h += this.vh * d;
      const hit = Javelin.probe(G, this.x, this.y, this.h, this.hit);
      if (hit && this.strike(G, hit.e, hit.part === 2)) return false;
    }
    // pointing along its on-screen direction of travel (ground motion plus the change in height), at its exact angle
    this.ang = Math.atan2(this.vy - this.vh, this.vx);
    this.frame = ((Math.round((this.ang / DEG + 90) / 22.5) % 16) + 16) % 16;
    this.trail.unshift([px, py]); if (this.trail.length > 4) this.trail.pop();
    if (G.arena.solid(this.x, this.y) && this.h < 30) { FX.spark(this.x, this.y - this.h, this.dir + Math.PI, 5, 120); Audio2.play('clang', 1.2); return false; }
    if (this.h <= 0) {
      this.h = 0; this.stuck = true; this.life = 5;
      // stuck in the ground: slanting steeply back along the way it came, point buried. Seen in 3/4 a javelin
      // that flew straight up the screen would otherwise stand bolt upright like a staff, point in the air.
      const hs = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / hs, uy = this.vy / hs;
      const th = clamp(Math.atan2(-this.vh, hs), 0.6, 1.15);
      const dx = ux * Math.cos(th), dy = uy * Math.cos(th) + Math.sin(th);          // on screen, toward the buried point
      let sa = Math.atan2(dy, dx);
      const lim = 14 * DEG, cx = Math.cos(sa);                                        // never dead vertical: at least 14 degrees off
      if (Math.abs(cx) < Math.sin(lim)) sa = Math.atan2((Math.sin(sa) < 0 ? -1 : 1) * Math.cos(lim), (cx === 0 ? (ux >= 0 ? 1 : -1) : Math.sign(cx)) * Math.sin(lim));
      this.sang = sa; this.ux = ux; this.uy = uy; this.th = th;
      FX.puff(this.x, this.y, 4, 20); Audio2.play('step', 1.6);
    }
    return true;
  }
  // it keeps to the body it was thrown at: a thrown javelin can't turn far, but it bends its line a little toward where its
  // mark has got to, and re-judges its drop to arrive at the height aimed for (the head, or high on the chest)
  home(d) {
    const e = this.tg; if (!e || e.dead || this.hit.has(e)) return;
    const dx = e.x - this.x, dy = e.y - this.y, D = Math.hypot(dx, dy), sp = Math.hypot(this.vx, this.vy) || 1;
    const cur = Math.atan2(this.vy, this.vx), off = angDiff(cur, Math.atan2(dy, dx));
    if (D < 8 || Math.abs(off) > 1.2) { this.tg = null; return; }
    const a = cur + clamp(off, -3.2 * d, 3.2 * d);
    this.vx = Math.cos(a) * sp; this.vy = Math.sin(a) * sp; this.dir = a;
    const B = e.P.sheet.bands(e.col, e.row), hz = (this.aimHead && B.head ? (B.head[0] + B.head[1]) / 2 : B.head ? Math.max(5, B.head[0] - 1.5) : e.hitZ) + e.z;
    const T = Math.max(0.03, (D - e.r) / sp), need = (hz - this.h + this.g * T * T / 2) / T;
    this.vh += clamp(need - this.vh, -900 * d, 900 * d);
  }
  // returns true when the javelin is spent
  strike(G, e, head) {
    this.hit.add(e);
    const A = Object.assign({}, this.A, { death: 'impale', weapon: 'spear', z: Math.max(4, this.h) });
    // (a normal throw runs clean through a body about one time in three and flies on; otherwise it lodges)
    if (this.pierce <= 1 && !this.ran && !e.boss && rnd() < 0.32) { this.pierce = 2; this.ran = true; }
    const last = this.pierce <= 1, hs = Math.hypot(this.vx, this.vy) || 1, sa = Math.atan2(this.vy - this.vh * 0.5, this.vx);
    if (head) {
      // a headshot: one-shots anything but a boss (bosses take 2.5x). It usually goes clean through the skull and the body
      // drops whole; now and then it takes the head off
      A.headshot = true; A.heavy = true; A.stop = (A.stop || 0) + 5; A.kb = Math.max(A.kb, 380); A.shake = 0.6;
      if (e.boss) A.dmg = Math.round(A.dmg * 2.5); else { A.dmg = Math.max(A.dmg, e.hp + 1); if (rnd() < 0.05) A.style = 'decap'; }
      FX.ring(e.x, e.y - this.h, 2, 14, 0.2, '#ffe2c0'); FX.spark(e.x, e.y - this.h, this.dir, 10, 240);
      Light.flash(e.x, e.y - this.h, 40, '200,170,150', 0.12); Audio2.play('hitHeavy'); G.slow = Math.max(G.slow, 0.18);
    }
    // it lands like a thrown weight: the body is driven back off its feet, and the javelin either stays in it (the last body
    // it meets) or bursts out through its back and flies on (a heavy throw runs through up to three)
    const hz = clamp(this.h - e.z, 4, (e.height || 30) - 2);
    const st = e.stickAt ? e.stickAt(clamp(this.x - e.x, -4, 4), hz, sa) : { dx: Math.round(clamp(this.x - e.x, -4, 4)), h: Math.round(hz), a: sa, over: Math.sin(sa) < 0.25 };
    if (last && A.style !== 'decap') { e.stuck = e.stuck || []; if (e.stuck.length < 4) e.stuck.push(st); }
    const killed = G.hitEnemy(G.player, e, A, this.dir, this.dir);
    if (!killed && e.mass < 50 && e.interruptible()) { e.vz = Math.max(e.vz || 0, 70); e.stagger(0.5); }
    FX.ring(e.x, e.y - hz, 2, 11, 0.16, '#ffe9d0'); FX.puff(e.x, e.y, 4, 40, this.dir, '#6a5c56');
    Blood.spray(e.x, e.y, hz, this.dir, 0.22, last ? 16 : 34, last ? 240 : 330, { vzMin: 20, vzMax: 80 });   // out through the back
    if (!last) { Blood.mistPuff(e.x, e.y, hz, this.dir, 6); this.vx *= 0.82; this.vy *= 0.82; this.tg = null; Audio2.play('gore', 1.2); }
    return --this.pierce <= 0;
  }
  // the shadow lies along its path on the ground, shorter as the javelin tips up or down
  // a javelin stuck in a body, drawn at the wound (x, y on screen): the shaft standing out the way it came, the head buried
  static drawStuckIn(c, s, x, y) {
    const P = Javelin.profile(), tip = P.prof.length - 1 - P.uc, bury = 9, fx = Math.cos(s.a), fy = Math.sin(s.a), R = 60;
    c.save();
    const px = -fy, py = fx, ex = x + fx * 1, ey = y + fy * 1;                       // keep what's behind the wound (a little past it)
    c.beginPath(); c.moveTo(ex + px * R, ey + py * R); c.lineTo(ex - px * R, ey - py * R);
    c.lineTo(ex - px * R - fx * R, ey - py * R - fy * R); c.lineTo(ex + px * R - fx * R, ey + py * R - fy * R); c.closePath(); c.clip();
    c.drawImage(Javelin.sprite(s.a), Math.round(x + fx * (bury - tip)) - 28, Math.round(y + fy * (bury - tip)) - 28);
    c.restore();
    c.fillStyle = '#5a0c10'; c.fillRect(Math.round(x) - 1, Math.round(y), 2, 2);    // the wound
  }
  drawShadow(c) {
    if (this.stuck) return;
    const hs = Math.hypot(this.vx, this.vy), k = Math.max(0.5, hs / (Math.hypot(hs, this.vh) || 1));
    c.drawImage(Javelin.sprite(Math.atan2(this.vy, this.vx), true, k), Math.round(this.x) - 28, Math.round(this.y) - 28);
  }
  draw(c) {
    if (!this.stuck) {
      const x = Math.round(this.x), y = Math.round(this.y - this.h), P = Javelin.profile();
      // a faint streak of disturbed air off the butt, along the way it came
      const ca = Math.cos(this.ang), sa = Math.sin(this.ang), bx = this.x - ca * P.uc, by = this.y - this.h - sa * P.uc;
      const pts = [[bx, by]].concat(this.trail.map(([tx, ty]) => [tx - ca * P.uc, ty - sa * P.uc]));
      c.fillStyle = '#d6ccb8';
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
        for (let j = 0; j < L; j++) { const f = (i + j / L) / (pts.length - 1); c.globalAlpha = 0.3 * (1 - f); c.fillRect(Math.round(lerp(x0, x1, j / L)), Math.round(lerp(y0, y1, j / L)), 1, 1); }
      }
      c.globalAlpha = 1;
      c.drawImage(Javelin.sprite(this.ang), x - 28, y - 28);
      return;
    }
    // stuck: point and head well into the ground (clipped away), a stub of shaft standing out behind it, its shadow
    // laid along the ground back toward the thrower, and a scuff of dirt where it went in
    const a = this.sang, fx = Math.cos(a), fy = Math.sin(a), gx = Math.round(this.x), gy = Math.round(this.y), bury = 19;
    const al = this.life < 1 ? this.life : 1, Lv = 26 * Math.cos(this.th);
    c.globalAlpha = al * 0.32; c.fillStyle = '#0c0608';
    for (let k = 0; k <= Lv; k++) { const sx = Math.round(gx - this.ux * k), sy = Math.round(gy - this.uy * k); c.fillRect(sx, sy, 1, 2); }
    c.globalAlpha = al * 0.75; c.fillStyle = '#1c130f'; c.fillRect(gx - 2, gy, 5, 1); c.fillRect(gx - 1, gy - 1, 3, 1);
    c.fillStyle = '#5a4434'; c.fillRect(gx + 2, gy - 1, 1, 1); c.fillRect(gx - 3, gy + 1, 1, 1);
    c.globalAlpha = 1;
    c.save();
    const px = -fy, py = fx, R = 80;                                               // the half of the screen behind the entry point
    c.beginPath(); c.moveTo(gx + px * R, gy + py * R); c.lineTo(gx - px * R, gy - py * R);
    c.lineTo(gx - px * R - fx * R, gy - py * R - fy * R); c.lineTo(gx + px * R - fx * R, gy + py * R - fy * R); c.closePath(); c.clip();
    const tip = Javelin.profile().prof.length - 1 - Javelin.profile().uc;            // middle to point
    if (al < 1) c.globalAlpha = al;
    c.drawImage(Javelin.sprite(a), Math.round(gx + fx * (bury - tip)) - 28, Math.round(gy + fy * (bury - tip)) - 28);
    c.globalAlpha = 1;
    c.restore();
  }
}
