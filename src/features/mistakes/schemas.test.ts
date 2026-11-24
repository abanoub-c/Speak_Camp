import { describe, expect, it } from "vitest";
import {
  addMistakeInputSchema,
  aiDrillEvalResponseSchema,
  aiDrillPackResponseSchema,
} from "./schemas";

describe("mistakes schemas", () => {
  it("validates a 6-item AI drill pack and coerces item kinds", () => {
    const parsed = aiDrillPackResponseSchema.parse({
      explanation: "Match singular subjects with singular -s verbs in the present simple.",
      examples: [
        { sentence: "She runs every morning.", highlight: "She runs", note: "Third-person -s" },
      ],
      items: [
        { kind: "say_sentence", instruction: "Say aloud", prompt: "She works nearby.", hint: "", targetAnswer: "She works nearby." },
        { kind: "repeat", instruction: "Say aloud", prompt: "He plays chess.", hint: "", targetAnswer: "He plays chess." },
        { kind: "transform", instruction: "Fix it", prompt: "My friend go home.", hint: "Add -es", targetAnswer: "My friend goes home." },
        { kind: "fix", instruction: "Fix it", prompt: "She don't know.", hint: "doesn't", targetAnswer: "She doesn't know." },
        { kind: "mini_talk", instruction: "Speak 25s", prompt: "Describe a friend's routine.", hint: "Use he/she + -s", targetAnswer: "", targetSeconds: 25 },
      ],
    });

    expect(parsed.items).toHaveLength(5);
    expect(parsed.items[1]?.kind).toBe("say_sentence");
    expect(parsed.items[3]?.kind).toBe("transform");
    expect(parsed.items[4]?.kind).toBe("mini_talk");
  });

  it("clamps drill evaluation scores to 0..100", () => {
    const parsed = aiDrillEvalResponseSchema.parse({
      passed: true,
      score: 125,
      feedback: "Great accuracy!",
      improvedSentence: "She works at a studio.",
    });
    expect(parsed.score).toBe(100);
  });

  it("validates manual mistake creation input", () => {
    const parsed = addMistakeInputSchema.parse({
      type: "grammar",
      title: "Subject–verb agreement",
    });
    expect(parsed.type).toBe("grammar");
    expect(parsed.explanation).toBe("");
  });
});
