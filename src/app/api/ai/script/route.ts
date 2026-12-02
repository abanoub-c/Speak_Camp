import { NextResponse } from "next/server";
import { SHADOWING_CEFR_WORD_BUDGETS } from "@/features/shadowing/constants";
import { generateScriptSchema } from "@/features/shadowing/schemas";
import { getGeminiClient, normalizeGeminiError } from "@/lib/ai/gemini";
import { generateJsonWithGroq } from "@/lib/ai/groq";
import {
  AiConfigError,
  AiQuotaError,
  GEMINI_MODELS,
  getConfiguredAiProviders,
  getDefaultAiProviderMode,
  getGeminiFastThinkingConfig,
  isQuotaOrRateLimitError,
} from "@/lib/ai/models";
import {
  buildShadowingScriptAdjustmentPrompt,
  buildShadowingScriptUserPrompt,
  GEMINI_SHADOWING_SCRIPT_SCHEMA,
  SHADOWING_SCRIPT_SYSTEM_PROMPT,
  shadowingScriptResponseSchema,
} from "@/lib/ai/prompts/shadowing-script";
import { parseJsonLoose } from "@/lib/ai/schemas";
import { countSpokenWords } from "@/lib/metrics/tokens";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

async function generateWithGemini(
  userPrompt: string,
  temperature = 0.7,
): Promise<{ text: string; provider: string }> {
  const ai = getGeminiClient();
  try {
    const thinkingConfig = getGeminiFastThinkingConfig(GEMINI_MODELS.analysis);
    const response = await ai.models.generateContent({
      model: GEMINI_MODELS.analysis,
      contents: userPrompt,
      config: {
        systemInstruction: SHADOWING_SCRIPT_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: GEMINI_SHADOWING_SCRIPT_SCHEMA,
        temperature,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });
    const text = response.text?.trim() ?? "";
    if (!text) {
      throw new Error("Gemini returned an empty script response.");
    }
    return { text, provider: `gemini:${GEMINI_MODELS.analysis}` };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

async function generateWithGroq(userPrompt: string): Promise<{ text: string; provider: string }> {
  const res = await generateJsonWithGroq(SHADOWING_SCRIPT_SYSTEM_PROMPT, userPrompt);
  return { text: res.text, provider: `groq:${res.model}` };
}

async function runWithProviderOrder(
  order: readonly ("gemini" | "groq")[],
  prompt: string,
  temperature = 0.7,
): Promise<{ result: { text: string; provider: string } | null; lastError: unknown }> {
  let rawResult: { text: string; provider: string } | null = null;
  let lastError: unknown = null;

  for (const engine of order) {
    try {
      rawResult =
        engine === "gemini"
          ? await generateWithGemini(prompt, temperature)
          : await generateWithGroq(prompt);
      break;
    } catch (err) {
      lastError = err;
      if (order.length > 1 && (isQuotaOrRateLimitError(err) || err instanceof AiConfigError)) {
        continue;
      }
      break;
    }
  }

  return { result: rawResult, lastError };
}

/**
 * POST /api/ai/script
 * Generates a CEFR- and WPM-calibrated ~1-minute spoken shadowing script (`docs/03_ARCHITECTURE.md §5.2`).
 * Automatically runs one fast length-calibration pass if the initial word count drifts > ±10%.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = generateScriptSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid script generation options." },
      { status: 400 },
    );
  }

  const { topic, cefrLevel, accent } = parsed.data;
  const targetWpm = parsed.data.targetWpm ?? SHADOWING_CEFR_WORD_BUDGETS[cefrLevel];
  const mode = parsed.data.provider ?? getDefaultAiProviderMode();
  const configured = getConfiguredAiProviders();
  const userPrompt = buildShadowingScriptUserPrompt({ topic, cefrLevel, accent, targetWpm });

  const order: Array<"gemini" | "groq"> =
    mode === "gemini"
      ? ["gemini"]
      : mode === "groq"
        ? ["groq"]
        : configured.gemini && configured.groq
          ? ["gemini", "groq"]
          : configured.gemini
            ? ["gemini"]
            : configured.groq
              ? ["groq"]
              : [];

  if (order.length === 0) {
    return NextResponse.json(
      { error: "No AI provider key configured. Add GEMINI_API_KEY or GROQ_API_KEY in .env.local." },
      { status: 503 },
    );
  }

  const firstAttempt = await runWithProviderOrder(order, userPrompt, 0.7);
  if (!firstAttempt.result) {
    if (firstAttempt.lastError instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "AI rate limit or quota reached. Please try again shortly." },
        { status: 429 },
      );
    }
    const message =
      firstAttempt.lastError instanceof Error
        ? firstAttempt.lastError.message
        : "Could not generate shadowing script.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  try {
    let validated = shadowingScriptResponseSchema.parse(parseJsonLoose(firstAttempt.result.text));
    let wordCount = countSpokenWords(validated.script);
    let provider = firstAttempt.result.provider;

    // If word count drifts outside [94%, 110%] of targetWpm, run one fast length-calibration pass
    const minAcceptable = Math.round(targetWpm * 0.94);
    const maxAcceptable = Math.round(targetWpm * 1.1);
    if (wordCount < minAcceptable || wordCount > maxAcceptable) {
      const adjustPrompt = buildShadowingScriptAdjustmentPrompt({
        title: validated.title,
        script: validated.script,
        currentWords: wordCount,
        targetWords: targetWpm,
        cefrLevel,
        accent,
      });
      const refined = await runWithProviderOrder(order, adjustPrompt, 0.45);
      if (refined.result) {
        try {
          const refinedParsed = shadowingScriptResponseSchema.parse(
            parseJsonLoose(refined.result.text),
          );
          const refinedWords = countSpokenWords(refinedParsed.script);
          // Keep the refined script if it moved closer to targetWpm
          if (Math.abs(refinedWords - targetWpm) < Math.abs(wordCount - targetWpm)) {
            validated = refinedParsed;
            wordCount = refinedWords;
            provider = refined.result.provider;
          }
        } catch {
          // Keep original valid script if refinement returned malformed JSON.
        }
      }
    }

    const estimatedSeconds = Math.max(20, Math.round((wordCount / targetWpm) * 60));

    return NextResponse.json({
      title: validated.title,
      script: validated.script,
      wordCount,
      targetWpm,
      targetWordBudget: targetWpm,
      estimatedSeconds,
      provider,
    });
  } catch {
    return NextResponse.json(
      { error: "AI returned an invalid script format. Please try generating again." },
      { status: 502 },
    );
  }
}
