// FEEL — the verbs: the guard and the parry, the riposte, the kick. Things that change how a fight is played: the roll no longer
// answers everything.
//
//   THE GUARD (hold Shift, or a pad's LB): he raises his weapon across him as a bar (the haft, the shaft; the sword held by the
//   blade) and edges along slowly behind it, turned to his aim. A blow from in front is taken on it: it costs stamina by the
//   blow's weight (a light claw little, a heavy one much) and drives him back a step; a heavy blow (the Forsworn's sweep, the
//   Shieldbearer's bash, a boss's blow) or one he hasn't the breath for breaks the guard: his arms flung wide, he reels for half a
//   second and part of it gets through. Stamina comes back slowly behind the guard. Blows from behind or the side are not met.
//   THE PARRY: the guard raised (pressed) in the last 0.17 s before a blow lands meets it: a ringing deflect, sparks, a short
//   hit-stop, no stamina, and the attacker is knocked off balance (its posture broken: a cracked-guard glyph over it). Pressed
//   again and again it gives way to a shorter window, so it can't be mashed. Cutting into a demon's wind-up (the old parry) is
//   the same clash.
//   UNBLOCKABLE: the Forsworn's slam and charge, the ram's charge, leap and stomp, the monoliths' sweeps and grabs, bile and
//   vomit, bloaters, traps and falls. Each warns with a red glint (and a low ring) as it starts: roll.
//   THE RIPOSTE: attack a foe whose posture is broken (parried, a Shieldbearer's guard beaten down, kicked into a wall, the
//   Forsworn staggered or his plate torn off, the ram dazed) and he finishes it: a lunge and a brutal move by weapon (the sword's
//   thrust and wrench, the flail brought down over his head, the halberd's chop, the javelin driven in overhand), a beat of slow
//   motion and the camera pushed in, untouchable for its frames. It kills most things; an elite loses a third of its health, a
//   boss an eighth.
//   THE KICK (F, or a pad's B): a front kick, little harm, some stamina, a great shove by the foe's weight: demons fly into walls
//   (a wall stops them hard: posture broken), off ledges into pits and the ruin's drop, onto spikes, into fire and crushers and
//   bile, into each other (bowling); it batters a Shieldbearer's guard from the front, barely moves the Forsworn (a stagger only
//   with his plate gone) and doesn't move a boss. Barrels roll and crates slide, and break where they stop.
//   THE AI: the pack keeps its attack tokens. Against his guard some demons feint (the tell, then nothing, then the real one),
//   some hold off and circle until he lowers it, some press on; the Forsworn goes for the unblockable slam, the Shieldbearer for
//   the bash that breaks a guard.
// Frames: sprites/knight/verbs/ (source/make_knight.py, KNIGHT_VERBS=1): guard, gwalk, ghit, parry, broken, kick, riposte, for
// every look and weapon. Tests: parry, kick, riposte.
'use strict';

const Verbs = {
  STATES: new Set(['guard', 'parry', 'gbroken', 'kick', 'riposte', 'kneel']),
  PARRY_WIN: 0.17, PARRY_MASH: 0.07, GUARD_ARC: 75 * DEG, GUARD_SPEED: 0.42, KICK_ST: 14, KICK_CD: 0.35,
  fx: [], sliders: [], seen: new Set(), ctx: null, zoomT: 0, zoomK: 0, stats: null,
  reset() { this.fx = []; this.sliders = []; this.ctx = null; this.zoomT = 0; this.zoomK = 0; this.stats = { blocks: 0, parries: 0, breaks: 0, ripostes: 0, kicks: 0, slams: 0, bowled: 0, unblockable: 0, tells: 0, falls: 0, slid: 0, feints: 0, waits: 0 }; },

  // ---------------------------------------------------------------- the sheets
  build() {
    const looks = [['knight', 'plate'], ['knightMail', 'mail'], ['knightBrig', 'brig'], ['knightLeather', 'leather']];
    for (const w of ['sword', 'flail', 'halberd', 'spear']) {
      const j = Pack.J(`knight/verbs/knight_verbs_${w}.json`); if (!j) continue;
      const A = {}; for (const k in j.animations) A[k] = new Anim(j.animations[k]);
      for (const [key, look] of looks) {
        const im = j.images && j.images[look] && Pack.I('knight/verbs/' + j.images[look]); if (!im || !Pack[key]) continue;
        Pack[key]['v:' + w] = { json: j, sheet: new Sheet(im, j.frame.w, j.frame.h, j.feet.x, j.feet.y), anim: A, wpf: j.weapon_per_frame.frames, gear: j.gear_per_frame.frames, foot: j.foot, contact: j.contact, look };
      }
    }
  },
  sheet(P) { const K = P.kit(); return (K && K['v:' + P.weapon]) || Pack.knight['v:' + P.weapon] || null; },
  // show a verb's frame: anim name, time into it (or a column index with idx)
  show(P, anim, t, idx) {
    const S = this.sheet(P); if (!S || !S.anim[anim]) { P.vS = null; return false; }
    P.vS = S; P.vAnim = anim; P.vCol = idx !== undefined ? S.anim[anim].from + Math.min(idx, S.anim[anim].n - 1) : S.anim[anim].col(t);
    return true;
  },

  // ---------------------------------------------------------------- input
  held() {
    if (Input.scripted) return !!(Input.scripted.held && Input.scripted.held.has('guard'));
    const p = Input.pad(); return Input.keys.has('ShiftLeft') || Input.keys.has('ShiftRight') || !!(p && ((p.buttons[4] && p.buttons[4].pressed) || (p.buttons[6] && p.buttons[6].pressed)));
  },
  // ---------------------------------------------------------------- the knight's side
  // from his standing (or walking): the guard raised, or a kick
  fromMove(P, mv, G) {
    if (P.bookOut || !P.alive) { Input.consume('guard'); Input.consume('kick'); return false; }
    if (Input.consume('kick') || (Input.buffered('kick') && Input.consume('kick'))) return this.startKick(P, G);
    const fresh = Input.consume('guard');
    if (fresh || this.held()) { this.startGuard(P, G, fresh); return true; }
    return false;
  },
  // out of a blow's recovery: the guard or a kick
  cancel(P, mv, G) {
    if (Input.buffered('kick')) { Input.consume('kick'); return this.startKick(P, G); }
    if (Input.buffered('guard') || this.held()) { const f = Input.consume('guard'); this.startGuard(P, G, f); return true; }
    return false;
  },
  startGuard(P, G, fresh) {
    P.state = 'guard'; P.t = 0; P.guardT = 0; P.ghitT = 0; P.gdist = 0; P.invuln = false;
    if (fresh) this.press(P, G);
    P.face = P.aim; this.show(P, 'guard', 0, 0);
    if (!P.guardSeen) { P.guardSeen = true; Audio2.play('mail', 1.1); }
    this.hint('guard');
  },
  // a press of the guard: the parry's window opens (shorter if he presses again and again)
  press(P, G) {
    const since = G.time - (P.pressAt === undefined ? -9 : P.pressAt);
    P.parryWin = since > 0.5 ? this.PARRY_WIN : this.PARRY_MASH; P.pressAt = G.time;
  },
  tick(P, dt, mv, G) {
    switch (P.state) {
      case 'guard': return this.tickGuard(P, dt, mv, G);
      case 'parry': return this.tickParry(P, dt, mv, G);
      case 'gbroken': return this.tickBroken(P, dt, mv, G);
      case 'kick': return this.tickKick(P, dt, mv, G);
      case 'riposte': return this.tickRiposte(P, dt, mv, G);
      case 'kneel': return this.kneelStep(G, dt, typeof Oaths !== 'undefined' ? Oaths.choice : null);
    }
  },
  // ---------------------------------------------------------------- kneeling at an oath altar (src/oaths.js holds the world while
  // its choice is up and runs Oaths.choiceStep; this rides on it): down onto his knee as the tablets come, a breathing hold while
  // they stand, and up again as they go (sworn or dismissed); the last of the rise plays once the world moves again
  kneelStep(G, dt, C) {
    const P = G.player; if (!P || !P.alive) return;
    if (P.state !== 'kneel') { if (!C) return; P.state = 'kneel'; P.kt = 0; P.kph = 'down'; P.invuln = false; }
    P.vx = P.vy = 0; P.kt += dt;
    if ((!C || C.phase === 'close') && P.kph !== 'up') { P.kph = 'up'; P.kt = 0; }
    const S = this.sheet(P); if (!S || !S.anim.kneel) { if (!C) P.state = 'move'; return; }
    const ms = S.json.animations.kneel.ms, at = (i0, n, t) => { let s = 0; for (let i = 0; i < n; i++) { s += ms[i0 + i] / 1000; if (t < s) return i0 + i; } return -1; };
    let i;
    if (P.kph === 'down') { i = at(0, 4, P.kt); if (i < 0) { P.kph = 'hold'; P.kt = 0; } }
    if (P.kph === 'hold') i = 4 + (Math.floor(P.kt / (ms[4] / 1000)) % 2);
    if (P.kph === 'up') { i = at(6, 3, P.kt); if (i < 0) { P.state = 'move'; P.vS = null; return; } }
    this.show(P, 'kneel', 0, i); P.anim = P.vAnim; P.col = P.vCol; P.row = rowOf(P.face);
  },
  tickGuard(P, dt, mv, G) {
    P.guardT += dt; P.ghitT -= dt;
    // a re-press while it is up (let go and pressed again in the same breath): a fresh window
    if (Input.consume('guard')) this.press(P, G);
    P.face = P.aim;
    const S = P.runSpeed() * this.GUARD_SPEED * (P.slow > 0 ? 0.6 : 1), tx = mv.x * S, ty = mv.y * S;
    P.vx = approach(P.vx, tx, S / 0.08 * dt); P.vy = approach(P.vy, ty, S / 0.08 * dt);
    if (P.ghitT > 0) { P.vx = P.gpx; P.vy = P.gpy; P.gpx *= Math.pow(0.002, dt); P.gpy *= Math.pow(0.002, dt); }
    const sp = Math.hypot(P.vx, P.vy);
    if (P.ghitT > 0) this.show(P, 'ghit', 0.21 - P.ghitT);
    else if (P.guardT < 0.06) this.show(P, 'guard', 0, 0);
    else if (sp > 8) {
      P.gdist += sp * dt; const was = Math.floor((P.gdist - sp * dt) / 16), now = Math.floor(P.gdist / 16);
      this.show(P, 'gwalk', 0, Math.floor(P.gdist / 16) % 4);
      if (now !== was) { P.footstep(now % 2 ? 1 : -1, sp); }
    } else this.show(P, 'guard', 0, 1);
    // let go: down it comes (a tap still gives the parry its window)
    if (!this.held() && P.guardT > 0.1) { P.state = 'move'; return; }
    if (Input.buffered('roll') && P.rollCd <= 0) return P.startRoll(mv, G);
    if (Input.consume('kick')) return this.startKick(P, G);
    if (Input.consume('attack')) return P.startAttack(0, G);
    if (Input.consume('heavy')) return P.startHeavy(G);
  },
  tickParry(P, dt, mv, G) {
    this.show(P, 'parry', P.vt = (P.vt || 0) + dt);
    P.vx *= Math.pow(0.004, dt); P.vy *= Math.pow(0.004, dt);
    if (P.vt > 0.05 && Input.buffered('attack')) { Input.consume('attack'); return P.startAttack(0, G); }   // straight into the riposte
    if (P.vt > 0.05 && Input.consume('kick')) return this.startKick(P, G);
    if (P.vt >= 0.26) { if (this.held()) { P.state = 'guard'; P.guardT = 0.2; P.ghitT = 0; } else P.state = 'move'; }
  },
  tickBroken(P, dt, mv, G) {
    P.vt += dt; this.show(P, 'broken', P.vt);
    P.vx *= Math.pow(0.01, dt); P.vy *= Math.pow(0.01, dt);
    if (P.vt >= 0.55) { P.state = 'move'; Input.consume('guard'); }
  },

  // ---------------------------------------------------------------- what struck him
  // The blow on its way to his hurt: can the guard take it? { ok, heavy } (ok false: unblockable). The striker is whoever's
  // update the blow came from (Game.update); some blows say for themselves (Verbs.ctx, set round a call by the wrappers below).
  blowInfo(G, dmg) {
    if (this.ctx) return this.ctx;
    const e = G.striker; if (!e || !(e instanceof Enemy)) return { ok: false };
    const heavy = dmg >= 22;
    if (e instanceof Demon) return { ok: e.state === 'attack', heavy };
    if (typeof Shieldbearer !== 'undefined' && e instanceof Shieldbearer) return { ok: e.state === 'chop' || e.state === 'bash', heavy: heavy || e.state === 'bash' };
    if (typeof Brute !== 'undefined' && e instanceof Brute) return { ok: e.state === 'sweep', heavy: true };
    if (typeof Ram !== 'undefined' && e instanceof Ram) return { ok: e.state === 'attack', heavy: true };
    if (typeof HeadCrawler !== 'undefined' && e instanceof HeadCrawler) return { ok: true, heavy };
    if (typeof Gullet !== 'undefined' && e instanceof Gullet) return { ok: e.state === 'bite', heavy };
    return { ok: false };
  },
  // his hurt asks first: true if the guard took it (parried, blocked), a number if it broke the guard (what gets through)
  guardHit(G, P, dmg, ang) {
    if (P.state !== 'guard' && P.state !== 'parry') return false;
    const info = this.blowInfo(G, dmg), from = (ang || 0) + Math.PI;
    if (!info.ok) { this.stats.unblockable++; return false; }
    if (Math.abs(angDiff(P.aim, from)) > this.GUARD_ARC) return false;             // from the side or behind: not met
    const src = this.ctx && this.ctx.src ? this.ctx.src : G.striker;
    if (G.time - (P.pressAt === undefined ? -9 : P.pressAt) <= (P.parryWin || this.PARRY_WIN)) { this.parry(G, P, src, ang, dmg); return true; }
    const cost = dmg * (info.heavy ? 2.2 : dmg > 12 ? 1.5 : 1.1);
    if (info.heavy || cost > P.st + 0.5 || P.windT > 0) return this.breakGuard(G, P, src, ang, dmg);
    this.block(G, P, src, ang, dmg, cost); return true;
  },
  // where the steel is: his weapon's middle on this frame (world), for sparks
  steel(P) {
    const g = P.grip(), a = g.a, L = P.weapon === 'halberd' ? 14 : P.weapon === 'flail' ? 5 : 9;
    return { x: g.x + Math.cos(a) * L, y: g.y + Math.sin(a) * L };
  },
  block(G, P, src, ang, dmg, cost) {
    this.stats.blocks++;
    if (!P.tireless()) { if (P.stGhost <= P.st + 0.5) { P.stGhost = P.st; P.stGhostT = 0.45; } P.st = Math.max(0, P.st - cost * (P.arm().stam || 1)); P.stPause = 0.6; }
    else { P.stGhost = Math.max(P.stGhost, P.st); }
    P.blockFlash = 0.18; P.ghitT = 0.21; P.gpx = Math.cos(ang) * 110; P.gpy = Math.sin(ang) * 110; P.iframes = Math.max(P.iframes, 0.12);
    const s = this.steel(P), back = ang + Math.PI;
    FX.spark(s.x, s.y, back + rr(-0.4, 0.4), 7, 180, '#ffe0b0'); FX.spark(s.x, s.y, back, 3, 120, '#ffa050');
    FX.glint(s.x, s.y, 5, 0.14, 'steel'); Light.flash(s.x, s.y, 30, '255,220,180', 0.08);
    this.fx.push({ k: 'arc', P, a: back, t: 0, life: 0.2, R: 13, col: ['#e8eef6', '#9aa6b8'] });
    G.hitstop = Math.max(G.hitstop, 3); Cam.shake(0.14); Cam.kick(ang, 1.5);
    Audio2.play('ironBlock', rr(0.95, 1.08), { x: s.x, y: s.y }); Audio2.play('clang', 0.8, { x: s.x, y: s.y, vol: 0.5 });
    this.hint('kick', 0.7);
  },
  breakGuard(G, P, src, ang, dmg) {
    this.stats.breaks++;
    const through = Math.max(1, Math.round(dmg * 0.3)), s = this.steel(P);
    if (!P.tireless()) { P.stGhost = Math.max(P.stGhost, P.st); P.st = 0; P.winded(); }
    FX.spark(s.x, s.y, ang + Math.PI, 12, 230, '#fff0c8'); FX.spark(s.x, s.y, ang, 6, 160, '#ff8a3a'); FX.ring(s.x, s.y, 3, 22, 0.22, '#e8dcc8');
    Light.flash(s.x, s.y, 46, '255,210,160', 0.14); G.hitstop = Math.max(G.hitstop, 7); Cam.shake(0.5); Cam.kick(ang, 4);
    Audio2.play('ironShatter', 0.8, { x: s.x, y: s.y }); Audio2.play('hitHeavy', 0.9, { x: P.x, y: P.y }); Audio2.play('tired', 1);
    this.hint('break');
    return through;
  },
  // after what got through has been taken (his own hurt): beaten aside, reeling
  broken(G, P, ang) {
    if (!P.alive || P.state === 'dead') return;
    P.state = 'gbroken'; P.vt = 0; P.ghitT = 0; this.show(P, 'broken', 0);
    P.vx = Math.cos(ang) * 190; P.vy = Math.sin(ang) * 190; P.iframes = Math.min(P.iframes, 0.35);
  },
  parry(G, P, src, ang, dmg) {
    this.stats.parries++;
    P.state = 'parry'; P.vt = 0; P.iframes = Math.max(P.iframes, 0.2); P.vx = Math.cos(ang) * 40; P.vy = Math.sin(ang) * 40;
    this.show(P, 'parry', 0);
    const s = this.steel(P), back = ang + Math.PI;
    FX.spark(s.x, s.y, back + rr(-0.3, 0.3), 16, 300, '#fff4e0'); FX.spark(s.x, s.y, back - 0.9, 6, 220, '#ffd080'); FX.spark(s.x, s.y, back + 0.9, 6, 220, '#ffd080');
    FX.ring(s.x, s.y, 2, 26, 0.2, '#fff4e0'); FX.glint(s.x, s.y, 10, 0.3, 'steel'); FX.impact(s.x, s.y, back, true);
    Light.flash(s.x, s.y, 64, '255,236,210', 0.18); G.hitstop = Math.max(G.hitstop, 8); Cam.shake(0.3); Cam.kick(back, 2);
    Audio2.play('clang', 1.55, { x: s.x, y: s.y }); Audio2.play('clang', 1.15, { x: s.x, y: s.y, vol: 0.7 }); Audio2.play('glint', 1.2);
    this.fx.push({ k: 'ring', x: s.x, y: s.y, t: 0, life: 0.3 }, { k: 'arc', P, a: back, t: 0, life: 0.3, R: 16, col: ['#fff8e8', '#ffd070'] });
    if (src && src instanceof Enemy && !src.dead) this.offBalance(G, src, Math.atan2(src.y - P.y, src.x - P.x));
    this.hint('parry');
  },
  // ---------------------------------------------------------------- posture
  // knocked off balance: open for a riposte while postureT runs (a cracked-guard glyph over it). A boss takes three parries
  // to be opened; the rest reel at once.
  offBalance(G, e, away, clash) {
    if (!e || e.dead) return;
    if (e.boss) {
      e.vPost = (e.vPost || 0) + 1; e.flashF = 3;
      if (e.vPost >= 3) { e.vPost = 0; this.open(e, 1.8); }
      return;
    }
    if (typeof Brute !== 'undefined' && e instanceof Brute) { e.begin('stagger'); this.open(e, Math.max(1.2, this.seqLen('stagger'))); }
    else if (typeof Shieldbearer !== 'undefined' && e instanceof Shieldbearer) { if (e.state !== 'broken') e.breakGuard(G, away); this.open(e, typeof SB_OPEN !== 'undefined' ? SB_OPEN : 1.6); }
    else if (e.mass >= 50) this.open(e, 1.2);
    else {
      this.open(e, 1.5); if (e.stagger) e.stagger(1.5);
      if (e.rake) { e.rake.emitting = false; e.rake = null; }
      e.vx = Math.cos(away) * 70; e.vy = Math.sin(away) * 70;
    }
    e.parryUntil = G.time + (e.postureT || 0);
    if (typeof AI !== 'undefined' && AI.done) try { AI.done(e, G, 'stun'); } catch (err) {}
  },
  open(e, t) { const was = e.postureT > 0; e.postureT = Math.max(e.postureT || 0, t); e.postureMax = Math.max(e.postureT, was ? e.postureMax || t : t); if (!was) { e.glyphT = 0; this.hint('riposte'); } },
  seqLen(st) { const q = typeof BRUTE_SEQ !== 'undefined' && BRUTE_SEQ[st]; return q ? q.reduce((s, x) => s + x[1], 0) : 0; },

  // ---------------------------------------------------------------- the riposte
  // the foe it would take: reeling, in reach, in front of him (or right against him)
  riposteTarget(P, G) {
    let best = null, bs = 1e9;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable || e.hidden || !(e.postureT > 0) || e.held > 0) continue;
      const d = Math.hypot(e.x - P.x, e.y - P.y) - e.r, a = Math.abs(angDiff(P.aim, Math.atan2((e.y - 12) - (P.y - 14), e.x - P.x)));   // (his aim is taken from his chest)
      if (d > 46 || (a > 1.2 && d > 12)) continue;
      const s = d + a * 20; if (s < bs) { bs = s; best = e; }
    }
    return best;
  },
  tryRiposte(P, G) {
    if (P.weapon === 'spear' && P.spears <= 0) return false;
    const e = this.riposteTarget(P, G); if (!e || !this.sheet(P)) return false;
    this.stats.ripostes++;
    const S = this.sheet(P), an = S.anim.riposte, ci = (S.contact && S.contact.riposte) || 1;
    P.state = 'riposte'; P.vt = 0; P.rTarget = e; P.rDone = false; P.rWrench = false; P.invuln = true; P.rCt = an.start(ci); P.rEnd = an.total;
    P.atk = P.face = Math.atan2(e.y - P.y, e.x - P.x); P.cur = null; P.combo = 0;
    e.held = an.total + 0.05; e.vx = e.vy = 0; e.postureT = Math.max(e.postureT, 0.2);
    this.show(P, 'riposte', 0);
    Audio2.play('swingHeavy', 0.85);
    G.slow = Math.max(G.slow, 0.08); this.zoomT = 0.01;
    return true;
  },
  tickRiposte(P, dt, mv, G) {
    P.vt += dt; this.show(P, 'riposte', P.vt); P.invuln = true;
    const e = P.rTarget;
    if (e && !P.rDone && !e.dead) {                                                 // the lunge: in to where the blow lands, never through
      const a = Math.atan2(e.y - P.y, e.x - P.x), d = Math.hypot(e.x - P.x, e.y - P.y), want = e.r + (P.weapon === 'halberd' ? 22 : P.weapon === 'flail' ? 15 : 11);
      P.face = P.atk = a; const sp = clamp((d - want) * 14, -60, 260); P.vx = Math.cos(a) * sp; P.vy = Math.sin(a) * sp;
    } else { P.vx *= Math.pow(0.002, dt); P.vy *= Math.pow(0.002, dt); }
    if (!P.rDone && P.vt >= P.rCt) { P.rDone = true; this.finish(G, P, e); }
    if (P.rDone && !P.rWrench && P.vt >= P.rCt + 0.12) { P.rWrench = true; this.wrench(G, P, e); }
    if (P.vt >= P.rEnd) { P.state = 'move'; P.invuln = false; P.rTarget = null; if (e && !e.dead) e.held = 0; }
  },
  DEATH: { sword: 'sweep', flail: 'crush', halberd: 'chop', spear: 'impale' },
  finish(G, P, e) {
    if (!e || e.dead) return;
    const w = P.weapon, a = Math.atan2(e.y - P.y, e.x - P.x), elite = !!(e.elite || e.mod || (typeof Brute !== 'undefined' && e instanceof Brute) || (typeof Shieldbearer !== 'undefined' && e instanceof Shieldbearer));
    const dmg = e.boss ? Math.round(e.maxHp * 0.125) : elite ? Math.max(60, Math.round(e.maxHp * 0.34)) : e.hp + 999;
    const cut = w === 'sword' ? a + Math.PI / 2 : a, z = w === 'flail' || w === 'halberd' ? (e.hitZ || 18) + 8 : e.hitZ;
    e.held = 0; e.postureT = 0;
    const killed = G.hitEnemy(P, e, { dmg, kb: e.boss ? 0 : 200, heavy: true, finisher: true, stop: 6, shake: 0.75, kick: 6, death: this.DEATH[w], weapon: 'riposte', wpn: w, riposte: true, z }, cut, a);
    if (!killed && !e.dead) { e.held = 0.35; if (!e.boss && e.stagger) e.stagger(0.6); }
    // more of it than a blow: the blood thrown along the weapon's way, meat, and the slow beat with the camera pushed in
    const bz = z || 18, n = Math.round(30 * TUNE.gore);
    Blood.spray(e.x, e.y, bz, a, 0.5, n, 260); Blood.spray(e.x, e.y, bz, a + Math.PI, 0.6, n * 0.4, 120, { vzMin: 40, vzMax: 140 });
    Blood.mistPuff(e.x, e.y, bz, a, 10, 70); Blood.splat(e.x + Math.cos(a) * 6, e.y + Math.sin(a) * 4, 2.2);
    for (let k = 0; k < (killed ? 3 : 1); k++) Gore.chunk(e.x, e.y, bz, a + rr(-0.6, 0.6), rr(80, 180), { bleed: 1 });
    if (w === 'flail' || w === 'halberd') { FX.puff(e.x, e.y, 10, 50, null, '#5a4a40'); FX.ring(e.x, e.y, 3, 30, 0.3, '#c8b8a0'); Audio2.play('slam', 0.9); }
    Audio2.play(w === 'spear' || w === 'sword' ? 'skewer' : 'hitHeavy', 0.9); Audio2.play('gore', 0.85);
    G.slow = Math.max(G.slow, 0.3); this.zoomT = Math.max(this.zoomT, 0.02);
    G.hitstop = Math.max(G.hitstop, 8); Cam.shake(0.6); Cam.kick(a, 5);
  },
  // the second beat (the wrench, the grind, the haul): more blood from where it went in
  wrench(G, P, e) {
    const x = e ? e.x : P.x + Math.cos(P.face) * 16, y = e ? e.y : P.y + Math.sin(P.face) * 12, a = P.face;
    Blood.spray(x, y, 14, a + (P.weapon === 'sword' ? Math.PI / 2 : 0), 0.7, Math.round(18 * TUNE.gore), 190); Blood.splat(x, y, 1.4);
    Audio2.play('splat', 0.8); Audio2.play('impale', 0.7); Cam.shake(0.25);
  },

  // ---------------------------------------------------------------- the kick
  startKick(P, G) {
    if (!this.sheet(P)) return false;
    if ((P.kickCd || 0) > 0) return false;
    if (!P.spend(this.KICK_ST)) return true;                                     // too tired: refused with the tell
    this.stats.kicks++;
    P.state = 'kick'; P.vt = 0; P.kicked = false; P.face = P.aim; P.kickCd = this.KICK_CD + 0.45; P.vx *= 0.3; P.vy *= 0.3;
    this.show(P, 'kick', 0); Audio2.play('swing', 0.7); Audio2.play('step', 1.2);
    this.hint('kick');
    return true;
  },
  tickKick(P, dt, mv, G) {
    P.vt += dt; this.show(P, 'kick', P.vt);
    const S = this.sheet(P), an = S.anim.kick, ci = (S.contact && S.contact.kick) || 2;
    if (an.index(P.vt) === 1 && !P.kickStep) { P.kickStep = true; P.vx = Math.cos(P.face) * 70; P.vy = Math.sin(P.face) * 70; }
    P.vx *= Math.pow(0.02, dt); P.vy *= Math.pow(0.02, dt);
    if (!P.kicked && P.vt >= an.start(ci)) { P.kicked = true; P.kickStep = false; this.kickHit(G, P); }
    if (P.vt > an.start(3)) {
      if (Input.buffered('roll') && P.rollCd <= 0) return P.startRoll(mv, G);
      if (Input.buffered('attack')) { Input.consume('attack'); return P.startAttack(0, G); }
      if (Input.buffered('guard') || (this.held() && P.vt > an.start(4))) { const f = Input.consume('guard'); return this.startGuard(P, G, f); }
    }
    if (P.vt >= an.total) { P.state = 'move'; P.kickStep = false; }
  },
  // where his boot is now (world)
  foot(P) {
    const S = P.vS, f = S && S.foot && S.foot[ROWS[P.row] + '/' + P.vAnim + (P.vCol - S.anim[P.vAnim].from)];
    return f ? { x: P.x + f[0] - 48, y: P.y + f[1] - 72 + f[2], h: f[2] } : { x: P.x + Math.cos(P.face) * 12, y: P.y + Math.sin(P.face) * 8, h: 8 };
  },
  kickHit(G, P) {
    const a = P.face, fx = P.x + Math.cos(a) * 14, fy = P.y + Math.sin(a) * 10, ft = this.foot(P); let n = 0;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable || e.hidden || e.held > 0) continue;
      const d = Math.hypot(e.x - P.x, (e.y - P.y) * 1.15) - e.r, da = Math.abs(angDiff(a, Math.atan2(e.y - P.y, e.x - P.x)));
      if (d > 20 || (da > 1.0 && d > 6)) continue;
      this.kickEnemy(G, P, e, a); n++;
    }
    // barrels roll, crates slide
    if (typeof PropRoom !== 'undefined') for (const h of G.hazards) if (h instanceof PropRoom) for (const b of h.breaks) {
      if (b.gone || b.kicked || Math.hypot(b.x - fx, (b.y - fy) * 1.2) > b.r + 9) continue;
      this.kickProp(G, h, b, a); n++;
    }
    FX.puff(ft.x, P.y + Math.sin(a) * 6, 3, 30, a, '#6a5c56');
    this.fx.push({ k: 'arc', P, a, t: 0, life: 0.16, R: 5, n: 3, cx: P.x + Math.cos(a) * 9, cy: P.y - 8 + Math.sin(a) * 6, col: ['#f4ead8', '#8a8070'] });   // the boot's swish
    if (n) { G.hitstop = Math.max(G.hitstop, 4); Cam.shake(0.25); Cam.kick(a, 2.5); Audio2.play('hitHeavy', 1.35, { x: fx, y: fy, vol: 0.7 }); Audio2.play('step', 0.6); }
    else Audio2.play('swing', 1.1);
  },
  kickEnemy(G, P, e, a) {
    const hx = e.x, hy = e.y - (e.hitZ || 18) * 0.6;
    FX.spark(hx, hy, a, 4, 140, '#e8d8c0'); FX.impact(hx, hy, a, false);
    if (e.boss || e.mass >= 50) { Audio2.play('clang', 0.6, { x: e.x, y: e.y, vol: 0.4 }); FX.puff(e.x, e.y, 3, 20, a); return; }   // a boss doesn't shift
    if (typeof Brute !== 'undefined' && e instanceof Brute) {                       // the Forsworn: a shove, a stagger only with his plate gone
      if (e.armour && e.armour.broken && e.state !== 'stagger' && e.state !== 'daze') { e.begin('stagger'); this.open(e, Math.max(1, this.seqLen('stagger'))); this.kickMove(e, a, 70); }
      else { e.vx += Math.cos(a) * 25; e.vy += Math.sin(a) * 25; Audio2.play('ironBlock', 0.7, { x: e.x, y: e.y }); }
      return;
    }
    if (typeof Shieldbearer !== 'undefined' && e instanceof Shieldbearer && e.blocks({ weapon: 'sword' }, a)) {
      e.block(G, P, { dmg: 30, heavy: true, weapon: 'kick' }, a, a);              // the boot on the boards: the guard batters down
      this.kickMove(e, a, 80); return;
    }
    G.hitEnemy(P, e, { dmg: 3, kb: 1, stop: 3, shake: 0.2, kick: 2, death: 'crush', weapon: 'kick', z: 10 }, a, a);
    if (e.dead) return;
    if (e.stagger && e.state !== 'pop' && e.state !== 'swell') e.stagger(0.7);
    this.kickMove(e, a, 380 / Math.pow(Math.max(0.5, e.mass || 1), 0.6));
    if ((e.mass || 1) < 3) e.vz = Math.max(e.vz || 0, 45);
  },
  kickMove(e, a, v) { e.kv = v; e.kdir = a; e.kickT = 1.2; e.kgen = e.kgen || 0; e.bowled = e.bowled || new Set(); e._kx = e.x; e._ky = e.y; e.vx = Math.cos(a) * v; e.vy = Math.sin(a) * v; },
  kickProp(G, h, b, a) {
    b.kicked = true; for (const i of b.cells) h.A.mask[i] = 0; b.cells = []; G.navs = {};
    const v = b.kind === 'barrel' ? 250 : 170;
    this.sliders.push({ h, b, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, roll: b.kind === 'barrel' });
    Audio2.play('crate', 1.3, { x: b.x, y: b.y }); FX.puff(b.x, b.y, 4, 30, a, '#6a5c56'); this.stats.slid++;
  },

  // ---------------------------------------------------------------- each step, after the enemies have moved
  afterEnemies(G, dt) {
    const P = G.player; if (P) P.kickCd = (P.kickCd || 0) - dt;
    for (const e of G.enemies) {
      if (e.dead) continue;
      // posture: open while it runs; some states are open of themselves (a beaten guard, a daze, the Forsworn staggered, the plate gone)
      if (e.postureT > 0) { e.postureT -= dt; e.glyphT = (e.glyphT || 0) + dt; }
      const sb = typeof Shieldbearer !== 'undefined' && e instanceof Shieldbearer, br = typeof Brute !== 'undefined' && e instanceof Brute;
      if (sb && e.state === 'broken') this.open(e, 0.25);
      if (br && (e.state === 'daze' || e.state === 'stagger')) this.open(e, 0.25);
      if (br && e.armour && e.armour.broken && !e._vPlate) { e._vPlate = true; this.open(e, 1.6); }
      if (typeof Ram !== 'undefined' && e instanceof Ram && e.state === 'dazed') this.open(e, 0.25);
      // the red glint: an attack that can't be blocked is starting
      if (e.state !== e._vst) { const t = this.redTell(e, e.state); if (t) this.tell(G, t.x, t.y, e); e._vst = e.state; }
      if (e.kickT > 0) this.kicked(G, e, dt);
      if (P && !this.seen.has('guard') && e.state === 'attack' && Math.hypot(e.x - P.x, e.y - P.y) < 110) this.hint('guard');   // (the first blow coming at him: how to meet it)
    }
    this.slide(G, dt);
    this.bile(G, dt);
  },
  redTell(e, st) {
    const head = () => { const h = e.P && e.P.sheet && e.headPoint ? (() => { try { return e.headPoint(); } catch (er) { return null; } })() : null; return h || { x: e.x, y: e.y - (e.height || 30) * 0.8 }; };
    if (typeof Brute !== 'undefined' && e instanceof Brute && (st === 'slam' || st === 'wind')) return head();
    if (typeof Ram !== 'undefined' && e instanceof Ram && (st === 'wind' || st === 'leapWind' || st === 'stomp')) return head();
    if (typeof Blob !== 'undefined' && e instanceof Blob && (st === 'heave' || st === 'convulse' || st === 'vomit')) return { x: e.x, y: e.y - (e.height || 60) * 0.7 };
    if (typeof Gullet !== 'undefined' && e instanceof Gullet && (st === 'heave' || st === 'spit')) return head();
    if (e instanceof Bloater && st === 'swell') return { x: e.x, y: e.y - 30 };
    return null;
  },
  tell(G, x, y, e) {
    this.stats.tells++;
    this.fx.push({ k: 'red', x, y, t: 0, life: 0.5, e, ox: e ? x - e.x : 0, oy: e ? y - e.y : 0 });
    Light.flash(x, y, 34, '255,40,30', 0.22); Audio2.play('glint', 0.55, { x, y }); Audio2.play('clang', 0.5, { x, y, vol: 0.35 });
    this.hint('red');
  },
  // a kicked body flying: walls stop it hard, it bowls others over, it keeps its way while the kick lasts
  kicked(G, e, dt) {
    e.kickT -= dt; const A = G.arena;
    const moved = Math.hypot(e.x - e._kx, e.y - e._ky), want = e.kv * dt;
    const ax = e.x + Math.cos(e.kdir) * (e.r + 3), ay = e.y + Math.sin(e.kdir) * (e.r + 3);
    if (e.kv > 70 && moved < want * 0.4 && A.blocked(ax, ay, 2)) {                  // into a wall: it stops dead, stunned
      this.stats.slams++;
      const dmg = Math.round(6 + e.kv / 30);
      FX.puff(ax, ay, 9, 40, e.kdir + Math.PI, '#6a5c56'); FX.spark(ax, ay - 10, e.kdir + Math.PI, 5, 120, '#ffd8a0'); Blood.splat(e.x + Math.cos(e.kdir) * e.r, e.y, 0.9);
      Cam.shake(0.35); G.hitstop = Math.max(G.hitstop, 5); Audio2.play('stoneLand', 1.1, { x: ax, y: ay }); Audio2.play('hitHeavy', 0.8, { x: e.x, y: e.y });
      e.kv = 0; e.kickT = 0; e.vx = -Math.cos(e.kdir) * 30; e.vy = -Math.sin(e.kdir) * 30;
      const k = G.hitEnemy(null, e, { dmg, kb: 1, heavy: true, death: 'crush', stop: 3, z: 14 }, e.kdir, e.kdir + Math.PI);
      if (!k && !e.dead) { if (e.stagger && !(typeof Shieldbearer !== 'undefined' && e instanceof Shieldbearer)) e.stagger(1.6); this.offBalance(G, e, e.kdir + Math.PI); this.open(e, 1.6); }
      return;
    }
    // bowling: what it flies into goes over too
    if (e.kv > 110 && e.kgen < 3) for (const o of G.enemies) {
      if (o === e || o.dead || o.hidden || o.boss || o.mass >= 6 || e.bowled.has(o) || o.held > 0) continue;
      if (Math.hypot(o.x - e.x, o.y - e.y) > e.r + o.r + 2) continue;
      e.bowled.add(o); this.stats.bowled++;
      const b = Math.atan2(o.y - e.y, o.x - e.x), dir = e.kdir + angDiff(e.kdir, b) * 0.5;
      G.hitEnemy(null, o, { dmg: 4, kb: 1, stop: 2, shake: 0.2, death: 'crush', z: 12 }, dir, dir);
      if (!o.dead) { if (o.stagger) o.stagger(0.6); this.kickMove(o, dir, e.kv * 0.75 / Math.pow(Math.max(0.5, o.mass || 1), 0.3)); o.kgen = e.kgen + 1; o.bowled.add(e); }
      e.kv *= 0.5; Audio2.play('hit', 0.8, { x: o.x, y: o.y });
    }
    e.kv *= Math.exp(-4.0 * dt);
    if (e.kv < 20 || e.kickT <= 0) { e.kickT = 0; e.kv = 0; e.kgen = 0; e.bowled = null; e.lastKick = Game.time; return; }
    e.vx = Math.cos(e.kdir) * e.kv; e.vy = Math.sin(e.kdir) * e.kv; e._kx = e.x; e._ky = e.y;
    if (G.frame % 3 === 0) FX.puff(e.x, e.y, 1, 16, e.kdir + Math.PI, '#5a4a40');
  },
  // barrels and crates kicked along: a barrel rolls far, a crate scrapes; they break where they stop, or on whatever they meet
  slide(G, dt) {
    const A = G.arena;
    this.sliders = this.sliders.filter(s => {
      const b = s.b; if (b.gone) return false;
      s.t += dt; const nx = b.x + s.vx * dt, ny = b.y + s.vy * dt, dir = Math.atan2(s.vy, s.vx), sp = Math.hypot(s.vx, s.vy);
      let hit = A.blocked(nx + Math.cos(dir) * b.r, ny + Math.sin(dir) * b.r * 0.8, 2) || (A.pitNear && A.pitNear(nx, ny, 2));
      for (const e of G.enemies) if (!e.dead && !e.hidden && Math.hypot(e.x - nx, (e.y - ny) * 1.2) < e.r + b.r) {
        hit = true; G.hitEnemy(null, e, { dmg: 12, kb: 1, heavy: true, death: 'crush', stop: 2, z: 8 }, dir, dir);
        if (!e.dead && !e.boss && e.mass < 6) { if (e.stagger) e.stagger(0.7); this.kickMove(e, dir, sp * 0.8 / Math.pow(Math.max(0.5, e.mass || 1), 0.5)); }
        break;
      }
      if (hit || sp < 24 || s.t > 2.5) { s.h.smash(G, b, dir); Audio2.play('crate', 0.9, { x: b.x, y: b.y }); return false; }
      b.x = nx; b.y = ny; const k = Math.exp(-(s.roll ? 1.1 : 3.2) * dt); s.vx *= k; s.vy *= k;
      if (G.frame % (s.roll ? 4 : 2) === 0) FX.puff(b.x, b.y, 1, 14, dir + Math.PI, '#6a5c56');
      return true;
    });
  },
  // a body kicked (or fallen) into fresh bile is eaten by it
  bile(G, dt) {
    if (typeof BilePool === 'undefined') return;
    const pools = G.hazards.filter(h => h instanceof BilePool && h.fresh < (BilePool.HURT || 5)); if (!pools.length) return;
    for (const e of G.enemies) {
      if (e.dead || e.boss || !(e.kickT > 0 || Game.time - (e.lastKick || -9) < 3)) continue;
      if (!pools.some(p => p.depth(e.x, e.y) > 0.3)) continue;
      if ((e.bileT = (e.bileT || 0) - dt) > 0) continue; e.bileT = 0.4;
      G.hitEnemy(null, e, { dmg: 7, kb: 1, death: 'crush', stop: 1, z: 6 }, -Math.PI / 2, -Math.PI / 2);
      FX.puff(e.x, e.y, 2, 16, -Math.PI / 2, '#3a4a2a'); Audio2.play('squelch', 1.2, { x: e.x, y: e.y });
    }
  },

  // ---------------------------------------------------------------- the camera push, and what is drawn in the world
  after(G, dt) {
    if (this.zoomT > 0) { this.zoomT += dt; }
    const T = this.zoomT, k = T <= 0 ? 0 : T < 0.12 ? T / 0.12 : T < 0.55 ? 1 : Math.max(0, 1 - (T - 0.55) / 0.35);
    if (T > 0.9) this.zoomT = 0;
    this.zoomK = k;
    if (typeof BossCine !== 'undefined' && k > 0 && !G.cine) BossCine.zoom = Math.max(BossCine.zoom || 1, 1 + 0.16 * easeOutCubic(k));
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter(f => f.t < f.life);
    if (P_(G)) { const P = G.player; P.blockFlash = (P.blockFlash || 0) - dt; }
  },
  draw(c, G) {
    const P = G.player; if (!P) return;
    // the guard's reach: a faint arc of steel on the floor in front of him, brighter as a blow is taken
    if ((P.state === 'guard' || P.state === 'parry') && P.alive) {
      const hot = P.blockFlash > 0 || P.state === 'parry';
      for (let i = -4; i <= 4; i++) {
        const a = P.aim + i * this.GUARD_ARC / 4.5, x = Math.round(P.x + Math.cos(a) * 15), y = Math.round(P.y + 1 + Math.sin(a) * 10);
        c.globalAlpha = hot ? 0.9 : 0.35 + 0.1 * Math.sin(Game.time * 6); c.fillStyle = hot ? '#fff0d8' : Math.abs(i) === 4 ? '#5a6478' : '#a8b4c8'; c.fillRect(x, y, 1, 1);
      }
      c.globalAlpha = 1;
    }
    // the cracked guard over a foe knocked off balance
    for (const e of G.enemies) if (!e.dead && e.postureT > 0 && !e.hidden) this.glyph(c, e);
    for (const f of this.fx) {
      if (f.k === 'red') this.redGlint(c, f);
      else if (f.k === 'arc') this.arc(c, f);
      else if (f.k === 'ring') { const k = f.t / f.life, r = Math.round(4 + k * 14); c.globalAlpha = 1 - k; c.fillStyle = '#fff0d8'; for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + k; c.fillRect(Math.round(f.x + Math.cos(a) * r), Math.round(f.y + Math.sin(a) * r * 0.8), 1, 1); } c.globalAlpha = 1; }
    }
  },
  // a blow met: a crescent of light on the guard's side of him, at his chest, fading out as it widens
  arc(c, f) {
    const P = f.P, k = f.t / f.life, R = f.R + k * 4, cx = f.cx !== undefined ? f.cx : P.x, cy = f.cy !== undefined ? f.cy : P.y - 14, n = f.n || 7;
    for (let i = -n; i <= n; i++) {
      const a = f.a + i * 0.16, w = 1 - Math.abs(i) / 8, x = Math.round(cx + Math.cos(a) * R), y = Math.round(cy + Math.sin(a) * R * 0.75);
      c.globalAlpha = (1 - k) * (0.4 + 0.6 * w); c.fillStyle = f.col[1]; c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3);
      c.fillStyle = f.col[0]; c.fillRect(x, y, 1, 1);
    }
    c.globalAlpha = 1;
  },
  // the glyph: a little kite of steel split down the middle, the halves knocked apart, over its head; it pops in, then pulses as
  // the opening runs out
  GLYPH: ['..aa.bb..', '.aAa.bBb.', 'aAAa.bBBb', 'aAA..BBb.', '.aAa.bBb.', '..aa.bb..', '...a.b...'],
  glyph(c, e) {
    const hp = (() => { try { return e.headPoint && e.P && e.P.sheet ? e.headPoint() : null; } catch (er) { return null; } })();
    const top = hp ? Math.min(hp.y - 9, e.y - e.z - (e.height || 30) - 2) : e.y - e.z - (e.height || 30) - 4;
    const t = e.glyphT || 0, pop = t < 0.12 ? Math.round((1 - t / 0.12) * -3) : 0, left = e.postureT, blink = left < 0.5 && Math.floor(left * 12) % 2 === 0;
    const x0 = Math.round((hp ? hp.x : e.x) - 4), y0 = Math.round(top - 7 + pop), spread = t < 0.12 ? 0 : 1;
    const C = { a: '#2a1a14', A: blink ? '#e8c890' : '#f4ead8', b: '#2a1a14', B: blink ? '#c89850' : '#e0b870' };
    c.fillStyle = '#0c080a';
    this.GLYPH.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const ch = row[x]; if (ch === '.') continue; const dx = ch === 'a' || ch === 'A' ? -spread : spread; c.fillRect(x0 + x + dx - 1, y0 + y, 1, 1); c.fillRect(x0 + x + dx + 1, y0 + y, 1, 1); c.fillRect(x0 + x + dx, y0 + y - 1, 1, 1); c.fillRect(x0 + x + dx, y0 + y + 1, 1, 1); } });
    this.GLYPH.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const ch = row[x]; if (ch === '.') continue; const dx = ch === 'a' || ch === 'A' ? -spread : spread; c.fillStyle = C[ch]; c.fillRect(x0 + x + dx, y0 + y, 1, 1); } });
    if (t < 0.2) { c.globalAlpha = 1 - t / 0.2; c.fillStyle = '#fff4e0'; c.fillRect(x0 + 4, y0 - 2, 1, 11); c.fillRect(x0 - 1, y0 + 3, 11, 1); c.globalAlpha = 1; }
  },
  // the red glint: a four-point star, red with a hot core, that flares and shrinks
  redGlint(c, f) {
    const k = f.t / f.life, s = Math.round((k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8) * 8);
    const x = Math.round(f.e && !f.e.dead ? f.e.x + f.ox : f.x), y = Math.round(f.e && !f.e.dead ? f.e.y + f.oy : f.y);
    if (s <= 0) return;
    c.fillStyle = '#5a0a08'; c.fillRect(x - s - 1, y - 1, s * 2 + 3, 3); c.fillRect(x - 1, y - s - 1, 3, s * 2 + 3);
    c.fillStyle = '#ff2a1a'; c.fillRect(x - s, y, s * 2 + 1, 1); c.fillRect(x, y - s, 1, s * 2 + 1);
    const m = Math.max(1, s >> 1); c.fillStyle = '#ff8a6a'; c.fillRect(x - m, y, m * 2 + 1, 1); c.fillRect(x, y - m, 1, m * 2 + 1);
    c.fillStyle = '#ffe8e0'; c.fillRect(x, y, 1, 1);
    if (s > 3) { c.fillStyle = '#c81a10'; c.fillRect(x - 2, y - 2, 1, 1); c.fillRect(x + 2, y - 2, 1, 1); c.fillRect(x - 2, y + 2, 1, 1); c.fillRect(x + 2, y + 2, 1, 1); }
  },

  // ---------------------------------------------------------------- first-time words
  HINTS: {
    guard: ['GUARD', 'HOLD SHIFT: BLOWS FROM THE FRONT COST STAMINA, NOT BLOOD'],
    parry: ['PARRY', 'GUARD JUST AS IT LANDS: IT RINGS OFF AND LEAVES THEM OPEN'],
    riposte: ['RIPOSTE', 'ATTACK ONE THAT REELS (THE CRACKED GUARD): A FINISHER'],
    kick: ['KICK', 'F: INTO WALLS, OFF LEDGES, ONTO SPIKES, INTO EACH OTHER'],
    break: ['GUARD BROKEN', 'A HEAVY BLOW, OR NO BREATH LEFT: IT BEATS THE GUARD ASIDE'],
    red: ['A RED GLINT', 'THAT ONE CANNOT BE BLOCKED OR PARRIED: ROLL'],
  },
  hint(k, p) {
    if (this.seen.has(k) || typeof UI === 'undefined' || !UI.toast || (p && rnd() > p)) return;
    if (Game.manual && !Game.hints) return;
    this.seen.add(k); const h = this.HINTS[k]; if (h) UI.toast(null, h[0], h[1]);
  },
};
function P_(G) { return G && G.player; }

// ------------------------------------------------------------------ wiring
{
  // the sheets, once the pack is in
  const build0 = Pack.build; Pack.build = function () { const r = build0.apply(this, arguments); try { Verbs.build(); } catch (e) { console.warn('verbs sheets', e); } return r; };
  // input: roll on Space alone now (Shift is the guard); the guard pressed and the kick, buffered like the rest
  const poll0 = Input.poll;
  Input.poll = function (dt) {
    for (const k in this.buf) this.buf[k] -= dt;
    const S = this.scripted, p = this.pad(), K = this.pressed, m = this.mouse.pressed;
    const edge = (i, w) => p && p.buttons[i] && p.buttons[i].pressed && !this['_pv' + i];
    const hit = a => {
      if (S) return S.hit.has(a);
      switch (a) {
        case 'attack': return m[0] || K.has('KeyJ') || edge(2);
        case 'heavy': return m[2] || edge(3);
        case 'roll': return K.has('Space') || edge(0);
        case 'guard': return K.has('ShiftLeft') || K.has('ShiftRight') || edge(4) || edge(6);
        case 'kick': return K.has('KeyF') || m[1] || edge(1);
      }
      return false;
    };
    for (const a of ['attack', 'heavy', 'roll', 'guard', 'kick']) if (hit(a)) this.buf[a] = a === 'guard' ? 0.08 : TUNE.bufferTime;
    if (p) for (const i of [0, 1, 2, 3, 4, 6]) this['_pv' + i] = !!(p.buttons[i] && p.buttons[i].pressed);
  };
  if (typeof addEventListener !== 'undefined') addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  // his hurt: the guard first (before the brigandine's pip or the iron skin)
  const hurt0 = Knight.prototype.hurt;
  Knight.prototype.hurt = function (G, dmg, ang) {
    if (this.alive && !(this.iframes > 0) && !this.invuln && dmg > 0 && dmg < 900 && G) {
      const g = Verbs.guardHit(G, this, dmg, ang);
      if (g === true) return false;
      if (typeof g === 'number') { const r = hurt0.call(this, G, g, ang); if (this.alive) Verbs.broken(G, this, ang || 0); return r; }
    }
    return hurt0.apply(this, arguments);
  };
  // blows that say what they are: the monoliths' tentacles (a lash can be met; a sweep, a grab, a burrow can't), the Forsworn's slam
  const ctxWrap = (proto, name, f) => { if (!proto || !proto[name]) return; const o = proto[name]; proto[name] = function () { const was = Verbs.ctx; Verbs.ctx = f.call(this); try { return o.apply(this, arguments); } finally { Verbs.ctx = was; } }; };
  if (typeof Tentacle !== 'undefined') {
    ctxWrap(Tentacle.prototype, 'impact', function () { return { ok: !this.grabbing && !this.dig, heavy: !!this.head || (this.dmg || 0) >= 18, src: this.o }; });
    ctxWrap(Tentacle.prototype, 'sweepHit', function () { return { ok: false }; });
    for (const nm of ['sweep', 'lash']) {
      const o = Tentacle.prototype[nm];
      Tentacle.prototype[nm] = function () {
        const r = o.apply(this, arguments);
        if ((nm === 'sweep' || this.grabbing) && typeof Game !== 'undefined' && Game.player) { try { const a = this.anchor(); Verbs.tell(Game, a.x, a.y - 12, null); } catch (e) {} }
        return r;
      };
    }
  }
  if (typeof Brute !== 'undefined') {
    ctxWrap(Brute.prototype, 'impact', function () { return { ok: false }; });
    ctxWrap(Brute.prototype, 'charging', function () { return { ok: false }; });
  }
  // the old Monolith's lash (the sheet-driven class) and the bloater's blast: never
  // the world layer: drawn with the effects over everything standing
  const over0 = FX.drawOver; FX.drawOver = function (c) { const r = over0.apply(this, arguments); try { if (typeof Game !== 'undefined' && Game.player) Verbs.draw(c, Game); } catch (e) { console.warn('verbs draw', e); } return r; };
  // each step: the camera push
  const upd0 = Game.update; Game.update = function (dt) { const r = upd0.call(this, dt); try { if (this.player && !this.paused) Verbs.after(this, dt); } catch (e) { console.warn('verbs', e); } return r; };
  const setup0 = Game.setup; Game.setup = function (o) { Verbs.reset(); return setup0.call(this, o); };
  // the oath altar's choice (src/oaths.js): he kneels through it
  if (typeof Oaths !== 'undefined' && Oaths.choiceStep) { const cs0 = Oaths.choiceStep; Oaths.choiceStep = function (G, dt) { const r = cs0.call(this, G, dt); try { Verbs.kneelStep(G, dt, this.choice); } catch (e) { console.warn('kneel', e); } return r; }; }
  Verbs.reset();
}

// ------------------------------------------------------------------ the pack against his guard (src/ai.js wrapped)
// Each demon gets a temper the first time it holds a token against his raised guard: it feints (the tell, then it breaks off and
// comes again), it waits (holds off, circling just out of reach until he lowers it or a while passes), or it presses (strikes into
// the guard, wearing his breath down). Heavy hitters go for what the guard can't take.
if (typeof AI !== 'undefined') {
  const melee0 = AI.melee;
  AI.melee = function (e, G, dt, speed, reach) {
    const m = melee0.call(this, e, G, dt, speed, reach), P = G.player;
    const guarding = P && P.alive && (P.state === 'guard' || P.state === 'parry');
    if (!(e instanceof Demon)) return m;
    if (!e.gstyle) e.gstyle = guarding ? (rnd() < 0.36 ? 'feint' : rnd() < 0.55 ? 'wait' : 'press') : null;
    if (!guarding) { e.waitG = 0; return m; }
    if (!e.gstyle) e.gstyle = rnd() < 0.36 ? 'feint' : rnd() < 0.55 ? 'wait' : 'press';
    const d = Math.hypot(P.x - e.x, P.y - e.y), ang = Math.atan2(P.y - e.y, P.x - e.x);
    if (e.gstyle === 'wait' && m.go && (e.waitG = (e.waitG || 0) + dt) < 1.7) {
      if (e.waitG <= dt * 1.5) Verbs.stats.waits++;
      m.go = false; e.side = e.side || (rnd() < 0.5 ? 1 : -1);
      const R = reach + 22; m.a = d > R ? ang + e.side * 0.6 : d < R - 8 ? ang + Math.PI - e.side * 0.6 : ang + e.side * Math.PI / 2; m.s = speed * 0.65; m.acc = 700; m.face = ang;
    }
    if (e.gstyle === 'feint' && m.go && !e.feintDone) e.feintPlan = true;
    return m;
  };
}
// the feint: once its tell is shown it breaks off (a growl, a hop back), and its next strike is the real one
{
  const upd = Demon.prototype.update;
  Demon.prototype.update = function (dt, G) {
    const r = upd.call(this, dt, G);
    if (this.feintPlan && this.state === 'attack' && !this.hitDone && this.attackPhase() >= 1.4) {
      const P = G.player;
      if (P && (P.state === 'guard' || P.state === 'parry')) {
        this.feintPlan = false; this.feintDone = true; Verbs.stats.feints++;
        this.state = 'recover'; this.t = 0.12; this.vx = -Math.cos(this.lock) * 120; this.vy = -Math.sin(this.lock) * 120;
        if (this.rake) { this.rake.emitting = false; this.rake = null; }
        Audio2.play('growl', 1.5, { x: this.x, y: this.y }); FX.puff(this.x, this.y, 3, 24, this.lock + Math.PI, '#5a4a40');
      }
    }
    if (this.state === 'chase' && this.feintDone && !(Game.player && Game.player.state === 'guard')) this.feintDone = false;
    return r;
  };
}
// the Forsworn against a raised guard: the slam (it can't be blocked); the Shieldbearer: the bash (it breaks one)
if (typeof Brute !== 'undefined') {
  const think0 = Brute.prototype.think;
  Brute.prototype.think = function (G, dt, d, ang) {
    const P = G.player;
    if (!this.dummy && P && P.alive && P.state === 'guard' && this.cd <= 0 && d < 70 && Math.abs(angDiff(this.face, ang)) < 0.9 && rnd() < dt * 3) {
      if (!(typeof AI !== 'undefined' && AI.holders && AI.isMelee(this) && (AI.live || []).length > 1 && !AI.holders.has(this))) { this.begin('slam'); this.face = this.slamFace(ang, d); this.lunged = false; return; }
    }
    return think0.call(this, G, dt, d, ang);
  };
}
if (typeof Shieldbearer !== 'undefined') {
  const think0 = Shieldbearer.prototype.think;
  Shieldbearer.prototype.think = function (G, dt, d, ang, want) {
    const P = G.player;
    if (!this.dummy && P && P.alive && P.state === 'guard' && this.cd <= 0 && d < 48 && rnd() < dt * 4) {
      if (!(typeof AI !== 'undefined' && AI.holders && (AI.live || []).length > 1 && !AI.holders.has(this))) { this.begin('bash'); return; }
    }
    return think0.call(this, G, dt, d, ang, want);
  };
}

// ------------------------------------------------------------------ tests
// parry: the entry hall. A demon's claw taken on the raised guard (a block: stamina, no blood); a second one met just as it lands
// (the parry: it reels, the cracked guard over it) and finished (the riposte); then the Forsworn, whose slam warns red and goes
// straight through the guard.
TESTS.parry = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2860, weapon: 'sword' }); this.label = 'TEST  guard, parry, riposte'; this.sub = 'a claw blocked; a claw parried, then the finisher; the Forsworn\'s slam: a red glint, no guard holds it';
  const P = this.player, G = this; this.showItems = false; Game.stamina = true;
  const mk = (x, y) => { const e = new Demon(x, y, { hp: 60 }); e.cd = 0.4; e.face = Math.atan2(P.y - y, P.x - x); e.gstyle = 'press'; this.enemies.push(e); return e; };
  const L = this.parryLog = { hp0: 0, blockHp: null, blockSt: null, parried: false, riposte: false, killed: false, slamHp: null, red: 0 };
  let a = mk(480, 2810), b = null, br = null, ph = 0, t0 = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; S.held.delete('guard');
    if (ph === 0) {                                                     // hold the guard: the claw lands on it
      aimAt(a.x, a.y - 10); S.held.add('guard'); if (t < 0.05) { press('guard'); L.hp0 = P.hp; }
      if (a.state === 'recover' && L.blockHp === null && a.hitDone) { L.blockHp = P.hp; L.blockSt = Math.round(P.st); }
      if (L.blockHp !== null && a.state === 'chase') { ph = 1; a.dummy = true; a.x = 380; a.y = 2900; a.state = 'idle'; b = mk(560, 2830); t0 = t; }
    } else if (ph === 1) {                                              // the parry: pressed just before it lands
      aimAt(b.x, b.y - 10);
      if (b.state === 'attack' && !b.pressed) { const st = b.P.anim.attack.start(b.P.json.strike.frame); if (b.t >= st - 0.1) { b.pressed = true; press('guard'); S.held.add('guard'); } }
      if (b.pressed && P.state !== 'move') S.held.add('guard');
      if (b.postureT > 0) { L.parried = true; if (P.state !== 'riposte' && !L.riposte) press('attack'); }
      if (P.state === 'riposte') L.riposte = true;
      if (b.dead) { L.killed = true; ph = 2; t0 = t; }
      if (t - t0 > 8) ph = 2;
    } else if (ph === 3) { if (t - t0 > 1.5) { aimAt(br.x, br.y - 20); } } else if (ph === 2) {                                              // the Forsworn
      if (!br) { br = new Brute(480, 2790, { hp: 400, armour: 14 }); br.face = Math.PI / 2; br.cd = 0.3; br.engaged = true; this.enemies.push(br); a.dead = true; P.hp = P.maxHp; }
      aimAt(br.x, br.y - 20); S.held.add('guard');
      if (br.state === 'slam') br.slammed = true;                        // (he chooses the slam against a raised guard)
      if (br.slammed && P.hp < P.maxHp && L.slamHp === null) { P.invuln = true; L.slamHp = P.hp; L.red = Verbs.stats.tells; L.unblockable = Verbs.stats.unblockable; L.slamState = br.state; ph = 3; t0 = t; }
    }
  };
};

// kick: into a wall (the entry hall's side), off the ledge into the chasm, onto the trap room's spikes, into a crowd (bowled
// over), and a barrel kicked rolling into a demon
TESTS.kick = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 430, py: 2850, weapon: 'sword' }); this.label = 'TEST  the kick'; this.sub = 'a wall, the chasm, the spikes, a crowd, a barrel';
  const P = this.player, G = this; this.showItems = false; P.invuln = true;
  const rooms = Props.testRooms(this.arena);
  const L = this.kickLog = { wall: null, pit: null, spikes: null, crowd: null, barrel: null };
  const put = (x, y) => { P.x = x; P.y = y; P.vx = P.vy = 0; P._px = x; P._py = y; Cam.snap(x, y - 14); };
  const dem = (x, y, o) => { const e = new Demon(x, y, Object.assign({ hp: 60, dummy: true }, o)); e.face = Math.atan2(P.y - y, P.x - x); this.enemies.push(e); return e; };
  const stages = [
    { at: [430, 2850], aim: [300, 2850], set() { this.e = [dem(413, 2850)]; }, done() { return Verbs.stats.slams > 0; }, log() { L.wall = { slams: Verbs.stats.slams, open: this.e[0].postureT > 0 || this.e[0].dead }; } },
    { at: [800, 1574], aim: [800, 1480], set() { this.e = [dem(800, 1548)]; this.d0 = Pits.deaths; }, done() { return Pits.deaths > this.d0; }, log() { L.pit = { fell: Pits.deaths - this.d0 }; } },
    { at: [496, 1990], aim: [496, 1900], set() { this.e = [dem(496, 1964, { hp: 20 })]; }, done() { return this.e[0].dead; }, wait: 5, log() { L.spikes = { dead: this.e[0].dead, y: Math.round(this.e[0].y) }; } },
    { at: [590, 2850], aim: [440, 2850], set() { this.e = [dem(573, 2850), dem(553, 2846), dem(535, 2854)]; this.b0 = Verbs.stats.bowled; }, done() { return Verbs.stats.bowled - this.b0 >= 2; }, log() { L.crowd = { bowled: Verbs.stats.bowled - this.b0, xs: this.e.map(e => Math.round(e.x)) }; } },
    { set() { const B = Props.rooms.flatMap(r => r.breaks).filter(b => !b.gone && b.kind === 'barrel' && b.y > 2740).sort((p, q) => q.x - p.x)[0] || Props.rooms.flatMap(r => r.breaks).find(b => !b.gone); this.b = B;
        if (B) { this.at = [B.x + B.r + 9, B.y]; this.aim = [B.x - 50, B.y]; this.e = [dem(B.x - 60, B.y)]; } else this.e = []; },
      done() { return !this.b || this.b.gone; }, log() { L.barrel = this.b ? { kind: this.b.kind, gone: this.b.gone, hit: this.e[0] && this.e[0].hp < 60 } : 'none'; } },
  ];
  let k = -1, t0 = 0, kicked = false;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 };
    const st = stages[k];
    if (k < 0 || (st && (st.done() && t - t0 > 1.2 || t - t0 > (st.wait || 3.2)))) {
      if (st) { st.log(); (L.times = L.times || []).push(Math.round(t * 10) / 10); for (const e of st.e || []) if (!e.dead && e !== (st.e || [])[0]) e.dead = true; }
      k++; t0 = t; kicked = false; const n = stages[k]; if (!n) return;
      n.set(); if (n.at) put(n.at[0], n.at[1]);
      return;
    }
    if (!st) return;
    aimAt(st.aim[0], st.aim[1] - 8);
    if (!kicked && t - t0 > 0.35 && P.state === 'move') { kicked = true; press('kick'); }
  };
};

// riposte: each weapon's finisher, in each look in turn: a demon knocked off balance in front of him (sword in plate, flail in
// mail, halberd in brigandine, javelin in leather), then the sword's on a Shieldbearer whose guard is beaten down
TESTS.riposte = function ({ S, press, aimAt, goTo, at }) {
  this.enterDungeon({ px: 480, py: 2850, weapon: 'sword' }); this.label = 'TEST  the riposte'; this.sub = 'sword thrust and wrench (plate), flail overhead (mail), halberd chop (brigandine), javelin stab (leather), a Shieldbearer';
  const P = this.player, G = this; this.showItems = false; P.invuln = true;
  const L = this.ripLog = [];
  const order = [['sword', 'plate'], ['flail', 'mail'], ['halberd', 'brig'], ['spear', 'leather'], ['sword', 'plate', 'shield']];
  let k = -1, t0 = 0, e = null, went = false;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 };
    if (k < 0 || (e && (e.dead || e.hp < e.maxHp) && P.state !== 'riposte' && t - t0 > 1.6) || t - t0 > 4) {
      if (e) L.push({ w: order[k][0], look: order[k][1], went, dead: e.dead, hp: Math.round(e.hp), max: e.maxHp });
      k++; t0 = t; went = false; const o = order[k]; if (!o) { e = null; return; }
      P.wear(o[1]); P.setWeapon(o[0]); P.x = 480; P.y = 2850; P.vx = P.vy = 0;
      const ang = [-1.2, -0.4, 0.5, 2.4, -Math.PI / 2][k];
      if (o[2]) { e = new Shieldbearer(P.x + Math.cos(ang) * 30, P.y + Math.sin(ang) * 30, { depth: 3 }); e.face = ang + Math.PI; this.enemies.push(e); }
      else { e = new Demon(P.x + Math.cos(ang) * 26, P.y + Math.sin(ang) * 26, { hp: 60 }); e.face = ang + Math.PI; e.cd = 9; this.enemies.push(e); }
      return;
    }
    if (!e) return;
    aimAt(e.x, e.y - 10);
    if (t - t0 > 0.3 && t - t0 < 0.35) { if (e instanceof Shieldbearer) e.breakGuard(G, Math.atan2(e.y - P.y, e.x - P.x)); else Verbs.offBalance(G, e, Math.atan2(e.y - P.y, e.x - P.x)); }
    if (t - t0 > 0.6 && !went && P.state === 'move' && e.postureT > 0) { press('attack'); }
    if (P.state === 'riposte') went = true;
  };
};
