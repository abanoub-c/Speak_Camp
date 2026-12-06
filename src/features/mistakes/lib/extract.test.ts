import { describe, expect, it } from "vitest";
import type { StoredRecordingAnalysis } from "@/types/domain";
import { extractMistakesFromRecording, normalizeMistakeIdentity } from "./extract";

function makeAnalysis(overrides?: Partial<StoredRecordingAnalysis["ai"]>): StoredRecordingAnalysis {
  return {
    ai: {
      sentences: [],
      grammarErrors: [],
      fillers: [],
      repairs: [],
      linkers: [],
      vocabulary: { b2PlusRatio: 0.2, cefrEstimate: "B1" },
      coherence: { score: 80, comment: "Clear." },
      contentIdeas: [],
      mistakes: [],
      feedback: { strengths: [], improvements: [], tip: "" },
      ...overrides,
    },
    pronunciation: {
      pronScore: 80,
      pronAccuracy: 80,
      pronFluency: 80,
      pronProsody: 80,
      mispronouncedWords: [],
      estimate: true,
      provider: "gemini",
    },
    meta: {
      sttProvider: "gemini",
      analysisProvider: "gemini",
      pronunciationProvider: "gemini",
      fallbackUsed: false,
      trimmedDurationSec: 60,
      speakingTimeSec: 50,
      wordCount: 100,
      evaluatedAt: "2026-11-24T12:00:00.000Z",
    },
  };
}

describe("normalizeMistakeIdentity", () => {
  it("normalizes grammar aliases to canonical snake_case keys", () => {
    expect(normalizeMistakeIdentity("grammar", "Subject-Verb Agreement")).toEqual({
      key: "grammar:subject_verb_agreement",
      title: "Subject–verb agreement",
    });
    expect(normalizeMistakeIdentity("grammar", "grammar:past_tense", "Past tense")).toEqual({
      key: "grammar:verb_tense",
      title: "Verb tense consistency",
    });
    expect(normalizeMistakeIdentity("grammar", "article usage")).toEqual({
      key: "grammar:articles",
      title: "Articles (a / an / the)",
    });
  });

  it("normalizes filler and pause identities cleanly", () => {
    expect(normalizeMistakeIdentity("filler", "filler:like", "Overusing like")).toEqual({
      key: "filler:like",
      title: "Overusing 'like'",
    });
    expect(normalizeMistakeIdentity("pause", "pause:hesitations")).toEqual({
      key: "pause:long_hesitations",
      title: "Long hesitation pauses",
    });
  });
});

describe("extractMistakesFromRecording", () => {
  it("groups and deduplicates overlapping ai.mistakes and grammarErrors", () => {
    const analysis = makeAnalysis({
      mistakes: [
        {
          type: "grammar",
          key: "grammar:subject_verb_agreement",
          title: "Subject-verb agreement",
          original: "He go to work",
          correction: "He goes to work",
        },
      ],
      grammarErrors: [
        {
          original: "He go to work.",
          correction: "He goes to the office",
          category: "subject-verb agreement",
          explanation: "Use third-person singular -es with 'he'.",
        },
        {
          original: "She like coffee",
          correction: "She likes coffee",
          category: "subject-verb agreement",
          explanation: "Add -s for singular third-person subjects.",
        },
      ],
    });

    const grouped = extractMistakesFromRecording({
      analysis,
      transcript: "He go to work early every morning and she like coffee before starting.",
      durationSeconds: 30,
    });

    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.key).toBe("grammar:subject_verb_agreement");
    expect(grouped[0]?.occurrences).toHaveLength(2);
    expect(grouped[0]?.explanation).toContain("third-person");
  });

  it("extracts mispronounced words (< 60 accuracy), filler habits, long pauses, and run-on structures", () => {
    const analysis = makeAnalysis({
      sentences: [
        { text: "I went to the park and then I saw a friend and we walked and talked.", type: "run_on", clauses: 4 },
        { text: "Later we ate dinner and we got coffee and we went home.", type: "run_on", clauses: 3 },
      ],
      fillers: [
        { word: "like", index: 1 },
        { word: "like", index: 5 },
        { word: "like", index: 9 },
      ],
    });
    analysis.pronunciation.mispronouncedWords = [
      { word: "thought", accuracy: 45, issue: "/θ/ sounded like /s/" },
      { word: "think", accuracy: 48, issue: "/θ/ replaced by /s/" },
      { word: "very", accuracy: 50, issue: "/v/ sounded like /b/", sound: "v_b" },
      { word: "video", accuracy: 52, issue: "/v/ sounded like /b/", sound: "v_b" },
      { word: "clear", accuracy: 82 },
    ];

    const grouped = extractMistakesFromRecording({
      analysis,
      transcript: "I like thought it was like really cool and like worth trying very good video.",
      durationSeconds: 45,
      longPausesCount: 5,
      longPausesPerMin: 6.7,
      longPauseMs: 1000,
    });

    const keys = grouped.map((g) => g.key);
    expect(keys).toContain("pronunciation:sound_th");
    expect(keys).toContain("pronunciation:sound_v_b");
    expect(keys).not.toContain("pronunciation:thought");
    expect(keys).not.toContain("pronunciation:clear");
    expect(grouped.find((g) => g.key === "pronunciation:sound_v_b")?.occurrences).toHaveLength(2);
    expect(grouped.find((g) => g.key === "pronunciation:sound_v_b")?.impact).toBe(3);
    expect(grouped.find((g) => g.key === "pronunciation:sound_th")?.impact).toBe(1);
    expect(keys).toContain("filler:like");
    expect(keys).toContain("pause:long_hesitations");
    expect(keys).toContain("structure:run_on_sentences");
  });
});
