import { describe, expect, it } from "vitest";
import {
  buildArticulationTip,
  buildYouGlishUrl,
  extractTargetWordFromMistake,
  ipaToFriendlyRespelling,
  normalizePronunciationWord,
  parseFreeDictionaryResponse,
  pickNativeAudioUrl,
} from "./pronunciation-guide";

describe("lib/ai/pronunciation-guide", () => {
  it("normalizes words and extracts clean lookup targets from pronunciation mistakes", () => {
    expect(normalizePronunciationWord('  "Comfortable!"  ')).toBe("Comfortable");
    expect(
      extractTargetWordFromMistake({
        key: "pronunciation:th_sound",
        title: '/θ/ in "think"',
      }),
    ).toBe("think");
    expect(
      extractTargetWordFromMistake({
        key: "pronunciation:usually",
        title: "Pronunciation: usually",
      }),
    ).toBe("usually");
  });

  it("parses Free Dictionary API responses and selects accent-matched native audio URLs", () => {
    const sample = [
      {
        word: "comfortable",
        phonetic: "/ˈkʌm.fə.tə.bəl/",
        phonetics: [
          {
            text: "/ˈkʌm.fə.tə.bəl/",
            audio: "https://api.dictionaryapi.dev/media/pronunciations/en/comfortable-uk.mp3",
          },
          {
            text: "/ˈkʌmf.tɚ.bəl/",
            audio: "https://api.dictionaryapi.dev/media/pronunciations/en/comfortable-us.mp3",
          },
        ],
        meanings: [
          {
            partOfSpeech: "adjective",
            definitions: [{ definition: "Providing physical ease and relaxation." }],
          },
        ],
      },
    ];

    const usEntry = parseFreeDictionaryResponse(sample, "US");
    expect(usEntry).not.toBeNull();
    expect(usEntry!.ipa).toBe("/ˈkʌmf.tɚ.bəl/");
    expect(usEntry!.partOfSpeech).toBe("adjective");
    expect(pickNativeAudioUrl(usEntry, "US")).toContain("comfortable-us.mp3");
    expect(pickNativeAudioUrl(usEntry, "UK")).toContain("comfortable-uk.mp3");
  });

  it("converts IPA to learner-friendly syllable respelling with capitalized stress", () => {
    expect(ipaToFriendlyRespelling("/ˈθʌr.oʊ/")).toBe("THUHR-oh");
    expect(ipaToFriendlyRespelling("/ˈkʌm.fə.tə.bəl/")).toBe("KUHM-fuh-tuh-buhl");
    expect(ipaToFriendlyRespelling("/θɪŋk/")).toBe("thihngk");
  });

  it("builds targeted mouth-position coaching tips and YouGlish URLs", () => {
    const tip = buildArticulationTip("Weak sound /θ/ (42% accuracy)", "/θɪŋk/");
    expect(tip).toMatch(/tongue/i);
    expect(tip).toMatch(/front teeth/i);

    expect(buildYouGlishUrl("Comfortable", "US")).toBe(
      "https://youglish.com/pronounce/comfortable/english/us",
    );
    expect(buildYouGlishUrl("Schedule", "UK")).toBe(
      "https://youglish.com/pronounce/schedule/english/uk",
    );
  });
});
