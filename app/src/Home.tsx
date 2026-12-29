// The first page: what is on each screen now, and your wallpapers to switch to.
import { useMemo, useState } from "react";
import { asPlaced, type Item, type View } from "./api";
import { SmallPreview } from "./Preview";
import { recentFirst, WallTile } from "./Recent";
import { Chips } from "./ui";

/** How many wallpapers each part shows. */
const RECENT = 6;
const EARLIER = 18;
const count = (n: number) => (n === 1 ? "1 widget" : `${n || "no"} widgets`);

export function Home(props: {
  view: View;
  /** Newest first. */
  wallpapers: Item[];
  busy: string | null;
  onNext: (screen: number) => void;
  onEdit: (screen: number) => void;
  onUse: (screen: number, id: string) => void;
  onAll: () => void;
}) {
  const { view, wallpapers, busy } = props;
  const { settings, screens } = view;
  const [picked, setPicked] = useState(0);
  const placed = asPlaced(screens);
  const target = screens[picked] ? picked : 0;
  const find = (id?: string) => wallpapers.find((w) => w.id === id);
  const all = useMemo(() => recentFirst(wallpapers), [wallpapers, view.showing]);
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
      <div id="screens">
        {placed.map((s) => {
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

      {all.length > 0 && (
        <section aria-label="Your wallpapers">
          <div className="head">
            <h2>Recent wallpapers</h2>
            {screens.length > 1 && (
              <Chips
                label="Put wallpapers on"
                options={placed.map((s) => [s.index, `On ${s.label}`] as [number, string])}
                value={target}
                onPick={setPicked}
              />
            )}
            <div className="gap" />
            <button className="outline" onClick={props.onAll}>
              All {wallpapers.length} wallpapers
            </button>
          </div>
          {walls(0, RECENT)}
          {all.length > RECENT && (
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
