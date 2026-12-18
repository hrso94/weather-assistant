import { describe, expect, it } from "vitest";
import { groqCompletion, sampleDaySummary, validRecommendations, zagreb } from "../../test/fixtures.js";
import { silentLogger } from "../logger.js";
import { createGroqAdvisor } from "./groq.js";

const input = { location: zagreb, date: "2026-12-18", weather: sampleDaySummary, profile: { tags: [], note: "" } };

/** A fake fetch that answers each call with the next response in the list. */
function sequence(...responses: Array<() => Response>) {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const fetchFn = async (url: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(url), init });
    const next = responses[requests.length - 1];
    if (!next) throw new Error("unexpected extra request");
    return next();
  };
  return { fetchFn, requests };
}

const ok = (content: unknown) => () =>
  Response.json(groqCompletion(typeof content === "string" ? content : JSON.stringify(content)));

const advisor = (fetchFn: typeof fetch) =>
  createGroqAdvisor({ apiKey: "gsk_test", model: "test-model", fetch: fetchFn, sleep: async () => {}, logger: silentLogger });

describe("createGroqAdvisor", () => {
  it("requests strict structured output from the configured model", async () => {
    const { fetchFn, requests } = sequence(ok(validRecommendations));
    await advisor(fetchFn).recommend(input);

    const body = JSON.parse(String(requests[0]?.init?.body));
    expect(requests[0]?.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(requests[0]?.init?.headers).get("authorization")).toBe("Bearer gsk_test");
    expect(body.model).toBe("test-model");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
  });

  it("returns validated recommendations", async () => {
    const { fetchFn } = sequence(ok(validRecommendations));
    await expect(advisor(fetchFn).recommend(input)).resolves.toEqual(validRecommendations);
  });

  it("asks once more when the output fails validation", async () => {
    const { fetchFn, requests } = sequence(ok({ summary: "incomplete" }), ok(validRecommendations));
    await expect(advisor(fetchFn).recommend(input)).resolves.toEqual(validRecommendations);
    expect(requests).toHaveLength(2);
  });

  it("gives up after two invalid outputs", async () => {
    const { fetchFn } = sequence(ok("not json"), ok("still not json"));
    await expect(advisor(fetchFn).recommend(input)).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("retries a 429 rate limit before succeeding", async () => {
    const { fetchFn, requests } = sequence(
      () => new Response("rate limited", { status: 429, headers: { "retry-after": "1" } }),
      ok(validRecommendations),
    );
    await expect(advisor(fetchFn).recommend(input)).resolves.toEqual(validRecommendations);
    expect(requests).toHaveLength(2);
  });
});
