// Small pieces shared by the panels.
import { useEffect, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";

export function Chips<T extends string | number | boolean>(props: {
  id?: string;
  label: string;
  options: [T, string][];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div id={props.id} className="chips" role="group" aria-label={props.label}>
      {props.options.map(([value, label]) => (
        <button
          key={String(value)}
          type="button"
          aria-pressed={value === props.value}
          onClick={() => props.onPick(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Switch(props: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  /** Shown when the pointer stays on it. */
  hint?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="switch" data-hint={props.hint}>
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <i />
      <span>{props.label}</span>
    </label>
  );
}

/** A dialog that is open for as long as it is rendered. */
export function Dialog(props: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} aria-label={props.title} onClose={props.onClose}>
      <h2>{props.title}</h2>
      {props.children}
      <div className="actions">
        <button className="primary" onClick={() => ref.current?.close()}>
          Done
        </button>
      </div>
    </dialog>
  );
}

/** Change the page with a short animation. The screen you edit grows into the editor. */
export function glide(change: () => void) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return change();
  // A next change before this one is done just skips the rest of it.
  document.startViewTransition(() => flushSync(change)).ready.catch(() => {});
}

const ICONS = {
  sets: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17v.1",
  settings: "M4 7h10M18 7h2M4 17h4M12 17h8M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  light: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  dark: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
};

/** A button that is only a picture, with its name for screen readers and on hover. */
export function IconButton(props: { name: keyof typeof ICONS; label: string; hint?: string; onClick: () => void }) {
  return (
    <button className="plain icon" aria-label={props.label} data-hint={props.hint ?? props.label} onClick={props.onClick}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[props.name]} />
      </svg>
    </button>
  );
}

/** Turns the sound of all wallpapers off and on. */
export function Mute(props: { muted: boolean; onChange: (muted: boolean) => void }) {
  return (
    <button className="mute" data-hint="Turns the sound of all wallpapers off or on." aria-pressed={props.muted} onClick={() => props.onChange(!props.muted)}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor" />
        {props.muted ? <path d="M16 9.500l5 5M21 9.500l-5 5" /> : <path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" />}
      </svg>
      {props.muted ? "Muted" : "Mute"}
    </button>
  );
}

/** Says what a button does when the pointer rests on it, or the keyboard is on it. From `data-hint`. */
export function Hints() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer = 0;
    let on: Element | null = null;
    const hide = () => {
      clearTimeout(timer);
      if (box.current?.matches(":popover-open")) box.current.hidePopover();
    };
    const show = () => {
      const tip = box.current!;
      if (!on?.isConnected) return;
      tip.textContent = on.getAttribute("data-hint");
      tip.showPopover();
      const at = on.getBoundingClientRect();
      const [w, h] = [tip.offsetWidth, tip.offsetHeight];
      const below = at.bottom + 8 + h < innerHeight;
      tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.left + at.width / 2 - w / 2))}px`;
      tip.style.top = `${below ? at.bottom + 8 : at.top - h - 8}px`;
    };
    const look = (e: Event) => {
      const found = (e.target as Element).closest?.("[data-hint]") ?? null;
      if (e.type === "focusin" && !found?.matches(":focus-visible")) return;
      if (found === on) return;
      hide();
      if ((on = found)) timer = window.setTimeout(show, 450);
    };
    const press = () => hide();
    addEventListener("pointerover", look);
    addEventListener("focusin", look);
    addEventListener("pointerdown", press, true);
    addEventListener("keydown", press, true);
    addEventListener("scroll", press, true);
    return () => {
      hide();
      removeEventListener("pointerover", look);
      removeEventListener("focusin", look);
      removeEventListener("pointerdown", press, true);
      removeEventListener("keydown", press, true);
      removeEventListener("scroll", press, true);
    };
  }, []);
  return <div id="hint-box" role="tooltip" popover="manual" ref={box} />;
}

/** Scroll bars only show while something scrolls, or when the pointer is close to one. */
export function quietBars() {
  const timers = new Map<HTMLElement, number>();
  const root = document.documentElement;
  addEventListener(
    "scroll",
    (e) => {
      const box = e.target instanceof HTMLElement ? e.target : root;
      box.dataset.scrolls = "";
      clearTimeout(timers.get(box));
      timers.set(box, window.setTimeout(() => delete box.dataset.scrolls, 900));
    },
    true,
  );
  let near: HTMLElement | null = null;
  const close = (box: HTMLElement, x: number, y: number) => {
    const at = box === root ? { right: innerWidth, bottom: innerHeight } : box.getBoundingClientRect();
    return (
      (box.scrollHeight > box.clientHeight + 1 && at.right - x < 28) ||
      (box.scrollWidth > box.clientWidth + 1 && at.bottom - y < 28)
    );
  };
  addEventListener("pointermove", (e) => {
    let box = e.target instanceof HTMLElement ? e.target : null;
    while (box && !(close(box, e.clientX, e.clientY) && (box === root || /auto|scroll/.test(getComputedStyle(box).overflow)))) box = box.parentElement;
    if (box === near) return;
    if (near) delete near.dataset.near;
    if ((near = box)) near.dataset.near = "";
  });
}
