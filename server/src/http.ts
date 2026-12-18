/**
 * Thin wrapper around fetch that turns every way an external API can fail
 * into one typed error. Callers then decide what to retry and what to tell
 * the user, without parsing error strings.
 */

export type FetchFn = typeof fetch;

export type UpstreamFailure = "timeout" | "network" | "http" | "invalid-response";

export class UpstreamError extends Error {
  constructor(
    readonly service: string,
    readonly kind: UpstreamFailure,
    message: string,
    readonly status?: number,
    /** From the Retry-After header, when the API sent one. */
    readonly retryAfterMs?: number,
  ) {
    super(`${service}: ${message}`);
    this.name = "UpstreamError";
  }
}

interface FetchJsonOptions {
  service: string;
  timeoutMs: number;
  init?: RequestInit;
}

export async function fetchJson(
  fetchFn: FetchFn,
  url: string,
  { service, timeoutMs, init }: FetchJsonOptions,
): Promise<unknown> {
  // Error messages never include the URL: OpenWeatherMap takes its API key as
  // a query parameter, and these messages end up in logs.
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetchFn(url, { ...init, signal });
  } catch (err) {
    if (isTimeout(err)) throw new UpstreamError(service, "timeout", `no response within ${timeoutMs} ms`);
    throw new UpstreamError(service, "network", `request failed (${errorMessage(err)})`);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new UpstreamError(
      service,
      "http",
      `HTTP ${response.status} ${body.slice(0, 300)}`.trim(),
      response.status,
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }

  try {
    return await response.json();
  } catch (err) {
    if (isTimeout(err)) throw new UpstreamError(service, "timeout", `no response within ${timeoutMs} ms`);
    throw new UpstreamError(service, "invalid-response", "response body is not valid JSON");
  }
}

/** Retry-After is either a number of seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

function isTimeout(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
