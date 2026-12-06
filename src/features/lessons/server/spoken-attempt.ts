import type { SupabaseClient } from "@supabase/supabase-js";
import { getDefaultAiProviderMode } from "@/lib/ai/models";
import {
  evaluateDrillAttemptWithFallback,
  type EvaluatedDrillResult,
} from "@/lib/ai/providers/mistake-drill";
import { transcribeWithFallback } from "@/lib/ai/providers/stt";
import { calculateFillerMetrics, calculatePauseMetrics, countSpokenWords } from "@/lib/metrics";
import type { Database } from "@/types/database";
import {
  DEFAULT_FILLER_WORDS,
  LONG_PAUSE_DEFAULT_MS,
  type AiProviderMode,
  type DrillItemKind,
  type LessonKind,
  type MistakeType,
  type PauseSegment,
} from "@/types/domain";

export function lessonKindToEvalType(kind: LessonKind, targetKey: string): MistakeType {
  if (kind === "pronunciation") return "pronunciation";
  if (kind === "fluency") {
    return targetKey.includes("pause") ? "pause" : "filler";
  }
  if (kind === "chunk") return "vocabulary";
  return "grammar";
}

export interface SpokenAttemptPipelineInput {
  supabase: SupabaseClient<Database>;
  audioPath: string;
  audioBuffer: Buffer;
  mimeType: string;
  durationSeconds: number;
  pauses: readonly PauseSegment[];
  longPauseMs?: number | null;
  userFillerWords?: readonly string[] | null;
  targetType: MistakeType;
  targetKey: string;
  targetTitle: string;
  itemKind: DrillItemKind;
  instruction: string;
  itemPrompt: string;
  targetAnswer: string;
  providerMode?: AiProviderMode;
}

export interface SpokenAttemptPipelineResult {
  transcript: string;
  evaluation: EvaluatedDrillResult;
  sttProvider: string;
  signedAudioUrl: string | null;
}

/**
 * Shared spoken-attempt evaluation pipeline used by both `/api/lessons/[lessonId]/attempt`
 * and `/api/mistakes/[mistakeId]/evaluate-drill`:
 * 1. Uploads audio to private `recordings` bucket.
 * 2. Runs verbatim STT with auto-failover.
 * 3. Computes objective pause + filler speech metrics.
 * 4. Evaluates spoken response against the target skill.
 * 5. Generates a 1-hour signed playback URL.
 */
export async function runSpokenAttemptPipeline(
  input: SpokenAttemptPipelineInput,
): Promise<SpokenAttemptPipelineResult> {
  const { error: uploadErr } = await input.supabase.storage
    .from("recordings")
    .upload(input.audioPath, input.audioBuffer, {
      contentType: input.mimeType,
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Failed to store spoken audio: ${uploadErr.message}`);
  }

  const mode = input.providerMode ?? getDefaultAiProviderMode();
  const longPauseMs = input.longPauseMs ?? LONG_PAUSE_DEFAULT_MS;
  const userFillerWords =
    input.userFillerWords && input.userFillerWords.length > 0
      ? input.userFillerWords
      : [...DEFAULT_FILLER_WORDS];

  const stt = await transcribeWithFallback(input.audioBuffer, input.mimeType, mode);
  const transcript = stt.text.trim();

  const safeDur = Math.max(0.5, input.durationSeconds);
  const pauseStats = calculatePauseMetrics(input.pauses, safeDur, longPauseMs);
  const wordCount = Math.max(1, countSpokenWords(transcript));
  const fillerStats = calculateFillerMetrics({
    transcript,
    durationSec: safeDur,
    wordCount,
    userFillerWords,
  });

  let targetFillerWord: string | null = null;
  let fillerWordCount = fillerStats.fillers;

  if (input.targetType === "filler" && input.targetKey.startsWith("filler:")) {
    const slug = input.targetKey.slice("filler:".length).replace(/_/g, " ").trim();
    if (slug && slug !== "frequent fillers") {
      targetFillerWord = slug;
      const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b${escaped}\\b`, "gi");
      fillerWordCount = (transcript.match(re) ?? []).length;
    }
  }

  const evaluation = await evaluateDrillAttemptWithFallback(
    {
      mistakeType: input.targetType,
      mistakeKey: input.targetKey,
      mistakeTitle: input.targetTitle,
      itemKind: input.itemKind,
      instruction: input.instruction || "Speak clearly applying the target skill.",
      itemPrompt: input.itemPrompt,
      targetAnswer: input.targetAnswer,
      transcript,
      durationSeconds: input.durationSeconds,
      longPauseCount: pauseStats.longPauses,
      longPauseThresholdMs: longPauseMs,
      fillerWordCount,
      targetFillerWord,
    },
    mode,
  );

  const { data: signed } = await input.supabase.storage
    .from("recordings")
    .createSignedUrl(input.audioPath, 3600);

  return {
    transcript,
    evaluation,
    sttProvider: stt.provider,
    signedAudioUrl: signed?.signedUrl ?? null,
  };
}
