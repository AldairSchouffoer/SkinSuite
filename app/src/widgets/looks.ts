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

/** Give a widget a style, with the font and colours that belong to it. */
export function setLook(cfg: WidgetConfig, id: string) {
  const { font, color, accent } = find(id) ?? LOOKS[0];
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
