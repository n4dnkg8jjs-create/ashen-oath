// FEEL — the monoliths: bodies from their own sheets, tentacles, eye, maw and vomit drawn in code.
//   body:      a tall standing column of black flesh (the monoliths' shape): fat rolls stacked up it that swell in turn as it
//              breathes, a foot spreading into the floor in roots, lumps on its flanks, a heap of lumps for a crown. Rendered
//              like the demon, the bloater and the gullet (source/make_monolith2.py: sculpted, ray-marched, three flat tones and
//              a dull grey rim): idle, heave (the convulsion before it vomits), rear (as an arm rears to lash), hurt, the death
//              sag and the torn heap, in three facings (it turns to keep its eye on the knight). The sheet's JSON says where
//              the eye, the maw, the arms' roots and the boss's heads are on every frame.
//   eye:       a slit down a swollen almond of flesh in a dark socket, parting on an ember glow (the demons' hot accent):
//              it turns toward the knight, shuts to a seam to blink, is squeezed thin when hurt, opens wide when it attacks.
//   tentacles: long ropes (Limb: momentum, gravity, floor friction, links kept to length, muscles bending it joint by joint
//              stiff at the root and loose at the tip, a reach that drags the front after the tip; walls and pillars slide it
//              round). They lie in coils, uncoil and feel along the floor at the knight, gather into an S with the front raised
//              (the tell, over a mark), lash out (the S runs down them, the tip slaps the mark), lie spent and snap back.
//              Any part of one that the knight's weapon reaches can be hit; two hits cut it there. The stump sprays and pulls
//              back in, the cut length falls and writhes, and after a few seconds another pushes out. Drawn as tubes rastered
//              into one atlas a frame (TubeAtlas), each stretch put down at its own depth.
//   vomit:     no cannon shot: it convulses, then the sludge comes up in gulps, each a few big glossy gobbets that fly in an
//              arc, run together as they land, splash smaller globs on and pool into a solid puddle with a thick lip that hurts
//              and slows while it is fresh, then dries and fades.
//   the gullet: a mouth on four legs that keeps its distance, heaves and spits the sludge (drawn from its own sheet, made by
//              source/make_gullet.py the way the demon and the bloater are made).
//   the boss:  dead grey heads sunk in its body (the sheet's rows per stage); its tentacles are necks that end in heads and
//              come out of those places, leaving raw holes. Three stages (the Staged mixin): it tears open and more heads surface, it drags itself after the knight, its eye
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
  // Black, like the demons, a little darker than their hide and without their violet: a neutral near-black in three flat
  // tones (the same as the body's sheet), a dull grey rim where the light catches it. Colour is kept for what matters: the eye
  // (ember, as the demons' are), the inside of a mouth, raw cuts and holes.
  ink: [8, 7, 8],
  skin: [[18, 17, 18], [32, 30, 31], [60, 56, 55], [118, 114, 111], [150, 146, 140]],      // shade, base, lit, rim, wet glint (the wall tentacles' lips use these too)
  head: [null, [40, 39, 40], [64, 62, 62], [90, 87, 86], [116, 112, 108]],            // a head out on its neck: the dead grey of the sunken ones
  pit: [12, 8, 9], tooth: [196, 184, 150], toothS: [136, 122, 96], mouth: [40, 8, 12], gum: [112, 26, 30], glow: [255, 132, 30],
  bile: [26, 24, 24], flash: [255, 226, 206],
};
const SKIN32 = BLOBC.skin.map(P32), INK32 = P32(BLOBC.ink);
// tentacle palettes: ink, shade, mid, lit, the dots along it (the body's tones)
const TPAL = {
  arm: { ink: hexOf(BLOBC.ink), shade: '#121112', mid: '#201e1f', lit: '#3c3837', dot: '#5e5a58' },
  neck: { ink: hexOf(BLOBC.ink), shade: '#141313', mid: '#232121', lit: '#403b3a', dot: '#5e5a58' },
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

// ------------------------------------------------------------------ the body's sheet, and the skin it is painted on
// The bodies are rendered (source/make_monolith2.py) the way the demon, the bloater and the gullet are: sculpted, ray-marched,
// three flat tones and a dull rim, an outline. The sheet is read into memory once; each frame the right cell is copied into the
// skin's pixels, the eye, the maw and the boss's holes are painted on, and the skin is uploaded (never read back).
const MonoSheet = name => {
  if (MonoSheet[name]) return MonoSheet[name];
  const j = Pack.J(`enemies/${name}/${name}_sheet.json`), img = Pack.I(`enemies/${name}/${j.image}`);
  const cv = makeCanvas(img.width, img.height), c = cv.getContext('2d'); c.drawImage(img, 0, 0);
  const px = new Uint32Array(c.getImageData(0, 0, img.width, img.height).data.buffer);       // (once, when the first one is made)
  return (MonoSheet[name] = { j, W: j.frame.w, H: j.frame.h, FX: j.feet.x, FY: j.feet.y, sw: img.width, px, rows: j.rows, A: j.animations, pts: j.points });
};
class BlobSkin {
  constructor(w, h) {
    this.w = w; this.h = h; this.cv = makeCanvas(w, h); this.ctx = this.cv.getContext('2d'); this.img = this.ctx.createImageData(w, h);
    this.px = new Uint32Array(this.img.data.buffer); this.zb = new Uint8Array(w * h);
  }
  // the sheet's cell (row, col) into the pixels; zb marks the body
  load(K, row, col) {
    const w = this.w, h = this.h, px = this.px, zb = this.zb, src = K.px, sw = K.sw;
    for (let y = 0; y < h; y++) { const o = (row * h + y) * sw + col * w; px.set(src.subarray(o, o + w), y * w); }
    for (let i = 0; i < px.length; i++) zb[i] = px[i] >>> 24 ? 1 : 0;
  }
  // the hit flash, white-hot rather than a pale grey wash: the first frames the edge of the body (two pixels in from where it meets
  // the air) goes white-hot over a warm glow, then the glow cools off in two steps and the hide shows through again
  // (f: the flash's frames left, 4 for a heavy blow, 3 else)
  flush(f) {
    if (f > 0) {
      const d = this.img.data, w = this.w, h = this.h, zb = this.zb;
      const rim = f >= 3 ? [255, 250, 238, 1] : f === 2 ? [255, 192, 120, 0.75] : [255, 122, 48, 0.4], hot = f >= 3 ? [255, 168, 96, 0.26] : f === 2 ? [255, 122, 48, 0.16] : null;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!zb[i]) continue;
        const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2 || !zb[i - 1] || !zb[i + 1] || !zb[i - w] || !zb[i + w] || !zb[i - 2] || !zb[i + 2] || !zb[i - 2 * w] || !zb[i - w - 1] || !zb[i - w + 1];
        const C = edge ? rim : hot; if (!C) continue; const p = i * 4, k = C[3];
        d[p] += (C[0] - d[p]) * k; d[p + 1] += (C[1] - d[p + 1]) * k; d[p + 2] += (C[2] - d[p + 2]) * k;
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}

// The eye: a slit. Under the brow, in the dark socket of the sheet, a swollen almond of flesh with a vertical slit down it that
// parts on an ember glow, the hot accent the demons' eyes and cracks have. It follows the knight (the slit turns a little in
// the socket toward him, and the hottest of the glow is where it looks), it shuts to a seam to blink, it is squeezed thin when
// hurt, it opens wide and burns when it attacks, and in the boss's last stage it swells white-hot: the weak point.
// E: cx, cy (the socket's middle), rx, ry (the socket's size), oT, oB (how far it stands open, 0..1), lx, ly (where it looks,
// px), hot (0..1, the last stage).
const EYEC = { glow: [[90, 22, 14], [170, 52, 20], [240, 112, 28], [255, 184, 80], [255, 236, 150]], seam: [10, 8, 8] };
const EYE32 = { glow: EYEC.glow.map(P32), seam: P32(EYEC.seam) };
function paintEye(S, E) {
  const { rx, ry, cy } = E, w = S.w, px = S.px, L = SKIN32, HOT = EYE32.glow, hot = E.hot || 0;
  const cx = E.cx + clamp(E.lx * 0.3, -1.5, 1.5), aw = rx * 0.62 + hot * 1.2, ah = ry * 1.25 + hot * 1.2;
  for (let y = Math.floor(cy - ah - 1); y <= Math.ceil(cy + ah + 1); y++) for (let x = Math.floor(cx - aw - 1); x <= Math.ceil(cx + aw + 1); x++) {
    const u = (x + 0.5 - cx) / aw, v = (y + 0.5 - cy) / ah, i = y * w + x; if (!S.zb[i] || u * u + v * v > 1) continue;     // the lids: lit on the left
    px[i] = u < -0.35 && v < 0.5 ? L[2] : u > 0.45 || v > 0.62 ? L[0] : L[1];
  }
  const open = clamp((E.oT + E.oB) / 2, 0, 1), hh = ry * 1.3 + hot * 1.5, hw = 0.4 + open * rx * 0.42 + hot * 1.2, lx = E.lx * 0.35, ly = E.ly * 0.6;
  for (let y = Math.floor(cy - hh - 1); y <= Math.ceil(cy + hh + 1); y++) {
    const v = (y + 0.5 - cy) / hh; if (Math.abs(v) > 1) continue;
    const half = hw * Math.pow(Math.max(0, 1 - v * v), 0.7);
    for (let x = Math.floor(cx - hw - 2); x <= Math.ceil(cx + hw + 2); x++) {
      const i = y * w + x; if (!S.zb[i]) continue; const dx = x + 0.5 - cx;
      if (Math.abs(dx) <= Math.max(0.5, half)) {
        if (half < 0.6) { px[i] = open > 0.05 && Math.abs(v) < 0.5 ? HOT[1] : EYE32.seam; continue; }               // shut: a seam, a line of glow in it
        const d2 = Math.hypot(Math.abs(dx - lx) / (half + 0.3), (v - ly / hh) * 1.2);
        px[i] = Math.abs(dx) > half - 0.6 ? HOT[0] : d2 < 0.35 ? HOT[4] : d2 < 0.62 ? HOT[3] : d2 < 0.95 ? HOT[2] : HOT[1];
      } else if (Math.abs(dx) <= half + 1.5) px[i] = dx < 0 ? L[2] : L[0];                                              // the lips of it
    }
  }
}

// The maw: shut, it is the seam in the sheet; it gapes to pour: dark lips, yellowed teeth top and bottom, the throat, the black stuff.
const MAW32 = { pit: P32(BLOBC.pit), mouth: P32(BLOBC.mouth), gum: P32(BLOBC.gum), tooth: P32(BLOBC.tooth), toothS: P32(BLOBC.toothS), bile: P32(BLOBC.bile), bileD: P32([12, 11, 11]), lipL: P32(BLOBC.skin[2]) };
function paintMaw(S, M) {
  const w = S.w, px = S.px, C = MAW32, put = (x, y, c) => { const i = y * w + x; if (S.zb[i]) px[i] = c; };
  for (let x = Math.round(M.cx - M.w); x <= Math.round(M.cx + M.w); x++) {
    const u = (x - M.cx) / M.w, yc = M.cy + M.curve * u * u, hh = M.h * M.gape * Math.pow(Math.max(0, 1 - u * u), 0.6);
    if (hh < 0.75) continue;
    const ya = Math.round(yc - hh), yb = Math.round(yc + hh);
    for (let y = ya; y <= yb; y++) {
      let c = C.mouth;
      if (y === ya || y === yb) c = C.pit;
      else if (hh >= 2 && (y === ya + 1 || y === yb - 1) && x % 3 !== 0) c = y === ya + 1 ? C.tooth : C.toothS;
      else if (hh >= 2.6 && (y === ya + 2 || y === yb - 2) && x % 3 === 1 && Math.abs(u) < 0.6) c = C.gum;
      else if (M.bile > 0 && y > yc - 1 && Math.abs(u) < 0.6) c = (x * 3 + y) % 5 ? C.bileD : C.bile;
      put(x, y, c);
    }
    put(x, yb + 1, C.lipL);                                                        // the lower lip catches the light
  }
}
// a hole in the boss where a head has come out on its neck (or is about to): raw and wet, the skin's lip over it
const HOLE32 = [P32([30, 6, 9]), P32([66, 12, 16]), P32([104, 24, 26]), P32(BLOBC.skin[0])];
function paintHole(S, x, y, rx, ry) {
  const w = S.w, px = S.px;
  for (let oy = -Math.ceil(ry) - 1; oy <= Math.ceil(ry); oy++) for (let ox = -Math.ceil(rx); ox <= Math.ceil(rx); ox++) {
    const X = Math.round(x + ox), Y = Math.round(y + oy), i = Y * w + X; if (X < 1 || Y < 1 || X >= w - 1 || Y >= S.h - 1 || !S.zb[i]) continue;
    const q = (ox / rx) ** 2 + (oy / ry) ** 2, q2 = (ox / rx) ** 2 + ((oy + 1) / ry) ** 2;
    if (q2 <= 1 && q > 1) px[i] = HOLE32[3];                                     // the lip of skin over its top
    else if (q <= 1) px[i] = q > 0.55 ? (oy > 0 ? HOLE32[2] : HOLE32[1]) : HOLE32[0];
  }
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
// (Drawn into memory a pixel at a time and put on the screen in one piece: a long tube is thousands of overlapping discs, too
// many to stamp one by one with the canvas. Too big for the scratch, it falls back to stamping.)
const TUBE = { W: 512, H: 384 }, DISC = {}, C32 = {};
function disc(d) {                                                   // a disc's rows as [dy, x0, x1) runs, the same pixels as stamp()
  if (DISC[d]) return DISC[d];
  const r2 = d * d / 4 - 0.3, out = [];
  for (let y = 0; y < d; y++) { let x0 = -1, x1 = -1; for (let x = 0; x < d; x++) if (d <= 2 || (x + 0.5 - d / 2) ** 2 + (y + 0.5 - d / 2) ** 2 <= r2) { if (x0 < 0) x0 = x; x1 = x + 1; } if (x0 >= 0) out.push(y, x0, x1); }
  return (DISC[d] = out);
}
const col32 = h => C32[h] || (C32[h] = P32([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]));
function drawTube(c, S, a, b, pal, side, deco) {
  const r = tubeRect(S, a, b); if (!r) return;
  const w = r.x1 - r.x0, h = r.y1 - r.y0;
  if (w > TUBE.W || h > TUBE.H) return drawTubeStamps(c, S, a, b, pal, side, deco);
  if (!TUBE.buf) { TUBE.buf = new Uint32Array(TUBE.W * TUBE.H); TUBE.img = new ImageData(new Uint8ClampedArray(TUBE.buf.buffer), TUBE.W, TUBE.H); TUBE.cv = makeCanvas(TUBE.W, TUBE.H); TUBE.ctx = TUBE.cv.getContext('2d'); }
  rasterTube(TUBE.buf, TUBE.W, 0, 0, r, S, a, b, pal, side, deco);
  TUBE.ctx.putImageData(TUBE.img, 0, 0, 0, 0, w, h);
  c.drawImage(TUBE.cv, 0, 0, w, h, r.x0, r.y0, w, h);
}
function drawTubeStamps(c, S, a, b, pal, side, deco) {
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
// Every long tube on screen is rastered into one atlas once a frame and put on its canvas in one go; each piece is then
// drawn from it at its own depth (one upload a frame, not one a piece: the upload is what costs).
const TubeAtlas = {
  W: 1024, H: 768, id: '',
  stale() { return typeof Game === 'undefined' || this.id !== Game.frame + ':' + Game.time; },
  build(G) {
    this.id = G.frame + ':' + G.time; this.n = (this.n || 0) + 1;
    if (!this.buf) { this.buf = new Uint32Array(this.W * this.H); this.img = new ImageData(new Uint8ClampedArray(this.buf.buffer), this.W, this.H); this.cv = makeCanvas(this.W, this.H); this.ctx = this.cv.getContext('2d'); }
    const vx0 = Cam.fx - 48, vy0 = Cam.fy - 48, vx1 = Cam.fx + W + 48, vy1 = Cam.fy + H + 48;
    let px = 0, py = 0, rh = 0, used = 0;
    const piece = (o, k, S, a, b, pal, side, deco) => {
      const r = tubeRect(S, a, b); if (!r) return;
      if (r.x1 < vx0 || r.x0 > vx1 || r.y1 < vy0 || r.y0 > vy1) return;                // (off screen: nothing to draw)
      const w = r.x1 - r.x0, h = r.y1 - r.y0; if (w > this.W || h > this.H) return;
      if (px + w > this.W) { px = 0; py += rh + 1; rh = 0; }
      if (py + h > this.H) return;
      rasterTube(this.buf, this.W, px, py, r, S, a, b, pal, side, deco);
      (o._atl || (o._atl = []))[k] = { n: this.n, sx: px, sy: py, w, h, x: r.x0, y: r.y0 };
      px += w + 1; rh = Math.max(rh, h); used = Math.max(used, py + rh);
    };
    // (cleared as it is filled: each piece clears its own box first)
    for (const h of G.hazards) {
      if (h instanceof TentSection && h.T instanceof Limb) { const q = h.T.partSpec(h.i0, h.i1); if (q) piece(h.T, h.i0, h.T.S, q[0], q[1], q[2], h.T.side, q[3]); }
      else if (h instanceof SeveredTentacle && !h.pal) piece(h, 0, h.S, 0, h.S.m, h.head ? TPAL.neck : TPAL.arm, h.side, h.head ? DECO.neck : DECO.arm);
    }
    if (used > 0) this.ctx.putImageData(this.img, 0, 0, 0, 0, this.W, used + 1);
  },
  // draw o's piece k from the atlas if it is there (else false: draw it directly)
  draw(c, o, k) {
    if (this.stale()) this.build(Game);
    const e = o._atl && o._atl[k]; if (!e || e.n !== this.n) return false;
    c.drawImage(this.cv, e.sx, e.sy, e.w, e.h, e.x, e.y, e.w, e.h); return true;
  },
};
// the box a tube's samples a..b cover (with the tones run on past both ends, and the outline)
function tubeRect(S, a, b) {
  const m = S.m; if (b <= a || !m) return null;
  const X = S.x, Y = S.y, D = S.d, a2 = Math.max(0, a - 7), b2 = Math.min(m, b + 7);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let j = Math.min(a, a2); j < Math.max(b, b2); j++) { const d = D[j], px = Math.round(X[j] - d / 2) - 1, py = Math.round(Y[j] - d / 2) - 1; if (px < x0) x0 = px; if (py < y0) y0 = py; if (px + d + 2 > x1) x1 = px + d + 2; if (py + d + 2 > y1) y1 = py + d + 2; }
  return { x0, y0, x1, y1 };
}
// samples a..b of a tube rastered into buffer B (stride W_) with the box r's corner at (ox, oy)
function rasterTube(B, W_, ox, oy, r, S, a, b, pal, side, deco) {
  const X = S.x, Y = S.y, D = S.d, m = S.m, a2 = Math.max(0, a - 7), b2 = Math.min(m, b + 7), w = r.x1 - r.x0, h = r.y1 - r.y0, dx = ox - r.x0, dy = oy - r.y0;
  for (let y = 0; y < h; y++) B.fill(0, (oy + y) * W_ + ox, (oy + y) * W_ + ox + w);
  const put = (d, px, py, col) => { const R = disc(d); for (let k = 0; k < R.length; k += 3) { const o = (py + dy + R[k]) * W_ + dx + px; B.fill(col, o + R[k + 1], o + R[k + 2]); } };
  const ink = col32(pal.ink), shade = col32(pal.shade), mid = col32(pal.mid), lit = col32(pal.lit), dot = col32(pal.dot);
  for (let j = a; j < b; j += D[j] >= 7 ? 2 : 1) { const d = D[j]; put(d + 2, Math.round(X[j] - d / 2) - 1, Math.round(Y[j] - d / 2) - 1, ink); }
  for (let j = a2; j < b2; j += D[j] >= 7 ? 2 : 1) { const d = D[j]; put(d, Math.round(X[j] - d / 2), Math.round(Y[j] - d / 2), d <= 2 ? mid : shade); }
  for (let j = a2; j < b2; j += D[j] >= 7 ? 2 : 1) { const d = D[j]; if (d >= 3) put(d - 1, Math.round(X[j] - d / 2), Math.round(Y[j] - d / 2), mid); }
  for (let j = a2; j < b2; j++) { const d = D[j]; if (d >= 4) put(Math.max(1, (d * 0.42) | 0), Math.round(X[j] - d / 2) + 1, Math.round(Y[j] - d / 2) + 1, lit); }
  for (let j = Math.max(1, a); j < Math.min(m - 1, b); j++) {
    const d = D[j]; if (d < 4 || Math.floor(S.q[j] / deco.gap) === Math.floor(S.q[j - 1] / deco.gap)) continue;
    const tx = X[j + 1] - X[j - 1], ty = Y[j + 1] - Y[j - 1], L = Math.hypot(tx, ty) || 1, k = d * deco.off * side, px = Math.round(X[j] - ty / L * k - 0.5) - r.x0, py = Math.round(Y[j] + tx / L * k - 0.5) - r.y0;
    if (px >= 0 && py >= 0 && px < w && py < h) B[(oy + py) * W_ + ox + px] = dot;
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
  anchor() { return this.o.slotAt(this.slot); }                    // (where its root is on the body's frame: from the sheet's JSON)
  register(G) { G.enemies.push(this.end); for (let i = 0; i < this.n - 1; i += 3) addHazard(new TentSection(this, i, Math.min(i + 3, this.n - 1))); }
  get busy() { return this.state === 'rear' || this.state === 'strike' || this.state === 'wind' || this.state === 'sweep' || this.state === 'hold' || this.state === 'gnaw'; }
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
      case 'hold': {                                                    // a man in its jaws: the head held up at hz over (tx, ty)
        const dx = this.tx - A.x, dy = this.ty - A.y, e = Math.pow(s, 0.9);
        q.x = A.x + dx * e; q.y = A.y + dy * e; q.z = A.z * Math.pow(1 - s, 1.5) + this.hz * Math.pow(s, 1.2) + 12 * Math.sin(Math.PI * s); return;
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
        if (this.grabbing && this.t < this.rearT - 0.22) {                 // the grab follows him with its eyes until the last moment
          const a = A, dx = P.x - a.x, dy = (P.y - a.y) / YK, D = Math.hypot(dx, dy) || 1, kk = Math.min(1, this.groundReach(a) / D);
          this.tx = damp(this.tx, a.x + dx * kk, 5, dt); this.ty = damp(this.ty, a.y + dy * kk * YK, 5, dt);
        }
        this.pk = 'rear'; k = 12; this.dir += angDiff(this.dir, Math.atan2((this.ty - A.y) / YK, this.tx - A.x)) * Math.min(1, dt * 14);
        if (this.t >= this.rearT) { this.state = 'strike'; this.t = 0; Audio2.play('swingHeavy', this.head ? 0.8 : 1.2); }
        break;
      case 'strike': {
        this.pk = 'strike'; k = 46; fr = 0.6; const tip = N[this.n - 1];
        if (this.t > 0.05 && (Math.hypot(tip.x - this.tx, tip.y - this.ty, tip.z) < 7 || this.t > 0.17)) this.impact(G);
        break;
      }
      case 'lie': k = 0; grav = 700; if (this.t >= this.lieT) { this.state = 'idle'; this.t = 0; this.kk = 0.7; if (this.under) { this.under = false; FX.puff(this.tx, this.ty, 5, 30, null, '#5a5058'); } } break;
      case 'wind': this.pk = 'wind'; k = 9; if (this.t >= this.windT) { this.state = 'sweep'; this.t = 0; Audio2.play('swingHeavy', 0.6); } break;
      case 'sweep':
        this.pk = 'sweep'; k = 28; fr = 0.7; this.sa = this.sa0 + (this.sa1 - this.sa0) * easeInOutQuad(clamp(this.t / this.sweepT, 0, 1)); this.sweepHit(G);
        if (this.t >= this.sweepT) { this.state = 'lie'; this.t = 0; this.lieT = 0.6; }
        break;
      case 'hold': this.pk = 'hold'; k = 30; fr = 0.7; this.jaw = 1; break;
      case 'gnaw':                                                         // it worries at its own neck, then the head tears free and crawls
        this.pk = 'thrash'; k = 9; if (G.frame % 3 === 0) this.jaw = this.jaw === 3 ? 0 : 3;
        if (G.frame % 5 === 0) { const p = N[this.n - 2]; Blood.drop(p.x, p.y, Math.max(1, p.z), rr(-40, 40), rr(-30, 30), rr(30, 90), 0.3); }
        if (this.t > 0.65) { this.detachNow(G); return; }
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
    if (this.hittable()) for (let i = Math.max(2, Math.ceil(n * (this.hitFrom || 0.3))); i < n; i++) {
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
    if (this.dig) {                                                      // a burrow: it drives its head into the floor and goes under
      const o = this.dig; this.dig = null; this.state = 'lie'; this.t = 0; this.lieT = o.hold; this.under = true;
      FX.puff(x, y, 10, 50, null, '#5a5058'); Cam.shake(0.2); Audio2.play('slam', 1.2); Audio2.play('rock', 0.8);
      addHazard(new Burrow(this, x, y, o)); return;
    }
    if (this.grabbing) {                                                 // the grab: if it closes on him, it has him
      this.grabbing = false;
      if (P.alive && !P.invuln && !(P.iframes > 0) && P.state !== 'roll' && Math.hypot(P.x - x, (P.y - y) * 1.2) < 13 + P.r) {
        this.state = 'hold'; this.t = 0; this.hz = 4; this.jaw = 1; Audio2.play('latchOn'); Audio2.play('rake', 0.8); Cam.shake(0.3);
        Blood.spray(P.x, P.y, 18, a, 0.6, 10, 120); this.o.grabbed(G, this); return;
      }
      this.state = 'lie'; this.t = 0; this.lieT = 1.15; this.jaw = 0; this.jawT = 0.3;                    // missed: it lies there, open
      FX.puff(x, y, 9, 46, null, '#6a5c60'); Cam.shake(0.2); Audio2.play('slam', 1.1); return;
    }
    this.state = 'lie'; this.t = 0; this.jaw = 0; this.jawT = 0.25;
    FX.puff(x, y, this.head ? 9 : 6, 46, null, '#6a5c60'); RamFX.dust(x, y, this.head ? 12 : 8, 4, this.head ? 70 : 55); Cam.shake(this.head ? 0.26 : 0.16); Audio2.play('slam', this.head ? 1.1 : 1.5);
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
    k = clamp(k, Math.max(2, Math.ceil(this.n * (this.cutFrom || 0.25))), Math.max(2, Math.floor(this.n * (this.cutTo || 0.58)))); const p = this.nodes[k];
    addHazard(new SeveredTentacle(this, k, away));
    this.n = k + 1; this.nodes.length = k + 1; this.state = 'stump'; this.t = 0; this.end.dead = true;
    Blood.spray(p.x, p.y, p.z + 2, away, 0.6, 30, 210); Blood.spray(p.x, p.y, p.z + 2, cut, 0.3, 10, 240, { vzMin: 40, vzMax: 110 }); Blood.mistPuff(p.x, p.y, p.z + 2, away, 6);
    for (let j = 0; j < 2; j++) Gore.chunk(p.x, p.y, p.z + 2, away + rr(-0.8, 0.8), rr(50, 130), { bleed: 0.8 });
    Audio2.play('gore', 1.3); this.o.onCut(G, this);
  }
  // its head worries itself free of the neck (a few frames of tell), drops off and crawls at him; the neck is left a stump
  detach(G) { this.state = 'gnaw'; this.t = 0; Audio2.play('growl', 1.6); }
  detachNow(G) {
    const N = this.nodes, tip = N[this.n - 1], P = G.player, a = Math.atan2(P.y - tip.y, P.x - tip.x);
    const e = new HeadCrawler(tip.x, tip.y, { hp: 16, speed: 60 }); e.z = Math.max(2, tip.z); e.vz = 90; e.vx = Math.cos(a) * 70; e.vy = Math.sin(a) * 50; e.cd = 0.6; G.enemies.push(e);
    Blood.spray(tip.x, tip.y, tip.z, a + Math.PI, 0.8, 18, 160); Blood.mistPuff(tip.x, tip.y, tip.z, a, 3); Audio2.play('gore', 1.4); Audio2.play('splat', 1.2);
    this.n = this.n - 1; this.nodes.length = this.n; this.state = 'stump'; this.t = 0; this.end.dead = true;
    Blob.prototype.onCut.call(this.o, G, this); this.o.regrow.push({ t: 3.2 });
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
    else if (this.under) return;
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
      if (this.grabbing) for (let j = 0; j < 4; j++) {                    // the grab's mark: four hooks closing in round the ring
        const a = j / 4 * TAU + Math.PI / 4, r1 = R + 4 + 6 * (1 - k), cx = Math.cos(a), sy = Math.sin(a);
        for (let m = 0; m < 4; m++) c.fillRect(Math.round(x + cx * (r1 - m)), Math.round(y + sy * (r1 - m) * 0.6), 1, 1);
        c.fillRect(Math.round(x + cx * r1 - sy * 2), Math.round(y + (sy * r1 + cx * 2) * 0.6), 1, 1); c.fillRect(Math.round(x + cx * r1 + sy * 2), Math.round(y + (sy * r1 - cx * 2) * 0.6), 1, 1);
      }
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

// ------------------------------------------------------------------ a long limb (the monoliths' arms, the boss's necks)
// A rope simulated as one: each step every node keeps its momentum (damped hard where it drags on the floor, lightly in the
// air), falls, and is kept a link's length from the one before it, the root pinned in the body. Its muscles work joint by
// joint, root to tip: each link is pulled toward the heading of the link before it, turned by the bend its state asks for
// at that point (stiff at the root, loose toward the tip, so a movement runs down it as a wave and the tip lags and whips).
// A reach pulls the tip at a point and drags the front after it (a pass from the tip back, then the lengths kept from the
// root). Walls and pillars push it back: it slides round them. At rest it lies in coils; with the knight near it uncoils and
// feels along the floor toward him, the tip lifting and sweeping; to lash it gathers into an S with its front raised and
// drawn back (the tell, with the mark), then the S runs out down its length, straightening from the root, and the tip slaps
// down on the mark (only that does harm). Spent, it lies slack (cut it then, anywhere along it) and snaps back into its coils.
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
class Limb extends Tentacle {
  constructor(o, slot, cfg) {
    super(o, slot, cfg);
    this.coil = 1; this.gath = 0; this.front = 0; this.curlS = (slot.i === 2 || (slot.face !== undefined && (slot.face & 1))) ? -this.side : this.side;
    this.wph = bv(0, TAU); this.feel = bv(0, TAU); this.arc = bv(0.4, 2.2); this.tight = bv(18, 30); this.hitFrom = 0.1; this.cutFrom = 0.12; this.cutTo = 0.86; this.mode = 'rest'; this.K = 8; this.tipK = 0.3;
    this.dia = f => Math.max(1, Math.round(lerp(cfg.d0, cfg.d1, Math.pow(clamp(f, 0, 1), 1.2))));
    this.mz = []; for (let i = 0; i < this.n0; i++) this.mz.push(this.dia(i / (this.n0 - 1)) * 0.45);
    this.goal = { x: 0, y: 0, z: 0 }; this.gw = 0; this.back = 0; this.cracked = false;
  }
  register(G) { G.enemies.push(this.end); for (let i = 0; i < this.n - 1; i += 4) addHazard(new TentSection(this, i, Math.min(i + 4, this.n - 1))); }
  lash(tx, ty, o) { super.lash(tx, ty, o); this.gath = Math.max(this.gath, 0.05); this.cracked = false; }
  sweep(a0, a1, R, o) { super.sweep(a0, a1, R, o); this.sg = Math.sign(a1 - a0) || 1; }
  // lying: a long easy arc out from the body, the last third wound into a loose coil; uncoiled (feeling for him) a serpentine
  // wave runs down it from the root
  restBend(s) {
    const T = this.clock, ph = this.wph, c = this.coil;
    const curl = this.curlS * (this.arc + this.tight * c * Math.pow(sstep(0.5, 1, s), 1.2));
    const wave = (0.9 + 2.6 * (1 - c)) * Math.sin(TAU * 0.32 * T - TAU * 1.1 * s + ph) * (0.3 + 0.7 * s);
    return curl + wave + 1.2 * c * Math.sin(T * 0.7 + ph) * sstep(0.4, 1, s);
  }
  // the bend wanted at s (0 root .. 1 tip), in radians over the whole length
  bendAt(s) {
    const T = this.clock, ph = this.wph;
    const gather = g => g * (13 * Math.sin(TAU * 1.05 * s + 0.5) * (1 - 0.25 * s) - this.curlS * 9 * sstep(0.7, 1, s) + 1.6 * Math.sin(T * 44 + s * 9) * s);    // the S it gathers into, trembling
    switch (this.mode) {
      case 'rest': return this.restBend(s);
      case 'gather': return this.restBend(s) * (1 - this.gath) + gather(this.gath);
      case 'lash': {
        const f = this.front, w = sstep(f - 0.22, f, s), bump = 7 * Math.sin(Math.PI * clamp((s - f + 0.3) / 0.3, 0, 1)) * (1 - f * 0.5);
        return w * gather(1) + (1 - w) * bump * this.curlS;
      }
      case 'wind': return this.sg * -7 * Math.sin(Math.PI * s) * this.gath + 1.2 * Math.sin(T * 40 + s * 8) * s * this.gath;
      case 'sweep': return this.sg * -3.2 * s;
      case 'thrash': return 11 * Math.sin(T * 14 + ph - s * 7) + 4 * Math.sin(T * 23 - s * 13);
      default: return 0;
    }
  }
  // the height wanted at s: down out of the body onto the floor, then along it; what each state lifts
  zAt(s, A, i) {
    const sr = clamp(A.z * 1.5 / this.len, 0.06, 0.32), base = this.mz[i], root = s < sr ? A.z * (1 - s / sr) ** 2 : 0, T = this.clock;
    switch (this.mode) {
      case 'rest': {
        let z = base + root;
        if (this.head) z += (17 + 4 * Math.sin(T * 1.1 + this.ph)) * sstep(0.8, 1, s);                         // a head held up off the floor, looking
        else z += (1 - this.coil) * (3 + 3 * Math.sin(T * 2.3 + this.feel)) * sstep(0.86, 1, s);           // the tip lifted a little, feeling
        return z;
      }
      case 'gather': case 'lash': {
        const H = (this.head ? 40 : 24) * (this.mode === 'lash' ? 1 : this.gath), up = H * sstep(0.48, 0.92, s) - H * 0.25 * sstep(0.92, 1, s);
        if (this.mode === 'lash' && s < this.front) return base + root * (1 - this.front) + 5 * Math.sin(Math.PI * s) * (1 - this.front);
        return base + root + up;
      }
      case 'wind': return base + root + 12 * this.gath * sstep(0.5, 1, s);
      case 'sweep': return base + root * 0.6 + 2;
      case 'hold': return base + root * 0.5 + lerp(0, this.hz, sstep(0.4, 1, s)) + 10 * Math.sin(Math.PI * s);
      case 'thrash': return base + root + 7 * Math.abs(Math.sin(T * 9 + this.ph)) * s;
      default: return base;
    }
  }
  update(dt, G) {
    if (this.gone) return;
    this.t += dt; this.clock += dt; this.flashT -= dt;
    const P = G.player, A = this.anchor(), aim = Math.atan2((P.y - A.y) / YK, P.x - A.x), D = Math.hypot(P.x - A.x, (P.y - A.y) / YK), reach = this.groundReach(A);
    let grav = 320, fg = 0.72; this.mode = 'rest'; this.K = 8; this.tipK = 0.3; this.gw = 0; this.back = 0; this.hold_ = 0.7;
    if (!this.settled && this.ext >= 1 && this.state === 'idle') { this.settled = true; for (let k = 0; k < 150; k++) { this.clock += DT; this.solve(DT, A, G, 320, 0.72); } }
    const toward = (a, rate) => { this.dir += angDiff(this.dir, a) * Math.min(1, dt * rate); };
    switch (this.state) {
      case 'wake': this.coil = 1; if (this.t >= this.wake) { this.state = 'emerge'; this.t = 0; this.burst(G, A); } break;
      case 'emerge': this.ext = Math.min(1, this.ext + dt / 0.85); this.K = 12; this.coil = damp(this.coil, 0.5, 2, dt); toward(this.slot.out, 3); if (this.ext >= 1) { this.state = 'idle'; this.t = 0; } break;
      case 'idle': case 'flinch': {
        const near = P.alive && D < reach + 70 && !this.o.dummy;
        this.coil = damp(this.coil, near ? 0.08 : 0.72 + 0.28 * Math.sin(this.clock * 0.37 + this.ph), near ? 2.6 : 0.9, dt); this.gath = damp(this.gath, 0, 6, dt);
        toward(near ? this.slot.out + clamp(angDiff(this.slot.out, aim), -1.3, 1.3) : this.slot.out + 0.4 * Math.sin(this.clock * 0.27 + this.ph), 1.6);
        this.K = this.state === 'flinch' ? 3 : 9;
        if (near) {                                                         // it feels its way along the floor at him, stopping short
          const R = clamp(D - (this.head ? 30 : 22), reach * 0.3, reach * 0.94), la = this.dir + 0.24 * Math.sin(this.clock * 1.3 + this.feel);
          this.goal.x = A.x + Math.cos(la) * R; this.goal.y = A.y + Math.sin(la) * R * YK; this.goal.z = this.head ? 18 : this.mz[this.n0 - 1] + 3;
          this.gw = 0.1 * (1 - this.coil); this.back = 0.35;
        }
        if (this.state === 'flinch' && this.t > 0.3) this.state = 'idle';
        break;
      }
      case 'rear':
        if (this.grabbing && this.t < this.rearT - 0.22) {                 // the grab follows him until the last moment
          const dx = P.x - A.x, dy = (P.y - A.y) / YK, d = Math.hypot(dx, dy) || 1, kk = Math.min(1, reach / d);
          this.tx = damp(this.tx, A.x + dx * kk, 5, dt); this.ty = damp(this.ty, A.y + dy * kk * YK, 5, dt);
        }
        this.mode = 'gather'; this.K = 15; this.tipK = 0.45; this.gath = Math.min(1, this.gath + dt / (this.rearT * 0.55)); this.coil = damp(this.coil, 0, 6, dt);
        toward(Math.atan2((this.ty - A.y) / YK, this.tx - A.x), 12);
        if (this.t >= this.rearT) { this.state = 'strike'; this.t = 0; this.front = 0; Audio2.play('swingHeavy', this.head ? 0.8 : 1.2); }
        break;
      case 'strike': {
        const Ts = this.head ? 0.27 : 0.23, u = this.t / Ts, tip = this.nodes[this.n - 1];
        this.mode = 'lash'; this.K = 30; this.tipK = 0.6; this.front = Math.min(1.25, u * 1.2); fg = 0.8; this.hold_ = 0.45;
        toward(Math.atan2((this.ty - A.y) / YK, this.tx - A.x), 20);
        this.goal.x = this.tx; this.goal.y = this.ty; this.goal.z = this.mz[this.n0 - 1]; this.gw = u > 0.72 ? 0.9 : 0.25 * u * u; this.back = clamp(u * 1.3, 0, 1);
        if (!this.cracked && u > 0.78) { this.cracked = true; Audio2.play('whipCrack', this.head ? 0.7 : 0.95); }
        if (u >= 1 || (u > 0.6 && Math.hypot(tip.x - this.tx, tip.y - this.ty, tip.z) < 6)) this.impact(G);
        break;
      }
      case 'lie':
        this.K = 0; grav = 700; fg = 0.55; this.gath = 0; this.coil = 0;
        if (this.t >= this.lieT) { this.state = 'recoil'; this.t = 0; if (this.under) { this.under = false; FX.puff(this.tx, this.ty, 5, 30, null, '#5a5058'); } }
        break;
      case 'recoil':                                                         // it snaps back into its coils
        this.K = 24; this.tipK = 0.5; this.coil = Math.min(1, this.coil + dt / 0.16);
        if (this.t > 0.36) { this.state = 'idle'; this.t = 0; }
        break;
      case 'wind': this.mode = 'wind'; this.K = 12; this.gath = Math.min(1, this.gath + dt / (this.windT * 0.6)); toward(this.sa0 - this.sg * 0.3, 8); if (this.t >= this.windT) { this.state = 'sweep'; this.t = 0; Audio2.play('swingHeavy', 0.6); } break;
      case 'sweep': {
        this.mode = 'sweep'; this.K = 26; this.tipK = 0.6; fg = 0.85;
        this.sa = this.sa0 + (this.sa1 - this.sa0) * easeInOutQuad(clamp(this.t / this.sweepT, 0, 1)); this.dir = this.sa - this.sg * 0.15;
        this.goal.x = A.x + Math.cos(this.sa) * this.sR; this.goal.y = A.y + Math.sin(this.sa) * this.sR * YK; this.goal.z = this.mz[this.n0 - 1] + 2; this.gw = 0.5; this.back = 0.8;
        this.sweepHit(G);
        if (this.t >= this.sweepT) { this.state = 'lie'; this.t = 0; this.lieT = 0.6; this.gath = 0; }
        break;
      }
      case 'hold': this.mode = 'hold'; this.K = 22; this.goal.x = this.tx; this.goal.y = this.ty; this.goal.z = this.hz; this.gw = 1; this.back = 1; this.jaw = 1; break;
      case 'gnaw':
        this.mode = 'thrash'; this.K = 12; if (G.frame % 3 === 0) this.jaw = this.jaw === 3 ? 0 : 3;
        if (G.frame % 5 === 0) { const p = this.nodes[this.n - 2]; Blood.drop(p.x, p.y, p.z, rr(-40, 40), rr(-30, 30), rr(30, 90), 0.3); }
        if (this.t > 0.65) { this.detachNow(G); return; }
        break;
      case 'stump': this.mode = 'thrash'; this.K = 9; this.spurt(dt, 1 - this.t / 1.5); if (this.t > 0.95) { this.state = 'retract'; this.t = 0; } break;
      case 'retract': this.ext -= dt / 0.5; this.K = 9; this.spurt(dt, 0.4); if (this.ext <= 0.06) { this.gone = true; this.state = 'gone'; this.end.dead = true; this.o.onGone(G, this); return; } break;
    }
    this.solve(dt, A, G, grav, fg);
    this.headTick(dt, G);
    this.place(G);
  }
  solve(dt, A, G, grav, fg) {
    const N = this.nodes, n = this.n, seg = this.seg * this.ext, ds = 1 / (this.n0 - 1), vs = dt / this.ldt, gd = Math.pow(fg, dt * 60), ad = Math.pow(0.95, dt * 60), g2 = grav * dt * dt; this.ldt = dt;
    const r0 = N[0]; r0.x = r0.px = A.x; r0.y = r0.py = A.y; r0.z = r0.pz = A.z;
    for (let i = 1; i < n; i++) {                                             // momentum: dragging on the floor, or swinging free
      const p = N[i], d = p.z <= this.mz[i] + 0.8 ? gd : ad, vx = (p.x - p.px) * d * vs, vy = (p.y - p.py) * d * vs, vz = (p.z - p.pz) * ad * vs - g2;
      p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy; p.z += vz;
    }
    if (this.K > 0) {                                                         // the muscles, joint by joint from the root
      const zk = 1 - Math.exp(-this.K * 1.3 * dt); let cum = this.dir;
      for (let i = 1; i < n; i++) {
        const p = N[i], q = N[i - 1], s = i * ds, b = this.bendAt(s) * ds;
        cum += b; let th = cum;
        if (i >= 2) { const r = N[i - 2], ex = q.x - r.x, ey = (q.y - r.y) / YK; if (ex * ex + ey * ey > 0.01) th = Math.atan2(ey, ex) + b + angDiff(Math.atan2(ey, ex) + b, cum) * this.hold_; }
        const a = 1 - Math.exp(-this.K * lerp(1, this.tipK, s) * dt);
        p.x += (q.x + Math.cos(th) * seg - p.x) * a; p.y += (q.y + Math.sin(th) * seg * YK - p.y) * a; p.z += (this.zAt(s, A, i) - p.z) * zk;
      }
    }
    if (this.gw > 0) {                                                        // the reach: the tip pulled at a point, the front dragged after it
      const tp = N[n - 1], g = this.goal, w = this.gw;
      tp.x += (g.x - tp.x) * w; tp.y += (g.y - tp.y) * w; tp.z += (g.z - tp.z) * w;
      if (this.back > 0) for (let i = n - 2; i >= 1; i--) {
        const a = N[i], b = N[i + 1], dx = a.x - b.x, dy = (a.y - b.y) / YK, dz = a.z - b.z, d = Math.hypot(dx, dy, dz) || 1, f = seg / d, w2 = this.back * Math.pow(i / (n - 1), 0.8);
        a.x += (b.x + dx * f - a.x) * w2; a.y += (b.y + dy * f * YK - a.y) * w2; a.z += (b.z + dz * f - a.z) * w2;
      }
    }
    for (let i = 1; i < n; i++) {                                             // every link its length, from the root out
      const a = N[i - 1], p = N[i], dx = p.x - a.x, dy = (p.y - a.y) / YK, dz = p.z - a.z, d = Math.hypot(dx, dy, dz);
      if (d > 0.001) { const f = seg / d; p.x = a.x + dx * f; p.y = a.y + (p.y - a.y) * f; p.z = a.z + dz * f; }
    }
    const Ar = G.arena;
    for (let i = 1; i < n; i++) {                                             // the floor, and what stands on it: it slides round
      const p = N[i], mz = this.mz[i];
      if (p.z < mz) { p.z = mz; if (p.pz < mz) p.pz = mz; }
      if (Ar.solid(p.x, p.y)) { if (!Ar.solid(p.x, p.py)) p.y = p.py; else if (!Ar.solid(p.px, p.y)) p.x = p.px; else { p.x = p.px; p.y = p.py; } }
    }
  }
  hittable() { return this.state !== 'wake' && this.state !== 'stump' && this.state !== 'retract' && this.ext > 0.6; }
  exposed() { return this.state === 'lie' || this.state === 'recoil'; }
  // what stretch of its samples nodes i0..i1 are, and in what tones
  partSpec(i0, i1) {
    const S = this.S; if (!S.m || this.state === 'wake' || i0 >= this.n - 1) return null;
    const last = i1 >= this.n - 1; return [S.seg[i0], last ? S.m : S.seg[i1], this.flashT > 0 ? TPAL.flash : this.head ? TPAL.neck : TPAL.arm, this.head ? DECO.neck : DECO.arm];
  }
  drawPart(c, i0, i1) {
    const q = this.partSpec(i0, i1); if (!q) return;
    if (!TubeAtlas.draw(c, this, i0)) drawTube(c, this.S, q[0], q[1], q[2], this.side, q[3]);
    if (i1 < this.n - 1) return;
    const S = this.S, x = S.x[S.m - 1], y = S.y[S.m - 1];
    if (this.state === 'stump' || this.state === 'retract') drawCut(c, x, y, S.d[S.m - 1]);
    else if (this.under) return;
    else if (this.head) { const h = headCanvas(5.5, this.face, this.jaw, true, this.flashT > 0); c.drawImage(h, Math.round(x) - h.cx, Math.round(y) - h.cy); }
  }
  hit(G, A, cut, away) {
    const r = super.hit(G, A, cut, away);
    if (!r && this.state === 'recoil') { this.state = 'lie'; this.t = 0; this.lieT = 0.35; }           // (struck as it snaps back: it drops again for a moment)
    return r;
  }
}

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
    if (this.pal || !TubeAtlas.draw(c, this, 0)) drawTube(c, S, 0, S.m, this.pal || (this.head ? TPAL.neck : TPAL.arm), this.side, this.deco || (this.head ? DECO.neck : DECO.arm));
    drawCut(c, S.x[0], S.y[0], S.d[0]);
    if (this.tip) this.tip(c, this, S.x[S.m - 1], S.y[S.m - 1]);
    if (this.head) { const h = headCanvas(5.5, this.face, this.jaw, this.t < 1.6, false); c.drawImage(h, Math.round(S.x[S.m - 1]) - h.cx, Math.round(S.y[S.m - 1]) - h.cy); }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ the boss's neck under the floor
// A neck driven into the floor: a bulge of heaved flagstones runs under the floor at the knight (a little slower than he runs,
// so he can stay ahead of it a while, but it keeps coming), stops under him, its cracks glow (the tell), and the head bursts up
// out of the floor and snaps there for a moment. Cut the neck where it went in and the bulge sinks back.
const FLAG = { ink: '#120e16', d: '#2c2630', m: '#433b48', l: '#6a6070', hi: '#8a7e8c' };
class Burrow {
  constructor(T, x, y, o) {
    this.T = T; this.x = x; this.y = y; this.hx = x; this.hy = y; this.lx = x; this.ly = y; this.t = 0; this.state = 'run';
    this.v = o.v || 100; this.dur = o.dur || 1.7; this.tellT = o.tell || 0.5; this.dmg = o.dmg || 18;
    this.trail = []; this.S = { x: [], y: [], d: [], q: [], seg: [], m: 0 }; this.jaw = 3; this.face = 0; this.jawT = 0;
    this.dia = f => Math.max(1, Math.round(lerp(9, 5, f)));
    addHazard({ ground: true, update: () => this.state !== 'gone', draw: c => this.drawUnder(c) });
  }
  update(dt, G) {
    this.t += dt; const P = G.player, T = this.T, cut = T.gone || T.state === 'stump' || T.state === 'retract' || !T.under;
    if (cut && (this.state === 'run' || this.state === 'tell')) { this.state = 'fizzle'; this.t = 0; Audio2.play('rock', 1.2); }
    for (const q of this.trail) q.t += dt;
    if (this.trail.length && this.trail[0].t > 2.4) this.trail.shift();
    switch (this.state) {
      case 'run': {
        const dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy / YK);
        if (d > 3) { const m = Math.min(d, this.v * dt), nx = this.x + dx / d * m, ny = this.y + dy / d * m; if (!G.arena.solid(nx, ny)) { this.x = nx; this.y = ny; } }
        if (Math.hypot(this.x - this.lx, this.y - this.ly) > 3) { this.trail.push({ x: this.x, y: this.y, t: 0, a: Math.atan2(this.y - this.ly, this.x - this.lx), j: (BV() * 4) | 0 }); this.lx = this.x; this.ly = this.y; }
        if (G.frame % 4 === 0) FX.puff(this.x + rr(-6, 6), this.y + rr(-2, 2), 1, 18, null, '#5a5058');
        if (G.frame % 16 === 0) Audio2.play('grind', 1.3);
        if (d < 5 || this.t > this.dur) { this.state = 'tell'; this.t = 0; Audio2.play('growl', 0.9); Cam.shake(0.12); }
        break;
      }
      case 'tell': if (G.frame % 3 === 0) FX.puff(this.x + rr(-8, 8), this.y + rr(-2, 3), 1, 12, -Math.PI / 2, '#5a5058'); if (this.t > this.tellT) { this.state = 'up'; this.t = 0; this.burst(G); } break;
      case 'up':
        this.jawT -= dt; if (this.jawT <= 0) { this.jawT = bv(0.07, 0.16); this.jaw = this.jaw === 3 ? 1 : 3; }
        this.face = Math.abs(P.x - this.x) > 8 ? Math.sign(P.x - this.x) : P.y > this.y ? 0 : 2;
        if (this.t > 0.85) { this.state = 'sink'; this.t = 0; }
        break;
      case 'sink': if (this.t > 0.3) { this.state = 'gone'; if (T.state === 'lie' && T.under) T.lieT = Math.min(T.lieT, T.t + 0.3); return false; } break;
      case 'fizzle': if (this.t > 0.5) { this.state = 'gone'; return false; } break;
    }
    return true;
  }
  burst(G) {
    const P = G.player, x = this.x, y = this.y;
    if (P.alive && Math.hypot(P.x - x, (P.y - y) / 0.7) < 14 + P.r && P.hurt(G, this.dmg, Math.atan2(P.y - y, P.x - x) || -Math.PI / 2)) { P.vz = 0; Blood.spray(P.x, P.y, 12, -Math.PI / 2, 0.8, 10, 140); }
    FX.puff(x, y, 14, 70, null, '#5a5058'); FX.ring(x, y, 3, 28, 0.3, '#c8b89a'); for (let k = 0; k < 10; k++) FX.spark(x + rr(-6, 6), y - 2, -Math.PI / 2 + rr(-1.2, 1.2), 1, rr(90, 200), '#8a7e74');
    Cam.shake(0.4); Audio2.play('stoneLand'); Audio2.play('growl', 1.25); Light.flash(x, y - 10, 50, '255,140,60', 0.15);
  }
  // the bulge running under the floor, the cracks of its tell glowing; or the head up out of the floor
  draw(c) {
    const x = Math.round(this.x), y = Math.round(this.y), R = (col, a, b, w, h) => { c.fillStyle = col; c.fillRect(x + a, y + b, w, h); };
    if (this.state === 'run' || this.state === 'tell' || this.state === 'fizzle') {
      const tell = this.state === 'tell', f = this.state === 'fizzle' ? 1 - this.t / 0.5 : 1, sh = tell ? (Game.frame % 2 ? 1 : 0) : 0;
      const rx = Math.round((tell ? 10 : 8) * f), lift = Math.round((tell ? 4 : 3) * f + Math.sin(this.t * 22) * 0.6), ry = 3; if (rx < 2) return;
      for (let j = -ry; j <= ry; j++) { const hw = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.6)) ** 2)); R(FLAG.ink, -hw - 1 + sh, j - lift, hw * 2 + 3, 1); }
      for (let j = -ry; j <= ry; j++) { const hw = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.6)) ** 2)) - 1; if (hw < 0) continue; R(j < 0 ? FLAG.m : FLAG.d, -hw + sh, j - lift, hw * 2 + 1, 1); }
      R(FLAG.l, -rx + 2 + sh, -ry - lift + 1, Math.max(1, rx - 2), 1); R(FLAG.hi, -rx + 2 + sh, -ry - lift + 1, 2, 1);
      R(FLAG.ink, -rx, 1 - lift + ry, rx * 2 + 1, lift);                                                     // the raised edge's dark side
      const hot = tell && Game.frame % 6 < 4, cc = hot ? (this.t > this.tellT * 0.6 ? '#ffe2a0' : '#ff8a30') : FLAG.ink;
      R(cc, -1 + sh, -lift - 1, 3, 1); R(cc, 0 + sh, -lift - 2, 1, 3); R(cc, -4 + sh, -lift, 2, 1); R(cc, 3 + sh, -lift - 1, 2, 1);   // the cracks across its top
      if (tell) { R(cc, -7 + sh, -lift + 1, 2, 1); R(cc, 6 + sh, -lift, 2, 1); }
      return;
    }
    const k = this.state === 'up' ? easeOutCubic(clamp(this.t / 0.12, 0, 1)) : 1 - clamp(this.t / 0.3, 0, 1), H = 32 * k, wob = Math.sin(this.t * 9) * 2.5;
    if (H < 2) return;
    const N = [{ x: this.x, y: this.y, z: 0 }, { x: this.x + wob * 0.3, y: this.y, z: H * 0.35 }, { x: this.x + wob * 0.8, y: this.y, z: H * 0.7 }, { x: this.x + wob, y: this.y, z: H }];
    tubeSamples(N, 4, this.dia, 0, 1, H, this.S); drawTube(c, this.S, 0, this.S.m, TPAL.neck, 1, DECO.neck);
    const h = headCanvas(5.5, this.face, this.jaw, true, false); c.drawImage(h, Math.round(this.x + wob) - h.cx, Math.round(this.y - H) - h.cy);
    for (const [a, b] of [[-9, 0], [-6, 2], [5, 1], [8, -1], [-2, 3], [2, -2]]) { R(FLAG.ink, a - 1, b - 1, 4, 3); R(FLAG.m, a, b - 1, 2, 1); R(FLAG.d, a, b, 2, 1); }   // flagstones thrown up round it
  }
  // its furrow, the hole the neck went into, and (the tell) the ring where it will come up
  drawUnder(c) {
    for (const q of this.trail) {
      const f = 1 - q.t / 2.4; c.globalAlpha = Math.min(1, f * 1.5); const x = Math.round(q.x), y = Math.round(q.y), px = -Math.sin(q.a), py = Math.cos(q.a);
      c.fillStyle = FLAG.ink; c.fillRect(x, y, 1, 1); c.fillRect(Math.round(x + px * (q.j - 1.5)), Math.round(y + py * (q.j - 1.5) * 0.6), 1, 1);
      c.fillStyle = FLAG.d; c.fillRect(Math.round(x + px * 3), Math.round(y + py * 2), 1, 1); c.fillRect(Math.round(x - px * 3), Math.round(y - py * 2), 1, 1);
    }
    c.globalAlpha = 1;
    const hx = Math.round(this.hx), hy = Math.round(this.hy);                        // the hole: a ragged dark mouth in the floor, a lip of broken stone
    c.fillStyle = FLAG.ink; c.fillRect(hx - 6, hy - 2, 13, 5); c.fillRect(hx - 4, hy - 3, 9, 7);
    c.fillStyle = '#050304'; c.fillRect(hx - 5, hy - 1, 11, 3); c.fillRect(hx - 3, hy - 2, 7, 5);
    c.fillStyle = FLAG.l; c.fillRect(hx - 4, hy - 3, 3, 1); c.fillRect(hx - 6, hy - 1, 1, 2); c.fillStyle = FLAG.m; c.fillRect(hx + 2, hy + 3, 3, 1);
    if (this.state === 'tell') {
      const k = clamp(this.t / this.tellT, 0, 1), R = lerp(26, 15, easeOutQuad(k)), n = Math.ceil(R * 5), x = Math.round(this.x), y = Math.round(this.y);
      c.fillStyle = k > 0.6 ? (Game.frame % 6 < 3 ? '#ffe2b0' : '#e8703a') : '#c0482a';
      for (let j = 0; j < n; j++) { if (k < 0.4 && j % 2) continue; const a = j / n * TAU; c.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * 0.7), 1, 1); }
    }
  }
}

// ------------------------------------------------------------------ the flood
// It brings up a torrent and the black stuff comes across the floor as a wave: a low wall of it the width of the chamber, rolling
// away from the boss toward the way in, with gaps in it (where it parts round a seam in the floor). Step into a gap, or roll
// through it (the roll's safe frames carry him through), or be hit, thrown along and slowed.
class FloodWave {
  constructor(G, o) {
    this.A = G.arena; this.yy = this.y0 = o.y; this.v = o.v; this.end = o.end; this.xa = o.xa; this.xb = o.xb; this.gaps = o.gaps; this.dmg = o.dmg; this.hit = false; this.t = 0; this.drops = []; this.k = 0; this.spans = {}; this.after = 0;
    this.ox = Math.floor(this.xa) - 6; this.W = Math.ceil(this.xb - this.xa) + 12; this.H = 64;          // (the wall is rastered into this box every frame, put once)
    addHazard({ ground: true, update: (dt) => { if (this.done) this.after += dt; return this.after < 2.4; }, draw: c => this.drawBack(c) });
  }
  get y() { return this.yy + 2; }
  // how far x is from a gap: 0 inside one, rising to 1 over 7 px (the wave's ends are rounded)
  gapK(x) { let k = 1; for (const g of this.gaps) k = Math.min(k, clamp((Math.abs(x - g.x) - g.w / 2) / 7, 0, 1)); return k; }
  // the open floor along row y, as runs [x0, x1) (walls and pillars cut it)
  row(y) {
    y = Math.round(y); if (this.spans[y]) return this.spans[y];
    const out = []; let s = -1;
    for (let x = Math.floor(this.xa); x <= Math.ceil(this.xb); x++) { const o = x < this.xb && !this.A.solid(x, y); if (o && s < 0) s = x; else if (!o && s >= 0) { out.push([s, x]); s = -1; } }
    return (this.spans[y] = out);
  }
  update(dt, G) {
    this.t += dt; const P = G.player; if (!this.done) this.yy += this.v * dt;
    this.k = clamp(this.t / 0.3, 0, 1) * clamp((this.end - this.yy) / 30, 0, 1);
    if (!this.hit && P.alive && this.k > 0.4 && Math.abs(P.y - this.yy) < 6 && P.z < 10 && P.x > this.xa && P.x < this.xb && this.gapK(P.x) > 0.35 && P.hurt(G, this.dmg, Math.PI / 2)) {
      this.hit = true; P.vy += 90; P.slow = 0.8; Audio2.play('splat', 0.8);
      for (let j = 0; j < 10; j++) Bile.drop(P.x, P.y, 10, rr(-50, 50), rr(10, 60), rr(40, 110), 0.3, 1, true);
    }
    if (this.k > 0.3 && !this.done) {
      // globs break off the curling crest and are thrown on ahead; where it meets a wall or a pillar it rides up and splashes
      for (let j = 0; j < 2; j++) { const x = rr(this.xa, this.xb); if (this.gapK(x) > 0.8 && !this.A.solid(x, this.yy)) this.drops.push({ x, y: this.yy, z: 12 + rr(0, 6), vx: rr(-12, 12), vy: this.v * rr(0.7, 1.4), vz: rr(20, 70), s: BV() < 0.35 ? 3 : 2 }); }
      for (const [x0, x1] of this.row(this.yy)) for (const [wx, sd] of [[x0, 1], [x1 - 1, -1]]) {
        if (wx <= this.xa + 2 && sd > 0 || wx >= this.xb - 3 && sd < 0) continue;
        if (this.gapK(wx) > 0.6 && rnd() < dt * 22) this.drops.push({ x: wx + sd * 2, y: this.yy - 1, z: 16 + rr(0, 8), vx: sd * rr(10, 40), vy: rr(-10, 30), vz: rr(70, 140), s: BV() < 0.5 ? 3 : 2, wall: true });
      }
    }
    for (const d of this.drops) { d.vz -= 400 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.z <= 0 && !d.splat) { d.splat = 0.4; } }
    for (const d of this.drops) if (d.splat) d.splat -= dt;
    this.drops = this.drops.filter(d => !d.splat || d.splat > 0);
    if (G.frame % 12 === 0 && !this.done) Audio2.play('vomit', 0.7);
    if (!this.done && this.yy > this.end + 4) this.done = true;
    return !this.done || this.drops.length > 0;
  }
  // the column heights of the wall: lumps rolling along it, lower and rounded at a gap's edges, riding up where it meets stone
  heights(Y) {
    const out = [], t = this.t, sp = this.row(Y);
    for (const [x0, x1] of sp) for (let x = x0; x < x1; x++) {
      const gk = this.gapK(x); if (gk <= 0) continue;
      const wall = (x0 > this.xa + 2 ? Math.max(0, 1 - (x - x0) / 6) : 0) + (x1 < this.xb - 2 ? Math.max(0, 1 - (x1 - 1 - x) / 6) : 0);
      const h = (19 + 3.5 * Math.sin(x * 0.09 + t * 6) + 2.5 * Math.sin(x * 0.041 - t * 3.6) + 0.8 * Math.sin(x * 0.23 + t * 11) + 7 * wall) * this.k * (0.3 + 0.7 * Math.sqrt(gk));
      if (h >= 1.5) out.push(x, h);
    }
    return out;
  }
  // the wall of it, rastered into the box and put down in one piece. Each column, front to back: a low shadow on the floor
  // ahead; its foot, dark; the face, near-black with drips of a darker tone and a slow oily sheen; under the crest the dark
  // hollow of the curl; the crest lit along its top with froth (wet highlights) moving on it; behind the crest its back
  // seen from above, sheen streaks drawn back along it. A dark outline round the whole of it.
  draw(c) {
    if (this.k > 0.02 && !this.done) {
      const Y = Math.round(this.yy), t = this.t, cols = this.heights(Y), W_ = this.W, H_ = this.H, oy = Y - 50;
      const B = this.buf && this.buf.length === W_ * H_ ? this.buf : (this.buf = new Uint32Array(W_ * H_)); B.fill(0);
      if (!this.img || this.img.width !== W_) { this.img = new ImageData(new Uint8ClampedArray(B.buffer), W_, H_); this.cv = makeCanvas(W_, H_); this.ctx = this.cv.getContext('2d'); }
      const C = BILEC, ink = C.rim, body = C.body32, deep = C.deep, thick = C.thick, sh1 = C.sheen1, sh2 = C.sheen2, gl = C.glint, shadow = P32([6, 4, 8]) & 0x00ffffff | (96 << 24), shadow2 = P32([6, 4, 8]) & 0x00ffffff | (48 << 24);
      const put = (x, y, v) => { const X = x - this.ox, Yb = y - oy; if (X >= 0 && X < W_ && Yb >= 0 && Yb < H_) B[Yb * W_ + X] = v; };
      const ft = Math.floor(t * 26);
      for (let i = 0; i < cols.length; i += 2) {
        const x = cols[i], h = Math.round(cols[i + 1]), top = Y - h, hash = (x * 73 + 11) % 17;
        // its foot runs out ahead of it in tongues and fingers of different lengths that come and go; its back is ragged too
        const tv = Math.sin(x * 0.11 + t * 3.1) + Math.sin(x * 0.047 - t * 1.7) + 0.6 * Math.sin(x * 0.29 + t * 5.3), tg = Math.round(Math.pow(Math.max(0, tv), 1.6) * 2.2 * this.k);
        const back = Math.round(h * 0.4 + 3 + 2.2 * Math.sin(x * 0.13 - t * 2.1) + 1.2 * Math.sin(x * 0.37 + t * 3.7)), foot = Y + tg;
        put(x, foot + 1, shadow); put(x, foot + 2, shadow); put(x, foot + 3, shadow2); if (hash % 3 === 0) put(x, foot + 4, shadow2);
        for (let y = foot; y > Y; y--) put(x, y, y === Y + 1 && (x * 7 + ft) % 9 === 0 ? sh1 : y === foot ? deep : body);   // the tongue, flat on the floor
        for (let y = Y; y > top + 4; y--) {                                        // the face
          const u = (Y - y) / h; let v = y >= Y - 1 ? deep : body;
          if (y < Y - 1 && (x + Math.floor((y + ft * 0.5) / 3)) % 11 === 0) v = thick;         // drips running down it
          if (u > 0.35 && u < 0.7 && (x * 3 + y + ft) % 19 === 0) v = sh1;               // a slow oily sheen
          put(x, y, v);
        }
        put(x, top + 4, ink); put(x, top + 3, ink); put(x, top + 2, deep);          // the hollow under the curling lip
        put(x, top + 1, body);
        { const e = Math.sin(x * 0.21 - t * 2.4) + 0.7 * Math.sin(x * 0.53 + t * 4.1); put(x, top, (x * 5 + ft) % 13 === 0 ? gl : e > -0.5 ? sh2 : sh1); }   // the lip, lit along its edge in broken runs, froth on it
        for (let y = top - 1; y >= top - back; y--) {                              // its back, seen from above: an oily sheen in broken, curving streaks that flow
          const r = top - y, f = r / back, n = Math.sin(x * 0.17 + r * 0.8 - t * 2.6) + 0.8 * Math.sin(x * 0.061 - r * 0.45 + t * 1.5) + 0.45 * Math.sin(x * 0.33 + r * 1.3 + t * 3.4);
          put(x, y, f > 0.85 ? body : n > 1.55 ? (n > 1.95 ? gl : sh2) : n > 0.85 ? sh1 : body);
        }
        if ((x * 11 + ft * 3) % 23 < 3) { put(x, top - 1, gl); put(x, top - 2, sh2); put(x + 1, top - 1, sh2); }   // froth bubbling on the crest
      }
      // the outline: wherever the mass meets nothing (not the shadow), a pixel of the darkest tone
      for (let y = 1; y < H_ - 1; y++) for (let x = 1; x < W_ - 1; x++) {
        const i = y * W_ + x, v = B[i]; if (v !== 0 && (v >>> 24) !== 255) continue; if (v !== 0) continue;
        const n = B[i - 1], e = B[i + 1], u = B[i - W_], d = B[i + W_];
        if (((n >>> 24) === 255 && n !== ink) || ((e >>> 24) === 255 && e !== ink) || ((d >>> 24) === 255 && d !== ink) || ((u >>> 24) === 255 && u !== ink)) B[i] = ink | 0;
      }
      this.ctx.putImageData(this.img, 0, 0); c.drawImage(this.cv, this.ox, oy);
    }
    for (const d of this.drops) {                                                   // the globs: glossy, a rim, a lit side, a glint; a splat where they land
      const x = Math.round(d.x), y = Math.round(d.y - Math.max(0, d.z)), s = d.s;
      if (d.splat) {                                                                // landed: a flattened splat, its rim lit, a fleck or two thrown off it
        const f = d.splat / 0.4, w = s + 2; c.globalAlpha = Math.min(1, f * 2);
        c.fillStyle = BILEC.ink; c.fillRect(x - w, y - 1, w * 2 + 1, 3); c.fillRect(x - w + 1, y - 2, w * 2 - 1, 1);
        c.fillStyle = BILEC.body; c.fillRect(x - w + 1, y - 1, w * 2 - 1, 1); c.fillStyle = BILEC.lit; c.fillRect(x - w + 1, y - 2, w, 1); c.fillStyle = BILEC.hi; c.fillRect(x - w + 2, y - 2, 1, 1);
        c.fillStyle = BILEC.ink; c.fillRect(x + w + 2, y, 1, 1); c.fillRect(x - w - 2, y - 1, 1, 1); c.globalAlpha = 1; continue;
      }
      // in flight: a teardrop drawn out behind it along its path on the screen
      const sx = d.vx, sy = d.vy - d.vz, L = Math.hypot(sx, sy) || 1, ux = -sx / L, uy = -sy / L, tl = Math.min(4, 1 + Math.round(L / 50));
      c.fillStyle = BILEC.ink; for (let j = 1; j <= tl; j++) c.fillRect(Math.round(x + ux * j * 1.3), Math.round(y + uy * j * 1.3), j < tl ? 2 : 1, 1);
      c.fillRect(x - 1, y - 1, s + 2, s + 1); c.fillRect(x, y - 2, s, s + 3);
      c.fillStyle = BILEC.body; c.fillRect(x, y - 1, s, s);
      c.fillStyle = BILEC.lit; c.fillRect(x, y - 1, 1, 1); if (s > 2) { c.fillStyle = BILEC.hi; c.fillRect(x, y - 1, 1, 1); }
    }
  }
  // where it has passed: the floor soaked black behind it, wet and glossy just behind the crest, then draining away in patches;
  // the gaps stay dry, their edges stained
  drawBack(c) {
    if (this.k <= 0.02 && !this.done) return;
    const Y = Math.round(Math.min(this.yy, this.end)), fade = this.done ? Math.max(0, 1 - this.after / 2.4) : 1, top = Math.round(this.y0);
    for (let y = Y - 2; y >= top; y--) {
      const age = (Y - y) / this.v + (this.done ? this.after : 0), a = 0.62 * clamp(1 - age / 2.6, 0, 1) * fade * Math.min(1, this.k * 3 + (this.done ? 1 : 0)); if (a <= 0.02) continue;
      c.globalAlpha = a;
      for (const [x0, x1] of this.row(y)) {
        let s = -1;
        for (let x = x0; x <= x1; x++) {
          const g = x < x1 ? this.gapK(x) : 0, ch = ((Math.floor(x / 9) * 131 + Math.floor(y / 3) * 71) % 97) / 97;
          const o = x < x1 && g > 0.4 && (age < 0.7 || ch > (age - 0.7) / 1.6);
          if (o && s < 0) s = x; else if (!o && s >= 0) { c.fillStyle = age < 0.25 ? BILEC.shade : '#121010'; c.fillRect(s, y, x - s, 1); s = -1; }
          if (x < x1 && g > 0 && g <= 0.4 && (x + y) % 3 !== 0) { c.fillStyle = BILEC.ink; c.fillRect(x, y, 1, 1); }      // the stained edge of a dry lane
        }
      }
      if (age < 0.45) {                                                              // wet and glossy just behind it
        c.fillStyle = BILEC.lit; c.globalAlpha = a * (1 - age / 0.45);
        for (const [x0, x1] of this.row(y)) for (let x = x0 + ((y * 7) % 13); x < x1; x += 13 + (y % 5)) if (this.gapK(x) > 0.6) c.fillRect(x, y, 2 + (x % 3), 1);
      }
    }
    c.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ vomit
// Drops with the blood's physics (gravity, drag, arcs) in sludge colours; where they land they feed a puddle. They are drawn as
// globs, not specks: each a disc of 3 to 10 px (by its volume) drawn out along its flight, a dark rim, a near-black body, a
// grey oily lit side and a small sheen. All the rims go down first, then all the bodies, then the light: globs that touch run
// together into one dark-rimmed mass, so a gulp of it flies as a few big gobbets that merge as they come down. A big glob that
// lands throws a few small ones on (the splash) before it settles.
const BILEC = {
  // the black stuff: black with a neutral oily sheen (a cold grey on the lit edge, a warmer glint), wet or dry
  ink: '#050404', body: '#141212', shade: '#0b0a0a', lit: '#3c3a38', hi: '#a8a296', sheen: '#646058',
  rim: P32([5, 4, 4]), lip: P32([9, 8, 8]), body32: P32([17, 15, 15]), thick: P32([12, 11, 11]), deep: P32([7, 6, 6]),
  sheen1: P32([44, 42, 40]), sheen2: P32([74, 71, 66]), glint: P32([108, 104, 96]), bubble: P32([38, 36, 34]),
  drop: P32([8, 6, 6]) & 0x00ffffff | (110 << 24),
  dry: P32([27, 25, 25]), dryRim: P32([14, 13, 13]), dryLit: P32([44, 42, 41]), dryThick: P32([21, 20, 20]),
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
  // buffer, rims first and bodies over them, so touching globs run together; then the mass is lit as one shape: an oily grey edge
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
      if (this.tick <= 0) { this.tick = 0.45; if (!P.invuln && P.alive) { P.hp = Math.max(1, P.hp - 2); P.flash = 0.05; } FX.dust.push({ x: P.x + rr(-4, 4), y: P.y, z: 2, vx: rr(-5, 5), vy: 0, vz: rr(20, 34), r: rr(1.4, 2.4), life: 0.5, max: 0.5, col: '#3a3634' }); }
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
  // lower edge where it stands on the floor (with a thin shadow under that), the oily sheen along the edges that face the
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
    super(x, y, o); this.C = C; this.r = C.r; this.height = C.top; this.hitZ = C.hitZ; this.mass = 99; this.maxPoise = this.poise = 9999;
    const K = this.K = MonoSheet(C.sheet);
    this.hx = 1; this.hy = 1; this.sq = 0; this.sqv = 0; this.conv = 0; this.deflate = 0; this.clock = bv(0, 20); this.torn = false; this.exposed = 0;
    this.fi = 1; this.turnT = 0; this.hurtT = 0; this.heaveT = 0; this.dieU = -1; this.row = this.rowOf(1); this.col = 0; this.pt = K.pts[K.rows[this.row]][0];
    this.eye = Object.assign({ lx: 0, ly: 0, oT: 0.64, oB: 0.84, pw: 1, blink: bv(1.5, 4), bt: -1, dart: bv(0.5, 2), jt: 0, jx: 0, jy: 0, hurt: 0, grow: 0, hot: 0 }, C.eye);
    this.maw = Object.assign({ gape: 0, bile: 0, rest: 0, grow: 0 }, C.maw);
    this.tent = []; this.regrow = []; this.vom = null; this.vcd = rr(1.6, 2.6); this.cd = 1; this.live = false; this.gone = false; this.goreSize = C.gore;
    const eyeAt = () => [K.FX + this.pt.eye[0], K.FY + this.pt.eye[1]];
    this.P = fakePack({
      fw: K.W, fh: K.H, ax: K.FX, ay: K.FY, headR: [C.eye.rx, C.eye.ry],
      frame: () => { this.render(); return this.skin.cv; },
      headC: eyeAt,
      bands: () => { const z = -this.pt.eye[1], ry = this.eyeR()[1]; return { head: [z - ry * 1.2, z + ry * 1.2], top: C.top }; },
      part: (fx, fy) => { const S = this.skin; if (!S || !S.zb[fy * K.W + fx]) return 0; const [rx, ry] = this.eyeR(), [ex, ey] = eyeAt(); return ((fx - ex) / (rx + 1.5)) ** 2 + ((fy - ey) / (ry + 1.5)) ** 2 <= 1 ? 2 : 1; },
    });
  }
  interruptible() { return false; }
  stagger() {}
  eyeR() { const E = this.eye; return [E.rx + E.grow * (E.gx || 0), E.ry + E.grow * (E.gy || 0), E.iris + E.grow * (E.gi || 0)]; }
  // the first step in the world: its tentacles and the vomit join the game's lists
  init(G) { this.live = true; Bile.attach(G); for (const T of this.tent) T.register(G); }
  grow(G, slot, cfg) { const T = new Limb(this, Object.assign({}, slot), Object.assign({}, this.C.tent, cfg)); this.tent.push(T); if (this.live) T.register(G); return T; }
  // where an arm is rooted this frame (the sheet's JSON: x across, g down the screen on the ground, h up), and which side of
  // the body that is (gy: in front or behind, for the drawing order)
  slotAt(s) { const q = s.face !== undefined ? this.pt.faces[s.face] : this.pt.slots[s.i]; s.gy = q[1]; return { x: this.x + q[0], y: this.y + q[1], z: Math.max(1, q[2]) }; }
  // an idle tentacle that can reach (x,y): the one rooted nearest it
  pick(x, y, not) { let best = null, bd = 1e9; for (const T of this.tent) { if (!T.ready || T === not || !T.canReach(x, y)) continue; const a = T.anchor(), d = Math.hypot(x - a.x, y - a.y); if (d < bd) { bd = d; best = T; } } return best; }
  onCut(G, T) { this.wince(0.5); }
  onGone(G, T) {}
  wince(k = 0.35) { this.eye.hurt = Math.max(this.eye.hurt, k); this.sqv -= 0.9; if (this.hurtT <= 0) this.hurtT = 0.24; }
  mouth() { const m = this.pt.maw; return { x: this.x + m[3], y: this.y + m[4], z: Math.max(2, m[5]) }; }
  // the eye in the world, on screen (x, y) and as a point (ground y, height z)
  eyeAt() { const e = this.pt.eye; return { x: this.x + e[0], sy: this.y + e[1], y: this.y + e[4], z: e[5] }; }
  // ---- breathing, flinching, convulsing (the sheet's frames carry the shape; this keeps the beat)
  pulse(dt) {
    this.clock += dt * (1 + this.conv * 2.6);
    this.sqv += (-this.sq * 260 - this.sqv * 14) * dt; this.sq = clamp(this.sq + this.sqv * dt, -0.2, 0.2);
  }
  // ---- which frame of the sheet: it turns to keep its eye on the knight (three facings), and the state picks the column
  rowOf(fi) { return fi; }
  frameTick(dt, G) {
    const K = this.K, A = K.A, P = G && G.player;
    this.turnT -= dt; this.hurtT -= dt; this.heaveT += dt;
    if (P && !this.gone && this.turnT <= 0 && this.state !== 'vomit') {
      const a = Math.atan2(P.x - this.x, Math.max(8, (P.y - this.y) / YK + 24)), lim = this.fi === 1 ? 0.5 : 0.32;
      const want = a > lim ? 2 : a < -lim ? 0 : (this.fi !== 1 && Math.sign(a) === this.fi - 1 && Math.abs(a) > 0.2) ? this.fi : 1;
      if (want !== this.fi) { this.fi = want; this.turnT = 0.7; }
    }
    let col;
    if (this.torn) col = A.heap.from;
    else if (this.dieU >= 0) col = A.die.from + Math.min(7, Math.floor(this.dieU * 8));
    else if (this.hurtT > 0) col = A.hurt.from + (this.hurtT > 0.12 ? 0 : 1);
    else if (this.state === 'convulse' || this.state === 'vomit' || this.state === 'shift' || this.state === 'flood' || this.conv > 0.35) col = A.heave.from + Math.floor(this.heaveT / (this.state === 'vomit' ? 0.09 : 0.07)) % 6;
    else {
      const T = this.tent.find(T => T.state === 'rear' || T.state === 'wind' || T.state === 'strike' || T.state === 'sweep');
      col = T ? A.rear.from + (T.state === 'rear' || T.state === 'wind' ? Math.min(3, Math.floor(T.t / 0.09)) : 3) : A.idle.from + Math.floor(this.clock / 0.15) % 8;
    }
    this.row = this.rowOf(this.fi); this.col = col;
    this.pt = K.pts[K.rows[this.row]][col] || K.pts[K.rows[this.rowOf(this.fi, 3)]][col];
    if (!K.pts[K.rows[this.row]][col]) this.row = this.rowOf(this.fi, 3);
  }
  // ---- the eye: where it looks, how wide, how narrow the slit
  eyeTick(dt, G) {
    const E = this.eye, P = G.player, [rx, ry, ir] = this.eyeR(), ea = this.eyeAt(), ex = ea.x, ey = ea.sy;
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
    if (this.state === 'vomit' || this.state === 'flood') { oT = 0.3; oB = 0.45; }
    if (this.state === 'shift') { oT = 0.9; oB = 0.9; }
    if (this.eyeShut > 0) { oT *= 1 - this.eyeShut; oB *= 1 - this.eyeShut; }               // (asleep in its pool: shut)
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
    this.vomitTick(dt, G); this.pulse(dt); this.frameTick(dt, G); this.eyeTick(dt, G);
    for (const T of this.tent) T.update(dt, G);
    if (this.tent.some(T => T.gone)) this.tent = this.tent.filter(T => !T.gone);
    for (const r of this.regrow) r.t -= dt;
    while (this.regrow.length && this.regrow[0].t <= 0) this.sprout(G, this.regrow.shift());
    this.pushOut(G); this.physics(dt, G);
  }
  // ---- drawing: the sheet's frame, the eye and the maw painted on
  render() {
    const K = this.K, S = this.skin || (this.skin = new BlobSkin(K.W, K.H)), p = this.pt;
    S.load(K, this.row, this.col);
    if (!this.torn) {
      const M = this.maw, m = p.maw;
      paintMaw(S, { cx: K.FX + m[0], cy: K.FY + m[1], w: (M.w + M.grow * (M.gw || 0)) * m[2], h: M.h + M.grow * (M.gh || 0), gape: M.gape, curve: M.curve, bile: M.bile });
      this.faces_(S);
      const E = this.eye, [rx, ry] = this.eyeR(), e = p.eye;
      paintEye(S, { cx: K.FX + e[0], cy: K.FY + e[1], rx: rx * (0.55 + 0.45 * e[2]), ry, oT: E.oT, oB: E.oB, lx: E.lx * (0.55 + 0.45 * e[2]), ly: E.ly, hot: E.hot });
    }
    S.flush(this.flashF > 0 ? this.flashF : 0);
  }
  faces_() {}
  draw(c) {
    this.render(); const K = this.K, x = Math.round(this.x) + (this.jitter > 0 ? (Game.frame % 2 ? 1 : -1) : 0), y = Math.round(this.y - this.z);
    this.drawStuck(c, false);
    c.drawImage(this.skin.cv, x - K.FX, y - K.FY);
    this.drawStuck(c, true);
  }
  // a soft shadow under it, built once: three flat rings, darkest in the middle
  drawShadow(c) {
    const C = this.C;
    if (!C.shadow) {
      const rx = C.foot[0] + 8, ry = C.foot[1] + 5, cv = C.shadow = makeCanvas(rx * 2 + 2, ry * 2 + 2), g = cv.getContext('2d');
      for (const [k, a] of [[1, 0.13], [0.86, 0.12], [0.7, 0.14]]) { g.fillStyle = `rgba(8,4,10,${a})`; for (let y = -ry; y <= ry; y++) { const hw = Math.floor(rx * k * Math.sqrt(Math.max(0, 1 - (y / (ry * k)) ** 2))); if (hw > 0 && Math.abs(y) <= ry * k) g.fillRect(rx + 1 - hw, ry + 1 + y, hw * 2, 1); } }
    }
    c.drawImage(C.shadow, Math.round(this.x) - C.shadow.width / 2, Math.round(this.y + 1) - C.shadow.height / 2);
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
    B.conv = 1; B.deflate = easeInOutQuad(clamp(u, 0, 1)) * 0.75; B.dieU = clamp(u, 0, 0.999); B.pulse(dt); B.frameTick(dt, G); B.eyeTick(dt, G); B.maw.gape = damp(B.maw.gape, 0.8, 6, dt); B.flashF = 0; B.jitter = u < 0.9 ? 1 : 0;
    if (rnd() < dt * 40) Blood.drop(B.x + rr(-F[0], F[0]) * 0.7, B.y + rr(-2, 4), rr(4, B.C.top * 0.6), rr(-40, 40), rr(-20, 30), rr(40, 150), rr(0.3, 0.8));
    if (rnd() < dt * 14) { const m = B.mouth(); Bile.drop(m.x + rr(-4, 4), m.y, m.z, rr(-20, 20), rr(6, 30), rr(0, 30), rr(0.3, 0.7)); }
    if (u >= 1) { this.burst(G); return false; }
    return true;
  }
  draw(c) { this.B.draw(c); }
  burst(G) {
    const B = this.B, C = B.C, x = B.x, y = B.y, F = C.foot, big = !!B.boss, size = big ? 2.5 : 1.3, top = C.top * 0.6;
    for (let k = 0; k < (big ? 46 : 16); k++) Gore.chunk(x + rr(-F[0], F[0]) * 0.6, y + rr(-3, 4), rr(3, top * 0.8), rr(0, TAU), rr(40, big ? 260 : 180), { bleed: 0.9 });
    for (let k = 0; k < (big ? 7 : 2); k++) Gore.chunk(x + rr(-F[0], F[0]) * 0.5, y, rr(3, top * 0.6), rr(0, TAU), rr(60, 190), { bone: true, bleed: 0.2 });
    for (let k = 0; k < 3; k++) Blood.spray(x + rr(-F[0], F[0]) * 0.5, y, rr(4, top * 0.7), rr(0, TAU), Math.PI, 60 * size, big ? 260 : 190);
    Blood.spray(x, y, top * 0.5, -Math.PI / 2, 1.2, 30 * size, 120, { vzMin: 150, vzMax: 300 }); Blood.mistPuff(x, y, top * 0.4, rr(0, TAU), 14 * size, 90);
    for (let k = 0; k < (big ? 9 : 4); k++) Blood.splat(x + rr(-F[0], F[0]), y + rr(-F[1], F[1] + 6), rr(3, 6) * size);
    for (let k = 0; k < (big ? 170 : 60); k++) { const a = rr(0, TAU), s = rr(15, big ? 150 : 100); Bile.drop(x + rr(-6, 6), y + 2, rr(3, top * 0.5), Math.cos(a) * s, Math.sin(a) * s * 0.8, rr(40, 200), rr(0.4, 1.4), 1.3); }
    // the eye, out of its socket, and (the boss) the heads it had swallowed
    const E = B.eye, [rx, , ir] = B.eyeR(), ea = this.away + rr(-0.7, 0.7);
    Blood.gibs.push(new Gib(BlobCorpse.eyeball(Math.max(3, Math.round(rx * 0.6))), B.eyeAt().x, y + 2, Math.max(4, B.eyeAt().z), Math.cos(ea) * rr(60, 120), Math.sin(ea) * rr(40, 90) + 30, rr(110, 170), { spin: rr(-9, 9), bleed: 0.5, r: 3, mass: 0.7 }));
    if (B.faces) for (const f of B.faces) if (f.em > 0.9 && !f.T && rnd() < 0.7) { const a = rr(0, TAU); const q = B.pt.faces[f.k]; Blood.gibs.push(new Gib(headCanvas(f.R >= 5 ? 5.5 : 4.5, 0, 2, false, false), x + q[0], y + 2, Math.max(3, q[2]), Math.cos(a) * rr(40, 170), Math.sin(a) * rr(30, 130), rr(80, 200), { spin: rr(-12, 12), bleed: 0.8, r: 4, mass: 0.8 })); }
    // the heap that stays: the body as it lies, torn open
    B.torn = true; B.deflate = 0.86; B.conv = 0; B.jitter = 0; B.frameTick(0, null); B.render();
    const T = Gore.trim(B.skin.cv);
    if (T) { const g = new Gib(T.spr, x + (T.cx - B.K.FX), y + Math.max(0, T.cy + T.spr.height / 2 - B.K.FY - 3), 0, 0, 0, 0, { spin: 0, bleed: 1.6, mass: big ? 14 : 6, r: F[0] * 0.5, big: true }); g.foot = true; g.rest = true; Blood.gibs.push(g); }
    FX.ring(x, y, 6, F[0] + 30, 0.4, '#a03a50'); FX.puff(x, y, big ? 20 : 9, 70, null, '#5a2a3a'); Light.flash(x, y - top * 0.4, big ? 150 : 80, '220,90,80', 0.3);
    Cam.shake(big ? 1 : 0.55); Cam.kick(this.away, big ? 5 : 3); G.hitstop = Math.max(G.hitstop, big ? 9 : 5); Audio2.play('gore'); Audio2.play('slam'); Audio2.play('splat', 0.6);
  }
  // the eye torn out: a dark wet ball with the slit still burning down it
  static eyeball(r) {
    const cv = makeCanvas(r * 2 + 2, r * 2 + 2), c = cv.getContext('2d'), P = (x, y, col) => { c.fillStyle = hexOf(col); c.fillRect(x, y, 1, 1); }, K = BLOBC.skin, G = EYEC.glow;
    for (let y = -r - 1; y <= r; y++) for (let x = -r - 1; x <= r; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5); if (d > r + 0.9) continue;
      const sl = Math.abs(x + 0.5) < 0.6 && Math.abs(y + 0.5) < r * 0.75;
      P(x + r + 1, y + r + 1, d > r ? BLOBC.ink : sl ? (Math.abs(y + 0.5) < r * 0.3 ? G[3] : G[1]) : x + y < -r * 0.5 ? K[2] : x + y > r * 0.6 ? K[0] : K[1]);
    }
    return cv;
  }
}

// ------------------------------------------------------------------ the monolith: rooted, three arms
// Tall, like the monoliths it replaced: a standing column of the dark flesh (a little over twice the knight's height) that
// bulges, sags and breathes, its foot spreading into the floor in roots of flesh, lumps and warts set into it, the eye high up
// under its crown and the maw below. Its arms come out of its sides.
const BLOB_SMALL = {
  sheet: 'monolith2', top: 80, foot: [20, 7], r: 13, hitZ: 24, gore: 1.5,
  eye: { rx: 5.6, ry: 3.9, iris: 2.4 }, maw: { w: 8, h: 3.2, curve: -1.4 },
  tent: { n: 26, len: 205, d0: 8, d1: 2, hp: 2 },
  slots: [{ i: 0, out: Math.PI * 0.86 }, { i: 1, out: Math.PI * 0.14 }, { i: 2, out: -Math.PI * 0.5 }],            // (the sheet's slots L, R, B)
};
class BlobMonolith extends Blob {
  constructor(x, y, o = {}) {
    super(x, y, o, BLOB_SMALL); this.hp = this.maxHp = o.hp || 90; this.band = 1.4;
    for (const s of BLOB_SMALL.slots) { const T = this.grow(null, s); T.ext = 1; T.state = 'idle'; }
  }
  sprout(G, r) { if (!this.gone) this.grow(G, r.slot); }
  onCut(G, T) { super.onCut(G, T); this.regrow.push({ t: 3.6, slot: T.slot }); }
  think(dt, G) {
    if (this.state === 'chase') this.state = 'idle';                         // (it doesn't walk: woken, it simply starts on him from where it stands)
    const P = G.player; if (this.dummy || !P.alive || this.state !== 'idle') return;
    const d = Math.hypot(P.x - this.x, (P.y - this.y) / YK); this.vcd -= dt;
    if (this.cd <= 0) {                                                   // the lash, at whatever comes in reach
      const T = this.pick(P.x, P.y);
      if (T) { T.lash(P.x + P.vx * 0.22, P.y + P.vy * 0.22, { rear: 0.6, lie: 1.0, dmg: 14, hitR: 11 }); this.cd = rr(1.3, 2.0); Audio2.play('growl', 0.6); return; }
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
  sheet: 'monolith2_boss', top: 112, foot: [42, 15], r: 30, hitZ: 30, gore: 2.6,
  eye: { rx: 8.6, ry: 5.8, iris: 3.6, gx: 2.6, gy: 2.2, gi: 1.3 }, maw: { w: 13, h: 5, curve: -2.2, gw: 4, gh: 2.5 },
  tent: { n: 32, len: 290, d0: 10, d1: 5, hp: 2, head: true },
  // (the heads sunk in it, where they are and the stage each surfaces in, are the sheet's: make_monolith2.py)
};
class BlobBoss extends Blob {
  constructor(x, y, o = {}) {
    super(x, y, o, BLOB_BOSS); this.hp = this.maxHp = o.hp || 2000; this.band = 2; this.boss = true; this.name = 'THE MONOLITH'; this.stage = 1; this.cd = 1.2; this.vcd = rr(2.6, 3.4);
    this.queue = []; this.pat = 0; this.pending = false; this.spawnCd = 3; this.scream = 0; this.growT = 0;
    this.spCd = rr(3, 4.5); this.spI = 0; this.sink = 0; this.poolA = 0; this.eyeShut = 0; this.grip = null; this.rising = 9; this.poolT = 0;
    const K = this.K, at = K.pts[K.rows[1]][0].faces;                 // (where each head is, seen straight on: which side of it)
    this.faces = K.j.faces.map((f, k) => ({ k, X: at[k][0], R: f.R, stage: f.stage, em: f.stage <= 1 ? 1 : 0, up: f.stage <= 1, T: null, hole: 0, wake: 0, ph: bv(0, TAU) }));
    for (const i of [0, 1]) { const T = this.neck(null, this.faces[i], 0); T.ext = 1; T.state = 'idle'; }
  }
  // the sheet has a set of rows for each stage, with that stage's heads surfaced: the last whose heads are all up
  rowOf(fi, st) {
    if (!st) { st = 1; if (this.faces) for (let s = 2; s <= 3; s++) if (this.faces.every(f => f.stage !== s || f.up)) st = s; else break; }
    return (st - 1) * 3 + fi;
  }
  cap() { return this.stage * 2; }
  // a neck out of the face f: the head that was sunk there comes out on the end of it
  neck(G, f, wake = 0.5) {
    const T = this.grow(G, { face: f.k, X: f.X, gy: 2, out: Math.abs(f.X) < 4 ? Math.PI / 2 : Math.atan2(0.5, f.X / 22) }, { wake }); f.T = T; T.faceSlot = f; f.wake = f.wake0 = wake; return T;
  }
  sprout(G) {
    if (this.gone || this.tent.length >= this.cap()) return;
    const free = this.faces.filter(f => !f.T && f.em >= 1 && f.hole <= 0); if (!free.length) { this.regrow.push({ t: 1 }); return; }
    const left = this.tent.filter(T => T.slot.X < 0).length, want = left * 2 < this.tent.length ? -1 : left * 2 > this.tent.length ? 1 : 0, side = free.filter(f => !want || Math.sign(f.X) === want);
    const pool = side.length ? side : free; this.neck(G, pool[Math.floor(rnd() * pool.length)]);
  }
  onCut(G, T) { super.onCut(G, T); this.scream = 0.4; this.regrow.push({ t: this.stage >= 3 ? 2.4 : 3.2 }); this.hp = Math.max(this.stageFloor() + 1, this.hp - 10); }
  onGone(G, T) { const f = T.faceSlot; if (f) { f.T = null; f.hole = 4; f.em = 0; } }
  beginShift(G) {
    this.stage++; this.state = 'shift'; this.t = 0; this.roared = false; this.vom = null; this.queue = []; this.pending = false; this.exposed = 0; this.flood = null;
    if (this.grip) this.release(G, false);
    for (const T of this.tent) if (T.busy) { T.state = 'idle'; T.t = 0; T.kk = 1; T.grabbing = false; T.dig = null; }
    G.slow = Math.max(G.slow, 0.5); Cam.shake(0.5);
  }
  hurt(G, A, cut, away) {
    if (this.engaged === false) return false;
    if (this.state !== 'shift') {
      // the last stage: caught with its eye wide open, it takes twice as much
      if (this.stage >= 3 && this.exposed > 0) {
        A = Object.assign({}, A, { dmg: Math.round(A.dmg * 2), heavy: true });
        const ea = this.eyeAt(), ex = ea.x, ey = ea.sy; FX.ring(ex, ey, 3, 26, 0.25, '#fff0c0'); FX.spark(ex, ey, away, 10, 240, '#ffe9a0'); Light.flash(ex, ey, 60, '255,220,150', 0.2); Audio2.play('clang', 1.6);
        for (let k = 0; k < 8; k++) Bile.drop(ex + rr(-4, 4), this.y + 4, ea.z, rr(-70, 70), rr(10, 80), rr(40, 130), 0.3);
      }
      this.wince(); this.scream = 0.3;
    }
    return this.stagedHurt(G, A, cut, away);
  }
  lashO() { const s = this.stage - 1; return { rear: [0.6, 0.5, 0.42][s], lie: [0.95, 0.78, 0.62][s], dmg: 18, hitR: 13 }; }

  // ---- the entrance (BossCine drives it): sunk in a black pool to the crown, its eye shut, its necks inside it. Woken, it heaves
  // itself up out of the pool with the black stuff sheeting off it, the heads surface in its skin, the eye opens on its ember,
  // and it howls as the necks tear out
  slumber() {
    this.sink = 0.86; this.poolA = 1; this.eyeShut = 1; this.untargetable = true; this.rising = -1;
    for (const T of this.tent) { T.state = 'wake'; T.wake = 1e9; T.t = 0; }
    for (const f of this.faces) if (f.stage <= 1 && !f.T) f.em = 0;
  }
  introRise() { this.rising = 0; this.roared0 = false; this.eyeLit = false; }
  introFinish() {
    this.sink = 0; this.eyeShut = 0; this.untargetable = false; this.jitter = 0; this.rising = 9;
    for (const f of this.faces) if (f.stage <= 1 && !f.T) f.em = 1;
    this.tent.forEach((T, k) => { if (T.state === 'wake') T.wake = T.t + 0.05 + k * 0.2; });
  }
  engage() { this.engaged = true; this.dummy = false; this.asleep = false; this.state = 'idle'; this.t = 0; this.cd = 1.0; this.vcd = 2.2; this.spCd = rr(2.5, 3.5); }
  introThink(dt, G) {
    const F = this.C.foot, E = this.eye; this.fric(dt, 0.001); this.poolT += dt; this.conv = 0;
    // the pool boils as the braziers catch round it: bubbles swell and burst, the black stuff spits up
    const C = G.cine && G.cine.boss === this ? G.cine : null;
    this.boil = this.rising >= 0 ? Math.max(0.3, 1 - Math.max(0, this.rising - 1.6) / 2) : C ? clamp((C.t - 1.2) / 1.4, 0, 1) : 0;
    if (this.boil > 0.2 && rnd() < dt * 9 * this.boil) { const a = rr(0, TAU), r = rr(0.2, 0.9); Bile.drop(this.x + Math.cos(a) * 56 * r, this.y + 2 + Math.sin(a) * 15 * r, 1, rr(-10, 10), rr(-6, 6), rr(30, 80), rr(0.2, 0.45)); if (rnd() < 0.15) Audio2.play('squelch', rr(0.6, 0.9)); }
    if (this.rising < 0) return;
    const u = (this.rising += dt), k = clamp((u - 0.2) / 1.3, 0, 1);
    if (u < 0.25) Cam.shake(0.05);
    if (u > 0.2 && !this.r1) {                                           // it tears up through the floor: the flags round the pool crack and are thrown
      this.r1 = true; Audio2.play('grind', 0.6); Audio2.play('vomit', 0.5); BossCine.snd('floorCrack', 'thornRupture', 0.8); this.sqv -= 1; Cam.shake(0.45); G.hitstop = Math.max(G.hitstop, 3);
      for (let n = 0; n < 9; n++) { const a = n / 9 * TAU + bv(-0.2, 0.2); G.hazards.push(new FloorCrack(this.x + Math.cos(a) * 60, this.y + 2 + Math.sin(a) * 19, { n: 2, R: 16, a0: a, spread: 0.9, hot: 0.4 })); }
      for (let n = 0; n < 14; n++) { const a = rr(0, TAU), sp = rr(50, 140); Blood.gibs.push(new Gib(BlobBoss.flag(), this.x + Math.cos(a) * 54, this.y + Math.sin(a) * 16, 2, Math.cos(a) * sp, Math.sin(a) * sp * 0.6, rr(90, 200), { spin: rr(-10, 10), bleed: 0, r: 2, mass: 0.8 })); }
      RamFX.dust(this.x, this.y, 30, 50, 120);
    }
    this.sink = 0.86 * (1 - easeInOutQuad(k)); this.jitter = k > 0 && k < 1 ? 1 : 0; if (k > 0 && k < 1) { this.conv = 0.7; Cam.shake(0.06); }
    if (k > 0 && k < 1 && rnd() < dt * 46) Bile.drop(this.x + rr(-F[0], F[0]) * 0.8, this.y + rr(-2, 3), rr(10, this.C.top * (1 - this.sink)), rr(-15, 15), rr(-4, 10), rr(-30, 10), rr(0.3, 0.8));   // the black stuff sheeting off it
    if (u > 0.9) for (const f of this.faces) if (f.stage <= 1 && !f.T && f.em < 1) {                  // the heads gasp up out of its skin
      if (f.em <= 0) { const q = this.pt.faces[f.k]; Bile.drop(this.x + q[0], this.y + q[1], q[2], rr(-30, 30), rr(4, 30), rr(20, 70), 0.5); Blood.spray(this.x + q[0], this.y + q[1], q[2], Math.PI / 2, 1.2, 5, 70); Audio2.play('squelch', rr(0.7, 1)); }
      f.em = Math.min(1, f.em + dt / 0.5);
    }
    if (u > 1.6) {                                                       // the eye snaps open on its ember: the beat (the world slows)
      this.eyeShut = Math.max(0, this.eyeShut - dt / 0.07);
      if (!this.eyeLit) {
        this.eyeLit = true; E.hot = 1; const ea = this.eyeAt(); Light.flash(ea.x, ea.sy, 150, '255,130,40', 0.6); FX.glint(ea.x, ea.sy, 10, 0.5, 'eye'); FX.ring(ea.x, ea.sy, 3, 44, 0.35, '#ffd890');
        Audio2.play('glint', 0.5); Audio2.play('bossRise', 0.9); G.hitstop = Math.max(G.hitstop, 6); G.slow = Math.max(G.slow, 0.6); FX.punch = 0.8; Cam.shake(0.5);
      }
    }
    E.hot = damp(E.hot, 0, 2.2, dt);
    if (u > 1.85 && !this.roared0) {                                     // the howl: the vault shakes, a wave of foul air, the necks tear out of it
      this.roared0 = true; this.scream = 1.2; Cam.shake(0.9); Audio2.play('bossRoar', 0.75); Audio2.play('retch', 0.8); FX.punch = 1;
      RamFX.roar(G, this.x, this.y, 220, 1.3); Light.flash(this.x, this.y - 50, 160, '255,140,70', 0.4);
      if (typeof Grit !== 'undefined') G.hazards.push(new Grit(G, 1.6, 10));
      for (let n = 0; n < 40; n++) { const a = n / 40 * TAU, sp = rr(140, 240), life = rr(0.5, 0.9), col = n % 3 ? '#4e4848' : '#6a6262'; FX.dust.push({ x: this.x + Math.cos(a) * 40, y: this.y + Math.sin(a) * 13, z: rr(0, 4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: rr(4, 20), r: rr(1.5, 3), life, max: life, col, hi: FX.tone(col, 0.3), lo: FX.tone(col, -0.38) }); }
      this.tent.forEach((T, k) => { if (T.state === 'wake') T.wake = T.t + 0.05 + k * 0.22; });
      Blood.spray(this.x, this.y, 40, -Math.PI / 2, 1.2, 30, 160, { vzMin: 100, vzMax: 220 });
    }
  }
  // a broken flag thrown up as it tears through the floor
  static flag() {
    if (BlobBoss.FL) return BlobBoss.FL[(BV() * 3) | 0];
    BlobBoss.FL = [[4, 3], [5, 3], [3, 3]].map(([w, h]) => { const cv = makeCanvas(w, h), g = cv.getContext('2d'); g.fillStyle = FLAG.ink; g.fillRect(0, 0, w, h); g.fillStyle = FLAG.m; g.fillRect(0, 0, w - 1, h - 1); g.fillStyle = FLAG.l; g.fillRect(0, 0, w - 1, 1); return cv; });
    return BlobBoss.FL[0];
  }
  think(dt, G) {
    if (this.engaged === false) return this.introThink(dt, G);
    const P = G.player, dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy / YK), ang = Math.atan2(dy, dx), E = this.eye, M = this.maw;
    this.exposed = Math.max(0, this.exposed - dt); this.scream = Math.max(0, this.scream - dt); this.poolA = Math.max(0, this.poolA - dt / 4);
    // what the stages do to the body: the maw torn wider and hanging open, the eye swollen and hot
    M.grow = damp(M.grow, this.stage >= 2 ? 1 : 0, 3, dt); M.rest = this.stage === 1 ? 0 : this.stage === 2 ? 0.28 : 0.42;
    E.grow = damp(E.grow, this.stage >= 3 ? 1 + 0.18 * (this.exposed > 0 ? 1 + Math.sin(this.clock * 14) * 0.4 : 0) : 0, 5, dt); E.hot = damp(E.hot, this.stage >= 3 ? (this.exposed > 0 ? 1 : 0.55) : 0, 4, dt);
    for (const f of this.faces) {
      if (f.hole > 0) f.hole -= dt; else if (f.em < 1 && f.stage <= this.stage && !f.T) f.em = Math.min(1, f.em + dt / (f.em0 || 2.5));
      if (f.em >= 0.5) f.up = true;
      if (f.wake > 0) f.wake -= dt;
    }
    if (this.state === 'shift') return this.shift(dt, G, d, ang);
    if (this.state === 'flood') return this.floodTick(dt, G);
    if (this.dummy || !P.alive) { this.fric(dt, 0.001); return; }
    this.vcd -= dt; this.spawnCd -= dt; this.spCd -= dt;
    for (const q of this.queue) {                                         // a barrage: lashes that go off one after another
      q.t -= dt; if (q.t > 0 || q.done) continue;
      q.done = true; const T = this.pick(P.x, P.y); if (T) { T.lash(P.x + P.vx * q.lead, P.y + P.vy * q.lead, this.lashO()); Audio2.play('growl', 0.7); }
    }
    this.queue = this.queue.filter(q => !q.done);
    const busy = this.queue.length > 0 || this.tent.some(T => T.busy) || !!this.grip;
    // from the second stage it drags itself after him, a lurch with every heave
    if (this.stage >= 2 && this.state === 'idle' && d > 50 && !this.grip) {
      const sp = (this.stage === 2 ? 15 : 20) * (0.3 + 0.7 * Math.max(0, Math.sin(this.clock * 1.6))); this.steer(dt, this.chase(G, dt), sp, 80);
      if (G.frame % 5 === 0) Blood.floor.deposit(Math.round(this.x + rr(-40, 40)), Math.round(this.y + rr(-6, 10)), 0.3, Blood.time);
    } else this.fric(dt, 0.01);
    if (this.stage >= 3) {
      // spent after an attack, the eye stands wide open for a moment: the opening
      if (this.pending && !busy && this.state === 'idle') { this.pending = false; this.exposed = 1.7; this.cd = Math.max(this.cd, 1.5); FX.ring(this.eyeAt().x, this.eyeAt().sy, 4, 30, 0.35, '#ffd890'); Audio2.play('glint', 0.6); }
      if (this.spawnCd <= 0 && this.state === 'idle') {                   // and heads drop out of it and come crawling
        this.spawnCd = rr(7, 9);
        if (this.crawlers(G) < 3) { const m = this.mouth(), e = new HeadCrawler(m.x + rr(-8, 8), this.y + this.C.foot[1] + 6); e.vz = 90; e.vy = 50; e.z = 8; G.enemies.push(e); Blood.spray(m.x, m.y, m.z, Math.PI / 2, 0.8, 10, 90); Audio2.play('splat', 1.3); M.gape = 1; }
      }
    }
    if (this.state !== 'idle' || busy || this.cd > 0 || this.exposed > 0.25) return;
    // something of its own (it takes turns): a neck under the floor, the flood, the grab, a head let go to crawl
    if (this.spCd <= 0 && this.special(G, d)) return;
    const near = this.tent.some(T => T.ready && T.canReach(P.x, P.y));
    if (this.vcd <= 0 || (!near && this.vcd < 2 && d < 260)) {
      const s = this.stage;
      this.startVomit(G, s === 1 ? { wind: 0.6, dur: 0.85, rate: 600 } : s === 2 ? { wind: 0.5, dur: 1.35, rate: 660, arc: 0.68 } : { wind: 0.42, dur: 1.45, rate: 800, arc: 0.8, spread: 2.2 });
      this.vcd = s === 1 ? rr(4.2, 5.5) : s === 2 ? rr(3.8, 5) : rr(3.4, 4.6); this.pending = s >= 3; return;
    }
    if (!near) return;
    const T = this.pick(P.x, P.y), sweepOf = (T, sg) => { const a = T.anchor(), aa = Math.atan2((P.y - a.y) / YK, P.x - a.x), R = Math.hypot(P.x - a.x, (P.y - a.y) / YK) + 16; T.sweep(aa - sg * 1.2, aa + sg * 1.15, R, { wind: this.stage === 2 ? 0.56 : 0.46, dur: 0.5, dmg: 18 }); };
    if (this.stage === 1) {
      if (this.pat++ % 3 === 2) { this.queue.push({ t: 0, lead: 0.1 }, { t: 0.4, lead: 0.3 }); this.cd = rr(1.4, 1.8); }    // now and then two in a row
      else { T.lash(P.x + P.vx * 0.2, P.y + P.vy * 0.2, this.lashO()); this.cd = rr(1.0, 1.5); }
      Audio2.play('growl', 0.6);
    } else if (this.stage === 2) {
      const k = this.pat++ % 3;
      if (k === 0) { sweepOf(T, rnd() < 0.5 ? 1 : -1); this.cd = rr(1.3, 1.8); }
      else if (k === 1) { this.queue.push({ t: 0, lead: 0.1 }, { t: 0.3, lead: 0.3 }); this.cd = rr(1.3, 1.7); }
      else { this.queue.push({ t: 0, lead: 0.1 }, { t: 0.26, lead: 0.25 }, { t: 0.52, lead: 0.35 }); this.cd = rr(1.5, 1.9); }
      Audio2.play('growl', 0.5);
    } else {
      const k = this.pat++ % 3;
      if (k === 0) this.queue.push({ t: 0, lead: 0.1 }, { t: 0.2, lead: 0.25 }, { t: 0.4, lead: 0.35 }, { t: 0.6, lead: 0.2 });
      else if (k === 1) { sweepOf(T, 1); const U = this.pick(P.x, P.y, T); if (U) sweepOf(U, -1); }
      else { this.queue.push({ t: 0, lead: 0.1 }, { t: 0.26, lead: 0.3 }); this.vcd = Math.min(this.vcd, 0.8); }
      this.cd = rr(1.0, 1.4); this.pending = true; Audio2.play('bossRoar', 1.5);
    }
  }
  crawlers(G) { return G.enemies.filter(e => e instanceof HeadCrawler && !e.dead).length; }
  // ---- its own moves, in turn; one that can't be done now is passed over
  special(G, d) {
    const L = this.stage === 1 ? ['burrow'] : this.stage === 2 ? ['grab', 'flood', 'burrow', 'detach'] : ['flood', 'grab', 'burrow', 'detach'];
    for (let k = 0; k < L.length; k++) {
      const s = L[(this.spI + k) % L.length];
      if (this.trySpecial(G, s, d)) { this.spI = (this.spI + k + 1) % L.length; this.spCd = this.stage === 1 ? rr(6, 8) : this.stage === 2 ? rr(4.2, 5.6) : rr(3.2, 4.4); this.cd = Math.max(this.cd, 0.5); return true; }
    }
    this.spCd = 1; return false;
  }
  trySpecial(G, s, d) {
    const P = G.player, st = this.stage - 1;
    if (s === 'burrow') {                                                  // a neck dives into the floor and comes at him under it
      const n = this.stage >= 3 ? 2 : 1, free = this.tent.filter(T => T.ready && T.head).sort((a, b) => Math.hypot(a.anchor().x - P.x, a.anchor().y - P.y) - Math.hypot(b.anchor().x - P.x, b.anchor().y - P.y));
      if (!free.length) return false;
      free.slice(0, n).forEach((T, i) => {
        const a = T.anchor(), aa = Math.atan2((P.y - a.y) / YK, P.x - a.x) + (i ? 0.6 : 0), D = Math.min(T.groundReach(a) * 0.5, Math.max(20, Math.hypot(P.x - a.x, (P.y - a.y) / YK) - 20));
        T.dig = { v: [95, 108, 120][st], dur: [1.7, 1.9, 2.1][st] + i * 0.4, tell: [0.55, 0.48, 0.42][st], dmg: 18 }; T.dig.hold = T.dig.dur + T.dig.tell + 1.6;
        T.lash(a.x + Math.cos(aa) * D, a.y + Math.sin(aa) * D * YK, { rear: 0.34 + i * 0.15, lie: 9, dmg: 0, hitR: 0 });
      });
      Audio2.play('growl', 0.55); return true;
    }
    if (s === 'flood') {                                                   // the flood: only toward him, when he is out in front of it
      if (P.y < this.y + 40 || d > 330) return false;
      this.state = 'flood'; this.t = 0; this.flood = { wind: this.stage >= 3 ? 0.75 : 0.9, n: this.stage >= 3 ? 2 : 1, done: 0 }; Audio2.play('retch', 0.9); Audio2.play('growl', 0.5); this.sqv -= 0.8; return true;
    }
    if (s === 'grab') {                                                    // a neck rears and lunges at him, jaws wide, to take him up
      const T = this.pick(P.x, P.y); if (!T || !T.head) return false;
      T.grabbing = true; T.lash(P.x, P.y, { rear: this.stage >= 3 ? 0.62 : 0.75, lie: 1.1, dmg: 0, hitR: 13 }); Audio2.play('shriek', 0.7); Audio2.play('growl', 0.45); return true;
    }
    if (s === 'detach') {                                                  // a head tears itself off its neck and crawls at him
      if (this.crawlers(G) >= (this.stage >= 3 ? 3 : 2)) return false;
      const T = this.tent.find(T => T.ready && T.head && T.n === T.n0); if (!T) return false;
      T.detach(G); return true;
    }
    return false;
  }
  // the flood: it convulses, the maw opens on the torrent, and the wave goes out (two in the last stage, the gaps moved)
  floodTick(dt, G) {
    const F = this.flood, M = this.maw, m = this.mouth(); this.conv = 1; this.fric(dt, 0.01);
    M.gape = damp(M.gape, this.t < F.wind ? 0.5 : 1, 8, dt); M.bile = this.t > F.wind * 0.5 ? 1 : 0;
    if (rnd() < dt * 12) Bile.drop(m.x + rr(-4, 4), m.y, m.z, rr(-20, 20), rr(4, 24), rr(0, 20), 0.35);
    if (F.done < F.n && this.t >= F.wind + F.done * 1.25) { this.launchWave(G, F.done); F.done++; }
    if (this.t > F.wind + (F.n - 1) * 1.25 + 0.7) { this.state = 'idle'; this.t = 0; this.cd = 0.6; this.flood = null; if (this.stage >= 3) this.pending = true; }
  }
  launchWave(G, i) {
    const P = G.player, q = this.room || (Gen.floor ? Gen.roomAt(this.x, this.y) : null), xa = q ? q.x0 + 8 : this.x - 320, xb = q ? q.x1 - 8 : this.x + 320;
    const y0 = this.y + this.C.foot[1] + 6, end = q ? q.y1 - 4 : this.y + 330, gw = this.stage >= 3 ? 40 : 48, m = this.mouth();
    let g1 = i === 0 ? P.x + (rnd() < 0.5 ? 1 : -1) * rr(50, 110) : this.lastGap + (rnd() < 0.5 ? 1 : -1) * rr(120, 180);
    if (g1 < xa + 40 || g1 > xb - 40) g1 = i === 0 ? P.x - (g1 - P.x) : this.lastGap - (g1 - this.lastGap);
    g1 = clamp(g1, xa + 40, xb - 40); this.lastGap = g1;
    let g2 = g1; for (let k = 0; k < 20 && Math.abs(g2 - g1) < 140; k++) g2 = rr(xa + 40, xb - 40);
    addHazard(new FloodWave(G, { y: y0, v: this.stage >= 3 ? 96 : 84, end, xa, xb, gaps: [{ x: g1, w: gw }, { x: g2, w: gw }], dmg: 16 }));
    for (let k = 0; k < 26; k++) Bile.lob(m.x + rr(-3, 3), m.y, m.z, this.x + rr(-34, 34), y0 + rr(0, 10), rr(0.4, 1), 1);
    Audio2.play('vomit'); Audio2.play('splat', 0.6); Cam.shake(0.3); this.sqv -= 1.2;
  }
  // ---- the grab: it has him in its jaws, lifts him, shakes him and slams him down
  grabbed(G, T) {
    const P = G.player, a = Math.atan2(P.y - this.y, P.x - this.x); let sx = this.x + Math.cos(a) * 62, sy = this.y + Math.max(20, Math.sin(a) * 62);
    if (G.arena.blocked(sx, sy, 6)) { sx = P.x; sy = P.y; }
    this.grip = { T, t: 0, x0: P.x, y0: P.y, sx, sy }; BossCine.grip = true; this.scream = 0.5;
  }
  gripTick(dt, G) {
    const g = this.grip, T = g.T, P = G.player; g.t += dt;
    if (T.state !== 'hold' || T.gone || !P.alive || this.gone) return this.release(G, false);
    const t = g.t;
    if (t < 0.45) { const u = easeOutQuad(t / 0.45); T.hz = 4 + 40 * u; T.tx = lerp(g.x0, g.sx, u); T.ty = lerp(g.y0, g.sy, u); }
    else if (t < 0.8) { T.hz = 44 + Math.sin(t * 40) * 2.5; if (G.frame % 6 === 0) Blood.drop(P.x, P.y, P.z + 14, rr(-30, 30), rr(-10, 20), rr(10, 40), 0.3); }
    else if (t < 0.92) T.hz = 44 * (1 - (t - 0.8) / 0.12);
    else return this.release(G, true);
    const tip = T.nodes[T.n - 1]; P.x = tip.x; P.y = tip.y + 3; P.z = Math.max(0, tip.z - 15); P.vx = P.vy = 0; P.state = 'hurt'; P.t = 0;
    BossCine.grip = true;
  }
  release(G, slam) {
    const g = this.grip, T = g.T, P = G.player; this.grip = null; BossCine.grip = false; P.z = 0;
    if (T.state === 'hold') { T.state = 'lie'; T.t = 0; T.lieT = 1.0; T.hz = 0; }
    if (slam && P.alive) {
      const a = Math.atan2(P.y - this.y, P.x - this.x);
      P.hurt(G, 24, a); Cam.shake(0.8); G.hitstop = Math.max(G.hitstop, 7); RamFX.blow(G, P.x, P.y, 0.8, { life: 8 }); Audio2.play('slam'); Audio2.play('hitHeavy');
      Blood.spray(P.x, P.y, 6, a, 1, 20, 160); Light.flash(P.x, P.y - 8, 60, '255,200,150', 0.15);
    }
  }
  update(dt, G) { super.update(dt, G); if (this.grip) this.gripTick(dt, G); }
  die(G, A, cut, away) { if (this.grip) this.release(G, false); super.die(G, A, cut, away); }
  // between stages: it can't be hurt. It convulses, tears open with a howl that throws the knight back, vomits high in the
  // air, more heads push up through its skin and more necks come out; lesser things are called in.
  shift(dt, G, d, ang) {
    const P = G.player, F = this.C.foot; this.fric(dt, 0.001); this.conv = 1;
    if (G.frame % 4 === 0) Blood.spray(this.x + rr(-F[0], F[0]) * 0.7, this.y, rr(10, 60), rr(0, TAU), 1, 3, 90);
    if (this.t > 0.85 && !this.roared) {
      this.roared = true; this.scream = 1.2; Cam.shake(1); Audio2.play('bossRoar', 0.75); Audio2.play('gore', 0.6); G.hitstop = Math.max(G.hitstop, 8);
      RamFX.roar(G, this.x, this.y, 190, 1.2); Light.flash(this.x, this.y - 40, 160, '255,140,70', 0.45);
      if (d < 170) { P.vx += Math.cos(ang) * 420; P.vy += Math.sin(ang) * 420; }
      for (let k = 0; k < 14; k++) Gore.chunk(this.x + rr(-30, 30), this.y + 4, rr(10, 50), rr(0, TAU), rr(60, 200), { bleed: 0.9 });
      Blood.spray(this.x, this.y, 30, -Math.PI / 2, 1.4, 60, 200, { vzMin: 120, vzMax: 280 });
      for (const f of this.faces) if (f.stage === this.stage) { f.em = 0.02; f.em0 = bv(0.5, 1.2); }
      const m = this.mouth(); for (let q = 0; q < 2 + this.stage * 2; q++) { const gx = P.x + rr(-120, 120), gy = P.y + rr(-90, 90); for (let k = 0; k < 16; k++) Bile.lob(m.x, m.y, m.z + 8, gx + rr(-7, 7), gy + rr(-5, 5), rr(0.5, 1.4), 1.2); }      // it throws up gouts of it, all round him
      // what it calls: a bloater and demons (II); crawling heads, a gullet and a demon (III)
      const mk = this.stage === 2 ? (x, y, k) => k === 0 ? new Bloater(x, y) : new Demon(x, y, { hp: 46 })
        : (x, y, k) => k < 2 ? new HeadCrawler(x, y) : k === 2 ? new Gullet(x, y, { hp: 40 }) : new Demon(x, y, { hp: 46 });
      this.summon(G, (x, y, k) => { const e = mk(x, y, k); e.cd = rr(0.8, 1.6); return e; }, this.stage === 2 ? 3 : 4, 90, 150);
      this.growT = 0.5;
    }
    if (this.roared && this.tent.length < this.cap()) { this.growT -= dt; if (this.growT <= 0) { this.growT = 0.25; this.sprout(G); } }
    if (this.t > 2.3) { this.state = 'idle'; this.t = 0; this.cd = 0.6; this.vcd = 2.2; this.spCd = 1.6; this.regrow = []; }
  }
  // the heads are in the sheet; where one has come out on its neck (or is tearing out, or the skin is closing over the place
  // again) a raw hole is painted over it
  faces_(S) {
    const K = this.K, p = this.pt;
    for (const f of this.faces) {
      const q = p.faces[f.k]; if (q[5] < 0.3) continue;              // (turned away round the back of it)
      const R = f.R * 0.95; let r = 0;
      if (f.T && f.T.state === 'wake') r = R * clamp(1 - f.wake / (f.wake0 || 0.5), 0.2, 1) + (Game.frame % 4 < 2 ? 0.4 : 0);
      else if (f.T || f.hole > 0) r = R;
      else if (f.up && f.em < 1) r = R * (1 - f.em);
      if (r > 0.9) paintHole(S, K.FX + q[3], K.FY + q[4], r * (0.5 + 0.5 * q[5]), r * 1.05);
    }
  }
  // sunk in its pool: only what stands above the floor is drawn, the black stuff closing round it at the floor line
  draw(c) {
    if (this.sink <= 0.002) return super.draw(c);
    this.render(); const K = this.K, sk = Math.round(this.sink * this.C.top), x = Math.round(this.x) + (this.jitter > 0 ? (Game.frame % 2 ? 1 : -1) : 0), y = Math.round(this.y - this.z), hh = K.FY + 1 - sk;
    if (hh > 0) c.drawImage(this.skin.cv, 0, 0, K.W, hh, x - K.FX, y - K.FY + sk, K.W, hh);
    // the meniscus round it where it stands out of the pool: a lip of the stuff, lit along its top
    const zb = this.skin.zb, r = clamp(hh - 1, 0, K.H - 1); let a = -1, b = -1;
    for (let i = 0; i < K.W; i++) if (zb[r * K.W + i]) { if (a < 0) a = i; b = i; }
    if (a >= 0) {
      const x0 = x - K.FX + a - 3, w = b - a + 7, wob = Math.round(Math.sin(this.poolT * 5) * 0.6);
      c.fillStyle = BILEC.ink; c.fillRect(x0, y - 1 + wob, w, 4); c.fillStyle = BILEC.body; c.fillRect(x0 + 1, y + wob, w - 2, 2);
      c.fillStyle = BILEC.lit; c.fillRect(x0 + 1, y + wob - 1, Math.round(w * 0.4), 1); c.fillStyle = BILEC.hi; c.fillRect(x0 + 2, y + wob - 1, 1, 1);
    }
  }
  // its pool (asleep, and for a while after it rises): a wide flat ellipse of the black stuff, an oily lit lip, rings running out
  drawShadow(c) {
    if (this.poolA > 0.01) {
      const x = Math.round(this.x), y = Math.round(this.y + 2), rx = 58, ry = 17, t = this.poolT;
      c.globalAlpha = Math.min(1, this.poolA * 1.4);
      for (let j = -ry - 1; j <= ry + 1; j++) { const hw = Math.round((rx + 1) * Math.sqrt(Math.max(0, 1 - (j / (ry + 1.5)) ** 2))); c.fillStyle = BILEC.ink; c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
      for (let j = -ry; j <= ry; j++) {
        const hw = Math.round((rx - 1) * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))); if (hw <= 0) continue;
        c.fillStyle = j > ry * 0.4 ? BILEC.shade : BILEC.body; c.fillRect(x - hw, y + j, hw * 2 + 1, 1);
        if (j < -ry * 0.3) { c.fillStyle = BILEC.lit; c.fillRect(x - hw, y + j, Math.max(1, Math.round(hw * 0.35)), 1); }
      }
      // rings spreading from it (faster as it rises), and a bubble swelling now and then
      const fast = this.rising >= 0 && this.rising < 2 ? 3 : 1;
      for (let k = 0; k < 3; k++) {
        const u = ((t * 0.35 * fast + k / 3) % 1), R = 22 + u * (rx - 26), n = Math.ceil(R * 4); c.fillStyle = '#2c2a28';
        for (let j = 0; j < n; j++) { if ((j >> 1) % 3 === 0) continue; const a = j / n * TAU; c.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * (ry / rx)), 1, 1); }
      }
      const nb = 1 + Math.round((this.boil || 0) * 7);
      for (let q = 0; q < nb; q++) {
        const sp = 0.7 + q * 0.37, bp = (t * sp + q * 0.31) % 1, cyc = Math.floor(t * sp + q * 0.31), bx = x + Math.round(Math.sin(cyc * 2.3 + q * 1.9) * 44), by = y + Math.round(Math.cos(cyc * 1.7 + q * 2.6) * 11);
        if (bp < 0.24) { const r = bp < 0.16 ? 1 + Math.round(bp / 0.16 * (q % 2 ? 2 : 3)) : 0; if (r) { c.fillStyle = BILEC.ink; c.fillRect(bx - r - 1, by - r, r * 2 + 3, r * 2 + 1); c.fillStyle = '#26242a'; c.fillRect(bx - r, by - r + 1, r * 2 + 1, r * 2 - 1); c.fillStyle = BILEC.hi; c.fillRect(bx - r, by - r + 1, 1, 1); } else { c.fillStyle = BILEC.lit; c.fillRect(bx - 3, by, 1, 1); c.fillRect(bx + 3, by, 1, 1); c.fillRect(bx, by - 2, 1, 1); } }
      }
      c.globalAlpha = 1;
    }
    if (this.sink < 0.5) super.drawShadow(c); else for (const T of this.tent) T.drawShadow(c);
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
// the arms for a look: coiled at rest with the knight far off; uncoiling and feeling along the floor at him as he comes near;
// gathering and lashing (he can't be hurt); spent, snapping back; again from the other side, against the wall
TESTS.limbs = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 200, py: 500 }); this.label = 'TEST  the monolith\'s arms'; this.sub = 'coiled; feeling for him; the S gathered, the lash run out, the slap; spent and snapped back';
  this.player.invuln = true; const m = new Monolith(480, 400, { hp: 999 }); this.enemies.push(m); m.cd = 99; m.vcd = 99; this.camPin = { x: 430, y: 440 };
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 }; aimAt(m.x, m.y - 20); m.vcd = 99; if (t < 6.4) m.cd = 99;
    if (t > 3 && t < 6) goTo(340, 480);
    at(6.4, 'lash', () => { m.cd = 0; });
    if (t > 7.2 && t < 9) m.cd = 99;
    if (t > 9 && t < 11) goTo(620, 470);
    at(11.2, 'lash2', () => { m.cd = 0; });
    if (t > 11.6) m.cd = 99;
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

// ------------------------------------------------------------------ a run's bosses: tougher, and waiting for him
// (Gen.bosses is gen.js's; each is made a quarter stronger and asleep: no bar, no fight until its entrance has played)
for (const bs of Gen.bosses) {
  const make0 = bs.make;
  bs.make = (x, y, d) => { const e = make0(x, y, d); if (e && e.boss) { e.hp = e.maxHp = Math.round(e.maxHp * 1.25); e.engaged = false; if (e.slumber) e.slumber(); } return e; };
}
BossCine.install();

// ------------------------------------------------------------------ boss tests
// a floor's boss chamber, the knight put down outside its way in: he walks in and the entrance plays (the ram, then the monolith)
const introTest = (depth, seed, label) => function ({ S, press, aimAt, goTo, at }) {
  this.level = null; this.enterFloor(depth, seed); this.player.invuln = true;
  const q = Gen.floor.rooms.find(q => q.kind === 'boss'), P = this.player, b = q.enemies.find(e => e.boss);
  P.x = q.aisle; P.y = q.y1 + 34; this.snap(); Cam.snap(P.x, P.y - 14);
  this.label = label; this.sub = 'the grate, the bars, the camera to it, its waking and its name; then the fight';
  TESTS.bot.call(this, S, press, aimAt, goTo, { range: 30 }); const bot = this.scriptTick;
  this.scriptTick = t => { if (!this.cine && !b.engaged) { aimAt(P.x, P.y - 40); goTo(q.aisle, q.y1 - 60); return; } bot(t); };
};
TESTS.bossintro = introTest(4, 'bi', 'TEST  the ram\'s entrance');
TESTS.bossintro2 = introTest(8, 'bi', 'TEST  the monolith\'s entrance');

// ------------------------------------------------------------------ fair fights (a bot that can be hurt, dodging by the tells)
// The knight is not made immortal here: he reads each tell (the smash's wind-up, the leap's mark, a charge's lane, a falling
// stone's ring, a shock ring coming, a lash's mark, the grab, the flood's gaps, a burrow's bulge) and rolls or steps clear, and
// hits back when he can. `this.duel` counts what he took and how often he went down (the lab refills him): a fight that a
// simple bot can win without going down is fair, if not easy.
function duelBot(b, S, press, aimAt, goTo) {
  const G = this, D = this.duel = { took: 0, downs: 0, rolls: 0, hits: 0, won: false, t: 0 }; let next = 0, last = G.player.hp, side = 1;
  const away = (P, x, y) => { const a = Math.atan2(P.y - y, P.x - x); return { x: Math.cos(a), y: Math.sin(a) }; };
  this.scriptTick = t => {
    const P = G.player; S.move = { x: 0, y: 0 }; D.t = t;
    if (P.hp > last + 40) D.downs++; else if (P.hp < last) D.took += last - P.hp; last = P.hp;
    if (b.dead) { D.won = D.won || t; return; }
    if (G.cine || b.engaged === false) return;
    let mv = null, roll = null;                                            // a step to take, a roll to make
    const flee = (x, y, k = 1) => { const v = away(P, x, y); mv = { x: (mv ? mv.x : 0) + v.x * k, y: (mv ? mv.y : 0) + v.y * k }; };
    if (b instanceof Ram) {
      const dB = Math.hypot(P.x - b.x, P.y - b.y);
      if (b.state === 'attack') {
        const an = b.P.anim.attack, K = b.P.json.animations.attack.keys, sf = K ? K.indexOf(b.P.json.strike.key) : b.P.json.strike.frame, tts = an.starts[sf] - b.t;
        const ex = b.x + Math.cos(b.lock) * 36, ey = b.y + Math.sin(b.lock) * 30;
        if (Math.hypot(P.x - ex, P.y - ey) < 52 && tts > -0.02) { if (tts < 0.2) roll = away(P, ex, ey); else flee(ex, ey); }
      }
      if (b.state === 'leapWind' || b.state === 'leap') {
        const dd = Math.hypot(P.x - b.tx, (P.y - b.ty) * 1.25);
        if (dd < 58) { flee(b.tx, b.ty, 2); if (b.state === 'leap' && b.airT - b.t < 0.22) roll = away(P, b.tx, b.ty); }
      }
      if (b.state === 'wind' || b.state === 'charge' || b.state === 'skid') {
        const c = Math.cos(b.lock), s = Math.sin(b.lock), ax = P.x - b.x, ay = P.y - b.y, along = ax * c + ay * s, perp = -ax * s + ay * c;
        if (along > -10 && Math.abs(perp) < 30) { const sg = perp >= 0 ? 1 : -1; mv = { x: -s * sg, y: c * sg }; if (b.state === 'charge' && along < 90) roll = mv; }
      }
      if (b.state === 'stomp' && dB < 46) flee(b.x, b.y);
      if (b.state === 'roar' && dB < 90) flee(b.x, b.y);
    } else {
      for (const T of b.tent) {
        if ((T.state === 'rear' || T.state === 'strike') && Math.hypot(T.tx - P.x, (T.ty - P.y) * 1.2) < T.hitR + P.r + 8) {
          if (T.state === 'strike' || T.t > T.rearT - 0.2) roll = away(P, b.x, b.y), roll = { x: -roll.y * side, y: roll.x * side }; else flee(T.tx, T.ty);
        }
        if ((T.state === 'wind' || T.state === 'sweep') && Math.hypot(P.x - b.x, P.y - b.y) < T.sR + 40) { flee(b.x, b.y, 2); if (T.state === 'sweep' || T.t > T.windT - 0.15) roll = away(P, b.x, b.y); }
      }
      if (b.state === 'convulse' || b.state === 'vomit') { const v = away(P, b.x, b.y); mv = { x: -v.y * side, y: v.x * side }; }
    }
    // a wet puddle eats at him: step to the driest side
    const wet = (x, y) => Bile.pools.reduce((m, q) => q.fresh < BilePool.HURT ? Math.max(m, q.depth(x, y)) : m, 0);
    if (wet(P.x, P.y) > 0.2) { let best = null, bw = 9; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, w = wet(P.x + Math.cos(a) * 22, P.y + Math.sin(a) * 22); if (w < bw) { bw = w; best = a; } } if (best !== null) mv = { x: Math.cos(best) * 2 + (mv ? mv.x : 0), y: Math.sin(best) * 2 + (mv ? mv.y : 0) }; }
    for (const h of G.hazards) {
      if (h instanceof RamRock && h.state === 'fall' && h.dmg > 0 && h.t > -0.1 && Math.hypot(P.x - h.x, (P.y - h.y) / 0.7) < h.R + P.r + 10) { flee(h.x, h.y, 2); if (h.T - h.t < 0.2) roll = away(P, h.x, h.y); }
      if (h instanceof ShockRing) { const e = Math.hypot(P.x - h.x, (P.y - h.y) / 0.6), R = h.R; if (R < e && e - R < 38 && R < h.Rmax && R > h.r0 + 4) roll = { x: (h.x - P.x) / (e || 1), y: (h.y - P.y) / (e || 1) }; }
      if (h instanceof Burrow && (h.state === 'run' || h.state === 'tell')) { const dd = Math.hypot(P.x - h.x, P.y - h.y); if (dd < 40) { const v = away(P, h.x, h.y); mv = { x: v.x - v.y * side, y: v.y + v.x * side }; } if (h.state === 'tell' && dd < 26 && h.t > h.tellT - 0.25) roll = away(P, h.x, h.y); }
      if (h instanceof FloodWave && !h.done && h.yy < P.y && P.y - h.yy < 90 && h.gapK(P.x) > 0.3) {
        let best = null; for (const g of h.gaps) if (!best || Math.abs(g.x - P.x) < Math.abs(best.x - P.x)) best = g;
        const tArr = (P.y - h.yy) / h.v, need = Math.abs(best.x - P.x) / 100;
        if (need < tArr - 0.1) mv = { x: Math.sign(best.x - P.x), y: 0.15 }; else if (P.y - h.yy < 16) roll = { x: 0, y: -1 };
      }
    }
    if (roll && !(P.state === 'roll' && P.t < 0.24)) { S.move = roll; press('roll'); D.rolls++; side = -side; return; }
    if (mv) { const m = Math.hypot(mv.x, mv.y) || 1; S.move = { x: mv.x / m, y: mv.y / m }; }
    // otherwise: go at the nearest thing that can be hit (adds near him first, then the boss or a neck lying open) and cut
    const es = G.enemies.filter(e => !e.dead && !e.untargetable && e !== b && Math.hypot(e.x - P.x, e.y - P.y) < 70);
    const tg = es.sort((u, v) => Math.hypot(u.x - P.x, u.y - P.y) - Math.hypot(v.x - P.x, v.y - P.y))[0] || b;
    const reach = tg === b ? (b instanceof Ram ? b.r + 16 : 40) : tg.r + 16, dd = tg === b && !(b instanceof Ram) ? Math.hypot(P.x - b.x, (P.y - b.y) / YK) : Math.hypot(tg.x - P.x, tg.y - P.y);
    aimAt(tg.x, tg.y - 10);
    const busy = b instanceof Ram ? (b.state === 'attack' || b.state === 'leapWind' || b.state === 'leap' || b.state === 'charge' || b.state === 'stomp') : (b.state === 'convulse' || b.state === 'vomit');
    if (busy && tg === b && !(b instanceof Ram)) return;                   // (the stream: keep moving across it, don't stand and cut)
    if (!mv) { if (dd > reach) { if (tg === b && !(b instanceof Ram)) goTo(b.x + (P.x < b.x ? -30 : 30), b.y + 30); else if (!busy || dd > 90) goTo(tg.x, tg.y); } }
    if (dd < reach + 8 && t > next && P.state !== 'roll') { press('attack'); next = t + 0.22; }
  };
}
TESTS.ramduel = function ({ S, press, aimAt, goTo }) {
  this.enterDungeon({ px: 480, py: 540 }); this.label = 'TEST  the ram, fought fair'; this.sub = 'a bot that can be hurt: rolls the smash, clears the leap\'s mark, steps out of the charge\'s lane, rolls through the rings';
  const b = new Ram(480, 380); this.enemies.push(b); duelBot.call(this, b, S, press, aimAt, goTo);
};
TESTS.blobduel = function ({ S, press, aimAt, goTo }) {
  this.enterDungeon({ px: 480, py: 540 }); this.label = 'TEST  the monolith, fought fair'; this.sub = 'a bot that can be hurt: rolls the lashes and the grab, takes the flood\'s gaps, outruns the burrow';
  const b = new MonolithBoss(480, 352); this.enemies.push(b); duelBot.call(this, b, S, press, aimAt, goTo);
};
// the new moves one after another, for a look at them (the boss is put in its last stage; the knight stands and takes it)
TESTS.rammoves = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 520 }); this.label = 'TEST  the ram\'s moves'; this.sub = 'the leap at his mark; a charge off the wall, stones down; the stomp\'s rings; the roar brings the vault down';
  const b = new Ram(480, 400); b.stage = 3; b.hp = b.maxHp * 0.3; b.speed = RAMST[3].speed; b.state = 'chase'; b.cd = b.leapCd = b.chargeCd = b.stompCd = b.roarCd = 99; this.enemies.push(b);
  const P = this.player, ang = () => Math.atan2(P.y - b.y, P.x - b.x), free = () => ['chase', 'idle'].includes(b.state);
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(b.x, b.y - 20); b.cd = b.leapCd = b.chargeCd = b.stompCd = b.roarCd = 99;
    at(0.8, 'leap', () => b.startLeap(this));
    if (t > 1.2 && t < 2.6) goTo(560, 470);
    P.hp = Math.max(P.hp, 50);
    at(4.0, 'apart', () => { b.state = 'chase'; b.x = 470; b.y = 450; b.vx = b.vy = 0; P.x = 330; P.y = 520; P.vx = P.vy = 0; });
    at(4.3, 'charge', () => { b.state = 'wind'; b.t = 0; b.lock = -Math.PI / 2 - 0.15; b.bounces = 0; });
    at(9, 'stomp', () => { if (free()) { b.state = 'stomp'; b.t = 0; b.slams = 0; } });
    at(12.5, 'roar', () => { if (free()) { b.state = 'roar'; b.t = 0; b.roared = false; } });
  };
};
// the ram's blows one after another, the camera held on them (he can't be hurt): the smash's crater; the leap, its shade and
// its landing; a charge into the wall; the stomp's heaving rings; the roar's pressure; stones down out of the vault
TESTS.ramfx = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 505 }); this.label = 'TEST  the ram\'s blows'; this.sub = 'smash, leap, charge into the wall, stomp, roar, stones from the vault';
  const b = new Ram(480, 450); b.stage = 3; b.hp = b.maxHp * 0.3; b.speed = RAMST[3].speed; b.state = 'chase'; this.enemies.push(b); this.player.invuln = true; this.camPin = { x: 470, y: 470 };
  const P = this.player, G = this, hold = () => { b.cd = b.leapCd = b.chargeCd = b.stompCd = b.roarCd = 99; }, put = (x, y) => { b.x = x; b.y = y; b.vx = b.vy = 0; b.state = 'chase'; b.t = 0; };
  hold();
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(b.x, b.y - 20); hold(); P.hp = Math.max(P.hp, 60);
    at(0.4, 'smash', () => b.startSmash(Math.atan2(P.y - b.y, P.x - b.x)));
    at(2.3, 'leap', () => { put(420, 430); P.x = 540; P.y = 500; b.startLeap(G); });
    at(5.0, 'charge', () => { put(540, 470); P.x = 690; P.y = 472; G.camPin = { x: 610, y: 470 }; b.state = 'wind'; b.t = 0; b.lock = 0; b.bounces = 2; });
    at(8.4, 'stomp', () => { put(480, 450); P.x = 480; P.y = 540; G.camPin = { x: 480, y: 460 }; b.state = 'stomp'; b.t = 0; b.slams = 0; });
    at(11.6, 'roar', () => { put(480, 450); b.state = 'roar'; b.t = 0; b.roared = false; });
    at(13.4, 'rocks', () => { for (let k = 0; k < 5; k++) dropRock(G, 400 + k * 38, 520 + (k % 2) * 16, k * 0.18, { dmg: 0, big: k % 2 === 0 }); });
  };
};
TESTS.blobmoves = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 500 }); this.label = 'TEST  the monolith\'s moves'; this.sub = 'a neck under the floor; the flood and its gaps; the grab and the slam; a head torn free to crawl';
  const b = new MonolithBoss(480, 352); b.stage = 2; b.hp = b.maxHp * 0.6; b.cd = 99; b.vcd = 99; b.spCd = 99; this.enemies.push(b);
  const P = this.player, G = this, sp = n => () => { b.state = 'idle'; b.cd = 0; b.trySpecial(G, n, Math.hypot(P.x - b.x, (P.y - b.y) / YK)); };
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; aimAt(b.x, b.y - 30); b.cd = Math.max(b.cd, 2); b.vcd = 99; b.spCd = 99; P.hp = Math.max(P.hp, 60);
    at(1.4, 'burrow', sp('burrow'));
    if (t > 2.4 && t < 3.6) S.move = { x: 1, y: 0.2 };
    at(6.2, 'flood', sp('flood')); const w = this.hazards.find(h => h instanceof FloodWave); if (w && t > 7 && t < 9) goTo(w.gaps[0].x, 500);
    if (t > 9.4 && t < 10.4) goTo(500, 440); at(10.5, 'grab', sp('grab'));
    at(14.5, 'detach', sp('detach'));
  };
};
