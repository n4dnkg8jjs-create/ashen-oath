// FEEL — the two bosses: the black ram (8 directions) and the monolith boss (lash + sludge spit), and their entrance.
'use strict';

// Both bosses fight in three stages, at two thirds and one third of their health. A blow can't carry past a stage line: the
// boss stops there, can't be hurt while it gathers itself (a roar, a shockwave that throws the knight back, lesser things
// called in), and comes back faster with something new.
const Staged = {
  stageFloor() { return this.stage >= 3 ? 0 : this.maxHp * (this.stage === 1 ? 0.66 : 0.33); },
  stagedHurt(G, A, cut, away) {
    if (this.state === 'shift') { FX.spark(this.x, this.y - this.hitZ, away + Math.PI, 5, 160); Audio2.play('clang', 0.8); return false; }
    const fl = this.stageFloor(), B = fl > 0 ? Object.assign({}, A, { dmg: Math.max(1, Math.min(A.dmg, this.hp - fl)) }) : A;
    const killed = Enemy.prototype.hurt.call(this, G, B, cut, away);
    if (!killed && fl > 0 && this.hp <= fl + 0.5) this.beginShift(G);
    return killed;
  },
  summon(G, make, n, d0 = 70, d1 = 120) {
    for (let k = 0; k < n; k++) for (let q = 0; q < 20; q++) {
      const a = rr(0, TAU), d = rr(d0, d1), x = this.x + Math.cos(a) * d, y = this.y + Math.sin(a) * d * 0.8, e = make(x, y, k);
      if (!e) break;
      if (!G.arena.blocked(x, y, e.r + 2)) { G.enemies.push(e); RamFX.dust(x, y, 10, 4, 60); FX.puff(x, y, 6, 24, null, '#3a2a44'); break; }
    }
  },
};

// ------------------------------------------------------------------ the hit flash, white-hot
// A boss used to flash a pale grey (a whole silhouette that size in white blooms into a cloud). Now it flashes like the demons,
// but hot rather than white: the first frames the edge of the figure goes white-hot and the body under it a warm glow, then the
// glow cools off the hide in two steps and the hide shows through. The edge is two pixels in from the outline, cached per frame.
const BossFlash = {
  rim(S, col, row) {
    const R = S._rim || (S._rim = {}), key = col + ',' + row; let cv = R[key]; if (cv) return cv;
    const fw = S.fw, fh = S.fh, src = S.frame(col, row), d = src.getContext('2d').getImageData(0, 0, fw, fh).data;
    cv = makeCanvas(fw, fh); const g = cv.getContext('2d'), out = g.createImageData(fw, fh), o = out.data, A = i => d[i * 4 + 3] > 100;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const i = y * fw + x; if (!A(i)) continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, -2], [1, -1], [-1, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= fw || Y >= fh || !A(Y * fw + X)) { edge = true; break; } }
      if (edge) { o[i * 4] = 255; o[i * 4 + 1] = 250; o[i * 4 + 2] = 238; o[i * 4 + 3] = 255; }
    }
    g.putImageData(out, 0, 0); return (R[key] = cv);
  },
  // a single frame's canvas drawn the way Sheet.draw draws a cell (anchor, rotation, squash)
  cell(c, cv, ax, ay, x, y, o, alpha, tintCol) {
    c.globalAlpha = alpha;
    let src = cv;
    if (tintCol) { const k = '_t' + tintCol; src = cv[k] || (cv[k] = silhouetteOf(cv, tintCol)); }
    if (o && (o.rot || (o.sx && o.sx !== 1) || (o.sy && o.sy !== 1))) {
      c.save(); c.translate(Math.round(x), Math.round(y)); if (o.rot) c.rotate(o.rot); c.scale(o.sx || 1, o.sy || 1); c.drawImage(src, -ax, -ay); c.restore();
    } else c.drawImage(src, Math.round(x) - ax, Math.round(y) - ay);
    c.globalAlpha = 1;
  },
  // f: the flash's frames left (4 for a heavy blow, 3 else, counting down each step)
  draw(c, S, col, row, x, y, o, f) {
    if (f <= 0) return;
    const body = S.frame(col, row), rim = this.rim(S, col, row);
    if (f >= 3) { this.cell(c, body, S.ax, S.ay, x, y, o, 0.3, '#ffa860'); this.cell(c, rim, S.ax, S.ay, x, y, o, 1); }
    else if (f === 2) { this.cell(c, body, S.ax, S.ay, x, y, o, 0.2, '#ff7a30'); this.cell(c, rim, S.ax, S.ay, x, y, o, 0.75, '#ffc078'); }
    else this.cell(c, rim, S.ax, S.ay, x, y, o, 0.4, '#ff7a30');
  },
};
function silhouetteOf(cv, col) { const c = makeCanvas(cv.width, cv.height), x = c.getContext('2d'); x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; }

// ------------------------------------------------------------------ the ram's blows on the floor
// Flat-toned pixel art in the floor's own stone, dust browns and the demons' ember for heat; no outline rings. A blow leaves a
// crater: a broken hole, slabs heaved up round it, cracks running out that glow and cool, rubble, a stain that stays a while.
// Stones are thrown up out of it on arcs, each with its shadow, and lie where they land; a dense ring of dust rolls out and
// settles; a pale flash for a frame or two. The roar is a pressure wave: it shoves the dust, the embers and the gibs about it
// outward and drives a band of grit out across the floor. The stomp's rings are the floor heaving: flags lifting in a ring
// that runs outward, dust kicked off its front, cracks left behind.
const STN = ['#120e16', '#2a2430', '#3f3846', '#5a5262', '#7c7484', '#9a92a0'];       // ink, shade, dark, mid, lit, edge
const DUSTC = ['#5e5048', '#7a6a5c', '#97856f'];
const RamFX = {
  rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; },
  puff(x, y, z, vx, vy, vz, r, life, col) { FX.dust.push({ x, y, z, vx, vy, vz, r, life, max: life, col, hi: FX.tone(col, 0.3), lo: FX.tone(col, -0.38) }); },
  // a dense ring of dust thrown out low along the floor: it rolls outward, slows and settles
  dust(x, y, n, R, sp, big = 1) {
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + rr(-0.12, 0.12), r0 = R * rr(0.25, 0.75), s = sp * rr(0.55, 1.1), col = DUSTC[k % 3];
      this.puff(x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 0.6, rr(0, 3), Math.cos(a) * s, Math.sin(a) * s * 0.6, rr(4, 18), rr(2, 3.4) * big, rr(0.6, 1.15), col);
    }
    for (let k = 0; k < n / 3; k++) { const a = rr(0, TAU), r0 = rr(0, R * 0.5); this.puff(x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 0.6, rr(2, 6), Math.cos(a) * sp * 0.15, Math.sin(a) * sp * 0.1, rr(16, 34), rr(2.6, 4) * big, rr(0.9, 1.5), DUSTC[1]); }   // and a cloud hanging over the hole
  },
  // a plume of it rising (a wall struck, a stone come down)
  plume(x, y, n, dir, sp) {
    for (let k = 0; k < n; k++) { const a = dir + rr(-0.9, 0.9), s = rr(sp * 0.3, sp); this.puff(x + rr(-4, 4), y + rr(-2, 2), rr(2, 18), Math.cos(a) * s, Math.sin(a) * s * 0.6, rr(30, 80), rr(2.6, 4.6), rr(0.9, 1.8), DUSTC[k % 3]); }
  },
  // stones thrown up out of the floor on arcs; they bounce once and lie
  stones(G, x, y, n, sp, R = 6, dir = null, spread = Math.PI) {
    for (let k = 0; k < n; k++) {
      const a = dir === null ? rr(0, TAU) : dir + rr(-spread, spread), s = rr(sp * 0.35, sp), r0 = rr(0, R);
      G.hazards.push(new RamStone(x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 0.6, Math.cos(a) * s, Math.sin(a) * s * 0.6, rr(70, 170), rnd() < 0.3 ? 3 : rnd() < 0.6 ? 2 : 1));
    }
  },
  // a pale flat flash for a moment, a little ember thrown off it (the bloom is kept to the sparks' cores)
  flash(G, x, y, R) { G.hazards.push(new FlatFlash(x, y, R)); Light.flash(x, y - 6, R * 5, '255,190,130', 0.12); FX.spark(x, y - 2, -Math.PI / 2, Math.round(R / 2), 170, '#ffb060'); },
  // the whole of a heavy blow on the floor: the crater, the stone, the dust, the flash. k: how big (1 a smash, ~1.6 the leap)
  blow(G, x, y, k = 1, o = {}) {
    G.decals.push(new Crater(x, y, Math.round(11 * k), o));
    this.flash(G, x, y, 8 * k); this.stones(G, x, y, Math.round(9 * k), 95 * k, 5 * k); this.dust(x, y, Math.round(26 * k), 10 * k, 115 * k, k > 1.2 ? 1.2 : 1);
  },
  // the roar: a pressure wave out from (x, y). What is loose on the floor about it is driven outward; a band of grit runs out
  roar(G, x, y, R = 150, k = 1) {
    const shove = (p, f) => { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy); if (d < R && d > 0.5) { const s = f * (1 - d / R); p.vx += dx / d * s; p.vy += dy / d * s * 0.7; return true; } return false; };
    for (const p of FX.dust) shove(p, 240 * k); for (const p of FX.embers) shove(p, 200 * k); for (const p of FX.sparks) shove(p, 160 * k);
    if (typeof Blood !== 'undefined') { for (const p of Blood.drops || []) shove(p, 120 * k); for (const g of Blood.gibs) { if (!g.big && shove(g, 140 * k / (g.mass || 1))) { g.vz = (g.vz || 0) + 40 * k; g.rest = false; } } }
    for (let n = 0; n < 30 * k; n++) { const a = n / (30 * k) * TAU + rr(-0.08, 0.08), s = rr(170, 260) * k, c = DUSTC[n % 3]; this.puff(x + Math.cos(a) * 14, y + Math.sin(a) * 9, rr(0, 6), Math.cos(a) * s, Math.sin(a) * s * 0.6, rr(2, 12), rr(1.6, 2.8), rr(0.45, 0.8), c); }
    G.hazards.push(new PressureWave(x, y, R * 1.1, k)); FX.punch = Math.max(FX.punch, 0.5 * k);
  },
};
// a thrown stone: a chip of flag in three tones, tumbling; its shadow on the floor under it. It bounces once and lies.
class RamStone {
  constructor(x, y, vx, vy, vz, s) { this.x = x; this.y = y; this.z = 2; this.vx = vx; this.vy = vy; this.vz = vz; this.s = s; this.b = 0; this.t = 0; this.rest = false; this.ph = (rnd() * 4) | 0; this.life = rr(10, 14); }
  update(dt) {
    this.t += dt;
    if (!this.rest) {
      this.vz -= 520 * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
      if (Game.arena.solid(this.x, this.y)) { this.vx *= -0.4; this.vy *= -0.4; this.x += this.vx * dt * 2; this.y += this.vy * dt * 2; }
      if (this.z <= 0) { this.z = 0; if (this.b++ < 1 && this.vz < -60) { this.vz *= -0.32; this.vx *= 0.45; this.vy *= 0.45; } else { this.rest = true; } }
    }
    return this.t < this.life;
  }
  get ground() { return this.rest; }
  draw(c) {
    const f = clamp((this.life - this.t) / 1.5, 0, 1); if (f < 1) c.globalAlpha = f;
    const x = Math.round(this.x), y = Math.round(this.y), s = this.s, z = Math.round(this.z);
    if (!this.rest) { c.fillStyle = 'rgba(10,6,12,0.4)'; c.fillRect(x - 1, y, s + 2, 1); }                       // its shadow under it
    const sy = y - z - s, ph = this.rest ? this.ph : (this.ph + Math.floor(this.t * 14)) % 4;
    if (this.rest && s === 1) { c.fillStyle = STN[0]; c.fillRect(x, y, 2, 1); c.fillStyle = STN[4]; c.fillRect(x, y - 1, 2, 1); c.globalAlpha = 1; return; }      // a chip lying flat
    if (this.rest) { c.fillStyle = STN[0]; c.fillRect(x, sy + s, s + 1, 1); c.fillRect(x + s, sy, 1, s); }       // lying: its shadow side only
    else { c.fillStyle = STN[0]; c.fillRect(x - 1, sy - 1, s + 2, s + 2); }
    c.fillStyle = STN[3]; c.fillRect(x, sy, s, s);
    c.fillStyle = STN[4]; if (ph % 2 === 0) c.fillRect(x, sy, s, 1); else c.fillRect(x, sy, 1, s);
    if (s > 1) { c.fillStyle = STN[2]; if (ph < 2) c.fillRect(x + s - 1, sy + 1, 1, s - 1); else c.fillRect(x + 1, sy + s - 1, s - 1, 1); }
    c.globalAlpha = 1;
  }
}
// the flash where a blow lands: a squashed lozenge of pale dust-light for two frames, then a broken one, then gone
class FlatFlash {
  constructor(x, y, R) { this.x = x; this.y = y; this.R = R; this.t = 0; this.ground = true; }
  update(dt) { this.t += dt; return this.t < 0.1; }
  draw(c) {
    const k = this.t / 0.1, R = this.R * (1 + k * 0.6), x = Math.round(this.x), y = Math.round(this.y), ry = Math.max(1, Math.round(R * 0.4));
    for (let j = -ry; j <= ry; j++) {
      const hw = Math.round(R * (1 - Math.abs(j) / (ry + 0.5))); if (hw <= 0) continue;
      if (k < 0.45) { c.fillStyle = Math.abs(j) < ry * 0.5 && k < 0.25 ? '#f6ead0' : '#d8b88c'; c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
      else { c.fillStyle = '#b8966e'; for (let i = -hw; i <= hw; i += 3) if ((i + j * 2 + 99) % 5 < 2) c.fillRect(x + i, y + j, 2, 1); }
    }
  }
}
// the crater: drawn once into its own canvas (the broken hole, the heaved slabs, the cracks, the rubble, the stain), the cracks'
// glow painted over it while it is hot. It stays a while, then fades.
class Crater {
  constructor(x, y, R, o = {}) {
    this.x = x; this.y = y; this.R = R; this.t = 0; this.life = o.life || 10; this.hot = o.hot === undefined ? 1.1 : o.hot; this.hole = o.hole !== false;
    const r = RamFX.rng(((x * 73856093) ^ (y * 19349663)) & 0xffffff), W_ = R * 5 + 8, H_ = R * 3 + 8, cx = W_ / 2 | 0, cy = H_ / 2 | 0;
    this.cx = cx; this.cy = cy; const cv = this.cv = makeCanvas(W_, H_), g = cv.getContext('2d'), P = (px, py, col) => { g.fillStyle = col; g.fillRect(px, py, 1, 1); };
    // the stain of the blow, two flat tones
    for (const [k, a] of [[1.25, 0.16], [0.85, 0.16]]) { const rx = R * k, ry = rx * 0.5; g.fillStyle = `rgba(14,8,12,${a})`; for (let j = -Math.floor(ry); j <= ry; j++) { const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))); g.fillRect(cx - hw, cy + j, hw * 2 + 1, 1); } }
    // the cracks: from the rim outward, jagged, with branches; their chipped lower lip catches the light
    this.seg = []; const hr = this.hole ? Math.max(3, Math.round(R * 0.62)) + 2 : R * 0.15, n = 7 + ((r() * 3) | 0);
    for (let q = 0; q < n; q++) {
      let a = q / n * TAU + (r() - 0.5) * 0.6, px = Math.cos(a) * hr, py = Math.sin(a) * hr * 0.5, d = 0, L = R * (0.9 + r() * 0.9);
      while (d < L) {
        const st = 2 + r() * 3, nx = px + Math.cos(a) * st, ny = py + Math.sin(a) * st * 0.55, m = Math.max(1, Math.round(Math.max(Math.abs(nx - px), Math.abs(ny - py))));
        for (let i = 0; i <= m; i++) { const X = Math.round(cx + lerp(px, nx, i / m)), Y = Math.round(cy + lerp(py, ny, i / m)); if ((X + Y) % 2) P(X, Y + 1, STN[4]); this.seg.push([X - cx, Y - cy, d / L]); }
        px = nx; py = ny; d += st; a += (r() - 0.5) * 1.1;
        if (r() < 0.22) { let bx = px, by = py; const b = a + (r() < 0.5 ? 1 : -1); for (let i = 0; i < 3; i++) { bx += Math.cos(b) * 1.5; by += Math.sin(b) * 0.8; P(Math.round(cx + bx), Math.round(cy + by), STN[0]); } }
      }
    }
    for (const [X, Y] of this.seg) P(cx + X, cy + Y, STN[0]);
    if (this.hole) {
      // slabs heaved up round the rim (behind the hole first): an outline, a lit top, a dark broken face toward the hole
      const rx = Math.max(3, Math.round(R * 0.62)), ry = Math.max(2, Math.round(rx * 0.5)), sl = [];
      for (const a of [Math.PI + (r() - 0.5) * 0.5, (r() - 0.5) * 0.5, Math.PI * (0.35 + r() * 0.3)]) sl.push([a, Math.round(cx + Math.cos(a) * (rx + 3) - 2), Math.round(cy + Math.sin(a) * (ry + 2)), 4 + ((r() * 2) | 0)]);
      const slab = ([a, sx, sy, w]) => { g.fillStyle = STN[0]; g.fillRect(sx - 1, sy - 2, w + 2, 4); g.fillRect(sx, sy - 3, w - 1, 1); g.fillStyle = STN[4]; g.fillRect(sx, sy - 2, w - 1, 1); g.fillStyle = STN[3]; g.fillRect(sx, sy - 1, w, 1); g.fillStyle = STN[5]; g.fillRect(sx, sy - 2, 1, 1); };
      for (const q of sl) if (Math.sin(q[0]) < 0) slab(q);
      // the hole: an outline, the far wall showing lit inside it, the bottom of it dark, the near lip catching the light
      for (let j = -ry; j <= ry; j++) {
        const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))), jl = (r() * 2) | 0, jr = (r() * 2) | 0; g.fillStyle = STN[0]; g.fillRect(cx - hw - 1 - jl, cy + j, hw * 2 + 3 + jl + jr, 1);
        if (hw > 0 && Math.abs(j) < ry) { g.fillStyle = j < -ry * 0.3 ? STN[2] : '#0a080c'; g.fillRect(cx - hw - jl + 1, cy + j, hw * 2 - 1 + jl + jr, 1); }
      }
      g.fillStyle = STN[3]; g.fillRect(cx - rx + 2, cy - ry + 1, Math.max(1, rx), 1);
      g.fillStyle = STN[5]; g.fillRect(cx - rx + 1, cy + ry + 1, rx * 2 - 1, 1);
      for (const q of sl) if (Math.sin(q[0]) >= 0) slab(q);
    }
    for (let q = 0; q < R * 1.6; q++) { const a = r() * TAU, d = R * (0.5 + r() * 0.9), X = Math.round(cx + Math.cos(a) * d), Y = Math.round(cy + Math.sin(a) * d * 0.5); P(X, Y, STN[1]); if (r() < 0.4) P(X + 1, Y, STN[3]); }   // grit and chips
  }
  update(dt) { this.t += dt; return this.t < this.life; }
  draw(c) {
    const f = clamp((this.life - this.t) / 2, 0, 1); c.globalAlpha = f;
    c.drawImage(this.cv, Math.round(this.x) - this.cx, Math.round(this.y) - this.cy);
    const h = 1 - this.t / this.hot;
    if (h > 0) for (const [X, Y, d] of this.seg) {                     // hot from the blow: the cracks glow from the hole out, then cool
      if (d > 0.35 + 0.65 * h) continue;
      c.fillStyle = h > 0.7 && d < 0.4 ? '#ffc070' : h > 0.4 ? '#e0642a' : '#8a2a14'; c.fillRect(Math.round(this.x) + X, Math.round(this.y) + Y, 1, 1);
    }
    c.globalAlpha = 1;
  }
}
// the roar's pressure: a band of grit driven out across the floor, thin dust streaks pointing the way it goes
class PressureWave {
  constructor(x, y, R, k) { this.x = x; this.y = y; this.R = R; this.k = k; this.t = 0; this.T = 0.55; this.ground = true; this.a = []; for (let i = 0; i < 120 * k; i++) this.a.push([rr(0, TAU), rr(0.8, 1.05), (rnd() * 3) | 0]); }
  update(dt, G) {
    this.t += dt; const u = this.t / this.T, R = this.R * easeOutCubic(u);
    // dust whipped up off the floor where the front passes, and the stones lying about it rolled away
    for (let n = 0; n < 7 * this.k; n++) { const a = rr(0, TAU), r = R * rr(0.9, 1.02); RamFX.puff(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r * 0.6, rr(0, 3), Math.cos(a) * 90, Math.sin(a) * 54, rr(8, 30), rr(1.6, 2.8) * (1 - u * 0.5), rr(0.35, 0.6), DUSTC[n % 3]); }
    for (const h of G.hazards) if (h instanceof RamStone && h.rest) { const dx = h.x - this.x, dy = h.y - this.y, d = Math.hypot(dx, dy / 0.6); if (Math.abs(d - R) < 8 && d > 1) { h.rest = false; h.b = 1; h.vx = dx / d * 70; h.vy = dy / d * 40; h.vz = rr(20, 50); } }
    return this.t < this.T;
  }
  draw(c) {
    const u = this.t / this.T, R = this.R * easeOutCubic(u), L = Math.max(2, Math.round(9 * (1 - u))), f = 1 - u * u;
    for (const [a, m, k] of this.a) {
      const r = R * m, ca = Math.cos(a), sa = Math.sin(a); c.globalAlpha = 0.9 * f;
      for (let j = 0; j < L; j++) { c.fillStyle = j < 2 ? DUSTC[2] : DUSTC[k === 2 ? 1 : k]; c.fillRect(Math.round(this.x + ca * (r - j * 1.6)), Math.round(this.y + sa * (r - j * 1.6) * 0.6), 1, 1); }
    }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ what a boss shakes loose
// A stone from the vault: its shadow on the floor and a ring of marks show where it will come down (the ring blinks hot
// just before), it tumbles down, smashes and lies as rubble for a while. dmg 0: only for show (a roar's).
const ROCKC = { ink: '#120e16', d: '#3c3442', m: '#5e5462', l: '#857a86', hi: '#a89ca4' };
class RamRock {
  constructor(x, y, delay = 0, o = {}) {
    this.x = x; this.y = y; this.t = -delay; this.T = o.T || 0.95; this.Z0 = o.z || 170; this.dmg = o.dmg === undefined ? 14 : o.dmg; this.R = o.R || 10;
    this.big = o.big !== undefined ? o.big : rnd() < 0.4; this.shape = (rnd() * 3) | 0; this.state = 'fall'; this.rest = 0; this.ph = rr(0, TAU);
    this.chips = []; this.marked = o.mark !== false;
  }
  get z() { const u = clamp(this.t / this.T, 0, 1); return this.Z0 * (1 - u * u); }
  // its ground part (the shadow, the mark): drawn under everything standing
  under() { const R = this; return { ground: true, update: () => R.state !== 'gone', draw: c => R.drawUnder(c) }; }
  update(dt, G) {
    this.t += dt;
    if (this.state === 'fall' && this.t >= this.T) {
      this.state = 'rest'; const P = G.player, near = Math.hypot(P.x - this.x, P.y - this.y) < 260;
      FX.puff(this.x, this.y, this.big ? 7 : 4, 50, null, '#6e6670'); FX.spark(this.x, this.y - 2, -Math.PI / 2, 4, 140, '#d8ccc0');
      for (let k = 0; k < 4; k++) this.chips.push({ x: this.x + rr(-7, 7), y: this.y + rr(-3, 4), s: rnd() < 0.5 ? 1 : 2 });
      if (near) { G.decals.push(new Crater(this.x, this.y + 1, this.big ? 7 : 5, { hole: false, hot: 0, life: 14 })); RamFX.stones(G, this.x, this.y, this.big ? 5 : 3, 70, 3); RamFX.dust(this.x, this.y, this.big ? 12 : 8, 4, 70); RamFX.plume(this.x, this.y, 3, -Math.PI / 2, 20); }
      if (near) { Cam.shake(this.big ? 0.16 : 0.1); Audio2.play(this.big ? 'stoneLand' : 'rock', rr(0.9, 1.2)); }
      if (this.dmg > 0 && P.alive && Math.hypot(P.x - this.x, (P.y - this.y) / 0.7) < this.R + P.r) P.hurt(G, this.dmg, Math.atan2(P.y - this.y, P.x - this.x));
      for (const e of G.enemies) if (!e.boss && !e.dead && e.mass < 50 && !e.tentacleEnd && this.dmg > 0 && Math.hypot(e.x - this.x, e.y - this.y) < this.R + e.r) e.hurt(G, { dmg: this.dmg, kb: 90 }, 0, Math.atan2(e.y - this.y, e.x - this.x));
    }
    if (this.state === 'rest') { this.rest += dt; if (this.rest > 14) { this.state = 'gone'; return false; } }
    return true;
  }
  drawUnder(c) {
    if (this.state !== 'fall' || this.t < 0) return;
    const u = clamp(this.t / this.T, 0, 1), x = Math.round(this.x), y = Math.round(this.y);
    // the shadow: where it will come down (as wide as the blow reaches) a faint pool, and the stone's own shadow gathering in it,
    // darker and harder as it nears; grit sifts down onto the place ahead of it
    const ell = (rx, ry, col) => { c.fillStyle = col; for (let j = -ry; j <= ry; j++) { const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); } };
    if (this.marked && this.dmg > 0) ell(this.R + 2, Math.round((this.R + 2) * 0.55), `rgba(10,6,12,${(0.1 + 0.14 * u).toFixed(2)})`);
    const rx = Math.round(2 + (this.big ? 6 : 4) * u); ell(rx, Math.max(1, Math.round(rx * 0.5)), `rgba(8,4,10,${(0.2 + 0.45 * u).toFixed(2)})`);
  }
  draw(c) {
    if (this.t < 0) return;
    const x = Math.round(this.x), z = this.state === 'fall' ? this.z : 0, y = Math.round(this.y - z), C = ROCKC, R = (col, a, b, w, h) => { c.fillStyle = col; c.fillRect(x + a, y + b, w, h); };
    if (this.state === 'rest') { const f = clamp((14 - this.rest) / 1.5, 0, 1); if (f < 1) c.globalAlpha = f; for (const p of this.chips) { c.fillStyle = C.d; c.fillRect(Math.round(p.x), Math.round(p.y), p.s, 1); } }
    else if (this.t / this.T < 0.85) for (let k = 0; k < 4; k++) {           // the grit sifting down ahead of it
      const h = (this.t * 230 + k * 41) % 90; c.fillStyle = k % 2 ? '#8a7e74' : '#5e5450'; c.fillRect(x + ((k * 5) % 7) - 3, Math.round(this.y) - Math.round(h) - 2, 1, 2);
    }
    // a chunk of masonry, three tones lit from the upper left; it tumbles (its shape flips) as it falls
    const sh = this.state === 'fall' ? (this.shape + Math.floor(this.t * 9)) % 3 : this.shape, b = this.big;
    const w = b ? 9 : 6, h = b ? 7 : 5, ox = -Math.floor(w / 2), oy = -h + 1;
    R(C.ink, ox + 1, oy, w - 2, h); R(C.ink, ox, oy + 1, w, h - 2);
    R(C.m, ox + 1, oy + 1, w - 2, h - 2);
    R(C.d, ox + 1, oy + h - 3, w - 2, 2); R(C.d, ox + w - 2, oy + 1, 1, h - 2);
    R(C.l, ox + 1, oy + 1, w - 3, 1); R(C.l, ox + 1, oy + 1, 1, h - 3);
    if (sh === 1) { R(C.ink, ox + w - 2, oy, 2, 2); R(C.d, ox + 2, oy + 2, 1, 1); }
    else if (sh === 2) { R(C.ink, ox, oy + h - 2, 2, 2); R(C.hi, ox + 2, oy + 1, 1, 1); }
    else { R(C.d, ox + Math.floor(w / 2), oy + 1, 1, h - 3); R(C.hi, ox + 1, oy + 1, 1, 1); }
    c.globalAlpha = 1;
  }
}
const dropRock = (G, x, y, delay, o) => { if (G.arena.solid(x, y)) return; const r = new RamRock(x, y, delay, o); G.hazards.push(r.under(), r); };

// Grit and dust shaken down out of the vault: thin streams that pour for a moment and clumps that burst on the floor, all over
// the view. Drawn over everything (it falls between the camera and the room).
class Grit {
  constructor(G, dur = 1.4, n = 9) {
    this.y = 1e9; this.t = 0; this.dur = dur; this.p = []; this.streams = [];
    for (let k = 0; k < n; k++) this.streams.push({ x: Cam.x + rr(8, W - 8), y: Cam.y + rr(30, H - 10), t0: rr(0, dur * 0.5), t1: rr(dur * 0.5, dur) });
  }
  update(dt, G) {
    this.t += dt;
    for (const s of this.streams) if (this.t > s.t0 && this.t < s.t1) for (let k = 0; k < 2; k++) this.p.push({ x: s.x + rr(-1.5, 1.5), y: s.y + rr(-2, 2), z: s.y - Cam.y + rr(0, 30), vz: -rr(80, 140), c: rnd() < 0.25 });
    if (this.t < this.dur && rnd() < dt * 26) { const x = Cam.x + rr(0, W), y = Cam.y + rr(20, H); this.p.push({ x, y, z: y - Cam.y + rr(10, 40), vz: -rr(40, 90), c: true, big: true }); }
    for (const p of this.p) { p.vz -= 420 * dt; p.z += p.vz * dt; if (p.z <= 0) { p.dead = true; if (p.big) FX.puff(p.x, p.y, 1, 14, null, '#7a6e66'); } }
    this.p = this.p.filter(p => !p.dead);
    return this.t < this.dur || this.p.length > 0;
  }
  draw(c) {
    for (const p of this.p) {
      const x = Math.round(p.x), y = Math.round(p.y - p.z);
      if (p.big) { c.fillStyle = '#2a2228'; c.fillRect(x - 1, y - 1, 3, 3); c.fillStyle = '#7e7270'; c.fillRect(x, y - 1, 1, 1); }
      else { c.fillStyle = p.c ? '#8a7e74' : '#bfb2a2'; c.fillRect(x, y, 1, 2); }
    }
  }
}

// A shock ring along the floor: the ground heaving in a ring that runs out from where the ram struck. The flags at its front
// are lifted (lit tops, dark faces, ember in the seams), those behind it settle back, cracks are left in its wake and dust is
// kicked off its front. Where it passes him he is hit unless he rolls through it (the frames of the roll are safe) or is clear.
class ShockRing {
  constructor(x, y, o = {}) {
    this.x = x; this.y = y; this.t = 0; this.v = o.v || 175; this.r0 = o.r0 || 14; this.Rmax = o.R || 150; this.dmg = o.dmg || 14; this.hit = false; this.ground = true;
    this.jag = []; for (let k = 0; k < 64; k++) this.jag.push((rnd() * 3) | 0);
    this.trail = []; this.lastR = this.r0; this.ph = rr(0, 1);
  }
  get R() { return this.r0 + this.v * this.t; }
  update(dt, G) {
    this.t += dt; const P = G.player, R = this.R;
    if (!this.hit && P.alive && R < this.Rmax && R > this.r0 + 12) {          // (not where it starts: that is the blow's own reach)
      const e = Math.hypot(P.x - this.x, (P.y - this.y) / 0.6);
      if (Math.abs(e - R) < 6 + P.r * 0.5 && P.hurt(G, this.dmg, Math.atan2(P.y - this.y, P.x - this.x))) this.hit = true;
    }
    if (R < this.Rmax) {
      for (let k = 0; k < 2; k++) if (rnd() < dt * 30) { const a = rr(0, TAU); RamFX.puff(this.x + Math.cos(a) * R, this.y + Math.sin(a) * R * 0.6, 1, Math.cos(a) * 40, Math.sin(a) * 24, rr(8, 20), rr(1.6, 2.6), rr(0.35, 0.6), DUSTC[k + 1]); }
      while (this.lastR + 9 < R) { this.lastR += 9; const n = Math.round(this.lastR / 9); for (let q = 0; q < n; q++) this.trail.push([rr(0, TAU), this.lastR + rr(-2, 2), this.t, (rnd() * 3) | 0]); }
    }
    for (const q of this.trail) if (this.t - q[2] > 1.6) q.dead = true;
    if (this.trail.length && this.trail[0].dead) this.trail = this.trail.filter(q => !q.dead);
    return R < this.Rmax + 10 || this.trail.length > 0;
  }
  draw(c) {
    const R = this.R, X = this.x, Y = this.y;
    for (const [a, r, t0, k] of this.trail) {                                  // the cracks it leaves: short dark seams, a chipped lit lip
      const f = 1 - (this.t - t0) / 1.6; if (f <= 0) continue; c.globalAlpha = Math.min(1, f * 1.5);
      const ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      for (let j = -1 - k; j <= 1 + k; j++) { const x = Math.round(X + ca * r + px * j), y = Math.round(Y + (sa * r + py * j * 0.4) * 0.6); c.fillStyle = STN[0]; c.fillRect(x, y, 1, 1); if (j % 2 === 0) { c.fillStyle = STN[4]; c.fillRect(x, y + 1, 1, 1); } }
    }
    c.globalAlpha = 1;
    if (R > this.Rmax + 8) return;
    const f = 1 - clamp((R - this.Rmax * 0.8) / (this.Rmax * 0.2), 0, 1);
    for (let row = 2; row >= 0; row--) {                                       // three rows of flags: the front lifted highest
      const r = R - 1 - row * 6; if (r < this.r0) continue;
      const lift = [3, 1, 0][row] * f + (row === 0 ? 1 : 0), n = Math.max(8, Math.round(TAU * r / 9));
      for (let i = 0; i < n; i++) {
        const a = (i + (row % 2) * 0.5 + this.ph) / n * TAU, jg = this.jag[(i * 7 + row * 13) % 64], x = Math.round(X + Math.cos(a) * r), y = Math.round(Y + Math.sin(a) * r * 0.6), w = 5 + jg, L = Math.round(lift + (row === 0 ? jg * 0.4 : 0));
        if (row === 2) { c.fillStyle = STN[0]; c.fillRect(x - 2, y, w - 1, 1); c.fillStyle = STN[4]; c.fillRect(x - 2, y + 1, 2, 1); continue; }   // settled back: a crack, a chipped lip
        c.fillStyle = 'rgba(10,6,12,0.5)'; c.fillRect(x - 2, y + 1, w, 1);                  // the gap it has lifted out of
        c.fillStyle = STN[0]; c.fillRect(x - 3, y - L - 2, w + 2, 1); c.fillRect(x - 3, y - L + 1, w + 2, 1);
        c.fillStyle = row === 0 ? STN[4] : STN[3]; c.fillRect(x - 2, y - L - 1, w, 1); if (row === 0) { c.fillStyle = STN[0]; c.fillRect(x - 3, y - L - 3, w + 2, 1); c.fillStyle = STN[4]; c.fillRect(x - 2, y - L - 2, w, 1); }     // its top, lit
        c.fillStyle = row === 0 ? STN[3] : STN[2]; c.fillRect(x - 2, y - L, w, 1);         // its broken face
        if (row === 0) { c.fillStyle = STN[5]; c.fillRect(x - 2, y - L - 1, 1, 1); }
        if (row === 0 && f > 0.4 && i % 2 === 0) { c.fillStyle = (i + Game.frame) % 4 < 2 ? '#e8703a' : '#a83a1c'; c.fillRect(x + w - 2, y, 1, 1); }    // ember in the seam
      }
    }
  }
}

// ------------------------------------------------------------------ THE BLACK RAM
// Per stage: how fast it walks, the rest between blows, how many smashes it chains, the charge's tell and speed, how often it
// leaps and charges, how many stones a wall brings down.
const RAMST = [null,
  { speed: 42, cd: [0.5, 0.95], combo: 0, wind: 0.62, v: 215, leap: [6, 8], charge: [99, 99], rocks: 0, turn: 3 },
  { speed: 52, cd: [0.35, 0.7], combo: 1, wind: 0.52, v: 240, leap: [4.8, 6.6], charge: [3.4, 5.2], rocks: 5, turn: 4 },
  { speed: 62, cd: [0.22, 0.45], combo: 2, wind: 0.42, v: 270, leap: [3.6, 5.2], charge: [2.6, 4], rocks: 7, turn: 5.5, stomp: [6, 8] }];

class Ram extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.boss;
    this.r = 15; this.height = 70; this.hitZ = 34; this.mass = 6; this.hp = this.maxHp = o.hp || 1875; this.maxPoise = this.poise = 90; this.stage = 1; this.chargeCd = 4; this.name = 'THE BLACK RAM';
    this.goreSize = 2.2; this.band = 1.6; this.speed = RAMST[1].speed; this.walkDist = 0; this.cd = 0.8; this.boss = true;
    this.state = o.dummy ? 'idle' : 'roar'; this.t = 0; this.roarCd = 9; this.leapCd = rr(3.5, 5); this.stompCd = 4; this.bounces = 0;
  }
  get S() { return RAMST[this.stage]; }
  interruptible() { return false; }
  hurt(G, A, cut, away) {
    if (this.engaged === false) return false;
    const open = this.state === 'dazed' || this.state === 'land';
    return this.stagedHurt(G, open ? Object.assign({}, A, { dmg: Math.round(A.dmg * (this.state === 'dazed' ? 1.5 : 1.25)) }) : A, cut, away);
  }
  beginShift(G) { this.stage++; this.state = 'shift'; this.t = 0; this.z = 0; this.vz = 0; this.roared = false; this.leapt = false; this.speed = this.S.speed; this.chargeCd = 1.2; this.leapCd = 2.5; this.stompCd = 2.2; G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5); }
  // the sheet's frame for an attack key (the attack has in-betweens: `keys` maps drawn frames to keys)
  keyCol(key) { const an = this.P.anim.attack, K = this.P.json.animations.attack.keys, i = K ? K.indexOf(key) : key; return an.from + Math.max(0, i); }
  // ---- the entrance (BossCine drives it): it kneels, head bowed, until he comes in; then it rises and roars
  slumber() { this.state = 'slumber'; this.t = 0; this.face = Math.PI / 2; this.vx = this.vy = 0; }
  introRise() { this.state = 'rise'; this.t = 0; this.cracked = false; Audio2.play('growl', 0.45); Audio2.play('chainStrain', 0.8); Audio2.play('chainStrain', 0.65); }
  // bound to the floor where it kneels: four chains from rings let into the flags, to its wrists and its shoulders
  bind(G) {
    this.chains = [[[-40, 12], [-18, -2], [5, 20], 0.3], [[40, 12], [18, -2], [5, 20], 0.36], [[-47, -13], [-20, -6], [26, 52], 0.43], [[47, -13], [20, -6], [26, 52], 0.5]]
      .map(([r, a, z, s], k) => { const C = new RamChain(this, r, a, z); C.snapAt = s; C.quiet = k % 2 === 1; G.hazards.push(C); return C; });
  }
  introRoar() { this.state = 'iroar'; this.t = 0; this.roared = false; }
  introFinish() { if (this.state === 'slumber' || this.state === 'rise' || this.state === 'iroar') { this.state = 'idle'; this.t = 0; } }
  engage() { this.engaged = true; this.dummy = false; this.asleep = false; this.state = 'chase'; this.t = 0; this.cd = 0.7; this.roarCd = rr(7, 10); this.leapCd = rr(2.5, 4); }
  introTick(dt, G) {
    const A = this.P.anim, rise = A.rise;
    if (this.state !== 'rise' && this.state !== 'iroar') this.state = 'slumber';
    if (!this.chains) this.bind(G);
    this.fric(dt, 0.001);
    if (this.state === 'slumber') {
      this.face = Math.PI / 2; this.col = rise ? rise.from + (Math.sin(this.animT * 1.6) > 0.6 ? 1 : 0) : this.keyCol(0);
      if (rnd() < dt * 0.8) FX.ember(this.x + rr(-6, 6), this.y - rr(30, 40), 1, 6);
    } else if (this.state === 'rise') {
      const t0 = rise ? rise.starts[2] : 0, T = rise ? rise.total : 0.9; this.col = rise ? rise.col(Math.min(t0 + this.t, T - 0.01)) : (this.t < 0.45 ? this.keyCol(0) : this.keyCol(7));
      if (G.frame % 4 === 0) FX.puff(this.x + rr(-16, 16), this.y + rr(-2, 3), 1, 16, null, '#5a4c4a');
      if (this.t > 0.08 && !this.cracked) {                                // its fists drive into the floor as it heaves itself up: the flags crack
        this.cracked = true; Cam.shake(0.3); G.hitstop = Math.max(G.hitstop, 3); BossCine.snd('floorCrack', 'thornRupture', 1.1);
        for (const sd of [-1, 1]) { const cx = this.x + sd * 19, cy = this.y + 1; G.hazards.push(new FloorCrack(cx, cy, { n: 6, R: 15, hot: 0.9 })); FX.puff(cx, cy, 6, 40, null, '#5a4c4a'); FX.spark(cx, cy - 2, -Math.PI / 2, 5, 120, '#8a7e74'); }
      }
      if (this.t > 0.15 && !this.eyeLit) { this.eyeLit = true; const hp = this.headPoint(); if (hp) { FX.glint(hp.x - 3, hp.y + 2, 3, 0.4, 'eye'); FX.glint(hp.x + 3, hp.y + 2, 3, 0.4, 'eye'); Light.flash(hp.x, hp.y, 40, '255,120,40', 0.4); } }
      Cam.shake(0.03);
    } else {                                                 // the roar that shakes the vault: grit pours, stones come down round it
      const an = A.roar, RK = this.P.json.animations.roar.keys, i = RK ? RK[an.index(Math.min(this.t, an.total - 0.01))] : an.index(this.t); this.col = an.col(Math.min(this.t, an.total - 0.01));
      if (i >= 3 && !this.roared) {
        // the beat: the world slows, a shockwave runs out across the floor blowing the dust and the braziers' embers before it
        this.roared = true; Cam.shake(0.9); Audio2.play('bossRoar'); Audio2.play('caveIn', 0.7); FX.punch = 1; G.hitstop = Math.max(G.hitstop, 5); G.slow = Math.max(G.slow, 0.55);
        RamFX.roar(G, this.x, this.y, 220, 1.4); Light.flash(this.x, this.y - 40, 170, '255,140,80', 0.5);
        G.hazards.push(new Grit(G, 1.8, 11));
        for (let k = 0; k < 6; k++) { const a = rr(0, TAU), d = rr(50, 150); dropRock(G, this.x + Math.cos(a) * d, this.y + Math.sin(a) * d * 0.7, rr(0.3, 1.2), { dmg: 0, mark: false }); }
        for (let k = 0; k < 22; k++) { const a = rr(0, TAU), sp = rr(90, 190); FX.embers.push({ x: this.x + Math.cos(a) * 24, y: this.y - 20 + Math.sin(a) * 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 20, ph: rr(0, TAU), life: rr(0.6, 1.2), max: 1.2, col: '#ffb050' }); }
      }
    }
    this.row = rowOf(this.face);
  }
  update(dt, G) {
    const P = G.player, A = this.P.anim, S = this.S; this.t += dt; this.animT += dt; this.land = Math.max(0, (this.land || 0) - dt);
    if (this.engaged === false) { this.introTick(dt, G); this.physics(dt, G); return; }
    this.roarCd -= dt; this.chargeCd -= dt; this.leapCd -= dt; this.stompCd -= dt;
    // steam from its nostrils: two short jets with each breath, harder and faster when it's worked up
    const hot = this.state === 'wind' || this.state === 'shift' || this.state === 'charge' || this.state === 'leapWind' || this.stage >= 3, per = hot ? 26 : 62;
    if (G.frame % per < (hot ? 10 : 7) && G.frame % 2 === 0 && this.z < 2) {
      const hp = this.headPoint() || { x: this.x, y: this.y - 50 }, fx = Math.cos(this.face), fy = Math.sin(this.face);
      for (const sd of [-1, 1]) FX.dust.push({ x: hp.x + fx * 9 - fy * sd * 3, y: hp.y + 7 + fy * 5 + fx * sd * 2, z: 0, vx: fx * (hot ? 46 : 28) - fy * sd * 10, vy: fy * (hot ? 30 : 18) + fx * sd * 6, vz: 9, r: rr(1.2, 2.2), life: rr(0.3, 0.5), max: 0.5, col: '#cfc8d0' });
    }
    // in the last stage the fire in it shows: embers lift off its back
    if (this.stage >= 3 && rnd() < dt * 9) FX.ember(this.x + rr(-12, 12), this.y - this.z - rr(30, 56), 1, 18);
    const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    switch (this.state) {
      case 'idle': case 'chase': {
        if (this.dummy) { this.fric(dt, 0.001); this.col = A.idle.col(this.animT); break; }
        if (!P.alive) { this.fric(dt, 0.001); this.col = A.idle.col(this.animT); break; }
        this.state = 'chase'; this.face += angDiff(this.face, d > 60 ? this.chase(G, dt) : ang) * Math.min(1, dt * 5);
        if (d > 40) this.steer(dt, this.face, this.speed, 320); else this.fric(dt, 0.001);
        const los = () => G.nav(this.r).los(this.x, this.y, P.x, P.y);
        if (d < 58 && this.cd <= 0) this.startSmash(ang);
        else if (this.stage >= 2 && this.chargeCd <= 0 && d > 90 && los()) { this.state = 'wind'; this.t = 0; this.lock = ang; this.bounces = 0; Audio2.play('growl', 0.4); }
        else if (this.leapCd <= 0 && d > 70 && d < 260 && this.cd <= 0) this.startLeap(G);
        else if (this.stage >= 3 && this.stompCd <= 0 && d < 140 && this.cd <= 0) { this.state = 'stomp'; this.t = 0; this.slams = 0; Audio2.play('growl', 0.35); }
        else if (this.roarCd <= 0 && d > 90) { this.state = 'roar'; this.t = 0; this.roared = false; }
        const sp = Math.hypot(this.vx, this.vy);
        if (sp > 6) { this.walkDist += sp * dt; this.col = A.walk.from + Math.floor((this.walkDist / (this.speed * A.walk.total) % 1) * A.walk.n); }
        else this.col = A.idle.col(this.animT);
        break;
      }
      case 'attack': {
        // (the sheet has in-betweens: `keys` maps each drawn frame to its key pose, and the beats below are in keys)
        const an = A.attack, fi = an.index(this.t), K = this.P.json.animations.attack.keys, i = K ? K[fi] : fi, s = this.P.json.strike.key !== undefined ? this.P.json.strike.key : this.P.json.strike.frame;
        this.col = an.col(this.t); this.fric(dt, 0.0005);
        if (i < 2) this.lock += angDiff(this.lock, ang) * Math.min(1, dt * S.turn);
        this.face = this.lock;
        if (i >= s - 1 && i < s && !this.leapt) { this.leapt = true; this.vx = Math.cos(this.lock) * 130; this.vy = Math.sin(this.lock) * 130; }
        if (i >= s && !this.hitDone) {
          // the claws hit the ground in front of him
          this.hitDone = true;
          const ex = this.x + Math.cos(this.lock) * 36, ey = this.y + Math.sin(this.lock) * 30;
          Cam.shake(0.6); Cam.kick(this.lock, 3); G.hitstop = Math.max(G.hitstop, 4); Audio2.play('slam'); Audio2.play('hitHeavy');
          RamFX.blow(G, ex, ey, 1);
          if (Math.hypot(P.x - ex, P.y - ey) < 34 + P.r) P.hurt(G, this.stage >= 3 ? 28 : 24, Math.atan2(P.y - ey, P.x - ex));
          this.scatter(ex, ey, 60, 120);
          this.land = 0.16; FX.spark(ex, ey - 2, this.lock, 10, 240, '#ffd8a0');
          if (this.stage >= 3 && (this.combo >= this.S.combo || d > 120)) G.hazards.push(new ShockRing(ex, ey, { v: 185, R: 140, dmg: 12 }));   // (the last of a chain)
        }
        if (this.t >= an.total) {
          this.leapt = false;
          // later stages chain smashes: straight into another, re-aimed; the last stage may follow the chain with a leap
          if (this.combo < S.combo && d < 120) { this.combo++; this.t = an.start(K ? K.indexOf(1) : 1); this.hitDone = false; this.lock = ang; }
          else if (this.stage >= 3 && d > 60 && d < 240 && rnd() < 0.55) this.startLeap(G);
          else { this.state = 'chase'; this.cd = rr(S.cd[0], S.cd[1]); }
        }
        break;
      }
      case 'roar': {
        const an = A.roar, RK = this.P.json.animations.roar.keys, i = RK ? RK[an.index(this.t)] : an.index(this.t); this.col = an.col(this.t); this.fric(dt, 0.001); this.face = ang;
        if (i >= 3 && !this.roared) {
          this.roared = true; Cam.shake(0.5); Audio2.play('bossRoar'); RamFX.roar(G, this.x, this.y, 130, 0.8);
          if (d < 90) { P.vx += Math.cos(ang) * 280; P.vy += Math.sin(ang) * 280; }
          if (this.stage >= 2) {                // the vault answers it: grit, and stones near him
            G.hazards.push(new Grit(G, 1, 6)); Audio2.play('rockfall', 0.6);
            for (let k = 0; k < this.stage; k++) dropRock(G, P.x + rr(-34, 34), P.y + rr(-24, 24), 0.2 + k * 0.3, { dmg: 14 });
          }
        }
        if (this.t >= an.total) { this.state = 'chase'; this.roared = false; this.roarCd = rr(8, 12); }
        break;
      }
      case 'stun': this.state = 'chase'; break;
      case 'shift': {                       // between stages: it can't be hurt; a long roar, the knight thrown back, lesser things called in
        const an = A.roar, RK = this.P.json.animations.roar.keys, ri = an.index(Math.min(this.t, an.total - 0.01)), i = RK ? RK[ri] : ri; this.col = an.col(Math.min(this.t, an.total - 0.01)); this.fric(dt, 0.0005); this.face = ang;
        if (G.frame % 5 === 0) FX.puff(this.x + rr(-14, 14), this.y + rr(-3, 3), 1, 26, -Math.PI / 2, '#5a3a40');
        if (i >= 3 && !this.roared) {
          this.roared = true; Cam.shake(0.9); Audio2.play('bossRoar'); Audio2.play('caveIn', 0.5); G.hitstop = Math.max(G.hitstop, 8);
          RamFX.roar(G, this.x, this.y, 170, 1.2); Light.flash(this.x, this.y - 30, 140, '255,140,80', 0.3);
          if (d < 150) { P.vx += Math.cos(ang) * 420; P.vy += Math.sin(ang) * 420; }
          G.hazards.push(new Grit(G, 1.4, 9));
          // what it calls: demons, and a bloater (II) or a gullet (III) among them
          const mk = (x, y, k) => k === 0 && this.stage === 2 ? new Bloater(x, y) : k === 0 && this.stage === 3 && typeof Gullet !== 'undefined' ? new Gullet(x, y, { hp: 40 }) : new Demon(x, y, { hp: 46 });
          this.summon(G, (x, y, k) => { const e = mk(x, y, k); e.cd = rr(1, 2); return e; }, this.stage + 1);
        }
        if (this.t >= an.total + 0.4) { this.state = 'chase'; this.cd = 0.35; this.roarCd = rr(8, 12); }
        break;
      }
      case 'wind': {                        // the charge's tell: head down, pawing the ground, turning to keep the knight in line
        this.col = A.idle.col(this.animT * 2); this.fric(dt, 0.0005);
        this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 6); this.face = this.lock;
        if (G.frame % 6 === 0) { const fx = this.x - Math.cos(this.lock) * 12, fy = this.y - Math.sin(this.lock) * 8; for (let k = 0; k < 3; k++) { const a = this.lock + Math.PI + rr(-0.6, 0.6), sp = rr(30, 70); RamFX.puff(fx + rr(-3, 3), fy, 1, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, rr(8, 20), rr(1.6, 2.6), rr(0.4, 0.7), DUSTC[k]); } Audio2.play('step', 2.2); if (rnd() < 0.5) FX.spark(fx, fy - 1, this.lock + Math.PI, 2, 90, '#e8a060'); }
        if (this.t > S.wind) { this.state = 'charge'; this.t = 0; this.hitP = false; Audio2.play('bossRoar', 1.5); Cam.shake(0.25); }
        break;
      }
      case 'skid': {                        // off the wall (the last stage): it skids round to face him, pawing, and goes again
        this.col = A.idle.col(this.animT * 3); this.fric(dt, 0.0002);
        this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 9); this.face = this.lock;
        if (G.frame % 3 === 0) { RamFX.dust(this.x, this.y + 2, 4, 6, 60); FX.spark(this.x, this.y, this.lock + Math.PI / 2 * (rnd() < 0.5 ? 1 : -1), 2, 120, '#ffb060'); }
        if (this.t > 0.34) { this.state = 'charge'; this.t = 0; this.hitP = false; Audio2.play('growl', 1.4); }
        break;
      }
      case 'charge': {                      // a straight run that doesn't turn: step aside. It ends on the knight, a wall, or its legs
        const v = S.v; this.face = this.lock;
        this.steer(dt, this.lock, v, 1400); this.walkDist += v * dt; this.col = A.walk.from + Math.floor((this.walkDist / 60 % 1) * A.walk.n);
        // the speed smear: its own dark left hanging behind it a moment, streaked back along its line
        if (G.frame % 2 === 0) { const col = this.col, row = this.row, x = this.x, y = this.y, Sh = this.P.sheet; FX.ghost(c => Sh.draw(c, col, row, x, y, { tint: '#3a2e34', alpha: Math.min(1, c.globalAlpha * 1.4) }), 0.2); }
        { const x = this.x, y = this.y, ca = Math.cos(this.lock), sa = Math.sin(this.lock), hs = [-50, -40, -30, -20, -10, -3].map(h => [h + rr(-3, 3), rr(18, 40), (rnd() * 2) | 0]);
          FX.ghost(c => { for (const [h, L, k] of hs) { c.fillStyle = k ? DUSTC[0] : '#3a2e34'; for (let j = 10; j < L; j++) c.fillRect(Math.round(x - ca * j), Math.round(y + h - sa * j * 0.8), 1, 1); } }, 0.1); }
        // its feet: dust thrown back off each footfall, sparks struck off the flags
        const step = Math.floor(this.walkDist / 26); if (step !== this.lastStep) {
          this.lastStep = step; const sd = step % 2 ? 1 : -1, fx = this.x - Math.sin(this.lock) * sd * 8, fy = this.y + Math.cos(this.lock) * sd * 5;
          for (let k = 0; k < 4; k++) { const a = this.lock + Math.PI + rr(-0.5, 0.5), sp = rr(40, 90); RamFX.puff(fx + rr(-2, 2), fy, 1, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, rr(10, 26), rr(1.8, 3), rr(0.5, 0.9), DUSTC[k % 3]); }
          if (rnd() < 0.6) FX.spark(fx, fy - 1, this.lock + Math.PI + rr(-0.4, 0.4), 3, 160, '#ffb060');
          Audio2.play('step', 0.7);
        }
        if (!this.hitP && Math.hypot(P.x - this.x, (P.y - this.y) * 1.2) < this.r + P.r + 6 && P.hurt(G, 28, this.lock)) { this.hitP = true; Cam.shake(0.7); }
        const ahead = G.arena.blocked(this.x + Math.cos(this.lock) * (this.r + 6), this.y + Math.sin(this.lock) * (this.r + 6) * 0.8, 4);
        if (ahead && this.t > 0.12) this.wallHit(G);
        else if (this.t > 1.3 || (this.hitP && this.t > 0.25)) { this.state = 'chase'; this.cd = 0.4; this.chargeCd = rr(S.charge[0], S.charge[1]); }
        break;
      }
      case 'dazed':                         // head ringing after the wall: it takes half again as much while it lasts
        this.col = A.idle.col(this.animT * 0.5); this.fric(dt, 0.001);
        if (G.frame % 20 === 0) { const hp = this.headPoint(); if (hp) FX.spark(hp.x + rr(-8, 8), hp.y - 6, -Math.PI / 2 + rr(-1, 1), 1, 40, '#ffe8a0'); }
        if (this.t > (this.stage === 3 ? 1.05 : 1.4)) { this.state = 'chase'; this.cd = 0.25; this.chargeCd = rr(S.charge[0] + 0.8, S.charge[1] + 0.8); }
        break;
      case 'leapWind': {                    // the leap's tell: it sinks low, arms back, and fixes on him
        this.col = this.keyCol(0); this.fric(dt, 0.0005); this.face = ang;
        this.aimLeap(G, dt, 1);
        if (G.frame % 3 === 0) for (const sd of [-1, 1]) { const sp = rr(30, 60) * Math.min(1, this.t / 0.3 + 0.3); RamFX.puff(this.x + sd * rr(8, 16), this.y + rr(-1, 3), 0, sd * sp, rr(-6, 6), rr(2, 8), rr(1.6, 2.6), rr(0.4, 0.7), DUSTC[(G.frame / 3 | 0) % 3]); }
        if (G.frame % 9 === 0) RamFX.stones(G, this.x, this.y + 2, 1, 30, 14);
        if (this.t > (this.stage >= 3 ? 0.38 : 0.48)) {
          this.state = 'leap'; this.t = 0; this.vz = 255; this.z = 0.1; this.airT = 2 * 255 / 500;
          Audio2.play('swingHeavy', 0.55); Audio2.play('growl', 0.7); RamFX.dust(this.x, this.y, 16, 8, 90); RamFX.stones(G, this.x, this.y, 4, 60, 8); G.decals.push(new Crater(this.x, this.y + 1, 7, { hole: false, hot: 0, life: 8 })); Cam.shake(0.25);
        }
        break;
      }
      case 'leap': {                        // in the air: the mark on the floor follows him for a while, then it is set
        const u = this.t / this.airT; this.aimLeap(G, dt, u < 0.55 ? 1 : 0);
        const left = Math.max(0.05, this.airT - this.t), sp = Math.min(330, Math.hypot(this.tx - this.x, this.ty - this.y) / left), a = Math.atan2(this.ty - this.y, this.tx - this.x);
        this.vx = Math.cos(a) * sp; this.vy = Math.sin(a) * sp; this.face = a;
        this.col = this.vz > -60 ? this.keyCol(2) : this.keyCol(3);
        if (u >= 0.55 && G.frame % 4 === 0) { const a = rr(0, TAU), d = rr(0, 30); G.hazards.push(new RamStone(this.tx + Math.cos(a) * d, this.ty + Math.sin(a) * d * 0.55, 0, 0, rr(20, 50), 1)); }
        if (this.t > 0.15 && this.z <= 0) this.leapLand(G);
        break;
      }
      case 'land': {                        // landed: claws in the floor, pulling out (open to a counter)
        const an = A.attack, K = this.P.json.animations.attack.keys, t0 = an.start(K ? K.indexOf(4) : 4);
        this.col = an.col(Math.min(an.total - 0.01, t0 + this.t * 0.8)); this.fric(dt, 0.0003);
        if (this.t > (this.stage >= 3 ? 0.5 : 0.65)) { this.state = 'chase'; this.cd = rr(S.cd[0], S.cd[1]) + 0.2; this.leapCd = rr(S.leap[0], S.leap[1]); }
        break;
      }
      case 'stomp': {                       // the last stage: it rears, then beats the floor three times, a ring of heaved earth from each
        this.fric(dt, 0.0005); this.face = ang;
        const rear = 0.55, gap = 0.42, an = A.roar, K = this.P.json.animations.attack.keys, att = A.attack;
        if (this.t < rear) this.col = an.col(Math.min(this.t * 0.9, an.total - 0.01));
        else {
          const k = Math.floor((this.t - rear) / gap), u = (this.t - rear) - k * gap;
          this.col = u < 0.07 ? this.keyCol(3) : u < 0.2 ? this.keyCol(4) : this.keyCol(5);
          if (k < 3 && k >= this.slams) {
            this.slams = k + 1; this.land = 0.14;
            G.hazards.push(new ShockRing(this.x, this.y + 4, { v: 175, R: 160, dmg: 14 }));
            Cam.shake(0.45); Audio2.play('slam'); RamFX.blow(G, this.x, this.y + 4, 0.8, { life: 8 });
            if (Math.hypot(P.x - this.x, P.y - this.y) < 30 + P.r) P.hurt(G, 18, ang);
          }
          if (k >= 3 && u > 0.3) { this.state = 'land'; this.t = 0.2; this.stompCd = rr(S.stomp[0], S.stomp[1]); }
        }
        break;
      }
    }
    this.physics(dt, G);
    this.row = rowOf(this.face);
  }
  startSmash(ang) { this.state = 'attack'; this.t = 0; this.hitDone = false; this.lock = ang; this.combo = 0; Audio2.play('growl', 0.5); }
  startLeap(G) { this.state = 'leapWind'; this.t = 0; this.tx = undefined; this.aimLeap(G, 1, 1); Audio2.play('growl', 0.6); }
  // where it will come down: where he is, a little ahead, followed at a limited speed (so a sprint at the end beats it)
  aimLeap(G, dt, follow) {
    const P = G.player, wx = P.x + P.vx * 0.25, wy = P.y + P.vy * 0.25;
    if (this.tx === undefined) { this.tx = wx; this.ty = wy; return; }
    if (!follow) return;
    const dx = wx - this.tx, dy = wy - this.ty, d = Math.hypot(dx, dy), m = 150 * dt;
    if (d > m) { this.tx += dx / d * m; this.ty += dy / d * m; } else { this.tx = wx; this.ty = wy; }
  }
  leapLand(G) {
    const P = G.player; this.z = 0; this.vz = 0; this.vx *= 0.1; this.vy *= 0.1; this.state = 'land'; this.t = 0; this.land = 0.2;
    Cam.shake(0.9); Cam.kick(Math.PI / 2, 4); G.hitstop = Math.max(G.hitstop, 5); Audio2.play('slam'); Audio2.play('hitHeavy'); Audio2.play('stoneLand', 0.8);
    RamFX.blow(G, this.x, this.y + 2, 1.7, { life: 12 }); FX.punch = 0.6;
    if (Math.hypot(P.x - this.x, (P.y - this.y) * 1.25) < 36 + P.r) P.hurt(G, 26, Math.atan2(P.y - this.y, P.x - this.x));
    this.scatter(this.x, this.y, 70, 150);
    if (this.stage >= 2) for (let k = 0; k < this.stage; k++) dropRock(G, P.x + rr(-40, 40), P.y + rr(-30, 30), 0.25 + k * 0.25, { dmg: 12 });
    if (this.stage >= 3) G.hazards.push(new ShockRing(this.x, this.y, { v: 185, R: 150, dmg: 12 }));
  }
  // off a wall: stones come down along it (and two near him), the dust; dazed, or in the last stage it turns and goes again
  wallHit(G) {
    const S = this.S, P = G.player;
    this.vx *= -0.3; this.vy *= -0.3; Cam.shake(0.9); Cam.kick(this.lock, 5); Audio2.play('slam'); Audio2.play('hitHeavy'); G.hitstop = Math.max(G.hitstop, 6);
    const ix = this.x + Math.cos(this.lock) * this.r, iy = this.y + Math.sin(this.lock) * this.r * 0.8;
    // the wall: stone burst off it and thrown back, a plume of dust climbing it, the flags at its foot cracked, sparks
    RamFX.stones(G, ix - Math.cos(this.lock) * 4, iy - Math.sin(this.lock) * 4, 12, 140, 4, this.lock + Math.PI, 0.9); RamFX.plume(ix, iy, 26, this.lock + Math.PI, 80); RamFX.plume(ix, iy - 4, 10, -Math.PI / 2, 30); RamFX.dust(ix, iy, 16, 6, 90);
    G.decals.push(new Crater(ix - Math.cos(this.lock) * 3, iy - Math.sin(this.lock) * 3, 9, { hole: false, life: 10 })); FX.spark(ix, iy - 20, this.lock + Math.PI, 10, 220, '#ffc070'); RamFX.flash(G, ix, iy, 7);
    if (S.rocks) {
      Audio2.play('rockfall', 0.8); G.hazards.push(new Grit(G, 0.9, 5));
      const back = this.lock + Math.PI;
      for (let k = 0; k < S.rocks; k++) { const a = back + rr(-1.3, 1.3), d = rr(20, 120); dropRock(G, ix + Math.cos(a) * d, iy + Math.sin(a) * d * 0.8, 0.15 + k * 0.09, { dmg: 14, big: k % 3 === 0 }); }
      for (let k = 0; k < 2; k++) dropRock(G, P.x + rr(-26, 26), P.y + rr(-20, 20), 0.35 + k * 0.3, { dmg: 14 });
    }
    if (this.stage >= 3 && this.bounces < 2) { this.bounces++; this.state = 'skid'; this.t = 0; }
    else { this.state = 'dazed'; this.t = 0; }
  }
  // gibs and bodies lying round a blow are thrown
  scatter(ex, ey, R, f) { for (const g of Blood.gibs) { const dd = Math.hypot(g.x - ex, g.y - ey); if (dd < R && dd > 0.1) { g.vx += (g.x - ex) / dd * f / g.mass; g.vy += (g.y - ey) / dd * f / g.mass; g.vz += f * 0.75 / g.mass; g.rest = false; } } }
  // the leap's mark under where it will come down
  drawShadow(c) {
    super.drawShadow(c);
    if (this.state !== 'leapWind' && this.state !== 'leap') return;
    // where it will come down: a pool of shade as wide as the blow reaches, and its own shadow in it, growing and darkening as it
    // falls; once the place is set the floor there trembles (stones hop: see the leap) and the pool's edge darkens
    const u = this.state === 'leap' ? this.t / this.airT : 0, set = this.state === 'leap' && u >= 0.55, x = Math.round(this.tx), y = Math.round(this.ty);
    const ell = (rx, ry, col) => { c.fillStyle = col; for (let j = -ry; j <= ry; j++) { const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); } };
    ell(37, 29, `rgba(10,6,12,${set ? 0.22 : 0.1 + 0.12 * u})`);
    if (set) { c.fillStyle = 'rgba(10,6,12,0.3)'; for (let j = -29; j <= 29; j++) { const hw = Math.round(37 * Math.sqrt(Math.max(0, 1 - (j / 29.5) ** 2))); c.fillRect(x - hw, y + j, 2, 1); c.fillRect(x + hw - 1, y + j, 2, 1); } }
    const rx = Math.round(8 + 20 * u); ell(rx, Math.round(rx * 0.55), `rgba(8,4,10,${(0.2 + 0.4 * u).toFixed(2)})`);
  }
  // it moves like something heavy: it sinks before a smash and stretches into it, flattens as it lands, leans into a charge,
  // shudders while it gathers itself, sways when dazed; in the last stage its cracks burn through
  draw(c) {
    const A = this.P.anim; let sx = 1, sy = 1, rot = 0, ox = 0;
    if (this.state === 'attack') { const K = this.P.json.animations.attack.keys, fi = A.attack.index(this.t), i = K ? K[fi] : fi, s = this.P.json.strike.key !== undefined ? this.P.json.strike.key : this.P.json.strike.frame; if (i < s - 1) { sy = 0.94; sx = 1.05; } else if (i < s) { sy = 1.07; sx = 0.96; } }
    if (this.state === 'leapWind') { const k = clamp(this.t / 0.45, 0, 1); sy = 1 - 0.1 * k; sx = 1 + 0.08 * k; ox = Game.frame % 2 ? 1 : -1; }
    if (this.state === 'leap') { sy = this.vz > 0 ? 1.08 : 1.04; sx = this.vz > 0 ? 0.94 : 0.97; }
    if (this.land > 0) { const k = this.land / 0.16; sy = 1 - 0.12 * Math.min(1, k); sx = 1 + 0.1 * Math.min(1, k); }
    if (this.state === 'wind' || this.state === 'skid') { sy = 0.95; sx = 1.04; ox = Game.frame % 2 ? 1 : -1; rot = -0.05 * Math.sign(Math.cos(this.lock) || 1); }
    if (this.state === 'charge') rot = 0.07 * Math.sign(Math.cos(this.lock) || 1);
    if (this.state === 'shift' || this.state === 'rise') ox = Game.frame % 2 ? 1 : -1;
    if (this.state === 'dazed') rot = Math.sin(this.t * 7) * 0.07;
    if (this.state === 'slumber') { const b = Math.sin(this.animT * 1.6); sy = 1 - 0.015 * b; sx = 1 + 0.012 * b; }
    const x0 = this.x, f = this.flashF; this.x += ox; this.tilt += rot;
    this.flashF = 0; this.drawSprite(c, { sx, sy }); this.flashF = f;
    const o = { sx, sy, rot: this.tilt }, x = this.x + (this.jitter > 0 ? (Game.frame % 2 ? 1 : -1) : 0), y = this.y - this.z;
    if (this.stage >= 3 || this.state === 'shift') this.P.sheet.draw(c, this.col, this.row, this.x, y, { tint: '#c03018', alpha: (this.state === 'shift' ? 0.16 : 0.07) + 0.05 * Math.sin(Game.time * 9), sx, sy, rot: this.tilt });
    if (f > 0) BossFlash.draw(c, this.P.sheet, this.col, this.row, x, y, o, f);
    this.x = x0; this.tilt -= rot;
  }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    // a boss isn't cut in two: it comes down whole (a headshot may still take the ram's head)
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: A.headshot && A.style === 'decap' ? 'decap' : 'whole' }), cut, away, { size: 2.2, band: 1.6, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
    G.slow = 0.8; G.hitstop = Math.max(G.hitstop, 14); Cam.shake(0.9);
  }
}

// ------------------------------------------------------------------ THE CHAMBER
// A run's boss chamber is dark until he comes: no daylight down its middle, the torches by the stair out not lit, only the
// faint light he carries. Braziers stand round it in pairs (iron bowls on stone plinths, solid), cold. The entrance lights
// them one pair after another toward the far end.
const BRZ = { ink: '#120e16', i1: '#221d26', i2: '#3a333f', i3: '#5c5462', i4: '#857b88', s0: '#2a2430', s1: '#3f3846', s2: '#5a5262', s3: '#7c7484', s4: '#9a92a0',
  coal: ['#1a1214', '#2c1a18', '#4a2418'], hot: ['#7a2410', '#c84a1a', '#ff9a3a'], fl: ['#8a2414', '#c8401c', '#f07a22', '#ffb648', '#ffe6a0'] };
const BrazierArt = {
  // the brazier, cold or lit (the coals): 22 x 28, its foot at (11, 26)
  get(lit) {
    const k = lit ? 'lit' : 'cold'; if (this[k]) return this[k];
    const w = 22, h = 28, M = new Array(w * h).fill(null), P = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) M[y * w + x] = c; };
    const B = BRZ;
    for (let y = 19; y <= 26; y++) for (let x = 5; x <= 16; x++) {                       // the plinth: a block of stone, its top lit
      let c = y <= 20 ? (y === 19 || x < 7 ? B.s4 : B.s3) : x === 5 ? B.s2 : x >= 15 ? B.s0 : B.s1;
      if (y === 26) c = B.s0; if (y > 21 && y < 26 && x === 11) c = B.s0; if (y === 23 && x > 5 && x < 15 && x !== 11) c = x < 11 ? B.s2 : B.s1;
      P(x, y, c);
    }
    for (let y = 12; y <= 18; y++) for (let x = 9; x <= 12; x++) P(x, y, x === 9 ? B.i3 : x === 12 ? B.i1 : B.i2);     // the stem
    for (let x = 8; x <= 13; x++) { P(x, 15, x < 10 ? B.i4 : x > 11 ? B.i1 : B.i3); P(x, 18, x < 10 ? B.i3 : B.i1); }    // its collar and foot
    const cx = 10.5;
    for (let y = 7; y <= 12; y++) {                                                       // the bowl: a half round of iron under the rim
      const u = (y - 6.5) / 6, hw = Math.round(10 * Math.sqrt(Math.max(0, 1 - u * u)));
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw) - 1; x++) { const f = (x - cx + hw) / (2 * hw); P(x, y, f < 0.22 ? B.i3 : f > 0.75 ? B.i1 : B.i2); }
    }
    for (let x = 3; x <= 18; x += 3) P(x, 9, B.i4);                                       // rivets round it
    for (let y = 4; y <= 7; y++) {                                                        // the rim seen from above, and the coals in it
      const v = (y - 5.5) / 2, hw = Math.round(10.5 * Math.sqrt(Math.max(0, 1 - v * v)));
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw) - 1; x++) {
        const inner = Math.abs(x + 0.5 - cx) < hw - 1.5 && y > 4 && y < 7;
        if (!inner) { P(x, y, y <= 5 ? (x < cx ? B.i4 : B.i3) : B.i2); continue; }
        const n = (x * 7 + y * 13) % 5; P(x, y, lit ? (n === 0 ? B.hot[2] : n < 3 ? B.hot[1] : B.hot[0]) : (n === 0 ? B.coal[2] : n < 3 ? B.coal[1] : B.coal[0]));
      }
    }
    const cv = makeCanvas(w, h), g = cv.getContext('2d');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {                             // a 1 px outline round it
      let c = M[y * w + x];
      if (!c) { const nb = (dx, dy) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < w && Y < h && M[Y * w + X]; }; if (nb(1, 0) || nb(-1, 0) || nb(0, 1) || nb(0, -1)) c = B.ink; }
      if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
    }
    return (this[k] = cv);
  },
};
class Brazier {
  constructor(x, y, q, i) { this.x = x; this.y = y; this.q = q; this.i = i; this.lit = 0; this.ig = -1; this.t = 0; this.ph = rr(0, 9); this.blow = 0; this.ba = 0; }
  // it catches: a whoomp of flame twice its height, embers thrown up, a flash
  light(G, quiet) {
    if (this.ig >= 0) return; this.ig = quiet ? 9 : 0; if (quiet) { this.lit = 1; return; }
    const x = this.x, y = this.y - 22;
    FX.ember(x, y, 14, 42); FX.spark(x, y, -Math.PI / 2, 8, 170, '#ffc060'); FX.puff(x, y + 2, 4, 26, -Math.PI / 2, '#4a3c3a');
    Light.flash(x, y, 120, '255,150,60', 0.45); Cam.shake(0.05);
  }
  get flare() { return this.ig >= 0 && this.ig < 0.7 ? 1 + 1.3 * Math.pow(1 - this.ig / 0.7, 2) : 1; }
  update(dt, G) {
    this.t += dt; this.blow = Math.max(0, this.blow - dt * 1.4);
    if (this.ig >= 0) { this.ig += dt; this.lit = Math.min(1, this.lit + dt / 0.1); }
    if (this.lit > 0.5 && rnd() < dt * (3 + this.blow * 30)) {
      const a = this.ba, b = this.blow;
      FX.embers.push({ x: this.x + rr(-4, 4), y: this.y - 24 - rr(0, 6), vx: rr(-6, 6) + Math.cos(a) * b * 140, vy: -rr(12, 30) + Math.sin(a) * b * 90, ph: rr(0, TAU), life: rr(0.5, 1.3), max: 1.3, col: '#ffb050' });
    }
    return true;
  }
  // the light it gives (the chamber's light map): its radius
  get R() { return this.lit > 0 ? 104 * this.lit * (0.92 + 0.08 * Math.sin(this.t * 11 + this.ph) + 0.25 * (this.flare - 1)) : 0; }
  draw(c) {
    const x = Math.round(this.x), y = Math.round(this.y);
    c.fillStyle = 'rgba(8,4,10,0.3)'; c.fillRect(x - 9, y - 1, 19, 3); c.fillRect(x - 7, y + 2, 15, 1);
    c.drawImage(BrazierArt.get(this.lit > 0.3), x - 11, y - 26);
    if (this.lit <= 0) { if (Math.floor(this.t * 2 + this.ph) % 5 === 0) { c.fillStyle = BRZ.coal[2]; c.fillRect(x - 3, y - 20, 1, 1); } return; }
    // the flame: tongues licking up off the coals, leaning with the draught (and blown flat by a roar)
    const H = 13 * this.flare * this.lit, t = this.t, F = BRZ.fl, lean = this.blow * Math.cos(this.ba) * 9;
    for (let k = 0; k < 5; k++) {
      const ox = [-5, -2, 0, 2, 5][k], hk = H * [0.55, 0.85, 1, 0.8, 0.5][k] * (0.78 + 0.22 * Math.sin(t * (9 + k * 2.3) + this.ph + k * 1.7)), wb = [2, 3, 3, 3, 2][k];
      const n = Math.max(1, Math.round(hk));
      for (let j = 0; j < n; j++) {
        const f = j / n, hw = Math.max(0, Math.round(wb * Math.pow(1 - f, 0.8))), sw = Math.round(Math.sin(t * 8 + j * 0.6 + this.ph + k) * f * 1.6 + lean * f * f);
        const yy = y - 21 - j, x0 = x + ox + sw - hw, ww = hw * 2 + 1;
        c.fillStyle = f > 0.78 ? F[0] : f > 0.5 ? F[1] : F[2]; c.fillRect(x0, yy, ww, 1);
        if (ww >= 3 && f < 0.7) { c.fillStyle = f < 0.3 && k === 2 ? F[4] : F[3]; c.fillRect(x0 + 1, yy, ww - 2, 1); }
      }
    }
  }
}
// the cracks a blow (a fist, the column tearing up) leaves in the floor: dark seams running out with branches, a lit edge;
// hot for a moment (they glow, then cool)
class FloorCrack {
  constructor(x, y, o = {}) {
    this.x = x; this.y = y; this.t = 0; this.hot = o.hot === undefined ? 0.7 : o.hot; this.segs = []; this.ground = true; this.R = o.R || 16;
    const n = o.n || 6, a0 = o.a0 || 0, sp = o.spread || TAU, r0 = o.r0 || 0;
    for (let k = 0; k < n; k++) {
      let a = a0 + (sp >= TAU - 0.01 ? k / n * TAU : (k / Math.max(1, n - 1) - 0.5) * sp) + bv(-0.3, 0.3), px = Math.cos(a) * r0, py = Math.sin(a) * r0 * 0.6, L = this.R * bv(0.6, 1.1), d = 0;
      while (d < L) {
        const st = bv(3, 6), nx = px + Math.cos(a) * st, ny = py + Math.sin(a) * st * 0.6; this.segs.push([px, py, nx, ny, d / L]); px = nx; py = ny; d += st; a += bv(-0.55, 0.55);
        if (BV() < 0.25) { const b = a + (BV() < 0.5 ? 0.9 : -0.9); this.segs.push([px, py, px + Math.cos(b) * 4, py + Math.sin(b) * 2.4, d / L + 0.2]); }
      }
    }
  }
  update(dt) { this.t += dt; return true; }
  draw(c) {
    const hot = clamp(1 - this.t / this.hot, 0, 1);
    for (const [x0, y0, x1, y1, f] of this.segs) {
      const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let j = 0; j <= n; j++) {
        const x = Math.round(this.x + lerp(x0, x1, j / n)), y = Math.round(this.y + lerp(y0, y1, j / n));
        c.fillStyle = '#6e6470'; c.fillRect(x, y + 1, 1, 1);
        c.fillStyle = hot > 0 && f < 0.75 ? (hot > 0.55 && f < 0.4 ? '#ffb050' : hot > 0.2 ? '#d0501c' : '#6a2010') : '#0e0a10'; c.fillRect(x, y, 1, 1);
        if (f < 0.3 && j % 2 === 0) { c.fillStyle = '#0e0a10'; c.fillRect(x + 1, y, 1, 1); }
      }
    }
  }
}
// the chains it was bound with: iron rings let into the floor, the chains sagging up to it; drawn tight as it rises, they snap
class RamChain {
  // the ring is let into the floor where it kneels: fixed in the world. Only the other end is on the ram, and only while it holds
  constructor(b, ring, att, zz) { this.b = b; this.rx = b.x + ring[0]; this.ry = b.y + ring[1]; this.att = att; this.zz = zz; this.t = 0; this.state = 'slack'; this.tight = 0; this.lie = null; this.bt = 0; }
  get y() { return this.lie ? this.ry + 0.2 : Math.max(this.b.y + this.att[1], this.ry) + 0.2; }
  ends() {
    const b = this.b, k = b.state === 'rise' ? clamp(b.t / 0.5, 0, 1) : b.state === 'slumber' ? 0 : 1;
    return { x0: this.rx, y0: this.ry, x1: b.x + this.att[0], y1: b.y + this.att[1], z1: lerp(this.zz[0], this.zz[1], k) + (b.state === 'slumber' ? Math.sin(b.animT * 1.6) * 0.6 : 0) };
  }
  update(dt, G) {
    this.t += dt; const b = this.b;
    if (this.state === 'broken') { this.bt += dt; return this.bt < 32; }
    if (b.dead || b.engaged || !G.enemies.includes(b)) { this.fall(); return true; }       // (skipped, or the fight began: it lets go where it lies)
    if (this.state === 'slack' && b.state === 'rise') this.state = 'taut';
    if (this.state === 'taut') { this.tight = Math.min(1, this.tight + dt / 0.3); if (b.t > this.snapAt) this.snap(G); }
    return true;
  }
  // what is left of it drops at the ring: loose links lying on the flags, run out toward where it was pulled and curled at the
  // broken end. From then on it is fixed where it fell.
  fall() {
    if (this.lie) return; this.state = 'broken'; const e = this.ends(), a = Math.atan2(e.y1 - e.y0, e.x1 - e.x0), L = Math.hypot(e.x1 - e.x0, e.y1 - e.y0) * 0.55 + 6;
    const pts = [], n = Math.max(3, Math.round(L / 2)); let x = this.rx, y = this.ry, h = a;
    for (let j = 0; j <= n; j++) { pts.push([Math.round(x), Math.round(y), j]); h += (j > n * 0.6 ? 0.45 : 0.12) * (this.att[0] < 0 ? 1 : -1) + rr(-0.15, 0.15); x += Math.cos(h) * 2; y += Math.sin(h) * 1.3; }
    this.lie = pts;
  }
  snap(G) {
    const e = this.ends(), x = lerp(e.x0, e.x1, 0.55), y = lerp(e.y0, e.y1, 0.55), z = e.z1 * 0.55, a = Math.atan2(e.y1 - e.y0, e.x1 - e.x0);
    this.fall();
    FX.spark(x, y - z, a + Math.PI, 7, 190, '#ffe0a0'); FX.spark(x, y - z, a, 4, 120, '#c8c0c8'); Light.flash(x, y - z, 40, '255,220,170', 0.12);
    for (let k = 0; k < 6; k++) { const aa = a + rr(-1.2, 1.2), sp = rr(60, 150); Blood.gibs.push(new Gib(RamChain.link(), x, y, z, Math.cos(aa) * sp, Math.sin(aa) * sp * 0.7, rr(60, 160), { spin: rr(-14, 14), bleed: 0, r: 1.5, mass: 0.4 })); }
    Cam.shake(0.12); if (!this.quiet) Audio2.play('chainBreak', rr(0.85, 1.1));
  }
  static link() { if (RamChain.L) return RamChain.L; const cv = makeCanvas(3, 3), g = cv.getContext('2d'); g.fillStyle = BRZ.i3; g.fillRect(0, 0, 3, 3); g.fillStyle = BRZ.ink; g.fillRect(1, 1, 1, 1); g.fillStyle = BRZ.i4; g.fillRect(0, 0, 1, 1); return (RamChain.L = cv); }
  draw(c) {
    const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
    const f = this.lie ? clamp((32 - this.bt) / 2, 0, 1) : 1; if (f < 1) c.globalAlpha = f;
    R(this.rx - 2, this.ry - 1, 5, 3, BRZ.ink); R(this.rx - 1, this.ry - 1, 3, 1, BRZ.i3); R(this.rx - 1, this.ry, 3, 1, BRZ.i1);       // the ring in its plate
    let pts = this.lie;
    if (!pts) {
      const e = this.ends(), sag = (1 - this.tight) * 9, q = Game.frame % 2 && this.state === 'taut' ? 1 : 0, L = Math.hypot(e.x1 - e.x0, e.y1 - e.y0, e.z1), n = Math.max(2, Math.round(L / 2)); pts = [];
      for (let j = 0; j <= n; j++) {
        const u = j / n, x = lerp(e.x0, e.x1, u), y = lerp(e.y0, e.y1, u), z = Math.max(0, e.z1 * u - sag * 4 * u * (1 - u)) + (this.state === 'taut' ? q * Math.sin(u * Math.PI) * 0.6 : 0);
        pts.push([Math.round(x), Math.round(y - z), j]);
      }
    }
    for (const [x, y] of pts) R(x - 1, y - 1, 4, 3, BRZ.ink);                                // the links: an iron line with an outline,
    for (const [x, y, j] of pts) { if (j % 2) R(x, y - 1, 2, 2, BRZ.i2); else { R(x, y, 2, 1, BRZ.i3); R(x, y, 1, 1, BRZ.i4); } }   // each link edge-on or face-on in turn
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ THE ENTRANCE
// A run's boss waits with `engaged = false` (no bar), in its dark chamber. As the knight crosses in his hands are taken: he walks a
// few steps into the dark, the grate crashes down behind him (the camera jolts), and there is quiet and a low drone. Then the
// braziers catch, a pair at a time, toward the far end (a whoomp each, embers thrown up, the dark pushed back), and what sits
// at the end of the chamber shows as a shape; the camera follows the light to it and pushes in slowly (a true zoom, in the
// post shader). It wakes, big: the ram rises out of its kneel with the chains that held it snapping off, the floor cracking under
// its fists, and roars - the world slows, a shockwave blows dust and embers out and flattens the flames; the monolith's black
// pool boils, the column tears up through the floor, heads gasp out of its skin, and its ember eye snaps open with a flash (the
// same slow beat), then it howls. Its name stamps in letter by letter over an ember wipe, a rule runs out under it and the
// epithet follows; the camera snaps back to the knight, the bars go and the boss bar fills with a sting. About 7 s; attack,
// heavy or roll skips it after the first second. Game.cine is set while it plays.
const BossCine = {
  TITLES: { Ram: ['THE BLACK RAM', 'BREAKER OF THE GATE'], BlobBoss: ['THE MONOLITH', 'THE MAW THAT DROWNS'] },
  // the beats, in seconds of real time (the world may be slowed under them)
  TIME: {
    Ram: { walk: 0.95, gate: 0.6, ign: [1.35, 1.8, 2.25, 2.7], cam: [1.25, 3.05], push: [2.5, 4.3], zA: 1.22, zB: 1.45, focus: 2, wake: 2.85, beat: 4.12, card: [4.7, 7.0], back: 6.7, end: 7.15 },
    BlobBoss: { walk: 0.95, gate: 0.6, ign: [1.35, 1.8, 2.25, 2.7], cam: [1.25, 3.05], push: [2.5, 4.3], zA: 1.08, zB: 1.15, focus: -34, wake: 2.7, beat: 4.3, card: [4.75, 7.0], back: 6.7, end: 7.15 },
  },
  held: false, grip: false, walk: null, aim: null, lb: 0, skipReq: false, camK: 0, zoom: 1,       // (grip: a neck has him; his hands are taken too)
  active() { return !!(typeof Game !== 'undefined' && Game.cine && Game.cine.boss); },
  snd(name, alt, p) { if (typeof Audio2 === 'undefined') return; Audio2.play(Audio2.EV && Audio2.EV[name] ? name : alt, p); },
  // the per-step check (after the game's step): a run's boss not yet met, and the knight coming into its chamber
  tick(G, dt) {
    if (G.paused) return;
    const C = G.cine;
    if (C && C.boss) return this.run(G, C, dt);
    this.lb = Math.max(0, this.lb - dt / 0.45); this.held = false; this.camK = Math.max(0, this.camK - dt / 0.3); this.zoom = Math.max(1, this.zoom - dt / 0.3);
    const F = Gen.floor, P = G.player; if (!F || !P || !P.alive || G.trans) return;
    if (G.frame % 30 === 0) for (const q of F.rooms) for (const z of q.braziers || []) if (!G.hazards.includes(z)) G.hazards.push(z);     // (kept in the list whatever clears it)
    for (const q of F.rooms) {
      if (q.kind !== 'boss' || q.cineDone) continue;
      const b = q.enemies.find(e => e.boss && !e.dead && e.engaged === false); if (!b) { q.cineDone = true; this.lightAll(G, q, true); continue; }
      if (P.x > q.x0 && P.x < q.x1 && P.y > q.y0 + 48 && P.y < q.y1 - 6) this.start(G, q, b);
    }
  },
  start(G, q, b) {
    q.cineDone = true; const P = G.player, kind = b instanceof Ram ? 'Ram' : 'BlobBoss';
    G.cine = { kind: 'boss', who: kind, boss: b, room: q, t: 0, T: this.TIME[kind], woke: false, roared: false, skip: -1, ign: 0, P0: { x: P.x, y: P.y } };
    this.held = true; this.skipReq = false; this.camK = 0; this.zoom = 1; this.card = null;
    if (P.state === 'roll' || P.state === 'attack' || P.state === 'heavy') { P.state = 'move'; P.invuln = false; }
  },
  // the braziers in a pair order, nearest the way in first (and the torches by the stair out last)
  lightAll(G, q, quiet) { for (const z of q.braziers || []) z.light(G, quiet); q.lit = 1; },
  run(G, C, dt) {
    const P = G.player, b = C.boss, T = C.T, q = C.room; C.t += dt; const t = C.t;
    if (b.dead || !G.enemies.includes(b) || !P.alive) { this.end(G, C); return; }
    this.held = true;
    if (this.skipReq && t > 1 && C.skip < 0) { C.skip = t; this.skipNow(G, C); }
    this.skipReq = false;
    const walking = t < T.walk && C.skip < 0;
    this.walk = walking ? { x: clamp((q.aisle - P.x) / 60, -0.3, 0.3), y: -0.5 * (1 - t / T.walk * 0.5) } : { x: 0, y: 0 };
    this.aim = { x: b.x, y: b.y - 30 };
    // the grate crashes down behind him: the camera jolts, then a low drone in the dark
    if (t >= T.gate && !q.fight) {
      q.fight = true; Cam.shake(0.45); Cam.kick(Math.PI / 2, 2.6); Audio2.play('portSlam'); this.snd('gateHit', 'gateHit', 0.8);
      const p = Ports.list && Ports.list.find(p => p.room === q.id); if (p) for (let k = 0; k < 10; k++) FX.puff(p.x + rr(0, p.w), p.y, 1, 34, -Math.PI / 2, '#6e6670');
    }
    if (t >= T.gate + 0.35 && !C.drone) { C.drone = true; this.snd('bossDrone', 'bossRise', 0.55); }
    this.lb = C.skip >= 0 ? Math.max(0, 1 - (t - C.skip) / 0.4) : t < T.back ? Math.min(1, t / 0.5) : Math.max(0, 1 - (t - T.back) / 0.35);
    if (C.skip >= 0) {
      this.camK = Math.max(0, 1 - (t - C.skip) / 0.45) * C.k0; this.zoom = 1 + (C.z0 - 1) * Math.max(0, 1 - (t - C.skip) / 0.4);
      if (t - C.skip >= 0.5) this.end(G, C); return;
    }
    // the braziers catch, a pair at a time; the camera goes with the light to it, and pushes in
    const Z = q.braziers || [];
    while (C.ign < T.ign.length && t >= T.ign[C.ign]) {
      const pair = Z.filter(z => z.i === C.ign);
      for (const z of pair) z.light(G);
      if (pair.length) this.snd('brazierIgnite', ['flameRoar', 'thornTell', 'flameRoar', 'thornTell'][C.ign % 4], 0.8 + C.ign * 0.06);
      if (C.ign === T.ign.length - 1) for (const L of q.wallLights || []) { Light.flash(L.x, L.y + 30, 70, '255,150,60', 0.3); FX.ember(L.x, L.y + 10, 6, 30); }
      C.ign++; q.lit = Math.min(1, C.ign / T.ign.length * 0.85);
    }
    const ck = clamp((t - T.cam[0]) / (T.cam[1] - T.cam[0]), 0, 1);
    this.camK = t < T.back ? easeInOutQuad(ck) : Math.max(0, 1 - (t - T.back) / 0.22);
    const zp = easeInOutQuad(clamp((t - T.push[0]) / (T.push[1] - T.push[0]), 0, 1)), zb = easeOutCubic(clamp((t - T.beat) / 0.16, 0, 1));
    this.zoom = t < T.back ? 1 + (T.zA - 1) * zp + (T.zB - T.zA) * zb : 1 + (T.zB - 1) * Math.max(0, 1 - (t - T.back) / 0.22);
    // it wakes
    if (t >= T.wake && !C.woke) { C.woke = true; b.introRise(G); }
    if (C.who === 'Ram' && t >= T.beat - 0.36 && !C.roared) { C.roared = true; b.introRoar(G); }
    if (t >= T.beat && !C.beatDone) { C.beatDone = true; q.lit = 1; for (const z of Z) { z.blow = 1; z.ba = Math.atan2(z.y - b.y, z.x - b.x); } }
    if (t >= T.card[0] && !this.card) this.card = { t0: T.card[0], t1: T.card[1], who: C.who, dust: [] };
    if (t >= T.back && !C.backed) { C.backed = true; this.snd('swingHeavy', 'swingHeavy', 0.5); }
    if (t >= T.end) this.end(G, C);
  },
  skipNow(G, C) {
    const q = C.room; if (!q.fight) q.fight = true;
    C.k0 = this.camK; C.z0 = this.zoom; C.carded = true; C.woke = C.roared = true; this.card = null;
    this.lightAll(G, q, true); C.boss.introFinish(G);
  },
  end(G, C) {
    const b = C.boss;
    if (!b.dead) { b.introFinish(G); b.engage(G); }
    if (C.room) { if (!C.room.fight) C.room.fight = true; this.lightAll(G, C.room, true); }
    if (C.skip < 0 && !b.dead) this.snd('bossSting', 'gateHit', 0.9);
    G.cine = null; this.held = false; this.walk = null; this.aim = null; this.card = null;
  },
  // the camera: between him and it, eased (Cam.update's target is replaced while it plays)
  camAt(tx, ty) {
    if (typeof Game !== 'undefined' && Game.camPin && Game.manual) return Game.camPin;              // (a test may hold the camera on what it shows)
    if (this.camK <= 0.001 || typeof Game === 'undefined') return null;
    const C = Game.cine, b = C && C.boss ? C.boss : this.lastB; if (!b) return null; this.lastB = b;
    const k = this.camK, T = this.TIME[b instanceof Ram ? 'Ram' : 'BlobBoss'], bx = b.x, by = b.y + T.focus;
    return { x: lerp(tx, bx, k), y: lerp(ty, by, k) };
  },
  // ---- the title card (screen space, over the finished picture): a dark band wiped in behind an ember edge, the name stamped
  // in letter by letter (each lands big and white-hot and settles, a puff of grit off it), a rule run out under it, the epithet
  drawCard(c, G) {
    const K = this.card; if (!K || typeof UI === 'undefined' || !UI.text) return;
    const t = G.cine ? G.cine.t - K.t0 : 99, D = K.t1 - K.t0; if (t < 0 || t > D) return;
    const L = UI.PAL || {}, [name, epi] = this.TITLES[K.who] || ['BOSS', ''], cy = 204, out = clamp((t - (D - 0.3)) / 0.3, 0, 1);
    // the band: a ragged dark smear across, wiped in from the left behind a hot edge
    const wipe = easeOutCubic(clamp(t / 0.42, 0, 1)), wx = Math.round(-20 + (W + 40) * wipe);
    for (let y = cy - 31; y < cy + 27; y++) {
      const e = Math.abs(y - (cy - 2)) / 29, jag = ((y * 37) % 11) - 5, x1 = Math.min(wx + jag, W);
      c.globalAlpha = (e > 0.86 ? 0.3 : e > 0.7 ? 0.5 : 0.68) * (1 - out); c.fillStyle = '#050307';
      const ix = e > 0.8 ? 26 + ((y * 53) % 7) : 0;                                            // (its top and bottom rows a little in from the sides)
      if (x1 > ix) c.fillRect(Math.max(0, ix), y, x1 - Math.max(0, ix), 1);
    }
    c.globalAlpha = 1 - out;
    if (wipe < 1) for (let y = cy - 30; y < cy + 26; y += 1) { const jag = ((y * 37) % 11) - 5; c.fillStyle = (y + Game.frame) % 3 ? '#ff8a30' : '#ffd890'; c.fillRect(wx + jag, y, 1, 1); c.fillStyle = '#8a2a14'; c.fillRect(wx + jag - 2, y, 2, 1); }
    // the name: letters stamped in, one by one
    const o = { font: 'display', size: 38, track: 3, outline: L.k || '#0a080c', shadow: L.k || '#0a080c', bands: [[0.42, L.w || '#fff0d8'], [0.78, L.v || '#e0b070'], [1, L.u || '#a05a30']] };
    const oHot = Object.assign({}, o, { bands: [[1, '#fff4dc']] });
    const tw = UI.width(name, o), x0 = Math.round(W / 2 - tw / 2), ys = Math.round(cy - out * 6);
    let shown = 0;
    for (let i = 0; i < name.length; i++) {
      const ch = name[i]; if (ch === ' ') continue;
      const ti = t - 0.28 - shown * 0.06; shown++; if (ti < 0) continue;
      const px = x0 + (i ? UI.width(name.slice(0, i), o) + o.track : 0), cw = UI.width(ch, o), k = clamp(ti / 0.09, 0, 1), s = 1 + 0.9 * (1 - k * k);
      if (ti < 0.09) c.globalAlpha = (1 - out) * (0.35 + 0.65 * k);
      c.save(); c.translate(px + cw / 2, ys); c.scale(s, s); UI.text(c, ch, -cw / 2, 0, ti < 0.13 ? oHot : o); c.restore();
      c.globalAlpha = 1 - out;
      if (!K['l' + i] && ti >= 0.09) { K['l' + i] = 1; for (let j = 0; j < 5; j++) K.dust.push({ x: px + rr(0, cw), y: ys + 1, vx: rr(-30, 30), vy: rr(-24, -6), life: rr(0.25, 0.5) }); if (shown % 2) this.snd('titleStamp', 'rock', rr(1.4, 1.8)); Cam.shake(0.03); }
    }
    for (const d of K.dust) { d.life -= 1 / 60; d.x += d.vx / 60; d.y += d.vy / 60; d.vy += 90 / 60; if (d.life > 0) { c.fillStyle = d.life > 0.3 ? '#e0b070' : '#8a6a4a'; c.fillRect(Math.round(d.x), Math.round(d.y), 1, 1); } }
    K.dust = K.dust.filter(d => d.life > 0);
    // the rule, run out from the middle with a glint along it; the epithet typed in after
    const tr = t - 0.28 - shown * 0.06;
    if (tr > 0 && UI.rule) {
      const half = Math.round((tw / 2 + 14) * easeOutCubic(clamp(tr / 0.4, 0, 1))); UI.rule(c, W / 2, ys + 9, half);
      if (tr < 0.5) { c.fillStyle = '#fff0c8'; c.fillRect(W / 2 - half, ys + 9, 2, 1); c.fillRect(W / 2 + half - 2, ys + 9, 2, 1); }
      const n = Math.floor(clamp((tr - 0.2) / 0.02, 0, epi.length));
      if (n > 0) { const ow = UI.width(epi, { font: 'label', size: 8, track: 2 }); UI.text(c, epi.slice(0, n), W / 2 - ow / 2, ys + 23, { font: 'label', size: 8, track: 2, col: L.c || '#d8b070', outline: L.k || '#0a080c' }); }
    }
    c.globalAlpha = 1;
  },
  // over the finished picture (screen space): the bars, and the title card
  draw(c, G) {
    const h = Math.round(this.lb * 28);
    if (h > 0) { c.fillStyle = '#050307'; c.fillRect(0, 0, W, h); c.fillRect(0, H - h, W, h); c.fillStyle = '#1a1420'; c.fillRect(0, h - 1, W, 1); c.fillRect(0, H - h, W, 1); }
    if (G.cine && G.cine.boss && G.cine.skip < 0) this.drawCard(c, G);
  },
  // ---- the chamber's light: dark until it is lit (the light map is darkened round it while the knight is near it, its
  // daylight and wall torches held back), the braziers' light added
  near(q) {
    const cx = Cam.fx + W / 2, cy = Cam.fy + H / 2, dx = Math.max(q.x0 - cx, 0, cx - q.x1), dy = Math.max(q.y0 + 200 - cy, 0, cy - q.y1);
    return clamp(1 - Math.hypot(dx, dy) / 160, 0, 1);
  },
  lightPass(A, fn) {
    const F = typeof Gen !== 'undefined' && Gen.floor; if (!F || !A || !A.dun) return fn(null);
    const q = F.rooms.find(q => q.kind === 'boss' && q.braziers); if (!q) return fn(null);
    const lit = q.lit || 0, k = (1 - lit) * this.near(q);
    const saved = [];
    if (lit < 1) {
      for (const s of A.sky) if (s.x > q.x0 && s.x < q.x1 && s.y > q.y0 && s.y < q.y1) { saved.push([s, 'k', s.k]); s.k *= lit * lit; }
      for (const L of q.wallLights || []) { saved.push([L, 'r', L.r]); L.r = Math.max(1, L.r * lit); }
      if (k > 0 && A.ambient) { const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(A.ambient); if (m) { saved.push([A, 'ambient', A.ambient]); const f = lerp(1, 0.3, k); A.ambient = `rgb(${Math.round(m[1] * f)},${Math.round(m[2] * f)},${Math.round(m[3] * f)})`; } }
      if (k > 0) { saved.push([Light, 'ambient', Light.ambient]); const f = lerp(1, 0.3, k); Light.ambient = Light.ambient.map(v => Math.round(v * f)); }
    }
    const n0 = A.lights.length;
    for (const z of q.braziers) { const r = z.R; if (r >= 2) A.lights.push({ x: z.x, y: z.y - 44, r, ph: z.ph }); }
    try { return fn(q); } finally { A.lights.length = n0; for (const [o, key, v] of saved) o[key] = v; }
  },
  // the chamber furnished: braziers in pairs up it (where the floor is clear for them), the torches by the stair noted
  furnish(A, F) {
    for (const q of F.rooms) {
      if (q.kind !== 'boss') continue;
      q.lit = 0; q.braziers = []; q.wallLights = A.lights.filter(l => l.x > q.x0 - 20 && l.x < q.x1 + 20 && l.y > q.y0 - 60 && l.y < q.y0 + 300);
      const rows = [[q.y1 - 128, 150], [q.y1 - 252, 205], [q.y0 + 332, 132]];
      rows.forEach(([y, off], i) => {
        for (const sd of [-1, 1]) {
          let x = q.aisle + sd * off; for (let k = 0; k < 12 && A.blocked(x, y, 18); k++) x -= sd * 8;
          if (A.blocked(x, y, 18)) continue;
          const z = new Brazier(x, y, q, i); q.braziers.push(z); A.block(x, y, 8); Game.hazards.push(z);
        }
      });
    }
  },
  // wired in once Game exists (blob.js calls this at its end)
  install() {
    const P0 = Input.poll;
    Input.poll = function (dt) {
      P0.call(this, dt);
      if (!BossCine.held && !BossCine.grip) return;
      if (BossCine.held && (this.buf.attack > 0 || this.buf.roll > 0 || this.buf.heavy > 0 || this.pressed.has('Space') || this.pressed.has('Escape'))) BossCine.skipReq = true;
      this.buf.attack = this.buf.heavy = this.buf.roll = 0; this.weapon = null;
      for (const k of [...this.pressed]) if (/^Digit|^Key[QE]$/.test(k)) this.pressed.delete(k);
    };
    const M0 = Input.move; Input.move = function () { return BossCine.held ? (BossCine.walk || { x: 0, y: 0 }) : BossCine.grip ? { x: 0, y: 0 } : M0.call(this); };
    const A0 = Input.aimWorld; Input.aimWorld = function () { return BossCine.held && BossCine.aim ? BossCine.aim : A0.call(this); };
    const H0 = Input.held; Input.held = function (a) { return BossCine.held || BossCine.grip ? false : H0.call(this, a); };
    const C0 = Cam.update; Cam.update = function (dt, tx, ty, b) { const q = BossCine.camAt(tx, ty); return C0.call(this, dt, q ? q.x : tx, q ? q.y : ty, b); };
    const U0 = Game.update; Game.update = function (dt) { U0.call(this, dt); BossCine.hud(this); BossCine.tick(this, dt); };
    const S0 = Game.setup; Game.setup = function (o) { this.cine = null; this.camPin = null; BossCine.held = BossCine.grip = false; BossCine.lb = 0; BossCine.camK = 0; BossCine.zoom = 1; BossCine.card = null; BossCine.lastB = null; return S0.call(this, o); };
    Gen.hooks.build.push((A, F) => BossCine.furnish(A, F));
    // (the braziers' light goes in as lights of the chamber while the map is drawn, both with the shader and without)
    const LM = Light.map; Light.map = function (L, A, cx, cy, t, w, h, P) { return BossCine.lightPass(A, () => LM.call(this, L, A, cx, cy, t, w, h, P)); };
    const LR = Light.render; Light.render = function (c, A, cx, cy, t) { return BossCine.lightPass(A, () => LR.call(this, c, A, cx, cy, t)); };
    CineZoom.install();
  },
  // the HUD is replaced by ui.js after this file loads: the overlay is hung on whatever Game.hud is now
  hud(G) {
    if (!G.hud || G.hud._cine) return;
    const h0 = G.hud; G.hud = function (c) { h0.call(this, c); BossCine.draw(c, this); }; Object.assign(G.hud, h0); G.hud._cine = true;   // (keeps the other wrappers' marks: each re-wraps when its own is missing)
  },
};
// The zoom: the post shader's last pass, with the picture (not the HUD, not the vignette) scaled about the middle of the screen.
// Built from the pass the game already has (its source read back and one line changed), so it stays in step with post.js; if
// that line is ever not there, there is no zoom (the cine still plays).
const CineZoom = {
  prog: null, tried: false,
  make() {
    this.tried = true;
    try {
      const gl = Post.gl, sh = gl.getAttachedShaders(Post.pFinal); let fs = null, vs = null;
      for (const s of sh) { if (gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER) fs = gl.getShaderSource(s); else vs = gl.getShaderSource(s); }
      const A = 'vec2 sp = vec2(gl_FragCoord.x, osz.y - gl_FragCoord.y) / osz * hsz;', V = 'vec2 q = sp / hsz - 0.5;', HU = 'texture2D(hud, vec2(floor(sp.x) + 0.5, floor(sp.y) + 0.5) / hsz)';
      if (!fs || !vs || fs.indexOf(A) < 0 || fs.indexOf(V) < 0 || fs.indexOf(HU) < 0) return;
      fs = fs.replace('uniform sampler2D bloom, hud;', 'uniform sampler2D bloom, hud; uniform float zoomK; uniform vec2 zoomC;').replace(A, A + ' vec2 sp0 = sp; sp = zoomC + (sp - zoomC) / zoomK;')
        .replace(V, 'vec2 q = sp0 / hsz - 0.5;').replace(HU, 'texture2D(hud, vec2(floor(sp0.x) + 0.5, floor(sp0.y) + 0.5) / hsz)');
      if (fs.indexOf('zoomK;') < 0) return;
      this.prog = Post.prog(vs, fs);
    } catch (e) { this.prog = null; }
  },
  install() {
    if (typeof Post === 'undefined' || Post.draw._zoom) return;
    const D0 = Post.draw;
    Post.draw = function (fx, fy, t) {
      const z = BossCine.zoom;
      if (z > 1.002 && this.ok) {
        if (!CineZoom.tried) CineZoom.make();
        const p = CineZoom.prog;
        if (p && p.u.zoomK) {
          const gl = this.gl, p0 = this.pFinal; gl.useProgram(p); gl.uniform1f(p.u.zoomK, z); gl.uniform2f(p.u.zoomC, W / 2, H / 2);
          this.pFinal = p; try { return D0.call(this, fx, fy, t); } finally { this.pFinal = p0; }
        }
      }
      return D0.call(this, fx, fy, t);
    };
    Post.draw._zoom = true;
  },
};

class MonolithBoss extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = Pack.mboss;
    this.r = 26; this.height = 150; this.hitZ = 60; this.mass = 99; this.hp = this.maxHp = o.hp || 1600; this.maxPoise = this.poise = 9999; this.stage = 1; this.name = 'THE MONOLITH';
    this.goreSize = 2.6; this.band = 2; this.cd = 1.2; this.boss = true;
  }
  interruptible() { return false; }
  hurt(G, A, cut, away) { return this.stagedHurt(G, A, cut, away); }
  beginShift(G) { this.stage++; this.prev = this.state; this.state = 'shift'; this.t = 0; this.roared = false; G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5); }
  // a frame pixel of this sheet -> world (ground) position
  world(px, py) { return { x: this.x + px - this.ax, y: this.y + py - this.ay }; }
  update(dt, G) {
    const P = G.player, A = this.P.anim, J = this.P.json.animations; this.t += dt; this.animT += dt;
    const d = Math.hypot(P.x - this.x, (P.y - this.y) * 1.2);
    if (this.state === 'shift') {           // between stages: it can't be hurt; it shudders, the ground heaves, sludge rains, bloaters crawl out
      this.col = A.idle.index(this.animT * 2.5); this.row = A.idle.row;
      if (this.t > 0.7 && !this.roared) {
        this.roared = true; Cam.shake(1); Audio2.play('bossRoar', 0.8); G.hitstop = Math.max(G.hitstop, 8);
        FX.ring(this.x, this.y, 10, 170, 0.7, '#b060d0'); FX.ring(this.x, this.y, 8, 130, 0.55, '#6a4a8a'); Light.flash(this.x, this.y - 50, 160, '190,120,255', 0.45);
        const a = Math.atan2(P.y - this.y, P.x - this.x); if (d < 170) { P.vx += Math.cos(a) * 420; P.vy += Math.sin(a) * 420; }
        for (let k = 0; k < 3 + this.stage; k++) G.hazards.push(new Sludge(this.x + rr(-20, 20), this.y - 20, 120, P.x + rr(-90, 90), P.y + rr(-70, 70)));
        this.summon(G, (x, y) => new Bloater(x, y), this.stage - 1, 90, 150);
      }
      if (this.t > 1.9) { this.state = 'idle'; this.animT = 0; this.cd = 0.5; }
      this.physics(dt, G); return;
    }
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
          // later stages spit a spread: one more either side (stage 2), and one short and one long as well (stage 3)
          const a = Math.atan2(P.y - g.y, P.x - g.x), D = Math.hypot(P.x - g.x, P.y - g.y);
          if (this.stage >= 2) for (const o of [-0.5, 0.5]) G.hazards.push(new Sludge(g.x, g.y, s.height, g.x + Math.cos(a + o) * D, g.y + Math.sin(a + o) * D));
          if (this.stage >= 3) for (const k of [0.55, 1.45]) G.hazards.push(new Sludge(g.x, g.y, s.height, g.x + Math.cos(a) * D * k, g.y + Math.sin(a) * D * k));
          Audio2.play('splat', 0.7); Audio2.play('growl', 1.6);
        }
      }
      if (this.t >= an.total) {
        // the last stage chains: a lash straight into a spit, or the other way
        if (this.stage >= 3 && !this.chained) { this.chained = true; this.state = this.state === 'lash' ? 'spit' : 'lash'; this.t = 0; this.done = new Set(); }
        else { this.chained = false; this.state = 'idle'; this.animT = 0; this.cd = this.stage === 1 ? rr(0.6, 1.3) : this.stage === 2 ? rr(0.35, 0.8) : rr(0.2, 0.5); }
      }
    } else {
      this.col = A.idle.index(this.animT); this.row = A.idle.row;
      if (!this.dummy && this.cd <= 0) { this.state = d < 110 ? 'lash' : 'spit'; this.t = 0; this.done = new Set(); Audio2.play('bossRoar', 1.3); }
    }
    this.physics(dt, G);
  }
  drawShadow(c) { c.fillStyle = 'rgba(8,4,10,0.35)'; c.beginPath(); c.ellipse(Math.round(this.x), Math.round(this.y + 2), 40, 12, 0, 0, TAU); c.fill(); }
  die(G, A, cut, away) {
    const fr = this.P.sheet.frame(this.col, this.row);
    Gore.kill(G, this, fr, this.ax, this.ay, Object.assign({}, A, { style: 'whole' }), cut, away, { size: 2.6, band: 2, stuck: this.stuck && this.stuck.map(s => this.stuckNow(s)) });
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

Object.assign(Ram.prototype, Staged); Object.assign(MonolithBoss.prototype, Staged);
