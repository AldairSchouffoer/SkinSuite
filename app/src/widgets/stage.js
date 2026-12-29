import { lookOf } from './looks';
import { hear, redraw } from './viz.js';
import { familyOf, full, isColor, LOOK, upgrade, WIDGETS } from './widgets.js';

// Draws a list of widgets over a screen. The desktop and the preview in the main window share this code,
// so what you arrange is exactly what you get.

export class Stage {
  constructor(root, { width, height, edit = false, onChange, onSelect, onCommand } = {}) {
    Object.assign(this, { root, onChange, onSelect, onCommand });
    this.widgets = [];
    this.nodes = new Map();
    this.data = { settings: {}, icons: {} };
    this.selected = null;
    this.board = document.createElement('div');
    this.board.className = 'board';
    this.guideX = Object.assign(document.createElement('div'), { className: 'guide x', hidden: true });
    this.guideY = Object.assign(document.createElement('div'), { className: 'guide y', hidden: true });
    this.board.append(this.guideX, this.guideY);
    root.append(this.board);
    this.resize(width, height, 1);
    this.setEdit(edit);
    this.board.addEventListener('pointerdown', (e) => this.edit && this.grab(e));
    this.board.addEventListener('pointerdown', (e) => !this.edit && this.slide(e));
    this.board.addEventListener('click', (e) => !this.edit && this.press(e));
    // `:hover` stays on when Windows gives the pointer to the desktop, so this keeps track itself.
    root.addEventListener('pointermove', (e) => !this.sliding && this.near(e.target.closest?.('.widget')?.dataset.id ?? null));
    root.addEventListener('pointerleave', () => this.away());
    const tick = () => {
      this.draw();
      if (!this.edit && !document.hidden && !document.body.matches('.quiet, .light'))
        for (const w of this.widgets) WIDGETS[w.type]?.alive?.(this.nodes.get(w.id).firstChild);
      setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    tick();
  }

  resize(width, height, zoom) {
    Object.assign(this, { width, height, zoom });
    this.board.style.cssText = `width:${width}px;height:${height}px;transform:scale(${zoom})`;
    this.board.style.setProperty('--handle', 1 / zoom);
    this.draw();
  }

  setEdit(on) {
    this.edit = on;
    this.board.classList.toggle('edit', on);
    if (!on) this.select(null);
  }

  set(widgets) {
    widgets.forEach((w) => WIDGETS[w.type] && upgrade(w));
    this.widgets = widgets;
    if (!widgets.some((w) => w.id === this.selected)) this.select(null);
    this.draw();
  }

  setData(data) {
    // While someone drags a slider, it shows where they are.
    if (this.sliding && data.media) Object.assign(data.media, this.sliding);
    this.data = data;
    this.draw();
  }

  hear(bands) {
    // Half as often on a less powerful PC.
    if (document.body.classList.contains('light') && (this.skip = !this.skip)) return;
    hear(this.board, bands);
  }

  away() { if (!this.sliding) this.near(null); }

  near(id) {
    if (this.over === id) return;
    this.over = id;
    for (const [k, n] of this.nodes) n.classList.toggle('near', k === id);
  }

  // The wallpaper behind the widgets, from wall.ts, or null if it isn't known.
  setWall(wall) {
    this.wall = wall;
    if (wall) this.board.style.setProperty('--tint', wall.tint);
    else this.board.style.removeProperty('--tint');
    this.draw();
  }

  select(id) {
    if (this.selected === id) return;
    this.selected = id;
    for (const [k, n] of this.nodes) n.classList.toggle('selected', k === id);
    this.onSelect?.(id);
  }

  draw() {
    const now = new Date();
    const live = new Set();
    for (const [layer, w] of this.widgets.entries()) {
      const kind = WIDGETS[w.type];
      if (!kind) continue;
      live.add(w.id);
      let node = this.nodes.get(w.id);
      if (!node) {
        node = document.createElement('div');
        node.innerHTML = '<div class="body"></div><div class="grip" title="Drag to resize"></div><div class="grip side" title="Drag to change the width"></div><div class="grip foot" title="Drag to change the height"></div><button class="away" tabindex="-1" aria-label="Remove widget" title="Remove"></button>';
        node.dataset.id = w.id;
        this.nodes.set(w.id, node);
        this.board.append(node);
      }
      styleWidget(node, w, this.height, this.data, this.wall);
      node.classList.toggle('near', w.id === this.over);
      node.style.zIndex = layer;
      node.classList.toggle('selected', w.id === this.selected);
      fill(node.firstChild, w, this.data, now);
      shape(node, w);
      // Content can grow after it loads, so keep all of it on the screen.
      // One that grew past the edge gets the usual margin; one placed at the edge stays there.
      const margin = this.height * 0.04;
      const keep = (at, size, total) => {
        const over = at + size - total;
        return Math.max(0, over > margin / 2 ? total - size - margin : Math.min(at, total - size));
      };
      node.style.left = `${keep(w.x * this.width, node.offsetWidth, this.width)}px`;
      node.style.top = `${keep(w.y * this.height, node.offsetHeight, this.height)}px`;
      this.ink(node, w);
    }
    for (const [id, node] of this.nodes) if (!live.has(id)) { node.remove(); this.nodes.delete(id); }
    redraw(this.board, this.edit);
    this.soon(now);
  }

  // A line of a song doesn't start on the second.
  soon(now) {
    clearTimeout(this.sooner);
    const due = Math.min(...this.widgets.map((w) => WIDGETS[w.type]?.due?.(full(w), this.data, now) ?? Infinity));
    if (due < 1000) this.sooner = setTimeout(() => this.draw(), Math.max(due, 0) + 10);
  }

  // Plain has no background, so white text turns dark on a light part of the wallpaper.
  ink(node, w) {
    if (lookOf(w.cfg).id !== 'plain' || w.cfg.color !== LOOK.color || ['color', 'gradient'].includes(w.cfg.back)) return;
    const x = (node.offsetLeft + node.offsetWidth / 2) / this.width;
    const y = (node.offsetTop + node.offsetHeight / 2) / this.height;
    if (!this.wall?.isLight(x, y)) return;
    node.classList.add('ink-dark');
    node.style.color = '#17171c';
  }

  grab(e) {
    const node = e.target.closest('.widget');
    if (!node) return this.select(null);
    e.preventDefault();
    if (e.target.closest('.away')) return this.onCommand?.('remove', node.dataset.id);
    document.activeElement?.blur();   // so arrow keys and Delete act on the widget
    const w = this.widgets.find((x) => x.id === node.dataset.id);
    this.select(w.id);
    const { classList } = e.target;
    const resizing = classList.contains('grip');
    const side = classList.contains('side') ? 'x' : classList.contains('foot') ? 'y' : null;
    const body = node.firstChild;
    const font = parseFloat(getComputedStyle(node).fontSize);
    const angle = ((w.cfg.turn || 0) * Math.PI) / 180;
    const start = { x: e.clientX, y: e.clientY, left: node.offsetLeft, top: node.offsetTop, scale: w.cfg.scale, wide: w.cfg.wide ?? 100, high: w.cfg.high ?? 100, w: node.offsetWidth, h: node.offsetHeight };
    let moved = false;
    node.setPointerCapture(e.pointerId);

    const move = (ev) => {
      const dx = (ev.clientX - start.x) / this.zoom;
      const dy = (ev.clientY - start.y) / this.zoom;
      if (!moved && Math.hypot(dx, dy) * this.zoom < 3) return;
      moved = true;
      if (side) {
        // Along the widget itself, also when it is turned.
        const by = side === 'x' ? dx * Math.cos(angle) + dy * Math.sin(angle) : dy * Math.cos(angle) - dx * Math.sin(angle);
        const [size, plain, key] = side === 'x' ? [start.w, body.offsetWidth, 'wide'] : [start.h, body.offsetHeight, 'high'];
        if (WIDGETS[w.type].flow) w.cfg[key] = Math.round(Math.min(120, Math.max(2, (size + by) / font)) * 10) / 10;
        else w.cfg[key] = Math.round(Math.min(800, Math.max(20, start[key] + (by / plain) * 100)));
      } else if (resizing) {
        const grow = Math.max((start.w + dx) / start.w, (start.h + dy) / start.h);
        w.cfg.scale = Math.round(Math.min(500, Math.max(30, start.scale * grow)));
      } else {
        const [x, gx] = this.snap(start.left + dx, start.w, this.width, ev.altKey);
        const [y, gy] = this.snap(start.top + dy, start.h, this.height, ev.altKey);
        w.x = x / this.width;
        w.y = y / this.height;
        this.guide(this.guideX, 'left', gx);
        this.guide(this.guideY, 'top', gy);
      }
      this.draw();
    };
    const up = () => {
      node.removeEventListener('pointermove', move);
      this.guideX.hidden = this.guideY.hidden = true;
      if (moved) this.onChange?.(this.widgets);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('lostpointercapture', up, { once: true });
  }

  // Lines up with the screen's margins and centre. Hold Alt to place freely.
  snap(pos, size, total, free) {
    const margin = Math.round(this.height * 0.04);
    const max = Math.max(0, total - size);
    if (!free) {
      const reach = 10 / this.zoom;
      for (const [at, line] of [[margin, margin], [(total - size) / 2, total / 2], [total - size - margin, total - margin]]) {
        if (Math.abs(pos - at) < reach) return [Math.min(max, Math.max(0, at)), line];
      }
    }
    return [Math.min(max, Math.max(0, pos)), null];
  }

  guide(el, side, at) {
    el.hidden = at === null;
    if (at !== null) el.style[side] = `${at}px`;
  }

  nudge(dx, dy) {
    const w = this.widgets.find((x) => x.id === this.selected);
    if (!w) return;
    const n = this.nodes.get(w.id);
    w.x = Math.min(Math.max(0, this.width - n.offsetWidth), Math.max(0, w.x * this.width + dx)) / this.width;
    w.y = Math.min(Math.max(0, this.height - n.offsetHeight), Math.max(0, w.y * this.height + dy)) / this.height;
    this.draw();
    this.onChange?.(this.widgets, `nudge ${w.id}`);
  }

  // Moves the selected widget to a margin (0 or 1) or the middle (0.5). null keeps that direction.
  align(x, y) {
    const w = this.widgets.find((o) => o.id === this.selected);
    if (!w) return;
    const n = this.nodes.get(w.id);
    const margin = Math.round(this.height * 0.04);
    const put = (at, size, total) => Math.max(0, margin + at * (total - size - 2 * margin)) / total;
    if (x !== null) w.x = put(x, n.offsetWidth, this.width);
    if (y !== null) w.y = put(y, n.offsetHeight, this.height);
    this.draw();
    this.onChange?.(this.widgets);
  }

  // Puts the selected widget in front of the others, or behind them.
  order(front) {
    const w = this.widgets.find((o) => o.id === this.selected);
    if (!w) return;
    const others = this.widgets.filter((o) => o !== w);
    this.widgets = front ? [...others, w] : [w, ...others];
    this.draw();
    this.onChange?.(this.widgets);
  }

  // Drags the volume or the place in the song.
  slide(e) {
    const bar = e.target.closest('[data-slide]');
    const media = this.data.media;
    if (!bar || !media) return;
    const what = bar.dataset.slide;
    const to = (ev) => {
      const { left, width } = bar.getBoundingClientRect();
      return Math.min(1, Math.max(0, (ev.clientX - left) / width));
    };
    const show = (ev) => {
      this.sliding = what === 'volume' ? { volume: to(ev) } : { position: to(ev) * media.duration, at: Date.now() };
      Object.assign(this.data.media ?? {}, this.sliding);
      this.draw();
      if (what === 'volume') this.onCommand?.('volume', String(to(ev)));
    };
    bar.setPointerCapture(e.pointerId);
    show(e);
    bar.addEventListener('pointermove', show);
    bar.addEventListener('lostpointercapture', (ev) => {
      bar.removeEventListener('pointermove', show);
      if (what === 'seek') this.onCommand?.('seek', String(to(ev)));
      this.sliding = null;
    }, { once: true });
  }

  press(e) {
    const hit = e.target.closest('[data-tick],[data-launch],[data-act]');
    const w = hit && this.widgets.find((x) => x.id === hit.closest('.widget').dataset.id);
    if (!w) return;
    if (hit.dataset.launch) return this.onCommand?.('launch', hit.dataset.launch);
    if (hit.dataset.act) {
      const { act, play } = WIDGETS[w.type];
      if (play) return play(hit);
      if (!act) return this.onCommand?.('press', hit.dataset.act);
      const cfg = full(w);
      act(cfg, hit.dataset.act, new Date());
      Object.assign(w.cfg, cfg);
      this.draw();
      return this.onChange?.(this.widgets);
    }
    const task = w.cfg.items[hit.dataset.tick];
    if (!task) return;
    task.done = !task.done;
    this.draw();
    this.onChange?.(this.widgets);
  }

  handleKey(e) {
    if (!this.edit || !this.selected || e.target.closest('input,textarea,select')) return false;
    const step = e.shiftKey ? 20 : 2;
    const dir = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (dir) this.nudge(...dir);
    else if (e.key === 'Delete' || e.key === 'Backspace') this.onCommand?.('remove', this.selected);
    else return false;
    e.preventDefault();
    return true;
  }
}

const see = (color, percent) => `${color}${Math.round(Math.min(100, Math.max(0, percent)) * 2.55).toString(16).padStart(2, '0')}`;

export function styleWidget(node, w, screenHeight, data, wall) {
  const c = w.cfg;
  const look = lookOf(c);
  const accent = WIDGETS[w.type].accent?.(c, data ?? {}) || (c.follow && wall?.bright) || (isColor(c.accent) ? c.accent : LOOK.accent);
  // Set here over what the style does. Left out, the style decides.
  const own = ['weight', 'spacing'].filter((k) => c[k] !== undefined).concat(['italic', 'caps'].filter((k) => c[k]));
  node.className = `widget t-${w.type} style-${look.id}${look.id === 'plain' ? ' panel-none' : ''}${own.map((k) => ` own-${k}`).join('')}`;
  const { style } = node;
  style.setProperty('--accent', accent);
  style.setProperty('--weight', c.weight ?? '');
  style.setProperty('--spacing', c.spacing === undefined ? '' : `${c.spacing / 100}em`);
  style.color = isColor(c.color) ? c.color : LOOK.color;
  style.fontFamily = `"${familyOf(c.font)}", "Segoe UI", sans-serif`;
  style.opacity = c.opacity / 100;
  style.rotate = c.turn ? `${c.turn}deg` : '';

  const from = data && WIDGETS[w.type].back?.(c, data);
  const fillWith = (color, usual) => see(isColor(color) ? color : usual, c.backSee ?? 100);
  const own1 = fillWith(c.backColor, '#1b1c1f');
  const back = from || {
    color: own1,
    gradient: `linear-gradient(${Number(c.backTurn ?? 135) || 0}deg, ${own1}, ${fillWith(c.backColor2, '#5a3a8c')})`,
  }[c.back];
  style.background = back || (c.back === 'none' ? 'none' : '');
  style.backdropFilter = back || c.back === 'none' ? 'none' : '';
  style.boxShadow = c.back === 'none' ? 'none' : '';
  // A background needs some room around the text.
  style.padding = c.pad !== undefined ? `${c.pad / 10}em` : back && look.id === 'plain' ? '1.1em 1.3em' : '';
  style.borderRadius = c.corner !== undefined ? `${c.corner / 10}em` : back && look.id === 'plain' ? '.4em' : '';
  style.border = c.border ? `${c.border / 20}em solid ${isColor(c.borderColor) ? c.borderColor : 'currentColor'}` : '';
  style.textShadow = c.shadow ? 'none' : '';
  style.filter = {
    none: 'none',
    soft: 'drop-shadow(0 .15em .5em rgb(0 0 0 / .45))',
    strong: 'drop-shadow(0 .3em .8em rgb(0 0 0 / .85))',
    glow: `drop-shadow(0 0 .35em ${accent}) drop-shadow(0 0 1em ${accent})`,
  }[c.shadow] ?? '';
  // Sizes follow the screen height, so a layout looks the same on any resolution.
  style.fontSize = `${(screenHeight / 60) * (c.scale / 100) * (look.scale / 100)}px`;
}

/** Its own width and height, when those were changed: in letters for `flow`, otherwise in percent. */
function shape(node, { type, cfg }) {
  const { style } = node;
  const body = node.firstChild;
  const { flow } = WIDGETS[type];
  const [wide, high] = [Number(cfg.wide) || 0, Number(cfg.high) || 0];
  if (flow) {
    node.classList.toggle('is-wide', !!wide);
    node.classList.toggle('is-high', !!high);
    style.boxSizing = 'border-box';
    style.width = wide ? `${wide}em` : '';
    // A picture fits any height. The others need at least what they show.
    const fits = ['photo', 'web'].includes(type);
    style.height = high && fits ? `${high}em` : '';
    style.minHeight = high && !fits ? `${high}em` : '';
    return;
  }
  const changed = wide || high;
  style.boxSizing = 'content-box';
  body.style.cssText = changed ? `width:max-content;transform-origin:0 0;transform:scale(${(wide || 100) / 100},${(high || 100) / 100})` : '';
  style.width = changed ? `${(body.offsetWidth * (wide || 100)) / 100}px` : '';
  style.height = changed ? `${(body.offsetHeight * (high || 100)) / 100}px` : '';
}

export function fill(body, w, data, now) {
  const html = WIDGETS[w.type].html(full(w), data, now);
  if (body.lastHtml === html) return;
  body.lastHtml = html;
  const next = document.createElement('div');
  next.innerHTML = html;
  sync(body, next);
}

/** Change only what differs, so pictures don't load again and movements go on. */
function sync(old, next) {
  if (old.childNodes.length !== next.childNodes.length) return old.replaceChildren(...next.childNodes);
  [...next.childNodes].forEach((b, i) => {
    const a = old.childNodes[i];
    if (a.nodeName !== b.nodeName) return a.replaceWith(b);
    if (!(a instanceof Element)) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      return;
    }
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    // A visualizer keeps what is drawn in it.
    if (!a.hasAttribute('data-viz')) sync(a, b);
  });
}
