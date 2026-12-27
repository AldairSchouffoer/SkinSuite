// The widget collection. Each widget has settings (fields) and a function that returns its HTML.
// To add one, add an entry here: the gallery, inspector and desktop pick it up on their own.

import { convertFileSrc } from '@tauri-apps/api/core';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d, o) => new Intl.DateTimeFormat(undefined, o).format(d);

export const FONTS = {
  outfit: ['Outfit', 'Clean'], barlow: ['Barlow Condensed', 'Tall'], fraunces: ['Fraunces', 'Classic'],
  mono: ['JetBrains Mono', 'Code'], caveat: ['Caveat', 'Handwritten'],
};

export const LOOK = { font: 'outfit', color: '#ffffff', accent: '#ff9b71', panel: 'none', opacity: 100, scale: 100 };

export const ZONES = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['UTC'];

// ---------- weather symbols ----------

const CLOUD = '<path d="M17 38a9 9 0 0 1 1-18 13 13 0 0 1 25-1 9.6 9.6 0 0 1 1 19z" fill="currentColor"/>';
const SUN = '<circle cx="32" cy="32" r="11" fill="var(--accent)"/><g stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"><path d="M32 9v5M32 50v5M9 32h5M50 32h5M15.7 15.700l3.6 3.600M44.7 44.700l3.6 3.600M48.3 15.700l-3.6 3.600M19.3 44.700l-3.6 3.6"/></g>';
const MOON = '<path d="M41 45a18 18 0 1 1-6-34 15 15 0 0 0 12 27 18 18 0 0 1-6 7z" fill="var(--accent)"/>';
const DROPS = (n) => `<g stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round">${[22, 32, 42].slice(0, n).map((x) => `<path d="M${x} 45l-3 9"/>`).join('')}</g>`;
const FLAKES = '<g fill="var(--accent)"><circle cx="21" cy="47" r="2.5"/><circle cx="32" cy="53" r="2.5"/><circle cx="42" cy="47" r="2.5"/></g>';
const BOLT = '<path d="M33 41l-8 11h6l-2 9 10-13h-7l3-7z" fill="var(--accent)"/>';
const FOG = '<g stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M16 45h30M21 53h24"/></g>';

function sky(code, day = true) {
  const orb = day ? SUN : MOON;
  const small = `<g transform="translate(22 -3) scale(.62)">${orb}</g><g transform="translate(-1 9)">${CLOUD}</g>`;
  let art;
  let label;
  if (code === 0) [art, label] = [orb, day ? 'Sunny' : 'Clear'];
  else if (code <= 2) [art, label] = [small, 'Partly cloudy'];
  else if (code === 3) [art, label] = [`<g transform="translate(1 4)">${CLOUD}</g>`, 'Cloudy'];
  else if (code <= 48) [art, label] = [CLOUD + FOG, 'Fog'];
  else if (code <= 57) [art, label] = [CLOUD + DROPS(2), 'Drizzle'];
  else if (code <= 67) [art, label] = [CLOUD + DROPS(3), 'Rain'];
  else if (code <= 77) [art, label] = [CLOUD + FLAKES, 'Snow'];
  else if (code <= 82) [art, label] = [CLOUD + DROPS(3), 'Showers'];
  else if (code <= 86) [art, label] = [CLOUD + FLAKES, 'Snow showers'];
  else [art, label] = [CLOUD + BOLT, 'Storm'];
  return { label, svg: `<svg class="sky" viewBox="0 0 64 64" role="img" aria-label="${label}">${art}</svg>` };
}

const deg = (n) => `${Math.round(n)}°`;

function needWeather(data, body) {
  if (data.weather) return body(data.weather);
  if (!data.settings.place) return '<div class="w-empty">Set your city in Settings to see the weather</div>';
  return `<div class="w-empty">${esc(data.weatherError || 'Getting the forecast…')}</div>`;
}

const staleNote = (w, now) => {
  const h = Math.floor((now - w.fetched) / 3_600_000);
  return h >= 1 ? `<div class="soft small">Updated ${h} h ago</div>` : '';
};

const bar = (label, value, detail) => `<div class="bar"><div class="bar-top"><span>${label}</span><span class="soft">${detail}</span></div><div class="track"><i style="width:${(value * 100).toFixed(1)}%"></i></div></div>`;

const timeOf = (now, h12, zone) => fmt(now, { hour: h12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: h12 ? 'h12' : 'h23', timeZone: zone });

// ---------- the collection ----------

export const WIDGETS = {
  clock: {
    name: 'Clock', group: 'Time',
    defaults: { style: 'line', seconds: false, date: true },
    fields: [
      { key: 'style', label: 'Layout', type: 'choice', options: [['line', 'One line'], ['stack', 'Stacked']] },
      { key: 'seconds', label: 'Show seconds', type: 'toggle' },
      { key: 'date', label: 'Show date', type: 'toggle' },
    ],
    html(c, d, now) {
      const h12 = d.settings.hour12;
      const h = h12 ? String(now.getHours() % 12 || 12) : pad(now.getHours());
      const ampm = h12 ? `<small>${now.getHours() < 12 ? 'AM' : 'PM'}</small>` : '';
      const sec = c.seconds ? `<small>${pad(now.getSeconds())}</small>` : '';
      const time = c.style === 'stack'
        ? `<div class="clock stack"><span>${h}</span><span class="accent">${pad(now.getMinutes())}</span></div>`
        : `<div class="clock">${h}<b>:</b>${pad(now.getMinutes())}${sec}${ampm}</div>`;
      return time + (c.date ? `<div class="clock-date">${fmt(now, { weekday: 'long', day: 'numeric', month: 'long' })}</div>` : '');
    },
  },

  analog: {
    name: 'Analog clock', group: 'Time',
    defaults: { seconds: true, numbers: false },
    fields: [{ key: 'seconds', label: 'Second hand', type: 'toggle' }, { key: 'numbers', label: 'Numbers', type: 'toggle' }],
    html(c, d, now) {
      const s = now.getSeconds();
      const m = now.getMinutes() + s / 60;
      const h = (now.getHours() % 12) + m / 60;
      const hand = (a, len, w, col) => `<path d="M50 50V${50 - len}" transform="rotate(${a.toFixed(2)} 50 50)" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
      const marks = Array.from({ length: 12 }, (_, i) => c.numbers
        ? `<text x="${50 + 39 * Math.sin((i * Math.PI) / 6)}" y="${50 - 39 * Math.cos((i * Math.PI) / 6)}" class="num">${i || 12}</text>`
        : `<path d="M50 ${i % 3 ? 8 : 6}V${i % 3 ? 11 : 14}" transform="rotate(${i * 30} 50 50)" stroke="currentColor" stroke-width="${i % 3 ? 1 : 2}" stroke-linecap="round"/>`).join('');
      return `<svg class="analog" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" class="face"/>${marks}${hand(h * 30, 23, 4, 'currentColor')}${hand(m * 6, 34, 2.5, 'currentColor')}${c.seconds ? hand(s * 6, 38, 1, 'var(--accent)') : ''}<circle cx="50" cy="50" r="2.6" fill="var(--accent)"/></svg>`;
    },
  },

  date: {
    name: 'Date', group: 'Time', defaults: {}, fields: [],
    html: (c, d, now) => `<div class="date"><span class="date-n">${now.getDate()}</span><span><b>${fmt(now, { weekday: 'long' })}</b><br><span class="soft">${fmt(now, { month: 'long', year: 'numeric' })}</span></span></div>`,
  },

  calendar: {
    name: 'Month', group: 'Time',
    defaults: { monday: true, panel: 'dark' },
    fields: [{ key: 'monday', label: 'Start week on Monday', type: 'toggle' }],
    html(c, d, now) {
      const y = now.getFullYear();
      const m = now.getMonth();
      const shift = c.monday ? 1 : 0;
      const lead = (new Date(y, m, 1).getDay() - shift + 7) % 7;
      const count = new Date(y, m + 1, 0).getDate();
      const heads = Array.from({ length: 7 }, (_, i) => `<span class="soft">${fmt(new Date(2023, 0, 1 + i + shift), { weekday: 'narrow' })}</span>`).join('');
      const days = Array.from({ length: count }, (_, i) => `<span class="${i + 1 === now.getDate() ? 'today' : ''}">${i + 1}</span>`).join('');
      return `<div class="cal-title">${fmt(now, { month: 'long' })} <span class="soft">${y}</span></div><div class="cal">${heads}${'<span></span>'.repeat(lead)}${days}</div>`;
    },
  },

  zones: {
    name: 'World clocks', group: 'Time',
    defaults: { zone1: 'America/New_York', zone2: 'Europe/London', zone3: 'Asia/Tokyo', panel: 'dark' },
    fields: [1, 2, 3].map((n) => ({ key: `zone${n}`, label: `City ${n}`, type: 'zone' })),
    html: (c, d, now) => `<div class="zones">${[c.zone1, c.zone2, c.zone3].filter((z) => ZONES.includes(z) || z === 'UTC').map((z) => `<div><span>${esc(z.split('/').pop().replace(/_/g, ' '))}<br><small class="soft">${fmt(now, { weekday: 'short', timeZone: z })}</small></span><b>${timeOf(now, d.settings.hour12, z)}</b></div>`).join('') || '<div class="w-empty">Pick a city</div>'}</div>`,
  },

  countdown: {
    name: 'Countdown', group: 'Time',
    defaults: { title: 'New Year', date: '' },
    fields: [{ key: 'title', label: 'What for', type: 'text' }, { key: 'date', label: 'Date', type: 'date' }],
    html(c, d, now) {
      // With no date chosen it counts to the next New Year.
      const target = c.date ? new Date(`${c.date}T00:00`) : new Date(now.getFullYear() + 1, 0, 1);
      const days = Math.round((target - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
      const n = Math.abs(days);
      const line = days === 0 ? 'is today' : days > 0 ? `day${n === 1 ? '' : 's'} until` : `day${n === 1 ? '' : 's'} since`;
      return days === 0
        ? `<div class="count today-is"><b>${esc(c.title)}</b><span>${line}</span></div>`
        : `<div class="count"><b class="count-n">${n}</b><span><span class="soft">${line}</span><br>${esc(c.title)}</span></div>`;
    },
  },

  progress: {
    name: 'Year progress', group: 'Time',
    defaults: { panel: 'dark' }, fields: [],
    html(c, d, now) {
      const y = now.getFullYear();
      const m = now.getMonth();
      const part = (a, b) => (now - a) / (b - a);
      const row = (label, v) => bar(label, v, `${Math.floor(v * 100)}%`);
      return row('Day', part(new Date(y, m, now.getDate()), new Date(y, m, now.getDate() + 1)))
        + row(fmt(now, { month: 'long' }), part(new Date(y, m, 1), new Date(y, m + 1, 1)))
        + row(String(y), part(new Date(y, 0, 1), new Date(y + 1, 0, 1)));
    },
  },

  weather: {
    name: 'Weather', group: 'Weather',
    defaults: { details: true },
    fields: [{ key: 'details', label: 'Show details', type: 'toggle' }],
    html: (c, d, now) => needWeather(d, (w) => {
      const s = sky(w.now.code, w.now.day);
      return `<div class="wx">${s.svg}<div><div class="wx-t">${deg(w.now.temp)}</div></div><div class="wx-side"><b>${esc(w.place)}</b><br>${s.label}<br><span class="soft">${deg(w.days[0].max)} / ${deg(w.days[0].min)}</span></div></div>`
        + (c.details ? `<div class="wx-more"><span>Feels like ${deg(w.now.feels)}</span><span>Humidity ${w.now.humidity}%</span><span>Wind ${Math.round(w.now.wind)} ${w.units === 'f' ? 'mph' : 'km/h'}</span></div>` : '')
        + staleNote(w, now);
    }),
  },

  forecast: {
    name: '5-day forecast', group: 'Weather',
    defaults: { panel: 'dark' }, fields: [],
    html: (c, d, now) => needWeather(d, (w) => `<div class="fc">${w.days.slice(0, 5).map((x, i) => `<div><span class="soft">${i ? fmt(new Date(`${x.date}T12:00`), { weekday: 'short' }) : 'Today'}</span>${sky(x.code).svg}<b>${deg(x.max)}</b><span class="soft">${deg(x.min)}</span></div>`).join('')}</div>${staleNote(w, now)}`),
  },

  sun: {
    name: 'Sunrise and sunset', group: 'Weather',
    defaults: {}, fields: [],
    html: (c, d, now) => needWeather(d, (w) => {
      const up = new Date(w.days[0].sunrise);
      const down = new Date(w.days[0].sunset);
      const t = Math.min(1, Math.max(0, (now - up) / (down - up)));
      const a = Math.PI * (1 - t);
      return `<svg class="sun" viewBox="0 0 120 62"><path d="M10 56a50 50 0 0 1 100 0" class="arc"/><path d="M4 56h112" class="ground"/><circle cx="${(60 + 50 * Math.cos(a)).toFixed(1)}" cy="${(56 - 50 * Math.sin(a)).toFixed(1)}" r="5" fill="var(--accent)"/></svg><div class="sun-row"><span>${timeOf(up, d.settings.hour12)}</span><span>${timeOf(down, d.settings.hour12)}</span></div>`;
    }),
  },

  system: {
    name: 'PC status', group: 'PC',
    defaults: { panel: 'dark', disk: true },
    fields: [{ key: 'disk', label: 'Show drive', type: 'toggle' }],
    html(c, d) {
      const s = d.sys;
      if (!s) return '<div class="w-empty">Reading your PC…</div>';
      const gb = (b) => Math.round(b / 1024 ** 3);
      return bar('Processor', s.cpu, `${Math.round(s.cpu * 100)}%`)
        + bar('Memory', s.mem.used, `${gb(s.mem.total - s.mem.free)} of ${gb(s.mem.total)} GB`)
        + (c.disk && s.disk ? bar('Drive', s.disk.used, `${gb(s.disk.free)} GB free`) : '');
    },
  },

  shortcuts: {
    name: 'Shortcuts', group: 'PC',
    defaults: { items: [], names: true, panel: 'dark' },
    fields: [{ key: 'items', label: 'Apps and files', type: 'shortcuts' }, { key: 'names', label: 'Show names', type: 'toggle' }],
    html: (c, d) => c.items.length
      ? `<div class="apps">${c.items.map((s) => `<button data-launch="${esc(s.path)}" title="${esc(s.name)}">${d.icons[s.path] ? `<img src="${d.icons[s.path]}" alt="">` : `<i>${esc(s.name[0])}</i>`}${c.names ? `<span>${esc(s.name)}</span>` : ''}</button>`).join('')}</div>`
      : '<div class="w-empty">Add apps you open often</div>',
  },

  note: {
    name: 'Note', group: 'Personal',
    defaults: { text: 'Write anything here', font: 'caveat', align: 'left' },
    fields: [
      { key: 'text', label: 'Text', type: 'area' },
      { key: 'align', label: 'Align', type: 'choice', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] },
    ],
    html: (c) => `<div class="note" style="text-align:${['center', 'right'].includes(c.align) ? c.align : 'left'}">${esc(c.text)}</div>`,
  },

  todo: {
    name: 'To-do list', group: 'Personal',
    defaults: { title: 'Today', items: [{ text: 'First thing to do', done: false }], panel: 'dark' },
    fields: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'items', label: 'Tasks', type: 'tasks' }],
    html: (c) => `<div class="todo"><b>${esc(c.title)}</b>${c.items.map((t, i) => `<button data-tick="${i}" class="${t.done ? 'done' : ''}"><i></i><span>${esc(t.text)}</span></button>`).join('') || '<div class="soft">Nothing left</div>'}</div>`,
  },

  photo: {
    name: 'Photo', group: 'Personal',
    defaults: { path: '', round: 6 },
    fields: [{ key: 'path', label: 'Picture', type: 'photo' }, { key: 'round', label: 'Rounded corners', type: 'range', min: 0, max: 50 }],
    html: (c) => c.path
      ? `<img class="photo" style="border-radius:${Number(c.round) || 0}%" src="${esc(convertFileSrc(c.path))}" alt="">`
      : '<div class="w-empty photo-empty">Choose a picture</div>',
  },

  web: {
    name: 'Web page', group: 'Personal',
    defaults: { url: '', width: 26, height: 16 },
    fields: [
      { key: 'url', label: 'Address (https)', type: 'text', placeholder: 'https://' },
      { key: 'width', label: 'Width', type: 'range', min: 8, max: 80 },
      { key: 'height', label: 'Height', type: 'range', min: 4, max: 60 },
    ],
    html(c, d) {
      const ok = /^https:\/\/[^\s"<>]+$/i.test(c.url);
      if (!ok || d.sample) return '<div class="w-empty">Show any widget website by its address</div>';
      return `<iframe src="${esc(c.url)}" sandbox="allow-scripts allow-same-origin" style="width:${Number(c.width) || 26}em;height:${Number(c.height) || 16}em"></iframe>`;
    },
  },
};
