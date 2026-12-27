// The first page: what is on each screen now, and the sets to switch between.
import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { api, type Item, type Profile, type State, type View } from "./api";
import { SmallPreview } from "./Preview";
import { Check } from "./ui";

const WALLPAPERS = "wallpaper-engine";
const count = (n: number) => (n === 1 ? "1 widget" : `${n || "no"} widgets`);

/** Whether everything a set remembers is on now. */
const isOn = (set: Profile, tools: State["tools"]) =>
  Object.entries(set.items).every(([id, items]) => {
    const active = tools.find((t) => t.id === id)?.active ?? [];
    return items.length === active.length && items.every((i) => active.includes(i));
  });

export function Home(props: {
  view: View;
  tools: State | null;
  wallpapers: Item[];
  busy: boolean;
  onNext: (screen: number) => void;
  onEdit: (screen: number) => void;
  onUseSet: (set: Profile) => void;
  onManageSets: () => void;
  onError: (text: string) => void;
}) {
  const { view, tools, wallpapers } = props;
  const { settings, screens } = view;
  const [startup, setStartup] = useState(false);
  useEffect(() => void api.getStartup().then(setStartup), []);
  const save = (patch: Partial<typeof settings>) =>
    void api.saveSettings(patch).catch((e) => props.onError(String(e)));

  const find = (id?: string) => wallpapers.find((w) => w.id === id);
  /** The wallpaper a set has for a screen. "#2" at the end means only that monitor. */
  const wallpaperOf = (set: Profile, screen: number) => {
    const ids = set.items[WALLPAPERS] ?? [];
    const monitor = settings.screenMap[screen] ?? screen;
    return find((ids.find((i) => i.endsWith(`#${monitor}`)) ?? ids.find((i) => !/#\d+$/.test(i)))?.replace(/#\d+$/, ""));
  };

  return (
    <div id="home">
      <div id="screens">
        {screens.map((s) => {
          const wallpaper = find(view.showing[s.index]);
          const { widgets } = view.layouts[s.index] ?? { widgets: [] };
          return (
            <section key={s.index} aria-label={s.label}>
              <SmallPreview
                screen={s}
                image={wallpaper?.preview ?? null}
                widgets={settings.visible ? widgets : []}
              />
              <div className="under">
                <div>
                  <h2>{wallpaper?.title ?? "No wallpaper picked yet"}</h2>
                  <p>
                    {s.label}, {settings.visible ? count(widgets.length) : "widgets hidden"}
                  </p>
                </div>
                <button
                  className="outline"
                  aria-label={`Next wallpaper on ${s.label}`}
                  disabled={props.busy || wallpapers.length < 2}
                  onClick={() => props.onNext(s.index)}
                >
                  Next wallpaper
                </button>
                <button
                  className="primary"
                  aria-label={`Edit ${s.label}`}
                  onClick={() => props.onEdit(s.index)}
                >
                  Edit
                </button>
              </div>
            </section>
          );
        })}
      </div>

      <div id="lower">
        <section aria-label="Your sets">
          <h2>Your sets</h2>
          <div id="sets">
            {tools?.profiles.map((set) => {
              const on = isOn(set, tools.tools);
              return (
                <button
                  key={set.name}
                  className="set"
                  aria-pressed={on}
                  disabled={props.busy}
                  onClick={() => props.onUseSet(set)}
                >
                  <span className="covers">
                    {screens.map((s) => {
                      const preview = wallpaperOf(set, s.index)?.preview;
                      return preview ? (
                        <img key={s.index} alt="" loading="lazy" src={convertFileSrc(preview)} />
                      ) : (
                        <i key={s.index} />
                      );
                    })}
                  </span>
                  <span className="name">
                    <b>{set.name}</b>
                    {on && <small>On now</small>}
                  </span>
                </button>
              );
            })}
            <button className="set new" onClick={props.onManageSets}>
              <span className="covers">
                <i>Save what's on now as a set</i>
              </span>
              <span className="name">
                <b>New set</b>
              </span>
            </button>
          </div>
        </section>
        <div id="switches">
          <Check
            label="Show widgets"
            checked={settings.visible}
            onChange={(visible) => save({ visible })}
          />
          <Check label="Live editing" checked={settings.live} onChange={(live) => save({ live })} />
          <Check
            label="Start with Windows"
            checked={startup}
            onChange={(on) =>
              api.setStartup(on).then(() => setStartup(on), (e) => props.onError(String(e)))
            }
          />
        </div>
      </div>
    </div>
  );
}
