import type { AiProviderMode, WordTiming } from "@/types/domain";
import { getGeminiClient, normalizeGeminiError, prepareGeminiAudio } from "../gemini";
import { transcribeWithGroq, type GroqWhisperSegment } from "../groq";
import {
  AiConfigError,
  AiQuotaError,
  DEEPGRAM_MODELS,
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "../models";
import { GEMINI_VERBATIM_STT_PROMPT, GROQ_WHISPER_VERBATIM_PROMPT } from "../prompts/stt";
import { GEMINI_STT_RESPONSE_SCHEMA, geminiSttSchema, parseJsonLoose } from "../schemas";

export interface SttResult {
  text: string;
  words?: WordTiming[];
  segments?: GroqWhisperSegment[];
  provider: string;
  fallbackUsed: boolean;
}

export interface SttProvider {
  readonly name: string;
  transcribe(audio: Buffer, mimeType: string): Promise<Omit<SttResult, "fallbackUsed">>;
}

export class GeminiSttProvider implements SttProvider {
  readonly name = `gemini:${GEMINI_MODELS.stt}`;

  async transcribe(audio: Buffer, mimeType: string): Promise<Omit<SttResult, "fallbackUsed">> {
    const ai = getGeminiClient();
    const audioHandle = await prepareGeminiAudio(audio, mimeType);
    try {
      const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.stt);
      const response = await ai.models.generateContent({
        model: GEMINI_MODELS.stt,
        contents: [audioHandle.part, GEMINI_VERBATIM_STT_PROMPT],
        config: {
          responseMimeType: "application/json",
          responseSchema: GEMINI_STT_RESPONSE_SCHEMA,
          temperature: 0.1,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });

      const raw = response.text?.trim() ?? "";
      if (!raw) {
        return { text: "", provider: this.name };
      }

      try {
        const parsed = geminiSttSchema.parse(parseJsonLoose(raw));
        return { text: parsed.transcript.trim(), provider: this.name };
      } catch {
        // If Gemini returned plain transcript text despite JSON mime type, use it directly.
        return { text: raw, provider: this.name };
      }
    } catch (err) {
      throw normalizeGeminiError(err);
    } finally {
      await audioHandle.cleanup();
    }
  }
}

export class GroqSttProvider implements SttProvider {
  readonly name = "groq:whisper";

  async transcribe(audio: Buffer, mimeType: string): Promise<Omit<SttResult, "fallbackUsed">> {
    const res = await transcribeWithGroq(audio, mimeType, GROQ_WHISPER_VERBATIM_PROMPT);
    return {
      text: res.text,
      words: res.words,
      segments: res.segments,
      provider: `groq:${res.model}`,
    };
  }
}

export class DeepgramSttProvider implements SttProvider {
  readonly name = `deepgram:${DEEPGRAM_MODELS.stt}`;

  async transcribe(audio: Buffer, mimeType: string): Promise<Omit<SttResult, "fallbackUsed">> {
    const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
    if (!apiKey) {
      throw new AiConfigError("DEEPGRAM_API_KEY is not configured.");
    }

    const cleanMime = mimeType.split(";")[0]?.trim() || "audio/webm";
    const url = new URL("https://api.deepgram.com/v1/listen");
    url.searchParams.set("model", DEEPGRAM_MODELS.stt);
    url.searchParams.set("language", "en");
    // Verbatim mode for speaking practice: keep punctuation & disfluencies ("um", "uh"),
    // disable smart_format so spoken words/contractions/numbers aren't rewritten or smoothed away.
    url.searchParams.set("smart_format", "false");
    url.searchParams.set("punctuate", "true");
    url.searchParams.set("filler_words", "true");
    url.searchParams.set("utterances", "true");

    const response = await fetch(url.toString(), {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": cleanMime,
      },
      body: new Uint8Array(audio),
      signal: AbortSignal.timeout(25_000),
    });

    if (response.status === 429 || response.status === 503) {
      const bodyText = await response.text().catch(() => "");
      throw new AiQuotaError(
        "deepgram",
        `Deepgram STT rate limit or quota exceeded (${response.status}): ${bodyText.slice(0, 200)}`,
        response.status,
      );
    }

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      throw new Error(`Deepgram STT failed (${response.status}): ${bodyText.slice(0, 200)}`);
    }

    const json = (await response.json()) as {
      results?: {
        channels?: Array<{
          alternatives?: Array<{
            transcript?: string;
            words?: Array<{
              word?: string;
              punctuated_word?: string;
              start?: number;
              end?: number;
              confidence?: number;
            }>;
          }>;
        }>;
      };
    };

    const alt = json.results?.channels?.[0]?.alternatives?.[0];
    const words: WordTiming[] = (alt?.words ?? [])
      .filter(
        (
          w,
        ): w is {
          word?: string;
          punctuated_word?: string;
          start: number;
          end: number;
          confidence?: number;
        } =>
          (typeof w.punctuated_word === "string" || typeof w.word === "string") &&
          typeof w.start === "number" &&
          typeof w.end === "number",
      )
      .map((w) => ({
        w: (w.punctuated_word || w.word || "").trim(),
        start: Math.round(w.start * 1000) / 1000,
        end: Math.round(w.end * 1000) / 1000,
        conf: typeof w.confidence === "number" ? Math.round(w.confidence * 1000) / 1000 : undefined,
      }))
      .filter((w) => w.w.length > 0);

    return {
      text: (alt?.transcript ?? "").trim(),
      words,
      provider: this.name,
    };
  }
}

/**
 * Runs verbatim STT using the requested mode (`auto | gemini | groq`),
 * automatically failing over between configured providers when quota/rate-limits are hit.
 */
export async function transcribeWithFallback(
  audio: Buffer,
  mimeType: string,
  mode: AiProviderMode,
): Promise<SttResult> {
  const configured = getConfiguredAiProviders();
  const chain: SttProvider[] = [];

  if (mode === "groq") {
    if (!configured.groq) {
      throw new AiConfigError(
        "GROQ_API_KEY is missing. Add GROQ_API_KEY to .env.local or switch provider to Gemini.",
      );
    }
    chain.push(new GroqSttProvider());
  } else if (mode === "gemini") {
    if (!configured.gemini) {
      throw new AiConfigError(
        "GEMINI_API_KEY is missing. Add GEMINI_API_KEY to .env.local or switch provider to Groq.",
      );
    }
    chain.push(new GeminiSttProvider());
  } else {
    // Auto mode: Deepgram (if configured) -> Gemini -> Groq
    if (configured.deepgram) chain.push(new DeepgramSttProvider());
    if (configured.gemini) chain.push(new GeminiSttProvider());
    if (configured.groq) chain.push(new GroqSttProvider());
  }

  if (chain.length === 0) {
    throw new AiConfigError(
      "No speech-to-text API key is configured. Add GEMINI_API_KEY and/or GROQ_API_KEY to .env.local.",
    );
  }

  let lastError: unknown;
  for (let i = 0; i < chain.length; i++) {
    const provider = chain[i]!;
    try {
      const result = await provider.transcribe(audio, mimeType);
      return { ...result, fallbackUsed: i > 0 };
    } catch (err) {
      lastError = err;
      const hasNext = i < chain.length - 1;
      if (hasNext && (isQuotaOrRateLimitError(err) || mode === "auto")) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Speech transcription failed.");
}
