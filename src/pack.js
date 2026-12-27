// FEEL — the sprite pack: loads the baked sheets + JSON (src/pack_data.js, made by
// tools/bake.py from sprites/), and gives every sheet a small drawing/animation API.
'use strict';

const DEG = Math.PI / 180;
// 8-direction rows, as the guide orders them: S, SE, E, NE, N, NW, W, SW (S faces the camera).
// `a` is a screen angle (atan2(dy, dx), y down).
const rowOf = a => ((Math.round((90 - a / DEG) / 45) % 8) + 8) % 8;
const angOfRow = r => (90 - 45 * r) * DEG;
const ROWS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
// the guide's weapon angle (0 = up, clockwise, degrees) -> screen angle
const wAng = d => (d - 90) * DEG;

class Sheet {
  constructor(img, fw, fh, ax, ay, oy = 0) {
    this.img = img; this.fw = fw; this.fh = fh; this.ax = ax; this.ay = ay; this.oy = oy;
    this.cols = Math.floor(img.width / fw); this.rows = Math.floor((img.height - oy) / fh);
    this._tint = {}; this._frames = {};
  }
  // a solid-colour silhouette of the whole sheet (hit flashes, afterimages)
  tinted(col) {
    if (!this._tint[col]) {
      const c = makeCanvas(this.img.width, this.img.height), x = c.getContext('2d');
      x.drawImage(this.img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
      this._tint[col] = c;
    }
    return this._tint[col];
  }
  // one frame as its own canvas (cached) — for slicing into gibs
  frame(col, row) {
    const k = col + ',' + row;
    if (!this._frames[k]) { const c = makeCanvas(this.fw, this.fh); c.getContext('2d').drawImage(this.img, col * this.fw, this.oy + row * this.fh, this.fw, this.fh, 0, 0, this.fw, this.fh); this._frames[k] = c; }
    return this._frames[k];
  }
  // per-pixel body map of a frame (cached): 0 empty, 1 body, 2 head, 3 horn.
  // Horns: the pale, warm pixels in the upper half. Head: an ellipse round the glowing eyes in
  // front and side views, or just under the horn roots in back views (and for eyeless heads).
  parts(col, row) {
    const k = col + ',' + row; this._parts = this._parts || {};
    if (this._parts[k]) return this._parts[k];
    const fw = this.fw, fh = this.fh, d = this.frame(col, row).getContext('2d').getImageData(0, 0, fw, fh).data, m = new Uint8Array(fw * fh);
    let top = fh; for (let i = 0; i < fw * fh; i++) if (d[i * 4 + 3] > 100) { top = Math.min(top, (i / fw) | 0); }
    const mid = top + (this.ay - top) * 0.5, horns = [], eyes = [];
    for (let i = 0; i < fw * fh; i++) {
      if (d[i * 4 + 3] <= 100) continue;
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], x = i % fw, y = (i / fw) | 0, lum = r * 0.3 + g * 0.6 + b * 0.1;
      if (this.horns && y < mid && lum > 95 && g > 80 && r >= b + 12) { m[i] = 3; horns.push([x, y]); continue; }
      m[i] = 1;
      if (y < top + (this.ay - top) * 0.6 && r > 170 && g < 150 && b < 80) eyes.push([x, y]);
    }
    if (this.headR) {
      const back = this.rows === 8 && row >= 3 && row <= 5, avg = a => [a.reduce((s, p) => s + p[0], 0) / a.length, a.reduce((s, p) => s + p[1], 0) / a.length];
      let c;
      if (!back && eyes.length >= 2) c = avg(eyes);
      else if (horns.length) { const roots = horns.sort((p, q) => q[1] - p[1]).slice(0, 8), r = avg(roots); c = [r[0], r[1] + this.headR[1] * 0.5]; }
      else c = [this.ax, top + (this.ay - top) * 0.2];
      const [rx, ry] = this.headR;
      for (let i = 0; i < fw * fh; i++) if (m[i] === 1 && ((i % fw - c[0]) / rx) ** 2 + (((i / fw) | 0) - c[1]) ** 2 / (ry * ry) <= 1) m[i] = 2;
    }
    return (this._parts[k] = m);
  }
  // centre of the head on this frame (frame pixels), or null
  headC(col, row) {
    const k = col + ',' + row; this._hc = this._hc || {};
    if (this._hc[k] === undefined) {
      const m = this.parts(col, row); let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < m.length; i++) if (m[i] === 2) { sx += i % this.fw; sy += (i / this.fw) | 0; n++; }
      this._hc[k] = n ? [sx / n, sy / n] : null;
    }
    return this._hc[k];
  }
  // height bands of this frame above its feet: where the head is, and the top of the body
  // (horns stick up above it and don't count)
  bands(col, row) {
    const k = col + ',' + row; this._bands = this._bands || {};
    if (!this._bands[k]) {
      const m = this.parts(col, row), fw = this.fw, hc = this.headC(col, row);
      const cx = hc ? hc[0] : this.ax; let top = 0;
      for (let i = 0; i < m.length; i++) if ((m[i] === 1 || m[i] === 2) && Math.abs(i % fw - cx) <= 8) top = Math.max(top, this.ay - ((i / fw) | 0));
      const head = hc && this.headR ? [this.ay - hc[1] - this.headR[1] - 1, this.ay - hc[1] + this.headR[1] + 1] : null;
      // with a head, anything above it (horns, wing tips) is flown over
      this._bands[k] = { head, top: head ? head[1] + 1 : top };
    }
    return this._bands[k];
  }
  // what a point on screen touches on this frame drawn with its anchor at (x,y)
  partAt(col, row, x, y, px, py) {
    const fx = Math.round(px - x + this.ax), fy = Math.round(py - y + this.ay);
    if (fx < 0 || fy < 0 || fx >= this.fw || fy >= this.fh) return 0;
    return this.parts(col, row)[fy * this.fw + fx];
  }
  // draw frame (col,row) with its anchor on (x,y). o: {tint, alpha, rot, sx, sy}
  draw(ctx, col, row, x, y, o) {
    const src = o && o.tint ? this.tinted(o.tint) : this.img;
    const sx = col * this.fw, sy = this.oy + row * this.fh;
    if (o && o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    if (o && (o.rot || (o.sx && o.sx !== 1) || (o.sy && o.sy !== 1))) {
      // rotated / squashed about the anchor (mixels allowed)
      ctx.save(); ctx.translate(Math.round(x), Math.round(y));
      if (o.rot) ctx.rotate(o.rot);
      ctx.scale(o.sx || 1, o.sy || 1);
      ctx.drawImage(src, sx, sy, this.fw, this.fh, -this.ax, -this.ay, this.fw, this.fh);
      ctx.restore();
    } else ctx.drawImage(src, sx, sy, this.fw, this.fh, Math.round(x) - this.ax, Math.round(y) - this.ay, this.fw, this.fh);
    if (o && o.alpha !== undefined) ctx.globalAlpha = 1;
  }
}

// an animation strip: {from, frames, ms: n | [..], loop}
class Anim {
  constructor(def, speed = 1) {
    this.from = def.from !== undefined ? def.from : 0; this.n = def.frames; this.loop = !!def.loop; this.row = def.row;
    const ms = Array.isArray(def.ms) ? def.ms : new Array(this.n).fill(def.ms);
    this.dur = ms.map(m => m / 1000 / speed);
    this.starts = []; let t = 0; for (const d of this.dur) { this.starts.push(t); t += d; }
    this.total = t;
  }
  // frame index at time t (seconds)
  index(t) {
    if (this.loop) t = ((t % this.total) + this.total) % this.total;
    else if (t >= this.total) return this.n - 1;
    for (let i = this.n - 1; i >= 0; i--) if (t >= this.starts[i]) return i;
    return 0;
  }
  col(t) { return this.from + this.index(t); }
  start(i) { return this.starts[i]; }
  end(i) { return this.starts[i] + this.dur[i]; }
}

const Pack = {
  ok: false,
  load(done) {
    const D = window.PACK_DATA;
    if (!D) { console.warn('no sprite pack baked: run python3 tools/bake.py'); done(); return; }
    this.json = D.json; this.img = {};
    const keys = Object.keys(D.img); let left = keys.length;
    for (const k of keys) {
      const im = new Image();
      im.onload = () => { if (--left === 0) { this.build(); this.ok = true; done(); } };
      im.src = D.img[k]; this.img[k] = im;
    }
  },
  J(k) { return this.json[k]; },
  I(k) { return this.img[k]; },
  build() {
    const J = k => this.json[k], I = k => this.img[k];
    // knight: one sheet per weapon, same layout
    this.knight = {};
    for (const w of ['sword', 'flail', 'halberd', 'spear']) {
      const j = J(`knight/${w}/knight_${w}_sheet.json`), s = j.sheet;
      const A = {}; for (const k in j.animations) A[k] = new Anim(j.animations[k]);
      this.knight[w] = { json: j, sheet: new Sheet(I(`knight/${w}/${s.image}`), s.frame.w, s.frame.h, s.feet.x, s.feet.y), anim: A, wpf: j.weapon_per_frame.frames, strike: j.strike, gear: j.gear_per_frame && j.gear_per_frame.frames };
    }
    this.knightShadow = new Sheet(I('knight/knight_shadow.png'), 96, 96, 48, 72);
    const sj = J('knight/spear/knight_spear_sheet.json').throw;
    this.javelin = { json: sj, sheet: new Sheet(I('knight/spear/spear_projectile.png'), 52, 52, 26, 26), shadow: new Sheet(I('knight/spear/spear_projectile_shadow.png'), 52, 52, 26, 26) };
    // enemies with 8-direction rows
    const dirSheet = (dir, name) => {
      const j = J(`enemies/${dir}/${name}_sheet.json`), A = {};
      for (const k in j.animations) A[k] = new Anim(j.animations[k]);
      const sh = typeof j.shadow === 'string' ? j.shadow : j.shadow && j.shadow.image;
      return { json: j, sheet: new Sheet(I(`enemies/${dir}/${j.image}`), j.frame.w, j.frame.h, j.feet.x, j.feet.y), anim: A,
        shadow: sh ? new Sheet(I(`enemies/${dir}/${sh}`), j.frame.w, j.frame.h, j.feet.x, j.feet.y) : null };
    };
    this.demon = dirSheet('demon', 'demon'); this.demon.sheet.horns = true; this.demon.sheet.headR = [7, 5];
    this.bloater = dirSheet('bloater', 'bloater');
    const bj = this.bloater.json;
    this.bloater.cloud = new Sheet(I('enemies/bloater/' + bj.cloud.image), bj.cloud.frame.w, bj.cloud.frame.h, bj.cloud.anchor.x, bj.cloud.anchor.y);
    this.bloater.cloudAnim = { linger: new Anim(bj.cloud.animations.linger), fade: new Anim(bj.cloud.animations.fade) };
    this.bloater.stain = new Sheet(I('enemies/bloater/' + bj.stain.image), bj.stain.frame.w, bj.stain.frame.h, bj.stain.anchor.x, bj.stain.anchor.y);
    this.boss = dirSheet('boss', 'boss'); this.boss.sheet.horns = true; this.boss.sheet.headR = [12, 8];
    // single-view, row-per-animation sheets
    const rowSheet = (dir, name) => {
      const j = J(`enemies/${dir}/${name}_sheet.json`), A = {};
      for (const k in j.animations) A[k] = new Anim(j.animations[k]);
      return { json: j, sheet: new Sheet(I(`enemies/${dir}/${j.image}`), j.frame.w, j.frame.h, j.base.x, j.base.y), anim: A };
    };
    this.monolith = rowSheet('monolith', 'monolith');
    this.mboss = rowSheet('monolith_boss', 'monolith_boss');
    const sl = J('enemies/monolith_boss/sludge_sheet.json');
    this.sludge = { json: sl, sheet: {}, anim: {} };
    for (const k in sl.animations) {
      const a = sl.animations[k];
      this.sludge.sheet[k] = new Sheet(I('enemies/monolith_boss/sludge_sheet.png'), a.frame.w, a.frame.h, a.anchor.x, a.anchor.y, a.y);
      this.sludge.anim[k] = new Anim(Object.assign({ from: 0 }, a));
    }
    { const bj = J('knight/book/knight_book_sheet.json'); this.knight.book = { json: bj, sheet: new Sheet(I('knight/book/knight_book_sheet.png'), bj.sheet.frame.w, bj.sheet.frame.h, bj.sheet.feet.x, bj.sheet.feet.y), wpf: bj.weapon_per_frame.frames, gear: bj.gear_per_frame && bj.gear_per_frame.frames }; }
    // the knight's other looks (sprites/knight_<look>/<weapon>/, made by make_knight.py with KNIGHT_ARMOUR=<look>): the same
    // skeleton, poses and holds, painted as mail and a nasal helm (Pack.knightMail), a brigandine and a kettle hat (Pack.knightBrig),
    // leather and a hood (Pack.knightLeather). Each has Pack.knight's shape; a sheet that's missing falls back on the plate one, so a
    // half-baked pack still plays.
    for (const [look, key] of [['mail', 'knightMail'], ['brig', 'knightBrig'], ['leather', 'knightLeather']]) {
      const K = this[key] = {};
      for (const w of ['sword', 'flail', 'halberd', 'spear', 'book']) {
        const j = J(`knight_${look}/${w}/knight_${look}_${w}_sheet.json`), im = j && I(`knight_${look}/${w}/${j.sheet.image}`);
        if (!j || !im) { K[w] = this.knight[w]; continue; }
        const s = j.sheet, A = {}; for (const k in j.animations) A[k] = new Anim(j.animations[k]);
        K[w] = { json: j, sheet: new Sheet(im, s.frame.w, s.frame.h, s.feet.x, s.feet.y), anim: A, wpf: j.weapon_per_frame.frames, strike: j.strike, gear: j.gear_per_frame && j.gear_per_frame.frames, look };
        if (look === 'mail') K[w].mail = true;
      }
    }
    // what he carries on his back (sprites/knight/back/, KNIGHT_BACK=1 make_knight.py): per look a sheet of frame-sized layers, a row
    // per facing, columns flail_under, flail_over, halberd_under, halberd_over, and the chest point each row was drawn against
    { const bj = J('knight/back/knight_back.json');
      if (bj) { this.knightBack = { json: bj, sheet: {} }; for (const look in bj.images) { const im = I('knight/back/' + bj.images[look]); if (im) this.knightBack.sheet[look] = new Sheet(im, bj.frame.w, bj.frame.h, bj.feet.x, bj.feet.y); } } }
    // environment + props
    const N = J('environment/nature.json'); this.nature = N;
    const E = k => I('environment/' + k);
    this.tiles = { base: E('tiles_base.png'), grassDirt: E('tiles_grass_dirt.png'), dirtDecay: E('tiles_dirt_decay.png'),
      cliff: { grass: E('tiles_cliff_grass.png'), dirt: E('tiles_cliff_dirt.png'), rock: E('tiles_cliff_rock.png') } };
    this.dungeon = { json: J('environment/dungeon/dungeon.json'), base: E('dungeon/dungeon_floor.png'), grassDirt: E('dungeon/dungeon_flags_bricks.png'), dirtDecay: E('dungeon/dungeon_bricks_damp.png'),
      face: E('dungeon/dungeon_wall_face.png'), top: E('dungeon/dungeon_wall_top.png'), pilaster: E('dungeon/dungeon_pilaster.png'), stairs: E('dungeon/dungeon_stairs.png'), curb: E('dungeon/dungeon_stairs_curb.png'), door: E('dungeon/dungeon_door.png'), key: E('dungeon/dungeon_key.png') };
    const fr = (img, d) => new Sheet(img, d.frame[0], d.frame[1], d.anchor[0], d.anchor[1]);
    this.trees = fr(E('trees_noshadow.png'), N.trees); this.treeShadows = fr(E('trees_shadow.png'), N.trees);
    this.rocks = fr(E('rocks.png'), N.rocks); this.tufts = fr(E('grass_tufts.png'), N.grass_tufts); this.tuftsWind = fr(E('grass_tufts_wind.png'), N.grass_tufts_wind);
    this.decor = fr(E('decor.png'), N.decor);
    const P = J('props/props.json'); this.propsJson = P;
    const pf = (k, d) => new Sheet(I('props/' + d.image), d.frame.w, d.frame.h, d.anchor.x, d.anchor.y);
    this.chest = pf('chest', P.chest); this.torch = pf('torch', P.torch_stand); this.sconce = pf('sconce', P.torch_sconce);
    this.torchGlow = new Sheet(I('props/' + P.torch_stand.glow.image), 64, 64, 0, 0);
    this.sconceGlow = new Sheet(I('props/' + P.torch_sconce.glow.image), 64, 64, 0, 0);
    this.bonesS = pf('bs', P.bones_small); this.bonesL = pf('bl', P.bones_large);
  },
};
