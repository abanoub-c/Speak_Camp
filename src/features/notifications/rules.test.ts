import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFS } from "@/types/domain";
import {
  evaluateHourlyReminderPlan,
  evaluateStreakRollover,
  isNotificationTypeEnabled,
  isWithinQuietHours,
  matchesReminderHour,
  normalizeNotificationPrefs,
  parseTimeToMinutes,
  shouldSendPushForNotification,
} from "./rules";
import { notificationPrefsInputSchema, pushSubscriptionPayloadSchema } from "./schemas";

describe("notification quiet hours and preferences", () => {
  it("parses HH:MM and HH:MM:SS into minutes since midnight", () => {
    expect(parseTimeToMinutes("00:00")).toBe(0);
    expect(parseTimeToMinutes("07:30:00")).toBe(450);
    expect(parseTimeToMinutes("23:59")).toBe(1439);
    expect(parseTimeToMinutes("25:00")).toBeNull();
    expect(parseTimeToMinutes(null)).toBeNull();
  });

  it("handles daytime quiet hours inclusively at start and exclusively at end", () => {
    expect(isWithinQuietHours(13, 0, "13:00", "15:00")).toBe(true);
    expect(isWithinQuietHours(14, 59, "13:00", "15:00")).toBe(true);
    expect(isWithinQuietHours(15, 0, "13:00", "15:00")).toBe(false);
    expect(isWithinQuietHours(12, 59, "13:00", "15:00")).toBe(false);
  });

  it("handles overnight wrap-around quiet hours (22:00 to 07:00)", () => {
    expect(isWithinQuietHours(22, 0, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(23, 45, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(0, 15, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(6, 59, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(7, 0, "22:00", "07:00")).toBe(false);
    expect(isWithinQuietHours(18, 0, "22:00", "07:00")).toBe(false);
  });

  it("respects category toggles and quiet hours in shouldSendPushForNotification", () => {
    const prefs = {
      ...DEFAULT_NOTIFICATION_PREFS,
      daily_reminder: false,
      quiet_hours_start: "22:00",
      quiet_hours_end: "07:00",
    };

    expect(isNotificationTypeEnabled("daily_reminder", prefs)).toBe(false);
    expect(shouldSendPushForNotification("daily_reminder", prefs, 19, 0)).toBe(false);
    expect(shouldSendPushForNotification("streak_at_risk", prefs, 22, 10)).toBe(false);
    expect(shouldSendPushForNotification("streak_at_risk", prefs, 21, 55)).toBe(true);
    // Test notifications always bypass quiet hours so users can verify push setup anytime
    expect(shouldSendPushForNotification("test", prefs, 23, 30)).toBe(true);
  });

  it("normalizes legacy JSONB missing personal_best safely", () => {
    const normalized = normalizeNotificationPrefs({
      daily_reminder: false,
      quiet_hours_start: "23:00:00",
      quiet_hours_end: "06:30:00",
    });
    expect(normalized.daily_reminder).toBe(false);
    expect(normalized.personal_best).toBe(true);
    expect(normalized.quiet_hours_start).toBe("23:00");
    expect(normalized.quiet_hours_end).toBe("06:30");
  });

  it("matches reminder hours accurately", () => {
    expect(matchesReminderHour("19:30:00", 19)).toBe(true);
    expect(matchesReminderHour("19:30:00", 20)).toBe(false);
    expect(matchesReminderHour(null, 19)).toBe(false);
  });
});

describe("evaluateHourlyReminderPlan", () => {
  it("plans daily reminder at configured hour when goal is not yet met", () => {
    const items = evaluateHourlyReminderPlan({
      localDate: "2026-11-24",
      localHour: 20,
      localDayOfWeek: 2,
      displayName: "Abanob",
      reminderTime: "20:15:00",
      dailyGoalMinutes: 15,
      streakMinMinutes: 5,
      currentStreak: 6,
      todayPracticeSeconds: 180,
      prefs: DEFAULT_NOTIFICATION_PREFS,
      camps: [],
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("daily_reminder");
    expect(items[0]?.dedupeKey).toBe("daily_reminder:2026-11-24");
  });

  it("skips daily reminder when daily goal is already achieved", () => {
    const items = evaluateHourlyReminderPlan({
      localDate: "2026-11-24",
      localHour: 20,
      localDayOfWeek: 2,
      displayName: "Abanob",
      reminderTime: "20:00:00",
      dailyGoalMinutes: 15,
      streakMinMinutes: 5,
      currentStreak: 6,
      todayPracticeSeconds: 15 * 60,
      prefs: DEFAULT_NOTIFICATION_PREFS,
      camps: [],
    });

    expect(items).toHaveLength(0);
  });

  it("fires streak-at-risk at 22:00 local when active streak is not yet qualified today", () => {
    const items = evaluateHourlyReminderPlan({
      localDate: "2026-11-24",
      localHour: 22,
      localDayOfWeek: 2,
      displayName: "Abanob",
      reminderTime: "18:00:00",
      dailyGoalMinutes: 15,
      streakMinMinutes: 5,
      currentStreak: 12,
      todayPracticeSeconds: 120,
      prefs: DEFAULT_NOTIFICATION_PREFS,
      camps: [],
    });

    expect(items.map((i) => i.type)).toEqual(["streak_at_risk"]);
    expect(items[0]?.title).toContain("12-day streak");
  });

  it("plans camp starts tomorrow and ends in 3 days alerts at 09:00 local", () => {
    const items = evaluateHourlyReminderPlan({
      localDate: "2026-11-24",
      localHour: 9,
      localDayOfWeek: 2,
      displayName: "Abanob",
      reminderTime: "20:00:00",
      dailyGoalMinutes: 15,
      streakMinMinutes: 5,
      currentStreak: 0,
      todayPracticeSeconds: 0,
      prefs: DEFAULT_NOTIFICATION_PREFS,
      camps: [
        {
          id: "camp-1",
          name: "December Fluency",
          status: "scheduled",
          start_date: "2026-11-25",
          end_date: "2026-12-24",
          reminder_time: null,
        },
        {
          id: "camp-2",
          name: "November Sprint",
          status: "active",
          start_date: "2026-11-01",
          end_date: "2026-11-27",
          reminder_time: null,
        },
      ],
    });

    expect(items.map((i) => i.type)).toEqual(["camp_starts_tomorrow", "camp_ends_soon"]);
  });

  it("plans weekly summary on Sunday at 18:00 local", () => {
    const items = evaluateHourlyReminderPlan({
      localDate: "2026-11-29",
      localHour: 18,
      localDayOfWeek: 0,
      displayName: "Abanob",
      reminderTime: "09:00:00",
      dailyGoalMinutes: 15,
      streakMinMinutes: 5,
      currentStreak: 5,
      todayPracticeSeconds: 900,
      prefs: DEFAULT_NOTIFICATION_PREFS,
      camps: [],
      weeklySummaryStats: {
        sessionsCount: 7,
        totalMinutes: 112,
        avgWpm: 134.4,
        weekKey: "2026-11-29",
      },
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("weekly_summary");
    expect(items[0]?.body).toContain("112 practice min");
    expect(items[0]?.body).toContain("134 WPM");
  });
});

describe("evaluateStreakRollover", () => {
  it("does nothing when practiced today or yesterday", () => {
    expect(
      evaluateStreakRollover({
        currentStreak: 5,
        lastPracticeDate: "2026-11-23",
        localToday: "2026-11-24",
        streakFreezes: 1,
      }),
    ).toEqual({ action: "none" });
  });

  it("consumes a streak freeze when yesterday was missed and a freeze is available", () => {
    expect(
      evaluateStreakRollover({
        currentStreak: 9,
        lastPracticeDate: "2026-11-22",
        localToday: "2026-11-24",
        streakFreezes: 2,
      }),
    ).toEqual({
      action: "consume_freeze",
      newStreakFreezes: 1,
      protectedDate: "2026-11-23",
    });
  });

  it("resets streak when missed days exceed available freezes", () => {
    expect(
      evaluateStreakRollover({
        currentStreak: 9,
        lastPracticeDate: "2026-11-21",
        localToday: "2026-11-24",
        streakFreezes: 1,
      }),
    ).toEqual({
      action: "reset_streak",
      previousStreak: 9,
    });
  });
});

describe("notification Zod schemas", () => {
  it("validates quiet hours pairs and rejects incomplete/equal ranges", () => {
    const valid = notificationPrefsInputSchema.safeParse({
      daily_reminder: true,
      streak_at_risk: true,
      camp_events: true,
      goal_achieved: true,
      level_up: true,
      personal_best: true,
      weekly_summary: true,
      quiet_hours_enabled: true,
      quiet_hours_start: "22:00",
      quiet_hours_end: "07:00",
      reminder_time: "19:30",
    });
    expect(valid.success).toBe(true);

    const equalTimes = notificationPrefsInputSchema.safeParse({
      daily_reminder: true,
      streak_at_risk: true,
      camp_events: true,
      goal_achieved: true,
      level_up: true,
      personal_best: true,
      weekly_summary: true,
      quiet_hours_enabled: true,
      quiet_hours_start: "22:00",
      quiet_hours_end: "22:00",
      reminder_time: null,
    });
    expect(equalTimes.success).toBe(false);
  });

  it("validates HTTPS Web Push subscriptions", () => {
    const ok = pushSubscriptionPayloadSchema.safeParse({
      endpoint: "https://fcm.googleapis.com/fcm/send/example-token-123456789",
      keys: {
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
    });
    expect(ok.success).toBe(true);

    const badProtocol = pushSubscriptionPayloadSchema.safeParse({
      endpoint: "http://example.com/push",
      keys: { p256dh: "1234567890123", auth: "12345678" },
    });
    expect(badProtocol.success).toBe(false);
  });
});
