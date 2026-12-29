// The widget collection. Each widget has settings (fields) and a function that returns its HTML.
// To add one, add an entry here: the gallery, inspector and desktop pick it up on their own.

import { convertFileSrc } from '@tauri-apps/api/core';
import { ownHtml, ownUses } from './own.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = (n) => String(n).padStart(2, '0');
export const fmt = (d, o) => new Intl.DateTimeFormat(undefined, o).format(d);

export const FONTS = {
  outfit: ['Outfit', 'Clean'], barlow: ['Barlow Condensed', 'Tall'], fraunces: ['Fraunces', 'Classic'],
  mono: ['JetBrains Mono', 'Code'], caveat: ['Caveat', 'Handwritten'],
};

const ALIGN = [['left', 'Left'], ['center', 'Center'], ['right', 'Right']];
const sideOf = (align) => (['center', 'right'].includes(align) ? align : 'left');

export const LOOK = { font: 'outfit', color: '#ffffff', accent: '#ff9b71', panel: 'none', opacity: 100, scale: 100 };

/** The font family of a widget: one of ours, or any other on this PC by its name. */
export const familyOf = (font) => (FONTS[font] ? FONTS[font][0] : String(font ?? 'Outfit').replace(/["\\;]/g, ''));

export const ZONES = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['UTC'];

// ---------- weather symbols ----------

const CLOUD = '<path d="M17 38a9 9 0 0 1 1-18 13 13 0 0 1 25-1 9.6 9.6 0 0 1 1 19z" fill="currentColor"/>';
const SUN = '<circle cx="32" cy="32" r="11" fill="var(--accent)"/><g stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"><path d="M32 9v5M32 50v5M9 32h5M50 32h5M15.7 15.700l3.6 3.600M44.7 44.700l3.6 3.600M48.3 15.700l-3.6 3.600M19.3 44.700l-3.6 3.6"/></g>';
const MOON = '<path d="M41 45a18 18 0 1 1-6-34 15 15 0 0 0 12 27 18 18 0 0 1-6 7z" fill="var(--accent)"/>';
const DROPS = (n) => `<g stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round">${[22, 32, 42].slice(0, n).map((x) => `<path d="M${x} 45l-3 9"/>`).join('')}</g>`;
const FLAKES = '<g fill="var(--accent)"><circle cx="21" cy="47" r="2.5"/><circle cx="32" cy="53" r="2.5"/><circle cx="42" cy="47" r="2.5"/></g>';
const BOLT = '<path d="M33 41l-8 11h6l-2 9 10-13h-7l3-7z" fill="var(--accent)"/>';
const FOG = '<g stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M16 45h30M21 53h24"/></g>';

export function sky(code, day = true) {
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

/** A round meter, for the widgets that can show rings instead of bars. */
const ring = (label, value, detail) => {
  const part = Math.min(1, Math.max(0, value)) * 100;
  return `<div class="ring"><div><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="17" class="on" pathLength="100" stroke-dasharray="${part.toFixed(1)} 100"/></svg><b>${Math.round(part)}</b></div><span>${label}</span><small class="soft">${detail}</small></div>`;
};
const meters = (shape, rows) => (shape === 'rings'
  ? `<div class="rings">${rows.map((r) => ring(...r)).join('')}</div>`
  : rows.map((r) => bar(...r)).join('')) || '<div class="w-empty">Turn something on to show it</div>';
const METER = { key: 'shape', label: 'Show as', type: 'choice', options: [['bars', 'Bars'], ['rings', 'Rings']] };

const bar = (label, value, detail) => `<div class="bar"><div class="bar-top"><span>${label}</span><span class="soft">${detail}</span></div><div class="track"><i style="width:${(value * 100).toFixed(1)}%"></i></div></div>`;

export const timeOf = (now, h12, zone) => fmt(now, { hour: h12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: h12 ? 'h12' : 'h23', timeZone: zone });

/** The time in another city, as if it were local. */
const inZone = (now, zone) => (zone && ZONES.includes(zone) ? new Date(now.toLocaleString('en-US', { timeZone: zone })) : now);

const NUMBERS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const STEPS = ['', 'five past', 'ten past', 'quarter past', 'twenty past', 'twenty-five past', 'half past', 'twenty-five to', 'twenty to', 'quarter to', 'ten to', 'five to'];
function inWords(now) {
  const step = Math.round(now.getMinutes() / 5);
  const hour = NUMBERS[(now.getHours() + (step > 6 ? 1 : 0)) % 12];
  return step % 12 ? `${STEPS[step]}<br>${hour}` : `${hour}<br>o’clock`;
}

const DATES = {
  long: { weekday: 'long', day: 'numeric', month: 'long' },
  full: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  short: { weekday: 'short', day: 'numeric', month: 'short' },
  numbers: { day: '2-digit', month: '2-digit', year: 'numeric' },
  weekday: { weekday: 'long' },
};
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

const EVERY = [['0', 'Never'], ['1', 'Every minute'], ['10', 'Every 10 minutes'], ['60', 'Every hour'], ['1440', 'Every day']];
/** Which of a list to show now. It looks random, but every screen and restart gives the same. */
export function pickNow(count, minutes, now) {
  if (!(count > 1) || !Number(minutes)) return 0;
  // Whole days start at local midnight.
  const turn = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / (Number(minutes) * 60_000));
  // Each round goes through the whole list once, starting somewhere else.
  const round = Math.floor(turn / count);
  let step = 1 + ((round * 7) % (count - 1));
  const shared = (a, b) => (b ? shared(b, a % b) : a);
  while (shared(step, count) !== 1) step = (step % count) + 1;
  return (round * 5 + (turn % count) * step) % count;
}

const QUOTES = [
  'Well begun is half done.', 'Little by little, one travels far.', 'Fall seven times, stand up eight.',
  'A smooth sea never made a skilled sailor.', 'Fortune favors the bold.', 'Slow and steady wins the race.',
  'The best time to plant a tree was twenty years ago. The second best time is now.',
  'Many hands make light work.', 'Where there is a will, there is a way.', 'Still waters run deep.',
  'Actions speak louder than words.', 'Rome was not built in a day.', 'After rain comes sunshine.',
  'Practice makes perfect.', 'Every cloud has a silver lining.', 'Measure twice, cut once.',
];

const clip = (s) => { const t = Math.max(0, Math.floor(s)); const h = Math.floor(t / 3600); return `${h ? `${h}:${pad(Math.floor(t / 60) % 60)}` : Math.floor(t / 60)}:${pad(t % 60)}`; };
const icon = (path) => `<svg viewBox="0 0 24 24" fill="currentColor">${path}</svg>`;
const PLAY = icon('<path d="M7 4.500v15l12-7.500z"/>');
const PAUSE = icon('<path d="M6.500 5h4v14h-4zM13.500 5h4v14h-4z"/>');
const NEXT = icon('<path d="M5 5v14l10-7zM16 5h3v14h-3z"/>');
const PREVIOUS = icon('<path d="M19 5v14L9 12zM5 5h3v14H5z"/>');
const NOTE = icon('<path d="M9 4v10.600A3.500 3.500 0 1 0 11 18V8h6V4z"/>');
const RESET = icon('<path d="M12 5V1.500L6.500 6 12 10.500V7a5.500 5.500 0 1 1-5.500 5.500h-2A7.500 7.500 0 1 0 12 5z"/>');

export const KEYS = { play: PLAY, pause: PAUSE, next: NEXT, previous: PREVIOUS };
export const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c);

// ---------- the collection ----------

// `flow` means that what is in it moves along when it gets wider or higher. The others stretch.
export const WIDGETS = {
  custom: {
    name: 'Make your own', group: 'Personal',
    defaults: { name: 'My widget', w: 18, h: 10, layers: [] },
    fields: [],
    html: (c, d, now) => ownHtml(c, d, now),
  },

  clock: {
    name: 'Clock', group: 'Time',
    defaults: { style: 'line', hours: 'app', zero: true, seconds: false, date: true, dateStyle: 'long', datePlace: 'below', dateSize: 100, align: 'left', zone: '' },
    fields: [
      { key: 'style', label: 'Type of clock', type: 'choice', options: [['line', 'One line'], ['stack', 'Stacked'], ['cards', 'Cards'], ['ring', 'Ring'], ['words', 'In words']] },
      { key: 'hours', label: 'Hours', type: 'choice', options: [['app', 'As in Settings'], ['24', '24'], ['12', '12']], when: (c) => c.style !== 'words' },
      { key: 'zero', label: 'Zero before the hour', type: 'toggle', when: (c) => c.style !== 'words' },
      { key: 'seconds', label: 'Show seconds', type: 'toggle', when: (c) => c.style !== 'words' },
      { key: 'date', label: 'Show date', type: 'toggle' },
      { key: 'dateStyle', label: 'Date', type: 'select', options: [['long', 'Sunday, 27 December'], ['full', 'With the year'], ['short', 'Sun, 27 Dec'], ['numbers', '27/12/2026'], ['weekday', 'Only the day']], when: (c) => c.date },
      { key: 'datePlace', label: 'Date goes', type: 'choice', options: [['below', 'Below'], ['above', 'Above']], when: (c) => c.date },
      { key: 'dateSize', label: 'Date size', type: 'range', min: 40, max: 300, unit: '%', when: (c) => c.date },
      { key: 'align', label: 'Align', type: 'choice', options: ALIGN },
      { key: 'zone', label: 'City', type: 'zone', none: 'Here' },
    ],
    html(c, d, real) {
      const now = inZone(real, c.zone);
      const h12 = c.hours === 'app' ? d.settings.hour12 : c.hours === '12';
      const hour = h12 ? now.getHours() % 12 || 12 : now.getHours();
      // 12-hour clocks usually have no zero.
      const h = c.zero && !(h12 && c.hours === 'app') ? pad(hour) : String(hour);
      const m = pad(now.getMinutes());
      const s = pad(now.getSeconds());
      const ampm = h12 ? `<small>${now.getHours() < 12 ? 'AM' : 'PM'}</small>` : '';
      const small = c.seconds ? `<small>${s}</small>` : '';
      const time = {
        stack: () => `<div class="clock stack"><span>${h}</span><span class="accent">${m}</span>${c.seconds ? `<span class="soft">${s}</span>` : ''}</div>`,
        cards: () => `<div class="clock cards">${[h, m, ...(c.seconds ? [s] : [])].map((n) => `<span>${n}</span>`).join('')}${ampm}</div>`,
        words: () => `<div class="clock words">${inWords(now)}</div>`,
        ring: () => {
          const part = c.seconds ? now.getSeconds() / 60 : (now.getMinutes() + now.getSeconds() / 60) / 60;
          return `<div class="clock-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="47"/><circle cx="50" cy="50" r="47" class="on" pathLength="100" stroke-dasharray="${(part * 100).toFixed(2)} 100"/></svg><div class="clock">${h}<b>:</b>${m}</div></div>`;
        },
      }[c.style]?.() ?? `<div class="clock">${h}<b>:</b>${m}${small}${ampm}</div>`;
      const date = c.date ? `<div class="clock-date ${c.datePlace === 'above' ? 'above' : ''}" style="font-size:${(Number(c.dateSize) || 100) * 0.0135}em">${fmt(now, DATES[c.dateStyle] ?? DATES.long)}</div>` : '';
      return `<div class="lines ${sideOf(c.align)}">${c.datePlace === 'above' ? date + time : time + date}</div>`;
    },
  },

  analog: {
    name: 'Analog clock', group: 'Time',
    defaults: { face: 'marks', hands: 'round', rim: true, fill: 30, seconds: true, zone: '' },
    fields: [
      { key: 'face', label: 'Face', type: 'choice', options: [['marks', 'Lines'], ['numbers', 'Numbers'], ['roman', 'Roman'], ['dots', 'Dots'], ['bare', 'Bare']] },
      { key: 'hands', label: 'Hands', type: 'choice', options: [['round', 'Round'], ['thin', 'Thin'], ['wide', 'Wide'], ['pointed', 'Pointed']] },
      { key: 'seconds', label: 'Second hand', type: 'toggle' },
      { key: 'rim', label: 'Circle around it', type: 'toggle' },
      { key: 'fill', label: 'Dark face', type: 'range', min: 0, max: 100, unit: '%' },
      { key: 'zone', label: 'City', type: 'zone', none: 'Here' },
    ],
    html(c, d, real) {
      const now = inZone(real, c.zone);
      const s = now.getSeconds();
      const m = now.getMinutes() + s / 60;
      const h = (now.getHours() % 12) + m / 60;
      const wide = { thin: 0.45, wide: 1.7 }[c.hands] ?? 1;
      const hand = (a, len, w, col) => {
        const turn = `transform="rotate(${a.toFixed(2)} 50 50)"`;
        return c.hands === 'pointed' && w > 1
          ? `<path d="M${50 - w} 54L50 ${50 - len - 3}L${50 + w} 54z" ${turn} fill="${col}"/>`
          : `<path d="M50 50V${50 - len}" ${turn} stroke="${col}" stroke-width="${w > 1 ? w * wide : w}" stroke-linecap="${c.hands === 'wide' ? 'butt' : 'round'}"/>`;
      };
      const at = (i, r) => [50 + r * Math.sin((i * Math.PI) / 6), 50 - r * Math.cos((i * Math.PI) / 6)].map((n) => n.toFixed(2));
      const mark = {
        numbers: (i) => { const [x, y] = at(i, 39); return `<text x="${x}" y="${y}" class="num">${i || 12}</text>`; },
        roman: (i) => { const [x, y] = at(i, 39); return `<text x="${x}" y="${y}" class="num roman">${ROMAN[i]}</text>`; },
        dots: (i) => { const [x, y] = at(i, 41); return `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.2 : 2.2}" fill="currentColor"/>`; },
        bare: () => '',
      }[c.face] ?? ((i) => `<path d="M50 ${i % 3 ? 8 : 6}V${i % 3 ? 11 : 14}" transform="rotate(${i * 30} 50 50)" stroke="currentColor" stroke-width="${i % 3 ? 1 : 2}" stroke-linecap="round"/>`);
      const marks = Array.from({ length: 12 }, (_, i) => mark(i)).join('');
      return `<svg class="analog" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" class="face" style="fill:rgb(14 16 19 / ${(Number(c.fill) || 0) / 100});${c.rim ? '' : 'stroke:none'}"/>${marks}${hand(h * 30, 23, 4, 'currentColor')}${hand(m * 6, 34, 2.5, 'currentColor')}${c.seconds ? hand(s * 6, 38, 1, 'var(--accent)') : ''}<circle cx="50" cy="50" r="2.6" fill="var(--accent)"/></svg>`;
    },
  },

  date: {
    name: 'Date', group: 'Time',
    defaults: { layout: 'side', month: true, year: true },
    fields: [
      { key: 'layout', label: 'Layout', type: 'choice', options: [['side', 'Side by side'], ['stack', 'Stacked'], ['tear', 'Calendar page']] },
      { key: 'month', label: 'Show month', type: 'toggle' },
      { key: 'year', label: 'Show year', type: 'toggle' },
    ],
    html(c, d, now) {
      const month = [c.month && fmt(now, { month: 'long' }), c.year && now.getFullYear()].filter(Boolean).join(' ');
      if (c.layout === 'tear') return `<div class="tear"><span>${month || '&nbsp;'}</span><b class="date-n">${now.getDate()}</b><span>${fmt(now, { weekday: 'long' })}</span></div>`;
      return `<div class="date ${c.layout === 'stack' ? 'stacked' : ''}"><span class="date-n">${now.getDate()}</span><span><b>${fmt(now, { weekday: 'long' })}</b>${month ? `<br><span class="soft">${month}</span>` : ''}</span></div>`;
    },
  },

  calendar: {
    name: 'Month', group: 'Time', flow: true,
    defaults: { monday: true, title: true, mark: 'round', weekend: false, panel: 'dark' },
    fields: [
      { key: 'monday', label: 'Start week on Monday', type: 'toggle' },
      { key: 'title', label: 'Show month name', type: 'toggle' },
      { key: 'weekend', label: 'Fade the weekend', type: 'toggle' },
      { key: 'mark', label: 'Today', type: 'choice', options: [['round', 'Circle'], ['square', 'Square'], ['text', 'Color only']] },
    ],
    html(c, d, now) {
      const y = now.getFullYear();
      const m = now.getMonth();
      const shift = c.monday ? 1 : 0;
      const lead = (new Date(y, m, 1).getDay() - shift + 7) % 7;
      const count = new Date(y, m + 1, 0).getDate();
      const heads = Array.from({ length: 7 }, (_, i) => `<span class="soft">${fmt(new Date(2023, 0, 1 + i + shift), { weekday: 'narrow' })}</span>`).join('');
      const days = Array.from({ length: count }, (_, i) => `<span class="${i + 1 === now.getDate() ? `today ${['square', 'text'].includes(c.mark) ? c.mark : ''}` : c.weekend && [0, 6].includes(new Date(y, m, i + 1).getDay()) ? 'soft' : ''}">${i + 1}</span>`).join('');
      return `${c.title ? `<div class="cal-title">${fmt(now, { month: 'long' })} <span class="soft">${y}</span></div>` : ''}<div class="cal">${heads}${'<span></span>'.repeat(lead)}${days}</div>`;
    },
  },

  zones: {
    name: 'World clocks', group: 'Time', flow: true,
    defaults: { zone1: 'America/New_York', zone2: 'Europe/London', zone3: 'Asia/Tokyo', zone4: '', zone5: '', day: true, across: false, panel: 'dark' },
    fields: [
      ...[1, 2, 3, 4, 5].map((n) => ({ key: `zone${n}`, label: `City ${n}`, type: 'zone' })),
      { key: 'day', label: 'Show day', type: 'toggle' },
      { key: 'across', label: 'Side by side', type: 'toggle' },
    ],
    html: (c, d, now) => `<div class="zones ${c.across ? 'across' : ''}">${[c.zone1, c.zone2, c.zone3, c.zone4, c.zone5].filter((z) => ZONES.includes(z) || z === 'UTC').map((z) => `<div><span>${esc(z.split('/').pop().replace(/_/g, ' '))}${c.day ? `<br><small class="soft">${fmt(now, { weekday: 'short', timeZone: z })}</small>` : ''}</span><b>${timeOf(now, d.settings.hour12, z)}</b></div>`).join('') || '<div class="w-empty">Pick a city</div>'}</div>`,
  },

  countdown: {
    name: 'Countdown', group: 'Time',
    defaults: { title: 'New Year', date: '', time: '', exact: false, layout: 'side' },
    fields: [
      { key: 'title', label: 'What for', type: 'text' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'time', label: 'Time', type: 'time' },
      { key: 'exact', label: 'Hours, minutes and seconds', type: 'toggle' },
      { key: 'layout', label: 'Layout', type: 'choice', options: [['side', 'Side by side'], ['stack', 'Stacked']] },
    ],
    html(c, d, now) {
      // With no date chosen it counts to the next New Year.
      const target = c.date ? new Date(`${c.date}T${/^\d\d:\d\d$/.test(c.time) ? c.time : '00:00'}`) : new Date(now.getFullYear() + 1, 0, 1);
      const midnight = (t) => new Date(t.getFullYear(), t.getMonth(), t.getDate());
      const stack = c.layout === 'stack' ? 'stacked' : '';
      if (c.exact) {
        const left = Math.abs(target - now) / 1000;
        const parts = [[left / 86400, 'days'], [(left / 3600) % 24, 'hours'], [(left / 60) % 60, 'min'], [left % 60, 'sec']];
        return `<div class="count exact ${stack}"><span>${target < now ? 'Since ' : ''}${esc(c.title)}</span><div>${parts.map(([n, unit]) => `<span><b>${pad(Math.floor(n))}</b><small class="soft">${unit}</small></span>`).join('')}</div></div>`;
      }
      const days = Math.round((midnight(target) - midnight(now)) / 86_400_000);
      const n = Math.abs(days);
      const line = days === 0 ? 'is today' : days > 0 ? `day${n === 1 ? '' : 's'} until` : `day${n === 1 ? '' : 's'} since`;
      return days === 0
        ? `<div class="count today-is"><b>${esc(c.title)}</b><span>${line}</span></div>`
        : `<div class="count ${stack}"><b class="count-n">${n}</b><span><span class="soft">${line}</span><br>${esc(c.title)}</span></div>`;
    },
  },

  progress: {
    name: 'Year progress', group: 'Time', flow: true,
    defaults: { shape: 'bars', day: true, week: false, month: true, year: true, panel: 'dark' },
    fields: [METER, ...[['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([key, label]) => ({ key, label, type: 'toggle' }))],
    html(c, d, now) {
      const y = now.getFullYear();
      const m = now.getMonth();
      const day = now.getDate();
      const monday = day - ((now.getDay() + 6) % 7);
      const row = (label, a, b) => { const v = (now - a) / (b - a); return [label, v, c.shape === 'rings' ? '' : `${Math.floor(v * 100)}%`]; };
      return meters(c.shape, [
        c.day && row('Day', new Date(y, m, day), new Date(y, m, day + 1)),
        c.week && row('Week', new Date(y, m, monday), new Date(y, m, monday + 7)),
        c.month && row(fmt(now, { month: 'long' }), new Date(y, m, 1), new Date(y, m + 1, 1)),
        c.year && row(String(y), new Date(y, 0, 1), new Date(y + 1, 0, 1)),
      ].filter(Boolean));
    },
  },

  timer: {
    name: 'Focus timer', group: 'Time',
    defaults: { title: 'Focus', minutes: 25, shape: 'ring', ends: 0, left: 0, panel: 'dark' },
    fields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'minutes', label: 'Minutes', type: 'range', min: 1, max: 120 },
      { key: 'shape', label: 'Show as', type: 'choice', options: [['ring', 'Ring'], ['text', 'Numbers']] },
    ],
    // `ends` is when a running timer stops, `left` what a paused one still has. In milliseconds.
    act(c, what, now) {
      const running = c.ends > now;
      if (what === 'reset' || (c.ends && !running)) Object.assign(c, { ends: 0, left: 0 });
      else if (running) Object.assign(c, { left: c.ends - now, ends: 0 });
      else Object.assign(c, { ends: now.getTime() + (c.left || c.minutes * 60_000), left: 0 });
    },
    html(c, d, now) {
      const all = c.minutes * 60_000;
      const left = c.ends ? Math.max(0, c.ends - now) : c.left || all;
      const over = c.ends && !left;
      const time = `<b class="timer-t">${over ? 'Done' : clip(Math.ceil(left / 1000))}</b>`;
      const face = c.shape === 'text' ? time : `<div class="clock-ring small-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="47"/><circle cx="50" cy="50" r="47" class="on" pathLength="100" stroke-dasharray="${Math.min(100, (left / all) * 100).toFixed(2)} 100"/></svg>${time}</div>`;
      return `<div class="timer ${over ? 'over' : ''}"><span>${esc(c.title)}</span>${face}<div class="keys"><button data-act="toggle" aria-label="${c.ends && !over ? 'Pause' : 'Start'}">${c.ends && !over ? PAUSE : PLAY}</button><button data-act="reset" aria-label="Start over">${RESET}</button></div></div>`;
    },
  },

  moon: {
    name: 'Moon', group: 'Time',
    defaults: { name: true }, fields: [{ key: 'name', label: 'Show its name', type: 'toggle' }],
    html(c, d, now) {
      // Days since a known new moon, in rounds of 29.53 days.
      const age = (((now - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000) % 29.530588) / 29.530588;
      const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
      const bend = (Math.cos(age * 2 * Math.PI) * 45).toFixed(2);
      const growing = age < 0.5;
      // Half the edge of the disc, and back along the line between light and dark.
      const lit = `M50 5A45 45 0 0 ${growing ? 1 : 0} 50 95A${Math.abs(bend)} 45 0 0 ${(bend > 0) === growing ? 0 : 1} 50 5z`;
      return `<div class="moon"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" class="dark"/><path d="${lit}" fill="currentColor"/></svg>${c.name ? `<span>${names[Math.round(age * 8) % 8]}</span>` : ''}</div>`;
    },
  },

  weather: {
    name: 'Weather', group: 'Weather',
    defaults: { layout: 'wide', icon: true, place: true, details: true },
    fields: [
      { key: 'layout', label: 'Layout', type: 'choice', options: [['wide', 'Wide'], ['tall', 'Tall'], ['small', 'Small']] },
      { key: 'icon', label: 'Show symbol', type: 'toggle' },
      { key: 'place', label: 'Show city', type: 'toggle', when: (c) => c.layout !== 'small' },
      { key: 'details', label: 'Show details', type: 'toggle', when: (c) => c.layout !== 'small' },
    ],
    html: (c, d, now) => needWeather(d, (w) => {
      const s = sky(w.now.code, w.now.day);
      const small = c.layout === 'small';
      return `<div class="wx ${c.layout === 'tall' ? 'tall' : ''}">${c.icon ? s.svg : ''}<div><div class="wx-t">${deg(w.now.temp)}</div></div>${small ? '' : `<div class="wx-side">${c.place ? `<b>${esc(w.place)}</b><br>` : ''}${s.label}<br><span class="soft">${deg(w.days[0].max)} / ${deg(w.days[0].min)}</span></div>`}</div>`
        + (c.details && !small ? `<div class="wx-more ${c.layout === 'tall' ? 'tall' : ''}"><span>Feels like ${deg(w.now.feels)}</span><span>Humidity ${w.now.humidity}%</span><span>Wind ${Math.round(w.now.wind)} ${w.units === 'f' ? 'mph' : 'km/h'}</span></div>` : '')
        + staleNote(w, now);
    }),
  },

  forecast: {
    name: 'Forecast', group: 'Weather', flow: true,
    defaults: { days: 5, layout: 'row', rain: false, panel: 'dark' },
    fields: [
      { key: 'days', label: 'Days', type: 'range', min: 2, max: 6 },
      { key: 'layout', label: 'Layout', type: 'choice', options: [['row', 'Side by side'], ['list', 'List']] },
      { key: 'rain', label: 'Chance of rain', type: 'toggle' },
    ],
    html: (c, d, now) => needWeather(d, (w) => `<div class="fc ${c.layout === 'list' ? 'list' : ''}">${w.days.slice(0, Number(c.days) || 5).map((x, i) => `<div><span class="soft">${i ? fmt(new Date(`${x.date}T12:00`), { weekday: 'short' }) : 'Today'}</span>${sky(x.code).svg}<b>${deg(x.max)}</b><span class="soft">${deg(x.min)}</span>${c.rain ? `<small class="accent">${Math.round(x.rain ?? 0)}%</small>` : ''}</div>`).join('')}</div>${staleNote(w, now)}`),
  },

  sun: {
    name: 'Sunrise and sunset', group: 'Weather',
    defaults: { times: true }, fields: [{ key: 'times', label: 'Show times', type: 'toggle' }],
    html: (c, d, now) => needWeather(d, (w) => {
      const up = new Date(w.days[0].sunrise);
      const down = new Date(w.days[0].sunset);
      const t = Math.min(1, Math.max(0, (now - up) / (down - up)));
      const a = Math.PI * (1 - t);
      return `<svg class="sun" viewBox="0 0 120 62"><path d="M10 56a50 50 0 0 1 100 0" class="arc"/><path d="M4 56h112" class="ground"/><circle cx="${(60 + 50 * Math.cos(a)).toFixed(1)}" cy="${(56 - 50 * Math.sin(a)).toFixed(1)}" r="5" fill="var(--accent)"/></svg>${c.times ? `<div class="sun-row"><span>${timeOf(up, d.settings.hour12)}</span><span>${timeOf(down, d.settings.hour12)}</span></div>` : ''}`;
    }),
  },

  media: {
    name: 'Music', group: 'Music', flow: true,
    defaults: { layout: 'wide', cover: true, keys: true, line: true, tint: false, panel: 'dark' },
    fields: [
      { key: 'layout', label: 'Layout', type: 'choice', options: [['wide', 'Wide'], ['tall', 'Big cover'], ['slim', 'One line']] },
      { key: 'cover', label: 'Show cover', type: 'toggle' },
      { key: 'keys', label: 'Show buttons', type: 'toggle' },
      { key: 'line', label: 'Show progress', type: 'toggle', when: (c) => c.layout !== 'slim' },
      { key: 'tint', label: 'Background from the cover', type: 'toggle' },
    ],
    back: (c, d) => (c.tint && d.media?.tint) || null,
    html(c, d, now) {
      const p = d.media;
      if (!p) return '<div class="w-empty">Play something in Spotify or another player</div>';
      const at = p.duration ? Math.min(p.duration, p.position + (p.playing ? Math.max(0, now - p.at) / 1000 : 0)) : 0;
      const cover = c.cover ? (p.art ? `<img src="${esc(p.art)}" alt="">` : `<i class="no-cover">${NOTE}</i>`) : '';
      const keys = c.keys ? `<div class="keys"><button data-act="previous" aria-label="Previous">${PREVIOUS}</button><button data-act="toggle" aria-label="${p.playing ? 'Pause' : 'Play'}">${p.playing ? PAUSE : PLAY}</button><button data-act="next" aria-label="Next">${NEXT}</button></div>` : '';
      const line = c.line && p.duration && c.layout !== 'slim' ? `<div class="song-line"><small class="soft">${clip(at)}</small><div class="track"><i style="width:${((at / p.duration) * 100).toFixed(1)}%"></i></div><small class="soft">${clip(p.duration)}</small></div>` : '';
      return `<div class="song ${['tall', 'slim'].includes(c.layout) ? c.layout : ''}">${cover}<div class="song-side"><div class="song-name"><b>${esc(p.title)}</b><span class="soft">${esc(p.artist)}</span></div>${line}${keys}</div></div>`;
    },
  },

  system: {
    name: 'PC status', group: 'PC', flow: true,
    defaults: { shape: 'bars', cpu: true, mem: true, disk: true, panel: 'dark' },
    fields: [METER, { key: 'cpu', label: 'Show processor', type: 'toggle' }, { key: 'mem', label: 'Show memory', type: 'toggle' }, { key: 'disk', label: 'Show drive', type: 'toggle' }],
    html(c, d) {
      const s = d.sys;
      if (!s) return '<div class="w-empty">Reading your PC…</div>';
      const gb = (b) => Math.round(b / 1024 ** 3);
      const rings = c.shape === 'rings';
      return meters(c.shape, [
        c.cpu && ['Processor', s.cpu, rings ? '' : `${Math.round(s.cpu * 100)}%`],
        c.mem && ['Memory', s.mem.used, rings ? '' : `${gb(s.mem.total - s.mem.free)} of ${gb(s.mem.total)} GB`],
        c.disk && s.disk && ['Drive', s.disk.used, rings ? '' : `${gb(s.disk.free)} GB free`],
      ].filter(Boolean));
    },
  },

  shortcuts: {
    name: 'Shortcuts', group: 'PC', flow: true,
    defaults: { items: [], names: true, across: 6, icons: 100, panel: 'dark' },
    fields: [
      { key: 'items', label: 'Apps and files', type: 'shortcuts' },
      { key: 'names', label: 'Show names', type: 'toggle' },
      { key: 'across', label: 'In a row', type: 'range', min: 1, max: 12 },
      { key: 'icons', label: 'Icon size', type: 'range', min: 60, max: 250, unit: '%' },
    ],
    html: (c, d) => c.items.length
      ? `<div class="apps" style="grid-template-columns:repeat(${Math.min(c.items.length, Number(c.across) || 6)},auto);--icon:${(Number(c.icons) || 100) / 100}">${c.items.map((s) => `<button data-launch="${esc(s.path)}" title="${esc(s.name)}">${d.icons[s.path] ? `<img src="${d.icons[s.path]}" alt="">` : `<i>${esc(s.name[0])}</i>`}${c.names ? `<span>${esc(s.name)}</span>` : ''}</button>`).join('')}</div>`
      : '<div class="w-empty">Add apps you open often</div>',
  },

  games: {
    name: 'Steam games', group: 'PC', flow: true,
    defaults: { count: 5, across: 5, order: 'recent', shape: 'covers', names: false, panel: 'dark' },
    fields: [
      { key: 'shape', label: 'Show as', type: 'choice', options: [['covers', 'Covers'], ['list', 'List']] },
      { key: 'order', label: 'Order', type: 'choice', options: [['recent', 'Last played'], ['name', 'By name']] },
      { key: 'count', label: 'Games', type: 'range', min: 1, max: 24 },
      { key: 'across', label: 'In a row', type: 'range', min: 1, max: 12, when: (c) => c.shape !== 'list' },
      { key: 'names', label: 'Show names', type: 'toggle', when: (c) => c.shape !== 'list' },
    ],
    html(c, d) {
      if (!d.games) return '<div class="w-empty">Looking for your Steam games…</div>';
      const all = c.order === 'name' ? [...d.games].sort((a, b) => a.name.localeCompare(b.name)) : d.games;
      const some = all.slice(0, Number(c.count) || 5);
      if (!some.length) return '<div class="w-empty">No Steam games found on this PC</div>';
      const list = c.shape === 'list';
      const art = (g) => (g.cover ? `<img src="${esc(d.sample ? g.cover : convertFileSrc(g.cover))}" alt="">` : `<i>${esc(list ? g.name[0] : g.name)}</i>`);
      return `<div class="games ${list ? 'list' : ''}" style="--across:${Math.min(some.length, Number(c.across) || 5)}">${some.map((g) => `<button data-act="game:${esc(g.id)}" title="Play ${esc(g.name)}">${art(g)}${list || c.names ? `<span>${esc(g.name)}</span>` : ''}</button>`).join('')}</div>`;
    },
  },

  note: {
    name: 'Note', group: 'Personal', flow: true,
    defaults: { text: 'Write anything here', font: 'caveat', align: 'left', width: 16 },
    fields: [
      { key: 'text', label: 'Text', type: 'area' },
      { key: 'align', label: 'Align', type: 'choice', options: ALIGN },
      { key: 'width', label: 'Longest line', type: 'range', min: 6, max: 60 },
    ],
    html: (c) => `<div class="note" style="text-align:${sideOf(c.align)};max-width:${Number(c.width) || 16}em">${esc(c.text)}</div>`,
  },

  greeting: {
    name: 'Greeting', group: 'Personal',
    defaults: { who: '', date: true, align: 'left' },
    fields: [
      { key: 'who', label: 'Your name', type: 'text' },
      { key: 'date', label: 'Show date', type: 'toggle' },
      { key: 'align', label: 'Align', type: 'choice', options: ALIGN },
    ],
    html(c, d, now) {
      const h = now.getHours();
      const hello = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
      return `<div class="lines ${sideOf(c.align)}"><div class="hello">${hello}${c.who ? `, <span class="accent">${esc(c.who)}</span>` : ''}</div>${c.date ? `<div class="soft">${fmt(now, DATES.long)}</div>` : ''}</div>`;
    },
  },

  quote: {
    name: 'Quote', group: 'Personal', flow: true,
    defaults: { every: '1440', own: '', align: 'left', width: 16 },
    fields: [
      { key: 'own', label: 'Your own, one on each line', type: 'area', placeholder: 'Leave empty to use ours' },
      { key: 'every', label: 'Show another one', type: 'select', options: EVERY },
      { key: 'align', label: 'Align', type: 'choice', options: ALIGN },
      { key: 'width', label: 'Longest line', type: 'range', min: 6, max: 60 },
    ],
    html(c, d, now) {
      const own = String(c.own).split('\n').map((l) => l.trim()).filter(Boolean);
      const all = own.length ? own : QUOTES;
      return `<div class="note" style="text-align:${sideOf(c.align)};max-width:${Number(c.width) || 16}em">${esc(all[pickNow(all.length, c.every, now)])}</div>`;
    },
  },

  sticker: {
    name: 'Emoji sticker', group: 'Personal',
    defaults: { emoji: '🌵', motion: 'none', edge: false },
    fields: [
      { key: 'emoji', label: 'Emoji', type: 'emoji' },
      { key: 'motion', label: 'Movement', type: 'select', options: [['none', 'Still'], ['float', 'Float'], ['wiggle', 'Wiggle'], ['bounce', 'Bounce'], ['beat', 'Heartbeat'], ['spin', 'Spin']] },
      { key: 'edge', label: 'White sticker edge', type: 'toggle' },
    ],
    html: (c) => `<div class="sticker ${c.edge ? 'edge' : ''} move-${esc(c.motion)}">${esc(c.emoji) || '🙂'}</div>`,
  },

  todo: {
    name: 'To-do list', group: 'Personal', flow: true,
    defaults: { title: 'Today', items: [{ text: 'First thing to do', done: false }], hide: false, panel: 'dark' },
    fields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'items', label: 'Tasks', type: 'tasks' },
      { key: 'hide', label: 'Hide finished tasks', type: 'toggle' },
    ],
    html: (c) => `<div class="todo">${c.title ? `<b>${esc(c.title)}</b>` : ''}${c.items.map((t, i) => c.hide && t.done ? '' : `<button data-tick="${i}" class="${t.done ? 'done' : ''}"><i></i><span>${esc(t.text)}</span></button>`).join('') || '<div class="soft">Nothing left</div>'}</div>`,
  },

  photo: {
    name: 'Picture', group: 'Personal', flow: true,
    defaults: { paths: [], every: '60', shape: 'own', width: 16, round: 6, filter: 'none', frame: false, caption: '' },
    fields: [
      { key: 'paths', label: 'Pictures', type: 'photos' },
      { key: 'every', label: 'Show a random other one', type: 'select', options: EVERY, when: (c) => c.paths.length > 1 },
      { key: 'shape', label: 'Shape', type: 'choice', options: [['own', 'Its own'], ['square', 'Square'], ['wide', 'Wide'], ['tall', 'Tall'], ['circle', 'Circle']] },
      { key: 'width', label: 'Width', type: 'range', min: 4, max: 60 },
      { key: 'round', label: 'Rounded corners', type: 'range', min: 0, max: 50, unit: '%', when: (c) => c.shape !== 'circle' },
      { key: 'filter', label: 'Filter', type: 'select', options: [['none', 'None'], ['gray', 'Black and white'], ['warm', 'Warm'], ['faded', 'Faded'], ['bright', 'Vivid'], ['dim', 'Dim']] },
      { key: 'frame', label: 'Photo frame', type: 'toggle' },
      { key: 'caption', label: 'Caption', type: 'text', when: (c) => c.frame },
    ],
    html(c, d, now) {
      if (!c.paths.length) return '<div class="w-empty photo-empty">Choose pictures</div>';
      const path = c.paths[pickNow(c.paths.length, c.every, now)];
      const image = `<img class="photo shape-${esc(c.shape)} look-${esc(c.filter)}" style="width:${Number(c.width) || 16}em${c.shape === 'circle' ? '' : `;border-radius:${Number(c.round) || 0}%`}" src="${esc(convertFileSrc(path))}" alt="">`;
      return c.frame ? `<div class="framed">${image}<span>${esc(c.caption) || '&nbsp;'}</span></div>` : image;
    },
  },

  web: {
    name: 'Web page', group: 'Personal', flow: true,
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

/** The settings of a widget, with the usual value for the ones it doesn't have yet. */
export const full = (w) => ({ ...WIDGETS[w.type].defaults, ...w.cfg });

/** What a widget is called: a kind, or the name of one you made. */
export const nameOf = (w) => (w.type === 'custom' && String(w.cfg.name ?? '').trim()) || WIDGETS[w.type].name;

/** The kinds of widgets whose data this one needs. */
export const uses = (w) => (w.type === 'custom' ? ownUses(w.cfg) : [w.type]);

/** Bring a widget from an older version up to date. */
export function upgrade(w) {
  const c = w.cfg;
  if (w.type === 'analog' && 'numbers' in c) {
    if (c.numbers) c.face ??= 'numbers';
    delete c.numbers;
  }
  if (w.type === 'photo' && 'path' in c) {
    c.paths ??= c.path ? [c.path] : [];
    delete c.path;
  }
}
