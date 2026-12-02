// WEAPONS, RELICS, PICKUPS, CHESTS
'use strict';

// Arc angles are relative to aim. wind/act/rec in seconds.
const WEAPON_DEFS = {
  sword: {
    name: 'Arming Sword', art: 'sword', reach: 25, poise: 1,
    combo: [
      { from: -1.75, to: 1.35, wind: 0.07, act: 0.075, rec: 0.2, dmg: 11, kb: 95, lunge: 125, shake: 0.16, stop: 3 },
      { from: 1.55, to: -1.55, wind: 0.06, act: 0.075, rec: 0.2, dmg: 11, kb: 95, lunge: 125, shake: 0.16, stop: 3 },
      { from: -2.5, to: 2.1, wind: 0.13, act: 0.1, rec: 0.34, dmg: 19, kb: 230, lunge: 190, shake: 0.32, stop: 6, big: true },
    ],
    heavy: { from: -2.9, to: 2.9, wind: 0.3, act: 0.15, rec: 0.42, dmg: 30, kb: 280, lunge: 160, shake: 0.5, stop: 8, big: true, reach: 30 },
  },
  greatsword: {
    name: 'Zweihander', art: 'greatsword', reach: 34, poise: 2, slow: 0.82,
    combo: [
      { from: -2.0, to: 1.5, wind: 0.16, act: 0.11, rec: 0.3, dmg: 22, kb: 180, lunge: 110, shake: 0.3, stop: 5, big: true },
      { from: 1.7, to: -1.7, wind: 0.14, act: 0.11, rec: 0.3, dmg: 22, kb: 180, lunge: 110, shake: 0.3, stop: 5, big: true },
      { from: -3.0, to: 3.2, wind: 0.24, act: 0.17, rec: 0.48, dmg: 36, kb: 320, lunge: 160, shake: 0.55, stop: 9, big: true },
    ],
    heavy: { from: -3.1, to: 3.1, wind: 0.42, act: 0.2, rec: 0.5, dmg: 52, kb: 360, lunge: 140, shake: 0.7, stop: 11, big: true, reach: 38 },
  },
  axe: {
    name: 'Bearded Axe', art: 'axe', reach: 24, poise: 2,
    combo: [
      { from: -1.9, to: 1.3, wind: 0.1, act: 0.08, rec: 0.24, dmg: 15, kb: 120, lunge: 120, shake: 0.22, stop: 4, bleed: 0.5 },
      { from: -2.6, to: 1.9, wind: 0.16, act: 0.1, rec: 0.36, dmg: 26, kb: 260, lunge: 170, shake: 0.4, stop: 7, big: true, bleed: 1 },
    ],
    heavy: { from: -2.8, to: 2.8, wind: 0.34, act: 0.16, rec: 0.44, dmg: 40, kb: 300, lunge: 150, shake: 0.6, stop: 9, big: true, reach: 28, bleed: 1 },
  },
  spear: {
    name: 'Pilgrim Spear', art: 'spear', reach: 40, poise: 1, thrust: true,
    combo: [
      { thrust: true, wind: 0.07, act: 0.08, rec: 0.18, dmg: 10, kb: 120, lunge: 150, shake: 0.14, stop: 3 },
      { thrust: true, wind: 0.07, act: 0.08, rec: 0.18, dmg: 10, kb: 120, lunge: 150, shake: 0.14, stop: 3 },
      { from: -2.2, to: 2.2, wind: 0.13, act: 0.12, rec: 0.32, dmg: 18, kb: 220, lunge: 120, shake: 0.3, stop: 6, big: true },
    ],
    heavy: { thrust: true, wind: 0.3, act: 0.14, rec: 0.4, dmg: 34, kb: 340, lunge: 330, shake: 0.5, stop: 8, big: true, reach: 46 },
  },
  cleaver: {
    name: 'Hellforged Cleaver', art: 'cleaver', reach: 26, poise: 1, demonic: true,
    combo: [
      { from: -1.6, to: 1.4, wind: 0.05, act: 0.07, rec: 0.16, dmg: 12, kb: 90, lunge: 140, shake: 0.18, stop: 3, burn: 0.3 },
      { from: 1.5, to: -1.5, wind: 0.05, act: 0.07, rec: 0.16, dmg: 12, kb: 90, lunge: 140, shake: 0.18, stop: 3, burn: 0.3 },
      { from: -1.8, to: 1.6, wind: 0.05, act: 0.07, rec: 0.16, dmg: 12, kb: 90, lunge: 140, shake: 0.18, stop: 3, burn: 0.3 },
      { from: -2.7, to: 2.4, wind: 0.12, act: 0.1, rec: 0.32, dmg: 22, kb: 240, lunge: 180, shake: 0.35, stop: 6, big: true, burn: 1 },
    ],
    heavy: { from: -2.9, to: 2.9, wind: 0.28, act: 0.15, rec: 0.4, dmg: 34, kb: 280, lunge: 160, shake: 0.55, stop: 8, big: true, reach: 30, burn: 1 },
  },
};

const TIERS = [
  { name: 'Rusted', col: 'b1', mul: 1.0, affixes: 0 },
  { name: 'Tempered', col: 'u2', mul: 1.25, affixes: 1 },
  { name: 'Hallowed', col: 'g3', mul: 1.55, affixes: 2 },
  { name: 'Accursed', col: 'x4', mul: 1.9, affixes: 3 },
];
const AFFIXES = {
  bleed: { name: 'Serrated', desc: 'HITS CAUSE BLEEDING' },
  burn: { name: 'Smoldering', desc: 'HITS IGNITE DEMONS' },
  leech: { name: 'Thirsting', desc: 'HEAL ON KILL' },
  crit: { name: 'Keen', desc: '+20% CRIT CHANCE' },
  swift: { name: 'Swift', desc: 'FASTER ATTACKS' },
  brutal: { name: 'Brutal', desc: '+25% DAMAGE' },
};

function rollWeapon(depth, forceTier) {
  const bases = depth >= 2 ? ['sword', 'greatsword', 'axe', 'spear', 'cleaver'] : ['sword', 'greatsword', 'axe', 'spear'];
  const base = bases[Math.floor(Math.random() * bases.length)];
  let tier = forceTier;
  if (tier === undefined) {
    const r = Math.random() + depth * 0.08;
    tier = r > 1.05 ? 3 : r > 0.78 ? 2 : r > 0.38 ? 1 : 0;
  }
  const keys = Object.keys(AFFIXES);
  const aff = [];
  const n = TIERS[tier].affixes;
  while (aff.length < n) { const k = keys[Math.floor(Math.random() * keys.length)]; if (!aff.includes(k)) aff.push(k); }
  return { base, tier, affixes: aff };
}
function weaponName(w) {
  const d = WEAPON_DEFS[w.base];
  const pre = w.affixes.length ? AFFIXES[w.affixes[0]].name + ' ' : '';
  return (TIERS[w.tier].name + ' ' + pre + d.name).toUpperCase();
}

const RELIC_DEFS = {
  locket: { name: 'Bloodied Locket', desc: 'HEAL 4 ON EVERY KILL' },
  cinder: { name: 'Cinder Heart', desc: 'HITS MAY SET DEMONS ABLAZE' },
  boots: { name: "Pilgrim's Treads", desc: 'FASTER ROLLS, SWIFTER STRIDE' },
  eye: { name: "Witch's Eye", desc: '+15% CRITICAL STRIKES' },
  shield: { name: 'Oath Plate', desc: 'TAKE 20% LESS DAMAGE' },
  crown: { name: 'Crown of Thorns', desc: '+30% DAMAGE, -20 MAX HEALTH' },
  salt: { name: 'Grave Salt', desc: '+1 FLASK, FLASKS REFILLED' },
  fang: { name: 'Ghoul Fang', desc: 'HITS DRINK 1 HEALTH' },
  rosary: { name: 'Penitent Rosary', desc: 'FIRST WOUND EACH ROOM IS FORGIVEN' },
  horn: { name: "Brute's Horn", desc: 'HEAVY ATTACKS +40% AND QUAKE' },
};
function rollRelic(owned) {
  const keys = Object.keys(RELIC_DEFS).filter(k => !owned.includes(k));
  if (!keys.length) return null;
  return keys[Math.floor(Math.random() * keys.length)];
}

// ---------------- pickups ----------------
class Pickup {
  constructor(kind, x, y, data) {
    this.kind = kind; this.x = x; this.y = y; this.z = 6; this.data = data;
    const a = rr(0, TAU), s = kind === 'cinder' ? rr(30, 90) : rr(20, 50);
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s; this.vz = rr(60, 120);
    this.t = 0; this.dead = false; this.bob = rr(0, TAU);
    this.price = 0;
    if (kind === 'weapon' || kind === 'relic') { this.vx *= 0.5; this.vy *= 0.5; }
  }
  update(dt, game) {
    this.t += dt;
    const p = game.player;
    if (this.z > 0 || this.vz > 0) {
      this.vz -= 380 * dt; this.z += this.vz * dt;
      if (this.z <= 0) { this.z = 0; this.vz = Math.abs(this.vz) > 30 ? -this.vz * 0.4 : 0; }
    }
    moveEntity(this, this.vx * dt, this.vy * dt, game.level, 2);
    const f = Math.pow(0.03, dt); this.vx *= f; this.vy *= f;
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    if (this.kind === 'cinder' || this.kind === 'health') {
      if (this.t > 0.45 && p.alive) {
        const pull = this.kind === 'cinder' ? 70 : 34;
        if (d < pull) {
          const s = (1 - d / pull) * 900 * dt + 4;
          this.x += (p.x - this.x) / d * s; this.y += (p.y - 6 - this.y) / d * s;
        }
        if (d < 7) {
          this.dead = true;
          if (this.kind === 'cinder') { p.cinders += this.data || 1; Audio2.play('pickup', 1 + Math.random() * 0.2); game.stats.cinders += this.data || 1; }
          else { p.heal(this.data || 12); Audio2.play('heal'); FX.glow(p.x, p.y, 10, 10, PAL.x4); }
        }
      }
    }
  }
  drawLit(ctx) {
    const y = Math.round(this.y - this.z + Math.sin(this.t * 3 + this.bob) * 1.2 - (this.kind === 'weapon' || this.kind === 'relic' ? 4 : 0));
    if (this.kind === 'weapon') {
      const w = SPR.weapons[WEAPON_DEFS[this.data.base].art];
      const r = w.rot[56];
      ctx.drawImage(r.c, Math.round(this.x - r.ox), Math.round(y - r.oy - 2));
    } else if (this.kind === 'relic') {
      drawSprite(ctx, SPR.relics[this.data], this.x, y + 2);
    } else if (this.kind === 'health') {
      drawSprite(ctx, SPR.iconHeart, this.x, y + 3);
    }
  }
  drawEmissive(ctx) {
    const y = Math.round(this.y - this.z + Math.sin(this.t * 3 + this.bob) * 1.2);
    if (this.kind === 'cinder') {
      const fl = (this.t * 10 + this.bob) % 3 < 1.5;
      ctx.fillStyle = PAL.e3; ctx.fillRect(Math.round(this.x), y, 1, 1);
      ctx.fillStyle = fl ? PAL.e4 : PAL.e2; ctx.fillRect(Math.round(this.x), y - 1, 1, 1);
      if (fl) { ctx.fillStyle = PAL.e2; ctx.fillRect(Math.round(this.x) - 1, y, 1, 1); ctx.fillRect(Math.round(this.x) + 1, y, 1, 1); }
    } else if (this.kind === 'weapon' || this.kind === 'relic') {
      // tier glint beam
      const col = this.kind === 'weapon' ? PAL[TIERS[this.data.tier].col] : PAL.u3;
      const h = 10 + Math.sin(this.t * 2) * 3;
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(Math.round(this.x), Math.round(this.y - 6 - h - 8), 1, h);
      ctx.globalAlpha = 1;
      if ((this.t * 3) % 2 < 0.25) ctx.fillRect(Math.round(this.x) + 2, Math.round(this.y - 14), 1, 1);
    }
  }
  light() {
    if (this.kind === 'cinder') return { x: this.x, y: this.y - 2, r: 14, col: [1, 0.55, 0.25], i: 0.5, flick: 1, shadow: false, seed: this.bob };
    if (this.kind === 'weapon' || this.kind === 'relic') return { x: this.x, y: this.y - 6, r: 28, col: [0.7, 0.8, 0.85], i: 0.5, flick: 0.3, shadow: false, seed: this.bob };
    return null;
  }
}

function dropCinders(game, x, y, n) {
  while (n > 0) {
    const v = n >= 5 && Math.random() < 0.3 ? 5 : 1;
    game.pickups.push(new Pickup('cinder', x + rr(-3, 3), y + rr(-3, 3), v));
    n -= v;
  }
}

class Chest {
  constructor(x, y, kind = 'normal') { this.x = x; this.y = y; this.open = false; this.r = 6; this.kind = kind; this.t = 0; }
  interact(game) {
    if (this.open) return;
    this.open = true; Audio2.play('chest'); Audio2.play('loot');
    Cam.shake(0.15);
    FX.dust(this.x, this.y, 10);
    FX.embers(this.x, this.y - 6, 12, 6);
    dropCinders(game, this.x, this.y - 4, 8 + game.depth * 4);
    const pick = Math.random();
    if (pick < 0.55) game.pickups.push(new Pickup('weapon', this.x, this.y + 4, rollWeapon(game.depth)));
    else {
      const r = rollRelic(game.player.relics);
      if (r) game.pickups.push(new Pickup('relic', this.x, this.y + 4, r));
      else game.pickups.push(new Pickup('weapon', this.x, this.y + 4, rollWeapon(game.depth, 2)));
    }
  }
}
