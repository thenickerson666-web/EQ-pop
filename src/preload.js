const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('app', {
  sound: (playing) => ipcRenderer.send('sound', playing),
  pcm: (handler) => ipcRenderer.on('pcm', (_e, id, rate, bytes) => handler(id, rate, bytes)),
  dismiss: () => ipcRenderer.send('dismiss'),
  config: () => ipcRenderer.invoke('config'),
  theme: () => ipcRenderer.invoke('theme'),
  sheets: () => ipcRenderer.invoke('sheets'),
});
