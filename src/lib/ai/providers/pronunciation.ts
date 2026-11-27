import type {
  AiProviderMode,
  MispronouncedWord,
  PronunciationResult,
  WordTiming,
} from "@/types/domain";
import { getGeminiClient, normalizeGeminiError, prepareGeminiAudio } from "../gemini";
import type { GroqWhisperSegment } from "../groq";
import {
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "../models";
import { buildGeminiPronunciationPrompt } from "../prompts/analysis";
import {
  GEMINI_PRONUNCIATION_RESPONSE_SCHEMA,
  parseJsonLoose,
  pronunciationEstimateSchema,
} from "../schemas";
import { AzurePronunciationProvider, isAzureSpeechConfigured } from "./azure-pronunciation";

export interface PronunciationAssessmentInput {
  audio: Buffer;
  mimeType: string;
  transcript: string;
  referenceText?: string;
  words?: readonly WordTiming[];
  whisperSegments?: readonly GroqWhisperSegment[];
}

export interface PronunciationProvider {
  readonly name: string;
  assess(input: PronunciationAssessmentInput): Promise<PronunciationResult>;
}

const IGNORED_ACOUSTIC_WORDS = new Set([
  "um",
  "uh",
  "er",
  "ah",
  "hmm",
  "mm",
  "uh-huh",
  "mhm",
]);

function extractLowConfidenceHints(
  words?: readonly WordTiming[],
): Array<{ word: string; confidencePct: number }> {
  if (!words || words.length === 0) return [];
  const seen = new Set<string>();
  const hints: Array<{ word: string; confidencePct: number }> = [];

  for (const w of words) {
    if (typeof w.conf !== "number" || !Number.isFinite(w.conf) || w.conf >= 0.78) continue;
    const clean = w.w.replace(/^[^a-zA-Z]+|[^a-zA-Z']+$/g, "").trim();
    const lower = clean.toLowerCase();
    if (clean.length < 3 || IGNORED_ACOUSTIC_WORDS.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    hints.push({ word: clean, confidencePct: Math.round(w.conf * 100) });
  }

  return hints.sort((a, b) => a.confidencePct - b.confidencePct).slice(0, 12);
}

/**
 * Grounds Gemini's multimodal pronunciation evaluation with Deepgram's objective per-word
 * acoustic confidences: stabilizes LLM score drift (80% Gemini / 20% acoustic confidence)
 * and surfaces very low-confidence articulated words (< 55%) that Gemini may have overlooked.
 */
export function fuseGeminiWithSttConfidence(
  gemini: PronunciationResult,
  words?: readonly WordTiming[],
): PronunciationResult {
  const confWords = (words ?? []).filter(
    (w): w is WordTiming & { conf: number } =>
      typeof w.conf === "number" && Number.isFinite(w.conf) && w.w.trim().length > 0,
  );
  if (confWords.length < 5) {
    return gemini;
  }

  const avgConf = confWords.reduce((sum, w) => sum + w.conf, 0) / confWords.length;
  const acousticScore = Math.max(40, Math.min(98, avgConf * 100));

  const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
  const pronScore = clamp(gemini.pronScore * 0.8 + acousticScore * 0.2);
  const pronAccuracy = clamp(gemini.pronAccuracy * 0.8 + acousticScore * 0.2);

  const mergedWords: MispronouncedWord[] = [...gemini.mispronouncedWords];
  const seen = new Set(mergedWords.map((m) => m.word.toLowerCase()));

  for (const w of confWords) {
    if (mergedWords.length >= 15) break;
    if (w.conf >= 0.55) continue;
    const clean = w.w.replace(/^[^a-zA-Z]+|[^a-zA-Z']+$/g, "").trim();
    const lower = clean.toLowerCase();
    if (clean.length < 3 || IGNORED_ACOUSTIC_WORDS.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    mergedWords.push({
      word: clean,
      accuracy: Math.round(w.conf * 100),
      issue: `Low acoustic clarity (${Math.round(w.conf * 100)}% recognizer confidence)`,
    });
  }

  return {
    ...gemini,
    pronScore,
    pronAccuracy,
    mispronouncedWords: mergedWords,
    provider: `${gemini.provider}+stt-grounded`,
  };
}

/**
 * Gemini multimodal audio pronunciation estimate (`estimate = true`), optionally grounded
 * with Deepgram per-word acoustic confidences when available.
 * Used when Azure Speech Pronunciation Assessment is not configured.
 */
export class GeminiPronunciationProvider implements PronunciationProvider {
  readonly name = `gemini:${GEMINI_MODELS.pronunciation}`;

  async assess(input: PronunciationAssessmentInput): Promise<PronunciationResult> {
    const ai = getGeminiClient();
    const audioHandle = await prepareGeminiAudio(input.audio, input.mimeType);
    const lowConfHints = extractLowConfidenceHints(input.words);
    const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.pronunciation);
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODELS.pronunciation,
        contents: [
          audioHandle.part,
          buildGeminiPronunciationPrompt(input.transcript, lowConfHints),
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: GEMINI_PRONUNCIATION_RESPONSE_SCHEMA,
          temperature: 0.15,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });

      const raw = response.text?.trim() ?? "";
      const parsed = pronunciationEstimateSchema.parse(parseJsonLoose(raw));

      const base: PronunciationResult = {
        ...parsed,
        estimate: true,
        provider: this.name,
      };
      return fuseGeminiWithSttConfidence(base, input.words);
    } catch (err) {
      throw normalizeGeminiError(err);
    } finally {
      await audioHandle.cleanup();
    }
  }
}

/**
 * Acoustic-confidence pronunciation estimate derived from STT word confidences or
 * Whisper segment log-probabilities when running purely on Groq (or when Gemini quota is exhausted).
 * Always flagged `estimate: true` so the UI clearly distinguishes it from Azure phoneme scoring.
 */
export class SttConfidencePronunciationProvider implements PronunciationProvider {
  readonly name = "stt-confidence-estimate";

  async assess(input: PronunciationAssessmentInput): Promise<PronunciationResult> {
    if (!input.transcript.trim()) {
      return {
        pronScore: 0,
        pronAccuracy: 0,
        pronFluency: 0,
        pronProsody: 0,
        mispronouncedWords: [],
        estimate: true,
        provider: this.name,
      };
    }

    // 1. Prefer Deepgram / word-level confidences when present.
    const confWords = (input.words ?? []).filter(
      (w): w is WordTiming & { conf: number } => typeof w.conf === "number",
    );
    if (confWords.length > 0) {
      const avgConf = confWords.reduce((sum, w) => sum + w.conf, 0) / confWords.length;
      const baseScore = Math.round(Math.max(40, Math.min(96, avgConf * 100)));
      const mispronounced = confWords
        .filter((w) => w.conf < 0.6)
        .slice(0, 10)
        .map((w) => ({
          word: w.w,
          accuracy: Math.round(w.conf * 100),
          issue: "Low acoustic recognition confidence",
        }));

      return {
        pronScore: baseScore,
        pronAccuracy: baseScore,
        pronFluency: Math.max(40, Math.min(96, baseScore - 2)),
        pronProsody: Math.max(40, Math.min(96, baseScore - 3)),
        mispronouncedWords: mispronounced,
        estimate: true,
        provider: this.name,
      };
    }

    // 2. Whisper segment avg_logprob (-0.1 very clear .. -1.2 unclear).
    const logProbs = (input.whisperSegments ?? [])
      .map((s) => s.avg_logprob)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

    if (logProbs.length > 0) {
      const avgLogProb = logProbs.reduce((sum, v) => sum + v, 0) / logProbs.length;
      // Map avg_logprob in [-1.1, -0.05] -> [52, 94]
      const normalized = Math.max(0, Math.min(1, (avgLogProb + 1.1) / 1.05));
      const score = Math.round(52 + normalized * 42);
      return {
        pronScore: score,
        pronAccuracy: score,
        pronFluency: Math.max(48, Math.min(95, score - 1)),
        pronProsody: Math.max(48, Math.min(95, score - 2)),
        mispronouncedWords: [],
        estimate: true,
        provider: "groq:whisper-confidence-estimate",
      };
    }

    // 3. Conservative baseline estimate when only text is available.
    return {
      pronScore: 76,
      pronAccuracy: 76,
      pronFluency: 75,
      pronProsody: 74,
      mispronouncedWords: [],
      estimate: true,
      provider: this.name,
    };
  }
}

/**
 * Assesses pronunciation using Azure Speech Pronunciation Assessment when configured
 * (scripted mode with reference text for shadowing, unscripted mode otherwise).
 * Falls back cleanly to Gemini audio analysis and then acoustic STT confidence estimate
 * so evaluation never breaks.
 */
export async function assessPronunciationWithFallback(
  input: PronunciationAssessmentInput,
  mode: AiProviderMode,
): Promise<PronunciationResult> {
  if (!input.transcript.trim() && !input.referenceText?.trim()) {
    return {
      pronScore: 0,
      pronAccuracy: 0,
      pronFluency: 0,
      pronProsody: 0,
      mispronouncedWords: [],
      estimate: true,
      provider: "none",
    };
  }

  // 1. Prefer Azure Speech Pronunciation Assessment whenever AZURE_SPEECH_KEY + REGION are set.
  if (isAzureSpeechConfigured()) {
    try {
      const azure = new AzurePronunciationProvider();
      return await azure.assess(input);
    } catch {
      // Fall through cleanly (e.g. unsupported Safari MP4 container or transient Azure error)
    }
  }

  const configured = getConfiguredAiProviders();
  const heuristic = new SttConfidencePronunciationProvider();

  if (mode === "groq" || !configured.gemini) {
    return heuristic.assess(input);
  }

  try {
    const gemini = new GeminiPronunciationProvider();
    return await gemini.assess(input);
  } catch (err) {
    if (mode === "auto" || isQuotaOrRateLimitError(err)) {
      return heuristic.assess(input);
    }
    // Even in strict gemini mode, don't discard the user's whole evaluation if pronunciation step hiccups.
    return heuristic.assess(input);
  }
}
