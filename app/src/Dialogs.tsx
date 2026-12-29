import { useEffect, useState } from "react";
import { api, asPlaced, type Effort, type Place, type Profile, type Scene, type View } from "./api";
import { SceneEditor, whenText } from "./Scenes";
import { Chips, Dialog, Switch } from "./ui";
import { searchPlace } from "./weather";

export function SettingsDialog(props: { view: View; onClose: () => void; onError: (text: string) => void }) {
  const { settings, screens } = props.view;
  const [startup, setStartup] = useState(false);
  const [quiet, setQuiet] = useState<{ memory: number; cpu: number } | null>(null);
  useEffect(() => {
    void api.getStartup().then(setStartup);
    void api.backgroundUse().then(setQuiet);
  }, []);
  return (
    <Dialog title="Settings" onClose={props.onClose}>
      <PlaceField place={settings.place} />
      <div className="field">
        <span>Temperature</span>
        <Chips
          label="Temperature"
          options={[["c", "Celsius"], ["f", "Fahrenheit"]]}
          value={settings.units}
          onPick={(units) => void api.saveSettings({ units })}
        />
      </div>
      <div className="field">
        <span>Time</span>
        <Chips
          label="Time"
          options={[[false, "24 hour"], [true, "12 hour"]]}
          value={settings.hour12}
          onPick={(hour12) => void api.saveSettings({ hour12 })}
        />
      </div>
      <Switch
        label="Start with Windows"
        checked={startup}
        onChange={(on) =>
          api.setStartup(on).then(() => setStartup(on), (e) => props.onError(String(e)))
        }
      />
      <Switch
        label="Show widgets on the desktop"
        checked={settings.visible}
        onChange={(visible) => void api.saveSettings({ visible })}
      />
      {screens.length > 1 && (
        <div className="field">
          <span>Which Wallpaper Engine monitor each screen is</span>
          <div id="map">
            {asPlaced(screens).map((s) => (
              <label key={s.index}>
                {s.label}
                <select
                  value={settings.screenMap[s.index] ?? s.index}
                  onChange={(e) =>
                    void api.saveSettings({
                      screenMap: { ...settings.screenMap, [s.index]: Number(e.target.value) },
                    })
                  }
                >
                  {screens.map((m) => (
                    <option key={m.index} value={m.index}>
                      Monitor {m.index + 1}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}
      <Performance light={!!settings.light} onError={props.onError} />
      <p className="note-line">
        Closing the window keeps your widgets on. To quit, use the icon next to the clock.
        {quiet &&
          ` With the window closed, Widgetengine last used ${Math.round(quiet.memory / 1e6)} MB of memory and ${(quiet.cpu * 100).toFixed(1)}% of the processor.`}
      </p>
    </Dialog>
  );
}

/** For less powerful PCs. */
function Performance(props: { light: boolean; onError: (text: string) => void }) {
  const [now, setNow] = useState<Effort | null>(null);
  const [next, setNext] = useState<Effort | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.effort().then((e) => (setNow(e), setNext(e)), () => {});
  }, []);
  const lighter = (light: boolean) => void api.saveSettings({ light }).catch((e) => props.onError(String(e)));
  const changed = JSON.stringify(now) !== JSON.stringify(next);
  return (
    <section className="performance" aria-label="Performance">
      <div className="head">
        <h3>Performance</h3>
        <button
          className="outline"
          data-hint="Chooses the lightest settings below. You can still change them."
          disabled={busy}
          onClick={() => {
            lighter(true);
            if (next) setNext({ quality: "low", fps: 15, pause: true });
          }}
        >
          Lightest
        </button>
      </div>
      <Switch
        label="Lighter widgets"
        hint="No moving parts or blur in widgets and in this window."
        checked={props.light}
        onChange={lighter}
      />
      {next && (
        <>
          <div className="field">
            <span>Wallpaper quality</span>
            <Chips
              label="Wallpaper quality"
              options={[["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]]}
              value={next.quality}
              onPick={(quality) => setNext({ ...next, quality })}
            />
          </div>
          <div className="field">
            <span>Wallpaper frames per second</span>
            <Chips
              label="Wallpaper frames per second"
              options={[...new Set([15, 30, 60, now!.fps])].sort((a, b) => a - b).map((n) => [n, `${n}`] as [number, string])}
              value={next.fps}
              onPick={(fps) => setNext({ ...next, fps })}
            />
          </div>
          <Switch
            label="Pause wallpapers while I use another app"
            checked={next.pause}
            onChange={(pause) => setNext({ ...next, pause })}
          />
          {changed && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                api
                  .setEffort(next)
                  .then(() => setNow(next), (e) => props.onError(String(e)))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? "Restarting Wallpaper Engine…" : "Apply and restart Wallpaper Engine"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function PlaceField({ place }: { place: Place | null }) {
  const [text, setText] = useState(place?.name ?? "");
  const [found, setFound] = useState<Place[]>([]);
  const [note, setNote] = useState("");
  return (
    <div className="field">
      <label htmlFor="place">City for weather</label>
      <form
        id="place-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setFound([]);
          setNote("Searching…");
          try {
            const places = await searchPlace(text.trim());
            setFound(places);
            setNote(places.length ? "" : "No city found with that name.");
          } catch {
            setNote("The weather service could not be reached. Check your connection and try again.");
          }
        }}
      >
        <input
          id="place"
          type="text"
          placeholder="Type a city"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button>Search</button>
      </form>
      <div id="places" role="status">
        {note}
        {found.map((p) => (
          <button
            key={`${p.lat},${p.lon}`}
            type="button"
            onClick={async () => {
              await api.saveSettings({ place: p });
              setText(p.name);
              setFound([]);
              setNote(`Weather is set to ${p.name}.`);
            }}
          >
            {p.name} <small>{p.region}</small>
          </button>
        ))}
      </div>
      <small className="credit">Weather by Open-Meteo.com</small>
    </div>
  );
}

export function ProfilesDialog(props: {
  profiles: Profile[];
  warnings: string[];
  canRestore: boolean;
  busy: boolean;
  /** When sets turn on by themselves. */
  scenes: Scene[];
  /** The set that is on by itself. */
  now: string | null;
  onScenes: (scenes: Scene[]) => void;
  onDelete: (name: string) => void;
  onApply: (profile: Profile) => void;
  /** `own` gives it a copy of the widgets, so changing them there changes nothing else. */
  onSave: (name: string, own: boolean) => Promise<boolean>;
  onRestore: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [own, setOwn] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { scenes } = props;
  return (
    <Dialog title="Your sets" onClose={props.onClose}>
      <p className="note-line">
        A set remembers the wallpaper on each screen, your widget layout and your Rainmeter skins.
        It can turn on by itself at a time of day, or while an app or game is open. After that,
        what you had before comes back.
      </p>
      {props.profiles.map((p) => {
        const when = scenes.find((s) => s.set === p.name)?.when ?? null;
        return (
          <div className="set" key={p.name}>
            <div className="row">
              <span className="name">
                {p.name}
                <small>
                  {props.now === p.name && "On now. "}
                  {whenText(when)}
                </small>
              </span>
              <button
                className="plain"
                aria-expanded={open === p.name}
                aria-label={`When ${p.name} turns on`}
                onClick={() => setOpen(open === p.name ? null : p.name)}
              >
                Change
              </button>
              <button disabled={props.busy} aria-label={`Use ${p.name}`} onClick={() => props.onApply(p)}>
                Use
              </button>
            </div>
            {open === p.name && (
              <div className="when">
                <SceneEditor
                  when={when}
                  onChange={(next) => {
                    const others = scenes.filter((s) => s.set !== p.name);
                    props.onScenes(next ? [...others, { set: p.name, when: next }] : others);
                  }}
                />
                <button
                  className="danger"
                  onBlur={() => setDeleting(null)}
                  onClick={() => (deleting === p.name ? props.onDelete(p.name) : setDeleting(p.name))}
                >
                  {deleting === p.name ? `Really delete ${p.name}?` : "Delete this set"}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {props.warnings.map((w) => (
        <p className="note-line" key={w}>
          {w}
        </p>
      ))}
      <form
        className="field"
        onSubmit={async (e) => {
          e.preventDefault();
          if (name.trim() && (await props.onSave(name.trim(), own))) setName("");
        }}
      >
        <div className="row">
          <input
            type="text"
            aria-label="Set name"
            placeholder="Name for the current setup"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button disabled={props.busy || !name.trim()}>Save</button>
        </div>
        <Switch label="Give it its own copy of my widgets" checked={own} onChange={setOwn} />
      </form>
      <button disabled={props.busy || !props.canRestore} onClick={props.onRestore}>
        Restore original wallpaper, widget layout and skins
      </button>
    </Dialog>
  );
}

export function SetsDialog(props: {
  view: View;
  onAdd: (name: string, copy: boolean) => Promise<void>;
  onClose: () => void;
  onError: (text: string) => void;
}) {
  const [name, setName] = useState("");
  const [copy, setCopy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const fail = (e: unknown) => props.onError(String(e));
  return (
    <Dialog title="Widget layouts" onClose={props.onClose}>
      <p className="note-line">
        Each layout has its own widgets on every screen. A set remembers which
        layout was on.
      </p>
      {props.view.sets
        .filter((s) => s.id !== "main")
        .map((s) => (
          <div className="row" key={s.id}>
            <input
              type="text"
              aria-label={`Name of ${s.name}`}
              maxLength={60}
              defaultValue={s.name}
              onBlur={(e) => {
                const input = e.target;
                if (input.value.trim() === s.name) return;
                api.renameSet(s.id, input.value).catch((error) => {
                  input.value = s.name;
                  fail(error);
                });
              }}
            />
            <button
              className="danger"
              aria-label={deleting === s.id ? `Delete ${s.name} and its widgets` : `Delete ${s.name}`}
              onBlur={() => setDeleting(null)}
              onClick={() => {
                if (deleting !== s.id) return setDeleting(s.id);
                api.deleteSet(s.id).catch(fail);
              }}
            >
              {deleting === s.id ? "Delete its widgets?" : "Delete"}
            </button>
          </div>
        ))}
      <form
        className="field"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          try {
            await props.onAdd(name, copy);
            setName("");
          } catch (error) {
            fail(error);
          }
        }}
      >
        <div className="row">
          <input
            type="text"
            aria-label="Name of the new layout"
            placeholder="Name for a new layout"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button disabled={!name.trim()}>Add</button>
        </div>
        <Switch label="Start with the widgets I have now" checked={copy} onChange={setCopy} />
      </form>
    </Dialog>
  );
}

const KEYS = [
  ["Arrow keys", "Move a little. Hold Shift to move further"],
  ["Ctrl+Z, Ctrl+Y", "Undo and redo widget changes"],
  ["Delete", "Remove the widget"],
  ["Alt while dragging", "Place freely, without snapping"],
  ["Esc", "Stop editing the widget"],
];

export function HelpDialog(props: { onClose: () => void }) {
  return (
    <Dialog title="Help" onClose={props.onClose}>
      <ol className="help">
        <li>Click Edit under a screen. "Show recent wallpapers" at the bottom opens your wallpapers. Done takes you back.</li>
        <li>Click a widget on the right to add it. Click it again to remove it.</li>
        <li>
          Discover finds new wallpapers. "Add to my wallpapers" downloads one through Steam, which has
          to be running.
        </li>
        <li>Open Wallpaper on the right for its volume, brightness, hue and own settings.</li>
        <li>Drag a widget to move it, and drag its dot to resize it.</li>
        <li>Click a widget to change its style, text and other settings.</li>
        <li>
          "Make your own" opens a page where you build a widget from text, pictures, shapes and live
          values. You can save it as a file for someone else.
        </li>
        <li>
          With Live editing on, changes show on the desktop right away. With it off, they wait for
          "Apply" or "Done".
        </li>
        <li>Use "Arrange on desktop" to place widgets on the desktop itself.</li>
        <li>
          Save what is on now under Sets on the Home page. A set can turn on by itself at a time of
          day, or while an app or game is open.
        </li>
      </ol>
      <dl className="keys">
        {KEYS.map(([keys, what]) => (
          <div key={keys}>
            <dt>{keys}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      <p className="note-line">
        Widgets stay when you close this window. The icon next to the clock opens it again, hides the
        widgets or quits.
      </p>
    </Dialog>
  );
}
