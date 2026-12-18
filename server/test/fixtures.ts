/**
 * Builders for fake OpenWeatherMap and Groq responses, shaped like the real
 * API payloads (trimmed to the fields the app reads).
 */

export interface ForecastItemInput {
  dt: number;
  temp?: number;
  feelsLike?: number;
  pop?: number;
  rain?: number;
  snow?: number;
  wind?: number;
  gust?: number;
  weather?: { id: number; main: string; description: string; icon: string };
}

export function owmForecastItem({
  dt,
  temp = 5,
  feelsLike = temp - 2,
  pop = 0,
  rain,
  snow,
  wind = 3,
  gust,
  weather = { id: 803, main: "Clouds", description: "broken clouds", icon: "04d" },
}: ForecastItemInput) {
  return {
    dt,
    main: { temp, feels_like: feelsLike, temp_min: temp, temp_max: temp, pressure: 1015, humidity: 70 },
    weather: [weather],
    clouds: { all: 75 },
    wind: { speed: wind, deg: 200, ...(gust === undefined ? {} : { gust }) },
    visibility: 10000,
    pop,
    ...(rain === undefined ? {} : { rain: { "3h": rain } }),
    ...(snow === undefined ? {} : { snow: { "3h": snow } }),
    sys: { pod: "d" },
    dt_txt: new Date(dt * 1000).toISOString().replace("T", " ").slice(0, 19),
  };
}

export function owmForecastResponse({ timezone, list }: { timezone: number; list: unknown[] }) {
  return {
    cod: "200",
    message: 0,
    cnt: list.length,
    list,
    city: { id: 3186886, name: "Zagreb", coord: { lat: 45.8, lon: 15.97 }, country: "HR", timezone },
  };
}

/** 40 three-hour items starting at `startIso`, like the real 5 day / 3 hour forecast. */
export function owmFiveDayForecast(startIso: string, timezone: number, item: (i: number) => Partial<ForecastItemInput> = () => ({})) {
  const start = Date.parse(startIso) / 1000;
  return owmForecastResponse({
    timezone,
    list: Array.from({ length: 40 }, (_, i) => owmForecastItem({ dt: start + i * 3 * 3600, ...item(i) })),
  });
}

export const geocodingResult = (name: string, country: string, state?: string, lat = 45.8, lon = 15.97) => ({
  name,
  local_names: { en: name },
  lat,
  lon,
  country,
  ...(state === undefined ? {} : { state }),
});

/** A Groq chat completion whose message content is `content`. */
export function groqCompletion(content: string) {
  return {
    id: "chatcmpl-test",
    object: "chat.completion",
    model: "openai/gpt-oss-20b",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 900, completion_tokens: 300, total_tokens: 1200 },
  };
}

export const validRecommendations = {
  summary: "A cold, mostly cloudy day with rain likely in the afternoon.",
  clothing: [{ title: "Waterproof jacket", reason: "83% chance of rain in the afternoon." }],
  activities: [{ title: "Go out in the morning", reason: "The morning stays dry at 0% chance of rain." }],
  warnings: [],
};
