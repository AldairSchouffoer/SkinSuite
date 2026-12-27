import { lookOf } from './looks';
import { FONTS, LOOK, WIDGETS } from './widgets.js';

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
    this.board.addEventListener('click', (e) => !this.edit && this.press(e));
    const tick = () => {
      this.draw();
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
    this.widgets = widgets;
    if (!widgets.some((w) => w.id === this.selected)) this.select(null);
    this.draw();
  }

  setData(data) { this.data = data; this.draw(); }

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
    for (const w of this.widgets) {
      const kind = WIDGETS[w.type];
      if (!kind) continue;
      live.add(w.id);
      let node = this.nodes.get(w.id);
      if (!node) {
        node = document.createElement('div');
        node.innerHTML = '<div class="body"></div><div class="grip" title="Drag to resize"></div>';
        node.dataset.id = w.id;
        this.nodes.set(w.id, node);
        this.board.append(node);
      }
      styleWidget(node, w, this.height);
      node.classList.toggle('selected', w.id === this.selected);
      fill(node.firstChild, w, this.data, now);
      // Content can grow after it loads, so keep all of it on the screen.
      const keep = (at, size, total) => Math.max(0, Math.min(at, total - size));
      node.style.left = `${keep(w.x * this.width, node.offsetWidth, this.width)}px`;
      node.style.top = `${keep(w.y * this.height, node.offsetHeight, this.height)}px`;
      this.ink(node, w);
    }
    for (const [id, node] of this.nodes) if (!live.has(id)) { node.remove(); this.nodes.delete(id); }
  }

  // Plain has no background, so white text turns dark on a light part of the wallpaper.
  ink(node, w) {
    if (lookOf(w.cfg).id !== 'plain' || w.cfg.color !== LOOK.color) return;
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
    document.activeElement?.blur();   // so arrow keys and Delete act on the widget
    const w = this.widgets.find((x) => x.id === node.dataset.id);
    this.select(w.id);
    const resizing = e.target.classList.contains('grip');
    const start = { x: e.clientX, y: e.clientY, left: node.offsetLeft, top: node.offsetTop, scale: w.cfg.scale, w: node.offsetWidth, h: node.offsetHeight };
    let moved = false;
    node.setPointerCapture(e.pointerId);

    const move = (ev) => {
      const dx = (ev.clientX - start.x) / this.zoom;
      const dy = (ev.clientY - start.y) / this.zoom;
      if (!moved && Math.hypot(dx, dy) * this.zoom < 3) return;
      moved = true;
      if (resizing) {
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

  press(e) {
    const hit = e.target.closest('[data-tick],[data-launch]');
    const w = hit && this.widgets.find((x) => x.id === hit.closest('.widget').dataset.id);
    if (!w) return;
    if (hit.dataset.launch) return this.onCommand?.('launch', hit.dataset.launch);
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

export function styleWidget(node, w, screenHeight) {
  const c = w.cfg;
  const look = lookOf(c);
  node.className = `widget t-${w.type} style-${look.id}${look.id === 'plain' ? ' panel-none' : ''}`;
  node.style.setProperty('--accent', /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : LOOK.accent);
  node.style.color = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : LOOK.color;
  node.style.fontFamily = `"${(FONTS[c.font] || FONTS.outfit)[0]}", "Segoe UI", sans-serif`;
  node.style.opacity = c.opacity / 100;
  // Sizes follow the screen height, so a layout looks the same on any resolution.
  node.style.fontSize = `${(screenHeight / 60) * (c.scale / 100) * (look.scale / 100)}px`;
}

export function fill(body, w, data, now) {
  const html = WIDGETS[w.type].html(w.cfg, data, now);
  if (body.lastHtml !== html) { body.innerHTML = html; body.lastHtml = html; }
}
