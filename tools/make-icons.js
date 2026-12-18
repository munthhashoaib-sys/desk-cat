// Generates the menu bar paw icon (template image) and the app icon from the sprites.
// Usage: node tools/make-icons.js
'use strict';
const fs = require('fs');
const path = require('path');
const { encodePNG } = require('./png');
const S = require('../src/sprites');

const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
fs.mkdirSync(path.join(root, 'build'), { recursive: true });

// 16x16 paw print, drawn as pixels ('#' = black, alpha from template)
const PAW = [
  '................',
  '.....##..##.....',
  '....####.####...',
  '....####.####...',
  '.##..##...##..#.',
  '####.........###',
  '####..####...###',
  '.##..######...#.',
  '....########....',
  '...##########...',
  '...##########...',
  '...##########...',
  '....###..###....',
  '................',
  '................',
  '................',
];
function paw(scale) {
  const n = 16 * scale, img = new Uint8Array(n * n * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (PAW[y][x] !== '#') continue;
    for (let yy = 0; yy < scale; yy++) for (let xx = 0; xx < scale; xx++) {
      const i = ((y * scale + yy) * n + x * scale + xx) * 4;
      img[i + 3] = 255;
    }
  }
  return encodePNG(n, n, img);
}
fs.writeFileSync(path.join(root, 'assets', 'pawTemplate.png'), paw(1));
fs.writeFileSync(path.join(root, 'assets', 'pawTemplate@2x.png'), paw(2));

// 1024x1024 app icon: the sitting cat on a soft rounded tile
const N = 1024, img = new Uint8Array(N * N * 4);
const R = 200, M = 80;
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const cx = Math.min(Math.max(x, M + R), N - M - R), cy = Math.min(Math.max(y, M + R), N - M - R);
  if ((x - cx) ** 2 + (y - cy) ** 2 > R * R) continue;
  const i = (y * N + x) * 4;
  const t = (y - M) / (N - 2 * M);
  img[i] = 250 - t * 20; img[i + 1] = 214 - t * 30; img[i + 2] = 226 - t * 25; img[i + 3] = 255;
}
const frame = S.ANIMS.sit.frames[0], sc = 26, ox = (N - 32 * sc) / 2, oy = N - M - 32 * sc - 20;
for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
  const col = S.PALETTE[frame.d[y * 32 + x]]; if (!col) continue;
  const rgb = [1, 3, 5].map((k) => parseInt(col.slice(k, k + 2), 16));
  for (let yy = 0; yy < sc; yy++) for (let xx = 0; xx < sc; xx++) {
    const i = ((oy + y * sc + yy) * N + ox + x * sc + xx) * 4;
    img[i] = rgb[0]; img[i + 1] = rgb[1]; img[i + 2] = rgb[2]; img[i + 3] = 255;
  }
}
fs.writeFileSync(path.join(root, 'build', 'icon.png'), encodePNG(N, N, img));
console.log('icons written');
