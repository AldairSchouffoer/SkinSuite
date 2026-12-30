// Workshop searches, kept for a while so going back or searching again is instant.
import { api, type Found } from "./api";

const FRESH = 10 * 60_000;
const KEPT = 40;
const pages = new Map<string, { at: number; items: Promise<Found[]> }>();

export function find(text: string, page: number, sort = "", calm = localStorage.getItem("hide-anime") === "yes"): Promise<Found[]> {
  const key = `${page} ${sort} ${calm} ${text}`;
  const known = pages.get(key);
  if (known && Date.now() - known.at < FRESH) return known.items;
  const items = api.searchWorkshop(text, sort, page, calm);
  pages.delete(key);
  pages.set(key, { at: Date.now(), items });
  if (pages.size > KEPT) pages.delete(pages.keys().next().value!);
  items.catch(() => pages.get(key)?.items === items && pages.delete(key));
  return items;
}

/** Look already, for what is probably wanted next. */
export const prepare = (text: string, page: number, sort = "", calm?: boolean) => void find(text, page, sort, calm).catch(() => {});
