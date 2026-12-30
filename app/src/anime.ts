// One choice for Discover and the Library: leave anime out.
import { useState } from "react";
import type { Item } from "./api";

export const isAnime = (item: Item) => item.tags.some((t) => t.toLowerCase() === "anime");

export function useHideAnime() {
  const [hide, setHide] = useState(() => localStorage.getItem("hide-anime") === "yes");
  const set = (on: boolean) => {
    localStorage.setItem("hide-anime", on ? "yes" : "no");
    setHide(on);
  };
  return [hide, set] as const;
}
