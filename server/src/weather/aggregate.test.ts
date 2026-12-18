import { describe, expect, it } from "vitest";
import { mostSevereCondition, slotsForDate, summarizeDay } from "./aggregate.js";
import type { Condition, ForecastSlot } from "./types.js";

const HOUR = 3600;
const ZAGREB = 1 * HOUR; // UTC+1 in December

const CLEAR: Condition = { id: 800, main: "Clear", description: "clear sky", icon: "01d" };
const CLOUDS: Condition = { id: 803, main: "Clouds", description: "broken clouds", icon: "04d" };
const RAIN: Condition = { id: 501, main: "Rain", description: "moderate rain", icon: "10d" };
const STORM: Condition = { id: 211, main: "Thunderstorm", description: "thunderstorm", icon: "11d" };

function slot(isoUtc: string, overrides: Partial<ForecastSlot> = {}): ForecastSlot {
  return {
    time: Date.parse(isoUtc) / 1000,
    tempC: 5,
    feelsLikeC: 3,
    precipProbability: 0,
    rainMm: 0,
    snowMm: 0,
    windSpeedMs: 2,
    windGustMs: null,
    condition: CLEAR,
    ...overrides,
  };
}

/** A full local day in Zagreb: slots at 00, 03, ... 21 UTC are 01, 04, ... 22 local. */
function zagrebDay(date: string, perSlot: (i: number) => Partial<ForecastSlot> = () => ({})) {
  return Array.from({ length: 8 }, (_, i) =>
    slot(`${date}T${String(i * 3).padStart(2, "0")}:00:00Z`, perSlot(i)),
  );
}

describe("slotsForDate", () => {
  it("assigns slots to the city's local day, not the UTC day", () => {
    const slots = [slot("2026-12-18T22:00:00Z"), slot("2026-12-18T23:00:00Z")];
    // 22:00 UTC = 23:00 local (Dec 18); 23:00 UTC = 00:00 local (Dec 19).
    expect(slotsForDate(slots, ZAGREB, "2026-12-18")).toHaveLength(1);
    expect(slotsForDate(slots, ZAGREB, "2026-12-19")).toHaveLength(1);
  });
});

describe("summarizeDay", () => {
  const temps = [-1.4, -2.6, 0.2, 4.4, 6.6, 5.1, 2.2, 0.4];
  const slots = zagrebDay("2026-12-18", (i) => ({
    tempC: temps[i]!,
    feelsLikeC: temps[i]! - 3,
    precipProbability: i === 5 ? 0.83 : 0.1,
    rainMm: i === 5 ? 2.26 : i === 6 ? 0.5 : 0,
    windSpeedMs: i === 4 ? 5 : 2,
    windGustMs: i === 4 ? 10.2 : null,
    condition: i === 5 ? RAIN : CLOUDS,
  }));
  const summary = summarizeDay(slots, ZAGREB, "2026-12-18");

  it("computes rounded min/max temperature and feels-like", () => {
    expect(summary.temperature).toEqual({ minC: -3, maxC: 7 });
    expect(summary.feelsLike).toEqual({ minC: -6, maxC: 4 });
  });

  it("reports max precipitation probability in % and sums rain", () => {
    expect(summary.precipitation).toEqual({ maxProbabilityPct: 83, rainMm: 2.8, snowMm: 0 });
  });

  it("converts wind from m/s to km/h", () => {
    expect(summary.wind).toEqual({ maxSpeedKmh: 18, maxGustKmh: 37 });
  });

  it("picks the most impactful condition of the day", () => {
    expect(summary.condition).toEqual(RAIN);
  });

  it("splits the day into morning, afternoon and evening by local hour", () => {
    // Local hours: 01, 04 | 07, 10 | 13, 16 | 19, 22
    expect(summary.periods.morning?.temperature).toEqual({ minC: 0, maxC: 4 });
    expect(summary.periods.afternoon?.temperature).toEqual({ minC: 5, maxC: 7 });
    expect(summary.periods.afternoon?.condition).toEqual(RAIN);
    expect(summary.periods.evening?.precipitation.rainMm).toBe(0.5);
  });

  it("marks a full day as covered", () => {
    expect(summary.coverage).toEqual({
      fromLocalTime: "01:00",
      toLocalTime: "22:00",
      slotCount: 8,
      isPartial: false,
    });
  });

  it("handles a partial day (today, asked in the afternoon)", () => {
    const afternoonOnly = slots.slice(5); // local 16:00, 19:00, 22:00
    const partial = summarizeDay(afternoonOnly, ZAGREB, "2026-12-18");
    expect(partial.coverage).toMatchObject({ fromLocalTime: "16:00", isPartial: true });
    expect(partial.periods.morning).toBeNull();
    expect(partial.periods.afternoon).not.toBeNull();
    expect(partial.temperature).toEqual({ minC: 0, maxC: 5 });
  });

  it("reports no gusts as null rather than zero", () => {
    const calm = summarizeDay(zagrebDay("2026-12-18"), ZAGREB, "2026-12-18");
    expect(calm.wind.maxGustKmh).toBeNull();
  });

  it("throws when the date has no slots (callers must check availability first)", () => {
    expect(() => summarizeDay(slots, ZAGREB, "2026-12-25")).toThrow(/No forecast slots/);
  });
});

describe("mostSevereCondition", () => {
  it("ranks thunderstorm over rain over clouds over clear", () => {
    expect(mostSevereCondition([CLEAR, CLOUDS, RAIN, STORM, CLOUDS])).toEqual(STORM);
    expect(mostSevereCondition([CLEAR, CLOUDS])).toEqual(CLOUDS);
  });
});
