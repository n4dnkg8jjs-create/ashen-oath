// FEEL — the title screen, the pause menu, controls and settings, drawn on the game canvas in the HUD's fonts and iron.
//   * title: ASHEN OATH over the first floor of a run, dimmed, the camera drifting slowly up through its rooms, embers rising.
//     DESCEND starts (or goes into) the run, FEEL LAB opens the sandbox (?lab=1), CONTROLS, SETTINGS. Coins carried over between
//     runs are a placeholder for now.
//   * pause (Esc or P in play): resume, restart the run (in the lab: reset), controls, settings, main menu.
//   * settings: volume, screen shake, full screen (kept in localStorage).
//   * keyboard (arrows or WASD, Enter or Space, Esc back) and mouse (hover, click); taps on a phone. The first click or key
//     unlocks the audio.
// Tests (?test=) never see it, and ?lab=1, ?depth=, ?seed=, ?map= go straight in. The full screen toggle (F, or the menus) and
// the window fit live in Screen (src/core.js); this file puts them on Game.resize.
'use strict';

const Menu = {
  on: false, page: null, prev: [], sel: 0, t: 0, embers: [], rects: [], skip: true, fresh: false, hover: -1, drift: 0, tap: null,
  // ---------------------------------------------------------------- settings, kept between visits
  load() {
    try { const s = JSON.parse(localStorage.getItem('ashenOath.settings') || 'null'); if (s) { if (typeof s.volume === 'number') Settings.volume = clamp(s.volume, 0, 1); if (typeof s.shake === 'boolean') Settings.shake = s.shake; } } catch (e) {}
  },
  save() { try { localStorage.setItem('ashenOath.settings', JSON.stringify({ volume: Settings.volume, shake: Settings.shake })); } catch (e) {} },
  // called by index.html before Game.init: the title screen unless the address asks for something else
  boot(q) {
    this.load();
    this.skip = !!(q.get('test') || q.get('lab') || q.get('depth') || q.get('seed') || q.get('map'));
    if (!this.skip) { this.open('title'); this.fresh = true; }
    Game.paused = this.on;
  },
  open(page) {
    if (!this.on) this.prev = [];
    else if (page !== this.page && this.page) this.prev.push([this.page, this.sel]);
    this.on = true; this.page = page; this.sel = page === 'settings' || page === 'controls' ? 0 : 0; this.pt = 0; this.hover = -1;
    Game.paused = true;
    if (page === 'pause') Audio2.play('ui', 0.8);
  },
  back() {
    const p = this.prev.pop();
    if (p) { this.page = p[0]; this.sel = p[1]; this.pt = 0; Audio2.play('ui', 0.6); return; }
    if (this.page === 'pause') this.close();
  },
  close() {
    this.on = false; this.page = null; this.prev = []; Game.paused = false; Post.fade = 0; Post.sat = 1;
    const G = Game; if (G.player) Cam.snap(G.player.x, G.player.y - 14);
    Input.buf = {}; Input.mouse.pressed = [0, 0, 0];
  },
  // ---------------------------------------------------------------- the pages
  items() {
    const G = Game, lab = G.lab;
    switch (this.page) {
      case 'title': return [
        { t: 'DESCEND', go: () => this.descend(), hint: 'A NEW RUN INTO THE DEEP' },
        { t: 'FEEL LAB', go: () => this.goto('?lab=1'), hint: 'THE SANDBOX: EVERYTHING UNLOCKED' },
        { t: 'CONTROLS', go: () => this.open('controls') },
        { t: 'SETTINGS', go: () => this.open('settings') }];
      case 'pause': return [
        { t: 'RESUME', go: () => this.close() },
        { t: lab ? 'RESET THE LAB' : 'RESTART RUN', go: () => { this.close(); if (lab) G.sandbox(); else G.startRun(); } },
        { t: 'CONTROLS', go: () => this.open('controls') },
        { t: 'SETTINGS', go: () => this.open('settings') },
        { t: 'MAIN MENU', go: () => { if (lab) this.goto(''); else { this.open('title'); this.prev = []; this.fresh = false; } } }];
      case 'settings': return [
        { t: 'VOLUME', val: () => Math.round(Settings.volume * 100) + '%', bar: () => Settings.volume, adj: d => { Audio2.setVolume(clamp(Math.round((Settings.volume + d * 0.1) * 10) / 10, 0, 1)); this.save(); Audio2.play('ui', 1); } },
        { t: 'SCREEN SHAKE', val: () => Settings.shake ? 'ON' : 'OFF', adj: () => { Settings.shake = !Settings.shake; this.save(); if (Settings.shake) Cam.shake(0.35); } },
        { t: 'FULL SCREEN', val: () => Screen.full() ? 'ON' : 'OFF', adj: () => Screen.toggle(), off: !Screen.canFull() },
        { t: 'BACK', go: () => this.back() }];
      case 'controls': return [{ t: 'BACK', go: () => this.back() }];
    }
    return [];
  },
  goto(search) { location.href = location.pathname + search; },
  descend() {
    const G = Game;
    if (!this.fresh || !G.run) { G.startRun(); }
    this.fresh = false; this.close();
    if (typeof UI !== 'undefined') { UI.cardInit = false; UI.card = null; }
  },
  CONTROLS: [
    ['W A S D', 'MOVE (OR THE ARROWS)'], ['MOUSE', 'AIM'], ['LEFT CLICK', 'ATTACK; KEEP CLICKING TO COMBO'], ['HOLD RIGHT', 'A CHARGED HEAVY BLOW'],
    ['SPACE', 'DODGE ROLL (IT COSTS STAMINA)'], ['HOLD SHIFT', 'GUARD; PRESS AS A BLOW LANDS TO PARRY'], ['F  /  MIDDLE', 'KICK: INTO WALLS, PITS, SPIKES'],
    ['1  2  /  Q', 'THE WEAPON IN EACH HAND / SWAP THEM'], ['5 6 7 8 9 0', 'THE BELT: DRAUGHTS AND BOOKS'],
    ['E', 'OPEN A CHEST, BUY AT THE SHOP'], ['F11', 'FULL SCREEN'], ['ESC  /  P', 'PAUSE'],
  ],
  COMBOS: ['ATTACK ONE THAT REELS: THE RIPOSTE    A RED GLINT: ROLL, NO GUARD HOLDS IT', 'LIGHT, LIGHT, HEAVY: THE CLEAVE    ROLL, ATTACK: THE THRUST    CUT INTO A WIND-UP: A CLASH'],
  LABKEYS: 'LAB: Z X C V B N SPAWN, K SHOPKEEPER, M MAP, R RESET, H ARMOUR, L LIGHT, F1 TUNING',

  // ---------------------------------------------------------------- each step (the sim's clock: steady at 60 a second)
  update(G, dt) {
    this.t += dt; this.pt = (this.pt || 0) + dt;
    const K = Input.pressed, its = this.items(), n = its.length;
    const ok = K.has('Enter') || K.has('Space') || K.has('NumpadEnter');
    if (K.has('ArrowUp') || K.has('KeyW')) { this.sel = (this.sel + n - 1) % n; Audio2.play('ui', 0.7); }
    if (K.has('ArrowDown') || K.has('KeyS')) { this.sel = (this.sel + 1) % n; Audio2.play('ui', 0.7); }
    const cur = its[this.sel];
    if (cur && cur.adj && !cur.off && (K.has('ArrowLeft') || K.has('KeyA') || K.has('ArrowRight') || K.has('KeyD'))) cur.adj(K.has('ArrowLeft') || K.has('KeyA') ? -1 : 1);
    if (ok && cur && this.pt > 0.15 && !cur.off) { Audio2.play('ui', 1.2); if (cur.go) cur.go(); else if (cur.adj) cur.adj(1); return; }
    if (K.has('Escape') || (K.has('KeyP') && this.page === 'pause')) { if (this.page === 'pause' && !this.prev.length) this.close(); else this.back(); return; }
    // the mouse: hover picks, a click does it (on the bar, where it was clicked)
    const m = Input.mouse, tap = this.tap; this.tap = null;
    const pt = tap || (m.moved || m.pressed[0] ? { x: m.x, y: m.y } : null); m.moved = false;
    this.hover = -1;
    if (pt) for (let i = 0; i < this.rects.length; i++) { const r = this.rects[i]; if (pt.x >= r.x && pt.x < r.x + r.w && pt.y >= r.y && pt.y < r.y + r.h) { this.hover = i; if (this.sel !== i && !tap) { this.sel = i; Audio2.play('ui', 0.5); } break; } }
    if ((m.pressed[0] || tap) && this.hover >= 0 && this.pt > 0.15) {
      const it = its[this.hover]; this.sel = this.hover;
      if (it && !it.off) {
        Audio2.play('ui', 1.2);
        if (it.bar && this.rects[this.hover].bar) { const b = this.rects[this.hover].bar, px = (tap || m).x; if (px >= b.x - 2 && px <= b.x + b.w + 2) { Audio2.setVolume(clamp(Math.round((px - b.x) / b.w * 10) / 10, 0, 1)); this.save(); return; } }
        if (it.go) it.go(); else if (it.adj) it.adj(1);
      }
      return;
    }
    // embers rising through the title
    if (this.page === 'title' || this.page === 'controls' || this.page === 'settings') {
      if (rnd() < 0.5) this.embers.push({ x: rr(0, W), y: H + 2, vx: rr(-6, 6), vy: -rr(10, 26), ph: rr(0, 6), life: rr(4, 9), t: 0, big: rnd() < 0.18 });
    }
    for (const e of this.embers) { e.t += dt; e.x += (e.vx + Math.sin(e.t * 1.7 + e.ph) * 6) * dt; e.y += e.vy * dt; }
    this.embers = this.embers.filter(e => e.t < e.life && e.y > -4);
    // the camera drifts up the floor's rooms behind the title (and the torches flicker on)
    if (G.arena && this.page !== 'pause' && !(this.prev[0] && this.prev[0][0] === 'pause')) this.driftCam(G, dt);
    if (G.arena) G.time += dt;
  },
  driftCam(G, dt) {
    const F = Gen.floor, A = G.arena;
    let pts = F && F.spine && F.spine.length > 2 ? F.spine.slice(1).map(q => [q.cx, q.cy - 10]) : null;     // (from the second room: the knight waits out of sight in the first)
    if (!pts) pts = [[G.player.x - 60, G.player.y - 30], [G.player.x + 60, G.player.y - 70]];
    let L = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
    this.drift = (this.drift + dt * 11) % (L * 2);
    let s = this.drift > L ? 2 * L - this.drift : this.drift, i = 0;                   // up the floor and back down again
    while (i < seg.length - 1 && s > seg[i]) { s -= seg[i]; i++; }
    const u = seg[i] ? clamp(s / seg[i], 0, 1) : 0, e = u * u * (3 - 2 * u);
    const x = lerp(pts[i][0], pts[i + 1][0], e), y = lerp(pts[i][1], pts[i + 1][1], e);
    const B = G.camBounds();
    Cam.x = clamp(x - W / 2, B.x0, B.x1 - W); Cam.y = clamp(y - H / 2, B.y0, B.y1 - H);
    Cam.fx = Cam.x; Cam.fy = Cam.y; Cam.ox = Math.round(Cam.x); Cam.oy = Math.round(Cam.y);
  },

  // ---------------------------------------------------------------- drawing (into the HUD layer)
  R(c, col, x, y, w, h) { c.fillStyle = col; c.fillRect(x, y, w, h); },
  draw(G, c) {
    const L = UI.PAL, title = this.page === 'title' || (this.prev[0] && this.prev[0][0] === 'title');
    // the world behind, dimmed (the title more than the pause)
    this.R(c, title ? 'rgba(5,4,8,0.66)' : 'rgba(5,4,8,0.62)', 0, 0, W, H);
    if (!this.vig) {
      this.vig = makeCanvas(W, H); const v = this.vig.getContext('2d'), g = v.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(4,3,6,0)'); g.addColorStop(1, 'rgba(4,3,6,0.85)'); v.fillStyle = g; v.fillRect(0, 0, W, H);
    }
    c.drawImage(this.vig, 0, 0);
    this.drawEmbers(c);
    this.rects = [];
    if (this.page === 'title') this.drawTitle(G, c);
    else if (this.page === 'pause') this.drawPause(G, c);
    else if (this.page === 'controls') this.drawControls(G, c);
    else if (this.page === 'settings') this.drawSettings(G, c);
  },
  drawEmbers(c) {
    for (const e of this.embers) {
      const k = e.t / e.life, col = k < 0.25 ? '#ffd27a' : k < 0.5 ? '#f0902e' : k < 0.8 ? '#c8461c' : '#6e1e14';
      c.globalAlpha = Math.min(1, (1 - k) * 1.6) * (0.65 + 0.35 * Math.sin(e.t * 9 + e.ph));
      this.R(c, col, Math.round(e.x), Math.round(e.y), e.big ? 2 : 1, 1);
      if (e.big && k < 0.4) this.R(c, '#fff0c0', Math.round(e.x), Math.round(e.y), 1, 1);
    }
    c.globalAlpha = 1;
  },
  // the big title: a dark red under-cast, banded bone to old gold, an ink outline; a rule with a stone under it
  logo(c, x, y, size, a = 1) {
    const L = UI.PAL;
    c.globalAlpha = a * 0.9;
    UI.text(c, 'ASHEN OATH', x, y + 3, { font: 'display', size, align: 'center', track: 3, col: '#2a0608', outline: '#140306' });
    c.globalAlpha = a;
    const tw = UI.text(c, 'ASHEN OATH', x, y, { font: 'display', size, align: 'center', track: 3, outline: L.k, shadow: L.k, bands: [[0.32, '#f4ead0'], [0.56, L.w], [0.8, L.c], [1, L.b]] });
    return tw;
  },
  item(c, i, it, x, y, w, sel) {
    const L = UI.PAL, o = { font: 'label', size: 8, track: 2, align: 'center', col: it.off ? L[3] : sel ? L.w : '#8a8090', outline: sel ? L.k : undefined };
    const tw = UI.width(it.t, o), h = 13;
    if (sel) {
      this.R(c, 'rgba(10,7,12,0.85)', x - w / 2, y - 9, w, h); this.R(c, L[2], x - w / 2, y - 9, w, 1); this.R(c, L[1], x - w / 2, y + 3, w, 1);
      const px = Math.round(Math.sin(this.t * 5) * 1);
      for (const s of [-1, 1]) { const sx = Math.round(x + s * (tw / 2 + 9)) - s * px; this.R(c, L.k, sx - 2, y - 6, 5, 5); this.R(c, L.c, sx - 1, y - 5, 3, 3); this.R(c, L.R, sx, y - 4, 1, 1); }
    }
    UI.text(c, it.t, x, y, o);
    this.rects[i] = { x: x - w / 2, y: y - 9, w, h };
  },
  drawTitle(G, c) {
    const L = UI.PAL, a = clamp(this.t / 1.2, 0, 1), cx = W / 2;
    c.globalAlpha = clamp(this.t / 0.8, 0, 1);
    UI.text(c, 'A KNIGHT GOES DOWN', cx, 50, { font: 'label', size: 8, align: 'center', track: 4, col: L.b, outline: L.k });
    const tw = this.logo(c, cx, 94, 48, a);
    UI.rule(c, cx, 104, Math.round((tw / 2 + 6) * easeOutCubic(clamp((this.t - 0.3) / 1.2, 0, 1))));
    c.globalAlpha = clamp((this.t - 0.6) / 0.8, 0, 1);
    const its = this.items();
    for (const [k, al] of [[0, 0.3], [6, 0.3], [12, 0.3]]) this.R(c, `rgba(5,4,8,${al})`, cx - 104 + k, 116 + k / 2, 208 - k * 2, its.length * 17 + 34 - k);    // a shade behind the list
    its.forEach((it, i) => this.item(c, i, it, cx, 136 + i * 17, 132, i === this.sel));
    const cur = its[this.sel];
    if (cur && cur.hint) UI.text(c, cur.hint, cx, 136 + its.length * 17 + 4, { font: 'tiny', size: 8, align: 'center', col: L.u });
    // the purse kept between runs (to come)
    if (typeof Shop !== 'undefined') Shop.coin(c, 10, H - 17);
    UI.text(c, 'COINS CARRIED OVER: SOON', 19, H - 12, { font: 'tiny', size: 8, col: L.u });
    UI.text(c, Screen.full() ? 'F11: LEAVE FULL SCREEN' : 'F11: FULL SCREEN', W - 10, H - 12, { font: 'tiny', size: 8, align: 'right', col: L.u });
    UI.text(c, Touch.on ? 'TAP TO CHOOSE' : 'ARROWS / ENTER / MOUSE', cx, H - 12, { font: 'tiny', size: 8, align: 'center', col: '#4e4656' });
    c.globalAlpha = 1;
  },
  panel(c, x, y, w, h) { if (typeof Shop !== 'undefined') Shop.plate(c, x, y, w, h, true); },
  drawPause(G, c) {
    const L = UI.PAL, cx = W / 2, its = this.items(), w = 168, h = 64 + its.length * 17, x = Math.round(cx - w / 2), y = Math.round(H / 2 - h / 2);
    this.panel(c, x, y, w, h);
    const tw = UI.text(c, 'PAUSED', cx, y + 30, { font: 'display', size: 24, align: 'center', track: 2, outline: L.k, shadow: L.k, bands: [[0.42, L.w], [0.78, L.v], [1, L.u]] });
    UI.rule(c, cx, y + 37, Math.round(tw / 2 + 8));
    its.forEach((it, i) => this.item(c, i, it, cx, y + 58 + i * 17, w - 24, i === this.sel));
    const R = G.run;
    if (R) UI.text(c, 'DEPTH ' + R.depth + '   ' + (R.kills || 0) + ' SLAIN   ' + (typeof Coins !== 'undefined' ? Coins.n + ' COIN' : ''), cx, y + h + 12, { font: 'tiny', size: 8, align: 'center', col: L.v, outline: L.k });
  },
  drawControls(G, c) {
    const L = UI.PAL, cx = W / 2, w = 400, h = 248, x = Math.round(cx - w / 2), y = Math.round(H / 2 - h / 2);
    this.panel(c, x, y, w, h);
    const tw = UI.text(c, 'CONTROLS', cx, y + 26, { font: 'display', size: 22, align: 'center', track: 2, outline: L.k, shadow: L.k, bands: [[0.42, L.w], [0.78, L.v], [1, L.u]] });
    UI.rule(c, cx, y + 32, Math.round(tw / 2 + 8));
    const kx = x + 128;
    this.CONTROLS.forEach(([k, v], i) => {
      const yy = y + 50 + i * 12;
      UI.text(c, k, kx - 8, yy, { font: 'label', size: 8, align: 'right', col: L.c, outline: L.k });
      UI.text(c, v, kx + 6, yy, { font: 'tiny', size: 8, col: L.w });
      if (i) this.R(c, '#1d1822', x + 16, yy - 10, w - 32, 1);
    });
    const yb = y + 50 + this.CONTROLS.length * 12;
    this.COMBOS.forEach((t, i) => UI.text(c, t, cx, yb + 3 + i * 9, { font: 'tiny', size: 8, align: 'center', col: L.v }));
    UI.text(c, this.LABKEYS, cx, yb + 22, { font: 'tiny', size: 8, align: 'center', col: L.u });
    if (Touch.on) UI.text(c, 'TOUCH: LEFT THUMB MOVES; ATTACK, HEAVY AND ROLL UNDER THE RIGHT', cx, yb + 31, { font: 'tiny', size: 8, align: 'center', col: L.u });
    this.item(c, 0, this.items()[0], cx, y + h - 9, 90, this.sel === 0);
  },
  drawSettings(G, c) {
    const L = UI.PAL, cx = W / 2, its = this.items(), w = 236, h = 60 + its.length * 19, x = Math.round(cx - w / 2), y = Math.round(H / 2 - h / 2);
    this.panel(c, x, y, w, h);
    const tw = UI.text(c, 'SETTINGS', cx, y + 26, { font: 'display', size: 22, align: 'center', track: 2, outline: L.k, shadow: L.k, bands: [[0.42, L.w], [0.78, L.v], [1, L.u]] });
    UI.rule(c, cx, y + 32, Math.round(tw / 2 + 8));
    its.forEach((it, i) => {
      const yy = y + 54 + i * 19, sel = i === this.sel;
      if (!it.val) { this.item(c, i, it, cx, yy, 90, sel); return; }
      const rx = x + 14, rw = w - 28;
      if (sel) { this.R(c, 'rgba(10,7,12,0.85)', rx, yy - 9, rw, 13); this.R(c, L[2], rx, yy - 9, rw, 1); this.R(c, L[1], rx, yy + 3, rw, 1); }
      UI.text(c, it.t, rx + 8, yy, { font: 'label', size: 8, track: 1, col: it.off ? L[3] : sel ? L.w : '#8a8090', outline: sel ? L.k : undefined });
      const r = { x: rx, y: yy - 9, w: rw, h: 13 };
      if (it.bar) {                                                  // ten notches, filled to the level
        const bx = rx + 104, n = 10, f = Math.round(it.bar() * n); r.bar = { x: bx, w: n * 7 };
        for (let k = 0; k < n; k++) { this.R(c, L.k, bx + k * 7, yy - 7, 6, 8); this.R(c, k < f ? (sel ? L.c : L.b) : L[1], bx + k * 7 + 1, yy - 6, 4, 6); if (k < f) this.R(c, sel ? L.d : L.c, bx + k * 7 + 1, yy - 6, 4, 1); }
      }
      UI.text(c, it.off ? 'N/A' : it.val(), rx + rw - 8, yy, { font: 'label', size: 8, align: 'right', col: sel ? L.d : L.c, outline: L.k });
      this.rects[i] = r;
    });
  },
};

// ------------------------------------------------------------------ wiring
{
  // the window fit (src/core.js's Screen) on the game, with full screen and a turned phone
  Game.resize = function () { if (this.cv) Screen.fit(this.cv, Post.ok); };
  addEventListener('fullscreenchange', () => Game.resize()); addEventListener('webkitfullscreenchange', () => Game.resize());
  addEventListener('orientationchange', () => setTimeout(() => Game.resize(), 120));
  if (window.visualViewport) visualViewport.addEventListener('resize', () => Game.resize());
  // F: full screen (a key handler of its own: the browser only allows it in answer to a key or a click)
  addEventListener('keydown', e => {
    if (e.code === 'F11' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(Game.manual)) { e.preventDefault(); Screen.toggle(); }    // (F is the kick now)
    if (e.code === 'Escape' || e.code === 'KeyP') e.preventDefault();
  });
  // phones: a tap on the menus (the touch pad over the screen is hidden while they're up)
  addEventListener('touchend', e => {
    if (!Menu.on || !Game.cv) return;
    const t = e.changedTouches[0], r = Game.cv.getBoundingClientRect();
    Menu.tap = { x: (t.clientX - r.left) / r.width * W, y: (t.clientY - r.top) / r.height * H };
    try { Audio2.unlock(); } catch (_) {}
  }, { passive: true });

  // each step: the menu's, or (in play) Esc / P opens the pause menu
  const update0 = Game.update;
  Game.update = function (dt) {
    const r = update0.call(this, dt);
    if (Menu.on) Menu.update(this, dt);
    else if (!this.manual && this.ready && (Input.pressed.has('Escape') || Input.pressed.has('KeyP'))) Menu.open('pause');
    const tp = document.getElementById('touch'); if (tp) { const v = Menu.on ? 'none' : ''; if (tp.style.display !== v) tp.style.display = v; }
    if (this.cv) { const cur = Menu.on ? (Menu.hover >= 0 ? 'pointer' : 'default') : Touch.on ? 'none' : 'crosshair'; if (this.cv.style.cursor !== cur) { this.cv.style.cursor = cur; document.body.style.cursor = Menu.on ? 'default' : cur; } }
    return r;
  };
  // the HUD: the shop's bubble and panel over the game's; the menus over everything (and the game's HUD hidden under the title)
  const hud0 = Game.hud;
  Game.hud = function (c) {
    const title = Menu.on && (Menu.page === 'title' || (Menu.prev[0] && Menu.prev[0][0] === 'title'));
    if (!title) { hud0.call(this, c); try { if (typeof Shop !== 'undefined') Shop.hud(this, c); } catch (e) { console.warn('shop hud', e); } }
    if (Menu.on && typeof UI !== 'undefined' && UI.A) Menu.draw(this, c);
  };
}
