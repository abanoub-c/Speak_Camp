import { z } from "zod";
import { isValidTimezone } from "@/lib/date/tz";
import {
  CEFR_LEVELS,
  FREE_THEMES,
  LONG_PAUSE_MAX_MS,
  LONG_PAUSE_MIN_MS,
} from "@/types/domain";

const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const reminderTimeSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || TIME_HH_MM_REGEX.test(val), {
    message: "Enter a valid time in HH:MM format",
  });

export const timezoneSchema = z
  .string()
  .trim()
  .min(1, "Select a timezone")
  .refine((tz) => isValidTimezone(tz), {
    message: "Select a valid IANA timezone",
  });

export const onboardingSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Please enter your name")
    .max(60, "Name must be 60 characters or fewer"),
  cefrLevel: z.enum(CEFR_LEVELS),
  dailyGoalMinutes: z
    .number()
    .int()
    .min(5, "Daily goal must be at least 5 minutes")
    .max(240, "Daily goal must be 240 minutes or fewer"),
  timezone: timezoneSchema,
  reminderTime: reminderTimeSchema,
});

export type OnboardingInput = z.input<typeof onboardingSchema>;
export type OnboardingParsed = z.output<typeof onboardingSchema>;

export const fillerWordsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Filler word cannot be empty")
      .max(30, "Filler phrase is too long"),
  )
  .max(50, "You can track up to 50 filler words")
  .transform((words) => {
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const raw of words) {
      const cleaned = raw.trim();
      const key = cleaned.toLowerCase();
      if (cleaned && !seen.has(key)) {
        seen.add(key);
        deduped.push(cleaned);
      }
    }
    return deduped;
  });

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Please enter your name")
    .max(60, "Name must be 60 characters or fewer"),
  cefrLevel: z.enum(CEFR_LEVELS),
  dailyGoalMinutes: z
    .number()
    .int()
    .min(5, "Daily goal must be at least 5 minutes")
    .max(240, "Daily goal must be 240 minutes or fewer"),
  timezone: timezoneSchema,
  reminderTime: reminderTimeSchema,
  theme: z.enum(FREE_THEMES),
  fillerWords: fillerWordsSchema,
  longPauseMs: z
    .number()
    .int()
    .min(LONG_PAUSE_MIN_MS, `Long pause must be at least ${LONG_PAUSE_MIN_MS} ms`)
    .max(LONG_PAUSE_MAX_MS, `Long pause must be at most ${LONG_PAUSE_MAX_MS} ms`),
  streakMinMinutes: z
    .number()
    .int()
    .min(1, "Streak minimum must be at least 1 minute")
    .max(60, "Streak minimum must be 60 minutes or fewer"),
});

export type UpdateProfileInput = z.input<typeof updateProfileSchema>;
export type UpdateProfileParsed = z.output<typeof updateProfileSchema>;

export const updateThemeSchema = z.object({
  theme: z.enum(FREE_THEMES),
});

export function normalizeTimeForDb(time?: string | null): string | null {
  if (!time) return null;
  const trimmed = time.trim();
  if (!trimmed) return null;
  if (trimmed.length === 5) return `${trimmed}:00`;
  return trimmed;
}

export function formatTimeForInput(time?: string | null): string {
  if (!time) return "";
  return time.slice(0, 5);
}
