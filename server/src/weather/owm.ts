import { z } from "zod";
import { type FetchFn, UpstreamError, fetchJson } from "../http.js";
import type { Forecast, ForecastSlot, Location } from "./types.js";

/**
 * OpenWeatherMap client using only the free APIs (no credit card needed):
 * - Geocoding API: city name -> coordinates
 * - 5 day / 3 hour forecast (/data/2.5/forecast)
 *
 * Responses are validated with Zod at this boundary, so the rest of the app
 * works with our own types and never with an unexpected shape.
 */

const BASE_URL = "https://api.openweathermap.org";
const SERVICE = "OpenWeatherMap";

const geocodingSchema = z.array(
  z.object({
    name: z.string(),
    state: z.string().optional(),
    country: z.string(),
    lat: z.number(),
    lon: z.number(),
  }),
);

const forecastSchema = z.object({
  city: z.object({ timezone: z.number() }),
  list: z.array(
    z.object({
      dt: z.number(),
      main: z.object({ temp: z.number(), feels_like: z.number() }),
      weather: z
        .array(z.object({ id: z.number(), main: z.string(), description: z.string(), icon: z.string() }))
        .min(1),
      wind: z.object({ speed: z.number(), gust: z.number().optional() }),
      pop: z.number().default(0),
      // Present only when there is rain/snow in the 3-hour step.
      rain: z.object({ "3h": z.number() }).optional(),
      snow: z.object({ "3h": z.number() }).optional(),
    }),
  ),
});

export interface WeatherClient {
  /** Up to 5 matches, duplicates removed. Empty if the city does not exist. */
  geocode(city: string): Promise<Location[]>;
  forecast(lat: number, lon: number): Promise<Forecast>;
}

export interface OwmClientOptions {
  apiKey: string;
  fetch?: FetchFn;
  timeoutMs?: number;
}

export function createOwmClient({ apiKey, fetch: fetchFn = fetch, timeoutMs = 5000 }: OwmClientOptions): WeatherClient {
  async function get<S extends z.ZodType>(path: string, params: Record<string, string>, schema: S) {
    const url = new URL(path, BASE_URL);
    for (const [key, value] of Object.entries({ ...params, appid: apiKey })) {
      url.searchParams.set(key, value);
    }
    const json = await fetchJson(fetchFn, url.toString(), { service: SERVICE, timeoutMs });
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new UpstreamError(SERVICE, "invalid-response", `unexpected response shape: ${parsed.error.message}`);
    }
    return parsed.data as z.output<S>;
  }

  return {
    async geocode(city) {
      const results = await get("/geo/1.0/direct", { q: city, limit: "5" }, geocodingSchema);
      const locations = results.map(({ name, state, country, lat, lon }) => ({ name, state, country, lat, lon }));
      return dedupeLocations(preferExactNames(city, locations));
    },

    async forecast(lat, lon) {
      const data = await get(
        "/data/2.5/forecast",
        { lat: String(lat), lon: String(lon), units: "metric" },
        forecastSchema,
      );
      return {
        timezoneOffsetSeconds: data.city.timezone,
        slots: data.list.map(
          (item): ForecastSlot => ({
            time: item.dt,
            tempC: item.main.temp,
            feelsLikeC: item.main.feels_like,
            precipProbability: item.pop,
            rainMm: item.rain?.["3h"] ?? 0,
            snowMm: item.snow?.["3h"] ?? 0,
            windSpeedMs: item.wind.speed,
            windGustMs: item.wind.gust ?? null,
            condition: item.weather[0]!, // guaranteed by .min(1) above
          }),
        ),
      };
    },
  };
}

/**
 * Geocoding also matches administrative variants ("City of Zagreb", "Grad
 * Split", "Chelsea" for London). When some results carry exactly the name the
 * user typed, keep only those, so "Split" needs no choice while "Paris" still
 * offers France and Texas. "Paris, FR" compares only the part before the comma.
 */
export function preferExactNames(query: string, locations: Location[]): Location[] {
  const wanted = normalizeName(query.split(",")[0] ?? "");
  const exact = locations.filter((l) => normalizeName(l.name) === wanted);
  return exact.length > 0 ? exact : locations;
}

function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}

/** Geocoding sometimes returns the same place twice (e.g. city and municipality). */
export function dedupeLocations(locations: Location[]): Location[] {
  const seen = new Set<string>();
  return locations.filter((l) => {
    const key = `${l.name}|${l.state ?? ""}|${l.country}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
