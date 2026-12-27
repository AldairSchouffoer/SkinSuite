import type { LiveData, WidgetConfig } from "../api";

export type Field = {
  key: string;
  label: string;
  type:
    | "toggle" | "choice" | "range" | "color" | "area" | "zone"
    | "photo" | "shortcuts" | "tasks" | "date" | "text";
  options?: [string, string][];
  min?: number;
  max?: number;
  placeholder?: string;
};

export type WidgetKind = {
  name: string;
  group: string;
  defaults: Record<string, unknown>;
  fields: Field[];
  html(config: WidgetConfig, data: LiveData, now: Date): string;
};

export const FONTS: Record<string, [family: string, label: string]>;
export const LOOK: Record<string, unknown>;
export const ZONES: string[];
export const WIDGETS: Record<string, WidgetKind>;
