import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import type { WordTiming } from "@/types/domain";
import { AiConfigError, AiQuotaError, GROQ_MODELS } from "./models";

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

function getGroqApiKey(): string {
  if (typeof window !== "undefined") {
    throw new Error("Groq client must only be called on the server.");
  }
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) {
    throw new AiConfigError(
      "GROQ_API_KEY is not configured. Add GROQ_API_KEY to .env.local to use Groq.",
    );
  }
  return key;
}

export interface GroqWhisperSegment {
  text?: string;
  start?: number;
  end?: number;
  avg_logprob?: number;
  no_speech_prob?: number;
}

export interface GroqTranscriptionResult {
  text: string;
  words: WordTiming[];
  segments: GroqWhisperSegment[];
  model: string;
}

interface GroqVerboseJsonResponse {
  text?: string;
  words?: Array<{ word?: string; start?: number; end?: number }>;
  segments?: GroqWhisperSegment[];
}

/**
 * Transcribes audio using Groq's Whisper API (`whisper-large-v3-turbo`)
 * with word-level timestamps and verbatim prompt guidance.
 */
export async function transcribeWithGroq(
  audio: Buffer,
  mimeType: string,
  prompt: string,
): Promise<GroqTranscriptionResult> {
  const apiKey = getGroqApiKey();
  const normalizedMime = normalizeAudioMimeType(mimeType);
  const ext = getAudioFileExtension(normalizedMime);

  const form = new FormData();
  const blob = new Blob([new Uint8Array(audio)], { type: normalizedMime });
  form.append("file", blob, `recording.${ext}`);
  form.append("model", GROQ_MODELS.stt);
  form.append("language", "en");
  form.append("temperature", "0");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  form.append("prompt", prompt);

  const response = await fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  if (response.status === 429 || response.status === 503) {
    const bodyText = await response.text().catch(() => "");
    throw new AiQuotaError(
      "groq",
      `Groq STT rate limit or quota exceeded (${response.status}): ${bodyText.slice(0, 200)}`,
      response.status,
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`Groq STT failed (${response.status}): ${bodyText.slice(0, 300)}`);
  }

  const data = (await response.json()) as GroqVerboseJsonResponse;
  const words: WordTiming[] = (data.words ?? [])
    .filter(
      (item): item is { word: string; start: number; end: number } =>
        typeof item.word === "string" &&
        typeof item.start === "number" &&
        typeof item.end === "number",
    )
    .map((item) => ({
      w: item.word.trim(),
      start: Math.round(item.start * 1000) / 1000,
      end: Math.round(item.end * 1000) / 1000,
    }))
    .filter((w) => w.w.length > 0);

  return {
    text: (data.text ?? "").trim(),
    words,
    segments: data.segments ?? [],
    model: GROQ_MODELS.stt,
  };
}

interface GroqChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

/**
 * Calls Groq Chat Completions in strict JSON object mode (`llama-3.3-70b-versatile`).
 */
export async function generateJsonWithGroq(
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string; model: string }> {
  const apiKey = getGroqApiKey();

  const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: GROQ_MODELS.analysis,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (response.status === 429 || response.status === 503) {
    const bodyText = await response.text().catch(() => "");
    throw new AiQuotaError(
      "groq",
      `Groq LLM rate limit or quota exceeded (${response.status}): ${bodyText.slice(0, 200)}`,
      response.status,
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`Groq analysis failed (${response.status}): ${bodyText.slice(0, 300)}`);
  }

  const data = (await response.json()) as GroqChatResponse;
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Groq returned an empty JSON response.");
  }

  return {
    text: content,
    model: GROQ_MODELS.analysis,
  };
}
