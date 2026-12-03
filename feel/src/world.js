// FEEL — test arena: floor, walls with a visible top wall face, solid pillars,
// and a hidden micro-height field that blood flows across.
'use strict';

class Arena {
  constructor(w, h, opts = {}) {
    this.w = w; this.h = h;
    this.wallTop = 40;            // y where the floor begins (top wall face spans y 16..40)
    this.faceTop = 16;
    this.side = 16;               // side/bottom wall thickness (seen from above)
    this.pillars = opts.pillars || [];
    // height field: low-frequency bumps + a gentle tilt, so pools settle and creep naturally
    this.height = new Float32Array(w * h);
    const seed = opts.seed || 7;
    const n = (x, y, f, p) => Math.sin(x * f + p + seed) * Math.cos(y * f * 0.83 - p * 1.7 + seed * 0.3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = n(x, y, 0.045, 0.3) * 0.6 + n(x, y, 0.11, 1.9) * 0.25 + n(x, y, 0.27, 4.1) * 0.08;
      v += (x / w) * 0.25 + (y / h) * 0.35;           // the room drains gently toward the bottom-right
      // grout lines between flagstones are slightly lower -> blood runs along them
      if (x % 24 === 0 || y % 20 === 0) v -= 0.14;
      this.height[y * w + x] = v;
    }
    this.floorC = makeCanvas(w, h);
    this.paintFloor();
  }
  solid(x, y) {
    if (x < this.side || x >= this.w - this.side || y < this.wallTop || y >= this.h - this.side) return true;
    for (const p of this.pillars) if (Math.hypot(x - p.x, (y - p.y) * 1.3) < p.r) return true;
    return false;
  }
  // circle-vs-world collision with sliding
  move(e, dx, dy, r) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
    let hitX = false, hitY = false;
    for (let i = 0; i < steps; i++) {
      const sx = dx / steps, sy = dy / steps;
      if (!this.blocked(e.x + sx, e.y, r)) e.x += sx; else hitX = true;
      if (!this.blocked(e.x, e.y + sy, r)) e.y += sy; else hitY = true;
    }
    return { hitX, hitY };
  }
  blocked(x, y, r) {
    for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r * 0.6], [0, r * 0.6], [-r * 0.7, -r * 0.4], [r * 0.7, -r * 0.4], [-r * 0.7, r * 0.4], [r * 0.7, r * 0.4]])
      if (this.solid(x + ox, y + oy)) return true;
    return false;
  }
  paintFloor() {
    const c = this.floorC.getContext('2d'), w = this.w, h = this.h;
    const img = c.createImageData(w, h), d = img.data;
    const put = (i, r, g, b) => { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (y < this.faceTop || x < this.side || x >= w - this.side || y >= h - this.side) { put(i, 14, 12, 17); continue; }
      if (y < this.wallTop) {   // wall face: brick courses
        const row = Math.floor((y - this.faceTop) / 6), bx = (x + (row % 2) * 9) % 18;
        const mortar = (y - this.faceTop) % 6 === 0 || bx === 0;
        const v = mortar ? 28 : 52 - (y - this.faceTop) * 0.6 + ((x * 7 + row * 13) % 5);
        put(i, v, v - 3, v + 4); continue;
      }
      // flagstones: 24x20 with grout, slight per-stone tone variation
      const sx = Math.floor(x / 24), sy = Math.floor(y / 20);
      const grout = x % 24 === 0 || y % 20 === 0;
      const tone = ((sx * 73 + sy * 151) % 9) - 4;
      const noise = ((x * 13 + y * 7 + (x * y) % 11) % 7) - 3;
      let v = grout ? 34 : 62 + tone + noise * 0.6;
      if (!grout && (x % 24 === 1 || y % 20 === 1)) v += 6;     // lit stone edge
      if (!grout && (x % 24 === 23 || y % 20 === 19)) v -= 7;   // shadowed stone edge
      put(i, v, v - 4, v - 1);
    }
    // contact shadow under the wall face
    for (let x = this.side; x < w - this.side; x++) for (let k = 0; k < 4; k++) {
      const i = (this.wallTop + k) * w + x; const f = 0.55 + k * 0.1;
      d[i * 4] *= f; d[i * 4 + 1] *= f; d[i * 4 + 2] *= f;
    }
    c.putImageData(img, 0, 0);
    // pillars (simple stone cylinders seen from above)
    for (const p of this.pillars) {
      c.fillStyle = '#1b181e'; c.beginPath(); c.ellipse(p.x, p.y + 2, p.r + 1, (p.r + 1) / 1.3, 0, 0, TAU); c.fill();
    }
  }
  drawPillar(ctx, p) {
    ctx.fillStyle = '#2d2a31'; ctx.fillRect(Math.round(p.x - p.r), Math.round(p.y - 30), Math.round(p.r * 2), 30);
    ctx.fillStyle = '#3b3740'; ctx.fillRect(Math.round(p.x - p.r), Math.round(p.y - 30), 3, 30);
    ctx.fillStyle = '#4a4550'; ctx.beginPath(); ctx.ellipse(Math.round(p.x), Math.round(p.y - 30), p.r, p.r / 1.3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0c0b0e'; ctx.fillRect(Math.round(p.x - p.r), Math.round(p.y - 1), Math.round(p.r * 2), 2);
  }
}
