// FEEL — the Book of Thorns and the Book of Chains (cast from an inventory slot: src/items.js calls Books.use / ready / cdFrac /
// update / drawUnder / draw / reset).
//   THORNS: he opens the book and slams it toward his aim. The floor cracks along the line (a dark seam with a red glow in it,
//     racing out), then black-iron thorns with bone points erupt along it in a fast wave: each bursts up in two or three frames
//     with stone chips and dust, runs through what stands on it (24, lifted and held on the point, bleeding), stands a beat
//     with the blood running down it, cracks and sinks back, leaving broken floor that fades. 7 s to read again.
//   CHAINS: he raises the book and black chains with barbed hooks shoot from its pages to up to four enemies in front of him.
//     They latch (a spark, a clank) and bind: for 2.5 s the bound can't strike, and are dragged in toward him while the chains
//     rattle and strain (proper links, sagging and snapping taut). Then the chains yank tight (a little damage, a pull) and
//     shatter into links that fall and scatter. A boss isn't bound, only slowed. 10 s to read again.
// While he casts he holds the open book (the knight's book pose, driven from here by wrapping Items.beamStep and Items.drawBook).
// The thorns stand in the depth-sorted list (a hazard with items()), the broken floor is drawn under everything.
'use strict';

const Books = {
  CD: { thorns: 7, chains: 10 },
  THORN: { tell: 0.2, speed: 640, reach: 172, step: 12, dmg: 24, hold: 0.7, crack: 0.16, sink: 0.24, scar: 2.6 },
  CHAIN: { n: 4, range: 205, cone: 0.8, speed: 720, bind: 2.5, drag: 17, dmg: 8 },
  cd: { thorns: 0, chains: 0 }, casts: [], chips: [], links: [], scars: [], pose: null, ext: false, t: 0,
  INK: '#07060a',
  IRON: ['#07060a', '#17141c', '#2a2530', '#423b4a', '#6a6274', '#9a92a6'],
  THI: ['#07060a', '#121016', '#1d1a22', '#2c2733', '#453e4e', '#70687c'],
  BONE: ['#4e4638', '#867a62', '#bfb292', '#e6dcc2'],
  BLOOD: ['#3c060c', '#6e0e16', '#9e1a1e', '#c8322a'],
  STONE: ['#141118', '#28232e', '#3e3844', '#5a5360', '#7a7280'],

  reset() {
    for (const c of this.casts) if (c.chains) for (const ch of c.chains) this.free(ch.e);
    this.cd = { thorns: 0, chains: 0 }; this.casts = []; this.chips = []; this.links = []; this.scars = []; this.pose = null;
  },
  ready(k) { return (this.cd[k] || 0) <= 0; },
  cdFrac(k) { return clamp((this.cd[k] || 0) / (this.CD[k] || 1), 0, 1); },
  // is a book of this kind at work now (its thorns standing, its chains holding)? lights the slot
  active(k) { return this.casts.some(C => C.kind === k) || !!(this.pose && this.pose.kind === k); },
  // cast a book: false if it can't be (cooling, he's down, chains with nothing to bind)
  use(kind, G, P) {
    if (!P || !P.alive || !this.ready(kind)) return false;
    const aw = Input.aimWorld && Input.aimWorld(), a = aw && aw.x !== undefined && Math.hypot(aw.x - P.x, aw.y - P.y) > 4 ? Math.atan2(aw.y - P.y, aw.x - P.x) : aw && aw.dir !== undefined ? aw.dir : P.aim === undefined ? P.face : P.aim;
    const ok = kind === 'thorns' ? this.castThorns(G, P, a) : kind === 'chains' ? this.castChains(G, P, a) : false;
    if (ok) { this.cd[kind] = this.CD[kind]; this.layers(G); }
    return ok;
  },
  snd(name, p, o) { if (typeof Audio2 !== 'undefined') Audio2.play(name, p, o); },
  rng(seed) { let s = (seed * 9301 + 49297) % 233280 | 0; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; },

  // ------------------------------------------------------------------ thorns
  castThorns(G, P, a) {
    const T = this.THORN, c = Math.cos(a), s = Math.sin(a), sp = [], slam = 0.13;
    let i = 0;
    for (let d = 20; d <= T.reach; d += T.step + (i % 3 === 1 ? 2 : 0), i++) {
      const j = (i % 2 ? 1 : -1) * (i % 2 ? 4 + ((i * 7) % 3) : 1 + ((i * 7) % 3) * 0.5), x = P.x + c * d - s * j, y = P.y + s * d + c * j * 0.7;
      if (G.arena.solid(x, y) || (G.arena.blocked && G.arena.blocked(x, y, 2))) break;
      const k = d / T.reach, big = 0.75 + 0.35 * Math.sin(Math.min(1, k * 1.25) * Math.PI);          // tallest a little past the middle
      sp.push({ x, y, d, t0: slam + T.tell + d / T.speed, h: Math.round((i % 2 ? 9 + 5 * big : 14 + 11 * big) + ((i * 5) % 4) - (d > T.reach - 30 ? 4 : 0)), seed: (i * 131 + Math.floor(G.time * 60)) % 997,
        lean: clamp(c * 0.8 + (i % 2 ? 0.45 : -0.45), -1.2, 1.2), blood: 0, burst: false, gone: false, held: false, ph: 'wait', jolt: 0 });
    }
    // the seam the thorns come up along: a jagged line out to the last of them (or a short one into the wall)
    const L = sp.length ? sp[sp.length - 1].d + 8 : 24, seam = []; let off = 0;
    const r = this.rng(sp.length ? sp[0].seed : 7);
    for (let d = 10; d <= L; d += 1) { if (r() < 0.35) off = clamp(off + (r() < 0.5 ? -1 : 1), -2, 2); seam.push({ x: P.x + c * d - s * off, y: P.y + s * d + c * off * 0.7, d, br: r() < 0.06 ? (r() < 0.5 ? -1 : 1) : 0 }); }
    this.casts.push({ kind: 'thorns', t: 0, a, slam, spikes: sp, seam, L, hit: new Set(), done: false });
    this.pose = { kind: 'thorns', t: 0, dur: 0.5, a, slam };
    this.snd('bookOpen', 1.05); Cam.shake(0.12);
    return true;
  },
  stepThorns(G, C, dt) {
    const T = this.THORN, P = G.player; C.t += dt;
    if (!C.slammed && C.t >= C.slam) {                             // the book comes down: a thump, and the floor starts to go
      C.slammed = true; Cam.shake(0.35); Cam.kick(C.a, 2);
      const bx = P.x + Math.cos(C.a) * 12, by = P.y + Math.sin(C.a) * 12;
      FX.puff(bx, by, 6, 34, null, '#4a4450'); FX.puff(bx, by, 3, 40, C.a, '#5e5866'); this.chip(bx, by, 2, 4, 60, false); Light.flash(bx, by - 6, 50, '200,50,40', 0.18);
      this.snd('bookSlam', 1, { x: bx, y: by }); this.snd('thornTell', 1, { x: P.x + Math.cos(C.a) * 60, y: P.y + Math.sin(C.a) * 60 });
    }
    C.front = Math.max(0, (C.t - C.slam) / T.tell) * C.L;           // how far the crack has run
    let alive = false, first = true;
    for (const p of C.spikes) {
      const q = C.t - p.t0;
      if (q < 0) {                                                   // the crack has reached it: the floor heaves and smokes a little
        if (C.front > p.d - 4 && !p.pre) { p.pre = true; if (rnd() < 0.6) FX.puff(p.x + rr(-3, 3), p.y, 1, 10, null, '#4a4450'); }
        alive = true; continue;
      }
      const hold = T.hold + (p.held ? 0.25 : 0);
      if (!p.burst) {
        p.burst = true; p.ph = 'up';
        this.burstFX(G, p, C);
        if (first) { first = false; }
        if (!C.rupt) { C.rupt = true; this.snd('thornRupture', 1, { x: P.x + Math.cos(C.a) * Math.min(90, C.L / 2), y: P.y + Math.sin(C.a) * Math.min(90, C.L / 2) }); }
        this.snd('thornBurst', rr(0.9, 1.15) * (1.1 - p.h / 60), { x: p.x, y: p.y, vol: 0.8 });
        this.thornHit(G, p, C);
      }
      if (q < 0.05) p.ext = Math.min(1, q / 0.045 + 0.34);           // up in three frames
      else if (q < 0.05 + hold) { p.ext = 1; p.ph = 'hold'; p.jolt = q < 0.09 ? 1 : 0; }
      else if (q < 0.05 + hold + T.crack) {
        if (p.ph !== 'crack') { p.ph = 'crack'; this.chip(p.x, p.y, p.h * 0.6, 3, 50, true); if (rnd() < 0.5) this.snd('thornCrack', rr(0.9, 1.2), { x: p.x, y: p.y, vol: 0.6 }); }
        p.ext = 1; p.jolt = 0;
      } else if (q < 0.05 + hold + T.crack + T.sink) {
        if (p.ph !== 'sink') { p.ph = 'sink'; FX.puff(p.x, p.y, 3, 18, null, '#4a4450'); if (rnd() < 0.55) this.snd('thornSink', rr(0.9, 1.15), { x: p.x, y: p.y, vol: 0.6 }); }
        const k = (q - 0.05 - hold - T.crack) / T.sink; p.ext = 1 - k * k;
        if (rnd() < dt * 20) this.chip(p.x + rr(-3, 3), p.y, rr(2, 8), 1, 30, true);
      } else { if (!p.gone) { p.gone = true; p.ext = 0; FX.puff(p.x, p.y, 2, 14, null, '#4a4450'); } continue; }
      // blood runs down a thorn that went through something, and drips off it
      if (p.blood > 0 && p.ph !== 'sink') { p.run = Math.min(1, (p.run || 0.25) + dt * 0.5); if (rnd() < dt * 6 * p.blood) Blood.drop(p.x + rr(-1, 1), p.y, rr(2, p.h * 0.6), rr(-8, 8), rr(-4, 4), 0, rr(0.1, 0.25)); }
      alive = true;
    }
    if (!alive && C.t > C.slam + T.tell + 0.2) C.done = true;
  },
  burstFX(G, p, C) {
    const a = C.a;
    this.scars.push({ x: p.x, y: p.y, t: 0, w: 4 + Math.round(p.h / 6), seed: p.seed, life: this.THORN.hold + 0.7 + this.THORN.scar });
    this.chip(p.x, p.y, 2, 7, 95, false); FX.puff(p.x, p.y, 4, 34, null, '#4e4854'); FX.puff(p.x, p.y, 2, 22, a, '#6a6270');
    if (TrapArt && TrapArt.onCam(p.x, p.y)) { Light.flash(p.x, p.y - 8, 30, '190,50,45', 0.1); Cam.shake(0.08); }
  },
  thornHit(G, p, C) {
    const T = this.THORN, P = G.player;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable || C.hit.has(e) || (e.z || 0) > 18) continue;
      const big = e.boss || e.mass >= 50, rad = (e.r || 7) + (big ? 12 : 8);
      if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.15) > rad) continue;
      C.hit.add(e);
      let A = { dmg: T.dmg, kb: 30, heavy: true, death: 'impale', weapon: 'thorns', z: 10 };
      if (typeof Items !== 'undefined' && Items.dmg) A = Items.dmg(A);
      const killed = e.hurt(G, A, -Math.PI / 2, C.a);
      p.blood = 1; p.run = 0.25;
      Blood.spray(e.x, e.y, 10, -Math.PI / 2, 1.3, 16, 110, { vzMin: 100, vzMax: 220 }); Blood.spray(e.x, e.y, 14, C.a, 0.7, 8, 120); Blood.splat(e.x, e.y, 1.8);
      Blood.mistPuff(e.x, e.y, 14, -Math.PI / 2, 4);
      FX.spark(e.x, e.y - 12, -Math.PI / 2, 6, 170, '#e6dcc2'); Light.flash(e.x, e.y - 12, 40, '210,70,60', 0.14);
      G.hitstop = Math.max(G.hitstop, killed ? 6 : 4); Cam.shake(killed ? 0.35 : 0.2);
      this.snd('skewer', rr(0.92, 1.08), { x: e.x, y: e.y });
      if (!killed && !big && (e.mass || 1) < 3) {                    // run through and lifted onto the point, held a beat
        p.held = true; p.h = Math.max(p.h, 27); const b = this.hook(e); b.imp = { t: 0, dur: 0.6, p, z: 10 };
        e.vx = e.vy = 0; e.vz = 0;
      }
    }
  },
  // stone chips thrown up out of the floor (or black flakes off a cracking thorn)
  chip(x, y, z, n, spd, dark) {
    for (let k = 0; k < n; k++) {
      const a = rr(0, TAU), v = rr(spd * 0.3, spd);
      this.chips.push({ x: x + rr(-2, 2), y: y + rr(-1, 1), z, vx: Math.cos(a) * v * 0.6, vy: Math.sin(a) * v * 0.35, vz: rr(spd * 0.6, spd * 1.4), life: rr(0.6, 1.1), big: rnd() < 0.4, dark: dark || rnd() < 0.3, bounce: 0 });
    }
  },

  // ------------------------------------------------------------------ chains
  castChains(G, P, a) {
    const C = this.CHAIN, cand = [];
    for (const e of G.enemies) {
      if (e.dead || e.untargetable || (e.__bk && e.__bk.bind)) continue;
      const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy), off = Math.abs(angDiff(a, Math.atan2(dy, dx)));
      if (d > C.range || (off > C.cone && d > 64)) continue;
      cand.push({ e, s: off * 90 + d * 0.6 });
    }
    if (!cand.length) return false;
    cand.sort((u, v) => u.s - v.s);
    const chains = cand.slice(0, C.n).map((o, k) => ({ e: o.e, st: 'fly', t: -0.16 - k * 0.05, tip: 0, taut: 0, heave: rr(0.2, 0.5), seed: k * 37 + 11, big: !!(o.e.boss || o.e.mass >= 50) }));
    this.casts.push({ kind: 'chains', t: 0, a, chains, done: false });
    this.pose = { kind: 'chains', t: 0, dur: 0.62, a, slam: 0.14 };
    this.snd('bookOpen', 0.95);
    return true;
  },
  // where the chains come from: the open pages while he holds the book, else his belt
  anchor(G) {
    const P = G.player, po = this.pose;
    if (po && po.kind === 'chains' && P.state === 'move' && typeof P.bookPos === 'function') {
      const ob = Items.bang; Items.bang = po.a; const bp = P.bookPos(); Items.bang = ob;
      return { x: bp.x + Math.cos(po.a) * 3, y: bp.y - 2, gy: P.y };
    }
    return { x: P.x + Math.cos(P.face || 0) * 3, y: P.y - P.z - 13, gy: P.y };
  },
  target(e) { const hz = Math.min(e.hitZ || 14, e.boss ? 40 : 22); return { x: e.x, y: e.y - (e.z || 0) - hz }; },
  stepChains(G, C, dt) {
    const K = this.CHAIN, P = G.player, A = this.anchor(G); C.t += dt; C.A = A;
    let alive = false;
    for (const ch of C.chains) {
      if (ch.st === 'gone') continue;
      alive = true; ch.t += dt; const e = ch.e, B = this.target(e), dist = Math.hypot(B.x - A.x, B.y - A.y);
      ch.B = B; ch.L = dist;
      if (ch.st === 'fly') {
        if (ch.t < 0) { ch.tip = 0; continue; }
        if (!ch.thrown) { ch.thrown = true; if (C.chains.indexOf(ch) === 0) this.snd('chainCast', 1, { x: A.x, y: A.gy }); }
        if (e.dead) { this.shatter(G, ch, C, true); continue; }
        ch.tip += K.speed * dt;
        if (ch.tip >= dist) {                                          // the hook bites
          ch.tip = dist; ch.st = 'bound'; ch.t = 0; ch.taut = 1;
          FX.spark(B.x, B.y, Math.atan2(B.y - A.y, B.x - A.x) + Math.PI, 8, 170, '#f0e0c0'); FX.spark(B.x, B.y, -Math.PI / 2, 3, 90, '#ffffff');
          Light.flash(B.x, B.y, 36, '230,210,170', 0.12); e.flashF = 2; e.jitter = 1;
          this.snd('chainLatch', rr(0.94, 1.08), { x: e.x, y: e.y });
          const b = this.hook(e); if (ch.big) b.slow = K.bind + 0.2; else { b.bind = ch; e.cd = Math.max(e.cd || 0, K.bind + 0.6); }
        }
        continue;
      }
      if (ch.st === 'bound') {
        if (e.dead) { this.shatter(G, ch, C, true); continue; }
        // strain: slack, then a heave (snapped taut, the bound jerked toward him), then slack again
        ch.heave -= dt;
        if (ch.heave <= 0) {
          ch.heave = rr(0.42, 0.62); ch.taut = 1; ch.jerk = 0.12;
          if (!ch.big) { const ang = Math.atan2(P.y - e.y, P.x - e.x), far = Math.hypot(P.x - e.x, P.y - e.y) > (e.r || 7) + 34; if (far) { e.vx += Math.cos(ang) * 45; e.vy += Math.sin(ang) * 45; } e.tilt = (Math.cos(ang) >= 0 ? 1 : -1) * 0.18; }
          else e.jitter = 1;
          this.snd('chainStrain', rr(0.9, 1.12), { x: (A.x + e.x) / 2, y: (A.gy + e.y) / 2, vol: 0.75 });
          if (rnd() < 0.5) FX.spark(B.x, B.y, rr(0, TAU), 2, 60, '#c8c0b4');
        }
        ch.jerk = Math.max(0, (ch.jerk || 0) - dt);
        ch.taut = Math.max(ch.jerk > 0 ? 1 : 0, ch.taut - dt * 3.2);
        if (ch.t >= K.bind) { ch.st = 'yank'; ch.t = 0; ch.taut = 1; this.snd('chainYank', 1, { x: e.x, y: e.y }); }
        continue;
      }
      if (ch.st === 'yank') {                                          // drawn bar-tight, then it bites and breaks
        ch.taut = 1; ch.jitter = 1;
        if (ch.t >= 0.12) {
          const ang = Math.atan2(P.y - e.y, P.x - e.x);
          if (!e.dead) {
            let Ad = { dmg: K.dmg, kb: ch.big ? 20 : 170, weapon: 'chains', death: 'sweep', z: e.hitZ || 14 };
            if (typeof Items !== 'undefined' && Items.dmg) Ad = Items.dmg(Ad);
            this.free(e); e.hurt(G, Ad, ang, ang); G.hitstop = Math.max(G.hitstop, 3);
            FX.spark(B.x, B.y, ang, 8, 200, '#e8e0d0');
          }
          this.shatter(G, ch, C, false);
        }
      }
    }
    if (!alive) C.done = true;
  },
  // a chain breaks up: its links fly and fall, scatter and lie a moment, then fade
  shatter(G, ch, C, quiet) {
    const A = C.A || this.anchor(G), B = ch.B || this.target(ch.e), pts = this.curve(A, B, ch, ch.st === 'fly' ? ch.tip : null);
    this.free(ch.e);
    const gy0 = A.gy, gy1 = ch.e.y;
    pts.forEach((q, i) => {
      if (i % 2) return;
      const f = i / Math.max(1, pts.length - 1), gy = lerp(gy0, gy1, f), z = Math.max(1, gy - q.y);
      this.links.push({ x: q.x, y: gy, z, vx: rr(-40, 40) + (i % 4 ? 1 : -1) * 10, vy: rr(-14, 14), vz: rr(10, 80), life: rr(1.1, 1.8), o: i % 4 ? 0 : 1, rot: rnd() < 0.5 });
    });
    FX.spark(B.x, B.y, rr(0, TAU), quiet ? 3 : 7, 150, '#d8d0c4');
    if (!quiet) { Light.flash(B.x, B.y, 30, '220,210,190', 0.1); this.snd('chainBreak', rr(0.95, 1.06), { x: ch.e.x, y: ch.e.y }); }
    else this.snd('chainLinks', 1, { x: ch.e.x, y: ch.e.y, vol: 0.7 });
    ch.st = 'gone';
  },
  // the curve a chain hangs in, screen space: from the anchor to the target (or to the flying tip), sagging under its weight
  // unless drawn taut; a point every 3 px along it, with its direction
  curve(A, B, ch, tip) {
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, len = tip === null || tip === undefined ? L : Math.min(L, tip);
    const ux = dx / L, uy = dy / L, ex = A.x + ux * len, ey = A.y + uy * len;
    const sag = ch.st === 'fly' ? 0 : (1 - ch.taut) * Math.min(20, 4 + L * 0.1), wob = ch.taut > 0.5 && ch.jitter ? (Game.frame % 2 ? 0.6 : -0.6) : 0;
    const pts = [], n = Math.max(2, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const f = i / n, x = lerp(A.x, ex, f), y = lerp(A.y, ey, f) + 4 * sag * f * (1 - f) + wob * Math.sin(f * Math.PI * 3);
      pts.push({ x, y });
    }
    for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; pts[i].a = Math.atan2(b.y - a.y, b.x - a.x); }
    return pts;
  },

  // ------------------------------------------------------------------ holding an enemy (impaled, bound or slowed)
  // its update is taken over for a while (an own-property wrapper round its class's update), and given back after
  hook(e) {
    if (!e.__bk) {
      e.__bk = {};
      e.update = function (dt, G) { return Books.held(this, dt, G); };
    }
    return e.__bk;
  },
  free(e) {
    if (!e || !e.__bk) return;
    const b = e.__bk; b.bind = null; b.slow = 0;
    if (!b.imp) { delete e.__bk; if (Object.prototype.hasOwnProperty.call(e, 'update')) delete e.update; }
  },
  held(e, dt, G) {
    const b = e.__bk, up = Object.getPrototypeOf(e).update;
    if (!b) return up.call(e, dt, G);
    if (b.slow > 0) {                                                 // a boss in chains: everything it does at half speed
      b.slow -= dt; const r = up.call(e, dt * 0.45, G);
      if (b.slow <= 0 && !b.imp) this.free(e);
      return r;
    }
    if (b.bind || b.imp) { if (e.state !== 'stun' || (e.stunT || 0) - (e.t || 0) < 0.15) e.stagger(0.4); e.cd = Math.max(e.cd || 0, 0.4); }
    const r = up.call(e, dt, G);
    if (b.imp) {                                                      // run through on a thorn: lifted onto it and held there
      const I = b.imp, p = I.p; I.t += dt;
      e.x += (p.x - e.x) * Math.min(1, dt * 20); e.y += (p.y - 0.6 - e.y) * Math.min(1, dt * 20);      // (just behind the point: it is drawn through him)
      e.vx = e.vy = 0; e.vz = 0; e.z = I.t < 0.06 ? I.z * I.t / 0.06 : I.z; e.jitter = I.t < 0.3 && Game.frame % 6 < 2 ? 1 : 0;
      if (I.t >= I.dur || p.ph === 'sink' || p.gone) { delete b.imp; e.vz = 30; e.jitter = 0; if (!b.bind && !(b.slow > 0)) this.free(e); }
    } else if (b.bind) {                                              // bound: dragged slowly in toward him, straining against it
      const P = G.player, dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy);
      if (d > (e.r || 7) + (P.r || 7) + 26) { const k = this.CHAIN.drag; e.vx += (dx / d * k - e.vx) * Math.min(1, dt * 6) * 0.5; e.vy += (dy / d * k - e.vy) * Math.min(1, dt * 6) * 0.5; }
      if (b.bind.jerk > 0) e.jitter = Game.frame % 2;
      else if (Game.frame % 9 === 0) e.jitter = 1; else e.jitter = 0;
    }
    return r;
  },

  // ------------------------------------------------------------------ every frame
  layers(G) {
    if (!this.layerS) this.layerS = { ground: false, y: -1e9, update: (dt, G_) => { if (!this.ext) this.step(G_, dt); return this.busy(); }, draw: () => {}, items: (G_, c, list) => this.items(G_, c, list) };
    if (!G.hazards.includes(this.layerS)) G.hazards.push(this.layerS);
  },
  busy() { return !!(this.casts.length || this.chips.length || this.links.length || this.scars.length); },
  update(G, dt) { this.ext = true; this.step(G, dt); },
  step(G, dt) {
    this.t += dt;
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    const P = G.player;
    if (this.pose) {
      const po = this.pose; po.t += dt;
      if (po.t >= po.dur || !P.alive || P.state !== 'move') this.pose = null;
      else { P.face = po.a; P.row = rowOf(po.a); P.slow = Math.max(P.slow || 0, 0.05); }
    }
    for (const C of this.casts) { if (C.kind === 'thorns') this.stepThorns(G, C, dt); else this.stepChains(G, C, dt); }
    if (!P.alive) for (const C of this.casts) if (C.chains) for (const ch of C.chains) if (ch.st !== 'gone') this.shatter(G, ch, C, true);
    this.casts = this.casts.filter(C => !C.done);
    for (const s of this.chips) {
      s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vz -= 520 * dt; s.z += s.vz * dt;
      if (s.z <= 0) { s.z = 0; if (s.vz < -40 && s.bounce < 2) { s.vz *= -0.32; s.bounce++; s.vx *= 0.5; s.vy *= 0.5; } else { s.vz = 0; s.vx *= 0.6; s.vy *= 0.6; } }
    }
    this.chips = this.chips.filter(s => s.life > 0);
    for (const l of this.links) {
      l.life -= dt; l.x += l.vx * dt; l.y += l.vy * dt; l.vz -= 480 * dt; l.z += l.vz * dt;
      if (l.z <= 0) { l.z = 0; if (l.vz < -50 && !l.landed) { l.vz *= -0.35; l.vx *= 0.5; l.vy *= 0.5; l.landed = 1; } else { l.vz = 0; l.vx *= 0.7; l.vy *= 0.7; } }
    }
    this.links = this.links.filter(l => l.life > 0);
    for (const s of this.scars) s.t += dt;
    this.scars = this.scars.filter(s => s.t < s.life);
    if (this.busy() && G.hazards && !G.hazards.includes(this.layerS)) this.layers(G);
  },

  // ------------------------------------------------------------------ drawing
  // a thorn cluster, cached: a tall black-iron thorn with a bone point, leaning, a barb or two, and one or two smaller thorns
  // at its foot. run 0..4: how far the blood has run down it; cracked: a split down it before it sinks
  sprite(p, run, cracked) {
    const key = p.seed + '_' + p.h + '_' + run + '_' + (cracked ? 1 : 0); this._sp = this._sp || {};
    if (this._sp[key]) return this._sp[key];
    const W = 23, H = p.h + 3, cv = makeCanvas(W, H), c = cv.getContext('2d'), I = this.THI, Bn = this.BONE, Bl = this.BLOOD, r = this.rng(p.seed + 3);
    const px = (x, y, col) => { if (x < 0 || y < 0 || x >= W || y >= H) return; c.fillStyle = col; c.fillRect(x, y, 1, 1); };
    const thorn = (cx, h, lean, bw, main) => {                  // rows from the tip down; returns its body pixels for the blood
      const rows = [], base = H - 1;
      for (let k = 0; k < h; k++) {
        const f = k / Math.max(1, h - 1), hw = Math.max(0, bw * Math.pow(f, 1.3)), x = cx + lean * Math.pow(1 - f, 2) * (2 + h / 9);
        rows.push({ y: base - h + 1 + k, x0: Math.round(x - hw), x1: Math.round(x + hw) });
      }
      for (const R of rows) for (let x = R.x0 - 1; x <= R.x1 + 1; x++) px(x, R.y, I[0]);           // the outline
      px(rows[0].x0, rows[0].y - 1, I[0]);
      const red = main ? Math.round(h * [0, 0.18, 0.3, 0.42, 0.52][run]) : (run >= 3 ? Math.round(h * 0.25) : 0);
      rows.forEach((R, k) => {
        const n = R.x1 - R.x0 + 1, bone = k < Math.max(2, Math.round(h * 0.3)), wet = k < red + (((R.x0 * 7 + k) % 3) === 0 ? 1 : 0);
        for (let x = R.x0; x <= R.x1; x++) {
          const i = x - R.x0, side = n === 1 ? 0.5 : i / (n - 1);
          let col = bone ? (side < 0.34 ? Bn[3] : side < 0.67 ? Bn[2] : Bn[1]) : (side < 0.2 ? I[4] : side < 0.55 ? I[3] : side < 0.85 ? I[2] : I[1]);
          if (!bone && n >= 3 && i === 0 && k > h * 0.3) col = I[3];                 // (the lit edge stays one tone: no glint stripe)
          if (bone && k === 0) col = Bn[3];
          if (wet) col = side < 0.34 ? Bl[3] : side < 0.7 ? Bl[2] : Bl[1];
          px(x, R.y, col);
        }
        if (bone && !wet && k === Math.round(h * 0.3) - 1) for (let x = R.x0; x <= R.x1; x++) px(x, R.y + 1, Bn[0]);   // where bone meets iron
      });
      if (red > 1 && main) { const R = rows[Math.min(rows.length - 1, red)]; px(Math.round((R.x0 + R.x1) / 2), R.y + 1, Bl[2]); px(Math.round((R.x0 + R.x1) / 2), R.y + 2, Bl[1]); }   // a runnel below the edge
      return rows;
    };
    const cx = 11;
    // the small thorns at its foot first (behind), then the main one
    const sides = [[cx - 5 - (p.seed % 2), Math.round(p.h * (0.36 + (p.seed % 4) * 0.05)), -1.6, 1.5], [cx + 5, Math.round(p.h * 0.3), 1.5, 1.3]];
    if (p.seed % 3 === 0) sides.push([cx - 2, Math.round(p.h * 0.22), -0.6, 1.1]);
    for (const [x, h, l, bw] of sides) thorn(x, h, l, bw, false);
    const rows = thorn(cx, p.h, p.lean, 1.8 + p.h / 11, true);
    // barbs: a hooked spur off each side, pointing up, on the iron
    for (const [k, s] of [[Math.round(p.h * 0.45), -1], [Math.round(p.h * 0.66), 1]]) {
      const R = rows[Math.min(rows.length - 1, k)]; if (!R) continue; const x = s < 0 ? R.x0 - 1 : R.x1 + 1, y = R.y;
      px(x + s, y - 1, I[0]); px(x + s * 2, y - 2, I[0]); px(x + s, y - 2, I[0]); px(x, y - 1, I[0]); px(x + s * 2, y - 3, I[0]); px(x + s, y, I[0]);
      px(x, y, I[3]); px(x + s, y - 1, I[2]); px(x + s * 2, y - 2, run >= 3 && s > 0 ? Bl[2] : Bn[2]);
    }
    if (cracked) {                                                  // a split running down the iron, a lit lip on one side
      let x = Math.round((rows[Math.round(p.h * 0.3)].x0 + rows[Math.round(p.h * 0.3)].x1) / 2);
      for (let k = Math.round(p.h * 0.3); k < p.h - 2; k++) { const R = rows[k]; if (r() < 0.4) x += r() < 0.5 ? -1 : 1; x = clamp(x, R.x0 + 1, Math.max(R.x0 + 1, R.x1 - 1)); px(x, R.y, I[0]); px(x - 1, R.y, I[5]); }
    }
    return (this._sp[key] = cv);
  },
  // standing things, sorted with the bodies: the thorns, the chains, the links and the chips
  items(G, c, list) {
    for (const C of this.casts) {
      if (C.kind === 'thorns') {
        for (const p of C.spikes) {
          if (!(p.ext > 0) || p.gone) continue;
          list.push([p.y + 0.2, () => {
            const run = p.blood > 0 ? Math.min(4, 1 + Math.floor((p.run || 0) * 3.2)) : 0, S = this.sprite(p, run, p.ph === 'crack' || p.ph === 'sink');
            const vis = Math.max(1, Math.round(S.height * p.ext)), sh = p.ph === 'crack' ? (Game.frame % 2 ? 1 : -1) : 0;
            const x = Math.round(p.x) - 11 + sh, y = Math.round(p.y) + 1 - (p.jolt ? 1 : 0);
            c.drawImage(S, 0, 0, S.width, vis, x, y - vis, S.width, vis);
          }]);
        }
      } else if (C.A) {
        for (const ch of C.chains) {
          if (ch.st === 'gone' || (ch.st === 'fly' && ch.t < 0)) continue;
          list.push([Math.max(C.A.gy, ch.e.y) + 0.6, () => this.drawChain(c, C.A, ch.B || this.target(ch.e), ch)]);
        }
      }
    }
    for (const l of this.links) list.push([l.y, () => this.drawLink(c, l.x, l.y - l.z, l.o ? 0 : Math.PI / 2 + (l.rot ? 0.6 : 0), l.o, Math.min(1, l.life * 2.5))]);
    for (const s of this.chips) list.push([s.y, () => {
      const x = Math.round(s.x), y = Math.round(s.y - s.z), S = this.STONE, I = this.IRON; c.globalAlpha = Math.min(1, s.life * 3);
      if (s.big) { c.fillStyle = s.dark ? I[0] : S[0]; c.fillRect(x - 1, y - 1, 3, 3); c.fillStyle = s.dark ? I[3] : S[3]; c.fillRect(x, y, 1, 1); c.fillStyle = s.dark ? I[2] : S[2]; c.fillRect(x, y - 0, 1, 1); c.fillStyle = s.dark ? I[4] : S[4]; c.fillRect(x - 1 + 1, y - 1 + 1, 1, 1); }
      else { c.fillStyle = s.dark ? I[3] : S[3]; c.fillRect(x, y, 1, 1); }
      c.globalAlpha = 1;
    }]);
  },
  // one link: o = 1 a ring seen flat (an oval with a hole), o = 0 seen edge-on (a short bar), turned to angle a. A link's pixels
  // in its own frame (u along the chain, v across it), each with a tone: 5 lit (its upper edge), 4, 3, 2 in shade
  LINK_O: [[-2, 0, 3], [-1, -1, 5], [0, -1, 5], [1, -1, 4], [2, 0, 3], [1, 1, 2], [0, 1, 2], [-1, 1, 2]],
  LINK_E: [[-1, 0, 4], [0, 0, 5], [1, 0, 3]],
  CHI: ['#060508', '#141218', '#25212b', '#3d3746', '#686072', '#a39bb0'],
  linkPx(x, y, a, o) {
    const P = o ? this.LINK_O : this.LINK_E, ca = Math.cos(a), sa = Math.sin(a), up = Math.abs(sa) > 0.92;
    return P.map(([u, v, k]) => { const vv = up ? -v * Math.sign(sa) : (ca < 0 ? -v : v); return [Math.round(x + u * ca - vv * sa), Math.round(y + u * sa + vv * ca), k]; });
  },
  drawLink(c, x, y, a, o, alpha) {
    const I = this.CHI, pts = this.linkPx(x, y, a, o);
    if (alpha !== undefined) c.globalAlpha = alpha;
    c.fillStyle = I[0]; for (const [px, py] of pts) { c.fillRect(px - 1, py, 3, 1); c.fillRect(px, py - 1, 1, 3); }
    for (const [px, py, k] of pts) { c.fillStyle = I[k]; c.fillRect(px, py, 1, 1); }
    if (o) { c.fillStyle = I[0]; c.fillRect(Math.round(x), Math.round(y), 1, 1); }
    c.globalAlpha = 1;
  },
  drawChain(c, A, B, ch) {
    const pts = this.curve(A, B, ch, ch.st === 'fly' ? ch.tip : null), I = this.CHI, n = pts.length, run = ch.taut > 0.6 ? Math.floor(Game.time * 40) % 7 : -99;
    // the outline under every link first (a one-pixel rim, no corners), so links overlap cleanly; then the links, rings
    // first and the edge-on links through them; a glint runs along a chain drawn taut
    const L = [];
    for (let i = 0; i < n - 1; i++) L.push({ px: this.linkPx(pts[i].x, pts[i].y, pts[i].a, i % 2 === 0 ? 1 : 0), o: i % 2 === 0, q: pts[i], hi: (i + run) % 7 === 0 });
    c.fillStyle = I[0];
    for (const l of L) for (const [x, y] of l.px) { c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3); }
    for (const pass of [true, false]) for (const l of L) {
      if (l.o !== pass) continue;
      for (const [x, y, k] of l.px) { c.fillStyle = I[l.hi ? Math.min(5, k + 1) : k]; c.fillRect(x, y, 1, 1); }
      if (l.o) { c.fillStyle = I[0]; c.fillRect(Math.round(l.q.x), Math.round(l.q.y), 1, 1); }
    }
    // the barbed hook at the end: a heavy shank and a curled point with a barb, bone-pale where it's sharp
    const e = pts[n - 1], a = e.a, ca = Math.cos(a), sa = Math.sin(a), at = (u, v) => [Math.round(e.x + u * ca - v * sa), Math.round(e.y + u * sa + v * ca)];
    const hook = [[0, 0, 3], [1, 0, 3], [2, 0, 3], [3, -1, 4], [4, -1, 4], [4, 0, 3], [4, 1, 2], [3, 2, 2], [2, 2, 1], [1, 3, 9], [-1, 0, 2], [-1, -1, 4], [5, -2, 4], [-2, 1, 9]];
    c.fillStyle = I[0]; for (const [u, v] of hook) { const [x, y] = at(u, v); c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3); }
    for (const [u, v, k] of hook) { const [x, y] = at(u, v); c.fillStyle = k === 9 ? this.BONE[3] : I[k]; c.fillRect(x, y, 1, 1); }
  },
  // on the floor: the seam the thorns come up along, and the broken floor round each one
  drawUnder(c) {
    const S = this.STONE;
    for (const C of this.casts) {
      if (C.kind !== 'thorns' || !C.slammed) continue;
      const fade = C.t > C.slam + this.THORN.tell + 1.4 ? Math.max(0, 1 - (C.t - C.slam - this.THORN.tell - 1.4) / 1.2) : 1; if (fade <= 0) continue;
      const glow = C.t < C.slam + this.THORN.tell + 0.4;
      for (const q of C.seam) {
        if (q.d > C.front) break;
        const x = Math.round(q.x), y = Math.round(q.y);
        c.globalAlpha = fade; c.fillStyle = S[0]; c.fillRect(x, y, 1, 1);
        c.fillStyle = S[4]; if ((q.d | 0) % 3 === 0) c.fillRect(x + 1, y + 1, 1, 1);
        if (q.br) { c.fillStyle = S[0]; c.fillRect(x + q.br, y - 1, 1, 1); c.fillRect(x + q.br * 2, y - 2, 1, 1); }
        if (glow && (q.d | 0) % 2 === 0 && C.front - q.d < 70) { c.fillStyle = (q.d + Game.frame) % 5 < 2 ? '#d84a2a' : '#8a1a14'; c.fillRect(x, y, 1, 1); }
      }
      c.globalAlpha = 1;
    }
    for (const s of this.scars) {                                   // a broken hole, slabs heaved up round it, cracks off it
      const k = s.t > s.life - this.THORN.scar ? 1 - (s.t - (s.life - this.THORN.scar)) / this.THORN.scar : 1, r = this.rng(s.seed), x = Math.round(s.x), y = Math.round(s.y), w = s.w;
      c.globalAlpha = Math.max(0, Math.min(1, k * 1.4));
      for (let j = -2; j <= 2; j++) { const hw = Math.round(w * Math.sqrt(1 - (j / 2.6) ** 2)) + (r() < 0.5 ? 0 : 1); c.fillStyle = Math.abs(j) === 2 ? S[1] : S[0]; c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
      c.fillStyle = S[4]; c.fillRect(x - w + 1, y + 3, w * 2 - 1, 1);                    // the far lip of the hole catches the light
      for (let q = 0; q < 5; q++) {                                  // cracks running off it
        const a = q / 5 * TAU + r() * 0.8, len = 3 + Math.floor(r() * 5); let cx = x + Math.cos(a) * w, cy = y + Math.sin(a) * 2.5;
        for (let i = 0; i < len; i++) { cx += Math.cos(a) + (r() - 0.5) * 0.8; cy += Math.sin(a) * 0.6; c.fillStyle = S[0]; c.fillRect(Math.round(cx), Math.round(cy), 1, 1); }
      }
      for (let q = 0; q < 4; q++) {                                  // heaved slab chips at the rim: an outline, a lit top, a shaded side
        const a = r() * TAU, cx = Math.round(x + Math.cos(a) * (w + 1)), cy = Math.round(y + Math.sin(a) * 3);
        c.fillStyle = S[0]; c.fillRect(cx - 1, cy - 1, 4, 3); c.fillStyle = S[3]; c.fillRect(cx, cy, 2, 1); c.fillStyle = S[2]; c.fillRect(cx, cy + 1, 2, 1);
      }
      c.globalAlpha = 1;
    }
  },
  draw(c) {},
  // the open book in his hands while he casts (Items.drawBook is turned to this): the same tome in its own cover, the thorns'
  // sigil burning red when it's slammed, chains spilling from the pages
  drawBook(c, p, a, t, kind) {
    const T = (typeof Items !== 'undefined' && Items.TOME && Items.TOME[kind]) || { e: '#08080a', mid: '#2e2c34', band: '#8e92a0' }, po = this.pose;
    let px0 = p.x, py0 = p.y;
    if (po && kind === 'thorns') { const k = po.t < po.slam ? po.t / po.slam : Math.max(0, 1 - (po.t - po.slam) / 0.2); px0 += Math.cos(a) * 5 * k; py0 += 4 * k - (po.t < po.slam ? 2 * k : 0); }
    if (po && kind === 'chains' && po.t < po.slam) py0 -= 3 * po.t / po.slam;
    const ux = Math.cos(a), uy = Math.sin(a) * 0.7, vx = -Math.sin(a), vy = Math.cos(a) * 0.7, det = ux * vy - uy * vx || 1e-6, HL = 5.2, HW = 8.2;
    const lit = po && po.t > po.slam * 0.6, sig = kind === 'thorns' ? ['#c8322a', '#ff8a5a'] : ['#8e92a0', '#e4e0d8'];
    for (let pass = 0; pass < 2; pass++) for (let y = -11; y <= 13; y++) for (let x = -12; x <= 12; x++) {
      const yy = y - (pass ? 0 : 2), s_ = (x * vy - yy * vx) / det, w = (ux * yy - uy * x) / det;
      if (Math.abs(s_) > HL || Math.abs(w) > HW) continue;
      let col;
      if (!pass) col = (Math.abs(s_) > HL - 0.9 || Math.abs(w) > HW - 0.9) ? T.e : '#cdbf9c';
      else if (Math.abs(s_) > HL - 1 || Math.abs(w) > HW - 1) col = (Math.abs(s_) > HL - 2.2 && Math.abs(w) > HW - 2.2) ? T.band : T.mid;
      else if (Math.abs(w) < 0.7) col = '#8a7a5c';
      else { const ln = Math.round(s_ + 20) % 2 === 0 && Math.abs(w) > 1.6 && Math.abs(w) < HW - 2.2;
        col = ln ? (lit ? sig[0] : '#8a7a5c') : w * (vx + vy) < 0 ? '#e6dcc0' : '#d2c6a4';
        if (lit && Math.hypot(s_, Math.abs(w) - 3.8) < 1.3) col = sig[1]; }
      c.fillStyle = col; c.fillRect(Math.round(px0) + x, Math.round(py0) + y, 1, 1);
    }
    if (lit && kind === 'thorns') for (let q = 0; q < 4; q++) { const f = (t * 2 + q / 4) % 1; c.globalAlpha = 1 - f; c.fillStyle = q % 2 ? '#c8322a' : '#ff9a6a'; c.fillRect(Math.round(px0 - 5 + q * 3.3 + Math.sin(t * 5 + q) * 1.5), Math.round(py0 - 3 - f * 12), 1, 1); }
    c.globalAlpha = 1;
  },
};

// the cast pose: while a book of these is being read he holds it open (the beam's pose), turned to the cast; the book drawn
// in his hands is this one's
(function () {
  if (typeof Items === 'undefined') return;
  const wrapI = (k, mk) => { if (typeof Items[k] === 'function' && !Items[k].__books) { const f = mk(Items[k]); f.__books = true; Items[k] = f; } };
  wrapI('beamStep', orig => function (G, dt, P) { const r = orig.apply(this, arguments); if (Books.pose && P && P.alive && P.state === 'move') P.bookOut = true; return r; });
  wrapI('drawBook', orig => function (c, p, a, t) {
    const po = Books.pose; if (!po) return orig.apply(this, arguments);
    return Books.drawBook(c, p, po.a, t, po.kind);
  });
  if (typeof Knight !== 'undefined' && !Knight.prototype.draw.__books) {
    const d0 = Knight.prototype.draw, f = function (ctx) {
      const po = Books.pose; if (!po || this !== Game.player) return d0.apply(this, arguments);
      const ob = Items.bang, oo = this.bookOut; Items.bang = po.a; if (this.state === 'move') this.bookOut = true;
      try { return d0.apply(this, arguments); } finally { Items.bang = ob; this.bookOut = oo; }
    };
    f.__books = true; Knight.prototype.draw = f;
  }
})();

// the two books on demons: thorns up a line of three, then chains on four in front of him, then thorns again into the bound
TESTS.books2 = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 420, py: 440 }); this.label = 'TEST  books of thorns and chains'; this.sub = 'thorns along the aim (tell, wave, impale, sink);  chains bind four, drag, yank, shatter';
  const D = (x, y, o) => { const e = new Demon(x, y, Object.assign({ hp: 70 }, o || {})); this.enemies.push(e); return e; };
  for (const [x, y] of [[480, 436], [520, 446], [566, 438]]) D(x, y, { dummy: true });
  let wave2 = [];
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 };
    if (t < 3) aimAt(560, 440);
    at(0.8, 'th', () => Books.use('thorns', this, this.player));
    at(3.0, 'w2', () => { for (const [x, y] of [[520, 390], [540, 470], [500, 500], [470, 380], [560, 430]]) wave2.push(D(x, y, { hp: 60 })); });
    if (t > 3 && t < 9) { const e = wave2.find(e => !e.dead); if (e) aimAt(e.x, e.y); }
    at(3.6, 'ch', () => { this.chainsOk = Books.use('chains', this, this.player); });
    if (t > 8.6) { const e = this.enemies.find(e => !e.dead); if (e) aimAt(e.x, e.y); }
    at(8.7, 'th2', () => { Books.cd.thorns = 0; Books.use('thorns', this, this.player); });
    at(11.5, 'ch2', () => { Books.cd.chains = 0; Books.use('chains', this, this.player); });
  };
};
