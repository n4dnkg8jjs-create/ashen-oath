// Sound: recorded CC0 takes (sounds/*.ogg, packed into src/sound_data.js; see sounds/CREDITS.md) layered per event, through a
// small mixer: buses for the world, the ambience and the UI, a stone-room reverb, panning and distance from the knight, voice
// limits, ducking, a glue compressor and a limiter. Where a take can't be decoded the old synth plays instead.
// Everything is guarded: with no AudioContext (or a suspended one) every call is a quiet no-op.
'use strict';

const Audio2 = {
  ctx: null, master: null, sfxBus: null, musBus: null, ambBus: null, uiBus: null, noise: null, verb: null, ready: false,
  samples: null, groups: {}, offline: false, live: 0, nv: {}, lt: {}, lastPick: {}, _sc: [],
  room: { w: 0.5 }, amb: null, deadT: -1,
  unlock(ctxIn) {
    try {
      if (this.ready) { if (!this.offline && this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!ctxIn && !AC) return;
      this.ctx = ctxIn || new AC(); this.offline = !!ctxIn && typeof OfflineAudioContext !== 'undefined' && ctxIn instanceof OfflineAudioContext;
      this.build();
      this.ready = true;
      this.loadSamples();
    } catch (e) { this.ready = false; }
  },
  // ---------------------------------------------------------------- the mixer
  build() {
    const c = this.ctx, G = v => { const g = c.createGain(); g.gain.value = v; return g; };
    this.master = G(Settings.volume);
    const glue = c.createDynamicsCompressor();                    // holds a fight together: a slow, gentle squeeze
    glue.threshold.value = -20; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.012; glue.release.value = 0.25;
    const lim = c.createDynamicsCompressor();                     // and nothing past the top: fast and hard
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
    const trim = G(0.9);
    this.master.connect(glue); glue.connect(lim); lim.connect(trim); trim.connect(c.destination);
    this.out0 = trim;
    if (c.createAnalyser) { this.meterN = c.createAnalyser(); this.meterN.fftSize = 2048; trim.connect(this.meterN); }
    this.sfxDuck = G(1); this.sfxDuck.connect(this.master);
    this.sfxBus = G(0.85); this.sfxBus.connect(this.sfxDuck);
    this.ambDuck = G(1); this.ambDuck.connect(this.master);
    this.ambBus = G(0.8); this.ambBus.connect(this.ambDuck);
    this.musBus = this.ambBus;                                    // (the old name)
    this.uiBus = G(0.7); this.uiBus.connect(this.master);
    // noise for the synth
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // the room: two generated stone impulses (a chamber, a hall) fed through one send, the mix set by the room he stands in
    this.verbIn = c.createBiquadFilter(); this.verbIn.type = 'bandpass'; this.verbIn.frequency.value = 1100; this.verbIn.Q.value = 0.35;
    this.verbS = c.createConvolver(); this.verbS.buffer = this.impulse(0.85, 0.5);
    this.verbL = c.createConvolver(); this.verbL.buffer = this.impulse(2.3, 0.35);
    this.verbSG = G(0.5); this.verbLG = G(0.3);
    this.verbIn.connect(this.verbS); this.verbIn.connect(this.verbL);
    this.verbS.connect(this.verbSG); this.verbL.connect(this.verbLG);
    this.verbOut = G(0.55); this.verbSG.connect(this.verbOut); this.verbLG.connect(this.verbOut); this.verbOut.connect(this.sfxDuck);
    this.verb = this.verbIn;                                      // (the old name: anything sent here is reverberated)
  },
  // a stone room's answer: a few early reflections off near walls, then a dense tail that loses its top as it dies
  impulse(sec, bright) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * sec), b = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const o = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, k = Math.min(0.97, 0.15 + (1 - bright) * 0.5 + t / sec * 0.75);   // the tail darkens
        lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
        o[i] = lp * Math.exp(-6.9 * t / sec) * (t < 0.012 ? t / 0.012 : 1) * 2.2;
      }
      const taps = [0.007, 0.013, 0.019, 0.027, 0.034, 0.046, 0.058];
      taps.forEach((tt, j) => { const i = Math.floor((tt * (sec > 1.5 ? 1.8 : 1) + ch * 0.0017 * (j % 3)) * sr); if (i < n) o[i] += (j % 2 ? -1 : 1) * 0.55 * Math.pow(0.8, j); });
    }
    return b;
  },
  t() { return this.ctx.currentTime; },
  live_() { return this.ready && (this.offline || this.ctx.state === 'running'); },
  // ---------------------------------------------------------------- where a sound is
  // A scope (pushed by sfx.js around another file's update) says where the sounds played inside it come from, and can rename
  // or silence them (map) and hush the raw synth calls (hush).
  within(sc, fn, self, args) { this._sc.push(sc); try { return fn.apply(self, args); } finally { this._sc.pop(); } },
  scope() { return this._sc.length ? this._sc[this._sc.length - 1] : null; },
  listener() { const P = typeof Game !== 'undefined' && Game.player; return P ? P : null; },
  // a voice's way out: gain for distance, a darker top far off, the pan, the reverb send (wetter far off). null: too far to hear
  voice(src, verb, bus) {
    const c = this.ctx; let g = 1, pan = 0, lp = 0, wet = verb;
    const L = this.listener();
    if (src && L && src.x !== undefined) {
      const dx = src.x - L.x, dy = (src.y - L.y) * 1.25, d = Math.hypot(dx, dy);
      g = d < 70 ? 1 : 1 / (1 + Math.pow((d - 70) / 190, 2));
      pan = clamp(dx / 260, -1, 1) * 0.7;
      if (d > 160) lp = clamp(20000 * Math.pow(0.5, (d - 160) / 140), 700, 20000);
      wet = verb * (1 + Math.min(d, 500) / 260);
    }
    if (g < 0.025) return null;
    const inp = c.createGain(); inp.gain.value = g; let n = inp;
    if (lp && lp < 19000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; n.connect(f); n = f; }
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; }
    n.connect(bus || this.sfxBus);
    if (wet > 0.001 && bus !== this.uiBus) { const s = c.createGain(); s.gain.value = wet; n.connect(s); s.connect(this.verbIn); }
    return inp;
  },
  // the synth's way out (the old API: tone() and noiseBurst() from any file land here)
  out(node, verb = 0.3) {
    const sc = this.scope(), v = this.voice(sc && sc.src, verb);
    if (v) node.connect(v);
  },
  env(g, t, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + d);
  },
  hushed() { const sc = this.scope(); return !!(sc && sc.hush); },
  noiseBurst({ dur = 0.2, f0 = 1000, f1 = 300, q = 1, type = 'bandpass', vol = 0.5, a = 0.005, verb = 0.3, delay = 0, rate = 1 }) {
    if (!this.live_() || this.hushed()) return;
    try {
      const c = this.ctx, t = this.t() + delay;
      const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
      const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const g = c.createGain(); this.env(g, t, a, vol, dur);
      s.connect(f); f.connect(g); this.out(g, verb);
      s.start(t, Math.random() * 1.5); s.stop(t + dur + a + 0.05);
    } catch (e) {}
  },
  tone({ dur = 0.2, f0 = 200, f1 = 80, type = 'sine', vol = 0.4, a = 0.003, verb = 0.2, delay = 0, detune = 0 }) {
    if (!this.live_() || this.hushed()) return;
    try {
      const c = this.ctx, t = this.t() + delay;
      const o = c.createOscillator(); o.type = type; o.detune.value = detune;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
      const g = c.createGain(); this.env(g, t, a, vol, dur);
      o.connect(g); this.out(g, verb);
      o.start(t); o.stop(t + dur + a + 0.05);
    } catch (e) {}
  },
  // ---------------------------------------------------------------- the takes
  loadSamples() {
    this.samples = {}; this.groups = {}; const D = window.SOUND_DATA || {}, jobs = [];
    for (const k in D) {
      try {
        const b = atob(D[k].split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
        jobs.push(new Promise(res => {
          const ok = buf => { this.samples[k] = buf; const g = k.replace(/_\d+$/, ''); (this.groups[g] = this.groups[g] || []).push(k); res(); };
          try { const p = this.ctx.decodeAudioData(u.buffer, ok, () => res()); if (p && p.catch) p.catch(() => res()); } catch (e) { res(); }
        }));
      } catch (e) {}
    }
    this.loaded = Promise.all(jobs).then(() => { for (const g in this.groups) this.groups[g].sort(); this.startAmbience(); });
    return this.loaded;
  },
  // a take from a group, never the same one twice running
  pick(g) {
    const L = this.groups[g]; if (!L || !L.length) return null;
    let k = L[(Math.random() * L.length) | 0];
    if (L.length > 1 && k === this.lastPick[g]) k = L[(L.indexOf(k) + 1 + ((Math.random() * (L.length - 1)) | 0)) % L.length];
    this.lastPick[g] = k; return this.samples[k];
  },
  // one layer: a take at a rate and level, into a voice. Returns the source (or null)
  layer(buf, at, rate, vol, inp) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = clamp(rate, 0.25, 3);
    const g = c.createGain(); g.gain.value = vol; s.connect(g); g.connect(inp);
    this.live++; s.onended = () => { this.live--; try { g.disconnect(); } catch (e) {} };
    s.start(at); return s;
  },
  // a synthesised weight under a blow: a sine that falls (the "boom")
  boom(inp, at, f0, f1, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(inp); o.start(at); o.stop(at + dur + 0.05);
  },
  // ---------------------------------------------------------------- events
  // name: { L: layers, max: voices of it at once, gap: least seconds between two, verb: reverb send, bus, duck: [dB, seconds] }
  //   a layer: g group (or fn(p) -> group), v level, r random rate spread, pp follows the pitch asked (default yes), d delay,
  //   p: chance it plays, boom: [f0, f1, dur] a synthesised low boom instead of a take
  EV: {
    swing: { L: [{ g: 'swing', v: 0.42, r: 0.08 }], max: 3, gap: 0.04, verb: 0.12 },
    swingHeavy: { L: [{ g: 'swingH', v: 0.62, r: 0.06 }, { g: 'swing', v: 0.18, r: 0.05, m: 0.62 }], max: 3, gap: 0.05, verb: 0.16 },
    hit: { L: [{ g: 'flesh', v: 0.62, r: 0.1 }, { g: 'slice', v: 0.22, r: 0.1 }, { g: 'splat', v: 0.16, r: 0.12, d: 0.012 }], max: 4, gap: 0.03, verb: 0.15 },
    hitHeavy: { L: [{ g: 'flesh', v: 0.78, r: 0.08, m: 0.85 }, { g: 'crunch', v: 0.5, r: 0.08 }, { g: 'slice', v: 0.2, r: 0.1, m: 0.85 }, { boom: [95, 34, 0.28], v: 0.36 }, { g: 'gore', v: 0.25, r: 0.1, d: 0.03, p: 0.5 }],
      max: 3, gap: 0.04, verb: 0.22, duck: [5, 0.35] },
    gore: { L: [{ g: 'gore', v: 0.55, r: 0.1 }, { g: 'splat', v: 0.22, r: 0.15, d: 0.05 }], max: 3, gap: 0.05, verb: 0.2 },
    splat: { L: [{ g: 'splat', v: 0.3, r: 0.15 }], max: 3, gap: 0.05, verb: 0.08 },
    vomit: { L: [{ g: 'pour', v: 0.42, r: 0.12 }], max: 2, gap: 0.14, verb: 0.15 },
    clang: { L: [{ g: 'clang', v: 0.42, r: 0.06 }], max: 3, gap: 0.05, verb: 0.3 },
    rake: { L: [{ g: 'slice', v: 0.3, r: 0.1, m: 1.25 }], synth: 1, max: 3, gap: 0.05 },
    step: { L: [{ g: 'step', v: 0.42, r: 0.08, m: 0.9 }, { boom: [80, 40, 0.08], v: 0.12 }], max: 3, gap: 0.04, verb: 0.12 },
    stepStone: { L: [{ g: 'step', v: 0.36, r: 0.07, pp: 0 }], max: 2, gap: 0.05, verb: 0.1 },
    stepGrass: { L: [{ g: 'grass', v: 0.3, r: 0.07, pp: 0 }, { g: 'step', v: 0.1, r: 0.06, pp: 0, m: 0.8 }], max: 2, gap: 0.05, verb: 0.05 },
    stepWet: { L: [{ g: 'wet', v: 0.34, r: 0.08, pp: 0 }, { g: 'step', v: 0.14, r: 0.06, pp: 0 }], max: 2, gap: 0.05, verb: 0.1 },
    mail: { L: [{ g: 'mail', v: 0.16, r: 0.1 }], max: 2, gap: 0.08, verb: 0.08 },
    leatherStep: { L: [{ g: 'cloth', v: 0.1, r: 0.08, m: 1.15 }, { g: 'leather', v: 0.05, r: 0.1, m: 1.4, p: 0.4, pp: 0 }], max: 2, gap: 0.08, verb: 0.06 },
    plate: { L: [{ g: 'mail', v: 0.09, r: 0.06, m: 0.7 }, { g: 'clang', v: 0.025, r: 0.05, m: 0.55, p: 0.5 }], max: 2, gap: 0.08, verb: 0.1 },
    roll: { L: [{ g: 'cloth', v: 0.5, r: 0.08 }, { g: 'mail', v: 0.22, r: 0.1, d: 0.06 }, { g: 'swingH', v: 0.16, r: 0.05, m: 0.6 }], max: 2, gap: 0.1, verb: 0.1 },
    // the knight hurt: his armour struck (a dull clank), the blow into his body (a thud), a pained grunt never the same twice
    // running; a heavy blow a deeper clank, a crunch and a real cry of pain. Nothing like a demon's hit (meat and edge).
    hurt: { L: [{ g: 'armour', v: 0.5, r: 0.07 }, { g: 'thud', v: 0.62, r: 0.06 }, { g: 'kgrunt', v: 0.6, r: 0.04, pp: 0, d: 0.03 }, { g: 'flesh', v: 0.22, r: 0.08 },
      { boom: [115, 45, 0.18], v: 0.3, pp: 0 }], max: 2, gap: 0.1, verb: 0.12, duck: [4, 0.35] },
    hurtBig: { L: [{ g: 'armour', v: 0.62, r: 0.05, m: 0.86 }, { g: 'thud', v: 0.85, r: 0.05, m: 0.85 }, { g: 'kpain', v: 0.72, r: 0.03, pp: 0, d: 0.035 }, { g: 'crunch', v: 0.3, r: 0.08 },
      { g: 'clang', v: 0.14, r: 0.05, m: 0.6 }, { boom: [85, 32, 0.38], v: 0.55, pp: 0 }], max: 1, gap: 0.2, verb: 0.16, duck: [8, 0.7] },
    heart: { L: [{ g: 'heart', v: 0.45, r: 0.02, pp: 0 }], max: 1, gap: 0.25, verb: 0 },
    breath: { L: [{ g: 'breath', v: 0.45, r: 0.06, pp: 0 }], max: 1, gap: 0.3, verb: 0.08 },
    winded: { L: [{ g: 'breath', v: 0.5, r: 0.05, pp: 0 }, { g: 'inhale', v: 0.32, r: 0.04, pp: 0, d: 0.48 }, { g: 'breath', v: 0.4, r: 0.05, pp: 0, d: 0.92 }], max: 1, gap: 0.8, verb: 0.08 },
    tired: { L: [{ g: 'kgrunt', v: 0.26, r: 0.04, m: 0.94, pp: 0 }, { g: 'breath', v: 0.3, r: 0.06, pp: 0, d: 0.04 }], max: 1, gap: 0.25, verb: 0.06 },
    // the draughts: quicksilver (a rush, a shimmer, his heart quickening), iron skin (a ring of metal settling over him)
    haste: { L: [{ g: 'swingH', v: 0.45, r: 0.04, m: 1.35 }, { g: 'thrum', v: 0.32, r: 0.03, m: 2.0 }, { g: 'tink', v: 0.22, r: 0.08, m: 1.7, d: 0.05 },
      { g: 'heart', v: 0.5, pp: 0, d: 0.12 }, { g: 'heart', v: 0.45, pp: 0, m: 1.1, d: 0.42 }], max: 1, gap: 0.5, verb: 0.3 },
    hasteEnd: { L: [{ g: 'breath', v: 0.5, r: 0.04, pp: 0, m: 0.92 }, { g: 'inhale', v: 0.3, pp: 0, d: 0.55 }, { g: 'thrum', v: 0.2, m: 1.3 }], max: 1, gap: 0.5, verb: 0.1 },
    ironSkin: { L: [{ g: 'thrum', v: 0.38, r: 0.03, m: 1.3 }, { g: 'armour', v: 0.5, r: 0.05, m: 0.8 }, { g: 'clang', v: 0.22, r: 0.04, m: 0.5, d: 0.06 }, { g: 'tink', v: 0.25, r: 0.06, m: 0.6, d: 0.1 }],
      max: 1, gap: 0.4, verb: 0.35 },
    ironBlock: { L: [{ g: 'clang', v: 0.45, r: 0.06, m: 0.75 }, { g: 'armour', v: 0.6, r: 0.06 }, { g: 'thud', v: 0.3, r: 0.05, m: 1.2 }, { g: 'tink', v: 0.2, r: 0.1, d: 0.03 }],
      max: 2, gap: 0.08, verb: 0.3 },
    ironShatter: { L: [{ g: 'snap', v: 0.6, r: 0.05, m: 0.8 }, { g: 'armour', v: 0.45, r: 0.05, m: 1.1 }, { g: 'tink', v: 0.38, r: 0.1 }, { g: 'tink', v: 0.3, r: 0.1, d: 0.07 }, { g: 'tink', v: 0.24, r: 0.1, d: 0.16 }],
      max: 1, gap: 0.3, verb: 0.35 },
    // coins: a bright chink, never the same pitch twice
    coin: { L: [{ g: 'coin', v: 0.42, r: 0.08 }], max: 4, gap: 0.03, verb: 0.25 },
    coinBounce: { L: [{ g: 'coin', v: 0.2, r: 0.1, m: 1.12 }], max: 3, gap: 0.04, verb: 0.2 },
    coinBurst: { L: [{ g: 'coins', v: 0.45, r: 0.06 }, { g: 'coin', v: 0.28, r: 0.08, d: 0.05 }, { g: 'thunk', v: 0.12, m: 1.4 }], max: 2, gap: 0.08, verb: 0.25 },
    bones: { L: [{ g: 'rock', v: 0.32, r: 0.08, m: 1.45 }, { g: 'crate', v: 0.22, r: 0.08, m: 1.7, d: 0.03 }, { g: 'tink', v: 0.08, r: 0.1, m: 0.5, d: 0.08 }], max: 2, gap: 0.08, verb: 0.25 },
    // the books: the cover, the pages flicking, the leather, and a deep thrum as one of power opens
    bookOpen: { L: [{ g: 'bkopen', v: 0.5, r: 0.05 }, { g: 'flip', v: 0.42, r: 0.08, d: 0.03 }, { g: 'leather', v: 0.32, r: 0.08, pp: 0 }, { g: 'thrum', v: 0.45, r: 0.03, d: 0.04 }],
      max: 2, gap: 0.12, verb: 0.3 },
    bookClose: { L: [{ g: 'bkclose', v: 0.55, r: 0.05 }, { g: 'flip', v: 0.22, r: 0.08, m: 1.2 }, { g: 'leather', v: 0.22, r: 0.08, m: 1.1, pp: 0 }, { g: 'thrum', v: 0.26, r: 0.03, m: 0.82 }],
      max: 2, gap: 0.12, verb: 0.25 },
    bookSlam: { L: [{ g: 'bkclose', v: 0.6, r: 0.05, m: 0.7 }, { g: 'thud', v: 0.6, r: 0.05, m: 0.8 }, { g: 'thrum', v: 0.35, m: 1.1 }, { boom: [70, 30, 0.3], v: 0.5 }],
      max: 1, gap: 0.2, verb: 0.3 },
    // the beam: it catches (a whine, a whump), it burns (a loop, see beam() below), it sears what it crosses, it shuts with a snap
    beamOn: { L: [{ g: 'beamon', v: 0.72, r: 0.03 }], max: 1, gap: 0.1, verb: 0.3 },
    beamOff: { L: [{ g: 'beamoff', v: 0.66, r: 0.04 }], max: 1, gap: 0.1, verb: 0.35 },
    beamSear: { L: [{ g: 'sear', v: 0.48, r: 0.1 }, { g: 'flesh', v: 0.16, r: 0.1, p: 0.5 }], max: 2, gap: 0.09, verb: 0.15 },
    // the Book of Weight: the groan of the well, the crunch it closes on
    wellOpen: { L: [{ g: 'well', v: 0.55, r: 0.02 }, { g: 'thrum', v: 0.35, r: 0.03, m: 0.8 }], max: 1, gap: 0.5, verb: 0.4, duck: [3, 1.2] },
    wellClose: { L: [{ g: 'stone', v: 0.5, r: 0.05 }, { g: 'crunch', v: 0.5, r: 0.06 }, { g: 'gore', v: 0.3, r: 0.08, p: 0.6 }, { boom: [60, 28, 0.5], v: 0.6 }],
      max: 1, gap: 0.3, verb: 0.45, duck: [6, 0.5] },
    // the Book of Thorns: the seam cracking, the floor rupturing, each thorn bursting up through stone, one through meat
    thornTell: { L: [{ g: 'crackle', v: 0.55, r: 0.05 }, { boom: [48, 30, 0.45], v: 0.3 }], max: 1, gap: 0.3, verb: 0.35 },
    thornRupture: { L: [{ g: 'rupture', v: 0.6, r: 0.04 }, { g: 'scrack', v: 0.4, r: 0.08 }, { boom: [55, 26, 0.7], v: 0.65 }], max: 1, gap: 0.3, verb: 0.4, duck: [6, 0.8] },
    thornBurst: { L: [{ g: 'scrack', v: 0.5, r: 0.1 }, { g: 'rock', v: 0.25, r: 0.1, p: 0.6 }, { g: 'armour', v: 0.12, r: 0.1, m: 0.6, p: 0.5 }, { boom: [120, 50, 0.1], v: 0.25 }],
      max: 4, gap: 0.03, verb: 0.3 },
    skewer: { L: [{ g: 'skewer', v: 0.62, r: 0.06 }, { g: 'flesh', v: 0.45, r: 0.08, m: 0.85 }, { g: 'crunch', v: 0.4, r: 0.08 }, { g: 'gore', v: 0.35, r: 0.08, d: 0.03 }, { g: 'splat', v: 0.25, r: 0.1, d: 0.06 }],
      max: 3, gap: 0.04, verb: 0.2 },
    thornCrack: { L: [{ g: 'scrack', v: 0.35, r: 0.1, m: 1.25 }], max: 2, gap: 0.08, verb: 0.25 },
    thornSink: { L: [{ g: 'rock', v: 0.35, r: 0.1, m: 0.8 }, { g: 'grind', v: 0.18, r: 0.06, m: 1.3, p: 0.5 }], max: 2, gap: 0.1, verb: 0.3 },
    // the Book of Chains: thrown, biting, straining, yanked, broken, the links falling
    chainCast: { L: [{ g: 'chain', v: 0.6, r: 0.08 }, { g: 'swingH', v: 0.4, r: 0.05, m: 0.85 }], max: 1, gap: 0.2, verb: 0.25 },
    chainLatch: { L: [{ g: 'armour', v: 0.5, r: 0.06, m: 1.2 }, { g: 'chain', v: 0.35, r: 0.08, m: 1.1 }, { g: 'clang', v: 0.2, r: 0.05, m: 0.8 }], max: 3, gap: 0.04, verb: 0.25 },
    chainStrain: { L: [{ g: 'chain', v: 0.4, r: 0.12, m: 0.9 }, { g: 'creak', v: 0.12, r: 0.08, m: 0.6, p: 0.4 }], max: 3, gap: 0.06, verb: 0.2 },
    chainYank: { L: [{ g: 'chain', v: 0.6, r: 0.06, m: 0.8 }, { g: 'swingH', v: 0.35, r: 0.05, m: 1.2 }, { g: 'armour', v: 0.3, r: 0.05, m: 0.9, d: 0.08 }], max: 2, gap: 0.05, verb: 0.25 },
    chainBreak: { L: [{ g: 'snap', v: 0.6, r: 0.06 }, { g: 'armour', v: 0.35, r: 0.05, m: 1.3 }, { g: 'tink', v: 0.35, r: 0.1, d: 0.05 }, { g: 'tink', v: 0.3, r: 0.1, d: 0.18 },
      { g: 'tink', v: 0.25, r: 0.1, d: 0.33 }, { g: 'chain', v: 0.3, r: 0.08, d: 0.1 }], max: 3, gap: 0.05, verb: 0.3 },
    chainLinks: { L: [{ g: 'tink', v: 0.3, r: 0.1 }, { g: 'tink', v: 0.25, r: 0.1, d: 0.12 }, { g: 'chain', v: 0.25, r: 0.08, m: 1.2 }], max: 2, gap: 0.08, verb: 0.25 },
    growl: { L: [{ g: p => p >= 1.3 ? 'snarl' : p < 0.72 ? 'growlB' : 'growl', v: 0.5, r: 0.07, pm: p => p >= 1.3 ? p / 1.55 : p < 0.72 ? p / 0.6 : p }],
      max: 3, gap: 0.08, verb: 0.25 },
    shriek: { L: [{ g: 'shriek', v: 0.42, r: 0.08 }], max: 2, gap: 0.1, verb: 0.35 },
    die: { L: [{ g: 'die', v: 0.5, r: 0.1 }, { g: 'growlB', v: 0.16, r: 0.08, m: 0.9, p: 0.5 }], max: 3, gap: 0.06, verb: 0.3 },
    slam: { L: [{ g: 'stone', v: 0.62, r: 0.06 }, { g: 'slam', v: 0.3, r: 0.05 }, { boom: [70, 30, 0.45], v: 0.48 }], max: 2, gap: 0.08, verb: 0.35, duck: [6, 0.5] },
    bossRoar: { L: [{ g: p => p >= 1.2 ? 'roar' : 'roar', v: 0.8, r: 0.05, pm: p => clamp(p, 0.7, 1.5) * 0.95 }, { boom: [55, 30, 1.0], v: 0.25 }],
      max: 2, gap: 0.3, verb: 0.45, duck: [7, 1.2] },
    cast: { L: [{ g: 'dark', v: 0.45, r: 0.06 }, { g: 'cast', v: 0.25, r: 0.04 }], max: 2, gap: 0.1, verb: 0.5 },
    book: { L: [{ g: 'tome', v: 0.45, r: 0.06 }, { g: 'page', v: 0.5, r: 0.08, d: 0.04 }], max: 2, gap: 0.1, verb: 0.15 },
    pickup: { L: [{ g: 'pick', v: 0.4, r: 0.05 }, { g: 'pickup', v: 0.25, r: 0.04 }], max: 2, gap: 0.06, verb: 0.2 },
    keys: { L: [{ g: 'keys', v: 0.55, r: 0.05 }], max: 1, gap: 0.2, verb: 0.2 },
    chest: { L: [{ g: 'creak', v: 0.5, r: 0.05 }, { g: 'chest', v: 0.3, r: 0.04 }], max: 2, gap: 0.1, verb: 0.25 },
    chestCreak: { L: [{ g: 'creak', v: 0.55, r: 0.05 }], max: 1, gap: 0.2, verb: 0.3 },
    latch: { L: [{ g: 'latch', v: 0.5, r: 0.06 }], max: 2, gap: 0.05, verb: 0.2 },
    lid: { L: [{ g: 'lid', v: 0.55, r: 0.05 }, { boom: [90, 45, 0.12], v: 0.2 }], max: 1, gap: 0.1, verb: 0.25 },
    drop: { L: [{ g: 'pick', v: 0.25, r: 0.1, m: 0.8 }, { g: 'thunk', v: 0.25, r: 0.08 }], max: 3, gap: 0.04, verb: 0.15 },
    refuse: { L: [{ g: 'thunk', v: 0.4, r: 0.03 }, { g: 'cloth', v: 0.14, r: 0.05, m: 1.3 }], bus: 'ui', max: 1, gap: 0.1 },
    ui: { L: [{ g: 'click', v: 0.35, r: 0.03 }], bus: 'ui', max: 2, gap: 0.03 },
    heal: { L: [{ g: 'gulp', v: 0.5, r: 0.05 }, { g: 'heal', v: 0.35, r: 0.02, d: 0.18 }], max: 1, gap: 0.2, verb: 0.35 },
    crate: { L: [{ g: 'crate', v: 0.7, r: 0.08 }, { g: 'rock', v: 0.15, r: 0.1, d: 0.12 }, { boom: [110, 50, 0.1], v: 0.25 }], max: 3, gap: 0.04, verb: 0.25 },
    // the rot and the blobs
    retch: { L: [{ g: 'retch', v: 0.55, r: 0.06 }], max: 2, gap: 0.3, verb: 0.25 },
    spit: { L: [{ g: 'spit', v: 0.5, r: 0.08 }, { g: 'pour', v: 0.3, r: 0.1, d: 0.06 }], max: 2, gap: 0.1, verb: 0.2 },
    squelch: { L: [{ g: 'squelch', v: 0.45, r: 0.1 }], max: 3, gap: 0.06, verb: 0.15 },
    whipCrack: { L: [{ g: 'whip', v: 0.72, r: 0.06 }, { g: 'squelch', v: 0.12, r: 0.1, m: 1.3, p: 0.5 }, { g: 'swing', v: 0.12, r: 0.06, m: 1.5 }], max: 3, gap: 0.04, verb: 0.45 },
    latchOn: { L: [{ g: 'slice', v: 0.35, r: 0.1, m: 1.2 }, { g: 'squelch', v: 0.4, r: 0.1, d: 0.02 }], max: 2, gap: 0.1, verb: 0.15 },
    // traps
    spikeClick: { L: [{ g: 'latch', v: 0.3, r: 0.06, m: 0.8 }], max: 1, gap: 0.2, verb: 0.2 },
    spikeShing: { L: [{ g: 'shing', v: 0.45, r: 0.06 }, { g: 'swing', v: 0.15, r: 0.06, m: 1.4 }], max: 1, gap: 0.22, verb: 0.3 },
    impale: { L: [{ g: 'flesh', v: 0.6, r: 0.08 }, { g: 'crunch', v: 0.4, r: 0.08 }, { g: 'gore', v: 0.3, r: 0.1, d: 0.02 }], max: 3, gap: 0.04, verb: 0.2 },
    flameHiss: { L: [{ g: 'flame', v: 0.18, r: 0.08, m: 1.4 }], max: 1, gap: 0.4, verb: 0.2 },
    flameRoar: { L: [{ g: 'flame', v: 0.36, r: 0.08, m: 1.2 }, { g: 'swingH', v: 0.18, r: 0.05, m: 0.7 }], max: 1, gap: 0.6, verb: 0.3 },
    burn: { L: [{ g: 'flame', v: 0.3, r: 0.1, m: 1.2 }, { g: 'flesh', v: 0.3, r: 0.08 }], max: 2, gap: 0.12, verb: 0.15 },
    grind: { L: [{ g: 'grind', v: 0.55, r: 0.06 }], max: 2, gap: 0.3, verb: 0.35 },
    crushGo: { L: [{ g: 'grind', v: 0.5, r: 0.05, m: 1.15 }, { g: 'swingH', v: 0.35, r: 0.05, m: 0.55 }], max: 2, gap: 0.2, verb: 0.3 },
    crushSlam: { L: [{ g: 'stone', v: 0.75, r: 0.05 }, { g: 'rock', v: 0.3, r: 0.1, d: 0.05 }, { boom: [60, 26, 0.6], v: 0.7 }], max: 2, gap: 0.2, verb: 0.45, duck: [5, 0.5] },
    caveIn: { L: [{ g: 'cavein', v: 0.85, r: 0.03 }, { g: 'rumble', v: 0.5, r: 0.05 }, { boom: [45, 25, 2.2], v: 0.4 }], max: 1, gap: 1, verb: 0.4, duck: [8, 2] },
    // a wall of rubble struck (a dull knock into it, a crack running: longer and higher the second time), and coming down (a snap,
    // the crunch, its stones dropping and bouncing on the flags, a rumble under it, a hiss of dust after); stone cracking alone
    crumbleHit: { L: [{ g: 'chit', v: 0.62, r: 0.05 }, { g: p => p >= 1 ? 'crkB' : 'crkA', v: 0.5, r: 0.04 }, { g: 'rock', v: 0.16, r: 0.1, d: 0.08, p: 0.6 }, { boom: [95, 42, 0.22], v: 0.3 }],
      max: 2, gap: 0.1, verb: 0.35, duck: [3, 0.3] },
    crumbleBreak: { L: [{ g: 'crumble', v: 0.95, r: 0.04 }, { g: 'chit', v: 0.35, r: 0.05, m: 0.8 }, { boom: [62, 26, 0.9], v: 0.55 }], max: 1, gap: 0.5, verb: 0.45, duck: [8, 1.4] },
    // the boss entrance: a brazier taking light, the drone after the grate, flags split under a fist with a hot hiss, a letter of
    // the title card stamped down
    brazierIgnite: { L: [{ g: 'ignite', v: 0.7, r: 0.05 }, { g: 'flame', v: 0.18, r: 0.08, d: 0.12, p: 0.6 }], max: 3, gap: 0.08, verb: 0.4 },
    bossDrone: { L: [{ g: 'drone', v: 0.75, r: 0.02, pp: 0 }], max: 1, gap: 2, verb: 0.6, duck: [3, 2] },
    floorCrack: { L: [{ g: 'fcrack', v: 0.8, r: 0.05 }, { boom: [70, 28, 0.6], v: 0.5 }], max: 2, gap: 0.15, verb: 0.45, duck: [5, 0.6] },
    titleStamp: { L: [{ g: 'stamp', v: 0.62, r: 0.04 }], bus: 'ui', max: 3, gap: 0.04, verb: 0.2 },
    stoneCrack: { L: [{ g: p => p >= 1 ? 'crkB' : 'crkA', v: 0.55, r: 0.05 }, { boom: [70, 34, 0.3], v: 0.18 }], max: 2, gap: 0.15, verb: 0.4 },
    rockfall: { L: [{ g: 'stone', v: 0.8, r: 0.04 }, { g: 'rock', v: 0.4, r: 0.1 }, { g: 'rock', v: 0.3, r: 0.1, d: 0.09 }, { boom: [55, 24, 0.8], v: 0.8 }], max: 1, gap: 0.3, verb: 0.5, duck: [8, 1] },
    stoneLand: { L: [{ g: 'stone', v: 0.55, r: 0.08, m: 1.1 }, { g: 'rock', v: 0.3, r: 0.1, d: 0.04 }, { boom: [80, 35, 0.3], v: 0.35 }], max: 2, gap: 0.08, verb: 0.4 },
    rock: { L: [{ g: 'rock', v: 0.45, r: 0.1 }, { boom: [100, 50, 0.1], v: 0.2 }], max: 3, gap: 0.05, verb: 0.3 },
    pitFall: { L: [{ g: 'cloth', v: 0.4, r: 0.05 }, { g: 'swingH', v: 0.3, r: 0.05, m: 0.5, d: 0.05 }], max: 1, gap: 0.3, verb: 0.4 },
    pitThud: { L: [{ g: 'flesh', v: 0.35, r: 0.05, m: 0.7 }, { g: 'stone', v: 0.25, r: 0.05, m: 0.8 }], max: 2, gap: 0.2, verb: 0.9 },
    unlock: { L: [{ g: 'unlock', v: 0.6, r: 0.04 }, { g: 'keys', v: 0.2, r: 0.05 }], max: 1, gap: 0.2, verb: 0.3 },
    bolt: { L: [{ g: 'latch', v: 0.5, r: 0.05, m: 0.6 }, { g: 'clang', v: 0.2, r: 0.04, m: 0.5 }], max: 1, gap: 0.1, verb: 0.35 },
    gateOpen: { L: [{ g: 'irondoor', v: 0.55, r: 0.03 }, { g: 'grind', v: 0.45, r: 0.04, m: 0.8, d: 0.1 }, { g: 'creak', v: 0.3, r: 0.04, m: 0.6, d: 0.3 }], max: 1, gap: 0.5, verb: 0.45 },
    gateHit: { L: [{ g: 'iron', v: 0.6, r: 0.04 }, { boom: [60, 30, 0.6], v: 0.5 }], max: 1, gap: 0.3, verb: 0.5, duck: [5, 0.6] },
    portSlam: { L: [{ g: 'iron', v: 0.6, r: 0.05, m: 1.1 }, { g: 'winch', v: 0.35, r: 0.05, m: 1.3 }, { boom: [70, 30, 0.4], v: 0.5 }], max: 2, gap: 0.2, verb: 0.45, duck: [4, 0.5] },
    portDown: { L: [{ g: 'winch', v: 0.5, r: 0.05 }], max: 1, gap: 0.3, verb: 0.4 },
    descend: { L: [{ g: 'step', v: 0.4, r: 0.05, m: 0.9 }, { g: 'step', v: 0.3, r: 0.05, m: 0.85, d: 0.26 }, { g: 'step', v: 0.2, r: 0.05, m: 0.8, d: 0.52 },
      { g: 'mail', v: 0.15, r: 0.05, d: 0.27 }, { g: 'rumble', v: 0.3, r: 0.05, m: 0.8, d: 0.2 }], max: 1, gap: 1, verb: 0.6, duck: [6, 1.5] },
    death: { L: [{ g: 'gong', v: 0.75, r: 0.01, pp: 0 }, { g: 'iron', v: 0.35, r: 0.02, m: 0.6, pp: 0 }, { boom: [62, 26, 1.8], v: 0.4 }],
      max: 1, gap: 2, verb: 0.8, bus: 'amb0', duck: [14, 3.5] },
    bossSting: { L: [{ g: 'gong', v: 0.7, r: 0.01, m: 0.62, pp: 0 }, { g: 'iron', v: 0.3, r: 0.02, m: 0.5, pp: 0 }, { g: 'rumble', v: 0.45, r: 0.02, m: 0.7 }, { boom: [48, 22, 2.2], v: 0.55 }],
      max: 1, gap: 3, verb: 0.9, duck: [10, 2.5] },
    bossRise: { L: [{ g: 'rumble', v: 0.5, r: 0.03, m: 0.6 }, { boom: [40, 24, 1.6], v: 0.45 }], max: 1, gap: 2, verb: 0.8, duck: [6, 1.5] },
    loot: { L: [{ g: 'pick', v: 0.25, r: 0.03, m: 1.3 }], synth: 1, max: 1, gap: 0.2, verb: 0.4 },
    drip: { L: [{ g: 'drip', v: 0.5, r: 0.12 }], bus: 'amb', max: 3, gap: 0.3, verb: 1.1 },
    rumble: { L: [{ g: 'rumble', v: 0.6, r: 0.08 }, { g: 'rock', v: 0.12, r: 0.1, m: 0.7, d: 1.2, p: 0.5 }], bus: 'amb', max: 1, gap: 4, verb: 0.6 },
  },
  // play an event: name (from any file), p its pitch, o { x, y, vol } where (else the scope's source; else no place: centred)
  play(name, p = 1, o) {
    if (!this.live_()) return;
    try {
      const sc = this.scope();
      if (sc && sc.map) { const m = typeof sc.map === 'function' ? sc.map(name, p) : (name in sc.map ? sc.map[name] : name); if (m === null || m === false) return; name = m; }
      const E = this.EV[name], src = (o && o.x !== undefined) ? o : sc && sc.src;
      if (E && this.samples && this.playEv(name, E, p, src, o)) { if (E.synth) this.synth(name, p); return; }
      this.synth(name, p);
    } catch (e) {}
  },
  playEv(name, E, p, src, o) {
    const now = this.t(), n = this.nv[name] || 0;
    if (n >= (E.max || 4)) return true;                           // enough of these at once: this one is dropped (but counts as played)
    if (now - (this.lt[name] || -9) < (E.gap || 0.03)) return true;
    if (this.live > 44 && !E.duck) return true;                    // the fight is full: only the big moments get through
    const bufs = E.L.map(l => l.boom ? 'boom' : this.pick(typeof l.g === 'function' ? l.g(p) : l.g));
    if (!bufs.some(b => b && b !== 'boom')) return false;          // none of its takes decoded: the synth plays
    const bus = E.bus === 'ui' ? this.uiBus : E.bus === 'amb' ? this.ambBus : E.bus === 'amb0' ? this.master : this.sfxBus;
    const inp = this.voice(src, E.verb === undefined ? 0.25 : E.verb, bus); if (!inp) return true;
    const vol = (o && o.vol !== undefined ? o.vol : 1) * Math.pow(10, (Math.random() - 0.5) * 0.12);   // +-1.5 dB
    this.nv[name] = n + 1; this.lt[name] = now; let longest = 0;
    E.L.forEach((l, i) => {
      if (l.p !== undefined && Math.random() > l.p) return;
      const at = now + (l.d || 0), b = bufs[i];
      if (l.boom) { this.boom(inp, at, l.boom[0] * (l.pp === 0 ? 1 : clamp(p, 0.6, 1.6)), l.boom[1], l.boom[2], l.v * vol); longest = Math.max(longest, (l.d || 0) + l.boom[2]); return; }
      if (!b) return;
      const pm = l.pm ? l.pm(p) : l.pp === 0 ? 1 : p;
      const rate = pm * (l.m || 1) * (1 + (Math.random() * 2 - 1) * (l.r || 0.05));
      this.layer(b, at, rate, l.v * vol, inp); longest = Math.max(longest, (l.d || 0) + b.duration / rate);
    });
    setTimeout(() => { this.nv[name] = Math.max(0, (this.nv[name] || 1) - 1); }, this.offline ? 0 : Math.min(3000, longest * 1000 + 30));
    if (E.duck) this.duck(E.duck[0], E.duck[1], name === 'death');
    return true;
  },
  // the ambience (and, for the death, the world too) dips under the big moments
  duck(db, sec, all) {
    try {
      const t = this.t(), lo = Math.pow(10, -db / 20);
      if (!this.musDk || this.musicDuck() > Math.pow(10, -db / 40)) this.musDk = { t, lo: Math.pow(10, -db * 0.5 / 20), sec };
      for (const [g, k] of [[this.ambDuck, 1], all ? [this.sfxDuck, 0.6] : null].filter(Boolean)) {
        const to = Math.pow(lo, k); g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.min(g.gain.value, 1), t);
        g.gain.linearRampToValueAtTime(to, t + 0.03); g.gain.setTargetAtTime(1, t + 0.03 + sec * 0.3, sec * 0.4);
      }
    } catch (e) {}
  },
  // The music (src/music.js) plays on media elements, outside this graph: it reads its duck here. Under the big moments it
  // dips with the ambience, by half as many dB (the same shape: down in 30 ms, held, then back). 1 = no duck.
  musDk: null,
  musicDuck() {
    const D = this.musDk; if (!D || !this.ready) return 1;
    const d = this.t() - D.t, hold = 0.03 + D.sec * 0.3;
    if (d < 0) return 1;
    if (d < 0.03) return 1 - (1 - D.lo) * d / 0.03;
    if (d < hold) return D.lo;
    const g = 1 - (1 - D.lo) * Math.exp(-(d - hold) / (D.sec * 0.4)); if (g > 0.995) this.musDk = null; return g;
  },
  // and while music plays the ambience's bed steps back a little (k: 0 none .. 1 the music at full)
  musicBed(k) {
    if (!this.ready || !this.ambBus) return;
    try { this.ambBus.gain.setTargetAtTime(0.8 * (1 - 0.3 * clamp(k, 0, 1)), this.t(), 0.8); } catch (e) {}
  },
  meter() {                                                       // the output's peak over the last ~46 ms (0..1+)
    if (!this.meterN) return 0; const a = new Float32Array(this.meterN.fftSize); this.meterN.getFloatTimeDomainData(a);
    let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m;
  },
  // ---------------------------------------------------------------- the old synth (the fallback, and a few that stay synthesised)
  synth(name, p = 1) {
    const v = (x) => x * (0.9 + Math.random() * 0.2);
    switch (name) {
      case 'swing':
        this.noiseBurst({ dur: 0.16, f0: v(900) * p, f1: v(2600) * p, q: 1.4, vol: 0.32, a: 0.04, verb: 0.15 });
        this.noiseBurst({ dur: 0.12, f0: 400, f1: 200, q: 0.8, type: 'lowpass', vol: 0.18, a: 0.03, verb: 0 });
        break;
      case 'swingHeavy': case 'crushGo': case 'pitFall':
        this.noiseBurst({ dur: 0.3, f0: v(500), f1: v(1800), q: 1.2, vol: 0.45, a: 0.08, verb: 0.25 });
        this.noiseBurst({ dur: 0.3, f0: 260, f1: 90, q: 0.7, type: 'lowpass', vol: 0.35, a: 0.06, verb: 0.1 });
        break;
      case 'hit': case 'burn': case 'pitThud':
        this.tone({ dur: 0.12, f0: v(160), f1: 45, type: 'sine', vol: 0.7, verb: 0.15 });
        this.noiseBurst({ dur: 0.1, f0: v(1800), f1: 500, q: 0.9, vol: 0.5, a: 0.002, verb: 0.2 });
        this.noiseBurst({ dur: 0.22, f0: v(700), f1: 180, q: 2.5, vol: 0.35, a: 0.004, verb: 0.1, rate: 0.5 });
        break;
      case 'hitHeavy': case 'impale': case 'rockfall': case 'crushSlam': case 'gateHit': case 'portSlam':
        this.tone({ dur: 0.25, f0: v(120), f1: 30, type: 'sine', vol: 0.9, verb: 0.3 });
        this.tone({ dur: 0.08, f0: 900, f1: 200, type: 'square', vol: 0.08, verb: 0 });
        this.noiseBurst({ dur: 0.18, f0: v(1400), f1: 300, q: 0.7, vol: 0.6, verb: 0.3 });
        this.noiseBurst({ dur: 0.35, f0: v(500), f1: 120, q: 3, vol: 0.4, verb: 0.2, rate: 0.4 });
        break;
      case 'gore': case 'retch': case 'spit': case 'squelch': case 'latchOn': case 'vomit':
        for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.08 + Math.random() * 0.1, f0: v(900), f1: 250, q: 4, vol: 0.3, delay: i * 0.035 + Math.random() * 0.02, verb: 0.15, rate: 0.6 });
        this.tone({ dur: 0.3, f0: 90, f1: 35, vol: 0.5, verb: 0.2 });
        break;
      case 'splat':
        this.noiseBurst({ dur: 0.06, f0: v(1200), f1: 400, q: 5, vol: 0.12, verb: 0.05, rate: 0.7 });
        break;
      case 'clang': case 'bolt': case 'spikeShing':
        this.tone({ dur: 0.3, f0: v(1250), f1: 1150, type: 'triangle', vol: 0.2, verb: 0.4 });
        this.tone({ dur: 0.25, f0: v(2450), f1: 2300, type: 'sine', vol: 0.1, verb: 0.4 });
        this.noiseBurst({ dur: 0.05, f0: 4000, f1: 2000, q: 1, vol: 0.3 });
        break;
      case 'whipCrack':
        this.noiseBurst({ dur: 0.035, f0: v(5200), f1: 2400, q: 0.7, vol: 0.55, a: 0.001, verb: 0.35 });
        this.noiseBurst({ dur: 0.08, f0: 900, f1: 300, q: 1.2, vol: 0.18, a: 0.002, delay: 0.01, verb: 0.3 });
        break;
      case 'rake':
        for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.07, f0: v(3400 - i * 300), f1: 900, q: 2.2, vol: 0.26, a: 0.004, delay: i * 0.024, verb: 0.2 });
        this.noiseBurst({ dur: 0.16, f0: 700, f1: 240, q: 0.8, type: 'lowpass', vol: 0.22, a: 0.01, verb: 0.1 });
        break;
      case 'glint':
        this.tone({ dur: 0.16, f0: v(2600), f1: 2450, type: 'triangle', vol: 0.045, verb: 0.5 });
        this.tone({ dur: 0.1, f0: 3900, f1: 3800, type: 'sine', vol: 0.025, verb: 0.5 });
        break;
      case 'gouge':
        this.noiseBurst({ dur: 0.14, f0: v(1100), f1: 260, q: 1.2, vol: 0.24, a: 0.004, verb: 0.08, rate: 0.6 });
        break;
      case 'step': case 'stepStone': case 'stepGrass': case 'stepWet': case 'drop': case 'spikeClick': case 'latch': case 'lid': case 'rock':
        this.noiseBurst({ dur: 0.05, f0: v(500), f1: 200, q: 1.5, type: 'lowpass', vol: 0.12 * p, verb: 0.08 });
        break;
      case 'mail': case 'plate':
        this.tone({ dur: 0.05, f0: 1900 + Math.random() * 400, f1: 1700, type: 'triangle', vol: 0.012, verb: 0.1 });
        break;
      case 'roll':
        this.noiseBurst({ dur: 0.28, f0: 300, f1: 900, q: 0.8, vol: 0.25, a: 0.03, verb: 0.1 });
        for (let i = 0; i < 3; i++) this.tone({ dur: 0.06, f0: 1500 + Math.random() * 900, f1: 1300, type: 'triangle', vol: 0.04, delay: i * 0.07, verb: 0.2 });
        break;
      case 'hurt':
        this.tone({ dur: 0.25, f0: 220, f1: 60, type: 'sawtooth', vol: 0.18, verb: 0.2 });
        this.noiseBurst({ dur: 0.15, f0: 1200, f1: 300, q: 1, vol: 0.4 });
        break;
      case 'growl': {
        const c = this.ctx, t = this.t();
        const o = c.createOscillator(); o.type = 'sawtooth';
        const base = v(70) * p;
        o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 0.7, t + 0.5);
        const lfo = c.createOscillator(); lfo.frequency.value = 23 + Math.random() * 10;
        const lg = c.createGain(); lg.gain.value = base * 0.3; lfo.connect(lg); lg.connect(o.frequency);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 6;
        const g = c.createGain(); this.env(g, t, 0.05, 0.22, 0.5);
        o.connect(f); f.connect(g); this.out(g, 0.4);
        o.start(t); lfo.start(t); o.stop(t + 0.6); lfo.stop(t + 0.6);
        break;
      }
      case 'shriek':
        this.tone({ dur: 0.35, f0: v(900), f1: 500, type: 'sawtooth', vol: 0.06, verb: 0.5 });
        this.noiseBurst({ dur: 0.3, f0: 2500, f1: 1200, q: 6, vol: 0.12, verb: 0.4 });
        break;
      case 'die': {
        const c = this.ctx, t = this.t(), o = c.createOscillator(); o.type = 'sawtooth';
        const b = 90 + Math.random() * 40;
        o.frequency.setValueAtTime(b * 1.6, t); o.frequency.exponentialRampToValueAtTime(b * 0.4, t + 0.6);
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 2;
        const g = c.createGain(); this.env(g, t, 0.02, 0.2, 0.6);
        o.connect(f); f.connect(g); this.out(g, 0.5); o.start(t); o.stop(t + 0.7);
        break;
      }
      case 'slam': case 'caveIn': case 'crate': case 'crumbleHit': case 'crumbleBreak':
        this.tone({ dur: 0.6, f0: 80, f1: 25, type: 'sine', vol: 1.0, verb: 0.5 });
        this.noiseBurst({ dur: 0.5, f0: 600, f1: 80, q: 0.6, type: 'lowpass', vol: 0.8, verb: 0.5 });
        break;
      case 'cast':
        this.tone({ dur: 0.5, f0: 300, f1: 900, type: 'sine', vol: 0.12, a: 0.2, verb: 0.6 });
        this.tone({ dur: 0.5, f0: 303, f1: 905, type: 'triangle', vol: 0.08, a: 0.2, verb: 0.6 });
        break;
      case 'orb':
        this.tone({ dur: 0.25, f0: 700, f1: 200, type: 'sine', vol: 0.07, verb: 0.4 });
        this.noiseBurst({ dur: 0.2, f0: 2000, f1: 600, q: 3, vol: 0.06, verb: 0.4 });
        break;
      case 'blink': case 'flameHiss':
        this.noiseBurst({ dur: 0.3, f0: 300, f1: 3000, q: 2, vol: 0.2, verb: 0.6 });
        break;
      case 'flameRoar':
        this.noiseBurst({ dur: 0.5, f0: 300, f1: 1200, q: 0.7, vol: 0.4, a: 0.05, verb: 0.3 });
        break;
      case 'pickup': case 'keys': case 'unlock':
        this.tone({ dur: 0.08, f0: 880 * p, f1: 900 * p, type: 'triangle', vol: 0.08, verb: 0.3 });
        this.tone({ dur: 0.12, f0: 1320 * p, f1: 1330 * p, type: 'triangle', vol: 0.06, delay: 0.05, verb: 0.3 });
        break;
      case 'loot':
        [523, 659, 784, 1046].forEach((f, i) => this.tone({ dur: 0.4, f0: f, f1: f, type: 'triangle', vol: 0.05, delay: i * 0.07, verb: 0.6 }));
        break;
      case 'chest': case 'chestCreak':
        this.noiseBurst({ dur: 0.3, f0: 200, f1: 600, q: 3, vol: 0.3, verb: 0.3 });
        break;
      case 'door': case 'gateOpen': case 'grind': case 'portDown':
        this.tone({ dur: 0.7, f0: 55, f1: 35, type: 'sawtooth', vol: 0.25, verb: 0.6 });
        this.noiseBurst({ dur: 0.7, f0: 400, f1: 100, q: 1, type: 'lowpass', vol: 0.5, verb: 0.5 });
        break;
      case 'clear':
        [392, 466, 587].forEach((f, i) => this.tone({ dur: 1.2, f0: f, f1: f, type: 'sine', vol: 0.07, a: 0.05, delay: i * 0.12, verb: 0.8 }));
        break;
      case 'heal':
        [440, 554, 659, 880].forEach((f, i) => this.tone({ dur: 0.5, f0: f, f1: f * 1.01, type: 'sine', vol: 0.08, delay: i * 0.06, verb: 0.7 }));
        break;
      case 'charge':
        this.tone({ dur: 0.5, f0: 120, f1: 380, type: 'sawtooth', vol: 0.06, a: 0.3, verb: 0.3 });
        break;
      case 'charged':
        this.tone({ dur: 0.25, f0: 1600, f1: 1580, type: 'triangle', vol: 0.1, verb: 0.6 });
        break;
      case 'descend':
        this.noiseBurst({ dur: 2.0, f0: 2000, f1: 100, q: 1, vol: 0.2, a: 0.3, verb: 0.8 });
        break;
      case 'bossRoar':
        this.noiseBurst({ dur: 1.5, f0: 900, f1: 200, q: 2, vol: 0.4, a: 0.1, verb: 0.8, rate: 0.3 });
        break;
      case 'death':
        this.tone({ dur: 2.5, f0: 200, f1: 30, type: 'sawtooth', vol: 0.2, a: 0.05, verb: 0.9 });
        this.tone({ dur: 2.5, f0: 300, f1: 45, type: 'sine', vol: 0.3, a: 0.05, verb: 0.9 });
        break;
      case 'ui': case 'refuse':
        this.tone({ dur: 0.06, f0: 600, f1: 620, type: 'square', vol: 0.04, verb: 0.1 });
        break;
    }
  },
  // ---------------------------------------------------------------- the dungeon's own sound
  // A bed (a recorded loop) darkened with depth, a wind that swells, a low drone that comes in deeper down, drips and far
  // rumbles placed about him at random, the crackle of the nearest torch and the roar of lit flame jets near him.
  startAmbience() {
    if (this.amb || !this.ready) return;
    try {
      const c = this.ctx, A = this.amb = { t: 0, drip: 2, rumble: 18, depth: 1 };
      const loop = (k, rate) => { const b = this.samples[k]; if (!b) return null; const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; return s; };
      A.lp = c.createBiquadFilter(); A.lp.type = 'lowpass'; A.lp.frequency.value = 5000; A.lp.Q.value = 0.5;
      A.bedG = c.createGain(); A.bedG.gain.value = 0; A.lp.connect(A.bedG); A.bedG.connect(this.ambBus);
      A.bed = loop('amb_bed', 1); if (A.bed) { A.bed.connect(A.lp); A.bed.start(); }
      A.bedG.gain.setTargetAtTime(0.4, this.t(), 1.5);
      // wind through the halls: filtered noise, its colour and level drifting
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.35;
      A.windF = c.createBiquadFilter(); A.windF.type = 'bandpass'; A.windF.frequency.value = 380; A.windF.Q.value = 1.6;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.045; const lg = c.createGain(); lg.gain.value = 160; lfo.connect(lg); lg.connect(A.windF.frequency);
      A.windG = c.createGain(); A.windG.gain.value = 0.0; const sw = c.createOscillator(); sw.frequency.value = 0.07; const swg = c.createGain(); swg.gain.value = 0.012;
      sw.connect(swg); swg.connect(A.windG.gain);
      s.connect(A.windF); A.windF.connect(A.windG); A.windG.connect(this.ambBus); s.start(); lfo.start(); sw.start();
      // the deep drone (silent on the first floors)
      A.droneG = c.createGain(); A.droneG.gain.value = 0; A.droneG.connect(this.ambBus); A.drone = [];
      [36.7, 55].forEach((f, i) => { const o = c.createOscillator(); o.type = i ? 'triangle' : 'sine'; o.frequency.value = f; const g = c.createGain(); g.gain.value = i ? 0.35 : 1; o.connect(g); g.connect(A.droneG); o.start(); A.drone.push(o); });
      // the nearest torch, and the flame jets
      const fire = (rate, lpHz) => {
        const src = loop('fire_loop', rate); if (!src) return null;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lpHz;
        const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160; f.connect(hp);
        const g = c.createGain(); g.gain.value = 0; const p = c.createStereoPanner ? c.createStereoPanner() : null;
        src.connect(f); hp.connect(g); if (p) { g.connect(p); p.connect(this.sfxBus); } else g.connect(this.sfxBus);
        const sg = c.createGain(); sg.gain.value = 0.25; g.connect(sg); sg.connect(this.verbIn);
        src.start(this.t() + Math.random()); return { g, p };
      };
      A.torch = fire(1, 7000); A.jet = fire(0.75, 3200);
    } catch (e) { this.amb = null; }
  },
  // every frame (from sfx.js): the room's reverb, the ambience, the drips, the torches
  tick(G, dt) {
    if (!this.ready || !this.amb || !G || !G.player) return;
    try {
      const A = this.amb, t = this.t(), P = G.player;
      A.t += dt; const F = typeof Gen !== 'undefined' && Gen.floor, depth = F ? F.depth : 1, R = F && Gen.roomAt ? Gen.roomAt(P.x, P.y) : null;
      // the room: its size sets the reverb (a chamber .. a hall)
      let big = 0.45;
      if (R) { const area = (R.x1 - R.x0) * (R.y1 - R.y0); big = clamp((area - 50000) / 160000, 0, 1); if (R.kind === 'boss') big = 1; }
      else if (G.arena && G.arena.w) big = clamp((G.arena.w * G.arena.h - 60000) / 300000, 0.2, 0.8);
      this.room.w += (big - this.room.w) * Math.min(1, dt * 1.5);
      this.verbSG.gain.setTargetAtTime(0.55 * (1 - this.room.w) + 0.15, t, 0.1);
      this.verbLG.gain.setTargetAtTime(0.45 * this.room.w + 0.05, t, 0.1);
      // depth darkens the bed, brings in the drone; a dark room and the boss make it heavier
      const dk = clamp((depth - 1) / 9, 0, 1), dark = R && R.theme && R.theme.dark ? 1 : 0, dead = !P.alive;
      A.lp.frequency.setTargetAtTime(dead ? 260 : 5200 * Math.pow(0.32, dk) * (dark ? 0.6 : 1), t, dead ? 1.2 : 0.5);
      if (A.bed) A.bed.playbackRate.setTargetAtTime(1 - 0.14 * dk, t, 1);
      A.droneG.gain.setTargetAtTime((depth >= 3 ? 0.012 + 0.05 * dk : 0) + dark * 0.02 + (R && R.kind === 'boss' ? 0.03 : 0), t, 1.5);
      A.drone.forEach((o, i) => o.frequency.setTargetAtTime((i ? 55 : 36.7) * (1 - 0.12 * dk), t, 2));
      A.windG.gain.setTargetAtTime(0.012 + 0.03 * this.room.w + 0.01 * dk, t, 1);
      if (G.trans) A.bedG.gain.setTargetAtTime(0.2, t, 0.2); else A.bedG.gain.setTargetAtTime(0.4, t, 0.8);
      // drips about him; rumbles far off (more often deeper)
      if ((A.drip -= dt) <= 0) {
        A.drip = rr(1.2, 5.5) * (R && R.theme && R.theme.growth ? 0.7 : 1);
        const a = rr(0, TAU), d = rr(90, 320); this.play('drip', rr(0.85, 1.2), { x: P.x + Math.cos(a) * d, y: P.y + Math.sin(a) * d * 0.7, vol: rr(0.35, 0.9) });
      }
      if ((A.rumble -= dt) <= 0) {
        A.rumble = rr(26, 60) / (1 + depth * 0.12);
        const a = rr(0, TAU); this.play('rumble', rr(0.75, 1) * (1 - 0.1 * dk), { x: P.x + Math.cos(a) * 260, y: P.y + Math.sin(a) * 180, vol: 0.5 + 0.4 * dk });
      }
      // the torch nearest him, the flame jets lit near him
      let td = 1e9, tx = 0, jet = 0, jx = 0;
      for (const h of G.hazards) {
        if (h.torches) for (const q of h.torches) if (q.lit !== false) { const d = Math.hypot(q.x - P.x, (q.y - P.y) * 1.25); if (d < td) { td = d; tx = q.x - P.x; } }
        if (h.jets) for (const j of h.jets) if (j.lvl > 0.05) { const d = Math.hypot(j.x - P.x, (j.y - P.y) * 1.25), w = j.lvl * 1 / (1 + Math.pow(d / 110, 2)); if (w > jet) { jet = w; jx = j.x - P.x; } }
      }
      const fade = G.trans ? 0 : 1;
      if (A.torch) { A.torch.g.gain.setTargetAtTime(fade * 0.5 / (1 + Math.pow(td / 60, 2)), t, 0.15); if (A.torch.p) A.torch.p.pan.setTargetAtTime(clamp(tx / 220, -0.7, 0.7), t, 0.15); }
      if (A.jet) { A.jet.g.gain.setTargetAtTime(fade * Math.min(0.4, jet * 0.6), t, 0.06); if (A.jet.p) A.jet.p.pan.setTargetAtTime(clamp(jx / 220, -0.7, 0.7), t, 0.1); }
      this.pulse(G, dt);
    } catch (e) {}
  },
  // ---------------------------------------------------------------- held sounds: a take looped while something lasts (the beam)
  // loop(key, take, vol, { x, y, rate, tau }) every frame sets it; vol 0 lets it fade, and a second of silence stops it
  loops: {},
  loop(key, take, vol, o = {}) {
    if (!this.live_() || !this.samples) return;
    try {
      const c = this.ctx, t = this.t(); let L = this.loops[key];
      if (!L) {
        const buf = this.samples[take]; if (!buf || vol <= 0.001) return;
        const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
        const g = c.createGain(); g.gain.value = 0; s.connect(g); let n = g;
        const p = c.createStereoPanner ? c.createStereoPanner() : null; if (p) { n.connect(p); n = p; }
        n.connect(this.sfxBus); const w = c.createGain(); w.gain.value = o.verb === undefined ? 0.2 : o.verb; n.connect(w); w.connect(this.verbIn);
        s.start(t, Math.random() * buf.duration * 0.9); L = this.loops[key] = { s, g, p, quiet: 0 };
      }
      let gain = vol, pan = 0; const P = this.listener();
      if (P && o.x !== undefined) { const dx = o.x - P.x, d = Math.hypot(dx, (o.y - P.y) * 1.25); gain *= d < 70 ? 1 : 1 / (1 + Math.pow((d - 70) / 190, 2)); pan = clamp(dx / 260, -1, 1) * 0.7; }
      if (o.pan !== undefined) pan = o.pan;
      L.g.gain.setTargetAtTime(gain, t, o.tau || 0.08); if (L.p) L.p.pan.setTargetAtTime(pan, t, 0.12);
      if (o.rate) L.s.playbackRate.setTargetAtTime(o.rate, t, 0.15);
      if (vol <= 0.001) { if ((L.quiet += 1 / 60) > 1.2) this.loopOff(key, 0.02); } else L.quiet = 0;
    } catch (e) {}
  },
  loopOff(key, tau = 0.06) {
    const L = this.loops[key]; if (!L) return; delete this.loops[key];
    try { const t = this.t(); L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, tau); L.s.stop(t + tau * 10 + 0.05); } catch (e) {}
  },
  // his own body: a heartbeat (and now and then a hard breath) once his health runs low, quickening as it falls
  pulse(G, dt) {
    const P = G.player; if (!P || !P.alive || !P.maxHp) { this.heartT = 0; return; }
    const f = P.hp / P.maxHp; if (f > 0.34 || G.trans) { this.heartT = 0; return; }
    const k = clamp((0.34 - f) / 0.26, 0, 1);
    if ((this.heartT = (this.heartT || 0) - dt) <= 0) { this.heartT = 0.92 - 0.38 * k; this.play('heart', 1, { vol: 0.45 + 0.55 * k }); }
    if (k > 0.55 && (this.breathT = (this.breathT || 2) - dt) <= 0) { this.breathT = rr(2.4, 3.6); this.play('breath', rr(0.95, 1.05), { vol: 0.35 + 0.3 * k }); }
  },
  setVolume(v) { Settings.volume = v; if (this.master) this.master.gain.value = v; },
};
