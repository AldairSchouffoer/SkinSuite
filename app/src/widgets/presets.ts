// Ready-made looks for each widget. A preset only holds settings, never what
// someone wrote, their pictures or a script, so it is safe to share.
import type { Widget, WidgetConfig } from "../api";
import { BACK_FIELDS, FILL_FIELDS, SIZE_FIELDS, TEXT_FIELDS } from "./fields";
import { LOOKS, lookOf, setLook } from "./looks";
import { newConfig } from "./new";
import { isColor, WIDGETS, type Field } from "./widgets.js";

export type Preset = { type: string; name: string; cfg: WidgetConfig };

/** Kinds of settings that are about what a widget shows. */
export const CONTENT = new Set<Field["type"]>(["text", "area", "date", "time", "emoji", "photos", "shortcuts", "tasks", "zone", "live", "picture"]);
/** The other settings that aren't about its look. */
const OTHERS = new Set(["minutes", "every", "order", "shift", "monday", "hours", "url"]);
/** Its own place, size and turn also stay. */
const KEPT = ["scale", "wide", "high", "turn"];

const COMMON: Field[] = [
  { key: "color", label: "", type: "color" },
  { key: "accent", label: "", type: "color" },
  { key: "follow", label: "", type: "toggle" },
  ...TEXT_FIELDS,
  ...FILL_FIELDS,
  ...BACK_FIELDS,
  ...SIZE_FIELDS.filter((f) => f.key === "opacity"),
];
const looksOf = (type: string) => [...COMMON, ...WIDGETS[type].fields.filter((f) => !CONTENT.has(f.type) && !OTHERS.has(f.key))];

/** Whether a setting can have this value. Files come from anyone. */
function fits(field: Field, value: unknown) {
  switch (field.type) {
    case "toggle":
      return typeof value === "boolean";
    case "range":
      return typeof value === "number" && value >= field.min! && value <= field.max!;
    case "color":
      return isColor(value);
    case "font":
      return typeof value === "string" && value.length < 80;
    case "choice":
    case "select":
      return field.options!.some(([option]) => option === value);
    default:
      return false;
  }
}
const allowed = (type: string, cfg: WidgetConfig): WidgetConfig =>
  Object.fromEntries([
    ...(LOOKS.some((l) => l.id === cfg.look) ? [["look", cfg.look]] : []),
    ...looksOf(type).filter((f) => fits(f, cfg[f.key])).map((f) => [f.key, cfg[f.key]]),
  ]);

/** The settings of a widget with the look of a preset, and what it shows, its size and its place as they were. */
export function withPreset(widget: Pick<Widget, "type" | "cfg">, preset: Preset): WidgetConfig {
  const cfg = newConfig(widget.type);
  setLook(cfg, String(preset.cfg.look ?? "plain"));
  Object.assign(cfg, allowed(widget.type, preset.cfg));
  const looks = new Set(["look", "panel", ...looksOf(widget.type).map((f) => f.key)]);
  for (const [key, value] of Object.entries(widget.cfg)) if (!looks.has(key) || KEPT.includes(key)) cfg[key] = value;
  return cfg;
}

/** The look of a widget as a preset. */
export const writePreset = (widget: Pick<Widget, "type" | "cfg">, name: string): Preset => ({
  type: widget.type,
  name,
  cfg: allowed(widget.type, { ...newConfig(widget.type), ...widget.cfg, look: lookOf(widget.cfg).id }),
});

/** A preset from a file, with only what is known in it. */
export function readPreset(text: string): Preset | null {
  try {
    const { type, name, cfg } = JSON.parse(text);
    if (typeof type !== "string" || !Object.hasOwn(PRESETS, type) || typeof name !== "string" || !name.trim() || typeof cfg !== "object" || !cfg) return null;
    return { type, name: name.trim().slice(0, 40), cfg: allowed(type, cfg) };
  } catch {
    return null;
  }
}

// ---------- the ones that come with the app ----------

type Ready = [name: string, cfg: WidgetConfig];
const LILAC = { back: "gradient", backColor: "#3a2c86", backColor2: "#b8457e", backTurn: 135, corner: 5, pad: 12 };
const OCEAN = { back: "gradient", backColor: "#123a5c", backColor2: "#1f8a86", backTurn: 120, corner: 5, pad: 12 };
const EMBER = { back: "gradient", backColor: "#4a1420", backColor2: "#d0622f", backTurn: 140, corner: 5, pad: 12 };
const SMOKE = { back: "color", backColor: "#0e1013", backSee: 55, corner: 5, pad: 12 };
const PAPER = { look: "light", corner: 5 };
const NEON = { shadow: "glow", color: "#fdeaff", accent: "#ff4fd8" };
const WALL = { follow: true };

const READY: Record<string, Ready[]> = {
  clock: [
    ["Big and light", { style: "line", weight: 300, dateStyle: "long" }],
    ["Tall stack", { style: "stack", font: "barlow", weight: 700, dateStyle: "short", ...WALL }],
    ["Flip cards", { look: "flip", style: "cards", date: false }],
    ["Ring", { style: "ring", date: false, ...WALL }],
    ["In words", { style: "words", font: "fraunces", align: "center", dateStyle: "weekday" }],
    ["Neon", { style: "line", date: false, weight: 600, ...NEON }],
    ["Lilac", { style: "line", dateStyle: "short", weight: 600, ...LILAC }],
    ["Terminal", { look: "terminal", style: "line", seconds: true, dateStyle: "numbers" }],
  ],
  analog: [
    ["Classic", { face: "marks", hands: "round" }],
    ["Roman", { face: "roman", hands: "pointed", font: "fraunces", fill: 45 }],
    ["Bare", { face: "bare", hands: "thin", rim: false, fill: 0 }],
    ["Dots", { face: "dots", hands: "wide", fill: 0, ...WALL }],
    ["Numbers", { face: "numbers", hands: "wide", font: "barlow", fill: 70, rim: false }],
    ["Neon", { face: "dots", hands: "thin", fill: 0, ...NEON }],
  ],
  date: [
    ["Simple", { layout: "side" }],
    ["Calendar page", { layout: "tear" }],
    ["Tall", { layout: "stack", font: "barlow", weight: 700, ...WALL }],
    ["Classic", { layout: "side", font: "fraunces", year: false }],
    ["Ocean", { layout: "stack", year: false, ...OCEAN }],
    ["Notebook", { look: "notebook", layout: "side" }],
  ],
  calendar: [
    ["Dark", { look: "dark", mark: "round" }],
    ["Clear", { look: "plain", mark: "square", weekend: true, ...WALL }],
    ["Glass", { look: "glass", mark: "round" }],
    ["Light", { ...PAPER, mark: "round", weekend: true }],
    ["Lilac", { mark: "square", ...LILAC }],
    ["Notebook", { look: "notebook", mark: "text" }],
  ],
  zones: [
    ["Dark", { look: "dark" }],
    ["Side by side", { look: "plain", across: true }],
    ["Flip board", { look: "flip", across: true, day: false }],
    ["Glass", { look: "glass", day: false }],
    ["Terminal", { look: "terminal" }],
    ["Ocean", { ...OCEAN }],
  ],
  countdown: [
    ["Simple", { layout: "side" }],
    ["Down to the second", { exact: true, font: "barlow", ...SMOKE }],
    ["Poster", { look: "poster", layout: "stack" }],
    ["Ember", { layout: "side", weight: 600, ...EMBER }],
    ["Classic", { layout: "stack", font: "fraunces" }],
    ["Neon", { exact: true, ...NEON }],
  ],
  progress: [
    ["Bars", { look: "dark", shape: "bars" }],
    ["Rings", { look: "plain", shape: "rings", ...WALL }],
    ["Glass rings", { look: "glass", shape: "rings", week: true }],
    ["Only the year", { look: "plain", shape: "bars", day: false, month: false }],
    ["Pocket", { look: "lcd", shape: "bars" }],
    ["Light", { ...PAPER, shape: "bars", week: true }],
  ],
  timer: [
    ["Ring", { look: "dark", shape: "ring" }],
    ["Only numbers", { look: "plain", shape: "text", font: "barlow" }],
    ["Glass", { look: "glass", shape: "ring" }],
    ["Ember", { shape: "ring", ...EMBER, accent: "#ffd9a8" }],
    ["Pocket", { look: "lcd", shape: "text" }],
    ["Light", { ...PAPER, shape: "ring" }],
  ],
  moon: [
    ["With its name", { name: true }],
    ["Only the moon", { name: false }],
    ["Moonlight", { name: false, color: "#fff4d6", accent: "#ffdf9a", shadow: "glow" }],
    ["Night sky", { name: true, font: "fraunces", back: "gradient", backColor: "#0c1030", backColor2: "#33296b", corner: 5, pad: 14 }],
  ],
  weather: [
    ["Wide", { layout: "wide" }],
    ["Just the temperature", { layout: "small" }],
    ["Tall", { layout: "tall", ...SMOKE }],
    ["Sky", { layout: "wide", back: "gradient", backColor: "#2f6fb0", backColor2: "#7db3dc", backTurn: 180, corner: 5, pad: 12, accent: "#ffe08a" }],
    ["Glass", { look: "glass", layout: "wide" }],
    ["Light", { ...PAPER, layout: "tall" }],
  ],
  forecast: [
    ["Dark", { look: "dark", layout: "row" }],
    ["Clear", { look: "plain", layout: "row", ...WALL }],
    ["List with rain", { look: "glass", layout: "list", rain: true }],
    ["Sky", { layout: "row", back: "gradient", backColor: "#2f6fb0", backColor2: "#7db3dc", backTurn: 180, corner: 5, pad: 12, accent: "#ffe08a" }],
    ["Light", { ...PAPER, layout: "row" }],
    ["Terminal", { look: "terminal", layout: "list" }],
  ],
  sun: [
    ["With times", { times: true }],
    ["Only the arc", { times: false, ...WALL }],
    ["Dawn", { times: true, back: "gradient", backColor: "#3b2a63", backColor2: "#e08a5b", backTurn: 180, corner: 5, pad: 13, accent: "#ffe2a0" }],
    ["Dark", { look: "dark", times: true }],
  ],
  media: [
    ["Cover and blur", { look: "dark", layout: "wide", behind: "blur" }],
    ["Clean", { look: "plain", layout: "wide", behind: "off", keys: "hover" }],
    ["Poster", { look: "dark", layout: "poster", keys: "hover", viz: "bars", vizSee: 35 }],
    ["Record", { look: "dark", layout: "tall", shape: "record", behind: "color", glow: true }],
    ["One line", { look: "dark", layout: "slim", behind: "color", viz: "line", vizSee: 40 }],
    ["Party", { look: "dark", layout: "wide", behind: "color", viz: "mirror", vizSee: 45, vizHigh: 90, glow: true }],
    ["Only the words", { look: "plain", layout: "wide", cover: false, behind: "off", keys: "off", open: "off", volume: "off", times: false, font: "barlow" }],
    ["Light", { ...PAPER, layout: "wide", behind: "off" }],
  ],
  lyrics: [
    ["Two lines", { look: "plain", before: 0, after: 1, shadow: "soft" }],
    ["One big line", { look: "plain", before: 0, after: 0, weight: 700, shadow: "strong" }],
    ["Whole verse", { look: "glass", before: 1, after: 3, align: "left" }],
    ["Karaoke", { look: "plain", before: 0, after: 1, align: "center", font: "barlow", caps: true, ...NEON }],
    ["Songbook", { look: "notebook", before: 1, after: 2, align: "left" }],
    ["Film", { look: "plain", before: 0, after: 0, font: "fraunces", italic: true, shadow: "soft" }],
  ],
  system: [
    ["Bars", { look: "dark", shape: "bars" }],
    ["Rings", { look: "plain", shape: "rings", ...WALL }],
    ["Glass rings", { look: "glass", shape: "rings" }],
    ["Terminal", { look: "terminal", shape: "bars" }],
    ["Pocket", { look: "lcd", shape: "bars" }],
    ["Ocean", { shape: "rings", ...OCEAN }],
  ],
  shortcuts: [
    ["Dark", { look: "dark" }],
    ["Only icons", { look: "plain", names: false }],
    ["Dock", { look: "glass", names: false, across: 12, icons: 120 }],
    ["Column", { look: "dark", names: false, across: 1 }],
    ["Large", { look: "plain", names: true, icons: 180, across: 4 }],
    ["Light", { ...PAPER }],
  ],
  games: [
    ["Covers", { look: "dark", shape: "covers" }],
    ["Shelf", { look: "plain", shape: "covers", count: 6, across: 6 }],
    ["Wall", { look: "plain", shape: "covers", count: 12, across: 4 }],
    ["List", { look: "glass", shape: "list", count: 6 }],
    ["Last one", { look: "plain", shape: "covers", count: 1, across: 1 }],
    ["Column", { look: "dark", shape: "covers", count: 4, across: 1 }],
  ],
  note: [
    ["Handwritten", { look: "plain", font: "caveat" }],
    ["Notebook", { look: "notebook" }],
    ["Yellow note", { look: "plain", font: "caveat", color: "#3a2f0b", back: "color", backColor: "#ffe27a", corner: 1, pad: 14, shadow: "soft" }],
    ["Clean", { look: "dark", font: "outfit" }],
    ["Poster", { look: "poster", align: "center" }],
    ["Classic", { look: "plain", font: "fraunces", italic: true }],
  ],
  greeting: [
    ["Simple", { look: "plain" }],
    ["Classic", { look: "plain", font: "fraunces", align: "center" }],
    ["Handwritten", { look: "plain", font: "caveat", date: false }],
    ["Tall", { look: "plain", font: "barlow", weight: 700, caps: true, ...WALL }],
    ["Lilac", { ...LILAC }],
    ["Light", { ...PAPER }],
  ],
  quote: [
    ["Classic", { look: "plain", font: "fraunces", italic: true }],
    ["Handwritten", { look: "plain", font: "caveat" }],
    ["Magazine", { look: "magazine", align: "center" }],
    ["Clean", { look: "dark" }],
    ["Notebook", { look: "notebook" }],
    ["Terminal", { look: "terminal" }],
  ],
  sticker: [
    ["Still", { motion: "none" }],
    ["Sticker", { motion: "none", edge: true }],
    ["Floating", { motion: "float" }],
    ["Wiggling", { motion: "wiggle", edge: true }],
  ],
  habits: [
    ["A week", { look: "dark", layout: "week" }],
    ["Clear", { look: "plain", layout: "week", ...WALL }],
    ["Five weeks", { look: "glass", layout: "month" }],
    ["Only today", { look: "plain", layout: "today" }],
    ["Notebook", { look: "notebook", layout: "week" }],
    ["Ocean", { layout: "week", ...OCEAN, accent: "#ffd98a" }],
  ],
  pet: [
    ["Ginger cat", { animal: "cat", fur: "#f2a65a", accent: "#e8697d" }],
    ["Black cat", { animal: "cat", fur: "#4a4757", accent: "#f2a3b3" }],
    ["Dog", { animal: "dog", fur: "#c98f5e", accent: "#ef7d86" }],
    ["Bunny", { animal: "bunny", fur: "#f1e8e2", accent: "#f09ab0" }],
    ["Duck", { animal: "duck", fur: "#ffd64f", accent: "#ff8f3a" }],
    ["Ghost", { animal: "ghost", fur: "#f4f3fb", accent: "#a99bf0" }],
    ["Slime", { animal: "slime", fur: "#7bd88f", accent: "#ff9fb0" }],
    ["Robot", { animal: "robot", fur: "#a9b7c9", accent: "#7ff0ff" }],
  ],
  todo: [
    ["Dark", { look: "dark" }],
    ["Clear", { look: "plain", ...WALL }],
    ["Notebook", { look: "notebook" }],
    ["Glass", { look: "glass", hide: true }],
    ["Light", { ...PAPER }],
    ["Yellow note", { look: "plain", font: "caveat", color: "#3a2f0b", accent: "#b06a00", back: "color", backColor: "#ffe27a", corner: 1, pad: 14, shadow: "soft" }],
  ],
  photo: [
    ["As it is", { shape: "own", round: 2 }],
    ["Framed", { shape: "square", frame: true, round: 0 }],
    ["Circle", { shape: "circle", width: 12 }],
    ["Black and white", { shape: "tall", filter: "gray", round: 2 }],
    ["Wide and warm", { shape: "wide", filter: "warm", round: 2 }],
    ["Old photo", { shape: "square", frame: true, round: 0, filter: "faded" }],
  ],
};

export const PRESETS: Record<string, Preset[]> = Object.fromEntries(
  Object.entries(READY).map(([type, all]) => [type, all.map(([name, cfg]) => ({ type, name, cfg }))]),
);
