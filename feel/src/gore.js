// FEEL — dismemberment for ANY sprite: the frame a creature dies on is cut along the
// line the weapon took (a sweep cuts across, a chop splits top to bottom), each piece gets
// a raw, torn cross-section (dark rim, wet meat, a bone/spine at the middle of the cut) and
// becomes a physical gib that tumbles, topples, bleeds and pumps from its stump.
'use strict';

const CHUNKS = (() => {
  const mk = (w, h, draw) => { const c = makeCanvas(w, h); draw(c.getContext('2d')); return c; };
  const R = (x, col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  // meat chunks: dark-red rim, wet red body, a glint; some carry a patch of charred hide
  const meat = [[5, 4], [6, 4], [4, 4], [6, 5], [5, 3], [7, 5]].map(([w, h], k) => mk(w, h, x => {
    R(x, '#3a080b', 0, 1, w, h - 2); R(x, '#3a080b', 1, 0, w - 2, h);
    R(x, '#7e1719', 1, 1, w - 2, h - 2); R(x, '#a8302a', 1, 1, Math.max(1, w - 3), 1); R(x, '#d9614d', 1, 1, 1, 1);
    if (k % 2) R(x, '#1d1a22', w - 2, h - 2, 1, 1);
  }));
  const bone = mk(5, 2, x => { R(x, '#d2c9b0', 0, 0, 5, 1); R(x, '#8a8270', 0, 1, 5, 1); });
  return { meat, bone };
})();

const goreSide = a => (a >= 0 ? 1 : -1);
const Gore = {
  hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; },
  // opaque bounds of a canvas
  bbox(cv) {
    const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 };
  },
  // cut a sprite canvas along the line through (px,py) at screen angle `ang`.
  // Returns the two pieces: { spr, cx, cy (centre, in the source's pixels), stump {x,y,a} (from the centre), n }
  slice(cv, px, py, ang, o = {}) {
    const w = cv.width, h = cv.height, src = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
    const band = o.band || 1, seed = rr(0, 100);
    const jag = t => (Math.sin(Math.floor(t) * 12.9898 + seed) * 43758.5453 % 1 + 1) % 1 * 1.5 - 0.75;
    const side = new Int8Array(w * h), dist = new Float32Array(w * h), along = new Float32Array(w * h);
    const bb = [[w, h, -1, -1], [w, h, -1, -1]], n = [0, 0];
    let tmin = 1e9, tmax = -1e9;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (src[i * 4 + 3] <= 40) { side[i] = -1; continue; }
      const rx = x + 0.5 - px, ry = y + 0.5 - py, t = rx * dx + ry * dy;
      const d = rx * nx + ry * ny + jag(t);
      const s = d >= 0 ? 0 : 1; side[i] = s; dist[i] = Math.abs(d); along[i] = t; n[s]++;
      const b = bb[s]; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
      if (Math.abs(d) < 1.5) { tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); }
    }
    const tc = (tmin + tmax) / 2, chord = Math.max(0, tmax - tmin);
    const RIM = this.hex('#3c070b'), MEAT = this.hex('#86171a'), WET = this.hex('#b02e26'), HI = this.hex('#d2563f'), SEEP = this.hex('#4f0c10'), BONE = this.hex('#d8cfb4'), BONE2 = this.hex('#9e957e');
    const out = [];
    for (let s = 0; s < 2; s++) {
      if (n[s] < 6) { out.push(null); continue; }
      const [x0, y0, x1, y1] = bb[s], pw = x1 - x0 + 1, ph = y1 - y0 + 1;
      const c = makeCanvas(pw, ph), cx = c.getContext('2d'), img = cx.createImageData(pw, ph), d = img.data;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * w + x; if (side[i] !== s) continue;
        const o4 = ((y - y0) * pw + (x - x0)) * 4; let col = [src[i * 4], src[i * 4 + 1], src[i * 4 + 2]];
        const dd = dist[i] / band, t = along[i];
        if (chord > 2) {
          if (dd < 0.9) col = RIM;
          else if (dd < 2.1) col = (Math.abs(t - tc) < 1.3 * band && chord > 6) ? (dd < 1.5 ? BONE : BONE2) : (Math.floor(t) % 3 === 0 ? WET : MEAT);
          else if (dd < 2.8 && Math.floor(t * 1.7) % 4 === 0) col = dd < 2.4 && Math.floor(t) % 5 === 1 ? HI : SEEP;
        }
        d[o4] = col[0]; d[o4 + 1] = col[1]; d[o4 + 2] = col[2]; d[o4 + 3] = src[i * 4 + 3] > 200 ? 255 : src[i * 4 + 3];
      }
      cx.putImageData(img, 0, 0);
      let spr = c, top = y0;
      // the lower piece of a near-horizontal cut shows its cut face from above (3/4 view):
      // a flat disc of meat over the stump with the spine in the middle
      const below = (s === 0 ? ny : -ny) > 0.75;
      if (below && chord > 6) {
        const capH = Math.min(4, Math.max(2, Math.round(chord / 7))) * (band > 1.3 ? 1.5 : 1) | 0;
        const c2 = makeCanvas(pw, ph + capH), x2 = c2.getContext('2d'); x2.drawImage(c, 0, capH);
        const d2 = x2.getImageData(0, 0, pw, ph + capH), q = d2.data;
        const put = (x, y, col) => { if (x < 0 || y < 0 || x >= pw || y >= ph + capH) return; const o = (y * pw + x) * 4; q[o] = col[0]; q[o + 1] = col[1]; q[o + 2] = col[2]; q[o + 3] = 255; };
        for (let x = 0; x < pw; x++) {
          // the cut's top pixel in this column
          let yy = -1; for (let y = 0; y < ph; y++) { const i = (y + y0) * w + (x + x0); if (side[i] === s) { if (dist[i] < 2.2 * band) yy = y; break; } }
          if (yy < 0) continue;
          const t = along[(yy + y0) * w + (x + x0)], u = (t - tc) / (chord / 2 + 0.5);
          const hh = Math.round(capH * Math.sqrt(Math.max(0, 1 - u * u)));
          for (let k = 0; k <= hh; k++) {
            const y = yy + capH - k;
            const col = k === hh ? (u < -0.2 ? HI : WET) : (Math.abs(u) < 0.1 && chord > 10 && k > 0 && k < hh) ? BONE : (Math.abs(u) > 0.8 ? RIM : MEAT);
            put(x, y, col);
          }
          put(x, yy + capH - hh - 1, RIM);
        }
        x2.putImageData(d2, 0, 0); spr = c2; top = y0 - capH;
      }
      const ccx = x0 + pw / 2, ccy = top + spr.height / 2;
      const sx = px + dx * tc, sy = py + dy * tc;               // middle of the cut
      const a = s === 0 ? Math.atan2(-ny, -nx) : Math.atan2(ny, nx);   // stump faces away from its own piece
      out.push({ spr, cx: ccx, cy: ccy, stump: { x: sx - ccx, y: sy - ccy, a }, n: n[s], chord });
    }
    return out;
  },
  // ---------------------------------------------------------------- what comes loose
  // A cut leaves each piece of the frame in one or more parts: an arm hanging past the cut, a hand by the hip, a horn tip,
  // the far side of a claw are no longer joined to the body they were drawn with. Those parts fall away as gibs of their own.
  // comps: the 8-connected parts of a canvas's opaque pixels, biggest first ({n, x0, y0, x1, y1, px: pixel indices, bot})
  comps(cv, keep) {
    const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data, lab = new Int32Array(w * h).fill(-1), out = [];
    const st = new Int32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (lab[i] >= 0 || d[i * 4 + 3] <= 40 || (keep && !keep[i])) continue;
      const id = out.length, px = []; let sp = 0, x0 = w, y0 = h, x1 = -1, y1 = -1; st[sp++] = i; lab[i] = id;
      while (sp) {
        const j = st[--sp], x = j % w, y = (j / w) | 0; px.push(j);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const k = yy * w + xx; if (lab[k] < 0 && d[k * 4 + 3] > 40 && (!keep || keep[k])) { lab[k] = id; st[sp++] = k; }
        }
      }
      out.push({ n: px.length, x0, y0, x1, y1, px, id });
    }
    return { list: out, lab, w, h, d };
  },
  // A piece, split into the part that stays (the one standing on the feet for a standing piece, else the biggest) and the
  // parts that come loose. With `neck` (a standing piece: the legs), a part joined to the rest only by a thin neck of a pixel
  // or two (a forearm lying against the hip, the cut-off end of an arm welded to the thigh by its outline) and not reaching
  // the floor comes loose too: the piece is opened by a pixel, its parts found, and each pixel given back to the nearest.
  // Bits of fewer than `min` pixels are dropped (a spatter of blood is left where they were).
  islands(p, o = {}) {
    if (!p || !p.spr || this.islandsOff) return { main: p, loose: [], specks: [] };
    const cv = p.spr, C = this.comps(cv), w = C.w, h = C.h, min = o.min || 6;
    if (!C.list.length) return { main: p, loose: [], specks: [] };
    const floorY = Math.max(...C.list.map(c => c.y1));
    let parts = C.list.map(c => ({ px: c.px, n: c.n })), lab = C.lab;
    if (o.neck && o.foot) {
      // open the biggest part by a pixel (4-neighbour erosion), find what that leaves, and give every pixel back to the part it
      // is nearest to (a flood out from the eroded parts through the piece)
      const big = C.list.reduce((a, b) => (b.n > a.n ? b : a)), inBig = new Uint8Array(w * h); for (const j of big.px) inBig[j] = 1;
      const er = new Uint8Array(w * h);
      for (const j of big.px) { const x = j % w, y = (j / w) | 0; if (x > 0 && x < w - 1 && y > 0 && y < h - 1 && inBig[j - 1] && inBig[j + 1] && inBig[j - w] && inBig[j + w]) er[j] = 1; }
      const E = this.comps(cv, er).list.filter(c => c.n >= 4);
      if (E.length > 1) {
        const own = new Int32Array(w * h).fill(-1), q = []; let qh = 0;
        E.forEach((c, k) => { for (const j of c.px) { own[j] = k; q.push(j); } });
        while (qh < q.length) { const j = q[qh++], x = j % w, y = (j / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const k = yy * w + xx; if (inBig[k] && own[k] < 0) { own[k] = own[j]; q.push(k); } } }
        const sub = E.map(() => []); for (const j of big.px) if (own[j] >= 0) sub[own[j]].push(j); else sub[0].push(j);
        // a part comes loose only if it doesn't reach the floor, isn't most of the piece, and is joined by a thin neck
        // (few of its pixels touch the rest)
        const keepIdx = sub.map((px, k) => ({ px, k, floor: px.some(j => ((j / w) | 0) >= floorY - 3) }));
        const stay = [], go = [];
        for (const s of keepIdx) {
          if (s.floor || s.px.length > big.n * 0.45 || s.px.length < Math.max(min, 8)) { stay.push(...s.px); continue; }
          const mine = new Set(s.px); let touch = 0;
          for (const j of s.px) { const x = j % w; for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < w * h && inBig[k] && !mine.has(k) && Math.abs((k % w) - x) <= 1) { touch++; break; } }
          if (touch <= Math.max(3, s.px.length * 0.14)) go.push(s.px); else stay.push(...s.px);
        }
        if (go.length) parts = parts.filter(c => c.px !== big.px).concat([{ px: stay, n: stay.length }], go.map(px => ({ px, n: px.length })));
      }
    }
    // (a standing piece keeps the biggest part that reaches the floor, unless all that reaches it is a scrap of foot)
    const maxN = Math.max(...parts.map(c => c.n)), onFloor = c => c.px.some(j => ((j / w) | 0) >= floorY - 2);
    const firm = o.foot ? parts.filter(c => onFloor(c) && c.n >= maxN * 0.35) : [];
    const main = (firm.length ? firm : parts).reduce((a, b) => (b.n > a.n ? b : a));
    if (parts.length === 1) return { main: p, loose: [], specks: [] };
    const mk = c => {
      let x0 = w, y0 = h, x1 = -1, y1 = -1; for (const j of c.px) { const x = j % w, y = (j / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1, cc = makeCanvas(cw, ch), cx = cc.getContext('2d'), img = cx.createImageData(cw, ch);
      for (const j of c.px) { const x = j % w, y = (j / w) | 0, o4 = ((y - y0) * cw + (x - x0)) * 4; for (let k = 0; k < 4; k++) img.data[o4 + k] = C.d[j * 4 + k]; }
      // its edges where it came away from the rest: dark, as a torn edge (the rim of a cut)
      for (const j of c.px) { const x = j % w, y = (j / w) | 0, o4 = ((y - y0) * cw + (x - x0)) * 4; if ([j - 1, j + 1, j - w, j + w].some(k => k >= 0 && k < w * h && C.d[k * 4 + 3] > 40 && !c.set.has(k))) { img.data[o4] = 60; img.data[o4 + 1] = 7; img.data[o4 + 2] = 11; } }
      cx.putImageData(img, 0, 0);
      const ccx = p.cx - w / 2 + x0 + cw / 2, ccy = p.cy - h / 2 + y0 + ch / 2;
      // where it bleeds from: the end nearest the cut (the way the piece's own stump faces), or where it tore from the rest
      const sa = p.stump ? p.stump.a : -Math.PI / 2, ux = Math.cos(sa), uy = Math.sin(sa); let best = -1e9, bx = 0, by = 0;
      for (const j of c.px) { const x = j % w + 0.5 - (x0 + cw / 2), y = ((j / w) | 0) + 0.5 - (y0 + ch / 2), v = x * ux + y * uy; if (v > best) { best = v; bx = x; by = y; } }
      return { spr: cc, cx: ccx, cy: ccy, stump: { x: bx, y: by, a: sa }, n: c.n, chord: 0 };
    };
    for (const c of parts) c.set = new Set(c.px);
    const loose = [], specks = [];
    for (const c of parts) {
      if (c === main) continue;
      if (c.n < min) { let sx = 0, sy = 0; for (const j of c.px) { sx += j % w; sy += (j / w) | 0; } specks.push({ cx: p.cx - w / 2 + sx / c.n, cy: p.cy - h / 2 + sy / c.n, n: c.n }); continue; }
      loose.push(mk(c));
    }
    const m = mk(main); m.stump = p.stump ? { x: p.stump.x + (p.cx - m.cx), y: p.stump.y + (p.cy - m.cy), a: p.stump.a } : m.stump; m.chord = p.chord;
    return { main: m, loose, specks };
  },
  // put a piece in the world, and everything that has come loose from it as gibs of their own that fall from where they
  // were, bounce and lie bleeding from their cut ends. v: the piece's own throw (vx, vy, vz); o: its gib options
  piece(e, p, ax, ay, vx, vy, vz, o = {}, io = {}) {
    if (!p) return null;
    const I = this.islands(p, Object.assign({ foot: !!o.foot, neck: false }, io));
    const g = this.gib(e, I.main, ax, ay, vx, vy, vz, o);
    for (const q of I.loose) {
      const big = q.n > 40, s = goreSide(q.cx - I.main.cx || rr(-1, 1));
      const lg = this.gib(e, q, ax, ay, (o.foot ? 0 : vx) + s * rr(20, 50), (o.foot ? 0 : vy) + rr(-15, 15), (o.foot ? rr(20, 60) : vz * 0.7), { spin: rr(5, 12) * s, bleed: big ? 1.1 : 0.7, mass: big ? 0.8 : 0.4, r: Math.max(2, Math.min(6, q.spr.width / 3)) });
      if (big) Blood.arterial(0, 0, 0, 0, rr(0.8, 1.4), { host: lg, power: 0.35, lift: 0.4 });
      this.loose = (this.loose || 0) + 1;
    }
    for (const sp of I.specks) Blood.drop(e.x + (sp.cx - ax), e.y, Math.max(1, ay - sp.cy), rr(-30, 30), rr(-20, 20), rr(10, 50), 0.3);
    return g;
  },
  // the two pieces of a roughly horizontal cut, as [upper, lower]
  ud(ps) { const [a, b] = ps; if (!a || !b) return a ? (a.cy < 0 ? [a, null] : [a, null]) : [b, null]; return a.cy < b.cy ? [a, b] : [b, a]; },
  // a whole frame, trimmed (for bodies that fall in one piece)
  trim(cv) {
    const b = this.bbox(cv); if (!b) return null;
    const c = makeCanvas(b.w, b.h); c.getContext('2d').drawImage(cv, b.x0, b.y0, b.w, b.h, 0, 0, b.w, b.h);
    return { spr: c, cx: b.cx, cy: b.cy, stump: { x: 0, y: -b.h * 0.2, a: -Math.PI / 2 }, n: b.w * b.h };
  },
  // a whole body with the javelins stuck in it drawn on (the canvas padded so the shafts aren't cut off); its foot stays put
  withJavelins(p, stuck) {
    const pad = 22, w = p.spr.width + pad * 2, h = p.spr.height + pad, c = makeCanvas(w, h), x = c.getContext('2d');
    const ox = pad + p.spr.width / 2, oy = pad + p.spr.height;           // the body's foot point on the new canvas (bottom centre)
    for (const s of stuck) if (!s.over) Javelin.drawStuckIn(x, s, ox + s.dx, oy - s.h);
    x.drawImage(p.spr, pad, pad);
    for (const s of stuck) if (s.over) Javelin.drawStuckIn(x, s, ox + s.dx, oy - s.h);
    return Object.assign({}, p, { spr: c, cy: p.cy - pad / 2 });
  },
  // put a piece into the world as a gib, exactly where it was on the body
  gib(e, p, ax, ay, vx, vy, vz, o = {}) {
    const h = p.spr.height, up = ay - p.cy;                    // centre height above the feet
    const foot = !!o.foot;
    const z = foot ? Math.max(0, up - h / 2) : Math.max(0, up - h / 2 + 1);
    const g = new Gib(p.spr, e.x + (p.cx - ax), e.y, z, vx, vy, vz, Object.assign({ stump: p.stump, r: Math.max(3, Math.min(9, p.spr.width / 3)), big: true }, o));
    g.foot = foot;
    Blood.gibs.push(g); return g;
  },
  chunk(x, y, z, a, spd, o = {}) {
    const g = new Gib(o.bone ? CHUNKS.bone : rpick(CHUNKS.meat), x, y, z, Math.cos(a) * spd, Math.sin(a) * spd * 0.85, rr(60, 160), Object.assign({ bleed: 0.8, r: 2 }, o));
    Blood.gibs.push(g); return g;
  },

  // ---------------------------------------------------------------- the kill
  // e: {x, y, r, mass}, frame: the canvas it died on, (ax, ay): its feet in that canvas
  // A: the attack, cut: blade travel direction (ground), away: from the attacker to the victim
  kill(G, e, frame, ax, ay, A, cut, away, o = {}) {
    const b = this.bbox(frame); if (!b) return;
    const size = o.size || 1, band = o.band || 1;
    const sp = away + angDiff(away, cut) * 0.5, kv = (A.kb || 150) * 0.9 / (e.mass || 1);
    const sideOf = a => Math.cos(a) >= 0 ? 1 : -1;
    let style = A.style || o.style;
    if (!style) {
      const d = A.death || 'sweep';
      if (d === 'impale') style = 'impale';                     // a javelin runs it through; it doesn't cut it in two
      else if (d === 'chop') style = rnd() < 0.75 ? 'split' : 'bisect';
      else if (d === 'crush') style = 'crush';
      else style = A.heavy ? 'bisect' : A.finisher ? (rnd() < 0.55 ? 'decap' : 'bisect') : rpick(['decap', 'bisect', 'decap', 'limb']);
    }
    const cutTilt = clamp(Math.sin(cut) * 0.35, -0.35, 0.35) + rr(-0.12, 0.12);
    const zTop = ay - b.y0, zMid = ay - b.cy;                 // heights above the feet
    let lower = null, upper = null;
    if (style === 'decap' || style === 'bisect') {
      const yy = b.y0 + b.h * (style === 'decap' ? 0.3 : 0.56);
      [upper, lower] = this.ud(this.slice(frame, b.cx, yy, cutTilt, { band }));
      if (upper) {
        const g = this.piece(e, upper, ax, ay, Math.cos(sp) * kv * (style === 'decap' ? 1 : 0.8), Math.sin(sp) * kv * 0.8, rr(140, 210) * (style === 'decap' ? 1.1 : 0.85),
          { spin: rr(10, 20) * sideOf(sp) * (style === 'decap' ? 1.2 : 0.6), bleed: 1.4, mass: style === 'decap' ? 0.8 : 1.4 });
        if (style === 'bisect') Blood.arterial(0, 0, 0, 0, 1.4, { host: g, power: 0.6, lift: 0.6 });
      }
      if (lower) {
        const g = this.piece(e, lower, ax, ay, Math.cos(away) * 35, Math.sin(away) * 25, 20, { foot: true, topple: sideOf(away) * Math.PI / 2, bleed: 1.8, mass: 2.2, r: 6 }, { neck: true });
        g.toppleDelay = style === 'decap' ? 0.4 : 0.2;          // stands there a beat, pumping, then drops
        Blood.arterial(0, 0, 0, 0, style === 'decap' ? 3.2 : 2.6, { host: g, power: 1.15 * size, lift: 1.25 });
      }
      Blood.spray(e.x, e.y, zTop * (style === 'decap' ? 0.75 : 0.5), -Math.PI / 2 + rr(-0.3, 0.3), 0.5, 20 * size, 120, { vzMin: 120, vzMax: 220 });
      if (style === 'bisect') for (let k = 0; k < 3 * size; k++) this.chunk(e.x, e.y, zMid, sp + rr(-0.8, 0.8), rr(60, 160));
      if (style === 'bisect') this.chunk(e.x, e.y, zMid, sp, rr(80, 150), { bone: true, bleed: 0.3 });
    } else if (style === 'split') {
      // top to bottom: the halves peel apart and fall either way
      const ang = Math.PI / 2 + rr(-0.16, 0.16);
      const [l, r] = this.slice(frame, b.cx + rr(-1.5, 1.5), b.cy, ang, { band });
      // which piece is on the left on screen?
      const L = l && r ? (l.cx < r.cx ? l : r) : l || r, R = L === l ? r : l;
      if (L) { const g = this.piece(e, L, ax, ay, -40 + Math.cos(away) * 30, Math.sin(away) * 20, 30, { foot: true, topple: -Math.PI / 2, bleed: 1.8, mass: 1.8, r: 5 }); g.toppleDelay = 0.12; Blood.arterial(0, 0, 0, 0, 2.2, { host: g, power: 0.9 * size, lift: 1 }); }
      if (R) { const g = this.piece(e, R, ax, ay, 40 + Math.cos(away) * 30, Math.sin(away) * 20, 30, { foot: true, topple: Math.PI / 2, bleed: 1.8, mass: 1.8, r: 5 }); g.toppleDelay = 0.16; Blood.arterial(0, 0, 0, 0, 2.2, { host: g, power: 0.9 * size, lift: 1 }); }
      Blood.spray(e.x, e.y, zMid, -Math.PI / 2, 0.35, 30 * size, 160, { vzMin: 150, vzMax: 260 });
      Blood.spray(e.x, e.y, zMid, away, 0.5, 20 * size, 140);
      for (let k = 0; k < 4 * size; k++) this.chunk(e.x, e.y, zMid, away + rr(-1.4, 1.4), rr(40, 140));
    } else if (style === 'crush') {
      // the flail caves the top in: head and shoulders burst into fragments, the legs fold
      const [top, bot] = this.ud(this.slice(frame, b.cx, b.y0 + b.h * 0.5, rr(-0.2, 0.2), { band }));
      if (top) {
        const [t1, t2] = this.slice(top.spr, top.spr.width / 2 + rr(-2, 2), top.spr.height / 2, Math.PI / 2 + rr(-0.5, 0.5), { band });
        for (const q of [t1, t2]) if (q) {
          q.cx += top.cx - top.spr.width / 2; q.cy += top.cy - top.spr.height / 2;
          const a = away + rr(-1.2, 1.2);
          this.piece(e, q, ax, ay, Math.cos(a) * kv * rr(0.5, 1), Math.sin(a) * kv * 0.7, rr(60, 160), { spin: rr(-18, 18), bleed: 1.2, mass: 0.7 });
        }
      }
      if (bot) { const g = this.piece(e, bot, ax, ay, Math.cos(away) * 20, Math.sin(away) * 15, 0, { foot: true, topple: sideOf(away) * Math.PI / 2, bleed: 2, mass: 2.4, r: 6 }, { neck: true }); g.toppleDelay = 0.08; Blood.arterial(0, 0, 0, 0, 1.6, { host: g, power: 0.8 * size, lift: 0.7 }); }
      Blood.spray(e.x, e.y, zMid, rr(0, TAU), Math.PI, 50 * size, 170);
      for (let k = 0; k < 9 * size; k++) this.chunk(e.x, e.y, zMid, rr(0, TAU), rr(50, 190));
      for (let k = 0; k < 2; k++) this.chunk(e.x, e.y, zMid, rr(0, TAU), rr(60, 150), { bone: true, bleed: 0.2 });
      Blood.splat(e.x, e.y, 6 * size);
    } else if (style === 'limb') {
      // an arm / shoulder lopped off the side the blade came from
      const sx = sideOf(cut + Math.PI) * b.w * 0.28;
      const [pa, pb] = this.slice(frame, b.cx + sx, b.y0 + b.h * 0.45, Math.PI / 2 + sideOf(cut) * 0.5 + rr(-0.15, 0.15), { band });
      const big = pa && pb ? (pa.n > pb.n ? pa : pb) : pa || pb, small = big === pa ? pb : pa;
      if (small) this.piece(e, small, ax, ay, Math.cos(sp) * kv, Math.sin(sp) * kv * 0.8, rr(100, 160), { spin: rr(12, 20) * sideOf(sp), bleed: 1.1, mass: 0.6 });
      if (big) {
        // the rest loses its head as it reels
        const [hd, body] = this.ud(this.slice(big.spr, big.spr.width / 2, big.spr.height * 0.3, rr(-0.3, 0.3), { band }));
        for (const q of [hd, body]) if (q) { q.cx += big.cx - big.spr.width / 2; q.cy += big.cy - big.spr.height / 2; }
        if (hd) this.piece(e, hd, ax, ay, Math.cos(sp + 0.6) * kv * 0.6, Math.sin(sp + 0.6) * kv * 0.5, 150, { spin: rr(-15, 15), bleed: 0.9, mass: 0.7 });
        if (body) { const g = this.piece(e, body, ax, ay, Math.cos(away) * kv * 0.35, Math.sin(away) * kv * 0.3, 30, { foot: true, topple: sideOf(away) * Math.PI / 2, bleed: 1.5, mass: 2, r: 6 }, { neck: true }); g.toppleDelay = 0.3; Blood.arterial(0, 0, 0, 0, 2, { host: g, power: 0.9 * size, lift: 0.9 }); }
      }
    } else {
      // impaled: thrown back whole, a jet from the wound
      // ('whole': the same without the throw: a boss sags, stands a beat pouring, and comes down like a felled tree)
      let whole = this.trim(frame);
      const big = style === 'whole';
      if (whole) {
        whole.stump = { x: 0, y: -whole.spr.height * 0.1, a: away + Math.PI };
        if (o.stuck && o.stuck.length) whole = this.withJavelins(whole, o.stuck);       // the javelins in it go down with it
        const g = this.gib(e, whole, ax, ay, Math.cos(away) * kv * (big ? 0.25 : 0.9), Math.sin(away) * kv * (big ? 0.2 : 0.7), big ? 0 : 70,
          { foot: true, topple: sideOf(away) * Math.PI / 2, bleed: big ? 2.6 : 1.6, mass: big ? 6 : 2, r: big ? 12 : 6 });
        g.toppleDelay = big ? 0.55 : 0.0; Blood.arterial(0, 0, 0, 0, big ? 4 : 2.4, { host: g, power: (big ? 1.2 : 0.9) * size, lift: big ? 1.2 : 0.8 });
        if (big) Blood.arterial(0, 0, 0, 0, 3, { host: g, power: 0.8 * size, lift: 0.6 });
      }
      if (big) { for (let k = 0; k < 8 * size; k++) this.chunk(e.x, e.y, zMid, rr(0, TAU), rr(50, 170)); Blood.splat(e.x, e.y, 7 * size); }
      Blood.spray(e.x, e.y, zMid, away, 0.3, 40 * size, 260);
      Blood.spray(e.x, e.y, zMid, away + Math.PI, 0.6, 12 * size, 90);
    }
    // the kill burst
    Blood.spray(e.x, e.y, zMid, sp, 0.6, 60 * size, 250);
    Blood.spray(e.x, e.y, zMid, rr(0, TAU), Math.PI, 26 * size, 120);
    Blood.mistPuff(e.x, e.y, zMid, sp, 10 * size, 70);
    Blood.splat(e.x, e.y, 4.5 * size); Blood.splat(e.x + rr(-3, 3), e.y + rr(-2, 2), 2.5 * size);
    for (let k = 0; k < 4 * size; k++) this.chunk(e.x, e.y, zMid, sp + rr(-1.2, 1.2), rr(40, 170), { bleed: 0.7 });
    Light.flash(e.x, e.y - zMid, 46, '200,90,70', 0.14);
    Audio2.play('gore'); Audio2.play('die');
    return style;
  },
};
