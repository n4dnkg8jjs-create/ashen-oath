// FEEL — BLOOD & GORE
//  * Droplets: real 3D arcs (x,y,z), drag, motion streaks; land as directional
//    elongated splats with satellite spatter (like real blood-spatter patterns).
//  * Floor fluid: per-pixel volume grid; blood flows to lower neighbours over the
//    arena's micro-height field (pools settle, creep along grout, finger out),
//    is glossy while wet, thickens and dries to brown over time.
//  * Wall layer: spatter on the wall face + drips that crawl down (stick-slip)
//    and feed the pool at the base.
//  * Mist, pulsing arterial spurts, bloody footprints, smears.
//  * Gibs: rotated chunks that tumble, bounce, bleed, smear and can be kicked.
'use strict';

// ---------------------------------------------------------------- palette
const BL = {
  // fresh, by thickness (thin -> thick) — deep crimson
  film: [56, 8, 12, 150], thin: [84, 12, 16, 235], wet: [98, 14, 18, 255], thick: [80, 10, 14, 255], deep: [60, 6, 10, 255],
  rim: [50, 6, 9, 255], gloss: [150, 46, 42, 255], glint: [180, 92, 80, 255], sheen: [116, 22, 24, 255],
  // drying / dried
  tack: [68, 11, 13, 255], dryFilm: [40, 12, 12, 140], dry: [46, 12, 12, 235], dryThick: [34, 9, 10, 255],
  airHead: '#8c1e1c', air: '#661214', airTail: '#440b0e', mist: '#55100f',
};

// ---------------------------------------------------------------- fluid layer
class FluidLayer {
  constructor(w, h, arena, flowing) {
    this.w = w; this.h = h; this.arena = arena; this.flowing = flowing;
    this.amt = new Float32Array(w * h);
    this.birth = new Float32Array(w * h).fill(-1e9);
    this.isActive = new Uint8Array(w * h);
    this.active = [];
    this.dirtyMark = new Uint8Array(w * h); this.dirty = [];
    this.painted = []; this.isPainted = new Uint8Array(w * h);
    this.delta = new Float32Array(w * h);
    this.canvas = makeCanvas(w, h); this.ctx = this.canvas.getContext('2d');
    this.img = this.ctx.createImageData(w, h);
    this.refreshCursor = 0;
    this.tone = 1;   // brightness multiplier for this layer
  }
  idx(x, y) { x |= 0; y |= 0; return (x < 0 || y < 0 || x >= this.w || y >= this.h) ? -1 : y * this.w + x; }
  canHold(i) {
    if (!this.flowing) return true;
    const x = i % this.w, y = (i / this.w) | 0;
    return !this.arena.solid(x, y);
  }
  deposit(x, y, a, time) {
    const i = this.idx(x, y); if (i < 0 || a <= 0 || !this.canHold(i)) return;
    const old = this.amt[i];
    this.amt[i] = old + a;
    // freshness: new blood re-wets the stain proportionally to how much was added
    const f = a / (old + a);
    this.birth[i] = this.birth[i] < -1e8 ? time : lerp(this.birth[i], time, Math.min(1, f * 1.5));
    this.touch(i);
    if (this.flowing && !this.isActive[i]) { this.isActive[i] = 1; this.active.push(i); }
  }
  take(x, y, frac) {
    const i = this.idx(x, y); if (i < 0) return 0;
    const t = this.amt[i] * frac; this.amt[i] -= t; this.touch(i); return t;
  }
  get(x, y) { const i = this.idx(x, y); return i < 0 ? 0 : this.amt[i]; }
  wetAt(i, time) { return clamp(1 - (time - this.birth[i]) / TUNE.dryTime, 0, 1); }
  touch(i) {
    if (!this.dirtyMark[i]) { this.dirtyMark[i] = 1; this.dirty.push(i); }
    if (!this.isPainted[i]) { this.isPainted[i] = 1; this.painted.push(i); }
    // neighbours' rim/gloss depends on us
    const w = this.w;
    for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < this.amt.length && !this.dirtyMark[j] && this.isPainted[j]) { this.dirtyMark[j] = 1; this.dirty.push(j); }
  }

  // viscous flow over the height field
  step(dt, time) {
    if (!this.flowing || !this.active.length) return;
    const w = this.w, A = this.amt, Hf = this.arena.height, D = this.delta;
    const slopeK = TUNE.slope;
    const list = this.active; this.active = [];
    const touched = [];
    for (const i of list) {
      this.isActive[i] = 0;
      const a = A[i];
      const wet = this.wetAt(i, time);
      // surface tension: thin films and tacky (drying) blood stop moving
      const hold = 0.2 + (1 - wet) * 0.9;
      if (a <= hold || wet <= 0.05) continue;
      const hi = a + Hf[i] * slopeK;
      let tot = 0; const fl = [0, 0, 0, 0]; const nb = [i - 1, i + 1, i - w, i + w];
      for (let k = 0; k < 4; k++) {
        const j = nb[k];
        if (j < 0 || j >= A.length || !this.canHold(j)) continue;
        const d = hi - (A[j] + Hf[j] * slopeK);
        if (d > 0.04) { fl[k] = d; tot += d; }
      }
      if (tot <= 0) continue;
      const rate = 0.32 * TUNE.flow * wet * wet;
      const give = Math.min((a - hold) * 0.5, tot * rate * 0.5);
      if (give < 0.002) continue;
      D[i] -= give; touched.push(i);
      for (let k = 0; k < 4; k++) if (fl[k] > 0) { const j = nb[k]; D[j] += give * fl[k] / tot; touched.push(j); if (this.birth[j] < this.birth[i]) this.birth[j] = lerp(this.birth[j] < -1e8 ? this.birth[i] : this.birth[j], this.birth[i], 0.6); }
    }
    for (const i of touched) {
      if (D[i] === 0) continue;
      A[i] += D[i]; D[i] = 0;
      this.touch(i);
      if (!this.isActive[i]) { this.isActive[i] = 1; this.active.push(i); }
    }
  }

  // pixel colour from thickness, freshness and neighbourhood (rim + gloss on the lit top-left edges)
  shade(i, time) {
    const a = this.amt[i];
    if (a < 0.03) return null;
    const w = this.w, A = this.amt;
    const wet = this.wetAt(i, time);
    const up = A[i - w] || 0, lf = A[i - 1] || 0, dn = A[i + w] || 0, rt = A[i + 1] || 0;
    const edge = (up < 0.04) || (lf < 0.04) || (dn < 0.04) || (rt < 0.04);
    if (wet < 0.3) {   // dried crust
      if (a < 0.16) return BL.dryFilm;
      return a > 1.2 ? BL.dryThick : BL.dry;
    }
    if (wet < 0.55) {  // tacky, darkening, no gloss
      if (a < 0.16) return BL.dryFilm;
      return edge ? BL.rim : (a > 1 ? BL.dryThick : BL.tack);
    }
    if (a < 0.14) return BL.film;
    if (a < 0.35) return edge ? BL.rim : BL.thin;
    // glossy wet pool: highlight just inside the up/left edge, rim on the down/right edge
    if ((up < a - 0.3 || lf < a - 0.45) && a > 0.5) return (up < 0.04 && wet > 0.8) ? BL.gloss : BL.sheen;
    if (edge) return BL.rim;
    const x = i % w, y = (i / w) | 0;
    if (a > 1.1 && wet > 0.75 && ((x * 7 + y * 13) % 29 === 0)) return BL.glint;
    if (a > 2.4) return BL.deep;
    if (a > 1.2) return BL.thick;
    return BL.wet;
  }
  render(time) {
    const d = this.img.data, life = TUNE.bloodLife, fade = TUNE.bloodFade;
    const put = i => {
      const o = i * 4;
      // old stains fade out and are wiped (bloodLife seconds after they were last freshened)
      const age = time - this.birth[i];
      if (age > life + fade && this.amt[i] > 0) { this.amt[i] = 0; this.birth[i] = -1e9; }
      const c = this.shade(i, time);
      if (!c) { d[o + 3] = 0; return; }
      const k = this.tone, f = age > life ? clamp(1 - (age - life) / fade, 0, 1) : 1;
      d[o] = c[0] * k; d[o + 1] = c[1] * k; d[o + 2] = c[2] * k; d[o + 3] = c[3] * f;
    };
    for (const i of this.dirty) { this.dirtyMark[i] = 0; put(i); }
    this.dirty.length = 0;
    // re-shade a slice of all stains every frame so drying and fading progress smoothly; wiped cells leave the list
    const P = this.painted, n = Math.min(P.length, 3000);
    for (let k = 0; k < n && P.length; k++) {
      this.refreshCursor = (this.refreshCursor + 1) % P.length;
      const i = P[this.refreshCursor]; put(i);
      if (this.amt[i] <= 0) { this.isPainted[i] = 0; P[this.refreshCursor] = P[P.length - 1]; P.pop(); }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}

// ---------------------------------------------------------------- gib
class Gib {
  constructor(spr, x, y, z, vx, vy, vz, o = {}) {
    this.spr = spr; this.x = x; this.y = y; this.z = z; this.vx = vx; this.vy = vy; this.vz = vz;
    this.ang = o.ang || 0; this.spin = o.spin !== undefined ? o.spin : rr(-12, 12);
    this.bleed = o.bleed !== undefined ? o.bleed : 1; this.r = o.r || 3; this.mass = o.mass || 1;
    this.flipX = o.flipX || false; this.t = 0; this.rest = false; this.big = !!o.big;
    this.stump = o.stump || null;  // local offset of the bleeding cut (for arterial attachment)
    this.topple = o.topple;        // falling bodies: tip over to this angle like a dead weight
    this.av = 0; this.toppleDelay = o.toppleDelay || 0; this.foot = !!o.foot;
  }
}

// ---------------------------------------------------------------- the system
const Blood = {
  init(arena) {
    this.arena = arena;
    this.floor = new FluidLayer(arena.w, arena.h, arena, true);
    this.wall = new FluidLayer(arena.w, arena.h, arena, false);   // cliff faces + tops (no flow; drips do the running)
    this.wall.tone = 0.85;
    this.drops = []; this.drips = []; this.mist = []; this.gibs = []; this.spurts = []; this.time = 0;
  },
  get count() { return this.drops.length; },

  // ---------- emitters ----------
  drop(x, y, z, vx, vy, vz, vol) {
    if (this.drops.length > 3500) return;
    this.drops.push({ x, y, z, vx, vy, vz, vol, px: x, py: y - z, life: 0 });
  },
  // a directional spray (the core of every hit)
  spray(x, y, z, dir, spread, n, speed, o = {}) {
    n = Math.round(n * TUNE.gore);
    for (let k = 0; k < n; k++) {
      const a = dir + rr(-spread, spread) * (rnd() < 0.7 ? 0.5 : 1);
      const s = speed * rr(0.25, 1.15) * (rnd() < 0.12 ? 1.5 : 1);
      const vol = rnd() < 0.15 ? rr(0.6, 1.2) : rr(0.12, 0.45);
      this.drop(x + rr(-2, 2), y + rr(-1.5, 1.5), z + rr(-2, 2), Math.cos(a) * s, Math.sin(a) * s * 0.9, rr(o.vzMin || 20, o.vzMax || 140), vol * (o.vol || 1));
    }
  },
  mistPuff(x, y, z, dir, n, spd = 40) {
    for (let k = 0; k < n * TUNE.gore; k++) {
      const a = dir + rr(-0.7, 0.7), s = rr(10, spd);
      this.mist.push({ x, y, z: z + rr(-3, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rr(1.5, 3.5), life: rr(0.25, 0.55), max: 0.55 });
    }
  },
  // pulsing arterial fountain (heartbeat), optionally riding a gib/corpse
  arterial(x, y, z, dir, dur, o = {}) {
    this.spurts.push({ x, y, z, dir, t: 0, dur, host: o.host || null, power: o.power || 1, lift: o.lift !== undefined ? o.lift : 1, beat: 0 });
  },
  // instant splat straight onto the floor (impacts, bodies hitting the ground)
  splat(x, y, vol, vx = 0, vy = 0) { this.stamp(x, y, vx, vy, vol); },

  // ---------- floor stamping ----------
  stamp(x, y, vx, vy, vol) {
    const F = this.floor, T = this.time;
    const s = Math.hypot(vx, vy);
    const dx = s > 1 ? vx / s : 1, dy = s > 1 ? vy / s : 0;
    const elong = clamp(s / 60, 0, 3.2);                       // fast drops become long streaks
    const r = (0.85 + Math.sqrt(vol) * 1.6) * TUNE.dropSize;
    const len = r * (1 + elong * 0.9), wid = r / (1 + elong * 0.25);
    const total = vol * 1.6 * TUNE.dropSize * TUNE.dropSize;
    const cells = [];
    const R = Math.ceil(len) + 1;
    for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
      const u = ox * dx + oy * dy, v = -ox * dy + oy * dx;     // along / across travel
      const uu = u >= 0 ? u / len : u / (r * 0.9);              // teardrop: blunt back, tapered front
      const q = uu * uu + (v / (wid * (u > 0 ? 1 - u / len * 0.6 : 1))) ** 2;
      if (q <= 1) cells.push([x + ox, y + oy, 1.15 - q]);
    }
    let sum = 0; for (const c of cells) sum += c[2];
    for (const c of cells) F.deposit(c[0], c[1], total * c[2] / sum, T);
    if (!cells.length) F.deposit(x, y, total, T);
    // satellite spatter thrown ahead of fast drops
    if (elong > 1.2) {
      const n = 1 + Math.floor(rnd() * Math.min(4, elong));
      for (let k = 0; k < n; k++) {
        const d = len + rr(2, 4 + elong * 3), side = rr(-1, 1) * (1 + elong * 0.4);
        F.deposit(x + dx * d - dy * side, y + dy * d + dx * side, rr(0.05, 0.2), T);
      }
    }
  },
  // bloody footprint / drag mark
  // a boot print, not a blob: a rounded sole, a gap under the arch, a square heel, pointing the way he walks; left and right
  // feet fall either side of his line, and the toe prints fainter than the heel as the blood wears off the boot
  print(x, y, ang, a) {
    const c = Math.cos(ang), s = Math.sin(ang), side = (this.footSide = -(this.footSide || 1)) * 2.2;
    const SOLE = [[1, -1], [1, 0], [1, 1], [2, -1], [2, 0], [2, 1], [3, -1], [3, 0], [3, 1], [4, 0], [0, 0], [0, 1], [0, -1]], HEEL = [[-2, -1], [-2, 0], [-2, 1], [-3, -1], [-3, 0], [-3, 1]];
    const seen = new Set();
    for (const [u, v] of SOLE.concat(HEEL)) {
      const px = Math.round(x + u * c - (v + side) * s), py = Math.round(y + (u * s + (v + side) * c) * 0.8), k = px + ',' + py;
      if (seen.has(k)) continue; seen.add(k);
      this.floor.deposit(px, py, a * 1.7 * (u >= 3 ? 0.55 : u <= -2 ? 1 : 0.8), this.time - TUNE.dryTime * 0.3);
    }
  },
  // walking through blood: pick some up, then print it back out over the next steps
  footstep(ent, x, y, ang) {
    const here = this.floor.get(x, y) + this.floor.get(x + 1, y) + this.floor.get(x, y + 1);
    if (here > 0.4) { ent.bloodFeet = Math.min(1.2, (ent.bloodFeet || 0) + here * 0.25); this.floor.take(x, y, 0.15); }
    if ((ent.bloodFeet || 0) > 0.04) {
      this.print(x, y, ang, 0.18 + ent.bloodFeet * 0.35);
      ent.bloodFeet *= 0.78;
    }
  },

  // ---------- update ----------
  update(dt) {
    this.time += dt;
    const A = this.arena, T = this.time;
    // droplets
    const D = this.drops;
    for (let k = D.length - 1; k >= 0; k--) {
      const p = D[k];
      p.px = p.x; p.py = p.y - p.z; p.life += dt;
      const drag = Math.pow(0.55, dt);
      p.vx *= drag; p.vy *= drag;
      p.vz -= 540 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      let dead = false;
      if (A.solid(p.x, p.y)) {
        const f = A.faceHit(p.x, p.y, Math.max(0, p.z));
        if (f && !f.over) {
          // a cliff face: stick at the drop's height, and heavy drops start a drip
          this.wall.deposit(f.x, f.y, p.vol * 2, T); this.wall.deposit(f.x, f.y + 1, p.vol * 0.6, T);
          if (p.vol > 0.25) this.wall.deposit(f.x + (rnd() < 0.5 ? 1 : -1), f.y, p.vol * 0.5, T);
          if (p.vol > 0.3 && rnd() < 0.75) this.drips.push({ x: f.x, y: f.y, foot: f.foot, vol: p.vol * 1.2, v: 0, stick: rr(0, 0.4) });
        } else if (f) this.wall.deposit(f.x, f.y, p.vol, T);       // flew over the lip onto the plateau
        else this.stamp(p.x - p.vx * dt * 2, p.y - p.vy * dt * 2, -p.vx * 0.2, -p.vy * 0.2, p.vol);   // side walls, trunks, rocks: splash at the base
        dead = true;
      } else if (p.z <= 0) {
        const spd = Math.hypot(p.vx, p.vy);
        this.stamp(p.x, p.y, p.vx, p.vy, p.vol);
        // big fast drops crown-splash into a few secondary droplets
        if (p.vol > 0.55 && -p.vz > 160 && rnd() < 0.5) for (let j = 0; j < 3; j++) {
          const a = rr(0, TAU); this.drop(p.x, p.y, 0.5, Math.cos(a) * rr(15, 45) + p.vx * 0.2, Math.sin(a) * rr(15, 45) + p.vy * 0.2, rr(25, 60), p.vol * 0.12);
        }
        dead = true;
      }
      if (dead) { D[k] = D[D.length - 1]; D.pop(); }
    }
    // wall drips: stick-slip crawl down the face, then feed the floor pool
    for (let k = this.drips.length - 1; k >= 0; k--) {
      const d = this.drips[k];
      d.stick -= dt;
      if (d.stick <= 0) {
        d.v = approach(d.v, 10 + d.vol * 14, 40 * dt);
        const ny = d.y + d.v * dt;
        for (let yy = Math.floor(d.y); yy <= Math.floor(ny); yy++) { this.wall.deposit(d.x, yy, 0.18 + d.vol * 0.15, T); d.vol -= 0.012; }
        d.y = ny;
        if (rnd() < dt * 1.2) d.stick = rr(0.1, 0.6);     // catches on mortar
        if (rnd() < dt * 0.4) d.x += rnd() < 0.5 ? -1 : 1;
      }
      if (d.y >= d.foot) { this.stamp(d.x, d.foot + 1, 0, 6, Math.max(0.1, d.vol)); this.drips.splice(k, 1); continue; }
      if (d.vol <= 0.03) this.drips.splice(k, 1);
    }
    // arterial spurts: heartbeat pulses (strong-weak), decaying
    for (let k = this.spurts.length - 1; k >= 0; k--) {
      const s = this.spurts[k]; s.t += dt;
      let x = s.x, y = s.y, z = s.z, dir = s.dir;
      if (s.host) {
        const g = s.host, so = g.stump || { x: 0, y: 0, a: 0 }, q = this.gibPoint(g, so.x, so.y);
        x = q.x; y = g.y; z = Math.max(1, q.z); dir = g.ang + so.a;
        s.dir = dir;
      }
      const life = 1 - s.t / s.dur;
      if (life <= 0) { this.spurts.splice(k, 1); continue; }
      const ph = (s.t * 2.1) % 1;                                  // ~126 bpm
      const pulse = (ph < 0.12 ? 1 : ph > 0.28 && ph < 0.36 ? 0.55 : 0) * life;
      if (pulse > 0) {
        const n = Math.ceil(3 * pulse * s.power * TUNE.gore);
        for (let j = 0; j < n; j++) {
          const a = dir + rr(-0.18, 0.18), sp = rr(70, 150) * (0.4 + pulse * 0.8) * s.power;
          this.drop(x, y, z, Math.cos(a) * sp, Math.sin(a) * sp * 0.85, rr(70, 140) * s.lift * (0.5 + pulse * 0.6), rr(0.25, 0.6));
        }
      } else if (rnd() < 0.5 * life) this.drop(x, y, z, rr(-8, 8), rr(-8, 8), rr(0, 20), 0.2);   // dribble between beats
    }
    // mist
    for (let k = this.mist.length - 1; k >= 0; k--) {
      const m = this.mist[k]; m.life -= dt; m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= 0.9; m.vy *= 0.9; m.z -= 6 * dt;
      if (m.life <= 0) this.mist.splice(k, 1);
    }
    // gibs
    for (const g of this.gibs) this.updateGib(g, dt);
    if (this.gibs.some(g => g.fade === 0)) { const gone = new Set(this.gibs.filter(g => g.fade === 0)); this.gibs = this.gibs.filter(g => !gone.has(g)); this.spurts = this.spurts.filter(s => !gone.has(s.host)); }
    // fluid
    this.floor.step(dt, T);
  },
  updateGib(g, dt) {
    const A = this.arena; g.t += dt;
    if (g.rest && Math.hypot(g.vx, g.vy) < 1) {
      this.bleedResting(g, dt);
      g.restT = (g.restT || 0) + dt;
      if (g.restT > TUNE.bodyLife) g.fade = Math.max(0, 1 - (g.restT - TUNE.bodyLife) / 1.5);
      return;
    }
    g.vz -= 520 * dt;
    const ox = g.x, oy = g.y;
    const col = A.move(g, g.vx * dt, g.vy * dt, g.r * 0.6);
    if (col.hitX) { g.vx *= -0.45; if (g.z > 2) this.stamp(g.x, g.y, 0, 0, 0.3 * g.bleed); }
    if (col.hitY) { g.vy *= -0.45; if (g.z > 2) this.stamp(g.x, g.y, 0, 0, 0.3 * g.bleed); }
    g.z += g.vz * dt;
    if (g.topple !== undefined) {
      if (g.toppleDelay > 0) { g.toppleDelay -= dt; if (g.z <= 0) { g.vx *= Math.pow(0.02, dt); g.vy *= Math.pow(0.02, dt); } }
      else if (Math.abs(g.ang - g.topple) > 0.01) {
        g.av += 13 * dt * Math.sign(g.topple - g.ang);
        g.ang += g.av * dt;
        if ((g.av > 0 && g.ang >= g.topple) || (g.av < 0 && g.ang <= g.topple)) {
          g.ang = g.topple; g.av = 0;
          // the body slaps down: splat where its top lands, dust, a thud
          const reach = g.foot ? g.spr.height * 0.7 : 8, lx = g.x + Math.sign(g.topple) * reach;
          this.stamp(lx, g.y, Math.sign(g.topple) * 40, 0, 1.4 * g.bleed + 0.4);
          FX.puff(lx, g.y, 6, 28); Cam.shake(g.foot ? 0.16 : 0.12); Audio2.play('splat'); Audio2.play('step', 0.5);
          for (let j = 0; j < 10; j++) this.drop(lx, g.y, 2, rr(-60, 60), rr(-40, 40), rr(40, 90), rr(0.2, 0.5));
        }
      }
    } else g.ang += g.spin * dt;
    // bleed in flight: trailing droplets from the cut
    if (g.bleed > 0.05 && rnd() < 30 * dt * g.bleed) this.drop(g.x, g.y, Math.max(1, g.z), g.vx * 0.3 + rr(-15, 15), g.vy * 0.3 + rr(-15, 15), rr(0, 30), rr(0.15, 0.4));
    if (g.z <= 0) {
      g.z = 0;
      if (g.vz < -60) {   // thud: splat + small bounce
        this.stamp(g.x, g.y, g.vx * 0.5, g.vy * 0.5, (0.5 + g.mass * 0.4) * g.bleed + 0.2);
        if (g.big) Audio2.play('splat');
        g.vz = -g.vz * 0.28; g.spin *= 0.6;
        g.vx *= 0.7; g.vy *= 0.7;
      } else {
        g.vz = 0;
        // sliding along the floor: friction + a smear trail
        const sp = Math.hypot(g.vx, g.vy);
        if (sp > 4 && g.bleed > 0.02) {
          const steps = Math.ceil(Math.hypot(g.x - ox, g.y - oy));
          const wide = g.r > 4 ? 1 : 0, nx = -(g.y - oy) / (steps || 1), ny = (g.x - ox) / (steps || 1);
          for (let s = 0; s < steps; s++) {
            const sx = lerp(ox, g.x, s / steps), sy = lerp(oy, g.y, s / steps);
            this.floor.deposit(Math.round(sx), Math.round(sy), 0.12 * g.bleed + 0.05, this.time);
            if (wide) this.floor.deposit(Math.round(sx + nx), Math.round(sy + ny), 0.08 * g.bleed + 0.03, this.time);
          }
        }
        const f = Math.pow(0.004, dt); g.vx *= f; g.vy *= f; g.spin *= Math.pow(0.01, dt);
        if (sp < 3 && (g.topple === undefined || g.ang === g.topple)) { g.rest = true; g.vx = g.vy = 0; }
      }
    }
    g.bleed = Math.max(0, g.bleed - dt * 0.12);
  },
  bleedResting(g, dt) {
    if (g.bleed > 0.02) { if (rnd() < dt * 24 * g.bleed) this.floor.deposit(g.x + rr(-2, 2), g.y + rr(-1, 2), (0.3 + g.mass * 0.25) * g.bleed, this.time); g.bleed -= dt * 0.07; }
  },
  // anything moving through settled gibs kicks them
  kick(x, y, r, vx, vy) {
    for (const g of this.gibs) {
      if (g.z > 4) continue;
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < r + g.r && d > 0.01) {
        const s = Math.hypot(vx, vy);
        if (s < 20) continue;
        const k = 1 / g.mass;
        g.vx += ((g.x - x) / d * s * 0.6 + vx * 0.5) * k; g.vy += ((g.y - y) / d * s * 0.6 + vy * 0.5) * k;
        g.vz = Math.max(g.vz, s * 0.35 * k); g.spin += rr(-10, 10) * k; g.rest = false;
        if (g.bleed > 0) this.stamp(g.x, g.y, vx, vy, 0.3);
      }
    }
  },

  // ---------- draw ----------
  drawFloor(ctx, cx, cy, time) {
    this.floor.render(time); this.wall.render(time);
    ctx.drawImage(this.wall.canvas, -cx, -cy);
    ctx.drawImage(this.floor.canvas, -cx, -cy);
  },
  drawShadows(ctx) {
    ctx.fillStyle = 'rgba(8,4,6,0.45)';
    for (const p of this.drops) if (p.z > 4) ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    for (const g of this.gibs) if (g.z > 1) { ctx.fillRect(Math.round(g.x - g.r * 0.8), Math.round(g.y), Math.round(g.r * 1.6), 2); }
  },
  // a point on a gib (offset from its sprite's centre, unrotated) -> world x and height
  gibPoint(g, lx, ly) {
    const c = Math.cos(g.ang), s = Math.sin(g.ang), h = g.spr.height;
    if (g.foot) { const py = ly - h / 2; return { x: g.x + lx * c - py * s, z: g.z - (lx * s + py * c) }; }
    return { x: g.x + lx * c - ly * s, z: g.z + h / 2 - 1 - (lx * s + ly * c) };
  },
  drawGib(ctx, g) {
    const s = g.spr;
    ctx.save();
    if (g.fade !== undefined) ctx.globalAlpha = g.fade;
    if (g.foot) {      // pivots on its base (legs, standing torsos), so it topples like a dead weight
      ctx.translate(Math.round(g.x), Math.round(g.y - g.z)); ctx.rotate(g.ang);
      if (g.flipX) ctx.scale(-1, 1);
      ctx.drawImage(s, -Math.floor(s.width / 2), -s.height);
    } else {
      ctx.translate(Math.round(g.x), Math.round(g.y - g.z - s.height / 2 + 1)); ctx.rotate(g.ang);
      if (g.flipX) ctx.scale(-1, 1);
      ctx.drawImage(s, -Math.floor(s.width / 2), -Math.floor(s.height / 2));
    }
    ctx.restore();
  },
  drawAir(ctx) {
    // droplets as motion-streaked pixels: dark tail -> bright head
    for (const p of this.drops) {
      const x1 = Math.round(p.x), y1 = Math.round(p.y - p.z), x0 = Math.round(p.px), y0 = Math.round(p.py);
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s = 0; s <= n; s++) {
        const t = n ? s / n : 1;
        ctx.fillStyle = t > 0.8 ? BL.airHead : t > 0.35 ? BL.air : BL.airTail;
        ctx.fillRect(Math.round(lerp(x0, x1, t)), Math.round(lerp(y0, y1, t)), 1, 1);
      }
      if (p.vol > 0.55) { ctx.fillStyle = BL.air; ctx.fillRect(x1, y1 + 1, 1, 1); ctx.fillRect(x1 - 1, y1, 1, 1); }
    }
    // mist: soft, see-through puffs of spray that swell and thin out (a solid core, a fainter rim)
    ctx.fillStyle = BL.mist;
    for (const m of this.mist) {
      const a = m.life / m.max, R = m.r * (1.5 - a * 0.5), cx = Math.round(m.x), cy = Math.round(m.y - m.z);
      for (const [rr_, al] of [[R, 0.22], [R * 0.6, 0.3]]) {
        ctx.globalAlpha = al * a;
        for (let y = -Math.floor(rr_); y <= rr_; y++) { const hw = Math.floor(Math.sqrt(Math.max(0, rr_ * rr_ - y * y))); ctx.fillRect(cx - hw, cy + y, hw * 2 + 1, 1); }
      }
    }
    ctx.globalAlpha = 1;
  },
};
