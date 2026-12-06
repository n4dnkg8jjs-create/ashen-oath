// FEEL — corrupt: deep down the rooms rot. Black growth on the walls, and tentacles in it that come out and whip.
//   room.theme.rot 1  a few veined patches of black growth on the wall faces and along the foot of the walls, pustules
//                  2  thick ropes of it over the faces with dark membranes slung between (the ropes pump: a swelling runs down
//                     each, slowly), a band along the lip of the wall, growth creeping along every wall's foot
//                  3  the room half swallowed: the far wall gone under it, lobes of it across the floor from every wall and
//                     corner, eyes open in it that follow the knight, round toothed mouths that work and drool
//   Everything static is painted once into the floor's baked layers (Gen.hooks.paint; for a hand-made room, Corrupt.dress paints
//   straight into the arena), from a layout drawn from the floor's seed. What lives (the pumping ropes, eyes, mouths, the
//   tentacles) is one RotRoom per room in Game.hazards (Gen.hooks.build), drawn on the ground layer, and the tentacles.
// Wall tentacles (WallWhip, a Tentacle from blob.js): dormant, a bulge in the growth. When the knight comes near it swells and
//   tears, and the tentacle slides out and rears like a snake, swaying, its mouth puckered shut. To strike it pulls back over its
//   root with the mouth wide (a ring of hooked teeth round a sucker, turned to him: the tell) while a mark comes up on the floor,
//   then cracks: a wave runs down it from the root, the tip snaps out past the mark with a crack and springs back, and it lies
//   spent. If it caught him, the mouth latches on and it drags him toward the wall. Hit, it flinches back into the wall; cut, the
//   stump pumps and pulls in, and the bulge grows another. Reach and number go up with the rot.
'use strict';

// ------------------------------------------------------------------ colours
const ROTC = {
  ink: [6, 5, 9],
  mass: [[9, 7, 13], [18, 14, 25], [30, 24, 41], [52, 43, 67], [118, 104, 150]],      // shade, body, light, rim, wet glint
  vein: [24, 16, 32], veinHot: [64, 22, 46],
  pus: [[22, 16, 30], [44, 34, 58], [86, 70, 110], [176, 162, 206]],
  film: [14, 10, 20], filmHi: [58, 46, 76],
  raw: [[44, 6, 12], [92, 16, 22], [134, 30, 30]],
};
const WHIPPAL = { ink: hexOf(ROTC.ink), shade: '#0f0b16', mid: '#211a2e', lit: '#4a3d62', dot: '#7a6a98' };
const ROPEPAL = { ink: hexOf(ROTC.ink), shade: '#0d0a13', mid: '#191424', lit: '#372e49', dot: '#6c5e86' };
const WHIPFLASH = { ink: hexOf(ROTC.ink), shade: '#fff8f0', mid: '#fff8f0', lit: '#fff8f0', dot: '#fff8f0' };
const WHIPDECO = { gap: 4, off: 0.32 };
const WHIPGHOST = { ink: '#1a0e26', shade: '#2a1a3c', mid: '#3a2850', lit: '#56407a', dot: '#56407a' };

// ------------------------------------------------------------------ the mouth: a ring of hooked teeth round a sucker
// R: its radius; open 0..1 (0: puckered shut); ai: the way it faces in 16ths of a turn; sq: how far it is turned from us (0 face
// on, 1, 2 edge-ish: squashed along that way). Lips in the black hide lit from the upper left, a gum ring, teeth pointing in,
// the sucker's ridged throat. Cached.
const MOUTHS = {};
function mouthCanvas(R, open, ai, sq, flash) {
  open = Math.round(open * 4) / 4; const key = [R, open, ai, sq, flash ? 1 : 0].join(); if (MOUTHS[key]) return MOUTHS[key];
  const S = Math.ceil(R) * 2 + 5, c0 = (S - 1) / 2, cv = makeCanvas(S, S), c = cv.getContext('2d'), a0 = ai * TAU / 16, ca = Math.cos(a0), sa = Math.sin(a0), f = [1, 0.72, 0.52][sq];
  const ri = R * (0.14 + 0.68 * open), nT = R >= 5.5 ? 9 : R >= 4.5 ? 8 : 7, tl = ri * 0.48, P = (x, y, col) => { c.fillStyle = typeof col === 'string' ? col : hexOf(col); c.fillRect(x, y, 1, 1); };
  const hide = BLOBC.skin, gum = BLOBC.gum, F = BLOBC.flash;
  const inside = (x, y) => { const dx = x - c0, dy = y - c0, u = (dx * ca + dy * sa) / f, v = -dx * sa + dy * ca; return Math.hypot(u, v) <= R; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - c0, dy = y - c0, u = (dx * ca + dy * sa) / f, v = -dx * sa + dy * ca, r = Math.hypot(u, v), th = Math.atan2(v, u);
    if (r > R) { if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1)) P(x, y, ROTC.ink); continue; }
    if (flash) { P(x, y, F); continue; }
    // a tooth: a thin spike from the gum toward the middle
    const per = TAU / nT, k = Math.round((th + Math.PI + 0.3) / per), dth = Math.abs(angDiff(th + Math.PI + 0.3, k * per)), hw = 0.62 * clamp((r - (ri - tl)) / tl, 0, 1);
    if (open > 0.1 && r <= ri + 0.7 && r >= ri - tl - 0.2 && dth * Math.max(r, 0.8) < hw + 0.12) { P(x, y, (dx + dy > 0.5) ? BLOBC.toothS : BLOBC.tooth); continue; }
    if (r < ri) {                                                                       // the sucker: a ridged red throat
      const q = r / Math.max(0.8, ri); P(x, y, q < 0.3 ? BLOBC.pit : (Math.round(q * 4) % 2 ? [70, 13, 21] : BLOBC.mouth)); continue;
    }
    if (r < ri + 1.2 && open > 0.1) { P(x, y, dy < 0 ? [92, 20, 26] : gum); continue; }
    // the lips: the light catches the upper left of the rim and the lower right of the hole's edge; puckered shut they crease
    const lo = (-dx * 0.55 - dy * 0.7) / R, edge = r > R - 1.1, inner = r < ri + 2.2;
    let t = lo > 0.42 ? 3 : lo > 0.02 ? 2 : lo > -0.5 ? 1 : 0;
    if (inner) t = lo < -0.2 ? 2 : 0;
    if (edge && t < 3 && lo > 0.25) t = 3;
    if (open <= 0.1 && r < R * 0.8 && r > 0.6 && Math.abs(angDiff(th, Math.round(th / (TAU / 6)) * TAU / 6)) * r < 0.5) t = 0;     // creases running into the pucker
    P(x, y, t === 3 ? hide[3] : hide[t]);
  }
  if (!flash && open <= 0.1) { P(Math.round(c0), Math.round(c0), BLOBC.pit); }
  if (!flash && R >= 4) { const gx = Math.round(c0 - R * 0.5), gy = Math.round(c0 - R * 0.62); if (inside(gx, gy)) P(gx, gy, hide[4]); }
  cv.c0 = c0;
  return (MOUTHS[key] = cv);
}

// ------------------------------------------------------------------ a window onto the baked layers
// Reads what is already there (floor, faces, tops) and what each pixel is (0 floor, 1 face, 2 top or rock, 3 a pit); collects
// what is painted; commits it. With L (Gen.hooks.paint, inside paintDungeon), floor and face pixels go into L.face, an overlay
// laid over the walls, and top pixels into L.top. Without (a room of an arena already built), straight into the arena's floor
// picture, and the tops into its top layer too.
class RotPaint {
  constructor(A, x0, y0, x1, y1) {
    this.A = A; this.x0 = Math.max(0, x0 | 0); this.y0 = Math.max(0, y0 | 0); this.w = Math.min(A.w, x1 | 0) - this.x0; this.h = Math.min(A.h, y1 | 0) - this.y0;
    const w = this.w, h = this.h, n = w * h, get = cv => cv.getContext('2d').getImageData(this.x0, this.y0, w, h).data;
    const cl = get(A.cliffC), tp = get(A.topC), fl = get(A.floorC);
    this.k = new Uint8Array(n); this.base = new Uint8ClampedArray(n * 3); this.out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 4, X = this.x0 + i % w, Y = this.y0 + ((i / w) | 0);
      const k = tp[o + 3] > 128 ? 2 : cl[o + 3] > 128 ? 1 : A.pitM && A.pitM[Y * A.w + X] ? 3 : 0; this.k[i] = k;
      const s = k === 2 ? tp : k === 1 ? cl : fl; this.base[i * 3] = s[o]; this.base[i * 3 + 1] = s[o + 1]; this.base[i * 3 + 2] = s[o + 2];
    }
    // distance (in px, up to 15) from each solid pixel to open ground: growth only takes the near edge of a wall top
    const D = this.dist = new Uint8Array(n);
    for (let i = 0; i < n; i++) D[i] = this.k[i] === 2 ? 15 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!D[i]) continue; let d = D[i]; if (x > 0) d = Math.min(d, D[i - 1] + 1); if (y > 0) d = Math.min(d, D[i - w] + 1); D[i] = d; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!D[i]) continue; let d = D[i]; if (x < w - 1) d = Math.min(d, D[i + 1] + 1); if (y < h - 1) d = Math.min(d, D[i + w] + 1); D[i] = d; }
  }
  idx(x, y) { x = Math.round(x) - this.x0; y = Math.round(y) - this.y0; return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : y * this.w + x; }
  kind(x, y) { const i = this.idx(x, y); return i < 0 ? -1 : this.k[i]; }
  // what the pixel shows now (painted, or as it was)
  col(i) { const o = this.out; return o[i * 4 + 3] ? [o[i * 4], o[i * 4 + 1], o[i * 4 + 2]] : [this.base[i * 3], this.base[i * 3 + 1], this.base[i * 3 + 2]]; }
  // blend pixel i toward c by a (1: set). Never into a pit, nor deep into the rock
  put(i, c, a = 1) {
    if (i < 0 || this.k[i] === 3 || (this.k[i] === 2 && this.dist[i] > 12)) return;
    const b = this.col(i), o = i * 4; this.out[o] = b[0] + (c[0] - b[0]) * a; this.out[o + 1] = b[1] + (c[1] - b[1]) * a; this.out[o + 2] = b[2] + (c[2] - b[2]) * a; this.out[o + 3] = 255;
  }
  commit(L) {
    const A = this.A, w = this.w, h = this.h, n = w * h, ov = makeCanvas(w, h), oc = ov.getContext('2d'), im = oc.createImageData(w, h), d = im.data, O = this.out;
    for (let i = 0; i < n; i++) if (O[i * 4 + 3] && this.k[i] !== 2) { d[i * 4] = O[i * 4]; d[i * 4 + 1] = O[i * 4 + 1]; d[i * 4 + 2] = O[i * 4 + 2]; d[i * 4 + 3] = 255; }
    oc.putImageData(im, 0, 0);
    const tops = [A.topC.getContext('2d')]; if (!L) tops.push(A.floorC.getContext('2d'));
    for (const t of tops) {                                                    // (read again just before writing: others paint here too)
      const ti = t.getImageData(this.x0, this.y0, w, h), td = ti.data;
      for (let i = 0; i < n; i++) if (O[i * 4 + 3] && this.k[i] === 2) { td[i * 4] = O[i * 4]; td[i * 4 + 1] = O[i * 4 + 1]; td[i * 4 + 2] = O[i * 4 + 2]; }
      t.putImageData(ti, this.x0, this.y0);
    }
    (L ? L.face : A.floorC.getContext('2d')).drawImage(ov, this.x0, this.y0);
  }
}

// ------------------------------------------------------------------ the layout of a room's rot (drawn from the seed)
const Corrupt = {
  sfx(name, p = 1) {
    if (!Audio2.ready) return;
    const v = x => x * (0.9 + Math.random() * 0.2);
    if (name === 'retch') { for (let i = 0; i < 3; i++) Audio2.noiseBurst({ dur: 0.12 + i * 0.05, f0: v(260), f1: 120, q: 3, type: 'lowpass', vol: 0.22, a: 0.02, delay: i * 0.24, verb: 0.15, rate: 0.5 }); }
    else if (name === 'spit') { Audio2.noiseBurst({ dur: 0.22, f0: v(700), f1: 180, q: 1.5, vol: 0.35, a: 0.005, verb: 0.15, rate: 0.6 }); Audio2.tone({ dur: 0.12, f0: 140, f1: 60, type: 'sine', vol: 0.3, verb: 0.1 }); }
    else if (name === 'crack') {                                               // the whip: a dry split of a sound, very short, then its echo
      Audio2.noiseBurst({ dur: 0.035, f0: v(5200), f1: 2400, q: 0.7, vol: 0.55 * p, a: 0.001, verb: 0.35 });
      Audio2.tone({ dur: 0.04, f0: 1800, f1: 400, type: 'square', vol: 0.06 * p, verb: 0.2 });
      Audio2.noiseBurst({ dur: 0.08, f0: 900, f1: 300, q: 1.2, vol: 0.18 * p, a: 0.002, delay: 0.01, verb: 0.3 });
    } else if (name === 'squelch') { Audio2.noiseBurst({ dur: 0.18, f0: v(420), f1: 160, q: 4, type: 'lowpass', vol: 0.3 * p, a: 0.01, verb: 0.12, rate: 0.5 }); Audio2.play('splat', 0.6); }
    else if (name === 'latch') { Audio2.play('rake', 1.6); Audio2.noiseBurst({ dur: 0.12, f0: 600, f1: 220, q: 3, vol: 0.3, a: 0.003, verb: 0.1, rate: 0.5 }); }
  },
  // the room's faces, wall feet and corners, found from the baked layers
  survey(P, R) {
    const fc = [], feet = [];
    for (let x = R.x0; x < R.x1; x++) {                                       // faces: columns of face, each with its top and foot
      let y = R.y0 - 6;
      while (y < R.y1) {
        if (P.kind(x, y) === 1 && P.kind(x, y - 1) === 2) { const t = y; while (P.kind(x, y) === 1) y++; fc.push({ x, top: t, foot: y }); }
        y++;
      }
    }
    for (let y = R.y0; y < R.y1; y++) for (let x = R.x0; x < R.x1; x++) {     // the foot of every wall: open floor against rock or a face
      if (P.kind(x, y) !== 0) continue;
      const l = P.kind(x - 1, y), r = P.kind(x + 1, y), u = P.kind(x, y - 1), d = P.kind(x, y + 1);
      if (l === 2 || r === 2 || d === 2 || u === 1 || u === 2) feet.push({ x, y, side: u === 1 || u === 2 ? 'n' : d === 2 ? 's' : l === 2 ? 'w' : 'e' });
    }
    return { fc, feet };
  },
  layout(A, R, rng) {
    const rot = (R.theme && R.theme.rot) || 0, P = new RotPaint(A, R.x0 - 20, R.y0 - 28, R.x1 + 20, R.y1 + 20), S = this.survey(P, R), L = { rot, P, blobs: [], pus: [], ropes: [], films: [], roots: [], eyes: [], mouths: [] };
    const doors = (R.doors || []).map(d => ({ x: d.x + (d.dir === 'N' || d.dir === 'S' || d.dir === 'n' || d.dir === 's' ? 0 : 0), y: d.y }));
    const nearDoor = (x, y, m) => doors.some(d => Math.hypot(d.x - x, d.y - y) < m);
    const blob = (x, y, rx, ry, zc = 0) => L.blobs.push([x, y, rx, ry, zc]);
    const byX = {}; for (const f of S.fc) (byX[f.x] = byX[f.x] || []).push(f);
    // stretches of face with one top (the far wall, and the south faces of pillars)
    const runs = []; let cur = null;
    for (const f of S.fc.slice().sort((a, b) => a.top - b.top || a.x - b.x)) { if (cur && f.x === cur.x1 && Math.abs(f.top - cur.top) <= 2) { cur.x1 = f.x + 1; cur.cols.push(f); } else { cur = { x0: f.x, x1: f.x + 1, top: f.top, foot: f.foot, cols: [f] }; runs.push(cur); } }
    const far = runs.filter(r => r.x1 - r.x0 >= 24), footAt = (r, x) => r.cols[clamp(Math.round(x) - r.x0, 0, r.cols.length - 1)].foot;
    const feet = S.feet, pick = a => a[Math.floor(rng() * a.length)], into = f => f.side === 'w' ? [1, 0] : f.side === 'e' ? [-1, 0] : f.side === 's' ? [0, -1] : [0, 1];
    const pustules = (x, y, n, sp, rmax) => { for (let k = 0; k < n; k++) L.pus.push([x + (rng() - 0.5) * sp * 2, y + (rng() - 0.5) * sp * 1.4, rng() < 0.25 ? Math.min(3, rmax) : rng() < 0.6 ? 2 : 1]); };
    const bumps = (x, y, n, sp, z) => { for (let k = 0; k < n; k++) blob(x + (rng() - 0.5) * sp * 2, y + (rng() - 0.5) * sp, 1.6 + rng() * 2.2, 1.5 + rng() * 2, z + rng()); };
    // a patch at the foot of a face: a heap where wall meets floor, runs of it climbing the stone, a lip of it on the floor
    const facePatch = (r, x, s) => {
      const foot = footAt(r, x), H = foot - r.top;
      blob(x, foot - 4 * s, 8 * s, 6.5 * s, 0); blob(x - 7 * s, foot - 2, 5 * s, 4 * s, 0.3); blob(x + 6 * s, foot - 1, 5.5 * s, 4.5 * s, 0.2);
      for (let j = 0, n = 1 + Math.floor(rng() * 2); j < n; j++) { const cx = x + (rng() - 0.5) * 14 * s, up = H * (0.25 + rng() * 0.45), sl = (rng() - 0.5) * 1.1, ph = rng() * 6; for (let y = foot - 8; y > foot - up; y -= 2) blob(cx + (foot - y) * sl + Math.sin(y * 0.25 + ph) * 1.5, y, Math.max(1.6, (2.6 + rng() * 1.4) * s * (1 - (foot - y) / (up * 1.6))), 3.2, 0.6); }
      blob(x + (rng() - 0.5) * 8, foot + 2, 6 * s, 3 * s, 0.1);
      bumps(x, foot - 5 * s, 2 + Math.floor(rng() * 2), 7 * s, 1.2); pustules(x, foot - 6 * s, 2 + Math.floor(rng() * 3), 11 * s, 2);
    };
    // a patch on a side or near wall: over the lip of its top and out onto the floor
    const footPatch = (f, s) => {
      const [ix, iy] = into(f), ax = Math.abs(iy) ? 1 : 0, ay = Math.abs(ix) ? 1 : 0;
      blob(f.x - ix * 2, f.y - iy * 2, (ax ? 8 : 5.5) * s, (ay ? 8 : 4.5) * s, 0);
      for (let j = 0; j < 3; j++) { const o = (rng() - 0.5) * 18 * s; blob(f.x + ix * (2 + rng() * 4) * s + ax * o, f.y + iy * (2 + rng() * 3) * s + ay * o, (3 + rng() * 3) * s, (2.6 + rng() * 2.4) * s, 0.4); }
      bumps(f.x + ix * 2, f.y + iy * 2, 3, 6 * s, 1.2); pustules(f.x + ix * 3, f.y + iy * 3, 2 + Math.floor(rng() * 3), 8 * s, 2);
    };
    if (rot <= 0) return L;
    if (rot === 1) {
      const n = 3 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        if (far.length && (k < 2 || rng() < 0.4)) { const r = pick(far), x = r.x0 + 10 + rng() * (r.x1 - r.x0 - 20); if (!nearDoor(x, footAt(r, x), 40)) facePatch(r, x, 0.8 + rng() * 0.5); }
        else if (feet.length) { const f = pick(feet.filter(f => f.side !== 'n')); if (f && !nearDoor(f.x, f.y, 40)) footPatch(f, 0.8 + rng() * 0.5); }
      }
    } else {
      for (const r of far) {
        // a band of it along the foot of every face, heaped here and there; along the lip, with drips hanging from it
        for (let x = r.x0 - 3; x < r.x1 + 3; x += 4 + rng() * 3) {
          if (nearDoor(x, footAt(r, x), 30)) continue;
          const foot = footAt(r, x), big = rng() < 0.18;
          blob(x, foot - 2 - rng() * 2, big ? 7 + rng() * 3 : 3.5 + rng() * 2.5, big ? 6 + rng() * 2 : 3 + rng() * 2, big ? 0.3 : 0);
          if (rng() < 0.55) blob(x, r.top + 1.5, 3 + rng() * 2.5, 2.2 + rng() * 1.2, 0.2);
          if (rng() < 0.16) { const len = 5 + rng() * 10; blob(x, r.top + 2 + len / 2, 1.4 + rng() * 0.7, len / 2 + 1, 0.5); blob(x, r.top + 2 + len, 1.8, 1.8, 0.7); }
        }
        if (rng() < 0.7 && r.x1 - r.x0 > 60) facePatch(r, r.x0 + 12 + rng() * (r.x1 - r.x0 - 24), 1 + rng() * 0.4);
        // ropes from the lip to the foot, and the film slung between them
        let last = null;
        for (let x = r.x0 + 6 + rng() * 10; x < r.x1 - 6; x += 12 + rng() * 22) {
          if (nearDoor(x, r.foot, 30)) { last = null; continue; }
          const H = r.foot - r.top, x2 = x + (rng() - 0.5) * 26, sag = (rng() - 0.5) * 14, d = rot >= 3 ? 4 + rng() * 2 : 3 + rng() * 2;
          const rope = { a: [x, r.top + 2], b: [clamp(x2, r.x0 + 2, r.x1 - 2), footAt(r, x2) - 2 + rng() * 4], c: [x + sag + (x2 - x) * 0.5, r.top + H * (0.45 + rng() * 0.2)], d, ph: rng() };
          L.ropes.push(rope);
          if (last && rope.a[0] - last.a[0] < 46 && rng() < (rot >= 3 ? 0.8 : 0.6)) L.films.push([last, rope, rng()]);
          last = rope;
        }
      }
      // creeping along the foot of every other wall: a seam of it, thickening into heaps
      const ph1 = rng() * 9, ph2 = rng() * 9;
      for (const f of feet) {
        const along = f.side === 's' ? f.x : f.y; if (f.side === 'n' || nearDoor(f.x, f.y, 30) || along % 3) continue;
        const th = Math.sin(along * 0.045 + ph1 + (f.side === 'e' ? 3 : 0)) + 0.7 * Math.sin(along * 0.13 + ph2) + (rot >= 3 ? 0.5 : 0);       // thick in places, gone in others
        if (th < 0.15) continue;
        const [ix, iy] = into(f), r = 1.6 + th * 2.6;
        blob(f.x - ix * 2, f.y - iy * 2, iy ? r * 1.5 : r, ix ? r * 1.5 : r * 0.9, th > 1.1 ? 0.3 : 0);
        if (th > 1.2 && rng() < 0.25) { bumps(f.x + ix * 2, f.y + iy * 2, 2, 4, 1.2); pustules(f.x + ix * 2, f.y + iy * 2, 1, 4, 2); }
      }
      for (const C of R.corners || []) if (!nearDoor(C.x, C.y, 40)) { const s = rot >= 3 ? 1.8 : 1.1; blob(C.x - C.sx * 3, C.y - C.sy * 3, 11 * s, 8 * s, 0); for (let j = 0; j < 4; j++) blob(C.x + C.sx * rng() * 18 * s, C.y + C.sy * rng() * 12 * s, (4 + rng() * 4) * s, (3 + rng() * 3) * s, 0.4); bumps(C.x + C.sx * 4, C.y + C.sy * 3, 4, 10 * s, 1.4); }
      const np = rot >= 3 ? 40 : 20; for (let k = 0; k < np; k++) { const b = pick(L.blobs); if (b) pustules(b[0], b[1], 1, b[2] * 1.1, rot >= 3 ? 3 : 2); }
    }
    if (rot >= 3) {
      // the far faces gone under it, and tongues of it out across the floor from every wall
      for (const r of far) for (let x = r.x0 - 2; x < r.x1 + 2; x += 7 + rng() * 5) {
        if (nearDoor(x, footAt(r, x), 30)) continue;
        const foot = footAt(r, x);
        for (let y = r.top + 5; y < foot - 2; y += 9 + rng() * 6) { const R_ = 6 + rng() * 5; blob(x + (rng() - 0.5) * 5, y, R_, R_ * (0.8 + rng() * 0.3), rng() * 0.8); if (rng() < 0.4) bumps(x, y, 1, 6, 1.4); }
        if (rng() < 0.4) { const len = 10 + rng() * 26, wob = rng() * 6; for (let j = 0; j < len; j += 2.5) blob(x + Math.sin(j * 0.2 + wob) * 2.5, foot + j, Math.max(2.5, 7 - j * 0.16), Math.max(2.6, 4.5 - j * 0.06), 0.1); }
      }
      for (let k = 0; k < 10; k++) {
        const f = pick(feet); if (!f || nearDoor(f.x, f.y, 44)) continue;
        const [ix, iy] = into(f), len = 14 + rng() * 26, wob = rng() * 6, base = 8 + rng() * 4;
        for (let j = 0; j < len; j += 2.5) { const w = Math.max(2.4, base * (1 - j / (len * 1.15))), o = Math.sin(j * 0.1 + wob) * 2; blob(f.x + ix * j + (iy ? o : 0), f.y + iy * j * 0.8 + (ix ? o : 0), w * 1.1, w * 0.72, 0.1); }
        bumps(f.x + ix * len * 0.4, f.y + iy * len * 0.3, 3, 8, 1.3);
      }
      // eyes and mouths in it: on the far faces, and out in the tongues
      for (const r of far) {
        const n = Math.max(1, Math.round((r.x1 - r.x0) / 64));
        for (let k = 0; k < n; k++) { const x = r.x0 + (k + 0.3 + rng() * 0.4) * (r.x1 - r.x0) / n, foot = footAt(r, x); if (nearDoor(x, foot, 40)) continue; const ey = r.top + (foot - r.top) * (0.3 + rng() * 0.3); if (rng() < 0.62) L.eyes.push({ x, y: ey, R: rng() < 0.4 ? 6.5 : 5 + rng() }); else L.mouths.push({ x, y: ey, R: 4.5 + rng() * 1.5, sq: 0, foot }); }
      }
      for (let k = 0; k < 6; k++) { const b = L.blobs[Math.floor(rng() * L.blobs.length)]; if (!b || P.kind(b[0], b[1]) !== 0 || b[2] < 5.5 || L.eyes.concat(L.mouths).some(e => Math.hypot(e.x - b[0], e.y - b[1]) < 30)) continue; if (rng() < 0.55) L.eyes.push({ x: b[0], y: b[1] - 1, R: 4.5 + rng() * 1.5, flat: true }); else L.mouths.push({ x: b[0], y: b[1], R: 4 + rng(), sq: 1 }); }
    }
    // where the tentacles root: in the foot of the far wall, or a side wall's foot; none near a door; spread apart
    let want = rot === 1 ? 1 : rot === 2 ? 2 + (rng() < 0.5 ? 1 : 0) : 3 + Math.floor(rng() * 3); const spots = [];
    if (R.kind === 'entry') want = 0; else if (['traps', 'crusher', 'chasm', 'landing', 'key'].includes(R.kind)) want = Math.min(want, rot >= 3 ? 2 : 1);      // (none where he comes in; few where the floor is already deadly)
    for (const r of far) if (Math.abs(r.top - R.y0) < 10 || rot >= 3) for (let x = r.x0 + 14; x < r.x1 - 14; x += 10) spots.push({ x, y: r.cols[Math.min(r.cols.length - 1, x - r.x0)].foot, side: 'n' });
    for (const f of feet) if ((f.side === 'w' || f.side === 'e') && f.y > R.y0 + 70 && f.y % 6 === 0) spots.push({ x: f.x, y: f.y, side: f.side });
    for (let k = 0; k < 40 && L.roots.length < want && spots.length; k++) {
      const s = spots[Math.floor(rng() * spots.length)];
      if (nearDoor(s.x, s.y, 56) || L.roots.some(q => Math.hypot(q.x - s.x, q.y - s.y) < 70)) continue;
      if (s.side !== 'n' && rng() < 0.5 && far.length) continue;                                    // (the far wall first)
      L.roots.push(s);
      blob(s.x, s.y - (s.side === 'n' ? 4 : 0), 8, 6.5, 0.2); blob(s.x + (rng() - 0.5) * 10, s.y + (s.side === 'n' ? 1 : 0), 5, 4, 0.4); bumps(s.x, s.y - 3, 3, 7, 1.3);
    }
    return L;
  },
};

// ------------------------------------------------------------------ painting it
Object.assign(Corrupt, {
  paintRoom(A, R, L, rng) {
    if (R._rotPainted) return; R._rotPainted = true;
    const Y = R._rot || (R._rot = this.layout(A, R, rng)); if (Y.rot <= 0) return;
    const P = Y.P, w = P.w, h = P.h, n = w * h, ok = i => P.k[i] !== 3 && !(P.k[i] === 2 && P.dist[i] > 9);
    // the growth as the monoliths' flesh is drawn: lumps into a depth buffer, the nearest surface keeps its light, a crease where
    // two meet. Big lumps are lit flatter (a broad wet back with a rim), small ones round
    const zb = new Float32Array(n), z2 = new Float32Array(n), lm = new Float32Array(n), Fd = new Float32Array(n);
    for (const [bx, by, rx, ry, zc] of Y.blobs) {
      const x0 = Math.floor(bx - rx), x1 = Math.ceil(bx + rx), y0 = Math.floor(by - ry), y1 = Math.ceil(by + ry), mr = Math.min(rx, ry), k = clamp(4.5 / mr, 0.45, 1), rz = (rx + ry) * 0.3, spec = mr > 4.5 ? 0.97 : 9;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = P.idx(x, y); if (i < 0 || !ok(i)) continue;
        const u = (x - bx) / rx, v = (y - by) / ry, d2 = u * u + v * v; if (d2 >= 1) continue;
        const nz = Math.sqrt(1 - d2), z = 1 + zc * 4 + nz * rz, l0 = -u * 0.5 - v * 0.62 + nz * 0.6; Fd[i] = Math.max(Fd[i], 1 - d2);
        if (z > zb[i]) { z2[i] = zb[i]; zb[i] = z; lm[i] = l0 > spec ? 2 : l0 * k + (1 - k) * 0.62; }
        else if (z > z2[i]) z2[i] = z;
      }
    }
    const M = new Uint8Array(n); for (let i = 0; i < n; i++) if (zb[i] > 0) M[i] = 1;
    // the veins first, crawling out over the stone from the edge of the growth
    const vr = Gen.rng((R.id || 0) + ':veins:' + (R.x0 | 0));
    const edges = []; for (let i = w; i < n - w; i++) if (M[i] && (!M[i - 1] || !M[i + 1] || !M[i - w] || !M[i + w])) edges.push(i);
    const nv = Math.min(edges.length, Math.round(edges.length * (Y.rot === 1 ? 0.06 : 0.05)));
    for (let k = 0; k < nv; k++) {
      let i = edges[Math.floor(vr() * edges.length)], x = P.x0 + i % w, y = P.y0 + ((i / w) | 0);
      let a = Math.atan2(Fd[i - w] - Fd[i + w], Fd[i - 1] - Fd[i + 1]) + (vr() - 0.5) * 0.8, len = 5 + vr() * (Y.rot === 1 ? 14 : 20), br = vr() < 0.5 ? 2 + vr() * 5 : 99;
      const walk = (x, y, a, len, thick) => {
        for (let j = 0; j < len; j++) {
          x += Math.cos(a); y += Math.sin(a); a += (vr() - 0.5) * 0.7;
          const q = P.idx(x, y); if (q < 0 || M[q]) break;
          const f = 1 - j / len; P.put(q, ROTC.vein, 0.35 + 0.5 * f);
          if (thick && j < len * 0.4) { const q2 = P.idx(x + Math.sin(a), y - Math.cos(a)); if (q2 >= 0 && !M[q2]) P.put(q2, ROTC.vein, 0.5 * f); }
          if (j === Math.round(br)) walk(x, y, a + (vr() < 0.5 ? 0.9 : -0.9), len * 0.5, false);
        }
      };
      walk(x, y, a, len, Y.rot >= 2);
    }
    // the stone round the growth: a shadow under it to the lower right, a damp stain a little way out
    const near = new Uint8Array(n);
    for (let i = w * 3; i < n - w * 3; i++) {
      if (M[i] || !ok(i)) continue;
      if (M[i - w - 1] || M[i - 2 * w - 1] || M[i - w - 2] || M[i - w]) P.put(i, ROTC.ink, 0.45);
      else for (let q = -3; q <= 3 && !near[i]; q++) if (M[i + q] || M[i + q * w]) near[i] = 1;
      if (near[i]) P.put(i, ROTC.vein, 0.2);
    }
    const C = ROTC.mass;
    for (let i = w; i < n - w; i++) {
      if (!M[i]) { if (ok(i) && (M[i - 1] || M[i + 1] || M[i - w] || M[i + w])) P.put(i, ROTC.ink); continue; }
      const l = lm[i]; let t = l >= 2 ? 4 : l > 0.84 ? 3 : l > 0.5 ? 2 : l > 0.06 ? 1 : 0;
      if (t < 4 && z2[i] > 0 && zb[i] - z2[i] < 1.6) t = Math.max(0, t - 1);
      if (!M[i + w] && t > 1) t = 1;
      P.put(i, C[t]);
    }
    // film slung between neighbouring ropes over the face: a dark skin you half see the stone through, wet along its top
    for (const [ra, rb, ph] of Y.films) {
      const pa = bez(ra, 24), pb = bez(rb, 24);
      for (let j = 2; j < 22; j++) {
        const a = pa[j], b = pb[j], L_ = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
        for (let q = 0; q <= L_; q++) {
          const u = q / Math.max(1, L_), x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * (5 + ph * 6), i = P.idx(x, y);
          if (i < 0 || P.k[i] !== 1 || M[i]) continue;
          const hole = Math.sin(x * 0.7 + ph * 9) * Math.cos(y * 0.5 + ph * 4) > 0.82;
          if (hole) continue;
          P.put(i, j < 4 ? ROTC.filmHi : ROTC.film, j < 4 ? 0.7 : 0.62);
          const i2 = P.idx(x, y + 1); if (i2 >= 0 && P.k[i2] === 1 && !M[i2]) P.put(i2, ROTC.film, 0.55);
        }
      }
    }
    // pustules: small domes on and round it
    const U = ROTC.pus;
    for (const [px, py, r] of Y.pus) {
      for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) {
        const d = Math.hypot(x, y * 1.1), i = P.idx(px + x, py + y); if (i < 0 || !ok(i)) continue;
        if (d > r + 0.6) { if (d < r + 1.4) P.put(i, ROTC.ink); continue; }
        const l = (-x * 0.6 - y * 0.75) / Math.max(1, r);
        P.put(i, r >= 2 && x === -Math.ceil(r / 2) && y === -Math.ceil(r / 2) ? U[3] : l > 0.35 ? U[2] : l > -0.3 ? U[1] : U[0]);
      }
      if (r === 1) { const i = P.idx(px - 1, py - 1); if (i >= 0 && ok(i)) P.put(i, U[2]); }
    }
    P.commit(L);
    Y.P = null;                                                                  // (the window's pixels are not needed again)
  },
});
// a quadratic curve through a rope (a, its bow c, b), as n+1 points
function bez(r, n) { const o = []; for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; o.push([u * u * r.a[0] + 2 * u * t * r.c[0] + t * t * r.b[0], u * u * r.a[1] + 2 * u * t * r.c[1] + t * t * r.b[1]]); } return o; }

// ------------------------------------------------------------------ a wall tentacle
// Rooted in the growth (o: its WallRoot). States: dormant (nothing out: a bulge), stir (the bulge swells and tears), emerge,
// idle (reared like a snake, swaying, mouth shut), rear (the tell: pulled back over its root, mouth wide at him, the mark on the
// floor), crack (the wave runs down it, the tip snaps out past the mark), latch (it has him), recoil, lie (spent: the time to cut
// it), withdraw (hurt: back into the wall), stump, retract, gone.
class WallWhip extends Tentacle {
  constructor(o, cfg) {
    super(o, { X: 0, Y: 0, gy: 1, out: o.out }, cfg);
    this.state = 'dormant'; this.ext = 0.04; this.mo = 0; this.cd = 0; this.R = cfg.mouth; this.reach = cfg.reach; this.dmg = cfg.dmg; this.trail = []; this.awayT = 0; this.twT = bv(0.5, 2);
    this.pal = WHIPPAL; this.deco = WHIPDECO; this.side = o.side === 'e' ? -1 : 1;
    this.tipDraw = (c, ST, x, y) => { const N = ST.nodes, a = Math.atan2(N[N.length - 1].y - N[N.length - 2].y, N[N.length - 1].x - N[N.length - 2].x); this.drawMouth(c, x, y, ST.t < 1.5 ? 0.5 : 0.25, a, 2, false); };
    this.dia = f => f > 0.9 ? Math.round(lerp(cfg.d1, cfg.d1 + 2, (f - 0.9) / 0.1)) : Math.max(2, Math.round(lerp(cfg.d0, cfg.d1, Math.pow(clamp(f / 0.9, 0, 1), 0.8))));
  }
  anchor() { const o = this.o; return { x: o.ax, y: o.ay, z: o.az }; }
  get busy() { return this.state === 'rear' || this.state === 'crack' || this.state === 'latch'; }
  hittable() { return this.ext > 0.6 && !['dormant', 'stir', 'stump', 'retract', 'withdraw'].includes(this.state); }
  exposed() { return this.state === 'lie' || this.state === 'latch' || this.state === 'recoil'; }
  // the strike: at where he will be, a little short of its reach; the mark goes down now
  strike(G) {
    const P = G.player, A = this.anchor(), tx = P.x + P.vx * 0.28, ty = P.y + P.vy * 0.28, dx = tx - A.x, dy = (ty - A.y) / YK, D = Math.hypot(dx, dy) || 1, R = Math.min(D, this.groundReach(A) - 16);
    this.tx = A.x + dx / D * R; this.ty = A.y + dy / D * R * YK; this.ox = A.x + dx / D * (R + 16); this.oy = A.y + dy / D * (R + 16) * YK;
    this.sdir = Math.atan2(dy, dx); this.strikeD = R + 16;
    const lat = angDiff(this.o.out, this.sdir); this.sd = Math.abs(lat) > 0.25 ? -Math.sign(lat) : (rnd() < 0.5 ? 1 : -1);      // cocked to the far side, so it comes across
    this.state = 'rear'; this.t = 0; this.rearT = this.cfg.rear; this.hitDone = false; this.cracked = false; this.landed = false; this.trail = [];
    Audio2.play('growl', 1.5 + rr(0, 0.3)); Corrupt.sfx('squelch', 0.6);
  }
  // poses in the whip's own frame: d out along the way it faces, w to the side, z up
  pose(i, s, A, q) {
    const T = this.clock, L = this.len * this.ext, ph = this.ph, H = 15 + this.cfg.rot * 3, N = this.nodes, sd = this.sd || 1;
    const put = (d, w, z, dir = this.dir) => { const c = Math.cos(dir), sn = Math.sin(dir); q.x = A.x + c * d - sn * w; q.y = A.y + (sn * d + c * w) * YK; q.z = Math.max(0, z); };
    // cocked: it swings out to one side and back over its root, the head high and turned on him
    const cocked = (s, tt) => { const k = Math.min(1, tt / 0.2 + 0.2); return [L * (0.2 * Math.sin(Math.PI * s) - 0.14 * s) * k, sd * L * (0.26 * s + 0.2 * Math.sin(Math.PI * s)) * k + Math.sin(T * 43 + i * 1.3) * 0.9 * s, A.z + (H + 12) * Math.pow(s, 0.7) * k]; };
    switch (this.pk) {
      case 'rise': {                                                           // reared like a snake, an S to the side, swaying
        const d = L * 0.46 * s * (1 + 0.05 * Math.sin(T * 1.1 + ph)), z = A.z * (1 - s) + H * Math.sin(Math.min(1, s / 0.72) * Math.PI / 2) - 6 * Math.max(0, (s - 0.72) / 0.28) + 2 * s * Math.sin(T * 1.3 + ph);
        const w = L * 0.12 * Math.sin(Math.PI * 1.6 * s + ph) * s + Math.sin(T * 1.8 + ph - s * 3.6) * (1.5 + 8 * s);
        put(d, w, z); return;
      }
      case 'rear': { const [d, w, z] = cocked(s, this.t); put(d, w, z); return; }
      case 'crack': {
        // the wave: behind the front the length is thrown out low along the line to the mark, in a loop to the side that rolls out
        // along it as the front runs on; ahead of the front it is still cocked, dragged round after it, the tip last and fastest
        const u = this.front, D = this.strikeD, dir = this.sdir;
        if (s <= u) { const r = s / Math.max(u, 0.01), loop = sd * L * 0.34 * Math.max(0, 1 - u * 0.85) * Math.sin(Math.PI * r) * r; put(D * s, loop, A.z * Math.pow(1 - s, 2) + 2 + 6 * Math.sin(Math.PI * s) * (1 - u * 0.7), dir); }
        else { const [d, w, z] = cocked(s, 1); put(d, w, z); const p = N[i], m = 0.16; q.x = p.x + (q.x - p.x) * m; q.y = p.y + (q.y - p.y) * m; q.z = p.z + (q.z - p.z) * m; }
        return;
      }
      case 'recoil': { const k = s * 0.92, D = this.strikeD - 18; put(D * k + 0, -sd * 6 * Math.sin(Math.PI * s), A.z * Math.pow(1 - s, 2) + 2 + 3 * Math.sin(Math.PI * s), this.sdir); return; }
      case 'latch': { const P = Game.player, k = s; q.x = A.x + (P.x - A.x) * k; q.y = A.y + (P.y + 1 - A.y) * k; q.z = A.z * (1 - k) + 11 * k + 3 * Math.sin(Math.PI * k); return; }
    }
    super.pose(i, s, A, q);
  }
  update(dt, G) {
    if (this.gone) return;
    this.t += dt; this.clock += dt; this.flashT -= dt; this.cd -= dt;
    const P = G.player, A = this.anchor(), rm = this.o.room, dP = Math.hypot(P.x - A.x, (P.y - A.y) / YK), inRoom = P.alive && rm.holds(P.x, P.y), near = inRoom && dP < this.reach + 46;
    let k = 6, grav = 240, fr = 0.86, mo = 0; this.pk = 'rise';
    const track = (rate) => { const want = this.o.out + clamp(angDiff(this.o.out, Math.atan2((P.y - A.y) / YK, P.x - A.x)), -1.3, 1.3); this.dir += angDiff(this.dir, want) * Math.min(1, dt * rate); };
    switch (this.state) {
      case 'dormant': this.ext = Math.max(0.04, this.ext - dt * 2); k = 30; if (near && this.o.rest <= 0) { this.state = 'stir'; this.t = 0; Corrupt.sfx('squelch', 0.8); } break;
      case 'stir': k = 30; if (this.t > 0.6) { this.state = 'emerge'; this.t = 0; this.dir = this.o.out; this.burst(G, A); } break;
      case 'emerge': this.ext = Math.min(1, this.ext + dt / 0.42); k = 10; track(4); mo = 0.1; if (this.ext >= 1) { this.state = 'idle'; this.t = 0; this.cd = rr(0.5, 1.1); } break;
      case 'idle': case 'flinch':
        track(3); this.kk = approach(this.kk, 6, dt * 5); k = this.kk;
        this.twT -= dt; if (this.twT <= 0) { this.twT = bv(0.6, 2.4); this.tw = 0.22; } this.tw = Math.max(0, (this.tw || 0) - dt); mo = this.tw > 0 ? 0.3 : 0.04;
        this.awayT = near ? 0 : this.awayT + dt;
        if (this.awayT > 2.5) { this.state = 'withdraw'; this.t = 0; break; }
        if (inRoom && dP < this.groundReach(A) - 8 && this.cd <= 0 && rm.canStrike(this)) { this.strike(G); rm.struck(); }
        break;
      case 'rear': {
        this.pk = 'rear'; k = 12; this.dir += angDiff(this.dir, this.sdir) * Math.min(1, dt * 14);
        mo = Math.min(1, this.t / (this.rearT * 0.45));
        if (this.t >= this.rearT) { this.state = 'crack'; this.t = 0; this.front = 0; Audio2.play('swing', 0.75); }
        break;
      }
      case 'crack': {
        this.pk = 'crack'; k = 42; fr = 0.74; const CT = this.cfg.crack; this.front = Math.pow(clamp(this.t / CT, 0, 1), 0.85) * 1.12; mo = 1;
        const tip = this.nodes[this.n - 1]; this.trail.push([tip.x, tip.y - tip.z]); if (this.trail.length > 6) this.trail.shift();
        if (G.frame % 2 === 0 && this.S.m) { const S0 = this.S, C = { x: S0.x.slice(0, S0.m), y: S0.y.slice(0, S0.m), d: S0.d.slice(0, S0.m), q: S0.q.slice(0, S0.m), m: S0.m }; FX.ghost(c => drawTube(c, C, Math.floor(C.m * 0.35), C.m, WHIPGHOST, 1, WHIPDECO), 0.1); }
        if (!this.cracked && this.front >= 0.98) { this.cracked = true; this.crackFX(G, tip); }
        if (this.front > 0.7 && !this.hitDone) this.hitCheck(G);
        if (this.landed && !this.latched && this.cracked && Math.hypot(tip.x - P.x, (tip.y - P.y) * 1.2) < 16 + P.r) { this.latched = true; P.vx *= 0.2; P.vy *= 0.2; Corrupt.sfx('latch'); }   // the mouth comes round onto him: it bites on
        if (this.t >= CT * 1.1) { this.state = this.latched ? 'latch' : 'recoil'; this.t = 0; }
        break;
      }
      case 'latch': {
        this.pk = 'latch'; k = 26; mo = 0.62; const tip = this.nodes[this.n - 1]; tip.x = tip.px = P.x; tip.y = tip.py = P.y + 1; tip.z = tip.pz = 11;
        // it drags him toward the wall, hard at first
        const dx = A.x - P.x, dy = A.y - P.y, d = Math.hypot(dx, dy) || 1, pull = 95 * (1 - this.t / this.cfg.latch);
        if (d > 22 && P.state !== 'roll') G.arena.move(P, dx / d * pull * dt, dy / d * pull * dt, P.r);
        if (G.frame % 4 === 0) Blood.drop(P.x + rr(-2, 2), P.y, 11, rr(-20, 20), rr(-10, 20), rr(10, 40), 0.3);
        if (this.t > this.cfg.latch || P.state === 'roll' || !P.alive || d > this.len * 1.05) this.release(G);
        break;
      }
      case 'recoil': this.pk = 'recoil'; k = 16; fr = 0.8; mo = 0.35; if (this.t > 0.22) { this.state = 'lie'; this.t = 0; this.lieT = this.cfg.lie; } break;
      case 'lie': k = 0; grav = 700; mo = this.hurtT ? 0.6 : 0.2; if (this.t >= this.lieT) { if (this.hurtT) { this.hurtT = 0; this.state = 'withdraw'; } else { this.state = 'idle'; this.kk = 0.8; this.cd = rr(1.2, 2.2); } this.t = 0; } break;
      case 'withdraw': this.ext -= dt / 0.5; k = 9; mo = 0; if (this.ext <= 0.05) { this.ext = 0.04; this.state = 'dormant'; this.t = 0; this.o.rest = rr(1.6, 3); this.hp = this.cfg.hp; } break;
      case 'stump': this.pk = 'thrash'; k = 9; this.spurt(dt, 1 - this.t / 1.5); if (this.t > 0.95) { this.state = 'retract'; this.t = 0; } break;
      case 'retract': this.ext -= dt / 0.4; k = 9; this.spurt(dt, 0.4); if (this.ext <= 0.06) { this.gone = true; this.state = 'gone'; this.end.dead = true; this.o.onGone(G, this); return; } break;
    }
    if (this.state !== 'crack' && this.trail.length) this.trail.shift();
    this.mo += (mo - this.mo) * Math.min(1, dt * (this.state === 'crack' || this.state === 'latch' ? 30 : 10));
    this.chain(dt, A, k, grav, fr);
    this.place(G);
  }
  // the outer stretch of it, low enough to touch him, as the crack comes through
  hitCheck(G) {
    const P = G.player, N = this.nodes;
    for (let i = Math.ceil(this.n * 0.55); i < this.n; i++) {
      const p = N[i]; if (p.z > 20 || Math.hypot(P.x - p.x, (P.y - p.y) * 1.2) > 5 + P.r) continue;
      this.hitDone = true; const a = Math.atan2(P.y - this.anchor().y, P.x - this.anchor().x);
      if (P.hurt(G, this.dmg, a)) {
        FX.scratch(P.x, P.y - 13, a + 1.4); Corrupt.sfx('latch');
        this.landed = true;
      }
      return;
    }
  }
  release(G) { this.latched = false; if (this.state === 'latch') { this.state = 'recoil'; this.t = 0; } Corrupt.sfx('squelch', 1.2); const tip = this.nodes[this.n - 1]; Blood.spray(tip.x, tip.y, tip.z, rr(0, TAU), 1, 6, 80); }
  crackFX(G, tip) {
    const x = tip.x, y = tip.y - tip.z; Corrupt.sfx('crack'); Cam.shake(0.1);
    FX.ring(x, y, 1, 11, 0.16, '#e8e0f6'); FX.spark(x, y, Math.atan2(this.oy - this.ty, this.ox - this.tx), 5, 170, '#d8ccf0');
    Light.flash(x, y, 22, '200,180,255', 0.08); FX.puff(this.tx, this.ty, 4, 30, null, '#5a4c5c');
  }
  burst(G, A) {
    Blood.spray(A.x, A.y, A.z, this.o.out, 1.0, 10, 110, { vzMin: 20, vzMax: 80 }); Corrupt.sfx('squelch', 1);
    for (let k = 0; k < 10; k++) Bile.drop(A.x + rr(-3, 3), A.y + 1, A.z, Math.cos(this.o.out) * rr(10, 60) + rr(-20, 20), Math.sin(this.o.out) * rr(10, 50), rr(10, 60), rr(0.3, 0.7));
  }
  hit(G, A, cut, away) {
    if (this.state === 'dormant' || this.state === 'stir' || this.state === 'withdraw') return false;
    if (this.latched) this.release(G);
    const cutOff = super.hit(G, A, cut, away);
    if (!cutOff && !this.gone && this.state !== 'stump') {
      // hurt: back into the wall. Caught lying spent it can only writhe, and drag itself back a moment later: a second blow cuts it
      if (this.state === 'lie' || this.state === 'recoil') { this.hurtT = 1; if (this.state === 'lie') this.lieT = Math.min(this.lieT, this.t + 0.5); }
      else { this.state = 'withdraw'; this.t = 0; }
      Corrupt.sfx('squelch', 1.3);
    }
    return cutOff;
  }
  sever(G, k, cut, away) { this.latched = false; super.sever(G, k, cut, away); }
  // ---- drawing
  drawPart(c, i0, i1) {
    const S = this.S; if (!S.m || this.ext < 0.2 || this.state === 'dormant' || this.state === 'stir' || i0 >= this.n - 1) return;
    const last = i1 >= this.n - 1, a = S.seg[i0], b = last ? S.m : S.seg[i1], fl = this.flashT > 0;
    drawTube(c, S, a, b, fl ? WHIPFLASH : WHIPPAL, this.side, WHIPDECO);
    if (!last) return;
    const x = S.x[S.m - 1], y = S.y[S.m - 1];
    if (this.state === 'stump' || this.state === 'retract') { drawCut(c, x, y, S.d[S.m - 1]); return; }
    if (this.trail.length > 1) {                                                     // the crack: a pale streak where the tip went
      for (let j = 1; j < this.trail.length; j++) {
        const [x0, y0] = this.trail[j - 1], [x1, y1] = this.trail[j], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
        c.globalAlpha = 0.25 + 0.5 * j / this.trail.length; c.fillStyle = j === this.trail.length - 1 ? '#f0ecff' : '#a89cc8';
        for (let q = 0; q <= n; q += 1) c.fillRect(Math.round(lerp(x0, x1, q / n)), Math.round(lerp(y0, y1, q / n)), 1, 1);
      }
      c.globalAlpha = 1;
    }
    const m = S.m, tx = S.x[m - 1] - S.x[Math.max(0, m - 4)], ty = S.y[m - 1] - S.y[Math.max(0, m - 4)];
    const faceOn = this.state === 'rear' || (this.state === 'crack' && this.front < 0.5);
    this.drawMouth(c, x + (faceOn ? 0 : tx * 0.3), y + (faceOn ? 0 : ty * 0.3), this.mo, Math.atan2(ty, tx), faceOn ? 0 : this.state === 'lie' ? 2 : 1, fl);
  }
  drawMouth(c, x, y, open, a, sq, fl) {
    const ai = ((Math.round(a / (TAU / 16)) % 16) + 16) % 16, cv = mouthCanvas(this.R + (sq === 0 ? 1 : 0), open, ai, sq, fl);
    c.drawImage(cv, Math.round(x - cv.c0), Math.round(y - cv.c0));
  }
  // its shadow on the floor, and the mark: a dark spot that grows where the tip will land, a ring closing on it, and a line of
  // dots out along the way the lash will run
  drawShadow(c) {
    if (this.gone || this.ext < 0.2 || this.state === 'dormant') return;
    const N = this.nodes; c.fillStyle = 'rgba(8,4,10,0.24)';
    for (let i = 1; i < this.n; i++) { const p = N[i], q = N[i - 1]; if (p.z < 3) continue; const d = this.dia(i / (this.n0 - 1)); for (const u of [0, 0.5]) c.fillRect(Math.round(lerp(p.x, q.x, u) - d / 2), Math.round(lerp(p.y, q.y, u)), d + 1, 2); }
    if (this.state !== 'rear' && this.state !== 'crack') return;
    const A = this.anchor(), k = this.state === 'crack' ? 1 : clamp(this.t / this.rearT, 0, 1), x = Math.round(this.tx), y = Math.round(this.ty), hot = k > 0.7;
    c.fillStyle = `rgba(10,4,10,${0.14 + 0.28 * k})`; const rx = 4 + 6 * k, ry = rx * 0.6;
    for (let j = -Math.floor(ry); j <= ry; j++) { const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
    c.fillStyle = hot ? (G_blink() ? '#ffe2b0' : '#e8703a') : '#c0482a';
    const R = lerp(22, 9, easeOutQuad(k)), n = Math.ceil(R * 5);
    for (let j = 0; j < n; j++) { if (k < 0.5 && j % 2) continue; const a = j / n * TAU; c.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R * 0.6), 1, 1); }
    const L = Math.hypot(this.ox - A.x, this.oy - A.y), m = Math.floor(L / 6), shown = Math.floor(m * Math.min(1, k * 1.6));
    for (let j = 2; j <= shown; j++) { const u = j / m; c.fillRect(Math.round(lerp(A.x, this.ox, u)), Math.round(lerp(A.y, this.oy, u)), 1, 1); }
  }
}

// where a tentacle roots: the bulge in the growth it sleeps in, the hole it leaves, the next one it grows
class WallRoot {
  constructor(room, s, cfg) {
    this.room = room; this.side = s.side; this.cfg = cfg; this.x = s.x; this.y = s.y; this.dead = false; this.gone = false; this.rest = 0; this.hole = 0; this.regrowT = 0; this.ph = bv(0, TAU);
    this.out = s.side === 'n' ? Math.PI / 2 : s.side === 'w' ? 0 : Math.PI;
    if (s.side === 'n') { this.ax = s.x; this.ay = s.y + 1; this.az = 9; } else { this.ax = s.x + (s.side === 'w' ? 2 : -2); this.ay = s.y; this.az = 4; }
    this.hx = 1; this.hy = 1; this.oy = 0; this.whip = null;
    this.skin = new BlobSkin(26, 22);
  }
  get y_() { return this.ay; }
  grow(G, now) { const T = this.whip = new WallWhip(this, this.cfg); if (now !== false) T.register(G); return T; }
  onCut(G, T) { }
  onGone(G, T) { this.whip = null; this.hole = 1; this.regrowT = rr(5, 7.5); }
  update(dt, G) {
    if (!this.whip) { this.regrowT -= dt; this.hole = Math.max(0, this.hole - dt / 4); if (this.regrowT <= 0) { this.grow(G); this.rest = 1.5; } }
    else { this.rest -= dt; this.whip.update(dt, G); }
  }
  // the bulge (asleep, stirring), or the torn hole it came out of
  draw(c) {
    const T = this.whip, st = T ? T.state : 'gone', on = this.side === 'n', bx = on ? this.ax : this.ax + (this.side === 'w' ? 1 : -1), by = on ? this.ay - 1 - this.az : this.ay - 3;
    const out = T && st !== 'dormant' && st !== 'stir' && T.ext > 0.15, t = Game.time;
    if (!out && (T || this.hole < 0.3)) {
      const stir = st === 'stir' ? T.t / 0.6 : 0, grow = T ? 1 : clamp(1 - this.hole / 0.3, 0, 1), sw = (1 + 0.06 * Math.sin(t * 2.2 + this.ph) + stir * 0.35) * (0.4 + 0.6 * grow), S = this.skin;
      const jx = stir > 0 ? Math.round(Math.sin(t * 60) * stir * 1.2) : 0;
      S.clear(); S.ball(13 + jx, 12, 7 * sw, 5.6 * sw, 0); S.ball(10 + jx, 14, 4 * sw, 3.4 * sw, 2); S.ball(16 + jx, 9, 3.4 * sw, 3 * sw, 3); S.shade(SKIN32, 99);
      if (stir > 0.45) { const w = S.w; for (let x = 9; x <= 17; x++) { const y = 12 + ((x * 7) % 3) - 1, i = y * w + x + jx; if (S.zb[i]) S.px[i] = P32(x % 3 ? ROTC.raw[1] : ROTC.raw[2]); } }    // it splits
      S.outline(INK32); S.flush(0); c.drawImage(S.cv, Math.round(bx) - 13, Math.round(by) - 12);
    } else if (out || this.hole > 0) {
      const r = out ? 4 : 4 * Math.min(1, this.hole / 0.6) + 1, x = Math.round(bx), y = Math.round(by);
      for (let oy = -5; oy <= 5; oy++) for (let ox = -6; ox <= 6; ox++) { const q = (ox / (r + 1)) ** 2 + (oy / (r * 0.75 + 1)) ** 2; if (q > 1) continue; c.fillStyle = hexOf(q > 0.7 ? ROTC.ink : q > 0.4 ? ROTC.raw[1] : ROTC.raw[0]); c.fillRect(x + ox, y + oy, 1, 1); }
      c.fillStyle = hexOf(ROTC.raw[2]); c.fillRect(x - 1, y - Math.round(r * 0.5), 2, 1);
    }
  }
}

// ------------------------------------------------------------------ the room, alive
class RotRoom {
  constructor(A, R, Y) {
    this.ground = true; this.R = R; this.Y = Y; this.rot = Y.rot; this.y = R.y0; this.cd = 0; this.clock = bv(0, 9);
    const rot = this.rot, cfg = { rot, n: 11 + rot * 2, len: [0, 72, 94, 118][rot], d0: 7 + Math.min(2, rot), d1: 4, hp: 2, mouth: 4.5 + rot * 0.5, reach: [0, 72, 94, 118][rot] * 0.9, dmg: 8 + rot * 2, rear: [0, 0.66, 0.6, 0.54][rot], crack: 0.24, lie: [0, 0.95, 0.8, 0.7][rot], latch: 0.55 };
    this.roots = Y.roots.map(s => new WallRoot(this, s, cfg));
    this.eyes = Y.eyes.map(e => Object.assign({ lx: 0, ly: 0, oT: 0.6, oB: 0.8, pw: 1, blink: bv(0.5, 4), bt: -1, veins: makeVeins(6), skin: null, wide: 0 }, e));
    this.mouths = Y.mouths.map(m => Object.assign({ open: 0, t: bv(0, 9), sp: bv(0.6, 1.1), gn: 0 }, m));
    // the ropes, as tubes a pixel apart, and the frames of their pumping (made as they are first needed)
    this.ropes = Y.ropes.map(r => { const p = bez(r, Math.ceil(Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) * 1.3)); return { p, d: r.d, ph: r.ph }; });
    if (this.ropes.length) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const r of this.ropes) for (const [x, y] of r.p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      this.rb = { x: Math.floor(x0) - 6, y: Math.floor(y0) - 6, w: Math.ceil(x1 - x0) + 12, h: Math.ceil(y1 - y0) + 12 }; this.frames = []; this.NF = 10;
    }
  }
  holds(x, y) { const R = this.R; return x > R.x0 - 8 && x < R.x1 + 8 && y > R.y0 + 30 && y < R.y1 + 8; }
  near(m = 80) { const R = this.R; return R.x1 > Cam.fx - m && R.x0 < Cam.fx + W + m && R.y1 > Cam.fy - m && R.y0 - 60 < Cam.fy + H + m; }
  canStrike(T) { return this.cd <= 0 && this.roots.filter(r => r.whip && r.whip.busy).length < (this.rot >= 3 ? 2 : 1); }
  struck() { this.cd = rr(0.45, 0.9) / (this.rot >= 3 ? 1.4 : 1); }
  register(G) { for (const r of this.roots) if (r.whip) r.whip.register(G); }
  update(dt, G) {
    Bile.attach(G); this.cd -= dt; this.clock += dt;
    for (const r of this.roots) r.update(dt, G);
    if (!this.near(140)) return true;
    const P = G.player;
    for (const e of this.eyes) {                                                  // the eyes follow him, blink, stare when he is close
      const d = Math.hypot(P.x - e.x, P.y - 12 - e.y), mx = e.R * 0.42, my = e.R * 0.3; e.wide = damp(e.wide, d < 70 ? 1 : 0, 4, dt);
      e.lx = damp(e.lx, (P.x - e.x) / (d || 1) * mx * Math.min(1, d / 30), 10, dt); e.ly = damp(e.ly, (P.y - 12 - e.y) / (d || 1) * my * Math.min(1, d / 30), 10, dt);
      e.blink -= dt; if (e.blink <= 0) { e.bt = 0; e.blink = bv(1.5, 5); } if (e.bt >= 0) { e.bt += dt; if (e.bt > 0.22) e.bt = -1; }
    }
    for (const m of this.mouths) {                                                // the mouths work, slowly; when he is near they gnash
      m.t += dt * m.sp; const d = Math.hypot(P.x - m.x, P.y - m.y);
      const want = d < 60 ? (Math.sin(m.t * 9) > 0 ? 1 : 0.3) : Math.max(0, Math.sin(m.t * 1.3)) ** 2;
      m.open = damp(m.open, want, d < 60 ? 20 : 4, dt);
      if (m.open > 0.5 && rnd() < dt * 1.2) Bile.drop(m.x + rr(-1, 1), m.sq ? m.y + 1 : (m.foot || m.y + 20), m.sq ? 2 : Math.max(2, (m.foot || m.y + 20) - m.y - 2), rr(-6, 6), rr(0, 8), 0, 0.25);
    }
    return true;
  }
  ropeFrame(k) {
    if (this.frames[k]) return this.frames[k];
    const b = this.rb, cv = makeCanvas(b.w, b.h), c = cv.getContext('2d'), u = k / this.NF;
    for (const r of this.ropes) {
      const S = { x: [], y: [], d: [], q: [], seg: [], m: 0 }, n = r.p.length;
      for (let j = 0; j < n; j++) {
        const s = j / (n - 1), pu = ((u + r.ph) % 1) * 1.3 - 0.15, bump = Math.exp(-(((s - pu) / 0.07) ** 2)), taper = Math.min(1, s * 6, (1 - s) * 6);
        S.x.push(r.p[j][0] - b.x); S.y.push(r.p[j][1] - b.y); S.d.push(Math.max(2, Math.round(r.d * (0.65 + 0.35 * taper) + bump * 2.2))); S.q.push(s * n);
      }
      S.m = n; drawTube(c, S, 0, n, ROPEPAL, 1, WHIPDECO);
    }
    return (this.frames[k] = cv);
  }
  draw(c) {
    if (!this.near()) return;
    const t = Game.time;
    if (this.ropes.length) { const k = Math.floor((t / 2.4 * this.NF) % this.NF); c.drawImage(this.ropeFrame(k), this.rb.x, this.rb.y); }
    for (const e of this.eyes) this.drawEye(c, e);
    for (const m of this.mouths) { const cv = mouthCanvas(m.R, m.open, 0, m.sq || 0, false); c.drawImage(cv, Math.round(m.x - cv.c0), Math.round(m.y - cv.c0)); }
    for (const r of this.roots) r.draw(c);
    for (const r of this.roots) if (r.whip) r.whip.drawShadow(c);
  }
  // an eye open in the growth: the monolith's eye, small, in a lump of its own with heavy lids
  drawEye(c, e) {
    const R = e.R, sz = Math.ceil(R) * 2 + 12, S = e.skin || (e.skin = new BlobSkin(sz, sz)), cx = sz / 2 - 0.5, cy = sz / 2 - 0.5, w = sz, px = S.px;
    let oT = 0.5 + 0.48 * e.wide, oB = 0.62 + 0.36 * e.wide; if (e.bt >= 0) { const b = e.bt < 0.08 ? e.bt / 0.08 : 1 - (e.bt - 0.08) / 0.14; oT *= 1 - b; oB *= 1 - b * 0.9; }
    S.clear(); S.ball(cx, cy, R + 3, (R + 3) * (e.flat ? 0.72 : 0.88), 0); S.ball(cx - 1, cy - R * 0.5, R + 0.5, R * 0.5, 3); S.shade(SKIN32, 99);
    const ry = R * (e.flat ? 0.62 : 0.74), ir = Math.max(1.6, R * 0.52), ix = cx + e.lx, iy = cy + e.ly * (e.flat ? 0.6 : 1), C = BLOBC, I = C.iris.map(P32), E = EYE32;
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
      const u = (x - cx) / R, v = (y - cy) / ry, q = u * u + v * v, i = y * w + x; if (q > 1.3 || !S.zb[i]) continue;
      if (q > 1) { px[i] = INK32; continue; }
      const arc = Math.sqrt(Math.max(0, 1 - u * u)), top = -oT * arc, bot = oB * arc;
      if (v < top) { px[i] = v > top - 1.1 / ry ? INK32 : u + v < -0.7 ? SKIN32[3] : SKIN32[2]; continue; }        // the heavy upper lid
      if (v > bot) { px[i] = v < bot + 1.1 / ry ? INK32 : SKIN32[1]; continue; }
      const d = Math.hypot(x - ix, y - iy);
      if (d <= ir) { px[i] = Math.abs(x - ix) <= (e.wide > 0.6 ? 0.5 : 0.6) && Math.abs(y - iy) <= ir * 0.85 ? E.pupil : d > ir - 1 ? I[0] : (y < iy ? I[2] : I[1]); continue; }
      px[i] = q > 0.72 ? E.scleraR : v > 0.3 ? E.scleraS : E.sclera;
      if (v > top && v < top + 1.3 / ry) px[i] = E.scleraS;                                            // the lid's shadow on it
    }
    const gx = Math.round(ix - ir * 0.5), gy = Math.round(iy - ir * 0.5), gi = gy * w + gx; if (gi > 0 && S.zb[gi] && (gy - cy) / ry > -oT) px[gi] = E.glint;
    S.outline(INK32); S.flush(0); c.drawImage(S.cv, Math.round(e.x - cx - 0.5), Math.round(e.y - cy - 0.5));
  }
}

// ------------------------------------------------------------------ putting it in a room
Object.assign(Corrupt, {
  // static parts (in a floor's paint pass) for every rotten room
  paint(A, F, L) { for (const R of F.rooms || []) if (R.theme && R.theme.rot > 0) this.paintRoom(A, R, L, this.rng(F, R)); },
  // living parts, and the static ones for any room the paint pass did not see
  build(A, F, rng) {
    Bile.attach(Game);
    for (const R of F.rooms || []) if (R.theme && R.theme.rot > 0) this.grow(A, R, this.rng(F, R));
  },
  rng(F, R) { return Gen.rng((F && F.seed !== undefined ? F.seed : 'lab') + ':rot:' + (F && F.depth || 0) + ':' + R.id); },
  grow(A, R, rng) {
    if (!R._rotPainted) this.paintRoom(A, R, null, rng);
    const Y = R._rot; if (!Y || Y.rot <= 0) return null;
    // a mouth on the face drools down to the foot of it
    for (const m of Y.mouths) if (!m.sq) m.foot = Math.round(m.y + 16);
    const RR = new RotRoom(A, R, Y); for (const r of RR.roots) r.grow(Game, false);
    Game.hazards.push(RR); RR.register(Game); R.rotRoom = RR;
    return RR;
  },
  // a hand-made room (Props.survey's shape) made rotten at a level: painted and grown now
  dress(A, R, rot) { R.theme = Object.assign({}, R.theme, { rot }); R.id = R.id === undefined ? R.x0 + ':' + R.y0 : R.id; Bile.attach(Game); return this.grow(A, R, this.rng(null, R)); },
});
Gen.hooks.paint.push((A, F, L) => Corrupt.paint(A, F, L));
Gen.hooks.build.push((A, F, rng) => Corrupt.build(A, F, rng));

// ------------------------------------------------------------------ the test: three rooms rotting by degrees
// The entry hall at rot 2, the pillar room at 3, the long hall at 1 (it has side walls only). The knight walks up through them; the tentacles stir, strike,
// one latches on, and he cuts them as they lie.
TESTS.rot = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2860 }); this.label = 'TEST  rot'; this.sub = 'entry hall II ropes and film;  pillar room III swallowed, eyes and mouths;  long hall I veins and pustules;  wall tentacles';
  const A = this.arena;
  const rooms = [[2, 336, 2736, 624, 2928], [3, 288, 2352, 672, 2640], [1, 416, 2000, 544, 2256]].map(([rot, x0, y0, x1, y1]) => Corrupt.dress(A, Props.survey(A, { x0, y0, x1, y1, id: 'r' + rot }), rot));
  this.rotRooms = rooms;
  // a route through the three rooms: in each, a stand in front of every root (where it will come out and strike), reached by way
  // of the room's middle
  const route = [], stand = (RR, cx, cy) => { route.push({ x: cx, y: cy }); for (const r of RR.roots) { const d = 44; route.push({ x: r.ax + Math.cos(r.out) * d, y: r.ay + Math.sin(r.out) * d * YK + 6, wait: 4.2 }); route.push({ x: cx, y: cy }); } };
  stand(rooms[0], 480, 2850); route.push({ x: 480, y: 2700 }); stand(rooms[1], 480, 2500); route.push({ x: 480, y: 2300 }); stand(rooms[2], 480, 2150);
  let wp = 0, next = 0, arrived = -1, left = 0;
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 };
    // a whip lying spent within reach: cut it; one about to crack on him: roll out from under it, now and then
    let target = null;
    for (const RR of rooms) for (const r of RR.roots) { const T = r.whip; if (T && (T.state === 'lie' || T.state === 'recoil' || T.state === 'latch') && Math.hypot(T.end.x - P.x, T.end.y - P.y) < 50) target = T; }
    const rear = rooms.some(RR => RR.roots.some(r => r.whip && r.whip.state === 'rear' && r.whip.t > r.whip.rearT - 0.14 && Math.hypot(r.whip.tx - P.x, r.whip.ty - P.y) < 16));
    if (rear && (t * 3 | 0) % 2 === 0 && P.state !== 'roll') { S.move = { x: 1, y: 0.4 }; press('roll'); return; }
    if (target) { aimAt(target.end.x, target.end.y - 2); if (Math.hypot(target.end.x - P.x, target.end.y - P.y) > 18) goTo(target.end.x, target.end.y); if (t > next) { press('attack'); next = t + 0.25; } return; }
    if (wp >= route.length) return;
    const q = route[wp]; aimAt(q.x, q.y - 30);
    if (arrived < 0) { if (goTo(q.x, q.y, 4) || t - left > 3.5) arrived = t; }
    if (arrived >= 0 && t - arrived >= (q.wait || 0)) { wp++; arrived = -1; left = t; }
  };
};
// one wall tentacle at work, the knight standing his ground in front of it (to look at the lash frame by frame)
TESTS.rotwhip = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2860 }); this.label = 'TEST  a wall tentacle'; this.sub = 'stirs, comes out, rears with the mouth open, cracks, latches on and drags; cut as it lies';
  const RR = Corrupt.dress(this.arena, Props.survey(this.arena, { x0: 336, y0: 2736, x1: 624, y1: 2928, id: 'whip' }), 2);
  const r = RR.roots.find(q => q.side === 'n') || RR.roots[0]; this.rotRooms = [RR];
  const sx = r.ax + Math.cos(r.out) * 62, sy = r.ay + Math.sin(r.out) * 62 * YK + 4; let next = 0;
  this.player.x = sx; this.player.y = sy; Cam.snap(sx, sy - 30);
  this.scriptTick = t => {
    const P = this.player, T = r.whip; S.move = { x: 0, y: 0 }; aimAt(r.ax, r.ay);
    if (Math.hypot(P.x - sx, P.y - sy) > 4 && !(T && T.state === 'latch')) goTo(sx, sy);
    if (t > 7 && T && T.state === 'lie') { aimAt(T.end.x, T.end.y - 2); if (Math.hypot(T.end.x - P.x, T.end.y - P.y) > 18) goTo(T.end.x, T.end.y); if (t > next) { press('attack'); next = t + 0.25; } }
  };
};
