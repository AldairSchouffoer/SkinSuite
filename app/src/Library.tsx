import { convertFileSrc } from "@tauri-apps/api/core";
import { memo, useMemo, useState } from "react";
import { api, type Item } from "./api";
import { Chips } from "./ui";

export const TYPE_NAMES: Record<string, string> = {
  scene: "Scene",
  web: "Web",
  video: "Video",
};
export const typeOf = (item: Item) => (item.kind in TYPE_NAMES ? item.kind : "other");
export const typeName = (item: Item) => TYPE_NAMES[item.kind] ?? "Other";

export const Library = memo(function Library(props: {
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
    return [["all", `All ${items.length}`], ...named.filter(([t]) => found.has(t))] as [string, string][];
  }, [props.items]);

  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return items
      .filter((i) => type === "all" || typeOf(i) === type)
      .filter((i) => {
        const text = `${i.title} ${i.tags.join(" ")}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
      .sort((a, b) => (b.added ?? 0) - (a.added ?? 0));
  }, [props.items, search, type]);

  const empty =
    props.problem ??
    (!props.items
      ? "Looking for wallpapers…"
      : items.length
        ? "No wallpapers match. Try another word or type."
        : 'No wallpapers downloaded yet. Use "Get more" to open the Workshop.');

  return (
    <section id="library" aria-label="Wallpapers">
      <header>
        <h1>Wallpapers</h1>
        <button className="link" onClick={() => void api.openWorkshop()}>
          Get more
        </button>
      </header>
      <input
        id="search"
        type="search"
        placeholder="Search your wallpapers"
        aria-label="Search your wallpapers"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <Chips label="Type" options={types} value={type} onPick={setType} />
      <div id="grid">
        {shown.length === 0 && <p className="none">{empty}</p>}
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
      </div>
    </section>
  );
});
