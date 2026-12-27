// close-up captures of the knight in different states
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 2560, height: 1440 } });
  const logs = [];
  p.on('pageerror', e => logs.push('PAGEERROR ' + e.message));
  await p.goto('file://' + require('path').resolve('index.html'));
  await p.waitForTimeout(500);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(800);
  const shots = [];
  const poses = [
    ['S', 'idle'], ['SE', 'idle'], ['E', 'idle'], ['NE', 'idle'], ['N', 'idle'], ['W', 'idle'],
    ['E', 'run'], ['SW', 'run'], ['E', 'swing1'], ['S', 'swing2'], ['N', 'swing1'], ['E', 'heavy'],
  ];
  for (const [face, st] of poses) {
    await p.evaluate(([face, st]) => {
      const P = Game.player;
      P.face = face; P.state = 'move'; P.vx = P.vy = 0; P.lastAimT = 0; P.iframes = 0; P.flash = 0;
      Game.enemies.length = 0;
      window.__freeze = { face, st };
    }, [face, st]);
    // drive state for a few frames
    await p.evaluate(([face, st]) => {
      const P = Game.player;
      const ang = DIR_ANG[face];
      if (st === 'run') { P.vx = Math.cos(ang) * 138; P.vy = Math.sin(ang) * 138; P.animDist = 25; P.face = face; }
      if (st.startsWith('swing')) { P.aimAng = ang; P.startAttack(st === 'swing1' ? 0 : 1, Game); P.t = P.cur.wind + P.cur.act * 0.7; P.swung = true; }
      if (st === 'heavy') { P.aimAng = ang; P.startHeavy(Game); P.charge = 0.7; P.charged = true; P.t = 0.3; }
      P.updateWeaponPose(1 / 60); P.updateWeaponPose(1 / 60);
      Game.hitstop = 0;
    }, [face, st]);
    await p.evaluate(() => { const P = Game.player; const s = P.state; Game.renderWorld(); Game.present(); });
    const box = await p.evaluate(() => {
      const c = document.getElementById('screen').getBoundingClientRect();
      const P = Game.player;
      return { x: c.left + (P.x - Cam.ox - 30) / 640 * c.width, y: c.top + (P.y - Cam.oy - 60) / 360 * c.height, width: 60 / 640 * c.width, height: 72 / 360 * c.height };
    });
    const f = out + '_' + face + st + '.png';
    await p.screenshot({ path: f, clip: box });
    shots.push(f);
  }
  console.log(logs.join('\n'));
  console.log(shots.join(' '));
  await b.close();
})();
