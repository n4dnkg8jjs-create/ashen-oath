// FEEL — non-blood effects: dust, sparks, impact flashes, slash arcs, afterimages, rings.
'use strict';

const FX = {
  dust: [], sparks: [], impacts: [], arcs: [], ghosts: [], rings: [], marks: [], rakes: [], glints: [], scratches: [], embers: [],
  punch: 0,                                    // a heavy blow's jolt, 1 fading to 0: the shader splits the colours toward the screen's edge
  reset() { for (const k of ['dust', 'sparks', 'impacts', 'arcs', 'ghosts', 'rings', 'marks', 'rakes', 'glints', 'scratches', 'embers']) this[k].length = 0; this.punch = 0; },
  // a colour's lighter (k > 0, toward warm white) or darker (k < 0, toward violet black) neighbour, for two-tone puffs and cooling sparks
  _tones: {},
  tone(col, k) {
    const key = col + k; let v = this._tones[key]; if (v) return v;
    const m = /^#([0-9a-f]{6})$/i.exec(col); if (!m) return (this._tones[key] = col);
    const n = parseInt(m[1], 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255], to = k > 0 ? [255, 240, 214] : [22, 12, 30], a = Math.abs(k);
    v = '#' + c.map((x, i) => Math.min(k > 0 ? 226 : 255, Math.round(x + (to[i] - x) * a)).toString(16).padStart(2, '0')).join('');   // (never lightened to a white that would bloom)
    return (this._tones[key] = v);
  },
  // an ember: a hot mote that drifts up, wavering, and cools as it goes (off demons' cracks, off anything burning)
  ember(x, y, n = 1, spd = 14, col = '#ffb050') {
    for (let k = 0; k < n; k++) this.embers.push({ x: x + rr(-2, 2), y: y + rr(-2, 2), vx: rr(-spd, spd) * 0.6, vy: -rr(spd * 0.5, spd * 1.6), ph: rr(0, TAU), life: rr(0.5, 1.2), max: 1.2, col });
  },
  // a claw rake: points along the talon tip's path (world ground point + height), emitted by its owner, each cooling as it ages
  rake(owner) { const r = { owner, y: owner.y, pts: [], emitting: true }; this.rakes.push(r); return r; },
  // a star glint: 'eye' (a hot orange flare) or 'steel' (a white glint on the talons)
  glint(x, y, size, life, kind) { this.glints.push({ x, y, size, life, kind, t: 0 }); },
  // three claw marks flashing across a body
  scratch(x, y, ang) { this.scratches.push({ x, y, ang, t: 0 }); },
  puff(x, y, n, spd = 30, dir = null, col = '#6e6670') {
    for (let k = 0; k < n; k++) {
      const a = dir === null ? rr(0, TAU) : dir + rr(-0.8, 0.8), s = rr(spd * 0.3, spd);
      const life = rr(0.3, 0.58);
      this.dust.push({ x: x + rr(-2, 2), y: y + rr(-1, 1), z: rr(0, 2), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rr(8, 25), r: rr(1.3, 2.9), life, max: life, col, hi: this.tone(col, 0.3), lo: this.tone(col, -0.38) });
    }
  },
  spark(x, y, dir, n, spd = 200, col = '#fff2c8') {
    // thrown hot and fast, arcing over and falling, cooling from white through their colour to a dull red
    for (let k = 0; k < n; k++) {
      const a = dir + rr(-0.9, 0.9), s = rr(spd * 0.4, spd), life = rr(0.1, 0.3);
      this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - rr(0, 40), life, max: life, col, cool: this.tone(col, -0.45) });
    }
  },
  impact(x, y, ang, big) { this.impacts.push({ x, y, ang, t: 0, big, life: big ? 0.17 : 0.13 }); if (big) this.punch = 1; },
  // the slash mark drawn across a victim at the moment of contact (2-3 frames)
  mark(x, y, ang, len) { this.marks.push({ x, y, ang, len, t: 0 }); },
  arc(o) { this.arcs.push(Object.assign({ t: 0, life: 0.13 }, o)); },
  ghost(draw, life = 0.14) { this.ghosts.push({ draw, t: 0, life }); },
  ring(x, y, r0, r1, life, col) { this.rings.push({ x, y, r0, r1, t: 0, life, col }); },

  update(dt) {
    for (const p of this.dust) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= Math.pow(0.02, dt); p.vy *= Math.pow(0.02, dt); p.vz *= Math.pow(0.1, dt); }
    for (const p of this.sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy = p.vy * 0.9 + 420 * dt; }
    for (const p of this.embers) { p.life -= dt; p.ph += dt * 7; p.x += (p.vx + Math.sin(p.ph) * 9) * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.2, dt); p.vy *= Math.pow(0.45, dt); }
    this.embers = this.embers.filter(p => p.life > 0);
    for (const a of [this.impacts, this.marks, this.arcs, this.ghosts, this.rings, this.glints, this.scratches]) for (const p of a) p.t += dt;
    for (const r of this.rakes) { for (const p of r.pts) p.age += dt; r.pts = r.pts.filter(p => p.age < FX.RAKE_LIFE); if (!r.owner.dead) r.y = r.owner.y; }
    this.rakes = this.rakes.filter(r => r.emitting || r.pts.length);
    this.glints = this.glints.filter(g => g.t < g.life); this.scratches = this.scratches.filter(s => s.t < 0.16);
    this.dust = this.dust.filter(p => p.life > 0); this.sparks = this.sparks.filter(p => p.life > 0);
    this.impacts = this.impacts.filter(p => p.t < p.life); this.marks = this.marks.filter(p => p.t < 0.07);
    this.arcs = this.arcs.filter(p => p.t < p.life); this.ghosts = this.ghosts.filter(p => p.t < p.life); this.rings = this.rings.filter(p => p.t < p.life);
  },
  drawUnder(ctx) {
    for (const g of this.ghosts) { ctx.globalAlpha = (1 - g.t / g.life) * 0.5; g.draw(ctx); }
    ctx.globalAlpha = 1;
    for (const r of this.rings) {
      const k = r.t / r.life, R = lerp(r.r0, r.r1, easeOutCubic(k));
      // a shock ring: a solid band two pixels thick as it bursts out, thinning to a line, then breaking into dashes as it dies
      const n = Math.ceil(R * 6), w = k < 0.3 && Math.abs(r.r1 - r.r0) > 10 ? 2 : 1, gap = k > 0.8 ? 3 : k > 0.55 ? 2 : 0;
      ctx.fillStyle = r.col; ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 * 0.6 : 1;
      for (let i = 0; i < n; i++) {
        if (gap && (i >> 2) % gap) continue;
        const a = i / n * TAU, cx = Math.cos(a), sy = Math.sin(a);
        ctx.fillRect(Math.round(r.x + cx * R), Math.round(r.y + sy * R * 0.6), 1, 1);
        if (w > 1) ctx.fillRect(Math.round(r.x + cx * (R - 1)), Math.round(r.y + sy * (R - 1) * 0.6), 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    for (const p of this.dust) {              // soft see-through puffs (no dither pattern)
      // a little cloud: it swells quickly, then shrinks to nothing; lit from the upper left, a darker underside
      if (!p.hi) { p.hi = this.tone(p.col, 0.3); p.lo = this.tone(p.col, -0.38); }        // (puffs pushed straight onto the list by other systems)
      const k = 1 - p.life / p.max, R = p.r * (k < 0.25 ? 0.8 + k / 0.25 * 0.9 : 1.7 * (1 - Math.pow((k - 0.25) / 0.75, 1.6) * 0.9)), cx = Math.round(p.x), cy = Math.round(p.y - p.z);
      ctx.globalAlpha = k < 0.5 ? 0.78 : 0.78 - (k - 0.5) * 0.7;
      const R0 = Math.floor(R);
      for (let y = -R0; y <= R0; y++) {
        const hw = Math.floor(Math.sqrt(Math.max(0, R * R - y * y)));
        ctx.fillStyle = y >= R0 && R0 > 0 ? p.lo : p.col; ctx.fillRect(cx - hw, cy + y, hw * 2 + 1, 1);
        if (R > 1.6 && y < 0) { const hh = Math.floor(Math.sqrt(Math.max(0, R * R * 0.42 - (y + R * 0.3) * (y + R * 0.3)))); if (hh > 0 || y === -R0) { ctx.fillStyle = p.hi; ctx.fillRect(cx - Math.min(hw, Math.round(R * 0.3) + hh), cy + y, Math.min(hw * 2 + 1, hh + 1), 1); } }
      }
    }
    ctx.globalAlpha = 1;
  },
  drawOver(ctx) {
    // slash arcs: crisp pixel crescents, brightest at the blade edge, eaten from the tail as they fade
    for (const s of this.arcs) this.drawArc(ctx, s);
    for (const p of this.sparks) {
      const f = p.life / p.max, sp = Math.hypot(p.vx, p.vy) || 1, l = Math.min(6, sp / 40);
      for (let j = 0; j <= l; j++) { ctx.fillStyle = j === 0 && f > 0.55 ? '#ffffff' : f > 0.35 && j < l * 0.6 ? p.col : p.cool; ctx.fillRect(Math.round(p.x - p.vx / sp * j), Math.round(p.y - p.vy / sp * j), 1, 1); }
    }
    for (const p of this.embers) {
      const f = p.life / p.max; ctx.fillStyle = f > 0.55 ? p.col : f > 0.25 ? '#d8501c' : '#7a2014';
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    for (const m of this.marks) {
      ctx.fillStyle = m.t < 0.035 ? '#ffffff' : '#ffd9a8';
      const c = Math.cos(m.ang), s = Math.sin(m.ang), L = m.len * (0.6 + m.t / 0.07 * 0.6);
      for (let j = -L; j <= L; j++) { const w = Math.abs(j) < L * 0.4 ? 2 : 1; ctx.fillRect(Math.round(m.x + c * j), Math.round(m.y + s * j), w, w > 1 ? 1 : 1); }
    }
    for (const g of this.glints) {
      // a four-point star that snaps open, holds, then pulls in; diagonals shorter
      const k = g.t / g.life, R = g.size * (k < 0.25 ? 0.5 + k / 0.25 * 0.5 : 1 - (k - 0.25) / 0.75 * 0.85), x = Math.round(g.x), y = Math.round(g.y);
      const core = g.kind === 'eye' ? '#fff0c0' : '#ffffff', ray = g.kind === 'eye' ? (k < 0.5 ? '#ffb040' : '#e0602a') : (k < 0.5 ? '#fff4dc' : '#ffc890');
      ctx.fillStyle = ray;
      for (let j = 1; j <= R; j++) { ctx.fillRect(x + j, y, 1, 1); ctx.fillRect(x - j, y, 1, 1); ctx.fillRect(x, y + j, 1, 1); ctx.fillRect(x, y - j, 1, 1); }
      for (let j = 1; j <= R * 0.4; j++) { ctx.fillRect(x + j, y + j, 1, 1); ctx.fillRect(x - j, y - j, 1, 1); ctx.fillRect(x + j, y - j, 1, 1); ctx.fillRect(x - j, y + j, 1, 1); }
      ctx.fillStyle = core; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3);
    }
    for (const s of this.scratches) {
      // three parallel claw marks raked across the body: white, then hot gold, then a red that fades
      const k = s.t / 0.16, c = Math.cos(s.ang), sn = Math.sin(s.ang), nx = -sn, ny = c;
      ctx.fillStyle = k < 0.12 ? '#fff4e0' : k < 0.5 ? '#ff9a40' : '#c8301c'; ctx.globalAlpha = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
      for (const o of [-3, 0, 3]) {
        const len = (o ? 5 : 6) * Math.min(1, k / 0.2 + 0.4);
        for (let j = -len; j <= len; j++) ctx.fillRect(Math.round(s.x + nx * o + c * j + o * 0.3), Math.round(s.y + ny * o + sn * j), 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    for (const im of this.impacts) {
      // a blow landing: one frame of solid white, a lozenge stretched along the cut; then a four-point star with drawn-in sides
      // that opens out and hollows from the middle (long points along the cut, short ones across it), cooling white to gold
      // to orange, with three streaks thrown on ahead of it. Every pixel is tested against the shape, so it has no holes.
      const k = im.t / im.life, c = Math.cos(im.ang), s = Math.sin(im.ang), x = Math.round(im.x), y = Math.round(im.y), B = im.big ? 1.4 : 1;
      const flash = k < 0.2, u = flash ? 0 : (k - 0.2) / 0.8;
      const RA = flash ? 8 * B : 13 * B * (0.7 + 0.3 * u), RB = flash ? 3.4 * B : RA * 0.55, hole = flash ? 0 : RA * u * 0.8, M = Math.ceil(RA) + 1;
      const WA = (2.6 - 1.6 * u) * B, WB = (2.2 - 1.4 * u) * B;
      ctx.fillStyle = flash || u < 0.3 ? '#ffffff' : u < 0.65 ? '#ffe2a8' : '#f09a48';
      for (let py = -M; py <= M; py++) for (let px = -M; px <= M; px++) {
        const a = Math.abs(px * c + py * s), b = Math.abs(-px * s + py * c);
        let inside;
        if (flash) inside = a / RA + b / RB <= 1;
        else inside = (a < RA && b < WA * Math.pow(1 - a / RA, 1.7) + 0.5 && a >= hole) || (b < RB && a < WB * Math.pow(1 - b / RB, 1.7) + 0.5 && b >= hole * 0.55);
        if (inside) ctx.fillRect(x + px, y + py, 1, 1);
      }
      if (!flash && u < 0.85) for (const o of [-0.55, 0, 0.55]) {
        const a = im.ang + o, ca = Math.cos(a), sa = Math.sin(a), d0 = RA * (0.55 + u * 1.5) * (o ? 0.8 : 1), L = Math.max(1, (o ? 3 : 5) * B * (1 - u));
        for (let j = 0; j < L; j++) ctx.fillRect(Math.round(x + ca * (d0 + j)), Math.round(y + sa * (d0 + j)), 1, 1);
      }
    }
  },
  RAKE_LIFE: 0.2,
  // one side of a rake (the points behind the body, or in front of it): three talon lines, fanned across the path,
  // coloured by age: white-hot at the head, then gold, orange, ember red, a dark red tail
  drawRake(ctx, r, front) {
    const P = r.pts, n = P.length; if (n < 2) return;
    const col = a => a < 0.03 ? '#fffbe8' : a < 0.065 ? '#ffd27a' : a < 0.105 ? '#ff8a2a' : a < 0.15 ? '#d0401c' : '#6e1a12';
    for (let i = 0; i < n - 1; i++) {
      const p = P[i], q = P[i + 1];
      if (!!p.front !== front) continue;
      const x0 = p.x, y0 = p.y - p.h, x1 = q.x, y1 = q.y - q.h, L = Math.hypot(x1 - x0, y1 - y0); if (L < 0.01) continue;
      const nx = -(y1 - y0) / L, ny = (x1 - x0) / L, a = (p.age + q.age) / 2, c = col(a), head = a < 0.05;
      const life = 1 - a / FX.RAKE_LIFE;
      // the smear between the talons: a translucent band, so it reads as one swipe
      ctx.globalAlpha = 0.32 * life; ctx.fillStyle = col(a + 0.04);
      for (const k of [-0.5, 0.5]) {
        const sp = 2.1 + 0.6 * life, ox = nx * k * sp, oy = ny * k * sp;
        for (let j = 0, m = Math.ceil(L * 1.5); j <= m; j++) { const t = j / m; ctx.fillRect(Math.round(x0 + (x1 - x0) * t + ox), Math.round(y0 + (y1 - y0) * t + oy), 1, 1); }
      }
      ctx.globalAlpha = 1;
      for (const k of [-1, 0, 1]) {
        if (k && a > FX.RAKE_LIFE * 0.8) continue;                      // the outer talons' tails go first, so the end tapers
        const sp = 2.1 + 0.6 * life, ox = nx * k * sp, oy = ny * k * sp, w = head && k === 0 ? 2 : 1;
        ctx.fillStyle = c;
        for (let j = 0, m = Math.ceil(L * 1.5); j <= m; j++) { const t = j / m; ctx.fillRect(Math.round(x0 + (x1 - x0) * t + ox - (w - 1) / 2), Math.round(y0 + (y1 - y0) * t + oy - (w - 1) / 2), w, w); }
      }
    }
  },
  // a blade's sweep: a crescent fattest in the middle and drawn to a point at both ends, white along its leading (outer) edge,
  // the weapon's colour through its body, a soft haze just outside it; it thins from the tail as it fades
  drawArc(ctx, s) {
    const k = s.t / s.life, span = angDiff(s.a0, s.a1); if (Math.abs(span) < 0.02) return;
    const R = s.r1, W0 = (s.r1 - s.r0) * 0.62, x0 = Math.floor(s.x - R - 3), x1 = Math.ceil(s.x + R + 3), y0 = Math.floor(s.y - R - 3), y1 = Math.ceil(s.y + R + 3);
    const hot = s.hot, core = '#ffffff', hi = hot ? '#ffe2a8' : '#eef4f8', mid = hot ? '#f09a48' : '#a9bccb', lo = hot ? '#a04a26' : '#66768a';
    const fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - s.x, dy = (y + 0.5 - s.y) / 0.8, d = Math.hypot(dx, dy); if (d > R + 2.5) continue;
      const along = angDiff(s.a0, Math.atan2(dy, dx)) / span; if (along < 0 || along > 1) continue;
      const tail = k * 0.9; if (along < tail) continue;                                  // eaten from the tail
      const u = (along - tail) / (1 - tail), wdt = W0 * Math.pow(Math.sin(Math.PI * Math.min(1, along * 0.92 + 0.04)), 0.7) * (0.35 + 0.65 * u);
      const inner = R - wdt;
      if (d > R) { if (d - R < 2.2 && u > 0.3) { ctx.globalAlpha = 0.22 * fade * (1 - (d - R) / 2.2); ctx.fillStyle = hi; ctx.fillRect(x, y, 1, 1); } continue; }
      if (d < inner) continue;
      const rad = (d - inner) / Math.max(0.5, wdt);
      ctx.globalAlpha = fade * (u < 0.25 ? 0.45 + u * 2.2 : 1);
      ctx.fillStyle = rad > 0.78 && u > 0.35 ? core : rad > 0.5 || u > 0.8 ? hi : rad > 0.22 ? mid : lo;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.globalAlpha = 1;
  },
};
