import type { SupabaseClient } from "@supabase/supabase-js";
import { pauseSegmentSchema } from "@/features/evaluation/schemas";
import { POINTS_RULES } from "@/features/gamification/points";
import { extractMistakesFromRecording } from "@/features/mistakes/lib/extract";
import { STARTER_MISTAKE_PRESETS } from "@/features/mistakes/constants";
import { getDefaultAiProviderMode } from "@/lib/ai/models";
import { analyzeTranscriptWithFallback } from "@/lib/ai/providers/analysis";
import {
  evaluateLevelTestTaskRubric,
  generateLevelTestCoachSummary,
} from "@/lib/ai/providers/level-test";
import { assessPronunciationWithFallback } from "@/lib/ai/providers/pronunciation";
import { transcribeWithFallback } from "@/lib/ai/providers/stt";
import {
  calculateShadowingAlignment,
  computeLevelTestResult,
  computeRecordingMetrics,
  type ComputedLevelTestResult,
  type LevelTestEvidenceInput,
} from "@/lib/metrics";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/types/database";
import {
  DEFAULT_FILLER_WORDS,
  LONG_PAUSE_DEFAULT_MS,
  type AiProviderMode,
  type CefrLevel,
  type LevelTestCoachSummary,
  type LevelTestItemAnalysis,
  type LevelTestMode,
  type LevelTestPartKey,
  type LevelTestPromptPayload,
  type PauseSegment,
  type StoredRecordingAnalysis,
} from "@/types/domain";

function parsePauses(raw: unknown): PauseSegment[] {
  if (!Array.isArray(raw)) return [];
  const out: PauseSegment[] = [];
  for (const item of raw) {
    const parsed = pauseSegmentSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function weightedAverage(entries: Array<{ value: number; weight: number }>): number {
  const valid = entries.filter((e) => Number.isFinite(e.value) && e.weight > 0);
  if (valid.length === 0) return 0;
  const totalW = valid.reduce((sum, e) => sum + e.weight, 0);
  return valid.reduce((sum, e) => sum + e.value * (e.weight / totalW), 0);
}

/**
 * Evaluates a single recorded item inside a Level Test.
 * Uses tailored evaluation per part:
 * - Part 1 (`read_aloud`): verbatim STT + scripted pronunciation + reference word alignment
 * - Part 2 (`listen_repeat`): verbatim STT + pronunciation + sentence recall alignment
 * - Parts 3–5 (`quick_fire`, `long_turn`, `listen_summarize`): full CAF analysis + pronunciation + task rubric
 */
export async function evaluateLevelTestItem(
  supabase: SupabaseClient<Database>,
  params: {
    testId: string;
    itemId: string;
    userId: string;
    requestedMode?: AiProviderMode;
  },
): Promise<{
  itemId: string;
  status: "done";
  itemScore: number;
  transcript: string;
}> {
  const mode = params.requestedMode ?? getDefaultAiProviderMode();

  const { data: item, error: itemError } = await supabase
    .from("level_test_items")
    .select("*")
    .eq("id", params.itemId)
    .eq("test_id", params.testId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (itemError || !item) {
    throw new Error("Level test item not found.");
  }

  if (!item.audio_path) {
    throw new Error("Audio has not been uploaded for this item yet.");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("cefr_level, filler_words, long_pause_ms")
    .eq("id", params.userId)
    .maybeSingle();

  const fillerWords =
    profile?.filler_words && profile.filler_words.length > 0
      ? profile.filler_words
      : [...DEFAULT_FILLER_WORDS];
  const longPauseMs = profile?.long_pause_ms ?? LONG_PAUSE_DEFAULT_MS;
  const userCefrLevel = profile?.cefr_level ?? "B1";
  const pauses = parsePauses(item.pauses);
  const prompt = item.prompt_payload as unknown as LevelTestPromptPayload;
  const partKey = item.part_key as LevelTestPartKey;

  try {
    // Stage 1: Transcribing
    await supabase
      .from("level_test_items")
      .update({ status: "transcribing", error_message: null })
      .eq("id", item.id);

    const { data: audioBlob, error: dlError } = await supabase.storage
      .from("recordings")
      .download(item.audio_path);

    if (dlError || !audioBlob) {
      throw new Error(`Could not download test audio: ${dlError?.message ?? "missing file"}`);
    }

    const audioBuffer = Buffer.from(await audioBlob.arrayBuffer());
    const mimeType = item.mime_type || "audio/webm";
    const stt = await transcribeWithFallback(audioBuffer, mimeType, mode);

    await supabase
      .from("level_test_items")
      .update({
        transcript: stt.text,
        words: (stt.words ?? null) as unknown as Json,
        status: "analyzing",
      })
      .eq("id", item.id);

    const durationSec = Math.max(0.5, Number(item.duration_seconds) || 1);

    // Part 1 & Part 2: Scripted / Elicited Imitation scoring (fast, objective alignment + pronunciation)
    if (partKey === "read_aloud" || partKey === "listen_repeat") {
      const referenceText = prompt.referenceText ?? prompt.audioScript ?? "";
      const pronunciation = await assessPronunciationWithFallback(
        {
          audio: audioBuffer,
          mimeType,
          transcript: stt.text,
          referenceText: referenceText || undefined,
          words: stt.words,
          whisperSegments: stt.segments,
        },
        mode,
      );

      const alignment = referenceText
        ? calculateShadowingAlignment(referenceText, stt.text)
        : null;

      const wordCount = stt.text.trim().split(/\s+/).filter(Boolean).length;
      const wpm = durationSec > 0 ? round1((wordCount / durationSec) * 60) : 0;

      const itemMetrics: Record<string, number> = {
        word_count: wordCount,
        wpm,
        pron_score: round1(pronunciation.pronScore),
        pron_accuracy: round1(pronunciation.pronAccuracy),
        pron_fluency: round1(pronunciation.pronFluency),
        pron_prosody: round1(pronunciation.pronProsody),
        word_accuracy: alignment ? alignment.shadowAccuracy : 0,
        completeness: alignment ? alignment.shadowCompleteness : 0,
      };

      const itemScore =
        partKey === "read_aloud"
          ? round1(
              pronunciation.pronScore * 0.6 +
                (alignment?.shadowAccuracy ?? pronunciation.pronAccuracy) * 0.25 +
                (alignment?.shadowCompleteness ?? pronunciation.pronScore) * 0.15,
            )
          : round1(
              (alignment?.shadowAccuracy ?? 0) * 0.65 +
                (alignment?.shadowCompleteness ?? 0) * 0.15 +
                pronunciation.pronScore * 0.2,
            );

      const analysis: LevelTestItemAnalysis = {
        pronunciation,
        ...(alignment
          ? {
              alignment: {
                wordAccuracy: alignment.shadowAccuracy,
                completeness: alignment.shadowCompleteness,
                matches: alignment.matches,
                substitutions: alignment.substitutions,
                deletions: alignment.deletions,
                insertions: alignment.insertions,
                referenceWordCount: alignment.referenceWordCount,
              },
            }
          : {}),
        meta: {
          sttProvider: stt.provider,
          pronunciationProvider: pronunciation.provider,
          wordCount,
          evaluatedAt: new Date().toISOString(),
        },
      };

      await supabase
        .from("level_test_items")
        .update({
          metrics: itemMetrics as unknown as Json,
          analysis: analysis as unknown as Json,
          item_score: itemScore,
          status: "done",
          error_message: null,
        })
        .eq("id", item.id);

      return { itemId: item.id, status: "done", itemScore, transcript: stt.text };
    }

    // Parts 3, 4, 5: Spontaneous speech — full CAF analysis + pronunciation + task rubric in parallel
    const [analysisExec, pronunciation] = await Promise.all([
      analyzeTranscriptWithFallback(
        {
          transcript: stt.text,
          topic: prompt.promptText,
          userCefrLevel,
          fillerWords,
        },
        mode,
      ),
      assessPronunciationWithFallback(
        {
          audio: audioBuffer,
          mimeType,
          transcript: stt.text,
          words: stt.words,
          whisperSegments: stt.segments,
        },
        mode,
      ),
    ]);

    const computed = computeRecordingMetrics({
      transcript: stt.text,
      trimmedDurationSec: durationSec,
      pauses,
      words: stt.words ?? null,
      analysis: analysisExec.analysis,
      pronunciation,
      longPauseMs,
      userFillerWords: fillerWords,
    });

    const taskRubric = await evaluateLevelTestTaskRubric({
      partKey,
      prompt,
      transcript: stt.text,
      fallbackCoherence: computed.coherenceScore,
      fallbackVocabPct: computed.vocabLevel,
      mode,
    });

    const durationMin = Math.max(0.1, computed.trimmedDurationSec / 60);
    const linkersPerMin = round1(computed.linkersCount / durationMin);

    const itemMetrics: Record<string, number> = {
      word_count: computed.wordCount,
      wpm: computed.wpm,
      long_pauses_per_min: computed.longPausesPerMin,
      fillers_per_min: computed.fillersPerMin,
      mlr: computed.mlr,
      phonation_ratio: computed.phonationRatio,
      repairs_per_min: computed.repairsPerMin,
      grammar_score: computed.grammarScore,
      error_free_clause_ratio: computed.errorFreeClauseRatio,
      structure_score: computed.structureScore,
      complex_sentence_ratio: computed.complexSentenceRatio,
      pron_score: computed.pronScore,
      pron_accuracy: computed.pronAccuracy,
      pron_prosody: computed.pronProsody,
      lexical_diversity: computed.lexicalDiversity,
      vocab_level: computed.vocabLevel,
      coherence_score: computed.coherenceScore,
      linkers_per_min: linkersPerMin,
      relevance_score: taskRubric.relevanceScore,
      lexical_range_score: taskRubric.lexicalRangeScore,
      task_completion_score: taskRubric.taskCompletionScore,
      ...(typeof taskRubric.contentRetentionScore === "number"
        ? { content_retention_score: taskRubric.contentRetentionScore }
        : {}),
      ...(typeof taskRubric.paraphraseScore === "number"
        ? { paraphrase_score: taskRubric.paraphraseScore }
        : {}),
    };

    const itemScore =
      partKey === "listen_summarize"
        ? round1(
            (taskRubric.contentRetentionScore ?? taskRubric.relevanceScore) * 0.3 +
              (taskRubric.paraphraseScore ?? computed.coherenceScore) * 0.2 +
              computed.grammarScore * 0.2 +
              computed.pronScore * 0.15 +
              computed.coherenceScore * 0.15,
          )
        : round1(
            computed.grammarScore * 0.25 +
              computed.structureScore * 0.15 +
              computed.pronScore * 0.2 +
              computed.coherenceScore * 0.2 +
              taskRubric.taskCompletionScore * 0.2,
          );

    const itemAnalysis: LevelTestItemAnalysis = {
      ai: analysisExec.analysis,
      pronunciation,
      taskRubric: {
        relevanceScore: taskRubric.relevanceScore,
        lexicalRangeScore: taskRubric.lexicalRangeScore,
        taskCompletionScore: taskRubric.taskCompletionScore,
        ...(typeof taskRubric.paraphraseScore === "number"
          ? { paraphraseScore: taskRubric.paraphraseScore }
          : {}),
        ...(typeof taskRubric.contentRetentionScore === "number"
          ? { contentRetentionScore: taskRubric.contentRetentionScore }
          : {}),
        ...(taskRubric.retainedIdeas ? { retainedIdeas: taskRubric.retainedIdeas } : {}),
        ...(taskRubric.missedIdeas ? { missedIdeas: taskRubric.missedIdeas } : {}),
        comment: taskRubric.comment,
      },
      meta: {
        sttProvider: stt.provider,
        analysisProvider: analysisExec.provider,
        pronunciationProvider: pronunciation.provider,
        wordCount: computed.wordCount,
        evaluatedAt: new Date().toISOString(),
      },
    };

    await supabase
      .from("level_test_items")
      .update({
        pauses: computed.effectivePauses as unknown as Json,
        metrics: itemMetrics as unknown as Json,
        analysis: itemAnalysis as unknown as Json,
        item_score: itemScore,
        status: "done",
        error_message: null,
      })
      .eq("id", item.id);

    return { itemId: item.id, status: "done", itemScore, transcript: stt.text };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Item evaluation failed.";
    await supabase
      .from("level_test_items")
      .update({ status: "failed", error_message: msg })
      .eq("id", item.id);
    throw err;
  }
}

/**
 * Syncs recurring mistakes discovered in spontaneous Level Test items (Parts 3–5)
 * into the user's `mistakes` table so they appear immediately in Fix Your Mistakes.
 */
async function syncLevelTestMistakes(
  supabase: SupabaseClient<Database>,
  userId: string,
  spontaneousItems: Array<{
    transcript: string | null;
    duration_seconds: number;
    pauses: unknown;
    analysis: unknown;
  }>,
  longPauseMs: number,
  userFillerWords: string[],
) {
  const presetByKey = new Map(STARTER_MISTAKE_PRESETS.map((p) => [p.key, p]));
  const seenAt = new Date().toISOString();

  for (const item of spontaneousItems) {
    const analysis = item.analysis as LevelTestItemAnalysis | null;
    if (!analysis?.ai || !analysis?.pronunciation || !item.transcript?.trim()) continue;

    const storedLike: StoredRecordingAnalysis = {
      ai: analysis.ai,
      pronunciation: analysis.pronunciation,
      meta: {
        sttProvider: analysis.meta?.sttProvider ?? "level-test",
        analysisProvider: analysis.meta?.analysisProvider ?? "level-test",
        pronunciationProvider: analysis.meta?.pronunciationProvider ?? "level-test",
        fallbackUsed: false,
        trimmedDurationSec: Number(item.duration_seconds) || 1,
        speakingTimeSec: Number(item.duration_seconds) || 1,
        wordCount: analysis.meta?.wordCount ?? 0,
        evaluatedAt: seenAt,
      },
    };

    const grouped = extractMistakesFromRecording({
      analysis: storedLike,
      transcript: item.transcript,
      durationSeconds: Math.max(1, Number(item.duration_seconds) || 1),
      longPausesCount: 0,
      longPausesPerMin: 0,
      longPauseMs,
      userFillerWords,
    });

    for (const m of grouped) {
      const preset = presetByKey.get(m.key);
      const { data: existing } = await supabase
        .from("mistakes")
        .select("id, occurrences, status")
        .eq("user_id", userId)
        .eq("key", m.key)
        .maybeSingle();

      let mistakeId = existing?.id ?? null;

      if (existing) {
        const nextStatus = existing.status === "mastered" ? "open" : existing.status;
        await supabase
          .from("mistakes")
          .update({
            occurrences: existing.occurrences + m.occurrences.length,
            last_seen_at: seenAt,
            status: nextStatus,
            clean_sessions_since_practice: 0,
          })
          .eq("id", existing.id)
          .eq("user_id", userId);
      } else {
        const { data: inserted } = await supabase
          .from("mistakes")
          .insert({
            user_id: userId,
            type: m.type,
            key: m.key,
            title: preset?.title ?? m.title,
            explanation: preset?.explanation ?? m.explanation,
            examples: (preset?.examples ?? []) as unknown as Json,
            occurrences: Math.max(1, m.occurrences.length),
            last_seen_at: seenAt,
            status: "open",
          })
          .select("id")
          .single();
        mistakeId = inserted?.id ?? null;
      }

      if (mistakeId && m.occurrences.length > 0) {
        const rows = m.occurrences.slice(0, 3).map((occ) => ({
          mistake_id: mistakeId!,
          user_id: userId,
          recording_id: null,
          original: occ.original,
          correction: occ.correction,
          context: occ.context || "From Speaking Level Test",
        }));
        await supabase.from("mistake_occurrences").insert(rows);
      }
    }
  }
}

export interface FinalizeLevelTestResult {
  testId: string;
  computed: ComputedLevelTestResult;
  coachSummary: LevelTestCoachSummary;
  pointsAwarded: number;
}

/**
 * Finalizes a Level Test:
 * 1. Ensures any uploaded-but-unscored items are evaluated.
 * 2. Aggregates all part metrics into `LevelTestEvidenceInput`.
 * 3. Runs deterministic `computeLevelTestResult()` (CEFR level, 0–100 score, band progress %, equivalents, benchmarks).
 * 4. Generates AI Coach Roadmap (with deterministic fallback).
 * 5. Persists results, saves `profiles.verified_cefr_*`, awards idempotent points, and syncs mistakes.
 */
export async function finalizeLevelTest(
  supabase: SupabaseClient<Database>,
  params: {
    testId: string;
    userId: string;
    requestedMode?: AiProviderMode;
  },
): Promise<FinalizeLevelTestResult> {
  const aiMode = params.requestedMode ?? getDefaultAiProviderMode();

  const { data: test, error: testError } = await supabase
    .from("level_tests")
    .select("*")
    .eq("id", params.testId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (testError || !test) {
    throw new Error("Level test not found.");
  }

  await supabase.from("level_tests").update({ status: "scoring" }).eq("id", test.id);

  try {
    let { data: items } = await supabase
      .from("level_test_items")
      .select("*")
      .eq("test_id", test.id)
      .eq("user_id", params.userId)
      .order("part_order", { ascending: true })
      .order("item_index", { ascending: true });

    items = items ?? [];

    // Finish any items that were uploaded but not yet evaluated
    const pendingEval = items.filter(
      (i) => i.audio_path && (i.status === "uploaded" || i.status === "failed"),
    );
    if (pendingEval.length > 0) {
      await Promise.allSettled(
        pendingEval.map((it) =>
          evaluateLevelTestItem(supabase, {
            testId: test.id,
            itemId: it.id,
            userId: params.userId,
            requestedMode: aiMode,
          }),
        ),
      );
      const refreshed = await supabase
        .from("level_test_items")
        .select("*")
        .eq("test_id", test.id)
        .eq("user_id", params.userId)
        .order("part_order", { ascending: true })
        .order("item_index", { ascending: true });
      items = refreshed.data ?? items;
    }

    const doneItems = items.filter((i) => i.status === "done" && i.metrics);
    if (doneItems.length === 0) {
      throw new Error("Please complete at least one speaking part before finishing the test.");
    }

    const getNum = (m: unknown, key: string, fallback = 0): number => {
      if (!m || typeof m !== "object") return fallback;
      const val = (m as Record<string, unknown>)[key];
      return typeof val === "number" && Number.isFinite(val) ? val : fallback;
    };

    const readAloudItem = doneItems.find((i) => i.part_key === "read_aloud");
    const repeatItems = doneItems.filter((i) => i.part_key === "listen_repeat");
    const quickFireItems = doneItems.filter((i) => i.part_key === "quick_fire");
    const longTurnItems = doneItems.filter((i) => i.part_key === "long_turn");
    const summarizeItem = doneItems.find((i) => i.part_key === "listen_summarize");

    const spontaneousItems = [...quickFireItems, ...longTurnItems, ...(summarizeItem ? [summarizeItem] : [])];

    // Weight spontaneous items by word count (with a minimum weight of 15 so short valid answers still count)
    // and give Part 4 (Long Turn) a 1.35x weight multiplier as the extended fluency showcase.
    const spontEntries = spontaneousItems.map((it) => {
      const words = Math.max(10, getNum(it.metrics, "word_count", 10));
      const mult = it.part_key === "long_turn" ? 1.35 : 1.0;
      return { item: it, weight: words * mult };
    });

    const totalSpontaneousWords = spontaneousItems.reduce(
      (sum, it) => sum + getNum(it.metrics, "word_count", 0),
      0,
    );

    const wAvg = (key: string, fallback = 0) =>
      spontEntries.length > 0
        ? weightedAverage(
            spontEntries.map((e) => ({ value: getNum(e.item.metrics, key, fallback), weight: e.weight })),
          )
        : fallback;

    const evidence: LevelTestEvidenceInput = {
      spontaneous: {
        wpm: wAvg("wpm", readAloudItem ? getNum(readAloudItem.metrics, "wpm", 95) : 95),
        longPausesPerMin: wAvg("long_pauses_per_min", 2.5),
        fillersPerMin: wAvg("fillers_per_min", 2.5),
        mlr: wAvg("mlr", 6),
        phonationRatio: wAvg("phonation_ratio", 68),
        repairsPerMin: wAvg("repairs_per_min", 2),
        grammarScore: wAvg("grammar_score", 60),
        errorFreeClauseRatio: wAvg("error_free_clause_ratio", 65),
        structureScore: wAvg("structure_score", 55),
        complexSentenceRatio: wAvg("complex_sentence_ratio", 20),
        pronScore: wAvg("pron_score", readAloudItem ? getNum(readAloudItem.metrics, "pron_score", 70) : 70),
        pronAccuracy: wAvg("pron_accuracy", readAloudItem ? getNum(readAloudItem.metrics, "pron_accuracy", 70) : 70),
        pronProsody: wAvg("pron_prosody", readAloudItem ? getNum(readAloudItem.metrics, "pron_prosody", 68) : 68),
        lexicalDiversity: wAvg("lexical_diversity", 58),
        vocabLevel: wAvg("vocab_level", 14),
        coherenceScore: wAvg("coherence_score", 62),
        linkersPerMin: wAvg("linkers_per_min", 2),
        aiLexicalScore: spontEntries.length > 0 ? wAvg("lexical_range_score", 60) : null,
        aiTaskCompletionScore: spontEntries.length > 0 ? wAvg("task_completion_score", 65) : null,
        totalWords:
          totalSpontaneousWords > 0
            ? totalSpontaneousWords
            : readAloudItem
              ? getNum(readAloudItem.metrics, "word_count", 0)
              : 0,
      },
      readAloud: readAloudItem
        ? {
            pronScore: getNum(readAloudItem.metrics, "pron_score", 70),
            pronAccuracy: getNum(readAloudItem.metrics, "pron_accuracy", 70),
            pronProsody: getNum(readAloudItem.metrics, "pron_prosody", 68),
            wordAccuracy: getNum(readAloudItem.metrics, "word_accuracy", 75),
            completeness: getNum(readAloudItem.metrics, "completeness", 80),
          }
        : null,
      listenRepeat:
        repeatItems.length > 0
          ? (() => {
              const b2Plus = repeatItems.filter(
                (i) => i.target_cefr === "B2" || i.target_cefr === "C1" || i.target_cefr === "C2",
              );
              const overallAccuracy = weightedAverage(
                repeatItems.map((i) => ({ value: getNum(i.metrics, "word_accuracy", 0), weight: 1 })),
              );
              const b2PlusAccuracy =
                b2Plus.length > 0
                  ? weightedAverage(
                      b2Plus.map((i) => ({ value: getNum(i.metrics, "word_accuracy", 0), weight: 1 })),
                    )
                  : null;
              const pronScore = weightedAverage(
                repeatItems.map((i) => ({ value: getNum(i.metrics, "pron_score", 70), weight: 1 })),
              );
              return {
                overallAccuracy,
                b2PlusAccuracy,
                pronScore,
                completedCount: repeatItems.length,
              };
            })()
          : null,
      quickFire:
        quickFireItems.length > 0
          ? {
              relevanceScore: weightedAverage(
                quickFireItems.map((i) => ({ value: getNum(i.metrics, "relevance_score", 65), weight: 1 })),
              ),
              completedCount: quickFireItems.length,
            }
          : null,
      listenSummarize: summarizeItem
        ? {
            contentRetentionScore: getNum(summarizeItem.metrics, "content_retention_score", 65),
            paraphraseScore: getNum(summarizeItem.metrics, "paraphrase_score", 65),
            coherenceScore: getNum(summarizeItem.metrics, "coherence_score", 65),
          }
        : null,
    };

    const computed = computeLevelTestResult(evidence);

    // Gather concise qualitative highlights for the AI Coach prompt
    const sampleHighlights: string[] = [];
    for (const item of spontaneousItems) {
      const a = item.analysis as LevelTestItemAnalysis | null;
      if (a?.taskRubric?.comment) {
        sampleHighlights.push(`${item.part_key}: ${a.taskRubric.comment}`);
      }
      const firstErr = a?.ai?.grammarErrors?.[0];
      if (firstErr) {
        sampleHighlights.push(
          `Grammar pattern (${firstErr.category}): "${firstErr.original}" -> "${firstErr.correction}"`,
        );
      }
    }

    const coachSummary = await generateLevelTestCoachSummary({
      result: computed,
      mode: test.mode as LevelTestMode,
      sampleHighlights: sampleHighlights.slice(0, 6),
      aiMode,
    });

    const totalDurationSec = Math.round(
      doneItems.reduce((sum, it) => sum + Number(it.duration_seconds || 0), 0),
    );
    const completedAt = new Date().toISOString();

    // Award points (idempotent per test; 7-day cooldown on Full bonus to avoid farming)
    let pointsAwarded = 0;
    try {
      const admin = createAdminClient();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { count: recentRewarded } = await admin
        .from("points_ledger")
        .select("id", { count: "exact", head: true })
        .eq("user_id", params.userId)
        .like("idempotency_key", "level_test:%")
        .gte("created_at", sevenDaysAgo);

      if ((recentRewarded ?? 0) === 0) {
        const basePts =
          test.mode === "full" ? POINTS_RULES.LEVEL_TEST_FULL : POINTS_RULES.LEVEL_TEST_QUICK;
        const primaryRes = await admin.rpc("award_points", {
          p_user_id: params.userId,
          p_amount: basePts,
          p_reason: "level_test_complete",
          p_ref_id: test.id,
          p_idempotency_key: `level_test:${test.id}`,
          p_apply_double_points: true,
        });
        let rpcRows = primaryRes.data;
        // Fallback to `session_complete` if `points_ledger_reason_check` has not been expanded yet
        if (primaryRes.error) {
          const fallbackRes = await admin.rpc("award_points", {
            p_user_id: params.userId,
            p_amount: basePts,
            p_reason: "session_complete",
            p_ref_id: test.id,
            p_idempotency_key: `level_test:${test.id}`,
            p_apply_double_points: true,
          });
          rpcRows = fallbackRes.data;
        }
        if (Array.isArray(rpcRows) && rpcRows[0]) {
          const row = rpcRows[0] as { awarded_amount?: number; duplicate_skipped?: boolean };
          if (!row.duplicate_skipped && typeof row.awarded_amount === "number") {
            pointsAwarded = row.awarded_amount;
          }
        }
      }
    } catch {
      // Non-fatal if service key isn't configured
    }

    // Persist completed Level Test
    const { error: updateError } = await supabase
      .from("level_tests")
      .update({
        status: "completed",
        overall_score: computed.overallScore,
        cefr_level: computed.placement.cefrLevel,
        cefr_sub_level: computed.placement.subLevel,
        band_progress_pct: computed.placement.bandProgressPct,
        points_to_next_level: computed.placement.pointsToNextLevel,
        next_cefr_level: computed.placement.nextCefrLevel,
        skill_scores: computed.skills as unknown as Json,
        metric_benchmarks: computed.metricBenchmarks as unknown as Json,
        equivalents: computed.equivalents as unknown as Json,
        coach_summary: coachSummary as unknown as Json,
        duration_seconds: totalDurationSec,
        points_awarded: pointsAwarded,
        completed_at: completedAt,
      })
      .eq("id", test.id)
      .eq("user_id", params.userId);

    if (updateError) {
      throw new Error(`Could not save Level Test results: ${updateError.message}`);
    }

    // Update profile verified badge automatically for Full tests (and for Quick if user has no verified level yet)
    const { data: profile } = await supabase
      .from("profiles")
      .select("verified_cefr_level, filler_words, long_pause_ms")
      .eq("id", params.userId)
      .maybeSingle();

    if (test.mode === "full" || !profile?.verified_cefr_level) {
      await supabase
        .from("profiles")
        .update({
          verified_cefr_level: computed.placement.cefrLevel as CefrLevel,
          verified_cefr_score: computed.overallScore,
          verified_cefr_at: completedAt,
        })
        .eq("id", params.userId);
    }

    // Sync discovered mistakes from Parts 3–5 into Fix Your Mistakes (non-blocking)
    try {
      const fillerWords =
        profile?.filler_words && profile.filler_words.length > 0
          ? profile.filler_words
          : [...DEFAULT_FILLER_WORDS];
      await syncLevelTestMistakes(
        supabase,
        params.userId,
        spontaneousItems,
        profile?.long_pause_ms ?? LONG_PAUSE_DEFAULT_MS,
        fillerWords,
      );
    } catch {
      // Never fail test completion if mistake sync hiccups
    }

    return {
      testId: test.id,
      computed,
      coachSummary,
      pointsAwarded,
    };
  } catch (err) {
    await supabase
      .from("level_tests")
      .update({ status: "in_progress" })
      .eq("id", test.id)
      .eq("user_id", params.userId);
    throw err;
  }
}
