// The music widget. What plays comes from Windows, so it works with every player.
import { esc, KEYS } from './widgets.js';

const icon = (path) => `<svg viewBox="0 0 24 24" fill="currentColor">${path}</svg>`;
const NOTE = icon('<path d="M9 4v10.600A3.500 3.500 0 1 0 11 18V8h6V4z"/>');
const OPEN = icon('<path d="M13.500 4H20v6.500h-2.200V7.800l-7 7-1.600-1.600 7-7h-2.700zM6.200 6.500H11v2.200H6.700v8.600h8.600V13h2.200v4.800c0 1-.7 1.700-1.700 1.700H6.200c-1 0-1.700-.7-1.700-1.700V8.200c0-1 .7-1.700 1.700-1.700z"/>');
const SOUND = icon('<path d="M4 9.500v5h3.200L12 18.800V5.200L7.200 9.500zM14.200 8.400l1.200-1.500a6.600 6.600 0 0 1 0 10.200l-1.200-1.500a4.700 4.700 0 0 0 0-7.200z"/>');
const MUTED = icon('<path d="M4 9.500v5h3.200L12 18.800V5.200L7.200 9.500zM14.300 9.800l1.300-1.300 2 2 2-2 1.300 1.300-2 2 2 2-1.300 1.300-2-2-2 2-1.300-1.300 2-2z"/>');
// A filled circle with the symbol cut out, so it fits any text color.
const DISC = 'M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24z';
const ROUND_PLAY = icon(`<path fill-rule="evenodd" d="${DISC}M9.200 6.900v10.200l8.400-5.100z"/>`);
const ROUND_PAUSE = icon(`<path fill-rule="evenodd" d="${DISC}M8 7.200v9.600h2.800V7.200zM13.200 7.200v9.600H16V7.200z"/>`);

const clip = (seconds) => {
  const t = Math.max(0, Math.floor(seconds));
  const two = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(t / 3600);
  const minutes = Math.floor(t / 60) % 60;
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(t % 60)}`;
};
const part = (n) => `${(Math.min(1, Math.max(0, n)) * 100).toFixed(1)}%`;

const SHOW = [['always', 'Always'], ['hover', 'On hover'], ['off', 'Off']];
export const VIZ = [['bars', 'Bars'], ['mirror', 'Mirrored bars'], ['dots', 'Dots'], ['wave', 'Wave'], ['line', 'Line']];
/** The settings of a visualizer. */
export const vizFields = (when) => [
  { key: 'vizColor', label: 'Visualizer color', type: 'color', when, start: '#ffffff' },
  { key: 'vizSee', label: 'Visualizer strength', type: 'range', min: 5, max: 100, unit: '%', when },
  { key: 'vizCount', label: 'How many bars', type: 'range', min: 8, max: 48, when: (c) => when(c) && !['wave', 'line'].includes(c.viz) },
  { key: 'vizHigh', label: 'Visualizer height', type: 'range', min: 10, max: 100, unit: '%', when },
];
/** Filled in by viz.js, which draws in it. */
export const vizHtml = (c, on, still = false) => `<i class="viz" data-viz="${esc(c.viz)}" data-count="${Number(c.vizCount) || 32}" data-high="${Number(c.vizHigh) || 60}"${on ? ' data-on' : ''}${still ? ' data-still' : ''} style="opacity:${(Number(c.vizSee) || 40) / 100}${/^#[0-9a-f]{6}$/i.test(c.vizColor) ? `;color:${c.vizColor}` : ''}"></i>`;

const viz = (c) => c.viz !== 'off';

export const MUSIC = {
  name: 'Music', group: 'Music', flow: true,
  defaults: {
    layout: 'wide', keys: 'always', viz: 'off', cover: true, shape: 'square', behind: 'blur', glow: false,
    line: true, times: true, open: 'hover', volume: 'hover', disc: true, lively: true, idle: false,
    vizSee: 30, vizCount: 32, vizHigh: 60, panel: 'dark',
  },
  fields: [
    { key: 'layout', label: 'Layout', type: 'select', options: [['wide', 'Cover beside the song'], ['tall', 'Cover above the song'], ['poster', 'Song on top of the cover'], ['slim', 'One line']] },
    { key: 'viz', label: 'Visualizer behind it', type: 'select', options: [['off', 'Off'], ...VIZ] },
    { key: 'behind', label: 'Background from the cover', type: 'choice', options: [['off', 'Off'], ['color', 'Color'], ['blur', 'Blurred']], when: (c) => c.layout !== 'poster' },
    ...vizFields(viz),
    { key: 'keys', label: 'Previous, play and next', type: 'choice', options: SHOW },
    { key: 'open', label: 'Button that opens the player', type: 'choice', options: SHOW },
    { key: 'volume', label: 'Volume', type: 'choice', options: SHOW },
    { key: 'disc', label: 'Round play button', type: 'toggle', when: (c) => c.keys !== 'off' },
    { key: 'cover', label: 'Show cover', type: 'toggle', when: (c) => c.layout !== 'poster' },
    { key: 'shape', label: 'Cover shape', type: 'choice', options: [['square', 'Square'], ['round', 'Round'], ['record', 'Record']], when: (c) => c.cover && c.layout !== 'poster' },
    { key: 'line', label: 'Show progress', type: 'toggle' },
    { key: 'times', label: 'Show times', type: 'toggle', when: (c) => c.line && c.layout !== 'slim' },
    { key: 'glow', label: 'Accent color from the cover', type: 'toggle' },
    { key: 'lively', label: 'Come to life on hover', type: 'toggle' },
    { key: 'idle', label: 'Hide when nothing plays', type: 'toggle' },
  ],
  back: (c, d) => (c.behind === 'color' && c.layout !== 'poster' && d.media?.tint) || null,
  accent: (c, d) => (c.glow && d.media?.bright) || null,
  html(c, d, now) {
    const p = d.media;
    const at = p?.duration ? Math.min(p.duration, p.position + (p.playing ? Math.max(0, now - p.at) / 1000 : 0)) : 0;
    const poster = c.layout === 'poster';
    const slim = c.layout === 'slim';
    const player = p?.player || 'the player';
    const image = p?.art ? `<img src="${esc(p.art)}" alt="">` : '';

    const behind = !poster && c.behind === 'blur' && image ? `<i class="song-back">${image}</i>` : '';
    const waves = viz(c) ? vizHtml(c, p?.playing, d.sample) : '';
    const art = poster || c.cover
      ? `<div class="art ${poster ? 'whole' : esc(c.shape)}${p?.playing ? ' turning' : ''}">${image || `<i class="no-cover">${NOTE}</i>`}</div>` : '';

    const on = (key) => ` show-${c[key] === 'always' ? 'always' : 'hover'}`;
    const open = c.open !== 'off' ? `<button class="song-open${on('open')}" data-act="open" aria-label="Open ${esc(player)}" title="Open ${esc(player)}">${OPEN}</button>` : '';
    const loud = p?.volume;
    const volume = c.volume !== 'off' && typeof loud === 'number'
      ? `<div class="song-volume${on('volume')}">${loud ? SOUND : MUTED}<div class="slide" data-slide="volume" aria-label="Volume"><i style="width:${part(loud)}"></i></div></div>` : '';
    const play = c.disc ? (p?.playing ? ROUND_PAUSE : ROUND_PLAY) : p?.playing ? KEYS.pause : KEYS.play;
    const keys = c.keys !== 'off'
      ? `<div class="keys${on('keys')}"><button data-act="previous" aria-label="Previous">${KEYS.previous}</button><button class="${c.disc ? 'disc' : 'bare'}" data-act="toggle" aria-label="${p?.playing ? 'Pause' : 'Play'}">${play}</button><button data-act="next" aria-label="Next">${KEYS.next}</button></div>` : '<div></div>';
    const row = c.keys !== 'off' || open || volume ? `<div class="song-row"><div>${open}</div>${keys}<div>${volume}</div></div>` : '';

    const track = `<div class="slide" data-slide="seek" aria-label="Place in the song"><i style="width:${part(p?.duration ? at / p.duration : 0)}"></i></div>`;
    const line = !c.line || !p?.duration ? ''
      : slim ? `<div class="song-line">${track}</div>`
        : `<div class="song-line">${c.times ? `<small>${clip(at)}</small>` : ''}${track}${c.times ? `<small>${clip(p.duration)}</small>` : ''}</div>`;

    const name = `<div class="song-name"><b><span>${esc(p?.title || 'Nothing playing')}</span></b><small><span>${esc(p ? p.artist : 'Start a song and it shows here')}</span></small></div>`;
    const kind = ['tall', 'poster', 'slim'].includes(c.layout) ? c.layout : 'wide';
    return `<div class="song ${kind}${c.lively ? ' lively' : ''}${!p && c.idle ? ' gone' : ''}" data-hover>${behind}${waves}${art}<div class="song-side">${name}${line}${row}</div></div>`;
  },
};

/** Bring the settings of a music widget from an older version up to date. */
export function upgradeMusic(c) {
  if (typeof c.keys === 'boolean') c.keys = c.keys ? 'always' : 'off';
  if ('tint' in c) {
    c.behind ??= c.tint ? 'color' : 'off';
    delete c.tint;
  }
}
