// FEEL — what he carries in his belt: six slots along the bottom of the screen, on the keys 5 6 7 8 9 0.
// Any slot holds anything: a draught (up to three of a kind stack in one slot) or a book (one of each). Something found goes in
// the slot that already holds its kind, else the first empty one; with all six full it stays where it lies ("no room").
//   heal    a healing draught: mends 45 over a second and a half
//   str     a strength draught: twelve seconds of harder blows under a black aura, and it eats at his health while it lasts
//   haste   a draught of quicksilver: ten seconds quicker on his feet, in his blows and out of a roll, his breath back twice as
//           fast, a pale green-gold blur trailing him. It leaves him blown for a moment (a wobble) as it wears off.
//   iron    iron skin: a grey sheen hardens round him and takes the next three blows whole (each one rings off it with a dull
//           clang and cracks it further); it lasts fifteen seconds if nothing comes
//   beam    the Book of the Beam: held open, it throws a beam the way he aims (it swings round slowly, and he walks slowly);
//           it burns what it crosses. Its pages hold about three seconds, and fill again when it's shut.
//   weight  the Book of Weight: a well opens where he aims, drags everything in, then closes with a crunch (9 s to read again)
//   thorns, chains   the books in src/books.js (Books.use / ready / cdFrac / update / draw / reset)
// The draughts share a cooldown: one can't be drunk straight after another. A slot that can't answer (empty, cooling, no
// need) shudders. In the lab and the tests the six hold heal, str, beam, weight, haste, iron (T, in the lab, turns the last two
// into the books of thorns and chains and back); R refills them. In a run (`Game.run`) he sets out with an empty belt, and
// what he finds (src/loot.js calls `Items.add`) stays with him from floor to floor.
'use strict';

const Items = {
  KEYS: ['Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'], LABEL: ['5', '6', '7', '8', '9', '0'],
  DRAUGHTS: ['heal', 'str', 'haste', 'iron'], BOOKS: ['beam', 'weight', 'thorns', 'chains'],
  LAB: ['heal', 'str', 'beam', 'weight', 'haste', 'iron'],
  POTION_CD: 6, STR_TIME: 12, STR_MULT: 1.6, MAX: 3, HASTE_TIME: 10, HASTE: 1.35, IRON_TIME: 15, IRON_HITS: 3,
  reset() {
    this.well = null; this.wellCd = 0; this.out = false; this.aimEnd = null; this.cd = 0; this.healT = 0; this.strT = 0; this.beam = 1; this.beaming = false; this.bang = 0; this.tick = 0; this.end = null; this.refuse = null; this.refused = 0;
    this.hasteT = 0; this.ironN = 0; this.ironT = 0; this.ironHit = 0; this.ironCracks = []; this.ironShards = []; this.breath = []; this.trailT = 0; this.labBooks = false;
    const run = Game.run || null;
    if (!run) { this.slots = this.LAB.map(k => ({ k, n: 1 })); this.carried = null; }                              // the lab, the tests
    else if (this.carried !== run) { this.carried = run; this.slots = [null, null, null, null, null, null]; }      // a new run: an empty belt
    if (typeof Books !== 'undefined' && Books.reset) { try { Books.reset(); } catch (e) { console.warn('Books.reset', e); } }
  },
  // (older readers: what books he has, how many of a draught)
  get books() { const o = {}; for (const k of this.BOOKS) o[k] = this.slotOf(k) >= 0; return o; },
  get heal() { return this.count('heal'); },
  get str() { return this.count('str'); },
  isDraught(k) { return this.DRAUGHTS.includes(k); },
  isBook(k) { return this.BOOKS.includes(k); },
  // the slot holding a kind (-1: none), how many of it he has, the key it's on ('5' .. '0', or null)
  slotOf(k) { return (this.slots || []).findIndex(q => q && q.k === k); },
  count(k) { const i = this.slotOf(k); return i < 0 ? 0 : this.slots[i].n; },
  keyOf(k) { const i = this.slotOf(k); return i < 0 ? null : this.LABEL[i]; },
  // could he take one more of this? (a draught: room in its stack, or a free slot; a book: he hasn't it, and a free slot)
  canAdd(k) {
    if (!this.isDraught(k) && !this.isBook(k)) return false;
    const i = this.slotOf(k);
    if (i >= 0) return this.isDraught(k) && this.slots[i].n < this.MAX;
    return this.slots.some(q => !q);
  },
  // put something in his belt: false if he can't carry it
  add(k) {
    if (!this.canAdd(k)) return false;
    const i = this.slotOf(k);
    if (i >= 0) this.slots[i].n++;
    else this.slots[this.slots.findIndex(q => !q)] = { k, n: 1 };
    return true;
  },
  // what was asked of an empty or not-ready slot: it shudders, and a dull knock
  no(slot) { this.refuse = { slot, t: 0.3 }; this.refused++; Audio2.play('refuse'); },
  // is a draught's effect running now (its slot stays shown while it does, even with none left)
  active(k) { return k === 'heal' ? this.healT > 0 : k === 'str' ? this.strT > 0 : k === 'haste' ? this.hasteT > 0 : k === 'iron' ? this.ironN > 0 : false; },
  // can the slot be used now?
  ready(i, G) {
    const q = this.slots[i], P = G.player; if (!q) return false;
    const k = q.k, B = typeof Books !== 'undefined' && Books.use ? Books : null;
    if (this.isDraught(k)) return q.n > 0 && this.cd <= 0 && !this.active(k) && (k !== 'heal' || P.hp < P.maxHp);
    if (k === 'beam') return P.state === 'move' || this.out;
    if (k === 'weight') return this.wellCd <= 0;
    return !!(B && (!B.ready || B.ready(k)));
  },
  // how far a slot's cooldown has to run, 0..1 (for the HUD)
  cdFrac(i) {
    const q = this.slots[i]; if (!q) return 0; const k = q.k;
    if (this.isDraught(k)) return this.cd / this.POTION_CD;
    if (k === 'weight') return this.wellCd / 9;
    if (k === 'beam') return 0;
    return typeof Books !== 'undefined' && Books.cdFrac ? clamp(Books.cdFrac(k) || 0, 0, 1) : 0;
  },
  // a key pressed for slot i
  use(i, G) {
    const P = G.player, q = this.slots[i]; if (!P.alive) return;
    if (!this.ready(i, G)) return this.no(i);
    const k = q.k;
    if (this.isDraught(k)) { q.n--; this.cd = this.POTION_CD; this.drink(k, G, P); return; }
    if (k === 'beam') { this.out = !this.out; this.bang = P.aim; Audio2.play('book', this.out ? 1 : 0.8); FX.puff(P.x, P.y - 14, 3, 16, null, '#6a3a98'); return; }
    if (this.out) this.out = false;                         // (another book shuts the beam's)
    if (k === 'weight') return this.castWell(G, P);
    let ok = false; try { ok = Books.use(k, G, P) !== false; } catch (e) { console.warn('Books.use', e); }
    if (!ok) this.no(i);
  },
  drink(k, G, P) {
    if (k === 'heal') { this.healT = 1.5; Audio2.play('heal'); FX.ring(P.x, P.y - 12, 2, 22, 0.4, '#ff8a8a'); }
    if (k === 'str') { this.strT = this.STR_TIME; Audio2.play('charged'); Audio2.play('growl', 0.6); Cam.shake(0.3); FX.ring(P.x, P.y - 12, 4, 40, 0.5, '#2a1830'); }
    if (k === 'haste') {
      this.hasteT = this.HASTE_TIME; P.tiredT = 0; Audio2.play('heal', 1.25); Knight.snd('haste', 1, () => Audio2.play('charged', 1.5));
      FX.ring(P.x, P.y - 12, 3, 34, 0.35, '#e0ec8a'); FX.ring(P.x, P.y - 12, 2, 20, 0.25, '#f4f8d8'); Light.flash(P.x, P.y - 14, 50, '220,236,140', 0.25);
      for (let j = 0; j < 8; j++) FX.sparks.push({ x: P.x + rr(-6, 6), y: P.y - rr(4, 26), vx: rr(-30, 30), vy: rr(-70, -30), life: rr(0.3, 0.6), col: j % 2 ? '#e8f0a0' : '#c8d870' });
      this.hint('haste', 'QUICKSILVER', 'TEN SECONDS QUICKER IN EVERYTHING');
    }
    if (k === 'iron') {
      this.ironN = this.IRON_HITS; this.ironT = this.IRON_TIME; this.ironHit = 0; this.ironCracks = []; this.ironOn = 0;
      Audio2.play('heal', 0.7); Knight.snd('ironSkin', 1, () => Audio2.play('clang', 0.55)); Cam.shake(0.2);
      FX.ring(P.x, P.y - 12, 26, 6, 0.35, '#b4bac4'); Light.flash(P.x, P.y - 14, 40, '190,200,215', 0.25);
      this.hint('iron', 'IRON SKIN', 'THE NEXT THREE BLOWS RING OFF HIM');
    }
  },
  // the first time a thing is used or found, a word about it (UI.toast)
  hint(k, title, sub) { this.seen = this.seen || {}; if (this.seen[k] || typeof UI === 'undefined' || !UI.toast || Game.manual) return; this.seen[k] = true; UI.toast(k, title, sub); },
  castWell(G, P) {
    const aw = Input.aimWorld(), d = aw && aw.x !== undefined ? Math.min(150, Math.hypot(aw.x - P.x, aw.y - P.y)) : 90, a = aw && aw.x !== undefined ? Math.atan2(aw.y - P.y, aw.x - P.x) : P.aim;
    this.well = { x: P.x + Math.cos(a) * d, y: P.y + Math.sin(a) * d, t: 0 }; this.wellCd = 9; Audio2.play('book'); Audio2.play('cast', 0.6); Cam.shake(0.2);
  },
  // IRON SKIN takes a blow: true if it did (the blow does nothing to him). Not a fall (that isn't a blow).
  ironBlock(G, P, dmg, ang) {
    if (!(this.ironN > 0) || (G.dl && G.dl.falling)) return false;
    this.ironN--; this.ironHit = 0.32; P.iframes = Math.max(P.iframes, 0.45);
    P.vx += Math.cos(ang) * 70; P.vy += Math.sin(ang) * 70;
    const hx = P.x - Math.cos(ang) * 6, hy = P.y - 15;
    FX.spark(hx, hy, ang + Math.PI, 10, 170, '#e0e4ec'); FX.spark(hx, hy, ang + Math.PI, 5, 110, '#ffd8a0');
    FX.ring(P.x, P.y - 12, 6, 22, 0.22, '#b4bac4'); Light.flash(hx, hy, 40, '200,210,225', 0.18);
    G.hitstop = Math.max(G.hitstop, 4); Cam.shake(0.22); Cam.kick(ang, 1.5);
    Knight.snd('ironBlock', 1, () => { Audio2.play('clang', 0.55); Audio2.play('step', 0.6); });
    // a new crack in the shell, starting where it was struck (its side of him) and running off down and across
    const side = Math.cos(ang - P.face) > 0 ? 1 : -1, n = this.IRON_HITS - this.ironN;
    let sd = (n * 977 + Math.round(ang * 100)) | 0; const r = () => { sd = (sd * 16807 + 11) % 2147483647; return (sd & 0xffff) / 65536; };
    const pts = []; let x = Math.round(Math.cos(ang + Math.PI) * 6 + r() * 4 - 2), y = -Math.round(10 + r() * 18);
    for (let j = 0; j < 14; j++) { pts.push([x, y]); if (r() < 0.55) x += side; else y += 1; if (j === 5 || j === 10) { let bx = x, by = y; for (let b = 0; b < 3; b++) { bx -= side; by += r() < 0.5 ? 1 : 0; pts.push([bx, by]); } } }
    this.ironCracks.push(pts);
    if (this.ironN <= 0) this.shatter(G, P);
    return true;
  },
  // the shell gives: grey shards flying off him
  shatter(G, P, quiet) {
    this.ironN = 0; this.ironT = 0;
    for (let j = 0; j < (quiet ? 8 : 16); j++) { const a = rr(0, TAU), v = rr(40, quiet ? 70 : 130); this.ironShards.push({ x: P.x + Math.cos(a) * 7, y: P.y + Math.sin(a) * 3, z: rr(4, 28), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: rr(20, 90), life: rr(0.4, 0.8), c: j % 3 }); }
    if (!quiet) { Knight.snd('ironShatter', 1, () => { Audio2.play('clang', 0.8); Audio2.play('crate', 1.6); }); Light.flash(P.x, P.y - 14, 50, '200,210,225', 0.2); }
    else Audio2.play('step', 1.3);
  },
  update(G, dt) {
    const P = G.player, K = Input.pressed; this.cd = Math.max(0, this.cd - dt);
    if (!this.slots) this.reset();
    if (this.refuse && (this.refuse.t -= dt) <= 0) this.refuse = null;
    // the lab: T turns slots 9 and 0 from the haste and iron draughts into the books of thorns and chains, and back
    if (K.has('KeyT') && Game.lab && !Game.manual) {
      this.labBooks = !this.labBooks; const ks = this.labBooks ? ['thorns', 'chains'] : ['haste', 'iron'];
      this.slots[4] = { k: ks[0], n: 1 }; this.slots[5] = { k: ks[1], n: 1 }; Audio2.play('book', 0.9);
      if (typeof UI !== 'undefined' && UI.toast && typeof LootInfo !== 'undefined') for (const k of ks) if (LootInfo[k]) UI.toast(k, LootInfo[k].name, (k === ks[0] ? '9' : '0') + ' TO USE');
    }
    this.KEYS.forEach((key, i) => { if (K.has(key)) this.use(i, G); });
    // an empty draught slot is let go once its draught has run its course
    for (let i = 0; i < 6; i++) { const q = this.slots[i]; if (q && this.isDraught(q.k) && q.n <= 0 && !this.active(q.k)) this.slots[i] = null; }
    if (this.healT > 0) { this.healT -= dt; P.hp = Math.min(P.maxHp, P.hp + 30 * dt); if (G.frame % 4 === 0) FX.sparks.push({ x: P.x + rr(-7, 7), y: P.y - rr(2, 24), vx: 0, vy: -40, life: 0.3, col: '#ff9a9a' }); }
    if (this.strT > 0) {                    // the black aura: dark motes rising round him, and his health draining to pay for it
      this.strT -= dt; P.hp = Math.max(1, P.hp - 2.2 * dt);
      if (G.frame % 2 === 0) FX.dust.push({ x: P.x + rr(-9, 9), y: P.y + rr(-3, 2), z: rr(0, 6), vx: rr(-6, 6), vy: 0, vz: rr(30, 60), r: rr(1.2, 2.4), life: 0.5, max: 0.5, col: '#0c0810' });
    }
    // haste: afterimages left behind him as he moves, pale green-gold, and motes off his heels; at the end a short wobble
    if (this.hasteT > 0) {
      this.hasteT -= dt;
      const sp = Math.hypot(P.vx, P.vy), busy = P.state === 'roll' || P.state === 'attack' || P.state === 'heavy';
      if ((this.trailT -= dt) <= 0 && (sp > 30 || busy) && P.alive) {
        this.trailT = busy ? 0.06 : 0.1;
        const x = P.x, y = P.y - P.z, col = P.colNow(), row = P.row, S = P.sheetNow(), k = this.hasteT < 1.5 ? 0.6 : 1;
        FX.ghost(ctx => { const a = ctx.globalAlpha; ctx.globalAlpha = Math.min(1, a * 1.5) * k; S.draw(ctx, col, row, x, y, { tint: '#c4d86a' }); ctx.globalAlpha = a; }, 0.2);
        if (G.frame % 2 === 0) FX.sparks.push({ x: P.x + rr(-4, 4), y: P.y - rr(0, 3), vx: -P.vx * 0.2 + rr(-10, 10), vy: -12, life: 0.3, col: '#e4ee9a' });
      }
      if (this.hasteT <= 0) {
        this.hasteT = 0; P.tiredT = 0.9; FX.puff(P.x, P.y - 20, 3, 10, -Math.PI / 2, '#a8b0a0');
        Knight.snd('hasteEnd', 1, () => Audio2.noiseBurst({ dur: 0.4, f0: 800, f1: 380, q: 1.1, vol: 0.16, a: 0.08, verb: 0.15 }));
      }
    }
    if (P.tiredT > 0 && G.frame % 14 === 0) this.puff(P);
    if (P.windT > 0 && G.frame % 22 === 0) this.puff(P);
    // iron skin: it lasts so long, then flakes away
    if (this.ironN > 0) { this.ironOn = Math.min(1, (this.ironOn || 0) + dt * 5); this.ironT -= dt; if (this.ironT <= 0) this.shatter(G, P, true); }
    this.ironHit = Math.max(0, this.ironHit - dt);
    for (const s_ of this.ironShards) { s_.life -= dt; s_.x += s_.vx * dt; s_.y += s_.vy * dt; s_.vz -= 400 * dt; s_.z = Math.max(0, s_.z + s_.vz * dt); if (s_.z <= 0) { s_.vx *= 0.8; s_.vy *= 0.8; } }
    this.ironShards = this.ironShards.filter(s_ => s_.life > 0);
    for (const b of this.breath) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += 5 * dt; }
    this.breath = this.breath.filter(b => b.t < b.life);
    if (typeof Books !== 'undefined' && Books.update) { try { Books.update(G, dt); } catch (e) { console.warn('Books.update', e); } }
    // the Book of Weight: a well of weight opens where he aims. For a second and a half it drags every demon, loose body
    // and drop of blood in toward its heart; then it closes with a crunch that hurts what it gathered and throws it back out.
    this.wellCd = Math.max(0, this.wellCd - dt);
    if (this.well) {
      const Wl = this.well; Wl.t += dt;
      if (Math.floor(Wl.t / 0.18) !== Math.floor((Wl.t - dt) / 0.18)) { FX.ring(Wl.x, Wl.y, 62, 6, 0.4, '#8a3ae0'); FX.ring(Wl.x, Wl.y, 44, 4, 0.3, '#e2c4ff'); }
      const pull = (o, k) => { const dx = Wl.x - o.x, dy = Wl.y - o.y, d = Math.hypot(dx, dy); if (d > 110 || d < 3) return; o.vx = (o.vx || 0) * 0.86 + dx / d * k * dt; o.vy = (o.vy || 0) * 0.86 + dy / d * k * dt; };
      for (const e of G.enemies) if (!e.dead && e.mass < 50) pull(e, 5200);
      for (const g of Blood.gibs) { g.rest = false; pull(g, 4200); }
      for (const dr of Blood.drops) pull(dr, 6000);
      if (Wl.t > 1.5) {
        for (const e of G.enemies) { const d = Math.hypot(e.x - Wl.x, e.y - Wl.y); if (e.dead || d > 46) continue; const a = Math.atan2(e.y - Wl.y, e.x - Wl.x); G.hitEnemy(P, e, { dmg: 22, kb: 380, heavy: true, stop: 2, shake: 0.3, kick: 2, death: 'crush', weapon: 'well', z: 12 }, a, a); }
        FX.ring(Wl.x, Wl.y, 6, 70, 0.35, '#e2c4ff'); FX.ring(Wl.x, Wl.y, 4, 54, 0.3, '#8a3ae0'); Light.flash(Wl.x, Wl.y, 90, '170,100,255', 0.3); Cam.shake(0.7); Audio2.play('slam'); this.well = null;
      }
    }
    this.beamStep(G, dt, P);
  },
  // a breath, out of his helm the way he faces (blown: winded, or the haste spent)
  puff(P) { const a = P.face; this.breath.push({ x: P.x + Math.cos(a) * 5, y: P.y + Math.sin(a) * 2, z: 26, vx: Math.cos(a) * 14, vy: Math.sin(a) * 7, t: 0, life: 0.6 }); },
  // the Book of the Beam: its key takes it out (the sword goes back in its scabbard) or puts it away. Out, he holds it open the
  // way he aims and a line of motes shows where the beam will go; holding attack fires it. A roll or a blow shuts it.
  beamStep(G, dt, P) {
    if (this.out && P.state !== 'move') this.out = false;
    P.bookOut = this.out;
    if (!this.out) { this.beaming = false; this.beam = Math.min(1, this.beam + dt / 5); this.end = null; this.aimEnd = null; return; }
    const fireHeld = Input.scripted ? !!(Input.scripted.held && Input.scripted.held.has('attack')) : !!Input.mouse.down[0];
    const fire = fireHeld && this.beam > 0.02;
    this.bang += clamp(angDiff(this.bang, P.aim), -(fire ? 2.4 : 7) * dt, (fire ? 2.4 : 7) * dt);
    P.face = this.bang; P.row = rowOf(this.bang);                 // he turns with the book: it's held out the way the beam goes
    const bp = P.bookPos(), c = Math.cos(this.bang), s = Math.sin(this.bang), ox = bp.x + c * 2, oy = bp.y - 3, gy = P.y - oy;     // out of the page itself
    let L = 0; for (; L < 330; L += 3) if (G.arena.solid(ox + c * L, oy + gy + s * L)) break;        // as far as the first wall
    this.o = [ox, oy]; this.gy = gy; this.aimEnd = [ox + c * L, oy + s * L];
    if (fire && !this.beaming) Audio2.play('cast');
    this.beaming = fire;
    if (!fire) { this.beam = Math.min(1, this.beam + dt / 5); this.end = null; return; }
    this.beam -= dt / 3; P.slow = 0.1; this.end = this.aimEnd;
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.1;
      for (const e of G.enemies) {
        if (e.dead || e.untargetable) continue;
        const ex = e.x - ox, ey = e.y - gy - oy, t = ex * c + ey * s; if (t < 0 || t > L) continue;
        if (Math.abs(-ex * s + ey * c) > e.r + 12) continue;
        e.hurt(G, { dmg: Math.round(7 * (this.strT > 0 ? this.STR_MULT : 1)), kb: 40, z: (e.hitZ || 14), death: 'impale', weapon: 'beam' }, this.bang, this.bang);
        FX.spark(e.x, e.y - (e.hitZ || 14), this.bang + rr(-1.4, 1.4), 4, 190, '#e8c8ff'); Light.flash(e.x, e.y - 14, 34, '190,120,255', 0.12);
      }
      FX.spark(this.end[0], this.end[1], this.bang + Math.PI, 5, 200, '#d8a8ff'); FX.spark(ox + c * rr(20, L), oy + s * rr(20, L), this.bang + rr(-1.5, 1.5), 1, 90, '#c890ff'); Audio2.play('orb', 1.4); Cam.shake(0.05);
    }
    if (G.frame % 3 === 0) for (let q = 0.3; q <= 1; q += 0.35) Light.flash(ox + c * L * q, oy + gy + s * L * q, 54, '110,60,170', 0.06);
  },
  dmg(A) { return this.strT > 0 ? Object.assign({}, A, { dmg: Math.round(A.dmg * this.STR_MULT), kb: (A.kb || 100) * 1.2 }) : A; },
  // in the world: the black aura under and round him, and the beam
  drawUnder(G, c) {
    if (typeof Books !== 'undefined' && Books.drawUnder) { try { Books.drawUnder(c); } catch (e) { console.warn('Books.drawUnder', e); } }
    if (this.hasteT > 0) {                  // haste: a faint green-gold ring of light at his feet, pulsing
      const P = G.player, k = Math.min(1, this.hasteT / 1.5) * (0.5 + 0.2 * Math.sin(G.time * 12));
      c.globalAlpha = 0.22 * k; c.fillStyle = '#c8dc60';
      for (let y = -3; y <= 3; y++) { const hw = Math.round(Math.sqrt(1 - (y / 3.6) ** 2) * 11); c.fillRect(Math.round(P.x) - hw, Math.round(P.y) + y, hw * 2, 1); }
      c.globalAlpha = 1;
    }
    if (this.well) {                        // the well: a black heart on the floor, a violet rim, the light bent in round it
      const Wl = this.well, R = 9 + Math.sin(Wl.t * 20) * 1.5 + Wl.t * 3;
      for (let y = -Math.ceil(R); y <= R; y++) { const hw = Math.round(Math.sqrt(Math.max(0, R * R - y * y)) * 1.25); c.fillStyle = Math.abs(y) > R - 2 ? '#8a3ae0' : '#050308'; c.fillRect(Math.round(Wl.x) - hw, Math.round(Wl.y + y * 0.8), hw * 2, 1); }
      c.fillStyle = '#e2c4ff'; for (let q = 0; q < 10; q++) { const a = q / 10 * TAU + Wl.t * 6, rr_ = (R + 14) * (1 - ((Wl.t * 1.4 + q * 0.1) % 1)) + R; c.fillRect(Math.round(Wl.x + Math.cos(a) * rr_ * 1.25), Math.round(Wl.y + Math.sin(a) * rr_ * 0.8), 1, 1); }
    }
    if (this.strT <= 0) return; const P = G.player, k = Math.min(1, this.strT / 1.5);
    c.globalAlpha = 0.5 * k; c.fillStyle = '#07050a';
    for (let y = -5; y <= 5; y++) { const hw = Math.round(Math.sqrt(1 - (y / 5.5) ** 2) * (13 + Math.sin(G.time * 6) * 1.5)); c.fillRect(Math.round(P.x) - hw, Math.round(P.y) + y, hw * 2, 1); }
    c.globalAlpha = 1;
  },
  // IRON SKIN on him: a grey-iron sheen laid over his own pixels with a pale band of light running down it, and a shell drawn
  // a pixel out round his outline, dull iron lit on the upper left. Each blow it takes flashes it white and leaves a crack
  // (a dark jagged line with a bright lip) where it struck; the third shatters it.
  drawIron(ctx, P, SH, col, px, py) {
    if (!(this.ironN > 0) || !SH || !SH.fw) return;
    const fw = SH.fw, fh = SH.fh, W2 = fw + 2, H2 = fh + 2;
    if (!this._icv || this._icv.width !== W2 || this._icv.height !== H2) { this._icv = makeCanvas(W2, H2); this._ish = makeCanvas(W2, H2); }
    const cv = this._icv, o = cv.getContext('2d'), sh = this._ish, q = sh.getContext('2d');
    const sx = col * fw, sy = SH.oy + P.row * fh, hit = this.ironHit > 0, on = this.ironOn || 1, fade = this.ironT < 2 ? 0.5 + 0.5 * Math.sin(Game.time * 18) : 1;
    // the shell: the frame drawn four ways a pixel out, the frame itself cut from it, iron coloured
    o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, W2, H2);
    const T = SH.tinted(hit ? '#f4f6fa' : '#6e7688');
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) o.drawImage(T, sx, sy, fw, fh, dx, dy, fw, fh);
    o.globalCompositeOperation = 'destination-out'; o.drawImage(SH.img, sx, sy, fw, fh, 1, 1, fw, fh);
    // the lit upper left of the shell: everything above and left of his middle a shade lighter
    o.globalCompositeOperation = 'source-atop'; o.fillStyle = hit ? '#ffffff' : '#aab2c0'; o.fillRect(0, 0, SH.ax - 2, H2); o.fillRect(0, 0, W2, SH.ay - 22);
    // the sheen over him: his own pixels in iron grey, a pale band of light moving down him
    q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W2, H2); q.drawImage(SH.img, sx, sy, fw, fh, 1, 1, fw, fh);
    q.globalCompositeOperation = 'source-in'; q.fillStyle = hit ? '#e8ecf4' : '#7a8296'; q.fillRect(0, 0, W2, H2);
    const band = Math.round(((Game.time * 26) % (fh + 24)) - 12);
    q.fillStyle = '#d6dce8'; q.fillRect(0, band, W2, 2); q.fillStyle = '#aab2c2'; q.fillRect(0, band + 2, W2, 2);
    const x0 = Math.round(px) - SH.ax - 1, y0 = Math.round(py) - SH.ay - 1;
    ctx.globalAlpha = (hit ? 0.75 : 0.3) * on * fade; ctx.drawImage(sh, x0, y0);
    ctx.globalAlpha = (hit ? 1 : 0.9) * on * fade; ctx.drawImage(cv, x0, y0);
    // the cracks it has taken, at full strength, kept to his body and the shell: a dark split with a bright lip above it
    if (this.ironCracks.length) {
      if (!this._ccv || this._ccv.width !== W2 || this._ccv.height !== H2) this._ccv = makeCanvas(W2, H2);
      const r = this._ccv.getContext('2d'); r.globalCompositeOperation = 'source-over'; r.clearRect(0, 0, W2, H2);
      for (const pts of this.ironCracks) for (const [x, y] of pts) { const X = SH.ax + 1 + x, Y = SH.ay + 1 + y; r.fillStyle = '#eef0f6'; r.fillRect(X, Y - 1, 1, 1); }
      for (const pts of this.ironCracks) for (const [x, y] of pts) { const X = SH.ax + 1 + x, Y = SH.ay + 1 + y; r.fillStyle = '#121018'; r.fillRect(X, Y, 1, 1); }
      r.globalCompositeOperation = 'destination-in'; r.drawImage(cv, 0, 0); r.drawImage(SH.img, sx, sy, fw, fh, 1, 1, fw, fh);
      ctx.globalAlpha = on * fade; ctx.drawImage(this._ccv, x0, y0);
    }
    ctx.globalAlpha = 1;
  },
  // the book, seen from above and turned the way he faces: a thick tome lying open across his hands, its spine pointing ahead,
  // two cream pages ruled with script, gilt corners on a violet cover, a sign burning on the page while it's read
  drawBook(c, p, a, t) {
    const ux = Math.cos(a), uy = Math.sin(a) * 0.7, vx = -Math.sin(a), vy = Math.cos(a) * 0.7, det = ux * vy - uy * vx || 1e-6, HL = 5.2, HW = 8.2;
    const lit = this.beaming, flip = Math.floor(t * 9) % 4;
    for (let pass = 0; pass < 2; pass++) for (let y = -11; y <= 13; y++) for (let x = -12; x <= 12; x++) {
      const yy = y - (pass ? 0 : 2), s_ = (x * vy - yy * vx) / det, w = (ux * yy - uy * x) / det;      // along the spine, across the pages
      if (Math.abs(s_) > HL || Math.abs(w) > HW) continue;
      let col;
      if (!pass) col = (Math.abs(s_) > HL - 0.9 || Math.abs(w) > HW - 0.9) ? '#0c0612' : '#cdbf9c';             // the block of pages and the cover's edge, below
      else if (Math.abs(s_) > HL - 1 || Math.abs(w) > HW - 1) col = (Math.abs(s_) > HL - 2.2 && Math.abs(w) > HW - 2.2) ? '#e0b050' : '#4a2470';   // cover rim, gilt corners
      else if (Math.abs(w) < 0.7) col = '#8a7a5c';                                                         // the gutter
      else { const ln = Math.round(s_ + 20) % 2 === 0 && Math.abs(w) > 1.6 && Math.abs(w) < HW - 2.2;
        col = ln ? (lit ? '#8a3ad0' : '#8a7a5c') : w * (vx + vy) < 0 ? '#e6dcc0' : '#d2c6a4';
        if (lit && Math.hypot(s_, Math.abs(w) - 3.8) < 1.5) col = '#d8a8ff'; }
      c.fillStyle = col; c.fillRect(Math.round(p.x) + x, Math.round(p.y) + y, 1, 1);
    }
    if (lit) { c.fillStyle = '#efe6cc'; const k = (flip - 1.5) * 1.6; c.fillRect(Math.round(p.x + vx * k - 1), Math.round(p.y + vy * k - 4 - (flip % 2)), 2, 3);       // a page lifting in the draught
      for (let q = 0; q < 6; q++) { const f = (t * 1.5 + q / 6) % 1; c.globalAlpha = 1 - f; c.fillStyle = q % 2 ? '#e0b8ff' : '#ffffff'; c.fillRect(Math.round(p.x - 7 + q * 2.8 + Math.sin(t * 4 + q) * 2), Math.round(p.y - 3 - f * 16), 1, 1); } c.globalAlpha = 1; }
  },
  // the beam: a broad shaft of violet light, white down its heart, lilac then purple toward its edges, pulses running out
  // along it, a turning flare where it leaves the page and a bigger one where it lands, and its glow on the floor beneath
  star(c, x, y, R, t) {                 // an eight-pointed star of light, turning slowly, pulsing
    const k = 0.85 + 0.15 * Math.sin(t * 14); c.globalAlpha = 0.4; c.fillStyle = '#9a4af0';
    for (let j = -4; j <= 4; j++) { const hw = Math.round(Math.sqrt(16 - j * j) * 1.1); c.fillRect(Math.round(x) - hw, Math.round(y) + j, hw * 2 + 1, 1); }
    c.globalAlpha = 1;
    for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 + t * 0.9, len = (q % 2 ? R * 0.5 : R) * k; for (let j = 0; j <= len; j++) { c.fillStyle = j < len * 0.35 ? '#ffffff' : j < len * 0.7 ? '#e2c4ff' : '#b060f8'; c.fillRect(Math.round(x + Math.cos(a) * j), Math.round(y + Math.sin(a) * j * 0.85), 1, 1); } }
    c.fillStyle = '#ffffff'; c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
  },
  drawOver(G, c) {
    if (typeof Books !== 'undefined' && Books.draw) { try { Books.draw(c); } catch (e) { console.warn('Books.draw', e); } }
    for (const b of this.breath) {            // his breath: small pale puffs that swell and thin
      const k = b.t / b.life, R = 1 + k * 2.2, x = Math.round(b.x), y = Math.round(b.y - b.z);
      c.globalAlpha = 0.55 * (1 - k); c.fillStyle = '#d4d0dc';
      for (let j = -Math.floor(R); j <= Math.floor(R); j++) { const hw = Math.floor(Math.sqrt(Math.max(0, R * R - j * j))); c.fillRect(x - hw, y + j, hw * 2 + 1, 1); }
      c.fillStyle = '#f0eef4'; c.fillRect(x - 1, y - Math.floor(R), 1, 1);
    }
    c.globalAlpha = 1;
    for (const s_ of this.ironShards) {       // the iron skin's shards, tumbling and falling (light chips, dark chips)
      const x = Math.round(s_.x), y = Math.round(s_.y - s_.z), f = Math.floor(s_.life * 20) % 2;
      c.globalAlpha = Math.min(1, s_.life * 3); c.fillStyle = '#100e14'; c.fillRect(x - 1, y - 1, f ? 3 : 2, f ? 2 : 3);
      c.fillStyle = s_.c === 0 ? '#e4e8f0' : s_.c === 1 ? '#9aa0ae' : '#5c6070'; c.fillRect(x, y, f ? 2 : 1, f ? 1 : 2);
    }
    c.globalAlpha = 1;
    if (this.out && !this.end && this.aimEnd) {             // where the beam will go: motes strung from the page to the first wall
      const [ax, ay] = this.o, [bx, by] = this.aimEnd, L = Math.hypot(bx - ax, by - ay) || 1, ph = (G.time * 30) % 7;
      for (let i = 10 + ph; i < L - 3; i += 7) { const x = Math.round(ax + (bx - ax) * i / L), y = Math.round(ay + (by - ay) * i / L); c.fillStyle = '#1a0a2c'; c.fillRect(x, y + 1, 2, 2); c.fillStyle = i % 14 < 7 ? '#e2c4ff' : '#b060f8'; c.fillRect(x, y, 2, 2); }
      c.fillStyle = '#e2c4ff'; for (let q = 0; q < 12; q++) { const a = q / 12 * TAU; c.fillRect(Math.round(bx + Math.cos(a) * 5), Math.round(by + Math.sin(a) * 4), 1, 1); }
      this.star(c, ax, ay, 5, G.time);
    }
    if (!this.end) return;
    const [x0, y0] = this.o, [x1, y1] = this.end, L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, px = -uy, py = ux, t = G.time;
    c.globalAlpha = 0.16; c.fillStyle = '#a050ff';                                    // its light on the floor
    for (let i = 0; i <= L; i += 2) { const hw = 9 + Math.sin(i * 0.1 - t * 20) * 2; c.fillRect(Math.round(x0 + ux * i - hw), Math.round(y0 + this.gy + uy * i - 2), Math.round(hw * 2), 5); }
    for (let pass = 0; pass < 3; pass++) for (let i = 2; i <= L; i += 0.5) {      // outer glow first, the white heart last, so nothing speckles it
      const x = x0 + ux * i, y = y0 + uy * i, pulse = Math.sin(i * 0.13 - t * 24), wob = Math.sin(i * 0.045 + t * 8) * 1.2;
      const half = 9 + pulse * 2.2 + (i < 22 ? (i - 22) * 0.34 : 0) + (L - i < 14 ? (14 - (L - i)) * 0.6 : 0);
      for (let k = -Math.ceil(half); k <= Math.ceil(half); k++) {
        const d = Math.abs(k), e = Math.abs(k + wob); if (e > half || (d < 1.5 ? 2 : d < 5.4 ? 1 : 0) !== pass) continue;           // (only the outer edge wavers; the bands inside are solid)
        if (d < 1.5) { c.globalAlpha = 1; c.fillStyle = '#ffffff'; }
        else if (d < 3.0) { c.globalAlpha = 1; c.fillStyle = '#e2c4ff'; }
        else if (d < 5.4) { c.globalAlpha = 0.9; c.fillStyle = '#b060f8'; }
        else if (d < 7.8) { c.globalAlpha = 0.6; c.fillStyle = '#7a28d8'; }
        else { c.globalAlpha = 0.3 * (1 - (e - 7.8) / Math.max(0.5, half - 7.8)) + 0.06; c.fillStyle = '#4a14a0'; }
        c.fillRect(Math.round(x + px * k), Math.round(y + py * k), 1, 1);
      }
      if (pass === 2 && i % 1 === 0 && (i + Math.floor(t * 70)) % 17 === 0) { c.globalAlpha = 0.9; c.fillStyle = '#f0dcff'; const o = half + 2 + ((i * 7) % 5); c.fillRect(Math.round(x + px * o), Math.round(y + py * o), 1, 1); c.fillRect(Math.round(x - px * (o + 1)), Math.round(y - py * (o + 1)), 1, 1); }
    }
    const flare = (fx, fy, R, n) => {
      c.globalAlpha = 0.5; c.fillStyle = '#8a3ae0'; for (let y = -R; y <= R; y++) { const hw = Math.round(Math.sqrt(R * R - y * y)); c.fillRect(Math.round(fx) - hw, Math.round(fy) + y, hw * 2, 1); }
      c.globalAlpha = 1;
      for (let q = 0; q < n; q++) { const a = q / n * TAU + t * 3, len = R * (q % 2 ? 1.2 : 2.1) * (0.85 + 0.15 * Math.sin(t * 30 + q)); c.fillStyle = q % 2 ? '#d8a8ff' : '#ffffff'; for (let j = 0; j < len; j++) c.fillRect(Math.round(fx + Math.cos(a) * j), Math.round(fy + Math.sin(a) * j * 0.85), j < len * 0.45 ? 2 : 1, j < len * 0.45 ? 2 : 1); }
      const r2 = Math.round(R * 0.6); c.fillStyle = '#ffffff'; for (let y = -r2; y <= r2; y++) { const hw = Math.round(Math.sqrt(r2 * r2 - y * y)); c.fillRect(Math.round(fx) - hw, Math.round(fy) + y, hw * 2, 1); }
    };
    flare(x1, y1, 12, 12);
    this.star(c, x0, y0, 11, t);                           // the star burning on the page, where the beam is born
    c.globalAlpha = 1;
  },
  // a round-bellied flask, 20 x 22: a corked neck with a lip, thick glass lit from the upper left, the draught inside in three
  // tones under a bright meniscus, a long glint down the glass, bubbles
  flask(c, x, y, P) {
    const cx = x + 10, cy = y + 14, R = 7.5, px = (i, j, col) => { c.fillStyle = col; c.fillRect(i, j, 1, 1); };
    for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) {
      const r = Math.hypot(i + 0.5, j + 0.5); if (r > R) continue;
      let col;
      if (r > R - 1) col = '#0c0a10';
      else if (r > R - 2.1) col = i + j < -3 ? '#e4f0f8' : i + j < 4 ? '#9fb4c6' : '#62788c';
      else if (j < -3) col = '#28303c';
      else if (j === -3) col = P[3];
      else { const t = i * 0.55 + j * 0.85; col = t < -1.5 ? P[2] : t < 3.2 ? P[1] : P[0]; }
      px(cx + i, cy + j, col);
    }
    for (let j = 0; j < 5; j++) { px(cx - 3, y + 3 + j, '#0c0a10'); px(cx + 2, y + 3 + j, '#0c0a10'); px(cx - 2, y + 3 + j, '#e4f0f8'); px(cx - 1, y + 3 + j, '#9fb4c6'); px(cx, y + 3 + j, '#9fb4c6'); px(cx + 1, y + 3 + j, '#62788c'); }
    for (let i = -4; i <= 3; i++) { px(cx + i, y + 3, i === -4 || i === 3 ? '#0c0a10' : i < 0 ? '#e4f0f8' : '#9fb4c6'); px(cx + i, y + 2, '#0c0a10'); }
    for (let j = 0; j < 3; j++) for (let i = -2; i <= 1; i++) px(cx + i, y - 1 + j, j === 0 && i < 1 ? '#d8a860' : i === 1 || j === 2 ? '#7a5628' : '#b98a4a');
    for (let i = -3; i <= 2; i++) px(cx + i, y - 2, '#0c0a10'); px(cx - 3, y - 1, '#0c0a10'); px(cx - 3, y, '#0c0a10'); px(cx + 2, y - 1, '#0c0a10'); px(cx + 2, y, '#0c0a10');
    for (let j = 0; j < 5; j++) px(cx - 4, cy - 2 + j, '#ffffff'); px(cx - 3, cy + 3, '#ffffff'); px(cx - 5, cy, '#ffffff');
    px(cx + 1, cy + 1, P[3]); px(cx + 3, cy + 3, P[3]); px(cx - 1, cy + 4, P[3]); px(cx + 2, cy - 1, P[2]);
    if (P[4]) { for (const [i, j] of [[-1, -5], [0, -7], [1, -9], [-1, -10]]) px(cx + i + Math.round(Math.sin(Game.time * 3 + j) * 0.6), y + j + 2, P[4]); }   // a dark fume off the strength draught
    if (P.swirl) {                          // quicksilver: a bright silver thread curling through the green-gold, turning slowly
      const ph = Game.time * 2.2;
      for (let q = 0; q < 9; q++) { const a = q * 0.75 + ph, rr_ = 1.2 + q * 0.45; const i = Math.round(Math.cos(a) * rr_ * 1.2), j = Math.round(Math.sin(a) * rr_ * 0.6) + 2; if (Math.hypot(i + 0.5, j + 0.5) < R - 2.4 && j > -3) px(cx + i, cy + j, q < 3 ? '#ffffff' : q < 6 ? '#e8eef0' : '#b8c8c0'); }
      px(cx - 2, cy + 5, '#f4f8d8'); px(cx + 3, cy, '#f4f8d8');
    }
    if (P.iron) {                           // iron skin: the cork is an iron cap riveted down, a band of iron round the shoulder
      for (let i = -3; i <= 2; i++) { px(cx + i, y - 2, '#0c0a10'); px(cx + i, y - 1, i < 0 ? '#c8ccd8' : i < 2 ? '#8e92a0' : '#5a5c68'); px(cx + i, y, i < 0 ? '#8e92a0' : '#5a5c68'); }
      px(cx - 4, y - 1, '#0c0a10'); px(cx - 4, y, '#0c0a10'); px(cx + 3, y - 1, '#0c0a10'); px(cx + 3, y, '#0c0a10');
      px(cx - 2, y, '#ffffff'); px(cx + 1, y, '#e4e8f0');                                   // the two rivets on the cap
      for (let i = -6; i <= 5; i++) { const j = cy - 4 + Math.round(Math.abs(i + 0.5) * 0.25); if (Math.hypot(i + 0.5, j - cy + 0.5) < R - 0.8) { px(cx + i, j, i < -2 ? '#c8ccd8' : i < 2 ? '#8e92a0' : '#4a4c58'); px(cx + i, j + 1, '#2a2c34'); } }
      px(cx - 4, cy - 4, '#ffffff'); px(cx + 3, cy - 3, '#e4e8f0');                          // rivets on the band
    }
  },
  // the draughts' colours: deep, mid, light, meniscus (and what each adds)
  FLASK: {
    heal: ['#8a1420', '#d02c34', '#f0584c', '#ff9a8a'],
    str: ['#07050c', '#1e1230', '#3c2460', '#8a5ad0', '#5a3a8a'],
    haste: Object.assign(['#3e5a14', '#7a9e28', '#b8d040', '#eef6a8'], { swirl: true }),
    iron: Object.assign(['#24262e', '#464a56', '#70768a', '#aab0be'], { iron: true }),
  },
  // an ancient tome, 18 x 22: a cover banded in gold with studded corners, a sign on it, the page block showing down its right
  // and along its foot, a ribbon marking the place. kind: 'beam' (violet, a burning star), 'weight' (deep blue, a black disc
  // ringed in light), 'thorns' (oxblood leather, a briar coiled round it, thorns standing off it, a bead of blood), 'chains'
  // (black hide crossed with two iron chains and a padlock)
  TOME: {
    beam: { e: '#0c0612', sp: '#2a1444', hi: '#7a48b0', mid: '#4c2678', lo: '#341a56', band: '#c89a3a' },
    weight: { e: '#060a16', sp: '#101a3a', hi: '#4a62a8', mid: '#1c2a5a', lo: '#121c40', band: '#c89a3a' },
    thorns: { e: '#100608', sp: '#2a0c0c', hi: '#8a3a2a', mid: '#5a1a16', lo: '#3e1010', band: '#b08a3a' },
    chains: { e: '#08080a', sp: '#18161c', hi: '#56525e', mid: '#2e2c34', lo: '#222026', band: '#8e92a0' },
  },
  tome(c, x, y, t, kind) {
    if (kind === true) kind = 'weight'; kind = kind || 'beam';
    const T = this.TOME[kind] || this.TOME.beam, px = (i, j, col) => { c.fillStyle = col; c.fillRect(x + i, y + j, 1, 1); };
    for (let j = 0; j < 21; j++) for (let i = 0; i < 16; i++) {
      const e = i === 0 || j === 0 || i === 15 || j === 20;
      let col = e ? T.e : i < 3 ? (j % 7 === 3 ? T.band : T.sp) : j === 1 ? T.hi : i === 14 || j === 19 ? T.lo : T.mid;
      if (kind !== 'chains' && !e && i >= 5 && i <= 13 && j >= 3 && j <= 17 && (i === 5 || i === 13 || j === 3 || j === 17)) col = (i === 5 || j === 3) ? '#f0d070' : '#b8862c';
      px(i, j, col);
    }
    if (kind !== 'chains') for (const [i, j] of [[4, 2], [13, 2], [4, 17], [13, 17]]) { px(i, j, '#f0d070'); px(i + 1, j, '#c89a3a'); px(i, j + 1, '#c89a3a'); px(i + 1, j + 1, '#8a6420'); }
    for (let j = 2; j < 21; j++) { px(16, j, j % 2 ? '#e8dcb8' : '#b8a880'); px(17, j, T.e); }
    for (let i = 2; i < 17; i++) { px(i, 21, i % 3 ? '#e8dcb8' : '#b8a880'); px(i, 22, T.e); }
    const k = 0.8 + 0.2 * Math.sin(t * 5), sx = 9, sy = 10;
    if (kind === 'beam') for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4, len = (q % 2 ? 2.2 : 4.6) * k; for (let d = 0; d <= len; d++) px(Math.round(sx + Math.cos(a) * d), Math.round(sy + Math.sin(a) * d), d < 1.2 ? '#ffffff' : d < 3 ? '#e2c4ff' : '#b060f8'); }
    if (kind === 'weight') for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const r = Math.hypot(i, j); if (r <= 4.2) px(9 + i, 10 + j, r > 3.1 ? '#b8d0ff' : r > 2.2 ? '#4a6ad0' : '#03040a'); }
    if (kind === 'thorns') {
      // a briar: a dark green stem looping round the middle of the cover, thorns standing off it, a red bead at one point
      const stem = [[6, 15], [6, 14], [7, 13], [7, 12], [8, 11], [9, 11], [10, 10], [11, 9], [11, 8], [10, 7], [9, 6], [8, 6], [7, 7], [7, 8], [8, 9], [9, 9], [10, 8], [12, 11], [12, 12], [11, 13], [11, 14], [12, 15]];
      for (const [i, j] of stem) px(i + 1, j + 1, '#14200c');
      for (const [i, j] of stem) px(i, j, i + j < 18 ? '#6a9a34' : '#3e6a22');
      for (const [i, j] of [[6, 13], [9, 12], [12, 10], [8, 5], [11, 7], [10, 14], [13, 16], [5, 16]]) { px(i, j, '#e4d8b0'); }
      for (const [i, j] of [[6, 14], [11, 8], [9, 6], [12, 15]]) px(i, j, '#9ac850');
      const drip = (t * 0.6) % 1; px(13, 10, '#e02a24'); px(13, 11, '#9a1418'); if (drip > 0.5) px(13, 12 + Math.floor((drip - 0.5) * 6), '#b81c1c');
    }
    if (kind === 'chains') {
      // two iron chains crossing the cover corner to corner, a padlock where they cross
      const link = (i, j, horiz) => { const w = horiz ? 3 : 2, h = horiz ? 2 : 3; for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) { const edge = a === 0 || b === 0 || a === w - 1 || b === h - 1; if (edge) px(i + a, j + b, (a + b) < 2 ? '#d4d8e2' : '#8e92a0'); } };
      for (let q = 0; q < 6; q++) { link(3 + q * 2, 2 + q * 3, q % 2 === 0); link(13 - q * 2, 2 + q * 3, q % 2 === 1); }
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) px(7 + i, 9 + j, j === 0 ? '#f0d070' : i === 4 || j === 4 ? '#8a6420' : '#c89a3a');      // the lock's body
      px(9, 11, '#100c08'); px(9, 12, '#100c08'); px(8, 8, '#a4a8b6'); px(10, 8, '#a4a8b6'); px(8, 7, '#c8ccd8'); px(9, 7, '#c8ccd8'); px(10, 7, '#c8ccd8');   // keyhole, shackle
      if ((t * 0.7) % 3 < 0.2) px(8, 10, '#ffffff');
    }
    px(11, 20, '#c8282c'); px(11, 21, '#c8282c'); px(11, 22, '#8a1420'); px(12, 22, '#c8282c');
  },
  // a slot's picture (20 x 22 at x, y): the draught's flask or the book
  icon(c, x, y, k, t) {
    if (this.FLASK[k]) return this.flask(c, x, y, this.FLASK[k]);
    if (this.TOME[k]) return this.tome(c, x + 1, y, t, k);
  },
  // the hotbar: dark square slots along the bottom edge (src/ui.js replaces this with its own; this plain one shows without it)
  hud(G, c) {
    const S = 30, gap = 4, n = 6, x0 = Math.round(W / 2 - (n * S + (n - 1) * gap) / 2), y0 = H - S - 4;
    this.slots.forEach((q, i) => {
      const x = x0 + i * (S + gap);
      c.fillStyle = '#08080c'; c.fillRect(x, y0, S, S); c.fillStyle = '#1b1c24'; c.fillRect(x + 2, y0 + 2, S - 4, S - 4);
      if (q) this.icon(c, x + 5, y0 + 5, q.k, G.time);
      const cd = this.cdFrac(i); if (cd > 0 && q) { c.fillStyle = 'rgba(4,4,8,0.75)'; c.fillRect(x + 2, y0 + 2, S - 4, Math.round((S - 4) * cd)); }
    });
  },
};
