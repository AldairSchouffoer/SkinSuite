// The page where you build your own widget out of layers.
import { convertFileSrc } from "@tauri-apps/api/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, type Widget, type WidgetConfig } from "./api";
import { editor, liveData } from "./Preview";
import { FieldInput } from "./Widgets";
import { BACK_FIELDS, FILL_FIELDS } from "./widgets/fields";
import { fill, styleWidget } from "./widgets/stage.js";
import { EXAMPLES, fromExample, LAYERS, newLayer, readOwn, VALUES, writeOwn, type Layer } from "./widgets/own.js";
import type { Field } from "./widgets/widgets.js";
import { Switch } from "./ui";

const PLACE: Field[] = [
  { key: "x", label: "From the left", type: "range", min: -10, max: 60, step: 0.1 },
  { key: "y", label: "From the top", type: "range", min: -10, max: 60, step: 0.1 },
  { key: "turn", label: "Turn", type: "range", min: -180, max: 180, unit: "°" },
  { key: "see", label: "Opacity", type: "range", min: 0, max: 100, unit: "%" },
];
const WHOLE: Field[] = [
  { key: "name", label: "Name", type: "text" },
  { key: "w", label: "Width", type: "range", min: 2, max: 60, step: 0.5 },
  { key: "h", label: "Height", type: "range", min: 1, max: 50, step: 0.5 },
  { key: "accent", label: "Accent color", type: "color", when: (c) => !c.follow },
  { key: "follow", label: "Accent from the wallpaper", type: "toggle" },
  { key: "cut", label: "Cut layers off at its edge", type: "toggle", start: true },
  ...FILL_FIELDS,
  ...BACK_FIELDS,
];
const tenth = (n: number) => Math.round(n * 10) / 10;
const label = (l: Layer) => (l.kind === "text" && String(l.text).replace(/\{(\w+)\}/g, (all, key) => VALUES[key]?.[0] ?? all).trim().slice(0, 30)) || LAYERS[l.kind]?.name || "Layer";

export function Maker(props: {
  widget: Widget;
  image: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onStep: (direction: "undo" | "redo") => void;
  /** Changes with the same `group` are one step for undo. */
  onChange: (patch: WidgetConfig, group?: string) => void;
  onDone: () => void;
  onError: (text: string) => void;
  onSaved: (text: string) => void;
}) {
  const { widget, onChange } = props;
  const cfg = widget.cfg;
  const layers: Layer[] = cfg.layers;
  const [chosen, setChosen] = useState<string | null>(null);
  const layer = layers.find((l) => l.id === chosen);
  const shown = useRef(widget);
  shown.current = widget;

  const setLayers = (next: Layer[], group?: string) => onChange({ layers: next }, group);
  const patch = useCallback(
    (id: string, change: Partial<Layer>, group?: string) => {
      const all: Layer[] = shown.current.cfg.layers;
      onChange({ layers: all.map((l) => (l.id === id ? { ...l, ...change } : l)) }, group);
    },
    [onChange],
  );
  const add = (kind: string) => {
    const next = newLayer(kind);
    setLayers([...layers, next]);
    setChosen(next.id);
  };
  const remove = (id: string) => {
    setLayers(layers.filter((l) => l.id !== id));
    setChosen(null);
  };
  /** Up is towards the front. */
  const move = (id: string, by: number) => {
    const from = layers.findIndex((l) => l.id === id);
    const to = Math.min(layers.length - 1, Math.max(0, from + by));
    const next = [...layers];
    next.splice(to, 0, ...next.splice(from, 1));
    setLayers(next);
  };

  // ---------- the drawing ----------

  const area = useRef<HTMLDivElement>(null);
  const node = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const guides = useRef<[HTMLDivElement | null, HTMLDivElement | null]>([null, null]);
  /** Pixels per unit. */
  const unit = useRef(20);

  const draw = useCallback(() => {
    const { cfg } = shown.current;
    const [w, h] = [Number(cfg.w) || 18, Number(cfg.h) || 10];
    const { clientWidth, clientHeight } = area.current!;
    unit.current = Math.max(4, Math.min(56, clientWidth / (w + 5), clientHeight / (h + 5)));
    const own = { type: "custom", cfg: { ...cfg, turn: 0, scale: 100 } };
    styleWidget(node.current!, own, 1080, liveData(), editor.stage.wall);
    node.current!.style.fontSize = `${unit.current}px`;
    fill(node.current!.firstElementChild as HTMLElement, own, liveData(), new Date());
    const on = chosen && node.current!.querySelector<HTMLElement>(`[data-layer="${CSS.escape(chosen)}"]`);
    frame.current!.hidden = !on;
    if (on) {
      const body = node.current!.querySelector(".own") as HTMLElement;
      Object.assign(frame.current!.style, {
        left: `${node.current!.offsetLeft + body.offsetLeft + on.offsetLeft}px`,
        top: `${node.current!.offsetTop + body.offsetTop + on.offsetTop}px`,
        width: `${on.offsetWidth}px`,
        height: `${on.offsetHeight}px`,
        rotate: on.style.rotate,
      });
    }
  }, [chosen]);
  useLayoutEffect(draw);
  useEffect(() => {
    const timer = setInterval(draw, 500);
    const observer = new ResizeObserver(draw);
    observer.observe(area.current!);
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }, [draw]);

  /** Nearest line of the widget or another layer, for one direction. */
  const snap = (id: string, at: number, size: number, side: "x" | "y"): [number, number | null] => {
    const lines: number[] = [];
    const whole = Number(side === "x" ? shown.current.cfg.w : shown.current.cfg.h);
    lines.push(0, whole / 2, whole);
    node.current!.querySelectorAll<HTMLElement>("[data-layer]").forEach((other) => {
      if (other.dataset.layer === id) return;
      const [start, length] = side === "x" ? [other.offsetLeft, other.offsetWidth] : [other.offsetTop, other.offsetHeight];
      lines.push(...[0, 0.5, 1].map((part) => (start + part * length) / unit.current));
    });
    let best: [number, number | null] = [tenth(at), null];
    let reach = 6 / unit.current;
    for (const line of lines)
      for (const part of [0, 0.5, 1]) {
        const off = Math.abs(at + part * size - line);
        if (off < reach) [reach, best] = [off, [line - part * size, line]];
      }
    return best;
  };

  const grab = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    const resizing = target.dataset.grip !== undefined;
    const id = resizing || target === frame.current ? chosen : target.closest<HTMLElement>("[data-layer]")?.dataset.layer;
    if (!id) return setChosen(null);
    e.preventDefault();
    (document.activeElement as HTMLElement)?.blur();
    setChosen(id);
    const start = (shown.current.cfg.layers as Layer[]).find((l) => l.id === id)!;
    const box = node.current!.querySelector<HTMLElement>(`[data-layer="${CSS.escape(id)}"]`)!;
    const [w, h] = [box.offsetWidth / unit.current, box.offsetHeight / unit.current];
    // One undo step for the whole drag.
    const group = `${id} drag ${e.timeStamp}`;
    const moved = (ev: PointerEvent) => {
      const [dx, dy] = [(ev.clientX - e.clientX) / unit.current, (ev.clientY - e.clientY) / unit.current];
      if (Math.hypot(dx, dy) * unit.current < 3) return;
      if (resizing) {
        const [wide, high] = [Math.max(0.3, w + dx), Math.max(0.2, h + dy)];
        if (start.kind === "text") {
          const by = wide / w;
          patch(id, { w: tenth(start.w * by), size: Math.max(0.3, tenth(start.size * by)) }, group);
        } else if (ev.shiftKey) patch(id, { w: tenth(wide), h: tenth((wide * h) / w) }, group);
        else patch(id, { w: tenth(wide), h: tenth(high) }, group);
        return;
      }
      const free = ev.altKey;
      const [x, gx] = free ? [tenth(start.x + dx), null] : snap(id, start.x + dx, w, "x");
      const [y, gy] = free ? [tenth(start.y + dy), null] : snap(id, start.y + dy, h, "y");
      const body = node.current!.querySelector(".own") as HTMLElement;
      const [left, top] = guides.current;
      left!.hidden = gx === null;
      top!.hidden = gy === null;
      left!.style.left = `${node.current!.offsetLeft + body.offsetLeft + (gx ?? 0) * unit.current}px`;
      top!.style.top = `${node.current!.offsetTop + body.offsetTop + (gy ?? 0) * unit.current}px`;
      patch(id, { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }, group);
    };
    const done = () => {
      removeEventListener("pointermove", moved);
      guides.current.forEach((g) => g && (g.hidden = true));
    };
    addEventListener("pointermove", moved);
    addEventListener("pointerup", done, { once: true });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!layer || (e.target as Element).closest("input,textarea,select")) return;
      const by = e.shiftKey ? 1 : 0.1;
      const way = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, number[]>)[e.key];
      if (way) patch(layer.id, { x: tenth(layer.x + way[0]), y: tenth(layer.y + way[1]) }, `${layer.id} nudge`);
      else if (e.key === "Delete" || e.key === "Backspace") remove(layer.id);
      else if (e.key === "Escape") setChosen(null);
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // ---------- files ----------

  const share = async () => {
    try {
      const packed = await Promise.all(
        layers.map(async (l) => (l.kind === "picture" && l.path ? { ...l, path: "", data: await packPicture(l.path) } : l)),
      );
      if (await api.saveWidget(String(cfg.name || "My widget"), JSON.stringify(writeOwn(cfg, packed)))) props.onSaved("Widget saved as a file");
    } catch (e) {
      props.onError(String(e));
    }
  };
  const load = async () => {
    try {
      const text = await api.openWidget();
      if (text === null) return;
      const found = readOwn(parse(text));
      if (!found) return props.onError("That file isn't a widget made with Widgetengine.");
      for (const l of found.layers as Layer[]) {
        if (l.data) l.path = await unpackPicture(l.data).catch(() => "");
        delete l.data;
      }
      setChosen(null);
      onChange(found);
    } catch (e) {
      props.onError(String(e));
    }
  };

  const input = (f: Field, from: WidgetConfig, set: (key: string, value: unknown) => void) => {
    if (f.when && !f.when(from)) return null;
    const value = from[f.key] ?? f.start;
    if (f.type === "color" && layer)
      return (
        <div className="pair" key={f.key}>
          {value !== "accent" && <FieldInput field={f} value={value} onChange={(v) => set(f.key, v)} />}
          <Switch label="Accent color" checked={value === "accent"} onChange={(on) => set(f.key, on ? "accent" : "#ffffff")} />
        </div>
      );
    return <FieldInput key={f.key} field={f} value={value} onChange={(v) => set(f.key, v)} />;
  };

  return (
    <main id="maker">
      <header data-tauri-drag-region>
        <strong>Make your own widget</strong>
        <div className="gap" data-tauri-drag-region />
        <button className="step plain" aria-label="Undo widget change" disabled={!props.canUndo} onClick={() => props.onStep("undo")}>
          ↶
        </button>
        <button className="step plain" aria-label="Redo widget change" disabled={!props.canRedo} onClick={() => props.onStep("redo")}>
          ↷
        </button>
        <button data-hint="Open a widget someone shared with you. It replaces this one." onClick={() => void load()}>Open a file</button>
        <button data-hint="Save this widget, with its pictures, to share it or keep it." disabled={!layers.length} onClick={() => void share()}>
          Save as a file
        </button>
        <button className="primary" onClick={props.onDone}>
          Done
        </button>
      </header>

      <nav aria-label="Layers">
        <h2>Add</h2>
        <div className="places two">
          {Object.entries(LAYERS).map(([kind, { name }]) => (
            <button key={kind} aria-label={`Add ${name}`} onClick={() => add(kind)}>
              {name}
            </button>
          ))}
        </div>
        <h2>Layers</h2>
        {!layers.length && <p className="note-line">Nothing yet. The top one in this list is in front.</p>}
        <div className="layers">
          <button aria-pressed={!layer} onClick={() => setChosen(null)}>
            The whole widget
          </button>
          {[...layers].reverse().map((l) => (
            <button key={l.id} aria-pressed={l.id === chosen} onClick={() => setChosen(l.id)}>
              {label(l)}
            </button>
          ))}
        </div>
      </nav>

      <div id="canvas" ref={area} onPointerDown={grab}>
        {props.image && <img className="behind" alt="" src={convertFileSrc(props.image)} />}
        <div ref={node}>
          <div className="body" />
        </div>
        <div ref={(g) => void (guides.current[0] = g)} className="line x" hidden />
        <div ref={(g) => void (guides.current[1] = g)} className="line y" hidden />
        <div ref={frame} className="chosen" hidden>
          <i data-grip="" title="Drag to resize. Hold Shift to keep the shape" />
        </div>
      </div>

      <aside aria-label="Settings" key={chosen}>
        {!layers.length && (
          <div className="field">
            <span>Start from an example</span>
            <div className="places two">
              {EXAMPLES.slice(1).map(([name, example]) => (
                <button key={name} onClick={() => onChange(fromExample(example))}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
        {layer ? (
          <>
            <h1 data-tauri-drag-region>{LAYERS[layer.kind].name}</h1>
            {[...LAYERS[layer.kind].fields, ...PLACE].map((f) =>
              input(f, layer, (key, value) => patch(layer.id, { [key]: value }, `${layer.id} ${key}`)),
            )}
            <div className="places two">
              <button onClick={() => move(layer.id, 1)}>Forward</button>
              <button onClick={() => move(layer.id, -1)}>Backward</button>
              <button
                onClick={() => {
                  const copy = { ...layer, id: crypto.randomUUID(), x: layer.x + 0.5, y: layer.y + 0.5 };
                  setLayers([...layers, copy]);
                  setChosen(copy.id);
                }}
              >
                Copy
              </button>
              <button className="danger" onClick={() => remove(layer.id)}>
                Remove
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 data-tauri-drag-region>The whole widget</h1>
            {WHOLE.map((f) => input(f, cfg, (key, value) => onChange({ [key]: value }, `${widget.id} ${key}`)))}
          </>
        )}
      </aside>
    </main>
  );
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A picture as text, small enough to share. */
async function packPicture(path: string): Promise<string | undefined> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = convertFileSrc(path);
  await image.decode().catch(() => {});
  if (!image.naturalWidth) return undefined;
  const by = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = Object.assign(document.createElement("canvas"), {
    width: Math.round(image.naturalWidth * by),
    height: Math.round(image.naturalHeight * by),
  });
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.88);
}

/** Put a picture from a file on this PC. It is drawn again, so only a real picture gets through. */
async function unpackPicture(data: string): Promise<string> {
  if (!/^data:image\/(webp|png|jpeg);base64,/.test(data)) return "";
  const image = new Image();
  image.src = data;
  await image.decode();
  const by = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = Object.assign(document.createElement("canvas"), {
    width: Math.max(1, Math.round(image.naturalWidth * by)),
    height: Math.max(1, Math.round(image.naturalHeight * by)),
  });
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.9));
  return blob ? api.keepPicture([...new Uint8Array(await blob.arrayBuffer())]) : "";
}
