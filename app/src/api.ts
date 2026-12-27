import { invoke } from "@tauri-apps/api/core";

// ---------- wallpapers, skins, profiles and undo ----------

export type Item = {
  id: string;
  title: string;
  kind: string;
  preview: string | null;
  tags: string[];
  added: number | null;
};
export type Selection = Record<string, string[]>;
export type Profile = { name: string; items: Selection };
export type Outcome = { tool: string; error: string | null };
export type Tool = {
  id: string;
  name: string;
  installed: boolean;
  running: boolean;
  multiple: boolean;
  active: string[];
  error: string | null;
};
export type State = {
  tools: Tool[];
  profiles: Profile[];
  warnings: string[];
  undo: string | null;
  undo_count: number;
};

// ---------- widgets ----------

// Each kind of widget has its own settings, described by its fields.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type WidgetConfig = Record<string, any>;
export type Widget = { id: string; type: string; x: number; y: number; cfg: WidgetConfig };
export type Place = { name: string; region: string; lat: number; lon: number };
export type Settings = {
  place: Place | null;
  units: "c" | "f";
  hour12: boolean;
  visible: boolean;
  /** Changes in the editor go to the desktop right away. */
  live: boolean;
  screenMap: Record<number, number>;
};
export type Screen = { index: number; label: string; width: number; height: number };
export type View = {
  settings: Settings;
  screens: Screen[];
  showing: Record<number, string>;
  layouts: Record<number, { own: boolean; widgets: Widget[] }>;
  sets: { id: string; name: string }[];
  /** Id of the set on the desktop. */
  set: string;
};
export type Shortcut = { path: string; name: string };
/** What widgets draw besides their own settings. */
export type LiveData = {
  settings: Partial<Settings>;
  icons: Record<string, string>;
  weather?: unknown;
  weatherError?: string | null;
  sys?: unknown;
  sample?: boolean;
};

export const api = {
  state: () => invoke<State>("get_state"),
  list: (tool: string) => invoke<Item[]>("list_items", { tool }),
  apply: (label: string, selection: Selection) => invoke<Outcome[]>("apply", { label, selection }),
  applyWallpaper: (screen: number, id: string) =>
    invoke<Outcome[]>("apply_wallpaper", { screen, id }),
  undo: () => invoke<Outcome[]>("undo"),
  restoreOriginal: () => invoke<Outcome[]>("restore_original"),
  saveProfile: (profile: Profile) => invoke<void>("save_profile", { profile }),

  view: () => invoke<View>("get_view"),
  saveLayout: (screen: number, widgets: Widget[]) =>
    invoke<void>("save_layout", { screen, widgets }),
  setOwnLayout: (screen: number, own: boolean) => invoke<void>("set_own_layout", { screen, own }),
  addSet: (name: string, copy: boolean) => invoke<string>("add_set", { name, copy }),
  renameSet: (id: string, name: string) => invoke<void>("rename_set", { id, name }),
  deleteSet: (id: string) => invoke<void>("delete_set", { id }),
  saveSettings: (patch: Partial<Settings>) => invoke<void>("save_settings", { patch }),
  arrange: (screen: number | null) => invoke<void>("arrange", { screen }),
  setSpots: (screen: number, spots: number[][]) => invoke<void>("set_spots", { screen, spots }),
  systemStats: () => invoke<unknown>("system_stats"),
  fileIcon: (path: string) => invoke<number[] | null>("file_icon", { path }),
  pickPhoto: () => invoke<string | null>("pick_photo"),
  pickShortcuts: () => invoke<Shortcut[]>("pick_shortcuts"),
  launch: (target: string) => invoke<void>("launch", { target }),
  openWorkshop: (search?: string) => invoke<void>("open_workshop", { search }),
  getStartup: () => invoke<boolean>("get_startup"),
  setStartup: (on: boolean) => invoke<void>("set_startup", { on }),
};
