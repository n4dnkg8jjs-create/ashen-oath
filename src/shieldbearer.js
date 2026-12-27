// FEEL — THE SHIELDBEARER: a man-at-arms the corruption took, still behind his shield. Drawn from its own sheets
// (source/make_shieldbearer.py: sculpted and rendered like the Forsworn; eight facings; idle, walk, block, bash, chop, broken,
// hurt, death): a lean hunched man a third taller than the knight, his shield arm grown into the straps (black roots over the
// back of the boards, creeping round the rim), a swollen hump over his right shoulder, his right eye burst into an ember-lit
// growth under a dented nasal helm, a falchion in his right hand, and a big kite shield: faded red, a pale cross, claw gouges.
//   * THE SHIELD: blows that land within 70 deg of where its face looks are blocked: sparks, a clang, no damage, and they wear
//     his guard down (the steel bar over him). Light blows chip it a little and the knight's swing is pushed back off it; heavy
//     and charged blows chip much more, the flail's overhead most. When the guard breaks the shield is knocked wide: he reels,
//     open (full damage) for about 1.6 s, then gathers it up again. Left alone for a while the guard comes back.
//   * Javelins from the front thud into the boards and stick there (up to four); they come out when the shield hits the floor.
//   * He turns to keep the shield toward the knight, but slowly: circle him, roll past him, and his back is open.
//   * The bash: he draws the shield back and sets his shoulder (a growl, a glint off the rim), then drives it forward: it knocks
//     the knight back and staggers him. The chop: the falchion raised high over his shoulder (a glint), brought down round the
//     shield's edge. Both are told; both leave his right side open while he winds up.
//   * He fights in the pack (src/ai.js: attack tokens; waiting, he holds his slot and keeps his shield to the knight).
//   * Dying he lets go of the shield: it topples over onto its back and stays on the floor.
// Lab key Y spawns one near the knight; ?test=shield (the knight fails from the front, flanks, breaks the guard), ?test=shieldlook.
'use strict';

// ------------------------------------------------------------------ the sheets
const ShieldPack = () => {
  if (ShieldPack.p) return ShieldPack.p;
  const base = 'enemies/shieldbearer/', j = Pack.J(base + 'shieldbearer_sheet.json');
  if (!j) return null;
  const A = {}; for (const k in j.animations) A[k] = new Anim(j.animations[k]);
  const fw = j.frame.w, fh = j.frame.h, ax = j.feet.x, ay = j.feet.y, PR = j.points.rows;
  const S = new Sheet(Pack.I(base + j.image), fw, fh, ax, ay);
  // the head is where the rig says (the growth's embers would fool the sheet's eye finder)
  S.headR = j.head_r;
  S.headC = (col, row) => { const h = PR[ROWS[row]] && PR[ROWS[row]].head[col]; return h ? [h[0], h[1]] : null; };
  S.parts = function (col, row) {
    const k = col + ',' + row; this._parts = this._parts || {};
    if (this._parts[k]) return this._parts[k];
    const d = this.frame(col, row).getContext('2d').getImageData(0, 0, fw, fh).data, m = new Uint8Array(fw * fh), hc = this.headC(col, row), [rx, ry] = this.headR;
    for (let i = 0; i < fw * fh; i++) if (d[i * 4 + 3] > 100) m[i] = hc && ((i % fw - hc[0]) / rx) ** 2 + (((i / fw) | 0) - hc[1]) ** 2 / (ry * ry) <= 1 ? 2 : 1;
    return (this._parts[k] = m);
  };
  const sj = j.shield;
  return (ShieldPack.p = { json: j, sheet: S, anim: A, off: PR.S.sface[A.idle.from] || 0,
    shadow: new Sheet(Pack.I(base + j.shadow), fw, fh, ax, ay),
    shield: new Sheet(Pack.I(base + sj.image), sj.frame.w, sj.frame.h, sj.anchor.x, sj.anchor.y) });
};

// the moves as steps through the sheet: [frame of the animation, seconds, event fired on entering it]
const SB_SEQ = {
  bash: [[0, 0.16], [1, 0.26, 'tell'], [2, 0.3], [3, 0.08, 'shove'], [4, 0.14], [5, 0.2], [6, 0.2]],
  chop: [[0, 0.15], [1, 0.26, 'tell'], [2, 0.3], [3, 0.06, 'swing'], [4, 0.14, 'impact'], [5, 0.2], [6, 0.2]],
  block: [[0, 0.07], [1, 0.14], [2, 0.16]],
  broken: [[0, 0.1, 'break'], [1, 0.15], [2, 0.26], [3, 0.26, 'groan'], [2, 0.26], [3, 0.26], [2, 0.2], [4, 0.22, 'gather'], [5, 0.2]],
  hurt: [[0, 0.1], [1, 0.32]],
};
const SB_OPEN = 1.6;                                           // (the broken guard is open this long: its steps up to the gathering)

class Shieldbearer extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o);
    this.P = ShieldPack();
    const d = o.depth || 2;
    this.r = 9; this.height = 44; this.hitZ = 22; this.mass = 3.5; this.goreSize = 1.4; this.band = 1.3;
    this.hp = this.maxHp = o.hp || Math.round(100 + 10 * Math.min(d, 15));
    this.speed = o.speed || 34; this.walkDist = rr(0, 60); this.cd = rr(0.8, 1.4); this.dmgK = 1 + 0.08 * Math.max(0, Math.min(d, 14) - 2);
    const g = o.guard || Math.round(40 + 4 * Math.min(d, 10));
    this.guard = { hp: g, max: g, t: 9, shown: 0 }; this.shieldStuck = []; this.hasShield = true; this.tactics = 'melee';
    this.face = o.face !== undefined ? o.face : Math.PI / 2; this.row = rowOf(this.face); this.col = this.P.anim.idle.from;
  }
  // a point of the rig on this frame (from the JSON): world x, ground y, height (null: none on this frame)
  pt(name, col = this.col, row = this.row) {
    const q = this.P.json.points.rows[ROWS[row]][name][col];
    return q ? { x: this.x + q[0], y: this.y + q[1], h: q[2] + this.z, front: q[3] } : null;
  }
  // the way the shield's face looks now (world angle), and where it stands on screen
  shieldDir(col = this.col, row = this.row) { const s = this.P.json.points.rows[ROWS[row]].sface[col]; return this.face + (s === null || s === undefined ? this.P.off : s); }
  shieldAt() { const s = this.pt('shield'); return s ? { x: s.x, y: s.y - s.h, g: s.y, front: s.front } : { x: this.x, y: this.y - 22, g: this.y, front: 1 }; }
  // does the shield take this blow? (from the front: within 70 deg of its face; not while it's knocked wide)
  blocks(A, away) {
    if (this.dead || !this.hasShield || this.state === 'broken' || this.state === 'dead') return false;
    if (A && A.weapon && !['sword', 'flail', 'halberd', 'spear', 'slide'].includes(A.weapon)) return false;        // (a book's fire, a well, thorns: not a shield's business)
    return Math.abs(angDiff(this.shieldDir(), away + Math.PI)) < 70 * DEG;
  }
  interruptible() {
    const s = this.state;
    if (s === 'bash' || s === 'chop') return this.step < 3;
    return s !== 'broken';
  }
  begin(state) {
    this.state = state; this.t = 0; this.step = 0; this.stepT = 0; this.hitDone = false; this.lunged = false;
    const sq = SB_SEQ[state]; if (sq && sq[0][2]) this.event(sq[0][2], Game);
  }
  advance(dt, G) {
    const sq = SB_SEQ[this.state]; this.stepT += dt;
    while (this.step < sq.length && this.stepT >= sq[this.step][1]) {
      this.stepT -= sq[this.step][1]; this.step++;
      if (this.step < sq.length && sq[this.step][2]) this.event(sq[this.step][2], G);
    }
    return this.step < sq.length;
  }
  get frameNo() { const sq = SB_SEQ[this.state]; return sq[Math.min(this.step, sq.length - 1)][0]; }
  turnTo(a, rate, dt) { this.face += clamp(angDiff(this.face, a), -rate * dt, rate * dt); }

  update(dt, G) {
    const P = G.player; this.t += dt; this.animT += dt; this.guard.t += dt; this.guard.shown = Math.max(0, this.guard.shown - dt);
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), want = ang - this.P.off;
    // the guard comes back when he's let be
    if (this.state !== 'broken' && this.guard.t > 2.4 && this.guard.hp < this.guard.max) this.guard.hp = Math.min(this.guard.max, this.guard.hp + this.guard.max * 0.18 * dt);
    // the growth smoulders
    if ((this.emberT = (this.emberT || rr(0.4, 1.4)) - dt * (this.state === 'bash' || this.state === 'chop' ? 3 : 1)) <= 0) {
      this.emberT = rr(0.6, 1.6); const h = this.headPoint(); if (h) FX.ember(h.x + rr(-2, 2), h.y - 2, 1, 8);
    }
    switch (this.state) {
      case 'idle': case 'chase': this.think(G, dt, d, ang, want); break;
      case 'bash': {
        if (this.step <= 1) this.turnTo(want, 2.0, dt);
        this.fric(dt, 0.003);
        if (this.step === 3 && !this.lunged) { this.lunged = true; this.vx = Math.cos(this.face) * 150; this.vy = Math.sin(this.face) * 150; }
        if (this.step >= 3 && this.step <= 4) this.bashHit(G);
        if (!this.advance(dt, G)) this.after(G, 1.0);
        break;
      }
      case 'chop': {
        if (this.step <= 1) this.turnTo(ang, 2.2, dt);
        this.fric(dt, 0.003);
        if (this.step === 3 && !this.lunged) { this.lunged = true; this.vx = Math.cos(this.face) * 90; this.vy = Math.sin(this.face) * 90; }
        if (!this.advance(dt, G)) this.after(G, 0.9);
        break;
      }
      case 'block': this.turnTo(want, 1.2, dt); this.fric(dt, 0.004); if (!this.advance(dt, G)) { this.state = 'chase'; this.t = 0; } break;
      case 'broken': case 'hurt': {
        this.fric(dt, 0.004); if (this.state === 'hurt') this.turnTo(want, 0.8, dt);
        if (!this.advance(dt, G)) {
          if (this.state === 'broken') { this.guard.hp = this.guard.max; this.guard.t = 0; this.cd = Math.min(this.cd, 0.35); }
          this.state = 'chase'; this.t = 0; this.cd = Math.max(this.cd, 0.3);
          if (typeof AI !== 'undefined' && AI.done) AI.done(this, G, 'stun');
        }
        break;
      }
      case 'stun': this.begin('hurt'); break;                        // (the base class's stagger)
    }
    this.physics(dt, G);
    this.frame(G, dt);
  }
  // behind his shield, after him: it turns to keep the shield his way, but slowly
  think(G, dt, d, ang, want) {
    const P = G.player;
    if (this.dummy || !P.alive) { if (!this.hunt) this.fric(dt, 0.002); else if (Math.hypot(this.vx, this.vy) > 4) this.face = Math.atan2(this.vy, this.vx); return; }
    this.state = 'chase';
    const turn = 1.55, nav = G.nav(this.r), sees = d < 260 && nav.los(this.x, this.y, P.x, P.y);
    const covered = Math.abs(angDiff(this.shieldDir(), ang)) < 0.6;
    // in a pack he takes his turn like the rest (he doesn't step back from a swing: he takes it on the shield)
    this.reactCd = 9;
    const pack = this.tactics === 'melee' && typeof AI !== 'undefined' && AI.melee ? AI.melee(this, G, dt, this.speed, 46) : null;
    if (pack && !pack.go) {
      this.turnTo(d < 175 ? want : pack.a, turn, dt);
      if (pack.s > 0) this.steer(dt, pack.a, pack.s * 0.85, Math.min(pack.acc, 300)); else this.fric(dt, 0.004);
      return;
    }
    if (this.cd <= 0 && sees && P.state !== 'dead' && d < 50 && covered) {
      this.begin(d < 34 || rnd() < 0.45 ? 'bash' : 'chop'); return;
    }
    if (d > 30) {
      const a = this.chase(G, dt), near = d < 120 && nav.los(this.x, this.y, P.x, P.y);
      this.turnTo(near ? want : a, turn, dt);
      const lag = Math.abs(angDiff(this.face, near ? want : a));
      this.steer(dt, a, this.speed * (lag > 1.2 ? 0.35 : 1), 220);
    } else { this.fric(dt, 0.004); this.turnTo(want, turn, dt); }
  }
  after(G, cd) { this.state = 'chase'; this.t = 0; this.cd = rr(cd, cd + 0.6); this.lunged = false; if (typeof AI !== 'undefined' && AI.done) AI.done(this, G, 'struck'); }
  // the shove: what is in front of the shield as it drives forward is knocked back and staggered
  bashHit(G) {
    if (this.hitDone) return;
    const P = G.player, s = this.shieldAt(), a = Math.atan2(P.y - this.y, P.x - this.x), d = Math.hypot(P.x - this.x, P.y - this.y);
    const ds = Math.hypot(P.x - s.x, P.y - s.g);
    if ((ds < 12 + P.r || d < this.r + P.r + 16) && Math.abs(angDiff(this.face, a)) < 1.1) {
      this.hitDone = true;
      if (P.hurt(G, Math.round(12 * this.dmgK), this.face)) {
        P.vx = Math.cos(this.face) * 380; P.vy = Math.sin(this.face) * 380; P.t = Math.min(P.t, -0.3);
        Cam.shake(0.45); Cam.kick(this.face, 5); G.hitstop = Math.max(G.hitstop, 6);
        Audio2.play('ironBlock', 0.7, { x: s.x, y: s.y }); Audio2.play('hitHeavy', 0.9, { x: P.x, y: P.y });
        FX.spark(s.x, s.y, this.face, 8, 160, '#ffd8a0'); FX.puff(P.x, P.y, 6, 40, this.face, '#6a5644');
      }
    }
  }
  // the falchion comes down: the knight in front of him, near where the blade lands
  chopHit(G) {
    const P = G.player, t = this.pt('tip', this.P.anim.chop.from + 4), a = Math.atan2(P.y - this.y, P.x - this.x), d = Math.hypot(P.x - this.x, P.y - this.y);
    const dt_ = t ? Math.hypot(P.x - t.x, P.y - t.y) : 1e9;
    if (dt_ < 14 + P.r || (d < 48 + P.r && Math.abs(angDiff(this.face, a)) < 0.75)) {
      if (P.hurt(G, Math.round(18 * this.dmgK), a)) {
        FX.scratch && FX.scratch(P.x, P.y - 15, this.face + Math.PI / 2); FX.spark(P.x, P.y - 14, a, 6, 200, '#ffc070');
        Audio2.play('hitHeavy', 0.85, { x: P.x, y: P.y }); Cam.kick(a, 4);
      }
    }
    if (t) { FX.puff(t.x, t.y, 4, 26, null, '#5a5058'); FX.spark(t.x, t.y - 1, this.face, 3, 120, '#ffd8a0'); }
  }
  event(name, G) {
    const at = { x: this.x, y: this.y }, hp = this.headPoint();
    if (name === 'tell') {
      if (this.state === 'chop') { const t = this.pt('tip', this.P.anim.chop.from + 1); if (t) { FX.glint(t.x, t.y - t.h, 8, 0.28, 'steel'); Light.flash(t.x, t.y - t.h, 30, '255,220,170', 0.16); } }
      else { const s = this.shieldAt(); FX.glint(s.x + rr(-3, 3), s.y - 12, 8, 0.28, 'steel'); Light.flash(s.x, s.y - 10, 30, '255,220,170', 0.16); FX.puff(this.x, this.y, 4, 22, this.face + Math.PI, '#5a4a40'); }
      if (hp) { FX.glint(hp.x - 1, hp.y, 4, 0.3, 'eye'); Light.flash(hp.x, hp.y, 18, '220,90,30', 0.14); }
      Audio2.play('glint', 0.85, at); Audio2.play('growl', 0.8, at);
    } else if (name === 'shove') { Audio2.play('swingHeavy', 0.6, at); FX.puff(this.x, this.y, 5, 30, this.face + Math.PI, '#5a4a40'); }
    else if (name === 'swing') Audio2.play('swingHeavy', 0.9, at);
    else if (name === 'impact') this.chopHit(G);
    else if (name === 'break') {
      const s = this.shieldAt();
      FX.spark(s.x, s.y, this.face + Math.PI, 18, 280, '#fff0c8'); FX.spark(s.x, s.y, this.face, 8, 180, '#ffb050'); FX.ring(s.x, s.y, 3, 28, 0.3, '#e8e0d0');
      Light.flash(s.x, s.y, 60, '255,230,190', 0.25); Cam.shake(0.45); G.hitstop = Math.max(G.hitstop, 7);
      Audio2.play('gateHit', 1.5, s); Audio2.play('crumbleBreak', 1.3, s); Audio2.play('growl', 0.7, at);
      for (let k = 0; k < 5; k++) FX.dust.push({ x: s.x, y: s.g, z: s.g - s.y, vx: rr(-60, 60), vy: rr(-30, 30), vz: rr(40, 110), r: 1, life: 0.6, max: 0.6, col: k % 2 ? '#5a3a26' : '#6a2a24' });
    } else if (name === 'groan') { if (hp) FX.glint(hp.x - 1, hp.y, 3, 0.25, 'eye'); Audio2.play('growl', 1.3, at); }
    else if (name === 'gather') Audio2.play('mail', 0.8, at);
  }
  frame(G, dt) {
    const A = this.P.anim, sp = Math.hypot(this.vx, this.vy), st = this.state;
    if (SB_SEQ[st] && A[st]) this.col = A[st].from + this.frameNo;
    else if (sp > 6) {
      const was = Math.floor(this.walkDist / 30);
      this.walkDist += sp * dt; this.col = A.walk.from + Math.floor((this.walkDist / 60 % 1) * A.walk.n);
      if (Math.floor(this.walkDist / 30) !== was) { Audio2.play('step', 0.85, { x: this.x, y: this.y, vol: 0.6 }); if (rnd() < 0.3) Audio2.play('mail', 1.1, { x: this.x, y: this.y, vol: 0.3 }); }
    } else this.col = A.idle.col(this.animT);
    this.row = rowOf(this.face);
  }

  // ---------------------------------------------------------------- the shield takes it
  block(G, p, A, cut, away) {
    const big = !!(A.heavy || A.charged), flail = A.weapon === 'flail' || A.death === 'crush', fin = !!A.finisher;
    const chip = A.dmg * (flail ? 1.0 : big ? 0.85 : fin ? 0.5 : 0.32) + (A.charged ? 6 : 0);
    const s = this.shieldAt(), back = away + Math.PI;
    this.guard.hp -= chip; this.guard.t = 0; this.guard.shown = 2.5; this.struck = true;
    FX.spark(s.x, s.y, back + rr(-0.5, 0.5), big ? 14 : 8, big ? 250 : 190, '#fff0c8'); FX.spark(s.x, s.y, back, big ? 6 : 3, 140, '#ffb050');
    FX.glint(s.x + rr(-2, 2), s.y + rr(-3, 3), big ? 8 : 5, 0.16, 'steel'); Light.flash(s.x, s.y, big ? 44 : 30, '255,230,190', big ? 0.16 : 0.1);
    if (rnd() < 0.5) FX.dust.push({ x: s.x, y: s.g, z: s.g - s.y, vx: Math.cos(back) * rr(30, 70), vy: Math.sin(back) * rr(10, 40), vz: rr(30, 80), r: 1, life: 0.4, max: 0.4, col: '#6a2a24' });
    Audio2.play('ironBlock', big ? 0.75 : rr(0.95, 1.1), { x: s.x, y: s.y }); if (big) Audio2.play('clang', 0.7, { x: s.x, y: s.y });
    G.hitstop = Math.max(G.hitstop, big ? 5 : 3); Cam.shake(big ? 0.3 : 0.12); Cam.kick(away, big ? 2.5 : 1.2);
    // the knight's blow rings off: pushed back off the boards (a light one more than a heavy one)
    if (p && p === G.player) { const k = big ? 90 : 125; p.vx = Math.cos(back) * k; p.vy = Math.sin(back) * k; }
    this.vx += Math.cos(away) * (big ? 70 : 20); this.vy += Math.sin(away) * (big ? 70 : 20);
    if (typeof AI !== 'undefined') { try { AI.noise && AI.noise(G, this.x, this.y, big ? 160 : 135, 'combat'); AI.fight && AI.fight(G, this, big); } catch (e) { console.warn(e); } }
    if (this.guard.hp <= 0) this.breakGuard(G, away);
    else if (this.state === 'chase' || this.state === 'idle' || (this.state === 'block' && this.step > 0)) this.begin('block');
    return false;
  }
  // the guard gives: the shield is knocked wide and he reels, open
  breakGuard(G, away) {
    this.guard.hp = 0; this.guard.t = 0; this.guard.shown = SB_OPEN + 1;
    this.begin('broken'); this.vx = Math.cos(away) * 70; this.vy = Math.sin(away) * 70;
    if (typeof AI !== 'undefined' && AI.release) AI.release(this);
    if (Game.sbLog) Game.sbLog.breaks++;
  }
  // a javelin from the front: it thuds into the boards and sticks there
  catchJavelin(G, j) {
    const s = this.shieldAt(), heavy = !!(j.A && j.A.heavy);
    this.guard.hp -= heavy ? 16 : 9; this.guard.t = 0; this.guard.shown = 2.5; this.struck = true;
    FX.puff(s.x, s.g, 3, 26, j.dir + Math.PI, '#5a3a26'); FX.spark(s.x, s.y, j.dir + Math.PI, 3, 90, '#e8c890');
    Audio2.play('crate', 0.8, s); Audio2.play('ironBlock', 0.6, s); Cam.shake(0.15); G.hitstop = Math.max(G.hitstop, 3);
    this.vx += Math.cos(j.dir) * 40; this.vy += Math.sin(j.dir) * 40;
    if (typeof AI !== 'undefined') { try { AI.noise && AI.noise(G, this.x, this.y, 135, 'combat'); AI.fight && AI.fight(G, this, false); } catch (e) { console.warn(e); } }
    if (Game.sbLog) Game.sbLog.javStuck++;
    if (this.shieldStuck.length >= 4) { if (this.guard.hp <= 0) this.breakGuard(G, j.dir); j.fall(j.dir + Math.PI, -Math.cos(j.dir) * 30, -Math.sin(j.dir) * 20, 60); return 'loose'; }
    const sa = Math.atan2(j.vy - j.vh * 0.5, j.vx);
    this.shieldStuck.push({ w: rr(-2.4, 2.4), u: rr(-3.5, 4), a0: sa, row0: this.row });
    if (this.guard.hp <= 0) this.breakGuard(G, j.dir);
    else if (this.state === 'chase' || this.state === 'idle') this.begin('block');
    return 'gone';
  }
  // ---------------------------------------------------------------- the blows that get past it
  hurt(G, A, cut, away) {
    if (this.dead) return false;
    const big = !!(A.heavy || A.finisher || A.charged);
    let dmg = A.dmg; if (A.headshot) dmg = Math.min(dmg, Math.max(60, this.maxHp * 0.6));
    this.hp -= dmg; this.hitT = 0;
    this.flashF = big ? 4 : 3; this.jitter = 1;
    this.wounds = Math.min(2, this.wounds + 0.35 + dmg / 45);
    const z = A.z || this.hitZ, spray = away + angDiff(away, cut) * 0.55, size = this.goreSize;
    Blood.spray(this.x, this.y, z, spray, 0.42, (big ? 30 : 18) * size, big ? 230 : 170);
    Blood.spray(this.x, this.y, z, cut, 0.25, (big ? 9 : 5) * size, 260, { vzMin: 40, vzMax: 90 });
    Blood.mistPuff(this.x, this.y, z, spray, big ? 6 : 3);
    if (rnd() < (big ? 0.6 : 0.2)) Gore.chunk(this.x, this.y, z, spray, rr(60, 140), { bleed: 0.8 });
    if (Game.sbLog) { const o = this.state === 'broken' ? 'openDmg' : 'fleshDmg'; Game.sbLog[o] += dmg; }
    const k = (A.kb || 120) / this.mass * (big ? 1 : 0.6);
    this.vx += Math.cos(away) * k; this.vy += Math.sin(away) * k;
    this.tilt = (Math.cos(away) >= 0 ? 1 : -1) * (big ? 0.16 : 0.08);
    if (this.hp <= 0) { this.dead = true; this.die(G, A, cut, away); G.onKill(this, A); return true; }
    // caught from behind or open he flinches (a light blow at most once a second); a heavy one stops a wind-up
    if (this.interruptible() && this.state !== 'broken' && (big || Game.time - (this.flinchT || -9) > 1.6)) { this.flinchT = Game.time; this.begin('hurt'); }
    return false;
  }
  stagger(t) { if (this.interruptible() && this.state !== 'hurt') this.begin('hurt'); }
  die(G, A, cut, away) {
    const row = this.row, from = this.P.anim.death.from;
    // he lets go of the shield: it topples over and stays on the floor (the javelins in it come out when it lands)
    const s = this.pt('shield');
    G.hazards.push(new SBShield(s ? s.x : this.x, s ? s.y : this.y + 4, row, this.shieldStuck.slice(), this.face));
    this.shieldStuck = []; this.hasShield = false;
    FX.ember(this.x, this.y - this.z - 34, 8, 30);
    Audio2.play('die', 0.8, { x: this.x, y: this.y }); Audio2.play('growl', 0.75, { x: this.x, y: this.y });
    const decisive = A.heavy || A.finisher || A.death === 'crush' || A.death === 'chop' || A.headshot || A.style;
    if (decisive && rnd() < 0.75) {
      const fr = this.P.sheet.frame(from, row);
      Gore.kill(G, this, fr, this.ax, this.ay, A, cut, away, { size: this.goreSize, band: this.band, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
    } else G.hazards.push(new SBFall(this, away));
  }

  // ---------------------------------------------------------------- drawing
  drawShadow(c) { if (!this.hidden) this.P.shadow.draw(c, 0, 0, this.x, this.y); }
  // the javelins in the shield: pinned to its face, turned with him
  drawShieldStuck(c, over) {
    if (!this.shieldStuck.length) return;
    const R = this.P.json.points.rows[ROWS[this.row]], ax = R.saxes[this.col], q = R.shield[this.col];
    if (!ax || !q || (!!ax[4]) !== over) return;
    const cx = this.x + q[0], cy = this.y - this.z + q[1] - q[2];
    for (const s of this.shieldStuck) {
      const turn = ((this.row - s.row0 + 12) % 8 - 4) * 45 * DEG, a = s.a0 - turn;
      SBShield.javelinIn(c, a, Math.round(cx + s.w * ax[0] + s.u * ax[2]), Math.round(cy + s.w * ax[1] + s.u * ax[3]));
    }
  }
  drawSprite(c, o = {}) {
    let x = this.x; if (this.jitter > 0) x += Game.frame % 2 ? 1 : -1;
    const opt = Object.assign({ rot: this.tilt }, o), S = this.P.sheet, y = this.y - this.z;
    this.drawStuck(c, false); this.drawShieldStuck(c, false);
    S.draw(c, this.col, this.row, x, y, opt);
    this.drawShieldStuck(c, true); this.drawStuck(c, true);
    if (this.flashF > 0) S.draw(c, this.col, this.row, x, y, Object.assign({}, opt, { tint: '#f4e4d8', alpha: this.flashF >= 3 ? 0.8 : 0.35 }));
    if (!o.tint && !o.alpha) this.drawGuard(c);
  }
  // his guard, over him while it's worn (a steel bar; knocked wide, a red one that fills as he gathers himself)
  drawGuard(c) {
    const G = this.guard; if (this.dead || (G.shown <= 0 && G.hp >= G.max && this.state !== 'broken')) return;
    const hp = this.headPoint(); if (!hp) return;
    const w = 16, x0 = Math.round(hp.x - w / 2), y0 = Math.round(Math.min(hp.y, this.y - this.z - 44) - 9), a = this.state === 'broken' ? 1 : clamp(G.shown / 0.5, 0, 1);
    const R = (col, X, Y, ww, hh) => { c.fillStyle = col; c.fillRect(X, Y, ww, hh); };
    c.globalAlpha = a;
    R('#0a070c', x0 - 1, y0 - 1, w + 2, 4);
    if (this.state === 'broken') {
      const f = clamp(this.t / SB_OPEN, 0, 1), fw = Math.round(w * f), on = Math.floor(Game.time * 8) % 2;
      R('#2a0a0e', x0, y0, w, 2); R(on ? '#c8301e' : '#8a1a14', x0, y0, fw, 2);
    } else {
      const fw = Math.max(0, Math.round(w * G.hp / G.max));
      R('#27222e', x0, y0, w, 2); R('#93a2b6', x0, y0, fw, 1); R('#5a6678', x0, y0 + 1, fw, 1);
      if (G.t < 0.08 && fw > 0) R('#eef2f6', x0, y0, fw, 1); else if (fw > 2) R('#dbe2ea', x0, y0, 2, 1);
    }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ what he leaves
// the shield, let go of: it stands a moment on its point, topples over onto its back, rings on the stone and stays
class SBShield {
  constructor(x, y, row, stuck, face) {
    this.x = x; this.y = y; this.row = row; this.t = 0; this.k = 0; this.down = false; this.stuck = stuck; this.face = face;
  }
  get ground() { return this.down; }
  update(dt, G) {
    this.t += dt;
    if (!this.down) {
      const T = this.t - 0.12; this.k = T <= 0 ? 0 : Math.min(4, Math.floor(T / 0.08) + (T > 0.05 ? 1 : 0));
      if (this.k >= 4) {
        this.down = true; Cam.shake(0.2);
        Audio2.play('crate', 0.7, { x: this.x, y: this.y }); Audio2.play('clang', 0.65, { x: this.x, y: this.y });
        FX.puff(this.x, this.y, 8, 34); FX.spark(this.x, this.y - 2, rr(0, TAU), 4, 110, '#ffd8a0');
        // the javelins in it come out and lie by it
        for (const s of this.stuck) { const a = s.a0 + rr(-0.4, 0.4); G.javelins.push(Javelin.dropped(this.x + s.w * 2, this.y + rr(-3, 3), 4, Math.atan2(Math.sin(a) * 2, Math.cos(a)), rr(-20, 20), rr(-10, 10), rr(30, 60))); }
        this.stuck = [];
      }
    } else if ((this.gl = (this.gl || rr(2, 5)) - dt) <= 0) {                       // now and then the rim catches the light
      this.gl = rr(4, 8); const P = Game.player; if (P && Math.hypot(P.x - this.x, P.y - this.y) < 200) FX.glint(this.x + rr(-6, 6), this.y - 4, 3, 0.2, 'steel');
    }
    return true;
  }
  draw(c) {
    const S = ShieldPack().shield;
    S.draw(c, this.k, this.row, this.x, this.y);
    if (!this.down && this.stuck.length) for (const s of this.stuck) SBShield.javelinIn(c, s.a0, Math.round(this.x + s.w * 2), Math.round(this.y - 18 - s.u * 1.5));
  }
  // a javelin stuck in the boards at (x, y): the shaft standing out the way it came, the head in the wood, a splinter at the hole
  static javelinIn(c, a, x, y) {
    const P = Javelin.profile(), tip = P.prof.length - 1 - P.uc, bury = 8, fx = Math.cos(a), fy = Math.sin(a), R = 60;
    c.save();
    const px = -fy, py = fx, ex = x + fx, ey = y + fy;
    c.beginPath(); c.moveTo(ex + px * R, ey + py * R); c.lineTo(ex - px * R, ey - py * R);
    c.lineTo(ex - px * R - fx * R, ey - py * R - fy * R); c.lineTo(ex + px * R - fx * R, ey + py * R - fy * R); c.closePath(); c.clip();
    c.drawImage(Javelin.sprite(a), Math.round(x + fx * (bury - tip)) - 28, Math.round(y + fy * (bury - tip)) - 28);
    c.restore();
    c.fillStyle = '#1a100c'; c.fillRect(x, y, 2, 1); c.fillStyle = '#9a7a54'; c.fillRect(x - 1, y + 1, 1, 1);
  }
}

// he goes down on his face (the death frames) and lies there until the bodies fade
class SBFall {
  constructor(e, away) {
    this.x = e.x; this.y = e.y; this.row = e.row; this.S = e.P.sheet; this.A = e.P.anim.death; this.t = 0; this.rest = 0; this.away = away; this.thud = false;
    this.stuck = e.stuck && e.stuck.length ? e.stuck.map(s => e.stuckNow(s)) : null;
    if (this.stuck) e.spearsOut = true;
  }
  update(dt, G) {
    this.t += dt;
    const i = this.A.index(this.t);
    if (this.t < 2 && rnd() < dt * 22) { const h = i < 4 ? 28 - i * 5 : 5; Blood.drop(this.x + rr(-3, 3), this.y + rr(-2, 2), h, Math.cos(this.away) * rr(20, 70) + rr(-20, 20), rr(-20, 20), rr(30, 90), rr(0.3, 0.7)); }
    if (i >= 6 && !this.thud) {
      this.thud = true; Cam.shake(0.25); Audio2.play('stoneLand', 0.9, { x: this.x, y: this.y }); Audio2.play('splat', 0.8, { x: this.x, y: this.y });
      FX.puff(this.x, this.y + 8, 8, 34); Blood.splat(this.x, this.y + 6, 4);
      if (this.stuck) { for (const s of this.stuck) Javelin.fallFrom(G, { x: this.x, y: this.y, z: 0 }, s); this.stuck = null; }
    }
    if (this.t > this.A.total) { this.rest += dt; if (this.rest < 5 && rnd() < dt * 8) Blood.floor.deposit(Math.round(this.x + rr(-6, 6)), Math.round(this.y + rr(0, 12)), 0.5, Blood.time); }
    return this.rest < TUNE.bodyLife + 1.5;
  }
  draw(c) {
    const col = this.A.from + this.A.index(this.t), f = clamp(1 - (this.rest - TUNE.bodyLife) / 1.5, 0, 1);
    this.S.draw(c, col, this.row, this.x, this.y, f < 1 ? { alpha: f } : undefined);
  }
}

{
  // the shield takes the blow before anything else hears of it (wrapped here, inside the senses' and the others' wrappers)
  const hit0 = Game.hitEnemy;
  Game.hitEnemy = function (p, e, A, cut, away) {
    if (e instanceof Shieldbearer && A && e.blocks(A, away)) { if (Game.sbLog) Game.sbLog.blocks++; return e.block(this, p, A, cut, away); }
    return hit0.call(this, p, e, A, cut, away);
  };
  // javelins from the front go into the boards
  const st0 = Javelin.prototype.strike;
  Javelin.prototype.strike = function (G, e, head) {
    if (e instanceof Shieldbearer && e.blocks({ weapon: 'spear' }, this.dir)) { this.hit.add(e); return e.catchJavelin(G, this); }
    return st0.call(this, G, e, head);
  };
  // lab key Y: one near the knight
  const keys0 = Game.sandboxKeys;
  Game.sandboxKeys = function () {
    const r = keys0.apply(this, arguments);
    if (this.lab && Input.pressed.has('KeyY')) this.spawnAround((x, y) => { const e = new Shieldbearer(x, y, { depth: 3 }); e.face = Math.atan2(this.player.y - y, this.player.x - x) - e.P.off; return e; }, 1, 100, 150);
    return r;
  };
}

// ------------------------------------------------------------------ in the dungeon
// From the second floor: never by the dice; the spawn hook puts one in about one room in five there (the room's guard, nearest a
// doorway, the others behind him), about one in three by the eighth. Costs a demon's place; a gullet sometimes comes with him.
{
  const SB = { name: 'shieldbearer', min: 2, cost: 2, w: d => 0, make: (x, y, d) => new Shieldbearer(x, y, { depth: d }) };
  Gen.bestiary.push(SB);
  const fin0 = Gen.finish;
  Gen.finish = function (a, depth, seed) { Gen._sbPlan = { depth, seed }; try { return fin0.apply(this, arguments); } finally { Gen._sbPlan = null; } };
  Gen.sbChance = d => d < 2 ? 0 : Math.min(0.5, 0.32 + (d - 2) * 0.03);
  Gen.hooks.spawn.push((q, r, list) => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].name === 'shieldbearer' && !list[i].placed) list.splice(i, 1);
    const P = Gen._sbPlan; if (!P || P.depth < 2) return;
    if (q.safe || ['entry', 'boss', 'shop', 'ruin', 'bridge', 'chasm', 'crusher', 'traps'].includes(q.kind)) return;
    const mobs = list.filter(s => !s.boss && ['demon', 'gullet', 'bloater'].includes(s.name));
    if (!mobs.length || list.some(s => s.name === 'brute')) return;
    const g = Gen.rng('shieldbearer/' + q.id + '/' + P.depth + '/' + P.seed);
    if (g() >= Gen.sbChance(P.depth)) return;
    // he stands where a demon would have, the one nearest a doorway (the rest are behind him)
    const dd = s => Math.min(...q.doors.map(o => Math.hypot(o.x - s.x, o.y - s.y)).concat([1e9]));
    const dem = list.filter(s => s.name === 'demon').sort((a, b) => dd(a) - dd(b))[0] || mobs.sort((a, b) => dd(a) - dd(b))[0];
    const at = { x: dem.x, y: dem.y }; list.splice(list.indexOf(dem), 1);
    list.push({ name: 'shieldbearer', make: SB.make, x: at.x, y: at.y, placed: true });
    // now and then a gullet behind him, spitting over his shield
    if (g() < 0.35) {
      const gl = Gen.bestiary.find(e => e.name === 'gullet'), f = (q.free || []).filter(f => Math.hypot(f.x - at.x, f.y - at.y) > 50 && Math.hypot(f.x - at.x, f.y - at.y) < 140 && dd(f) > dd(at) + 20 && list.every(s => Math.hypot(s.x - f.x, s.y - f.y) > 20));
      if (gl && f.length) { const p = f[Math.floor(g() * f.length)]; list.push({ name: 'gullet', make: gl.make, x: p.x, y: p.y }); }
    }
  });
  // how many over seeds and depths: { depth: rooms with one per floor, floors }
  Gen.sbCensus = function (seeds = 30, d0 = 1, d1 = 8) {
    const out = {};
    for (let s = 0; s < seeds; s++) for (let d = d0; d <= d1; d++) {
      let b = null; try { b = Gen.build(d, 'sbc-' + s); } catch (e) { continue; }
      const o = out[d] || (out[d] = { floors: 0, rooms: 0, mobRooms: 0, with: 0, withGullet: 0 });
      o.floors++;
      for (const q of b.floor.rooms) { const sp = q.spawns || []; if (sp.length) o.mobRooms++; o.rooms++; const n = sp.filter(x => x.name === 'shieldbearer').length; if (n) { o.with++; if (sp.some(x => x.name === 'gullet')) o.withGullet++; } }
    }
    for (const d in out) { const o = out[d]; o.perFloor = +(o.with / o.floors).toFixed(2); o.ofMobRooms = +(o.with / Math.max(1, o.mobRooms)).toFixed(2); }
    return out;
  };
}

// ------------------------------------------------------------------ the tests
// the knight against him in the entry hall. 1: from the front, light blows: they ring off (no damage, the guard worn a little,
// the knight pushed back). 2: he rolls round and cuts at his back while he turns. 3: in front again, heavy blows: the guard
// breaks, the shield goes wide, and he cuts him down while he's open. Game.sbLog has the counts.
TESTS.shield = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 470, weapon: 'sword' }); this.label = 'TEST  the shieldbearer'; this.sub = 'javelins stick in the shield; blocked from the front; round his back; the guard broken by heavy blows';
  const P = this.player; this.showItems = false;
  const b = new Shieldbearer(480, 400, { depth: 2 }); b.face = Math.PI / 2 - b.P.off; b.cd = 4; this.enemies.push(b); this.sb = b;
  const L = this.sbLog = { blocks: 0, breaks: 0, fleshDmg: 0, openDmg: 0, javStuck: 0, phase: 1, front: { swings: 0, dmg: 0 }, flank: { dmg: 0 }, killedAt: null, hpLost: 0 };
  let ph = 0, t0 = 0, next = 0, hp0 = b.hp, heavyT = -1;
  const hurt0 = P.hurt; P.hurt = function (G, d, a) { const r = hurt0.call(this, G, d, a); if (r) L.hpLost += d; return r; };
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; L.phase = ph; P.hp = Math.max(P.hp, P.maxHp * 0.6);
    if (b.dead) { if (L.killedAt === null) L.killedAt = +t.toFixed(2); return; }
    aimAt(b.x, b.y - 18);
    const d = Math.hypot(b.x - P.x, b.y - P.y), sd = b.shieldDir(), threat = (b.state === 'bash' || b.state === 'chop') && b.step >= 1 && b.step <= 2 && b.stepT > 0.1;
    if (threat && P.state !== 'roll' && d < 70) { const a = Math.atan2(P.y - b.y, P.x - b.x) + 1.3; S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); return; }
    if (P.state === 'roll') return;
    if (heavyT > 0 && t - heavyT > 0.65) { S.held.delete('heavy'); heavyT = -1; }
    if (ph === 0) {                                                          // two javelins at the shield: they thud in and stay
      at(0.1, 'jw', () => { Input.weapon = 'spear'; }); at(0.7, 'j1', () => press('attack')); at(1.6, 'j2', () => press('attack'));
      at(2.5, 'sw', () => { Input.weapon = 'sword'; }); if (t > 2.8) { ph = 1; hp0 = b.hp; }
      return;
    }
    if (ph === 1) {                                                          // straight at the shield, light blows
      const tx = b.x + Math.cos(sd) * 26, ty = b.y + Math.sin(sd) * 22;
      if (Math.hypot(tx - P.x, ty - P.y) > 8) goTo(tx, ty); else if (t > next) { press('attack'); next = t + 0.28; L.front.swings++; }
      L.front.dmg = hp0 - b.hp;
      if (t > 8) { ph = 2; t0 = t; hp0 = b.hp; }
      return;
    }
    if (ph === 2) {                                                          // round to his back
      const back = sd + Math.PI, tx = b.x + Math.cos(back) * 24, ty = b.y + Math.sin(back) * 20;
      if (Math.hypot(tx - P.x, ty - P.y) > 12) {
        if (d < 60 && t > next && Math.abs(angDiff(sd, Math.atan2(P.y - b.y, P.x - b.x))) < 1.6) { const a = Math.atan2(ty - P.y, tx - P.x); S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); next = t + 0.6; }
        else goTo(tx, ty);
      } else if (t > next) { press('attack'); next = t + 0.3; }
      L.flank.dmg = hp0 - b.hp;
      if (t - t0 > 6) { ph = 3; t0 = t; }
      return;
    }
    // in front again: heavy blows till the guard goes, then in while he's open
    if (b.state === 'broken') { if (d > 26) goTo(b.x, b.y + 4); else if (t > next) { press('attack'); next = t + 0.26; } return; }
    const tx = b.x + Math.cos(sd) * 30, ty = b.y + Math.sin(sd) * 26;
    if (Math.hypot(tx - P.x, ty - P.y) > 8) goTo(tx, ty);
    else if (t > next && heavyT < 0) { press('heavy'); S.held.add('heavy'); heavyT = t; next = t + 1.1; }
  };
};
// a line-up to look at him by: the knight, a demon, the Forsworn and a shieldbearer standing (turning through their facings
// after a moment), and a second one on the floor above going through his moves: block, bash, chop, the broken guard
TESTS.shieldlook = function ({ S, press, aimAt }) {
  this.enterDungeon({ px: 430, py: 470, weapon: 'sword' }); this.label = 'TEST  the shieldbearer: a line-up'; this.sub = 'knight, demon, Forsworn, shieldbearer; a second one blocks, bashes, chops, is broken';
  const P = this.player; P.invuln = true; P.face = Math.PI / 2; this.showItems = false;
  const dm = new Demon(458, 470, { dummy: true }), br = new Brute(500, 472, { dummy: true }), sb = new Shieldbearer(548, 470, { dummy: true });
  for (const e of [dm, br, sb]) { e.dummy = true; e.face = Math.PI / 2; this.enemies.push(e); }
  sb.face = Math.PI / 2 - sb.P.off; br.engaged = true;
  const c = new Shieldbearer(480, 385, { dummy: true }); c.dummy = true; c.face = Math.PI / 2 - c.P.off; this.enemies.push(c); this.sb2 = c;
  const seq = ['block', 'bash', 'chop', 'broken', 'block', 'bash', 'chop']; let k = 0, wait = 1.0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(P.x + 30, P.y - 40);
    const f = t < 6 ? null : Math.PI / 2 + Math.floor((t - 6) / 0.8) * Math.PI / 4;
    for (const e of [dm, br, sb]) { e.vx = e.vy = 0; if (f !== null) e.face = f - (e === sb ? sb.P.off : 0); }
    c.vx = c.vy = 0; c.x = 480; c.y = 385;
    if (c.state === 'idle' || c.state === 'chase') { if ((wait -= 1 / 60) <= 0) { const s = seq[k++ % seq.length]; if (s === 'broken') c.breakGuard(this, Math.PI / 2); else if (s === 'block') c.block(this, null, { dmg: 12 }, 0, -Math.PI / 2); else c.begin(s); wait = 0.7; } }
    c.guard.hp = Math.max(c.guard.hp, 10);
  };
};
