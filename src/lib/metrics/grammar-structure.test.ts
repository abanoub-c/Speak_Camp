import { describe, expect, it } from "vitest";
import type { AnalyzedSentence, GrammarErrorItem } from "@/types/domain";
import { calculateGrammarMetrics } from "./grammar";
import { calculateLengthAppropriateness, calculateStructureMetrics } from "./structure";

describe("lib/metrics/grammar & structure", () => {
  it("calculates grammar score = max(0, 100 - 8 * errors_per_100w)", () => {
    const errors: GrammarErrorItem[] = [
      {
        original: "he go",
        correction: "he goes",
        category: "subject-verb agreement",
        explanation: "Use third-person singular -es.",
      },
      {
        original: "a apple",
        correction: "an apple",
        category: "articles",
        explanation: "Use 'an' before vowel sounds.",
      },
    ];

    // 2 errors in 100 words -> 2 per 100w -> 100 - 16 = 84
    const res = calculateGrammarMetrics(errors, 100, 10);
    expect(res.grammarErrors).toBe(2);
    expect(res.errorsPer100Words).toBe(2);
    expect(res.grammarScore).toBe(84);
    expect(res.errorFreeClauseRatio).toBe(80);
  });

  it("clamps grammar score at 0 for dense errors", () => {
    const manyErrors: GrammarErrorItem[] = Array.from({ length: 15 }, (_, i) => ({
      original: `err${i}`,
      correction: `fix${i}`,
      category: "tense",
      explanation: "Fix tense.",
    }));
    const res = calculateGrammarMetrics(manyErrors, 50, 5);
    expect(res.grammarScore).toBe(0);
    expect(res.errorFreeClauseRatio).toBe(0);
  });

  it("calculates structure score with ideal variety, well-formedness, and 10–20 word length", () => {
    const sentences: AnalyzedSentence[] = [
      {
        text: "Every morning I brew fresh coffee and review my daily speaking plan carefully.",
        type: "simple",
        clauses: 1,
      },
      {
        text: "I usually walk to the park, and I listen to an English podcast along the way.",
        type: "compound",
        clauses: 2,
      },
      {
        text: "Although speaking fast feels nervous at first, daily practice builds calm confidence.",
        type: "complex",
        clauses: 2,
      },
      {
        text: "When I finish my session, I check the transcript, and I note one pattern to improve.",
        type: "compound_complex",
        clauses: 3,
      },
    ];

    const res = calculateStructureMetrics(sentences);
    // 4 distinct valid types -> 40, 0 fragments/run-ons -> 30, avg length ~14.75 words (in 10–20) -> 30 => 100
    expect(res.structureScore).toBe(100);
    expect(res.complexSentenceRatio).toBe(50);
    expect(res.totalClauses).toBe(8);
    expect(res.avgSentenceLength).toBeGreaterThanOrEqual(10);
    expect(res.avgSentenceLength).toBeLessThanOrEqual(20);
  });

  it("penalizes fragments, run-ons, and overly short or long sentences", () => {
    expect(calculateLengthAppropriateness(5)).toBe(0.5);
    expect(calculateLengthAppropriateness(15)).toBe(1);
    expect(calculateLengthAppropriateness(30)).toBe(0.5);
    expect(calculateLengthAppropriateness(45)).toBe(0);

    const flawed: AnalyzedSentence[] = [
      { text: "Very good.", type: "fragment", clauses: 1 },
      { text: "And then went home.", type: "fragment", clauses: 1 },
    ];
    const res = calculateStructureMetrics(flawed);
    expect(res.structureScore).toBeLessThan(15);
  });
});
