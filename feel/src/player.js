// FEEL — the knight, played on the sprite pack's sheets (idle / walk / run / roll / attack in 8 directions).
// The sheet's own timings drive everything: the strike frame is where damage lands, the roll's
// tumble frames are the i-frames, contact frames place footprints. Weapon slashes are baked into
// the frames, so nothing is drawn over them.
'use strict';

// Per-weapon combat data. ms: frame durations of the 6 attack frames for that hit (the sheet's own
// timing is the first entry; later hits shave the wind-up since the weapon is already moving).
// chain: frame index from which a buffered attack starts the next hit; rollCancel / walkOut likewise.
const WEAPONS = {
  sword: {
    hit: 'arc', reach: 34, half: 1.3, chain: 3, rollCancel: 3, walkOut: 5, charge: 0, death: 'sweep',
    combo: [
      { ms: [100, 45, 55, 80, 105, 130], dmg: 12, kb: 90, lunge: 150, shake: 0.18, kick: 2 },
      { ms: [55, 40, 50, 80, 105, 130], dmg: 12, kb: 90, lunge: 150, shake: 0.18, kick: 2 },
      { ms: [125, 50, 60, 100, 140, 175], dmg: 24, kb: 330, lunge: 200, stop: 3, shake: 0.38, kick: 3.5, finisher: true },
    ],
    heavy: { ms: [110, 40, 50, 85, 115, 150], dmg: 30, kb: 390, lunge: 250, stop: 4, shake: 0.55, kick: 4.5, heavy: true },
  },
  flail: {
    hit: 'slam', reach: 22, radius: 20, chain: 5, rollCancel: 4, walkOut: 5, charge: 2, death: 'crush',
    combo: [
      { ms: [140, 70, 70, 70, 60, 160], dmg: 22, kb: 270, lunge: 110, stop: 2, shake: 0.36, kick: 3, finisher: true },
      { ms: [100, 55, 60, 65, 60, 170], dmg: 26, kb: 300, lunge: 110, stop: 3, shake: 0.42, kick: 3.5, finisher: true },
    ],
    heavy: { ms: [120, 60, 60, 60, 60, 180], dmg: 40, kb: 420, lunge: 90, stop: 5, shake: 0.6, kick: 5, heavy: true, quake: 44 },
  },
  halberd: {
    hit: 'chop', reach: 40, width: 12, chain: 4, rollCancel: 4, walkOut: 5, charge: 1, death: 'chop',
    combo: [
      { ms: [160, 90, 50, 80, 110, 150], dmg: 20, kb: 230, lunge: 110, stop: 2, shake: 0.3, kick: 3 },
      { ms: [110, 80, 50, 80, 110, 150], dmg: 28, kb: 320, lunge: 140, stop: 3, shake: 0.42, kick: 4, finisher: true },
    ],
    heavy: { ms: [140, 70, 45, 90, 120, 160], dmg: 42, kb: 420, lunge: 170, stop: 5, shake: 0.6, kick: 5, heavy: true, quake: 36 },
  },
  spear: {
    hit: 'throw', chain: 5, rollCancel: 3, walkOut: 4, charge: 1, death: 'impale',
    combo: [{ ms: [150, 60, 60, 90, 110, 140], dmg: 30, kb: 330, stop: 5, shake: 0.42, kick: 4 }],
    heavy: { ms: [120, 50, 55, 90, 110, 140], dmg: 46, kb: 460, stop: 6, shake: 0.6, kick: 5, heavy: true, pierce: 3, speed: 1.4 },
  },
};
const WEAPON_ORDER = ['sword', 'flail', 'halberd', 'spear'];
// what he carries is named by kind ('javelin' for the javelins); what he holds by its sheet ('spear')
const wKind = w => w === 'spear' ? 'javelin' : w, wSheet = k => k === 'javelin' ? 'spear' : k;
// (which key asked for a weapon: in a run 1 and 2 are his two hands and Q swaps them; in the lab 1-4 still name a weapon.
// This listener is added before the one in core.js, so the key is known when Input.weapon is read)
if (typeof addEventListener !== 'undefined') addEventListener('keydown', e => { if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ'].includes(e.code)) Input._wkey = e.code; });

class Knight {
  constructor(x, y, weapon = 'sword') {
    this.x = x; this.y = y; this.z = 0; this.vx = 0; this.vy = 0; this.r = 6;
    this.hp = 100; this.maxHp = 100; this.alive = true; this.h = 34;
    this.state = 'move'; this.t = 0; this.animT = 0; this.dist = 0;
    this.face = Math.PI / 2; this.aim = Math.PI / 2; this.moveDir = Math.PI / 2; this.row = 0;
    this.iframes = 0; this.flash = 0; this.rollCd = 0; this.bloodFeet = 0; this.slow = 0;
    this.combo = 0; this.hitSet = new Set(); this.cur = null; this.charge = 0; this.charged = false;
    this.anim = 'idle'; this.col = 0; this.atkIdx = 0;
    // javelins: he carries three. A throw uses one; the ones lying about or stuck in the ground can be picked up again.
    // (endless: tests that throw many in a row)
    this.spears = 3; this.maxSpears = 3; this.endless = false; this.emptyT = 0; this.pipT = 0;
    // what he has: in the lab and the tests, everything; in a run he sets out with the sword alone and finds the rest
    // (the floor change carries `has` and the javelins over)
    // TWO WEAPONS. He carries at most two (`carry`, kinds: 'sword' | 'flail' | 'halberd' | 'javelin'), one in his hand. In the
    // lab and the tests every weapon is his to call up (`allArms`): carry is then the one in hand and the one held before it.
    this.allArms = !Knight.inRun();
    if (!this.allArms) { this.spears = 0; this.maxSpears = 0; if (weapon !== 'sword') weapon = 'sword'; this.carry = ['sword']; }
    else this.carry = [wKind(weapon), weapon === 'sword' ? 'flail' : 'sword'];
    // STAMINA. Rolls and blows cost it; it comes back after a short pause. At nothing he is winded for a moment.
    this.maxSt = 100; this.st = 100; this.stPause = 0; this.windT = 0; this.stFlash = 0; this.stGhost = 100; this.stGhostT = 0; this.puffT = 0; this.tiredSwing = false;
    this.refuseT = 0; this.headShake = 0; this.tiredT = 0; this.swapT = 0; this.noHandT = 0;
    this.crackK = 0;
    this.armour = 'plate';                  // 'plate' | 'mail' | 'brig' | 'leather' (see wear): which sheets he is drawn from, his health, his legs
    this.setWeapon(weapon);
  }
  // the sheets for what he wears: Pack.knight (plate), Pack.knightMail, Pack.knightBrig, Pack.knightLeather (the same layout, the same poses)
  kit() { const a = this.armour, K = a && a !== 'plate' ? Pack['knight' + a[0].toUpperCase() + a.slice(1)] : null; return K || Pack.knight; }
  arm() { return Knight.ARMOUR[this.armour] || Knight.ARMOUR.plate; }
  // ---- the two weapons
  // what he has, by kind (read by loot and the HUD). Setting it (a test, or the stair carrying it over) sets what he carries.
  get has() {
    const c = this.carry || [], all = !!this.allArms;
    return { sword: all || c.includes('sword'), flail: all || c.includes('flail'), halberd: all || c.includes('halberd'), javelin: all || c.includes('javelin'), _carry: c.slice(), _all: all, _held: this.weapon };
  }
  set has(v) {
    if (!v) return;
    if (v._carry) { this.allArms = !!v._all; this.carry = v._carry.slice(0, 2); }
    else { this.allArms = false; this.carry = ['sword', 'flail', 'halberd', 'javelin'].filter(k => v[k]).slice(0, 2); if (!this.carry.length) this.carry = ['sword']; }
    if (!this.allArms && !this.carry.includes('javelin')) this.maxSpears = 0;
    const held = v._held && this.carry.includes(wKind(v._held)) ? v._held : this.carry.includes(wKind(this.weapon || 'sword')) ? this.weapon : wSheet(this.carry[0]);
    if (this.W && held !== this.weapon) this.setWeapon(held);
  }
  // the carried weapon not in his hand (a kind), or null
  offhand() { const h = wKind(this.weapon); return (this.carry || []).find(k => k !== h) || null; }
  // FX and sound for a refused weapon key (nothing in that hand)
  // ---- stamina
  // pay n for an action. False: too tired (winded, or nothing left), and the action is refused with a tell (quiet: no tell,
  // the caller decides what a tired attempt does). An action that takes more than is left still goes, and leaves him winded.
  spend(n, quiet) {
    if (this.tireless()) return true;
    if (this.windT > 0 || this.st <= 0.5) { if (!quiet) this.tooTired(); return false; }
    if (this.stGhost <= this.st + 0.5) { this.stGhost = this.st; this.stGhostT = 0.45; }       // (the ghost marks where a run of spending began)
    this.st -= n * (this.arm().stam || 1); this.stPause = 0.6;
    if (this.st <= 0) { this.st = 0; this.winded(); }
    return true;
  }
  // tests run as they always have (no stamina) unless they ask for it (Game.stamina = true)
  tireless() { return !!(typeof Game !== 'undefined' && Game.manual && !Game.stamina); }
  winded() {
    this.windT = 1.15; this.stFlash = 0.6; this.puffT = 0;
    Knight.snd('winded', 1, () => { Audio2.noiseBurst({ dur: 0.34, f0: 900, f1: 420, q: 1.1, vol: 0.18, a: 0.06, verb: 0.15 }); Audio2.noiseBurst({ dur: 0.3, f0: 700, f1: 380, q: 1.1, vol: 0.13, a: 0.08, verb: 0.15, delay: 0.42 }); });
    if (!Knight.seenWinded && typeof UI !== 'undefined' && UI.toast && !this.tireless()) { Knight.seenWinded = true; UI.toast(null, 'WINDED', 'STAMINA SPENT: NO ROLLING TILL HE CATCHES HIS BREATH', true); }
  }
  // the tell for a refused action: the bar flashes, he shakes his head, a short grunt
  tooTired() {
    if (this.refuseT > 0) { this.stFlash = Math.max(this.stFlash, 0.35); return; }
    this.refuseT = 0.3; this.stFlash = 0.5; this.headShake = 0.28;
    Knight.snd('tired', 1, () => { Audio2.tone({ dur: 0.1, f0: 150, f1: 95, type: 'sawtooth', vol: 0.05, verb: 0.05 }); Audio2.noiseBurst({ dur: 0.16, f0: 520, f1: 260, q: 1.4, vol: 0.16, a: 0.01, verb: 0.08 }); });
    FX.puff(this.x + Math.cos(this.face) * 4, this.y - 26, 2, 10, -Math.PI / 2, '#8a8494');
  }
  // what a blow costs: by weapon (heavier weapons more), a heavy or a charged throw about twice
  stCost(heavy) { const c = Knight.ST_COST[this.weapon] || 8; return heavy ? c * 2 : c; }
  stUpdate(dt) {
    this.windT -= dt; this.stFlash -= dt; this.refuseT -= dt; this.headShake -= dt; this.stGhostT -= dt;
    if (this.stGhostT <= 0) this.stGhost = Math.max(this.st, this.stGhost - 70 * dt);
    if ((this.stPause -= dt) > 0) return;
    let rate = 32 * (typeof Items !== 'undefined' && Items.hasteT > 0 ? 2 : 1);
    if (this.state === 'heavy' && this.phase === 'charge') rate *= 0.35;          // holding a charge: slow to come back
    if (this.bookOut) rate *= 0.5;
    if (this.state === 'guard' || this.state === 'parry') rate *= 0.35;           // behind the guard it comes back slowly
    if (this.windT > 0) rate *= 0.8;
    this.st = Math.min(this.maxSt, this.st + rate * dt);
    if (this.windT > 0) {                                                         // winded: breath puffing from his helm
      if ((this.puffT -= dt) <= 0) { this.puffT = 0.42; const a = this.face; FX.dust.push({ x: this.x + Math.cos(a) * 5, y: this.y + Math.sin(a) * 2, z: 27, vx: Math.cos(a) * 16, vy: Math.sin(a) * 8, vz: 6, r: 1.6, life: 0.55, max: 0.55, col: '#b8b4c4' }); }
    }
  }
  // the haste draught: how much quicker he is (1 normally)
  quick() { return typeof Items !== 'undefined' && Items.hasteT > 0 ? Items.HASTE : 1; }
  // put on 'plate', 'mail', 'brig' or 'leather': the sheets change at once, his health is scaled to the new maximum (keep: carried over a floor as it was)
  wear(kind, keep) {
    if (!Knight.ARMOUR[kind]) return false;
    const was = this.maxHp, k = this.hp / Math.max(1, was);
    this.armour = kind; this.maxHp = Knight.ARMOUR[kind].maxHp;
    if (!keep) this.hp = this.alive ? Math.max(1, Math.min(this.maxHp, Math.round(k * this.maxHp * 10) / 10)) : this.hp;
    this.setWeapon(this.weapon);
    return true;
  }
  runSpeed() { return TUNE.runSpeed * this.arm().run * this.quick() * (this.tiredT > 0 ? 0.82 : 1); }
  static inRun() { return typeof Game !== 'undefined' && !!Game.run && !Game.lab && !Game.manual; }
  // does he have this weapon (to hand)? (the javelin's key is 'spear')
  owns(w) { return !!this.allArms || (this.carry || []).includes(wKind(w)); }
  // would a weapon found go in a free hand (or be taken in place of the one in his hand)?
  handsFull() { return !this.allArms && (this.carry || []).length >= 2; }
  // a weapon found: 'sword' | 'flail' | 'halberd' | 'javelin' (n: how many javelins in the bundle, three if not said). With a
  // hand free it is carried; with both full it is taken in place of the one in his hand, and that one is dropped at his feet
  // (src/loot.js lays it there, to be taken back). One he carries already: a javelin bundle fills his javelins; else nothing.
  // Returns false if it can't be taken, else the kind dropped (or true).
  give(kind, n) {
    const k = wKind(kind); if (!['sword', 'flail', 'halberd', 'javelin'].includes(k)) return false;
    const fill = () => { this.maxSpears = Math.max(this.maxSpears || 0, 3); this.spears = Math.min(this.maxSpears, Math.max(this.spears, n === undefined ? this.maxSpears : this.spears + n)); this.pipT = 0.9; this.emptyT = 0; };
    if (this.owns(k)) { if (k === 'javelin') { fill(); return true; } return false; }
    let dropped = null, dn = 0;
    if (this.carry.length < 2) this.carry.push(k);
    else {
      const i = Math.max(0, this.carry.indexOf(wKind(this.weapon))); dropped = this.carry[i]; this.carry[i] = k;
      if (dropped === 'javelin') { dn = this.spears; this.spears = 0; this.maxSpears = 0; }
    }
    if (k === 'javelin') { this.maxSpears = 3; this.spears = Math.min(3, n === undefined ? 3 : n); this.pipT = 0.9; this.emptyT = 0; }
    if (dropped || !this.bookOut) Input.weapon = wSheet(k), Input._wkey = null;                  // he takes it up (as soon as a swing or a roll ends)
    if (dropped && typeof Loot !== 'undefined' && Loot.dropWeapon) Loot.dropWeapon(dropped, dn);
    return dropped || true;
  }
  setWeapon(w) {
    this.weapon = w; this.W = WEAPONS[w]; this.S = this.kit()[w] || Pack.knight[w];
    // an Anim for every hit: the sheet's attack strip with that hit's timing
    const base = this.S.json.animations.attack;
    for (const A of [...this.W.combo, this.W.heavy]) A.anim = new Anim(Object.assign({}, base, { ms: A.ms }));
    this.strikeIdx = this.S.strike.frame;
  }

  // ---------------------------------------------------------------- update
  update(dt, G) {
    // the haste draught quickens his blows and his rising from a roll; winded, his blows come slower
    const q = this.quick(), swinging = this.state === 'attack' || this.state === 'heavy';
    const tk = swinging ? (this.tiredSwing ? 0.72 : 1) * q : this.state === 'roll' && this.t > TUNE.rollTime ? q : 1;
    if (this.vS && !(typeof Verbs !== 'undefined' && Verbs.STATES.has(this.state))) this.vS = null;      // (out of a verb: his own sheets again)
    this.t += dt * tk; this.animT += dt; this.iframes -= dt; this.flash -= dt; this.rollCd -= dt * q; this.slow -= dt;
    this.emptyT -= dt; this.pipT -= dt; this.swapT -= dt; this.noHandT -= dt; this.tiredT -= dt;
    this.stUpdate(dt);
    // the strength draught's cracks: they open over the first seconds and close as it wears off
    const st = typeof Items !== 'undefined' ? Items.strT || 0 : 0, want = st > 0 ? clamp((Items.STR_TIME - st) / 2.6, 0, 1) * clamp(st / 1.6, 0, 1) : 0;
    this.crackK = approach(this.crackK || 0, want, dt * (want > this.crackK ? 0.6 : 0.9));
    // the lab: H changes his armour, plate, mail, brigandine, leather and round (the old one isn't left lying: this is for trying them)
    if (Input.pressed.has('KeyH') && Game.lab && !Game.manual && this.alive) {
      const kinds = ['plate', 'mail', 'brig', 'leather'].filter(k => Knight.ARMOUR[k]), nx = kinds[(kinds.indexOf(this.armour) + 1) % kinds.length];
      this.wear(nx); this.armourSeen = true; FX.puff(this.x, this.y, 5, 22, null, '#6a6470'); Audio2.play('clang', 0.4);
      if (typeof UI !== 'undefined' && UI.toast && typeof LootInfo !== 'undefined' && LootInfo[this.armour]) UI.toast(this.armour, LootInfo[this.armour].name, LootInfo[this.armour].hint);
    }
    const mv = Input.move(), moving = Math.hypot(mv.x, mv.y) > 0.15;
    if (moving) this.moveDir = Math.atan2(mv.y, mv.x);
    const aw = Input.aimWorld();
    if (aw) this.aim = aw.dir !== undefined ? aw.dir : Math.atan2(aw.y - (this.y - 14), aw.x - this.x);
    else if (moving) this.aim = this.moveDir;
    this.askWeapon();
    if (Input.weapon) {                     // a switch asked for mid-swing or mid-roll waits for it to finish (it used to be dropped)
      if (Input.weapon === this.weapon) Input.weapon = null;
      else if (this.state === 'move' || this.state === 'hurt') {
        if (this.allArms && !this.carry.includes(wKind(Input.weapon))) { const i = this.carry.indexOf(wKind(this.weapon)); this.carry[i < 0 ? 0 : 1 - i] = wKind(Input.weapon); }   // (the lab: carry = this one and the one before)
        this.setWeapon(Input.weapon); FX.puff(this.x, this.y, 3, 14); Audio2.play('pickup'); Input.weapon = null; this.swapT = 0.25;
      }
    }
    switch (this.state) {
      case 'move': this.updateMove(dt, mv, moving, G); break;
      case 'roll': this.updateRoll(dt, mv, G); break;
      case 'attack': this.updateAttack(dt, mv, G); break;
      case 'heavy': this.updateHeavy(dt, mv, G); break;
      case 'hurt':
        this.fric(dt, 0.004);
        if (this.t > 0.22) this.state = 'move';
        else if (this.t > 0.1 && Input.buffered('roll')) this.startRoll(mv, G);
        break;
      default: if (typeof Verbs !== 'undefined' && Verbs.STATES.has(this.state)) Verbs.tick(this, dt, mv, G); break;     // guard, parry, broken, kick, riposte (src/verbs.js)
    }
    const col = G.arena.move(this, this.vx * dt, this.vy * dt, this.r);
    if (this.state === 'roll' && (col.hitX || col.hitY)) { this.vx *= col.hitX ? -0.2 : 1; this.vy *= col.hitY ? -0.2 : 1; }
    Blood.kick(this.x, this.y, this.r + 2, this.vx, this.vy);
    this.pickFrame(dt, moving);
  }
  fric(dt, k) { const f = Math.pow(k, dt); this.vx *= f; this.vy *= f; }
  // a weapon key: read which key it was (Input._wkey) against what he carries. In a run 1 and 2 are his two hands and Q swaps
  // them; a weapon he doesn't carry can't be had. In the lab 1-4 call up any weapon (it takes the other hand's place).
  askWeapon() {
    const code = Input._wkey; Input._wkey = null;
    if (!Input.weapon && !code) return;
    const carry = this.carry, off = this.offhand();
    if (code === 'KeyQ') { Input.weapon = off ? wSheet(off) : null; if (!off) this.noHand(); return; }
    if (!this.allArms) {
      if (code === 'Digit1' || code === 'Digit2') { const k = carry[code === 'Digit1' ? 0 : 1]; Input.weapon = k ? wSheet(k) : null; if (!k) this.noHand(); return; }
      if (code === 'Digit3' || code === 'Digit4') { Input.weapon = null; return; }
      if (Input.weapon && !this.owns(Input.weapon)) Input.weapon = off ? wSheet(off) : null;      // (a request with no key: the touch button, a script) the other hand
    }
  }
  // a weapon key with nothing in that hand: a dry tap and the medallion shakes
  noHand() { this.noHandT = 0.3; Audio2.play('refuse'); }

  // which frame of the sheet to show, and the events tied to frames (footsteps)
  pickFrame(dt, moving) {
    const A = this.S.anim, sp = Math.hypot(this.vx, this.vy);
    let col, anim;
    if (this.vS && this.vAnim) { anim = this.vAnim; col = this.vCol; }                      // a verb: its frame on the verbs sheet (Verbs.tick)
    else if (this.state === 'roll') { anim = 'roll'; col = this.sliding ? A.roll.from + 5 : A.roll.col(this.t * TUNE.rollAnim); }   // (sliding: held low on the landing frame)
    else if (this.state === 'attack' || this.state === 'heavy') { anim = 'attack'; col = this.atkCol; }
    else if (this.state === 'hurt') { anim = 'idle'; col = A.idle.from; }
    else {
      if (moving) this.face = this.moveDir;
      if (sp < 10) { anim = 'idle'; col = A.idle.col(this.animT); this.dist = 0; }
      else {
        // walk / run cycles advance with distance travelled, so the feet don't slide
        this.dist += sp * dt;
        const run = sp > TUNE.runSpeed * 0.62, a = run ? A.run : A.walk;
        const cycle = run ? TUNE.runSpeed * a.total : TUNE.runSpeed * 0.5 * a.total;
        const i = Math.floor((this.dist / cycle % 1) * a.n);
        anim = run ? 'run' : 'walk'; col = a.from + i;
        if ((i === 0 || i === a.n / 2) && col !== this.col) this.footstep(i === 0 ? 1 : -1, sp);
      }
    }
    this.anim = anim; this.col = col;
    this.row = rowOf(this.face);
  }
  footstep(side, sp) {
    const a = this.face, fx = this.x - Math.sin(a) * side * 3, fy = this.y + Math.cos(a) * side * 1.5;
    Blood.footstep(this, Math.round(fx), Math.round(fy), a);
    Audio2.play('step', this.bloodFeet > 0.1 ? 0.7 : 1);
    if (this.bloodFeet > 0.1) Audio2.play('splat');
  }

  updateMove(dt, mv, moving, G) {
    this.bonus = null; this.wide = false;
    if (this.bookOut) { Input.consume('attack'); Input.consume('heavy'); }     // with the book out, attack fires the beam; no swings
    const S = this.runSpeed() * (this.slow > 0 ? 0.6 : 1), tx = mv.x * S, ty = mv.y * S;
    const dot = this.vx * tx + this.vy * ty, sp = Math.hypot(this.vx, this.vy);
    let acc = moving ? S / TUNE.accelTime : S / TUNE.decelTime;
    if (moving && dot < 0) {                       // reversing: skid + turn boost
      acc *= TUNE.turnBoost;
      if (sp > S * 0.6 && !(this.skid > 0)) { this.skid = 0.12; FX.puff(this.x, this.y, 5, 35, Math.atan2(this.vy, this.vx)); Audio2.play('step', 1.4); }
    }
    if (this.skid > 0) this.skid -= dt;
    const dx = tx - this.vx, dy = ty - this.vy, dl = Math.hypot(dx, dy);
    if (dl > 0) { const st = Math.min(dl, acc * dt); this.vx += dx / dl * st; this.vy += dy / dl * st; }
    if (Input.buffered('roll') && this.rollCd <= 0) return this.startRoll(mv, G);
    if (typeof Verbs !== 'undefined' && Verbs.fromMove(this, mv, G)) return;            // the guard, the kick (src/verbs.js)
    if (Input.consume('attack')) return this.startAttack(0, G);
    if (Input.consume('heavy')) return this.startHeavy(G);
  }

  // ---------------------------------------------------------------- roll (the sheet's dive / tumble / landing)
  startRoll(mv, G) {
    Input.consume('roll');
    if (!this.spend(Knight.ST_ROLL)) return;                                   // too tired: no roll (the bar flashes, he shakes his head)
    const has = Math.hypot(mv.x, mv.y) > 0.2;
    this.rollDir = has ? Math.atan2(mv.y, mv.x) : this.face;
    this.state = 'roll'; this.t = 0; this.rollPrev = 0; this.face = this.rollDir; this.landed = false;
    Audio2.play('roll');
  }
  // how much wet blood is under his feet (0 dry .. about 8 a pool)
  slick() {
    const F = Blood.floor, x0 = Math.round(this.x), y0 = Math.round(this.y); let s = 0;
    for (let dy = -2; dy <= 2; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= F.w || y >= F.h) continue;
      const i = y * F.w + x; s += Math.min(1, F.amt[i] * 2) * F.wetAt(i, Blood.time);
    }
    return s;
  }
  // THE BLOOD SLIDE. Spilled blood is slick: a roll that comes down in wet blood turns into a slide. He keeps his speed (and
  // gains a little) for as long as there's blood under him, steers in a slow arc, throws a red wake off both sides, bowls
  // over any demon in the way, and can cut out of it with an attack that carries the speed. On dry floor he scrubs to a stop.
  updateSlide(dt, mv, G) {
    this.slideT += dt; const on = this.slick() > 0.5;
    this.slideV = on ? Math.min(TUNE.slideMax, this.slideV + 150 * dt) : this.slideV * Math.pow(0.012, dt);
    if (Math.hypot(mv.x, mv.y) > 0.2) this.rollDir += clamp(angDiff(this.rollDir, Math.atan2(mv.y, mv.x)), -2.4 * dt, 2.4 * dt);
    this.face = this.rollDir; this.vx = Math.cos(this.rollDir) * this.slideV; this.vy = Math.sin(this.rollDir) * this.slideV;
    this.invuln = this.slideT < 0.3;
    if (Math.floor(this.slideT / 0.035) !== Math.floor((this.slideT - dt) / 0.035)) {
      const x = this.x, y = this.y, col = this.col, row = this.row, S = this.sheetNow(), side = this.rollDir + Math.PI / 2;
      FX.ghost(ctx => S.draw(ctx, col, row, x, y, { tint: '#5a0c14' }), 0.2);
      if (on) for (const sgn of [1, -1]) Blood.spray(this.x, this.y, 2, this.rollDir + Math.PI + sgn * 0.7, 0.35, 3, 120, { vzMin: 30, vzMax: 90 });
      else FX.puff(this.x, this.y, 2, 30, this.rollDir + Math.PI, '#6a5c56');
      Blood.floor.deposit(Math.round(this.x - Math.cos(this.rollDir) * 4), Math.round(this.y - Math.sin(this.rollDir) * 3), 0.2, Blood.time);
    }
    for (const e of G.enemies) {            // bowled over: thrown aside and up, a little hurt, once each a slide
      if (e.dead || e.untargetable || this.slideHit.has(e) || Math.hypot(e.x - this.x, (e.y - this.y) * 1.2) > e.r + this.r + 5) continue;
      this.slideHit.add(e);
      const away = Math.atan2(e.y - this.y, e.x - this.x), A = { dmg: 10, kb: 320, heavy: true, stop: 2, shake: 0.3, kick: 2, death: 'sweep', weapon: 'slide', z: 8 };
      G.hitEnemy(this, e, A, this.rollDir, away + angDiff(away, this.rollDir) * 0.5);
      if (!e.dead && e.mass < 50) e.vz = Math.max(e.vz || 0, 120);
      this.slideV *= e.mass >= 50 ? 0.3 : 0.88;
    }
    if (typeof Props !== 'undefined' && Props.hitBy(G, (x, y, r) => Math.hypot(x - this.x - Math.cos(this.rollDir) * 4, (y - this.y - Math.sin(this.rollDir) * 3) * 1.2) < r + this.r + 4, this.rollDir)) this.slideV *= 0.7;
    const ahead = G.arena.blocked(this.x + Math.cos(this.rollDir) * (this.r + 3), this.y + Math.sin(this.rollDir) * (this.r + 3) * 0.8, 3);
    if (Input.consume('attack')) { this.sliding = false; this.endRoll(); this.startAttack(0, G); this.bonus = { dmg: 1.5, kb: 1.6 }; this.vx = Math.cos(this.rollDir) * 150; this.vy = Math.sin(this.rollDir) * 150; return; }   // COMBO: slide, attack
    if (Input.consume('heavy')) { this.sliding = false; this.endRoll(); return this.startHeavy(G); }
    if (this.slideV < 62 || this.slideT > 2.2 || (ahead && this.slideT > 0.1)) {
      this.sliding = false; this.endRoll(); FX.puff(this.x, this.y, 4, 26, this.rollDir);
      this.vx = Math.cos(this.rollDir) * Math.min(this.slideV, TUNE.runSpeed) * 0.7; this.vy = Math.sin(this.rollDir) * Math.min(this.slideV, TUNE.runSpeed) * 0.7;
    }
  }
  updateRoll(dt, mv, G) {
    if (this.sliding) return this.updateSlide(dt, mv, G);
    const T = TUNE.rollTime, k = Math.min(1, this.t / T), has = Math.hypot(mv.x, mv.y) > 0.3;
    if (k > 0.55 && this.slick() > 1.4) {     // down in wet blood: the roll becomes a slide
      this.sliding = true; this.slideT = 0; this.slideV = Math.max(TUNE.rollDist / T * 0.9, 175); this.slideHit = new Set(); Audio2.play('splat', 0.6); Audio2.play('roll', 0.7);
      Blood.spray(this.x, this.y, 2, this.rollDir, 0.6, 10, 160, { vzMin: 40, vzMax: 110 });
      return this.updateSlide(dt, mv, G);
    }
    if (k < 1 && Math.hypot(mv.x, mv.y) > 0.2) { this.rollDir += clamp(angDiff(this.rollDir, Math.atan2(mv.y, mv.x)), -TUNE.rollSteer * dt, TUNE.rollSteer * dt); this.face = this.rollDir; }
    const pos = TUNE.rollDist * easeOutQuad(k), d = (pos - this.rollPrev) / dt; this.rollPrev = pos;
    this.vx = Math.cos(this.rollDir) * d; this.vy = Math.sin(this.rollDir) * d;
    this.invuln = this.t >= TUNE.rollIFrom && this.t <= TUNE.rollITo;
    if (k < 0.9 && Math.floor(this.t / 0.04) !== Math.floor((this.t - dt) / 0.04)) {
      const x = this.x, y = this.y, col = this.col, row = this.row, S = this.sheetNow();
      FX.ghost(ctx => S.draw(ctx, col, row, x, y, { tint: '#4a1a22' }), 0.15);
    }
    if (k < 1) { if (k > 0.75 && Input.consume('attack')) { this.endRoll(); this.startAttack(0, G); return this.thrust(); } return; }
    // landing / rising frames: cancellable into anything
    const rec = this.t - T;
    if (!this.landed) { this.landed = true; FX.puff(this.x, this.y, 2, 14); }
    if (rec > 0.02) {
      if (Input.consume('attack')) { this.endRoll(); this.startAttack(0, G); return this.thrust(); }
      if (Input.consume('heavy')) { this.endRoll(); return this.startHeavy(G); }
    }
    if (rec > TUNE.rollRecover * this.arm().recover || (rec > 0.04 * this.arm().recover && has)) {
      this.endRoll();
      if (has) { this.vx = Math.cos(this.rollDir) * TUNE.runSpeed * 0.6; this.vy = Math.sin(this.rollDir) * TUNE.runSpeed * 0.6; }
    }
  }
  // COMBO: roll, attack = a lunging thrust: he comes out of the roll driving forward, and the blow lands half again as hard
  thrust() {
    if (this.state !== 'attack') return;                       // (no javelin left to throw: nothing started)
    const tg = this.W.hit === 'throw' ? null : this.pickTarget(Game, this.atk), d = tg ? Math.hypot(tg.x - this.x, tg.y - this.y) : 999, v = clamp((d - 24) * 6, 20, 190);   // (never through the mark)
    this.bonus = { dmg: 1.6, kb: 1.6 }; this.vx = Math.cos(this.atk) * v; this.vy = Math.sin(this.atk) * v;
    FX.ring(this.x, this.y - 10, 2, 16, 0.18, '#eef4f8'); FX.puff(this.x, this.y, 3, 40, this.atk + Math.PI);
  }
  endRoll() { this.state = 'move'; this.invuln = false; this.rollCd = TUNE.rollCooldown * this.arm().recover; this.landed = false; this.sliding = false; }

  // ---------------------------------------------------------------- attacks
  pickTarget(G, dir) {
    // soft aim-assist for the hand weapons: bend the swing toward the best enemy inside a cone (the javelin has none)
    let best = null, bs = 1e9; const reach = (this.W.reach || 60) + TUNE.magnetRange;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable) continue;
      const dx = e.x - this.x, dy = e.y - this.y, d = Math.hypot(dx, dy) - e.r;
      if (d > reach) continue;
      const da = Math.abs(angDiff(dir, Math.atan2(dy, dx)));
      if (da > TUNE.magnetAngle) continue;
      const score = d + da * 40;
      if (score < bs) { bs = score; best = e; }
    }
    return best;
  }
  aimDir(G, dir, k = 0.8) {
    const tg = this.pickTarget(G, dir); this.target = tg;
    return tg ? dir + angDiff(dir, Math.atan2(tg.y - this.y, tg.x - this.x)) * k : dir;
  }
  resetSwing() { this.hitSet.clear(); this.struck = false; this.thrown = false; this.lunged = false; }
  // out of javelins: a dry double knock, a shake of the head, and the three empty marks blink over him
  noSpears() {
    Input.consume('attack'); Input.consume('heavy');
    if (this.emptyT > 0.2) return;
    this.emptyT = 0.5;
    Audio2.tone({ dur: 0.06, f0: 190, f1: 140, type: 'square', vol: 0.07, verb: 0.05 }); Audio2.noiseBurst({ dur: 0.05, f0: 700, f1: 260, q: 2, vol: 0.16, verb: 0.05 });
    Audio2.tone({ dur: 0.07, f0: 150, f1: 105, type: 'square', vol: 0.07, verb: 0.05, delay: 0.09 }); Audio2.noiseBurst({ dur: 0.05, f0: 520, f1: 200, q: 2, vol: 0.14, verb: 0.05, delay: 0.09 });
    FX.puff(this.x + Math.cos(this.aim) * 7, this.y - 1, 2, 12, this.aim, '#6a5c56');
  }
  noThrow() { return this.W.hit === 'throw' && this.spears <= 0; }
  startAttack(i, G) {
    if (i === 0 && typeof Verbs !== 'undefined' && Verbs.tryRiposte(this, G)) return;     // a foe reeling in reach: the finisher instead
    if (this.noThrow()) return this.noSpears();
    // the blow's cost: a tired blow still goes, slower and weaker (winded, or with nothing left)
    const A0 = this.W.combo[i]; this.tiredSwing = !this.spend(this.stCost(false) * (A0 && A0.finisher && this.W.hit === 'arc' ? 1.4 : 1), true);
    this.target = null;
    this.state = 'attack'; this.t = 0; this.combo = i; this.cur = this.W.combo[i]; this.charged = false; this.resetSwing();
    this.atk = this.W.hit === 'throw' ? this.javelinPlan(G).dir : this.aimDir(G, this.aim); this.face = this.atk; this.atkCol = this.cur.anim.col(0); this.atkIdx = 0;
    this.vx *= 0.25; this.vy *= 0.25;
  }
  startHeavy(G) {
    if (this.noThrow()) return this.noSpears();
    this.tiredSwing = !this.spend(this.stCost(true), true);
    this.state = 'heavy'; this.t = 0; this.phase = 'charge'; this.charge = 0; this.charged = false; this.cur = this.W.heavy; this.resetSwing();
    this.atk = this.aim; this.face = this.atk; this.atkCol = this.cur.anim.col(this.cur.anim.start(this.W.charge)); this.atkIdx = this.W.charge;
    this.vx *= 0.3; this.vy *= 0.3; Audio2.play('charge');
  }
  // shared driver: plays the attack strip, lunges into the strike frame, lands the hit on it
  swing(dt, A, G, power = 1, t0 = 0) {
    const an = A.anim, t = this.t + t0, s = this.strikeIdx, i = an.index(t);
    this.atkCol = an.col(t); this.face = this.atk; this.atkIdx = i;
    const strikeT = an.start(s);
    if (t < strikeT - 0.07) {
      // anticipation: tiny pull-back, keep tracking the aim early in the wind-up
      if (this.W.hit === 'throw') { this.atk = this.javelinPlan(G, this.row).dir; this.face = this.atk; }      // keeps tracking the aim until release
      else if (t < strikeT * 0.5) { this.atk += angDiff(this.atk, this.aim) * Math.min(1, dt * 14) * (this.target ? 0.3 : 1); this.face = this.atk; }
      this.vx = approach(this.vx, -Math.cos(this.atk) * 14, 900 * dt); this.vy = approach(this.vy, -Math.sin(this.atk) * 14, 900 * dt);
      return 'wind';
    }
    if (!this.lunged) {
      this.lunged = true;
      Audio2.play(A.heavy || A.finisher ? 'swingHeavy' : 'swing', 1 + this.combo * 0.07);
      let L = (A.lunge || 0) * Math.min(power, 1.3);           // lunge, but never past the target
      if (this.target && !this.target.dead) { const d = Math.hypot(this.target.x - this.x, this.target.y - this.y) - this.target.r - 10; L = clamp(d * 7, 0, L); }
      this.vx = Math.cos(this.atk) * L; this.vy = Math.sin(this.atk) * L;
    }
    if (t < strikeT) { this.fric(dt, 0.002); return 'wind'; }
    const hitEnd = an.end(s) + (this.W.hit === 'arc' ? an.dur[s + 1] * 0.5 : 0);
    if (t < hitEnd || !this.struck) {
      if (!this.struck) { this.struck = true; this.onStrike(A, G, power); }
      this.fric(dt, 0.0006);
      if (this.W.hit === 'arc') this.hits(G, A, power);
      return 'act';
    }
    if (this.W.hit === 'throw' && !this.thrown) { this.thrown = true; this.throwJavelin(G, A, power); }
    this.fric(dt, 0.0015);
    return t < an.total ? 'rec' : 'done';
  }
  onStrike(A, G, power) {
    const W = this.W;
    if (W.hit !== 'slam' && W.hit !== 'chop') return;
    const reach = W.hit === 'slam' ? W.reach : W.reach * 0.8;
    const ex = this.x + Math.cos(this.atk) * reach, ey = this.y + Math.sin(this.atk) * reach * 0.9;
    FX.puff(ex, ey, W.hit === 'slam' ? 8 : 5, 45); Cam.shake(W.hit === 'slam' ? 0.22 : 0.14); Cam.kick(this.atk, 1.5); Audio2.play('slam');
    Light.flash(ex, ey, 34, '160,140,120', 0.1);
    this.hits(G, A, power);
    if (A.quake && this.charged) {
      FX.ring(ex, ey, 3, A.quake, 0.3, '#ffd28a'); FX.puff(ex, ey, 14, 70); Cam.shake(0.3);
      if (typeof Props !== 'undefined') Props.hitBy(G, (x, y, r) => Math.hypot(x - ex, y - ey) < A.quake + r, this.atk);
      for (const e of G.enemies) if (!e.dead && !this.hitSet.has(e) && Math.hypot(e.x - ex, e.y - ey) < A.quake + e.r) {
        this.hitSet.add(e); const a = Math.atan2(e.y - ey, e.x - ex);
        G.hitEnemy(this, e, { dmg: 14, kb: 260, shake: 0.2, kick: 2, stop: 2, heavy: true, death: W.death }, a, a);
      }
    }
  }
  // ---------------------------------------------------------------- javelin aim
  // Where a throw made now goes. There is no aim assist of any kind: nothing is picked for you, snapped to, led or steered.
  // The javelin leaves the pack's release point for the facing the throw implies and flies along the ground straight at the
  // cursor's world point; its lift is solved (the pack's speed and gravity) so the arc comes down exactly there.
  // The cursor's world point is whatever is under the cursor: the ground, or, with the cursor on a body's own pixels,
  // that very spot on that body, at its depth and at the height pointed at (Javelin.under). So the cursor on a head is a
  // throw at head height and the cursor on a shin is a throw at the shin; a mark that has walked on by then is missed.
  // What it hits on the way is decided by the height bands alone (Javelin.probe).
  // No cursor (touch, a pad's stick): straight along the way he aims, coming down 130 px out.
  javelinPlan(G, rowLock) {
    const A = this.charged ? this.W.heavy : this.W.combo[0], F = Pack.javelin.json.flight;
    const sp = F.speed * TUNE.javSpeed * (A.speed || 1) * (this.charged ? 1.25 : 1);
    const aw = Input.aimWorld();
    let gx, gy, hz = 0, near = 0;
    if (aw && aw.x !== undefined) {
      gx = aw.x; gy = aw.y;
      const b = Knight.PICK ? Javelin.under(G, aw.x, aw.y) : null;
      if (b) { gy = b.e.y; hz = b.h; near = b.e.r + 4; }           // (the near face of the body, where it is first touched)
      else if (Knight.PICK && typeof Props !== 'undefined') { const q = Props.under(G, aw.x, aw.y); if (q) { gx = q.b.x; gy = q.b.y; hz = q.h; near = q.b.r; } }   // (the cursor on a barrel or a crate: at it)
    } else {
      const d0 = aw && aw.dir !== undefined ? aw.dir : this.aim;
      gx = this.x + Math.cos(d0) * 130; gy = this.y + Math.sin(d0) * 130;
    }
    const row0 = rowLock !== undefined ? rowLock : rowOf(Math.atan2(gy - this.y, gx - this.x));
    const pd = Pack.javelin.json.per_direction[ROWS[row0]];
    const sx = this.x + pd.x - 48, sy = this.y + pd.y - 72 + pd.height;
    const dir = Math.atan2(gy - sy, gx - sx), T = Math.max(14, Math.hypot(gx - sx, gy - sy) - near) / sp;
    const vh = Math.min(F.up_speed * 1.4, (hz - pd.height + F.gravity * T * T / 2) / T);   // (a throw past its reach falls short)
    return { x: sx, y: sy, h: pd.height, dir, vx: Math.cos(dir) * sp, vy: Math.sin(dir) * sp, vh, g: F.gravity, row: row0 };
  }
  throwJavelin(G, A, power) {
    if (this.spears <= 0) return;
    if (!this.endless) this.spears--;
    G.javelins.push(new Javelin(this.javelinPlan(G, this.row), this.tiredSwing ? Object.assign({}, A, { dmg: Math.round(A.dmg * Knight.TIRED_DMG), kb: A.kb * Knight.TIRED_DMG }) : A));
  }
  // one more on his back
  takeSpear(x, y) {
    this.spears = Math.min(this.maxSpears, this.spears + 1); this.pipT = 0.9; this.emptyT = 0;
    Audio2.play('pickup', 1.2); Audio2.noiseBurst({ dur: 0.06, f0: 1500, f1: 500, q: 1.5, vol: 0.2, verb: 0.1 });   // (wood on mail)
    FX.ring(x, y - 3, 2, 11, 0.22, '#f1e6c8'); FX.glint(x, y - 9, 4, 0.25, 'steel'); FX.puff(x, y, 2, 14);
  }
  // aiming dots: the true path of a throw made now, stopping on whatever it would hit first (red on a head)
  drawAim(c, G) {
    this.drawPips(c);
    if (this.weapon !== 'spear' || this.spears <= 0 || this.bookOut || this.vS || this.state === 'roll' || this.state === 'hurt' || ((this.state === 'attack' || this.state === 'heavy') && this.thrown)) return;
    const p = this.javelinPlan(G, this.state === 'move' ? undefined : this.row), dt = 1 / 60;
    let x = p.x, y = p.y, h = p.h, vh = p.vh, end = null;
    for (let i = 1; i < 150; i++) {
      x += p.vx * dt; y += p.vy * dt; vh -= p.g * dt; h += vh * dt;
      const hit = Javelin.probe(G, x, y, h, null);
      if (hit) { end = { x: hit.e.x + clamp(x - hit.e.x, -4, 4), y: hit.e.y - h, part: hit.part }; break; }     // (where the wound will be)
      if (h <= 0 || Javelin.wall(G, x, y, h)) { end = { x, y: y - Math.max(0, h), ground: h <= 0 }; break; }
      if (i % 4 === 0 && i > 3) {       // 2 px dots with a dark drop, so they read on any ground
        const dx = Math.round(x), dy = Math.round(y - h);
        c.globalAlpha = Math.max(0.45, 1 - i / 150);
        c.fillStyle = '#100a0c'; c.fillRect(dx, dy + 1, 2, 2);
        c.fillStyle = '#f1e6c8'; c.fillRect(dx, dy, 2, 2);
      }
    }
    c.globalAlpha = 1;
    if (!end) return;
    const ex = Math.round(end.x), ey = Math.round(end.y);
    if (end.part === undefined) { c.fillStyle = '#e9dfc4'; for (const [dx, dy] of [[-3, 0], [3, 0], [-2, -1], [2, -1], [-2, 1], [2, 1], [0, -2], [0, 2], [-1, -2], [1, 2], [1, -2], [-1, 2]]) c.fillRect(ex + dx, ey + dy, 1, 1); return; }
    const col = end.part === 2 ? '#ff3b2e' : '#e9dfc4', r = end.part === 2 ? 4 : 3;
    c.fillStyle = '#0c080a'; c.fillRect(ex - r - 1, ey - 1, r * 2 + 3, 3); c.fillRect(ex - 1, ey - r - 1, 3, r * 2 + 3);
    c.fillStyle = col; c.fillRect(ex - r, ey, r * 2 + 1, 1); c.fillRect(ex, ey - r, 1, r * 2 + 1);
    if (end.part === 2) { c.fillStyle = '#0c080a'; c.fillRect(ex, ey, 1, 1); }
  }
  // the count, shown over his head for a moment when it changes: a mark for each javelin he can carry, pale for one he
  // has. Pressing attack with none left blinks the empty marks red.
  drawPips(c) {
    if (!(this.emptyT > 0 || this.pipT > 0)) return;
    const empty = this.emptyT > 0, hot = empty && Math.floor(this.emptyT * 14) % 2 === 1;
    const x0 = Math.round(this.x) - (this.maxSpears - 1) * 2, y0 = Math.round(this.y - this.z) - (this.spears > 0 ? 50 : 42);
    for (let i = 0; i < this.maxSpears; i++) {
      const x = x0 + i * 4, have = i < this.spears;
      c.fillStyle = '#0c080a'; c.fillRect(x - 1, y0 - 1, 3, 8);
      c.fillStyle = have ? '#b9ae96' : hot ? '#e0402c' : '#5c4a52'; c.fillRect(x, y0, 1, 6);
      if (have) { c.fillStyle = '#f1e6c8'; c.fillRect(x, y0, 1, 3); }
    }
  }
  updateAttack(dt, mv, G) {
    const A = this.cur, ph = this.swing(dt, A, G), i = this.atkIdx, W = this.W;
    if (i >= W.rollCancel && ph !== 'act' && typeof Verbs !== 'undefined' && Verbs.cancel(this, mv, G)) return;   // the recovery cancels into the guard or a kick
    if (ph === 'wind' && this.t < A.anim.dur[0] * 0.5 && Input.buffered('roll') && this.rollCd <= 0) return this.startRoll(mv, G);
    if (i >= W.rollCancel && ph !== 'act' && Input.buffered('roll')) return this.startRoll(mv, G);
    if (i >= W.chain && ph !== 'act' && Input.buffered('attack')) {
      const next = this.combo + 1;
      if (next < W.combo.length) { Input.consume('attack'); return this.startAttack(next, G); }
      if (ph === 'done' || i >= 5) { Input.consume('attack'); return this.startAttack(0, G); }
    }
    if (i >= W.chain && ph !== 'act' && Input.consume('heavy')) {
      this.startHeavy(G);
      if (this.combo >= 1 && W.hit === 'arc') {       // COMBO: light, light, heavy = the cleave: no charge, a full circle, everything round him
        this.charge = 0.6; this.charged = true; this.phase = 'swing'; this.t = 0; this.wide = true; this.bonus = { dmg: 1.25, kb: 1.5 };
        FX.ring(this.x, this.y - 10, 6, 40, 0.25, '#eef4f8'); Audio2.play('swingHeavy'); Cam.shake(0.2);
      }
      return;
    }
    if (i >= W.walkOut && ph !== 'act' && Math.hypot(mv.x, mv.y) > 0.3) { this.state = 'move'; return; }   // walk-out cancel
    if (ph === 'done') this.state = 'move';
  }
  updateHeavy(dt, mv, G) {
    if (this.phase === 'charge') {
      this.charge += dt;
      this.atk += angDiff(this.atk, this.aim) * Math.min(1, dt * 12); this.face = this.atk;
      this.vx = approach(this.vx, mv.x * 26, 700 * dt); this.vy = approach(this.vy, mv.y * 26, 700 * dt);
      const g = this.grip();
      if (this.charge > 0.5 && !this.charged) { this.charged = true; Audio2.play('charged'); FX.spark(g.x, g.y, -Math.PI / 2, 10, 120); FX.ring(this.x, this.y, 2, 18, 0.25, '#ffd28a'); this.flash = 0.06; Light.flash(g.x, g.y, 40, '255,210,140', 0.2); }
      if (this.charged && rnd() < dt * 20) FX.spark(g.x + rr(-2, 2), g.y + rr(-2, 2), -Math.PI / 2 + rr(-1, 1), 1, 40, '#ffd28a');
      if (this.W.hit === 'throw') { this.atk = this.javelinPlan(G).dir; this.face = this.atk; }
      if (!Input.held('heavy') || this.charge > 1.2) { this.phase = 'swing'; this.t = 0; if (this.W.hit !== 'throw') this.atk = this.aimDir(G, this.atk, 0.6); this.face = this.atk; }
      if (Input.buffered('roll')) return this.startRoll(mv, G);
      return;
    }
    const power = this.charged ? 1.5 : 1 + this.charge * 0.6;
    const ph = this.swing(dt, this.cur, G, power, this.cur.anim.start(this.W.charge));
    if (this.atkIdx >= this.W.rollCancel && ph !== 'act' && Input.buffered('roll')) return this.startRoll(mv, G);
    if (ph === 'done' || (this.atkIdx >= this.W.walkOut && ph !== 'act' && Math.hypot(mv.x, mv.y) > 0.3)) this.state = 'move';
  }
  // where the main hand is in the current frame (weapon_per_frame), in world space
  grip() {
    const S = this.vS && this.vAnim ? this.vS : this.S, an = S.anim[this.anim]; if (!an) return { x: this.x, y: this.y - 14, a: 0 };
    const idx = this.col - an.from;
    const f = S.wpf[`${ROWS[this.row]}/${this.anim}${idx}`];
    return f ? { x: this.x + f.grip_x - 48, y: this.y + f.grip_y - 72, a: wAng(f.angle) } : { x: this.x, y: this.y - 14, a: 0 };
  }
  // hit shapes on the ground plane: sword = an arc in front, flail = the ball's landing circle, halberd = a line out to the blade
  hits(G, A, power) {
    const W = this.W, a = this.atk, c = Math.cos(a), s = Math.sin(a);
    for (const e of G.enemies) {
      if (e.dead || this.hitSet.has(e)) continue;
      const dx = e.x - this.x, dy = e.y - this.y, d = Math.hypot(dx, dy);
      let ok = false;
      if (W.hit === 'arc') ok = d - e.r <= W.reach + (power > 1.3 ? 4 : 0) && (Math.abs(angDiff(a, Math.atan2(dy, dx))) <= (this.wide ? 3.2 : W.half) + Math.atan2(e.r, Math.max(d, 1)) || d < e.r + 8);
      else if (W.hit === 'slam') ok = Math.hypot(e.x - (this.x + c * W.reach), e.y - (this.y + s * W.reach * 0.9)) <= W.radius * (power > 1.3 ? 1.25 : 1) + e.r;
      else if (W.hit === 'chop') { const u = dx * c + dy * s, v = -dx * s + dy * c; ok = u > -4 && u < W.reach + e.r && Math.abs(v) < W.width / 2 + e.r; }
      if (!ok) continue;
      this.hitSet.add(e);
      // the way the weapon travels through the body: a sweep crosses it, a chop or slam drives into it
      const cut = W.hit === 'arc' ? a + Math.PI / 2 : a, weak = this.tiredSwing ? Knight.TIRED_DMG : 1;
      G.hitEnemy(this, e, Object.assign({}, A, { dmg: Math.round(A.dmg * power * weak), kb: A.kb * power * weak, death: W.death, weapon: this.weapon, charged: this.charged }), cut, Math.atan2(dy, dx));
    }
    // barrels and crates in the same reach go to pieces
    if (typeof Props !== 'undefined') Props.hitBy(G, (x, y, r) => {
      const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy);
      if (W.hit === 'arc') return d - r <= W.reach + (power > 1.3 ? 4 : 0) && (Math.abs(angDiff(a, Math.atan2(dy, dx))) <= (this.wide ? 3.2 : W.half) + Math.atan2(r, Math.max(d, 1)) || d < r + 8);
      if (W.hit === 'slam') return Math.hypot(x - (this.x + c * W.reach), y - (this.y + s * W.reach * 0.9)) <= W.radius * (power > 1.3 ? 1.25 : 1) + r;
      if (W.hit === 'chop') { const u = dx * c + dy * s, v = -dx * s + dy * c; return u > -4 && u < W.reach + r && Math.abs(v) < W.width / 2 + r; }
      return false;
    }, a);
  }

  hurt(G, dmg, ang) {
    if (!this.alive || this.iframes > 0 || this.invuln) return false;
    if (typeof Items !== 'undefined' && Items.ironBlock && Items.ironBlock(G, this, dmg, ang)) return false;     // iron skin: the blow rings off
    this.hp -= dmg; this.iframes = 0.7; this.flash = 0.1; this.state = 'hurt'; this.t = 0;
    this.vx = Math.cos(ang) * 210; this.vy = Math.sin(ang) * 210;
    G.hitstop = Math.max(G.hitstop, 6); Cam.shake(0.45); Cam.kick(ang, 4); G.hurtFlash = 0.3;
    Blood.spray(this.x, this.y, 16, ang, 0.7, 14, 150); Blood.mistPuff(this.x, this.y, 16, ang, 3);
    FX.spark(this.x, this.y - 16, ang, 8, 160); Audio2.play('hurt');
    if (this.hp <= 0) { this.hp = this.maxHp; G.hurtFlash = 0.6; }     // the lab never ends: refill
    return true;
  }

  // how ready the next strike is: 0 just swung .. 1 ready (the chain frame); a heavy shows its charge
  cooldown() {
    if (this.state === 'heavy' && this.phase === 'charge') return { f: Math.min(1, this.charge / 0.5), charge: true };
    if ((this.state === 'attack' || this.state === 'heavy') && this.cur) {
      const an = this.cur.anim, t0 = this.state === 'heavy' ? an.start(this.W.charge) : 0, tc = an.start(this.W.chain);
      return { f: clamp(this.t / Math.max(0.01, tc - t0), 0, 1) };
    }
    return { f: 1 };
  }
  // the meter under his feet: shown while a strike recovers or a heavy charges, a blink when it's ready
  drawCooldown(c) {
    const cd = this.cooldown(), x = Math.round(this.x) - 8, y = Math.round(this.y) + 6;
    if (cd.f < 1 || cd.charge) { this.cdShow = 0.12; this.cdWas = true; }
    else if (this.cdWas) { this.cdWas = false; this.cdBlink = 0.1; }
    if (this.cdBlink > 0) { this.cdBlink -= 1 / 60; c.fillStyle = '#fff6e0'; c.fillRect(x - 1, y - 1, 18, 4); return; }
    if (!(cd.f < 1 || cd.charge)) return;
    c.fillStyle = '#120a0e'; c.fillRect(x - 1, y - 1, 18, 4);
    c.fillStyle = cd.charge ? (this.charged ? '#ffd28a' : '#c08a3a') : '#e9dfc4';
    c.fillRect(x, y, Math.round(16 * cd.f), 2);
  }
  // ---------------------------------------------------------------- draw
  // the sheet he is drawn from: his weapon's; the empty-handed one (the pack's book pose: every animation with nothing in
  // his hands) while he holds the book, or while the javelin is out and he has none left
  // (plate: the plate sheets whatever he wears; the body moves the same in both, so the bob is read off the plate's gold band)
  sheetNow(plate) {
    const swinging = this.state === 'attack' || this.state === 'heavy', K = plate ? Pack.knight : this.kit();
    if (this.vS) return plate ? (Pack.knight['v:' + this.weapon] || this.vS).sheet : this.vS.sheet;            // a verb (src/verbs.js)
    if ((this.bookOut && this.state === 'move') || (this.weapon === 'spear' && this.spears <= 0 && !swinging)) return (K.book || Pack.knight.book).sheet;
    return plate ? Pack.knight[this.weapon].sheet : this.S.sheet;
  }
  // (the last frame of a throw brings a fresh javelin up to the poise: with none left, his hand stays empty)
  colNow() { return this.weapon === 'spear' && this.spears <= 0 && this.anim === 'attack' && this.col === this.S.anim.attack.from + 5 ? this.col - 1 : this.col; }
  // is one of his javelins in his hand in the frame shown? (not while the book is out, nor between a throw and the next one drawn)
  inHand() {
    if (this.weapon !== 'spear' || this.spears <= 0 || (this.bookOut && this.state === 'move')) return false;
    return !((this.state === 'attack' || this.state === 'heavy') && this.thrown && this.atkIdx < 5);
  }
  draw(ctx) {
    const blink = this.iframes > 0 && Math.floor(this.iframes * 24) % 2 === 0;
    // charging: a one-pixel tremble, and a pulsing white-hot flash once charged
    let jx = 0;
    // holding the book: the sheet drawn with both hands out and no sword (it's sheathed at his left hip), the open book
    // laid across his hands; in front of him when he faces us, beyond him when he faces away
    const book = this.bookOut && this.state === 'move', SH = this.sheetNow(), col = this.colNow(), fa = angOfRow(this.row);
    if (book) { const far = Math.cos(fa - Math.PI / 2) * 0 + Math.sin(fa - Math.PI / 2) < -0.2; if (far) this.drawScabbard(ctx, fa); if (Math.sin(fa) < -0.3) Items.drawBook(ctx, this.bookPos(), Items.bang, Game.time); }
    if (this.state === 'heavy' && this.phase === 'charge' && this.charge > 0.25) jx = Game.frame % 2 ? 1 : -1;
    if (this.emptyT > 0.3) jx = Math.floor(this.emptyT * 20) % 2 ? 1 : -1;                  // out of javelins: a shake of the head
    if (this.headShake > 0) jx = Math.floor(this.headShake * 24) % 2 ? 1 : -1;               // too tired to roll: the same
    if (this.tiredT > 0 && this.state === 'move') jx = Math.round(Math.sin(this.tiredT * 11) * 1.2 * Math.min(1, this.tiredT * 2));   // haste spent: a wobble
    const white = this.charged && this.state === 'heavy' && this.phase === 'charge' && Math.floor(this.charge * 10) % 3 === 0;
    const o = white ? { tint: '#ffffff' } : blink && !(this.flash > 0) ? { alpha: 0.5 } : null;
    // the spare javelins, in a bundle on his back: drawn with him as one picture (behind his body when he faces us, over
    // his back when he faces away), so a flash or a blink takes the two together
    const spare = Math.min(3, this.spears - (this.inHand() ? 1 : 0)), bob = spare > 0 || this.crackK > 0 ? this.bob(col) : null, B = spare > 0 && bob && Knight.bundle(this.row, spare);
    const px = this.x + jx, py = this.y - this.z, crack = this.crackK > 0.01 ? { k: this.crackK, bob: bob || { dx: 0, dy: 0 } } : null;
    const paint = q => {
      if (!B && !crack) return SH.draw(ctx, col, this.row, px, py, q);
      const cv = Knight.withBundle(SH, col, this.row, B, bob, q && q.tint, crack && Object.assign(crack, { mail: this.armour === 'mail' }));
      if (q && q.alpha !== undefined) ctx.globalAlpha = q.alpha;
      ctx.drawImage(cv, Math.round(px) - SH.ax, Math.round(py) - SH.ay);
      ctx.globalAlpha = 1;
    };
    paint(o);
    // hurt: a pale, warm flash over him (not pure white, which the shader would bloom into a blot hiding the claw marks)
    if (this.flash > 0) paint({ tint: '#ecc0b4', alpha: 0.8 });
    if (typeof Items !== 'undefined' && Items.drawIron) Items.drawIron(ctx, this, SH, col, px, py);
    if (book) { if (!(Math.sin(fa - Math.PI / 2) < -0.2)) this.drawScabbard(ctx, fa); if (!(Math.sin(fa) < -0.3)) Items.drawBook(ctx, this.bookPos(), Items.bang, Game.time); }
  }
  // How far his head is from where the first idle frame has it (the breath, the walk's bob, the run's lean), read off the
  // sheet itself: the gold band round the helm. His body moves the same on every weapon's sheet, so the empty-handed sheet
  // is read (nothing crosses the helm there); the attack frames are each weapon's own. null: tumbling, no bundle drawn.
  bob(col) {
    const A = this.S.anim, row = this.row, bk = Pack.knight.book.sheet;
    if (!this.vS && col > A.roll.from && col < A.roll.from + 5) return null;
    const ref = Knight.helm(bk, 0, row), h = Knight.helm(this.vS || col >= A.attack.from ? this.sheetNow(true) : bk, col, row);
    if (!ref || !h || Math.abs(h.x - ref.x) > 7 || Math.abs(h.y - ref.y) > 8) return { dx: 0, dy: 0 };
    return { dx: Math.round(h.x - ref.x), dy: h.y - ref.y };
  }
  static helm(S, col, row) {
    const M = S._helm || (S._helm = {}), k = col + ',' + row;
    if (M[k] !== undefined) return M[k];
    const fw = S.fw, fh = S.fh, d = S.frame(col, row).getContext('2d').getImageData(0, 0, fw, fh).data;
    const is = (i, set) => d[i + 3] > 200 && set.some(c => d[i] === c[0] && d[i + 1] === c[1] && d[i + 2] === c[2]);
    const gold = [[218, 164, 65], [219, 180, 107], [223, 197, 147]], steel = [[138, 152, 178], [188, 198, 207], [222, 228, 234]];
    for (let y = 0; y < fh; y++) {
      let run = 0, best = 0;
      for (let x = 0; x < fw; x++) { run = is((y * fw + x) * 4, gold) ? run + 1 : 0; if (run > best) best = run; }
      if (best < 5) continue;
      const xs = [];
      for (let yy = Math.max(0, y - 6); yy < y; yy++) for (let x = 0; x < fw; x++) if (is((yy * fw + x) * 4, steel)) xs.push(x);
      xs.sort((p, q) => p - q);
      return (M[k] = xs.length > 20 ? { x: xs[xs.length >> 1], y } : null);
    }
    return (M[k] = null);
  }
  // him and his bundle as one picture (a frame-sized canvas, his feet where the sheet has them), optionally as a flat tint
  // (and the cracks in his armour, when the strength draught has them open: crack = { k: 0..1, bob })
  static withBundle(S, col, row, B, bob, tint, crack) {
    const cv = Knight._cv || (Knight._cv = makeCanvas(S.fw, S.fh)), x = cv.getContext('2d');
    if (cv.width !== S.fw || cv.height !== S.fh) { cv.width = S.fw; cv.height = S.fh; }
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, S.fw, S.fh);
    const bx = B ? S.ax - B.ox + bob.dx : 0, by = B ? S.ay - B.oy + bob.dy : 0;
    if (B && !B.front) x.drawImage(B.cv, bx, by);
    x.drawImage(S.img, col * S.fw, S.oy + row * S.fh, S.fw, S.fh, 0, 0, S.fw, S.fh);
    if (crack) (crack.mail ? Knight.drawTears : Knight.drawCracks)(x, S, col, row, crack.k, crack.bob);
    if (B && B.front) x.drawImage(B.cv, bx, by);
    if (tint) { x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, S.fw, S.fh); x.globalCompositeOperation = 'source-over'; }
    return cv;
  }
  // THE CRACKS. While the strength draught burns in him his armour splits: dark cracks run out over the steel of his helm,
  // pauldrons, breastplate and limbs, growing over the first seconds, with a faint dark-red glow deep in them where they
  // started and where they fork, and close up again as it wears off. The cracks are a fixed pattern per facing, laid on the
  // body (riding the head's bob), and only ever drawn on the armour's own pixels in the frame shown, so they keep to the
  // steel through every frame and turn.
  static armour(S, col, row, set) {
    const M = S._arm || (S._arm = {}), k = col + ',' + row;
    if (M[k]) return M[k];
    const fw = S.fw, fh = S.fh, d = S.frame(col, row).getContext('2d').getImageData(0, 0, fw, fh).data, m = new Uint8Array(fw * fh), A = set || Knight.STEEL;
    for (let i = 0; i < fw * fh; i++) if (d[i * 4 + 3] > 200 && A.has((d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2])) m[i] = 1;
    return (M[k] = m);
  }
  // the pattern for a facing: pixels { x, y (from his feet), t (when it opens, 0..1), g (a glowing point) }. Laid on the
  // steel of his standing pose seen from that side: seeds on the dome of the helm, the pauldrons, the arms and the greaves,
  // each crack a jagged walk over the steel from there, now and then forking
  static crackPattern(row, mail) {
    const C = mail ? (Knight._tear || (Knight._tear = {})) : (Knight._crk || (Knight._crk = {})); if (C[row]) return C[row];
    let sd = 7919 * (row + 3) + (mail ? 104729 : 0); const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    const S = (mail ? Pack.knightMail.book : Pack.knight.book).sheet, m = Knight.armour(S, 0, row, mail ? Knight.MAIL : null), fw = S.fw, fh = S.fh, on = (x, y) => x >= 0 && y >= 0 && x < fw && y < fh && m[y * fw + x] === 1;
    const px = []; for (let i = 0; i < fw * fh; i++) if (m[i]) px.push([i % fw, (i / fw) | 0]);
    const out = [], seen = new Set(), put = (x, y, t, g) => { const k = x + ',' + y; if (seen.has(k)) return false; seen.add(k); out.push({ x: x - S.ax, y: y - S.ay, t, g, i: out.length }); return true; };
    if (!px.length) return (C[row] = out);
    const top = Math.min(...px.map(p => p[1])), bot = Math.max(...px.map(p => p[1]));
    const pick = (y0, y1, side) => {                                    // an armour pixel in a band of rows: leftmost, rightmost or anywhere (side -1, 1, 0)
      const c = px.filter(p => p[1] >= y0 && p[1] <= y1 && !seen.has(p[0] + ',' + p[1])); if (!c.length) return null;
      if (side) { c.sort((a, b) => side * (b[0] - a[0])); return c[Math.min(c.length - 1, 2 + Math.floor(r() * 3))]; }
      return c[Math.floor(r() * c.length)];
    };
    const grow = (x, y, L, t0, dir) => {                               // a walk over the steel, mostly down and out
      put(x, y, t0, true); let dx = dir, dy = 1;
      for (let i = 1; i <= L; i++) {
        const pref = (i + (r() < 0.3 ? 1 : 0)) % 2 ? [[0, dy], [dx, 0]] : [[dx, 0], [0, dy]];
        const opts = pref.concat([[-dx, 0]]).filter(([ax, ay]) => on(x + ax, y + ay) && !seen.has((x + ax) + ',' + (y + ay)));
        if (!opts.length) break;
        const [ax, ay] = opts[r() < 0.8 || opts.length === 1 ? 0 : 1]; x += ax; y += ay;
        const t = t0 + i / L * 0.5; put(x, y, t, false);
        if (r() < 0.12) dx = -dx;
        if (i === Math.ceil(L / 2) && r() < 0.6) { out[out.length - 1].g = true; let bx = x, by = y; for (let j = 1; j <= 3; j++) { const q = [[-dir, 0], [0, 1], [dir, 0]].find(([qx, qy]) => on(bx + qx, by + qy) && !seen.has((bx + qx) + ',' + (by + qy))); if (!q) break; bx += q[0]; by += q[1]; put(bx, by, t + j * 0.06, false); } }
      }
    };
    const H = bot - top, plan = [[top + 1, top + 3, 0, 7, 0, 1], [top + 1, top + 4, 0, 5, 0.2, -1], [top + 5, top + 8, 0, 4, 0.4, 1],
      [top + Math.round(H * 0.38), top + Math.round(H * 0.5), -1, 5, 0.1, 1], [top + Math.round(H * 0.38), top + Math.round(H * 0.5), 1, 5, 0.3, -1],
      [top + Math.round(H * 0.52), top + Math.round(H * 0.7), -1, 4, 0.35, -1], [top + Math.round(H * 0.52), top + Math.round(H * 0.7), 1, 4, 0.25, 1],
      [bot - 6, bot - 2, -1, 4, 0.5, 1], [bot - 6, bot - 2, 1, 4, 0.6, -1]];
    for (const [y0, y1, side, L, t0, dir] of plan) { const p = pick(y0, y1, side); if (p) grow(p[0], p[1], L, t0, dir); }
    return (C[row] = out);
  }
  static drawCracks(c, S, col, row, k, bob) {
    const m = Knight.armour(S, col, row), P = Knight.crackPattern(row), fw = S.fw, fh = S.fh, ox = S.ax + bob.dx, oy = S.ay + Math.round(bob.dy);
    const pulse = 0.5 + Math.sin(Game.time * 5) * 0.5, K = k * 1.15 - 0.05;
    for (const p of P) {
      if (p.t > K) continue;
      const x = ox + p.x, y = oy + p.y; if (x < 0 || y < 0 || x >= fw || y >= fh || !m[y * fw + x]) continue;
      const fresh = K - p.t < 0.08;                                                                     // (the very end of a growing crack: a hairline)
      const ember = p.g || (p.i % 3 === 1 && k > 0.6);                                                    // the glow deep in it, where it started and here and there along it
      c.fillStyle = ember ? (p.g ? (pulse > 0.5 ? '#962818' : '#781e16') : '#4e1416') : fresh ? '#4a3a48' : '#160e14'; c.fillRect(x, y, 1, 1);
    }
  }
  // TORN MAIL. On the mail the draught does not crack plate: it bursts rings. Along the same kind of path over his mail (laid on
  // the mail's own pixels, frame by frame, so they keep to it through every turn) the rings tear open: a black hole where the
  // links are gone, edged with the bright ends of broken rings bent outward, the red glow deep in the tear, and here and there
  // a ring sprung loose beside it. Seeds are chosen on the mail (coif, shoulders, sleeves, the hauberk's skirt), not the helm.
  static drawTears(c, S, col, row, k, bob) {
    const m = Knight.armour(S, col, row, Knight.MAIL), P = Knight.crackPattern(row, true), fw = S.fw, fh = S.fh, ox = S.ax + bob.dx, oy = S.ay + Math.round(bob.dy);
    const pulse = 0.5 + Math.sin(Game.time * 5) * 0.5, K = k * 1.15 - 0.05, on = (x, y) => x >= 0 && y >= 0 && x < fw && y < fh && m[y * fw + x];
    const shown = new Set();
    for (const p of P) {
      if (p.t > K) continue;
      const x = ox + p.x, y = oy + p.y; if (!on(x, y)) continue;
      shown.add(x + y * fw);
      const ember = p.g || (p.i % 3 === 1 && k > 0.6);
      c.fillStyle = ember ? (p.g ? (pulse > 0.5 ? '#962818' : '#781e16') : '#4e1416') : '#0c080e'; c.fillRect(x, y, 1, 1);
    }
    // the broken ends: a bright pixel beside the tear, above it where there is mail (the light catches them), every other one
    for (const p of P) {
      if (p.t > K - 0.1 || p.i % 2) continue;
      const x = ox + p.x, y = oy + p.y; if (!shown.has(x + y * fw)) continue;
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
        const X = x + dx, Y = y + dy; if (!on(X, Y) || shown.has(X + Y * fw)) continue;
        c.fillStyle = (p.i >> 1) % 3 === 0 ? '#e2e6ee' : '#a4abba'; c.fillRect(X, Y, 1, 1); break;
      }
    }
  }
  // THE BUNDLE. His spare javelins ride on his back, bound with two leather ties and slung on a strap: shafts in the
  // pack's javelin colours with their points up, one shaft for each spare. It is built once per facing and count from a
  // line through his body (from low on his back up past his left shoulder, in his own forward / left / up) seen from
  // that side, so it sits where it should in all eight rows; `front` says whether it is drawn over him or behind.
  static bundle(row, n) {
    const K = Knight._bun || (Knight._bun = {}), key = row * 4 + n;
    if (K[key]) return K[key];
    const D = Knight.BUNDLE, P = Javelin.profile(), pr = P.prof, N = pr.length, a = angOfRow(row), ca = Math.cos(a), sa = Math.sin(a);
    const pj = ([F, L, Z]) => [ca * F + sa * L, (sa * F - ca * L) * D.depth - Z];
    const t = D.rows[row] || {}, [bx, by] = pj(t.foot || D.foot), [tx, ty] = pj(t.tip || D.tip);
    const front = t.front !== undefined ? t.front : sa < -0.3;
    const W = 48, H = 72, ox = 24, oy = 60, cv = makeCanvas(W, H), c = cv.getContext('2d'), grid = new Map();
    const put = (x, y, col) => { x += ox; y += oy; if (x >= 1 && y >= 1 && x < W - 1 && y < H - 1) grid.set(y * W + x, col); };
    const line = (x0, y0, x1, y1, f) => { const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let i = 0; i <= m; i++) f(Math.round(x0 + (x1 - x0) * i / m), Math.round(y0 + (y1 - y0) * i / m)); };
    const wood = pr[10].c, cap = pr[1].c, sock = pr[N - 14].c, st = pr[N - 4].c, hi = pr[N - 8].hi || st, lo = pr[N - 8].lo || st;
    const y0 = Math.round(by), y1 = Math.round(ty), len = y0 - y1, xAt = y => Math.round(bx + (tx - bx) * (y0 - y) / len);
    // the strap it hangs from, seen from behind: across his back from the upper tie to his right hip (under the shafts)
    const yTie = D.ties.map(f => Math.round(y0 - len * f)), [hx, hy] = pj(D.hip);
    if (t.strap) line(xAt(yTie[1]), yTie[1], Math.round(hx), Math.round(hy), (x, y) => { put(x, y, D.strap[0]); put(x, y + 1, D.strap[1]); });
    // the shafts stand side by side two pixels apart with the dark of the gap between them. Their points overlap like a
    // hand of cards, each a whole blade with its own outline: the left one stands highest and furthest back, the right one
    // lowest and in front, so three points show as three
    const offs = n === 1 ? [0] : n === 2 ? [-1, 1] : [-2, 0, 2], drop = n === 1 ? [0] : n === 2 ? [0, 1] : [0, 1, -1];
    const top = i => y1 + (i - (n - 1)) * D.step + (n - 1) * D.step / 2 | 0, over = (x, y) => { if (grid.has((y + oy) * W + x + ox)) put(x, y, D.edge); };
    for (let i = 0; i < n; i++) {
      const bot = y0 + drop[i], t0 = top(i);
      for (let y = bot; y >= t0; y--) {
        const x = xAt(Math.min(y0, Math.max(y1, y))) + offs[i], j = y - t0;
        if (j > D.head) { put(x, y, bot - y < 2 ? cap : wood); if (i < n - 1) put(x + 1, y, D.gap); continue; }
        const wide = j >= 1 && j < D.head - 1;
        over(x - (wide ? 2 : 1), y); if (j === 0) over(x, y - 1);     // (its dark edge, where it lies over the one behind)
        put(x, y, j === D.head ? sock : st);
        if (wide) { put(x - 1, y, hi); put(x + 1, y, lo); }
      }
    }
    // the two leather ties round the shafts (a pixel proud of them either side)
    for (const y of yTie) for (let dx = offs[0] - 1; dx <= offs[n - 1] + 1; dx++) { put(xAt(y) + dx, y, D.leather[0]); put(xAt(y) + dx, y + 1, D.leather[1]); }
    c.fillStyle = P.ink;
    for (const k of grid.keys()) { const x = k % W, y = (k / W) | 0; for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!grid.has((y + ey) * W + x + ex)) c.fillRect(x + ex, y + ey, 1, 1); }
    for (const [k, col] of grid) { c.fillStyle = col; c.fillRect(k % W, (k / W) | 0, 1, 1); }
    return (K[key] = { cv, ox, oy, front });
  }
  // where the open book sits: across both hands (the sheet gives his right hand; the left is the same distance the other side)
  bookPos() {
    const B = Pack.knight.book, name = (B.json.columns[this.col] || 'idle 1').split(' '), f = B.wpf[ROWS[this.row] + '/' + name[0] + (name[1] - 1)] || { grip_x: 48, grip_y: 54 };
    const a = angOfRow(this.row), lx = Math.cos(a - Math.PI / 2), ly = Math.sin(a - Math.PI / 2) * 0.5;
    const b = Items.bang === undefined ? a : Items.bang;
    return { x: this.x - 48 + f.grip_x + lx * 3.2 + Math.cos(b) * 3, y: this.y - this.z - 72 + f.grip_y + ly * 3.2 + Math.sin(b) * 1.6 - 3 };
  }
  // the sword, put away: its scabbard hanging back from his left hip, the hilt standing up out of it
  drawScabbard(c, a) {
    const lx = Math.cos(a - Math.PI / 2), ly = Math.sin(a - Math.PI / 2), hx = this.x + lx * 5.5 - Math.cos(a) * 1, hy = this.y - this.z - 15 + ly * 2.5;
    const dx = -Math.cos(a) * 0.62 + lx * 0.12, dy = -Math.sin(a) * 0.3 + 0.78, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    for (let k = -4; k <= 11; k++) {
      const x = Math.round(hx + ux * k), y = Math.round(hy + uy * k);
      c.fillStyle = '#100c16'; c.fillRect(x - 1, y - 1, 3, 3);
    }
    for (let k = -4; k <= 11; k++) {
      const x = Math.round(hx + ux * k), y = Math.round(hy + uy * k);
      c.fillStyle = k < -2 ? '#b8c4d0' : k === -2 ? '#e0b050' : k > 9 ? '#b08a3a' : '#4a2c1c'; c.fillRect(x, y, 1, 1);
      if (k === -2) { c.fillStyle = '#e0b050'; c.fillRect(Math.round(x - uy * 2), Math.round(y + ux * 2), 1, 1); c.fillRect(Math.round(x + uy * 2), Math.round(y - ux * 2), 1, 1); }
    }
  }
  drawShadow(ctx) { Pack.knightShadow.draw(ctx, 0, 0, this.x, this.y); }
}

// the bundle on his back: its line through his body as [forward, left, up] from his feet, per-facing changes, the point's
// length, where the ties sit along it, the leather's two tones
Knight.BUNDLE = {
  foot: [-4, 3, 8], tip: [-5, 9, 40], depth: 0.5, head: 8, step: 3, ties: [0.16, 0.42],
  hip: [-4, -5, 11],
  leather: ['#b98a56', '#7a5230'], strap: ['#8a5a30', '#5a3818'], gap: '#3c2014', edge: '#3b465c',
  rows: { 2: { front: false }, 4: { strap: true }, 5: { strap: true, foot: [-4, 5, 8], tip: [-5, 12, 40] }, 6: { front: true } },
};
Knight.PICK = true;
// what he can wear: health, run speed, and how quickly a roll gives him back (recovery and cooldown, against TUNE's)
Knight.ARMOUR = {
  plate: { maxHp: 100, run: 1, recover: 1, stam: 1, name: 'PLATE' },
  mail: { maxHp: 80, run: 1.07, recover: 0.4, stam: 0.85, name: 'MAIL' },
};
// stamina: a roll's cost, a light blow's by weapon (a heavy or a charged throw twice that), how hard a tired blow lands
Knight.ST_ROLL = 22;
Knight.ST_COST = { sword: 7, flail: 11, halberd: 12, spear: 8 };
Knight.TIRED_DMG = 0.6;
// play a sound event by name if src/audio.js has it, else a stand-in (fb: a function, or another event's name)
Knight.snd = (name, p, fb) => {
  if (typeof Audio2 === 'undefined') return;
  if (Audio2.EV && Audio2.EV[name]) return Audio2.play(name, p);
  if (typeof fb === 'string') return Audio2.play(fb, p);
  if (fb && Audio2.ready !== false) { try { if (Audio2.live_ && !Audio2.live_()) return; fb(); } catch (e) {} }
};
// the mail's rings, as the mail sheets have them (the helm's iron and his face are left alone)
Knight.MAIL = new Set([[25, 27, 31], [55, 58, 67], [85, 90, 102], [115, 122, 138], [141, 148, 158], [166, 172, 178]].map(([r, g, b]) => (r << 16) | (g << 8) | b));
// the steel of his armour, as the sheets have it (the weapons' own steel is a different set, so a blade never cracks)
Knight.STEEL = new Set([[138, 152, 178], [188, 198, 207], [222, 228, 234], [92, 102, 128], [113, 127, 149], [139, 151, 166], [59, 70, 92]].map(([r, g, b]) => (r << 16) | (g << 8) | b));       // the cursor on a body aims at that spot on it (false: every throw comes down on the ground under the cursor)

// ------------------------------------------------------------------ the thrown javelin
// It flies its arc (nothing steers it), and then it is one of: stuck in the ground where it came down; lying on the floor
// (it rang off a wall, or fell out of a body); or lodged in a body (then it is no longer in Game.javelins but in that
// body's `stuck` list, watched by a Lodged). On the ground it stays until the knight walks over it and takes it back.
class Javelin {
  constructor(p, A) {
    this.x = p.x; this.y = p.y; this.h = p.h; this.dir = p.dir; this.A = A;
    this.vx = p.vx; this.vy = p.vy; this.vh = p.vh; this.g = p.g;
    this.pierce = A.pierce || 1; this.hit = new Set(); this.stuck = false; this.loose = false; this.lying = false; this.t = 0; this.age = 0; this.frame = 0;
    this.ang = Math.atan2(this.vy - this.vh, this.vx); this.trail = [];
    this.seed = (Javelin.made = (Javelin.made || 0) + 1) * 1.37 % 3;          // (so they don't all glint together)
  }
  // The pack draws the javelin in 16 directions. In flight it turns smoothly through its arc, so it's drawn at its
  // exact angle instead (64 steps): built from the pack's own east-facing frame, one pixel-perfect line for the shaft
  // with its head and butt cap three wide and a 1 px outline, lit from the upper left like the pack's frames.
  static profile() {
    if (Javelin._prof) return Javelin._prof;
    const sh = Pack.javelin.sheet, fr = sh.frame(4, 0), d = fr.getContext('2d').getImageData(0, 0, sh.fw, sh.fh).data, fw = sh.fw, cy = sh.ay;
    const px = (x, y) => { const i = (y * fw + x) * 4; return d[i + 3] ? [d[i], d[i + 1], d[i + 2]] : null; };
    const ink = px(4, cy - 2) || [16, 12, 22], same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const side = (x, y) => { const c = px(x, y); return c && !same(c, ink) ? c : null; };
    const prof = []; let u0 = -1;
    for (let x = 0; x < fw; x++) {
      const c = side(x, cy); if (!c) continue;
      if (u0 < 0) u0 = x;
      const a = side(x, cy - 1), b = side(x, cy + 1);
      prof.push({ c, hi: a, lo: b });                                       // hi: the lit side (top in the east frame), lo: the shade
    }
    const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
    for (const q of prof) { q.c = rgb(q.c); q.hi = q.hi && rgb(q.hi); q.lo = q.lo && rgb(q.lo); }
    return (Javelin._prof = { prof, uc: sh.ax - u0, ink: rgb(ink), cache: {} });
  }
  // a canvas (56 x 56, the javelin's middle at 28,28) of the javelin pointing along screen angle a, shortened to k of its
  // length (lying on the ground and pointing up or down the screen, it is seen foreshortened; so is a shadow as the
  // javelin tips up). shadow: drawn flat in the shadow colour
  static sprite(a, shadow = false, k = 1) {
    const P = Javelin.profile(), n = 64, q = ((Math.round(a / TAU * n) % n) + n) % n, kq = Math.round(k * 4) / 4, key = q + (shadow ? 's' : 'j') + kq;
    if (P.cache[key]) return P.cache[key];
    const A = q / n * TAU, dx = Math.cos(A) * kq, dy = Math.sin(A) * kq, S = 56, C = 28, cv = makeCanvas(S, S), c = cv.getContext('2d');
    const grid = new Map(), put = (x, y, col) => { if (x >= 1 && y >= 1 && x < S - 1 && y < S - 1) grid.set(y * S + x, col); };
    const majX = Math.abs(dx) >= Math.abs(dy), N = P.prof.length;
    // the lit side: the perpendicular facing up-left, snapped to the minor axis so the three-wide parts stay crisp
    const nx = dy, ny = -dx, lit = (nx + ny) < 0 ? 1 : -1, ox = majX ? 0 : Math.sign(nx) * lit || 1, oy = majX ? Math.sign(ny) * lit || 1 : 0;
    const t0 = -P.uc, t1 = N - 1 - P.uc, m0 = majX ? dx : dy;
    const a0 = Math.round(t0 * m0), a1 = Math.round(t1 * m0), st = a1 >= a0 ? 1 : -1;
    for (let M = a0; M !== a1 + st; M += st) {
      const t = M / (m0 || 1e-6), u = clamp(Math.round(t + P.uc), 0, N - 1), pr = P.prof[u];
      const x = C + (majX ? M : Math.round(t * dx)), y = C + (majX ? Math.round(t * dy) : M);
      put(x, y, pr.c);
      if (pr.hi) put(x + ox, y + oy, pr.hi);
      if (pr.lo) put(x - ox, y - oy, pr.lo);
    }
    if (shadow) { c.fillStyle = 'rgba(20,18,32,0.38)'; for (const k_ of grid.keys()) c.fillRect(k_ % S, (k_ / S) | 0, 1, 1); }
    else {
      c.fillStyle = P.ink;
      for (const k_ of grid.keys()) { const x = k_ % S, y = (k_ / S) | 0; for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!grid.has((y + ey) * S + x + ex)) c.fillRect(x + ex, y + ey, 1, 1); }
      for (const [k_, col] of grid) { c.fillStyle = col; c.fillRect(k_ % S, (k_ / S) | 0, 1, 1); }
    }
    return (P.cache[key] = cv);
  }
  // what a javelin at ground (x,y), height h touches: the sprite's own pixels at that point on
  // screen, for bodies standing at about that depth. Horns are passed through.
  // Bodies are standing cylinders with height bands taken from the frame they're on: below the head
  // is body, the head's own height is a headshot, and above the body (horns) it flies over.
  static probe(G, x, y, h, skip) {
    let best = null;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable || (skip && skip.has(e))) continue;
      if (Math.hypot(e.x - x, (e.y - y) * 1.2) > e.r + 5) continue;       // a forgiving cylinder
      const B = e.P.sheet.bands(e.col, e.row), hh = h - e.z;
      if (hh > B.top + 1 || hh < -2) continue;
      const part = B.head && hh >= B.head[0] - 1 && hh <= B.head[1] + 1 ? 2 : 1;
      if (!best || e.y > best.e.y) best = { e, part };
    }
    return best;
  }
  // The body under a point on screen, if there is one: the nearest body whose own pixels (head or body; horns don't count)
  // are at (wx, wy), and how high up it that is. This is all "aiming at a body" means: the cursor is on it. No radius, no
  // nearest-enemy search.
  static under(G, wx, wy) {
    let best = null;
    for (const e of G.enemies) {
      if (e.dead || e.untargetable) continue;
      const p = e.P.sheet.partAt(e.col, e.row, Math.round(e.x), Math.round(e.y - e.z), wx, wy);
      if ((p === 1 || p === 2) && (!best || e.y > best.e.y)) best = { e, h: Math.max(0, e.y - wy) };
    }
    return best;
  }
  // does a javelin at ground (x,y), height h meet a wall? Dungeon walls stand to the roof; a cliff can be thrown over
  static wall(G, x, y, h) { return G.arena.solid(x, y) && (h < 30 || !!G.arena.dun); }
  update(dt, G) {
    this.t += dt;
    if (this.stuck || this.lying) return !this.taken(G);
    if (this.loose) return this.tumble(dt, G);
    const px = this.x, py = this.y - this.h, n = 4;
    for (let k = 0; k < n; k++) {
      const d = dt / n;
      this.x += this.vx * d; this.y += this.vy * d; this.vh -= this.g * d; this.h += this.vh * d;
      const hit = Javelin.probe(G, this.x, this.y, this.h, this.hit);
      if (hit) { const r = this.strike(G, hit.e, hit.part === 2); if (r === 'gone') return false; if (r === 'loose') return true; }
      const pb = typeof Props !== 'undefined' && this.h > 0 ? Props.at(G, this.x, this.y, this.h) : null;
      if (pb) {                                                  // a barrel or a crate in its way: it bursts; a heavy throw flies on through it
        pb.room.smash(G, pb.b, this.dir); Cam.shake(0.1);
        if (--this.pierce > 0) { this.vx *= 0.85; this.vy *= 0.85; }
        else { this.fall(this.dir, this.vx * 0.18, this.vy * 0.18, 45); return true; }
      }
      if (Javelin.wall(G, this.x, this.y, this.h)) { this.knock(G); return true; }
    }
    // pointing along its on-screen direction of travel (ground motion plus the change in height), at its exact angle
    this.ang = Math.atan2(this.vy - this.vh, this.vx);
    this.frame = ((Math.round((this.ang / DEG + 90) / 22.5) % 16) + 16) % 16;
    this.trail.unshift([px, py]); if (this.trail.length > 4) this.trail.pop();
    if (this.h <= 0) {
      this.h = 0; this.stuck = true; this.t = 0;
      // stuck in the ground: slanting steeply back along the way it came, point buried. Seen in 3/4 a javelin
      // that flew straight up the screen would otherwise stand bolt upright like a staff, point in the air.
      const hs = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / hs, uy = this.vy / hs;
      const th = clamp(Math.atan2(-this.vh, hs), 0.6, 1.15);
      const dx = ux * Math.cos(th), dy = uy * Math.cos(th) + Math.sin(th);          // on screen, toward the buried point
      let sa = Math.atan2(dy, dx);
      const lim = 14 * DEG, cx = Math.cos(sa);                                        // never dead vertical: at least 14 degrees off
      if (Math.abs(cx) < Math.sin(lim)) sa = Math.atan2((Math.sin(sa) < 0 ? -1 : 1) * Math.cos(lim), (cx === 0 ? (ux >= 0 ? 1 : -1) : Math.sign(cx)) * Math.sin(lim));
      this.sang = sa; this.ux = ux; this.uy = uy; this.th = th;
      FX.puff(this.x, this.y, 4, 20); Audio2.play('step', 1.6);
    }
    return true;
  }
  // On the ground (stuck or lying) it waits to be taken: the knight walks over it and has one more, if he has room.
  taken(G) {
    const P = G.player;
    if (++this.age % 45 === 0 && G.arena.blocked(this.x, this.y, 2)) Javelin.clear(G, this);     // (a door shut on it, a roof fell: it's moved to where he can reach)
    if (this.t < 0.25 || P.endless || P.spears >= P.maxSpears) return false;
    let x = this.x, y = this.y;
    if (this.lying) {                                              // anywhere along its length
      const f = Javelin.flat(this.ga), ux = Math.cos(f.a), uy = Math.sin(f.a), L = 20 * f.k, s = clamp((P.x - x) * ux + (P.y - y) * uy, -L, L);
      x += ux * s; y += uy * s;
    }
    if (Math.hypot(P.x - x, (P.y - y) * 1.25) > (this.lying ? 9 : 11)) return false;
    P.takeSpear(this.x, this.y); return true;
  }
  // a javelin lying flat and pointing along ground angle ga, as it is seen: its angle on screen and how much of its length shows
  static flat(ga) { const c = Math.cos(ga), s = Math.sin(ga) * 0.5; return { a: Math.atan2(s, c), k: Math.max(0.5, Math.hypot(c, s)) }; }
  // move it to the nearest floor the knight can stand on
  static clear(G, j) {
    for (let r = 0; r < 240; r += 3) for (let i = 0, n = Math.max(1, Math.ceil(r * 0.7)); i < n; i++) {
      const a = i / n * TAU, x = j.x + Math.cos(a) * r, y = j.y + Math.sin(a) * r;
      if (!G.arena.blocked(x, y, 5)) { j.x = x; j.y = y; return; }
    }
  }
  // let go of in mid air (off a wall, out of a body): it drops, clatters once and lies there. ga: the way it points along the ground
  fall(ga, vx, vy, vh, spin) {
    this.loose = true; this.stuck = false; this.ga = ga; this.vx = vx; this.vy = vy; this.vh = vh; this.trail.length = 0;
    this.spin = spin !== undefined ? spin : (rnd() < 0.5 ? -1 : 1) * rr(5, 9); this.bounced = false;
    return this;
  }
  static dropped(x, y, h, ga, vx, vy, vh, spin) { return new Javelin({ x, y, h, dir: ga, vx: 0, vy: 0, vh: 0, g: 0 }, {}).fall(ga, vx, vy, vh, spin); }
  // it meets a wall: sparks, steel ringing on stone, and it falls to the floor at the wall's foot
  knock(G) {
    FX.spark(this.x, this.y - this.h, this.dir + Math.PI, 6, 130); Audio2.play('clang', 1.2); Cam.shake(0.08);
    const hs = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / hs, uy = this.vy / hs;
    for (let k = 0; k < 300 && G.arena.blocked(this.x, this.y, 5); k++) { this.x -= ux * 2; this.y -= uy * 2; }
    if (G.arena.blocked(this.x, this.y, 5)) Javelin.clear(G, this);
    const side = rr(-0.7, 0.7), back = this.dir + Math.PI + side, v = rr(26, 44);
    this.fall(this.dir, Math.cos(back) * v, Math.sin(back) * v, Math.max(40, this.vh * 0.2 + 60));
  }
  tumble(dt, G) {
    this.vh -= 520 * dt; this.h += this.vh * dt; this.ga += this.spin * dt;
    const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
    if (!G.arena.blocked(nx, ny, 4)) { this.x = nx; this.y = ny; } else { this.vx *= -0.3; this.vy *= -0.3; }
    if (this.h > 0) return true;
    this.h = 0;
    if (!this.bounced && this.vh < -60) {                          // one clattering bounce
      this.bounced = true; this.vh *= -0.32; this.vx *= 0.5; this.vy *= 0.5; this.spin *= 0.35;
      Audio2.noiseBurst({ dur: 0.05, f0: 2100, f1: 800, q: 3, vol: 0.2, verb: 0.15 }); Audio2.tone({ dur: 0.07, f0: 1500, f1: 1100, type: 'triangle', vol: 0.04, verb: 0.3 });
      FX.puff(this.x, this.y, 2, 16);
      return true;
    }
    this.loose = false; this.lying = true; this.t = 0; this.vx = this.vy = this.vh = 0;
    const s = Math.sin(this.ga), c = Math.cos(this.ga);            // it comes to rest more across the screen than up it, so it reads as lying down
    if (Math.abs(s) > 0.8) this.ga = Math.atan2(Math.sign(s) * 0.8, (c < 0 ? -1 : 1) * 0.6);
    if (G.arena.blocked(this.x, this.y, 5)) Javelin.clear(G, this);
    Audio2.noiseBurst({ dur: 0.04, f0: 1500, f1: 600, q: 3, vol: 0.12, verb: 0.1 });
    return true;
  }
  // 'gone': it stays in the body. 'loose': it has dropped out at the body's feet. 'on': through, and flying on
  strike(G, e, head) {
    this.hit.add(e);
    const A = Object.assign({}, this.A, { death: 'impale', weapon: 'spear', z: Math.max(4, this.h) });
    // (a normal throw runs clean through a body about one time in three and flies on; otherwise it lodges)
    if (this.pierce <= 1 && !this.ran && !e.boss && rnd() < 0.32) { this.pierce = 2; this.ran = true; }
    const last = this.pierce <= 1, hs = Math.hypot(this.vx, this.vy) || 1, sa = Math.atan2(this.vy - this.vh * 0.5, this.vx);
    if (head) {
      // a headshot: one-shots anything but a boss (bosses take 2.5x). It usually goes clean through the skull and the body
      // drops whole; now and then it takes the head off
      A.headshot = true; A.heavy = true; A.stop = (A.stop || 0) + 5; A.kb = Math.max(A.kb, 380); A.shake = 0.6;
      if (e.boss) A.dmg = Math.round(A.dmg * 2.5); else { A.dmg = Math.max(A.dmg, e.hp + 1); if (rnd() < 0.05) A.style = 'decap'; }
      FX.ring(e.x, e.y - this.h, 2, 14, 0.2, '#ffe2c0'); FX.spark(e.x, e.y - this.h, this.dir, 10, 240);
      Light.flash(e.x, e.y - this.h, 40, '200,170,150', 0.12); Audio2.play('hitHeavy'); G.slow = Math.max(G.slow, 0.18);
    }
    // it lands like a thrown weight: the body is driven back off its feet, and the javelin either stays in it (the last body
    // it meets) or bursts out through its back and flies on (a heavy throw runs through up to three)
    const hz = clamp(this.h - e.z, 4, (e.height || 30) - 2);
    const st = e.stickAt ? e.stickAt(clamp(this.x - e.x, -4, 4), hz, sa) : { dx: Math.round(clamp(this.x - e.x, -4, 4)), h: Math.round(hz), a: sa, over: Math.sin(sa) < 0.25 };
    const lodge = last && A.style !== 'decap' && !(e.stuck && e.stuck.length >= 4);
    if (lodge) { e.stuck = e.stuck || []; e.stuck.push(st); }
    const killed = G.hitEnemy(G.player, e, A, this.dir, this.dir);
    if (!killed && e.mass < 50 && e.interruptible()) { e.vz = Math.max(e.vz || 0, 70); e.stagger(0.5); }
    FX.ring(e.x, e.y - hz, 2, 11, 0.16, '#ffe9d0'); FX.puff(e.x, e.y, 4, 40, this.dir, '#6a5c56');
    Blood.spray(e.x, e.y, hz, this.dir, 0.22, last ? 16 : 34, last ? 240 : 330, { vzMin: 20, vzMax: 80 });   // out through the back
    if (!last) { Blood.mistPuff(e.x, e.y, hz, this.dir, 6); this.vx *= 0.82; this.vy *= 0.82; Audio2.play('gore', 1.2); }
    if (--this.pierce > 0) return 'on';
    if (lodge) { G.hazards.push(new Lodged(e, st)); return 'gone'; }
    // it took the head clean off (or the body is already full of them): it carries on a little and drops
    this.fall(this.dir, this.vx * 0.22, this.vy * 0.22, 50);
    return 'loose';
  }
  // every javelin lodged in a body comes out and drops by it (the body died some way that leaves no corpse to carry them)
  static spill(G, e) {
    e.spearsOut = true;
    for (const s of e.stuck || []) Javelin.fallFrom(G, e, e.stuckNow ? e.stuckNow(s) : s);
    e.stuck = null;
  }
  // one javelin dropping out of a wound (s: {dx, h, a} as the body's stuckNow gives it)
  static fallFrom(G, e, s) {
    const back = 15, a = s.a, x = e.x + s.dx - Math.cos(a) * back, h = Math.max(2, (e.z || 0) + s.h + Math.sin(a) * back);
    const out = Math.atan2(Math.sin(a) * 2, Math.cos(a)) + Math.PI + rr(-0.6, 0.6), v = rr(14, 30);
    G.javelins.push(Javelin.dropped(x, e.y + 1, h, Math.atan2(Math.sin(a) * 2, Math.cos(a)), Math.cos(out) * v, Math.sin(out) * v * 0.6, rr(20, 50)));
  }
  // a javelin stuck in a body, drawn at the wound (x, y on screen): the shaft standing out the way it came, the head buried
  static drawStuckIn(c, s, x, y) {
    const P = Javelin.profile(), tip = P.prof.length - 1 - P.uc, bury = 9, fx = Math.cos(s.a), fy = Math.sin(s.a), R = 60;
    c.save();
    const px = -fy, py = fx, ex = x + fx * 1, ey = y + fy * 1;                       // keep what's behind the wound (a little past it)
    c.beginPath(); c.moveTo(ex + px * R, ey + py * R); c.lineTo(ex - px * R, ey - py * R);
    c.lineTo(ex - px * R - fx * R, ey - py * R - fy * R); c.lineTo(ex + px * R - fx * R, ey + py * R - fy * R); c.closePath(); c.clip();
    c.drawImage(Javelin.sprite(s.a), Math.round(x + fx * (bury - tip)) - 28, Math.round(y + fy * (bury - tip)) - 28);
    c.restore();
    c.fillStyle = '#5a0c10'; c.fillRect(Math.round(x) - 1, Math.round(y), 2, 2);    // the wound
  }
  // the hint that it can be taken: now and then a small glint runs out and back at (x, y)
  static glint(c, x, y, seed) {
    const ph = (Game.time + seed) % 2.6; if (ph > 0.32) return;
    const k = ph / 0.32, R = k < 0.3 ? 1 : k < 0.65 ? 2 : 1; x = Math.round(x); y = Math.round(y);
    c.fillStyle = '#e8dcc0'; c.fillRect(x - R, y, R * 2 + 1, 1); c.fillRect(x, y - R, 1, R * 2 + 1);
    c.fillStyle = '#ffffff'; c.fillRect(x, y, 1, 1);
  }
  // the shadow lies along its path on the ground, shorter as the javelin tips up or down
  drawShadow(c) {
    if (this.stuck) return;
    if (this.loose || this.lying) { const f = Javelin.flat(this.ga); c.drawImage(Javelin.sprite(f.a, true, f.k), Math.round(this.x) - 28, Math.round(this.y) - 27); return; }
    const hs = Math.hypot(this.vx, this.vy), k = Math.max(0.5, hs / (Math.hypot(hs, this.vh) || 1));
    c.drawImage(Javelin.sprite(Math.atan2(this.vy, this.vx), true, k), Math.round(this.x) - 28, Math.round(this.y) - 28);
  }
  draw(c) {
    if (this.loose || this.lying) {
      // off a wall or out of a body: turning as it drops, then lying flat (a line of shadow under it)
      const f = Javelin.flat(this.ga), x = Math.round(this.x), y = Math.round(this.y - this.h) - 1;
      c.drawImage(Javelin.sprite(f.a, false, f.k), x - 28, y - 28);
      if (this.lying) { const P = Javelin.profile(), d = (P.prof.length - 1 - P.uc - 5) * f.k; Javelin.glint(c, x + Math.cos(f.a) * d, y + Math.sin(f.a) * d, this.seed); }
      return;
    }
    if (!this.stuck) {
      const x = Math.round(this.x), y = Math.round(this.y - this.h), P = Javelin.profile();
      // a faint streak of disturbed air off the butt, along the way it came
      const ca = Math.cos(this.ang), sa = Math.sin(this.ang), bx = this.x - ca * P.uc, by = this.y - this.h - sa * P.uc;
      const pts = [[bx, by]].concat(this.trail.map(([tx, ty]) => [tx - ca * P.uc, ty - sa * P.uc]));
      c.fillStyle = '#d6ccb8';
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
        for (let j = 0; j < L; j++) { const f = (i + j / L) / (pts.length - 1); c.globalAlpha = 0.3 * (1 - f); c.fillRect(Math.round(lerp(x0, x1, j / L)), Math.round(lerp(y0, y1, j / L)), 1, 1); }
      }
      c.globalAlpha = 1;
      c.drawImage(Javelin.sprite(this.ang), x - 28, y - 28);
      return;
    }
    // stuck: point and head well into the ground (clipped away), a stub of shaft standing out behind it, its shadow
    // laid along the ground back toward the thrower, and a scuff of dirt where it went in. It stays until it is taken.
    const a = this.sang, fx = Math.cos(a), fy = Math.sin(a), gx = Math.round(this.x), gy = Math.round(this.y), bury = 19;
    const Lv = 26 * Math.cos(this.th);
    c.globalAlpha = 0.32; c.fillStyle = '#0c0608';
    for (let k = 0; k <= Lv; k++) { const sx = Math.round(gx - this.ux * k), sy = Math.round(gy - this.uy * k); c.fillRect(sx, sy, 1, 2); }
    c.globalAlpha = 0.75; c.fillStyle = '#1c130f'; c.fillRect(gx - 2, gy, 5, 1); c.fillRect(gx - 1, gy - 1, 3, 1);
    c.fillStyle = '#5a4434'; c.fillRect(gx + 2, gy - 1, 1, 1); c.fillRect(gx - 3, gy + 1, 1, 1);
    c.globalAlpha = 1;
    c.save();
    const px = -fy, py = fx, R = 80;                                               // the half of the screen behind the entry point
    c.beginPath(); c.moveTo(gx + px * R, gy + py * R); c.lineTo(gx - px * R, gy - py * R);
    c.lineTo(gx - px * R - fx * R, gy - py * R - fy * R); c.lineTo(gx + px * R - fx * R, gy + py * R - fy * R); c.closePath(); c.clip();
    const P = Javelin.profile(), tip = P.prof.length - 1 - P.uc;                     // middle to point
    c.drawImage(Javelin.sprite(a), Math.round(gx + fx * (bury - tip)) - 28, Math.round(gy + fy * (bury - tip)) - 28);
    c.restore();
    Javelin.glint(c, gx - fx * (P.prof.length - 2 - bury), gy - fy * (P.prof.length - 2 - bury), this.seed);    // on the butt cap
  }
}
Javelin.BOSS_HOLD = 6;      // seconds a boss carries a javelin before it works loose (a boss is a long fight: the knight gets his javelins back)

// A javelin lodged in a living body: it is drawn by the body (Enemy.drawStuck) and goes down with the corpse (the body's
// death bakes it into the falling body: Gore.withJavelins; see src/spear.js for taking it back off the corpse). This
// watches for the other ends: the body dying some way that leaves no corpse holding it (cut apart, burst, popped), when
// the javelin drops to the floor there; and a boss shaking it loose after a while.
class Lodged {
  constructor(e, s) { this.e = e; this.s = s; this.t = 0; this.y = 0; }
  update(dt, G) {
    const e = this.e; this.t += dt;
    if (e.dead) { if (!e.spearsOut) Javelin.spill(G, e); return false; }
    if (!e.stuck || !e.stuck.includes(this.s) || !G.enemies.includes(e)) return false;
    if (e.boss && this.t > Javelin.BOSS_HOLD) {
      e.stuck.splice(e.stuck.indexOf(this.s), 1);
      Javelin.fallFrom(G, e, e.stuckNow ? e.stuckNow(this.s) : this.s); FX.puff(e.x, e.y, 2, 20);
      return false;
    }
    return true;
  }
  draw() {}
}

// ------------------------------------------------------------------ HIS DEATH
// The knight dies on his own frames (sprites/knight/death/, rendered by source/make_knight.py with KNIGHT_DEATH=1 for each
// look): four ways down, in all eight facings, chosen by what killed him (src/ui.js decides: UI.die):
//   front   struck down: he reels back a step, his knees go, he drops onto them, sways, and falls on his face
//   thrown  a great blow takes him off his feet: through the air, onto his back with a thud, over his shoulders, still on his face
//   burn    flame or bile: hands to his helm, he folds and sinks, catches himself on his hands, curls up; he blackens and smokes
//   crush   the crusher or the falling stone: he buckles and is driven flat in a burst of blood
// His weapon is not in those frames: it leaves his hand as its own sprite, tumbles, clatters and lies where it fell (DroppedArm).
// Blood pools out from under him once he is down, a last breath of dust leaves his helm, and the body stays.
const KnightDeath = {
  // the frame each way he lies flat on the floor from (the pool starts there), and the keys where he hits the floor
  LIE: { front: 7, thrown: 3, burn: 6, crush: 1 },
  HITS: { front: { 3: 0.5, 7: 1 }, thrown: { 3: 1.1, 6: 0.6 }, burn: { 3: 0.4, 5: 0.4, 6: 0.6 }, crush: { 1: 0.8, 2: 1 } },
  UPRIGHT: { front: 4, thrown: -1, burn: 3, crush: 0 },
  BLEED: { front: 1, thrown: 1, burn: 0.35, crush: 1.7 },
  ok() { return typeof Pack !== 'undefined' && !!Pack.ok && !!this.pack(); },
  pack() {
    if (this._p !== undefined) return this._p;
    const j = Pack.J('knight/death/knight_death.json'); if (!j) return (this._p = null);
    const sheets = {}; for (const look in j.images) { const im = Pack.I('knight/death/' + j.images[look]); if (im) sheets[look] = new Sheet(im, j.frame.w, j.frame.h, j.feet.x, j.feet.y); }
    if (!sheets.plate) return (this._p = null);
    const anim = {}; for (const k in j.animations) anim[k] = new Anim(j.animations[k]);
    const dj = j.dropped, di = dj && Pack.I('knight/death/' + dj.image);
    return (this._p = { j, sheets, anim, meta: j.frames, dropped: di ? new Sheet(di, dj.frame.w, dj.frame.h, dj.frame.w / 2, dj.frame.h / 2) : null, rows: dj ? dj.rows : [] });
  },
  // P: the knight; ang: the way the killing blow drove him (from what struck him toward him); kind: front | thrown | burn | crush
  start(G, P, ang, kind) {
    const K = this.pack(); if (!K || !K.anim[kind]) return false;
    const face = kind === 'burn' || kind === 'crush' ? (P.state === 'roll' ? P.moveDir : P.aim) : ang + Math.PI;
    const D = P.dying = { kind, t: 0, rt: 0, row: rowOf(face), ang, x0: P.x, y0: P.y, z: 0, vz: 0, last: -1, rest: -1, pool: 0, armed: true, char: 0, smokeT: 0, breath: false };
    D.sheet = K.sheets[P.armour] || K.sheets.plate; D.an = K.anim[kind];
    D.air = kind === 'thrown' ? D.an.start(3) : 0;                       // (thrown: up and back until his back hits the floor)
    if (kind === 'thrown') { const tv = D.air || 0.24; D.vz = 0.5 * 520 * tv; D.vx = Math.cos(ang) * 44 / tv; D.vy = Math.sin(ang) * 30 / tv; }
    else if (kind === 'front') { D.vx = Math.cos(ang) * 26; D.vy = Math.sin(ang) * 18; }
    else { D.vx = Math.cos(ang) * 10; D.vy = Math.sin(ang) * 7; }
    P.vx = P.vy = 0; P.z = 0;
    if (kind === 'crush') this.crushBurst(G, P);
    if (kind === 'burn') { Light.flash(P.x, P.y - 14, 50, '255,140,60', 0.16); FX.ember(P.x, P.y - 18, 14, 40); }
    return true;
  },
  meta(D, i) { const K = this.pack(); return K.meta[ROWS[D.row] + '/' + D.kind + i]; },
  // a frame point (from the JSON) in the world: its ground point, and its height
  at(P, m) { const D = P.dying; return { x: P.x + m[0] - 48, y: P.y + m[1] - 72 + (m[2] || 0), h: (m[2] || 0) + D.z }; },
  index(D) { return D.an.index(D.t); },
  update(G, P, dt) {
    const D = P.dying; if (!D) return;
    // his own clock: slowed in the first moments of the blow (the world is in slow motion), then at speed
    D.rt += dt; const k = lerp(0.5, 1, clamp(D.rt / 0.7, 0, 1)); D.t += dt * k;
    const A = G.arena, i = this.index(D), sdt = dt * k;
    // carried by the blow: across the floor (and, thrown, through the air), stopping against walls
    if (D.vx || D.vy) {
      const fr = D.kind === 'thrown' ? (D.z > 0 ? 1 : Math.pow(0.02, sdt)) : Math.pow(D.kind === 'front' && i < 2 ? 0.2 : 0.004, sdt);
      const col = A.move(P, D.vx * sdt, D.vy * sdt, 4); if (col.hitX) D.vx *= -0.2; if (col.hitY) D.vy *= -0.2;
      D.vx *= fr; D.vy *= fr; if (Math.hypot(D.vx, D.vy) < 2) D.vx = D.vy = 0;
      if (D.kind === 'thrown' && D.z <= 0 && i >= 3 && D.t > D.air + 0.02 && !D.slid) { D.slid = true; D.vx *= 0.35; D.vy *= 0.35; }
    }
    if (D.kind === 'thrown' && (D.z > 0 || D.vz > 0)) { D.vz -= 520 * sdt; D.z = Math.max(0, D.z + D.vz * sdt); if (D.z <= 0) D.vz = 0; }
    // each new key: the weapon leaving his hand, the body meeting the floor
    if (i !== D.last) { for (let q = D.last + 1; q <= i; q++) this.key(G, P, D, q); D.last = i; }
    if (D.rest < 0 && D.t >= D.an.total) D.rest = D.t;
    // the pool: once he is down, blood spreads out from under him (a little from a burned man), fresh for a while, then slower
    const lie = i >= this.LIE[D.kind] && D.z <= 0;
    if (lie && typeof Blood !== 'undefined' && Blood.floor) {
      D.pool += dt; const m = this.meta(D, i).pool, x = P.x + m[0] - 48, y = P.y + m[1] - 72;
      const rate = this.BLEED[D.kind] * clamp(1.4 - D.pool * 0.16, 0.12, 1.4), R = Math.min(9, 2 + D.pool * 2.2);
      for (let n = 0; n < 3; n++) if (rnd() < dt * 26 * rate) { const a = rr(0, TAU), r = Math.sqrt(rnd()) * R; Blood.floor.deposit(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, rr(0.35, 0.8) * rate, Blood.time); }
    }
    // burned: he blackens as he goes down, and smokes for a long while after (embers early on)
    if (D.kind === 'burn') {
      D.char = Math.min(0.62, D.char + dt * 0.45);
      if ((D.smokeT -= dt) <= 0) {
        D.smokeT = D.rt < 2 ? 0.05 : D.rt < 6 ? 0.12 : 0.3;
        const c = this.at(P, this.meta(D, i).chest);
        if (D.rt < 9) {
          FX.puff(c.x + rr(-4, 4), c.y, 1, 6, -Math.PI / 2, rnd() < 0.5 ? '#2a2628' : '#3c3638');
          const p = FX.dust[FX.dust.length - 1]; if (p) { p.z = c.h + rr(0, 4); p.vz = rr(14, 26); p.r = rr(1.6, 3.2); p.life = p.max = rr(0.9, 1.6); p.vx *= 0.4; p.vy *= 0.3; }
          if (D.rt < 2.5 && rnd() < 0.4) FX.ember(c.x + rr(-5, 5), c.y - c.h - rr(0, 4), 1, 16);
        }
      }
    }
    // the last breath: a thin pale puff from his helm a beat after he has gone still
    if (D.rest >= 0 && !D.breath && D.t > D.rest + 0.55 && D.kind !== 'crush') {
      D.breath = true; const h = this.at(P, this.meta(D, i).head), g = this.meta(D, i).headG;
      for (let n = 0; n < 3; n++) { FX.puff(P.x + g[0] - 48 + rr(-1, 1), P.y + g[1] - 72, 1, 8, rr(0, TAU), '#b4aebe'); const p = FX.dust[FX.dust.length - 1]; if (p) { p.z = Math.max(1, h.h - 1); p.vz = rr(3, 7); p.life = p.max = rr(0.7, 1.1); p.r = rr(1.2, 2); } }
      Audio2.play('breath', 0.4);
    }
  },
  key(G, P, D, q) {
    // the weapon: it slips from his hand as his knees go (front), is flung (thrown), let fall (burn), knocked away (crush)
    const drop = { front: 1, thrown: 0, burn: 0, crush: 0 }[D.kind];
    if (q === drop && D.armed) { D.armed = false; this.dropArm(G, P, D, q); }
    const hit = this.HITS[D.kind][q]; if (!hit) return;
    const m = this.meta(D, q), c = this.at(P, m.chest), pl = m.pool, gx = P.x + pl[0] - 48, gy = P.y + pl[1] - 72;
    FX.puff(gx, gy, Math.round(5 + hit * 6), 24 + hit * 18, null, '#6a6470');
    Cam.shake(0.12 + hit * 0.18); if (hit >= 1) Cam.kick(D.ang, 2);
    Audio2.play('step', 0.5 + hit * 0.4); Audio2.play(P.armour === 'leather' ? 'leatherStep' : P.armour === 'plate' ? 'plate' : 'mail', 0.7);
    if (hit >= 0.6) { Audio2.play('slam', 0.25 + hit * 0.2); if (D.kind !== 'burn') Audio2.play('clang', 0.25); }
    if (D.kind !== 'burn' && typeof Blood !== 'undefined') {
      Blood.splat(gx + rr(-2, 2), gy, 1.6 * hit);
      for (let n = 0; n < 6 * hit; n++) Blood.drop(c.x, c.y, Math.max(2, c.h), rr(-50, 50), rr(-30, 30), rr(40, 90), rr(0.2, 0.45));
    }
  },
  dropArm(G, P, D, q) {
    const K = this.pack(); if (!K.dropped) return;
    const w = P.weapon, row = K.rows.indexOf(w); if (row < 0 || (w === 'spear' && !(P.spears > 0))) return;
    const m = this.meta(D, q).hand, h = this.at(P, m), a = D.ang, s = D.kind === 'thrown' ? 1 : D.kind === 'crush' ? 0.8 : 0.35;
    const side = (rnd() < 0.5 ? -1 : 1) * rr(0.4, 1.2), dir = D.kind === 'front' ? a + Math.PI + side : a + side * 0.6;
    G.hazards.push(new DroppedArm(K.dropped, row, h.x, h.y, Math.max(4, h.h), Math.cos(dir) * 90 * s + rr(-10, 10), Math.sin(dir) * 60 * s, rr(60, 110) * (0.6 + s * 0.6), rr(-1, 1) * (8 + 14 * s)));
  },
  crushBurst(G, P) {
    Blood.spray(P.x, P.y, 6, rr(0, TAU), Math.PI, 70, 220, { vzMin: 30, vzMax: 120 }); Blood.mistPuff(P.x, P.y, 8, 0, 14, 80);
    for (let k = 0; k < 7; k++) Gore.chunk(P.x, P.y, 6, rr(0, TAU), rr(50, 160), { bleed: 0.8 });
    Gore.chunk(P.x, P.y, 6, rr(0, TAU), rr(60, 120), { bone: true, bleed: 0.3 });
    for (let k = 0; k < 6; k++) Blood.splat(P.x + rr(-12, 12), P.y + rr(-6, 6), rr(1.5, 3));
    Audio2.play('gore'); Audio2.play('splat');
  },
  drawShadow(c, P) {
    const D = P.dying; if (!D) return;
    const i = this.index(D), up = i <= this.UPRIGHT[D.kind] || D.z > 0;
    if (!up) return;
    c.globalAlpha = D.z > 0 ? clamp(1 - D.z / 40, 0.3, 1) : 1; Pack.knightShadow.draw(c, 0, 0, P.x, P.y); c.globalAlpha = 1;
  },
  draw(c, P) {
    const D = P.dying; if (!D) return;
    const S = D.sheet, col = D.an.col(D.t), x = P.x, y = P.y - D.z;
    S.draw(c, col, D.row, x, y);
    if (D.char > 0.01) S.draw(c, col, D.row, x, y, { tint: '#140c0e', alpha: D.char });
  },
  // where the camera and the dark settle: the middle of the body as it lies
  centre(P) { const D = P.dying; if (!D) return { x: P.x, y: P.y }; const m = this.meta(D, this.index(D)).chest; return { x: P.x + m[0] - 48, y: P.y + m[1] - 72 - D.z }; },
};

// his weapon, fallen from his hand: it turns over as it falls, rings off the floor once or twice, and lies there
class DroppedArm {
  constructor(sheet, row, x, y, z, vx, vy, vz, spin) {
    Object.assign(this, { sheet, row, x, y, z, vx, vy, vz, spin, a: 180 + rr(-35, 35), bounces: 0, rest: false, t: 0 });      // (hanging from his hand as it goes)
  }
  update(dt, G) {
    if (G.slow > 0 && G.player && !G.player.alive) dt /= G.slowScale || 1;          // (it falls at speed while the world is slowed round his death)
    this.t += dt; if (this.rest) return true;
    this.vz -= 520 * dt; this.z += this.vz * dt; this.a += this.spin * 22.5 * dt * 2;
    const col = G.arena.move(this, this.vx * dt, this.vy * dt, 2); if (col.hitX) this.vx *= -0.4; if (col.hitY) this.vy *= -0.4;
    if (this.z <= 0) {
      this.z = 0;
      if (this.vz < -50 && this.bounces < 2) {
        this.bounces++; this.vz = -this.vz * 0.32; this.vx *= 0.55; this.vy *= 0.55; this.spin *= 0.4;
        Audio2.play('clang', this.bounces === 1 ? 0.7 : 0.4); Audio2.play('drop', 0.6); FX.spark(this.x, this.y, -Math.PI / 2, 3, 70); FX.puff(this.x, this.y, 2, 14);
      } else {
        this.vz = 0; this.vx *= Math.pow(0.002, dt); this.vy *= Math.pow(0.002, dt); this.spin *= Math.pow(0.001, dt);
        if (Math.hypot(this.vx, this.vy) < 3) { this.rest = true; let a = ((Math.round(this.a / 22.5) * 22.5) % 360 + 360) % 360; if (a % 180 < 30 || a % 180 > 150) a += a % 180 < 90 ? 45 : -45; this.a = a; }    // (never lying straight up the screen: that reads as stuck upright in the floor)
      }
    }
    return true;
  }
  draw(c) {
    const k = ((Math.round(this.a / 22.5) % 16) + 16) % 16, x = Math.round(this.x), y = Math.round(this.y - this.z);
    if (this.z > 1) { c.globalAlpha = 0.35; this.sheet.draw(c, k, this.row, x, Math.round(this.y), { tint: '#0c080e' }); c.globalAlpha = 1; }
    else { c.globalAlpha = 0.45; this.sheet.draw(c, k, this.row, x, y + 1, { tint: '#0c080e' }); c.globalAlpha = 1; }
    this.sheet.draw(c, k, this.row, x, y);
  }
}
