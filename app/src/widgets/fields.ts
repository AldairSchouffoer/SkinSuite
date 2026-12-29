// The settings every widget has, whatever it shows.
import type { WidgetConfig } from "../api";
import type { Field } from "./widgets.js";

export const TEXT_FIELDS: Field[] = [
  { key: "font", label: "Font", type: "font" },
  { key: "weight", label: "Thickness", type: "range", min: 100, max: 900, step: 100, start: 500 },
  { key: "spacing", label: "Space between letters", type: "range", min: -10, max: 40, start: 0 },
  { key: "italic", label: "Italic", type: "toggle" },
  { key: "caps", label: "Capitals", type: "toggle" },
];
export const filled = (c: WidgetConfig) => c.back === "color" || c.back === "gradient";
/** What is behind a widget. */
export const FILL_FIELDS: Field[] = [
  {
    key: "back",
    label: "Background",
    type: "choice",
    options: [["style", "From the style"], ["none", "See-through"], ["color", "Color"], ["gradient", "Gradient"]],
    start: "style",
  },
  { key: "backColor", label: "Background color", type: "color", start: "#1b1c1f", when: filled },
  { key: "backColor2", label: "Second color", type: "color", start: "#5a3a8c", when: (c) => c.back === "gradient" },
  { key: "backTurn", label: "Direction", type: "range", min: 0, max: 360, start: 135, unit: "°", when: (c) => c.back === "gradient" },
  { key: "backSee", label: "Background strength", type: "range", min: 0, max: 100, start: 100, unit: "%", when: filled },
];
export const BACK_FIELDS: Field[] = [
  { key: "corner", label: "Round corners", type: "range", min: 0, max: 60, start: 4 },
  { key: "pad", label: "Space inside", type: "range", min: 0, max: 60, start: 11 },
  { key: "border", label: "Border", type: "range", min: 0, max: 20, start: 0 },
  { key: "borderColor", label: "Border color", type: "color", start: "#ffffff", when: (c) => !!c.border },
  {
    key: "shadow",
    label: "Shadow",
    type: "select",
    options: [["", "From the style"], ["none", "None"], ["soft", "Soft"], ["strong", "Strong"], ["glow", "Glow in the accent color"]],
    start: "",
  },
];
export const SIZE_FIELDS: Field[] = [
  { key: "scale", label: "Size", type: "range", min: 30, max: 500, unit: "%" },
  { key: "opacity", label: "Opacity", type: "range", min: 10, max: 100, unit: "%" },
  { key: "turn", label: "Turn", type: "range", min: -180, max: 180, unit: "°", start: 0 },
];
