import { z } from "zod";

/**
 * The single source of truth for the LLM's answer: the TypeScript type, the
 * runtime validation and the JSON Schema sent to Groq all come from here.
 * The LLM produces advice only; every number shown in the UI comes from the
 * aggregated forecast instead.
 */

const recommendationSchema = z.object({
  title: z.string().trim().min(1).max(100).describe("Short, actionable recommendation, at most 6 words"),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .describe("One sentence citing the specific values or conditions from the weather summary it relies on"),
});

export const recommendationsSchema = z.object({
  summary: z.string().trim().min(1).max(600).describe("One or two sentences describing the day for this person"),
  clothing: z.array(recommendationSchema).min(1).max(8).describe("What to wear or bring"),
  activities: z
    .array(recommendationSchema)
    .min(1)
    .max(6)
    .describe("What to do, or when and how to do what the user plans"),
  warnings: z.array(recommendationSchema).max(5).describe("Real weather risks only; empty when there are none"),
});

export type Recommendations = z.infer<typeof recommendationsSchema>;

/**
 * JSON Schema for Groq structured outputs in strict mode (constrained
 * decoding: the model cannot produce JSON outside this shape). Strict mode
 * requires every property to be required and additionalProperties: false,
 * which z.toJSONSchema produces for plain objects. Length and count limits
 * are removed: constrained decoders support only part of JSON Schema, and
 * Zod enforces those limits on the response anyway.
 */
export const recommendationsJsonSchema = stripKeywords(z.toJSONSchema(recommendationsSchema), [
  "$schema",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
]);

function stripKeywords(node: unknown, keywords: string[]): unknown {
  if (Array.isArray(node)) return node.map((n) => stripKeywords(n, keywords));
  if (node === null || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !keywords.includes(key))
      .map(([key, value]) => [key, stripKeywords(value, keywords)]),
  );
}

export type ParseResult = { success: true; data: Recommendations } | { success: false; error: string };

/** Strict mode guarantees the shape; Zod is the second line of defence (limits, empty strings, other models). */
export function parseRecommendations(content: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return { success: false, error: "content is not valid JSON" };
  }
  const result = recommendationsSchema.safeParse(json);
  return result.success
    ? { success: true, data: result.data }
    : { success: false, error: z.prettifyError(result.error) };
}
