// Deterministically step a scripted test and capture frames: node tools/record.js <test> <seconds> <outdir> [fps]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const [, , test, secs = '6', out, fps = '30'] = process.argv;
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?test=' + test);
  await p.waitForFunction(() => typeof Game !== 'undefined' && Game.ready, null, { timeout: 20000 });
  const per = Math.round(60 / +fps), n = Math.round(+secs * +fps);
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const r = await p.evaluate(k => { const t0 = performance.now(); Game.step(k); return { url: document.getElementById('screen').toDataURL(), ms: (performance.now() - t0) / k, drops: Blood.drops.length, act: Blood.floor.active.length }; }, per);
    worst = Math.max(worst, r.ms);
    fs.writeFileSync(path.join(out, String(i).padStart(4, '0') + '.png'), Buffer.from(r.url.split(',')[1], 'base64'));
    if (i % 30 === 0) console.log(test, 'frame', i, 'ms/step', r.ms.toFixed(2), 'drops', r.drops, 'activeFluid', r.act);
  }
  console.log('worst ms/step', worst.toFixed(2));
  if (errs.length) console.log('ERRORS', errs.join('\n'));
  await b.close();
})();
