import { describe, expect, it } from "vitest";
import type { AiAnalysisPayload, PronunciationResult } from "@/types/domain";
import { computeRecordingMetrics, toMetricResultEntries } from "./index";

describe("lib/metrics/index aggregator", () => {
  it("computes full CAF + extended metrics and emits all metric_results rows", () => {
    const analysis: AiAnalysisPayload = {
      sentences: [
        {
          text: "Every morning I walk to the park because the quiet air helps me think clearly.",
          type: "complex",
          clauses: 2,
        },
        {
          text: "Then I buy a warm coffee and I talk about my goals for the day.",
          type: "compound",
          clauses: 2,
        },
      ],
      grammarErrors: [
        {
          original: "talk about my goals",
          correction: "review my goals",
          category: "collocation",
          explanation: "Optional collocation polish.",
        },
      ],
      fillers: [{ word: "like", index: 5 }],
      repairs: [{ text: "I walk— I mean I jog", kind: "reformulation" }],
      linkers: ["because", "Then"],
      vocabulary: { b2PlusRatio: 0.24, cefrEstimate: "B2" },
      coherence: { score: 86, comment: "Clear chronological flow." },
      contentIdeas: ["morning park walk", "coffee and daily goals"],
      mistakes: [],
      feedback: {
        strengths: ["Steady pace", "Clear structure", "Good linkers"],
        improvements: ["Trim hesitation pauses", "Reduce 'like'", "Vary openings"],
        tip: "Pause silently instead of saying 'um'.",
      },
    };

    const pronunciation: PronunciationResult = {
      pronScore: 84,
      pronAccuracy: 86,
      pronFluency: 82,
      pronProsody: 83,
      mispronouncedWords: [],
      estimate: true,
      provider: "gemini",
    };

    const metrics = computeRecordingMetrics({
      transcript:
        "Um, every morning I walk, like, to the park because the quiet air helps me think clearly. Then I buy a warm coffee and I talk about my goals for the day.",
      trimmedDurationSec: 30,
      pauses: [
        { start: 6.0, end: 7.3 }, // 1.3s long pause
        { start: 18.0, end: 18.5 }, // 0.5s pause
      ],
      analysis,
      pronunciation,
      longPauseMs: 1000,
    });

    expect(metrics.wordCount).toBe(31);
    expect(metrics.wpm).toBe(62);
    expect(metrics.longPauses).toBe(1);
    expect(metrics.longPausesPerMin).toBe(2);
    expect(metrics.fillers).toBe(2); // "um" + AI-classified "like"
    expect(metrics.fillersPerMin).toBe(4);
    expect(metrics.grammarErrors).toBe(1);
    expect(metrics.pronScore).toBe(84);
    expect(metrics.vocabLevel).toBe(24);
    expect(metrics.coherenceScore).toBe(86);
    expect(metrics.linkersCount).toBe(2);
    expect(metrics.repairsPerMin).toBe(2);

    const rows = toMetricResultEntries(metrics);
    const keys = new Set(rows.map((r) => r.metric_key));
    expect(keys.has("wpm")).toBe(true);
    expect(keys.has("long_pauses_per_min")).toBe(true);
    expect(keys.has("fillers_per_min")).toBe(true);
    expect(keys.has("grammar_score")).toBe(true);
    expect(keys.has("pron_score")).toBe(true);
    expect(keys.has("structure_score")).toBe(true);
    expect(keys.has("lexical_diversity")).toBe(true);
    expect(keys.has("coherence_score")).toBe(true);
  });
});
