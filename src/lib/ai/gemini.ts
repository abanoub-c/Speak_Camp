import { GoogleGenAI, type Part } from "@google/genai";
import { AiConfigError, AiQuotaError, isQuotaOrRateLimitError } from "./models";

const INLINE_AUDIO_LIMIT_BYTES = 15 * 1024 * 1024; // 15 MB

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

/**
 * Server-only Google GenAI client factory.
 * Uses `v1beta` explicitly because `@google/genai` v3+ defaults to `v1`,
 * whereas Gemini TTS (`speechConfig` / `responseModalities`), structured JSON
 * (`responseMimeType` / `responseSchema`), and the Files API require `v1beta`.
 */
export function getGeminiClient(): GoogleGenAI {
  if (typeof window !== "undefined") {
    throw new Error("getGeminiClient() must only be called on the server.");
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiConfigError(
      "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY (or switch to Groq with GROQ_API_KEY) in .env.local.",
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

export interface GeminiAudioHandle {
  part: Part;
  cleanup: () => Promise<void>;
}

/**
 * Prepares audio bytes for a Gemini multimodal request.
 * Uses inlineData for recordings <= 15 MB (fast, single round-trip) and
 * falls back to the Gemini Files API for larger audio files.
 */
export async function prepareGeminiAudio(
  audio: Buffer,
  mimeType: string,
): Promise<GeminiAudioHandle> {
  const cleanMime = mimeType.split(";")[0]?.trim() || "audio/webm";

  if (audio.byteLength <= INLINE_AUDIO_LIMIT_BYTES) {
    return {
      part: {
        inlineData: {
          mimeType: cleanMime,
          data: audio.toString("base64"),
        },
      },
      cleanup: async () => undefined,
    };
  }

  const ai = getGeminiClient();
  const blob = new Blob([new Uint8Array(audio)], { type: cleanMime });
  const uploaded = await ai.files.upload({
    file: blob,
    config: { mimeType: cleanMime },
  });

  if (!uploaded.uri) {
    throw new Error("Gemini Files API upload succeeded without returning a file URI.");
  }

  return {
    part: {
      fileData: {
        fileUri: uploaded.uri,
        mimeType: uploaded.mimeType ?? cleanMime,
      },
    },
    cleanup: async () => {
      if (uploaded.name) {
        await ai.files.delete({ name: uploaded.name }).catch(() => undefined);
      }
    },
  };
}

function extractGeminiErrorMessage(rawMessage: string): string {
  const trimmed = rawMessage.trim();
  if (!trimmed.startsWith("{")) {
    return trimmed;
  }
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: unknown };
      message?: unknown;
    };
    if (typeof parsed.error?.message === "string" && parsed.error.message.trim()) {
      return parsed.error.message.trim();
    }
    if (typeof parsed.message === "string" && parsed.message.trim()) {
      return parsed.message.trim();
    }
  } catch {
    // Keep original message when not valid JSON.
  }
  return trimmed;
}

export function normalizeGeminiError(error: unknown): Error {
  if (error instanceof AiConfigError || error instanceof AiQuotaError) {
    return error;
  }
  if (isQuotaOrRateLimitError(error)) {
    const msg =
      error instanceof Error
        ? extractGeminiErrorMessage(error.message)
        : "Gemini quota or rate limit exceeded.";
    return new AiQuotaError("gemini", msg, 429);
  }
  if (error instanceof Error) {
    const clean = extractGeminiErrorMessage(error.message);
    return clean === error.message ? error : new Error(clean);
  }
  return new Error("Gemini API request failed.");
}
