// Core: constants, math, RNG, input, camera.
'use strict';

const W = 640, H = 360, TILE = 24;
const WS = 1.45; // world scale vs. the original 16px design (speeds, reaches)
const DT = 1 / 60;

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sign = v => v < 0 ? -1 : v > 0 ? 1 : 0;
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInCubic = t => t * t * t;
const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

// --- RNG (mulberry32) ---
function RNG(seed) {
  let a = seed >>> 0;
  const r = () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + r() * (hi - lo);
  r.int = (lo, hi) => Math.floor(lo + r() * (hi - lo + 1));
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.chance = p => r() < p;
  return r;
}
const rnd = RNG((Math.random() * 1e9) | 0); // fx rng
const rr = (a, b) => a + Math.random() * (b - a);

// --- INPUT ---
const Input = {
  keys: new Set(), pressed: new Set(), released: new Set(),
  mouse: { x: W / 2, y: H / 2, down: [false, false, false], pressed: [false, false, false], released: [false, false, false], moved: false },
  pad: null, padPrev: {}, usingPad: false,
  buffer: {}, // action -> time remaining
  init(canvas) {
    window.addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code); this.usingPad = false;
      Audio2.unlock();
    });
    window.addEventListener('keyup', e => { this.keys.delete(e.code); this.released.add(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.down = [false, false, false]; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('mousemove', e => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) / r.width * W;
      this.mouse.y = (e.clientY - r.top) / r.height * H;
      this.mouse.moved = true; this.usingPad = false;
    });
    window.addEventListener('mousedown', e => {
      this.mouse.down[e.button] = true; this.mouse.pressed[e.button] = true; this.usingPad = false;
      Audio2.unlock();
    });
    window.addEventListener('mouseup', e => { this.mouse.down[e.button] = false; this.mouse.released[e.button] = true; });
  },
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    this.pad = null;
    for (const p of pads) if (p && p.connected) { this.pad = p; break; }
    if (this.pad) {
      const p = this.pad;
      const any = p.buttons.some(b => b.pressed) || p.axes.some(a => Math.abs(a) > 0.4);
      if (any) this.usingPad = true;
    }
  },
  padBtn(i) { return this.pad && this.pad.buttons[i] && this.pad.buttons[i].pressed; },
  padPressed(i) { return this.padBtn(i) && !this.padPrev[i]; },
  down(a) {
    const k = this.keys, m = this.mouse;
    switch (a) {
      case 'attack': return m.down[0] || k.has('KeyJ') || this.padBtn(2);
      case 'heavy': return m.down[2] || k.has('KeyK') || this.padBtn(3) || this.padBtn(7);
      case 'dodge': return k.has('Space') || k.has('ShiftLeft') || this.padBtn(0) || this.padBtn(5);
    }
    return false;
  },
  hit(a) {
    const p = this.pressed, m = this.mouse;
    switch (a) {
      case 'attack': return m.pressed[0] || p.has('KeyJ') || this.padPressed(2);
      case 'heavy': return m.pressed[2] || p.has('KeyK') || this.padPressed(3) || this.padPressed(7);
      case 'dodge': return p.has('Space') || p.has('ShiftLeft') || this.padPressed(0) || this.padPressed(5);
      case 'interact': return p.has('KeyE') || this.padPressed(1);
      case 'flask': return p.has('KeyQ') || p.has('KeyF') || this.padPressed(4);
      case 'pause': return p.has('Escape') || p.has('KeyP') || this.padPressed(9);
      case 'confirm': return p.has('Enter') || p.has('Space') || p.has('KeyE') || m.pressed[0] || this.padPressed(0) || this.padPressed(9);
      case 'map': return p.has('Tab') || p.has('KeyM') || this.padPressed(8);
    }
    return false;
  },
  releasedAct(a) {
    if (a === 'heavy') return this.mouse.released[2] || this.released.has('KeyK') || (this.padPrev[3] && !this.padBtn(3)) || (this.padPrev[7] && !this.padBtn(7));
    return false;
  },
  move() {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    if (this.pad) {
      const ax = this.pad.axes[0] || 0, ay = this.pad.axes[1] || 0;
      const m = Math.hypot(ax, ay);
      if (m > 0.22) { const s = Math.min(1, (m - 0.22) / 0.7) / m; x += ax * s; y += ay * s; }
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  },
  // aim vector in world space relative to a screen-space origin
  aim(ox, oy) {
    if (this.pad && this.usingPad) {
      const ax = this.pad.axes[2] || 0, ay = this.pad.axes[3] || 0;
      if (Math.hypot(ax, ay) > 0.35) return Math.atan2(ay, ax);
      return null; // fall back to movement dir
    }
    return Math.atan2(this.mouse.y - oy, this.mouse.x - ox);
  },
  endFrame() {
    this.pressed.clear(); this.released.clear();
    this.mouse.pressed = [false, false, false]; this.mouse.released = [false, false, false];
    if (this.pad) for (let i = 0; i < this.pad.buttons.length; i++) this.padPrev[i] = this.pad.buttons[i].pressed;
  },
};

// --- CAMERA ---
const Cam = {
  x: 0, y: 0, tx: 0, ty: 0,
  trauma: 0, kickX: 0, kickY: 0, kvx: 0, kvy: 0,
  ox: 0, oy: 0, // final integer offset
  shake(t) { this.trauma = Math.min(1, this.trauma + t); },
  kick(ang, amt) { this.kvx += Math.cos(ang) * amt * 60; this.kvy += Math.sin(ang) * amt * 60; },
  snap(x, y) { this.x = x - W / 2; this.y = y - H / 2; },
  update(dt, fx, fy, bounds) {
    const tx = fx - W / 2, ty = fy - H / 2;
    const k = 1 - Math.exp(-dt * 7);
    this.x += (tx - this.x) * k; this.y += (ty - this.y) * k;
    if (bounds) {
      this.x = clamp(this.x, -16, bounds.w - W + 16);
      this.y = clamp(this.y, -16, bounds.h - H + 16);
    }
    // spring kick
    this.kvx += (-this.kickX * 260 - this.kvx * 22) * dt;
    this.kvy += (-this.kickY * 260 - this.kvy * 22) * dt;
    this.kickX += this.kvx * dt; this.kickY += this.kvy * dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * (Settings.shake ? 7 : 0);
    const t = performance.now() / 1000;
    const sx = s * (Math.sin(t * 71.3) * 0.6 + Math.sin(t * 113.7) * 0.4);
    const sy = s * (Math.sin(t * 83.1 + 1.3) * 0.6 + Math.sin(t * 127.9 + 2) * 0.4);
    this.ox = Math.round(this.x + sx + this.kickX);
    this.oy = Math.round(this.y + sy + this.kickY);
  },
};

const Settings = { shake: true, gore: true, volume: 0.8, music: 0.5 };
try { Object.assign(Settings, JSON.parse(localStorage.getItem('ashen_settings') || '{}')); } catch (e) {}
