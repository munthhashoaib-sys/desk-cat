// Test harness: runs the real app (src/main.js) and drives it.
// Usage: DESKCAT_FAST=1 TEST_MODE=chill|work npx electron tools/test-harness.js
// Uses a separate settings folder so your real settings are untouched.
// Captures the cat window's pixels to test-shots/ and sends mouse events into it.
'use strict';
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const MODE = process.env.TEST_MODE || 'chill';
const OUT = path.join(__dirname, '..', 'test-shots', MODE);
fs.mkdirSync(OUT, { recursive: true });
const ud = path.join(app.getPath('appData'), 'Desk Cat Test');
fs.mkdirSync(ud, { recursive: true });
app.setPath('userData', ud);
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify(
  MODE === 'work' ? { mode: 'work', waterMin: 120 } : { mode: 'chill' }));

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

require('../src/main.js');

app.on('browser-window-created', (_e, win) => {
  const origIgnore = win.setIgnoreMouseEvents.bind(win);
  win.setIgnoreMouseEvents = (ig, o) => { log('setIgnoreMouseEvents', ig); return origIgnore(ig, o); };
  const wc = win.webContents;
  const origSend = wc.send.bind(wc);
  wc.send = (ch, msg) => { if (msg && msg.type !== 'state') log('-> renderer', JSON.stringify(msg)); return origSend(ch, msg); };
  wc.on('console-message', (e) => log('renderer console:', e.message || e));
  wc.once('did-finish-load', () => setTimeout(() => runScript(win), 500));
});

async function shot(win, name) {
  const img = await win.webContents.capturePage();
  const { width, height } = img.getSize();
  const bmp = img.toBitmap();
  // capturePage gives device pixels; convert the box back to window (DIP) coordinates
  const k = img.getSize().width / win.getBounds().width;
  const sx = width, sy = height;
  let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, blue = 0;
  for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) {
    const i = (y * sx + x) * 4;
    if (bmp[i + 3] > 200) {
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      const b = bmp[i], g = bmp[i + 1], r = bmp[i + 2];
      if (b > 150 && b > r + 60) blue++;
    }
  }
  const box = maxX < 0 ? null : { x: minX / k, y: minY / k, w: (maxX - minX + 1) / k, h: (maxY - minY + 1) / k };
  // crop around the sprite and paste onto a light background so it's easy to look at
  let file = null;
  if (box) {
    const pad = 30;
    const cx = Math.max(0, Math.round((box.x - pad) * k));
    const crop = { x: cx, y: 0, width: Math.min(width - cx, Math.round((box.w + pad * 2) * k)), height };
    file = path.join(OUT, name + '.png');
    fs.writeFileSync(file, img.crop(crop).toPNG());
  }
  log('shot', name, 'box', JSON.stringify(box && { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) }), 'bluePx', blue);
  return { box, blue };
}

function catCentre(box) { return { x: Math.round(box.x + box.w / 2), y: Math.round(box.y + box.h * 0.6) }; }
async function click(win, p) {
  const wc = win.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
  await wait(100);
  wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await wait(80);
  wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  log('clicked at', JSON.stringify(p));
}
async function drag(win, p, dx) {
  const wc = win.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
  await wait(100);
  wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await wait(30); wc.sendInputEvent({ type: 'mouseMove', x: p.x + (dx * i) / 10, y: p.y, button: 'left' }); }
  wc.sendInputEvent({ type: 'mouseUp', x: p.x + dx, y: p.y, button: 'left', clickCount: 1 });
  log('dragged by', dx);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = (sec) => wait(Math.max(0, t0 + sec * 1000 - Date.now()));

async function runScript(win) {
  const d = screen.getPrimaryDisplay();
  log('display bounds', JSON.stringify(d.bounds), 'workArea', JSON.stringify(d.workArea), 'scale', d.scaleFactor);
  log('window bounds', JSON.stringify(win.getBounds()), 'alwaysOnTop', win.isAlwaysOnTop(), 'allSpaces', win.isVisibleOnAllWorkspaces(), 'focusable', win.isFocusable());
  log('dock visible', app.dock ? app.dock.isVisible() : 'n/a');
  try {
    if (MODE === 'chill') await chill(win); else await work(win);
  } catch (e) { log('SCRIPT ERROR', e.stack); }
  log('done');
  setTimeout(() => app.exit(0), 500);
}

async function chill(win) {
  for (const s of [3, 10, 18]) { await until(s); await shot(win, `idle-${s}s`); }
  // drag test
  await until(22);
  let a = await shot(win, 'before-drag');
  if (a.box) {
    const dx = a.box.x > 600 ? -250 : 250;
    await drag(win, catCentre(a.box), dx);
    await wait(400);
    const b = await shot(win, 'after-drag');
    log('DRAG', b.box ? `moved ${Math.round(b.box.x - a.box.x)}px (wanted ${dx})` : 'cat missing');
  }
  for (const s of [30, 40, 50]) { await until(s); await shot(win, `idle-${s}s`); }
  // water nudge at ~60s
  for (const s of [61, 63, 66]) { await until(s); await shot(win, `water-${s}s`); }
  await until(68);
  const w = await shot(win, 'water-before-click');
  if (w.box) {
    // click the cat (left part of the box; the bowl is on her right)
    await click(win, { x: Math.round(w.box.x + 50), y: Math.round(w.box.y + w.box.h * 0.6) });
  }
  await until(72); const after = await shot(win, 'water-after-click');
  log('WATER', w.blue > 0 ? 'bowl was out' : 'NO BOWL SEEN', '| after click blue px', after.blue);
  // click on empty space should not hit the cat
  await until(74); await shot(win, 'end');
}

async function work(win) {
  for (const s of [5, 15]) { await until(s); await shot(win, `focus-${s}s`); }
  // focus ends at 25s -> she walks to centre, stretches, paws
  for (const s of [26, 29, 32, 35, 38]) { await until(s); await shot(win, `breakdue-${s}s`); }
  const W = win.getBounds().width;
  await until(40);
  const bd = await shot(win, 'breakdue-before-click');
  log('BREAK NUDGE centre?', bd.box && Math.round(bd.box.x + bd.box.w / 2), 'screen centre', Math.round(W / 2));
  if (bd.box) await click(win, catCentre(bd.box));
  for (const s of [41.5, 43.5]) { await until(s); await shot(win, `break-${s}s`); }
  // break is 5s -> ~45s she walks home and sits
  for (const s of [47, 50, 54, 58]) { await until(s); await shot(win, `breakover-${s}s`); }
  await until(60);
  const bo = await shot(win, 'breakover-before-click');
  if (bo.box) await click(win, catCentre(bo.box));
  for (const s of [62, 66]) { await until(s); await shot(win, `focus2-${s}s`); }
}
