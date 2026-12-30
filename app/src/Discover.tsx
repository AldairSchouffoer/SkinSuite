// Finding new wallpapers on the Steam Workshop.
import { useEffect, useRef, useState } from "react";
import { api, type Found, type Item } from "./api";
import { download, Downloads, useDownloads } from "./Downloads";
import { find, prepare } from "./finder";
import { useHideAnime } from "./anime";
import { Switch } from "./ui";

/** "" is the best for what you look for: what is popular now, or the best match. */
const SORTS: [string, string][] = [
  ["month", "Popular this month"],
  ["year", "Popular this year"],
  ["subscribers", "Most used ever"],
  ["new", "Newest"],
  ["updated", "Recently updated"],
];

/** 1234567 as "1.2M". */
const short = (n: number) => Intl.NumberFormat("en-US", { notation: "compact" }).format(n);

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
  const [sort, setSort] = useState("");
  const [hideAnime, setHideAnime] = useHideAnime();
  const [found, setFound] = useState<Found[]>([]);
  const [page, setPage] = useState(0);
  const [state, setState] = useState<"busy" | "more" | "end" | "failed">("busy");
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Found | null>(null);
  // Only the last search may show its results.
  const turn = useRef(0);

  const load = async (words: string, next: number) => {
    const mine = ++turn.current;
    setState("busy");
    try {
      const items = await find(words, next, sort, hideAnime);
      if (mine !== turn.current) return;
      setFound((old) => {
        const before = next === 1 ? [] : old;
        return [...before, ...items.filter((i) => !before.some((b) => b.id === i.id))];
      });
      if (next === 1) setPicked(items[0] ?? null);
      setPage(next);
      setState(items.length ? "more" : "end");
      if (items.length) prepare(words, next + 1, sort, hideAnime);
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
  }, [search, sort, hideAnime]);

  // More comes by itself a little before you reach the end.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state !== "more") return;
    const near = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && void load(search, page + 1),
      { root: end.current!.closest(".page"), rootMargin: "300px" },
    );
    near.observe(end.current!);
    return () => near.disconnect();
  }, [state, search, sort, hideAnime, page]);

  const go = (words: string) => {
    setText(words);
    if (sort === "week" && !words.trim()) setSort("");
    if (words.trim() === search) void load(search, 1);
    else setSearch(words.trim());
  };
  const downloads = useDownloads();
  const getting = picked ? downloads[picked.id] : undefined;
  const have = picked && props.mine.some((i) => i.id === picked.id);

  return (
    <div id="discover">
      <header data-tauri-drag-region>
        <button onClick={props.onBack}>Back</button>
        <h1 data-tauri-drag-region>Discover</h1>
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
      <div className="sort">
      <label className="sort">
        Sort by
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="">{search ? "Best match" : "Popular this week"}</option>
          {search && <option value="week">Popular this week</option>}
          {SORTS.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <Switch label="Hide anime" checked={hideAnime} onChange={setHideAnime} />
      </div>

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
                <img alt="" loading="lazy" decoding="async" src={sized(item.preview, i % 10 ? 400 : 640)} />
                <span>{item.title}{item.subscribers > 0 && <small> · {short(item.subscribers)}</small>}</span>
              </button>
            ))}
          </div>
          <div className="after" role="status" ref={end}>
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
            {picked.subscribers > 0 && <p className="note-line">{picked.subscribers.toLocaleString("en-US")} people have it</p>}
            {picked.tags.length > 0 && <p className="note-line">{picked.tags.join(", ")}</p>}
            {picked.about && <p>{picked.about}</p>}
            {have ? (
              <button className="primary" onClick={() => props.onUse(picked.id)}>
                Use this wallpaper
              </button>
            ) : (
              <button
                className="primary"
                disabled={getting && !getting.error}
                onClick={() => void download(picked, props.onAdded)}
              >
                {getting ? (getting.error ? "Try again" : "Downloading…") : "Add to my wallpapers"}
              </button>
            )}
            {getting?.error && (
              <>
                <p role="alert">{getting.error}</p>
                <button
                  className="outline"
                  onClick={() => api.openInSteam(picked.id).catch((e) => props.onError(String(e)))}
                >
                  Open it in Steam instead
                </button>
              </>
            )}
            <Downloads />
          </aside>
        )}
      </div>
    </div>
  );
}
