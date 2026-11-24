import type { SupabaseClient } from "@supabase/supabase-js";
import type { MetricResultEntry } from "@/lib/metrics";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/types/database";
import type {
  RecordingStatus,
  SessionExerciseType,
  SessionStatus,
  StoredRecordingAnalysis,
  WordTiming,
} from "@/types/domain";

export async function updateEvaluationStage(
  supabase: SupabaseClient<Database>,
  recordingId: string,
  sessionId: string,
  stage: Extract<RecordingStatus, "transcribing" | "analyzing">,
) {
  await Promise.all([
    supabase
      .from("recordings")
      .update({ status: stage, error_message: null })
      .eq("id", recordingId),
    supabase
      .from("practice_sessions")
      .update({ status: stage as SessionStatus })
      .eq("id", sessionId),
  ]);
}

export async function persistTranscription(
  supabase: SupabaseClient<Database>,
  recordingId: string,
  transcript: string,
  words?: WordTiming[],
) {
  const { error } = await supabase
    .from("recordings")
    .update({
      transcript,
      words: (words ?? null) as unknown as Json,
    })
    .eq("id", recordingId);

  if (error) {
    throw new Error(`Failed to persist transcript: ${error.message}`);
  }
}

export interface PersistCompletedEvaluationInput {
  recordingId: string;
  sessionId: string;
  userId: string;
  campId: string | null;
  localDate: string;
  exerciseType: SessionExerciseType;
  durationSeconds: number;
  analysis: StoredRecordingAnalysis;
  metricEntries: MetricResultEntry[];
  wasAlreadyDone: boolean;
}

export async function persistCompletedEvaluation(
  supabase: SupabaseClient<Database>,
  input: PersistCompletedEvaluationInput,
) {
  // 1. Update recording with analysis JSON and done status.
  const { error: recError } = await supabase
    .from("recordings")
    .update({
      analysis: input.analysis as unknown as Json,
      status: "done",
      error_message: null,
    })
    .eq("id", input.recordingId);

  if (recError) {
    throw new Error(`Failed to save recording analysis: ${recError.message}`);
  }

  // 2. Replace metric_results for this recording idempotently.
  await supabase.from("metric_results").delete().eq("recording_id", input.recordingId);

  if (input.metricEntries.length > 0) {
    const rows = input.metricEntries.map((entry) => ({
      recording_id: input.recordingId,
      session_id: input.sessionId,
      user_id: input.userId,
      camp_id: input.campId,
      metric_key: entry.metric_key,
      value: entry.value,
      local_date: input.localDate,
      exercise_type: input.exerciseType,
    }));

    const { error: metricError } = await supabase.from("metric_results").insert(rows);
    if (metricError) {
      throw new Error(`Failed to save metric results: ${metricError.message}`);
    }
  }

  // 3. Recompute total session duration across its recordings and mark session done.
  const { data: siblingRecordings } = await supabase
    .from("recordings")
    .select("duration_seconds, status")
    .eq("session_id", input.sessionId);

  const totalDuration = Math.round(
    (siblingRecordings ?? []).reduce((sum, r) => sum + Number(r.duration_seconds || 0), 0) ||
      input.durationSeconds,
  );
  const allDone =
    (siblingRecordings ?? []).length > 0 &&
    (siblingRecordings ?? []).every((r) => r.status === "done");

  await supabase
    .from("practice_sessions")
    .update({
      duration_seconds: Math.max(1, totalDuration),
      ended_at: new Date().toISOString(),
      status: allDone ? "done" : "processing",
    })
    .eq("id", input.sessionId);

  // 4. Increment user_stats counters once on first completion (full streak/points engine in Phase 8).
  if (!input.wasAlreadyDone && allDone) {
    try {
      const admin = createAdminClient();
      const { data: currentStats } = await admin
        .from("user_stats")
        .select("total_sessions, total_practice_seconds")
        .eq("user_id", input.userId)
        .maybeSingle();

      if (currentStats) {
        await admin
          .from("user_stats")
          .update({
            total_sessions: currentStats.total_sessions + 1,
            total_practice_seconds: currentStats.total_practice_seconds + Math.max(1, totalDuration),
          })
          .eq("user_id", input.userId);
      }
    } catch {
      // Non-fatal if service role key is unavailable in local dev.
    }
  }
}

export async function markEvaluationFailed(
  supabase: SupabaseClient<Database>,
  recordingId: string,
  sessionId: string,
  message: string,
) {
  const safeMessage = message.slice(0, 500);
  await Promise.all([
    supabase
      .from("recordings")
      .update({ status: "failed", error_message: safeMessage })
      .eq("id", recordingId),
    supabase.from("practice_sessions").update({ status: "failed" }).eq("id", sessionId),
  ]);
}
