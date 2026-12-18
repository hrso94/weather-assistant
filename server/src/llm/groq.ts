import { z } from "zod";
import { type FetchFn, UpstreamError, fetchJson } from "../http.js";
import type { Logger } from "../logger.js";
import { DEFAULT_RETRY_POLICY, type RetryPolicy, withRetry } from "../retry.js";
import { type AdviceInput, type ChatMessage, buildMessages } from "./prompt.js";
import { type Recommendations, parseRecommendations, recommendationsJsonSchema } from "./schema.js";

/**
 * Groq chat completions (OpenAI-compatible endpoint), called with plain fetch:
 * one POST does not need an SDK, and this way the retry logic is ours, visible
 * and tested.
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const SERVICE = "Groq";
/** One extra generation when the output fails validation, then give up. */
const MAX_GENERATIONS = 2;

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});

export interface Advisor {
  readonly model: string;
  recommend(input: AdviceInput): Promise<Recommendations>;
}

export interface GroqAdvisorOptions {
  apiKey: string;
  model: string;
  fetch?: FetchFn;
  timeoutMs?: number;
  retryPolicy?: RetryPolicy;
  sleep?: (ms: number) => Promise<void>;
  logger?: Logger;
}

export function createGroqAdvisor({
  apiKey,
  model,
  fetch: fetchFn = fetch,
  timeoutMs = 20_000,
  retryPolicy = DEFAULT_RETRY_POLICY,
  sleep,
  logger = console,
}: GroqAdvisorOptions): Advisor {
  async function complete(messages: ChatMessage[]): Promise<string> {
    const started = Date.now();
    const json = await withRetry(
      () =>
        fetchJson(fetchFn, GROQ_URL, {
          service: SERVICE,
          timeoutMs,
          init: {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model,
              messages,
              // Low temperature: consistent advice for the same weather.
              temperature: 0.3,
              response_format: {
                type: "json_schema",
                json_schema: { name: "weather_recommendations", strict: true, schema: recommendationsJsonSchema },
              },
            }),
          },
        }),
      retryPolicy,
      {
        sleep,
        onRetry: (err, delayMs, attempt) => logger.warn(`[groq] ${err.message} - retry ${attempt} in ${delayMs} ms`),
      },
    );

    const parsed = completionSchema.safeParse(json);
    if (!parsed.success) throw new UpstreamError(SERVICE, "invalid-response", "unexpected completion shape");
    const { choices, usage } = parsed.data;
    const tokens = usage ? `, ${usage.prompt_tokens} tokens in / ${usage.completion_tokens} out` : "";
    logger.info(`[groq] ${model} answered in ${Date.now() - started} ms${tokens}`);
    return choices[0]?.message.content ?? "";
  }

  return {
    model,
    async recommend(input) {
      const messages = buildMessages(input);
      for (let generation = 1; generation <= MAX_GENERATIONS; generation++) {
        const result = parseRecommendations(await complete(messages));
        if (result.success) return result.data;
        logger.warn(`[groq] output failed validation (${generation}/${MAX_GENERATIONS}): ${result.error}`);
      }
      throw new UpstreamError(SERVICE, "invalid-response", `output failed validation ${MAX_GENERATIONS} times`);
    },
  };
}
