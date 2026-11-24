import { extractSpokenWords } from "./tokens";

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface RepeatTalkRoundSnapshot {
  wpm: number;
  longPausesPerMin: number;
  fillersPerMin: number;
  contentIdeas?: readonly string[];
}

export interface RepeatTalkDeltaMetrics {
  /** `(wpm_rN - wpm_r1) / wpm_r1 * 100` (higher is better). */
  rtWpmGain: number;
  /** `(lpm_r1 - lpm_rN) / lpm_r1 * 100` (higher = greater reduction). */
  rtPauseReduction: number;
  /** `(fpm_r1 - fpm_rN) / fpm_r1 * 100` (higher = greater reduction). */
  rtFillerReduction: number;
  /** `% of idea units from round 1 still present in final round` (0–100). */
  rtContentRetention: number | null;
}

/**
 * Repeat Talk (4/3/2) cross-round formulas per `docs/04_METRICS.md §4`.
 */
export function calculateRepeatTalkMetrics(
  firstRound: RepeatTalkRoundSnapshot,
  lastRound: RepeatTalkRoundSnapshot,
  aiContentRetentionPct?: number | null,
): RepeatTalkDeltaMetrics {
  const rtWpmGain =
    firstRound.wpm > 0
      ? round1(((lastRound.wpm - firstRound.wpm) / firstRound.wpm) * 100)
      : 0;

  const rtPauseReduction =
    firstRound.longPausesPerMin > 0
      ? round1(
          ((firstRound.longPausesPerMin - lastRound.longPausesPerMin) /
            firstRound.longPausesPerMin) *
            100,
        )
      : lastRound.longPausesPerMin === 0
        ? 0
        : -100;

  const rtFillerReduction =
    firstRound.fillersPerMin > 0
      ? round1(
          ((firstRound.fillersPerMin - lastRound.fillersPerMin) / firstRound.fillersPerMin) *
            100,
        )
      : lastRound.fillersPerMin === 0
        ? 0
        : -100;

  let rtContentRetention: number | null =
    typeof aiContentRetentionPct === "number" && Number.isFinite(aiContentRetentionPct)
      ? round1(Math.max(0, Math.min(100, aiContentRetentionPct)))
      : null;

  // Deterministic lexical-overlap fallback if contentIdeas arrays were provided without an AI score.
  if (
    rtContentRetention === null &&
    firstRound.contentIdeas &&
    firstRound.contentIdeas.length > 0 &&
    lastRound.contentIdeas
  ) {
    const lastIdeaTokens = lastRound.contentIdeas.map((idea) => new Set(extractSpokenWords(idea)));
    let retained = 0;
    for (const r1Idea of firstRound.contentIdeas) {
      const r1Tokens = extractSpokenWords(r1Idea);
      if (r1Tokens.length === 0) continue;
      const matched = lastIdeaTokens.some((set) => {
        const overlap = r1Tokens.filter((t) => set.has(t)).length;
        return overlap / r1Tokens.length >= 0.4;
      });
      if (matched) retained += 1;
    }
    rtContentRetention = round1((retained / firstRound.contentIdeas.length) * 100);
  }

  return {
    rtWpmGain,
    rtPauseReduction,
    rtFillerReduction,
    rtContentRetention,
  };
}

export interface ShadowingAlignmentMetrics {
  /** Word Accuracy Rate: `max(0, 1 - WER) * 100` where `WER = (S + D + I) / N`. */
  shadowAccuracy: number;
  /** Completeness: `matches / N * 100`. */
  shadowCompleteness: number;
  /** Pace match: `max(0, 100 - |userWPM - refWPM| / refWPM * 100)`. */
  shadowPaceMatch: number | null;
  substitutions: number;
  deletions: number;
  insertions: number;
  matches: number;
  referenceWordCount: number;
}

/**
 * Shadowing alignment via word-level Levenshtein distance (`docs/04_METRICS.md §5`).
 */
export function calculateShadowingAlignment(
  referenceTranscript: string,
  userTranscript: string,
  pace?: { userWpm: number; refWpm: number },
): ShadowingAlignmentMetrics {
  const ref = extractSpokenWords(referenceTranscript);
  const hyp = extractSpokenWords(userTranscript);
  const n = ref.length;
  const m = hyp.length;

  const shadowPaceMatch =
    pace && pace.refWpm > 0
      ? round1(Math.max(0, 100 - (Math.abs(pace.userWpm - pace.refWpm) / pace.refWpm) * 100))
      : null;

  if (n === 0) {
    return {
      shadowAccuracy: 0,
      shadowCompleteness: 0,
      shadowPaceMatch,
      substitutions: 0,
      deletions: 0,
      insertions: m,
      matches: 0,
      referenceWordCount: 0,
    };
  }

  // DP edit-distance table tracking S, D, I backpointers.
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const op: ("M" | "S" | "D" | "I")[][] = Array.from({ length: n + 1 }, () =>
    new Array<"M" | "S" | "D" | "I">(m + 1).fill("M"),
  );

  for (let i = 1; i <= n; i++) {
    dp[i]![0] = i;
    op[i]![0] = "D";
  }
  for (let j = 1; j <= m; j++) {
    dp[0]![j] = j;
    op[0]![j] = "I";
  }

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = ref[i - 1] === hyp[j - 1];
      const subCost = dp[i - 1]![j - 1]! + (same ? 0 : 1);
      const delCost = dp[i - 1]![j]! + 1;
      const insCost = dp[i]![j - 1]! + 1;

      if (subCost <= delCost && subCost <= insCost) {
        dp[i]![j] = subCost;
        op[i]![j] = same ? "M" : "S";
      } else if (delCost <= insCost) {
        dp[i]![j] = delCost;
        op[i]![j] = "D";
      } else {
        dp[i]![j] = insCost;
        op[i]![j] = "I";
      }
    }
  }

  let i = n;
  let j = m;
  let matches = 0;
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;

  while (i > 0 || j > 0) {
    const action = op[i]![j]!;
    if (action === "M") {
      matches += 1;
      i -= 1;
      j -= 1;
    } else if (action === "S") {
      substitutions += 1;
      i -= 1;
      j -= 1;
    } else if (action === "D") {
      deletions += 1;
      i -= 1;
    } else {
      insertions += 1;
      j -= 1;
    }
  }

  const wer = (substitutions + deletions + insertions) / n;
  const shadowAccuracy = round1(Math.max(0, (1 - wer) * 100));
  const shadowCompleteness = round1(Math.max(0, Math.min(100, (matches / n) * 100)));

  return {
    shadowAccuracy,
    shadowCompleteness,
    shadowPaceMatch,
    substitutions,
    deletions,
    insertions,
    matches,
    referenceWordCount: n,
  };
}
