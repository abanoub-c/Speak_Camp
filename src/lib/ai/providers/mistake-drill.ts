import { Type, type Schema } from "@google/genai";
import {
  aiDrillEvalResponseSchema,
  aiDrillPackResponseSchema,
  type AiDrillEvalResponse,
  type AiDrillPackResponse,
} from "@/features/mistakes/schemas";
import type { AiProviderMode, DrillItem, MistakeExampleItem } from "@/types/domain";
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
  buildDrillEvalUserPrompt,
  buildMistakeDrillUserPrompt,
  DRILL_EVAL_SYSTEM_PROMPT,
  MISTAKE_DRILL_SYSTEM_PROMPT,
  type DrillEvalPromptContext,
  type DrillPackPromptContext,
} from "../prompts/mistake-drill";
import { parseJsonLoose } from "../schemas";

const GEMINI_DRILL_PACK_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    explanation: { type: Type.STRING },
    examples: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sentence: { type: Type.STRING },
          highlight: { type: Type.STRING },
          note: { type: Type.STRING },
        },
        required: ["sentence", "highlight", "note"],
      },
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          kind: { type: Type.STRING, enum: ["say_sentence", "transform", "mini_talk"] },
          instruction: { type: Type.STRING },
          prompt: { type: Type.STRING },
          hint: { type: Type.STRING },
          targetAnswer: { type: Type.STRING },
          targetSeconds: { type: Type.INTEGER },
        },
        required: ["id", "kind", "instruction", "prompt", "hint", "targetAnswer"],
      },
    },
  },
  required: ["explanation", "examples", "items"],
};

const GEMINI_DRILL_EVAL_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    passed: { type: Type.BOOLEAN },
    score: { type: Type.NUMBER },
    feedback: { type: Type.STRING },
    improvedSentence: { type: Type.STRING },
  },
  required: ["passed", "score", "feedback", "improvedSentence"],
};

interface JsonLlmBackend {
  readonly name: string;
  runRaw(
    systemPrompt: string,
    userPrompt: string,
    geminiSchema: Schema,
    temperature: number,
  ): Promise<{ text: string; provider: string }>;
}

const geminiJsonBackend: JsonLlmBackend = {
  name: `gemini:${GEMINI_MODELS.analysis}`,
  async runRaw(systemPrompt, userPrompt, geminiSchema, temperature) {
    const ai = getGeminiClient();
    try {
      const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.analysis);
      const response = await ai.models.generateContent({
        model: GEMINI_MODELS.analysis,
        contents: [userPrompt],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          responseSchema: geminiSchema,
          temperature,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error("Gemini returned an empty response.");
      }
      return { text, provider: `gemini:${GEMINI_MODELS.analysis}` };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },
};

const groqJsonBackend: JsonLlmBackend = {
  name: "groq",
  async runRaw(systemPrompt, userPrompt) {
    const res = await generateJsonWithGroq(systemPrompt, userPrompt);
    return { text: res.text, provider: `groq:${res.model}` };
  },
};

function resolveChain(mode: AiProviderMode): JsonLlmBackend[] {
  const configured = getConfiguredAiProviders();
  const chain: JsonLlmBackend[] = [];

  if (mode === "groq") {
    if (!configured.groq) {
      throw new AiConfigError(
        "GROQ_API_KEY is missing. Add GROQ_API_KEY to .env.local or switch provider to Gemini.",
      );
    }
    chain.push(groqJsonBackend);
  } else if (mode === "gemini") {
    if (!configured.gemini) {
      throw new AiConfigError(
        "GEMINI_API_KEY is missing. Add GEMINI_API_KEY to .env.local or switch provider to Groq.",
      );
    }
    chain.push(geminiJsonBackend);
  } else {
    if (configured.gemini) chain.push(geminiJsonBackend);
    if (configured.groq) chain.push(groqJsonBackend);
  }

  if (chain.length === 0) {
    throw new AiConfigError(
      "No AI API key is configured. Add GEMINI_API_KEY and/or GROQ_API_KEY to .env.local.",
    );
  }

  return chain;
}

async function runStructuredWithFallback<T>(params: {
  mode: AiProviderMode;
  systemPrompt: string;
  userPrompt: string;
  geminiSchema: Schema;
  temperature: number;
  parse: (raw: unknown) => T;
}): Promise<{ data: T; provider: string; fallbackUsed: boolean }> {
  const chain = resolveChain(params.mode);
  let lastError: unknown;

  for (let i = 0; i < chain.length; i++) {
    const backend = chain[i]!;
    try {
      let lastParseErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        const promptForAttempt =
          attempt === 0
            ? params.userPrompt
            : `${params.userPrompt}\n\nIMPORTANT: Your previous response could not be parsed. Return ONLY a strictly valid JSON object matching the schema.`;

        const { text, provider } = await backend.runRaw(
          params.systemPrompt,
          promptForAttempt,
          params.geminiSchema,
          params.temperature,
        );
        try {
          const rawJson = parseJsonLoose(text);
          const data = params.parse(rawJson);
          return { data, provider, fallbackUsed: i > 0 };
        } catch (err) {
          lastParseErr = err;
        }
      }

      throw new Error(
        `AI JSON validation failed (${backend.name}): ${
          lastParseErr instanceof Error ? lastParseErr.message : "invalid JSON"
        }`,
      );
    } catch (err) {
      lastError = err;
      const hasNext = i < chain.length - 1;
      if (hasNext && (isQuotaOrRateLimitError(err) || params.mode === "auto")) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("AI request failed.");
}

export interface GeneratedDrillPackResult {
  explanation: string;
  examples: MistakeExampleItem[];
  items: DrillItem[];
  provider: string;
  fallbackUsed: boolean;
}

/**
 * Generates an explanation, 3 examples, and 5–10 targeted spoken drill items
 * for a recurring mistake using Gemini with automatic Groq fallback.
 */
export async function generateMistakeDrillPackWithFallback(
  ctx: DrillPackPromptContext,
  mode: AiProviderMode,
): Promise<GeneratedDrillPackResult> {
  const userPrompt = buildMistakeDrillUserPrompt(ctx);

  const { data, provider, fallbackUsed } = await runStructuredWithFallback<AiDrillPackResponse>({
    mode,
    systemPrompt: MISTAKE_DRILL_SYSTEM_PROMPT,
    userPrompt,
    geminiSchema: GEMINI_DRILL_PACK_SCHEMA,
    temperature: 0.45,
    parse: (raw) => aiDrillPackResponseSchema.parse(raw),
  });

  const normalizedExamples: MistakeExampleItem[] = data.examples.slice(0, 3).map((ex) => ({
    sentence: ex.sentence,
    highlight: ex.highlight || ex.sentence.split(/\s+/).slice(0, 3).join(" "),
    note: ex.note || "Natural spoken phrasing.",
  }));

  const normalizedItems: DrillItem[] = data.items.map((item, idx) => ({
    id: item.id?.trim() || `drill-${idx + 1}`,
    kind: item.kind,
    instruction: item.instruction,
    prompt: item.prompt,
    hint: item.hint,
    targetAnswer: item.targetAnswer,
    ...(item.kind === "mini_talk"
      ? { targetSeconds: item.targetSeconds ?? 25 }
      : item.targetSeconds
        ? { targetSeconds: item.targetSeconds }
        : {}),
  }));

  return {
    explanation: data.explanation,
    examples: normalizedExamples,
    items: normalizedItems,
    provider,
    fallbackUsed,
  };
}

export interface EvaluatedDrillResult extends AiDrillEvalResponse {
  provider: string;
  fallbackUsed: boolean;
}

/**
 * Evaluates a learner's spoken drill attempt transcript against the targeted mistake.
 */
export async function evaluateDrillAttemptWithFallback(
  ctx: DrillEvalPromptContext,
  mode: AiProviderMode,
): Promise<EvaluatedDrillResult> {
  const cleanTranscript = ctx.transcript.trim();
  if (!cleanTranscript) {
    return {
      passed: false,
      score: 0,
      feedback:
        "No intelligible speech was heard in this recording. Check your mic and speak clearly into it.",
      improvedSentence: ctx.targetAnswer || ctx.itemPrompt,
      provider: "none",
      fallbackUsed: false,
    };
  }

  const userPrompt = buildDrillEvalUserPrompt(ctx);
  const { data, provider, fallbackUsed } = await runStructuredWithFallback<AiDrillEvalResponse>({
    mode,
    systemPrompt: DRILL_EVAL_SYSTEM_PROMPT,
    userPrompt,
    geminiSchema: GEMINI_DRILL_EVAL_SCHEMA,
    temperature: 0.15,
    parse: (raw) => aiDrillEvalResponseSchema.parse(raw),
  });

  // Objective guardrails for filler & pause habit drills so measured audio facts stay respected.
  let passed = data.passed;
  let score = data.score;
  let feedback = data.feedback;

  if (ctx.mistakeType === "filler" && ctx.targetFillerWord && ctx.fillerWordCount >= 2) {
    passed = false;
    score = Math.min(score, 62);
    feedback = `You used "${ctx.targetFillerWord}" ${ctx.fillerWordCount} times in this short drill. ${feedback}`;
  } else if (ctx.mistakeType === "pause" && ctx.longPauseCount >= 2 && ctx.itemKind !== "mini_talk") {
    passed = false;
    score = Math.min(score, 65);
    feedback = `Detected ${ctx.longPauseCount} long pauses in this short sentence. Try delivering it in one smooth breath. ${feedback}`;
  }

  return {
    passed,
    score,
    feedback,
    improvedSentence: data.improvedSentence || ctx.targetAnswer,
    provider,
    fallbackUsed,
  };
}
