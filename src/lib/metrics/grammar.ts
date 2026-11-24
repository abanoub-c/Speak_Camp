import type { GrammarErrorItem } from "@/types/domain";

export interface GrammarMetrics {
  grammarErrors: number;
  errorsPer100Words: number;
  grammarScore: number;
  errorFreeClauseRatio: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Grammar score per `docs/04_METRICS.md §2`:
 * - `errors_per_100w = errors / wordCount * 100`
 * - `grammar_score = max(0, 100 - 8 * errors_per_100w)`
 * - `error_free_clause_ratio = max(0, (totalClauses - errors) / totalClauses) * 100`
 */
export function calculateGrammarMetrics(
  grammarErrors: readonly GrammarErrorItem[],
  wordCount: number,
  totalClauses = 0,
): GrammarMetrics {
  const errorCount = grammarErrors.length;
  if (wordCount <= 0) {
    return {
      grammarErrors: errorCount,
      errorsPer100Words: 0,
      grammarScore: 0,
      errorFreeClauseRatio: 0,
    };
  }

  const errorsPer100Words = (errorCount / wordCount) * 100;
  const grammarScore = Math.max(0, Math.min(100, 100 - 8 * errorsPer100Words));

  const effectiveClauses = totalClauses > 0 ? totalClauses : Math.max(1, Math.round(wordCount / 8));
  const errorFreeClauses = Math.max(0, effectiveClauses - errorCount);
  const errorFreeClauseRatio = (errorFreeClauses / effectiveClauses) * 100;

  return {
    grammarErrors: errorCount,
    errorsPer100Words: round1(errorsPer100Words),
    grammarScore: round1(grammarScore),
    errorFreeClauseRatio: round1(errorFreeClauseRatio),
  };
}
