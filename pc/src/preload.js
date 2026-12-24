'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('host', {
  platform: 'desktop',
  call: (name, ...a) => ipcRenderer.invoke('call', name, ...a),
  send: (name, ...a) => ipcRenderer.send('send', name, ...a),
  on: f => ipcRenderer.on('event', (e, name, ...a) => f(name, ...a)),
});
