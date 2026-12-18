// Builds preview-sheet.png: every animation frame at 4x, one row per animation.
// Usage: node tools/preview.js [out.png]
'use strict';
const fs = require('fs');
const path = require('path');
const { encodePNG } = require('./png');
const S = require('../src/sprites');

const SCALE = 4, CELL = 32 * SCALE, CW = 50 * SCALE, PAD = 12, LABEL_W = 150;
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const PAL = S.PALETTE.map((c) => (c ? hex(c) : null));

// tiny 3x5 font for labels
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', ' ': '000000000000000', '+': '000010111010000', '(': '010100100100010', ')': '010001001001010',
};

const anims = [
  ['sit', 'SIT + BLINK'], ['loaf', 'LOAF'], ['sleep', 'SLEEP CURLED'], ['walkRight', 'WALK RIGHT'],
  ['walkLeft', 'WALK LEFT'], ['stretchRight', 'STRETCH'], ['paw', 'PAW AT SCREEN'], ['back', 'ON BACK PLAY'],
  ['bowlPush', 'PUSH BOWL'], ['bowlSit', 'SIT BY BOWL'],
];
// drop consecutive duplicate frames so the sheet shows unique drawings
const uniq = (frames) => frames.filter((f, i) => i === 0 || Buffer.compare(Buffer.from(f.d), Buffer.from(frames[i - 1].d)) !== 0)
  .filter((f, i, arr) => arr.findIndex((g) => Buffer.compare(Buffer.from(g.d), Buffer.from(f.d)) === 0) === i);
const rows = anims.map(([k, label]) => ({ label, frames: uniq(S.ANIMS[k].frames), bowl: k.startsWith('bowl') }));
const maxCols = Math.max(...rows.map((r) => r.frames.length));
const W = LABEL_W + maxCols * (CW + PAD) + PAD + 60;
const H = PAD + rows.length * (CELL + PAD);
const img = new Uint8Array(W * H * 4);

function fill(x0, y0, w, h, [r, g, b]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const i = (y * W + x) * 4; img[i] = r; img[i + 1] = g; img[i + 2] = b; img[i + 3] = 255;
  }
}
function blit(sp, x0, y0, scale) {
  for (let y = 0; y < sp.h; y++) for (let x = 0; x < sp.w; x++) {
    const c = PAL[sp.d[y * sp.w + x]]; if (c) fill(x0 + x * scale, y0 + y * scale, scale, scale, c);
  }
}
function text(str, x0, y0, s, col) {
  let x = x0;
  for (const ch of str) {
    const f = FONT[ch] || FONT[' '];
    for (let i = 0; i < 15; i++) if (f[i] === '1') fill(x + (i % 3) * s, y0 + Math.floor(i / 3) * s, s, s, col);
    x += 4 * s;
  }
}

fill(0, 0, W, H, [246, 241, 234]);
rows.forEach((r, ri) => {
  const y = PAD + ri * (CELL + PAD);
  text(r.label, PAD, y + CELL / 2 - 6, 2, [60, 50, 40]);
  r.frames.forEach((f, ci) => {
    const x = LABEL_W + ci * (CW + PAD);
    fill(x, y, CW, CELL, [232, 225, 214]);
    fill(x, y + CELL - 2 * SCALE, CW, 2 * SCALE, [214, 205, 192]); // floor line
    blit(f, x + 6 * SCALE, y, SCALE);
    if (r.bowl) blit(S.BOWL.full, x + 34 * SCALE, y + CELL - 9 * SCALE, SCALE);
  });
});

const out = process.argv[2] || path.join(__dirname, '..', 'preview-sheet.png');
fs.writeFileSync(out, encodePNG(W, H, img));
console.log('wrote', out, W + 'x' + H);
