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
  // ---- what the dead left: arms and armour in their heaps. Steel lit along its upper edge, a darker flat, a dark edge; iron
  // fittings; rust in patches; leather wound round the grips
  ARMS: { W: '#e6eaf0', S: '#a6acba', s: '#7e8494', f: '#5c6272', d: '#444856', H: '#b6bac6', L: '#8c909e', M: '#5e6070', D: '#34343e',
    r: '#7a4226', o: '#a65e36', q: '#c27e48', a: '#80583a', b: '#57392a', c: '#33221a', R: '#74302a', P: '#4e1e1c', Y: '#a88c5e', y: '#76603e', x: '#5a4430', w: '#8c6c46' },
  // a nasal helm, dented: a pointed iron cap, the brim band with its rivets, the nose bar down over the face
  helm(put, x, y) {
    this.rows(put, x, y, ['....HL...', '...HLLM..', '..HLLLMD.', '..LLLDrD.', '.HLLMDMMD', '.LMMMMMDD', '.MHMMMHDD', '....MD...', '....MD...'], this.ARMS);
  },
  // a breastplate gone to rust, stood against the heap: neck and arm holes, a ridge down the middle
  cuirass(put, x, y) {
    this.rows(put, x, y, ['.LM...MD.', 'HLMr.rMMD', 'HLLRoRMMD', 'LLRoHRMRD', 'LLLRHMrMD', '.LRRLMMD.', '.LLrLMRD.', '..LRLMD..', '..MMMDD..'], this.IRONP);
  },
  // an arming sword driven point first into the heap: a round pommel, the grip wound in leather, a broad crossguard with its
  // quillons turned down, the blade (its lit edge, the fuller, the dark edge) going in, rust creeping up it
  sword(put, x, y, n) {
    this.rows(put, x, y, ['....HHL....', '...HLLMD...', '...LLMMD...', '....MMD....', '....abc....', '....bbc....', '....abc....', '....bbc....', '....abc....', '.HHLLLLMMD.', 'HLMMMMMMMDD', 'DD.......DD'], this.ARMS);
    const A = this.ARMS;
    for (let j = 0; j < n; j++) {
      const yy = y + 11 + j; put(x + 4, yy, A.W); put(x + 5, yy, j < 7 ? A.f : A.S); put(x + 6, yy, A.d);
      if (j % 7 === 4) put(x + 6, yy, A.r); if (j % 9 === 6) { put(x + 5, yy, A.o); put(x + 6, yy, A.r); } if (j === 2) put(x + 5, yy, A.r);
    }
  },
  // the same sword lying across the heap, tipped a little: tip to the left, hilt to the right; snapped: the blade broken off short
  // in a jagged end
  swordFlat(put, x, y, len, snapped) {
    const A = this.ARMS, L = snapped ? Math.round(len * 0.6) : len, at = i => y + Math.round(i * 0.18);
    for (let i = 0; i < L; i++) {
      const X = x - i, Y = at(i), tip = !snapped && i >= L - 3, end = snapped && i >= L - 2;
      if (tip) { put(X, Y + 1, i === L - 1 ? A.S : A.W); if (i < L - 1) put(X, Y + 2, A.d); continue; }
      put(X, Y, end && i === L - 1 ? A.s : A.W); put(X, Y + 1, i < 7 ? A.f : A.S); if (!(end && i === L - 1)) put(X, Y + 2, A.d);
      if (i % 6 === 4) put(X, Y + 2, A.r); if (i % 8 === 6) { put(X, Y + 1, A.o); put(X - 1, Y + 1, A.r); }
    }
    const gy = at(0) + 1;
    this.rows(put, x + 1, gy - 4, ['DH', 'HL', 'HL', 'LM', 'LM', 'MM', 'MD', 'MD', 'DD'], A);
    for (let i = 0; i < 5; i++) { put(x + 3 + i, gy - 1, i % 2 ? A.b : A.a); put(x + 3 + i, gy, i % 2 ? A.c : A.b); }
    this.rows(put, x + 8, gy - 2, ['.HL.', 'HLLM', 'LMMD', '.MD.'], A);
  },
  // a heater shield gone into the heap at a slant, its paint faded: a field of old red, a pale cross, the iron rim, a gouge
  shield(put, x, y) {
    this.rows(put, x, y, ['LHHHHHHHHMD', 'HRRRRYRRRPD', 'HRRRRYRRPPD', 'HYYYYYyyyyD', 'HRRxRYRRPPD', '.HRRRYRRPD.', '.LRRRYRPPD.', '..LRRyRPD..', '..LRxyPPD..', '...LRyPD...', '....LPD....', '.....D.....'], this.ARMS);
  },
  // a spear snapped in two: the head (a leaf of steel on its socket) and a length of shaft, splintered where it broke
  spear(put, x, y, len) {
    const A = this.ARMS;
    for (let i = 0; i < len; i++) { const X = x + i, Y = y - Math.round(i * 0.3); put(X, Y, i % 5 === 2 ? A.x : A.w); put(X, Y + 1, A.x); }
    put(x - 1, y - 1, A.w); put(x - 1, y + 1, A.x); put(x - 2, y, A.w);
    const hx = x + len, hy = y - Math.round(len * 0.3);
    this.rows(put, hx, hy - 3, ['..LD...', '.HSSWW.', 'MSSSSSW', '.DssSd.', '..dd...'], A);
  },
  // a heap of bones in a corner, drawn for a west corner (highest at its back left; mirrored for the east). shape 0..2;
  // extra: '' | 'helm' (on the top skull) | 'helm2' (lying by itself) | 'cuirass' | 'sword'
  pile(shape, extra, east) {
    return this.get(['pile', shape, extra, east ? 'E' : 'W'].join('_'), () => {
      const W = 38, H = 34, by = 31, P = [];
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
      if (extra === 'sword') P.push(p => this.sword(p, shape === 1 ? 7 : 8, 3, 15));
      if (extra === 'shield') P.push(p => this.shield(p, shape === 2 ? 12 : 13, by - 19));
      P.push(...bk);
      if (extra === 'helm') P.push(p => this.helm(p, top[0] - 1, top[1] - 6));
      if (extra === 'cuirass') P.push(p => this.cuirass(p, shape === 2 ? 11 : 12, by - 14));
      if (extra === 'spear') P.push(p => this.spear(p, 4, by - 6, 20));
      P.push(...fr);
      if (extra === 'helm2') P.push(p => this.helm(p, 21, by - 9));
      if (extra === 'sword2' || extra === 'sword3') P.push(p => this.swordFlat(p, 25, by - 8, 19, extra === 'sword3'));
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
  // ---- growth that stands (muted: moss and old grass, nothing bright). Drawn by hand: each tuft a list of blades, each fern
  // a set of fronds laid out point by point, each mushroom cluster caps from three templates
  GRP: { o: '#1a201e', d: '#34482f', m: '#4e663a', l: '#728646', h: '#9aa05c' },
  // tufts: blades as [root offset, height, which way the tip leans], outer blades first
  TUFTS: [
    [[-1, 3, -1], [1, 2, 1], [0, 4, 0]],
    [[-2, 3, -1], [2, 2, 1], [1, 4, 1], [-1, 5, -1], [0, 6, 0]],
    [[-3, 3, -2], [3, 3, 2], [-2, 5, -1], [2, 5, 1], [0, 5, 0], [-1, 7, -1], [1, 8, 1]],
    [[-4, 4, -2], [4, 3, 2], [-3, 7, -2], [3, 6, 2], [-1, 6, 0], [1, 8, 1], [-2, 9, -1], [2, 10, 1], [0, 11, 0]],
    [[-2, 4, -2], [2, 3, 2], [-1, 6, -1], [1, 5, 1]],
  ],
  // a tuft of grass: lean -2..2 bends the tips (it sways in the draught, and parts round a body walking through)
  tuft(kind, lean) {
    return this.get(['tuft', kind, lean].join('_'), () => {
      const G = this.GRP, bl = this.TUFTS[kind]; let lo = 99, hi = -99;
      return this.draw(26, 16, 12, 14, put => {
        for (const [bx, bh, ls] of bl) {
          lo = Math.min(lo, bx); hi = Math.max(hi, bx);
          for (let j = 0; j < bh; j++) {
            const u = bh > 1 ? j / (bh - 1) : 1, x = 12 + bx + Math.round(u * u * (ls * Math.min(2, bh / 4) + lean * 1.4 * Math.min(1, bh / 5)));
            put(x, 14 - j, j === bh - 1 ? (bh >= 6 ? G.h : G.l) : j === 0 ? G.d : u > 0.6 ? G.l : G.m);
          }
        }
        for (let x = lo - 1; x <= hi + 1; x++) put(12 + x, 15, G.o);
        put(12 + lo, 14, G.d); put(12 + hi, 14, G.d);
      }, false);
    });
  },
  // fern fronds, each a run of points out from the crown; mirrored for the right
  FRONDS: {
    side: [[-1, -1], [-2, -2], [-3, -2], [-4, -3], [-5, -3], [-6, -3], [-7, -3], [-8, -2], [-9, -2], [-10, -1]],
    high: [[-1, -1], [-1, -2], [-2, -3], [-2, -4], [-3, -5], [-4, -6], [-5, -6], [-6, -7], [-7, -7]],
    up: [[0, -1], [0, -2], [-1, -3], [-1, -4], [-1, -5], [-1, -6], [-1, -7], [0, -8]],
    low: [[-1, 0], [-2, -1], [-3, -1], [-4, -1], [-5, -1], [-6, 0], [-7, 0], [-8, 1]],
  },
  // a fern: fronds arching out from the crown, leaflets in pairs shrinking to the tip, lit on the upper side
  fern(kind, lean) {
    return this.get(['fern', kind, lean].join('_'), () => {
      const G = this.GRP, F = this.FRONDS, set = kind ? [['low', 1], ['low', -1], ['side', 1], ['side', -1], ['high', 1], ['high', -1], ['up', 1]] : [['side', 1], ['side', -1], ['high', 1], ['high', -1], ['up', -1]];
      return this.draw(34, 20, 16, 18, put => {
        for (let x = -4; x <= 4; x++) put(16 + x, 19, G.o);
        for (const [name, sx] of set) {
          const pts = F[name], n = pts.length, flat = name === 'side' || name === 'low';
          pts.forEach(([px, py], j) => {
            const u = (j + 1) / n, x = 16 + px * sx + Math.round(lean * u * u * 1.6 * (name === 'up' ? 1.4 : 1)), y = 18 + py;
            put(x, y, j === n - 1 ? G.l : j < 2 ? G.d : G.m);
            if (j >= 2 && j < n - 1 && j % 2 === 0) {
              if (flat) { put(x, y - 1, G.l); if (j < n * 0.6) put(x - sx, y - 2, G.l); put(x, y + 1, G.d); }
              else { put(x - 1, y, G.l); if (j < n * 0.6) put(x - 2, y + 1, G.l); put(x + 1, y + 1, G.d); }
            }
          });
        }
        put(16, 18, G.d); put(15, 18, G.d); put(17, 18, G.o);
      }, false);
    });
  },
  // a small fern growing out of a crack in a wall: fronds fanning down and out (anchored at its root)
  wallFern(k) {
    return this.get('wfern' + k, () => {
      const G = this.GRP, fr = [[[1, 0], [2, 1], [3, 1], [4, 2], [5, 3], [5, 4]], [[-1, 0], [-2, 0], [-3, 1], [-4, 1], [-5, 2], [-6, 3]], [[0, 1], [1, 2], [1, 3], [1, 4], [2, 5]], [[-1, 1], [-1, 2], [-2, 3], [-2, 4]], [[2, -1], [3, -1], [4, -1], [5, 0]]].slice(0, 3 + k);
      return this.draw(16, 12, 8, 3, put => {
        for (const pts of fr) pts.forEach(([px, py], j) => {
          const x = 8 + px, y = 3 + py; put(x, y, j === pts.length - 1 ? G.l : j < 1 ? G.d : G.m);
          if (j >= 1 && j % 2 === 1 && j < pts.length - 1) { put(x, y - 1, G.l); put(x + (px > 0 ? -1 : 1), y + 1, G.d); }
        });
        put(8, 3, G.o); put(8, 2, G.d);
      }, false);
    });
  },
  // mushroom caps (H highlight, L light, M mid, D shade, G the gills' dark rim) and their stems (S lit, T shaded)
  CAPS: { 7: ['..HLL..', '.HLLLM.', 'HLLLMMD', 'GGGGGGG'], 5: ['.HLM.', 'HLLMD', 'GGGGG'], 3: ['HLM', 'GGG'] },
  SPOTS: { 7: [[2, 1], [4, 2], [1, 2]], 5: [[1, 1], [3, 1]], 3: [] },
  CLUSTERS: { 1: [[0, 5, 2]], 2: [[-2, 5, 3], [3, 3, 1]], 3: [[-1, 7, 4], [-6, 3, 1], [5, 5, 2]], 4: [[0, 7, 5], [-6, 5, 2], [6, 3, 2], [2, 3, 0]], 5: [[0, 7, 5], [-6, 5, 3], [7, 5, 2], [-3, 3, 0], [3, 3, 0]] },
  SHROOMP: {
    tan: { H: '#d8bc8a', L: '#bc9864', M: '#906c48', D: '#644a36', G: '#3a2a28', S: '#c4b8a0', T: '#8a7e72' },
    red: { H: '#cc7a5c', L: '#a44e3e', M: '#7a3632', D: '#56242a', G: '#341a20', S: '#ccc0a8', T: '#8c8278', spot: '#dcd0b8' },
    pale: { H: '#dcd2bc', L: '#c0b49c', M: '#948a7a', D: '#686068', G: '#383036', S: '#bcb2a0', T: '#827870' },
    glow: { H: '#b4ccb8', L: '#8aa496', M: '#627c72', D: '#425854', G: '#24343a', S: '#9aac9e', T: '#5e6e6a', spot: '#c8dcc8' },
  },
  // a clump of mushrooms. kind: 'tan' | 'red' | 'pale' | 'glow'; n caps, the tallest at the back, each on its stem
  shroom(kind, n) {
    return this.get(['shroom', kind, n].join('_'), () => {
      const P = this.SHROOMP[kind], caps = this.CLUSTERS[clamp(n, 1, 5)];
      return this.layers(24, 14, 11, 13, caps.map(([cx, sz, st]) => put => {
        const rows = this.CAPS[sz], top = 13 - st - rows.length, x0 = 11 + cx - (sz >> 1);
        for (let j = 0; j <= st; j++) { put(11 + cx, 13 - j, P.S); if (sz >= 5) put(12 + cx, 13 - j, P.T); }
        this.rows(put, x0, top, rows, P);
        if (P.spot) for (const [sx, sy] of this.SPOTS[sz]) if (kind === 'red' || sz === 7) put(x0 + sx, top + sy, P.spot);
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
  // set pixel i of the window (a colour, hard)
  seti(i, c) { const o = i * 4; for (const d of this.K && this.K[i] === 2 ? [this.d, this.top.data] : [this.d]) { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; } }
  // read the stone (see Stone.read): kinds, brightness, mortar, blocks
  read() { if (!this.K) Object.assign(this, Stone.read(this.w, this.h, (x, y) => this.kind(this.x0 + x, this.y0 + y), i => { const o = i * 4, d = this.d; return d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; })); return this; }
}

// ------------------------------------------------------------------ the stone grid, read off the baked pictures
// Shared with src/corrupt.js. Everything that grows on the stone follows this: the mortar (joints between flags, blocks and
// capstones), the edges where floor meets wall, the blocks themselves. K: what each pixel is (0 floor, 1 wall face, 2 wall
// top, 3 pit, 9 nothing: the black rock beyond the tops); Lm: its brightness; J: 1 on mortar; E: mortar or the seam where one
// kind of stone meets another; lab: which block a stone pixel belongs to (-1 on mortar), B: the blocks.
const Stone = {
  read(w, h, kindAt, lumAt) {
    const n = w * h, K = new Uint8Array(n), Lm = new Float32Array(n);
    for (let i = 0; i < n; i++) { let k = kindAt(i % w, (i / w) | 0); Lm[i] = lumAt(i); if (k < 0 || k > 3) k = 9; K[i] = k; }
    // the black rock beyond the wall tops is nothing to grow on (but the dark line round a top's edge is still its edge)
    for (let i = 0; i < n; i++) if (K[i] === 2 && Lm[i] < 34) {
      const x = i % w, y = (i / w) | 0; let near = false;
      for (let d = 1; d <= 2 && !near; d++) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < w && b < h && K[b * w + a] < 2) near = true; }
      if (!near) K[i] = 9;
    }
    const J = new Uint8Array(n), E = new Uint8Array(n), Adj = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = K[i]; if (k > 2) continue; const l = Lm[i];
      // a joint: clearly darker than the stone either side of it, across a line one or two pixels wide
      if (l < 72) for (let d = 2; d <= 3 && !J[i]; d++) {
        if (x >= d && x + d < w && K[i - d] === k && K[i + d] === k && l < 0.7 * Math.min(Lm[i - d], Lm[i + d])) J[i] = 1;
        else if (y >= d && y + d < h && K[i - d * w] === k && K[i + d * w] === k && l < 0.7 * Math.min(Lm[i - d * w], Lm[i + d * w])) J[i] = 1;
      }
    }
    // where a stone's lit edge starts with no mortar before it (a plinth under a course), the pixel before it is the seam
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = y * w + x, k = K[i], l = Lm[i]; if (k > 2 || J[i]) continue;
      if ((K[i + w] === k && Lm[i + w] > l * 1.45 && Lm[i + w] > l + 30) || (K[i + 1] === k && Lm[i + 1] > l * 1.45 && Lm[i + 1] > l + 30)) J[i] = 2;
    }
    // close the gaps in a joint (a speck of moss, a chipped corner over it) so each stone is shut in by its mortar: a gap of up
    // to six pixels in a straight run of mortar
    const run = (i, s) => J[i] && J[i - s];
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x; if (J[i] || K[i] > 2) continue;
      for (const s of [1, w]) {
        let a = 1; while (a <= 6 && !J[i - a * s] && (s === 1 ? x - a > 0 : y - a > 0)) a++;
        let b = 1; while (b <= 6 && !J[i + b * s] && (s === 1 ? x + b < w - 1 : y + b < h - 1)) b++;
        if (a + b - 1 <= 6 && (s === 1 ? x - a - 1 >= 0 && x + b + 1 < w : y - a - 1 >= 0 && y + b + 1 < h) && run(i - a * s, s) && J[i + b * s] && J[i + (b + 1) * s]) { for (let q = -a + 1; q < b; q++) if (K[i + q * s] === K[i]) J[i + q * s] = 1; break; }
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = K[i]; if (k > 2) continue;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && K[j] <= 2 && K[j] !== k) { Adj[i] = 1; break; }
      E[i] = J[i] ? 1 : Adj[i] ? 2 : 0;
    }
    const lab = new Int32Array(n).fill(-1), B = [], st = [];
    for (let s = 0; s < n; s++) {
      if (lab[s] >= 0 || J[s] || K[s] > 2) continue;
      const b = { id: B.length, k: K[s], x0: 1e9, y0: 1e9, x1: -1, y1: -1, n: 0 }; B.push(b); lab[s] = b.id; st.push(s);
      while (st.length) {
        const i = st.pop(), x = i % w, y = (i / w) | 0; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && lab[j] < 0 && !J[j] && K[j] === b.k) { lab[j] = b.id; st.push(j); }
      }
    }
    return { K, Lm, J, E, Adj, lab, B };
  },
  // the cost of reaching every pixel from the seeds ([index, cost]): step(i) is what stepping onto pixel i costs (0: it can't
  // be entered). A bucket queue; costs up to max
  spread(w, h, seeds, step, max) {
    const n = w * h, D = new Uint16Array(n).fill(65535), Q = [];
    for (let c = 0; c <= max; c++) Q.push([]);
    for (const [i, c0] of seeds) { const c = Math.max(0, Math.round(c0)); if (c <= max && c < D[i]) { D[i] = c; Q[c].push(i); } }
    for (let c = 0; c < max; c++) for (const i of Q[c]) {
      if (D[i] !== c) continue; const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) { if (j < 0 || j >= n) continue; const s = step(j), cc = c + s; if (s && cc < D[j] && cc <= max) { D[j] = cc; Q[cc].push(j); } }
    }
    return D;
  },
  // for every pixel, how far (up to m) to the nearest pixel of E in one direction (dx, dy), and which: { d, at }
  reach(w, h, E, K, dx, dy, m) {
    const n = w * h, d = new Uint8Array(n).fill(255), at = new Int32Array(n).fill(-1), step = dy * w + dx;
    const xs = dx > 0 ? [w - 1, -1, -1] : [0, w, 1], ys = dy > 0 ? [h - 1, -1, -1] : [0, h, 1];
    for (let y = ys[0]; y !== ys[1]; y += ys[2]) for (let x = xs[0]; x !== xs[1]; x += xs[2]) {
      const i = y * w + x; if (K[i] > 2) continue;
      if (E[i]) { d[i] = 0; at[i] = i; continue; }
      const px = x + dx, py = y + dy; if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const j = i + step; if (K[j] !== K[i] && !E[j]) continue;
      if (d[j] < m) { d[i] = d[j] + 1; at[i] = at[j]; }
    }
    return { d, at };
  },
};

// ------------------------------------------------------------------ growth on stone
// Not sampled from noise: the moisture is reckoned along the mortar from where water stands (the foot of every wall, wettest
// in the corners and in stretches chosen block by block; dry by the doorways), and the growth follows it. Moss fills the
// joints and swells out of them over the stones' edges in mounds cut from a few designed stair-step profiles; in the greener
// rooms it takes whole stones and blocks, so its edge runs along the grid; grass comes out of the joints and the wall feet as
// rows of blades and, in a garden, covers whole flags but for the ways worn between the doors. Then it is shaded like a
// sprite: lit along its upper left, shaded under, a dark line where it overhangs the stone, a cluster texture inside.
const Grow = {
  MOSS: { o: [24, 28, 32], d: [38, 52, 46], m: [56, 74, 52], l: [80, 98, 60], h: [110, 120, 72] },
  GRASS: { o: [26, 32, 30], d: [40, 56, 42], m: [56, 76, 48], l: [82, 100, 56], h: [112, 122, 72] },
  // mound profiles: how far a clump swells out of its joint, column by column (pixel-art arcs: one-pixel steps, flat crowns)
  MOUNDS: [[1, 1], [1, 2, 1], [1, 2, 2, 1], [1, 2, 3, 3, 2, 1], [2, 3, 3, 2], [1, 2, 3, 3, 3, 2, 1], [1, 2, 3, 4, 4, 3, 2, 1], [1, 1, 2, 2, 1], [1, 2, 3, 4, 4, 4, 3, 3, 2, 1], [1, 2, 2, 1, 1, 2, 3, 2, 1]],
  // clumps of moss: [rows, the row that lies on the joint]; small to big. Stair-stepped lumps, flat crowns, ragged undersides
  CLUMPS: [
    [['.xx.', 'xxxx', '.x..'], 1],
    [['.xxx.', 'xxxxx', '.xx..'], 1],
    [['..xx...', '.xxxxx.', 'xxxxxxx', '.xxxx..', '..x....'], 2],
    [['...xxx...', '.xxxxxxx.', 'xxxxxxxxx', 'xxxxxxxx.', '.xx..xxx.'], 2],
    [['....xxxx....', '..xxxxxxxx..', '.xxxxxxxxxxx', 'xxxxxxxxxxxx', '.xxxxxxxxxx.', '..xxx..xxx..', '...x....x...'], 3],
    [['.....xxx......', '...xxxxxxx....', '.xxxxxxxxxxxx.', 'xxxxxxxxxxxxxx', 'xxxxxxxxxxxxx.', '.xxxxx.xxxxx..', '..xx....xxx...'], 3],
  ],
  // mounds of moss against the foot of a wall (row 0 against the wall, growing away from it), small to big
  FOOT: [
    ['xxxxxx', 'xxxxx.', '.xxx..'],
    ['xxxxxxxxx', 'xxxxxxxxx', '.xxxxxxx.', '..xxxx...'],
    ['xxxxxxxxxxxxx', 'xxxxxxxxxxxxx', '.xxxxxxxxxxxx', '.xxxxxxxxxxx.', '..xxxxxxxxx..', '....xxx.xx...'],
    ['xxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxx', '.xxxxxxxxxxxxxxxx.', '.xxxxxxxxxxxxxxxx.', '..xxxxxxxxxxxxxx..', '...xxxxx..xxxxx...', '.....xx.....xx....'],
    ['xxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxx', '.xxxxxxxxxxxxxxxxxxxxx', '.xxxxxxxxxxxxxxxxxxxx.', '..xxxxxxxxxxxxxxxxxx..', '...xxxxxxx.xxxxxxx....', '....xxxx....xxxxx.....', '......xx.....xx.......'],
  ],
  // blades: grass along an edge, tip by tip (0 a gap)
  BLADES: [[1, 3, 1], [2, 0, 1], [1, 4, 2], [3, 1], [1, 2, 0, 3, 1], [2, 5, 3, 1], [1, 0, 2], [4, 2, 1]],
  // the insides: moss in little leafy clusters (a lit stroke over a shaded one), grass as clusters of two or three blades
  // (a lit tip over a dark root). '.' is the body tone
  MOSS_TEX: ['............', '..ll........', '...dd....l..', '........ld..', '............', '.....l......', '....ld...ll.', '..........dd', '.l..........', '.dl.........', '............', '......ld....'],
  GRASS_TEX: ['................', '...h............', '..lld.....l.....', '..d.d....hd.l...', '.........d..d...', '................', '.....l.......h..', '.l..ldl.....ld..', '.d..d.d.....d...', '................', '..........l.....', '...h.....lhl....', '..ld.....d.d....', '..d.............', '...........d....', '................'],
  tex(T, X, Y) { const r = T[((Y % T.length) + T.length) % T.length]; return r[((X % r.length) + r.length) % r.length]; },
  // a run of n heights cut from designed pieces with small gaps between
  profile(n, pieces, rng, gap) {
    const o = new Uint8Array(n); let x = rng.int(-3, 2);
    while (x < n) { const p = rng.pick(pieces); for (let j = 0; j < p.length; j++) if (x + j >= 0 && x + j < n) o[x + j] = Math.max(o[x + j], p[j]); x += p.length + rng.int(gap[0], gap[1]); }
    return o;
  },

  // P: a PropPaint round the room (read). o: { growth, lush, kind, rng, seed, pathD(x, y), nearDoor(x, y, m), skip(x, y) }.
  // Paints into P; returns the wet places (for ferns, mushrooms and tufts): [{ x, y, wet (0 soaking .. 1 damp), k: kind }]
  paint(P, R, o) {
    const g = o.growth, rng = o.rng, w = P.w, h = P.h, n = w * h, X0 = P.x0, Y0 = P.y0, { K, J, E, Adj, lab, B } = P.read();
    const hash = (a, b, s) => Props.hash(a, b, o.seed + s), fy = R.y0 + 48;
    // ---- where water stands: the foot of each wall, by 16 px stretch (aligned with the stone): soaking, damp or dry. Corners
    // soak, doorways stay dry
    const wallNear = (x, y, dx, dy, m) => { for (let k = 1; k <= m; k++) { const q = K[(y + dy * k) * w + x + dx * k]; if (q === 1 || q === 2) return true; if (q !== 0) return false; } return false; };
    const footCost = (x, y) => {
      const X = X0 + x, Y = Y0 + y;
      if (o.nearDoor(X, Y, 6)) return 60;
      const inX = x > 14 && x < w - 14 && y > 14 && y < h - 14;
      if (inX && (wallNear(x, y, -1, 0, 14) || wallNear(x, y, 1, 0, 14)) && (wallNear(x, y, 0, -1, 14) || wallNear(x, y, 0, 1, 14))) return 0;
      const c = hash(X >> 4, Y >> 4, 1);
      return c < 0.3 ? 0 : c < 0.65 ? 7 : 22;
    };
    const seeds = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, k = K[i]; if (!Adj[i]) continue;
      const up = K[i - w], dn = K[i + w], lf = K[i - 1], rt = K[i + 1];
      if (k === 0) seeds.push([i, footCost(x, y)]);
      else if (k === 1 && dn === 0) seeds.push([i, footCost(x, y + 1) + 1]);
      else if (k === 2 && (dn === 0 || lf === 0 || rt === 0 || up === 0)) seeds.push([i, footCost(x + (lf === 0 ? -1 : rt === 0 ? 1 : 0), y + (dn === 0 ? 1 : up === 0 ? -1 : 0)) + 4]);
      else if (k === 2 && dn === 1) seeds.push([i, 10 + hash(X0 + x >> 4, 0, 2) * 10]);
    }
    const D = Stone.spread(w, h, seeds, j => K[j] > 2 ? 0 : E[j] ? 1 : 4, 220);       // (along the mortar; across a stone, slowly)
    // ---- the moss: how far each kind of stone reaches from the wet, and how far it swells over a stone's edge
    const BUD = [[0, 12, 24, 44], [0, 12, 28, 110], [0, 8, 18, 44]], STEP = [4, 5, 4], MAXH = [[0, 3, 5, 6], [0, 2, 4, 6], [0, 2, 4, 5]];
    const cap = (k, c) => Math.max(0, Math.min(MAXH[k][g], Math.floor((BUD[k][g] - c) / STEP[k]) + 1));
    const M = new Uint8Array(n);                                       // 1 moss, 2 grass
    // the joints nearest the wet filled with it
    for (let i = 0; i < n; i++) if (E[i] && K[i] <= 2 && D[i] < BUD[K[i]][g] * 0.25 && !o.skip(X0 + i % w, Y0 + ((i / w) | 0)) && (K[i] || o.pathD(X0 + i % w, Y0 + ((i / w) | 0)) > 10)) M[i] = 1;
    // clumps swelling out of the mortar: designed lumps set along the wet joints, the wettest first and biggest, each kept a
    // little apart from the next, laid along the joint it sits on (across it at a crossing), only on its own kind of stone
    const sites = [];
    for (let i = 0; i < n; i++) {
      const k = K[i]; if (!E[i] || k > 2 || D[i] >= BUD[k][g]) continue;
      const X = X0 + i % w, Y = Y0 + ((i / w) | 0); if (o.skip(X, Y) || (k === 0 && o.pathD(X, Y) < 12)) continue;
      sites.push([D[i] + hash(X, Y, 7) * 6, i]);
    }
    sites.sort((a, b) => a[0] - b[0]);
    const placed = [];
    for (const [c, i] of sites) {
      const k = K[i], si = Math.min(6, cap(k, c) + (Adj[i] ? 1 : 0)); if (!si) continue;
      const x = i % w, y = (i / w) | 0, sp = [0, 4, 5, 7, 9, 11, 13][si] * (0.8 + hash(x, y, 11) * 0.9);
      if (placed.some(([px, py, ps, pk]) => pk === k && Math.abs(px - x) < Math.max(sp, ps) && Math.abs(py - y) < Math.max(sp, ps) * 0.7)) continue;
      placed.push([x, y, sp, k]);
      const horiz = Adj[i] ? (K[i - w] !== k || K[i + w] !== k) : (E[i - 1] && E[i + 1]) || !(E[i - w] && E[i + w]) || (E[i - 1] && rng.chance(0.5));
      // (at the seam where wall meets floor, the clump folds onto its own side: a mound against the wall)
      const own = !Adj[i] ? 0 : horiz ? (K[i - w] !== k ? 1 : -1) : (K[i - 1] !== k ? 1 : -1);
      const [rows, ar] = own ? [this.FOOT[Math.min(this.FOOT.length - 1, Math.max(0, si - 2))], -1] : this.CLUMPS[Math.min(this.CLUMPS.length - 1, si - 1 + (hash(x, y, 8) < 0.3 ? 1 : 0))], flip = hash(x, y, 9) < 0.5, up = k === 1 && hash(x, y, 10) < 0.7;
      for (let r = 0; r < rows.length; r++) for (let q = 0; q < rows[r].length; q++) {
        if (rows[r][q] !== 'x') continue;
        const a_ = (flip ? rows[r].length - 1 - q : q) - (rows[r].length >> 1), b_ = own ? r * own : (up ? rows.length - 1 - r - (rows.length - 1 - ar) : r - ar);
        const tx = horiz ? x + a_ : x + b_, ty = horiz ? y + b_ : y + a_;
        if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) continue;
        const j = ty * w + tx; if (K[j] !== k || M[j] || o.skip(X0 + tx, Y0 + ty) || (k === 0 && o.pathD(X0 + tx, Y0 + ty) < 9)) continue;
        M[j] = 1;
      }
    }
    // ---- whole stones taken: by how wet the joints round them are (blocks of the far wall from its foot up, capstones from the
    // lip in, flags in the wettest corners); a garden's floor goes under grass but for the worn ways
    const bw = new Uint16Array(B.length).fill(65535);
    for (let i = 0; i < n; i++) if (E[i] && D[i] < 65535) { const x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && lab[j] >= 0 && D[i] < bw[lab[j]]) bw[lab[j]] = D[i]; }
    const cover = new Uint8Array(B.length);
    for (const b of B) {
      const bwid = b.x1 - b.x0 + 1, bht = b.y1 - b.y0 + 1; if (bwid > 48 || bht > 40 || b.n < 12) continue;     // (not the long plinths and cornices)
      const r = hash(b.x0 + X0, b.y0 + Y0, 3), c = bw[b.id];
      if (b.k === 1) cover[b.id] = g >= 3 && c < 80 && r < 0.86 ? 1 : 0;
      else if (b.k === 2) cover[b.id] = g >= 3 && c < 34 && r < 0.75 ? 1 : 0;
      else if (b.k === 0) {
        const cx = X0 + (b.x0 + b.x1) / 2, cy = Y0 + (b.y0 + b.y1) / 2;
        if (o.lush >= 3) cover[b.id] = o.pathD(cx, cy) > 12 + r * 14 && r < 0.92 ? 2 : (c < 4 && r < 0.5 ? 1 : 0);
      }
      if (cover[b.id] && o.skip(X0 + (b.x0 + b.x1) / 2, Y0 + (b.y0 + b.y1) / 2)) cover[b.id] = 0;
    }
    for (let i = 0; i < n; i++) if (lab[i] >= 0 && cover[lab[i]]) M[i] = cover[lab[i]];
    // mortar between two taken stones goes under too
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (!J[i]) continue;
      const a = lab[i - 1] >= 0 && lab[i + 1] >= 0 ? [lab[i - 1], lab[i + 1]] : lab[i - w] >= 0 && lab[i + w] >= 0 ? [lab[i - w], lab[i + w]] : null;
      if (a && cover[a[0]] && cover[a[1]]) M[i] = Math.max(cover[a[0]], cover[a[1]]);
      else if (J[i - 1] && J[i + 1] && J[i - w] && J[i + w]) { /* a crossing */ }
    }
    // ---- grass out of the edges: blades from the wall feet (growth 2 and up) and round a garden's lawns, never over the
    // ways worn through it
    if (g >= 2) {
      const G2 = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (K[i] === 0 && (M[i] === 2 || (Adj[i] && D[i] < (o.lush >= 3 ? 30 : 8)))) G2[i] = 1;
      const bl = {}, brun = (key, len) => bl[key] || (bl[key] = this.profile(len, this.BLADES, rng, [0, 2]));
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const Rc = Stone.reach(w, h, G2, K, dx, dy, 6), pr = brun(dx + ',' + dy, dx ? h : w);
        for (let i = 0; i < n; i++) {
          if (K[i] !== 0 || G2[i] || Rc.d[i] > 6) continue;
          const along = dx ? (i / w) | 0 : i % w, hgt = Math.min(dy < 0 ? 4 : dy > 0 ? 3 : 2, pr[along]);
          if (Rc.d[i] <= hgt && !o.skip(X0 + i % w, Y0 + ((i / w) | 0)) && o.pathD(X0 + i % w, Y0 + ((i / w) | 0)) > 9) M[i] = 3 + (Rc.d[i] === hgt ? 1 : 0);   // 3 a blade, 4 its tip
        }
      }
    }
    this.shade(P, M);
    // the wet places, for what stands: soaking feet of walls and corners first
    const wet = [];
    for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) {
      const i = y * w + x; if (K[i] !== 0 || !Adj[i] || D[i] >= 14 || o.nearDoor(X0 + x, Y0 + y, 8)) continue;
      const wl = q => q === 1 || q === 2, dx = wl(K[i - 1]) ? 1 : wl(K[i + 1]) ? -1 : 0, dy = wl(K[i - w]) ? 1 : wl(K[i + w]) ? -1 : 0;
      wet.push({ x: X0 + x, y: Y0 + y, wet: (D[i] + hash(X0 + x, Y0 + y, 12) * 4) / 18, dx, dy, corner: !!(dx && dy) });
    }
    return { wet, D, M, x0: X0, y0: Y0, w, h };
  },
  // ---- what hangs on the far wall: ivy from the cornice in clumps of strands, roots let down over it (a garden), ferns in the
  // mortar crossings low on the wall. Stamped as sprites after the stone is painted
  IVY: { o: [20, 28, 30], D: [36, 58, 46], M: [58, 88, 58], L: [92, 120, 68], s: [52, 56, 40] },
  // leaves (the stem joins at the leaf's '+' column, row 1): right of the stem, left of it; big, middling, small
  LEAF: {
    R5: ['.LM..', 'LMMD.', '.MDDD', '..DD.'], L5: ['..LM.', '.LMMD', 'LMMD.', '.DD..'],
    R4: ['LM.', 'MMD', '.DD'], L4: ['.LM', 'LMD', 'DD.'], R3: ['LM', 'MD'], L3: ['LM', 'MD'], T: ['L', 'M', 'D'],
  },
  ROOT: { o: [26, 20, 24], D: [60, 44, 38], M: [88, 66, 48], L: [120, 94, 62] },
  hangers(P, R, PR, g, rng, stamps) {
    const w = P.w, h = P.h, { K, J } = P, X0 = P.x0, Y0 = P.y0;
    const torchAt = (x, y0, y1) => PR.torches.some(t => Math.abs(t.x - x) < 8 && y1 > t.y - PropRoom.TORCH - 18 && y0 < t.y - PropRoom.TORCH + 22);
    // a strand of ivy hanging from (x, y) for len px: the stem steps aside now and then, leaves either side every three pixels,
    // big at the top and small at the end, a few bunched over the cornice where it starts
    const ivy = (x, y, len) => {
      if (!(len >= 3)) return;                                      // (no room to hang: a wall too short under the cornice)
      const px = new Map(), leaf = new Set(), put = (a, b, c, lf) => { px.set(a + ',' + b, c); if (lf) leaf.add(a + ',' + b); else leaf.delete(a + ',' + b); };
      const I = this.IVY, L = this.LEAF, dir = rng.chance(0.5) ? 1 : -1, stepEvery = rng.int(5, 9);
      const draw = (name, ax, ay) => { const g_ = L[name], right = name[0] !== 'L'; g_.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') put(ax + (right ? i + 1 : i - row.length), ay + j - 1, I[row[i]], true); }); };
      let cx = x, side = rng.chance(0.5) ? 1 : -1;
      const pts = [];
      for (let j = 0; j < len; j++) { if (j && j % stepEvery === 0 && rng.chance(0.7)) cx += dir; pts.push([cx, y + j]); }
      for (const [a, b] of pts) put(a, b, I.s, false);
      for (let j = 2; j < len; j += 3) {
        const u = j / len, [a, b] = pts[j]; side = -side;
        draw(j >= len - 2 ? 'T' : u < 0.45 ? (side > 0 ? 'R5' : 'L5') : u < 0.8 ? (side > 0 ? 'R4' : 'L4') : (side > 0 ? 'R3' : 'L3'), side > 0 ? a : a + (j >= len - 2 ? 1 : 0), b);
      }
      const [ex, ey] = pts[pts.length - 1]; draw('T', ex - 1, ey + 1);
      draw('R4', x, y - 1); draw('L4', x, y); if (rng.chance(0.6)) draw(rng.chance(0.5) ? 'R3' : 'L3', x, y - 2);
      // the dark edge round the leaves (not round the stem)
      const edge = [];
      for (const k of leaf) { const [a, b] = k.split(',').map(Number); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (a + dx) + ',' + (b + dy); if (!leaf.has(q)) edge.push([a + dx, b + dy, px.has(q)]); } }
      for (const [a, b, onStem] of edge) if (!onStem || b > y) { const q = a + ',' + b; if (!leaf.has(q)) px.set(q, I.o); }
      for (const [k, c] of px) { const [a, b] = k.split(',').map(Number), q = P.kind(a, b); if (q === 1 || q === 2) P.set(a, b, c, 1); }
    };
    // a root let down over the wall's head: four pixels thick on the capstones, tapering to one, its left side lit; at the foot
    // it splits into rootlets that run off along the floor's joints
    const RT = this.ROOT;
    const root = (x, yTop, yFoot) => {
      const px = new Map(), put = (a, b, c) => { if (!px.has(a + ',' + b) || c !== RT.o) px.set(a + ',' + b, c); };
      const limb = pts => {
        pts.forEach(([a, b, wd]) => {
          const cols = wd >= 5 ? [RT.L, RT.L, RT.M, RT.M, RT.D] : wd === 4 ? [RT.L, RT.M, RT.M, RT.D] : wd === 3 ? [RT.L, RT.M, RT.D] : wd === 2 ? [RT.L, RT.D] : [RT.M];
          for (let i = 0; i < cols.length; i++) put(a + i - (cols.length >> 1), b, cols[i]);
          put(a - (cols.length >> 1) - 1, b, RT.o); put(a - (cols.length >> 1) + cols.length, b, RT.o);
          if (wd >= 4 && ((b * 7) % 11) < 2) put(a + 1 - (cols.length >> 1) + ((b >> 2) & 1), b, RT.D);          // creases in the bark
        });
        const [a, b] = pts[pts.length - 1]; put(a, b + 1, RT.o);
      };
      let cx = x; const dir = rng.chance(0.5) ? 1 : -1, pts = [], H = yFoot - yTop;
      for (let y = yTop; y <= yFoot; y++) { const u = (y - yTop) / H; if (y > yTop && (y - yTop) % rng.int(6, 11) === 0) cx += rng.chance(0.75) ? dir : -dir; pts.push([cx, y, u < 0.25 ? 5 : u < 0.7 ? 4 : 3]); }
      limb(pts);
      // rootlets: from the foot along the nearest floor joint, either way, thinning
      const fx = cx - X0, fy = yFoot - Y0;
      for (const sd of [-1, 1]) {
        if (rng.chance(0.25)) continue;
        let a = fx, b = fy, seen = new Set(), lp = [];
        for (let k = 0; k < 6 && b < h - 1 && !J[b * w + a]; k++) b++;
        if (!J[b * w + a]) { b = fy + 1; }
        let last = [sd, 0];
        for (let k = 0, m = rng.int(8, 20); k < m; k++) {
          lp.push([a + X0, b + Y0, k < m * 0.4 ? 2 : 1]); seen.add(b * w + a);
          const opts = [last, [last[1], last[0]], [-last[1], -last[0]]].filter(([dx, dy]) => { const q = (b + dy) * w + a + dx; return a + dx > 0 && a + dx < w - 1 && b + dy > 0 && b + dy < h - 1 && K[q] === 0 && J[q] && !seen.has(q) && !(dy < 0 && b + dy < fy); });
          if (!opts.length) { if (K[b * w + a + last[0]] === 0 && a + last[0] > 0 && a + last[0] < w - 1) { a += last[0]; continue; } break; }
          last = opts[0]; a += last[0]; b += last[1];
        }
        if (lp.length > 3) limb(lp);
      }
      for (const [k, c] of px) { const [a, b] = k.split(',').map(Number), q = P.kind(a, b); if (q >= 0 && q !== 3) P.set(a, b, c, 1); }
    };
    // the far walls: clumps of ivy where it has caught (the ends of a wall, and here and there along it), roots in a garden
    for (const s of R.wallN || []) {
      const top = x => { let t = s.y - 1; while (t > s.y - 300 && P.kind(x, t - 1) === 1) t--; return t; }, L = s.x1 - s.x0;
      const clumps = [], every = [0, 150, 80, 46][g];
      if (g >= 1 && rng.chance(g >= 2 ? 0.9 : 0.6)) clumps.push(s.x0 + rng.int(4, 12));
      if (g >= 2 && rng.chance(0.8)) clumps.push(s.x1 - rng.int(4, 12));
      for (let x = s.x0 + every * rng.range(0.4, 0.9); x < s.x1 - 24; x += every * rng.range(0.7, 1.3)) if (g >= 2 || rng.chance(0.5)) clumps.push(Math.round(x));
      for (const cx of clumps) {
        const n = g === 1 ? rng.int(1, 2) : g === 2 ? rng.int(2, 3) : rng.int(3, 5), long = [0, 10, 20, 34][g];
        let x = cx - (n - 1) * 2;
        for (let k = 0; k < n; k++, x += rng.int(3, 6)) {
          if (x < s.x0 + 2 || x > s.x1 - 3) continue;
          const t = top(x), mid = 1 - Math.abs(k - (n - 1) / 2) / Math.max(1, n / 2), len = Math.round(long * (0.45 + 0.55 * mid) * rng.range(0.7, 1.15));
          if (torchAt(x, t, t + len)) continue;
          ivy(x, t, Math.min(len, s.y - t - 3));
        }
      }
      if (g >= 3) for (let k = 0, m = Math.max(1, Math.round(L / 110)); k < m; k++) {
        const x = Math.round(s.x0 + (k + rng.range(0.25, 0.75)) * L / m); if (torchAt(x, top(x) - 8, s.y)) continue;
        root(x, top(x) - rng.int(5, 9), s.y);
      }
      // ferns where the mortar crosses low on a damp wall
      if (g >= 2) {
        const spots = [];
        for (let x = s.x0 + 4; x < s.x1 - 4; x++) for (let y = s.y - 26; y < s.y - 6; y++) {
          const i = (y - Y0) * w + (x - X0); if (K[i] !== 1 || !J[i] || !J[i - 1] && !J[i + 1] || !J[i - w] && !J[i + w]) continue;
          if (J[i - 1] + J[i + 1] + J[i - w] + J[i + w] >= 3) spots.push([x, y]);
        }
        for (let k = 0, m = Math.round(L / (g >= 3 ? 60 : 130)); k < m && spots.length; k++) {
          const [x, y] = spots.splice(rng.int(0, spots.length - 1), 1)[0];
          if (!torchAt(x, y - 6, y + 6)) stamps.push([PropArt.wallFern(rng.int(0, 2)), x, y]);
        }
      }
    }
  },
  // shade the growth mask like a sprite. M: 1 moss, 2 grass, 3 a grass blade, 4 a blade's tip
  shade(P, M) {
    const w = P.w, h = P.h, { K, J } = P, MO = this.MOSS, GR = this.GRASS;
    const out = new Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = M[i], X = P.x0 + x, Y = P.y0 + y;
      if (!m) {
        // the stone under an overhang: a dark line where growth sits above it or to its left (light from the upper left)
        if (K[i] > 2) continue;
        const a = M[i - w] && K[i - w] === K[i], l = M[i - 1] && K[i - 1] === K[i];
        if (a || l) out[i] = [(M[i - w] || M[i - 1]) >= 2 ? GR.o : MO.o, a ? 0.75 : 0.5];
        continue;
      }
      if (m >= 3) { out[i] = [m === 4 ? (Props.hash(X, Y, 5) < 0.3 ? GR.h : GR.l) : GR.m, 1]; continue; }
      const Pl = m === 2 ? GR : MO, top = !M[i - w], left = !M[i - 1], bot = !M[i + w], right = !M[i + 1];
      let t;
      if (top && left) t = 'h'; else if (top) t = 'l'; else if (left) t = 'l';
      else if (bot) t = 'd'; else if (right) t = 'd';
      else if (J[i]) t = m === 2 ? '.' : 'd';                                    // the joints still show under moss
      else if (J[i - w] && m === 1) t = 'l'; else if (J[i + w] && m === 1) t = 'd';  // and each block's edges under it
      else t = this.tex(m === 2 ? this.GRASS_TEX : this.MOSS_TEX, X, Y);
      out[i] = [Pl[t === '.' ? 'm' : t], 1];
    }
    for (let i = 0; i < w * h; i++) if (out[i]) { if (out[i][1] >= 1) P.seti(i, out[i][0]); else P.set(P.x0 + i % w, P.y0 + ((i / w) | 0), out[i][0], out[i][1]); }
  },
};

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
  // a small repeatable hash: 0..1 for a whole-number point and a seed (to choose, never to draw with)
  hash(x, y, s) { let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; },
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
    const R = room, th = R.theme || {}, rot = clamp(th.rot || 0, 0, 3), growth = clamp(Math.min(th.growth || 0, [3, 2, 1, 0][rot]), 0, 3), depth = R.depth || 1, fy = R.y0 + 48;   // (the rot kills the moss)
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
      const want = [], lit = rng.chance(clamp(1.08 - depth * 0.04 - rot * 0.1, 0.4, 1));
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
        if (t.lit) arena.lights.push({ x: t.x, y: t.y - 46, r: 80 * (1 - 0.16 * rot), ph: t.ph });     // (choked by the rot: a smaller, guttering light)
      }
    }

    // ---- 2. growth painted into the stone, level by level
    const out = s => s.ns ? [s.x, s.edge + (s.top ? -60 : 60)] : [s.edge + (s.west ? -60 : 60), s.y];
    const paths = spans.map(s => [s.x, s.y, R.cx, R.cy]).concat(spans.slice(1).map((s, i) => [spans[i].x, spans[i].y, s.x, s.y]), spans.map(s => [s.x, s.y].concat(out(s))));
    const pathD = (x, y) => { let m = 1e9; for (const [ax, ay, bx, by] of paths) { const vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1); m = Math.min(m, Math.hypot(x - ax - vx * t, (y - ay - vy * t) * 1.15)); } return paths.length ? m : 99; };
    const bare = kind === 'traps' || kind === 'chasm' || kind === 'crusher' || kind === 'boss';
    const lush = bare ? Math.min(growth, 2) : growth;            // (floors that must stay readable keep their middle bare)
    const skip = (x, y) => avoided(x, y, 2) && kind !== 'garden' && kind !== 'entry';
    let grown = { wet: [] };
    if (growth >= 1) {
      grown = Grow.paint(P, R, { growth, lush, kind, rng, seed, pathD, nearDoor, skip });
      Grow.hangers(P, R, PR, growth, rng, stamps);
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
        const extra = rng.pick(['', '', 'helm', 'cuirass', 'sword', 'helm2', '', 'helm', 'sword2', 'sword3', 'shield', 'spear']), shape = rng.int(0, 2), s = PropArt.pile(shape, extra, cn.sx < 0);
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
      if (k === 'glow') PR.glows.push({ ph: rng.range(0, 6), f: { x, y: y - 4, r: 18 + n * 3, col: '46,80,70', life: 1, max: 1 } }); };
    // nooks: the wettest places at the walls' feet and in the corners, kept apart. Each gets a little cluster: a mushroom clump
    // against the wall, a fern, tufts round them; in a garden the darkest corners get the pale glowing caps
    const wet = grown.wet.slice().sort((a, b) => (a.corner ? -0.3 : 0) + a.wet - (b.corner ? -0.3 : 0) - b.wet), nooks = [];
    const want = growth === 1 ? rng.int(1, 2) : Math.round((R.x1 - R.x0 + R.y1 - fy) / (growth >= 3 ? 70 : 110));
    for (const q of wet) { if (nooks.length >= want) break; if (nooks.every(o => Math.hypot(o.x - q.x, o.y - q.y) > 44)) nooks.push(q); }
    let glows = 0;
    nooks.forEach((q, k) => {
      const ox = q.dx || 0, oy = q.dy || 0, at = (d, s) => [q.x + ox * d - oy * s, q.y + oy * d + ox * s + (oy > 0 ? 2 : 0)];
      if (growth >= 2 && rng.chance(growth >= 3 ? 0.85 : 0.7)) {
        const glow = growth >= 3 && glows < 3 && (q.corner || k < 2) && rng.chance(0.7); if (glow) glows++;
        const [x, y] = at(oy > 0 ? 6 : 7, rng.int(-3, 3)); shroom(x, y, glow ? 'glow' : rng.pick(['tan', 'tan', 'pale', 'red']), glow ? rng.int(3, 5) : rng.int(growth >= 3 ? 2 : 1, growth >= 3 ? 5 : 3));
      }
      if (growth >= 2 && !bare && rng.chance(0.6)) { const [x, y] = at(oy > 0 ? 7 : 8, rng.chance(0.5) ? 11 : -11); tuft(x, y, rng.int(0, 1), true); }
      for (let j = 0, m = growth === 1 ? rng.int(1, 2) : rng.int(2, 4); j < m; j++) { const [x, y] = at(rng.int(3, 9), rng.int(-14, 14)); tuft(x, y, rng.int(0, Math.min(3, growth)) ); }
    });
    // a few more tufts along the damp feet (from growth 2), in twos and threes
    if (growth >= 2) for (let k = 0, n = Math.round(wet.length / (growth >= 3 ? 30 : 60)); k < n; k++) {
      const q = wet[rng.int(0, Math.max(0, Math.floor(wet.length * 0.6) - 1))]; if (!q) break;
      for (let j = 0, m = rng.int(1, 3); j < m; j++) tuft(q.x + (q.dx || 0) * rng.int(3, 7) + rng.int(-5, 5) * (q.dx ? 0 : 1), q.y + (q.dy || 0) * rng.int(3, 7) + (q.dy > 0 ? 2 : 0) + rng.int(-5, 5) * (q.dy ? 0 : 1), rng.int(0, 2));
    }
    if (lush >= 3) {
      // the lawns: tufts in clumps, tallest where the grass meets a worn way or a wall, short ones scattered in the middle
      const Mg = grown.M, lawn = (x, y) => { const a = x - grown.x0, b = y - grown.y0; return a >= 0 && b >= 0 && a < grown.w && b < grown.h && Mg[b * grown.w + a] === 2; };
      const area = (R.x1 - R.x0) * (R.y1 - fy) / 1000;
      for (let k = 0, n = Math.round(area * 0.7); k < n; k++) {
        const x = Math.round(rng.range(R.x0 + 8, R.x1 - 8)), y = Math.round(rng.range(fy + 10, R.y1 - 6)); if (!lawn(x, y)) continue;
        const edgeNear = !lawn(x, y + 8) || !lawn(x - 8, y) || !lawn(x + 8, y) || !lawn(x, y - 8);
        for (let j = 0, m = edgeNear ? rng.int(2, 4) : rng.int(1, 2); j < m; j++) { const tx = x + rng.int(-6, 6), ty = y + rng.int(-4, 4); if (lawn(tx, ty)) tuft(tx, ty, edgeNear ? rng.int(2, 4) : rng.int(0, 2)); }
        if (edgeNear && rng.chance(0.12)) tuft(x + 3, y + 2, rng.int(0, 1), true);
      }
      for (let k = 0; k < Math.min(26, Math.round(area * 0.22)); k++) PR.spores.push(Object.assign(PR.sporeAt(), { t: rng.range(0, 5) }));
    }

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
