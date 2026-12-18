import { describe, expect, it } from "vitest";
import { validRecommendations } from "../../test/fixtures.js";
import { parseRecommendations, recommendationsJsonSchema, recommendationsSchema } from "./schema.js";

type JsonNode = { [key: string]: unknown };

/** Every object node in a JSON Schema, depth first. */
function objectNodes(node: unknown): JsonNode[] {
  if (Array.isArray(node)) return node.flatMap(objectNodes);
  if (node === null || typeof node !== "object") return [];
  const own = (node as JsonNode).type === "object" ? [node as JsonNode] : [];
  return [...own, ...Object.values(node).flatMap(objectNodes)];
}

describe("recommendationsSchema", () => {
  it("accepts a well-formed answer", () => {
    expect(recommendationsSchema.safeParse(validRecommendations).success).toBe(true);
  });

  it("rejects an answer without clothing advice", () => {
    expect(recommendationsSchema.safeParse({ ...validRecommendations, clothing: [] }).success).toBe(false);
  });

  it("rejects empty titles and missing reasons", () => {
    const bad = { ...validRecommendations, activities: [{ title: "  " }] };
    expect(recommendationsSchema.safeParse(bad).success).toBe(false);
  });
});

describe("recommendationsJsonSchema (sent to Groq)", () => {
  it("follows strict-mode rules: all properties required, no additional properties", () => {
    const objects = objectNodes(recommendationsJsonSchema);
    expect(objects.length).toBeGreaterThanOrEqual(2); // root + recommendation item
    for (const node of objects) {
      expect(node.additionalProperties).toBe(false);
      expect([...(node.required as string[])].sort()).toEqual(Object.keys(node.properties as object).sort());
    }
  });

  it("leaves out keywords constrained decoding may not support", () => {
    const text = JSON.stringify(recommendationsJsonSchema);
    for (const keyword of ["$schema", "minLength", "maxLength", "minItems", "maxItems"]) {
      expect(text).not.toContain(`"${keyword}"`);
    }
  });

  it("keeps field descriptions, which guide the model", () => {
    expect(JSON.stringify(recommendationsJsonSchema)).toContain("citing the specific values");
  });
});

describe("parseRecommendations", () => {
  it("returns typed data for valid JSON", () => {
    const result = parseRecommendations(JSON.stringify(validRecommendations));
    expect(result).toEqual({ success: true, data: validRecommendations });
  });

  it("reports content that is not JSON", () => {
    expect(parseRecommendations("Sure! Here are some tips")).toEqual({
      success: false,
      error: "content is not valid JSON",
    });
  });

  it("reports schema violations readably", () => {
    const result = parseRecommendations(JSON.stringify({ summary: "x" }));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("clothing");
  });
});
