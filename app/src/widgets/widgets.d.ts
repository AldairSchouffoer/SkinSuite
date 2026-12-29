import type { LiveData, Widget, WidgetConfig } from "../api";

export type Field = {
  key: string;
  label: string;
  type:
    | "toggle" | "choice" | "range" | "color" | "area" | "zone"
    | "select" | "time" | "emoji" | "photos" | "font" | "shortcuts" | "tasks" | "date" | "text"
    /** Text with live values in it, and one picture. Both only in widgets you make. */
    | "live" | "picture";
  options?: [string, string][];
  min?: number;
  max?: number;
  placeholder?: string;
  step?: number;
  /** Shown until it is set, for what a style decides otherwise. */
  start?: unknown;
  /** What a range counts in, such as %. */
  unit?: string;
  /** What an empty "zone" means. */
  none?: string;
  /** Whether the setting does anything now. */
  when?: (config: WidgetConfig) => boolean;
};

export type WidgetKind = {
  name: string;
  group: string;
  defaults: Record<string, unknown>;
  fields: Field[];
  /** Its content moves along with its width and height, instead of stretching. */
  flow?: boolean;
  /** A background that comes from what the widget shows. */
  back?(config: WidgetConfig, data: LiveData): string | null;
  /** An accent color that comes from what the widget shows. */
  accent?(config: WidgetConfig, data: LiveData): string | null;
  /** Handles a button on the widget by changing its settings. */
  act?(config: WidgetConfig, what: string, now: Date): void;
  /** Other kinds whose live data it also uses. */
  needs?(config: WidgetConfig): string[];
  /** Called every second while it is on the desktop and can be seen. */
  alive?(body: Element): void;
  /** Handles a click that changes nothing. */
  play?(button: Element): void;
  /** Milliseconds until it shows something else, when that is within a second. */
  due?(config: WidgetConfig, data: LiveData, now: Date): number;
  html(config: WidgetConfig, data: LiveData, now: Date): string;
};

export const FONTS: Record<string, [family: string, label: string]>;
export function isColor(color: unknown): boolean;
export function familyOf(font: unknown): string;
export function pickNow(count: number, minutes: string | number, now: Date): number;
export function full(widget: Pick<Widget, "type" | "cfg">): WidgetConfig;
export function upgrade(widget: Widget): void;
export const LOOK: Record<string, unknown>;
export const ZONES: string[];
export function nameOf(widget: Pick<Widget, "type" | "cfg">): string;
export function uses(widget: Pick<Widget, "type" | "cfg">): string[];
export const WIDGETS: Record<string, WidgetKind>;
