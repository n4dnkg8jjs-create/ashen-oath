// FEEL — core: constants, math, input (with buffering), camera, tuning.
'use strict';

const W = 480, H = 270;          // internal resolution (integer-scaled to the window): closer in on the knight
const DT = 1 / 60;               // fixed simulation step
const TAU = Math.PI * 2;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeOutQuad = t => 1 - (1 - t) * (1 - t);
const easeInOutQuad = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
// framerate-independent exponential damping toward a target
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

// deterministic RNG (tests are reproducible)
let _seed = 1234567;
function srand(s) { _seed = s >>> 0; }
function rnd() { _seed |= 0; _seed = _seed + 0x6D2B79F5 | 0; let t = Math.imul(_seed ^ _seed >>> 15, 1 | _seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a);
const rpick = arr => arr[Math.floor(rnd() * arr.length)];

const Settings = { volume: 0.7, music: 0.0, shake: true };

// ------------------------------------------------------------------ TUNING
// Every number that shapes the feel lives here (F1 shows a live panel).
const TUNE = {
  // movement
  runSpeed: 104,         // px/s
  accelTime: 0.075,      // seconds 0 -> full speed
  decelTime: 0.06,       // seconds full -> 0
  turnBoost: 2.2,        // extra accel when reversing direction (snappy turnarounds)
  // dodge roll: the sheet's dive + tumble carry him rollDist over rollTime; its landing frame is rollRecover
  rollDist: 56, rollTime: 0.335, rollRecover: 0.10, rollAnim: 1, rollIFrom: 0.03, rollITo: 0.275, rollCooldown: 0.06, slideMax: 235, rollSteer: 5,
  // combat
  bufferTime: 0.22,      // input buffer window
  hitstopBase: 3, hitstopPerDmg: 0.18, hitstopKill: 6, hitstopMax: 12,
  shakeHit: 0.22, shakeKill: 0.5,
  magnetRange: 46, magnetAngle: 0.9,   // soft aim assist toward enemies
  javSpeed: 1.35,        // javelin flight speed x the pack's (faster = flatter = easier to aim)
  // gore
  gore: 1.2,             // global multiplier for particle counts
  dropSize: 1.25,        // splat size per drop (scaled to the pack's ~40 px characters)
  flow: 1.0,             // fluid flow rate
  dryTime: 12,           // seconds until a stain is fully dried
  bloodLife: 20,         // seconds after a stain was last freshened before it fades away
  bloodFade: 6,          //   ...over this long
  bodyLife: 9,           // seconds a body or chunk lies at rest before it fades away
  slope: 0.55,           // how strongly the floor's micro-slope steers flowing blood
};

// ------------------------------------------------------------------ INPUT (with buffering)
const Input = {
  keys: new Set(), pressed: new Set(), mouse: { x: W / 2, y: H / 2, down: [0, 0, 0], pressed: [0, 0, 0], moved: false },
  buf: {}, weapon: null,   // action -> seconds left in buffer; a weapon switch request
  scripted: null,          // tests drive input through this: {move:{x,y}, aim:{x,y}, hit:Set}
  init(canvas) {
    addEventListener('keydown', e => {
      const wk = { Digit1: 'sword', Digit2: 'flail', Digit3: 'halberd', Digit4: 'spear' }[e.code]; if (wk) this.weapon = wk;
      if (e.code === 'KeyQ') this.weapon = WEAPON_ORDER[(WEAPON_ORDER.indexOf(Game.player.weapon) + 1) % 4];
      if (['Space', 'Tab', 'F1', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code); Audio2.unlock();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { Touch.on = false; const r = canvas.getBoundingClientRect(); this.mouse.x = (e.clientX - r.left) / r.width * W; this.mouse.y = (e.clientY - r.top) / r.height * H; this.mouse.moved = true; });
    addEventListener('mousedown', e => { this.mouse.down[e.button] = 1; this.mouse.pressed[e.button] = 1; Audio2.unlock(); });
    addEventListener('mouseup', e => { this.mouse.down[e.button] = 0; });
  },
  pad() { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of ps) if (p && p.connected) return p; return null; },
  // called once per sim step BEFORE game update
  poll(dt) {
    for (const k in this.buf) this.buf[k] -= dt;
    const S = this.scripted;
    const p = this.pad();
    const hit = a => {
      if (S) return S.hit.has(a);
      const k = this.pressed, m = this.mouse.pressed;
      switch (a) {
        case 'attack': return m[0] || k.has('KeyJ') || (p && p.buttons[2] && p.buttons[2].pressed && !this._pp2);
        case 'heavy': return m[2] || (p && p.buttons[3] && p.buttons[3].pressed && !this._pp3);      // (K is the lab's shopkeeper now)
        case 'roll': return k.has('Space') || k.has('ShiftLeft') || (p && p.buttons[0] && p.buttons[0].pressed && !this._pp0);
      }
      return false;
    };
    for (const a of ['attack', 'heavy', 'roll']) if (hit(a)) this.buf[a] = TUNE.bufferTime;
    if (p) { this._pp0 = p.buttons[0] && p.buttons[0].pressed; this._pp2 = p.buttons[2] && p.buttons[2].pressed; this._pp3 = p.buttons[3] && p.buttons[3].pressed; }
  },
  consume(a) { if (this.buf[a] > 0) { this.buf[a] = 0; return true; } return false; },
  buffered(a) { return this.buf[a] > 0; },
  held(a) {
    if (this.scripted) return this.scripted.held && this.scripted.held.has(a);
    const p = this.pad();
    if (a === 'heavy') return this.mouse.down[2] || (p && p.buttons[3] && p.buttons[3].pressed) || Touch.heavy;
    return false;
  },
  move() {
    if (this.scripted) return this.scripted.move || { x: 0, y: 0 };
    if (Touch.stick) return Touch.vec();
    let x = 0, y = 0; const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1; if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1; if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    const p = this.pad();
    if (p) { const ax = p.axes[0] || 0, ay = p.axes[1] || 0, m = Math.hypot(ax, ay); if (m > 0.2) { const s = Math.min(1, (m - 0.2) / 0.75) / m; x += ax * s; y += ay * s; } }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    return { x, y };
  },
  // world-space aim point (null = use movement direction)
  aimWorld() {
    if (this.scripted) return this.scripted.aim || null;
    const p = this.pad();
    if (p && Math.hypot(p.axes[2] || 0, p.axes[3] || 0) > 0.4) return { dir: Math.atan2(p.axes[3], p.axes[2]) };
    if (Touch.on) return null;            // touch: attacks follow movement + aim assist
    return { x: this.mouse.x + Cam.x, y: this.mouse.y + Cam.y };
  },
  endFrame() { this.pressed.clear(); this.mouse.pressed = [0, 0, 0]; if (this.scripted) this.scripted.hit = new Set(); },
};

// ------------------------------------------------------------------ CAMERA
const Cam = {
  x: 0, y: 0, trauma: 0, kx: 0, ky: 0, kvx: 0, kvy: 0, ox: 0, oy: 0, t: 0,
  snap(x, y) { this.x = x - W / 2; this.y = y - H / 2; this.fx = this.x; this.fy = this.y; this.ox = Math.round(this.x); this.oy = Math.round(this.y); },
  shake(a) { this.trauma = Math.min(1, this.trauma + a); },
  kick(ang, amt) { this.kvx += Math.cos(ang) * amt * 70; this.kvy += Math.sin(ang) * amt * 70; },
  update(dt, tx, ty, bounds) {
    this.t += dt;
    this.x = damp(this.x, tx - W / 2, 9, dt); this.y = damp(this.y, ty - H / 2, 9, dt);
    if (bounds) { this.x = clamp(this.x, bounds.x0, bounds.x1 - W); this.y = clamp(this.y, bounds.y0, bounds.y1 - H); }
    // critically-damped spring for directional kicks
    this.kvx += (-this.kx * 320 - this.kvx * 26) * dt; this.kvy += (-this.ky * 320 - this.kvy * 26) * dt;
    this.kx += this.kvx * dt; this.ky += this.kvy * dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const s = Settings.shake ? this.trauma * this.trauma * 6 : 0, t = this.t;
    const sx = s * (Math.sin(t * 61.7) * 0.6 + Math.sin(t * 97.3 + 1) * 0.4);
    const sy = s * (Math.sin(t * 73.1 + 2) * 0.6 + Math.sin(t * 119.9) * 0.4);
    this.fx = this.x + this.kx + sx; this.fy = this.y + this.ky + sy;          // exact (the post shader scrolls by fractions of a pixel)
    this.ox = Math.round(this.fx); this.oy = Math.round(this.fy);
  },
};

// ------------------------------------------------------------------ THE SCREEN
// The page is the game: the canvas fills the window at the largest scale that fits, centred on near-black. A whole-number
// scale when one fills the window nearly as well (crisp, every art pixel the same size); otherwise the exact fit, still
// sampled nearest (a pixel here and there a device pixel wider). F (or the menus) toggles the browser's full screen.
const Screen = {
  scale: 1, integer: true,
  fit(cv, post) {
    const vw = Math.max(1, innerWidth), vh = Math.max(1, innerHeight), f = Math.min(vw / W, vh / H), si = Math.floor(f);
    const s = si >= 1 && si / f >= 0.9 ? si : f; this.scale = s; this.integer = s === si;
    const cw = Math.max(1, Math.floor(W * s)), ch = Math.max(1, Math.floor(H * s));
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    if (post) {                       // the shader draws at the real screen resolution, so the sub-pixel scroll shows
      const dpr = window.devicePixelRatio || 1, bw = Math.max(W, Math.round(cw * dpr)), bh = Math.max(H, Math.round(ch * dpr));
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    }
    return s;
  },
  full() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  canFull() { const d = document.documentElement; return !!(d.requestFullscreen || d.webkitRequestFullscreen); },
  toggle() {
    try {
      if (this.full()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      const d = document.documentElement, r = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen && d.webkitRequestFullscreen();
      if (r && r.catch) r.catch(() => {});
    } catch (e) {}
  },
};

function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return c; }
