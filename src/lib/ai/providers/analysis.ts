import type { AiAnalysisPayload, AiProviderMode } from "@/types/domain";
import { getGeminiClient, normalizeGeminiError } from "../gemini";
import { generateJsonWithGroq } from "../groq";
import {
  AiConfigError,
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "../models";
import {
  ANALYSIS_SYSTEM_PROMPT,
  buildAnalysisUserPrompt,
  type AnalysisPromptContext,
} from "../prompts/analysis";
import {
  aiAnalysisSchema,
  GEMINI_ANALYSIS_RESPONSE_SCHEMA,
  parseJsonLoose,
} from "../schemas";

export interface AnalysisExecutionResult {
  analysis: AiAnalysisPayload;
  provider: string;
  fallbackUsed: boolean;
}

interface AnalysisBackend {
  readonly name: string;
  runRaw(systemPrompt: string, userPrompt: string): Promise<{ text: string; provider: string }>;
}

const geminiBackend: AnalysisBackend = {
  name: `gemini:${GEMINI_MODELS.analysis}`,
  async runRaw(systemPrompt, userPrompt) {
    const ai = getGeminiClient();
    try {
      const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.analysis);
      const response = await ai.models.generateContent({
        model: GEMINI_MODELS.analysis,
        contents: [userPrompt],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          responseSchema: GEMINI_ANALYSIS_RESPONSE_SCHEMA,
          temperature: 0.15,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error("Gemini returned an empty analysis response.");
      }
      return { text, provider: `gemini:${GEMINI_MODELS.analysis}` };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },
};

const groqBackend: AnalysisBackend = {
  name: "groq",
  async runRaw(systemPrompt, userPrompt) {
    const res = await generateJsonWithGroq(systemPrompt, userPrompt);
    return { text: res.text, provider: `groq:${res.model}` };
  },
};

async function runWithParseRetry(
  backend: AnalysisBackend,
  ctx: AnalysisPromptContext,
): Promise<{ analysis: AiAnalysisPayload; provider: string }> {
  const userPrompt = buildAnalysisUserPrompt(ctx);
  let lastParseError: unknown;

  // Retry once on JSON / Zod parse failure (Architecture §5.1).
  for (let attempt = 0; attempt < 2; attempt++) {
    const promptForAttempt =
      attempt === 0
        ? userPrompt
        : `${userPrompt}\n\nIMPORTANT: Your previous response could not be parsed as valid JSON. Return ONLY a strictly valid JSON object with all required keys.`;

    const { text, provider } = await backend.runRaw(ANALYSIS_SYSTEM_PROMPT, promptForAttempt);
    try {
      const rawJson = parseJsonLoose(text);
      const parsed = aiAnalysisSchema.parse(rawJson);
      return { analysis: parsed, provider };
    } catch (err) {
      lastParseError = err;
    }
  }

  throw new Error(
    `AI analysis response failed schema validation (${backend.name}): ${
      lastParseError instanceof Error ? lastParseError.message : "invalid JSON"
    }`,
  );
}

/**
 * Evaluates a verbatim transcript with Gemini and/or Groq.
 * In `auto` mode, automatically fails over to the secondary LLM on quota/429 errors.
 */
export async function analyzeTranscriptWithFallback(
  ctx: AnalysisPromptContext,
  mode: AiProviderMode,
): Promise<AnalysisExecutionResult> {
  if (!ctx.transcript.trim()) {
    return {
      analysis: {
        sentences: [],
        grammarErrors: [],
        fillers: [],
        repairs: [],
        linkers: [],
        vocabulary: { b2PlusRatio: 0, cefrEstimate: "A1" },
        coherence: {
          score: 0,
          comment: "No intelligible speech was detected in this recording.",
        },
        contentIdeas: [],
        mistakes: [],
        feedback: {
          strengths: [],
          improvements: ["Check your microphone level and try recording again."],
          tip: "Speak clearly close to your microphone for at least 15–30 seconds.",
        },
      },
      provider: "none",
      fallbackUsed: false,
    };
  }

  const configured = getConfiguredAiProviders();
  const chain: AnalysisBackend[] = [];

  if (mode === "groq") {
    if (!configured.groq) {
      throw new AiConfigError(
        "GROQ_API_KEY is missing. Add GROQ_API_KEY to .env.local or switch provider to Gemini.",
      );
    }
    chain.push(groqBackend);
  } else if (mode === "gemini") {
    if (!configured.gemini) {
      throw new AiConfigError(
        "GEMINI_API_KEY is missing. Add GEMINI_API_KEY to .env.local or switch provider to Groq.",
      );
    }
    chain.push(geminiBackend);
  } else {
    if (configured.gemini) chain.push(geminiBackend);
    if (configured.groq) chain.push(groqBackend);
  }

  if (chain.length === 0) {
    throw new AiConfigError(
      "No AI analysis API key is configured. Add GEMINI_API_KEY and/or GROQ_API_KEY to .env.local.",
    );
  }

  let lastError: unknown;
  for (let i = 0; i < chain.length; i++) {
    const backend = chain[i]!;
    try {
      const result = await runWithParseRetry(backend, ctx);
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

  throw lastError instanceof Error ? lastError : new Error("Transcript analysis failed.");
}
