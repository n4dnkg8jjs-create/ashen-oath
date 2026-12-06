// FEEL — the two bosses: the black ram (8 directions) and the monolith boss (lash + sludge spit).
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
      const a = rr(0, TAU), d = rr(d0, d1), x = this.x + Math.cos(a) * d, y = this.y + Math.sin(a) * d * 0.8, e = make(x, y);
      if (!G.arena.blocked(x, y, e.r + 2)) { G.enemies.push(e); FX.ring(x, y, 2, 18, 0.45, '#a03a50'); FX.puff(x, y, 8, 24, null, '#3a2a44'); break; }
    }
  },
};

class Ram extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.boss;
    this.r = 15; this.height = 70; this.hitZ = 34; this.mass = 6; this.hp = this.maxHp = o.hp || 1500; this.maxPoise = this.poise = 90; this.stage = 1; this.chargeCd = 4; this.waves = []; this.name = 'THE BLACK RAM';
    this.goreSize = 2.2; this.band = 1.6; this.speed = 34; this.walkDist = 0; this.cd = 0.8; this.boss = true;
    this.state = o.dummy ? 'idle' : 'roar'; this.t = 0; this.roarCd = 9;
  }
  interruptible() { return false; }
  hurt(G, A, cut, away) { return this.stagedHurt(G, this.state === 'dazed' ? Object.assign({}, A, { dmg: Math.round(A.dmg * 1.5) }) : A, cut, away); }
  beginShift(G) { this.stage++; this.state = 'shift'; this.t = 0; this.roared = false; this.leapt = false; this.speed = this.stage === 2 ? 44 : 54; this.chargeCd = 1.5; G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5); }
  update(dt, G) {
    const P = G.player, A = this.P.anim; this.t += dt; this.animT += dt; this.roarCd -= dt; this.chargeCd -= dt; this.land = Math.max(0, (this.land || 0) - dt);
    // the smash's shockwaves (stage 3): rings running out along the ground; roll through them
    for (const w of this.waves) {
      w.t += dt; const R = 24 + 190 * w.t, dd = Math.hypot(P.x - w.x, (P.y - w.y) * 1.25);
      if (!w.hit && Math.abs(dd - R) < 9 && P.state !== 'roll') { w.hit = true; P.hurt(G, 12, Math.atan2(P.y - w.y, P.x - w.x)); }
    }
    this.waves = this.waves.filter(w => w.t < 0.6);
    // steam from its nostrils: two short jets with each breath, harder and faster when it's worked up
    const hot = this.state === 'wind' || this.state === 'shift' || this.state === 'charge' || this.stage >= 3, per = hot ? 26 : 62;
    if (G.frame % per < (hot ? 10 : 7) && G.frame % 2 === 0) {
      const hp = this.headPoint() || { x: this.x, y: this.y - 50 }, fx = Math.cos(this.face), fy = Math.sin(this.face);
      for (const sd of [-1, 1]) FX.dust.push({ x: hp.x + fx * 9 - fy * sd * 3, y: hp.y + 7 + fy * 5 + fx * sd * 2, z: 0, vx: fx * (hot ? 46 : 28) - fy * sd * 10, vy: fy * (hot ? 30 : 18) + fx * sd * 6, vz: 9, r: rr(1.2, 2.2), life: rr(0.3, 0.5), max: 0.5, col: '#cfc8d0' });
    }
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    switch (this.state) {
      case 'idle': case 'chase':
        if (this.dummy) { this.fric(dt, 0.001); this.col = A.idle.col(this.animT); break; }
        this.state = 'chase'; this.face += angDiff(this.face, d > 60 ? this.chase(G, dt) : ang) * Math.min(1, dt * 5);
        if (d > 40) this.steer(dt, this.face, this.speed, 300); else this.fric(dt, 0.001);
        if (d < 56 && this.cd <= 0) { this.state = 'attack'; this.t = 0; this.hitDone = false; this.lock = ang; this.combo = 0; Audio2.play('growl', 0.5); }
        else if (this.stage >= 2 && this.chargeCd <= 0 && d > 80 && G.nav(this.r).los(this.x, this.y, P.x, P.y)) { this.state = 'wind'; this.t = 0; this.lock = ang; Audio2.play('growl', 0.4); }
        else if (this.roarCd <= 0 && d > 90) { this.state = 'roar'; this.t = 0; }
        const sp = Math.hypot(this.vx, this.vy);
        if (sp > 6) { this.walkDist += sp * dt; this.col = A.walk.from + Math.floor((this.walkDist / (this.speed * A.walk.total) % 1) * A.walk.n); }
        else this.col = A.idle.col(this.animT);
        break;
      case 'attack': {
        // (the sheet has in-betweens: `keys` maps each drawn frame to its key pose, and the beats below are in keys)
        const an = A.attack, fi = an.index(this.t), K = this.P.json.animations.attack.keys, i = K ? K[fi] : fi, s = this.P.json.strike.key !== undefined ? this.P.json.strike.key : this.P.json.strike.frame;
        this.col = an.col(this.t); this.fric(dt, 0.0005);
        if (i < 2) this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 3);
        this.face = this.lock;
        if (i >= s - 1 && i < s && !this.leapt) { this.leapt = true; this.vx = Math.cos(this.lock) * 120; this.vy = Math.sin(this.lock) * 120; }
        if (i >= s && !this.hitDone) {
          // the claws hit the ground in front of him
          this.hitDone = true;
          const ex = this.x + Math.cos(this.lock) * 36, ey = this.y + Math.sin(this.lock) * 30;
          Cam.shake(0.6); Cam.kick(this.lock, 3); G.hitstop = Math.max(G.hitstop, 4); Audio2.play('slam'); Audio2.play('hitHeavy');
          FX.ring(ex, ey, 4, 46, 0.35, '#c8b89a'); FX.puff(ex, ey, 16, 80); Light.flash(ex, ey, 80, '255,200,150', 0.15);
          if (Math.hypot(P.x - ex, P.y - ey) < 34 + P.r) P.hurt(G, 24, Math.atan2(P.y - ey, P.x - ex));
          for (const g of Blood.gibs) { const dd = Math.hypot(g.x - ex, g.y - ey); if (dd < 60 && dd > 0.1) { g.vx += (g.x - ex) / dd * 120 / g.mass; g.vy += (g.y - ey) / dd * 120 / g.mass; g.vz += 90 / g.mass; g.rest = false; } }
          this.land = 0.16; G.decals.push(new ClawGouge(ex, ey, this.lock + Math.PI / 2)); FX.spark(ex, ey - 2, this.lock, 10, 240, '#ffd8a0');
          if (this.stage >= 3) { this.waves.push({ x: ex, y: ey, t: 0 }); FX.ring(ex, ey, 24, 138, 0.6, '#ffb070'); FX.ring(ex, ey, 20, 130, 0.6, '#c8502a'); }
        }
        if (this.t >= an.total) {
          this.leapt = false;
          // later stages chain smashes: straight into another, re-aimed, up to two (stage 2) or three (stage 3)
          if (this.stage >= 2 && this.combo < this.stage - 1 && d < 120) { this.combo++; this.t = an.start(K ? K.indexOf(1) : 1); this.hitDone = false; this.lock = ang; }
          else { this.state = 'chase'; this.cd = this.stage === 1 ? rr(0.7, 1.4) : this.stage === 2 ? rr(0.5, 1.0) : rr(0.3, 0.7); }
        }
        break;
      }
      case 'roar': {
        const an = A.roar, RK = this.P.json.animations.roar.keys, i = RK ? RK[an.index(this.t)] : an.index(this.t); this.col = an.col(this.t); this.fric(dt, 0.001); this.face = ang;
        if (i >= 3 && !this.roared) {
          this.roared = true; Cam.shake(0.5); Audio2.play('bossRoar'); FX.ring(this.x, this.y - 30, 6, 90, 0.5, '#8a7a9a');
          if (d < 80) { P.vx += Math.cos(ang) * 260; P.vy += Math.sin(ang) * 260; }
        }
        if (this.t >= an.total) { this.state = 'chase'; this.roared = false; this.roarCd = rr(8, 12); }
        break;
      }
      case 'stun': this.state = 'chase'; break;
      case 'shift': {                       // between stages: it can't be hurt; a long roar, the knight thrown back, demons called in
        const an = A.roar, RK = this.P.json.animations.roar.keys, ri = an.index(Math.min(this.t, an.total - 0.01)), i = RK ? RK[ri] : ri; this.col = an.col(Math.min(this.t, an.total - 0.01)); this.fric(dt, 0.0005); this.face = ang;
        if (G.frame % 5 === 0) FX.puff(this.x + rr(-14, 14), this.y + rr(-3, 3), 1, 26, -Math.PI / 2, '#5a3a40');
        if (i >= 3 && !this.roared) {
          this.roared = true; Cam.shake(0.9); Audio2.play('bossRoar'); G.hitstop = Math.max(G.hitstop, 8);
          FX.ring(this.x, this.y - 20, 8, 150, 0.6, '#ff9a60'); FX.ring(this.x, this.y - 20, 6, 120, 0.5, '#8a7a9a'); Light.flash(this.x, this.y - 30, 140, '255,140,80', 0.4);
          if (d < 150) { P.vx += Math.cos(ang) * 420; P.vy += Math.sin(ang) * 420; }
          this.summon(G, (x, y) => { const e = new Demon(x, y); e.cd = rr(1, 2); return e; }, this.stage);
        }
        if (this.t >= an.total + 0.5) { this.state = 'chase'; this.cd = 0.4; this.roarCd = rr(8, 12); }
        break;
      }
      case 'wind': {                        // the charge's tell: head down, pawing the ground, turning to keep the knight in line
        this.col = A.idle.col(this.animT * 2); this.fric(dt, 0.0005);
        this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 6); this.face = this.lock;
        if (G.frame % 6 === 0) { FX.puff(this.x - Math.cos(this.lock) * 12, this.y - Math.sin(this.lock) * 8, 3, 60, this.lock + Math.PI, '#6a5644'); Audio2.play('step', 2.2); }
        if (this.t > (this.stage === 3 ? 0.5 : 0.7)) { this.state = 'charge'; this.t = 0; this.hitP = false; Audio2.play('bossRoar', 1.5); Cam.shake(0.25); }
        break;
      }
      case 'charge': {                      // a straight run that doesn't turn: step aside. It ends on the knight, a wall, or its legs
        const v = this.stage === 3 ? 250 : 205; this.face = this.lock;
        this.steer(dt, this.lock, v, 1400); this.walkDist += v * dt; this.col = A.walk.from + Math.floor((this.walkDist / 60 % 1) * A.walk.n);
        if (G.frame % 2 === 0) { const col = this.col, row = this.row, x = this.x, y = this.y, S = this.P.sheet; FX.ghost(c => S.draw(c, col, row, x, y, { tint: '#3a0810', alpha: c.globalAlpha }), 0.18); }
        if (G.frame % 3 === 0) FX.puff(this.x, this.y, 2, 40, this.lock + Math.PI, '#6a5644');
        if (!this.hitP && Math.hypot(P.x - this.x, (P.y - this.y) * 1.2) < this.r + P.r + 6 && P.hurt(G, 26, this.lock)) { this.hitP = true; Cam.shake(0.7); }
        const ahead = G.arena.blocked(this.x + Math.cos(this.lock) * (this.r + 6), this.y + Math.sin(this.lock) * (this.r + 6) * 0.8, 4);
        if (ahead && this.t > 0.12) {       // into the wall: dazed, and open
          this.state = 'dazed'; this.t = 0; this.vx *= -0.3; this.vy *= -0.3; Cam.shake(0.9); Cam.kick(this.lock, 5); Audio2.play('slam'); Audio2.play('hitHeavy'); G.hitstop = Math.max(G.hitstop, 6);
          const ix = this.x + Math.cos(this.lock) * this.r, iy = this.y + Math.sin(this.lock) * this.r * 0.8;
          FX.puff(ix, iy, 18, 90, this.lock + Math.PI, '#8a8090'); FX.spark(ix, iy - 20, this.lock + Math.PI, 14, 260); Light.flash(ix, iy - 20, 90, '255,220,180', 0.2);
        } else if (this.t > 1.15 || (this.hitP && this.t > 0.25)) { this.state = 'chase'; this.cd = 0.5; this.chargeCd = this.stage === 3 ? rr(2.5, 4) : rr(4, 6.5); }
        break;
      }
      case 'dazed':                         // head ringing after the wall: it takes half again as much while it lasts
        this.col = A.idle.col(this.animT * 0.5); this.fric(dt, 0.001);
        if (this.t > (this.stage === 3 ? 1.1 : 1.6)) { this.state = 'chase'; this.cd = 0.3; this.chargeCd = this.stage === 3 ? rr(3, 4.5) : rr(4.5, 7); }
        break;
    }
    this.physics(dt, G);
    this.row = rowOf(this.face);
  }
  // it moves like something heavy: it sinks before a smash and stretches into it, flattens as it lands, leans into a charge,
  // shudders while it gathers itself, sways when dazed; in the last stage its cracks burn through
  draw(c) {
    const A = this.P.anim; let sx = 1, sy = 1, rot = 0, ox = 0;
    if (this.state === 'attack') { const K = this.P.json.animations.attack.keys, fi = A.attack.index(this.t), i = K ? K[fi] : fi, s = this.P.json.strike.key !== undefined ? this.P.json.strike.key : this.P.json.strike.frame; if (i < s - 1) { sy = 0.94; sx = 1.05; } else if (i < s) { sy = 1.07; sx = 0.96; } }
    if (this.land > 0) { const k = this.land / 0.16; sy = 1 - 0.12 * k; sx = 1 + 0.1 * k; }
    if (this.state === 'wind') { sy = 0.95; sx = 1.04; ox = Game.frame % 2 ? 1 : -1; rot = -0.05 * Math.sign(Math.cos(this.lock) || 1); }
    if (this.state === 'charge') rot = 0.07 * Math.sign(Math.cos(this.lock) || 1);
    if (this.state === 'shift') ox = Game.frame % 2 ? 1 : -1;
    if (this.state === 'dazed') rot = Math.sin(this.t * 7) * 0.07;
    const x0 = this.x; this.x += ox; this.tilt += rot;
    this.drawSprite(c, { sx, sy });
    if (this.stage >= 3 || this.state === 'shift') this.P.sheet.draw(c, this.col, this.row, this.x, this.y - this.z, { tint: '#c03018', alpha: (this.state === 'shift' ? 0.16 : 0.07) + 0.05 * Math.sin(Game.time * 9), sx, sy, rot: this.tilt });
    this.x = x0; this.tilt -= rot;
  }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    // a boss isn't cut in two: it comes down whole (a headshot may still take the ram's head)
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: A.headshot && A.style === 'decap' ? 'decap' : 'whole' }), cut, away, { size: 2.2, band: 1.6, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
    G.slow = 0.8; G.hitstop = Math.max(G.hitstop, 14); Cam.shake(0.9);
  }
}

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
