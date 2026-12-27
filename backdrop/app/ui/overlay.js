const index = Number(new URLSearchParams(location.search).get('screen'));
const api = window.backdrop;
let settings = {};
let live = {};
let clickable = false;

const save = (widgets) => api.saveLayout(index, widgets);
const stage = new Stage(document.getElementById('stage'), {
  width: innerWidth, height: innerHeight, onChange: save,
  onCommand: (name, arg) => {
    if (name === 'launch') api.launch(arg);
    if (name === 'remove') { stage.set(stage.widgets.filter((w) => w.id !== arg)); save(stage.widgets); }
  },
});

const show = () => stage.setData({ ...live, settings });
const applyState = (s) => { settings = s.settings; stage.set(s.layouts[index]?.widgets || []); show(); };

api.init().then((r) => { live = r.data; applyState(r.state); });
api.on('state', applyState);
api.on('data', (d) => { live = d; show(); });
api.on('mode', (mode) => {
  const on = mode === 'arrange';
  clickable = false;
  stage.setEdit(on);
  document.body.classList.toggle('arranging', on);
  document.getElementById('tools').hidden = !on;
});

addEventListener('resize', () => stage.resize(innerWidth, innerHeight, 1));

// Clicks pass through to your desktop icons, except on tasks and shortcuts.
addEventListener('mousemove', (e) => {
  if (stage.edit) return;
  const over = !!document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-tick],[data-launch]');
  if (over !== clickable) { clickable = over; api.setClickable(over); }
});

const done = () => api.arrange(null);
document.getElementById('done').addEventListener('click', done);
addEventListener('keydown', (e) => { if (!stage.handleKey(e) && e.key === 'Escape' && stage.edit) done(); });
// The bar can cover a widget, so it can sit at either end of the screen.
document.getElementById('flip').addEventListener('click', () => document.getElementById('tools').classList.toggle('top'));
