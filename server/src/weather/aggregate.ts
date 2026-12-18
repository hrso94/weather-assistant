import { toLocalDate, toLocalHour, toLocalTime } from "../dates.js";
import type { Condition, DaySummary, ForecastSlot, PeriodName, WeatherStats } from "./types.js";

/**
 * Turns raw 3-hour forecast slots into the numbers the UI shows and the LLM
 * reasons about. This runs in code, not in the LLM: arithmetic over dozens of
 * rows is exactly what LLMs get wrong, and here it is deterministic and tested.
 * Values are rounded once, here, so the UI and the LLM see identical numbers.
 */

const MS_TO_KMH = 3.6;
const SLOTS_PER_DAY = 8;

/** Local hour ranges [from, to). Night (00-06) counts for the day's min/max only. */
export const PERIOD_HOURS: Record<PeriodName, [number, number]> = {
  morning: [6, 12],
  afternoon: [12, 18],
  evening: [18, 24],
};

export function slotsForDate(slots: ForecastSlot[], offsetSeconds: number, date: string) {
  return slots.filter((s) => toLocalDate(s.time, offsetSeconds) === date);
}

export function summarizeDay(slots: ForecastSlot[], offsetSeconds: number, date: string): DaySummary {
  const daySlots = slotsForDate(slots, offsetSeconds, date);
  const first = daySlots[0];
  const last = daySlots[daySlots.length - 1];
  if (!first || !last) throw new Error(`No forecast slots for ${date}`);

  const inPeriod = (period: PeriodName) => {
    const [from, to] = PERIOD_HOURS[period];
    const periodSlots = daySlots.filter((s) => {
      const hour = toLocalHour(s.time, offsetSeconds);
      return hour >= from && hour < to;
    });
    return periodSlots.length > 0 ? summarizeSlots(periodSlots) : null;
  };

  return {
    date,
    coverage: {
      fromLocalTime: toLocalTime(first.time, offsetSeconds),
      toLocalTime: toLocalTime(last.time, offsetSeconds),
      slotCount: daySlots.length,
      isPartial: daySlots.length < SLOTS_PER_DAY,
    },
    ...summarizeSlots(daySlots),
    periods: {
      morning: inPeriod("morning"),
      afternoon: inPeriod("afternoon"),
      evening: inPeriod("evening"),
    },
  };
}

/** Aggregates a non-empty list of slots. */
export function summarizeSlots(slots: ForecastSlot[]): WeatherStats {
  const gusts = slots.map((s) => s.windGustMs).filter((g): g is number => g !== null);
  return {
    temperature: {
      minC: Math.round(min(slots.map((s) => s.tempC))),
      maxC: Math.round(max(slots.map((s) => s.tempC))),
    },
    feelsLike: {
      minC: Math.round(min(slots.map((s) => s.feelsLikeC))),
      maxC: Math.round(max(slots.map((s) => s.feelsLikeC))),
    },
    precipitation: {
      maxProbabilityPct: Math.round(max(slots.map((s) => s.precipProbability)) * 100),
      rainMm: round1(sum(slots.map((s) => s.rainMm))),
      snowMm: round1(sum(slots.map((s) => s.snowMm))),
    },
    wind: {
      maxSpeedKmh: Math.round(max(slots.map((s) => s.windSpeedMs)) * MS_TO_KMH),
      maxGustKmh: gusts.length > 0 ? Math.round(max(gusts) * MS_TO_KMH) : null,
    },
    condition: mostSevereCondition(slots.map((s) => s.condition)),
  };
}

/**
 * What matters for planning is the worst weather in a period: one rainy slot
 * between two cloudy ones still means "bring an umbrella". Ties keep the
 * earliest slot.
 */
export function mostSevereCondition(conditions: Condition[]): Condition {
  let worst = conditions[0];
  if (!worst) throw new Error("No conditions to compare");
  for (const c of conditions) {
    if (severity(c.id) > severity(worst.id)) worst = c;
  }
  return worst;
}

/** Ranks OpenWeatherMap condition groups: https://openweathermap.org/weather-conditions */
export function severity(conditionId: number): number {
  if (conditionId >= 200 && conditionId < 300) return 7; // thunderstorm
  if (conditionId >= 600 && conditionId < 700) return 6; // snow
  if (conditionId >= 500 && conditionId < 600) return 5; // rain
  if (conditionId >= 300 && conditionId < 400) return 4; // drizzle
  if (conditionId >= 700 && conditionId < 800) return 3; // fog, mist, haze, dust
  if (conditionId > 800) return 2; // clouds
  return 1; // clear sky (800)
}

const min = (values: number[]) => Math.min(...values);
const max = (values: number[]) => Math.max(...values);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
