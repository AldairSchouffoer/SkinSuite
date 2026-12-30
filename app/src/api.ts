import type { Preset } from "./widgets/presets";
import type { LyricLine } from "../../crates/core/visualizer/lyrics.js";
import { invoke } from "@tauri-apps/api/core";

// ---------- wallpapers, skins, profiles and undo ----------

export type Item = {
  id: string;
  title: string;
  kind: string;
  preview: string | null;
  /** The full video, for wallpapers that are one. */
  video: string | null;
  tags: string[];
  added: number | null;
};
/** A wallpaper on the Steam Workshop. */
export type Found = { id: string; title: string; preview: string; about: string; tags: string[]; subscribers: number };
/** Something that can be changed about a wallpaper. */
export type WallpaperSetting = {
  name: string;
  label: string;
  kind: "bool" | "slider" | "color" | "combo" | "textinput";
  value: unknown;
  default: unknown;
  min: number | null;
  max: number | null;
  choices: [string, unknown][];
  /** Only counts while this other setting has this value. */
  when?: [string, string] | null;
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
  muted: boolean;
  /** Widgets without movement and blur. */
  light?: boolean;
  screenMap: Record<number, number>;
  scenes: Scene[];
  /** Looks of widgets that were saved to use again. */
  presets: Preset[];
};
/** When a set turns on by itself. Times are in minutes of the day, day 0 is Sunday. */
export type When =
  | { kind: "time"; from: number; until: number; days: number[] }
  /** "steam" for any Steam game, a game's number, or a program like "code.exe". */
  | { kind: "app"; app: string };
export type Scene = { set: string; when: When };
/** A Steam game on this PC. */
export type Game = { id: string; name: string; played: number; cover: string | null };
export type Screen = {
  /** 0 is the main screen in Windows. */
  index: number;
  label: string;
  width: number;
  height: number;
  /** Where Windows has it, next to the others. */
  x: number;
  y: number;
};
/** Screens in the order they stand in, from left to right. */
export const asPlaced = (screens: Screen[]) => [...screens].sort((a, b) => a.x - b.x || a.y - b.y);
/** A wallpaper per screen, one across all of them, or the same on all. */
/** How much work wallpapers may be for the PC. */
export type Effort = { quality: string; fps: number; pause: boolean };
export type Spread = "each" | "stretch" | "same";
export type View = {
  settings: Settings;
  screens: Screen[];
  showing: Record<number, string>;
  spread: Spread;
  layouts: Record<number, { own: boolean; widgets: Widget[] }>;
  sets: { id: string; name: string }[];
  /** Id of the set on the desktop. */
  set: string;
  /** The set (of everything) that turned on by itself. */
  scene: string | null;
};
export type Shortcut = { path: string; name: string };
/** What a music player is playing. */
export type Playing = {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  /** Seconds, at the time `at`. */
  position: number;
  duration: number;
  at: number;
  /** From 0 to 1, when Windows knows it. */
  volume?: number | null;
  /** The program that plays, such as Spotify. */
  player?: string;
  /** Address of the cover, with a dark and a bright colour from it. */
  art?: string;
  tint?: string;
  bright?: string;
};
/** What widgets draw besides their own settings. */
export type LiveData = {
  settings: Partial<Settings>;
  icons: Record<string, string>;
  weather?: unknown;
  weatherError?: string | null;
  sys?: unknown;
  media?: Playing | null;
  /** The lines of the song that plays. Empty while there are none. */
  lyrics?: LyricLine[];
  games?: Game[];
  sample?: boolean;
};

export const api = {
  effort: () => invoke<Effort>("get_effort"),
  setEffort: (to: Effort) => invoke<void>("set_effort", { to }),
  /** `screen` is the one whose wallpaper stays when there is one for all. */
  spread: (to: Spread, screen: number) => invoke<void>("spread_wallpapers", { to, screen }),
  state: () => invoke<State>("get_state"),
  list: (tool: string) => invoke<Item[]>("list_items", { tool }),
  apply: (label: string, selection: Selection) => invoke<Outcome[]>("apply", { label, selection }),
  applyWallpaper: (screen: number, id: string) =>
    invoke<Outcome[]>("apply_wallpaper", { screen, id }),
  restoreOriginal: () => invoke<Outcome[]>("restore_original"),
  deleteProfile: (name: string) => invoke<void>("delete_profile", { name }),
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
  pickPhotos: () => invoke<string[]>("pick_photos"),
  /** The fonts on this PC. */
  fonts: () => invoke<string[]>("list_fonts"),
  /** `cover` asks for the picture too. */
  playing: (cover: boolean) =>
    invoke<(Omit<Playing, "at"> & { cover: number[] | null }) | null>("playing", { cover }),
  pressPlayer: (button: string) => invoke<void>("press_player", { button }),
  /** Both from 0 to 1. */
  slidePlayer: (what: "volume" | "seek", to: number) => invoke<void>("slide_player", { what, to }),
  /** Ask for "sound" events in this window, or stop them. */
  hearSound: (on: boolean) => invoke<void>("hear_sound", { on }),
  pickShortcuts: () => invoke<Shortcut[]>("pick_shortcuts"),
  launch: (target: string) => invoke<void>("launch", { target }),
  searchWorkshop: (text: string, sort: string, page: number, noAnime: boolean) =>
    invoke<Found[]>("search_workshop", { text, sort, page, noAnime }),
  /** Subscribe and wait until it is on this PC. False when it was cancelled. */
  downloadWallpaper: (id: string) => invoke<boolean>("download_wallpaper", { id }),
  cancelDownload: (id: string) => invoke<void>("cancel_download", { id }),
  /** What the app took with this window closed. Memory in bytes, processor from 0 to 1. */
  backgroundUse: () => invoke<{ memory: number; cpu: number } | null>("background_use"),
  mute: (on: boolean) => invoke<void>("mute", { on }),
  wallpaperSettings: (id: string) => invoke<WallpaperSetting[]>("wallpaper_settings", { id }),
  changeWallpaper: (screen: number, id: string, values: Record<string, unknown>, keep: boolean) =>
    invoke<void>("change_wallpaper", { screen, id, values, keep }),
  /** Asks where to put it. False when cancelled. */
  saveWidget: (name: string, text: string) => invoke<boolean>("save_widget", { name, text }),
  openWidget: () => invoke<string | null>("open_widget"),
  /** Keeps a picture (webp) with the app's own files and gives its path. */
  keepPicture: (bytes: number[]) => invoke<string>("keep_picture", { bytes }),
  games: () => invoke<Game[]>("steam_games"),
  playGame: (id: string) => invoke<void>("play_game", { id }),
  openPrograms: () => invoke<string[]>("open_programs"),
  /** Keep a new version waiting, because it would lose changes here. */
  holdUpdate: (on: boolean) => invoke<void>("hold_update", { on }),
  openInSteam: (id: string) => invoke<void>("open_in_steam", { id }),
  getStartup: () => invoke<boolean>("get_startup"),
  setStartup: (on: boolean) => invoke<void>("set_startup", { on }),
};
