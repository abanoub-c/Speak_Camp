import { z } from "zod";
import {
  AI_PROVIDER_MODES,
  CAMP_COLOR_KEYS,
  CEFR_LEVELS,
  REPEAT_TALK_PREP_OPTIONS,
} from "@/types/domain";

export const repeatTalkPatternSchema = z
  .array(
    z
      .number()
      .finite()
      .min(0.5, "Each round must be at least 0.5 minutes (30 seconds).")
      .max(15, "Each round must be 15 minutes or less."),
  )
  .min(2, "Repeat Talk requires at least 2 rounds.")
  .max(6, "Maximum 6 rounds per session.");

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Category name is required.")
    .max(80, "Category name must be 80 characters or fewer."),
  icon: z
    .string()
    .trim()
    .min(1, "Choose an icon.")
    .max(16)
    .default("💬"),
  color: z.enum(CAMP_COLOR_KEYS).default("ember"),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const createTopicSchema = z.object({
  categoryId: z.string().uuid("Invalid category."),
  prompt: z
    .string()
    .trim()
    .min(3, "Topic prompt must be at least 3 characters.")
    .max(300, "Topic prompt must be 300 characters or fewer."),
  cefrLevel: z.enum(CEFR_LEVELS).default("B1"),
});

export type CreateTopicInput = z.infer<typeof createTopicSchema>;

export const createRepeatTalkSessionSchema = z.object({
  categoryId: z.string().uuid("Invalid category.").optional().nullable(),
  topic: z
    .string()
    .trim()
    .min(1, "Choose or write a topic before starting.")
    .max(300, "Topic must be 300 characters or fewer."),
  pattern: repeatTalkPatternSchema.default([4, 3, 2]),
  prepSeconds: z
    .number()
    .refine(
      (v): v is (typeof REPEAT_TALK_PREP_OPTIONS)[number] =>
        (REPEAT_TALK_PREP_OPTIONS as readonly number[]).includes(v),
      { message: "Prep timer must be 0, 30, or 60 seconds." },
    )
    .default(30),
  campId: z.string().uuid("Invalid camp.").optional().nullable(),
  retestOfSessionId: z.string().uuid("Invalid baseline session.").optional().nullable(),
});

export type CreateRepeatTalkSessionInput = z.infer<typeof createRepeatTalkSessionSchema>;

export const updateRepeatTalkTopicSchema = z.object({
  sessionId: z.string().uuid("Invalid session ID."),
  topic: z.string().trim().min(1, "Topic cannot be empty.").max(300),
});

export const finalizeRepeatTalkSessionSchema = z.object({
  sessionId: z.string().uuid("Invalid session ID."),
  provider: z.enum(AI_PROVIDER_MODES).optional(),
});

export const uuidParamSchema = z.string().uuid("Invalid identifier.");
