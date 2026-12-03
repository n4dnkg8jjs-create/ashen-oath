// FEEL — non-blood effects: dust, sparks, impact flashes, slash arcs, afterimages, rings.
'use strict';

const FX = {
  dust: [], sparks: [], impacts: [], arcs: [], ghosts: [], rings: [], marks: [],
  reset() { for (const k of ['dust', 'sparks', 'impacts', 'arcs', 'ghosts', 'rings', 'marks']) this[k].length = 0; },
  puff(x, y, n, spd = 30, dir = null, col = '#6e6670') {
    for (let k = 0; k < n; k++) {
      const a = dir === null ? rr(0, TAU) : dir + rr(-0.8, 0.8), s = rr(spd * 0.3, spd);
      this.dust.push({ x: x + rr(-2, 2), y: y + rr(-1, 1), z: rr(0, 2), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rr(8, 25), r: rr(1.2, 2.6), life: rr(0.25, 0.5), max: 0.5, col });
    }
  },
  spark(x, y, dir, n, spd = 200, col = '#fff2c8') {
    for (let k = 0; k < n; k++) { const a = dir + rr(-0.9, 0.9), s = rr(spd * 0.4, spd); this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rr(0.06, 0.16), col }); }
  },
  impact(x, y, ang, big) { this.impacts.push({ x, y, ang, t: 0, big }); },
  // the slash mark drawn across a victim at the moment of contact (2-3 frames)
  mark(x, y, ang, len) { this.marks.push({ x, y, ang, len, t: 0 }); },
  arc(o) { this.arcs.push(Object.assign({ t: 0, life: 0.09 }, o)); },
  ghost(draw, life = 0.14) { this.ghosts.push({ draw, t: 0, life }); },
  ring(x, y, r0, r1, life, col) { this.rings.push({ x, y, r0, r1, t: 0, life, col }); },

  update(dt) {
    for (const p of this.dust) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= Math.pow(0.02, dt); p.vy *= Math.pow(0.02, dt); p.vz *= Math.pow(0.1, dt); }
    for (const p of this.sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.86; p.vy *= 0.86; }
    for (const a of [this.impacts, this.marks, this.arcs, this.ghosts, this.rings]) for (const p of a) p.t += dt;
    this.dust = this.dust.filter(p => p.life > 0); this.sparks = this.sparks.filter(p => p.life > 0);
    this.impacts = this.impacts.filter(p => p.t < 0.12); this.marks = this.marks.filter(p => p.t < 0.07);
    this.arcs = this.arcs.filter(p => p.t < p.life); this.ghosts = this.ghosts.filter(p => p.t < p.life); this.rings = this.rings.filter(p => p.t < p.life);
  },
  drawUnder(ctx) {
    for (const g of this.ghosts) { ctx.globalAlpha = (1 - g.t / g.life) * 0.5; g.draw(ctx); }
    ctx.globalAlpha = 1;
    for (const r of this.rings) {
      const k = r.t / r.life, R = lerp(r.r0, r.r1, easeOutCubic(k));
      ctx.fillStyle = r.col; const n = Math.ceil(R * 6);
      for (let i = 0; i < n; i++) { if (k > 0.6 && i % 2) continue; const a = i / n * TAU; ctx.fillRect(Math.round(r.x + Math.cos(a) * R), Math.round(r.y + Math.sin(a) * R * 0.6), 1, 1); }
    }
    for (const p of this.dust) {              // soft see-through puffs (no dither pattern)
      const a = p.life / p.max, R = p.r * (1.5 - a * 0.5), cx = Math.round(p.x), cy = Math.round(p.y - p.z);
      ctx.fillStyle = p.col; ctx.globalAlpha = 0.55 * a;
      for (let y = -Math.floor(R); y <= R; y++) { const hw = Math.floor(Math.sqrt(Math.max(0, R * R - y * y))); ctx.fillRect(cx - hw, cy + y, hw * 2 + 1, 1); }
    }
    ctx.globalAlpha = 1;
  },
  drawOver(ctx) {
    // slash arcs: crisp pixel crescents, brightest at the blade edge, eaten from the tail as they fade
    for (const s of this.arcs) this.drawArc(ctx, s);
    for (const p of this.sparks) {
      ctx.fillStyle = p.col; const sp = Math.hypot(p.vx, p.vy), l = Math.min(5, sp / 45);
      for (let j = 0; j <= l; j++) ctx.fillRect(Math.round(p.x - p.vx / sp * j), Math.round(p.y - p.vy / sp * j), 1, 1);
    }
    for (const m of this.marks) {
      ctx.fillStyle = m.t < 0.035 ? '#ffffff' : '#ffd9a8';
      const c = Math.cos(m.ang), s = Math.sin(m.ang), L = m.len * (0.6 + m.t / 0.07 * 0.6);
      for (let j = -L; j <= L; j++) { const w = Math.abs(j) < L * 0.4 ? 2 : 1; ctx.fillRect(Math.round(m.x + c * j), Math.round(m.y + s * j), w, w > 1 ? 1 : 1); }
    }
    for (const im of this.impacts) {
      // 4-point star burst that snaps open then shrinks
      const k = im.t / 0.12, R = (im.big ? 13 : 9) * (k < 0.3 ? k / 0.3 : 1 - (k - 0.3) * 0.9);
      ctx.fillStyle = k < 0.35 ? '#ffffff' : '#ffcf7a';
      for (let q = 0; q < 4; q++) {
        const a = im.ang + q * Math.PI / 2 + Math.PI / 4 * (q % 2 ? 0.0 : 0), len = q % 2 ? R * 0.55 : R;
        for (let j = 0; j < len; j++) { const w = j < len * 0.35 ? 2 : 1; ctx.fillRect(Math.round(im.x + Math.cos(a) * j), Math.round(im.y + Math.sin(a) * j), w, w); }
      }
    }
  },
  drawArc(ctx, s) {
    const k = s.t / s.life;
    const span = angDiff(s.a0, s.a1); if (Math.abs(span) < 0.02) return;
    const R = s.r1, inner = lerp(s.r0, s.r1, 0.35 + k * 0.45);
    const x0 = Math.floor(s.x - R), x1 = Math.ceil(s.x + R), y0 = Math.floor(s.y - R), y1 = Math.ceil(s.y + R);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - s.x, dy = (y + 0.5 - s.y) / 0.8, d = Math.hypot(dx, dy);
      if (d > R || d < inner) continue;
      const rel = angDiff(s.a0, Math.atan2(dy, dx));
      const along = span > 0 ? rel / span : rel / span;
      if (along < k * 0.85 || along > 1.02) continue;           // tail eaten away over time
      const rad = (d - inner) / (R - inner);
      const v = along * 0.7 + rad * 0.5 - k * 0.3;
      ctx.fillStyle = rad > 0.8 && along > 0.55 ? '#ffffff' : v > 0.72 ? (s.hot ? '#ffd28a' : '#dfe8ee') : v > 0.45 ? (s.hot ? '#e08a40' : '#9fb0c0') : (s.hot ? '#8a3a20' : '#5d6a7a');
      ctx.fillRect(x, y, 1, 1);
    }
  },
};
