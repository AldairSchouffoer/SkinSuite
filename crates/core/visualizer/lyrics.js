// Finds the words of a song on LRCLIB (https://lrclib.net), which is free and
// needs no account. Only the song's title, artist, album and length are sent.
// The app's own lyrics widget uses this file too.
const LRCLIB = "https://lrclib.net/api/";
/** A search result may be this many seconds longer or shorter than the song. */
const MAX_DRIFT = 30;
/** How many songs are kept, so that a song on repeat isn't looked up again. */
const KEPT = 40, KEEP_DAYS = 30, KEEP_NONE_DAYS = 7;
const KEPT_AS = "widgetengine-lyrics";

/** Words a title carries that a lyrics database does not. */
const IN_BRACKETS = /\b(remaster|remastered|remix|live|acoustic|version|edit|mix|mono|stereo|deluxe|bonus|expanded|explicit|anniversary|feat|featuring|with)\b/i;
const AFTER_DASH = /\b(remaster|remastered|radio edit|single version|album version|live|mono|stereo|re-?recorded|\d{4}.* version)\b/i;

const withoutFeaturing = (text) => text.replace(/(\S)\s+[-(]?\s*(featuring|feat|ft)\.?\s.*$/i, "$1").trim();
function cleanTitle(title) {
  let text = title.replace(/\s*[([]([^)\]]*)[)\]]/g, (all, inner) => (IN_BRACKETS.test(inner) ? "" : all));
  for (let at = text.indexOf(" - "); at > 0; at = text.indexOf(" - ", at + 1))
    if (AFTER_DASH.test(text.slice(at + 3))) {
      text = text.slice(0, at);
      break;
    }
  return withoutFeaturing(text.trim()) || title.trim();
}
const cleanArtist = (artist) => withoutFeaturing(artist).split(";")[0].trim() || artist.trim();
const plain = (text) =>
  text.normalize("NFD").replace(/[\u0300-\u036f'’`]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function looseMatch(a, b) {
  [a, b] = [plain(a), plain(b)];
  return !!a && !!b && (a.includes(b) || b.includes(a));
}

/** The lines of LRC text as [when it starts, when its last word starts or null, words], in seconds. */
function readLrc(text) {
  const lines = [];
  const seconds = (m, s) => Number(m) * 60 + Number(s.replace(":", "."));
  for (let rest of text.split(/\r?\n/)) {
    rest = rest.trim();
    const times = [];
    for (let m; (m = /^\[(\d+):(\d+(?:[.:]\d+)?)\]\s*/.exec(rest)); rest = rest.slice(m[0].length)) times.push(seconds(m[1], m[2]));
    const words = [...rest.matchAll(/<(\d+):(\d+(?:[.:]\d+)?)>/g)].map((m) => seconds(m[1], m[2]));
    if (!times.length && words.length) times.push(words[0]);
    const line = rest.replace(/<\d+:\d+(?:[.:]\d+)?>/g, "").replace(/\s+/g, " ").trim();
    // A repeated line sings its words again from its own start.
    for (const at of times) lines.push([at, words.length ? words.at(-1) + at - times[0] : null, line]);
  }
  return lines.sort((a, b) => a[0] - b[0]);
}

async function ask(path, params) {
  for (let tries = 0; ; tries++) {
    const answer = await fetch(`${LRCLIB}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(8000) });
    if (answer.ok) return answer.json();
    if (answer.status === 404 || answer.status === 400) return null;
    if (tries === 2) throw new Error(`LRCLIB answered ${answer.status}`);
    await new Promise((done) => setTimeout(done, 3000 * (tries + 1)));
  }
}

const kept = {
  read() {
    try { return JSON.parse(localStorage.getItem(KEPT_AS)) ?? []; } catch { return []; }
  },
  get(key) {
    const found = this.read().find((k) => k.key === key);
    const days = found && (Date.now() - found.at) / 864e5;
    return found && days < (found.lines.length ? KEEP_DAYS : KEEP_NONE_DAYS) ? found.lines : undefined;
  },
  add(key, lines) {
    const others = this.read().filter((k) => k.key !== key);
    try { localStorage.setItem(KEPT_AS, JSON.stringify([{ key, at: Date.now(), lines }, ...others].slice(0, KEPT))); } catch { /* No room: it is looked up again. */ }
  },
};

/** The timed lines of a song, [] when nobody has written them down. `duration` is 0 if unknown. */
async function findLyrics({ title, artist, album, duration }) {
  const key = [title, artist, Math.round(duration / 5)].join("\n");
  const before = kept.get(key);
  if (before) return before;
  const track = cleanTitle(title), by = cleanArtist(artist);
  let found = null;
  if (album && duration) found = await ask("get", { track_name: title, artist_name: artist, album_name: album, duration: Math.round(duration) });
  if (!found?.syncedLyrics && !found?.instrumental) {
    const score = (r) => {
      if (!r.syncedLyrics || !looseMatch(r.trackName ?? "", track) || !looseMatch(r.artistName ?? "", by)) return -1;
      const drift = duration && r.duration ? Math.abs(r.duration - duration) : 0;
      return drift > MAX_DRIFT ? -1 : MAX_DRIFT - drift + (r.hasWordSync ? 2 : 0);
    };
    const all = (await ask("search", { track_name: track, artist_name: by })) ?? [];
    found = all.map((r) => [score(r), r]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0])[0]?.[1] ?? null;
  }
  const lines = readLrc(found?.syncedLyrics ?? "");
  kept.add(key, lines);
  return lines;
}

/** Which line is sung `at` seconds into the song. A line before a break doesn't stay for all of it. */
function sungLine(lines, at) {
  let index = -1;
  while (index + 1 < lines.length && lines[index + 1][0] <= at) index++;
  if (index < 0) return -1;
  const [start, last, words] = lines[index];
  return words && at < (last ?? start + 5) + 3.5 ? index : -1;
}

export { findLyrics, sungLine };
