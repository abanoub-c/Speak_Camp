import { z } from "zod";
import { prepareAudioForAzureSpeech } from "@/lib/audio/ogg-opus";
import type { MispronouncedWord, PronunciationResult } from "@/types/domain";
import type { PronunciationAssessmentInput, PronunciationProvider } from "./pronunciation";

const AZURE_TIMEOUT_MS = 25_000;
const MISPRONOUNCED_ACCURACY_THRESHOLD = 60;
const MAX_MISPRONOUNCED_WORDS = 15;

export class AzureUnsupportedFormatError extends Error {
  constructor(mimeType: string) {
    super(`Azure Speech REST API does not directly support audio format: ${mimeType}`);
    this.name = "AzureUnsupportedFormatError";
  }
}

export interface AzureSpeechConfig {
  key: string;
  region: string;
  language: string;
}

export function getAzureSpeechConfig(): AzureSpeechConfig | null {
  const key = process.env.AZURE_SPEECH_KEY?.trim();
  const region = process.env.AZURE_SPEECH_REGION?.trim();
  if (!key || !region) return null;

  return {
    key,
    region,
    language: process.env.AZURE_SPEECH_LANGUAGE?.trim() || "en-US",
  };
}

export function isAzureSpeechConfigured(): boolean {
  return getAzureSpeechConfig() !== null;
}

export interface AzurePronunciationHeaderConfig {
  ReferenceText: string;
  GradingSystem: "HundredMark";
  Granularity: "Phoneme";
  Dimension: "Comprehensive";
  EnableMiscue: boolean;
  EnableProsodyAssessment: boolean;
}

/**
 * Builds the UTF-8 Base64 `Pronunciation-Assessment` HTTP header required by Azure Speech REST v1.
 *
 * - Scripted mode (`scripted: true`, used for Shadowing with video transcript / AI clip script):
 *   passes the exact reference script and enables miscue detection (omissions/insertions) + prosody.
 * - Unscripted mode (`scripted: false`, used for Repeat Talk / Free Talk):
 *   aligns against the verbatim STT transcript with phoneme granularity and prosody assessment.
 */
export function buildAzurePronunciationHeader(options: {
  referenceText: string;
  scripted: boolean;
}): { config: AzurePronunciationHeaderConfig; encoded: string } {
  // Keep reference text reasonably sized for an HTTP header (~3000 chars max).
  const normalizedRef = options.referenceText.replace(/\s+/g, " ").trim().slice(0, 3000);

  const config: AzurePronunciationHeaderConfig = {
    ReferenceText: normalizedRef,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    EnableMiscue: options.scripted,
    EnableProsodyAssessment: true,
  };

  const encoded = Buffer.from(JSON.stringify(config), "utf8").toString("base64");
  return { config, encoded };
}

const azurePhonemeSchema = z.object({
  Phoneme: z.string().optional(),
  AccuracyScore: z.number().optional(),
  PronunciationAssessment: z
    .object({
      AccuracyScore: z.number().optional(),
    })
    .optional(),
});

const azureWordSchema = z.object({
  Word: z.string().default(""),
  AccuracyScore: z.number().optional(),
  ErrorType: z.string().optional(),
  PronunciationAssessment: z
    .object({
      AccuracyScore: z.number().optional(),
      ErrorType: z.string().optional(),
    })
    .optional(),
  Phonemes: z.array(azurePhonemeSchema).optional(),
});

const azureNBestItemSchema = z.object({
  Display: z.string().optional(),
  AccuracyScore: z.number().optional(),
  FluencyScore: z.number().optional(),
  CompletenessScore: z.number().optional(),
  ProsodyScore: z.number().optional(),
  PronScore: z.number().optional(),
  PronunciationAssessment: z
    .object({
      AccuracyScore: z.number().optional(),
      FluencyScore: z.number().optional(),
      CompletenessScore: z.number().optional(),
      ProsodyScore: z.number().optional(),
      PronScore: z.number().optional(),
    })
    .optional(),
  Words: z.array(azureWordSchema).optional(),
});

const azureResponseSchema = z.object({
  RecognitionStatus: z.string().optional(),
  NBest: z.array(azureNBestItemSchema).optional(),
});

function clampScore(value: number | undefined, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.round(Math.max(0, Math.min(100, value)));
}

/**
 * Parses an Azure Speech Pronunciation Assessment JSON payload into SpeakCamp's
 * normalized `PronunciationResult` (flagged `estimate: false`).
 */
export function parseAzurePronunciationResponse(
  rawPayload: unknown,
  options: { scripted: boolean; provider: string },
): PronunciationResult {
  const parsed = azureResponseSchema.parse(rawPayload);
  const top = parsed.NBest?.[0];

  if (!top) {
    throw new Error(
      `Azure Speech returned no recognition result (status: ${parsed.RecognitionStatus ?? "unknown"}).`,
    );
  }

  const nested = top.PronunciationAssessment;
  const accuracy = clampScore(nested?.AccuracyScore ?? top.AccuracyScore, 0);
  const fluency = clampScore(nested?.FluencyScore ?? top.FluencyScore, accuracy);
  const completenessRaw = nested?.CompletenessScore ?? top.CompletenessScore;
  const completeness =
    typeof completenessRaw === "number" && Number.isFinite(completenessRaw)
      ? clampScore(completenessRaw)
      : undefined;
  const prosodyRaw = nested?.ProsodyScore ?? top.ProsodyScore;
  const prosody =
    typeof prosodyRaw === "number" && Number.isFinite(prosodyRaw)
      ? clampScore(prosodyRaw)
      : Math.round((accuracy + fluency) / 2);

  const pronScoreRaw = nested?.PronScore ?? top.PronScore;
  const pronScore =
    typeof pronScoreRaw === "number" && Number.isFinite(pronScoreRaw)
      ? clampScore(pronScoreRaw)
      : Math.round(accuracy * 0.4 + fluency * 0.3 + prosody * 0.3);

  const mispronouncedWords: MispronouncedWord[] = [];
  const seenWords = new Set<string>();

  for (const wordEntry of top.Words ?? []) {
    const cleanWord = wordEntry.Word.trim();
    if (!cleanWord) continue;

    const wordAccuracy = clampScore(
      wordEntry.PronunciationAssessment?.AccuracyScore ?? wordEntry.AccuracyScore,
      100,
    );
    const errorType = wordEntry.PronunciationAssessment?.ErrorType ?? wordEntry.ErrorType ?? "None";

    const isError =
      errorType === "Mispronunciation" ||
      (options.scripted && (errorType === "Omission" || errorType === "Insertion")) ||
      wordAccuracy < MISPRONOUNCED_ACCURACY_THRESHOLD;

    if (!isError) continue;

    const dedupeKey = `${cleanWord.toLowerCase()}:${errorType}`;
    if (seenWords.has(dedupeKey)) continue;
    seenWords.add(dedupeKey);

    let issue: string;
    if (errorType === "Omission") {
      issue = "Skipped reference word during shadowing";
    } else if (errorType === "Insertion") {
      issue = "Extra word inserted vs. reference script";
    } else {
      // Find the weakest phoneme to give concrete coaching feedback
      const weakestPhoneme = (wordEntry.Phonemes ?? [])
        .map((p) => ({
          symbol: p.Phoneme?.trim() ?? "",
          score: p.PronunciationAssessment?.AccuracyScore ?? p.AccuracyScore ?? 100,
        }))
        .filter((p) => p.symbol.length > 0 && Number.isFinite(p.score))
        .sort((a, b) => a.score - b.score)[0];

      issue =
        weakestPhoneme && weakestPhoneme.score < 70
          ? `Weak sound /${weakestPhoneme.symbol}/ (${Math.round(weakestPhoneme.score)}% accuracy)`
          : `Phoneme accuracy ${wordAccuracy}%`;
    }

    mispronouncedWords.push({
      word: cleanWord,
      accuracy: errorType === "Omission" ? 0 : wordAccuracy,
      issue,
    });

    if (mispronouncedWords.length >= MAX_MISPRONOUNCED_WORDS) {
      break;
    }
  }

  return {
    pronScore,
    pronAccuracy: accuracy,
    pronFluency: fluency,
    pronProsody: prosody,
    ...(completeness !== undefined ? { pronCompleteness: completeness } : {}),
    scripted: options.scripted,
    mispronouncedWords,
    estimate: false,
    provider: options.provider,
  };
}

/**
 * Industry-standard phoneme-level pronunciation assessment powered by Azure AI Speech.
 * Automatically activates when `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` are configured,
 * using scripted mode whenever a shadowing reference transcript is available.
 */
export class AzurePronunciationProvider implements PronunciationProvider {
  readonly name = "azure-speech";
  private readonly config: AzureSpeechConfig;

  constructor(config?: AzureSpeechConfig) {
    const resolved = config ?? getAzureSpeechConfig();
    if (!resolved) {
      throw new Error("AZURE_SPEECH_KEY and AZURE_SPEECH_REGION must be configured.");
    }
    this.config = resolved;
  }

  async assess(input: PronunciationAssessmentInput): Promise<PronunciationResult> {
    const prepared = prepareAudioForAzureSpeech(input.audio, input.mimeType);
    if (!prepared) {
      throw new AzureUnsupportedFormatError(input.mimeType);
    }

    const scripted = Boolean(input.referenceText && input.referenceText.trim().length > 0);
    const referenceText = scripted ? input.referenceText!.trim() : input.transcript.trim();
    const { encoded } = buildAzurePronunciationHeader({ referenceText, scripted });

    const endpoint = `https://${encodeURIComponent(this.config.region)}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(this.config.language)}&format=detailed`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": this.config.key,
        "Content-Type": prepared.contentType,
        Accept: "application/json",
        "Pronunciation-Assessment": encoded,
      },
      body: new Uint8Array(prepared.buffer),
      signal: AbortSignal.timeout(AZURE_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Azure Speech Pronunciation API returned ${response.status}: ${errorText.slice(0, 240) || response.statusText}`,
      );
    }

    const payload: unknown = await response.json();
    const providerLabel = scripted ? "azure-speech:scripted" : "azure-speech:unscripted";
    return parseAzurePronunciationResponse(payload, { scripted, provider: providerLabel });
  }
}
