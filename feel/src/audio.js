// Procedural audio — every sound is synthesized (no assets).
'use strict';

const Audio2 = {
  ctx: null, master: null, sfxBus: null, musBus: null, noise: null, verb: null, ready: false,
  unlock() {
    if (this.ready) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = Settings.volume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.musBus = c.createGain(); this.musBus.gain.value = Settings.music * 0.6; this.musBus.connect(this.master);
    // noise buffer
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // simple reverb (generated impulse) — dungeon space
    this.verb = c.createConvolver();
    const il = c.sampleRate * 1.8, ib = c.createBuffer(2, il, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const id = ib.getChannelData(ch);
      for (let i = 0; i < il; i++) id[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / il, 3.2);
    }
    this.verb.buffer = ib;
    const vg = c.createGain(); vg.gain.value = 0.22;
    this.verb.connect(vg); vg.connect(this.master);
    this.ready = true;
    this.loadSamples();
    this.startAmbience();
  },
  t() { return this.ctx.currentTime; },
  out(node, verb = 0.3) {
    node.connect(this.sfxBus);
    if (verb > 0) { const g = this.ctx.createGain(); g.gain.value = verb; node.connect(g); g.connect(this.verb); }
  },
  env(g, t, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + d);
  },
  noiseBurst({ dur = 0.2, f0 = 1000, f1 = 300, q = 1, type = 'bandpass', vol = 0.5, a = 0.005, verb = 0.3, delay = 0, rate = 1 }) {
    if (!this.ready) return;
    const c = this.ctx, t = this.t() + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    s.loopStart = Math.random();
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this.env(g, t, a, vol, dur);
    s.connect(f); f.connect(g); this.out(g, verb);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + a + 0.05);
  },
  tone({ dur = 0.2, f0 = 200, f1 = 80, type = 'sine', vol = 0.4, a = 0.003, verb = 0.2, delay = 0, detune = 0 }) {
    if (!this.ready) return;
    const c = this.ctx, t = this.t() + delay;
    const o = c.createOscillator(); o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = c.createGain(); this.env(g, t, a, vol, dur);
    o.connect(g); this.out(g, verb);
    o.start(t); o.stop(t + dur + a + 0.05);
  },
  // ---------- SFX library ----------
  // Recorded sounds (sounds/*.ogg: CC0, see sounds/CREDITS.md) take over from the synth for the events they cover; where a
  // browser can't decode them, or for events with no recording (steps, gore, the roll), the synth below still plays.
  loadSamples() {
    this.samples = {}; const D = window.SOUND_DATA || {};
    for (const k in D) { try { const b = atob(D[k].split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); this.ctx.decodeAudioData(u.buffer, buf => { this.samples[k] = buf; }, () => {}); } catch (e) {} }
  },
  SMP: { swing: [['swing', 'swing2'], 0.5], swingHeavy: [['swingHeavy'], 0.6], hit: [['hit', 'hit2'], 0.7], hitHeavy: [['hitHeavy'], 0.85], clang: [['clang'], 0.45], growl: [['growl', 'growl2'], 0.5],
    bossRoar: [['bossRoar'], 0.9, 0.5], die: [['die'], 0.6], hurt: [['hurt'], 0.6], pickup: [['pickup'], 0.6], chest: [['chest'], 0.7], cast: [['cast'], 0.5, 0.4], slam: [['slam'], 0.9, 0.4], book: [['book'], 0.7], heal: [['heal'], 0.6] },
  sample(name, p) {
    const m = this.SMP[name]; if (!m || !this.samples) return false;
    const bufs = m[0].map(k => this.samples[k]).filter(Boolean); if (!bufs.length) return false;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = bufs[(Math.random() * bufs.length) | 0]; s.playbackRate.value = clamp(p, 0.5, 2) * (0.94 + Math.random() * 0.12);
    const g = c.createGain(); g.gain.value = m[1]; s.connect(g); this.out(g, m[2] === undefined ? 0.25 : m[2]); s.start();
    if (name === 'hitHeavy' || name === 'slam') this.tone({ dur: 0.22, f0: 110, f1: 32, type: 'sine', vol: 0.5, verb: 0.2 });   // weight under the recording
    return true;
  },
  play(name, p = 1) {
    if (!this.ready) return;
    if (this.sample(name, p)) return;
    const v = (x) => x * (0.9 + Math.random() * 0.2);
    switch (name) {
      case 'swing': // light whoosh
        this.noiseBurst({ dur: 0.16, f0: v(900) * p, f1: v(2600) * p, q: 1.4, vol: 0.32, a: 0.04, verb: 0.15 });
        this.noiseBurst({ dur: 0.12, f0: 400, f1: 200, q: 0.8, type: 'lowpass', vol: 0.18, a: 0.03, verb: 0 });
        break;
      case 'swingHeavy':
        this.noiseBurst({ dur: 0.3, f0: v(500), f1: v(1800), q: 1.2, vol: 0.45, a: 0.08, verb: 0.25 });
        this.noiseBurst({ dur: 0.3, f0: 260, f1: 90, q: 0.7, type: 'lowpass', vol: 0.35, a: 0.06, verb: 0.1 });
        break;
      case 'hit': // blade into flesh — wet thud + crunch
        this.tone({ dur: 0.12, f0: v(160), f1: 45, type: 'sine', vol: 0.7, verb: 0.15 });
        this.noiseBurst({ dur: 0.1, f0: v(1800), f1: 500, q: 0.9, vol: 0.5, a: 0.002, verb: 0.2 });
        this.noiseBurst({ dur: 0.22, f0: v(700), f1: 180, q: 2.5, vol: 0.35, a: 0.004, verb: 0.1, rate: 0.5 });
        break;
      case 'hitHeavy':
        this.tone({ dur: 0.25, f0: v(120), f1: 30, type: 'sine', vol: 0.9, verb: 0.3 });
        this.tone({ dur: 0.08, f0: 900, f1: 200, type: 'square', vol: 0.08, verb: 0 });
        this.noiseBurst({ dur: 0.18, f0: v(1400), f1: 300, q: 0.7, vol: 0.6, verb: 0.3 });
        this.noiseBurst({ dur: 0.35, f0: v(500), f1: 120, q: 3, vol: 0.4, verb: 0.2, rate: 0.4 });
        break;
      case 'gore': // splatter
        for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.08 + Math.random() * 0.1, f0: v(900), f1: 250, q: 4, vol: 0.3, delay: i * 0.035 + Math.random() * 0.02, verb: 0.15, rate: 0.6 });
        this.tone({ dur: 0.3, f0: 90, f1: 35, vol: 0.5, verb: 0.2 });
        break;
      case 'splat':
        this.noiseBurst({ dur: 0.06, f0: v(1200), f1: 400, q: 5, vol: 0.12, verb: 0.05, rate: 0.7 });
        break;
      case 'clang': // hit armor / blocked
        this.tone({ dur: 0.3, f0: v(1250), f1: 1150, type: 'triangle', vol: 0.2, verb: 0.4 });
        this.tone({ dur: 0.25, f0: v(2450), f1: 2300, type: 'sine', vol: 0.1, verb: 0.4 });
        this.noiseBurst({ dur: 0.05, f0: 4000, f1: 2000, q: 1, vol: 0.3 });
        break;
      case 'rake': // three talons tearing through the air, one after another
        for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.07, f0: v(3400 - i * 300), f1: 900, q: 2.2, vol: 0.26, a: 0.004, delay: i * 0.024, verb: 0.2 });
        this.noiseBurst({ dur: 0.16, f0: 700, f1: 240, q: 0.8, type: 'lowpass', vol: 0.22, a: 0.01, verb: 0.1 });
        break;
      case 'glint': // the tell: a thin ring off the raised talons
        this.tone({ dur: 0.16, f0: v(2600), f1: 2450, type: 'triangle', vol: 0.045, verb: 0.5 });
        this.tone({ dur: 0.1, f0: 3900, f1: 3800, type: 'sine', vol: 0.025, verb: 0.5 });
        break;
      case 'gouge': // talons dragged through dirt
        this.noiseBurst({ dur: 0.14, f0: v(1100), f1: 260, q: 1.2, vol: 0.24, a: 0.004, verb: 0.08, rate: 0.6 });
        break;
      case 'step':
        this.noiseBurst({ dur: 0.05, f0: v(500), f1: 200, q: 1.5, type: 'lowpass', vol: 0.12 * p, verb: 0.08 });
        this.tone({ dur: 0.05, f0: 1900 + Math.random() * 400, f1: 1700, type: 'triangle', vol: 0.012 * p, verb: 0.1 }); // armor jingle
        break;
      case 'roll':
        this.noiseBurst({ dur: 0.28, f0: 300, f1: 900, q: 0.8, vol: 0.25, a: 0.03, verb: 0.1 });
        for (let i = 0; i < 3; i++) this.tone({ dur: 0.06, f0: 1500 + Math.random() * 900, f1: 1300, type: 'triangle', vol: 0.04, delay: i * 0.07, verb: 0.2 });
        break;
      case 'hurt':
        this.tone({ dur: 0.25, f0: 220, f1: 60, type: 'sawtooth', vol: 0.18, verb: 0.2 });
        this.noiseBurst({ dur: 0.15, f0: 1200, f1: 300, q: 1, vol: 0.4 });
        this.tone({ dur: 0.35, f0: 1000, f1: 900, type: 'triangle', vol: 0.1, verb: 0.5 });
        break;
      case 'growl': {
        if (!this.ready) return;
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
        this.tone({ dur: 0.35, f0: v(1350), f1: 700, type: 'square', vol: 0.03, verb: 0.5 });
        this.noiseBurst({ dur: 0.3, f0: 2500, f1: 1200, q: 6, vol: 0.12, verb: 0.4 });
        break;
      case 'die':
        this.growlDeath();
        break;
      case 'slam':
        this.tone({ dur: 0.6, f0: 80, f1: 25, type: 'sine', vol: 1.0, verb: 0.5 });
        this.noiseBurst({ dur: 0.5, f0: 600, f1: 80, q: 0.6, type: 'lowpass', vol: 0.8, verb: 0.5 });
        this.noiseBurst({ dur: 0.25, f0: 3000, f1: 600, q: 0.5, vol: 0.2, delay: 0.02, verb: 0.3 });
        break;
      case 'cast':
        this.tone({ dur: 0.5, f0: 300, f1: 900, type: 'sine', vol: 0.12, a: 0.2, verb: 0.6 });
        this.tone({ dur: 0.5, f0: 303, f1: 905, type: 'triangle', vol: 0.08, a: 0.2, verb: 0.6 });
        break;
      case 'orb':
        this.tone({ dur: 0.25, f0: 700, f1: 200, type: 'sine', vol: 0.12, verb: 0.4 });
        this.noiseBurst({ dur: 0.2, f0: 2000, f1: 600, q: 3, vol: 0.1, verb: 0.4 });
        break;
      case 'blink':
        this.noiseBurst({ dur: 0.3, f0: 300, f1: 3000, q: 2, vol: 0.2, verb: 0.6 });
        break;
      case 'pickup':
        this.tone({ dur: 0.08, f0: 880 * p, f1: 900 * p, type: 'triangle', vol: 0.08, verb: 0.3 });
        this.tone({ dur: 0.12, f0: 1320 * p, f1: 1330 * p, type: 'triangle', vol: 0.06, delay: 0.05, verb: 0.3 });
        break;
      case 'loot':
        [523, 659, 784, 1046].forEach((f, i) => this.tone({ dur: 0.3, f0: f, f1: f, type: 'triangle', vol: 0.09, delay: i * 0.07, verb: 0.6 }));
        break;
      case 'chest':
        this.noiseBurst({ dur: 0.3, f0: 200, f1: 600, q: 3, vol: 0.3, verb: 0.3 });
        this.tone({ dur: 0.2, f0: 120, f1: 60, vol: 0.4, verb: 0.3 });
        break;
      case 'door':
        this.tone({ dur: 0.7, f0: 55, f1: 35, type: 'sawtooth', vol: 0.25, verb: 0.6 });
        this.noiseBurst({ dur: 0.7, f0: 400, f1: 100, q: 1, type: 'lowpass', vol: 0.5, verb: 0.5 });
        this.noiseBurst({ dur: 0.4, f0: 1000, f1: 300, q: 5, vol: 0.15, verb: 0.5, delay: 0.1, rate: 0.5 });
        break;
      case 'clear':
        [392, 466, 587].forEach((f, i) => this.tone({ dur: 1.2, f0: f, f1: f, type: 'sine', vol: 0.1, a: 0.05, delay: i * 0.12, verb: 0.8 }));
        break;
      case 'heal':
        [440, 554, 659, 880].forEach((f, i) => this.tone({ dur: 0.5, f0: f, f1: f * 1.01, type: 'sine', vol: 0.08, delay: i * 0.06, verb: 0.7 }));
        this.noiseBurst({ dur: 0.4, f0: 300, f1: 200, q: 2, vol: 0.2, verb: 0.2, rate: 0.4 }); // gulp-ish
        break;
      case 'charge':
        this.tone({ dur: 0.5, f0: 120, f1: 380, type: 'sawtooth', vol: 0.06, a: 0.3, verb: 0.3 });
        break;
      case 'charged':
        this.tone({ dur: 0.25, f0: 1600, f1: 1580, type: 'triangle', vol: 0.12, verb: 0.6 });
        break;
      case 'descend':
        this.tone({ dur: 2.0, f0: 220, f1: 40, type: 'sawtooth', vol: 0.15, a: 0.2, verb: 0.8 });
        this.noiseBurst({ dur: 2.0, f0: 2000, f1: 100, q: 1, vol: 0.3, a: 0.3, verb: 0.8 });
        break;
      case 'bossRoar':
        this.growl(40, 1.6, 0.6);
        this.noiseBurst({ dur: 1.5, f0: 900, f1: 200, q: 2, vol: 0.4, a: 0.1, verb: 0.8, rate: 0.3 });
        break;
      case 'death':
        this.tone({ dur: 2.5, f0: 200, f1: 30, type: 'sawtooth', vol: 0.2, a: 0.05, verb: 0.9 });
        this.tone({ dur: 2.5, f0: 300, f1: 45, type: 'sine', vol: 0.3, a: 0.05, verb: 0.9 });
        break;
      case 'ui':
        this.tone({ dur: 0.06, f0: 600, f1: 620, type: 'square', vol: 0.04, verb: 0.1 });
        break;
    }
  },
  growl(base, dur, vol) {
    const c = this.ctx, t = this.t();
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 0.6, t + dur);
    const lfo = c.createOscillator(); lfo.frequency.value = 18;
    const lg = c.createGain(); lg.gain.value = base * 0.4; lfo.connect(lg); lg.connect(o.frequency);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 5;
    const g = c.createGain(); this.env(g, t, 0.1, vol, dur);
    o.connect(f); f.connect(g); this.out(g, 0.6);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.2); lfo.stop(t + dur + 0.2);
  },
  growlDeath() {
    const c = this.ctx, t = this.t();
    const o = c.createOscillator(); o.type = 'sawtooth';
    const b = 90 + Math.random() * 40;
    o.frequency.setValueAtTime(b * 1.6, t); o.frequency.exponentialRampToValueAtTime(b * 0.4, t + 0.6);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 2;
    const g = c.createGain(); this.env(g, t, 0.02, 0.2, 0.6);
    o.connect(f); f.connect(g); this.out(g, 0.5);
    o.start(t); o.stop(t + 0.7);
  },
  // ---------- ambience: low drone + wind ----------
  startAmbience() {
    const c = this.ctx;
    const drone = c.createGain(); drone.gain.value = 0.0; drone.connect(this.musBus);
    drone.gain.linearRampToValueAtTime(0.5, c.currentTime + 4);
    [36.7, 55, 73.4, 82.4].forEach((f, i) => {
      const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = [0.35, 0.18, 0.1, 0.05][i];
      const lfo = c.createOscillator(); lfo.frequency.value = 0.05 + i * 0.03;
      const lg = c.createGain(); lg.gain.value = g.gain.value * 0.6; lfo.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(drone); o.start(); lfo.start();
    });
    // wind
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.5;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 3;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.08;
    const lg = c.createGain(); lg.gain.value = 250; lfo.connect(lg); lg.connect(f.frequency);
    const g = c.createGain(); g.gain.value = 0.12;
    s.connect(f); f.connect(g); g.connect(drone); s.start(); lfo.start();
    this.drone = drone;
  },
  setVolume(v) { Settings.volume = v; if (this.master) this.master.gain.value = v; },
};
