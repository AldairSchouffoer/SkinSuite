// Making a widget and finding room for it. The main window and the desktop both use this.
import type { WidgetConfig } from "../api";
import type { Stage } from "./stage.js";
import { LOOK, WIDGETS } from "./widgets.js";

export const newConfig = (kind: string): WidgetConfig => ({
  ...LOOK,
  ...structuredClone(WIDGETS[kind].defaults),
});

/** Put a new widget on a free place and select it. Returns its id. */
export function addWidget(
  stage: Stage,
  type: string,
  cfg = newConfig(type),
  /** Where its middle goes, in pixels of the screen. Left out, it finds a free place. */
  middle?: [number, number],
): string {
  const widget = { id: crypto.randomUUID(), type, x: 0, y: 0, cfg };
  stage.set([...stage.widgets, widget]);
  if (middle) {
    const { offsetWidth: w, offsetHeight: h } = stage.nodes.get(widget.id)!;
    const keep = (at: number, size: number, total: number) => Math.max(0, Math.min(at - size / 2, total - size)) / total;
    [widget.x, widget.y] = [keep(middle[0], w, stage.width), keep(middle[1], h, stage.height)];
  } else [widget.x, widget.y] = freeSpot(stage, widget.id);
  stage.draw();
  return widget.id;
}

/** The first place where a new widget overlaps nothing, as fractions of the screen. */
function freeSpot(stage: Stage, id: string): [number, number] {
  const node = stage.nodes.get(id)!;
  const { width: W, height: H } = stage;
  const [w, h, m] = [node.offsetWidth, node.offsetHeight, Math.round(H * 0.04)];
  const others = [...stage.nodes].filter(([other]) => other !== id).map(([, n]) => n);
  const free = ([x, y]: number[]) =>
    others.every(
      (o) =>
        x + w + 12 < o.offsetLeft ||
        o.offsetLeft + o.offsetWidth + 12 < x ||
        y + h + 12 < o.offsetTop ||
        o.offsetTop + o.offsetHeight + 12 < y,
    );
  const [right, bottom, middle] = [W - w - m, H - h - m, (W - w) / 2];
  // Try the corners and centre before stepping down the screen.
  const spots = [[m, m], [right, m], [m, bottom], [right, bottom], [middle, m], [middle, bottom]];
  for (let y = m; y < H - h; y += 40) for (const x of [m, middle, right]) spots.push([x, y]);
  const [x, y] = spots.find(free) ?? [middle, (H - h) / 2];
  return [Math.max(0, x) / W, Math.max(0, y) / H];
}
