import type { SupabaseClient } from "@supabase/supabase-js";
import { awardGamificationForSession } from "@/features/gamification/engine";
import type { ActiveFocusTargetWithLesson } from "@/features/lessons/queries";
import { persistFocusChecksAndGraduate } from "@/features/lessons/service";
import { recordMistakesForRecording } from "@/features/mistakes/persist";
import type { MetricResultEntry } from "@/lib/metrics";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/types/database";
import type {
  GamificationRewardSummary,
  PauseSegment,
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
  parentSessionHint?: { exercise_type: string; status: string },
) {
  let parentSession = parentSessionHint;
  if (!parentSession) {
    const { data } = await supabase
      .from("practice_sessions")
      .select("exercise_type, status")
      .eq("id", sessionId)
      .maybeSingle();
    parentSession = data ?? undefined;
  }

  const shouldUpdateSessionStatus =
    parentSession?.exercise_type !== "repeat_talk" || parentSession?.status !== "in_progress";

  await Promise.all([
    supabase
      .from("recordings")
      .update({ status: stage, error_message: null })
      .eq("id", recordingId),
    shouldUpdateSessionStatus
      ? supabase
          .from("practice_sessions")
          .update({ status: stage as SessionStatus })
          .eq("id", sessionId)
      : Promise.resolve(),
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
  transcript?: string;
  pauses?: readonly PauseSegment[];
  longPauseMs?: number;
  userFillerWords?: readonly string[];
  analysis: StoredRecordingAnalysis;
  metricEntries: MetricResultEntry[];
  wasAlreadyDone: boolean;
  activeFocusTargets?: readonly ActiveFocusTargetWithLesson[];
}

export async function persistCompletedEvaluation(
  supabase: SupabaseClient<Database>,
  input: PersistCompletedEvaluationInput,
) {
  // 1. Update recording with analysis JSON, fused pauses (when refined), and done status.
  const { error: recError } = await supabase
    .from("recordings")
    .update({
      analysis: input.analysis as unknown as Json,
      ...(input.pauses ? { pauses: input.pauses as unknown as Json } : {}),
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

  // 3. Recompute total session duration across its recordings and resolve session status.
  const [{ data: siblingRecordings }, { data: parentSession }] = await Promise.all([
    supabase
      .from("recordings")
      .select("duration_seconds, status")
      .eq("session_id", input.sessionId),
    supabase
      .from("practice_sessions")
      .select("status, exercise_type, pattern, duration_seconds")
      .eq("id", input.sessionId)
      .maybeSingle(),
  ]);

  const recordingDurationSum = Math.round(
    (siblingRecordings ?? []).reduce((sum, r) => sum + Number(r.duration_seconds || 0), 0) ||
      input.durationSeconds,
  );
  // Preserve longer active ShadowTimer duration if a short optional mic clip was recorded mid-session.
  const totalDuration =
    parentSession?.exercise_type === "shadowing"
      ? Math.max(parentSession.duration_seconds ?? 0, recordingDurationSum)
      : recordingDurationSum;
  const expectedRounds =
    parentSession?.exercise_type === "repeat_talk" &&
    Array.isArray(parentSession.pattern) &&
    parentSession.pattern.length > 0
      ? parentSession.pattern.length
      : 1;

  const doneCount = (siblingRecordings ?? []).filter((r) => r.status === "done").length;
  const allUploadedDone =
    (siblingRecordings ?? []).length > 0 &&
    (siblingRecordings ?? []).every((r) => r.status === "done");
  const allExpectedRoundsDone = allUploadedDone && doneCount >= expectedRounds;
  const wasSessionAlreadyDone = parentSession?.status === "done";

  const nextSessionStatus: SessionStatus = allExpectedRoundsDone
    ? "done"
    : parentSession?.exercise_type === "repeat_talk" && (siblingRecordings ?? []).length < expectedRounds
      ? "in_progress"
      : "processing";

  await supabase
    .from("practice_sessions")
    .update({
      duration_seconds: Math.max(1, totalDuration),
      ended_at: allExpectedRoundsDone ? new Date().toISOString() : null,
      status: nextSessionStatus,
    })
    .eq("id", input.sessionId);

  // 3b. Extract & group recurring mistakes for Fix Your Mistakes (non-fatal if migration not applied yet).
  try {
    await recordMistakesForRecording(supabase, {
      recordingId: input.recordingId,
      sessionId: input.sessionId,
      userId: input.userId,
      transcript: input.transcript ?? "",
      durationSeconds: input.durationSeconds,
      analysis: input.analysis,
      pauses: input.pauses,
      longPauseMs: input.longPauseMs,
      userFillerWords: input.userFillerWords,
    });
  } catch {
    // Non-fatal so evaluation completes cleanly even before Phase 9 SQL is run.
  }

  // 4. Increment user_stats counters once on first transition to done, then run full Phase 8 gamification engine.
  if (!wasSessionAlreadyDone && !input.wasAlreadyDone && allExpectedRoundsDone) {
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

  let gamification: GamificationRewardSummary | null = null;
  if (allExpectedRoundsDone) {
    gamification = await awardGamificationForSession({
      userId: input.userId,
      sessionId: input.sessionId,
      localDate: input.localDate,
      durationSeconds: Math.max(1, totalDuration),
      campId: input.campId,
      exerciseType: input.exerciseType,
    });

    // Persist Daily Lesson focus checks & graduate skills proven across 3 different days (+30 pts).
    // (Replaces legacy drill-based reconcileMistakeCleanSessions in Phase 12.)
    if (
      input.activeFocusTargets &&
      input.activeFocusTargets.length > 0 &&
      input.analysis.ai.focusCheck &&
      input.analysis.ai.focusCheck.length > 0
    ) {
      try {
        const { newlyLearnedRewards } = await persistFocusChecksAndGraduate(supabase, {
          userId: input.userId,
          recordingId: input.recordingId,
          sessionId: input.sessionId,
          localDate: input.localDate,
          activeTargets: input.activeFocusTargets,
          focusCheck: input.analysis.ai.focusCheck,
        });
        for (const learnedReward of newlyLearnedRewards) {
          if (!gamification) {
            gamification = learnedReward;
          } else {
            gamification.totalPointsAwarded += learnedReward.totalPointsAwarded;
            gamification.breakdown.push(...learnedReward.breakdown);
            gamification.newBalance = learnedReward.newBalance;
            gamification.newLifetimePoints = learnedReward.newLifetimePoints;
            if (learnedReward.newLevel > gamification.newLevel) {
              gamification.newLevel = learnedReward.newLevel;
              gamification.newLevelTitle = learnedReward.newLevelTitle;
              gamification.leveledUp = true;
            }
          }
        }
      } catch {
        // Non-fatal if Phase 12 tables are not created yet.
      }
    }
  }

  return gamification;
}

export async function markEvaluationFailed(
  supabase: SupabaseClient<Database>,
  recordingId: string,
  sessionId: string,
  message: string,
) {
  const safeMessage = message.slice(0, 500);
  const { data: parentSession } = await supabase
    .from("practice_sessions")
    .select("exercise_type, status")
    .eq("id", sessionId)
    .maybeSingle();

  const keepInProgress =
    parentSession?.exercise_type === "repeat_talk" && parentSession?.status === "in_progress";

  await Promise.all([
    supabase
      .from("recordings")
      .update({ status: "failed", error_message: safeMessage })
      .eq("id", recordingId),
    keepInProgress
      ? Promise.resolve()
      : supabase.from("practice_sessions").update({ status: "failed" }).eq("id", sessionId),
  ]);
}
