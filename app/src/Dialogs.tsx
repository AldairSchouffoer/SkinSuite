import { useEffect, useState } from "react";
import { api, type Place, type Profile, type View } from "./api";
import { Chips, Dialog, Switch } from "./ui";
import { searchPlace } from "./weather";

export function SettingsDialog(props: { view: View; onClose: () => void; onError: (text: string) => void }) {
  const { settings, screens } = props.view;
  const [startup, setStartup] = useState(false);
  useEffect(() => void api.getStartup().then(setStartup), []);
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
            {screens.map((s) => (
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
      <p className="note-line">
        Closing the window keeps your widgets on. To quit, use the icon next to the clock.
      </p>
    </Dialog>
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
  onApply: (profile: Profile) => void;
  onSave: (name: string) => Promise<boolean>;
  onRestore: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  return (
    <Dialog title="Profiles" onClose={props.onClose}>
      <p className="note-line">
        A profile remembers the wallpaper on each screen and your Rainmeter skins. Widgets are not
        included yet.
      </p>
      {props.profiles.map((p) => (
        <div className="row" key={p.name}>
          <span className="name">{p.name}</span>
          <button disabled={props.busy} aria-label={`Use ${p.name}`} onClick={() => props.onApply(p)}>
            Use
          </button>
        </div>
      ))}
      {props.warnings.map((w) => (
        <p className="note-line" key={w}>
          {w}
        </p>
      ))}
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (name.trim() && (await props.onSave(name.trim()))) setName("");
        }}
      >
        <input
          type="text"
          aria-label="Profile name"
          placeholder="Name for the current setup"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button disabled={props.busy || !name.trim()}>Save</button>
      </form>
      <button disabled={props.busy || !props.canRestore} onClick={props.onRestore}>
        Restore original wallpaper and skins
      </button>
    </Dialog>
  );
}
