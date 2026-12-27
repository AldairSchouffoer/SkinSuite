// Weather from Open-Meteo: free for non-commercial use, no account or key.
import type { Place, Settings } from "./api";

async function getJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

type Found = { name: string; admin1?: string; country?: string; latitude: number; longitude: number };

export async function searchPlace(name: string): Promise<Place[]> {
  const query = new URLSearchParams({ count: "6", language: "en", format: "json", name });
  const json = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${query}`);
  return ((json.results ?? []) as Found[]).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(", "),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export async function forecast(place: Place, units: Settings["units"]) {
  const query = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    timezone: "auto",
    forecast_days: "6",
    temperature_unit: units === "f" ? "fahrenheit" : "celsius",
    wind_speed_unit: units === "f" ? "mph" : "kmh",
  });
  const { current: c, daily: d } = await getJson(`https://api.open-meteo.com/v1/forecast?${query}`);
  return {
    place: place.name,
    units,
    fetched: Date.now(),
    now: {
      temp: c.temperature_2m,
      feels: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      code: c.weather_code,
      wind: c.wind_speed_10m,
      day: !!c.is_day,
    },
    days: (d.time as string[]).map((date, i) => ({
      date,
      code: d.weather_code[i],
      max: d.temperature_2m_max[i],
      min: d.temperature_2m_min[i],
      rain: d.precipitation_probability_max[i],
      sunrise: d.sunrise[i],
      sunset: d.sunset[i],
    })),
  };
}
