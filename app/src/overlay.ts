// The widgets on the desktop. One of these windows covers each screen.
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, type View, type Widget } from "./api";
import { startLive } from "./live";
import { Stage } from "./widgets/stage.js";
import "./widgets/widgets.css";
import "./overlay.css";

const index = Number(new URLSearchParams(location.search).get("screen"));
const target = { target: getCurrentWebviewWindow().label };
const $ = (id: string) => document.getElementById(id)!;

const save = (widgets: Widget[]) => void api.saveLayout(index, widgets);
const stage = new Stage($("stage"), {
  width: innerWidth,
  height: innerHeight,
  onChange: (widgets) => save(widgets),
  onCommand: (name, arg) => {
    if (name === "launch") void api.launch(arg);
    if (name === "remove") {
      stage.set(stage.widgets.filter((w) => w.id !== arg));
      save(stage.widgets);
    }
  },
});
const live = startLive((data) => stage.setData(data));

const show = (view: View) => {
  stage.set(view.layouts[index]?.widgets ?? []);
  live(view.settings, stage.widgets);
};
await listen<View>("view", (e) => show(e.payload), target);
await listen<string>(
  "mode",
  (e) => {
    const on = e.payload === "arrange";
    stage.setEdit(on);
    document.body.classList.toggle("arranging", on);
    $("tools").hidden = !on;
  },
  target,
);
show(await api.view());

addEventListener("resize", () => stage.resize(innerWidth, innerHeight, 1));

// Clicks pass through to the desktop icons, except on tasks and shortcuts.
// The Rust side watches the pointer, so it needs to know where those are.
let sent = "[]";
setInterval(() => {
  const spots = [...document.querySelectorAll("[data-tick],[data-launch]")].map((node) => {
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
  if (!stage.handleKey(e) && e.key === "Escape" && stage.edit) done();
});
// The bar can cover a widget, so it can sit at either end of the screen.
$("flip").addEventListener("click", () => $("tools").classList.toggle("top"));
