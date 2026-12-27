const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  p.on('pageerror', e => logs.push('PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  await p.goto('file://' + require('path').resolve('index.html'));
  await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  await p.evaluate(() => { Game.depth = 4; Game.loadLevel(); const r = Game.level.rooms.find(r => r.type === 'boss'); Game.player.x = r.cx * TILE; Game.player.y = (r.y + r.h - 5) * TILE; Game.player.hp = 9999; Game.player.maxHp = 9999; });
  await p.waitForTimeout(3500);
  await p.screenshot({ path: out + '_1.png' });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out + '_2.png' });
  // kill the boss to see the death
  await p.evaluate(() => { const B = Game.boss; B.hp = 5; const P = Game.player; P.x = B.x - 30; P.y = B.y; P.aimAng = 0; P.startAttack(2, Game); });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: out + '_3.png' });
  console.log(await p.evaluate(() => JSON.stringify({ boss: Game.boss && Game.boss.dead, room: Game.level.rooms.find(r => r.type === 'boss').state, perf: window.__perf.ms.toFixed(1) })));
  console.log(logs.join('\n'));
  await b.close();
})();
