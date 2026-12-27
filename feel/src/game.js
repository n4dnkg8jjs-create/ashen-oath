// FEEL — loop, hit orchestration (hitstop/shake/kick/slowmo), rendering, sandbox + scripted tests.
'use strict';

const Game = {
  frame: 0, time: 0, hitstop: 0, slow: 0, slowScale: 0.3, hurtFlash: 0, killFlash: 0, manual: false, debug: false, sel: 0,
  // run: the run being played, { seed, depth, kills, time } (null in the lab and in tests). lab: the old sandbox, everything
  // unlocked (?lab=1, ?map=..., and every scripted test). level: the generated floor in play, { seed, depth } (null otherwise).
  run: null, lab: false, level: null, trans: null,
  init() {
    this.cv = document.getElementById('screen'); this.cv.width = W; this.cv.height = H;
    // the post shader if WebGL is there (?post=0 turns it off), else plain 2D
    if (new URLSearchParams(location.search).get('post') !== '0' && Post.init(this.cv)) this.ctx = Post.sctx;
    else { this.ctx = this.cv.getContext('2d'); this.ctx.imageSmoothingEnabled = false; }
    Input.init(this.cv);
    addEventListener('resize', () => this.resize()); this.resize();
    Pack.load(() => {
      const q = new URLSearchParams(location.search);
      this.map = q.get('map') || 'dungeon';
      this.lab = !!q.get('test') || q.get('lab') === '1' || !!q.get('map');
      if (q.get('test')) { this.manual = true; this.test(q.get('test')); }
      else if (this.lab) this.sandbox();
      else this.startRun(q.get('seed'), Math.max(1, parseInt(q.get('depth'), 10) || 1));
      this.ready = true;
      if (!this.manual) this.loop();
    });
  },
  resize() {
    // crisp whole-number scale when there's room; otherwise fill the pane (phones, narrow panes)
    const f = Math.min(innerWidth / W, innerHeight / H), s = f >= 2 ? Math.floor(f) : f;
    this.cv.style.width = W * s + 'px'; this.cv.style.height = H * s + 'px';
    if (Post.ok) {                    // the shader draws at the real screen resolution, so the sub-pixel scroll shows
      const dpr = window.devicePixelRatio || 1, k = Math.max(1, Math.round(s * dpr));
      this.cv.width = W * k; this.cv.height = H * k;
    }
  },
  // o: { cols, rows, seed, arena: {...Arena options}, px, py, weapon }
  setup(o = {}) {
    srand(o.seed || 99); Gen.floor = (o.arena && o.arena.dungeon && o.arena.dungeon.floor) || null;      // (the floor in play: none but a generated one)
    this.arena = new Arena(o.cols || 20, o.rows || 12, Object.assign({ seed: o.seed || 7 }, o.arena || {}));
    Blood.init(this.arena); FX.reset(); Light.flashes = [];
    this.player = new Knight(o.px || 160, o.py || 200, o.weapon || 'sword');
    this.enemies = []; this.javelins = []; this.decals = []; this.hazards = []; this.navs = {};
    this.hitstop = 0; this.slow = 0; this.frame = 0; this.time = 0; this.dl = null; Items.reset();
    Cam.snap(this.player.x, this.player.y - 14);
  },
  // a ruined clearing sunk between dirt cliffs, with a raised outcrop in the middle
  sandboxArena(cols, rows) {
    const n = (x, y) => Math.sin(x * 1.7 + y * 0.6) * Math.cos(y * 1.3 - x * 0.4);
    return {
      cliff: 'dirt',
      raise: (vx, vy) => vy <= 1 || vx <= 0 || vx >= cols || vy >= rows
        || (vy === 2 && n(vx, vy) > 0.55) || (vx === 1 && n(vx, vy) > 0.45) || (vx === cols - 1 && n(vx, vy) > 0.5) || (vy === rows - 1 && n(vx, vy) > 0.6)
        || (vx >= 7 && vx <= 9 && vy >= 6 && vy <= 7),
      trees: [[120, 150, 2], [700, 130, 2], [760, 430, 1], [90, 470, 2], [520, 470, 2]],
      rocks: [[400, 140, 3], [610, 300, 0], [180, 330, 1], [640, 470, 2]],
      torches: [[330, 230], [470, 230], [300, 400], [560, 380]],
      bones: [[230, 420, true], [690, 210, false], [450, 330, false]],
      decor: [[150, 240, 'bush_dead'], [560, 150, 'stump'], [740, 330, 'log'], [380, 480, 'bush_dead'], [80, 300, 'mushrooms_brown']],
      chest: [420, 170],
    };
  },
  // The dungeon, climbing north. From the bottom: the entry hall; a room of four square pillars with a small side room off
  // its west wall (the key is there); a long brick hall; the trap room (a field of floor spikes firing in a wave, then a row
  // of flame jets); the fork: a short stair straight ahead to the antechamber, which comes down as you make for it, and a
  // passage east into the chasm (narrow bridges from island to island over a drop), the long way round into the same
  // antechamber; the iron gate (the key opens it); the round room; and the boss chamber, its far wall 280 px tall, under
  // the roof light.
  dungeonArena() {
    const R = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1, C = (cx, cy, r) => (x, y) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r;
    const X = 480, pillar = (x, y) => R(x, y, x + 32, y + 32);
    const open = [C(X, 352, 320), C(X, 416, 320), R(160, 352, 800, 416), R(432, 720, 528, 850),               // the boss chamber (an apse drawn out south) and the stair down from it
      C(X, 988, 158), R(448, 1140, 512, 1200),                                                             // the round room, the gate's doorway
      R(336, 1200, 624, 1328), R(448, 1328, 512, 1456), R(336, 1456, 624, 1616),                           // antechamber, the short stair, the fork
      R(624, 1520, 688, 1616), R(688, 1136, 928, 1616), R(624, 1200, 688, 1296),                           // east into the chasm room, and back west out of it
      R(448, 1616, 512, 1680), R(288, 1680, 672, 2000),                                                    // the trap room
      R(416, 2000, 544, 2256), R(448, 2256, 512, 2352),                                                    // the long hall, stairs
      R(288, 2352, 672, 2640), R(208, 2448, 288, 2544), R(96, 2432, 208, 2576), R(448, 2640, 512, 2736),   // pillar room, the key's side room, stairs
      R(336, 2736, 624, 2928)];                                                                            // the entry hall
    const pillars = [pillar(368, 2416), pillar(560, 2416), pillar(368, 2544), pillar(560, 2544)];
    // the chasm: the floor of the east room dropped away between two ledges, less two islands and the spans between them
    const pit = { x0: 688, y0: 1312, x1: 928, y1: 1536, land: [[848, 1440, 904, 1480], [712, 1432, 768, 1488]],
      bridges: [[864, 1480, 888, 1536], [768, 1448, 848, 1472], [728, 1312, 752, 1432],
        [864, 1312, 888, 1348], [864, 1348, 878, 1353], [866, 1353, 873, 1357], [864, 1394, 888, 1440], [872, 1389, 888, 1394], [879, 1385, 886, 1389]] };      // (the last six: a span broken in the middle)
    return {
      cols: 30, rows: 93, px: X, py: 2860,
      logic: { key: { x: 150, y: 2524 }, door: { x: 448, y: 1248 }, collapse: { x0: 448, x1: 512, top: 1456, y: 1504, y0: 1438, y1: 1512 },
        spikes: [{ x0: 288, y0: 1856, cols: 12, rows: 3, step: 0.3, dir: 1 }], jets: [{ x0: 304, y: 1808, n: 12, pitch: 32, step: 0.35, dir: -1 }, { x0: 656, y: 1261, n: 2, pitch: 0, pitchY: 23, step: 0, dir: 1, period: 3.6 }],      // the row in the trap room; a gate of fire in the passage back from the chasm
        // (for the tests) the way over the chasm
        walk: { start: [650, 1594], toIsland: [[876, 1590], [876, 1470]], demon: [856, 1452], stepOff: [1, 0.15], toGap: [[876, 1452], [876, 1400]], out: [[876, 1290], [712, 1272]],
          cross: [[600, 1594], [700, 1592], [876, 1590], [876, 1462], [740, 1460], [740, 1290], [690, 1272], ['fire2'], [560, 1290]] } },
      arena: {
        ambient: 'rgb(88,86,92)', torches: [], trees: [], rocks: [], bones: [], decor: [], flat: 0, tufts: 0,
        // flagstones; the long hall in brick; the trap room and the chasm in old damp flags
        mat: (vx, vy) => { const x = vx * 32, y = vy * 32; return (y >= 1696 && y <= 1984) || (x >= 704 && y >= 1136 && y <= 1616) ? 2 : y > 1990 && y < 2270 ? 1 : 0; },
        dungeon: {
          solid: (x, y) => !open.some(f => f(x, y)) || pillars.some(f => f(x, y)),
          wallH: (x, y) => y < 600 ? 280 : 48,
          stairs: [{ x: 448, y: 2640, w: 64, h: 96 }, { x: 448, y: 2256, w: 64, h: 96 }, { x: 448, y: 1336, w: 64, h: 120 }, { x: 432, y: 736, w: 96, h: 112 }],
          pilasters: [-240, -168, -88, 88, 168, 240].map(dx => [X + dx, 352 - Math.sqrt(320 * 320 - dx * dx), 26]), pillars: [[368, 2416, 400, 2448], [560, 2416, 592, 2448], [368, 2544, 400, 2576], [560, 2544, 592, 2576]],
          pits: [pit],
          sky: [{ x: X, y: 500, r: 250, k: 1.0 }, { x: X, y: 994, r: 110, k: 0.7 }, { x: X, y: 1400, r: 78, k: 0.6 }, { x: X, y: 1556, r: 96, k: 0.4 }, { x: 808, y: 1410, r: 136, k: 0.6 }, { x: X, y: 1880, r: 200, k: 0.3 },
            { x: X, y: 2500, r: 150, k: 0.6 }, { x: X, y: 2830, r: 120, k: 0.55 }, { x: 150, y: 2524, r: 60, k: 0.5 }],
        },
      },
    };
  },
  enterDungeon(o = {}) { this.level = null; this.enterLevel(this.dungeonArena(), o); },
  // Build the arena a level describes and put the knight in it. Both the fixed dungeon (dungeonArena) and every generated floor
  // (Gen.build: the same options plus `floor`) come through here. For a generated floor the other files' Gen.hooks.build run
  // once the Arena exists, then the floor's sleepers are put in their rooms. o: setup options over the level's (px, py, weapon)
  enterLevel(d, o = {}) {
    const F = d.floor || null;
    this.dropArena(); Gen.heard = [];
    this.setup(Object.assign({ cols: d.cols, rows: d.rows, arena: d.arena, px: d.px, py: d.py, seed: F ? 1 + Math.floor(Gen.rng(F.seed + '/' + F.depth + '/paint')() * 9e5) : 31 }, o));
    Gen.floor = F; this.dl = DunLogic; DunLogic.init(this, d.logic);
    if (F) {
      const rng = Gen.rng(F.seed + '/' + F.depth + '/build');
      for (const f of Gen.hooks.build) { try { f(this.arena, F, rng); } catch (e) { console.error('Gen.hooks.build', e); } }
      Gen.populate(this, d); this.navs = {};
      // a bridge's rear guard: the ones on the near ledge are not there yet; they climb up out of the gulf behind him once he
      // is out on the span (DunLogic.update)
      for (const q of F.rooms) if (q.kind === 'bridge') for (const sp of q.spawns.filter(s => s.rear)) {
        const e = q.enemies.find(e => e.home && e.home.x === sp.x && e.home.y === sp.y); if (!e) continue;
        e.hidden = true; e.rear = true; this.enemies = this.enemies.filter(o => o !== e);
      }
    }
    this.arena.unblock(9); this.navs = {};                     // (the floor dressed: the strips behind the pillars open)
    Cam.snap(this.player.x, this.player.y - 14);
  },
  // one floor's baked layers at a time: the last arena's canvases are let go before the next is painted
  dropArena() {
    const A = this.arena; if (!A || !A.dun) return;
    for (const k of ['floorC', 'cliffC', 'topC', 'faceC']) if (A[k]) { A[k].width = A[k].height = 0; A[k] = null; }
    for (const p of A.pits || []) if (p.maskC) p.maskC.width = p.maskC.height = 0;
    A.height = A.mask = A.faceM = A.foot = A.faceH = A.pitM = A.brM = null;
  },
  // a floor of the endless dungeon: built from the seed (a floor that fails Gen.check is built again from a derived seed, the
  // same one every time), entered at its start
  enterFloor(depth, seed, o = {}) {
    let d = null;
    for (let k = 0; k < 12; k++) {                                     // (a plan that can't be laid, or fails its check, is laid again on a turned seed)
      try { d = Gen.build(depth, k ? seed + '~' + k : seed); } catch (err) { console.warn('floor', depth, k, err && err.message); d = null; continue; }
      if (!Gen.check(d)) break;
    }
    this.level = { depth, seed };
    this.enterLevel(d, o);
  },
  // a new run: a generated floor (depth 1 unless asked), the knight with the sword only; everything else is found
  startRun(seed, depth = 1) {
    seed = seed === undefined || seed === null || seed === '' ? Math.random().toString(36).slice(2, 8) : String(seed);
    this.run = { seed, depth, kills: 0, time: 0 }; this.trans = null;
    this.enterFloor(depth, seed, { weapon: 'sword' });
  },
  // the stair out: the picture fades as he climbs into the dark, the next floor is built from the same seed (one deeper), and it
  // fades in on him standing at its foot. What he carries comes with him: health, weapons, javelins, draughts and books.
  nextFloor() {
    if (this.trans || !this.level) return;
    this.trans = { t: 0, built: false, OUT: 0.7, IN: 0.8 };
    Audio2.play('step', 0.7);
  },
  transUpdate(dt) {
    const T = this.trans; T.t += dt;
    if (!T.built && T.t >= T.OUT) {
      const P = this.player, keep = {};
      for (const k of ['hp', 'maxHp', 'has', 'spears', 'maxSpears', 'endless']) if (P[k] !== undefined) keep[k] = P[k];
      const depth = this.level.depth + 1, kills = this.run ? this.run.kills : 0, time = this.run ? this.run.time : 0;
      if (this.run) this.run.depth = depth;
      this.enterFloor(depth, this.level.seed, { weapon: P.weapon });
      Object.assign(this.player, keep);
      if (this.run && typeof UI !== 'undefined') { UI.kills = kills; UI.runT = time; UI.hpGhost = UI.hpLast = this.player.hp; }
      T.built = true; T.t = T.OUT; this.snap();
    }
    if (T.built && T.t >= T.OUT + T.IN) this.trans = null;
  },
  // how far the picture is faded out by the stair (0 none .. 1 black)
  transFade() { const T = this.trans; if (!T) return 0; return T.built ? clamp(1 - (T.t - T.OUT) / T.IN, 0, 1) : clamp(T.t / T.OUT, 0, 1); },
  sandbox() {
    // outside the lab (the death screen's rise again): a fresh run from the first floor
    if (!this.lab) { this.startRun(); return; }
    const wpn = this.player ? this.player.weapon : 'sword';
    if (this.map === 'dungeon') this.enterDungeon({ weapon: wpn });
    else { const cols = 26, rows = 17; this.dropArena(); Gen.floor = null; this.level = null; this.setup({ cols, rows, arena: this.sandboxArena(cols, rows), px: 420, py: 300, weapon: wpn }); }
    this.wave = 0; this.spawnWave();
  },
  spawnAround(make, n, dmin = 90, dmax = 150) {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 30; k++) {
        const a = rr(0, TAU), d = rr(dmin, dmax);
        const x = this.player.x + Math.cos(a) * d, y = this.player.y + Math.sin(a) * d;
        const e = make(x, y);
        if (!this.arena.blocked(x, y, e.r + 2) && !this.arena.pitNear(x, y, e.r + 3)) { this.enemies.push(e); FX.ring(x, y, 2, 16, 0.4, '#743660'); FX.puff(x, y, 6, 20, null, '#3a2a44'); break; }
      }
    }
  },
  spawnWave() {
    this.wave++;
    const n = 2 + Math.min(6, this.wave);
    this.spawnAround((x, y) => { const e = new Demon(x, y); e.cd = rr(0.8, 2); return e; }, n);
    if (this.wave % 2 === 0) this.spawnAround((x, y) => new Bloater(x, y), 1 + (this.wave >> 2));
  },

  // ---------------------------------------------------------------- combat glue
  hitEnemy(p, e, A, cut, away) {
    const hx = e.x, hy = e.y - (A.z || e.hitZ);
    if (p === this.player) {
      A = Items.dmg(A);
      if (p.bonus && A.weapon !== 'slide') A = Object.assign({}, A, { dmg: Math.round(A.dmg * p.bonus.dmg), kb: (A.kb || 100) * p.bonus.kb, heavy: true });
      // THE CLASH (the old parry, folded into the guard's): cut into a demon while its claw is up (between its tell and its slash)
      // and the blades ring off each other. Its guard is broken, as a parry breaks it: it reels, open, and an attack on it now
      // is the riposte (src/verbs.js)
      if (e instanceof Demon && e.state === 'attack' && !e.hitDone && e.attackPhase() >= 1 && e.attackPhase() < 3 && A.weapon !== 'beam' && !A.riposte) {
        if (typeof Verbs !== 'undefined') Verbs.offBalance(this, e, away, true);
        else { e.parryUntil = this.time + 2.6; e.stagger(1.2); }
        this.hitstop = Math.max(this.hitstop, 9); Cam.shake(0.5); Audio2.play('clang', 1.3); Light.flash(e.x, e.y - 18, 60, '255,236,210', 0.2);
        FX.spark(e.x, e.y - 18, away + Math.PI, 16, 280, '#fff4e0'); FX.ring(e.x, e.y - 18, 3, 30, 0.25, '#fff4e0'); FX.glint(e.x, e.y - 22, 10, 0.3, 'steel');
      }
    }
    const killed = e.hurt(this, A, cut, away);
    const stop = Math.min(TUNE.hitstopMax, Math.round(TUNE.hitstopBase + A.dmg * TUNE.hitstopPerDmg + (A.stop || 0) + (killed ? TUNE.hitstopKill : 0)));
    this.hitstop = Math.max(this.hitstop, stop);
    Cam.shake((A.shake || TUNE.shakeHit) * (killed ? 1.6 : 1)); Cam.kick(away, (A.kick || 2) * (killed ? 1.3 : 1));
    FX.impact(hx, hy, cut, A.heavy || A.finisher || killed);
    FX.mark(hx, hy, cut, A.heavy || A.finisher ? 13 : 9);
    FX.spark(hx, hy, away, killed ? 14 : 8, 220);
    Light.flash(hx, hy, killed ? 40 : 28, '150,140,130', killed ? 0.12 : 0.07);
    Audio2.play(A.heavy || A.finisher || killed ? 'hitHeavy' : 'hit');
    if (!killed) Audio2.play('splat');
    return killed;
  },
  // the flow field for bodies of radius r (one per size class, built on first use)
  nav(r) {
    const k = r <= 8 ? 8 : r <= 11 ? 11 : 16;
    if (!this.navs[k]) { this.navs[k] = new Nav(this.arena, k); this.navs[k].update(1, this.player.x, this.player.y); }
    return this.navs[k];
  },
  // Javelin aim, made forgiving: the enemy nearest the cursor within a magnet radius (measured to a
  // capsule standing over its feet), and whether you're pointing at its head (near the head, or
  // above its middle) or its body. Returns { e, head } or null.
  aimTarget(wx, wy) {
    let best = null, bd = 18;
    for (const e of this.enemies) {
      if (e.dead || e.untargetable) continue;
      const B = e.P.sheet.bands(e.col, e.row), top = Math.max(B.top, e.hitZ + 6), fx = e.x, fy = e.y - e.z;
      const cy = clamp(wy, fy - top, fy), dx = Math.max(0, Math.abs(wx - fx) - 9), d = Math.hypot(dx, wy - cy);
      if (d < bd || (d === bd && best && e.y > best.e.y)) {
        const hp = e.headPoint();
        const head = !!hp && (Math.hypot(wx - hp.x, wy - hp.y) < 8 || wy < hp.y + 2);
        bd = d; best = { e, head, hp };
      }
    }
    return best;
  },
  onKill(e) {
    this.killFlash = 0.06;
    if (this.run) this.run.kills++;
    // the last of them: a beat of slow motion (on a generated floor, the last of the room's)
    const pool = Gen.floor && e.room ? e.room.enemies : this.enemies;
    if (pool.every(o => o.dead || o === e || o.untargetable)) { this.slow = Math.max(this.slow, 0.45); this.hitstop = Math.max(this.hitstop, 9); }
  },

  // ---------------------------------------------------------------- update
  // where everything stood before this step: the render draws between that and now, so motion is smooth
  // whatever the display's rate (the sim steps at a fixed 60 a second; frames don't line up with steps)
  snap() {
    const P = this.player; if (P) { P._px = P.x; P._py = P.y; }
    for (const e of this.enemies) { e._px = e.x; e._py = e.y; e._pz = e.z; }
    for (const j of this.javelins) { j._px = j.x; j._py = j.y; j._ph = j.h; }
    Cam._fx = Cam.fx; Cam._fy = Cam.fy;
  },
  update(dt) {
    this.snap();
    if (this.paused) return;
    this.frame++;
    for (const e of this.enemies) if (e.flashF > 0) e.flashF--;
    Input.poll(dt);
    if (Input.pressed.has('F1')) this.debug = !this.debug;
    if (this.debug) this.debugKeys();
    if (!this.manual) this.sandboxKeys();
    if (this.trans) {                         // on the stair between floors: nothing moves but the fade
      this.transUpdate(dt); FX.update(dt);
      Cam.update(dt, this.player.x, this.player.y - 14, this.camBounds());
      return;
    }
    if (this.hitstop > 0) {
      // the world freezes; only the camera keeps moving (shake/kick) and victims shudder
      this.hitstop--;
      if (this.hitstop === 0) for (const e of this.enemies) e.jitter = 0;
      Cam.update(dt, this.player.x, this.player.y - 14, this.camBounds());
      return;
    }
    let sdt = dt;
    if (this.slow > 0) { this.slow -= dt; sdt = dt * this.slowScale; }
    this.time += sdt;
    if (this.run && this.player.alive) this.run.time += sdt;
    if (!(this.dl && this.dl.falling)) this.player.update(sdt, this);        // (gone over an edge, he's out of his own hands)
    if (this.dl) this.dl.update(this, sdt);
    if (Gen.floor) Gen.update(this, sdt);
    Items.update(this, sdt);
    for (const k in this.navs) this.navs[k].update(sdt, this.player.x, this.player.y);
    // (striker: whose update a blow on the knight comes from, so his guard knows what hit it: src/verbs.js. held: one being
    // finished by his riposte stands still in his grip)
    for (const e of this.enemies) if (!e.dead) {
      if (e.held > 0) { e.held -= sdt; e.vx = e.vy = 0; continue; }
      this.striker = e; try { e.update(sdt, this); } finally { this.striker = null; }
    }
    if (typeof Verbs !== 'undefined') Verbs.afterEnemies(this, sdt);
    this.enemies = this.enemies.filter(e => !e.dead);
    this.bodies();
    this.javelins = this.javelins.filter(j => j.update(sdt, this));
    this.hazards = this.hazards.filter(h => { this.striker = h; try { return h.update(sdt, this); } finally { this.striker = null; } });
    this.decals = this.decals.filter(d => d.update(sdt, this));
    Blood.update(sdt); FX.update(sdt); Light.update(sdt);
    if (this.arena.chestP && this.arena.chestP.t >= 0) this.arena.chestP.t += sdt;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt); this.killFlash = Math.max(0, this.killFlash - dt);
    if (!this.manual && this.lab && !this.enemies.length) { this.waveT = (this.waveT || 0) + dt; if (this.waveT > 1.6) { this.waveT = 0; this.spawnWave(); } }
    const P = this.player, look = 16;
    Cam.update(dt, P.x + Math.cos(P.aim) * look, P.y - 14 + Math.sin(P.aim) * look * 0.6, this.camBounds());
  },
  // bodies don't pass through each other (a roll slips through)
  bodies() {
    const P = this.player; if (P.state === 'roll') return;
    for (const e of this.enemies) {
      if (e.dead || e.untargetable) continue;
      const dx = P.x - e.x, dy = (P.y - e.y) * 1.2, d = Math.hypot(dx, dy), min = P.r + e.r - 1;
      if (d >= min || d < 0.01) continue;
      const push = min - d, k = e.mass >= 50 ? 1 : clamp(e.mass / (e.mass + 1), 0.35, 0.9);
      this.arena.move(P, dx / d * push * k, dy / d * push * k / 1.2, P.r);
      if (k < 1) this.arena.move(e, -dx / d * push * (1 - k), -dy / d * push * (1 - k) / 1.2, e.r);
    }
  },
  sandboxKeys() {
    const K = Input.pressed;
    if (K.has('KeyL')) Light.on = !Light.on;
    if (K.has('KeyE') && this.arena.chestP && this.arena.chestP.t < 0 && Math.hypot(this.player.x - this.arena.chestP.x, this.player.y - this.arena.chestP.y) < 30) { this.arena.chestP.t = 0; Audio2.play('chest'); }
    if (!this.lab) return;                    // the rest is the lab's: reset, the clearing, spawning
    if (K.has('KeyR')) this.sandbox();
    if (K.has('KeyM')) { this.map = this.map === 'dungeon' ? 'clearing' : 'dungeon'; this.sandbox(); }
    if (K.has('KeyZ')) this.spawnAround((x, y) => new Demon(x, y), 3);
    if (K.has('KeyX')) this.spawnAround((x, y) => new Bloater(x, y), 2, 90, 150);
    if (K.has('KeyC')) this.spawnAround((x, y) => new Monolith(x, y), 1, 90, 140);
    if (K.has('KeyV')) this.spawnAround((x, y) => new Ram(x, y), 1, 140, 180);
    if (K.has('KeyB')) this.spawnAround((x, y) => new MonolithBoss(x, y), 1, 150, 190);
  },
  camBounds() { return { x0: 0, y0: 0, x1: Math.max(W, this.arena.w), y1: Math.max(H, this.arena.h) }; },

  // ---------------------------------------------------------------- render
  // alpha: how far the display is between the last two steps (0..1)
  render(alpha = 1) {
    const saved = [];
    if (alpha < 1) {
      const L = (o, k, pk) => { if (o && typeof o[pk] === 'number' && typeof o[k] === 'number') { saved.push([o, k, o[k]]); o[k] = o[pk] + (o[k] - o[pk]) * alpha; } };
      L(this.player, 'x', '_px'); L(this.player, 'y', '_py');
      for (const e of this.enemies) { L(e, 'x', '_px'); L(e, 'y', '_py'); L(e, 'z', '_pz'); }
      for (const j of this.javelins) if (!j.stuck) { L(j, 'x', '_px'); L(j, 'y', '_py'); L(j, 'h', '_ph'); }
      L(Cam, 'fx', '_fx'); L(Cam, 'fy', '_fy');
    }
    try { this.renderNow(); } finally { for (const [o, k, v] of saved) o[k] = v; }
  },
  renderNow() {
    const gl = Post.ok, A = this.arena;
    const c = gl ? Post.sctx : this.ctx;
    // with the shader: draw at the camera's whole pixel, with a 1 px margin, and let the shader slide by the fraction
    const ix = gl ? Math.floor(Cam.fx) : Math.round(Cam.fx), iy = gl ? Math.floor(Cam.fy) : Math.round(Cam.fy);
    const cx = ix - (gl ? 1 : 0), cy = iy - (gl ? 1 : 0), SW = gl ? W + 2 : W, SH = gl ? H + 2 : H;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#0a090c'; c.fillRect(0, 0, SW, SH);
    c.drawImage(A.floorC, -cx, -cy);
    Blood.drawFloor(c, cx, cy, Blood.time);
    c.setTransform(1, 0, 0, 1, -cx, -cy);
    for (const d of this.decals) d.draw(c);                                   // ground decals (bloater stains)
    for (const h of this.hazards) if (h.ground) h.draw(c);                    // puddles, splats
    if (this.dl && this.dl.ground) this.dl.ground(this, c);
    // shadows
    const falling = this.dl && this.dl.falling;
    if (!falling) this.player.drawShadow(c);
    for (const e of this.enemies) e.drawShadow(c);
    for (const j of this.javelins) j.drawShadow(c);
    Blood.drawShadows(c);
    FX.drawUnder(c); Items.drawUnder(this, c);
    // everything standing, sorted by the ground point it stands on
    const list = [];
    for (const p of A.props) list.push([p.y, p.draw]);
    for (const g of Blood.gibs) list.push([g.y + (g.rest ? -6 : 0), () => Blood.drawGib(c, g)]);
    for (const e of this.enemies) list.push([e.y, () => e.draw(c)]);
    for (const j of this.javelins) list.push([j.y, () => j.draw(c)]);
    for (const h of this.hazards) if (!h.ground) list.push([h.y, () => h.draw(c)]);
    // the dungeon's wall tops, in 2 px rows, sorted with the bodies: a wall nearer the camera hides what is behind it. A top is
    // the head of a wall its height tall: a row of it stands over the floor a wall's height further south (48 px; the boss
    // chamber's 280), and sorts there, so a side wall's top hides the part of a body beside it that it stands in front of
    if (A.dun) { const WH = A.dun.wallH; for (let y = Math.max(0, cy - (cy % 2)); y < Math.min(A.h, cy + SH); y += 2) list.push([y + 1.5 + (WH ? WH(0, y) : 48), () => c.drawImage(A.topC, cx, y, SW, 2, cx, y, SW, 2)]); }
    // a body standing north of a wall face's foot and overlapping it (beside a doorway's jambs, by a step of a round room's wall,
    // at a side passage's mouth): that patch of the face is drawn again over it, sorted by the face's foot
    if (A.faceRuns) for (const b of falling ? this.enemies : [this.player].concat(this.enemies)) {
      if (b.hidden || b.x < cx - 40 || b.x > cx + SW + 40 || b.y < cy - 20 || b.y > cy + SH + 80) continue;
      const bx0 = Math.round(b.x) - 24, bx1 = Math.round(b.x) + 24, by0 = Math.round(b.y - (b.z || 0)) - 64, by1 = Math.round(b.y) + 4;
      for (const r of A.facesIn(bx0, by0, bx1, by1)) {
        if (r.y1 <= b.y + 0.5) continue;
        const x0 = Math.max(r.x0, bx0), x1 = Math.min(r.x1, bx1), y0 = Math.max(r.y0, by0), y1 = Math.min(r.y1, by1);
        list.push([r.y1 - 0.5, () => c.drawImage(A.faceC, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0)]);
      }
    }
    // the free-standing pillars, by the foot of their faces
    if (A.standing) for (const s of A.standing) if (s.x1 > cx - 4 && s.x < cx + SW + 4 && s.base > cy && s.y < cy + SH) list.push([s.base - 0.5, () => c.drawImage(s.cv, s.x, s.y)]);
    if (this.dl) this.dl.items(this, c, list);
    for (const h of this.hazards) if (h.items) h.items(this, c, list);       // the standing parts of a trap (spikes, flames), each in its own row
    for (const r of FX.rakes) { list.push([r.y - 0.5, () => FX.drawRake(c, r, false)]); list.push([r.y + 0.5, () => FX.drawRake(c, r, true)]); }
    if (!falling) list.push([this.player.y, () => this.player.draw(c)]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, d] of list) d(c);
    if (A.dun && !falling) this.behindOutline(c);
    Items.drawOver(this, c);
    Blood.drawAir(c);
    // dust drifting down through the roof light: it's what makes the pool read as light falling from above
    for (const s of A.sky) for (let i = 0; i < 16; i++) {
      const a = i * 2.399, rad = s.r * 0.62 * Math.sqrt(((i * 0.618) % 1)), fall = (this.time * (5 + (i % 4) * 2) + i * 37) % 70;
      const mx = Math.round(s.x + Math.cos(a) * rad + Math.sin(this.time * 0.6 + i) * 3), my = Math.round(s.y + Math.sin(a) * rad * 0.7 - 60 + fall);
      c.globalAlpha = 0.3 * Math.sin(Math.PI * fall / 70); c.fillStyle = '#e6dcc6'; c.fillRect(mx, my, 1, 1);
    }
    c.globalAlpha = 1;
    FX.drawOver(c);
    // light: with the shader, a light map it multiplies in; without, darkness multiplied over the scene and glows added
    if (gl) Light.map(Post.lctx, A, cx, cy, this.time, SW, SH, this.player);
    else {
      c.setTransform(1, 0, 0, 1, 0, 0);
      Light.render(c, A, cx, cy, this.time);
      c.setTransform(1, 0, 0, 1, -cx, -cy);
      if (Light.on) Light.glows(c, A, this.time);
    }
    c.setTransform(1, 0, 0, 1, -cx, -cy);
    this.player.drawAim(c, this);
    this.player.drawCooldown(c);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (gl) {
      const h = Post.hctx; h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, W, H);
      if (this.hurtFlash > 0) { h.fillStyle = `rgba(150,10,14,${this.hurtFlash})`; h.fillRect(0, 0, W, H); }
      if (this.killFlash > 0) { h.fillStyle = 'rgba(255,240,220,0.06)'; h.fillRect(0, 0, W, H); }
      this.hud(h);
      const f0 = Post.fade, tf = this.transFade(); if (tf > 0) Post.fade = Math.max(Post.fade || 0, tf);
      Post.draw(Cam.fx - Math.floor(Cam.fx), Cam.fy - Math.floor(Cam.fy), this.time);
      Post.fade = f0;
      return;
    }
    if (!this.vig) { this.vig = makeCanvas(W, H); const v = this.vig.getContext('2d'), g = v.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.9); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(4,2,6,0.55)'); v.fillStyle = g; v.fillRect(0, 0, W, H); }
    c.drawImage(this.vig, 0, 0);
    if (this.hurtFlash > 0) { c.fillStyle = `rgba(150,10,14,${this.hurtFlash})`; c.fillRect(0, 0, W, H); }
    if (this.killFlash > 0) { c.fillStyle = 'rgba(255,240,220,0.06)'; c.fillRect(0, 0, W, H); }
    this.hud(c);
    const tf = this.transFade(); if (tf > 0) { c.fillStyle = `rgba(4,3,6,${tf.toFixed(3)})`; c.fillRect(0, 0, W, H); }
  },
  // the knight's outline, shown through whatever wall stands in front of him, so he's never lost behind one
  behindOutline(c) {
    const P = this.player, S = P.S.anim ? P.sheetNow() : P.S.sheet, A = this.arena, fw = S.fw, fh = S.fh;      // (the sheet he is drawn from: a verb's too)
    const WH = A.dun && A.dun.wallH, hW = y => WH ? WH(0, y) : 48, x0 = Math.round(P.x) - S.ax, y0 = Math.round(P.y - P.z) - S.ay;
    let yS = Math.max(0, Math.ceil((P.y - 1.5 - 280) / 2) * 2); while (yS + 1.5 + hW(yS) <= P.y) yS += 2;      // (the first row of tops that sorts in front of him)
    const cols = (A.standing || []).filter(s => s.base - 0.5 > P.y && s.x < x0 + fw + 1 && s.x1 > x0 - 1 && s.y < y0 + fh + 1 && s.base > y0 - 1);
    const faces = A.faceRuns ? A.facesIn(x0 - 1, y0 - 1, x0 + fw + 1, y0 + fh + 1).filter(r => r.y1 - 0.5 > P.y) : [];
    if (yS >= y0 + fh && !cols.length && !faces.length) return;
    if (!this.oc) { this.oc = makeCanvas(fw + 2, fh + 2); this.ox = this.oc.getContext('2d'); this.mc = makeCanvas(fw + 2, fh + 2); this.mx = this.mc.getContext('2d'); }
    if (this.oc.width !== fw + 2 || this.oc.height !== fh + 2) { this.oc.width = this.mc.width = fw + 2; this.oc.height = this.mc.height = fh + 2; }
    const o = this.ox, m = this.mx, T = S.tinted('#cfe6ff'), sx = P.col * fw, sy = S.oy + P.row * fh;
    // what stands in front of him: the wall tops and faces that sort south of his feet, and any pillar whose foot is south of his
    m.clearRect(0, 0, fw + 2, fh + 2);
    const top = Math.max(yS, y0 - 1), hh = y0 - 1 + fh + 2 - top; if (hh > 0) m.drawImage(A.topC, x0 - 1, top, fw + 2, hh, 0, top - (y0 - 1), fw + 2, hh);
    for (const s of cols) m.drawImage(s.cv, s.x - (x0 - 1), s.y - (y0 - 1));
    for (const r of faces) { const a0 = Math.max(r.x0, x0 - 1), a1 = Math.min(r.x1, x0 + fw + 1), b0 = Math.max(r.y0, y0 - 1), b1 = Math.min(r.y1, y0 + fh + 1); if (a1 > a0 && b1 > b0) m.drawImage(A.faceC, a0, b0, a1 - a0, b1 - b0, a0 - (x0 - 1), b0 - (y0 - 1), a1 - a0, b1 - b0); }
    o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, fw + 2, fh + 2);
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) o.drawImage(T, sx, sy, fw, fh, dx, dy, fw, fh);
    o.globalCompositeOperation = 'destination-out'; o.drawImage(T, sx, sy, fw, fh, 1, 1, fw, fh);
    o.globalCompositeOperation = 'destination-in'; o.drawImage(this.mc, 0, 0);
    o.globalCompositeOperation = 'source-over';
    c.globalAlpha = 0.85; c.drawImage(this.oc, x0 - 1, y0 - 1); c.globalAlpha = 1;
  },
  hud(c) {
    c.font = '8px monospace';
    if (this.label) { c.fillStyle = '#d8cfb4'; c.fillText(this.label, 6, 12); c.fillStyle = '#8a8090'; if (this.sub) c.fillText(this.sub, 6, 22); }
    if (!this.manual && Touch.on) {
      c.fillStyle = '#3a0a0c'; c.fillRect(6, 6, 80, 4); c.fillStyle = '#a3302a'; c.fillRect(6, 6, 80 * Math.max(0, this.player.hp) / 100, 4);
      c.fillStyle = '#d8cfb4'; c.fillText(this.player.weapon.toUpperCase(), 92, 11);
      this.hudCooldown(c);
    } else if (!this.manual) {
      c.fillStyle = '#6a6272';
      c.fillStyle = '#3a0a0c'; c.fillRect(6, 6, 80, 4); c.fillStyle = '#a3302a'; c.fillRect(6, 6, 80 * Math.max(0, this.player.hp) / 100, 4);
      c.fillStyle = '#d8cfb4'; c.fillText(this.player.weapon.toUpperCase(), 92, 11);
      this.hudCooldown(c);
    }
    if (this.dl) this.dl.hud(this, c);
    if (!this.manual || this.showItems) Items.hud(this, c);
    const boss = this.enemies.find(e => e.boss && !e.dead);
    if (boss) {                             // the boss's health: its name, three stages marked off, the bar hotter each stage
      const w = 260, x0 = Math.round(W / 2 - w / 2), y0 = 18, f = Math.max(0, boss.hp) / boss.maxHp, st = boss.stage || 1;
      c.fillStyle = '#0a0608'; c.fillRect(x0 - 1, y0 - 1, w + 2, 8); c.fillStyle = '#24101a'; c.fillRect(x0, y0, w, 6);
      c.fillStyle = st === 1 ? '#8a1c1c' : st === 2 ? '#b8401c' : '#e07020'; c.fillRect(x0, y0, Math.round(w * f), 6);
      c.fillStyle = 'rgba(255,220,190,0.35)'; c.fillRect(x0, y0, Math.round(w * f), 1);
      c.fillStyle = '#0a0608'; for (const k of [0.33, 0.66]) c.fillRect(x0 + Math.round(w * k), y0 - 1, 1, 8);
      if (boss.state === 'shift' && this.frame % 6 < 3) { c.fillStyle = '#ffe0b0'; c.fillRect(x0, y0, Math.round(w * f), 6); }
      c.fillStyle = '#d8cfb4'; c.textAlign = 'center'; c.fillText((boss.name || 'BOSS') + '   ' + ['I', 'II', 'III'][st - 1], W / 2, y0 - 4); c.textAlign = 'left';
    }
    if (this.debug) {
      const keys = Object.keys(TUNE);
      c.fillStyle = 'rgba(8,6,10,0.85)'; c.fillRect(W - 150, 4, 146, keys.length * 9 + 14);
      c.fillStyle = '#a0a0a0'; c.fillText('[ ] select   - = adjust', W - 146, 12);
      keys.forEach((k, i) => { c.fillStyle = i === this.sel ? '#ffd28a' : '#8a8090'; c.fillText(k + ': ' + (+TUNE[k].toFixed(3)), W - 146, 22 + i * 9); });
    }
  },
  // the strike meter in the corner, under the health bar
  hudCooldown(c) {
    const cd = this.player.cooldown();
    c.fillStyle = '#1a1216'; c.fillRect(6, 12, 80, 2);
    c.fillStyle = cd.charge ? '#ffd28a' : cd.f < 1 ? '#8a8070' : '#e9dfc4'; c.fillRect(6, 12, Math.round(80 * cd.f), 2);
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
      this.render(acc / DT); requestAnimationFrame(f);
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
    this.lab = true; this.run = null;
    T.call(this, { S, press, aimAt, goTo, at });
  },
};

// What happens in the dungeon: the key in the side room, the iron gate it opens, the stairway that comes down, the traps and
// the chasm (the pieces themselves are in src/traps.js).
const DunLogic = {
  // d: { key, door, collapse (each may be missing on a generated floor), spikes: [], jets: [], crushers: [], ports: [], crumbles: [], shrines: [] }
  init(G, d) {
    this.s = { key: d.key ? Object.assign({ taken: false }, d.key) : { taken: true, none: true, x: -1e5, y: -1e5 },
      door: d.door ? Object.assign({ open: 0, unlocked: false, t: 0, ang: 0 }, d.door) : { open: 1, unlocked: true, none: true, t: 9, ang: 0, x: -1e5, y: -1e5 },
      col: d.collapse ? Object.assign({ t: -1, done: false }, d.collapse) : { t: -1, done: true, none: true, x0: -1e5, x1: -1e5, y: -1e5 }, hint: 0 };
    const D = this.s.door, A = G.arena; if (!D.none) A.blockRect(D.x, D.y - 48, D.x + 64, D.y, 3); this.falling = false;
    this.fields = (d.spikes || []).map(o => new SpikeField(G, o)); this.jets = (d.jets || []).map(o => new FlameRow(G, o)); this.crushers = (d.crushers || []).map(o => new Crusher(G, o));
    for (const h of this.fields.concat(this.jets, this.crushers)) G.hazards.push(h);
    this.keyInit(G);
    Pits.init(G); Ruins.init(G); if (!(G.arena.dun && G.arena.dun.floor)) { Furnish.list = []; G.arena.water = null; } Water.init(G); if (!this.s.col.none) Rockfall.init(G, this.s.col); Ports.init(G, d.ports); Crumble.init(G, d.crumbles); Shrines.init(G, d.shrines);
    // blood doesn't lie on nothing: what lands over the chasm is gone
    if (A.pitM) { const M = A.mask, PM = A.pitM; Blood.floor.canHold = i => !M[i] && !PM[i]; }
  },
  update(G, dt) {
    const S = this.s, P = G.player, K = S.key, D = S.door, C = S.col;
    this.keyUpdate(G, dt);
    // the bridge: halfway over, the rear guard comes up over the near edge behind him
    if (Gen.floor) for (const q of Gen.floor.rooms) if (q.kind === 'bridge' && !q.sprung && P.alive && P.x > q.x0 && P.x < q.x1 && P.y < (q.ledges.yN + q.ledges.yS) / 2 && P.y > q.ledges.yN) {
      q.sprung = true; let n = 0;
      for (const e of q.enemies) if (e.rear && e.hidden && !e.dead) {
        e.hidden = false; e.asleep = false; e.dummy = false; e.pace = null; e.cd = rr(0.6, 1.2); e.face = -Math.PI / 2; G.enemies.push(e); n++;
        FX.puff(e.x, e.y, 6, 22, -Math.PI / 2, '#4a4650'); for (let k = 0; k < 4; k++) FX.dust.push({ x: e.x + rr(-6, 6), y: e.y + 2, z: rr(0, 6), vx: rr(-10, 10), vy: rr(0, 10), vz: rr(-30, -6), r: rr(1, 2), life: 0.6, max: 0.6, col: '#6e6874' });
      }
      if (n) { Audio2.play('growl', 1); G.navs = {}; }
    }
    if (!K.taken && !K.hid && !K.fly && P.alive && Math.hypot(P.x - K.x, P.y - K.y) < 16) { K.taken = true; Audio2.play('pickup'); FX.ring(K.x, K.y - 8, 2, 16, 0.3, '#ffe08a'); Light.flash(K.x, K.y - 8, 40, '255,220,140', 0.3); }
    if (!D.none) {
      const near = Math.abs(P.x - (D.x + 32)) < 44 && P.y > D.y - 6 && P.y < D.y + 34;
      S.hint = !D.unlocked && near && !K.taken ? 1 : 0;
      if (!D.unlocked && near && K.taken) { D.unlocked = true; D.t = 0; Audio2.play('pickup', 0.7); }
      Gate.update(G, D, dt);
    }
    // the short stair: it comes down as he makes for it, and stays down
    if (!C.none) {
      const mx = (C.x0 + C.x1) / 2;
      if (!C.done && C.t < 0 && P.alive && Math.abs(P.x - mx) < 70 && P.y < C.y + 104 && P.y > C.y - 64) { C.t = 0; Rockfall.start(G); }     // (far enough out that the stone comes down before he is through)
      Rockfall.update(G, dt);
      if (C.t >= 0 && !C.done) { C.t += dt; if (Rockfall.settled) C.done = true; }
    }
    Ruins.update(G, dt); Water.update(G, dt); Pits.update(G, dt); Ports.update(G, dt); Crumble.update(G, dt); Shrines.update(G, dt);
    // the traps keep time even when a boss or a spell has cleared the hazards list
    for (const h of this.fields.concat(this.jets, this.crushers)) if (!G.hazards.includes(h)) G.hazards.push(h);
  },
  ground(G, c) { Water.ground(G, c); if (!this.s.col.none) Rockfall.ground(G, c); Crumble.ground(G, c); Ruins.ground(G, c); this.keyGround(G, c); },
  items(G, c, list) {
    const S = this.s, K = S.key, D = S.door, P = Pack.dungeon;
    if (!D.none) Gate.items(G, c, list, D);
    Ports.items(G, c, list);
    this.keyItems(G, c, list);
    if (!S.col.none) Rockfall.items(G, c, list); Furnish.items(G, c, list); Water.items(G, c, list); Pits.items(G, c, list); Crumble.items(G, c, list); Shrines.items(G, c, list);
  },
  // ---------------------------------------------------------------- the key, and where it is hidden
  // how (from Gen): 'glow' lying out, bobbing, glinting; 'isle' the same, out on a ruin's side island; 'dark' lying flat in a
  // dark room, only a glint now and then; 'bones' under a heap of bones (stand at it and press E, or strike it: they scatter
  // and it is thrown out); 'urn' in one of a huddle of clay urns (break them: the key spills out of one; scratches on the
  // floor in front of that one, where it was dragged); 'elite' hung at the belt of the strongest in a room before the gate
  // (it glints there; it drops where that one dies); 'alcove' in a room walled up behind a crumbling wall (scratches at the
  // wall's foot). this.hides: where the hiding places are (Gen.audit checks he can get to them)
  keyInit(G) {
    const K = this.s.key, A = G.arena; this.hides = []; K.hid = false; K.fly = null; K.prompt = 0;
    if (K.none) return;
    K.how = K.how || 'glow';
    if (K.how === 'bones') { K.hid = true; K.heap = { x: K.x, y: K.y, searched: false, t: 0 }; this.hides.push({ how: 'bones', x: K.x, y: K.y }); }
    if (K.how === 'urn') {
      K.hid = true;
      for (const u of K.urns) { u.broken = false; u.cells = []; for (let y = u.y - 3; y <= u.y + 1; y++) for (let x = u.x - 4; x <= u.x + 4; x++) { const i = y * A.w + x; if (!A.mask[i]) { A.mask[i] = 2; u.cells.push(i); } } this.hides.push({ how: 'urn', x: u.x, y: u.y }); }
    }
    if (K.how === 'elite') { K.hid = true; K.carrier = Object.assign({ e: null }, K.carrier); }
  },
  // the key thrown out of where it was: it arcs to the floor beside, and can be taken once it lands
  keyOut(G, x, y) {
    const K = this.s.key, A = G.arena; let tx = x + rr(-10, 10), ty = y + 10;
    for (let k = 0; k < 24 && (A.blocked(tx, ty, 5) || A.pitNear(tx, ty, 6)); k++) { tx = x + rr(-18, 18); ty = y + rr(-6, 18); }
    if (A.blocked(tx, ty, 5) || A.pitNear(tx, ty, 6)) { tx = x; ty = y; }
    K.hid = false; K.how = 'glow'; K.fly = { t: 0, x0: x, y0: y, x1: tx, y1: ty }; K.x = tx; K.y = ty;
    Audio2.play('pickup', 0.5); Light.flash(x, y - 10, 36, '255,220,140', 0.25);
  },
  // a blow (Props.hitBy's door): the urns break, the bones scatter
  keyStruck(G, test) {
    const K = this.s.key; if (K.taken || K.none) return 0; let n = 0;
    if (K.how === 'urn') for (const u of K.urns) if (!u.broken && test(u.x, u.y - 4, 5)) { this.breakUrn(G, u); n++; }
    if (K.heap && !K.heap.searched && test(K.heap.x, K.heap.y - 3, 8)) { this.search(G); n++; }
    return n;
  },
  breakUrn(G, u) {
    const A = G.arena; u.broken = true; for (const i of u.cells) if (A.mask[i] === 2) A.mask[i] = 0; u.cells = []; G.navs = {};
    Audio2.play('rock', 0.7); Audio2.play('hit', 0.4); Cam.shake(0.15);
    for (let k = 0; k < 7; k++) FX.dust.push({ x: u.x + rr(-3, 3), y: u.y - rr(1, 3), z: rr(2, 9), vx: rr(-50, 50), vy: rr(-25, 25), vz: rr(30, 90), r: rr(0.8, 1.6), life: 0.55, max: 0.55, col: rnd() < 0.5 ? '#9a5a36' : '#6a3a22' });
    FX.puff(u.x, u.y - 3, 4, 20, null, '#7a6a5e');
    u.shards = [0, 1, 2, 3].map(k => ({ x: u.x + rr(-6, 6), y: u.y + rr(-2, 4), w: 1 + (k % 2) }));
    if (u.key) this.keyOut(G, u.x, u.y - 4);
    else if (typeof Coins !== 'undefined' && Coins.drop && rnd() < 0.35) Coins.drop(u.x, u.y - 4, 1 + Math.floor(rnd() * 2), { z: 6 });
  },
  search(G) {
    const K = this.s.key, h = K.heap; if (!h || h.searched) return;
    h.searched = true; h.t = 0; Audio2.play('pickup', 0.4); Audio2.play('step', 0.6);
    for (let k = 0; k < 8; k++) FX.dust.push({ x: h.x + rr(-6, 6), y: h.y - rr(0, 4), z: rr(0, 6), vx: rr(-40, 40), vy: rr(-14, 14), vz: rr(20, 60), r: rr(0.8, 1.5), life: 0.5, max: 0.5, col: rnd() < 0.6 ? '#d8ceb4' : '#8a8490' });
    this.keyOut(G, h.x, h.y - 3);
  },
  keyUpdate(G, dt) {
    const K = this.s.key, P = G.player, A = G.arena; if (K.none || K.taken) return;
    if (typeof Props !== 'undefined' && Props.hitBy && !Props.hitBy._keys) { const o = Props.hitBy, f = function (G2, test, dir) { return (o.apply(this, arguments) || 0) + DunLogic.keyStruck(G2, test, dir); }; Object.assign(f, o); f._keys = true; Props.hitBy = f; }
    if (K.fly) { K.fly.t += dt; if (K.fly.t > 0.5) K.fly = null; }
    // the heap: stand at it and press E
    if (K.heap && !K.heap.searched) {
      const near = P.alive && Math.hypot(P.x - K.heap.x, P.y - K.heap.y) < 22;
      K.prompt = near ? Math.min(1, K.prompt + dt * 6) : Math.max(0, K.prompt - dt * 6);
      if (near && Input.pressed && Input.pressed.has('KeyE')) this.search(G);
    }
    // the carrier: bound to its body once the floor is peopled; the key rides with it and drops where it falls
    if (K.how === 'elite' && K.carrier) {
      const c = K.carrier;
      if (!c.e) { const F = Gen.floor, q = F && F.rooms[K.room]; c.e = q && q.enemies.find(e => e.home && Math.abs(e.home.x - c.x) < 1 && Math.abs(e.home.y - c.y) < 1) || null; if (c.e) c.e.keyed = true; }
      const e = c.e;
      if (!e) { K.hid = false; K.how = 'glow'; return; }
      if (!e.dead) { K.x = e.x; K.y = e.y; }
      else {
        let x = e.x, y = e.y;
        if (A.pitNear(x, y, 6) || A.blocked(x, y, 6)) { const S = Pits.safe; let best = null, bd = 1e9; for (let k = 0; k < 64; k++) { const a = k * 0.4, d = 8 + k * 2, xx = e.x + Math.cos(a) * d, yy = e.y + Math.sin(a) * d * 0.8; if (!A.pitNear(xx, yy, 8) && !A.blocked(xx, yy, 6) && d < bd) { bd = d; best = [xx, yy]; break; } } if (best) [x, y] = best; else if (S) { x = S.x; y = S.y; } }
        K.carrier = null; this.keyOut(G, x, y - 6);
      }
    }
  },
  // on the floor: the scratches that give a hiding place away (in front of the key's urn; at the foot of the walled-up
  // way to the key's room), and the shards of broken urns
  keyGround(G, c) {
    const K = this.s.key; if (K.none) return;
    const R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    if (K.urns) for (const u of K.urns) {
      if (u.key && !u.broken) for (let k = 0; k < 3; k++) { R('rgba(14,10,20,0.5)', u.x - 5 + k * 4, u.y + 4 + k, 5, 1); R('rgba(190,182,176,0.3)', u.x - 5 + k * 4, u.y + 3 + k, 3, 1); }
      if (u.shards) for (const sh of u.shards) { R('#2a1a10', sh.x - 1, sh.y - 1, sh.w + 2, 3); R('#8a4e2c', sh.x, sh.y, sh.w, 1); }
    }
    if (K.heap && K.heap.searched) for (let k = 0; k < 5; k++) R('#b4a892', K.heap.x - 12 + k * 6, K.heap.y + 3 + (k % 2) * 3, 3, 1);
    if (!K.taken && K.room !== undefined) for (const w of Crumble.list || []) if (w.room === K.room && !w.broken) for (let k = 0; k < 3; k++) { const x = w.hm - w.s * (6 + k * 5); R('rgba(14,10,20,0.45)', x - (w.s > 0 ? 4 : 0), w.y - 10 - k * 9, 4, 1); R('rgba(190,182,176,0.28)', x - (w.s > 0 ? 4 : 0), w.y - 11 - k * 9, 3, 1); }
  },
  keyItems(G, c, list) {
    const K = this.s.key, D = Pack.dungeon; if (K.none || K.taken) return;
    const glint = (x, y, every) => { const ph = (G.time % every) / every; if (ph < 0.08) { const k = ph < 0.04 ? 2 : 1; c.fillStyle = '#fff6d0'; c.fillRect(x, y - k, 1, k * 2 + 1); c.fillRect(x - k, y, k * 2 + 1, 1); } };
    if (K.heap && !K.heap.searched) {
      const h = K.heap, sp = typeof PropArt !== 'undefined' && PropArt.pile ? PropArt.pile(1, '', false) : null;
      list.push([h.y, () => {
        if (sp) c.drawImage(sp.cv, h.x - sp.ax, h.y - sp.ay + 4); else { c.fillStyle = '#b4a892'; c.fillRect(h.x - 8, h.y - 6, 16, 6); }
        glint(h.x + 3, h.y - 6, 3.2);
        if (K.prompt > 0.05) { const y = h.y - 30 - Math.round(K.prompt * 3); c.globalAlpha = K.prompt; c.fillStyle = 'rgba(8,6,12,0.75)'; c.fillRect(h.x - 5, y - 1, 11, 10); c.fillStyle = '#e8dcc0'; c.fillRect(h.x - 4, y, 9, 1); c.fillRect(h.x - 4, y + 7, 9, 1); c.fillRect(h.x - 4, y, 1, 8); c.fillRect(h.x + 4, y, 1, 8); c.fillRect(h.x - 2, y + 2, 4, 1); c.fillRect(h.x - 2, y + 2, 1, 4); c.fillRect(h.x - 2, y + 3, 3, 1); c.fillRect(h.x - 2, y + 5, 4, 1); c.globalAlpha = 1; }
      }]);
    }
    if (K.urns) for (const u of K.urns) if (!u.broken) list.push([u.y, () => { this.drawUrn(c, u); if (u.key) glint(u.x + 2, u.y - 11, 3.7); }]);
    if (K.how === 'elite') { const e = K.carrier && K.carrier.e; if (e && !e.dead && !e.hidden) list.push([e.y + 0.3, () => { const s = Math.sin((e.face || 0)) > 0 ? 1 : -1, x = Math.round(e.x + 6 * s), y = Math.round(e.y - e.z - (e.hitZ || 12) + 2); c.drawImage(D.key, 0, 0, D.key.width, D.key.height, x - 3, y - 4, Math.round(D.key.width / 2), Math.round(D.key.height / 2)); glint(x - 1, y - 3, 2.6); }]); return; }
    if (K.hid) return;
    if (K.fly) { const f = K.fly, t = Math.min(1, f.t / 0.5), x = lerp(f.x0, f.x1, t), y = lerp(f.y0, f.y1, t) - Math.sin(t * Math.PI) * 18; list.push([f.y1, () => { c.fillStyle = 'rgba(8,6,12,0.35)'; c.fillRect(Math.round(lerp(f.x0, f.x1, t)) - 5, Math.round(lerp(f.y0, f.y1, t)), 10, 2); c.drawImage(D.key, Math.round(x) - 7, Math.round(y) - 14); }]); return; }
    if (K.how === 'dark') { list.push([K.y, () => { c.globalAlpha = 0.8; c.drawImage(D.key, K.x - 7, K.y - 11); c.globalAlpha = 1; glint(K.x - 4, K.y - 9, 2.6); }]); return; }
    list.push([K.y, () => { const b = Math.round(Math.sin(G.time * 3) * 2); c.fillStyle = 'rgba(8,6,12,0.35)'; c.fillRect(K.x - 5, K.y, 10, 2); c.drawImage(D.key, K.x - 7, K.y - 14 + b); if (Math.floor(G.time * 2) % 3 === 0) { c.fillStyle = '#fff6d0'; c.fillRect(K.x - 5, K.y - 13 + b, 1, 1); } }]);
  },
  // a clay urn: a round belly, a neck and a lip, a dark band; three shapes
  drawUrn(c, u) {
    const key = 'urn' + u.v;
    if (!this.urnS) this.urnS = {};
    if (!this.urnS[key] && typeof PropArt !== 'undefined') this.urnS[key] = PropArt.draw(11, 14, 5, 13, put => {
      const C = ['#c88a5a', '#a86a40', '#844e2e', '#5e341e'], hw = y => u.v === 1 ? [2, 3, 4, 5, 5, 5, 5, 5, 4, 4, 3, 3, 2][y] : u.v === 2 ? [2, 2, 3, 4, 5, 5, 5, 4, 4, 3, 3, 2, 2][y] : [2, 2, 3, 4, 5, 5, 5, 5, 5, 4, 4, 3, 2][y];
      for (let y = 0; y < 13; y++) { const w = y < 2 ? 3 : hw(y); for (let x = -w; x < w; x++) { let col = x < -w * 0.4 ? C[0] : x < w * 0.3 ? C[1] : C[2]; if (y === 0) col = C[3]; if (y === 1) col = x < 0 ? C[0] : C[2]; if (y === 6 || y === 7) col = x < 0 ? '#6a3a22' : '#4a2616'; if (y === 12) col = C[3]; put(5 + x, y, col); } }
      put(4, 0, '#2a1810'); put(5, 0, '#2a1810'); put(6, 0, '#2a1810');
    });
    const s = this.urnS[key]; if (!s) return;
    c.fillStyle = 'rgba(8,6,12,0.35)'; c.fillRect(u.x - 5, u.y, 11, 2);
    c.drawImage(s.cv, u.x - s.ax, u.y - s.ay);
  },
  hud(G, c) {
    const S = this.s;
    if (S.key.taken && !S.door.unlocked) c.drawImage(Pack.dungeon.key, 180, 4);
    if (S.hint) { c.fillStyle = '#d8cfb4'; c.textAlign = 'center'; c.fillText('LOCKED.  IT NEEDS A KEY.', W / 2, H - 44); c.textAlign = 'left'; }
  },
};

// a compact test arena: 20 x 12 cells, cliffs all round, a few props
const testArena = (extra = {}) => Object.assign({
  cliff: 'dirt', raise: (vx, vy) => vy <= 1 || vx <= 0 || vx >= 20 || vy >= 12,
  trees: [[70, 150, 2], [590, 330, 1]], rocks: [[560, 140, 0]], torches: [[250, 120], [420, 300]], bones: [[120, 330, true]], decor: [[600, 230, 'bush_dead']], flat: 14, tufts: 40,
}, extra);

// Each test: sets up a scene and installs Game.scriptTick(t) to drive inputs.
const TESTS = {
  // 3-hit sword combo on a dummy, then a charged heavy that cuts the second one in half
  combo({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena(), px: 180, py: 220 }); this.label = 'TEST 1  sword combo + charged heavy'; this.sub = 'strike-frame hits, directional spray, pooling, the frame cut in two';
    const a = new Demon(270, 218, { dummy: true, hp: 48 }), b = new Demon(420, 232, { dummy: true, hp: 34 });
    this.enemies.push(a, b);
    this.scriptTick = t => {
      if (t < 0.9) goTo(240, 218); else if (t < 2.9) S.move = { x: 0, y: 0 };
      if (t < 2.9 && !a.dead) aimAt(a.x, a.y - 12);
      at(0.95, 'a1', () => press('attack')); at(1.2, 'a2', () => press('attack')); at(1.45, 'a3', () => press('attack'));
      if (t > 2.9 && t < 4.1) { goTo(392, 234); aimAt(b.x, b.y - 12); }
      if (t > 4.1) { S.move = { x: 0, y: 0 }; aimAt(b.x + 10, b.y - 12); }
      at(4.15, 'h', () => { press('heavy'); S.held.add('heavy'); });
      at(4.85, 'hr', () => S.held.delete('heavy'));
    };
  },
  // decapitation: the head flies, the body stands a beat pumping blood, then drops
  arterial({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena(), px: 260, py: 220, seed: 11 }); this.label = 'TEST 2  decapitation'; this.sub = 'heartbeat arterial spurt riding the toppling body';
    const a = new Demon(300, 220, { dummy: true, hp: 30 }); this.enemies.push(a);
    this.scriptTick = t => {
      aimAt(a.x, a.y - 12);
      at(0.3, 'a1', () => press('attack')); at(0.55, 'a2', () => press('attack'));
      at(0.8, 'a3', () => { press('attack'); a.hp = 1; srand(4); });
      if (t > 1.8 && t < 2.5) S.move = { x: -1, y: 0.2 }; else S.move = { x: 0, y: 0 };
    };
    const die = a.die.bind(a); a.die = (G, A, cut, away) => die(G, Object.assign({}, A, { style: 'decap' }), cut, away);
  },
  // kills against the cliff: spatter sticks to the face at the height it hit, drips crawl down into the pool
  wall({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena({ trees: [], torches: [[120, 200], [520, 200]] }), px: 220, py: 170 }); this.label = 'TEST 3  cliff spatter + drips'; this.sub = 'blood sticks to the cliff face and runs down into the pool at its foot';
    const es = [new Demon(220, 92, { dummy: true, hp: 30 }), new Demon(320, 90, { dummy: true, hp: 30 }), new Demon(420, 94, { dummy: true, hp: 30 })];
    this.enemies.push(...es);
    let next = 0;
    this.scriptTick = t => {
      const tg = es.find(e => !e.dead);
      if (tg) { goTo(tg.x, tg.y + 30, 4); aimAt(tg.x, tg.y - 16); }
      else S.move = { x: 0, y: 0.4 };
      if (tg && Math.hypot(this.player.x - tg.x, this.player.y - (tg.y + 30)) < 8 && t > next) { press('attack'); next = t + 0.22; }
      if (t > 4.2) S.move = { x: 0, y: 0 };
    };
  },
  // wading through a pool: bloody footprints, smears, kicking the remains about
  footprints({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena(), px: 120, py: 240, seed: 3 }); this.label = 'TEST 4  footprints + kicked gibs'; this.sub = 'pick up blood, print it out, scatter the remains';
    for (let k = 0; k < 160; k++) Blood.stamp(300 + rr(-26, 26), 236 + rr(-14, 14), 0, 0, rr(0.6, 1.4));
    const fr = Pack.demon.sheet.frame(0, 0), [hd, body] = Gore.slice(fr, 32, 34, 0.2);
    const dummy = { x: 300, y: 236, r: 7, mass: 1 };
    for (const p of [hd, body]) if (p) { const g = Gore.gib(dummy, p, 32, 60, 0, 0, 0, { ang: rr(-1.5, 1.5), bleed: 0.6 }); g.z = 0; g.rest = true; g.x += rr(-10, 10); }
    for (let k = 0; k < 7; k++) { const g = Gore.chunk(300 + rr(-20, 20), 236 + rr(-8, 8), 0, 0, 0, { bleed: 0.6, ang: rr(0, 6) }); g.z = 0; g.rest = true; }
    const path = [[400, 236], [430, 180], [330, 170], [280, 240], [160, 250]];
    let i = 0;
    this.scriptTick = t => {
      if (t < 0.6) { S.move = { x: 0, y: 0 }; return; }
      if (i < path.length && goTo(path[i][0], path[i][1], 6)) i++;
      if (i >= path.length) S.move = { x: 0, y: 0 };
      at(2.9, 'r', () => { press('roll'); });
    };
  },
  // a real fight: bot-driven knight vs a pack (combos, heavies, rolls)
  carnage({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena(), px: 320, py: 230, seed: 21 }); this.label = 'TEST 5  carnage'; this.sub = 'bot playtest: combo / heavy / roll vs a pack';
    for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; const e = new Demon(320 + Math.cos(a) * 150, 230 + Math.sin(a) * 90, { hp: 34 }); e.cd = 0.6 + k * 0.25; this.enemies.push(e); }
    TESTS.bot.call(this, S, press, aimAt, goTo);
  },
  bot(S, press, aimAt, goTo, o = {}) {
    let next = 0, heavyT = -1;
    this.scriptTick = t => {
      const P = this.player; const es = this.enemies.filter(e => !e.dead && !e.untargetable);
      if (!es.length) { S.move = { x: 0, y: 0 }; return; }
      es.sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y));
      const e = es[0], d = Math.hypot(e.x - P.x, e.y - P.y) - e.r;
      aimAt(e.x, e.y - 10);
      const threat = this.enemies.find(o => ((o.state === 'attack' && o.t > 0.15 && o.t < 0.4) || (o instanceof Bloater && o.state === 'swell')) && Math.hypot(o.x - P.x, o.y - P.y) < 46);
      if (threat && P.state !== 'roll') { const a = Math.atan2(P.y - threat.y, P.x - threat.x) + 0.5; S.move = { x: Math.cos(a), y: Math.sin(a) }; press('roll'); return; }
      const want = o.range || 22;
      if (d > want) goTo(e.x, e.y); else S.move = { x: 0, y: 0 };
      if (heavyT > 0 && t - heavyT > 0.6) { S.held.delete('heavy'); heavyT = -1; }
      if (d < want + 10 && t > next) {
        if (es.length >= 3 && rnd() < 0.18 && heavyT < 0) { press('heavy'); S.held.add('heavy'); heavyT = t; next = t + 1.2; }
        else { press('attack'); next = t + 0.2; }
      }
    };
  },
  // time-lapse of a stain drying (dryTime shortened for the demo)
  drying({ S, press, aimAt, at }) {
    this.setup({ arena: testArena(), px: 260, py: 220, seed: 5 }); this.label = 'TEST 6  flow + drying (time-lapse)'; this.sub = 'fresh gloss -> tacky -> dried crust';
    TUNE.dryTime = 6;
    const a = new Demon(296, 218, { dummy: true, hp: 20 }); this.enemies.push(a);
    this.scriptTick = t => {
      aimAt(a.x, a.y - 12); at(0.3, 'a', () => press('attack')); at(0.55, 'b', () => press('attack')); at(0.8, 'c', () => press('attack'));
      if (t > 1.6 && t < 2.5) S.move = { x: -1, y: 0 }; else S.move = { x: 0, y: 0 };
      at(3.2, 'stop', () => { for (const g of Blood.gibs) g.bleed = 0; Blood.spurts.length = 0; });
    };
  },
  // pure movement: runs, snap turns, rolls in all directions
  movement({ S, press, at }) {
    this.setup({ arena: testArena(), px: 160, py: 220 }); this.label = 'TEST 7  movement'; this.sub = 'accel, skid turns, 8-way run cycle, roll + afterimages';
    const seq = [[0, 1, 0], [0.7, -1, 0], [1.2, 0, -1], [1.6, 0.7, 0.7], [2.3, 1, 0], [3.2, -1, 0.3], [4.0, 0, 1], [4.6, 0, 0]];
    this.scriptTick = t => {
      for (const [t0, x, y] of seq) if (t >= t0) S.move = { x, y };
      at(2.5, 'r1', () => press('roll')); at(2.95, 'r2', () => press('roll')); at(3.5, 'r3', () => press('roll')); at(4.2, 'r4', () => press('roll'));
      S.aim = null;
    };
  },
  // the other three weapons: flail crush, halberd split top-to-bottom, javelin impale
  weapons({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena(), px: 120, py: 230, weapon: 'flail' }); this.label = 'TEST 8  flail / halberd / javelin'; this.sub = 'crushed, split in two, pinned back';
    const a = new Demon(160, 230, { dummy: true, hp: 20 }), b = new Demon(330, 230, { dummy: true, hp: 18 }), c = new Demon(500, 244, { dummy: true, hp: 18 });
    this.enemies.push(a, b, c);
    this.scriptTick = t => {
      if (t < 1.5) { aimAt(a.x, a.y - 10); at(0.2, 'f', () => press('attack')); S.move = { x: 0, y: 0 }; }
      else if (t < 4.3) { at(1.5, 'w2', () => { Input.weapon = 'halberd'; }); if (t < 3.2) goTo(294, 230); else S.move = { x: 0, y: 0 }; aimAt(b.x, b.y - 10); at(3.25, 'h', () => press('attack')); }
      else { at(4.3, 'w3', () => { Input.weapon = 'spear'; }); S.move = { x: 0, y: 0 }; aimAt(c.x, c.y - 10); at(4.45, 's', () => press('attack')); }
    };
  },
  // bloaters: one swells and pops, setting off the next in a chain
  bloater({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena(), px: 200, py: 230, seed: 8 }); this.label = 'TEST 9  bloater chain'; this.sub = 'swell, fuse, pop: the blast sets off its neighbour';
    const b1 = new Bloater(236, 230), b2 = new Bloater(268, 208), d = new Demon(250, 256, { dummy: true, hp: 30 });
    this.enemies.push(b1, b2, d);
    b2.dummy = true;
    let lit = -1;
    this.scriptTick = t => {
      if (lit < 0 && b1.state === 'swell') lit = t;
      S.move = lit >= 0 && t - lit > 0.15 && t - lit < 0.9 ? { x: -1, y: 0.15 } : { x: 0, y: 0 };
      aimAt(b1.x, b1.y);
    };
  },
  // javelin: aiming dots, a headshot (one shot), a body hit (it takes two), and a throw at the horns that goes through to the head
  spear({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena({ torches: [[250, 130], [520, 330]] }), px: 150, py: 230, weapon: 'spear', seed: 12 }); this.label = 'TEST 11  javelin'; this.sub = 'aiming dots; head = one shot (red mark), body = 30, horns let it through';
    const a = new Demon(330, 214, { dummy: true }), b = new Demon(370, 262, { dummy: true }), c = new Demon(440, 200, { dummy: true });
    this.enemies.push(a, b, c);
    this.scriptTick = t => {
      S.move = { x: 0, y: 0 };
      const head = e => e.headPoint() || { x: e.x, y: e.y - 24 };
      const horn = e => { const S = e.P.sheet, m = S.parts(e.col, e.row); for (let i = 0; i < m.length; i++) if (m[i] === 3) return { x: e.x + i % S.fw - S.ax, y: e.y + ((i / S.fw) | 0) - S.ay }; return head(e); };
      if (t < 1.4) { const h = head(a); aimAt(h.x, h.y); at(0.9, 't1', () => press('attack')); }
      else if (t < 4.2) { aimAt(b.x, b.y - 6); at(1.9, 't2', () => press('attack')); at(3.4, 't3', () => press('attack')); }
      else { const h = horn(c); aimAt(h.x, h.y); at(4.4, 't4', () => press('attack')); }
    };
  },
  // demon claw attacks from four sides: the eye flare and talon glint (the tell), the pounce, the rake; three land,
  // then the knight rolls away at the tell of the last and its talons gouge the ground
  claws({ S, press, aimAt, goTo, at }) {
    this.setup({ arena: testArena({ trees: [], torches: [[250, 130], [430, 300]] }), px: 320, py: 205, seed: 23 }); this.label = 'TEST 14  demon attacks'; this.sub = 'eye flare + talon glint, pounce, three-talon rake; a roll at the tell makes it gouge the ground';
    const mk = (x, y, at) => { const e = new Demon(x, y, { hp: 999, dummy: true }); e.go = at; e.face = Math.atan2(205 - y, 320 - x); this.enemies.push(e); return e; };
    const a = mk(320, 160, 0.1), b = mk(374, 210, 1.5), c = mk(318, 252, 2.9), d = mk(190, 300, 4.6);
    this.scriptTick = t => {
      S.move = { x: 0, y: 0 }; aimAt(320, 260);
      if (t > 3.6 && t < 4.6) { goTo(236, 302); aimAt(190, 300); }                     // out onto open ground for the last one
      for (const e of this.enemies) { if (e.dummy && t >= e.go && !e.hitDone) { e.dummy = false; e.cd = 0; } if (e.hitDone && e.state === 'chase') { e.cd = 99; e.dummy = true; } }   // one attack each, in turn
      if (d.state === 'attack' && d.attackPhase() > 1.4 && !this.rolled) { this.rolled = true; S.move = { x: 1, y: 0.25 }; press('roll'); }
      if (this.rolled && t < (this.rollT = this.rollT || t) + 0.3) S.move = { x: 1, y: 0.25 };
    };
    this.rolled = false; this.rollT = 0;
  },
  // the dungeon, walked end to end: the key from the side room, the long hall, the trap room (waiting out the spikes and the
  // fire), the short stair that comes down in his face, the long way round over the chasm, the gate, the round room, the boss
  // chamber
  dungeon({ S, press, aimAt, goTo, at }) {
    this.enterDungeon(); this.player.invuln = true;
    this.label = 'TEST 15  dungeon'; this.sub = 'the key, the long hall, the trap room, the collapse, the chasm, the iron gate, the boss chamber';
    const L = this.dungeonArena().logic, F = L.spikes[0], J = L.jets[0], yS = F.y0 + F.rows * 32 + 14, yM = F.y0 - 22, yN = J.y - 40;
    const path = [[480, 2700], [480, 2510], [300, 2520], [150, 2524], [300, 2520], [480, 2510], [480, 2310], [480, yS + 6],
      ['spikes'], [476, yM], ['fire'], [476, yN], [480, 1640], [480, 1570], [480, 1552], ['fall'], [520, 1596]].concat(L.walk.cross, [[480, 1262], ['gate'], [480, 1170], [480, 990], [480, 860], [480, 700], [480, 520]]);
    let k = 0;
    this.scriptTick = t => {
      const P = this.player, p = path[k]; aimAt(P.x + 40, P.y - 20); S.move = { x: 0, y: 0 };
      if (!p) return;
      if (p[0] === 'spikes') { const c = this.dl.fields[0].clearFor(P.x - 9, P.x + 9); if (c > 1.5 && c < 2.6) k++; }
      else if (p[0] === 'fire') { if (this.dl.jets[0].clearFor(P.x - 12, P.x + 12) > 1.0) k++; }
      else if (p[0] === 'fire2') { if (this.dl.jets[1].clearFor(640, 672) > 1.0) k++; }
      else if (p[0] === 'fall') { if (this.dl.s.col.done) k++; }
      else if (p[0] === 'gate') { if (this.dl.s.door.open >= 1) k++; }
      else if (goTo(p[0], p[1], 5)) k++;
      this.reached = k;
    };
  },
  // combos and the parry: light, light, heavy (the cleave) in a ring of dummies; a roll into a thrust; then a live demon's
  // wind-up cut into (the clash), and the next blow kills it outright
  combos({ S, press, aimAt, goTo, at }) {
    this.enterDungeon({ px: 420, py: 440 }); this.label = 'TEST 19  combos + parry'; this.sub = 'light, light, heavy = cleave;  roll, attack = thrust;  cut the wind-up = parry, then a killing blow';
    for (const [x, y] of [[452, 432], [400, 420], [418, 470], [446, 462]]) this.enemies.push(new Demon(x, y, { dummy: true, hp: 70 }));
    const far = new Demon(532, 440, { dummy: true, hp: 70 }); this.enemies.push(far); let live = null, pt = -1;
    this.scriptTick = t => {
      S.move = { x: 0, y: 0 }; aimAt(460, 436);
      at(0.8, 'a1', () => press('attack')); at(1.15, 'a2', () => press('attack')); at(1.5, 'a3', () => press('heavy'));
      this.far = far;
      if (t > 3.2 && t < 5) { aimAt(far.x, far.y - 10); S.move = t < 3.6 ? { x: 1, y: 0 } : { x: 0, y: 0 }; at(3.3, 'r', () => press('roll')); at(3.62, 'ra', () => press('attack')); }
      at(5.2, 'sp', () => { live = new Demon(this.player.x + 70, this.player.y, { hp: 80 }); live.cd = 0; this.enemies.push(live); });
      if (live && !live.dead) { aimAt(live.x, live.y - 12); if (live.state === 'attack' && live.t > 0.02 && pt < 0) { pt = t; press('attack'); } if (pt > 0 && t > pt + 0.75) at(t, 'k', () => press('attack')); }
      if (live && live.parryUntil) this.parried = true;
    };
  },
  // the inventory: the strength draught, the healing draught, then the Book of the Beam swept across three demons
  items({ S, press, aimAt, goTo, at }) {
    this.enterDungeon({ px: 420, py: 440 }); this.showItems = true; this.player.hp = 55;
    this.label = 'TEST 18  inventory'; this.sub = '6 strength, 5 heal, 7 takes the book out (aim motes), hold attack to fire';
    for (const [x, y] of [[560, 400], [570, 450], [550, 500]]) this.enemies.push(new Demon(x, y, { dummy: true, hp: 60 }));
    const key = (c, on) => { if (on) { Input.keys.add(c); Input.pressed.add(c); } else Input.keys.delete(c); };
    this.scriptTick = t => {
      S.move = { x: 0, y: 0 }; aimAt(560, 400 + Math.max(0, t - 10.3) * 45);
      if (t > 13 && t < 17.4) { const a = (t - 13) * 1.5; aimAt(this.player.x + Math.cos(a) * 120, this.player.y + Math.sin(a) * 120); }   // then the book swung right round
      at(1, 's', () => key('Digit6', true)); at(1.2, 's2', () => key('Digit6', false));
      at(8, 'h', () => key('Digit5', true)); at(8.2, 'h2', () => key('Digit5', false));
      at(9.0, 'b', () => key('Digit7', true)); at(9.1, 'b1', () => key('Digit7', false));                 // the book comes out: aim motes
      at(10.3, 'f', () => S.held.add('attack')); at(13, 'f2', () => S.held.delete('attack'));               // hold attack: the beam
      at(13.2, 'c', () => { Items.beam = 1; S.held.add('attack'); }); at(15, 'c1', () => { Items.beam = 1; }); at(17.4, 'c2', () => S.held.delete('attack'));
      at(17.6, 'd', () => key('Digit7', true)); at(17.7, 'd1', () => key('Digit7', false)); at(17.9, 'w', () => key('Digit8', true)); at(18, 'w1', () => key('Digit8', false));
    };
  },
  // the blood slide: a pool is spilled, the knight rolls into it and slides through, bowling a demon over
  slide({ S, press, aimAt, goTo, at }) {
    this.enterDungeon({ px: 380, py: 420 });
    this.label = 'TEST 17  blood slide'; this.sub = 'a roll that lands in wet blood becomes a slide: speed kept, a red wake, demons bowled over';
    for (let x = 430; x < 640; x += 5) { Blood.spray(x, 420 + Math.sin(x * 0.05) * 6, 6, 0, 3, 5, 40); Blood.splat(x, 420 + Math.sin(x * 0.05) * 6, 3); }
    const e = new Demon(600, 422, { dummy: true, hp: 60 }); this.enemies.push(e);
    this.scriptTick = t => {
      aimAt(700, 420); S.move = t > 1.2 && t < 3.2 ? { x: 1, y: 0 } : { x: 0, y: 0 };
      at(1.5, 'r', () => press('roll'));
      if (this.player.sliding) this.slid = true;
    };
  },
  // the ram in the boss chamber, through its three stages (the knight can't be hurt here, so the fight runs its course)
  bossfight({ S, press, aimAt, goTo, at }) {
    this.enterDungeon({ px: 480, py: 520 });
    this.label = 'TEST 16  boss stages'; this.sub = 'smash; stage II adds the charge and chained smashes; stage III shockwaves';
    this.player.invuln = true; this.enemies.push(new Ram(480, 380, { hp: 330 }));
    TESTS.bot.call(this, S, press, aimAt, goTo, { range: 30 });
  },
  // javelins stuck in the ground after throws in all eight directions
  jstuck({ S, press, aimAt, at }) {
    this.setup({ arena: testArena({ trees: [], torches: [[150, 120]] }), px: 320, py: 200, weapon: 'spear', seed: 5 }); this.label = 'TEST 13  stuck javelins'; this.sub = 'point buried, shaft slanting back, in every direction';
    const dirs = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
    this.scriptTick = t => {
      S.move = { x: 0, y: 0 };
      const i = Math.floor(t / 0.75);
      if (i < 8) { const [dx, dy] = dirs[i], d = Math.hypot(dx, dy); aimAt(320 + dx / d * 95, 200 + dy / d * 70); at(i * 0.75 + 0.1, 'j' + i, () => press('attack')); }
    };
  },
  // pathing: the knight waits behind the outcrop and a rock; demons spawned on the far side find their way round
  pathing({ S, press, aimAt, goTo, at }) {
    const cols = 26, rows = 17;
    this.setup({ cols, rows, arena: Object.assign(this.sandboxArena(cols, rows), { rocks: [[256, 140, 0], [330, 300, 3]] }), px: 256, py: 160, seed: 41 });
    this.label = 'TEST 12  pathing'; this.sub = 'demons route round the outcrop and rocks to reach the knight';
    for (const [x, y] of [[250, 330], [290, 340], [210, 350], [330, 360]]) { const e = new Demon(x, y, { hp: 999 }); e.cd = 99; this.enemies.push(e); }
    this.scriptTick = t => { S.move = { x: 0, y: 0 }; aimAt(256, 300); };
  },
  // the two bosses
  bosses({ S, press, aimAt, goTo, at }) {
    this.setup({ cols: 24, rows: 14, arena: testArena({ raise: (vx, vy) => vy <= 1 || vx <= 0 || vx >= 24 || vy >= 14, trees: [], torches: [[150, 160], [620, 160]] }), px: 380, py: 330, seed: 31 });
    this.label = 'TEST 10  bosses'; this.sub = 'ram smash + roar, monolith lash + sludge spit';
    const r = new Ram(250, 250, { hp: 120 }), m = new MonolithBoss(560, 220, { hp: 140 });
    this.enemies.push(r, m);
    TESTS.bot.call(this, S, press, aimAt, goTo, { range: 26 });
  },
};
// the key, hidden each way in turn (a floor found for each, with no crusher on it: the walker is slow past one): the walker goes for it - searches the heap, breaks the urns,
// strikes down the walled-up way, cuts down its carrier, leaps out to the ruin's side island - and takes it
TESTS.keys = function (args) {
  const modes = ['bones', 'urn', 'dark', 'alcove', 'elite', 'isle'], find = how => { for (const d of [3, 4, 5]) for (let k = 0; k < 120; k++) { const s = 'key-' + how + '-' + k, b = Gen.build(d, s); if (!Gen.check(b) && b.logic.key.how === how && !b.floor.rooms.some(q => q.kind === 'crusher')) return [d, s]; } return null; };
  let i = -1, walk = null, T0 = 0; this.keyLog = [];
  const next = t => {
    i++; const f = find(modes[i]); if (!f) { this.keyLog.push(modes[i] + ': no floor'); return; }
    this.level = null; this.enterFloor(f[0], f[1]); this.player.invuln = true; T0 = t;
    this.label = 'TEST  keys  ' + modes[i]; this.sub = 'the key under bones, in an urn, in the dark, walled up, carried, out on an island';
    walk = Gen.walker(this, args); this.keyLog.push({ how: modes[i], seed: f[1], depth: f[0], taken: false });
  };
  next(0);
  this.scriptTick = t => {
    const cur = this.keyLog[this.keyLog.length - 1], K = this.dl.s.key;
    if (K.taken && cur && !cur.taken) { cur.taken = true; cur.t = +(t - T0).toFixed(1); }
    if ((K.taken && t - T0 > cur.t + 1) || t - T0 > 40) { if (i < modes.length - 1) next(t); else { args.S.move = { x: 0, y: 0 }; return; } }
    walk(t);
  };
};
