// FX — particles, blood, gibs, decals, floating text.
'use strict';

const FX = {
  parts: [], gibs: [], pools: [], texts: [], rings: [], flashes: [],
  level: null, dctx: null,
  reset(level) {
    this.parts.length = 0; this.gibs.length = 0; this.pools.length = 0; this.texts.length = 0; this.rings.length = 0; this.flashes.length = 0;
    this.level = level; this.dctx = level.decalC.getContext('2d');
  },
  // can a decal pixel go here? floor, or a visible wall face
  paintable(px, py) {
    const L = this.level, tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    const t = L.t(tx, ty);
    if (t !== T_WALL) return true;
    return !L.isWall(tx, ty + 1) && (py % TILE) > 2;
  },
  paint(px, py, col, w = 1, h = 1) {
    px = Math.round(px); py = Math.round(py);
    if (!this.paintable(px, py)) return;
    this.dctx.fillStyle = col;
    this.dctx.fillRect(px, py, w, h);
  },

  // ---------------- emitters ----------------
  blood(x, y, z, ang, spread, n, spd = 1, opts = {}) {
    if (!Settings.gore) n = Math.ceil(n / 4);
    for (let i = 0; i < n; i++) {
      const a = ang + rr(-spread, spread);
      const s = rr(30, 170) * spd * (Math.random() < 0.2 ? 1.6 : 1);
      this.parts.push({
        k: 'blood', x: x + rr(-2, 2), y: y + rr(-2, 2), z: z + rr(-3, 3),
        vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.85, vz: rr(20, 110) * (opts.up || 1),
        col: PAL[Math.random() < 0.3 ? 'x3' : Math.random() < 0.65 ? 'x2' : (Math.random() < 0.2 ? 'x4' : 'x1')],
        sz: Math.random() < 0.3 ? 2 : 1, life: 3, trail: Math.random() < 0.35,
      });
    }
    // mist
    for (let i = 0; i < Math.ceil(n / 8); i++) {
      const a = ang + rr(-spread, spread) * 0.6;
      this.parts.push({ k: 'mist', x, y, z, vx: Math.cos(a) * rr(20, 60), vy: Math.sin(a) * rr(20, 60), vz: rr(0, 20), r: rr(2, 4.5), life: rr(0.3, 0.55), max: 0.5 });
    }
  },
  fountain(x, y, z, dur, ang) { // spurting neck/wound
    this.parts.push({ k: 'fountain', x, y, z, life: dur, ang, t: 0 });
  },
  sparks(x, y, ang, n, col = 'e4', spd = 1) {
    for (let i = 0; i < n; i++) {
      const a = ang + rr(-0.9, 0.9), s = rr(80, 260) * spd;
      this.parts.push({ k: 'spark', x, y, z: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rr(0.08, 0.22), col: PAL[col] });
    }
  },
  dust(x, y, n, spd = 1, col) {
    for (let i = 0; i < n; i++) {
      const a = rr(0, TAU), s = rr(5, 30) * spd;
      this.parts.push({ k: 'dust', x: x + rr(-3, 3), y: y + rr(-1, 1), z: rr(0, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.5, vz: rr(5, 20), r: rr(1, 2.5), life: rr(0.3, 0.6), max: 0.6, col: col || PAL.a4 });
    }
  },
  debris(x, y, n, spd = 1) {
    for (let i = 0; i < n; i++) {
      const a = rr(0, TAU), s = rr(30, 120) * spd;
      this.parts.push({ k: 'debris', x, y, z: 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8, vz: rr(60, 160), col: PAL[Math.random() < 0.5 ? 't3' : 't2'], life: 2 });
    }
  },
  embers(x, y, n, spread = 4) {
    for (let i = 0; i < n; i++) this.parts.push({ k: 'ember', x: x + rr(-spread, spread), y: y + rr(-2, 2), z: rr(0, 6), vx: rr(-8, 8), vy: rr(-4, 4), vz: rr(15, 45), life: rr(0.6, 1.6), max: 1.6, col: Math.random() < 0.3 ? PAL.e4 : PAL.e3 });
  },
  smoke(x, y, n, col) {
    for (let i = 0; i < n; i++) this.parts.push({ k: 'smoke', x: x + rr(-6, 6), y: y + rr(-3, 3), z: rr(0, 16), vx: rr(-15, 15), vy: rr(-8, 8), vz: rr(5, 25), r: rr(2, 5), life: rr(0.4, 0.9), max: 0.9, col: col || PAL.d2 });
  },
  glow(x, y, z, n, col) { // magic motes
    for (let i = 0; i < n; i++) { const a = rr(0, TAU), s = rr(10, 60); this.parts.push({ k: 'spark', x, y: y - z, z: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rr(0.2, 0.5), col: col }); }
  },
  pool(x, y, max, rate = 6) {
    if (!Settings.gore) max *= 0.5;
    this.pools.push({ x, y, r: 0.5, max, rate, seed: Math.random() * 1000 });
  },
  text(x, y, s, col, big) { this.texts.push({ x, y, s: String(s), col, life: 0.8, vy: -40, big }); },
  ring(x, y, r0, r1, dur, col, emissive = true) { this.rings.push({ x, y, r0, r1, t: 0, dur, col, emissive }); },
  flash(x, y, r, col, i, dur) { const L = { x, y, r, col, i, flick: 0, shadow: false, life: dur, max: dur }; this.flashes.push(L); return L; },

  // A severed piece: sprite chunk that flies, spins (pre-rotated frames), bleeds, then bakes.
  gib(spr, x, y, z, vx, vy, vz, opts = {}) {
    const rots = opts.rots || buildRotations(spr, 8, opts.px !== undefined ? opts.px : spr.ox, opts.py !== undefined ? opts.py : spr.oy);
    this.gibs.push({ rots, x, y, z, vx, vy, vz, a: opts.a || 0, spin: opts.spin !== undefined ? opts.spin : rr(-14, 14), bleed: opts.bleed !== undefined ? opts.bleed : 1, life: 0, settled: false, flip: !!opts.flip, big: !!opts.big });
  },
  gibBurst(x, y, z, ang, n, spd = 1) {
    for (let i = 0; i < n; i++) {
      const gi = Math.floor(Math.random() * SPR.gibs.length);
      const a = ang + rr(-1.2, 1.2), s = rr(40, 160) * spd;
      this.gibs.push({ rots: SPR.gibRots[gi], x, y, z: z + rr(-4, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8, vz: rr(40, 150), a: rr(0, TAU), spin: rr(-20, 20), bleed: 0.6, life: 0, settled: false });
    }
  },

  // ---------------- update ----------------
  update(dt) {
    const L = this.level;
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt;
      switch (p.k) {
        case 'blood': {
          p.vz -= 420 * dt;
          const ox = p.x, oy = p.y;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (L.wallPx(p.x, p.y)) {
            // splat against wall face at visual height
            const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
            if (!L.isWall(tx, ty + 1)) this.paint(p.x, Math.min(p.y, (ty + 1) * TILE - 1) - p.z * 0.5, p.col, p.sz, p.sz + (Math.random() < 0.4 ? 2 : 0));
            P[i] = P[P.length - 1]; P.pop(); continue;
          }
          if (p.trail && Math.random() < 0.5 && p.z < 12) this.paint(ox, oy, p.col);
          if (p.z <= 0) {
            const sp = Math.hypot(p.vx, p.vy);
            if (sp > 60 && Math.random() < 0.6) { // streak
              const n = Math.min(5, Math.floor(sp / 40));
              for (let j = 0; j < n; j++) this.paint(p.x + p.vx / sp * j, p.y + p.vy / sp * j, p.col);
            } else this.paint(p.x, p.y, p.col, p.sz, p.sz);
            if (p.sz > 1 && Math.random() < 0.5) this.paint(p.x + rr(-2, 2), p.y + rr(-2, 2), PAL.x1);
            P[i] = P[P.length - 1]; P.pop(); continue;
          }
          break;
        }
        case 'fountain': {
          p.t += dt;
          const pulse = Math.sin(p.t * 22) > 0.2;
          if (pulse) this.blood(p.x, p.y, p.z, p.ang + rr(-0.4, 0.4), 0.3, 2, 0.6, { up: 1.6 });
          if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
          break;
        }
        case 'debris': {
          p.vz -= 500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (p.z <= 0) { p.z = 0; p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; if (Math.abs(p.vz) < 15) { this.paint(p.x, p.y, p.col); P[i] = P[P.length - 1]; P.pop(); continue; } }
          if (L.wallPx(p.x, p.y)) { p.vx *= -0.5; p.vy *= -0.5; p.x += p.vx * dt * 2; p.y += p.vy * dt * 2; }
          break;
        }
        default: {
          p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.z += (p.vz || 0) * dt;
          if (p.k === 'spark') { p.vx *= 0.9; p.vy *= 0.9; }
          if (p.k === 'dust' || p.k === 'mist' || p.k === 'smoke') { p.vx *= 0.92; p.vy *= 0.92; p.vz *= 0.95; }
          if (p.k === 'ember') { p.vx += rr(-40, 40) * dt; }
        }
      }
      if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); }
    }
    // gibs
    for (let i = this.gibs.length - 1; i >= 0; i--) {
      const g = this.gibs[i];
      g.life += dt;
      if (!g.settled) {
        g.vz -= 460 * dt;
        const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
        if (L.wallPx(nx, g.y)) { g.vx *= -0.4; if (g.z > 2) this.paint(nx, g.y - g.z * 0.5, PAL.x2, 2, 2); } else g.x = nx;
        if (L.wallPx(g.x, ny)) { g.vy *= -0.4; } else g.y = ny;
        g.z += g.vz * dt; g.a += g.spin * dt;
        if (g.bleed > 0 && Math.random() < 0.55 * g.bleed) {
          if (g.z > 3 && Math.random() < 0.4) this.parts.push({ k: 'blood', x: g.x, y: g.y, z: g.z, vx: rr(-15, 15), vy: rr(-15, 15), vz: rr(0, 20), col: PAL[Math.random() < 0.5 ? 'x2' : 'x3'], sz: 1, life: 2 });
          else this.paint(g.x + rr(-1, 1), g.y + rr(-1, 1), PAL[Math.random() < 0.5 ? 'x2' : 'x1']);
        }
        if (g.z <= 0) {
          g.z = 0;
          if (Math.abs(g.vz) > 40) {
            if (g.big) Audio2.play('splat');
            for (let j = 0; j < 4; j++) this.paint(g.x + rr(-3, 3), g.y + rr(-2, 2), PAL[j % 2 ? 'x2' : 'x3']);
          }
          g.vz *= -0.3; g.vx *= 0.55; g.vy *= 0.55; g.spin *= 0.5;
          if (Math.abs(g.vz) < 18 && Math.hypot(g.vx, g.vy) < 8) {
            g.settled = true;
            if (g.big) this.pool(g.x, g.y + 1, rr(4, 7), 4);
          }
        }
        // ground friction when sliding
        if (g.z <= 0.5) { g.vx *= Math.pow(0.02, dt); g.vy *= Math.pow(0.02, dt); g.spin *= Math.pow(0.05, dt); }
      } else {
        // bake into decal layer & remove
        const r = g.rots[this.rotIndex(g)];
        const s = g.flip ? r.flipped : r;
        this.dctx.drawImage(s.c, Math.round(g.x - s.ox), Math.round(g.y - s.oy));
        this.gibs[i] = this.gibs[this.gibs.length - 1]; this.gibs.pop();
      }
    }
    // pools
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      const r0 = p.r;
      p.r = Math.min(p.max, p.r + dt * p.rate * (1 - p.r / p.max * 0.7));
      // paint new ring
      const steps = Math.ceil(p.r * 8);
      for (let j = 0; j < steps; j++) {
        const a = (j / steps) * TAU;
        const wob = 1 + Math.sin(a * 3 + p.seed) * 0.18 + Math.sin(a * 5 + p.seed * 2) * 0.1;
        for (let rr2 = r0; rr2 <= p.r; rr2 += 0.7) {
          const R = rr2 * wob;
          this.paint(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R * 0.6, PAL[R > p.max * 0.85 ? 'x1' : 'x2']);
        }
      }
      if (p.r >= p.max - 0.05) {
        // glossy highlight
        this.paint(p.x - p.max * 0.3, p.y - p.max * 0.2, PAL.x3, 2, 1);
        this.pools[i] = this.pools[this.pools.length - 1]; this.pools.pop();
      }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.life -= dt; t.y += t.vy * dt; t.vy *= 0.9;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; if (r.t >= r.dur) this.rings.splice(i, 1); }
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.life -= dt; f.i = f.i0 === undefined ? (f.i0 = f.i) : f.i0 * Math.max(0, f.life / f.max); if (f.life <= 0) this.flashes.splice(i, 1); }
  },
  rotIndex(g) { const n = g.rots.length; return ((Math.round(g.a / TAU * n) % n) + n) % n; },

  // ---------------- draw ----------------
  // world-space: ctx already translated by -cam
  drawLit(ctx) {
    for (const p of this.parts) {
      const vy = Math.round(p.y - p.z), vx = Math.round(p.x);
      switch (p.k) {
        case 'blood': ctx.fillStyle = p.col; ctx.fillRect(vx, vy, p.sz, p.sz); break;
        case 'debris': ctx.fillStyle = p.col; ctx.fillRect(vx, vy, 2, 1); break;
        case 'mist': case 'dust': case 'smoke': {
          const a = Math.max(0, p.life / p.max);
          const r = p.r * (p.k === 'mist' ? 1 + (1 - a) : 1 + (1 - a) * 0.8);
          ditherCircle(ctx, vx, vy, r, p.k === 'mist' ? PAL.x2 : p.col, a * (p.k === 'mist' ? 0.7 : 0.5));
          break;
        }
      }
    }
  },
  drawGibs(ctx, shadowsOnly) {
    for (const g of this.gibs) {
      const r = g.rots[this.rotIndex(g)];
      const s = g.flip ? r.flipped : r;
      if (shadowsOnly) {
        if (g.z > 1) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(Math.round(g.x - 2), Math.round(g.y), 4, 1); }
        continue;
      }
      ctx.drawImage(s.c, Math.round(g.x - s.ox), Math.round(g.y - g.z - s.oy));
    }
  },
  drawEmissive(ctx) {
    for (const p of this.parts) {
      const vx = Math.round(p.x), vy = Math.round(p.y - p.z);
      if (p.k === 'spark') {
        ctx.fillStyle = p.col;
        const l = Math.min(4, Math.hypot(p.vx, p.vy) / 50);
        const nx = p.vx / (Math.hypot(p.vx, p.vy) || 1), ny = p.vy / (Math.hypot(p.vx, p.vy) || 1);
        for (let j = 0; j <= l; j++) ctx.fillRect(Math.round(vx - nx * j), Math.round(vy - ny * j), 1, 1);
      } else if (p.k === 'ember') {
        ctx.fillStyle = p.life < 0.3 ? PAL.e1 : p.col; ctx.fillRect(vx, vy, 1, 1);
      }
    }
    for (const r of this.rings) {
      if (!r.emissive) continue;
      const t = r.t / r.dur;
      const rad = lerp(r.r0, r.r1, easeOutCubic(t));
      pixelRing(ctx, r.x, r.y, rad, r.col, t < 0.6 ? 2 : 1, 0.62);
    }
  },
  drawTexts(ctx, camX, camY) {
    for (const t of this.texts) {
      const a = t.life > 0.2 ? 1 : t.life / 0.2;
      ctx.globalAlpha = a;
      drawText(ctx, t.s, Math.round(t.x - camX), Math.round(t.y - camY), t.col, { align: 'center', outline: PAL.k0, scale: t.big ? 2 : 1 });
      ctx.globalAlpha = 1;
    }
  },
};

// dithered translucent circle (crisp pixels, fake alpha via checker density)
function ditherCircle(ctx, cx, cy, r, col, alpha) {
  ctx.fillStyle = col;
  const R = Math.ceil(r);
  const th = alpha;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    if (x * x + y * y > r * r) continue;
    const px = cx + x, py = cy + y;
    const b = Lighting.bayer[((py & 3) * 4) + (px & 3)];
    if (b < th) ctx.fillRect(px, py, 1, 1);
  }
}
// ellipse ring in pixels (top-down perspective squash)
function pixelRing(ctx, cx, cy, r, col, thick = 1, squash = 0.62) {
  ctx.fillStyle = col;
  const n = Math.max(12, Math.ceil(r * 5));
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r * squash);
    ctx.fillRect(x, y, thick, thick > 1 ? 1 : 1);
  }
}
