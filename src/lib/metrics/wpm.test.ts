import { describe, expect, it } from "vitest";
import { countSpokenWords, extractSpokenWords } from "./tokens";
import {
  calculateArticulationRate,
  calculatePhonationRatio,
  calculateWpm,
} from "./wpm";

describe("lib/metrics/tokens & wpm", () => {
  it("counts contractions as 1 word and excludes strict hesitation fillers", () => {
    const transcript = "Um, I'm pretty sure we don't need, uh, extra bags, hmm, today.";
    expect(extractSpokenWords(transcript)).toEqual([
      "i'm",
      "pretty",
      "sure",
      "we",
      "don't",
      "need",
      "extra",
      "bags",
      "today",
    ]);
    expect(countSpokenWords(transcript)).toBe(9);
  });

  it("computes WPM, articulation rate, and phonation time ratio", () => {
    expect(calculateWpm(120, 60)).toBe(120);
    expect(calculateWpm(90, 45)).toBe(120);
    expect(calculateWpm(0, 60)).toBe(0);
    expect(calculateWpm(100, 0)).toBe(0);

    expect(calculateArticulationRate(120, 48)).toBe(150);
    expect(calculatePhonationRatio(48, 60)).toBe(80);
    expect(calculatePhonationRatio(70, 60)).toBe(100);
  });
});
