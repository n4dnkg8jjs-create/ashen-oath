// FEEL — the endless dungeon: floors generated from a seed, room by room. (The contract other files build on; see BRIEF2.)
'use strict';

const Gen = {
  // Other files push functions onto these. All are optional.
  //   build(arena, floor, rng)      after the floor's Arena exists, before the knight is placed: add hazards, lights, colliders
  //   paint(arena, floor, L)        at the end of paintDungeon: static decoration into the baked layers (L.ground, L.face, L.top contexts, world px)
  //   spawn(room, rng, list)        adjust the list of { make, x, y } a room will be stocked with
  //   enter(room) / clear(room)     the knight walks into a room for the first time / its last enemy dies
  hooks: { build: [], paint: [], spawn: [], enter: [], clear: [] },
  // what can be standing in a room: { name, min: first depth it appears, w(depth) -> weight, cost: budget it uses, make(x, y, depth) -> Enemy }
  bestiary: [],
  // what waits in the boss chamber, in turn, floor 4, 8, 12 ...: { name, make(x, y, depth) -> Enemy }
  bosses: [],
  floor: null,                                  // the floor being played: { depth, seed, rooms, start: {x, y}, exit: {x, y} }
  // a small seeded generator: r() in [0,1), r.int(a, b) inclusive, r.pick(array), r.chance(p), r.range(a, b)
  rng(seed) {
    let s = 0; for (const ch of String(seed)) s = (Math.imul(s, 31) + ch.charCodeAt(0)) | 0; s = s || 0x9e3779b9;
    const r = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    r.int = (a, b) => a + Math.floor(r() * (b - a + 1)); r.range = (a, b) => a + r() * (b - a); r.pick = a => a[Math.floor(r() * a.length)]; r.chance = p => r() < p;
    return r;
  },
  roomAt(x, y) { const F = this.floor; if (!F) return null; for (const R of F.rooms) if (x >= R.x0 && x < R.x1 && y >= R.y0 && y < R.y1) return R; return null; },
};

// ------------------------------------------------------------------ THE GENERATOR
// A floor is a spine of rooms climbing north from the entry to the exit (or, every fourth floor, the boss chamber), each
// joined to the next by a stair or a doorway, with dead-end side rooms (the key's room, a vault) hung off it by passages
// running east or west. Every room is a template stamped at its place with its sizes and details drawn from the seed.
// The same seed and depth always give the same floor.
//
// Room kinds:  entry  pillars  hall  traps  fork (+ its landing and the chasm wing: the short stair comes down, the long way is
// over the drop)  chasm  key  gate  round  dark  garden  crusher (blocks slamming across a hall)  ambush (the gates drop
// until the room is cleared)  vault  exit  boss
Object.assign(Gen, {
  X: 480, W: 960,
  // how much a room of the given floor area is stocked with at a depth (the bestiary's costs are spent against it)
  budget(depth, area, kind) {
    const k = { entry: 0, exit: 0.4, key: 0.5, vault: 0.5, hall: 0.6, landing: 0.5, gate: 0.5, fork: 0.7, chasm: 0.6, traps: 0.5, crusher: 0.4, ambush: 1.7, boss: 0 }[kind];
    return (1.6 + depth * 0.75) * clamp(area / 60000, 0.45, 1.5) * (k === undefined ? 1 : k);
  },
  build(depth, seed) {
    const r = this.rng(seed + '/' + depth), X = this.X, boss = depth % 4 === 0;
    const rects = [], circs = [], pill = [], rooms = [], stairs = [], pits = [], sky = [], pil = [], mats = [], occ = [], arches = [];
    const L = { key: null, door: null, collapse: null, spikes: [], jets: [], crushers: [], ports: [], exit: null };
    const open = (x0, y0, x1, y1) => rects.push([x0, y0, x1, y1]);
    const room = (kind, x0, y0, x1, y1, o = {}) => {
      const q = Object.assign({ id: rooms.length, kind, x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + 48 + y1) / 2, depth, theme: { dark: false, growth: 0, rot: 0 },
        wallN: [], wallW: [], wallE: [], corners: [], free: [], doors: [], enemies: [], entered: false, cleared: false, avoid: [], next: [], spawns: [] }, o);
      rooms.push(q); occ.push([x0, y0, x1, y1]); return q;
    };
    // a rectangular room, its foot on yb. The way through the floor runs straight up x = X, but the rooms don't all sit square on
    // it: each is set off to one side or the other (in 16 px steps) as far as its own features let the doorways fall clear of them
    const SHIFT = { entry: 48, pillars: 24, hall: 999, traps: 64, dark: 48, garden: 64, crusher: 999, ambush: 24, gate: 64, chasm: 96, exit: 48 };
    const rectRoom = (kind, w, h, yb, o) => {
      const m = Math.min(SHIFT[kind] || 0, w / 2 - 48); let off = m >= 16 ? 16 * r.int(-Math.floor(m / 16), Math.floor(m / 16)) : 0;
      const near = x0 => rooms.some(q => x0 - 32 < q.x1 && x0 + w + 32 > q.x0 && yb - h - 32 < q.y1 && yb + 32 > q.y0 && !(q.x0 <= X - 32 && q.x1 >= X + 32 && q.y0 >= yb));   // (not the room below it)
      if (off && near(X + off - w / 2)) off = 0;
      const x0 = X + off - w / 2; open(x0, yb - h, x0 + w, yb); return room(kind, x0, yb - h, x0 + w, yb, o);
    };
    const link = (a, b) => { a.next.push(b); b.next.push(a); };

    // ---------- the plan: which rooms, bottom to top ----------
    const pool = [['pillars', 1, 3], ['hall', 1, 2], ['traps', 1, 2.2], ['round', 1, 2], ['chasm', 2, 1.6], ['dark', 2, 1.4 + depth * 0.12], ['garden', 2, 1.3], ['crusher', 2, 1.5], ['ambush', 3, 1.3 + depth * 0.1]];
    const once = new Set(['garden', 'crusher', 'ambush', 'chasm', 'round']);
    const nMid = clamp(2 + Math.floor((depth + 1) / 3) + r.int(0, 1), depth === 1 ? 2 : 3, boss ? 4 : 5);
    let mid = depth === 1 ? ['pillars'] : [];                                      // the first floor opens gently
    for (let k = mid.length; k < nMid; k++) {
      const can = pool.filter(p => p[1] <= depth && p[0] !== mid[mid.length - 1] && !(once.has(p[0]) && mid.includes(p[0])) && !(p[0] === 'traps' && mid.filter(m => m === 'traps').length >= 1 + (depth > 5)));
      let t = r() * can.reduce((s, p) => s + p[2], 0), pick = can[0]; for (const p of can) { t -= p[2]; if (t <= 0) { pick = p; break; } }
      mid.push(pick[0]);
    }
    if (depth >= 2 && r.chance(boss ? 0.3 : 0.5)) mid.splice(r.int(0, mid.length), 0, 'fork');
    const gateAt = r.int(Math.min(2, mid.length), mid.length);                      // the gate comes after at least two rooms, the key before it
    mid.splice(gateAt, 0, 'gate');
    const plan = ['entry'].concat(mid, [boss ? 'boss' : 'exit']);

    // ---------- each room's sizes, so the floor's height is known before anything is placed ----------
    const P = plan.map((kind, i) => {
      const p = { kind };
      if (kind === 'entry') { p.w = 288; p.h = r.pick([176, 192, 208]); }
      else if (kind === 'pillars') { p.w = r.pick([352, 384, 384]); p.h = r.pick([256, 288, 320]); p.pat = p.h >= 320 && r.chance(0.5) ? 6 : r.chance(0.2) ? 2 : 4; }
      else if (kind === 'hall') { p.w = r.pick([128, 160, 192]); p.h = r.pick([208, 256, 304]); }
      else if (kind === 'traps') { p.w = 384; p.type = depth < 2 ? r.pick(['spikes', 'both']) : r.pick(['both', 'both', 'spikes', 'jets']); p.h = p.type === 'both' ? 320 : 288; }
      else if (kind === 'round') { p.rad = r.pick([128, 144, 160]); p.h = p.rad * 2; }
      else if (kind === 'chasm') { p.w = 320; p.h = 400; p.s = r.chance(0.5) ? 1 : -1; p.broken = r.chance(0.6); }
      else if (kind === 'dark') { p.w = r.pick([320, 352, 384]); p.h = r.pick([256, 288]); }
      else if (kind === 'garden') { p.w = 352; p.h = 288; }
      else if (kind === 'crusher') { p.w = 192; p.h = r.pick([272, 352]); }
      else if (kind === 'ambush') { p.w = 352; p.h = 256; }
      else if (kind === 'gate') { p.w = 288; p.h = 128; }
      else if (kind === 'fork') { p.h = 416; p.s = r.chance(0.5) ? 1 : -1; p.broken = r.chance(0.7); p.fire = depth >= 3 && r.chance(0.5); }
      else if (kind === 'exit') { p.w = 224; p.h = 160 + 112; }
      else if (kind === 'boss') { p.h = 704 + 96; }
      // the way on from here: a stair or a flat doorway (always a doorway behind the gate; a broad stair up to the boss)
      p.conn = i === plan.length - 1 ? 0 : plan[i + 1] === 'boss' ? 112 : kind === 'gate' ? 64 : kind === 'fork' ? 96 : r.chance(0.6) ? 96 : 64;
      p.stair = p.conn >= 96; p.cw = kind !== 'gate' && plan[i + 1] === 'boss' ? 96 : 64;          // (the gate's doorway is the gate's width)
      return p;
    });
    const total = P.reduce((s, p) => s + p.h + p.conn, 0) + 64 + 48 + 40, Hpx = Math.ceil(total / 32) * 32, rows = Hpx / 32;
    let bossRoom = null;

    // ---------- stamping, from the entry at the bottom upward ----------
    let yb = Hpx - 48 - 64, prev = null, prevP = null, start = null, exit = null, gateRoom = null;
    const spine = [];
    const chasmPit = (x0, x1, py0, py1, land, bridges) => { pits.push({ x0, y0: py0, x1, y1: py1, land, bridges }); };
    for (const p of P) {
      const kind = p.kind; let S = null, N = null, top = yb - p.h;
      if (kind === 'entry') {
        S = N = rectRoom('entry', p.w, p.h, yb); open(X - 32, yb, X + 32, yb + 64); stairs.push({ x: X - 32, y: yb, w: 64, h: 64 });
        start = { x: X, y: yb - 22 }; S.avoid.push([X - 40, yb - 50, X + 40, yb]);
      } else if (kind === 'pillars') {
        S = N = rectRoom('pillars', p.w, p.h, yb); const x0 = S.x0, x1 = S.x1, y0 = S.y0;
        const ys = p.pat === 6 ? [y0 + 64, y0 + 144, yb - 96] : p.pat === 2 ? [y0 + 48 + Math.round((p.h - 48) / 32) * 16 - 16] : [y0 + 64, yb - 96];
        for (const y of ys) for (const x of [x0 + 80, x1 - 112]) pill.push([x, y, x + 32, y + 32]);
      } else if (kind === 'hall') { S = N = rectRoom('hall', p.w, p.h, yb); mats.push([S.x0, S.y0, S.x1, S.y1, 1]); }
      else if (kind === 'traps') {
        S = N = rectRoom('traps', p.w, p.h, yb); const x0 = S.x0, y0 = S.y0, step = Math.max(0.24, 0.31 - depth * 0.006), dir = r.chance(0.5) ? 1 : -1;
        mats.push([x0, y0 + 16, S.x1, yb - 16, 2]);
        if (p.type === 'both') { L.spikes.push({ x0, y0: yb - 144, cols: 12, rows: 3, step, dir }); L.jets.push({ x0: x0 + 16, y: y0 + 128, n: 12, pitch: 32, step: 0.35, dir: -dir }); S.avoid.push([x0, yb - 150, S.x1, yb - 42], [x0, y0 + 108, S.x1, y0 + 148]); }
        else if (p.type === 'spikes') { L.spikes.push({ x0, y0: y0 + 80, cols: 12, rows: 4, step, dir, rowStep: r.pick([0, 0.15, -0.15]) }); S.avoid.push([x0, y0 + 74, S.x1, y0 + 214]); }
        else { L.jets.push({ x0: x0 + 16, y: y0 + 112, n: 12, pitch: 32, step: 0.35, dir }, { x0: x0 + 16, y: yb - 80, n: 12, pitch: 32, step: 0.35, dir: -dir }); S.avoid.push([x0, y0 + 92, S.x1, y0 + 132], [x0, yb - 100, S.x1, yb - 60]); }
      } else if (kind === 'round') {
        circs.push([X, yb - p.rad, p.rad]); S = N = room('round', X - p.rad, yb - p.h, X + p.rad, yb, { circ: p.rad }); S.cy = yb - p.rad + 16;
      } else if (kind === 'dark') {
        S = N = rectRoom('dark', p.w, p.h, yb);
        for (let k = 0, n = r.int(2, 4); k < n; k++) { const x = S.x0 + 48 + r.int(0, (p.w - 128) / 16) * 16, y = S.y0 + 64 + r.int(0, (p.h - 176) / 16) * 16; if (Math.abs(x + 16 - X) > 64 && !pill.some(q => Math.abs(q[0] - x) < 64 && Math.abs(q[1] - y) < 64)) pill.push([x, y, x + 32, y + 32]); }
      } else if (kind === 'garden') { S = N = rectRoom('garden', p.w, p.h, yb); mats.push([S.x0, S.y0, S.x1, S.y1, 2]); }
      else if (kind === 'crusher') {
        S = N = rectRoom('crusher', p.w, p.h, yb); mats.push([S.x0, S.y0, S.x1, S.y1, 1]);
        for (let k = 0, n = p.h > 300 ? 3 : 2; k < n; k++) { const y = yb - 64 - k * 84; L.crushers.push({ x0: S.x0, x1: S.x1, y, w: 76, d: 34, side: (k + (p.s || 0)) % 2, phase: k * 0.9 + r.range(0, 0.3), rest: Math.max(1.0, 1.5 - depth * 0.03) }); S.avoid.push([S.x0, y - 44, S.x1, y + 8]); }
      } else if (kind === 'ambush') {
        S = N = rectRoom('ambush', p.w, p.h, yb); const y = S.y0 + 112;
        for (const x of [S.x0 + 80, S.x1 - 112]) pill.push([x, y, x + 32, y + 32]);
      } else if (kind === 'gate') {
        S = N = gateRoom = rectRoom('gate', p.w, p.h, yb); L.door = { x: X - 32, y: S.y0 + 48 }; S.avoid.push([X - 48, S.y0 + 48, X + 48, S.y0 + 84]);
      } else if (kind === 'chasm') {
        // a drop right across the room: a bridge north to an island, a span across to a second, a bridge on to the far ledge
        S = N = rectRoom('chasm', p.w, p.h, yb); const x0 = S.x0, x1 = S.x1, s = p.s, py0 = yb - 296, py1 = yb - 88, a = S.cx + s * 100, b = S.cx - s * 100;
        mats.push([x0, S.y0, x1, yb, 2]);
        const land = [[a - 28, py0 + 120, a + 28, py0 + 164], [b - 28, py0 + 60, b + 28, py0 + 112]];
        const br = [[a - 12, py0 + 164, a + 12, py1], [Math.min(a, b) + 28, py0 + 122, Math.max(a, b) - 28, py0 + 146], [b - 12, py0, b + 12, py0 + 100]];
        land[1] = [b - 28, py0 + 100, b + 28, py0 + 156];
        if (p.broken) br.push([a - 12, py0, a + 12, py0 + 34], [a - 12, py0 + 34, a + 2, py0 + 39], [a - 12, py0 + 78, a + 12, py0 + 120], [a - 4, py0 + 73, a + 12, py0 + 78]);      // a broken span: a roll clears it
        chasmPit(x0, x1, py0, py1, land, br); S.avoid.push([x0, py0 - 10, x1, py1 + 10]);
      } else if (kind === 'fork') {
        // the fork, the short stair north of it (it comes down), the landing it led to, and the long way round: a wing to one
        // side with the floor dropped out of it, entered from the fork's foot and left by a passage into the landing
        const s = p.s, yN0 = yb - 416, wx0 = s > 0 ? X + 208 : X - 448, wx1 = wx0 + 240, wy0 = yN0 - 48;
        S = rectRoom('fork', 288, 160, yb); open(X - 32, yb - 288, X + 32, yb - 160); stairs.push({ x: X - 32, y: yb - 280, w: 64, h: 120 });
        N = rectRoom('landing', 288, 128, yb - 288);
        L.collapse = { x0: X - 32, x1: X + 32, top: yb - 160, y: yb - 112, y0: yb - 178, y1: yb - 104 }; S.avoid.push([X - 60, yb - 112, X + 60, yb - 70]);
        open(wx0, wy0, wx1, yb); const Wg = room('chasm', wx0, wy0, wx1, yb); mats.push([wx0 + 16, wy0, wx1 - 16, yb, 2]);
        open(Math.min(X + s * 144, wx0 + (s > 0 ? 0 : 240)) - 16, yb - 96, Math.max(X + s * 144, wx0 + (s > 0 ? 0 : 240)) + 16, yb);                  // fork -> wing
        open(Math.min(X + s * 144, wx0 + (s > 0 ? 0 : 240)) - 16, yN0, Math.max(X + s * 144, wx0 + (s > 0 ? 0 : 240)) + 16, yN0 + 96);             // wing -> landing
        const ex = s > 0 ? 'e' : 'w', wn = s > 0 ? 'w' : 'e', dx = X + s * 144, wxd = s > 0 ? wx0 : wx1;
        S.doors.push({ x: dx, y: yb - 24, w: 48, dir: ex }, { x: X, y: S.y0 + 48, w: 64, dir: 'n' }); N.doors.push({ x: dx, y: yN0 + 72, w: 48, dir: ex }, { x: X, y: N.y1, w: 64, dir: 's' });
        Wg.doors.push({ x: wxd, y: yb - 24, w: 48, dir: wn }, { x: wxd, y: yN0 + 72, w: 48, dir: wn });
        link(S, Wg); link(Wg, N); S.short = N;
        // the wing's drop, as in the first dungeon (mirrored for a west wing): two islands, three spans, perhaps a broken fourth
        const py0 = yN0 + 112, py1 = yb - 80, hh = py1 - py0, mx = (a, b) => s > 0 ? [wx0 + a, wx0 + b] : [wx1 - b, wx1 - a], Rr = (a, b, c, d) => { const [u, v] = mx(a, b); return [u, py0 + c, v, py0 + d]; };
        const ia = hh - 96, land = [Rr(160, 216, ia, ia + 40), Rr(24, 80, ia - 8, ia + 48)];
        const br = [Rr(176, 200, ia + 40, hh), Rr(80, 160, ia + 8, ia + 32), Rr(40, 64, 0, ia - 8)];
        if (p.broken) br.push(Rr(176, 200, 0, 36), Rr(176, 190, 36, 41), Rr(176, 200, ia - 46, ia), Rr(184, 200, ia - 51, ia - 46));
        chasmPit(wx0, wx1, py0, py1, land, br); Wg.avoid.push([wx0, py0 - 10, wx1, py1 + 10]);
        if (p.fire) L.jets.push({ x0: X + s * 176, y: yN0 + 61, n: 2, pitch: 0, pitchY: 23, step: 0, dir: 1, period: 3.6 });
        spine.push(S);
      } else if (kind === 'exit') {
        const h = p.h - 112; S = N = rectRoom('exit', p.w, h, yb); const y0 = S.y0;
        open(X - 32, y0 - 112, X + 32, y0 + 8); stairs.push({ x: X - 32, y: y0 - 64, w: 64, h: 64 });
        exit = { x: X, y: y0 - 56 }; arches.push({ x: X, y: y0 - 64 }); S.doors.push({ x: X, y: y0 + 48, w: 64, dir: 'n' }); S.avoid.push([X - 44, y0 + 48, X + 44, y0 + 90]);
        sky.push({ x: X, y: y0 - 40, r: 70, k: 0.9 });
      } else if (kind === 'boss') {
        // the boss chamber: an apse drawn out south, its far wall 280 px tall with a slot of stair climbing through it to the way out
        const t0 = yb - 704; circs.push([X, yb - 384, 320], [X, yb - 320, 320]); open(160, yb - 384, 800, yb - 320);
        S = N = bossRoom = room('boss', 160, t0, 800, yb, { circ: 320 }); S.cy = yb - 250;
        open(X - 32, t0 - 96, X + 32, t0 + 16); stairs.push({ x: X - 32, y: t0 - 48, w: 64, h: 328 });
        for (const dx of [-240, -168, -88, 88, 168, 240]) pil.push([X + dx, yb - 384 - Math.sqrt(320 * 320 - dx * dx), 26]);
        exit = { x: X, y: t0 - 40 }; arches.push({ x: X, y: t0 - 48 }); L.ports.push({ x: X - 32, y: t0 + 284, w: 64, boss: true, shut: true });
        S.doors.push({ x: X, y: t0 + 296, w: 64, dir: 'n' }); S.avoid.push([X - 60, t0 + 280, X + 60, t0 + 340]);
        sky.push({ x: X, y: t0 - 20, r: 70, k: 0.9 });
      }
      p.S = S; p.N = N; if (kind !== 'fork') spine.push(S); if (N !== S) spine.push(N);
      // the way in from the room below
      if (prev) {
        const cw = prevP.cw, y1 = prev.y0, y0c = y1 - prevP.conn;
        open(X - cw / 2, y0c - 16, X + cw / 2, y1 + 16);
        if (prevP.stair) stairs.push({ x: X - cw / 2, y: y0c + (prevP.conn - Math.floor(prevP.conn / 10) * 10), w: cw, h: Math.floor(prevP.conn / 10) * 10 });
        occ.push([X - cw / 2, y0c, X + cw / 2, y1]);
        prev.doors.push({ x: X, y: prev.y0 + 48, w: cw, dir: 'n' }); S.doors.push({ x: X, y: S.y1, w: cw, dir: 's' }); link(prev, S);
        prev.avoid.push([X - cw / 2 - 12, prev.y0 + 48, X + cw / 2 + 12, prev.y0 + 84]); S.avoid.push([X - cw / 2 - 12, S.y1 - 36, X + cw / 2 + 12, S.y1]);
        // an ambush room and the boss chamber shut behind him: a grate across the mouth of the way in
        if (kind === 'ambush' || kind === 'boss') L.ports.push({ x: X - cw / 2, y: S.y1 + 4, w: cw, room: S.id });
        if (prev.kind === 'ambush') L.ports.push({ x: X - cw / 2, y: prev.y0 + 48, w: cw, room: prev.id });
      }
      prev = N; prevP = p; yb = top - p.conn;
    }
    L.exit = Object.assign({ boss }, exit);

    // ---------- side rooms: the key's, before the gate; a vault, anywhere ----------
    const gi = spine.indexOf(gateRoom), hostOK = q => !q.circ && ['entry', 'pillars', 'dark', 'garden', 'hall', 'landing', 'exit', 'fork', 'gate'].includes(q.kind);
    const side = (kind, hosts, w, h) => {
      for (const host of hosts) for (const s of r.chance(0.5) ? [1, -1] : [-1, 1]) {
        const py = host.kind === 'fork' ? host.y1 - 96 * 0 : host.y1 - 16 * r.int(0, Math.max(0, Math.floor((host.y1 - host.y0 - 96 - 48) / 16)));
        if (py - 96 < host.y0 + 0 || h > py - 32) continue;
        const gap = 48, x0 = s > 0 ? host.x1 + gap : host.x0 - gap - w, x1 = x0 + w, y1 = py, y0 = py - h;
        if (x0 < 48 || x1 > 912) continue;
        const px0 = s > 0 ? host.x1 : x1, px1 = s > 0 ? x0 : host.x0;
        if (occ.some(o => o !== occ[host.id] && x0 - 40 < o[2] && x1 + 40 > o[0] && y0 - 40 < o[3] && y1 + 40 > o[1])) continue;
        if (occ.some(o => !(o[0] === host.x0 && o[1] === host.y0) && px0 - 8 < o[2] && px1 + 8 > o[0] && py - 96 - 40 < o[3] && py + 40 > o[1])) continue;
        if (host.avoid.some(a => (s > 0 ? a[2] > host.x1 - 30 : a[0] < host.x0 + 30) && a[1] < py && a[3] > py - 48)) continue;                 // not through a trap or a door
        open(x0, y0, x1, y1); open(px0 - 16, py - 96, px1 + 16, py);
        const q = room(kind, x0, y0, x1, y1); link(host, q);
        host.doors.push({ x: s > 0 ? host.x1 : host.x0, y: py - 24, w: 48, dir: s > 0 ? 'e' : 'w' }); q.doors.push({ x: s > 0 ? x0 : x1, y: py - 24, w: 48, dir: s > 0 ? 'w' : 'e' });
        host.avoid.push(s > 0 ? [host.x1 - 36, py - 60, host.x1, py] : [host.x0, py - 60, host.x0 + 36, py]); q.avoid.push(s > 0 ? [x0, py - 60, x0 + 36, py] : [x1 - 36, py - 60, x1, py]);
        q.theme.growth = host.theme.growth; return q;
      }
      return null;
    };
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const before = spine.slice(0, gi).filter(hostOK), keyHosts = shuffle(before.slice(1)).concat(before.slice(0, 1));
    let keyRoom = side('key', keyHosts, r.pick([112, 128, 144]), r.pick([144, 160]));
    if (!keyRoom) { keyRoom = before[0]; }                                          // (no side would take it: the key lies in the first room)
    const kq = keyRoom; L.key = kq.kind === 'key' ? { x: Math.round(kq.cx), y: Math.round(kq.cy + 6) } : { x: kq.x0 + 40, y: kq.y0 + 86 };
    kq.avoid.push([L.key.x - 20, L.key.y - 20, L.key.x + 20, L.key.y + 20]);
    if (r.chance(0.55 + depth * 0.02)) side('vault', shuffle(spine.filter(q => hostOK(q) && q !== kq)), r.pick([112, 128, 144]), r.pick([128, 144]));
    if (depth >= 4 && r.chance(0.3)) side('vault', shuffle(spine.filter(hostOK)), 128, 128);

    // ---------- the rock: 16 px blocks ----------
    const solid = (x, y) => { for (const q of pill) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) return true; for (const q of rects) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) return false; for (const c of circs) if ((x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]) < c[2] * c[2]) return false; return true; };
    const bw = this.W / 16, bh = Hpx / 16, blk = new Uint8Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) blk[by * bw + bx] = solid(bx * 16 + 8, by * 16 + 8) ? 1 : 0;
    const SB = (bx, by) => bx < 0 || by < 0 || bx >= bw || by >= bh || blk[by * bw + bx] === 1;
    const bt = bossRoom ? bossRoom.y0 : -1e9, wallH = (x, y) => y >= bt - 8 && y < bt + 330 ? 280 : 48;
    // is this pixel floor you can stand on? (open, not under a wall's face, not over a drop)
    const faced = (x, y) => { const bx = (x / 16) | 0, by = (y / 16) | 0, n = y >= bt && y < bt + 620 ? 18 : 3; for (let k = 1; k <= n; k++) if (SB(bx, by - k)) return k <= 3 || wallH(x, (by - k) * 16) > 48; return false; };
    const voidAt = (x, y) => { for (const p of pits) { if (x < p.x0 || x >= p.x1 || y < p.y0 || y >= p.y1) continue; for (const q of p.land) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) return false; for (const q of p.bridges) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) return false; return true; } return false; };
    const floorAt = (x, y) => !SB((x / 16) | 0, (y / 16) | 0) && !faced(x, y) && !voidAt(x, y);
    const clearAt = (x, y, m) => floorAt(x, y) && floorAt(x - m, y) && floorAt(x + m, y) && floorAt(x, y - m) && floorAt(x, y + m) && floorAt(x - m, y - m) && floorAt(x + m, y + m) && floorAt(x - m, y + m) && floorAt(x + m, y - m);

    // ---------- each room's walls, corners and free floor (what props, torches, chests and enemies are placed from) ----------
    for (const q of rooms) {
      const bx0 = q.x0 / 16 | 0, bx1 = Math.ceil(q.x1 / 16), by0 = q.y0 / 16 | 0, by1 = Math.ceil(q.y1 / 16);
      // the far wall: per column, the first open block from the top with rock over it; runs of one height become a stretch
      let run = null; const endN = () => { if (run && run.x1 - run.x0 >= 16) q.wallN.push(run); run = null; };
      for (let bx = bx0; bx < bx1; bx++) {
        let by = by0; while (by < by1 && SB(bx, by)) by++;
        const doorway = by >= by1 || !SB(bx, by - 1) || q.doors.some(d => d.dir === 'n' && Math.abs(bx * 16 + 8 - d.x) < d.w / 2 + 2);
        if (doorway) { endN(); continue; }
        const y = by * 16 + wallH(bx * 16 + 8, by * 16 - 8);
        if (run && run.y === y) run.x1 = bx * 16 + 16; else { endN(); run = { x0: bx * 16, x1: bx * 16 + 16, y }; }
      }
      endN();
      // the side walls: per row of floor, the first open block from each side
      for (const [key, dir] of [['wallW', 1], ['wallE', -1]]) {
        let w = null; const end = () => { if (w && w.y1 - w.y0 >= 16) q[key].push(w); w = null; };
        for (let by = by0; by < by1; by++) {
          let bx = dir > 0 ? bx0 : bx1 - 1; while (bx >= bx0 && bx < bx1 && SB(bx, by)) bx += dir;
          const x = dir > 0 ? bx * 16 : bx * 16 + 16, yy = by * 16 + 8;
          const bad = bx < bx0 || bx >= bx1 || !SB(bx - dir, by) || faced(x + dir * 8, yy) || q.doors.some(d => (d.dir === 'e' || d.dir === 'w') && Math.abs(yy - d.y) < 34 && Math.abs(x - d.x) < 40);
          if (bad) { end(); continue; }
          if (w && w.x === x) w.y1 = by * 16 + 16; else { end(); w = { x, y0: by * 16, y1: by * 16 + 16 }; }
        }
        end();
      }
      const nearDoor = (x, y, m) => q.doors.some(d => Math.hypot(d.x - x, d.y - y) < m), avoided = (x, y) => q.avoid.some(a => x >= a[0] && x < a[2] && y >= a[1] && y < a[3]);
      if (!q.circ) for (const [x, y, sx, sy] of [[q.x0 + 14, q.y0 + 60, 1, 1], [q.x1 - 14, q.y0 + 60, -1, 1], [q.x0 + 14, q.y1 - 10, 1, -1], [q.x1 - 14, q.y1 - 10, -1, -1]])
        if (clearAt(x, y, 6) && !nearDoor(x, y, 52) && !avoided(x, y)) q.corners.push({ x, y, sx, sy });
      const fr = [];
      for (let y = q.y0 + 48 + 22; y < q.y1 - 12; y += 36) for (let x = q.x0 + 22; x < q.x1 - 14; x += 36) {
        const px = Math.round(x + r.range(-7, 7)), py = Math.round(y + r.range(-7, 7));
        if (clearAt(px, py, 13) && !nearDoor(px, py, 46) && !avoided(px, py)) fr.push({ x: px, y: py });
      }
      q.free = shuffle(fr);
    }

    // ---------- themes ----------
    // growth climbs a step a room toward the garden and falls away after it; some rooms are dark from the second floor on;
    // rot is nothing until the eighth floor, then creeps in room by room, full by about the thirteenth
    const gdn = spine.findIndex(q => q.kind === 'garden');
    for (let i = 0; i < spine.length; i++) {
      const q = spine[i];
      if (gdn >= 0) q.theme.growth = clamp(3 - Math.abs(i - gdn), 0, 3); else if (depth >= 3 && r.chance(0.2)) q.theme.growth = 1;
      q.theme.dark = q.kind === 'dark' || (depth >= 2 && ['pillars', 'hall', 'round', 'landing', 'crusher'].includes(q.kind) && r.chance(Math.min(0.3, 0.05 * depth)));
    }
    const rotBase = depth < 8 ? 0 : Math.min(3, (depth - 7) * 0.5);    // (only really deep: patchy from the eighth floor, a room here and there, all swallowed by the thirteenth)
    for (const q of rooms) {
      if (!spine.includes(q)) { const host = q.next[0]; q.theme.growth = q.kind === 'chasm' ? Math.max(0, host.theme.growth - 1) : host.theme.growth; q.theme.dark = q.kind !== 'chasm' && depth >= 2 && r.chance(0.25); }
      q.theme.rot = clamp(Math.round(rotBase + (rotBase > 0 ? r.range(-0.6, 0.6) : 0)), 0, 3);
      if (!q.theme.dark && q.kind !== 'exit') sky.push({ x: q.cx, y: q.cy, r: clamp(Math.min(q.x1 - q.x0, q.y1 - q.y0 - 48) * 0.62, 56, 250), k: q.kind === 'boss' ? 1 : q.kind === 'garden' ? 0.85 : q.kind === 'traps' ? 0.34 : q.kind === 'entry' ? 0.6 : r.range(0.42, 0.62) });
    }

    // ---------- who is waiting in each room ----------
    for (const q of rooms) {
      let b = this.budget(depth, (q.x1 - q.x0) * (q.y1 - q.y0 - 48), q.kind) + r.range(-0.4, 0.6); const list = [];
      const spots = q.free.filter(f => !q.doors.some(d => Math.hypot(d.x - f.x, d.y - f.y) < 70) && Math.hypot(f.x - start.x, f.y - start.y) > 120);
      const can = this.bestiary.filter(e => e.min <= depth);
      while (b >= 1 && spots.length && can.length && list.length < 9) {
        const ok = can.filter(e => e.cost <= b + 0.3); if (!ok.length) break;
        let t = r() * ok.reduce((s, e) => s + e.w(depth), 0), e = ok[0]; for (const o of ok) { t -= o.w(depth); if (t <= 0) { e = o; break; } }
        const at = spots.pop(); list.push({ name: e.name, make: e.make, x: at.x, y: at.y }); b -= e.cost;
      }
      if (q.kind === 'boss' && this.bosses.length) { const bs = this.bosses[(depth / 4 - 1) % this.bosses.length | 0]; list.push({ name: bs.name, make: bs.make, x: X, y: q.y0 + 380, boss: true }); }
      for (const f of this.hooks.spawn) f(q, r, list);
      q.spawns = list;
    }

    // ---------- floor materials at the tile corners ----------
    const VW = this.W / 32 + 1, VH = rows + 1, mg = new Uint8Array(VW * VH);
    for (const [x0, y0, x1, y1, m] of mats) for (let vy = Math.ceil(y0 / 32); vy <= Math.floor(y1 / 32); vy++) for (let vx = Math.ceil(x0 / 32); vx <= Math.floor(x1 / 32); vx++) mg[vy * VW + vx] = m;
    for (const q of rooms) if (q.theme.growth >= 2 && q.kind !== 'traps') for (let vy = Math.ceil(q.y0 / 32); vy <= Math.floor(q.y1 / 32); vy++) for (let vx = Math.ceil(q.x0 / 32); vx <= Math.floor(q.x1 / 32); vx++) if (!mg[vy * VW + vx]) mg[vy * VW + vx] = 2;

    const floor = { depth, seed, rooms, spine, start, exit, boss, plan, w: this.W, h: Hpx, arches, logic: L, grid: { bw, bh, blk, floorAt, voidAt, clearAt } };
    const amb = Math.round(88 - Math.min(18, depth * 1.6));
    return {
      cols: this.W / 32, rows, px: start.x, py: start.y, logic: L, floor,
      arena: { ambient: `rgb(${amb},${amb - 2},${amb + 4})`, torches: [], trees: [], rocks: [], bones: [], decor: [], flat: 0, tufts: 0, mat: (vx, vy) => mg[clamp(vy, 0, VH - 1) * VW + clamp(vx, 0, VW - 1)],
        dungeon: { solid, wallH, stairs, pilasters: pil, pits, sky, floor } },
    };
  },

  // ---------------------------------------------------------------- is a floor sound?
  // Flood the walkable floor on an 8 px grid: with the gate shut and the short stair down, the key must be reachable from the
  // start; with the gate open, the exit and every room must be. Returns null if sound, else what is wrong.
  check(d) {
    const F = d.floor, G = F.grid, L = d.logic, cs = 8, gw = F.w / cs, gh = F.h / cs;
    const flood = gate => {
      const seen = new Uint8Array(gw * gh), q = [];
      const ok = (gx, gy) => { if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) return false; const x = gx * cs + 4, y = gy * cs + 4;
        if (!G.floorAt(x, y) || G.voidAt(x - 4, y) || G.voidAt(x + 4, y) || G.voidAt(x, y - 4) || G.voidAt(x, y + 4)) return false;
        if (!gate && L.door && x >= L.door.x && x < L.door.x + 64 && y >= L.door.y - 48 && y < L.door.y) return false;
        if (L.collapse && x >= L.collapse.x0 && x < L.collapse.x1 && y >= L.collapse.y - 66 && y < L.collapse.y + 13) return false;
        return true; };
      const s = ((F.start.y / cs) | 0) * gw + ((F.start.x / cs) | 0); if (!ok(s % gw, (s / gw) | 0)) return seen; seen[s] = 1; q.push(s);
      while (q.length) { const i = q.pop(), x = i % gw, y = (i / gw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * gw + x + dx; if (!seen[j] && ok(x + dx, y + dy)) { seen[j] = 1; q.push(j); } } }
      return seen;
    };
    const at = (seen, x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (seen[(((y / cs) | 0) + dy) * gw + ((x / cs) | 0) + dx]) return true; return false; };
    const shut = flood(false), opened = flood(true); this._seen = { shut, opened, cs, gw };
    if (!shut[((F.start.y / cs) | 0) * gw + ((F.start.x / cs) | 0)]) return 'the start is not on floor';
    if (L.key && !at(shut, L.key.x, L.key.y)) return 'the key cannot be reached before the gate';
    if (L.door && at(shut, F.exit.x, F.exit.y + 14)) return 'the exit can be reached without the gate';
    if (!at(opened, F.exit.x, F.exit.y + 14)) return 'the exit cannot be reached';
    for (const q of F.rooms) { if (!q.free.length) { if (q.kind !== 'chasm' && q.kind !== 'traps' && q.kind !== 'crusher') return 'room ' + q.id + ' (' + q.kind + ') has no free floor'; continue; } if (!at(opened, q.free[0].x, q.free[0].y)) return 'room ' + q.id + ' (' + q.kind + ') cannot be reached'; }
    for (const q of F.rooms) if (!q.wallN.length && q.kind !== 'boss') return 'room ' + q.id + ' (' + q.kind + ') has no far wall';
    for (const a of F.rooms) for (const b of F.rooms) if (a.id < b.id && a.x0 - 16 < b.x1 && a.x1 + 16 > b.x0 && a.y0 - 16 < b.y1 && a.y1 + 16 > b.y0) return 'rooms ' + a.id + ' and ' + b.id + ' run into each other';
    for (const q of F.rooms) for (const d of q.doors) { const x = d.dir === 'e' ? d.x - 8 : d.dir === 'w' ? d.x + 8 : d.x, y = d.dir === 's' ? d.y - 8 : d.dir === 'n' ? d.y + 8 : d.y; if (!at(opened, x, y)) return 'a doorway of room ' + q.id + ' (' + q.kind + ') leads nowhere'; }
    return null;
  },
  // many seeds at several depths; returns { floors, bad: [[seed, depth, why]...], kinds: how often each kind of room turned up }
  verify(seeds = 200, depths = [1, 2, 3, 4, 6, 9, 12]) {
    const bad = [], kinds = {}; let floors = 0, ms = 0, maxH = 0;
    for (let s = 0; s < seeds; s++) for (const dp of depths) {
      const t = performance.now(); let d; try { d = this.build(dp, 'v' + s); } catch (e) { bad.push(['v' + s, dp, 'threw: ' + e.message]); continue; }
      const why = this.check(d); ms += performance.now() - t; floors++; maxH = Math.max(maxH, d.floor.h);
      if (why) bad.push(['v' + s, dp, why]);
      for (const q of d.floor.rooms) kinds[q.kind] = (kinds[q.kind] || 0) + 1;
    }
    return { floors, bad, kinds, msPerFloor: +(ms / floors).toFixed(2), maxH };
  },

  // ---------------------------------------------------------------- a floor in play
  // put what the floor was planned with into the world: the sleepers, the gates of an ambush, the way out
  populate(G, d) {
    const F = d.floor, r = this.rng(F.seed + '/' + F.depth + '/pop'); this.heard = [];
    for (const q of F.rooms) {
      for (const s of q.spawns) {
        const e = s.make(s.x, s.y, F.depth); if (!e) continue;
        e.room = q; e.asleep = true; e.dummy = true; e.face = r.range(0, TAU); e.home = { x: s.x, y: s.y };
        if (e instanceof Ram) e.state = 'idle';
        if (!s.boss && e.mass < 3 && q.free.length > 2 && r.chance(0.3)) { const to = q.free[r.int(0, q.free.length - 1)]; if (Math.hypot(to.x - s.x, to.y - s.y) < 150) e.pace = { a: e.home, b: to, to: 1, wait: r.range(0, 2) }; }
        q.enemies.push(e);
        if (q.kind === 'ambush') { e.hidden = true; e.asleep = false; } else G.enemies.push(e);     // an ambush room looks empty
      }
      q.cleared = !q.enemies.length;
    }
  },
  // the ambush: what was waiting in the room rises out of the floor round him, away from where he stands
  spring(G, q) {
    const P = G.player, spots = q.free.filter(f => Math.hypot(f.x - P.x, f.y - P.y) > 80); let k = 0;
    for (const e of q.enemies) {
      if (!e.hidden || e.dead) continue;
      if (Math.hypot(e.x - P.x, e.y - P.y) < 80 && spots.length) { const s = spots[k++ % spots.length]; e.x = s.x; e.y = s.y; }
      e.hidden = false; e.asleep = false; e.dummy = false; e.pace = null; e.cd = rr(0.7, 1.4); e.face = Math.atan2(P.y - e.y, P.x - e.x); e.vx = e.vy = 0;
      G.enemies.push(e);
      FX.ring(e.x, e.y, 2, 18, 0.45, '#743660'); FX.puff(e.x, e.y, 8, 24, null, '#3a2a44'); Light.flash(e.x, e.y - 10, 40, '170,60,150', 0.25);
    }
    Audio2.play('growl', 0.9); Audio2.play('cast', 0.6); G.navs = {};
  },
  wake(G, q, how) {
    let n = 0;
    for (const e of q.enemies) {
      if (e.dead || !e.asleep) continue;
      e.asleep = false; e.dummy = false; e.pace = null; e.cd = Math.max(e.cd || 0, rr(0.25, 1.1)); n++;
      if (e instanceof Ram) { e.state = 'roar'; e.t = 0; }
      const hp = e.headPoint && e.P ? e.headPoint() : null; if (hp) FX.glint(hp.x, hp.y, 4, 0.3, 'eye');
    }
    if (n && how !== 'quiet') Audio2.play('growl', 1.1);
    return n;
  },
  los(A, x0, y0, x1, y1) { const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 8); for (let k = 1; k < n; k++) if (A.solid(lerp(x0, x1, k / n), lerp(y0, y1, k / n))) return false; return true; },
  update(G, dt) {
    const F = this.floor; if (!F) return; const P = G.player, A = G.arena, here = this.roomAt(P.x, P.y);
    if (here && !here.entered && P.alive) { here.entered = true; this.wake(G, here); for (const f of this.hooks.enter) f(here); }
    for (const q of F.rooms) {
      if (q.cleared) continue;
      let alive = 0, noise = false;
      for (const e of q.enemies) {
        if (e.dead) { if (!e.counted) { e.counted = true; noise = true; } continue; }
        alive++;
        if (e.hidden || !e.asleep) continue;
        if (e.hp < e.maxHp) { this.wake(G, q); break; }                                                   // struck in its sleep
        const dd = Math.hypot(P.x - e.x, P.y - e.y);
        if (P.alive && dd < 150 && this.los(A, e.x, e.y - 4, P.x, P.y - 4)) { this.wake(G, q); break; }       // it has seen him
        if (e.pace) {                                                                                     // walking its beat
          const p = e.pace, t = p.to ? p.b : p.a, d2 = Math.hypot(t.x - e.x, t.y - e.y);
          if (p.wait > 0) p.wait -= dt; else if (d2 < 5) { p.to = 1 - p.to; p.wait = rr(1.2, 3.5); } else { const a = Math.atan2(t.y - e.y, t.x - e.x); e.vx = Math.cos(a) * 24; e.vy = Math.sin(a) * 24; e.face = a; }
        }
      }
      // a fight is heard next door: the neighbours stir a little later
      if (noise) for (const n of q.next) if (!n.cleared && !n.heardT && n.enemies.some(e => e.asleep && !e.dead && !e.boss)) n.heardT = rr(1.0, 2.6);
      if (q.heardT > 0) { q.heardT -= dt; if (q.heardT <= 0) { q.heardT = -1; if (rnd() < 0.7) this.wake(G, q); } }
      // the ambush, and the boss chamber: the grates spring shut once he is well inside, and sink when it is over
      if ((q.kind === 'ambush' || q.kind === 'boss') && !q.won && alive) {
        const inside = (o, m) => o.x > q.x0 + m && o.x < q.x1 - m && o.y > q.y0 + 48 + m && o.y < q.y1 - m;
        if (!q.fight && P.alive && inside(P, 34) && (q.kind !== 'boss' || P.y < q.y1 - 90)) { q.fight = true; if (q.kind === 'ambush') this.spring(G, q); }
        if (q.fight && !q.enemies.some(e => !e.dead && (e.hidden || inside(e, -8)))) { q.fight = false; q.won = true; }
      }
      if (!alive) { q.cleared = true; if (q.fight) { q.fight = false; q.won = true; } for (const f of this.hooks.clear) f(q); }
    }
    // the way out
    const E = F.exit;
    if (G.level && !G.trans && P.alive && E && Math.abs(P.x - E.x) < 30 && P.y < E.y + 16 && P.y > E.y - 30) G.nextFloor();
  },
  // the dark arch at the head of the stair out (painted over the wall face that ends it)
  paint(arena, floor, L) {
    const lg = floor.logic || {}, dep = Pack.dungeon.json.wall_top.depth;
    for (const p of lg.ports || []) Ports.paint(p, L.ground);
    for (const o of lg.crushers || []) Crusher.paint(o, L, dep);
    // the way out: a round-headed doorway in the face the stair climbs to, its jambs and voussoirs lit from the left, a pale
    // keystone, and inside it the last steps going up into the black
    for (const a of floor.arches || []) {
      const c = L.face, x = a.x, F = a.y, R = (col, x0, y0, w, h) => { c.fillStyle = col; c.fillRect(x0, y0, w, h); }, Wl = TrapArt.WALL, r = 18, spring = F - 24;
      for (let yy = F - 46; yy < F; yy++) {
        const u = spring - yy, hw = u <= 0 ? r : u >= r ? -1 : Math.round(r * Math.sqrt(1 - (u / r) * (u / r)));
        const ho = u <= 0 ? r + 5 : u >= r + 5 ? -1 : Math.round((r + 5) * Math.sqrt(1 - Math.pow(u / (r + 5), 2)));
        if (ho >= 0) { R(TrapArt.INK, x - ho - 1, yy, ho * 2 + 2, 1); R(u > r - 6 ? Wl[4] : Wl[4], x - ho, yy, ho - Math.max(hw, 0), 1); R(Wl[2], x + Math.max(hw, 0), yy, ho - Math.max(hw, 0), 1); }
        if (hw >= 0) { R(TrapArt.INK, x - hw - 1, yy, 1, 1); R(TrapArt.INK, x + hw, yy, 1, 1); R('rgb(7,6,10)', x - hw, yy, hw * 2, 1); }
      }
      R(TrapArt.INK, x - 4, F - 48, 8, 7); R(Wl[5], x - 3, F - 47, 6, 5); R(Wl[3], x - 3, F - 43, 6, 1);           // the keystone
      for (const yy of [F - 16, F - 8]) { R(TrapArt.INK, x - r - 5, yy, 5, 1); R(TrapArt.INK, x + r, yy, 5, 1); }  // joints in the jambs
      for (let k = 0; k < 5; k++) {                                                                                     // steps up into the dark
        const v = [92, 70, 52, 38, 28][k], yy = F - 3 - k * 5, hw = r - 1 - k;
        R(`rgb(${v},${v - 4},${v + 6})`, x - hw, yy, hw * 2, 1); R(`rgb(${Math.round(v * 0.45)},${Math.round(v * 0.42)},${Math.round(v * 0.55)})`, x - hw, yy + 1, hw * 2, 3);
      }
    }
  },
});
Gen.hooks.paint.push((arena, floor, L) => Gen.paint(arena, floor, L));
Gen.bestiary.push(
  { name: 'demon', min: 1, cost: 1, w: d => 10, make: (x, y, d) => new Demon(x, y, { hp: 38 + Math.min(40, d * 3) }) },
  { name: 'bloater', min: 2, cost: 2, w: d => 2 + Math.min(5, d * 0.5), make: (x, y, d) => new Bloater(x, y) },
  { name: 'monolith', min: 3, cost: 4, w: d => Math.min(5, 0.6 + d * 0.4), make: (x, y, d) => new Monolith(x, y) });
Gen.bosses.push(
  { name: 'ram', make: (x, y, d) => new Ram(x, y, { hp: 900 + d * 150, dummy: true }) },
  { name: 'monolith', make: (x, y, d) => new MonolithBoss(x, y, { hp: 1000 + d * 150 }) });

// ------------------------------------------------------------------ tests
// A walker for generated floors (the knight can't be hurt): it finds its way over the real collision map, cell by cell, to
// the key, to the gate (and waits while it opens), then to the stair out. It waits for a crusher's lane to be clear, cuts at
// whatever comes at it, and fights an ambush or a boss out when the grates shut it in. Each new floor starts it over.
Gen.walker = function (G, { S, press, aimAt }) {
  const W = { F: null, goals: [], dist: null, t: 0, plan: -1, nextA: 0, last: null, stuckT: 0, log: [] }, cs = 8;
  const fitsAt = (A, x, y, r) => { const M = A.mask, w = A.w; for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r * 0.6], [0, r * 0.6], [-r * 0.7, -r * 0.4], [r * 0.7, -r * 0.4], [-r * 0.7, r * 0.4], [r * 0.7, r * 0.4]]) { const xx = (x + ox) | 0, yy = (y + oy) | 0; if (xx < 0 || yy < 0 || xx >= w || yy >= A.h) return false; const v = M[yy * w + xx]; if (v && v !== 6) return false; } return true; };
  const field = (A, tx, ty) => {
    const gw = Math.ceil(A.w / cs), gh = Math.ceil(A.h / cs), D = new Float32Array(gw * gh).fill(1e9), open = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const x = gx * cs + 4, y = gy * cs + 4; open[gy * gw + gx] = fitsAt(A, x, y, 7) && !A.pitNear(x, y, 4) ? 1 : 0; }
    let s = ((ty / cs) | 0) * gw + ((tx / cs) | 0);
    if (!open[s]) { let best = -1, bd = 1e9; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const i = s + dy * gw + dx; if (i >= 0 && i < open.length && open[i] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; } } s = best; }
    if (s < 0) return null;
    const q = [s]; D[s] = 0;
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % gw, y = (i / gw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue; const j = ny * gw + nx; if (open[j] && D[j] > D[i] + 1) { D[j] = D[i] + 1; q.push(j); } } }
    return { D, open, gw, gh };
  };
  const step = (P, f) => {                  // toward the lowest neighbour a couple of cells out (straight lines, not stairs of cells)
    const { D, gw } = f, cx = (P.x / cs) | 0, cy = (P.y / cs) | 0; let bi = -1, bd = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = (cy + dy) * gw + cx + dx; if (i < 0 || i >= D.length || D[i] >= 1e9) continue; const v = D[i] + Math.hypot(dx, dy) * 0.3; if (v < bd) { bd = v; bi = i; } }
    if (bi < 0) return null;
    return { x: (bi % gw) * cs + 4, y: ((bi / gw) | 0) * cs + 4, d: D[bi] };
  };
  return t => {
    const P = G.player, F = Gen.floor, L = G.dl; S.move = { x: 0, y: 0 };
    if (!F || G.trans || !P.alive) return;
    if (P.state !== 'roll' && !P.sliding) P.invuln = true;              // (a roll's end clears it: he stays unhurt for the walk)
    if (W.F !== F) {
      W.F = F; W.plan = -1; W.goals = [];
      const K = L.s.key, D = L.s.door;
      if (!K.none) W.goals.push({ x: K.x, y: K.y, what: 'key', done: () => K.taken });
      if (!D.none) W.goals.push({ x: D.x + 32, y: D.y + 22, what: 'gate', done: () => D.open >= 1 });
      W.goals.push({ x: F.exit.x, y: F.exit.y + 4, what: 'exit', done: () => false });
      W.log.push('floor ' + F.depth + ': ' + F.plan.join(' '));
    }
    while (W.goals.length && W.goals[0].done()) { W.log.push('  ' + W.goals[0].what + ' at ' + t.toFixed(1)); W.goals.shift(); W.dist = null; }
    const goal = W.goals[0]; if (!goal) return;
    // a fight: anything awake and close gets cut at; shut in a room, he goes after what is left in it
    const live = G.enemies.filter(e => !e.dead && !e.untargetable && !e.asleep && !e.hidden && Math.hypot(e.x - P.x, e.y - P.y) < 260);
    const room = F.rooms.find(q => q.fight);
    live.sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y));
    const foe = live[0];
    if (foe) { aimAt(foe.x, foe.y - 10); if (Math.hypot(foe.x - P.x, foe.y - P.y) < 34 + (foe.r || 6) && t > W.nextA) { press('attack'); W.nextA = t + 0.26; } }
    else aimAt(P.x, P.y - 60);
    if (L.falling) return;
    let tx = goal.x, ty = goal.y;
    if (room && foe) { tx = foe.x; ty = foe.y + 6; if (Math.hypot(foe.x - P.x, foe.y - P.y) < 26) return; }
    // the way there, over the map as it is now (gates, grates and fallen stone change it): rebuilt every second
    if (!W.dist || t > W.plan + 1 || W.dist.tx !== Math.round(tx / 24) || W.dist.ty !== Math.round(ty / 24)) { W.dist = field(G.arena, tx, ty); if (W.dist) { W.dist.tx = Math.round(tx / 24); W.dist.ty = Math.round(ty / 24); } W.plan = t; }
    if (Math.hypot(P.x - tx, P.y - ty) < 6) return;
    const n = W.dist && step(P, W.dist); if (!n) return;
    // a crusher's lane ahead: wait at its edge for the ram to be home
    for (const c of L.crushers || []) { const inL = y => y > c.y - c.d - 10 && y < c.y + 10; if (inL(n.y) && !inL(P.y) && c.safeFor() < 0.8) return; }
    const dx = n.x - P.x, dy = n.y - P.y, d = Math.hypot(dx, dy) || 1; S.move = { x: dx / d, y: dy / d };
    // stuck (a body in the way, a grate): a roll
    if (W.last && Math.hypot(P.x - W.last.x, P.y - W.last.y) < 3) { if ((W.stuckT += 1 / 60) > 1.5) { press('roll'); W.stuckT = 0; } } else W.stuckT = 0;
    W.last = { x: P.x, y: P.y }; G.walkLog = W.log;
  };
};
// one generated floor walked from the stair in to the stair out: the key from its side room, the gate, whatever lies between,
// then up to the next floor
TESTS.gen = function (args) {
  this.level = null; this.enterFloor(2, 'gen-a'); this.player.invuln = true;
  this.label = 'TEST 29  a generated floor'; this.sub = 'start to the key, the gate, the stair out, and on to the next floor';
  this.scriptTick = Gen.walker(this, args);
};
// a deep floor: more and worse, darker, rot setting in
TESTS.gendeep = function (args) {
  this.level = null; this.enterFloor(9, 'deep-a'); this.player.invuln = true;
  this.label = 'TEST 30  depth 9'; this.sub = 'a deep floor walked: more of them, darker rooms, rot';
  this.scriptTick = Gen.walker(this, args);
};
