import { describe, expect, it } from "vitest";
import {
  buildAzurePronunciationHeader,
  parseAzurePronunciationResponse,
} from "./azure-pronunciation";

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
});
