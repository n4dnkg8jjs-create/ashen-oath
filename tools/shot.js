// usage: node tools/shot.js <url-or-file> <out.png> [w h] [waitms] [evalJS]
const { chromium } = require('playwright');
(async () => {
  const [,, target, out, w = 1200, h = 800, wait = 300, js] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  const errs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type()==='warning' || m.type()==='log') errs.push(m.type()+': '+m.text()); });
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  const url = target.startsWith('http') ? target : 'file://' + require('path').resolve(target);
  await p.goto(url);
  await p.waitForTimeout(+wait);
  if (js) { const r = await p.evaluate(js); if (r !== undefined) console.log('eval:', JSON.stringify(r)); }
  await p.waitForTimeout(100);
  await p.screenshot({ path: out });
  if (errs.length) console.log(errs.slice(0, 30).join('\n'));
  await b.close();
})();
