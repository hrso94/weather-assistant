import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const valid = {
  OPENWEATHER_API_KEY: "owm-key",
  GROQ_API_KEY: "groq-key",
  GROQ_MODEL: "openai/gpt-oss-20b",
};

describe("loadConfig", () => {
  it("parses a valid environment and defaults PORT to 3000", () => {
    expect(loadConfig(valid)).toEqual({ ...valid, PORT: 3000 });
  });

  it("coerces PORT from string", () => {
    expect(loadConfig({ ...valid, PORT: "8080" }).PORT).toBe(8080);
  });

  it("lists every missing key in one error", () => {
    expect(() => loadConfig({})).toThrow(/OPENWEATHER_API_KEY[\s\S]*GROQ_API_KEY[\s\S]*GROQ_MODEL/);
  });
});
