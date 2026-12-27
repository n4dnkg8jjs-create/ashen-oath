// Boot + fixed-timestep loop.
'use strict';
(function boot() {
  buildAssets();
  Game.init();
  let last = performance.now(), acc = 0;
  window.__perf = { frame: 0, ms: 0 };
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    let steps = 0;
    while (acc >= DT && steps < 5) { Game.update(DT); Input.endFrame(); acc -= DT; steps++; }
    if (steps >= 5) acc = 0;
    const t0 = performance.now();
    Game.render();
    window.__perf.ms = window.__perf.ms * 0.95 + (performance.now() - t0) * 0.05;
    window.__perf.frame++;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
