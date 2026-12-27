// FEEL — sound events wired from outside the files that make them. Loaded last.
// Every hook wraps another file's function at runtime and leaves it untouched while sound is off (no AudioContext yet, as in
// the scripted tests). With sound on, a wrapper either:
//   - runs the function inside a scope (Audio2.within): the scope says where its sounds come from (panning and distance) and
//     renames the generic events it plays to the right ones (a crusher's 'step' is its stone grinding home), or
//   - hushes the function's own synth and plays recorded layers instead (a barrel smashing), or
//   - adds sound where there was none (footsteps by surface and armour, the stair, the death, the ambience every frame).
'use strict';

(function () {
  const A = Audio2, has = o => typeof o !== 'undefined' && o;
  const wrap = (obj, key, mk) => {
    if (!obj || typeof obj[key] !== 'function' || obj[key].__sfx) return;
    const orig = obj[key], f = mk(orig); f.__sfx = true; f.__orig = orig; obj[key] = f;
  };
  // run obj.key inside a scope: sc is { src, map, hush } or a function (this, ...args) -> one
  const scoped = (obj, key, sc) => wrap(obj, key, orig => function (...a) {
    if (!A.ready) return orig.apply(this, a);
    let s; try { s = typeof sc === 'function' ? sc.call(this, ...a) : sc; } catch (e) { s = {}; }
    return A.within(s || {}, orig, this, a);
  });
  let frame = null;                              // (the beam's sound, set below, run every frame after the ambience)
  const P = () => has(typeof Game !== 'undefined' && Game) && Game.player;
  const nearest = (list, fx, fy) => {            // the member of a list nearest the knight, as a point { x, y }
    const K = P(); if (!K || !list || !list.length) return null; let best = null, bd = 1e9;
    for (const o of list) { const x = fx(o), y = fy(o), d = Math.hypot(x - K.x, y - K.y); if (d < bd) { bd = d; best = { x, y }; } }
    return best;
  };

  // ---- every frame: the room, the ambience, the torches; and every enemy's and hazard's sounds placed where it stands
  const MAPS = { Blob: { splat: 'vomit' }, BlobMonolith: { splat: 'vomit' }, BlobBoss: { splat: 'vomit' }, Gullet: { splat: 'vomit' }, Ram: { step: 'gouge' } };
  const placed = o => {
    let pr = Object.getPrototypeOf(o);
    while (pr && pr !== Object.prototype && !Object.prototype.hasOwnProperty.call(pr, 'update')) pr = Object.getPrototypeOf(pr);
    if (!pr || pr === Object.prototype || pr.update.__sfx) return;
    const map = MAPS[pr.constructor && pr.constructor.name];
    scoped(pr, 'update', function () { return { src: this.x !== undefined ? this : null, map }; });
  };
  wrap(Game, 'update', orig => function (dt) {
    if (A.ready) { try { for (const e of this.enemies) placed(e); for (const h of this.hazards) placed(h); } catch (e) {} }
    const r = orig.call(this, dt);
    if (A.ready) { A.tick(this, dt); if (frame) { try { frame(this, dt); } catch (e) {} } }
    return r;
  });
  // a blow lands where the victim stands
  scoped(Game, 'hitEnemy', function (p, e) { return { src: e }; });
  // the stair down: his steps going away into the dark
  scoped(Game, 'nextFloor', { map: { step: 'descend' } });

  // ---- the knight's feet: stone, grass in green rooms, wet in blood; the mail or plate he wears moving with him
  if (has(typeof Knight !== 'undefined' && Knight)) wrap(Knight.prototype, 'footstep', orig => function (side, sp) {
    if (!A.ready) return orig.apply(this, arguments);
    A.within({ map: { step: null, splat: null } }, orig, this, arguments);
    try {
      const R = has(typeof Gen !== 'undefined' && Gen) && Gen.floor && Gen.roomAt ? Gen.roomAt(this.x, this.y) : null;
      const wade = has(typeof Water !== 'undefined' && Water) ? Water.band(this.x, this.y) : 0;
      const wet = wade >= 3 || this.bloodFeet > 0.1 || (this.slick && this.slick() > 1.5), grass = R && R.theme && R.theme.growth >= 2;
      const run = clamp((sp || 0) / ((typeof TUNE !== 'undefined' && TUNE.runSpeed) || 100), 0.3, 1.2);
      A.play(wet ? 'stepWet' : grass ? 'stepGrass' : 'stepStone', 1, { vol: 0.6 + 0.4 * run });
      if (wade >= 4) A.play('splat', wade >= 6 ? 0.8 : 0.95, { vol: wade >= 5 ? 0.7 : 0.45 });
      else if (wet) A.play('splat', 1.1, { vol: 0.5 });
      const ar = this.armour; A.play(ar === 'mail' || ar === 'brig' ? 'mail' : ar === 'leather' ? 'leatherStep' : 'plate', 1, { vol: 0.5 + 0.5 * run });
    } catch (e) {}
  });

  // ---- traps
  if (has(typeof SpikeField !== 'undefined' && SpikeField)) scoped(SpikeField.prototype, 'update', function () {
    return { src: nearest(this.plates, p => p.x + 14, p => p.y + 14), map: { step: 'spikeClick', swing: 'spikeShing', glint: null, hit: 'impale', hitHeavy: 'impale' } };
  });
  if (has(typeof FlameRow !== 'undefined' && FlameRow)) scoped(FlameRow.prototype, 'update', function () {
    return { src: nearest(this.jets, j => j.x, j => j.y), map: { blink: 'flameHiss', swingHeavy: 'flameRoar', cast: null, hit: 'burn' } };
  });
  if (has(typeof Crusher !== 'undefined' && Crusher)) scoped(Crusher.prototype, 'update', function () {
    let src = null; try { src = { x: this.head(), y: this.y - this.d / 2 }; } catch (e) {}
    return { src, map: { step: 'grind', swingHeavy: 'crushGo', slam: 'crushSlam', hit: 'impale', hitHeavy: 'impale' } };
  });
  if (has(typeof Rockfall !== 'undefined' && Rockfall)) {
    const at = function () { const m = this.m; return m ? { x: (m.x0 + m.x1) / 2, y: m.y } : null; };
    scoped(Rockfall, 'start', function () { return { src: at.call(this), map: { bossRoar: 'caveIn' } }; });
    scoped(Rockfall, 'update', function () {
      return { src: at.call(this), map: (n, p) => n === 'hitHeavy' ? null : n === 'slam' ? (p > 1.1 ? 'stoneLand' : 'rockfall') : n === 'step' ? 'rock' : n };
    });
  }
  if (has(typeof Gate !== 'undefined' && Gate)) scoped(Gate, 'update', function (G, D) {
    return { src: D && { x: D.x + 32, y: D.y }, map: (n, p) => n === 'chest' ? 'unlock' : n === 'clang' ? (p < 0.7 ? 'bolt' : 'gateHit') : n === 'door' ? 'gateOpen' : n === 'step' ? null : n };
  });
  if (has(typeof Ports !== 'undefined' && Ports)) scoped(Ports, 'update', function () {
    return { src: nearest(this.list, p => p.x + p.w / 2, p => p.y), map: { clang: 'portSlam', slam: null, door: 'portDown' } };
  });
  if (has(typeof Pits !== 'undefined' && Pits)) scoped(Pits, 'update', { map: { roll: 'pitFall', hit: 'pitThud', splat: 'pitThud', step: null } });

  // ---- the dungeon's furniture: barrels and crates, chests, the key and its door, things dropped
  if (has(typeof PropRoom !== 'undefined' && PropRoom)) wrap(PropRoom.prototype, 'smash', orig => function (G, b) {
    if (!A.ready) return orig.apply(this, arguments);
    const r = A.within({ hush: true, src: b }, orig, this, arguments);
    if (b) A.play('crate', b.kind === 'barrel' ? 0.92 : 1.05, { x: b.x, y: b.y });
    return r;
  });
  if (has(typeof LootField !== 'undefined' && LootField)) {
    scoped(LootField.prototype, 'stepOpen', function (G, ch) { return { src: ch, map: { pickup: 'latch', chest: 'chestCreak', step: 'lid' } }; });
    scoped(LootField.prototype, 'update', { map: { step: 'drop' } });
  }
  if (has(typeof DunLogic !== 'undefined' && DunLogic)) scoped(DunLogic, 'update', { map: (n, p) => n === 'pickup' ? (p < 0.9 ? 'unlock' : 'keys') : n });
  if (has(typeof Items !== 'undefined' && Items)) scoped(Items, 'no', { map: { step: 'refuse' } });
  if (has(typeof Blood !== 'undefined' && Blood)) scoped(Blood, 'update', { map: { step: null } });

  // ---- the rot's own sounds (corrupt.js): retching, spitting, the whip's crack, squelches, the latch
  if (has(typeof Corrupt !== 'undefined' && Corrupt)) wrap(Corrupt, 'sfx', orig => function (name, p = 1) {
    const ev = { retch: 'retch', spit: 'spit', crack: 'whipCrack', squelch: 'squelch', latch: 'latchOn' }[name];
    const g = { retch: 'retch', spit: 'spit', crack: 'crack', squelch: 'squelch', latch: 'squelch' }[name];
    if (!A.ready || !ev || !A.groups[g]) return orig.apply(this, arguments);
    A.play(ev, name === 'squelch' ? clamp(1.25 - (p - 0.6) * 0.4, 0.8, 1.3) : 1, { vol: name === 'squelch' || name === 'crack' ? clamp(p, 0.5, 1.3) : 1 });
  });

  // ---- the knight hurt: his own layered hurt (armour, body, a grunt), heavier for a big blow, placed where he stands
  if (has(typeof Knight !== 'undefined' && Knight)) wrap(Knight.prototype, 'hurt', orig => function (G, dmg, ang) {
    if (!A.ready) return orig.apply(this, arguments);
    const r = A.within({ map: { hurt: null } }, orig, this, arguments);
    if (r) { const big = dmg >= 20 || dmg >= (this.maxHp || 100) * 0.2; A.play(big ? 'hurtBig' : 'hurt', 1, { x: this.x, y: this.y, vol: clamp(0.8 + (dmg || 10) / 50, 0.85, 1.25) }); }
    return r;
  });

  // ---- the books in Items: opening and shutting, the beam's own sounds (driven every frame below), the well
  if (has(typeof Items !== 'undefined' && Items)) {
    scoped(Items, 'use', { map: (n, p) => n === 'book' ? (p >= 1 ? 'bookOpen' : 'bookClose') : n });
    scoped(Items, 'castWell', { map: { book: 'bookOpen', cast: 'wellOpen' } });
    scoped(Items, 'beamStep', { map: { cast: null, orb: null } });
    scoped(Items, 'update', { map: { slam: 'wellClose' } });
  }
  // the beam: a hum that builds while the book is held open; while it fires a burning loop (drone, roar, hiss, crackle), a
  // catch as it lights, a hot snap as it stops, and a sizzle each time it crosses flesh
  let was = false, sear = 0;
  const beam = (G, dt) => {
    if (!has(typeof Items !== 'undefined' && Items)) return;
    const I = Items, P = G.player, out = !!(I.out && P && P.alive && !G.trans), fire = !!(out && I.beaming && I.end);
    A.loop('beamHum', 'beam_hum', out ? (fire ? 0.08 : 0.16) : 0, { tau: out ? 0.35 : 0.08, verb: 0.15 });
    const pan = fire ? clamp(Math.cos(I.bang) * 0.35, -0.35, 0.35) : 0;
    A.loop('beam', 'beam_loop', fire ? 0.4 : 0, { tau: fire ? 0.04 : 0.05, pan, rate: 1 + 0.03 * Math.sin(G.time * 1.7), verb: 0.3 });
    if (fire && !was) A.play('beamOn', 1, { x: P.x, y: P.y });
    if (!fire && was) A.play('beamOff', rr(0.95, 1.05), { x: P.x, y: P.y });
    was = fire;
    if (fire && (sear -= dt) <= 0 && I.o) {
      const c = Math.cos(I.bang), s = Math.sin(I.bang), [ox, oy] = I.o, L = Math.hypot(I.end[0] - ox, I.end[1] - oy);
      for (const e of G.enemies) {
        if (e.dead || e.untargetable) continue;
        const ex = e.x - ox, ey = e.y - (I.gy || 0) - oy, t = ex * c + ey * s;
        if (t < 0 || t > L || Math.abs(-ex * s + ey * c) > (e.r || 7) + 12) continue;
        A.play('beamSear', rr(0.9, 1.15), { x: e.x, y: e.y }); sear = rr(0.11, 0.18); break;
      }
    }
  };
  frame = beam;

  // ---- his death: a deep bell under everything, the world muffled
  if (has(typeof UI !== 'undefined' && UI)) wrap(UI, 'die', orig => function () {
    const was = this.dead, r = orig.apply(this, arguments);
    if (A.ready && !was && this.dead) A.play('death', 1);
    return r;
  });
})();
