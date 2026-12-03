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
    this.props = []; this.lights = []; this.circles = [];
    const seed = o.seed || 7, VW = cols + 1, VH = rows + 1;
    this.VW = VW; this.VH = VH;
    const nz = (x, y, f, p) => Math.sin(x * f + p + seed) * Math.cos(y * f * 0.87 - p * 1.3 + seed * 0.37);
    // ---------- corner heights (one cliff kind per arena) ----------
    const hg = new Uint8Array(VW * VH);
    const raise = o.raise || ((vx, vy) => vx <= 0 || vx >= cols || vy <= 1 || vy >= rows);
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
    this.placeProps(o);
    // blood flows over a hidden micro-height field: gentle bumps + a drain toward the bottom-right
    this.height = new Float32Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let v = nz(x, y, 0.045, 0.3) * 0.6 + nz(x, y, 0.11, 1.9) * 0.25 + nz(x, y, 0.27, 4.1) * 0.08;
      v += (x / this.w) * 0.25 + (y / this.h) * 0.35;
      this.height[y * this.w + x] = v;
    }
  }

  // ---------------------------------------------------------------- tiles
  paint(o) {
    const T = this.T, VW = this.VW, mt = this.mt, hg = this.hg, P = Pack.tiles;
    this.floorC = makeCanvas(this.w, this.h); const g = this.floorC.getContext('2d');
    this.cliffC = makeCanvas(this.w, this.h); const cc = this.cliffC.getContext('2d');
    this.topC = makeCanvas(this.w, this.h); const tc = this.topC.getContext('2d');
    this.faceC = makeCanvas(this.w, this.h); const fc = this.faceC.getContext('2d');
    const tile = (ctx, img, col, row, c, r) => ctx.drawImage(img, col * T, row * T, T, T, c * T, r * T, T, T);
    // ground
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const k = [mt[r * VW + c], mt[r * VW + c + 1], mt[(r + 1) * VW + c], mt[(r + 1) * VW + c + 1]];
      const lo = Math.min(...k), hi = Math.max(...k);
      if (lo === hi) { tile(g, P.base, Math.floor(rnd() * 4), lo, c, r); continue; }
      const i = (k[0] === hi ? 1 : 0) + (k[1] === hi ? 2 : 0) + (k[2] === hi ? 4 : 0) + (k[3] === hi ? 8 : 0);
      const v = rnd() < 0.5 ? 0 : 1;
      tile(g, hi === 1 ? P.grassDirt : P.dirtDecay, v * 4 + i % 4, Math.floor(i / 4), c, r);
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
    this.faceH = new Uint8Array(w * h);     // face height above each foot pixel
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      if (!this.faceM[y * w + x] || (y + 1 < h && this.faceM[(y + 1) * w + x])) continue;
      let k = 0; while (y - k >= 0 && this.faceM[(y - k) * w + x]) k++;
      if (y + 1 < h) this.faceH[(y + 1) * w + x] = Math.min(255, k);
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
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
    let hitX = false, hitY = false;
    for (let i = 0; i < steps; i++) {
      const sx = dx / steps, sy = dy / steps;
      const bx = this.blocked(e.x + sx, e.y, r), by = this.blocked(e.x, e.y + sy, r);
      if (!bx) e.x += sx; else hitX = true;
      if (!by) e.y += sy; else hitY = true;
      if (bx && (by || Math.abs(sy) < Math.abs(sx) * 0.3) || by && Math.abs(sx) < Math.abs(sy) * 0.3) {
        for (const a of [0.55, -0.55, 1.0, -1.0, 1.35, -1.35]) {
          const c = Math.cos(a), s = Math.sin(a), k = Math.cos(a) * 0.9, nx = (sx * c - sy * s) * k, ny = (sx * s + sy * c) * k;
          if (!this.blocked(e.x + nx, e.y + ny, r)) { e.x += nx; e.y += ny; break; }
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
      this.open[gy * this.gw + gx] = A.blocked(x, y, r + 1) ? 0 : 1;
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
    L.fillStyle = this.on ? 'rgb(76,70,86)' : 'rgb(128,128,128)'; L.fillRect(0, 0, w, h);
    if (!this.on) return;
    L.globalCompositeOperation = 'lighter';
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
