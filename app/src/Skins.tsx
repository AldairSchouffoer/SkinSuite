import { useState } from "react";
import type { Item, Tool } from "./api";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Rainmeter skins. Ticking one shows it right away. */
export function Skins(props: {
  tool?: Tool;
  items: Item[] | null;
  busy: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const active = props.tool?.active ?? [];
  const items = props.items ?? [];
  const isOn = (item: Item) => active.some((id) => same(id, item.id));
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items
    .filter((i) => words.every((w) => i.id.toLowerCase().includes(w)))
    .sort((a, b) => Number(isOn(b)) - Number(isOn(a)));

  const toggle = (item: Item) => {
    if (isOn(item)) return props.onChange(active.filter((id) => !same(id, item.id)));
    // Rainmeter shows one version per skin folder, so replace a sibling.
    const siblings = items.filter((i) => i.kind === item.kind);
    props.onChange([...active.filter((id) => !siblings.some((s) => same(s.id, id))), item.id]);
  };

  const problem = props.tool?.installed ? props.tool.error : "Rainmeter isn't installed.";
  return (
    <>
      <h2>Rainmeter skins</h2>
      {problem ? (
        <p className="note-line">{problem}</p>
      ) : (
        <>
          <input
            type="search"
            placeholder="Search your skins"
            aria-label="Search your skins"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <ul className="skins">
            {shown.map((item) => (
              <li key={item.id}>
                <label title={item.id}>
                  <input
                    type="checkbox"
                    checked={isOn(item)}
                    disabled={props.busy}
                    onChange={() => toggle(item)}
                  />
                  <span>
                    <b>{item.title}</b>
                    <small>{item.kind}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {props.items && shown.length === 0 && <p className="note-line">No skins found.</p>}
        </>
      )}
    </>
  );
}
