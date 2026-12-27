import { convertFileSrc } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Item, type Outcome, type Profile, type Selection, type State } from "./api";

const WALLPAPERS = "wallpaper-engine";
const SKINS = "rainmeter";

type Notice = { text: string; bad: boolean };

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.some((y) => x.toLowerCase() === y.toLowerCase()));

const matches = (item: Item, search: string) =>
  `${item.title} ${item.kind}`.toLowerCase().includes(search.trim().toLowerCase());

export default function App() {
  const [state, setState] = useState<State | null>(null);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [picked, setPicked] = useState<Selection>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const refresh = useCallback(async () => {
    const next = await api.state();
    setState(next);
    setPicked(Object.fromEntries(next.tools.map((t) => [t.id, t.active])));
    return next;
  }, []);

  useEffect(() => {
    (async () => {
      const { tools } = await refresh();
      for (const tool of tools.filter((t) => t.installed)) {
        try {
          const list = await api.list(tool.id);
          setItems((all) => ({ ...all, [tool.id]: list }));
        } catch (e) {
          setNotice({ text: `${tool.name}: ${e}`, bad: true });
        }
      }
    })().catch((e) => setNotice({ text: String(e), bad: true }));
  }, [refresh]);

  const run = async (done: string, work: () => Promise<Outcome[] | void>) => {
    setBusy(true);
    setNotice(null);
    try {
      const failed = ((await work()) ?? []).filter((o) => o.error);
      const { tools } = await refresh();
      const nameOf = (id: string) => tools.find((t) => t.id === id)?.name ?? id;
      setNotice(
        failed.length
          ? { text: failed.map((o) => `${nameOf(o.tool)}: ${o.error}`).join(" "), bad: true }
          : { text: done, bad: false },
      );
      return !failed.length;
    } catch (e) {
      setNotice({ text: String(e), bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changes = useMemo(() => {
    const out: Selection = {};
    for (const tool of state?.tools ?? []) {
      const ids = picked[tool.id] ?? [];
      if (!sameSet(ids, tool.active)) out[tool.id] = ids;
    }
    return out;
  }, [state, picked]);

  if (!state) {
    return <p className="p-6 text-dim">{notice?.text ?? "Reading your setup…"}</p>;
  }

  const tool = (id: string) => state.tools.find((t) => t.id === id);
  const applyProfile = (p: Profile) =>
    run(`Applied ${p.name}.`, () => api.apply(p.name, p.items));
  const saveable = Object.fromEntries(
    Object.entries(picked).filter(([id, ids]) => ids.length > 0 || tool(id)?.multiple),
  );

  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto]">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
        <h1 className="mr-3 text-base font-semibold">Widgetengine</h1>
        {state.profiles.map((p) => (
          <Button key={p.name} disabled={busy} onClick={() => applyProfile(p)}>
            {p.name}
          </Button>
        ))}
        {state.profiles.length === 0 && (
          <span className="text-dim">Pick a wallpaper and skins, then save them as a profile.</span>
        )}
        <div className="ml-auto flex gap-2">
          <Button
            disabled={busy || !state.undo}
            onClick={() => run("Undone.", api.undo)}
            title={state.undo ? `Undo: ${state.undo}` : undefined}
          >
            Undo
          </Button>
          <Button
            disabled={busy || !state.undo}
            onClick={() => run("Your original setup is back.", api.restoreOriginal)}
          >
            Restore original
          </Button>
        </div>
      </header>

      <main className="grid min-h-0 grid-cols-[1fr_320px]">
        <Wallpapers
          problem={problem(tool(WALLPAPERS))}
          items={items[WALLPAPERS]}
          picked={picked[WALLPAPERS]?.[0]}
          onPick={(id) => setPicked((p) => ({ ...p, [WALLPAPERS]: [id] }))}
        />
        <Skins
          problem={problem(tool(SKINS))}
          items={items[SKINS]}
          picked={picked[SKINS] ?? []}
          onChange={(ids) => setPicked((p) => ({ ...p, [SKINS]: ids }))}
        />
      </main>

      <footer className="flex items-center gap-3 border-t border-line bg-panel px-5 py-3">
        <p role="status" className={`min-w-0 flex-1 ${notice?.bad ? "text-bad" : "text-dim"}`}>
          {busy ? "Working…" : (notice?.text ?? state.warnings[0] ?? "")}
        </p>
        <SaveProfile
          disabled={busy || Object.keys(saveable).length === 0}
          onSave={(name) =>
            // Keep unapplied picks: saving must not reset the screen.
            run(`Saved ${name}.`, async () => {
              await api.saveProfile({ name, items: saveable });
            }).then((ok) => {
              setPicked(picked);
              return ok;
            })
          }
        />
        <Button
          primary
          disabled={busy || Object.keys(changes).length === 0}
          onClick={() => run("Applied.", () => api.apply("Manual change", changes))}
        >
          Apply
        </Button>
      </footer>
    </div>
  );
}

function problem(tool?: State["tools"][number]) {
  if (!tool) return "Not available on this system.";
  if (!tool.installed) return `${tool.name} isn't installed.`;
  return tool.error;
}

function Wallpapers(props: {
  problem: string | null;
  items?: Item[];
  picked?: string;
  onPick: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const shown = (props.items ?? []).filter((i) => matches(i, search));
  return (
    <section className="flex min-h-0 flex-col" aria-label="Wallpapers">
      <PanelHead title="Wallpapers" search={search} onSearch={setSearch} />
      {props.problem && <p className="px-5 pb-3 text-bad">{props.problem}</p>}
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 overflow-y-auto px-5 pt-1 pb-5">
        {shown.map((item) => {
          const on = item.id === props.picked;
          return (
            <button
              key={item.id}
              aria-pressed={on}
              onClick={() => props.onPick(item.id)}
              className={`cursor-pointer overflow-hidden rounded-md border bg-panel text-left ${
                on ? "border-accent ring-2 ring-accent" : "border-line hover:border-dim"
              }`}
            >
              {item.preview ? (
                <img
                  src={convertFileSrc(item.preview)}
                  alt=""
                  loading="lazy"
                  className="aspect-video w-full object-cover"
                />
              ) : (
                <div className="aspect-video w-full bg-line" />
              )}
              <span className="block truncate px-2 py-1.5" title={item.title}>
                {item.title}
              </span>
            </button>
          );
        })}
        {props.items && shown.length === 0 && <p className="text-dim">No wallpapers found.</p>}
      </div>
    </section>
  );
}

function Skins(props: {
  problem: string | null;
  items?: Item[];
  picked: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const isOn = (id: string) => props.picked.some((p) => p.toLowerCase() === id.toLowerCase());
  const shown = (props.items ?? []).filter((i) => matches(i, search));
  const toggle = (item: Item) => {
    if (isOn(item.id)) {
      props.onChange(props.picked.filter((p) => p.toLowerCase() !== item.id.toLowerCase()));
      return;
    }
    // Rainmeter shows one version per skin folder, so replace a sibling.
    const siblings = (props.items ?? []).filter((i) => i.kind === item.kind).map((i) => i.id);
    props.onChange([...props.picked.filter((p) => !siblings.includes(p)), item.id]);
  };
  return (
    <section className="flex min-h-0 flex-col border-l border-line" aria-label="Rainmeter skins">
      <PanelHead
        title={props.picked.length ? `Skins (${props.picked.length})` : "Skins"}
        search={search}
        onSearch={setSearch}
      />
      {props.problem && <p className="px-5 pb-3 text-bad">{props.problem}</p>}
      <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-5">
        {shown.map((item) => (
          <li key={item.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-panel">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={isOn(item.id)}
                onChange={() => toggle(item)}
              />
              <span className="min-w-0">
                <span className="block truncate">{item.title}</span>
                <span className="block truncate text-xs text-dim" title={item.kind}>
                  {item.kind}
                </span>
              </span>
            </label>
          </li>
        ))}
        {props.items && shown.length === 0 && <li className="px-2 text-dim">No skins found.</li>}
      </ul>
    </section>
  );
}

function PanelHead(props: { title: string; search: string; onSearch: (s: string) => void }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3">
      <h2 className="font-semibold whitespace-nowrap">{props.title}</h2>
      <input
        type="search"
        aria-label={`Search ${props.title.toLowerCase()}`}
        placeholder="Search"
        value={props.search}
        onChange={(e) => props.onSearch(e.target.value)}
        className="ml-auto w-full max-w-52 rounded-md border border-line bg-panel px-2.5 py-1 placeholder:text-dim"
      />
    </div>
  );
}

function SaveProfile(props: { disabled: boolean; onSave: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await props.onSave(name.trim())) setName("");
      }}
    >
      <input
        aria-label="Profile name"
        placeholder="Profile name"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        className="w-40 rounded-md border border-line bg-canvas px-2.5 py-1 placeholder:text-dim"
      />
      <Button type="submit" disabled={props.disabled || !name.trim()}>
        Save profile
      </Button>
    </form>
  );
}

function Button({
  primary,
  ...props
}: { primary?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`cursor-pointer rounded-md border px-3 py-1 whitespace-nowrap disabled:cursor-default disabled:opacity-45 ${
        primary
          ? "border-accent bg-accent font-semibold text-on-accent"
          : "border-line bg-panel enabled:hover:border-dim"
      }`}
    />
  );
}
