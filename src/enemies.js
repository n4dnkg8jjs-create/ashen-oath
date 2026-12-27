// DEMONS — AI, telegraphs, poise/stagger, status effects, dismemberment.
'use strict';

const ENEMY_DEFS = {
  husk: { hp: 44, r: 8, h: 46, speed: 62, mass: 1, poise: 18, dmg: 14, cinders: 3, name: 'Husk' },
  stalker: { hp: 30, r: 9, h: 30, speed: 150, mass: 0.8, poise: 10, dmg: 12, cinders: 3, name: 'Stalker' },
  brute: { hp: 200, r: 17, h: 66, speed: 46, mass: 4, poise: 75, dmg: 26, cinders: 10, name: 'Brute' },
  priest: { hp: 56, r: 9, h: 52, speed: 60, mass: 1, poise: 22, dmg: 11, cinders: 6, name: 'Hollow Priest' },
  sovereign: { hp: 1300, r: 22, h: 100, speed: 58, mass: 8, poise: 240, dmg: 30, cinders: 120, name: 'The Ashen Sovereign', boss: true },
};

class Enemy {
  constructor(type, x, y, game) {
    const d = ENEMY_DEFS[type];
    this.type = type; this.def = d;
    const depthMul = 1 + (game.depth - 1) * 0.2 + (game.loop || 0) * 0.6;
    this.maxHp = this.hp = Math.round(d.hp * depthMul);
    this.dmg = Math.round(d.dmg * (1 + (game.depth - 1) * 0.1 + (game.loop || 0) * 0.3));
    this.r = d.r; this.h = d.h; this.speed = d.speed * rr(0.9, 1.1); this.mass = d.mass;
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.z = 0;
    this.poise = d.poise; this.poiseMax = d.poise;
    this.state = 'spawn'; this.t = 0; this.face = 1;
    this.flash = 0; this.dead = false; this.spawning = true; this.spawnT = 0;
    this.burn = 0; this.bleed = 0; this.dotAcc = 0;
    this.anim = 0; this.cd = rr(0.5, 1.5); this.blinkCd = 2;
    this.boss = !!d.boss;
    this.hitStunned = 0; this.seed = Math.random() * 100;
    this.lastHitAng = 0;
  }
  get spr() { return SPR[this.type]; }

  update(dt, game) {
    const p = game.player;
    this.t += dt; this.anim += dt;
    this.flash -= dt;
    this.cd -= dt; this.blinkCd -= dt;
    if (this.spawning) {
      this.spawnT += dt;
      if (Math.random() < 0.5) FX.smoke(this.x, this.y, 1, PAL.c1);
      if (this.spawnT > 0.85) { this.spawning = false; this.state = 'chase'; this.t = 0; }
      return;
    }
    // poise regen
    this.poise = Math.min(this.poiseMax, this.poise + this.poiseMax * 0.25 * dt);
    // damage over time
    if (this.burn > 0 || this.bleed > 0) {
      this.dotAcc += dt;
      if (this.burn > 0) { this.burn -= dt; if (Math.random() < 0.6) FX.embers(this.x, this.y - this.h * 0.5, 1, this.r); }
      if (this.bleed > 0) { this.bleed -= dt; if (Math.random() < 0.3) FX.blood(this.x, this.y, this.h * 0.4, rr(0, TAU), 0.3, 1, 0.3); }
      if (this.dotAcc >= 0.5) {
        this.dotAcc = 0;
        const dmg = (this.burn > 0 ? 4 : 0) + (this.bleed > 0 ? 3 : 0);
        this.hp -= dmg; FX.text(this.x + rr(-4, 4), this.y - this.h - 6, dmg, this.burn > 0 ? PAL.e3 : PAL.x4);
        if (this.hp <= 0) { this.die(game, rr(0, TAU), rr(0, TAU), { dot: true }); return; }
      }
    }
    const dx = p.x - this.x, dy = p.y - this.y;
    const dist = Math.hypot(dx, dy);
    const angTo = Math.atan2(dy, dx);
    if (p.alive && dist < 520) this.lastPlayerAng = angTo; else this.lastPlayerAng = undefined;
    if (this.state === 'hurt') {
      this.vx *= Math.pow(0.004, dt); this.vy *= Math.pow(0.004, dt);
      if (this.t > this.stunT) { this.state = 'chase'; this.t = 0; }
    } else {
      switch (this.type) {
        case 'husk': this.aiHusk(dt, game, p, dist, angTo); break;
        case 'stalker': this.aiStalker(dt, game, p, dist, angTo); break;
        case 'brute': case 'sovereign': this.aiBrute(dt, game, p, dist, angTo); break;
        case 'priest': this.aiPriest(dt, game, p, dist, angTo); break;
      }
    }
    // separation from other enemies
    for (const o of game.enemies) {
      if (o === this || o.dead) continue;
      const ox = this.x - o.x, oy = this.y - o.y, d = Math.hypot(ox, oy), m = this.r + o.r;
      if (d < m && d > 0.01) { const push = (m - d) * 0.5 * (o.mass / (this.mass + o.mass)) * 2; this.x += ox / d * push; this.y += oy / d * push; }
    }
    // soft push vs player (not when attacking)
    if (p.alive && p.state !== 'roll' && dist < this.r + p.r && dist > 0.01) {
      const push = (this.r + p.r - dist) * 0.5;
      this.x -= dx / dist * push * (1 / this.mass); this.y -= dy / dist * push * (1 / this.mass);
    }
    moveEntity(this, this.vx * dt, this.vy * dt, game.level, this.r);
  }

  steer(dt, ang, spd, acc = 900) {
    this.vx = approach(this.vx, Math.cos(ang) * spd, acc * dt);
    this.vy = approach(this.vy, Math.sin(ang) * spd, acc * dt);
  }
  stop(dt, acc = 900) { this.vx = approach(this.vx, 0, acc * dt); this.vy = approach(this.vy, 0, acc * dt); }

  // ---------------- HUSK ----------------
  aiHusk(dt, game, p, dist, angTo) {
    const see = p.alive && dist < 420;
    switch (this.state) {
      case 'chase':
        if (!see) { this.stop(dt); break; }
        this.face = Math.cos(angTo) >= 0 ? 1 : -1;
        this.steer(dt, angTo + Math.sin(this.anim * 1.7 + this.seed) * 0.35, this.speed);
        if (dist < 50 && this.cd <= 0) { this.state = 'windup'; this.t = 0; this.lockAng = angTo; Audio2.play('growl', 1.2); }
        break;
      case 'windup':
        this.stop(dt, 1200);
        this.vx -= Math.cos(this.lockAng) * 30 * dt; this.vy -= Math.sin(this.lockAng) * 30 * dt;
        this.lockAng += angDiff(this.lockAng, angTo) * Math.min(1, dt * 3);
        this.face = Math.cos(this.lockAng) >= 0 ? 1 : -1;
        if (this.t > 0.5) { this.state = 'strike'; this.t = 0; this.hitDone = false; this.vx = Math.cos(this.lockAng) * 330; this.vy = Math.sin(this.lockAng) * 330; Audio2.play('swing', 0.7); }
        break;
      case 'strike':
        this.vx *= Math.pow(0.004, dt); this.vy *= Math.pow(0.004, dt);
        if (!this.hitDone && this.t > 0.04) this.meleeHit(game, p, 30, 18, this.lockAng);
        if (this.t > 0.2) { this.state = 'recover'; this.t = 0; }
        break;
      case 'recover':
        this.stop(dt, 600);
        if (this.t > 0.6) { this.state = 'chase'; this.t = 0; this.cd = rr(0.4, 1.0); }
        break;
    }
  }
  meleeHit(game, p, fwd, rad, ang) {
    const hx = this.x + Math.cos(ang) * fwd, hy = this.y + Math.sin(ang) * fwd * 0.8;
    if (Math.hypot(p.x - hx, p.y - hy) < rad + p.r) {
      this.hitDone = true;
      if (p.hurt(game, this.dmg, ang, 150)) { FX.sparks(p.x, p.y - 20, ang, 4, 'x4', 0.7); }
    }
  }

  // ---------------- STALKER ----------------
  aiStalker(dt, game, p, dist, angTo) {
    switch (this.state) {
      case 'chase': {
        if (!p.alive) { this.stop(dt); break; }
        this.face = Math.cos(angTo) >= 0 ? 1 : -1;
        const want = 120;
        const orbit = angTo + Math.PI / 2 * (this.seed > 50 ? 1 : -1);
        const toward = dist > want ? angTo : dist < want * 0.7 ? angTo + Math.PI : orbit;
        const mix = Math.atan2(Math.sin(toward) + Math.sin(orbit) * 0.8, Math.cos(toward) + Math.cos(orbit) * 0.8);
        this.steer(dt, mix, this.speed, 1400);
        if (this.cd <= 0 && dist < 200 && game.level.los(this.x, this.y - 8, p.x, p.y - 8)) { this.state = 'crouch'; this.t = 0; Audio2.play('shriek'); }
        break;
      }
      case 'crouch':
        this.stop(dt, 1600);
        this.face = Math.cos(angTo) >= 0 ? 1 : -1;
        if (this.t > 0.45) {
          this.state = 'leap'; this.t = 0; this.hitDone = false;
          const lead = 0.2;
          const tx = p.x + p.vx * lead, ty = p.y + p.vy * lead;
          this.lockAng = Math.atan2(ty - this.y, tx - this.x);
          this.vx = Math.cos(this.lockAng) * 430; this.vy = Math.sin(this.lockAng) * 430;
        }
        break;
      case 'leap':
        this.z = Math.sin(Math.min(1, this.t / 0.38) * Math.PI) * 20;
        if (!this.hitDone && Math.hypot(p.x - this.x, p.y - this.y) < this.r + p.r + 8) {
          this.hitDone = true; p.hurt(game, this.dmg, this.lockAng, 190);
        }
        if (this.t > 0.38) { this.z = 0; this.state = 'recover'; this.t = 0; FX.dust(this.x, this.y, 6, 1); }
        break;
      case 'recover':
        this.stop(dt, 1500);
        if (this.t > 0.6) { this.state = 'chase'; this.t = 0; this.cd = rr(1.2, 2.4); }
        break;
    }
  }

  // ---------------- BRUTE / SOVEREIGN ----------------
  aiBrute(dt, game, p, dist, angTo) {
    const boss = this.boss;
    switch (this.state) {
      case 'chase':
        if (!p.alive) { this.stop(dt); break; }
        this.face = Math.cos(angTo) >= 0 ? 1 : -1;
        this.steer(dt, angTo, this.speed * (boss && this.hp < this.maxHp * 0.5 ? 1.35 : 1), 500);
        if (dist < (boss ? 95 : 72) && this.cd <= 0) {
          this.state = 'windup'; this.t = 0; this.lockAng = angTo; Audio2.play(boss ? 'bossRoar' : 'growl', 0.6);
          this.slamX = this.x + Math.cos(angTo) * 36; this.slamY = this.y + Math.sin(angTo) * 30;
        } else if (boss && this.cd <= 0 && dist > 160) {
          // ranged: hurl a volley of cinders
          this.state = 'volley'; this.t = 0; this.shots = 0; Audio2.play('cast');
        }
        break;
      case 'windup':
        this.stop(dt, 1200);
        this.face = Math.cos(this.lockAng) >= 0 ? 1 : -1;
        if (this.t > (boss ? 0.75 : 0.85)) {
          this.state = 'slam'; this.t = 0;
          const R = boss ? 62 : 50;
          Audio2.play('slam'); Cam.shake(boss ? 0.75 : 0.6); game.hitstop = Math.max(game.hitstop, 4);
          FX.debris(this.slamX, this.slamY, 26, 1.3); FX.dust(this.slamX, this.slamY, 22, 3);
          FX.flash(this.slamX, this.slamY - 8, 110, [1, 0.55, 0.3], 1.2, 0.3);
          game.cracks.push({ x: this.slamX, y: this.slamY, t: 0 });
          if (dist < 400 && Math.hypot(p.x - this.slamX, p.y - this.slamY) < R + p.r) p.hurt(game, this.dmg, Math.atan2(p.y - this.slamY, p.x - this.slamX), 260);
          game.shockwave(this.slamX, this.slamY, boss ? 180 : 130, Math.round(this.dmg * 0.6), 'enemy');
        }
        break;
      case 'slam':
        if (this.t > (boss ? 0.8 : 1.05)) {
          this.state = 'chase'; this.t = 0; this.cd = boss ? rr(0.6, 1.2) : rr(1.4, 2.2);
          if (boss && this.hp < this.maxHp * 0.6 && Math.random() < 0.5) game.bossSummon(this);
        }
        break;
      case 'volley':
        this.stop(dt, 800);
        if (this.t > 0.5 + this.shots * 0.16 && this.shots < 5) {
          this.shots++;
          const a = angTo + (this.shots - 3) * 0.22;
          game.projectiles.push(new Orb(this.x + Math.cos(a) * 20, this.y - 2, a, 170, Math.round(this.dmg * 0.5), 'ember'));
          Audio2.play('orb');
        }
        if (this.t > 1.6) { this.state = 'chase'; this.t = 0; this.cd = rr(1, 2); }
        break;
    }
  }

  // ---------------- PRIEST ----------------
  aiPriest(dt, game, p, dist, angTo) {
    switch (this.state) {
      case 'chase': {
        if (!p.alive) { this.stop(dt); break; }
        this.face = Math.cos(angTo) >= 0 ? 1 : -1;
        const want = 190;
        const a = dist > want + 40 ? angTo : dist < want - 40 ? angTo + Math.PI : angTo + Math.PI / 2 * Math.sign(Math.sin(this.anim * 0.5 + this.seed));
        this.steer(dt, a, this.speed, 500);
        if (dist < 70 && this.blinkCd <= 0) this.blink(game);
        else if (this.cd <= 0 && dist < 360 && game.level.los(this.x, this.y - 20, p.x, p.y - 20)) { this.state = 'cast'; this.t = 0; Audio2.play('cast'); }
        break;
      }
      case 'cast':
        this.stop(dt, 800);
        this.face = Math.cos(angTo) >= 0 ? 1 : -1;
        if (Math.random() < 0.5) FX.glow(this.x + this.face * 8, this.y - 50, 0, 1, PAL.v2);
        if (this.t > 0.8) {
          for (let i = -1; i <= 1; i++) game.projectiles.push(new Orb(this.x + this.face * 8, this.y - 4, angTo + i * 0.35, 120, this.dmg, 'blight'));
          Audio2.play('orb');
          this.state = 'chase'; this.t = 0; this.cd = rr(2.2, 3.2);
        }
        break;
    }
  }
  blink(game) {
    const room = game.currentRoom || game.level.roomAt(this.x, this.y);
    if (!room) return;
    FX.smoke(this.x, this.y - 20, 16, PAL.c1); Audio2.play('blink');
    for (let i = 0; i < 20; i++) {
      const pt = game.level.randomFloorIn(room, rnd, 1);
      if (Math.hypot(pt.x - game.player.x, pt.y - game.player.y) > 150) { this.x = pt.x; this.y = pt.y; break; }
    }
    FX.smoke(this.x, this.y - 20, 16, PAL.c1);
    this.blinkCd = 4; this.cd = Math.min(this.cd, 0.6);
  }

  // ---------------- damage ----------------
  hurt(game, dmg, ang, kb, sprayAng, fx) {
    if (this.dead) return false;
    this.hp -= dmg;
    this.flash = 0.1;
    this.lastHitAng = sprayAng;
    const k = kb / this.mass;
    this.vx += Math.cos(ang) * k; this.vy += Math.sin(ang) * k;
    this.poise -= dmg * (fx.poise || 1);
    if (fx.bleed && Math.random() < fx.bleed) this.bleed = 4;
    if (fx.burn && Math.random() < fx.burn) this.burn = 3;
    if (this.poise <= 0 && !this.boss || (this.boss && this.poise <= 0)) {
      if (this.state !== 'hurt' && this.state !== 'leap') {
        this.state = 'hurt'; this.t = 0; this.stunT = this.boss ? 0.5 : (fx.big ? 0.45 : 0.3); this.z = 0;
      }
      this.poise = this.poiseMax;
    }
    // blood: arterial spray along the cut, plus back-spatter
    const by = this.h * 0.5;
    FX.blood(this.x, this.y, by, sprayAng, 0.45, fx.big ? 26 : 16, fx.big ? 1.6 : 1.2);
    FX.blood(this.x, this.y, by, ang + Math.PI, 0.8, 4, 0.5);
    if (Math.random() < 0.4) FX.gibBurst(this.x, this.y, by, sprayAng, fx.big ? 2 : 1, 0.8);
    if (this.hp <= 0) { this.die(game, ang, sprayAng, fx); return true; }
    return false;
  }

  die(game, ang, sprayAng, fx) {
    this.dead = true;
    game.onEnemyKilled(this, fx);
    const spr = this.currentSprite();
    const flip = this._flip;
    const s = flip ? spr.flipped : spr;
    const by = this.h * 0.5;
    const big = this.type === 'brute' || this.boss;
    // DISMEMBER: slice the current frame along the killing cut
    if (Settings.gore && !fx.dot) {
      const cut = (fx.cutAng !== undefined ? fx.cutAng : sprayAng) + rr(-0.3, 0.3);
      const cutY = s.oy - this.h * rr(0.45, 0.65);
      const [A, B] = sliceSprite(s, s.ox + rr(-2, 2), cutY, cut);
      // which half is "upper" relative to the cut normal
      const nx = -Math.sin(cut), ny = Math.cos(cut);
      const upA = ny < 0;
      const top = upA ? A : B, bot = upA ? B : A;
      const tsp = rr(90, 170) * (fx.big ? 1.4 : 1);
      FX.gib(top, this.x, this.y, s.oy - cutY, Math.cos(sprayAng) * tsp, Math.sin(sprayAng) * tsp * 0.8, rr(90, 150), { spin: rr(-9, 9), bleed: 1.5, big: true, px: s.ox, py: cutY });
      FX.gib(bot, this.x, this.y, 0, Math.cos(sprayAng) * 25, Math.sin(sprayAng) * 20, 30, { spin: rr(-3, 3), bleed: 1.2, big: true });
      FX.fountain(this.x, this.y, by * 0.7, 0.7 + Math.random() * 0.5, sprayAng - Math.PI / 2);
      FX.gibBurst(this.x, this.y, by, sprayAng, big ? 14 : 7, 1.2);
    } else {
      FX.gib(s, this.x, this.y, 0, Math.cos(ang) * 60, Math.sin(ang) * 40, 40, { spin: rr(-4, 4), bleed: 1, big: true });
    }
    FX.blood(this.x, this.y, by, sprayAng, 0.6, big ? 90 : 50, 1.8);
    FX.blood(this.x, this.y, by, rr(0, TAU), Math.PI, big ? 40 : 20, 1.0);
    FX.pool(this.x, this.y, big ? 20 : 12, 8);
    Audio2.play('gore'); Audio2.play('die');
    // loot
    dropCinders(game, this.x, this.y - 8, this.def.cinders + Math.floor(game.depth * 0.7));
    if (Math.random() < (this.type === 'brute' ? 0.5 : 0.1)) game.pickups.push(new Pickup('health', this.x, this.y - 8, 14));
  }

  // ---------------- draw ----------------
  currentSprite() {
    // 8-way facing: toward the attack lock while attacking, else toward the knight / travel direction
    let ang = this.faceAng !== undefined ? this.faceAng : 0;
    const lock = (this.state === 'windup' || this.state === 'strike' || this.state === 'leap' || this.state === 'slam') && this.lockAng !== undefined;
    if (lock) ang = this.lockAng;
    else if (this.lastPlayerAng !== undefined) ang = this.lastPlayerAng;
    else if (Math.hypot(this.vx, this.vy) > 10) ang = Math.atan2(this.vy, this.vx);
    this.faceAng = ang;
    this.dir = dir8(ang);
    const [base, flip] = DIR_BASE[this.dir];
    this._flip = flip;
    const S = this.spr[base], st = this.state;
    const moving = Math.hypot(this.vx, this.vy) > 12;
    switch (this.type) {
      case 'husk':
        if (st === 'windup') return S.attack[0];
        if (st === 'strike') return S.attack[1];
        if (st === 'recover') return S.attack[2];
        if (st === 'hurt') return S.hurt[0];
        if (moving) return S.walk[Math.floor(this.anim * 9) % 6];
        return S.idle[Math.floor(this.anim * 4) % 4];
      case 'stalker':
        if (st === 'crouch' || st === 'recover' || st === 'hurt') return S.crouch[0];
        if (st === 'leap') return S.leap[0];
        return S.run[Math.floor(this.anim * (moving ? 12 : 4)) % 4];
      case 'brute': case 'sovereign':
        if (st === 'windup' || st === 'volley') return S.slam[0];
        if (st === 'slam') return S.slam[1];
        if (moving) return S.walk[Math.floor(this.anim * 5) % 4];
        return S.idle[Math.floor(this.anim * 2) % 2];
      case 'priest':
        if (st === 'cast') return S.cast[this.t < 0.4 ? 0 : 1];
        if (st === 'hurt') return S.cast[2];
        return S.idle[Math.floor(this.anim * 4) % 4];
    }
  }
  draw(ctx) {
    const s0 = this.currentSprite();
    const flip = this._flip;
    const s = flip ? s0.flipped : s0;
    let x = Math.round(this.x - s.ox), y = Math.round(this.y - this.z - s.oy);
    if (this.state === 'windup' || this.state === 'crouch') x += Math.round(Math.sin(this.t * 70) * 0.8);
    if (this.spawning) {
      const k = clamp(this.spawnT / 0.85, 0, 1);
      const vis = Math.ceil(s.h * easeOutCubic(k));
      const sy = s.h - vis;
      ctx.drawImage(s.c, 0, 0, s.w, vis, x, y + sy + (s.h - vis) * 0 , s.w, vis);
      return;
    }
    if (this.flash > 0) ctx.drawImage(s.sil(PAL.white), x, y);
    else ctx.drawImage(s.c, x, y);
    if (this.burn > 0 && Math.floor(this.anim * 10) % 2 === 0) { ctx.globalAlpha = 0.25; ctx.drawImage(s.sil(PAL.e2), x, y); ctx.globalAlpha = 1; }
  }
  drawEmissive(ctx) {
    if (this.spawning) return;
    const s0 = this.currentSprite();
    const flip = this._flip;
    const s = flip ? s0.flipped : s0;
    if (s.e) ctx.drawImage(s.e, Math.round(this.x - s.ox), Math.round(this.y - this.z - s.oy));
    // telegraphs
    if (this.state === 'windup' && (this.type === 'brute' || this.type === 'sovereign')) {
      const k = clamp(this.t / 0.85, 0, 1);
      pixelRing(ctx, this.slamX, this.slamY, (this.boss ? 62 : 50) * (0.4 + 0.6 * k), Math.floor(this.t * 12) % 2 ? PAL.x4 : PAL.e1, 1, 0.62);
    }
    if ((this.state === 'windup' && this.type === 'husk') || this.state === 'crouch') {
      if (this.t < 0.12) { ctx.fillStyle = PAL.e4; const ex = Math.round(this.x + this.face * 6), ey = Math.round(this.y - this.h - 4); ctx.fillRect(ex - 2, ey, 5, 1); ctx.fillRect(ex, ey - 2, 1, 5); }
    }
  }
  light() {
    if (this.spawning) return { x: this.x, y: this.y - 4, r: 50, col: [0.6, 0.25, 0.7], i: 0.8 * (1 - this.spawnT), flick: 1, shadow: false, seed: this.seed };
    if (this.type === 'priest' && this.state === 'cast') return { x: this.x + this.face * 8, y: this.y - 50, r: 70, col: [0.55, 0.8, 0.35], i: 0.4 + this.t, flick: 1, shadow: false, seed: this.seed };
    if (this.burn > 0) return { x: this.x, y: this.y - 16, r: 60, col: [1, 0.5, 0.2], i: 0.7, flick: 2, shadow: false, seed: this.seed };
    return { x: this.x, y: this.y - this.h * 0.8, r: this.boss ? 70 : 26, col: [1, 0.45, 0.2], i: 0.35, flick: 1, shadow: false, seed: this.seed };
  }
}

// ---------------- projectiles ----------------
class Orb {
  constructor(x, y, ang, spd, dmg, kind) {
    this.x = x; this.y = y; this.z = 22; this.ang = ang; this.spd = spd; this.dmg = dmg; this.kind = kind;
    this.life = 4; this.r = 5; this.dead = false; this.t = 0;
  }
  update(dt, game) {
    this.t += dt; this.life -= dt;
    const p = game.player;
    if (this.kind === 'blight' && p.alive) {
      const want = Math.atan2(p.y - this.y, p.x - this.x);
      this.ang += clamp(angDiff(this.ang, want), -1.1 * dt, 1.1 * dt);
    }
    this.x += Math.cos(this.ang) * this.spd * dt; this.y += Math.sin(this.ang) * this.spd * dt;
    if (Math.random() < 0.6) FX.parts.push({ k: 'spark', x: this.x + rr(-2, 2), y: this.y - this.z + rr(-2, 2), z: 0, vx: rr(-10, 10), vy: rr(-10, 10), life: rr(0.15, 0.35), col: this.kind === 'blight' ? PAL.v2 : PAL.e3 });
    if (game.level.wallPx(this.x, this.y) || this.life <= 0) { this.burst(); return; }
    if (p.alive && Math.hypot(p.x - this.x, (p.y - 16) - (this.y - this.z + 6)) < this.r + 9) {
      if (p.hurt(game, this.dmg, this.ang, 120)) this.burst();
      else if (p.state !== 'roll') this.burst();
    }
  }
  burst() {
    this.dead = true;
    const col = this.kind === 'blight' ? PAL.v2 : PAL.e3;
    FX.glow(this.x, this.y, this.z, 10, col);
    FX.flash(this.x, this.y - this.z, 50, this.kind === 'blight' ? [0.5, 0.8, 0.3] : [1, 0.5, 0.2], 0.9, 0.2);
    Audio2.play('orb');
  }
  drawEmissive(ctx) {
    const x = Math.round(this.x), y = Math.round(this.y - this.z);
    const a = this.kind === 'blight' ? [PAL.v1, PAL.v2, PAL.v3] : [PAL.e1, PAL.e3, PAL.e4];
    const pulse = Math.floor(this.t * 12) % 2;
    ctx.fillStyle = a[0]; ctx.fillRect(x - 3, y - 2, 7, 5); ctx.fillRect(x - 2, y - 3, 5, 7);
    ctx.fillStyle = a[1]; ctx.fillRect(x - 2, y - 1, 5, 3); ctx.fillRect(x - 1, y - 2, 3, 5);
    ctx.fillStyle = a[2]; ctx.fillRect(x - 1 + pulse, y - 1, 2, 2);
  }
  drawShadow(ctx) { ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(Math.round(this.x - 3), Math.round(this.y), 7, 2); }
  light() { return { x: this.x, y: this.y - this.z, r: 60, col: this.kind === 'blight' ? [0.5, 0.85, 0.3] : [1, 0.5, 0.2], i: 0.9, flick: 2, shadow: false, seed: this.t }; }
}
