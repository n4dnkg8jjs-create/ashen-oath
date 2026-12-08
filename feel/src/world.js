// FEEL — the arena, built from the environment pack exactly as nature.json describes:
// ground by corner materials (grass / dirt / decay), raised plateaus by corner heights
// (FACE of the cell above, then TOP of the cell), standing props depth-sorted at their
// anchors. Collision and the cliff faces that blood sticks to come from the tiles' own pixels.
'use strict';

class Arena {
  // cols x rows cells of 32 px. o: { seed, cliff: 'dirt'|'rock'|'grass', raise(vx,vy) -> bool, mat(vx,vy) -> 0|1|2,
  //   trees, rocks, torches, bones, decor, tufts, chest }
  constructor(cols, rows, o = {}) {
    const T = 32; this.T = T; this.cols = cols; this.rows = rows; this.w = cols * T; this.h = rows * T;
    this.props = []; this.lights = []; this.circles = []; this.dun = o.dungeon || null; this.sky = (o.dungeon && o.dungeon.sky) || []; this.ambient = o.ambient || null;
    const seed = o.seed || 7, VW = cols + 1, VH = rows + 1;
    this.VW = VW; this.VH = VH;
    const nz = (x, y, f, p) => Math.sin(x * f + p + seed) * Math.cos(y * f * 0.87 - p * 1.3 + seed * 0.37);
    // ---------- corner heights (one cliff kind per arena) ----------
    const hg = new Uint8Array(VW * VH);
    const raise = this.dun ? (() => false) : o.raise || ((vx, vy) => vx <= 0 || vx >= cols || vy <= 1 || vy >= rows);
    for (let vy = 0; vy < VH; vy++) for (let vx = 0; vx < VW; vx++) hg[vy * VW + vx] = raise(vx, vy) ? 1 : 0;
    this.hg = hg;
    // ---------- corner materials ----------
    const mt = new Uint8Array(VW * VH);
    const matF = o.mat || ((vx, vy) => { const n = nz(vx, vy, 0.55, 0.2) * 0.7 + nz(vx, vy, 1.3, 2.1) * 0.3; return n > 0.05 ? 2 : n < -0.62 ? 0 : 1; });
    for (let vy = 0; vy < VH; vy++) for (let vx = 0; vx < VW; vx++) mt[vy * VW + vx] = matF(vx, vy);
    // grass never meets decay: any grass corner next to a decay corner (diagonals too) becomes dirt
    const fix = mt.slice();
    for (let vy = 0; vy < VH; vy++) for (let vx = 0; vx < VW; vx++) {
      if (mt[vy * VW + vx] !== 0) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = vx + dx, y = vy + dy;
        if (x >= 0 && y >= 0 && x < VW && y < VH && mt[y * VW + x] === 2) fix[vy * VW + vx] = 1;
      }
    }
    this.mt = fix;
    this.matAt = (x, y) => { const vx = clamp(Math.round(x / T), 0, cols), vy = clamp(Math.round(y / T), 0, rows); return fix[vy * VW + vx]; };
    this.paint(o);
    this.buildMasks();
    if (this.dun && this.dun.floor) this.cliffC = null;                          // (a generated floor: the floor, the tops and the faces (faceRuns) are kept)
    this.placeProps(o);
    // blood flows over a hidden micro-height field: gentle bumps + a drain toward the bottom-right
    // (nz is a sine in x times a cosine in y: the two are tabled once per column and per row, the same numbers, a lot faster)
    this.height = new Float32Array(this.w * this.h);
    const F3 = [[0.045, 0.3, 0.6], [0.11, 1.9, 0.25], [0.27, 4.1, 0.08]], SX = F3.map(([f, p]) => Float64Array.from({ length: this.w }, (_, x) => Math.sin(x * f + p + seed))), CY = F3.map(([f, p]) => Float64Array.from({ length: this.h }, (_, y) => Math.cos(y * f * 0.87 - p * 1.3 + seed * 0.37)));
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let v = SX[0][x] * CY[0][y] * 0.6 + SX[1][x] * CY[1][y] * 0.25 + SX[2][x] * CY[2][y] * 0.08;
      v += (x / this.w) * 0.25 + (y / this.h) * 0.35;
      this.height[y * this.w + x] = v;
    }
  }

  // ---------------------------------------------------------------- tiles
  paint(o) {
    const T = this.T, VW = this.VW, mt = this.mt, hg = this.hg, P = this.dun ? Pack.dungeon : Pack.tiles;
    this.floorC = makeCanvas(this.w, this.h); const g = this.floorC.getContext('2d');
    this.cliffC = makeCanvas(this.w, this.h); const cc = this.cliffC.getContext('2d');
    this.topC = makeCanvas(this.w, this.h); const tc = this.topC.getContext('2d');
    this.faceC = makeCanvas(this.w, this.h); const fc = this.faceC.getContext('2d');
    const tile = (ctx, img, col, row, c, r) => ctx.drawImage(img, col * T, row * T, T, T, c * T, r * T, T, T);
    // ground (which tile went where is kept: groutAt reads the joints between the flags from it)
    this.tileSrc = new Uint16Array(this.cols * this.rows); this.tileImg = [P.base, P.grassDirt, P.dirtDecay];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const k = [mt[r * VW + c], mt[r * VW + c + 1], mt[(r + 1) * VW + c], mt[(r + 1) * VW + c + 1]];
      const lo = Math.min(...k), hi = Math.max(...k);
      if (lo === hi) { const v = Math.floor(rnd() * 4); tile(g, P.base, v, lo, c, r); this.tileSrc[r * this.cols + c] = lo * 32 + v; continue; }
      const i = (k[0] === hi ? 1 : 0) + (k[1] === hi ? 2 : 0) + (k[2] === hi ? 4 : 0) + (k[3] === hi ? 8 : 0);
      const v = rnd() < 0.5 ? 0 : 1, im = hi === 1 ? 1 : 2;
      tile(g, im === 1 ? P.grassDirt : P.dirtDecay, v * 4 + i % 4, Math.floor(i / 4), c, r); this.tileSrc[r * this.cols + c] = im * 1024 + Math.floor(i / 4) * 32 + v * 4 + i % 4;
    }
    if (this.dun) {
      this.paintDungeon(g, cc, tc, fc); g.drawImage(this.cliffC, 0, 0);
      // what the generator's hooks hung on the faces, then the tops again (with anything laid on them) over it
      if (this.decoF) {
        g.drawImage(this.decoF, 0, 0); g.drawImage(this.topC, 0, 0);
        const fx = this.faceC.getContext('2d'); fx.globalCompositeOperation = 'source-atop'; fx.drawImage(this.decoF, 0, 0); fx.globalCompositeOperation = 'source-over';   // (what hangs on a face goes with it)
        this.decoF.width = this.decoF.height = 0; this.decoF = null;
      }
      this.cutPillars(g, tc);
      if (this.faceRuns) { const st = this.standing; this.faceRuns = this.faceRuns.filter(r => !st.some(s => r.y0 === s.y1 && r.x0 >= s.x && r.x1 <= s.x1)); this.faceGrid(); }
      return;
    }
    // flat decor and dead tufts straight onto the ground
    this.scatterFlat(g, o);
    // cliffs: row by row from the top; FACE[index of the cell above] then TOP[index of this cell]; variant = column % 2
    const img = P.cliff[o.cliff || 'dirt'];
    const H = (vx, vy) => hg[clamp(vy, 0, this.rows) * VW + clamp(vx, 0, this.cols)];
    const idx = (r, c) => H(c, r) + 2 * H(c + 1, r) + 4 * H(c, r + 1) + 8 * H(c + 1, r + 1);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const v = c % 2, fi = idx(r - 1, c), ti = idx(r, c);
      if (fi) for (const ctx of [cc, fc]) tile(ctx, img, v * 4 + fi % 4, 4 + Math.floor(fi / 4), c, r);
      if (ti) for (const ctx of [cc, tc]) tile(ctx, img, v * 4 + ti % 4, Math.floor(ti / 4), c, r);
    }
    g.drawImage(this.cliffC, 0, 0);
  }
  // ---- the dungeon, laid out the way top-down dungeon games do it:
  //  * a room is cut out of solid rock (dun.solid), in 16 px blocks, so a round room is a stepped ring of blocks
  //  * the wall tops are pale capstones 'depth' px deep round every room: the brightest thing, they draw the room's shape;
  //    the rock beyond is black
  //  * a wall on the far side of a room shows its south face under its top: every floor pixel within the wall's height below
  //    the edge, the row of the face texture by distance below it (cornice, block courses, plinth). dun.wallH makes a boss
  //    chamber's far wall stand very tall. Faces are lighter where the wall turns to the light, darker where it turns away.
  //  * the tops are kept as their own layer (topC) and drawn in depth order with the bodies, so a wall nearer the camera hides
  //    what stands behind it instead of being walked over
  //  * stairs only climb north (in this view a flight climbing east or west has no visible risers and reads flat)
  paintDungeon(g, cc, tc, fc) {
    const w = this.w, h = this.h, D = Pack.dungeon, J = D.json, dun = this.dun, Q = 16;
    const px = img => { const c = makeCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); return { d: x.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height }; };
    const F = px(D.face), TP = px(D.top), co = J.wall_face.cornice, cs = J.wall_face.courses, pl = J.wall_face.plinth, depth = J.wall_top.depth;
    const solid = new Uint8Array(w * h), fd = new Int16Array(w * h).fill(-1), fH = new Uint16Array(w * h), edge = new Int16Array(w * h);
    const bw = Math.ceil(w / Q), bh = Math.ceil(h / Q), blk = new Uint8Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) blk[by * bw + bx] = dun.solid(bx * Q + Q / 2, by * Q + Q / 2) ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) solid[y * w + x] = blk[((y / Q) | 0) * bw + ((x / Q) | 0)];
    this.buildPits(solid);
    // how deep into the rock each solid pixel is (a two-pass distance to the nearest open pixel)
    const dist = new Uint16Array(w * h);
    for (let i = 0; i < w * h; i++) dist[i] = solid[i] ? 999 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!dist[i]) continue; let d = dist[i]; if (x > 0) d = Math.min(d, dist[i - 1] + 1); if (y > 0) d = Math.min(d, dist[i - w] + 1); dist[i] = d; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!dist[i]) continue; let d = dist[i]; if (x < w - 1) d = Math.min(d, dist[i + 1] + 1); if (y < h - 1) d = Math.min(d, dist[i + w] + 1); dist[i] = d; }
    for (let x = 0; x < w; x++) {
      let last = -1, H = 0;
      for (let y = 0; y < h; y++) {
        const i = y * w + x;
        if (solid[i]) { last = y; H = 0; continue; }
        if (last < 0) continue;
        if (!H) H = dun.wallH ? dun.wallH(x, last) : 48;
        if (y - last <= H) { fd[i] = y - last - 1; fH[i] = H; edge[i] = last; }
      }
    }
    // the faces as runs of columns of one height and one foot: { x0, x1, y0 (under the wall's edge), y1 (its foot: the floor line
    // it stands on, the key it sorts by) }. The faces are baked into the floor, but a body standing north of a face's foot and
    // overlapping it (in a doorway beside the jambs, by the step of a round room's wall, at a side passage's mouth) has that
    // patch of the face drawn over it again (renderNow), so the wall stands in front of it
    if (dun.floor) {
      const runs = [], open = new Map();
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          const i = y * w + x; if (fd[i] !== 0) continue;
          let e = y; while (e + 1 < h && fd[(e + 1) * w + x] === e + 1 - y) e++;
          const k = y + '_' + (e + 1), r = open.get(k);
          if (r && r.x1 === x) r.x1 = x + 1; else { const n = { x0: x, x1: x + 1, y0: y, y1: e + 1 }; runs.push(n); open.set(k, n); }
          y = e;
        }
      }
      this.faceRuns = runs;
    }
    // stairs, on the floor: a dark line where the flight meets the floor below, a lit one at the head
    for (const s of dun.stairs || []) {
      // a flight: treads between two stone curbs, deeper in shade toward the foot, the left wall's shadow down its side, a pale
      // landing stone at the head and a dark line where it meets the floor below
      const st = J.stairs.step, n = Math.floor(s.h / st), y0 = s.y + s.h - n * st, cw = 6;
      g.save(); g.beginPath(); g.rect(s.x, y0, s.w, n * st); g.clip();
      for (let k = 0; k < n; k++) for (let x = s.x - (s.x % 64); x < s.x + s.w; x += 64) g.drawImage(D.stairs, x, y0 + k * st);
      for (let k = 0; k < n; k++) { g.fillStyle = `rgba(8,6,14,${0.34 * k / n})`; g.fillRect(s.x, y0 + k * st, s.w, st); }
      const sg = g.createLinearGradient(s.x + cw, 0, s.x + cw + 16, 0); sg.addColorStop(0, 'rgba(8,6,14,0.4)'); sg.addColorStop(1, 'rgba(8,6,14,0)');
      g.fillStyle = sg; g.fillRect(s.x + cw, y0, 16, n * st);
      for (let k = 0; k < n; k++) { g.drawImage(D.curb, s.x, y0 + k * st); g.drawImage(D.curb, s.x + s.w - cw, y0 + k * st); }
      g.restore();
      g.fillStyle = 'rgba(8,6,12,0.5)'; g.fillRect(s.x, y0 + n * st, s.w, 3);
      g.fillStyle = 'rgba(150,146,150,0.5)'; g.fillRect(s.x + cw, y0 - 1, s.w - cw * 2, 1);
    }
    // shadows on the floor: at the foot of every face, and cast down and to the right of the walls
    const fl = g.getImageData(0, 0, w, h), fp = fl.data, wallish = i => solid[i] || fd[i] >= 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (wallish(i)) continue;
      let k = 0;
      for (let q = 1; q <= 9; q++) { const xx = x - q, yy = y - q; if (xx < 0 || yy < 0 || wallish(yy * w + xx)) { k = Math.max(k, 0.4 * (1 - (q - 1) / 9)); break; } }
      for (let q = 1; q <= 6; q++) { if (y - q >= 0 && wallish((y - q) * w + x)) { k = Math.max(k, 0.5 * (1 - (q - 1) / 6)); break; } }
      if (k > 0) { const o = i * 4; fp[o] = fp[o] * (1 - k) + 10 * k; fp[o + 1] = fp[o + 1] * (1 - k) + 8 * k; fp[o + 2] = fp[o + 2] * (1 - k) + 16 * k; }
    }
    this.paintPits(fp, F, co, cs);
    g.putImageData(fl, 0, 0);
    // the wall: capstones, the black beyond them, and the faces
    const all = cc.createImageData(w, h), top = tc.createImageData(w, h), face = fc.createImageData(w, h);
    const rim = J.wall_top.rim, ink = J.wall_top.ink, vd = J.wall_top.void, set = (im, i, r, g_, b) => { const o = i * 4; im.data[o] = r; im.data[o + 1] = g_; im.data[o + 2] = b; im.data[o + 3] = 255; };
    const S = (x, y) => x < 0 || y < 0 || x >= w || y >= h || solid[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) {
        let r, g_, b; const d = dist[i];
        if (d > depth + 1) [r, g_, b] = vd;
        else if (d > depth) [r, g_, b] = ink;                                     // the capstones' back edge, against the black
        else {
          const t = ((y % TP.h) * TP.w + (x % TP.w)) * 4; r = TP.d[t]; g_ = TP.d[t + 1]; b = TP.d[t + 2];
          if (!S(x, y + 1)) [r, g_, b] = rim[0];                                  // the lit lip over a face
          else if (!S(x, y - 1) || !S(x - 1, y) || !S(x + 1, y)) [r, g_, b] = ink; // the outline where a top meets open floor
          else if (d === depth) { r *= 0.72; g_ *= 0.72; b *= 0.76; }
        }
        set(all, i, r, g_, b); set(top, i, r, g_, b);
      } else if (fd[i] >= 0) {
        const j = fd[i], H = fH[i], band = H > 150 && j > 60 && j < H - pl - 30 ? (j - co) % 96 - 90 : -1;      // (a very tall wall: a string course every fourth pair of courses)
        const row = j < co ? j : j >= H - pl ? co + cs + (j - (H - pl)) : band >= 0 ? band : co + ((j - co) % cs);
        const t = (row * F.w + (x % F.w)) * 4;
        const eL = x >= 3 && fd[i - 3] >= 0 ? edge[i - 3] : edge[i], eR = x + 3 < w && fd[i + 3] >= 0 ? edge[i + 3] : edge[i];
        const turn = clamp((eR - eL) / 16, -1, 1), k = (1 + turn * 0.14) * (1 - 0.22 * Math.pow(j / H, 1.5));
        set(all, i, Math.min(255, F.d[t] * k), Math.min(255, F.d[t + 1] * k), Math.min(255, F.d[t + 2] * k));
        set(face, i, all.data[i * 4], all.data[i * 4 + 1], all.data[i * 4 + 2]);
      }
    }
    // moss at the foot of the walls, grown not tiled: clumps of chance width and height at chance gaps, a blade or two higher
    const MS = [[30, 62, 54], [44, 92, 60], [64, 122, 62]];
    for (let y = 1; y < h - 1; y++) { let run = 0, hgt = 0, w0 = 1;
      for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!(fd[i] >= 0 && fd[i] === fH[i] - 1)) { run = 0; continue; }
        if (run <= 0) { if (rnd() < 0.06) { w0 = run = 3 + Math.floor(rnd() * 9); hgt = 1 + Math.floor(rnd() * 4); } else continue; }
        const t = 1 - Math.abs((run - w0 / 2) / (w0 / 2)), hh = Math.max(1, Math.round(hgt * (0.4 + 0.6 * t) + (rnd() < 0.2 ? 1 : 0))); run--;
        for (let j = 0; j < hh; j++) { const q = i - j * w; if (fd[q] < 0) break; const m = MS[j === hh - 1 ? (rnd() < 0.5 ? 2 : 1) : j === 0 ? 0 : 1]; set(all, q, m[0], m[1], m[2]); set(face, q, m[0], m[1], m[2]); }
      } }
    cc.putImageData(all, 0, 0); tc.putImageData(top, 0, 0); fc.putImageData(face, 0, 0);
    // half pillars standing against the faces: capital under the lip, shaft, base a little proud of the plinth
    const pj = J.pilaster;
    for (const [x0, ya, pw = 16] of dun.pilasters || []) {
      const x = Math.round(x0); let e = -1;
      for (let q = 0; q < 60 && e < 0; q++) for (const y of [Math.round(ya) + q, Math.round(ya) - q]) if (y > 0 && y < h - 1 && solid[y * w + x] && !solid[(y + 1) * w + x]) { e = y; break; }
      if (e < 0) continue;
      const H = fH[(e + 1) * w + x] || 48, L = H + 2;
      // (a wider pillar for a tall wall: the sprite's two halves, its middle column drawn out between them)
      const hw = pw >> 1, part = (ctx, sy, sh, dy, dh) => {
        ctx.drawImage(D.pilaster, 0, sy, 8, sh, x - hw, dy, 8, dh); ctx.drawImage(D.pilaster, 8, sy, 8, sh, x + hw - 8, dy, 8, dh);
        for (let q = x - hw + 8; q < x + hw - 8; q++) ctx.drawImage(D.pilaster, q < x ? 6 : 9, sy, 1, sh, q, dy, 1, dh);
      };
      for (const ctx of [cc, fc]) {
        part(ctx, 0, pj.capital, e + 1, pj.capital);
        for (let y = pj.capital; y < L - pj.base; y += pj.shaft) { const hh = Math.min(pj.shaft, L - pj.base - y); part(ctx, pj.capital, hh, e + 1 + y, hh); }
        part(ctx, pj.capital + pj.shaft, pj.base, e + 1 + L - pj.base, pj.base);
      }
      g.fillStyle = 'rgba(8,6,12,0.34)'; g.fillRect(x - hw + 2, e + 1 + L, pw + 1, 2); g.fillRect(x + hw, e + 8, 4, L - 8);
    }
    // a generated floor: the other files' static decoration (Gen.hooks.paint), in world pixels. L.ground is the floor (walls are
    // laid over it after), L.face a layer over the wall faces (kept out of the collision mask, so a thing hanging off a face
    // doesn't wall off the floor under it), L.top the wall tops (drawn in depth order with the bodies)
    if (dun.floor && typeof Gen !== 'undefined') {
      this.paintInfo = { solid, fd };                                       // (for the hooks: what is rock, what is a wall's face)
      this.decoF = makeCanvas(w, h); const L = { ground: g, face: this.decoF.getContext('2d'), top: tc };
      for (const f of Gen.hooks.paint) { try { for (const c of [g, L.face, tc]) c.save(); f(this, dun.floor, L); } catch (e) { console.error('Gen.hooks.paint', e); } finally { for (const c of [g, L.face, tc]) c.restore(); } }
      this.paintInfo = null;
    }
  }
  // the face runs in 128 px cells (a run in each cell it touches), for finding those near a body
  faceGrid() {
    const G = this.faceCells = new Map();
    for (const r of this.faceRuns) for (let cy = r.y0 >> 7; cy <= (r.y1 - 1) >> 7; cy++) for (let cx = r.x0 >> 7; cx <= (r.x1 - 1) >> 7; cx++) { const k = cy * 4096 + cx; let L = G.get(k); if (!L) G.set(k, L = []); L.push(r); }
   }
  // the face runs a box overlaps (each once)
  facesIn(x0, y0, x1, y1) {
    const G = this.faceCells, out = []; if (!G) return out;
    for (let cy = Math.max(0, y0 >> 7); cy <= y1 >> 7; cy++) for (let cx = Math.max(0, x0 >> 7); cx <= x1 >> 7; cx++) for (const r of G.get(cy * 4096 + cx) || []) if (r.x1 > x0 && r.x0 < x1 && r.y1 > y0 && r.y0 < y1 && !out.includes(r)) out.push(r);
    return out;
  }
  // ---- free-standing pillars (dun.pillars: the blocks [x0, y0, x1, y1] left standing in a room). A pillar is a top 32 px deep
  // and a face 48 px tall under it; what it stands on is its top brought down by its height, the lower part of the face. It
  // is lifted out of the baked layers into a sprite of its own (top, face, moss and whatever the hooks hung on it), sorted
  // with the bodies by the foot of its face, so a body can walk round behind it and be hidden by it; only its footprint is
  // solid (buildMasks; the strip behind it is held shut, value 9, while the floor is dressed, then opened: Game.enterLevel).
  cutPillars(g, tc) {
    this.standing = [];
    for (const [x0, y0, x1, y1] of this.dun.pillars || []) {
      let yb = y1; while (yb < y1 + 48 && yb < this.h && !this.dun.solid(x0 + 8, yb + 1) && !this.dun.solid(x1 - 8, yb + 1)) yb++;
      const cv = makeCanvas(x1 - x0, yb - y0); cv.getContext('2d').drawImage(this.floorC, x0, y0, x1 - x0, yb - y0, 0, 0, x1 - x0, yb - y0);
      tc.clearRect(x0, y0, x1 - x0, y1 - y0);
      this.standing.push({ x: x0, y: y0, x1, y1, base: yb, foot: Math.max(y1, yb - 32), cv });
    }
  }
  // ---- pits. dun.pits: [{ x0, y0, x1, y1, land: [[x0, y0, x1, y1], ...], bridges: [[x0, y0, x1, y1], ...] }]: a rectangle of
  // floor dropped away, less the islands left standing in it (land: full columns of rock rising out of the dark) and the stone
  // decks that cross it (bridges: thin spans). pitM is 1 where there is nothing underfoot. Nothing here is solid: a pit is
  // fallen into, not bumped against (Arena.move keeps walking demons out; the dungeon logic drops whatever ends up over it).
  buildPits(solid) {
    const w = this.w, h = this.h, pits = this.dun.pits || [];
    this.pits = pits; this.pitM = null; this.brM = null; if (!pits.length) return;
    const M = this.pitM = new Uint8Array(w * h), B = this.brM = new Uint8Array(w * h);
    for (const p of pits) {
      for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) if (!solid[y * w + x]) M[y * w + x] = 1;
      for (const [x0, y0, x1, y1] of (p.land || []).concat(p.bridges || [])) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) M[y * w + x] = 0;
      for (const [x0, y0, x1, y1] of p.bridges || []) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) B[y * w + x] = 1;
      for (const [x0, y0, x1, y1] of p.land || []) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) B[y * w + x] = 0;
      // what shows a falling body: the void itself (a mask to cut sprites with)
      p.maskC = makeCanvas(p.x1 - p.x0, p.y1 - p.y0); const mc = p.maskC.getContext('2d'), im = mc.createImageData(p.x1 - p.x0, p.y1 - p.y0);
      for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) if (M[y * w + x]) im.data[((y - p.y0) * (p.x1 - p.x0) + x - p.x0) * 4 + 3] = 255;
      mc.putImageData(im, 0, 0);
    }
  }
  // A pit reads as depth the way the walls read as height: the far wall of the drop (under its north rim, and under every
  // island) is the dungeon's block courses, lit at the lip and sinking into black; the west rim throws its shadow down that
  // wall; a bridge shows the thickness of its deck and shades the wall behind it; a pale kerb runs round every edge.
  paintPits(fp, F, co, cs) {
    if (!this.pitM) return;
    const w = this.w, M = this.pitM, B = this.brM, FADE = 132, VD = [7, 6, 10], INK = [20, 16, 26];
    const set = (i, c, k = 1) => { const o = i * 4; fp[o] = VD[0] + (c[0] - VD[0]) * k; fp[o + 1] = VD[1] + (c[1] - VD[1]) * k; fp[o + 2] = VD[2] + (c[2] - VD[2]) * k; };
    const mul = (i, k) => { const o = i * 4; fp[o] *= k; fp[o + 1] *= k; fp[o + 2] *= k * 1.04; };
    const tone = (i, a, k) => { const o = i * 4; fp[o] += (a[0] - fp[o]) * k; fp[o + 1] += (a[1] - fp[o + 1]) * k; fp[o + 2] += (a[2] - fp[o + 2]) * k; };
    const DECK = [[150, 144, 148], [108, 103, 109], [84, 79, 88], [84, 79, 88], [60, 55, 65], [46, 40, 54], INK];
    for (const p of this.pits) {
      // a ruin: its piers stand nearer than the far wall of the drop, so each is a shaft of its own masonry going down under its
      // top (fading slower), with a lit west edge, a dark east one, an ink line where it stands against the far wall and its
      // shadow thrown east across it; the far wall itself is darker and soon lost
      const pw = p.x1 - p.x0, ph = p.y1 - p.y0, isl = p.ruin ? new Uint8Array(pw * ph) : null, cls = p.ruin ? new Uint8Array(pw * ph) : null;
      if (isl) for (const r of p.land || []) if (r[1] > p.y0 + 8) for (let y = Math.max(r[1], p.y0); y < Math.min(r[3], p.y1); y++) for (let x = Math.max(r[0], p.x0); x < Math.min(r[2], p.x1); x++) isl[(y - p.y0) * pw + x - p.x0] = 1;
      for (let x = p.x0; x < p.x1; x++) {
        let edge = p.y0 - 1, br = -99, shaft = false;
        for (let y = p.y0; y < p.y1; y++) {
          const i = y * w + x;
          if (!M[i]) { if (B[i]) br = y; else { edge = y; br = -99; shaft = !!(isl && isl[(y - p.y0) * pw + x - p.x0]); } continue; }
          const d = y - edge, j = y - br;
          if (j >= 1 && j <= DECK.length) { set(i, DECK[j - 1], 1 - 0.08 * j); continue; }                 // the side of a deck
          if (isl) {
            const L = shaft ? 190 : 92; if (d > L) { set(i, VD); continue; }
            cls[(y - p.y0) * pw + x - p.x0] = shaft ? 2 : 1;
            const row = co + ((d - 1) % cs), t = (row * F.w + (x % F.w)) * 4;
            let k = shaft ? 0.94 * Math.pow(1 - d / L, 1.25) : 0.62 * Math.pow(1 - d / L, 1.8);
            if (!shaft) { let wl = 0; while (wl < 40 && x - wl - 1 >= p.x0 && M[(edge + 1) * w + x - wl - 1]) wl++; if (wl < 40 && wl < 2 + d * 0.55) k *= 0.5; }
            set(i, [F.d[t], F.d[t + 1], F.d[t + 2] * 1.05], k);
            continue;
          }
          if (d > FADE) { set(i, VD); continue; }
          // the wall of the drop: courses of the wall face, darker with every course down
          const row = co + ((d - 1) % cs), t = (row * F.w + (x % F.w)) * 4;
          let k = 0.86 * Math.pow(1 - d / FADE, 1.7);
          let wl = 0; while (wl < 40 && x - wl - 1 >= p.x0 && M[(edge + 1) * w + x - wl - 1]) wl++;      // how far the west wall is, up at the lip
          if (wl < 40 && wl < 2 + d * 0.55) k *= 0.5;                          // its shadow, widening down the wall
          if (j > 0 && j < 26) k *= 0.5 + 0.5 * (j / 26);                                                 // under a bridge
          set(i, [F.d[t], F.d[t + 1], F.d[t + 2] * 1.05], k);
        }
      }
      if (cls) for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) {                     // the piers' edges against the far wall
        const c = cls[(y - p.y0) * pw + x - p.x0], L = x > p.x0 ? cls[(y - p.y0) * pw + x - p.x0 - 1] : 0, R = x < p.x1 - 1 ? cls[(y - p.y0) * pw + x - p.x0 + 1] : 0, i = y * w + x;
        if (c === 2) { if (L !== 2) mul(i, 1.32); else if (R !== 2) mul(i, 0.6); continue; }
        if (!M[i]) continue;
        if (L === 2 || R === 2) { mul(i, 0.25); continue; }                                                // the ink line round a pier
        for (let q = 2; q <= 7; q++) if (x - q >= p.x0 && cls[(y - p.y0) * pw + x - q - p.x0] === 2) { mul(i, 0.45 + q * 0.05); break; }   // its shadow, east
      }
      // kerbs: a course of edge stones three pixels wide round everything left standing, pale where it faces the light (over
      // a face, and where the drop is to its west), in shade where the drop is to its east, a joint every dozen pixels
      const V = (x, y) => x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1 && M[y * w + x];
      const K = { s: [[166, 160, 158], [128, 123, 126]], w: [[150, 145, 147], [118, 114, 119]], n: [[132, 128, 132], [104, 100, 106]], e: [[66, 62, 74], [96, 92, 99]] };
      for (let y = p.y0 - 3; y < p.y1 + 3; y++) for (let x = p.x0 - 3; x < p.x1 + 3; x++) {
        if (x < 0 || y < 0 || x >= w || y >= this.h) continue;
        const i = y * w + x; if (M[i] || fp[i * 4 + 3] === 0) continue;
        let dir = null, dm = 9;
        for (let q = 1; q <= 3 && !dir; q++) dir = V(x, y + q) ? 's' : V(x - q, y) ? 'w' : V(x, y - q) ? 'n' : V(x + q, y) ? 'e' : null, dm = q;
        if (!dir) continue;
        if (dm === 3) { tone(i, [34, 30, 42], 0.6); continue; }
        const along = dir === 's' || dir === 'n' ? x : y;
        if (along % 12 === 5) tone(i, [40, 36, 48], 0.85); else tone(i, K[dir][dm - 1], 1);
      }
      // the last row of dark over the near rim: an ink line so the edge is crisp
      for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) { const i = y * w + x; if (M[i] && (y + 1 >= p.y1 || !M[i + w])) set(i, INK, 1); }
    }
  }
  // is this floor pixel a joint between flags (or bricks), by the tile laid there? (the darkest tones of the floor tiles)
  groutAt(x, y) {
    if (!this.tileSrc) return false;
    const c = (x / this.T) | 0, r = (y / this.T) | 0; if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    const v = this.tileSrc[r * this.cols + c], im = this.tileImg[v >> 10]; if (!im) return false;
    const L = Arena.lum(im), sx = (v & 31) * this.T + (x - c * this.T), sy = ((v >> 5) & 31) * this.T + (y - r * this.T);
    return L.d[sy * L.w + sx] < 43;
  }
  static lum(im) {
    const C = Arena._lum || (Arena._lum = new Map()); let L = C.get(im); if (L) return L;
    const cv = makeCanvas(im.width, im.height), x = cv.getContext('2d'); x.drawImage(im, 0, 0); const D = x.getImageData(0, 0, im.width, im.height).data, d = new Uint8Array(im.width * im.height);
    for (let i = 0; i < d.length; i++) d[i] = D[i * 4 + 3] < 128 ? 255 : Math.round(D[i * 4] * 0.3 + D[i * 4 + 1] * 0.55 + D[i * 4 + 2] * 0.15);
    C.set(im, L = { d, w: im.width }); return L;
  }
  pitAt(x, y) { x |= 0; y |= 0; return !!this.pitM && x >= 0 && y >= 0 && x < this.w && y < this.h && this.pitM[y * this.w + x] === 1; }
  pitNear(x, y, m) { return !!this.pitM && (this.pitAt(x, y) || this.pitAt(x - m, y) || this.pitAt(x + m, y) || this.pitAt(x, y - m) || this.pitAt(x, y + m)); }
  scatterFlat(g, o) {
    const D = Pack.decor, F = Pack.nature.decor.flat, order = Pack.nature.decor.order;
    const n = o.flat !== undefined ? o.flat : Math.round(this.cols * this.rows * 0.08);
    for (let k = 0; k < n; k++) {
      const x = rr(40, this.w - 40), y = rr(70, this.h - 30), m = this.matAt(x, y);
      const pick = m === 0 ? rpick(F) : rpick(['pebbles', 'pebbles2', 'leaves', 'branch', 'stepping', 'pebbles']);
      const i = order.indexOf(pick);
      D.draw(g, i % 8, Math.floor(i / 8), x, y);
    }
    const tn = o.tufts !== undefined ? o.tufts : Math.round(this.cols * this.rows * 0.22);
    for (let k = 0; k < tn; k++) {
      const x = rr(30, this.w - 30), y = rr(60, this.h - 20), m = this.matAt(x, y);
      if (m === 0) this.props.push(this.tuft(x, y));
      else Pack.tufts.draw(g, Math.floor(rnd() * 4), 1, x, y);
    }
  }
  tuft(x, y) {
    const kind = Math.floor(rnd() * 4), ph = rnd() * 4;
    return { x, y, flat: true, draw: c => Pack.tuftsWind.draw(c, Math.floor(Game.time / 0.18 + ph) % 4, kind, x, y) };
  }

  // ---------------------------------------------------------------- collision + faces from the tile pixels
  buildMasks() {
    const w = this.w, h = this.h;
    const A = cv => cv.getContext('2d').getImageData(0, 0, w, h).data;
    const all = A(this.cliffC), top = A(this.topC), face = A(this.faceC);
    this.mask = new Uint8Array(w * h);      // 1 cliff (top or face), 2 prop
    this.faceM = new Uint8Array(w * h);     // vertical cliff face pixels (blood sticks + drips)
    for (let i = 0; i < w * h; i++) {
      if (all[i * 4 + 3] > 128) this.mask[i] = 1;
      if (face[i * 4 + 3] > 128 && top[i * 4 + 3] <= 128) this.faceM[i] = 1;
    }
    // a free-standing pillar: solid at its footprint only; behind it held shut (9) until the floor is dressed
    for (const s of this.standing || []) for (let y = s.y; y < s.foot; y++) for (let x = s.x; x < s.x1; x++) { const i = y * w + x; if (this.mask[i] === 1) this.mask[i] = 9; }
    // foot of every face column: the first low-ground row under it; and the face's height there
    this.foot = new Int16Array(w * h).fill(-1);
    for (let x = 0; x < w; x++) {
      let f = -1;
      for (let y = h - 1; y >= 0; y--) {
        const i = y * w + x;
        if (!this.mask[i]) { f = y; continue; }
        this.foot[i] = f;
      }
    }
    this.faceH = new Uint16Array(w * h);    // face height above each foot pixel (a boss chamber's wall stands over 255)
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      if (!this.faceM[y * w + x] || (y + 1 < h && this.faceM[(y + 1) * w + x])) continue;
      let k = 0; while (y - k >= 0 && this.faceM[(y - k) * w + x]) k++;
      if (y + 1 < h) this.faceH[(y + 1) * w + x] = k;
    }
  }
  solid(x, y) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return true;
    return this.mask[y * this.w + x] !== 0;
  }
  // where a flying drop at ground (x,y) and height z meets a cliff face: {x, y (screen), foot} or null
  faceHit(x, y, z) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const ft = this.foot[y * this.w + x];
    if (ft < 0 || ft - y > 64 || !this.faceM[(ft - 1) * this.w + x]) return null;
    const fh = this.faceH[ft * this.w + x] || 0;
    if (z > fh + 2) return { over: true, x, y: Math.round(ft - fh - 1 - (z - fh) * 0.4), foot: ft };
    return { x, y: Math.round(ft - 1 - z * 0.95), foot: ft };
  }
  // circle-vs-world collision with sliding. When a step is blocked on both axes (pushing
  // straight into a round rock or a corner), it glides round the obstacle by trying the step
  // turned a little either way, so nothing snags on round shapes.
  move(e, dx, dy, r) {
    if (this.wadeK && (e.r || r) >= 3) { const k = this.wadeK(e); dx *= k; dy *= k; }      // (wading: the deeper, the slower)
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
    let hitX = false, hitY = false;
    // a pit is no wall, but a demon on its feet won't walk off an edge: only one thrown, staggered or mid-lunge goes over
    const shy = this.pitM && typeof Enemy !== 'undefined' && e instanceof Enemy && !(e.z > 0) && e.state !== 'stun' && Math.hypot(e.vx || 0, e.vy || 0) < 130 && !this.pitAt(e.x, e.y);
    for (let i = 0; i < steps; i++) {
      const sx = dx / steps, sy = dy / steps;
      const bx = this.blocked(e.x + sx, e.y, r) || (shy && this.pitNear(e.x + sx, e.y, 2)), by = this.blocked(e.x, e.y + sy, r) || (shy && this.pitNear(e.x, e.y + sy, 2));
      if (!bx) e.x += sx; else hitX = true;
      if (!by) e.y += sy; else hitY = true;
      if (bx && (by || Math.abs(sy) < Math.abs(sx) * 0.3) || by && Math.abs(sx) < Math.abs(sy) * 0.3) {
        for (const a of [0.55, -0.55, 1.0, -1.0, 1.35, -1.35]) {
          const c = Math.cos(a), s = Math.sin(a), k = Math.cos(a) * 0.9, nx = (sx * c - sy * s) * k, ny = (sx * s + sy * c) * k;
          if (!this.blocked(e.x + nx, e.y + ny, r) && !(shy && this.pitNear(e.x + nx, e.y + ny, 2))) { e.x += nx; e.y += ny; break; }
        }
      }
    }
    return { hitX, hitY };
  }
  blocked(x, y, r) {
    for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r * 0.6], [0, r * 0.6], [-r * 0.7, -r * 0.4], [r * 0.7, -r * 0.4], [-r * 0.7, r * 0.4], [r * 0.7, r * 0.4]])
      if (this.solid(x + ox, y + oy)) return true;
    return false;
  }
  // a solid footprint for a standing prop (trunk, rock, torch base)
  block(x, y, r) {
    const w = this.w;
    for (let yy = Math.floor(y - r / 1.3); yy <= y + r / 1.3; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= this.h) continue;
      if (Math.hypot(xx - x, (yy - y) * 1.3) <= r && !this.mask[yy * w + xx]) this.mask[yy * w + xx] = 2;
    }
  }
  // close off (or reopen) a stretch of floor after the map is built: a locked door, a fallen roof
  blockRect(x0, y0, x1, y1, v) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * this.w + x; if (!this.mask[i]) this.mask[i] = v; } }
  unblock(v) { for (let i = 0; i < this.mask.length; i++) if (this.mask[i] === v) this.mask[i] = 0; }
  free(x, y, r) { return !this.blocked(x, y, r + 4) && !this.props.some(p => !p.flat && Math.hypot(p.x - x, p.y - y) < (p.r || 6) + r + 6); }

  // ---------------------------------------------------------------- standing props
  placeProps(o) {
    const add = p => { this.props.push(p); if (p.r) this.block(p.x, p.y, p.r); return p; };
    const spot = (r, tries = 40) => { for (let k = 0; k < tries; k++) { const x = rr(50, this.w - 50), y = rr(90, this.h - 40); if (this.free(x, y, r) && Math.hypot(x - this.w / 2, y - this.h / 2) > 70) return [x, y]; } return null; };
    const at = (list, r) => (list || []).map(p => Array.isArray(p) ? p : spot(r)).filter(Boolean);
    for (const [x, y, kind = 2] of at(o.trees, 10)) {
      add({ x, y, r: 6, draw: c => { Pack.treeShadows.draw(c, kind, 0, x, y); Pack.trees.draw(c, kind, 0, x, y); } });
    }
    for (const [x, y, kind = Math.floor(rnd() * 4)] of at(o.rocks, 10)) add({ x, y, r: [10, 8, 7, 10][kind], draw: c => Pack.rocks.draw(c, kind, 0, x, y) });
    const torch = Pack.propsJson.torch_stand;
    for (const [x, y] of at(o.torches, 6)) {
      const ph = rnd() * 8;
      add({ x, y, r: 3, draw: c => Pack.torch.draw(c, Math.floor(Game.time / (torch.ms / 1000) + ph) % 8, 0, x, y) });
      this.lights.push({ x, y: y - 40, r: 120, torch: true, ph, gx: x + torch.glow.offset_from_anchor.x, gy: y + torch.glow.offset_from_anchor.y });
    }
    for (const [x, y, big = rnd() < 0.4] of at(o.bones, 8)) add({ x, y, draw: c => (big ? Pack.bonesL : Pack.bonesS).draw(c, 0, 0, x, y) });
    const order = Pack.nature.decor.order, stand = Pack.nature.decor.standing;
    for (const [x, y, name = rpick(['bush_dead', 'stump', 'log', 'bush_dead', 'mushrooms_brown'])] of at(o.decor, 6)) {
      const i = order.indexOf(name);
      add({ x, y, r: name === 'log' || name === 'stump' ? 5 : 0, draw: c => Pack.decor.draw(c, i % 8, Math.floor(i / 8), x, y) });
    }
    if (o.chest) { const [x, y] = o.chest; this.chestP = add({ x, y, r: 9, t: -1, draw: c => this.drawChest(c, x, y) }); }
  }
  drawChest(c, x, y) {
    const ch = this.chestP, A = Pack.propsJson.chest.animations;
    let col = 0;
    if (ch.t >= 0) { const op = new Anim(A.opening), on = new Anim(A.open); col = ch.t < op.total ? op.col(ch.t) : on.col(ch.t - op.total); }
    Pack.chest.draw(c, col, 0, x, y);
  }
}

// ------------------------------------------------------------------ PATHFINDING
// A flow field toward the knight, one per body size: an 8 px grid over the arena where a cell is
// open if a body of that radius fits there (cliffs, rocks, trunks widened by the radius). Dijkstra
// from the knight's cell gives every cell its walking distance; a body steps toward the lowest
// neighbour. Rebuilt a few times a second, and only when the knight changes cell.
class Nav {
  constructor(A, r) {
    const cs = 8; this.A = A; this.r = r; this.cs = cs; this.gw = Math.ceil(A.w / cs); this.gh = Math.ceil(A.h / cs);
    const n = this.gw * this.gh; this.open = new Uint8Array(n); this.dist = new Float64Array(n).fill(1e9);
    for (let gy = 0; gy < this.gh; gy++) for (let gx = 0; gx < this.gw; gx++) {
      const x = gx * cs + cs / 2, y = gy * cs + cs / 2;
      this.open[gy * this.gw + gx] = A.blocked(x, y, r + 1) || A.pitNear(x, y, 4) ? 0 : 1;      // nobody plans a path over a drop
    }
    this.key = -1; this.age = 1e9;
  }
  cell(x, y) { const gx = clamp(Math.floor(x / this.cs), 0, this.gw - 1), gy = clamp(Math.floor(y / this.cs), 0, this.gh - 1); return gy * this.gw + gx; }
  update(dt, tx, ty) {
    this.age += dt;
    let start = this.cell(tx, ty);
    if (start === this.key && this.age < 1) return;
    if (this.age < 0.12) return;
    this.key = start; this.age = 0;
    const gw = this.gw, D = this.dist, O = this.open; D.fill(1e9);
    if (!O[start]) {                 // the knight is hugging a wall: start from the nearest open cell
      let best = -1, bd = 1e9; const sx = start % gw, sy = (start / gw) | 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const i = (sy + dy) * gw + sx + dx; if (i >= 0 && i < O.length && O[i] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; } }
      if (best < 0) return; start = best;
    }
    // binary-heap Dijkstra, 8-connected, no corner cutting
    const heap = [[0, start]]; D[start] = 0;
    const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    while (heap.length) {
      const [d, i] = pop(); if (d > D[i]) continue;
      const x = i % gw, y = (i / gw) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= this.gh) continue;
        const j = ny * gw + nx; if (!O[j]) continue;
        if (dx && dy && (!O[y * gw + nx] || !O[ny * gw + x])) continue;
        const nd = d + (dx && dy ? 1.414 : 1);
        if (nd < D[j]) { D[j] = nd; push(nd, j); }
      }
    }
  }
  // the way to walk from (x,y): toward the lowest-distance neighbour cell, or null if cut off
  dir(x, y) {
    const gw = this.gw, i = this.cell(x, y), cx = i % gw, cy = (i / gw) | 0, D = this.dist, O = this.open;
    let best = D[i] < 1e8 ? D[i] : 1e9, bi = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= this.gh) continue;
      const j = ny * gw + nx; if (!O[j] || (dx && dy && (!O[cy * gw + nx] || !O[ny * gw + cx]))) continue;
      if (D[j] < best) { best = D[j]; bi = j; }
    }
    if (bi < 0) return null;
    return Math.atan2(((bi / gw) | 0) * this.cs + this.cs / 2 - y, (bi % gw) * this.cs + this.cs / 2 - x);
  }
  // clear straight line for a body of this size?
  los(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 4);
    for (let k = 1; k < n; k++) { const t = k / n; if (!this.open[this.cell(lerp(x0, x1, t), lerp(y0, y1, t))]) return false; }
    return true;
  }
}

// ------------------------------------------------------------------ LIGHT
// Ambient darkness multiplied over the scene, punched open by torches and short flashes
// (hits, kills, blasts). The torches' own glow sprites go on top, additively.
const Light = {
  on: true, ambient: [172, 156, 180], flashes: [],
  flash(x, y, r, col, life) { this.flashes.push({ x, y, r, col, life, max: life }); },
  update(dt) { for (const f of this.flashes) f.life -= dt; this.flashes = this.flashes.filter(f => f.life > 0); },
  render(c, A, cx, cy, t) {
    if (!this.on) return;
    if (!this.cv) { this.cv = makeCanvas(W, H); this.lx = this.cv.getContext('2d'); }
    const L = this.lx, a = this.ambient;
    L.globalCompositeOperation = 'source-over'; L.fillStyle = `rgb(${a[0]},${a[1]},${a[2]})`; L.fillRect(0, 0, W, H);
    L.globalCompositeOperation = 'lighter';
    const blob = (x, y, r, col, k) => {
      const g = L.createRadialGradient(x - cx, y - cy, 0, x - cx, y - cy, r);
      g.addColorStop(0, `rgba(${col},${k})`); g.addColorStop(0.45, `rgba(${col},${k * 0.45})`); g.addColorStop(1, `rgba(${col},0)`);
      L.fillStyle = g; L.fillRect(x - cx - r, y - cy - r, r * 2, r * 2);
    };
    for (const l of A.lights) {
      const fl = 0.86 + Math.sin(t * 9.3 + l.ph * 3) * 0.06 + Math.sin(t * 23.1 + l.ph) * 0.04;
      blob(l.x, l.y + 30, l.r * fl, '255,170,90', 0.55);
    }
    for (const f of this.flashes) blob(f.x, f.y, f.r, f.col, 0.8 * f.life / f.max);
    c.globalCompositeOperation = 'multiply'; c.drawImage(this.cv, 0, 0); c.globalCompositeOperation = 'source-over';
  },
  // the light map for the post shader: values stored at half (128 = full), so light can go over 1
  map(L, A, cx, cy, t, w, h, P) {
    L.globalCompositeOperation = 'source-over';
    L.fillStyle = this.on ? (A.ambient || 'rgb(76,70,86)') : 'rgb(128,128,128)'; L.fillRect(0, 0, w, h);
    if (!this.on) return;
    L.globalCompositeOperation = 'lighter';
    // daylight falling straight down from a roof we never see: only where it lands shows, a soft pool on the floor
    for (const s of A.sky) {
      const x = s.x - cx, y = s.y - cy, r = s.r;
      if (x + r < 0 || y + r < 0 || x - r > w || y - r > h) continue;
      L.save(); L.translate(x, y); L.scale(1, 0.72);
      const gr = L.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
      gr.addColorStop(0, `rgba(148,142,128,${s.k})`); gr.addColorStop(0.6, `rgba(132,128,120,${s.k * 0.55})`); gr.addColorStop(1, 'rgba(120,118,116,0)');
      L.fillStyle = gr; L.fillRect(-r, -r, r * 2, r * 2); L.restore();
    }
    const blob = (x, y, r, col, k) => {
      const g = L.createRadialGradient(x - cx, y - cy, 0, x - cx, y - cy, r);
      g.addColorStop(0, `rgba(${col},${k})`); g.addColorStop(0.5, `rgba(${col},${k * 0.42})`); g.addColorStop(1, `rgba(${col},0)`);
      L.fillStyle = g; L.fillRect(x - cx - r, y - cy - r, r * 2, r * 2);
    };
    if (P) blob(P.x, P.y - 12, 78, '70,64,78', 0.7);                            // a faint light on the knight, so he always reads
    for (const l of A.lights) {
      const fl = 0.86 + Math.sin(t * 9.3 + l.ph * 3) * 0.06 + Math.sin(t * 23.1 + l.ph) * 0.04;
      blob(l.x, l.y + 30, l.r * 1.1 * fl, '150,98,50', 0.95);
    }
    for (const f of this.flashes) { const c = f.col.split(',').map(v => Math.round(v * 0.55)).join(','); blob(f.x, f.y, f.r, c, f.life / f.max); }
    L.setTransform(1, 0, 0, 1, -cx, -cy); L.globalAlpha = 0.5;
    const torch = Pack.propsJson.torch_stand;
    for (const l of A.lights) if (l.torch) Pack.torchGlow.draw(L, Math.floor(t / (torch.ms / 1000) + l.ph) % 8, 0, l.gx, l.gy);
    L.globalAlpha = 1; L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = 'source-over';
  },
  // glow sprites, additive, over everything
  glows(c, A, t) {
    c.globalCompositeOperation = 'lighter';
    const torch = Pack.propsJson.torch_stand;
    for (const l of A.lights) if (l.torch) Pack.torchGlow.draw(c, Math.floor(t / (torch.ms / 1000) + l.ph) % 8, 0, l.gx, l.gy);
    c.globalCompositeOperation = 'source-over';
  },
};
