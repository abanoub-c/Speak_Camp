import { NextResponse } from "next/server";
import { completeCampAndAwardBonus } from "@/features/gamification/engine";
import {
  evaluateStreakRollover,
  normalizeNotificationPrefs,
} from "@/features/notifications/rules";
import { createAndDeliverNotification } from "@/features/notifications/service";
import { verifyCronRequest } from "@/lib/cron/auth";
import { getLocalToday, resolveTimezone } from "@/lib/date/tz";
import { createAdminClient } from "@/lib/supabase/admin";

async function runDailyRollover(request: Request) {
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
    .select("id, timezone, notification_prefs")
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
      campsCompleted: 0,
      freezesConsumed: 0,
      streaksReset: 0,
    });
  }

  const userIds = allProfiles.map((p) => p.id);

  const [{ data: statsRows }, { data: campRows }] = await Promise.all([
    admin
      .from("user_stats")
      .select("user_id, current_streak, last_practice_date, streak_freezes")
      .in("user_id", userIds),
    admin
      .from("camps")
      .select("id, user_id, name, status, start_date, end_date")
      .in("user_id", userIds)
      .in("status", ["active", "scheduled"]),
  ]);

  const statsByUser = new Map(
    (statsRows ?? []).map((row) => [row.user_id, row]),
  );

  const campsByUser = new Map<
    string,
    Array<{ id: string; name: string; status: string; start_date: string; end_date: string }>
  >();
  for (const camp of campRows ?? []) {
    const list = campsByUser.get(camp.user_id) ?? [];
    list.push({
      id: camp.id,
      name: camp.name,
      status: camp.status,
      start_date: camp.start_date,
      end_date: camp.end_date,
    });
    campsByUser.set(camp.user_id, list);
  }

  let campsActivated = 0;
  let campsCompleted = 0;
  let freezesConsumed = 0;
  let streaksReset = 0;

  for (const profile of allProfiles) {
    const tz = resolveTimezone(profile.timezone);
    const localToday = getLocalToday(tz, now);
    const prefs = normalizeNotificationPrefs(profile.notification_prefs);

    // 1. Activate scheduled camps that started today, and complete camps past end_date
    const userCamps = campsByUser.get(profile.id) ?? [];
    for (const camp of userCamps) {
      if (camp.status === "scheduled" && camp.start_date <= localToday && camp.end_date >= localToday) {
        const { error: actErr } = await admin
          .from("camps")
          .update({ status: "active" })
          .eq("id", camp.id)
          .eq("user_id", profile.id);
        if (!actErr) {
          campsActivated += 1;
        }
      } else if (camp.end_date < localToday) {
        const reward = await completeCampAndAwardBonus(profile.id, camp.id, camp.name);
        if (reward) {
          campsCompleted += 1;
        }
      }
    }

    // 2. Roll over expired streaks: consume Streak Freeze if available, else reset to 0
    const stats = statsByUser.get(profile.id);
    if (stats) {
      const decision = evaluateStreakRollover({
        currentStreak: stats.current_streak,
        lastPracticeDate: stats.last_practice_date,
        localToday,
        streakFreezes: stats.streak_freezes,
      });

      if (decision.action === "consume_freeze") {
        const { error: freezeErr } = await admin
          .from("user_stats")
          .update({
            streak_freezes: decision.newStreakFreezes,
            last_practice_date: decision.protectedDate,
          })
          .eq("user_id", profile.id);

        if (!freezeErr) {
          freezesConsumed += 1;
          await createAndDeliverNotification({
            userId: profile.id,
            type: "streak_at_risk",
            title: "Streak Freeze protected your fire! 🧊",
            body: `Your ${stats.current_streak}-day streak survived yesterday automatically (${decision.newStreakFreezes} freeze${decision.newStreakFreezes === 1 ? "" : "s"} left). Practice today to keep it going!`,
            link: "/today",
            dedupeKey: `streak_freeze_used:${decision.protectedDate}`,
            prefs,
            timezone: tz,
            now,
          }).catch(() => undefined);
        }
      } else if (decision.action === "reset_streak") {
        const { error: resetErr } = await admin
          .from("user_stats")
          .update({ current_streak: 0 })
          .eq("user_id", profile.id);

        if (!resetErr) {
          streaksReset += 1;
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    ranAt: now.toISOString(),
    checkedUsers: allProfiles.length,
    campsActivated,
    campsCompleted,
    freezesConsumed,
    streaksReset,
  });
}

export async function GET(request: Request) {
  return runDailyRollover(request);
}

export async function POST(request: Request) {
  return runDailyRollover(request);
}
