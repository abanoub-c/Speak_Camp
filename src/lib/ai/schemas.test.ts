import { describe, expect, it } from "vitest";
import { AiQuotaError, isQuotaOrRateLimitError } from "./models";
import { aiAnalysisSchema, parseJsonLoose, pronunciationEstimateSchema } from "./schemas";

describe("lib/ai/schemas & quota detection", () => {
  it("parses fenced JSON and normalizes CAF analysis payloads safely", () => {
    const raw = `\`\`\`json
{
  "sentences": [{ "text": "I went home.", "type": "Simple", "clauses": 1 }],
  "grammarErrors": [{ "original": "he go", "correction": "he goes", "category": "subject-verb agreement", "explanation": "Third person singular." }],
  "fillers": [{ "word": "like", "index": 3 }],
  "repairs": [{ "text": "I was— I went", "kind": "false-start" }],
  "linkers": ["because"],
  "vocabulary": { "b2PlusRatio": 22, "cefrEstimate": "b2" },
  "coherence": { "score": 105, "comment": "Well structured." },
  "contentIdeas": ["returning home"],
  "mistakes": [{ "type": "grammar", "key": "Grammar:Subject Verb", "title": "Subject-verb agreement", "original": "he go", "correction": "he goes" }],
  "feedback": { "strengths": ["Clear tone"], "improvements": ["Check verb endings"], "tip": "Slow down slightly." }
}
\`\`\``;

    const parsed = aiAnalysisSchema.parse(parseJsonLoose(raw));
    expect(parsed.sentences[0]!.type).toBe("simple");
    expect(parsed.repairs[0]!.kind).toBe("false_start");
    expect(parsed.vocabulary.b2PlusRatio).toBeCloseTo(0.22, 4);
    expect(parsed.vocabulary.cefrEstimate).toBe("B2");
    expect(parsed.coherence.score).toBe(100);
    expect(parsed.mistakes[0]!.key).toBe("grammar:subject_verb");
  });

  it("clamps pronunciation estimates cleanly", () => {
    const parsed = pronunciationEstimateSchema.parse({
      pronScore: 112,
      pronAccuracy: -5,
      pronFluency: 82.6,
      pronProsody: 79.2,
      mispronouncedWords: [{ word: "think", accuracy: 45, issue: "/θ/ -> /s/" }],
    });

    expect(parsed.pronScore).toBe(100);
    expect(parsed.pronAccuracy).toBe(0);
    expect(parsed.pronFluency).toBe(83);
    expect(parsed.pronProsody).toBe(79);
    expect(parsed.mispronouncedWords).toHaveLength(1);
  });

  it("detects quota and rate-limit errors across providers", () => {
    expect(isQuotaOrRateLimitError(new AiQuotaError("gemini", "Quota exceeded", 429))).toBe(true);
    expect(isQuotaOrRateLimitError({ status: 429, message: "Too Many Requests" })).toBe(true);
    expect(isQuotaOrRateLimitError(new Error("RESOURCE_EXHAUSTED: daily quota limit reached"))).toBe(
      true,
    );
    expect(isQuotaOrRateLimitError(new Error("Invalid audio mime type"))).toBe(false);
  });

  it("coerces object-wrapped string arrays returned by open-weight LLMs (Groq)", () => {
    const parsed = aiAnalysisSchema.parse({
      sentences: [{ text: "I love traveling.", type: "simple", clauses: 1 }],
      grammarErrors: [],
      fillers: [],
      repairs: [],
      linkers: [{ word: "however" }, "because"],
      vocabulary: { b2PlusRatio: 0.25, cefrEstimate: "B1" },
      coherence: { score: 82, comment: { text: "Clear narrative arc." } },
      contentIdeas: [
        { idea: "Trip to Alexandria" },
        { text: "Trying fresh seafood" },
        "Meeting friendly locals",
      ],
      mistakes: [],
      feedback: {
        strengths: [{ point: "Warm delivery" }, "Good pacing"],
        improvements: [{ description: "Reduce filler words" }],
        tip: { text: "Pause cleanly between sentences." },
      },
    });

    expect(parsed.contentIdeas).toEqual([
      "Trip to Alexandria",
      "Trying fresh seafood",
      "Meeting friendly locals",
    ]);
    expect(parsed.linkers).toEqual(["however", "because"]);
    expect(parsed.feedback.strengths).toEqual(["Warm delivery", "Good pacing"]);
    expect(parsed.feedback.improvements).toEqual(["Reduce filler words"]);
    expect(parsed.feedback.tip).toBe("Pause cleanly between sentences.");
    expect(parsed.coherence.comment).toBe("Clear narrative arc.");
  });

  it("extracts JSON cleanly even when wrapped in <think> blocks or prose", () => {
    const raw = `<think>Evaluating transcript carefully...</think>\nHere is the JSON:\n{"transcript":"Hello world."}\nDone!`;
    expect(parseJsonLoose(raw)).toEqual({ transcript: "Hello world." });
  });
});
