import {
  AI_SPEED_OPTIONS,
  AI_VOICE_CATALOG,
  SHADOWING_ACCENT_META,
} from "@/features/shadowing/constants";
import { calibrateWavPaceToTargetWpm } from "@/lib/audio/pace";
import { concatWavBuffers, ensureWavAudio } from "@/lib/audio/wav";
import { countSpokenWords } from "@/lib/metrics/tokens";
import type { ShadowingAccent, TtsEnginePreference } from "@/types/domain";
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
const DEEPGRAM_WAV_SAMPLE_RATE = 24000;

/**
 * Calibrated baseline speaking pace (WPM) of Deepgram Aura-2 English voices at `speed=1.0`.
 * Used to compute the native `speed` query param so a 125-word script at 125 WPM renders
 * cleanly at ~60 seconds instead of rushing through in ~42 seconds.
 */
export const DEEPGRAM_AURA2_BASELINE_WPM = 165;
export const DEEPGRAM_AURA2_MIN_SPEED = 0.72;
export const DEEPGRAM_AURA2_MAX_SPEED = 1.35;

export interface TtsSynthesisInput {
  text: string;
  voice: string;
  accent: ShadowingAccent;
  /** Legacy/relative speed factor (0.5..1.5), used when `targetWpm` is not provided. */
  speed?: number;
  /** Explicit target speaking rate in WPM (e.g. 125 WPM -> ~60s for 125 words). */
  targetWpm?: number;
  /** Preferred synthesis engine (`auto` chooses best for pace/accent). */
  preferredEngine?: TtsEnginePreference;
  /** Preview mode uses a shorter prompt instruction for Gemini fallback. */
  isPreview?: boolean;
}

export interface TtsSynthesisResult {
  buffer: Buffer;
  mimeType: "audio/mpeg" | "audio/wav";
  fileExtension: "mp3" | "wav";
  /** Exact duration derived from 24 kHz WAV PCM bytes (or refined by Nova-3 alignment). */
  estimatedDurationSec: number;
  provider: string;
  engine: "deepgram" | "gemini";
  fallbackUsed: boolean;
}

function isMaleVoice(voice: string): boolean {
  const entry = AI_VOICE_CATALOG.find((v) => v.id === voice);
  if (entry) return entry.gender === "male";
  return (
    voice === "Puck" ||
    voice === "Charon" ||
    voice === "Fenrir" ||
    voice === "Iapetus" ||
    voice === "Rasalgethi"
  );
}

/**
 * Maps SpeakCamp's 10 natural voice personas + chosen regional accent to verified Deepgram
 * Aura-2 English voices (`aura-2-<voice>-en`), preserving gender and regional accent cleanly.
 */
export function resolveDeepgramAura2Voice(voice: string, accent: ShadowingAccent): string {
  const male = isMaleVoice(voice);

  if (accent === "AU") {
    // Verified Australian English Aura-2 voices (Hyperion = male, Theia = female)
    return male ? "aura-2-hyperion-en" : "aura-2-theia-en";
  }

  if (accent === "UK") {
    // Verified British English Aura-2 voices (Draco = male, Pandora = female)
    return male ? "aura-2-draco-en" : "aura-2-pandora-en";
  }

  // Verified American/General English Aura-2 voices matched to SpeakCamp personas
  switch (voice) {
    case "Sulafat":
      return "aura-2-helena-en";
    case "Iapetus":
      return "aura-2-odysseus-en";
    case "Kore":
      return "aura-2-thalia-en";
    case "Puck":
      return "aura-2-apollo-en";
    case "Erinome":
      return "aura-2-athena-en";
    case "Rasalgethi":
      return "aura-2-orion-en";
    case "Zephyr":
      return "aura-2-andromeda-en";
    case "Charon":
      return "aura-2-arcas-en";
    case "Aoede":
      return "aura-2-luna-en";
    case "Fenrir":
      return "aura-2-jupiter-en";
    default:
      return DEEPGRAM_MODELS.ttsDefault;
  }
}

/**
 * Computes the calibrated Deepgram Aura-2 `speed` query parameter (`0.72..1.35`)
 * so synthesized speech naturally tracks the learner's chosen WPM.
 */
export function computeDeepgramAura2Speed(targetWpm?: number, fallbackSpeed?: number): number {
  if (typeof targetWpm === "number" && Number.isFinite(targetWpm) && targetWpm > 0) {
    const raw = targetWpm / DEEPGRAM_AURA2_BASELINE_WPM;
    const clamped = Math.max(DEEPGRAM_AURA2_MIN_SPEED, Math.min(DEEPGRAM_AURA2_MAX_SPEED, raw));
    return Math.round(clamped * 100) / 100;
  }

  if (typeof fallbackSpeed === "number" && Number.isFinite(fallbackSpeed) && fallbackSpeed > 0) {
    const clamped = Math.max(
      DEEPGRAM_AURA2_MIN_SPEED,
      Math.min(DEEPGRAM_AURA2_MAX_SPEED, fallbackSpeed),
    );
    return Math.round(clamped * 100) / 100;
  }

  return 1.0;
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

async function fetchDeepgramSpeakChunk(
  apiKey: string,
  model: string,
  text: string,
  speed: number,
  includeSpeed: boolean,
): Promise<Buffer> {
  const url = new URL(DEEPGRAM_SPEAK_URL);
  url.searchParams.set("model", model);
  // Lossless 24 kHz 16-bit WAV avoids 48 kbps MP3 sibilance/compression harshness
  // and gives crystal-clear consonant articulation for English shadowing.
  url.searchParams.set("encoding", "linear16");
  url.searchParams.set("container", "wav");
  url.searchParams.set("sample_rate", String(DEEPGRAM_WAV_SAMPLE_RATE));
  if (includeSpeed && Math.abs(speed - 1.0) >= 0.02) {
    url.searchParams.set("speed", speed.toFixed(2));
  }

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "audio/wav",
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

  const calibratedSpeed = input.isPreview
    ? 0.92
    : computeDeepgramAura2Speed(input.targetWpm, input.speed);

  async function renderWithModel(model: string, includeSpeed: boolean): Promise<Buffer[]> {
    const buffers: Buffer[] = [];
    for (const chunk of chunks) {
      buffers.push(await fetchDeepgramSpeakChunk(apiKey!, model, chunk, calibratedSpeed, includeSpeed));
    }
    return buffers;
  }

  let activeModel = primaryModel;
  let chunkBuffers: Buffer[];

  try {
    chunkBuffers = await renderWithModel(primaryModel, true);
  } catch (err) {
    const isClient400 =
      !(err instanceof AiQuotaError) && err instanceof Error && /\(400|\(404/i.test(err.message);

    // Retry cleanly if `speed` param or a regional voice ID isn't accepted on the account.
    if (isClient400 && Math.abs(calibratedSpeed - 1.0) >= 0.02) {
      try {
        chunkBuffers = await renderWithModel(primaryModel, false);
      } catch (retryErr) {
        if (primaryModel !== DEEPGRAM_MODELS.ttsDefault && !(retryErr instanceof AiQuotaError)) {
          activeModel = DEEPGRAM_MODELS.ttsDefault;
          chunkBuffers = await renderWithModel(activeModel, false);
        } else {
          throw retryErr;
        }
      }
    } else if (isClient400 && primaryModel !== DEEPGRAM_MODELS.ttsDefault) {
      activeModel = DEEPGRAM_MODELS.ttsDefault;
      chunkBuffers = await renderWithModel(activeModel, true);
    } else {
      throw err;
    }
  }

  const mergedWav = concatWavBuffers(chunkBuffers, {
    sampleRate: DEEPGRAM_WAV_SAMPLE_RATE,
    channels: 1,
    bitsPerSample: 16,
  });

  return {
    buffer: mergedWav.buffer,
    mimeType: "audio/wav",
    fileExtension: "wav",
    estimatedDurationSec: mergedWav.durationSeconds,
    provider: `deepgram:${activeModel}`,
    engine: "deepgram",
  };
}

export async function synthesizeWithGeminiTts(
  input: TtsSynthesisInput,
): Promise<Omit<TtsSynthesisResult, "fallbackUsed">> {
  const accentHint = SHADOWING_ACCENT_META[input.accent].styleHint;
  const wordCount = countSpokenWords(input.text);
  const speed = input.speed ?? 1.0;
  const speedOption =
    AI_SPEED_OPTIONS.find((opt) => Math.abs(opt.value - speed) < 0.08) ?? AI_SPEED_OPTIONS[1]!;

  // Concrete vocal-acting direction works much better than raw WPM numbers alone for Gemini TTS
  let paceDirection: string = speedOption.promptHint;
  if (typeof input.targetWpm === "number" && Number.isFinite(input.targetWpm)) {
    if (input.targetWpm <= 110) {
      paceDirection = `VERY slowly, calmly, and deliberately — like a patient English teacher reading to an elementary (A1/A2) learner at roughly ${input.targetWpm} words per minute. Enunciate every word clearly and take a full, relaxed breath pause after every sentence so this ${wordCount}-word passage lasts about 60 seconds`;
    } else if (input.targetWpm <= 132) {
      paceDirection = `at a relaxed, unhurried, learner-friendly pace (about ${input.targetWpm} words per minute), noticeably calmer than fast native speech, with crisp articulation and a gentle pause after each sentence so this ${wordCount}-word script takes roughly 60 seconds`;
    } else if (input.targetWpm <= 152) {
      paceDirection = `at a natural, clear everyday conversational pace (about ${input.targetWpm} words per minute) with smooth rhythm and crisp pronunciation so this ${wordCount}-word script takes about 60 seconds`;
    } else {
      paceDirection = `at a fluent, confident, brisk native pace (about ${input.targetWpm} words per minute) with smooth connected speech`;
    }
  }

  const prompt = input.isPreview
    ? [
        `Read this short English voice preview warmly and naturally in a ${accentHint} accent at a clear, relaxed conversational pace.`,
        `Read ONLY the exact sentence below without adding anything else:`,
        "",
        input.text,
      ].join("\n")
    : [
        `Read the following English shadowing script aloud naturally in a ${accentHint} accent, ${paceDirection}.`,
        `Sound like a real, friendly human speaker with natural intonation and breath pauses — never rushed or robotic.`,
        `Read ONLY the exact script text below. Do not add any intro or commentary:`,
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
 * Resolves the ordered TTS provider failover chain for a given synthesis request.
 */
export function resolveTtsEngineChain(
  configured: { deepgram: boolean; gemini: boolean },
  options: {
    accent: ShadowingAccent;
    targetWpm?: number;
    preferredEngine?: TtsEnginePreference;
  },
): Array<"deepgram" | "gemini"> {
  const pref = options.preferredEngine ?? "auto";
  const chain: Array<"deepgram" | "gemini"> = [];

  if (pref === "gemini") {
    if (configured.gemini) chain.push("gemini");
    if (configured.deepgram) chain.push("deepgram");
    return chain;
  }

  if (pref === "deepgram") {
    if (configured.deepgram) chain.push("deepgram");
    if (configured.gemini) chain.push("gemini");
    return chain;
  }

  // Auto mode: prefer Gemini Studio Natural for slow learner paces (< 115 WPM, below Aura-2's
  // 0.72 speed floor) or Indian/Irish accents where Gemini natively adapts phrasing & accent;
  // otherwise use Deepgram Aura-2 24 kHz lossless WAV for sub-second clarity with Gemini fallback.
  const preferGemini =
    configured.gemini &&
    (options.accent === "IN" ||
      options.accent === "IE" ||
      (typeof options.targetWpm === "number" && options.targetWpm < 115));

  if (preferGemini) {
    chain.push("gemini");
    if (configured.deepgram) chain.push("deepgram");
  } else {
    if (configured.deepgram) chain.push("deepgram");
    if (configured.gemini) chain.push("gemini");
  }

  return chain;
}

/**
 * Synthesizes shadowing audio using Deepgram Aura-2 (24 kHz lossless WAV with calibrated `speed`)
 * and/or Gemini Studio Natural TTS (`gemini-2.5-flash-preview-tts`) with automatic failover.
 */
export async function synthesizeSpeechWithFallback(
  input: TtsSynthesisInput,
): Promise<TtsSynthesisResult> {
  const configured = getConfiguredAiProviders();
  const chain = resolveTtsEngineChain(configured, {
    accent: input.accent,
    targetWpm: input.targetWpm,
    preferredEngine: input.preferredEngine,
  });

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

      // Post-synthesis pace calibration: guarantees the generated WAV genuinely matches
      // the user's chosen WPM (~60s duration) across BOTH Gemini TTS and Deepgram Aura-2
      // via natural inter-sentence pause expansion + pitch-preserving WSOLA stretching.
      if (
        !input.isPreview &&
        res.mimeType === "audio/wav" &&
        typeof input.targetWpm === "number" &&
        Number.isFinite(input.targetWpm) &&
        input.targetWpm > 0
      ) {
        const wordCount = countSpokenWords(input.text);
        const calibrated = calibrateWavPaceToTargetWpm(res.buffer, {
          wordCount,
          targetWpm: input.targetWpm,
        });
        return {
          ...res,
          buffer: calibrated.buffer,
          estimatedDurationSec: calibrated.durationSeconds,
          fallbackUsed: i > 0,
        };
      }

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
