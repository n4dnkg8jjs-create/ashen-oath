// Sprite pipeline: palette-indexed character grids -> canvases.
// Every sprite gets: base canvas, optional emissive canvas (pixels that glow
// through darkness), lazy flipped / white-flash / silhouette variants.
'use strict';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return c;
}

// legend: { char: paletteKey }. '.' and ' ' are transparent.
// opts.outline: paletteKey for an auto 1px outline (adds 1px border on all sides)
// opts.ox/oy: anchor in grid coords (before outline padding); defaults bottom-center
function buildSprite(rows, legend, opts = {}) {
  const gh = rows.length;
  let gw = 0;
  for (const r of rows) gw = Math.max(gw, r.length);
  const pad = opts.outline ? 1 : 0;
  const w = gw + pad * 2, h = gh + pad * 2;
  // pixel keys grid
  const keys = new Array(w * h).fill(null);
  for (let y = 0; y < gh; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const k = legend[ch];
      if (k === undefined) throw new Error('Unknown sprite char "' + ch + '" in row ' + y + ': ' + row);
      if (k === null) continue;
      keys[(y + pad) * w + (x + pad)] = k;
    }
  }
  if (opts.outline) {
    const ol = opts.outline;
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (keys[y * w + x]) continue;
      const n = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && keys[yy * w + xx] && keys[yy * w + xx] !== '__ol';
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) add.push(y * w + x);
    }
    for (const i of add) keys[i] = ol;
  }
  return spriteFromKeys(keys, w, h,
    opts.ox !== undefined ? opts.ox + pad : Math.floor(w / 2),
    opts.oy !== undefined ? opts.oy + pad : h - 1);
}

function spriteFromKeys(keys, w, h, ox, oy) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  let emis = null, eimg = null;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!k) continue;
    const rgb = PAL_RGB[k];
    if (!rgb) throw new Error('bad palette key ' + k);
    img.data[i * 4] = rgb[0]; img.data[i * 4 + 1] = rgb[1]; img.data[i * 4 + 2] = rgb[2]; img.data[i * 4 + 3] = 255;
    if (EMISSIVE.has(k)) {
      if (!eimg) { emis = makeCanvas(w, h); eimg = emis.getContext('2d').createImageData(w, h); }
      eimg.data[i * 4] = rgb[0]; eimg.data[i * 4 + 1] = rgb[1]; eimg.data[i * 4 + 2] = rgb[2]; eimg.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  if (emis) emis.getContext('2d').putImageData(eimg, 0, 0);
  return new Sprite(c, emis, w, h, ox, oy, keys);
}

class Sprite {
  constructor(canvas, emissive, w, h, ox, oy, keys) {
    this.c = canvas; this.e = emissive; this.w = w; this.h = h; this.ox = ox; this.oy = oy;
    this.keys = keys;
    this._flip = null; this._white = null; this._sil = {};
  }
  get flipped() {
    if (!this._flip) {
      const k2 = new Array(this.w * this.h);
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++)
        k2[y * this.w + x] = this.keys[y * this.w + (this.w - 1 - x)];
      this._flip = spriteFromKeys(k2, this.w, this.h, this.w - 1 - this.ox, this.oy);
      this._flip._flip = this;
    }
    return this._flip;
  }
  // solid color silhouette (for hit flash, shadows, afterimages)
  sil(color) {
    if (!this._sil[color]) {
      const c = makeCanvas(this.w, this.h);
      const ctx = c.getContext('2d');
      ctx.drawImage(this.c, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, this.w, this.h);
      this._sil[color] = c;
    }
    return this._sil[color];
  }
}

// Rotated sprite cache (nearest neighbour, crisp). pivot in sprite coords.
function buildRotations(spr, steps, px, py) {
  const out = [];
  const R = Math.ceil(Math.hypot(Math.max(px, spr.w - px), Math.max(py, spr.h - py))) + 1;
  const S = R * 2 + 1;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const ca = Math.cos(-a), sa = Math.sin(-a);
    const keys = new Array(S * S).fill(null);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - R, dy = y - R;
      // inverse map into source
      const sx = Math.round(dx * ca - dy * sa + px);
      const sy = Math.round(dx * sa + dy * ca + py);
      if (sx >= 0 && sy >= 0 && sx < spr.w && sy < spr.h) keys[y * S + x] = spr.keys[sy * spr.w + sx];
    }
    out.push(spriteFromKeys(keys, S, S, R, R));
  }
  return out;
}

// Split a sprite along a line (angle through point cx,cy, sprite coords).
// Returns [sideA, sideB] sprites with same size/anchor. Used for dismemberment.
function sliceSprite(spr, cx, cy, ang) {
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const a = new Array(spr.w * spr.h).fill(null), b = new Array(spr.w * spr.h).fill(null);
  for (let y = 0; y < spr.h; y++) for (let x = 0; x < spr.w; x++) {
    const k = spr.keys[y * spr.w + x];
    if (!k) continue;
    const d = (x - cx) * nx + (y - cy) * ny;
    // wound edge pixels become raw flesh/blood
    const edge = Math.abs(d) < 1.0;
    const kk = edge ? (Math.random() < 0.5 ? 'x3' : 'x2') : k;
    if (d < 0) a[y * spr.w + x] = kk; else b[y * spr.w + x] = kk;
  }
  return [spriteFromKeys(a, spr.w, spr.h, spr.ox, spr.oy), spriteFromKeys(b, spr.w, spr.h, spr.ox, spr.oy)];
}

// Draw a sprite with its anchor at (x,y). flip mirrors horizontally.
function drawSprite(ctx, spr, x, y, flip) {
  const s = flip ? spr.flipped : spr;
  ctx.drawImage(s.c, Math.round(x - s.ox), Math.round(y - s.oy));
}
function drawSpriteEmissive(ctx, spr, x, y, flip) {
  const s = flip ? spr.flipped : spr;
  if (s.e) ctx.drawImage(s.e, Math.round(x - s.ox), Math.round(y - s.oy));
}
