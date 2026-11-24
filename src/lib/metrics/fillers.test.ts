import { describe, expect, it } from "vitest";
import { calculateFillerMetrics } from "./fillers";

describe("lib/metrics/fillers", () => {
  it("counts unambiguous fillers directly and counts ambiguous words only when AI classifies them", () => {
    // "like" appears twice: once as verb ("I like coffee"), once as filler ("it was, like, amazing")
    const transcript = "Um, I like coffee, you know, and it was, like, amazing.";
    const res = calculateFillerMetrics({
      transcript,
      durationSec: 30,
      wordCount: 9,
      aiFillers: [
        { word: "like", index: 8 }, // contextual filler "like" near token 8
      ],
    });

    // Matched: "um" (lexicon), "you know" (lexicon), second "like" (ai)
    expect(res.fillers).toBe(3);
    expect(res.fillersPerMin).toBe(6);
    expect(res.fillerRatio).toBe(25); // 3 / (9 + 3) * 100
    expect(res.matches.map((m) => m.word)).toEqual(["um", "you know", "like"]);
  });

  it("does not count ambiguous words when AI did not flag them", () => {
    const transcript = "I like apples so well that right now I am okay.";
    const res = calculateFillerMetrics({
      transcript,
      durationSec: 60,
      wordCount: 10,
      aiFillers: [],
    });

    expect(res.fillers).toBe(0);
    expect(res.fillersPerMin).toBe(0);
    expect(res.fillerRatio).toBe(0);
  });

  it("respects custom user filler words", () => {
    const transcript = "Honestly, um, I basically tried honestly again.";
    const res = calculateFillerMetrics({
      transcript,
      durationSec: 60,
      wordCount: 6,
      userFillerWords: ["um", "honestly"],
    });

    // "basically" is excluded because user removed it; "honestly" is counted twice + "um" once
    expect(res.fillers).toBe(3);
    expect(res.matches.map((m) => m.word)).toEqual(["honestly", "um", "honestly"]);
  });
});
