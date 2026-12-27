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
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="switch">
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

/** Turns the sound of all wallpapers off and on. */
export function Mute(props: { muted: boolean; onChange: (muted: boolean) => void }) {
  return (
    <button className="mute" aria-pressed={props.muted} onClick={() => props.onChange(!props.muted)}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor" />
        {props.muted ? <path d="M16 9.500l5 5M21 9.500l-5 5" /> : <path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" />}
      </svg>
      {props.muted ? "Muted" : "Mute"}
    </button>
  );
}
