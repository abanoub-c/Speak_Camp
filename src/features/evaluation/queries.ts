import { cache } from "react";
import { getSessionFocusChecks, type SessionFocusCheckDisplay } from "@/features/lessons/queries";
import { getUserMistakeIdByKeyMap } from "@/features/mistakes/queries";
import { getConfiguredAiProviders, type ConfiguredAiProviders } from "@/lib/ai/models";
import { formatDateKeyShort } from "@/lib/date/camp-days";
import type { SessionComparisonInput } from "@/lib/metrics/repeat-talk";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  MetricResultRecord,
  MistakeStatus,
  PauseSegment,
  PracticeSession,
  RecordingRecord,
  RecordingStatus,
  SessionExerciseType,
  SessionStatus,
  StoredRecordingAnalysis,
  WordTiming,
} from "@/types/domain";
import { sessionIdSchema } from "./schemas";

type SessionRow = Database["public"]["Tables"]["practice_sessions"]["Row"];
type RecordingRow = Database["public"]["Tables"]["recordings"]["Row"];
type MetricResultRow = Database["public"]["Tables"]["metric_results"]["Row"];

export interface SessionCampSummary {
  id: string;
  name: string;
  emoji: string;
}

export interface SessionCategorySummary {
  id: string;
  name: string;
  icon: string;
}

export interface SessionRetestBaselineSummary {
  id: string;
  topic: string;
  localDate: string;
  formattedDate: string;
  metrics: SessionComparisonInput;
}

export interface SessionResultsBundle {
  session: PracticeSession;
  recordings: RecordingRecord[];
  metrics: MetricResultRecord[];
  camp: SessionCampSummary | null;
  category: SessionCategorySummary | null;
  retestBaseline: SessionRetestBaselineSummary | null;
  aiProviders: ConfiguredAiProviders;
  userLongPauseMs: number;
  userFillerWords: string[];
  userTimezone: string;
  mistakeIdByKey: Record<string, { id: string; status: MistakeStatus }>;
  focusChecks: SessionFocusCheckDisplay[];
}

function mapSessionRow(row: SessionRow): PracticeSession {
  return {
    id: row.id,
    user_id: row.user_id,
    camp_id: row.camp_id,
    exercise_type: row.exercise_type as SessionExerciseType,
    category_id: row.category_id,
    retest_of_session_id: row.retest_of_session_id,
    topic: row.topic,
    video_id: row.video_id,
    ai_clip_id: row.ai_clip_id,
    pattern: row.pattern,
    started_at: row.started_at,
    ended_at: row.ended_at,
    duration_seconds: row.duration_seconds,
    local_date: row.local_date,
    comfort_score: row.comfort_score,
    difficulty: row.difficulty,
    notes: row.notes,
    status: row.status as SessionStatus,
    points_awarded: row.points_awarded,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapRecordingRow(row: RecordingRow, signedAudioUrl: string | null): RecordingRecord {
  const pauses = Array.isArray(row.pauses) ? (row.pauses as unknown as PauseSegment[]) : [];
  const words = Array.isArray(row.words) ? (row.words as unknown as WordTiming[]) : null;
  const analysis =
    row.analysis && typeof row.analysis === "object"
      ? (row.analysis as unknown as StoredRecordingAnalysis)
      : null;

  return {
    id: row.id,
    session_id: row.session_id,
    user_id: row.user_id,
    round_index: row.round_index,
    target_seconds: row.target_seconds,
    audio_path: row.audio_path,
    duration_seconds: Number(row.duration_seconds),
    mime_type: row.mime_type,
    transcript: row.transcript,
    words,
    pauses,
    analysis,
    status: row.status as RecordingStatus,
    error_message: row.error_message,
    created_at: row.created_at,
    updated_at: row.updated_at,
    signed_audio_url: signedAudioUrl,
  };
}

function mapMetricRow(row: MetricResultRow): MetricResultRecord {
  return {
    id: row.id,
    recording_id: row.recording_id,
    session_id: row.session_id,
    user_id: row.user_id,
    camp_id: row.camp_id,
    metric_key: row.metric_key,
    value: Number(row.value),
    local_date: row.local_date,
    exercise_type: row.exercise_type as SessionExerciseType,
    created_at: row.created_at,
  };
}

/**
 * Loads a complete practice session, its recordings (with 1-hour private signed URLs),
 * metric_results, linked camp metadata, and AI provider availability.
 */
export const getSessionResults = cache(
  async (sessionId: string): Promise<SessionResultsBundle | null> => {
    if (!isSupabaseConfigured()) return null;

    const parsedId = sessionIdSchema.safeParse(sessionId);
    if (!parsedId.success) return null;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    const { data: sessionRow, error: sessionError } = await supabase
      .from("practice_sessions")
      .select("*")
      .eq("id", parsedId.data)
      .eq("user_id", user.id)
      .maybeSingle();

    if (sessionError || !sessionRow) return null;

    const [
      { data: recordingRows },
      { data: metricRows },
      { data: profile },
      campRes,
      categoryRes,
      baselineSessionRes,
    ] = await Promise.all([
      supabase
        .from("recordings")
        .select("*")
        .eq("session_id", sessionRow.id)
        .eq("user_id", user.id)
        .order("round_index", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("metric_results")
        .select("*")
        .eq("session_id", sessionRow.id)
        .eq("user_id", user.id),
      supabase
        .from("profiles")
        .select("long_pause_ms, filler_words, timezone")
        .eq("id", user.id)
        .maybeSingle(),
      sessionRow.camp_id
        ? supabase
            .from("camps")
            .select("id, name, emoji")
            .eq("id", sessionRow.camp_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      sessionRow.category_id
        ? supabase
            .from("categories")
            .select("id, name, icon")
            .eq("id", sessionRow.category_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      sessionRow.retest_of_session_id
        ? supabase
            .from("practice_sessions")
            .select("id, topic, local_date, comfort_score")
            .eq("id", sessionRow.retest_of_session_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    let retestBaseline: SessionRetestBaselineSummary | null = null;
    if (baselineSessionRes.data) {
      const base = baselineSessionRes.data;
      const [{ data: baseRecs }, { data: baseMetrics }] = await Promise.all([
        supabase
          .from("recordings")
          .select("id, round_index")
          .eq("session_id", base.id)
          .eq("user_id", user.id)
          .order("round_index", { ascending: true }),
        supabase
          .from("metric_results")
          .select("recording_id, metric_key, value")
          .eq("session_id", base.id)
          .eq("user_id", user.id),
      ]);

      const lastBaseRecId = (baseRecs ?? [])[(baseRecs ?? []).length - 1]?.id ?? null;
      const recMap = new Map<string, number>();
      const sessMap = new Map<string, number>();
      const avgBuckets = new Map<string, number[]>();

      for (const m of baseMetrics ?? []) {
        const val = Number(m.value);
        if (m.recording_id === null) {
          sessMap.set(m.metric_key, val);
        } else {
          if (m.recording_id === lastBaseRecId) {
            recMap.set(m.metric_key, val);
          }
          const arr = avgBuckets.get(m.metric_key) ?? [];
          arr.push(val);
          avgBuckets.set(m.metric_key, arr);
        }
      }

      const avg = (key: string): number | null => {
        const arr = avgBuckets.get(key);
        if (!arr || arr.length === 0) return null;
        return Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10;
      };

      retestBaseline = {
        id: base.id,
        topic: base.topic,
        localDate: base.local_date,
        formattedDate: formatDateKeyShort(base.local_date),
        metrics: {
          wpm: recMap.get("wpm") ?? avg("wpm"),
          longPausesPerMin: recMap.get("long_pauses_per_min") ?? avg("long_pauses_per_min"),
          fillersPerMin: recMap.get("fillers_per_min") ?? avg("fillers_per_min"),
          grammarScore: avg("grammar_score"),
          pronScore: avg("pron_score"),
          structureScore: avg("structure_score"),
          comfort: base.comfort_score ?? sessMap.get("comfort") ?? null,
          rtWpmGain: sessMap.get("rt_wpm_gain") ?? null,
        },
      };
    }

    const [recordingsWithUrls, mistakeIdByKey, focusChecks] = await Promise.all([
      Promise.all(
        (recordingRows ?? []).map(async (rec) => {
          let signedUrl: string | null = null;
          if (rec.audio_path) {
            const { data: signed } = await supabase.storage
              .from("recordings")
              .createSignedUrl(rec.audio_path, 3600);
            signedUrl = signed?.signedUrl ?? null;
          }
          return mapRecordingRow(rec, signedUrl);
        }),
      ),
      getUserMistakeIdByKeyMap(),
      getSessionFocusChecks(supabase, user.id, sessionRow.id),
    ]);

    return {
      session: mapSessionRow(sessionRow),
      recordings: recordingsWithUrls,
      metrics: (metricRows ?? []).map(mapMetricRow),
      camp: campRes.data
        ? { id: campRes.data.id, name: campRes.data.name, emoji: campRes.data.emoji }
        : null,
      category: categoryRes.data
        ? { id: categoryRes.data.id, name: categoryRes.data.name, icon: categoryRes.data.icon }
        : null,
      retestBaseline,
      aiProviders: getConfiguredAiProviders(),
      userLongPauseMs: profile?.long_pause_ms ?? 1000,
      userFillerWords: profile?.filler_words ?? [],
      userTimezone: profile?.timezone ?? "UTC",
      mistakeIdByKey,
      focusChecks,
    };
  },
);

/**
 * Fetches today's completed/done practice sessions for the Today page task checklist.
 */
export const getTodayPracticeSummaries = cache(
  async (localDate: string): Promise<Array<{ campId: string | null; exerciseType: SessionExerciseType; durationSeconds: number }>> => {
    if (!isSupabaseConfigured()) return [];

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return [];

    const { data } = await supabase
      .from("practice_sessions")
      .select("camp_id, exercise_type, duration_seconds")
      .eq("user_id", user.id)
      .eq("local_date", localDate)
      .eq("status", "done");

    return (data ?? []).map((row) => ({
      campId: row.camp_id,
      exerciseType: row.exercise_type as SessionExerciseType,
      durationSeconds: row.duration_seconds,
    }));
  },
);
