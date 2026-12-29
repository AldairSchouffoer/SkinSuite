// Keeps weather, PC status and shortcut icons up to date for the widgets on screen.
import { findLyrics } from "../../crates/core/visualizer/lyrics.js";
import { api, type LiveData, type Settings, type Shortcut, type Widget } from "./api";
import { forecast } from "./weather";
import { readColors } from "./widgets/wall";
import { uses } from "./widgets/widgets.js";

const WEATHER = ["weather", "forecast", "sun"];
const MINUTE = 60_000;

export function startLive(draw: (data: LiveData) => void) {
  const data: LiveData = { settings: {}, icons: {} };
  let widgets: Widget[] = [];
  let weatherFor = "";
  let weatherDue = 0;
  const has = (types: string[]) => widgets.some((w) => uses(w).some((t) => types.includes(t)));

  async function refreshWeather() {
    const { place, units } = data.settings as Settings;
    const wanted = place ? `${place.lat},${place.lon},${units}` : "";
    if (wanted !== weatherFor) {
      weatherFor = wanted;
      weatherDue = 0;
      data.weather = null;
      data.weatherError = null;
    }
    if (!place || !has(WEATHER) || Date.now() < weatherDue) return;
    weatherDue = Date.now() + 15 * MINUTE;
    try {
      const weather = await forecast(place, units);
      if (wanted !== weatherFor) return;
      data.weather = weather;
      data.weatherError = null;
    } catch {
      // Keep the last good forecast on screen; widgets show its age once it is old.
      if (wanted !== weatherFor) return;
      data.weatherError = "Weather is not reachable right now.";
      weatherDue = Date.now() + MINUTE;
    }
    draw(data);
  }

  async function refreshSystem() {
    if (document.hidden || !has(["system"])) return;
    data.sys = await api.systemStats();
    draw(data);
  }

  // The cover only changes with the track, so it is asked for once.
  let track = "";
  let art: { art?: string; tint?: string; bright?: string } = {};
  let coverTries = 0;
  let asking = false;
  async function refreshMedia() {
    if (asking || document.hidden || !has(["media", "lyrics"])) return;
    asking = true;
    try {
      const before = track;
      const wanted = !art.art && coverTries < 4;
      const now = await api.playing(wanted);
      if (!now || !now.title) {
        if (data.media) draw(Object.assign(data, { media: null }));
        return;
      }
      const { cover, ...rest } = now;
      track = [now.title, now.artist, now.album].join("\n");
      if (track !== before) {
        if (art.art) URL.revokeObjectURL(art.art);
        art = {};
        coverTries = 0;
        data.lyrics = [];
        lyricsOf = "";
      }
      if (cover?.length) {
        const address = URL.createObjectURL(new Blob([new Uint8Array(cover)]));
        const colors = await readColors(address).catch(() => null);
        if (colors) art = { art: address, tint: colors.tint, bright: colors.bright };
        else URL.revokeObjectURL(address);
      }
      if (wanted) coverTries++;
      data.media = { ...rest, ...art, at: Date.now() };
      draw(data);
      void refreshLyrics();
      if (track !== before && !art.art) setTimeout(refreshMedia, 300);
    } catch {
      // Without a player there is nothing to show.
    } finally {
      asking = false;
    }
  }

  // Looked up once for a song, and again after a while when that failed.
  let lyricsOf = "";
  let lyricsDue = 0;
  async function refreshLyrics() {
    const song = data.media;
    if (!song?.artist || lyricsOf === track || Date.now() < lyricsDue || !has(["lyrics"])) return;
    const wanted = (lyricsOf = track);
    try {
      const lines = await findLyrics(song);
      if (wanted !== track) return;
      data.lyrics = lines;
      draw(data);
    } catch {
      if (wanted === track) lyricsOf = "";
      lyricsDue = Date.now() + MINUTE;
    }
  }

  // Playing a game changes the order, but nobody waits for that.
  let gamesDue = 0;
  async function refreshGames() {
    if (Date.now() < gamesDue || document.hidden || !has(["games"])) return;
    gamesDue = Date.now() + 5 * MINUTE;
    data.games = await api.games().catch(() => data.games ?? []);
    draw(data);
  }

  async function loadIcons() {
    const shortcuts = widgets
      .filter((w) => w.type === "shortcuts")
      .flatMap((w) => w.cfg.items as Shortcut[]);
    for (const { path } of shortcuts) {
      if (path in data.icons) continue;
      data.icons[path] = "";
      const png = await api.fileIcon(path).catch(() => null);
      if (png) data.icons[path] = `data:image/png;base64,${btoa(String.fromCharCode(...png))}`;
      draw(data);
    }
  }

  setInterval(refreshSystem, 2000);
  setInterval(refreshMedia, 2000);
  setInterval(refreshWeather, MINUTE);
  setInterval(refreshGames, MINUTE);

  /** Press a button of the music player, or start a game with "game:<number>". */
  const press = async (button: string) => {
    if (button.startsWith("game:")) return void api.playGame(button.slice(5)).catch(() => {});
    await api.pressPlayer(button).catch(() => {});
    setTimeout(refreshMedia, 250);
  };
  /** Set the volume or the place in the song, from 0 to 1. */
  let loud: number | null = null;
  const slide = async (what: "volume" | "seek", to: number) => {
    if (what === "seek") {
      await api.slidePlayer(what, to).catch(() => {});
      return void setTimeout(refreshMedia, 400);
    }
    // One at a time while dragging, and always the last one.
    const busy = loud !== null;
    loud = to;
    if (busy) return;
    for (let sent = -1; sent !== loud; ) {
      sent = loud;
      await api.slidePlayer(what, sent).catch(() => {});
    }
    loud = null;
  };
  const update = (settings: Settings, shown: Widget[]) => {
    const firstSystem = !data.sys;
    data.settings = settings;
    widgets = shown;
    draw(data);
    void refreshWeather();
    void loadIcons();
    void refreshGames();
    if (firstSystem) void refreshSystem();
    if (!data.media) void refreshMedia();
  };
  return { update, press, slide };
}

let hearing = false;
/** Ask for the sound only while a visualizer in `root` needs it. */
export function hearWhenSeen(root: ParentNode) {
  const on = !document.hidden && !document.body.classList.contains("quiet") && !!root.querySelector("[data-viz][data-on]");
  if (on !== hearing) void api.hearSound((hearing = on)).catch(() => {});
}
