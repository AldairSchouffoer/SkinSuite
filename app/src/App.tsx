import logo from "../icon.svg";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { api, asPlaced, type Item, type Outcome, type Spread, type State, type View, type WallpaperSetting, type Widget } from "./api";
import { HelpDialog, ProfilesDialog, SetsDialog, SettingsDialog } from "./Dialogs";
import { Discover } from "./Discover";
import { Downloads } from "./Downloads";
import { prepare } from "./finder";
import { History } from "./history";
import { Home } from "./Home";
import { Adjust, filterOf } from "./Adjust";
import { inOrder, Library } from "./Library";
import { startLive } from "./live";
import { Maker } from "./Maker";
import { drawAll, editor, EditorPreview } from "./Preview";
import { Recent, remember } from "./Recent";
import { Skins } from "./Skins";
import { isVisualizer, partOf } from "./Spread";
import { Chips, glide, Hints, Mute, Switch } from "./ui";
import { Gallery, Inspector } from "./Widgets";
import { copyLook, matchWall, setLook } from "./widgets/looks";
import { addWidget } from "./widgets/new";
import { nameOf, WIDGETS } from "./widgets/widgets.js";

const WALLPAPERS = "wallpaper-engine";
const SKINS = "rainmeter";
const SETS = "widgets";

const { stage } = editor;
const { update: live } = startLive(drawAll);
const history = new History();

/** Changes to a screen that wait for "Apply" or "Done", when live editing is off. */
type Draft = { wallpaper?: string; widgets?: Widget[] };
const drafts = new Map<number, Draft>();

type Toast = { text: string; undo?: () => void };

/** The last thing that changed in the editor. */
type Note = { text: string; saved: boolean };

type Page = "home" | "editor" | "library" | "discover" | "maker";

export default function App() {
  const [view, setView] = useState<View | null>(null);
  const [tools, setTools] = useState<State | null>(null);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [picked, setScreen] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  // The pages you came through, so Back goes to the one before.
  const [trail, setTrail] = useState<Page[]>(["home"]);
  const page = trail.at(-1)!;
  /** What to look for when Discover opens. */
  const [wanted, setWanted] = useState("");
  const [side, setSide] = useState<"widgets" | "wallpaper" | "skins">("widgets");
  /** Of the wallpaper in the editor. */
  const [adjust, setAdjust] = useState<{ id: string; settings: WallpaperSetting[] } | null>(null);
  const [dialog, setDialog] = useState<"settings" | "profiles" | "sets" | "help" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  /** What changed since the editor opened, for the message after Done. */
  const edits = useRef(new Map<string, string>());
  const [comparing, setComparing] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const screen = view?.screens[picked] ? picked : 0;
  const draft = drafts.get(screen);
  const waiting = drafts.size > 0;
  useEffect(() => void api.holdUpdate(waiting), [waiting]);
  const wallpapers = useMemo(() => items[WALLPAPERS] && inOrder(items[WALLPAPERS]), [items]);
  const shown = draft?.wallpaper ?? view?.showing[screen];
  const now = wallpapers?.find((i) => i.id === shown);

  const adjusted = adjust && adjust.id === shown ? adjust.settings : null;

  const open = useCallback((to: Page) => {
    glide(() =>
      setTrail((all) => (all.includes(to) ? all.slice(0, all.indexOf(to) + 1) : [...all, to])),
    );
  }, []);
  const back = useCallback(
    () => glide(() => setTrail((all) => (all.length > 1 ? all.slice(0, -1) : all))),
    [],
  );
  /** Say what changed. `key` is the thing itself, so only its last change counts. */
  const tell = useCallback((key: string, text: string, saved: boolean) => {
    edits.current.set(key, text);
    setNote({ text, saved });
  }, []);

  useEffect(() => {
    if (!shown || page !== "editor") return;
    let current = true;
    api.wallpaperSettings(shown).then(
      (settings) => current && setAdjust({ id: shown, settings }),
      () => current && setAdjust(null),
    );
    return () => void (current = false);
  }, [shown, page]);

  useEffect(() => {
    if (view) remember(Object.values(view.showing));
  }, [view?.showing]);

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

  const useWallpaper = useCallback(
    async (on: number, id: string) => {
      if (busy) return;
      if (await run(id, () => api.applyWallpaper(on, id)))
        tell("wallpaper", `Wallpaper ${wallpapers?.find((i) => i.id === id)?.title ?? "changed"}`, true);
    },
    [busy, run, tell, wallpapers],
  );
  const pick = useCallback(
    (id: string) => {
      if (isLive) return void useWallpaper(screen, id);
      drafts.set(screen, { ...drafts.get(screen), wallpaper: id });
      tell("wallpaper", `Wallpaper ${wallpapers?.find((i) => i.id === id)?.title ?? "changed"}`, false);
    },
    [isLive, useWallpaper, screen, tell, wallpapers],
  );
  const next = (on: number) => {
    // From a visualizer to the next one, and from a wallpaper to the next one.
    const from = wallpapers?.find((i) => i.id === view?.showing[on]);
    const all = (wallpapers ?? []).filter((i) => isVisualizer(i) === (!!from && isVisualizer(from)));
    const at = all.findIndex((i) => i === from);
    if (all.length) void useWallpaper(on, all[(at + 1) % all.length].id);
  };

  useEffect(() => void document.body.classList.toggle("light", !!settings?.light), [settings?.light]);
  const spread = view?.spread ?? "each";
  const setSpread = async (to: Spread, keep = screen) => {
    if (busy) return;
    setToast({ text: "Wallpaper Engine restarts for this. Your wallpaper is back in a few seconds." });
    const both = (view?.screens.length ?? 0) > 2 ? "all screens" : "both screens";
    const done = {
      each: "Each screen now has its own wallpaper. Click a screen, then a wallpaper",
      stretch: `One wallpaper now goes across ${both}`,
      same: `The same wallpaper is now on ${both}`,
    };
    await run("spread", () => api.spread(to, keep), done[to]);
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
      setNote((now) => now && { ...now, saved: true });
      return true;
    } catch (e) {
      setToast({ text: String(e) });
      return false;
    }
  };
  const dropDraft = () => {
    drafts.delete(screen);
    edits.current.clear();
    setNote(null);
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
  const saveProfile = (name: string, own: boolean) => {
    const current = (tools?.tools ?? [])
      .filter((t) => t.active.length > 0 || (t.multiple && t.running))
      .map((t) => [t.id, t.active]);
    const profile = { name, items: Object.fromEntries(current) };
    return run(
      "profile",
      async () => {
        if (own) profile.items[SETS] = [await api.addSet(name, true)];
        try {
          await api.saveProfile(profile);
        } catch (e) {
          if (own) await api.deleteSet(profile.items[SETS][0]);
          throw e;
        }
      },
      `Saved ${name}${own ? ". Click Use to give it other widgets" : ""}`,
    );
  };

  // ---------- widgets ----------

  const store = useCallback(() => {
    redraw();
    if (settings) live(settings, stage.widgets); // a new widget may need new data
    if (!isLive) {
      drafts.set(screen, { ...drafts.get(screen), widgets: structuredClone(stage.widgets) });
      return;
    }
    // Nobody tells this window about its own changes, and other pages and screens show them too.
    const widgets = structuredClone(stage.widgets);
    setView((v) => v && { ...v, layouts: { ...v.layouts, [screen]: { own: !!v.layouts[screen]?.own, widgets } } });
    api.saveLayout(screen, widgets).then(
      () => setNote((now) => now && { ...now, saved: true }),
      (e) => setToast({ text: String(e) }),
    );
  }, [screen, settings, isLive]);
  const save = useCallback(
    (group?: string, what: string | null = "changed") => {
      history.record(stage.widgets, group);
      const at = stage.widgets.find((w) => w.id === stage.selected);
      if (at && what) tell(at.id, `${nameOf(at)} ${what}`, false);
      store();
    },
    [store, tell],
  );
  const step = useCallback(
    (direction: "undo" | "redo") => {
      const widgets = history.step(direction);
      if (!widgets) return;
      stage.set(widgets);
      tell("step", direction === "undo" ? "Last widget change undone" : "Widget change redone", false);
      store();
    },
    [store, tell],
  );

  const remove = useCallback(
    (id: string) => {
      const at = stage.widgets.findIndex((w) => w.id === id);
      if (at < 0) return;
      const gone = stage.widgets[at];
      stage.set(stage.widgets.filter((w) => w.id !== id));
      tell(id, `${nameOf(gone)} removed`, false);
      save(undefined, null);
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
      setToast({ text: `${nameOf(gone)} removed`, undo });
    },
    [save, tell],
  );

  const place = settings?.place;
  const add = useCallback(
    (type: string, cfg?: Widget["cfg"], middle?: [number, number]) => {
      const id = addWidget(stage, type, cfg, middle);
      stage.select(id);
      save(undefined, "added");
      if (WIDGETS[type].group === "Weather" && !place) setDialog("settings");
    },
    [save, place],
  );

  useEffect(() => {
    stage.onChange = (_, group) => save(group);
    stage.onSelect = (id) => {
      setSelected(id);
      if (id) setSide("widgets");
    };
    stage.onCommand = (name, id) => name === "remove" && remove(id);
  }, [save, remove]);

  useEffect(() => {
    if (!view) return;
    const { own, widgets: saved } = view.layouts[screen] ?? { own: false, widgets: [] };
    const widgets = structuredClone(drafts.get(screen)?.widgets ?? saved);
    // Already there after a change made here. Then leave it alone, because someone may be dragging it.
    if (JSON.stringify(widgets) !== JSON.stringify(stage.widgets)) stage.set(widgets);
    history.open([view.set, screen, own && view.showing[screen]].join(), widgets);
    // The Home page shows every screen.
    live(view.settings, [...stage.widgets, ...Object.values(view.layouts).flatMap((l) => l.widgets)]);
    redraw();
  }, [view, screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((page !== "editor" && page !== "maker") || document.querySelector("dialog[open]")) return;
      const key = e.key.toLowerCase();
      // Text boxes have their own undo.
      const typing = (e.target as Element).closest("input:not([type=range],[type=checkbox],[type=color]),textarea");
      if (e.ctrlKey && !e.altKey && !typing && (key === "z" || key === "y")) {
        e.preventDefault();
        step(key === "y" || e.shiftKey ? "redo" : "undo");
      } else if (page === "editor" && !stage.handleKey(e) && key === "escape") stage.select(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [step, page]);

  const widget = stage.widgets.find((w) => w.id === selected);
  const changeOwn = useCallback(
    (patch: Widget["cfg"], group?: string) => {
      const on = stage.widgets.find((w) => w.id === stage.selected);
      if (!on) return;
      // A new object, so undo keeps the old one.
      on.cfg = { ...on.cfg, ...patch };
      stage.draw();
      save(group);
    },
    [save],
  );
  // Undoing until the widget is gone, or another set turning on, leaves nothing to make.
  useEffect(() => {
    if (page === "maker" && widget?.type !== "custom") setTrail(["home", "editor"]);
  });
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
    () => asPlaced(view?.screens ?? []).map((s) => [s.index, s.label] as [number, string]),
    [view?.screens],
  );

  const discover = useCallback((search: string) => {
    setWanted(search);
    open("discover");
  }, [open]);
  const edit = (on: number) => {
    edits.current.clear();
    setNote(null);
    glide(() => {
      setScreen(on);
      setTrail(["home", "editor"]);
    });
  };
  /** Keep everything and leave the editor. */
  const finish = async () => {
    for (const on of [...drafts.keys()]) if (!(await setDraft(on))) return;
    const all = [...edits.current.values()];
    const more = all.length > 3 ? ` and ${all.length - 3} more` : "";
    setToast({ text: all.length ? `Saved: ${all.slice(-3).join(", ")}${more}` : "Nothing changed" });
    edits.current.clear();
    open("home");
  };
  const use = useCallback(
    (id: string) => {
      open("editor");
      pick(id);
    },
    [open, pick],
  );
  const setMuted = (on: boolean) => api.mute(on).catch((e) => setToast({ text: String(e) }));
  const problem = wallpaperTool
    ? wallpaperTool.installed
      ? wallpaperTool.error
      : "Wallpaper Engine isn't installed."
    : null;
  const area = view?.screens[screen];
  const tabs = (
    <Chips
      label="Panel"
      options={[
        ["widgets", "Widgets"],
        ["wallpaper", "Wallpaper"],
        ...(tool(SKINS)?.installed ? [["skins", "Rainmeter"] as ["skins", string]] : []),
      ]}
      value={side}
      onPick={setSide}
    />
  );

  return (
    <>
      {page === "home" && (
        <main className="page">
          <header data-tauri-drag-region>
            <img id="logo" src={logo} alt="" data-tauri-drag-region />
            <strong id="brand" data-tauri-drag-region>ThunderSkin</strong>
            <div className="gap" data-tauri-drag-region />
            <button onClick={() => open("library")}>Library</button>
            <button onPointerEnter={() => prepare("", 1)} onClick={() => discover("")}>
              Discover
            </button>
            <button className="plain" data-hint="Save your wallpapers and widgets together, and let them switch by themselves." onClick={() => setDialog("profiles")}>Sets</button>
            <button className="plain" onClick={() => setDialog("help")}>Help</button>
            <button className="plain" onClick={() => setDialog("settings")}>Settings</button>
          </header>
          {view && (
            <Home
              view={view}
              screen={screen}
              onScreen={setScreen}
              onMute={setMuted}
              wallpapers={wallpapers ?? []}
              busy={busy}
              onNext={next}
              onEdit={edit}
              onUse={(on, id) => void useWallpaper(on, id)}
              onAll={() => open("library")}
              onSpread={(to, keep) => void setSpread(to, keep)}
            />
          )}
        </main>
      )}

      {page === "discover" && (
        <main className="page">
          <Discover
            search={wanted}
            mine={wallpapers ?? []}
            onUse={use}
            onBack={back}
            onAdded={refresh}
            onError={(text) => setToast({ text })}
          />
        </main>
      )}

      {page === "library" && (
        <main className="page">
          <Library
            items={wallpapers ?? null}
            problem={problem}
            showing={shown}
            busy={busy}
            target={screens.length > 1 && spread === "each" ? screens.find(([i]) => i === screen)?.[1] : undefined}
            onUse={trail.includes("editor") ? use : (id) => void useWallpaper(screen, id)}
            onBack={back}
            onMore={discover}
          />
        </main>
      )}

      {page === "maker" && widget?.type === "custom" && (
        <Maker
          widget={widget}
          image={now?.preview ?? null}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onStep={step}
          onChange={changeOwn}
          onDone={back}
          onError={(text) => setToast({ text })}
          onSaved={(text) => setToast({ text })}
        />
      )}

      {page === "editor" && (
        <main id="editor">
          <header data-tauri-drag-region>
            {screens.length > 1 && (
              <Chips label="Screen" options={screens} value={screen} onPick={setScreen} />
            )}
            <div className="gap" data-tauri-drag-region />
            <button
              className="step plain"
              aria-label="Undo widget change"
              data-hint="Undo your last widget change (Ctrl+Z)"
              disabled={!history.canUndo}
              onClick={() => step("undo")}
            >
              ↶
            </button>
            <button
              className="step plain"
              aria-label="Redo widget change"
              data-hint="Do it again (Ctrl+Y)"
              disabled={!history.canRedo}
              onClick={() => step("redo")}
            >
              ↷
            </button>
            {settings && <Mute muted={settings.muted} onChange={setMuted} />}
            <Switch
              label="Live editing"
              hint="On: changes show on your desktop right away. Off: they wait until you click Apply or Done."
              checked={isLive}
              onChange={(live) =>
                void api.saveSettings({ live }).catch((e) => setToast({ text: String(e) }))
              }
            />
            <button
              className="outline"
              data-hint="Move and resize the widgets on your desktop itself, at their real size."
              disabled={!!busy}
              onClick={async () => {
                if (await setDraft(screen)) void api.arrange(screen);
              }}
            >
              Arrange on desktop
            </button>
            {draft && (
              <>
                <button className="plain" data-hint="Forget the changes that are not on your desktop yet." onClick={dropDraft}>
                  Discard
                </button>
                <button className="outline" data-hint="Put your changes on the desktop and keep editing." disabled={!!busy} onClick={() => void setDraft(screen)}>
                  Apply
                </button>
              </>
            )}
            <button className="primary" data-hint="Save everything and go back to the Home page." disabled={!!busy} onClick={() => void finish()}>
              Done
            </button>
          </header>

          {area ? (
            <EditorPreview
              screen={area}
              part={spread === "stretch" ? partOf(area, view!.screens) : undefined}
              image={now?.preview ?? null}
              title={now?.title ?? "No wallpaper picked yet"}
              editing={widget && nameOf(widget)}
              note={note && <SavedNote note={note} live={isLive} />}
              video={now?.video ?? null}
              filter={adjusted && !comparing ? filterOf(adjusted) : undefined}
              hint={stage.widgets.length === 0}
            />
          ) : (
            <div id="fit" />
          )}

          <aside key={side === "widgets" && widget ? widget.id : side} aria-label="Widgets">
            {side === "skins" ? (
              <>
                {tabs}
                <Skins
                  tool={tool(SKINS)}
                  items={items[SKINS] ?? null}
                  busy={!!busy}
                  onChange={(ids) => void run("skins", () => api.apply("Skins", { [SKINS]: ids }))}
                />
              </>
            ) : side === "wallpaper" ? (
              <>
                {tabs}
                {adjusted && shown && !draft?.wallpaper ? (
                  <Adjust
                    key={`${screen} ${shown}`}
                    screen={screen}
                    id={shown}
                    settings={adjusted}
                    onChange={(settings, name, what) => {
                      setAdjust({ id: shown, settings });
                      if (name === "reset") edits.current.clear();
                      tell(name, what, false);
                    }}
                    onSaved={() => setNote((now) => now && { ...now, saved: true })}
                    onCompare={setComparing}
                    onError={(text) => setToast({ text })}
                  />
                ) : (
                  <p className="note-line">
                    {draft?.wallpaper
                      ? "Apply this wallpaper first, then you can change its colors and sound."
                      : "Pick a wallpaper to change its colors and sound."}
                  </p>
                )}
              </>
            ) : widget ? (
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
                presets={settings?.presets ?? []}
                onPresets={(presets) => void api.saveSettings({ presets }).catch((e) => setToast({ text: String(e) }))}
                onPreset={(cfg) => {
                  widget.cfg = cfg;
                  stage.draw();
                  save();
                }}
                onError={(text) => setToast({ text })}
                onStyleAll={() => {
                  for (const other of stage.widgets)
                    if (other !== widget) copyLook(other.cfg, widget.cfg);
                  stage.draw();
                  save(undefined, "style used on all widgets");
                }}
                onMake={() => open("maker")}
                onOwnShape={() => {
                  delete widget.cfg.wide;
                  delete widget.cfg.high;
                  stage.draw();
                  save();
                }}
                onOrder={(front) => stage.order(front)}
                onAlign={(x, y) => stage.align(x, y)}
                onBack={() => stage.select(null)}
                onCopy={() => add(widget.type, structuredClone(widget.cfg))}
                onRemove={() => remove(widget.id)}
              />
            ) : (
              <>
                {tabs}
                <Gallery
                  hour12={settings?.hour12 ?? false}
                  widgets={stage.widgets}
                  onMatch={(look) => {
                    stage.widgets.forEach((w) => matchWall(w, look));
                    stage.draw();
                    tell("match", "Widgets match the wallpaper", false);
                    save(undefined, null);
                  }}
                  onPick={(kind, middle) => {
                    add(kind, undefined, middle);
                    if (kind === "custom") open("maker");
                  }}
                />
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
                  <button className="outline" data-hint="Make, rename or delete layouts. Each one has its own widgets." onClick={() => setDialog("sets")}>
                    Edit layouts
                  </button>
                </div>
                <Switch
                  label="Own widgets for this wallpaper"
                  hint="Widgets you change now only show with this wallpaper. Other wallpapers keep the shared ones."
                  checked={own}
                  disabled={!view?.showing[screen] || view.set !== "main" || !!draft}
                  onChange={(on) => void setOwn(on)}
                />
              </>
            )}
          </aside>

          <Recent
            items={wallpapers ?? null}
            problem={problem}
            showing={shown}
            busy={busy}
            onUse={pick}
            onAll={() => open("library")}
            onDiscover={discover}
          />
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
          scenes={settings?.scenes ?? []}
          now={view?.scene ?? null}
          onScenes={(scenes) =>
            void api.saveSettings({ scenes }).catch((e) => setToast({ text: String(e) }))
          }
          onDelete={(name) => void run("profile", () => api.deleteProfile(name), `Deleted ${name}`)}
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
      {page !== "discover" && <Downloads />}
      <Hints />
      <div id="toast" role="status" popover="manual" ref={toastBox}>
        <span>{toast?.text}</span>
        {toast?.undo && <button onClick={toast.undo}>Undo</button>}
      </div>
    </>
  );
}

/** The small text above the preview that says what just changed. */
function SavedNote({ note, live }: { note: Note; live: boolean }) {
  const state = note.saved ? "saved" : live ? "saving…" : "not on your desktop yet";
  return (
    // A new key plays its animation again.
    <span key={note.text} className={note.saved ? "saved" : undefined}>
      {note.text}, {state}
    </span>
  );
}
