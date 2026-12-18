import { describe, expect, it, vi } from "vitest";
import { UpstreamError, fetchJson, parseRetryAfter } from "./http.js";
import { withRetry } from "./retry.js";

const policy = { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 1000 };
const http = (status: number, retryAfterMs?: number) =>
  new UpstreamError("Test", "http", `HTTP ${status}`, status, retryAfterMs);

function failingTimes(times: number, err: Error) {
  let calls = 0;
  return vi.fn(async () => {
    calls++;
    if (calls <= times) throw err;
    return "ok";
  });
}

describe("withRetry", () => {
  it("retries a 429 with exponential backoff and then succeeds", async () => {
    const sleep = vi.fn(async () => {});
    const fn = failingTimes(2, http(429));
    await expect(withRetry(fn, policy, { sleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[100], [200]]);
  });

  it("respects Retry-After from the API", async () => {
    const sleep = vi.fn(async () => {});
    await withRetry(failingTimes(1, http(429, 700)), policy, { sleep });
    expect(sleep).toHaveBeenCalledWith(700);
  });

  it("gives up after maxAttempts and rethrows the last error", async () => {
    const fn = failingTimes(5, http(503));
    await expect(withRetry(fn, policy, { sleep: async () => {} })).rejects.toThrow("HTTP 503");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("fails fast when the API asks to wait longer than maxDelayMs", async () => {
    const fn = failingTimes(1, http(429, 60_000));
    await expect(withRetry(fn, policy, { sleep: async () => {} })).rejects.toThrow("HTTP 429");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not retry errors that would fail the same way again", async () => {
    for (const err of [http(400), http(401), new UpstreamError("Test", "timeout", "slow"), new Error("bug")]) {
      const fn = failingTimes(1, err);
      await expect(withRetry(fn, policy, { sleep: async () => {} })).rejects.toBe(err);
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });

  it("retries network errors", async () => {
    const fn = failingTimes(1, new UpstreamError("Test", "network", "ECONNRESET"));
    await expect(withRetry(fn, policy, { sleep: async () => {} })).resolves.toBe("ok");
  });
});

describe("fetchJson", () => {
  const opts = { service: "Test", timeoutMs: 1000 };

  it("maps a non-2xx response to an http error with status and Retry-After", async () => {
    const fetchFn = async () => new Response("slow down", { status: 429, headers: { "retry-after": "2" } });
    await expect(fetchJson(fetchFn, "https://x.test", opts)).rejects.toMatchObject({
      kind: "http",
      status: 429,
      retryAfterMs: 2000,
    });
  });

  it("maps an aborted request to a timeout error", async () => {
    const fetchFn = async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    };
    await expect(fetchJson(fetchFn, "https://x.test", opts)).rejects.toMatchObject({ kind: "timeout" });
  });

  it("maps a connection failure to a network error", async () => {
    const fetchFn = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(fetchJson(fetchFn, "https://x.test", opts)).rejects.toMatchObject({ kind: "network" });
  });

  it("maps a non-JSON body to invalid-response", async () => {
    const fetchFn = async () => new Response("<html>", { status: 200 });
    await expect(fetchJson(fetchFn, "https://x.test", opts)).rejects.toMatchObject({
      kind: "invalid-response",
    });
  });

  it("never puts the URL (and its API key) into the error message", async () => {
    const fetchFn = async () => new Response("{}", { status: 401 });
    const err = (await fetchJson(fetchFn, "https://x.test/?appid=SECRET", opts).catch((e: unknown) => e)) as Error;
    expect(err).toBeInstanceOf(UpstreamError);
    expect(err.message).not.toContain("SECRET");
  });
});

describe("parseRetryAfter", () => {
  it("parses seconds and HTTP dates", () => {
    expect(parseRetryAfter("3")).toBe(3000);
    expect(parseRetryAfter("Fri, 18 Dec 2026 10:00:05 GMT", Date.parse("2026-12-18T10:00:00Z"))).toBe(5000);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter("soon")).toBeUndefined();
  });
});
