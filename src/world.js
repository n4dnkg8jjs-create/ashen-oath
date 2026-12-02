// Level generation + baked tile layers.
'use strict';

const T_FLOOR = 0, T_WALL = 1, T_BARRIER = 2;

class Level {
  constructor(depth, seed) {
    this.depth = depth;
    this.seed = seed;
    this.boss = depth % 4 === 0;
    this.biomeIndex = this.boss ? 2 : Math.min(2, (depth - 1) % 4);
    this.biome = BIOMES[this.biomeIndex];
    let ok = false, s = seed;
    while (!ok) { ok = this.generate(s); s = (s * 16807 + 1) % 2147483647; }
    this.bake();
  }

  // ---------------- generation ----------------
  generate(seed) {
    const rng = this.rng = RNG(seed);
    const mw = this.mw = this.boss ? 60 : 92;
    const mh = this.mh = this.boss ? 50 : 72;
    const tiles = this.tiles = new Uint8Array(mw * mh).fill(T_WALL);
    const rooms = this.rooms = [];
    if (this.boss) {
      // antechamber + arena
      rooms.push({ x: 26, y: 40, w: 9, h: 6 });
      rooms.push({ x: 12, y: 8, w: 36, h: 24, arena: true });
    } else {
      const want = Math.min(13, 9 + this.depth);
      for (let i = 0; i < 600 && rooms.length < want; i++) {
        const w = rng.int(10, 18), h = rng.int(8, 12);
        const x = rng.int(3, mw - w - 3), y = rng.int(4, mh - h - 3);
        let bad = false;
        for (const r of rooms) {
          if (x < r.x + r.w + 5 && x + w + 5 > r.x && y < r.y + r.h + 5 && y + h + 5 > r.y) { bad = true; break; }
        }
        if (!bad) rooms.push({ x, y, w, h });
      }
      if (rooms.length < 7) return false;
    }
    for (const r of rooms) {
      r.cx = r.x + (r.w >> 1); r.cy = r.y + (r.h >> 1);
      r.links = []; r.doors = []; r.state = 'idle';
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) tiles[y * mw + x] = T_FLOOR;
    }
    // MST (Prim)
    const edges = [];
    const inT = new Set([0]);
    while (inT.size < rooms.length) {
      let best = null, bd = 1e9;
      for (const i of inT) for (let j = 0; j < rooms.length; j++) {
        if (inT.has(j)) continue;
        const d = Math.abs(rooms[i].cx - rooms[j].cx) + Math.abs(rooms[i].cy - rooms[j].cy);
        if (d < bd) { bd = d; best = [i, j]; }
      }
      inT.add(best[1]); edges.push(best);
    }
    // a few loops
    if (!this.boss) for (let i = 0; i < rooms.length; i++) {
      if (!rng.chance(0.22)) continue;
      let best = -1, bd = 1e9;
      for (let j = 0; j < rooms.length; j++) {
        if (j === i || edges.some(e => (e[0] === i && e[1] === j) || (e[0] === j && e[1] === i))) continue;
        const d = Math.abs(rooms[i].cx - rooms[j].cx) + Math.abs(rooms[i].cy - rooms[j].cy);
        if (d < bd) { bd = d; best = j; }
      }
      if (best >= 0 && bd < 34) edges.push([i, best]);
    }
    const carve = (x, y) => { if (x > 1 && y > 1 && x < mw - 2 && y < mh - 2) tiles[y * mw + x] = T_FLOOR; };
    this.corridorCells = [];
    for (const [i, j] of edges) {
      const a = rooms[i], b = rooms[j];
      a.links.push(j); b.links.push(i);
      const hFirst = rng.chance(0.5);
      const cw = 3;
      const hseg = (x0, x1, y) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let k = -1; k < cw - 1; k++) { carve(x, y + k); this.corridorCells.push([x, y + k]); } };
      const vseg = (y0, y1, x) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let k = -1; k < cw - 1; k++) { carve(x + k, y); this.corridorCells.push([x + k, y]); } };
      if (hFirst) { hseg(a.cx, b.cx, a.cy); vseg(a.cy, b.cy, b.cx); }
      else { vseg(a.cy, b.cy, a.cx); hseg(a.cx, b.cx, b.cy); }
    }
    // room roles via BFS distance from start
    const start = this.boss ? 0 : rng.int(0, rooms.length - 1);
    const distArr = rooms.map(() => -1); distArr[start] = 0;
    const q = [start];
    while (q.length) { const c = q.shift(); for (const n of rooms[c].links) if (distArr[n] < 0) { distArr[n] = distArr[c] + 1; q.push(n); } }
    let exit = 0; for (let i = 0; i < rooms.length; i++) if (distArr[i] > distArr[exit]) exit = i;
    rooms.forEach((r, i) => { r.type = 'combat'; r.dist = distArr[i]; });
    rooms[start].type = 'start';
    rooms[exit].type = this.boss ? 'boss' : 'exit';
    if (!this.boss) {
      const others = rooms.map((r, i) => i).filter(i => i !== start && i !== exit);
      // dead-ends prefer treasure
      others.sort((a, b) => rooms[a].links.length - rooms[b].links.length + (rng() - 0.5));
      if (others.length) rooms[others.shift()].type = 'treasure';
      if (others.length > 4 && rng.chance(0.6)) rooms[others.shift()].type = 'treasure';
      const si = others.splice(rng.int(0, others.length - 1), 1)[0];
      if (si !== undefined) rooms[si].type = 'shrine';
    }
    this.startRoom = rooms[start];
    this.exitRoom = rooms[exit];
    // pillars in big combat rooms
    for (const r of rooms) {
      if ((r.type === 'combat' || r.type === 'exit') && r.w >= 13 && r.h >= 10 && rng.chance(0.65)) {
        const ix = rng.int(3, 4), iy = 3;
        const pts = [[r.x + ix, r.y + iy], [r.x + r.w - 1 - ix, r.y + iy], [r.x + ix, r.y + r.h - 1 - iy], [r.x + r.w - 1 - ix, r.y + r.h - 1 - iy]];
        for (const [x, y] of pts) tiles[y * mw + x] = T_WALL;
        r.pillars = pts;
      }
      if (r.arena) {
        const pts = [[r.x + 7, r.y + 6], [r.x + r.w - 8, r.y + 6], [r.x + 7, r.y + r.h - 7], [r.x + r.w - 8, r.y + r.h - 7]];
        for (const [x, y] of pts) { tiles[y * mw + x] = T_WALL; tiles[y * mw + x + 1] = T_WALL; tiles[(y + 1) * mw + x] = T_WALL; tiles[(y + 1) * mw + x + 1] = T_WALL; }
      }
    }
    // doors: floor cells on the 1-tile ring around a room
    for (const r of rooms) {
      for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
        const ring = x === r.x - 1 || x === r.x + r.w || y === r.y - 1 || y === r.y + r.h;
        if (ring && tiles[y * mw + x] === T_FLOOR) r.doors.push([x, y]);
      }
    }
    this.revealed = new Uint8Array(mw * mh);
    return true;
  }

  t(x, y) { if (x < 0 || y < 0 || x >= this.mw || y >= this.mh) return T_WALL; return this.tiles[y * this.mw + x]; }
  isWall(x, y) { return this.t(x, y) === T_WALL; }
  solid(x, y) { return this.t(x, y) !== T_FLOOR; }
  solidPx(px, py) { return this.solid(Math.floor(px / TILE), Math.floor(py / TILE)); }
  wallPx(px, py) { return this.isWall(Math.floor(px / TILE), Math.floor(py / TILE)); }
  roomAt(px, py, inset = 0) {
    const tx = px / TILE, ty = py / TILE;
    for (const r of this.rooms) if (tx >= r.x + inset && tx < r.x + r.w - inset && ty >= r.y + inset && ty < r.y + r.h - inset) return r;
    return null;
  }
  randomFloorIn(r, rng = rnd, margin = 1) {
    for (let i = 0; i < 50; i++) {
      const x = rng.int(r.x + margin, r.x + r.w - 1 - margin), y = rng.int(r.y + margin, r.y + r.h - 1 - margin);
      if (!this.solid(x, y)) return { x: x * TILE + 12, y: y * TILE + 14 };
    }
    return { x: r.cx * TILE + 12, y: r.cy * TILE + 12 };
  }
  // line of sight in pixels (walls only)
  los(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.wallPx(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
    }
    return true;
  }

  // ---------------- baking ----------------
  bake() {
    const { mw, mh, tiles, biome } = this;
    const rng = RNG(this.seed ^ 0x9e3779b9);
    const pw = mw * TILE, ph = mh * TILE;
    this.pw = pw; this.ph = ph;
    this.floorC = makeCanvas(pw, ph);
    this.wallC = makeCanvas(pw, ph);
    this.emisC = makeCanvas(pw, ph);
    this.decalC = makeCanvas(pw, ph);
    const fx = this.floorC.getContext('2d'), wx = this.wallC.getContext('2d'), ex = this.emisC.getContext('2d');

    // floor tile variants
    const fr = biome.floor;
    const floorVariants = [];
    for (let i = 0; i < 16; i++) {
      floorVariants.push(spriteFromKeys(shadeLayout(genStoneLayout(rng, TILE), fr, rng, { crack: 0.6, worn: true }), TILE, TILE, 0, 0));
    }
    // ash/dirt tile: no mortar
    const dirtVariants = [];
    for (let i = 0; i < 4; i++) {
      const k = new Array(TILE * TILE);
      for (let j = 0; j < TILE * TILE; j++) { const r = rng(); k[j] = fr[r < 0.08 ? 1 : r < 0.75 ? 2 : r < 0.97 ? 3 : 1]; }
      dirtVariants.push(spriteFromKeys(k, TILE, TILE, 0, 0));
    }
    const faceVariants = [0, 1, 2, 3].map(() => spriteFromKeys(shadeLayout(genWallLayout(rng, TILE), biome.wall, rng, { crack: 0.6 }), TILE, TILE, 0, 0));
    // value noise for dirt patches
    const noiseAt = (x, y) => {
      const s = Math.sin(x * 0.21 + this.seed) * Math.cos(y * 0.17 - this.seed * 0.3) + Math.sin((x + y) * 0.09 + 3.1);
      return s;
    };
    const near = (x, y, r) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.t(x + dx, y + dy) === T_FLOOR) return true;
      return false;
    };
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const t = tiles[y * mw + x];
      const px = x * TILE, py = y * TILE;
      const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (t === T_FLOOR) {
        const n = noiseAt(x, y);
        const tile = n > 1.05 ? dirtVariants[h % 4] : floorVariants[h % floorVariants.length];
        fx.drawImage(tile.c, px, py);
        // ambient occlusion under walls
        if (this.isWall(x, y - 1)) {
          fx.fillStyle = PAL.k0; fx.fillRect(px, py, TILE, 3);
          fx.fillStyle = PAL[fr[0]];
          for (let i = 0; i < TILE; i++) { fx.fillRect(px + i, py + 3, 1, 1); if ((i + y) % 2 === 0) fx.fillRect(px + i, py + 4, 1, 1); if (i % 3 === 0) fx.fillRect(px + i, py + 5, 1, 1); }
        }
        if (this.isWall(x - 1, y)) { fx.fillStyle = PAL[fr[0]]; fx.fillRect(px, py, 3, TILE); fx.fillStyle = PAL.k1; fx.fillRect(px, py, 1, TILE); }
        if (this.isWall(x + 1, y)) { fx.fillStyle = PAL[fr[0]]; fx.fillRect(px + TILE - 3, py, 3, TILE); fx.fillStyle = PAL.k1; fx.fillRect(px + TILE - 1, py, 1, TILE); }
      } else {
        const below = this.t(x, y + 1) === T_FLOOR;
        if (below) {
          const fv = faceVariants[h % faceVariants.length];
          wx.drawImage(fv.c, px, py);
        } else if (near(x, y, 2)) {
          // wall top: dark stone with a lit rim facing floor
          wx.fillStyle = PAL[biome.top[1]]; wx.fillRect(px, py, TILE, TILE);
          for (let i = 0; i < 30; i++) {
            const r = (h >> (i % 24)) & 3;
            wx.fillStyle = PAL[biome.top[r === 0 ? 0 : 2]];
            wx.fillRect(px + ((h * (i + 1) * 7) % TILE), py + ((h * (i + 3) * 13) % TILE), 1 + (i % 2), 1);
          }
          wx.fillStyle = PAL[biome.wall[3]];
          if (this.t(x - 1, y) === T_FLOOR) wx.fillRect(px, py, 1, TILE);
          if (this.t(x + 1, y) === T_FLOOR) wx.fillRect(px + TILE - 1, py, 1, TILE);
          if (this.t(x, y - 1) === T_FLOOR) wx.fillRect(px, py, TILE, 1);
          // top cap right above a face gets a lit ledge
          if (this.t(x, y + 2) === T_FLOOR && this.t(x, y + 1) === T_WALL) {
            wx.fillStyle = PAL[biome.wall[2]]; wx.fillRect(px, py + TILE - 4, TILE, 4);
            wx.fillStyle = PAL[biome.wall[3]]; wx.fillRect(px, py + TILE - 4, TILE, 1);
          }
        } else {
          wx.fillStyle = PAL.k0; wx.fillRect(px, py, TILE, TILE);
          if ((h & 7) === 0) { wx.fillStyle = PAL[biome.top[0]]; wx.fillRect(px + (h >> 4) % (TILE - 2), py + (h >> 8) % (TILE - 2), 2, 1); }
        }
      }
    }
    // corruption veins (emissive specks)
    const veins = Math.floor((mw * mh) / 400 * biome.vein * (1 + this.depth * 0.15));
    for (let i = 0; i < veins; i++) {
      const r = rng.pick(this.rooms);
      let x = (r.x + rng() * r.w) * TILE, y = (r.y + rng() * r.h) * TILE;
      let a = rng() * TAU;
      const len = rng.int(20, 60);
      for (let j = 0; j < len; j++) {
        if (!this.solidPx(x, y)) {
          fx.fillStyle = PAL[j % 5 === 0 ? 'c2' : 'c1']; fx.fillRect(x | 0, y | 0, 1, 1);
          if (rng() < 0.3) fx.fillRect((x | 0) + 1, y | 0, 1, 1);
          if (rng() < 0.06) { ex.fillStyle = PAL.c4; ex.fillRect(x | 0, y | 0, 1, 1); }
          if (rng() < 0.05) { // branch
            let bx = x, by = y, ba = a + (rng() < 0.5 ? 1 : -1);
            for (let k = 0; k < 10; k++) { bx += Math.cos(ba); by += Math.sin(ba); if (!this.solidPx(bx, by)) { fx.fillStyle = PAL.c1; fx.fillRect(bx | 0, by | 0, 1, 1); } }
          }
        }
        a += rng.range(-0.5, 0.5);
        x += Math.cos(a); y += Math.sin(a);
      }
    }
    // scatter flat decor
    const flat = [SPR.bones, SPR.skull, SPR.rubble, SPR.rubble, SPR.skull];
    for (const r of this.rooms) {
      const n = rng.int(2, 6);
      for (let i = 0; i < n; i++) {
        const p = this.randomFloorIn(r, rng, 1);
        const s = rng.pick(flat);
        drawSprite(fx, s, p.x + rng.int(-9, 9), p.y + rng.int(-9, 9), rng.chance(0.5));
      }
      // old blood stains
      for (let i = 0; i < rng.int(0, 3); i++) {
        const p = this.randomFloorIn(r, rng, 1);
        this.paintStain(fx, p.x, p.y, rng.int(4, 10), rng);
      }
    }
    for (let i = 0; i < this.corridorCells.length; i += 37) {
      const [cx, cy] = this.corridorCells[i];
      if (!this.solid(cx, cy) && rng.chance(0.5)) drawSprite(fx, rng.pick(flat), cx * TILE + 12, cy * TILE + 14, rng.chance(0.5));
    }
    // dark dithered vignette inside walls near floor edges -> handled by lighting
    this.placeProps(rng);
  }

  paintStain(ctx, x, y, rad, rng) {
    for (let i = 0; i < rad * rad * 2; i++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * rad;
      const px = Math.round(x + Math.cos(a) * d), py = Math.round(y + Math.sin(a) * d * 0.7);
      if (this.solidPx(px, py)) continue;
      ctx.fillStyle = PAL[d > rad * 0.7 ? 'x0' : (rng() < 0.5 ? 'x1' : 'x0')];
      ctx.fillRect(px, py, 1, 1);
    }
  }

  placeProps(rng) {
    this.props = []; this.lights = [];
    const addLight = (x, y, r, col, i, flick = 1, shadow = true) => {
      const L = { x, y, r, col, i, flick, shadow, static: true, seed: rng() * 100 };
      this.lights.push(L); return L;
    };
    const wx = this.wallC.getContext('2d');
    for (const r of this.rooms) {
      // braziers in corners
      if (r.type !== 'treasure' || rng.chance(0.5)) {
        const inset = 2;
        const corners = [[r.x + inset, r.y + inset], [r.x + r.w - 1 - inset, r.y + inset], [r.x + inset, r.y + r.h - 1 - inset], [r.x + r.w - 1 - inset, r.y + r.h - 1 - inset]];
        const count = r.type === 'start' ? 2 : r.arena ? 4 : rng.int(1, 3);
        for (const [cx, cy] of rng.chance(0.5) ? corners : corners.reverse()) {
          if (this.props.filter(p => p.room === r && p.kind === 'brazier').length >= count) break;
          if (this.solid(cx, cy)) continue;
          const p = { kind: 'brazier', x: cx * TILE + 12, y: cy * TILE + 16, r: 8, solid: true, room: r, t: rng() * 10 };
          p.light = addLight(p.x, p.y - 28, 175, [1.0, 0.58, 0.3], 1.25, 1);
          this.props.push(p);
        }
      }
      // sconces on wall faces along the top wall
      for (let x = r.x + 2; x < r.x + r.w - 2; x += rng.int(4, 7)) {
        if (this.isWall(x, r.y - 1) && !this.isWall(x, r.y) && rng.chance(0.45)) {
          const p = { kind: 'sconce', x: x * TILE + 12, y: r.y * TILE - 2, wall: true, t: rng() * 10 };
          p.light = addLight(p.x, r.y * TILE + 4, 115, [1.0, 0.55, 0.28], 0.9, 1.3);
          this.props.push(p);
        }
      }
      // banners on top walls (baked)
      if (rng.chance(0.5)) {
        const x = rng.int(r.x + 1, r.x + r.w - 2);
        if (this.isWall(x, r.y - 1)) {
          const b = SPR.banner; wx.drawImage(b.c, x * TILE + 7, (r.y - 1) * TILE - 2);
        }
      }
      const decorN = r.type === 'start' ? 2 : rng.int(1, 4);
      for (let i = 0; i < decorN; i++) {
        const p = this.randomFloorIn(r, rng, 2);
        if (this.props.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 36)) continue;
        const kinds = this.biomeIndex === 0 ? ['grave', 'grave', 'tree', 'impaled', 'pillar'] :
          this.biomeIndex === 1 ? ['grave', 'impaled', 'pillar', 'pillar', 'candles'] : ['impaled', 'impaled', 'pillar', 'tree', 'grave'];
        const k = rng.pick(kinds);
        this.props.push({ kind: k, x: p.x, y: p.y, r: k === 'candles' ? 0 : 6, solid: k !== 'candles', flip: rng.chance(0.5), v: rng.int(0, 1), room: r, t: rng() * 10 });
        if (k === 'candles') addLight(p.x, p.y - 4, 60, [1, 0.7, 0.4], 0.7, 1.5, false);
      }
      if (r.type === 'shrine') {
        const sp = { kind: 'shrine', x: r.cx * TILE + 12, y: r.cy * TILE + 6, r: 16, solid: true, room: r };
        this.props.push(sp);
        addLight(sp.x, sp.y - 30, 150, [0.45, 0.75, 0.85], 1.1, 0.4);
        addLight(sp.x - 14, sp.y - 22, 45, [1, 0.7, 0.4], 0.6, 1.5, false);
        addLight(sp.x + 14, sp.y - 22, 45, [1, 0.7, 0.4], 0.6, 1.5, false);
      }
      if (r.arena) {
        // ring of braziers around the throne arena + a smouldering red heart
        for (let i = 0; i < 10; i++) {
          const top = i < 5, k = (i % 5) / 4;
          const cx = Math.round(r.x + 3 + k * (r.w - 7)), cy = top ? r.y + 2 : r.y + r.h - 3;
          if (this.solid(cx, cy)) continue;
          const p = { kind: 'brazier', x: cx * TILE + 12, y: cy * TILE + 16, r: 8, solid: true, room: r, t: rng() * 10 };
          p.light = addLight(p.x, p.y - 28, 190, [1.0, 0.5, 0.25], 1.2, 1);
          this.props.push(p);
        }
        addLight(r.cx * TILE + 12, r.cy * TILE + 12, 220, [0.7, 0.3, 0.2], 0.3, 0.5, false);
      }
      if (r.type === 'start') {
        addLight(r.cx * TILE + 12, r.cy * TILE + 12, 180, [0.9, 0.6, 0.4], 0.6, 0.6);
      }
    }
    // corridor sconces
    for (let i = 0; i < this.corridorCells.length; i += 23) {
      const [cx, cy] = this.corridorCells[i];
      if (this.solid(cx, cy) || this.roomAt(cx * TILE, cy * TILE)) continue;
      if (this.isWall(cx, cy - 1) && rng.chance(0.4) && !this.props.some(p => p.kind === 'sconce' && Math.abs(p.x - (cx * TILE + 12)) < 72 && Math.abs(p.y - (cy * TILE - 4)) < 30)) {
        const p = { kind: 'sconce', x: cx * TILE + 12, y: cy * TILE - 2, wall: true, t: rng() * 10 };
        p.light = addLight(p.x, cy * TILE + 4, 105, [1.0, 0.55, 0.28], 0.85, 1.3);
        this.props.push(p);
      }
    }
  }
}
