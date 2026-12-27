// The row under the preview: your wallpapers.
import { convertFileSrc } from "@tauri-apps/api/core";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { api, type Item } from "./api";
import { Chips } from "./ui";

const TYPE_NAMES: Record<string, string> = {
  scene: "Scene",
  web: "Web",
  video: "Video",
};
const typeOf = (item: Item) => (item.kind in TYPE_NAMES ? item.kind : "other");
const typeName = (item: Item) => TYPE_NAMES[item.kind] ?? "Other";

/** Newest first, the order of the row and of "Next wallpaper". */
export const inOrder = (items: Item[]) =>
  [...items].sort((a, b) => (b.added ?? 0) - (a.added ?? 0));

/** Tile and gap, in px. The same width is in styles.css. */
const STEP = 232;

export const Wallpapers = memo(function Wallpapers(props: {
  /** In order. Null while they are being looked up. */
  items: Item[] | null;
  problem: string | null;
  showing?: string;
  busy: string | null;
  onUse: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const items = props.items ?? [];

  const types = useMemo(() => {
    const found = new Set(items.map(typeOf));
    const named = [...Object.entries(TYPE_NAMES), ["other", "Other"] as [string, string]];
    return [["all", "All"], ...named.filter(([t]) => found.has(t))] as [string, string][];
  }, [props.items]);

  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return items
      .filter((i) => type === "all" || typeOf(i) === type)
      .filter((i) => {
        const text = `${i.title} ${i.tags.join(" ")}`.toLowerCase();
        return words.every((w) => text.includes(w));
      });
  }, [props.items, search, type]);

  // Only the tiles in sight are drawn, so hundreds of wallpapers stay fast.
  const row = useRef<HTMLDivElement>(null);
  const [[from, to], setRange] = useState([0, 12]);
  const look = () => {
    const { scrollLeft, clientWidth } = row.current!;
    const first = Math.max(0, Math.floor(scrollLeft / STEP) - 2);
    const last = Math.ceil((scrollLeft + clientWidth) / STEP) + 2;
    if (first !== from || last !== to) setRange([first, last]);
  };
  useEffect(() => {
    row.current!.scrollLeft = 0;
    look();
  }, [search, type]);
  useEffect(() => {
    const box = row.current!;
    // An ordinary mouse wheel moves the row sideways.
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      box.scrollLeft += e.deltaY;
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, []);
  // Start at the wallpaper that is on now.
  const placed = useRef(false);
  useEffect(() => {
    const at = shown.findIndex((i) => i.id === props.showing);
    if (placed.current || at < 0) return;
    placed.current = true;
    row.current!.scrollLeft = (at - 2) * STEP;
  }, [shown, props.showing]);
  useEffect(() => {
    const observer = new ResizeObserver(look);
    observer.observe(row.current!);
    return () => observer.disconnect();
  });

  const empty =
    props.problem ??
    (!props.items
      ? "Looking for wallpapers…"
      : items.length
        ? "No wallpapers match. Try another word or type."
        : 'No wallpapers downloaded yet. Use "Get more" to open the Workshop.');

  return (
    <>
      <div className="tools">
        <button className="link" onClick={() => void api.openWorkshop()}>
          Get more
        </button>
        <Chips label="Type" options={types} value={type} onPick={setType} />
        <input
          id="search"
          type="search"
          placeholder="Search wallpapers"
          aria-label="Search wallpapers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="strip" ref={row} onScroll={look}>
        {shown.length === 0 && <p className="note-line">{empty}</p>}
        <div style={{ width: shown.length * STEP }}>
          {shown.slice(from, to).map((item, i) => (
            <button
              key={item.id}
              className={`wall${item.id === props.busy ? " busy" : ""}`}
              style={{ left: (from + i) * STEP }}
              title={item.title}
              aria-pressed={item.id === props.showing}
              onClick={() => props.onUse(item.id)}
            >
              {item.preview ? (
                <img className="thumb" alt="" src={convertFileSrc(item.preview)} />
              ) : (
                <div className="thumb" />
              )}
              <span className="name">
                <b>{item.title}</b>
                <small>{typeName(item)}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
});
