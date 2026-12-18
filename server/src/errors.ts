import { type DateCheck, MAX_DAYS_AHEAD } from "./dates.js";
import { UpstreamError } from "./http.js";

export type ErrorCode =
  | "INVALID_REQUEST"
  | "NOT_FOUND"
  | "CITY_NOT_FOUND"
  | "DATE_OUT_OF_RANGE"
  | "WEATHER_UNAVAILABLE"
  | "INTERNAL_ERROR";

/** An error whose message is safe and useful to show to the user as is. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}

const CHOOSE_DATE = `Choose today or one of the next ${MAX_DAYS_AHEAD} days.`;

export function dateOutOfRange(check: Exclude<DateCheck, { ok: true }>, place: string): AppError {
  switch (check.reason) {
    case "past":
      return new AppError(400, "DATE_OUT_OF_RANGE", `That date is already in the past in ${place}. ${CHOOSE_DATE}`);
    case "too-far":
      return new AppError(
        400,
        "DATE_OUT_OF_RANGE",
        `Forecasts only reach ${MAX_DAYS_AHEAD} days ahead. ${CHOOSE_DATE}`,
      );
    case "not-in-forecast": {
      // Either day +5 is not covered yet, or it is late evening and today has no slots left.
      const [first] = check.availableDates;
      const last = check.availableDates.at(-1);
      const available = first ? ` Available dates: ${first} to ${last}.` : "";
      return new AppError(
        400,
        "DATE_OUT_OF_RANGE",
        `The forecast for ${place} has no data for that date.${available}`,
        { availableDates: check.availableDates },
      );
    }
  }
}

/** Maps an OpenWeatherMap failure to what the user should know and do. */
export function weatherUnavailable(err: UpstreamError): AppError {
  if (err.kind === "timeout") {
    return new AppError(504, "WEATHER_UNAVAILABLE", "The weather service is not responding. Please try again in a moment.");
  }
  if (err.status === 429) {
    return new AppError(503, "WEATHER_UNAVAILABLE", "The weather service is busy. Please try again in a minute.");
  }
  return new AppError(502, "WEATHER_UNAVAILABLE", "The weather service is unavailable right now. Please try again later.");
}

/** Shown instead of AI recommendations; the weather data is still returned. */
export function adviceUnavailableMessage(err: unknown): string {
  if (err instanceof UpstreamError) {
    if (err.status === 429) {
      return "AI recommendations are unavailable: the AI service's rate limit was reached. Please try again in a minute.";
    }
    if (err.kind === "timeout") {
      return "AI recommendations are unavailable: the AI service took too long to respond. Please try again.";
    }
    if (err.kind === "invalid-response") {
      return "AI recommendations are unavailable: the AI returned an answer we couldn't use. Please try again.";
    }
  }
  return "AI recommendations are unavailable right now. Please try again later.";
}
