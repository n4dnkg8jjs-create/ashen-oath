// GAME — state, rooms, combat feedback, render pipeline.
'use strict';

const Game = {
  state: 'title', depth: 1, loop: 0,
  level: null, player: null,
  enemies: [], pickups: [], projectiles: [], chests: [], barriers: [], cracks: [], waves: [],
  hitstop: 0, slowmo: 0, hurtFlash: 0, healFlash: 0, fade: 1, fadeDir: -1, time: 0, titleT: 0,
  banner: null, interact: null, mapOpen: false, pauseSel: 0,
  stats: null, ash: [],

  init() {
    this.display = document.getElementById('screen');
    this.dctx = this.display.getContext('2d');
    this.scene = makeCanvas(W, H);
    this.sctx = this.scene.getContext('2d', { willReadFrequently: true });
    this.sctx.imageSmoothingEnabled = false;
    this.view = makeCanvas(W, H);
    this.vctx = this.view.getContext('2d');
    this.vctx.imageSmoothingEnabled = false;
    Lighting.init();
    this.fog = this.makeFog();
    Input.init(this.display);
    window.addEventListener('resize', () => this.resize());
    this.resize();
    // title backdrop level
    this.titleLevel = new Level(1, 12345);
  },
  resize() {
    const ww = window.innerWidth, wh = window.innerHeight;
    let s = Math.min(ww / W, wh / H);
    if (s >= 1) s = Math.floor(s);
    this.display.width = W; this.display.height = H;
    this.display.style.width = Math.floor(W * s) + 'px';
    this.display.style.height = Math.floor(H * s) + 'px';
  },
  makeFog() {
    const S = 256, c = makeCanvas(S, S), x = c.getContext('2d');
    const img = x.createImageData(S, S);
    const rng = RNG(77);
    const grid = [];
    const G = 8;
    for (let i = 0; i < G * G; i++) grid.push(rng());
    const at = (i, j) => grid[((j % G + G) % G) * G + ((i % G + G) % G)];
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      let v = 0, amp = 1, f = G / S, tot = 0;
      for (let o = 0; o < 3; o++) {
        const fx = xx * f * (1 << o), fy = y * f * (1 << o);
        const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = at(i, j), b = at(i + 1, j), c2 = at(i, j + 1), d = at(i + 1, j + 1);
        v += amp * ((a + (b - a) * sx) * (1 - sy) + (c2 + (d - c2) * sx) * sy);
        tot += amp; amp *= 0.5;
      }
      v /= tot;
      const k = (y * S + xx) * 4;
      const t = Lighting.bayer[(y & 3) * 4 + (xx & 3)];
      const on = v * 1.4 - 0.45 > t ? 255 : 0;
      img.data[k] = 200; img.data[k + 1] = 190; img.data[k + 2] = 210; img.data[k + 3] = on;
    }
    x.putImageData(img, 0, 0);
    return c;
  },

  // ---------------- run / level ----------------
  newRun() {
    this.depth = 1; this.loop = 0;
    this.player = new Player();
    this.stats = { kills: 0, cinders: 0, damageTaken: 0, time: 0, rooms: 0 };
    this.loadLevel();
    this.state = 'play';
    this.fade = 1; this.fadeDir = -1;
  },
  loadLevel() {
    const seed = (Math.random() * 1e9) | 0;
    this.level = new Level(this.depth, seed);
    FX.reset(this.level);
    this.enemies = []; this.pickups = []; this.projectiles = []; this.chests = []; this.barriers = []; this.cracks = []; this.shocks = [];
    this.waves = []; this.currentRoom = null; this.waveDelay = 0;
    const L = this.level, P = this.player;
    const s = L.startRoom;
    P.x = s.cx * TILE + 12; P.y = s.cy * TILE + 16; P.vx = P.vy = 0;
    P.state = 'move';
    s.state = 'cleared';
    Cam.snap(P.x, P.y - 16);
    Cam.update(0, P.x, P.y, { w: L.pw, h: L.ph });
    for (const r of L.rooms) {
      if (r.type === 'treasure') { this.chests.push(new Chest(r.cx * TILE + 12, r.cy * TILE + 14)); r.state = 'cleared'; }
      if (r.type === 'shrine') {
        r.state = 'cleared';
        const sx = r.cx * TILE + 12, sy = r.cy * TILE + 6;
        const offers = [
          { kind: 'relic', data: rollRelic(P.relics) || 'salt', price: 60 + this.depth * 25 },
          { kind: 'weapon', data: rollWeapon(this.depth, Math.min(3, 1 + Math.floor(Math.random() * 2) + (this.depth > 2 ? 1 : 0))), price: 45 + this.depth * 20 },
          { kind: 'health', data: 40, price: 20 + this.depth * 5 },
        ];
        offers.forEach((o, i) => {
          const pk = new Pickup(o.kind, sx - 48 + i * 48, sy + 48, o.data);
          pk.vx = pk.vy = pk.vz = 0; pk.z = 0; pk.price = o.price; pk.shop = true;
          this.pickups.push(pk);
        });
      }
      if (r.type === 'exit' || r.type === 'boss') {
        r.stairs = { x: r.cx * TILE + 12, y: r.cy * TILE + 12, active: false };
      }
    }
    this.banner = { text: (this.level.boss ? 'THE THRONE OF ASH' : this.level.biome.name), sub: 'DEPTH ' + this.depth + (this.loop ? '  -  OATH ' + (this.loop + 1) : ''), t: 0, dur: 3.2 };
    this.initAsh();
  },
  initAsh() {
    this.ash = [];
    for (let i = 0; i < 110; i++) this.ash.push({ x: Cam.x + rr(0, W), y: Cam.y + rr(0, H), z: rr(0, 60), vx: rr(-6, 6), vy: rr(6, 16), s: Math.random() });
  },

  // ---------------- rooms ----------------
  buildWaves(room) {
    const area = room.w * room.h;
    let budget = 4 + this.depth * 2 + Math.floor(area / 70) + this.loop * 4;
    if (room.type === 'exit') budget += 4;
    const pool = ['husk', 'husk', 'stalker'];
    if (this.depth >= 1) pool.push('priest');
    if (this.depth >= 2 || room.type === 'exit') pool.push('brute');
    const cost = { husk: 2, stalker: 2, priest: 3, brute: 6 };
    const waves = [];
    const nW = budget > 9 ? 2 : 1;
    for (let w = 0; w < nW; w++) {
      let b = Math.ceil(budget / nW);
      const wave = [];
      let guard = 0;
      while (b > 0 && guard++ < 40) {
        const t = pool[Math.floor(Math.random() * pool.length)];
        if (cost[t] > b + 1) continue;
        if (t === 'brute' && wave.includes('brute')) continue;
        wave.push(t); b -= cost[t];
      }
      waves.push(wave);
    }
    return waves;
  },
  lockRoom(room) {
    room.state = 'active';
    this.player.rosaryUsed = false;
    for (const [x, y] of room.doors) {
      if (this.level.t(x, y) !== T_FLOOR) continue;
      this.level.tiles[y * this.level.mw + x] = T_BARRIER;
      this.barriers.push({ x: x * TILE + 12, y: y * TILE + 23, t: rr(-0.15, 0), sink: false, room, tx: x, ty: y, flip: (x + y) % 2 === 0, v: (x * 7 + y * 3) % 2 });
    }
    Audio2.play('door');
    Cam.shake(0.25);
    if (room.type === 'boss') {
      this.waves = [];
      const b = new Enemy('sovereign', room.cx * TILE + 12, (room.y + 5) * TILE, this);
      b.room = room; this.enemies.push(b); this.boss = b;
      FX.smoke(b.x, b.y, 30, PAL.c1); Audio2.play('bossRoar');
      this.banner = { text: 'THE ASHEN SOVEREIGN', sub: 'HE WHO WEARS THE BURNT CROWN', t: 0, dur: 3 };
    } else {
      this.waves = this.buildWaves(room);
      this.spawnWave(room);
      this.banner = { text: 'THE WAY IS SEALED', sub: '', t: 0, dur: 1.6, small: true };
    }
  },
  spawnWave(room) {
    const wave = this.waves.shift();
    if (!wave) return;
    const P = this.player;
    for (const t of wave) {
      let pt = null;
      for (let i = 0; i < 30; i++) {
        const c = this.level.randomFloorIn(room, rnd, 2);
        if (Math.hypot(c.x - P.x, c.y - P.y) > 110 && !this.enemies.some(e => Math.hypot(e.x - c.x, e.y - c.y) < 30)) { pt = c; break; }
      }
      if (!pt) pt = this.level.randomFloorIn(room, rnd, 2);
      const e = new Enemy(t, pt.x, pt.y, this);
      e.room = room;
      this.enemies.push(e);
      // corruption summoning circle stain
      const dc = FX.dctx;
      for (let i = 0; i < 70; i++) { const a = rr(0, TAU), d = Math.sqrt(Math.random()) * 12; FX.paint(pt.x + Math.cos(a) * d, pt.y + Math.sin(a) * d * 0.6, PAL[d > 9 ? 'c1' : 'c0']); }
    }
    Audio2.play('growl', 0.5);
  },
  clearRoom(room) {
    room.state = 'cleared';
    this.stats.rooms++;
    for (const b of this.barriers) if (b.room === room) b.sink = true;
    for (const [x, y] of room.doors) if (this.level.t(x, y) === T_BARRIER) this.level.tiles[y * this.level.mw + x] = T_FLOOR;
    Audio2.play('clear');
    this.banner = { text: room.type === 'boss' ? 'THE SOVEREIGN FALLS' : 'CLEANSED', sub: '', t: 0, dur: room.type === 'boss' ? 4 : 1.8, small: room.type !== 'boss' };
    if (room.stairs) room.stairs.active = true;
    if (room.type === 'combat' && Math.random() < 0.3) {
      const c = new Chest(room.cx * TILE + 12, room.cy * TILE + 14); c.spawnT = 0; this.chests.push(c);
      FX.smoke(c.x, c.y, 12, PAL.a3);
    }
    if (room.type === 'boss') { dropCinders(this, room.cx * TILE, room.cy * TILE, 60); this.bossDefeated = true; }
  },
  bossSummon(b) {
    for (let i = 0; i < 2; i++) {
      const pt = this.level.randomFloorIn(b.room, rnd, 3);
      const e = new Enemy(Math.random() < 0.5 ? 'husk' : 'stalker', pt.x, pt.y, this); e.room = b.room; this.enemies.push(e);
    }
  },

  // ---------------- combat hooks ----------------
  onPlayerHit(e, dmg, crit, killed, A, sprayAng) {
    const hx = e.x, hy = e.y - e.h * 0.5;
    this.hitstop = Math.max(this.hitstop, (A.stop || 3) + (killed ? 3 : 0) + (crit ? 2 : 0));
    Cam.shake((A.shake || 0.15) * (killed ? 1.5 : 1));
    Cam.kick(sprayAng, A.big ? 3.5 : 2);
    FX.sparks(hx, hy, sprayAng, crit ? 12 : 7, 'e4', 1.2);
    FX.flash(hx, hy, 70, [1, 0.75, 0.5], crit ? 1.4 : 0.9, 0.12);
    this.impacts.push({ x: hx, y: hy, a: sprayAng, t: 0, big: A.big || crit });
    FX.text(hx + rr(-4, 4), hy - e.h * 0.5 - 6, crit ? dmg + '!' : dmg, crit ? PAL.e4 : PAL.b3, crit);
    Audio2.play(A.big || crit ? 'hitHeavy' : 'hit');
  },
  onEnemyKilled(e, fx) {
    this.stats.kills++;
    const room = e.room;
    if (room && room.state === 'active') {
      const alive = this.enemies.filter(o => !o.dead && o.room === room).length;
      if (alive === 0 && this.waves.length === 0) { this.slowmo = 0.55; Cam.shake(0.4); }
    }
    if (e.boss) { this.slowmo = 1.6; Cam.shake(1); this.hitstop = 20; }
  },
  shockwave(x, y, maxR, dmg, team) {
    this.shocks.push({ x, y, r: 0, maxR, dmg, team, t: 0, hit: new Set() });
    FX.ring(x, y, 4, maxR, 0.45, team === 'player' ? PAL.e3 : PAL.x4);
    FX.ring(x, y, 2, maxR * 0.8, 0.4, team === 'player' ? PAL.e4 : PAL.e1);
  },

  // ---------------- update ----------------
  update(dt) {
    this.time += dt;
    Input.pollPad();
    if (this.state === 'title') { this.titleT += dt; if (Input.hit('confirm') || Input.pressed.size) { Audio2.unlock(); Audio2.play('ui'); this.newRun(); } return; }
    if (this.state === 'dead') {
      this.deadT += dt;
      this.updateWorld(dt * (this.deadT < 1.5 ? 0.4 : 1));
      if (this.deadT > 2.2 && Input.hit('confirm')) { this.state = 'title'; this.titleT = 0; }
      return;
    }
    if (this.state === 'victory') { this.deadT += dt; if (this.deadT > 2 && Input.hit('confirm')) { this.loop++; this.depth++; this.state = 'play'; this.loadLevel(); this.fade = 1; } return; }
    if (this.state === 'pause') { this.updatePause(); return; }
    if (this.state === 'descend') {
      this.fade = Math.min(1, this.fade + dt * 0.8);
      this.player.y += 10 * dt;
      if (this.fade >= 1) { this.depth++; this.loadLevel(); this.state = 'play'; this.fadeDir = -1; }
      return;
    }
    if (Input.hit('pause')) { this.state = 'pause'; this.pauseSel = 0; Audio2.play('ui'); return; }
    if (Input.hit('map')) this.mapOpen = !this.mapOpen;
    if (this.fadeDir < 0) this.fade = Math.max(0, this.fade - dt * 1.5);
    // hitstop freezes the world
    if (this.hitstop > 0) { this.hitstop--; Cam.update(dt, this.player.x, this.player.y - 16, { w: this.level.pw, h: this.level.ph }); return; }
    let tdt = dt;
    if (this.slowmo > 0) { this.slowmo -= dt; tdt = dt * 0.3; }
    this.updateWorld(tdt);
    this.stats.time += dt;
  },
  updateWorld(dt) {
    const P = this.player, L = this.level;
    P.update(dt, this);
    if (!P.alive && this.state === 'play') { this.state = 'dead'; this.deadT = 0; }
    // rooms
    const room = L.roomAt(P.x, P.y, 0);
    this.currentRoom = room;
    if (room && room.state === 'idle' && (room.type === 'combat' || room.type === 'exit' || room.type === 'boss') && L.roomAt(P.x, P.y, 1.2) === room && P.alive) this.lockRoom(room);
    if (room && room.state === 'active') {
      const alive = this.enemies.filter(e => !e.dead && e.room === room).length;
      if (alive === 0) {
        if (this.waves.length) { this.waveDelay += dt; if (this.waveDelay > 0.9) { this.waveDelay = 0; this.spawnWave(room); } }
        else this.clearRoom(room);
      }
    }
    // reveal map
    const ptx = Math.floor(P.x / TILE), pty = Math.floor(P.y / TILE);
    for (let y = pty - 8; y <= pty + 8; y++) for (let x = ptx - 12; x <= ptx + 12; x++) if (x >= 0 && y >= 0 && x < L.mw && y < L.mh) L.revealed[y * L.mw + x] = 1;

    for (const e of this.enemies) if (!e.dead) e.update(dt, this);
    this.enemies = this.enemies.filter(e => !e.dead);
    for (const p of this.projectiles) p.update(dt, this);
    this.projectiles = this.projectiles.filter(p => !p.dead);
    for (const p of this.pickups) if (!p.shop) p.update(dt, this);
    this.pickups = this.pickups.filter(p => !p.dead);
    // shockwaves
    for (const s of this.shocks) {
      s.t += dt; s.r = s.maxR * easeOutCubic(Math.min(1, s.t / 0.45));
      if (s.team === 'enemy') {
        const d = Math.hypot(P.x - s.x, (P.y - s.y) / 0.62);
        if (!s.hit.has(P) && Math.abs(d - s.r) < 10) { s.hit.add(P); P.hurt(this, s.dmg, Math.atan2(P.y - s.y, P.x - s.x), 180); }
      } else {
        for (const e of this.enemies) {
          if (e.dead || s.hit.has(e)) continue;
          const d = Math.hypot(e.x - s.x, (e.y - s.y) / 0.62);
          if (d < s.r + e.r) { s.hit.add(e); const a = Math.atan2(e.y - s.y, e.x - s.x); const k = e.hurt(this, s.dmg, a, 260, a, { poise: 3, big: true }); FX.text(e.x, e.y - e.h - 8, s.dmg, PAL.e3); if (k) this.stats.kills; }
        }
      }
      if (Math.random() < 0.8) FX.debris(s.x + Math.cos(rr(0, TAU)) * s.r, s.y + Math.sin(rr(0, TAU)) * s.r * 0.62, 1, 0.5);
    }
    this.shocks = this.shocks.filter(s => s.t < 0.5);
    for (const c of this.cracks) c.t += dt;
    for (const b of this.barriers) { b.t += dt; }
    this.barriers = this.barriers.filter(b => !(b.sink && b.t > 99) && !(b.sink && (b.sinkT = (b.sinkT || 0) + dt) > 0.8));
    for (const i of this.impacts) i.t += dt;
    this.impacts = this.impacts.filter(i => i.t < 0.15);
    // props animation
    for (const pr of L.props) if (pr.kind === 'brazier' && Math.random() < 0.15) FX.embers(pr.x, pr.y - 22, 1, 3);
    FX.update(dt);
    this.updateAsh(dt);
    // interaction
    this.interact = this.findInteract();
    if (this.interact && Input.hit('interact')) this.doInteract(this.interact);
    Cam.update(dt, P.x + Math.cos(P.aimAng) * (P.lastAimT > 0 ? 18 : 0), P.y - 18 + Math.sin(P.aimAng) * (P.lastAimT > 0 ? 12 : 0), { w: L.pw, h: L.ph });
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.dur) this.banner = null; }
    this.hurtFlash = Math.max(0, this.hurtFlash - dt); this.healFlash = Math.max(0, this.healFlash - dt);
  },
  updateAsh(dt) {
    for (const a of this.ash) {
      a.x += (a.vx + Math.sin(this.time * 0.7 + a.s * 10) * 6) * dt; a.y += a.vy * dt;
      if (a.x < Cam.x - 10) a.x += W + 20; if (a.x > Cam.x + W + 10) a.x -= W + 20;
      if (a.y < Cam.y - 10) a.y += H + 20; if (a.y > Cam.y + H + 10) a.y -= H + 20;
    }
  },
  findInteract() {
    const P = this.player;
    if (!P.alive) return null;
    let best = null, bd = 30;
    const consider = (o, d, kind) => { if (d < bd) { bd = d; best = { o, kind }; } };
    for (const c of this.chests) if (!c.open) consider(c, Math.hypot(c.x - P.x, c.y - P.y), 'chest');
    for (const p of this.pickups) if (p.kind === 'weapon' || p.kind === 'relic' || p.shop) consider(p, Math.hypot(p.x - P.x, p.y - P.y), 'pickup');
    for (const pr of this.level.props) if (pr.kind === 'shrine') consider(pr, Math.hypot(pr.x - P.x, pr.y + 10 - P.y) - 8, 'shrine');
    for (const r of this.level.rooms) if (r.stairs && r.stairs.active) consider(r.stairs, Math.hypot(r.stairs.x - P.x, r.stairs.y - P.y) - 6, 'stairs');
    return best;
  },
  doInteract(it) {
    const P = this.player;
    if (it.kind === 'chest') { it.o.interact(this); return; }
    if (it.kind === 'stairs') {
      if (this.level.boss) { this.state = 'victory'; this.deadT = 0; Audio2.play('clear'); return; }
      this.state = 'descend'; this.fade = 0; Audio2.play('descend'); return;
    }
    if (it.kind === 'shrine') {
      const cost = 25 + this.depth * 5;
      if (P.flasks >= P.maxFlasks) { FX.text(P.x, P.y - 54, 'FLASKS FULL', PAL.b1); return; }
      if (P.cinders < cost) { FX.text(P.x, P.y - 54, 'NEED ' + cost + ' CINDERS', PAL.x4); Audio2.play('ui'); return; }
      P.cinders -= cost; P.flasks = P.maxFlasks; Audio2.play('heal'); FX.glow(it.o.x, it.o.y - 30, 0, 24, PAL.u3);
      FX.text(P.x, P.y - 54, 'FLASKS REKINDLED', PAL.u3);
      return;
    }
    if (it.kind === 'pickup') {
      const pk = it.o;
      if (pk.shop) {
        if (P.cinders < pk.price) { FX.text(P.x, P.y - 54, 'NEED ' + pk.price + ' CINDERS', PAL.x4); Audio2.play('ui'); return; }
        P.cinders -= pk.price;
        if (pk.kind === 'health') { P.heal(pk.data); pk.dead = true; Audio2.play('heal'); return; }
      }
      if (pk.kind === 'weapon') {
        const old = P.weapon;
        P.weapon = pk.data; pk.dead = true;
        const drop = new Pickup('weapon', P.x, P.y, old); drop.vz = 80; this.pickups.push(drop);
        Audio2.play('loot'); FX.text(P.x, P.y - 54, weaponName(P.weapon), PAL[TIERS[P.weapon.tier].col]);
      } else if (pk.kind === 'relic') {
        P.relics.push(pk.data); pk.dead = true;
        if (pk.data === 'salt') { P.maxFlasks++; P.flasks = P.maxFlasks; }
        if (pk.data === 'crown') P.recalcMax();
        Audio2.play('loot'); FX.text(P.x, P.y - 54, RELIC_DEFS[pk.data].name, PAL.u3);
        this.banner = { text: RELIC_DEFS[pk.data].name.toUpperCase(), sub: RELIC_DEFS[pk.data].desc, t: 0, dur: 2.6, small: true };
      }
    }
  },
  updatePause() {
    const opts = this.pauseOptions();
    if (Input.hit('pause')) { this.state = 'play'; return; }
    if (Input.pressed.has('ArrowDown') || Input.pressed.has('KeyS')) { this.pauseSel = (this.pauseSel + 1) % opts.length; Audio2.play('ui'); }
    if (Input.pressed.has('ArrowUp') || Input.pressed.has('KeyW')) { this.pauseSel = (this.pauseSel + opts.length - 1) % opts.length; Audio2.play('ui'); }
    if (Input.pressed.has('Enter') || Input.pressed.has('Space') || Input.pressed.has('KeyE')) { opts[this.pauseSel].act(); Audio2.play('ui'); localStorage.setItem('ashen_settings', JSON.stringify(Settings)); }
  },
  pauseOptions() {
    return [
      { label: 'RESUME', act: () => { this.state = 'play'; } },
      { label: 'SCREEN SHAKE: ' + (Settings.shake ? 'ON' : 'OFF'), act: () => { Settings.shake = !Settings.shake; } },
      { label: 'GORE: ' + (Settings.gore ? 'FULL' : 'REDUCED'), act: () => { Settings.gore = !Settings.gore; } },
      { label: 'VOLUME: ' + Math.round(Settings.volume * 10), act: () => { Audio2.setVolume(((Math.round(Settings.volume * 10) + 2) % 12) / 10); } },
      { label: 'ABANDON RUN', act: () => { this.state = 'title'; this.titleT = 0; } },
    ];
  },

  // ---------------- render ----------------
  render() {
    const v = this.vctx;
    if (this.state === 'title') { UI.drawTitle(v, this); this.present(); return; }
    this.renderWorld();
    UI.drawHUD(v, this);
    if (this.state === 'pause') UI.drawPause(v, this);
    if (this.state === 'dead') UI.drawDeath(v, this);
    if (this.state === 'victory') UI.drawVictory(v, this);
    if (this.fade > 0) { v.fillStyle = 'rgba(5,4,7,' + this.fade + ')'; v.fillRect(0, 0, W, H); }
    this.present();
  },
  present() {
    this.dctx.imageSmoothingEnabled = false;
    this.dctx.drawImage(this.view, 0, 0);
  },
  renderWorld() {
    const L = this.level, P = this.player, s = this.sctx;
    const cx = Cam.ox, cy = Cam.oy;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.fillStyle = PAL.k0; s.fillRect(0, 0, W, H);
    const sx = clamp(cx, 0, L.pw), sy = clamp(cy, 0, L.ph);
    const sw = Math.min(W, L.pw - sx), sh = Math.min(H, L.ph - sy);
    const blit = (c) => { if (sw > 0 && sh > 0) s.drawImage(c, sx, sy, sw, sh, sx - cx, sy - cy, sw, sh); };
    blit(L.floorC);
    s.setTransform(1, 0, 0, 1, -cx, -cy);
    // ground features: cracks, stairs
    for (const c of this.cracks) drawCrack(s, c);
    for (const r of L.rooms) if (r.stairs) drawSprite(s, SPR.stairs, r.stairs.x, r.stairs.y, false);
    s.setTransform(1, 0, 0, 1, 0, 0);
    blit(L.wallC);
    blit(L.decalC);
    s.setTransform(1, 0, 0, 1, -cx, -cy);
    // wall-mounted props
    for (const pr of L.props) if (pr.wall && this.onScreen(pr.x, pr.y, 20)) drawSprite(s, SPR.sconce, pr.x, pr.y, false);
    // shadows
    s.fillStyle = 'rgba(4,3,6,0.5)';
    const shadow = (x, y, w) => { s.fillRect(Math.round(x - w), Math.round(y - 1), w * 2, 3); s.fillRect(Math.round(x - w + 2), Math.round(y - 2), w * 2 - 4, 5); };
    if (P.alive && P.state !== 'roll') shadow(P.x, P.y, 8); else if (P.alive) shadow(P.x, P.y, 7);
    for (const e of this.enemies) if (!e.spawning) shadow(e.x, e.y, e.r + 2);
    for (const p of this.projectiles) p.drawShadow(s);
    FX.drawGibs(s, true);
    // y-sorted drawables
    const list = [];
    for (const pr of L.props) if (!pr.wall && this.onScreen(pr.x, pr.y, 40)) list.push({ y: pr.y, d: () => this.drawProp(s, pr) });
    for (const e of this.enemies) list.push({ y: e.y, d: () => e.draw(s) });
    for (const c of this.chests) list.push({ y: c.y, d: () => drawSprite(s, c.open ? SPR.chestOpen : SPR.chest, c.x, c.y, false) });
    for (const p of this.pickups) list.push({ y: p.y, d: () => p.drawLit(s) });
    for (const b of this.barriers) list.push({ y: b.y, d: () => this.drawBarrier(s, b) });
    for (const g of FX.gibs) list.push({ y: g.y + (g.z > 2 ? 4 : 0), d: () => { const r = g.rots[FX.rotIndex(g)]; const q = g.flip ? r.flipped : r; s.drawImage(q.c, Math.round(g.x - q.ox), Math.round(g.y - g.z - q.oy)); } });
    list.push({ y: P.y, d: () => P.draw(s) });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) it.d();
    FX.drawLit(s);
    // ash flakes (lit)
    for (const a of this.ash) { s.fillStyle = a.s > 0.7 ? PAL.a5 : PAL.a4; s.fillRect(Math.round(a.x), Math.round(a.y - a.z * 0.3), 1, 1); }
    // fog
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalAlpha = 0.07;
    const fx = ((-cx * 0.9 + this.time * 7) % 256 + 256) % 256, fy = ((-cy * 0.9 + this.time * 3) % 256 + 256) % 256;
    for (let yy = -256; yy < H + 256; yy += 256) for (let xx = -256; xx < W + 256; xx += 256) s.drawImage(this.fog, xx + fx, yy + fy);
    s.globalAlpha = 1;

    // ---- lighting ----
    const lights = L.lights.slice();
    if (P.alive || P.deathT < 4) lights.push(P.lantern);
    for (const e of this.enemies) { const l = e.light(); if (l) lights.push(l); }
    for (const p of this.projectiles) lights.push(p.light());
    for (const p of this.pickups) { const l = p.light(); if (l) lights.push(l); }
    for (const f of FX.flashes) lights.push(f);
    for (const r of L.rooms) if (r.stairs && r.stairs.active) lights.push({ x: r.stairs.x, y: r.stairs.y, r: 90, col: [1, 0.35, 0.15], i: 1, flick: 1, shadow: false, seed: 1 });
    Lighting.render(this.scene, this.vctx, L, lights, cx, cy, L.biome.ambient, this.time);

    // ---- emissive pass ----
    const e = Lighting.emisCtx;
    e.setTransform(1, 0, 0, 1, 0, 0);
    e.clearRect(0, 0, W, H);
    if (sw > 0 && sh > 0) e.drawImage(L.emisC, sx, sy, sw, sh, sx - cx, sy - cy, sw, sh);
    e.setTransform(1, 0, 0, 1, -cx, -cy);
    const fr = Math.floor(this.time * 10);
    for (const pr of L.props) {
      if (!this.onScreen(pr.x, pr.y, 40)) continue;
      if (pr.kind === 'brazier') drawSprite(e, SPR.brazierFire[(fr + Math.floor(pr.t * 3)) % 4], pr.x, pr.y - 27, false);
      if (pr.kind === 'sconce') { drawSprite(e, SPR.smallFlame[(fr + Math.floor(pr.t * 3)) % 4], pr.x, pr.y - 16, false); }
      if (pr.kind === 'candles') { e.fillStyle = PAL.e3; e.fillRect(pr.x - 3, pr.y - 4, 1, 1); e.fillRect(pr.x + 1, pr.y - 3, 1, 1); }
      if (pr.kind === 'shrine') drawSpriteEmissive(e, SPR.shrine, pr.x, pr.y, false);
    }
    for (const r of L.rooms) if (r.stairs) { if (r.stairs.active) drawSpriteEmissive(e, SPR.stairs, r.stairs.x, r.stairs.y, false); }
    for (const c of this.chests) if (c.open) drawSpriteEmissive(e, SPR.chestOpen, c.x, c.y, false);
    for (const b of this.barriers) { const k = this.barrierRise(b); if (k > 0.05) { const base = SPR.barriers[b.v], sp = b.flip ? base.flipped : base; if (sp.e) { const vis = Math.min(sp.h, Math.ceil(sp.h * k)); e.drawImage(sp.e, 0, 0, sp.w, vis, Math.round(b.x - sp.ox), Math.round(b.y - vis + 1), sp.w, vis); } } }
    for (const en of this.enemies) en.drawEmissive(e);
    for (const p of this.pickups) p.drawEmissive(e);
    for (const p of this.projectiles) p.drawEmissive(e);
    P.drawEmissive(e);
    for (const i of this.impacts) drawImpact(e, i);
    FX.drawEmissive(e);
    for (const s2 of this.shocks) { }
    if (L.biome.embers) for (const a of this.ash) if (a.s < 0.12) { e.fillStyle = PAL.e3; e.fillRect(Math.round(a.x), Math.round(a.y), 1, 1); }
    e.setTransform(1, 0, 0, 1, 0, 0);
    Lighting.composeEmissive(this.vctx, 1);
    // overlay (unlit)
    const v = this.vctx;
    v.drawImage(Lighting.vignette, 0, 0);
    FX.drawTexts(v, cx, cy);
    if (this.interact) UI.drawPrompt(v, this, this.interact);
    if (this.hurtFlash > 0) { v.globalAlpha = this.hurtFlash * 1.2; v.drawImage(UI.redVignette(), 0, 0); v.globalAlpha = 1; }
    if (P.alive && P.hp < P.maxHp * 0.25) { v.globalAlpha = 0.25 + Math.sin(this.time * 5) * 0.15; v.drawImage(UI.redVignette(), 0, 0); v.globalAlpha = 1; }
  },
  onScreen(x, y, m) { return x > Cam.ox - m && x < Cam.ox + W + m && y > Cam.oy - m && y < Cam.oy + H + m * 2; },
  drawProp(s, pr) {
    switch (pr.kind) {
      case 'brazier': drawSprite(s, SPR.brazier, pr.x, pr.y, false); break;
      case 'grave': drawSprite(s, SPR.graves[pr.v], pr.x, pr.y, pr.flip); break;
      case 'tree': drawSprite(s, SPR.tree, pr.x, pr.y, pr.flip); break;
      case 'impaled': drawSprite(s, SPR.impaled, pr.x, pr.y, pr.flip); break;
      case 'pillar': drawSprite(s, SPR.pillarBroken, pr.x, pr.y, pr.flip); break;
      case 'candles': drawSprite(s, SPR.candles, pr.x, pr.y, false); break;
      case 'shrine': drawSprite(s, SPR.shrine, pr.x, pr.y, false); break;
    }
  },
  barrierRise(b) {
    if (b.sink) return Math.max(0, 1 - (b.sinkT || 0) / 0.6);
    return easeOutBack(Math.min(1, b.t / 0.5));
  },
  drawBarrier(s, b) {
    const k = this.barrierRise(b);
    if (k <= 0.02) return;
    const base = SPR.barriers[b.v];
    const sp = b.flip ? base.flipped : base;
    const vis = Math.min(sp.h, Math.ceil(sp.h * k));
    s.drawImage(sp.c, 0, 0, sp.w, vis, Math.round(b.x - sp.ox), Math.round(b.y - vis + 1), sp.w, vis);
  },
};
Game.impacts = [];
Game.shocks = [];

// hit impact: bright cross-slash burst
function drawImpact(ctx, i) {
  const k = 1 - i.t / 0.15;
  const L = (i.big ? 16 : 11) * (0.5 + (1 - k) * 0.8);
  const a = i.a + Math.PI / 2;
  ctx.fillStyle = k > 0.5 ? PAL.s5 : PAL.e3;
  for (let j = -L; j <= L; j++) {
    const w = Math.abs(j) < L * 0.3 ? 2 : 1;
    ctx.fillRect(Math.round(i.x + Math.cos(a) * j), Math.round(i.y + Math.sin(a) * j), w, w);
  }
  ctx.fillStyle = PAL.e4;
  const L2 = L * 0.5;
  for (let j = -L2; j <= L2; j++) ctx.fillRect(Math.round(i.x + Math.cos(i.a) * j), Math.round(i.y + Math.sin(i.a) * j), 1, 1);
}
function drawCrack(ctx, c) {
  const rng = RNG(Math.floor(c.x * 31 + c.y * 17));
  ctx.fillStyle = PAL.k0;
  for (let b = 0; b < 7; b++) {
    let x = c.x, y = c.y, a = rng() * TAU;
    const len = 18 + rng() * 22;
    for (let i = 0; i < len; i++) { x += Math.cos(a); y += Math.sin(a) * 0.62; a += (rng() - 0.5) * 0.6; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); }
  }
}
