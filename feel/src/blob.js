// FEEL — the monoliths, redone as creatures drawn in code (no sprite sheets).
//   body:      a tall standing column of dark flesh (the monoliths' shape): a surface of revolution whose rolls swell, sag and
//              breathe, its foot spreading into the floor, lumps and warts set into it, lit from the upper left in four flat
//              tones with a wet highlight, creased where the lumps meet, a 1 px outline. Rendered per pixel every frame.
//   eye:       one large wet eye that follows the knight: veined sclera, a sick green iris, a slit pupil that narrows when it
//              attacks, heavy lids that blink, squeeze shut when it is hurt and peel right back when it is exposed.
//   tentacles: chains (verlet with a pose they are pulled toward) that sway, rear, whip down on a marked spot and lie there.
//              Any part of one that the knight's weapon reaches can be hit; two hits cut it there. The stump sprays and pulls
//              back in, the cut length falls and writhes, and after a few seconds another pushes out.
//   vomit:     no cannon shot: it convulses, then the sludge comes up in gulps, each a few big glossy gobbets that fly in an
//              arc, run together as they land, splash smaller globs on and pool into a solid puddle with a thick lip that hurts
//              and slows while it is fresh, then dries and fades.
//   the gullet: a mouth on four legs that keeps its distance, heaves and spits the sludge (drawn from its own sheet, made by
//              source/make_gullet.py the way the demon and the bloater are made).
//   the boss:  heads sunk all over its body; its tentacles are necks that end in heads and come out of those places. Three
//              stages (the Staged mixin): it tears open and more heads surface, it drags itself after the knight, its eye
//              swells and becomes the weak point, and heads on spider legs drop out of it.
// How it sits in the game: the bodies are Enemy subclasses with a stand-in for the sprite pack (fakePack), so the knight's
// weapons, the javelin and the aim find them as they find anything else. Each tentacle keeps one small Enemy (TentacleEnd) in
// Game.enemies, riding whichever stretch of it is nearest the knight; its stretches are drawn by TentSection entries in
// Game.hazards, each at its own depth; vomit and its puddles are one pair of entries there (Bile). Game.update and
// Game.bodies (tentacles are not obstacles) are wrapped in this file. Monolith and MonolithBoss are replaced on its last line.
'use strict';

// ------------------------------------------------------------------ tools and colours
// cosmetic randomness (twitches, veins, sway) has its own generator, so the game's seeded one is kept for what matters
const BV = (() => { let s = 0x2545f491; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; })();
const bv = (a, b) => a + BV() * (b - a);
const YK = 0.85;                                                   // distances up and down the screen are foreshortened
const P32 = c => (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
const hexOf = c => '#' + c.map(v => (v | 256).toString(16).slice(1)).join('');

const BLOBC = {
  // Nearly all black, like the demons' hide: a cold violet-black shade, two dark tones, a dull rim where the light catches it
  // and a small wet glint. Colour is kept for what matters: the eye, the inside of a mouth, raw cuts and holes.
  ink: [8, 6, 11],
  skin: [[15, 11, 20], [24, 18, 31], [39, 31, 49], [66, 55, 82], [164, 154, 200]],
  face: [null, [30, 27, 36], [52, 48, 58], [78, 74, 84], [106, 102, 110]],              // the sunken heads: a dead grey, a little lighter than the body
  head: [null, [40, 36, 48], [72, 68, 80], [106, 102, 112], [140, 136, 142]],           // a head out on its neck: the same grey, lighter still
  pit: [15, 6, 13], tooth: [200, 190, 160], toothS: [140, 128, 106], mouth: [40, 7, 14], gum: [128, 30, 36], glow: [214, 232, 96],
  sclera: [228, 218, 186], scleraS: [174, 158, 140], scleraR: [206, 138, 118], vein: [172, 40, 38], socket: [44, 11, 24], tear: [248, 242, 222],
  iris: [[58, 72, 16], [128, 150, 28], [188, 202, 62]], irisHot: [[110, 40, 10], [214, 120, 22], [250, 196, 70]], pupil: [8, 4, 8], glint: [255, 252, 240],
  bile: [34, 26, 52], flash: [255, 226, 206],
};
const SKIN32 = BLOBC.skin.map(P32), INK32 = P32(BLOBC.ink);
// tentacle palettes: ink, shade, mid, lit, the dots along it
const TPAL = {
  arm: { ink: hexOf(BLOBC.ink), shade: '#0f0b14', mid: '#1a1422', lit: '#3a3049', dot: '#7c7092' },
  neck: { ink: hexOf(BLOBC.ink), shade: '#100c16', mid: '#1c1625', lit: '#3e344e', dot: '#746a86' },
  flash: { ink: hexOf(BLOBC.ink), shade: '#fff8f0', mid: '#fff8f0', lit: '#fff8f0', dot: '#fff8f0' },
};

// a pixel disc of diameter d (cached): the brush everything tube-shaped is drawn with
const STAMPS = {};
function stamp(d, col) {
  const k = d + col; if (STAMPS[k]) return STAMPS[k];
  const cv = makeCanvas(d, d), c = cv.getContext('2d'), r2 = d * d / 4 - 0.3; c.fillStyle = col;
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) if (d <= 2 || (x + 0.5 - d / 2) ** 2 + (y + 0.5 - d / 2) ** 2 <= r2) c.fillRect(x, y, 1, 1);
  return (STAMPS[k] = cv);
}
// a flat silhouette of a canvas in one colour (hit flashes)
function silhouette(cv, col) {
  const c = makeCanvas(cv.width, cv.height), x = c.getContext('2d');
  x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  return c;
}

// New hazards are handed over after the step: one pushed while the game is filtering its hazards list would be dropped.
const BlobQ = [];
const addHazard = h => BlobQ.push(h);
{
  const update = Game.update;
  Game.update = function (dt) { update.call(this, dt); while (BlobQ.length) this.hazards.push(BlobQ.shift()); };
}

// ------------------------------------------------------------------ heads
// A head as a grid of tones: 0 nothing, 1-4 flesh (shade to light), 5 pit (sockets, nose), 6 tooth, 7 mouth, 8 gum, 10 tooth in
// shade. R: skull radius; face: -1 left, 0 front, 1 right, 2 the back of it; open: how far the jaw hangs (0-3 px).
const HEADG = {};
function headGrid(R, face, open, sunk) {
  const key = [R, face, open, sunk ? 1 : 0].join(); if (HEADG[key]) return HEADG[key];
  const w = Math.round(R * 2) + 4, cx = (w - 1) / 2, ry = R * (sunk ? 1.12 : 1.04), cy = Math.ceil(ry) + 1, jaw = Math.round(cy + ry * 0.5), h = cy + Math.ceil(ry) + 2 + open;
  const g = new Uint8Array(w * h), fx = face === 2 ? 0 : face * Math.max(1, Math.round(R * 0.28)), feat = R >= 3.4 && face !== 2;
  const set = (x, y, t) => { x = Math.round(x); if (x >= 0 && y >= 0 && x < w && y < h && g[y * w + x]) g[y * w + x] = t; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gape = y >= jaw && y < jaw + open, sy = y >= jaw + open ? y - open : gape ? jaw - 1 : y;        // rows below the jaw line slide down
    const v = (sy - cy) / ry, tp = v > 0.1 ? 1 - 0.34 * (v - 0.1) / 0.9 : 1, u = (x - cx) / (R * tp), d2 = u * u + v * v; if (d2 >= 1) continue;   // a skull: wide in the brow, narrow in the jaw
    if (gape) { g[y * w + x] = Math.abs(x - cx - fx * 0.5) <= R * tp * Math.sqrt(1 - v * v) - 1.6 && feat ? 7 : 1; continue; }
    const l = -u * 0.5 - v * 0.62 + Math.sqrt(1 - d2) * 0.6;
    g[y * w + x] = l > 0.9 ? 4 : l > 0.52 ? 3 : l > 0.04 ? 2 : 1;
  }
  const glow = [];
  if (feat) {
    const big = R >= 4.4 ? 2 : 1, sw = R >= 5.4 ? 3 : big, ex = sw === 3 ? 2 : Math.max(1, Math.round(R * 0.36)), ey = cy - Math.max(1, Math.round(R * 0.4));
    for (const sd of [-1, 1]) {
      const far = face !== 0 && sd === face, wd = far ? Math.max(1, sw - 1) : sw, x0 = Math.round(cx + fx + sd * ex + (sd < 0 ? -(wd - 1) : 0));
      for (let k = 0; k < wd; k++) { for (let j = 0; j < big; j++) set(x0 + k, ey + j, 5); set(x0 + k, ey - 1, 1); }      // a socket under a heavy brow
      const outer = x0 + (sd < 0 ? 0 : wd - 1), inner = x0 + (sd < 0 ? wd - 1 : 0);
      if (sunk) { set(outer, ey + big, 5); if (wd > 1 && big > 1) set(inner, ey, 1); }                      // sunk in the body: dragged down at the outer corner, the look of something drowning
      else { if (wd > 1 && big > 1) set(outer, ey, 1); set(outer + sd, ey + big + 1, 1); set(outer, ey + big + 1, 1); }   // out on a neck: slanted in under the brow, the cheeks hollow
      glow.push((ey + big - 1) * w + x0 + (sd < 0 ? wd - 1 : 0));
    }
    set(cx + fx * 1.3, cy + 1, 5);                                                                           // the nose: a hole
    const tw = Math.max(1, Math.round(R * 0.36));
    if (sunk) { for (let j = -1; j <= open; j++) for (let k = -tw; k <= tw; k++) if (Math.abs(k) < tw || (j > -1 && j < open)) set(cx + fx + k, jaw + j, 7); }       // a mouth stretched open: no teeth, only the dark
    else for (let k = -tw - 1; k <= tw + 1; k++) {
      if (Math.abs(k) > tw) { set(cx + fx + k, jaw - 1, 1); if (!open) set(cx + fx + k, jaw, 5); continue; }  // the corners of the mouth, pulled down
      set(cx + fx + k, jaw - 1, (k + tw) % 2 ? 6 : 10);                                                      // upper teeth
      if (open > 0) set(cx + fx + k, jaw + open, (k + tw) % 2 ? 10 : 6);                                     // lower teeth, when the jaw hangs
      else set(cx + fx + k, jaw, k % 2 === 0 ? 1 : 2);                                                       // clenched: a dark line under them
    }
  }
  return (HEADG[key] = { w, h, g, cx: Math.round(cx), cy, glow });
}
const HEADPAL = [null, ...BLOBC.head.slice(1), BLOBC.pit, BLOBC.tooth, BLOBC.mouth, BLOBC.gum, BLOBC.glow, BLOBC.toothS];
// that head as a sprite with its outline (cached). lit: its eyes are alight; flash: the white hit silhouette
const HEADCV = {};
function headCanvas(R, face, open, lit, flash) {
  const key = [R, face, open, lit ? 1 : 0, flash ? 1 : 0].join(); if (HEADCV[key]) return HEADCV[key];
  const G = headGrid(R, face, open, false), cv = makeCanvas(G.w, G.h), c = cv.getContext('2d'), g = G.g, w = G.w, h = G.h;
  c.fillStyle = hexOf(BLOBC.ink);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!g[y * w + x] && ((x > 0 && g[y * w + x - 1]) || (x < w - 1 && g[y * w + x + 1]) || (y > 0 && g[(y - 1) * w + x]) || (y < h - 1 && g[(y + 1) * w + x]))) c.fillRect(x, y, 1, 1);
  for (let i = 0; i < g.length; i++) if (g[i]) { c.fillStyle = flash ? hexOf(BLOBC.flash) : hexOf(HEADPAL[g[i]]); c.fillRect(i % w, (i / w) | 0, 1, 1); }
  if (lit && !flash) { c.fillStyle = hexOf(BLOBC.glow); for (const i of G.glow) if (g[i] === 5) c.fillRect(i % w, (i / w) | 0, 1, 1); }
  cv.cx = G.cx; cv.cy = G.cy;
  return (HEADCV[key] = cv);
}

// ------------------------------------------------------------------ the skin: lumps into flat-toned pixels
class BlobSkin {
  constructor(w, h) {
    this.w = w; this.h = h; this.cv = makeCanvas(w, h); this.ctx = this.cv.getContext('2d'); this.img = this.ctx.createImageData(w, h);
    this.px = new Uint32Array(this.img.data.buffer); this.zb = new Float32Array(w * h); this.z2 = new Float32Array(w * h); this.lm = new Float32Array(w * h); this.own = new Int32Array(w * h); this.seq = 0;
  }
  clear() { this.px.fill(0); this.zb.fill(0); this.z2.fill(0); this.own.fill(0); }
  // one ellipsoid into the depth buffer: the nearest surface wins and keeps its light; the runner-up is kept to find creases
  ball(cx, cy, rx, ry, zc) {
    if (rx < 0.6 || ry < 0.6) return;
    const w = this.w, x0 = Math.max(1, Math.floor(cx - rx)), x1 = Math.min(w - 2, Math.ceil(cx + rx)), y0 = Math.max(1, Math.floor(cy - ry)), y1 = Math.min(this.h - 2, Math.ceil(cy + ry));
    const rz = (rx + ry) / 2, mr = Math.min(rx, ry), spec = mr > 5 ? Math.sqrt(1 - (1.75 / mr) ** 2) : 9;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = (x - cx) / rx, v = (y - cy) / ry, d2 = u * u + v * v; if (d2 >= 1) continue;
      const nz = Math.sqrt(1 - d2), z = BlobSkin.OFF + zc + nz * rz + 0.01, i = y * w + x;
      if (z > this.zb[i]) { this.z2[i] = this.zb[i]; this.zb[i] = z; this.own[i] = -1; const l = -u * 0.5 - v * 0.62 + nz * 0.6; this.lm[i] = l >= spec ? 2 : l; }
      else if (z > this.z2[i]) this.z2[i] = z;
    }
  }
  // A standing column: a surface of revolution round a vertical axis, R(h) its radius at height h above its foot (cx, base),
  // ox(h) how far the axis leans there. Seen from the front and above (T: how much of its round cross-section shows on screen),
  // so a ring round it curves down toward the viewer, and the top is seen from above. Every point of it, front and back, goes
  // into the depth buffer (the nearest wins): the back half only shows where the top curls over. Lit as the balls are, with
  // the slope of the profile in the normal: a bulge is lit along its top and dark under it, so the rolls of flesh read.
  column(cx, base, H, R, ox, T) {
    const w = this.w, hgt = this.h, id = ++this.seq, own = this.own;
    for (let h = 0; h <= H; h += 0.4) {
      const r = R(h); if (r < 0.6) continue;
      const dr = (R(h + 0.5) - R(Math.max(0, h - 0.5))) / (h < 0.5 ? 0.5 + h : 1), len = Math.sqrt(1 + dr * dr), ax = cx + ox(h);
      const x0 = Math.max(1, Math.floor(ax - r)), x1 = Math.min(w - 2, Math.ceil(ax + r));
      for (let x = x0; x <= x1; x++) {
        const u = (x - ax) / r; if (u * u >= 1) continue;
        const nz = Math.sqrt(1 - u * u);
        for (const zf of [nz, -nz]) {
          const y = Math.round(base - h + zf * r * T); if (y < 1 || y >= hgt - 1) continue;
          const z = BlobSkin.OFF + zf * r + h * 0.01, i = y * w + x;
          if (z > this.zb[i]) { if (own[i] !== id) { this.z2[i] = this.zb[i]; own[i] = id; } this.zb[i] = z; const l = (-0.5 * u - 0.62 * dr + 0.6 * zf) / len; this.lm[i] = l > 0.97 ? 2 : l; }
          else if (own[i] !== id && z > this.z2[i]) this.z2[i] = z;
        }
      }
    }
  }
  shade(pal, baseY) {
    const w = this.w, n = w * this.h, zb = this.zb, z2 = this.z2, lm = this.lm, px = this.px;
    for (let i = 0; i < n; i++) {
      const z = zb[i]; if (!z) continue;
      const l = lm[i]; let t = l >= 2 ? 4 : l > 0.84 ? 3 : l > 0.5 ? 2 : l > 0.04 ? 1 : 0;
      if (t < 4 && z2[i] > 0 && z - z2[i] < 1.5) t = Math.max(0, t - 1);                 // a crease where two lumps meet
      if (((i / w) | 0) >= baseY - 1) t = 0;                                             // where it sits on the floor
      px[i] = pal[t];
    }
  }
  outline(ink) {
    const w = this.w, h = this.h, px = this.px, zb = this.zb;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!zb[i] && (zb[i - 1] || zb[i + 1] || zb[i - w] || zb[i + w])) px[i] = ink; }
  }
  flush(flash) {
    if (flash > 0) {
      const d = this.img.data, F = BLOBC.flash;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] && this.zb[i >> 2]) { d[i] += (F[0] - d[i]) * flash; d[i + 1] += (F[1] - d[i + 1]) * flash; d[i + 2] += (F[2] - d[i + 2]) * flash; }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}

BlobSkin.OFF = 80;                                                 // (depths are kept positive: 0 is nothing)

// veins: crooked lines creeping in from the rim of the eye (unit-circle coordinates), spread so any first few are well apart
function makeVeins(n) {
  const V = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + bv(-0.2, 0.2); let x = Math.cos(a), y = Math.sin(a), h = a + Math.PI + bv(-0.5, 0.5); const line = [[x, y]], L = 3 + Math.floor(BV() * 4);
    for (let j = 0; j < L; j++) {
      x += Math.cos(h) * 0.12; y += Math.sin(h) * 0.12; h += bv(-0.45, 0.45); line.push([x, y]);
      if (j === 1 && BV() < 0.6) { let bx = x, by = y, bh = h + (BV() < 0.5 ? 0.9 : -0.9); const br = [[bx, by]]; for (let q = 0; q < 2; q++) { bx += Math.cos(bh) * 0.11; by += Math.sin(bh) * 0.11; br.push([bx, by]); } line.br = br; }
    }
    V.push(line);
  }
  return V;
}
const EYE32 = {}; for (const k of ['sclera', 'scleraS', 'scleraR', 'vein', 'socket', 'tear', 'pupil', 'glint', 'pit']) EYE32[k] = P32(BLOBC[k]);
// The eye, painted into the skin. E: cx, cy, rx, ry (the ball), oT, oB (how far the upper and lower lids stand open, 0..1),
// lx, ly (where it looks, px), ir (iris radius), pw, ph (the pupil's half width and height), veins, nv (how many show), hot.
function paintEye(S, E) {
  const { cx, cy, rx, ry, ir } = E, w = S.w, px = S.px, C = EYE32, ring = (1 + 2.3 / Math.min(rx, ry)) ** 2;
  const x0 = Math.max(1, Math.floor(cx - rx - 3)), x1 = Math.min(w - 2, Math.ceil(cx + rx + 3)), y0 = Math.max(1, Math.floor(cy - ry - 3)), y1 = Math.min(S.h - 2, Math.ceil(cy + ry + 3));
  const ix = cx + E.lx, iy = cy + E.ly, mix = (a, b) => P32([0, 1, 2].map(k => Math.round(a[k] + (b[k] - a[k]) * (E.hot || 0)))), I = [0, 1, 2].map(k => mix(BLOBC.iris[k], BLOBC.irisHot[k]));
  const inside = (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {              // the ball in its raw socket
    const u = (x - cx) / rx, v = (y - cy) / ry, e = u * u + v * v, i = y * w + x; if (e > ring || !S.zb[i]) continue;
    px[i] = e > 1 ? C.socket : e > 0.74 ? C.scleraR : v > 0.4 ? C.scleraS : C.sclera;
  }
  const seg = (a, b) => { const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]) * rx, Math.abs(b[1] - a[1]) * ry)) || 1; for (let j = 0; j <= n; j++) { const x = Math.round(cx + (a[0] + (b[0] - a[0]) * j / n) * rx), y = Math.round(cy + (a[1] + (b[1] - a[1]) * j / n) * ry); if (inside(x, y)) px[y * w + x] = C.vein; } };
  for (let k = 0; k < Math.min(E.nv, E.veins.length); k++) { const V = E.veins[k]; for (let j = 0; j < V.length - 1; j++) seg(V[j], V[j + 1]); if (V.br) for (let j = 0; j < V.br.length - 1; j++) seg(V.br[j], V.br[j + 1]); }
  for (let y = Math.floor(iy - ir); y <= Math.ceil(iy + ir); y++) for (let x = Math.floor(ix - ir); x <= Math.ceil(ix + ir); x++) {       // iris and slit
    const dx = x - ix, dy = y - iy, d = Math.hypot(dx, dy); if (d > ir || !inside(x, y)) continue;
    const slit = Math.abs(dy) <= E.ph ? Math.max(0.5, E.pw * Math.sqrt(1 - (dy / E.ph) ** 2)) : -1;
    px[y * w + x] = Math.abs(dx) <= slit ? C.pupil : d > ir - 1.15 ? I[0] : (Math.floor((Math.atan2(dy, dx) + Math.PI) * 4.5 + 0.5) % 2 === 0 || d < E.pw + 1.2) ? I[2] : I[1];
  }
  const gx = Math.round(ix - ir * 0.45), gy = Math.round(iy - ir * 0.5);
  for (const [ox, oy] of [[0, 0], [1, 0], [0, 1]]) if (inside(gx + ox, gy + oy) && (ir > 5 || !oy)) px[(gy + oy) * w + gx + ox] = C.glint;
  if (ir > 4 && inside(Math.round(ix + ir * 0.5), Math.round(iy + ir * 0.45) + 1)) px[Math.round(iy + ir * 0.45) * w + Math.round(ix + ir * 0.5)] = I[2];
  const L = SKIN32, py1 = 1.25 / ry;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {              // the lids close over it
    const u = (x - cx) / rx, v = (y - cy) / ry, e = u * u + v * v, i = y * w + x; if (e > 1 || !S.zb[i]) continue;
    const arc = Math.sqrt(1 - u * u), top = -E.oT * arc, bot = E.oB * arc;
    if (v < top) px[i] = v > top - py1 ? C.pit : v < top - 4.2 / ry && v > top - 4.2 / ry - py1 ? L[1] : u + v * 1.2 < -0.75 ? L[3] : L[2];       // upper lid: edge, a fold, lit skin
    else if (v > bot) px[i] = v < bot + py1 ? C.pit : L[1];
    else if (v < top + 1.7 / ry && E.oT < 0.97 && (px[i] === C.sclera || px[i] === C.scleraR)) px[i] = C.scleraS;                              // the lid's shadow on the ball
    else if (v > bot - py1 && (px[i] === C.scleraS || px[i] === C.scleraR || px[i] === C.sclera) && Math.abs(u) < 0.7) px[i] = C.tear;         // wet along the lower lid
  }
}

// The maw: a wide slit of a mouth under the eye. Shut, it is a dark seam with teeth knitted across it; it gapes to pour.
const MAW32 = { pit: P32(BLOBC.pit), mouth: P32(BLOBC.mouth), gum: P32(BLOBC.gum), tooth: P32(BLOBC.tooth), toothS: P32(BLOBC.toothS), bile: P32(BLOBC.bile), bileD: P32([14, 10, 22]) };
function paintMaw(S, M) {
  const w = S.w, px = S.px, C = MAW32, put = (x, y, c) => { const i = y * w + x; if (S.zb[i]) px[i] = c; };
  for (let x = Math.round(M.cx - M.w); x <= Math.round(M.cx + M.w); x++) {
    const u = (x - M.cx) / M.w, yc = M.cy + M.curve * u * u, hh = M.h * M.gape * Math.pow(Math.max(0, 1 - u * u), 0.6), ym = Math.round(yc);
    if (hh < 0.75) {
      put(x, ym, C.pit);
      if (Math.abs(u) < 0.9 && (x & 1) === 0) put(x, ym + ((x >> 1) & 1 ? -1 : 1), M.w > 10 || (x & 3) === 0 ? C.tooth : C.toothS);
      continue;
    }
    const ya = Math.round(yc - hh), yb = Math.round(yc + hh);
    for (let y = ya; y <= yb; y++) {
      let c = C.mouth;
      if (y === ya || y === yb) c = C.gum;
      else if (hh >= 2 && (y === ya + 1 || y === yb - 1) && x % 3 !== 0) c = C.tooth;
      else if (hh >= 3.4 && (y === ya + 2 || y === yb - 2) && x % 3 === 1) c = C.toothS;
      else if (M.bile > 0 && y > yc - 1 && Math.abs(u) < 0.55) c = (x * 3 + y) % 4 ? C.bileD : C.bile;
      put(x, y, c);
    }
    put(x, ya - 1, SKIN32[0]);
  }
}
// A face sunk in the body: the head grid in the paler tones, with a rim of shadow where the skin dips round it.
const FACE32 = [0, ...BLOBC.face.slice(1).map(P32), P32(BLOBC.pit), P32([190, 176, 146]), P32(BLOBC.mouth), P32(BLOBC.gum), P32(BLOBC.glow), P32([140, 126, 104])];
function paintFace(S, x, y, R, turn, open, tilt, lit) {
  const G = headGrid(R, turn, open, true), w = S.w, px = S.px, g = G.g;
  for (let gy = 0; gy < G.h; gy++) for (let gx = 0; gx < G.w; gx++) {
    const t = g[gy * G.w + gx], X = Math.round(x) - G.cx + gx + Math.round((gy - G.cy) * tilt), Y = Math.round(y) - G.cy + gy; if (X < 1 || Y < 1 || X >= w - 1 || Y >= S.h - 1) continue;
    const i = Y * w + X; if (!S.zb[i]) continue;
    if (t) px[i] = FACE32[t];
    else if ((gx > 0 && g[gy * G.w + gx - 1]) || (gx < G.w - 1 && g[gy * G.w + gx + 1]) || (gy > 0 && g[(gy - 1) * G.w + gx]) || (gy < G.h - 1 && g[(gy + 1) * G.w + gx])) px[i] = SKIN32[0];
  }
  if (lit) for (const k of G.glow) if (g[k] === 5) { const X = Math.round(x) - G.cx + k % G.w + Math.round((((k / G.w) | 0) - G.cy) * tilt), Y = Math.round(y) - G.cy + ((k / G.w) | 0), i = Y * w + X; if (S.zb[i]) px[i] = FACE32[9]; }
}

// what the knight's code expects of a sprite pack, for something that has no sheet
function fakePack(o) {
  const sheet = {
    fw: o.fw, fh: o.fh, ax: o.ax, ay: o.ay, rows: 1, oy: 0, headR: o.headR || null,
    frame: () => o.frame(), headC: () => o.headC(), bands: () => o.bands(),
    parts() { const m = new Uint8Array(this.fw * this.fh); for (let i = 0; i < m.length; i++) m[i] = o.part(i % this.fw, (i / this.fw) | 0); return m; },
    partAt(col, row, x, y, px, py) { const fx = Math.round(px - x + this.ax), fy = Math.round(py - y + this.ay); return fx < 0 || fy < 0 || fx >= this.fw || fy >= this.fh ? 0 : o.part(fx, fy); },
    tinted(t) { return silhouette(o.frame(), t); },
    draw(ctx, col, row, x, y, op) {
      if (op && op.alpha !== undefined) ctx.globalAlpha = op.alpha;
      ctx.drawImage(op && op.tint ? this.tinted(op.tint) : o.frame(), Math.round(x) - this.ax, Math.round(y) - this.ay);
      if (op && op.alpha !== undefined) ctx.globalAlpha = 1;
    },
  };
  return { sheet, shadow: null, anim: {}, json: { animations: {} } };
}

// ------------------------------------------------------------------ tubes (tentacles, necks, cut lengths)
// points a pixel apart along a chain, on screen, with the tube's width at each (a smooth curve through the nodes)
function tubeSamples(N, n, dia, f0, f1, len, S) {
  let m = 0; const X = i => N[i < 0 ? 0 : i >= n ? n - 1 : i].x, Y = i => { const p = N[i < 0 ? 0 : i >= n ? n - 1 : i]; return p.y - p.z; };
  for (let i = 0; i < n - 1; i++) {
    S.seg[i] = m;
    const xa = X(i - 1), xb = X(i), xc = X(i + 1), xd = X(i + 2), ya = Y(i - 1), yb = Y(i), yc = Y(i + 1), yd = Y(i + 2), L = Math.max(1, Math.ceil(Math.hypot(xc - xb, yc - yb) * 1.1));
    for (let j = 0; j < L; j++) {
      const u = j / L, u2 = u * u, u3 = u2 * u, f = f0 + (f1 - f0) * (i + u) / (n - 1);
      S.x[m] = 0.5 * (2 * xb + (xc - xa) * u + (2 * xa - 5 * xb + 4 * xc - xd) * u2 + (3 * xb - xa - 3 * xc + xd) * u3);
      S.y[m] = 0.5 * (2 * yb + (yc - ya) * u + (2 * ya - 5 * yb + 4 * yc - yd) * u2 + (3 * yb - ya - 3 * yc + yd) * u3);
      S.d[m] = dia(f); S.q[m] = f * len; m++;
    }
  }
  S.seg[n - 1] = m; S.x[m] = X(n - 1); S.y[m] = Y(n - 1); S.d[m] = dia(f1); S.q[m] = f1 * len; S.m = m + 1;
}
// samples a..b of a tube: outline, then three flat tones (shade below and right, light along the upper left), then its dots
// (suckers along the underside of an arm, the knuckles of a spine along the top of a neck). The tones run a little past
// both ends, so a tube drawn in several pieces (each at its own depth) shows no seam.
function drawTube(c, S, a, b, pal, side, deco) {
  const m = S.m; if (b <= a || !m) return;
  const T = pal.st || (pal.st = { ink: [], shade: [], mid: [], lit: [] }), st = (k, d) => T[k][d] || (T[k][d] = stamp(d, pal[k])), X = S.x, Y = S.y, D = S.d;
  for (let j = a; j < b; j++) { const d = D[j]; c.drawImage(st('ink', d + 2), Math.round(X[j] - d / 2) - 1, Math.round(Y[j] - d / 2) - 1); }
  const a2 = Math.max(0, a - 9), b2 = Math.min(m, b + 9);
  for (let j = a2; j < b2; j++) { const d = D[j]; c.drawImage(st(d <= 2 ? 'mid' : 'shade', d), Math.round(X[j] - d / 2), Math.round(Y[j] - d / 2)); }
  for (let j = a2; j < b2; j++) { const d = D[j]; if (d >= 3) c.drawImage(st('mid', d - 1), Math.round(X[j] - d / 2), Math.round(Y[j] - d / 2)); }
  for (let j = a2; j < b2; j++) { const d = D[j]; if (d >= 4) c.drawImage(st('lit', Math.max(1, (d * 0.42) | 0)), Math.round(X[j] - d / 2) + 1, Math.round(Y[j] - d / 2) + 1); }
  c.fillStyle = pal.dot;
  for (let j = Math.max(1, a); j < Math.min(m - 1, b); j++) {
    const d = D[j]; if (d < 4 || Math.floor(S.q[j] / deco.gap) === Math.floor(S.q[j - 1] / deco.gap)) continue;
    const tx = X[j + 1] - X[j - 1], ty = Y[j + 1] - Y[j - 1], L = Math.hypot(tx, ty) || 1, k = d * deco.off * side;
    c.fillRect(Math.round(X[j] - ty / L * k - 0.5), Math.round(Y[j] + tx / L * k - 0.5), 1, 1);
  }
}
// the raw end of a cut tube: dark rim, wet meat, a pale core
function drawCut(c, x, y, d) {
  c.drawImage(stamp(d + 2, hexOf(BLOBC.ink)), Math.round(x - d / 2) - 1, Math.round(y - d / 2) - 1);
  c.drawImage(stamp(d, '#4a0a10'), Math.round(x - d / 2), Math.round(y - d / 2));
  if (d >= 3) c.drawImage(stamp(d - 2, '#86191c'), Math.round(x - d / 2) + 1, Math.round(y - d / 2) + 1);
  if (d >= 6) { c.fillStyle = '#a8322a'; c.fillRect(Math.round(x) - 1, Math.round(y) - 2, 2, 1); }
  if (d >= 5) { c.fillStyle = '#cfc6ac'; c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 1, 1); }
}
const DECO = { arm: { gap: 4, off: 0.3 }, neck: { gap: 5, off: -0.3 } };

// ------------------------------------------------------------------ a tentacle
// A chain of nodes in 3D (ground x, y and height z). Each step every node keeps its momentum, is pulled toward the pose its
// state asks for (the tip more loosely than the root, so it lags and whips), and is kept within a link's length of the one
// before it. States: wake (boss: the face it will come out of stirs), emerge, idle, rear (the tell), strike, lie (spent on
// the ground: the time to cut it), wind + sweep (the boss's scything lash), stump, retract, gone.
class Tentacle {
  constructor(o, slot, cfg) {
    this.o = o; this.slot = slot; this.cfg = cfg; this.n = this.n0 = cfg.n; this.len = cfg.len; this.seg = cfg.len / (cfg.n - 1);
    this.head = !!cfg.head; this.hp = cfg.hp || 2; this.ph = bv(0, TAU); this.side = Math.cos(slot.out) >= 0 ? 1 : -1;
    this.state = cfg.wake ? 'wake' : 'emerge'; this.wake = cfg.wake || 0; this.t = 0; this.clock = bv(0, 9); this.ext = 0.05; this.dir = slot.out; this.kk = 5; this.pk = 'idle';
    this.jaw = 1; this.jawT = 0; this.flashT = 0; this.tx = 0; this.ty = 0; this.gone = false; this.hitNode = cfg.n - 1; this.ldt = DT; this.face = 0;
    this.S = { x: [], y: [], d: [], q: [], seg: [], m: 0 };
    const a = this.anchor(); this.nodes = [];
    for (let i = 0; i < this.n; i++) this.nodes.push({ x: a.x, y: a.y, z: a.z, px: a.x, py: a.y, pz: a.z });
    this.end = new TentacleEnd(this); this.dia = f => Math.max(1, Math.round(lerp(cfg.d0, cfg.d1, Math.pow(clamp(f, 0, 1), 0.85))));
  }
  anchor() { const o = this.o, s = this.slot; return { x: o.x + s.X * o.hx, y: o.y + s.gy, z: Math.max(1, s.gy - o.oy - s.Y * o.hy) }; }
  register(G) { G.enemies.push(this.end); for (let i = 0; i < this.n - 1; i += 3) addHazard(new TentSection(this, i, Math.min(i + 3, this.n - 1))); }
  get busy() { return this.state === 'rear' || this.state === 'strike' || this.state === 'wind' || this.state === 'sweep'; }
  get ready() { return this.state === 'idle' && this.ext >= 1; }
  // how far along the ground it can strike from where it is rooted
  groundReach(a = this.anchor()) { return Math.sqrt(Math.max(100, (this.len * 0.92) ** 2 - a.z * a.z)); }
  canReach(x, y) { const a = this.anchor(); return Math.hypot(x - a.x, (y - a.y) / YK) < this.groundReach(a); }
  // the lash: it rears over a mark on the floor, then whips down on it
  lash(tx, ty, o) {
    const a = this.anchor(), dx = tx - a.x, dy = (ty - a.y) / YK, D = Math.hypot(dx, dy) || 1, k = Math.min(1, this.groundReach(a) / D);
    this.tx = a.x + dx * k; this.ty = a.y + dy * k * YK; this.state = 'rear'; this.t = 0; this.rearT = o.rear; this.lieT = o.lie; this.dmg = o.dmg; this.hitR = o.hitR || 11;
  }
  // the scythe: laid out along a0, then swept flat across the floor to a1
  sweep(a0, a1, R, o) { this.sa0 = this.sa = a0; this.sa1 = a1; this.sR = Math.min(R, this.groundReach()); this.state = 'wind'; this.t = 0; this.windT = o.wind; this.sweepT = o.dur; this.dmg = o.dmg; this.swHit = false; }
  // where node i (s of the way along) wants to be
  pose(i, s, A, q) {
    const T = this.clock, L = this.len * this.ext, ph = this.ph;
    let d, z, w = 0, dir = this.dir;
    switch (this.pk) {
      case 'rear': {
        const zm = Math.min(this.len * 0.5, this.head ? 58 : 40);
        d = L * (0.36 * Math.sin(Math.PI * s) - 0.14 * s); z = A.z * (1 - s) + 3 + zm * Math.pow(s, 0.7) * Math.min(1, this.t / 0.18 + 0.3); w = Math.sin(T * 41 + i) * 1.4 * s; break;
      }
      case 'strike': {
        const dx = this.tx - A.x, dy = this.ty - A.y, e = Math.pow(s, 0.9);
        q.x = A.x + dx * e; q.y = A.y + dy * e; q.z = A.z * Math.pow(1 - s, 1.5) + 5 * Math.sin(Math.PI * s); return;
      }
      case 'wind': case 'sweep': dir = this.sa; d = this.sR * s; z = A.z * (1 - s) * (1 - s) + (this.pk === 'wind' ? 2 + 12 * s : 2); w = this.pk === 'wind' ? Math.sin(T * 36 + i) * 1.2 * s : 0; break;
      case 'thrash': d = L * 0.8 * s; z = A.z * (1 - s) + 5 + 16 * s * Math.abs(Math.sin(T * 9 + ph)); w = Math.sin(T * 14 + ph - s * 3) * (4 + 13 * s); break;
      default:
        if (this.head) { d = L * 0.6 * Math.pow(s, 0.9); z = A.z * Math.pow(1 - s, 2.2) + 3 + (22 + 5 * Math.sin(T * 1.1 + ph)) * Math.pow(s, 1.7); w = Math.sin(T * 1.25 + ph - s * 4) * (3 + 11 * s); }
        else { d = L * 0.72 * Math.pow(s, 0.9); z = A.z * (1 - s) * (1 - s) + 2 + (8 + 5 * Math.sin(T * 1.9 + ph)) * s * s * s; w = Math.sin(T * 1.45 + ph - s * 4.6) * (2 + 9 * s); }
    }
    const c = Math.cos(dir), sn = Math.sin(dir);
    q.x = A.x + c * d - sn * w; q.y = A.y + (sn * d + c * w) * YK; q.z = Math.max(0, z);
  }
  update(dt, G) {
    if (this.gone) return;
    this.t += dt; this.clock += dt; this.flashT -= dt; const P = G.player, A = this.anchor(), N = this.nodes;
    let k = 4.5, grav = 240, fr = 0.86; this.pk = 'idle';
    switch (this.state) {
      case 'wake': k = 40; if (this.t >= this.wake) { this.state = 'emerge'; this.t = 0; this.burst(G, A); } break;
      case 'emerge': this.ext = Math.min(1, this.ext + dt / 0.75); k = 6; if (this.ext >= 1) { this.state = 'idle'; this.t = 0; } break;
      case 'idle': case 'flinch': {
        const want = this.slot.out + clamp(angDiff(this.slot.out, Math.atan2((P.y - A.y) / YK, P.x - A.x)), -1.25, 1.25) * 0.85;
        this.dir += angDiff(this.dir, want) * Math.min(1, dt * 2.5); this.kk = approach(this.kk, 4.5, dt * 4); k = this.kk;
        if (this.state === 'flinch' && this.t > 0.3) this.state = 'idle';
        break;
      }
      case 'rear':
        this.pk = 'rear'; k = 12; this.dir += angDiff(this.dir, Math.atan2((this.ty - A.y) / YK, this.tx - A.x)) * Math.min(1, dt * 14);
        if (this.t >= this.rearT) { this.state = 'strike'; this.t = 0; Audio2.play('swingHeavy', this.head ? 0.8 : 1.2); }
        break;
      case 'strike': {
        this.pk = 'strike'; k = 46; fr = 0.6; const tip = N[this.n - 1];
        if (this.t > 0.05 && (Math.hypot(tip.x - this.tx, tip.y - this.ty, tip.z) < 7 || this.t > 0.17)) this.impact(G);
        break;
      }
      case 'lie': k = 0; grav = 700; if (this.t >= this.lieT) { this.state = 'idle'; this.t = 0; this.kk = 0.7; } break;
      case 'wind': this.pk = 'wind'; k = 9; if (this.t >= this.windT) { this.state = 'sweep'; this.t = 0; Audio2.play('swingHeavy', 0.6); } break;
      case 'sweep':
        this.pk = 'sweep'; k = 28; fr = 0.7; this.sa = this.sa0 + (this.sa1 - this.sa0) * easeInOutQuad(clamp(this.t / this.sweepT, 0, 1)); this.sweepHit(G);
        if (this.t >= this.sweepT) { this.state = 'lie'; this.t = 0; this.lieT = 0.6; }
        break;
      case 'stump': this.pk = 'thrash'; k = 9; this.spurt(dt, 1 - this.t / 1.5); if (this.t > 0.95) { this.state = 'retract'; this.t = 0; } break;
      case 'retract': this.ext -= dt / 0.4; k = 9; this.spurt(dt, 0.4); if (this.ext <= 0.06) { this.gone = true; this.state = 'gone'; this.end.dead = true; this.o.onGone(G, this); return; } break;
    }
    this.chain(dt, A, k, grav, fr);
    this.headTick(dt, G);
    this.place(G);
  }
  // the chain: momentum, the pull of the pose (k: how hard), links kept to length, the floor
  chain(dt, A, k, grav, fr) {
    const N = this.nodes, n = this.n, damp_ = Math.pow(fr, dt * 60), vs = dt / this.ldt, q = { x: 0, y: 0, z: 0 }; this.ldt = dt;
    N[0].x = N[0].px = A.x; N[0].y = N[0].py = A.y; N[0].z = N[0].pz = A.z;
    for (let i = 1; i < n; i++) {
      const p = N[i], s = i / (this.n0 - 1), vx = (p.x - p.px) * damp_ * vs, vy = (p.y - p.py) * damp_ * vs, vz = (p.z - p.pz) * damp_ * vs - grav * dt * dt;
      p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy; p.z += vz;
      if (k > 0) { this.pose(i, s, A, q); const a = 1 - Math.exp(-k * (1 - 0.45 * s) * dt); p.x += (q.x - p.x) * a; p.y += (q.y - p.y) * a; p.z += (q.z - p.z) * a; }
    }
    const max = this.seg * this.ext;
    for (let it = 0; it < 2; it++) for (let i = 1; i < n; i++) {
      const a = N[i - 1], p = N[i], dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, d = Math.hypot(dx, dy, dz);
      if (d > max && d > 0.001) { const f = max / d; p.x = a.x + dx * f; p.y = a.y + dy * f; p.z = a.z + dz * f; }
    }
    for (let i = 1; i < n; i++) { const p = N[i], mz = this.dia(i / (this.n0 - 1)) * 0.4; if (p.z < mz) { p.z = mz; if (k === 0) { p.px += (p.x - p.px) * 0.35; p.py += (p.y - p.py) * 0.35; } } }
  }
  // a head on the end: its jaw works, and it looks where it is going
  headTick(dt, G) {
    const P = G.player, N = this.nodes, n = this.n;
    if (this.head) {
      this.jawT -= dt;
      if (this.state === 'rear' || this.state === 'wind') this.jaw = 3;
      else if (this.state === 'strike' || this.state === 'sweep') this.jaw = this.t < 0.08 ? 3 : 2;
      else if (this.jawT <= 0) { this.jawT = bv(0.12, this.state === 'lie' ? 0.3 : 0.9); this.jaw = this.state === 'lie' ? (BV() < 0.5 ? 2 : 1) : (BV() < 0.55 ? 0 : BV() < 0.7 ? 1 : 2); }
      const tip = N[n - 1], pv = N[n - 2], lying = this.state === 'lie' || this.state === 'strike' || this.state === 'sweep';
      const vx = lying ? tip.x - pv.x : P.x - tip.x, vy = lying ? (tip.y - tip.z) - (pv.y - pv.z) : (P.y - 14) - (tip.y - tip.z);
      this.face = Math.abs(vx) > Math.abs(vy) * 0.6 ? Math.sign(vx) : vy > 0 ? 0 : 2;
    }
  }
  // is there anything of it to hit (not while it is in its hole, or a stump); is it lying open (what the aim and the javelin go for)
  hittable() { return this.state !== 'wake' && this.state !== 'stump' && this.state !== 'retract' && this.ext > 0.6; }
  exposed() { return this.state === 'lie'; }
  // the part of it the knight can reach: the nearest low stretch of its outer two thirds. That is where a blow lands,
  // and where it is cut. Up in the air, or pulled in, there is nothing to hit.
  place(G) {
    const P = G.player, N = this.nodes, n = this.n;
    if (this.end.dead && this.state !== 'stump' && this.state !== 'retract' && !this.gone) { this.end = new TentacleEnd(this); G.enemies.push(this.end); }      // (taken from the list by something else: put back)
    const E = this.end; let best = -1, bd = 1e9;
    if (this.hittable()) for (let i = Math.max(2, Math.ceil(n * 0.3)); i < n; i++) {
      const p = N[i]; if (p.z > 24) continue;
      const d = Math.hypot(p.x - P.x, p.y - P.y); if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) { E.x = E.y = -9999; E.untargetable = true; }
    else { const p = N[best]; E.x = p.x; E.y = p.y; E.hitZ = p.z + 2; this.hitNode = best; E.untargetable = !this.exposed(); }
    tubeSamples(N, n, this.dia, 0, (n - 1) / (this.n0 - 1), this.len, this.S);
  }
  // it pushes out of the body: a wet tear, blood
  burst(G, A) {
    Blood.spray(A.x, A.y, A.z, this.slot.out, 1.2, 12, 120, { vzMin: 20, vzMax: 90 }); Blood.mistPuff(A.x, A.y, A.z, this.slot.out, 3);
    Audio2.play('gore', 1.5); FX.puff(A.x, A.y - A.z, 3, 20, null, '#5a2a3a');
  }
  impact(G) {
    const P = G.player, x = this.tx, y = this.ty, a = Math.atan2(y - this.o.y, x - this.o.x);
    this.state = 'lie'; this.t = 0; this.jaw = 0; this.jawT = 0.25;
    FX.puff(x, y, this.head ? 9 : 6, 46, null, '#6a5c60'); FX.ring(x, y, 3, this.hitR + 8, 0.25, '#c8b89a'); Cam.shake(this.head ? 0.26 : 0.16); Audio2.play('slam', this.head ? 1.1 : 1.5);
    if (Math.hypot(P.x - x, (P.y - y) * 1.2) < this.hitR + P.r && P.hurt(G, this.dmg, a) && this.head) { FX.scratch(P.x, P.y - 14, a + 1.2); Audio2.play('rake'); }
    for (const g of Blood.gibs) { const d = Math.hypot(g.x - x, g.y - y); if (d < 30 && d > 0.1) { g.vx += (g.x - x) / d * 80 / g.mass; g.vy += (g.y - y) / d * 80 / g.mass; g.vz += 60 / g.mass; g.rest = false; } }
  }
  sweepHit(G) {
    const P = G.player, N = this.nodes, tip = N[this.n - 1];
    if (G.frame % 3 === 0) FX.puff(tip.x, tip.y, 1, 30, this.sa + Math.PI / 2, '#6a5c60');
    if (this.swHit) return;
    for (let i = Math.ceil(this.n * 0.35); i < this.n; i++) {
      const p = N[i]; if (p.z > 14 || Math.hypot(P.x - p.x, (P.y - p.y) * 1.2) > 6 + P.r) continue;
      if (P.hurt(G, this.dmg, this.sa + Math.sign(this.sa1 - this.sa0) * Math.PI / 2)) this.swHit = true;
      break;
    }
  }
  // blood pumping from the cut end, in heartbeats
  spurt(dt, life) {
    const N = this.nodes, p = N[this.n - 1], q = N[this.n - 2], dir = Math.atan2(p.y - q.y, p.x - q.x), ph = (this.clock * 2.4) % 1, pulse = (ph < 0.14 ? 1 : ph > 0.3 && ph < 0.4 ? 0.55 : 0) * Math.max(0, life);
    if (pulse > 0) for (let j = 0; j < Math.ceil(3 * pulse); j++) { const a = dir + rr(-0.3, 0.3), sp = rr(60, 140) * (0.4 + pulse * 0.8); Blood.drop(p.x, p.y, Math.max(1, p.z), Math.cos(a) * sp, Math.sin(a) * sp * 0.85, rr(40, 120), rr(0.25, 0.6)); }
    else if (rnd() < 0.4) Blood.drop(p.x, p.y, Math.max(1, p.z), rr(-8, 8), rr(-8, 8), rr(0, 20), 0.2);
  }
  // a blow on it: it recoils and bleeds; the second (or one heavy one) takes it off where it was hit
  hit(G, A, cut, away) {
    if (this.gone || this.state === 'stump' || this.state === 'retract' || this.state === 'wake') return false;
    const N = this.nodes, k = clamp(this.hitNode, 1, this.n - 1), p = N[k], big = A.heavy || A.finisher || A.dmg >= 22;
    this.hp -= big ? 2 : 1; this.flashT = 0.08;
    for (let i = 1; i < this.n; i++) { const f = Math.max(0, 1 - Math.abs(i - k) / 4) * 3; N[i].px -= Math.cos(away) * f; N[i].py -= Math.sin(away) * f; N[i].pz -= f * 0.5; }
    Blood.spray(p.x, p.y, p.z + 2, away + angDiff(away, cut) * 0.5, 0.5, 12, 150); Blood.mistPuff(p.x, p.y, p.z + 2, away, 2);
    if (this.hp <= 0) { this.sever(G, k, cut, away); return true; }
    if (this.state === 'idle') { this.state = 'flinch'; this.t = 0; this.kk = 1; }
    return false;
  }
  sever(G, k, cut, away) {
    k = clamp(k, Math.max(2, Math.ceil(this.n * 0.25)), Math.max(2, Math.floor(this.n * 0.58))); const p = this.nodes[k];
    addHazard(new SeveredTentacle(this, k, away));
    this.n = k + 1; this.nodes.length = k + 1; this.state = 'stump'; this.t = 0; this.end.dead = true;
    Blood.spray(p.x, p.y, p.z + 2, away, 0.6, 30, 210); Blood.spray(p.x, p.y, p.z + 2, cut, 0.3, 10, 240, { vzMin: 40, vzMax: 110 }); Blood.mistPuff(p.x, p.y, p.z + 2, away, 6);
    for (let j = 0; j < 2; j++) Gore.chunk(p.x, p.y, p.z + 2, away + rr(-0.8, 0.8), rr(50, 130), { bleed: 0.8 });
    Audio2.play('gore', 1.3); this.o.onCut(G, this);
  }
  // the body is dead: the whole length drops
  drop(G, away) { if (!this.gone && this.state !== 'wake' && this.ext > 0.4 && this.n > 3) addHazard(new SeveredTentacle(this, 0, away)); this.gone = true; this.end.dead = true; }
  // nodes i0..i1 of it, drawn at their own depth by a TentSection
  drawPart(c, i0, i1) {
    const S = this.S; if (!S.m || this.state === 'wake' || i0 >= this.n - 1) return;
    const last = i1 >= this.n - 1, a = S.seg[i0], b = last ? S.m : S.seg[i1], fl = this.flashT > 0;
    drawTube(c, S, a, b, fl ? TPAL.flash : this.head ? TPAL.neck : TPAL.arm, this.side, this.head ? DECO.neck : DECO.arm);
    if (!last) return;
    const x = S.x[S.m - 1], y = S.y[S.m - 1];
    if (this.state === 'stump' || this.state === 'retract') drawCut(c, x, y, S.d[S.m - 1]);
    else if (this.head) { const h = headCanvas(5.5, this.face, this.jaw, true, fl); c.drawImage(h, Math.round(x) - h.cx, Math.round(y) - h.cy); }
  }
  // its shadow, and the mark of where it is about to come down
  drawShadow(c) {
    if (this.gone || this.state === 'wake') return;
    const N = this.nodes; c.fillStyle = 'rgba(8,4,10,0.26)';
    for (let i = 1; i < this.n; i++) { const p = N[i], a = N[i - 1]; if (p.z < 3) continue; const d = this.dia(i / (this.n0 - 1)); for (const u of [0, 0.5]) c.fillRect(Math.round(lerp(p.x, a.x, u) - d / 2), Math.round(lerp(p.y, a.y, u)), d + 1, 2); }
    if (this.state === 'rear' || this.state === 'strike') {
      const k = this.state === 'strike' ? 1 : clamp(this.t / this.rearT, 0, 1), x = Math.round(this.tx), y = Math.round(this.ty);
      c.fillStyle = `rgba(10,4,10,${0.16 + 0.3 * k})`; const rx = 5 + 7 * k, ry = rx * 0.6;
      for (let j = -Math.floor(ry); j <= ry; j++) { const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
      const R = lerp(24, this.hitR + 1, easeOutQuad(k)), n = Math.ceil(R * 5); c.fillStyle = k > 0.72 ? (G_blink() ? '#ffe2b0' : '#e8703a') : '#c0482a';
      for (let j = 0; j < n; j++) { if (k < 0.5 && j % 2) continue; const a = j / n * TAU; c.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * 0.6), 1, 1); }
    } else if (this.state === 'wind' || this.state === 'sweep') {
      const A = this.anchor(), k = this.state === 'sweep' ? 1 : clamp(this.t / this.windT, 0, 1), n = Math.ceil(Math.abs(this.sa1 - this.sa0) * this.sR / 2.2);
      c.fillStyle = k > 0.7 ? (G_blink() ? '#ffe2b0' : '#e8703a') : '#c0482a';
      for (let j = 0; j <= n; j++) {
        const a = this.sa0 + (this.sa1 - this.sa0) * j / n; if (this.state === 'sweep' && (a - this.sa) * Math.sign(this.sa1 - this.sa0) < 0) continue;
        if (k < 0.5 && j % 2) continue;
        for (const R of [this.sR, this.sR * 0.45]) c.fillRect(Math.round(A.x + Math.cos(a) * R), Math.round(A.y + Math.sin(a) * R * YK), 1, 1);
      }
    }
  }
}
const G_blink = () => Game.frame % 6 < 3;

// The piece of a tentacle that weapons find in Game.enemies. It rides the stretch of the chain nearest the knight; hurting
// it hurts the tentacle. It has no body of its own: nothing to draw, nothing to push against.
class TentacleEnd extends Enemy {
  constructor(T) {
    super(-9999, -9999); this.T = T; this.tentacleEnd = true; this.r = T.head ? 6 : 5; this.mass = 1; this.hp = this.maxHp = T.hp; this.height = 16; this.hitZ = 4; this.untargetable = true; this.spearsOut = true;
    this.z = 3;                                                          // (held off the floor, so nothing that takes what stands on it, a pit, takes this)
    this.P = fakePack({ fw: 1, fh: 1, ax: 0, ay: 0, frame: () => stamp(1, '#000'), headC: () => null, bands: () => ({ head: T.head && T.exposed() ? [this.hitZ - 7, this.hitZ + 3] : null, top: this.hitZ + 4 }), part: () => 1 });
  }
  interruptible() { return false; }
  stagger() {}
  update() { if (this.T.gone || this.T.o.dead) this.dead = true; }       // its body has gone some way of its own (a pit): it goes too
  physics() {}
  hurt(G, A, cut, away) { return this.T.hit(G, A, cut, away); }
  die() {}
  headPoint() { return null; }
  stickAt(dx, h, a) { return { dx: 0, h: 0, a, over: false }; }
  draw() {} drawShadow() {} drawStuck() {}
  // (a javelin never stays in something this thin: the game sees it as already full of them)
  get stuck() { return TentacleEnd.FULL; } set stuck(v) {}
}
TentacleEnd.FULL = Object.freeze([0, 0, 0, 0]);
// a stretch of a tentacle in the depth-sorted list, so it passes in front of or behind the knight as it should
class TentSection {
  constructor(T, i0, i1) { this.T = T; this.i0 = i0; this.i1 = i1; }
  get y() {
    const T = this.T, N = T.nodes, b = Math.min(this.i1, T.n - 1); let y = -1e9;
    for (let i = Math.min(this.i0, b); i <= b; i++) y = Math.max(y, N[i].y);
    if (this.i0 === 0) y = T.slot.gy >= 0 ? Math.max(y, T.o.y + 0.5) : Math.min(y, T.o.y - 0.5);        // rooted on the near side of the body, or behind it
    return y + this.i0 * 0.001;
  }
  update() { return !this.T.gone && !this.T.o.gone && !this.T.o.dead && this.i0 < this.T.n - 1; }
  draw(c) { this.T.drawPart(c, this.i0, this.i1); }
}

// A cut length: a free chain that falls, writhes for a moment (a wave run down it), bleeds from the cut and lies still.
class SeveredTentacle {
  constructor(T, k, away) {
    this.nodes = []; this.n = T.n - k; this.seg = T.seg; this.head = T.head; this.side = T.side; this.dia = T.dia; this.len = T.len; this.jaw = 2; this.face = T.face || 0;
    for (let i = k; i < T.n; i++) { const p = T.nodes[i], ix = Math.cos(away) * rr(0.8, 2.2), iy = Math.sin(away) * rr(0.8, 2.2); this.nodes.push({ x: p.x, y: p.y, z: p.z, px: p.x - ix, py: p.y - iy, pz: p.z - rr(0.8, 2.4) }); }
    this.f0 = k / (T.n0 - 1); this.f1 = (T.n - 1) / (T.n0 - 1); this.t = 0; this.ph = bv(0, TAU); this.ldt = DT; this.jawT = 0;
    this.pal = T.pal; this.deco = T.deco; this.tip = T.tipDraw || null;               // (a wall tentacle's own tones, and the mouth on its end)
    this.S = { x: [], y: [], d: [], q: [], seg: [], m: 0 };
    tubeSamples(this.nodes, this.n, this.dia, this.f0, this.f1, this.len, this.S);
  }
  get y() { let y = -1e9; for (const p of this.nodes) y = Math.max(y, p.y); return y; }
  update(dt, G) {
    this.t += dt; const N = this.nodes, n = this.n, wr = Math.max(0, 1 - this.t / 1.9), vs = dt / this.ldt, dm = Math.pow(0.93, dt * 60); this.ldt = dt;
    if (this.t < 5) {
      for (let i = 0; i < n; i++) {
        const p = N[i], vx = (p.x - p.px) * dm * vs, vy = (p.y - p.py) * dm * vs, vz = (p.z - p.pz) * dm * vs - 620 * dt * dt;
        p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy; p.z += vz;
        if (wr > 0) {                                                             // the writhe: a wave running down it, dying away
          const a = N[Math.max(0, i - 1)], b = N[Math.min(n - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, L = Math.hypot(tx, ty) || 1, w = Math.sin(this.t * 17 + this.ph - i * 1.15) * wr * 0.95 * dt * 60;
          p.x += -ty / L * w; p.y += tx / L * w * YK; if (p.z < 3 && Math.abs(w) > 0.7) p.z += 0.5;
        }
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < n; i++) {
        const a = N[i - 1], p = N[i], dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, d = Math.hypot(dx, dy, dz) || 0.001, f = (d - this.seg) / d * 0.5;
        a.x += dx * f; a.y += dy * f; a.z += dz * f; p.x -= dx * f; p.y -= dy * f; p.z -= dz * f;
      }
      for (let i = 0; i < n; i++) {
        const p = N[i], mz = this.dia(lerp(this.f0, this.f1, i / (n - 1))) * 0.4;
        if (p.z < mz) { p.z = mz; p.px += (p.x - p.px) * 0.3; p.py += (p.y - p.py) * 0.3; }
        if (G.arena.solid(p.x, p.y)) { p.x = p.px; p.y = p.py; }
      }
      tubeSamples(N, n, this.dia, this.f0, this.f1, this.len, this.S);
    }
    const c = N[0];
    if (this.t < 2.2) {                                                           // the cut end pumps, then seeps
      const ph = (this.t * 2.4 + this.ph) % 1, pulse = (ph < 0.14 ? 1 : 0) * (1 - this.t / 2.2), dir = Math.atan2(c.y - N[1].y, c.x - N[1].x);
      if (pulse > 0) for (let j = 0; j < 2; j++) { const a = dir + rr(-0.4, 0.4), sp = rr(30, 90); Blood.drop(c.x, c.y, Math.max(1, c.z), Math.cos(a) * sp, Math.sin(a) * sp * 0.85, rr(20, 70), rr(0.2, 0.5)); }
    }
    if (this.t < 6 && rnd() < dt * 5) Blood.floor.deposit(Math.round(c.x + rr(-2, 2)), Math.round(c.y + rr(-1, 2)), 0.35, Blood.time);
    if (this.head) { this.jawT -= dt; if (this.jawT <= 0) { this.jawT = bv(0.08, 0.3); this.jaw = this.t < 1.6 ? (BV() < 0.5 ? 3 : 1) : 2; } }
    return this.t < TUNE.bodyLife + 1.5;
  }
  draw(c) {
    const S = this.S, f = clamp(1 - (this.t - TUNE.bodyLife) / 1.5, 0, 1); if (f < 1) c.globalAlpha = f;
    drawTube(c, S, 0, S.m, this.pal || (this.head ? TPAL.neck : TPAL.arm), this.side, this.deco || (this.head ? DECO.neck : DECO.arm));
    drawCut(c, S.x[0], S.y[0], S.d[0]);
    if (this.tip) this.tip(c, this, S.x[S.m - 1], S.y[S.m - 1]);
    if (this.head) { const h = headCanvas(5.5, this.face, this.jaw, this.t < 1.6, false); c.drawImage(h, Math.round(S.x[S.m - 1]) - h.cx, Math.round(S.y[S.m - 1]) - h.cy); }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ vomit
// Drops with the blood's physics (gravity, drag, arcs) in sludge colours; where they land they feed a puddle. They are drawn as
// globs, not specks: each a disc of 3 to 10 px (by its volume) drawn out along its flight, a dark rim, a near-black body, a
// violet lit side and a small sheen. All the rims go down first, then all the bodies, then the light: globs that touch run
// together into one dark-rimmed mass, so a gulp of it flies as a few big gobbets that merge as they come down. A big glob that
// lands throws a few small ones on (the splash) before it settles.
const BILEC = {
  // the black stuff: black with a violet sheen, wet or dry
  ink: '#050308', body: '#140f1f', shade: '#0b0812', lit: '#4a3874', hi: '#b8a4ec', sheen: '#7a62b0',
  rim: P32([5, 3, 8]), lip: P32([9, 6, 14]), body32: P32([15, 11, 23]), thick: P32([11, 8, 18]), deep: P32([7, 5, 12]),
  sheen1: P32([70, 50, 110]), sheen2: P32([104, 80, 156]), glint: P32([150, 130, 200]), bubble: P32([52, 40, 82]),
  drop: P32([10, 6, 10]) & 0x00ffffff | (110 << 24),
  dry: P32([26, 23, 30]), dryRim: P32([14, 12, 17]), dryLit: P32([44, 40, 50]), dryThick: P32([20, 18, 24]),
};
const Bile = {
  drops: [], pools: [], haz: null,
  // hook into the game's lists (again after every Game.setup, which starts them afresh)
  attach(G) {
    if (this.haz && G.hazards.includes(this.haz)) return;
    this.drops = []; this.pools = []; BlobQ.length = 0;
    const haz = this.haz = { y: 1e9, update: (dt, G) => { Bile.update(dt, G); return true; }, draw: c => Bile.drawAir(c) };
    G.hazards.push(haz, { ground: true, update: () => Bile.haz === haz, draw: c => { for (const q of Bile.pools) q.draw(c); Bile.drawShadows(c); } });
  },
  // sp: a small one (a drool, a splash) that does not splash again
  drop(x, y, z, vx, vy, vz, vol, spread = 1, sp = false) { if (this.drops.length < 1800) this.drops.push({ x, y, z, vx, vy, vz, vol, spread, sp }); },
  // a drop thrown from (x,y,z) to come down on (tx,ty): the lift that gravity needs, the push that drag needs
  // (tk: the flight time's share, so drops thrown together in one gobbet fly together; random otherwise)
  lob(x, y, z, tx, ty, vol, spread, tk) {
    const D = Math.hypot(tx - x, ty - y), T = clamp(0.34 + D / 240, 0.38, 1.05) * (tk || rr(0.93, 1.07)), kd = 0.598, v = D * kd / (1 - Math.exp(-kd * T)), a = Math.atan2(ty - y, tx - x);
    this.drop(x, y, z, Math.cos(a) * v, Math.sin(a) * v, (270 * T * T - z) / T, vol, spread);
  },
  update(dt, G) {
    const A = G.arena, P = G.player, D = this.drops, drag = Math.pow(0.55, dt);
    for (let k = D.length - 1; k >= 0; k--) {
      const p = D[k], ox = p.x, oy = p.y; p.vx *= drag; p.vy *= drag; p.vz -= 540 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      let land = p.z <= 0, wall = false;
      if (A.solid(p.x, p.y)) { p.x = ox; p.y = oy; land = wall = true; }        // against a wall: it drops at the foot of it
      // caught in the stream
      if (!land && p.z < 22 && p.vol > 0.25 && Math.hypot(P.x - p.x, (P.y - p.y) * 1.3) < 6 && P.hurt(G, 8, Math.atan2(p.vy, p.vx))) { land = true; for (let j = 0; j < 8; j++) this.drop(P.x, P.y, 14, rr(-60, 60), rr(-40, 40), rr(30, 110), 0.3, 1, true); }
      if (land) {
        let vol = p.vol;
        if (!p.sp && !wall && vol > 0.55 && p.z <= 0) {                     // the splash: a few small globs thrown on, low
          const n = vol > 1.1 ? 3 : 2, sp = Math.hypot(p.vx, p.vy), a0 = Math.atan2(p.vy, p.vx);
          for (let j = 0; j < n; j++) { const a = a0 + rr(-1.1, 1.1), s = sp * rr(0.18, 0.4) + rr(15, 40); this.drop(p.x, p.y, 1, Math.cos(a) * s, Math.sin(a) * s, rr(35, 85), vol * 0.11, p.spread, true); }
          vol *= 1 - 0.11 * n;
        }
        this.poolAt(p.x, p.y, G).deposit(p.x, p.y, vol, p.vx, p.vy, p.spread); D[k] = D[D.length - 1]; D.pop();
      }
    }
    for (const q of this.pools) q.update(dt, G);
    if (this.pools.some(q => !q.alive)) this.pools = this.pools.filter(q => q.alive);
  },
  // the gobbets of one gulp: n lots, each a spot to come down on (within j of the aim) and a flight time
  gobs(n, j) { const g = []; for (let k = 0; k < n; k++) g.push({ dx: rr(-j, j), dy: rr(-j, j) * 0.8, k: rr(0.93, 1.07) }); return g; },
  poolAt(x, y, G) {
    for (const q of this.pools) if (q.alive && q.has(x, y)) return q;
    const q = new BilePool(x, y, G); this.pools.push(q); return q;
  },
  size: p => p.sp ? 3 : clamp(Math.round(2 + p.vol * 4), 3, 9),
  // each glob's shadow on the floor under it, as wide as it is
  drawShadows(c) {
    c.fillStyle = 'rgba(8,6,8,0.34)';
    for (const p of this.drops) if (p.z > 3) { const s = Math.max(2, Math.round(this.size(p) * 0.8)); c.fillRect(Math.round(p.x - s / 2), Math.round(p.y), s, 1); if (s > 4) c.fillRect(Math.round(p.x - s / 2) + 1, Math.round(p.y) - 1, s - 2, 3); }
  },
  // the globs: their places along their flight (a teardrop drawn out behind it as it flies fast) drawn as one mass into a
  // buffer, rims first and bodies over them, so touching globs run together; then the mass is lit as one shape: a violet edge
  // along every side of it that faces the light, a sheen on its upper-left bulges, the rest near-black
  drawAir(c) {
    const D = this.drops; if (!D.length) return;
    const C = BILEC, G = this.G || (this.G = []); let m = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of D) {
      const s = this.size(p), x = p.x, y = p.y - p.z, vx = p.vx, vy = p.vy - p.vz, v = Math.hypot(vx, vy), L = Math.min(s * 0.7, v * 0.012);
      G[m++] = { x, y, s, ux: v > 1 ? -vx / v : 0, uy: v > 1 ? -vy / v : 0, L };
      x0 = Math.min(x0, x - s - L); x1 = Math.max(x1, x + s + L); y0 = Math.min(y0, y - s - L); y1 = Math.max(y1, y + s + L);
    }
    x0 = Math.floor(x0) - 2; y0 = Math.floor(y0) - 2; const bw = Math.min(640, Math.ceil(x1) + 3 - x0), bh = Math.min(400, Math.ceil(y1) + 3 - y0);
    // Drawn straight into pixels in memory and only uploaded, never read back from a canvas: reading a GPU canvas's pixels
    // every frame stalls the browser (it waits for the GPU), which is what made a vomiting monolith lag so badly.
    // The buffer is kept per size, rounded up to 32 px, so nothing is allocated frame to frame.
    const W = Math.ceil(bw / 32) * 32, H = Math.ceil(bh / 32) * 32, key = W + 'x' + H, bufs = this.bufs || (this.bufs = {});
    let F = bufs[key];
    if (!F) { const cv = makeCanvas(W, H), img = new ImageData(W, H); F = bufs[key] = { cv, ctx: cv.getContext('2d'), img, px: new Uint32Array(img.data.buffer) }; }
    const px = F.px; px.fill(0);
    const INK = C.i32 || (C.i32 = P32(Gore.hex(C.ink))), BODY = C.b32 || (C.b32 = P32(Gore.hex(C.body))), LIT = C.l32 || (C.l32 = P32(Gore.hex(C.lit))), HI = C.h32 || (C.h32 = P32(Gore.hex(C.hi))), SH = C.s32 || (C.s32 = P32(Gore.hex(C.sheen)));
    const discs = this.discs || (this.discs = {});
    const disc = d => {                                                // the pixels of a disc d across, as offsets from its corner (the same disc stamp() draws)
      let o = discs[d]; if (o) return o; o = []; const r2 = d * d / 4 - 0.3;
      for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) if (d <= 2 || (x + 0.5 - d / 2) ** 2 + (y + 0.5 - d / 2) ** 2 <= r2) o.push(x, y);
      return (discs[d] = o);
    };
    const put = (d, cx, cy, col) => { const o = disc(d), ax = Math.round(cx - d / 2), ay = Math.round(cy - d / 2); for (let k = 0; k < o.length; k += 2) { const x = ax + o[k], y = ay + o[k + 1]; if (x >= 0 && y >= 0 && x < bw && y < bh) px[y * W + x] = col; } };
    const along = (g, grow, col) => {                                  // the glob and its tail, narrowing behind it
      put(g.s + grow, g.x - x0, g.y - y0, col);
      for (let k = 1.5; k <= g.L; k += 1.5) { const d = Math.max(1, Math.round(g.s * (1 - 0.45 * k / Math.max(1, g.L))) + grow); put(d, g.x - x0 + g.ux * k, g.y - y0 + g.uy * k, col); }
    };
    for (let i = 0; i < m; i++) along(G[i], 2, INK);
    for (let i = 0; i < m; i++) along(G[i], 0, BODY);
    const out = this.lit || (this.lit = []); out.length = 0;
    const isB = i => px[i] === BODY;
    for (let y = 2; y < bh - 1; y++) for (let x = 2; x < bw - 1; x++) {
      const i = y * W + x; if (!isB(i)) continue;
      const u1 = isB(i - W), l1 = isB(i - 1);
      if (!u1 || !l1) { if (!u1 && !l1) continue; out.push(i, LIT); continue; }                          // the lit edge (not the very corner pixel: round)
      if (!isB(i - 2 * W - 1) && !isB(i - W - 2) && isB(i + W + 1) && isB(i + 2 * W + 2) && isB(i + 2)) out.push(i, HI, i + 1, SH);   // a glint on each bulge's upper left
    }
    for (let k = 0; k < out.length; k += 2) px[out[k]] = out[k + 1];
    F.ctx.putImageData(F.img, 0, 0, 0, 0, bw, bh);
    c.drawImage(F.cv, 0, 0, bw, bh, x0, y0, bw, bh);
  },
};
// A puddle: a patch of floor with a depth of sludge in every pixel. Drops stamp into it, it sags outward while it is fresh
// and the splats run together. Wet, it bubbles, hurts and slows; then it dulls to a crust and fades.
class BilePool {
  constructor(x, y, G) {
    const gw = this.gw = 136, gh = this.gh = 100, n = gw * gh; this.x0 = Math.round(x) - gw / 2; this.y0 = Math.round(y) - gh / 2;
    this.a = new Float32Array(n); this.dl = new Float32Array(n); this.solid = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.solid[i] = G.arena.solid(this.x0 + i % gw, this.y0 + ((i / gw) | 0)) ? 1 : 0;
    this.cv = makeCanvas(gw, gh); this.ctx = this.cv.getContext('2d'); this.img = this.ctx.createImageData(gw, gh); this.px = new Uint32Array(this.img.data.buffer);
    this.fresh = 0; this.alive = true; this.ground = true; this.dirty = true; this.tick = 0; this.bub = []; this.spread = 1; this.vol = 0; this.n = 0;
  }
  has(x, y) { const m = 16; return x >= this.x0 + m && x < this.x0 + this.gw - m && y >= this.y0 + m && y < this.y0 + this.gh - m; }
  put(x, y, v) { x = Math.round(x) - this.x0; y = Math.round(y) - this.y0; if (x < 1 || y < 1 || x >= this.gw - 1 || y >= this.gh - 1) return; const i = y * this.gw + x; if (!this.solid[i]) { this.a[i] += v; this.vol += v; } }
  deposit(x, y, vol, vx, vy, spread) {
    const s = Math.hypot(vx, vy), ux = s > 1 ? vx / s : 1, uy = s > 1 ? vy / s : 0, r = 1 + Math.sqrt(vol) * 1.5, len = r * (1 + clamp(s / 200, 0, 0.35)), R = Math.ceil(len) + 1, cells = []; let sum = 0;
    for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
      const u = ox * ux + oy * uy, v = -ox * uy + oy * ux, q = (u >= 0 ? u / len : u / r) ** 2 + (v / r) ** 2;
      if (q <= 1) { cells.push(ox, oy, 1.1 - q); sum += 1.1 - q; }
    }
    for (let k = 0; k < cells.length; k += 3) this.put(x + cells[k], y + cells[k + 1], vol * 2.3 * cells[k + 2] / sum);
    if (vol > 0.7 && s > 50) this.put(x + ux * (len + 3) + rr(-2, 2), y + uy * (len + 3) + rr(-2, 2), 0.3);
    this.fresh = 0; this.dirty = true; this.spread = Math.max(this.spread, spread);
  }
  depth(x, y) { x = Math.round(x) - this.x0; y = Math.round(y) - this.y0; if (x < 2 || y < 2 || x >= this.gw - 2 || y >= this.gh - 2) return 0; const i = y * this.gw + x, A = this.a; return Math.max(A[i], A[i - 1], A[i + 1], A[i - this.gw]); }
  update(dt, G) {
    this.fresh += dt; this.n++; const P = G.player, wet = this.fresh < BilePool.HURT;
    if (this.fresh < 2.8) this.flow(dt);
    if (wet && this.depth(P.x, P.y) > 0.3 && P.state !== 'roll') {              // standing in it: slowed, and it eats at him
      P.slow = 0.15; this.tick -= dt;
      if (this.tick <= 0) { this.tick = 0.45; if (!P.invuln && P.alive) { P.hp = Math.max(1, P.hp - 2); P.flash = 0.05; } FX.dust.push({ x: P.x + rr(-4, 4), y: P.y, z: 2, vx: rr(-5, 5), vy: 0, vz: rr(20, 34), r: rr(1.4, 2.4), life: 0.5, max: 0.5, col: '#4a3a6e' }); }
    }
    if (wet && this.vol > 4 && BV() < dt * Math.min(9, 1.5 + this.vol * 0.03)) {   // a bubble swells somewhere thick, and pops
      const i = Math.floor(BV() * this.a.length); if (this.a[i] > 0.8 && this.a[i - 1] > 0.5 && this.a[i + 1] > 0.5) this.bub.push({ i, t: 0 });
    }
    for (const b of this.bub) b.t += dt;
    if (this.bub.length) { this.bub = this.bub.filter(b => b.t < 0.42); this.dirty = true; }
    this.alive = this.fresh < BilePool.HURT + BilePool.DRY + BilePool.FADE && (this.vol > 0.01 || this.fresh < 1);
    return this.alive;
  }
  flow(dt) {
    const A = this.a, D = this.dl, w = this.gw, n = A.length - w, hold = 0.42, rate = Math.min(0.24, 9 * dt * this.spread), so = this.solid; let any = false;
    for (let i = w; i < n; i++) {
      const a = A[i]; if (a <= hold) continue;
      const d0 = so[i - 1] ? 0 : Math.max(0, a - A[i - 1] - 0.08), d1 = so[i + 1] ? 0 : Math.max(0, a - A[i + 1] - 0.08), d2 = so[i - w] ? 0 : Math.max(0, a - A[i - w] - 0.08), d3 = so[i + w] ? 0 : Math.max(0, a - A[i + w] - 0.08), tot = d0 + d1 + d2 + d3;
      if (tot <= 0) continue;
      const give = Math.min((a - hold) * 0.5, tot * rate) / tot; D[i] -= give * tot; D[i - 1] += give * d0; D[i + 1] += give * d1; D[i - w] += give * d2; D[i + w] += give * d3; any = true;
    }
    if (any) { for (let i = 0; i < A.length; i++) if (D[i]) { A[i] += D[i]; D[i] = 0; } this.dirty = true; }
  }
  // drawn as one solid shape: the outline smoothed (no specks or hairs), a thick lip of near-black round it, deepest along its
  // lower edge where it stands on the floor (with a thin shadow under that), the violet sheen along the edges that face the
  // light and a wet line just inside them, glints on the thick parts
  shade() {
    const A = this.a, px = this.px, w = this.gw, h = this.gh, n = A.length, C = BILEC, wet = clamp(1 - (this.fresh - BilePool.HURT) / BilePool.DRY, 0, 1);
    px.fill(0);
    const V = this.vis || (this.vis = new Uint8Array(n)), T = this.tmp || (this.tmp = new Uint8Array(n)), E = this.ero || (this.ero = new Uint8Array(n));
    for (let i = 0; i < n; i++) V[i] = A[i] >= 0.07 ? 1 : 0;
    for (let it = 0; it < 2; it++) {                                   // a majority vote over each 3x3: round, solid edges
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, c = V[i - w - 1] + V[i - w] + V[i - w + 1] + V[i - 1] + V[i] + V[i + 1] + V[i + w - 1] + V[i + w] + V[i + w + 1];
        T[i] = c >= 5 ? 1 : 0;
      }
      V.set(T);
    }
    for (let i = w; i < n - w; i++) E[i] = V[i] && V[i - 1] && V[i + 1] && V[i - w] && V[i + w] ? 1 : 0;
    const dry = wet < 0.25;
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (!V[i]) { if (V[i - w] && !dry) px[i] = C.drop; continue; }   // its shadow on the floor, under the lower edge
      const a = A[i], up = !V[i - w] || !V[i - 1], down = !V[i + w] || !V[i + 1];
      if (!E[i]) { px[i] = dry ? (up ? C.dryLit : C.dryRim) : up && !down ? C.sheen2 : C.rim; continue; }            // the outer ring
      const up2 = !E[i - w] || !E[i - 1], down2 = !E[i + w] || !E[i + 1] || !V[i + 2 * w];
      if (down2 && !up2) { px[i] = dry ? C.dryRim : C.lip; continue; }                                               // the lip: thick below
      if (dry) { px[i] = a > 1.2 ? C.dryThick : C.dry; continue; }
      if (up2 && wet > 0.6 && a > 0.35) { px[i] = C.sheen1; continue; }                                               // the wet line inside the lit edge
      if (a > 1 && wet > 0.6 && ((x * 7 + y * 13) % 53 === 0)) { px[i] = C.glint; if (V[i + 1] && E[i + 1]) px[i + 1] = C.sheen1; continue; }
      px[i] = a > 2.4 ? C.deep : a > 1.1 ? C.thick : C.body32;
    }
    for (const b of this.bub) { const i = b.i; if (!E[i]) continue; if (b.t < 0.3) { px[i - w] = px[i - 1] = px[i + 1] = C.bubble; px[i + w] = C.rim; px[i] = C.thick; px[i - w - 1] = C.glint; } else { px[i] = C.glint; } }
    this.ctx.putImageData(this.img, 0, 0); this.dirty = false;
  }
  draw(c) {
    if ((this.dirty && this.n % 3 === 0) || this.n % 12 === 0) this.shade();     // (a bubbling puddle is redrawn every third frame, not every frame: there may be several)
    const f = clamp(1 - (this.fresh - BilePool.HURT - BilePool.DRY) / BilePool.FADE, 0, 1);
    if (f < 1) c.globalAlpha = f; c.drawImage(this.cv, this.x0, this.y0); c.globalAlpha = 1;
  }
}
BilePool.HURT = 5; BilePool.DRY = 4; BilePool.FADE = 3.5;

// ------------------------------------------------------------------ the body both share
class Blob extends Enemy {
  constructor(x, y, o, C) {
    super(x, y, o); this.C = C; this.r = C.r; this.height = C.top; this.hitZ = C.hitZ; this.mass = 99; this.maxPoise = this.poise = 9999; this.oy = C.oy;
    this.hx = 1; this.hy = 1; this.sq = 0; this.sqv = 0; this.conv = 0; this.deflate = 0; this.clock = bv(0, 20); this.torn = false; this.exposed = 0;
    this.balls = C.balls.map(b => ({ x: b[0], y: b[1], rx: b[2], ry: b[3], zc: b[4] || 0, ph: bv(0, TAU) }));
    // warts, folds and rolls: smaller lumps set into the surface of the big ones
    for (const b of C.bumps || []) if (this.surf(b[0], b[1]) > 4) this.balls.push({ x: b[0], y: b[1], rx: b[2], ry: b[3], zc: Math.max(0, this.surf(b[0], b[1]) - Math.min(b[2], b[3]) * (b[4] || 0.5)), ph: bv(0, TAU) });
    this.eye = Object.assign({ lx: 0, ly: 0, oT: 0.66, oB: 0.85, pw: 1.5, blink: bv(1.5, 4), bt: -1, dart: bv(0.5, 2), jt: 0, jx: 0, jy: 0, hurt: 0, grow: 0, hot: 0, veins: makeVeins(16) }, C.eye);
    this.maw = Object.assign({ gape: 0, bile: 0, rest: 0, grow: 0 }, C.maw);
    this.tent = []; this.regrow = []; this.vom = null; this.vcd = rr(1.6, 2.6); this.cd = 1; this.live = false; this.gone = false; this.goreSize = C.gore;
    this.P = fakePack({
      fw: C.cw, fh: C.ch, ax: C.bx, ay: C.by - C.oy, headR: [C.eye.rx, C.eye.ry],
      frame: () => { this.render(); return this.skin.cv; },
      headC: () => [C.bx + this.eye.x * this.hx, C.by + this.eye.y * this.hy],
      bands: () => { const z = -(this.eye.y * this.hy + C.oy), ry = this.eyeR()[1]; return { head: [z - ry * 0.8, z + ry * 0.8], top: C.top * this.hy }; },
      part: (fx, fy) => { const S = this.skin; if (!S || !S.zb[fy * C.cw + fx]) return 0; const [rx, ry] = this.eyeR(); return ((fx - C.bx - this.eye.x * this.hx) / rx) ** 2 + ((fy - C.by - this.eye.y * this.hy) / ry) ** 2 <= 1 ? 2 : 1; },
    });
  }
  interruptible() { return false; }
  stagger() {}
  // roughly how far the body stands out at a point of its front (so a lump sits on the surface, not in or off it)
  surf(X, Y) {
    const K = this.C.col; let h = -Y; for (let k = 0; k < 3; k++) h = clamp(-Y + (this.colR(h) - this.colR(0)) * K.T, 0, K.H);        // (the front of the column at that height)
    const r = this.colR(h), u = X / r; let z = u * u < 1 ? Math.sqrt(1 - u * u) * r : 0;
    for (const b of this.balls) { const u = (X - b.x) / b.rx, v = (Y - b.y) / b.ry, d2 = u * u + v * v; if (d2 < 1) z = Math.max(z, b.zc + Math.sqrt(1 - d2) * (b.rx + b.ry) / 2); }
    return z;
  }
  // The column's radius at height h (in its own units, before the breathing stretch): a foot flaring out into the floor, a
  // slight taper, rolls of flesh that swell in turn from the bottom up as it breathes (and all at once as it convulses) and sag,
  // and a rounded crown.
  colR(h) {
    const K = this.C.col, t = this.clock, cv = this.conv;
    let r = K.r0 + K.flare[0] * Math.exp(-h / K.flare[1]) + K.taper * h;
    for (let k = 0; k < K.rolls.length; k++) {
      const [hk, a, wk] = K.rolls[k], sag = Math.sin(t * 0.7 + k * 2.1) * 1.2, x = (h - hk - sag) / wk;
      r += a * (1 + 0.55 * Math.sin(t * 1.6 - k * 1.05) + cv * 0.8 * Math.sin(t * 9 + k * 2)) * Math.exp(-x * x);
    }
    const d0 = K.H - K.dome; if (h > d0) r *= Math.sqrt(Math.max(0, 1 - ((h - d0) / K.dome) ** 2));
    return r;
  }

  eyeR() { const E = this.eye; return [E.rx + E.grow * (E.gx || 0), E.ry + E.grow * (E.gy || 0), E.iris + E.grow * (E.gi || 0)]; }
  // the first step in the world: its tentacles and the vomit join the game's lists
  init(G) { this.live = true; Bile.attach(G); for (const T of this.tent) T.register(G); }
  grow(G, slot, cfg) { const T = new Tentacle(this, slot, Object.assign({}, this.C.tent, cfg)); this.tent.push(T); if (this.live) T.register(G); return T; }
  // an idle tentacle that can reach (x,y): the one rooted nearest it
  pick(x, y, not) { let best = null, bd = 1e9; for (const T of this.tent) { if (!T.ready || T === not || !T.canReach(x, y)) continue; const a = T.anchor(), d = Math.hypot(x - a.x, y - a.y); if (d < bd) { bd = d; best = T; } } return best; }
  onCut(G, T) { this.wince(0.5); }
  onGone(G, T) {}
  wince(k = 0.35) { this.eye.hurt = Math.max(this.eye.hurt, k); this.sqv -= 0.9; }
  mouth() { const M = this.maw, gy = this.oy * 0.6; return { x: this.x + M.x * this.hx, y: this.y + gy, z: Math.max(2, gy - this.oy - M.y * this.hy) }; }
  // ---- breathing, flinching, convulsing
  pulse(dt) {
    this.clock += dt * (1 + this.conv * 2.6);
    this.sqv += (-this.sq * 260 - this.sqv * 14) * dt; this.sq = clamp(this.sq + this.sqv * dt, -0.2, 0.2);
    const heave = Math.sin(this.clock * 1.6) * (0.035 + this.conv * 0.045);
    this.hy = (1 + heave + this.sq) * (1 - 0.6 * this.deflate); this.hx = (1 - heave * 0.7 - this.sq * 0.6) * (1 + 0.24 * this.deflate);
  }
  // ---- the eye: where it looks, how wide, how narrow the slit
  eyeTick(dt, G) {
    const E = this.eye, P = G.player, [rx, ry, ir] = this.eyeR(), ex = this.x + E.x * this.hx, ey = this.y + this.oy + E.y * this.hy;
    const dx = P.x - ex, dy = (P.y - 12) - ey, d = Math.hypot(dx, dy) || 1, far = Math.min(1, d / 36), mx = rx - ir * 0.9, my = ry - ir * 0.92;
    let tx = dx / d * mx * far, ty = dy / d * my * far;
    E.dart -= dt; if (E.dart <= 0) { E.dart = bv(0.5, 2.4); E.jx = bv(-1.6, 1.6); E.jy = bv(-1, 1); E.jt = 0.1; }            // it darts, as eyes do
    if (E.jt > 0) { E.jt -= dt; tx += E.jx; ty += E.jy; }
    if (this.state === 'convulse' || this.deflate > 0) { tx = E.jx * 0.5; ty = -my * 1.15; }                                  // rolled back into its head
    const k = Math.min(1, dt * 16); E.lx += (tx - E.lx) * k; E.ly += (ty - E.ly) * k;
    E.hurt = Math.max(0, E.hurt - dt); E.blink -= dt;
    if (E.blink <= 0) { E.bt = 0; E.blink = BV() < 0.25 ? 0.3 : bv(1.8, 5.5); }
    if (E.bt >= 0) { E.bt += dt; if (E.bt > 0.2) E.bt = -1; }
    const att = this.tent.some(T => T.busy), wide = this.exposed > 0;
    let oT = wide ? 1 : att ? 0.94 : 0.64, oB = wide ? 1 : att ? 0.95 : 0.84;
    if (this.state === 'vomit') { oT = 0.3; oB = 0.45; }
    if (this.state === 'shift') { oT = 0.9; oB = 0.9; }
    if (E.hurt > 0 && !wide) { oT = 0.3 + 0.07 * Math.sin(this.clock * 50); oB = 0.5; }
    if (this.deflate > 0) { oT = 0.5 - 0.3 * this.deflate; oB = 0.7; }
    if (E.bt >= 0) { const b = E.bt < 0.07 ? E.bt / 0.07 : 1 - (E.bt - 0.07) / 0.13; oT *= 1 - b; oB *= 1 - b * 0.85; }
    const kl = Math.min(1, dt * 30); E.oT += (oT - E.oT) * kl; E.oB += (oB - E.oB) * kl;
    const pw = wide ? ir * 0.6 : att || this.state === 'convulse' || this.state === 'vomit' || E.hurt > 0 ? 0.5 : ir * 0.3 + 0.25 * Math.sin(this.clock * 0.8);
    E.pw += (pw - E.pw) * Math.min(1, dt * 14);
  }
  // ---- vomit: a convulsion (the tell), then the pour
  startVomit(G, o) { const P = G.player; this.state = 'convulse'; this.t = 0; this.vom = Object.assign({ wind: 0.6, dur: 1, rate: 500, arc: 0, spread: 1, tx: P.x, ty: P.y, acc: 0, sgn: rnd() < 0.5 ? 1 : -1 }, o); Audio2.play('growl', 0.45); }
  vomitTick(dt, G) {
    const V = this.vom, P = G.player, M = this.maw;
    if (!V) { if (this.state !== 'shift' && !this.gone) this.conv = damp(this.conv, 0, 6, dt); M.gape = damp(M.gape, M.rest, 8, dt); M.bile = 0; return; }
    const m = this.mouth();
    if (this.state === 'convulse') {
      this.conv = Math.min(1, this.t / V.wind * 1.3); M.gape = damp(M.gape, 0.4, 5, dt);
      V.tx = damp(V.tx, P.x, 8, dt); V.ty = damp(V.ty, P.y, 8, dt);
      if (rnd() < dt * 9) Bile.drop(m.x + rr(-3, 3), m.y, m.z, rr(-14, 14), rr(4, 20), rr(0, 24), 0.3);                         // it drools first
      if (this.t >= V.wind) {
        this.state = 'vomit'; this.t = 0; let D = Math.hypot(V.tx - m.x, (V.ty - m.y) / YK); V.a0 = Math.atan2((V.ty - m.y) / YK, V.tx - m.x); V.D = clamp(D, 34, 230);
        Audio2.play('gore', 0.7); Audio2.play('splat', 0.6); this.sqv -= 1.3; Cam.shake(0.16);
      }
    } else if (this.state === 'vomit') {
      const u = this.t / V.dur; this.conv = 0.55; M.gape = damp(M.gape, 1, 22, dt); M.bile = 1;
      // where the stream comes down: it follows him, slowly, or sweeps in an arc across where he stood
      if (V.arc) V.a0 += V.sgn * V.arc * 2 * dt / V.dur * (this.t < dt * 1.5 ? -V.dur / dt / 2 : 1);
      else { const a = Math.atan2((P.y - m.y) / YK, P.x - m.x), D = clamp(Math.hypot(P.x - m.x, (P.y - m.y) / YK), 34, 230); V.a0 += clamp(angDiff(V.a0, a), -1.1 * dt, 1.1 * dt); V.D += clamp(D - V.D, -70 * dt, 70 * dt); }
      const env = u < 0.1 ? 0.82 + u / 0.1 * 0.18 : u > 0.9 ? 1 - (u - 0.9) / 0.1 * 0.3 : 1, tx = m.x + Math.cos(V.a0) * V.D * env, ty = m.y + Math.sin(V.a0) * V.D * env * YK, j = 5 + V.D * 0.07;
      // it comes up in gulps, not a steady hose: each a few big gobbets (the same amount over the pour)
      const gi = Math.floor(this.t / 0.24), gulp = this.t / 0.24 - gi < 0.22 ? 4.55 : 0;
      if (V.gi !== gi) { V.gi = gi; V.gobs = Bile.gobs(5 + (rnd() < 0.5 ? 1 : 0), j); }
      for (V.acc += V.rate * dt * gulp; V.acc >= 1; V.acc--) { const g = V.gobs[Math.floor(rnd() * V.gobs.length)]; Bile.lob(m.x + rr(-1.5, 1.5), m.y, m.z + rr(-1, 1), tx + g.dx + rr(-1.5, 1.5), ty + g.dy + rr(-1.2, 1.2), rnd() < 0.2 ? rr(0.9, 1.7) : rr(0.3, 0.75), V.spread, g.k + rr(-0.008, 0.008)); }
      if (G.frame % 9 === 0) Audio2.play('splat', rr(0.5, 0.8));
      if (this.t >= V.dur) { this.state = 'idle'; this.t = 0; this.vom = null; this.cd = Math.max(this.cd, 0.5); }
    } else this.vom = null;
  }
  // the footprint is a wide ellipse, not a circle: keep the knight out of the flanks too
  pushOut(G) {
    const P = G.player, F = this.C.foot; if (P.state === 'roll') return;
    const rx = F[0] + P.r, ry = F[1] + P.r * 0.6, dx = P.x - this.x, dy = P.y - this.y, q = (dx / rx) ** 2 + (dy / ry) ** 2;
    if (q < 1 && q > 1e-4) { const k = 1 / Math.sqrt(q) - 1; G.arena.move(P, dx * k, dy * k, P.r); }
  }
  update(dt, G) {
    if (!this.live) this.init(G);
    this.t += dt; this.animT += dt;
    this.think(dt, G);
    this.vomitTick(dt, G); this.pulse(dt); this.eyeTick(dt, G);
    for (const T of this.tent) T.update(dt, G);
    if (this.tent.some(T => T.gone)) this.tent = this.tent.filter(T => !T.gone);
    for (const r of this.regrow) r.t -= dt;
    while (this.regrow.length && this.regrow[0].t <= 0) this.sprout(G, this.regrow.shift());
    this.pushOut(G); this.physics(dt, G);
  }
  // ---- drawing
  render() {
    const C = this.C, S = this.skin || (this.skin = new BlobSkin(C.cw, C.ch)), t = this.clock, bx = C.bx, by = C.by, hx = this.hx, hy = this.hy, cv = this.conv;
    S.clear();
    const K = C.col, sw = Math.sin(t * 0.8) * 1.3 + cv * Math.sin(t * 7) * 1.2;        // it sways a little at the top
    S.column(bx, by - (K.r0 + K.flare[0]) * K.T * hx, K.H * hy, h => this.colR(h / hy) * hx, h => sw * (h / (K.H * hy)) ** 2, K.T);
    for (const b of this.balls) {
      const br = 1 + 0.045 * Math.sin(t * 1.7 + b.ph) + cv * 0.05 * Math.sin(t * 9 + b.ph * 3);
      S.ball(bx + b.x * hx + Math.sin(t * 0.9 + b.ph * 1.7) * 0.7, by + b.y * hy + Math.cos(t * 1.3 + b.ph) * 0.7 * hy, b.rx * hx * br, b.ry * hy * br, b.zc);
    }
    const E = this.eye, [rx, ry, ir] = this.eyeR(), ex = bx + E.x * hx, ey = by + E.y * hy, sy = Math.min(1, hy);
    if (!this.torn) S.ball(ex, ey, rx + 3.5, (ry + 3.5) * sy, C.eye.zc + E.grow * 4);
    this.lumps(S);
    S.shade(SKIN32, by);
    if (this.torn) this.wound(S);
    else {
      const M = this.maw; paintMaw(S, { cx: bx + M.x * hx, cy: by + M.y * hy, w: M.w + M.grow * (M.gw || 0), h: (M.h + M.grow * (M.gh || 0)) * sy, gape: M.gape, curve: M.curve, bile: M.bile });
      this.faces_(S);
      const hpf = clamp(this.hp / this.maxHp, 0, 1);
      paintEye(S, { cx: ex, cy: ey, rx, ry: ry * sy, oT: E.oT, oB: E.oB, lx: E.lx, ly: E.ly * sy, ir, pw: E.pw, ph: ir * 0.86, veins: E.veins, nv: Math.round(3 + (1 - hpf) * 9 + (E.hurt > 0 ? 3 : 0) + this.exposed * 3), hot: E.hot });
    }
    S.outline(INK32);
    S.flush(this.flashF > 0 ? (this.flashF >= 3 ? 0.26 : 0.13) : 0);       // (not to white: a body this size would bloom into a blot)
  }
  lumps() {} faces_() {}
  // burst open: raw meat across the top of what is left (flat tones: a lit upper face, the meat, a dark torn lip, a rib here and there)
  wound(S) {
    const C = this.C, w = S.w, px = S.px, R = [P32([52, 8, 12]), P32([106, 18, 22]), P32([138, 30, 28]), P32([196, 186, 160])];
    let top = S.h; for (let i = 0; i < px.length; i++) if (S.zb[i]) { top = (i / w) | 0; break; }
    for (let x = 2; x < w - 2; x++) {
      const u = (x - C.bx) / (C.foot[0] * 0.9); if (Math.abs(u) > 1) continue;
      const jag = (Math.sin(x * 12.9898) * 43758.5453 % 1 + 1) % 1, dep = Math.round((2 + (C.by - top) * 0.5 * (1 - u * u)) * (0.75 + 0.25 * jag)) + (jag > 0.8 ? 2 : 0);
      let y0 = -1; for (let y = top; y < C.by; y++) if (S.zb[y * w + x]) { y0 = y; break; }
      if (y0 < 0) continue;
      for (let k = 0; k < dep && y0 + k < C.by - 2; k++) px[(y0 + k) * w + x] = k === 0 || k >= dep - 1 ? R[0] : k <= 2 && u < 0.5 ? R[2] : R[1];
      if (dep > 6 && Math.abs(u) < 0.7 && (x - C.bx + 400) % 9 < 2) for (let k = 3; k < Math.min(dep - 2, 6); k++) px[(y0 + k) * w + x] = R[3];
    }
  }
  draw(c) {
    this.render(); const C = this.C, x = Math.round(this.x) + (this.jitter > 0 ? (Game.frame % 2 ? 1 : -1) : 0), y = Math.round(this.y - this.z);
    this.drawStuck(c, false);
    c.drawImage(this.skin.cv, x - C.bx, y + C.oy - C.by);
    this.drawStuck(c, true);
  }
  // a soft shadow under it, built once: three flat rings, darkest in the middle
  drawShadow(c) {
    const C = this.C;
    if (!C.shadow) {
      const rx = C.foot[0] + 8, ry = C.foot[1] + 5, cv = C.shadow = makeCanvas(rx * 2 + 2, ry * 2 + 2), g = cv.getContext('2d');
      for (const [k, a] of [[1, 0.13], [0.86, 0.12], [0.7, 0.14]]) { g.fillStyle = `rgba(8,4,10,${a})`; for (let y = -ry; y <= ry; y++) { const hw = Math.floor(rx * k * Math.sqrt(Math.max(0, 1 - (y / (ry * k)) ** 2))); if (hw > 0 && Math.abs(y) <= ry * k) g.fillRect(rx + 1 - hw, ry + 1 + y, hw * 2, 1); } }
    }
    c.drawImage(C.shadow, Math.round(this.x) - C.shadow.width / 2, Math.round(this.y + C.oy * 0.4) - C.shadow.height / 2);
    for (const T of this.tent) T.drawShadow(c);
  }
  // ---- death: no sheet to cut. It sags, the eye rolls back, and it bursts.
  die(G, A, cut, away) {
    this.gone = true; this.vom = null; this.state = 'dead';
    for (const T of this.tent) T.drop(G, away);
    addHazard(new BlobCorpse(this, away));
    Blood.spray(this.x, this.y, this.hitZ, away, 0.6, 50 * this.goreSize, 240); Blood.mistPuff(this.x, this.y, this.hitZ, away, 10, 70);
    Cam.shake(this.boss ? 0.8 : 0.4); Audio2.play('die');
    if (this.boss) { G.slow = 0.8; G.hitstop = Math.max(G.hitstop, 14); }
  }
}

// What is left of it for a second: it sags and spreads, leaking, then bursts into chunks and a flood, and leaves a torn heap.
class BlobCorpse {
  constructor(B, away) { this.B = B; this.away = away; this.t = 0; this.dur = B.boss ? 1.5 : 0.85; }
  get y() { return this.B.y; }
  update(dt, G) {
    const B = this.B, u = this.t / this.dur, F = B.C.foot; this.t += dt;
    B.conv = 1; B.deflate = easeInOutQuad(clamp(u, 0, 1)) * 0.75; B.pulse(dt); B.eyeTick(dt, G); B.maw.gape = damp(B.maw.gape, 0.8, 6, dt); B.flashF = 0; B.jitter = u < 0.9 ? 1 : 0;
    if (rnd() < dt * 40) Blood.drop(B.x + rr(-F[0], F[0]) * 0.7, B.y + rr(-2, 4), rr(4, B.C.top * 0.6), rr(-40, 40), rr(-20, 30), rr(40, 150), rr(0.3, 0.8));
    if (rnd() < dt * 14) { const m = B.mouth(); Bile.drop(m.x + rr(-4, 4), m.y, m.z, rr(-20, 20), rr(6, 30), rr(0, 30), rr(0.3, 0.7)); }
    if (u >= 1) { this.burst(G); return false; }
    return true;
  }
  draw(c) { this.B.draw(c); }
  burst(G) {
    const B = this.B, C = B.C, x = B.x, y = B.y, F = C.foot, big = !!B.boss, size = big ? 2.5 : 1.3, top = C.top * B.hy;
    for (let k = 0; k < (big ? 46 : 16); k++) Gore.chunk(x + rr(-F[0], F[0]) * 0.6, y + rr(-3, 4), rr(3, top * 0.8), rr(0, TAU), rr(40, big ? 260 : 180), { bleed: 0.9 });
    for (let k = 0; k < (big ? 7 : 2); k++) Gore.chunk(x + rr(-F[0], F[0]) * 0.5, y, rr(3, top * 0.6), rr(0, TAU), rr(60, 190), { bone: true, bleed: 0.2 });
    for (let k = 0; k < 3; k++) Blood.spray(x + rr(-F[0], F[0]) * 0.5, y, rr(4, top * 0.7), rr(0, TAU), Math.PI, 60 * size, big ? 260 : 190);
    Blood.spray(x, y, top * 0.5, -Math.PI / 2, 1.2, 30 * size, 120, { vzMin: 150, vzMax: 300 }); Blood.mistPuff(x, y, top * 0.4, rr(0, TAU), 14 * size, 90);
    for (let k = 0; k < (big ? 9 : 4); k++) Blood.splat(x + rr(-F[0], F[0]), y + rr(-F[1], F[1] + 6), rr(3, 6) * size);
    for (let k = 0; k < (big ? 170 : 60); k++) { const a = rr(0, TAU), s = rr(15, big ? 150 : 100); Bile.drop(x + rr(-6, 6), y + C.oy * 0.5, rr(3, top * 0.5), Math.cos(a) * s, Math.sin(a) * s * 0.8, rr(40, 200), rr(0.4, 1.4), 1.3); }
    // the eye, out of its socket, and (the boss) the heads it had swallowed
    const E = B.eye, [rx, , ir] = B.eyeR(), ea = this.away + rr(-0.7, 0.7);
    Blood.gibs.push(new Gib(BlobCorpse.eyeball(Math.round(rx * 0.6), ir * 0.6), x + E.x, y + 2, Math.max(4, -(E.y + C.oy)) * B.hy, Math.cos(ea) * rr(60, 120), Math.sin(ea) * rr(40, 90) + 30, rr(110, 170), { spin: rr(-9, 9), bleed: 0.5, r: 3, mass: 0.7 }));
    if (B.faces) for (const f of B.faces) if (f.em > 0.9 && !f.T && rnd() < 0.7) { const a = rr(0, TAU); Blood.gibs.push(new Gib(headCanvas(f.R >= 5 ? 5.5 : 4.5, 0, 2, false, false), x + f.X, y + 2, Math.max(3, -(f.Y + C.oy)) * B.hy, Math.cos(a) * rr(40, 170), Math.sin(a) * rr(30, 130), rr(80, 200), { spin: rr(-12, 12), bleed: 0.8, r: 4, mass: 0.8 })); }
    // the heap that stays: the body as it lies, torn open
    B.torn = true; B.deflate = 0.86; B.conv = 0; B.jitter = 0; B.pulse(0); B.render();
    const T = Gore.trim(B.skin.cv);
    if (T) { const g = new Gib(T.spr, x + (T.cx - C.bx), y + C.oy, 0, 0, 0, 0, { spin: 0, bleed: 1.6, mass: big ? 14 : 6, r: F[0] * 0.5, big: true }); g.foot = true; g.rest = true; Blood.gibs.push(g); }
    FX.ring(x, y, 6, F[0] + 30, 0.4, '#a03a50'); FX.puff(x, y, big ? 20 : 9, 70, null, '#5a2a3a'); Light.flash(x, y - top * 0.4, big ? 150 : 80, '220,90,80', 0.3);
    Cam.shake(big ? 1 : 0.55); Cam.kick(this.away, big ? 5 : 3); G.hitstop = Math.max(G.hitstop, big ? 9 : 5); Audio2.play('gore'); Audio2.play('slam'); Audio2.play('splat', 0.6);
  }
  static eyeball(r, ir) {
    const cv = makeCanvas(r * 2 + 2, r * 2 + 2), c = cv.getContext('2d'), C = BLOBC, P = (x, y, col) => { c.fillStyle = hexOf(col); c.fillRect(x, y, 1, 1); };
    for (let y = -r - 1; y <= r; y++) for (let x = -r - 1; x <= r; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5), di = Math.hypot(x + 0.5 - r * 0.25, y + 0.5 + r * 0.1);
      if (d > r + 0.9) continue;
      P(x + r + 1, y + r + 1, d > r ? C.ink : di < ir * 0.45 ? C.pupil : di < ir ? C.iris[1] : (x + y > r * 0.7 ? C.scleraR : d > r - 1.2 && y > 0 ? C.scleraS : C.sclera));
    }
    P(r + 1, r - 1, C.vein); P(r - 1, r + 2, C.vein);
    return cv;
  }
}

// ------------------------------------------------------------------ the monolith: rooted, three arms
// Tall, like the monoliths it replaced: a standing column of the dark flesh (a little over twice the knight's height) that
// bulges, sags and breathes, its foot spreading into the floor in roots of flesh, lumps and warts set into it, the eye high up
// under its crown and the maw below. Its arms come out of its sides.
const BLOB_SMALL = {
  cw: 104, ch: 106, bx: 52, by: 100, oy: 5, top: 76, foot: [20, 7], r: 13, hitZ: 24, gore: 1.5,
  col: { H: 72, r0: 14, flare: [7, 5], taper: -0.012, dome: 9, T: 0.42, rolls: [[7, 1.5, 3.5], [22, 1.4, 4.5], [37, 1.6, 4.5], [52, 1.2, 4], [62, 1.0, 3]] },
  balls: [[-14, -3, 8, 4, 3], [15, -3, 7, 4, 3], [0, -2, 14, 4, 6], [-6, -3, 6, 3, 11], [8, -3, 5, 3, 11], [-21, -2, 4, 2.5, 1], [22, -1.5, 3.5, 2.2, 1],
    [-13, -40, 5, 6, 2], [14, -31, 4.5, 5.5, 2], [13, -60, 4, 4.5, 1], [-12, -64, 4, 4, 2],
    [-8, -73, 6, 4.5, 2], [8, -75, 5.5, 4.5, 1], [1, -79, 5, 3.5, -2], [-12, -70, 3.5, 3, 0]],                // the crown: a heap of lumps, not a dome
  bumps: [[-6, -20, 3, 2.8], [8, -16, 3.2, 2.8], [-8, -42, 2.6, 2.4], [6, -66, 2.6, 2.4], [-4, -72, 3, 2.4], [9, -44, 2.4, 2.2], [-10, -8, 2.6, 2.2]],
  eye: { x: 1, y: -52, rx: 8.5, ry: 7, iris: 4.6, zc: 5 }, maw: { x: 1, y: -31, w: 8.5, h: 3.4, curve: -1.6 },
  tent: { n: 12, len: 84, d0: 8, d1: 3, hp: 2 },
  slots: [{ X: -12, Y: -24, gy: 1, out: Math.PI * 0.86 }, { X: 12, Y: -22, gy: 1, out: Math.PI * 0.14 }, { X: 4, Y: -48, gy: -6, out: -Math.PI * 0.5 }],
};
class BlobMonolith extends Blob {
  constructor(x, y, o = {}) {
    super(x, y, o, BLOB_SMALL); this.hp = this.maxHp = o.hp || 90; this.band = 1.4;
    for (const s of BLOB_SMALL.slots) { const T = this.grow(null, s); T.ext = 1; T.state = 'idle'; }
  }
  sprout(G, r) { if (!this.gone) this.grow(G, r.slot); }
  onCut(G, T) { super.onCut(G, T); this.regrow.push({ t: 3.6, slot: T.slot }); }
  think(dt, G) {
    const P = G.player; if (this.dummy || !P.alive || this.state !== 'idle') return;
    const d = Math.hypot(P.x - this.x, (P.y - this.y) / YK); this.vcd -= dt;
    if (this.cd <= 0) {                                                   // the lash, at whatever comes in reach
      const T = this.pick(P.x, P.y);
      if (T) { T.lash(P.x + P.vx * 0.22, P.y + P.vy * 0.22, { rear: 0.56, lie: 0.95, dmg: 14, hitR: 11 }); this.cd = rr(1.1, 1.8); Audio2.play('growl', 0.6); return; }
    }
    if (this.vcd <= 0 && d > 44 && d < 215 && !this.tent.some(T => T.busy)) { this.startVomit(G, { wind: 0.6, dur: 0.95, rate: 460 }); this.vcd = rr(4.5, 6.5); }
  }
  // (a javelin in the eye is not the end of it, as a headshot is for a demon: it is most of the way there)
  hurt(G, A, cut, away) { this.wince(); return super.hurt(G, A.headshot && A.dmg > 70 ? Object.assign({}, A, { dmg: 70 }) : A, cut, away); }
}

// ------------------------------------------------------------------ small heads on little legs (the boss's last stage)
class HeadCrawler extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.r = 5; this.height = 14; this.hitZ = 6; this.mass = 0.7; this.hp = this.maxHp = o.hp || 12; this.speed = o.speed || 54; this.goreSize = 0.6; this.band = 1;
    this.cd = rr(0.5, 1.1); this.jaw = 1; this.jawT = 0; this.legs = bv(0, 6); this.fc = 0;
    const cv = () => headCanvas(4.5, this.fc, this.jaw, true, false);
    this.P = fakePack({ fw: 13, fh: 16, ax: 6, ay: 13, headR: [4.5, 4.5], frame: () => { const c = makeCanvas(13, 16); c.getContext('2d').drawImage(cv(), 0, 0); return c; }, headC: () => [6, 6], bands: () => ({ head: null, top: 13 }), part: () => 1 });
  }
  update(dt, G) {
    const P = G.player, dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx); this.t += dt; this.animT += dt;
    switch (this.state) {
      case 'idle': case 'chase':
        if (this.dummy || !P.alive) { this.fric(dt, 0.001); break; }
        this.state = 'chase'; this.face = this.chase(G, dt); this.steer(dt, this.face + Math.sin(this.animT * 5 + this.legs) * 0.35, this.speed, 500);
        if (d < 30 && this.cd <= 0 && this.z <= 0) { this.state = 'attack'; this.t = 0; this.lock = ang; this.leapt = false; this.hitDone = false; Audio2.play('growl', 2); }
        break;
      case 'attack':                         // it gathers itself, jaw wide, then springs
        this.face = this.lock;
        if (this.t < 0.28) { this.fric(dt, 0.0005); this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 5); }
        else if (!this.leapt) { this.leapt = true; this.vx = Math.cos(this.lock) * 190; this.vy = Math.sin(this.lock) * 190; this.vz = 110; }
        else { this.fric(dt, 0.02); if (!this.hitDone && d < 9 + P.r && P.hurt(G, 7, this.lock)) { this.hitDone = true; Audio2.play('rake', 1.4); } }
        if (this.t > 0.7) { this.state = 'chase'; this.cd = rr(0.8, 1.5); }
        break;
      case 'stun': this.fric(dt, 0.004); if (this.t > this.stunT) this.state = 'chase'; break;
    }
    this.jawT -= dt; if (this.state === 'attack') this.jaw = this.t < 0.28 || !this.hitDone && this.t < 0.5 ? 3 : 0; else if (this.jawT <= 0) { this.jawT = bv(0.1, 0.4); this.jaw = BV() < 0.5 ? 0 : 1; }
    this.fc = Math.abs(Math.cos(this.face)) > 0.5 ? Math.sign(Math.cos(this.face)) : Math.sin(this.face) > 0 ? 0 : 2;
    this.physics(dt, G);
  }
  drawShadow(c) { c.fillStyle = 'rgba(8,4,10,0.32)'; c.fillRect(Math.round(this.x) - 5, Math.round(this.y) - 1, 10, 3); c.fillRect(Math.round(this.x) - 3, Math.round(this.y) - 2, 6, 5); }
  draw(c) {
    const x = Math.round(this.x) + (this.jitter > 0 ? (Game.frame % 2 ? 1 : -1) : 0), y = Math.round(this.y - this.z), mv = Math.hypot(this.vx, this.vy) > 8, crouch = this.state === 'attack' && this.t < 0.28 ? 2 : 0;
    const h = headCanvas(4.5, this.fc, this.jaw, true, this.flashF > 0), hy = y - 13 + crouch - (mv ? Math.round(Math.abs(Math.sin(this.animT * 14))) : 0);
    // six thin legs, jointed like a spider's, that scuttle in turn
    const line = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let j = 0; j <= n; j++) c.fillRect(Math.round(x0 + (x1 - x0) * j / n), Math.round(y0 + (y1 - y0) * j / n), 1, 1); };
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) {
      const ph = this.animT * (mv ? 20 : 2.5) + k * 2.1 + (sd > 0 ? Math.PI : 0) + this.legs, up = mv && Math.sin(ph) > 0.2 ? 2 : 0, sw = mv ? Math.round(Math.cos(ph)) : 0;
      const sx = x + sd * 3, sy = hy + 9, kx = x + sd * (6 + k), ky = hy + 7 - k - up + crouch, fx = x + sd * (7 + k * 2) + sw, fy = y - 1 + k - up;
      c.fillStyle = TPAL.arm.shade; line(sx, sy, kx, ky); line(kx, ky, fx, fy);
      c.fillStyle = TPAL.arm.lit; c.fillRect(kx, ky, 1, 1);
    }
    c.drawImage(h, x - h.cx, hy);
  }
}

// ------------------------------------------------------------------ THE MONOLITH (boss)
const BLOB_BOSS = {
  cw: 204, ch: 172, bx: 102, by: 162, oy: 12, top: 128, foot: [50, 17], r: 30, hitZ: 30, gore: 2.6,
  col: { H: 118, r0: 26, flare: [12, 8], taper: -0.02, dome: 15, T: 0.4, rolls: [[10, 3, 5], [30, 2.4, 7], [52, 2.6, 7], [76, 2.4, 7], [96, 2, 6]] },
  balls: [[-28, -4, 17, 7, 6], [30, -4, 16, 7, 6], [0, -2, 28, 6, 10], [-46, -4, 11, 5, 3], [47, -4, 10, 5, 3], [-15, -5, 12, 6, 17], [17, -5, 11, 6, 17],
    [-26, -50, 8, 10, 4], [27, -74, 7, 9, 4], [-25, -94, 6, 7, 3], [26, -32, 8, 9, 4], [-24, -14, 9, 7, 6], [25, -12, 9, 7, 6],
    [-14, -118, 10, 7, 4], [14, -121, 9, 7, 3], [0, -127, 8, 5, -2], [-24, -112, 6, 5, 0], [25, -114, 5, 5, 0]],
  bumps: [[-6, -118, 4, 3.5], [12, -112, 3.5, 3], [-14, -40, 3, 3], [15, -46, 3, 2.6], [-5, -76, 2.6, 2.4], [8, -14, 3, 2.6], [-20, -58, 2.6, 2.4], [19, -98, 2.6, 2.4],
    [3, -34, 2.6, 2.4], [-9, -102, 2.6, 2.4]],
  eye: { x: 2, y: -88, rx: 14, ry: 10.5, iris: 7, zc: 15, gx: 4, gy: 4, gi: 1.6 }, maw: { x: 1, y: -54, w: 16, h: 6, curve: -2.4, gw: 5, gh: 3 },
  tent: { n: 17, len: 136, d0: 9, d1: 5, hp: 2, head: true },
  // heads in the body, up and down its height: where, how big, how they loll, and the stage they surface in
  faces: [[-19, -24, 5.5, -0.15, 1], [19, -27, 5.5, 0.12, 1], [-19, -70, 5.5, 0.12, 1], [20, -68, 5, -0.1, 1], [-8, -12, 5, -0.1, 1], [10, -38, 4.5, 0.1, 1], [-13, -108, 5, 0.08, 1], [14, -110, 5, -0.06, 1],
    [0, -120, 4.5, 0, 2], [-22, -46, 5, 0.1, 2], [22, -48, 4.5, -0.1, 2], [-7, -36, 4.5, -0.2, 2], [-22, -90, 4.5, -0.25, 3], [23, -88, 4.5, 0.25, 3], [10, -16, 4.5, 0, 3], [-2, -68, 4, 0, 3]],
};
// (laid out at 118 px; drawn a little shorter, so that in a room of normal height the knight still sees its crown)
{
  const k = 0.88, B = BLOB_BOSS, K = B.col;
  K.H *= k; K.dome *= k; for (const r of K.rolls) r[0] *= k;
  for (const a of [B.balls, B.bumps, B.faces]) for (const q of a) q[1] *= k;
  B.eye.y *= k; B.maw.y *= k; B.top = Math.round(B.top * k); B.ch -= 12; B.by -= 12;
}
class BlobBoss extends Blob {
  constructor(x, y, o = {}) {
    super(x, y, o, BLOB_BOSS); this.hp = this.maxHp = o.hp || 1600; this.band = 2; this.boss = true; this.name = 'THE MONOLITH'; this.stage = 1; this.cd = 1.4; this.vcd = rr(3, 4);
    this.queue = []; this.pat = 0; this.pending = false; this.spawnCd = 3; this.scream = 0; this.growT = 0;
    this.faces = BLOB_BOSS.faces.map(f => ({ X: f[0], Y: f[1], R: f[2], tilt: f[3], stage: f[4], em: f[4] <= 1 ? 1 : 0, open: 1 + Math.floor(BV() * 2), turn: 0, lit: BV() < 0.25, tw: bv(0.2, 3), T: null, hole: 0, ph: bv(0, TAU) }));
    for (const i of [0, 1]) { const T = this.neck(null, this.faces[i], 0); T.ext = 1; T.state = 'idle'; }
  }
  cap() { return this.stage * 2; }
  // a neck out of the face f: the head that was sunk there comes out on the end of it
  neck(G, f, wake = 0.5) {
    const T = this.grow(G, { X: f.X, Y: f.Y + 1, gy: 2, out: Math.abs(f.X) < 4 ? Math.PI / 2 : Math.atan2(0.5, f.X / 22) }, { wake }); f.T = T; T.faceSlot = f; f.wake = wake; return T;
  }
  sprout(G) {
    if (this.gone || this.tent.length >= this.cap()) return;
    const free = this.faces.filter(f => !f.T && f.em >= 1 && f.hole <= 0); if (!free.length) { this.regrow.push({ t: 1 }); return; }
    const left = this.tent.filter(T => T.slot.X < 0).length, want = left * 2 < this.tent.length ? -1 : left * 2 > this.tent.length ? 1 : 0, side = free.filter(f => !want || Math.sign(f.X) === want);
    const pool = side.length ? side : free; this.neck(G, pool[Math.floor(rnd() * pool.length)]);
  }
  onCut(G, T) { super.onCut(G, T); this.scream = 0.4; this.regrow.push({ t: this.stage >= 3 ? 2.6 : 3.6 }); this.hp = Math.max(this.stageFloor() + 1, this.hp - 10); }
  onGone(G, T) { const f = T.faceSlot; if (f) { f.T = null; f.hole = 4; f.em = 0; } }
  beginShift(G) {
    this.stage++; this.state = 'shift'; this.t = 0; this.roared = false; this.vom = null; this.queue = []; this.pending = false; this.exposed = 0;
    for (const T of this.tent) if (T.busy) { T.state = 'idle'; T.t = 0; T.kk = 1; }
    G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5);
  }
  hurt(G, A, cut, away) {
    if (this.state !== 'shift') {
      // the last stage: caught with its eye wide open, it takes twice as much
      if (this.stage >= 3 && this.exposed > 0) {
        A = Object.assign({}, A, { dmg: Math.round(A.dmg * 2), heavy: true });
        const ex = this.x + this.eye.x, ey = this.y + this.oy + this.eye.y; FX.ring(ex, ey, 3, 26, 0.25, '#fff0c0'); FX.spark(ex, ey, away, 10, 240, '#ffe9a0'); Light.flash(ex, ey, 60, '255,220,150', 0.2); Audio2.play('clang', 1.6);
        for (let k = 0; k < 8; k++) Bile.drop(ex + rr(-4, 4), this.y + 4, -this.eye.y - this.oy, rr(-70, 70), rr(10, 80), rr(40, 130), 0.3);
      }
      this.wince(); this.scream = 0.3;
    }
    return this.stagedHurt(G, A, cut, away);
  }
  lashO() { const s = this.stage - 1; return { rear: [0.62, 0.52, 0.44][s], lie: [1.05, 0.85, 0.7][s], dmg: 16, hitR: 13 }; }
  think(dt, G) {
    const P = G.player, dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy / YK), ang = Math.atan2(dy, dx), E = this.eye, M = this.maw;
    this.exposed = Math.max(0, this.exposed - dt); this.scream = Math.max(0, this.scream - dt);
    // what the stages do to the body: the maw torn wider and hanging open, the eye swollen and hot
    M.grow = damp(M.grow, this.stage >= 2 ? 1 : 0, 3, dt); M.rest = this.stage === 1 ? 0 : this.stage === 2 ? 0.28 : 0.42;
    E.grow = damp(E.grow, this.stage >= 3 ? 1 + 0.18 * (this.exposed > 0 ? 1 + Math.sin(this.clock * 14) * 0.4 : 0) : 0, 5, dt); E.hot = damp(E.hot, this.stage >= 3 ? (this.exposed > 0 ? 1 : 0.55) : 0, 4, dt);
    for (const f of this.faces) {
      if (f.hole > 0) f.hole -= dt; else if (f.em < 1 && f.stage <= this.stage && !f.T) f.em = Math.min(1, f.em + dt / (f.em0 || 2.5));
      f.tw -= dt; if (f.tw <= 0) { f.tw = bv(0.15, 3.2); f.open = BV() < 0.3 ? 0 : BV() < 0.6 ? 1 : BV() < 0.8 ? 2 : 3; f.turn = BV() < 0.7 ? 0 : BV() < 0.5 ? -1 : 1; f.lit = BV() < 0.25; }
      if (f.wake > 0) f.wake -= dt;
    }
    if (this.state === 'shift') return this.shift(dt, G, d, ang);
    if (this.dummy || !P.alive) { this.fric(dt, 0.001); return; }
    this.vcd -= dt; this.spawnCd -= dt;
    for (const q of this.queue) {                                         // a barrage: lashes that go off one after another
      q.t -= dt; if (q.t > 0 || q.done) continue;
      q.done = true; const T = this.pick(P.x, P.y); if (T) { T.lash(P.x + P.vx * q.lead, P.y + P.vy * q.lead, this.lashO()); Audio2.play('growl', 0.7); }
    }
    this.queue = this.queue.filter(q => !q.done);
    const busy = this.queue.length > 0 || this.tent.some(T => T.busy);
    // from the second stage it drags itself after him, a lurch with every heave
    if (this.stage >= 2 && this.state === 'idle' && d > 50) {
      const sp = (this.stage === 2 ? 12 : 16) * (0.3 + 0.7 * Math.max(0, Math.sin(this.clock * 1.6))); this.steer(dt, this.chase(G, dt), sp, 80);
      if (G.frame % 5 === 0) Blood.floor.deposit(Math.round(this.x + rr(-40, 40)), Math.round(this.y + rr(-6, 10)), 0.3, Blood.time);
    } else this.fric(dt, 0.01);
    if (this.stage >= 3) {
      // spent after an attack, the eye stands wide open for a moment: the opening
      if (this.pending && !busy && this.state === 'idle') { this.pending = false; this.exposed = 1.9; this.cd = Math.max(this.cd, 1.7); FX.ring(this.x + E.x, this.y + this.oy + E.y, 4, 30, 0.35, '#ffd890'); Audio2.play('glint', 0.6); }
      if (this.spawnCd <= 0 && this.state === 'idle') {                   // and heads drop out of it and come crawling
        this.spawnCd = rr(6, 8);
        if (G.enemies.filter(e => e instanceof HeadCrawler && !e.dead).length < 3) { const m = this.mouth(), e = new HeadCrawler(m.x + rr(-8, 8), this.y + this.C.foot[1] + 6); e.vz = 90; e.vy = 50; e.z = 8; G.enemies.push(e); Blood.spray(m.x, m.y, m.z, Math.PI / 2, 0.8, 10, 90); Audio2.play('splat', 1.3); M.gape = 1; }
      }
    }
    if (this.state !== 'idle' || busy || this.cd > 0 || this.exposed > 0.25) return;
    const near = this.tent.some(T => T.ready && T.canReach(P.x, P.y));
    if (this.vcd <= 0 || (!near && this.vcd < 2 && d < 260)) {
      const s = this.stage;
      this.startVomit(G, s === 1 ? { wind: 0.65, dur: 0.75, rate: 560 } : s === 2 ? { wind: 0.55, dur: 1.3, rate: 620, arc: 0.62 } : { wind: 0.45, dur: 1.4, rate: 760, arc: 0.75, spread: 2.2 });
      this.vcd = s === 1 ? rr(5, 6.5) : s === 2 ? rr(4.5, 6) : rr(4, 5.5); this.pending = s >= 3; return;
    }
    if (!near) return;
    const T = this.pick(P.x, P.y), sweepOf = (T, sg) => { const a = T.anchor(), aa = Math.atan2((P.y - a.y) / YK, P.x - a.x), R = Math.hypot(P.x - a.x, (P.y - a.y) / YK) + 16; T.sweep(aa - sg * 1.2, aa + sg * 1.15, R, { wind: this.stage === 2 ? 0.62 : 0.5, dur: 0.55, dmg: 16 }); };
    if (this.stage === 1) { T.lash(P.x + P.vx * 0.2, P.y + P.vy * 0.2, this.lashO()); this.cd = rr(1.3, 1.9); Audio2.play('growl', 0.6); }
    else if (this.stage === 2) {
      if (this.pat++ % 2 === 0) { sweepOf(T, rnd() < 0.5 ? 1 : -1); this.cd = rr(1.6, 2.1); }
      else { this.queue.push({ t: 0, lead: 0.1 }, { t: 0.34, lead: 0.3 }); this.cd = rr(1.5, 2); }
      Audio2.play('growl', 0.5);
    } else {
      const k = this.pat++ % 3;
      if (k === 0) this.queue.push({ t: 0, lead: 0.1 }, { t: 0.24, lead: 0.25 }, { t: 0.48, lead: 0.35 });
      else if (k === 1) { sweepOf(T, 1); const U = this.pick(P.x, P.y, T); if (U) sweepOf(U, -1); }
      else { this.queue.push({ t: 0, lead: 0.1 }, { t: 0.3, lead: 0.3 }); this.vcd = Math.min(this.vcd, 0.9); }
      this.cd = rr(1.2, 1.6); this.pending = true; Audio2.play('bossRoar', 1.5);
    }
  }
  // between stages: it can't be hurt. It convulses, tears open with a howl that throws the knight back, vomits high in the
  // air, more heads push up through its skin and more necks come out; lesser things are called in.
  shift(dt, G, d, ang) {
    const P = G.player, F = this.C.foot; this.fric(dt, 0.001); this.conv = 1;
    if (G.frame % 4 === 0) Blood.spray(this.x + rr(-F[0], F[0]) * 0.7, this.y, rr(10, 60), rr(0, TAU), 1, 3, 90);
    if (this.t > 0.85 && !this.roared) {
      this.roared = true; this.scream = 1.2; Cam.shake(1); Audio2.play('bossRoar', 0.75); Audio2.play('gore', 0.6); G.hitstop = Math.max(G.hitstop, 8);
      FX.ring(this.x, this.y, 10, 170, 0.7, '#b060d0'); FX.ring(this.x, this.y, 8, 130, 0.55, '#6a4a8a'); Light.flash(this.x, this.y - 40, 160, '190,120,255', 0.45);
      if (d < 170) { P.vx += Math.cos(ang) * 420; P.vy += Math.sin(ang) * 420; }
      for (let k = 0; k < 14; k++) Gore.chunk(this.x + rr(-30, 30), this.y + 4, rr(10, 50), rr(0, TAU), rr(60, 200), { bleed: 0.9 });
      Blood.spray(this.x, this.y, 30, -Math.PI / 2, 1.4, 60, 200, { vzMin: 120, vzMax: 280 });
      for (const f of this.faces) if (f.stage === this.stage) { f.em = 0.02; f.em0 = bv(0.5, 1.2); }
      const m = this.mouth(); for (let q = 0; q < 2 + this.stage * 2; q++) { const gx = P.x + rr(-120, 120), gy = P.y + rr(-90, 90); for (let k = 0; k < 16; k++) Bile.lob(m.x, m.y, m.z + 8, gx + rr(-7, 7), gy + rr(-5, 5), rr(0.5, 1.4), 1.2); }      // it throws up gouts of it, all round him
      if (this.stage === 2) this.summon(G, (x, y) => new Bloater(x, y), 1, 100, 150);
      else this.summon(G, (x, y) => new HeadCrawler(x, y), 2, 70, 110);
      this.growT = 0.5;
    }
    if (this.roared && this.tent.length < this.cap()) { this.growT -= dt; if (this.growT <= 0) { this.growT = 0.25; this.sprout(G); } }
    if (this.t > 2.5) { this.state = 'idle'; this.t = 0; this.cd = 0.8; this.vcd = 2.4; this.regrow = []; }
  }
  // each sunken head is a lump under the skin
  lumps(S) {
    const C = this.C;
    for (const f of this.faces) { const e = f.T || f.hole > 0 ? 0.8 : f.em; if (e > 0.05) S.ball(C.bx + f.X * this.hx, C.by + (f.Y + 1) * this.hy, (f.R + 2.2) * e, (f.R + 3) * e * Math.min(1, this.hy), this.surf(f.X, f.Y) - f.R * 0.4); }
  }
  faces_(S) {
    const C = this.C;
    for (const f of this.faces) {
      const x = C.bx + f.X * this.hx, y = C.by + f.Y * this.hy;
      if (f.T && f.T.state !== 'wake' || f.hole > 0) {                    // its head is out on a neck: the hole it left
        const r = f.T ? 4.2 : 4.2 * Math.min(1, f.hole / 1.5), w = S.w;
        for (let oy = -5; oy <= 5; oy++) for (let ox = -5; ox <= 5; ox++) { const q = (ox / r) ** 2 + (oy / (r * 0.85)) ** 2, i = Math.round(y + oy) * w + Math.round(x + ox); if (r > 0.8 && q <= 1 && S.zb[i]) S.px[i] = q > 0.55 ? MAW32.gum : MAW32.mouth; }
        continue;
      }
      if (f.em < 0.3) continue;
      const stir = f.wake > 0, R = Math.max(3, Math.round(f.R * Math.min(1, f.em) * 2) / 2);
      paintFace(S, x + (stir ? Math.round(Math.sin(this.clock * 40 + f.ph)) : 0), y, R, stir ? 0 : f.turn, stir || this.scream > 0 ? 3 : f.open, f.tilt, f.lit || stir);
    }
  }
}
Object.assign(BlobBoss.prototype, Staged);

// ------------------------------------------------------------------ THE GULLET: a mouth on four legs that spits the black stuff
// Smaller than a man, black, and nearly all mouth: a broad domed skull that is the upper jaw over a deep slab of a lower jaw,
// hinged far back, a row of yellowed teeth and two long fangs along the seam, a wet red throat, four coal eyes high on the dome
// and four short thick legs carried out to the sides. Drawn from its sheet (source/make_gullet.py: sculpted and rendered as
// the demon and the bloater are, eight facings; idle, walk, heave, spit, hurt), so it is cut up like them when it dies.
//   It keeps its distance. Planted, it heaves (the tell: it rears back, the throat sac fills violet with the black stuff, a
//   lump climbs into it, the eyes go white-hot, the jaws part on the sludge), then throws its head forward and spits a gout of
//   it in an arc: it comes down where the knight was going and leaves the puddle. Closed on, it backs off; cornered, it snaps
//   (a weak bite).
const GulletPack = () => {
  if (GulletPack.p) return GulletPack.p;
  const j = Pack.J('enemies/gullet/gullet_sheet.json'), A = {};
  for (const k in j.animations) A[k] = new Anim(j.animations[k]);
  const S = new Sheet(Pack.I('enemies/gullet/' + j.image), j.frame.w, j.frame.h, j.feet.x, j.feet.y); S.headR = [3, 2.5];
  return (GulletPack.p = { json: j, sheet: S, anim: A, shadow: new Sheet(Pack.I('enemies/gullet/' + j.shadow), j.frame.w, j.frame.h, j.feet.x, j.feet.y) });
};
class Gullet extends Enemy {
  constructor(x, y, o = {}) {
    super(x, y, o); this.P = GulletPack(); this.r = 8; this.height = 20; this.hitZ = 9; this.mass = 1.3; this.hp = this.maxHp = o.hp || 34; this.goreSize = 0.85; this.band = 1.1;
    this.speed = o.speed || 40; this.walkDist = rr(0, 40); this.spitCd = rr(1.2, 2.2); this.biteCd = 0; this.clock = bv(0, 9);
  }
  interruptible() { return this.state !== 'spit' && !(this.state === 'heave' && this.t > 0.55); }
  update(dt, G) {
    Bile.attach(G);
    const P = G.player, dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy / YK), ang = Math.atan2(dy, dx); this.t += dt; this.animT += dt; this.clock += dt;
    this.biteCd -= dt;
    switch (this.state) {
      case 'idle': case 'chase': {
        if (this.dummy || !P.alive) { this.fric(dt, 0.001); break; }
        this.state = 'chase'; this.spitCd -= dt;
        const nav = G.nav(this.r), sees = nav.los(this.x, this.y - 6, P.x, P.y - 6);
        if (d < 30 && this.biteCd <= 0) { this.state = 'bite'; this.t = 0; this.lock = ang; this.hitDone = false; Audio2.play('growl', 1.7); break; }
        if (d < 84) {                                                     // too close: it backs away from him, still facing him
          this.face = ang; let a = ang + Math.PI;
          const ahead = (k) => !G.arena.blocked(this.x + Math.cos(a) * k, this.y + Math.sin(a) * k, this.r + 2);
          if (!ahead(14)) { const s = (this.side = this.side || (rnd() < 0.5 ? 1 : -1)); a = ang + Math.PI / 2 * s; if (!G.arena.blocked(this.x + Math.cos(a) * 14, this.y + Math.sin(a) * 14, this.r + 2)) {} else { this.side = -s; a = ang - Math.PI / 2 * s; } }
          this.steer(dt, a, this.speed * 1.15, 420);
          if (sees && this.spitCd <= 0 && d > 56 && rnd() < dt * 1.5) this.startHeave(G);                 // (it will spit at close range too, if it has to)
        } else if (d > 190 || !sees) { const a = this.chase(G, dt); this.face = a; this.steer(dt, a, this.speed, 400); }
        else {
          this.face = ang;
          if (this.spitCd <= 0) this.startHeave(G);
          else { const a = ang + Math.PI / 2 * (this.circ = this.circ || (rnd() < 0.5 ? 1 : -1)); if (G.arena.blocked(this.x + Math.cos(a) * 12, this.y + Math.sin(a) * 12, this.r + 2)) this.circ = -this.circ; this.steer(dt, a + (d < 120 ? 0.5 * this.circ : -0.3 * this.circ), this.speed * 0.45, 300); }
        }
        break;
      }
      case 'heave': {                                                     // the tell: planted, it rears back and fills
        const u = clamp(this.t / this.heaveT, 0, 1); this.fric(dt, 0.0004);
        this.aim(G, dt, 3); this.face = Math.atan2(this.ty - this.y, this.tx - this.x);
        for (const k of [0.1, 0.38, 0.62]) if (this.lastU < k && u >= k) this.jitter = 0;            // it retches: three heaves, the last one bringing it up
        if (u > 0.7 && rnd() < dt * 8 * u) { const m = this.mouthAt(); Bile.drop(m.x + rr(-2, 2), m.y, m.z - 1, rr(-10, 10), rr(0, 14), rr(0, 10), 0.3, 1, true); }    // it drools as it fills
        this.lastU = u; if (this.t >= this.heaveT) this.spit(G);
        break;
      }
      case 'spit': {                                                      // the head thrown forward, the jaws wide, the gout going out
        const u = this.t / 0.34; this.fric(dt, 0.002);
        const m = this.mouthAt(), D = Math.hypot(this.tx - m.x, this.ty - m.y), j = 4 + D * 0.05;
        if (!this.gobs) this.gobs = Bile.gobs(3, j);
        for (this.acc += 230 * dt * (u < 0.7 ? 1 : 0.3); this.acc >= 1; this.acc--) { const g = this.gobs[Math.floor(rnd() * 3)]; Bile.lob(m.x + rr(-1, 1), m.y, m.z + rr(-1, 1), this.tx + g.dx + rr(-1.2, 1.2), this.ty + g.dy + rr(-1, 1), rnd() < 0.25 ? rr(0.9, 1.6) : rr(0.35, 0.8), 0.9, g.k + rr(-0.008, 0.008)); }
        if (this.t >= 0.34) { this.state = 'recover'; this.t = 0; this.spitCd = rr(2.6, 3.8); }
        break;
      }
      case 'recover': this.fric(dt, 0.004); if (rnd() < dt * 6) { const m = this.mouthAt(); Bile.drop(m.x, m.y, m.z - 1, rr(-8, 8), rr(0, 10), 0, 0.3, 1, true); } if (this.t > 0.6) this.state = 'chase'; break;
      case 'bite': {                                                      // a short snap: the jaws open, it darts in, they shut
        this.face = this.lock;
        if (this.t < 0.2) { this.fric(dt, 0.001); this.lock += angDiff(this.lock, ang) * Math.min(1, dt * 6); }
        else { if (!this.lunged) { this.lunged = true; this.vx = Math.cos(this.lock) * 150; this.vy = Math.sin(this.lock) * 150; Audio2.play('swing', 1.4); } this.fric(dt, 0.01);
          if (!this.hitDone && this.t > 0.26) { this.hitDone = true; const hx = this.x + Math.cos(this.lock) * 9, hy = this.y + Math.sin(this.lock) * 7; if (Math.hypot(P.x - hx, P.y - hy) < 11 + P.r && P.hurt(G, 6, this.lock)) { Audio2.play('rake', 1.5); FX.spark(P.x, P.y - 12, this.lock, 4, 120, '#ffb090'); } } }
        if (this.t > 0.55) { this.state = 'chase'; this.lunged = false; this.biteCd = rr(1.1, 1.7); }
        break;
      }
      case 'stun': this.fric(dt, 0.004); if (this.t > this.stunT) { this.state = 'chase'; this.spitCd = Math.max(this.spitCd, 0.6); } break;
    }
    this.physics(dt, G);
    const sp = Math.hypot(this.vx, this.vy); this.walkDist += sp * dt;
    this.row = rowOf(this.face); this.col = this.frameCol(sp);
  }
  // the sheet's frame for what it is doing
  frameCol(sp) {
    const A = this.P.anim, t = this.t;
    switch (this.state) {
      case 'heave': return A.heave.from + Math.min(7, Math.floor(t / this.heaveT * 8));
      case 'spit': return A.spit.from + Math.min(4, Math.floor(t / 0.34 * 5));
      case 'recover': return t < 0.22 ? A.spit.from + 4 : A.idle.col(this.animT);
      case 'bite': return t < 0.12 ? A.spit.from + 4 : t < 0.2 ? A.spit.from + 2 : t < 0.36 ? A.spit.from + (t < 0.26 ? 0 : 1) : t < 0.45 ? A.spit.from + 4 : A.idle.from;
      case 'stun': return A.hurt.from + (t < 0.1 ? 0 : 1);
    }
    return sp > 8 ? A.walk.from + Math.floor((this.walkDist / 44 % 1) * A.walk.n) : A.idle.col(this.animT);
  }
  // where it means to spit: where he is going, a little ahead, and no further than it can throw
  aim(G, dt, k) {
    const P = G.player, tx = P.x + P.vx * 0.45, ty = P.y + P.vy * 0.45, m = this.mouthAt(), D = Math.hypot(tx - m.x, (ty - m.y) / YK), a = Math.atan2(ty - m.y, tx - m.x), R = clamp(D, 30, 200);
    const wx = m.x + Math.cos(a) * R, wy = m.y + Math.sin(a) * R; this.tx = this.tx === undefined ? wx : damp(this.tx, wx, k, dt); this.ty = this.ty === undefined ? wy : damp(this.ty, wy, k, dt);
  }
  startHeave(G) { this.state = 'heave'; this.t = 0; this.heaveT = 0.9; this.lastU = 0; this.tx = undefined; this.row = rowOf(this.face); this.aim(G, 1, 1); this.acc = 0; Audio2.play('growl', 0.7); Corrupt.sfx('retch'); }
  spit(G) {
    this.state = 'spit'; this.t = 0; this.acc = 0; this.gobs = null; this.aim(G, 1, 1);
    const m = this.mouthAt(); Audio2.play('splat', 0.5); Corrupt.sfx('spit'); Cam.shake(0.08);
    for (let j = 0; j < 6; j++) Bile.drop(m.x, m.y, m.z, Math.cos(this.face) * rr(20, 60) + rr(-20, 20), Math.sin(this.face) * rr(20, 60), rr(20, 70), 0.3, 1, true);
  }
  // the mouth in the world: x, y on the ground, z its height (the middle of the lips on the frame, from the sheet's JSON)
  mouthAt() {
    const M = this.P.json.mouth.rows[ROWS[this.row]], k = this.state === 'spit' || this.state === 'bite' ? 'spit' : this.state === 'heave' ? 'heave' : 'idle';
    const q = k === 'idle' ? M.idle[0] : k === 'spit' ? M.spit[1] : M.heave[7];
    return { x: this.x + q[0], y: this.y + q[1], z: Math.max(2, q[2] + this.z) };
  }
  die(G, A, cut, away) {
    const m = this.mouthAt();                                             // what it was holding spills
    for (let k = 0; k < 26; k++) { const a = rr(0, TAU), s = rr(10, 70); Bile.drop(m.x, m.y, m.z, Math.cos(a) * s, Math.sin(a) * s * 0.8, rr(20, 120), rr(0.3, 1.1)); }
    super.die(G, A, cut, away);
  }
  drawShadow(c) { this.P.shadow.draw(c, 0, 0, this.x, this.y); }
}

// tentacles give the knight nothing to bump into (they are in Game.enemies only so that weapons find them)
{
  const bodies = Game.bodies;
  Game.bodies = function () {
    const on = this.enemies.filter(e => e.tentacleEnd && !e.untargetable);
    for (const e of on) e.untargetable = true;
    try { bodies.call(this); } finally { for (const e of on) e.untargetable = false; }
  };
}

// ------------------------------------------------------------------ tests
// the monolith: it vomits on the knight, he comes in, rolls from under a lash, cuts the tentacle that missed him, backs off
// while another grows, then kills it
TESTS.blob = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 446 }); this.label = 'TEST 27  the monolith'; this.sub = 'vomit and its puddle; a lash dodged at the mark; a tentacle cut, the stump, another grown; it bursts';
  const m = new Monolith(480, 362, { hp: 60 }); this.enemies.push(m); m.vcd = 0.5; m.cd = 99;
  let ph = 0, t0 = 0, next = 0, cutT = null;
  this.scriptTick = t => {
    const P = this.player, T = m.tent.find(T => T.state === 'rear' || T.state === 'strike' || T.state === 'lie'); S.move = { x: 0, y: 0 }; aimAt(m.x, m.y - 14);
    const go = n => { ph = n; t0 = t; };
    if (ph === 0) { if (t > 2.3) { S.move = { x: 1, y: 0.1 }; if (t > 2.32 && t < 2.4) press('roll'); } if (t > 3.6) { go(1); m.cd = 0.5; m.vcd = 99; } }     // stood in the stream, then out of the puddle
    else if (ph === 1) { goTo(522, 392); if (T && T.state === 'rear' && T.t > T.rearT - 0.2) { S.move = { x: 0.3, y: 1 }; press('roll'); go(2); } }      // in reach: the lash comes; roll at the last moment
    else if (ph === 2) {
      if (t - t0 < 0.34) S.move = { x: 0.3, y: 1 };
      else if (T && T.state === 'lie') { cutT = T; aimAt(T.end.x, T.end.y - 3); if (Math.hypot(T.end.x - P.x, T.end.y - P.y) > 24) goTo(T.end.x, T.end.y); if (t > next) { press('attack'); next = t + 0.24; } }
      if (cutT && cutT.state === 'stump') { go(3); m.cd = 99; }
      else if (t - t0 > 3) go(1);
    }
    else if (ph === 3) { if (t - t0 > 0.5) goTo(560, 440); if (t - t0 > 5.2) { go(4); } }                                                                 // stand off: the stump, the cut length, the new one
    else if (!m.dead) { if (Math.hypot(P.x - m.x, P.y - m.y) > 40) goTo(m.x + 10, m.y + 26); else if (t > next) { press('attack'); next = t + 0.22; } }
    this.cutSeen = this.cutSeen || !!cutT;
  };
};
// the boss in its chamber, through its three stages (the knight can't be hurt, so the fight runs its course): the usual bot,
// which also rolls clear of the marks
TESTS.blobboss = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 520 }); this.label = 'TEST 28  the monolith boss'; this.sub = 'I two necks, lashes, vomit;  II torn open: four, sweeps, it crawls;  III six, the eye the weak point, crawling heads';
  this.player.invuln = true; const b = new MonolithBoss(480, 352, { hp: 800 }); this.enemies.push(b);
  TESTS.bot.call(this, S, press, aimAt, goTo, { range: 30 });
  const bot = this.scriptTick;
  this.scriptTick = t => {
    bot(t); const P = this.player;
    if (!b.dead && P.y < b.y + 16 && P.state !== 'roll') { const tx = b.x + (P.x < b.x ? -78 : 78), ty = b.y + 34, d = Math.hypot(tx - P.x, ty - P.y) || 1; S.move = { x: (tx - P.x) / d, y: (ty - P.y) / d }; }   // (kept on the near side of it, where he can be seen)
    for (const T of b.tent) {
      if (T.state === 'rear' && T.t > T.rearT - 0.22 && Math.hypot(T.tx - P.x, T.ty - P.y) < 20 && P.state !== 'roll') { const a = Math.atan2(P.y - b.y, P.x - b.x) + 1.3; S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); }
      if (T.state === 'wind' && T.t > T.windT - 0.15 && P.state !== 'roll' && Math.hypot(P.x - b.x, P.y - b.y) < T.sR + 40) { const a = Math.atan2(P.y - b.y, P.x - b.x); S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); }
    }
  };
};

// the gullet: it spits from the far end of the pillar room; the knight stands in it once, then closes in, rolling out from under
// the next gout; it backs off round the pillars, snaps at him when he corners it, and is cut down
TESTS.spitter = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2585 }); this.label = 'TEST  the gullet'; this.sub = 'it heaves and spits the sludge; backs off when he closes; a weak bite; cut down';
  const g = new Gullet(480, 2468, { hp: 46 }); g.face = Math.PI / 2; g.spitCd = 0.4; this.enemies.push(g);
  const g2 = new Gullet(600, 2420, { hp: 30 }); g2.face = Math.PI * 0.7; g2.spitCd = 3.5; this.enemies.push(g2);
  let ph = 0, t0 = 0, next = 0;
  this.scriptTick = t => {
    const P = this.player, e = [g, g2].find(q => !q.dead); S.move = { x: 0, y: 0 }; if (!e) return; aimAt(e.x, e.y - 10);
    if (ph === 0) { if (t > 2.6) { ph = 1; t0 = t; } }                                                             // stood in the first gout
    else if (ph === 1) {                                                                                         // in after it, rolling from under the next
      if (e.state === 'spit' && e.t < 0.05 && P.state !== 'roll') { S.move = { x: 1, y: 0.2 }; press('roll'); }
      else if (P.state !== 'roll') { goTo(e.x, e.y + 6); if (Math.hypot(e.x - P.x, e.y - P.y) < 30 && t > next) { press('attack'); next = t + 0.26; } }
    }
  };
};

Gen.bestiary.push({ name: 'gullet', min: 2, cost: 2, w: d => Math.min(4.5, 1.2 + d * 0.4), make: (x, y, d) => new Gullet(x, y, { hp: 30 + Math.min(30, d * 2.5) }) });
Monolith = BlobMonolith; MonolithBoss = BlobBoss;
