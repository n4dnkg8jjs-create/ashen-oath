// FEEL — the music: real recorded instruments (CC0 sample sets, see music/CREDITS.md) played from scores in source/music/ by
// tools/make_music.py, as Ogg Vorbis loops in music/. Played with HTMLAudioElements, not WebAudio: the page runs from file://,
// where a media element routed into WebAudio is silenced (tainted) and fetch() is refused, so the mix is element.volume.
//
// What plays follows the game (Music.want):
//   title    the title screen: the oath's theme
//   explore  a run's floors, by depth: the upper halls (1-3), the deep (4-7), the rot (8 on). A combat layer in the same
//            tempo and key lies over it in sync while enemies are awake near him or his room is fighting (in over 1 s; held
//            4 s after the fight, then out)
//   shop     the keeper's safe room (the floor's music waits where it was and picks up again when he leaves)
//   boss     the entrance (BossCine): the floor's music goes, the boss's intro sting is started so its blow lands on the title
//            card; then the boss's loop for its stage (I, II, III), moved on at the next bar line when the stage turns; a
//            resolution sting on the kill
//   death    everything stops under the death sting       descent   the stair down: a short sting, then the next floor's music
//   pause    the music dips under the pause menu
// Every loop is played by two elements that hand over at the loop point (each file carries 2 s past it). Volumes: the
// settings' master volume x the music volume (Settings.music, its own slider) x the track's gain x its fade, ducked a little
// under the loudest sounds (Audio2.musicDuck). Nothing plays until the first click or key (Audio2.unlock): until then (and
// in the headless tests) the players run silently on the game's clock, so `Music.log` records every change either way.
'use strict';

const Music = {
  // <tracks> (written by tools/make_music.py from music/music.json: do not edit by hand)
  TRACKS: {"title":{"file":"music/title.ogg","dur":90.8889,"loop":[0,88.888889],"loopN":3920000,"bpm":54.0,"beats":4,"bars":20,"gain":0.8,"lufs":-14.2,"tp":-1.8,"marks":{}},"explore_upper":{"file":"music/explore_upper.ogg","dur":118.3636,"loop":[0,116.363628],"loopN":5131636,"bpm":66.0,"beats":4,"bars":32,"gain":0.55,"lufs":-14.1,"tp":-1.8,"marks":{}},"explore_upper_combat":{"file":"music/explore_upper_combat.ogg","dur":31.0909,"loop":[0,29.090907],"loopN":1282909,"bpm":66.0,"beats":4,"bars":8,"gain":0.7,"lufs":-14.2,"tp":-1.8,"marks":{}},"explore_deep":{"file":"music/explore_deep.ogg","dur":117.8621,"loop":[0,115.862063],"loopN":5109517,"bpm":58.0,"beats":4,"bars":28,"gain":0.55,"lufs":-14.0,"tp":-1.8,"marks":{}},"explore_deep_combat":{"file":"music/explore_deep_combat.ogg","dur":35.1034,"loop":[0,33.103447],"loopN":1459862,"bpm":58.0,"beats":4,"bars":8,"gain":0.7,"lufs":-14.1,"tp":-1.8,"marks":{}},"explore_rot":{"file":"music/explore_rot.ogg","dur":112.7692,"loop":[0,110.769229],"loopN":4884923,"bpm":52.0,"beats":4,"bars":24,"gain":0.55,"lufs":-14.0,"tp":-1.8,"marks":{}},"explore_rot_combat":{"file":"music/explore_rot_combat.ogg","dur":38.9231,"loop":[0,36.923084],"loopN":1628308,"bpm":52.0,"beats":4,"bars":8,"gain":0.7,"lufs":-14.2,"tp":-1.8,"marks":{}},"boss_mono_1":{"file":"music/boss_mono_1.ogg","dur":42.0,"loop":[0,40.0],"loopN":1764000,"bpm":72.0,"beats":4,"bars":12,"gain":0.85,"lufs":-14.1,"tp":-1.8,"marks":{}},"boss_mono_2":{"file":"music/boss_mono_2.ogg","dur":42.0,"loop":[0,40.0],"loopN":1764000,"bpm":72.0,"beats":4,"bars":12,"gain":0.85,"lufs":-14.1,"tp":-1.8,"marks":{}},"boss_mono_3":{"file":"music/boss_mono_3.ogg","dur":42.0,"loop":[0,40.0],"loopN":1764000,"bpm":72.0,"beats":4,"bars":12,"gain":0.85,"lufs":-14.0,"tp":-1.8,"marks":{}},"boss_mono_intro":{"file":"music/boss_mono_intro.ogg","dur":17.0,"loop":null,"loopN":null,"bpm":60.0,"beats":4,"bars":3,"gain":0.85,"lufs":-14.2,"tp":-1.8,"marks":{"hit":4.0}},"boss_mono_win":{"file":"music/boss_mono_win.ogg","dur":17.4094,"loop":null,"loopN":null,"bpm":60.0,"beats":4,"bars":4,"gain":0.8,"lufs":-15.0,"tp":-2.0,"marks":{}},"boss_ram_1":{"file":"music/boss_ram_1.ogg","dur":34.0,"loop":[0,32.0],"loopN":1411200,"bpm":120.0,"beats":4,"bars":16,"gain":0.85,"lufs":-14.0,"tp":-1.8,"marks":{}},"boss_ram_2":{"file":"music/boss_ram_2.ogg","dur":34.0,"loop":[0,32.0],"loopN":1411200,"bpm":120.0,"beats":4,"bars":16,"gain":0.85,"lufs":-14.0,"tp":-1.8,"marks":{}},"boss_ram_3":{"file":"music/boss_ram_3.ogg","dur":34.0,"loop":[0,32.0],"loopN":1411200,"bpm":120.0,"beats":4,"bars":16,"gain":0.85,"lufs":-14.0,"tp":-1.8,"marks":{}},"boss_ram_intro":{"file":"music/boss_ram_intro.ogg","dur":11.9108,"loop":null,"loopN":null,"bpm":120.0,"beats":4,"bars":6,"gain":0.85,"lufs":-14.2,"tp":-1.8,"marks":{"hit":8.0}},"boss_ram_win":{"file":"music/boss_ram_win.ogg","dur":13.9499,"loop":null,"loopN":null,"bpm":60.0,"beats":4,"bars":4,"gain":0.8,"lufs":-15.0,"tp":-2.7,"marks":{}},"death":{"file":"music/death.ogg","dur":17.0,"loop":null,"loopN":null,"bpm":60.0,"beats":4,"bars":3,"gain":0.85,"lufs":-16.0,"tp":-3.5,"marks":{}},"descent":{"file":"music/descent.ogg","dur":13.0,"loop":null,"loopN":null,"bpm":60.0,"beats":4,"bars":2,"gain":0.75,"lufs":-16.0,"tp":-2.2,"marks":{}},"shop":{"file":"music/shop.ogg","dur":70.5714,"loop":[0,68.571429],"loopN":3024000,"bpm":84.0,"beats":3,"bars":32,"gain":0.6,"lufs":-15.0,"tp":-1.2,"marks":{}}},
  // </tracks>
  BANDS: [[3, 'upper'], [7, 'deep'], [999, 'rot']],
  BOSSES: { Ram: 'ram', BlobBoss: 'mono', MonolithBoss: 'mono' },
  log: [], players: {}, unlocked: false, want: null, state: null, t: 0, combat: 0, combatHold: 0, dip: 1, duck: 1,
  boss: null, bossStage: 0, queued: null, sting: null, failed: {}, lead: 0.08,

  say(s) { this.log.push(this.t.toFixed(2) + ' ' + s); if (this.log.length > 600) this.log.splice(0, 100); },
  has(name) { return !!this.TRACKS[name] && !this.failed[name]; },
  vol() { return (Settings.volume === undefined ? 0.7 : Settings.volume) * (Settings.music === undefined ? 0.5 : Settings.music); },

  // ---------------------------------------------------------------- one track: two elements, a fade, a clock
  player(name) {
    let P = this.players[name]; if (P) return P;
    const T = this.TRACKS[name]; if (!T) return null;
    P = this.players[name] = { name, T, els: null, cur: 0, fade: 0, to: 0, rate: 1, on: false, pos: 0, wait: 0, gain: 1, handT: -1 };
    return P;
  },
  els(P) {                                                   // the elements, made the first time they're needed (after the unlock)
    if (P.els || !this.unlocked || typeof Audio === 'undefined') return P.els;
    try {
      P.els = [0, 1].map(() => { const a = new Audio(); a.preload = 'auto'; a.src = P.T.file; a.volume = 0;
        a.addEventListener('error', () => { if (!this.failed[P.name]) { this.failed[P.name] = true; this.say('error ' + P.name + ' (' + P.T.file + ')'); } }); return a; });
    } catch (e) { P.els = null; }
    return P.els;
  },
  start(name, o = {}) {                                       // from o.at seconds (default 0), fading in over o.fade
    const P = this.player(name); if (!P || this.failed[name]) return null;
    if (P.on && !o.restart) { this.fadeTo(P, 1, o.fade); return P; }
    P.on = true; P.pos = o.at || 0; P.fade = o.fade ? 0 : 1; P.to = 1; P.rate = 1 / Math.max(0.01, o.fade || 0.01); P.gain = o.gain || 1;
    P.cur = 0; P.handT = -1; P.wait = 0; P.stopAt = 0;
    this.say('play ' + name + (P.pos ? ' @' + P.pos.toFixed(2) : '') + (o.fade ? ' fade ' + o.fade : ''));
    const E = this.els(P); if (E) { this.seek(E[0], P.pos); this.go(E[0]); E[1].pause(); }
    return P;
  },
  fadeTo(P, to, sec, stop) {
    if (!P) return; P.to = to; P.rate = 1 / Math.max(0.01, sec || 0.01); P.stopAt = stop ? 1 : 0;
  },
  stop(name, sec = 0.5) { const P = this.players[name]; if (P && P.on && !(P.to === 0 && P.stopAt)) { this.fadeTo(P, 0, sec, true); this.say('stop ' + name + ' fade ' + sec); } },
  halt(P) {
    P.on = false; P.fade = 0;
    if (P.els) for (const a of P.els) { try { a.pause(); } catch (e) {} }
  },
  seek(a, t) { try { if (a.readyState > 0) a.currentTime = t; else a.addEventListener('loadedmetadata', () => { try { a.currentTime = t; } catch (e) {} }, { once: true }); } catch (e) {} },
  go(a) { try { const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} },
  // each step: the fade, the clock (the element's own when it plays), the hand-over at the loop point, the volume
  run(P, dt) {
    if (!P.on) return;
    if (P.fade !== P.to) { const d = P.rate * dt; P.fade = P.fade < P.to ? Math.min(P.to, P.fade + d) : Math.max(P.to, P.fade - d); }
    if (P.fade <= 0 && P.stopAt) { this.halt(P); return; }
    const T = P.T, L = T.loop, E = P.els;
    const a = E && E[P.cur];
    if (a && !a.paused && a.readyState >= 2) P.pos = a.currentTime; else P.pos += dt;
    if (L) {
      // the hand-over: the other element starts at the loop's start as this one reaches its end (same sound for 2 s past it)
      if (P.pos >= L[1] - 0.02 && P.handT < 0) {
        P.handT = 0;
        if (E) { const b = E[1 - P.cur], at = Math.max(0, P.pos - L[1]); if (Math.abs(b.currentTime - at) > 0.03) this.seek(b, at); this.go(b); }
        else { P.pos -= L[1] - L[0]; P.handT = -1; }
      }
      if (P.handT >= 0) {
        P.handT += dt;
        if (P.handT > 0.3 || !E) {
          if (E) { const a = E[P.cur]; try { a.pause(); } catch (e) {} P.cur = 1 - P.cur; const b = E[P.cur]; if (!b.paused) P.pos = b.currentTime; else P.pos = P.handT; this.seek(a, 0); }   // (the idle one waits at the start: the next hand-over needs no seek)
          P.handT = -1;
        }
      }
    } else if (P.pos >= T.dur) { this.halt(P); return; }
    if (E) {
      const v = clamp(this.vol() * T.gain * P.gain * P.fade * this.dip * this.duck, 0, 1);
      if (P.handT >= 0) { const k = clamp(P.handT / 0.25, 0, 1); E[P.cur].volume = v * Math.cos(k * Math.PI / 2); E[1 - P.cur].volume = v * Math.sin(k * Math.PI / 2); }
      else { E[P.cur].volume = v; if (!E[1 - P.cur].paused) { try { E[1 - P.cur].pause(); } catch (e) {} } }
    }
  },
  playing(name) { const P = this.players[name]; return !!(P && P.on && P.to > 0); },
  // seconds to this player's next bar line (its tempo and meter from the score)
  toBar(P) { const bar = 60 / P.T.bpm * P.T.beats; return bar - ((P.pos % bar) + bar) % bar; },

  // ---------------------------------------------------------------- what the game asks for
  band(G) { const d = (G.level && G.level.depth) || (typeof Gen !== 'undefined' && Gen.floor && Gen.floor.depth) || 1; for (const [m, b] of this.BANDS) if (d <= m) return b; return 'upper'; },
  bossOf(G) {
    for (const e of G.enemies) if (e.boss && !e.dead && this.BOSSES[e.constructor.name]) return e;
    return null;
  },
  fighting(G) {
    const P = G.player; if (!P) return false;
    for (const e of G.enemies) {
      if (e.dead || e.asleep || e.hidden || e.dummy || e.untargetable || e.boss) continue;
      if (Math.hypot(e.x - P.x, e.y - P.y) < 260) return true;
    }
    const F = typeof Gen !== 'undefined' && Gen.floor, R = F && Gen.roomAt ? Gen.roomAt(P.x, P.y) : null;
    return !!(R && R.fight && R.kind !== 'boss' && R.enemies.some(e => !e.dead && !e.boss));
  },
  read(G) {
    const M = typeof Menu !== 'undefined' ? Menu : null, P = G.player;
    if (M && M.on && (M.page === 'title' || (M.prev[0] && M.prev[0][0] === 'title'))) return { s: 'title' };
    if (!P || !G.arena) return { s: 'none' };
    if (!P.alive || (typeof UI !== 'undefined' && UI.dead)) return { s: 'death' };
    if (G.trans) return { s: 'descent' };
    const C = G.cine;
    if (C && C.boss) return { s: 'intro', who: this.BOSSES[C.boss.constructor.name] || 'ram', t: C.t, card: C.T && C.T.card ? C.T.card[0] : 4.7, skip: C.skip >= 0 };
    const b = this.bossOf(G);
    if (b && b.engaged !== false) return { s: 'boss', who: this.BOSSES[b.constructor.name], stage: clamp(b.stage || 1, 1, 3), e: b };
    const R = typeof Gen !== 'undefined' && Gen.floor && Gen.roomAt ? Gen.roomAt(P.x, P.y) : null;
    if (R && R.kind === 'shop') return { s: 'shop' };
    return { s: 'explore', band: this.band(G) };
  },
  key(w) { return w.s === 'explore' ? 'explore:' + w.band : w.s === 'boss' ? 'boss:' + w.who : w.s === 'intro' ? 'intro:' + w.who : w.s; },

  // ---------------------------------------------------------------- each step (wrapped round Game.update: runs paused too)
  tick(G, dt) {
    this.t += dt;
    const w = this.read(G), k = this.key(w), was = this.state;
    if (k !== was) { this.enter(w, was, G); this.state = k; }
    this.during(w, G, dt);
    // the pause menu dips it; the loudest sounds duck it a little
    const M = typeof Menu !== 'undefined' ? Menu : null, paused = !!(M && M.on && w.s !== 'title');
    const dipTo = paused ? 0.35 : 1; if (paused !== this.paused) { this.paused = paused; this.say(paused ? 'dip (pause)' : 'undip'); }
    this.dip += (dipTo - this.dip) * Math.min(1, dt * 4);
    let dk = 1; try { if (typeof Audio2 !== 'undefined' && Audio2.musicDuck) dk = Audio2.musicDuck(); } catch (e) {}
    if (dk < 0.8 && this.duck >= 0.8) this.say('duck ' + dk.toFixed(2));
    this.duck = dk;
    for (const n in this.players) this.run(this.players[n], dt);
    // the ambience's bed steps back a little while music plays
    let bk = 0; if (this.unlocked && Settings.music > 0) for (const n in this.players) { const P = this.players[n]; if (P.on) bk = Math.max(bk, P.fade * Math.min(1, Settings.music / 0.5)); }
    if (Math.abs(bk - (this.bedK || 0)) > 0.05) { this.bedK = bk; try { if (typeof Audio2 !== 'undefined' && Audio2.musicBed) Audio2.musicBed(bk); } catch (e) {} }
  },
  // the floor's music for a depth band: its loop and its combat layer
  ex(band) { return 'explore_' + band; },
  enter(w, was, G) {
    this.say('state ' + this.key(w) + (was ? ' (from ' + was + ')' : ''));
    const s = w.s, prevS = was ? was.split(':')[0] : null;
    // what else plays goes (a sting rings on into the floor's music or the shop; a death, the title or a boss cut it)
    const others = keep => { for (const n in this.players) if (!keep.includes(n) && (this.players[n].T.loop || !(s === 'explore' || s === 'shop'))) this.stop(n, s === 'death' ? 0.6 : s === 'boss' || s === 'intro' ? 1.2 : 2.5); };
    if (s === 'title') { others(['title']); this.start('title', { fade: prevS ? 2 : 0.5 }); }
    else if (s === 'explore') {
      const ex = this.ex(w.band), P = this.players[ex];
      others([ex, ex + '_combat']);
      // back from the shop (or a dip): the floor's music picks up where it was; after a stair, a boss or a death it starts again
      const resume = P && prevS === 'shop' && P.held !== undefined;
      this.start(ex, { fade: prevS === 'descent' ? 3 : prevS === 'shop' ? 2.5 : prevS === 'boss' ? 5 : 2, at: resume ? P.held : 0, restart: !resume && prevS !== 'explore' });
      if (resume) P.held = undefined;
      this.combat = 0; this.combatHold = 0;
    }
    else if (s === 'shop') {
      for (const n in this.players) if (n.startsWith('explore_') && this.players[n].on) { if (!n.endsWith('_combat')) this.players[n].held = this.players[n].pos; }
      others(['shop']); this.start('shop', { fade: 2.5 });
    }
    else if (s === 'descent') { others([]); this.start('descent', { restart: true }); this.say('sting descent'); }
    else if (s === 'death') { others([]); this.start('death', { restart: true }); this.say('sting death'); }
    else if (s === 'intro') { others(['boss_' + w.who + '_intro']); this.sting = null; this.bossStage = 0; }
    else if (s === 'boss') {
      const name = 'boss_' + w.who + '_' + w.stage;
      others([name, 'boss_' + w.who + '_intro']);
      this.boss = w.who; this.bossStage = w.stage; this.queued = null;
      this.start(name, { fade: prevS === 'intro' ? 0.05 : 1.0 }); this.say('boss ' + w.who + ' stage ' + w.stage);
    }
    else if (s === 'none') others([]);
    // the boss just died (it was there and now isn't, and he lives): the resolution
    if (prevS === 'boss' && (s === 'explore' || s === 'shop') && this.boss) { this.start('boss_' + this.boss + '_win', { restart: true }); this.say('sting boss_' + this.boss + '_win'); this.winT = 0; }
    if (s !== 'boss') this.boss = s === 'intro' ? this.boss : null;
  },
  during(w, G, dt) {
    if (w.s === 'explore') {
      // the combat layer, in step with the floor's music
      const f = this.fighting(G), ex = this.ex(w.band), cb = ex + '_combat', base = this.players[ex];
      if (f) this.combatHold = 4; else this.combatHold = Math.max(0, this.combatHold - dt);
      const on = f || this.combatHold > 0;
      if (on && !this.combat) {
        this.combat = 1; this.say('combat on');
        const C = this.TRACKS[cb];
        if (C && base) { const L = C.loop ? C.loop[1] : C.dur, at = ((base.pos % L) + L) % L; this.resynced = false; this.resyncT = 1; this.start(cb, { fade: 1, at, restart: !this.playing(cb) }); }
      } else if (!on && this.combat) { this.combat = 0; this.say('combat off'); this.stop(cb, 2.5); }
      // a win sting plays over the floor's music, which waits under it
      if (this.winT !== undefined) { this.winT += dt; if (base) base.gain = this.winT < 4 ? 0.25 : Math.min(1, 0.25 + (this.winT - 4) / 4); if (this.winT > 8) this.winT = undefined; }
      else if (base) base.gain = 1;
      // keep the layer on the floor's clock (a drift of more than 60 ms is put right)
      // (a seek lands late by the time the element takes to start again: `lead` learns that lateness from each correction)
      const C = this.players[cb];
      if (C && C.on && base && base.on && C.els && base.els && C.handT < 0 && base.handT < 0) {
        const L = C.T.loop[1], want = ((base.pos % L) + L) % L;
        let err = C.pos - want; if (err > L / 2) err -= L; if (err < -L / 2) err += L;
        const a = C.els[C.cur], b = base.els[base.cur], steady = !a.seeking && !b.seeking && !a.paused && !b.paused && a.readyState >= 3 && b.readyState >= 3;
        if ((this.resyncT = (this.resyncT || 0) - dt) <= 0 && steady && Math.abs(err) > 0.035) {
          if (this.resynced && Math.abs(err) < 0.4) this.lead = clamp(this.lead - err, 0, 0.5);
          const to = ((want + this.lead) % L + L) % L; this.seek(a, to); C.pos = to; this.resyncT = 2; this.resynced = true;
          this.say('resync combat (' + Math.round(err * 1000) + ' ms; lead ' + Math.round(this.lead * 1000) + ' ms)');
        } else if (this.resyncT <= 0 && steady) this.resynced = false;
      }
    }
    if (w.s === 'intro') {
      // the sting is timed so its blow (mark 'hit', in beats) lands on the title card
      const name = 'boss_' + w.who + '_intro', T = this.TRACKS[name];
      if (T && !this.sting && !w.skip) {
        const hit = T.marks && T.marks.hit !== undefined ? T.marks.hit * 60 / T.bpm : 4;
        if (w.t >= w.card - hit) { this.sting = name; this.start(name, { restart: true }); this.say('sting ' + name + ' (lands on the card in ' + hit.toFixed(2) + ' s)'); }
      }
      if (w.skip && this.sting) { this.stop(this.sting, 0.5); this.sting = 'skipped'; }
      for (const n in this.players) if (n.startsWith('explore_') || n === 'shop') this.stop(n, 1.5);
    }
    if (w.s === 'boss') {
      // a new stage: on the next bar line of the one playing
      const cur = 'boss_' + w.who + '_' + this.bossStage, P = this.players[cur];
      if (w.stage !== this.bossStage) {
        if (!this.queued || this.queued !== w.stage) { this.queued = w.stage; this.say('stage ' + w.stage + ' queued'); }
        const next = 'boss_' + w.who + '_' + w.stage, tb = P ? this.toBar(P) : 0, crossed = P && P.lastTB !== undefined && tb > P.lastTB + 0.05;
        if (P) P.lastTB = tb;
        if (!P || !P.on || tb < dt * 1.5 || crossed) {
          this.stop(cur, 0.25); this.start(next, { fade: 0.03, restart: true }); this.bossStage = w.stage; this.queued = null; this.say('boss ' + w.who + ' stage ' + w.stage);
        }
      }
    }
  },

  // ---------------------------------------------------------------- the browser's rule: sound only after a click or a key
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true; this.say('unlocked');
    for (const n in this.players) {
      const P = this.players[n]; if (!P.on) continue;
      const E = this.els(P); if (E) { this.seek(E[P.cur], P.pos); this.go(E[P.cur]); }
    }
  },
  // ---------------------------------------------------------------- the settings: a slider of its own, kept between visits
  load() {
    try { const v = JSON.parse(localStorage.getItem('ashenOath.music') || 'null'); Settings.music = typeof v === 'number' ? clamp(v, 0, 1) : 0.5; } catch (e) { Settings.music = 0.5; }
  },
  save() { try { localStorage.setItem('ashenOath.music', JSON.stringify(Settings.music)); } catch (e) {} },
  setVolume(v) { Settings.music = clamp(Math.round(v * 10) / 10, 0, 1); this.save(); this.say('music volume ' + Settings.music); },
};

// ------------------------------------------------------------------ wiring
(function () {
  Music.load();
  // the step: the music runs on the game's clock, before the game's own step (which returns at once while paused)
  const U0 = Game.update;
  Game.update = function (dt) { try { Music.tick(this, dt); } catch (e) { if (!Music.err) { Music.err = 1; console.warn('music', e); } } return U0.call(this, dt); };
  // the first click or key
  if (typeof Audio2 !== 'undefined') {
    const L0 = Audio2.unlock;
    Audio2.unlock = function () { const r = L0.apply(this, arguments); if (!Game.manual) Music.unlock(); return r; };
  }
  // Settings: MUSIC under VOLUME, the same ten notches (a click on them sets it; left and right step it)
  if (typeof Menu !== 'undefined') {
    const I0 = Menu.items;
    Menu.items = function () {
      const its = I0.call(this);
      if (this.page === 'settings' && !its.some(i => i.t === 'MUSIC')) {
        const k = its.findIndex(i => i.t === 'VOLUME');
        its.splice(k + 1, 0, { t: 'MUSIC', music: true, val: () => Math.round(Settings.music * 100) + '%', bar: () => Settings.music, adj: d => { Music.setVolume(Settings.music + d * 0.1); Audio2.play('ui', 1); } });
      }
      return its;
    };
    const MU = Menu.update;
    Menu.update = function (G, dt) {
      // a click on the music row's notches is the music's (the menu's own handler would set the master volume)
      const m = Input.mouse, tap = this.tap, pt = tap || (m.pressed[0] ? { x: m.x, y: m.y } : null);
      if (pt && this.page === 'settings' && (this.pt || 0) > 0.15) {
        const its = this.items(), i = its.findIndex(it => it.music), r = this.rects[i];
        if (r && r.bar && pt.y >= r.y && pt.y < r.y + r.h && pt.x >= r.bar.x - 2 && pt.x <= r.bar.x + r.bar.w + 2) {
          Music.setVolume((pt.x - r.bar.x) / r.bar.w); this.sel = i; Audio2.play('ui', 1.2);
          m.pressed[0] = 0; this.tap = null;
        }
      }
      return MU.call(this, G, dt);
    };
  }
})();

// ------------------------------------------------------------------ the test: title, a floor, a fight, the shop, the boss and its stages, a death
// Headless it can't hear: it walks the states and reads Music.log. ?test=music (10 s; the checks run at the end).
TESTS.music = function () {
  const G = this, S = { ph: 0, t0: 0, fails: [] };
  Music.log.length = 0; Music.state = null; Music.say('test start');
  const has = re => Music.log.some(l => re.test(l));
  const want = (re, what) => { if (!has(re)) S.fails.push(what); };
  const into = q => { const P = G.player; P.x = q.cx || (q.x0 + q.x1) / 2; P.y = q.cy || (q.y0 + q.y1) / 2; P._px = P.x; P._py = P.y; Cam.snap(P.x, P.y); };
  G.startRun('music1', 1); Menu.open('title'); this.label = 'MUSIC: the states, read from Music.log';
  this.scriptTick = t => {
    const P = G.player;
    if (S.ph === 0 && t > 0.4) { S.ph = 1; Menu.close(); }
    else if (S.ph === 1 && t > 0.9) {           // a demon wakes beside him
      S.ph = 2; const p = G.player, e = new Demon(p.x + 40, p.y); e.asleep = false; e.dummy = false; e.cd = 9; G.enemies.push(e); S.e = e;
    } else if (S.ph === 2 && t > 1.8) {         // it's gone; the shop on the third floor
      S.ph = 3; S.e.dead = true; G.enemies = G.enemies.filter(e => e !== S.e);
      G.enterFloor(3, 'music1'); const q = Gen.floor.rooms.find(q => q.kind === 'shop'); if (q) into(q); else S.fails.push('no shop room on floor 3');
    } else if (S.ph === 3 && t > 2.8) {         // the boss floor: into its chamber
      S.ph = 4; G.enterFloor(4, 'music1'); const q = Gen.floor.rooms.find(q => q.kind === 'boss');
      if (q) { const p = G.player; p.x = q.aisle || q.cx; p.y = q.y1 - 70; p._px = p.x; p._py = p.y; Cam.snap(p.x, p.y); } else S.fails.push('no boss room on floor 4');
      S.t0 = t;
    } else if (S.ph === 4 && G.cine && G.cine.t > 1.05) { S.ph = 5; BossCine.skipReq = true; }
    else if (S.ph === 5 && !G.cine && has(/boss ram stage 1/)) { S.ph = 6; S.t0 = t; }
    else if (S.ph === 6 && t - S.t0 > 0.3) { S.ph = 7; const b = Music.bossOf(G); if (b) { b.stage = 2; S.b = b; } else S.fails.push('no boss'); }
    else if (S.ph === 7 && has(/boss ram stage 2/)) { S.ph = 8; if (S.b) S.b.stage = 3; }
    else if (S.ph === 8 && has(/boss ram stage 3/)) { S.ph = 9; S.t0 = t; if (S.b) { S.b.dead = true; G.enemies = G.enemies.filter(e => e !== S.b); } }
    else if (S.ph === 9 && t - S.t0 > 0.3) { S.ph = 10; S.t0 = t; if (P && P.alive) { P.invuln = false; P.iframes = 0; UI.die && UI.die(G, P, 0, 999); if (P.alive) { P.alive = false; P.hp = 0; } } }
    else if (S.ph === 10 && t - S.t0 > 0.3) {
      S.ph = 11;
      want(/state title/, 'title'); want(/play title/, 'title played');
      want(/state explore:upper/, 'explore (upper)'); want(/play explore_upper/, 'explore played');
      want(/combat on/, 'combat on'); want(/play explore_upper_combat/, 'combat layer played');
      want(/state shop/, 'shop'); want(/play shop/, 'shop played');
      want(/state intro:ram/, 'boss entrance'); want(/sting boss_ram_intro/, 'intro sting');
      want(/boss ram stage 1/, 'stage 1'); want(/stage 2 queued/, 'stage 2 queued'); want(/boss ram stage 2/, 'stage 2'); want(/boss ram stage 3/, 'stage 3');
      want(/sting boss_ram_win/, 'victory sting'); want(/state death/, 'death'); want(/play death/, 'death sting');
      Music.test = { ok: !S.fails.length, fails: S.fails.slice(), log: Music.log.slice() };
      G.label = S.fails.length ? 'MUSIC: MISSING ' + S.fails.join(', ') : 'MUSIC: ALL STATES OK';
      if (S.fails.length) throw new Error('music test: missing ' + S.fails.join(', '));
    }
  };
};
