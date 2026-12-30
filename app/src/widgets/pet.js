// A small animal that lives on the desktop. It moves now and then, in short movements,
// so it takes next to nothing while it sits still or nobody sees it.
import { esc, isColor } from './widgets.js';

const INK = '#211f28';
const line = (d, width = 2.4) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

function eyes(mood, [left, right], y, r = 4.2, color = INK) {
  if (mood === 'asleep') return [left, right].map((x) => `<path d="M${x - r} ${y}q${r} ${r} ${2 * r} 0" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>`).join('');
  if (mood === 'dancing') return [left, right].map((x) => `<path d="M${x - r} ${y + 1}q${r} ${-1.5 * r} ${2 * r} 0" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`).join('');
  return `<g class="eyes">${[left, right].map((x) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.32}" fill="#fff"/>`).join('')}</g>`;
}
const cheeks = (y, a = 30, b = 70) => `<g fill="var(--accent)" opacity=".4"><ellipse cx="${a}" cy="${y}" rx="4.500" ry="2.800"/><ellipse cx="${b}" cy="${y}" rx="4.500" ry="2.800"/></g>`;
const belly = (cy, rx, ry) => `<ellipse cx="50" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff" opacity=".35"/>`;
const feet = (a = 38, b = 62) => `<g class="feet"><ellipse cx="${a}" cy="95" rx="8" ry="4.500"/><ellipse cx="${b}" cy="95" rx="8" ry="4.500"/></g>`;

const ANIMALS = {
  cat: (m) => `<path class="tail" d="M72 86c17 2 21-13 13-25" fill="none" stroke="var(--fur)" stroke-width="7" stroke-linecap="round"/>${feet()}<ellipse cx="50" cy="78" rx="24" ry="18"/>${belly(82, 13, 11)}<path d="M23 40L24 13q1-3 4-1L46 26zM77 40L76 13q-1-3-4-1L54 26z" stroke="var(--fur)" stroke-width="3" stroke-linejoin="round"/><path d="M28 30l1-11 9 8zM72 30l-1-11-9 8z" fill="var(--accent)" opacity=".7"/><ellipse cx="50" cy="45" rx="31" ry="25"/>${eyes(m, [38, 62], 45)}${cheeks(54)}<path d="M47 51.500h6l-3 3.400z" fill="var(--accent)"/>${line('M50 55q-3.500 4.500-7 2M50 55q3.500 4.500 7 2', 2)}`,
  dog: (m) => `<path class="tail" d="M73 84c10 0 15-8 14-17" fill="none" stroke="var(--fur)" stroke-width="8" stroke-linecap="round"/>${feet()}<ellipse cx="50" cy="78" rx="24" ry="18"/>${belly(82, 13, 11)}<ellipse cx="50" cy="43" rx="28" ry="25"/><g class="ears"><path d="M27 23c-14-2-19 14-14 31 3 8 12 5 13-4zM73 23c14-2 19 14 14 31-3 8-12 5-13-4z"/><path d="M27 23c-14-2-19 14-14 31 3 8 12 5 13-4zM73 23c14-2 19 14 14 31-3 8-12 5-13-4z" fill="#000" opacity=".22"/></g><ellipse cx="50" cy="54" rx="14" ry="10.500" fill="#fff" opacity=".5"/>${eyes(m, [39, 61], 41)}<ellipse cx="50" cy="49.500" rx="4.800" ry="3.400" fill="${INK}"/>${m === 'awake' ? '<path d="M46 58h8v4a4 4 0 0 1-8 0z" fill="var(--accent)"/>' : ''}${line('M50 53v3M43 57q3.500 3 7-1 3.500 4 7 1', 2)}`,
  bunny: (m) => `<circle cx="74" cy="84" r="7"/><circle cx="74" cy="84" r="7" fill="#fff" opacity=".5"/>${feet()}<ellipse cx="50" cy="79" rx="23" ry="17"/>${belly(83, 12, 10)}<g class="ears"><ellipse cx="37" cy="20" rx="7.500" ry="20" transform="rotate(-9 37 20)"/><ellipse cx="63" cy="20" rx="7.500" ry="20" transform="rotate(9 63 20)"/><g fill="var(--accent)" opacity=".55"><ellipse cx="37" cy="21" rx="3.500" ry="14" transform="rotate(-9 37 20)"/><ellipse cx="63" cy="21" rx="3.500" ry="14" transform="rotate(9 63 20)"/></g></g><ellipse cx="50" cy="51" rx="28" ry="22"/>${eyes(m, [39, 61], 50)}${cheeks(58)}<ellipse cx="50" cy="56" rx="2.800" ry="2" fill="var(--accent)"/>${line('M50 58v2q-3 3-6 1M50 60q3 3 6 1', 2)}`,
  ghost: (m) => `<path d="M20 92V44a30 32 0 0 1 60 0v48q-5 5-10 0t-10 0-10 0-10 0-10 0-10 0z"/><path d="M68 20a30 32 0 0 1 12 24v48q-5 5-10 0V44q0-14-2-24z" fill="#000" opacity=".08"/>${eyes(m, [40, 60], 44, 5)}${cheeks(54, 31, 69)}${m === 'awake' ? `<ellipse cx="50" cy="56" rx="3.500" ry="4.500" fill="${INK}"/>` : line('M46 55q4 4 8 0', 2)}`,
  slime: (m) => `<path d="M10 90c0-32 17-52 40-52s40 20 40 52q0 6-40 6t-40-6z"/><path d="M26 66c3-9 9-15 17-17" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55"/><path d="M10 88c0 8 80 8 80 0q0 8-40 8t-40-8z" fill="#000" opacity=".12"/>${eyes(m, [38, 62], 70, 4.600)}${cheeks(78, 28, 72)}${line('M45 77q5 5 10 0', 2.200)}`,
  robot: (m) => `<path d="M50 22V10" stroke="var(--fur)" stroke-width="4"/><circle class="lamp" cx="50" cy="9" r="5" fill="var(--accent)"/><g class="feet"><rect x="33" y="86" width="12" height="11" rx="3"/><rect x="55" y="86" width="12" height="11" rx="3"/></g><rect x="30" y="66" width="40" height="23" rx="6"/><rect x="38" y="72" width="24" height="9" rx="2" fill="#000" opacity=".2"/><path class="tail" d="M71 72q10 2 11 11" fill="none" stroke="var(--fur)" stroke-width="6" stroke-linecap="round"/><path d="M29 72q-10 2-11 11" fill="none" stroke="var(--fur)" stroke-width="6" stroke-linecap="round"/><rect x="18" y="21" width="64" height="43" rx="10"/><rect x="25" y="28" width="50" height="29" rx="6" fill="${INK}"/>${eyes(m, [39, 61], 41, 4.500, 'var(--accent)')}<path d="M44 50q6 4 12 0" fill="none" stroke="var(--accent)" stroke-width="2.200" stroke-linecap="round"/>`,
  duck: (m) => `<g class="feet" fill="var(--accent)"><ellipse cx="40" cy="95" rx="8" ry="4"/><ellipse cx="60" cy="95" rx="8" ry="4"/></g><path d="M16 66q-4 26 32 27 34 0 35-24 1-12-12-15H40q-14 14-24 12z"/><path class="tail" d="M34 68q4 17 24 12 10-4 9-13-16 7-33 1z" fill="#000" opacity=".12"/><circle cx="56" cy="37" r="24"/>${eyes(m, [48, 68], 34)}<path d="M50 43q8-5 18 0 3 2 0 4-9 6-18 0-3-2 0-4z" fill="var(--accent)"/>${line('M50 45q9 3 18 0', 1.600)}`,
};

/** Walks to another place in its widget. */
function stroll(pet) {
  const place = pet.querySelector('.pet-place');
  if (place.walking) return;
  // In its own size, so it still fits when the widget changes.
  const size = place.offsetWidth;
  const room = Math.max(0, pet.clientWidth / size - 1);
  const from = Math.min(place.at ?? 0, room);
  const to = Math.random() * room;
  const far = Math.abs(to - from);
  if (far < 0.3) return;
  const look = to < from ? -1 : 1;
  pet.querySelector('button > svg').animate([{ transform: `scaleX(${look})` }, { transform: `scaleX(${look})` }], { duration: 1, fill: 'forwards' });
  const steps = Math.round(far * 3);
  const time = steps * 420;
  place.walking = true;
  place.at = to;
  place.animate([{ translate: `${from * 100}% 0` }, { translate: `${to * 100}% 0` }], { duration: time, fill: 'forwards' }).onfinish = () => { place.walking = false; };
  pet.querySelector('button').animate([{ rotate: '-3deg' }, { rotate: '3deg', translate: '0 -3%' }, { rotate: '-3deg' }], { duration: 840, iterations: time / 840 });
}

export const PET = {
  name: 'Pet', group: 'Personal', flow: true,
  defaults: { animal: 'cat', fur: '#f2a65a', called: '', walk: true, sleep: true, dance: true, wide: 20, accent: '#e8697d', panel: 'none' },
  fields: [
    { key: 'called', label: 'Name', type: 'text', placeholder: 'Shown under it' },
    { key: 'animal', label: 'Animal', type: 'select', options: [['cat', 'Cat'], ['dog', 'Dog'], ['bunny', 'Bunny'], ['duck', 'Duck'], ['ghost', 'Ghost'], ['slime', 'Slime'], ['robot', 'Robot']] },
    { key: 'fur', label: 'Its color', type: 'color' },
    { key: 'walk', label: 'Walk around', type: 'toggle' },
    { key: 'dance', label: 'Dance to music', type: 'toggle' },
    { key: 'sleep', label: 'Sleep at night (23:00 to 7:00)', type: 'toggle' },
  ],
  needs: (c) => (c.dance ? ['media'] : []),
  html(c, d, now) {
    const animal = Object.hasOwn(ANIMALS, c.animal) ? c.animal : 'cat';
    const night = now.getHours() >= 23 || now.getHours() < 7;
    const mood = c.dance && d.media?.playing && !d.sample ? 'dancing' : c.sleep && night && !d.sample ? 'asleep' : 'awake';
    const walks = c.walk && mood === 'awake' && !d.sample;
    const fur = isColor(c.fur) ? c.fur : '#f2a65a';
    return `<div class="pet ${animal} ${mood}${c.walk && !d.sample ? ' roams' : ''}${walks ? ' walks' : ''}" style="--fur:${fur}"><div class="pet-place"><button data-act="pet" aria-label="Pet it"><svg viewBox="0 0 100 100" fill="var(--fur)">${ANIMALS[animal](mood)}</svg></button>${mood === 'asleep' ? '<b class="zzz">z<i>z</i></b>' : ''}</div>${c.called ? `<span>${esc(c.called)}</span>` : ''}</div>`;
  },
  /** Called every second while it can be seen. It does something small now and then. */
  alive(body) {
    const pet = body.querySelector('.pet');
    const does = (part, frames, duration, chance) => {
      const node = Math.random() < chance && pet.querySelector(part);
      if (node && !node.getAnimations().length) node.animate(frames, { duration, easing: 'ease-in-out' });
    };
    if (!pet) return;
    if (pet.classList.contains('asleep')) {
      does('.zzz', [{ opacity: 0, translate: '0 .3em' }, { opacity: 0.85 }, { opacity: 0, translate: '.3em -.5em' }], 3200, 0.4);
      return does('button > svg', [{ scale: '1 1' }, { scale: '1.03 .96' }, { scale: '1 1' }], 3600, 0.3);
    }
    does('.eyes', [{ scale: '1 1' }, { scale: '1 .08' }, { scale: '1 1' }], 170, 0.25);
    if (pet.classList.contains('dancing')) return;
    does('.tail', [0, 12, -8, 12, -8, 0].map((n) => ({ rotate: `${n}deg` })), 1300, 0.14);
    does('.lamp', [{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }], 900, 0.2);
    does('button > svg', [{ scale: '1 1' }, { scale: '1.025 .965' }, { scale: '1 1' }], 1800, 0.2);
    if (pet.classList.contains('walks') && Math.random() < 0.09) stroll(pet);
  },
  /** Someone petted it: a hop and a heart. Nothing is saved for it. */
  play(button) {
    button.animate([{ translate: '0 0', scale: '1 1' }, { translate: '0 -22%', scale: '.95 1.06', offset: 0.35 }, { translate: '0 0', scale: '1.08 .9', offset: 0.75 }, { translate: '0 0', scale: '1 1' }], { duration: 520, easing: 'ease-out' });
    const heart = Object.assign(document.createElement('i'), { className: 'heart', innerHTML: '<svg viewBox="0 0 24 24"><path fill="var(--accent)" d="M12 21S3 15 3 8.500A4.700 4.700 0 0 1 12 6.500 4.700 4.700 0 0 1 21 8.500C21 15 12 21 12 21z"/></svg>' });
    heart.style.left = `${35 + Math.random() * 30}%`;
    button.append(heart);
    heart.animate([{ opacity: 0, translate: '-50% 40%' }, { opacity: 1, offset: 0.25 }, { opacity: 0, translate: '-50% -160%' }], { duration: 1100, easing: 'ease-out' }).onfinish = () => heart.remove();
  },
};
