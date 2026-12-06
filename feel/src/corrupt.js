// FEEL — corrupt: deep down the rooms rot. Black growth on the walls, and tentacles in it that come out and whip.
//   room.theme.rot 1  it has broken through in a few places at the foot of the walls: small heaps of it there, black roots
//                     along the nearest joints, veins in the mortar running on from them, a cluster of pustules
//                  2  heaps along the walls' feet, roots and veins out across the floor's joints, ropes of it down the far
//                     faces (they pump: a swelling runs down each, slowly) with dark film slung between, membranes across
//                     the corners
//                  3  the room half swallowed: the far faces gone under it block by block, big heaps at every foot and
//                     corner, the floor's mortar black with it far out
//   All of it follows the stone grid (Stone, in src/props.js) and is drawn as flat pixel art: a body tone, a shade under, a
//   dull violet rim along the top, an ink outline. Everything static is painted once into the floor's baked layers
//   (Gen.hooks.paint; for a hand-made room, Corrupt.dress paints straight into the arena), from a layout drawn from the floor's
//   seed. What lives (the pumping ropes, the tentacles) is one RotRoom per room in Game.hazards (Gen.hooks.build).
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
    const rot = (R.theme && R.theme.rot) || 0, P = new RotPaint(A, R.x0 - 20, R.y0 - 28, R.x1 + 20, R.y1 + 20), S = this.survey(P, R), L = { rot, P, ropes: [], films: [], roots: [], breaks: [] };
    const doors = (R.doors || []).map(d => ({ x: d.x, y: d.y }));
    const nearDoor = (x, y, m) => doors.some(d => Math.hypot(d.x - x, d.y - y) < m);
    L.nearDoor = nearDoor;
    // stretches of face with one top (the far wall, and the south faces of pillars)
    const runs = []; let cur = null;
    for (const f of S.fc.slice().sort((a, b) => a.top - b.top || a.x - b.x)) { if (cur && f.x === cur.x1 && Math.abs(f.top - cur.top) <= 2) { cur.x1 = f.x + 1; cur.cols.push(f); } else { cur = { x0: f.x, x1: f.x + 1, top: f.top, foot: f.foot, cols: [f] }; runs.push(cur); } }
    const far = runs.filter(r => r.x1 - r.x0 >= 24), footAt = (r, x) => r.cols[clamp(Math.round(x) - r.x0, 0, r.cols.length - 1)].foot;
    const feet = S.feet;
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
    if (R.kind === 'entry') want = 0; else if (['traps', 'crusher', 'chasm', 'landing', 'key'].includes(R.kind)) want = Math.min(want, rot >= 3 ? 2 : 1);      // (none where he comes in; few where the floor is already deadly)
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
// The growth is laid over the stone grid (Stone, in src/props.js) the way the moss is: it spreads from where it broke through
// (cracks at the foot of the walls, the corners, the tentacles' roots) along the mortar. Far out it is only veins in the
// joints; nearer, the joints swell into black roots; at the breaks it heaps into masses cut from designed lobed shapes (on a
// far wall swallowed at rot 3, block by block). Shaded flat: a body tone, a shade under, a dull violet rim along the top, a
// clean ink outline and a cast shadow on the stone; a few creases inside, never a highlight per lump. Membranes span the
// corners; pustules sit in small clusters at the edges of the masses.
Object.assign(Corrupt, {
  ROT: { ink: [6, 5, 9], sh: [14, 11, 20], body: [26, 20, 36], lit: [40, 32, 54], rim: [84, 64, 108], vein: [26, 18, 34], film: [16, 12, 22], filmHi: [52, 40, 70] },
  // masses: lobed heaps, [rows]; folded onto their own side at a wall's foot (row 0 against the wall). Small to big
  LOBES: [
    ['xxxxxx', 'xxxxx.', '.xxx..'],
    ['xxxxxxxxx', 'xxxxxxxxx', '.xxxxxxx.', '..xxxx...'],
    ['xxxxxxxxxxxxx', 'xxxxxxxxxxxxx', 'xxxxxxxxxxxxx', '.xxxxxxxxxxx.', '.xxxxx.xxxxx.', '..xxx...xxx..'],
    ['xxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxx', '.xxxxxxxxxxxxxxx.', '.xxxxxxx.xxxxxxx.', '..xxxxx...xxxxx..', '...xxx.....xxx...'],
    ['xxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxx', '.xxxxxxxxxxxxxxxxxxxxx', '.xxxxxxxxxxxxxxxxxxxx.', '..xxxxxxxxx.xxxxxxxx..', '..xxxxxxx....xxxxxx...', '...xxxxx......xxxx....', '....xxx........xx.....'],
  ],
  // pustules in clusters ('b' the skin, 'p' the pus, 'P' the one bright point on the biggest)
  PUS: [
    ['.pp...', 'pPbb.p', 'pbb.pb', '.bb...'],
    ['..pp.', '.pPbp', '.pbbb', 'pb.b.', 'b....'],
    ['pp.pp', 'pbbPb', '.b.bb'],
    ['.pp..p', 'pPbbpb', 'pbb.b.', '.b.pp.', '...bb.'],
  ],
  // creases inside a mass
  FOLDS: ['................', '..rr............', '.r..s...........', '.s..........rr..', '...........r..s.', '.......rrr......', '......r...s.....', '......s.........', '................', '.rr.............', 'r..s......rr....', '.........r..s...', '................', '................'],
  paintRoom(A, R, L, rng) {
    if (R._rotPainted) return; R._rotPainted = true;
    const Y = R._rot || (R._rot = this.layout(A, R, rng)); if (Y.rot <= 0) return;
    const P = Y.P, w = P.w, h = P.h, n = w * h, rot = Y.rot, X0 = P.x0, Y0 = P.y0, C = this.ROT;
    const ST = Stone.read(w, h, (x, y) => P.k[y * w + x], i => P.base[i * 3] * 0.3 + P.base[i * 3 + 1] * 0.59 + P.base[i * 3 + 2] * 0.11), { K, J, E, Adj, lab, B } = ST;
    const ok = i => K[i] <= 2 && !(K[i] === 2 && P.dist[i] > 9);
    const hash = (a, b, s) => Props.hash(a, b, (R.x0 | 0) * 7 + s);
    const doorAt = (x, y, m) => Y.nearDoor(x, y, m);
    // ---- the spread: from the breaks and the tentacles' roots; at rot 2 and 3 also from every wall's foot, unevenly
    const seeds = [], idx = (x, y) => { x = Math.round(x) - X0; y = Math.round(y) - Y0; return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x; };
    const near = (x, y, m, f) => { for (let d = 0; d <= m; d++) for (let a = -d; a <= d; a++) for (const [px, py] of [[x + a, y - d], [x + a, y + d], [x - d, y + a], [x + d, y + a]]) { const i = idx(px, py); if (i >= 0 && f(i)) return i; } return -1; };
    for (const b of (Y.breaks || []).concat(Y.roots)) { const i = near(b.x, b.y, 6, i => E[i] && K[i] <= 2); if (i >= 0) seeds.push([i, 0]); }
    if (rot >= 2) for (let i = 0; i < n; i++) if (Adj[i] && K[i] <= 1) {
      const X = X0 + i % w, Yy = Y0 + ((i / w) | 0); if (doorAt(X, Yy, 34)) continue;
      const c = hash(X >> 4, Yy >> 4, 3); seeds.push([i, rot >= 3 ? (c < 0.45 ? 0 : c < 0.75 ? 8 : 20) : c < 0.25 ? 4 : c < 0.5 ? 16 : 60]);
    }
    const D = Stone.spread(w, h, seeds, j => K[j] > 2 ? 0 : E[j] ? 1 : 5, 240);
    const VEIN = [0, 24, 38, 60][rot], ROOT = [0, 12, 20, 30][rot], MASS = [0, 12, 18, 30][rot];
    const M = new Uint8Array(n);                                       // 1 flesh, 2 a vein in the mortar, 3 membrane
    // veins far out, in the mortar only, in runs with gaps; roots near: the joint and a pixel either side of it
    const runH = Grow.profile(w, Grow.MOUNDS, rng, [1, 7]), runV = Grow.profile(h, Grow.MOUNDS, rng, [1, 7]);
    for (let i = w; i < n - w; i++) {
      if (!E[i] || !ok(i) || D[i] >= VEIN) continue;
      const X = X0 + i % w, Yy = Y0 + ((i / w) | 0); if (doorAt(X, Yy, 26)) continue;
      const along = E[i - 1] || E[i + 1] ? runH[i % w] : runV[(i / w) | 0];
      if (D[i] < ROOT * 0.35) { M[i] = 1; const hz = E[i - 1] || E[i + 1]; for (const j of hz ? [i - w, i + w] : [i - 1, i + 1]) if (ok(j) && K[j] === K[i] && !M[j]) M[j] = 1; }
      else if (D[i] < ROOT) M[i] = 5;
      else if (along || D[i] < VEIN * 0.5) M[i] = 2;
    }
    // masses at the breaks and wherever the spread is thickest, biggest first, a little apart
    const sites = [];
    for (let i = w; i < n - w; i++) { if (!E[i] || !ok(i) || D[i] >= (Adj[i] ? MASS : MASS * 0.4)) continue; const X = X0 + i % w, Yy = Y0 + ((i / w) | 0); if (doorAt(X, Yy, 30)) continue; sites.push([D[i] + hash(X, Yy, 4) * 5, i]); }
    sites.sort((a, b) => a[0] - b[0]);
    const placed = [], LO = this.LOBES;
    for (const [c, i] of sites) {
      const k = K[i], si = Math.min(LO.length - 1, Math.floor((MASS - c) / 6) + (Adj[i] ? 1 : 0) + (rot >= 3 ? 1 : 0)); if (si < 0) continue;
      const x = i % w, y = (i / w) | 0, sp = [5, 8, 12, 16, 20][si] * (1 + hash(x, y, 5) * 0.9) * (rot >= 3 ? 0.8 : 1);
      if (placed.some(([px, py, ps, pk]) => pk === k && Math.abs(px - x) < Math.max(sp, ps) && Math.abs(py - y) < Math.max(sp, ps) * 0.7)) continue;
      placed.push([x, y, sp, k]);
      const horiz = Adj[i] ? (K[i - w] !== k || K[i + w] !== k) : (E[i - 1] && E[i + 1]) || !(E[i - w] && E[i + w]);
      const own = Adj[i] ? (horiz ? (K[i - w] !== k ? 1 : -1) : (K[i - 1] !== k ? 1 : -1)) : 0, rows = LO[si], flip = hash(x, y, 6) < 0.5;
      for (let r = 0; r < rows.length; r++) for (let q = 0; q < rows[r].length; q++) {
        if (rows[r][q] !== 'x') continue;
        const a_ = (flip ? rows[r].length - 1 - q : q) - (rows[r].length >> 1), rr_ = own ? r * own : r - (rows.length >> 1) + (r % 2 ? 0 : 0);
        const tx = horiz ? x + a_ : x + rr_, ty = horiz ? y + rr_ : y + a_; if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) continue;
        const j = ty * w + tx; if (K[j] === k && ok(j) && !doorAt(X0 + tx, Y0 + ty, 24)) M[j] = 1;
      }
    }
    // rot 3: the far faces go under, block by block from the foot up, with a block or two of stone still showing
    if (rot >= 3) {
      const bw = new Uint16Array(B.length).fill(65535);
      for (let i = 0; i < n; i++) if (E[i] && D[i] < 65535) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && lab[j] >= 0 && D[i] < bw[lab[j]]) bw[lab[j]] = D[i];
      for (let i = 0; i < n; i++) { const b = lab[i] >= 0 ? B[lab[i]] : null; if (!b || b.k !== 1 || b.x1 - b.x0 > 48 || b.y1 - b.y0 > 30 || bw[b.id] > 40 || hash(b.x0 + X0, b.y0 + Y0, 7) > 0.8 || doorAt(X0 + i % w, Y0 + ((i / w) | 0), 30)) continue; M[i] = 1; }
      for (let i = w; i < n - w; i++) if (J[i] && K[i] === 1 && ((M[i - 1] === 1 && M[i + 1] === 1) || (M[i - w] === 1 && M[i + w] === 1))) M[i] = 1;
    }
    // membranes across the corners: a skin stretched from wall to wall (over the far wall's corners, down from the cornice), taut
    // strands of it, a wet rim along its free edge
    if (rot >= 2) for (const cn of R.corners || []) {
      if (doorAt(cn.x, cn.y, 44)) continue;
      let wx = Math.round(cn.x); while (Math.abs(wx - cn.x) < 40 && P.kind(wx - cn.sx, cn.y) === 0) wx -= cn.sx;
      let wy = Math.round(cn.y); while (Math.abs(wy - cn.y) < 80 && [0, 1].includes(P.kind(wx + cn.sx, wy - cn.sy))) wy -= cn.sy;
      const S_ = rot >= 3 ? 22 : 16, SY = cn.sy > 0 ? S_ * 1.7 : S_;
      for (let dy = 0; dy < SY; dy++) for (let dx = 0; dx < S_; dx++) {
        const u = dx / S_ + dy / SY; if (u > 1) continue;
        const j = idx(wx + dx * cn.sx, wy + dy * cn.sy); if (j < 0 || K[j] > 1 || M[j] === 1) continue;
        const strand = u > 0.25 && (Math.abs(dx / S_ - dy / SY * 0.6) < 0.5 / S_ || Math.abs(dx / S_ * 0.5 - dy / SY) < 0.6 / SY);
        M[j] = strand ? 1 : u > 1 - 1.3 / S_ ? 4 : 3;
      }
    }
    // ---- shade it
    const tex = (X, Yy) => { const F = this.FOLDS, r = F[((Yy % F.length) + F.length) % F.length]; return r[((X % r.length) + r.length) % r.length]; };
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = M[i]; if (!ok(i)) continue;
      const fl = j => M[j] === 1;
      if (m === 1) {
        const top = !fl(i - w), left = !fl(i - 1), bot = !fl(i + w), right = !fl(i + 1);
        const tc = tex(X0 + x, Y0 + y);
        let c = top ? C.rim : left ? C.lit : bot ? C.sh : right ? C.sh : J[i] ? C.sh : tc === 's' ? C.sh : tc === 'r' ? C.lit : C.body;
        if (top && (!fl(i - w + 1) && !fl(i - w - 1)) && bot) c = C.lit;                       // (a thin root: no rim on its one row)
        P.put(i, c);
      } else if (m === 2) P.put(i, C.vein, 0.9);
      else if (m === 3 || m === 4) P.put(i, m === 4 ? C.filmHi : C.film, m === 4 ? 0.85 : 0.72);
      else {
        // the ink round the flesh, and its shadow on the stone under and to the right of it
        if (fl(i - 1) || fl(i + 1) || fl(i - w) || fl(i + w)) P.put(i, C.ink);
        else if (fl(i - w - 1) || fl(i - 2 * w) || fl(i - w)) P.put(i, C.ink, 0.45);
      }
    }
    // pustules in small clusters at the edges of the masses
    const pusAt = []; for (let i = 2 * w; i < n - 2 * w; i++) if (M[i] === 1 && M[i - w] !== 1 && M[i + w] === 1 && M[i + 2 * w] === 1 && M[i - 1] === 1 && M[i + 1] === 1) pusAt.push(i);
    const np = Math.round(pusAt.length * [0, 0.05, 0.035, 0.03][rot]), U = ROTC.pus, PC = { b: U[1], p: U[2], P: U[3] }, put = [];
    for (let k = 0; k < np; k++) {
      const i = pusAt[Math.floor(rng() * pusAt.length)], x = i % w, y = (i / w) | 0; if (put.some(([a, b]) => Math.abs(a - x) < 9 && Math.abs(b - y) < 7)) continue; put.push([x, y]);
      const g = this.PUS[Math.floor(rng() * this.PUS.length)], ox = x - 2, oy = y - 1, cells = new Set();
      g.forEach((row, r) => { for (let q = 0; q < row.length; q++) if (row[q] !== '.') cells.add((oy + r) * w + ox + q); });
      for (const c of cells) for (const j of [c - 1, c + 1, c - w, c + w]) if (!cells.has(j) && ok(j)) P.put(j, C.ink);
      g.forEach((row, r) => { for (let q = 0; q < row.length; q++) if (row[q] !== '.') { const j = (oy + r) * w + ox + q; if (ok(j)) P.put(j, PC[row[q]]); } });
    }
    // film slung between neighbouring ropes over the face: a flat dark skin from their tops, sagging between them, wet along its
    // top edge and dark along its sagging hem
    for (const [ra, rb, ph] of Y.films) {
      const pa = bez(ra, 48), pb = bez(rb, 48), xAt = (pts, y) => { let best = pts[0]; for (const p_ of pts) if (Math.abs(p_[1] - y) < Math.abs(best[1] - y)) best = p_; return best[0]; };
      const y0 = Math.round(Math.max(ra.a[1], rb.a[1])) + 1, y1 = Math.round(Math.min(ra.b[1], rb.b[1]) - (ra.b[1] - ra.a[1]) * (0.35 + ph * 0.2));
      const xa = xAt(pa, y0), xb = xAt(pb, y0), lx = Math.min(xa, xb), rx = Math.max(xa, xb);
      for (let y = y0; y <= y1 + 6; y++) {
        const a = Math.round(Math.min(xAt(pa, y), xAt(pb, y))) + 2, b = Math.round(Math.max(xAt(pa, y), xAt(pb, y))) - 2;
        for (let x = a; x <= b; x++) {
          const u = (x - lx) / Math.max(1, rx - lx), hem = y1 + Math.round(Math.sin(clamp(u, 0, 1) * Math.PI) * 6); if (y > hem) continue;
          const i = P.idx(x, y); if (i < 0 || P.k[i] !== 1 || M[i] === 1) continue;
          P.put(i, y === y0 ? C.filmHi : y === hem ? C.ink : C.film, y === y0 ? 0.85 : y === hem ? 0.8 : 0.66);
        }
      }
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

// the bulge a sleeping tentacle makes in the growth: a heap drawn like the rest of it (flat tones, the violet rim, ink round
// it), in three swells; split along a raw seam when it is about to tear. Cached
const BULGES = {}, BULGE_ROWS = [
  ['...xxxx....', '.xxxxxxxx..', 'xxxxxxxxxx.', 'xxxxxxxxxxx', '.xxxxxxxxx.', '..xxxxxxx..'],
  ['....xxxxx....', '..xxxxxxxxx..', '.xxxxxxxxxxx.', 'xxxxxxxxxxxxx', 'xxxxxxxxxxxxx', '.xxxxxxxxxxx.', '..xxxxxxxxx..', '....xxxxx....'],
  ['.....xxxxx.....', '...xxxxxxxxx...', '.xxxxxxxxxxxxx.', 'xxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxx', '.xxxxxxxxxxxxx.', '..xxxxxxxxxxx..', '....xxxxxxx....'],
];
function bulgeCanvas(k, split) {
  const key = k + (split ? 's' : ''); if (BULGES[key]) return BULGES[key];
  const rows = BULGE_ROWS[k], h = rows.length, w = rows[0].length, cv = makeCanvas(w + 2, h + 2), c = cv.getContext('2d'), C = Corrupt.ROT;
  const in_ = (x, y) => y >= 0 && y < h && x >= 0 && x < w && rows[y][x] === 'x', px = (x, y, col) => { c.fillStyle = hexOf(col); c.fillRect(x + 1, y + 1, 1, 1); };
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (!in_(x, y) && (in_(x - 1, y) || in_(x + 1, y) || in_(x, y - 1) || in_(x, y + 1))) px(x, y, C.ink);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (in_(x, y)) {
    let col = !in_(x, y - 1) ? C.rim : !in_(x - 1, y) ? C.lit : !in_(x, y + 1) || !in_(x + 1, y) ? C.sh : C.body;
    if (y === (h >> 1) + 1 && x > 2 && x < w - 4 && (x + y) % 5 === 0) col = C.sh;                       // a crease or two
    px(x, y, col);
  }
  if (split) { const y = h >> 1; for (let x = 3; x < w - 3; x++) px(x, y + ((x * 7) % 3 === 0 ? 1 : 0), x % 3 ? ROTC.raw[1] : ROTC.raw[2]); }
  return (BULGES[key] = cv);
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
  // the bulge (asleep, stirring), or the torn hole it came out of
  draw(c) {
    const T = this.whip, st = T ? T.state : 'gone', on = this.side === 'n', bx = on ? this.ax : this.ax + (this.side === 'w' ? 1 : -1), by = on ? this.ay - 1 - this.az : this.ay - 3;
    const out = T && st !== 'dormant' && st !== 'stir' && T.ext > 0.15, t = Game.time;
    if (!out && (T || this.hole < 0.3)) {
      const stir = st === 'stir' ? T.t / 0.6 : 0, grow = T ? 1 : clamp(1 - this.hole / 0.3, 0, 1), sw = (1 + 0.06 * Math.sin(t * 2.2 + this.ph) + stir * 0.35) * (0.4 + 0.6 * grow);
      const jx = stir > 0 ? Math.round(Math.sin(t * 60) * stir * 1.2) : 0, cv = bulgeCanvas(sw < 0.7 ? 0 : sw < 1.04 ? 1 : 2, stir > 0.45);
      c.drawImage(cv, Math.round(bx) - (cv.width >> 1) + jx, Math.round(by) - cv.height + 5);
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
      // flat: the ink round it, a dull violet rim on its upper left, the body; no tube shading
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
    for (const r of this.roots) r.draw(c);
    for (const r of this.roots) if (r.whip) r.whip.drawShadow(c);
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
