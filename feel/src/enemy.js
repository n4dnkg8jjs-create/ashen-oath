// FEEL — the bestiary on the pack's sheets. Shared hit reaction (flash, shudder, recoil tilt,
// knockback, sprays) lives in Enemy; each kind supplies its AI, its frame, and how it dies.
'use strict';

class Enemy {
  constructor(x, y, o = {}) {
    this.x = x; this.y = y; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0;
    this.r = 7; this.height = 34; this.hitZ = 18; this.mass = 1; this.hp = this.maxHp = 40; this.poise = this.maxPoise = 10;
    this.state = 'idle'; this.t = 0; this.animT = rr(0, 2); this.cd = rr(0.6, 1.4); this.face = Math.PI / 2; this.row = 0;
    this.flash = 0; this.jitter = 0; this.tilt = 0; this.wounds = 0; this.dead = false; this.dummy = !!o.dummy;
    this.col = 0;
  }
  // where its head is on screen (world coords), or null
  headPoint() { const S = this.P.sheet, c = S.headC(this.col, this.row); return c ? { x: this.x + c[0] - S.ax, y: this.y - this.z + c[1] - S.ay } : null; }
  get ax() { return this.P.sheet.ax; }
  get ay() { return this.P.sheet.ay; }
  fric(dt, k) { const f = Math.pow(k, dt); this.vx *= f; this.vy *= f; }
  // which way to walk to reach the knight: straight at him when the way is clear, else along the
  // flow field round rocks and cliffs; if it hasn't got anywhere for a while, sidestep to come unstuck
  chase(G, dt) {
    const P = G.player, nav = G.nav(this.r), direct = Math.atan2(P.y - this.y, P.x - this.x);
    this.stuckT = (this.stuckT || 0) + dt;
    if (this.stuckT > 0.5) {
      const moved = Math.hypot(this.x - (this.sx || 0), this.y - (this.sy || 0));
      if (moved < 4 && Math.hypot(P.x - this.x, P.y - this.y) > this.r + P.r + 14) { this.detour = 0.45; this.detourA = direct + (rnd() < 0.5 ? 1 : -1) * rr(1.2, 1.9); }
      this.sx = this.x; this.sy = this.y; this.stuckT = 0;
    }
    if (this.detour > 0) { this.detour -= dt; return this.detourA; }
    if (nav.los(this.x, this.y, P.x, P.y)) return direct;
    const a = nav.dir(this.x, this.y);
    return a === null ? direct : a;
  }
  // (src/ai.js bends the way it walks round hazards, the knight's swing and its fellows: AI.avoid)
  steer(dt, a, s, acc = 600) { if (s > 0 && !this.boss && typeof AI !== 'undefined') a = AI.avoid(this, a, s); this.vx = approach(this.vx, Math.cos(a) * s, acc * dt); this.vy = approach(this.vy, Math.sin(a) * s, acc * dt); }
  // common physics each tick: airborne hops, separation, collision, dripping wounds, recoil spring
  physics(dt, G) {
    this.flash -= dt; this.cd -= dt;
    this.tilt = damp(this.tilt, 0, 12, dt);
    if (this.z > 0 || this.vz > 0) {
      this.vz -= 500 * dt; this.z += this.vz * dt;
      if (this.z <= 0) { this.z = 0; if (this.vz < -80) { FX.puff(this.x, this.y, 4, 25); Blood.splat(this.x, this.y, 0.6 * this.wounds + 0.2); } this.vz = 0; }
    }
    // bodies keep apart: the push goes through the collision like any other step, so a crowd never shoves one into a wall
    // (two stood exactly on one spot are split at random)
    if (this.mass < 50) {
      let px = 0, py = 0;
      for (const o of G.enemies) {
        if (o === this || o.dead || o.hidden) continue;
        const ox = this.x - o.x, oy = this.y - o.y, min = this.r + o.r;
        if (ox > min || ox < -min || oy > min || oy < -min) continue;
        const od = Math.hypot(ox, oy);
        if (od < min && od > 0.01) { const k = o.mass >= 50 ? 1 : 0.5; px += ox / od * (min - od) * k; py += oy / od * (min - od) * k; }
        else if (od <= 0.01) { const a = rnd() * TAU; px += Math.cos(a); py += Math.sin(a); }
      }
      if (px || py) G.arena.move(this, px, py, this.r);
    }
    G.arena.move(this, this.vx * dt, this.vy * dt, this.r);
    const sp = Math.hypot(this.vx, this.vy);
    if (this.wounds > 0) {
      if (rnd() < dt * 10 * this.wounds) Blood.drop(this.x + rr(-3, 3), this.y, rr(8, this.hitZ), this.vx * 0.3 + rr(-10, 10), this.vy * 0.3 + rr(-10, 10), rr(0, 20), rr(0.15, 0.4));
      if (sp > 90 && this.z <= 0) Blood.floor.deposit(Math.round(this.x), Math.round(this.y), 0.25 * this.wounds, Blood.time);
      this.wounds = Math.max(0, this.wounds - dt * 0.05);
    }
    Blood.kick(this.x, this.y, this.r, this.vx, this.vy);
  }
  // ---------------------------------------------------------------- getting hit
  hurt(G, A, cut, away) {
    this.hp -= A.dmg;
    this.flashF = A.heavy || A.finisher ? 4 : 3; this.jitter = 1;
    this.wounds = Math.min(2, this.wounds + 0.35 + A.dmg / 40);
    const big = A.heavy || A.finisher;
    this.poise -= A.dmg * (big ? 2 : 1);
    if (this.mass < 50) {
      const k = (A.kb || 120) / this.mass;
      this.vx = Math.cos(away) * k; this.vy = Math.sin(away) * k;
      if (big && this.mass < 3) this.vz = 90;
      this.tilt = (Math.cos(away) >= 0 ? 1 : -1) * (big ? 0.32 : 0.2) / Math.sqrt(this.mass);
    }
    if (this.poise <= 0) { this.stagger(big ? 0.45 : 0.28); this.poise = this.maxPoise; }
    else if (this.interruptible()) this.stagger(big ? 0.4 : 0.24);
    // blood: main spray rides the blade's travel, a fast line along the cut, a back-spatter, and mist
    const z = A.z || this.hitZ, bx = this.x, by = this.y, size = this.goreSize || 1;
    const spray = away + angDiff(away, cut) * 0.55;
    Blood.spray(bx, by, z, spray, 0.42, (big ? 34 : 20) * size, big ? 230 : 170);
    Blood.spray(bx, by, z, cut, 0.25, (big ? 10 : 6) * size, 260, { vzMin: 40, vzMax: 90 });
    Blood.spray(bx, by, z, away + Math.PI, 0.8, 4 * size, 70, { vzMin: 10, vzMax: 50 });
    Blood.mistPuff(bx, by, z, spray, big ? 6 : 3);
    if (rnd() < (big ? 0.7 : 0.25)) Gore.chunk(bx, by, z, spray, rr(60, 140), { bleed: 0.8 });
    if (this.hp <= 0) { this.dead = true; this.die(G, A, cut, away); G.onKill(this, A); return true; }
    return false;
  }
  interruptible() { return true; }
  stagger(t) { this.state = 'stun'; this.t = 0; this.stunT = t; }
  // default death: cut the frame it died on
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    if (this instanceof Demon) FX.ember(this.x, this.y - this.z - 18, 9, 34);        // the fire in it goes out in a scatter of embers
    Gore.kill(G, this, fr, this.ax, this.ay, A, cut, away, { size: this.goreSize || 1, band: this.band || 1, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
  }
  // Javelins stuck in it are pinned to the body, not to the ground under it: the wound is remembered relative to the head on
  // the frame it was hit on, so as the body bobs, crouches or rears through its animation the shaft goes with it (pinned to
  // the feet, a chest wound slid up to the head when the body ducked). When it turns, the shaft turns with it.
  bodyRef() { const S = this.P.sheet, c = S.headC(this.col, this.row); return c ? [c[0] - S.ax, c[1] - S.ay] : [0, -(this.hitZ || 16) - 8]; }
  stickAt(dx, h, a) { const r = this.bodyRef(); return { ox: dx - r[0], oy: -h - r[1], a0: a, row0: this.row, a, dx: Math.round(dx), h: Math.round(h), over: Math.sin(a) < 0.25 }; }
  stuckNow(s) {
    if (s.ox === undefined) return s;
    const r = this.bodyRef(), turn = ((this.row - s.row0 + 12) % 8 - 4) * 45 * DEG, a = s.a0 - turn;
    return { dx: Math.round(r[0] + s.ox * Math.cos(turn)), h: Math.round(-(r[1] + s.oy)), a, over: Math.sin(a) < 0.25 };
  }
  drawStuck(c, over) { if (this.stuck) for (const s0 of this.stuck) { const s = this.stuckNow(s0); if (!!s.over === over) Javelin.drawStuckIn(c, s, Math.round(this.x) + s.dx, Math.round(this.y - this.z) - s.h); } }
  drawShadow(c) { if (this.P.shadow) this.P.shadow.draw(c, 0, 0, this.x, this.y); }
  drawSprite(c, o = {}) {
    let x = this.x;
    if (this.jitter > 0) x += Game.frame % 2 ? 1 : -1;                     // shudder during hitstop
    const opt = Object.assign({ rot: this.tilt }, o);
    this.drawStuck(c, false);
    this.P.sheet.draw(c, this.col, this.row, x, this.y - this.z, opt);
    this.drawStuck(c, true);
    // hit flash, counted in rendered frames (it runs through the hitstop): solid white, then fading off
    if (this.flashF > 0) this.P.sheet.draw(c, this.col, this.row, x, this.y - this.z, Object.assign({}, opt, this.boss ? { tint: '#ecd6c6', alpha: this.flashF >= 3 ? 0.7 : 0.35 } : { tint: '#fff8f0', alpha: this.flashF >= 3 ? 0.95 : 0.5 }));   // (a boss is too big to flash pure white: it would bloom into a cloud)
  }
  draw(c) { this.drawSprite(c); }
}

// ------------------------------------------------------------------ the demon: charred horned hunter
class Demon extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.demon;
    this.r = 7; this.height = 36; this.hitZ = 19; this.hp = this.maxHp = o.hp || 40; this.speed = o.speed || 46;
    this.walkDist = rr(0, 30);
  }
  interruptible() { return !(this.state === 'attack' && this.P.anim.attack.index(this.t) >= this.P.json.strike.frame); }
  update(dt, G) {
    const P = G.player, A = this.P.anim; this.t += dt; this.animT += dt;
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    let anim = 'idle';
    // the cracks in its hide smoulder: now and then an ember lifts off its back (more of them when it is wound up to strike)
    if ((this.emberT = (this.emberT || rr(0.2, 1.2)) - dt * (this.state === 'attack' ? 4 : 1)) <= 0) { this.emberT = rr(0.5, 1.3); FX.ember(this.x + rr(-5, 5), this.y - this.z - rr(14, 26), 1, 10); }
    switch (this.state) {
      case 'idle': case 'chase': {
        if (this.dummy || !P.alive) { this.fric(dt, 0.001); break; }
        this.state = 'chase';
        // how it fights is the pack's business (src/ai.js): one or two hold a token and go in, with a feint first; the rest
        // circle out of reach on his flanks; it steps back from his wind-up, and off again after it strikes
        const k = this.size || 1, m = AI.melee(this, G, dt, this.speed, 40 * k);
        if (m.s > 0) this.steer(dt, m.a + (m.wob ? Math.sin(this.animT * 2 + this.walkDist) * 0.3 : 0), m.s, m.acc); else this.fric(dt, 0.001);
        this.face = m.face;
        if (m.go && d < 40 * k && this.cd <= 0) { this.state = 'attack'; this.t = 0; this.lock = ang; this.lunged = false; this.hitDone = false; this.fxPh = undefined; this.rake = null; Audio2.play('growl', 1.3); AI.strike(this, G); }
        break;
      }
      case 'attack': {
        // (the sheet draws `sub` frames per key pose; the beats below are in keys)
        const an = A.attack, s = this.P.json.strike.frame, fi = an.index(this.t), i = Math.floor(fi / (this.P.json.animations.attack.sub || 1));
        anim = 'attack';
        if (i < 2) { this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 4); this.fric(dt, 0.0005); }
        this.face = this.lock; this.row = rowOf(this.face);
        this.attackFX(G, dt);
        if (i >= 2 && !this.lunged) { const k = Math.sqrt(this.size || 1); this.lunged = true; this.vx = Math.cos(this.lock) * 190 * k; this.vy = Math.sin(this.lock) * 190 * k; Audio2.play('swing', 0.7); }
        if (i >= 2) this.fric(dt, 0.004);
        if (fi >= s && !this.hitDone) {
          this.hitDone = true;
          const k = this.size || 1, hx = this.x + Math.cos(this.lock) * 14 * k, hy = this.y + Math.sin(this.lock) * 12 * k;
          const hit = Math.hypot(P.x - hx, P.y - hy) < 20 * k + P.r && P.hurt(G, Math.round(14 * (this.dmgK || 1)), this.lock);
          if (hit && this.onStrike) this.onStrike(G, P);
          this.slashFX(G, hit);
        }
        if (this.t >= an.total) { this.state = 'recover'; this.t = 0; }
        break;
      }
      case 'recover': this.fric(dt, 0.01); if (this.t > 0.3) { this.state = 'chase'; this.cd = rr(0.5, 1.2); AI.done(this, G, 'struck'); } break;
      case 'stun': this.fric(dt, 0.004); if (this.t > this.stunT) { this.state = this.dummy ? 'idle' : 'chase'; this.cd = Math.max(this.cd, 0.25); AI.done(this, G, 'stun'); } break;
    }
    if (this.state !== 'attack') { if (this.rake) { this.rake.emitting = false; this.rake = null; } this.ghostN = 0; }
    this.physics(dt, G);
    // frame
    const sp = Math.hypot(this.vx, this.vy);
    if (anim === 'attack') this.col = A.attack.col(this.t);
    else if (this.state === 'stun') this.col = A.idle.from;
    else if (sp > 12) { this.walkDist += sp * dt; const cyc = 46 * A.walk.total; this.col = A.walk.from + Math.floor((this.walkDist / cyc % 1) * A.walk.n); }
    else this.col = A.idle.col(this.animT);
    this.row = rowOf(this.face);
  }
}

// ---- the demon's attack, as effects. The sheet's frames carry the body; the game draws the rest from the claw's own
// path (claw_path in the JSON: the talon tip every quarter phase, per direction):
//   the tell:   its eyes flare as it rears, then a glint on the raised talons (the moment to roll)
//   the pounce: dust kicked back from the feet, dark afterimages trailing the lunge
//   the slash:  a three-talon rake swept along the claw's path, white-hot at the head cooling to ember red, with embers
//               thrown off; hitting, three claw marks flash across the knight; missing, the talons gouge the ground
Object.assign(Demon.prototype, {
  attackPhase() { const an = this.P.anim.attack, i = an.index(this.t), K = this.P.json.animations.attack.sub || 1; return Math.min(5, (i + clamp((this.t - an.start(i)) / (an.end(i) - an.start(i)), 0, 1)) / K); },
  // the talon tip at phase ph: its ground point, height and whether it's in front of the body
  clawAt(ph) {
    const C = this.P.json.claw_path; if (!C) return null;
    const pts = C.rows[ROWS[this.row]], f = clamp(ph / C.step, 0, pts.length - 1), i = Math.min(Math.floor(f), pts.length - 2), u = f - i;
    const g = k => pts[clamp(k, 0, pts.length - 1)], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    const cr = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u);
    const k = this.size || 1;
    return { x: this.x + cr(0) * k, y: this.y + cr(1) * k, h: cr(2) * k + this.z, front: (u < 0.5 ? b : c)[3] };
  },
  attackFX(G, dt) {
    const ph = this.attackPhase(), was = this.fxPh === undefined ? -1 : this.fxPh; this.fxPh = ph;
    if (was < 0) {                                                       // the eyes flare as it gathers itself
      const hp = this.headPoint();
      if (hp) { FX.glint(hp.x, hp.y, 4, 0.3, 'eye'); Light.flash(hp.x, hp.y, 26, '200,80,30', 0.3); }
    }
    if (was < 1.35 && ph >= 1.35) {                                      // the tell: a glint on the raised talons
      const c = this.clawAt(1.35);
      if (c) { FX.glint(c.x, c.y - c.h, 7, 0.2, 'steel'); Light.flash(c.x, c.y - c.h, 26, '255,200,150', 0.15); Audio2.play('glint'); }
    }
    if (was < 2 && ph >= 2) {                                            // the pounce
      FX.puff(this.x, this.y, 7, 46, this.lock + Math.PI, '#5a4a40');
      this.ghostN = 3;
    }
    if (this.ghostN > 0 && (G.frame % 2 === 0)) {                        // afterimages trailing the lunge
      this.ghostN--; const col = this.col, row = this.row, x = this.x, y = this.y - this.z, S = this.P.sheet;
      const k = this.size || 1; FX.ghost(c => S.draw(c, col, row, x, y, { tint: this.mod === 'frenzied' ? '#5a0a08' : '#3a0810', alpha: c.globalAlpha, sx: k, sy: k }), 0.16);
    }
    // the rake: emitted along the claw's path through the slash, sub-sampled so the curve is smooth at any speed
    const p0 = 2.05, p1 = 4.4;
    if (ph > p0 && was < p1) {
      if (!this.rake) { this.rake = FX.rake(this); this.rakeAt = Math.max(p0, was); }
      const to = Math.min(ph, p1), n = Math.max(1, Math.ceil((to - this.rakeAt) / 0.06));
      for (let k = 1; k <= n; k++) {
        const q = this.rakeAt + (to - this.rakeAt) * k / n, c = this.clawAt(q);
        if (c) this.rake.pts.push({ x: c.x, y: c.y, h: c.h, front: c.front, age: dt * (1 - k / n) });
      }
      this.rakeAt = to;
      if (ph >= p1) { this.rake.emitting = false; this.rake = null; }
    }
  },
  slashFX(G, hit) {
    const a = this.clawAt(3.0), b = this.clawAt(3.6);
    if (!a || !b) return;
    const sx = b.x - a.x, sy = (b.y - b.h) - (a.y - a.h), sw = Math.atan2(sy, sx);
    Audio2.play('rake');
    Light.flash(b.x, b.y - b.h, 40, '170,70,30', 0.16);
    FX.spark(b.x, b.y - b.h, sw, 5, 190, '#ffc070'); FX.spark(b.x, b.y - b.h, sw, 4, 140, '#ff7a2a');
    if (hit) {
      const P = G.player;
      FX.scratch(P.x, P.y - 15, sw);
      FX.spark(P.x, P.y - 15, this.lock, 5, 200, '#ffb060');
    } else {
      // the talons gouge the ground where the claw comes down
      // (out at the claw's reach, in front of where it lands, raked across the way it faced)
      const e = this.clawAt(4.1), g0 = this.clawAt(3.0);
      if (e && g0) {
        let ga = Math.atan2(e.y - g0.y, e.x - g0.x);
        if (Math.hypot(e.x - g0.x, e.y - g0.y) < 3) ga = this.lock + Math.PI / 2;
        const k = 1 / Math.log(1 / 0.004), sx_ = this.x + this.vx * k, sy_ = this.y + this.vy * k;   // where the lunge will carry it
        const gx = sx_ + Math.cos(this.lock) * 14, gy = sy_ + Math.sin(this.lock) * 10;
        G.decals.push(new ClawGouge(gx, gy, ga));
        FX.puff(gx, gy, 6, 30, ga, '#6a5644'); FX.spark(gx, gy - 1, ga, 4, 110, '#ffa050'); Audio2.play('gouge'); Cam.shake(0.06);
      }
    }
  },
});

// three claw gouges torn in the ground, smouldering for a moment, fading with the blood
class ClawGouge {
  constructor(x, y, ang) { this.x = x; this.y = y; this.ang = ang; this.t = 0; }
  update(dt) { this.t += dt; return this.t < TUNE.bloodLife + TUNE.bloodFade; }
  draw(c) {
    const f = clamp(1 - (this.t - TUNE.bloodLife) / TUNE.bloodFade, 0, 1), ca = Math.cos(this.ang), sa = Math.sin(this.ang) * 0.7;
    const L = Math.hypot(ca, sa) || 1, ux = ca / L, uy = sa / L, nx = -uy, ny = ux, hot = clamp(1 - this.t / 1.4, 0, 1);
    for (const [k, len] of [[-1, 10], [0, 13], [1, 9]]) {
      const ox = this.x + nx * k * 3, oy = this.y + ny * k * 3;
      for (let j = -len / 2; j <= len / 2; j++) {
        const x = Math.round(ox + ux * j), y = Math.round(oy + uy * j), taper = Math.abs(j) > len / 2 - 2;
        // scraped pale on the lit lip (it reads on dark stone as well as dirt), the furrow dark, earth thrown up below
        c.globalAlpha = f * 0.7; c.fillStyle = '#b8a080'; c.fillRect(x, y - 1, 1, 1);
        c.globalAlpha = f * 0.45; c.fillStyle = '#4a3a2e'; c.fillRect(x, y + 1, 1, 1);
        c.globalAlpha = f * (taper ? 0.55 : 0.9); c.fillStyle = '#120a08'; c.fillRect(x, y, 1, 1);
        // the talons were hot: the furrow glows, then only embers here and there, then nothing
        if (hot > 0 && !taper && (hot > 0.75 || (j + k * 3 + 30) % 3 === 0)) { c.globalAlpha = Math.min(1, hot * 1.4); c.fillStyle = hot > 0.6 ? '#ffb050' : hot > 0.3 ? '#e8602a' : '#a02a14'; c.fillRect(x, y, 1, 1); }
      }
    }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ the bloater: waddles in, swells, pops
class Bloater extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.bloater; const j = this.P.json;
    this.r = 10; this.height = 32; this.hitZ = 16; this.mass = 2.5; this.hp = this.maxHp = o.hp || 26; this.maxPoise = this.poise = 99;
    this.beh = j.behaviour; this.popJ = j.pop; this.goreSize = 1.2;
  }
  interruptible() { return false; }
  update(dt, G) {
    const P = G.player, A = this.P.anim; this.t += dt; this.animT += dt;
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    switch (this.state) {
      case 'idle': case 'chase': case 'stun':
        this.state = this.dummy ? 'idle' : 'chase';
        // (it comes on behind the others, or round to his back: AI.bloat)
        if (!this.dummy) { const m = AI.bloat(this, G, dt); this.face = m.face; if (m.k > 0) this.steer(dt, m.a, this.beh.walk_speed_px_per_s * m.k, 200); else this.fric(dt, 0.01); } else this.fric(dt, 0.01);
        if (!this.dummy && d < this.beh.trigger_distance_px) this.ignite();
        this.col = Math.hypot(this.vx, this.vy) > 4 ? A.walk.col(this.animT) : A.idle.col(this.animT);
        break;
      case 'swell': {                 // swell once, then tremble on the last two frames for the fuse
        this.fric(dt, 0.001);
        const an = A.swell, hold = this.beh.fuse_hold_ms / 1000;
        if (this.t < an.total) this.col = an.col(this.t);
        else this.col = A.swell_hold.col(this.t - an.total);
        if (rnd() < dt * 10) FX.spark(this.x + rr(-8, 8), this.y - rr(10, 26), -Math.PI / 2, 1, 30, '#ffb050');
        if (this.t >= an.total + hold) this.pop(G);
        break;
      }
      case 'pop': {
        const an = A.pop, i = an.index(this.t);
        this.col = an.col(this.t); this.fric(dt, 0.0001);
        if (i >= this.popJ.damage_frame && !this.blasted) this.blast(G);
        if (this.t >= an.total) {
          this.dead = true;
          G.decals.push(new Stain(this.x, this.y)); G.hazards.push(new SporeCloud(this.x, this.y));
        }
        break;
      }
    }
    this.physics(dt, G);
    this.row = rowOf(this.face);
  }
  ignite() { if (this.state === 'swell' || this.state === 'pop') return; this.state = 'swell'; this.t = 0; Audio2.play('growl', 0.6); }
  pop(G) { this.state = 'pop'; this.t = 0; this.blasted = false; this.untargetable = true; Audio2.play('gore'); }
  // the flash on pop 2: hurts everything within the radius — other bloaters go off in a chain
  blast(G) {
    this.blasted = true;
    const R = this.popJ.damage_radius_px * (this.size || 1), x = this.x, y = this.y;
    Cam.shake(0.55); G.hitstop = Math.max(G.hitstop, 5); Light.flash(x, y - 14, 140, '255,160,80', 0.35); G.killFlash = 0.08;
    Audio2.play('slam'); Audio2.play('splat');
    const P = G.player;
    if (Math.hypot(P.x - x, P.y - y) < R + P.r) P.hurt(G, Math.round(18 * (this.dmgK || 1)), Math.atan2(P.y - y, P.x - x));
    for (const e of G.enemies) {
      if (e === this || e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y), a = Math.atan2(e.y - y, e.x - x);
      if (d < R + e.r) { if (e instanceof Bloater && e.state !== 'pop') { e.hp = 0; e.ignite(); e.t = e.P.anim.swell.total; } else G.hitEnemy(null, e, { dmg: 30, kb: 320, heavy: true, death: 'crush', stop: 2 }, a, a); }
    }
    for (const g of Blood.gibs) { const d = Math.hypot(g.x - x, g.y - y); if (d < R * 1.6 && d > 0.1) { const k = (1 - d / (R * 1.6)) * 220 / g.mass; g.vx += (g.x - x) / d * k; g.vy += (g.y - y) / d * k; g.vz += k * 0.6; g.rest = false; } }
    // meat and blood on top of the sheet's own burst
    Blood.spray(x, y, 16, rr(0, TAU), Math.PI, 70, 200);
    Blood.mistPuff(x, y, 16, rr(0, TAU), 12, 80);
    for (let k = 0; k < 10; k++) Gore.chunk(x, y, 16, rr(0, TAU), rr(60, 200), { bleed: 0.9 });
    Blood.splat(x, y, 5);
  }
  hurt(G, A, cut, away) {
    if (this.state === 'pop') return false;
    this.hp -= A.dmg; this.flashF = 3; this.jitter = 1;
    const k = (A.kb || 120) / this.mass; if (this.state !== 'swell') { this.vx = Math.cos(away) * k; this.vy = Math.sin(away) * k; }
    this.tilt = (Math.cos(away) >= 0 ? 1 : -1) * 0.12;
    Blood.spray(this.x, this.y, this.hitZ, away + angDiff(away, cut) * 0.5, 0.5, 14, 150);
    if (this.hp <= 0) { this.pop(G); this.t = this.P.anim.pop.start(0); G.onKill(this, A); return true; }   // killing it sets it off at once
    return false;
  }
  drawShadow(c) {
    const A = this.P.anim, sh = this.P.json.shadow;
    if (this.state === 'pop' && A.pop.index(this.t) >= sh.hide_from_pop_frame) return;
    let sx = 1;
    if (this.state === 'swell') sx = sh.swell_scale_x[Math.min(7, A.swell.index(Math.min(this.t, A.swell.total - 0.001)))];
    this.P.shadow.draw(c, 0, 0, this.x, this.y, sx !== 1 ? { sx } : null);
  }
}
class Stain {
  constructor(x, y) { this.x = x; this.y = y; this.t = 0; this.fresh = Pack.bloater.json.stain.fresh_ms / 1000; }
  update(dt) { this.t += dt; return this.t < TUNE.bloodLife + TUNE.bloodFade; }
  draw(c) { const f = clamp(1 - (this.t - TUNE.bloodLife) / TUNE.bloodFade, 0, 1); Pack.bloater.stain.draw(c, this.t < this.fresh ? 0 : 1, 0, this.x, this.y, f < 1 ? { alpha: f } : null); }
}
class SporeCloud {
  constructor(x, y) { this.x = x; this.y = y; this.t = 0; const j = Pack.bloater.json.cloud; this.linger = j.linger_ms / 1000; this.R = j.radius_px; this.tick = 0; }
  update(dt, G) {
    this.t += dt; const P = G.player, A = Pack.bloater.cloudAnim;
    if (this.t < this.linger && Math.hypot(P.x - this.x, P.y - this.y) < this.R) {
      P.slow = 0.2; this.tick -= dt;
      if (this.tick <= 0) { this.tick = 0.6; P.hp = Math.max(1, P.hp - 2); P.flash = 0.04; }
    }
    return this.t < this.linger + A.fade.total;
  }
  draw(c) {
    const A = Pack.bloater.cloudAnim;
    const col = this.t < this.linger ? A.linger.col(this.t) : A.fade.col(this.t - this.linger);
    Pack.bloater.cloud.draw(c, col, 0, this.x, this.y);
  }
}

// ------------------------------------------------------------------ the monolith: a rooted eye that lashes out
class Monolith extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.monolith;
    this.r = 13; this.height = 90; this.hitZ = 40; this.mass = 99; this.hp = this.maxHp = o.hp || 90; this.maxPoise = this.poise = 999;
    this.goreSize = 1.6; this.band = 1.4; this.cd = 1;
  }
  interruptible() { return false; }
  update(dt, G) {
    const P = G.player, A = this.P.anim; this.t += dt; this.animT += dt;
    const d = Math.hypot(P.x - this.x, (P.y - this.y) * 1.3);
    if (this.state === 'attack') {
      const i = A.attack.index(this.t); this.col = i; this.row = A.attack.row;
      if (i >= 14 && i <= 17 && !this.hitDone && d < 56 + P.r) { this.hitDone = true; P.hurt(G, 16, Math.atan2(P.y - this.y, P.x - this.x)); }
      if (i === 14 && !this.whipped) { this.whipped = true; Cam.shake(0.18); Audio2.play('swingHeavy', 0.6); FX.puff(this.x, this.y, 10, 50); }
      if (this.t >= A.attack.total) { this.state = 'idle'; this.cd = rr(0.8, 1.6); }
    } else {
      this.col = A.idle.index(this.animT); this.row = A.idle.row;
      if (!this.dummy && d < 70 && this.cd <= 0) { this.state = 'attack'; this.t = 0; this.hitDone = false; this.whipped = false; Audio2.play('growl', 0.5); }
    }
    this.physics(dt, G);
  }
  drawShadow(c) { c.fillStyle = 'rgba(8,4,10,0.35)'; c.beginPath(); c.ellipse(Math.round(this.x), Math.round(this.y), 22, 7, 0, 0, TAU); c.fill(); }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: A.death === 'chop' || A.heavy ? 'split' : 'bisect' }), cut, away, { size: 1.6, band: 1.4 });
    Cam.shake(0.4);
  }
}
