// The widget gallery, and the settings of the selected widget.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { api, type LiveData, type Shortcut, type Widget, type WidgetConfig } from "./api";
import { EMOJI } from "./emoji";
import { editor } from "./Preview";
import { Chips, Switch } from "./ui";
import { BACK_FIELDS, FILL_FIELDS, filled, SIZE_FIELDS, TEXT_FIELDS } from "./widgets/fields";
import { LOOKS, lookOf, MATCHES, setLook, SWATCH } from "./widgets/looks";
import { fill, styleWidget } from "./widgets/stage.js";
import { newConfig } from "./widgets/new";
import { CONTENT, PRESETS, readPreset, withPreset, writePreset, type Preset } from "./widgets/presets";
import { redraw } from "./widgets/viz.js";
import { EXAMPLES, fromExample, VALUES } from "./widgets/own.js";
import { FONTS, full, nameOf, WIDGETS, ZONES, type Field } from "./widgets/widgets.js";

// ---------- gallery ----------

const GB = 1024 ** 3;
const SAMPLE: LiveData = {
  sample: true,
  icons: {},
  settings: { place: { name: "Lisbon", region: "", lat: 0, lon: 0 }, hour12: false },
  weather: {
    place: "Your city",
    units: "c",
    fetched: Date.now(),
    now: { temp: 21, feels: 20, humidity: 55, code: 2, wind: 12, day: true },
    days: [2, 0, 61, 3, 0].map((code, i) => ({
      date: new Date(Date.now() + i * 864e5).toISOString().slice(0, 10),
      code,
      max: 23 - i,
      min: 14 - i,
      sunrise: new Date().setHours(7, 0),
      sunset: new Date().setHours(19, 0),
    })),
  },
  sys: {
    cpu: 0.32,
    mem: { used: 0.55, total: 32 * GB, free: 14 * GB },
    disk: { used: 0.7, free: 280 * GB },
  },
  games: ["#7a4fd0", "#c8553d", "#2f7f6f", "#b98a1f", "#3b6fb5"].map((color, i) => ({
    id: String(i),
    name: "Game",
    played: 0,
    cover: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 3"><path fill="${color}" d="M0 0h2v3H0z"/><path fill="#fff" opacity=".25" d="M0 3l2-2v2z"/></svg>`)}`,
  })),
  media: {
    title: "Your song",
    artist: "Spotify and others",
    album: "",
    playing: false,
    position: 80,
    duration: 200,
    at: 0,
  },
  lyrics: [[0, null, "The words of your song"], [79, null, "The line that is sung now"], [84, null, "And the ones that come next"]],
};
const SAMPLE_CONFIG: Record<string, WidgetConfig> = {
  custom: fromExample(EXAMPLES[3][1]),
  shortcuts: { items: ["Music", "Games", "Files"].map((name) => ({ name, path: "" })) },
};

/** Carry a widget from the gallery to the preview, at the size it will have there. */
function carry(e: React.PointerEvent, kind: string, drop: (middle: [number, number]) => void) {
  const { stage } = editor;
  const [x, y] = [e.clientX, e.clientY];
  let ghost: HTMLElement | null = null;
  const over = (ev: PointerEvent) => {
    const area = stage.board.getBoundingClientRect();
    const [left, top] = [ev.clientX - area.left, ev.clientY - area.top];
    return left > 0 && top > 0 && left < area.width && top < area.height ? ([left / stage.zoom, top / stage.zoom] as [number, number]) : null;
  };
  const move = (ev: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - x, ev.clientY - y) < 5) return;
      ghost = document.createElement("div");
      const body = Object.assign(document.createElement("div"), { className: "body" });
      ghost.append(body);
      const widget = { type: kind, cfg: { ...newConfig(kind), ...SAMPLE_CONFIG[kind] } };
      styleWidget(ghost, widget, stage.height * stage.zoom);
      fill(body, widget, SAMPLE, new Date());
      ghost.classList.add("carried");
      document.body.append(ghost);
    }
    ghost.style.left = `${ev.clientX - ghost.offsetWidth / 2}px`;
    ghost.style.top = `${ev.clientY - ghost.offsetHeight / 2}px`;
    ghost.classList.toggle("lands", !!over(ev));
  };
  const end = (ev: PointerEvent) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end);
    if (!ghost) return;
    ghost.remove();
    // Letting go above the same tile also counts as a click on it.
    const ignore = (c: Event) => c.stopPropagation();
    addEventListener("click", ignore, true);
    setTimeout(() => removeEventListener("click", ignore, true));
    const middle = ev.type === "pointerup" && over(ev);
    if (middle) drop(middle);
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
}

/** Draws a widget in `shot`, as large as fits. */
function drawSample(shot: HTMLElement, widget: Pick<Widget, "type" | "cfg">, data: LiveData) {
  const node = document.createElement("div");
  const body = document.createElement("div");
  body.className = "body";
  node.append(body);
  styleWidget(node, widget, 540, data, editor.stage.wall);
  fill(body, widget, data, new Date());
  shot.replaceChildren(node);
  redraw(node, true);
  const fit = () => {
    const by = Math.min(shot.clientWidth / node.offsetWidth, shot.clientHeight / node.offsetHeight);
    if (by) node.style.fontSize = `${parseFloat(node.style.fontSize) * by}px`;
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(shot);
  return () => observer.disconnect();
}

function Tile(props: {
  kind: string;
  hour12: boolean;
  /** How many are on the screen. */
  on: number;
  onPick: (kind: string, middle?: [number, number]) => void;
}) {
  const shot = useRef<HTMLDivElement>(null);
  const { kind, hour12, on } = props;
  useLayoutEffect(() => {
    const widget = { type: kind, cfg: { ...newConfig(kind), ...SAMPLE_CONFIG[kind] } };
    setLook(widget.cfg, "plain");
    const ink = "#f3f3f1";
    Object.assign(widget.cfg, { color: ink, accent: ink });
    return drawSample(shot.current!, widget, { ...SAMPLE, settings: { ...SAMPLE.settings, hour12 } });
  }, [kind, hour12]);
  const { name } = WIDGETS[kind];
  return (
    <button
      className="tile"
      aria-label={`Add ${name}`}
      onClick={() => props.onPick(kind)}
      onPointerDown={(e) => e.button === 0 && carry(e, kind, (middle) => props.onPick(kind, middle))}
    >
      <div className="shot" ref={shot} />
      <span className="name">
        <b>{name}</b>
        {on > 0 && <small>{on > 1 ? `${on} on` : "On"}</small>}
      </span>
    </button>
  );
}

const MATCH_HINTS: Record<string, string> = {
  plain: "No background, with the wallpaper's color as accent. Fonts stay as they are.",
  tint: "A background in the wallpaper's color on every widget. Fonts stay as they are.",
  dark: "A dark background, with the wallpaper's color as accent. Fonts stay as they are.",
};

/** Every kind of widget. Click one or drag it to the preview to add it. */
export function Gallery(props: {
  hour12: boolean;
  widgets: Widget[];
  onPick: (kind: string, middle?: [number, number]) => void;
  /** Give all widgets the wallpaper's colours. */
  onMatch: (look: string) => void;
}) {
  return (
    <>
    {props.widgets.length > 0 && (
      <div className="field">
        <span>Match all widgets to the wallpaper</span>
        <div className="places">
          {MATCHES.map(([id, name]) => (
            <button key={id} data-hint={MATCH_HINTS[id]} onClick={() => props.onMatch(id)}>
              {name}
            </button>
          ))}
        </div>
      </div>
    )}
    <p className="note-line">Click a widget to add it, or drag it to its place.</p>
    <div className="tiles">
      {Object.keys(WIDGETS).map((kind) => (
        <Tile
          key={kind}
          kind={kind}
          hour12={props.hour12}
          on={props.widgets.filter((w) => w.type === kind).length}
          onPick={props.onPick}
        />
      ))}
    </div>
    </>
  );
}

// ---------- inspector ----------

const PLACES: [string, number | null, number | null][] = [
  ["Left", 0, null],
  ["Center", 0.5, null],
  ["Right", 1, null],
  ["Top", null, 0],
  ["Middle", null, 0.5],
  ["Bottom", null, 1],
];

function Looks(props: { value: string; onPick: (id: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = strip.current!.querySelector<HTMLElement>("[aria-pressed=true]");
    if (on) strip.current!.scrollLeft = on.offsetLeft - strip.current!.offsetLeft - 60;
  }, []);
  return (
    <div className="looks" role="group" aria-label="Style" ref={strip}>
      {LOOKS.map((look) => (
        <button
          key={look.id}
          aria-pressed={look.id === props.value}
          style={{
            background: SWATCH[look.id],
            color: look.color,
            fontFamily: `"${FONTS[look.font][0]}"`,
          }}
          onClick={() => props.onPick(look.id)}
        >
          {look.name}
        </button>
      ))}
    </div>
  );
}

/** How many of a widget's own settings always show. The rest is under "More options". */
const FIRST = 3;
/** Stays the same for the next widget. */
let moreOpen = false;

const TAB = "inspector";
type Tab = "presets" | "details";

function PresetTile(props: { widget: Widget; preset: Preset; onPick: () => void; onRemove?: () => void }) {
  const { widget, preset } = props;
  const shot = useRef<HTMLDivElement>(null);
  const looks = JSON.stringify(preset);
  // What the widget shows is part of the picture, but its size isn't.
  const shows = JSON.stringify({ ...widget.cfg, scale: 0 });
  useLayoutEffect(() => {
    const cfg = { ...withPreset(widget, preset), wide: undefined, high: undefined, turn: 0 };
    const data = editor.stage.data;
    return drawSample(
      shot.current!,
      { type: widget.type, cfg: { ...SAMPLE_CONFIG[widget.type], ...cfg } },
      { ...SAMPLE, icons: data.icons, media: data.media ?? SAMPLE.media, settings: { ...SAMPLE.settings, hour12: data.settings.hour12 } },
    );
  }, [looks, shows]);
  return (
    <div className="preset">
      <button className="tile" aria-label={`Use ${preset.name}`} onClick={props.onPick}>
        <div className="shot" ref={shot} />
        <span className="name">
          <b>{preset.name}</b>
        </span>
      </button>
      {props.onRemove && (
        <button className="drop" aria-label={`Delete ${preset.name}`} data-hint="Delete this preset. Your widgets keep their look." onClick={props.onRemove} />
      )}
    </div>
  );
}

/** Ready-made looks for a widget, and your own. */
function Presets(props: {
  widget: Widget;
  own: Preset[];
  onOwn: (presets: Preset[]) => void;
  onPick: (cfg: WidgetConfig) => void;
  onError: (text: string) => void;
}) {
  const { widget, own } = props;
  const [name, setName] = useState("");
  const mine = own.filter((p) => p.type === widget.type);
  const now = () => writePreset(widget, name.trim() || `My ${WIDGETS[widget.type].name.toLowerCase()}`);
  const add = (preset: Preset) =>
    props.onOwn([...own.filter((p) => p.type !== preset.type || p.name !== preset.name), preset]);
  const tile = (preset: Preset, yours: boolean) => (
    <PresetTile
      key={`${yours}${preset.name}`}
      widget={widget}
      preset={preset}
      onPick={() => props.onPick(withPreset(widget, preset))}
      onRemove={yours ? () => props.onOwn(own.filter((p) => p !== preset)) : undefined}
    />
  );
  const open = async () => {
    try {
      const text = await api.openWidget();
      if (text === null) return;
      const found = readPreset(text);
      if (!found) return props.onError("That file isn't a preset made with Widgetengine.");
      add(found);
      if (found.type === widget.type) props.onPick(withPreset(widget, found));
      else props.onError(`Saved. It is a preset for the ${WIDGETS[found.type].name} widget.`);
    } catch (e) {
      props.onError(String(e));
    }
  };
  return (
    <>
      <div className="tiles presets">{(PRESETS[widget.type] ?? []).map((p) => tile(p, false))}</div>
      {mine.length > 0 && (
        <>
          <h2>Yours</h2>
          <div className="tiles presets">{mine.map((p) => tile(p, true))}</div>
        </>
      )}
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          add(now());
          setName("");
        }}
      >
        <label htmlFor="preset-name">Keep how it looks now as your own preset</label>
        <div className="row">
          <input id="preset-name" type="text" placeholder="Name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <button data-hint="Only keeps the look. What you wrote, your pictures and your tasks stay out of it.">Save</button>
        </div>
      </form>
      <div className="places two">
        <button
          data-hint="Makes a file of how it looks now, to share with someone. Your texts, pictures and tasks aren't in it."
          onClick={() => {
            const preset = now();
            void api.saveWidget(preset.name, JSON.stringify(preset, null, 2)).catch((e) => props.onError(String(e)));
          }}
        >
          Share as a file
        </button>
        <button data-hint="Opens a preset someone shared with you." onClick={open}>
          Open a file
        </button>
      </div>
    </>
  );
}

export function Inspector(props: {
  widget: Widget;
  onLook: (id: string) => void;
  onChange: (key: string, value: unknown) => void;
  /** 0 and 1 are the edges, 0.5 is the middle, null keeps that direction. */
  onAlign: (x: number | null, y: number | null) => void;
  onBack: () => void;
  /** Give every widget this one's style. */
  onStyleAll: () => void;
  onOrder: (front: boolean) => void;
  /** Forget the width and height someone gave it. */
  onOwnShape: () => void;
  /** Open the page for making your own widget. */
  onMake: () => void;
  /** Presets someone saved, for every kind of widget. */
  presets: Preset[];
  onPresets: (presets: Preset[]) => void;
  /** Take over all settings of a preset. */
  onPreset: (cfg: WidgetConfig) => void;
  onError: (text: string) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const kind = WIDGETS[props.widget.type];
  const cfg = full(props.widget);
  const [more, setMore] = useState(moreOpen);
  const has = !!PRESETS[props.widget.type];
  const [picked, setTab] = useState<Tab>(() => (localStorage.getItem(TAB) === "details" ? "details" : "presets"));
  const tab = has ? picked : "details";
  const input = (f: Field) =>
    (!f.when || f.when(cfg)) && (
      <FieldInput
        key={f.key}
        field={f}
        value={cfg[f.key] ?? f.start}
        onChange={(value) => props.onChange(f.key, value)}
      />
    );
  return (
    <>
      <div className="head">
        <h1>{nameOf(props.widget)}</h1>
        <button onClick={props.onBack}>All widgets</button>
      </div>
      {props.widget.type === "custom" && (
        <button className="primary" onClick={props.onMake}>
          Change its layers
        </button>
      )}
      {has && (
        <Chips
          label="Settings"
          options={[["presets", "Presets"], ["details", "Details"]] as [Tab, string][]}
          value={tab}
          onPick={(to) => {
            localStorage.setItem(TAB, to);
            setTab(to);
          }}
        />
      )}
      {tab === "presets" ? (
        <>
          {/* What it shows comes first, such as the pictures or the text. */}
          {kind.fields.filter((f) => CONTENT.has(f.type) && f.type !== "zone").slice(0, 1).map(input)}
          {input(SIZE_FIELDS[0])}
          <Presets widget={props.widget} own={props.presets} onOwn={props.onPresets} onPick={props.onPreset} onError={props.onError} />
        </>
      ) : (
        <>
      <Looks value={lookOf(props.widget.cfg).id} onPick={props.onLook} />
      {kind.fields.slice(0, FIRST).map(input)}
      {input(SIZE_FIELDS[0])}
      <div className="pair">
        {input({ key: "color", label: "Text color", type: "color" })}
        {!cfg.follow && input({ key: "accent", label: "Accent", type: "color" })}
      </div>
      {input(FILL_FIELDS[0])}
      {filled(cfg) && <div className="pair">{FILL_FIELDS.slice(1, 3).map(input)}</div>}
      {FILL_FIELDS.slice(3).map(input)}
      {input(BACK_FIELDS[0])}
      {input(TEXT_FIELDS[0])}
      <button
        className="outline"
        aria-expanded={more}
        onClick={() => {
          moreOpen = !more;
          setMore(!more);
        }}
      >
        {more ? "Fewer options" : "More options"}
      </button>
      {more && (
        <>
          {kind.fields.length > FIRST && (
            <Section title={`More for ${kind.name}`} open>
              {kind.fields.slice(FIRST).map(input)}
            </Section>
          )}
          <Section title="Shape, place and opacity">
            <p className="note-line">
              Drag the dots on the side and at the bottom of the widget to change only its width or height.
            </p>
            {(cfg.wide || cfg.high) && (
              <button onClick={props.onOwnShape}>Back to its own width and height</button>
            )}
            {SIZE_FIELDS.slice(1).map(input)}
            <div className="field">
              <span>Move to</span>
              <div className="places">
                {PLACES.map(([label, x, y]) => (
                  <button key={label} onClick={() => props.onAlign(x, y)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span>Where widgets overlap</span>
              <div className="places two">
                <button onClick={() => props.onOrder(true)}>To the front</button>
                <button onClick={() => props.onOrder(false)}>To the back</button>
              </div>
            </div>
          </Section>
          <Section title="Text">
            {input({ key: "follow", label: "Accent from the wallpaper", type: "toggle" })}
            {TEXT_FIELDS.slice(1).map(input)}
          </Section>
          <Section title="Border, shadow and space">{BACK_FIELDS.slice(1).map(input)}</Section>
          <button
            className="outline"
            data-hint="Gives your other widgets this one's style, colors, font, background, border and shadow. What they show, their size and their place stay the same."
            onClick={props.onStyleAll}
          >
            Copy this look to all widgets
          </button>
        </>
      )}
        </>
      )}
      <div className="places two">
        <button data-hint="Puts a second one like this on the screen, with the same settings." onClick={props.onCopy}>
          Add another
        </button>
        <button onClick={props.onRemove}>Remove widget</button>
      </div>
    </>
  );
}

/** Remembers what you folded, also for the next widget. */
const folded = new Map<string, boolean>();
function Section(props: { title: string; open?: boolean; children: ReactNode }) {
  // Every widget's own settings share one place.
  const key = props.title;
  return (
    <details
      className="part"
      open={folded.get(key) ?? props.open}
      onToggle={(e) => folded.set(key, e.currentTarget.open)}
    >
      <summary>{props.title}</summary>
      <div>{props.children}</div>
    </details>
  );
}

type Task = { text: string; done: boolean };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function FieldInput({ field: f, value, onChange }: { field: Field; value: any; onChange: (value: unknown) => void }) {
  const id = `field-${f.key}`;
  const without = (i: number) => value.filter((_: unknown, n: number) => n !== i);

  switch (f.type) {
    case "toggle":
      return <Switch label={f.label} checked={!!value} onChange={onChange} />;
    case "choice":
      return (
        <div className="field">
          <span>{f.label}</span>
          <Chips label={f.label} options={f.options!} value={value} onPick={onChange} />
        </div>
      );
    case "photos":
      return (
        <div className="field">
          <span>{f.label}</span>
          {value.length > 0 && (
            <div className="photos">
              {(value as string[]).map((path, i) => (
                <button
                  key={path}
                  aria-label={`Remove picture ${i + 1}`}
                  title="Click to remove"
                  onClick={() => onChange(without(i))}
                >
                  <img alt="" loading="lazy" src={convertFileSrc(path)} />
                </button>
              ))}
            </div>
          )}
          <button
            onClick={async () => {
              const added = await api.pickPhotos();
              if (added.length) onChange([...new Set([...value, ...added])]);
            }}
          >
            {value.length ? "Add more pictures" : "Choose pictures"}
          </button>
        </div>
      );
    case "emoji":
      return (
        <div className="field">
          <label htmlFor={id}>{f.label}</label>
          <div className="emoji" role="group" aria-label="Emoji to pick">
            {EMOJI.map((one) => (
              <button key={one} aria-pressed={one === value} onClick={() => onChange(one)}>
                {one}
              </button>
            ))}
          </div>
          <input
            id={id}
            type="text"
            maxLength={24}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <small className="credit">Or type your own. Windows key + . shows all emoji.</small>
        </div>
      );
    case "live":
      return (
        <div className="field">
          <label htmlFor={id}>{f.label}</label>
          <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />
          <select
            aria-label="Add a live value"
            value=""
            onChange={(e) => onChange(`${value}${value && !/\s$/.test(value) ? " " : ""}{${e.target.value}}`)}
          >
            <option value="">Add a live value</option>
            {Object.entries(VALUES).map(([key, [name]]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </div>
      );
    case "picture":
      return (
        <div className="field">
          <span>{f.label}</span>
          <button
            onClick={async () => {
              const [path] = await api.pickPhotos();
              if (path) onChange(path);
            }}
          >
            {value ? "Choose another picture" : "Choose a picture"}
          </button>
        </div>
      );
    case "font":
      return <FontInput id={id} label={f.label} value={value} onChange={onChange} />;
    case "shortcuts":
      return (
        <div className="field">
          <span>{f.label}</span>
          {(value as Shortcut[]).map((s, i) => (
            <div className="row" key={i}>
              <span className="name">{s.name}</span>
              <RemoveButton name={s.name} onClick={() => onChange(without(i))} />
            </div>
          ))}
          <button
            onClick={async () => {
              const added = await api.pickShortcuts();
              if (added.length) onChange([...value, ...added]);
            }}
          >
            Add apps or files
          </button>
        </div>
      );
    case "tasks":
      return (
        <div className="field">
          <span>{f.label}</span>
          {(value as Task[]).map((t, i) => (
            <div className="row" key={i}>
              <input
                type="text"
                value={t.text}
                aria-label={`Task ${i + 1}`}
                onChange={(e) =>
                  onChange(value.map((old: Task, n: number) => (n === i ? { ...old, text: e.target.value } : old)))
                }
              />
              <RemoveButton name={t.text} onClick={() => onChange(without(i))} />
            </div>
          ))}
          <NewTask onAdd={(text) => onChange([...value, { text, done: false }])} />
        </div>
      );
  }

  const text = { id, value, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  let control;
  switch (f.type) {
    case "range":
      control = (
        <input {...text} type="range" min={f.min} max={f.max} step={f.step} onChange={(e) => onChange(Number(e.target.value))} />
      );
      break;
    case "area":
      control = <textarea {...text} />;
      break;
    case "select":
      control = (
        <select {...text}>
          {f.options!.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      );
      break;
    case "zone":
      control = (
        <select {...text}>
          <option value="">{f.none ?? "None"}</option>
          {ZONES.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      );
      break;
    default:
      control = <input {...text} type={f.type} placeholder={f.placeholder} />;
  }
  return (
    <div className="field">
      <label htmlFor={id}>
        {f.label}
        {f.type === "range" && (
          <output>
            {value}
            {f.unit}
          </output>
        )}
      </label>
      {control}
    </div>
  );
}

let installed: Promise<string[]> | undefined;

/** Our own fonts, and every font on this PC. */
function FontInput(props: { id: string; label: string; value: string; onChange: (font: string) => void }) {
  const [fonts, setFonts] = useState<string[]>([]);
  useEffect(() => {
    installed ??= api.fonts().catch(() => []);
    void installed.then(setFonts);
  }, []);
  const missing = !(props.value in FONTS) && !fonts.includes(props.value);
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <select id={props.id} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        <optgroup label="Included">
          {Object.entries(FONTS).map(([key, [family, name]]) => (
            <option key={key} value={key} style={{ fontFamily: family }}>
              {name} ({family})
            </option>
          ))}
        </optgroup>
        <optgroup label="On this PC">
          {missing && <option>{props.value}</option>}
          {fonts.map((name) => (
            <option key={name} style={{ fontFamily: `"${name}"` }}>
              {name}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

function NewTask(props: { onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <input
      type="text"
      placeholder="Add a task and press Enter"
      aria-label="New task"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !text.trim()) return;
        props.onAdd(text.trim());
        setText("");
      }}
    />
  );
}

function RemoveButton(props: { name: string; onClick: () => void }) {
  return (
    <button className="x" aria-label={`Remove ${props.name}`} onClick={props.onClick}>
      ✕
    </button>
  );
}
