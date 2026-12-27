import { invoke } from "@tauri-apps/api/core";

export type Item = { id: string; title: string; kind: string; preview: string | null };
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

export const api = {
  state: () => invoke<State>("get_state"),
  list: (tool: string) => invoke<Item[]>("list_items", { tool }),
  apply: (label: string, selection: Selection) => invoke<Outcome[]>("apply", { label, selection }),
  undo: () => invoke<Outcome[]>("undo"),
  restoreOriginal: () => invoke<Outcome[]>("restore_original"),
  saveProfile: (profile: Profile) => invoke<void>("save_profile", { profile }),
};
