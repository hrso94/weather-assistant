/**
 * Date helpers.
 *
 * OpenWeatherMap timestamps are UTC unix seconds. A "day" in this app is a
 * calendar day in the city's local time, derived from the UTC offset in the
 * forecast response (city.timezone, in seconds). The offset is the one valid
 * when the forecast was fetched, so a DST switch inside the 5-day window
 * shifts later local hours by one hour (documented limitation).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today plus this many days ahead: the reach of the free 5 day / 3 hour forecast. */
export const MAX_DAYS_AHEAD = 5;

function shifted(utcSeconds: number, offsetSeconds: number): Date {
  // Shift the instant by the offset and read it back as UTC: this yields the
  // local wall-clock time without depending on the server's own time zone.
  return new Date((utcSeconds + offsetSeconds) * 1000);
}

/** Local calendar date ("YYYY-MM-DD") of a UTC timestamp. */
export function toLocalDate(utcSeconds: number, offsetSeconds: number): string {
  return shifted(utcSeconds, offsetSeconds).toISOString().slice(0, 10);
}

/** Local hour of day (0-23) of a UTC timestamp. */
export function toLocalHour(utcSeconds: number, offsetSeconds: number): number {
  return shifted(utcSeconds, offsetSeconds).getUTCHours();
}

/** Local wall-clock time ("HH:MM") of a UTC timestamp. */
export function toLocalTime(utcSeconds: number, offsetSeconds: number): string {
  return shifted(utcSeconds, offsetSeconds).toISOString().slice(11, 16);
}

/** Whole days from one "YYYY-MM-DD" date to another (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  // Date-only ISO strings parse as UTC midnight, so no DST can skew the difference.
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export type DateCheck =
  | { ok: true }
  | { ok: false; reason: "past" | "too-far" }
  | { ok: false; reason: "not-in-forecast"; availableDates: string[] };

/**
 * Cheap check before calling any API. The city's time zone is not known yet,
 * but every local date on Earth is within one day of the UTC date, so dates
 * outside [UTC today - 1, UTC today + MAX_DAYS_AHEAD + 1] can never be valid.
 */
export function precheckDate(date: string, now: Date): DateCheck {
  const utcToday = now.toISOString().slice(0, 10);
  const diff = daysBetween(utcToday, date);
  if (diff < -1) return { ok: false, reason: "past" };
  if (diff > MAX_DAYS_AHEAD + 1) return { ok: false, reason: "too-far" };
  return { ok: true };
}

/**
 * Precise check once the forecast (and with it the city's UTC offset) is
 * known. "Today" is today in the city, not on the server. The forecast covers
 * about 120 hours from now, so the last day is only partly covered and is
 * missing entirely at some times of day: the available dates are therefore
 * read from the forecast itself instead of being assumed.
 */
export function checkForecastDate(
  date: string,
  now: Date,
  slotTimes: number[],
  offsetSeconds: number,
): DateCheck {
  const localToday = toLocalDate(now.getTime() / 1000, offsetSeconds);
  if (date < localToday) return { ok: false, reason: "past" };
  if (daysBetween(localToday, date) > MAX_DAYS_AHEAD) return { ok: false, reason: "too-far" };

  const availableDates = [...new Set(slotTimes.map((t) => toLocalDate(t, offsetSeconds)))]
    .filter((d) => d >= localToday && daysBetween(localToday, d) <= MAX_DAYS_AHEAD)
    .sort();
  if (!availableDates.includes(date)) {
    return { ok: false, reason: "not-in-forecast", availableDates };
  }
  return { ok: true };
}
