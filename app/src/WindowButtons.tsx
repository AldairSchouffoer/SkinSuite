// Minimize, window size and close. The main window has no title bar from Windows.
import { getCurrentWindow } from "@tauri-apps/api/window";

export function WindowButtons() {
  const press = (what: "minimize" | "toggleMaximize" | "close") => void getCurrentWindow()[what]();
  return (
    <div id="window">
      <button aria-label="Minimize" onClick={() => press("minimize")}>
        <svg viewBox="0 0 10 10"><path d="M0 5.5h10" /></svg>
      </button>
      <button aria-label="Maximize or restore" onClick={() => press("toggleMaximize")}>
        <svg viewBox="0 0 10 10"><path d="M.5.5h9v9h-9z" /></svg>
      </button>
      <button className="close" aria-label="Close" onClick={() => press("close")}>
        <svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" /></svg>
      </button>
    </div>
  );
}
