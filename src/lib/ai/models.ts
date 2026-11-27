import type { AiProviderMode } from "@/types/domain";

/**
 * Single source of truth for all AI model IDs across SpeakCamp (GEMINI.md §6).
 * Every model can be overridden via environment variables without touching code.
 */
export const GEMINI_MODELS = {
  stt: process.env.GEMINI_STT_MODEL?.trim() || "gemini-2.5-flash",
  analysis: process.env.GEMINI_ANALYSIS_MODEL?.trim() || "gemini-2.5-flash",
  pronunciation: process.env.GEMINI_PRONUNCIATION_MODEL?.trim() || "gemini-2.5-flash",
  tts: process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts",
} as const;

export const GROQ_MODELS = {
  stt: process.env.GROQ_STT_MODEL?.trim() || "whisper-large-v3-turbo",
  sttFallbacks: ["whisper-large-v3-turbo", "whisper-large-v3"] as const,
  analysis: process.env.GROQ_ANALYSIS_MODEL?.trim() || "llama-3.3-70b-versatile",
  analysisFallbacks: [
    "llama-3.3-70b-versatile",
    "openai/gpt-oss-120b",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "qwen/qwen3-32b",
    "openai/gpt-oss-20b",
    "llama-3.1-8b-instant",
  ] as const,
} as const;

export const DEEPGRAM_MODELS = {
  stt: process.env.DEEPGRAM_STT_MODEL?.trim() || "nova-3",
  ttsDefault: process.env.DEEPGRAM_TTS_MODEL?.trim() || "aura-2-thalia-en",
} as const;

/**
 * Disables default hidden thinking on Gemini 2.5 Flash models to cut structured JSON
 * and audio evaluation latency 2–3× (~2–4s instead of ~8–15s) without losing schema fidelity.
 * Returns `undefined` for non-2.5 models so custom env overrides never error.
 */
export function getGeminiFastThinkingConfig(
  model: string,
): { thinkingBudget: number } | undefined {
  if (/^gemini-2\.5-/i.test(model) && !/tts/i.test(model)) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

export interface ConfiguredAiProviders {
  gemini: boolean;
  groq: boolean;
  deepgram: boolean;
  azure: boolean;
  defaultMode: AiProviderMode;
}

export function getDefaultAiProviderMode(): AiProviderMode {
  const raw = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (raw === "gemini" || raw === "groq" || raw === "auto") {
    return raw;
  }
  return "auto";
}

export function getConfiguredAiProviders(): ConfiguredAiProviders {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    deepgram: Boolean(process.env.DEEPGRAM_API_KEY?.trim()),
    azure: Boolean(process.env.AZURE_SPEECH_KEY?.trim() && process.env.AZURE_SPEECH_REGION?.trim()),
    defaultMode: getDefaultAiProviderMode(),
  };
}

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

export class AiQuotaError extends Error {
  readonly provider: string;
  readonly statusCode?: number;

  constructor(provider: string, message: string, statusCode?: number) {
    super(message);
    this.name = "AiQuotaError";
    this.provider = provider;
    this.statusCode = statusCode;
  }
}

/**
 * Detects rate-limit, quota exhaustion, or temporary provider overload errors
 * so `auto` mode can seamlessly fail over between Gemini and Groq.
 */
export function isQuotaOrRateLimitError(error: unknown): boolean {
  if (error instanceof AiQuotaError) return true;
  if (!error || typeof error !== "object") return false;

  const status =
    (error as { status?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode ??
    (error as { code?: unknown }).code;

  if (status === 429 || status === 503 || status === "RESOURCE_EXHAUSTED") {
    return true;
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown }).message === "string"
        ? (error as { message: string }).message
        : "";

  return /429|quota|resource_exhausted|rate[ _-]?limit|too many requests|overloaded|capacity/i.test(
    message,
  );
}
