// The words of the song that plays, line by line. They come from LRCLIB, for any player.
import { sungLine } from '../../../crates/core/visualizer/lyrics.js';
import { esc } from './widgets.js';

const at = (c, d, now) => {
  const p = d.media;
  return p ? p.position + (p.playing ? Math.max(0, now - p.at) / 1000 : 0) + (Number(c.shift) || 0) : 0;
};

export const LYRICS = {
  name: 'Lyrics', group: 'Music', flow: true,
  defaults: { before: 0, after: 1, align: 'center', beside: 45, shift: 0, idle: true, panel: 'none', shadow: 'soft' },
  fields: [
    { key: 'align', label: 'Align', type: 'choice', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] },
    { key: 'after', label: 'Lines that come next', type: 'range', min: 0, max: 5 },
    { key: 'before', label: 'Lines before', type: 'range', min: 0, max: 5 },
    { key: 'beside', label: 'Strength of the other lines', type: 'range', min: 10, max: 100, unit: '%', when: (c) => Number(c.before) + Number(c.after) > 0 },
    { key: 'shift', label: 'Earlier or later', type: 'range', min: -5, max: 5, step: 0.1, unit: ' s' },
    { key: 'idle', label: 'Hide without lyrics', type: 'toggle' },
  ],
  due(c, d, now) {
    if (!d.media?.playing || !d.lyrics?.length) return Infinity;
    const time = at(c, d, now);
    const next = d.lyrics.find(([start]) => start > time);
    return next ? (next[0] - time) * 1000 : Infinity;
  },
  html(c, d, now) {
    const lines = d.lyrics ?? [];
    const align = ['left', 'right'].includes(c.align) ? c.align : 'center';
    if (!d.media || !lines.length) {
      const text = d.media ? 'No lyrics found for this song' : 'The lyrics of your song show here';
      return `<div class="verse${c.idle ? ' gone' : ''}" style="text-align:${align}"><div class="soft">${text}</div></div>`;
    }
    const time = at(c, d, now);
    const sung = sungLine(lines, time);
    // Between two lines, the next ones still show.
    let here = -1;
    while (here + 1 < lines.length && lines[here + 1][0] <= time) here++;
    const line = (i) => `<div class="near-line${lines[i]?.[2] ? '' : ' empty'}">${esc(lines[i]?.[2] ?? '')}</div>`;
    const some = (n, from) => Array.from({ length: Math.min(5, Math.max(0, Number(n) || 0)) }, (_, i) => line(from + i)).join('');
    const before = Math.min(5, Math.max(0, Number(c.before) || 0));
    // Another kind of element for every other line, so each one comes in anew.
    const tag = here % 2 ? 'div' : 'p';
    return `<div class="verse" style="text-align:${align};--beside:${(Number(c.beside) || 45) / 100}">${some(before, here - before)}<${tag} class="sung${sung < 0 ? ' empty' : ''}">${esc(lines[sung]?.[2] ?? '')}</${tag}>${some(c.after, here + 1)}</div>`;
  },
};
