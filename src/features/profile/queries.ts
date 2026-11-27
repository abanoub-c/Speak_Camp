import { cache } from "react";
import { getUserEquippedAndCredits } from "@/features/gamification/queries";
import type { Database, Json } from "@/types/database";
import {
  ALL_THEMES,
  CEFR_LEVELS,
  DEFAULT_FILLER_WORDS,
  DEFAULT_NOTIFICATION_PREFS,
  getLevelProgressPercent,
  getLevelTitle,
  LONG_PAUSE_DEFAULT_MS,
  type CefrLevel,
  type NotificationPrefs,
  type Profile,
  type ShellUser,
  type ThemeKey,
  type UserStats,
} from "@/types/domain";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { resolveTimezone } from "@/lib/date/tz";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type UserStatsRow = Database["public"]["Tables"]["user_stats"]["Row"];

function toCefrLevel(value: string): CefrLevel {
  return (CEFR_LEVELS as readonly string[]).includes(value) ? (value as CefrLevel) : "B1";
}

function toThemeKey(value: string): ThemeKey {
  return (ALL_THEMES as readonly string[]).includes(value) ? (value as ThemeKey) : "midnight";
}

function toNotificationPrefs(raw: Json): NotificationPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const obj = raw as Record<string, Json | undefined>;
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
      typeof obj.quiet_hours_start === "string" ? obj.quiet_hours_start : null,
    quiet_hours_end: typeof obj.quiet_hours_end === "string" ? obj.quiet_hours_end : null,
  };
}

function mapProfileRow(row: ProfileRow): Profile {
  return {
    id: row.id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    cefr_level: toCefrLevel(row.cefr_level),
    timezone: resolveTimezone(row.timezone),
    daily_goal_minutes: row.daily_goal_minutes,
    reminder_time: row.reminder_time,
    theme: toThemeKey(row.theme),
    filler_words: Array.isArray(row.filler_words) ? row.filler_words : [...DEFAULT_FILLER_WORDS],
    long_pause_ms: row.long_pause_ms ?? LONG_PAUSE_DEFAULT_MS,
    streak_min_minutes: row.streak_min_minutes ?? 5,
    notification_prefs: toNotificationPrefs(row.notification_prefs),
    onboarded: row.onboarded,
    verified_cefr_level: row.verified_cefr_level ? toCefrLevel(row.verified_cefr_level) : null,
    verified_cefr_score:
      row.verified_cefr_score !== null && row.verified_cefr_score !== undefined
        ? Number(row.verified_cefr_score)
        : null,
    verified_cefr_at: row.verified_cefr_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function defaultStats(userId: string): UserStats {
  const nowIso = new Date().toISOString();
  return {
    user_id: userId,
    points_balance: 0,
    lifetime_points: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    total_practice_days: 0,
    last_practice_date: null,
    streak_freezes: 0,
    total_practice_seconds: 0,
    total_sessions: 0,
    camps_completed: 0,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

function mapStatsRow(row: UserStatsRow): UserStats {
  return { ...row };
}

export interface CurrentUserData {
  email: string | null;
  profile: Profile;
  stats: UserStats;
  shellUser: ShellUser;
  ownedThemes: ThemeKey[];
}

/**
 * Memoized per request with React cache() and verified locally via getClaims()
 * so layout and page Server Components share a single DB round-trip.
 */
export const getCurrentUserData = cache(async (): Promise<CurrentUserData | null> => {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = claims?.sub;

  if (!userId) {
    return null;
  }

  const email = typeof claims.email === "string" ? claims.email : null;
  const userMetadata =
    claims.user_metadata && typeof claims.user_metadata === "object"
      ? (claims.user_metadata as Record<string, unknown>)
      : {};

  const [{ data: profileRow }, { data: statsRow }, equippedState, unreadNotifRes] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("user_stats").select("*").eq("user_id", userId).maybeSingle(),
      getUserEquippedAndCredits(userId),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null),
    ]);

  const unreadNotificationsCount = unreadNotifRes.error ? 0 : (unreadNotifRes.count ?? 0);

  const fallbackName =
    (typeof userMetadata.full_name === "string" && userMetadata.full_name.trim()) ||
    (typeof userMetadata.name === "string" && userMetadata.name.trim()) ||
    email?.split("@")[0] ||
    "Camper";

  const nowIso = new Date().toISOString();
  const profile: Profile = profileRow
    ? mapProfileRow(profileRow)
    : {
        id: userId,
        display_name: fallbackName,
        avatar_url:
          typeof userMetadata.avatar_url === "string"
            ? userMetadata.avatar_url
            : typeof userMetadata.picture === "string"
              ? userMetadata.picture
              : null,
        cefr_level: "B1",
        timezone: "UTC",
        daily_goal_minutes: 15,
        reminder_time: null,
        theme: "midnight",
        filler_words: [...DEFAULT_FILLER_WORDS],
        long_pause_ms: LONG_PAUSE_DEFAULT_MS,
        streak_min_minutes: 5,
        notification_prefs: { ...DEFAULT_NOTIFICATION_PREFS },
        onboarded: false,
        created_at: nowIso,
        updated_at: nowIso,
      };

  const stats: UserStats = statsRow ? mapStatsRow(statsRow) : defaultStats(userId);

  const shellUser: ShellUser = {
    id: userId,
    email,
    displayName: profile.display_name || fallbackName,
    avatarUrl: profile.avatar_url,
    timezone: profile.timezone,
    theme: profile.theme,
    cefrLevel: profile.cefr_level,
    pointsBalance: stats.points_balance,
    lifetimePoints: stats.lifetime_points,
    level: stats.level,
    levelTitle: getLevelTitle(stats.level),
    levelProgress: getLevelProgressPercent(stats.lifetime_points, stats.level),
    streakFreezes: stats.streak_freezes,
    doublePointsUntil: equippedState.doublePointsUntil,
    equippedAvatarFrame: equippedState.equippedAvatarFrame,
    equippedProfileBadge: equippedState.equippedProfileBadge,
    equippedCelebration: equippedState.equippedCelebration,
    unreadNotificationsCount,
  };

  return {
    email,
    profile,
    stats,
    shellUser,
    ownedThemes: equippedState.ownedThemes,
  };
});
