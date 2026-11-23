import { z } from "zod";
import { reminderTimeSchema } from "@/features/profile/schemas";
import {
  CAMP_COLOR_KEYS,
  CAMP_STATUSES,
  CEFR_LEVELS,
  GOAL_DIRECTIONS,
  REPEAT_TALK_TOPIC_MODES,
  SHADOWING_SOURCES,
} from "@/types/domain";
import { METRIC_DEFINITION_MAP, TRACKABLE_METRIC_KEYS } from "./constants";

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const dateKeySchema = z
  .string()
  .trim()
  .regex(DATE_KEY_REGEX, "Use YYYY-MM-DD date format")
  .refine(
    (val) => {
      const [y, m, d] = val.split("-").map(Number);
      if (!y || !m || !d) return false;
      const date = new Date(Date.UTC(y, m - 1, d));
      return (
        date.getUTCFullYear() === y &&
        date.getUTCMonth() === m - 1 &&
        date.getUTCDate() === d
      );
    },
    { message: "Enter a valid calendar date" },
  );

export const shadowingSettingsSchema = z.object({
  dailyMinutes: z
    .number()
    .int()
    .min(5, "Daily shadowing must be at least 5 minutes")
    .max(180, "Daily shadowing must be 180 minutes or fewer"),
  levels: z
    .array(z.enum(CEFR_LEVELS))
    .min(1, "Choose at least one CEFR level")
    .transform((arr) => Array.from(new Set(arr))),
  categories: z
    .array(z.string().trim().min(1).max(50))
    .max(12, "Choose up to 12 categories")
    .transform((arr) => Array.from(new Set(arr))),
  source: z.enum(SHADOWING_SOURCES),
  repetitionsPerClip: z
    .number()
    .int()
    .min(1, "At least 1 repetition per clip")
    .max(10, "Up to 10 repetitions per clip"),
});

export type ShadowingSettingsInput = z.input<typeof shadowingSettingsSchema>;
export type ShadowingSettingsParsed = z.output<typeof shadowingSettingsSchema>;

export const repeatTalkSettingsSchema = z.object({
  pattern: z
    .array(
      z
        .number()
        .min(0.5, "Each round must be at least 0.5 minutes")
        .max(15, "Each round must be 15 minutes or fewer"),
    )
    .min(2, "Add at least 2 rounds (e.g. 4 / 3 / 2)")
    .max(6, "Up to 6 rounds per session"),
  categoryIds: z
    .array(z.string().trim().min(1).max(60))
    .min(1, "Pick at least one Repeat Talk category")
    .max(14, "Pick up to 14 categories")
    .transform((arr) => Array.from(new Set(arr))),
  sessionsPerDay: z
    .number()
    .int()
    .min(1, "At least 1 session per day")
    .max(5, "Up to 5 sessions per day"),
  topicMode: z.enum(REPEAT_TALK_TOPIC_MODES),
  prepSeconds: z.union([z.literal(0), z.literal(30), z.literal(60)]),
});

export type RepeatTalkSettingsInput = z.input<typeof repeatTalkSettingsSchema>;
export type RepeatTalkSettingsParsed = z.output<typeof repeatTalkSettingsSchema>;

export const campExerciseInputSchema = z.discriminatedUnion("exerciseType", [
  z.object({
    exerciseType: z.literal("shadowing"),
    settings: shadowingSettingsSchema,
  }),
  z.object({
    exerciseType: z.literal("repeat_talk"),
    settings: repeatTalkSettingsSchema,
  }),
]);

export type CampExerciseInput = z.input<typeof campExerciseInputSchema>;
export type CampExerciseParsed = z.output<typeof campExerciseInputSchema>;

export const campGoalInputSchema = z
  .object({
    metricKey: z.enum(TRACKABLE_METRIC_KEYS),
    target: z.number().finite().nullable(),
    direction: z.enum(GOAL_DIRECTIONS),
  })
  .superRefine((goal, ctx) => {
    if (goal.target === null) return;
    const def = METRIC_DEFINITION_MAP[goal.metricKey];
    if (goal.target < def.min || goal.target > def.max) {
      ctx.addIssue({
        code: "custom",
        path: ["target"],
        message: `${def.label} target must be between ${def.min} and ${def.max} ${def.unit}`,
      });
    }
  });

export type CampGoalInput = z.input<typeof campGoalInputSchema>;
export type CampGoalParsed = z.output<typeof campGoalInputSchema>;

export const practiceWeekdaysSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1, "Choose at least one practice weekday")
  .max(7)
  .transform((days) => Array.from(new Set(days)).sort((a, b) => a - b));

export const campBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Camp name must be at least 2 characters")
    .max(80, "Camp name must be 80 characters or fewer"),
  emoji: z
    .string()
    .trim()
    .min(1, "Pick an emoji")
    .max(16),
  color: z.enum(CAMP_COLOR_KEYS),
  description: z
    .string()
    .trim()
    .max(300, "Description must be 300 characters or fewer")
    .default(""),
  startDate: dateKeySchema,
  endDate: dateKeySchema,
  numDays: z
    .number()
    .int()
    .min(1, "Camp must have at least 1 practice day")
    .max(365, "Camp can be at most 365 practice days"),
  practiceWeekdays: practiceWeekdaysSchema,
  reminderTime: reminderTimeSchema,
  exercises: z
    .array(campExerciseInputSchema)
    .min(1, "Select at least one exercise for your camp")
    .refine(
      (list) => new Set(list.map((e) => e.exerciseType)).size === list.length,
      "Each exercise type can only be added once per camp",
    ),
  goals: z
    .array(campGoalInputSchema)
    .max(15)
    .refine(
      (list) => new Set(list.map((g) => g.metricKey)).size === list.length,
      "Each metric can only be tracked once per camp",
    ),
});

export const createCampSchema = campBaseSchema.superRefine((data, ctx) => {
  if (data.endDate < data.startDate) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "End date must be on or after the start date",
    });
  }
});

export type CreateCampInput = z.input<typeof createCampSchema>;
export type CreateCampParsed = z.output<typeof createCampSchema>;

export const updateCampSchema = createCampSchema;
export type UpdateCampInput = CreateCampInput;
export type UpdateCampParsed = CreateCampParsed;

export const campIdSchema = z.string().uuid("Invalid camp ID");

export const campStatusSchema = z.enum(CAMP_STATUSES);
