// FEEL — what the bestiary senses and how it fights. Loaded after the enemies, the generator and the brute; it replaces a few of
// their methods (Gen.sleeper, Gen.wake, Gen.populate, Game.nav) and wraps Game.update, Game.hitEnemy and a few others.
//
//  SENSES (one model for sleepers and for the awake that have not found him)
//   * sight: a cone the way it faces (120 deg, 150 px; a watcher 190; in a dark room only as far as his lantern carries),
//     blocked by walls, pillars and crates. Being seen fills a meter: faster near, in the middle of the cone, deeper down, for a
//     watcher, and when he moves, swings or carries his light into the dark (slower standing still, in leather, for a sleeper).
//     Half full, it turns its head toward him (the tell); full, it has him. A light sleeper: if he walks plainly into its room
//     in front of it, it has him within a beat (about a second on the first floor, half a second by the seventh).
//   * feel: anything within 26 px all round.
//   * hearing: his steps (plate clanks: 48 px, mail 35, leather 14 with his stealth), rolls and swings, blows landing, things
//     breaking, a book, a cry. Through a wall it carries half as far. Heard, a sleeper wakes; heard faintly (out to 2.4 times as
//     far), it stirs and turns to look; an awake hunter goes to where the sound came from. While he moves about its room a
//     sleeper is restless: it turns its head more often, often his way (not for leather).
//   * waking is a beat, not a switch: the head snaps round, a growl, a flinch, a short pause, and only then the chase. The one
//     that found him cries out, and the rest of the room wake one after another. Blows landing in a room wake all of it; a loud
//     one (a heavy, a kill) is heard in a room next door whose doorway is near. Struck, or seeing one of its own cut down, it
//     always wakes.
//   * watchers: some are not asleep at all but stand guard facing the doorways, looking from one to the next.
//   * lost: once he is out of sight for a while, the awake go to where they last saw (or heard) him and search round it in a
//     widening ring (out to 150 px, 7-11 s), then walk back the way they came and stand guard again (never in the boss chamber).
//  THE PACK (AI.melee, for the demon and anything else that fights hand to hand)
//   * attack tokens: one or two at a time go in; the rest circle out of his reach, spread round him, drawn to his flanks and
//     back. The one going in may feint (a strafe across him) before it commits; after the strike it backs off.
//   * his wind-up: those in front of it step back, the quick ones sometimes dodge aside.
//   * hazards (pits, armed spikes, fire jets, bile, a crusher's lane, the reach of his swing) and each other are steered round
//     (AI.avoid, from Enemy.steer).
//  NEVER IN A WALL
//   * every step after the sim, any body overlapping the collision mask is moved to the nearest place it fits (AI.unstick);
//     sleepers are put on clear floor when a floor is populated; a gib that lands in a wall is pushed out.
//   * the flow fields are built lazily and bounded (NavAI), and only through cells a body of that size fits.
//  ?senses=1 draws all of it over the world (cones, meters, noises, tokens, slots, where they're hunting).
'use strict';

const AI = {
  SIGHT: 150, HALF: 60 * DEG, FEEL: 26, HEAR: 1,
  debug: typeof location !== 'undefined' && /[?&]senses=1/.test(location.search),
  holders: new Set(), lastGrant: -9, rousing: [], noises: [], pState: null, pLunged: false, stepT: 0, swingId: 0, wellWas: false,
  dangers: [], frame: -1, _m: { a: 0, s: 0, face: 0, go: false, acc: 600, wob: false },
  stats: { unstick: 0, grants: 0, dodges: 0, backs: 0, cries: 0 }, log: [],

  depth() { return (Game.run && Game.run.depth) || (Gen.floor && Gen.floor.depth) || 1; },
  isMelee(e) { return e.tactics === 'melee' || (e instanceof Demon && e.tactics !== false); },
  // can it see from (x0, y0) to (x1, y1)? walls, pillars, crates and rubble block it; grates and gates are bars
  clear(A, x0, y0, x1, y1) {
    const M = A.mask, w = A.w, h = A.h, d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
    for (let k = 1; k < n; k++) {
      const x = (x0 + (x1 - x0) * k / n) | 0, y = (y0 + (y1 - y0) * k / n) | 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const v = M[y * w + x]; if (v && v !== 3 && v !== 7) return false;
    }
    return true;
  },
  // how far it can see him: his lantern's reach in a dark room
  sightRange(G) {
    const P = G.player, q = Gen.floor && Gen.roomAt(P.x, P.y);
    if (!(q && q.theme && q.theme.dark) && !(typeof Sight !== 'undefined' && Sight.inDark)) return this.SIGHT;
    if (P.light === false) return 46;
    return Math.min(this.SIGHT, (110 - Math.min(22, (this.depth() - 1) * 2.4)) * 0.95);
  },

  range(G, e, doze) { return this.sightRange(G) * (doze ? 0.85 : e.watch ? 1.25 : 1) * (e.mass >= 50 ? 0.8 : 1) * (1 - 0.3 * clamp(G.player.stealth || 0, 0, 0.9)); },
  // deeper down they sleep lighter and look sharper (1 on the first floor, 1.5 by the seventh)
  keen() { return 1 + Math.min(0.5, (this.depth() - 1) * 0.085); },
  // how loud his steps are in what he wears: plate clanks, leather is near silent (and his stealth shrinks it again)
  clank(P) { return { plate: 1.6, brig: 1.3, mail: 1.15, leather: 1 }[P.armour] || 1.3; },
  // how much he stands out, by what he is doing: still, walking, running, rolling, swinging; his lantern in the dark
  showing(G, P) {
    const st = P.state, sp = Math.hypot(P.vx || 0, P.vy || 0);
    let k = st === 'attack' || st === 'heavy' ? 1.7 : st === 'roll' ? 1.15 : sp > 25 ? 1.3 : 0.55;
    if (P.light !== false && typeof Sight !== 'undefined' && Sight.inDark) k *= 1.3;
    return k * (1 - 0.45 * clamp(P.stealth || 0, 0, 0.9));
  },
  // ---------------------------------------------------------------- senses
  // one step of looking: fills or drains e.aw; true once it has him. Feel is instant.
  perceive(G, e, dt, alert) {
    const P = G.player; if (!P.alive || P.hidden) { e.aw = Math.max(0, (e.aw || 0) - dt * 0.5); return false; }
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy), A = G.arena;
    if (d < this.FEEL + (e.r || 7) * 0.5 && this.clear(A, e.x, e.y - 4, P.x, P.y - 4)) { e.aw = 1; return true; }
    const doze = e.doze && !alert, R = this.range(G, e, doze);
    let seen = 0;
    if (d < R) {
      const off = Math.abs(angDiff(e.face, Math.atan2(dy, dx))), half = e.mass >= 50 ? Math.PI : this.HALF;
      if (off < half && this.clear(A, e.x, e.y - 4, P.x, P.y - 4)) {
        // (a second and more at the edge of its sight, a blink close in front of it; quicker when he moves, swings or carries
        // his light into the dark, deeper down, and for a watcher; slower for a sleeper)
        const near = d < 50 ? 6 : 5 - (d - 50) / Math.max(1, R - 50) * 3.8, mid = 1.2 - 0.6 * off / half;
        seen = near * mid * (doze ? 0.8 : 1) * (alert ? 2 : 1) * (e.watch ? 1.3 : 1) * this.showing(G, P) * this.keen();
        // a light sleeper: he has walked plainly into its room, in front of it: it has him within a beat
        // (half a second deep down, about a second on the first floor; less for leather, nothing if he stands still in the dark)
        if (e.asleep && e.room && Gen.floor && P.state !== 'roll' && Gen.roomAt(P.x, P.y) === e.room) {
          const beat = clamp(1.1 - (this.depth() - 1) * 0.11, 0.45, 1.1) / Math.max(0.3, this.showing(G, P) / 1.3);
          seen = Math.max(seen, 1 / beat);
        }
      }
    }
    if (seen > 0) { e.aw = (e.aw || 0) + dt * seen; e.awT = G.time; }
    else e.aw = Math.max(0, (e.aw || 0) - dt * 0.35);
    // half way there: it turns its head toward him (the tell)
    if (e.aw > 0.45 && !(e.mass >= 50)) e.faceTo = Math.atan2(dy, dx);
    return e.aw >= 1;
  },
  // a sound at (x, y) carrying R px (halved through walls). by: 'knight' for his own (his stealth shrinks it)
  noise(G, x, y, R, kind, by) {
    const P = G.player;
    if (by === 'knight') R *= 1 - clamp(P.stealth || 0, 0, 0.9);
    if (R < 2) return;
    if (this.debug) this.noises.push({ x, y, R, t: 0, kind });
    const A = G.arena;
    for (const e of G.enemies) {
      if (e.dead || e.hidden || e.boss || e.tentacleEnd || (e.room && e.room.kind === 'boss')) continue;
      const dx = e.x - x, dy = e.y - y; if (Math.abs(dx) > R || Math.abs(dy) > R) continue;
      const d = Math.hypot(dx, dy); if (d > R) continue;
      const wall = !this.clear(A, x, y - 4, e.x, e.y - 4), Rr = R * (wall ? 0.5 : 1) * (e.asleep && e.doze ? 0.75 : 1);
      if (e.asleep) {
        if (e.startleT !== undefined) continue;
        if (d < Rr) { if (e.room && Gen.floor) Gen.wake(G, e.room, kind === 'cry' ? 'echo' : 'heard', e, { x, y }); }   // (a cry heard through the wall rouses that one only: no chain across the floor)
        else if (d < Rr * (wall ? 1.5 : 2.4)) { e.faceTo = Math.atan2(y - e.y, x - e.x); e.stirT = 1.6; e.aw = Math.max(e.aw || 0, 0.2); }   // faint: it stirs and looks that way
      } else if (d < Rr && e.hunt && (by === 'knight' || kind === 'cry' || kind === 'combat')) { e.hunt.x = x; e.hunt.y = y; e.hunt.mode = 'go'; e.hunt.t = 0; }   // it heard where he is
      else if (d < Rr && !e.dummy && by === 'knight' && e.lastSeen) { e.lastSeen.x = P.x; e.lastSeen.y = P.y; e.lostT = Math.min(e.lostT || 0, 0.6); }
    }
  },
  // the knight's own noise, read off what he is doing (steps, rolls, swings, the slide, a book)
  listen(G, dt) {
    const P = G.player; if (!P || !P.alive) return;
    const sp = Math.hypot(P.vx || 0, P.vy || 0), st = P.state;
    const clank = this.clank(P), keen = this.keen();
    if (st === 'roll' && this.pState !== 'roll') this.noise(G, P.x, P.y, (P.sliding ? 95 : 70) * Math.sqrt(clank) * keen, 'roll', 'knight');
    const lunged = (st === 'attack' || st === 'heavy') && !!P.lunged;
    if (lunged && !this.pLunged) this.noise(G, P.x, P.y, st === 'heavy' ? 75 : 58, 'swing', 'knight');
    if ((st === 'attack' || st === 'heavy') && !P.lunged && !(this.pState === st && this.swingWas)) this.swingId++;
    this.swingWas = (st === 'attack' || st === 'heavy') && !P.lunged;
    this.pLunged = lunged; this.pState = st;
    if (st === 'move' && sp > 25) {
      this.stepT -= dt * sp / 60;
      // (plate clanks: his steps carry 48 px on the first floor, 60 deep down; leather's 14 px or so)
      if (this.stepT <= 0) { this.stepT = 0.3; const run = typeof TUNE !== 'undefined' && TUNE.runSpeed ? clamp(sp / TUNE.runSpeed, 0.35, 1) : 1; this.noise(G, P.x, P.y, 30 * run * clank * Math.min(1.25, keen), 'step', 'knight'); }
    }
    const well = typeof Items !== 'undefined' && !!Items.well;
    if (well && !this.wellWas) this.noise(G, Items.well.x || P.x, Items.well.y || P.y, 160, 'book');
    this.wellWas = well;
  },

  // ---------------------------------------------------------------- waking
  // the startle: after `delay` the head snaps round toward what woke it, a growl, a flinch; a beat of stillness; then it comes
  startle(G, e, delay, how, from) {
    if (e.startleT !== undefined || e.dead) return;
    e.startleT = delay; e.startleP = rr(0.42, 0.62) * (how === 'hurt' ? 0.6 : 1); e.startleHow = how; e.startleFrom = from || null; e.snapped = false;
    this.rousing.push(e);
  },
  rouse(G, dt) {
    if (!this.rousing.length) return;
    const P = G.player;
    for (const e of this.rousing) {
      if (e.dead) { e.startleT = undefined; continue; }
      if ((e.struck || e.hp < (e.hpWas !== undefined ? e.hpWas : e.maxHp)) && e.startleT > 0) e.startleT = 0;      // struck while it was coming to
      e.startleT -= dt;
      if (e.startleT > 0) continue;
      if (!e.snapped) {
        e.snapped = true; e.asleep = false; e.pace = null; e.unaware = false; e.doze = false; e.dummy = true; e.hunt = null;
        const f = e.startleFrom && e.startleHow !== 'seen' && e.startleHow !== 'hurt' ? e.startleFrom : P;
        e.face = Math.atan2(f.y - e.y, f.x - e.x); e.faceTo = undefined; e.jitter = 1;
        if (e.mass < 3 && !(e.z > 0)) e.vz = 70;
        const hp = e.headPoint && e.P ? e.headPoint() : null; if (hp) FX.glint(hp.x, hp.y, 4, 0.3, 'eye');
        Audio2.play('growl', e instanceof Bloater ? 0.6 : (e.mass >= 50 ? 0.5 : rr(0.95, 1.2)), { x: e.x, y: e.y });
        e.lastSeen = { x: P.x, y: P.y }; e.lostT = 0;
      }
      if (e.startleT > -e.startleP) { e.jitter = e.startleT > -0.12 ? 1 : 0; continue; }       // (a shudder as it snaps round, then still)
      // and it comes: the one that found him cries out to the rest
      e.startleT = undefined; e.dummy = false; e.jitter = 0; e.hpWas = undefined; e.aw = 1; e.struck = false; e.cd = Math.max(e.cd || 0, rr(0.25, 0.6));
      if (e.state === 'idle' && !(typeof Blob !== 'undefined' && e instanceof Blob)) e.state = 'chase';   // (a monolith stands: it has no chase)
      if (e.crier) { e.crier = false; this.cry(G, e); }
    }
    this.rousing = this.rousing.filter(e => e.startleT !== undefined);
  },
  // blows landing in a room wake all of it (a sleeper by the fight is not left dozing); a loud one (a heavy, a kill) is heard in
  // the rooms next door, which come a moment later
  fight(G, e, loud) {
    if (!Gen.floor) return;
    // (the room the blows land in, and the one it came from if it followed him)
    const here = Gen.roomAt(e.x, e.y), rooms = here && here !== e.room ? [here, e.room] : [e.room];
    for (const q of rooms) {
      if (!q || q.kind === 'boss') continue;
      if (q.enemies.some(o => !o.dead && o.asleep && !o.hidden && o.startleT === undefined)) Gen.wake(G, q, 'fight', null, { x: e.x, y: e.y });
      if (loud) this.carry(G, q, e.x, e.y);
    }
  },
  // a loud fight at (x, y) in room q is heard next door: in a neighbour whose doorway is within 200 px of it, the sleepers come
  // a moment later (further off it doesn't carry: no chain of rooms waking across the floor)
  carry(G, q, x, y) {
    for (const n of q.next || []) {
      if (n.cleared || n.kind === 'boss' || n.heardT > 0 || !n.enemies.some(o => o.asleep && !o.dead && !o.hidden && !o.boss)) continue;
      if (!(n.doors || []).some(o => Math.hypot(o.x - x, o.y - y) < 200)) continue;
      n.heardT = rr(0.5, 1.3); n.heardLoud = true; n.heardFrom = { x, y };
    }
  },
  // one of them cut down: any sleeper that sees it fall (in its room, or a clear line within 170 px) wakes, and its room with it
  fell(G, e) {
    if (!Gen.floor || !e || e.tentacleEnd) return;
    for (const o of G.enemies) {
      if (o === e || o.dead || !o.asleep || o.hidden || o.boss || o.startleT !== undefined || !o.room || o.room.kind === 'boss') continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if ((o.room === e.room && d < 260) || (d < 170 && this.clear(G.arena, o.x, o.y - 4, e.x, e.y - 4))) Gen.wake(G, o.room, 'ally', o, { x: e.x, y: e.y });
    }
  },
  cry(G, e) {
    this.stats.cries++;
    Audio2.play('growl', 0.62, { x: e.x, y: e.y }); Audio2.play('shriek', 0.8, { x: e.x, y: e.y });
    const hp = e.headPoint && e.P ? e.headPoint() : null; if (hp) Light.flash(hp.x, hp.y, 30, '200,80,30', 0.25);
    if (e.room && Gen.floor) Gen.wake(G, e.room, 'cry', null, { x: e.x, y: e.y });
    this.noise(G, e.x, e.y, 210, 'cry');
  },

  // ---------------------------------------------------------------- awake and unaware: pacing, dozing, looking about
  idle(G, e, dt) {
    if (e.faceTo !== undefined) {                                             // turning its head (to a sound, to him, to look round)
      e.face += clamp(angDiff(e.face, e.faceTo), -dt * 5, dt * 5);
      if (Math.abs(angDiff(e.face, e.faceTo)) < 0.05) e.faceTo = undefined;
    }
    if (e.stirT > 0) { e.stirT -= dt; return; }                               // it heard something: it holds still and looks
    if (e.pace) {                                                             // walking its beat, looking about at each end
      const p = e.pace, t = p.to ? p.b : p.a, d2 = Math.hypot(t.x - e.x, t.y - e.y);
      if (p.wait > 0) { p.wait -= dt; if (p.look === undefined || p.wait < p.look) { p.look = p.wait - rr(0.6, 1.4); e.faceTo = e.face + rr(-1.4, 1.4); } }
      else if (d2 < 5) { p.to = 1 - p.to; p.wait = rr(1.2, 3.5); p.look = undefined; }
      else {
        // walking, it glances aside now and then (its head turned off the way it walks for a moment)
        const a = Math.atan2(t.y - e.y, t.x - e.x); e.vx = Math.cos(a) * 24; e.vy = Math.sin(a) * 24; e.faceTo = undefined;
        if ((p.glT = (p.glT === undefined ? rr(1, 3) : p.glT) - dt) <= 0) { p.glT = rr(1.6, 3.4); p.gl = (rnd() < 0.5 ? -1 : 1) * rr(0.9, 1.6); p.glD = rr(0.5, 0.9); }
        if (p.glD > 0) { p.glD -= dt; e.face = a + p.gl; } else e.face = a;
      }
      return;
    }
    if (e.backHome) {                                                         // the hunt over, walking back
      const h = this.walkBack(G, e, dt, 30); if (h) { e.backHome = false; e.faceTo = e.homeFace !== undefined ? e.homeFace : e.face; }
      return;
    }
    // a watcher looks from one doorway to another, and round the room between
    if (e.watch && e.watchA && e.watchA.length) {
      if ((e.turnT = (e.turnT === undefined ? rr(0.5, 2) : e.turnT) - dt) <= 0) {
        e.turnT = rr(1.4, 3.2); e.wi = ((e.wi || 0) + 1) % (e.watchA.length + 1);
        e.faceTo = e.wi < e.watchA.length ? e.watchA[e.wi] + rr(-0.25, 0.25) : e.face + (rnd() < 0.5 ? -1 : 1) * rr(1.2, 2.2);
      }
      return;
    }
    // asleep on its feet: now and then it shifts and turns its head (more often deeper down; the unaware more than a dozer).
    // Restless while something moves about in its room: it turns more often, and (unless he's sneaking in leather) often his way
    const P = G.player, near = P.alive && e.room && Gen.floor && Gen.roomAt(P.x, P.y) === e.room && Math.hypot(P.vx || 0, P.vy || 0) > 25 && (P.stealth || 0) < 0.3;
    if ((e.turnT = (e.turnT === undefined ? rr(1.5, 6) : e.turnT) - dt * (near ? 2.5 : 1)) <= 0) {
      const k = 1 / this.keen();
      e.turnT = (e.doze ? rr(3, 7) : rr(1.6, 4.2)) * k;
      e.faceTo = near && rnd() < 0.45 ? Math.atan2(P.y - e.y, P.x - e.x) + rr(-0.7, 0.7) : e.face + (rnd() < 0.5 ? -1 : 1) * rr(0.7, 1.9);
      if (e.mass < 3 && rnd() < 0.4) { const a = rr(0, TAU); e.vx = Math.cos(a) * 14; e.vy = Math.sin(a) * 14; }
    }
  },

  // ---------------------------------------------------------------- lost him: to where he was, a look round, back home
  // (generated floors only; never in the boss chamber; once a step for each awake enemy)
  track(G, e, dt, i) {
    if (!Gen.floor || !e.room || e.boss || e.room.kind === 'boss' || e.tentacleEnd || e.mass >= 50 || e.startleT !== undefined) return;
    const P = G.player;
    if (!e.lastSeen) e.lastSeen = { x: P.x, y: P.y };
    if (!e.hunt) {
      if (e.dummy) return;                                                      // (a test or a script holds it)
      // breadcrumbs of where it has been, to walk home by
      const c = e.crumbs || (e.crumbs = []); if (!c.length) c.push({ x: e.home ? e.home.x : e.x, y: e.home ? e.home.y : e.y });
      const l = c[c.length - 1];
      if (Math.hypot(e.x - l.x, e.y - l.y) > 22) { c.push({ x: e.x, y: e.y }); if (c.length > 90) c.splice(1, 1); }
      if ((G.frame + i) % 4 === 0) {
        const d = Math.hypot(P.x - e.x, P.y - e.y);
        if (P.alive && d < 420 && this.clear(G.arena, e.x, e.y - 4, P.x, P.y - 4)) { e.lastSeen.x = P.x; e.lastSeen.y = P.y; e.lostT = 0; }
        else e.lostT = (e.lostT || 0) + dt * 4;
      }
      if (P.alive && e.lostT > 1.6 && Math.hypot(P.x - e.x, P.y - e.y) > 50) {
        e.hunt = { mode: 'go', x: e.lastSeen.x, y: e.lastSeen.y, t: 0, look: 0 }; e.dummy = true; e.aw = 0;
        this.release(e);
      }
      return;
    }
    // hunting: its eyes are sharp now (it is looking for him)
    const H = e.hunt; H.t += dt;
    if (this.perceive(G, e, dt, true)) {
      e.hunt = null; e.dummy = false; e.lostT = 0; e.lastSeen.x = P.x; e.lastSeen.y = P.y; e.cd = Math.max(e.cd || 0, 0.3);
      Audio2.play('growl', rr(1.05, 1.25), { x: e.x, y: e.y }); const hp = e.headPoint && e.P ? e.headPoint() : null; if (hp) FX.glint(hp.x, hp.y, 4, 0.25, 'eye');
      if (e.state === 'idle' && !(typeof Blob !== 'undefined' && e instanceof Blob)) e.state = 'chase';   // (a monolith stands: it has no chase)
      return;
    }
    if (e.faceTo !== undefined) { e.face += clamp(angDiff(e.face, e.faceTo), -dt * 6, dt * 6); if (Math.abs(angDiff(e.face, e.faceTo)) < 0.05) e.faceTo = undefined; }
    const sp = (e.speed || 40) * 0.75;
    if (H.mode === 'go') {
      const d = Math.hypot(H.x - e.x, H.y - e.y);
      if (d < 14 || H.t > 9) { H.mode = 'look'; H.t = 0; H.look = 0; H.cx = e.x; H.cy = e.y; return; }
      const nav = G.nav(e.r);
      let a = nav.los(e.x, e.y, H.x, H.y) ? Math.atan2(H.y - e.y, H.x - e.x) : nav.dir(e.x, e.y);
      if (a === null) { H.mode = 'look'; H.t = 0; return; }
      if (this.stalled(e, dt)) { H.mode = 'look'; H.t = 0; return; }
      e.steer(dt, a, sp, 500); e.face = a;
      const c = e.crumbs, l = c && c[c.length - 1]; if (l && Math.hypot(e.x - l.x, e.y - l.y) > 22 && c.length < 140) c.push({ x: e.x, y: e.y });
    } else if (H.mode === 'look') {
      // it searches, in a widening ring round where it lost him (40 px at first, 150 by the end), turning its head at each stop;
      // longer deeper down (7 s on the first floors, 11 by the ninth)
      if (H.cx === undefined) { H.cx = e.x; H.cy = e.y; }
      e.vx *= 0.8; e.vy *= 0.8;
      if ((H.look -= dt) <= 0) {
        H.look = rr(0.5, 1.0); e.faceTo = e.face + (rnd() < 0.5 ? -1 : 1) * rr(0.8, 2.2);
        if (H.wx === undefined && rnd() < 0.6) {
          const nav = G.nav(e.r), Rw = Math.min(150, 40 + H.t * 16);
          for (let k = 0; k < 6; k++) { const a = rr(0, TAU), rw = Rw * rr(0.6, 1), tx = H.cx + Math.cos(a) * rw, ty = H.cy + Math.sin(a) * rw; if (!G.arena.blocked(tx, ty, e.r + 1) && nav.los(e.x, e.y, tx, ty)) { H.wx = tx; H.wy = ty; H.wt = 0; break; } }
        }
      }
      if (H.wx !== undefined) { const d = Math.hypot(H.wx - e.x, H.wy - e.y); H.wt = (H.wt || 0) + dt; if (d < 6 || H.wt > 3) H.wx = undefined; else { const a = Math.atan2(H.wy - e.y, H.wx - e.x); e.steer(dt, a, sp * 0.7, 400); if (e.faceTo === undefined) e.face = a; } }
      if (H.t > 6.5 + Math.min(4.5, this.depth() * 0.5)) {                     // nothing: it gives him up and goes home
        e.hunt = null; e.asleep = true; e.unaware = true; e.doze = false; e.dummy = true; e.aw = 0.3; e.backHome = true; e.lastSeen = null; e.lostT = 0; e.hpWas = e.hp; e.struck = false;
        if (e.state !== 'stun') e.state = 'idle';
      }
    }
  },
  // home along its breadcrumbs (last first): true once there
  walkBack(G, e, dt, sp) {
    const c = e.crumbs; if (!c || !c.length) return true;
    const t = c[c.length - 1], d = Math.hypot(t.x - e.x, t.y - e.y);
    if (d < 8 || this.stalled(e, dt)) { c.pop(); if (!c.length) { e.home = { x: e.x, y: e.y }; return true; } return false; }
    const a = Math.atan2(t.y - e.y, t.x - e.x); e.steer(dt, a, sp, 300); e.face = a;
    return false;
  },
  // hasn't got anywhere in the last second?
  stalled(e, dt) {
    e.stT = (e.stT || 0) + dt;
    if (e.stT < 1) return false;
    const m = Math.hypot(e.x - (e.stX || 0), e.y - (e.stY || 0)); e.stX = e.x; e.stY = e.y; e.stT = 0;
    return m < 3;
  },

  // ---------------------------------------------------------------- the pack
  // attack tokens: who may go in. Granted a beat apart, to whoever is ready, near, and on his flank rather than his front
  cap(G, n) { return n <= 1 ? 1 : 2; },
  tokens(G, dt) {
    const P = G.player, H = this.holders;
    for (const e of H) if (e.dead || e.dummy || e.asleep || !P.alive || Math.hypot(P.x - e.x, P.y - e.y) > 260 || (e.tokT = (e.tokT || 0) + dt) > 5) this.release(e);
    const live = [];
    for (const e of G.enemies) if (!e.dead && !e.hidden && !e.dummy && !e.asleep && this.isMelee(e) && Math.hypot(P.x - e.x, P.y - e.y) < 230) live.push(e);
    this.live = live;
    if (!P.alive) return;
    const cap = this.cap(G, live.length), gap = H.size ? 0.75 : 0.3;
    if (H.size >= cap || G.time - this.lastGrant < gap) return;
    let best = null, bs = 1e9;
    for (const e of live) {
      if (H.has(e) || e.state !== 'chase' || e.cd > 0.35 || e.backT > 0 || e.dodgeT > 0) continue;
      const d = Math.hypot(P.x - e.x, P.y - e.y), f = Math.abs(angDiff(P.aim || 0, Math.atan2(e.y - P.y, e.x - P.x)));
      const s = d - 22 * Math.min(f, 2) - 12 * Math.min(e.waitT || 0, 4);
      if (s < bs) { bs = s; best = e; }
    }
    if (best) { H.add(best); best.tk = { ph: 'in', t: 0 }; best.tokT = 0; best.waitT = 0; this.lastGrant = G.time; this.stats.grants++; }
  },
  release(e) { if (this.holders.delete(e)) e.tk = null; },
  // the waiting ones' places round him: spread apart, pushed off his front to his sides and back
  slots(G, dt) {
    const P = G.player, L = this.live || []; if (!L.length) return;
    const W = L.filter(e => !this.holders.has(e)), n = L.length, gap = Math.min(1.4, TAU / Math.max(n, 3)), aim = P.aim || 0;
    for (const e of L) { e._phi = Math.atan2(e.y - P.y, e.x - P.x); if (e.slotA === undefined) e.slotA = e._phi; }
    for (let i = 0; i < W.length; i++) {
      const e = W[i]; let f = 0;
      for (const o of L) {
        if (o === e) continue;
        const oa = this.holders.has(o) ? o._phi : o.slotA, dd = angDiff(oa, e.slotA);
        if (Math.abs(dd) < gap) f += (dd >= 0 ? 1 : -1) * (gap - Math.abs(dd)) * (dd === 0 ? (i % 2 ? 1 : -1) : 1);
      }
      const fr = angDiff(aim, e.slotA); if (Math.abs(fr) < 1.3) f += (fr >= 0 ? 1 : -1) * (1.3 - Math.abs(fr)) * 1.1 * (fr === 0 ? (i % 2 ? 1 : -1) : 1);
      f += angDiff(e.slotA, e._phi) * 0.25;                                  // (and it stays near where it is)
      f += Math.sin(G.time * 0.45 + (e.ringJ || 0)) * 0.22;                   // (and drifts, prowling round him)
      e.slotA += clamp(f, -1.2, 1.2) * dt * 2.8;
      const R = this.ringR(G, e), sx = P.x + Math.cos(e.slotA) * R, sy = P.y + Math.sin(e.slotA) * R;
      if (G.arena.pitM && G.arena.pitNear(sx, sy, e.r + 4)) e.slotA += angDiff(e.slotA, e._phi) * Math.min(1, dt * 4);      // (not out over a drop)
      e.waitT = (e.waitT || 0) + dt;
    }
  },
  // how a hand-to-hand fighter moves this step: { a (way), s (speed), face, go (may attack), acc, wob (a weave) }
  melee(e, G, dt, speed, reach) {
    const P = G.player, m = this._m, dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), L = this.live || [];
    m.face = ang; m.go = false; m.acc = 600; m.wob = false; m.s = speed; m.a = ang;
    e.backT = (e.backT || 0) - dt; e.dodgeT = (e.dodgeT || 0) - dt; e.reactCd = (e.reactCd || 0) - dt;
    if (e.dodgeT > 0) { m.a = e.dodgeA; m.s = speed * 3.4; m.acc = 2400; return m; }
    const tok = this.holders.has(e), committed = tok && e.tk && e.tk.ph === 'commit' && d < reach + 26;
    if (!committed) this.react(e, G, d, ang, reach);
    if (e.dodgeT > 0) { m.a = e.dodgeA; m.s = speed * 3.4; m.acc = 2400; return m; }
    if (e.backT > 0) { m.a = ang + Math.PI + (e.side || 1) * 0.45; m.s = speed * 0.85; m.acc = 900; return m; }
    const nav = G.nav(e.r), open = d < 110 || nav.los(e.x, e.y, P.x, P.y);
    // far off, or round a corner: along the flow field as ever
    if (d > 175 || !open || !P.alive) { m.a = e.chase(G, dt); m.face = m.a; m.wob = m.a === ang; m.go = tok || L.length <= 1; return m; }
    if (tok) {
      const T = e.tk; T.t += dt;
      if (T.ph === 'in') {
        if (d < 68) { const many = L.length > 1; T.ph = many && rnd() < 0.7 ? 'feint' : 'commit'; T.t = 0; T.dur = rr(0.28, 0.6); e.side = rnd() < 0.5 ? 1 : -1; }
        m.a = e.chase(G, dt); m.wob = true; return m;
      }
      if (T.ph === 'feint') {                                                     // a strafe across him, then in
        m.a = ang + e.side * (Math.PI / 2 - 0.25); m.s = speed * 0.95; m.acc = 800;
        if (T.t > T.dur) { T.ph = 'commit'; T.t = 0; }
        return m;
      }
      // committed: straight in, quick
      if (d > 30) { m.a = e.chase(G, dt); m.s = speed * 1.2; } else m.s = 0;
      m.go = true; return m;
    }
    // waiting its turn: round him on its slot, out of his reach, watching him
    const sa = e.slotA === undefined ? Math.atan2(-dy, -dx) : e.slotA, A = G.arena; let R = this.ringR(G, e);
    for (let k = 0; k < 3 && A.blocked(P.x + Math.cos(sa) * R, P.y + Math.sin(sa) * R, e.r + 2); k++) R *= 0.8;    // (his back to a wall: closer in)
    const phi = Math.atan2(-dy, -dx), dA = angDiff(phi, sa), radial = d - R;
    // tangential toward the slot (the shorter way round), radial toward the ring
    const tx = -Math.sin(phi), ty = Math.cos(phi), rx = Math.cos(phi), ry = Math.sin(phi);
    const kt = clamp(dA * R / 30, -1, 1), kr = clamp(-radial / 26, -1, 1);
    const vx = tx * kt + rx * kr, vy = ty * kt + ry * kr, mag = Math.hypot(vx, vy);
    if (mag < 0.12) { m.s = 0; }
    else { m.a = Math.atan2(vy, vx); m.s = speed * clamp(mag, 0.35, 0.85); m.acc = 500; }
    // pressed close by him, it may take its chance (but only when few are already at him)
    if (d < reach - 4 && e.cd <= 0 && this.attacking(G) < 1 && rnd() < dt * 1.4) m.go = true;
    return m;
  },
  ringR(G, e) {
    const P = G.player, W = P.W || {}, reach = W.hit === 'chop' ? 40 : W.hit === 'slam' ? 42 : W.hit === 'throw' ? 30 : (W.reach || 34);
    if (e.ringJ === undefined) e.ringJ = rr(0, 18);
    return Math.max(62, reach + 30) + e.ringJ;
  },
  attacking(G) { let n = 0; for (const e of this.live || []) if (e.state === 'attack') n++; return n; },
  // his wind-up: those in front of it step back, the quick ones sometimes dodge aside (once per swing each, then a while)
  react(e, G, d, ang, reach) {
    const P = G.player; if (!P.alive || e.reactCd > 0 || e.state !== 'chase') return;
    if (!((P.state === 'attack' || P.state === 'heavy') && !P.lunged)) return;
    if (e.seenSwing === this.swingId) return; e.seenSwing = this.swingId;
    const W = P.W || {}, R = (W.hit === 'throw' ? 0 : (W.reach || 34) + (W.hit === 'slam' ? 22 : 0)) + e.r + 18;
    if (d > R) return;
    const f = Math.abs(angDiff(P.atk !== undefined ? P.atk : P.aim, Math.atan2(e.y - P.y, e.x - P.x)));
    if (f > (W.half || 1.2) + 0.35 && d > e.r + 12) return;
    const p = clamp(0.28 + this.depth() * 0.03, 0.28, 0.55); if (rnd() > p) return;
    e.reactCd = rr(1.5, 2.6);
    if ((e.speed || 0) >= 44 && rnd() < 0.45) {
      const s = angDiff(P.atk || 0, Math.atan2(e.y - P.y, e.x - P.x)) >= 0 ? 1 : -1;
      e.dodgeA = Math.atan2(e.y - P.y, e.x - P.x) + s * 1.25; e.dodgeT = 0.17; this.stats.dodges++;
      FX.puff(e.x, e.y, 4, 26, e.dodgeA + Math.PI, '#5a4a40');
    } else { e.backT = rr(0.3, 0.45); e.side = rnd() < 0.5 ? 1 : -1; this.stats.backs++; }
    if (this.holders.has(e) && e.tk) { e.tk.ph = 'in'; e.tk.t = 0; }
  },
  strike(e, G) { e.waitT = 0; },
  // the strike is over (or it was knocked out of it): give the turn up and back off
  done(e, G, why) {
    if (!this.holders.has(e)) { if (this.isMelee(e)) e.backT = Math.max(e.backT || 0, why === 'struck' ? rr(0.4, 0.7) : 0.25); return; }
    this.release(e);
    if (why === 'struck') { e.backT = rr(0.45, 0.8); e.side = rnd() < 0.5 ? 1 : -1; if ((this.live || []).length > 1) e.cd = rr(0.9, 1.7); }
    else e.backT = rr(0.25, 0.45);
  },
  // the bloater: it comes on behind the others, or round to his back, and only then closes
  bloat(e, G, dt) {
    const P = G.player, m = this._m, d = Math.hypot(P.x - e.x, P.y - e.y), ang = Math.atan2(P.y - e.y, P.x - e.x);
    m.face = ang; m.k = 1; m.a = e.chase(G, dt);
    if (d > 170 || !P.alive) { m.face = m.a; return m; }
    let ally = null, ad = 1e9;
    for (const o of this.live || []) { const od = Math.hypot(P.x - o.x, P.y - o.y); if (od < ad) { ad = od; ally = o; } }
    const trig = (e.beh && e.beh.trigger_distance_px) || 30;
    if (ally && ad < 120 && d < ad + 12 && d > trig + 16) {                    // it would be first in: it hangs back behind one
      const ux = (ally.x - P.x) / (ad || 1), uy = (ally.y - P.y) / (ad || 1), tx = ally.x + ux * 22, ty = ally.y + uy * 22;
      if (G.nav(e.r).los(e.x, e.y, tx, ty)) { m.a = Math.atan2(ty - e.y, tx - e.x); m.k = Math.hypot(tx - e.x, ty - e.y) < 8 ? 0 : 0.8; }
      m.face = ang; return m;
    }
    const fr = angDiff(P.aim || 0, Math.atan2(e.y - P.y, e.x - P.x));
    if (d < 110 && d > trig + 10 && Math.abs(fr) < 1.2 && G.nav(e.r).los(e.x, e.y, P.x, P.y)) {     // he faces it: round to his side
      const sa = (P.aim || 0) + (fr >= 0 ? 1 : -1) * 1.7, tx = P.x + Math.cos(sa) * d, ty = P.y + Math.sin(sa) * d;
      const b = Math.atan2(ty - e.y, tx - e.x); m.a = Math.atan2(Math.sin(b) + Math.sin(ang) * 0.4, Math.cos(b) + Math.cos(ang) * 0.4);
    }
    m.face = m.a; return m;
  },

  // ---------------------------------------------------------------- hazards
  // what is dangerous this step, near him (where the fighting is): [{ x0, y0, x1, y1, w }]
  gather(G) {
    const D = this.dangers; D.length = 0; const P = G.player, near = (x, y, m) => Math.abs(x - P.x) < 300 + m && Math.abs(y - P.y) < 260 + m;
    const L = G.dl;
    if (L && L.fields) for (const f of L.fields) {
      if (!near((f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, (f.x1 - f.x0) / 2)) continue;
      const t1 = f.TELL, end = f.TELL + f.STAB + f.HOLD + f.BACK;
      for (const p of f.plates) { const q = f.phase(p); if (q > t1 - 0.45 && q < end) D.push({ x0: p.x - 3, y0: p.y - 2, x1: p.x + 31, y1: p.y + 31, w: 4 }); }
    }
    if (L && L.jets) for (const r of L.jets) for (const j of r.jets) {
      if (!near(j.x, j.y, 0)) continue;
      const q = r.phase(j); if (q > r.TELL - 0.4 && q < r.TELL + r.FIRE + r.DIE) D.push({ x0: j.x - 15, y0: j.y - 11, x1: j.x + 15, y1: j.y + 10, w: 4 });
    }
    if (L && L.crushers) for (const c of L.crushers) { if (near((c.x0 + c.x1) / 2, c.y, (c.x1 - c.x0) / 2) && c.safeFor() < 0.9) D.push({ x0: c.x0, y0: c.y - c.d - 4, x1: c.x1, y1: c.y + 6, w: 4 }); }
    if (typeof Bile !== 'undefined' && Bile.pools) for (const b of Bile.pools) if (b.alive !== false && b.fresh < (typeof BilePool !== 'undefined' ? BilePool.HURT : 4) && near(b.x0 + b.gw / 2, b.y0 + b.gh / 2, 70)) D.push({ pool: b, w: 1.5 });
  },
  danger(G, e, x, y) {
    let c = 0; const A = G.arena;
    for (const h of this.dangers) {
      if (h.pool) { if (h.pool.has(x, y) && h.pool.depth(x, y) > 0.3) c += h.w; continue; }
      if (x > h.x0 - e.r * 0.5 && x < h.x1 + e.r * 0.5 && y > h.y0 && y < h.y1) c += h.w;
    }
    if (A.pitM && A.pitNear(x, y, e.r * 0.7 + 3)) c += 5;
    // the reach of his swing (anyone not committed to its own strike keeps out of it)
    const P = G.player;
    if ((P.state === 'attack' || P.state === 'heavy') && P.W && P.W.hit !== 'throw' && !(this.holders.has(e) && e.tk && e.tk.ph === 'commit')) {
      const W = P.W, dx = x - P.x, dy = y - P.y, d = Math.hypot(dx, dy), R = (W.reach || 34) + (W.hit === 'slam' ? 22 : 6) + e.r;
      if (d < R && Math.abs(angDiff(P.atk !== undefined ? P.atk : P.aim, Math.atan2(dy, dx))) < (W.half || 1.1) + 0.3) c += 3;
    }
    return c;
  },
  // the way it means to walk, bent round danger, walls and its fellows
  avoid(e, a, s) {
    const G = Game; if (!G.arena || e.asleep && !e.pace && !e.backHome) return a;
    const look = clamp(s * 0.32, 10, 22), A = G.arena;
    // its fellows: a little push apart while walking (stuck in a crowd, it slides round)
    let sx = 0, sy = 0;
    if (!e.dummy) for (const o of G.enemies) {
      if (o === e || o.dead || o.hidden || o.tentacleEnd) continue;
      const ox = e.x - o.x, oy = e.y - o.y, min = e.r + o.r + 7; if (ox > min || ox < -min || oy > min || oy < -min) continue;
      const od = Math.hypot(ox, oy); if (od < min && od > 0.01) { const k = (min - od) / min; sx += ox / od * k; sy += oy / od * k; }
    }
    let base = a;
    if (sx || sy) { const ca = Math.cos(a) + sx * 0.9, sa = Math.sin(a) + sy * 0.9; base = Math.atan2(sa, ca); }
    const ahead = (b) => this.danger(G, e, e.x + Math.cos(b) * look, e.y + Math.sin(b) * look) + (A.blocked(e.x + Math.cos(b) * look * 0.6, e.y + Math.sin(b) * look * 0.6, e.r) ? 2.5 : 0);
    const c0 = ahead(base); if (c0 <= 0) return base;
    let best = base, bc = c0 + 0.001;
    for (const k of [0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
      const b = base + k, c = ahead(b) + (1 - Math.cos(k)) * 0.8;
      if (c < bc) { bc = c; best = b; }
    }
    return best;
  },

  // ---------------------------------------------------------------- never in a wall
  // the nearest place a body of radius r fits (off the drop too), searched on the 8 px grid out to `max`, then drawn in
  // along the line to it as close as it can come. Null if there's none.
  freeNear(A, x, y, r, max = 96) {
    const fits = (px, py) => !A.blocked(px, py, r) && !A.blocked(px, py, r * 0.6) && !(A.pitM && A.pitNear(px, py, 3));     // (the inner ring too: a corner can poke in between the outer points)
    if (fits(x, y)) return { x, y };
    let best = null, bd = 1e9;
    for (let ring = 1; ring * 4 <= max && !best; ring++) {
      const R = ring * 4, n = Math.max(8, Math.round(R * 1.6));
      for (let k = 0; k < n; k++) {
        const a = k / n * TAU, px = x + Math.cos(a) * R, py = y + Math.sin(a) * R;
        if (fits(px, py)) { const d = R; if (d < bd) { bd = d; best = { x: px, y: py }; } }
      }
    }
    if (!best) return null;
    // closer along the line, if it fits there
    for (let k = 1; k <= 4; k++) { const u = k / 5, px = lerp(x, best.x, u), py = lerp(y, best.y, u); if (fits(px, py)) return { x: px, y: py }; }
    return best;
  },
  unstick(G, e, how) {
    const A = G.arena, r = e.r || 7, p = this.freeNear(A, e.x, e.y, r, how === 'spawn' ? 160 : 112);
    if (this.log.length < 60) { const mv = (x, y) => A.mask[((y | 0) * A.w + (x | 0))] | 0; this.log.push({ how: how || 'frame', cls: e.constructor.name, st: e.state, asleep: !!e.asleep, m: [mv(e.x, e.y), mv(e.x - r, e.y), mv(e.x + r, e.y), mv(e.x, e.y - r * 0.6), mv(e.x, e.y + r * 0.6)].join(''), v: Math.round(Math.hypot(e.vx, e.vy)), z: Math.round(e.z || 0), P: G.player.state, well: typeof Items !== 'undefined' && !!Items.well, moved: p ? Math.round(Math.hypot(p.x - e.x, p.y - e.y)) : -1 }); }
    if (!p || (p.x === e.x && p.y === e.y)) return false;
    e.x = p.x; e.y = p.y; e.vx *= 0.3; e.vy *= 0.3; this.stats.unstick++;
    if (how === 'spawn') { e._px = e.x; e._py = e.y; if (e.home) { e.home.x = e.x; e.home.y = e.y; } }
    return true;
  },
  depenetrate(G) {
    const A = G.arena; if (!A || !A.mask || this.fix === false) return;      // (AI.fix = false: leave them where they are, to measure)
    for (const e of G.enemies) {
      if (e.dead || e.hidden || e.tentacleEnd || e.z < -1) continue;
      const r = e.r || 7;
      if (e.boss || e.mass >= 50) { if (A.solid(e.x, e.y)) this.unstick(G, e); continue; }
      if (A.blocked(e.x, e.y, Math.max(2, r - 2))) this.unstick(G, e);
    }
  },
  // bodies and pieces don't come to rest inside a wall
  gibs(G) {
    const A = G.arena; if (!A || !A.mask || typeof Blood === 'undefined') return;
    for (const g of Blood.gibs) if (A.solid(g.x, g.y)) { const p = this.freeNear(A, g.x, g.y, Math.max(1, (g.r || 3) * 0.6), 48); if (p) { g.x = p.x; g.y = p.y; } }   // (a door or a fall of stone can come down over one, too)
  },

  // ---------------------------------------------------------------- once a step
  pre(G, dt) {
    if (!G.player || !G.arena) return;
    this.listen(G, dt);
    this.rouse(G, dt);
    this.gather(G);
    this.tokens(G, dt);
    this.slots(G, dt);
    let i = 0;
    for (const e of G.enemies) { if (!e.dead && !e.hidden && !e.asleep) this.track(G, e, dt, i); i++; }
    if (this.debug) { for (const n of this.noises) n.t += dt; this.noises = this.noises.filter(n => n.t < 0.6); if (!G.hazards.includes(this.overlay)) G.hazards.push(this.overlay); }
  },
  post(G) { this.depenetrate(G); this.gibs(G); },
  reset() { this.holders.clear(); this.rousing = []; this.live = []; this.lastGrant = -9; this.noises = []; },
};

// ------------------------------------------------------------------ the flow field, built lazily and only as far as it's needed
// As Nav (src/world.js), but a cell is only worked out (does a body of this size fit there? is it off the drop?) when the
// search first reaches it, the search stops 1100 px of walking out from him, and its heap is typed. A crusher's block (mask
// 6) counts as floor: it comes and goes, and the hazard steering keeps them out of its lane while it's out.
class NavAI {
  constructor(A, r) {
    const cs = 8; this.A = A; this.r = r; this.cs = cs; this.gw = Math.ceil(A.w / cs); this.gh = Math.ceil(A.h / cs);
    const n = this.gw * this.gh; this.open = new Int8Array(n).fill(-1); this.D = new Float32Array(n); this.st = new Uint32Array(n); this.stamp = 1;
    this.hk = new Float32Array(4096); this.hv = new Int32Array(4096); this.key = -1; this.age = 1e9; this.MAX = 140;
    const R = r + 1; this.pts = [[-R, 0], [R, 0], [0, -R * 0.6], [0, R * 0.6], [-R * 0.7, -R * 0.4], [R * 0.7, -R * 0.4], [-R * 0.7, R * 0.4], [R * 0.7, R * 0.4]];
  }
  isOpen(i) {
    let o = this.open[i];
    if (o < 0) {
      const A = this.A, M = A.mask, w = A.w, h = A.h, x = (i % this.gw) * this.cs + this.cs / 2, y = ((i / this.gw) | 0) * this.cs + this.cs / 2;
      o = 1;
      for (const [ox, oy] of this.pts) { const xx = (x + ox) | 0, yy = (y + oy) | 0; if (xx < 0 || yy < 0 || xx >= w || yy >= h) { o = 0; break; } const v = M[yy * w + xx]; if (v && v !== 6) { o = 0; break; } }
      if (o && A.pitNear(x, y, 4)) o = 0;
      this.open[i] = o;
    }
    return o === 1;
  }
  dist(i) { return this.st[i] === this.stamp ? this.D[i] : 1e9; }
  cell(x, y) { const gx = clamp(Math.floor(x / this.cs), 0, this.gw - 1), gy = clamp(Math.floor(y / this.cs), 0, this.gh - 1); return gy * this.gw + gx; }
  update(dt, tx, ty) {
    this.age += dt;
    let start = this.cell(tx, ty);
    if (start === this.key && this.age < 1) return;
    if (this.age < 0.12) return;
    this.key = start; this.age = 0;
    const gw = this.gw, gh = this.gh;
    if (!this.isOpen(start)) {
      let best = -1, bd = 1e9; const sx = start % gw, sy = (start / gw) | 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = sx + dx, y = sy + dy; if (x < 0 || y < 0 || x >= gw || y >= gh) continue; const i = y * gw + x; if (this.isOpen(i) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; } }
      if (best < 0) return; start = best;
    }
    const S = ++this.stamp, D = this.D, ST = this.st, MAX = this.MAX;
    let hk = this.hk, hv = this.hv, n = 0;
    const push = (d, i) => {
      if (n >= hk.length) { const k2 = new Float32Array(hk.length * 2), v2 = new Int32Array(hk.length * 2); k2.set(hk); v2.set(hv); this.hk = hk = k2; this.hv = hv = v2; }
      let k = n++; while (k > 0) { const p = (k - 1) >> 1; if (hk[p] <= d) break; hk[k] = hk[p]; hv[k] = hv[p]; k = p; } hk[k] = d; hv[k] = i;
    };
    D[start] = 0; ST[start] = S; push(0, start);
    while (n > 0) {
      const d = hk[0], i = hv[0]; n--;
      if (n > 0) { const ld = hk[n], li = hv[n]; let k = 0; for (;;) { const l = 2 * k + 1; if (l >= n) break; const r = l + 1, m = r < n && hk[r] < hk[l] ? r : l; if (hk[m] >= ld) break; hk[k] = hk[m]; hv[k] = hv[m]; k = m; } hk[k] = ld; hv[k] = li; }
      if (d > D[i] || d > MAX) continue;
      const x = i % gw, y = (i / gw) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const j = ny * gw + nx; if (!this.isOpen(j)) continue;
        if (dx && dy && (!this.isOpen(y * gw + nx) || !this.isOpen(ny * gw + x))) continue;
        const nd = d + (dx && dy ? 1.414 : 1);
        if (ST[j] !== S || nd < D[j]) { D[j] = nd; ST[j] = S; push(nd, j); }
      }
    }
  }
  dir(x, y) {
    const gw = this.gw, i = this.cell(x, y), cx = i % gw, cy = (i / gw) | 0;
    let best = this.dist(i), bi = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= this.gh) continue;
      const j = ny * gw + nx; if (!this.isOpen(j) || (dx && dy && (!this.isOpen(cy * gw + nx) || !this.isOpen(ny * gw + cx)))) continue;
      const dj = this.dist(j); if (dj < best) { best = dj; bi = j; }
    }
    if (bi < 0) return null;
    return Math.atan2(((bi / gw) | 0) * this.cs + this.cs / 2 - y, (bi % gw) * this.cs + this.cs / 2 - x);
  }
  los(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 4);
    for (let k = 1; k < n; k++) { const t = k / n; if (!this.isOpen(this.cell(lerp(x0, x1, t), lerp(y0, y1, t)))) return false; }
    return true;
  }
}
Game.nav = function (r) {
  const k = r <= 8 ? 8 : r <= 11 ? 11 : 16;
  if (!this.navs[k]) { this.navs[k] = new NavAI(this.arena, k); this.navs[k].update(1, this.player.x, this.player.y); }
  return this.navs[k];
};

// ------------------------------------------------------------------ the generator's sleepers, through the senses
{
  const wake0 = Gen.wake, populate0 = Gen.populate;
  Gen.sleeper = function (G, q, e, dt) {
    if (e.startleT !== undefined) return false;
    if (q.kind === 'boss' || e.boss) { if (e.hp < e.maxHp) { this.wake(G, q); return true; } return false; }     // (the boss chamber wakes as he comes in)
    if (e.struck || e.hp < (e.hpWas !== undefined ? e.hpWas : e.maxHp)) { e.struck = false; this.wake(G, q, 'hurt', e); return true; }   // struck in its sleep
    if (AI.perceive(G, e, dt, !e.doze)) { this.wake(G, q, 'seen', e); return true; }                  // it has him
    AI.idle(G, e, dt);
    return false;
  };
  // how: 'enter' (he came in: only the boss chamber wakes for that), 'seen' / 'hurt' / 'heard' (`who` found him: it startles
  // at once and cries out when it comes to; the rest of the room after it, one by one), 'cry', 'fight' (blows in the room:
  // everything in it, quickly), 'ally' (`who` saw one of its own cut down), 'quiet' (no cry)
  Gen.wake = function (G, q, how, who, from) {
    if (!q) return 0;
    if (q.kind === 'boss' || q.enemies.some(e => e.boss && !e.dead && e.asleep)) return wake0.call(this, G, q, how === 'enter' ? undefined : how);
    if (how === 'enter') return 0;
    if (how === 'echo') { if (who && who.asleep && !who.dead && who.startleT === undefined) { AI.startle(G, who, rr(0.1, 0.4), 'heard', from); return 1; } return 0; }
    const P = G.player, o = who || from || P; let n = 0;
    for (const e of q.enemies) {
      if (e.dead || !e.asleep || e.hidden || e.startleT !== undefined) continue;
      const d = Math.hypot(e.x - o.x, e.y - o.y);
      const delay = e === who ? 0 : how === 'quiet' ? rr(0.1, 0.8) : how === 'fight' ? 0.12 + d / 450 + rr(0, 0.25) : 0.3 + d / 300 + rr(0, 0.35);
      AI.startle(G, e, delay, e === who ? how : 'cry', e === who ? from : o);
      if (e === who && how !== 'quiet') e.crier = true;
      n++;
    }
    return n;
  };
  // put on clear floor (a crate, a chest or a bone pile may have been set down where it was planned), and how it rests
  Gen.populate = function (G, d) {
    populate0.call(this, G, d); AI.reset();
    const A = G.arena, F = d.floor, depth = F.depth || 1, rw = this.rng(F.seed + '/' + depth + '/watch');
    for (const q of F.rooms) {
      // watchers: some are not asleep at all but stand guard, facing the doorways (one in five on the first floor, nearly half
      // by the sixth; at least one in a room of three or more from the second floor)
      const pick = q.kind === 'boss' || q.kind === 'ambush' ? [] : q.enemies.filter(e => !e.boss && !e.pace && !e.hidden && !(e instanceof Bloater));
      const pw = Math.min(0.45, 0.17 + depth * 0.05); let nw = 0;
      for (const e of pick) if (rw() < pw) { e.watch = true; nw++; }
      if (!nw && depth >= 2 && pick.length >= 3) { pick[Math.floor(rw() * pick.length)].watch = true; }
      for (const e of q.enemies) {
        if (A.blocked(e.x, e.y, (e.r || 7) + (e.boss ? 0 : 1)) || (A.pitM && A.pitNear(e.x, e.y, 4))) AI.unstick(G, e, 'spawn');
        if (e.pace && (A.blocked(e.pace.b.x, e.pace.b.y, (e.r || 7) + 1) || !G.nav(e.r).los(e.x, e.y, e.pace.b.x, e.pace.b.y))) e.pace = null;
        e.doze = !e.pace && !e.watch;
        if (e.watch) {
          // the ways in, as it sees them (a point a little inside each doorway); it faces one, the one he'll most likely use
          const D = q.doors.map(o => ({ o, x: o.x + (o.dir === 'e' ? -14 : o.dir === 'w' ? 14 : 0), y: o.y + (o.dir === 'n' ? 20 : o.dir === 's' ? -14 : 0) }));
          e.watchA = D.map(p => Math.atan2(p.y - e.y, p.x - e.x));
          const s = D.findIndex(p => p.o.dir === 's'), i0 = s >= 0 && rw() < 0.7 ? s : Math.floor(rw() * Math.max(1, D.length));
          if (e.watchA.length) { e.face = e.watchA[i0] + (rw() - 0.5) * 0.3; e.wi = i0; }
        }
        e.homeFace = e.face; e.aw = 0;
      }
    }
  };
}

// ------------------------------------------------------------------ hooks into the loop and the combat
{
  const upd = Game.update;
  Game.update = function (dt) {
    const go = !this.paused && !this.trans && !(this.hitstop > 0) && this.player && this.arena;
    if (go) AI.pre(this, this.slow > 0 ? dt * (this.slowScale || 1) : dt);
    upd.call(this, dt);
    if (go) AI.post(this);
  };
  const hit = Game.hitEnemy;
  Game.hitEnemy = function (p, e, A, cut, away) {
    if (e) e.struck = true;                                                   // (struck: it wakes, whatever the blow did to it)
    const r = hit.call(this, p, e, A, cut, away);
    if (e && !e.tentacleEnd) {
      const loud = !!(r || (A && (A.heavy || A.finisher)));
      AI.noise(this, e.x, e.y, loud ? 160 : 135, 'combat');
      AI.fight(this, e, loud);
    }
    return r;
  };
  const kill = Game.onKill;
  Game.onKill = function (e, A) { const r = kill.apply(this, arguments); try { AI.fell(this, e); } catch (err) { console.warn(err); } return r; };
  const setup = Game.setup; Game.setup = function (o) { AI.reset(); return setup.call(this, o); };
  if (typeof PropRoom !== 'undefined' && PropRoom.prototype.smash) {
    const sm = PropRoom.prototype.smash;
    PropRoom.prototype.smash = function (G, b, dir) { if (!b.gone) AI.noise(G, b.x, b.y, 130, 'break'); return sm.call(this, G, b, dir); };
  }
}

// ------------------------------------------------------------------ the gullet: a clear line to spit along, and not all at once
if (typeof Gullet !== 'undefined') {
  const heave = Gullet.prototype.startHeave;
  Gullet.prototype.startHeave = function (G) {
    const P = G.player, mx = this.x, my = this.y;
    // a fellow in the way (between it and him, near the line): it moves round for a clear shot instead
    let blocked = false;
    for (const o of G.enemies) {
      if (o === this || o.dead || o.hidden || o.tentacleEnd) continue;
      const lx = P.x - mx, ly = P.y - my, L2 = lx * lx + ly * ly || 1, u = ((o.x - mx) * lx + (o.y - my) * ly) / L2;
      if (u <= 0.05 || u >= 0.95) continue;
      const px = mx + lx * u, py = my + ly * u; if (Math.hypot(o.x - px, o.y - py) < o.r + 6) { blocked = true; break; }
    }
    let busy = 0; for (const o of G.enemies) if (o !== this && o instanceof Gullet && !o.dead && (o.state === 'heave' || o.state === 'spit')) busy++;
    if (blocked || busy >= 2) { this.spitCd = rr(0.35, 0.8); this.circ = -(this.circ || 1); return; }
    return heave.call(this, G);
  };
}

// ------------------------------------------------------------------ ?senses=1: what they sense, drawn over the world
AI.overlay = {
  y: 1e9, update() { return AI.debug; },
  draw(c) {
    const G = Game, P = G.player; if (!P) return;
    const R0 = AI.sightRange(G), dot = (x, y, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const ring = (x, y, r, col, step = 6) => { const n = Math.max(12, Math.round(r * TAU / step)); for (let k = 0; k < n; k++) { const a = k / n * TAU; dot(x + Math.cos(a) * r, y + Math.sin(a) * r, col); } };
    for (const e of G.enemies) {
      if (e.dead || e.hidden || e.tentacleEnd || Math.abs(e.x - P.x) > 420 || Math.abs(e.y - P.y) > 300) continue;
      if (e.asleep || e.hunt) {
        const doze = e.doze && !e.hunt, R = AI.range(G, e, doze), half = e.mass >= 50 ? Math.PI : AI.HALF, col = e.hunt ? '#ffb040' : e.watch ? '#ffe040' : doze ? '#7090ff' : '#40e0ff';
        for (let k = -8; k <= 8; k++) { const a = e.face + half * k / 8; dot(e.x + Math.cos(a) * R, e.y + Math.sin(a) * R, col); }
        for (let s = 0; s <= R; s += 6) for (const a of [e.face - half, e.face + half]) dot(e.x + Math.cos(a) * s, e.y + Math.sin(a) * s, col);
        ring(e.x, e.y, AI.FEEL + (e.r || 7) * 0.5, '#e0e0e0', 5);
        const w = Math.round(clamp(e.aw || 0, 0, 1) * 14); c.fillStyle = '#000'; c.fillRect(Math.round(e.x) - 8, Math.round(e.y) - 46, 16, 3); c.fillStyle = '#ff5030'; c.fillRect(Math.round(e.x) - 7, Math.round(e.y) - 45, w, 1);
        if (e.hunt) { c.fillStyle = '#ffb040'; c.fillRect(Math.round(e.hunt.x) - 2, Math.round(e.hunt.y), 5, 1); c.fillRect(Math.round(e.hunt.x), Math.round(e.hunt.y) - 2, 1, 5); }
      } else if (AI.holders.has(e)) { ring(e.x, e.y, e.r + 4, '#ff3020', 3); c.fillStyle = '#ff3020'; c.fillRect(Math.round(e.x) - 1, Math.round(e.y) - 48, 3, 3); }
      else if (AI.isMelee(e) && e.slotA !== undefined && (AI.live || []).includes(e)) { const R = AI.ringR(G, e); dot(P.x + Math.cos(e.slotA) * R, P.y + Math.sin(e.slotA) * R, '#40ff60'); dot(P.x + Math.cos(e.slotA) * R + 1, P.y + Math.sin(e.slotA) * R, '#40ff60'); }
      if (e.startleT !== undefined) { c.fillStyle = '#ffffff'; c.fillRect(Math.round(e.x) - 1, Math.round(e.y) - 50, 3, 3); }
    }
    for (const n of AI.noises) ring(n.x, n.y, n.R * (0.6 + 0.4 * n.t / 0.6), n.kind === 'cry' ? '#ff4040' : n.kind === 'step' ? '#a0a0a0' : '#ffe060', 5);
  },
};
if (AI.debug) AI.overlay.y = 1e9;

// ------------------------------------------------------------------ tests
// ai: a pack of six demons at him in the boss chamber's open floor. One or two hold a token and go in (a feint first, a strike,
// then off again); the others circle out of his reach on his flanks and back. Game.aiStats counts it: the most going in at
// once, how many strikes came from his front, sides and back.
TESTS.ai = function ({ S, press, aimAt }) {
  this.enterDungeon({ px: 480, py: 470 }); this.player.invuln = true;
  this.label = 'TEST  the pack'; this.sub = 'attack tokens: one or two go in (a feint, the strike, back off); the rest circle on his flanks';
  for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (k - 2.5) * 0.35; const e = new Demon(480 + Math.cos(a) * 150, 470 + Math.sin(a) * 110, { hp: 150 }); e.cd = 0.5; this.enemies.push(e); }
  const st = this.aiStats = { maxAttacking: 0, maxHolders: 0, strikes: { front: 0, side: 0, back: 0 }, samples: 0, spread: 0 };
  let next = 0, was = new Set();
  this.scriptTick = t => {
    const P = this.player, es = this.enemies.filter(e => !e.dead);
    S.move = { x: 0, y: 0 };
    const at = es.filter(e => e.state === 'attack'); st.maxAttacking = Math.max(st.maxAttacking, at.length); st.maxHolders = Math.max(st.maxHolders, AI.holders.size);
    for (const e of at) if (!was.has(e)) { const f = Math.abs(angDiff(P.aim, Math.atan2(e.y - P.y, e.x - P.x))); st.strikes[f < 0.8 ? 'front' : f < 2.2 ? 'side' : 'back']++; }
    was = new Set(at);
    // spread of the waiting ones round him (the largest gap between neighbours, in degrees: small = spread out)
    const W = es.filter(e => !AI.holders.has(e) && Math.hypot(e.x - P.x, e.y - P.y) < 140).map(e => Math.atan2(e.y - P.y, e.x - P.x)).sort((a, b) => a - b);
    if (W.length >= 3) { let g = 0; for (let i = 0; i < W.length; i++) g = Math.max(g, (W[(i + 1) % W.length] - W[i] + TAU) % TAU || TAU); st.spread += g / DEG; st.samples++; }
    // for 7 s he faces north (where they came from) and cuts at whatever comes in front of him: they should work round to
    // his sides and back. Then he turns to the nearest each time, and after 11 s walks a slow circle
    const near = es.slice().sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
    if (t < 7) { aimAt(P.x, P.y - 60); if (es.some(e => Math.hypot(e.x - P.x, e.y - P.y) < 40 && Math.abs(angDiff(-Math.PI / 2, Math.atan2(e.y - P.y, e.x - P.x))) < 1.2) && t > next) { press('attack'); next = t + 0.45; } }
    else if (near) { aimAt(near.x, near.y - 10); if (Math.hypot(near.x - P.x, near.y - P.y) < 38 && t > next) { press(rnd() < 0.25 ? 'heavy' : 'attack'); next = t + 0.5; } }
    if (t > 11) S.move = { x: Math.cos(t * 0.6) * 0.5, y: Math.sin(t * 0.6) * 0.4 };
    if (t < 7 && W.length) { st.early = st.early || { front: 0, side: 0, back: 0, n: 0 }; for (const a of W) { const f = Math.abs(angDiff(-Math.PI / 2, a)); st.early[f < 0.9 ? 'front' : f < 2.2 ? 'side' : 'back']++; } st.early.n++; }
  };
};
// senses: two sleepers on a generated floor. He creeps up behind the first (it faces away) and stands at its back: it sleeps
// on. Then in another room he walks at the second from in front: it sees him, its head snaps round, it growls, a beat, and
// it comes. Game.sensesLog records it.
TESTS.senses = function ({ S, press, aimAt, goTo }) {
  this.level = null; this.enterFloor(1, 'senses-a'); this.player.invuln = true;
  this.label = 'TEST  senses'; this.sub = 'behind a sleeper it sleeps on; in front of one it sees him, startles and comes';
  const F = Gen.floor, A = this.arena, nav = this.nav(7), P = this.player;
  // two lit rooms with a clear run of floor 150 px long down their middle
  const lane = q => { const cx = q.cx, cy = (q.y0 + 48 + q.y1) / 2; for (const dx of [0, -40, 40, -80, 80]) { const x = cx + dx, y0 = cy - 60, y1 = cy + 100; let ok = true; for (let y = y0 - 30; y <= y1 + 10 && ok; y += 4) if (A.blocked(x, y, 12) || A.pitNear(x, y, 8)) ok = false; if (ok) return { x, y0, y1 }; } return null; };
  const rooms = F.rooms.filter(q => !q.theme.dark && q.kind !== 'boss' && q.kind !== 'shop' && q.kind !== 'exit' && !q.safe).map(q => ({ q, l: lane(q) })).filter(o => o.l);
  const r1 = rooms[0], r2 = rooms.find(o => o.q !== r1.q && !r1.q.next.includes(o.q)) || rooms[1];
  for (const o of [r1, r2]) { for (const e of o.q.enemies) e.dead = true; o.q.enemies = []; o.q.cleared = false; }
  this.enemies = this.enemies.filter(e => !e.dead);
  const mk = (o, face) => { const e = new Demon(o.l.x, o.l.y0, { hp: 40 }); e.room = o.q; e.asleep = true; e.dummy = true; e.doze = true; e.face = face; e.home = { x: e.x, y: e.y }; e.homeFace = face; e.turnT = 99; o.q.enemies.push(e); this.enemies.push(e); return e; };
  const a = mk(r1, -Math.PI / 2), b = mk(r2, Math.PI / 2);                 // a faces north (he comes from the south: behind it); b faces south, at him
  const log = this.sensesLog = { behindAsleep: null, behindClosest: 999, frontWokeAt: null, frontStartle: null, frontCame: null };
  if (P.wear) P.wear('leather');                                          // (the careful one: in plate his steps would wake it)
  P.x = r1.l.x; P.y = r1.l.y1; P._px = P.x; P._py = P.y; Cam.snap(P.x, P.y - 14);
  let ph = 0, t0 = 0, next = 0;
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 };
    if (ph === 0) {                                                       // creep up behind a, to 32 px of its back, and wait there
      aimAt(a.x, a.y - 10);
      if (!goTo(a.x, a.y + 32, 2)) {} else { ph = 1; t0 = t; }
      log.behindClosest = Math.min(log.behindClosest, Math.round(Math.hypot(P.x - a.x, P.y - a.y)));
    } else if (ph === 1) {
      if (t - t0 > 2.5) { log.behindAsleep = a.asleep && a.startleT === undefined; ph = 2; if (P.wear) P.wear('plate'); P.x = r2.l.x; P.y = r2.l.y1 + 40; P._px = P.x; P._py = P.y; Cam.snap(P.x, P.y - 14); t0 = t; }
    } else if (ph === 2) {                                                // in front of b: walk straight at it
      aimAt(b.x, b.y - 10);
      if (b.startleT !== undefined && log.frontStartle === null) log.frontStartle = { t: +(t - t0).toFixed(2), d: Math.round(Math.hypot(P.x - b.x, P.y - b.y)) };
      if (!b.asleep && log.frontWokeAt === null) log.frontWokeAt = +(t - t0).toFixed(2);
      if (!b.dummy && !b.asleep && log.frontCame === null) log.frontCame = +(t - t0).toFixed(2);
      if (b.asleep || b.dummy) goTo(b.x, b.y + 40, 2);
      else if (Math.hypot(b.x - P.x, b.y - P.y) < 36 && t > next) { press('attack'); next = t + 0.3; }
    }
  };
};
// wake2: he walks plainly into rooms of a generated floor (in plate, not creeping, no blows), one room after another with the
// rest of the floor put aside, in by a doorway and on toward the middle. Each room should wake within a beat or two of his
// coming in. Game.wakeLog: per room, the seconds from his crossing in to the first of them stirring awake, how near the
// nearest was then, and how it found him.
TESTS.wake2 = function ({ S, aimAt }) {
  this.level = null; this.enterFloor(3, 'wake2-a'); this.player.invuln = true;
  this.label = 'TEST  wake2'; this.sub = 'he walks plainly into each room: they wake within a beat';
  const F = Gen.floor, P = this.player, all = this.enemies.slice();
  const rooms = F.rooms.filter(q => q.enemies.length && !['boss', 'ambush', 'shop', 'entry', 'bridge', 'ruin', 'chasm'].includes(q.kind) && q.doors.length && !q.theme.dark).slice(0, 4);
  const log = this.wakeLog = []; let i = -1, q = null, tIn = null, t0 = 0, via = [], wi = 0;
  const inside = o => ({ x: o.x + (o.dir === 'e' ? -18 : o.dir === 'w' ? 18 : 0), y: o.y + (o.dir === 'n' ? 24 : o.dir === 's' ? -16 : 0) });
  const outside = o => ({ x: o.x + (o.dir === 'e' ? 24 : o.dir === 'w' ? -24 : 0), y: o.y + (o.dir === 'n' ? -10 : o.dir === 's' ? 22 : 0) });
  const next = t => {
    i++; q = rooms[i]; if (!q) return;
    this.enemies = all.filter(e => e.room === q && !e.dead);
    const din = q.doors.find(o => o.dir === 's') || q.doors[0], st = outside(din); if (this.arena.blocked(st.x, st.y, 7)) Object.assign(st, inside(din));
    P.x = P._px = st.x; P.y = P._py = st.y; Cam.snap(P.x, P.y - 14);
    const dout = q.doors.filter(o => o !== din).sort((a, b) => Math.hypot(b.x - din.x, b.y - din.y) - Math.hypot(a.x - din.x, a.y - din.y))[0];
    via = [inside(din), { x: q.cx, y: (q.y0 + 48 + q.y1) / 2 }].concat(dout ? [inside(dout)] : []); wi = 0; tIn = null; t0 = t;
    log.push({ room: q.id, kind: q.kind, n: this.enemies.length, watchers: this.enemies.filter(e => e.watch).length, woke: null, dist: null, how: null, nearest: 999 });
  };
  next(0);
  this.scriptTick = t => {
    S.move = { x: 0, y: 0 }; if (!q) return;
    const o = log[log.length - 1], nav = this.nav(7);
    if (tIn === null && Gen.roomAt(P.x, P.y) === q) tIn = t;
    const w = via[wi];
    if (w) { const d = Math.hypot(w.x - P.x, w.y - P.y); if (d < 10) wi++; else { const a = nav.los(P.x, P.y, w.x, w.y) ? Math.atan2(w.y - P.y, w.x - P.x) : (nav.dir(P.x, P.y) ?? Math.atan2(w.y - P.y, w.x - P.x)); S.move = { x: Math.cos(a), y: Math.sin(a) }; aimAt(P.x + S.move.x * 40, P.y + S.move.y * 40); } }
    for (const x of this.enemies) if (!x.dead) o.nearest = Math.min(o.nearest, Math.round(Math.hypot(x.x - P.x, x.y - P.y)));
    const e = this.enemies.find(e => !e.dead && (e.startleT !== undefined || !e.asleep));
    if (e && o.woke === null) { o.woke = tIn === null ? 0 : +(t - tIn).toFixed(2); o.dist = Math.round(Math.min(...this.enemies.filter(x => !x.dead).map(x => Math.hypot(x.x - P.x, x.y - P.y)))); o.how = e.startleHow || 'awake'; }
    if (t - t0 > 6) { for (const x of this.enemies) { x.asleep = true; x.dummy = true; } next(t); }
  };
};
