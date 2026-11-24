import { describe, expect, it } from "vitest";
import {
  calculateRepeatTalkMetrics,
  calculateShadowingAlignment,
} from "./alignment";

describe("lib/metrics/alignment (Repeat Talk & Shadowing)", () => {
  it("computes Repeat Talk fluency gain, pause/filler reduction, and content retention", () => {
    const res = calculateRepeatTalkMetrics(
      {
        wpm: 100,
        longPausesPerMin: 4,
        fillersPerMin: 5,
        contentIdeas: [
          "visited Tokyo last summer",
          "tried fresh ramen near Shibuya",
          "missed the last train back",
        ],
      },
      {
        wpm: 125,
        longPausesPerMin: 2,
        fillersPerMin: 3,
        contentIdeas: [
          "visited Tokyo during last summer",
          "tried fresh ramen near Shibuya",
        ],
      },
    );

    expect(res.rtWpmGain).toBe(25);
    expect(res.rtPauseReduction).toBe(50);
    expect(res.rtFillerReduction).toBe(40);
    expect(res.rtContentRetention).toBeCloseTo(66.7, 1);
  });

  it("computes Shadowing Levenshtein accuracy, completeness, and pace match", () => {
    const ref = "The quick brown fox jumps over the lazy dog";
    const hyp = "The quick red fox jumps over lazy dog"; // 1 sub (brown->red), 1 del (the) out of 9 words

    const res = calculateShadowingAlignment(ref, hyp, { userWpm: 135, refWpm: 150 });
    expect(res.referenceWordCount).toBe(9);
    expect(res.substitutions).toBe(1);
    expect(res.deletions).toBe(1);
    expect(res.insertions).toBe(0);
    expect(res.matches).toBe(7);
    expect(res.shadowAccuracy).toBeCloseTo(77.8, 1);
    expect(res.shadowCompleteness).toBeCloseTo(77.8, 1);
    expect(res.shadowPaceMatch).toBe(90);
  });

  it("returns 100% accuracy for an exact shadowing match", () => {
    const res = calculateShadowingAlignment("Speak clearly every day!", "speak clearly every day");
    expect(res.shadowAccuracy).toBe(100);
    expect(res.shadowCompleteness).toBe(100);
  });
});
