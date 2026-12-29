'use strict';
/** The one door out of the box a skill's script runs in: asking Krys to use one of its tools. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('krysHost', { call: (name, args) => ipcRenderer.invoke('krys-skill-tool', name, args) });
