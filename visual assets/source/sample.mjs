// Made-up content for the screenshots: wallpapers, widgets, weather and PC figures.
import looks from "../../app/src/widgets/looks.json" with { type: "json" };

export const NOW = "2026-12-27T14:32:08";
export const ZONE = "Europe/Lisbon";

export const WALLS = [
  ["dusk", "Dusk lake", "scene", ["Nature", "Relaxing"]],
  ["whale", "Whale", "scene", ["Animal", "Sea"]],
  ["aurora", "Northern lights", "scene", ["Nature", "Night"]],
  ["fuji", "Mountain in spring", "scene", ["Nature", "Landscape"]],
  ["rain", "City in the rain", "scene", ["City", "Night"]],
  ["pines", "Misty pines", "scene", ["Nature", "Forest"]],
  ["planet", "Ringed planet", "web", ["Space"]],
  ["koi", "Koi pond", "scene", ["Animal", "Relaxing"]],
  ["waves", "Paper waves", "web", ["Abstract", "Sea"]],
  ["lighthouse", "Lighthouse", "scene", ["Sea", "Night"]],
  ["balloons", "Balloon morning", "scene", ["Landscape"]],
  ["desert", "Caravan", "scene", ["Landscape", "Minimal"]],
  ["paper", "Pink hills", "web", ["Abstract", "Minimal"]],
  ["autumn", "Autumn path", "scene", ["Nature", "Forest"]],
];

let count = 0;
/** A widget as the app saves it, in one of its 12 styles. */
export function widget(type, look, x, y, scale = 100, more = {}) {
  const { font, color, accent } = looks.find((l) => l.id === look);
  return {
    id: `w${++count}`, type, x, y,
    cfg: { font, color, accent, look, panel: "none", opacity: 100, scale, ...EXTRA[type], ...more },
  };
}
const EXTRA = {
  clock: { style: "line", seconds: false, date: true },
  analog: { seconds: true, numbers: false },
  weather: { details: true },
  countdown: { title: "New Year", date: "" },
  calendar: { monday: true },
  zones: { zone1: "America/New_York", zone2: "Europe/London", zone3: "Asia/Tokyo" },
  system: { disk: true },
  todo: {
    title: "Today",
    items: [
      { text: "Back up photos", done: true },
      { text: "Update drivers", done: false },
      { text: "Book flights", done: false },
    ],
  },
  note: { text: "Water the plants\nCall grandma", align: "left" },
};

/** Whole desktops, by wallpaper. "end" means against the right or bottom margin. */
export const DESKTOPS = {
  dusk: [
    widget("clock", "plain", 0.0225, 0.04, 165),
    widget("weather", "glass", "end", 0.04, 115),
    widget("todo", "notebook", 0.0225, 0.36, 110),
    widget("system", "glass", 0.0225, "end", 110),
    widget("sun", "glass", "end", "end", 115),
  ],
  whale: [
    widget("clock", "plain", 0.0225, 0.04, 150, { style: "stack", accent: "#ffffff" }),
    widget("countdown", "dark", "end", 0.04, 125),
    widget("forecast", "glass", "end", "end", 115),
  ],
  aurora: [
    widget("clock", "terminal", 0.0225, 0.04, 130),
    widget("system", "terminal", 0.0225, "end", 120),
    widget("zones", "terminal", "end", 0.04, 120),
    widget("progress", "terminal", "end", "end", 120),
  ],
  fuji: [
    widget("clock", "magazine", 0.4, 0.03, 115),
    widget("weather", "light", 0.0225, "end", 115),
    widget("calendar", "light", "end", "end", 110),
  ],
  pines: [
    widget("clock", "plain", 0.0225, 0.04, 165),
    widget("todo", "notebook", 0.0225, 0.36, 110),
    widget("forecast", "tint", 0.0225, "end", 115),
    widget("calendar", "tint", "end", "end", 115),
  ],
  planet: [
    widget("clock", "flip", 0.0225, 0.04, 150),
    widget("countdown", "poster", 0.0225, "end", 130),
    widget("system", "hairline", "end", "end", 120),
  ],
};

/** What the Rust side answers. */
export const DATA = {
  now: NOW,
  walls: WALLS,
  desktops: DESKTOPS,
  stats: {
    cpu: 0.24,
    mem: { used: 0.56, total: 16 * 1024 ** 3, free: 7 * 1024 ** 3 },
    disk: { used: 0.61, free: 390 * 1024 ** 3 },
  },
  // The first eleven are already on the PC, the rest are new on Discover.
  mine: 11,
};

const DAYS = ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"];
export const FORECAST = {
  current: { temperature_2m: 12, apparent_temperature: 10, relative_humidity_2m: 71, weather_code: 2, wind_speed_10m: 14, is_day: 1 },
  daily: {
    time: DAYS,
    weather_code: [2, 0, 61, 3, 0, 1],
    temperature_2m_max: [15, 16, 13, 14, 15, 16],
    temperature_2m_min: [7, 8, 9, 8, 6, 7],
    precipitation_probability_max: [5, 0, 80, 20, 0, 5],
    sunrise: DAYS.map((d) => `${d}T07:53`),
    sunset: DAYS.map((d) => `${d}T17:21`),
  },
};
