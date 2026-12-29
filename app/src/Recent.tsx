// The row under the preview: wallpapers used last, or the ones that match a search.
import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import type { Found, Item } from "./api";
import { find } from "./finder";
import { matching } from "./Library";
import { sized } from "./Discover";
import { isVisualizer, KindTabs, type Kind } from "./Spread";

const KEY = "recent";
const HIDDEN = "recent-hidden";
const LENGTH = 16;
const KEPT = 40;
const load = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};

/** Remember that these are on a screen now. */
export function remember(ids: string[]) {
  const recent = [...new Set([...ids, ...load()])].slice(0, KEPT);
  localStorage.setItem(KEY, JSON.stringify(recent));
}

/** The wallpapers used last, then the others in the order they came. */
export function recentFirst(items: Item[], recent = load()) {
  const used = recent.flatMap((id) => items.find((i) => i.id === id) ?? []);
  return [...new Set([...used, ...items])];
}

/** A wallpaper to pick, with its name. */
export function WallTile(props: {
  item: Item;
  showing: boolean;
  busy: boolean;
  onUse: (id: string) => void;
}) {
  const { item } = props;
  return (
    <button
      className={`wall${props.busy ? " busy" : ""}`}
      title={item.title}
      aria-pressed={props.showing}
      onClick={() => props.onUse(item.id)}
    >
      <div className="thumb">
        {item.preview && <img loading="lazy" alt="" src={convertFileSrc(item.preview)} />}
      </div>
      <span>{item.title}</span>
    </button>
  );
}

export function Recent(props: {
  /** Newest first. Null while they are being looked up. */
  items: Item[] | null;
  problem: string | null;
  showing?: string;
  busy: string | null;
  onUse: (id: string) => void;
  onAll: () => void;
  onDiscover: (search: string) => void;
}) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  // The order stays while you pick, so tiles don't jump away.
  const [recent] = useState(load);
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDDEN) === "yes");
  const hide = (on: boolean) => {
    localStorage.setItem(HIDDEN, on ? "yes" : "no");
    setHidden(on);
  };
  const items = props.items ?? [];
  const own = items.filter((i) => !isVisualizer(i));
  const visualizers = items.filter(isVisualizer);
  const [kind, setKind] = useState<Kind>(() =>
    visualizers.some((i) => i.id === props.showing) ? "visualizers" : "walls",
  );
  const search = text.trim();

  // Also look on the Workshop, once typing stops.
  useEffect(() => {
    setFound([]);
    if (search.length < 3) return;
    let current = true;
    const timer = setTimeout(() => {
      find(search, 1).then((all) => current && setFound(all), () => {});
    }, 700);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search]);

  const shown = search
    ? matching(items, search).slice(0, LENGTH)
    : kind === "visualizers"
      ? visualizers
      : recentFirst(own, recent).slice(0, LENGTH);
  const fresh = found.filter((f) => !items.some((i) => i.id === f.id)).slice(0, 12);

  if (hidden)
    return (
      <section id="row" aria-label="Wallpapers">
        <button className="plain" aria-expanded={false} onClick={() => hide(false)}>
          Show recent wallpapers
        </button>
      </section>
    );
  return (
    <section id="row" aria-label="Wallpapers">
      <div className="head">
        {search || !visualizers.length ? (
          <h2>{search ? `Wallpapers for “${search}”` : "Recent wallpapers"}</h2>
        ) : (
          <KindTabs walls="Recent wallpapers" value={kind} onPick={setKind} />
        )}
        <div className="gap" />
        <input
          type="search"
          aria-label="Search wallpapers"
          placeholder="Search yours and new ones"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="outline" onClick={props.onAll}>
          All {own.length || ""} wallpapers
        </button>
        <button className="plain" aria-expanded data-hint="Hide this row for a larger preview." onClick={() => hide(true)}>
          Hide
        </button>
      </div>
      <div className="strip">
        {shown.map((item) => (
          <WallTile
            key={item.id}
            item={item}
            showing={item.id === props.showing}
            busy={item.id === props.busy}
            onUse={props.onUse}
          />
        ))}
        {fresh.map((item) => (
          <button
            key={item.id}
            className="wall new"
            title={`${item.title}, new on Discover`}
            onClick={() => props.onDiscover(search)}
          >
            <div className="thumb">
              <img loading="lazy" alt="" src={sized(item.preview, 400)} />
            </div>
            <span>{item.title}</span>
          </button>
        ))}
        {!shown.length && !fresh.length && (
          <p className="note-line">
            {props.problem ?? (props.items ? "Nothing found yet." : "Looking for wallpapers…")}
          </p>
        )}
      </div>
    </section>
  );
}
