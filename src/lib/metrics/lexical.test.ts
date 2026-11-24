import { describe, expect, it } from "vitest";
import { calculateMattr } from "./lexical";
import { calculateMeanLengthOfRun } from "./mlr";

describe("lib/metrics/lexical & mlr", () => {
  it("falls back to simple TTR when transcript has fewer than 50 words", () => {
    // 8 words, 6 unique ("the" repeated twice, "cat" repeated twice) -> 6/8 * 100 = 75
    const ttr = calculateMattr("the cat saw the cat on a mat");
    expect(ttr).toBe(75);
  });

  it("computes sliding 50-word MATTR accurately", () => {
    // 60 completely unique words -> 100%
    const unique60 = Array.from({ length: 60 }, (_, i) => `word${i}`);
    expect(calculateMattr(unique60, 50)).toBe(100);

    // 100 identical words -> 1 unique per 50-word window = 2%
    const same100 = Array.from({ length: 100 }, () => "hello");
    expect(calculateMattr(same100, 50)).toBe(2);
  });

  it("computes MLR from pauses when word timestamps are absent", () => {
    const pauses = [
      { start: 3.0, end: 3.6 },
      { start: 8.0, end: 9.2 },
    ];
    // 24 words across 3 runs -> 8 words/run
    expect(calculateMeanLengthOfRun(24, pauses)).toBe(8);
  });

  it("computes MLR from word timestamps when available", () => {
    const words = [
      { w: "I", start: 0.0, end: 0.1 },
      { w: "went", start: 0.15, end: 0.3 },
      { w: "home", start: 0.35, end: 0.5 },
      // 0.6s pause
      { w: "and", start: 1.1, end: 1.2 },
      { w: "cooked", start: 1.25, end: 1.5 },
      { w: "pasta", start: 1.55, end: 1.8 },
      { w: "tonight", start: 1.85, end: 2.1 },
    ];
    // Runs: 3 words, 4 words -> average 3.5
    expect(calculateMeanLengthOfRun(7, [], words)).toBe(3.5);
  });
});
