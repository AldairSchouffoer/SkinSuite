import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { api, type Item, type Outcome, type State, type View } from "./api";
import { ProfilesDialog, SettingsDialog } from "./Dialogs";
import { Library, typeName } from "./Library";
import { startLive } from "./live";
import { Skins } from "./Skins";
import { Chips, Switch } from "./ui";
import { Gallery, Inspector, newConfig } from "./Widgets";
import { Stage } from "./widgets/stage.js";
import { WIDGETS } from "./widgets/widgets.js";

const WALLPAPERS = "wallpaper-engine";
const SKINS = "rainmeter";

// The preview draws itself outside React, exactly like the desktop does.
const stageRoot = Object.assign(document.createElement("div"), { id: "stage" });
const stage = new Stage(stageRoot, { width: 1920, height: 1080, edit: true });
const live = startLive((data) => stage.setData(data));

type Toast = { text: string; undo?: () => void };

export default function App() {
  const [view, setView] = useState<View | null>(null);
  const [tools, setTools] = useState<State | null>(null);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [picked, setScreen] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [side, setSide] = useState<"widgets" | "skins">("widgets");
  const [dialog, setDialog] = useState<"settings" | "profiles" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const screen = view?.screens[picked] ? picked : 0;
  const now = items[WALLPAPERS]?.find((i) => i.id === view?.showing[screen]);

  // ---------- loading ----------

  const refresh = useCallback(async () => {
    const [state, wallpapers, skins] = await Promise.all([
      api.state(),
      api.list(WALLPAPERS).catch(() => []),
      api.list(SKINS).catch(() => []),
    ]);
    setTools(state);
    setItems({ [WALLPAPERS]: wallpapers, [SKINS]: skins });
  }, []);

  useEffect(() => {
    const fail = (e: unknown) => setToast({ text: String(e) });
    const unlisten = listen<View>("view", (e) => setView(e.payload), { target: "main" });
    api.view().then(setView, fail);
    refresh().catch(fail);
    // New downloads and outside changes show up when you come back.
    let last = Date.now();
    const onFocus = () => {
      if (Date.now() - last < 5000) return;
      last = Date.now();
      refresh().catch(fail);
    };
    addEventListener("focus", onFocus);
    return () => {
      removeEventListener("focus", onFocus);
      void unlisten.then((stop) => stop());
    };
  }, [refresh]);

  // A popover, so messages also show above an open dialog.
  const toastBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    const box = toastBox.current!;
    box.showPopover();
    const timer = setTimeout(() => setToast(null), toast.undo ? 8000 : 5000);
    return () => {
      clearTimeout(timer);
      box.hidePopover();
    };
  }, [toast]);

  // ---------- wallpapers, skins and profiles ----------

  const run = useCallback(
    async (what: string, work: () => Promise<Outcome[] | void>, done?: string) => {
      setBusy(what);
      try {
        const failed = ((await work()) ?? []).filter((o) => o.error);
        const state = await api.state();
        setTools(state);
        const nameOf = (id: string) => state.tools.find((t) => t.id === id)?.name ?? id;
        const text = failed.map((o) => `${nameOf(o.tool)}: ${o.error}`).join(" ") || done;
        if (text) setToast({ text });
        return !failed.length;
      } catch (e) {
        setToast({ text: String(e) });
        return false;
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const useWallpaper = useCallback(
    (id: string) => {
      if (!busy) void run(id, () => api.applyWallpaper(screen, id));
    },
    [busy, run, screen],
  );

  const tool = (id: string) => tools?.tools.find((t) => t.id === id);
  const wallpaperTool = tool(WALLPAPERS);
  const saveProfile = (name: string) => {
    const current = (tools?.tools ?? [])
      .filter((t) => t.active.length > 0 || (t.multiple && t.running))
      .map((t) => [t.id, t.active]);
    const profile = { name, items: Object.fromEntries(current) };
    return run("profile", () => api.saveProfile(profile), `Saved ${name}`);
  };

  // ---------- widgets ----------

  const settings = view?.settings;
  const save = useCallback(() => {
    redraw();
    if (settings) live(settings, stage.widgets); // a new widget may need new data
    api.saveLayout(screen, stage.widgets).catch((e) => setToast({ text: String(e) }));
  }, [screen, settings]);

  // Where a removed widget goes back to, also after switching screens.
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const remove = useCallback(
    (id: string) => {
      const at = stage.widgets.findIndex((w) => w.id === id);
      if (at < 0) return;
      const gone = stage.widgets[at];
      stage.set(stage.widgets.filter((w) => w.id !== id));
      save();
      const undo = () => {
        setToast(null);
        if (screenRef.current !== screen) {
          setToast({ text: "Go back to that screen to undo" });
          return;
        }
        stage.set([...stage.widgets.slice(0, at), gone, ...stage.widgets.slice(at)]);
        save();
      };
      setToast({ text: `${WIDGETS[gone.type].name} removed`, undo });
    },
    [save, screen],
  );

  const place = settings?.place;
  const add = useCallback(
    (type: string) => {
      const widget = { id: crypto.randomUUID(), type, x: 0, y: 0, cfg: newConfig(type) };
      stage.set([...stage.widgets, widget]);
      const [x, y] = freeSpot(widget.id);
      widget.x = x;
      widget.y = y;
      stage.draw();
      save();
      stage.select(widget.id);
      if (WIDGETS[type].group === "Weather" && !place) setDialog("settings");
    },
    [save, place],
  );

  useEffect(() => {
    stage.onChange = save;
    stage.onSelect = (id) => {
      setSelected(id);
      if (id) setSide("widgets");
    };
    stage.onCommand = (name, id) => name === "remove" && remove(id);
  }, [save, remove]);

  useEffect(() => {
    if (!view) return;
    stage.set(view.layouts[screen]?.widgets ?? []);
    live(view.settings, stage.widgets);
    redraw();
  }, [view, screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (!stage.handleKey(e) && e.key === "Escape") stage.select(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const widget = stage.widgets.find((w) => w.id === selected);
  const own = view?.layouts[screen]?.own ?? false;
  const setOwn = async (on: boolean) => {
    const kept = structuredClone(stage.widgets);
    await api.setOwnLayout(screen, on);
    if (on) return setToast({ text: "This wallpaper now keeps its own widgets" });
    const undo = async () => {
      setToast(null);
      await api.setOwnLayout(screen, true);
      await api.saveLayout(screen, kept);
      setView(await api.view());
    };
    setToast({ text: "Back to the shared widgets", undo });
  };

  const screens = useMemo(
    () => (view?.screens ?? []).map((s) => [s.index, s.label] as [number, string]),
    [view?.screens],
  );

  return (
    <>
      <main>
        <Library
          items={items[WALLPAPERS] ?? null}
          problem={
            wallpaperTool
              ? wallpaperTool.installed
                ? wallpaperTool.error
                : "Wallpaper Engine isn't installed."
              : null
          }
          showing={view?.showing[screen]}
          busy={busy}
          onUse={useWallpaper}
        />

        <section id="center" aria-label="Preview">
          <header>
            {screens.length > 1 && (
              <Chips label="Screen" options={screens} value={screen} onPick={setScreen} />
            )}
            <div className="gap" />
            <button
              disabled={!!busy || !tools?.undo}
              title="Undo the last wallpaper, skin or profile change"
              onClick={() => void run("undo", api.undo, "Undone")}
            >
              Undo
            </button>
            <button onClick={() => setDialog("profiles")}>Profiles</button>
            <button onClick={() => setDialog("settings")}>Settings</button>
            <button className="primary" onClick={() => void api.arrange(screen)}>
              Arrange on desktop
            </button>
          </header>
          <Preview view={view} screen={screen} image={now?.preview ?? null} />
          <footer>
            <div>
              <strong>{now?.title ?? "No wallpaper picked yet"}</strong>
              <span id="now-sub">{now ? typeName(now) : "Pick one on the left"}</span>
            </div>
            <Switch
              label="Separate widgets for this wallpaper"
              checked={own}
              disabled={!view?.showing[screen]}
              onChange={(on) => void setOwn(on)}
            />
          </footer>
        </section>

        <section id="side" aria-label="Widgets and skins">
          <Chips
            label="Panel"
            options={[["widgets", "Widgets"], ["skins", "Rainmeter"]]}
            value={side}
            onPick={setSide}
          />
          {side === "skins" ? (
            <Skins
              tool={tool(SKINS)}
              items={items[SKINS] ?? null}
              busy={!!busy}
              onChange={(ids) => void run("skins", () => api.apply("Skins", { [SKINS]: ids }))}
            />
          ) : widget ? (
            <Inspector
              key={widget.id}
              widget={widget}
              onChange={(key, value) => {
                widget.cfg[key] = value;
                stage.draw();
                save();
              }}
              onBack={() => stage.select(null)}
              onRemove={() => remove(widget.id)}
            />
          ) : (
            <Gallery hour12={view?.settings.hour12 ?? false} onAdd={add} />
          )}
        </section>
      </main>

      {dialog === "settings" && view && (
        <SettingsDialog
          view={view}
          onClose={() => setDialog(null)}
          onError={(text) => setToast({ text })}
        />
      )}
      {dialog === "profiles" && (
        <ProfilesDialog
          profiles={tools?.profiles ?? []}
          warnings={tools?.warnings ?? []}
          canRestore={!!tools?.undo}
          busy={!!busy}
          onApply={(p) => void run("profile", () => api.apply(p.name, p.items), `Now using ${p.name}`)}
          onSave={saveProfile}
          onRestore={() => void run("restore", api.restoreOriginal, "Your original setup is back")}
          onClose={() => setDialog(null)}
        />
      )}
      <div id="toast" role="status" popover="manual" ref={toastBox}>
        <span>{toast?.text}</span>
        {toast?.undo && <button onClick={toast.undo}>Undo</button>}
      </div>
    </>
  );
}

function Preview(props: { view: View | null; screen: number; image: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const area = props.view?.screens[props.screen];

  useEffect(() => {
    if (!area) return;
    const fit = () => {
      const { width, height } = box.current!.getBoundingClientRect();
      const zoom = Math.min(width / area.width, height / area.height);
      preview.current!.style.width = `${area.width * zoom}px`;
      preview.current!.style.height = `${area.height * zoom}px`;
      stage.resize(area.width, area.height, zoom);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [area?.width, area?.height]);

  useEffect(() => host.current!.append(stageRoot), []);

  return (
    <div id="fit" ref={box}>
      <div id="preview" ref={preview}>
        {props.image && <img id="wall" alt="" src={convertFileSrc(props.image)} />}
        <div ref={host} />
        {props.view && stage.widgets.length === 0 && (
          <p id="hint">Pick a widget on the right to place it on your wallpaper</p>
        )}
      </div>
    </div>
  );
}

/** The first place where a new widget overlaps nothing, as fractions of the screen. */
function freeSpot(id: string): [number, number] {
  const node = stage.nodes.get(id)!;
  const { width: W, height: H } = stage;
  const [w, h, m] = [node.offsetWidth, node.offsetHeight, Math.round(H * 0.04)];
  const others = [...stage.nodes].filter(([other]) => other !== id).map(([, n]) => n);
  const free = ([x, y]: number[]) =>
    others.every(
      (o) =>
        x + w + 12 < o.offsetLeft ||
        o.offsetLeft + o.offsetWidth + 12 < x ||
        y + h + 12 < o.offsetTop ||
        o.offsetTop + o.offsetHeight + 12 < y,
    );
  const [right, bottom, middle] = [W - w - m, H - h - m, (W - w) / 2];
  // Try the corners and centre before stepping down the screen.
  const spots = [[m, m], [right, m], [m, bottom], [right, bottom], [middle, m], [middle, bottom]];
  for (let y = m; y < H - h; y += 40) for (const x of [m, middle, right]) spots.push([x, y]);
  const [x, y] = spots.find(free) ?? [middle, (H - h) / 2];
  return [Math.max(0, x) / W, Math.max(0, y) / H];
}
