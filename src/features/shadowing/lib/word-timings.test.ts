import { describe, expect, it } from "vitest";
import {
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
});
