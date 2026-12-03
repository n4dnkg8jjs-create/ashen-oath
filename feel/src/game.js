// FEEL — loop, hit orchestration (hitstop/shake/kick/slowmo), rendering, sandbox + scripted tests.
'use strict';

const Game = {
  frame: 0, hitstop: 0, slow: 0, slowScale: 0.3, hurtFlash: 0, killFlash: 0, manual: false, debug: false, sel: 0,
  init() {
    this.cv = document.getElementById('screen'); this.ctx = this.cv.getContext('2d'); this.ctx.imageSmoothingEnabled = false;
    Input.init(this.cv);
    addEventListener('resize', () => this.resize()); this.resize();
    const q = new URLSearchParams(location.search);
    if (q.get('test')) { this.manual = true; this.test(q.get('test')); }
    else this.sandbox();
    if (!this.manual) this.loop();
  },
  resize() {
    const s = Math.max(1, Math.floor(Math.min(innerWidth / W, innerHeight / H)));
    this.cv.style.width = W * s + 'px'; this.cv.style.height = H * s + 'px';
  },
  setup(o = {}) {
    srand(o.seed || 99);
    this.arena = new Arena(o.w || 480, o.h || 300, { pillars: o.pillars || [], seed: o.seed || 7 });
    Blood.init(this.arena); FX.reset();
    this.player = new Knight(o.px || 120, o.py || 170);
    this.enemies = []; this.hitstop = 0; this.slow = 0; this.frame = 0;
    Cam.snap(this.player.x, this.player.y - 10);
  },
  sandbox() {
    this.setup({ w: 640, h: 420, pillars: [{ x: 200, y: 140, r: 9 }, { x: 440, y: 300, r: 9 }], px: 320, py: 220 });
    this.wave = 0; this.spawnWave();
  },
  spawnWave() {
    this.wave++;
    const n = 2 + Math.min(6, this.wave);
    for (let i = 0; i < n; i++) {
      const a = rr(0, TAU), d = rr(110, 180);
      const x = clamp(this.player.x + Math.cos(a) * d, 40, this.arena.w - 40), y = clamp(this.player.y + Math.sin(a) * d, 60, this.arena.h - 40);
      const e = new Hollow(x, y); e.cd = rr(0.8, 2); this.enemies.push(e);
      FX.ring(x, y, 2, 14, 0.4, '#743660'); FX.puff(x, y, 6, 20, null, '#3a2a44');
    }
  },

  // ---------------------------------------------------------------- combat glue
  hitEnemy(p, e, A, cut, away) {
    const hx = e.x, hy = e.y - 12;
    const killed = e.hurt(this, A, cut, away);
    const stop = Math.min(TUNE.hitstopMax, Math.round(TUNE.hitstopBase + A.dmg * TUNE.hitstopPerDmg + (A.stop || 0) + (killed ? TUNE.hitstopKill : 0)));
    this.hitstop = Math.max(this.hitstop, stop);
    Cam.shake((A.shake || TUNE.shakeHit) * (killed ? 1.6 : 1)); Cam.kick(away, (A.kick || 2) * (killed ? 1.3 : 1));
    FX.impact(hx, hy, cut, A.heavy || A.finisher || killed);
    FX.mark(hx, hy, cut, A.heavy || A.finisher ? 11 : 8);
    FX.spark(hx, hy, away, killed ? 14 : 8, 220);
    Audio2.play(A.heavy || A.finisher || killed ? 'hitHeavy' : 'hit');
    if (!killed) Audio2.play('splat');
  },
  onKill(e) {
    this.killFlash = 0.06;
    if (this.enemies.every(o => o.dead || o === e)) { this.slow = 0.45; this.hitstop = Math.max(this.hitstop, 9); }
  },

  // ---------------------------------------------------------------- update
  update(dt) {
    this.frame++;
    Input.poll(dt);
    if (Input.pressed.has('F1')) this.debug = !this.debug;
    if (this.debug) this.debugKeys();
    if (Input.pressed.has('KeyR') && !this.manual) this.sandbox();
    if (this.hitstop > 0) {
      // the world freezes; only the camera keeps moving (shake/kick) and victims shudder
      this.hitstop--;
      if (this.hitstop === 0) for (const e of this.enemies) e.jitter = 0;
      Cam.update(dt, this.player.x, this.player.y - 10, this.camBounds());
      return;
    }
    let sdt = dt;
    if (this.slow > 0) { this.slow -= dt; sdt = dt * this.slowScale; }
    this.player.update(sdt, this);
    for (const e of this.enemies) if (!e.dead) e.update(sdt, this);
    this.enemies = this.enemies.filter(e => !e.dead);
    Blood.update(sdt); FX.update(sdt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt); this.killFlash = Math.max(0, this.killFlash - dt);
    if (!this.manual && !this.enemies.length) { this.waveT = (this.waveT || 0) + dt; if (this.waveT > 1.6) { this.waveT = 0; this.spawnWave(); } }
    const P = this.player, look = 14;
    Cam.update(dt, P.x + Math.cos(P.aim) * look, P.y - 10 + Math.sin(P.aim) * look * 0.6, this.camBounds());
  },
  camBounds() { return { x0: 0, y0: 0, x1: Math.max(W, this.arena.w), y1: Math.max(H, this.arena.h) }; },

  // ---------------------------------------------------------------- render
  render() {
    const c = this.ctx, cx = Cam.ox, cy = Cam.oy;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#0a090c'; c.fillRect(0, 0, W, H);
    c.drawImage(this.arena.floorC, -cx, -cy);
    Blood.drawFloor(c, cx, cy, Blood.time);
    c.setTransform(1, 0, 0, 1, -cx, -cy);
    // shadows
    c.fillStyle = 'rgba(6,4,8,0.5)';
    const sh = (x, y, w) => { c.fillRect(Math.round(x - w), Math.round(y - 1), w * 2, 2); c.fillRect(Math.round(x - w + 1), Math.round(y - 2), w * 2 - 2, 4); };
    sh(this.player.x, this.player.y, 5);
    for (const e of this.enemies) sh(e.x, e.y, 6);
    Blood.drawShadows(c);
    FX.drawUnder(c);
    // y-sorted bodies, gibs, pillars
    const list = [];
    for (const g of Blood.gibs) list.push([g.y + (g.rest ? -6 : 0), () => Blood.drawGib(c, g)]);
    for (const e of this.enemies) list.push([e.y, () => e.draw(c)]);
    for (const p of this.arena.pillars) list.push([p.y, () => this.arena.drawPillar(c, p)]);
    list.push([this.player.y, () => this.player.draw(c)]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, d] of list) d();
    Blood.drawAir(c);
    FX.drawOver(c);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // overlays
    if (!this.vig) { this.vig = makeCanvas(W, H); const v = this.vig.getContext('2d'), g = v.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(4,2,6,0.6)'); v.fillStyle = g; v.fillRect(0, 0, W, H); }
    c.drawImage(this.vig, 0, 0);
    if (this.hurtFlash > 0) { c.fillStyle = `rgba(150,10,14,${this.hurtFlash})`; c.fillRect(0, 0, W, H); }
    if (this.killFlash > 0) { c.fillStyle = 'rgba(255,240,220,0.06)'; c.fillRect(0, 0, W, H); }
    this.hud(c);
  },
  hud(c) {
    c.font = '8px monospace'; c.fillStyle = '#8a8090';
    if (this.label) { c.fillStyle = '#d8cfb4'; c.fillText(this.label, 6, 12); c.fillStyle = '#6a6070'; if (this.sub) c.fillText(this.sub, 6, 22); }
    if (!this.manual) {
      c.fillStyle = '#5a5262';
      c.fillText('WASD move  MOUSE aim  LMB combo  RMB hold: heavy  SPACE roll  R reset  F1 tuning', 6, H - 6);
      c.fillStyle = '#3a0a0c'; c.fillRect(6, 6, 80, 4); c.fillStyle = '#a3302a'; c.fillRect(6, 6, 80 * Math.max(0, this.player.hp) / 100, 4);
    }
    if (this.debug) {
      const keys = Object.keys(TUNE);
      c.fillStyle = 'rgba(8,6,10,0.85)'; c.fillRect(W - 150, 4, 146, keys.length * 9 + 14);
      c.fillStyle = '#a0a0a0'; c.fillText('[ ] select   - = adjust', W - 146, 12);
      keys.forEach((k, i) => { c.fillStyle = i === this.sel ? '#ffd28a' : '#8a8090'; c.fillText(k + ': ' + (+TUNE[k].toFixed(3)), W - 146, 22 + i * 9); });
    }
  },
  debugKeys() {
    const keys = Object.keys(TUNE), P = Input.pressed;
    if (P.has('BracketRight')) this.sel = (this.sel + 1) % keys.length;
    if (P.has('BracketLeft')) this.sel = (this.sel + keys.length - 1) % keys.length;
    const k = keys[this.sel];
    if (P.has('Equal')) TUNE[k] = +(TUNE[k] * 1.1 + 0.001).toFixed(4);
    if (P.has('Minus')) TUNE[k] = +(TUNE[k] / 1.1).toFixed(4);
  },
  loop() {
    let last = performance.now(), acc = 0;
    const f = now => {
      acc += Math.min(0.25, (now - last) / 1000); last = now;
      while (acc >= DT) { this.update(DT); Input.endFrame(); acc -= DT; }
      this.render(); requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  },
  // ---------------------------------------------------------------- tests (scripted, deterministic)
  step(n) { for (let i = 0; i < n; i++) { this.scriptTick && this.scriptTick(this.t); this.update(DT); Input.endFrame(); this.t += DT; } this.render(); },
  test(name) {
    this.t = 0;
    const S = Input.scripted = { move: { x: 0, y: 0 }, aim: null, hit: new Set(), held: new Set() };
    const press = a => S.hit.add(a);
    const aimAt = (x, y) => { S.aim = { x, y }; };
    const goTo = (x, y, tol = 3) => { const P = this.player, dx = x - P.x, dy = y - P.y, d = Math.hypot(dx, dy); S.move = d > tol ? { x: dx / d, y: dy / d } : { x: 0, y: 0 }; return d <= tol; };
    const once = {}; const at = (t0, key, fn) => { if (this.t >= t0 && !once[key]) { once[key] = 1; fn(); } };
    const T = TESTS[name]; if (!T) throw new Error('no test ' + name);
    T.call(this, { S, press, aimAt, goTo, at });
  },
};

// Each test: sets up a scene and installs Game.scriptTick(t) to drive inputs.
const TESTS = {
  // 3-hit combo on a dummy, then a charged heavy that cuts the second one in half
  combo({ S, press, aimAt, goTo, at }) {
    this.setup({ px: 120, py: 170 }); this.label = 'TEST 1  combo + charged heavy'; this.sub = 'directional spray, satellites, pooling, bisection';
    const a = new Hollow(200, 168, { dummy: true, hp: 50 }), b = new Hollow(320, 180, { dummy: true, hp: 34 });
    this.enemies.push(a, b);
    this.scriptTick = t => {
      if (t < 0.9) { goTo(176, 168); aimAt(a.x, a.y - 8); }
      else S.move = { x: 0, y: 0 };
      at(0.95, 'a1', () => press('attack')); at(1.2, 'a2', () => press('attack')); at(1.45, 'a3', () => press('attack'));
      at(1.9, 'a4', () => press('attack')); at(2.15, 'a5', () => press('attack'));
      if (t > 2.8 && t < 3.6) { goTo(288, 182); aimAt(b.x, b.y - 8); }
      if (t > 3.6) { S.move = { x: 0, y: 0 }; aimAt(b.x + 10, b.y - 8); }
      at(3.65, 'h', () => { press('heavy'); S.held.add('heavy'); });
      at(4.4, 'hr', () => S.held.delete('heavy'));
    };
  },
  // decapitation finisher: pulsing arterial fountain, pool creeping along the grout
  arterial({ S, press, aimAt, goTo, at }) {
    this.setup({ px: 200, py: 160, seed: 11 }); this.label = 'TEST 2  decapitation'; this.sub = 'heartbeat arterial spurt riding the toppling body';
    const a = new Hollow(236, 160, { dummy: true, hp: 30 }); this.enemies.push(a);
    this.scriptTick = t => {
      aimAt(a.x, a.y - 8);
      at(0.3, 'a1', () => press('attack')); at(0.55, 'a2', () => press('attack'));
      at(0.8, 'a3', () => { press('attack'); a.hp = 1; srand(4); });
      if (t > 1.6 && t < 2.3) S.move = { x: -1, y: 0.2 }; else S.move = { x: 0, y: 0 };
    };
    // force the finisher into a decapitation for this test
    const die = a.die.bind(a); a.die = (G, A, cut, away) => die(G, Object.assign({}, A, { style: 'decap' }), cut, away);
  },
  // kills next to the wall: spatter on the wall face, drips crawl down and feed the pool
  wall({ S, press, aimAt, goTo, at }) {
    this.setup({ px: 160, py: 110 }); this.label = 'TEST 3  wall spatter + drips'; this.sub = 'stick-slip drips run down the brick face into the floor pool';
    const es = [new Hollow(160, 60, { dummy: true, hp: 30 }), new Hollow(240, 58, { dummy: true, hp: 30 }), new Hollow(320, 62, { dummy: true, hp: 30 })];
    this.enemies.push(...es);
    this.scriptTick = t => {
      const tg = es.find(e => !e.dead);
      if (tg) { goTo(tg.x, tg.y + 26, 4); aimAt(tg.x, tg.y - 14); }
      else S.move = { x: 0, y: 0.4 };
      if (tg && Math.hypot(this.player.x - tg.x, this.player.y - (tg.y + 26)) < 8 && Math.floor(t / 0.22) !== Math.floor((t - DT) / 0.22)) press('attack');
      if (t > 4) S.move = { x: 0, y: 0 };
    };
  },
  // wading through a pool: bloody footprints, smears, kicking gibs around
  footprints({ S, press, aimAt, goTo, at }) {
    this.setup({ px: 90, py: 200, seed: 3 }); this.label = 'TEST 4  footprints + kicked gibs'; this.sub = 'pick up blood, print it out, scatter the remains';
    for (let k = 0; k < 140; k++) Blood.stamp(220 + rr(-22, 22), 196 + rr(-12, 12), 0, 0, rr(0.6, 1.4));
    for (let k = 0; k < 7; k++) { const g = new Gib(k < 2 ? PART.headCut : rpick(PART.chunks), 220 + rr(-18, 18), 196 + rr(-8, 8), 0, 0, 0, 0, { bleed: 0.6, r: 3, ang: rr(0, 6) }); g.rest = true; Blood.gibs.push(g); }
    const path = [[300, 196], [330, 150], [250, 140], [200, 200], [120, 210]];
    let i = 0;
    this.scriptTick = t => {
      if (t < 0.6) { S.move = { x: 0, y: 0 }; return; }
      if (i < path.length && goTo(path[i][0], path[i][1], 6)) i++;
      if (i >= path.length) S.move = { x: 0, y: 0 };
      at(2.6, 'r', () => { press('roll'); });
    };
  },
  // a real fight: bot-driven knight vs a pack (combos, heavies, rolls)
  carnage({ S, press, aimAt, goTo, at }) {
    this.setup({ w: 480, h: 300, px: 240, py: 170, seed: 21 }); this.label = 'TEST 5  carnage'; this.sub = 'bot playtest: combo / heavy / roll vs a pack';
    for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; const e = new Hollow(240 + Math.cos(a) * 120, 170 + Math.sin(a) * 80, { hp: 34 }); e.cd = 0.6 + k * 0.25; this.enemies.push(e); }
    let next = 0, heavyT = -1;
    this.scriptTick = t => {
      const P = this.player; const es = this.enemies.filter(e => !e.dead);
      if (!es.length) { S.move = { x: 0, y: 0 }; return; }
      es.sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y));
      const e = es[0], d = Math.hypot(e.x - P.x, e.y - P.y);
      aimAt(e.x, e.y - 8);
      const threat = es.find(o => o.state === 'windup' && o.t > 0.18 && Math.hypot(o.x - P.x, o.y - P.y) < 34);
      if (threat && P.state !== 'roll') { const a = Math.atan2(P.y - threat.y, P.x - threat.x) + 0.9; S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); return; }
      if (d > 24) goTo(e.x, e.y); else S.move = { x: 0, y: 0 };
      if (heavyT > 0 && t - heavyT > 0.6) { S.held.delete('heavy'); heavyT = -1; }
      if (d < 30 && t > next) {
        if (es.length >= 3 && rnd() < 0.18 && heavyT < 0) { press('heavy'); S.held.add('heavy'); heavyT = t; next = t + 1.2; }
        else { press('attack'); next = t + 0.2; }
      }
    };
  },
  // time-lapse of a stain drying (dryTime shortened for the demo)
  drying({ S, press, aimAt, at }) {
    this.setup({ px: 180, py: 170, seed: 5 }); this.label = 'TEST 6  flow + drying (time-lapse)'; this.sub = 'fresh gloss -> tacky -> dried crust';
    TUNE.dryTime = 6;
    const a = new Hollow(214, 168, { dummy: true, hp: 20 }); this.enemies.push(a);
    this.scriptTick = t => {
      aimAt(a.x, a.y - 8); at(0.3, 'a', () => press('attack')); at(0.55, 'b', () => press('attack')); at(0.8, 'c', () => press('attack'));
      if (t > 1.5 && t < 2.4) S.move = { x: -1, y: 0 }; else S.move = { x: 0, y: 0 };
      at(3.2, 'stop', () => { for (const g of Blood.gibs) g.bleed = 0; Blood.spurts.length = 0; });   // let it dry
    };
  },
  // pure movement: runs, snap turns, rolls
  movement({ S, press, at }) {
    this.setup({ px: 100, py: 160 }); this.label = 'TEST 7  movement'; this.sub = 'accel, skid turns, lean, squash, roll + afterimages';
    const seq = [[0, 1, 0], [0.7, -1, 0], [1.2, 0, -1], [1.6, 0.7, 0.7], [2.3, 1, 0], [3.2, -1, 0.3], [4.0, 0, 0]];
    this.scriptTick = t => {
      for (const [t0, x, y] of seq) if (t >= t0) S.move = { x, y };
      at(2.5, 'r1', () => press('roll')); at(2.9, 'r2', () => press('roll')); at(3.5, 'r3', () => press('roll'));
      S.aim = null;
    };
  },
};
