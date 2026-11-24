import type { AnalyzedSentence, SentenceType } from "@/types/domain";
import { countSpokenWords } from "./tokens";

export interface StructureMetrics {
  structureScore: number;
  avgSentenceLength: number;
  complexSentenceRatio: number;
  wordsPerClause: number;
  totalClauses: number;
}

const VALID_VARIETY_TYPES = new Set<SentenceType>([
  "simple",
  "compound",
  "complex",
  "compound_complex",
]);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Mean sentence length appropriateness (0..1):
 * - Ideal conversational range: 10–20 words -> 1.0
 * - Linear falloff from 10 down to 0 words -> `mean / 10`
 * - Linear falloff from 20 up to 40 words -> `max(0, 1 - (mean - 20) / 20)`
 */
export function calculateLengthAppropriateness(avgSentenceLength: number): number {
  if (avgSentenceLength <= 0) return 0;
  if (avgSentenceLength >= 10 && avgSentenceLength <= 20) return 1;
  if (avgSentenceLength < 10) return Math.max(0, avgSentenceLength / 10);
  return Math.max(0, 1 - (avgSentenceLength - 20) / 20);
}

/**
 * Sentence structure score per `docs/04_METRICS.md §2`:
 * `40 * variety (distinct valid types / 4, capped 1)`
 * `+ 30 * (1 - (fragments + run-ons) / sentences)`
 * `+ 30 * lengthAppropriateness`
 */
export function calculateStructureMetrics(
  sentences: readonly AnalyzedSentence[],
): StructureMetrics {
  if (sentences.length === 0) {
    return {
      structureScore: 0,
      avgSentenceLength: 0,
      complexSentenceRatio: 0,
      wordsPerClause: 0,
      totalClauses: 0,
    };
  }

  const distinctTypes = new Set<SentenceType>();
  let flawedCount = 0;
  let complexCount = 0;
  let totalWords = 0;
  let totalClauses = 0;

  for (const s of sentences) {
    if (VALID_VARIETY_TYPES.has(s.type)) {
      distinctTypes.add(s.type);
    }
    if (s.type === "fragment" || s.type === "run_on") {
      flawedCount += 1;
    }
    if (s.type === "complex" || s.type === "compound_complex") {
      complexCount += 1;
    }
    totalWords += countSpokenWords(s.text);
    totalClauses += Math.max(1, Math.round(s.clauses || 1));
  }

  const variety = Math.min(1, distinctTypes.size / 4);
  const wellFormedRatio = Math.max(0, 1 - flawedCount / sentences.length);
  const avgSentenceLength = totalWords / sentences.length;
  const lengthScore = calculateLengthAppropriateness(avgSentenceLength);

  const structureScore = 40 * variety + 30 * wellFormedRatio + 30 * lengthScore;
  const complexSentenceRatio = (complexCount / sentences.length) * 100;
  const wordsPerClause = totalClauses > 0 ? totalWords / totalClauses : 0;

  return {
    structureScore: round1(Math.max(0, Math.min(100, structureScore))),
    avgSentenceLength: round1(avgSentenceLength),
    complexSentenceRatio: round1(complexSentenceRatio),
    wordsPerClause: round1(wordsPerClause),
    totalClauses,
  };
}
