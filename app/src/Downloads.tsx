// Wallpapers being downloaded. They go on while you look at other pages.
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";
import { api, type Found } from "./api";

type Download = {
  title: string;
  /** Bytes. The total is 0 until Steam knows it. */
  done: number;
  total: number;
  stopping?: boolean;
  error?: string;
};

let all: Record<string, Download> = {};
const listeners = new Set<() => void>();
const set = (id: string, change: Partial<Download> | null) => {
  const { [id]: old, ...rest } = all;
  if (change) all = { ...all, [id]: { ...(old ?? { title: "", done: 0, total: 0 }), ...change } };
  else all = rest;
  listeners.forEach((tell) => tell());
};

void listen<[string, number, number]>("download", ({ payload: [id, done, total] }) => {
  if (all[id]) set(id, { done, total });
});

export const useDownloads = () =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => void listeners.delete(tell);
    },
    () => all,
  );

/** `onAdded` runs before the download leaves the list. */
export async function download(item: Found, onAdded: () => Promise<void>) {
  set(item.id, { title: item.title, done: 0, total: 0, stopping: false, error: undefined });
  try {
    if (await api.downloadWallpaper(item.id)) await onAdded();
    set(item.id, null);
  } catch (e) {
    set(item.id, { error: String(e) });
  }
}

const size = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;

export function Downloads() {
  const active = Object.entries(useDownloads()).filter(([, d]) => d.error === undefined);
  if (!active.length) return null;
  return (
    <section id="downloads" aria-label="Downloads">
      {active.map(([id, { title, done, total, stopping }]) => (
        <div key={id}>
          <b>{title}</b>
          <button
            className="link"
            aria-label={`Cancel ${title}`}
            disabled={stopping}
            onClick={() => {
              set(id, { stopping: true });
              void api.cancelDownload(id);
            }}
          >
            Cancel
          </button>
          <progress aria-label={title} max={total || undefined} value={total ? done : undefined} />
          <small>
            {stopping
              ? "Stopping…"
              : total
                ? `${size(done)} of ${size(total)}, ${Math.floor((done / total) * 100)}%`
                : "Waiting for Steam…"}
          </small>
        </div>
      ))}
    </section>
  );
}
