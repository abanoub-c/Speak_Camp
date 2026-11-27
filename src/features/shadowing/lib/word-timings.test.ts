import { describe, expect, it } from "vitest";
import {
  alignScriptWithSttWords,
  buildAiClipWordTimings,
  findActiveWordIndex,
  groupTimingsBySentence,
  splitScriptIntoSentences,
} from "./word-timings";

describe("AI clip word timings", () => {
  it("splits scripts cleanly into sentences", () => {
    const sentences = splitScriptIntoSentences("Hello there! How are you? I am ready to practice.");
    expect(sentences).toEqual(["Hello there!", "How are you?", "I am ready to practice."]);
  });

  it("distributes monotonic word timings across exact clip duration", () => {
    const script = "Good morning, everyone. Today we are practicing clear English rhythm.";
    const timings = buildAiClipWordTimings(script, 10);

    expect(timings.length).toBe(10);
    expect(timings[0]!.start).toBeGreaterThanOrEqual(0);
    expect(timings[timings.length - 1]!.end).toBeCloseTo(10, 1);

    for (let i = 1; i < timings.length; i++) {
      expect(timings[i]!.start).toBeGreaterThanOrEqual(timings[i - 1]!.start);
    }

    const groups = groupTimingsBySentence(timings);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.text).toBe("Good morning, everyone.");
    expect(groups[1]!.text).toBe("Today we are practicing clear English rhythm.");
  });

  it("locates active word index accurately during playback", () => {
    const timings = buildAiClipWordTimings("One two three. Four five.", 5);
    expect(findActiveWordIndex(timings, 0.2)).toBe(0);
    expect(findActiveWordIndex(timings, 4.9)).toBe(timings.length - 1);
  });

  it("aligns punctuated scripts to real STT word timestamps with interpolation for minor mismatches", () => {
    const script = "Good morning, everyone! Today we practice speaking.";
    const sttWords = [
      { w: "Good", start: 0.12, end: 0.36 },
      { w: "morning", start: 0.38, end: 0.82 },
      { w: "everyone", start: 0.9, end: 1.48 },
      // Notice a real 0.7s pause between sentences that heuristics would miss!
      { w: "Today", start: 2.2, end: 2.55 },
      { w: "we", start: 2.58, end: 2.72 },
      // Simulate a slightly missed word "practice" -> should interpolate cleanly
      { w: "speaking", start: 3.3, end: 3.9 },
    ];

    const aligned = alignScriptWithSttWords(script, sttWords, 4.5);
    expect(aligned.exact).toBe(true);
    expect(aligned.timings).toHaveLength(7);
    expect(aligned.timings[0]!.w).toBe("Good");
    expect(aligned.timings[0]!.start).toBe(0.12);
    expect(aligned.timings[2]!.w).toBe("everyone!");
    expect(aligned.timings[2]!.sentenceIndex).toBe(0);
    expect(aligned.timings[3]!.w).toBe("Today");
    expect(aligned.timings[3]!.start).toBe(2.2);
    expect(aligned.timings[3]!.sentenceIndex).toBe(1);
    // Interpolated "practice" sits cleanly between "we" (2.72) and "speaking" (3.3)
    expect(aligned.timings[5]!.w).toBe("practice");
    expect(aligned.timings[5]!.start).toBeGreaterThanOrEqual(2.72);
    expect(aligned.timings[5]!.end).toBeLessThanOrEqual(3.31);
  });
});
