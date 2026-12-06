// FEEL — what stands in a dungeon room, and what grows in it: torches in iron brackets on the far wall, bone piles in the
// corners (some with a nasal helm, a rusted cuirass or an old sword), barrels and crates that break, and the overgrowth
// (moss, vines, grass, ferns, mushrooms, spores) that thickens room by room toward a garden. No banners.
// Everything is drawn here in code: small sprites built once from a few flat tones with a 1 px outline, lit from the
// upper left; flat things are painted into the floor and wall pictures, standing things are sorted with the bodies.
// Props.dress(arena, room, rng) dresses one room (the room shape is the generator's: see src/gen.js); it is registered
// on Gen.hooks.build, so every generated floor is dressed room by room.
'use strict';

// ------------------------------------------------------------------ the art
const PropArt = {
  INK: 'rgb(20,16,26)',
  IRON: { i: '#26262e', I: '#4a4c58', J: '#7e8292', K: '#a4a8b6', r: '#6e3a22', R: '#a0623a', o: '#c08a4a' },
  BONE: { W: '#e2d8be', w: '#b4a892', s: '#7e7470', e: '#2c2432' },
  WOOD: { A: '#96683a', B: '#72502c', C: '#503620', d: '#382418', L: '#a8824e', l: '#80603a', H: '#74768a', h: '#44444e', k: '#28282e' },
  CRATE: { T: '#b29660', t: '#927848', f: '#8c6e44', F: '#6c5234', g: '#4e3c28', n: '#2c2018' },
  GREEN: [[28, 36, 32], [40, 53, 42], [54, 71, 51], [73, 89, 61], [96, 107, 74]],        // deep, the three moss tones of the walls, a pale tip
  cache: {},
  // a sprite from rows of characters ('.' is empty), each character a colour; a 1 px ink outline is drawn round it.
  // Returns { cv, ax, ay }: the canvas (one pixel bigger all round) and the anchor in it
  text(rows, pal, ax, ay, outline = true) {
    const h = rows.length, w = Math.max(...rows.map(r => r.length)), g = new Map();
    for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) { const ch = rows[y][x]; if (ch !== '.' && ch !== ' ') g.set(y * 256 + x, pal[ch] || '#f0f'); }
    return this.bake(g, w, h, ax, ay, outline);
  },
  // a sprite drawn by a function: fn(put) with put(x, y, colour); grid coordinates may run from -8 up
  draw(w, h, ax, ay, fn, outline = true) {
    const g = new Map(); fn((x, y, col) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) { if (col) g.set(y * 256 + x, col); else g.delete(y * 256 + x); } }, g);
    return this.bake(g, w, h, ax, ay, outline);
  },
  bake(g, w, h, ax, ay, outline) {
    const cv = makeCanvas(w + 2, h + 2), c = cv.getContext('2d');
    if (outline) { c.fillStyle = this.INK; for (const k of g.keys()) { const x = k % 256, y = (k / 256) | 0; for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!g.has((y + ey) * 256 + x + ex)) c.fillRect(x + ex + 1, y + ey + 1, 1, 1); } }
    for (const [k, col] of g) { c.fillStyle = col; c.fillRect(k % 256 + 1, ((k / 256) | 0) + 1, 1, 1); }
    return { cv, ax: ax + 1, ay: ay + 1, w: w + 2, h: h + 2 };
  },
  flip(s) { const cv = makeCanvas(s.w, s.h), c = cv.getContext('2d'); c.translate(s.w, 0); c.scale(-1, 1); c.drawImage(s.cv, 0, 0); return { cv, ax: s.w - 1 - s.ax, ay: s.ay, w: s.w, h: s.h }; },
  get(key, make) { return this.cache[key] || (this.cache[key] = make()); },

  // a sprite built from pieces drawn back to front, each with its own outline: ink where it meets nothing, a dark seam
  // where it lies over a piece already drawn, so every bone (or board) reads as its own thing
  layers(w, h, ax, ay, pieces, sep = '#3a3038') {
    const g = new Map(), K = (x, y) => (y + 1) * 512 + x + 1;
    for (const fn of pieces) {
      const m = new Map();
      fn((x, y, col) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h && col) m.set(K(x, y), col); });
      for (const k of m.keys()) for (const d of [1, -1, 512, -512]) if (!m.has(k + d)) g.set(k + d, g.has(k + d) && g.get(k + d) !== this.INK ? sep : this.INK);
      for (const [k, c] of m) g.set(k, c);
    }
    const cv = makeCanvas(w + 2, h + 2), c = cv.getContext('2d');
    for (const [k, col] of g) { c.fillStyle = col; c.fillRect(k % 512, (k / 512) | 0, 1, 1); }
    return { cv, ax: ax + 1, ay: ay + 1, w: w + 2, h: h + 2 };
  },
  rows(put, x, y, rows, pal) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] !== '.' && r[i] !== ' ') put(x + i, y + j, pal[r[i]] || '#f0f'); }); },

  // ---- barrels and crates (seen from above and in front: a lid, then the body; lit from the upper left)
  WOODB: { H: '#b8884e', L: '#9c6e3c', M: '#7c532c', D: '#583820', E: '#3e2616', lid: ['#b48650', '#9a703e', '#7a5430', '#5a3c22'] },
  HOOP: ['#8c8e9a', '#5e606c', '#3e3e4a', '#2a2a32'],
  barrel() {
    return this.get('barrel', () => {
      const B = this.WOODB, w = 14, h = 20, c0 = 7;
      return this.layers(w, h, 7, 19, [put => {
        for (let y = 3; y < h; y++) {
          const hw = 6 + (1 - Math.pow((y - 11) / 9, 2)) * 1.0, hoop = y === 5 || y === 6 || y === 15 || y === 16;
          for (let x = 0; x < w; x++) {
            const u = (x + 0.5 - c0) / hw; if (Math.abs(u) > 1) continue;
            let col;
            if (hoop) col = this.HOOP[u < -0.5 ? 0 : u < 0.25 ? 1 : u < 0.7 ? 2 : 3];
            else col = u < -0.62 ? B.H : u < -0.12 ? B.L : u < 0.42 ? B.M : u < 0.78 ? B.D : B.E;
            if (!hoop && y === h - 1) col = u < 0 ? B.D : B.E;                                  // its foot in shade
            if (!hoop && (y === 7 || y === 14) && u > -0.62) col = u < 0.42 ? B.D : B.E;         // the shadow under a hoop
            if (!hoop && Math.abs(u - 0.15) < 0.08 && y > 7 && y < 14) col = B.D;                  // a stave's edge
            put(x, y, col);
          }
        }
        // the lid: a dark chime round it, two boards across it
        for (let y = 0; y < 7; y++) for (let x = 0; x < w; x++) {
          const ex = (x + 0.5 - c0) / 6.6, ey = (y + 0.5 - 3.2) / 3.1, r = ex * ex + ey * ey; if (r > 1) continue;
          const ix = (x + 0.5 - c0) / 5.1, iy = (y + 0.5 - 3.0) / 2.1, ri = ix * ix + iy * iy;
          if (ri > 1) put(x, y, ey > 0.2 ? (ex < -0.3 ? B.L : ex < 0.4 ? B.M : B.D) : B.D);
          else put(x, y, y === 3 ? B.lid[2] : ix < -0.4 && y < 3 ? B.lid[0] : ix < 0.5 ? B.lid[1] : B.lid[2]);
        }
        put(4, 2, B.lid[0]); put(10, 4, B.lid[3]);
      }]);
    });
  },
  CRATEP: { top: ['#c4a874', '#a88c5a', '#86693e'], front: ['#9c7a4a', '#82633a', '#62482a'], frame: ['#a88656', '#7a5a34', '#4e3820'], nail: '#c8c4b4' },
  crate(big) {
    return this.get('crate' + (big ? 'B' : 'S'), () => {
      const P = this.CRATEP, w = big ? 18 : 14, th = big ? 5 : 4, h = big ? 19 : 15;
      return this.layers(w, h, w >> 1, h - 1, [put => {
        // the top: boards running back, a seam every few pixels, the near edge catching the light
        for (let y = 0; y < th; y++) for (let x = 0; x < w; x++) put(x, y, x % (big ? 6 : 5) === (big ? 5 : 4) ? P.top[2] : y === 0 || x === 0 ? P.top[0] : P.top[1]);
        for (let x = 0; x < w; x++) put(x, th, x < w - 2 ? P.frame[0] : P.frame[1]);
        // the front: a frame of boards round a panel of planks, a brace across it, the right edge in shade
        for (let y = th + 1; y < h; y++) for (let x = 0; x < w; x++) {
          const fr = x < 2 || x >= w - 2 || y < th + 3 || y >= h - 2;
          let col = fr ? (x >= w - 2 ? P.frame[2] : x < 1 || y === th + 1 ? P.frame[0] : P.frame[1]) : (y - th) % 3 === 2 ? P.front[2] : P.front[x < w / 2 ? 0 : 1];
          if (y === h - 1) col = P.frame[2];
          put(x, y, col);
        }
        // the brace, corner to corner, two pixels thick with its lit upper edge
        const x0 = 2, x1 = w - 3, y0 = h - 3, y1 = th + 3;
        for (let i = 0; i <= x1 - x0; i++) { const y = Math.round(y0 + (y1 - y0) * i / (x1 - x0)); put(x0 + i, y, P.frame[1]); put(x0 + i, y - 1, P.frame[0]); }
        for (const [x, y] of [[0, th + 1], [w - 2, th + 1], [0, h - 2], [w - 2, h - 2]]) put(x + (x ? 0 : 1), y, P.nail);
      }]);
    });
  },
  // what is left of one: the foot of the staves, jagged, inside the bottom hoop; or the bottom of a crate and two boards
  wreck(kind) {
    return this.get('wreck' + kind, () => {
      if (kind === 'barrel') {
        const B = this.WOODB, tops = [3, 1, 4, 2, 0, 3, 5, 2, 4, 1, 3, 4, 2, 4];
        return this.layers(18, 9, 8, 7, [put => {
          for (let y = 1; y < 5; y++) for (let x = 2; x < 13; x++) { const ex = (x + 0.5 - 7.5) / 5.6, ey = (y + 0.5 - 3) / 2.2; if (ex * ex + ey * ey <= 1) put(x, y, '#1e1418'); }     // the dark inside
          for (let x = 1; x < 14; x++) {
            const u = (x + 0.5 - 7.5) / 6.5, top = 3 + tops[x] - 1; if (Math.abs(u) > 1) continue;
            for (let y = Math.min(top, 5); y < 8; y++) put(x, y, y === 6 ? this.HOOP[u < -0.4 ? 0 : u < 0.4 ? 1 : 2] : y === Math.min(top, 5) ? B.L : u < -0.3 ? B.L : u < 0.4 ? B.M : B.D);
          }
        }, put => { for (let i = 0; i < 6; i++) { put(12 + i, 7 - (i >> 2), i < 4 ? B.L : B.M); put(12 + i, 8 - (i >> 2), B.D); } }]);
      }
      const P = this.CRATEP;
      return this.layers(20, 9, 9, 7, [put => {
        for (let y = 2; y < 6; y++) for (let x = 2; x < 16; x++) put(x, y, y === 2 ? P.front[2] : (x % 5 === 4 ? P.top[2] : P.top[1]));
        for (let x = 2; x < 16; x++) { put(x, 6, P.frame[1]); put(x, 7, P.frame[2]); }
        for (const x of [2, 3, 14, 15]) for (let y = (x === 2 || x === 15) ? 1 : 3; y < 6; y++) put(x, y, P.frame[x === 15 ? 2 : 1]);
      }, put => { for (let i = 0; i < 9; i++) { const y = 4 + Math.round(i * 0.35); put(i, y, P.front[0]); put(i, y + 1, P.front[2]); } }, put => { for (let i = 0; i < 6; i++) { put(13 + i, 1 + (i >> 1), P.frame[0]); put(13 + i, 2 + (i >> 1), P.frame[2]); } }]);
    });
  },

  // ---- the dead. Bones in four tones, sockets near black; pieces drawn one over another
  BONEP: { H: '#e2d8be', L: '#c4b698', M: '#988a74', S: '#6a5e62', E: '#241c28' },
  skull(put, x, y, view) {
    const rows = {
      front: ['.HHLL..', 'HHHLLM.', 'HLLLLLM', 'LEELEEM', 'LEEMEEM', '.LMEMS.', '.LSLSL.'],
      right: ['..HHL..', '.HHLLM.', 'HHLLLLM', 'HLLLEEM', 'LLLMEES', '.LMMMLS', '..SLSLS'],
      left: ['..HHL..', '.HHLLL.', 'HLLLLLM', 'EELLLLM', 'EELMLLM', 'LMMMLMS', 'LSLSM..'],
      dome: ['.HHL.', 'HHLLM', 'LLLMM', '.MMS.'],
    }[view];
    this.rows(put, x, y, rows, this.BONEP);
  },
  // a long bone from (x0,y0) to (x1,y1): a lit shaft with a shaded underside and a knuckle at each end
  bone(put, x0, y0, x1, y1, k = 2) {
    const B = this.BONEP, n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1, flat = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
    for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n); put(x, y, B.L); if (flat) put(x, y + 1, B.M); else put(x + 1, y, B.M); }
    for (const [x, y, s] of [[x0, y0, -1], [x1, y1, 1]]) {
      if (flat) { const d = Math.sign(x1 - x0) * s; put(x, y - 1, B.H); put(x + d, y - 1, B.L); put(x + d, y, B.L); put(x + d, y + 1, B.M); put(x, y + 1, B.M); if (k > 2) put(x + d, y + 2, B.S); }
      else { const d = Math.sign(y1 - y0) * s; put(x - 1, y, B.H); put(x - 1, y + d, B.L); put(x, y + d, B.L); put(x + 1, y + d, B.M); }
    }
    if (flat) put(Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2) - 0, B.H);
  },
  rib(put, x, y, w, dir = 1) { const B = this.BONEP; for (let i = 0; i < w; i++) { const u = i / (w - 1), yy = y - Math.round(Math.sin(u * Math.PI) * 2); put(x + i * dir, yy, u < 0.5 ? B.H : B.L); put(x + i * dir, yy + 1, B.S); } },
  spine(put, x, y, n, dx = 2) { const B = this.BONEP; for (let i = 0; i < n; i++) { put(x + i * dx, y, B.L); put(x + i * dx + 1, y, B.M); put(x + i * dx, y + 1, B.S); } },
  IRONP: { H: '#a8acba', L: '#7e8292', M: '#535564', D: '#33333e', r: '#7a4a2e', R: '#9a6038', o: '#b07848' },
  // a nasal helm: a pointed iron cap, a brim band, the nose bar down over the face
  helm(put, x, y) {
    this.rows(put, x, y, ['...LM...', '..HLMD..', '.HLLMMD.', '.LLMMRD.', 'HLLMrMDD', 'MMMMMDDD', '...MD...', '...MD...'], this.IRONP);
  },
  // a breastplate gone to rust, stood against the heap: neck and arm holes, a ridge down the middle
  cuirass(put, x, y) {
    this.rows(put, x, y, ['.LM...MD.', 'HLMr.rMMD', 'HLLRoRMMD', 'LLRoHRMRD', 'LLLRHMrMD', '.LRRLMMD.', '.LLrLMRD.', '..LRLMD..', '..MMMDD..'], this.IRONP);
  },
  // an old sword driven point first into the heap: pommel, grip, guard, the blade going in
  sword(put, x, y, n) {
    const I = this.IRONP; put(x + 3, y, '#c09a50'); put(x + 4, y, '#8a6a30'); put(x + 3, y + 1, '#8a6a30');
    for (let j = 2; j < 5; j++) { put(x + 3, y + j, j % 2 ? '#5a3a26' : '#3a2620'); put(x + 4, y + j, '#2a1c1a'); }
    for (let i = 0; i < 8; i++) put(x + i, y + 5, i < 2 ? '#c09a50' : i < 6 ? '#9a7638' : '#6a5028');
    put(x, y + 6, '#6a5028'); put(x + 7, y + 6, '#4a381c');
    for (let j = 0; j < n; j++) { put(x + 2, y + 6 + j, I.H); put(x + 3, y + 6 + j, j % 6 === 4 ? I.R : I.L); put(x + 4, y + 6 + j, I.M); put(x + 5, y + 6 + j, I.D); }
  },
  // a heap of bones in a corner, drawn for a west corner (highest at its back left; mirrored for the east). shape 0..2;
  // extra: '' | 'helm' (on the top skull) | 'helm2' (lying by itself) | 'cuirass' | 'sword'
  pile(shape, extra, east) {
    return this.get(['pile', shape, extra, east ? 'E' : 'W'].join('_'), () => {
      const W = 34, H = 30, by = 27, P = [];
      const bk = [], fr = [];
      if (shape === 0) {
        bk.push(p => this.bone(p, 2, by - 10, 13, by - 13), p => this.bone(p, 5, by - 6, 1, by - 15), p => { this.rib(p, 9, by - 7, 6); this.rib(p, 10, by - 5, 6); }, p => this.spine(p, 14, by - 4, 4));
        bk.push(p => this.skull(p, 2, by - 21, 'front'));
        fr.push(p => this.bone(p, 6, by - 2, 18, by - 4), p => this.skull(p, 13, by - 10, 'right'), p => this.bone(p, 18, by, 27, by - 1), p => this.rib(p, 1, by - 1, 5));
      } else if (shape === 1) {
        bk.push(p => this.bone(p, 1, by - 14, 10, by - 9), p => this.bone(p, 12, by - 11, 4, by - 4), p => this.spine(p, 3, by - 7, 5), p => { this.rib(p, 12, by - 7, 6); this.rib(p, 13, by - 5, 6); });
        bk.push(p => this.skull(p, 5, by - 19, 'right'));
        fr.push(p => this.skull(p, 0, by - 7, 'dome'), p => this.bone(p, 7, by - 1, 20, by - 2), p => this.bone(p, 20, by - 5, 26, by), p => this.skull(p, 15, by - 9, 'left'));
      } else {
        bk.push(p => this.bone(p, 1, by - 4, 3, by - 17), p => this.bone(p, 4, by - 12, 15, by - 9), p => { this.rib(p, 6, by - 6, 7); this.rib(p, 7, by - 4, 6); this.rib(p, 7, by - 8, 6); });
        bk.push(p => this.skull(p, 0, by - 23, 'front'), p => this.skull(p, 9, by - 16, 'dome'));
        fr.push(p => this.spine(p, 14, by - 2, 5), p => this.bone(p, 3, by, 14, by - 1), p => this.skull(p, 16, by - 8, 'front'), p => this.bone(p, 22, by - 2, 28, by - 3));
      }
      const top = { 0: [2, by - 21], 1: [5, by - 19], 2: [0, by - 23] }[shape];
      if (extra === 'sword') P.push(p => this.sword(p, shape === 1 ? 8 : 9, 0, 22));
      P.push(...bk);
      if (extra === 'helm') P.push(p => this.helm(p, top[0], top[1] - 3));
      if (extra === 'cuirass') P.push(p => this.cuirass(p, shape === 2 ? 11 : 12, by - 14));
      P.push(...fr);
      if (extra === 'helm2') P.push(p => this.helm(p, 20, by - 8));
      const s = this.layers(W, H, 4, by, P);
      return east ? this.flip(s) : s;
    });
  },
  // a loose bone or two lying on the floor near a heap (flat: painted into the ground)
  stray(k) {
    return this.get('stray' + k, () => this.layers(14, 8, 7, 5, [[p => this.bone(p, 2, 4, 11, 2)], [p => this.bone(p, 1, 3, 9, 4), p => this.rib(p, 6, 5, 5)], [p => this.skull(p, 4, 1, 'dome')], [p => this.rib(p, 2, 4, 6), p => this.rib(p, 4, 6, 6)]][k]));
  },

  // ---- the torch: a riveted plate on the wall, an arm, an iron cradle with the brand standing in it. The flame is drawn
  // live (flame()); the anchor is the brand's top
  bracket(lit) {
    return this.get('bracket' + lit, () => {
      const I = this.IRONP;
      return this.layers(11, 18, 5, 0, [put => {
        this.rows(put, 4, 9, ['LMD', 'HMD', 'LMD', 'LMD', 'LMD', 'HMD', 'MDD'], I);                                     // the strap on the wall, two rivets
      }, put => {
        put(4, 0, lit ? '#e8963e' : '#2c2224'); put(5, 0, lit ? '#b0501e' : '#1e1818'); put(6, 0, lit ? '#7a3018' : '#1e1818');       // the brand: burning or burnt out
        put(4, 1, '#3c2620'); put(5, 1, '#2c1c1a'); put(6, 1, '#221616');
        for (let y = 2; y < 5; y++) { put(4, y, '#8a6036'); put(5, y, '#6a4628'); put(6, y, '#4a3020'); }
      }, put => {
        this.rows(put, 0, 3, ['H.L.M.M.D', 'H.L.M.M.D', 'LLLMMMMDD', '.LLMMMDD.', '..LMMDD..', '...LMD...', '...LMD...'], I);       // the cradle: its bars round the brand, the cup, the stem
      }]);
    });
  },
  // a flame hf tall standing on (x, y): four flat tones nested, swaying more toward the tip, moving in steps like a drawn flame
  flame(c, x, y, hf, seed) {
    const tq = Math.floor(Game.time * 12) / 12, L = [['#8e2a14', 3.0, 1], ['#d8641c', 2.4, 0.82], ['#ffaa36', 1.5, 0.58], ['#ffe6a0', 0.7, 0.3]];
    const pulse = 1 + Math.sin(tq * 9 + seed) * 0.12 + Math.sin(tq * 17 + seed * 2.3) * 0.08;
    for (const [col, wk, hk] of L) {
      c.fillStyle = col; const hh = Math.round(hf * hk * pulse);
      for (let j = 0; j < hh; j++) {
        const u = j / (hf * pulse), prof = u < 0.2 ? 0.7 + u * 1.5 : Math.pow(1 - (u - 0.2) / 0.8, 0.8);
        const sway = Math.sin(tq * 10 + j * 0.5 + seed) * u * 1.8 + Math.sin(tq * 21 + j * 0.9 + seed * 2) * u * 0.9, hw = wk * prof;
        if (hw < 0.3) continue;
        const x0 = Math.round(x + sway - hw), x1 = Math.round(x + sway + hw);
        c.fillRect(x0, y - j, Math.max(1, x1 - x0), 1);
      }
    }
  },
  // ---- growth (muted: moss and old grass, nothing bright)
  GR: ['#1e2a26', '#2e4034', '#42583f', '#5c7048', '#7e8a5c'],
  // a tuft of grass: blades fanned from one root, the base dark, the tips pale; lean -2..2 bends the tips (it sways in the
  // draught, and parts round a body walking through)
  tuft(kind, lean) {
    return this.get(['tuft', kind, lean].join('_'), () => {
      const G = this.GR, spec = [[4, 5, 3], [6, 7, 4], [7, 9, 5], [9, 11, 6], [5, 7, 7]][kind], n = spec[0], h = spec[1], spread = spec[2];
      return this.draw(26, 16, 12, 14, put => {
        for (let b = 0; b < n; b++) {
          const f = n === 1 ? 0 : b / (n - 1) * 2 - 1, bh = Math.round(h * (1 - Math.abs(f) * 0.42) - ((b * 7 + kind) % 3 === 1 ? 2 : 0)), rx = 12 + f * spread * 0.4;
          for (let j = 0; j <= bh; j++) {
            const u = j / bh, x = rx + (f * spread * 0.45 + lean * 1.3) * u * u + f * 0.7 * u;
            put(x, 14 - j, u > 0.82 ? (b % 3 === 1 ? G[4] : G[3]) : u > 0.45 ? G[b % 2 ? 3 : 2] : u > 0.15 ? G[2] : G[1]);
          }
        }
        for (let i = -Math.round(spread * 0.5); i <= Math.round(spread * 0.5); i++) put(12 + i, 15, G[0]);
      }, false);
    });
  },
  // a fern: fronds arching out and down from the crown, leaflets in pairs shrinking to the tip, lit on their upper side
  fern(kind, lean) {
    return this.get(['fern', kind, lean].join('_'), () => {
      const G = this.GR, fr = kind ? [-2.7, -2.2, -1.8, -1.35, -0.95, -0.45] : [-2.65, -2.05, -1.57, -1.1, -0.5];
      return this.draw(34, 20, 16, 18, put => {
        for (let i = -6; i <= 6; i++) put(16 + i, 19, G[0]);
        fr.forEach((a, q) => {
          const L = (Math.abs(a + 1.57) < 0.3 ? 10 : 12) + kind, ca = Math.cos(a), sa = Math.sin(a), back = q % 2 === 0;
          const pts = [];
          for (let j = 0; j <= L; j++) { const u = j / L; pts.push([16 + ca * j * 1.05 + lean * u * u * 1.6, 18 + sa * j * 1.2 + u * u * 4]); }
          pts.forEach(([x, y], j) => {
            const u = j / L;
            if (j >= 2 && j < L && j % 2 === 1) { const s = Math.max(1, Math.round((1 - u) * 3.2)); for (let k = 1; k <= s; k++) { put(x - sa * k, y + ca * k * 0.5 - 1, back ? G[2] : G[3]); put(x + sa * k, y - ca * k * 0.5 + 1, back ? G[1] : G[2]); } }
          });
          pts.forEach(([x, y], j) => put(x, y, j / L < 0.25 ? G[1] : back ? G[2] : G[3]));
          const [ex, ey] = pts[L]; put(ex + Math.sign(ca), ey + 1, G[4]);
        });
      }, false);
    });
  },
  // a small fern growing out of a crack in a wall: fronds fanning down and out (anchored at its root)
  wallFern(k) {
    return this.get('wfern' + k, () => {
      const G = this.GR, fr = [[-2.6, 6], [-1.9, 5], [-0.6, 6], [0.2, 5], [2.9, 4]].slice(0, 3 + k);
      return this.draw(16, 12, 8, 4, put => {
        for (const [a, L] of fr) for (let j = 0; j <= L; j++) { const u = j / L, x = 8 + Math.cos(a) * j, y = 4 + Math.sin(a) * j * 0.7 + u * u * 4; put(x, y, u < 0.3 ? G[1] : u > 0.8 ? G[4] : G[3]); if (j % 2 === 1 && j < L) put(x, y + 1, G[2]); }
        put(8, 4, G[0]); put(8, 5, G[0]);
      }, false);
    });
  },
  // a clump of mushrooms. kind: 'tan' | 'red' | 'pale' | 'glow'; n caps of uneven height. Each cap a dome lit from the
  // upper left over a dark rim of gills, on a pale stem
  shroom(kind, n) {
    return this.get(['shroom', kind, n].join('_'), () => {
      const P = { tan: ['#c8a676', '#a07c50', '#6e5034', '#3e2c22', '#d0c4a8', '#968a78'], red: ['#b86650', '#8e4234', '#5e2a26', '#341a1c', '#d4c8ae', '#968a78'],
        pale: ['#d8ceb6', '#aca088', '#7a6e66', '#3e3436', '#c4baa6', '#8a8076'], glow: ['#98d4bc', '#58a490', '#2e6c62', '#1a3836', '#84bcac', '#46807a'] }[kind];
      const caps = [[8, 3, 7], [14, 1, 5], [3, 0, 5], [18, 2, 5], [11, 0, 3]].slice(0, n);
      return this.layers(22, 14, 9, 13, caps.map(([cx, sh, w]) => put => {
        const hw = (w - 1) / 2, top = 13 - sh - 3 - (w >= 5 ? 1 : 0), g = top + (w >= 5 ? 3 : 2);
        for (let j = g; j <= 13; j++) { put(cx, j, P[4]); if (w >= 7) put(cx + 1, j, P[5]); }
        for (let i = -hw + 1; i <= hw - 1; i++) put(cx + i, top, i < 0 ? P[0] : i < hw - 1 ? P[1] : P[2]);
        for (let r = top + 1; r < g; r++) for (let i = -hw; i <= hw; i++) put(cx + i, r, i < -hw + 2 && r === top + 1 ? P[0] : i < hw - 1 - (r - top - 1) ? P[1] : P[2]);
        for (let i = -hw + 1; i <= hw - 1; i++) put(cx + i, g, i === 0 ? P[5] : P[3]);
        if (kind === 'red' && w >= 5) { put(cx - 1, top + 1, P[4]); put(cx + 1, top, P[4]); }
        if (kind === 'glow') { put(cx - 1, top, '#c8f2e2'); if (w >= 5) put(cx + 1, top + 1, '#bff4e0'); }
        if (w >= 7) for (let i = -hw + 2; i <= hw - 2; i++) put(cx + i, top - 1, i < 1 ? P[0] : P[1]);
      }));
    });
  },
  // debris: a stave or a splinter l long at one of eight turns
  chip(l, turn, col) {
    return this.get(['chip', l, turn, col].join('_'), () => {
      const a = turn / 8 * Math.PI, dx = Math.cos(a), dy = Math.sin(a) * 0.7;
      return this.draw(12, 12, 6, 6, put => { for (let i = -l / 2; i <= l / 2; i++) put(6 + dx * i, 6 + dy * i, col); }, l > 3);
    });
  },
};

// ------------------------------------------------------------------ painting into the room's own stone
// A window onto the arena's baked pictures round a room: read a pixel's kind (floor, wall face, wall top, pit) from the
// arena's masks, tint or set pixels, write it back. The floor picture already holds the walls (it is what is drawn
// first); the tops are also their own layer, drawn again over the bodies, so a pixel on a top is written to both.
class PropPaint {
  constructor(arena, x0, y0, x1, y1) {
    this.A = arena; this.x0 = Math.max(0, x0 | 0); this.y0 = Math.max(0, y0 | 0); this.w = Math.min(arena.w, x1 | 0) - this.x0; this.h = Math.min(arena.h, y1 | 0) - this.y0;
    this.g = arena.floorC.getContext('2d'); this.t = arena.topC.getContext('2d');
    this.im = this.g.getImageData(this.x0, this.y0, this.w, this.h); this.top = this.t.getImageData(this.x0, this.y0, this.w, this.h); this.d = this.im.data;
  }
  inside(x, y) { return x >= this.x0 && y >= this.y0 && x < this.x0 + this.w && y < this.y0 + this.h; }
  // 0 floor, 1 wall face, 2 wall top (or any rock), 3 a pit, -1 outside the window
  kind(x, y) {
    if (!this.inside(x, y)) return -1;
    const A = this.A, i = y * A.w + x;
    if (A.faceM[i]) return 1;
    if (A.mask[i] === 1) return 2;
    return A.pitM && A.pitM[i] ? 3 : 0;
  }
  lum(x, y) { const o = ((y - this.y0) * this.w + x - this.x0) * 4, d = this.d; return d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; }
  // blend a pixel toward colour c by k (1 = set). only: the kind it must be (or -1 for any)
  set(x, y, c, k = 1, only = -1) {
    x = Math.round(x); y = Math.round(y); const q = this.kind(x, y);
    if (q < 0 || q === 3 || (only >= 0 && q !== only)) return false;
    const o = ((y - this.y0) * this.w + x - this.x0) * 4;
    for (const d of q === 2 ? [this.d, this.top.data] : [this.d]) { d[o] += (c[0] - d[o]) * k; d[o + 1] += (c[1] - d[o + 1]) * k; d[o + 2] += (c[2] - d[o + 2]) * k; }
    return true;
  }
  commit() { this.g.putImageData(this.im, this.x0, this.y0); this.t.putImageData(this.top, this.x0, this.y0); }
  // a sprite stamped onto the picture (after commit)
  stamp(s, x, y) { this.g.drawImage(s.cv, Math.round(x) - s.ax, Math.round(y) - s.ay); }
}

// ------------------------------------------------------------------ a dressed room
// One per room, in Game.hazards: it keeps what moves (flames, embers, grass that parts, spores, debris), what breaks
// (barrels, crates) and what merely stands (bone piles, mushrooms), and hands the standing things to the depth sort.
class PropRoom {
  constructor(arena, room) {
    this.ground = true; this.A = arena; this.room = room; this.y = room.y0;
    this.torches = []; this.stand = []; this.breaks = []; this.tufts = []; this.debris = []; this.embers = []; this.spores = []; this.glows = []; this.wrecks = [];
    this.rustle = 0;
  }
  near(m = 60) { const R = this.room; return R.x1 > Cam.fx - m && R.x0 < Cam.fx + W + m && R.y1 > Cam.fy - m && R.y0 - 60 < Cam.fy + H + m; }
  update(dt, G) {
    if (!this.near(140)) return true;
    this.rustle -= dt;
    // torches: embers lifting off the flame now and then
    for (const t of this.torches) if (t.lit && rnd() < dt * 2.2) this.embers.push({ x: t.x + 0.5 + rr(-1.5, 1.5), y: t.y - PropRoom.TORCH - 6, vx: rr(-5, 5), vy: rr(-16, -8), life: rr(0.5, 1.1), max: 1.1 });
    for (const e of this.embers) { e.life -= dt; e.x += e.vx * dt + Math.sin(e.life * 9) * 6 * dt; e.y += e.vy * dt; }
    if (this.embers.length) this.embers = this.embers.filter(e => e.life > 0);
    // tall growth sways, and parts round whatever walks through it
    const bodies = [G.player].concat(G.enemies);
    for (const t of this.tufts) {
      let push = 0;
      for (const b of bodies) {
        if (b.dead || b.z > 6) continue;
        const dx = t.x - b.x, dy = (t.y - b.y) * 1.5, d = Math.hypot(dx, dy), R = (b.r || 6) + 6;
        if (d >= R) continue;
        push += (dx === 0 ? t.side : Math.sign(dx)) * (1 - d / R) * 3.2;
        if (!t.in && Math.hypot(b.vx || 0, b.vy || 0) > 20) { t.in = 0.4; t.v += (dx >= 0 ? 1 : -1) * 9; if (this.rustle <= 0) { this.rustle = 0.16; Audio2.noiseBurst({ dur: 0.09, f0: 5200, f1: 2600, q: 0.8, vol: 0.035, a: 0.02, verb: 0.05 }); } }
      }
      if (t.in > 0) t.in -= dt;
      const want = clamp(push, -2, 2) + Math.sin(Game.time * 1.4 + t.ph) * 0.45;
      t.v += ((want - t.lean) * 90 - t.v * 11) * dt; t.lean = clamp(t.lean + t.v * dt, -2.4, 2.4);
    }
    // spores adrift in the garden
    for (const s of this.spores) { s.t += dt; s.x += (Math.sin(s.t * 0.7 + s.ph) * 5 + 2) * dt; s.y += (Math.cos(s.t * 0.5 + s.ph * 2) * 3 - 1.5) * dt; if (s.t > s.life) Object.assign(s, this.sporeAt(), { t: 0 }); }
    // the mushrooms' own light: kept alive in the light map while the room is near
    for (const g of this.glows) { g.f.life = g.f.max * (0.55 + Math.sin(Game.time * 1.3 + g.ph) * 0.12); if (!Light.flashes.includes(g.f)) Light.flashes.push(g.f); }
    // heavy things walk through barrels
    for (const b of this.breaks) for (const e of G.enemies) if (!b.gone && !e.dead && (e.boss || e.mass >= 3) && Math.hypot(e.x - b.x, (e.y - b.y) * 1.2) < e.r + b.r + 3) this.smash(G, b, Math.atan2(b.y - e.y, b.x - e.x));
    // what a smashed one throws about
    for (const p of this.debris) {
      p.t += dt; if (p.rest) continue;
      p.vz -= 420 * dt; p.z += p.vz * dt; const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (!this.A.solid(nx, ny)) { p.x = nx; p.y = ny; } else { p.vx *= -0.4; p.vy *= -0.4; }
      p.turn += p.spin * dt;
      if (p.z <= 0) { p.z = 0; if (p.vz < -70) { p.vz *= -0.35; p.vx *= 0.5; p.vy *= 0.5; p.spin *= 0.5; } else { p.rest = true; p.t = 0; } }
    }
    if (this.debris.length) this.debris = this.debris.filter(p => !p.rest || p.t < p.life);
    return true;
  }
  sporeAt() { const R = this.room; return { x: rr(R.x0 + 8, R.x1 - 8), y: rr(R.y0 + 48, R.y1 + 4), ph: rr(0, 6), life: rr(5, 9) }; }
  // a barrel or a crate goes to pieces: staves and splinters thrown the way of the blow, dust, the wreck left on the floor
  smash(G, b, dir) {
    if (b.gone) return; b.gone = true;
    for (const i of b.cells) this.A.mask[i] = 0;
    G.navs = {};
    const wood = b.kind === 'barrel' ? [PropArt.WOODB.L, PropArt.WOODB.M, PropArt.WOODB.D] : [PropArt.CRATEP.front[0], PropArt.CRATEP.frame[1], PropArt.CRATEP.top[1]];
    for (let k = 0, n = b.kind === 'barrel' ? 9 : 8; k < n; k++) {
      const a = dir + rr(-1.3, 1.3), v = rr(30, 120), stave = k < 5;
      this.debris.push({ x: b.x + rr(-4, 4), y: b.y + rr(-2, 2), z: rr(3, 12), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: rr(60, 170), turn: rr(0, 8), spin: rr(-14, 14), l: stave ? (b.kind === 'barrel' ? 6 : 7) : rr(2, 4) | 0, col: wood[k % 3], life: rr(7, 11), t: 0, rest: false });
    }
    if (b.kind === 'barrel') this.debris.push({ x: b.x, y: b.y, z: 8, vx: Math.cos(dir) * 50, vy: Math.sin(dir) * 30, vz: 120, turn: 0, spin: 9, l: 5, col: PropArt.HOOP[2], life: 10, t: 0, rest: false });
    this.wrecks.push({ x: b.x, y: b.y, s: PropArt.wreck(b.kind === 'barrel' ? 'barrel' : 'crate') });
    FX.puff(b.x, b.y - 4, 9, 46, null, '#7a6a58'); FX.puff(b.x, b.y, 5, 30, dir, '#5e5048'); FX.spark(b.x, b.y - 8, dir, 5, 150, '#d8c8a0');
    Cam.shake(0.12); Light.flash(b.x, b.y - 8, 26, '150,130,100', 0.08);
    Audio2.noiseBurst({ dur: 0.07, f0: 2400, f1: 500, q: 1.2, vol: 0.5, a: 0.002, verb: 0.2 }); Audio2.noiseBurst({ dur: 0.22, f0: 700, f1: 160, q: 0.9, type: 'lowpass', vol: 0.5, a: 0.004, verb: 0.25 });
    Audio2.tone({ dur: 0.09, f0: 210, f1: 90, type: 'triangle', vol: 0.3, verb: 0.2 });
    for (let i = 0; i < 3; i++) Audio2.noiseBurst({ dur: 0.04, f0: 3000 + i * 500, f1: 1200, q: 3, vol: 0.14, delay: 0.05 + i * 0.045, verb: 0.2 });
    if (typeof Loot !== 'undefined' && Loot.fromProp) Loot.fromProp(b.x, b.y, b.kind);
  }
  // ground stage: flames on the far wall, shadows of what stands, what lies flat
  draw(c) {
    if (!this.near()) return;
    c.fillStyle = 'rgba(8,6,14,0.34)';
    for (const b of this.breaks) if (!b.gone) { c.fillRect(Math.round(b.x) - b.r + 1, Math.round(b.y) - 1, b.r * 2 + 1, 3); c.fillRect(Math.round(b.x) - b.r + 3, Math.round(b.y) + 2, b.r * 2 - 2, 1); }
    for (const o of this.stand) if (o.pile) { const x = Math.round(o.x) - (o.sx > 0 ? 3 : 25), y = Math.round(o.y); c.fillRect(x, y - 2, 28, 3); c.fillRect(x + 3, y + 1, 22, 1); }
    for (const w of this.wrecks) c.drawImage(w.s.cv, Math.round(w.x) - w.s.ax, Math.round(w.y) - w.s.ay);
    for (const p of this.debris) if (p.rest) { const s = PropArt.chip(p.l, ((p.turn | 0) % 8 + 8) % 8, p.col); if (p.t > p.life - 1) c.globalAlpha = Math.max(0, p.life - p.t); c.drawImage(s.cv, Math.round(p.x) - s.ax, Math.round(p.y) - s.ay); c.globalAlpha = 1; }
    for (const t of this.torches) if (t.lit) PropArt.flame(c, t.x + 0.5, t.y - PropRoom.TORCH + 1, 10, t.ph);
    for (const e of this.embers) { const k = e.life / e.max; c.fillStyle = k > 0.6 ? '#ffd27a' : k > 0.3 ? '#ff8a2a' : '#a8341a'; c.fillRect(Math.round(e.x), Math.round(e.y), 1, 1); }
  }
  // standing: sorted with the bodies by the floor line each stands on
  items(G, c, list) {
    if (!this.near()) return;
    const put = (s, x, y) => c.drawImage(s.cv, Math.round(x) - s.ax, Math.round(y) - s.ay);
    for (const o of this.stand) list.push([o.y, () => put(o.s, o.x, o.y)]);
    for (const b of this.breaks) if (!b.gone) list.push([b.y, () => { put(b.s, b.x, b.y); if (b.top) put(b.top, b.x + b.tx, b.y - b.s.ay + 2); }]);
    for (const t of this.tufts) list.push([t.y, () => put(t.fern ? PropArt.fern(t.kind, Math.round(t.lean)) : PropArt.tuft(t.kind, Math.round(t.lean)), t.x, t.y)]);
    for (const p of this.debris) if (!p.rest) list.push([p.y, () => put(PropArt.chip(p.l, ((p.turn | 0) % 8 + 8) % 8, p.col), p.x, p.y - p.z)]);
    if (this.spores.length) list.push([this.room.y1 + 20, () => {
      for (const s of this.spores) { const k = Math.sin(Math.PI * s.t / s.life); c.globalAlpha = 0.5 * k; c.fillStyle = '#c8e6b0'; c.fillRect(Math.round(s.x), Math.round(s.y - 14), 1, 1); }
      c.globalAlpha = 1;
    }]);
  }
}

PropRoom.TORCH = 30;        // the brand's top stands this far above the foot of the wall it hangs on

// ------------------------------------------------------------------ dressing
const Props = {
  rooms: [],
  // every breakable within reach of a blow: test(x, y, r) says whether a body there would be hit; dir is the way the blow travels
  hitBy(G, test, dir) {
    let n = 0;
    for (const h of G.hazards) if (h instanceof PropRoom) for (const b of h.breaks) if (!b.gone && test(b.x, b.y, b.r)) { h.smash(G, b, dir); n++; }
    return n;
  },
  // the breakable a thing flying at ground (x, y), height z would strike
  at(G, x, y, z) {
    for (const h of G.hazards) if (h instanceof PropRoom) for (const b of h.breaks) if (!b.gone && z < b.h && Math.abs(b.x - x) < b.r + 2 && Math.abs(b.y - y) < b.r / 1.3 + 4) return { room: h, b };
    return null;
  },
  // the breakable whose picture is under a point on the screen (in world pixels): { b, h: the height pointed at } (nearest first)
  under(G, x, y) {
    let best = null;
    for (const h of G.hazards) if (h instanceof PropRoom) for (const b of h.breaks) if (!b.gone && Math.abs(x - b.x) <= b.r + 1 && y <= b.y + 2 && y >= b.y - b.h && (!best || b.y > best.b.y)) best = { b, h: clamp(b.y - y, 2, b.h - 2) };
    return best;
  },
  // a small repeatable noise: 0..1 for a whole-number point and a seed
  hash(x, y, s) { let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; },
  // smooth noise at a scale (bilinear between hashed corners)
  noise(x, y, sc, s) {
    const gx = Math.floor(x / sc), gy = Math.floor(y / sc), fx = x / sc - gx, fy = y / sc - gy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = this.hash(gx, gy, s), b = this.hash(gx + 1, gy, s), c = this.hash(gx, gy + 1, s), d = this.hash(gx + 1, gy + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },
  // A room described only by the rectangle cut out of the rock (as the generator and dungeonArena give it: its top edge is
  // the top of the far wall's face, the floor starts 48 px lower), measured off the arena: where the far wall runs unbroken,
  // the side walls, the corners, the doorways (gaps in the walls), the free floor. For rooms made by hand (tests, the fixed
  // dungeon); the generator gives all this.
  survey(arena, o) {
    const R = Object.assign({ id: 'h' + (this.made = (this.made || 0) + 1), kind: 'hall', depth: 1, theme: { dark: false, growth: 0, rot: 0 }, enemies: [], entered: false, cleared: false, avoid: [] }, o);
    R.theme = Object.assign({ dark: false, growth: 0, rot: 0 }, o.theme || {});
    const fy = R.y0 + 48;
    R.cx = (R.x0 + R.x1) / 2; R.cy = (fy + R.y1) / 2; R.doors = []; R.wallN = []; R.wallW = []; R.wallE = [];
    const S = (x, y) => arena.solid(x, y), run = (n, open, emit) => { let a = -1; for (let i = 0; i <= n; i++) { const o_ = i < n && open(i); if (o_ && a < 0) a = i; if (!o_ && a >= 0) { emit(a, i); a = -1; } } };
    run(R.x1 - R.x0, i => !S(R.x0 + i, R.y0 - 2), (a, b) => R.doors.push({ x: R.x0 + (a + b) / 2, y: fy, w: b - a, dir: 'n' }));
    run(R.x1 - R.x0, i => !S(R.x0 + i, R.y1 + 1), (a, b) => R.doors.push({ x: R.x0 + (a + b) / 2, y: R.y1, w: b - a, dir: 's' }));
    run(R.y1 - fy, i => !S(R.x0 - 2, fy + i), (a, b) => R.doors.push({ x: R.x0, y: fy + (a + b) / 2, w: b - a, dir: 'w' }));
    run(R.y1 - fy, i => !S(R.x1 + 1, fy + i), (a, b) => R.doors.push({ x: R.x1, y: fy + (a + b) / 2, w: b - a, dir: 'e' }));
    // the far wall: runs of columns with rock over them, split where the foot of the face steps
    const foot = x => { let y = R.y0; while (y < R.y1 && S(x, y)) y++; return y; };
    let cur = null;
    for (let x = R.x0; x <= R.x1; x++) {
      const ok = x < R.x1 && S(x, R.y0 - 2), y = ok ? foot(x) : 0;
      if (cur && (!ok || y !== cur.y)) { if (cur.x1 - cur.x0 >= 16) R.wallN.push(cur); cur = null; }
      if (ok && !cur) cur = { x0: x, x1: x + 1, y }; else if (ok) cur.x1 = x + 1;
    }
    run(R.y1 - fy, i => S(R.x0 - 2, fy + i), (a, b) => R.wallW.push({ x: R.x0, y0: fy + a, y1: fy + b }));
    run(R.y1 - fy, i => S(R.x1 + 1, fy + i), (a, b) => R.wallE.push({ x: R.x1, y0: fy + a, y1: fy + b }));
    const nearDoor = (x, y, m) => R.doors.some(d => Math.hypot(d.x - x, d.y - y) < m), clearAt = (x, y, m) => !arena.blocked(x, y, m) && !arena.pitNear(x, y, m);
    R.corners = [[R.x0 + 14, fy + 12, 1, 1], [R.x1 - 14, fy + 12, -1, 1], [R.x0 + 14, R.y1 - 10, 1, -1], [R.x1 - 14, R.y1 - 10, -1, -1]]
      .filter(([x, y]) => clearAt(x, y, 6) && !nearDoor(x, y, 52)).map(([x, y, sx, sy]) => ({ x, y, sx, sy }));
    R.free = [];
    for (let y = fy + 22; y < R.y1 - 12; y += 36) for (let x = R.x0 + 22; x < R.x1 - 14; x += 36) if (clearAt(x, y, 13) && !nearDoor(x, y, 46)) R.free.push({ x, y });
    return R;
  },
  // where a doorway lets onto the room's floor, and its span along the wall (the generator's door may give its middle or
  // its left end as x: whichever has open floor beyond the wall is taken)
  doorSpan(arena, R, d) {
    const fy = R.y0 + 48, dir = String(d.dir || '').toLowerCase();
    const NS = dir === 'n' || dir === 's' || (!dir && Math.abs(d.y - R.cy) / Math.max(1, R.y1 - fy) > Math.abs(d.x - R.cx) / Math.max(1, R.x1 - R.x0));
    const top = NS && (dir === 'n' || (!dir && d.y < R.cy)), west = !NS && (dir === 'w' || (!dir && d.x < R.cx));
    const w = d.w || 64, out = m => NS ? !arena.solid(m, top ? R.y0 - 6 : R.y1 + 6) : !arena.solid(west ? R.x0 - 6 : R.x1 + 6, m);
    let mid = NS ? d.x : d.y; if (!out(mid) && out(mid + w / 2)) mid += w / 2;
    return NS ? { ns: true, top, a: mid - w / 2, b: mid + w / 2, x: mid, y: top ? fy + 14 : R.y1 - 14, edge: top ? fy : R.y1 }
      : { ns: false, west, a: mid - w / 2, b: mid + w / 2, x: west ? R.x0 + 14 : R.x1 - 14, y: mid, edge: west ? R.x0 : R.x1 };
  },
  // can a body still walk between every doorway of the room (and its middle)? A flood over an 8 px grid of the room's floor
  linked(arena, R, spans) {
    const cs = 8, gx0 = Math.floor((R.x0 - 16) / cs), gy0 = Math.floor((R.y0 - 16) / cs), gw = Math.ceil((R.x1 + 16) / cs) - gx0, gh = Math.ceil((R.y1 + 16) / cs) - gy0;
    const open = (gx, gy) => gx >= 0 && gy >= 0 && gx < gw && gy < gh && !arena.blocked((gx + gx0) * cs + 4, (gy + gy0) * cs + 4, 8);
    const cell = (x, y) => { let best = -1, bd = 1e9; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const gx = Math.floor(x / cs) - gx0 + dx, gy = Math.floor(y / cs) - gy0 + dy; if (open(gx, gy) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = gy * gw + gx; } } return best; };
    const goals = spans.map(s => cell(s.x, s.y)).filter(i => i >= 0); const mid = cell(R.cx, R.cy); if (mid >= 0) goals.push(mid);
    if (goals.length < 2) return true;
    const seen = new Uint8Array(gw * gh), q = [goals[0]]; seen[goals[0]] = 1;
    while (q.length) { const i = q.pop(), x = i % gw, y = (i / gw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * gw + x + dx; if (open(x + dx, y + dy) && !seen[j]) { seen[j] = 1; q.push(j); } } }
    return goals.every(i => seen[i]);
  },

  // Dress one room. arena: the Arena; room: the generator's room (or Props.survey's); rng: a seeded Gen.rng.
  // The room's y0 is the top of its far wall's face; the floor starts 48 px below it (room.wallN gives the exact feet).
  dress(arena, room, rng) {
    const R = room, th = R.theme || {}, growth = clamp(th.growth || 0, 0, 3), depth = R.depth || 1, fy = R.y0 + 48;
    if (R.x1 - R.x0 < 48 || R.y1 - fy < 40) return null;
    const PR = new PropRoom(arena, R), seed = Math.floor(rng() * 1e9), kind = R.kind || 'hall';
    const spans = (R.doors || []).map(d => this.doorSpan(arena, R, d));
    const nearDoor = (x, y, m) => spans.some(s => s.ns ? Math.abs(y - s.edge) < m + 14 && x > s.a - m && x < s.b + m : Math.abs(x - s.edge) < m + 14 && y > s.a - m && y < s.b + m);
    const avoided = (x, y, m = 0) => (R.avoid || []).some(a => x > a[0] - m && x < a[2] + m && y > a[1] - m && y < a[3] + m);
    const spawnNear = (x, y, m) => (R.spawns || []).some(s => Math.hypot(s.x - x, s.y - y) < m);
    const floorAt = (x, y) => !arena.solid(x, y) && !arena.pitNear(x, y, 6);
    const P = new PropPaint(arena, R.x0 - 24, R.y0 - 24, R.x1 + 24, R.y1 + 24);
    const stamps = [];                                          // sprites laid on the floor and the wall after the pixel work
    const used = [];                                            // floor spots taken: { x, y, r }
    const clear = (x, y, r) => used.every(u => Math.hypot(u.x - x, (u.y - y) * 1.2) > u.r + r);
    const footAt = x => { let y = fy + 16; while (y > R.y0 - 4 && P.kind(x, y - 1) === 0) y--; return y; };     // the floor line under the far wall here

    // ---- 1. torches in iron brackets on the far wall's face: either side of a doorway in it, and spaced along a long run
    // of wall; never over a doorway, never on a side wall; none in a dark room; fewer deeper down, some burnt out
    if (!th.dark) {
      // One rule, so walls read alike: a doorway in the far wall gets a pair, one either side of it; a long stretch of wall
      // gets torches evenly spaced along it (one, two or three by its length) and a short stub between doorways none. A room
      // is lit or not as a whole (deeper down more rooms have gone dark: their brackets hold dead brands), never one torch here
      // and four there.
      const want = [], lit = rng.chance(clamp(1.08 - depth * 0.04, 0.5, 1));
      for (const s of R.wallN || []) {
        const L = s.x1 - s.x0; if (L < 24) continue;
        const dl = spans.findIndex(d => d.ns && d.top && Math.abs(d.b - s.x0) < 10), dr = spans.findIndex(d => d.ns && d.top && Math.abs(d.a - s.x1) < 10);
        const at = [];
        if (dl >= 0) at.push(s.x0 + 14);
        if (dr >= 0 && !(dl >= 0 && L < 60)) at.push(s.x1 - 14);
        const a = s.x0 + (dl >= 0 ? 14 : 0), b = s.x1 - (dr >= 0 ? 14 : 0), span = b - a;
        // the stretch beyond a doorway's pair: another only where it runs on a long way; a wall with no doorway: by length
        const n = dl >= 0 || dr >= 0 ? (span >= 240 ? Math.floor(span / 200) : 0) : L < 72 ? 0 : L < 160 ? 1 : L < 320 ? 2 : 3;
        for (let k = 1; k <= n; k++) at.push(a + span * k / (n + 1));
        for (const x of at) want.push({ x: Math.round(x), y: s.y, dead: !lit });
      }
      for (const t of want) {
        let ok = !PR.torches.some(o => Math.abs(o.x - t.x) < 40);
        for (let j = 12; j <= 40 && ok; j += 4) for (const dx of [-5, 0, 5]) if (P.kind(t.x + dx, t.y - j) !== 1) ok = false;          // only on a real wall face
        if (!ok) continue;
        t.lit = !t.dead; t.ph = rng.range(0, 6);
        PR.torches.push(t);
        const T = PropRoom.TORCH;
        if (t.lit) for (let j = 0; j < 12; j++) for (let dx = -3; dx <= 3; dx++) P.set(t.x + dx + (j > 6 ? Math.sign(dx) : 0), t.y - T - 4 - j, [16, 12, 18], 0.55 * (1 - j / 13) * (Math.abs(dx) > 1 ? 0.45 : 1) * (Math.abs(dx) > 2 ? 0.5 : 1), 1);   // soot above the flame
        else for (let j = 0; j < 6; j++) for (let dx = -1; dx <= 1; dx++) P.set(t.x + dx, t.y - T - 2 - j, [16, 12, 18], 0.3 * (1 - j / 7), 1);
        for (let j = 0; j < 14; j++) P.set(t.x + 5, t.y - T + 4 + j, [12, 10, 16], 0.32, 1); for (let j = 0; j < 10; j++) P.set(t.x + 6, t.y - T + 8 + j, [12, 10, 16], 0.18, 1);   // its shadow on the wall
        stamps.push([PropArt.bracket(t.lit ? 1 : 0), t.x, t.y - T]);
        if (t.lit) arena.lights.push({ x: t.x, y: t.y - 46, r: 80, ph: t.ph });
      }
    }

    // ---- 2. growth painted into the stone, level by level
    const G = PropArt.GREEN, paths = spans.map(s => [s.x, s.y, R.cx, R.cy]).concat(spans.slice(1).map((s, i) => [spans[i].x, spans[i].y, s.x, s.y]));
    const pathD = (x, y) => { let m = 1e9; for (const [ax, ay, bx, by] of paths) { const vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1); m = Math.min(m, Math.hypot(x - ax - vx * t, (y - ay - vy * t) * 1.15)); } return paths.length ? m : 99; };
    const wallD = (x, y) => Math.min(x - R.x0, R.x1 - 1 - x, y - fy, R.y1 - 1 - y);
    const bare = kind === 'traps' || kind === 'chasm' || kind === 'crusher' || kind === 'boss';
    const lush = bare ? Math.min(growth, 2) : growth;            // (floors that must stay readable keep their middle bare)
    const skip = (x, y) => avoided(x, y, 2) && kind !== 'garden' && kind !== 'entry';
    if (growth >= 1) {
      // moss in the joints between the flags: thickest near the walls, in patches
      const reach = [0, 0.34, 0.6, 0.9][growth];
      for (let y = fy; y < R.y1; y++) for (let x = R.x0; x < R.x1; x++) {
        if (P.kind(x, y) !== 0 || skip(x, y)) continue;
        const l = P.lum(x, y), joint = l < Math.max(P.lum(Math.min(R.x1 - 1, x + 3), y), P.lum(Math.max(R.x0, x - 3), y), P.lum(x, Math.min(R.y1 - 1, y + 3)), P.lum(x, Math.max(fy, y - 3))) - 9;
        if (!joint || this.noise(x, y, 6, seed + 11) < 0.42) continue;
        const k = this.noise(x, y, 26, seed) * 0.75 + clamp(1 - wallD(x, y) / 34, 0, 1) * (growth > 1 ? 0.5 : 0.36);
        if (k > 1 - reach) P.set(x, y, G[k > 1.12 - reach * 0.5 ? 2 : 1], growth > 1 ? 0.8 : 0.6);
      }
    }
    if (lush >= 2) {
      // grass: flat patches over the flags in two tones, hard edged, lit along their upper edge and shaded along the lower;
      // short blade strokes on a loose grid. Level 2 keeps to the walls' feet; the garden covers the floor but for the ways
      // worn between its doorways
      const gw = R.x1 - R.x0, gh = R.y1 - fy, cov = new Float32Array(gw * gh);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const X = R.x0 + x, Y = fy + y; if (P.kind(X, Y) !== 0 || skip(X, Y)) continue;
        const wd = wallD(X, Y), n = this.noise(X, Y, 23, seed + 7) * 0.85 + this.noise(X, Y, 9, seed + 9) * 0.15;
        cov[y * gw + x] = lush >= 3 ? clamp((pathD(X, Y) - 10) / 10, 0, 1) * (0.42 + n * 0.8) + clamp(1 - wd / 18, 0, 1) * 0.3 : 0.1 + n * 1.3 - wd / 28 + (wd < 5 ? 0.15 : 0);
      }
      const C = (x, y) => x < 0 || y < 0 || x >= gw || y >= gh ? 0 : cov[y * gw + x];
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const c = cov[y * gw + x]; if (c < 0.6) continue;
        const X = R.x0 + x, Y = fy + y, hi = c > 0.82;
        let col = hi ? G[3] : G[2];
        if (C(x, y + 1) < 0.6 || C(x, y + 2) < 0.6 && !hi) col = G[1];                                 // the lower edge in shade
        else if (C(x, y - 1) < 0.6 || C(x - 1, y) < 0.6) col = G[hi ? 4 : 3];                          // the upper and left edges lit
        else if (hi && (C(x, y - 1) <= 0.82 || C(x - 1, y) <= 0.82)) col = G[4];                       // the inner tone's own lit rim
        P.set(X, Y, col, 0.86);
      }
      for (let y = 2; y < gh - 3; y += 4) for (let x = 2 + ((y >> 2) % 2) * 3; x < gw - 2; x += 6) {    // blade strokes, a few
        const h = this.hash(x, y, seed + 3); if (h < 0.55) continue;
        const sx = x + Math.floor(h * 13) % 3, c = C(sx, y), c2 = C(sx, y + 3); if (c < 0.72 || c2 < 0.7) continue;
        const X = R.x0 + sx, Y = fy + y, d = h > 0.78 ? 1 : -1;
        P.set(X, Y, G[4], 0.9); P.set(X, Y + 1, G[c > 0.82 ? 4 : 3], 0.8); P.set(X + d, Y + 1, G[4], 0.6); P.set(X, Y + 2, G[1], 0.6);
      }
    }
    // vines down the far wall (from level 2), thicker and with roots in the garden; creepers over the side and near walls' tops
    const vine = (x, y, len, thick) => {
      let cx = x, side = rng.chance(0.5) ? 1 : -1;
      for (let j = 0; j < len; j++) {
        const q = P.kind(cx, y + j); if (q !== 1 && q !== 2) break;
        if (PR.torches.some(t => Math.abs(t.x - cx) < 9 && y + j > t.y - 54)) break;
        P.set(cx, y + j, G[1], 1); if (thick) P.set(cx + 1, y + j, G[0], 1);
        if (j % 3 === 1) { side = -side; P.set(cx + side * (thick && side > 0 ? 2 : 1), y + j, G[3], 1); P.set(cx + side * (thick && side > 0 ? 3 : 2), y + j + (thick ? 0 : 1), G[2], 1); if (thick && j % 6 === 1) P.set(cx + side * 2, y + j - 1, G[4], 1); }
        if (rng.chance(0.3)) cx += rng.chance(0.5) ? 1 : -1;
      }
    };
    // ---- the walls grow too. On the far wall's face: moss creeping up from the plinth (a little at level 1, a band at 2, at
    // 3 over most of the face with patches of stone showing) and into the mortar above it, its tone taken from the stone's
    // own light and shade so the blocks still read under it; ivy hanging from the cornice; ferns in the cracks; leaves
    // spilling over onto the capstones above
    const faceTop = (x, y) => { let t = y - 1; while (t > y - 300 && P.kind(x, t - 1) === 1) t--; return t; };
    const mossTone = l => l > 112 ? G[4] : l > 84 ? G[3] : l > 58 ? G[2] : G[1];
    const ivy = (x, y, len, big) => {                             // a stem hanging from (x, y) with leaves either side, bigger toward the top
      let cx = x;
      for (let j = 0; j < len; j++) {
        const yy = y + j, q = P.kind(cx, yy); if (q !== 1 && q !== 2) break;
        if (PR.torches.some(t => Math.abs(t.x - cx) < 9 && yy > t.y - 52 && yy < t.y - 8)) break;
        P.set(cx, yy, G[1], 1);
        if (j % 2 === 0) {
          const sd = (j >> 1) % 2 ? 1 : -1, w = big && j < len * 0.7 ? 2 : 1;
          for (let i = 1; i <= w + 1; i++) P.set(cx + sd * i, yy, i === 1 ? G[3] : G[2], 1);
          P.set(cx + sd, yy - 1, G[4], 1); P.set(cx + sd * (w + 1), yy + 1, G[1], 1); if (w > 1) P.set(cx + sd * 2, yy + 1, G[2], 1);
        }
        if (j > 2 && rng.chance(0.22)) cx += rng.chance(0.5) ? 1 : -1;
      }
      P.set(cx, y + len, G[3], 1);
    };
    if (growth >= 1) {                                            // moss up every face in the room (the walls', the pillars')
      const span = [0, 8, 28, 56][growth], lift = [0, 0, 0.16, 0.44][growth];
      for (let x = R.x0; x < R.x1; x++) for (let y = P.y0 + P.h - 1; y >= P.y0; y--) {
        if (P.kind(x, y) !== 1 || P.kind(x, y + 1) !== 0 || y + 1 < fy - 4) continue;
        const foot = y + 1, top = faceTop(x, foot), H = foot - top;
        for (let yy = foot - 1; yy >= top; yy--) {
          const u = foot - 1 - yy, n = this.noise(x, yy, 13, seed + 21) * 0.8 + this.noise(x, yy, 5, seed + 23) * 0.3;
          const c = n * (growth >= 2 ? 1.3 : 1) + lift - u / span - (growth >= 3 ? Math.max(0, (u - H + 10) / 10) * 0.3 : 0);
          const l = P.lum(x, yy);
          if (c > 0.42) P.set(x, yy, mossTone(l), c > 0.55 ? 0.85 : 0.7);
          else if (growth >= 2 && c > 0.42 - 0.12 * growth && l < 62 && this.noise(x, yy, 4, seed + 25) > 0.45) P.set(x, yy, G[2], 0.8);    // moss in the mortar above
        }
        y = top;
      }
    }
    if (growth >= 1) for (const s of R.wallN || []) {
      const n = Math.round((s.x1 - s.x0) / [1e9, 56, 18, 10][growth] * rng.range(0.8, 1.2));
      for (let k = 0; k < n; k++) { const x = Math.round(rng.range(s.x0 + 3, s.x1 - 3)), top = faceTop(x, s.y); ivy(x, top - (growth >= 2 ? rng.int(0, 3) : 0), rng.int([0, 5, 10, 18][growth], [0, 14, 30, 46][growth]), growth >= 3 || (growth === 2 && rng.chance(0.3))); }
      // leaves over the cornice onto the capstones above
      for (let x = s.x0 + 2; x < s.x1 - 2; x += rng.int(2, [99, 22, 9, 4][growth])) {
        const top = faceTop(x, s.y), m = rng.int(1, growth + 2);
        for (let i = 0; i < m; i++) { const px = x + rng.int(-1, 1), py = top - 1 - i; if (P.kind(px, py) !== 2) break; P.set(px, py, G[i === m - 1 ? 4 : i % 2 ? 2 : 3], 1); if (rng.chance(0.5)) P.set(px + 1, py, G[2], 1); }
      }
      if (growth >= 2) for (let k = 0, m = Math.round((s.x1 - s.x0) / (growth >= 3 ? 40 : 90)); k < m; k++) {     // ferns in the cracks
        const x = Math.round(rng.range(s.x0 + 6, s.x1 - 6)), top = faceTop(x, s.y), y = Math.round(rng.range(top + 12, s.y - 6));
        if (P.kind(x, y) === 1 && !PR.torches.some(t => Math.abs(t.x - x) < 12)) stamps.push([PropArt.wallFern(rng.int(0, 2)), x, y]);
      }
    }
    if (growth >= 1) {
      // moss over the capstones round the room: patches reaching in from the edge, further the greener the room
      const reach = [0, 5, 11, 22][growth], near = (x, y) => { for (let d = 1; d <= reach; d += 2) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = P.kind(x + dx * d, y + dy * d); if (q === 0 || q === 1) return d; } return 0; };
      for (let y = P.y0; y < P.y0 + P.h; y++) for (let x = P.x0; x < P.x0 + P.w; x++) {
        if (P.kind(x, y) !== 2) continue; const d = near(x, y); if (!d) continue;
        const c = this.noise(x, y, 11, seed + 31) * 0.85 + this.noise(x, y, 4, seed + 33) * 0.3 - d / (reach + 2) + [0, 0.04, 0.3, 0.58][growth];   // (a garden's capstones mostly mossed over, the stone showing in patches)
        const l = P.lum(x, y); if (l < 30) continue;                                                // (not the black rock beyond the tops)
        if (c > 0.5) P.set(x, y, mossTone(l), c > 0.62 ? 0.82 : 0.65);
      }
    }
    if (growth >= 3) {
      // roots: thick brown limbs let down over the wall's head and face, splaying out over the floor at its foot. Each is a
      // swaying line three pixels thick (lit, mid, shade) inside a dark edge, thinning to one at the end
      const RT = [[52, 40, 36], [80, 62, 46], [108, 88, 62]], EDGE = [22, 16, 20];
      const root = (x0, yTop, yEnd) => {
        const ph = rng.range(0, 6), amp = rng.range(0.8, 2.2), pts = [];
        for (let y = yTop; y < yEnd; y++) pts.push([Math.round(x0 + Math.sin(y * 0.12 + ph) * amp + Math.sin(y * 0.31 + ph * 2) * 0.7), y, (y - yTop) / (yEnd - yTop)]);
        const end = pts[pts.length - 1], lets = [];
        for (const d of [-1, 1]) if (rng.chance(0.8)) { let yy = end[1]; const n = rng.int(4, 9); for (let i = 1; i <= n; i++) { if (i % 3 === 0) yy++; lets.push([end[0] + d * i, yy, 1]); } }
        const ok = (x, y) => { const q = P.kind(x, y); return q >= 0 && q !== 3; };
        for (const [x, y, t] of pts.concat(lets)) { const w = t < 0.8 ? 1 : 0; if (ok(x - w - 1, y)) P.set(x - w - 1, y, EDGE, 0.75); if (ok(x + w + 1, y)) P.set(x + w + 1, y, EDGE, 0.75); }
        for (const [x, y] of lets) if (ok(x, y + 1)) P.set(x, y + 1, EDGE, 0.6);
        for (const [x, y, t] of pts.concat(lets)) { if (!ok(x, y)) continue; if (t < 0.8) { P.set(x - 1, y, RT[2], 1); P.set(x, y, RT[1], 1); P.set(x + 1, y, RT[0], 1); } else P.set(x, y, RT[1], 1); }
        for (let k = 0, n = rng.int(0, 2); k < n; k++) { const q = pts[rng.int(4, pts.length - 4)]; vine(q[0] + 2, q[1], rng.int(5, 11), false); }
      };
      for (const s of R.wallN || []) for (let k = 0, n = Math.round((s.x1 - s.x0) / 80 + rng() * 0.8); k < n; k++) {
        const x = Math.round(rng.range(s.x0 + 6, s.x1 - 6)); if (PR.torches.some(t => Math.abs(t.x - x) < 14)) continue;
        let top = s.y - 1; while (top > s.y - 300 && P.kind(x, top - 1) === 1) top--;
        root(x, top - rng.int(4, 10), s.y + rng.int(3, 9));
      }
    }
    if (growth >= 1) {
      // creepers: leaves spilling from the floor's edge up onto the tops of the side walls and the near wall
      const leafy = (x, y, dx, dy) => { const n = rng.int(growth > 1 ? 2 : 1, growth >= 3 ? 7 : growth > 1 ? 4 : 2); for (let i = 0; i < n; i++) { const px = x + dx * i + (dy ? rng.int(-1, 1) : 0), py = y + dy * i + (dx ? rng.int(-1, 1) : 0); P.set(px, py, G[i === n - 1 ? 3 : i % 2 ? 2 : 1], 1, 2); if (rng.chance(0.5)) P.set(px + (dy ? 1 : 0), py + (dx ? 1 : 0), G[2], 1, 2); } };
      const every = [0, 40, 19, 7][growth];
      for (const s of R.wallW || []) for (let y = s.y0 + 4; y < s.y1 - 2; y += rng.int(3, every)) leafy(s.x - 1, y, -1, 0);
      for (const s of R.wallE || []) for (let y = s.y0 + 4; y < s.y1 - 2; y += rng.int(3, every)) leafy(s.x, y, 1, 0);
      for (let x = R.x0 + 3; x < R.x1 - 3; x += rng.int(3, every)) if (!nearDoor(x, R.y1, 0)) leafy(x, R.y1, 0, 1);
    }
    P.commit();

    // ---- 3. bone piles in the corners; barrels and crates in small groups in corners and against the walls
    const block = b => { const w = arena.w; for (let yy = Math.floor(b.y - b.r / 1.3); yy <= b.y + b.r / 1.3; yy++) for (let xx = Math.floor(b.x - b.r); xx <= b.x + b.r; xx++) { const i = yy * w + xx; if (xx >= 0 && yy >= 0 && xx < w && yy < arena.h && Math.hypot(xx - b.x, (yy - b.y) * 1.3) <= b.r && !arena.mask[i]) { arena.mask[i] = 2; b.cells.push(i); } } };
    const unblock = b => { for (const i of b.cells) arena.mask[i] = 0; b.cells = []; };
    const fits = (x, y, r) => !arena.blocked(x, y, r) && !arena.pitNear(x, y, r + 2) && !nearDoor(x, y, 24) && !avoided(x, y, r + 4) && !spawnNear(x, y, r + 14) && clear(x, y, r + 1);
    const SIZE = { barrel: 6, crate: 7, bigcrate: 9 };
    const make = (k, x, y) => {
      const b = { x: Math.round(x), y: Math.round(y), r: SIZE[k], kind: k === 'barrel' ? 'barrel' : 'crate', h: k === 'barrel' ? 19 : k === 'bigcrate' ? 18 : 14, s: k === 'barrel' ? PropArt.barrel() : PropArt.crate(k === 'bigcrate'), gone: false, cells: [] };
      if (k === 'bigcrate' && rng.chance(0.35)) { b.top = PropArt.crate(false); b.tx = rng.int(-2, 1); b.h = 31; }       // a small crate stood on a big one
      return b;
    };
    // a group's layouts: [kind, along the wall, out from it] (pixels; along runs away from the corner)
    const LAYOUTS = [[['barrel', 0, 0]], [['barrel', 0, 0], ['barrel', 13, 1]], [['bigcrate', 0, 0], ['barrel', 18, 1]], [['crate', 0, 0], ['crate', 15, 0], ['barrel', 8, 11]],
      [['bigcrate', 0, 0], ['crate', 17, 1]], [['barrel', 0, 0], ['barrel', 13, 0], ['barrel', 6, 10]], [['bigcrate', 0, 0]], [['crate', 0, 0], ['barrel', 14, 0]], [['barrel', 0, 0], ['crate', 14, 2], ['barrel', 27, 0]]];
    // stand a group against a wall: side 'N' (the far wall: x0 the corner's x, along +sx), 'S' (the near wall), 'W' / 'E' (y0, along +sy)
    const group = (side, x0, y0, s, layout) => {
      const made = [];
      for (const [k, al, out] of layout) {
        const r = SIZE[k]; let x, y;
        if (side === 'N') { x = x0 + s * (al + r); y = footAt(Math.round(x)) + r / 1.3 + 1 + out; }
        else if (side === 'S') { x = x0 + s * (al + r); y = R.y1 - r / 1.3 - 2 - out; }
        else { x = side === 'W' ? x0 + r + 1 + out : x0 - r - 2 - out; y = y0 + s * (al * 0.8 + r / 1.3); }
        if (!fits(Math.round(x), Math.round(y), r)) { if (!made.length) return false; continue; }
        const b = make(k, x, y); block(b); made.push(b);
      }
      if (!made.length) return false;
      if (!this.linked(arena, R, spans)) { made.forEach(unblock); return false; }
      for (const b of made) { PR.breaks.push(b); used.push({ x: b.x, y: b.y, r: b.r + 3 }); }
      return true;
    };
    const wallX = (x, y, dir) => { let k = 0; while (k < 40 && !arena.solid(x + dir * (k + 1), y)) k++; return x + dir * k; };   // the side wall's face, looking dir from (x, y)
    const boneP = clamp(0.38 + depth * 0.025, 0, 0.6), storeP = kind === 'vault' ? 0.6 : kind === 'garden' || kind === 'boss' ? 0.12 : 0.34;
    let piles = 0;
    const corners = (R.corners || []).slice(); for (let i = corners.length - 1; i > 0; i--) { const j = rng.int(0, i); [corners[i], corners[j]] = [corners[j], corners[i]]; }
    for (const cn of corners) {
      if (nearDoor(cn.x, cn.y, 26) || avoided(cn.x, cn.y)) continue;
      const roll = rng(), top = cn.sy > 0, wx = wallX(Math.round(cn.x), Math.round(cn.y), -cn.sx);
      if (roll < boneP && piles < 2 + (depth > 4)) {
        const extra = rng.pick(['', '', 'helm', 'cuirass', 'sword', 'helm2', '', 'helm']), shape = rng.int(0, 2), s = PropArt.pile(shape, extra, cn.sx < 0);
        const x = wx + cn.sx * 4, y = top ? footAt(Math.round(wx + cn.sx * 10)) + 8 : R.y1 - 3;
        const hx = Math.round(x + cn.sx * 8), hy = y - 3;
        if (!floorAt(hx, hy) || spawnNear(hx, hy, 22) || !clear(hx, hy, 12)) continue;
        PR.stand.push({ x, y, s, pile: true, sx: cn.sx }); used.push({ x: hx, y: hy, r: 13 }); piles++;
        const b = { x: hx, y: hy, r: 7, cells: [] }; block(b);                                  // (the heap is in the way, a little)
        if (!this.linked(arena, R, spans)) unblock(b);
        for (let k = 0, n = rng.int(0, 2); k < n; k++) {                                         // a bone or two strayed from it
          const sx = x + cn.sx * rng.int(18, 30), sy = y + (top ? rng.int(2, 12) : -rng.int(4, 12));
          if (floorAt(sx, sy) && !nearDoor(sx, sy, 6)) stamps.push([PropArt.stray(rng.int(0, 3)), sx, sy]);
        }
      } else if (roll < boneP + storeP) {
        const lay = rng.pick(LAYOUTS);
        if (rng.chance(0.6)) group(top ? 'N' : 'S', wx, 0, cn.sx, lay); else group(cn.sx > 0 ? 'W' : 'E', wx, top ? footAt(wx + cn.sx * 6) : R.y1 - 4, top ? 1 : -1, lay);
      }
    }
    if (kind !== 'boss' && kind !== 'traps') {
      for (const s of R.wallN || []) {
        const L = s.x1 - s.x0;
        for (let k = 0, n = Math.floor(L / 150); k < n; k++) {
          if (!rng.chance(kind === 'vault' ? 0.7 : kind === 'garden' ? 0.15 : 0.4)) continue;
          const lay = rng.pick(LAYOUTS), wide = lay.reduce((m, q) => Math.max(m, q[1] + SIZE[q[0]] * 2), 0), x = rng.range(s.x0 + 20, s.x1 - 20 - wide);
          if (PR.torches.some(t => t.x > x - 14 && t.x < x + wide + 14)) continue;
          group('N', x, 0, 1, lay);
        }
      }
      for (const [q, dir] of (R.wallW || []).map(q => [q, 1]).concat((R.wallE || []).map(q => [q, -1]))) {
        if (q.y1 - q.y0 < 80 || !rng.chance(kind === 'vault' ? 0.5 : 0.28)) continue;
        group(dir > 0 ? 'W' : 'E', q.x, rng.range(q.y0 + 26, q.y1 - 50), 1, rng.pick(LAYOUTS).slice(0, 2));
      }
    }

    // ---- 4. growth that stands: tufts at the walls' feet, then grass along the edges and small mushrooms, then the garden
    const tuft = (x, y, k, fern) => { x = Math.round(x); y = Math.round(y); if (!floorAt(x, y) || !floorAt(x, y - 3) || !clear(x, y, fern ? 5 : 2) || skip(x, y)) return; PR.tufts.push({ x, y, kind: k, fern: !!fern, lean: 0, v: 0, ph: rng.range(0, 6), side: rng.chance(0.5) ? 1 : -1, in: 0 }); if (fern) used.push({ x, y, r: 5 }); };
    const shroom = (x, y, k, n) => { x = Math.round(x); y = Math.round(y); if (!floorAt(x - 4, y) || !floorAt(x + 6, y) || !clear(x, y, 5) || nearDoor(x, y, 10) || skip(x, y)) return; PR.stand.push({ x, y, s: PropArt.shroom(k, n) }); used.push({ x, y, r: 5 });
      if (k === 'glow') PR.glows.push({ ph: rng.range(0, 6), f: { x, y: y - 4, r: 26 + n * 3, col: '40,120,104', life: 1, max: 1 } }); };
    const edge = () => {                                         // a point along the foot of a wall
      const k = rng();
      if (k < 0.5 && R.wallN && R.wallN.length) { const s = rng.pick(R.wallN), x = rng.range(s.x0 + 2, s.x1 - 2); return [x, footAt(Math.round(x)) + rng.range(2, 6 + growth * 2)]; }
      if (k < 0.7) return [R.x0 + rng.range(3, 6 + growth * 2), rng.range(fy + 6, R.y1 - 4)];
      if (k < 0.9) return [R.x1 - rng.range(3, 6 + growth * 2), rng.range(fy + 6, R.y1 - 4)];
      return [rng.range(R.x0 + 6, R.x1 - 6), R.y1 - rng.range(2, 5 + growth * 2)];
    };
    const per = (R.x1 - R.x0 + R.y1 - fy) / 100;
    if (growth >= 1) for (let k = 0, n = Math.round(per * [0, 1.8, 5, 8][growth]); k < n; k++) { const [x, y] = edge(); if (!nearDoor(x, y, 2)) tuft(x, y, growth === 1 ? rng.int(0, 1) : rng.int(0, 3)); }
    if (growth >= 2) for (let k = 0, n = Math.round(per * (growth >= 3 ? 2.4 : 1.2)); k < n; k++) { const [x, y] = edge(); shroom(x, y + 2, rng.pick(['tan', 'tan', 'pale', 'red']), rng.int(1, 3)); }
    if (growth >= 2 && !bare) for (let k = 0, n = Math.round(per * (growth >= 3 ? 1.5 : 0.5)); k < n; k++) { const [x, y] = edge(); tuft(x, y + 3, rng.int(0, 1), true); }
    if (lush >= 3) {
      const area = (R.x1 - R.x0) * (R.y1 - fy) / 1000;
      for (let k = 0, n = Math.round(area * 1.5); k < n; k++) {
        const x = rng.range(R.x0 + 6, R.x1 - 6), y = rng.range(fy + 8, R.y1 - 4), pd = pathD(x, y); if (pd < 15) continue;
        const dense = this.noise(x, y, 19, seed + 7); if (dense < 0.3 && wallD(x, y) > 18) continue;
        if (rng.chance(0.2)) tuft(x, y, rng.int(0, 1), true); else tuft(x, y, rng.int(1, 4));
      }
      for (let k = 0, n = Math.round(area * 0.16) + 2; k < n; k++) { const x = rng.range(R.x0 + 14, R.x1 - 14), y = rng.range(fy + 16, R.y1 - 8); if (pathD(x, y) > 18) shroom(x, y, rng.chance(0.45) ? 'glow' : rng.pick(['tan', 'red', 'pale']), rng.int(2, 5)); }
      for (let k = 0; k < Math.min(26, Math.round(area * 0.22)); k++) PR.spores.push(Object.assign(PR.sporeAt(), { t: rng.range(0, 5) }));
    } else if (growth >= 3) for (let k = 0; k < 2; k++) { const [x, y] = edge(); shroom(x, y + 3, 'glow', rng.int(2, 4)); }

    for (const [s, x, y] of stamps) P.stamp(s, x, y);
    // what the room was planned with must still be reachable: free floor under a prop is dropped, a sleeper moved off one
    if (R.free) R.free = R.free.filter(f => !arena.blocked(f.x, f.y, 10));
    for (const s of R.spawns || []) if (arena.blocked(s.x, s.y, 8)) { const f = (R.free || []).find(f => !(R.spawns || []).some(o => o !== s && Math.hypot(o.x - f.x, o.y - f.y) < 20)); if (f) { s.x = f.x; s.y = f.y; } }
    if (typeof Game !== 'undefined' && Game.hazards) { Game.hazards.push(PR); Game.navs = {}; }
    this.rooms.push(PR);
    return PR;
  },
  // every room of a floor
  build(arena, floor, rng) {
    this.rooms = [];
    if (!floor || !floor.rooms) return;
    for (const R of floor.rooms) { try { this.dress(arena, R, Gen.rng((floor.seed || 1) + '/' + (floor.depth || 1) + '/props/' + R.id)); } catch (e) { console.warn('props: room ' + R.id + ' left bare', e); } }
  },
};
if (typeof Gen !== 'undefined' && Gen.hooks) Gen.hooks.build.push((arena, floor, rng) => Props.build(arena, floor, rng));
// the dressed rooms stay in play even if something clears the hazards list (a boss stage, a spell)
{
  const upd = Game.update;
  Game.update = function (dt) {
    if (Props.rooms.length && Props.rooms[0].A === this.arena && this.hazards) for (const r of Props.rooms) if (!this.hazards.includes(r)) this.hazards.push(r);
    return upd.apply(this, arguments);
  };
  const setup = Game.setup;
  Game.setup = function () { Props.rooms = []; return setup.apply(this, arguments); };
}

// ------------------------------------------------------------------ the test
// The fixed dungeon dressed by hand, room by room, a step greener each time: the entry hall bare (torches, barrels, crates,
// bones), the pillar room and the key's room with moss, the long hall with vines, grass and mushrooms, the round room a
// garden. He breaks a barrel and a crate, walks the hall and the garden (the grass parts round him), and the strength
// draught cracks his armour as he turns through all eight facings.
Props.testRooms = function (A) {
  const S = (o, g, k) => Props.survey(A, Object.assign(o, { kind: k, theme: { dark: false, growth: g, rot: 0 } }));
  const rooms = [S({ x0: 336, y0: 2736, x1: 624, y1: 2928 }, 0, 'entry'), S({ x0: 288, y0: 2352, x1: 672, y1: 2640 }, 1, 'pillars'), S({ x0: 96, y0: 2432, x1: 208, y1: 2576 }, 1, 'key'),
    S({ x0: 416, y0: 2000, x1: 544, y1: 2256 }, 2, 'hall'), S({ x0: 336, y0: 1456, x1: 624, y1: 1616 }, 1, 'fork'), S({ x0: 336, y0: 1200, x1: 624, y1: 1328 }, 2, 'gate'), S({ x0: 320, y0: 830, x1: 640, y1: 1146 }, 3, 'garden')];
  rooms[1].avoid.push([130, 2490, 170, 2540]);                                         // (the key lies in its room)
  rooms[4].avoid.push([400, 1430, 560, 1530]);                                         // (the stair that comes down)
  rooms[5].avoid.push([420, 1240, 540, 1290]);                                         // (the gate)
  rooms.forEach((R, i) => Props.dress(A, R, Gen.rng('props-test/' + i + (i ? '' : '/9'))));
  return rooms;
};
TESTS.props = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2880 }); this.player.invuln = true;
  this.label = 'TEST 29  dressed rooms'; this.sub = 'torches, bone piles, barrels and crates that break, growth 0 to 3 (entry, pillars, hall, garden), cracked armour';
  const rooms = Props.testRooms(this.arena), PRs = Props.rooms;
  const stops = [[480, 2860, 0], [480, 2560, 1], [480, 2150, 3], [480, 1060, 6]];
  let leg = 0, t0 = 0, mark = null, circle = -1; const broke = { barrel: 0, crate: 0 };
  const breakables = () => PRs.flatMap(r => r.breaks).filter(b => !b.gone && Math.hypot(b.x - this.player.x, b.y - this.player.y) < 200);
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 };
    if (leg === 0) {                                            // the entry hall: break the nearest barrel and crate
      if (t < 0.8) return;
      if (!(broke.barrel && broke.crate) && t < 16) {
        if (!mark || mark.gone) mark = breakables().filter(b => !broke[b.kind]).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
        if (!mark) { broke.barrel = broke.crate = 1; return; }
        const d = Math.hypot(mark.x - P.x, mark.y - P.y) - mark.r;
        aimAt(mark.x, mark.y - 6);
        if (d > 20) { goTo(mark.x, mark.y + (P.y > mark.y ? 10 : -10), 3); return; }
        if (P.state === 'move') press('attack');
        if (mark.gone) { broke[mark.kind] = 1; mark = null; }
        return;
      }
      leg = 1; t0 = t + 1;
      return;
    }
    if (leg < stops.length) {                                   // on to the next room: stand him in it, let him walk up its middle
      if (t < t0) return;
      if (t - t0 < 0.05) { const [x, y] = stops[leg]; P.x = x; P.y = y; P.vx = P.vy = 0; Cam.snap(P.x, P.y - 14); }
      else if (t - t0 < 2.6) S.move = { x: Math.sin((t - t0) * 2.2) * 0.4, y: -0.55 };
      else { leg++; t0 = t; }
      return;
    }
    if (circle < 0) { circle = t; Items.strT = Items.STR_TIME; }   // the strength draught: his armour cracks as it takes hold
    const a = (t - circle) / 5 * TAU; S.move = { x: Math.cos(a) * 0.5, y: Math.sin(a) * 0.5 };
  };
};
