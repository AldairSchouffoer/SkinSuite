// The styles a widget can have, like Glass or Notebook. How each one looks is in looks.css.
import type { WidgetConfig } from "../api";
import looks from "./looks.json";

export type Look = {
  id: string;
  name: string;
  font: string;
  color: string;
  accent: string;
  scale: number;
};
export const LOOKS: Look[] = looks;

const find = (id: unknown) => LOOKS.find((l) => l.id === id);

/** The style of a widget. Widgets saved before there were styles have a `panel` instead. */
export const lookOf = (cfg: WidgetConfig): Look => find(cfg.look) ?? find(cfg.panel) ?? LOOKS[0];

/** What can be set on top of a style. */
export const OWN = [
  "weight", "italic", "caps", "spacing", "back", "backColor", "backSee",
  "corner", "pad", "border", "borderColor", "shadow", "follow",
];

/** Give a widget all of another one's style, but not its size or place. */
export function copyLook(to: WidgetConfig, from: WidgetConfig) {
  Object.assign(to, { look: lookOf(from).id, font: from.font, color: from.color, accent: from.accent });
  for (const key of OWN) {
    if (from[key] === undefined) delete to[key];
    else to[key] = from[key];
  }
}

/** Give a widget a style, with the font and colours that belong to it. */
export function setLook(cfg: WidgetConfig, id: string) {
  const { font, color, accent } = find(id) ?? LOOKS[0];
  for (const key of OWN) delete cfg[key];
  Object.assign(cfg, { look: id, font, color, accent });
}

/** The background of a style's button in the lists of styles. */
export const SWATCH: Record<string, string> = {
  plain: "transparent",
  dark: "#1b1c1f",
  light: "#ffffff",
  tint: "var(--tint, #33244f)",
  glass: "#3b5566",
  hairline: "#4b4c52",
  magazine: "#33104a",
  poster: "#ff6a45",
  flip: "#232529",
  terminal: "#14110b",
  lcd: "#b7c3a3",
  notebook: "#fffdf6",
};
