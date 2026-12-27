// FEEL — touch controls for phones/tablets: a floating stick on the left half, buttons on the right.
// Attacks aim along your movement, with the usual aim assist toward the nearest demon in front.
'use strict';

const Touch = {
  on: false, stick: null, heavy: false, R: 46,
  vec() {
    const s = this.stick, dx = s.x - s.ox, dy = s.y - s.oy, d = Math.hypot(dx, dy);
    if (d < 6) return { x: 0, y: 0 };
    const m = Math.min(1, d / this.R); return { x: dx / d * m, y: dy / d * m };
  },
  init() {
    const ui = document.getElementById('touch'); if (!ui) return;
    const knob = document.getElementById('knob'), base = document.getElementById('base');
    const show = () => { if (!this.on) { this.on = true; ui.classList.add('on'); } };
    const zone = document.getElementById('stickzone');
    const place = (el, x, y) => { el.style.left = x + 'px'; el.style.top = y + 'px'; };
    zone.addEventListener('touchstart', e => {
      e.preventDefault(); show(); Audio2.unlock();
      if (this.stick) return;
      const t = e.changedTouches[0];
      this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
      place(base, t.clientX, t.clientY); place(knob, t.clientX, t.clientY); ui.classList.add('stick');
    }, { passive: false });
    const moveEnd = (e, end) => {
      for (const t of e.changedTouches) {
        if (!this.stick || t.identifier !== this.stick.id) continue;
        e.preventDefault();
        if (end) { this.stick = null; ui.classList.remove('stick'); return; }
        this.stick.x = t.clientX; this.stick.y = t.clientY;
        const v = this.vec(); place(knob, this.stick.ox + v.x * this.R, this.stick.oy + v.y * this.R);
      }
    };
    addEventListener('touchmove', e => moveEnd(e, false), { passive: false });
    addEventListener('touchend', e => moveEnd(e, true), { passive: false });
    addEventListener('touchcancel', e => moveEnd(e, true), { passive: false });
    const btn = (id, down, up) => {
      const el = document.getElementById(id);
      el.addEventListener('touchstart', e => { e.preventDefault(); show(); Audio2.unlock(); el.classList.add('down'); down(); }, { passive: false });
      const off = e => { e.preventDefault(); el.classList.remove('down'); if (up) up(); };
      el.addEventListener('touchend', off, { passive: false }); el.addEventListener('touchcancel', off, { passive: false });
    };
    btn('b-atk', () => { Input.buf.attack = TUNE.bufferTime; });
    btn('b-roll', () => { Input.buf.roll = TUNE.bufferTime; });
    btn('b-heavy', () => { Input.buf.heavy = TUNE.bufferTime; this.heavy = true; }, () => { this.heavy = false; });
    btn('b-wpn', () => { Input.weapon = WEAPON_ORDER[(WEAPON_ORDER.indexOf(Game.player.weapon) + 1) % 4]; });
    const spawns = ['KeyZ', 'KeyX', 'KeyC', 'KeyN', 'KeyV', 'KeyB', 'KeyK'], names = ['DEMONS', 'BLOATERS', 'MONOLITH', 'BRUTE', 'RAM', 'MONOLITH BOSS', 'SHOPKEEPER'];
    let si = 0; const sb = document.getElementById('b-spawn'), n = spawns.length;
    btn('b-spawn', () => { Input.pressed.add(spawns[si]); sb.dataset.next = names[(si + 1) % n]; si = (si + 1) % n; });
    sb.dataset.next = names[0];
    if (!/[?&](lab|map)=/.test(location.search)) sb.style.display = 'none';          // (spawning is the lab's)
    // the pause menu (src/menu.js)
    if (document.getElementById('b-pause')) btn('b-pause', () => { if (typeof Menu !== 'undefined' && !Menu.on && Game.ready && !Game.manual) Menu.open('pause'); });
    if (matchMedia('(pointer: coarse)').matches) show();
  },
};
