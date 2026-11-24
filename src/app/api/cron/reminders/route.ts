import { NextResponse } from "next/server";
import { toZonedTime } from "date-fns-tz";
import {
  evaluateHourlyReminderPlan,
  normalizeNotificationPrefs,
  type HourlyReminderCampInput,
} from "@/features/notifications/rules";
import { createAndDeliverNotification } from "@/features/notifications/service";
import { verifyCronRequest } from "@/lib/cron/auth";
import { getLocalToday, resolveTimezone } from "@/lib/date/tz";
import { createAdminClient } from "@/lib/supabase/admin";

function subtractDaysIso(localDate: string, days: number): string {
  const [y, m, d] = localDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) - days));
  return dt.toISOString().slice(0, 10);
}

async function runHourlyReminders(request: Request) {
  const authError = verifyCronRequest(request);
  if (authError) return authError;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Supabase admin client unavailable.",
      },
      { status: 503 },
    );
  }

  const now = new Date();
  const { data: profiles, error: profilesError } = await admin
    .from("profiles")
    .select(
      "id, display_name, timezone, daily_goal_minutes, reminder_time, streak_min_minutes, notification_prefs",
    )
    .eq("onboarded", true);

  if (profilesError) {
    return NextResponse.json(
      { ok: false, error: profilesError.message },
      { status: 500 },
    );
  }

  const allProfiles = profiles ?? [];
  if (allProfiles.length === 0) {
    return NextResponse.json({
      ok: true,
      checkedUsers: 0,
      plannedCount: 0,
      createdCount: 0,
      pushDelivered: 0,
    });
  }

  const userIds = allProfiles.map((p) => p.id);
  const sevenDaysAgoIso = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: statsRows }, { data: campRows }, { data: recentSessions }] = await Promise.all([
    admin
      .from("user_stats")
      .select("user_id, current_streak")
      .in("user_id", userIds),
    admin
      .from("camps")
      .select("id, user_id, name, status, start_date, end_date, reminder_time")
      .in("user_id", userIds)
      .in("status", ["active", "scheduled"]),
    admin
      .from("practice_sessions")
      .select("id, user_id, local_date, duration_seconds, status")
      .in("user_id", userIds)
      .eq("status", "done")
      .gte("started_at", sevenDaysAgoIso),
  ]);

  const statsByUser = new Map<string, number>();
  for (const s of statsRows ?? []) {
    statsByUser.set(s.user_id, s.current_streak);
  }

  const campsByUser = new Map<string, HourlyReminderCampInput[]>();
  for (const c of campRows ?? []) {
    const list = campsByUser.get(c.user_id) ?? [];
    list.push({
      id: c.id,
      name: c.name,
      status: c.status,
      start_date: c.start_date,
      end_date: c.end_date,
      reminder_time: c.reminder_time,
    });
    campsByUser.set(c.user_id, list);
  }

  const sessionsByUser = new Map<
    string,
    Array<{ local_date: string; duration_seconds: number }>
  >();
  for (const s of recentSessions ?? []) {
    const list = sessionsByUser.get(s.user_id) ?? [];
    list.push({ local_date: s.local_date, duration_seconds: s.duration_seconds });
    sessionsByUser.set(s.user_id, list);
  }

  let plannedCount = 0;
  let createdCount = 0;
  let pushDelivered = 0;

  for (const profile of allProfiles) {
    const tz = resolveTimezone(profile.timezone);
    const localDate = getLocalToday(tz, now);
    const zoned = toZonedTime(now, tz);
    const localHour = zoned.getHours();
    const localDayOfWeek = zoned.getDay();
    const prefs = normalizeNotificationPrefs(profile.notification_prefs);
    const userSessions = sessionsByUser.get(profile.id) ?? [];

    const todayPracticeSeconds = userSessions
      .filter((s) => s.local_date === localDate)
      .reduce((sum, s) => sum + Math.max(0, s.duration_seconds), 0);

    let weeklySummaryStats:
      | { sessionsCount: number; totalMinutes: number; avgWpm: number | null; weekKey: string }
      | undefined;

    if (prefs.weekly_summary && localDayOfWeek === 0 && localHour === 18) {
      const weekStart = subtractDaysIso(localDate, 6);
      const weekSessions = userSessions.filter(
        (s) => s.local_date >= weekStart && s.local_date <= localDate,
      );
      const totalSeconds = weekSessions.reduce(
        (sum, s) => sum + Math.max(0, s.duration_seconds),
        0,
      );

      const { data: wpmRows } = await admin
        .from("metric_results")
        .select("value")
        .eq("user_id", profile.id)
        .eq("metric_key", "wpm")
        .gte("local_date", weekStart)
        .lte("local_date", localDate);

      const validWpms = (wpmRows ?? [])
        .map((r) => Number(r.value))
        .filter((v) => Number.isFinite(v) && v > 0);
      const avgWpm =
        validWpms.length > 0
          ? validWpms.reduce((a, b) => a + b, 0) / validWpms.length
          : null;

      weeklySummaryStats = {
        sessionsCount: weekSessions.length,
        totalMinutes: Math.round(totalSeconds / 60),
        avgWpm,
        weekKey: localDate,
      };
    }

    const planned = evaluateHourlyReminderPlan({
      localDate,
      localHour,
      localDayOfWeek,
      displayName: profile.display_name || "Camper",
      reminderTime: profile.reminder_time,
      dailyGoalMinutes: profile.daily_goal_minutes,
      streakMinMinutes: profile.streak_min_minutes,
      currentStreak: statsByUser.get(profile.id) ?? 0,
      todayPracticeSeconds,
      prefs,
      camps: campsByUser.get(profile.id) ?? [],
      weeklySummaryStats,
    });

    plannedCount += planned.length;

    for (const item of planned) {
      const result = await createAndDeliverNotification({
        userId: profile.id,
        type: item.type,
        title: item.title,
        body: item.body,
        link: item.link,
        dedupeKey: item.dedupeKey,
        metadata: item.metadata,
        prefs,
        timezone: tz,
        now,
      });

      if (result.created) {
        createdCount += 1;
        pushDelivered += result.push?.delivered ?? 0;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    ranAt: now.toISOString(),
    checkedUsers: allProfiles.length,
    plannedCount,
    createdCount,
    pushDelivered,
  });
}

export async function GET(request: Request) {
  return runHourlyReminders(request);
}

export async function POST(request: Request) {
  return runHourlyReminders(request);
}
