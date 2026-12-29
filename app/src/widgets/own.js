// Widgets people make themselves: layers of text, pictures, shapes and live values on top of each other.
// These can come from a file of someone else, so everything in here is checked and escaped.
import { convertFileSrc } from '@tauri-apps/api/core';
import { esc, familyOf, fmt, isColor, KEYS, sky, timeOf } from './widgets.js';

const num = (value, low, high, usual) => {
  const n = Number(value);
  return value !== '' && value !== null && Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : usual;
};

// ---------- live values ----------

const share = (from, to, now) => (now - from) / (to - from);
const gb = (bytes) => Math.round(bytes / 1024 ** 3);
const percent = (part) => (part === undefined ? '–' : `${Math.round(part * 100)}%`);
const wx = (use) => (d) => (d.weather ? use(d.weather) : '–');
const degrees = (n) => `${Math.round(n)}°`;

/** What can stand in a text between { and }. `from` is the widget whose data it needs. */
export const VALUES = {
  time: ['Time', (d, now) => timeOf(now, d.settings.hour12)],
  hours: ['Hours', (d, now) => String(d.settings.hour12 ? now.getHours() % 12 || 12 : now.getHours()).padStart(d.settings.hour12 ? 1 : 2, '0')],
  minutes: ['Minutes', (d, now) => String(now.getMinutes()).padStart(2, '0')],
  seconds: ['Seconds', (d, now) => String(now.getSeconds()).padStart(2, '0')],
  weekday: ['Weekday', (d, now) => fmt(now, { weekday: 'long' })],
  day: ['Day', (d, now) => String(now.getDate())],
  month: ['Month', (d, now) => fmt(now, { month: 'long' })],
  year: ['Year', (d, now) => String(now.getFullYear())],
  temperature: ['Temperature', wx((w) => degrees(w.now.temp)), 'weather'],
  weather: ['Weather', wx((w) => sky(w.now.code, w.now.day).label), 'weather'],
  high: ['Highest today', wx((w) => degrees(w.days[0].max)), 'weather'],
  low: ['Lowest today', wx((w) => degrees(w.days[0].min)), 'weather'],
  city: ['City', wx((w) => w.place), 'weather'],
  processor: ['Processor', (d) => percent(d.sys?.cpu), 'system'],
  memory: ['Memory', (d) => percent(d.sys?.mem.used), 'system'],
  free: ['Free on the drive', (d) => (d.sys?.disk ? `${gb(d.sys.disk.free)} GB` : '–'), 'system'],
  song: ['Song', (d) => d.media?.title || 'Nothing playing', 'media'],
  artist: ['Artist', (d) => d.media?.artist || '', 'media'],
};
const written = (text, d, now) => String(text ?? '').replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(VALUES, key) ? VALUES[key][1](d, now) : all));

const songAt = (p, now) => (p?.duration ? Math.min(1, (p.position + (p.playing ? Math.max(0, now - p.at) / 1000 : 0)) / p.duration) : 0);
/** What a meter can show, from 0 to 1. */
const METERS = {
  processor: ['Processor', (d) => d.sys?.cpu, 'system'],
  memory: ['Memory', (d) => d.sys?.mem.used, 'system'],
  drive: ['Drive', (d) => d.sys?.disk?.used, 'system'],
  song: ['Song', (d, now) => songAt(d.media, now), 'media'],
  minute: ['This minute', (d, now) => now.getSeconds() / 60],
  hour: ['This hour', (d, now) => (now.getMinutes() * 60 + now.getSeconds()) / 3600],
  day: ['Today', (d, now) => share(new Date(now.getFullYear(), now.getMonth(), now.getDate()), new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), now)],
  year: ['This year', (d, now) => share(new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear() + 1, 0, 1), now)],
};

// ---------- layers ----------

const WIDTH = { key: 'w', label: 'Width', type: 'range', min: 0.2, max: 60, step: 0.1 };
const HEIGHT = { key: 'h', label: 'Height', type: 'range', min: 0.1, max: 60, step: 0.1 };
const COLOR = { key: 'color', label: 'Color', type: 'color' };
const ROUND = { key: 'round', label: 'Rounded corners', type: 'range', min: 0, max: 50, unit: '%' };
const size = (l) => `width:${num(l.w, 0.1, 60, 6)}em;height:${num(l.h, 0.1, 60, 6)}em`;
const paint = (value, usual = 'currentColor') => (value === 'accent' ? 'var(--accent)' : isColor(value) ? value : usual);
const list = (all) => Object.entries(all).map(([key, [name]]) => [key, name]);

/** The kinds of layers. `accent` as a colour means the accent colour of the widget. */
export const LAYERS = {
  text: {
    name: 'Text',
    start: { text: 'Your text', w: 10, size: 1.5, font: 'outfit', weight: 500, color: '#ffffff', align: 'left' },
    fields: [
      { key: 'text', label: 'Text', type: 'live' },
      { key: 'size', label: 'Letter size', type: 'range', min: 0.3, max: 20, step: 0.1 },
      { key: 'font', label: 'Font', type: 'font' },
      { key: 'weight', label: 'Thickness', type: 'range', min: 100, max: 900, step: 100 },
      COLOR,
      { key: 'align', label: 'Align', type: 'choice', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] },
      WIDTH,
    ],
    html(l, d, now) {
      const letters = num(l.size, 0.3, 20, 1.5);
      const align = ['center', 'right'].includes(l.align) ? l.align : 'left';
      // The width counts in the widget's letters, not in its own.
      return `<div class="own-text" style="width:${(num(l.w, 0.2, 60, 10) / letters).toFixed(3)}em;font-size:${letters}em;font-weight:${num(l.weight, 100, 900, 500)};color:${paint(l.color)};text-align:${align};font-family:'${esc(familyOf(l.font).replaceAll("'", ''))}','Segoe UI',sans-serif">${esc(written(l.text, d, now))}</div>`;
    },
  },
  shape: {
    name: 'Shape',
    start: { w: 8, h: 5, color: '#ffffff', round: 8, shape: 'box', line: 0 },
    fields: [
      { key: 'shape', label: 'Shape', type: 'choice', options: [['box', 'Box'], ['circle', 'Circle'], ['heart', 'Heart'], ['star', 'Star']] },
      COLOR,
      { key: 'line', label: 'Only the edge', type: 'range', min: 0, max: 2, step: 0.05, when: (l) => ['box', 'circle'].includes(l.shape) },
      { ...ROUND, when: (l) => l.shape === 'box' },
      WIDTH, HEIGHT,
    ],
    html(l) {
      const color = paint(l.color);
      const path = { heart: 'M50 92C10 60 2 40 8 24 16 4 40 6 50 26 60 6 84 4 92 24c6 16-2 36-42 68z', star: 'M50 4l14 31 34 4-25 23 7 34-30-17-30 17 7-34L2 39l34-4z' }[l.shape];
      if (path) return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="${size(l)}"><path d="${path}" fill="${color}"/></svg>`;
      const line = num(l.line, 0, 2, 0);
      const look = line ? `border:${line}em solid ${color}` : `background:${color}`;
      return `<div style="${size(l)};${look};border-radius:${l.shape === 'circle' ? 50 : num(l.round, 0, 50, 0)}%"></div>`;
    },
  },
  picture: {
    name: 'Picture',
    start: { path: '', w: 8, h: 8, round: 4 },
    fields: [{ key: 'path', label: 'Picture', type: 'picture' }, ROUND, WIDTH, HEIGHT],
    html: (l) => (l.path
      ? `<img src="${esc(convertFileSrc(String(l.path)))}" alt="" style="${size(l)};border-radius:${num(l.round, 0, 50, 0)}%">`
      : `<div class="own-empty" style="${size(l)}">Choose a picture</div>`),
  },
  cover: {
    name: 'Album cover', from: 'media',
    start: { w: 8, h: 8, round: 4 }, fields: [ROUND, WIDTH, HEIGHT],
    html: (l, d) => (d.media?.art
      ? `<img src="${esc(d.media.art)}" alt="" style="${size(l)};border-radius:${num(l.round, 0, 50, 0)}%">`
      : `<div class="own-empty" style="${size(l)};border-radius:${num(l.round, 0, 50, 0)}%">♪</div>`),
  },
  sky: {
    name: 'Weather symbol', from: 'weather',
    start: { w: 4, h: 4, color: '#ffffff' }, fields: [COLOR, WIDTH, HEIGHT],
    html: (l, d) => `<div class="own-sky" style="${size(l)};color:${paint(l.color)}">${sky(d.weather?.now.code ?? 2, d.weather?.now.day ?? true).svg}</div>`,
  },
  meter: {
    name: 'Meter',
    start: { value: 'processor', shape: 'bar', w: 10, h: 0.5, color: 'accent', thick: 10 },
    fields: [
      { key: 'value', label: 'Shows', type: 'select', options: list(METERS) },
      { key: 'shape', label: 'Shape', type: 'choice', options: [['bar', 'Bar'], ['up', 'Upward'], ['ring', 'Ring']] },
      COLOR,
      { key: 'thick', label: 'Thickness', type: 'range', min: 2, max: 40, when: (l) => l.shape === 'ring' },
      WIDTH, HEIGHT,
    ],
    html(l, d, now) {
      const known = Object.hasOwn(METERS, l.value) ? METERS[l.value] : METERS.day;
      const part = num((known[1](d, now) ?? 0) * 100, 0, 100, 0).toFixed(1);
      const color = paint(l.color);
      if (l.shape === 'ring') {
        const thick = num(l.thick, 2, 40, 10);
        const circle = `cx="50" cy="50" r="${50 - thick / 2}" fill="none" stroke="${color}" stroke-width="${thick}"`;
        return `<svg viewBox="0 0 100 100" style="${size(l)};rotate:-90deg"><circle ${circle} opacity=".22"/><circle ${circle} pathLength="100" stroke-dasharray="${part} 100"/></svg>`;
      }
      const [fill, side] = l.shape === 'up' ? [`height:${part}%`, 'bottom:0;left:0;right:0'] : [`width:${part}%`, 'left:0;top:0;bottom:0'];
      return `<div class="own-meter" style="${size(l)};color:${color}"><i style="${side};${fill}"></i></div>`;
    },
  },
  button: {
    name: 'Music button', from: 'media',
    start: { act: 'toggle', w: 2.4, h: 2.4, color: '#ffffff' },
    fields: [
      { key: 'act', label: 'Does', type: 'choice', options: [['previous', 'Previous'], ['toggle', 'Play and pause'], ['next', 'Next']] },
      COLOR, WIDTH, HEIGHT,
    ],
    html(l, d) {
      const act = ['previous', 'next'].includes(l.act) ? l.act : 'toggle';
      const icon = { previous: KEYS.previous, next: KEYS.next, toggle: d.media?.playing ? KEYS.pause : KEYS.play }[act];
      return `<button data-act="${act}" aria-label="${act}" style="${size(l)};color:${paint(l.color)}">${icon}</button>`;
    },
  },
};
const SHARED = ['x', 'y', 'turn', 'see'];

export function ownHtml(c, d, now) {
  const layers = c.layers.filter((l) => Object.hasOwn(LAYERS, l.kind));
  const box = `width:${num(c.w, 1, 100, 18)}em;height:${num(c.h, 1, 60, 10)}em`;
  if (!layers.length) return `<div class="own own-blank" style="${box}">Your own widget</div>`;
  return `<div class="own ${c.cut === false ? '' : 'cut'}" style="${box}">${layers.map((l) => `<div class="layer" data-layer="${esc(l.id)}" style="left:${num(l.x, -100, 100, 0)}em;top:${num(l.y, -100, 100, 0)}em;rotate:${num(l.turn, -180, 180, 0)}deg;opacity:${num(l.see, 0, 100, 100) / 100}">${LAYERS[l.kind].html(l, d, now)}</div>`).join('')}</div>`;
}

/** Whose data these layers need: "weather", "system" or "media". */
export function ownUses(c) {
  const found = new Set();
  for (const l of c.layers ?? []) {
    if (!Object.hasOwn(LAYERS, l.kind)) continue;
    found.add(LAYERS[l.kind].from);
    if (l.kind === 'meter') found.add(METERS[l.value]?.[2]);
    if (l.kind === 'text') for (const [, key] of String(l.text).matchAll(/\{(\w+)\}/g)) if (Object.hasOwn(VALUES, key)) found.add(VALUES[key][2]);
  }
  found.delete(undefined);
  return [...found];
}

export const newLayer = (kind, more) => ({ id: crypto.randomUUID(), kind, x: 1, y: 1, turn: 0, see: 100, ...LAYERS[kind].start, ...more });

// ---------- files ----------

const STYLE = ['color', 'accent', 'opacity', 'back', 'backColor', 'backColor2', 'backTurn', 'backSee', 'corner', 'pad', 'border', 'borderColor', 'shadow', 'follow', 'cut'];
const plain = (value) => (typeof value === 'string' ? value.slice(0, 2000) : ['number', 'boolean'].includes(typeof value) ? value : undefined);
const pickFrom = (from, keys) => Object.fromEntries(keys.map((k) => [k, plain(from[k])]).filter(([, v]) => v !== undefined));

/** Only what we know from a file, or null when it isn't one of ours. */
export function readOwn(file) {
  const cfg = file?.widget;
  if (!Array.isArray(cfg?.layers)) return null;
  const layers = cfg.layers.slice(0, 100).filter((l) => l && Object.hasOwn(LAYERS, l.kind)).map((l) => {
    const kind = LAYERS[l.kind];
    const layer = newLayer(l.kind, pickFrom(l, [...SHARED, ...Object.keys(kind.start)]));
    // The picture itself comes along, and gets a place on this PC later.
    if (l.kind === 'picture') Object.assign(layer, { path: '', data: typeof l.data === 'string' ? l.data : undefined });
    return layer;
  });
  return { ...pickFrom(cfg, ['name', 'w', 'h', ...STYLE]), layers };
}
export const writeOwn = (cfg, layers) => ({ about: 'A widget made with Widgetengine', version: 1, widget: { ...pickFrom(cfg, ['name', 'w', 'h', ...STYLE]), layers } });

// ---------- examples to start from ----------

const T = (x, y, w, sizeOf, text, more) => ['text', { x, y, w, size: sizeOf, text, ...more }];
export const EXAMPLES = [
  ['Empty', { w: 18, h: 10, layers: [] }],
  ['Day card', {
    w: 18, h: 9, back: 'color', backColor: '#1b1c1f', backSee: 85, corner: 5, pad: 0,
    layers: [
      ['shape', { x: 0, y: 0, w: 6, h: 9, color: 'accent', round: 0 }],
      T(0, 1.4, 6, 3.8, '{day}', { align: 'center', weight: 700, color: '#15171a' }), T(0, 6, 6, 1, '{month}', { align: 'center', color: '#15171a' }),
      T(7.2, 1.3, 10, 3, '{time}', { weight: 600 }), T(7.3, 5.2, 10, 1, '{weekday}'), T(7.3, 6.7, 10, 1, '{temperature}, {weather}', { color: 'accent' }),
    ],
  }],
  ['Music card', {
    w: 14, h: 20, back: 'color', backColor: '#17181b', backSee: 90, corner: 5, pad: 0,
    layers: [
      ['cover', { x: 1, y: 1, w: 12, h: 12, round: 3 }],
      T(1, 13.6, 12, 1.2, '{song}', { weight: 700, align: 'center' }), T(1, 15.3, 12, 0.9, '{artist}', { align: 'center' }),
      ['meter', { x: 1, y: 16.9, w: 12, h: 0.3, value: 'song' }],
      ['button', { x: 3, y: 17.5, act: 'previous', w: 2, h: 2 }], ['button', { x: 6, y: 17.5, w: 2, h: 2 }], ['button', { x: 9, y: 17.5, act: 'next', w: 2, h: 2 }],
    ],
  }],
  ['PC rings', {
    w: 12, h: 12, layers: [
      ['meter', { x: 0, y: 0, w: 12, h: 12, shape: 'ring', thick: 7, value: 'processor' }],
      ['meter', { x: 1.5, y: 1.5, w: 9, h: 9, shape: 'ring', thick: 9, value: 'memory', color: '#ffffff' }],
      T(2, 4.2, 8, 2, '{processor}', { align: 'center', weight: 700 }), T(2, 6.8, 8, 0.8, 'Processor', { align: 'center' }),
    ],
  }],
].map(([name, cfg]) => [name, { ...cfg, name: name === 'Empty' ? 'My widget' : name }]);
export const fromExample = (cfg) => ({ ...cfg, layers: cfg.layers.map(([kind, more]) => newLayer(kind, more)) });
