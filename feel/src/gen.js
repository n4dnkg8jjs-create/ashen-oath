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
