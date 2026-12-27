// FEEL — the javelins as things he owns: getting them back off the dead, and the tests.
// (The count, the throw, the bundle on his back and the javelin itself are in src/player.js.)
'use strict';

// A javelin lodged in a body goes down with the corpse: the body's death draws it into the falling body's picture
// (Gore.withJavelins). That picture is the only copy of it. Here the corpse is remembered as holding it, so the knight can
// take it back: he walks over the body and pulls it out (the body is redrawn without it); and if the body fades away with
// it still in, the javelin is left lying on the floor there.
{
  const withJ = Gore.withJavelins, gib = Gore.gib;
  Gore.withJavelins = function (p, stuck) { const q = withJ.call(this, p, stuck); q.jav = { bare: p.spr, stuck: stuck.slice(), pad: (q.spr.width - p.spr.width) / 2 }; return q; };
  Gore.gib = function (e, p) {
    const g = gib.apply(this, arguments);
    if (p && p.jav && e) { e.spearsOut = true; Game.hazards.push(new CorpseSpears(g, p)); }
    return g;
  };
}
class CorpseSpears {
  constructor(g, p) { this.g = g; this.p = p; this.bare = p.jav.bare; this.stuck = p.jav.stuck; this.t = 0; this.y = g.y; this.seed = (CorpseSpears.made = (CorpseSpears.made || 0) + 1) * 0.9 % 3; }
  // where a javelin in the body is now, on screen: its wound and a point along its shaft (the body has toppled since)
  at(s, d) {
    const g = this.g, c = Math.cos(g.ang), sn = Math.sin(g.ang), a = s.a + g.ang, lx = s.dx - Math.cos(s.a) * d, ly = -s.h - Math.sin(s.a) * d;
    return { x: g.x + lx * c - ly * sn, y: g.y - g.z + lx * sn + ly * c, a };
  }
  update(dt, G) {
    const g = this.g, P = G.player; this.t += dt; this.y = g.y + 0.5;
    const gone = !Blood.gibs.includes(g);
    if (gone || g.fade !== undefined) {                                   // the body is fading: what is still in it is left on the floor
      if (!gone) g.spr = this.bare;
      for (const s of this.stuck) {
        const m = this.at(s, 15), h = Math.max(1, g.y - m.y), ga = Math.atan2(Math.sin(m.a) * 2, Math.cos(m.a));
        G.javelins.push(Javelin.dropped(m.x, g.y, h, ga, 0, 0, 0, 0));
      }
      return false;
    }
    // down and within reach: he pulls out as many as he has room for
    if (this.t < 0.45 || g.z > 2 || P.endless || P.spears >= P.maxSpears) return true;
    let near = Math.hypot(P.x - g.x, (P.y - g.y) * 1.25) < g.r + 9;
    for (const s of this.stuck) { const m = this.at(s, 12); if (Math.hypot(P.x - m.x, (P.y - Math.min(g.y, m.y + 6)) * 1.25) < 10) near = true; }
    if (!near) return true;
    while (this.stuck.length && P.spears < P.maxSpears) {
      const m = this.at(this.stuck.pop(), 10);
      P.takeSpear(m.x, m.y + 4); Blood.spray(m.x, g.y, Math.max(1, g.y - m.y), m.a + Math.PI, 0.5, 5, 60, { vzMin: 20, vzMax: 60 }); Audio2.play('splat');
    }
    // the body's picture without the ones taken (the same size and foot point, so it doesn't jump)
    if (this.stuck.length) { const q = withJavelinsKeep(this.p, this.bare, this.stuck); g.spr = q; } else g.spr = this.bare;
    return this.stuck.length > 0;
  }
  // the hint that there is something to take: a glint on the shaft now and then
  draw(c) { if (this.g.z < 2 && this.t > 0.6) for (const s of this.stuck) { const m = this.at(s, 16); Javelin.glint(c, m.x, m.y, this.seed); } }
}
// the padded body picture with only these javelins in it
function withJavelinsKeep(p, bare, stuck) {
  const pad = p.jav.pad, w = bare.width + pad * 2, h = bare.height + pad, c = makeCanvas(w, h), x = c.getContext('2d'), ox = pad + bare.width / 2, oy = pad + bare.height;
  for (const s of stuck) if (!s.over) Javelin.drawStuckIn(x, s, ox + s.dx, oy - s.h);
  x.drawImage(bare, pad, pad);
  for (const s of stuck) if (s.over) Javelin.drawStuckIn(x, s, ox + s.dx, oy - s.h);
  return c;
}

// ------------------------------------------------------------------ tests
// what there is to take back: javelins on the ground and bodies with javelins in them, nearest first
function spearsToTake(G) {
  const P = G.player, out = [];
  for (const j of G.javelins) if (j.stuck || j.lying) out.push({ x: j.x, y: j.y });
  for (const h of G.hazards) if (h instanceof CorpseSpears && h.g.z < 2 && h.t > 0.5) out.push({ x: h.g.x, y: h.g.y });
  return out.sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y));
}
// javelin: no aim assist. A head pointed at and hit (one shot), a body hit that lodges and a second that kills, the empty
// hand, the javelins taken back off the dead, and a last one off a rock
TESTS.spear = function ({ S, press, aimAt, goTo, at }) {
  this.setup({ arena: testArena({ torches: [[250, 130], [520, 330]] }), px: 150, py: 230, weapon: 'spear', seed: 12 }); this.label = 'TEST 11  javelin';
  this.sub = 'it flies to the cursor, nothing else: head = one shot (red mark), body = 30. Three javelins, taken back off the dead';
  const a = new Demon(330, 214, { dummy: true }), b = new Demon(370, 262, { dummy: true }), c = new Demon(440, 200, { dummy: true });
  this.enemies.push(a, b, c);
  let done = -1;
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 };
    const head = e => e.headPoint() || { x: e.x, y: e.y - 24 };
    if (t < 1.5) { const h = head(a); aimAt(h.x, h.y); at(0.9, 't1', () => press('attack')); }
    else if (t < 4.2) { aimAt(b.x, b.y - 6); at(1.9, 't2', () => press('attack')); at(3.2, 't3', () => press('attack')); }
    else if (t < 5.6) { const h = head(c); aimAt(h.x, h.y); at(4.5, 'e1', () => press('attack')); at(5.1, 'e2', () => press('attack')); }      // none left
    else if (done < 0) {
      const w = spearsToTake(this)[0];
      if (w && P.spears < P.maxSpears) { goTo(w.x, w.y, 2); aimAt(w.x, w.y); } else done = t;
    } else {
      const h = head(c); aimAt(h.x, h.y);
      at(done + 0.5, 't4', () => press('attack'));
      if (t > done + 1.6) { aimAt(560, 132); at(done + 1.9, 't5', () => press('attack')); }                                                     // off the rock: it drops at its foot
    }
  };
};
// javelins stuck in the ground after throws in all eight directions (a sheaf of eight for this), then three of them taken back
TESTS.jstuck = function ({ S, press, aimAt, goTo, at }) {
  this.setup({ arena: testArena({ trees: [], torches: [[150, 120]] }), px: 320, py: 200, weapon: 'spear', seed: 5 }); this.label = 'TEST 13  stuck javelins';
  this.sub = 'point buried, shaft slanting back, in every direction; they stay until he walks over them';
  this.player.maxSpears = this.player.spears = 8;
  const dirs = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  let n = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 };
    const i = Math.floor(t / 0.75);
    if (i < 8) { const [dx, dy] = dirs[i], d = Math.hypot(dx, dy); aimAt(320 + dx / d * 95, 200 + dy / d * 70); at(i * 0.75 + 0.1, 'j' + i, () => press('attack')); }
    else if (t > 6.5 && this.player.spears < 3) { const w = spearsToTake(this)[0]; if (w) { goTo(w.x, w.y, 2); aimAt(w.x, w.y); } }
    else if (t > 6.5) aimAt(this.player.x, this.player.y + 40);
  };
};
// the three javelins: the bundle on his back as he walks a circle with the sword out (three shafts) and again with a
// javelin in his hand (two); three throws; the empty hand; two of them taken back off the ground
TESTS.spears = function ({ S, press, aimAt, goTo, at }) {
  this.setup({ arena: testArena({ trees: [], rocks: [], torches: [[230, 150], [420, 300]] }), px: 300, py: 190, weapon: 'sword', seed: 9 }); this.label = 'TEST 20  three javelins';
  this.sub = 'a bundle on his back: one shaft for each spare. Three throws, the empty hand, two taken back off the ground';
  const ring = (t, t0, T) => { const a = (t - t0) / T * TAU + Math.PI / 2; S.move = { x: Math.cos(a) * 0.5, y: Math.sin(a) * 0.5 }; S.aim = null; };
  let got = -1;
  this.scriptTick = t => {
    const P = this.player; S.move = { x: 0, y: 0 };
    if (t < 0.5) S.aim = null;
    else if (t < 5.3) ring(t, 0.5, 4.8);                                              // sword out: all three on his back
    else if (t < 6) { S.aim = null; at(5.4, 'w', () => { Input.weapon = 'spear'; }); }
    else if (t < 10.8) ring(t, 6, 4.8);                                               // javelin out: one in his hand, two on his back
    else if (t < 14.6) {
      const k = Math.min(2, Math.floor((t - 11) / 1.1)), tg = [[P.x + 105, P.y - 34], [P.x + 120, P.y + 8], [P.x + 84, P.y + 46]][Math.max(0, k)];
      aimAt(tg[0], tg[1]);
      for (let i = 0; i < 3; i++) at(11.2 + i * 1.1, 'th' + i, () => press('attack'));
    } else if (t < 16.2) { aimAt(P.x + 110, P.y); at(14.9, 'e1', () => press('attack')); at(15.6, 'e2', () => press('attack')); }   // none left
    else if (P.spears < 2 && got < 0) { const w = spearsToTake(this)[0]; if (w) { goTo(w.x, w.y, 2); aimAt(w.x, w.y); } }
    else { if (got < 0) got = t; if (t < got + 0.9) S.move = { x: -0.5, y: 0.5 }; S.aim = null; }
  };
};
