// Bridge between the renderer and the main process (context isolated).
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  init: () => ipcRenderer.invoke('init'),
  ready: () => ipcRenderer.send('renderer-ready'),
  setMouseOverCat: (over) => ipcRenderer.send('mouse-over-cat', !!over),
  catClicked: () => ipcRenderer.send('cat-clicked'),
  saveHome: (x) => ipcRenderer.send('save-home', x),
  on: (fn) => ipcRenderer.on('cat', (_e, msg) => fn(msg)),
});
