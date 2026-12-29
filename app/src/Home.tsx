// The first page: what is on each screen now, and your wallpapers to switch to.
import { useMemo, useState, type KeyboardEvent } from "react";
import { asPlaced, type Item, type Spread, type View } from "./api";
import { SmallPreview } from "./Preview";
import { recentFirst, WallTile } from "./Recent";
import { isVisualizer, KindTabs, partOf, SpreadChoice, type Kind } from "./Spread";
import { Mute } from "./ui";

/** How many wallpapers each part shows. */
const RECENT = 6;
const EARLIER = 18;
const count = (n: number) => (n === 1 ? "1 widget" : `${n || "no"} widgets`);

export function Home(props: {
  view: View;
  /** The one a wallpaper goes on. */
  screen: number;
  onScreen: (screen: number) => void;
  onMute: (on: boolean) => void;
  /** Newest first. */
  wallpapers: Item[];
  busy: string | null;
  onNext: (screen: number) => void;
  onEdit: (screen: number) => void;
  onUse: (screen: number, id: string) => void;
  onAll: () => void;
  onSpread: (to: Spread, screen: number) => void;
}) {
  const { view, wallpapers, busy } = props;
  const { settings, screens } = view;
  const placed = asPlaced(screens);
  const target = props.screen;
  // Which screen a wallpaper goes on only matters when each has its own.
  const choose = screens.length > 1 && view.spread === "each";
  const [kind, setKind] = useState<Kind>("walls");
  const find = (id?: string) => wallpapers.find((w) => w.id === id);
  const own = useMemo(() => wallpapers.filter((w) => !isVisualizer(w)), [wallpapers]);
  const visualizers = useMemo(() => wallpapers.filter(isVisualizer), [wallpapers]);
  const recent = useMemo(() => recentFirst(own), [own, view.showing]);
  const all = kind === "walls" ? recent : visualizers;
  const walls = (from: number, to: number) => (
    <div className="walls">
      {all.slice(from, to).map((item) => (
        <WallTile
          key={item.id}
          item={item}
          showing={item.id === view.showing[target]}
          busy={item.id === busy}
          onUse={(id) => props.onUse(target, id)}
        />
      ))}
    </div>
  );

  return (
    <div id="home">
      <div className="top">
        <SpreadChoice screens={screens.length} value={view.spread} busy={!!busy} onPick={(to) => props.onSpread(to, target)} />
        {screens.length > 1 && <i />}
        <Mute muted={settings.muted} onChange={props.onMute} />
      </div>
      <div id="screens">
        {placed.map((s) => {
          const wallpaper = find(view.showing[s.index]);
          const { widgets } = view.layouts[s.index] ?? { widgets: [] };
          return (
            <section key={s.index} aria-label={s.label}>
              <div
                className="pick"
                {...(choose && {
                  role: "button",
                  tabIndex: 0,
                  "aria-pressed": s.index === target,
                  "aria-label": `Put wallpapers on ${s.label}`,
                  "data-hint": "Click a screen, and the next wallpaper you pick goes there.",
                  onClick: () => props.onScreen(s.index),
                  onKeyDown: (e: KeyboardEvent) => e.key === "Enter" && props.onScreen(s.index),
                })}
              >
                <SmallPreview
                screen={s}
                part={view.spread === "stretch" ? partOf(s, screens) : undefined}
                image={wallpaper?.preview ?? null}
                widgets={settings.visible ? widgets : []}
                />
              </div>
              <div className="under">
                <div>
                  <h2>{wallpaper?.title ?? "No wallpaper picked yet"}</h2>
                  <p>
                    {s.label}, {settings.visible ? count(widgets.length) : "widgets hidden"}
                    {choose && s.index === target && ". Wallpapers you pick go here"}
                  </p>
                </div>
                <button
                  className="outline"
                  data-hint="Switch to the next wallpaper in your library."
                  aria-label={`Next wallpaper on ${s.label}`}
                  disabled={!!busy || wallpapers.length < 2}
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

      {wallpapers.length > 0 && (
        <section aria-label="Your wallpapers">
          <div className="head">
            {visualizers.length ? (
              <KindTabs walls="Recent wallpapers" value={kind} onPick={setKind} />
            ) : (
              <h2>Recent wallpapers</h2>
            )}
            <div className="gap" />
            <button className="outline" onClick={props.onAll}>
              All {own.length} wallpapers
            </button>
          </div>
          {walls(0, RECENT)}
          {kind === "walls" && all.length > RECENT && (
            <>
              <h2>Less recent</h2>
              {walls(RECENT, RECENT + EARLIER)}
            </>
          )}
        </section>
      )}
    </div>
  );
}
