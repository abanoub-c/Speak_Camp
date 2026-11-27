import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { estimateContentRetentionFallback } from "@/lib/metrics/repeat-talk";
import type { AiProviderMode, ContentRetentionDetail } from "@/types/domain";
import { getGeminiClient, normalizeGeminiError } from "../gemini";
import { generateJsonWithGroq } from "../groq";
import {
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "../models";
import { coerceStringArray, extractStringFromUnknown, parseJsonLoose } from "../schemas";

const contentRetentionResponseSchema = z.object({
  retentionScore: z.coerce.number().min(0).max(100),
  retainedIdeas: coerceStringArray(20).default([]),
  droppedIdeas: coerceStringArray(20).default([]),
  summary: z
    .preprocess((v) => extractStringFromUnknown(v).slice(0, 400), z.string())
    .default(""),
});

const GEMINI_RETENTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    retentionScore: { type: Type.NUMBER },
    retainedIdeas: { type: Type.ARRAY, items: { type: Type.STRING } },
    droppedIdeas: { type: Type.ARRAY, items: { type: Type.STRING } },
    summary: { type: Type.STRING },
  },
  required: ["retentionScore", "retainedIdeas", "droppedIdeas", "summary"],
};

const RETENTION_SYSTEM_PROMPT = `You evaluate Content Retention in Nation's 4/3/2 Repeat Talk fluency exercise.
Compare the learner's Round 1 ideas/transcript against their final shorter-round transcript.
Return ONLY valid JSON:
- retentionScore: 0 to 100 (% of core idea units from Round 1 that were successfully kept in the final round, even if phrased more concisely).
- retainedIdeas: concise list of Round 1 ideas kept in the final round.
- droppedIdeas: concise list of Round 1 ideas omitted in the final round.
- summary: 1 encouraging sentence about how well they condensed their message while speeding up.`;

export interface ContentRetentionContext {
  topic: string;
  round1Ideas: readonly string[];
  round1Transcript: string;
  lastRoundTranscript: string;
  roundCount: number;
}

function buildRetentionUserPrompt(ctx: ContentRetentionContext): string {
  const ideasBlock =
    ctx.round1Ideas.length > 0
      ? ctx.round1Ideas.map((idea, idx) => `${idx + 1}. ${idea}`).join("\n")
      : "(Extract the main idea units from Round 1 transcript below.)";

  return `Topic: "${ctx.topic || "Repeat Talk"}"
Total rounds completed: ${ctx.roundCount}

Round 1 core idea units:
${ideasBlock}

Round 1 transcript:
"""
${ctx.round1Transcript}
"""

Final Round (Round ${ctx.roundCount}) transcript:
"""
${ctx.lastRoundTranscript}
"""

Return ONLY valid JSON with keys: retentionScore, retainedIdeas, droppedIdeas, summary.`;
}

/**
 * Evaluates Repeat Talk `rt_content_retention` using Gemini / Groq with automatic fallback,
 * gracefully degrading to the deterministic keyword overlap score if AI is unavailable.
 */
export async function evaluateContentRetentionWithFallback(
  ctx: ContentRetentionContext,
  mode: AiProviderMode = "auto",
): Promise<ContentRetentionDetail> {
  const fallbackScore = estimateContentRetentionFallback(
    ctx.round1Ideas,
    ctx.round1Transcript,
    ctx.lastRoundTranscript,
  );

  if (!ctx.round1Transcript.trim() || !ctx.lastRoundTranscript.trim()) {
    return {
      retentionScore: fallbackScore,
      retainedIdeas: [],
      droppedIdeas: [],
      summary: "Complete both the first and final rounds with speech to measure idea retention.",
      provider: "heuristic",
    };
  }

  const configured = getConfiguredAiProviders();
  const backends: Array<"gemini" | "groq"> = [];

  if (mode === "groq") {
    if (configured.groq) backends.push("groq");
  } else if (mode === "gemini") {
    if (configured.gemini) backends.push("gemini");
  } else {
    if (configured.gemini) backends.push("gemini");
    if (configured.groq) backends.push("groq");
  }

  const userPrompt = buildRetentionUserPrompt(ctx);

  for (let i = 0; i < backends.length; i++) {
    const backend = backends[i]!;
    try {
      let rawText = "";
      let providerLabel = "";

      if (backend === "gemini") {
        const ai = getGeminiClient();
        try {
          const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.analysis);
          const response = await ai.models.generateContent({
            model: GEMINI_MODELS.analysis,
            contents: [userPrompt],
            config: {
              systemInstruction: RETENTION_SYSTEM_PROMPT,
              responseMimeType: "application/json",
              responseSchema: GEMINI_RETENTION_SCHEMA,
              temperature: 0.15,
              ...(thinkingConfig ? { thinkingConfig } : {}),
            },
          });
          rawText = response.text?.trim() ?? "";
          providerLabel = `gemini:${GEMINI_MODELS.analysis}`;
        } catch (err) {
          throw normalizeGeminiError(err);
        }
      } else {
        const res = await generateJsonWithGroq(RETENTION_SYSTEM_PROMPT, userPrompt);
        rawText = res.text;
        providerLabel = `groq:${res.model}`;
      }

      const parsed = contentRetentionResponseSchema.parse(parseJsonLoose(rawText));
      return {
        retentionScore: Math.round(parsed.retentionScore * 10) / 10,
        retainedIdeas: parsed.retainedIdeas,
        droppedIdeas: parsed.droppedIdeas,
        summary: parsed.summary,
        provider: providerLabel,
      };
    } catch (err) {
      const hasNext = i < backends.length - 1;
      if (hasNext && (isQuotaOrRateLimitError(err) || mode === "auto")) {
        continue;
      }
      // Non-fatal: fall back cleanly to deterministic estimate
      break;
    }
  }

  return {
    retentionScore: fallbackScore,
    retainedIdeas: [],
    droppedIdeas: [],
    summary: `Estimated ${fallbackScore}% content overlap between Round 1 and Round ${ctx.roundCount}.`,
    provider: "heuristic",
  };
}
