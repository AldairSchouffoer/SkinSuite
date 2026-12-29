// Things you want to do every day. Each one keeps the days it was done.
import { esc, fmt } from './widgets.js';

const two = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** `n` days before `d`. Noon, so a change of the clocks never skips one. */
const before = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12);
/** How many days are kept. */
const KEPT = 400;

/** Days in a row up to today. Today still can be done, so without it yesterday counts. */
export function streak(days, now) {
  const done = new Set(days);
  let n = 0;
  for (let i = done.has(keyOf(now)) ? 0 : 1; done.has(keyOf(before(now, i))); i++) n++;
  return n;
}

export const HABITS = {
  name: 'Habits', group: 'Personal', flow: true,
  defaults: { title: 'Every day', items: [{ text: 'Drink enough water' }, { text: 'Go outside' }], layout: 'week', from: 'last', streak: true, panel: 'dark' },
  fields: [
    { key: 'items', label: 'Habits', type: 'tasks' },
    { key: 'layout', label: 'Show', type: 'choice', options: [['today', 'Today'], ['week', 'A week'], ['month', 'Five weeks']] },
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'from', label: 'Days', type: 'choice', options: [['last', 'The last ones'], ['monday', 'From Monday']], when: (c) => c.layout !== 'today' },
    { key: 'streak', label: 'Count days in a row', type: 'toggle' },
  ],
  /** `what` is the number of the habit and a day, such as "0:2026-12-29". */
  act(c, what) {
    const [at, day] = what.split(':');
    c.items = c.items.map((item, i) => {
      if (i !== Number(at)) return item;
      const days = item.days ?? [];
      return { ...item, days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort().slice(-KEPT) };
    });
  },
  html(c, d, now) {
    const today = keyOf(now);
    const weeks = { week: 1, month: 5 }[c.layout] ?? 0;
    // Until Sunday, or up to today.
    const last = c.from === 'monday' ? -((7 - now.getDay()) % 7) : 0;
    const days = Array.from({ length: weeks * 7 }, (_, i) => before(now, last + weeks * 7 - 1 - i));
    const row = ({ text, days: all = [] }, i) => {
      const done = new Set(all);
      const on = done.has(today);
      const n = c.streak ? streak(all, now) : 0;
      const spot = (day) => {
        const key = keyOf(day);
        const name = fmt(day, { weekday: 'long', day: 'numeric', month: 'long' });
        return key > today ? '<i class="later"></i>'
          : `<button data-act="${i}:${key}" class="${done.has(key) ? 'on' : ''}${key === today ? ' now' : ''}" title="${esc(name)}" aria-label="${esc(text)}, ${esc(name)}" aria-pressed="${done.has(key)}"></button>`;
      };
      return `<div class="habit"><button class="habit-name${on ? ' on' : ''}" data-act="${i}:${today}" aria-pressed="${on}"><i></i><span>${esc(text)}</span></button>${c.streak ? `<small>${n > 1 ? `${n} days` : ''}</small>` : ''}${weeks ? `<div class="days${weeks > 1 ? ' many' : ''}">${days.map(spot).join('')}</div>` : ''}</div>`;
    };
    const heads = weeks === 1 ? `<div class="days heads">${days.map((x) => `<span>${fmt(x, { weekday: 'narrow' })}</span>`).join('')}</div>` : '';
    return `<div class="habits">${c.title || heads ? `<div class="habit-top"><b>${esc(c.title)}</b>${heads}</div>` : ''}${c.items.map(row).join('') || '<div class="soft">Add something you want to do every day</div>'}</div>`;
  },
};
