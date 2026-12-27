const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, net, protocol, screen, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const library = require('./library');
const weather = require('./weather');
const layer = require('./desktop-layer');

if (!app.requestSingleInstanceLock()) app.quit();

protocol.registerSchemesAsPrivileged([{ scheme: 'backdrop', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.setAppUserModelId('Backdrop');

// ---------- saved state ----------

const STATE_FILE = path.join(app.getPath('userData'), 'state.json');
const DEFAULTS = {
  settings: { place: null, units: 'c', hour12: false, startup: false, steamPath: null, screenMap: {}, visible: true },
  layouts: {},   // "<screen>:default" or "<screen>:<wallpaper id>" -> list of widgets
  showing: {},   // screen -> wallpaper id
};

let state = structuredClone(DEFAULTS);
try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  state = { ...state, ...saved, settings: { ...DEFAULTS.settings, ...saved.settings } };
} catch (e) {
  // A damaged file is kept aside rather than overwritten.
  if (e.code !== 'ENOENT') try { fs.copyFileSync(STATE_FILE, STATE_FILE + '.damaged'); } catch {}
}

let saveTimer = null;
function writeState() {
  clearTimeout(saveTimer);
  saveTimer = null;
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(state, null, 1));
  fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
}
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(writeState, 400); };

// ---------- live data shared by all windows ----------

let lib = { enginePath: null, items: [] };
let live = { weather: null, weatherError: null, sys: null, icons: {} };
let control = null;
let tray = null;
let quitting = false;
let arranging = null;               // screen index being arranged on the desktop
const overlays = new Map();         // screen index -> window

const screens = () => {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays()
    .sort((a, b) => (b.id === primary) - (a.id === primary) || a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
    .map((d, i) => ({ index: i, area: overlayArea(d), label: d.id === primary ? 'Main screen' : `Screen ${i + 1}` }));
};

// One pixel short of the full screen, so Windows and Wallpaper Engine never mistake it for a fullscreen game.
const overlayArea = (d) => ({ ...d.workArea, height: d.workArea.height - 1 });

const engineScreen = (i) => state.settings.screenMap[i] ?? i;
const layoutKey = (i) => {
  const own = `${i}:${state.showing[i]}`;
  return state.showing[i] && state.layouts[own] ? own : `${i}:default`;
};

const publicState = () => ({
  settings: state.settings,
  screens: screens(),
  showing: state.showing,
  layouts: Object.fromEntries(screens().map(({ index }) => [index, {
    own: layoutKey(index) !== `${index}:default`,
    widgets: state.layouts[layoutKey(index)] || [],
  }])),
  engineFound: !!lib.enginePath,
});

const windows = () => [control, ...overlays.values()].filter((w) => w && !w.isDestroyed());
const push = (name, value, except) => windows().forEach((w) => { if (w.webContents !== except) w.webContents.send(`push:${name}`, value); });
const pushState = (except) => push('state', publicState(), except);

const allWidgets = () => Object.values(state.layouts).flat();
const shownWidgets = () => screens().flatMap(({ index }) => state.layouts[layoutKey(index)] || []);

// ---------- weather and system ----------

async function refreshWeather() {
  const { place, units } = state.settings;
  if (!place) { live.weather = null; return push('data', live); }
  try {
    live.weather = await weather.forecast(place, units);
    live.weatherError = null;
  } catch (e) {
    // Keep the last good forecast on screen; widgets show its age once it is old.
    live.weatherError = 'Weather is not reachable right now.';
    setTimeout(refreshWeather, 60_000).unref?.();
  }
  push('data', live);
}

let lastCpu = null;
function readSystem() {
  const t = os.cpus().reduce((a, c) => {
    const total = Object.values(c.times).reduce((x, y) => x + y, 0);
    return { idle: a.idle + c.times.idle, total: a.total + total };
  }, { idle: 0, total: 0 });
  const cpu = lastCpu && t.total > lastCpu.total ? 1 - (t.idle - lastCpu.idle) / (t.total - lastCpu.total) : 0;
  lastCpu = t;
  let disk = null;
  try {
    const s = fs.statfsSync(process.platform === 'win32' ? (process.env.SystemDrive || 'C:') + '\\' : '/');
    disk = { used: 1 - s.bavail / s.blocks, free: s.bavail * s.bsize };
  } catch {}
  return { cpu, mem: { used: 1 - os.freemem() / os.totalmem(), total: os.totalmem(), free: os.freemem() }, disk, uptime: os.uptime() };
}

async function loadIcons() {
  for (const w of allWidgets()) {
    for (const s of w.type === 'shortcuts' ? w.cfg.items || [] : []) {
      if (live.icons[s.path]) continue;
      try { live.icons[s.path] = (await app.getFileIcon(s.path, { size: 'large' })).toDataURL(); } catch {}
    }
  }
  push('data', live);
}

// ---------- windows ----------

const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false };

function guard(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function openControl() {
  if (control && !control.isDestroyed()) {
    if (control.isMinimized()) control.restore();
    control.show();
    return control.focus();
  }
  const area = screen.getPrimaryDisplay().workAreaSize;
  control = new BrowserWindow({
    width: Math.min(1440, area.width - 40), height: Math.min(900, area.height - 40), minWidth: 1040, minHeight: 640,
    backgroundColor: '#15171a', title: 'Backdrop', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true, webPreferences,
  });
  guard(control);
  control.loadFile(path.join(__dirname, 'ui', 'control.html'));
  control.on('focus', () => noticeWallpaper());
  control.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    control.hide();
    if (!state.settings.trayHint) {
      state.settings.trayHint = true;
      saveSoon();
      tray?.displayBalloon?.({ title: 'Your widgets stay on', content: 'Open Backdrop again from its icon next to the clock.' });
    }
  });
}

function openOverlay({ index, area }) {
  const win = new BrowserWindow({
    ...area, transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, show: false, type: process.platform === 'win32' ? 'toolbar' : undefined, webPreferences,
  });
  guard(win);
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'ui', 'overlay.html'), { query: { screen: String(index) } });
  win.once('ready-to-show', () => {
    win.setBounds(area);
    if (state.settings.visible) win.showInactive();
    layer.pin(win);
  });
  win.on('closed', () => {
    if (overlays.get(index) !== win) return;
    // Restarting Explorer takes the desktop, and this window, with it. Put it back.
    overlays.delete(index);
    if (!quitting) setTimeout(syncOverlays, 3000);
  });
  overlays.set(index, win);
}

function syncOverlays() {
  if (quitting) return;
  const wanted = screens();
  for (const [i, w] of overlays) {
    if (!wanted[i] || w.isDestroyed()) { overlays.delete(i); if (!w.isDestroyed()) w.destroy(); }
  }
  for (const s of wanted) {
    const w = overlays.get(s.index);
    if (w) { w.setBounds(s.area); if (arranging !== s.index) layer.sink(w); } else openOverlay(s);
  }
  pushState();
}

function setArranging(index) {
  const previous = arranging !== null ? overlays.get(arranging) : null;
  if (previous && !previous.isDestroyed()) {
    previous.webContents.send('push:mode', 'live');
    previous.setAlwaysOnTop(false);
    previous.setFocusable(false);
    previous.setIgnoreMouseEvents(true, { forward: true });
    layer.pin(previous);
    if (!state.settings.visible) previous.hide();
  }
  arranging = index;
  if (index === null) return openControl();
  const win = overlays.get(index);
  if (!win) { arranging = null; return; }
  control?.hide();
  win.setIgnoreMouseEvents(false);
  win.setFocusable(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.show();
  win.focus();
  win.webContents.send('push:mode', 'arrange');
}

function setVisible(on) {
  state.settings.visible = on;
  saveSoon();
  for (const w of overlays.values()) { if (on) { w.showInactive(); layer.pin(w); } else w.hide(); }
  buildTray();
  pushState();
}

function buildTray() {
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip('Backdrop');
    tray.on('click', openControl);
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Backdrop', click: openControl },
    { label: 'Show widgets', type: 'checkbox', checked: state.settings.visible, click: (i) => setVisible(i.checked) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

// ---------- wallpapers ----------

const publicItems = () => lib.items.map(({ dir, preview, ...i }) => ({ ...i, hasPreview: !!preview }));

async function rescan() {
  lib = await library.scan(state.settings.steamPath);
  return publicItems();
}

let noticing = false;
async function noticeWallpaper() {
  if (noticing || !lib.enginePath) return;
  noticing = true;
  try {
    let changed = false;
    for (const { index } of screens()) {
      const id = await library.current(lib.enginePath, engineScreen(index), lib.items);
      if (id && id !== state.showing[index]) { state.showing[index] = id; changed = true; }
    }
    if (changed) { saveSoon(); pushState(); }
  } finally { noticing = false; }
}

// ---------- requests from the interface ----------

const handle = (name, fn) => ipcMain.handle(name, (e, ...args) => fn(e, ...args));

handle('init', () => ({ state: publicState(), data: live, items: publicItems() }));
handle('rescan', async () => { const items = await rescan(); pushState(); noticeWallpaper(); return items; });

handle('applyWallpaper', async (_e, id, index) => {
  const item = lib.items.find((i) => i.id === id);
  if (!item) return { ok: false, error: 'That wallpaper is no longer in your library.' };
  const r = await library.apply(lib.enginePath, item, engineScreen(index));
  if (r.ok) { state.showing[index] = id; saveSoon(); pushState(); }
  return r;
});

handle('saveLayout', (e, index, widgets) => {
  if (!Array.isArray(widgets)) return;
  state.layouts[layoutKey(index)] = widgets;
  saveSoon();
  pushState(e.sender);
  loadIcons();
});

handle('setOwnLayout', (_e, index, own) => {
  const id = state.showing[index];
  if (!id) return;
  const key = `${index}:${id}`;
  if (own) state.layouts[key] ??= structuredClone(state.layouts[`${index}:default`] || []);
  else delete state.layouts[key];
  saveSoon();
  pushState();
});

handle('saveSettings', (_e, patch) => {
  const before = state.settings;
  state.settings = { ...before, ...patch };
  if ('startup' in patch && process.platform === 'win32') {
    app.setLoginItemSettings({ openAtLogin: patch.startup, name: 'Backdrop', path: process.execPath, args: [`"${app.getAppPath()}"`, '--hidden'] });
  }
  if ('place' in patch || 'units' in patch) refreshWeather();
  if ('visible' in patch) setVisible(patch.visible);
  saveSoon();
  pushState();
});

handle('searchPlace', async (_e, name) => {
  try { return { ok: true, results: await weather.search(String(name)) }; } catch { return { ok: false }; }
});

handle('arrange', (_e, index) => setArranging(index));

const pickedPhotos = new Set();
handle('pickPhoto', async () => {
  const r = await dialog.showOpenDialog(control, { title: 'Choose a photo', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] }] });
  if (r.canceled) return null;
  pickedPhotos.add(r.filePaths[0]);
  return r.filePaths[0];
});

handle('pickShortcuts', async () => {
  const r = await dialog.showOpenDialog(control, {
    title: 'Choose apps or files', properties: ['openFile', 'multiSelections', 'dontAddToRecent'],
    defaultPath: process.platform === 'win32' ? path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs') : undefined,
  });
  return r.canceled ? [] : r.filePaths.map((p) => ({ path: p, name: path.basename(p).replace(/\.(lnk|exe|url)$/i, '') }));
});

handle('pickSteamFolder', async () => {
  const r = await dialog.showOpenDialog(control, { title: 'Choose the folder that contains "steamapps"', properties: ['openDirectory'] });
  if (r.canceled) return null;
  state.settings.steamPath = r.filePaths[0].replace(/[\\/]steamapps[\\/]?$/i, '');
  saveSoon();
  const items = await rescan();
  pushState();
  return items;
});

// Only opens things the person added to a Shortcuts widget.
handle('launch', async (_e, target) => {
  if (allWidgets().some((w) => w.type === 'shortcuts' && (w.cfg.items || []).some((s) => s.path === target))) await shell.openPath(target);
});

handle('openWorkshop', () => shell.openExternal(`steam://url/SteamWorkshopPage/${library.APP_ID}`));

ipcMain.on('setClickable', (e, on) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win && arranging === null && win !== control) win.setIgnoreMouseEvents(!on, { forward: true });
});

// ---------- start ----------

app.on('second-instance', openControl);
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; writeState(); });

app.whenReady().then(async () => {
  // Serves wallpaper previews and chosen photos, and nothing else on the disk.
  protocol.handle('backdrop', (req) => {
    const u = new URL(req.url);
    let file = null;
    if (u.host === 'preview') file = lib.items.find((i) => i.id === decodeURIComponent(u.pathname.slice(1)))?.preview;
    if (u.host === 'photo') {
      const wanted = u.searchParams.get('path');
      if (pickedPhotos.has(wanted) || allWidgets().some((w) => w.type === 'photo' && w.cfg.path === wanted)) file = wanted;
    }
    return file ? net.fetch(pathToFileURL(file).href).catch(() => new Response(null, { status: 404 })) : new Response(null, { status: 404 });
  });

  await rescan();
  buildTray();
  syncOverlays();
  if (!process.argv.includes('--hidden')) openControl();

  live.sys = readSystem();
  setInterval(() => {
    if (!shownWidgets().some((w) => w.type === 'system') && !control?.isVisible()) return;
    live.sys = readSystem();
    push('data', live);
  }, 2000);
  refreshWeather();
  setInterval(refreshWeather, 15 * 60_000);
  loadIcons();
  noticeWallpaper();
  setInterval(noticeWallpaper, 30_000);

  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(syncOverlays, 500));
});
