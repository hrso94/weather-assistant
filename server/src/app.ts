import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { checkForecastDate, precheckDate } from "./dates.js";
import { AppError, adviceUnavailableMessage, dateOutOfRange, weatherUnavailable } from "./errors.js";
import { UpstreamError } from "./http.js";
import type { Advisor } from "./llm/groq.js";
import type { AdviceInput } from "./llm/prompt.js";
import type { Recommendations } from "./llm/schema.js";
import type { Logger } from "./logger.js";
import { profileSchema } from "./profile.js";
import { summarizeDay } from "./weather/aggregate.js";
import type { WeatherClient } from "./weather/owm.js";
import type { DaySummary, Location } from "./weather/types.js";

const geocodeQuerySchema = z.object({
  city: z
    .string({ error: "Please enter a city name." })
    .trim()
    .min(1, "Please enter a city name.")
    .max(100, "The city name is too long."),
});

const recommendationRequestSchema = z.object(
  {
    // A location the user picked from /api/geocode results, so it is never ambiguous.
    location: z.object(
      {
        name: z.string().trim().min(1).max(100),
        state: z.string().trim().max(100).optional(),
        country: z.string().trim().min(1).max(10),
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
      },
      { error: "Choose a location first." },
    ),
    date: z.iso.date({ error: "Choose a valid date (YYYY-MM-DD)." }),
    profile: profileSchema.default({ tags: [], note: "" }),
  },
  { error: "Send a JSON body with location, date and profile." },
);

export type Advice =
  | { status: "ok"; model: string; recommendations: Recommendations }
  | { status: "unavailable"; message: string };

export interface RecommendationResponse {
  location: Location;
  date: string;
  /** Numbers from OpenWeatherMap, aggregated in code. */
  weather: DaySummary;
  /** Text from the LLM; never the source of any number shown. */
  advice: Advice;
}

export interface AppDeps {
  weather: WeatherClient;
  advisor: Advisor;
  now?: () => Date;
  logger?: Logger;
  /** Built frontend to serve in production (one container, one port). */
  staticDir?: string;
}

/**
 * Builds the Express app without starting a server. External APIs come in as
 * dependencies, so integration tests run the real routes against fake APIs.
 */
export function createApp({ weather, advisor, now = () => new Date(), logger = console, staticDir }: AppDeps) {
  const app = express();
  app.use(express.json({ limit: "10kb" }));

  app.use("/api", (req, res, next) => {
    const started = Date.now();
    res.on("finish", () => logger.info(`${req.method} ${req.baseUrl}${req.path} ${res.statusCode} ${Date.now() - started} ms`));
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/geocode", async (req, res) => {
    const { city } = parse(geocodeQuerySchema, req.query);
    const locations = await fromWeatherService(weather.geocode(city));
    if (locations.length === 0) {
      throw new AppError(
        404,
        "CITY_NOT_FOUND",
        `We couldn't find a city called "${city}". Check the spelling, or add a country code like "Paris, FR".`,
      );
    }
    res.json({ locations });
  });

  app.post("/api/recommendations", async (req, res) => {
    const { location, date, profile } = parse(recommendationRequestSchema, req.body);
    const currentTime = now();

    const precheck = precheckDate(date, currentTime);
    if (!precheck.ok) throw dateOutOfRange(precheck, location.name);

    const forecast = await fromWeatherService(weather.forecast(location.lat, location.lon));
    const offset = forecast.timezoneOffsetSeconds;
    const check = checkForecastDate(date, currentTime, forecast.slots.map((s) => s.time), offset);
    if (!check.ok) throw dateOutOfRange(check, location.name);

    const summary = summarizeDay(forecast.slots, offset, date);
    const advice = await getAdvice({ location, date, weather: summary, profile });
    res.json({ location, date, weather: summary, advice } satisfies RecommendationResponse);
  });

  app.use("/api", (_req, _res, next) => next(new AppError(404, "NOT_FOUND", "Unknown API endpoint.")));

  if (staticDir) app.use(express.static(staticDir));

  app.use(errorHandler(logger));
  return app;

  async function fromWeatherService<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
      const hint = err.status === 401 ? " - check OPENWEATHER_API_KEY (new keys can take a couple of hours to activate)" : "";
      logger.error(`[owm] ${err.message}${hint}`);
      throw weatherUnavailable(err);
    }
  }

  async function getAdvice(input: AdviceInput): Promise<Advice> {
    try {
      return { status: "ok", model: advisor.model, recommendations: await advisor.recommend(input) };
    } catch (err) {
      // The weather numbers are useful without the AI part, so this is not an error response.
      logger.error(`[groq] ${err instanceof Error ? err.message : String(err)}`);
      return { status: "unavailable", message: adviceUnavailableMessage(err) };
    }
  }
}

function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(400, "INVALID_REQUEST", result.error.issues.map((i) => i.message).join(" "));
  }
  return result.data;
}

/** The user always gets a JSON message they can read; stack traces stay in the server log. */
function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, ...err.details } });
      return;
    }
    // Malformed or oversized JSON, rejected by express.json() with a 4xx status.
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      res.status(status).json({ error: { code: "INVALID_REQUEST", message: "The request body must be valid JSON." } });
      return;
    }
    logger.error(err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong on our side. Please try again." } });
  };
}
