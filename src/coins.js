// FEEL — coins: found on the floor, in chests, on the dead; spent at the shopkeeper (src/shop.js), and later between runs.
// In a run the purse lives on Game.run (it carries from floor to floor); in the lab and the tests it is a plain number here.
//   Coins.n, add(k), can(k), spend(k)      the purse
//   Coins.drop(x, y, k, o)                 k worth of coins burst out of (x, y) (o: { z: height they start at, spread: 0..1 }):
//     small gold (worth 5) and bronze (worth 1) pieces, three or four pixels, a lit edge, that fly out in an arc, bounce and
//     ring, spin (their face, three-quarters, the edge) as they go, settle flat and glint now and then. When he comes near
//     they're pulled in to him, each with a chink (pitched up as a run of them comes in, never too many at once), and the
//     purse on the HUD ticks up. Anyone may call it.
'use strict';

const Coins = {
  lab: 0,
  get n() { return Game.run ? (Game.run.coins || 0) : this.lab; },
  set n(v) { v = Math.max(0, Math.floor(v)); if (Game.run) Game.run.coins = v; else this.lab = v; },
  add(k) { this.n = this.n + k; return this.n; },
  can(k) { return this.n >= k; },
  spend(k) { if (!this.can(k)) return false; this.n = this.n - k; return true; },

  list: [], field: null, streak: 0, streakT: 0, chinkT: 0, found: 0, MAX: 260,
  GOLD: 5,
  // throw k worth of coins out of (x, y): gold for the fives, bronze for the rest (a big sum keeps to about forty pieces)
  drop(x, y, k, o = {}) {
    k = Math.max(0, Math.round(k)); if (!k || typeof Game === 'undefined' || !Game.arena) return;
    this.fieldOf(Game.arena);
    let gold = Math.floor(k / this.GOLD), bronze = k - gold * this.GOLD;
    const pieces = []; for (let i = 0; i < gold; i++) pieces.push(this.GOLD); for (let i = 0; i < bronze; i++) pieces.push(1);
    while (pieces.length > 40) { const a = pieces.pop(); pieces[pieces.length - 1] += a; }             // (a pile: fewer, heavier coins)
    const spread = o.spread === undefined ? 1 : o.spread, z0 = o.z === undefined ? 8 : o.z;
    for (let i = 0; i < pieces.length; i++) {
      const a = rr(0, TAU), v = rr(24, 78) * spread + 10, gold_ = pieces[i] >= this.GOLD;
      this.list.push({ x, y, z: z0 + rr(0, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: rr(110, 190) * (0.75 + 0.25 * spread), val: pieces[i], gold: gold_,
        spin: rr(10, 18) * (rnd() < 0.5 ? -1 : 1), ph: rr(0, 4), t: -i * 0.012, rest: false, bounces: 0, glint: rr(0, 3), pull: false });
    }
    while (this.list.length > this.MAX) { const c = this.list.shift(); const d = this.list[0]; if (d) d.val += c.val; }
    if (pieces.length) Knight.snd('coinBurst', 1, () => { for (let i = 0; i < Math.min(4, pieces.length); i++) this.chinkSynth(rr(0.9, 1.15), i * 0.05, 0.6); });
  },
  // the field of the current arena (rides in Game.hazards: shadows on the floor, coins in the depth sort)
  fieldOf(A) {
    if (this.field && this.field.A === A) { if (!Game.hazards.includes(this.field)) Game.hazards.push(this.field); return this.field; }
    this.list = []; this.field = new CoinField(A); Game.hazards.push(this.field); return this.field;
  },
  // a chink with no recorded take: two thin high tones, the ring of the metal
  chinkSynth(p, delay = 0, vol = 1) {
    Audio2.tone({ dur: 0.07, f0: 2500 * p, f1: 2420 * p, type: 'triangle', vol: 0.035 * vol, verb: 0.3, delay });
    Audio2.tone({ dur: 0.14, f0: 3720 * p, f1: 3690 * p, type: 'sine', vol: 0.018 * vol, verb: 0.35, delay: delay + 0.004 });
  },
  chink() {
    if (this.chinkT > 0) return;                                   // (throttled: a flood of coins is a run of chinks, not a roar)
    this.chinkT = 0.045; this.streak = Math.min(14, this.streak + 1); this.streakT = 0.5;
    const p = 1 + this.streak * 0.035;
    Knight.snd('coin', p, () => this.chinkSynth(p));
  },
  update(G, dt) {
    const P = G.player, A = G.arena; this.chinkT -= dt; if ((this.streakT -= dt) <= 0) this.streak = 0;
    for (const c of this.list) {
      c.t += dt; if (c.t < 0) continue;
      const d = P && P.alive ? Math.hypot(P.x - c.x, (P.y - c.y) * 1.2) : 1e9;
      if (!c.pull && ((c.rest && c.t > 0.5) || c.t > 1.6) && d < 40 + (P.r || 6)) c.pull = true;     // near him (once it has come down): pulled in
      if (c.pull && P && P.alive) {
        const dx = P.x - c.x, dy = P.y - c.y, L = Math.hypot(dx, dy) || 1, sp = Math.min(260, 70 + (c.pt = (c.pt || 0) + dt) * 520);
        c.vx = damp(c.vx, dx / L * sp, 14, dt); c.vy = damp(c.vy, dy / L * sp, 14, dt); c.z = damp(c.z, 10, 8, dt); c.vz = 0; c.rest = false;
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (L < 6) { c.gone = true; this.add(c.val); this.found += c.val; this.chink(); if (typeof UI !== 'undefined') UI.purseT = 0; this.firstHint(); }
        continue;
      }
      if (c.rest) { c.glint -= dt; if (c.glint < 0) c.glint = rr(2.2, 4.5); continue; }
      c.vz -= 560 * dt; c.z += c.vz * dt;
      const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
      if (A.blocked(nx, ny, 1)) { if (A.blocked(nx, c.y, 1)) c.vx *= -0.4; if (A.blocked(c.x, ny, 1)) c.vy *= -0.4; } else { c.x = nx; c.y = ny; }
      c.ph += c.spin * dt;
      if (c.z <= 0) {
        c.z = 0;
        if (A.pitNear && A.pitNear(c.x, c.y, 0)) { c.gone = true; continue; }                   // (into the drop)
        if (c.vz < -70 && c.bounces < 3) {
          c.vz *= -0.42; c.vx *= 0.6; c.vy *= 0.6; c.spin *= 0.6; c.bounces++;
          if (c.bounces === 1 && rnd() < 0.5 && this.chinkT <= 0) { this.chinkT = 0.03; Knight.snd('coinBounce', rr(0.95, 1.2), () => this.chinkSynth(rr(1.05, 1.3), 0, 0.45)); }
        } else { c.vz = 0; c.vx *= Math.pow(0.002, dt); c.vy *= Math.pow(0.002, dt); c.spin *= Math.pow(0.01, dt);
          if (Math.hypot(c.vx, c.vy) < 6) { c.rest = true; c.vx = c.vy = 0; c.ph = 0; if (A.blocked(c.x, c.y, 1)) this.unstick(A, c); } }
      }
    }
    this.list = this.list.filter(c => !c.gone);
  },
  unstick(A, c) { for (let r = 2; r < 60; r += 2) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r; if (!A.blocked(x, y, 2)) { c.x = x; c.y = y; return; } } },
  firstHint() {
    if (this.hinted || typeof UI === 'undefined' || !UI.toast || Game.manual) return;
    this.hinted = true; UI.toast('coin', 'COINS', 'SPEND THEM WITH THE KEEPER');
  },
  // the pictures: a coin seen spinning (face, three-quarters, edge), and lying flat; gold and bronze; a lit upper-left rim
  PAL: { gold: ['#fff2c0', '#f2cf6a', '#c79f4e', '#8a672a', '#3a2610'], bronze: ['#ffd8b0', '#e09a5c', '#b0683a', '#6e3c1e', '#2e160c'] },
  ART: {
    face: ['.ab.', 'abcd', 'bccd', '.dd.'],
    three: ['ab.', 'bc.', 'bcd', '.d.'],
    edge: ['a', 'b', 'c', 'd'],
    flat: ['.abb.', 'abccd', '.cdd.'],
  },
  sprite(kind, gold) {
    const key = kind + (gold ? 'g' : 'b'), C = this._spr || (this._spr = {}); if (C[key]) return C[key];
    const rows = this.ART[kind], P = this.PAL[gold ? 'gold' : 'bronze'], w = rows[0].length, h = rows.length, cv = makeCanvas(w + 2, h + 2), c = cv.getContext('2d');
    const m = { a: P[1], b: P[2], c: P[2], d: P[3] };
    // the ink: a dark rim below and to the right only (the light comes from the upper left; a full outline makes them mud)
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== '.') { c.fillStyle = P[4]; c.fillRect(x + 2, y + 1, 1, 1); c.fillRect(x + 1, y + 2, 1, 1); } });
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== '.') { c.fillStyle = r[x] === 'c' ? (gold ? '#b48a3e' : '#9a5a30') : m[r[x]]; c.fillRect(x + 1, y + 1, 1, 1); } });
    if (kind === 'face' || kind === 'flat') { c.fillStyle = P[0]; c.fillRect(2, 1, 1, 1); }            // the glint point on the lit rim
    return (C[key] = { cv, w: w + 2, h: h + 2 });
  },
};

// the coins of one arena: their shadows on the floor, and each coin in the depth sort by where it lies
class CoinField {
  constructor(A) { this.A = A; this.ground = true; this.y = 0; }
  update(dt, G) { if (G.arena !== this.A) return false; Coins.update(G, dt); return true; }
  draw(c) {
    c.fillStyle = 'rgba(8,6,14,0.45)';
    for (const q of Coins.list) if (q.t >= 0 && !q.pull) { const w = q.z > 6 ? 1 : 2; c.fillRect(Math.round(q.x) - w + 1, Math.round(q.y), w * 2, 1); }
  }
  items(G, c, list) {
    for (const q of Coins.list) if (q.t >= 0) list.push([q.y, () => this.drawCoin(c, q, G.time)]);
  }
  drawCoin(c, q, t) {
    let kind = 'flat';
    if (!q.rest) { const f = ((Math.floor(q.ph) % 4) + 4) % 4; kind = f === 0 ? 'face' : f === 2 ? 'edge' : 'three'; }
    const s = Coins.sprite(kind, q.gold), x = Math.round(q.x) - (s.w >> 1), y = Math.round(q.y - q.z) - s.h + 1;
    c.drawImage(s.cv, x, y);
    // a glint now and then on a coin lying still, and a flash as a spinning one turns its face up
    if (q.rest && q.glint < 0.18) { const R = q.glint < 0.06 || q.glint > 0.12 ? 1 : 2, gx = x + 2, gy = y + 1; c.fillStyle = q.gold ? '#fff2c0' : '#ffd8b0'; c.fillRect(gx - R, gy, R * 2 + 1, 1); c.fillRect(gx, gy - R, 1, R * 2 + 1); c.fillStyle = '#ffffff'; c.fillRect(gx, gy, 1, 1); }
    else if (kind === 'face' && !q.pull) { c.fillStyle = '#ffffff'; c.fillRect(x + 2, y + 1, 1, 1); }
  }
}

// a new arena: the old floor's coins are gone (what he picked up stays in the purse)
{
  const setup0 = Game.setup;
  Game.setup = function (o) { setup0.call(this, o); Coins.list = []; Coins.field = null; Coins.streak = 0; };
  const update0 = Game.update;
  Game.update = function (dt) { const F = Coins.field; if (F && F.A === this.arena && this.hazards && !this.hazards.includes(F) && Coins.list.length) this.hazards.push(F); return update0.call(this, dt); };
}

// coins: a purse's worth thrown out in front of him, then a chest's, a boss's pile; he walks through them and they come in
TESTS.coins = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2600, seed: 41 }); this.showItems = true; this.showPurse = true;
  this.label = 'TEST  coins'; this.sub = 'coins burst, bounce, spin and settle, glint, and are pulled in with a chink as he walks by';
  const P = this.player;
  this.scriptTick = t => {
    aimAt(P.x, P.y - 40);
    at(0.3, 'a', () => Coins.drop(430, 2560, 9, { z: 10 }));
    at(1.2, 'b', () => Coins.drop(540, 2550, 24, { z: 14 }));
    at(2.2, 'c', () => Coins.drop(480, 2520, 60, { z: 20 }));
    if (t < 4) S.move = { x: 0, y: 0 };
    else if (t < 6) goTo(430, 2560, 2); else if (t < 8) goTo(540, 2550, 2); else if (t < 10) goTo(480, 2520, 2); else S.move = { x: 0, y: 0 };
  };
};
