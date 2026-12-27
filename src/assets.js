// Builds all sprite grids into ready-to-draw sprites.
'use strict';

const SPR = {};

function buildAssets() {
  const O = { outline: 'k0' };
  const B = (rows, leg, o) => buildSprite(rows, leg, o || O);
  const cat = (u, l) => u.concat(l);

  // ---- knight: 3D model rendered to pixel art in 5 directions (W/SW/NW are mirrors) ----
  SPR.kn = load3D(KNIGHT3D);
  SPR.kn.kneel = SPR.kn.anims.kneel[0];
  SPR.kn.dead = SPR.kn.anims.dead[0];
  SPR.kn.ball = SPR.kn.anims.roll;
  SPR.kn.shoulders = KNIGHT3D.shoulders;

  // ---- weapons ----
  SPR.weapons = {};
  for (const k in WEAPON_GEN) {
    const a = WEAPON_GEN[k];
    const s = buildSprite(a.rows, a.legend, { ox: a.px, oy: a.py });
    SPR.weapons[k] = { spr: s, rot: buildRotations(s, 64, a.px, a.py), len: s.w - a.px };
  }

  // ---- demons: 3D models rendered to pixel art in 5 directions ----
  SPR.husk = load3D(HUSK3D);
  SPR.stalker = load3D(IMP3D);
  SPR.brute = load3D(BRUTE3D);
  SPR.priest = load3D(PRIEST3D);
  SPR.sovereign = load3D(SOVEREIGN3D);

  // ---- props (generated, 24px-tile scale) ----
  const G = (gen, ox, oy) => {
    const out = {};
    for (const a in gen.anims) out[a] = gen.anims[a].map(rows => buildSprite(rows, gen.legend, { ox, oy }));
    return out;
  };
  const PG = G(PROPS_GEN, 0, 0);
  const A = (spr, ox, oy) => { spr.ox = ox; spr.oy = oy; return spr; };
  SPR.brazier = A(PG.brazier[0], 12, 29);
  SPR.brazierFire = PG.fire.map(s => A(s, 9, 21));
  SPR.sconce = A(PG.sconce[0], 6, 19);
  SPR.smallFlame = PG.smallFire.map(s => A(s, 4, 11));
  SPR.chest = A(PG.chest[0], 14, 22); SPR.chestOpen = A(PG.chestOpen[0], 14, 22);
  SPR.graves = PG.grave.map(s => A(s, 10, 27));
  SPR.tree = A(PG.tree[0], 22, 57);
  SPR.impaled = A(PG.impaled[0], 12, 49);
  SPR.pillarBroken = A(PG.pillar[0], 12, 43);
  SPR.barriers = PG.barrier.map(s => A(s, 14, 35)); SPR.barrier = SPR.barriers[0];
  SPR.stairs = A(PG.stairs[0], 28, 22);
  SPR.shrine = A(PG.shrine[0], 24, 55);
  SPR.bones = A(PG.bones[0], 10, 7); SPR.skull = A(PG.skull[0], 5, 7);
  const P = (rows, o) => buildSprite(rows, PR, o || O);
  SPR.rubble = P(PROP_RUBBLE, { ox: 4, oy: 3 }); SPR.candles = P(PROP_CANDLES, { ox: 5, oy: 5 });
  SPR.banner = P(PROP_BANNER);

  SPR.gibs = GIB_SPRITES.map(g => P(g, { outline: 'k0', ox: (g[0].length / 2) | 0, oy: (g.length / 2) | 0 }));
  SPR.gibRots = SPR.gibs.map(s => buildRotations(s, 8, s.ox + 1, s.oy + 1));
  SPR.kgibs = HUMAN_GIB_SPRITES.map(g => buildSprite(g, WL, { outline: 'k0', ox: 1, oy: 1 }));

  // ---- relics / icons ----
  SPR.relics = {};
  for (const k in RELIC_ART) SPR.relics[k] = buildSprite(RELIC_ART[k], WL, { outline: 'k0', ox: 5, oy: 10 });
  SPR.iconFlask = buildSprite(ICON_FLASK, WL, O);
  SPR.iconFlaskEmpty = buildSprite(ICON_FLASK_EMPTY, WL, O);
  SPR.iconCinder = buildSprite(ICON_CINDER, WL, O);
  SPR.iconHeart = buildSprite(ICON_HEART, WL, O);

  buildFont();
}

// decode a run-length-encoded generated module into sprites: out[dir][anim] = [Sprite]
function decodeRLE(row, legend, w) {
  const keys = new Array(w).fill(null);
  let x = 0, i = 0;
  while (i < row.length) {
    const c = row[i++];
    let n = 0;
    while (i < row.length && row[i] >= '0' && row[i] <= '9') n = n * 10 + (row.charCodeAt(i++) - 48);
    if (!n) n = 1;
    const k = c === '.' ? null : legend[c];
    for (let j = 0; j < n; j++) keys[x++] = k;
  }
  return keys;
}
function load3D(G) {
  const out = { anims: {} };
  for (const name in G.anims) {
    const anc = (G.anchors && G.anchors[name]) || [G.ox, G.oy];
    out.anims[name] = G.anims[name].map(rows => {
      // width = decoded length of the first row
      let w = 0; { let i = 0; const r = rows[0]; while (i < r.length) { i++; let n = 0; while (i < r.length && r[i] >= '0' && r[i] <= '9') n = n * 10 + (r.charCodeAt(i++) - 48); w += n || 1; } }
      const h = rows.length, keys = [];
      for (const r of rows) keys.push(...decodeRLE(r, G.legend, w));
      return spriteFromKeys(keys, w, h, anc[0], anc[1]);
    });
    const m = name.match(/^(S|SE|E|NE|N)_(.+)$/);
    if (m) { (out[m[1]] = out[m[1]] || {})[m[2]] = out.anims[name]; }
  }
  return out;
}
// 8-way facing from a screen-space angle -> base direction + mirror flag
const DIR8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const DIR_BASE = { E: ['E', false], SE: ['SE', false], S: ['S', false], SW: ['SE', true], W: ['E', true], NW: ['NE', true], N: ['N', false], NE: ['NE', false] };
function dir8(a) {
  const i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return DIR8[i];
}

// font -> per-color glyph atlases
const FONT = { glyphs: {}, cache: {} };
function buildFont() {
  for (const ch in FONT5) {
    const g = FONT5[ch];
    FONT.glyphs[ch] = { w: g[0].length, rows: g };
  }
}
function fontAtlas(color) {
  if (FONT.cache[color]) return FONT.cache[color];
  const map = {};
  for (const ch in FONT.glyphs) {
    const g = FONT.glyphs[ch];
    const c = makeCanvas(g.w, 5);
    const x = c.getContext('2d');
    x.fillStyle = color;
    for (let y = 0; y < 5; y++) for (let i = 0; i < g.w; i++) if (g.rows[y][i] === '1') x.fillRect(i, y, 1, 1);
    map[ch] = c;
  }
  FONT.cache[color] = map;
  return map;
}
function textWidth(s, scale = 1) {
  let w = 0;
  for (const ch of s.toUpperCase()) { const g = FONT.glyphs[ch] || FONT.glyphs[' ']; w += (g.w + 1) * scale; }
  return w - scale;
}
// draw text; align: 'left'|'center'|'right'; shadow color optional
function drawText(ctx, s, x, y, color = PAL.b3, opts = {}) {
  const scale = opts.scale || 1;
  s = String(s).toUpperCase();
  const w = textWidth(s, scale);
  if (opts.align === 'center') x -= Math.floor(w / 2);
  else if (opts.align === 'right') x -= w;
  x = Math.round(x); y = Math.round(y);
  if (opts.shadow) drawTextRaw(ctx, s, x + scale, y + scale, opts.shadow, scale);
  if (opts.outline) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]])
      drawTextRaw(ctx, s, x + dx, y + dy, opts.outline, scale);
  }
  drawTextRaw(ctx, s, x, y, color, scale);
  return w;
}
function drawTextRaw(ctx, s, x, y, color, scale) {
  const at = fontAtlas(color);
  for (const ch of s) {
    const g = FONT.glyphs[ch] || FONT.glyphs[' '];
    const c = at[ch] || at[' '];
    ctx.drawImage(c, x, y, g.w * scale, 5 * scale);
    x += (g.w + 1) * scale;
  }
}
