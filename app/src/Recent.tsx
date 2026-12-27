// The row under the preview: wallpapers used last, or the ones that match a search.
import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { api, type Found, type Item } from "./api";
import { matching } from "./Library";
import { sized } from "./Discover";

const KEY = "recent";
const LENGTH = 16;
const load = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};

/** Remember that these are on a screen now. */
export function remember(ids: string[]) {
  const recent = [...new Set([...ids, ...load()])].slice(0, LENGTH);
  localStorage.setItem(KEY, JSON.stringify(recent));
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
  const items = props.items ?? [];
  const search = text.trim();

  // Also look on the Workshop, once typing stops.
  useEffect(() => {
    setFound([]);
    if (search.length < 3) return;
    let current = true;
    const timer = setTimeout(() => {
      api.searchWorkshop(search, 1).then((all) => current && setFound(all), () => {});
    }, 700);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search]);

  const used = recent.flatMap((id) => items.find((i) => i.id === id) ?? []);
  const shown = search
    ? matching(items, search).slice(0, LENGTH)
    : [...new Set([...used, ...items])].slice(0, LENGTH);
  const fresh = found.filter((f) => !items.some((i) => i.id === f.id)).slice(0, 12);

  return (
    <section id="row" aria-label="Wallpapers">
      <div className="head">
        <h2>{search ? `Wallpapers for “${search}”` : "Recent wallpapers"}</h2>
        <div className="gap" />
        <input
          type="search"
          aria-label="Search wallpapers"
          placeholder="Search yours and new ones"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="outline" onClick={props.onAll}>
          All {items.length || ""} wallpapers
        </button>
      </div>
      <div className="strip">
        {shown.map((item) => (
          <button
            key={item.id}
            className={`wall${item.id === props.busy ? " busy" : ""}`}
            title={item.title}
            aria-pressed={item.id === props.showing}
            onClick={() => props.onUse(item.id)}
          >
            {item.preview ? (
              <img className="thumb" loading="lazy" alt="" src={convertFileSrc(item.preview)} />
            ) : (
              <div className="thumb" />
            )}
            <span>{item.title}</span>
          </button>
        ))}
        {fresh.map((item) => (
          <button
            key={item.id}
            className="wall new"
            title={`${item.title}, new on Discover`}
            onClick={() => props.onDiscover(search)}
          >
            <img className="thumb" loading="lazy" alt="" src={sized(item.preview, 400)} />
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
