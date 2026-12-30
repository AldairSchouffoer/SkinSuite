import type { LiveData, Widget } from "../api";
import type { Wall } from "./wall";

type Options = {
  width: number;
  height: number;
  edit?: boolean;
  /** Quick changes with the same `group` belong together, like holding an arrow key. */
  onChange?: (widgets: Widget[], group?: string) => void;
  onSelect?: (id: string | null) => void;
  onCommand?: (name: "launch" | "remove" | "press" | "volume" | "seek", target: string) => void;
};

export class Stage {
  constructor(root: HTMLElement, options: Options);
  onChange?: Options["onChange"];
  onSelect?: Options["onSelect"];
  onCommand?: Options["onCommand"];
  widgets: Widget[];
  data: LiveData;
  nodes: Map<string, HTMLElement>;
  selected: string | null;
  wall?: Wall | null;
  edit: boolean;
  width: number;
  height: number;
  /** Pixels in this window for one on the screen. */
  zoom: number;
  /** The whole screen. */
  board: HTMLElement;
  resize(width: number, height: number, zoom: number): void;
  setEdit(on: boolean): void;
  set(widgets: Widget[]): void;
  setWall(wall: Wall | null): void;
  setData(data: LiveData): void;
  /** How loud it is now from low to high notes, for visualizers. */
  hear(bands: number[]): void;
  /** The pointer left the window. */
  away(): void;
  select(id: string | null): void;
  order(front: boolean): void;
  align(x: number | null, y: number | null): void;
  draw(): void;
  handleKey(event: KeyboardEvent): boolean;
}

export function styleWidget(node: HTMLElement, widget: Pick<Widget, "type" | "cfg">, screenHeight: number, data?: LiveData, wall?: Wall | null): void;
export function fill(body: HTMLElement, widget: Pick<Widget, "type" | "cfg">, data: LiveData, now: Date): void;
