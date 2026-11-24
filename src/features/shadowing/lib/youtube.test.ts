import { describe, expect, it } from "vitest";
import {
  extractYouTubeId,
  findActiveCueIndex,
  formatClockTime,
  formatTranscriptForEditor,
  parseIso8601Duration,
  parseTranscriptText,
} from "./youtube";

describe("youtube & transcript helpers", () => {
  it("extracts valid 11-char YouTube IDs across URL formats", () => {
    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtu.be/abcDEF123_-?t=30")).toBe("abcDEF123_-");
    expect(extractYouTubeId("https://youtube.com/shorts/987654321ab")).toBe("987654321ab");
    expect(extractYouTubeId("https://www.youtube.com/embed/1234567890A")).toBe("1234567890A");
    expect(extractYouTubeId("m.youtube.com/watch?v=A1B2C3D4E5F&feature=share")).toBe("A1B2C3D4E5F");
    expect(extractYouTubeId("A1B2C3D4E5F")).toBe("A1B2C3D4E5F");
    expect(extractYouTubeId("https://example.com/watch?v=A1B2C3D4E5F")).toBeNull();
    expect(extractYouTubeId("not-a-valid-id")).toBeNull();
  });

  it("parses ISO-8601 YouTube durations", () => {
    expect(parseIso8601Duration("PT4M13S")).toBe(253);
    expect(parseIso8601Duration("PT1H2M5S")).toBe(3725);
    expect(parseIso8601Duration("PT55S")).toBe(55);
    expect(parseIso8601Duration("invalid")).toBe(0);
  });

  it("parses SRT subtitle blocks accurately", () => {
    const srt = `1
00:00:01,000 --> 00:00:04,500
Welcome to today's shadowing practice.

2
00:00:04,500 --> 00:00:09,250
Listen carefully and speak right after me.`;

    const cues = parseTranscriptText(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({
      start: 1,
      end: 4.5,
      text: "Welcome to today's shadowing practice.",
    });
    expect(cues[1]?.start).toBe(4.5);
    expect(cues[1]?.end).toBe(9.25);
  });

  it("parses YouTube copy-pasted alternating timestamp + text lines", () => {
    const ytPaste = `0:00
Good morning everyone.
0:04
Today we are talking about travel.
0:10
Let's begin!`;

    const cues = parseTranscriptText(ytPaste, 15);
    expect(cues).toHaveLength(3);
    expect(cues[0]).toEqual({ start: 0, end: 4, text: "Good morning everyone." });
    expect(cues[1]).toEqual({ start: 4, end: 10, text: "Today we are talking about travel." });
    expect(cues[2]).toEqual({ start: 10, end: 15, text: "Let's begin!" });
  });

  it("parses inline [MM:SS] lines and round-trips through formatTranscriptForEditor", () => {
    const raw = `[00:05] First sentence here.
[00:12] Second sentence here.`;
    const cues = parseTranscriptText(raw, 20);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.start).toBe(5);
    expect(cues[0]?.end).toBe(12);
    expect(formatTranscriptForEditor(cues)).toContain("[00:05] First sentence here.");
  });

  it("splits plain prose into proportional cues and finds active cue", () => {
    const cues = parseTranscriptText("Hello world. This is a longer second sentence for testing.", 10);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.start).toBe(0);
    expect(cues[1]?.end).toBe(10);
    expect(findActiveCueIndex(cues, 0.5)).toBe(0);
    expect(findActiveCueIndex(cues, 6)).toBe(1);
    expect(formatClockTime(65)).toBe("01:05");
  });
});
