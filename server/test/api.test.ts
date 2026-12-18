/**
 * Integration tests: the real Express app, real clients, real parsing and
 * error mapping. Only the network is fake: fetch is replaced by a router that
 * answers like OpenWeatherMap and Groq would.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createGroqAdvisor } from "../src/llm/groq.js";
import { silentLogger } from "../src/logger.js";
import { createOwmClient } from "../src/weather/owm.js";
import { geocodingResult, groqCompletion, owmFiveDayForecast, validRecommendations, zagreb } from "./fixtures.js";

type Handler = () => Response | Promise<Response>;

interface FakeApis {
  geo?: Handler;
  forecast?: Handler;
  /** Groq answers in order; the last one repeats. */
  groq?: Handler[];
}

const ZAGREB_OFFSET = 3600;
/** 10:00 in Zagreb. The forecast below starts at the next 3-hour step. */
const NOW = new Date("2026-12-18T09:00:00Z");
const forecast = () =>
  Response.json(owmFiveDayForecast("2026-12-18T12:00:00Z", ZAGREB_OFFSET, (i) => ({ temp: 2 + (i % 8) })));
const groqOk: Handler = () => Response.json(groqCompletion(JSON.stringify(validRecommendations)));
const status = (code: number) => () => new Response("error", { status: code });
const networkDown = () => {
  throw new TypeError("fetch failed");
};
const timeout = () => {
  throw new DOMException("The operation timed out.", "TimeoutError");
};

function setup(apis: FakeApis, now = NOW) {
  const calls = { geo: 0, forecast: 0, groq: 0 };

  function route(url: URL): Handler | undefined {
    if (url.pathname === "/geo/1.0/direct") {
      calls.geo++;
      return apis.geo;
    }
    if (url.pathname === "/data/2.5/forecast") {
      calls.forecast++;
      return apis.forecast;
    }
    if (url.hostname === "api.groq.com") {
      const handler = apis.groq?.[calls.groq] ?? apis.groq?.at(-1);
      calls.groq++;
      return handler;
    }
    return undefined;
  }

  const fetchFn = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const handler = route(url);
    if (!handler) throw new Error(`Unexpected request to ${url.pathname}`);
    return handler();
  };
  const app = createApp({
    weather: createOwmClient({ apiKey: "owm-test", fetch: fetchFn }),
    advisor: createGroqAdvisor({
      apiKey: "groq-test",
      model: "test-model",
      fetch: fetchFn,
      sleep: async () => {},
      logger: silentLogger,
    }),
    now: () => now,
    logger: silentLogger,
  });
  return { app, calls };
}

const recommend = (app: ReturnType<typeof setup>["app"], body: object) =>
  request(app).post("/api/recommendations").send(body);

const validBody = { location: zagreb, date: "2026-12-19", profile: { tags: ["cycling"], note: "" } };

describe("GET /api/geocode", () => {
  it("returns the matching city with duplicates removed", async () => {
    const zg = geocodingResult("Zagreb", "HR", "City of Zagreb");
    const { app } = setup({ geo: () => Response.json([zg, zg]) });
    const res = await request(app).get("/api/geocode").query({ city: "Zagreb" });
    expect(res.status).toBe(200);
    expect(res.body.locations).toEqual([{ name: "Zagreb", state: "City of Zagreb", country: "HR", lat: 45.8, lon: 15.97 }]);
  });

  it("returns every candidate when several cities share the name", async () => {
    const { app } = setup({
      geo: () => Response.json([geocodingResult("Paris", "FR", "Ile-de-France"), geocodingResult("Paris", "US", "Texas")]),
    });
    const res = await request(app).get("/api/geocode").query({ city: "Paris" });
    expect(res.status).toBe(200);
    expect(res.body.locations.map((l: { country: string }) => l.country)).toEqual(["FR", "US"]);
  });

  it("explains when the city does not exist", async () => {
    const { app } = setup({ geo: () => Response.json([]) });
    const res = await request(app).get("/api/geocode").query({ city: "Atlantis" });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CITY_NOT_FOUND");
    expect(res.body.error.message).toContain('"Atlantis"');
  });

  it("asks for a city name when it is missing", async () => {
    const { app } = setup({});
    const res = await request(app).get("/api/geocode");
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: "INVALID_REQUEST", message: "Please enter a city name." });
  });

  it("reports OpenWeatherMap being down", async () => {
    const { app } = setup({ geo: networkDown });
    const res = await request(app).get("/api/geocode").query({ city: "Zagreb" });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("WEATHER_UNAVAILABLE");
  });

  it("reports an OpenWeatherMap timeout", async () => {
    const { app } = setup({ geo: timeout });
    const res = await request(app).get("/api/geocode").query({ city: "Zagreb" });
    expect(res.status).toBe(504);
    expect(res.body.error.message).toContain("not responding");
  });
});

describe("POST /api/recommendations", () => {
  it("returns forecast numbers from code and recommendations from the LLM", async () => {
    const { app, calls } = setup({ forecast, groq: [groqOk] });
    const res = await recommend(app, validBody);

    expect(res.status).toBe(200);
    // Dec 19 local = slots 4..11 of the fake forecast, temperatures 6,7,8,9,2,3,4,5.
    expect(res.body.weather.temperature).toEqual({ minC: 2, maxC: 9 });
    expect(res.body.weather.coverage.isPartial).toBe(false);
    expect(res.body.advice).toEqual({ status: "ok", model: "test-model", recommendations: validRecommendations });
    expect(calls).toEqual({ geo: 0, forecast: 1, groq: 1 });
  });

  it("marks today as partial when the morning has already passed", async () => {
    const { app } = setup({ forecast, groq: [groqOk] });
    const res = await recommend(app, { ...validBody, date: "2026-12-18" });
    expect(res.status).toBe(200);
    expect(res.body.weather.coverage).toMatchObject({ fromLocalTime: "13:00", isPartial: true });
    expect(res.body.weather.periods.morning).toBeNull();
  });

  it("rejects a past date without calling any API", async () => {
    const { app, calls } = setup({ forecast, groq: [groqOk] });
    const res = await recommend(app, { ...validBody, date: "2026-12-10" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("DATE_OUT_OF_RANGE");
    expect(res.body.error.message).toContain("in the past");
    expect(calls).toEqual({ geo: 0, forecast: 0, groq: 0 });
  });

  it("lists the available dates when the forecast does not reach day +5 yet", async () => {
    // Just after midnight in Zagreb: the 40 forecast steps end on Dec 22 at 22:00.
    const earlyForecast = () => Response.json(owmFiveDayForecast("2026-12-18T00:00:00Z", ZAGREB_OFFSET));
    const { app, calls } = setup({ forecast: earlyForecast }, new Date("2026-12-17T23:30:00Z"));
    const res = await recommend(app, { ...validBody, date: "2026-12-23" });
    expect(res.status).toBe(400);
    expect(res.body.error.availableDates).toEqual(["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"]);
    expect(calls.groq).toBe(0);
  });

  it("reports the forecast API failing", async () => {
    const { app } = setup({ forecast: status(500) });
    const res = await recommend(app, validBody);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("WEATHER_UNAVAILABLE");
  });

  it("retries a Groq 429 and then succeeds", async () => {
    const { app, calls } = setup({ forecast, groq: [status(429), groqOk] });
    const res = await recommend(app, validBody);
    expect(res.body.advice.status).toBe("ok");
    expect(calls.groq).toBe(2);
  });

  it("keeps the weather and explains when Groq stays rate-limited", async () => {
    const { app, calls } = setup({ forecast, groq: [status(429)] });
    const res = await recommend(app, validBody);
    expect(res.status).toBe(200);
    expect(res.body.weather.temperature).toEqual({ minC: 2, maxC: 9 });
    expect(res.body.advice.status).toBe("unavailable");
    expect(res.body.advice.message).toContain("rate limit");
    expect(calls.groq).toBe(3); // default policy: 3 attempts
  });

  it("does not retry a Groq timeout", async () => {
    const { app, calls } = setup({ forecast, groq: [timeout] });
    const res = await recommend(app, validBody);
    expect(res.body.advice).toMatchObject({ status: "unavailable" });
    expect(res.body.advice.message).toContain("too long");
    expect(calls.groq).toBe(1);
  });

  it("regenerates invalid LLM output once, then falls back", async () => {
    const invalid = () => Response.json(groqCompletion('{"summary": "only this"}'));
    const { app, calls } = setup({ forecast, groq: [invalid] });
    const res = await recommend(app, validBody);
    expect(res.body.advice.message).toContain("couldn't use");
    expect(calls.groq).toBe(2);
  });

  it("validates the request body", async () => {
    const { app } = setup({});
    const res = await recommend(app, { date: "2026-02-30" });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Choose a location first. Choose a valid date (YYYY-MM-DD).");
  });

  it("rejects malformed JSON with a readable message", async () => {
    const { app } = setup({});
    const res = await request(app).post("/api/recommendations").set("Content-Type", "application/json").send("{");
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("The request body must be valid JSON.");
  });
});

describe("unexpected failures", () => {
  it("never sends a stack trace or internal message to the client", async () => {
    const app = createApp({
      weather: {
        geocode: async () => {
          throw new Error("boom in src/secret.ts:12");
        },
        forecast: async () => ({ timezoneOffsetSeconds: 0, slots: [] }),
      },
      advisor: { model: "x", recommend: async () => validRecommendations },
      logger: silentLogger,
    });
    const res = await request(app).get("/api/geocode").query({ city: "Zagreb" });
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(res.text).not.toMatch(/boom|secret\.ts|at /);
  });

  it("answers unknown API routes with JSON", async () => {
    const { app } = setup({});
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
