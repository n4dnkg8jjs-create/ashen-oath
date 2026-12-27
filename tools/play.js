// Scripted playtest: node tools/play.js outprefix
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'shot';
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  p.on('console', m => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
  p.on('pageerror', e => logs.push('PAGEERROR ' + e.message + '\n' + e.stack));
  await p.goto('file://' + require('path').resolve('index.html'));
  await p.waitForTimeout(800);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out + '_1.png' });
  // walk around
  await p.keyboard.down('KeyD'); await p.waitForTimeout(500); await p.keyboard.up('KeyD');
  // teleport into a combat room near its edge to trigger the lock
  const info = await p.evaluate(() => {
    const L = Game.level; const r = L.rooms.find(r => r.type === 'combat');
    Game.player.x = r.cx * TILE + 12; Game.player.y = r.cy * TILE + 12;
    return { rooms: L.rooms.length, perf: window.__perf.ms };
  });
  console.log(JSON.stringify(info));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out + '_2.png' });
  // fight: aim at nearest enemy and attack repeatedly
  for (let i = 0; i < 14; i++) {
    const tgt = await p.evaluate(() => {
      const P = Game.player; let best = null, bd = 1e9;
      for (const e of Game.enemies) { const d = Math.hypot(e.x - P.x, e.y - P.y); if (d < bd) { bd = d; best = e; } }
      if (!best) return null;
      // stand near the enemy
      if (bd > 40) { P.x += (best.x - P.x) * 0.5; P.y += (best.y - P.y) * 0.5; }
      const c = document.getElementById('screen').getBoundingClientRect();
      return { x: c.left + (best.x - Cam.ox) / 640 * c.width, y: c.top + (best.y - 20 - Cam.oy) / 360 * c.height, n: Game.enemies.length };
    });
    if (!tgt) break;
    await p.mouse.move(tgt.x, tgt.y);
    await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up();
    await p.waitForTimeout(i === 3 ? 90 : 160);
    if (i === 3) await p.screenshot({ path: out + '_3.png' });
  }
  await p.waitForTimeout(400);
  await p.screenshot({ path: out + '_4.png' });
  const st = await p.evaluate(() => ({ hp: Game.player.hp, enemies: Game.enemies.length, kills: Game.stats.kills, perf: window.__perf.ms.toFixed(2), gibs: FX.gibs.length, parts: FX.parts.length }));
  console.log(JSON.stringify(st));
  console.log(logs.slice(0, 10).join('\n'));
  await b.close();
})();
