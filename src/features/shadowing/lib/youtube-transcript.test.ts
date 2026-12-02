import { describe, expect, it } from "vitest";
import {
  decodeCaptionEntities,
  parseYouTubeJson3Events,
  parseYouTubeTimedTextXml,
  type Json3Event,
} from "./youtube-transcript";

describe("YouTube transcript parsers", () => {
  it("decodes common HTML and numeric caption entities", () => {
    expect(decodeCaptionEntities("It&#39;s &quot;great&quot; &amp; clear&#x21;")).toBe(
      `It's "great" & clear!`,
    );
  });

  it("parses ASR json3 events with word-level tOffsetMs and regroups into readable cues", () => {
    const events: Json3Event[] = [
      {
        tStartMs: 1000,
        dDurationMs: 2200,
        segs: [
          { utf8: "Hello" },
          { utf8: " everyone,", tOffsetMs: 400 },
          { utf8: " welcome", tOffsetMs: 950 },
          { utf8: " back.", tOffsetMs: 1500 },
        ],
      },
      {
        tStartMs: 3600,
        dDurationMs: 2000,
        segs: [
          { utf8: "Today" },
          { utf8: " we&#39;re", tOffsetMs: 350 },
          { utf8: " talking", tOffsetMs: 700 },
          { utf8: " about", tOffsetMs: 1200 },
          { utf8: " travel.", tOffsetMs: 1550 },
        ],
      },
    ];

    const cues = parseYouTubeJson3Events(events);
    expect(cues).toHaveLength(2);
    expect(cues[0]!.text).toBe("Hello everyone, welcome back.");
    expect(cues[0]!.start).toBeCloseTo(1.0, 2);
    expect(cues[0]!.words).toHaveLength(4);
    expect(cues[0]!.words![1]).toMatchObject({ w: "everyone,", start: 1.4 });

    expect(cues[1]!.text).toBe("Today we're talking about travel.");
    expect(cues[1]!.words).toHaveLength(5);
    expect(cues[1]!.words![1]!.w).toBe("we're");
  });

  it("parses manual line-level json3 events and filters pure [Music] markers", () => {
    const events: Json3Event[] = [
      { tStartMs: 0, dDurationMs: 1500, segs: [{ utf8: "[Music]" }] },
      { tStartMs: 2000, dDurationMs: 3000, segs: [{ utf8: "Good morning and welcome." }] },
      { tStartMs: 5200, dDurationMs: 2800, segs: [{ utf8: "Let&#39;s jump right in." }] },
    ];

    const cues = parseYouTubeJson3Events(events);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ start: 2, end: 5, text: "Good morning and welcome." });
    expect(cues[1]).toMatchObject({ start: 5.2, end: 8, text: "Let's jump right in." });
  });

  it("parses XML timedtext fallback accurately", () => {
    const xml = `<?xml version="1.0" encoding="utf-8" ?>
      <transcript>
        <text start="0.5" dur="2.0">[Applause]</text>
        <text start="3.0" dur="3.5">First sentence here.</text>
        <text start="7.0" dur="2.5">Second &amp; final line!</text>
      </transcript>`;

    const cues = parseYouTubeTimedTextXml(xml);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 3, end: 6.5, text: "First sentence here." });
    expect(cues[1]).toEqual({ start: 7, end: 9.5, text: "Second & final line!" });
  });
});
