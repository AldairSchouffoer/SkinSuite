// Keeps weather, PC status and shortcut icons up to date for the widgets on screen.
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
  let art: { art?: string; tint?: string } = {};
  let coverTries = 0;
  let asking = false;
  async function refreshMedia() {
    if (asking || document.hidden || !has(["media"])) return;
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
      }
      if (cover?.length) {
        const address = URL.createObjectURL(new Blob([new Uint8Array(cover)]));
        const colors = await readColors(address).catch(() => null);
        if (colors) art = { art: address, tint: colors.tint };
        else URL.revokeObjectURL(address);
      }
      if (wanted) coverTries++;
      data.media = { ...rest, ...art, at: Date.now() };
      draw(data);
      if (track !== before && !art.art) setTimeout(refreshMedia, 300);
    } catch {
      // Without a player there is nothing to show.
    } finally {
      asking = false;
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
  return { update, press };
}
