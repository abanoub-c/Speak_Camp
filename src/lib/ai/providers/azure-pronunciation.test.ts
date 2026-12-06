import { describe, expect, it } from "vitest";
import {
  buildAzurePronunciationHeader,
  mergeAzurePronunciationResults,
  parseAzurePronunciationResponse,
  sliceReferenceTextForChunk,
} from "./azure-pronunciation";
import { fuseGeminiWithSttConfidence } from "./pronunciation";

describe("AzurePronunciationProvider helpers", () => {
  it("builds Base64 Pronunciation-Assessment header for scripted shadowing vs unscripted mode", () => {
    const scripted = buildAzurePronunciationHeader({
      referenceText: "The   quick brown   fox jumps.",
      scripted: true,
    });
    const decodedScripted = JSON.parse(
      Buffer.from(scripted.encoded, "base64").toString("utf8"),
    ) as Record<string, unknown>;

    expect(decodedScripted).toEqual({
      ReferenceText: "The quick brown fox jumps.",
      GradingSystem: "HundredMark",
      Granularity: "Phoneme",
      Dimension: "Comprehensive",
      EnableMiscue: true,
      EnableProsodyAssessment: true,
    });

    const unscripted = buildAzurePronunciationHeader({
      referenceText: "I went to the park yesterday.",
      scripted: false,
    });
    const decodedUnscripted = JSON.parse(
      Buffer.from(unscripted.encoded, "base64").toString("utf8"),
    ) as Record<string, unknown>;
    expect(decodedUnscripted.EnableMiscue).toBe(false);
    expect(decodedUnscripted.EnableProsodyAssessment).toBe(true);
  });

  it("parses Azure scripted pronunciation response with phoneme-level diagnostics", () => {
    const samplePayload = {
      RecognitionStatus: "Success",
      NBest: [
        {
          Display: "I think three things.",
          PronunciationAssessment: {
            AccuracyScore: 84.4,
            FluencyScore: 88.2,
            CompletenessScore: 92.0,
            ProsodyScore: 79.6,
            PronScore: 85.1,
          },
          Words: [
            {
              Word: "I",
              PronunciationAssessment: { AccuracyScore: 98, ErrorType: "None" },
            },
            {
              Word: "think",
              PronunciationAssessment: { AccuracyScore: 52, ErrorType: "Mispronunciation" },
              Phonemes: [
                { Phoneme: "th", PronunciationAssessment: { AccuracyScore: 38 } },
                { Phoneme: "ih", PronunciationAssessment: { AccuracyScore: 80 } },
              ],
            },
            {
              Word: "three",
              PronunciationAssessment: { AccuracyScore: 0, ErrorType: "Omission" },
            },
            {
              Word: "things",
              PronunciationAssessment: { AccuracyScore: 91, ErrorType: "None" },
            },
          ],
        },
      ],
    };

    const result = parseAzurePronunciationResponse(samplePayload, {
      scripted: true,
      provider: "azure-speech:scripted",
    });

    expect(result.estimate).toBe(false);
    expect(result.scripted).toBe(true);
    expect(result.pronScore).toBe(85);
    expect(result.pronAccuracy).toBe(84);
    expect(result.pronFluency).toBe(88);
    expect(result.pronProsody).toBe(80);
    expect(result.pronCompleteness).toBe(92);
    expect(result.mispronouncedWords).toEqual([
      {
        word: "think",
        accuracy: 52,
        issue: "Weak sound /th/ (38% accuracy)",
        sound: "th",
      },
      {
        word: "three",
        accuracy: 0,
        issue: "Skipped reference word during shadowing",
      },
    ]);
  });

  it("supports flat Azure REST v1 NBest score fields in unscripted mode", () => {
    const flatPayload = {
      RecognitionStatus: "Success",
      NBest: [
        {
          AccuracyScore: 78,
          FluencyScore: 81,
          ProsodyScore: 74,
          PronScore: 77,
          Words: [
            { Word: "usually", AccuracyScore: 55, ErrorType: "Mispronunciation" },
            { Word: "fine", AccuracyScore: 95, ErrorType: "None" },
          ],
        },
      ],
    };

    const result = parseAzurePronunciationResponse(flatPayload, {
      scripted: false,
      provider: "azure-speech:unscripted",
    });

    expect(result.estimate).toBe(false);
    expect(result.scripted).toBe(false);
    expect(result.pronScore).toBe(77);
    expect(result.mispronouncedWords).toHaveLength(1);
    expect(result.mispronouncedWords[0]?.word).toBe("usually");
  });

  it("slices reference text by word timestamps and merges weighted Azure chunk results", () => {
    const words = [
      { w: "First", start: 0.2, end: 0.6 },
      { w: "chunk", start: 0.7, end: 1.1 },
      { w: "second", start: 50.0, end: 50.5 },
      { w: "part", start: 50.6, end: 51.0 },
    ];
    expect(
      sliceReferenceTextForChunk({
        fullText: "First chunk second part",
        chunkStartSec: 48,
        chunkEndSec: 96,
        totalDurationSec: 96,
        words,
        scripted: false,
      }),
    ).toBe("second part");

    const merged = mergeAzurePronunciationResults([
      {
        weight: 48,
        result: {
          pronScore: 80,
          pronAccuracy: 82,
          pronFluency: 78,
          pronProsody: 80,
          mispronouncedWords: [{ word: "think", accuracy: 50, issue: "Weak /th/" }],
          estimate: false,
          provider: "azure-speech:unscripted",
        },
      },
      {
        weight: 48,
        result: {
          pronScore: 90,
          pronAccuracy: 90,
          pronFluency: 88,
          pronProsody: 92,
          mispronouncedWords: [
            { word: "think", accuracy: 42, issue: "Weak /th/" },
            { word: "world", accuracy: 55, issue: "Weak /r/" },
          ],
          estimate: false,
          provider: "azure-speech:unscripted",
        },
      },
    ]);

    expect(merged.pronScore).toBe(85);
    expect(merged.pronAccuracy).toBe(86);
    expect(merged.provider).toBe("azure-speech:unscripted:chunked(2)");
    expect(merged.mispronouncedWords.map((m) => m.word)).toEqual(["think", "world"]);
    expect(merged.mispronouncedWords[0]?.accuracy).toBe(42);
  });

  it("grounds Gemini pronunciation scores and missed low-confidence words with Deepgram confidences", () => {
    const gemini = {
      pronScore: 90,
      pronAccuracy: 90,
      pronFluency: 88,
      pronProsody: 86,
      mispronouncedWords: [{ word: "through", accuracy: 52, issue: "Weak /th/" }],
      estimate: true,
      provider: "gemini:gemini-2.5-flash",
    };

    const deepgramWords = [
      { w: "Today", start: 0, end: 0.4, conf: 0.96 },
      { w: "I", start: 0.5, end: 0.6, conf: 0.98 },
      { w: "went", start: 0.7, end: 1.0, conf: 0.94 },
      { w: "through", start: 1.1, end: 1.5, conf: 0.51 },
      { w: "squirrel", start: 1.6, end: 2.2, conf: 0.41 },
      { w: "park", start: 2.3, end: 2.7, conf: 0.95 },
    ];

    const fused = fuseGeminiWithSttConfidence(gemini, deepgramWords);
    expect(fused.provider).toBe("gemini:gemini-2.5-flash+stt-grounded");
    // Avg conf ~79.2 -> 0.8 * 90 + 0.2 * 79.2 = 87.8 -> 88
    expect(fused.pronScore).toBe(88);
    expect(fused.mispronouncedWords.map((w) => w.word)).toEqual(["through", "squirrel"]);
  });
});
