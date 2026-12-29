// The page with all your wallpapers.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Item, Spread } from "./api";
import { WallTile } from "./Recent";
import { isVisualizer, SpreadChoice } from "./Spread";
import { Chips } from "./ui";

const TYPE_NAMES: Record<string, string> = {
  scene: "Scene",
  web: "Web",
  video: "Video",
};
const typeOf = (item: Item) =>
  isVisualizer(item) ? "visualizer" : (item.kind in TYPE_NAMES ? item.kind : "other");

/** Newest first, the order here and of "Next wallpaper". */
export const inOrder = (items: Item[]) =>
  [...items].sort((a, b) => (b.added ?? 0) - (a.added ?? 0));

export function matching(items: Item[], search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    const text = `${i.title} ${i.tags.join(" ")}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export const Library = memo(function Library(props: {
  /** In order. Null while they are being looked up. */
  items: Item[] | null;
  problem: string | null;
  showing?: string;
  busy: string | null;
  screens: [number, string][];
  /** The one a wallpaper goes on. */
  screen: number;
  onScreen: (screen: number) => void;
  spread: Spread;
  onSpread: (to: Spread) => void;
  onUse: (id: string) => void;
  onBack: () => void;
  /** Look for new wallpapers. */
  onMore: (search: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const items = props.items ?? [];

  const types = useMemo(() => {
    const found = new Set(items.map(typeOf));
    const named = [...Object.entries(TYPE_NAMES), ["other", "Other"] as [string, string], ["visualizer", "Visualizers"] as [string, string]];
    return [["all", "All"], ...named.filter(([t]) => found.has(t))] as [string, string][];
  }, [props.items]);

  const shown = useMemo(() => {
    return matching(items, search).filter((i) =>
      // Visualizers have their own tab, but a search finds everything.
      type === "all" ? !!search.trim() || !isVisualizer(i) : typeOf(i) === type,
    );
  }, [props.items, search, type]);

  // Bring the wallpaper that is on now into view, once.
  const grid = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  useEffect(() => {
    const on = grid.current!.querySelector("[aria-pressed=true]");
    if (placed.current || !on) return;
    placed.current = true;
    on.scrollIntoView({ block: "center" });
  }, [shown, props.showing]);

  const empty =
    props.problem ??
    (!props.items
      ? "Looking for wallpapers…"
      : items.length
        ? "None of your wallpapers match."
        : 'No wallpapers downloaded yet. Click "Find new ones" to get some.');

  return (
    <section id="library" aria-label="Wallpapers">
      <header>
        <button onClick={props.onBack}>Back</button>
        <h1>Library</h1>
        <input
          type="search"
          autoFocus
          placeholder={`Search ${items.filter((i) => !isVisualizer(i)).length} wallpapers`}
          aria-label="Search wallpapers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="outline more" onClick={() => props.onMore(search.trim())}>
          {search.trim() ? `Find new “${search.trim()}” ones` : "Find new ones"}
        </button>
      </header>
      <div className="filters">
        <Chips label="Type" options={types} value={type} onPick={setType} />
        <div className="gap" />
        <SpreadChoice screens={props.screens.length} value={props.spread} busy={!!props.busy} onPick={props.onSpread} />
        {props.screens.length > 1 && props.spread === "each" && (
          <Chips
            label="Put wallpapers on"
            options={props.screens.map(([i, label]) => [i, `On ${label}`] as [number, string])}
            value={props.screen}
            onPick={props.onScreen}
          />
        )}
      </div>
      <div className="walls" ref={grid}>
        {shown.length === 0 && <p className="note-line">{empty}</p>}
        {/* Pictures load once they come into view, so hundreds stay fast. */}
        {shown.map((item) => (
          <WallTile
            key={item.id}
            item={item}
            showing={item.id === props.showing}
            busy={item.id === props.busy}
            onUse={props.onUse}
          />
        ))}
      </div>
    </section>
  );
});
