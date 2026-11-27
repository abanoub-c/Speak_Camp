import {
  coachRoadmapAiSchema,
  taskRubricAiSchema,
} from "@/features/level-test/schemas";
import type { ComputedLevelTestResult } from "@/lib/metrics/cefr-scoring";
import { SKILL_LABELS } from "@/lib/metrics/cefr-scoring";
import type {
  AiProviderMode,
  LevelTestCoachSummary,
  LevelTestPartKey,
  LevelTestPromptPayload,
} from "@/types/domain";
import { getGeminiClient, normalizeGeminiError } from "../gemini";
import { generateJsonWithGroq } from "../groq";
import {
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "../models";
import {
  buildCoachRoadmapUserPrompt,
  buildTaskRubricUserPrompt,
  LEVEL_TEST_COACH_SYSTEM_PROMPT,
  LEVEL_TEST_RUBRIC_SYSTEM_PROMPT,
} from "../prompts/level-test";
import { parseJsonLoose } from "../schemas";

export interface TaskRubricResult {
  relevanceScore: number;
  lexicalRangeScore: number;
  taskCompletionScore: number;
  paraphraseScore?: number;
  contentRetentionScore?: number;
  retainedIdeas?: string[];
  missedIdeas?: string[];
  comment: string;
  provider: string;
}

async function runStructuredJsonWithFallback(
  systemPrompt: string,
  userPrompt: string,
  mode: AiProviderMode,
): Promise<{ text: string; provider: string }> {
  const configured = getConfiguredAiProviders();
  const chain: Array<"gemini" | "groq"> = [];

  if (mode === "groq") {
    if (configured.groq) chain.push("groq");
  } else if (mode === "gemini") {
    if (configured.gemini) chain.push("gemini");
  } else {
    if (configured.gemini) chain.push("gemini");
    if (configured.groq) chain.push("groq");
  }

  let lastError: unknown;

  for (let i = 0; i < chain.length; i++) {
    const engine = chain[i]!;
    try {
      if (engine === "gemini") {
        const ai = getGeminiClient();
        const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.analysis);
        const response = await ai.models.generateContent({
          model: GEMINI_MODELS.analysis,
          contents: [userPrompt],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            temperature: 0.2,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        const text = response.text?.trim();
        if (!text) throw new Error("Gemini returned empty JSON.");
        return { text, provider: `gemini:${GEMINI_MODELS.analysis}` };
      } else {
        const res = await generateJsonWithGroq(systemPrompt, userPrompt);
        return { text: res.text, provider: `groq:${res.model}` };
      }
    } catch (err) {
      lastError = engine === "gemini" ? normalizeGeminiError(err) : err;
      const hasNext = i < chain.length - 1;
      if (hasNext && (isQuotaOrRateLimitError(err) || mode === "auto")) {
        continue;
      }
      throw lastError;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("No AI provider configured.");
}

/**
 * Evaluates task relevance, lexical range, task completion, and (for Part 5) summary retention.
 * Falls back cleanly to a deterministic heuristic estimate if AI is unavailable so a test never crashes.
 */
export async function evaluateLevelTestTaskRubric(params: {
  partKey: LevelTestPartKey;
  prompt: LevelTestPromptPayload;
  transcript: string;
  fallbackCoherence: number;
  fallbackVocabPct: number;
  mode: AiProviderMode;
}): Promise<TaskRubricResult> {
  const trimmed = params.transcript.trim();
  if (!trimmed) {
    return {
      relevanceScore: 0,
      lexicalRangeScore: 0,
      taskCompletionScore: 0,
      ...(params.partKey === "listen_summarize"
        ? {
            contentRetentionScore: 0,
            paraphraseScore: 0,
            retainedIdeas: [],
            missedIdeas: params.prompt.expectedIdeas ?? [],
          }
        : {}),
      comment: "No speech was captured for this item.",
      provider: "fallback",
    };
  }

  try {
    const userPrompt = buildTaskRubricUserPrompt({
      partKey: params.partKey,
      prompt: params.prompt,
      transcript: trimmed,
    });
    const { text, provider } = await runStructuredJsonWithFallback(
      LEVEL_TEST_RUBRIC_SYSTEM_PROMPT,
      userPrompt,
      params.mode,
    );
    const parsed = taskRubricAiSchema.parse(parseJsonLoose(text));
    return { ...parsed, provider };
  } catch {
    // Graceful deterministic fallback
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    const baseRelevance = Math.min(92, Math.max(35, params.fallbackCoherence || 65));
    const baseLexical = Math.min(92, Math.max(30, 38 + params.fallbackVocabPct * 1.4));
    const baseCompletion = Math.min(90, Math.max(30, Math.round((wordCount / 90) * 85)));

    return {
      relevanceScore: Math.round(baseRelevance),
      lexicalRangeScore: Math.round(baseLexical),
      taskCompletionScore: Math.round(baseCompletion),
      ...(params.partKey === "listen_summarize"
        ? {
            contentRetentionScore: Math.round(baseRelevance * 0.9),
            paraphraseScore: Math.round(baseRelevance * 0.85),
            retainedIdeas: [],
            missedIdeas: [],
          }
        : {}),
      comment: "Scored automatically from your transcript fluency, structure, and vocabulary metrics.",
      provider: "heuristic-fallback",
    };
  }
}

/**
 * Deterministic fallback coach summary when LLM generation fails or is unconfigured.
 */
export function buildDeterministicCoachSummary(
  result: ComputedLevelTestResult,
): LevelTestCoachSummary {
  const sortedStrongest = [...result.skillList].sort((a, b) => b.score - a.score);
  const sortedWeakest = [...result.skillList].sort((a, b) => a.score - b.score);
  const top1 = sortedStrongest[0]!;
  const top2 = sortedStrongest[1]!;
  const weak1 = sortedWeakest[0]!;
  const weak2 = sortedWeakest[1]!;

  const nextLevelText = result.placement.nextCefrLevel
    ? `${result.placement.pointsToNextLevel} points away from ${result.placement.nextCefrLevel}`
    : "operating at C2 mastery";

  const headline = `You scored ${result.overallScore}/100 (${result.placement.subLevel}) — ${result.placement.bandProgressPct}% through ${result.placement.cefrLevel}, ${nextLevelText}.`;

  const strengths = [
    `${top1.label} is your standout strength at ${top1.score}/100 (${top1.subLevel}).`,
    `${top2.label} is also strong at ${top2.score}/100 (${top2.subLevel}), giving you a solid foundation.`,
  ];

  const bottlenecks: string[] = [];
  if (result.guardrailApplied && result.bottleneckSkillKey) {
    const bn = result.skills[result.bottleneckSkillKey];
    bottlenecks.push(
      `${bn.label} (${bn.score}/100 · ${bn.subLevel}) is currently capping your overall CEFR level (weighted average was ${result.rawWeightedScore}/100).`,
    );
  } else {
    bottlenecks.push(
      `Raising ${weak1.label} (${weak1.score}/100) and ${weak2.label} (${weak2.score}/100) will deliver the fastest jump toward ${result.placement.nextCefrLevel ?? "C2+"}.`,
    );
  }

  const nextLevelPlan = [
    `Run 4/3/2 Repeat Talk sessions 4×/week focusing on smooth delivery and reducing hesitation.`,
    `Shadow ${result.placement.nextCefrLevel ?? "C2"}-level audio for 15 minutes daily to internalize natural stress and phrasing.`,
    `Drill your recurring speaking patterns in Fix Your Mistakes until they reach mastered status.`,
  ];

  const focusNames = result.priorityFocusSkills.map((k) => SKILL_LABELS[k]).join(" & ");
  const recommendedCampFocus = `A 21-day ${result.placement.nextCefrLevel ?? "C2"} Sprint targeting ${focusNames}.`;

  return {
    headline,
    strengths,
    bottlenecks,
    nextLevelPlan,
    recommendedCampFocus,
    recommendedCampMetrics: result.recommendedCampMetrics,
    guardrailApplied: result.guardrailApplied,
    bottleneckSkillKey: result.bottleneckSkillKey,
    rawWeightedScore: result.rawWeightedScore,
    provider: "deterministic",
  };
}

/**
 * Generates the personalized AI Coach Roadmap for a completed Level Test,
 * falling back cleanly to `buildDeterministicCoachSummary` if AI is unavailable.
 */
export async function generateLevelTestCoachSummary(params: {
  result: ComputedLevelTestResult;
  mode: "full" | "quick";
  sampleHighlights: string[];
  aiMode: AiProviderMode;
}): Promise<LevelTestCoachSummary> {
  const fallback = buildDeterministicCoachSummary(params.result);

  try {
    const userPrompt = buildCoachRoadmapUserPrompt({
      result: params.result,
      mode: params.mode,
      sampleHighlights: params.sampleHighlights,
    });
    const { text, provider } = await runStructuredJsonWithFallback(
      LEVEL_TEST_COACH_SYSTEM_PROMPT,
      userPrompt,
      params.aiMode,
    );
    const parsed = coachRoadmapAiSchema.parse(parseJsonLoose(text));
    return {
      ...parsed,
      recommendedCampMetrics: params.result.recommendedCampMetrics,
      guardrailApplied: params.result.guardrailApplied,
      bottleneckSkillKey: params.result.bottleneckSkillKey,
      rawWeightedScore: params.result.rawWeightedScore,
      provider,
    };
  } catch {
    return fallback;
  }
}
