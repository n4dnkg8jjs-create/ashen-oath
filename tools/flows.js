const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  p.on('console', m => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
  p.on('pageerror', e => logs.push('PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  await p.goto('file://' + require('path').resolve('index.html'));
  await p.waitForTimeout(500);
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  const step = async (name, fn, wait = 600) => { const r = await p.evaluate(fn); await p.waitForTimeout(wait); await p.screenshot({ path: out + '_' + name + '.png' }); console.log(name, JSON.stringify(r)); };
  // treasure chest
  await step('chest', () => {
    const c = Game.chests[0]; if (!c) return 'no chest';
    Game.player.x = c.x; Game.player.y = c.y + 14; return 'ok';
  }, 300);
  await p.keyboard.press('KeyE'); await p.waitForTimeout(1200);
  await p.screenshot({ path: out + '_chest2.png' });
  await p.evaluate(() => { const pk = Game.pickups.find(q => q.kind === 'weapon' || q.kind === 'relic'); if (pk) { Game.player.x = pk.x; Game.player.y = pk.y; } });
  await p.waitForTimeout(200);
  await p.keyboard.press('KeyE'); await p.waitForTimeout(500);
  console.log('weapon/relics', await p.evaluate(() => JSON.stringify([Game.player.weapon, Game.player.relics])));
  // shrine
  await step('shrine', () => { const r = Game.level.rooms.find(r => r.type === 'shrine'); if (!r) return 'none'; Game.player.cinders = 500; Game.player.x = r.cx * TILE + 12 - 48; Game.player.y = r.cy * TILE + 6 + 48; return 'ok'; }, 400);
  await p.keyboard.press('KeyE'); await p.waitForTimeout(400);
  await p.screenshot({ path: out + '_shrine2.png' });
  // exit: clear room & descend
  await step('exit', () => { const r = Game.level.exitRoom; r.state = 'cleared'; r.stairs.active = true; Game.player.x = r.stairs.x; Game.player.y = r.stairs.y + 4; return 'ok'; }, 500);
  await p.keyboard.press('KeyE'); await p.waitForTimeout(2200);
  await p.screenshot({ path: out + '_depth2.png' });
  console.log('depth', await p.evaluate(() => Game.depth + ' ' + Game.level.biome.name));
  // roll + heavy attack + flask
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  await p.mouse.move(700, 360); await p.mouse.down({ button: 'right' }); await p.waitForTimeout(700); await p.mouse.up({ button: 'right' }); await p.waitForTimeout(200);
  await p.screenshot({ path: out + '_heavy.png' });
  await p.evaluate(() => { Game.player.hp = 40; }); await p.keyboard.press('KeyQ'); await p.waitForTimeout(800);
  console.log('hp after flask', await p.evaluate(() => Game.player.hp + ' flasks ' + Game.player.flasks));
  // pause
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.screenshot({ path: out + '_pause.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // boss floor
  await p.evaluate(() => { Game.depth = 3; Game.loadLevel(); Game.depth = 4; Game.loadLevel(); const r = Game.level.rooms.find(r => r.type === 'boss'); Game.player.x = r.cx * TILE; Game.player.y = (r.y + r.h - 4) * TILE; });
  await p.waitForTimeout(1500); await p.screenshot({ path: out + '_boss.png' });
  // death
  await p.evaluate(() => { Game.player.iframes = 0; Game.player.hurt(Game, 999, 0, 100); });
  await p.waitForTimeout(3500); await p.screenshot({ path: out + '_dead.png' });
  console.log(logs.join('\n'));
  await b.close();
})();
