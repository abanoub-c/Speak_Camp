import { z } from "zod";
import { aiDrillExampleSchema, aiDrillItemSchema } from "@/features/mistakes/schemas";
import { AI_PROVIDER_MODES, LESSON_ATTEMPT_STEPS } from "@/types/domain";

export const lessonIdSchema = z.string().uuid("Invalid lesson ID.");

export const lessonNoticeSchema = z.object({
  yourSentence: z.string().trim().min(1).max(600),
  recordingId: z.string().uuid().nullable().optional(),
  startSec: z.number().min(0).nullable().optional(),
  correction: z.string().trim().min(1).max(600),
  contextNote: z.string().trim().max(400).optional(),
});

export const lessonTrySchema = z.object({
  instruction: z.string().trim().min(1).max(400),
  hint: z.string().trim().min(1).max(400),
});

export const lessonLearnSchema = z.object({
  rule: z.string().trim().min(1).max(800),
  chunk: z.string().trim().max(240).nullable().optional(),
  examples: z.array(aiDrillExampleSchema).min(1).max(5),
});

export const lessonUseSchema = z.object({
  prompt: z.string().trim().min(1).max(600),
  targetSeconds: z.coerce.number().int().min(20).max(120).default(60),
  modelIdea: z.string().trim().max(500).default(""),
});

export const lessonFocusSchema = z.object({
  label: z.string().trim().min(1).max(160),
  targetForms: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
  avoidForms: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
});

export const lessonContentSchema = z.object({
  notice: lessonNoticeSchema,
  tryIt: lessonTrySchema,
  learn: lessonLearnSchema,
  practice: z.array(aiDrillItemSchema).min(3).max(8),
  useIt: lessonUseSchema,
  focus: lessonFocusSchema,
  reasonSummary: z.string().trim().max(240).optional(),
});

export type ValidatedLessonContent = z.infer<typeof lessonContentSchema>;

export const lessonAttemptMetadataSchema = z.object({
  step: z.enum(LESSON_ATTEMPT_STEPS),
  itemId: z.string().trim().min(1).max(80),
  itemPrompt: z.string().trim().min(1).max(1500),
  instruction: z.string().trim().max(500).default("Speak clearly and apply today's target."),
  targetAnswer: z.string().trim().max(1000).default(""),
  reviewId: z.string().uuid().nullable().optional(),
  durationSeconds: z.coerce.number().min(0.2).max(180).default(10),
  pauses: z
    .array(
      z.object({
        start: z.number().min(0),
        end: z.number().min(0),
      }),
    )
    .default([]),
  aiProvider: z.enum(AI_PROVIDER_MODES).optional(),
});

export type LessonAttemptMetadata = z.infer<typeof lessonAttemptMetadataSchema>;

export const completeLessonInputSchema = z.object({
  lessonId: lessonIdSchema,
  durationSeconds: z.coerce.number().int().min(10).max(3600).default(300),
});
