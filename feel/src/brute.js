// FEEL — THE BRUTE (the Forsworn): an elite. A knight the corruption took and grew, half of him still in his plate.
// Drawn from its own sheets (source/make_brute.py: sculpted and rendered the way the demon and the Gullet are; eight facings;
// idle, walk, slam, sweep, charge, run, skid, hurt, stagger, daze, death; each move a timeline sampled densely where it is fast,
// its frame timings, events and phases in the JSON, played here as they are): his right side swollen into ashen flesh going to black rot, an arm
// like a man's waist dragging a notched greatsword longer than the knight is tall; his left side a knight's still, a layered
// pauldron, half a breastplate, a vambrace and the wreck of a great helm with the swollen face pushing out of it.
//   He is slow and hits hard, and everything he does is told first:
//   * the slam: he drops, heaves the sword up his right side and holds it high over the shoulder (a glint runs off the point, a
//     growl), then brings it down in one smeared arc and buries it in the floor, his weight carried on down after it. It sticks:
//     three heaves to wrench it free (grinding, sparks), it comes out and up, and he lets it down. That is the opening.
//   * the sweep: the hips turn, then the shoulders, the blade drawn back level (the glint); a fast flat arc round in front of
//     him (smeared) that carries him on round a step. Roll through it or get out of its reach.
//   * the charge: he drops, roars, lowers the great shoulder, then runs (pounding footfalls); he stops in a skid, pitching over
//     his braced feet. Into a wall, he is dazed and shakes his head clear.
//   * walking he lumbers (down on each foot as it lands), the sword's point dragging and jumping on the stone (sparks).
//   * his plate: blows on his armoured side (his left, by the way he faces) spark off and do a third; each one chips the plate
//     (more cracks show) and a heavy blow or the flail chips it faster; the javelin goes through. Enough of them and the plate
//     tears off (it falls to the floor), he staggers and roars, and that side bleeds like the other.
//   * light blows don't stop him; heavy or charged ones stagger him (not mid-strike).
//   * dying, he drops the sword (it lies where it fell), and is cut apart in the heavy style or drops to his knees, sways and
//     goes over onto his plate side.
//   An elite has his own name plate and health bar over him once he is engaged (drawn on the HUD, below).
// Lab key N spawns one near the knight; ?test=brute, ?test=brutelook, ?test=bruteanim (every move in turn, to watch at 60 fps).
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
  Object.assign(BRUTE_SEQ, bruteSeqs(j));
  return (BrutePack.p = { json: j, sheet, intact: sheet, broken, cracks, anim: A,
    shadow: new Sheet(Pack.I(base + j.shadow), fw, fh, ax, ay),
    sword: new Sheet(Pack.I(base + sw.image), sw.frame.w, sw.frame.h, sw.anchor.x, sw.anchor.y),
    debris: new Sheet(Pack.I(base + db.image), db.frame.w, db.frame.h, db.anchor.x, db.anchor.y) });
};

// the attacks, hurts and stops as steps through the sheet: [frame of the animation, seconds, event fired on entering it]. Built
// from the sheet's JSON (make_brute.py samples each move's timeline into frames, densely where it is fast, and puts its events on
// the frames they fall on), so the timing is the sheet's own.
const BRUTE_SEQ = {};
const BRUTE_ANIM = { slam: 'slam', sweep: 'sweep', wind: 'charge', hurt: 'hurt', stagger: 'stagger', daze: 'daze', skid: 'skid' };
function bruteSeqs(j) {
  const S = {};
  for (const st in BRUTE_ANIM) {
    const a = j.animations[BRUTE_ANIM[st]] || j.animations.stagger, ev = (j.events || {})[BRUTE_ANIM[st]] || {};
    const ms = Array.isArray(a.ms) ? a.ms : new Array(a.frames).fill(a.ms);
    S[st] = ms.map((m, i) => [i, m / 1000, ev[i]]);
  }
  return S;
}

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
  // a part of a move, as [first, last] frame (the sheet's phases)
  ph(anim, name) { const P = this.P.json.phases; return (P && P[anim] && P[anim][name]) || [-1, -1]; }
  inPh(anim, name) { const r = this.ph(anim, name), f = this.frameNo; return f >= r[0] && f <= r[1]; }
  interruptible() {
    const s = this.state;
    if (s === 'slam') return !(this.frameNo >= this.ph('slam', 'swing')[0] && this.frameNo <= this.ph('slam', 'impact')[0]);   // not in the downswing
    if (s === 'sweep') return this.frameNo < this.ph('sweep', 'cut')[0];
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
  get frameNo() { const sq = BRUTE_SEQ[this.state]; return sq ? sq[Math.min(this.step || 0, sq.length - 1)][0] : 0; }
  // which way to face so the buried blade comes down on him: the sheet's slam lands a little to his right, by a different
  // angle in each of the eight facings, so take the facing whose impact point (from the JSON) falls nearest where he stands
  slamFace(ang, d) {
    const j = this.P.json, fi = this.P.anim.slam.from + this.ph('slam', 'impact')[0], px = Math.cos(ang) * d, py = Math.sin(ang) * d;
    let best = ang, bd = 1e9;
    for (let r = 0; r < 8; r++) {
      const R = j.points.rows[ROWS[r]], g = R.guard[fi], t = R.tip[fi], u = g[2] > 0.5 ? clamp(g[2] / Math.max(0.5, g[2] - t[2]), 0, 1) : 0;
      const ix = lerp(g[0], t[0], u), iy = lerp(g[1], t[1], u), e = Math.hypot(ix - px, iy - py);
      if (e < bd) { bd = e; best = angOfRow(r); }
    }
    return best;
  }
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
        // (the sheet's slam comes down to his right of where he faces: about 0.64 rad facing S or N, 0.18 facing E or W; he squares
        // up that much to his left so the buried blade lands on the knight)
        const f = this.frameNo;
        if (f <= this.ph('slam', 'tell')[0]) this.turnTo(this.slamFace(ang, d), 2.0, dt);   // (squares up until the blade is up; held, it's fixed)
        if (this.inPh('slam', 'stuck')) { this.jitter = (this.stepT < 0.05) ? 1 : 0; }                         // straining at the buried blade
        this.fric(dt, 0.002);
        if (f >= this.ph('slam', 'swing')[0] && !this.lunged) { this.lunged = true; this.vx = Math.cos(this.face) * 70; this.vy = Math.sin(this.face) * 70; }
        if (!this.advance(dt, G)) this.after(G, 1.1);
        break;
      }
      case 'sweep': {
        const f = this.frameNo, cut = this.ph('sweep', 'cut');
        if (f <= this.ph('sweep', 'tell')[0]) this.turnTo(ang, 2.4, dt);
        this.fric(dt, 0.003);
        if (f >= cut[0] && !this.lunged) { this.lunged = true; this.vx = Math.cos(this.face) * 80; this.vy = Math.sin(this.face) * 80; }
        const was = this.bladeA;
        if (f >= cut[0] && f <= cut[1] + 2) this.sweepHit(G, was);
        if (!this.advance(dt, G)) this.after(G, 0.9);
        break;
      }
      case 'wind': {                                                                   // dropping the shoulder before the charge
        this.turnTo(ang, 3.0, dt); this.fric(dt, 0.002);
        if (!this.advance(dt, G)) { this.state = 'charge'; this.t = 0; this.lock = this.face; this.hitDone = false; this.runDist = 0; Audio2.play('swingHeavy', 0.5, { x: this.x, y: this.y }); }
        break;
      }
      case 'charge': this.charging(G, dt); break;
      case 'skid': {                                                                   // the feet thrown forward, skidding, a stumble over them
        this.fric(dt, 0.03);
        if (!this.advance(dt, G)) this.after(G, 0.5);
        break;
      }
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
      if (d < 86 && front && rnd() < dt * 6) { this.begin('slam'); this.face = this.slamFace(ang, d); this.lunged = false; return; }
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
      this.begin('skid'); this.chargeCd = rr(5, 7); return;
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
    if (this.runDist > 230 || this.t > 1.5 || (A.pitNear && A.pitNear(ax, ay, 6))) { this.begin('skid'); this.chargeCd = rr(4.5, 6.5); }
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
    if (this.hitDone || was === undefined || this.frameNo > this.ph('sweep', 'cut')[1]) return;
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
    const fi = this.P.anim.slam.from + this.ph('slam', 'impact')[0], t = this.pt('tip', fi), g = this.pt('guard', fi);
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
    else if (name === 'brace') {                                   // the feet thrown forward: they skid, grinding, throwing up grit
      const a = this.lock; FX.puff(this.x + Math.cos(a) * 6, this.y + Math.sin(a) * 4, 8, 40, a, '#5a4a40'); Audio2.play('grind', 0.9, at); Audio2.play('step', 0.5, at);
      FX.spark(this.x + Math.cos(a) * 8, this.y, a + Math.PI, 4, 90, '#ffcf8a');
    } else if (name === 'stumble') { Audio2.play('step', 0.55, at); FX.puff(this.x + Math.cos(this.lock) * 10, this.y + 2, 5, 26); Cam.shake(0.12); }
    else if (name === 'thud') { Audio2.play('step', 0.6, at); FX.puff(this.x, this.y, 4, 20); }
    else if (name === 'free') { const s = this.slamAt || at; FX.puff(s.x, s.y, 8, 40, null, '#6a5c56'); Audio2.play('rock', 0.8, { x: s.x, y: s.y }); for (let k = 0; k < 4; k++) FX.dust.push({ x: s.x, y: s.y, z: 1, vx: rr(-40, 40), vy: rr(-20, 20), vz: rr(60, 120), r: 1, life: 0.5, max: 0.5, col: '#5a5058' }); }
  }
  // the sheet's frame for what he is doing
  frame(G, dt) {
    const A = this.P.anim, sp = Math.hypot(this.vx, this.vy), st = this.state;
    const J = this.P.json, cyc = J.cycle_px || { walk: 72, run: 60 }, cont = J.contacts || { walk: [0, 6], run: [0, 3] };
    // a loop played by distance; true when a foot has just come down (the sheet's contact frames)
    const stride = (an, L) => {
      const n = A[an].n, f0 = Math.floor((this.walkDist / L % 1) * n); this.walkDist += sp * dt;
      const f1 = Math.floor((this.walkDist / L % 1) * n); this.col = A[an].from + f1;
      return f1 !== f0 && cont[an].some(c => (f0 < c && f1 >= c) || (f1 < f0 && (c > f0 || c <= f1)));
    };
    if (st === 'slam' || st === 'sweep') this.col = A[st].from + this.frameNo;
    else if (st === 'wind') this.col = A.charge.from + this.frameNo;
    else if (st === 'charge') {
      if (stride('run', cyc.run)) {                                                  // pounding footfalls
        Audio2.play('step', 0.5, { x: this.x, y: this.y }); Audio2.play('stoneLand', 1.6, { x: this.x, y: this.y, vol: 0.35 });
        FX.puff(this.x + rr(-4, 4), this.y + 1, 4, 26, this.lock + Math.PI, '#5a4a40');
        if (Math.hypot(G.player.x - this.x, G.player.y - this.y) < 160) Cam.shake(0.12);
      }
    }
    else if (st === 'skid') this.col = (A.skid ? A.skid : A.charge).from + this.frameNo;
    else if (st === 'hurt') this.col = A.hurt.from + this.frameNo;
    else if (st === 'stagger') this.col = A.stagger.from + this.frameNo;
    else if (st === 'daze') this.col = (A.daze ? A.daze : A.stagger).from + this.frameNo;
    else if (sp > 7) {
      if (stride('walk', cyc.walk)) {                                                // a heavy footfall
        Audio2.play('step', 0.62, { x: this.x, y: this.y }); FX.puff(this.x + rr(-5, 5), this.y + 1, 2, 12);
        if (Math.hypot(G.player.x - this.x, G.player.y - this.y) < 120) Cam.shake(0.05);
      }
      // the dragged point scrapes the floor: sparks, now and then a grind
      const t = this.pt('tip');
      if (this.tipH !== undefined && this.tipH > 1.4 && t.h <= 1.4) {                  // it jumped on the footfall and comes down: a clink, a spray
        FX.spark(t.x, t.y - t.h, Math.atan2(this.vy, this.vx) + Math.PI + rr(-0.5, 0.5), 3, rr(80, 140), '#ffd8a0'); Audio2.play('grind', 2.2, { x: t.x, y: t.y, vol: 0.35 });
      }
      this.tipH = t.h;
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
  // others' staggers: a javelin lodging (player.js, light things), the Book of Chains binding him (called every frame while bound).
  // He plays his hurt once, on the same 2.4 s shrug-off as a heavy blow: never restarted while it plays, never over the plate's roar
  // or a daze, never in the slam's downswing (interruptible). While chained, the book's cooldown on him holds his blows.
  stagger(t) {
    if (this.dead || !this.interruptible() || this.state === 'hurt' || this.state === 'stagger' || this.state === 'daze') return;
    if (this.hitT0 !== undefined && Game.time - this.hitT0 <= 2.4) return;
    this.hitT0 = Game.time; this.begin('hurt'); this.lunged = false;
    this.staggers = (this.staggers || 0) + 1;
  }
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
    const i = this.A.index(this.t), ev = (BrutePack().json.events || {}).death || {}, thudF = +(Object.keys(ev).find(k => ev[k] === 'thud') || 6), kneeF = +(Object.keys(ev).find(k => ev[k] === 'knees') || 99);
    if (i >= kneeF && !this.knees) { this.knees = true; Cam.shake(0.25); Audio2.play('stoneLand', 1.2, { x: this.x, y: this.y, vol: 0.6 }); FX.puff(this.x, this.y + 2, 6, 30); }
    if (this.t < 2.4 && rnd() < dt * 30) { const h = i < thudF - 2 ? 34 - i * 2 : 6; Blood.drop(this.x + rr(-4, 4), this.y + rr(-2, 2), h, Math.cos(this.away) * rr(20, 80) + rr(-20, 20), rr(-20, 20), rr(30, 90), rr(0.3, 0.8)); }
    if (i >= thudF && !this.thud) {                                                     // he hits the floor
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
    if (!G.player || G.cine || G.noBrutePlate) return;
    const live = G.enemies.filter(e => (e instanceof Brute || (e.mod && e.elite)) && e.engaged && !e.dead && !e.hidden);
    for (const e of this.shown) if (e.dead && !live.includes(e) && !this.fade.has(e)) this.fade.set(e, 0);
    this.shown = live;
    const list = live.slice();
    for (const [e, t] of this.fade) { if (t > 0.8 || !G.enemies.length && t > 0.8) this.fade.delete(e); else { this.fade.set(e, t + 1 / 60); list.push(e); } }
    for (const e of list) {
      const a = e.dead ? clamp(1 - (this.fade.get(e) || 0) / 0.8, 0, 1) : clamp((e.plateT = (e.plateT || 0) + 1 / 60) / 0.3, 0, 1);
      const hp = e.headPoint() || { x: e.x, y: e.y - (e.height || 40) }, top = e instanceof Brute ? 50 : Math.round((e.height || 34) * 1.05 + 6);
      const sx = Math.round(hp.x - Cam.fx), sy = Math.round(Math.min(hp.y - 9, e.y - e.z - top) - Cam.fy) - 8;
      if (sx < -40 || sx > W + 40 || sy < -10 || sy > H + 10) continue;
      this.plate(c, e, sx, sy, a);
    }
  },
  plate(c, e, x, y, a) {
    const R = (col, X, Y, w, h) => { c.fillStyle = col; c.fillRect(X, Y, w, h); }, w = e instanceof Brute ? 40 : 30, x0 = x - w / 2, f = clamp(e.hp / e.maxHp, 0, 1), g = clamp(e.ghost / e.maxHp, 0, 1);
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
    const A = e.armour || e.plates, ay = y + 5;
    if (e.mod === 'warded' && e.ward) { const on = e.ward.ally && !e.ward.ally.dead; R('#0a070c', x - 3, ay, 7, 3); R(on ? '#b8a2f0' : '#3a2c5a', x - 2, ay + 1, 5, 1); }
    if (!A) { c.globalAlpha = 1; return; }
    if (!A.broken) { const aw = Math.max(1, Math.round((w - 8) * A.hp / A.max)); R('#0a070c', x0 + 3, ay, w - 6, 3); R('#27222e', x0 + 4, ay + 1, w - 8, 1); R('#93a2b6', x0 + 4, ay + 1, aw, 1); R('#dbe2ea', x0 + 4, ay + 1, Math.min(aw, 3), 1); }
    else { R('#0a070c', x0 + 3, ay, 9, 3); R('#5a0b11', x0 + 4, ay + 1, 3, 1); R('#5a0b11', x0 + 8, ay + 1, 3, 1); }
    c.globalAlpha = 1;
  },
};
{
  // the HUD is replaced by ui.js after this file loads: wrap whichever Game.hud is in place when the page has loaded
  const wrap = () => { const h = Game.hud; if (h && !h._brute) { const f = function (c) { const r = h.call(this, c); try { BruteHUD.draw(this, c); } catch (err) { console.warn(err); } return r; }; Object.assign(f, h); f._brute = true; Game.hud = f; } };
  if (typeof document !== 'undefined' && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrap); else setTimeout(wrap, 0);
  BruteHUD.wrap = wrap;
  const upd = Brute.prototype.update; Brute.prototype.update = function (dt, G) { if (!Game.hud._brute) wrap(); return upd.call(this, dt, G); };

  // lab key N: one near the knight
  const keys0 = Game.sandboxKeys;
  Game.sandboxKeys = function () {
    const r = keys0.apply(this, arguments);
    if (this.lab && Input.pressed.has('KeyN')) this.spawnAround((x, y) => { const e = new Brute(x, y, { hp: 260 }); e.face = Math.atan2(this.player.y - y, this.player.x - x); return e; }, 1, 110, 150);
    return r;
  };
}

// ------------------------------------------------------------------ in the dungeon
// Costs 3 of a room's budget. He is never rolled by the dice: Elites (below) places him with the floor's plan.
Gen.bestiary.push({ name: 'brute', min: 3, cost: 3, w: d => 0,
  make: (x, y, d) => new Brute(x, y, { hp: Math.round(200 + 20 * Math.min(d, 15)), armour: 12 + Math.min(8, d) }) });

// ================================================================== ELITES: ordinary mobs with a modifier
// A demon, a gullet or a bloater can come as an elite, a visible tier above the rest: a modifier, its own look drawn over its
// sheet frame by frame (pixel art painted onto the body, clipped to it, the sprite's outline kept), a name plate and bar like
// the brute's once it is engaged ("ARMOURED DEMON"), more health, and more coins when it dies (Loot.kill reads e.elite).
//   ARMOURED  iron plates bolted on (pauldrons, a breastplate, a brow band; on the gullet a riveted cap, on the bloater iron
//             hoops). Blows spark off and do a third, chipping the iron (heavy blows and the flail faster, the javelin goes
//             through); enough and the plates burst off and it bleeds like the rest. A steel line under its bar.
//   FRENZIED  red ember veins burning through the hide, eyes white-hot, embers coming off it. Quicker in everything, and it
//             strikes in combos: a second strike straight after the first (each with its own tell).
//   HULKING   a third bigger again: more health, heavier, it reaches further and hits harder, and a blow from it throws him.
//   ROTTING   sores and black seeping wounds; it leaves a trail of the monoliths' bile where it walks (the pools burn him for a
//             while) and bursts in a gout of it when it dies.
//   WARDED    a pale sigil on its chest and a chain of the same light to a bound fellow: blows on it land on the bound one
//             instead (a violet flare). Kill the bound one first; it binds another after a few seconds if one is near.
// How many: none on the first floor, one or two from the second, three or four deep down, at most one in a room (two deep).
// Gen.finish is wrapped below to give spawns their modifier when the floor is planned (so a census sees them); Elite.apply
// makes any mob one (tests, the lab: key G in ?lab=1 puts a random elite near him).
const Elite = {
  MODS: {
    armoured: { name: 'ARMOURED', rim: '#2e3646' },
    frenzied: { name: 'FRENZIED', rim: '#5a1008' },
    huge: { name: 'HULKING', rim: null },
    rotting: { name: 'ROTTING', rim: '#2c3010' },
    warded: { name: 'WARDED', rim: '#3a2c6a' },
  },
  FOR: { demon: { frenzied: 3, huge: 2.5, warded: 2 }, gullet: { frenzied: 2, rotting: 2.5 }, bloater: { huge: 3, rotting: 3 } },   // (a few to each; iron plate is for the men the rot took, not for these)
  IRON: { ink: '#0d0b12', d: '#353c50', m: '#62708a', l: '#9aa8c0', hi: '#e2eaf2', rv: '#dccb98', rvS: '#5c4c36' },
  kindOf(e) { return e instanceof Bloater ? 'bloater' : typeof Gullet !== 'undefined' && e instanceof Gullet ? 'gullet' : e instanceof Demon ? 'demon' : null; },
  // ---------------------------------------------------------------- making one
  apply(e, mod, depth) {
    const kind = this.kindOf(e); if (!kind || !mod) return e;
    depth = depth || AI.depth();
    e.mod = mod; e.elite = true; e.name = this.MODS[mod].name + ' ' + kind.toUpperCase(); e.engaged = false; e.hitT = 9;
    let hpK = 2;
    if (mod === 'armoured') { const n = Math.round((10 + Math.min(12, depth * 1.2)) * (kind === 'bloater' ? 0.7 : 1)); e.plates = { hp: n, max: n, broken: false }; e.speed = (e.speed || 40) * 0.92; }
    if (mod === 'frenzied') { e.speed = (e.speed || 40) * 1.3; hpK = 1.8; e.tempo = 1.18; }
    if (mod === 'huge') {
      const k = e.size = 1.3; hpK = 3.2; e.r = Math.round(e.r * 1.25); e.height *= k; e.hitZ *= k; e.mass *= 2.5; e.goreSize = (e.goreSize || 1) * 1.4; e.band = (e.band || 1) * 1.2;
      e.speed = (e.speed || 40) * 0.88; e.dmgK = 1.35; e.maxPoise = e.poise = 70;
      e.interruptible = () => false;                                                // (light blows don't stop it: only breaking its poise)
      e.onStrike = (G, P) => { if (!P.alive) return; const a = Math.atan2(P.y - e.y, P.x - e.x); P.vx = Math.cos(a) * 380; P.vy = Math.sin(a) * 380; Cam.shake(0.5); FX.puff(P.x, P.y, 6, 40, a + Math.PI, '#5a4a40'); };
    }
    if (mod === 'rotting') { hpK = 2.4; e.trailT = 0; }
    if (mod === 'warded') { hpK = 2; e.ward = { ally: null, t: 0.5 }; }
    e.hp = e.maxHp = Math.round(e.maxHp * hpK); e.ghost = e.hp;
    if (kind === 'bloater' && mod === 'huge') e.dmgK = 1.4;
    return e;
  },
  // a modifier for a kind of mob, from the floor's rng
  pick(kind, rng, allies) {
    const W = Object.assign({}, this.FOR[kind]); if (!allies) delete W.warded;
    let t = rng() * Object.values(W).reduce((s, v) => s + v, 0);
    for (const k in W) { t -= W[k]; if (t <= 0) return k; }
    return Object.keys(W)[0];
  },
  // how many on a floor at a depth (and the floor's roll)
  count(depth, u) { return depth < 2 ? 0 : Math.min(5, Math.floor(1 + (depth - 2) * 0.33 + u * 0.75)); },

  // ---------------------------------------------------------------- the look
  // the frame (col, row) of sheet S as this modifier paints it (ph: 0/1, the pulse of veins and sigils), scaled for a hulk.
  // Cached per sheet. Returns { cv, ax, ay }.
  frame(S, kind, mod, col, row, ph, k = 1) {
    const C = S._elite || (S._elite = {}), key = mod + '|' + col + '|' + row + '|' + ph + '|' + k;
    if (C[key]) return C[key];
    const fw = S.fw, fh = S.fh, src = S.frame(col, row), cv0 = makeCanvas(fw, fh), x0 = cv0.getContext('2d');
    x0.drawImage(src, 0, 0);
    const im = x0.getImageData(0, 0, fw, fh); this.paint(im.data, fw, fh, S, kind, mod, col, row, ph); x0.putImageData(im, 0, 0);
    let out = { cv: cv0, ax: S.ax, ay: S.ay };
    if (k !== 1) out = this.scale(cv0, fw, fh, S.ax, S.ay, k);
    this.rim(out.cv, this.MODS[mod].rim);
    return (C[key] = out);
  },
  // a hulk: the frame enlarged by k (nearest), its outline put back one pixel thick
  scale(cv0, fw, fh, ax, ay, k) {
    const W2 = Math.round(fw * k), H2 = Math.round(fh * k), s = cv0.getContext('2d').getImageData(0, 0, fw, fh).data;
    const cv = makeCanvas(W2, H2), x = cv.getContext('2d'), im = x.createImageData(W2, H2), o = im.data;
    // (sample each target pixel's source pixel, anchored so the feet stay put)
    for (let y = 0; y < H2; y++) for (let xx = 0; xx < W2; xx++) {
      const sx = Math.floor((xx + 0.5) / k), sy = Math.floor((y + 0.5) / k);
      if (sx < 0 || sy < 0 || sx >= fw || sy >= fh) continue;
      const i = (sy * fw + sx) * 4, j = (y * W2 + xx) * 4; o[j] = s[i]; o[j + 1] = s[i + 1]; o[j + 2] = s[i + 2]; o[j + 3] = s[i + 3];
    }
    // thin the doubled outline: an outline pixel (dark) with no transparent 4-neighbour becomes the body tone below/right of it
    const A = (xx, y) => xx < 0 || y < 0 || xx >= W2 || y >= H2 ? 0 : o[(y * W2 + xx) * 4 + 3];
    const dark = j => o[j] + o[j + 1] + o[j + 2] < 90;
    const fix = [];
    for (let y = 1; y < H2 - 1; y++) for (let xx = 1; xx < W2 - 1; xx++) {
      const j = (y * W2 + xx) * 4; if (o[j + 3] < 128 || !dark(j)) continue;
      if (A(xx - 1, y) < 128 || A(xx + 1, y) < 128 || A(xx, y - 1) < 128 || A(xx, y + 1) < 128) continue;
      // an inner neighbour that is outline-dark and itself on the rim: this is the doubled ring
      let rim = false; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const xx2 = xx + dx, y2 = y + dy, j2 = (y2 * W2 + xx2) * 4; if (dark(j2) && (A(xx2 - 1, y2) < 128 || A(xx2 + 1, y2) < 128 || A(xx2, y2 - 1) < 128 || A(xx2, y2 + 1) < 128)) rim = true; }
      if (!rim) continue;
      // take the colour of the nearest non-dark opaque pixel further in
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const j2 = ((y + dy * 2) * W2 + xx + dx * 2) * 4; if (j2 >= 0 && j2 < o.length && o[j2 + 3] > 128 && !dark(j2)) { fix.push([j, j2]); break; } }
    }
    for (const [j, j2] of fix) { o[j] = o[j2]; o[j + 1] = o[j2 + 1]; o[j + 2] = o[j2 + 2]; }
    x.putImageData(im, 0, 0);
    return { cv, ax: Math.round(ax * k), ay: Math.round(ay * k) };
  },
  // paint the modifier onto one frame's pixels (RGBA, fw x fh)
  paint(d, fw, fh, S, kind, mod, col, row, ph) {
    const op = (x, y) => x >= 0 && y >= 0 && x < fw && y < fh && d[(y * fw + x) * 4 + 3] > 100;
    const parts = S.headR ? S.parts(col, row) : null;
    const eye = i => d[i] > 170 && d[i + 1] < 160 && d[i + 2] < 90;
    // where paint may go: inside the body (all four neighbours body: the outline is kept), not on a horn or an eye
    const inner = (x, y) => { if (!op(x, y) || !op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1) || !op(x, y + 1)) return false; const i = y * fw + x; if (parts && parts[i] === 3) return false; return !eye(i * 4); };
    const set = (x, y, hex) => { if (x < 0 || y < 0 || x >= fw || y >= fh) return; const i = (y * fw + x) * 4, n = parseInt(hex.slice(1), 16); d[i] = n >> 16; d[i + 1] = (n >> 8) & 255; d[i + 2] = n & 255; d[i + 3] = 255; };
    // the reference point the paint is laid out from: the head (demon, gullet) or the top of the mass (bloater)
    let x0 = fw, y0 = fh, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) if (op(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++; }
    if (!n) return;
    const ref = this.ref(S, col, row), ref0 = this.ref(S, 0, row), dx = ref[0] - ref0[0], dy = ref[1] - ref0[1];
    const cx = ref[0], cy = ref[1];
    const fx = [0, 1, 1, 1, 0, -1, -1, -1][row], back = row >= 3 && row <= 5, side = row === 2 || row === 6;
    const rng = (() => { let s = 1234567 + row * 7919 + (kind.length * 131) + mod.length * 17; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    // the demon's anatomy on this frame: its idle frame's, measured by hand, moved with the frame
    let lay = null;
    if (kind === 'demon') { const L = this.demonLay(row); lay = { p: L.p.map(q => [q[0] + dx, q[1] + dy, q[2], q[3]]), c: [L.c[0] + dx, L.c[1] + dy, L.c[2] + dx, L.c[3] + dy], ridge: L.ridge === undefined ? undefined : L.ridge + dx, b: [L.b[0] + dx, L.b[1] + dy, L.b[2] + dx, L.b[3] + dy] }; }
    const B = { op, inner, set, x0, y0, x1, y1, cx, cy, fx, back, side, rng, fw, fh, d, row, ph, lay };
    this.art[mod] && this.art[mod].call(this, B, kind);
  },
  // a frame's reference: the mean x of its top 20 rows of pixels, and its topmost pixel (cached)
  ref(S, col, row) {
    const C = S._eref || (S._eref = {}), k = col + ',' + row; if (C[k]) return C[k];
    const fw = S.fw, fh = S.fh, d = S.frame(col, row).getContext('2d').getImageData(0, 0, fw, fh).data;
    let top = -1; for (let i = 0; i < fw * fh && top < 0; i++) if (d[i * 4 + 3] > 100) top = (i / fw) | 0;
    let sx = 0, n = 0; for (let y = Math.max(0, top); y < Math.min(fh, top + 20); y++) for (let x = 0; x < fw; x++) if (d[(y * fw + x) * 4 + 3] > 100) { sx += x; n++; }
    return (C[k] = [n ? Math.round(sx / n) : S.ax, Math.max(0, top)]);
  },
  // the demon's idle frame, facing by facing: pauldrons [x, y, rx, ry], the chest (or back) [x0, y0, x1, y1], its ridge, the brow band
  demonLay(row) {
    const T = {
      0: { p: [[24, 35, 4, 3], [41, 35, 4, 3]], c: [27, 39, 37, 46], ridge: 32, b: [27, 28, 37, 29] },
      1: { p: [[29, 35, 4, 3], [44, 36, 3, 3]], c: [31, 38, 39, 45], ridge: 35, b: [33, 27, 42, 28] },
      2: { p: [[35, 32, 4, 3]], c: [32, 36, 38, 43], b: [38, 23, 46, 24] },
      3: { p: [[27, 28, 4, 3], [38, 27, 3, 2.5]], c: [28, 32, 37, 41], b: [27, 21, 35, 22] },
      4: { p: [[24, 30, 4, 3], [40, 30, 4, 3]], c: [26, 33, 37, 42], b: [24, 22, 34, 23] },
    };
    if (T[row]) return T[row];
    const src = { 5: [3, 65], 6: [2, 64], 7: [1, 63] }[row], L = T[src[0]], m = x => src[1] - x;
    return { p: L.p.map(q => [m(q[0]), q[1], q[2], q[3]]), c: [m(L.c[2]), L.c[1], m(L.c[0]), L.c[3]], ridge: L.ridge === undefined ? undefined : m(L.ridge), b: [m(L.b[2]), L.b[1], m(L.b[0]), L.b[3]] };
  },
  // shaded iron over a set of regions (each a Set of pixel keys y*fw+x): lit top and left, dark bottom and right, a highlight
  // at the top-left, a dark seam where a plate meets the body under it, and rivets
  iron(B, regs) {
    const I = this.IRON, { fw, set, inner } = B;
    for (const R of regs) {
      const has = (x, y) => R.px.has(y * fw + x);
      let hi = null;
      for (const p of R.px) {
        const x = p % fw, y = (p / fw) | 0;
        const up = has(x, y - 1), dn = has(x, y + 1), lf = has(x - 1, y), rt = has(x + 1, y);
        let c = I.m;
        if (!dn) c = I.d; else if (!up) c = I.l; else if (!lf) c = I.l; else if (!rt) c = I.d;
        if (R.ridge !== undefined && x === R.ridge && up && dn) c = I.l;
        set(x, y, c);
        if (!up && !lf && (!hi || y < hi[1] || (y === hi[1] && x < hi[0]))) hi = [x, y];
        for (const [ox, oy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (!has(x + ox, y + oy) && inner(x + ox, y + oy) && !regs.some(Q => Q.px.has((y + oy) * fw + x + ox))) set(x + ox, y + oy, I.ink);   // the seam round it
      }
      if (hi) set(hi[0], hi[1], I.hi);
      for (const [x, y] of R.rivets || []) if (has(x, y)) { set(x, y, I.rv); if (has(x + 1, y + 1)) set(x + 1, y + 1, I.d); }
    }
  },
  // a region from a shape test, clipped to where paint may go
  region(B, test, extra = {}) {
    const px = new Set();
    for (let y = Math.max(1, B.y0); y <= B.y1; y++) for (let x = Math.max(1, B.x0); x <= B.x1; x++) if (test(x, y) && B.inner(x, y)) px.add(y * B.fw + x);
    return Object.assign({ px }, extra);
  },
  ell: (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
  rect: (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
  // a vein, a seam: a walk of single pixels from (x, y) on (each step one of the three ways nearest dir), painted where allowed
  walk(B, x, y, dir, len, f) {
    for (let k = 0; k < len; k++) {
      f(x, y, k);
      const a = dir + (B.rng() - 0.5) * 1.6; x += Math.round(Math.cos(a)); y += Math.round(Math.sin(a));
      dir += (B.rng() - 0.5) * 0.5;
    }
  },
  art: {
    armoured(B, kind) {
      const { cx, cy, fx, lay } = B, R = [], E = Elite;
      if (kind === 'demon') {
        for (const [x, y, rx, ry] of lay.p) R.push(E.region(B, E.ell(x, y, rx + 0.4, ry + 0.4), { rivets: rx >= 4 ? [[x - 1, y - 1]] : [] }));
        const [a, b, c, d] = lay.c;
        R.push(E.region(B, (x, y) => x >= a && x <= c && y >= b && y <= d && !(y === d && (x === a || x === c)), { ridge: lay.ridge, rivets: B.back ? [[a + 1, b + 1], [c - 1, b + 1]] : [[a + 1, b + 1], [c - 1, b + 1]] }));
        const [e, f, g, h] = lay.b; R.push(E.region(B, E.rect(e, f, g, h), { rivets: [[Math.round((e + g) / 2), f]] }));
      } else if (kind === 'gullet') {
        // a riveted iron cap over the dome, in two halves either side of a raised seam
        const top = B.y0, sx = cx + fx * 3;
        const rim = x => top + 9 + Math.round(((x - cx) / 14) ** 2 * 2);           // (its lower edge curves down round the dome)
        R.push(E.region(B, (x, y) => y >= top && y <= rim(x) && x < sx, { rivets: [[sx - 5, top + 4], [sx - 11, top + 7]] }));
        R.push(E.region(B, (x, y) => y >= top && y <= rim(x) && x > sx, { rivets: [[sx + 4, top + 4], [sx + 10, top + 7]] }));
      } else {
        // iron hoops round the swollen body, like a barrel's
        const h = B.y1 - B.y0;
        // (each hoop bows down toward the sides: it goes round the belly, seen from a little above)
        const hw = Math.max(8, (B.x1 - B.x0) / 2), bow = x => Math.round(((x - cx) / hw) ** 2 * 3);
        for (const v of [0.3, 0.56]) { const yy = Math.round(B.y0 + h * v); R.push(E.region(B, (x, y) => y >= yy + bow(x) && y <= yy + 2 + bow(x), { rivets: [[cx - 6, yy + 1 + bow(cx - 6)], [cx, yy + 1], [cx + 6, yy + 1 + bow(cx + 6)]] })); }
      }
      E.iron(B, R);
    },
    frenzied(B, kind) {
      const { cx, cy, fx, set, inner, ph, d, lay } = B, E = Elite;
      const hot = ph ? '#ff7a2c' : '#e2501e', main = ph ? '#c42a16' : '#a41e12', core = ph ? '#ffe7a0' : '#ffb04a', deep = '#3a0808';
      let starts;
      if (kind === 'demon') {
        const [a, b, c, dd] = lay.c, mx = Math.round((a + c) / 2), my = Math.round((b + dd) / 2);
        starts = [[mx, b, Math.PI / 2, 12], [mx, my, 2.3, 10], [mx, my, 0.8, 10], ...lay.p.map(q => [q[0], q[1], q[0] < mx ? 2.0 : 1.1, 14]), [mx, dd, 1.9, 9], [mx, dd, 1.2, 9], [Math.round((lay.b[0] + lay.b[2]) / 2), lay.b[1] + 2, Math.PI / 2, 4]];
      } else if (kind === 'gullet') starts = [[cx, B.y0 + 2, 0.15, 12], [cx, B.y0 + 2, 3.0, 12], [cx - 5, B.y0 + 5, 1.9, 9], [cx + 5, B.y0 + 5, 1.2, 9], [cx, B.y0 + 4, 1.6, 6]];
      else starts = [[cx, B.y0 + 8, 1.6, 18], [cx - 7, B.y0 + 12, 2.2, 14], [cx + 7, B.y0 + 12, 0.9, 14], [cx - 2, B.y0 + 22, 2.6, 12], [cx + 2, B.y0 + 22, 0.5, 12]];
      // the eyes go white-hot (only up at the head: the old ember cracks of its hide stay as they are)
      const eyeY = kind === 'demon' ? Math.max(lay.b[1], lay.b[3]) + 8 : kind === 'gullet' ? B.y0 + 10 : -1;
      for (let y = 0; y <= eyeY; y++) for (let x = 0; x < B.fw; x++) { const i = (y * B.fw + x) * 4; if (d[i + 3] > 100 && d[i] > 170 && d[i + 1] < 160 && d[i + 2] < 90) { d[i] = 255; d[i + 1] = ph ? 246 : 222; d[i + 2] = ph ? 196 : 140; } }
      // veins: dark-red channels with a burning thread down them, branching; the brightest where they start
      const paint = (x, y, k) => { if (!inner(x, y)) return; set(x, y, k < 2 ? core : (k + x + y) % 4 === 0 ? hot : main); if (inner(x + 1, y + 1) && d[((y + 1) * B.fw + x + 1) * 4] < 120) set(x + 1, y + 1, deep); };
      for (const [x, y, a, L] of starts) {
        let bx = x, by = y;
        E.walk(B, x, y, a, L, (px, py, k) => { paint(px, py, k); if (k === Math.floor(L / 2)) { bx = px; by = py; } });
        E.walk(B, bx, by, a + (B.rng() < 0.5 ? 0.9 : -0.9), Math.floor(L / 2), (px, py, k) => paint(px, py, k + 3));
      }
    },
    huge() {},
    rotting(B, kind) {
      const { cx, set, inner, rng, lay } = B;
      let spots;
      if (kind === 'demon') { const [a, b, c, d] = lay.c; spots = [[a + 2, b + 2], [c - 1, d - 1], ...lay.p.slice(0, 1).map(q => [q[0], q[1]]), [Math.round((a + c) / 2) + 1, d + 7], [lay.b[2] - 2, lay.b[1] + 2]]; }
      else if (kind === 'gullet') spots = [[cx - 7, B.y0 + 4], [cx + 6, B.y0 + 6], [cx - 1, B.y0 + 10]];
      else spots = [[cx - 7, B.y0 + 10], [cx + 6, B.y0 + 16], [cx - 3, B.y0 + 25], [cx + 8, B.y0 + 29]];
      spots.forEach(([px, py], i) => {
        // a lesion: a ragged patch of sick olive flesh (lit along its top, dark along its bottom), a fleck of pus, and the black
        // stuff seeping out under it in a thread or two
        const P = new Set(); let x = px, y = py;
        for (let k = 0; k < (i === 0 ? 14 : 9); k++) { if (inner(x, y)) P.add(y * B.fw + x); if (inner(x + 1, y)) P.add(y * B.fw + x + 1); const a = rng() * TAU; x = clamp(x + Math.round(Math.cos(a)), px - 3, px + 3); y = clamp(y + Math.round(Math.sin(a) * 0.7), py - 2, py + 2); }
        let low = null;
        for (const q of P) {
          const qx = q % B.fw, qy = (q / B.fw) | 0, up = P.has(q - B.fw), dn = P.has(q + B.fw);
          set(qx, qy, !up ? '#9a9446' : !dn ? '#2a2c12' : '#625e2c');
          if (!low || qy > low[1]) low = [qx, qy];
        }
        const pk = [...P][Math.floor(rng() * P.size)]; if (pk !== undefined && P.has(pk + B.fw)) set(pk % B.fw, (pk / B.fw) | 0, '#d8bc5c');
        if (low) { const L = 2 + Math.floor(rng() * 4); for (let k = 1; k <= L; k++) if (inner(low[0], low[1] + k)) set(low[0], low[1] + k, k === 1 ? '#3a3830' : '#070505'); }
      });
    },
    warded(B, kind) {
      const { cx, set, inner, ph, lay } = B;
      // a sigil burned pale violet on the chest (on the back, between the shoulders): a ring and a stroke through it
      let gx, gy;
      if (kind === 'demon') { const [a, b, c, d] = lay.c; gx = Math.round((a + c) / 2); gy = b + 3; }
      else if (kind === 'gullet') { gx = cx; gy = B.y0 + 5; } else { gx = cx; gy = B.y0 + 16; }
      const lit = ph ? '#f4ecff' : '#c8b4f8', mid = ph ? '#a888f0' : '#7c62c8', dk = '#1c1430';
      const G = ['.###.', '##.##', '#.#.#', '##.##', '.###.'];
      for (let j = -1; j < 6; j++) for (let i = -1; i < 6; i++) {
        const x = gx - 2 + i, y = gy - 2 + j; if (!inner(x, y)) continue;
        const v = j >= 0 && j < 5 && i >= 0 && i < 5 ? G[j][i] : '.';
        if (v === '#') set(x, y, i === 2 || j === 2 ? lit : mid); else set(x, y, dk);
      }
      // a band of chain over one shoulder and down across the body
      if (kind === 'demon' && lay.p.length) {
        const [px, py] = lay.p[0], [a, b, c, d] = lay.c, tx = px < (a + c) / 2 ? c + 1 : a - 1, n = Math.max(4, d + 2 - py);
        for (let k = 0; k <= n; k++) { const x = Math.round(px + (tx - px) * k / n), y = py + k; if (inner(x, y) && (Math.abs(x - gx) > 3 || Math.abs(y - gy) > 3)) set(x, y, k % 2 ? '#a49cb4' : '#4a4458'); }
      }
    },
  },
  // the outline in the modifier's colour: the sprite's own 1 px outline recoloured toward it (dark, so it reads, not glows)
  rim(cv, col) {
    if (!col) return cv;
    const w = cv.width, h = cv.height, x = cv.getContext('2d'), im = x.getImageData(0, 0, w, h), d = im.data, n = parseInt(col.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const A = (xx, y) => xx < 0 || y < 0 || xx >= w || y >= h ? 0 : d[(y * w + xx) * 4 + 3];
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
      const i = (y * w + xx) * 4; if (d[i + 3] < 128 || d[i] + d[i + 1] + d[i + 2] > 120) continue;
      if (A(xx - 1, y) < 128 || A(xx + 1, y) < 128 || A(xx, y - 1) < 128 || A(xx, y + 1) < 128) { d[i] = r; d[i + 1] = g; d[i + 2] = b; }
    }
    x.putImageData(im, 0, 0); return cv;
  },
};

// ---------------------------------------------------------------- drawing, living, getting hit
Object.assign(Elite, {
  // the whole sprite through the modifier's frames (javelins stuck in it, the hit flash, the hulk's scale, the tilt)
  draw(e, c, o) {
    const S = e.P.sheet, kind = this.kindOf(e), k = e.size || 1, ph = (e.mod === 'frenzied' ? (Game.time * 3.2 + (e.walkDist || 0) * 0.01) % 2 < 1 : Math.sin(Game.time * 3) > 0) ? 1 : 0;
    const F = this.frame(S, kind, e.mod, e.col, e.row, e.mod === 'frenzied' || e.mod === 'warded' ? ph : 0, k);
    let x = e.x; if (e.jitter > 0) x += Game.frame % 2 ? 1 : -1;
    const y = e.y - e.z, rot = o && o.rot !== undefined ? o.rot : e.tilt, img = o && o.tint ? this.tinted(F, o.tint) : F.cv;
    e.drawStuck(c, false);
    const put = (im, a) => {
      if (a !== undefined) c.globalAlpha = a;
      if (rot) { c.save(); c.translate(Math.round(x), Math.round(y)); c.rotate(rot); c.drawImage(im, -F.ax, -F.ay); c.restore(); }
      else c.drawImage(im, Math.round(x) - F.ax, Math.round(y) - F.ay);
      if (a !== undefined) c.globalAlpha = 1;
    };
    put(img, o && o.alpha);
    e.drawStuck(c, true);
    if (e.flashF > 0 && !(o && o.tint)) put(this.tinted(F, e.wardF > 0 ? '#c8b0ff' : '#fff8f0'), e.flashF >= 3 ? 0.9 : 0.45);
  },
  tinted(F, col) {
    const T = F.t || (F.t = {});
    if (!T[col]) { const cv = makeCanvas(F.cv.width, F.cv.height), x = cv.getContext('2d'); x.drawImage(F.cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, cv.width, cv.height); T[col] = cv; }
    return T[col];
  },
  // once a step, before its own update
  pre(e, G, dt) {
    const P = G.player;
    if (Game.hud && !Game.hud._brute && BruteHUD.wrap) BruteHUD.wrap();
    if (!e.engaged && !e.dummy && !e.asleep && !e.hidden && P.alive && Math.hypot(P.x - e.x, P.y - e.y) < 220) e.engaged = true;
    e.hitT = (e.hitT || 0) + dt; e.wardF = Math.max(0, (e.wardF || 0) - dt);
    e.ghost = e.ghost > e.hp && e.hitT > 0.5 ? Math.max(e.hp, e.ghost - e.maxHp * dt * 0.5) : Math.max(e.ghost || e.hp, e.hp);
    const hp = e.headPoint ? e.headPoint() : null, k = e.size || 1;
    if (e.mod === 'frenzied' && !e.hidden && (e.frT = (e.frT || 0) - dt) <= 0) { e.frT = rr(0.08, 0.25); FX.ember(e.x + rr(-6, 6) * k, e.y - e.z - rr(6, 26) * k, 1, rr(14, 30), rnd() < 0.3 ? '#ffd080' : '#ff6a2a'); }
    if (e.mod === 'armoured' && e.plates && !e.plates.broken && e.state === 'attack' && rnd() < dt * 4 && hp) FX.spark(hp.x, hp.y + 8, -Math.PI / 2, 1, 50, '#d8d0c0');
    if (e.mod === 'rotting' && !e.hidden && !e.dead) {
      if (typeof Bile !== 'undefined') Bile.attach(G);
      // drips, and where it walks the bile it leaves (only awake and moving: a sleeper doesn't flood its room)
      if (rnd() < dt * 3 && typeof Bile !== 'undefined') Bile.drop(e.x + rr(-4, 4) * k, e.y, rr(8, 18) * k, rr(-8, 8), rr(-4, 6), 0, 0.12, 1, true);
      const sp = Math.hypot(e.vx, e.vy);
      if (!e.asleep && sp > 10 && typeof Bile !== 'undefined' && (e.trailT -= dt) <= 0) { e.trailT = 0.22; Bile.drop(e.x + rr(-2, 2), e.y + rr(-1, 1), 2, e.vx * 0.1, e.vy * 0.1, 8, 0.45 * k, 0.8, true); }
    }
    if (e.mod === 'warded') this.bind(e, G, dt);
  },
  post(e, G, dt) {
    // frenzied: straight into a second strike (a short beat, then the tell again), sometimes a third
    if (e.mod === 'frenzied' && e instanceof Demon) {
      if (e.state === 'attack' && e.t < 0.05 && !e.comboing) { e.combo = rnd() < 0.35 ? 2 : 1; e.comboing = true; }
      if (e.state === 'recover' && e.t > 0.08 && e.combo > 0 && G.player.alive) {
        const P = G.player, d = Math.hypot(P.x - e.x, P.y - e.y);
        if (d < 58) { e.combo--; e.state = 'attack'; e.t = 0; e.lock = Math.atan2(P.y - e.y, P.x - e.x); e.lunged = false; e.hitDone = false; e.fxPh = undefined; e.rake = null; Audio2.play('growl', 1.45, { x: e.x, y: e.y }); }
        else e.combo = 0;
      }
      if (e.state !== 'attack' && e.state !== 'recover') e.comboing = false;
    }
  },
  // warded: bound to the nearest of its fellows in reach (not another elite); unbound a moment after that one dies
  bind(e, G, dt) {
    const W = e.ward, a = W.ally;
    if (a && (a.dead || a.hidden || Math.hypot(a.x - e.x, a.y - e.y) > 230)) { if (a.dead) { FX.ring(e.x, e.y - 14, 2, 22, 0.35, '#b8a2f0'); Audio2.play('glint', 0.6, { x: e.x, y: e.y }); } W.ally = null; W.t = 3; }
    if (W.ally || (W.t -= dt) > 0) return;
    W.t = 0.5;
    let best = null, bd = 170;
    for (const o of G.enemies) {
      if (o === e || o.dead || o.hidden || o.elite || o.boss || o.tentacleEnd || o.untargetable || o.mass >= 50) continue;
      if (o.room !== e.room && e.room) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < bd && AI.clear(G.arena, e.x, e.y - 8, o.x, o.y - 8)) { bd = d; best = o; }
    }
    if (best) { W.ally = best; best.wardOf = e; FX.ring(best.x, best.y - 12, 2, 16, 0.3, '#b8a2f0'); }
  },
  // a blow on it: returns the blow as it lands (armour), or null if it doesn't (the ward put it on the bound one)
  hurt(e, G, A, cut, away) {
    const hp = e.headPoint ? e.headPoint() : null, k = e.size || 1, cx = e.x, cyy = e.y - e.z - (hp ? Math.max(4, e.y - e.z - hp.y - 6) : 14 * k);
    e.engaged = true; e.hitT = 0;
    if (e.mod === 'warded' && e.ward && e.ward.ally && !e.ward.ally.dead && !A.ward) {
      const o = e.ward.ally;
      e.flashF = 3; e.wardF = 0.15; e.jitter = 1;
      FX.ring(cx, cyy, 2, 18, 0.25, '#c8b0ff'); FX.spark(cx, cyy, away + Math.PI, 6, 150, '#d8c8ff'); Light.flash(cx, cyy, 30, '170,140,255', 0.12);
      Audio2.play('glint', 0.8, { x: cx, y: cyy });
      Elite.links.push({ a: e, b: o, t: 0 });
      G.hitEnemy(null, o, Object.assign({}, A, { ward: true, kb: (A.kb || 120) * 0.5 }), cut, away);
      return null;
    }
    if (e.mod === 'armoured' && e.plates && !e.plates.broken) {
      const pierce = A.weapon === 'spear' || A.death === 'impale', big = !!(A.heavy || A.finisher || A.charged), crush = A.death === 'crush';
      const chip = pierce ? 2 : Math.max(1, A.dmg / 9) + (crush ? 1.5 : 0) + (big ? 1 : 0);
      e.plates.hp -= chip;
      FX.spark(cx, cyy, away + Math.PI + rr(-0.5, 0.5), big ? 12 : 8, big ? 240 : 190, '#fff0c8'); FX.spark(cx, cyy, away + Math.PI, 4, 140, '#ffb050');
      FX.glint(cx, cyy, big ? 7 : 5, 0.16, 'steel'); Light.flash(cx, cyy, 30, '255,230,190', 0.1);
      Audio2.play('clang', big ? 0.8 : 1.0, { x: cx, y: cyy });
      if (e.plates.hp <= 0) this.shed(e, G, away);
      else if (!pierce) return Object.assign({}, A, { dmg: Math.max(1, Math.round(A.dmg * 0.35)), kb: (A.kb || 120) * 0.6 });
    }
    return A;
  },
  // the plates burst off: pieces of iron fly and ring on the floor, and it reels
  shed(e, G, away) {
    e.plates.broken = true; e.plates.hp = 0;
    const k = e.size || 1, y = e.y - e.z - 16 * k;
    for (let i = 0; i < 4; i++) G.hazards.push(new EliteScrap(e.x + rr(-5, 5), e.y, 14 * k + rr(-4, 6), away + rr(-1.2, 1.2)));
    FX.spark(e.x, y, away, 16, 260, '#fff0c8'); FX.ring(e.x, y, 3, 26, 0.3, '#e8e0d0'); Light.flash(e.x, y, 50, '255,230,190', 0.2);
    Cam.shake(0.35); G.hitstop = Math.max(G.hitstop, 5); Audio2.play('clang', 0.65, { x: e.x, y: e.y }); Audio2.play('gateHit', 1.6, { x: e.x, y: e.y });
    if (e.stagger && e.state !== 'pop' && e.state !== 'swell') e.stagger(0.5);
  },
  // a rotting one bursts: a gout of the black stuff all round where it fell
  burst(e, G) {
    if (typeof Bile === 'undefined') return; const k = e.size || 1;
    for (let i = 0; i < 30 * k; i++) { const a = rr(0, TAU), s = rr(20, 90) * k; Bile.drop(e.x, e.y, rr(6, 16) * k, Math.cos(a) * s, Math.sin(a) * s * 0.8, rr(30, 120), rr(0.3, 0.9)); }
    Audio2.play('splat', 0.6, { x: e.x, y: e.y });
  },
  links: [],
  // drawn over the world: the chain of light from a warded one to its bound fellow, and the flare along it when it takes a blow
  overlay: {
    y: 1e9 - 1,
    update() { return true; },
    draw(c) {
      const G = Game, t = G.time;
      for (const e of G.enemies) {
        if (e.mod !== 'warded' || e.dead || e.hidden || !e.ward || !e.ward.ally) continue;
        const o = e.ward.ally, k = e.size || 1, ax = e.x, ay = e.y - e.z - 15 * k, bx = o.x, by = o.y - o.z - 13, L = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.round(L / 3));
        const sag = Math.min(14, L * 0.12);
        for (let i = 1; i < n; i++) {
          const u = i / n, x = Math.round(lerp(ax, bx, u)), y = Math.round(lerp(ay, by, u) + Math.sin(u * Math.PI) * sag + Math.sin(t * 2 + u * 6) * 1.2);
          const lit = ((i + Math.floor(t * 8)) % 6) === 0;
          c.fillStyle = lit ? '#e8dcff' : i % 2 ? '#9a84d8' : '#5a4890'; c.fillRect(x, y, 1, 1);
          if (i % 2 === 0) { c.fillStyle = '#2a2040'; c.fillRect(x, y + 1, 1, 1); }
        }
        // the bound one's mark: a small pale ring over its head
        const hy = Math.round(o.y - o.z - (o.height || 30) - 4), hx = Math.round(o.x);
        c.fillStyle = Math.sin(t * 4) > 0 ? '#d8c8ff' : '#9a84d8'; c.fillRect(hx - 1, hy - 2, 3, 1); c.fillRect(hx - 1, hy + 2, 3, 1); c.fillRect(hx - 2, hy - 1, 1, 3); c.fillRect(hx + 2, hy - 1, 1, 3);
      }
      // a blow passing down the chain
      for (const l of Elite.links) {
        l.t += 1 / 60; const u = clamp(l.t / 0.18, 0, 1), a = l.a, b = l.b, k = a.size || 1;
        const x = Math.round(lerp(a.x, b.x, u)), y = Math.round(lerp(a.y - a.z - 15 * k, b.y - b.z - 13, u));
        c.fillStyle = '#ffffff'; c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3);
      }
      Elite.links = Elite.links.filter(l => l.t < 0.18);
    },
  },
});

// a piece of iron off an armoured elite: it flies, tumbles, rings on the floor and lies there a while
class EliteScrap {
  constructor(x, y, z, a) { this.x = x; this.y = y; this.z = z; const s = rr(50, 110); this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s * 0.7; this.vz = rr(60, 130); this.t = 0; this.rot = rr(0, 4) | 0; this.w = rnd() < 0.5 ? 4 : 3; this.h = rnd() < 0.5 ? 3 : 2; this.rest = false; }
  update(dt, G) {
    this.t += dt;
    if (!this.rest) {
      this.vz -= 500 * dt; this.z += this.vz * dt; const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      if (!G.arena.solid(nx, ny)) { this.x = nx; this.y = ny; } else { this.vx *= -0.4; this.vy *= -0.4; }
      if (this.z <= 0) { this.z = 0; if (Math.abs(this.vz) > 50) { this.vz = -this.vz * 0.35; this.vx *= 0.6; this.vy *= 0.6; this.rot = (this.rot + 1) % 4; if (this.t < 1.2) Audio2.play('clang', rr(1.5, 1.9), { x: this.x, y: this.y, vol: 0.3 }); } else { this.vz = 0; this.rest = true; } }
    }
    return this.t < TUNE.bodyLife;
  }
  get ground() { return this.rest; }
  draw(c) {
    const I = Elite.IRON, x = Math.round(this.x), y = Math.round(this.y - this.z), w = this.rot % 2 ? this.h : this.w, h = this.rot % 2 ? this.w : this.h, f = clamp(1 - (this.t - TUNE.bodyLife + 1.5) / 1.5, 0, 1);
    if (f < 1) c.globalAlpha = f;
    if (this.z > 1) { c.fillStyle = 'rgba(8,6,10,0.3)'; c.fillRect(Math.round(this.x) - 1, Math.round(this.y), w, 1); }
    c.fillStyle = I.ink; c.fillRect(x - 1, y - 1, w + 2, h + 2);
    c.fillStyle = I.m; c.fillRect(x, y, w, h); c.fillStyle = I.l; c.fillRect(x, y, w, 1); c.fillStyle = I.d; c.fillRect(x, y + h - 1, w, 1);
    c.fillStyle = I.rv; c.fillRect(x + (w > 2 ? 1 : 0), y + (h > 2 ? 1 : 0), 1, 1);
    c.globalAlpha = 1;
  }
}

{
  // drawn through the modifier
  const ds = Enemy.prototype.drawSprite;
  Enemy.prototype.drawSprite = function (c, o) { if (this.mod && Elite.kindOf(this)) return Elite.draw(this, c, o || {}); return ds.call(this, c, o); };
  // a hulk's shadow is a hulk's
  for (const C of [Enemy, Bloater, typeof Gullet !== 'undefined' ? Gullet : null]) {
    if (!C || !Object.prototype.hasOwnProperty.call(C.prototype, 'drawShadow')) continue;
    const sh = C.prototype.drawShadow;
    C.prototype.drawShadow = function (c) {
      if (!(this.size > 1)) return sh.call(this, c);
      const x = Math.round(this.x), y = Math.round(this.y); c.save(); c.translate(x, y); c.scale(this.size, this.size); c.translate(-x, -y); sh.call(this, c); c.restore();
    };
  }
  // its update, with the modifier's before and after (a frenzied one lives a little faster)
  for (const C of [Demon, Bloater, typeof Gullet !== 'undefined' ? Gullet : null]) {
    if (!C) continue;
    const up = C.prototype.update;
    C.prototype.update = function (dt, G) {
      if (!this.mod) return up.call(this, dt, G);
      Elite.pre(this, G, dt);
      const r = up.call(this, dt * (this.tempo && !this.asleep ? this.tempo : 1), G);
      Elite.post(this, G, dt);
      return r;
    };
  }
  // its hurt: the ward and the plates first
  for (const C of [Enemy, Bloater]) {
    const h = C.prototype.hurt;
    C.prototype.hurt = function (G, A, cut, away) {
      if (this.mod && !this.dead && Elite.kindOf(this)) { const A2 = Elite.hurt(this, G, A, cut, away); if (!A2) return false; A = A2; }
      return h.call(this, G, A, cut, away);
    };
  }
  // dying: the rotting one bursts
  for (const C of [Enemy, typeof Gullet !== 'undefined' ? Gullet : null]) {
    if (!C || !Object.prototype.hasOwnProperty.call(C.prototype, 'die')) continue;
    const di = C.prototype.die;
    C.prototype.die = function (G, A, cut, away) {
      if (this.mod === 'rotting') Elite.burst(this, G);
      if (this.size > 1 && Elite.kindOf(this)) {
        // (cut up from the hulk's own frame, at its size)
        const F = Elite.frame(this.P.sheet, Elite.kindOf(this), this.mod, this.col, this.row, 0, this.size);
        if (this instanceof Demon) FX.ember(this.x, this.y - this.z - 24, 12, 40);
        if (this instanceof Gullet) { const m = this.mouthAt(); for (let k = 0; k < 30; k++) { const a = rr(0, TAU), s = rr(10, 80); Bile.drop(m.x, m.y, m.z, Math.cos(a) * s, Math.sin(a) * s * 0.8, rr(20, 120), rr(0.3, 1.1)); } }
        Gore.kill(G, this, F.cv, F.ax, F.ay, A, cut, away, { size: this.goreSize || 1, band: this.band || 1, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
        return;
      }
      if (this.mod && Elite.kindOf(this) && !(this instanceof Bloater)) {
        const F = Elite.frame(this.P.sheet, Elite.kindOf(this), this.mod, this.col, this.row, 0, 1);
        if (this instanceof Demon) FX.ember(this.x, this.y - this.z - 18, 9, 34);
        if (this instanceof Gullet) { const m = this.mouthAt(); for (let k = 0; k < 26; k++) { const a = rr(0, TAU), s = rr(10, 70); Bile.drop(m.x, m.y, m.z, Math.cos(a) * s, Math.sin(a) * s * 0.8, rr(20, 120), rr(0.3, 1.1)); } }
        Gore.kill(G, this, F.cv, F.ax, F.ay, A, cut, away, { size: this.goreSize || 1, band: this.band || 1, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
        return;
      }
      return di.call(this, G, A, cut, away);
    };
  }
  // a bloater pops: a rotting one spills, a hulk's blast is bigger (enemy.js reads size)
  { const pop = Bloater.prototype.pop; Bloater.prototype.pop = function (G) { if (this.mod === 'rotting' && !this.burst) { this.burst = true; Elite.burst(this, G); } return pop.call(this, G); }; }
  // a hulking gullet spits from its own (bigger) mouth
  if (typeof Gullet !== 'undefined') {
    const mo = Gullet.prototype.mouthAt;
    Gullet.prototype.mouthAt = function () { const m = mo.call(this), k = this.size || 1; if (k !== 1) { m.x = this.x + (m.x - this.x) * k; m.y = this.y + (m.y - this.y) * k; m.z *= k; } return m; };
    // a frenzied one heaves sooner
    const sh = Gullet.prototype.startHeave;
    Gullet.prototype.startHeave = function (G) { const r = sh.call(this, G); if (this.mod === 'frenzied' && this.state === 'heave') this.heaveT = 0.7; return r; };
  }
  // the head of a hulk is where the hulk's is
  const hp0 = Enemy.prototype.headPoint;
  Enemy.prototype.headPoint = function () { const p = hp0.call(this); if (p && this.size > 1) { const y0 = this.y - this.z; p.x = this.x + (p.x - this.x) * this.size; p.y = y0 + (p.y - y0) * this.size; } return p; };
  // the chain overlay rides in the hazards
  const upd = Game.update;
  Game.update = function (dt) { if (this.hazards && this.enemies && this.enemies.some(e => e.mod === 'warded') && !this.hazards.includes(Elite.overlay)) this.hazards.push(Elite.overlay); return upd.call(this, dt); };
  // lab key G: a random elite near him (and a demon with it)
  const keys0 = Game.sandboxKeys;
  Game.sandboxKeys = function () {
    const r = keys0.apply(this, arguments);
    if (this.lab && Input.pressed.has('KeyG')) {
      const kinds = ['demon', 'demon', 'gullet', 'bloater'], kind = kinds[Math.floor(rnd() * kinds.length)];
      this.spawnAround((x, y) => { const e = kind === 'bloater' ? new Bloater(x, y) : kind === 'gullet' ? new Gullet(x, y, { hp: 40 }) : new Demon(x, y, { hp: 46 }); Elite.apply(e, Elite.pick(kind, rnd, true), 4); e.engaged = true; return e; }, 1, 100, 150);
      if (kind !== 'bloater') this.spawnAround((x, y) => new Demon(x, y), 1, 90, 130);
    }
    return r;
  };
}

// ------------------------------------------------------------------ who is an elite on a floor (planned with the floor, so the same
// seed always gives the same ones, and Gen.census can count them)
// THE FORSWORN: one for certain on the second or third floor of a run (which, by the run's seed), in a room off the main way or
// guarding the key or the gate; then about one a floor from the third or fourth, more deeper (two by the eighth, up to three);
// one to a room (two in a big room from the ninth). The bestiary never rolls him: he is placed.
// THE MODIFIERS: a demon, gullet or bloater in one to five rooms of a floor from the second (see Elite.count), favouring rooms
// further in; one to a room (two from the eighth).
const Elites = {
  forsworn(depth, seed) {
    const g = Gen.rng(seed + '/forsworn'), first = g() < 0.5 ? 2 : 3, u = Gen.rng(seed + '/' + depth + '/forsworn')();
    const E = depth < 3 ? 0 : depth === 3 ? 0.55 : depth < 8 ? 1 + (depth - 4) * 0.25 : Math.min(3, 2 + (depth - 8) * 0.3);
    let n = Math.floor(E + u);
    if (depth === first) n = Math.max(n, 1);
    return Math.min(3, n);
  },
  // the rooms he waits in: the score of each room that could hold him (0: never)
  where(F, q, spine, L, first) {
    if (q.safe || ['entry', 'boss', 'shop', 'ambush', 'ruin', 'bridge', 'chasm', 'landing', 'fork', 'crusher', 'traps'].includes(q.kind)) return 0;
    const i = spine.indexOf(q), f = i < 0 ? 0.5 : i / Math.max(1, spine.length - 1);
    let s = 1;
    if (i < 0) s += 2.5;                                                               // off the main way
    if (L.key && L.key.room === q.id) s += 3;                                           // guarding the key
    if (q.kind === 'gate' || (spine[i + 1] && spine[i + 1].kind === 'gate')) s += 2;      // or the gate
    if (q.kind === 'vault') s += 1.5;
    if (i >= 0 && f < 0.25) s *= first ? 0.05 : 0.25;                                   // not in the first quarter of the floor
    if ((q.x1 - q.x0) * (q.y1 - q.y0 - 48) < 26000) s *= 0.3;                            // (room to swing a greatsword)
    return s;
  },
};
{
  // Gen.finish wrapped: the rooms are known when each room is stocked (Gen.hooks.spawn), so he can be placed there; after
  // the floor is planned, the modifiers are handed out
  const fin0 = Gen.finish, brute = Gen.bestiary.find(e => e.name === 'brute');
  Gen.finish = function (a, depth, seed) {
    const g = Gen.rng(seed + '/forsworn'), first = (g() < 0.5 ? 2 : 3) === depth;
    Gen._brutePlan = { a, depth, seed, first, want: Elites.forsworn(depth, seed), rooms: null };
    let out;
    try { out = fin0.apply(this, arguments); } finally { Gen._brutePlan = null; }
    try { Elites.mods(out.floor, depth, seed); } catch (err) { console.warn('elites', err); }
    return out;
  };
  // where he could stand in a room: clear of the doorways, the wall and the others (less fussy at each try)
  const spotsFor = (q, list, k) => {
    const dd = [80, 60, 44][k], os = [26, 20, 16][k], wy = [70, 62, 58][k];
    return q.free.filter(f => !q.doors.some(d => Math.hypot(d.x - f.x, d.y - f.y) < dd) && list.every(s => Math.hypot(s.x - f.x, s.y - f.y) > os) && f.y > q.y0 + wy);
  };
  // the rooms, chosen when the first room is stocked (each room's free floor is known by then)
  const choose = P => {
    const { a, depth, first, want } = P, rng = Gen.rng(P.seed + '/' + depth + '/brute-rooms'), plan = new Map();
    const C = a.rooms.map(q => ({ q, s: q.free && spotsFor(q, [], 2).length ? Elites.where(a, q, a.spine, a.L, first) : 0 })).filter(o => o.s > 0);
    for (let k = 0; k < want && C.length; k++) {
      let t = rng() * C.reduce((s, o) => s + o.s, 0), pick = C[0];
      for (const o of C) { t -= o.s; if (t <= 0) { pick = o; break; } }
      plan.set(pick.q, (plan.get(pick.q) || 0) + 1);
      if (!(depth >= 9 && (pick.q.x1 - pick.q.x0) * (pick.q.y1 - pick.q.y0) > 90000 && plan.get(pick.q) < 2)) C.splice(C.indexOf(pick), 1);
    }
    return plan;
  };
  // the spawn hook: he goes where the plan says (in place of a demon or two, at a spot clear of the doorways and the others)
  Gen.hooks.spawn.push((q, r, list) => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].name === 'brute') list.splice(i, 1);        // (never by the dice)
    const P = Gen._brutePlan; if (!P || !brute) return;
    if (!P.rooms) P.rooms = choose(P);
    const n = P.rooms.get(q); if (!n) return;
    const rng = Gen.rng('brute-spot/' + q.id + '/' + P.depth + '/' + P.seed);
    for (let k = 0; k < n; k++) {
      let spots = []; for (let j = 0; j < 3 && !spots.length; j++) spots = spotsFor(q, list, j);
      if (!spots.length) { const o = list.findIndex(s => s.name === 'demon'); if (o < 0) return; spots = [list[o]]; list.splice(o, 1); }
      // (toward the middle of the room: he stands his ground)
      spots.sort((a, b) => (Math.hypot(a.x - q.cx, a.y - q.cy) - Math.hypot(b.x - q.cx, b.y - q.cy)));
      const at = spots[Math.floor(rng() * Math.min(4, spots.length))];
      for (let j = 0, m = 0; j < list.length && m < 2 && list.length > 2; j++) if (list[j].name === 'demon') { list.splice(j--, 1); m++; }
      list.push({ name: 'brute', make: brute.make, x: at.x, y: at.y, forsworn: true });
    }
  });
  if (brute) brute.w = () => 0;
}
// the modifiers, handed out once the floor is planned: rooms further in first, one to a room (two deep down)
Elites.mods = function (F, depth, seed) {
  const rng = Gen.rng(seed + '/' + depth + '/elites'), n = Elite.count(depth, rng());
  if (!n) return;
  const spine = F.spine, rooms = F.rooms.filter(q => !q.safe && q.kind !== 'boss' && q.kind !== 'entry' && q.spawns && q.spawns.some(s => ['demon', 'gullet', 'bloater'].includes(s.name)));
  const score = q => { const i = spine.indexOf(q), f = i < 0 ? 0.6 : i / Math.max(1, spine.length - 1); return (f < 0.2 ? 0.25 : 0.6 + f) * (i < 0 ? 1.3 : 1); };
  const C = rooms.map(q => ({ q, s: score(q), n: 0 })), cap = depth >= 8 ? 2 : 1;
  for (let k = 0; k < n && C.length; k++) {
    let t = rng() * C.reduce((s, o) => s + o.s, 0), o = C[0];
    for (const c of C) { t -= c.s; if (t <= 0) { o = c; break; } }
    const L = o.q.spawns.filter(s => ['demon', 'gullet', 'bloater'].includes(s.name) && !s.mod && !s.keyed);
    if (!L.length) { C.splice(C.indexOf(o), 1); k--; continue; }
    const s = L[Math.floor(rng() * L.length)], mod = Elite.pick(s.name, rng, o.q.spawns.length >= 2), mk = s.make;
    s.mod = mod; s.make = (x, y, d) => { const e = mk(x, y, d); return e ? Elite.apply(e, mod, d) : e; };
    if (++o.n >= cap) C.splice(C.indexOf(o), 1);
  }
};
// a census of the elites over seeds and depths: { depth: { forsworn: per floor, mods: per floor, floors, firstFloor: [depth of the first Forsworn per run] } }
Gen.census = function (seeds = 50, d0 = 1, d1 = 10) {
  const out = {}, first = [];
  for (let s = 0; s < seeds; s++) {
    let f = null;
    for (let d = d0; d <= d1; d++) {
      const seed = 'census-' + s; let b = null;
      for (let k = 0; k < 12; k++) { try { b = Gen.build(d, k ? seed + '~' + k : seed); } catch (err) { b = null; continue; } if (!Gen.check(b)) break; }
      if (!b) continue;
      const o = out[d] || (out[d] = { floors: 0, forsworn: 0, mods: 0, maxF: 0, maxM: 0, perRoomF: 0, kinds: {} });
      let nf = 0, nm = 0;
      for (const q of b.floor.rooms) { let rf = 0; for (const sp of q.spawns || []) { if (sp.name === 'brute') { nf++; rf++; } if (sp.mod) { nm++; o.kinds[sp.mod] = (o.kinds[sp.mod] || 0) + 1; } } o.perRoomF = Math.max(o.perRoomF, rf); }
      o.floors++; o.forsworn += nf; o.mods += nm; o.maxF = Math.max(o.maxF, nf); o.maxM = Math.max(o.maxM, nm);
      if (f === null && nf) f = d;
    }
    first.push(f);
  }
  for (const d in out) { const o = out[d]; o.forsworn = +(o.forsworn / o.floors).toFixed(2); o.mods = +(o.mods / o.floors).toFixed(2); }
  return { perDepth: out, firstForsworn: first };
};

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
    const dodge = (b.state === 'slam' && b.frameNo >= b.ph('slam', 'tell')[1] && b.frameNo < b.ph('slam', 'swing')[0]) || (b.state === 'sweep' && b.frameNo >= b.ph('sweep', 'tell')[1] - 1 && b.frameNo < b.ph('sweep', 'cut')[0]) || (b.state === 'wind' && b.frameNo >= BRUTE_SEQ.wind.length - 1 && b.stepT > 0.02);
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
    const stuck = b.state === 'slam' && b.inPh('slam', 'stuck');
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

// ------------------------------------------------------------------ elites: the tests
// a line-up to look at them by: the knight, a plain demon and each modified demon; under them the gullets, then the bloaters.
// They stand still (dummies) and turn round slowly through their eight facings; the warded ones are bound to the plain ones.
TESTS.elitelook = function ({ S, aimAt }) {
  this.enterDungeon({ px: 380, py: 420, weapon: 'sword' }); this.label = 'TEST  elites: a line-up'; this.sub = 'plain, then each kind\'s own: demon frenzied, hulking, warded; gullet frenzied, rotting; bloater hulking, rotting';
  const P = this.player; P.invuln = true; P.face = Math.PI / 2; this.showItems = false;
  const mods = [null, 'armoured', 'frenzied', 'huge', 'rotting', 'warded'], L = this.lineup = [];
  const rows = [['demon', 400, 34], ['gullet', 452, 34], ['bloater', 520, 40]];
  for (const [kind, y, dx] of rows) mods.forEach((m, i) => {
    if (m && !(Elite.FOR[kind] && Elite.FOR[kind][m])) return;
    const x = 410 + i * dx, e = kind === 'demon' ? new Demon(x, y, { dummy: true }) : kind === 'gullet' ? new Gullet(x, y, { dummy: true }) : new Bloater(x, y, { dummy: true });
    e.dummy = true; e.face = Math.PI / 2; if (m) Elite.apply(e, m, 5); e.engaged = true; this.enemies.push(e); L.push(e);
  });
  for (const e of L) if (e.mod === 'warded') { const o = L.find(o => !o.mod && Elite.kindOf(o) === Elite.kindOf(e)); if (o) e.ward.ally = o; }
  this.scriptTick = t => { S.move = { x: 0, y: 0 }; aimAt(P.x + 40, P.y); const f = Math.PI / 2 + Math.floor(Math.max(0, t - 1.5) / 0.75) * Math.PI / 4; for (const e of L) { e.face = f; e.vx = e.vy = 0; } };
};
// elites: each modifier against the knight, one after another in the entry hall (he fights for real; the lab refills him).
// A demon of each kind (the warded one with a plain demon bound to it), then an armoured gullet and a hulking bloater.
// Game.eliteLog: per fight, how long it took, what he took, when the plates came off, blows the ward passed on, combos, the
// hardest he was thrown, bile pools left.
TESTS.elites = function ({ S, press, aimAt, goTo }) {
  this.enterDungeon({ px: 480, py: 470, weapon: 'sword' }); this.label = 'TEST  elites'; this.sub = 'demon: frenzied, hulking, warded; gullet: frenzied, rotting; bloater: hulking, rotting';
  const P = this.player; this.showItems = false;
  const plan = [['demon', 'frenzied'], ['demon', 'huge'], ['demon', 'warded'], ['gullet', 'frenzied'], ['gullet', 'rotting'], ['bloater', 'huge'], ['bloater', 'rotting']];
  const log = this.eliteLog = []; let i = -1, cur = null, ally = null, t0 = 0, next = 0, rollT = 0;
  const start = t => {
    i++; if (i >= plan.length) { cur = null; return; }
    for (const e of this.enemies) e.dead = true; this.enemies = [];
    const [kind, mod] = plan[i], x = 480, y = 400;
    P.x = P._px = 480; P.y = P._py = 470; P.hp = P.maxHp;
    cur = kind === 'demon' ? new Demon(x, y, { hp: 46 }) : kind === 'gullet' ? new Gullet(x, y, { hp: 40 }) : new Bloater(x, y);
    Elite.apply(cur, mod, 5); cur.engaged = true; cur.cd = 0.8; cur.face = Math.PI / 2; this.enemies.push(cur);
    ally = null; if (mod === 'warded') { ally = new Demon(x + 40, y - 10, { hp: 46 }); ally.cd = 1.5; this.enemies.push(ally); }
    t0 = t; log.push({ kind, mod, hp: cur.maxHp, took: 0, killedAt: null, plateOff: null, warded: 0, combos: 0, thrown: 0, pools: 0 });
  };
  const L = () => log[log.length - 1];
  const hurt0 = P.hurt; P.hurt = function (G, dmg, ang) { const r = hurt0.call(this, G, dmg, ang); if (r && L()) L().took += dmg; return r; };
  const hit0 = this.hitEnemy; this.hitEnemy = function (p, e, A, c, a) { if (!p && A && A.ward && L()) L().warded++; return hit0.call(this, p, e, A, c, a); };
  start(0);
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; if (!cur) return;
    const o = L(), e = cur;
    if (e.plates && e.plates.broken && o.plateOff === null) o.plateOff = +(t - t0).toFixed(2);
    if (e.combo !== undefined && e.state === 'attack' && e.t < 0.02 && e.comboing && e.combo < (e.lastCombo === undefined ? 9 : e.lastCombo)) o.combos++;
    e.lastCombo = e.combo;
    if (P.state === 'hurt') o.thrown = Math.max(o.thrown, Math.round(Math.hypot(P.vx, P.vy)));
    if (typeof Bile !== 'undefined') o.pools = Math.max(o.pools, Bile.pools.length);
    if (e.dead && o.killedAt === null) o.killedAt = +(t - t0).toFixed(2);
    if ((e.dead && t - t0 - (o.killedAt || 0) > 1.2) || t - t0 > 20) { start(t); return; }
    const tg = ally && !ally.dead && t - t0 > 3 ? ally : e; if (tg.dead) return;           // (the warded one first, to see the ward)
    aimAt(tg.x, tg.y - 10);
    const d = Math.hypot(tg.x - P.x, tg.y - P.y);
    // out from under a strike that is coming (its tell), else in and cut
    const threat = this.enemies.find(q => !q.dead && q.state === 'attack' && q.t < 0.35 && Math.hypot(q.x - P.x, q.y - P.y) < 60);
    if (threat && P.state !== 'roll' && t > rollT && !(o.mod === 'huge' && t - t0 < 5)) { const a = Math.atan2(P.y - threat.y, P.x - threat.x) + 1.1; S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); rollT = t + 0.9; return; }
    if (e instanceof Bloater && e.state === 'swell') { const a = Math.atan2(P.y - e.y, P.x - e.x); S.move = { x: Math.cos(a), y: Math.sin(a) }; if (Math.hypot(e.x - P.x, e.y - P.y) < 60 && P.state !== 'roll') press('roll'); return; }
    if (d > 30) goTo(tg.x, tg.y + 10); else if (t > next) { press(rnd() < 0.25 ? 'heavy' : 'attack'); next = t + 0.35; }
  };
};

// every one of his moves in turn, on an open floor beside the knight (who can't be hurt here): idle, a walk across and back,
// the slam, the sweep, the charge (wind, run, skid), a hurt, the plate torn off (the stagger and roar), into a wall (dazed),
// and the death. For looking at the animation at real speed (record it at 60 fps).
TESTS.bruteanim = function ({ S, aimAt }) {
  this.enterDungeon({ px: 420, py: 450, weapon: 'sword' }); this.label = 'TEST  the brute: every move'; this.sub = 'idle, walk, slam, sweep, charge, hurt, plate break, daze, death';
  const P = this.player; P.invuln = true; this.showItems = false; this.noBrutePlate = true;
  const b = new Brute(495, 480, { dummy: true, hp: 400 }); b.face = Math.PI / 2; b.engaged = true; this.enemies.push(b); this.brute = b;
  const go = (st) => { b.dummy = false; b.begin(st); b.lunged = false; b.chargeCd = 99; b.cd = 99; };
  const plan = [[2.0, () => { b.hunt = true; }], [5.6, () => { b.hunt = false; b.vx = b.vy = 0; b.face = Math.PI / 2; }],
    [6.4, () => go('slam')], [10.0, () => { b.state = 'idle'; b.dummy = true; b.face = Math.PI / 2; }], [10.4, () => go('sweep')],
    [12.6, () => { b.state = 'idle'; b.dummy = true; b.face = Math.PI; }], [13.0, () => { b.x = 560; b.y = 490; go('wind'); }],
    [16.0, () => { b.state = 'idle'; b.dummy = true; b.face = Math.PI / 2; b.x = 495; b.y = 480; b.vx = b.vy = 0; }],
    [16.5, () => { b.hitT0 = undefined; b.begin('hurt'); }], [17.5, () => { b.breakPlate(Game, 0); }],
    [19.4, () => { b.vx = b.vy = 0; b.x = 495; b.y = 480; b.begin('daze'); }],
    [21.4, () => { b.state = 'idle'; b.dummy = true; b.face = Math.PI / 2; b.vx = b.vy = 0; }],
    [22.2, () => { Game.hitEnemy(null, b, { dmg: 9999, kb: 60 }, 0, Math.PI * 0.5); }]];
  let k = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(b.x, b.y - 20); P.x = 420; P.y = 450;
    while (k < plan.length && t >= plan[k][0]) plan[k++][1]();
    if (b.hunt && !b.dead) {                                             // walk him east, then back west
      const dir = t < 3.8 ? 1 : -1; b.vx = 31 * dir; b.vy = 0; b.state = 'idle';
    }
    if (b.state === 'charge' && b.t > 0.05) b.lock = b.face = Math.PI;   // (run him west, past the knight)
    if (b.state === 'slam' || b.state === 'sweep') { b.x = clamp(b.x, 480, 510); b.y = clamp(b.y, 470, 490); }
  };
};

// others' staggers on the brute (Brute.stagger): javelins lodging in him, then the Book of Chains binding him. Each plays his
// hurt once, all the way through, on the same 2.4 s shrug-off as a heavy blow - the chains call it every frame and used to
// restart it, freezing him on its first frame. Game.bruteStag: how often it began, the longest hurt played, the frames he spent
// stuck on frame 0 of it.
TESTS.brutestagger = function ({ S, press, aimAt }) {
  this.enterDungeon({ px: 480, py: 470, weapon: 'spear' }); this.label = 'TEST  the brute staggered by others'; this.sub = 'javelins lodge (one hurt, then shrugged off), then chains bind him (one hurt, played through)';
  const P = this.player; P.invuln = true; P.spears = P.maxSpears = 3; this.showItems = false;
  const b = new Brute(480, 370, { hp: 900, armour: 99 }); b.face = Math.PI / 2; b.cd = 99; b.engaged = true; this.enemies.push(b); this.brute = b;
  const L = this.bruteStag = { staggers: 0, hurts: 0, maxRun: 0, stuck0: 0, chained: false, byJav: 0 };
  const bg = b.begin.bind(b); b.begin = function (s) { if (s === 'hurt') L.hurts++; return bg(s); };
  let run = 0, last = -1;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; b.cd = Math.max(b.cd, 2); b.vx *= 0.5; b.vy *= 0.5;                        // (he stands and takes it)
    aimAt(b.x, b.y - 24);
    for (const tj of [0.8, 3.6]) if (t >= tj && t - DT < tj) { P.spears = Math.max(P.spears, 1); press('attack'); }   // two javelins, a shrug-off apart
    if (t > 6 && !L.chained) { L.chained = Books.castChains(this, P, Math.atan2(b.y - P.y, b.x - P.x)); }
    if (b.state === 'hurt') { run = b.frameNo === last && b.frameNo === 0 ? run + 1 : run; L.maxRun = Math.max(L.maxRun, b.frameNo + 1); if (b.frameNo === 0) L.stuck0++; } else run = 0;
    last = b.frameNo; L.staggers = b.staggers || 0; if (!L.chained) L.byJav = L.staggers;
  };
};
