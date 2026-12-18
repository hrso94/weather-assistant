import { UpstreamError } from "./http.js";

export interface RetryPolicy {
  /** Total attempts, including the first one. */
  maxAttempts: number;
  /** Wait before the 1st retry; doubles for each further retry. */
  baseDelayMs: number;
  /** If the next wait would be longer than this, give up instead of hanging the request. */
  maxDelayMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 10_000 };

export interface RetryHooks {
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (err: UpstreamError, delayMs: number, attempt: number) => void;
}

/**
 * Retry only what can succeed on a second try: rate limits (429), server
 * errors (5xx) and dropped connections. A 400/401 fails the same way every
 * time. A timeout is not retried either: the user has already waited the
 * full timeout, and retrying would multiply that wait.
 */
export function isRetryable(err: unknown): err is UpstreamError {
  if (!(err instanceof UpstreamError)) return false;
  if (err.kind === "network") return true;
  return err.kind === "http" && err.status !== undefined && (err.status === 429 || err.status >= 500);
}

/** Exponential backoff: base, 2×base, 4×base... unless the API says how long to wait. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY,
  { sleep = defaultSleep, onRetry }: RetryHooks = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= policy.maxAttempts || !isRetryable(err)) throw err;
      const delayMs = err.retryAfterMs ?? policy.baseDelayMs * 2 ** (attempt - 1);
      if (delayMs > policy.maxDelayMs) throw err;
      onRetry?.(err, delayMs, attempt);
      await sleep(delayMs);
    }
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
