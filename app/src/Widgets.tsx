// The widget gallery, and the settings of the selected widget.
import { useLayoutEffect, useRef, useState } from "react";
import { api, type LiveData, type Shortcut, type Widget, type WidgetConfig } from "./api";
import { Chips, Switch } from "./ui";
import { LOOKS, lookOf, setLook, SWATCH } from "./widgets/looks";
import { fill, styleWidget } from "./widgets/stage.js";
import { newConfig } from "./widgets/new";
import { FONTS, WIDGETS, ZONES, type Field } from "./widgets/widgets.js";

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
};
const SAMPLE_CONFIG: Record<string, WidgetConfig> = {
  shortcuts: { items: ["Music", "Games", "Files"].map((name) => ({ name, path: "" })) },
};

function Tile(props: { kind: string; hour12: boolean; on: boolean; onPick: (kind: string) => void }) {
  const shot = useRef<HTMLDivElement>(null);
  const { kind, hour12, on } = props;
  useLayoutEffect(() => {
    const node = document.createElement("div");
    const body = document.createElement("div");
    body.className = "body";
    node.append(body);
    const widget = { type: kind, cfg: { ...newConfig(kind), ...SAMPLE_CONFIG[kind] } };
    setLook(widget.cfg, "plain");
    const ink = on ? "#1b1c1f" : "#f3f3f1";
    Object.assign(widget.cfg, { color: ink, accent: ink });
    styleWidget(node, widget, 540);
    fill(body, widget, { ...SAMPLE, settings: { ...SAMPLE.settings, hour12 } }, new Date());
    shot.current!.replaceChildren(node);
    // Shrink the sample to fit its tile.
    const fit = () => {
      const { clientWidth, clientHeight } = shot.current!;
      const by = Math.min(clientWidth / node.offsetWidth, clientHeight / node.offsetHeight);
      if (by) node.style.fontSize = `${parseFloat(node.style.fontSize) * by}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(shot.current!);
    return () => observer.disconnect();
  }, [kind, hour12, on]);
  const { name } = WIDGETS[kind];
  return (
    <button
      className="tile"
      aria-label={`${on ? "Remove" : "Add"} ${name}`}
      aria-pressed={on}
      onClick={() => props.onPick(kind)}
    >
      <div className="shot" ref={shot} />
      <span className="name">
        <b>{name}</b>
        {on && <small>On</small>}
      </span>
    </button>
  );
}

/** Every kind of widget. Clicking one adds it, or removes it when it is on. */
export function Gallery(props: {
  hour12: boolean;
  widgets: Widget[];
  onPick: (kind: string) => void;
}) {
  return (
    <div className="tiles">
      {Object.keys(WIDGETS).map((kind) => (
        <Tile
          key={kind}
          kind={kind}
          hour12={props.hour12}
          on={props.widgets.some((w) => w.type === kind)}
          onPick={props.onPick}
        />
      ))}
    </div>
  );
}

// ---------- inspector ----------

const LOOK_FIELDS: Field[] = [
  { key: "font", label: "Font", type: "choice", options: Object.entries(FONTS).map(([k, [, name]]) => [k, name]) },
];
const SIZE_FIELDS: Field[] = [
  { key: "scale", label: "Size", type: "range", min: 30, max: 500 },
  { key: "opacity", label: "Opacity", type: "range", min: 10, max: 100 },
];

const PLACES: [string, number | null, number | null][] = [
  ["Left", 0, null],
  ["Center", 0.5, null],
  ["Right", 1, null],
  ["Top", null, 0],
  ["Middle", null, 0.5],
  ["Bottom", null, 1],
];

function Looks(props: { value: string; onPick: (id: string) => void }) {
  return (
    <div className="looks" role="group" aria-label="Style">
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

export function Inspector(props: {
  widget: Widget;
  onLook: (id: string) => void;
  onChange: (key: string, value: unknown) => void;
  /** 0 and 1 are the edges, 0.5 is the middle, null keeps that direction. */
  onAlign: (x: number | null, y: number | null) => void;
  onBack: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const kind = WIDGETS[props.widget.type];
  const input = (f: Field) => (
    <FieldInput
      key={f.key}
      field={f}
      value={props.widget.cfg[f.key]}
      onChange={(value) => props.onChange(f.key, value)}
    />
  );
  return (
    <>
      <div className="head">
        <h1>{kind.name}</h1>
        <button onClick={props.onBack}>All widgets</button>
      </div>
      <Looks value={lookOf(props.widget.cfg).id} onPick={props.onLook} />
      {SIZE_FIELDS.map(input)}
      <div className="where">
        <b>Position</b>
        <span>
          {Math.round(props.widget.x * 100)}% across, {Math.round(props.widget.y * 100)}% down
        </span>
      </div>
      {kind.fields.map(input)}
      {LOOK_FIELDS.map(input)}
      <div className="pair">
        {input({ key: "color", label: "Text color", type: "color" })}
        {input({ key: "accent", label: "Accent", type: "color" })}
      </div>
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
      <button className="outline" onClick={props.onCopy}>
        Add another
      </button>
      <button className="outline" onClick={props.onRemove}>
        Remove widget
      </button>
    </>
  );
}

type Task = { text: string; done: boolean };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function FieldInput({ field: f, value, onChange }: { field: Field; value: any; onChange: (value: unknown) => void }) {
  const id = `field-${f.key}`;
  const without = (i: number) => value.filter((_: unknown, n: number) => n !== i);

  switch (f.type) {
    case "toggle":
      return <Switch label={f.label} checked={value} onChange={onChange} />;
    case "choice":
      return (
        <div className="field">
          <span>{f.label}</span>
          <Chips label={f.label} options={f.options!} value={value} onPick={onChange} />
        </div>
      );
    case "photo":
      return (
        <div className="field">
          <span>{f.label}</span>
          <button
            onClick={async () => {
              const path = await api.pickPhoto();
              if (path) onChange(path);
            }}
          >
            {value ? "Change picture" : "Choose picture"}
          </button>
        </div>
      );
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
        <input {...text} type="range" min={f.min} max={f.max} onChange={(e) => onChange(Number(e.target.value))} />
      );
      break;
    case "area":
      control = <textarea {...text} />;
      break;
    case "zone":
      control = (
        <select {...text}>
          <option value="">None</option>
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
        {["scale", "opacity"].includes(f.key) && <output>{value}%</output>}
      </label>
      {control}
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
