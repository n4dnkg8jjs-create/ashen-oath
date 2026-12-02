// LIGHTING — CPU lightmap with raycast soft shadows, dithered quantization,
// emissive pass and cheap bloom. Looks like hand-dithered pixel-art light.
'use strict';

const Lighting = {
  LW: W / 2, LH: H / 2,
  buf: null, img: null,
  emis: null, emisCtx: null, bloomSmall: null,
  bayer: [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16),
  LEVELS: 9,
  init() {
    this.buf = new Float32Array(this.LW * this.LH * 3);
    this.emis = makeCanvas(W, H); this.emisCtx = this.emis.getContext('2d');
    this.bloomSmall = makeCanvas(W / 4, H / 4);
    const bctx = this.bloomSmall.getContext('2d'); bctx.imageSmoothingEnabled = true;
    this.bloomMid = makeCanvas(W / 2, H / 2);
    this.bloomMid.getContext('2d').imageSmoothingEnabled = true;
    // vignette
    this.vignette = makeCanvas(W, H);
    const v = this.vignette.getContext('2d');
    const g = v.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(5,3,8,0.75)');
    v.fillStyle = g; v.fillRect(0, 0, W, H);
    this.bayerQ = new Float32Array(16);
    for (let i = 0; i < 16; i++) this.bayerQ[i] = this.bayer[i];
  },

  // visibility grid for a light (8px cells), cached for static lights
  computeVis(L, level) {
    const CS = 8;
    const n = Math.ceil(L.r / CS) + 1;
    const size = n * 2 + 1;
    const gx0 = Math.floor(L.x / CS) * CS - n * CS, gy0 = Math.floor(L.y / CS) * CS - n * CS;
    const vis = new Float32Array(size * size);
    const lx = L.x, ly = L.y;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      let px = gx0 + i * CS, py = gy0 + j * CS;
      const dx0 = px - lx, dy0 = py - ly;
      if (dx0 * dx0 + dy0 * dy0 > (L.r + CS * 2) * (L.r + CS * 2)) { vis[j * size + i] = 0; continue; }
      // points on a wall face are treated as lit from their base
      let tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      let endSkip = 5;
      if (level.isWall(tx, ty)) {
        if (!level.isWall(tx, ty + 1)) { py = (ty + 1) * TILE - 1; endSkip = 1; }
        else if (!level.isWall(tx, ty + 2) && py > ty * TILE + 10) { py = (ty + 2) * TILE - 1; endSkip = 1; }
      }
      const dx = px - lx, dy = py - ly;
      const d = Math.sqrt(dx * dx + dy * dy);
      let v = 1;
      if (d > 6) {
        const steps = Math.ceil(d / 3);
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          if (t * d < 4 || (1 - t) * d < endSkip) continue;
          if (level.isWall(Math.floor((lx + dx * t) / TILE), Math.floor((ly + dy * t) / TILE))) { v = 0; break; }
        }
      }
      vis[j * size + i] = v;
    }
    return { vis, gx0, gy0, size, CS };
  },

  render(scene, out, level, lights, camX, camY, ambient, time) {
    const LW = this.LW, LH = this.LH, buf = this.buf;
    // ambient
    const ar = ambient[0], ag = ambient[1], ab = ambient[2];
    for (let i = 0; i < LW * LH; i++) { buf[i * 3] = ar; buf[i * 3 + 1] = ag; buf[i * 3 + 2] = ab; }
    for (const L of lights) {
      const R = L.r;
      if (L.x + R < camX || L.x - R > camX + W || L.y + R < camY || L.y - R > camY + H) continue;
      let inten = L.i;
      if (L.flick) {
        const t = time * 9 + L.seed;
        inten *= 1 + (Math.sin(t) * 0.04 + Math.sin(t * 2.7 + 1) * 0.035 + Math.sin(t * 6.3) * 0.025) * L.flick;
      }
      let V = null;
      if (L.shadow && level) {
        if (L.static) { if (!L.vis) L.vis = this.computeVis(L, level); V = L.vis; }
        else V = this.computeVis(L, level);
      }
      const cr = L.col[0] * inten, cg = L.col[1] * inten, cb = L.col[2] * inten;
      const x0 = Math.max(0, Math.floor((L.x - R - camX) / 2)), x1 = Math.min(LW - 1, Math.ceil((L.x + R - camX) / 2));
      const y0 = Math.max(0, Math.floor((L.y - R - camY) / 2)), y1 = Math.min(LH - 1, Math.ceil((L.y + R - camY) / 2));
      const invR2 = 1 / (R * R);
      for (let cy = y0; cy <= y1; cy++) {
        const wy = camY + cy * 2 + 1;
        const dy = wy - L.y;
        for (let cx = x0; cx <= x1; cx++) {
          const wx = camX + cx * 2 + 1;
          const dx = wx - L.x;
          const d2 = (dx * dx + dy * dy) * invR2;
          if (d2 >= 1) continue;
          let f = 1 - d2; f = f * f;
          if (V) {
            const gx = (wx - V.gx0) / V.CS, gy = (wy - V.gy0) / V.CS;
            const ix = Math.floor(gx), iy = Math.floor(gy);
            if (ix < 0 || iy < 0 || ix >= V.size - 1 || iy >= V.size - 1) continue;
            const fx = gx - ix, fy = gy - iy, s = V.size, vv = V.vis;
            const a = vv[iy * s + ix], b = vv[iy * s + ix + 1], c = vv[(iy + 1) * s + ix], d = vv[(iy + 1) * s + ix + 1];
            const vis = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
            if (vis <= 0.001) continue;
            f *= vis;
          }
          const k = (cy * LW + cx) * 3;
          buf[k] += cr * f; buf[k + 1] += cg * f; buf[k + 2] += cb * f;
        }
      }
    }
    // composite: scene * dithered light
    const sctx = scene.getContext('2d', { willReadFrequently: true });
    const img = sctx.getImageData(0, 0, W, H);
    const d = img.data;
    const LV = this.LEVELS, bay = this.bayerQ;
    for (let y = 0; y < H; y++) {
      const row = (y >> 1) * LW;
      const by = (y & 3) * 4;
      for (let x = 0; x < W; x++) {
        const k = (row + (x >> 1)) * 3;
        const t = bay[by + (x & 3)];
        const p = (y * W + x) * 4;
        const lr = Math.min(1.12, Math.floor(buf[k] * LV + t) / LV);
        const lg = Math.min(1.08, Math.floor(buf[k + 1] * LV + t) / LV);
        const lb = Math.min(1.08, Math.floor(buf[k + 2] * LV + t) / LV);
        d[p] = d[p] * lr; d[p + 1] = d[p + 1] * lg; d[p + 2] = d[p + 2] * lb;
      }
    }
    out.putImageData(img, 0, 0);
  },

  // draw emissive canvas + bloom on top of the lit frame
  composeEmissive(out, bloomAmt) {
    const s = this.bloomSmall, sctx = s.getContext('2d');
    sctx.globalCompositeOperation = 'copy';
    sctx.drawImage(this.emis, 0, 0, s.width, s.height);
    const m = this.bloomMid, mctx = m.getContext('2d');
    mctx.globalCompositeOperation = 'copy';
    mctx.drawImage(s, 0, 0, m.width, m.height);
    out.save();
    out.imageSmoothingEnabled = true;
    out.globalCompositeOperation = 'lighter';
    out.globalAlpha = 0.55 * bloomAmt;
    out.drawImage(m, -2, -2, W + 4, H + 4);
    out.globalAlpha = 0.35 * bloomAmt;
    out.drawImage(s, -6, -6, W + 12, H + 12);
    out.restore();
    out.imageSmoothingEnabled = false;
    out.drawImage(this.emis, 0, 0);
  },
};
