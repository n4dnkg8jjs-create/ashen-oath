// FEEL — corrupt: deep down the rooms rot. Black flesh grows out of the walls, and tentacles in it come out and whip.
//   room.theme.rot 1  it has broken through in a few places: a heap at a corner or a wall's foot, a few roots and hair-thin
//                     veins out along the floor's joints, a blister, a coal-lit pore
//                  2  heaps along the walls' feet (lobed masses up the face and over the floor in a lip), roots climbing the
//                     faces and pillars, skin hanging from the far walls' cornice in folded sheets that drip, membranes across
//                     the far corners, pumping ropes, veins far out over the floor and the stone soaked dark round them
//                  3  the far walls mostly hung with it, heaps at the foot of every wall, the floor's joints black with it
//   Drawn like the monoliths: a neutral near-black in flat tones, a grey rim from the upper left, small wet glints; the pores
//   are the only warm thing (an ember glow that pulses slowly). All of it follows the stone grid (Stone, in src/props.js).
//   The static part is painted once into the floor's baked layers (Gen.hooks.paint; for a hand-made room Corrupt.dress paints
//   straight into the arena) from the floor's seed; what lives (the pores, blisters that breathe, a beat that runs out along
//   the big roots, the ropes, the tentacles) is one RotRoom per room in Game.hazards (Gen.hooks.build).
// Wall tentacles (WallWhip, a Tentacle from blob.js): ringed, tapering, black with a sheen, a paler belly lined with suckers,
//   and a lamprey's mouth (a lip round rows of hooked bone-yellow teeth in wet dark red). Asleep it is a sac in the growth with
//   a socket drawn shut on it, breathing, the coil turning under its skin. When the knight comes near it shudders, the socket
//   opens and it slides out and sways. The tell (about half a second): it draws back along the line it will strike down, the
//   head high, the mouth dilating on him, a mark on the floor and dots along the lane; then it lunges down the lane (a smear
//   behind it), the tip snapping past the mark, and lies spent. If it caught him (a hitch, the camera knocked, his blood) the
//   mouth bites on and drags him to the wall (roll to break free). Hit, it flinches back into the wall; cut, the stump pumps
//   and pulls in, the cut length writhes with its mouth gasping, and the socket grows another. Reach and number go up with rot.
'use strict';

// ------------------------------------------------------------------ colours
const ROTC = {
  ink: [7, 6, 7],
  raw: [[44, 6, 12], [92, 16, 22], [134, 30, 30]],                                     // a raw cut, a torn hole
};
// the wall tentacles: the monoliths' black (three flat tones, a grey sheen), a paler belly lined with suckers
const WHIPPAL = { ink: hexOf(ROTC.ink), shade: '#110f10', mid: '#221f20', lit: '#4a4544', hi: '#aaa49a', belly: '#433b39', bellyL: '#625854', sucker: '#a29486', suckerD: '#1a1012', dot: '#5a524e' };
const ROPEPAL = { ink: hexOf(ROTC.ink), shade: '#0e0d0e', mid: '#1b191a', lit: '#353131', dot: '#5a5450' };
const WHIPFLASH = { ink: hexOf(ROTC.ink), shade: '#fff8f0', mid: '#fff8f0', lit: '#fff8f0', hi: '#fff8f0', belly: '#fff8f0', bellyL: '#fff8f0', sucker: '#fff8f0', suckerD: '#fff8f0', dot: '#fff8f0' };
const WHIPDECO = { gap: 4, off: 0.32 };
const WHIPGHOST = { ink: '#2a2626', shade: '#3a3535', mid: '#4a4442', lit: '#5c5552', dot: '#5c5552' };
// A wall tentacle's length, samples a..b (see tubeSamples in blob.js): the ink, the shade, the body drawn up and over to the
// upper left, the lit back; the belly down one side, paler, with a sucker every few pixels (a pale ring round a dark pit);
// creases round it every few pixels so it reads as ringed; a wet glint now and then along its back. side: which side the belly
// is on (-1, 1). The tones run a little past both ends so a length drawn in pieces shows no seams.
function drawWhipTube(c, S, a, b, pal, side) {
  const m = S.m; if (b <= a || !m) return;
  const T = pal.st || (pal.st = { ink: [], shade: [], mid: [], lit: [], belly: [] }), st = (k, d) => T[k][d] || (T[k][d] = stamp(d, pal[k])), X = S.x, Y = S.y, D = S.d;
  for (let j = a; j < b; j++) { const d = D[j]; c.drawImage(st('ink', d + 2), Math.round(X[j] - d / 2) - 1, Math.round(Y[j] - d / 2) - 1); }
  const a2 = Math.max(0, a - 6), b2 = Math.min(m, b + 6), nrm = j => { const p = Math.max(0, j - 1), q = Math.min(m - 1, j + 1), tx = X[q] - X[p], ty = Y[q] - Y[p], L = Math.hypot(tx, ty) || 1; return [-ty / L, tx / L]; };
  for (let j = a2; j < b2; j++) { const d = D[j]; c.drawImage(st(d <= 2 ? 'mid' : 'shade', d), Math.round(X[j] - d / 2), Math.round(Y[j] - d / 2)); }
  // the belly: a band down the side
  for (let j = a2; j < b2; j++) { const d = D[j]; if (d < 4) continue; const [nx, ny] = nrm(j), k = d * 0.28 * side, e = Math.max(1, (d * 0.38) | 0); c.drawImage(st('belly', e), Math.round(X[j] + nx * k - e / 2), Math.round(Y[j] + ny * k - e / 2)); }
  for (let j = a2; j < b2; j++) { const d = D[j]; if (d >= 3) { const [nx, ny] = nrm(j), k = -d * 0.12 * side; c.drawImage(st('mid', d - 1), Math.round(X[j] + nx * k - d / 2 - 0.3), Math.round(Y[j] + ny * k - d / 2 - 0.3)); } }
  for (let j = a2; j < b2; j++) { const d = D[j]; if (d >= 4) c.drawImage(st('lit', Math.max(1, (d * 0.36) | 0)), Math.round(X[j] - d / 2) + 1, Math.round(Y[j] - d / 2) + 1); }
  // creases round it, suckers along the belly, glints on the back
  for (let j = Math.max(1, a); j < Math.min(m - 1, b); j++) {
    const d = D[j]; if (d < 3) continue; const [nx, ny] = nrm(j), q0 = S.q[j - 1], q1 = S.q[j];
    if (Math.floor(q1 / 4.5) !== Math.floor(q0 / 4.5)) { c.fillStyle = pal.shade; for (let u = -d / 2 + 1.2; u <= d / 2 - 1.2; u += 0.7) c.fillRect(Math.round(X[j] + nx * u - 0.5), Math.round(Y[j] + ny * u - 0.5), 1, 1); }
    if (d >= 4 && Math.floor((q1 + 2) / 4.5) !== Math.floor((q0 + 2) / 4.5)) {
      const k = d * 0.36 * side, sx = Math.round(X[j] + nx * k - 0.5), sy = Math.round(Y[j] + ny * k - 0.5);
      c.fillStyle = pal.sucker; c.fillRect(sx, sy, 1, 1); if (d >= 6) { c.fillStyle = pal.bellyL; c.fillRect(sx + Math.round(ny), sy - Math.round(nx), 1, 1); c.fillStyle = pal.suckerD; c.fillRect(Math.round(sx + nx * side), Math.round(sy + ny * side), 1, 1); }
    }
    if (d >= 4 && Math.floor(q1 / 11) !== Math.floor(q0 / 11)) { const k = -d * 0.28 * side; c.fillStyle = pal.hi; c.fillRect(Math.round(X[j] + nx * k - 0.5), Math.round(Y[j] + ny * k - 0.5), 1, 1); }
  }
}

// ------------------------------------------------------------------ the mouth: a lamprey's, a ring of lip round rows of hooked teeth
// R: its radius; open 0..1 (0: puckered shut, 1: dilated wide); ai: the way it faces in 16ths of a turn; sq: how far it is
// turned from us (0 face on, 1, 2 edge-ish: squashed along that way). The lip is the black hide, lit from the upper left; inside
// it a wet dark-red disc set with two rows of bone-yellow teeth, hooked inward (the outer row bigger), round a black throat.
// Shut, the lip is drawn in to a pucker of creases. Cached.
const MOUTHS = {};
const MOUTHC = { lip: BLOBC.skin, gum: [[46, 8, 12], [84, 18, 24], [124, 34, 36]], throat: [14, 4, 6], ring: [36, 6, 10], tooth: [212, 198, 158], toothS: [148, 130, 96], toothD: [96, 80, 58] };
function mouthCanvas(R, open, ai, sq, flash) {
  open = Math.round(open * 4) / 4; const key = [R, open, ai, sq, flash ? 1 : 0].join(); if (MOUTHS[key]) return MOUTHS[key];
  const S = Math.ceil(R) * 2 + 5, c0 = (S - 1) / 2, cv = makeCanvas(S, S), c = cv.getContext('2d'), a0 = ai * TAU / 16, ca = Math.cos(a0), sa = Math.sin(a0), f = [1, 0.7, 0.5][sq];
  const P = (x, y, col) => { c.fillStyle = typeof col === 'string' ? col : hexOf(col); c.fillRect(x, y, 1, 1); }, M = MOUTHC, hide = M.lip;
  const lipW = lerp(R - 0.4, 1.3, Math.sqrt(open)), pr = R * (0.06 + 0.3 * open), inner = R - lipW;   // the lip's width; the throat; the disc inside the lip
  const nT = R >= 5.5 ? 10 : 8;
  const polar = (x, y) => { const dx = x - c0, dy = y - c0, u = (dx * ca + dy * sa) / f, v = -dx * sa + dy * ca; return [Math.hypot(u, v), Math.atan2(v, u), dx, dy]; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [r, th, dx, dy] = polar(x, y);
    if (r > R) { if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ey]) => polar(x + ex, y + ey)[0] <= R)) P(x, y, ROTC.ink); continue; }
    if (flash) { P(x, y, BLOBC.flash); continue; }
    const lo = (-dx * 0.55 - dy * 0.75) / R;                                                       // toward the light
    if (r > inner || open <= 0.05) {
      // the lip: lit on its upper left, a rim of sheen, its inner edge rolled into shadow; shut, creases run into the pucker
      let t = lo > 0.45 ? 3 : lo > 0.05 ? 2 : lo > -0.45 ? 1 : 0;
      if (r < inner + 1.1 && open > 0.05) t = lo < -0.2 ? 2 : 0;
      if (open <= 0.05 && r < R - 1 && Math.abs(angDiff(th, Math.round(th / (TAU / 7)) * TAU / 7)) * r < 0.55) t = 0;
      P(x, y, hide[t]); continue;
    }
    if (r <= pr) { P(x, y, r > pr - 0.9 ? M.ring : M.throat); continue; }
    // teeth: an outer row standing in from the lip, an inner row half a step round standing out of the throat; each a spike,
    // broad at its root, its tip hooked round (they only show once it opens far enough to bare them)
    const zone = (r - pr) / Math.max(0.5, inner - pr), gap = inner - pr;
    let tooth = 0;
    if (gap >= 1.6) {
      const nT = Math.max(5, Math.round(TAU * inner / 3.6));
      for (const [row, off, len, base] of [[1, 0, Math.min(2.4, gap * 0.55), 0.62], [2, 0.5, Math.min(1.4, gap * 0.32), 0.42]]) {
        const tz = row === 1 ? (inner - r) / len : (r - pr) / len; if (tz < -0.1 || tz > 1) continue;         // 0 at its root, 1 at its tip
        const hook = tz * tz * 0.45, per = TAU / nT, k = Math.round((th - hook) / per - off), dth = Math.abs(angDiff(th - hook, (k + off) * per));
        if (dth * Math.max(r, 1) < base * (1 - tz * 0.8) + 0.12) { tooth = row; break; }
      }
    }
    if (tooth) { const lit = lo > 0.05; P(x, y, lit ? M.tooth : lo < -0.45 ? M.toothD : M.toothS); continue; }
    const g = lo > 0.35 ? 2 : lo > -0.35 ? 1 : 0; P(x, y, M.gum[zone < 0.3 ? 0 : g]);
  }
  if (!flash && open <= 0.05) P(Math.round(c0), Math.round(c0), M.throat);
  if (!flash && R >= 4) { const gx = Math.round(c0 - R * 0.55), gy = Math.round(c0 - R * 0.62); if (polar(gx, gy)[0] <= R) P(gx, gy, hide[4]); }
  if (!flash && open >= 0.5) { const gx = Math.round(c0 - pr * 0.4 - 1), gy = Math.round(c0 - pr * 0.5 - 1); if (polar(gx, gy)[0] < inner) P(gx, gy, [200, 120, 110]); }       // a wet glint inside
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
    const rot = Math.min((R.theme && R.theme.rot) || 0, R.safe || R.kind === 'shop' ? 1 : 3), P = new RotPaint(A, R.x0 - 20, R.y0 - 28, R.x1 + 20, R.y1 + 20), S = this.survey(P, R), L = { rot, P, ropes: [], films: [], roots: [], breaks: [] };
    const doors = (R.doors || []).map(d => ({ x: d.x, y: d.y }));
    const nearDoor = (x, y, m) => doors.some(d => Math.hypot(d.x - x, d.y - y) < m);
    L.nearDoor = nearDoor;
    // stretches of face with one top (the far wall, and the south faces of pillars)
    const runs = []; let cur = null;
    for (const f of S.fc.slice().sort((a, b) => a.top - b.top || a.x - b.x)) { if (cur && f.x === cur.x1 && Math.abs(f.top - cur.top) <= 2) { cur.x1 = f.x + 1; cur.cols.push(f); } else { cur = { x0: f.x, x1: f.x + 1, top: f.top, foot: f.foot, cols: [f] }; runs.push(cur); } }
    const far = runs.filter(r => r.x1 - r.x0 >= 24), footAt = (r, x) => r.cols[clamp(Math.round(x) - r.x0, 0, r.cols.length - 1)].foot; L.far = far;
    const feet = S.feet; L.feet = feet;
    if (rot <= 0) return L;
    // where it broke through: a few places at the foot of the walls (the corners first), more the deeper the rot
    const breaks = [], corners = (R.corners || []).filter(c => !nearDoor(c.x, c.y, 40));
    for (const c of corners) if (rot >= 2 || rng() < 0.5) breaks.push({ x: c.x - c.sx * 12, y: c.y - c.sy * (c.sy > 0 ? 12 : 8), k: 0 });
    for (let k = 0, n = [0, 3, 5, 8][rot]; k < n * 3 && breaks.length < n + corners.length; k++) {
      const f = feet[Math.floor(rng() * feet.length)]; if (!f || nearDoor(f.x, f.y, 40) || breaks.some(b => Math.hypot(b.x - f.x, b.y - f.y) < 50)) continue;
      breaks.push({ x: f.x, y: f.y, k: 1 });
    }
    L.breaks = breaks;
    if (rot >= 2) {
      // ropes from the lip to the foot of the far faces, and the film slung between them
      for (const r of far) {
        let last = null;
        for (let x = r.x0 + 6 + rng() * 10; x < r.x1 - 6; x += 14 + rng() * 24) {
          if (nearDoor(x, r.foot, 30)) { last = null; continue; }
          const H = r.foot - r.top, x2 = x + (rng() - 0.5) * 22, sag = (rng() - 0.5) * 12, d = rot >= 3 ? 4 + rng() * 2 : 3 + rng() * 2;
          const rope = { a: [x, r.top + 2], b: [clamp(x2, r.x0 + 2, r.x1 - 2), footAt(r, x2) - 2 + rng() * 4], c: [x + sag + (x2 - x) * 0.5, r.top + H * (0.45 + rng() * 0.2)], d, ph: rng() };
          L.ropes.push(rope);
          if (last && rope.a[0] - last.a[0] < 46 && rng() < (rot >= 3 ? 0.7 : 0.5)) L.films.push([last, rope, rng()]);
          last = rope;
        }
      }
    }
    // where the tentacles root: in the foot of the far wall, or a side wall's foot; none near a door; spread apart
    let want = rot === 1 ? 1 : rot === 2 ? 2 + (rng() < 0.5 ? 1 : 0) : 3 + Math.floor(rng() * 3); const spots = [];
    if (R.kind === 'entry' || R.safe || R.kind === 'shop') want = 0; else if (['traps', 'crusher', 'chasm', 'landing', 'key'].includes(R.kind)) want = Math.min(want, rot >= 3 ? 2 : 1);      // (none where he comes in; few where the floor is already deadly)
    for (const r of far) if (Math.abs(r.top - R.y0) < 10 || rot >= 3) for (let x = r.x0 + 14; x < r.x1 - 14; x += 10) spots.push({ x, y: r.cols[Math.min(r.cols.length - 1, x - r.x0)].foot, side: 'n' });
    for (const f of feet) if ((f.side === 'w' || f.side === 'e') && f.y > R.y0 + 70 && f.y % 6 === 0) spots.push({ x: f.x, y: f.y, side: f.side });
    for (let k = 0; k < 40 && L.roots.length < want && spots.length; k++) {
      const s = spots[Math.floor(rng() * spots.length)];
      if (nearDoor(s.x, s.y, 56) || L.roots.some(q => Math.hypot(q.x - s.x, q.y - s.y) < 70)) continue;
      if (s.side !== 'n' && rng() < 0.5 && far.length) continue;                                    // (the far wall first)
      L.roots.push(s);
    }
    return L;
  },
};

// ------------------------------------------------------------------ painting it
// The growth is built from one thing, the cord: a length of black flesh with a round section, lit from the upper left (a grey
// rim, a lit band, the body, a shade band under it), an ink outline where it lies on stone and a dark seam where it lies over
// another cord. It breaks out at the foot of the walls (the corners and a few chosen places first, more the deeper the rot) and
// runs out along the mortar: where many runs share a joint it is a thick root, where one goes alone a hair-thin vein in the
// joint that breaks up and stops. (The runs are traced down the cost of reaching each pixel from the breaks, mortar cheap,
// stone dear, so they follow the stone grid and branch like roots.) At the breaks the cords heap up, coiled along the wall's
// foot, ringed with creases, with blisters on top; at rot 2 they climb the far faces up the joints and hang from the cornice;
// at 3 they fill whole courses of the far faces block by block. Membranes are stretched across the far corners. Where cords
// press together a few seams glow like coals (the pores, pulsing slowly: the only warm thing in it). The ground round the
// heaps is soaked dark. Everything static is baked; what moves (pores, blisters that breathe, ropes that pump, the beat that
// runs out along the big roots, the tentacles) is drawn live by the room's RotRoom.
Object.assign(Corrupt, {
  // the monoliths' neutral near-black: no violet, a grey rim from the upper left, small wet glints, ember for the pores
  C: { ink: [7, 6, 7], seam: [10, 9, 10], sh: [17, 16, 17], body: [30, 28, 29], lit: [60, 56, 55], rim: [116, 112, 108], glint: [176, 170, 162],
    vein: [11, 10, 11], film: [14, 13, 14], filmLit: [40, 38, 38], hem: [80, 76, 74],
    ember: [[40, 11, 9], [86, 22, 13], [160, 52, 20], [236, 116, 34], [255, 196, 112]] },
  LIGHT: [-0.49, -0.67, 0.555],
  paintRoom(A, R, L, rng) {
    if (R._rotPainted) return; R._rotPainted = true;
    const Y = R._rot || (R._rot = this.layout(A, R, rng)); if (Y.rot <= 0) return;
    const P = Y.P, w = P.w, h = P.h, n = w * h, rot = Y.rot, X0 = P.x0, Y0 = P.y0, C = this.C, Ld = this.LIGHT;
    const { K, J, E, Adj, lab, B } = Stone.read(w, h, (x, y) => P.k[y * w + x], i => P.base[i * 3] * 0.3 + P.base[i * 3 + 1] * 0.59 + P.base[i * 3 + 2] * 0.11);
    const ok = i => i >= w && i < n - w && (K[i] <= 1 || (K[i] === 2 && P.dist[i] <= 3));
    const hash = (a, b, s) => Props.hash(a, b, (R.x0 | 0) * 7 + (R.y0 | 0) * 3 + s);
    const doorAt = (x, y, m) => Y.nearDoor(x, y, m), XY = i => [X0 + i % w, Y0 + ((i / w) | 0)];
    const idx = (x, y) => { x = Math.round(x) - X0; y = Math.round(y) - Y0; return x < 1 || y < 1 || x >= w - 1 || y >= h - 1 ? -1 : y * w + x; };
    const near = (x, y, m, f) => { for (let d = 0; d <= m; d++) for (let a = -d; a <= d; a++) for (const [px, py] of [[x + a, y - d], [x + a, y + d], [x - d, y + a], [x + d, y + a]]) { const i = idx(px, py); if (i >= 0 && f(i)) return i; } return -1; };
    Y.pores = []; Y.sacs = []; Y.beats = [];

    // ---- where it comes from: the heaps. At the corners and a few breaks at the foot of the walls, at the tentacles' roots, and
    // from rot 2 more along every wall's foot (chosen by the stone, so the same floor grows the same)
    const footNear = (x, y, m, sides) => { let best = null, bd = m; for (const f of Y.feet || []) { if (sides && !sides.includes(f.side)) continue; const d = Math.hypot(f.x - x, f.y - y); if (d < bd) { bd = d; best = f; } } return best; };
    const sites = [], site = (f, big, o) => { if (!f || doorAt(f.x, f.y, 34) || sites.some(s => Math.hypot(s.f.x - f.x, s.f.y - f.y) < 16)) return; sites.push(Object.assign({ f, big }, o)); };
    for (const b of Y.breaks) {
      const f = footNear(b.x, b.y, 24); site(f, b.k === 0 ? 1 : 0.7, { corner: b.k === 0 });
      if (f && b.k === 0) site(footNear(b.x, b.y, 26, f.side === 'n' || f.side === 's' ? ['w', 'e'] : ['n', 's']), 0.75);
    }
    for (const r of Y.roots) site(footNear(r.x, r.y, 10, [r.side]), 0.8, { root: true });
    if (rot >= 2) for (const f of Y.feet || []) if (hash(f.x, f.y, 21) < 0.03 * rot && !sites.some(s => Math.hypot(s.f.x - f.x, s.f.y - f.y) < (rot >= 3 ? 24 : 48))) site(f, 0.3 + hash(f.x, f.y, 22) * (rot >= 3 ? 0.6 : 0.4));
    const seeds = [];
    for (const s of sites) { const S = 4 + s.big * 8; for (const f of Y.feet || []) { const d = Math.hypot(f.x - s.f.x, f.y - s.f.y); if (d < S && f.side === s.f.side) { const i = idx(f.x, f.y); if (i >= 0) seeds.push([i, d * 0.5]); } } }
    if (rot >= 3) for (const f of Y.feet || []) { const i = idx(f.x, f.y); if (i >= 0 && !doorAt(f.x, f.y, 30)) seeds.push([i, 10]); }        // (at 3 it is at the foot of every wall)
    const VEIN = [0, 64, 104, 150][rot], ROOT = [0, 16, 26, 38][rot];
    const D = Stone.spread(w, h, seeds, j => !ok(j) ? 0 : E[j] ? 1 : 4, VEIN + 8);

    // ---- the runs: a few tips out where joints cross, traced down the cost to where it broke out. Each pixel counts the runs
    // through it; the cord is thick near the heap and where runs join, a hair-thin vein at its tip, and it wanders a pixel either
    // side of its joint
    const inRoom = (X, Yy) => X >= R.x0 - 2 && X <= R.x1 + 2 && Yy >= R.y0 - 4 && Yy <= R.y1 + 2;
    const F = new Uint16Array(n), DIR = new Uint8Array(n), runs = [], cand = [];
    for (let i = w; i < n - w; i++) {
      if (!E[i] || K[i] !== 0 || D[i] >= VEIN || D[i] < VEIN * 0.3) continue;
      const [X, Yy] = XY(i); if (!inRoom(X, Yy) || doorAt(X, Yy, 14)) continue;
      if ((J[i - 1] || J[i + 1]) && (J[i - w] || J[i + w])) cand.push(i);
    }
    const nTips = Math.round(((R.x1 - R.x0) + (R.y1 - R.y0)) * 2 / [1, 48, 24, 15][rot]);
    for (let k = 0; k < cand.length * 3 && runs.length < nTips; k++) {
      const i = cand[Math.floor(rng() * cand.length)], [X, Yy] = XY(i);
      if (!runs.some(r => Math.hypot(r.x - X, r.y - Yy) < 20)) runs.push({ x: X, y: Yy, p: [i], ph: rng() * TAU });
    }
    for (const run of runs) {
      let i = run.p[0], steps = 0, pd = 1;
      while (steps++ < 700) {
        F[i]++; let best = -1, bd = D[i];
        for (const j of [i - 1, i + 1, i - w, i + w]) { if (j < w || j >= n - w) continue; const d = D[j] + (E[j] ? 0 : 0.5); if (d < bd) { bd = d; best = j; } }
        if (best < 0) { if (!DIR[i]) DIR[i] = pd; break; }
        pd = Math.abs(best - i) === 1 ? 1 : 2; if (!DIR[i]) DIR[i] = pd;
        i = best; run.p.push(i);
      }
    }
    const maxW = [0, 2, 3, 3][rot];
    const width = (f, d) => d < ROOT * 0.5 ? maxW : d < ROOT ? Math.max(1, maxW - 1) : (f >= 4 && d < ROOT * 2.5) || f >= 8 ? 2 : 1;
    // what is flesh: OWN the piece (0 the runs, then the heaps in the order they are drawn), its surface normal (NX, NY); VM a
    // vein in a joint
    const OWN = new Int16Array(n).fill(-1), NX = new Float32Array(n), NY = new Float32Array(n), UU = new Float32Array(n), VM = new Uint8Array(n);
    for (let i = w; i < n - w; i++) {
      if (!F[i]) continue;
      const [X, Yy] = XY(i), wd = width(F[i], D[i]), hz = DIR[i] !== 2, wob = Math.round(Math.sin((hz ? X : Yy) * 0.16 + (hz ? Yy : X) * 1.3) * (wd <= 2 ? 0.75 : 0.5));
      if (wd === 1) { if (!(D[i] > VEIN * 0.75 && (X * 3 + Yy) % 5 === 0) && !doorAt(X, Yy, 10)) { const j = hz ? i + wob * w : i + wob; VM[K[j] === K[i] ? j : i] = 1; } continue; }
      if (doorAt(X, Yy, 16)) { VM[i] = 1; continue; }
      for (let k = 0; k < wd; k++) {
        const o = k - (wd >> 1) + wob, j = hz ? i + o * w : i + o, v = ((k + 0.5) / wd * 2 - 1) * 0.94;
        if (!ok(j) || (OWN[j] === 0 && Math.abs(NX[j]) + Math.abs(NY[j]) <= Math.abs(v))) continue;
        OWN[j] = 0; NX[j] = hz ? 0 : v; NY[j] = hz ? v : 0;
      }
    }
    // the beat: along the longest runs, a swelling that runs out from the heap every few seconds (drawn live)
    runs.sort((a, b) => b.p.length - a.p.length);
    for (const run of runs.slice(0, 2 + rot * 2)) { if (run.p.length < 30) break; const pts = run.p.slice().reverse().filter(i => OWN[i] === 0 || VM[i]).map(i => { const [x, y] = XY(i); return [x, y, DIR[i], width(F[i], D[i])]; }); if (pts.length > 24) Y.beats.push({ pts, ph: rng() }); }

    // ---- heaps, climbing roots, blisters: tubes (a line of points, a radius at each)
    const pieces = [], tube = (pts, r, o) => pieces.push(Object.assign({ pts, r, z: 2 }, o));
    for (const s of sites) {
      const { f, big } = s, sd = f.side, T = sd === 'n' || sd === 's' ? [1, 0] : [0, 1], O = sd === 'n' ? [0, 1] : sd === 's' ? [0, -1] : sd === 'w' ? [1, 0] : [-1, 0];
      const S = (5 + big * 7) * (0.75 + rot * 0.13);
      // a heap: a mass of it swelling out of the seam along the wall's foot, its top edge in lobes (the middle ones tallest), up
      // the face of a far wall and out over the floor in a lip; along a side wall, out from its foot
      const hz = sd === 'n' || sd === 's', Lm = Math.round((14 + big * 26) * (0.6 + rot * 0.28) * (0.85 + rng() * 0.3));
      const nl = Math.max(2, Math.round(Lm / (10 + rng() * 6))), lobes = [], Hup = (sd === 'n' ? 5 + big * 9 : hz ? 4 + big * 8 : 3 + big * 5) * (0.7 + rot * 0.28);
      for (let k = 0; k < nl; k++) { const u = nl > 1 ? k / (nl - 1) * 2 - 1 : 0, sp = Lm / nl; { const hw = sp * (0.6 + rng() * 0.3); lobes.push({ c: (u * (Lm - sp) / 2) + (rng() - 0.5) * sp * 0.3, hw, h: Math.min(hw * 1.25, Hup * (1 - Math.abs(u) * 0.5) * (0.5 + rng() * 0.65)) }); } }
      const mass = { mass: true, f, sd, lobes, Lm, lip: Math.round(2 + big * 3 + rot * 0.8), pts: [[f.x, f.y + (sd === 'n' ? 2 : 0)]], r: [Hup / 2, Hup / 2, Hup / 2], z: 2, big: Hup >= 6 };
      pieces.push(mass);
      // roots up the face from the heap, each up a joint
      if (sd === 'n' && (rot >= 2 || big >= 1)) for (let k = 0, nc = rot >= 2 ? 1 + (rng() < 0.3 + big * 0.3 ? 1 : 0) : 1; k < nc; k++) {
        let x = Math.round(f.x + (rng() - 0.5) * S * 1.6), jx = -1;
        for (let d = 0; d <= 8 && jx < 0; d++) for (const xx of [x - d, x + d]) { const i = idx(xx, f.y - 8); if (i >= 0 && J[i] && K[i] === 1 && J[i - w] && J[i - 2 * w]) { jx = xx; break; } }
        if (jx >= 0) x = jx;
        const H = 10 + rng() * (8 + rot * 8), pts = [], r = [];
        for (let j = 0; j <= 6; j++) { const v = j / 6; pts.push([x + Math.sin(v * 5 + k * 2) * 1.5 * v, f.y + 2 - H * v]); r.push(lerp(1.8 + big * 0.9, 0.5, Math.pow(v, 0.8))); }
        tube(pts, r, { z: 1 });
      }
      // blisters on the tallest lobes: a small cluster baked, and one that breathes (drawn live)
      if (hz) {
        const tl = lobes.slice().sort((a, b) => b.h - a.h), topY = l => f.y - (sd === 'n' ? Math.round(l.h) : Math.round(l.h * 0.8));
        for (let k = 0; k < Math.min(tl.length, Math.round(big * 2 + rot * 0.3)); k++) { const l = tl[k], x = f.x + l.c + (rng() - 0.6) * l.hw * 0.6, y = topY(l) + 1; tube([[x, y]], [1.4 + rng() * 0.5], { z: 3 }); if (rng() < 0.6) tube([[x + (rng() < 0.5 ? -2.5 : 2.5), y + 1.5]], [1.05], { z: 3 }); }
        if (s.corner || big >= 0.8 || rng() < 0.25 * rot) { const l = tl[0]; Y.sacs.push({ x: Math.round(f.x + l.c + l.hw * 0.25), y: topY(l) + 3, r: big >= 0.9 ? 3 : 2, ph: rng() * TAU }); }
      }
    }
    // rot 2 and 3: skin hangs from the cornice of the far faces in sheets, gathered in folds (a lit edge, the body, a shade, the
    // crease), each fold drawn down to a point at its hem, some dripping; a sheet here and there at 2, most of the wall at 3
    const DT = new Uint8Array(n);                                                  // 1 crease, 2 shade, 3 body, 4 lit, 5 rim, 7 a drip
    if (rot >= 2) for (const r of Y.far || []) {
      let x = r.x0 + (rng() * 6 | 0);
      while (x < r.x1 - 4) {
        const sw = 9 + (rng() * 14 | 0), mid = x + sw / 2, H = r.foot - r.top, fi = idx(mid, r.foot - 2);
        const on = !doorAt(mid, r.foot, 36) && (rot >= 3 ? rng() < 0.8 : hash(mid >> 4, r.top, 5) < 0.35 || (fi >= 0 && D[fi] < ROOT * 0.6));
        if (on) {
          const depth = rot >= 3 ? 12 + rng() * (H - 22) : 5 + rng() * 10, fw = 4 + (rng() * 3 | 0), last = Math.floor((sw - 1) / fw);
          for (let xx = x; xx < Math.min(r.x1 - 1, x + sw); xx++) {
            const col = r.cols[xx - r.x0]; if (!col) continue;
            const q = (xx - x) % fw, fold = Math.floor((xx - x) / fw), c0 = fw >> 1;
            const hd = Math.round(depth * (0.72 + 0.28 * hash(fold + x, r.top, 16)) * (fold === 0 || fold === last ? 0.6 : 1) + (q === c0 ? 2 : Math.abs(q - c0) === 1 ? 1 : 0));
            for (let j = 0; j < hd && col.top + j < col.foot - 1; j++) {
              const i = idx(xx, col.top + j); if (i < 0 || K[i] !== 1) continue;
              let t = q === fw - 1 ? 1 : q === 0 ? 4 : q === fw - 2 ? 2 : 3;
              if (j === 0) t = 1; else if (j === 1 && t > 2) t = 2;
              else if (j === hd - 1) t = 2; else if (j === hd - 2 && q < fw - 2) t = q === 0 ? 5 : 4;
              else if (q === 0 && j % 7 === 3) t = 5;
              DT[i] = t;
            }
            if (q === c0 && rng() < 0.4) { const L_ = 2 + (rng() * 4 | 0); for (let j = hd; j < hd + L_; j++) { const i = idx(xx, col.top + j); if (i >= 0 && K[i] === 1 && j < col.foot - col.top - 1) DT[i] = 7; } }
          }
        }
        x += sw;
      }
    }
    // rot 2 and 3: near the heaps (at 3 along every wall) the flesh has taken whole flagstones: a swollen skin over them, the
    // joints between sunk to creases, each stone's top edge catching the light
    const CP = new Uint8Array(n);
    if (rot >= 4) {
      const minD = new Uint16Array(B.length).fill(65535);
      for (let i = 0; i < n; i++) { const b = lab[i]; if (b >= 0 && D[i] < minD[b]) minD[b] = D[i]; }
      for (let i = w; i < n - w; i++) if (J[i] && K[i] === 0) for (const j of [i - 1, i + 1, i - w, i + w]) if (lab[j] >= 0 && D[i] < minD[lab[j]]) minD[lab[j]] = D[i];
      const thr = rot >= 3 ? ROOT * 0.9 : ROOT * 0.35, cov = new Uint8Array(B.length);
      for (const b of B) if (b.k === 0 && b.x1 - b.x0 <= 40 && b.y1 - b.y0 <= 40 && minD[b.id] < thr && hash(b.x0 + X0, b.y0 + Y0, 17) < 0.85 && !doorAt(X0 + (b.x0 + b.x1) / 2, Y0 + (b.y0 + b.y1) / 2, 40) && inRoom(X0 + b.x0, Y0 + b.y0)) cov[b.id] = 1;
      for (let i = w; i < n - w; i++) if (lab[i] >= 0 && cov[lab[i]] && K[i] === 0) CP[i] = 1;
      for (let it = 0; it < 2; it++) for (let i = w; i < n - w; i++) if (!CP[i] && K[i] === 0 && J[i]) { const a = CP[i - 1] && CP[i + 1], b = CP[i - w] && CP[i + w], c = CP[i - 1] + CP[i + 1] + CP[i - w] + CP[i + w]; if (a || b || c >= 3) CP[i] = 2; }
      // round off its outer corners, and where it meets the wall it runs into the heaps
      for (let i = w; i < n - w; i++) if (CP[i] && ((!CP[i - w] && !CP[i - 1] && K[i - w] === 0 && K[i - 1] === 0) || (!CP[i + w] && !CP[i + 1] && K[i + w] === 0 && K[i + 1] === 0))) CP[i] = 0;
    }
    // rasterise the pieces, back to front (a later piece over an earlier one)
    pieces.forEach(p => { p.y = p.pts.reduce((s, q) => s + q[1], 0) / p.pts.length; });
    pieces.sort((a, b) => a.z - b.z || a.y - b.y);
    const TN = new Uint8Array(n);                                                  // 9 on a heap's pixels (shaded by its own rules)
    // a mass: in its own frame, a along the wall and b out from it (negative b up a far face). Each pixel knows its lobe; it is
    // shaded flat by its edges: a grey rim along the top of each lobe on its lit side, a lit row under it, a lit left edge, the
    // body, a shade row along its underside and its right; a crease down from the dip between two lobes; on a far wall, where it
    // bends from the face onto the floor a shade line, and the lip below that catching the light
    const LB = new Int16Array(n).fill(-1), MS = new Int16Array(n).fill(-1);
    const massPx = (p, id) => {
      const { f, sd, lobes, lip } = p, hz = sd === 'n' || sd === 's', ext = [];
      const pix = (a, b) => hz ? [f.x + a, f.y + (sd === 'n' ? b : -b)] : [f.x + (sd === 'w' ? b : -b), f.y + a];
      for (let a = Math.floor(-p.Lm / 2 - 6); a <= Math.ceil(p.Lm / 2 + 6); a++) {
        let best = -1, H = 0;
        for (let k = 0; k < lobes.length; k++) { const l = lobes[k], u = (a - l.c) / l.hw; if (Math.abs(u) >= 1) continue; const hh = Math.round(l.h * Math.sqrt(1 - u * u)); if (hh > H) { H = hh; best = k; } }
        if (best < 0 || H < 1) continue;
        // on a far wall it is up the face by H and out on the floor by the lip; elsewhere out from the wall's foot by H
        const b0 = sd === 'n' ? -H : sd === 's' ? 0 : -1, b1 = sd === 'n' ? Math.max(1, Math.round(Math.min(lip, H * 0.3 + 1))) : H;
        for (let b = b0; b <= b1; b++) {
          const [x, y] = pix(a, sd === 's' ? b : b), i = idx(x, y); if (i < 0 || !ok(i) || !inRoom(x, y)) continue;
          OWN[i] = id; LB[i] = best; MS[i] = sd === 'n' ? (b < 0 ? 1 : b === 0 ? 2 : 3) : 0; TN[i] = 9;
        }
      }
      p.id = id;
    };
    pieces.forEach((p, k) => {
      if (p.mass) { massPx(p, k + 1); return; }
      const id = k + 1, pts = p.pts, R_ = p.r, rm = Math.max(...R_);
      const segL = [0]; for (let s = 1; s < pts.length; s++) segL.push(segL[s - 1] + Math.hypot(pts[s][0] - pts[s - 1][0], pts[s][1] - pts[s - 1][1]));
      const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
      for (let y = Math.floor(Math.min(...ys) - rm - 1); y <= Math.ceil(Math.max(...ys) + rm + 1); y++) for (let x = Math.floor(Math.min(...xs) - rm - 1); x <= Math.ceil(Math.max(...xs) + rm + 1); x++) {
        const i = idx(x, y); if (i < 0 || !ok(i) || !inRoom(x, y)) continue;
        let bd = 1e9, bx = 0, by = 0, br = 1, bu = 0;
        if (pts.length === 1) { bd = Math.hypot(x - pts[0][0], y - pts[0][1]); bx = pts[0][0]; by = pts[0][1]; br = R_[0]; }
        else for (let s = 0; s < pts.length - 1; s++) {
          const [ax, ay] = pts[s], [cx, cy] = pts[s + 1], vx = cx - ax, vy = cy - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
          const qx = ax + vx * t, qy = ay + vy * t, rad = lerp(R_[s], R_[s + 1], t), d = Math.hypot(x - qx, y - qy);
          if (d - rad < bd - br) { bd = d; bx = qx; by = qy; br = rad; bu = segL[s] + t * (segL[s + 1] - segL[s]); }
        }
        if (bd > br + 0.05 || br < 0.45) continue;
        OWN[i] = id; NX[i] = clamp((x - bx) / (br + 0.4), -1, 1); NY[i] = clamp((y - by) / (br + 0.4), -1, 1); UU[i] = bu; TN[i] = 0;
      }
    });
    // membranes across the far corners: a skin from the side wall to the far wall, taut strands in it, a lit hem
    const MEM = new Uint8Array(n);
    if (rot >= 2) for (const cn of R.corners || []) {
      if (cn.sy < 0 || doorAt(cn.x, cn.y, 44)) continue;
      let wx = Math.round(cn.x); while (Math.abs(wx - cn.x) < 40 && P.kind(wx - cn.sx, cn.y) === 0) wx -= cn.sx;
      let wy = Math.round(cn.y); while (Math.abs(wy - cn.y) < 80 && [0, 1].includes(P.kind(wx + cn.sx, wy - 1))) wy--;
      const S_ = rot >= 3 ? 20 : 15, SY = S_ * 1.8;
      for (let dy = 0; dy < SY; dy++) for (let dx = 0; dx < S_; dx++) {
        const sag = Math.sin(dx / S_ * Math.PI) * 2.5, u = dx / S_ + (dy - sag) / SY; if (u > 1) continue;
        const j = idx(wx + dx * cn.sx, wy + dy); if (j < 0 || K[j] > 1) continue;
        const strand = u > 0.2 && [0.25, 0.6].some(q => Math.abs(dx / S_ - q * (1 - (dy - sag) / SY)) < 0.55 / S_);
        MEM[j] = u > 1 - 1.4 / S_ ? 2 : strand ? 3 : 1;
      }
    }

    // ---- shade it: flat, like a sprite. Each coil: a grey rim along its upper-left edge, a lit row under that on the lit side,
    // the body, a shade row along its underside; a dark seam where it lies over another; ink where it meets stone
    const TONES = [C.sh, C.body, C.lit, C.rim], fl = j => OWN[j] >= 0 || DT[j] > 0 || CP[j] > 0, brightest = [];
    const seamAt = i => { const o = OWN[i]; return OWN[i - 1] > o || OWN[i + 1] > o || OWN[i - w] > o || OWN[i + w] > o; };
    const NEAR = new Uint8Array(n), stainD = VEIN * 0.6;                            // (what is flesh or within reach of its outline and shadow)
    for (let i = 2 * w + 2; i < n - 2 * w - 2; i++) if (OWN[i] >= 0 || DT[i] || CP[i] || VM[i] || MEM[i]) for (const j of [i - 1 - w, i - w, i + 1 - w, i - 1, i, i + 1, i - 1 + w, i + w, i + 1 + w, i + 2 * w, i + 2 * w + 1]) NEAR[j] = 1;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, o = OWN[i];
      if (!NEAR[i] && D[i] >= stainD) continue;
      if (o >= 0) {
        if (seamAt(i)) { P.put(i, C.seam); continue; }
        if (TN[i] === 9) {
          const p = pieces[o - 1], mo = j => OWN[j] === o, up = mo(i - w), dn = mo(i + w), lf = mo(i - 1), rt = mo(i + 1), lb = LB[i], l = p.lobes[lb];
          const hz = p.sd === 'n' || p.sd === 's', a = hz ? x + X0 - p.f.x : y + Y0 - p.f.y, la = (a - l.c) / l.hw;     // where across its lobe (-1 .. 1)
          let t = 3;
          if (!up) t = la < 0.35 ? 5 : 4;
          else if (!mo(i - 2 * w) && la < 0.1) t = 4;
          if (!lf && t === 3) t = 4;
          if (!dn || (!rt && t !== 5)) t = 2;
          if (MS[i] === 2 && t !== 5) t = 2;                                                    // the bend from the face to the floor
          else if (MS[i] === 3 && MS[i - w] === 2 && t === 3) t = la < 0.5 ? 4 : 3;           // the lip on the floor, its top lit
          if (up && t >= 3 && MS[i] < 2) { const d1 = LB[i - 1] >= 0 && OWN[i - 1] === o && LB[i - 1] !== lb, d2 = LB[i + 1] >= 0 && OWN[i + 1] === o && LB[i + 1] !== lb;
            if (d1 && p.lobes[LB[i - 1]].h > l.h) t = 4; else if (d2 && p.lobes[LB[i + 1]].h > l.h) t = 1; else if (d1 || d2) t = d1 ? 4 : 1; }
          if (t === 4 && up && !mo(i - 2 * w) && la > -0.75 && la < -0.25 && l.h >= 5 && hash(x, lb, 33) < 0.7 && !(OWN[i - 1] === o && LB[i - 1] === lb && !mo(i - 1 - 2 * w) && (( (a - 1 - l.c) / l.hw) > -0.75))) t = 6;
          P.put(i, [C.seam, C.seam, C.sh, C.body, C.lit, C.rim, C.glint][t]); continue;
        }
        if (TN[i]) { P.put(i, [C.seam, C.seam, C.sh, C.body, C.lit, C.rim][TN[i]]); continue; }
        const nx = NX[i], ny = NY[i], nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), d = Ld[0] * nx + Ld[1] * ny + Ld[2] * nz;
        const up = OWN[i - w] === o, dn = OWN[i + w] === o, lf = OWN[i - 1] === o, rt = OWN[i + 1] === o;
        const pc = o > 0 ? pieces[o - 1] : null, big = pc && pc.r[2] >= 2.6;
        let t = 1;
        if ((!up && d > 0.62) || (!lf && d > 0.66 && ny < 0.3)) t = 3;
        else if (!dn || (!rt && d < 0.4) || d < (big ? 0.22 : 0.08) || (big && OWN[i + 2 * w] !== o && d < 0.4)) t = 0;
        else if (d > (big ? 0.74 : 0.66) && (big || (up && OWN[i - 2 * w] !== o))) t = 2;
        if (big && t > 0 && t < 3 && pc.cr) { const k = Math.floor(UU[i] / pc.cr), kl = Math.floor(UU[i - 1] / pc.cr); if (k !== kl && OWN[i - 1] === o) t = 0; else if (t === 1 && ny < -0.2 && OWN[i - 1] === o && Math.floor(UU[i - 2] / pc.cr) !== kl && k === kl) t = 2; }
        P.put(i, TONES[t]);
        if (up && lf && dn && d > 0.6 && (!brightest[o] || d > brightest[o][0])) brightest[o] = [d, i];
      } else if (CP[i]) {
        const b = lab[i] >= 0 ? B[lab[i]] : null, top = !CP[i - w], left = !CP[i - 1], bot = !CP[i + w], right = !CP[i + 1];
        let c = C.body;
        if (OWN[i - 1] >= 0 || OWN[i + 1] >= 0 || OWN[i - w] >= 0 || OWN[i + w] >= 0) c = C.seam;
        else if (CP[i] === 2) c = top ? C.lit : C.seam;
        else if (bot || (right && !top)) c = C.sh;
        else if (top) c = C.rim;
        else if (CP[i - w] === 2 && (!b || x - b.x0 < (b.x1 - b.x0) * 0.75)) c = C.lit;
        else if (left || (CP[i - 1] === 2 && b && y - b.y0 < (b.y1 - b.y0) * 0.5)) c = C.lit;
        else if (CP[i + w] === 2 || CP[i + 1] === 2) c = C.sh;
        else if (b && x - b.x0 === 2 && y - b.y0 === 2 && hash(b.x0 + X0, b.y0 + Y0, 18) < 0.45) c = C.glint;
        P.put(i, c);
      } else if (DT[i]) {
        const t = DT[i];
        if (OWN[i - 1] >= 0 || OWN[i + 1] >= 0 || OWN[i - w] >= 0 || OWN[i + w] >= 0) P.put(i, C.seam);
        else if (t === 7) P.put(i, DT[i + w] === 7 ? C.sh : C.lit);
        else P.put(i, [C.seam, C.seam, C.sh, C.body, C.lit, C.rim][t]);
      } else if (!ok(i)) continue;
      else if (fl(i - 1) || fl(i - w)) P.put(i, C.ink);
      else if (fl(i + 1) || fl(i + w)) P.put(i, C.ink, 0.6);
      else if (MEM[i]) P.put(i, MEM[i] === 2 ? C.hem : MEM[i] === 3 ? C.filmLit : C.film, MEM[i] === 1 ? 0.74 : 0.9);
      else if (MEM[i - w] === 2) P.put(i, C.ink, 0.6);
      else if (VM[i]) P.put(i, C.vein);
      else if ((VM[i - w] || VM[i - 1]) && K[i] <= 1) { P.put(i, C.ink, 0.42); if (K[i] === 0 && D[i] < VEIN * 0.6) P.put(i, C.ink, 0.16); }
      else {
        if (fl(i - w - 1) || fl(i - 2 * w - 1) || fl(i - 2 * w)) P.put(i, C.ink, 0.5);                      // its shadow, down and right
        if (K[i] <= 1 && D[i] < VEIN * 0.6) P.put(i, C.ink, D[i] < ROOT * 0.8 ? 0.46 : D[i] < ROOT * 1.7 ? 0.3 : 0.16);   // the stone soaked dark round it, out along the joints
      }
    }
    // wet glints: on each big coil one or two pixels at the brightest point inside its rim
    brightest.forEach((b, o) => {
      if (!b || o === 0 || pieces[o - 1].mass || !pieces[o - 1].big && pieces[o - 1].z !== 3) return; const i = b[1]; P.put(i, C.glint);
      if (pieces[o - 1].r[2] >= 3.4) { const j = i + 1; if (OWN[j] === o && !seamAt(j)) P.put(j, C.lit); }
    });
    for (let i = w; i < n - w; i++) if (OWN[i] === 0 && !seamAt(i) && OWN[i - w] !== 0 && NY[i] < -0.3 && F[i] >= 4 && hash(i % w, (i / w) | 0, 31) < 0.06) P.put(i, C.glint, 0.7);
    // the pores: seams between two big coils, a slit of two or three pixels (baked as a dull coal; they glow live)
    const want = [0, 2, 4, 7][rot], pc = [];
    for (let i = w; i < n - w; i++) { const o = OWN[i]; if (o > 0 && pieces[o - 1].big && seamAt(i) && hash(i % w, (i / w) | 0, 41) < 0.08) pc.push(i); }
    for (let k = 0; k < pc.length * 4 && Y.pores.length < want; k++) {
      const i = pc[Math.floor(rng() * pc.length)], [X, Yy] = XY(i); if (Y.pores.some(p => Math.hypot(p.x - X, p.y - Yy) < 22)) continue;
      const px = [[X, Yy]]; let j = i;
      for (let s = 0; s < 2; s++) { const nb = [j - 1, j + 1, j - w, j + w].find(q => OWN[q] > 0 && seamAt(q) && !px.some(p => idx(p[0], p[1]) === q)); if (nb === undefined) break; j = nb; px.push(XY(j)); }
      for (const [x, y] of px) P.put(idx(x, y), C.ember[0]);
      Y.pores.push({ x: X, y: Yy, px, ph: rng() * TAU, sp: 0.8 + rng() * 0.7 });
    }
    // film slung between neighbouring ropes over the face: a dark skin from their tops, sagging between them, lit along its top
    for (const [ra, rb, ph] of Y.films) {
      const pa = bez(ra, 48), pb = bez(rb, 48), xAt = (pts, y) => { let b_ = pts[0]; for (const p_ of pts) if (Math.abs(p_[1] - y) < Math.abs(b_[1] - y)) b_ = p_; return b_[0]; };
      const y0 = Math.round(Math.max(ra.a[1], rb.a[1])) + 1, y1 = Math.round(Math.min(ra.b[1], rb.b[1]) - (ra.b[1] - ra.a[1]) * (0.35 + ph * 0.2));
      const xa = xAt(pa, y0), xb = xAt(pb, y0), lx = Math.min(xa, xb), rx = Math.max(xa, xb);
      for (let y = y0; y <= y1 + 6; y++) {
        const a = Math.round(Math.min(xAt(pa, y), xAt(pb, y))) + 2, b = Math.round(Math.max(xAt(pa, y), xAt(pb, y))) - 2;
        for (let x = a; x <= b; x++) {
          const u = (x - lx) / Math.max(1, rx - lx), hem = y1 + Math.round(Math.sin(clamp(u, 0, 1) * Math.PI) * 6); if (y > hem + 1) continue;
          const i = P.idx(x, y); if (i < 0 || P.k[i] !== 1 || OWN[i] >= 0) continue;
          P.put(i, y === hem + 1 ? C.ink : y === y0 || y === hem ? C.hem : C.film, y === hem + 1 ? 0.6 : y === y0 || y === hem ? 0.8 : 0.7);
        }
      }
    }
    P.commit(L);
    Y.P = null;                                                                  // (the window's pixels are not needed again)
  },
});
Corrupt.ROT = Corrupt.C;
for (const k of ['ink', 'sh', 'body', 'lit', 'rim', 'glint']) Corrupt.C[k + 'H'] = hexOf(Corrupt.C[k]);
// a blister: an oval of the flesh, shaded like the rest, a wet glint, swollen by s (0..2) as it breathes; the big ones have a
// coal at the heart that shows through its skin as it swells
const SACS = {};
function sacCanvas(r, s, plain) {
  const key = r + ':' + s + (plain ? 'p' : ''); if (SACS[key]) return SACS[key];
  const C = Corrupt.C, rx = r + 0.6 + s * 0.45, ry = r * 0.78 + 0.4 + s * 0.35, W_ = Math.ceil(rx) * 2 + 3, H_ = Math.ceil(ry) * 2 + 3, cx = (W_ - 1) / 2, cy = (H_ - 1) / 2;
  const cv = makeCanvas(W_, H_), c = cv.getContext('2d'), in_ = (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 0.97, P_ = (x, y, col) => { c.fillStyle = hexOf(col); c.fillRect(x, y, 1, 1); };
  for (let y = 0; y < H_; y++) for (let x = 0; x < W_; x++) {
    if (!in_(x, y)) { if (in_(x - 1, y) || in_(x + 1, y) || in_(x, y - 1) || in_(x, y + 1)) P_(x, y, C.ink); continue; }
    const nx = (x - cx) / rx, ny = (y - cy) / ry, d = -0.49 * nx - 0.67 * ny + 0.555 * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    P_(x, y, !in_(x, y - 1) && d > 0.4 ? C.rim : d > 0.78 ? C.lit : d < 0.15 || !in_(x, y + 1) ? C.sh : C.body);
  }
  P_(Math.round(cx - rx * 0.45), Math.round(cy - ry * 0.5), C.glint);
  if (r >= 3 && s >= 1 && !plain) { P_(Math.round(cx), Math.round(cy + 0.5), C.ember[s + 1]); if (s >= 2) P_(Math.round(cx) + 1, Math.round(cy + 0.5), C.ember[1]); }
  return (SACS[key] = cv);
}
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
    this.tipDraw = (c, ST, x, y) => { const N = ST.nodes, a = Math.atan2(N[N.length - 1].y - N[N.length - 2].y, N[N.length - 1].x - N[N.length - 2].x); this.drawMouth(c, x, y, ST.t < 1.8 ? 0.25 + 0.6 * Math.abs(Math.sin(ST.t * 5)) * (1 - ST.t / 1.8) : 0, a, 1, false); };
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
    // cocked (the tell): drawn back along the line it will strike down, like a snake: the body bowed out toward him, the neck
    // curled back over the root, the head high with the mouth opening on him; a small S to the side, and it trembles
    const cocked = (s, tt) => { const k = Math.min(1, tt / 0.18 + 0.15); return [L * (0.3 * Math.sin(Math.PI * s) * (1 - 0.4 * s) - 0.05 * s) * k + L * 0.42 * s * (1 - k), sd * L * 0.08 * Math.sin(TAU * s) * k + Math.sin(T * 47 + i * 1.3) * 0.7 * s * k, A.z + (H + 7) * Math.pow(s, 0.8) * k]; };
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
        if (s <= u) { const r = s / Math.max(u, 0.01), loop = sd * L * 0.14 * Math.max(0, 1 - u * 0.85) * Math.sin(Math.PI * r) * r; put(D * s, loop, A.z * Math.pow(1 - s, 2) + 2 + 6 * Math.sin(Math.PI * s) * (1 - u * 0.7), dir); }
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
        if (G.frame % 2 === 0 && this.S.m) { const S0 = this.S, C = { x: S0.x.slice(0, S0.m), y: S0.y.slice(0, S0.m), d: S0.d.slice(0, S0.m), q: S0.q.slice(0, S0.m), m: S0.m }; FX.ghost(c => drawTube(c, C, Math.floor(C.m * 0.35), C.m, WHIPGHOST, 1, WHIPDECO), 0.09); }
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
        // it lands: a moment's stop, the camera knocked the way it struck, his blood thrown on along the lash
        G.hitstop = Math.max(G.hitstop || 0, 5); Cam.shake(0.28); if (Cam.kick) Cam.kick(this.sdir, 3);
        Blood.spray(P.x, P.y, 12, this.sdir, 0.7, 12, 150); FX.ring(P.x, P.y - 10, 2, 14, 0.14, '#e8dcc8');
        this.landed = true;
      }
      return;
    }
  }
  release(G) { this.latched = false; if (this.state === 'latch') { this.state = 'recoil'; this.t = 0; } Corrupt.sfx('squelch', 1.2); const tip = this.nodes[this.n - 1]; Blood.spray(tip.x, tip.y, tip.z, rr(0, TAU), 1, 6, 80); }
  crackFX(G, tip) {
    const x = tip.x, y = tip.y - tip.z; Corrupt.sfx('crack'); Cam.shake(0.1);
    FX.ring(x, y, 1, 11, 0.16, '#ece4d4'); FX.spark(x, y, Math.atan2(this.oy - this.ty, this.ox - this.tx), 5, 170, '#e0d6c2');
    Light.flash(x, y, 22, '230,220,200', 0.08); FX.puff(this.tx, this.ty, 4, 30, null, '#4e4846');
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
    drawWhipTube(c, S, a, b, fl ? WHIPFLASH : WHIPPAL, this.side);
    if (!last) return;
    const x = S.x[S.m - 1], y = S.y[S.m - 1];
    if (this.state === 'stump' || this.state === 'retract') { drawCut(c, x, y, S.d[S.m - 1]); return; }
    if (this.trail.length > 1) {                                                     // the crack: a pale streak where the tip went
      for (let j = 1; j < this.trail.length; j++) {
        const [x0, y0] = this.trail[j - 1], [x1, y1] = this.trail[j], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
        c.globalAlpha = 0.25 + 0.5 * j / this.trail.length; c.fillStyle = j === this.trail.length - 1 ? '#f2ece0' : '#8e8880';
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

// a cut length of a wall tentacle is drawn the same way (ringed, the belly and its suckers), its mouth gasping as it writhes
{
  const draw0 = SeveredTentacle.prototype.draw;
  SeveredTentacle.prototype.draw = function (c) {
    if (this.pal !== WHIPPAL) return draw0.call(this, c);
    const S = this.S, f = clamp(1 - (this.t - TUNE.bodyLife) / 1.5, 0, 1); if (f < 1) c.globalAlpha = f;
    drawWhipTube(c, S, 0, S.m, WHIPPAL, this.side); drawCut(c, S.x[0], S.y[0], S.d[0]);
    if (this.tip) this.tip(c, this, S.x[S.m - 1], S.y[S.m - 1]);
    c.globalAlpha = 1;
  };
}

// the mouth of a tentacle's socket in the growth: a ring of lip drawn shut in creases, or opened on the wet red inside; fy
// squashes it (on a side wall it is seen edge on). Cached
const SPHS = {};
function sphincterCanvas(R, open, fy) {
  open = Math.round(open * 4) / 4; const key = [R, open, fy].join(); if (SPHS[key]) return SPHS[key];
  const W_ = Math.ceil(R) * 2 + 3, H_ = Math.ceil(R * fy) * 2 + 3, cx = (W_ - 1) / 2, cy = (H_ - 1) / 2, cv = makeCanvas(W_, H_), c = cv.getContext('2d'), M = MOUTHC, hide = M.lip;
  const P = (x, y, col) => { c.fillStyle = hexOf(col); c.fillRect(x, y, 1, 1); }, pol = (x, y) => { const dx = x - cx, dy = (y - cy) / fy; return [Math.hypot(dx, dy), Math.atan2(dy, dx), dx, dy]; };
  const lipW = lerp(R - 0.4, 1.5, open), inner = R - lipW;
  for (let y = 0; y < H_; y++) for (let x = 0; x < W_; x++) {
    const [r, th, dx, dy] = pol(x, y);
    if (r > R) { if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ey]) => pol(x + ex, y + ey)[0] <= R)) P(x, y, ROTC.ink); continue; }
    const lo = (-dx * 0.55 - dy * 0.75) / R;
    if (r > inner || open <= 0) {
      let t = lo > 0.45 ? 3 : lo > 0.05 ? 2 : lo > -0.45 ? 1 : 0;
      if (open > 0 && r < inner + 1.1) t = lo < -0.2 ? 2 : 0;
      if (Math.abs(angDiff(th, Math.round(th / (TAU / 7)) * TAU / 7)) * r < 0.5 && r < R - 0.8 && open < 0.8) t = 0;     // creases into the pucker
      P(x, y, hide[t]); continue;
    }
    P(x, y, r < inner * 0.45 ? M.throat : r < inner * 0.75 ? M.gum[0] : lo > 0.2 ? M.gum[2] : M.gum[1]);
  }
  if (open <= 0) P(Math.round(cx), Math.round(cy), M.throat);
  return (SPHS[key] = cv);
}

// where a tentacle roots: the bulge in the growth it sleeps in, the hole it leaves, the next one it grows
class WallRoot {
  constructor(room, s, cfg) {
    this.room = room; this.side = s.side; this.cfg = cfg; this.x = s.x; this.y = s.y; this.dead = false; this.gone = false; this.rest = 0; this.hole = 0; this.regrowT = 0; this.ph = bv(0, TAU);
    this.out = s.side === 'n' ? Math.PI / 2 : s.side === 'w' ? 0 : Math.PI;
    if (s.side === 'n') { this.ax = s.x; this.ay = s.y + 1; this.az = 9; } else { this.ax = s.x + (s.side === 'w' ? 2 : -2); this.ay = s.y; this.az = 4; }
    this.hx = 1; this.hy = 1; this.oy = 0; this.whip = null;
  }
  get y_() { return this.ay; }
  grow(G, now) { const T = this.whip = new WallWhip(this, this.cfg); if (now !== false) T.register(G); return T; }
  onCut(G, T) { }
  onGone(G, T) { this.whip = null; this.hole = 1; this.regrowT = rr(5, 7.5); }
  update(dt, G) {
    if (!this.whip) { this.regrowT -= dt; this.hole = Math.max(0, this.hole - dt / 4); if (this.regrowT <= 0) { this.grow(G); this.rest = 1.5; } }
    else { this.rest -= dt; this.whip.update(dt, G); }
  }
  // asleep: a sac swelling out of the growth with the socket drawn shut on it, breathing slowly, the coil inside turning under
  // its skin; stirring: it shudders and swells and the socket starts to open, wet and red. Out: the socket wide round its root.
  // Cut and gone: the socket gaping, closing slowly
  draw(c) {
    const T = this.whip, st = T ? T.state : 'gone', on = this.side === 'n', bx = on ? this.ax : this.ax + (this.side === 'w' ? 1 : -1), by = on ? this.ay - 1 - this.az : this.ay - 3;
    const out = T && st !== 'dormant' && st !== 'stir' && T.ext > 0.15, t = Game.time, fy = on ? 0.85 : 0.55;
    if (!out && (T || this.hole < 0.3)) {
      const stir = st === 'stir' ? T.t / 0.6 : 0, grow = T ? 1 : clamp(1 - this.hole / 0.3, 0, 1), br = 0.5 + 0.5 * Math.sin(t * 1.9 + this.ph);
      const jx = stir > 0 ? Math.round(Math.sin(t * 60) * stir * 1.2) : 0, r = Math.round(3 + 2 * grow), sv = clamp(Math.round(br * 1.6 + stir * 2), 0, 2);
      const sac = sacCanvas(r, sv, true), x = Math.round(bx) + jx, y = Math.round(by) - 2;
      c.drawImage(sac, x - (sac.width >> 1), y - (sac.height >> 1));
      // the coil inside, a lit ridge turning under the skin
      const a0 = t * 0.9 + this.ph; c.fillStyle = Corrupt.C.litH;
      for (let k = 0; k < 3; k++) { const a = a0 + k * 0.45; c.fillRect(x + Math.round(Math.cos(a) * (r - 1.5)), y + Math.round(Math.sin(a) * (r - 1.5) * 0.7), 1, 1); }
      const sp = sphincterCanvas(2.6, stir > 0.3 ? Math.min(1, (stir - 0.3) * 1.6) * 0.75 : 0, fy);
      c.drawImage(sp, x - (sp.width >> 1), y + 1 - (sp.height >> 1));
    } else if (out || this.hole > 0) {
      const sp = sphincterCanvas(4.2, out ? 1 : clamp(this.hole * 1.4, 0.25, 1), fy);
      c.drawImage(sp, Math.round(bx) - (sp.width >> 1), Math.round(by) - (sp.height >> 1));
    }
  }
}

// ------------------------------------------------------------------ the room, alive
class RotRoom {
  constructor(A, R, Y) {
    this.ground = true; this.R = R; this.Y = Y; this.rot = Y.rot; this.y = R.y0; this.cd = 0; this.clock = bv(0, 9);
    const rot = this.rot, cfg = { rot, n: 11 + rot * 2, len: [0, 72, 94, 118][rot], d0: 7 + Math.min(2, rot), d1: 4, hp: 2, mouth: 4.5 + rot * 0.5, reach: [0, 72, 94, 118][rot] * 0.9, dmg: 8 + rot * 2, rear: [0, 0.66, 0.6, 0.54][rot], crack: 0.24, lie: [0, 0.95, 0.8, 0.7][rot], latch: 0.55 };
    this.roots = Y.roots.map(s => new WallRoot(this, s, cfg));
    this.pores = (Y.pores || []).map(p => Object.assign({ f: { x: p.x, y: p.y, r: 16, col: '255,90,28', life: 0, max: 1 } }, p));
    this.sacs = Y.sacs || []; this.beats = Y.beats || [];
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
    // the pores' glow in the light map, kept alive while the room is near
    const on = this.near(60);
    for (const p of this.pores) { p.f.life = on ? 0.12 + 0.5 * this.poreK(p) : 0; if (on && !Light.flashes.includes(p.f)) Light.flashes.push(p.f); }
    return true;
  }
  poreK(p) { const v = 0.5 + 0.5 * Math.sin(Game.time * p.sp + p.ph); return v * v; }
  ropeFrame(k) {
    if (this.frames[k]) return this.frames[k];
    const b = this.rb, cv = makeCanvas(b.w, b.h), c = cv.getContext('2d'), u = k / this.NF;
    for (const r of this.ropes) {
      const S = { x: [], y: [], d: [], q: [], seg: [], m: 0 }, n = r.p.length;
      for (let j = 0; j < n; j++) {
        const s = j / (n - 1), pu = ((u + r.ph) % 1) * 1.3 - 0.15, bump = Math.exp(-(((s - pu) / 0.07) ** 2)), taper = Math.min(1, s * 6, (1 - s) * 6);
        S.x.push(r.p[j][0] - b.x); S.y.push(r.p[j][1] - b.y); S.d.push(Math.max(2, Math.round(r.d * (0.65 + 0.35 * taper) + bump * 2.2))); S.q.push(s * n);
      }
      // flat: the ink round it, a grey rim on its upper left, the body; no tube shading
      const C = Corrupt.ROT;
      for (let j = 0; j < n; j++) { const d = S.d[j]; c.drawImage(stamp(d + 2, hexOf(C.ink)), Math.round(S.x[j] - d / 2) - 1, Math.round(S.y[j] - d / 2) - 1); }
      for (let j = 0; j < n; j++) { const d = S.d[j]; c.drawImage(stamp(d, hexOf(C.rim)), Math.round(S.x[j] - d / 2), Math.round(S.y[j] - d / 2)); }
      for (let j = 0; j < n; j++) { const d = S.d[j]; c.drawImage(stamp(d - 1, hexOf(d >= 4 ? C.body : C.lit)), Math.round(S.x[j] - d / 2) + 1, Math.round(S.y[j] - d / 2) + 1); }
      S.m = n;
    }
    return (this.frames[k] = cv);
  }
  draw(c) {
    if (!this.near()) return;
    const t = Game.time;
    if (this.ropes.length) { const k = Math.floor((t / 2.4 * this.NF) % this.NF); c.drawImage(this.ropeFrame(k), this.rb.x, this.rb.y); }
    const C = Corrupt.C, px = (x, y, col) => { c.fillStyle = col; c.fillRect(x, y, 1, 1); };
    // the beat: a swelling that runs out along the big roots from the heap, every few seconds, dying away as it goes
    for (const b of this.beats) {
      const u = ((t / 3.4 + b.ph) % 1) * 1.6; if (u >= 1) continue;
      const N = b.pts.length, k = Math.floor(u * N), s = u < 0.75 ? 1 : 0;
      for (let j = Math.max(0, k - 2); j <= Math.min(N - 1, k + 2); j++) {
        const [x, y, dir, wd] = b.pts[j], e = Math.abs(j - k) <= 1 ? s : 0, lo = -(wd >> 1) - e, hi = wd - 1 - (wd >> 1) + e;
        for (let o = lo - 1; o <= hi + 1; o++) {
          const col = o === lo - 1 || o === hi + 1 ? C.inkH : o === lo ? C.rimH : o === hi ? C.shH : C.bodyH;
          if (dir === 2) px(x + o, y, col); else px(x, y + o, col);
        }
      }
    }
    // blisters that breathe
    for (const q of this.sacs) { const k = Math.floor(((t * 0.32 + q.ph / TAU) % 1) * 4), cv = sacCanvas(q.r, [0, 1, 2, 1][k]); c.drawImage(cv, q.x - (cv.width >> 1), q.y - (cv.height >> 1)); }
    // the pores: slow coals in the seams
    for (const p of this.pores) { const k = this.poreK(p), lv = 1 + Math.round(k * 3); p.px.forEach(([x, y], j) => px(x, y, hexOf(C.ember[Math.max(0, lv - (j === 0 ? 0 : 1))]))); }
    for (const r of this.roots) r.draw(c);
    for (const r of this.roots) if (r.whip) r.whip.drawShadow(c);
  }
}

// ------------------------------------------------------------------ putting it in a room
Object.assign(Corrupt, {
  // static parts (in a floor's paint pass) for every rotten room
  paint(A, F, L) { const t0 = performance.now(); for (const R of F.rooms || []) if (R.theme && R.theme.rot > 0) { try { this.paintRoom(A, R, L, this.rng(F, R)); } catch (e) { console.error('rot: room ' + R.id, e); } } this.paintMs = performance.now() - t0; },
  // living parts, and the static ones for any room the paint pass did not see
  build(A, F, rng) {
    Bile.attach(Game);
    for (const R of F.rooms || []) if (R.theme && R.theme.rot > 0) this.grow(A, R, this.rng(F, R));
  },
  rng(F, R) { return Gen.rng((F && F.seed !== undefined ? F.seed : 'lab') + ':rot:' + (F && F.depth || 0) + ':' + R.id); },
  grow(A, R, rng) {
    if (!R._rotPainted) this.paintRoom(A, R, null, rng);
    const Y = R._rot; if (!Y || Y.rot <= 0) return null;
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
  this.enterDungeon({ px: 480, py: 2860 }); this.label = 'TEST  rot'; this.sub = 'entry hall II ropes, film and membranes;  pillar room III swallowed;  long hall I veins, roots and pustules;  wall tentacles';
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
