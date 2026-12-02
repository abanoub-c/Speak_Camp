import { describe, expect, it } from "vitest";
import {
  alignScriptWithSttWords,
  buildAiClipWordTimings,
  buildWordTimingsFromCues,
  findActiveWordIndex,
  groupTimingsBySentence,
  splitScriptIntoSentences,
} from "./word-timings";

describe("AI clip & video word timings", () => {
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

  it("holds the previous word smoothly across silent inter-sentence pauses instead of snapping to word 0", () => {
    const timings = [
      { w: "Good", start: 0.12, end: 0.36, sentenceIndex: 0 },
      { w: "morning,", start: 0.38, end: 0.82, sentenceIndex: 0 },
      { w: "everyone!", start: 0.9, end: 1.48, sentenceIndex: 0 },
      // 0.72s natural pause between sentences (1.48s -> 2.20s)
      { w: "Today", start: 2.2, end: 2.55, sentenceIndex: 1 },
      { w: "we", start: 2.58, end: 2.72, sentenceIndex: 1 },
      { w: "speak.", start: 2.8, end: 3.3, sentenceIndex: 1 },
    ];

    expect(findActiveWordIndex(timings, 0)).toBe(-1);
    expect(findActiveWordIndex(timings, 0.2)).toBe(0);
    expect(findActiveWordIndex(timings, 1.1)).toBe(2);
    // CRITICAL REGRESSION TEST: right in the middle of the 1.48..2.20 silent pause,
    // must hold word 2 ("everyone!") and NEVER snap back to word 0!
    expect(findActiveWordIndex(timings, 1.65)).toBe(2);
    expect(findActiveWordIndex(timings, 2.0)).toBe(2);
    // Advances cleanly when "Today" begins (with 30ms visual lead-in)
    expect(findActiveWordIndex(timings, 2.18)).toBe(3);
    expect(findActiveWordIndex(timings, 2.56)).toBe(4);
    expect(findActiveWordIndex(timings, 4.9)).toBe(5);
  });

  it("uses DP global alignment to handle contractions, repeated short words, and skipped tokens cleanly", () => {
    const script = "I don't think the coffee at the café is ready, but I'm sure it's coming.";
    const sttWords = [
      { w: "I", start: 0.1, end: 0.2 },
      { w: "don't", start: 0.25, end: 0.55 },
      { w: "think", start: 0.6, end: 0.85 },
      { w: "the", start: 0.9, end: 1.0 },
      { w: "coffee", start: 1.05, end: 1.45 },
      { w: "at", start: 1.5, end: 1.6 },
      { w: "the", start: 1.65, end: 1.75 },
      { w: "cafe", start: 1.8, end: 2.2 },
      { w: "is", start: 2.25, end: 2.35 },
      { w: "ready", start: 2.4, end: 2.85 },
      // Simulate missed word "but" and split contraction "I am"
      { w: "I", start: 3.2, end: 3.3 },
      { w: "am", start: 3.32, end: 3.45 },
      { w: "sure", start: 3.5, end: 3.85 },
      { w: "its", start: 3.9, end: 4.1 },
      { w: "coming", start: 4.15, end: 4.65 },
    ];

    const aligned = alignScriptWithSttWords(script, sttWords, 5.0);
    expect(aligned.exact).toBe(true);
    expect(aligned.timings).toHaveLength(15);

    // Every timing must be strictly monotonic
    for (let i = 1; i < aligned.timings.length; i++) {
      expect(aligned.timings[i]!.start).toBeGreaterThanOrEqual(aligned.timings[i - 1]!.start);
      expect(aligned.timings[i]!.end).toBeGreaterThan(aligned.timings[i]!.start);
    }

    // Check anchored words stay accurately placed
    const sureWord = aligned.timings.find((t) => t.w === "sure");
    expect(sureWord?.start).toBeCloseTo(3.5, 1);
    const comingWord = aligned.timings[aligned.timings.length - 1]!;
    expect(comingWord.w).toBe("coming.");
    expect(comingWord.start).toBeCloseTo(4.15, 1);
  });

  it("converts YouTube TranscriptCues into word timings preserving exact ASR words and estimating manual cues", () => {
    const cues = [
      {
        start: 1.0,
        end: 3.0,
        text: "Welcome back everyone",
        words: [
          { w: "Welcome", start: 1.0, end: 1.5 },
          { w: "back", start: 1.55, end: 1.95 },
          { w: "everyone", start: 2.05, end: 2.95 },
        ],
      },
      {
        start: 4.0,
        end: 6.0,
        text: "Let's practice shadowing today.",
      },
    ];

    const { timings, groups } = buildWordTimingsFromCues(cues);
    expect(groups).toHaveLength(2);
    expect(timings).toHaveLength(7);

    // Exact cue.words preserved
    expect(timings[0]).toMatchObject({ w: "Welcome", start: 1.0, end: 1.5, sentenceIndex: 0 });
    expect(timings[2]).toMatchObject({ w: "everyone", start: 2.05, end: 2.95, sentenceIndex: 0 });

    // Manual cue words distributed cleanly across [4.0, 6.0]
    expect(timings[3]!.start).toBeCloseTo(4.0, 1);
    expect(timings[6]!.end).toBeCloseTo(6.0, 1);
  });
});
