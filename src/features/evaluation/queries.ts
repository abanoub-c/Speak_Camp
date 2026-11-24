import { cache } from "react";
import { getConfiguredAiProviders, type ConfiguredAiProviders } from "@/lib/ai/models";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  MetricResultRecord,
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

export interface SessionResultsBundle {
  session: PracticeSession;
  recordings: RecordingRecord[];
  metrics: MetricResultRecord[];
  camp: SessionCampSummary | null;
  aiProviders: ConfiguredAiProviders;
  userLongPauseMs: number;
  userFillerWords: string[];
  userTimezone: string;
}

function mapSessionRow(row: SessionRow): PracticeSession {
  return {
    id: row.id,
    user_id: row.user_id,
    camp_id: row.camp_id,
    exercise_type: row.exercise_type as SessionExerciseType,
    category_id: row.category_id,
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

    const [{ data: recordingRows }, { data: metricRows }, { data: profile }, campRes] =
      await Promise.all([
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
      ]);

    const recordingsWithUrls = await Promise.all(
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
    );

    return {
      session: mapSessionRow(sessionRow),
      recordings: recordingsWithUrls,
      metrics: (metricRows ?? []).map(mapMetricRow),
      camp: campRes.data
        ? { id: campRes.data.id, name: campRes.data.name, emoji: campRes.data.emoji }
        : null,
      aiProviders: getConfiguredAiProviders(),
      userLongPauseMs: profile?.long_pause_ms ?? 1000,
      userFillerWords: profile?.filler_words ?? [],
      userTimezone: profile?.timezone ?? "UTC",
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
