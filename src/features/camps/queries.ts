import { cache } from "react";
import { getLocalToday } from "@/lib/date/tz";
import { normalizePracticeWeekdays, resolveCampStatus } from "@/lib/date/camp-days";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";
import {
  CAMP_COLOR_KEYS,
  CAMP_STATUSES,
  GOAL_DIRECTIONS,
  type CampColorKey,
  type CampExercise,
  type CampGoal,
  type CampStatus,
  type CampWithDetails,
  type GoalDirection,
} from "@/types/domain";
import { getDefaultRepeatTalkSettings, getDefaultShadowingSettings } from "./constants";
import { campIdSchema, repeatTalkSettingsSchema, shadowingSettingsSchema } from "./schemas";

type CampRow = Database["public"]["Tables"]["camps"]["Row"];
type CampExerciseRow = Database["public"]["Tables"]["camp_exercises"]["Row"];
type CampGoalRow = Database["public"]["Tables"]["camp_goals"]["Row"];

type CampRowWithRelations = CampRow & {
  camp_exercises: CampExerciseRow[] | null;
  camp_goals: CampGoalRow[] | null;
};

function toCampColor(value: string): CampColorKey {
  return (CAMP_COLOR_KEYS as readonly string[]).includes(value)
    ? (value as CampColorKey)
    : "ember";
}

function toCampStatus(value: string): CampStatus {
  return (CAMP_STATUSES as readonly string[]).includes(value)
    ? (value as CampStatus)
    : "active";
}

function toGoalDirection(value: string): GoalDirection {
  return (GOAL_DIRECTIONS as readonly string[]).includes(value)
    ? (value as GoalDirection)
    : "gte";
}

function mapExerciseRow(row: CampExerciseRow): CampExercise | null {
  const rawSettings: Json = row.settings;
  if (row.exercise_type === "shadowing") {
    const parsed = shadowingSettingsSchema.safeParse(rawSettings);
    return {
      id: row.id,
      camp_id: row.camp_id,
      exercise_type: "shadowing",
      settings: parsed.success ? parsed.data : getDefaultShadowingSettings(),
      sort_order: row.sort_order,
    };
  }
  if (row.exercise_type === "repeat_talk") {
    const parsed = repeatTalkSettingsSchema.safeParse(rawSettings);
    return {
      id: row.id,
      camp_id: row.camp_id,
      exercise_type: "repeat_talk",
      settings: parsed.success ? parsed.data : getDefaultRepeatTalkSettings(),
      sort_order: row.sort_order,
    };
  }
  return null;
}

function mapGoalRow(row: CampGoalRow): CampGoal {
  return {
    id: row.id,
    camp_id: row.camp_id,
    metric_key: row.metric_key,
    target: row.target !== null && row.target !== undefined ? Number(row.target) : null,
    direction: toGoalDirection(row.direction),
    achieved_at: row.achieved_at,
  };
}

function mapCampWithDetails(row: CampRowWithRelations, localToday: string): CampWithDetails {
  const storedStatus = toCampStatus(row.status);
  const effectiveStatus = resolveCampStatus(
    storedStatus,
    row.start_date,
    row.end_date,
    localToday,
  );

  const exercises = (row.camp_exercises ?? [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(mapExerciseRow)
    .filter((ex): ex is CampExercise => ex !== null);

  const goals = (row.camp_goals ?? []).map(mapGoalRow);

  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    emoji: row.emoji,
    color: toCampColor(row.color),
    description: row.description,
    start_date: row.start_date,
    end_date: row.end_date,
    num_days: row.num_days,
    practice_weekdays: normalizePracticeWeekdays(row.practice_weekdays),
    reminder_time: row.reminder_time,
    status: storedStatus,
    effective_status: effectiveStatus,
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    exercises,
    goals,
  };
}

const STATUS_SORT_ORDER: Record<CampStatus, number> = {
  active: 0,
  paused: 1,
  scheduled: 2,
  draft: 3,
  completed: 4,
  abandoned: 5,
};

/**
 * Fetches all camps belonging to the signed-in user, enriched with exercises, goals,
 * and timezone-resolved effective status.
 */
export const getUserCamps = cache(async (timezone: string): Promise<CampWithDetails[]> => {
  if (!isSupabaseConfigured()) {
    return [];
  }

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) {
    return [];
  }

  const { data, error } = await supabase
    .from("camps")
    .select("*, camp_exercises(*), camp_goals(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error || !data) {
    throw new Error(error?.message ?? "Could not load camps.");
  }

  const localToday = getLocalToday(timezone);
  const mapped = (data as unknown as CampRowWithRelations[]).map((row) =>
    mapCampWithDetails(row, localToday),
  );

  return mapped.sort((a, b) => {
    const rankDiff =
      STATUS_SORT_ORDER[a.effective_status] - STATUS_SORT_ORDER[b.effective_status];
    if (rankDiff !== 0) return rankDiff;
    return b.start_date.localeCompare(a.start_date);
  });
});

/**
 * Fetches a single camp by ID for the signed-in user. Returns null if not found or invalid ID.
 */
export const getCampById = cache(
  async (campId: string, timezone: string): Promise<CampWithDetails | null> => {
    if (!isSupabaseConfigured()) {
      return null;
    }
    if (!campIdSchema.safeParse(campId).success) {
      return null;
    }

    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return null;
    }

    const { data, error } = await supabase
      .from("camps")
      .select("*, camp_exercises(*), camp_goals(*)")
      .eq("id", campId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || "Could not load camp details.");
    }
    if (!data) {
      return null;
    }

    const localToday = getLocalToday(timezone);
    return mapCampWithDetails(data as unknown as CampRowWithRelations, localToday);
  },
);

export interface CampCompletionSummary {
  completionMap: Record<string, "done" | "partial">;
  completedDateKeys: string[];
  todayShadowingMinutes: number;
  todayRepeatTalkSessions: number;
}

export interface CampCompletionSessionRow {
  camp_id?: string | null;
  local_date: string;
  exercise_type: string;
  duration_seconds: number;
}

/**
 * Pure helper computing completed/partial practice days for a camp from its finished session rows.
 */
export function computeCampCompletionFromRows(
  camp: CampWithDetails,
  rows: readonly CampCompletionSessionRow[],
  localToday: string,
): CampCompletionSummary {
  const byDate = new Map<string, { shadowingSeconds: number; repeatTalkCount: number }>();

  for (const row of rows) {
    const entry = byDate.get(row.local_date) ?? {
      shadowingSeconds: 0,
      repeatTalkCount: 0,
    };
    if (row.exercise_type === "shadowing") {
      entry.shadowingSeconds += Math.max(0, row.duration_seconds);
    } else if (row.exercise_type === "repeat_talk") {
      entry.repeatTalkCount += 1;
    }
    byDate.set(row.local_date, entry);
  }

  const shadowingEx = camp.exercises.find((e) => e.exercise_type === "shadowing");
  const rtEx = camp.exercises.find((e) => e.exercise_type === "repeat_talk");

  const completionMap: Record<string, "done" | "partial"> = {};
  const completedDateKeys: string[] = [];

  for (const [dateKey, stats] of byDate.entries()) {
    let requiredTasks = 0;
    let doneTasks = 0;
    let anyProgress = false;

    if (shadowingEx?.exercise_type === "shadowing") {
      requiredTasks += 1;
      const mins = Math.round(stats.shadowingSeconds / 60);
      if (mins > 0) anyProgress = true;
      if (mins >= shadowingEx.settings.dailyMinutes) doneTasks += 1;
    }

    if (rtEx?.exercise_type === "repeat_talk") {
      requiredTasks += 1;
      if (stats.repeatTalkCount > 0) anyProgress = true;
      if (stats.repeatTalkCount >= rtEx.settings.sessionsPerDay) doneTasks += 1;
    }

    if (requiredTasks > 0 && doneTasks >= requiredTasks) {
      completionMap[dateKey] = "done";
      completedDateKeys.push(dateKey);
    } else if (anyProgress || doneTasks > 0) {
      completionMap[dateKey] = "partial";
    }
  }

  const todayStats = byDate.get(localToday);
  return {
    completionMap,
    completedDateKeys,
    todayShadowingMinutes: todayStats ? Math.round(todayStats.shadowingSeconds / 60) : 0,
    todayRepeatTalkSessions: todayStats ? todayStats.repeatTalkCount : 0,
  };
}

/**
 * Evaluates completed & partial practice days for a camp from its finished `practice_sessions`.
 */
export const getCampCompletionSummary = cache(
  async (camp: CampWithDetails, localToday: string): Promise<CampCompletionSummary> => {
    if (!isSupabaseConfigured()) {
      return {
        completionMap: {},
        completedDateKeys: [],
        todayShadowingMinutes: 0,
        todayRepeatTalkSessions: 0,
      };
    }

    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return {
        completionMap: {},
        completedDateKeys: [],
        todayShadowingMinutes: 0,
        todayRepeatTalkSessions: 0,
      };
    }

    const { data: rows } = await supabase
      .from("practice_sessions")
      .select("local_date, exercise_type, duration_seconds")
      .eq("user_id", userId)
      .eq("camp_id", camp.id)
      .eq("status", "done");

    return computeCampCompletionFromRows(camp, rows ?? [], localToday);
  },
);

/**
 * Batched alternative to `getCampCompletionSummary` for lists of camps (eliminates N+1 queries).
 */
export async function getCampCompletionSummariesForCamps(
  camps: readonly CampWithDetails[],
  localToday: string,
): Promise<Map<string, CampCompletionSummary>> {
  const result = new Map<string, CampCompletionSummary>();
  if (camps.length === 0 || !isSupabaseConfigured()) {
    return result;
  }

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) {
    return result;
  }

  const campIds = camps.map((c) => c.id);
  const { data: rows } = await supabase
    .from("practice_sessions")
    .select("camp_id, local_date, exercise_type, duration_seconds")
    .eq("user_id", userId)
    .in("camp_id", campIds)
    .eq("status", "done");

  const rowsByCamp = new Map<string, CampCompletionSessionRow[]>();
  for (const row of rows ?? []) {
    if (!row.camp_id) continue;
    const list = rowsByCamp.get(row.camp_id) ?? [];
    list.push(row);
    rowsByCamp.set(row.camp_id, list);
  }

  for (const camp of camps) {
    result.set(
      camp.id,
      computeCampCompletionFromRows(camp, rowsByCamp.get(camp.id) ?? [], localToday),
    );
  }

  return result;
}
