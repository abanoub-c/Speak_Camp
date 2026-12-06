import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveFocusTargets, type ActiveFocusTargetWithLesson } from "@/features/lessons/queries";
import { joinTranscriptCues } from "@/features/shadowing/lib/youtube";
import { getDefaultAiProviderMode } from "@/lib/ai/models";
import { analyzeTranscriptWithFallback } from "@/lib/ai/providers/analysis";
import { assessPronunciationWithFallback } from "@/lib/ai/providers/pronunciation";
import { transcribeWithFallback } from "@/lib/ai/providers/stt";
import {
  calculateShadowingAlignment,
  computeRecordingMetrics,
  countSpokenWords,
  toMetricResultEntries,
  type ComputedRecordingMetrics,
} from "@/lib/metrics";
import type { Database } from "@/types/database";
import {
  DEFAULT_FILLER_WORDS,
  LONG_PAUSE_DEFAULT_MS,
  type AiProviderMode,
  type GamificationRewardSummary,
  type PauseSegment,
  type SessionExerciseType,
  type ShadowingEvaluationSummary,
  type StoredRecordingAnalysis,
  type TranscriptCue,
} from "@/types/domain";
import {
  markEvaluationFailed,
  persistCompletedEvaluation,
  persistTranscription,
  updateEvaluationStage,
} from "./persist";
import { pauseSegmentSchema } from "./schemas";

export interface EvaluationPipelineResult {
  recordingId: string;
  sessionId: string;
  transcript: string;
  metrics: ComputedRecordingMetrics;
  analysis: StoredRecordingAnalysis;
  gamification: GamificationRewardSummary | null;
}

function parsePauses(raw: unknown): PauseSegment[] {
  if (!Array.isArray(raw)) return [];
  const valid: PauseSegment[] = [];
  for (const item of raw) {
    const parsed = pauseSegmentSchema.safeParse(item);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

/**
 * Full server-side evaluation pipeline (`docs/03_ARCHITECTURE.md §5.1`):
 * 1. Mark stage = transcribing -> download private audio -> run verbatim STT (Gemini / Groq / Deepgram).
 * 2. Mark stage = analyzing -> run CAF JSON analysis + pronunciation assessment in parallel.
 * 3. Compute all core + extended pure CAF metrics (`src/lib/metrics`).
 * 4. Persist transcript, analysis JSON, metric_results, and mark done.
 */
export async function runEvaluationPipeline(
  supabase: SupabaseClient<Database>,
  recordingId: string,
  userId: string,
  requestedMode?: AiProviderMode,
): Promise<EvaluationPipelineResult> {
  const mode = requestedMode ?? getDefaultAiProviderMode();

  const { data: recording, error: recError } = await supabase
    .from("recordings")
    .select("*")
    .eq("id", recordingId)
    .eq("user_id", userId)
    .maybeSingle();

  if (recError || !recording) {
    throw new Error("Recording not found.");
  }

  const { data: session, error: sessionError } = await supabase
    .from("practice_sessions")
    .select("*")
    .eq("id", recording.session_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (sessionError || !session) {
    throw new Error("Practice session not found.");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("cefr_level, filler_words, long_pause_ms")
    .eq("id", userId)
    .maybeSingle();

  const fillerWords =
    profile?.filler_words && profile.filler_words.length > 0
      ? profile.filler_words
      : [...DEFAULT_FILLER_WORDS];
  const longPauseMs = profile?.long_pause_ms ?? LONG_PAUSE_DEFAULT_MS;
  const userCefrLevel = profile?.cefr_level ?? "B1";
  const pauses = parsePauses(recording.pauses);
  const wasAlreadyDone = recording.status === "done";

  const parentSessionHint = {
    exercise_type: session.exercise_type,
    status: session.status,
  };

  try {
    // Stage 1: Transcribing
    await updateEvaluationStage(supabase, recording.id, session.id, "transcribing", parentSessionHint);

    const { data: audioBlob, error: downloadError } = await supabase.storage
      .from("recordings")
      .download(recording.audio_path);

    if (downloadError || !audioBlob) {
      throw new Error(
        `Could not download audio from storage: ${downloadError?.message ?? "missing file"}`,
      );
    }

    const audioBuffer = Buffer.from(await audioBlob.arrayBuffer());
    const stt = await transcribeWithFallback(audioBuffer, recording.mime_type, mode);
    await persistTranscription(supabase, recording.id, stt.text, stt.words);

    // Load reference transcript for shadowing sessions when linked to an AI clip or video
    let referenceText: string | undefined;
    let referenceDurationSec = 0;
    let referenceSource: "video" | "ai_clip" | null = null;

    if (session.exercise_type === "shadowing") {
      if (session.ai_clip_id) {
        const { data: clip } = await supabase
          .from("ai_clips")
          .select("script, duration_seconds")
          .eq("id", session.ai_clip_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (clip?.script?.trim()) {
          referenceText = clip.script.trim();
          referenceDurationSec = Number(clip.duration_seconds) || 0;
          referenceSource = "ai_clip";
        }
      } else if (session.video_id) {
        const { data: video } = await supabase
          .from("videos")
          .select("transcript, duration_seconds")
          .eq("id", session.video_id)
          .maybeSingle();
        if (video && Array.isArray(video.transcript) && video.transcript.length > 0) {
          const cues = video.transcript as unknown as TranscriptCue[];
          const joined = joinTranscriptCues(cues);
          if (joined.trim()) {
            referenceText = joined.trim();
            const lastCueEnd = cues[cues.length - 1]?.end ?? 0;
            referenceDurationSec =
              Number(video.duration_seconds) > 0 ? Number(video.duration_seconds) : lastCueEnd;
            referenceSource = "video";
          }
        }
      }
    }

    // Stage 2: Analyzing (LLM CAF analysis + Pronunciation in parallel)
    await updateEvaluationStage(supabase, recording.id, session.id, "analyzing", parentSessionHint);

    // Load up to 3 active Daily Lesson focus targets for spontaneous speech sessions (zero extra AI calls)
    let activeFocusTargets: ActiveFocusTargetWithLesson[] = [];
    if (session.exercise_type === "repeat_talk" || session.exercise_type === "free_talk") {
      activeFocusTargets = await getActiveFocusTargets(supabase, userId, session.local_date);
    }

    const [analysisExec, pronunciation] = await Promise.all([
      analyzeTranscriptWithFallback(
        {
          transcript: stt.text,
          topic: session.topic,
          userCefrLevel,
          fillerWords,
          ...(activeFocusTargets.length > 0 ? { focusTargets: activeFocusTargets } : {}),
        },
        mode,
      ),
      assessPronunciationWithFallback(
        {
          audio: audioBuffer,
          mimeType: recording.mime_type,
          transcript: stt.text,
          referenceText,
          words: stt.words,
          whisperSegments: stt.segments,
        },
        mode,
      ),
    ]);

    // Stage 3: Pure CAF + extended metrics computation (+ shadowing alignment when reference exists)
    const durationSec = Math.max(0.1, Number(recording.duration_seconds) || 0.1);
    const metrics = computeRecordingMetrics({
      transcript: stt.text,
      trimmedDurationSec: durationSec,
      pauses,
      words: stt.words ?? null,
      analysis: analysisExec.analysis,
      pronunciation,
      longPauseMs,
      userFillerWords: fillerWords,
    });

    const metricEntries = toMetricResultEntries(metrics);
    let shadowingSummary: ShadowingEvaluationSummary | undefined;

    if (session.exercise_type === "shadowing" && referenceText && referenceSource) {
      const refWordCount = countSpokenWords(referenceText);
      const refWpm =
        referenceDurationSec > 2 && refWordCount > 0
          ? Math.round((refWordCount / (referenceDurationSec / 60)) * 10) / 10
          : null;

      const alignment = calculateShadowingAlignment(
        referenceText,
        stt.text,
        refWpm && refWpm > 0 ? { userWpm: metrics.wpm, refWpm } : undefined,
      );

      shadowingSummary = {
        ...alignment,
        referenceWpm: refWpm,
        referenceSource,
      };

      metricEntries.push(
        { metric_key: "shadow_accuracy", value: alignment.shadowAccuracy },
        { metric_key: "shadow_completeness", value: alignment.shadowCompleteness },
      );
      if (alignment.shadowPaceMatch !== null) {
        metricEntries.push({
          metric_key: "shadow_pace_match",
          value: alignment.shadowPaceMatch,
        });
      }
      if (!pronunciation.estimate && pronunciation.pronProsody > 0) {
        metricEntries.push({
          metric_key: "shadow_prosody",
          value: pronunciation.pronProsody,
        });
      }
    }

    const storedAnalysis: StoredRecordingAnalysis = {
      ai: analysisExec.analysis,
      pronunciation,
      ...(shadowingSummary ? { shadowing: shadowingSummary } : {}),
      meta: {
        sttProvider: stt.provider,
        analysisProvider: analysisExec.provider,
        pronunciationProvider: pronunciation.provider,
        fallbackUsed: stt.fallbackUsed || analysisExec.fallbackUsed,
        trimmedDurationSec: metrics.trimmedDurationSec,
        speakingTimeSec: metrics.speakingTimeSec,
        wordCount: metrics.wordCount,
        evaluatedAt: new Date().toISOString(),
      },
    };

    // Stage 4: Persist metrics, fused pauses, mistakes, focus checks, mark done, and run gamification awards
    const gamification = await persistCompletedEvaluation(supabase, {
      recordingId: recording.id,
      sessionId: session.id,
      userId,
      campId: session.camp_id,
      localDate: session.local_date,
      exerciseType: session.exercise_type as SessionExerciseType,
      durationSeconds: durationSec,
      transcript: stt.text,
      pauses: metrics.effectivePauses,
      longPauseMs,
      userFillerWords: fillerWords,
      analysis: storedAnalysis,
      metricEntries,
      wasAlreadyDone,
      activeFocusTargets,
    });

    return {
      recordingId: recording.id,
      sessionId: session.id,
      transcript: stt.text,
      metrics,
      analysis: storedAnalysis,
      gamification,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Evaluation failed unexpectedly.";
    await markEvaluationFailed(supabase, recording.id, session.id, message);
    throw err;
  }
}
