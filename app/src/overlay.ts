// The widgets on the desktop. One of these windows covers each screen.
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, type Item, type Settings, type View, type Widget } from "./api";
import { History } from "./history";
import { hearWhenSeen, startLive } from "./live";
import { LOOKS, lookOf, setLook, SWATCH } from "./widgets/looks";
import { addWidget } from "./widgets/new";
import { Stage } from "./widgets/stage.js";
import { readWall } from "./widgets/wall";
import { FONTS, WIDGETS } from "./widgets/widgets.js";
import "./widgets/widgets.css";
import "./widgets/looks.css";
import "./overlay.css";

const index = Number(new URLSearchParams(location.search).get("screen"));
const target = { target: getCurrentWebviewWindow().label };
const $ = (id: string) => document.getElementById(id)!;

const history = new History();
const save = (widgets: Widget[], group?: string) => {
  history.record(widgets, group);
  void api.saveLayout(index, widgets);
  drawBar();
};
const stage = new Stage($("stage"), {
  width: innerWidth,
  height: innerHeight,
  onChange: (widgets, group) => save(widgets, group),
  onSelect: () => drawBar(),
  onCommand: (name, arg) => {
    if (name === "launch") void api.launch(arg);
    if (name === "remove") remove(arg);
    if (name === "press") void press(arg);
    if (name === "volume" || name === "seek") void slide(name, Number(arg));
  },
});
const { update: live, press, slide } = startLive((data) => stage.setData(data));

// The colours of the wallpaper, for styles that follow it.
let wallpapers: Item[] = [];
let behind: string | undefined;
async function followWall(id: string | undefined) {
  if (id === behind) return;
  behind = id;
  const find = () => wallpapers.find((i) => i.id === id);
  if (id && !find()) wallpapers = await api.list("wallpaper-engine").catch(() => []);
  const wall = await readWall(find()?.preview);
  if (id !== behind) return;
  stage.setWall(wall);
  document.body.style.setProperty("--tint", wall?.tint ?? null);
}

let settings: Settings;
const show = (view: View) => {
  void followWall(view.showing[index]);
  const { own, widgets } = view.layouts[index] ?? { own: false, widgets: [] };
  stage.set(widgets);
  history.open([view.set, own && view.showing[index]].join(), widgets);
  settings = view.settings;
  document.body.classList.toggle("light", !!settings.light);
  live(settings, stage.widgets);
  drawBar();
};
// ---------- the bar while arranging ----------

const chosen = () => stage.widgets.find((w) => w.id === stage.selected);

function remove(id: string) {
  stage.set(stage.widgets.filter((w) => w.id !== id));
  save(stage.widgets);
}

function undo() {
  const widgets = history.step("undo");
  if (!widgets) return;
  stage.set(widgets);
  void api.saveLayout(index, widgets);
  drawBar();
}

const button = (parent: string, text: string, onClick: () => void) => {
  const node = Object.assign(document.createElement("button"), { textContent: text });
  node.addEventListener("click", onClick);
  $(parent).append(node);
  return node;
};
const looks = LOOKS.map((look) => {
  const node = button("looks", "Aa", () => {
    const widget = chosen();
    if (!widget) return;
    setLook(widget.cfg, look.id);
    stage.draw();
    save(stage.widgets);
  });
  node.title = look.name;
  node.setAttribute("aria-label", look.name);
  node.style.cssText = `background:${SWATCH[look.id]};color:${look.color};font-family:"${FONTS[look.font][0]}"`;
  return { id: look.id, node };
});
const kinds = Object.entries(WIDGETS).map(([type, { name }]) => {
  const node = button("kinds", name, () => {
    const on = stage.widgets.filter((w) => w.type === type).at(-1);
    if (on) return remove(on.id);
    const id = addWidget(stage, type);
    save(stage.widgets);
    live(settings, stage.widgets);
    stage.select(id);
  });
  return { type, node };
});
const size = $("size") as HTMLInputElement;
size.addEventListener("input", () => {
  const widget = chosen();
  if (!widget) return;
  widget.cfg.scale = Number(size.value);
  stage.draw();
  save(stage.widgets, `${widget.id} scale`);
});
$("remove").addEventListener("click", () => stage.selected && remove(stage.selected));
$("undo").addEventListener("click", undo);

function drawBar() {
  if (!stage?.edit) return;
  const widget = chosen();
  $("chosen").hidden = !widget;
  $("none").hidden = !!widget;
  if (widget) {
    $("name").textContent = WIDGETS[widget.type].name;
    size.value = widget.cfg.scale;
    const look = lookOf(widget.cfg).id;
    for (const { id, node } of looks) node.setAttribute("aria-pressed", String(id === look));
  }
  for (const { type, node } of kinds)
    node.setAttribute("aria-pressed", String(stage.widgets.some((w) => w.type === type)));
  ($("undo") as HTMLButtonElement).disabled = !history.canUndo;
}

await listen<View>("view", (e) => show(e.payload), target);
await listen<number[]>("sound", (e) => stage.hear(e.payload), target);
await listen<boolean>("quiet", (e) => document.body.classList.toggle("quiet", e.payload), target);
await listen("away", () => stage.away(), target);
await listen<string>(
  "mode",
  (e) => {
    const on = e.payload === "arrange";
    stage.setEdit(on);
    document.body.classList.toggle("arranging", on);
    $("tools").hidden = !on;
    drawBar();
  },
  target,
);
show(await api.view());

addEventListener("resize", () => stage.resize(innerWidth, innerHeight, 1));

// Clicks pass through to the desktop icons, except on tasks, shortcuts and the music widget.
// The Rust side watches the pointer, so it needs to know where those are.
let sent = "[]";
setInterval(() => {
  hearWhenSeen(document);
  const spots = [...document.querySelectorAll("[data-tick],[data-launch],[data-act],.widget:has([data-hover])")].map((node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect();
    return [left, top, right, bottom];
  });
  const text = JSON.stringify(spots);
  if (text !== sent) {
    sent = text;
    void api.setSpots(index, spots);
  }
}, 500);

const done = () => void api.arrange(null);
$("done").addEventListener("click", done);
addEventListener("keydown", (e) => {
  if (stage.edit && e.ctrlKey && e.key.toLowerCase() === "z") undo();
  else if (!stage.handleKey(e) && e.key === "Escape" && stage.edit) done();
});
// The bar can cover a widget, so it can sit at either end of the screen.
$("flip").addEventListener("click", () => $("tools").classList.toggle("top"));
