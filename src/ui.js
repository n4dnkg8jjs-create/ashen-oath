// UI — HUD, prompts, menus, title/death/victory screens.
'use strict';

const UI = {
  _red: null, ghostHp: 100, ghostT: 0,
  redVignette() {
    if (this._red) return this._red;
    const c = makeCanvas(W, H), x = c.getContext('2d');
    const g = x.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.8);
    g.addColorStop(0, 'rgba(120,10,12,0)'); g.addColorStop(1, 'rgba(120,10,12,0.75)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    return (this._red = c);
  },
  panel(ctx, x, y, w, h) {
    ctx.fillStyle = PAL.k0; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = PAL.k2; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = PAL.k1; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = PAL.g0; ctx.fillRect(x + 1, y + 1, 2, 1); ctx.fillRect(x + 1, y + 1, 1, 2);
    ctx.fillRect(x + w - 3, y + 1, 2, 1); ctx.fillRect(x + w - 2, y + 1, 1, 2);
    ctx.fillRect(x + 1, y + h - 2, 2, 1); ctx.fillRect(x + 1, y + h - 3, 1, 2);
    ctx.fillRect(x + w - 3, y + h - 2, 2, 1); ctx.fillRect(x + w - 2, y + h - 3, 1, 2);
  },

  drawHUD(ctx, g) {
    const P = g.player;
    // ---- health bar ----
    const bx = 12, by = 12, bw = 130, bh = 9;
    if (P.hp < this.ghostHp) { this.ghostT += 1 / 60; if (this.ghostT > 0.5) this.ghostHp = Math.max(P.hp, this.ghostHp - 1.2); }
    else { this.ghostHp = P.hp; this.ghostT = 0; }
    ctx.fillStyle = PAL.k0; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = PAL.g0; ctx.fillRect(bx - 1, by - 1, bw + 2, 1); ctx.fillRect(bx - 1, by + bh, bw + 2, 1);
    ctx.fillStyle = PAL.x0; ctx.fillRect(bx, by, bw, bh);
    const gw = Math.round(bw * this.ghostHp / P.maxHp), hw = Math.round(bw * Math.max(0, P.hp) / P.maxHp);
    ctx.fillStyle = PAL.b2; ctx.fillRect(bx, by, gw, bh);
    ctx.fillStyle = PAL.x2; ctx.fillRect(bx, by, hw, bh);
    ctx.fillStyle = PAL.x3; ctx.fillRect(bx, by, hw, bh - 3);
    ctx.fillStyle = PAL.x4; ctx.fillRect(bx, by + 1, hw, 1);
    for (let i = 1; i < 10; i++) { ctx.fillStyle = PAL.x1; ctx.fillRect(bx + Math.round(bw * i / 10), by + bh - 3, 1, 3); }
    drawSprite(ctx, SPR.iconHeart, bx - 4, by + bh + 2, false);
    drawText(ctx, Math.max(0, Math.ceil(P.hp)) + '/' + P.maxHp, bx + bw + 6, by + 2, PAL.b3, { outline: PAL.k0 });
    // ---- flasks ----
    for (let i = 0; i < P.maxFlasks; i++) drawSprite(ctx, i < P.flasks ? SPR.iconFlask : SPR.iconFlaskEmpty, bx + 6 + i * 11, by + 26, false);
    drawText(ctx, '[Q]', bx + 8 + P.maxFlasks * 11, by + 18, PAL.a5, { outline: PAL.k0 });
    // ---- cinders ----
    const cs = String(P.cinders);
    drawSprite(ctx, SPR.iconCinder, W - 16, 18, false);
    drawText(ctx, cs, W - 24, 13, PAL.e3, { align: 'right', outline: PAL.k0, scale: 2 });
    drawText(ctx, 'DEPTH ' + g.depth, W - 12, 28, PAL.a5, { align: 'right', outline: PAL.k0 });
    // ---- weapon & relics ----
    const wy = H - 34;
    this.panel(ctx, 10, wy, 150, 26);
    const ws = SPR.weapons[WEAPON_DEFS[P.weapon.base].art];
    const r = ws.rot[ws.rot.length - 8];
    ctx.save(); ctx.beginPath(); ctx.rect(12, wy + 2, 32, 22); ctx.clip();
    ctx.drawImage(r.c, 28 - r.ox + 0, wy + 18 - r.oy);
    ctx.restore();
    drawText(ctx, weaponName(P.weapon), 46, wy + 6, PAL[TIERS[P.weapon.tier].col], { outline: PAL.k0 });
    const aff = P.weapon.affixes.map(a => AFFIXES[a].desc).join(' / ') || WEAPON_DEFS[P.weapon.base].name.toUpperCase();
    drawText(ctx, aff.length > 34 ? aff.slice(0, 33) + '.' : aff, 46, wy + 15, PAL.a5, { outline: PAL.k0 });
    P.relics.forEach((rk, i) => drawSprite(ctx, SPR.relics[rk], 172 + i * 16, H - 12, false));
    // ---- boss bar ----
    if (g.boss && !g.boss.dead && g.boss.room && g.boss.room.state === 'active') {
      const B = g.boss, w = 300, x = (W - w) / 2, y = H - 26;
      drawText(ctx, ENEMY_DEFS.sovereign.name.toUpperCase(), W / 2, y - 10, PAL.b3, { align: 'center', outline: PAL.k0 });
      ctx.fillStyle = PAL.k0; ctx.fillRect(x - 2, y - 2, w + 4, 10);
      ctx.fillStyle = PAL.x0; ctx.fillRect(x, y, w, 6);
      ctx.fillStyle = PAL.x3; ctx.fillRect(x, y, Math.round(w * Math.max(0, B.hp) / B.maxHp), 6);
      ctx.fillStyle = PAL.x4; ctx.fillRect(x, y, Math.round(w * Math.max(0, B.hp) / B.maxHp), 1);
    }
    // ---- banner ----
    if (g.banner) {
      const b = g.banner, t = b.t;
      const a = t < 0.4 ? t / 0.4 : t > b.dur - 0.6 ? Math.max(0, (b.dur - t) / 0.6) : 1;
      ctx.globalAlpha = a;
      const y = b.small ? 70 : 80;
      if (!b.small) { ctx.fillStyle = 'rgba(5,4,7,0.6)'; ctx.fillRect(0, y - 12, W, 44); ctx.fillStyle = PAL.g0; ctx.fillRect(W / 2 - 120, y - 12, 240, 1); ctx.fillRect(W / 2 - 120, y + 31, 240, 1); }
      drawText(ctx, b.text, W / 2, y, b.small ? PAL.b3 : PAL.g3, { align: 'center', outline: PAL.k0, scale: b.small ? 2 : 3 });
      if (b.sub) drawText(ctx, b.sub, W / 2, y + (b.small ? 14 : 20), PAL.a5, { align: 'center', outline: PAL.k0 });
      ctx.globalAlpha = 1;
    }
    if (g.mapOpen) this.drawMap(ctx, g);
    else this.drawMinimap(ctx, g);
  },
  drawMinimap(ctx, g) {
    const L = g.level, P = g.player;
    const mw = 70, mh = 46, x0 = W - mw - 10, y0 = 40;
    ctx.fillStyle = 'rgba(5,4,7,0.65)'; ctx.fillRect(x0 - 1, y0 - 1, mw + 2, mh + 2);
    const ptx = Math.floor(P.x / TILE), pty = Math.floor(P.y / TILE);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const tx = ptx - (mw >> 1) + x, ty = pty - (mh >> 1) + y;
      if (tx < 0 || ty < 0 || tx >= L.mw || ty >= L.mh || !L.revealed[ty * L.mw + tx]) continue;
      const t = L.tiles[ty * L.mw + tx];
      if (t === T_FLOOR) { ctx.fillStyle = PAL.a3; ctx.fillRect(x0 + x, y0 + y, 1, 1); }
      else if (t === T_BARRIER) { ctx.fillStyle = PAL.c3; ctx.fillRect(x0 + x, y0 + y, 1, 1); }
    }
    for (const r of L.rooms) if (r.stairs) {
      const sx = x0 + (mw >> 1) + (r.cx - ptx), sy = y0 + (mh >> 1) + (r.cy - pty);
      if (sx >= x0 && sy >= y0 && sx < x0 + mw && sy < y0 + mh && L.revealed[r.cy * L.mw + r.cx]) { ctx.fillStyle = r.stairs.active ? PAL.e3 : PAL.e1; ctx.fillRect(sx - 1, sy - 1, 3, 3); }
    }
    ctx.fillStyle = PAL.b3; ctx.fillRect(x0 + (mw >> 1), y0 + (mh >> 1), 1, 1);
  },
  drawMap(ctx, g) {
    const L = g.level, P = g.player;
    const sc = Math.min(Math.floor((W - 60) / L.mw), Math.floor((H - 60) / L.mh), 4);
    const ox = Math.floor((W - L.mw * sc) / 2), oy = Math.floor((H - L.mh * sc) / 2);
    ctx.fillStyle = 'rgba(5,4,7,0.85)'; ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < L.mh; y++) for (let x = 0; x < L.mw; x++) {
      if (!L.revealed[y * L.mw + x]) continue;
      const t = L.tiles[y * L.mw + x];
      if (t !== T_WALL) { ctx.fillStyle = t === T_BARRIER ? PAL.c3 : PAL.a4; ctx.fillRect(ox + x * sc, oy + y * sc, sc, sc); }
    }
    for (const r of L.rooms) {
      if (!L.revealed[r.cy * L.mw + r.cx]) continue;
      const col = r.type === 'treasure' ? PAL.g2 : r.type === 'shrine' ? PAL.u2 : (r.type === 'exit' || r.type === 'boss') ? PAL.e2 : null;
      if (col) { ctx.fillStyle = col; ctx.fillRect(ox + r.cx * sc - 1, oy + r.cy * sc - 1, sc + 2, sc + 2); }
    }
    ctx.fillStyle = PAL.white; ctx.fillRect(ox + Math.floor(P.x / TILE) * sc - 1, oy + Math.floor(P.y / TILE) * sc - 1, sc + 2, sc + 2);
    drawText(ctx, 'MAP', W / 2, 16, PAL.g3, { align: 'center', scale: 2, outline: PAL.k0 });
  },
  drawPrompt(ctx, g, it) {
    const P = g.player;
    let text = '', sub = '', col = PAL.b3, x = it.o.x, y = it.o.y;
    switch (it.kind) {
      case 'chest': text = '[E] OPEN'; y -= 18; break;
      case 'stairs': text = g.level.boss ? '[E] CLAIM THE ASHEN THRONE' : '[E] DESCEND'; y -= 14; break;
      case 'shrine': text = '[E] REKINDLE FLASKS'; sub = (25 + g.depth * 5) + ' CINDERS'; y -= 44; break;
      case 'pickup': {
        const p = it.o; y -= 26;
        if (p.kind === 'weapon') { text = weaponName(p.data); col = PAL[TIERS[p.data.tier].col]; sub = p.data.affixes.map(a => AFFIXES[a].desc).join(', '); }
        else if (p.kind === 'relic') { text = RELIC_DEFS[p.data].name.toUpperCase(); col = PAL.u3; sub = RELIC_DEFS[p.data].desc; }
        else if (p.kind === 'health') { text = 'BLOOD OFFERING'; sub = 'RESTORE 40 HEALTH'; }
        text = (p.shop ? '[E] BUY ' : '[E] ') + text;
        if (p.shop) sub = (sub ? sub + '  -  ' : '') + p.price + ' CINDERS';
      }
    }
    const sx = Math.round(x - Cam.ox), sy = Math.round(y - Cam.oy);
    drawText(ctx, text, sx, sy - 8, col, { align: 'center', outline: PAL.k0 });
    if (sub) drawText(ctx, sub, sx, sy, PAL.a5, { align: 'center', outline: PAL.k0 });
  },
  drawPause(ctx, g) {
    ctx.fillStyle = 'rgba(5,4,7,0.75)'; ctx.fillRect(0, 0, W, H);
    drawText(ctx, 'PAUSED', W / 2, 70, PAL.g3, { align: 'center', scale: 3, outline: PAL.k0 });
    g.pauseOptions().forEach((o, i) => {
      const sel = i === g.pauseSel;
      drawText(ctx, (sel ? '> ' : '') + o.label + (sel ? ' <' : ''), W / 2, 130 + i * 18, sel ? PAL.b3 : PAL.a5, { align: 'center', scale: 2, outline: PAL.k0 });
    });
    drawText(ctx, 'W/S TO CHOOSE  -  ENTER TO SELECT  -  ESC TO RESUME', W / 2, H - 30, PAL.a4, { align: 'center' });
  },
  drawDeath(ctx, g) {
    const t = g.deadT;
    const a = clamp((t - 0.8) / 1.2, 0, 1);
    ctx.fillStyle = 'rgba(12,2,4,' + a * 0.7 + ')'; ctx.fillRect(0, 0, W, H);
    if (t < 1) return;
    ctx.globalAlpha = a;
    drawText(ctx, 'THINE OATH IS BROKEN', W / 2, 100, PAL.x4, { align: 'center', scale: 4, outline: PAL.k0 });
    const s = g.stats;
    const lines = ['DEPTH REACHED: ' + g.depth, 'DEMONS SLAIN: ' + s.kills, 'CINDERS GATHERED: ' + s.cinders, 'TIME: ' + Math.floor(s.time / 60) + ':' + String(Math.floor(s.time % 60)).padStart(2, '0')];
    lines.forEach((l, i) => drawText(ctx, l, W / 2, 160 + i * 14, PAL.b2, { align: 'center', scale: 2, outline: PAL.k0 }));
    if (t > 2.2 && Math.floor(t * 2) % 2 === 0) drawText(ctx, 'PRESS TO RISE AGAIN', W / 2, 260, PAL.b3, { align: 'center', scale: 2, outline: PAL.k0 });
    ctx.globalAlpha = 1;
  },
  drawVictory(ctx, g) {
    const t = g.deadT, a = clamp(t / 1.5, 0, 1);
    ctx.fillStyle = 'rgba(8,6,4,' + a * 0.8 + ')'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = a;
    drawText(ctx, 'THE THRONE OF ASH IS THINE', W / 2, 100, PAL.g3, { align: 'center', scale: 3, outline: PAL.k0 });
    drawText(ctx, 'YET THE CORRUPTION RUNS DEEPER STILL', W / 2, 135, PAL.b2, { align: 'center', scale: 2, outline: PAL.k0 });
    const s = g.stats;
    drawText(ctx, 'DEMONS SLAIN: ' + s.kills + '   CINDERS: ' + s.cinders, W / 2, 175, PAL.b2, { align: 'center', scale: 2, outline: PAL.k0 });
    if (t > 2 && Math.floor(t * 2) % 2 === 0) drawText(ctx, 'PRESS TO DESCEND FURTHER (HARDER)', W / 2, 240, PAL.b3, { align: 'center', scale: 2, outline: PAL.k0 });
    ctx.globalAlpha = 1;
  },
  drawTitle(ctx, g) {
    // living backdrop: the knight at a brazier, ash falling
    const t = g.titleT;
    ctx.fillStyle = PAL.k0; ctx.fillRect(0, 0, W, H);
    const s = g.sctx;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.fillStyle = PAL.k0; s.fillRect(0, 0, W, H);
    const L = g.titleLevel;
    const r = L.startRoom;
    const cx = r.cx * TILE + 12 - W / 2, cy = r.cy * TILE + 12 - H / 2 - 20;
    s.drawImage(L.floorC, -cx, -cy); s.drawImage(L.wallC, -cx, -cy);
    s.setTransform(1, 0, 0, 1, -cx, -cy);
    const kx = r.cx * TILE + 12, ky = r.cy * TILE + 40;
    s.fillStyle = 'rgba(4,3,6,0.5)'; s.fillRect(kx - 11, ky - 1, 22, 3); s.fillRect(kx - 8, ky - 2, 16, 5);
    drawSprite(s, SPR.kn.S.idle[Math.floor(t / 0.55) % 4], kx, ky, false);
    // sword planted
    const w = SPR.weapons.sword, rot = w.rot[16];
    s.drawImage(rot.c, Math.round(kx - 12 - rot.ox), Math.round(ky - 17 - rot.oy));
    limbPixels(s, kx - 12, ky - 17, kx - 12, ky - 17, 2.9, 2.9, 'ol'); limbPixels(s, kx - 12, ky - 17, kx - 12, ky - 17, 2.9, 2.9, 'fill', -0.15);
    const bx = kx + 40, by = ky - 4;
    drawSprite(s, SPR.brazier, bx, by, false);
    s.setTransform(1, 0, 0, 1, 0, 0);
    const lights = [{ x: bx, y: by - 18, r: 200, col: [1, 0.58, 0.3], i: 1.4, flick: 1, shadow: false, seed: 1 }, { x: kx, y: ky - 20, r: 120, col: [0.6, 0.6, 0.8], i: 0.3, flick: 0, shadow: false }];
    Lighting.render(g.scene, ctx, null, lights, cx, cy, [0.05, 0.045, 0.07], t);
    const e = Lighting.emisCtx;
    e.setTransform(1, 0, 0, 1, 0, 0); e.clearRect(0, 0, W, H);
    e.setTransform(1, 0, 0, 1, -cx, -cy);
    drawSprite(e, SPR.brazierFire[Math.floor(t * 10) % 3], bx, by - 14, false);
    e.setTransform(1, 0, 0, 1, 0, 0);
    if (!g.titleEmbers) g.titleEmbers = [];
    if (Math.random() < 0.5) g.titleEmbers.push({ x: bx - cx + rr(-4, 4), y: by - cy - 20, vx: rr(-10, 10), vy: rr(-40, -15), l: rr(1, 2.5) });
    for (const p of g.titleEmbers) { p.x += p.vx / 60 + Math.sin(t * 3 + p.y) * 0.2; p.y += p.vy / 60; p.l -= 1 / 60; e.fillStyle = p.l < 0.5 ? PAL.e1 : PAL.e3; e.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
    g.titleEmbers = g.titleEmbers.filter(p => p.l > 0);
    Lighting.composeEmissive(ctx, 1);
    ctx.drawImage(Lighting.vignette, 0, 0);
    // logo
    const a = clamp(t / 1.5, 0, 1);
    ctx.globalAlpha = a;
    drawText(ctx, 'ASHEN OATH', W / 2 + 2, 52 + 2, PAL.x1, { align: 'center', scale: 6 });
    drawText(ctx, 'ASHEN OATH', W / 2, 52, PAL.b3, { align: 'center', scale: 6, outline: PAL.k0 });
    drawText(ctx, 'A KNIGHT  -  A WASTED LAND  -  A THOUSAND DEMONS', W / 2, 92, PAL.a5, { align: 'center', outline: PAL.k0 });
    if (t > 1.2 && Math.floor(t * 1.6) % 2 === 0) drawText(ctx, 'PRESS ANY KEY', W / 2, H - 92, PAL.g3, { align: 'center', scale: 2, outline: PAL.k0 });
    const ctrl = ['WASD MOVE   -   MOUSE AIM   -   LMB ATTACK   -   RMB HOLD HEAVY', 'SPACE ROLL   -   Q FLASK   -   E INTERACT   -   TAB MAP   -   ESC PAUSE', 'GAMEPAD SUPPORTED'];
    ctrl.forEach((c, i) => drawText(ctx, c, W / 2, H - 50 + i * 10, PAL.a4, { align: 'center', outline: PAL.k0 }));
    ctx.globalAlpha = 1;
  },
};
