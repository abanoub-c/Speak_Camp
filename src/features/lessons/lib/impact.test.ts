import { describe, expect, it } from "vitest";
import {
  classifyPronunciationIssue,
  getImpactLabel,
  getPatternImpact,
  mapAzurePhonemeToSound,
} from "./impact";

describe("classifyPronunciationIssue", () => {
  it("groups multiple words with /th/ hints into one sound_th pattern", () => {
    const a = classifyPronunciationIssue("think", "/θ/ sounded like /s/");
    const b = classifyPronunciationIssue("weather", "/ð/ replaced by /d/");
    expect(a.key).toBe("pronunciation:sound_th");
    expect(b.key).toBe("pronunciation:sound_th");
  });

  it("classifies high functional load sounds and word stress cleanly", () => {
    expect(classifyPronunciationIssue("photography", "Wrong primary syllable stress").key).toBe(
      "pronunciation:word_stress",
    );
    expect(classifyPronunciationIssue("very", "/v/ sounded like /b/").key).toBe(
      "pronunciation:sound_v_b",
    );
    expect(classifyPronunciationIssue("leave", "Short vowel /ɪ/ instead of long /iː/").key).toBe(
      "pronunciation:short_long_vowel",
    );
    expect(classifyPronunciationIssue("worked", "Dropped final -ed ending").key).toBe(
      "pronunciation:final_consonant",
    );
  });

  it("honors explicit sound category from AI/Azure over heuristic text", () => {
    const result = classifyPronunciationIssue("park", "Weak sound", "p_b");
    expect(result.key).toBe("pronunciation:sound_p_b");
  });
});

describe("mapAzurePhonemeToSound", () => {
  it("maps Azure ARPAbet/IPA symbols to canonical sound groups", () => {
    expect(mapAzurePhonemeToSound("th", "think")).toBe("th");
    expect(mapAzurePhonemeToSound("v", "very")).toBe("v_b");
    expect(mapAzurePhonemeToSound("ih", "ship")).toBe("short_long_vowel");
    expect(mapAzurePhonemeToSound("t", "walked")).toBe("final_consonant");
  });
});

describe("getPatternImpact", () => {
  it("prioritizes intelligibility-critical patterns over low functional load accents", () => {
    expect(getPatternImpact("pronunciation:word_stress")).toBe(3);
    expect(getPatternImpact("pronunciation:sound_v_b")).toBe(3);
    expect(getPatternImpact("grammar:verb_tense")).toBe(3);
    expect(getPatternImpact("pause:long_hesitations")).toBe(3);

    expect(getPatternImpact("grammar:subject_verb_agreement")).toBe(2);
    expect(getPatternImpact("grammar:articles")).toBe(2);
    expect(getPatternImpact("filler:like")).toBe(2);

    expect(getPatternImpact("pronunciation:sound_th")).toBe(1);
    expect(getPatternImpact("pronunciation:thought")).toBe(1);

    expect(getImpactLabel(3)).toBe("High impact");
    expect(getImpactLabel(2)).toBe("Medium impact");
    expect(getImpactLabel(1)).toBe("Low impact");
  });
});
