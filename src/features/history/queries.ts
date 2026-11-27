import { cache } from "react";
import { getCampCompletionSummariesForCamps, getUserCamps } from "@/features/camps/queries";
import { formatDateKeyShort, getCampDayProgress } from "@/lib/date/camp-days";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { CampColorKey, CampStatus, SessionExerciseType, SessionStatus } from "@/types/domain";

export interface HistoryFilters {
  campId?: string;
  exerciseType?: SessionExerciseType | "all";
  categoryId?: string;
  range?: "7d" | "30d" | "90d" | "all";
  from?: string;
  to?: string;
  query?: string;
  page?: number;
}

export interface HistoryRecordingPreview {
  id: string;
  roundIndex: number;
  durationSeconds: number;
  transcriptSnippet: string;
  status: string;
}

export interface HistorySessionItem {
  id: string;
  exerciseType: SessionExerciseType;
  topic: string;
  notes: string;
  status: SessionStatus;
  localDate: string;
  formattedDate: string;
  startedAt: string;
  durationSeconds: number;
  comfortScore: number | null;
  pointsAwarded: number;
  pattern: number[] | null;
  campId: string | null;
  campName: string | null;
  campEmoji: string | null;
  categoryId: string | null;
  categoryName: string | null;
  wpm: number | null;
  longPausesPerMin: number | null;
  fillersPerMin: number | null;
  grammarScore: number | null;
  pronScore: number | null;
  rtWpmGain: number | null;
  shadowAccuracy: number | null;
  recordingsCount: number;
  recordings: HistoryRecordingPreview[];
}

export interface HistoryCampSummaryItem {
  id: string;
  name: string;
  emoji: string;
  color: CampColorKey;
  effectiveStatus: CampStatus;
  startDate: string;
  endDate: string;
  numDays: number;
  completedDaysCount: number;
  totalPracticeDays: number;
  completionPercent: number;
  dayLabel: string;
  ringSublabel: string;
  exerciseTypes: string[];
  goalsCount: number;
}

export interface HistoryPageData {
  sessions: HistorySessionItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  camps: HistoryCampSummaryItem[];
  categories: Array<{ id: string; name: string; icon: string }>;
  totalMinutesAllTime: number;
  totalSessionsAllTime: number;
}

const PAGE_SIZE = 20;

function subtractDaysIso(localToday: string, days: number): string {
  const [y, m, d] = localToday.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) - days));
  return dt.toISOString().slice(0, 10);
}

function isIsoDate(val: string | undefined): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val));
}

function isUuid(val: string | undefined): val is string {
  return Boolean(
    val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val),
  );
}

export const getHistoryPageData = cache(
  async (timezone: string, filters: HistoryFilters): Promise<HistoryPageData> => {
    const empty: HistoryPageData = {
      sessions: [],
      totalCount: 0,
      page: 1,
      pageSize: PAGE_SIZE,
      hasMore: false,
      camps: [],
      categories: [],
      totalMinutesAllTime: 0,
      totalSessionsAllTime: 0,
    };

    if (!isSupabaseConfigured()) {
      return empty;
    }

    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return empty;
    }

    const localToday = getLocalToday(timezone);
    const page = Math.max(1, Math.floor(filters.page ?? 1));
    const offset = (page - 1) * PAGE_SIZE;

    // Build filtered sessions query so it executes in parallel with camps, categories & stats (Batch 1)
    let sessionsQuery = supabase
      .from("practice_sessions")
      .select(
        "id, camp_id, category_id, exercise_type, topic, notes, status, local_date, started_at, duration_seconds, comfort_score, points_awarded, pattern",
        { count: "exact" },
      )
      .eq("user_id", userId);

    if (isUuid(filters.campId)) {
      sessionsQuery = sessionsQuery.eq("camp_id", filters.campId);
    }

    if (filters.exerciseType && filters.exerciseType !== "all") {
      sessionsQuery = sessionsQuery.eq("exercise_type", filters.exerciseType);
    }

    if (isUuid(filters.categoryId)) {
      sessionsQuery = sessionsQuery.eq("category_id", filters.categoryId);
    }

    if (isIsoDate(filters.from)) {
      sessionsQuery = sessionsQuery.gte("local_date", filters.from);
    } else if (filters.range === "7d") {
      sessionsQuery = sessionsQuery.gte("local_date", subtractDaysIso(localToday, 6));
    } else if (filters.range === "30d") {
      sessionsQuery = sessionsQuery.gte("local_date", subtractDaysIso(localToday, 29));
    } else if (filters.range === "90d") {
      sessionsQuery = sessionsQuery.gte("local_date", subtractDaysIso(localToday, 89));
    }

    if (isIsoDate(filters.to)) {
      sessionsQuery = sessionsQuery.lte("local_date", filters.to);
    }

    const searchTerm = filters.query?.trim();
    if (searchTerm) {
      const escaped = searchTerm.replace(/[%_\\]/g, "\\$&");
      sessionsQuery = sessionsQuery.or(`topic.ilike.%${escaped}%,notes.ilike.%${escaped}%`);
    }

    // Batch 1: fetch camps, categories, stats, and filtered sessions page in parallel
    const [allCamps, { data: categoryRows }, { data: statsRow }, { data: sessionRows, count }] =
      await Promise.all([
        getUserCamps(timezone),
        supabase
          .from("categories")
          .select("id, name, icon")
          .or(`user_id.is.null,user_id.eq.${userId}`)
          .order("name", { ascending: true }),
        supabase
          .from("user_stats")
          .select("total_practice_seconds, total_sessions")
          .eq("user_id", userId)
          .maybeSingle(),
        sessionsQuery
          .order("started_at", { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1),
      ]);

    const campMap = new Map(allCamps.map((c) => [c.id, c]));
    const categoryMap = new Map((categoryRows ?? []).map((cat) => [cat.id, cat]));

    const rows = sessionRows ?? [];
    const sessionIds = rows.map((r) => r.id);

    // Batch 2: fetch recordings, key metric_results, and batched camp completion summaries in parallel
    const [{ data: recordingRows }, { data: metricRows }, campCompletionMap] = await Promise.all([
      sessionIds.length > 0
        ? supabase
            .from("recordings")
            .select("id, session_id, round_index, duration_seconds, transcript, status")
            .eq("user_id", userId)
            .in("session_id", sessionIds)
            .order("round_index", { ascending: true })
        : Promise.resolve({ data: [] }),
      sessionIds.length > 0
        ? supabase
            .from("metric_results")
            .select("session_id, recording_id, metric_key, value")
            .eq("user_id", userId)
            .in("session_id", sessionIds)
            .in("metric_key", [
              "wpm",
              "long_pauses_per_min",
              "fillers_per_min",
              "grammar_score",
              "pron_score",
              "rt_wpm_gain",
              "shadow_accuracy",
            ])
        : Promise.resolve({ data: [] }),
      getCampCompletionSummariesForCamps(allCamps, localToday),
    ]);

    const recordingsBySession = new Map<string, HistoryRecordingPreview[]>();
    for (const rec of recordingRows ?? []) {
      const list = recordingsBySession.get(rec.session_id) ?? [];
      const cleanTranscript = (rec.transcript ?? "").replace(/\s+/g, " ").trim();
      list.push({
        id: rec.id,
        roundIndex: rec.round_index,
        durationSeconds: Number(rec.duration_seconds) || 0,
        transcriptSnippet:
          cleanTranscript.length > 180 ? `${cleanTranscript.slice(0, 177)}…` : cleanTranscript,
        status: rec.status,
      });
      recordingsBySession.set(rec.session_id, list);
    }

    // Aggregate metric values per session (average across rounds for recording metrics, direct for session metrics)
    const metricBuckets = new Map<string, Map<string, number[]>>();
    for (const m of metricRows ?? []) {
      const sMap = metricBuckets.get(m.session_id) ?? new Map<string, number[]>();
      const arr = sMap.get(m.metric_key) ?? [];
      const num = Number(m.value);
      if (Number.isFinite(num)) {
        arr.push(num);
      }
      sMap.set(m.metric_key, arr);
      metricBuckets.set(m.session_id, sMap);
    }

    function avgMetric(sessionId: string, key: string): number | null {
      const vals = metricBuckets.get(sessionId)?.get(key);
      if (!vals || vals.length === 0) return null;
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      return Math.round(avg * 10) / 10;
    }

    const sessions: HistorySessionItem[] = rows.map((row) => {
      const camp = row.camp_id ? campMap.get(row.camp_id) : undefined;
      const cat = row.category_id ? categoryMap.get(row.category_id) : undefined;
      const recs = recordingsBySession.get(row.id) ?? [];

      return {
        id: row.id,
        exerciseType: row.exercise_type as SessionExerciseType,
        topic: row.topic || "Untitled practice",
        notes: row.notes || "",
        status: row.status as SessionStatus,
        localDate: row.local_date,
        formattedDate: formatDateKeyShort(row.local_date),
        startedAt: row.started_at,
        durationSeconds: row.duration_seconds,
        comfortScore: row.comfort_score,
        pointsAwarded: row.points_awarded,
        pattern: Array.isArray(row.pattern) ? row.pattern.map(Number) : null,
        campId: row.camp_id,
        campName: camp?.name ?? null,
        campEmoji: camp?.emoji ?? null,
        categoryId: row.category_id,
        categoryName: cat?.name ?? null,
        wpm: avgMetric(row.id, "wpm"),
        longPausesPerMin: avgMetric(row.id, "long_pauses_per_min"),
        fillersPerMin: avgMetric(row.id, "fillers_per_min"),
        grammarScore: avgMetric(row.id, "grammar_score"),
        pronScore: avgMetric(row.id, "pron_score"),
        rtWpmGain: avgMetric(row.id, "rt_wpm_gain"),
        shadowAccuracy: avgMetric(row.id, "shadow_accuracy"),
        recordingsCount: recs.length,
        recordings: recs,
      };
    });

    // Build camp summaries with completion rings (computed from single batched query above)
    const campSummaries: HistoryCampSummaryItem[] = allCamps.map((camp) => {
      const comp = campCompletionMap.get(camp.id);
      const prog = getCampDayProgress(camp, localToday, comp?.completedDateKeys ?? []);
      return {
        id: camp.id,
        name: camp.name,
        emoji: camp.emoji,
        color: camp.color,
        effectiveStatus: camp.effective_status,
        startDate: camp.start_date,
        endDate: camp.end_date,
        numDays: camp.num_days,
        completedDaysCount: prog.completedDaysCount,
        totalPracticeDays: prog.totalPracticeDays,
        completionPercent: prog.completionPercent,
        dayLabel: prog.dayLabel,
        ringSublabel: prog.ringSublabel,
        exerciseTypes: camp.exercises.map((e) => e.exercise_type),
        goalsCount: camp.goals.length,
      };
    });

    const totalCount = count ?? rows.length;

    return {
      sessions,
      totalCount,
      page,
      pageSize: PAGE_SIZE,
      hasMore: offset + rows.length < totalCount,
      camps: campSummaries,
      categories: (categoryRows ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        icon: c.icon,
      })),
      totalMinutesAllTime: Math.round((statsRow?.total_practice_seconds ?? 0) / 60),
      totalSessionsAllTime: statsRow?.total_sessions ?? 0,
    };
  },
);
