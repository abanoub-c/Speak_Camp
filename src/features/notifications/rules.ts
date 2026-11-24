import { diffCalendarDays } from "@/lib/date/camp-days";
import {
  DEFAULT_NOTIFICATION_PREFS,
  type NotificationPrefs,
  type NotificationType,
} from "@/types/domain";

export interface PlannedNotification {
  type: NotificationType;
  title: string;
  body: string;
  link: string;
  dedupeKey: string;
  metadata?: Record<string, unknown>;
}

/**
 * Safely merges partial/legacy JSONB notification_prefs with all defaults.
 */
export function normalizeNotificationPrefs(raw: unknown): NotificationPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    daily_reminder:
      typeof obj.daily_reminder === "boolean"
        ? obj.daily_reminder
        : DEFAULT_NOTIFICATION_PREFS.daily_reminder,
    streak_at_risk:
      typeof obj.streak_at_risk === "boolean"
        ? obj.streak_at_risk
        : DEFAULT_NOTIFICATION_PREFS.streak_at_risk,
    camp_events:
      typeof obj.camp_events === "boolean"
        ? obj.camp_events
        : DEFAULT_NOTIFICATION_PREFS.camp_events,
    goal_achieved:
      typeof obj.goal_achieved === "boolean"
        ? obj.goal_achieved
        : DEFAULT_NOTIFICATION_PREFS.goal_achieved,
    level_up:
      typeof obj.level_up === "boolean" ? obj.level_up : DEFAULT_NOTIFICATION_PREFS.level_up,
    personal_best:
      typeof obj.personal_best === "boolean"
        ? obj.personal_best
        : DEFAULT_NOTIFICATION_PREFS.personal_best,
    weekly_summary:
      typeof obj.weekly_summary === "boolean"
        ? obj.weekly_summary
        : DEFAULT_NOTIFICATION_PREFS.weekly_summary,
    quiet_hours_start:
      typeof obj.quiet_hours_start === "string" && obj.quiet_hours_start.trim().length >= 5
        ? obj.quiet_hours_start.trim().slice(0, 5)
        : null,
    quiet_hours_end:
      typeof obj.quiet_hours_end === "string" && obj.quiet_hours_end.trim().length >= 5
        ? obj.quiet_hours_end.trim().slice(0, 5)
        : null,
  };
}

/**
 * Checks whether a notification type is allowed by the user's category preferences.
 */
export function isNotificationTypeEnabled(
  type: NotificationType,
  prefs: NotificationPrefs,
): boolean {
  switch (type) {
    case "daily_reminder":
      return prefs.daily_reminder;
    case "streak_at_risk":
    case "streak_milestone":
      return prefs.streak_at_risk;
    case "camp_starts_tomorrow":
    case "camp_ends_soon":
    case "camp_completed":
      return prefs.camp_events;
    case "goal_achieved":
      return prefs.goal_achieved;
    case "level_up":
      return prefs.level_up;
    case "personal_best":
      return prefs.personal_best;
    case "weekly_summary":
      return prefs.weekly_summary;
    case "test":
      return true;
  }
}

/**
 * Parses "HH:MM" or "HH:MM:SS" into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

/**
 * Returns true if the given local hour & minute fall inside quiet hours.
 * Supports both daytime ranges (e.g. 13:00–15:00) and overnight ranges (e.g. 22:00–07:00).
 * Start is inclusive, end is exclusive.
 */
export function isWithinQuietHours(
  localHour: number,
  localMinute: number,
  quietStart?: string | null,
  quietEnd?: string | null,
): boolean {
  const startMin = parseTimeToMinutes(quietStart);
  const endMin = parseTimeToMinutes(quietEnd);
  if (startMin === null || endMin === null || startMin === endMin) {
    return false;
  }

  const normalizedHour = ((Math.floor(localHour) % 24) + 24) % 24;
  const normalizedMinute = Math.max(0, Math.min(59, Math.floor(localMinute)));
  const currentMin = normalizedHour * 60 + normalizedMinute;

  if (startMin < endMin) {
    // Daytime window (e.g., 13:00 -> 15:00)
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight wrap-around window (e.g., 22:00 -> 07:00)
  return currentMin >= startMin || currentMin < endMin;
}

/**
 * Determines whether a Web Push alert should be delivered right now.
 * Note: In-app notifications can still be recorded during quiet hours so users
 * see them next time they open SpeakCamp; push delivery is muted during quiet hours.
 */
export function shouldSendPushForNotification(
  type: NotificationType,
  prefs: NotificationPrefs,
  localHour: number,
  localMinute: number,
  options?: { bypassQuietHours?: boolean },
): boolean {
  if (!isNotificationTypeEnabled(type, prefs)) {
    return false;
  }
  if (options?.bypassQuietHours || type === "test") {
    return true;
  }
  return !isWithinQuietHours(
    localHour,
    localMinute,
    prefs.quiet_hours_start,
    prefs.quiet_hours_end,
  );
}

/**
 * Checks if a configured time string (e.g. "19:30:00") falls within the given local hour (0..23).
 */
export function matchesReminderHour(
  reminderTime: string | null | undefined,
  localHour: number,
): boolean {
  const mins = parseTimeToMinutes(reminderTime);
  if (mins === null) return false;
  const targetHour = Math.floor(mins / 60);
  const normalizedHour = ((Math.floor(localHour) % 24) + 24) % 24;
  return targetHour === normalizedHour;
}

export interface HourlyReminderCampInput {
  id: string;
  name: string;
  status: string;
  start_date: string;
  end_date: string;
  reminder_time: string | null;
}

export interface HourlyReminderContext {
  localDate: string; // YYYY-MM-DD in user's tz
  localHour: number; // 0..23 in user's tz
  localDayOfWeek: number; // 0 = Sunday .. 6 = Saturday in user's tz
  displayName: string;
  reminderTime: string | null;
  dailyGoalMinutes: number;
  streakMinMinutes: number;
  currentStreak: number;
  todayPracticeSeconds: number;
  prefs: NotificationPrefs;
  camps: HourlyReminderCampInput[];
  weeklySummaryStats?: {
    sessionsCount: number;
    totalMinutes: number;
    avgWpm: number | null;
    weekKey: string; // e.g. "2026-11-22" (Sunday local date)
  };
}

/**
 * Pure hourly planner executed by `/api/cron/reminders` for each onboarded user.
 * Produces deduplicated notifications for:
 * - Daily practice reminder (at profile or active camp reminder hour)
 * - Streak at risk (22:00 local — 2 hours before midnight if not qualified today)
 * - Camp starts tomorrow / Camp ends in 3 days (at 09:00 local or reminder hour)
 * - Weekly summary on Sunday (at 18:00 local)
 */
export function evaluateHourlyReminderPlan(
  ctx: HourlyReminderContext,
): PlannedNotification[] {
  const planned: PlannedNotification[] = [];
  const todayMinutes = Math.floor(Math.max(0, ctx.todayPracticeSeconds) / 60);
  const qualifiedForStreakToday =
    ctx.todayPracticeSeconds >= Math.max(1, ctx.streakMinMinutes) * 60;
  const hitDailyGoalToday =
    ctx.todayPracticeSeconds >= Math.max(1, ctx.dailyGoalMinutes) * 60;

  // 1. Daily practice reminder
  if (ctx.prefs.daily_reminder && !hitDailyGoalToday) {
    const activeCampReminders = ctx.camps
      .filter((c) => c.status === "active" && Boolean(c.reminder_time))
      .map((c) => c.reminder_time);

    const effectiveReminderTimes = [
      ctx.reminderTime,
      ...activeCampReminders,
    ].filter((t): t is string => Boolean(t));

    // Fall back to 19:00 local if the user has daily reminders enabled but never picked a time
    const matchesAny =
      effectiveReminderTimes.length > 0
        ? effectiveReminderTimes.some((t) => matchesReminderHour(t, ctx.localHour))
        : ctx.localHour === 19;

    if (matchesAny) {
      const remainingMins = Math.max(1, ctx.dailyGoalMinutes - todayMinutes);
      planned.push({
        type: "daily_reminder",
        title: "Time for Speaking Camp 🔥",
        body:
          todayMinutes > 0
            ? `You have ${todayMinutes} min logged today — just ${remainingMins} min left to hit your daily goal.`
            : `Ready for your ${ctx.dailyGoalMinutes}-minute speaking session? Jump into Shadowing or Repeat Talk.`,
        link: "/today",
        dedupeKey: `daily_reminder:${ctx.localDate}`,
      });
    }
  }

  // 2. Streak at risk (2 hours before local midnight = 22:00 local)
  if (
    ctx.prefs.streak_at_risk &&
    ctx.localHour === 22 &&
    ctx.currentStreak > 0 &&
    !qualifiedForStreakToday
  ) {
    const neededMins = Math.max(1, ctx.streakMinMinutes - todayMinutes);
    planned.push({
      type: "streak_at_risk",
      title: `Keep your ${ctx.currentStreak}-day streak alive!`,
      body: `2 hours left before midnight. Practice ${neededMins} more minute${neededMins === 1 ? "" : "s"} today to protect your fire.`,
      link: "/today",
      dedupeKey: `streak_at_risk:${ctx.localDate}`,
      metadata: { currentStreak: ctx.currentStreak },
    });
  }

  // 3. Camp events (starts tomorrow, ends in 3 days) — check at 09:00 local or user's reminder hour
  const isCampEventHour =
    ctx.localHour === 9 || matchesReminderHour(ctx.reminderTime, ctx.localHour);
  if (ctx.prefs.camp_events && isCampEventHour) {
    for (const camp of ctx.camps) {
      if (camp.status === "scheduled" || camp.status === "active") {
        const daysUntilStart = diffCalendarDays(ctx.localDate, camp.start_date);
        if (daysUntilStart === 1) {
          planned.push({
            type: "camp_starts_tomorrow",
            title: `${camp.name} starts tomorrow`,
            body: "Get ready! Your scheduled speaking camp kicks off tomorrow morning.",
            link: `/camps/${camp.id}`,
            dedupeKey: `camp_starts_tomorrow:${camp.id}`,
            metadata: { campId: camp.id },
          });
        }

        const daysUntilEnd = diffCalendarDays(ctx.localDate, camp.end_date);
        if (camp.status === "active" && daysUntilEnd === 3) {
          planned.push({
            type: "camp_ends_soon",
            title: `3 days left in ${camp.name}`,
            body: "Final stretch! Stay consistent over the last 3 days to earn the +200 pt camp bonus.",
            link: `/camps/${camp.id}`,
            dedupeKey: `camp_ends_soon:${camp.id}`,
            metadata: { campId: camp.id },
          });
        }
      }
    }
  }

  // 4. Weekly summary (Sunday at 18:00 local)
  if (
    ctx.prefs.weekly_summary &&
    ctx.localDayOfWeek === 0 &&
    ctx.localHour === 18 &&
    ctx.weeklySummaryStats
  ) {
    const { sessionsCount, totalMinutes, avgWpm, weekKey } = ctx.weeklySummaryStats;
    const wpmSnippet = avgWpm !== null ? ` · Avg ${Math.round(avgWpm)} WPM` : "";
    planned.push({
      type: "weekly_summary",
      title: "Your weekly SpeakCamp recap",
      body:
        sessionsCount > 0
          ? `This week: ${sessionsCount} session${sessionsCount === 1 ? "" : "s"}, ${totalMinutes} practice min${wpmSnippet}. Check your Progress charts!`
          : "New week ahead! Set aside 10 minutes today to restart your speaking rhythm.",
      link: "/progress",
      dedupeKey: `weekly_summary:${weekKey}`,
      metadata: { sessionsCount, totalMinutes, avgWpm },
    });
  }

  return planned;
}

export interface StreakRolloverInput {
  currentStreak: number;
  lastPracticeDate: string | null;
  localToday: string;
  streakFreezes: number;
}

export type StreakRolloverDecision =
  | { action: "none" }
  | {
      action: "consume_freeze";
      newStreakFreezes: number;
      protectedDate: string;
    }
  | {
      action: "reset_streak";
      previousStreak: number;
    };

/**
 * Pure daily-rollover decision for a user's streak when local midnight has passed.
 * - If gap <= 1 (practiced today or yesterday): no rollover action needed.
 * - If gap === 2 (missed exactly yesterday) and streakFreezes >= 1: consume 1 freeze
 *   and advance `last_practice_date` by 1 day so the streak survives intact.
 * - Otherwise (gap >= 2 and insufficient freezes): reset `current_streak` to 0.
 */
export function evaluateStreakRollover(
  input: StreakRolloverInput,
): StreakRolloverDecision {
  const streak = Math.max(0, input.currentStreak);
  if (streak === 0 || !input.lastPracticeDate) {
    return { action: "none" };
  }

  const gap = diffCalendarDays(input.lastPracticeDate, input.localToday);
  if (gap <= 1) {
    return { action: "none" };
  }

  const missedDays = gap - 1;
  const freezes = Math.max(0, input.streakFreezes);

  if (missedDays === 1 && freezes >= 1) {
    // Advance last_practice_date by 1 day (the frozen yesterday)
    const [y, m, d] = input.lastPracticeDate.split("-").map(Number);
    const nextDate = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + 1));
    const protectedDate = nextDate.toISOString().slice(0, 10);
    return {
      action: "consume_freeze",
      newStreakFreezes: freezes - 1,
      protectedDate,
    };
  }

  if (freezes >= missedDays) {
    // Cover the gap with freezes up to yesterday
    const [y, m, d] = input.lastPracticeDate.split("-").map(Number);
    const advanced = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + missedDays));
    return {
      action: "consume_freeze",
      newStreakFreezes: freezes - missedDays,
      protectedDate: advanced.toISOString().slice(0, 10),
    };
  }

  return {
    action: "reset_streak",
    previousStreak: streak,
  };
}
