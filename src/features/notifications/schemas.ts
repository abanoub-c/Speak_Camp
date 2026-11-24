import { z } from "zod";
import { NOTIFICATION_TYPES } from "@/types/domain";

const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

const optionalTimeSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => {
    if (!val || val.length === 0) return null;
    return val.slice(0, 5);
  })
  .refine((val) => val === null || TIME_HH_MM_REGEX.test(val), {
    message: "Enter a valid time in HH:MM format",
  });

export const notificationPrefsInputSchema = z
  .object({
    daily_reminder: z.boolean(),
    streak_at_risk: z.boolean(),
    camp_events: z.boolean(),
    goal_achieved: z.boolean(),
    level_up: z.boolean(),
    personal_best: z.boolean(),
    weekly_summary: z.boolean(),
    quiet_hours_enabled: z.boolean().optional(),
    quiet_hours_start: optionalTimeSchema,
    quiet_hours_end: optionalTimeSchema,
    reminder_time: optionalTimeSchema,
  })
  .superRefine((data, ctx) => {
    const hasStart = Boolean(data.quiet_hours_start);
    const hasEnd = Boolean(data.quiet_hours_end);
    if (data.quiet_hours_enabled === true && (!hasStart || !hasEnd)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose both a start and end time for quiet hours",
        path: ["quiet_hours_start"],
      });
    }
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Set both quiet hours start and end times, or leave both blank",
        path: [hasStart ? "quiet_hours_end" : "quiet_hours_start"],
      });
    }
    if (hasStart && hasEnd && data.quiet_hours_start === data.quiet_hours_end) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Quiet hours start and end cannot be identical",
        path: ["quiet_hours_end"],
      });
    }
  });

export type NotificationPrefsFormInput = z.input<typeof notificationPrefsInputSchema>;
export type NotificationPrefsFormParsed = z.output<typeof notificationPrefsInputSchema>;

export const pushSubscriptionPayloadSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(10, "Invalid push endpoint")
    .max(2048, "Push endpoint is too long")
    .refine(
      (url) => {
        try {
          const parsed = new URL(url);
          return parsed.protocol === "https:" || parsed.hostname === "localhost";
        } catch {
          return false;
        }
      },
      { message: "Push endpoint must be a valid HTTPS URL" },
    ),
  keys: z.object({
    p256dh: z.string().trim().min(10, "Missing p256dh key").max(512),
    auth: z.string().trim().min(6, "Missing auth key").max(256),
  }),
  userAgent: z.string().trim().max(400).optional(),
});

export type PushSubscriptionPayload = z.infer<typeof pushSubscriptionPayloadSchema>;

export const unsubscribePayloadSchema = z.object({
  endpoint: z.string().trim().min(10).max(2048).optional(),
});

export const notificationIdSchema = z.object({
  notificationId: z.string().uuid("Invalid notification ID"),
});

export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
