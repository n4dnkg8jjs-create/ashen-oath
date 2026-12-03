// FEEL — the knight controller (placeholder body; swap the sprite in drawBody()).
'use strict';

const SWORD = {
  reach: 27,
  combo: [
    { wind: 0.055, act: 0.075, rec: 0.19, from: -1.85, to: 1.35, dmg: 12, kb: 150, lunge: 120, stop: 0, shake: 0.18, kick: 2.0 },
    { wind: 0.05, act: 0.075, rec: 0.19, from: 1.6, to: -1.6, dmg: 12, kb: 150, lunge: 120, stop: 0, shake: 0.18, kick: 2.0 },
    { wind: 0.11, act: 0.095, rec: 0.32, from: -2.6, to: 2.25, dmg: 24, kb: 320, lunge: 185, stop: 3, shake: 0.38, kick: 3.5, finisher: true, reach: 31 },
  ],
  heavy: { wind: 0.09, act: 0.12, rec: 0.38, from: -2.9, to: 2.9, dmg: 30, kb: 380, lunge: 240, stop: 4, shake: 0.55, kick: 4.5, heavy: true, reach: 34 },
};

class Knight {
  constructor(x, y) {
    this.x = x; this.y = y; this.z = 0; this.vx = 0; this.vy = 0; this.r = 4.5;
    this.hp = 100; this.maxHp = 100; this.alive = true;
    this.state = 'move'; this.t = 0;
    this.face = 0; this.aim = 0; this.moveDir = 0; this.flip = false;
    this.lean = 0; this.sqx = 1; this.sqy = 1; this.bob = 0;
    this.stepAcc = 0; this.stepSide = 1; this.bloodFeet = 0;
    this.blade = 1.2; this.bladePrev = 1.2; this.hand = { x: 0, y: 0 };
    this.iframes = 0; this.flash = 0; this.rollCd = 0;
    this.combo = 0; this.hitSet = new Set(); this.cur = null;
    this.charge = 0; this.charged = false; this.aimLock = 0;
    this.spr = Knight.makeSprite();
  }

  // ---------------------------------------------------------------- update
  update(dt, G) {
    this.t += dt; this.iframes -= dt; this.flash -= dt; this.rollCd -= dt; this.aimLock -= dt;
    const mv = Input.move(), moving = Math.hypot(mv.x, mv.y) > 0.15;
    if (moving) this.moveDir = Math.atan2(mv.y, mv.x);
    const aw = Input.aimWorld();
    if (aw) this.aim = aw.dir !== undefined ? aw.dir : Math.atan2(aw.y - (this.y - 8), aw.x - this.x);
    else if (moving) this.aim = this.moveDir;

    switch (this.state) {
      case 'move': this.updateMove(dt, mv, moving, G); break;
      case 'roll': this.updateRoll(dt, mv, G); break;
      case 'attack': this.updateAttack(dt, mv, G); break;
      case 'heavy': this.updateHeavy(dt, mv, G); break;
      case 'hurt':
        this.fric(dt, 0.004);
        if (this.t > 0.2) this.state = 'move';
        else if (this.t > 0.1 && Input.buffered('roll')) this.startRoll(mv, G);
        break;
    }
    const col = G.arena.move(this, this.vx * dt, this.vy * dt, this.r);
    if (this.state === 'roll' && (col.hitX || col.hitY)) { this.vx *= col.hitX ? -0.2 : 1; this.vy *= col.hitY ? -0.2 : 1; }
    Blood.kick(this.x, this.y, this.r + 2, this.vx, this.vy);

    // facing: attacks face the swing, otherwise face where you aim/move
    const fa = (this.state === 'attack' || this.state === 'heavy') ? this.atk : (moving ? this.moveDir : this.face);
    if (this.state !== 'roll') this.face = fa;
    if (Math.abs(Math.cos(this.face)) > 0.2) this.flip = Math.cos(this.face) < 0;

    // squash/stretch relax, lean
    this.sqx = damp(this.sqx, 1, 18, dt); this.sqy = damp(this.sqy, 1, 18, dt);
    const sp = Math.hypot(this.vx, this.vy);
    const leanT = this.state === 'roll' ? 0 : clamp(this.vx / TUNE.runSpeed, -1, 1) * TUNE.leanMax;
    this.lean = damp(this.lean, leanT, 14, dt);
    this.updateBlade(dt);
  }
  fric(dt, k) { const f = Math.pow(k, dt); this.vx *= f; this.vy *= f; }

  updateMove(dt, mv, moving, G) {
    const S = TUNE.runSpeed, tx = mv.x * S, ty = mv.y * S;
    const dot = this.vx * tx + this.vy * ty, sp = Math.hypot(this.vx, this.vy);
    let acc = moving ? S / TUNE.accelTime : S / TUNE.decelTime;
    if (moving && dot < 0) {                       // reversing: skid + turn boost
      acc *= TUNE.turnBoost;
      if (sp > S * 0.6 && !this.skid) { this.skid = 0.12; FX.puff(this.x, this.y, 5, 35, Math.atan2(this.vy, this.vx)); Audio2.play('step', 1.4); this.sqx = 1.2; this.sqy = 0.82; }
    }
    if (this.skid > 0) this.skid -= dt; else this.skid = 0;
    if (moving && sp < 8) { this.sqx = 0.86; this.sqy = 1.14; }    // anticipation stretch on start
    if (!moving && sp > S * 0.7) { this.sqx = 1.12; this.sqy = 0.9; } // plant on stop
    const dx = tx - this.vx, dy = ty - this.vy, dl = Math.hypot(dx, dy);
    if (dl > 0) { const st = Math.min(dl, acc * dt); this.vx += dx / dl * st; this.vy += dy / dl * st; }
    // steps
    const nsp = Math.hypot(this.vx, this.vy);
    this.stepAcc += nsp * dt;
    this.bob = nsp > 20 ? Math.abs(Math.sin(this.stepAcc / 13 * Math.PI)) : 0;
    if (this.stepAcc > 13) {
      this.stepAcc = 0; this.stepSide *= -1;
      const a = Math.atan2(this.vy, this.vx), fx = this.x - Math.sin(a) * this.stepSide * 2, fy = this.y + Math.cos(a) * this.stepSide * 1;
      FX.puff(fx, fy, 1, 10);
      Blood.footstep(this, Math.round(fx), Math.round(fy), a);
      Audio2.play('step', this.bloodFeet > 0.1 ? 0.7 : 1);
      if (this.bloodFeet > 0.1) Audio2.play('splat');
    }
    if (Input.buffered('roll') && this.rollCd <= 0) return this.startRoll(mv, G);
    if (Input.consume('attack')) return this.startAttack(0, G);
    if (Input.consume('heavy')) return this.startHeavy(G);
  }

  // ---------------------------------------------------------------- roll
  startRoll(mv, G) {
    Input.consume('roll');
    const has = Math.hypot(mv.x, mv.y) > 0.2;
    this.rollDir = has ? Math.atan2(mv.y, mv.x) : this.face;
    this.state = 'roll'; this.t = 0; this.rollPrev = 0;
    this.sqx = 1.25; this.sqy = 0.75;
    this.face = this.rollDir; this.flip = Math.cos(this.rollDir) < 0;
    FX.puff(this.x, this.y, 6, 40, this.rollDir + Math.PI);
    Audio2.play('roll');
  }
  updateRoll(dt, mv, G) {
    const T = TUNE.rollTime, k = Math.min(1, this.t / T);
    if (Math.hypot(mv.x, mv.y) > 0.2) this.rollDir += clamp(angDiff(this.rollDir, Math.atan2(mv.y, mv.x)), -TUNE.rollSteer * dt, TUNE.rollSteer * dt);
    const pos = TUNE.rollDist * easeOutQuad(k), d = (pos - this.rollPrev) / dt; this.rollPrev = pos;
    this.vx = Math.cos(this.rollDir) * d; this.vy = Math.sin(this.rollDir) * d;
    this.invuln = this.t >= TUNE.rollIFrom && this.t <= TUNE.rollITo;
    this.z = Math.sin(k * Math.PI) * 2;
    if (Math.floor(this.t / 0.035) !== Math.floor((this.t - dt) / 0.035)) {
      const x = this.x, y = this.y, a = this.rollAngle(), f = this.flip;
      FX.ghost(ctx => this.drawBody(ctx, x, y, a, 1, 1, f, '#7a2a2a'), 0.16);
    }
    if (rnd() < 0.4) FX.puff(this.x, this.y, 1, 12);
    if (k > 0.72) {   // late-roll cancels
      if (Input.consume('attack')) { this.z = 0; return this.startAttack(0, G); }
      if (Input.consume('heavy')) { this.z = 0; return this.startHeavy(G); }
    }
    if (k >= 1) {
      this.state = 'move'; this.z = 0; this.invuln = false; this.rollCd = TUNE.rollCooldown;
      this.sqx = 1.15; this.sqy = 0.88; FX.puff(this.x, this.y, 3, 18);
      this.vx *= 0.45; this.vy *= 0.45;
    }
  }
  rollAngle() { return (this.flip ? -1 : 1) * Math.min(1, this.t / TUNE.rollTime) * TAU; }

  // ---------------------------------------------------------------- attacks
  pickTarget(G, dir) {
    // soft aim-assist: bend the swing toward the best enemy inside a cone
    let best = null, bs = 1e9;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const dx = e.x - this.x, dy = e.y - this.y, d = Math.hypot(dx, dy);
      if (d > TUNE.magnetRange + SWORD.reach) continue;
      const da = Math.abs(angDiff(dir, Math.atan2(dy, dx)));
      if (da > TUNE.magnetAngle) continue;
      const score = d + da * 40;
      if (score < bs) { bs = score; best = e; }
    }
    return best;
  }
  startAttack(i, G) {
    this.state = 'attack'; this.t = 0; this.combo = i; this.cur = SWORD.combo[i];
    this.hitSet.clear(); this.swung = false;
    let dir = this.aim;
    const tg = this.pickTarget(G, dir);
    if (tg) dir = dir + angDiff(dir, Math.atan2(tg.y - this.y, tg.x - this.x)) * 0.75;
    this.atk = dir; this.target = tg;
    this.vx *= 0.25; this.vy *= 0.25;
  }
  startHeavy(G) {
    this.state = 'heavy'; this.t = 0; this.phase = 'charge'; this.charge = 0; this.charged = false;
    this.cur = SWORD.heavy; this.hitSet.clear(); this.swung = false; this.atk = this.aim;
    this.vx *= 0.3; this.vy *= 0.3; Audio2.play('charge');
  }
  // shared swing driver
  swing(dt, A, G, power = 1) {
    const t = this.t;
    if (t < A.wind) {
      // anticipation: tiny pull-back, keep tracking aim during the first half of windup
      if (t < A.wind * 0.6) this.atk += angDiff(this.atk, this.aim) * Math.min(1, dt * 14) * (this.target ? 0.3 : 1);
      this.vx = approach(this.vx, -Math.cos(this.atk) * 18, 900 * dt); this.vy = approach(this.vy, -Math.sin(this.atk) * 18, 900 * dt);
      return 'wind';
    }
    if (t < A.wind + A.act) {
      if (!this.swung) {
        this.swung = true;
        Audio2.play(A.heavy || A.finisher ? 'swingHeavy' : 'swing', 1 + this.combo * 0.07);
        // lunge, but never past the target (stop ~just short of it)
        let L = A.lunge * power;
        if (this.target && !this.target.dead) { const d = Math.hypot(this.target.x - this.x, this.target.y - this.y) - this.target.r - 8; L = clamp(d * 7, 0, L); }
        this.vx = Math.cos(this.atk) * L; this.vy = Math.sin(this.atk) * L;
        this.sqx = 1.18; this.sqy = 0.86;
        FX.arc({ x: this.x, y: this.y - 9, a0: this.atk + A.from, a1: this.atk + A.to, r0: 6, r1: (A.reach || SWORD.reach) + 2, life: A.heavy ? 0.13 : 0.09, hot: this.charged });
      }
      this.fric(dt, 0.0006);
      this.hits(G, A, power);
      return 'act';
    }
    this.fric(dt, 0.0015);
    return t < A.wind + A.act + A.rec ? 'rec' : 'done';
  }
  updateAttack(dt, mv, G) {
    const A = this.cur, ph = this.swing(dt, A, G);
    const into = (this.t - A.wind - A.act) / A.rec;
    if (ph === 'wind' && this.t < A.wind * 0.5 && Input.buffered('roll') && this.rollCd <= 0) return this.startRoll(mv, G);
    if (ph === 'rec') {
      if (Input.buffered('roll')) return this.startRoll(mv, G);
      if (into > 0.18 && Input.buffered('attack')) {
        const next = this.combo + 1;
        if (next < SWORD.combo.length) { Input.consume('attack'); return this.startAttack(next, G); }
        if (into > 0.75) { Input.consume('attack'); return this.startAttack(0, G); }
      }
      if (into > 0.25 && Input.consume('heavy')) return this.startHeavy(G);
      if (into > 0.6 && Math.hypot(mv.x, mv.y) > 0.3) { this.state = 'move'; return; }   // walk-out cancel
    }
    if (ph === 'done') this.state = 'move';
  }
  updateHeavy(dt, mv, G) {
    if (this.phase === 'charge') {
      this.charge += dt;
      this.atk += angDiff(this.atk, this.aim) * Math.min(1, dt * 12);
      this.vx = approach(this.vx, mv.x * 26, 700 * dt); this.vy = approach(this.vy, mv.y * 26, 700 * dt);
      if (this.charge > 0.5 && !this.charged) { this.charged = true; Audio2.play('charged'); FX.spark(this.hand.x, this.hand.y, -Math.PI / 2, 10, 120); FX.ring(this.x, this.y, 2, 16, 0.25, '#ffd28a'); this.flash = 0.05; }
      if (!Input.held('heavy') || this.charge > 1.2) {
        this.phase = 'swing'; this.t = 0;
        const tg = this.pickTarget(G, this.atk); this.target = tg;
        if (tg) this.atk += angDiff(this.atk, Math.atan2(tg.y - this.y, tg.x - this.x)) * 0.6;
      }
      if (Input.buffered('roll')) return this.startRoll(mv, G);
      return;
    }
    const power = this.charged ? 1.5 : 1 + this.charge * 0.6;
    const ph = this.swing(dt, this.cur, G, power);
    if (ph === 'act' && this.charged && !this.quaked) {
      this.quaked = true;
      const ex = this.x + Math.cos(this.atk) * 24, ey = this.y + Math.sin(this.atk) * 20;
      FX.ring(ex, ey, 3, 40, 0.3, '#ffd28a'); FX.puff(ex, ey, 14, 70); Cam.shake(0.3); Audio2.play('slam');
      for (const e of G.enemies) if (!e.dead && !this.hitSet.has(e) && Math.hypot(e.x - ex, e.y - ey) < 40) { this.hitSet.add(e); G.hitEnemy(this, e, { dmg: 14, kb: 260, shake: 0.2, kick: 2, stop: 2, heavy: true }, Math.atan2(e.y - ey, e.x - ex), Math.atan2(e.y - ey, e.x - ex)); }
    }
    if (ph === 'rec' && Input.buffered('roll')) { this.quaked = false; return this.startRoll(mv, G); }
    if (ph === 'done') { this.state = 'move'; this.quaked = false; }
  }
  // swept-arc hit detection between last frame's blade angle and this frame's
  hits(G, A, power) {
    const R = (A.reach || SWORD.reach) + (power > 1.3 ? 4 : 0);
    const cx = this.x, cy = this.y - 6;
    const a0 = this.bladePrev, a1 = this.blade, span = angDiff(a0, a1);
    for (const e of G.enemies) {
      if (e.dead || this.hitSet.has(e)) continue;
      const dx = e.x - cx, dy = (e.y - 8) - cy, d = Math.hypot(dx, dy);
      if (d - e.r > R) continue;
      const rel = angDiff(a0, Math.atan2(dy, dx)), pad = Math.atan2(e.r + 3, Math.max(d, 1));
      const inside = span >= 0 ? (rel >= -pad && rel <= span + pad) : (rel <= pad && rel >= span - pad);
      if (!inside && d > e.r + 7) continue;
      this.hitSet.add(e);
      const cut = this.blade + (span >= 0 ? Math.PI / 2 : -Math.PI / 2);   // direction the blade is travelling
      const away = Math.atan2(e.y - this.y, e.x - this.x);
      G.hitEnemy(this, e, Object.assign({}, A, { dmg: Math.round(A.dmg * power), kb: A.kb * power }), cut, away);
    }
  }
  updateBlade(dt) {
    this.bladePrev = this.blade;
    const A = this.cur, t = this.t;
    let target, snap = false;
    const swinging = (this.state === 'attack' || (this.state === 'heavy' && this.phase === 'swing')) && A;
    if (swinging) {
      const dir = Math.sign(A.to - A.from) || 1;
      if (t < A.wind) { target = lerp(this.restAngle(), this.atk + A.from - dir * 0.3, easeOutCubic(t / A.wind)); snap = true; this.bladePrev = target; }
      else if (t < A.wind + A.act) { target = this.atk + lerp(A.from, A.to, easeOutCubic((t - A.wind) / A.act)); snap = true; }
      else target = this.atk + A.to + dir * 0.18 * easeOutCubic(Math.min(1, (t - A.wind - A.act) / 0.08));
      if (!snap) snap = true;
    } else if (this.state === 'heavy') {
      target = this.atk + SWORD.heavy.from - 0.5 + Math.sin(this.t * 50) * (this.charged ? 0.04 : 0.015);
    } else target = this.restAngle() + Math.sin(this.stepAcc / 13 * Math.PI) * 0.12 * Math.min(1, Math.hypot(this.vx, this.vy) / 60);
    if (snap) this.blade = target; else this.blade += angDiff(this.blade, target) * Math.min(1, dt * 18);
    const reachHand = swinging ? 7 : 5;
    this.hand.x = this.x + Math.cos(this.blade) * reachHand; this.hand.y = this.y - 8 + Math.sin(this.blade) * reachHand * 0.8;
  }
  restAngle() { return this.flip ? Math.PI - 0.9 : 0.9; }

  hurt(G, dmg, ang) {
    if (!this.alive || this.iframes > 0 || this.invuln) return false;
    this.hp -= dmg; this.iframes = 0.7; this.flash = 0.1; this.state = 'hurt'; this.t = 0;
    this.vx = Math.cos(ang) * 210; this.vy = Math.sin(ang) * 210;
    G.hitstop = Math.max(G.hitstop, 6); Cam.shake(0.45); Cam.kick(ang, 4); G.hurtFlash = 0.3;
    Blood.spray(this.x, this.y, 10, ang, 0.7, 14, 150); Blood.mistPuff(this.x, this.y, 10, ang, 3);
    FX.spark(this.x, this.y - 10, ang, 8, 160); Audio2.play('hurt');
    return true;
  }

  // ---------------------------------------------------------------- draw
  static makeSprite() {
    // PLACEHOLDER knight (14x20). Replace with your own sprite sheet frames.
    const c = makeCanvas(14, 20), x = c.getContext('2d');
    const R = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    R('#0b0a0e', 3, 0, 8, 20); R('#0b0a0e', 1, 7, 12, 8);              // outline mass
    R('#7c2224', 5, 0, 3, 2);                                           // plume
    R('#9aa4b4', 4, 2, 6, 6); R('#c6cfda', 4, 2, 3, 2); R('#1a1820', 6, 4, 4, 1); // helm + slit
    R('#6f7888', 2, 8, 10, 6); R('#9aa4b4', 2, 8, 3, 2);                // pauldrons / chest
    R('#8a2426', 6, 9, 3, 6); R('#d8cfb4', 7, 10, 1, 3);                // tabard + cross
    R('#555d6c', 4, 14, 6, 2);
    R('#4b5260', 4, 16, 2, 4); R('#4b5260', 8, 16, 2, 4); R('#2c3038', 4, 19, 3, 1); R('#2c3038', 8, 19, 3, 1);
    return c;
  }
  drawBody(ctx, x, y, rot, sx, sy, flip, tint) {
    const s = this.spr;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y - this.z));
    if (rot) { ctx.translate(0, -10); ctx.rotate(rot); ctx.translate(0, 10); }
    ctx.scale((flip ? -1 : 1) * sx, sy);
    if (tint) { ctx.globalCompositeOperation = 'source-over'; }
    ctx.drawImage(tint ? Knight.tinted(s, tint) : s, -7, -20 - Math.round(this.bob));
    ctx.restore();
  }
  static tinted(s, col) {
    Knight._tc = Knight._tc || {};
    if (!Knight._tc[col]) { const c = makeCanvas(s.width, s.height), x = c.getContext('2d'); x.drawImage(s, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, s.width, s.height); Knight._tc[col] = c; }
    return Knight._tc[col];
  }
  drawSword(ctx) {
    const a = this.blade, L = 18, hx = Math.round(this.hand.x), hy = Math.round(this.hand.y);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(a);
    ctx.fillStyle = '#0b0a0e'; ctx.fillRect(-3, -2, L + 5, 4);
    ctx.fillStyle = '#5a4030'; ctx.fillRect(-2, -1, 3, 2);           // grip
    ctx.fillStyle = '#b08a4a'; ctx.fillRect(1, -2, 1, 4);            // guard
    ctx.fillStyle = '#c9d2dc'; ctx.fillRect(2, -1, L, 1); ctx.fillStyle = '#7d8796'; ctx.fillRect(2, 0, L, 1);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(L, -1, 1, 1);
    ctx.restore();
  }
  draw(ctx) {
    const blink = this.iframes > 0 && Math.floor(this.iframes * 24) % 2 === 0;
    if (blink) ctx.globalAlpha = 0.5;
    const behind = Math.sin(this.blade) < -0.25;
    if (behind && this.state !== 'roll') this.drawSword(ctx);
    const rot = this.state === 'roll' ? this.rollAngle() : this.lean;
    this.drawBody(ctx, this.x, this.y, rot, this.sqx, this.sqy, this.flip, this.flash > 0 ? '#ffffff' : null);
    if (!behind && this.state !== 'roll') this.drawSword(ctx);
    ctx.globalAlpha = 1;
  }
}
