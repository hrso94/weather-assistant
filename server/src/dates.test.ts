import { describe, expect, it } from "vitest";
import {
  addDays,
  checkForecastDate,
  daysBetween,
  precheckDate,
  toLocalDate,
  toLocalHour,
  toLocalTime,
} from "./dates.js";

const utc = (iso: string) => Date.parse(iso) / 1000;
const HOUR = 3600;

describe("local date and time", () => {
  it("moves a late-evening UTC slot to the next day east of UTC", () => {
    // 23:00 UTC is 01:00 the next day in Zagreb in summer (UTC+2).
    expect(toLocalDate(utc("2026-07-01T23:00:00Z"), 2 * HOUR)).toBe("2026-07-02");
    expect(toLocalHour(utc("2026-07-01T23:00:00Z"), 2 * HOUR)).toBe(1);
  });

  it("moves an early-morning UTC slot to the previous day west of UTC", () => {
    // 03:00 UTC is 22:00 the previous day in New York in winter (UTC-5).
    expect(toLocalDate(utc("2026-12-18T03:00:00Z"), -5 * HOUR)).toBe("2026-12-17");
    expect(toLocalTime(utc("2026-12-18T03:00:00Z"), -5 * HOUR)).toBe("22:00");
  });

  it("handles offsets that are not whole hours", () => {
    // India is UTC+5:30.
    expect(toLocalTime(utc("2026-12-18T21:00:00Z"), 5.5 * HOUR)).toBe("02:30");
    expect(toLocalDate(utc("2026-12-18T21:00:00Z"), 5.5 * HOUR)).toBe("2026-12-19");
  });

  it("counts days between dates across month and year boundaries", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2026-12-18", "2026-12-17")).toBe(-1);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("precheckDate (before the city's time zone is known)", () => {
  const now = new Date("2026-12-18T10:00:00Z");

  it("accepts today and the next 5 days", () => {
    for (let d = 0; d <= 5; d++) {
      expect(precheckDate(addDays("2026-12-18", d), now)).toEqual({ ok: true });
    }
  });

  it("keeps a one-day margin for time zones on both sides", () => {
    expect(precheckDate("2026-12-17", now).ok).toBe(true);
    expect(precheckDate("2026-12-24", now).ok).toBe(true);
  });

  it("rejects dates that are invalid in every time zone", () => {
    expect(precheckDate("2026-12-16", now)).toEqual({ ok: false, reason: "past" });
    expect(precheckDate("2026-12-25", now)).toEqual({ ok: false, reason: "too-far" });
  });
});

describe("checkForecastDate (with the city's UTC offset)", () => {
  // 40 three-hour slots starting at 12:00 UTC, like a forecast fetched shortly before.
  const start = utc("2026-12-18T12:00:00Z");
  const slots = Array.from({ length: 40 }, (_, i) => start + i * 3 * HOUR);
  const zagreb = 1 * HOUR;
  const now = new Date("2026-12-18T10:30:00Z");

  it("accepts a date the forecast covers", () => {
    expect(checkForecastDate("2026-12-20", now, slots, zagreb)).toEqual({ ok: true });
  });

  it("uses the city's today, not the server's", () => {
    // At 20:00 UTC it is already 05:00 the next day in Tokyo (UTC+9).
    const evening = new Date("2026-12-18T20:00:00Z");
    expect(checkForecastDate("2026-12-18", evening, slots, 9 * HOUR)).toEqual({
      ok: false,
      reason: "past",
    });
  });

  it("rejects more than 5 days ahead", () => {
    expect(checkForecastDate("2026-12-24", now, slots, zagreb)).toEqual({
      ok: false,
      reason: "too-far",
    });
  });

  it("reports today as not in the forecast late in the evening, when no slots are left", () => {
    // 23:30 in Zagreb; the next forecast step is already tomorrow at 00:00 local.
    const lateEvening = new Date("2026-12-18T22:30:00Z");
    const fromMidnight = slots.map((t) => t + 11 * HOUR); // first slot 23:00 UTC = 00:00 local, Dec 19
    const check = checkForecastDate("2026-12-18", lateEvening, fromMidnight, zagreb);
    expect(check).toMatchObject({ ok: false, reason: "not-in-forecast" });
  });

  it("reports the available dates when day +5 is not covered yet", () => {
    // The last slot is 09:00 UTC on Dec 23, so Dec 23 is covered, but only
    // its first hours. Drop those to simulate a forecast that ends on Dec 22.
    const shorter = slots.filter((t) => toLocalDate(t, zagreb) <= "2026-12-22");
    expect(checkForecastDate("2026-12-23", now, shorter, zagreb)).toEqual({
      ok: false,
      reason: "not-in-forecast",
      availableDates: ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"],
    });
  });
});
