const api = window.backdrop;
const $ = (id) => document.getElementById(id);

let state = null;
let live = {};
let items = [];
let screenIndex = 0;
let type = 'all';
let busyId = null;

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k !== null && k !== undefined));
  return n;
}

// ---------- messages ----------

let toastTimer;
function toast(text, undo) {
  const [label, button] = $('toast').children;
  label.textContent = text;
  button.hidden = !undo;
  button.onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 8000 : 5000);
}

function chips(box, options, value, pick) {
  box.replaceChildren(...options.map(([v, label]) => {
    const b = el('button', { type: 'button', textContent: label, onclick: () => pick(v) });
    b.setAttribute('aria-pressed', v === value);
    return b;
  }));
}

// ---------- wallpapers ----------

const TYPE_NAMES = { scene: 'Scene', web: 'Web', video: 'Video', application: 'App', preset: 'Preset', other: 'Other' };

function renderTypes() {
  const found = Object.keys(TYPE_NAMES).filter((t) => items.some((i) => i.type === t));
  chips($('types'), [['all', `All ${items.length}`], ...found.map((t) => [t, TYPE_NAMES[t]])], type, (t) => { type = t; renderTypes(); renderGrid(); });
}

function renderGrid() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = items
    .filter((i) => type === 'all' || i.type === type)
    .filter((i) => { const t = `${i.title} ${i.tags.join(' ')}`.toLowerCase(); return words.every((w) => t.includes(w)); })
    .sort((a, b) => b.added - a.added);
  if (!list.length) {
    const why = items.length ? 'No wallpapers match. Try another word or type.'
      : state.engineFound ? 'No wallpapers downloaded yet. Use "Get more" to open the Workshop.'
        : 'Wallpaper Engine was not found. Choose your Steam folder in Settings.';
    return $('grid').replaceChildren(el('p', { className: 'none', textContent: why }));
  }
  $('grid').replaceChildren(...list.map((i) => {
    const thumb = i.hasPreview
      ? el('img', { className: 'thumb', loading: 'lazy', alt: '', src: previewUrl(i.id) })
      : el('div', { className: 'thumb' });
    const b = el('button', { className: 'wall', title: i.title, onclick: () => useWallpaper(i.id) }, thumb, el('span', { textContent: i.title }));
    b.dataset.id = i.id;
    return b;
  }));
  markWallpaper();
}

const previewUrl = (id) => `backdrop://preview/${encodeURIComponent(id)}`;

function markWallpaper() {
  for (const b of $('grid').querySelectorAll('.wall')) {
    b.setAttribute('aria-pressed', b.dataset.id === state.showing[screenIndex]);
    b.classList.toggle('busy', b.dataset.id === busyId);
  }
}

async function useWallpaper(id) {
  if (busyId) return;
  busyId = id;
  markWallpaper();
  const r = await api.applyWallpaper(id, screenIndex);
  busyId = null;
  markWallpaper();
  if (!r.ok) toast(r.error);
}

// ---------- preview ----------

const stage = new Stage($('stage'), {
  width: 1920, height: 1080, edit: true,
  onChange: () => save(),
  onSelect: () => renderSide(),
  onCommand: (name, id) => name === 'remove' && removeWidget(id),
});

const save = () => { renderHint(); return api.saveLayout(screenIndex, stage.widgets); };

function fit() {
  const s = state?.screens[screenIndex];
  if (!s) return;
  const box = $('fit').getBoundingClientRect();
  const zoom = Math.min(box.width / s.area.width, box.height / s.area.height);
  $('preview').style.width = `${s.area.width * zoom}px`;
  $('preview').style.height = `${s.area.height * zoom}px`;
  stage.resize(s.area.width, s.area.height, zoom);
}
new ResizeObserver(fit).observe($('fit'));

function renderHint() {
  $('hint').hidden = stage.widgets.length > 0;
  $('hint').textContent = 'Pick a widget on the right to place it on your wallpaper';
}

function renderCenter() {
  chips($('screens'), state.screens.length > 1 ? state.screens.map((s) => [s.index, s.label]) : [], screenIndex, (i) => { screenIndex = i; applyState(state); });
  const now = items.find((i) => i.id === state.showing[screenIndex]);
  const src = now?.hasPreview ? previewUrl(now.id) : '';
  $('wall').hidden = !src;
  if (src && $('wall').getAttribute('src') !== src) $('wall').src = src;
  $('now-title').textContent = now ? now.title : 'No wallpaper picked yet';
  $('now-sub').textContent = now ? TYPE_NAMES[now.type] || 'Other' : 'Pick one on the left';
  $('own').disabled = !now;
  $('own').checked = !!state.layouts[screenIndex]?.own;
  fit();
  renderHint();
}

// ---------- widgets panel ----------

const SAMPLE = {
  sample: true, icons: {},
  settings: { place: { name: 'Lisbon' }, hour12: false },
  weather: {
    place: 'Your city', units: 'c', fetched: Date.now(), now: { temp: 21, feels: 20, humidity: 55, code: 2, wind: 12, day: true },
    days: [2, 0, 61, 3, 0].map((code, i) => ({
      date: new Date(Date.now() + i * 864e5).toISOString().slice(0, 10), code, max: 23 - i, min: 14 - i,
      sunrise: new Date().setHours(7, 0), sunset: new Date().setHours(19, 0),
    })),
  },
  sys: { cpu: 0.32, mem: { used: 0.55, total: 32 * 1024 ** 3, free: 14 * 1024 ** 3 }, disk: { used: 0.7, free: 280 * 1024 ** 3 } },
};
const SAMPLE_CFG = { shortcuts: { items: [{ name: 'Music', path: '' }, { name: 'Games', path: '' }, { name: 'Files', path: '' }] } };

const newConfig = (kind) => ({ ...LOOK, ...structuredClone(WIDGETS[kind].defaults) });

function renderGallery() {
  const groups = Map.groupBy(Object.entries(WIDGETS), ([, k]) => k.group);
  const parts = [el('h2', { textContent: 'Add a widget' })];
  for (const [group, list] of groups) {
    parts.push(el('div', {}, el('h3', { textContent: group }), el('div', { className: 'tiles' }, ...list.map(([id, k]) => {
      const node = el('div', {}, el('div', { className: 'body' }));
      const w = { type: id, cfg: { ...newConfig(id), ...SAMPLE_CFG[id], panel: 'none' } };
      styleWidget(node, w, 540);
      fill(node.firstChild, w, { ...SAMPLE, settings: { ...SAMPLE.settings, hour12: state.settings.hour12 } }, new Date());
      const tile = el('button', { className: 'tile', onclick: () => addWidget(id) }, el('div', { className: 'shot' }, node), el('span', { textContent: k.name }));
      tile.setAttribute('aria-label', `Add ${k.name}`);
      return tile;
    }))));
  }
  $('side').replaceChildren(...parts);
  // Shrink each sample to fit its tile.
  for (const shot of $('side').querySelectorAll('.shot')) {
    const w = shot.firstChild;
    const size = parseFloat(w.style.fontSize);
    w.style.fontSize = `${size * Math.min(108 / w.offsetWidth, 62 / w.offsetHeight)}px`;
  }
}

function addWidget(id) {
  const w = { id: crypto.randomUUID(), type: id, x: 0, y: 0, cfg: newConfig(id) };
  stage.set([...stage.widgets, w]);
  // Place it in the first free spot, trying the corners and centre before stepping down the screen.
  const n = stage.nodes.get(w.id);
  const [W, H, m] = [stage.width, stage.height, Math.round(stage.height * 0.04)];
  const [bw, bh] = [n.offsetWidth, n.offsetHeight];
  const others = stage.widgets.filter((x) => x !== w).map((x) => { const o = stage.nodes.get(x.id); return [o.offsetLeft, o.offsetTop, o.offsetWidth, o.offsetHeight]; });
  const free = ([x, y]) => others.every(([ox, oy, ow, oh]) => x + bw + 12 < ox || ox + ow + 12 < x || y + bh + 12 < oy || oy + oh + 12 < y);
  const spots = [[m, m], [W - bw - m, m], [m, H - bh - m], [W - bw - m, H - bh - m], [(W - bw) / 2, m], [(W - bw) / 2, H - bh - m]];
  for (let y = m; y < H - bh; y += 40) for (const x of [m, (W - bw) / 2, W - bw - m]) spots.push([x, y]);
  const [x, y] = spots.find(free) || [(W - bw) / 2, (H - bh) / 2];
  w.x = Math.max(0, x) / W;
  w.y = Math.max(0, y) / H;
  stage.draw();
  save();
  stage.select(w.id);
  if (WIDGETS[id].group === 'Weather' && !state.settings.place) openSettings();
}

function removeWidget(id) {
  const at = stage.widgets.findIndex((w) => w.id === id);
  if (at < 0) return;
  const [gone, where] = [stage.widgets[at], screenIndex];
  stage.set(stage.widgets.filter((w) => w.id !== id));
  save();
  toast(`${WIDGETS[gone.type].name} removed`, () => {
    if (where !== screenIndex) { screenIndex = where; applyState(state); }
    stage.set([...stage.widgets.slice(0, at), gone, ...stage.widgets.slice(at)]);
    save();
  });
}

function renderSide() {
  if (!state) return;
  const w = stage.widgets.find((x) => x.id === stage.selected);
  if (!w) return renderGallery();
  const kind = WIDGETS[w.type];
  const change = (key, value) => { w.cfg[key] = value; stage.draw(); save(); };
  const look = [
    { key: 'panel', label: 'Background', type: 'choice', options: [['none', 'None'], ['dark', 'Dark'], ['light', 'Light']] },
    { key: 'font', label: 'Font', type: 'choice', options: Object.entries(FONTS).map(([k, [, name]]) => [k, name]) },
    { key: 'scale', label: 'Size', type: 'range', min: 30, max: 500 },
    { key: 'opacity', label: 'Opacity', type: 'range', min: 10, max: 100 },
  ];
  $('side').replaceChildren(
    el('div', { className: 'head' }, el('h2', { textContent: kind.name }), el('button', { textContent: 'All widgets', onclick: () => stage.select(null) })),
    ...kind.fields.map((f) => field(f, w, change)),
    ...look.map((f) => field(f, w, change)),
    el('div', { className: 'pair' }, field({ key: 'color', label: 'Text color', type: 'color' }, w, change), field({ key: 'accent', label: 'Accent', type: 'color' }, w, change)),
    el('button', { className: 'danger', textContent: 'Remove widget', onclick: () => removeWidget(w.id) }),
  );
}

let fieldId = 0;
function field(f, w, change) {
  const value = w.cfg[f.key];
  const id = `f${++fieldId}`;
  const wrap = (input) => el('div', { className: 'field' }, el('label', { htmlFor: id, textContent: f.label }), input);
  const rerender = (v) => { change(f.key, v); renderSide(); };

  if (f.type === 'toggle') {
    return el('label', { className: 'switch' }, el('input', { type: 'checkbox', checked: value, onchange: (e) => change(f.key, e.target.checked) }), el('i'), el('span', { textContent: f.label }));
  }
  if (f.type === 'choice') {
    const box = el('div', { className: 'chips' });
    const paint = (v) => chips(box, f.options, v, (n) => { change(f.key, n); paint(n); });
    paint(value);
    return el('div', { className: 'field' }, el('span', { textContent: f.label }), box);
  }
  if (f.type === 'range') return wrap(el('input', { id, type: 'range', min: f.min, max: f.max, value, oninput: (e) => change(f.key, Number(e.target.value)) }));
  if (f.type === 'color') return wrap(el('input', { id, type: 'color', value, oninput: (e) => change(f.key, e.target.value) }));
  if (f.type === 'area') return wrap(el('textarea', { id, value, oninput: (e) => change(f.key, e.target.value) }));
  if (f.type === 'zone') {
    const s = el('select', { id, onchange: (e) => change(f.key, e.target.value) }, new Option('None', ''), ...ZONES.map((z) => new Option(z.replace(/_/g, ' '), z)));
    s.value = value;
    return wrap(s);
  }
  if (f.type === 'photo') {
    return el('div', { className: 'field' }, el('span', { textContent: f.label }), el('button', {
      textContent: value ? 'Change picture' : 'Choose picture',
      onclick: async () => { const p = await api.pickPhoto(); if (p) rerender(p); },
    }));
  }
  if (f.type === 'shortcuts') {
    return el('div', { className: 'field' }, el('span', { textContent: f.label }),
      ...value.map((s, i) => el('div', { className: 'row' }, el('span', { className: 'name', textContent: s.name }), removeButton(s.name, () => rerender(value.filter((_, n) => n !== i))))),
      el('button', { textContent: 'Add apps or files', onclick: async () => { const add = await api.pickShortcuts(); if (add.length) rerender([...value, ...add]); } }));
  }
  if (f.type === 'tasks') {
    const box = el('div', { className: 'field' }, el('span', { textContent: f.label }));
    value.forEach((t, i) => box.append(el('div', { className: 'row' },
      el('input', { type: 'text', value: t.text, ariaLabel: `Task ${i + 1}`, oninput: (e) => { t.text = e.target.value; change(f.key, value); } }),
      removeButton(t.text, () => rerender(value.filter((_, n) => n !== i))))));
    const add = el('input', { type: 'text', placeholder: 'Add a task and press Enter', ariaLabel: 'New task' });
    add.onkeydown = (e) => {
      if (e.key !== 'Enter' || !add.value.trim()) return;
      rerender([...value, { text: add.value.trim(), done: false }]);
      $('side').querySelector('[aria-label="New task"]').focus();
    };
    box.append(add);
    return box;
  }
  return wrap(el('input', { id, type: f.type === 'date' ? 'date' : 'text', value, placeholder: f.placeholder || '', oninput: (e) => change(f.key, e.target.value.trimStart()) }));
}

const removeButton = (name, onclick) => el('button', { className: 'x', textContent: '✕', ariaLabel: `Remove ${name}`, onclick });

// ---------- settings ----------

function renderSettings() {
  const s = state.settings;
  chips($('units'), [['c', 'Celsius'], ['f', 'Fahrenheit']], s.units, (units) => api.saveSettings({ units }));
  chips($('hours'), [[false, '24 hour'], [true, '12 hour']], s.hour12, (hour12) => api.saveSettings({ hour12 }));
  $('startup').checked = s.startup;
  $('visible').checked = s.visible;
  if (document.activeElement !== $('place')) $('place').value = s.place?.name || '';
  $('map-field').hidden = state.screens.length < 2;
  $('map').replaceChildren(...state.screens.map((x) => {
    const pick = el('select', { onchange: (e) => api.saveSettings({ screenMap: { ...s.screenMap, [x.index]: Number(e.target.value) } }) }, ...state.screens.map((y) => new Option(`Monitor ${y.index + 1}`, y.index)));
    pick.value = s.screenMap[x.index] ?? x.index;
    return el('label', {}, x.label, pick);
  }));
  $('steam-state').textContent = state.engineFound ? `Wallpaper Engine found, ${items.length} wallpapers` : 'Wallpaper Engine was not found';
}

function openSettings() {
  $('places').replaceChildren();
  renderSettings();
  if (!$('settings').open) $('settings').showModal();
  $('place').focus();
}

$('place-form').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('place').value.trim();
  if (!q) return;
  $('places').textContent = 'Searching…';
  const r = await api.searchPlace(q);
  if (!r.ok) return void ($('places').textContent = 'The weather service could not be reached. Check your connection and try again.');
  if (!r.results.length) return void ($('places').textContent = 'No city found with that name.');
  $('places').replaceChildren(...r.results.map((p) => el('button', {
    type: 'button',
    onclick: async () => { await api.saveSettings({ place: p }); $('place').value = p.name; $('places').textContent = `Weather is set to ${p.name}.`; },
  }, `${p.name} `, el('small', { textContent: p.region }))));
};

$('startup').onchange = (e) => api.saveSettings({ startup: e.target.checked });
$('visible').onchange = (e) => api.saveSettings({ visible: e.target.checked });
$('steam').onclick = async () => { const list = await api.pickSteamFolder(); if (list) setItems(list); };
$('settings-open').onclick = openSettings;
$('settings-close').onclick = () => $('settings').close();

// ---------- wiring ----------

$('search').oninput = renderGrid;
$('workshop').onclick = () => api.openWorkshop();
$('arrange').onclick = () => api.arrange(screenIndex);
$('own').onchange = (e) => {
  const kept = structuredClone(stage.widgets);
  const own = e.target.checked;
  api.setOwnLayout(screenIndex, own);
  if (own) toast('This wallpaper now keeps its own widgets');
  else toast('Back to the shared widgets', async () => { await api.setOwnLayout(screenIndex, true); stage.set(kept); save(); });
};
addEventListener('keydown', (e) => {
  if ($('settings').open) return;
  if (!stage.handleKey(e) && e.key === 'Escape') stage.select(null);
});

function applyState(s) {
  state = s;
  if (!state.screens[screenIndex]) screenIndex = 0;
  stage.setData({ ...live, settings: state.settings });
  stage.set(state.layouts[screenIndex].widgets);
  renderCenter();
  markWallpaper();
  renderSettings();
  renderSide();
}

function setItems(list) {
  items = list;
  renderTypes();
  renderGrid();
  renderCenter();
  renderSettings();
}

api.on('data', (d) => { live = d; if (state) stage.setData({ ...live, settings: state.settings }); });
api.on('state', applyState);

// New Workshop downloads show up when you come back to this window.
let lastScan = Date.now();
addEventListener('focus', async () => {
  if (!state || Date.now() - lastScan < 5000) return;
  lastScan = Date.now();
  const list = await api.rescan();
  if (JSON.stringify(list) !== JSON.stringify(items)) setItems(list);
});

api.init().then((r) => {
  live = r.data;
  state = r.state;
  items = r.items;
  applyState(state);
  setItems(items);
});
