// Finds Steam, Wallpaper Engine and every wallpaper on this PC, and sends commands to Wallpaper Engine.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const APP_ID = '431960';

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { windowsHide: true, timeout: 8000 }, (err, stdout) => resolve({ ok: !err, out: String(stdout || '') }));
});

async function steamRoots(manual) {
  const roots = [];
  if (manual) roots.push(manual);
  if (process.platform === 'win32') {
    const reg = await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
    const m = reg.out.match(/SteamPath\s+REG_SZ\s+(.+)/);
    if (m) roots.push(path.normalize(m[1].trim()));
    roots.push('C:\\Program Files (x86)\\Steam');
  }
  // Steam can keep games on several drives; libraryfolders.vdf lists them.
  for (const root of [...roots]) {
    try {
      const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const [, p] of vdf.matchAll(/"path"\s+"([^"]+)"/g)) roots.push(path.normalize(p.replace(/\\\\/g, '\\')));
    } catch {}
  }
  const seen = new Set();
  return roots.filter((r) => {
    const k = r.toLowerCase().replace(/[\\/]+$/, '');
    return seen.has(k) ? false : seen.add(k);
  });
}

function readProject(dir) {
  try {
    const raw = fs.readFileSync(path.join(dir, 'project.json'), 'utf8').replace(/^\uFEFF/, '');
    const j = JSON.parse(raw);
    return j && typeof j === 'object' ? j : null;
  } catch { return null; }
}

function scanFolder(folder, source) {
  let names;
  try { names = fs.readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  const items = [];
  for (const n of names) {
    if (!n.isDirectory()) continue;
    const dir = path.join(folder, n.name);
    const j = readProject(dir);
    if (!j) continue;
    let added = 0;
    try { added = fs.statSync(dir).birthtimeMs; } catch {}
    items.push({
      id: `${source}-${n.name}`,
      folder: n.name,
      dir,
      title: String(j.title || n.name),
      type: j.type ? String(j.type).toLowerCase() : (j.dependency ? 'preset' : 'other'),
      tags: Array.isArray(j.tags) ? j.tags.map(String) : [],
      preview: j.preview ? path.join(dir, path.basename(String(j.preview))) : null,
      source,
      added,
    });
  }
  return items;
}

async function scan(manual) {
  const roots = await steamRoots(manual);
  let enginePath = null;
  const items = [];
  for (const root of roots) {
    const apps = path.join(root, 'steamapps');
    const engine = path.join(apps, 'common', 'wallpaper_engine');
    if (!enginePath && fs.existsSync(engine)) enginePath = engine;
    items.push(...scanFolder(path.join(apps, 'workshop', 'content', APP_ID), 'workshop'));
    items.push(...scanFolder(path.join(engine, 'projects', 'myprojects'), 'mine'));
    items.push(...scanFolder(path.join(engine, 'projects', 'defaultprojects'), 'builtin'));
  }
  return { enginePath, items };
}

function engineExe(enginePath) {
  if (!enginePath) return null;
  return ['wallpaper64.exe', 'wallpaper32.exe'].map((f) => path.join(enginePath, f)).find((f) => fs.existsSync(f)) || null;
}

async function engineRunning() {
  const r = await run('tasklist', ['/NH', '/FO', 'CSV']);
  return /"wallpaper(32|64)\.exe"/i.test(r.out);
}

async function apply(enginePath, item, monitor) {
  const exe = engineExe(enginePath);
  if (!exe) return { ok: false, error: 'Wallpaper Engine was not found. Choose your Steam folder in Settings.' };
  if (!(await engineRunning())) {
    // Commands only work while Wallpaper Engine is running, so start it first.
    spawn(exe, [], { detached: true, stdio: 'ignore', cwd: enginePath }).on('error', () => {}).unref();
    for (let i = 0; i < 20 && !(await engineRunning()); i++) await new Promise((r) => setTimeout(r, 500));
    await new Promise((r) => setTimeout(r, 3000));
  }
  const args = ['-control', 'openWallpaper', '-file', path.join(item.dir, 'project.json'), '-monitor', String(monitor)];
  const r = await run(exe, args);
  return r.ok ? { ok: true } : { ok: false, error: 'Wallpaper Engine did not accept the change. Check that it is running, then try again.' };
}

// Which wallpaper is showing now, so changes made inside Wallpaper Engine are noticed too.
async function current(enginePath, monitor, items) {
  const exe = engineExe(enginePath);
  if (!exe || !(await engineRunning())) return null;
  const { out } = await run(exe, ['-control', 'getWallpaper', '-monitor', String(monitor)]);
  const p = out.trim().replace(/\//g, '\\').toLowerCase();
  if (!p) return null;
  const hit = items.find((i) => p.startsWith(i.dir.toLowerCase() + '\\'));
  return hit ? hit.id : null;
}

module.exports = { scan, apply, current, APP_ID };
