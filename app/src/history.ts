// Undo and redo for widgets, kept apart for each screen and set.
import type { Widget } from "./api";

type Steps = { past: string[]; future: string[] };

/** The same text for the same widgets, whatever order the keys are in. */
const toText = (widgets: Widget[]) =>
  JSON.stringify(widgets, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

export class History {
  private steps = new Map<string, Steps>();
  /** Which screen and set the steps are for. */
  key = "";
  private now = "[]";
  private last = { group: "", at: 0 };

  private get current(): Steps {
    let steps = this.steps.get(this.key);
    if (!steps) this.steps.set(this.key, (steps = { past: [], future: [] }));
    return steps;
  }

  /** Switch to what is on the screen now. Changes made on the desktop become a step too. */
  open(key: string, widgets: Widget[]) {
    if (key === this.key) return this.record(widgets);
    this.key = key;
    this.now = toText(widgets);
    this.last.group = "";
  }

  record(widgets: Widget[], group = "") {
    const text = toText(widgets);
    if (text === this.now) return;
    const steps = this.current;
    const at = Date.now();
    const together = group && group === this.last.group && at - this.last.at < 1000;
    if (!together) steps.past.push(this.now);
    if (steps.past.length > 100) steps.past.shift();
    steps.future = [];
    this.now = text;
    this.last = { group, at };
  }

  get canUndo() {
    return this.current.past.length > 0;
  }
  get canRedo() {
    return this.current.future.length > 0;
  }

  /** The widgets to show after going back or forward, or null if there are none. */
  step(direction: "undo" | "redo"): Widget[] | null {
    const { past, future } = this.current;
    const [from, to] = direction === "undo" ? [past, future] : [future, past];
    const text = from.pop();
    if (text === undefined) return null;
    to.push(this.now);
    this.now = text;
    this.last.group = "";
    return JSON.parse(text);
  }
}
