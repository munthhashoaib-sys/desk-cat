// Desk Cat: main process. Owns the window, the menu bar item, settings and all timers.
'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, powerMonitor, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const WIN_H = 170;                 // tall enough for the cat (128px) plus a little headroom
// DESKCAT_FAST=1 turns minutes into seconds, handy for trying the nudges quickly
const MIN = (!app.isPackaged && process.env.DESKCAT_FAST) ? 1000 : 60 * 1000;

// ---------- settings (persisted as JSON in the user data folder) ----------
const DEFAULTS = { mode: 'chill', focusMin: 25, breakMin: 5, longBreakMin: 15, waterMin: 60, homeX: null };
let settings = { ...DEFAULTS };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
}
function saveSettings() {
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error('save settings', e); }
}

// ---------- timer state ----------
// All deadlines are wall-clock timestamps (Date.now()), so they stay correct across sleep/wake.
const state = {
  paused: false,
  pausedAt: 0,
  // work mode
  phase: 'idle',        // 'focus' | 'break' | 'breakDue' (waiting for click) | 'focusDue' (waiting for click) | 'idle' (chill)
  phaseEnd: 0,
  focusRound: 0,        // completed focus rounds in this cycle
  breakLen: 0,
  // water
  waterDue: 0,
  waterWaiting: false,
  // which nudge the cat is currently showing: null | 'break' | 'breakOver' | 'water'
  nudge: null,
  queued: [],
};

let win = null, tray = null;

function now() { return Date.now(); }

function startFocus() {
  state.phase = 'focus';
  state.phaseEnd = now() + settings.focusMin * MIN;
  send('focus-started');
}
function startBreak() {
  state.focusRound += 1;
  const long = state.focusRound % 4 === 0;
  state.breakLen = long ? settings.longBreakMin : settings.breakMin;
  state.phase = 'break';
  state.phaseEnd = now() + state.breakLen * MIN;
  send('break-started', { long });
}
function resetWater() { state.waterDue = now() + settings.waterMin * MIN; state.waterWaiting = false; }

function setMode(mode) {
  settings.mode = mode; saveSettings();
  state.queued = state.queued.filter((n) => n === 'water');
  if (state.nudge && state.nudge !== 'water') { state.nudge = null; send('nudge-cancel'); }
  if (mode === 'work') { state.focusRound = 0; startFocus(); }
  else { state.phase = 'idle'; send('chill'); }
  pushState(); buildMenu();
}

function showNudge(kind) {
  if (state.nudge) { if (!state.queued.includes(kind)) state.queued.push(kind); return; }
  state.nudge = kind;
  send('nudge', { kind });
  pushState();
}
function nextQueued() {
  const k = state.queued.shift();
  if (k) setTimeout(() => showNudge(k), 1500);
}

function onCatClicked() {
  const k = state.nudge;
  if (!k) return;
  state.nudge = null;
  if (k === 'break') startBreak();
  else if (k === 'breakOver') startFocus();
  else if (k === 'water') { resetWater(); send('water-done'); }
  pushState(); buildMenu();
  nextQueued();
}

function tick() {
  if (state.paused) { updateTray(); return; }
  const t = now();
  if (settings.mode === 'work') {
    if (state.phase === 'focus' && t >= state.phaseEnd) { state.phase = 'breakDue'; showNudge('break'); }
    else if (state.phase === 'break' && t >= state.phaseEnd) { state.phase = 'focusDue'; showNudge('breakOver'); }
  }
  if (settings.waterMin > 0 && !state.waterWaiting && t >= state.waterDue) { state.waterWaiting = true; showNudge('water'); }
  updateTray();
}

function togglePause() {
  if (!state.paused) { state.paused = true; state.pausedAt = now(); }
  else {
    const d = now() - state.pausedAt;
    state.phaseEnd += d; state.waterDue += d;
    state.paused = false;
  }
  pushState(); buildMenu(); updateTray();
}

// ---------- menu bar ----------
function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}
function remaining() { return (state.paused ? state.pausedAt : now()); }
function statusLine() {
  const t = remaining();
  const p = state.paused ? ' (paused)' : '';
  if (settings.mode === 'chill') {
    return state.waterWaiting ? 'Chill mode · water time!' : `Chill mode · water in ${fmt(state.waterDue - t)}${p}`;
  }
  switch (state.phase) {
    case 'focus': return `Work mode · focus ${state.focusRound % 4 + 1}/4 · ${fmt(state.phaseEnd - t)} left${p}`;
    case 'break': return `Work mode · break · ${fmt(state.phaseEnd - t)} left${p}`;
    case 'breakDue': return 'Work mode · break time! Click her to start';
    case 'focusDue': return 'Work mode · break over. Click her to focus';
    default: return 'Work mode';
  }
}
function trayTitle() {
  const t = remaining();
  if (state.paused) return ' ⏸';
  if (settings.mode === 'work' && (state.phase === 'focus' || state.phase === 'break')) return ' ' + fmt(state.phaseEnd - t);
  return '';
}
function updateTray() {
  if (!tray) return;
  tray.setTitle(trayTitle(), { fontType: 'monospacedDigit' });
  tray.setToolTip('Desk Cat · ' + statusLine());
}

function choice(label, key, values, suffix = ' min') {
  return {
    label,
    submenu: values.map((v) => ({
      label: v === 0 ? 'Off' : v + suffix,
      type: 'radio',
      checked: settings[key] === v,
      click: () => {
        const old = settings[key];
        settings[key] = v; saveSettings();
        // apply the new length to the running timer
        if (key === 'waterMin') { if (v > 0) { state.waterDue = now() + v * MIN; state.waterWaiting = false; } }
        else if (key === 'focusMin' && state.phase === 'focus') state.phaseEnd += (v - old) * MIN;
        else if (key === 'breakMin' && state.phase === 'break' && state.breakLen === old) { state.phaseEnd += (v - old) * MIN; state.breakLen = v; }
        else if (key === 'longBreakMin' && state.phase === 'break' && state.breakLen === old) { state.phaseEnd += (v - old) * MIN; state.breakLen = v; }
        buildMenu(); updateTray();
      },
    })),
  };
}

function buildMenu() {
  if (!tray) return;
  const login = app.getLoginItemSettings().openAtLogin;
  const menu = Menu.buildFromTemplate([
    { label: statusLine(), enabled: false, id: 'status' },
    { type: 'separator' },
    { label: 'Work mode (focus timer)', type: 'radio', checked: settings.mode === 'work', click: () => settings.mode !== 'work' && setMode('work') },
    { label: 'Chill mode (water only)', type: 'radio', checked: settings.mode === 'chill', click: () => settings.mode !== 'chill' && setMode('chill') },
    { type: 'separator' },
    { label: state.paused ? 'Resume' : 'Pause', click: togglePause },
    { type: 'separator' },
    {
      label: 'Settings',
      submenu: [
        choice('Focus length', 'focusMin', [15, 20, 25, 30, 45, 50, 60]),
        choice('Break length', 'breakMin', [3, 5, 10, 15]),
        choice('Long break (every 4th)', 'longBreakMin', [10, 15, 20, 30]),
        choice('Water reminder every', 'waterMin', [30, 45, 60, 90, 120, 0]),
      ],
    },
    { label: 'Launch at login', type: 'checkbox', checked: login, click: (item) => { app.setLoginItemSettings({ openAtLogin: item.checked }); buildMenu(); } },
    { label: 'Bring her back to the bottom', click: () => { placeWindow(); send('reset-position'); } },
    { type: 'separator' },
    { label: 'Quit Desk Cat', role: 'quit' },
  ]);
  tray.setContextMenu(menu);
}

// ---------- window ----------
function placeWindow() {
  if (!win) return;
  const d = screen.getPrimaryDisplay();
  const wa = d.workArea; // excludes the Dock and the menu bar
  win.setBounds({ x: wa.x, y: wa.y + wa.height - WIN_H, width: wa.width, height: WIN_H });
}

function createWindow() {
  win = new BrowserWindow({
    width: 800, height: WIN_H,
    frame: false, transparent: true, resizable: false, movable: false,
    hasShadow: false, skipTaskbar: true, focusable: false, fullscreenable: false,
    acceptFirstMouse: true, backgroundColor: '#00000000', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  placeWindow();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
}

function send(ch, payload) { if (win && !win.isDestroyed()) win.webContents.send('cat', { type: ch, ...payload }); }
function pushState() {
  send('state', { mode: settings.mode, phase: state.phase, paused: state.paused, nudge: state.nudge });
}

// ---------- tray icon ----------
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'pawTemplate.png'));
  img.setTemplateImage(true);
  return img;
}

// ---------- IPC ----------
ipcMain.on('mouse-over-cat', (_e, over) => { if (win) win.setIgnoreMouseEvents(!over, { forward: true }); });
ipcMain.on('cat-clicked', onCatClicked);
ipcMain.on('save-home', (_e, x) => { settings.homeX = x; saveSettings(); });
ipcMain.handle('init', () => ({ settings, state: { mode: settings.mode, phase: state.phase, paused: state.paused, nudge: state.nudge } }));
ipcMain.on('renderer-ready', () => {
  // replay anything that's waiting so a reloaded renderer catches up
  pushState();
  if (state.nudge) send('nudge', { kind: state.nudge });
});

// ---------- app lifecycle ----------
if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  loadSettings();
  resetWater();
  if (settings.mode === 'work') startFocus(); else state.phase = 'idle';

  createWindow();
  tray = new Tray(trayIcon());
  tray.on('click', () => { buildMenu(); tray.popUpContextMenu(); });
  buildMenu(); updateTray();

  setInterval(tick, 1000);
  setInterval(buildMenu, 15 * 1000); // keep the status line fresh

  // timers use wall-clock deadlines; check straight away after waking up
  powerMonitor.on('resume', () => { tick(); buildMenu(); placeWindow(); });
  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);
});

app.on('window-all-closed', (e) => e.preventDefault());
