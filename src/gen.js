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
// A floor climbs north from the entry to the exit (or, every fourth floor, the boss chamber), but not in one line. It is laid
// out room by room, each one placed against what is already there and kept clear of it by solid rock (three blocks at least),
// and joined by stairs (north-south only) or flat passages (east-west, 96 px tall with their own far wall):
//   * the spine: the shortest way through, room above room, now and then stepping sideways (an east-west run) so the floor
//     isn't one column
//   * splits: from a room A two ways lead on to the same later room B. The short way goes straight up, through a trap room or a
//     harder fight; the long way goes out of A's side, climbs a column of rooms beside it (a vault, a long gallery, the chasm)
//     and comes back into B's side. Every split is a loop: he can go up one way and come back down the other
//   * the fork: a split whose short stair has a cracked lintel. It comes down as he makes for it, and the long way (or one of
//     two long ways) is the only one left
//   * side loops (two small rooms out of a room's side and back into it higher up), dead-end wings of one or two rooms (the
//     key's, vaults, a shrine), and now and then a vault walled up behind a crumbling wall that a few blows bring down
// The layout is made twice from the same seed: once to see how far it spreads, once moved so that it sits in the smallest
// arena that holds it (a floor is only as wide and tall as it needs to be: painting is by the pixel). The same seed and depth
// always give the same floor.
//
// Room kinds:  entry  pillars  hall  traps  fork + landing (the collapsing stair between them)  chasm (a room, or the tall wing
// of a long way)  key  gate  round  dark  garden  crusher  ambush (the gates drop until the room is cleared)  vault  shrine
// exit  boss
Object.assign(Gen, {
  MAXW: 1008,                                   // the widest a floor may spread (rooms and passages), less its margins
  // how much a room of the given floor area is stocked with at a depth (the bestiary's costs are spent against it)
  budget(depth, area, kind) {
    const k = { entry: 0, exit: 0.4, key: 0.5, vault: 0.5, shrine: 0, hall: 0.6, landing: 0.5, gate: 0.5, fork: 0.7, chasm: 0.6, traps: 0.5, crusher: 0.4, ambush: 1.7, boss: 0, shop: 0, ruin: 0, bridge: 0.9, ossuary: 0.8 }[kind];
    return (1.6 + depth * 0.75) * clamp(area / 60000, 0.45, 1.5) * (k === undefined ? 1 : k);
  },
  AREA: 3.25e6,                                  // a floor bigger than this (px) is laid again, plainer: painting it takes too long
  build(depth, seed) {
    let a, small = 0;
    for (; small < 4; small++) { a = this.lay(depth, seed, 0, 0, small); const b = a.bbox; if ((b[2] - b[0] + 144) * (b[3] - b[1] + 144) <= this.AREA) break; }
    small = Math.min(small, 3);
    const [bx0, by0, bx1, by1] = a.bbox, ox = Math.ceil((48 - bx0) / 32) * 32, oy = Math.ceil((48 - by0) / 32) * 32;
    a = this.lay(depth, seed, ox, oy, small);                                             // (the same floor, moved into place)
    return this.finish(a, depth, seed, Math.ceil((bx1 + ox + 48) / 32) * 32, Math.ceil((by1 + oy + 48) / 32) * 32);
  },

  // ---------------------------------------------------------------- the layout
  // OX, OY: where the entry's stair foot is. Nothing decided here depends on where that is, so the two passes agree.
  // small: 0, or 1..3 for a plainer floor (no second long ways or runs, a room fewer; then one split at most, no side loop;
  // then no fork)
  lay(depth, seed, OX, OY, small = 0) {
    const r = this.rng(seed + '/' + depth), boss = depth % 4 === 0;
    const rects = [], circs = [], pill = [], rooms = [], stairs = [], pits = [], sky = [], pil = [], mats = [], occ = [], arches = [], conns = [], routes = [], wings = [], spine = [];
    const L = { key: null, door: null, collapse: null, spikes: [], jets: [], crushers: [], ports: [], exit: null, shrines: [], crumbles: [] };
    const V = { start: null, exit: null, bossRoom: null, gateRoom: null, post: false };
    const open = (x0, y0, x1, y1) => rects.push([x0, y0, x1, y1]);
    // occ: everything cut out of the rock, [x0, y0, x1, y1, tag, tags it may touch]. Rooms keep 48 px of rock between them,
    // passages and stairs 32 px from anything they don't join
    const room = (kind, x0, y0, x1, y1, o = {}) => {
      const q = Object.assign({ id: rooms.length, kind, x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + 48 + y1) / 2, depth, theme: { dark: false, growth: 0, rot: 0 },
        wallN: [], wallW: [], wallE: [], corners: [], free: [], doors: [], enemies: [], entered: false, cleared: false, avoid: [], next: [], spawns: [] }, o);
      rooms.push(q); occ.push([x0, y0, x1, y1, 'r' + q.id]); return q;
    };
    const tag = q => 'r' + q.id;
    const link = (a, b) => { a.next.push(b); b.next.push(a); };
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const ARR = [rects, circs, pill, rooms, stairs, pits, sky, pil, mats, occ, arches, conns, L.spikes, L.jets, L.crushers, L.ports, L.shrines, L.crumbles];
    const snap = () => ({ n: ARR.map(a => a.length), key: L.key, door: L.door, col: L.collapse, v: Object.assign({}, V) });
    const undo = s => { ARR.forEach((a, i) => { a.length = s.n[i]; }); L.key = s.key; L.door = s.door; L.collapse = s.col; Object.assign(V, s.v); };
    // is everything cut since the snapshot clear of everything else, and the floor no wider than it may be?
    const valid = (s, extra = 0) => {
      const n0 = s.n[9];
      for (let i = n0; i < occ.length; i++) {
        const a = occ[i];
        for (let j = 0; j < i; j++) {
          const b = occ[j];
          if (a[4] === b[4] || (a[5] && a[5].includes(b[4])) || (b[5] && b[5].includes(a[4]))) continue;
          const m = a[5] && b[5] && a[5].some(t => b[5].includes(t)) ? 16 : a[5] || b[5] ? 32 : 48;      // (two ways out of one room: a block of its own wall between them is enough)
          if (a[0] - m < b[2] && a[2] + m > b[0] && a[1] - m < b[3] && a[3] + m > b[1]) return false;
        }
      }
      let x0 = 1e9, x1 = -1e9; for (const o of occ) { x0 = Math.min(x0, o[0]); x1 = Math.max(x1, o[2]); }
      return x1 - x0 <= this.MAXW + extra;
    };

    // ---------- each kind of room: its sizes ----------
    const size = (kind, o = {}) => {
      const p = { kind };
      if (kind === 'entry') { p.w = 288; p.h = r.pick([176, 192, 208]); }
      else if (kind === 'pillars') { p.w = r.pick([352, 384, 384]); p.h = r.pick([256, 288, 320]); p.pat = p.h >= 320 && r.chance(0.8) ? 4 : 2; }
      else if (kind === 'hall') { p.w = r.pick([128, 160, 192]); p.h = r.pick([208, 256, 304]); }
      else if (kind === 'gallery') { p.kind = 'hall'; p.w = r.pick([128, 144, 160]); p.h = r.pick([368, 400, 432]); }
      else if (kind === 'traps') { p.w = 384; p.type = depth < 2 ? r.pick(['spikes', 'both']) : r.pick(['both', 'both', 'spikes', 'jets']); p.h = p.type === 'both' ? 320 : 288; }
      else if (kind === 'round') { p.rad = r.pick([128, 144, 160]); p.h = p.w = p.rad * 2; }
      else if (kind === 'chasm') { p.w = 320; p.h = 400; p.s = r.chance(0.5) ? 1 : -1; p.broken = r.chance(0.6); p.lo = [0, 16]; p.hi = []; }
      else if (kind === 'wing') { p.kind = 'chasm'; p.wing = true; p.w = 240; p.h = 464; p.broken = r.chance(0.7); p.lo = [0, 16]; p.hi = [128, 144]; }
      else if (kind === 'dark') { p.w = r.pick([320, 352, 384]); p.h = r.pick([256, 288]); }
      else if (kind === 'darkS') { p.kind = 'dark'; p.w = r.pick([224, 256]); p.h = r.pick([208, 240]); }
      else if (kind === 'garden') { p.w = 352; p.h = 288; }
      else if (kind === 'crusher') { p.w = 192; p.h = r.pick([272, 352]); }
      else if (kind === 'ambush') { p.w = 352; p.h = 256; }
      else if (kind === 'gate') { p.w = 288; p.h = 128; }
      else if (kind === 'fork') { p.w = 288; p.h = r.pick([192, 208]); }
      else if (kind === 'landing') { p.w = 288; p.h = r.pick([144, 160]); }
      else if (kind === 'exit') { p.w = 224; p.h = 160; }
      else if (kind === 'boss') { p.w = 640; p.h = 704; }
      else if (kind === 'vault') { p.w = r.pick([112, 128, 144]); p.h = r.pick([128, 144]); }
      else if (kind === 'vaultT') { p.kind = 'vault'; p.w = r.pick([144, 160]); p.h = r.pick([160, 176]); }
      else if (kind === 'keyT') { p.kind = 'key'; p.w = r.pick([144, 160]); p.h = r.pick([176, 192]); }      // (one passed through: room for its two doors)
      else if (kind === 'key') { p.w = r.pick([112, 128, 144]); p.h = r.pick([144, 160]); }
      else if (kind === 'shrine') { p.w = r.pick([144, 160]); p.h = r.pick([160, 176]); }
      else if (kind === 'ruin') { p.w = r.pick([352, 384]); p.h = r.pick([400, 432, 464]); }
      else if (kind === 'bridge') { p.w = r.pick([320, 352]); p.h = r.pick([368, 400, 432]); }
      else if (kind === 'ossuary') { p.w = r.pick([320, 352, 384]); p.h = r.pick([368, 400]); }
      else if (kind === 'shop') { p.w = r.pick([256, 288]); p.h = r.pick([208, 224]); p.side = r.chance(0.5) ? 'W' : 'E'; }
      return Object.assign(p, o);
    };
    // how far a room may sit off its aisle (the column its north and south doorways share): as far as its own features let
    // the doorways fall clear of them
    const SHIFT = { entry: 48, pillars: 24, hall: 999, traps: 64, dark: 48, garden: 64, crusher: 999, ambush: 24, gate: 64, chasm: 96, exit: 48, fork: 48, landing: 48, vault: 8, key: 8, ruin: 64, bridge: 0, ossuary: 0, shop: 0 };
    const NOSIDE = new Set(['round', 'ambush', 'boss', 'ruin', 'bridge', 'shop']);
    const x0For = (p, aisle, off) => p.kind === 'round' || p.kind === 'boss' ? aisle - p.w / 2 : 16 * Math.round((aisle + off - p.w / 2) / 16);
    const offs = p => { const m = Math.min(SHIFT[p.kind] || 0, p.w / 2 - 48), k = Math.max(0, Math.floor(m / 16)); return 16 * r.int(-k, k); };

    // ---------- stamping a room: its floor cut out, its features ----------
    const stamp = (p, x0, yb, aisle, s = 1) => {
      const kind = p.kind, w = p.w, h = p.h, x1 = x0 + w, y0 = yb - h, cx = x0 + w / 2; let S;
      if (kind === 'round') { circs.push([cx, yb - p.rad, p.rad]); S = room('round', x0, y0, x1, yb, { circ: p.rad }); S.cy = yb - p.rad + 16; }
      else if (kind === 'boss') {
        // the boss chamber: an apse drawn out south, its far wall 280 px tall with a slot of stair climbing through it to the way out
        const t0 = yb - 704; circs.push([aisle, yb - 384, 320], [aisle, yb - 320, 320]); open(aisle - 320, yb - 384, aisle + 320, yb - 320);
        S = V.bossRoom = room('boss', aisle - 320, t0, aisle + 320, yb, { circ: 320 }); S.cy = yb - 250;
        open(aisle - 32, t0 - 96, aisle + 32, t0 + 16); occ.push([aisle - 32, t0 - 96, aisle + 32, t0, tag(S)]); stairs.push({ x: aisle - 32, y: t0 - 48, w: 64, h: 328 });
        for (const dx of [-240, -168, -88, 88, 168, 240]) pil.push([aisle + dx, yb - 384 - Math.sqrt(320 * 320 - dx * dx), 26]);
        V.exit = { x: aisle, y: t0 - 40 }; arches.push({ x: aisle, y: t0 - 48 }); L.ports.push({ x: aisle - 32, y: t0 + 284, w: 64, boss: true, shut: true });
        S.doors.push({ x: aisle, y: t0 + 296, w: 64, dir: 'n' }); S.avoid.push([aisle - 60, t0 + 280, aisle + 60, t0 + 340]);
        sky.push({ x: aisle, y: t0 - 20, r: 70, k: 0.9 });
      } else if (kind === 'shop') {
        // a plain room, and in one side wall a recess for the keeper's stall
        const west = p.side === 'W', nx0 = west ? x0 : x1 - 48, ny0 = y0 + 48;
        open(west ? x0 + 48 : x0, y0, west ? x1 : x1 - 48, yb); open(nx0, ny0, nx0 + 48, ny0 + 112);
        S = room(kind, x0, y0, x1, yb); S.nook = { x0: nx0, x1: nx0 + 48, y0: ny0, y1: ny0 + 112, side: p.side };
      } else { open(x0, y0, x1, yb); S = room(kind, x0, y0, x1, yb); }
      S.aisle = aisle; S.post = V.post;
      if (kind === 'entry') {
        open(aisle - 32, yb, aisle + 32, yb + 64); occ.push([aisle - 32, yb, aisle + 32, yb + 64, tag(S)]); stairs.push({ x: aisle - 32, y: yb, w: 64, h: 64 });
        V.start = { x: aisle, y: yb - 22 }; S.avoid.push([aisle - 40, yb - 50, aisle + 40, yb]);
      } else if (kind === 'pillars') {
        // (a pillar's face runs 48 px down under it: the rows are spaced so a way at least 32 px wide is left above, between and below)
        const ys = p.pat === 2 ? [y0 + 48 + Math.round((h - 48 - 80) / 32) * 16] : [y0 + 80, yb - 112];
        for (const y of ys) for (const x of [x0 + 80, x1 - 112]) pill.push([x, y, x + 32, y + 32]);
      } else if (kind === 'hall') mats.push([x0, y0, x1, yb, 1]);
      else if (kind === 'traps') {
        const step = Math.max(0.24, 0.31 - depth * 0.006), dir = r.chance(0.5) ? 1 : -1;
        mats.push([x0, y0 + 16, x1, yb - 16, 2]);
        if (p.type === 'both') { L.spikes.push({ x0, y0: yb - 144, cols: 12, rows: 3, step, dir }); L.jets.push({ x0: x0 + 16, y: y0 + 128, n: 12, pitch: 32, step: 0.35, dir: -dir }); S.avoid.push([x0, yb - 150, x1, yb - 42], [x0, y0 + 108, x1, y0 + 148]); }
        else if (p.type === 'spikes') { L.spikes.push({ x0, y0: y0 + 80, cols: 12, rows: 4, step, dir, rowStep: r.pick([0, 0.15, -0.15]) }); S.avoid.push([x0, y0 + 74, x1, y0 + 214]); }
        else { L.jets.push({ x0: x0 + 16, y: y0 + 112, n: 12, pitch: 32, step: 0.35, dir }, { x0: x0 + 16, y: yb - 80, n: 12, pitch: 32, step: 0.35, dir: -dir }); S.avoid.push([x0, y0 + 92, x1, y0 + 132], [x0, yb - 100, x1, yb - 60]); }
      } else if (kind === 'dark') {
        for (let k = 0, n = r.int(2, w > 300 ? 4 : 2); k < n; k++) { const x = x0 + 48 + r.int(0, (w - 128) / 16) * 16, y = y0 + 64 + r.int(0, Math.max(0, (h - 176) / 16)) * 16; if (Math.abs(x + 16 - aisle) > 64 && !pill.some(q => Math.abs(q[0] - x) < 64 && Math.abs(q[1] - y) < 64)) pill.push([x, y, x + 32, y + 32]); }
      } else if (kind === 'garden') mats.push([x0, y0, x1, yb, 2]);
      else if (kind === 'crusher') {
        mats.push([x0, y0, x1, yb, 1]);
        for (let k = 0, n = h > 300 ? 3 : 2; k < n; k++) { const y = yb - 64 - k * 84; L.crushers.push({ x0, x1, y, w: 76, d: 34, side: (k + (p.s || 0)) % 2, phase: k * 0.9 + r.range(0, 0.3), rest: Math.max(1.0, 1.5 - depth * 0.03) }); S.avoid.push([x0, y - 44, x1, y + 8]); }
      } else if (kind === 'ambush') { const y = y0 + 112; for (const x of [x0 + 80, x1 - 112]) pill.push([x, y, x + 32, y + 32]); }
      else if (kind === 'gate') { V.gateRoom = S; L.door = { x: aisle - 32, y: y0 + 48 }; S.avoid.push([aisle - 48, y0 + 48, aisle + 48, y0 + 84]); }
      else if (kind === 'chasm' && !p.wing) {
        // a drop right across the room: a bridge north to an island, a span across to a second, a bridge on to the far ledge
        const ps = p.s, py0 = yb - 296, py1 = yb - 88, a = cx + ps * 100, b = cx - ps * 100;
        mats.push([x0, y0, x1, yb, 2]);
        const land = [[a - 28, py0 + 120, a + 28, py0 + 164], [b - 28, py0 + 100, b + 28, py0 + 156]];
        const br = [[a - 12, py0 + 164, a + 12, py1], [Math.min(a, b) + 28, py0 + 122, Math.max(a, b) - 28, py0 + 146], [b - 12, py0, b + 12, py0 + 100]];
        if (p.broken) br.push([a - 12, py0, a + 12, py0 + 34], [a - 12, py0 + 34, a + 2, py0 + 39], [a - 12, py0 + 78, a + 12, py0 + 120], [a - 4, py0 + 73, a + 12, py0 + 78]);      // a broken span: a roll clears it
        pits.push({ x0, y0: py0, x1, y1: py1, land, bridges: br }); S.avoid.push([x0, py0 - 10, x1, py1 + 10]);
      } else if (kind === 'chasm') {
        // the long way's wing, its floor dropped out: two islands, three spans (perhaps a broken fourth), from a ledge at its foot
        // to one at its head, both on the side it is entered from (s: which side of the way on it lies)
        const py0 = y0 + 160, py1 = yb - 80, hh = py1 - py0, mx = (a, b) => s > 0 ? [x0 + a, x0 + b] : [x1 - b, x1 - a], Rr = (a, b, c, d) => { const [u, v] = mx(a, b); return [u, py0 + c, v, py0 + d]; };
        mats.push([x0 + 16, y0, x1 - 16, yb, 2]);
        const ia = hh - 96, land = [Rr(160, 216, ia, ia + 40), Rr(24, 80, ia - 8, ia + 48)];
        const br = [Rr(176, 200, ia + 40, hh), Rr(80, 160, ia + 8, ia + 32), Rr(40, 64, 0, ia - 8)];
        if (p.broken) br.push(Rr(176, 200, 0, 36), Rr(176, 190, 36, 41), Rr(176, 200, ia - 46, ia), Rr(184, 200, ia - 51, ia - 46));
        pits.push({ x0, y0: py0, x1, y1: py1, land, bridges: br }); S.avoid.push([x0, py0 - 10, x1, py1 + 10]);
      } else if (kind === 'fork') S.avoid.push([aisle - 60, y0 + 48, aisle + 60, y0 + 90]);
      else if (kind === 'exit') {
        open(aisle - 32, y0 - 112, aisle + 32, y0 + 8); occ.push([aisle - 32, y0 - 112, aisle + 32, y0, tag(S)]); stairs.push({ x: aisle - 32, y: y0 - 64, w: 64, h: 64 });
        V.exit = { x: aisle, y: y0 - 56 }; arches.push({ x: aisle, y: y0 - 64 }); S.doors.push({ x: aisle, y: y0 + 48, w: 64, dir: 'n' }); S.avoid.push([aisle - 44, y0 + 48, aisle + 44, y0 + 90]);
        sky.push({ x: aisle, y: y0 - 40, r: 70, k: 0.9 });
      } else if (kind === 'key') { L.key = { x: Math.round(S.cx), y: Math.round(S.cy + 6), room: S.id }; S.avoid.push([L.key.x - 20, L.key.y - 20, L.key.x + 20, L.key.y + 20]); }
      else if (kind === 'shrine') { const sx = Math.round(cx); L.shrines.push({ x: sx, y: y0 + 62, room: S.id }); S.avoid.push([sx - 30, y0 + 48, sx + 30, y0 + 96]); }
      else if (kind === 'ruin') {
        // the floor fallen in: a ledge at each door, and between them what is left standing of it, tops of the piers it was
        // laid on, to be leapt from one to the next (Gen.ruinLayout)
        const yN = y0 + 48 + r.pick([48, 56, 64]), yS = yb - r.pick([56, 64]), lay = this.ruinLayout(r, x0, x1, yN, yS, aisle, depth);
        mats.push([x0, y0, x1, yb, 2]);
        pits.push({ x0, y0: yN, x1, y1: yS, land: lay.land, bridges: [], ruin: true, links: lay.links });
        S.isles = lay.isles; S.ledges = { yN, yS }; S.avoid.push([x0, yN - 12, x1, yS + 12]);
      } else if (kind === 'bridge') {
        // a gulf across the room, one narrow span over it from door to door, a pier or two off its sides
        const yN = y0 + 48 + 56, yS = yb - 64, bx = aisle, my = Math.round((yN + yS) / 2 / 8) * 8, br = [[bx - 16, yN, bx + 16, yS]], land = [];
        if (r.chance(0.7)) { const s = r.chance(0.5) ? 1 : -1, py = my + r.int(-3, 3) * 8; land.push(s > 0 ? [bx + 16, py - 20, bx + 56, py + 20] : [bx - 56, py - 20, bx - 16, py + 20]); }
        if (r.chance(0.4)) { const py = yN + 40 + r.int(0, 2) * 8; land.push([bx - 44, py - 14, bx - 16, py + 14]); }
        mats.push([x0, y0, x1, yb, 2]);
        pits.push({ x0, y0: yN, x1, y1: yS, land, bridges: br, span: true }); S.avoid.push([x0, yN - 12, x1, yS + 12]); S.ledges = { yN, yS };
      } else if (kind === 'ossuary') {
        // the dead stacked in walls of niches across the room: rows of them, broken by a gap now at one end, now at the other
        const fy = y0 + 48; let y = fy + 64, k = r.int(0, 1); S.shelves = [];
        while (y + 128 <= yb) {
          const gw = 48, gaps = [];
          const mode = r.pick(['end', 'end', 'two']);
          if (mode === 'two') gaps.push(x0 + 16, x1 - 16 - gw); else gaps.push(k % 2 ? x1 - gw : x0);
          if (mode !== 'two' && r.chance(0.5)) gaps.push(16 * Math.round((k % 2 ? x0 + (x1 - x0) * 0.3 : x0 + (x1 - x0) * 0.7 - gw) / 16));
          let a = x0;
          for (const g of gaps.sort((u, v) => u - v)) { if (g - a >= 32) { pill.push([a, y, g, y + 16]); S.shelves.push([a, y, g, y + 16]); } a = g + gw; }
          if (x1 - a >= 32) { pill.push([a, y, x1, y + 16]); S.shelves.push([a, y, x1, y + 16]); }
          y += 112; k++;
        }
      } else if (kind === 'shop') {
        const N = S.nook, west = N.side === 'W', kx = N.x0 + 24, ky = N.y0 + 48 + 34, fx = west ? N.x1 : N.x0;
        S.safe = true; S.shop = { x: kx, y: ky, side: N.side, counter: { x0: west ? N.x1 - 6 : N.x0 - 2, x1: west ? N.x1 + 2 : N.x0 + 6, y0: N.y0 + 48, y1: N.y1 } };
        S.wares = []; const n = 3 + r.int(0, 2);
        for (let i = 0; i < n; i++) S.wares.push({ x: Math.round(fx + (west ? 1 : -1) * (26 + (i % 2) * 22)), y: Math.round(N.y0 + 48 + 10 + i * (64 / Math.max(1, n - 1))) });
        S.avoid.push([Math.min(fx, fx + (west ? 80 : -80)), N.y0 + 30, Math.max(fx, fx + (west ? 80 : -80)), N.y1 + 26]);
      }
      return S;
    };

    // ---------- joining rooms ----------
    // north-south: a stair (or a flat doorway) at column x from a (south) up to b (north)
    const vgeo = (a, b, x, c, cw = 64, stair = c >= 96) => {
      const t = 'c' + conns.length; open(x - cw / 2, b.y1 - 16, x + cw / 2, a.y0 + 16);
      if (stair) stairs.push({ x: x - cw / 2, y: b.y1 + (c - Math.floor(c / 10) * 10), w: cw, h: Math.floor(c / 10) * 10 });
      occ.push([x - cw / 2, b.y1, x + cw / 2, a.y0, t, [tag(a), tag(b)]]);
      const k = { v: true, a, b, x, cw, x0: x - cw / 2, y0: b.y1, x1: x + cw / 2, y1: a.y0 }; conns.push(k); return k;
    };
    const fitsV = (q, x, cw, north) => {
      const m = cw > 64 ? 0 : 16;                                                   // (the broad stair up to the boss: as broad as the room allows)
      if (q.circ) { if (Math.abs(x - q.cx) > (q.kind === 'boss' ? 0 : 16)) return false; }
      else if (x - cw / 2 < q.x0 + m || x + cw / 2 > q.x1 - m) return false;
      const y0 = north ? q.y0 + 48 : q.y1 - 64, y1 = north ? q.y0 + 112 : q.y1;
      return !pill.some(p => p[0] < x + cw / 2 + m && p[2] > x - cw / 2 - m && p[1] < y1 && p[3] > y0);
    };
    const vcommit = k => {
      const { a, b, x, cw } = k;
      a.doors.push({ x, y: a.y0 + 48, w: cw, dir: 'n' }); b.doors.push({ x, y: b.y1, w: cw, dir: 's' }); link(a, b);
      a.avoid.push([x - cw / 2 - 12, a.y0 + 48, x + cw / 2 + 12, a.y0 + 84]); b.avoid.push([x - cw / 2 - 12, b.y1 - 36, x + cw / 2 + 12, b.y1]);
      // an ambush room and the boss chamber shut behind him: a grate across the mouth of the way in
      if (b.kind === 'ambush' || b.kind === 'boss') L.ports.push({ x: x - cw / 2, y: b.y1 + 4, w: cw, room: b.id });
      if (a.kind === 'ambush') L.ports.push({ x: x - cw / 2, y: a.y0 + 48, w: cw, room: a.id });
    };
    // east-west: a passage whose floor line is py between two rooms side by side
    const hgeo = (a, b, py) => {
      const wq = a.x1 <= b.x0 ? a : b, eq = wq === a ? b : a, t = 'c' + conns.length;
      open(wq.x1 - 16, py - 96, eq.x0 + 16, py); occ.push([wq.x1, py - 96, eq.x0, py, t, [tag(a), tag(b)]]);
      const k = { v: false, a, b, py, x0: wq.x1, y0: py - 96, x1: eq.x0, y1: py }; conns.push(k); return k;
    };
    // can room q take a passage out of its east (s > 0) or west side with its floor line at py?
    // (its top two blocks below the room's: a passage flush with the far wall would read as the room running on)
    const fitsH = (q, s, py) => !q.circ && !NOSIDE.has(q.kind) && py >= q.y0 + 128 && py <= q.y1
      && !q.avoid.some(a => (s > 0 ? a[2] > q.x1 - 30 : a[0] < q.x0 + 30) && a[1] < py && a[3] > py - 48)
      && !pill.some(p => (s > 0 ? p[2] > q.x1 - 64 && p[0] < q.x1 : p[0] < q.x0 + 64 && p[2] > q.x0) && p[1] < py + 8 && p[3] > py - 72);
    const sideYs = (q, s) => { const out = []; if (q.circ || NOSIDE.has(q.kind)) return out; for (let py = q.y0 + 128; py <= q.y1; py += 16) if (fitsH(q, s, py)) out.push(py); return out; };
    const hcommit = k => {
      const { a, b, py } = k, wq = a.x1 <= b.x0 ? a : b, eq = wq === a ? b : a;
      wq.doors.push({ x: wq.x1, y: py - 24, w: 48, dir: 'e' }); eq.doors.push({ x: eq.x0, y: py - 24, w: 48, dir: 'w' });
      wq.avoid.push([wq.x1 - 36, py - 60, wq.x1, py]); eq.avoid.push([eq.x0, py - 60, eq.x0 + 36, py]); link(a, b);
    };
    const commit = ks => { for (const k of ks) (k.v ? vcommit : hcommit)(k); };

    // ---------- placing ----------
    // b above a, joined at a's aisle
    const up = (a, p, o = {}) => {
      const x = a.aisle, flat = a.kind === 'gate', cw = p.kind === 'boss' && !flat ? 96 : 64;
      const c0 = p.kind === 'boss' ? 112 : flat ? 64 : o.conn || (r.chance(0.6) ? 96 : 64);
      for (let t = 0; t < 40; t++) {
        const c = c0 + 16 * Math.floor(t / 4), off = t % 4 === 1 ? 0 : offs(p), sn = snap();
        const b = stamp(p, x0For(p, x, off), a.y0 - c, x), k = vgeo(a, b, x, c, cw, !flat && c >= 96);
        if (fitsV(a, x, cw, true) && fitsV(b, x, cw, false) && valid(sn, (p.kind === 'boss' ? 64 : 0) + (t >= 28 ? 160 : 0))) { vcommit(k); return b; }
        undo(sn);
      }
      return null;
    };
    // b beside a (east or west), joined by a passage; the way on climbs from b
    const run = (a, p) => {
      if (a.kind === 'gate' || NOSIDE.has(p.kind) || NOSIDE.has(a.kind)) return null;
      for (let t = 0; t < 16; t++) {
        const s = r.chance(0.5) ? 1 : -1, ys = sideYs(a, s); if (!ys.length) continue;
        const py = r.pick(ys), e = 16 * r.int(0, Math.floor((p.h - 128) / 16)), gap = 48 + 16 * r.int(0, 3), x0 = s > 0 ? a.x1 + gap : a.x0 - gap - p.w;
        const sn = snap(), aisle = 16 * Math.round((x0 + p.w / 2 + offs(p) * 0.5) / 16), b = stamp(p, x0, py + e, aisle), k = hgeo(a, b, py);
        if (fitsH(b, -s, py) && valid(sn)) { hcommit(k); b.run = true; return b; }
        undo(sn);
      }
      return null;
    };
    // a column of rooms out of A's side and back into B's side (A === B: a side loop). w.rooms: the sizes, bottom to top.
    // Returns { rooms, links } (stamped, links not yet committed) or null (nothing left behind)
    const column = (A, B, ps, s, o = {}) => {
      const n = ps.length, h1 = ps[0].h, hk = ps[n - 1].h, sumH = ps.reduce((t, p) => t + p.h, 0), aL = sideYs(A, s), bL = sideYs(B, s);
      if (!aL.length || !bL.length) return null;
      const slackLo = o.loop ? 48 : 32, slackHi = o.loop ? 48 : 32;
      for (let t = 0; t < 18; t++) {
        const pa = r.pick(aL), pb = r.pick(bL); if (pb > pa - 128) continue;
        const lo1 = ps[0].lo, e1s = []; for (let e = 0; e <= h1 - 128 && pa + e <= A.y1 + slackLo; e += 16) if (!lo1 || lo1.includes(e)) e1s.push(e);
        if (!e1s.length) continue;
        const y1 = pa + r.pick(e1s);
        // the top room's head: no higher than B's (a little slack), the passage into B within its floor, the stairs between 64..176
        const hi1 = ps[n - 1].hi; let lo = Math.max(B.y0 - slackHi, pb - hk), hi = pb - 128;
        if (n > 1) { lo = Math.max(lo, y1 - sumH - 176 * (n - 1)); hi = Math.min(hi, y1 - sumH - 64 * (n - 1)); }
        const cand = []; for (let y = Math.ceil(lo / 16) * 16; y <= hi; y += 16) if ((n > 1 || y === y1 - h1) && (!hi1 || hi1.includes(pb - y))) cand.push(y);
        if (!cand.length) continue;
        const yk0 = r.pick(cand), cs = new Array(n - 1).fill(64); let rem = y1 - sumH - yk0 - 64 * (n - 1);
        while (rem > 0) { const i = r.int(0, n - 2); if (cs[i] < 176) { cs[i] += 16; rem -= 16; } else if (cs.every(c => c >= 176)) break; }
        if (rem > 0) continue;
        const yb = [y1]; for (let i = 1; i < n; i++) yb.push(yb[i - 1] - ps[i - 1].h - cs[i - 1]);
        // the column's x: clear of everything beside it
        const need = (ya, yz, half, m) => { let v = s > 0 ? -1e9 : 1e9; for (const q of occ) if (q[1] < yz + m && q[3] > ya - m) v = s > 0 ? Math.max(v, q[2] + m + half) : Math.min(v, q[0] - m - half); return v; };
        const wmax = Math.max(...ps.map(p => p.w));
        let sx = s > 0 ? Math.max(A.x1, B.x1) + 48 + wmax / 2 : Math.min(A.x0, B.x0) - 48 - wmax / 2;
        for (let i = 0; i < n; i++) { const v = need(yb[i] - ps[i].h, yb[i], ps[i].w / 2, 48); sx = s > 0 ? Math.max(sx, v) : Math.min(sx, v); }
        for (let i = 1; i < n; i++) { const v = need(yb[i], yb[i - 1] - ps[i - 1].h, 32, 32); sx = s > 0 ? Math.max(sx, v) : Math.min(sx, v); }
        sx = s > 0 ? Math.ceil(sx / 16) * 16 + 16 * r.int(0, 1) : Math.floor(sx / 16) * 16 - 16 * r.int(0, 1);
        const sn = snap(), S = [], links = [];
        for (let i = 0; i < n; i++) S.push(stamp(ps[i], x0For(ps[i], sx, 0), yb[i], sx, s));
        links.push(hgeo(A, S[0], pa)); for (let i = 1; i < n; i++) links.push(vgeo(S[i - 1], S[i], sx, cs[i - 1])); links.push(hgeo(S[n - 1], B, pb));
        const long = links.some(k => !k.v && k.x1 - k.x0 > 208);
        let ok = !long && fitsH(S[0], -s, pa) && fitsH(S[n - 1], -s, pb);
        for (let i = 1; i < n && ok; i++) ok = fitsV(S[i - 1], sx, 64, true) && fitsV(S[i], sx, 64, false);
        if (ok && valid(sn)) return { rooms: S, links, s, pa, pb };
        undo(sn);
      }
      return null;
    };
    // a split from A: the short way straight up (a room M, or just a stair), the long way(s) round by a column beside it; both
    // come into B. st: { p (B's sizes), M (sizes, or none), fork, ways: [[alternatives: [sizes...]]...] }
    const split = (A, st) => {
      if (A.kind === 'gate' || NOSIDE.has(A.kind) || NOSIDE.has(st.p.kind)) return null;
      for (let t = 0; t < 24; t++) {
        const sn = snap(), x = A.aisle, mid = []; let top = A, M = null;
        if (st.M) { const c1 = r.pick([64, 96, 112]); M = stamp(st.M, x0For(st.M, x, offs(st.M)), A.y0 - c1, x); mid.push(vgeo(A, M, x, c1)); top = M; }
        const c = st.fork ? 128 : r.pick(st.M ? [64, 96, 112] : [96, 112, 128, 144]);
        const B = stamp(st.p, x0For(st.p, x, st.fork ? 0 : offs(st.p)), top.y0 - c, x); mid.push(vgeo(top, B, x, c));
        let ok = mid.every(k => fitsV(k.a, x, 64, true) && fitsV(k.b, x, 64, false)) && valid(sn);
        const ways = [], sides = r.chance(0.5) ? [1, -1] : [-1, 1];
        for (let i = 0; i < st.ways.length && ok; i++) {
          let got = null;
          for (const ps of st.ways[i]) {
            for (const s of st.ways.length > 1 ? [sides[i]] : sides) { got = column(A, B, ps.map(q => Object.assign({}, q)), s); if (got) break; }
            if (got) break;
          }
          if (!got) ok = false; else ways.push(got);
        }
        if (!ok) { undo(sn); continue; }
        commit(mid); for (const w of ways) commit(w.links);
        if (M) M.hard = true;
        if (st.fork) {
          L.collapse = { x0: x - 32, x1: x + 32, top: A.y0, y: A.y0 + 48, y0: A.y0 - 18, y1: A.y0 + 56 };
          // a gate of fire in the last passage of one long way
          const w = ways[0], k = w.links[w.links.length - 1];
          if (st.fire && k.x1 - k.x0 >= 48) L.jets.push({ x0: Math.round((k.x0 + k.x1) / 2), y: k.y1 - 35, n: 2, pitch: 0, pitchY: 23, step: 0, dir: 1, period: 3.6 });
        }
        const route = { a: A, b: B, fork: !!st.fork, ways: [{ short: true, closed: !!st.fork, rooms: M ? [M] : [], conns: mid }].concat(ways.map(w => ({ rooms: w.rooms, conns: w.links, s: w.s }))) };
        routes.push(route); for (const w of ways) for (const q of w.rooms) q.way = route;
        if (M) spine.push(M); spine.push(B);
        return B;
      }
      return null;
    };
    // a dead-end wing off a host: one room beside it, perhaps a second above or below that one
    const wing = (hosts, ps, o = {}) => {
      for (const host of hosts) for (let t = 0; t < 5; t++) {
        const s = r.chance(0.5) ? 1 : -1, ys = sideYs(host, s); if (!ys.length) continue;
        const p1 = Object.assign({}, ps[0]), py = r.pick(ys), e = 16 * r.int(0, Math.floor((p1.h - 128) / 16)), gap = 48 + 16 * r.int(0, 2), x0 = s > 0 ? host.x1 + gap : host.x0 - gap - p1.w;
        const sn = snap(), aisle = x0 + p1.w / 2, W1 = stamp(p1, x0, py + e, 16 * Math.round(aisle / 16)), links = [hgeo(host, W1, py)], R = [W1];
        let ok = fitsH(W1, -s, py);
        if (ok && ps[1]) {
          const p2 = Object.assign({}, ps[1]), c = r.pick([64, 96]), x = W1.aisle, north = r.chance(0.6);
          const W2 = north ? stamp(p2, x0For(p2, x, 0), W1.y0 - c, x) : stamp(p2, x0For(p2, x, 0), W1.y1 + c + p2.h, x);
          links.push(north ? vgeo(W1, W2, x, c) : vgeo(W2, W1, x, c)); R.push(W2);
          ok = north ? fitsV(W1, x, 64, true) && fitsV(W2, x, 64, false) : fitsV(W2, x, 64, true) && fitsV(W1, x, 64, false);
        }
        if (ok && valid(sn)) {
          commit(links); for (const q of R) { q.theme.growth = host.theme.growth; q.post = host.post; }
          if (o.crumble) { const k = links[0]; L.crumbles.push({ x0: k.x0, x1: k.x1, y: k.y1, s, room: W1.id, host: host.id }); W1.sealed = true; }
          for (const q of R) q.dead = true;
          wings.push({ host, rooms: R, crumble: !!o.crumble }); return W1;
        }
        undo(sn);
      }
      return null;
    };

    // ---------- the plan: which rooms, bottom to top ----------
    const pool = [['pillars', 1, 3], ['hall', 1, 2], ['traps', 1, 2.2], ['round', 1, 2], ['chasm', 2, 1.6], ['dark', 2, 1.4 + depth * 0.12], ['garden', 2, 1.3], ['crusher', 2, 1.5], ['ambush', 3, 1.3 + depth * 0.1],
      ['ruin', 2, depth < 3 ? 2.0 : 3.2], ['ossuary', 3, 1.9], ['bridge', 3, 1.7 + depth * 0.05]];   // (the new rooms weighted up: each about a floor in three)
    const once = new Set(['garden', 'crusher', 'ambush', 'chasm', 'round', 'ruin', 'ossuary', 'bridge']);
    const forkOn = depth >= 2 && r.chance(boss ? 0.4 : 0.55) && small < 3, nSplit = depth === 1 ? (r.chance(0.65) ? 1 : 0) : (forkOn ? 0 : 1) + (r.chance(Math.min(0.5, 0.15 + depth * 0.04)) ? 1 : 0);
    const nMid = clamp(2 + Math.floor((depth + 1) / 3) + r.int(0, 1) - nSplit - small, 2, boss ? 3 : 4);
    const mid = depth === 1 ? ['pillars'] : [];                                    // the first floor opens gently
    const pickKind = (list, avoid) => {
      const can = pool.filter(p => p[1] <= depth && p[0] !== avoid && !(once.has(p[0]) && list.includes(p[0])) && !(p[0] === 'traps' && list.filter(m => m === 'traps').length >= 1 + (depth > 5)));
      let t = r() * can.reduce((s, p) => s + p[2], 0), pick = can[0]; for (const p of can) { t -= p[2]; if (t <= 0) { pick = p; break; } }
      return pick[0];
    };
    for (let k = mid.length; k < nMid; k++) mid.push(pickKind(mid, mid[mid.length - 1]));
    const gateAt = r.int(Math.min(2, mid.length), mid.length);                      // the gate comes after at least two rooms, the key before it
    const seq = [{ p: size('entry') }];
    mid.forEach((k, i) => { if (i === gateAt) seq.push({ p: size('gate'), gate: true }); seq.push({ p: size(k) }); });
    if (gateAt >= mid.length) seq.push({ p: size('gate'), gate: true });
    seq.push({ p: size(boss ? 'boss' : 'exit') });
    // the shop: a safe room on the way, every third floor or so from the second (always on the third, sixth, ...), never the
    // first room; ?shoproom=1 makes the first floor's second room one
    const forceShop = depth === 1 && typeof location !== 'undefined' && /[?&]shoproom=1/.test(location.search || '');
    if (forceShop || (depth >= 2 && (depth % 3 === 0 || (depth % 3 === 2 && r.chance(0.35))))) { const gi0 = seq.findIndex(x => x.gate); seq.splice(forceShop ? 1 : r.int(1, Math.max(1, gi0)), 0, { p: size('shop') }); }
    // the long ways: a tall single room, or a column of two or three (a reward on the way: a vault)
    const longWays = (withM, key) => {
      const alts = [];
      if (key) alts.push(r.chance(0.5) ? ['keyT', 'hall'] : ['hall', 'keyT'], ['keyT', 'darkS']);
      if (withM) alts.push(...shuffle([['hall', 'vaultT', 'hall'], ['vaultT', 'gallery'], ['gallery', 'vaultT'], ['darkS', 'vaultT', 'hall']]));
      else alts.push(...shuffle([['gallery'], ['hall', 'vaultT'], ['vaultT', 'hall'], ['darkS', 'vaultT']]));
      alts.push(['wing'], ['hall', 'vaultT'], ['vaultT', 'hall'], ['hall', 'hall']);
      return alts.map(a => a.map(k => size(k)));
    };
    const MK = ['traps', 'traps', 'round', 'pillars', 'dark'].concat(depth >= 2 ? ['crusher', 'chasm'] : [], depth >= 3 ? ['ambush', 'ambush'] : []);
    let keyOnWay = false;
    // splits: B is a room of the plan that can take side doors, A the one before it (never the gate: no way round it)
    const sideOK = k => !NOSIDE.has(k) && k !== 'crusher' && k !== 'traps' && k !== 'chasm';
    for (let n = 0; n < (small >= 2 ? Math.min(1, nSplit) : nSplit); n++) {
      const js = []; for (let j = 1; j < seq.length; j++) if (!seq[j].split && !seq[j - 1].split && sideOK(seq[j].p.kind) && sideOK(seq[j - 1].p.kind) && !seq[j - 1].gate && !(seq[j + 1] && seq[j + 1].split)) js.push(j);
      if (!js.length) break;
      const j = r.pick(js), preGate = seq.slice(j).some(x => x.gate), withM = r.chance(0.75), key = preGate && !keyOnWay && r.chance(0.35);
      if (key) keyOnWay = true;
      seq[j].split = { p: seq[j].p, M: withM ? size(r.pick(MK)) : null, ways: [longWays(withM, key)] };
      if (r.chance(0.18 + depth * 0.02) && !small) seq[j].split.ways.push(longWays(withM, false));
    }
    if (forkOn) {
      const j = r.int(1, seq.length - 1), ways = [[[size('wing')], [size('hall'), size('vaultT')], [size('gallery')]]];
      if (r.chance(0.3) && !small) ways.push([[size('hall'), size('vaultT')], [size('vaultT'), size('hall')], [size('gallery')]]);
      seq.splice(j, 0, { p: size('fork') }, { p: size('landing'), split: { p: null, fork: true, fire: depth >= 3 && r.chance(0.5), ways } });
      seq[j + 1].split.p = seq[j + 1].p;
    }
    // east-west runs: a room of the spine set beside the one before it, not above
    let runs = 0; for (let j = 2; j < seq.length - 1; j++) if (!seq[j].split && !seq[j - 1].gate && sideOK(seq[j].p.kind) && sideOK(seq[j - 1].p.kind) && runs < 2 && r.chance(0.24) && !small) { seq[j].run = true; runs++; }

    // ---------- laying it, bottom to top ----------
    let prev = null;
    for (const st of seq) {
      if (!prev) { const p = st.p, a = OX; prev = stamp(p, x0For(p, a, offs(p)), OY, a); spine.push(prev); continue; }
      let S = null;
      if (st.split) S = split(prev, st.split);
      if (!S && st.split && st.split.fork) { const L2 = up(prev, st.p, { conn: 128 }); S = L2; if (S) spine.push(S); }
      else if (!S && st.split) { if (st.split.M) { const M = up(prev, st.split.M); if (M) { spine.push(M); prev = M; } } S = up(prev, st.p); if (S) spine.push(S); }
      if (!S && st.run) { S = run(prev, st.p); if (S) spine.push(S); }
      if (!S) { S = up(prev, st.p); if (S) spine.push(S); }
      if (!S && st.p.kind !== 'boss' && st.p.kind !== 'exit' && st.p.kind !== 'gate') { S = up(prev, size('hall')); if (S) spine.push(S); }      // (no room for it: a hall in its place)
      if (!S) throw new Error('floor ' + seed + '/' + depth + ': no room for ' + st.p.kind + ' over ' + prev.kind);
      prev = S;
      if (st.gate) V.post = true;
    }
    L.exit = Object.assign({ boss }, V.exit);

    // ---------- off the way: the key, side loops, vaults (one perhaps walled up), a shrine ----------
    const gi = spine.indexOf(V.gateRoom), all = () => rooms.filter(q => !q.circ && !q.dead && !NOSIDE.has(q.kind) && q.kind !== 'traps');
    // THE KEY, and how it is hidden (DunLogic finds it): on the first floor it lies out in its room, glowing, or under a heap
    // of bones; deeper it is under bones to be searched, in one of a cluster of urns to be broken, in a dark room with no
    // glow to it, in a room walled up behind a crumbling wall, carried by the strongest of a room before the gate (it drops
    // when that one dies), or out on a side island of a ruin. Each with a tell: a glint now and then, scratches on the floor.
    const hows = depth <= 1 ? ['glow', 'glow', 'bones'] : depth === 2 ? ['bones', 'urn', 'urn', 'dark', 'alcove'] : ['bones', 'urn', 'dark', 'alcove', 'elite', 'elite', 'urn'];
    let how = r.pick(hows);
    const ruinPre = rooms.find(q => q.kind === 'ruin' && !q.post && q.isles.some(s => s.side)), eliteQ = spine.filter(q => !q.post && !['entry', 'gate', 'shop', 'ruin', 'bridge', 'chasm', 'traps', 'crusher', 'ambush', 'landing', 'fork', 'boss', 'exit'].includes(q.kind));
    if (ruinPre && depth >= 2 && !L.key && r.chance(0.55)) how = 'isle';
    if (how === 'elite' && !eliteQ.length) how = 'bones';
    if (L.key && !['glow', 'bones', 'urn', 'dark'].includes(how)) how = r.pick(['bones', 'urn', 'dark']);      // (a key room on a long way)
    if (!L.key && how === 'isle') { const s = r.pick(ruinPre.isles.filter(s => s.side)); L.key = { x: s.x, y: s.y, room: ruinPre.id }; s.key = true; }
    else if (!L.key && how === 'elite') { const q = r.pick(eliteQ); L.key = { x: Math.round(q.cx), y: Math.round(q.cy), room: q.id }; }
    if (!L.key) {
      const pre = shuffle(all().filter(q => !q.post && q.kind !== 'gate' && q.kind !== 'entry' && q.kind !== 'shop')).concat(all().filter(q => q.kind === 'entry' || q.kind === 'gate'));
      let kq = how === 'alcove' ? wing(pre, [size('key')], { crumble: true }) : r.chance(0.35) ? wing(pre, [size(r.pick(['hall', 'darkS'])), size('key')]) : null;
      if (!kq && how === 'alcove') how = 'bones';
      if (!kq) kq = wing(pre, [size('key')]);
      if (!kq) { const q0 = spine[0]; L.key = { x: q0.x0 + 40, y: q0.y0 + 86 }; q0.avoid.push([L.key.x - 20, L.key.y - 20, L.key.x + 20, L.key.y + 20]); if (how === 'urn' || how === 'dark') how = 'bones'; }   // (no side would take it: the key lies in the first room)
    }
    L.key.how = how;
    // a side loop: two small rooms out of a room's side and back into it higher up
    if (r.chance(depth >= 2 ? 0.55 : 0.3) && small < 2) for (const H of shuffle(all().filter(q => q.y1 - q.y0 >= 256 && !q.way))) {
      const sn = snap(), got = column(H, H, r.chance(0.5) ? [size('hall', { w: 128, h: 144 }), size('vault', { w: 144, h: 144 })] : [size('vault', { w: 144, h: 144 }), size('hall', { w: 128, h: 144 })], r.chance(0.5) ? 1 : -1, { loop: true });
      if (got) { commit(got.links); const route = { a: H, b: H, loop: true, ways: [{ rooms: got.rooms, conns: got.links, s: got.s }] }; routes.push(route); for (const q of got.rooms) { q.way = route; q.post = H.post; } break; }
      undo(sn);
    }
    if (r.chance(0.55 + depth * 0.02)) wing(shuffle(all().filter(q => q.kind !== 'key')), r.chance(0.3) ? [size('hall'), size('vault')] : [size('vault')], { crumble: depth >= 2 && r.chance(0.4) });
    if (depth >= 4 && r.chance(0.3)) wing(shuffle(all()), [size('vault')], { crumble: r.chance(0.3) });
    if (r.chance(Math.min(0.5, 0.22 + depth * 0.03))) wing(shuffle(all().filter(q => q.kind !== 'vault')), [size('shrine')]);

    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9; for (const o of occ) { bx0 = Math.min(bx0, o[0]); by0 = Math.min(by0, o[1]); bx1 = Math.max(bx1, o[2]); by1 = Math.max(by1, o[3]); }
    return { r, rects, circs, pill, rooms, stairs, pits, sky, pil, mats, arches, conns, routes, wings, spine, L, start: V.start, exit: V.exit, bossRoom: V.bossRoom, plan: seq.map(s => s.p.kind + (s.split ? (s.split.fork ? '<fork' : '<split') : s.run ? '<run' : '')), bbox: [bx0, by0, bx1, by1] };
  },

  // ---------------------------------------------------------------- the rock, the walls, the themes, who waits where
  finish(a, depth, seed, W, Hpx) {
    const { r, rects, circs, pill, rooms, stairs, pits, sky, pil, mats, spine, L, start, exit, bossRoom } = a, rows = Hpx / 32, X = start.x;
    const shuffle = q => { for (let i = q.length - 1; i > 0; i--) { const j = r.int(0, i); [q[i], q[j]] = [q[j], q[i]]; } return q; };
    // ---------- the rock: 16 px blocks ----------
    const solid = (x, y) => { for (const q of pill) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) return true; for (const q of rects) if (x >= q[0] && x < q[2] && y >= q[1] && y < q[3]) return false; for (const c of circs) if ((x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]) < c[2] * c[2]) return false; return true; };
    const bw = W / 16, bh = Hpx / 16, blk = new Uint8Array(bw * bh);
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
      const nearDoor = (x, y, m) => q.doors.some(d => Math.hypot(d.x - x, d.y - y) < m), avoided = (x, y) => q.avoid.some(o => x >= o[0] && x < o[2] && y >= o[1] && y < o[3]);
      if (!q.circ) for (const [x, y, sx, sy] of [[q.x0 + 14, q.y0 + 60, 1, 1], [q.x1 - 14, q.y0 + 60, -1, 1], [q.x0 + 14, q.y1 - 10, 1, -1], [q.x1 - 14, q.y1 - 10, -1, -1]])
        if (clearAt(x, y, 6) && !nearDoor(x, y, 52) && !avoided(x, y)) q.corners.push({ x, y, sx, sy });
      const fr = [];
      for (let y = q.y0 + 48 + 22; y < q.y1 - 12; y += 36) for (let x = q.x0 + 22; x < q.x1 - 14; x += 36) {
        const px = Math.round(x + r.range(-7, 7)), py = Math.round(y + r.range(-7, 7));
        if (clearAt(px, py, 13) && !nearDoor(px, py, 46) && !avoided(px, py)) fr.push({ x: px, y: py });
      }
      q.free = shuffle(q.nook ? fr.filter(f => !(f.x >= q.nook.x0 - 8 && f.x < q.nook.x1 + 8 && f.y < q.nook.y1 + 8)) : fr);
    }

    // ---------- the key's hiding place ----------
    const K = L.key, KQ = K && K.room !== undefined ? rooms[K.room] : null;
    if (K && KQ && (K.how === 'bones' || K.how === 'urn')) {
      // against the room's far wall, or in a corner: a heap of bones, or a huddle of urns with the key in one of them
      const spots = [], fyK = KQ.y0 + 48;
      for (const st of KQ.wallN) for (let x = st.x0 + 18; x <= st.x1 - 18; x += 8) spots.push({ x, y: st.y + 12 });
      for (const c of KQ.corners) spots.push({ x: c.x + c.sx * 6, y: c.y + c.sy * 4 });
      const ok = p => clearAt(p.x, p.y, 10) && !KQ.doors.some(d => Math.hypot(d.x - p.x, d.y - p.y) < 50) && p.y >= fyK + 8;
      const at = shuffle(spots.filter(ok))[0] || { x: Math.round(KQ.cx), y: Math.round(KQ.cy) };
      if (K.how === 'bones') { K.x = at.x; K.y = at.y; }
      else {
        const urns = [], offs = [[0, 0], [12, 2], [-11, 3], [5, 11], [-6, 12], [17, 12]].slice(0, r.int(4, 6));
        for (const [dx, dy] of offs) { const x = at.x + dx, y = at.y + dy; if (clearAt(x, y, 7)) urns.push({ x, y, v: r.int(0, 2) }); }
        if (!urns.length) urns.push({ x: at.x, y: at.y, v: 0 });
        const ku = r.pick(urns); ku.key = true; K.urns = urns; K.x = ku.x; K.y = ku.y;
      }
      KQ.avoid.push([K.x - 30, K.y - 24, K.x + 30, K.y + 20]); const rest = KQ.free.filter(f => Math.hypot(f.x - K.x, f.y - K.y) > 30); if (rest.length) KQ.free = rest;
    }
    if (K && KQ && K.how === 'dark') KQ.keyDark = true;

    // ---------- themes ----------
    // growth climbs a step a room toward the garden and falls away after it; some rooms are dark from the second floor on;
    // rot is nothing until the eighth floor, then creeps in room by room, full by about the thirteenth
    const gdn = spine.findIndex(q => q.kind === 'garden');
    for (let i = 0; i < spine.length; i++) {
      const q = spine[i];
      if (gdn >= 0) q.theme.growth = clamp(3 - Math.abs(i - gdn), 0, 3); else if (depth >= 3 && r.chance(0.2)) q.theme.growth = 1;
      q.theme.dark = q.kind === 'dark' || (depth >= 2 && ['pillars', 'hall', 'round', 'landing', 'crusher', 'ossuary'].includes(q.kind) && r.chance(Math.min(0.3, 0.05 * depth)));
    }
    const rotBase = depth < 8 ? 0 : Math.min(3, (depth - 7) * 0.5);    // (only really deep: patchy from the eighth floor, a room here and there, all swallowed by the thirteenth)
    for (const q of rooms) {
      if (!spine.includes(q)) { const host = q.next[0]; q.theme.growth = q.kind === 'chasm' ? Math.max(0, host.theme.growth - 1) : host.theme.growth; q.theme.dark = q.kind === 'dark' || (q.kind !== 'chasm' && q.kind !== 'shrine' && depth >= 2 && r.chance(0.25)); }
      if (q.keyDark) q.theme.dark = true;
      q.theme.rot = clamp(Math.round(rotBase + (rotBase > 0 ? r.range(-0.6, 0.6) : 0)), 0, 3);
      if (!q.theme.dark && q.kind !== 'exit') sky.push({ x: q.cx, y: q.cy, r: clamp(Math.min(q.x1 - q.x0, q.y1 - q.y0 - 48) * 0.62, 56, 250), k: q.kind === 'boss' ? 1 : q.kind === 'garden' ? 0.85 : q.kind === 'traps' ? 0.34 : q.kind === 'entry' ? 0.6 : q.kind === 'shrine' ? 0.7 : q.kind === 'shop' ? 0.85 : r.range(0.42, 0.62) });
    }

    // ---------- water: a low stretch of the floor under dark still water ----------
    // Now and then (more often deeper) one stretch of a floor lies low: in the lowest part of a room the flags are under black
    // water, shallower out from there to ankle-deep, then thin puddles in the mortar and damp stone; it may run on through a
    // doorway into the next room, and the rooms round it have damp patches. Only where: floor.flood = { basins: [{ x, y, R, L }],
    // ph (a slow wander), rooms, conns }; the depth at a point is the deepest basin's L - distance / R plus the wander (above 0
    // is water). Painted and waded in traps.js (Water).
    const WETK = new Set(['entry', 'pillars', 'hall', 'round', 'dark', 'ambush', 'fork', 'landing', 'key', 'vault', 'gate', 'exit', 'ossuary']);
    let flood = null;
    const fl = this.rng(seed + '/' + depth + '/flood');                       // (its own stream: the rest of the floor is as it was)
    if (fl() < (depth < 2 ? 0.25 : Math.min(0.6, 0.4 + depth * 0.02))) {
      const cand = spine.filter(q => WETK.has(q.kind) && q.kind !== 'entry' && (q.x1 - q.x0) * (q.y1 - q.y0 - 48) >= 26000);
      if (cand.length) {
        const q = fl.pick(cand), basins = [], fy = q.y0 + 48;
        // its lowest part: off toward a side or a corner of the room
        const ax = fl.chance(0.5) ? fl.range(0.12, 0.35) : fl.range(0.65, 0.88), ay = fl.range(0.35, 0.85);
        basins.push({ x: q.x0 + (q.x1 - q.x0) * ax, y: fy + (q.y1 - fy) * ay, R: fl.range(120, 160), L: fl.range(0.58, 0.76) });
        if (fl.chance(0.6)) basins.push({ x: q.x0 + (q.x1 - q.x0) * (1 - ax) * fl.range(0.8, 1.1), y: fy + (q.y1 - fy) * fl.range(0.3, 0.8), R: fl.range(70, 100), L: fl.range(0.25, 0.45) });
        const wetN = q.next.filter(n => WETK.has(n.kind));
        // a run: on through a doorway into a neighbour, a second pool there
        if (wetN.length && fl.chance(0.55)) { const n = fl.pick(wetN); basins.push({ x: fl.range(n.x0 + 40, n.x1 - 40), y: fl.range(n.y0 + 90, n.y1 - 30), R: fl.range(90, 130), L: fl.range(0.38, 0.6) }); }
        // damp patches (a puddle or two in the mortar) in the rooms round it, and fainter in the rooms round those
        const near = new Set([q]); for (const n of q.next) near.add(n);
        for (const n of q.next) for (const m of n.next) if (!near.has(m) && WETK.has(m.kind) && fl.chance(0.5)) { near.add(m); basins.push({ x: fl.range(m.x0 + 30, m.x1 - 30), y: fl.range(m.y0 + 70, m.y1 - 20), R: fl.range(50, 70), L: fl.range(-0.05, 0.12) }); }
        for (const n of wetN) for (let k = 0, k1 = fl.int(1, 3); k < k1; k++) basins.push({ x: fl.range(n.x0 + 30, n.x1 - 30), y: fl.range(n.y0 + 70, n.y1 - 20), R: fl.range(55, 85), L: fl.range(0.06, 0.24) });
        const ok = new Set(rooms.filter(m => WETK.has(m.kind)).map(m => m.id));
        flood = { basins, ph: [fl.range(0, 6.3), fl.range(0, 6.3), fl.range(0, 6.3), fl.range(0, 6.3)], rooms: [...ok], room: q.id, conns: a.conns.filter(k => ok.has(k.a.id) && ok.has(k.b.id)).map(k => [k.x0, k.y0, k.x1, k.y1]) };
        q.flooded = true;
      }
    }

    // ---------- who is waiting in each room ----------
    for (const q of rooms) {
      let b = this.budget(depth, (q.x1 - q.x0) * (q.y1 - q.y0 - 48), q.kind) * (q.hard ? 1.45 : 1) + r.range(-0.4, 0.6); const list = [];
      let spots = q.free.filter(f => !q.doors.some(d => Math.hypot(d.x - f.x, d.y - f.y) < 70) && Math.hypot(f.x - start.x, f.y - start.y) > 120);
      if (q.kind === 'bridge') spots = q.free.filter(f => !q.doors.some(d => Math.hypot(d.x - f.x, d.y - f.y) < 40) && (f.y < q.ledges.yN || f.y > q.ledges.yS)).sort((a, b) => b.y - a.y);   // (the ledges; the near one's last: they come up behind him)
      const can = this.bestiary.filter(e => e.min <= depth);
      while (b >= 1 && spots.length && can.length && list.length < 9) {
        const ok = can.filter(e => e.cost <= b + 0.3); if (!ok.length) break;
        let t = r() * ok.reduce((s, e) => s + e.w(depth), 0), e = ok[0]; for (const o of ok) { t -= o.w(depth); if (t <= 0) { e = o; break; } }
        const at = spots.pop(); list.push({ name: e.name, make: e.make, x: at.x, y: at.y }); b -= e.cost;
      }
      if (q.kind === 'bridge') { const k = Math.min(list.length - 1, list.length > 2 ? 2 : 1); list.sort((a, b) => b.y - a.y); for (let i = 0; i < list.length; i++) if (i < k && list[i].y > q.ledges.yS) list[i].rear = true; }
      if (q.kind === 'ruin' && depth >= 4 && r.chance(0.65)) { const g = this.bestiary.find(e => e.name === 'gullet'), f = q.free.filter(f => f.y < q.ledges.yN).sort((a, b) => Math.abs(a.x - q.cx) - Math.abs(b.x - q.cx)).pop(); if (g && f) list.push({ name: g.name, make: g.make, x: f.x, y: f.y }); }
      if (q.kind === 'boss' && this.bosses.length) { const bs = this.bosses[(depth / 4 - 1) % this.bosses.length | 0]; list.push({ name: bs.name, make: bs.make, x: q.aisle, y: q.y0 + 380, boss: true }); }
      for (const f of this.hooks.spawn) f(q, r, list);
      q.spawns = q.safe ? [] : list;                                                         // (a safe room stays empty, whatever was added)
    }
    // the key's carrier: the strongest that waits in its room (the last spawned of the heaviest kind); none, and it lies under bones
    if (K && K.how === 'elite') {
      const q = rooms[K.room], rank = s => ({ brute: 9, monolith: 5, bloater: 2, gullet: 2 }[s.name] || 1), c = q.spawns.filter(s => !s.boss).sort((a, b) => rank(b) - rank(a))[0];
      if (c) { K.x = c.x; K.y = c.y; K.carrier = { name: c.name, x: c.x, y: c.y }; c.keyed = true; }
      else { K.how = 'bones'; const f = q.free[0] || { x: Math.round(q.cx), y: Math.round(q.cy) }; K.x = f.x; K.y = f.y; }
    }

    // ---------- floor materials at the tile corners ----------
    const VW = W / 32 + 1, VH = rows + 1, mg = new Uint8Array(VW * VH);
    for (const [x0, y0, x1, y1, m] of mats) for (let vy = Math.ceil(y0 / 32); vy <= Math.floor(y1 / 32); vy++) for (let vx = Math.ceil(x0 / 32); vx <= Math.floor(x1 / 32); vx++) mg[vy * VW + vx] = m;
    for (const q of rooms) if (q.theme.growth >= 2 && q.kind !== 'traps') for (let vy = Math.ceil(q.y0 / 32); vy <= Math.floor(q.y1 / 32); vy++) for (let vx = Math.ceil(q.x0 / 32); vx <= Math.floor(q.x1 / 32); vx++) if (!mg[vy * VW + vx]) mg[vy * VW + vx] = 2;

    const floor = { depth, seed, rooms, spine, start, exit, boss: !!bossRoom, plan: a.plan, w: W, h: Hpx, arches: a.arches, logic: L, routes: a.routes, wings: a.wings, conns: a.conns, flood, grid: { bw, bh, blk, floorAt, voidAt, clearAt } };
    const amb = Math.round(88 - Math.min(18, depth * 1.6));
    return {
      cols: W / 32, rows, px: start.x, py: start.y, logic: L, floor,
      arena: { ambient: `rgb(${amb},${amb - 2},${amb + 4})`, torches: [], trees: [], rocks: [], bones: [], decor: [], flat: 0, tufts: 0, mat: (vx, vy) => mg[clamp(vy, 0, VH - 1) * VW + clamp(vx, 0, VW - 1)],
        dungeon: { solid, wallH, stairs, pilasters: pil, pits, sky, floor, pillars: pill } },
    };
  },

  // ---------------------------------------------------------------- the ruin's floor
  // What is left standing between its two ledges (yN: the north ledge's edge, yS: the south's): the tops of the piers the floor
  // was laid on, each a leap from the last (edge to edge 12 px up to gmax, more deeper down: 24 on the third floor, 38 by the
  // ninth), climbing north from the south door with now and then a step sideways. Then a side island or two off the way (a
  // chest, the key), a twin here and there beside a pier of the way, and some piers cracked through: they fall a moment after
  // he lands (Ruins in traps.js). None that the way across needs is cracked: the way is checked with every cracked one gone,
  // and from every pier still standing the far ledge can be reached. Returns { land, isles, links }: land for the pit (each
  // pier a few rects, its edges chipped), isles [{ x, y, x0, y0, x1, y1, crumble, side, twin }], links (centre to centre,
  // the way across: Gen.check walks them as if they were floor)
  ruinLayout(r, x0, x1, yN, yS, aisle, depth) {
    const gmin = 12, dist = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
    const rect = (cx, cy, w, h) => { const a = Math.round(cx - w / 2), b = Math.round(cy - h / 2); return { x0: a, y0: b, x1: a + w, y1: b + h }; };
    const S = { x0, y0: yS, x1, y1: yS + 48, ledge: 'S' }, N = { x0, y0: yN - 48, x1, y1: yN, ledge: 'N' };
    const sizeAt = () => depth >= 4 && r.chance(0.12 + depth * 0.02) ? [r.pick([18, 20, 22]), r.pick([16, 18, 20])] : [r.pick([26, 30, 34, 40, 46]), r.pick([22, 26, 30, 34])];
    let best = null;
    for (let att = 0; att < 60 && !best; att++) {
      const g1 = att < 40 ? clamp(18 + depth * 2.2, 22, 38) : 22, isles = []; let cur = { x0: aisle - 20, y0: yS, x1: aisle + 20, y1: yS + 48 }, guard = 0;
      while (cur.y0 - yN > g1 && guard++ < 40) {
        const [w, h] = sizeAt(), side = isles.length > 0 && r.chance(0.26), g = r.range(gmin + 3, g1);
        let cx, cy;
        if (side) { const s = r.chance(0.5) ? 1 : -1; cx = s > 0 ? cur.x1 + g + w / 2 : cur.x0 - g - w / 2; cy = (cur.y0 + cur.y1) / 2 - r.range(0, 8); }
        else { cx = (cur.x0 + cur.x1) / 2 + r.range(-36, 36); cy = cur.y0 - g - h / 2; }
        cx = clamp(cx, x0 + 20 + w / 2, x1 - 20 - w / 2);
        if (!side && cy - h / 2 - yN < gmin + 6) cy = yN + r.range(gmin + 2, g1 - 2) + h / 2;        // (the last pier: a leap short of the north ledge)
        const isl = rect(cx, cy, w, h), d = dist(isl, cur);
        if (d > g1 || d < 8 || isl.y0 < yN + 8 || isl.y1 > yS - 8 || isles.some(o => o !== cur && dist(o, isl) < gmin)) continue;
        isles.push(isl); cur = isl;
      }
      if (cur.y0 - yN > g1 || isles.length < 2) continue;
      const way = isles.slice();
      // twins beside a pier of the way (either may be the cracked one), side islands off it
      for (let i = 0; i < way.length; i++) {
        if (!r.chance(depth >= 3 ? 0.35 : 0.15)) continue;
        const a = i ? way[i - 1] : S, b = way[i + 1] || N, o = way[i], [w, h] = sizeAt(), s = r.chance(0.5) ? 1 : -1, g = r.range(gmin + 2, g1 - 4);
        const isl = rect(s > 0 ? o.x1 + g + w / 2 : o.x0 - g - w / 2, (o.y0 + o.y1) / 2 + r.range(-6, 6), w, h);
        if (isl.x0 < x0 + 20 || isl.x1 > x1 - 20 || isl.y0 < yN + 8 || isl.y1 > yS - 8 || dist(isl, a) > g1 || dist(isl, b) > g1 || isles.some(q => q !== o && dist(q, isl) < gmin)) continue;
        isl.twin = true; isles.push(isl);
      }
      for (let k = 0, n = r.int(1, 2); k < n; k++) for (let t = 0; t < 12; t++) {
        const o = r.pick(way), [w, h] = [r.pick([28, 34, 40]), r.pick([26, 30])], s = r.chance(0.5) ? 1 : -1, g = r.range(gmin + 4, g1);
        const isl = rect(s > 0 ? o.x1 + g + w / 2 : o.x0 - g - w / 2, (o.y0 + o.y1) / 2 + r.range(-8, 8), w, h);
        if (isl.x0 < x0 + 16 || isl.x1 > x1 - 16 || isl.y0 < yN + 30 || isl.y1 > yS - 30 || isles.some(q => q !== o && dist(q, isl) < gmin + 6)) continue;
        isl.side = true; isles.push(isl); break;
      }
      // which may crack: none the crossing needs (from the south ledge to the north, and back from every pier left standing)
      const nodes = [S, N].concat(isles), reach = gone => {
        const seen = new Set([N]), q = [N];
        while (q.length) { const a = q.pop(); for (const b of nodes) if (!seen.has(b) && !gone.has(b) && dist(a, b) <= g1 + 1) { seen.add(b); q.push(b); } }
        return nodes.every(b => gone.has(b) || seen.has(b));
      };
      if (!reach(new Set())) continue;
      const gone = new Set(), want = depth < 2 ? 0 : depth < 4 ? r.int(1, 2) : r.int(2, 4);
      for (const o of r.chance(0.5) ? isles.slice().reverse() : isles.slice()) {
        if (gone.size >= want || o.side) continue;
        gone.add(o); if (!reach(gone)) gone.delete(o);
      }
      for (const o of gone) o.crumble = true;
      best = { isles, way, g1 };
    }
    const land = [], links = [], isles = [];
    if (!best) {                                                       // (never yet: a plain span of piers up the aisle)
      for (let y = yS - 34; y > yN + 30; y -= 44) best = best || { isles: [], way: [] }, best.isles.push(rect(aisle, y, 40, 28)), best.way.push(best.isles[best.isles.length - 1]);
      best.g1 = 22;
    }
    // each pier as land: its top, chipped (a notch out of a corner, a lip of broken flags on a side)
    for (const o of best.isles) {
      const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, w = o.x1 - o.x0, h = o.y1 - o.y0, ch = Math.min(5, Math.floor(Math.min(w, h) / 5));
      const cut = r.int(0, 3);                                                                      // the corner that has broken away
      land.push([o.x0 + (cut === 0 || cut === 2 ? ch : 0), o.y0, o.x1 - (cut === 1 || cut === 3 ? ch : 0), o.y1]);
      land.push([o.x0, o.y0 + (cut <= 1 ? ch : 0), o.x1, o.y1 - (cut >= 2 ? ch : 0)]);
      if (w >= 30 && r.chance(0.6)) { const a = o.x0 + r.int(4, w - 14); land.push([a, o.y1, a + r.int(6, 10), o.y1 + r.int(2, 3)]); }
      isles.push({ x: Math.round(cx), y: Math.round(cy), x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, crumble: !!o.crumble, side: !!o.side, twin: !!o.twin, tiny: w < 24 });
    }
    // the ledges' edges broken back and forth
    for (let x = x0 + r.int(0, 20); x < x1 - 12; x += r.int(18, 40)) { const w = r.int(8, 18); if (r.chance(0.6)) land.push([x, yN, Math.min(x1, x + w), yN + r.int(2, 6)]); }
    for (let x = x0 + r.int(0, 20); x < x1 - 12; x += r.int(18, 40)) { const w = r.int(8, 18); if (r.chance(0.6)) land.push([x, yS - r.int(2, 6), Math.min(x1, x + w), yS]); }
    // the way across, for Gen.check: centre to centre along the chain, and out to the side islands
    const ctr = o => [Math.round((o.x0 + o.x1) / 2), Math.round((o.y0 + o.y1) / 2)];
    let a = [aisle, yS + 8];
    for (const o of best.way) { const b = ctr(o); links.push([a[0], a[1], b[0], b[1]]); a = b; }
    links.push([a[0], a[1], a[0], yN - 8]);
    for (const o of best.isles) if (!best.way.includes(o)) { const b = ctr(o); let m = null, md = 1e9; for (const w of best.way) { const d = dist(o, w); if (d < md) { md = d; m = w; } } if (m) links.push(ctr(m).concat(b)); }
    return { land, isles, links, gmax: best.g1 };
  },

  // ---------------------------------------------------------------- is a floor sound?
  // Flood the walkable floor on an 8 px grid (the collapsed stair shut, a crumbling wall counted open: it can be broken):
  //  * with the gate shut the key must be reachable from the start and the exit must not; with it open, the exit and every room
  //  * every split's ways rejoin: each long way, with the other ways of that split walled off, still leads from A to B, and with
  //    its own first passage walled off its rooms are still reached (from the far end: the way is a loop, not a dead end). The
  //    short way of a fork is closed by the collapse: with the long ways walled off, B must not be reached from A
  //  * every wing is a deliberate dead end: with its host walled off, nothing outside it can be reached from it
  //  * rooms keep rock between them, and a passage or stair touches only the two rooms it joins
  // Returns null if sound, else what is wrong.
  check(d) {
    const F = d.floor, G = F.grid, L = d.logic, cs = 8, gw = F.w / cs, gh = F.h / cs, base = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const x = gx * cs + 4, y = gy * cs + 4;
      // (room for a body: clear a little either side and above and below, not merely an open pixel)
      if (!G.floorAt(x, y) || !G.floorAt(x - 6, y) || !G.floorAt(x + 6, y) || !G.floorAt(x, y - 4) || !G.floorAt(x, y + 4) || G.voidAt(x - 4, y) || G.voidAt(x + 4, y) || G.voidAt(x, y - 4) || G.voidAt(x, y + 4)) continue;
      if (L.collapse && x >= L.collapse.x0 && x < L.collapse.x1 && y >= L.collapse.y - 66 && y < L.collapse.y + 13) continue;
      base[gy * gw + gx] = 1;
    }
    // a ruin: the way across (leaps from pier to pier) counted as floor
    for (const p of d.arena.dungeon.pits || []) for (const [ax, ay, bx, by] of p.links || []) { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 4); for (let k = 0; k <= n; k++) { const gx = (lerp(ax, bx, k / n) / cs) | 0, gy = (lerp(ay, by, k / n) / cs) | 0; base[gy * gw + gx] = base[gy * gw + gx + 1] = base[(gy + 1) * gw + gx] = 1; } }
    const flood = (gate, block = [], from = F.start) => {
      const okM = base.slice();
      const wall = (x0, y0, x1, y1) => { for (let gy = Math.max(0, Math.floor(y0 / cs)); gy < Math.min(gh, Math.ceil(y1 / cs)); gy++) for (let gx = Math.max(0, Math.floor(x0 / cs)); gx < Math.min(gw, Math.ceil(x1 / cs)); gx++) okM[gy * gw + gx] = 0; };
      if (!gate && L.door) wall(L.door.x, L.door.y - 48, L.door.x + 64, L.door.y);
      for (const b of block) wall(b[0], b[1], b[2], b[3]);
      const seen = new Uint8Array(gw * gh), q = [], s = ((from.y / cs) | 0) * gw + ((from.x / cs) | 0);
      if (!okM[s]) return seen; seen[s] = 1; q.push(s);
      while (q.length) { const i = q.pop(), x = i % gw, y = (i / gw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue; const j = ny * gw + nx; if (!seen[j] && okM[j]) { seen[j] = 1; q.push(j); } } }
      return seen;
    };
    const at = (seen, x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (seen[(((y / cs) | 0) + dy) * gw + ((x / cs) | 0) + dx]) return true; return false; };
    const pt = q => q.free[0] || { x: Math.round(q.cx), y: Math.round((q.y0 + 48 + q.y1) / 2) };
    const box = q => [q.x0, q.y0, q.x1, q.y1], cbox = k => [k.x0, k.y0, k.x1, k.y1];
    const shut = flood(false), opened = flood(true); this._seen = { shut, opened, cs, gw };
    if (!shut[((F.start.y / cs) | 0) * gw + ((F.start.x / cs) | 0)]) return 'the start is not on floor';
    if (L.key && !at(shut, L.key.x, L.key.y)) return 'the key cannot be reached before the gate';
    if (L.door && at(shut, F.exit.x, F.exit.y + 14)) return 'the exit can be reached without the gate';
    if (!at(opened, F.exit.x, F.exit.y + 14)) return 'the exit cannot be reached';
    for (const q of F.rooms) { if (!q.free.length) { if (q.kind !== 'chasm' && q.kind !== 'traps' && q.kind !== 'crusher') return 'room ' + q.id + ' (' + q.kind + ') has no free floor'; continue; } if (!at(opened, q.free[0].x, q.free[0].y)) return 'room ' + q.id + ' (' + q.kind + ') cannot be reached'; }
    for (const q of F.rooms) if (!q.wallN.length && q.kind !== 'boss') return 'room ' + q.id + ' (' + q.kind + ') has no far wall';
    for (const a of F.rooms) for (const b of F.rooms) if (a.id < b.id && a.x0 - 32 < b.x1 && a.x1 + 32 > b.x0 && a.y0 - 32 < b.y1 && a.y1 + 32 > b.y0) return 'rooms ' + a.id + ' and ' + b.id + ' run into each other';
    for (const k of F.conns || []) for (const q of F.rooms) if (q !== k.a && q !== k.b && k.x0 - 24 < q.x1 && k.x1 + 24 > q.x0 && k.y0 - 24 < q.y1 && k.y1 + 24 > q.y0) return 'the way from ' + k.a.id + ' to ' + k.b.id + ' runs into room ' + q.id;
    for (const q of F.rooms) for (const d of q.doors) { const x = d.dir === 'e' ? d.x - 8 : d.dir === 'w' ? d.x + 8 : d.x, y = d.dir === 's' ? d.y - 8 : d.dir === 'n' ? d.y + 8 : d.y; if (!at(opened, x, y)) return 'a doorway of room ' + q.id + ' (' + q.kind + ') leads nowhere'; }
    for (const R of F.routes || []) for (let i = 0; i < R.ways.length; i++) {
      const w = R.ways[i], others = R.ways.filter((o, j) => j !== i).flatMap(o => o.rooms.map(box).concat(o.conns.map(cbox)));
      if (R.loop) { const s = flood(true, [cbox(w.conns[0])], pt(R.a)); if (!w.rooms.every(q => at(s, pt(q).x, pt(q).y))) return 'the side loop off room ' + R.a.id + ' does not come back'; continue; }
      const s = flood(true, others, pt(R.a)), ok = at(s, pt(R.b).x, pt(R.b).y);
      if (w.closed) { if (ok) return 'the fallen stair from room ' + R.a.id + ' leaves the way open'; continue; }
      if (!ok) return 'way ' + i + ' from room ' + R.a.id + ' does not come to room ' + R.b.id;
      if (w.rooms.length && !w.short) { const s2 = flood(true, [cbox(w.conns[0])], pt(R.b)); if (!w.rooms.every(q => at(s2, pt(q).x, pt(q).y))) return 'way ' + i + ' from room ' + R.a.id + ' is a dead end'; }
    }
    for (const Wg of F.wings || []) {
      const s = flood(true, [box(Wg.host)], pt(Wg.rooms[0]));
      if (!Wg.rooms.every(q => at(s, pt(q).x, pt(q).y))) return 'the wing off room ' + Wg.host.id + ' is cut in two';
      for (const q of F.rooms) if (!Wg.rooms.includes(q) && q !== Wg.host && q.free.length && at(s, q.free[0].x, q.free[0].y)) return 'the wing off room ' + Wg.host.id + ' leads on to room ' + q.id;
      if (at(s, F.start.x, F.start.y) || at(s, F.exit.x, F.exit.y + 14)) return 'the wing off room ' + Wg.host.id + ' is not a dead end';
    }
    return null;
  },
  // many seeds at several depths; returns { floors, bad: [[seed, depth, why]...], kinds, shapes: how often each layout feature turned up }
  verify(seeds = 200, depths = [1, 2, 3, 4, 6, 9, 12]) {
    const bad = [], kinds = {}, shapes = { split: 0, fork: 0, loop: 0, twoWays: 0, run: 0, wing2: 0, crumble: 0, shrine: 0, keyOnWay: 0 }; let floors = 0, ms = 0, maxH = 0, maxW = 0, area = 0, maxA = 0;
    for (let s = 0; s < seeds; s++) for (const dp of depths) {
      const t = performance.now(); let d; try { d = this.build(dp, 'v' + s); } catch (e) { bad.push(['v' + s, dp, 'threw: ' + e.message]); continue; }
      const why = this.check(d); ms += performance.now() - t; floors++; maxH = Math.max(maxH, d.floor.h); maxW = Math.max(maxW, d.floor.w); area += d.floor.w * d.floor.h; maxA = Math.max(maxA, d.floor.w * d.floor.h);
      if (why) bad.push(['v' + s, dp, why]);
      for (const q of d.floor.rooms) kinds[q.kind] = (kinds[q.kind] || 0) + 1;
      const F = d.floor;
      for (const R of F.routes) { if (R.loop) shapes.loop++; else if (R.fork) shapes.fork++; else shapes.split++; if (R.ways.length > 2) shapes.twoWays++; if (R.ways.some(w => w.rooms.some(q => q.kind === 'key'))) shapes.keyOnWay++; }
      shapes.run += F.rooms.filter(q => q.run).length; shapes.wing2 += F.wings.filter(w => w.rooms.length > 1).length; shapes.crumble += F.wings.filter(w => w.crumble).length; shapes.shrine += F.rooms.filter(q => q.kind === 'shrine').length;
    }
    return { floors, bad, kinds, shapes, msPerFloor: +(ms / floors).toFixed(2), maxH, maxW, meanMpx: +(area / floors / 1e6).toFixed(2), maxMpx: +(maxA / 1e6).toFixed(2) };
  },
  // ---------------------------------------------------------------- is the floor as built (props, chests, traps and all) what it looks like?
  // Gen.check reads the plan; this reads the arena the knight actually walks: the collision mask after every hook has run.
  // A flood over a 2 px grid of the places his body fits (r 6: the mask's eight probes), the gate, grates and crumbling walls
  // counted open (they open), the drops not, but a leap (a roll over a gap, up to `leap` px) joins two edges. Then:
  //  * everything he has to get to: every room (some free floor of it), every doorway, the key (or what hides it), the gate,
  //    the stair out, every chest, the shrines, the shop's counter; and the islands of a ruin
  //  * pockets: open floor (nothing drawn there that stops him: no wall, prop, pit) that his body never covers. A pocket is
  //    floor that looks walkable and is not: a gap too narrow between two things, a corner a prop has sealed, a ledge cut off
  // Returns { bad: [what, x, y]..., pockets: [[x, y, px]...], ms }
  audit(G, o = {}) {
    const t0 = performance.now(), A = G.arena, F = this.floor, L = G.dl && G.dl.s, cs = 2, gw = Math.ceil(A.w / cs), gh = Math.ceil(A.h / cs), r = o.r || 6, LEAP = o.leap || 50;
    const M = A.mask, w = A.w, OPEN = { 0: 1, 3: 1, 5: 1, 6: 1, 7: 1 };          // (gate, crumbling wall, crusher, grate: they open)
    const solidK = (x, y) => { x |= 0; y |= 0; return x < 0 || y < 0 || x >= w || y >= A.h || !OPEN[M[y * w + x]]; };
    const blk = (x, y) => { for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r * 0.6], [0, r * 0.6], [-r * 0.7, -r * 0.4], [r * 0.7, -r * 0.4], [-r * 0.7, r * 0.4], [r * 0.7, r * 0.4]]) if (solidK(x + ox, y + oy)) return true; return false; };
    const deep = (x, y) => A.pitM && A.pitAt(x, y) && A.pitAt(x - 2, y) && A.pitAt(x + 2, y) && A.pitAt(x, y - 2) && A.pitAt(x, y + 2);
    const stand = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const x = gx * cs + 1, y = gy * cs + 1; if (!blk(x, y) && !deep(x, y) && !(this.extraVoid && this.extraVoid(x, y))) stand[gy * gw + gx] = 1; }
    const seen = new Uint8Array(gw * gh), q = [], idx = (x, y) => ((y / cs) | 0) * gw + ((x / cs) | 0);
    const push = i => { if (i >= 0 && i < seen.length && stand[i] && !seen[i]) { seen[i] = 1; q.push(i); } };
    const near = (x, y, m = 2) => { let best = -1, bd = 1e9; for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) { const i = idx(x + dx * cs, y + dy * cs); if (i >= 0 && i < stand.length && stand[i] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; } } return best; };
    const s0 = near(F.start.x, F.start.y, 4); if (s0 >= 0) push(s0);
    const DIRS = []; for (let k = 0; k < 16; k++) DIRS.push([Math.cos(k * TAU / 16), Math.sin(k * TAU / 16)]);
    while (q.length) {
      const i = q.pop(), gx = i % gw, gy = (i / gw) | 0;
      if (gx > 0) push(i - 1); if (gx < gw - 1) push(i + 1); if (gy > 0) push(i - gw); if (gy < gh - 1) push(i + gw);
      const x = gx * cs + 1, y = gy * cs + 1;
      if (A.pitM && A.pitNear(x, y, 7)) for (const [dx, dy] of DIRS) {
        if (!A.pitAt(x + dx * 8, y + dy * 8) && !A.pitAt(x + dx * 12, y + dy * 12)) continue;
        for (let d = 14; d <= LEAP; d += 2) { const j = idx(x + dx * d, y + dy * d); if (stand[j] && !A.pitNear(x + dx * d, y + dy * d, 3)) { push(j); break; } }
      }
    }
    const bad = [], reach = (x, y, m = 3) => { for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) { const i = idx(x + dx * cs, y + dy * cs); if (i >= 0 && i < seen.length && seen[i]) return true; } return false; };
    const need = (what, x, y, m) => { if (!reach(x, y, m)) bad.push([what, Math.round(x), Math.round(y)]); };
    need('the exit', F.exit.x, F.exit.y + 6, 5);
    if (L && !L.key.none && !L.key.taken) need('the key', L.key.x, L.key.y, 6);
    if (L && !L.door.none) need('the gate', L.door.x + 32, L.door.y + 14, 6);
    for (const R of F.rooms) {
      if (R.kind !== 'boss' && !(R.free || []).some(f => reach(f.x, f.y, 4)) && !(R.isles || []).length) bad.push(['room ' + R.id + ' (' + R.kind + ')', Math.round(R.cx), Math.round(R.cy)]);
      for (const d of R.doors) { const x = d.dir === 'e' ? d.x - 9 : d.dir === 'w' ? d.x + 9 : d.x, y = d.dir === 's' ? d.y - 7 : d.dir === 'n' ? d.y + 7 : d.y + 12; need('a doorway of room ' + R.id + ' (' + R.kind + ', ' + d.dir + ')', x, y, 6); }
      for (const s of R.isles || []) need('an island of room ' + R.id, s.x, s.y, 4);
      if (R.shop) for (const p of R.wares || []) need('a ware of the shop', p.x, p.y + 6, 6);
    }
    if (typeof Loot !== 'undefined' && Loot.field && Loot.field.A === A) for (const ch of Loot.field.chests) need('a chest', ch.x, ch.y + 9, 6);
    if (typeof Shrines !== 'undefined') for (const s of Shrines.list || []) need('a shrine', s.x, s.y + 9, 6);
    for (const h of (G.dl && G.dl.hides) || []) need('the key\'s hiding place (' + h.how + ')', h.x, h.y + (h.how === 'urn' ? 9 : 2), 7);
    // pockets: open floor no part of him ever covers
    const pockets = [];
    if (o.pockets !== false) {
      const cov = new Uint8Array(gw * gh), R2 = Math.ceil((r + 1) / cs);
      for (let i = 0; i < seen.length; i++) if (seen[i]) { const gx = i % gw, gy = (i / gw) | 0; for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) { const x = gx + dx, y = gy + dy; if (x >= 0 && y >= 0 && x < gw && y < gh && dx * dx * 0.7 + dy * dy * 1.6 <= R2 * R2 + 1) cov[y * gw + x] = 1; } }
      // (floor tucked behind a prop - a crate in a corner, a heap of bones - is hidden by it: not a pocket)
      const prop = new Uint8Array(gw * gh); for (let y = 0; y < A.h; y += 2) for (let x = 0; x < A.w; x += 2) if (M[y * w + x] === 2) for (let dy = -6; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const gx = (x >> 1) + dx, gy = (y >> 1) + dy; if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) prop[gy * gw + gx] = 1; }
      const floorish = (gx, gy) => { const x = gx * cs + 1, y = gy * cs + 1; return !prop[gy * gw + gx] && !F.rooms.some(q => q.nook && x >= q.nook.x0 && x < q.nook.x1 + 4 && y >= q.nook.y0 && y < q.nook.y1) && !solidK(x, y) && !(A.pitM && A.pitAt(x, y)) && !(this.extraVoid && this.extraVoid(x, y)) && !!this.roomAt(x, y); };
      const done = new Uint8Array(gw * gh);
      for (let i = 0; i < cov.length; i++) {
        if (cov[i] || done[i]) continue; const gx = i % gw, gy = (i / gw) | 0; if (!floorish(gx, gy)) continue;
        const st = [i]; done[i] = 1; let n = 0, sx = 0, sy = 0;
        while (st.length) { const j = st.pop(), x = j % gw, y = (j / gw) | 0; n++; sx += x; sy += y; for (const k of [j - 1, j + 1, j - gw, j + gw]) { const kx = k % gw, ky = (k / gw) | 0; if (k >= 0 && k < cov.length && !done[k] && !cov[k] && Math.abs(kx - x) <= 1 && floorish(kx, ky)) { done[k] = 1; st.push(k); } } }
        if (n * cs * cs >= (o.minPocket || 120)) pockets.push([Math.round(sx / n * cs), Math.round(sy / n * cs), n * cs * cs]);
      }
    }
    this._audit = { seen, stand, cs, gw };
    return { bad, pockets, ms: Math.round(performance.now() - t0) };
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
  // one sleeper's senses, once a step; true if it roused its room. (The plain fallback: src/ai.js replaces this with the
  // sight cone, hearing and the startle, and `wake` with one that rouses them a beat apart.)
  sleeper(G, q, e, dt) {
    const P = G.player;
    if (e.hp < e.maxHp) { this.wake(G, q); return true; }                                               // struck in its sleep
    if (P.alive && Math.hypot(P.x - e.x, P.y - e.y) < 150 && this.los(G.arena, e.x, e.y - 4, P.x, P.y - 4)) { this.wake(G, q); return true; }   // it has seen him
    if (e.pace) {                                                                                       // walking its beat
      const p = e.pace, t = p.to ? p.b : p.a, d2 = Math.hypot(t.x - e.x, t.y - e.y);
      if (p.wait > 0) p.wait -= dt; else if (d2 < 5) { p.to = 1 - p.to; p.wait = rr(1.2, 3.5); } else { const a = Math.atan2(t.y - e.y, t.x - e.x); e.vx = Math.cos(a) * 24; e.vy = Math.sin(a) * 24; e.face = a; }
    }
    return false;
  },
  update(G, dt) {
    const F = this.floor; if (!F) return; const P = G.player, A = G.arena, here = this.roomAt(P.x, P.y);
    if (here && !here.entered && P.alive) { here.entered = true; this.wake(G, here, 'enter'); for (const f of this.hooks.enter) f(here); }
    for (const q of F.rooms) {
      if (q.cleared) continue;
      let alive = 0, noise = false;
      for (const e of q.enemies) {
        if (e.dead) { if (!e.counted) { e.counted = true; noise = e; } continue; }
        alive++;
        if (e.hidden || !e.asleep) continue;
        if (this.sleeper(G, q, e, dt)) break;                                                             // (src/ai.js: its senses)
      }
      // a fight is heard next door: the neighbours stir a little later
      // (a death is loud: they come; src/ai.js also sets heardT, heardLoud for a heavy blow or a kill next door)
      if (noise) { if (typeof AI !== 'undefined' && AI.carry) AI.carry(G, q, noise.x, noise.y); else for (const n of q.next) if (!n.cleared && !(n.heardT > 0) && n.enemies.some(e => e.asleep && !e.dead && !e.boss)) n.heardT = rr(1.0, 2.6); }
      if (q.heardT > 0) { q.heardT -= dt; if (q.heardT <= 0) { q.heardT = -1; if (q.heardLoud || rnd() < 0.8) this.wake(G, q, 'cry', null, q.heardFrom); q.heardLoud = false; } }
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
Gen.hooks.paint.push((arena, floor, L) => Gen.paint(arena, floor, L), (arena, floor, L) => Furnish.paint(arena, floor, L), (arena, floor, L) => Water.paint(arena, floor, L));
Gen.hooks.build.push((arena, floor) => Furnish.build(arena, floor));          // (before the props: they keep off what stands here)
// a safe room (the shop) holds no chest: the loot is placed as if it were not there (Loot.build wrapped once, from here)
Gen.hooks.build.push(() => {
  if (typeof Loot === 'undefined' || !Loot.build || Loot.build._safe) return;
  const b = Loot.build, f = function (A, floor, rng) { if (!floor || !floor.rooms || !floor.rooms.some(q => q.safe)) return b.apply(this, arguments); const F2 = Object.assign({}, floor, { rooms: floor.rooms.filter(q => !q.safe), spine: (floor.spine || floor.rooms).filter(q => !q.safe) }); return b.call(this, A, F2, rng); };
  f._safe = true; Loot.build = f;
});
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
Gen.walker = function (G, { S, press, aimAt }, opt = {}) {
  const W = { F: null, goals: [], dist: null, t: 0, plan: -1, nextA: 0, last: null, stuckT: 0, log: [] }, cs = 8;
  const fitsAt = (A, x, y, r) => { const M = A.mask, w = A.w; for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r * 0.6], [0, r * 0.6], [-r * 0.7, -r * 0.4], [r * 0.7, -r * 0.4], [-r * 0.7, r * 0.4], [r * 0.7, r * 0.4]]) { const xx = (x + ox) | 0, yy = (y + oy) | 0; if (xx < 0 || yy < 0 || xx >= w || yy >= A.h) return false; const v = M[yy * w + xx]; if (v && v !== 6 && v !== 5) return false; } return true; };
  const field = (A, tx, ty) => {
    const gw = Math.ceil(A.w / cs), gh = Math.ceil(A.h / cs), D = new Float32Array(gw * gh).fill(1e9), open = new Uint8Array(gw * gh);
    // a gap in a bridge (deck on both sides of it within a few pixels) is open too, at a cost: he rolls over it
    const deck = (x, y) => !!A.brM && x >= 0 && y >= 0 && x < A.w && y < A.h && A.brM[(y | 0) * A.w + (x | 0)] === 1;
    const gap = (x, y) => (deck(x, y - 9) && deck(x, y + 9)) || (deck(x - 9, y) && deck(x + 9, y)) || (deck(x, y - 12) && deck(x, y + 6)) || (deck(x, y - 6) && deck(x, y + 12));
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const x = gx * cs + 4, y = gy * cs + 4; open[gy * gw + gx] = !fitsAt(A, x, y, 7) ? 0 : !A.pitNear(x, y, 4) ? 1 : gap(x, y) ? 2 : 0; }
    // leaps: from the edge of a drop, straight over it to ground again 3 to 5 cells on (a ruin's piers)
    const jumps = new Map();
    if (A.pitM) for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const i = gy * gw + gx; if (open[i] !== 1) continue; const x = gx * cs + 4, y = gy * cs + 4; if (!A.pitNear(x, y, 14)) continue;
      for (let k = 0; k < 32; k++) {
        const dx = Math.cos(k * Math.PI / 16), dy = Math.sin(k * Math.PI / 16); if (!A.pitAt(x + dx * 9, y + dy * 9) && !A.pitAt(x + dx * 13, y + dy * 13) && !A.pitAt(x + dx * 17, y + dy * 17)) continue;
        for (let d = 14; d <= 44; d += 2) { const nx = ((x + dx * d) / cs) | 0, ny = ((y + dy * d) / cs) | 0; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) break; const j = ny * gw + nx; if (open[j] === 1 && !A.pitNear(nx * cs + 4, ny * cs + 4, 3)) { const L = jumps.get(j) || jumps.set(j, []).get(j); if (!L.includes(i)) L.push(i); break; } }
      }
    }
    let s = ((ty / cs) | 0) * gw + ((tx / cs) | 0);
    if (!open[s]) { let best = -1, bd = 1e9; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const i = s + dy * gw + dx; if (i >= 0 && i < open.length && open[i] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; } } s = best; }
    if (s < 0) return null;
    const q = [s]; D[s] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % gw, y = (i / gw) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue; const j = ny * gw + nx, c = open[j] === 2 ? 6 : 1; if (open[j] && D[j] > D[i] + c) { D[j] = D[i] + c; q.push(j); } }
      for (const j of jumps.get(i) || []) if (D[j] > D[i] + 10) { D[j] = D[i] + 10; q.push(j); }        // (j leaps to i)
    }
    const from = new Map(); for (const [i, js] of jumps) for (const j of js) (from.get(j) || from.set(j, []).get(j)).push(i);
    return { D, open, gw, gh, from };
  };
  const step = (P, f) => {                  // toward the lowest neighbour a couple of cells out (straight lines, not stairs of cells)
    const { D, gw } = f, cx = (P.x / cs) | 0, cy = (P.y / cs) | 0; let bi = -1, bd = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = (cy + dy) * gw + cx + dx; if (i < 0 || i >= D.length || D[i] >= 1e9) continue; const v = D[i] + Math.hypot(dx, dy) * 0.3; if (v < bd) { bd = v; bi = i; } }
    if (bi < 0) return null;
    // a leap from here (or a cell beside) that comes out lower than walking does
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = (cy + dy) * gw + cx + dx; for (const j of (f.from && f.from.get(i)) || []) if (D[j] + 10 <= D[i] + 0.01 && D[j] + 10 <= bd + 0.01) return { x: (j % gw) * cs + 4, y: ((j / gw) | 0) * cs + 4, d: D[j], leap: true, fx: (i % gw) * cs + 4, fy: ((i / gw) | 0) * cs + 4 }; }
    return { x: (bi % gw) * cs + 4, y: ((bi / gw) | 0) * cs + 4, d: D[bi] };
  };
  let now = 0; const t0 = () => now;
  return t => {
    now = t; const P = G.player, F = Gen.floor, L = G.dl; S.move = { x: 0, y: 0 }; G.walkState = W;
    if (!F || G.trans || !P.alive) return;
    if (P.state !== 'roll' && !P.sliding) P.invuln = true;              // (a roll's end clears it: he stays unhurt for the walk)
    if (W.F !== F) {
      W.F = F; W.plan = -1; W.goals = opt.via ? opt.via(F) : [];
      const K = L.s.key, D = L.s.door;
      if (!K.none) W.goals.push({ get x() { return K.x; }, get y() { return K.y + (K.urns && K.hid ? 12 : K.heap && K.hid ? 6 : 0); }, what: 'key', done: () => K.taken });
      if (!D.none) W.goals.push({ x: D.x + 32, y: D.y + 22, what: 'gate', done: () => D.open >= 1 });
      const BR = F.rooms.find(q => q.kind === 'boss');                         // (the stair out of the boss chamber is barred until it is dead)
      if (BR) W.goals.push({ x: BR.aisle, y: BR.y1 - 110, what: 'boss', done: () => !G.enemies.some(e => e.boss && !e.dead) && t0() > 1 });
      W.goals.push({ x: F.exit.x, y: F.exit.y + 4, what: 'exit', done: () => false });
      W.log.push('floor ' + F.depth + ': ' + F.plan.join(' '));
    }
    while (W.goals.length && W.goals[0].done()) { W.log.push('  ' + W.goals[0].what + ' at ' + t.toFixed(1)); W.goals.shift(); W.dist = null; }
    const goal = W.goals[0]; if (!goal) return;
    // a fight: anything awake and close gets cut at; shut in a room, he goes after what is left in it
    const live = G.enemies.filter(e => !e.dead && !e.untargetable && !e.asleep && !e.hidden && Math.hypot(e.x - P.x, e.y - P.y) < 260);
    const room = F.rooms.find(q => q.fight);
    live.sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y));
    const foe = (room && live.find(e => room.enemies.includes(e))) || live[0];                    // (shut in: what is in here with him first)
    if (foe) { aimAt(foe.x, foe.y - 10); if (Math.hypot(foe.x - P.x, foe.y - P.y) < 34 + (foe.r || 6) && t > W.nextA) { press('attack'); W.nextA = t + 0.26; } }
    else aimAt(P.x, P.y - 60);
    // a hidden key: search the heap (E), break the urns; a walled-up way: strike the wall down
    const KK = L.s.key;
    if (goal.what === 'key' && KK.hid && KK.heap && Math.hypot(P.x - KK.heap.x, P.y - KK.heap.y) < 20) Input.pressed.add('KeyE');
    if (goal.what === 'key' && KK.hid && KK.urns && !foe) { const u = KK.urns.filter(u => !u.broken).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0]; if (u && Math.hypot(u.x - P.x, u.y - P.y) < 24) { aimAt(u.x, u.y - 4); if (t > W.nextA) { press('attack'); W.nextA = t + 0.3; } } }
    if (typeof Crumble !== 'undefined') for (const cw of Crumble.list || []) if (!cw.broken && Math.abs(P.x - cw.hm) < 22 && P.y > cw.y - 52 && P.y < cw.y + 4 && !foe) { aimAt(cw.hm + cw.s * 8, P.y - 10); if (t > W.nextA) { press('attack'); W.nextA = t + 0.3; } }
    if (L.falling) return;
    let tx = goal.x, ty = goal.y;
    if (room && foe) { tx = foe.x; ty = foe.y + 6; if (Math.hypot(foe.x - P.x, foe.y - P.y) < 26) return; }
    // the way there, over the map as it is now (gates, grates and fallen stone change it): rebuilt every second
    if (!W.dist || t > W.plan + 1 || W.dist.tx !== Math.round(tx / 24) || W.dist.ty !== Math.round(ty / 24)) { W.dist = field(G.arena, tx, ty); if (W.dist) { W.dist.tx = Math.round(tx / 24); W.dist.ty = Math.round(ty / 24); } W.plan = t; }
    if (Math.hypot(P.x - tx, P.y - ty) < 6) return;
    const n = W.dist && step(P, W.dist);
    W.n = n; W.goal = goal;
    if (!n) { if ((W.lost = (W.lost || 0) + 1 / 60) > 3 && goal.what !== 'exit') { W.log.push('  no way to ' + goal.what); W.goals.shift(); W.dist = null; W.lost = 0; } return; }
    W.lost = 0;
    // a crusher's lane ahead: wait at its edge for the ram to be home
    for (const c of L.crushers || []) { const inL = y => y > c.y - c.d - 10 && y < c.y + 10; if (inL(n.y) && !inL(P.y) && c.safeFor() < 0.8) return; }
    if (n.leap) {                         // a leap: to its edge cell, square up, and roll at the far side
      if (P.state === 'roll') { S.move = { x: 0, y: 0 }; return; }
      const ex = n.fx - P.x, ey = n.fy - P.y, ed = Math.hypot(ex, ey);
      if (ed > 3.5) { S.move = { x: ex / ed, y: ey / ed }; return; }
      const lx = n.x - P.x, ly = n.y - P.y, ld = Math.hypot(lx, ly) || 1; S.move = { x: lx / ld, y: ly / ld };
      if (P.state === 'move') { press('roll'); W.leaps = (W.leaps || 0) + 1; }
      W.last = { x: P.x, y: P.y }; return;
    }
    const dx = n.x - P.x, dy = n.y - P.y, d = Math.hypot(dx, dy) || 1; S.move = { x: dx / d, y: dy / d };
    // a gap in the bridge ahead: straighten up along the span and roll over it
    if (G.arena.pitNear(P.x + dx / d * 10, P.y + dy / d * 10, 3) && !G.arena.pitNear(P.x, P.y, 3) && P.state === 'move') { const ax = Math.abs(dx) > Math.abs(dy); S.move = ax ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) }; press('roll'); }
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
// the ways round: a floor with a split before the gate. He goes up the long way (out of A's side, through its column of rooms,
// into B's side), then back down the short way to where he set out (the loop closed), then the key, the gate and the stair out.
// Gen.routeSeed(depth) finds the first seed whose floor has such a split.
Gen.routeSeed = function (depth, pre = 'routes-') {
  for (let k = 0; k < 200; k++) {
    const d = this.build(depth, pre + k), F = d.floor;
    if (this.check(d)) continue;
    const R = F.routes.find(R => !R.fork && !R.loop && !R.a.post && !R.b.post && R.ways.length >= 2 && R.ways[1].rooms.length >= 2);
    if (R) return { seed: pre + k, route: F.routes.indexOf(R) };
  }
  return null;
};
TESTS.routes = function (args) {
  const f = Gen.routeSeed(3); this.level = null; this.enterFloor(3, f.seed); this.player.invuln = true;
  this.label = 'TEST 31  routes'; this.sub = 'up the long way round, back down the short way to where he set out, then the key, the gate, the stair out';
  const pt = q => q.free[0] || { x: q.cx, y: (q.y0 + 48 + q.y1) / 2 }, P = () => this.player;
  const go = (q, what) => { const p = pt(q); return { x: p.x, y: p.y, what, done: () => Math.hypot(P().x - p.x, P().y - p.y) < 16 }; };
  this.routeLog = []; let last = null;
  const walk = Gen.walker(this, args, { via: F => { if (F.seed !== f.seed || F.depth !== 3) return []; const R = F.routes[f.route], w = R.ways[1]; this.route = R; return [go(w.rooms[0], 'long way: room ' + w.rooms[0].id), go(w.rooms[w.rooms.length - 1], 'long way: room ' + w.rooms[w.rooms.length - 1].id), go(R.b, 'rejoined at room ' + R.b.id), go(R.ways[0].rooms[0] || R.a, 'short way down'), go(R.a, 'back where he set out: room ' + R.a.id)]; } });
  this.scriptTick = t => { walk(t); const q = Gen.floor && Gen.roomAt(P().x, P().y); if (q && q !== last && Gen.floor.depth === 3) { last = q; this.routeLog.push(q.id); } };
};
// a deep floor: more and worse, darker, rot setting in
TESTS.gendeep = function (args) {
  this.level = null; this.enterFloor(9, 'deep-a'); this.player.invuln = true;
  this.label = 'TEST 30  depth 9'; this.sub = 'a deep floor walked: more of them, darker rooms, rot';
  this.scriptTick = Gen.walker(this, args);
};
// the new rooms, one after another: a floor holding each (the first seed that has one), the knight set down at its south
// door and walked through it to its far door: the ossuary's maze, the bridge over the gulf,
// the ruin (leaps), the shop. Gen.tourSeed(kind, depth) finds the floor
Gen.tourSeed = function (kind, depth) {
  for (let k = 0; k < 120; k++) { const s = 'tour-' + kind + '-' + k, d = this.build(depth, s); if (this.check(d)) continue; const q = d.floor.rooms.find(q => q.kind === kind && q.doors.some(o => o.dir === 's') && q.doors.some(o => o.dir === 'n')); if (q) return { seed: s, id: q.id }; }
  return null;
};
TESTS.rooms2 = function (args) {
  const tour = [['ossuary', 4], ['bridge', 5], ['ruin', 3], ['shop', 3]], SEG = 9;
  let i = -1, walk = null, R = null; this.tour = [];
  const next = () => {
    i++; const [kind, depth] = tour[i], f = Gen.tourSeed(kind, depth); this.level = null; this.enterFloor(depth, f.seed); this.player.invuln = true;
    R = Gen.floor.rooms[f.id]; const sd = R.doors.find(d => d.dir === 's'), nd = R.doors.find(d => d.dir === 'n'), P = this.player;
    this.enemies = this.enemies.filter(e => e.room !== R); R.enemies.length = 0;          // (the room to itself: it is the room being shown)
    P.x = P._px = sd.x; P.y = P._py = sd.y - 14; Cam.snap(P.x, P.y - 14);
    this.label = 'TEST  rooms2  ' + kind; this.sub = 'the new rooms: ossuary, bridge, ruin, shop';
    walk = Gen.walker(this, args, { via: () => [{ x: nd.x, y: nd.y + 14, what: kind + ' crossed', done: () => P.y < nd.y + 20 }] });
    this.tour.push({ kind, seed: f.seed, crossed: false });
  };
  next();
  this.scriptTick = t => {
    if (Math.floor(t / SEG) > i && i < tour.length - 1) next();
    const P = this.player, cur = this.tour[i], nd = R.doors.find(d => d.dir === 'n');
    if (P.y < nd.y + 22) { cur.crossed = true; args.S.move = { x: 0, y: 0 }; return; }
    walk(t);
  };
};
