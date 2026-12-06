import { cache } from "react";
import { TRACKABLE_METRIC_KEYS } from "@/features/camps/constants";
import { getUserCamps } from "@/features/camps/queries";
import type { CurrentUserData } from "@/features/profile/queries";
import { selectCurrentCamp } from "@/features/today/lib/tasks";
import {
  buildCampDayGrid,
  getCampDayProgress,
  type CampDayCell,
  type CampDayProgress,
} from "@/lib/date/camp-days";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  getLevelTitle,
  type CampColorKey,
  type CampGoal,
  type CampStatus,
  type CampWithDetails,
  type SessionExerciseType,
} from "@/types/domain";
import type { DailyPracticeTotal } from "./lib/heatmap";
import type { SessionMetricObservation } from "./lib/series";

const EXERCISE_LABELS: Record<SessionExerciseType, string> = {
  shadowing: "Shadowing",
  repeat_talk: "Repeat Talk",
  free_talk: "Free Talk",
  read_aloud: "Read Aloud",
  lesson: "Daily Lesson",
};

const CHARTABLE_METRIC_KEYS: readonly string[] = [...TRACKABLE_METRIC_KEYS];

export interface ProgressCampSummary {
  id: string;
  name: string;
  emoji: string;
  color: CampColorKey;
  startDate: string;
  endDate: string;
  effectiveStatus: CampStatus;
  progress: CampDayProgress;
  dayCells: CampDayCell[];
  goals: CampGoal[];
}

export interface ProgressKpis {
  campsCompleted: number;
  practiceMinutes: number;
  totalSessions: number;
  level: number;
  levelTitle: string;
}

export interface ProgressPageData {
  kpis: ProgressKpis;
  camps: ProgressCampSummary[];
  defaultCampId: string | null;
  observationsByMetric: Record<string, SessionMetricObservation[]>;
  heatmapDailyTotals: Record<string, DailyPracticeTotal>;
  localToday: string;
  dailyGoalMinutes: number;
}

export interface CampAnalyticsData {
  observationsByMetric: Record<string, SessionMetricObservation[]>;
  sessionCount: number;
  totalPracticeMinutes: number;
  localToday: string;
}

interface RawDoneSession {
  id: string;
  camp_id: string | null;
  exercise_type: string;
  topic: string;
  duration_seconds: number;
  local_date: string;
  comfort_score: number | null;
  created_at: string;
}

interface RawMetricRow {
  session_id: string;
  camp_id: string | null;
  metric_key: string;
  value: number;
  local_date: string;
  exercise_type: string;
  created_at: string;
}

function toExerciseType(value: string): SessionExerciseType {
  if (
    value === "shadowing" ||
    value === "repeat_talk" ||
    value === "free_talk" ||
    value === "read_aloud"
  ) {
    return value;
  }
  return "free_talk";
}

function formatSessionLabel(exerciseType: SessionExerciseType, topic: string): string {
  const base = EXERCISE_LABELS[exerciseType];
  const trimmed = topic.trim();
  if (!trimmed) return base;
  return `${base} · ${trimmed}`;
}

function evaluateCampCompletionFromSessions(
  camp: CampWithDetails,
  sessions: readonly RawDoneSession[],
): { completionMap: Record<string, "done" | "partial">; completedDateKeys: string[] } {
  const byDate = new Map<string, { shadowingSeconds: number; repeatTalkCount: number }>();

  for (const row of sessions) {
    if (row.camp_id !== camp.id) continue;
    const entry = byDate.get(row.local_date) ?? { shadowingSeconds: 0, repeatTalkCount: 0 };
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

  return { completionMap, completedDateKeys };
}

/**
 * Collapses raw `metric_results` rows into at most one `SessionMetricObservation` per
 * `(session_id, metric_key)` so multi-round Repeat Talk sessions don't outweigh single-round
 * sessions when computing daily averages on Progress charts.
 */
function buildObservationsByMetric(
  sessions: readonly RawDoneSession[],
  metricRows: readonly RawMetricRow[],
): Record<string, SessionMetricObservation[]> {
  const sessionMap = new Map<string, RawDoneSession>(sessions.map((s) => [s.id, s]));

  // Map: metricKey -> Map<sessionId, { values: number[]; meta }>
  const grouped = new Map<
    string,
    Map<
      string,
      {
        values: number[];
        date: string;
        campId: string | null;
        exerciseType: SessionExerciseType;
        sessionLabel: string;
        createdAt: string;
      }
    >
  >();

  const pushValue = (
    metricKey: string,
    sessionId: string,
    value: number,
    meta: {
      date: string;
      campId: string | null;
      exerciseType: SessionExerciseType;
      sessionLabel: string;
      createdAt: string;
    },
  ) => {
    if (!Number.isFinite(value)) return;
    let bySession = grouped.get(metricKey);
    if (!bySession) {
      bySession = new Map();
      grouped.set(metricKey, bySession);
    }
    const existing = bySession.get(sessionId);
    if (existing) {
      existing.values.push(value);
    } else {
      bySession.set(sessionId, {
        values: [value],
        ...meta,
      });
    }
  };

  for (const row of metricRows) {
    const parent = sessionMap.get(row.session_id);
    const exerciseType = toExerciseType(parent?.exercise_type ?? row.exercise_type);
    const sessionLabel = formatSessionLabel(exerciseType, parent?.topic ?? "");
    pushValue(row.metric_key, row.session_id, Number(row.value), {
      date: parent?.local_date ?? row.local_date,
      campId: parent ? parent.camp_id : row.camp_id,
      exerciseType,
      sessionLabel,
      createdAt: parent?.created_at ?? row.created_at,
    });
  }

  // Backfill `comfort` and `shadow_minutes` from done `practice_sessions` if any session lacks a metric_results row.
  for (const s of sessions) {
    const exerciseType = toExerciseType(s.exercise_type);
    const sessionLabel = formatSessionLabel(exerciseType, s.topic);
    const meta = {
      date: s.local_date,
      campId: s.camp_id,
      exerciseType,
      sessionLabel,
      createdAt: s.created_at,
    };

    if (s.comfort_score !== null && !grouped.get("comfort")?.has(s.id)) {
      pushValue("comfort", s.id, s.comfort_score, meta);
    }
    if (
      exerciseType === "shadowing" &&
      s.duration_seconds > 0 &&
      !grouped.get("shadow_minutes")?.has(s.id)
    ) {
      const mins = Math.round((s.duration_seconds / 60) * 100) / 100;
      pushValue("shadow_minutes", s.id, mins, meta);
    }
  }

  const result: Record<string, SessionMetricObservation[]> = {};

  for (const [metricKey, bySession] of grouped.entries()) {
    const observations: SessionMetricObservation[] = [];
    for (const [sessionId, entry] of bySession.entries()) {
      const sum = entry.values.reduce((acc, v) => acc + v, 0);
      const collapsedValue =
        metricKey === "shadow_minutes" ? sum : sum / entry.values.length;

      observations.push({
        date: entry.date,
        value: Math.round(collapsedValue * 100) / 100,
        sessionId,
        sessionLabel: entry.sessionLabel,
        exerciseType: entry.exerciseType,
        campId: entry.campId,
        createdAt: entry.createdAt,
      });
    }

    observations.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
    });

    result[metricKey] = observations;
  }

  return result;
}

/**
 * Loads all data required for `/progress` in a single parallel batch:
 * KPIs, every camp with its timeline & goals, per-metric session observations, and yearly heatmap totals.
 */
export const getProgressPageData = cache(
  async (userData: CurrentUserData): Promise<ProgressPageData> => {
    const { profile, stats } = userData;
    const localToday = getLocalToday(profile.timezone);

    if (!isSupabaseConfigured()) {
      return {
        kpis: {
          campsCompleted: stats.camps_completed,
          practiceMinutes: Math.round(stats.total_practice_seconds / 60),
          totalSessions: stats.total_sessions,
          level: stats.level,
          levelTitle: getLevelTitle(stats.level),
        },
        camps: [],
        defaultCampId: null,
        observationsByMetric: {},
        heatmapDailyTotals: {},
        localToday,
        dailyGoalMinutes: profile.daily_goal_minutes,
      };
    }

    const supabase = await createClient();
    const [camps, sessionsRes, metricsRes] = await Promise.all([
      getUserCamps(profile.timezone),
      supabase
        .from("practice_sessions")
        .select(
          "id, camp_id, exercise_type, topic, duration_seconds, local_date, comfort_score, created_at",
        )
        .eq("user_id", profile.id)
        .eq("status", "done")
        .order("created_at", { ascending: true })
        .limit(2000),
      supabase
        .from("metric_results")
        .select("session_id, camp_id, metric_key, value, local_date, exercise_type, created_at")
        .eq("user_id", profile.id)
        .in("metric_key", CHARTABLE_METRIC_KEYS)
        .order("local_date", { ascending: true })
        .limit(12000),
    ]);

    const doneSessions: RawDoneSession[] = (sessionsRes.data ?? []).map((row) => ({
      id: row.id,
      camp_id: row.camp_id,
      exercise_type: row.exercise_type,
      topic: row.topic,
      duration_seconds: row.duration_seconds,
      local_date: row.local_date,
      comfort_score: row.comfort_score,
      created_at: row.created_at,
    }));

    const metricRows: RawMetricRow[] = (metricsRes.data ?? []).map((row) => ({
      session_id: row.session_id,
      camp_id: row.camp_id,
      metric_key: row.metric_key,
      value: Number(row.value),
      local_date: row.local_date,
      exercise_type: row.exercise_type,
      created_at: row.created_at,
    }));

    // Build heatmap daily totals across all done sessions.
    const heatmapDailyTotals: Record<string, DailyPracticeTotal> = {};
    let totalDoneSeconds = 0;
    for (const s of doneSessions) {
      const secs = Math.max(0, s.duration_seconds);
      totalDoneSeconds += secs;
      const existing = heatmapDailyTotals[s.local_date] ?? { minutes: 0, sessions: 0 };
      existing.minutes += secs / 60;
      existing.sessions += 1;
      heatmapDailyTotals[s.local_date] = existing;
    }

    const observationsByMetric = buildObservationsByMetric(doneSessions, metricRows);

    // Precompute ring progress + timeline cells for every camp so switching camps is instant.
    const campSummaries: ProgressCampSummary[] = camps.map((camp) => {
      const { completionMap, completedDateKeys } = evaluateCampCompletionFromSessions(
        camp,
        doneSessions,
      );
      const progress = getCampDayProgress(camp, localToday, completedDateKeys);
      const dayCells = buildCampDayGrid(camp, localToday, completionMap);

      return {
        id: camp.id,
        name: camp.name,
        emoji: camp.emoji,
        color: camp.color,
        startDate: camp.start_date,
        endDate: camp.end_date,
        effectiveStatus: camp.effective_status,
        progress,
        dayCells,
        goals: camp.goals,
      };
    });

    const selection = selectCurrentCamp(camps);
    const defaultCampId =
      selection.activeCamp?.id ??
      selection.upcomingCamp?.id ??
      selection.pausedCamp?.id ??
      camps[0]?.id ??
      null;

    const liveCompletedCamps = camps.filter((c) => c.effective_status === "completed").length;

    const kpis: ProgressKpis = {
      campsCompleted: Math.max(stats.camps_completed, liveCompletedCamps),
      practiceMinutes: Math.max(
        Math.round(stats.total_practice_seconds / 60),
        Math.round(totalDoneSeconds / 60),
      ),
      totalSessions: Math.max(stats.total_sessions, doneSessions.length),
      level: stats.level,
      levelTitle: getLevelTitle(stats.level),
    };

    return {
      kpis,
      camps: campSummaries,
      defaultCampId,
      observationsByMetric,
      heatmapDailyTotals,
      localToday,
      dailyGoalMinutes: profile.daily_goal_minutes,
    };
  },
);

/**
 * Loads camp-scoped metric observations for `/camps/[campId]` charts and live goal rows.
 */
export const getCampProgressAnalytics = cache(
  async (campId: string, userId: string, localToday: string): Promise<CampAnalyticsData> => {
    if (!isSupabaseConfigured()) {
      return { observationsByMetric: {}, sessionCount: 0, totalPracticeMinutes: 0, localToday };
    }

    const supabase = await createClient();
    const [sessionsRes, metricsRes] = await Promise.all([
      supabase
        .from("practice_sessions")
        .select(
          "id, camp_id, exercise_type, topic, duration_seconds, local_date, comfort_score, created_at",
        )
        .eq("user_id", userId)
        .eq("camp_id", campId)
        .eq("status", "done")
        .order("created_at", { ascending: true })
        .limit(500),
      supabase
        .from("metric_results")
        .select("session_id, camp_id, metric_key, value, local_date, exercise_type, created_at")
        .eq("user_id", userId)
        .eq("camp_id", campId)
        .in("metric_key", CHARTABLE_METRIC_KEYS)
        .order("local_date", { ascending: true })
        .limit(5000),
    ]);

    const doneSessions: RawDoneSession[] = (sessionsRes.data ?? []).map((row) => ({
      id: row.id,
      camp_id: row.camp_id,
      exercise_type: row.exercise_type,
      topic: row.topic,
      duration_seconds: row.duration_seconds,
      local_date: row.local_date,
      comfort_score: row.comfort_score,
      created_at: row.created_at,
    }));

    const metricRows: RawMetricRow[] = (metricsRes.data ?? []).map((row) => ({
      session_id: row.session_id,
      camp_id: row.camp_id,
      metric_key: row.metric_key,
      value: Number(row.value),
      local_date: row.local_date,
      exercise_type: row.exercise_type,
      created_at: row.created_at,
    }));

    const totalPracticeSeconds = doneSessions.reduce(
      (sum, s) => sum + Math.max(0, s.duration_seconds),
      0,
    );

    return {
      observationsByMetric: buildObservationsByMetric(doneSessions, metricRows),
      sessionCount: doneSessions.length,
      totalPracticeMinutes: Math.round(totalPracticeSeconds / 60),
      localToday,
    };
  },
);
