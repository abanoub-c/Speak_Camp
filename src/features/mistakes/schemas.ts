import { z } from "zod";
import { MISTAKE_TYPES } from "@/lib/ai/schemas";
import { pauseSegmentSchema } from "@/features/evaluation/schemas";
import { AI_PROVIDER_MODES, DRILL_ITEM_KINDS } from "@/types/domain";

export const mistakeIdSchema = z.string().uuid("Invalid mistake ID.");

export const addMistakeInputSchema = z.object({
  type: z.enum(MISTAKE_TYPES),
  key: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().min(2, "Title must be at least 2 characters.").max(140),
  explanation: z.string().trim().max(2000).optional().default(""),
  original: z.string().trim().max(1000).optional().default(""),
  correction: z.string().trim().max(1000).optional().default(""),
  context: z.string().trim().max(1000).optional().default(""),
  recordingId: z.string().uuid().nullable().optional(),
});

export type AddMistakeInput = z.infer<typeof addMistakeInputSchema>;

export const generateDrillPackRequestSchema = z.object({
  mistakeId: mistakeIdSchema,
  forceRefresh: z.boolean().optional().default(false),
  itemCount: z.number().int().min(5).max(10).optional().default(6),
  provider: z.enum(AI_PROVIDER_MODES).optional(),
});

export type GenerateDrillPackRequest = z.infer<typeof generateDrillPackRequestSchema>;

export const evaluateDrillMetadataSchema = z.object({
  itemKind: z.enum(DRILL_ITEM_KINDS).default("say_sentence"),
  itemPrompt: z.string().trim().min(1).max(1500),
  instruction: z.string().trim().max(500).optional().default(""),
  targetAnswer: z.string().trim().max(1000).optional().default(""),
  durationSeconds: z.coerce.number().min(0.2).max(300).default(5),
  pauses: z.array(pauseSegmentSchema).max(500).optional().default([]),
  provider: z.enum(AI_PROVIDER_MODES).optional(),
});

export type EvaluateDrillMetadata = z.infer<typeof evaluateDrillMetadataSchema>;

/**
 * Zod schema validating the AI-generated Drill Pack payload (explanation + 3 examples + 5-10 items).
 */
export const aiDrillExampleSchema = z.object({
  sentence: z.string().trim().min(1).max(400),
  highlight: z.string().trim().max(160).catch(""),
  note: z.string().trim().max(300).catch(""),
});

const safeDrillKind = z
  .string()
  .transform((v) => {
    const clean = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (clean === "say_sentence" || clean === "say" || clean === "repeat") return "say_sentence" as const;
    if (clean === "transform" || clean === "rewrite" || clean === "fix") return "transform" as const;
    if (clean === "mini_talk" || clean === "speak" || clean === "free_speak") return "mini_talk" as const;
    return "say_sentence" as const;
  });

export const aiDrillItemSchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  kind: safeDrillKind.catch("say_sentence"),
  instruction: z.string().trim().min(1).max(300),
  prompt: z.string().trim().min(1).max(600),
  hint: z.string().trim().max(300).catch(""),
  targetAnswer: z.string().trim().max(600).catch(""),
  targetSeconds: z.coerce.number().int().min(10).max(60).optional(),
});

export const aiDrillPackResponseSchema = z.object({
  explanation: z.string().trim().min(10).max(1600),
  examples: z.array(aiDrillExampleSchema).min(1).max(5),
  items: z.array(aiDrillItemSchema).min(5).max(10),
});

export type AiDrillPackResponse = z.infer<typeof aiDrillPackResponseSchema>;

export const aiDrillEvalResponseSchema = z.object({
  passed: z.boolean(),
  score: z.coerce
    .number()
    .catch(60)
    .transform((v) => Math.max(0, Math.min(100, Math.round(v)))),
  feedback: z.string().trim().min(1).max(1200),
  improvedSentence: z.string().trim().max(800).catch(""),
});

export type AiDrillEvalResponse = z.infer<typeof aiDrillEvalResponseSchema>;
