// FEEL — placeholder demon ("Hollow"), built from parts so it can be cut apart.
'use strict';

const PART = (() => {
  // PLACEHOLDER part sprites. cut:'top'|'bottom'|... paints a raw cross-section.
  const mk = (w, h, draw) => { const c = makeCanvas(w, h); draw(c.getContext('2d')); return c; };
  const R = (x, col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  const flesh = (x, a, b, w, h) => { R(x, '#4a0d10', a, b, w, h); R(x, '#8a1c1c', a + 1, b, Math.max(1, w - 2), Math.max(1, h - 1)); R(x, '#c24a3a', a + 1, b, 1, 1); };
  const P = {};
  P.head = mk(9, 9, x => { R(x, '#07060a', 1, 0, 7, 9); R(x, '#07060a', 0, 2, 9, 5); R(x, '#26222c', 1, 1, 7, 7); R(x, '#38323f', 2, 1, 4, 2); R(x, '#ff7a2a', 2, 4, 2, 1); R(x, '#ff7a2a', 5, 4, 2, 1); R(x, '#5a1010', 3, 6, 3, 1); R(x, '#6d6676', 1, 0, 1, 1); R(x, '#6d6676', 7, 0, 1, 1); });
  P.headCut = mk(9, 10, x => { x.drawImage(P.head, 0, 0); flesh(x, 2, 8, 5, 2); });
  P.torso = mk(12, 13, x => { R(x, '#07060a', 0, 0, 12, 13); R(x, '#1d1a22', 1, 1, 10, 11); R(x, '#302a36', 2, 1, 6, 3); R(x, '#141217', 3, 6, 6, 1); R(x, '#141217', 3, 8, 6, 1); R(x, '#d0541c', 5, 3, 1, 3); });
  P.torsoTop = mk(12, 8, x => { x.drawImage(P.torso, 0, 0); flesh(x, 1, 6, 10, 2); });
  P.torsoTopNoHead = mk(12, 9, x => { flesh(x, 3, 0, 6, 2); x.drawImage(P.torso, 0, 1, 12, 7, 0, 1, 12, 7); flesh(x, 1, 7, 10, 2); });
  P.legs = mk(12, 11, x => { R(x, '#07060a', 1, 0, 10, 11); R(x, '#1d1a22', 2, 0, 3, 10); R(x, '#1d1a22', 7, 0, 3, 10); R(x, '#121015', 5, 0, 2, 4); R(x, '#5a5260', 2, 9, 3, 1); R(x, '#5a5260', 7, 9, 3, 1); });
  P.lower = mk(12, 16, x => { flesh(x, 1, 0, 10, 2); x.drawImage(P.torso, 0, 8, 12, 5, 0, 2, 12, 5); x.drawImage(P.legs, 0, 6); });
  P.body = mk(12, 22, x => { flesh(x, 3, 0, 6, 2); x.drawImage(P.torso, 0, 1); x.drawImage(P.legs, 0, 12); });   // headless body
  P.arm = mk(4, 11, x => { R(x, '#07060a', 0, 0, 4, 11); R(x, '#26222c', 1, 1, 2, 8); R(x, '#a8a090', 0, 9, 1, 2); R(x, '#a8a090', 2, 9, 1, 2); });
  P.armCut = mk(4, 12, x => { flesh(x, 0, 0, 4, 2); x.drawImage(P.arm, 0, 1); });
  // meat chunks: dark-red rim, wet red body, a glint; some carry a patch of black hide
  P.chunks = [[5, 4], [6, 4], [4, 4], [6, 5], [5, 3]].map(([w, h], k) => mk(w, h, x => {
    R(x, '#3a080b', 0, 1, w, h - 2); R(x, '#3a080b', 1, 0, w - 2, h);
    R(x, '#7e1719', 1, 1, w - 2, h - 2); R(x, '#a8302a', 1, 1, Math.max(1, w - 3), 1); R(x, '#d9614d', 1, 1, 1, 1);
    if (k % 2) R(x, '#1d1a22', w - 2, h - 2, 1, 1);
  }));
  P.bone = mk(5, 2, x => { R(x, '#d2c9b0', 0, 0, 5, 1); R(x, '#8a8270', 0, 1, 5, 1); });
  return P;
})();

class Hollow {
  constructor(x, y, o = {}) {
    this.x = x; this.y = y; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0; this.r = 5.5; this.mass = o.mass || 1;
    this.hp = this.maxHp = o.hp || 40; this.poise = 10; this.dummy = !!o.dummy;
    this.state = 'idle'; this.t = 0; this.cd = rr(0.6, 1.4); this.face = Math.PI / 2; this.flip = false;
    this.flash = 0; this.jitter = 0; this.sqx = 1; this.sqy = 1; this.walk = rr(0, 10); this.wounds = 0; this.dead = false; this.speed = o.speed || 52;
  }
  update(dt, G) {
    const P = G.player; this.t += dt; this.flash -= dt; this.cd -= dt;
    this.sqx = damp(this.sqx, 1, 16, dt); this.sqy = damp(this.sqy, 1, 16, dt);
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    // airborne from big hits
    if (this.z > 0 || this.vz > 0) { this.vz -= 500 * dt; this.z += this.vz * dt; if (this.z <= 0) { this.z = 0; if (this.vz < -80) { this.sqx = 1.3; this.sqy = 0.7; FX.puff(this.x, this.y, 4, 25); Blood.splat(this.x, this.y, 0.6 * this.wounds + 0.2); } this.vz = 0; } }
    switch (this.state) {
      case 'idle': case 'chase':
        if (this.dummy || !P.alive) { this.fric(dt, 0.001); break; }
        this.state = 'chase';
        this.face = ang;
        this.steer(dt, ang + Math.sin(this.t * 2 + this.walk) * 0.3, this.speed);
        if (d < 34 && this.cd <= 0) { this.state = 'windup'; this.t = 0; this.lock = ang; Audio2.play('growl', 1.3); }
        break;
      case 'windup':
        this.fric(dt, 0.0005); this.face = this.lock;
        this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 3);
        if (this.t > 0.42) { this.state = 'strike'; this.t = 0; this.hitDone = false; this.vx = Math.cos(this.lock) * 260; this.vy = Math.sin(this.lock) * 260; this.sqx = 0.8; this.sqy = 1.2; Audio2.play('swing', 0.7); }
        break;
      case 'strike':
        this.fric(dt, 0.002);
        if (!this.hitDone && Math.hypot(P.x - (this.x + Math.cos(this.lock) * 10), P.y - (this.y + Math.sin(this.lock) * 8)) < 12) { this.hitDone = true; P.hurt(G, 14, this.lock); }
        if (this.t > 0.2) { this.state = 'recover'; this.t = 0; }
        break;
      case 'recover': this.fric(dt, 0.01); if (this.t > 0.5) { this.state = 'chase'; this.cd = rr(0.5, 1.2); } break;
      case 'stun': this.fric(dt, 0.004); if (this.t > this.stunT) { this.state = this.dummy ? 'idle' : 'chase'; this.cd = Math.max(this.cd, 0.25); } break;
    }
    // separation
    for (const o of G.enemies) { if (o === this || o.dead) continue; const ox = this.x - o.x, oy = this.y - o.y, od = Math.hypot(ox, oy); if (od < 11 && od > 0.01) { this.x += ox / od * (11 - od) * 0.5; this.y += oy / od * (11 - od) * 0.5; } }
    const ox = this.x, oy = this.y;
    G.arena.move(this, this.vx * dt, this.vy * dt, this.r);
    const sp = Math.hypot(this.vx, this.vy);
    this.walk += sp * dt;
    if (Math.abs(Math.cos(this.face)) > 0.2) this.flip = Math.cos(this.face) < 0;
    // open wounds drip while it moves; dragged/knocked bodies smear
    if (this.wounds > 0) {
      if (rnd() < dt * 10 * this.wounds) Blood.drop(this.x + rr(-3, 3), this.y, rr(6, 14), this.vx * 0.3 + rr(-10, 10), this.vy * 0.3 + rr(-10, 10), rr(0, 20), rr(0.15, 0.4));
      if (sp > 90 && this.z <= 0) Blood.floor.deposit(Math.round(this.x), Math.round(this.y), 0.25 * this.wounds, Blood.time);
      this.wounds = Math.max(0, this.wounds - dt * 0.05);
    }
    Blood.kick(this.x, this.y, this.r, this.vx, this.vy);
  }
  steer(dt, a, s) { this.vx = approach(this.vx, Math.cos(a) * s, 600 * dt); this.vy = approach(this.vy, Math.sin(a) * s, 600 * dt); }
  fric(dt, k) { const f = Math.pow(k, dt); this.vx *= f; this.vy *= f; }

  // ---------------------------------------------------------------- getting hit
  hurt(G, A, cut, away) {
    this.hp -= A.dmg;
    this.flash = 0.06 + 0.02 * (A.stop || 0); this.jitter = 1;
    this.wounds = Math.min(2, this.wounds + 0.35 + A.dmg / 40);
    this.poise -= A.dmg * (A.heavy || A.finisher ? 2 : 1);
    const k = (A.kb || 120) / this.mass;
    this.vx = Math.cos(away) * k; this.vy = Math.sin(away) * k;
    if (A.heavy || A.finisher) this.vz = 90;
    this.sqx = 0.72; this.sqy = 1.25;
    if (this.poise <= 0 || this.state !== 'strike') { this.state = 'stun'; this.t = 0; this.stunT = (A.heavy || A.finisher) ? 0.45 : 0.28; if (this.poise <= 0) this.poise = 10; }
    // blood: main spray rides the blade's travel, a back-spatter, and mist
    const z = 10, bx = this.x, by = this.y;
    const spray = away + angDiff(away, cut) * 0.55;
    const big = A.heavy || A.finisher;
    Blood.spray(bx, by, z, spray, 0.42, big ? 34 : 20, big ? 230 : 170);
    Blood.spray(bx, by, z, cut, 0.25, big ? 10 : 6, 260, { vzMin: 40, vzMax: 90 });      // fast line along the cut
    Blood.spray(bx, by, z, away + Math.PI, 0.8, 4, 70, { vzMin: 10, vzMax: 50 });        // back-spatter
    Blood.mistPuff(bx, by, z, spray, big ? 6 : 3);
    if (rnd() < (big ? 0.7 : 0.25)) { const g = new Gib(rpick(PART.chunks), bx, by, z, Math.cos(spray) * rr(60, 140), Math.sin(spray) * rr(50, 120), rr(40, 110), { bleed: 0.8, r: 2 }); Blood.gibs.push(g); }
    if (this.hp <= 0) { this.die(G, A, cut, away); return true; }
    return false;
  }
  die(G, A, cut, away) {
    this.dead = true;
    const x = this.x, y = this.y, sp = away + angDiff(away, cut) * 0.5;
    const kv = (A.kb || 150) * 0.9;
    const style = A.style ? A.style : A.heavy ? 'bisect' : A.finisher ? (rnd() < 0.55 ? 'decap' : 'bisect') : rpick(['decap', 'arm', 'bisect']);
    const G2 = (spr, gx, gy, gz, vx, vy, vz, o) => { const g = new Gib(spr, gx, gy, gz, vx, vy, vz, o); Blood.gibs.push(g); return g; };
    if (style === 'decap') {
      const head = G2(PART.headCut, x, y, 20, Math.cos(sp) * kv * 0.9, Math.sin(sp) * kv * 0.8, rr(150, 210), { spin: rr(14, 22) * (rnd() < 0.5 ? -1 : 1), bleed: 1.2, r: 3.5, big: true, mass: 0.8 });
      const body = G2(PART.body, x, y, 0, Math.cos(away) * kv * 0.35, Math.sin(away) * kv * 0.3, 40, { topple: (Math.cos(away) >= 0 ? 1 : -1) * Math.PI / 2, bleed: 1.6, r: 5, big: true, mass: 2.2, stump: { x: 0, y: -11, a: -Math.PI / 2 } });
      Blood.arterial(x, y, 20, -Math.PI / 2, 3.2, { host: body, power: 1.15, lift: 1.25 });
      Blood.spray(x, y, 20, -Math.PI / 2 + rr(-0.3, 0.3), 0.5, 20, 120, { vzMin: 120, vzMax: 220 });
    } else if (style === 'bisect') {
      G2(PART.torsoTop, x, y, 12, Math.cos(sp) * kv, Math.sin(sp) * kv * 0.8, rr(110, 170), { spin: rr(8, 14) * (Math.cos(sp) >= 0 ? 1 : -1), bleed: 1.6, r: 4.5, big: true, mass: 1.3 });
      const low = G2(PART.lower, x, y, 0, Math.cos(away) * 40, Math.sin(away) * 30, 20, { topple: (Math.cos(away) >= 0 ? 1 : -1) * Math.PI / 2, bleed: 1.8, r: 5, big: true, mass: 2, stump: { x: 0, y: -8, a: -Math.PI / 2 } });
      Blood.arterial(x, y, 12, -Math.PI / 2, 2.6, { host: low, power: 1, lift: 0.9 });
      for (let k = 0; k < 3; k++) G2(rpick(PART.chunks), x, y, 12, Math.cos(sp + rr(-0.8, 0.8)) * rr(60, 160), Math.sin(sp + rr(-0.8, 0.8)) * rr(50, 140), rr(60, 140), { bleed: 0.9, r: 2 });
      G2(PART.bone, x, y, 12, Math.cos(sp) * rr(80, 150), Math.sin(sp) * rr(60, 120), rr(80, 150), { bleed: 0.3, r: 2 });
    } else {
      G2(PART.armCut, x, y, 12, Math.cos(sp) * kv, Math.sin(sp) * kv * 0.8, rr(90, 150), { spin: rr(10, 18), bleed: 1.1, r: 3, big: true });
      const body = G2(PART.torso, x, y, 6, Math.cos(away) * kv * 0.4, Math.sin(away) * kv * 0.3, 60, { topple: (Math.cos(away) >= 0 ? 1 : -1) * Math.PI / 2, bleed: 1.4, r: 5, big: true, mass: 2, stump: { x: 0, y: -6, a: -Math.PI / 2 } });
      G2(PART.legs, x, y, 0, Math.cos(away) * 30, Math.sin(away) * 20, 10, { spin: 2, bleed: 0.9, r: 4, mass: 1.6 });
      G2(PART.headCut, x, y, 18, Math.cos(sp + 0.6) * kv * 0.6, Math.sin(sp + 0.6) * kv * 0.5, 120, { spin: rr(-15, 15), bleed: 0.9, r: 3, big: true });
      Blood.arterial(x, y, 10, sp, 1.8, { host: body, power: 0.8, lift: 0.7 });
    }
    // the kill burst
    Blood.spray(x, y, 12, sp, 0.6, 60, 250);
    Blood.spray(x, y, 12, rr(0, TAU), Math.PI, 26, 120);
    Blood.mistPuff(x, y, 12, sp, 10, 70);
    Blood.splat(x, y, 4.5); Blood.splat(x + rr(-3, 3), y + rr(-2, 2), 2.5);
    for (let k = 0; k < 4; k++) G2(rpick(PART.chunks), x, y, 10, Math.cos(sp + rr(-1.2, 1.2)) * rr(40, 170), Math.sin(sp + rr(-1.2, 1.2)) * rr(40, 140), rr(50, 160), { bleed: 0.7, r: 2 });
    Audio2.play('gore'); Audio2.play('die');
    G.onKill(this, A);
  }

  // ---------------------------------------------------------------- draw
  draw(ctx) {
    if (this.dead) return;
    let x = Math.round(this.x), y = Math.round(this.y - this.z);
    if (this.jitter > 0) x += (Game.frame % 2 ? 1 : -1);                    // shudder during hitstop
    ctx.save(); ctx.translate(x, y);
    const lean = this.state === 'windup' ? -0.25 * (this.flip ? -1 : 1) : this.state === 'strike' ? 0.3 * (this.flip ? -1 : 1) : this.state === 'stun' ? -0.35 * (this.flip ? -1 : 1) : 0;
    ctx.rotate(lean); ctx.scale((this.flip ? -1 : 1) * this.sqx, this.sqy);
    const step = Math.sin(this.walk / 5), moving = Math.hypot(this.vx, this.vy) > 10;
    const white = this.flash > 0;
    const D = (spr, dx, dy) => ctx.drawImage(white ? Knight.tinted(spr, '#ffffff') : spr, dx, dy);
    D(PART.legs, -6, -11 + (moving ? Math.round(Math.abs(step)) * -1 : 0));
    const armSw = this.state === 'windup' ? -6 : this.state === 'strike' ? 5 : moving ? step * 2 : 0;
    D(PART.arm, -8, -21 + Math.round(-armSw * 0.3));
    D(PART.torso, -6, -22);
    D(PART.head, -4, -30 + (this.state === 'windup' ? -1 : 0));
    D(PART.arm, 4, -21 + Math.round(armSw * 0.3));
    ctx.restore();
    if (this.state === 'windup' && this.t < 0.1) { ctx.fillStyle = '#fff1c0'; ctx.fillRect(x - 1 + (this.flip ? -2 : 2), y - 36, 3, 1); ctx.fillRect(x + (this.flip ? -2 : 2), y - 37, 1, 3); }
  }
}
