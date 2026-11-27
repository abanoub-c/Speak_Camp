import type {
  AiAnalysisPayload,
  PauseSegment,
  PronunciationResult,
  WordTiming,
} from "@/types/domain";
import { LONG_PAUSE_DEFAULT_MS } from "@/types/domain";
import { calculateFillerMetrics, type ResolvedFillerMatch } from "./fillers";
import { calculateGrammarMetrics } from "./grammar";
import { calculateMattr } from "./lexical";
import { calculateMeanLengthOfRun } from "./mlr";
import { calculatePauseMetrics, fusePausesWithWordTimings } from "./pauses";
import { calculateStructureMetrics } from "./structure";
import { countSpokenWords, extractSpokenWords } from "./tokens";
import {
  calculateArticulationRate,
  calculatePhonationRatio,
  calculateWpm,
} from "./wpm";

export interface ComputeRecordingMetricsInput {
  transcript: string;
  trimmedDurationSec: number;
  pauses: readonly PauseSegment[];
  words?: readonly WordTiming[] | null;
  analysis: AiAnalysisPayload;
  pronunciation: PronunciationResult;
  longPauseMs?: number;
  userFillerWords?: readonly string[];
}

export interface ComputedRecordingMetrics {
  // Core metrics
  wordCount: number;
  wpm: number;
  longPauses: number;
  longPausesPerMin: number;
  fillers: number;
  fillersPerMin: number;
  fillerRatio: number;
  structureScore: number;
  avgSentenceLength: number;
  complexSentenceRatio: number;
  pronScore: number;
  pronAccuracy: number;
  pronFluency: number;
  pronProsody: number;
  grammarScore: number;
  grammarErrors: number;
  errorsPer100Words: number;
  errorFreeClauseRatio: number;

  // Extended metrics
  articulationRate: number;
  phonationRatio: number;
  mlr: number;
  meanPauseMs: number;
  pauseTimeRatio: number;
  speakingTimeSec: number;
  repairsPerMin: number;
  lexicalDiversity: number;
  vocabLevel: number;
  wordsPerClause: number;
  coherenceScore: number;
  linkersCount: number;

  // Matched spans & fused timeline metadata
  fillerMatches: ResolvedFillerMatch[];
  effectivePauses: PauseSegment[];
  trimmedDurationSec: number;
  pauseSource: "word_vad_fused" | "vad";
}

export interface MetricResultEntry {
  metric_key: string;
  value: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure aggregator computing every core & extended metric from `docs/04_METRICS.md`.
 */
export function computeRecordingMetrics(
  input: ComputeRecordingMetricsInput,
): ComputedRecordingMetrics {
  const spokenWords = extractSpokenWords(input.transcript);
  const wordCount = spokenWords.length || countSpokenWords(input.transcript);
  const rawDurationSec = Math.max(0, input.trimmedDurationSec);
  const fusedTimeline = fusePausesWithWordTimings(input.pauses, input.words, rawDurationSec);
  const durationSec = fusedTimeline.trimmedDurationSec;
  const durationMin = durationSec / 60;

  const pauseMetrics = calculatePauseMetrics(
    fusedTimeline.pauses,
    durationSec,
    input.longPauseMs ?? LONG_PAUSE_DEFAULT_MS,
  );

  const wpm = calculateWpm(wordCount, durationSec);
  const articulationRate = calculateArticulationRate(wordCount, pauseMetrics.speakingTimeSec);
  const phonationRatio = calculatePhonationRatio(pauseMetrics.speakingTimeSec, durationSec);
  const mlr = calculateMeanLengthOfRun(wordCount, fusedTimeline.pauses, input.words);

  const fillerMetrics = calculateFillerMetrics({
    transcript: input.transcript,
    durationSec,
    wordCount,
    userFillerWords: input.userFillerWords,
    aiFillers: input.analysis.fillers,
  });

  const structureMetrics = calculateStructureMetrics(input.analysis.sentences);
  const grammarMetrics = calculateGrammarMetrics(
    input.analysis.grammarErrors,
    wordCount,
    structureMetrics.totalClauses,
  );

  const lexicalDiversity = calculateMattr(spokenWords);
  const repairsPerMin =
    durationMin > 0 ? round2(input.analysis.repairs.length / durationMin) : 0;

  const rawVocab = input.analysis.vocabulary.b2PlusRatio;
  const vocabLevel = round1(
    Math.max(0, Math.min(100, rawVocab <= 1 ? rawVocab * 100 : rawVocab)),
  );
  const coherenceScore = round1(
    Math.max(0, Math.min(100, input.analysis.coherence.score)),
  );
  const linkersCount = input.analysis.linkers.length;

  return {
    wordCount,
    wpm,
    longPauses: pauseMetrics.longPauses,
    longPausesPerMin: pauseMetrics.longPausesPerMin,
    fillers: fillerMetrics.fillers,
    fillersPerMin: fillerMetrics.fillersPerMin,
    fillerRatio: fillerMetrics.fillerRatio,
    structureScore: structureMetrics.structureScore,
    avgSentenceLength: structureMetrics.avgSentenceLength,
    complexSentenceRatio: structureMetrics.complexSentenceRatio,
    pronScore: round1(Math.max(0, Math.min(100, input.pronunciation.pronScore))),
    pronAccuracy: round1(Math.max(0, Math.min(100, input.pronunciation.pronAccuracy))),
    pronFluency: round1(Math.max(0, Math.min(100, input.pronunciation.pronFluency))),
    pronProsody: round1(Math.max(0, Math.min(100, input.pronunciation.pronProsody))),
    grammarScore: grammarMetrics.grammarScore,
    grammarErrors: grammarMetrics.grammarErrors,
    errorsPer100Words: grammarMetrics.errorsPer100Words,
    errorFreeClauseRatio: grammarMetrics.errorFreeClauseRatio,
    articulationRate,
    phonationRatio,
    mlr,
    meanPauseMs: pauseMetrics.meanPauseMs,
    pauseTimeRatio: pauseMetrics.pauseTimeRatio,
    speakingTimeSec: pauseMetrics.speakingTimeSec,
    repairsPerMin,
    lexicalDiversity,
    vocabLevel,
    wordsPerClause: structureMetrics.wordsPerClause,
    coherenceScore,
    linkersCount,
    fillerMatches: fillerMetrics.matches,
    effectivePauses: fusedTimeline.pauses,
    trimmedDurationSec: durationSec,
    pauseSource: fusedTimeline.source,
  };
}

/**
 * Converts `ComputedRecordingMetrics` into long-format rows for `public.metric_results`.
 */
export function toMetricResultEntries(metrics: ComputedRecordingMetrics): MetricResultEntry[] {
  return [
    { metric_key: "wpm", value: metrics.wpm },
    { metric_key: "long_pauses", value: metrics.longPauses },
    { metric_key: "long_pauses_per_min", value: metrics.longPausesPerMin },
    { metric_key: "fillers", value: metrics.fillers },
    { metric_key: "fillers_per_min", value: metrics.fillersPerMin },
    { metric_key: "filler_ratio", value: metrics.fillerRatio },
    { metric_key: "structure_score", value: metrics.structureScore },
    { metric_key: "avg_sentence_length", value: metrics.avgSentenceLength },
    { metric_key: "complex_sentence_ratio", value: metrics.complexSentenceRatio },
    { metric_key: "pron_score", value: metrics.pronScore },
    { metric_key: "pron_accuracy", value: metrics.pronAccuracy },
    { metric_key: "pron_fluency", value: metrics.pronFluency },
    { metric_key: "pron_prosody", value: metrics.pronProsody },
    { metric_key: "grammar_score", value: metrics.grammarScore },
    { metric_key: "grammar_errors", value: metrics.grammarErrors },
    { metric_key: "error_free_clause_ratio", value: metrics.errorFreeClauseRatio },
    { metric_key: "articulation_rate", value: metrics.articulationRate },
    { metric_key: "phonation_ratio", value: metrics.phonationRatio },
    { metric_key: "mlr", value: metrics.mlr },
    { metric_key: "mean_pause_ms", value: metrics.meanPauseMs },
    { metric_key: "pause_time_ratio", value: metrics.pauseTimeRatio },
    { metric_key: "repairs_per_min", value: metrics.repairsPerMin },
    { metric_key: "lexical_diversity", value: metrics.lexicalDiversity },
    { metric_key: "vocab_level", value: metrics.vocabLevel },
    { metric_key: "words_per_clause", value: metrics.wordsPerClause },
    { metric_key: "coherence_score", value: metrics.coherenceScore },
    { metric_key: "linkers_count", value: metrics.linkersCount },
  ];
}

export {
  calculateShadowingAlignment,
  type ShadowingAlignmentMetrics,
} from "./alignment";
export * from "./cefr-scoring";
export * from "./fillers";
export * from "./grammar";
export * from "./lexical";
export * from "./mlr";
export * from "./pauses";
export * from "./repeat-talk";
export * from "./structure";
export * from "./tokens";
export * from "./wpm";
