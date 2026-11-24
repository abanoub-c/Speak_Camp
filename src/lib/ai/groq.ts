import { getAudioFileExtension, normalizeAudioMimeType } from "@/lib/audio/recorder";
import type { WordTiming } from "@/types/domain";
import { AiConfigError, AiQuotaError, GROQ_MODELS } from "./models";

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

// Cache discovered account models for 10 minutes to avoid extra round trips.
let cachedAccountModels: { ids: string[]; expiresAt: number } | null = null;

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

const NON_CHAT_MODEL_PATTERN =
  /whisper|tts|playai|orpheus|guard|safeguard|embed|rerank|vision-preview|distil-whisper/i;

async function fetchAccountGroqModels(apiKey: string): Promise<string[]> {
  if (cachedAccountModels && Date.now() < cachedAccountModels.expiresAt) {
    return cachedAccountModels.ids;
  }

  try {
    const res = await fetch(`${GROQ_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{ id?: string; active?: boolean }>;
    };
    const ids = (data.data ?? [])
      .filter((m) => typeof m.id === "string" && m.active !== false)
      .map((m) => m.id!);
    cachedAccountModels = { ids, expiresAt: Date.now() + 10 * 60 * 1000 };
    return ids;
  } catch {
    return [];
  }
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
 * Transcribes audio using Groq's Whisper API with automatic fallback between
 * `whisper-large-v3-turbo` and `whisper-large-v3`.
 */
export async function transcribeWithGroq(
  audio: Buffer,
  mimeType: string,
  prompt: string,
): Promise<GroqTranscriptionResult> {
  const apiKey = getGroqApiKey();
  const normalizedMime = normalizeAudioMimeType(mimeType);
  const ext = getAudioFileExtension(normalizedMime);

  const candidates = Array.from(new Set([GROQ_MODELS.stt, ...GROQ_MODELS.sttFallbacks]));
  let lastError: Error | null = null;
  let lastQuotaError: AiQuotaError | null = null;

  for (const model of candidates) {
    const form = new FormData();
    const blob = new Blob([new Uint8Array(audio)], { type: normalizedMime });
    form.append("file", blob, `recording.${ext}`);
    form.append("model", model);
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
      lastQuotaError = new AiQuotaError(
        "groq",
        `Groq STT rate limit or quota exceeded (${response.status}): ${bodyText.slice(0, 200)}`,
        response.status,
      );
      // Try next Whisper model (each Groq model has its own rate-limit bucket).
      continue;
    }

    if (response.status === 404) {
      const bodyText = await response.text().catch(() => "");
      lastError = new Error(`Groq STT model ${model} unavailable: ${bodyText.slice(0, 200)}`);
      continue;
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
      model,
    };
  }

  if (lastQuotaError) throw lastQuotaError;
  throw lastError ?? new Error("No Groq Whisper STT model was available on this account.");
}

interface GroqChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

async function callGroqChatOnce(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  useJsonObjectMode: boolean,
): Promise<{ status: number; ok: boolean; bodyText: string; data?: GroqChatResponse }> {
  const payload: Record<string, unknown> = {
    model,
    temperature: 0.1,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  if (useJsonObjectMode) {
    payload.response_format = { type: "json_object" };
  }

  const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const bodyText = await response.text().catch(() => "");
  let data: GroqChatResponse | undefined;
  if (response.ok) {
    try {
      data = JSON.parse(bodyText) as GroqChatResponse;
    } catch {
      data = undefined;
    }
  }

  return { status: response.status, ok: response.ok, bodyText, data };
}

/**
 * Calls Groq Chat Completions in JSON mode.
 * Automatically discovers and falls back to enabled chat models on the user's Groq account
 * if the default model returns 404 (`model_not_found`) or is decommissioned.
 */
export async function generateJsonWithGroq(
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string; model: string }> {
  const apiKey = getGroqApiKey();

  // Build initial prioritized candidate list, enriched with models actually active on this account.
  const accountModels = await fetchAccountGroqModels(apiKey);
  const accountChatModels = accountModels.filter((id) => !NON_CHAT_MODEL_PATTERN.test(id));
  const accountSet = new Set(accountChatModels);

  const preferredOrder = Array.from(
    new Set<string>([GROQ_MODELS.analysis, ...GROQ_MODELS.analysisFallbacks]),
  );

  // If `/models` returned a list, prioritize models known to exist on this key first,
  // then append any remaining chat models enabled on the account.
  const candidates =
    accountChatModels.length > 0
      ? [
          ...preferredOrder.filter((id) => accountSet.has(id)),
          ...accountChatModels.filter((id) => !preferredOrder.includes(id)),
        ]
      : preferredOrder;

  let lastError: Error | null = null;
  let lastQuotaError: AiQuotaError | null = null;

  for (const model of candidates) {
    let res = await callGroqChatOnce(apiKey, model, systemPrompt, userPrompt, true);

    // If a model rejects `response_format: json_object` (400), retry the same model without it.
    if (!res.ok && res.status === 400 && /response_format|json_validate_failed/i.test(res.bodyText)) {
      res = await callGroqChatOnce(apiKey, model, systemPrompt, userPrompt, false);
    }

    if (res.status === 429 || res.status === 503) {
      lastQuotaError = new AiQuotaError(
        "groq",
        `Groq LLM rate limit or quota exceeded (${res.status}): ${res.bodyText.slice(0, 200)}`,
        res.status,
      );
      // Try next Groq model — each model has its own independent TPM/RPM/TPD quota bucket.
      continue;
    }

    if (
      res.status === 404 ||
      (res.status === 400 && /model_not_found|decommissioned|not supported/i.test(res.bodyText))
    ) {
      lastError = new Error(`Groq model ${model} unavailable (${res.status}): ${res.bodyText.slice(0, 200)}`);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Groq analysis failed (${res.status}): ${res.bodyText.slice(0, 300)}`);
    }

    const content = res.data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      lastError = new Error(`Groq model ${model} returned an empty response.`);
      continue;
    }

    return { text: content, model };
  }

  if (lastQuotaError) throw lastQuotaError;
  throw (
    lastError ??
    new Error(
      "No active Groq chat model was accessible with your GROQ_API_KEY. Check Model Permissions in console.groq.com.",
    )
  );
}
