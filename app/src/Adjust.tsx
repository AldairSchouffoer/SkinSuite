// Sound, colours and the maker's own settings of the wallpaper on a screen.
import { useEffect, useRef } from "react";
import { api, type WallpaperSetting } from "./api";
import { Switch } from "./ui";

const BASIC: Record<string, string> = {
  volume: "Volume",
  wec_brs: "Brightness",
  wec_con: "Contrast",
  wec_sa: "Saturation",
  wec_hue: "Hue",
};

/** About the same change for the preview, as a CSS filter. 50 is the middle. */
export function filterOf(settings: WallpaperSetting[]) {
  const of = (name: string) => Number(settings.find((s) => s.name === name)?.value ?? 50);
  if (["wec_brs", "wec_con", "wec_sa", "wec_hue"].every((n) => of(n) === 50)) return undefined;
  const part = (name: string) => (of(name) / 50).toFixed(2);
  return `brightness(${part("wec_brs")}) contrast(${part("wec_con")}) saturate(${part("wec_sa")}) hue-rotate(${Math.round((of("wec_hue") - 50) * 3.6)}deg)`;
}

/** Wallpaper Engine writes colours as "0 0.5 1". */
const toHex = (value: unknown) =>
  `#${String(value)
    .split(/\s+/)
    .slice(0, 3)
    .map((n) => Math.round(Math.min(1, Math.max(0, Number(n) || 0)) * 255).toString(16).padStart(2, "0"))
    .join("")}`;
const fromHex = (hex: string) =>
  [1, 3, 5].map((i) => +(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(" ");

export function Adjust(props: {
  screen: number;
  id: string;
  settings: WallpaperSetting[];
  onChange: (settings: WallpaperSetting[]) => void;
  onError: (text: string) => void;
}) {
  const { screen, id, settings } = props;
  const waiting = useRef<Record<string, unknown>>({});
  const timer = useRef(0);

  // A slider moves often, so changes go to Wallpaper Engine a few times a second.
  const send = () => {
    timer.current = 0;
    const values = waiting.current;
    waiting.current = {};
    if (Object.keys(values).length)
      api.changeWallpaper(screen, id, values, true).catch((e) => props.onError(String(e)));
  };
  useEffect(() => () => {
    clearTimeout(timer.current);
    send();
  }, []);

  const change = (name: string, value: unknown) => {
    props.onChange(settings.map((s) => (s.name === name ? { ...s, value } : s)));
    waiting.current[name] = value;
    // The colour settings only count together, once they are switched on.
    if (name.startsWith("wec_")) {
      for (const s of settings) if (s.name.startsWith("wec_")) waiting.current[s.name] ??= s.value;
      waiting.current.wec_e = true;
    }
    if (!timer.current) timer.current = window.setTimeout(send, 200);
  };
  const reset = () => {
    clearTimeout(timer.current);
    timer.current = 0;
    waiting.current = {};
    props.onChange(settings.map((s) => ({ ...s, value: s.default })));
    const values = Object.fromEntries(settings.map((s) => [s.name, s.default]));
    api
      .changeWallpaper(screen, id, { ...values, wec_e: false }, false)
      .catch((e) => props.onError(String(e)));
  };

  const basic = settings.filter((s) => s.name in BASIC);
  const own = settings.filter((s) => !(s.name in BASIC));
  const same = settings.every((s) => String(s.value) === String(s.default));
  const input = (s: WallpaperSetting) => (
    <SettingInput
      key={s.name}
      setting={{ ...s, label: BASIC[s.name] ?? s.label }}
      onChange={(value) => change(s.name, value)}
    />
  );
  return (
    <>
      {basic.map(input)}
      <button className="outline" disabled={same} onClick={reset}>
        Back to how it was made
      </button>
      {own.length > 0 && (
        <details open={own.length <= 12}>
          <summary>This wallpaper's own settings ({own.length})</summary>
          {own.map(input)}
        </details>
      )}
    </>
  );
}

function SettingInput(props: { setting: WallpaperSetting; onChange: (value: unknown) => void }) {
  const { setting: s, onChange } = props;
  if (s.kind === "bool") return <Switch label={s.label} checked={!!s.value} onChange={onChange} />;
  const field = `set-${s.name}`;
  let control;
  switch (s.kind) {
    case "slider": {
      const [min, max] = [s.min ?? 0, s.max ?? 100];
      const whole = [min, max, Number(s.default)].every(Number.isInteger) && max - min > 5;
      control = (
        <input
          id={field}
          type="range"
          min={min}
          max={max}
          step={whole ? 1 : (max - min) / 100}
          value={Number(s.value)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      );
      break;
    }
    case "color":
      control = (
        <input id={field} type="color" value={toHex(s.value)} onChange={(e) => onChange(fromHex(e.target.value))} />
      );
      break;
    case "combo":
      control = (
        <select
          id={field}
          value={s.choices.findIndex(([, v]) => v === s.value)}
          onChange={(e) => onChange(s.choices[Number(e.target.value)][1])}
        >
          {s.choices.map(([label], i) => (
            <option key={i} value={i}>
              {label}
            </option>
          ))}
        </select>
      );
      break;
    default:
      control = <input id={field} type="text" value={String(s.value)} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className="field">
      <label htmlFor={field}>
        {s.label}
        {s.kind === "slider" && <output>{Math.round(Number(s.value) * 100) / 100}</output>}
      </label>
      {control}
    </div>
  );
}
