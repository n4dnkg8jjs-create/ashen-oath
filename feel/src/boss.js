// FEEL — the two bosses: the black ram (8 directions) and the monolith boss (lash + sludge spit).
'use strict';

class Ram extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.boss;
    this.r = 15; this.height = 70; this.hitZ = 34; this.mass = 6; this.hp = this.maxHp = o.hp || 420; this.maxPoise = this.poise = 90;
    this.goreSize = 2.2; this.band = 1.6; this.speed = 34; this.walkDist = 0; this.cd = 0.8; this.boss = true;
    this.state = o.dummy ? 'idle' : 'roar'; this.t = 0; this.roarCd = 9;
  }
  interruptible() { return false; }
  update(dt, G) {
    const P = G.player, A = this.P.anim; this.t += dt; this.animT += dt; this.roarCd -= dt;
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    switch (this.state) {
      case 'idle': case 'chase':
        if (this.dummy) { this.fric(dt, 0.001); this.col = A.idle.col(this.animT); break; }
        this.state = 'chase'; this.face += angDiff(this.face, d > 60 ? this.chase(G, dt) : ang) * Math.min(1, dt * 5);
        if (d > 40) this.steer(dt, this.face, this.speed, 300); else this.fric(dt, 0.001);
        if (d < 56 && this.cd <= 0) { this.state = 'attack'; this.t = 0; this.hitDone = false; this.lock = ang; Audio2.play('growl', 0.5); }
        else if (this.roarCd <= 0 && d > 90) { this.state = 'roar'; this.t = 0; }
        const sp = Math.hypot(this.vx, this.vy);
        if (sp > 6) { this.walkDist += sp * dt; this.col = A.walk.from + Math.floor((this.walkDist / (this.speed * A.walk.total) % 1) * A.walk.n); }
        else this.col = A.idle.col(this.animT);
        break;
      case 'attack': {
        const an = A.attack, i = an.index(this.t), s = this.P.json.strike.frame;
        this.col = an.col(this.t); this.fric(dt, 0.0005);
        if (i < 2) this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 3);
        this.face = this.lock;
        if (i === s - 1 && !this.leapt) { this.leapt = true; this.vx = Math.cos(this.lock) * 120; this.vy = Math.sin(this.lock) * 120; }
        if (i >= s && !this.hitDone) {
          // the claws hit the ground in front of him
          this.hitDone = true;
          const ex = this.x + Math.cos(this.lock) * 36, ey = this.y + Math.sin(this.lock) * 30;
          Cam.shake(0.6); Cam.kick(this.lock, 3); G.hitstop = Math.max(G.hitstop, 4); Audio2.play('slam'); Audio2.play('hitHeavy');
          FX.ring(ex, ey, 4, 46, 0.35, '#c8b89a'); FX.puff(ex, ey, 16, 80); Light.flash(ex, ey, 80, '255,200,150', 0.15);
          if (Math.hypot(P.x - ex, P.y - ey) < 34 + P.r) P.hurt(G, 24, Math.atan2(P.y - ey, P.x - ex));
          for (const g of Blood.gibs) { const dd = Math.hypot(g.x - ex, g.y - ey); if (dd < 60 && dd > 0.1) { g.vx += (g.x - ex) / dd * 120 / g.mass; g.vy += (g.y - ey) / dd * 120 / g.mass; g.vz += 90 / g.mass; g.rest = false; } }
        }
        if (this.t >= an.total) { this.state = 'chase'; this.cd = rr(0.7, 1.4); this.leapt = false; }
        break;
      }
      case 'roar': {
        const an = A.roar, i = an.index(this.t); this.col = an.col(this.t); this.fric(dt, 0.001); this.face = ang;
        if (i === 3 && !this.roared) {
          this.roared = true; Cam.shake(0.5); Audio2.play('bossRoar'); FX.ring(this.x, this.y - 30, 6, 90, 0.5, '#8a7a9a');
          if (d < 80) { P.vx += Math.cos(ang) * 260; P.vy += Math.sin(ang) * 260; }
        }
        if (this.t >= an.total) { this.state = 'chase'; this.roared = false; this.roarCd = rr(8, 12); }
        break;
      }
      case 'stun': this.state = 'chase'; break;
    }
    this.physics(dt, G);
    this.row = rowOf(this.face);
  }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    // a boss isn't cut in two: it comes down whole (a headshot may still take the ram's head)
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: A.headshot && A.style === 'decap' ? 'decap' : 'whole' }), cut, away, { size: 2.2, band: 1.6, stuck: this.stuck });
    G.slow = 0.8; G.hitstop = Math.max(G.hitstop, 14); Cam.shake(0.9);
  }
}

class MonolithBoss extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.mboss;
    this.r = 26; this.height = 150; this.hitZ = 60; this.mass = 99; this.hp = this.maxHp = o.hp || 520; this.maxPoise = this.poise = 9999;
    this.goreSize = 2.6; this.band = 2; this.cd = 1.2; this.boss = true;
  }
  interruptible() { return false; }
  // a frame pixel of this sheet -> world (ground) position
  world(px, py) { return { x: this.x + px - this.ax, y: this.y + py - this.ay }; }
  update(dt, G) {
    const P = G.player, A = this.P.anim, J = this.P.json.animations; this.t += dt; this.animT += dt;
    const d = Math.hypot(P.x - this.x, (P.y - this.y) * 1.2);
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
          Audio2.play('splat', 0.7); Audio2.play('growl', 1.6);
        }
      }
      if (this.t >= an.total) { this.state = 'idle'; this.animT = 0; this.cd = rr(0.6, 1.3); }
    } else {
      this.col = A.idle.index(this.animT); this.row = A.idle.row;
      if (!this.dummy && this.cd <= 0) { this.state = d < 110 ? 'lash' : 'spit'; this.t = 0; this.done = new Set(); Audio2.play('bossRoar', 1.3); }
    }
    this.physics(dt, G);
  }
  drawShadow(c) { c.fillStyle = 'rgba(8,4,10,0.35)'; c.beginPath(); c.ellipse(Math.round(this.x), Math.round(this.y + 2), 40, 12, 0, 0, TAU); c.fill(); }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: 'whole' }), cut, away, { size: 2.6, band: 2, stuck: this.stuck });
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
