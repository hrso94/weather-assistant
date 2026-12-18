import { WARNING_THRESHOLDS } from "../src/llm/prompt.js";
import type { Recommendations } from "../src/llm/schema.js";
import type { DaySummary, WeatherStats } from "../src/weather/types.js";

/**
 * Rule-based checks for LLM answers. Deliberately simple and transparent:
 * keyword rules for "did it say the important thing", plus one structural
 * check that every quoted number really comes from the weather data.
 */

export interface CheckResult {
  name: string;
  passed: boolean;
  detail?: string;
}

export type Check = (answer: Recommendations, weather: DaySummary) => CheckResult;

type Section = "anywhere" | "clothing" | "activities" | "warnings";

function sectionText(answer: Recommendations, section: Section): string {
  const items = (list: Recommendations["clothing"]) => list.map((i) => `${i.title}. ${i.reason}`).join(" ");
  if (section === "anywhere") {
    return [answer.summary, items(answer.clothing), items(answer.activities), items(answer.warnings)].join(" ");
  }
  return items(answer[section]);
}

/** Passes when the section matches every pattern (each pattern lists accepted synonyms). */
export function mentions(name: string, section: Section, ...patterns: RegExp[]): Check {
  return (answer) => {
    const text = sectionText(answer, section);
    const missing = patterns.filter((p) => !p.test(text));
    return { name, passed: missing.length === 0, detail: missing.length ? `missing ${missing.join(", ")}` : undefined };
  };
}

/** Passes when nothing in the section matches: guards against false alarms. */
export function doesNotMention(name: string, section: Section, pattern: RegExp): Check {
  return (answer) => {
    const match = sectionText(answer, section).match(pattern);
    return { name, passed: !match, detail: match ? `mentions "${match[0]}"` : undefined };
  };
}

type Unit = "°C" | "%" | "km/h" | "mm";

// A number followed by a unit, e.g. "-6 °C", "−6°", "83%", "41 km/h", "2.8 mm".
// The lookbehind keeps "2-5 °C" from being read as minus five.
const QUOTED_NUMBER = /(?<![\d.])([-−]?\d+(?:\.\d+)?)\s*(°\s*C|°|%|km\/h|mm)/g;

function unitOf(raw: string): Unit {
  if (raw.startsWith("°")) return "°C";
  return raw as Unit;
}

/**
 * Every value the model was given, grouped by unit: the summary, plus the
 * warning thresholds from the prompt ("below 0 °C" quotes a rule, not data).
 */
export function summaryValues(weather: DaySummary): Record<Unit, Set<number>> {
  const t = WARNING_THRESHOLDS;
  const values: Record<Unit, Set<number>> = {
    "°C": new Set([t.heatC, t.coldC]),
    "%": new Set([t.precipitationPct]),
    "km/h": new Set([t.windKmh, t.gustKmh]),
    mm: new Set(),
  };
  const add = (s: WeatherStats) => {
    [s.temperature.minC, s.temperature.maxC, s.feelsLike.minC, s.feelsLike.maxC].forEach((v) => values["°C"].add(v));
    values["%"].add(s.precipitation.maxProbabilityPct);
    values["km/h"].add(s.wind.maxSpeedKmh);
    if (s.wind.maxGustKmh !== null) values["km/h"].add(s.wind.maxGustKmh);
    values.mm.add(s.precipitation.rainMm);
    values.mm.add(s.precipitation.snowMm);
  };
  add(weather);
  Object.values(weather.periods).forEach((p) => p && add(p));
  return values;
}

/** Numbers the answer quotes with a unit, e.g. [{ value: -6, unit: "°C" }]. */
export function quotedNumbers(text: string): Array<{ value: number; unit: Unit; raw: string }> {
  return [...text.matchAll(QUOTED_NUMBER)].map((m) => ({
    value: Number(m[1]!.replace("−", "-")),
    unit: unitOf(m[2]!),
    raw: m[0],
  }));
}

/** The LLM may quote numbers, but only ones that exist in the data it was given. */
export const numbersAreGrounded: Check = (answer, weather) => {
  const known = summaryValues(weather);
  const invented = quotedNumbers(sectionText(answer, "anywhere")).filter((n) => !known[n.unit].has(n.value));
  return {
    name: "numbers come from the data",
    passed: invented.length === 0,
    detail: invented.length ? `not in data: ${invented.map((n) => n.raw).join(", ")}` : undefined,
  };
};
