/** A place chosen from geocoding results. */
export interface Location {
  name: string;
  state?: string;
  country: string;
  lat: number;
  lon: number;
}

export interface Condition {
  /** OpenWeatherMap condition code, e.g. 500 = light rain. */
  id: number;
  main: string;
  description: string;
  /** OpenWeatherMap icon code, e.g. "10d". */
  icon: string;
}

/** One 3-hour step of the forecast, normalized from the OpenWeatherMap response. */
export interface ForecastSlot {
  /** Start of the step, UTC unix seconds. */
  time: number;
  tempC: number;
  feelsLikeC: number;
  /** Probability of precipitation, 0-1. */
  precipProbability: number;
  rainMm: number;
  snowMm: number;
  windSpeedMs: number;
  windGustMs: number | null;
  condition: Condition;
}

export interface Forecast {
  /** City's UTC offset in seconds at the time of the request. */
  timezoneOffsetSeconds: number;
  slots: ForecastSlot[];
}

/** Aggregated numbers for a set of forecast slots (a whole day or a part of it). */
export interface WeatherStats {
  temperature: { minC: number; maxC: number };
  feelsLike: { minC: number; maxC: number };
  precipitation: { maxProbabilityPct: number; rainMm: number; snowMm: number };
  wind: { maxSpeedKmh: number; maxGustKmh: number | null };
  /** The most impactful condition in the period (e.g. rain beats clouds). */
  condition: Condition;
}

export type PeriodName = "morning" | "afternoon" | "evening";

export interface DaySummary extends WeatherStats {
  date: string;
  /** Which local hours the forecast covers; today and day +5 are usually partial. */
  coverage: { fromLocalTime: string; toLocalTime: string; slotCount: number; isPartial: boolean };
  /** null when the forecast has no data for that part of the day. */
  periods: Record<PeriodName, WeatherStats | null>;
}
