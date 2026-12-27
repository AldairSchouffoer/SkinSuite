const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);

contextBridge.exposeInMainWorld('backdrop', {
  init: call('init'),
  rescan: call('rescan'),
  applyWallpaper: call('applyWallpaper'),
  saveLayout: call('saveLayout'),
  setOwnLayout: call('setOwnLayout'),
  saveSettings: call('saveSettings'),
  searchPlace: call('searchPlace'),
  arrange: call('arrange'),
  pickPhoto: call('pickPhoto'),
  pickShortcuts: call('pickShortcuts'),
  pickSteamFolder: call('pickSteamFolder'),
  launch: call('launch'),
  openWorkshop: call('openWorkshop'),
  setClickable: (on) => ipcRenderer.send('setClickable', on),
  on: (name, fn) => {
    if (['state', 'data', 'mode'].includes(name)) ipcRenderer.on(`push:${name}`, (_e, v) => fn(v));
  },
});
