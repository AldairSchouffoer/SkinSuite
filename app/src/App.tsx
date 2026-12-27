import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { api, type Item, type Outcome, type State, type View, type Widget } from "./api";
import { HelpDialog, ProfilesDialog, SetsDialog, SettingsDialog } from "./Dialogs";
import { Discover } from "./Discover";
import { History } from "./history";
import { Home } from "./Home";
import { startLive } from "./live";
import { drawAll, editor, EditorPreview } from "./Preview";
import { Skins } from "./Skins";
import { inOrder, Wallpapers } from "./Strip";
import { Check, Chips } from "./ui";
import { Gallery, Inspector } from "./Widgets";
import { setLook } from "./widgets/looks";
import { addWidget } from "./widgets/new";
import { WIDGETS } from "./widgets/widgets.js";

const WALLPAPERS = "wallpaper-engine";
const SKINS = "rainmeter";
const SETS = "widgets";
const NOT_PROFILES: Record<string, string> = {
  Wallpaper: "wallpaper",
  Skins: "skins",
  "Widget layout": "widget layout",
};

const { stage } = editor;
const live = startLive(drawAll);
const history = new History();

/** Changes to a screen that wait for "Set as wallpaper", when live editing is off. */
type Draft = { wallpaper?: string; widgets?: Widget[] };
const drafts = new Map<number, Draft>();

type Toast = { text: string; undo?: () => void };

export default function App() {
  const [view, setView] = useState<View | null>(null);
  const [tools, setTools] = useState<State | null>(null);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [picked, setScreen] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState<"home" | "editor" | "discover">("home");
  const [row, setRow] = useState<"wallpapers" | "widgets" | "skins">("wallpapers");
  const [dialog, setDialog] = useState<"settings" | "profiles" | "sets" | "help" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const screen = view?.screens[picked] ? picked : 0;
  const draft = drafts.get(screen);
  const wallpapers = useMemo(() => items[WALLPAPERS] && inOrder(items[WALLPAPERS]), [items]);
  const shown = draft?.wallpaper ?? view?.showing[screen];
  const now = wallpapers?.find((i) => i.id === shown);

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

  const settings = view?.settings;
  const isLive = settings?.live ?? true;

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

  const undo = useCallback(() => {
    setToast(null);
    void run("undo", api.undo, "Undone");
  }, [run]);
  const useWallpaper = useCallback(
    async (on: number, id: string) => {
      if (busy) return;
      if (await run(id, () => api.applyWallpaper(on, id)))
        setToast({ text: "Wallpaper changed", undo });
    },
    [busy, run, undo],
  );
  const pick = useCallback(
    (id: string) => {
      if (isLive) return void useWallpaper(screen, id);
      drafts.set(screen, { ...drafts.get(screen), wallpaper: id });
      redraw();
    },
    [isLive, useWallpaper, screen],
  );
  const next = (on: number) => {
    const all = wallpapers ?? [];
    const at = all.findIndex((i) => i.id === view?.showing[on]);
    if (all.length) void useWallpaper(on, all[(at + 1) % all.length].id);
  };

  /** Put what waits for a screen on the desktop. Returns whether that worked. */
  const setDraft = async (on: number) => {
    const waiting = drafts.get(on);
    if (!waiting) return true;
    const { wallpaper, widgets } = waiting;
    // The wallpaper goes first, because it may have its own widgets.
    if (wallpaper && !(await run(wallpaper, () => api.applyWallpaper(on, wallpaper)))) return false;
    try {
      if (widgets) await api.saveLayout(on, widgets);
      drafts.delete(on);
      setView(await api.view());
      return true;
    } catch (e) {
      setToast({ text: String(e) });
      return false;
    }
  };
  const dropDraft = () => {
    drafts.delete(screen);
    void api.view().then(setView);
  };
  // Turning live editing on shows what was still waiting.
  useEffect(() => {
    if (isLive) void (async () => {
      for (const on of [...drafts.keys()]) await setDraft(on);
    })();
  }, [isLive]);

  const tool = (id: string) => tools?.tools.find((t) => t.id === id);
  const wallpaperTool = tool(WALLPAPERS);
  const useLayout = (id: string) => run("set", () => api.apply("Widget layout", { [SETS]: [id] }));
  const saveProfile = (name: string) => {
    const current = (tools?.tools ?? [])
      .filter((t) => t.active.length > 0 || (t.multiple && t.running))
      .map((t) => [t.id, t.active]);
    const profile = { name, items: Object.fromEntries(current) };
    return run("profile", () => api.saveProfile(profile), `Saved ${name}`);
  };

  // ---------- widgets ----------

  const store = useCallback(() => {
    redraw();
    if (settings) live(settings, stage.widgets); // a new widget may need new data
    if (!isLive) {
      drafts.set(screen, { ...drafts.get(screen), widgets: structuredClone(stage.widgets) });
      return;
    }
    api.saveLayout(screen, stage.widgets).catch((e) => setToast({ text: String(e) }));
  }, [screen, settings, isLive]);
  const save = useCallback(
    (group?: string) => {
      history.record(stage.widgets, group);
      store();
    },
    [store],
  );
  const step = useCallback(
    (direction: "undo" | "redo") => {
      const widgets = history.step(direction);
      if (!widgets) return;
      stage.set(widgets);
      store();
    },
    [store],
  );

  const remove = useCallback(
    (id: string) => {
      const at = stage.widgets.findIndex((w) => w.id === id);
      if (at < 0) return;
      const gone = stage.widgets[at];
      stage.set(stage.widgets.filter((w) => w.id !== id));
      save();
      const from = history.key;
      const undo = () => {
        setToast(null);
        if (history.key !== from) {
          setToast({ text: "Go back to that screen and widget layout to undo" });
          return;
        }
        if (stage.widgets.some((w) => w.id === id)) return; // Ctrl+Z was first
        stage.set([...stage.widgets.slice(0, at), gone, ...stage.widgets.slice(at)]);
        save();
      };
      setToast({ text: `${WIDGETS[gone.type].name} removed`, undo });
    },
    [save],
  );

  const place = settings?.place;
  const add = useCallback(
    (type: string, cfg?: Widget["cfg"]) => {
      const id = addWidget(stage, type, cfg);
      save();
      stage.select(id);
      if (WIDGETS[type].group === "Weather" && !place) setDialog("settings");
    },
    [save, place],
  );

  useEffect(() => {
    stage.onChange = (_, group) => save(group);
    stage.onSelect = setSelected;
    stage.onCommand = (name, id) => name === "remove" && remove(id);
  }, [save, remove]);

  useEffect(() => {
    if (!view) return;
    const { own, widgets: saved } = view.layouts[screen] ?? { own: false, widgets: [] };
    const widgets = structuredClone(drafts.get(screen)?.widgets ?? saved);
    stage.set(widgets);
    history.open([view.set, screen, own && view.showing[screen]].join(), widgets);
    // The Home page shows every screen.
    live(view.settings, [...stage.widgets, ...Object.values(view.layouts).flatMap((l) => l.widgets)]);
    redraw();
  }, [view, screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (page !== "editor" || document.querySelector("dialog[open]")) return;
      const key = e.key.toLowerCase();
      // Text boxes have their own undo.
      const typing = (e.target as Element).closest("input:not([type=range],[type=checkbox],[type=color]),textarea");
      if (e.ctrlKey && !e.altKey && !typing && (key === "z" || key === "y")) {
        e.preventDefault();
        step(key === "y" || e.shiftKey ? "redo" : "undo");
      } else if (!stage.handleKey(e) && key === "escape") stage.select(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [step, page]);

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

  const edit = (on: number) => {
    setScreen(on);
    setPage("editor");
  };
  const area = view?.screens[screen];

  return (
    <>
      {page === "home" && (
        <main className="page">
          <header>
            <strong id="brand">Widgetengine</strong>
            <div className="gap" />
            {tools?.undo && (
              <button className="plain" disabled={!!busy} onClick={undo}>
                Undo {NOT_PROFILES[tools.undo] ?? "set"}
              </button>
            )}
            <button onClick={() => setPage("discover")}>Discover</button>
            <button className="plain" onClick={() => setDialog("help")}>Help</button>
            <button className="plain" onClick={() => setDialog("settings")}>Settings</button>
          </header>
          {view && (
            <Home
              view={view}
              tools={tools}
              wallpapers={wallpapers ?? []}
              busy={!!busy}
              onNext={next}
              onEdit={edit}
              onUseSet={(p) => {
                drafts.clear();
                void run("profile", () => api.apply(p.name, p.items), `Now using ${p.name}`);
              }}
              onManageSets={() => setDialog("profiles")}
              onError={(text) => setToast({ text })}
            />
          )}
        </main>
      )}

      {page === "discover" && (
        <main className="page">
          <Discover onHome={() => setPage("home")} onError={(text) => setToast({ text })} />
        </main>
      )}

      {page === "editor" && (
        <main id="editor">
          <header>
            <button onClick={() => setPage("home")}>Home</button>
            <button onClick={() => setPage("discover")}>Discover</button>
            {screens.length > 1 && (
              <Chips label="Screen" options={screens} value={screen} onPick={setScreen} />
            )}
            <div className="gap" />
            <Check
              label="Own widgets for this wallpaper"
              checked={own}
              disabled={!view?.showing[screen] || view.set !== "main" || !!draft}
              onChange={(on) => void setOwn(on)}
            />
            {draft && (
              <button className="plain" onClick={dropDraft}>
                Discard
              </button>
            )}
            <button
              className="outline"
              disabled={!!busy}
              onClick={async () => {
                if (await setDraft(screen)) void api.arrange(screen);
              }}
            >
              Arrange on desktop
            </button>
            {!isLive && (
              <button
                className="primary"
                disabled={!draft || !!busy}
                onClick={() => void setDraft(screen)}
              >
                Set as wallpaper
              </button>
            )}
          </header>

          {area ? (
            <EditorPreview
              screen={area}
              image={now?.preview ?? null}
              hint={stage.widgets.length === 0}
            />
          ) : (
            <div id="fit" />
          )}

          <aside aria-label="Selected widget">
            {widget ? (
              <Inspector
                key={widget.id}
                widget={widget}
                onChange={(key, value) => {
                  widget.cfg[key] = value;
                  stage.draw();
                  save(`${widget.id} ${key}`);
                }}
                onLook={(id) => {
                  setLook(widget.cfg, id);
                  stage.draw();
                  save();
                }}
                onAlign={(x, y) => stage.align(x, y)}
                onCopy={() => add(widget.type, structuredClone(widget.cfg))}
                onRemove={() => remove(widget.id)}
              />
            ) : (
              <>
                <p>Click a widget in the preview to change it, or drag it to move it.</p>
                <div className="field">
                  <label htmlFor="set">Widget layout</label>
                  <select
                    id="set"
                    value={view?.set}
                    disabled={!!busy || drafts.size > 0}
                    onChange={(e) => void useLayout(e.target.value)}
                  >
                    {view?.sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <button className="outline" onClick={() => setDialog("sets")}>
                    Edit layouts
                  </button>
                </div>
              </>
            )}
          </aside>

          <section id="row" aria-label="Wallpapers and widgets">
            <div className="tabs" role="group" aria-label="Row">
              <button aria-pressed={row === "wallpapers"} onClick={() => setRow("wallpapers")}>
                Wallpapers
              </button>
              <button aria-pressed={row === "widgets"} onClick={() => setRow("widgets")}>
                Widgets
              </button>
              {tool(SKINS)?.installed && (
                <button aria-pressed={row === "skins"} onClick={() => setRow("skins")}>
                  Rainmeter
                </button>
              )}
              <button
                className="step"
                aria-label="Undo widget change"
                title="Undo widget change (Ctrl+Z)"
                disabled={!history.canUndo}
                onClick={() => step("undo")}
              >
                ↶
              </button>
              <button
                className="step"
                aria-label="Redo widget change"
                title="Redo widget change (Ctrl+Y)"
                disabled={!history.canRedo}
                onClick={() => step("redo")}
              >
                ↷
              </button>
            </div>
            {row === "wallpapers" && (
              <Wallpapers
                items={wallpapers ?? null}
                problem={
                  wallpaperTool
                    ? wallpaperTool.installed
                      ? wallpaperTool.error
                      : "Wallpaper Engine isn't installed."
                    : null
                }
                showing={shown}
                busy={busy}
                onUse={pick}
              />
            )}
            {row === "widgets" && (
              <Gallery
                hour12={settings?.hour12 ?? false}
                widgets={stage.widgets}
                onPick={(kind) => {
                  const on = stage.widgets.filter((w) => w.type === kind).at(-1);
                  if (on) remove(on.id);
                  else add(kind);
                }}
              />
            )}
            {row === "skins" && (
              <Skins
                tool={tool(SKINS)}
                items={items[SKINS] ?? null}
                busy={!!busy}
                onChange={(ids) => void run("skins", () => api.apply("Skins", { [SKINS]: ids }))}
              />
            )}
          </section>
        </main>
      )}

      {dialog === "settings" && view && (
        <SettingsDialog
          view={view}
          onClose={() => setDialog(null)}
          onError={(text) => setToast({ text })}
        />
      )}
      {dialog === "help" && <HelpDialog onClose={() => setDialog(null)} />}
      {dialog === "sets" && view && (
        <SetsDialog
          view={view}
          onAdd={async (name, copy) => {
            const id = await api.addSet(name, copy);
            await useLayout(id);
          }}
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
          onApply={(p) => {
            drafts.clear();
            void run("profile", () => api.apply(p.name, p.items), `Now using ${p.name}`);
          }}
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
