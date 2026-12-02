// THE KNIGHT — movement, combat, animation, IK sword arm.
'use strict';

// ---------------- shared physics ----------------
function boxHits(level, x, y, r) {
  const ry = r * 0.6;
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r - 0.01) / TILE);
  const y0 = Math.floor((y - ry) / TILE), y1 = Math.floor((y + ry - 0.01) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (level.solid(tx, ty)) return true;
  return false;
}
function moveEntity(e, dx, dy, level, r) {
  let hitX = false, hitY = false;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 3));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (!boxHits(level, e.x + sx, e.y, r)) e.x += sx;
    else {
      hitX = true;
      if (Math.abs(sy) < 0.01) for (const n of [3, -3, 6, -6]) if (!boxHits(level, e.x + sx, e.y + n, r) && !boxHits(level, e.x, e.y + n, r)) { e.y += Math.sign(n) * 0.9; break; }
    }
    if (!boxHits(level, e.x, e.y + sy, r)) e.y += sy;
    else {
      hitY = true;
      if (Math.abs(sx) < 0.01) for (const n of [3, -3, 6, -6]) if (!boxHits(level, e.x + n, e.y + sy, r) && !boxHits(level, e.x + n, e.y, r)) { e.x += Math.sign(n) * 0.9; break; }
    }
  }
  if (level.props) for (const p of level.props) {
    if (!p.solid) continue;
    const ddx = e.x - p.x, ddy = (e.y - p.y) * 1.4, d = Math.hypot(ddx, ddy), m = p.r + r;
    if (d < m && d > 0.001) { const push = (m - d); e.x += ddx / d * push; e.y += ddy / d * push / 1.4; }
  }
  return { hitX, hitY };
}
function facingFromAngle(a) { return dir8(a); }
const DIR_ANG = { E: 0, SE: Math.PI / 4, S: Math.PI / 2, SW: 3 * Math.PI / 4, W: Math.PI, NW: -3 * Math.PI / 4, N: -Math.PI / 2, NE: -Math.PI / 4 };
const REST = { E: 0.8, SE: 1.05, S: 1.75, NE: 0.95, N: 1.35 };

// ---------------- shaded limb rasterizer (for the IK arm) ----------------
const LIMB_L = (() => { const v = [-0.6, -0.8, 0.55], l = Math.hypot(...v); return v.map(c => c / l); })();
const STEEL_RAMP = ['s0', 's1', 's2', 's3', 's4', 's5'].map(k => PAL[k]);
function limbPixels(ctx, x0, y0, x1, y1, r0, r1, mode, bias) {
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-6;
  const R = Math.max(r0, r1) + (mode === 'ol' ? 1 : 0);
  const bx0 = Math.floor(Math.min(x0, x1) - R - 1), bx1 = Math.ceil(Math.max(x0, x1) + R + 1);
  const by0 = Math.floor(Math.min(y0, y1) - R - 1), by1 = Math.ceil(Math.max(y0, y1) + R + 1);
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
    const px = x + 0.5, py = y + 0.5;
    const t = clamp(((px - x0) * dx + (py - y0) * dy) / L2, 0, 1);
    const ex = px - x0 - dx * t, ey = py - y0 - dy * t;
    let r = r0 + (r1 - r0) * t;
    if (mode === 'ol') r += 1;
    const d2 = ex * ex + ey * ey;
    if (d2 > r * r) continue;
    if (mode === 'ol') { ctx.fillStyle = PAL.k0; ctx.fillRect(x, y, 1, 1); continue; }
    const nx = ex / r, ny = ey / r, nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
    let i = nx * LIMB_L[0] + ny * LIMB_L[1] + nz * LIMB_L[2];
    if (d2 > (r - 1) * (r - 1) && ey > 0) i -= 0.35;  // dark lower rim
    const tt = clamp(i * 0.5 + 0.5 + bias, 0, 0.999);
    ctx.fillStyle = STEEL_RAMP[Math.floor(tt * 6)];
    ctx.fillRect(x, y, 1, 1);
  }
}

class Player {
  constructor() {
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.r = 6;
    this.maxHp = 100; this.hp = 100;
    this.flasks = 3; this.maxFlasks = 3;
    this.cinders = 0;
    this.weapon = { base: 'sword', tier: 0, affixes: [] };
    this.relics = [];
    this.state = 'move'; this.t = 0;
    this.face = 'S'; this.aimAng = Math.PI / 2; this.moveAng = Math.PI / 2;
    this.combo = 0; this.hitSet = new Set();
    this.bufAtk = 0; this.bufRoll = 0; this.bufHeavy = 0;
    this.iframes = 0; this.rollCd = 0; this.flash = 0;
    this.animDist = 0; this.breath = 0;
    this.bladeAng = 1.2; this.bladePrev = 1.2; this.handX = 0; this.handY = 0; this.elbowX = 0; this.elbowY = 0;
    this.smears = []; this.after = [];
    this.alive = true; this.deathT = 0;
    this.rollDir = 1; this.stepAcc = 0;
    this.charge = 0; this.charged = false; this.chargeMul = 1;
    this.rosaryUsed = false;
    this.lastAimT = 0; this.hurtDir = 0; this.thrustExt = 0;
    this.lantern = { x: 0, y: 0, r: 150, col: [0.95, 0.78, 0.6], i: 0.62, flick: 0.4, shadow: true, seed: 3 };
  }
  get def() { return WEAPON_DEFS[this.weapon.base]; }
  has(r) { return this.relics.includes(r); }
  get speedMul() { return (this.has('boots') ? 1.1 : 1); }
  get dmgMul() {
    let m = TIERS[this.weapon.tier].mul;
    if (this.weapon.affixes.includes('brutal')) m *= 1.25;
    if (this.has('crown')) m *= 1.3;
    return m;
  }
  get atkSpeed() { return (this.weapon.affixes.includes('swift') ? 1.18 : 1) * (this.def.slow || 1); }
  recalcMax() { const m = 100 - (this.has('crown') ? 20 : 0); this.maxHp = m; this.hp = Math.min(this.hp, m); }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }

  // ---------------- update ----------------
  update(dt, game) {
    const mv = Input.move();
    const sx = this.x - Cam.ox, sy = this.y - 20 - Cam.oy;
    let aim = Input.aim(sx, sy);
    if (aim === null) aim = (Math.hypot(mv.x, mv.y) > 0.2 ? Math.atan2(mv.y, mv.x) : this.aimAng);
    if (Input.mouse.moved) { this.lastAimT = 1.2; Input.mouse.moved = false; }
    this.lastAimT -= dt;
    this.aimAng = aim;
    const moving = Math.hypot(mv.x, mv.y) > 0.15;
    if (moving) this.moveAng = Math.atan2(mv.y, mv.x);

    this.bufAtk -= dt; this.bufRoll -= dt; this.bufHeavy -= dt;
    this.iframes -= dt; this.rollCd -= dt; this.flash -= dt;
    if (!this.alive) { this.updateDead(dt, game); return; }
    if (Input.hit('attack')) this.bufAtk = 0.25;
    if (Input.hit('dodge')) this.bufRoll = 0.16;
    if (Input.hit('heavy')) this.bufHeavy = 0.2;
    if (Input.hit('flask')) this.bufFlask = 0.35;
    this.bufFlask = (this.bufFlask || 0) - dt;

    this.t += dt;
    switch (this.state) {
      case 'move': {
        const spd = 138 * this.speedMul;
        const tx = mv.x * spd, ty = mv.y * spd;
        const dot = this.vx * tx + this.vy * ty;
        const acc = (moving ? (dot < 0 ? 3400 : 2200) : 1600);
        const ddx = tx - this.vx, ddy = ty - this.vy, dl = Math.hypot(ddx, ddy);
        if (dl > 0) { const st = Math.min(dl, acc * dt); this.vx += ddx / dl * st; this.vy += ddy / dl * st; }
        if (this.bufRoll > 0 && this.rollCd <= 0) this.startRoll(mv);
        else if (this.bufAtk > 0) this.startAttack(0, game);
        else if (this.bufHeavy > 0) this.startHeavy(game);
        else if (this.bufFlask > 0) { this.bufFlask = 0; this.startFlask(game); }
        break;
      }
      case 'attack': this.updateAttack(dt, game, mv); break;
      case 'heavy': this.updateHeavy(dt, game, mv); break;
      case 'roll': this.updateRoll(dt, game, mv); break;
      case 'flask': {
        const spd = 48;
        this.vx = approach(this.vx, mv.x * spd, 1300 * dt); this.vy = approach(this.vy, mv.y * spd, 1300 * dt);
        if (this.t > 0.38 && !this.healed) {
          this.healed = true;
          this.heal(Math.round(this.maxHp * 0.42));
          Audio2.play('heal'); FX.glow(this.x, this.y, 16, 16, PAL.x4); FX.flash(this.x, this.y - 12, 70, [1, 0.3, 0.25], 0.8, 0.4);
          game.healFlash = 0.3;
        }
        if (this.t > 0.62) this.state = 'move';
        if (this.bufRoll > 0 && this.t > 0.45) this.startRoll(mv);
        break;
      }
      case 'hurt': {
        this.vx *= Math.pow(0.002, dt); this.vy *= Math.pow(0.002, dt);
        if (this.t > 0.22) this.state = 'move';
        if (this.bufRoll > 0 && this.t > 0.12) this.startRoll(mv);
        break;
      }
    }
    const col = moveEntity(this, this.vx * dt, this.vy * dt, game.level, this.r);
    if (col.hitX && this.state === 'roll') this.vx *= 0.3;
    if (col.hitY && this.state === 'roll') this.vy *= 0.3;

    if (this.state === 'attack' || this.state === 'heavy') this.face = facingFromAngle(this.atkAng);
    else if (this.state !== 'roll') {
      if (moving) this.face = facingFromAngle(this.moveAng);
      else if (this.lastAimT > 0 && !Input.usingPad) this.face = facingFromAngle(this.aimAng);
    }
    const sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'move') {
      this.animDist += sp * dt;
      this.stepAcc += sp * dt;
      if (this.stepAcc > 30) { this.stepAcc = 0; Audio2.play('step'); FX.dust(this.x, this.y, 2, 0.6); }
    }
    this.breath += dt;
    this.updateWeaponPose(dt);
    for (let i = this.smears.length - 1; i >= 0; i--) { this.smears[i].life -= dt; if (this.smears[i].life <= 0) this.smears.splice(i, 1); }
    for (let i = this.after.length - 1; i >= 0; i--) { this.after[i].life -= dt; if (this.after[i].life <= 0) this.after.splice(i, 1); }
    this.lantern.x = this.x; this.lantern.y = this.y - 16;
  }

  // body-relative arm root per facing (matches the 32x48 sprite, anchor 16,45)
  shoulder() {
    const bob = this.bodyBob();
    const [base, flip] = DIR_BASE[this.face];
    const o = SPR.kn.shoulders[base];
    return { x: this.x + (flip ? -o[0] : o[0]), y: this.y + o[1] + bob };
  }
  bodyBob() {
    if (this.state === 'roll' || !this.alive) return 0;
    const sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'move' && sp > 25) { const f = Math.floor(this.animDist / 9) % 8; return (f % 4 === 1 || f % 4 === 2) ? 0 : 1; }
    return Math.floor(this.breath / 0.55) % 4 === 2 ? 1 : 0;
  }
  restAngle() {
    const [base, flip] = DIR_BASE[this.face];
    return flip ? Math.PI - REST[base] : REST[base];
  }

  // ---------------- attacks ----------------
  startAttack(i, game) {
    const a = this.aimAng;
    this.state = 'attack'; this.t = 0; this.combo = i; this.bufAtk = 0;
    this.atkAng = a; this.hitSet.clear();
    this.cur = this.def.combo[i];
    this.swung = false;
    this.vx *= 0.35; this.vy *= 0.35;
    this.face = facingFromAngle(a);
  }
  startHeavy(game) {
    this.state = 'heavy'; this.t = 0; this.bufHeavy = 0; this.atkAng = this.aimAng;
    this.cur = this.def.heavy; this.hitSet.clear(); this.swung = false;
    this.charge = 0; this.charged = false; this.phase = 'charge'; this.quaked = false;
    this.vx *= 0.3; this.vy *= 0.3;
    Audio2.play('charge');
  }
  driveSwing(dt, game, mv, A, tscale) {
    const t = this.t * tscale;
    const w = A.wind, a = A.act, r = A.rec;
    if (t < w * 0.6) { this.atkAng += angDiff(this.atkAng, this.aimAng) * Math.min(1, dt * 18); this.face = facingFromAngle(this.atkAng); }
    if (t < w) {
      const k = t / w;
      this.vx = approach(this.vx, -Math.cos(this.atkAng) * 20 * k, 1100 * dt);
      this.vy = approach(this.vy, -Math.sin(this.atkAng) * 20 * k, 1100 * dt);
      return 'wind';
    }
    if (t < w + a) {
      if (!this.swung) {
        this.swung = true;
        Audio2.play(A.big ? 'swingHeavy' : 'swing', A.big ? 0.8 : 1 + this.combo * 0.08);
        const mvDot = mv.x * Math.cos(this.atkAng) + mv.y * Math.sin(this.atkAng);
        const l = A.lunge * WS * (0.65 + 0.35 * Math.max(0, mvDot)) * Math.pow(this.chargeMul || 1, 0.3);
        this.vx = Math.cos(this.atkAng) * l; this.vy = Math.sin(this.atkAng) * l;
      }
      this.vx *= Math.pow(0.0008, dt); this.vy *= Math.pow(0.0008, dt);
      this.hitCheck(game, A, (t - w) / a);
      return 'act';
    }
    this.vx = approach(this.vx, 0, 1300 * dt); this.vy = approach(this.vy, 0, 1300 * dt);
    if (t < w + a + r) return 'rec';
    return 'done';
  }
  updateAttack(dt, game, mv) {
    const A = this.cur;
    const ph = this.driveSwing(dt, game, mv, A, this.atkSpeed);
    const t = this.t * this.atkSpeed;
    if (ph === 'wind' && this.bufRoll > 0 && this.rollCd <= 0) { this.startRoll(mv); return; }
    if (ph === 'rec') {
      const into = (t - A.wind - A.act) / A.rec;
      if (this.bufRoll > 0 && this.rollCd <= 0) { this.startRoll(mv); return; }
      if (this.bufAtk > 0 && into > 0.12) {
        const next = (this.combo + 1) % this.def.combo.length;
        if (next !== 0 || into > 0.7) { this.startAttack(next, game); return; }
      }
      if (this.bufHeavy > 0 && into > 0.2) { this.startHeavy(game); return; }
      if (into > 0.55 && Math.hypot(mv.x, mv.y) > 0.3) { this.state = 'move'; return; }
    }
    if (ph === 'done') { this.state = 'move'; this.combo = 0; }
  }
  updateHeavy(dt, game, mv) {
    if (this.phase === 'charge') {
      this.charge += dt;
      this.atkAng += angDiff(this.atkAng, this.aimAng) * Math.min(1, dt * 14);
      this.face = facingFromAngle(this.atkAng);
      this.vx = approach(this.vx, mv.x * 30, 900 * dt); this.vy = approach(this.vy, mv.y * 30, 900 * dt);
      if (this.charge > 0.55 && !this.charged) {
        this.charged = true; Audio2.play('charged');
        FX.sparks(this.handX, this.handY, -Math.PI / 2, 10, 'e4', 0.5);
        FX.flash(this.handX, this.handY, 60, [1, 0.8, 0.5], 1.0, 0.25);
      }
      if (this.charge > 0.08 && Math.random() < 0.4) FX.embers(this.handX, this.handY + 4, 1, 3);
      if (!Input.down('heavy') || this.charge > 1.0) {
        this.phase = 'swing'; this.t = this.cur.wind * 0.55;
        this.chargeMul = this.charged ? 1.6 : 1 + this.charge * 0.6;
      }
      if (this.bufRoll > 0 && this.rollCd <= 0) this.startRoll(mv);
      return;
    }
    const ph = this.driveSwing(dt, game, mv, this.cur, this.atkSpeed);
    if (ph === 'act' && !this.quaked) {
      this.quaked = true;
      if (this.charged || this.has('horn')) {
        const s = this.shoulder();
        const ex = s.x + Math.cos(this.atkAng) * 26, ey = s.y + 16 + Math.sin(this.atkAng) * 26;
        game.shockwave(ex, ey, this.has('horn') ? 84 : 66, Math.round(this.cur.dmg * 0.6 * this.dmgMul), 'player');
      }
    }
    if (ph === 'rec') {
      const into = (this.t * this.atkSpeed - this.cur.wind - this.cur.act) / this.cur.rec;
      if (this.bufRoll > 0 && this.rollCd <= 0) { this.startRoll(mv); return; }
      if (this.bufAtk > 0 && into > 0.4) { this.startAttack(0, game); return; }
    }
    if (ph === 'done') { this.state = 'move'; this.chargeMul = 1; }
  }
  startRoll(mv) {
    const a = Math.hypot(mv.x, mv.y) > 0.2 ? Math.atan2(mv.y, mv.x) : this.aimAng;
    this.state = 'roll'; this.t = 0; this.rollAng = a; this.bufRoll = 0;
    this.iframes = 0.27;
    this.rollDir = Math.cos(a) >= 0 ? 1 : -1;
    Audio2.play('roll');
    FX.dust(this.x, this.y, 7, 1.4);
    this.chargeMul = 1;
  }
  updateRoll(dt, game, mv) {
    const D = 0.32, k = this.t / D;
    if (Math.hypot(mv.x, mv.y) > 0.2) this.rollAng += angDiff(this.rollAng, Math.atan2(mv.y, mv.x)) * Math.min(1, dt * 4);
    const s = lerp(370, 80, easeOutCubic(Math.min(1, k))) * this.speedMul;
    this.vx = Math.cos(this.rollAng) * s; this.vy = Math.sin(this.rollAng) * s;
    if (Math.random() < 0.5) FX.dust(this.x, this.y, 1, 0.8);
    if (Math.floor(this.t / 0.04) !== Math.floor((this.t - dt) / 0.04)) this.after.push({ x: this.x, y: this.y, f: this.rollFrame(), flip: this.rollDir < 0, life: 0.16 });
    if (this.t >= D) {
      this.state = 'move'; this.rollCd = this.has('boots') ? 0.04 : 0.12;
      if (this.bufAtk > 0) this.startAttack(0, game);
    }
  }
  rollFrame() { return Math.min(3, Math.floor(this.t / 0.32 * 4)); }
  startFlask(game) {
    if (this.flasks <= 0) { Audio2.play('ui'); FX.text(this.x, this.y - 54, 'NO FLASKS', PAL.b1); return; }
    if (this.hp >= this.maxHp) { FX.text(this.x, this.y - 54, 'UNHURT', PAL.b1); return; }
    this.flasks--; this.state = 'flask'; this.t = 0; this.healed = false;
  }

  hitCheck(game, A, k) {
    const s = this.shoulder();
    const reach = ((A.reach || this.def.reach) + (this.chargeMul > 1.3 ? 4 : 0)) * WS;
    for (const e of game.enemies) {
      if (e.dead || e.spawning || this.hitSet.has(e)) continue;
      const ex = e.x, ey = e.y - e.h * 0.45;
      const dx = ex - s.x, dy = ey - s.y;
      const d = Math.hypot(dx, dy);
      let hit = false;
      if (A.thrust) {
        const ca = Math.cos(this.atkAng), sa = Math.sin(this.atkAng);
        const along = dx * ca + dy * sa, perp = Math.abs(-dx * sa + dy * ca);
        hit = along > -6 && along < reach * Math.min(1, 0.4 + k * 1.2) + e.r && perp < e.r + 8;
      } else {
        if (d - e.r > reach) continue;
        const ea = Math.atan2(dy, dx);
        const a0 = this.bladePrev, a1 = this.bladeAng;
        const pad = Math.atan2(e.r + 6, Math.max(d, 1));
        const lo = Math.min(0, angDiff(a0, a1)), hi = Math.max(0, angDiff(a0, a1));
        const rel = angDiff(a0, ea);
        hit = (rel >= lo - pad && rel <= hi + pad) || d < e.r + 9;
      }
      if (hit) {
        this.hitSet.add(e);
        let dmg = A.dmg * this.dmgMul * (this.chargeMul || 1);
        const crit = Math.random() < (this.weapon.affixes.includes('crit') ? 0.2 : 0) + (this.has('eye') ? 0.15 : 0) + 0.05;
        if (crit) dmg *= 1.75;
        dmg = Math.round(dmg * rr(0.92, 1.08));
        const tangent = A.thrust ? this.atkAng : this.bladeAng + (angDiff(this.bladePrev, this.bladeAng) >= 0 ? Math.PI / 2 : -Math.PI / 2);
        const away = Math.atan2(ey - this.y + 12, ex - this.x);
        const sprayAng = away + angDiff(away, tangent) * 0.5;
        const effects = {
          bleed: (A.bleed || 0) + (this.weapon.affixes.includes('bleed') ? 0.5 : 0),
          burn: (A.burn || 0) + (this.weapon.affixes.includes('burn') ? 0.4 : 0) + (this.has('cinder') ? 0.25 : 0),
          big: A.big, crit, poise: this.def.poise * (A.big ? 2 : 1), heavy: this.state === 'heavy', cutAng: tangent,
        };
        const killed = e.hurt(game, dmg, away, A.kb * WS * (this.chargeMul || 1), sprayAng, effects);
        game.onPlayerHit(e, dmg, crit, killed, A, sprayAng);
        if (this.has('fang')) this.heal(1);
        if (killed) {
          if (this.has('locket')) this.heal(4);
          if (this.weapon.affixes.includes('leech')) this.heal(3);
        }
      }
    }
  }

  // ---------------- damage ----------------
  hurt(game, dmg, ang, kb) {
    if (!this.alive || this.iframes > 0) return false;
    if (this.has('rosary') && !this.rosaryUsed && game.currentRoom && game.currentRoom.state === 'active') {
      this.rosaryUsed = true; this.iframes = 0.6;
      FX.text(this.x, this.y - 54, 'FORGIVEN', PAL.u3); Audio2.play('clang'); FX.glow(this.x, this.y, 18, 14, PAL.u3);
      return false;
    }
    if (this.has('shield')) dmg *= 0.8;
    dmg = Math.round(dmg * (1 + (game.loop || 0) * 0.25));
    this.hp -= dmg;
    this.iframes = 0.75; this.flash = 0.12;
    this.state = 'hurt'; this.t = 0; this.hurtDir = ang;
    this.vx = Math.cos(ang) * kb * WS; this.vy = Math.sin(ang) * kb * WS;
    Audio2.play('hurt');
    Cam.shake(0.45); Cam.kick(ang, 4);
    game.hitstop = Math.max(game.hitstop, 7);
    game.hurtFlash = 0.35;
    FX.blood(this.x, this.y, 18, ang, 0.8, 14, 1.1);
    FX.sparks(this.x, this.y - 16, ang, 6, 'e4', 0.8);
    FX.text(this.x, this.y - 50, dmg, PAL.x4);
    game.stats.damageTaken += dmg;
    if (this.hp <= 0) { this.hp = 0; this.die(game, ang); }
    return true;
  }
  die(game, ang) {
    this.alive = false; this.deathT = 0; this.state = 'dead';
    this.vx = Math.cos(ang) * 170; this.vy = Math.sin(ang) * 170;
    Audio2.play('death');
    game.hitstop = 14; game.slowmo = 1.2;
    Cam.shake(0.8);
    FX.blood(this.x, this.y, 16, ang, 1.2, 60, 1.5);
    FX.pool(this.x, this.y, 13, 4);
    FX.fountain(this.x, this.y, 14, 0.8, -Math.PI / 2);
  }
  updateDead(dt, game) {
    this.deathT += dt;
    this.vx *= Math.pow(0.01, dt); this.vy *= Math.pow(0.01, dt);
    moveEntity(this, this.vx * dt, this.vy * dt, game.level, this.r);
    this.lantern.i = Math.max(0.15, 0.62 - this.deathT * 0.2);
    this.lantern.x = this.x; this.lantern.y = this.y - 10;
  }

  // ---------------- weapon pose + IK ----------------
  updateWeaponPose(dt) {
    this.bladePrev = this.bladeAng;
    let target, snap = false;
    const A = this.cur, ts = this.atkSpeed;
    const swinging = (this.state === 'attack' || (this.state === 'heavy' && this.phase === 'swing')) && A;
    this.thrustExt = 0;
    if (swinging) {
      const t = this.t * ts;
      if (A.thrust) {
        target = this.atkAng; snap = true;
        if (t < A.wind) this.thrustExt = -5 * (t / A.wind);
        else if (t < A.wind + A.act) this.thrustExt = lerp(-5, 14, easeOutCubic((t - A.wind) / A.act));
        else this.thrustExt = lerp(14, 0, Math.min(1, (t - A.wind - A.act) / A.rec));
      } else {
        const from = this.atkAng + A.from, to = this.atkAng + A.to;
        const dir = Math.sign(A.to - A.from);
        if (t < A.wind) {
          target = lerp(this.restAngle(), from - dir * 0.25, easeOutCubic(t / A.wind)); snap = true;
          this.bladePrev = target;
        } else if (t < A.wind + A.act) {
          target = lerp(from, to, easeOutCubic((t - A.wind) / A.act)); snap = true;
        } else {
          const k = Math.min(1, (t - A.wind - A.act) / A.rec);
          target = lerp(to, to + dir * 0.15, easeOutCubic(Math.min(1, k * 3))); snap = true;
        }
      }
    } else if (this.state === 'heavy' && this.phase === 'charge') {
      const back = this.atkAng + this.cur.from - Math.sign(this.cur.to - this.cur.from) * 0.4;
      target = back + Math.sin(this.t * 40) * (this.charged ? 0.03 : 0.01);
    } else {
      const sp = Math.hypot(this.vx, this.vy);
      const bob = Math.sin(this.animDist * 0.2) * 0.12 * Math.min(1, sp / 80);
      target = this.restAngle() + bob;
    }
    if (snap) this.bladeAng = target;
    else this.bladeAng += angDiff(this.bladeAng, target) * Math.min(1, dt * 16);
    // hand target: arm reaches along blade angle during swings, hangs at rest otherwise
    const s = this.shoulder();
    let reach, hang;
    if (swinging || (this.state === 'heavy')) {
      const armA = A && A.thrust ? this.atkAng : this.bladeAng;
      reach = 13 + this.thrustExt;
      this.handX = s.x + Math.cos(armA) * reach;
      this.handY = s.y + 3 + Math.sin(armA) * reach * 0.8;
    } else {
      const sp = Math.hypot(this.vx, this.vy);
      const swing = Math.sin(this.animDist * 0.2) * Math.min(1, sp / 80) * 2.5;
      const fa = DIR_ANG[this.face];
      this.handX = s.x + Math.cos(fa) * 2.5 + Math.cos(fa) * swing;
      this.handY = s.y + 14 + Math.sin(fa) * swing * 0.5 - Math.abs(swing) * 0.3;
    }
    // two-bone IK (upper 7, fore 7)
    const L1 = 8, L2 = 7.5;
    let dx = this.handX - s.x, dy = this.handY - s.y;
    let d = Math.hypot(dx, dy);
    if (d > L1 + L2 - 0.2) { const k = (L1 + L2 - 0.2) / d; dx *= k; dy *= k; d = L1 + L2 - 0.2; this.handX = s.x + dx; this.handY = s.y + dy; }
    d = Math.max(d, 2);
    const base = Math.atan2(dy, dx);
    const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const bend = (s.x < this.x) ? 1 : -1;
    const ea = base + Math.acos(cosA) * bend;
    this.elbowX = s.x + Math.cos(ea) * L1; this.elbowY = s.y + Math.sin(ea) * L1;
    // smears
    if (swinging && !A.thrust) {
      const t = this.t * ts;
      if (t >= A.wind && t < A.wind + A.act + 0.02)
        this.smears.push({ cx: s.x, cy: s.y + 3, a0: this.bladePrev, a1: this.bladeAng, r0: 9, r1: (A.reach || this.def.reach) * WS + 3, life: 0.1, max: 0.1, big: A.big });
    } else if (swinging && A.thrust) {
      const t = this.t * ts;
      if (t >= A.wind && t < A.wind + A.act) this.smears.push({ thrust: true, cx: s.x, cy: s.y + 3, a0: this.atkAng, len: (A.reach || this.def.reach) * WS, life: 0.08, max: 0.08 });
    }
  }

  // ---------------- draw ----------------
  bodySprite() {
    const set = SPR.kn[DIR_BASE[this.face][0]];
    if (this.state === 'roll') return SPR.kn.ball[this.rollFrame()];
    const sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'move' && sp > 25) return set.run[Math.floor(this.animDist / 9) % 8];
    if (this.state === 'hurt') return set.hurt[0];
    if ((this.state === 'attack' || (this.state === 'heavy' && this.phase === 'swing')) && this.swung) return set.attack[0];
    if (this.state === 'heavy' && this.phase === 'charge') return set.attack[0];
    if (this.state === 'flask') return set.idle[2];
    return set.idle[Math.floor(this.breath / 0.55) % 4];
  }
  draw(ctx) {
    if (!this.alive) {
      const s = this.deathT < 0.6 ? SPR.kn.kneel : SPR.kn.dead;
      drawSprite(ctx, s, this.x, this.y, Math.cos(DIR_ANG[this.face]) < 0);
      return;
    }
    for (const a of this.after) {
      const s = SPR.kn.ball[a.f];
      ctx.globalAlpha = a.life / 0.16 * 0.45;
      const q = a.flip ? s.flipped : s;
      ctx.drawImage(q.sil(PAL.r1), Math.round(a.x - q.ox), Math.round(a.y - q.oy));
      ctx.globalAlpha = 1;
    }
    const flip = this.state === 'roll' ? this.rollDir < 0 : DIR_BASE[this.face][1];
    const spr = this.bodySprite();
    const blink = this.iframes > 0 && this.state !== 'roll' && Math.floor(this.iframes * 20) % 2 === 0;
    let ox = 0, oy = 0;
    if ((this.state === 'attack' || this.state === 'heavy') && this.swung) { ox = Math.round(Math.cos(this.atkAng) * 1.4); oy = Math.round(Math.sin(this.atkAng)); }
    if (this.state === 'heavy' && this.phase === 'charge') oy = 1;
    const base = DIR_BASE[this.face][0];
    const armBehind = this.state !== 'roll' && (base === 'N' || (base === 'NE' && Math.sin(this.bladeAng) < -0.3) || (Math.sin(this.bladeAng) < -0.8 && base !== 'S'));
    if (armBehind) this.drawArm(ctx);
    if (blink) ctx.globalAlpha = 0.45;
    if (this.flash > 0) {
      const s = flip ? spr.flipped : spr;
      ctx.drawImage(s.sil(PAL.white), Math.round(this.x + ox - s.ox), Math.round(this.y + oy - s.oy));
    } else drawSprite(ctx, spr, this.x + ox, this.y + oy, flip);
    ctx.globalAlpha = 1;
    if (!armBehind && this.state !== 'roll') this.drawArm(ctx);
  }
  drawArm(ctx) {
    const s = this.shoulder();
    const w = SPR.weapons[this.def.art];
    const n = w.rot.length;
    const idx = ((Math.round(this.bladeAng / TAU * n) % n) + n) % n;
    const r = w.rot[idx];
    const hx = this.handX, hy = this.handY, ex = this.elbowX, ey = this.elbowY;
    const bladeUnder = Math.sin(this.bladeAng) < -0.2 || DIR_BASE[this.face][0] === 'N';
    if (bladeUnder) ctx.drawImage(r.c, Math.round(hx) - r.ox, Math.round(hy) - r.oy);
    // outline pass then shaded pass
    limbPixels(ctx, s.x, s.y, ex, ey, 2.7, 2.4, 'ol');
    limbPixels(ctx, ex, ey, hx, hy, 2.4, 2.1, 'ol');
    limbPixels(ctx, hx, hy, hx, hy, 2.9, 2.9, 'ol');
    limbPixels(ctx, s.x, s.y, ex, ey, 2.7, 2.4, 'fill', -0.12);
    limbPixels(ctx, ex, ey, hx, hy, 2.4, 2.1, 'fill', -0.08);
    limbPixels(ctx, ex, ey, ex, ey, 2.9, 2.9, 'fill', 0.0);    // couter
    limbPixels(ctx, hx, hy, hx, hy, 2.9, 2.9, 'fill', -0.15);  // gauntlet
    if (!bladeUnder) ctx.drawImage(r.c, Math.round(hx) - r.ox, Math.round(hy) - r.oy);
  }
  drawEmissive(ctx) {
    for (const sm of this.smears) {
      const k = sm.life / sm.max;
      if (sm.thrust) {
        const ca = Math.cos(sm.a0), sa = Math.sin(sm.a0);
        for (let i = 12; i < sm.len; i++) {
          const x = Math.round(sm.cx + ca * i), y = Math.round(sm.cy + sa * i);
          ctx.fillStyle = i > sm.len - 8 ? PAL.s5 : (k > 0.5 ? PAL.s4 : PAL.s3);
          ctx.fillRect(x, y, 1, 1);
          if (k > 0.5 && i % 2 === 0) ctx.fillRect(x - Math.round(sa), y + Math.round(ca), 1, 1);
        }
        continue;
      }
      drawSmear(ctx, sm, k);
    }
    if (this.state === 'heavy' && this.phase === 'charge' && this.charged) {
      ctx.fillStyle = Math.floor(this.t * 20) % 2 ? PAL.e4 : PAL.e3;
      ctx.fillRect(Math.round(this.handX), Math.round(this.handY) - 1, 1, 1);
    }
    if (this.weapon.base === 'cleaver' && this.state !== 'roll' && this.alive) {
      const w = SPR.weapons.cleaver, n = w.rot.length;
      const idx = ((Math.round(this.bladeAng / TAU * n) % n) + n) % n;
      const r = w.rot[idx];
      if (r.e) ctx.drawImage(r.e, Math.round(this.handX) - r.ox, Math.round(this.handY) - r.oy);
    }
  }
}

// crescent smear rasterized per pixel; color by radius and age
function drawSmear(ctx, sm, k) {
  const R = sm.r1, cx = sm.cx, cy = sm.cy;
  const a0 = sm.a0, a1 = sm.a1;
  const span = angDiff(a0, a1);
  if (Math.abs(span) < 0.05) return;
  const x0 = Math.floor(cx - R), x1 = Math.ceil(cx + R), y0 = Math.floor(cy - R), y1 = Math.ceil(cy + R);
  const band = sm.big ? 12 : 9;
  const inner = Math.max(sm.r0, R - band * (0.45 + 0.55 * k));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) / 0.85;
    const d = Math.hypot(dx, dy);
    if (d > R || d < inner) continue;
    const rel = angDiff(a0, Math.atan2(dy, dx));
    if (span > 0 ? (rel < -0.02 || rel > span + 0.02) : (rel > 0.02 || rel < span - 0.02)) continue;
    const along = Math.abs(rel / span);
    const rr2 = (d - inner) / (R - inner);
    const v = rr2 * 0.8 + along * 0.6 + k * 0.3 - 0.45;
    const b = Lighting.bayer[((y & 3) * 4) + (x & 3)];
    if (v < b) continue;
    ctx.fillStyle = rr2 > 0.8 && along > 0.25 ? PAL.s5 : v > 0.8 ? PAL.s4 : v > 0.55 ? PAL.s3 : PAL.s2;
    ctx.fillRect(x, y, 1, 1);
  }
}
