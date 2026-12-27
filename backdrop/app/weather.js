// Weather from Open-Meteo: free for personal use, no account or key.
const { net } = require('electron');

async function getJson(url) {
  const res = await net.fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function search(name) {
  const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(name)}`);
  return (j.results || []).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

async function forecast(place, units) {
  const q = new URLSearchParams({
    latitude: place.lat,
    longitude: place.lon,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    timezone: 'auto',
    forecast_days: '6',
    temperature_unit: units === 'f' ? 'fahrenheit' : 'celsius',
    wind_speed_unit: units === 'f' ? 'mph' : 'kmh',
  });
  const j = await getJson(`https://api.open-meteo.com/v1/forecast?${q}`);
  const c = j.current;
  const d = j.daily;
  return {
    place: place.name,
    units,
    fetched: Date.now(),
    now: {
      temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m,
      code: c.weather_code, wind: c.wind_speed_10m, day: !!c.is_day,
    },
    days: d.time.map((t, i) => ({
      date: t, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i],
      rain: d.precipitation_probability_max[i], sunrise: d.sunrise[i], sunset: d.sunset[i],
    })),
  };
}

module.exports = { search, forecast };
