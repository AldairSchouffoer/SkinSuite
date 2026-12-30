// Opens the real interface in a browser. Only the Rust side is replaced, by sample content,
// so new pictures always show how the app looks now.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "../../app/node_modules/vite/dist/node/index.js";
import { DATA, FORECAST, ZONE } from "./sample.mjs";

const app = fileURLToPath(new URL("../../app/", import.meta.url));
export const picture = (name) => readFile(new URL(`./wallpapers/${name}.jpg`, import.meta.url));

export async function serve() {
  const server = await createServer({
    root: app, configFile: `${app}vite.config.ts`, logLevel: "error",
    // A cache of its own, so a running `tauri dev` isn't disturbed.
    cacheDir: `${app}node_modules/.vite-portfolio`,
    server: { port: 5199, hmr: false },
  });
  await server.listen();
  return server;
}

/** Runs in the page before the app does. */
function backend(data, first) {
  const RealDate = Date;
  const shift = new RealDate(data.now) - RealDate.now();
  window.Date = class extends RealDate {
    constructor(...a) { a.length ? super(...a) : super(RealDate.now() + shift); }
    static now() { return RealDate.now() + shift; }
  };
  const url = (id) => `/sample/${id}.jpg`;
  const items = data.walls.map(([id, title, kind, tags], i) => ({
    id, title, kind, tags, preview: url(id), video: null, added: 1000 - i,
  }));
  const listeners = {};
  const callbacks = {};
  let next = 1;
  const settings = {
    place: { name: "Lisbon", region: "Portugal", lat: 38.72, lon: -9.14 },
    units: "c", hour12: false, visible: true, live: true, muted: false, screenMap: {},
  };
  const view = {
    settings,
    screens: [0, 1].map((index) => ({ index, label: `Screen ${index + 1}`, width: 1920, height: 1080 })),
    showing: { 0: first, 1: first === "whale" ? "dusk" : "whale" },
    layouts: {}, sets: [{ id: "main", name: "Everyday" }], set: "main",
  };
  const arrangeLayouts = () => { for (const i of [0, 1]) view.layouts[i] = { own: true, widgets: data.desktops[view.showing[i]] ?? [] }; };
  arrangeLayouts();
  window.sendEvent = (event, payload) => (listeners[event] ?? []).forEach((id) => callbacks[id]({ event, payload, id }));
  const slider = (name, value) => ({ name, label: name, kind: "slider", value, default: 50, min: 0, max: 100, choices: [] });
  const commands = {
    get_state: () => ({
      tools: [
        { id: "wallpaper-engine", name: "Wallpaper Engine", installed: true, running: true, multiple: false, active: [], error: null },
        { id: "rainmeter", name: "Rainmeter", installed: false, running: false, multiple: true, active: [], error: null },
      ],
      profiles: [], warnings: [], undo: null, undo_count: 0,
    }),
    list_items: ({ tool }) => (tool === "wallpaper-engine" ? items.slice(0, location.pathname.includes("overlay") ? undefined : data.mine) : []),
    get_view: () => structuredClone(view),
    apply_wallpaper: ({ screen, id }) => { view.showing[screen] = id; arrangeLayouts(); sendEvent("view", structuredClone(view)); return []; },
    save_layout: ({ screen, widgets }) => void (view.layouts[screen].widgets = widgets),
    system_stats: () => data.stats,
    wallpaper_settings: () => [
      slider("volume", 40), slider("wec_brs", 50), slider("wec_con", 50), slider("wec_sa", 50), slider("wec_hue", 50),
      { name: "stars", label: "Stars", kind: "bool", value: true, default: true, min: null, max: null, choices: [] },
      { name: "speed", label: "Speed of the water", kind: "slider", value: 60, default: 50, min: 0, max: 100, choices: [] },
    ],
    search_workshop: ({ page }) => page > 1 ? [] : [11, 12, 7, 13, 6, 9, 2, 3, 10, 8, 4, 5, 1, 0].map((i) => items[i]).map((i) => ({ ...i, about: "A calm, slow moving picture for behind your widgets." })),
    "plugin:event|listen": ({ event, handler }) => { (listeners[event] ??= []).push(handler); return handler; },
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback: (f) => { callbacks[next] = f; return next++; },
    convertFileSrc: (path) => path,
    invoke: async (name, args) => commands[name]?.(args) ?? null,
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
}

/** Opens a page of the app. `on` is the wallpaper on the first screen. */
export async function open(browser, path, { width, height, sharp = 2, on = "dusk", desktops = DATA.desktops }) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: sharp });
  await page.emulateTimezone(ZONE);
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  page.on("pageerror", (e) => console.error(path, e.message));
  await page.setRequestInterception(true);
  page.on("request", async (request) => {
    const url = request.url();
    const wall = url.match(/\/sample\/(\w+)\.jpg/);
    if (wall) return request.respond({ contentType: "image/jpeg", body: await picture(wall[1]) });
    if (url.includes("api.open-meteo.com"))
      return request.respond({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(FORECAST) });
    request.continue();
  });
  await page.evaluateOnNewDocument(backend, { ...DATA, desktops }, on);
  // In the app the value sticks to its label (Widgets.tsx, "Size115%"). Remove this once that is fixed.
  await page.evaluateOnNewDocument(() => addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = ".field > label:has(output) { display: flex; justify-content: space-between; }";
    document.head.append(style);
  }));
  await page.goto(`http://localhost:5199${path}`, { waitUntil: "networkidle0" });
  await settle(page);
  return page;
}

/** Waits for fonts, pictures and a redraw. */
export async function settle(page) {
  await page.bringToFront();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  });
  await new Promise((r) => setTimeout(r, 700));
}

/** The widgets on a desktop, the way the app puts them there, with the wallpaper behind them. */
export async function desktop(browser, on, size, desktops) {
  const page = await open(browser, "/overlay.html?screen=0", { ...size, on, desktops });
  // Glass can't blur the real desktop, because the widgets are in a window of their own. So not here either.
  await page.addStyleTag({ content: `html { background: url(/sample/${on}.jpg) center / cover !important; } .widget { backdrop-filter: none !important; }` });
  await settle(page);
  return page;
}

/** Turns "end" into a place, now that the app can tell how large each widget is. */
export async function placeWidgets(browser, desktops) {
  // One at a time: the app only reads PC status in a tab that is in front.
  for (const [on, widgets] of Object.entries(desktops)) {
    const start = { [on]: widgets.map((w) => ({ ...w, x: Number(w.x) || 0, y: Number(w.y) || 0 })) };
    const page = await open(browser, "/overlay.html?screen=0", { width: 1920, height: 1080, sharp: 1, on, desktops: start });
    const sizes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".widget")].map((n) => [n.dataset.id, [n.offsetWidth, n.offsetHeight]])));
    for (const w of widgets) {
      const [width, height] = sizes[w.id];
      if (w.x === "end") w.x = (1920 - 43 - width) / 1920;
      if (w.y === "end") w.y = (1080 - 43 - height) / 1080;
    }
    await page.close();
  }
}
