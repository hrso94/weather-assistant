/**
 * The backend API contract (see server/src/app.ts and server/src/weather/types.ts).
 * A small typed copy: a shared package would add build setup this project
 * does not need yet; the server's integration tests guard the real shapes.
 */

export interface Location {
  name: string;
  state?: string;
  country: string;
  lat: number;
  lon: number;
}

export interface Condition {
  id: number;
  main: string;
  description: string;
  icon: string;
}

export interface WeatherStats {
  temperature: { minC: number; maxC: number };
  feelsLike: { minC: number; maxC: number };
  precipitation: { maxProbabilityPct: number; rainMm: number; snowMm: number };
  wind: { maxSpeedKmh: number; maxGustKmh: number | null };
  condition: Condition;
}

export type PeriodName = "morning" | "afternoon" | "evening";

export interface DaySummary extends WeatherStats {
  date: string;
  coverage: { fromLocalTime: string; toLocalTime: string; slotCount: number; isPartial: boolean };
  periods: Record<PeriodName, WeatherStats | null>;
}

export interface Recommendation {
  title: string;
  reason: string;
}

export interface Recommendations {
  summary: string;
  clothing: Recommendation[];
  activities: Recommendation[];
  warnings: Recommendation[];
}

export type Advice =
  | { status: "ok"; model: string; recommendations: Recommendations }
  | { status: "unavailable"; message: string };

export interface RecommendationResponse {
  location: Location;
  date: string;
  weather: DaySummary;
  advice: Advice;
}

export type ProfileTag = "cold-sensitive" | "running" | "cycling" | "kids" | "dog";

export interface Profile {
  tags: ProfileTag[];
  note: string;
}

/** What the search form submits. */
export interface SearchInput {
  city: string;
  date: string;
  profile: Profile;
}
