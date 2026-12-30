// How wallpapers are spread over the screens, and the visualizers, which have a tab of their own.
import type { CSSProperties } from "react";
import type { Item, Screen, Spread } from "./api";
import { Chips } from "./ui";

/** Choose between a wallpaper per screen and one for all of them. */
export function SpreadChoice(props: {
  screens: number;
  value: Spread;
  busy: boolean;
  onPick: (to: Spread) => void;
}) {
  if (props.screens < 2) return null;
  const all = props.screens === 2 ? "both" : "all";
  return (
    <div
      className="spread"
      data-hint="Wallpaper Engine restarts to change this, so your wallpaper is gone for a few seconds."
      aria-busy={props.busy}
    >
      <Chips
        label="Wallpapers on your screens"
        options={[
          ["each", "One per screen"],
          ["stretch", `Stretched over ${all}`],
          ["same", `Same on ${all}`],
        ]}
        value={props.value}
        onPick={(to) => !props.busy && to !== props.value && props.onPick(to)}
      />
    </div>
  );
}

/** The part of a stretched picture that is on this screen. */
export function partOf(screen: Screen, all: Screen[]): CSSProperties {
  const left = Math.min(...all.map((s) => s.x));
  const top = Math.min(...all.map((s) => s.y));
  const width = Math.max(...all.map((s) => s.x + s.width)) - left;
  const height = Math.max(...all.map((s) => s.y + s.height)) - top;
  const share = (part: number, whole: number) => `${(part / whole) * 100}%`;
  return {
    inset: "auto",
    maxWidth: "none",
    left: share(left - screen.x, screen.width),
    top: share(top - screen.y, screen.height),
    width: share(width, screen.width),
    height: share(height, screen.height),
  };
}

/** The visualizer wallpapers the app makes itself. */
export const isVisualizer = (item: Item) => item.id.startsWith("mine/widgetengine-");

export type Kind = "walls" | "visualizers";

/** Your wallpapers, or the visualizers. */
export function KindTabs(props: { walls: string; value: Kind; onPick: (kind: Kind) => void }) {
  return (
    <Chips
      label="Kind of wallpapers"
      options={[
        ["walls", props.walls],
        ["visualizers", "Visualizers"],
      ]}
      value={props.value}
      onPick={props.onPick}
    />
  );
}
