// When a set turns on by itself.
import { useEffect, useState } from "react";
import { api, type Game, type When } from "./api";
import { Chips } from "./ui";

const DAYS: [string, string, number[]][] = [
  ["all", "Every day", []],
  ["work", "Monday to Friday", [1, 2, 3, 4, 5]],
  ["rest", "Weekends", [0, 6]],
];
const daysKey = (days: number[]) => DAYS.find(([, , d]) => d.join() === days.join())?.[0] ?? "all";

const toTime = (minutes: number) =>
  [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");
const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** "code.exe" as "code". Kept from the last list, so a game's name shows without asking Steam again. */
const names = new Map<string, string>();
const appName = (app: string) =>
  app === "steam" ? "any Steam game" : names.get(app) ?? (/^\d+$/.test(app) ? "a Steam game" : app.replace(/\.exe$/i, ""));

export function whenText(when: When | null): string {
  if (!when) return "Only when you use it";
  if (when.kind === "app") return `While ${appName(when.app)} is open`;
  const days = DAYS.find(([key]) => key === daysKey(when.days))![1].replace(/^[EW]/, (c) => c.toLowerCase());
  return `${toTime(when.from)} to ${toTime(when.until)}, ${days}`;
}

export function SceneEditor({ when, onChange }: { when: When | null; onChange: (when: When | null) => void }) {
  const [games, setGames] = useState<Game[]>([]);
  const [programs, setPrograms] = useState<string[]>([]);
  useEffect(() => {
    void api.games().then((all) => {
      all.forEach((g) => names.set(g.id, g.name));
      setGames(all);
    }, () => {});
    void api.openPrograms().then(setPrograms, () => {});
  }, []);
  const app = when?.kind === "app" ? when.app : null;
  const others = app && app !== "steam" && !games.some((g) => g.id === app) && !programs.includes(app) ? [app] : [];

  return (
    <>
      <Chips
        label="Turn on"
        options={[["", "By hand"], ["time", "At a time"], ["app", "With an app or game"]]}
        value={when?.kind ?? ""}
        onPick={(kind) =>
          onChange(
            kind === "time"
              ? { kind, from: 19 * 60, until: 7 * 60, days: [] }
              : kind === "app"
                ? { kind, app: "steam" }
                : null,
          )
        }
      />
      {when?.kind === "time" && (
        <div className="times">
          {(["from", "until"] as const).map((key) => (
            <label key={key}>
              {key === "from" ? "From" : "Until"}
              <input
                type="time"
                value={toTime(when[key])}
                onChange={(e) => e.target.value && onChange({ ...when, [key]: toMinutes(e.target.value) })}
              />
            </label>
          ))}
          <label>
            Days
            <select
              value={daysKey(when.days)}
              onChange={(e) => onChange({ ...when, days: DAYS.find(([key]) => key === e.target.value)![2] })}
            >
              {DAYS.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {when?.kind === "app" && (
        <label className="field">
          <span>While this is open</span>
          <select value={when.app} onChange={(e) => onChange({ kind: "app", app: e.target.value })}>
            <option value="steam">Any Steam game</option>
            <optgroup label="Open now">
              {[...others, ...programs].map((name) => (
                <option key={name} value={name}>
                  {appName(name)}
                </option>
              ))}
            </optgroup>
            {games.length > 0 && (
              <optgroup label="Your Steam games">
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <small className="credit">Is your app missing? Open it first, then come back here.</small>
        </label>
      )}
    </>
  );
}
