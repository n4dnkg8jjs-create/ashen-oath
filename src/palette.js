// ASHEN OATH — master palette. Muted, ashen, with a few hot accents
// (ember, blood, corruption) reserved for things that should pop.
'use strict';

const PAL = {
  // near-blacks / outline
  k0: '#0a090c', k1: '#141217', k2: '#1f1b22', k3: '#2b262d',
  // steel (knight armor)
  s0: '#1a1a2a', s1: '#2e3248', s2: '#4b5470', s3: '#76829b', s4: '#a9b6c6', s5: '#e2ebee',
  // crimson cloth (tabard, cape, plume)
  r0: '#2a1012', r1: '#461a1b', r2: '#652622', r3: '#86382d', r4: '#a3503a',
  // leather
  l0: '#241a15', l1: '#3c2c23', l2: '#5a4334', l3: '#7a5e47',
  // tarnished brass
  g0: '#4e3c22', g1: '#7c6236', g2: '#ad8f55', g3: '#d4bd84',
  // bone
  b0: '#4f4a41', b1: '#7d7566', b2: '#aba08a', b3: '#d2c9b0',
  // ash ground
  a0: '#18161a', a1: '#211e23', a2: '#2b272d', a3: '#373238', a4: '#463f45', a5: '#5a5257',
  // stone (walls)
  t0: '#16151a', t1: '#211f26', t2: '#2d2a33', t3: '#3b3741', t4: '#4c4752', t5: '#605a64',
  // rust earth (deep floors)
  m0: '#1b1314', m1: '#271a1a', m2: '#342220', m3: '#432b27', m4: '#56372f', m5: '#6b4537',
  // corruption
  c0: '#1a0f20', c1: '#2f1735', c2: '#4d2349', c3: '#743660', c4: '#a4527a',
  // ember / fire (emissive)
  e0: '#5e2012', e1: '#a2421a', e2: '#d9702a', e3: '#f0ac56', e4: '#fbe3a4',
  // blood
  x0: '#1a0709', x1: '#2f0b0e', x2: '#4a1014', x3: '#69181a', x4: '#8a2a26',
  // demon flesh (black, faint violet sheen)
  d0: '#0b0a0e', d1: '#17151c', d2: '#24212b', d3: '#36313f', d4: '#4d4657', d5: '#5d566a', d6: '#857b93',
  // sickly glow (priests, curses)
  v0: '#2c3220', v1: '#56632f', v2: '#98a656', v3: '#d2dc96',
  // soul / loot blue
  u0: '#1f3142', u1: '#38627a', u2: '#6fa6b6', u3: '#c4e2e0',
  white: '#f4f1e6',
};

// Colors that are emissive (ignore the lightmap, contribute bloom).
const EMISSIVE = new Set(['e2', 'e3', 'e4', 'v2', 'v3', 'u2', 'u3', 'c4']);

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const PAL_RGB = {};
for (const k in PAL) PAL_RGB[k] = hexToRgb(PAL[k]);
