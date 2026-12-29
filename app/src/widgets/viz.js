// Draws the visualizers. The app only sends sound while one of them is on the screen and music plays.

/** What it looks like when there is no sound to show, such as in the widget list. */
const STILL = Array.from({ length: 48 }, (_, i) => Math.max(0.06, 0.35 + 0.3 * Math.sin(i * 0.9) * Math.cos(i * 0.37) + 0.2 * Math.sin(i * 0.23 + 1)));

const now = new WeakMap();
let timer;

/** The visualizers inside `root` move to these bands, each from 0 to 1. */
export function hear(root, bands) {
  clearTimeout(timer);
  let moving = false;
  for (const node of root.querySelectorAll('[data-viz]')) {
    const from = now.get(node) ?? [];
    // Up fast and down slowly, so it follows the beat without flickering.
    const to = bands.map((b, i) => {
      const old = from[i] ?? 0;
      const next = old + (b - old) * (b > old ? 0.65 : 0.2);
      return next < 0.004 ? 0 : next;
    });
    now.set(node, to);
    moving ||= to.some(Boolean);
    paint(node, to);
  }
  // When the sound stops coming, let everything sink.
  if (moving) timer = setTimeout(() => hear(root, bands.map(() => 0)), 60);
}

/** Draw again without new sound, after the size or a setting changed. */
export function redraw(root, still) {
  for (const node of root.querySelectorAll('[data-viz]')) {
    const bands = now.get(node);
    paint(node, bands?.some(Boolean) ? bands : still || 'still' in node.dataset ? STILL : []);
  }
}

function paint(node, bands) {
  const { viz, count, high } = node.dataset;
  let canvas = node.firstElementChild;
  if (!canvas) node.append((canvas = document.createElement('canvas')));
  const box = node.getBoundingClientRect();
  const scale = Math.min(2, devicePixelRatio || 1);
  // As large as it is on the screen, also in a preview.
  const shrink = node.offsetWidth ? Math.min(1, box.width / node.offsetWidth) : 1;
  const [w, h] = [node.offsetWidth, node.offsetHeight].map((n) => Math.round(n * shrink * scale));
  if (!w || !h) return;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const pen = canvas.getContext('2d');
  pen.clearRect(0, 0, w, h);
  if (!bands.some(Boolean)) return;
  pen.fillStyle = pen.strokeStyle = getComputedStyle(node).color;
  const top = (h * high) / 100;
  const smooth = viz === 'wave' || viz === 'line';
  const n = smooth ? 24 : Math.min(bands.length, Math.max(4, Number(count)));
  // The loudest of the bands that fall together.
  const values = Array.from({ length: n }, (_, i) => {
    const from = Math.floor((i * bands.length) / n);
    return Math.max(...bands.slice(from, Math.max(from + 1, Math.floor(((i + 1) * bands.length) / n))));
  });
  if (smooth) return curve(pen, values, w, h, top, viz === 'wave');

  const step = w / n;
  const wide = step * 0.62;
  pen.beginPath();
  values.forEach((v, i) => {
    const x = i * step + (step - wide) / 2;
    const size = v * top;
    if (viz === 'dots') {
      const across = Math.min(wide, h / 6);
      for (let y = 0; y < size; y += across * 1.5) pen.roundRect(x + (wide - across) / 2, h - y - across * 1.2, across, across, across * 0.25);
    } else if (viz === 'mirror') pen.roundRect(x, h / 2 - size / 2, wide, size, Math.min(wide / 3, size / 2));
    else pen.roundRect(x, h - size, wide, size, [Math.min(wide / 3, size), Math.min(wide / 3, size), 0, 0]);
  });
  pen.fill();
}

function curve(pen, values, w, h, top, filled) {
  const thick = Math.max(1.5, h / 45);
  const at = (i) => [(i / (values.length - 1)) * w, h - thick - values[i] * (top - thick)];
  pen.beginPath();
  pen.moveTo(...at(0));
  for (let i = 1; i < values.length; i++) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    pen.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1);
  }
  if (filled) {
    pen.lineTo(w, h);
    pen.lineTo(0, h);
    pen.fill();
  } else {
    pen.lineWidth = thick;
    pen.stroke();
  }
}
