import { Type, type Schema } from "@google/genai";
import { getGrowthCatalogItem } from "@/features/lessons/content/growth-catalog";
import { lessonContentSchema } from "@/features/lessons/schemas";
import { STARTER_MISTAKE_PRESETS } from "@/features/mistakes/constants";
import type { AiProviderMode, LessonContent } from "@/types/domain";
import { getGeminiClient, normalizeGeminiError } from "../gemini";
import { generateJsonWithGroq } from "../groq";
import {
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "../models";
import {
  buildDailyLessonUserPrompt,
  DAILY_LESSON_SYSTEM_PROMPT,
  type DailyLessonPromptContext,
} from "../prompts/daily-lesson";
import { parseJsonLoose } from "../schemas";

const GEMINI_DAILY_LESSON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    notice: {
      type: Type.OBJECT,
      properties: {
        yourSentence: { type: Type.STRING },
        correction: { type: Type.STRING },
        contextNote: { type: Type.STRING },
      },
      required: ["yourSentence", "correction"],
    },
    tryIt: {
      type: Type.OBJECT,
      properties: {
        instruction: { type: Type.STRING },
        hint: { type: Type.STRING },
      },
      required: ["instruction", "hint"],
    },
    learn: {
      type: Type.OBJECT,
      properties: {
        rule: { type: Type.STRING },
        chunk: { type: Type.STRING },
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
      },
      required: ["rule", "examples"],
    },
    practice: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          kind: { type: Type.STRING, enum: ["say_sentence", "transform"] },
          instruction: { type: Type.STRING },
          prompt: { type: Type.STRING },
          hint: { type: Type.STRING },
          targetAnswer: { type: Type.STRING },
          targetSeconds: { type: Type.INTEGER },
        },
        required: ["id", "kind", "instruction", "prompt", "hint", "targetAnswer"],
      },
    },
    useIt: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING },
        targetSeconds: { type: Type.INTEGER },
        modelIdea: { type: Type.STRING },
      },
      required: ["prompt", "targetSeconds", "modelIdea"],
    },
    focus: {
      type: Type.OBJECT,
      properties: {
        label: { type: Type.STRING },
        targetForms: { type: Type.ARRAY, items: { type: Type.STRING } },
        avoidForms: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["label", "targetForms", "avoidForms"],
    },
  },
  required: ["notice", "tryIt", "learn", "practice", "useIt", "focus"],
};

/**
 * Deterministic offline fallback so a Daily Lesson ALWAYS builds cleanly even when AI keys are missing or rate-limited.
 */
export function buildFallbackLessonContent(ctx: DailyLessonPromptContext): LessonContent {
  const growthItem = getGrowthCatalogItem(ctx.targetKey);
  if (growthItem) {
    const firstRec = ctx.recentTranscriptSnippets[0];
    return {
      notice: {
        yourSentence: growthItem.noticeFallback.yourSentence,
        recordingId: firstRec?.recordingId ?? null,
        correction: growthItem.noticeFallback.correction,
        contextNote: growthItem.noticeFallback.contextNote,
      },
      tryIt: {
        instruction: "Try saying an upgraded version aloud before seeing the model.",
        hint: growthItem.tryHint,
      },
      learn: {
        rule: growthItem.rule,
        chunk: growthItem.chunk,
        examples: growthItem.examples,
      },
      practice: growthItem.practice,
      useIt: {
        prompt: growthItem.usePrompt,
        targetSeconds: 60,
        modelIdea: growthItem.useModelIdea,
      },
      focus: growthItem.focus,
      reasonSummary: ctx.reasonSummary,
    };
  }

  const preset = STARTER_MISTAKE_PRESETS.find((p) => p.key === ctx.targetKey);
  const firstOcc = ctx.pastOccurrences[0];
  const yourSentence =
    firstOcc?.original || preset?.sampleOriginal || `Practice sentence for ${ctx.title}.`;
  const correction =
    firstOcc?.correction || preset?.sampleCorrection || `Speak clearly applying ${ctx.title}.`;
  const rule =
    ctx.existingExplanation ||
    preset?.explanation ||
    `Focus carefully on ${ctx.title} in short spoken sentences before using it in free speech.`;
  const examples =
    preset?.examples && preset.examples.length >= 3
      ? preset.examples
      : [
          {
            sentence: correction,
            highlight: correction.slice(0, 32),
            note: "Say this clean model smoothly aloud.",
          },
          {
            sentence: "I practice speaking for ten minutes every morning to build confidence.",
            highlight: "practice speaking",
            note: "Keep a steady conversational rhythm.",
          },
          {
            sentence: "Yesterday I noticed a real improvement in how smoothly I explained my ideas.",
            highlight: "real improvement",
            note: "Focus on clear articulation and steady pacing.",
          },
        ];

  const practice = [
    {
      id: "fb-1",
      kind: "transform" as const,
      instruction: "Fix this sentence aloud smoothly.",
      prompt: yourSentence,
      hint: `Watch out for: ${ctx.title}.`,
      targetAnswer: correction,
      targetSeconds: 15,
    },
    ...examples.slice(0, 3).map((ex, idx) => ({
      id: `fb-${idx + 2}`,
      kind: "say_sentence" as const,
      instruction: "Say this clean example aloud clearly.",
      prompt: ex.sentence,
      hint: ex.note,
      targetAnswer: ex.sentence,
      targetSeconds: 15,
    })),
    {
      id: "fb-5",
      kind: "transform" as const,
      instruction: "Say a corrected version of your sentence one more time at natural speed.",
      prompt: yourSentence,
      hint: "Say the whole sentence in one smooth breath.",
      targetAnswer: correction,
      targetSeconds: 15,
    },
  ];

  return {
    notice: {
      yourSentence,
      recordingId: firstOcc?.recordingId ?? null,
      correction,
      contextNote: firstOcc
        ? "Taken directly from your recent speaking recording."
        : `Targeted example for ${ctx.title}.`,
    },
    tryIt: {
      instruction: "Spot the slip and say the corrected sentence aloud first.",
      hint: `Pay close attention to ${ctx.title.toLowerCase()}.`,
    },
    learn: {
      rule,
      chunk: null,
      examples,
    },
    practice,
    useIt: {
      prompt: `Speak freely for 60 seconds about your week or a recent experience while paying special attention to ${ctx.title}.`,
      targetSeconds: 60,
      modelIdea: `Use clean examples of ${ctx.title} across 4–5 connected sentences.`,
    },
    focus: {
      label: ctx.title.slice(0, 48),
      targetForms: examples.slice(0, 3).map((e) => e.highlight).filter(Boolean),
      avoidForms: firstOcc?.original ? [firstOcc.original.slice(0, 60)] : [],
    },
    reasonSummary: ctx.reasonSummary,
  };
}

export interface GeneratedDailyLessonResult {
  content: LessonContent;
  provider: string;
}

export async function generateDailyLessonWithFallback(
  ctx: DailyLessonPromptContext,
  mode: AiProviderMode = "auto",
): Promise<GeneratedDailyLessonResult> {
  const configured = getConfiguredAiProviders();
  const backends: Array<{
    name: string;
    run: (system: string, user: string) => Promise<{ text: string; provider: string }>;
  }> = [];

  const geminiRunner = {
    name: `gemini:${GEMINI_MODELS.analysis}`,
    async run(systemPrompt: string, userPrompt: string) {
      const ai = getGeminiClient();
      try {
        const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.analysis);
        const res = await ai.models.generateContent({
          model: GEMINI_MODELS.analysis,
          contents: [userPrompt],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            responseSchema: GEMINI_DAILY_LESSON_SCHEMA,
            temperature: 0.4,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        const text = res.text?.trim();
        if (!text) throw new Error("Empty Gemini daily lesson response.");
        return { text, provider: `gemini:${GEMINI_MODELS.analysis}` };
      } catch (err) {
        throw normalizeGeminiError(err);
      }
    },
  };

  const groqRunner = {
    name: "groq",
    async run(systemPrompt: string, userPrompt: string) {
      const res = await generateJsonWithGroq(systemPrompt, userPrompt);
      return { text: res.text, provider: `groq:${res.model}` };
    },
  };

  if (mode === "gemini") {
    if (configured.gemini) backends.push(geminiRunner);
  } else if (mode === "groq") {
    if (configured.groq) backends.push(groqRunner);
  } else {
    if (configured.gemini) backends.push(geminiRunner);
    if (configured.groq) backends.push(groqRunner);
  }

  if (backends.length === 0) {
    return {
      content: buildFallbackLessonContent(ctx),
      provider: "fallback",
    };
  }

  const userPrompt = buildDailyLessonUserPrompt(ctx);
  const firstRecordingId =
    ctx.pastOccurrences[0]?.recordingId ?? ctx.recentTranscriptSnippets[0]?.recordingId ?? null;

  for (const backend of backends) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const retryPrompt =
          attempt === 0
            ? userPrompt
            : `${userPrompt}\n\nIMPORTANT: Return strictly valid JSON with exactly 3 examples and 5 practice items.`;
        const raw = await backend.run(DAILY_LESSON_SYSTEM_PROMPT, retryPrompt);
        const parsed = lessonContentSchema.safeParse(parseJsonLoose(raw.text));
        if (parsed.success) {
          const normalizedPractice = parsed.data.practice.slice(0, 5).map((item, idx) => ({
            ...item,
            id: item.id || `p-${idx + 1}`,
          }));
          return {
            content: {
              ...parsed.data,
              notice: {
                ...parsed.data.notice,
                recordingId: firstRecordingId,
              },
              practice: normalizedPractice,
              reasonSummary: ctx.reasonSummary,
            },
            provider: raw.provider,
          };
        }
      } catch (err) {
        if (isQuotaOrRateLimitError(err)) {
          break; // Move straight to fallback provider
        }
      }
    }
  }

  return {
    content: buildFallbackLessonContent(ctx),
    provider: "fallback",
  };
}
