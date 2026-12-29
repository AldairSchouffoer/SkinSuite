import type { LiveData, WidgetConfig } from "../api";
import type { Field } from "./widgets";

export type Layer = { id: string; kind: string; x: number; y: number; turn: number; see: number } & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type LayerKind = { name: string; start: Record<string, unknown>; fields: Field[] };
export const VALUES: Record<string, [name: string, read: (data: LiveData, now: Date) => string, from?: string]>;
export const LAYERS: Record<string, LayerKind>;
export function newLayer(kind: string, more?: object): Layer;
export function ownHtml(config: WidgetConfig, data: LiveData, now: Date): string;
export function ownUses(config: WidgetConfig): string[];
export const EXAMPLES: [name: string, config: WidgetConfig][];
export function fromExample(config: WidgetConfig): WidgetConfig;
export function readOwn(file: unknown): WidgetConfig | null;
export function writeOwn(config: WidgetConfig, layers: object[]): object;
