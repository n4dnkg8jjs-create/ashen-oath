// FEEL — sight: rooms with no torches (room.theme.dark). In one, the picture is black except what the knight can see:
//   * the light he carries: a warm pool round him with a soft edge and a slow flicker, a little smaller each floor down
//   * cut off by walls and pillars: rays cast from him over the arena's walls (top and face), so a pillar throws a shadow
//     and hides what stands behind it. A wall face takes the light that reaches its foot; the lip of a wall top catches a
//     little of it, so the room's shape still reads at the edge of the pool
//   * what lights itself: demons' eyes and cracks glow before their bodies show (a small red light round each head, and in
//     the shader every hot pixel lights itself), flames, the beam, glowing mushrooms, open chests, every flash of light
//   * a room's darkness is laid over the world with soft edges, so the change from a lit room eases in across the doorway,
//     and his eyes adjust for a moment as he steps in
//   * lit rooms grow a little dimmer each floor down
// It works on the light map: with the shader, `Light.map` is wrapped and the dark drawn into the light canvas after it;
// without it (?post=0), `Light.render` is wrapped and the same light is multiplied over the scene, with the hot pixels
// put back on top so eyes and flames still burn in the dark.
'use strict';

const Sight = {
  k: 0.82, adapt: 1, inDark: false, extra: [], last: null,
  AMB: 0.035,                                     // what's left in the dark: almost nothing
  // the dark rooms of the arena: a generated floor's (room.theme.dark), or ones a test hands in (arena.sightRooms)
  rooms(A) { const F = A && A.dun && A.dun.floor; return (F ? F.rooms : (A && A.sightRooms) || []).filter(q => q.theme && q.theme.dark); },
  depth() { return (Game.run && Game.run.depth) || (Gen.floor && Gen.floor.depth) || 1; },
  // where it is dark, over the whole arena: 1 inside a dark room (and over its walls), 0 elsewhere, soft across doorways.
  // 8 px cells, blurred; kept until the arena or its list of dark rooms changes
  mask(A) {
    const R = this.rooms(A), key = R.map(q => q.id + ':' + q.x0 + ',' + q.y0).join('|');
    if (A._sight && A._sight.key === key) return A._sight;
    const cs = 8, mw = Math.ceil(A.w / cs) + 1, mh = Math.ceil(A.h / cs) + 1;
    let m = new Float32Array(mw * mh);
    for (const q of R) {
      const x0 = Math.max(0, Math.floor((q.x0 - 14) / cs)), x1 = Math.min(mw - 1, Math.ceil((q.x1 + 14) / cs)), y0 = Math.max(0, Math.floor((q.y0 - 30) / cs)), y1 = Math.min(mh - 1, Math.ceil((q.y1 + 14) / cs));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * mw + x] = 1;
    }
    for (let pass = 0; pass < 2; pass++) {                // two box blurs, 5 cells wide: a soft edge about 40 px across
      const o = new Float32Array(mw * mh);
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += m[y * mw + clamp(x + k, 0, mw - 1)]; o[y * mw + x] = s / 5; }
      const o2 = new Float32Array(mw * mh);
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += o[clamp(y + k, 0, mh - 1) * mw + x]; o2[y * mw + x] = s / 5; }
      m = o2;
    }
    return (A._sight = { key, m, mw, mh, cs, any: R.length > 0 });
  },
  at(M, x, y) {
    const fx = x / M.cs, fy = y / M.cs, x0 = clamp(Math.floor(fx), 0, M.mw - 2), y0 = clamp(Math.floor(fy), 0, M.mh - 2), u = clamp(fx - x0, 0, 1), v = clamp(fy - y0, 0, 1), m = M.m, w = M.mw;
    const a = m[y0 * w + x0], b = m[y0 * w + x0 + 1], c = m[(y0 + 1) * w + x0], d = m[(y0 + 1) * w + x0 + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },
  // once a sim step: how dark it is where he stands, and his eyes getting used to it
  update(G, dt) {
    const A = G.arena, P = G.player; if (!A || !P) return;
    const M = this.mask(A); if (!M.any) { this.k = 0.82; this.adapt = 1; this.inDark = false; return; }
    const here = this.at(M, P.x, P.y) > 0.5;
    if (here && !this.inDark) this.adapt = 0;
    this.inDark = here;
    this.adapt = Math.min(1, this.adapt + dt / 1.4);
    this.k = damp(this.k, here ? 1 : 0.82, 2.5, dt);
  },
  dim() { return Game.run ? 1 - Math.min(0.16, 0.016 * (this.depth() - 1)) : 1; },
  // the dark light for a view: w x h screen pixels from the world point (cx, cy). Returns null when no dark room is in view.
  // Two canvases at half resolution: mul (what's kept of the ordinary light, 0..255) and add (the dark room's own light,
  // `scale` = 255 or 128 for the shader's half-stored map), plus the darkness per cell (m) for the hot-pixel pass.
  compute(A, cx, cy, w, h, P, t, scale) {
    if (!A || !A.mask || !P) return null;
    const M = this.mask(A); if (!M.any) return null;
    const GW = Math.ceil(w / 2) + 1, GH = Math.ceil(h / 2) + 1, N = GW * GH, kk = this.k, dim = this.dim();
    // anything dark in view?
    let any = false;
    for (let y = cy - 16; y < cy + h + 16 && !any; y += 8) for (let x = cx - 16; x < cx + w + 16; x += 8) if (this.at(M, x, y) > 0.002) { any = true; break; }
    if (!any) return null;
    const B = this.buf && this.buf.N === N ? this.buf : (this.buf = { N, GW, GH, m: new Float32Array(N), v: new Float32Array(N), kind: new Uint8Array(N), rgb: new Float32Array(N * 3),
      mul: makeCanvas(GW, GH), add: makeCanvas(GW, GH) });
    B.mi = B.mi || B.mul.getContext('2d').createImageData(GW, GH); B.ai = B.ai || B.add.getContext('2d').createImageData(GW, GH);
    const mask = A.mask, faceM = A.faceM, aw = A.w, ah = A.h;
    // ---- the rays: from just above his feet, out to the first wall pixel
    const NR = 720, Rmax = 230, ex = P.x, ey = P.y - 3, dist = this.dist || (this.dist = new Float32Array(NR + 1));
    for (let r = 0; r < NR; r++) {
      const a = r / NR * TAU, ca = Math.cos(a), sa = Math.sin(a); let d = 2;
      for (; d < Rmax; d += 2) { const x = (ex + ca * d) | 0, y = (ey + sa * d) | 0; if (x < 0 || y < 0 || x >= aw || y >= ah || mask[y * aw + x] === 1) break; }
      dist[r] = d;
    }
    dist[NR] = dist[0];
    // ---- the lantern: radius by depth, his eyes adjusting, a slow flicker
    const ad = easeOutCubic(this.adapt), R = (110 - Math.min(22, (this.depth() - 1) * 2.4)) * (0.78 + 0.22 * ad) * (1 + 0.025 * Math.sin(t * 1.3) + 0.015 * Math.sin(t * 3.1 + 1)), I = 1.08 * (0.95 + 0.05 * Math.sin(t * 2.2));
    const m = B.m, v = B.v, kind = B.kind, rgb = B.rgb;
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const i = gy * GW + gx, wx = cx + gx * 2 + 1, wy = cy + gy * 2 + 1;
      const mm = this.at(M, wx, wy) * kk; m[i] = mm; v[i] = 0;
      const xi = wx | 0, yi = wy | 0, pi = yi * aw + xi, inb = xi >= 0 && yi >= 0 && xi < aw && yi < ah;
      kind[i] = !inb ? 2 : mask[pi] === 1 ? (faceM && faceM[pi] ? 1 : 2) : 0;
      if (mm < 0.002) continue;
      const dx = wx - ex, dy = wy - ey, d = Math.sqrt(dx * dx + dy * dy); if (d > R) continue;
      let af = Math.atan2(dy, dx) / TAU * NR; if (af < 0) af += NR;
      const r0 = af | 0, fr = af - r0, dr = dist[r0] + (dist[r0 + 1] - dist[r0]) * fr;
      // (a wall's first few pixels facing him take the light too: the near edge of a pillar's top, the side of a face)
      const vis = kind[i] ? clamp((dr + 9 - d) / 3, 0, 1) * 0.8 : clamp((dr - d) / 3 + 0.5, 0, 1); if (vis <= 0) continue;
      const q = d / R, f = Math.pow(clamp(1 - Math.pow(q, 2.2), 0, 1), 1.5);
      v[i] = vis * f;
    }
    // ---- walls: a face takes the light at its foot; a wall top catches a little at its lip
    for (let gx = 0; gx < GW; gx++) {
      let foot = 0, lip = 0;
      for (let gy = GH - 1; gy >= 0; gy--) {
        const i = gy * GW + gx, k = kind[i];
        if (k === 0) { foot = v[i]; lip = 0; }
        else if (k === 1) { v[i] = Math.max(v[i], foot * 0.9); lip = v[i]; }
        else { v[i] = Math.max(v[i], lip * 0.55); lip *= 0.5; foot = 0; }
      }
    }
    for (let gy = 0; gy < GH; gy++) for (const dir of [1, -1]) {
      let lip = 0;
      for (let gx = dir > 0 ? 0 : GW - 1; gx >= 0 && gx < GW; gx += dir) { const i = gy * GW + gx; if (kind[i] !== 2) lip = v[i]; else { v[i] = Math.max(v[i], lip * 0.5); lip *= 0.5; } }
    }
    // ---- the colour of it: the lantern's warm light, then what lights itself
    for (let i = 0; i < N; i++) { const l = v[i] * I; rgb[i * 3] = this.AMB + l * 1.0; rgb[i * 3 + 1] = this.AMB * 0.95 + l * 0.84; rgb[i * 3 + 2] = this.AMB * 1.15 + l * 0.66; }
    const blob = (x, y, r, cr, cg, cb, k) => {
      if (k <= 0.004 || r < 1) return;
      const gx0 = Math.max(0, Math.floor((x - r - cx) / 2)), gx1 = Math.min(GW - 1, Math.ceil((x + r - cx) / 2)), gy0 = Math.max(0, Math.floor((y - r - cy) / 2)), gy1 = Math.min(GH - 1, Math.ceil((y + r - cy) / 2));
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
        const dx = cx + gx * 2 + 1 - x, dy = cy + gy * 2 + 1 - y, q = (dx * dx + dy * dy) / (r * r); if (q >= 1) continue;
        const f = (1 - q) * (1 - q) * k, i = (gy * GW + gx) * 3; rgb[i] += cr * f; rgb[i + 1] += cg * f; rgb[i + 2] += cb * f;
      }
    };
    for (const f of Light.flashes) { const c = f.col.split(',').map(Number); blob(f.x, f.y, f.r, c[0] / 255, c[1] / 255, c[2] / 255, 0.9 * f.life / f.max); }
    for (const l of A.lights || []) blob(l.x, l.y + 30, l.r, 0.9, 0.6, 0.32, 0.9);
    for (const s of this.extra) blob(s.x, s.y, s.r, s.c[0], s.c[1], s.c[2], s.k);
    for (const e of Game.enemies || []) {            // eyes in the dark: a faint red light round each head
      if (e.dead || !e.P || !e.headPoint) continue;
      let hp = null; try { hp = e.headPoint(); } catch (er) { hp = null; }
      if (hp) blob(hp.x, hp.y + 2, e.boss ? 30 : 16, 1, 0.28, 0.12, e.boss ? 0.35 : 0.28);
    }
    // ---- out: mul keeps the ordinary light where it isn't dark; add is the dark room's light where it is
    const md = B.mi.data, ad_ = B.ai.data;
    for (let i = 0; i < N; i++) {
      const mm = m[i], j = i * 4, keep = (1 - mm) * dim * 255;
      md[j] = md[j + 1] = md[j + 2] = keep; md[j + 3] = 255;
      ad_[j] = Math.min(255, rgb[i * 3] * mm * scale); ad_[j + 1] = Math.min(255, rgb[i * 3 + 1] * mm * scale); ad_[j + 2] = Math.min(255, rgb[i * 3 + 2] * mm * scale); ad_[j + 3] = 255;
    }
    B.mul.getContext('2d').putImageData(B.mi, 0, 0); B.add.getContext('2d').putImageData(B.ai, 0, 0);
    return (this.last = B);
  },
  // lay it over a light canvas L (screen pixels from 0,0)
  apply(L, B) {
    const s = L.imageSmoothingEnabled; L.imageSmoothingEnabled = true;
    L.globalCompositeOperation = 'multiply'; L.drawImage(B.mul, 0, 0, B.GW * 2, B.GH * 2);
    L.globalCompositeOperation = 'lighter'; L.drawImage(B.add, 0, 0, B.GW * 2, B.GH * 2);
    L.globalCompositeOperation = 'source-over'; L.imageSmoothingEnabled = s;
  },
  dimOnly(L, w, h) { const d = this.dim(); if (d >= 0.999) return; const g = Math.round(d * 255); L.globalCompositeOperation = 'multiply'; L.fillStyle = `rgb(${g},${g},${g})`; L.fillRect(0, 0, w, h); L.globalCompositeOperation = 'source-over'; },
  // (the plain 2D path) put the scene's hot pixels back over the dark: flames, eyes, cracks, sparks light themselves
  hot(c, src, B) {
    if (!this.hc) { this.hc = makeCanvas(W, H); this.hx = this.hc.getContext('2d'); this.hi = this.hx.createImageData(W, H); }
    const s = src.data, d = this.hi.data, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 4, mm = B.m[((y + 1) >> 1) * B.GW + ((x + 1) >> 1)];
      if (mm < 0.02) { d[j + 3] = 0; continue; }
      const r = s[j] / 255, g = s[j + 1] / 255, b = s[j + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const hot = clamp(sm(0.6, 0.88, mx) * sm(0.3, 0.55, mx - mn) + sm(0.9, 0.99, mn), 0, 1) * mm;
      if (hot < 0.02) { d[j + 3] = 0; continue; }
      d[j] = Math.min(255, s[j] * 1.06); d[j + 1] = Math.min(255, s[j + 1] * 1.06); d[j + 2] = Math.min(255, s[j + 2] * 1.06); d[j + 3] = hot * 255;
    }
    this.hx.putImageData(this.hi, 0, 0); c.drawImage(this.hc, 0, 0);
  },
};

// ------------------------------------------------------------------ wiring
{
  // the shader's light map: drawn as ever, then the dark laid into it
  const map0 = Light.map;
  Light.map = function (L, A, cx, cy, t, w, h, P) {
    map0.call(this, L, A, cx, cy, t, w, h, P);
    if (!this.on) return;
    let B = null; try { B = Sight.compute(A, cx, cy, w, h, P, t, 128); } catch (e) { console.warn('sight', e); }
    if (B) Sight.apply(L, B); else Sight.dimOnly(L, w, h);
  };
  // the plain 2D path: the light canvas built as ever (but not yet laid on), the dark laid into it, then multiplied over the
  // scene, and the hot pixels put back
  const render0 = Light.render, stub = { drawImage() {}, set globalCompositeOperation(v) {}, get globalCompositeOperation() { return 'source-over'; } };
  Light.render = function (c, A, cx, cy, t) {
    if (!this.on) return;
    let B = null; try { B = Sight.compute(A, cx, cy, W, H, Game.player, t, 255); } catch (e) { console.warn('sight', e); }
    if (!B && Sight.dim() >= 0.999) return render0.call(this, c, A, cx, cy, t);
    render0.call(this, stub, A, cx, cy, t);
    if (B) Sight.apply(this.lx, B); else Sight.dimOnly(this.lx, W, H);
    const src = B ? c.getImageData(0, 0, W, H) : null;
    c.globalCompositeOperation = 'multiply'; c.drawImage(this.cv, 0, 0); c.globalCompositeOperation = 'source-over';
    if (B) Sight.hot(c, src, B);
  };
  const update0 = Game.update;
  Game.update = function (dt) { const r = update0.call(this, dt); if (!this.paused) try { Sight.update(this, dt); } catch (e) { console.warn('sight', e); } return r; };
  const setup0 = Game.setup;
  Game.setup = function (o) { setup0.call(this, o); Sight.k = 0.82; Sight.adapt = 1; Sight.inDark = false; Sight.extra = []; };
}

// ------------------------------------------------------------------ the test
// dark: the pillar room of the fixed dungeon with no light but what he carries. He climbs in from the entry hall (the
// dark eases in across the doorway), and walks round the pillars while three demons come at him out of the dark: their
// eyes first, then their bodies as they reach his light. One waits behind a pillar, hidden until he rounds it.
TESTS.dark = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2800, seed: 23 });
  this.label = 'TEST  dark'; this.sub = 'a room with no torches: his light, the pillars\' shadows, eyes in the dark, the doorway easing in';
  const A = this.arena, P = this.player;
  A.sightRooms = [Props.survey(A, { x0: 288, y0: 2352, x1: 672, y1: 2640, kind: 'dark', theme: { dark: true } })];
  const ds = [[330, 2400], [620, 2420], [470, 2460]].map(([x, y]) => { const e = new Demon(x, y, { hp: 40 }); e.dummy = true; this.enemies.push(e); return e; });
  const hid = new Demon(640, 2580, { hp: 40 }); hid.dummy = true; this.enemies.push(hid);
  Loot.chest(A, 576, 2414, 'iron', ['heal']);
  const route = [[480, 2700], [480, 2610], [430, 2580], [430, 2520], [520, 2520], [610, 2530], [620, 2620]];
  let i = 0;
  TESTS.bot.call(this, S, press, aimAt, goTo, { range: 26 });
  const bot = this.scriptTick;
  this.scriptTick = t => {
    at(6.5, 'wake', () => { for (const e of ds) { e.dummy = false; e.cd = 1.2; } });
    at(9.5, 'wake2', () => { hid.dummy = false; hid.cd = 1; });
    if (t > 7.5 && this.enemies.some(e => !e.dead && !e.dummy && Math.hypot(e.x - P.x, e.y - P.y) < 60)) { bot(t); return; }
    const r = route[i]; aimAt(P.x, P.y - 40);
    if (!r) { S.move = { x: 0, y: 0 }; return; }
    if (goTo(r[0], r[1], 4)) i++;
  };
};
