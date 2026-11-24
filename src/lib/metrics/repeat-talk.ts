import type { MetricResultEntry } from "./index";
import { extractSpokenWords } from "./tokens";

export interface RepeatTalkRoundSnapshot {
  wpm: number;
  longPausesPerMin: number;
  fillersPerMin: number;
  transcript?: string | null;
  contentIdeas?: readonly string[] | null;
}

export interface ComputedRepeatTalkMetrics {
  rtWpmGain: number;
  rtPauseReduction: number;
  rtFillerReduction: number;
  rtContentRetention: number;
}

export interface SessionComparisonInput {
  wpm: number | null;
  longPausesPerMin: number | null;
  fillersPerMin: number | null;
  grammarScore: number | null;
  pronScore: number | null;
  structureScore: number | null;
  comfort: number | null;
  rtWpmGain: number | null;
}

export interface SessionComparisonRow {
  metricKey: string;
  label: string;
  unit: string;
  better: "up" | "down";
  baselineValue: number | null;
  currentValue: number | null;
  deltaAbs: number | null;
  deltaPct: number | null;
  improved: boolean | null;
}

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "then",
  "than",
  "so",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "from",
  "with",
  "by",
  "about",
  "as",
  "into",
  "through",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "will",
  "would",
  "can",
  "could",
  "should",
  "may",
  "might",
  "i",
  "you",
  "he",
  "she",
  "it",
  "we",
  "they",
  "me",
  "him",
  "her",
  "us",
  "them",
  "my",
  "your",
  "his",
  "its",
  "our",
  "their",
  "this",
  "that",
  "these",
  "those",
  "there",
  "here",
  "just",
  "very",
  "really",
  "also",
  "too",
  "not",
  "no",
  "yes",
  "up",
  "out",
  "all",
  "some",
  "more",
  "most",
  "like",
  "well",
]);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Fluency gain (`rt_wpm_gain`): `(wpm_rN - wpm_r1) / wpm_r1 * 100`.
 * Positive percentage = faster speaking in the final round (`docs/04_METRICS.md §4`).
 */
export function calculateRtWpmGain(firstRoundWpm: number, lastRoundWpm: number): number {
  if (!Number.isFinite(firstRoundWpm) || !Number.isFinite(lastRoundWpm) || firstRoundWpm <= 0) {
    return 0;
  }
  return round1(((lastRoundWpm - firstRoundWpm) / firstRoundWpm) * 100);
}

/**
 * Reduction formula for "lower is better" rates (`rt_pause_reduction`, `rt_filler_reduction`):
 * `(rate_r1 - rate_rN) / rate_r1 * 100`.
 * Positive percentage = fewer pauses/fillers per minute in the final round.
 */
export function calculateRateReduction(firstRoundRate: number, lastRoundRate: number): number {
  if (!Number.isFinite(firstRoundRate) || !Number.isFinite(lastRoundRate)) {
    return 0;
  }
  const r1 = Math.max(0, firstRoundRate);
  const rN = Math.max(0, lastRoundRate);
  if (r1 === 0) {
    return rN === 0 ? 0 : -100;
  }
  return round1(((r1 - rN) / r1) * 100);
}

function extractContentKeywords(text: string): Set<string> {
  const words = extractSpokenWords(text);
  const keywords = new Set<string>();
  for (const raw of words) {
    const clean = raw.toLowerCase().replace(/^'+|'+$/g, "");
    if (clean.length >= 3 && !STOPWORDS.has(clean)) {
      keywords.add(clean);
    }
  }
  return keywords;
}

/**
 * Pure deterministic fallback for `rt_content_retention` when AI retention scoring
 * is unavailable: measures what percentage of Round 1 idea units (or content keywords)
 * still appear in the final round transcript.
 */
export function estimateContentRetentionFallback(
  firstRoundIdeas: readonly string[] | null | undefined,
  firstRoundTranscript: string | null | undefined,
  lastRoundTranscript: string | null | undefined,
): number {
  const lastText = (lastRoundTranscript ?? "").trim();
  if (!lastText) return 0;

  const lastKeywords = extractContentKeywords(lastText);
  if (lastKeywords.size === 0) return 0;

  const cleanIdeas = (firstRoundIdeas ?? []).map((idea) => idea.trim()).filter(Boolean);

  if (cleanIdeas.length > 0) {
    let retainedCount = 0;
    let evaluableIdeas = 0;

    for (const idea of cleanIdeas) {
      const ideaKeywords = extractContentKeywords(idea);
      if (ideaKeywords.size === 0) continue;
      evaluableIdeas += 1;

      let matched = 0;
      for (const kw of ideaKeywords) {
        if (lastKeywords.has(kw)) {
          matched += 1;
        } else {
          // Prefix stem match (e.g. "travel" vs "traveling")
          const stem = kw.slice(0, Math.max(4, kw.length - 2));
          for (const candidate of lastKeywords) {
            if (candidate.startsWith(stem) || kw.startsWith(candidate.slice(0, 4))) {
              matched += 1;
              break;
            }
          }
        }
      }

      const overlapRatio = matched / ideaKeywords.size;
      if (overlapRatio >= 0.35) {
        retainedCount += 1;
      }
    }

    if (evaluableIdeas > 0) {
      return round1(Math.min(100, Math.max(0, (retainedCount / evaluableIdeas) * 100)));
    }
  }

  // Fallback to Round 1 transcript content-word overlap
  const firstKeywords = extractContentKeywords(firstRoundTranscript ?? "");
  if (firstKeywords.size === 0) return 0;

  let overlap = 0;
  for (const kw of firstKeywords) {
    if (lastKeywords.has(kw)) overlap += 1;
  }
  return round1(Math.min(100, Math.max(0, (overlap / firstKeywords.size) * 100)));
}

/**
 * Computes all 4 session-level Repeat Talk metrics (`docs/04_METRICS.md §4`)
 * comparing Round 1 against the final round.
 */
export function calculateRepeatTalkMetrics(
  firstRound: RepeatTalkRoundSnapshot,
  lastRound: RepeatTalkRoundSnapshot,
  aiContentRetentionScore?: number | null,
): ComputedRepeatTalkMetrics {
  const rtWpmGain = calculateRtWpmGain(firstRound.wpm, lastRound.wpm);
  const rtPauseReduction = calculateRateReduction(
    firstRound.longPausesPerMin,
    lastRound.longPausesPerMin,
  );
  const rtFillerReduction = calculateRateReduction(
    firstRound.fillersPerMin,
    lastRound.fillersPerMin,
  );

  const hasValidAiRetention =
    typeof aiContentRetentionScore === "number" && Number.isFinite(aiContentRetentionScore);

  const rtContentRetention = hasValidAiRetention
    ? round1(Math.max(0, Math.min(100, aiContentRetentionScore)))
    : estimateContentRetentionFallback(
        firstRound.contentIdeas,
        firstRound.transcript,
        lastRound.transcript,
      );

  return {
    rtWpmGain,
    rtPauseReduction,
    rtFillerReduction,
    rtContentRetention,
  };
}

export function toRepeatTalkMetricEntries(
  metrics: ComputedRepeatTalkMetrics,
): MetricResultEntry[] {
  return [
    { metric_key: "rt_wpm_gain", value: metrics.rtWpmGain },
    { metric_key: "rt_pause_reduction", value: metrics.rtPauseReduction },
    { metric_key: "rt_filler_reduction", value: metrics.rtFillerReduction },
    { metric_key: "rt_content_retention", value: metrics.rtContentRetention },
  ];
}

const COMPARISON_SPECS: ReadonlyArray<{
  key: keyof SessionComparisonInput;
  metricKey: string;
  label: string;
  unit: string;
  better: "up" | "down";
}> = [
  { key: "wpm", metricKey: "wpm", label: "Words per minute", unit: "WPM", better: "up" },
  {
    key: "longPausesPerMin",
    metricKey: "long_pauses_per_min",
    label: "Long pauses / min",
    unit: "/ min",
    better: "down",
  },
  {
    key: "fillersPerMin",
    metricKey: "fillers_per_min",
    label: "Fillers / min",
    unit: "/ min",
    better: "down",
  },
  {
    key: "rtWpmGain",
    metricKey: "rt_wpm_gain",
    label: "Round fluency gain",
    unit: "%",
    better: "up",
  },
  {
    key: "grammarScore",
    metricKey: "grammar_score",
    label: "Grammar",
    unit: "/ 100",
    better: "up",
  },
  {
    key: "pronScore",
    metricKey: "pron_score",
    label: "Pronunciation",
    unit: "/ 100",
    better: "up",
  },
  {
    key: "structureScore",
    metricKey: "structure_score",
    label: "Sentence structure",
    unit: "/ 100",
    better: "up",
  },
  { key: "comfort", metricKey: "comfort", label: "Comfort", unit: "/ 5", better: "up" },
];

/**
 * Pure side-by-side comparator for Repeat Talk "Retest myself" comparisons.
 */
export function compareRepeatTalkSessions(
  current: SessionComparisonInput,
  baseline: SessionComparisonInput,
): SessionComparisonRow[] {
  return COMPARISON_SPECS.map((spec) => {
    const baseVal = baseline[spec.key];
    const currVal = current[spec.key];

    if (baseVal === null || currVal === null) {
      return {
        metricKey: spec.metricKey,
        label: spec.label,
        unit: spec.unit,
        better: spec.better,
        baselineValue: baseVal,
        currentValue: currVal,
        deltaAbs: null,
        deltaPct: null,
        improved: null,
      };
    }

    const deltaAbs = round1(currVal - baseVal);
    const deltaPct =
      Math.abs(baseVal) > 0.001 ? round1(((currVal - baseVal) / Math.abs(baseVal)) * 100) : null;
    const improved =
      deltaAbs === 0 ? null : spec.better === "up" ? deltaAbs > 0 : deltaAbs < 0;

    return {
      metricKey: spec.metricKey,
      label: spec.label,
      unit: spec.unit,
      better: spec.better,
      baselineValue: round1(baseVal),
      currentValue: round1(currVal),
      deltaAbs,
      deltaPct,
      improved,
    };
  });
}
