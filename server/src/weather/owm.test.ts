import { describe, expect, it } from "vitest";
import { owmForecastItem, owmForecastResponse } from "../../test/fixtures.js";
import { createOwmClient, dedupeLocations, preferExactNames } from "./owm.js";

const jsonResponse = (body: unknown) => async () => Response.json(body);

describe("createOwmClient", () => {
  it("normalizes forecast items, defaulting missing rain, snow and gusts", async () => {
    const body = owmForecastResponse({
      timezone: 3600,
      list: [
        owmForecastItem({ dt: 1000, temp: 4.2, rain: 1.5, gust: 9 }),
        owmForecastItem({ dt: 2000, temp: 5.1 }),
      ],
    });
    const client = createOwmClient({ apiKey: "k", fetch: jsonResponse(body) });
    const forecast = await client.forecast(45.8, 15.97);

    expect(forecast.timezoneOffsetSeconds).toBe(3600);
    expect(forecast.slots[0]).toMatchObject({ time: 1000, tempC: 4.2, rainMm: 1.5, snowMm: 0, windGustMs: 9 });
    expect(forecast.slots[1]).toMatchObject({ rainMm: 0, windGustMs: null });
  });

  it("rejects a response with an unexpected shape", async () => {
    const client = createOwmClient({ apiKey: "k", fetch: jsonResponse({ list: "nope" }) });
    await expect(client.forecast(0, 0)).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("sends the key, units and coordinates as query parameters", async () => {
    let requested = "";
    const fetchFn = async (url: string | URL | Request) => {
      requested = String(url);
      return Response.json(owmForecastResponse({ timezone: 0, list: [] }));
    };
    await createOwmClient({ apiKey: "secret", fetch: fetchFn }).forecast(45.8, 15.97);
    const url = new URL(requested);
    expect(url.pathname).toBe("/data/2.5/forecast");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: "45.8",
      lon: "15.97",
      units: "metric",
      appid: "secret",
    });
  });
});

describe("dedupeLocations", () => {
  it("removes repeated name/state/country combinations", () => {
    const zagreb = { name: "Zagreb", state: "City of Zagreb", country: "HR", lat: 45.81, lon: 15.98 };
    const paris = { name: "Paris", state: "Texas", country: "US", lat: 33.66, lon: -95.56 };
    expect(dedupeLocations([zagreb, { ...zagreb, lat: 45.8 }, paris])).toEqual([zagreb, paris]);
  });
});

describe("preferExactNames", () => {
  // Shapes taken from real Geocoding API answers.
  const loc = (name: string, country: string, state?: string) => ({ name, state, country, lat: 0, lon: 0 });

  it("drops administrative variants when the exact name exists", () => {
    const split = [loc("Split", "HR"), loc("Grad Split", "HR")];
    expect(preferExactNames("Split", split).map((l) => l.name)).toEqual(["Split"]);
  });

  it("keeps every place that really has the name", () => {
    const paris = [loc("Paris", "FR", "Ile-de-France"), loc("Paris", "US", "Texas"), loc("City of Paris", "FR")];
    expect(preferExactNames("paris, FR", paris)).toHaveLength(2);
  });

  it("ignores case and diacritics", () => {
    expect(preferExactNames("gospic", [loc("Gospić", "HR"), loc("Gospić County", "HR")])).toHaveLength(1);
  });

  it("keeps all results when none matches exactly", () => {
    const results = [loc("City of Zagreb", "HR"), loc("Zagreb County", "HR")];
    expect(preferExactNames("Zagrebb", results)).toEqual(results);
  });
});
