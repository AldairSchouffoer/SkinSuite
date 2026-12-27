// Keeps weather, PC status and shortcut icons up to date for the widgets on screen.
import { api, type LiveData, type Settings, type Shortcut, type Widget } from "./api";
import { forecast } from "./weather";

const WEATHER = ["weather", "forecast", "sun"];
const MINUTE = 60_000;

export function startLive(draw: (data: LiveData) => void) {
  const data: LiveData = { settings: {}, icons: {} };
  let widgets: Widget[] = [];
  let weatherFor = "";
  let weatherDue = 0;
  const has = (types: string[]) => widgets.some((w) => types.includes(w.type));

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
  setInterval(refreshWeather, MINUTE);

  return (settings: Settings, shown: Widget[]) => {
    const firstSystem = !data.sys;
    data.settings = settings;
    widgets = shown;
    draw(data);
    void refreshWeather();
    void loadIcons();
    if (firstSystem) void refreshSystem();
  };
}
