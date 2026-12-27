// Finding new wallpapers on the Steam Workshop.
import { useEffect, useRef, useState } from "react";
import { api, type Found, type Item } from "./api";
import { Chips } from "./ui";

const MOODS: [string, string][] = [
  ["", "Popular now"],
  ["nature", "Nature"],
  ["space", "Space"],
  ["city", "City"],
  ["cozy", "Cozy"],
  ["minimal", "Minimal"],
];

/** Steam makes a smaller copy of a picture when asked. */
export const sized = (url: string, width: number) =>
  url.includes("steamusercontent.com") && !url.includes("?")
    ? `${url}?imw=${width}&ima=fit&impolicy=Letterbox&letterbox=false`
    : url;

export function Discover(props: {
  search: string;
  mine: Item[];
  onUse: (id: string) => void;
  onBack: () => void;
  /** Looks for wallpapers again, after a download. */
  onAdded: () => Promise<void>;
  onError: (text: string) => void;
}) {
  const [text, setText] = useState(props.search);
  const [search, setSearch] = useState(props.search);
  const [found, setFound] = useState<Found[]>([]);
  const [page, setPage] = useState(0);
  const [state, setState] = useState<"busy" | "more" | "end" | "failed">("busy");
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Found | null>(null);
  // Downloads go on while you look around. An id maps to what went wrong, or "" while busy.
  const [getting, setGetting] = useState<Record<string, string>>({});
  // Only the last search may show its results.
  const turn = useRef(0);

  const load = async (words: string, next: number) => {
    const mine = ++turn.current;
    setState("busy");
    try {
      const items = await api.searchWorkshop(words, next);
      if (mine !== turn.current) return;
      setFound((old) => {
        const before = next === 1 ? [] : old;
        return [...before, ...items.filter((i) => !before.some((b) => b.id === i.id))];
      });
      if (next === 1) setPicked(items[0] ?? null);
      setPage(next);
      setState(items.length ? "more" : "end");
    } catch (e) {
      if (mine !== turn.current) return;
      setError(String(e));
      setState("failed");
    }
  };
  useEffect(() => {
    setFound([]);
    setPicked(null);
    void load(search, 1);
  }, [search]);

  const go = (words: string) => {
    setText(words);
    if (words.trim() === search) void load(search, 1);
    else setSearch(words.trim());
  };
  const get = async (id: string) => {
    setGetting((all) => ({ ...all, [id]: "" }));
    try {
      await api.downloadWallpaper(id);
      await props.onAdded();
      setGetting(({ [id]: _, ...rest }) => rest);
    } catch (e) {
      setGetting((all) => ({ ...all, [id]: String(e) }));
    }
  };
  const problem = picked ? getting[picked.id] : undefined;
  const have = picked && props.mine.some((i) => i.id === picked.id);

  return (
    <div id="discover">
      <header>
        <button onClick={props.onBack}>Back</button>
        <h1>Discover</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(text);
          }}
        >
          <input
            type="search"
            aria-label="Search for new wallpapers"
            placeholder="Search for new wallpapers"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="primary">Search</button>
        </form>
        <div className="kinds" role="group" aria-label="What to look for">
          <button aria-pressed="true">Wallpapers</button>
          <button disabled>Widgets, later</button>
        </div>
      </header>
      <Chips label="Mood" options={MOODS} value={search} onPick={go} />

      <div className="results">
        <div>
          <div className="mosaic">
            {found.map((item, i) => (
              <button
                key={item.id}
                className={i % 10 === 0 ? "large" : undefined}
                title={item.title}
                aria-pressed={item.id === picked?.id}
                onClick={() => setPicked(item)}
              >
                <img alt="" loading="lazy" src={sized(item.preview, 640)} />
                <span>{item.title}</span>
              </button>
            ))}
          </div>
          <div className="after" role="status">
            {state === "busy" && "Searching the Workshop…"}
            {state === "more" && (
              <button className="outline" onClick={() => void load(search, page + 1)}>
                Show more
              </button>
            )}
            {state === "end" && (found.length ? "That's all of them." : "Nothing found. Try another word.")}
            {state === "failed" && (
              <span>
                {error}{" "}
                <button className="outline" onClick={() => void load(search, page + 1)}>
                  Try again
                </button>
              </span>
            )}
          </div>
        </div>

        {picked && (
          <aside className="found" aria-label="Selected wallpaper">
            <img alt="" src={sized(picked.preview, 640)} />
            <h2>{picked.title}</h2>
            {picked.tags.length > 0 && <p className="note-line">{picked.tags.join(", ")}</p>}
            {picked.about && <p>{picked.about}</p>}
            {have ? (
              <button className="primary" onClick={() => props.onUse(picked.id)}>
                Use this wallpaper
              </button>
            ) : (
              <button
                className="primary"
                disabled={problem === ""}
                onClick={() => void get(picked.id)}
              >
                {problem === "" ? "Downloading…" : problem ? "Try again" : "Add to my wallpapers"}
              </button>
            )}
            {problem && (
              <>
                <p role="alert">{problem}</p>
                <button
                  className="outline"
                  onClick={() => api.openInSteam(picked.id).catch((e) => props.onError(String(e)))}
                >
                  Open it in Steam instead
                </button>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
