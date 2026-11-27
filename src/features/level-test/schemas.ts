import { z } from "zod";
import {
  AI_PROVIDER_MODES,
  CEFR_LEVELS,
  LEVEL_TEST_MODES,
  LEVEL_TEST_PART_KEYS,
} from "@/types/domain";
import { pauseSegmentSchema } from "@/features/evaluation/schemas";

export const uuidSchema = z.string().uuid("Invalid identifier.");

export const createLevelTestSchema = z.object({
  mode: z.enum(LEVEL_TEST_MODES).default("full"),
});

export const levelTestItemUploadMetaSchema = z.object({
  durationSeconds: z.number().min(0.1).max(300),
  pauses: z.array(pauseSegmentSchema).max(500).default([]),
});

export const levelTestEvaluateBodySchema = z.object({
  provider: z.enum(AI_PROVIDER_MODES).optional(),
  skip: z.boolean().optional(),
});

export const levelTestFinalizeBodySchema = z.object({
  provider: z.enum(AI_PROVIDER_MODES).optional(),
});

export const promptAudioQuerySchema = z.object({
  formId: z.string().regex(/^form-[a-d]$/i, "Unknown test form."),
  key: z.string().regex(/^[a-z0-9_-]{2,40}$/i, "Invalid prompt audio key."),
});

export const levelTestPromptPayloadSchema = z.object({
  audioKey: z.string().optional(),
  title: z.string().min(1),
  instruction: z.string().min(1),
  promptText: z.string(),
  bulletPoints: z.array(z.string()).optional(),
  referenceText: z.string().optional(),
  audioScript: z.string().optional(),
  expectedIdeas: z.array(z.string()).optional(),
  hideTextDuringAudio: z.boolean().optional(),
  maxReplays: z.number().int().min(0).max(5).optional(),
  prepSeconds: z.number().int().min(0).max(120),
  recordSeconds: z.number().int().min(5).max(180),
});

export const taskRubricAiSchema = z.object({
  relevanceScore: z.number().min(0).max(100),
  lexicalRangeScore: z.number().min(0).max(100),
  taskCompletionScore: z.number().min(0).max(100),
  paraphraseScore: z.number().min(0).max(100).optional(),
  contentRetentionScore: z.number().min(0).max(100).optional(),
  retainedIdeas: z.array(z.string()).max(8).optional(),
  missedIdeas: z.array(z.string()).max(8).optional(),
  comment: z.string().min(1).max(400),
});

export const coachRoadmapAiSchema = z.object({
  headline: z.string().min(1).max(200),
  strengths: z.array(z.string().min(1).max(220)).min(1).max(4),
  bottlenecks: z.array(z.string().min(1).max(240)).min(1).max(3),
  nextLevelPlan: z.array(z.string().min(1).max(240)).min(1).max(4),
  recommendedCampFocus: z.string().min(1).max(220),
});

export const levelTestPartKeySchema = z.enum(LEVEL_TEST_PART_KEYS);
export const cefrLevelSchema = z.enum(CEFR_LEVELS);
