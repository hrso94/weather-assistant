import { describe, expect, it } from "vitest";
import { sampleDaySummary } from "../test/fixtures.js";
import { doesNotMention, mentions, numbersAreGrounded, quotedNumbers } from "./checks.js";

const answer = (reason: string, warnings: Array<{ title: string; reason: string }> = []) => ({
  summary: "A day.",
  clothing: [{ title: "Rain jacket", reason }],
  activities: [{ title: "Walk", reason: "Fine." }],
  warnings,
});

describe("quotedNumbers", () => {
  it("reads numbers with units, including negative and decimal values", () => {
    const found = quotedNumbers("Feels like −6 °C, 83% rain, 2.8 mm, gusts 37 km/h, max 7°.");
    expect(found.map((n) => [n.value, n.unit])).toEqual([
      [-6, "°C"],
      [83, "%"],
      [2.8, "mm"],
      [37, "km/h"],
      [7, "°C"],
    ]);
  });

  it("does not read a range dash as a minus sign", () => {
    expect(quotedNumbers("between 2-5 °C").map((n) => n.value)).toEqual([5]);
  });

  it("ignores numbers without a unit (times, counts)", () => {
    expect(quotedNumbers("Leave at 16:00 and wear 2 layers")).toEqual([]);
  });
});

describe("numbersAreGrounded", () => {
  it("passes when every quoted value exists in the summary", () => {
    const result = numbersAreGrounded(answer("83% chance of rain, feels like -6 °C."), sampleDaySummary);
    expect(result.passed).toBe(true);
  });

  it("accepts the warning thresholds the prompt gives the model", () => {
    const result = numbersAreGrounded(answer("Ice is likely below 0 °C."), sampleDaySummary);
    expect(result.passed).toBe(true);
  });

  it("fails on an invented value and names it", () => {
    const result = numbersAreGrounded(answer("UV is high and it feels like -9 °C."), sampleDaySummary);
    expect(result).toMatchObject({ passed: false, detail: "not in data: -9 °C" });
  });
});

describe("keyword checks", () => {
  it("mentions() needs every pattern in the given section", () => {
    const a = answer("83% chance of rain.");
    expect(mentions("rain gear", "clothing", /jacket|umbrella/i)(a, sampleDaySummary).passed).toBe(true);
    expect(mentions("rain gear", "warnings", /jacket|umbrella/i)(a, sampleDaySummary).passed).toBe(false);
  });

  it("doesNotMention() reports what it found", () => {
    const result = doesNotMention("no umbrella", "anywhere", /umbrella/i)(answer("Take an umbrella."), sampleDaySummary);
    expect(result).toMatchObject({ passed: false, detail: 'mentions "umbrella"' });
  });
});
