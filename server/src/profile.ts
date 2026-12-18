import { z } from "zod";

/** Optional facts about the user that change the advice. */
export const PROFILE_TAGS = ["cold-sensitive", "running", "cycling", "kids", "dog"] as const;
export type ProfileTag = (typeof PROFILE_TAGS)[number];

export const profileSchema = z.object({
  tags: z.array(z.enum(PROFILE_TAGS)).max(PROFILE_TAGS.length).default([]),
  // Free text goes into the prompt, so it is short and treated as data there.
  note: z.string().trim().max(200, "The note can be at most 200 characters.").default(""),
});

export type Profile = z.infer<typeof profileSchema>;

/** How each tag is described to the LLM. */
export const PROFILE_TAG_DESCRIPTIONS: Record<ProfileTag, string> = {
  "cold-sensitive": "gets cold easily",
  running: "plans to go running",
  cycling: "will ride a bicycle",
  kids: "is going out with young children",
  dog: "will walk a dog",
};
