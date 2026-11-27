import { AI_SPEED_OPTIONS, SHADOWING_ACCENT_META } from "@/features/shadowing/constants";
import { ensureWavAudio } from "@/lib/audio/wav";
import type { ShadowingAccent } from "@/types/domain";
import { getGeminiClient, normalizeGeminiError } from "../gemini";
import {
  AiConfigError,
  AiQuotaError,
  DEEPGRAM_MODELS,
  GEMINI_MODELS,
  getConfiguredAiProviders,
  isQuotaOrRateLimitError,
} from "../models";

const DEEPGRAM_SPEAK_URL = "https://api.deepgram.com/v1/speak";
const DEEPGRAM_MAX_CHARS_PER_CHUNK = 1850;
const DEEPGRAM_TTS_TIMEOUT_MS = 25_000;

export interface TtsSynthesisInput {
  text: string;
  voice: string;
  accent: ShadowingAccent;
  speed?: number;
  /** Preview mode uses a shorter prompt instruction for Gemini fallback. */
  isPreview?: boolean;
}

export interface TtsSynthesisResult {
  buffer: Buffer;
  mimeType: "audio/mpeg" | "audio/wav";
  fileExtension: "mp3" | "wav";
  /** Exact duration for WAV; estimated duration for MP3 (refined by Nova-3 alignment). */
  estimatedDurationSec: number;
  provider: string;
  engine: "deepgram" | "gemini";
  fallbackUsed: boolean;
}

/**
 * Maps SpeakCamp's voice personas + chosen regional accent to verified Deepgram Aura-2
 * English voices (`aura-2-<voice>-en`).
 */
export function resolveDeepgramAura2Voice(voice: string, accent: ShadowingAccent): string {
  if (accent === "AU") {
    return "aura-2-hyperion-en";
  }

  if (accent === "UK") {
    // Verified British English Aura-2 voices
    if (voice === "Puck" || voice === "Charon" || voice === "Fenrir") {
      return "aura-2-draco-en";
    }
    return "aura-2-pandora-en";
  }

  // Verified American/General English Aura-2 voices matched to SpeakCamp personas
  switch (voice) {
    case "Kore":
      return "aura-2-thalia-en";
    case "Puck":
      return "aura-2-apollo-en";
    case "Zephyr":
      return "aura-2-andromeda-en";
    case "Aoede":
      return "aura-2-theia-en";
    case "Charon":
      return "aura-2-arcas-en";
    case "Fenrir":
      return "aura-2-draco-en";
    default:
      return DEEPGRAM_MODELS.ttsDefault;
  }
}

/**
 * Splits long scripts on sentence boundaries so each Deepgram `/v1/speak` call
 * stays safely below the 2,000-character limit.
 */
export function splitTextForTtsChunks(
  text: string,
  maxChars = DEEPGRAM_MAX_CHARS_PER_CHUNK,
): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let i = 0; i < sentence.length; i += maxChars) {
        chunks.push(sentence.slice(i, i + maxChars).trim());
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars) {
      if (current) chunks.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }

  if (current) chunks.push(current);
  return chunks.filter(Boolean);
}

/**
 * Rough duration estimate from MP3 byte length (Deepgram Aura-2 MP3 defaults to ~48 kbps)
 * or word count, used only as a fallback when Nova-3 alignment isn't run.
 */
function estimateMp3DurationSec(mp3ByteLength: number, text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wordEstimate = words > 0 ? Math.max(1.5, (words / 145) * 60) : 0;
  // Deepgram Aura-2 MP3 is typically 48 kbps (~6000 bytes/sec).
  const byteEstimate = mp3ByteLength > 0 ? mp3ByteLength / 6000 : 0;
  const best = byteEstimate > 0.5 && byteEstimate < 600 ? byteEstimate : wordEstimate;
  return Math.round(Math.max(1, best) * 100) / 100;
}

async function fetchDeepgramSpeakChunk(
  apiKey: string,
  model: string,
  text: string,
): Promise<Buffer> {
  const url = new URL(DEEPGRAM_SPEAK_URL);
  url.searchParams.set("model", model);
  url.searchParams.set("encoding", "mp3");

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(DEEPGRAM_TTS_TIMEOUT_MS),
  });

  if (response.status === 429 || response.status === 503) {
    const errText = await response.text().catch(() => "");
    throw new AiQuotaError(
      "deepgram",
      `Deepgram TTS rate limit or quota exceeded (${response.status}): ${errText.slice(0, 200)}`,
      response.status,
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Deepgram TTS failed (${response.status}, model=${model}): ${errText.slice(0, 200)}`,
    );
  }

  const arrayBuf = await response.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.byteLength < 100) {
    throw new Error("Deepgram TTS returned empty audio.");
  }
  return buf;
}

export async function synthesizeWithDeepgramAura2(
  input: TtsSynthesisInput,
): Promise<Omit<TtsSynthesisResult, "fallbackUsed">> {
  const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
  if (!apiKey) {
    throw new AiConfigError("DEEPGRAM_API_KEY is not configured.");
  }

  const primaryModel = resolveDeepgramAura2Voice(input.voice, input.accent);
  const chunks = splitTextForTtsChunks(input.text);
  if (chunks.length === 0) {
    throw new Error("TTS text is empty.");
  }

  async function renderWithModel(model: string): Promise<Buffer> {
    const buffers: Buffer[] = [];
    for (const chunk of chunks) {
      buffers.push(await fetchDeepgramSpeakChunk(apiKey!, model, chunk));
    }
    return buffers.length === 1 ? buffers[0]! : Buffer.concat(buffers);
  }

  let activeModel = primaryModel;
  let mp3Buffer: Buffer;
  try {
    mp3Buffer = await renderWithModel(primaryModel);
  } catch (err) {
    // If a regional voice model ID is unavailable on the account, retry once with default Aura-2 voice.
    if (
      primaryModel !== DEEPGRAM_MODELS.ttsDefault &&
      !(err instanceof AiQuotaError) &&
      err instanceof Error &&
      /\(400|\(404/i.test(err.message)
    ) {
      activeModel = DEEPGRAM_MODELS.ttsDefault;
      mp3Buffer = await renderWithModel(activeModel);
    } else {
      throw err;
    }
  }

  return {
    buffer: mp3Buffer,
    mimeType: "audio/mpeg",
    fileExtension: "mp3",
    estimatedDurationSec: estimateMp3DurationSec(mp3Buffer.byteLength, input.text),
    provider: `deepgram:${activeModel}`,
    engine: "deepgram",
  };
}

export async function synthesizeWithGeminiTts(
  input: TtsSynthesisInput,
): Promise<Omit<TtsSynthesisResult, "fallbackUsed">> {
  const accentHint = SHADOWING_ACCENT_META[input.accent].styleHint;
  const speed = input.speed ?? 1.0;
  const speedOption =
    AI_SPEED_OPTIONS.find((opt) => Math.abs(opt.value - speed) < 0.08) ?? AI_SPEED_OPTIONS[1]!;

  const prompt = input.isPreview
    ? [
        `Read this short English voice preview naturally in a ${accentHint} accent at a clear conversational pace.`,
        `Read ONLY the exact sentence below without adding anything else:`,
        "",
        input.text,
      ].join("\n")
    : [
        `Read the following English shadowing script aloud naturally in a ${accentHint} accent, ${speedOption.promptHint}.`,
        `Read ONLY the exact script text below with clear articulation and natural phrasing. Do not add any intro or commentary:`,
        "",
        input.text,
      ].join("\n");

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODELS.tts,
      contents: prompt,
      config: {
        httpOptions: { apiVersion: "v1beta" },
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: input.voice,
            },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((part) => Boolean(part.inlineData?.data));

    if (!audioPart?.inlineData?.data) {
      throw new Error(
        "Gemini TTS did not return audio bytes. Please try again or pick another voice.",
      );
    }

    const rawBytes = Buffer.from(audioPart.inlineData.data, "base64");
    const normalizedWav = ensureWavAudio(rawBytes, audioPart.inlineData.mimeType);

    return {
      buffer: normalizedWav.buffer,
      mimeType: "audio/wav",
      fileExtension: "wav",
      estimatedDurationSec: normalizedWav.durationSeconds,
      provider: `gemini:${GEMINI_MODELS.tts}`,
      engine: "gemini",
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

/**
 * Synthesizes shadowing audio using Deepgram Aura-2 primary (<1s, compact MP3, native US/UK/AU voices)
 * with automatic fallback to Gemini TTS (`gemini-2.5-flash-preview-tts`).
 */
export async function synthesizeSpeechWithFallback(
  input: TtsSynthesisInput,
): Promise<TtsSynthesisResult> {
  const configured = getConfiguredAiProviders();
  const chain: Array<"deepgram" | "gemini"> = [];

  // For Indian English where Aura-2 lacks a dedicated native voice, prefer Gemini if configured,
  // otherwise use Deepgram Aura-2 first for every accent for sub-second speed and compact MP3s.
  if (input.accent === "IN" && configured.gemini) {
    chain.push("gemini");
    if (configured.deepgram) chain.push("deepgram");
  } else {
    if (configured.deepgram) chain.push("deepgram");
    if (configured.gemini) chain.push("gemini");
  }

  if (chain.length === 0) {
    throw new AiConfigError(
      "Add DEEPGRAM_API_KEY (recommended, $200 free credit) or GEMINI_API_KEY in .env.local to synthesize AI voices.",
    );
  }

  let lastError: unknown;
  for (let i = 0; i < chain.length; i++) {
    const engine = chain[i]!;
    try {
      const res =
        engine === "deepgram"
          ? await synthesizeWithDeepgramAura2(input)
          : await synthesizeWithGeminiTts(input);
      return { ...res, fallbackUsed: i > 0 };
    } catch (err) {
      lastError = err;
      const hasNext = i < chain.length - 1;
      if (hasNext && (isQuotaOrRateLimitError(err) || true)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("AI voice synthesis failed.");
}
