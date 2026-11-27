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

async function generateWithGemini(userPrompt: string): Promise<{ text: string; provider: string }> {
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
        temperature: 0.7,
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

/**
 * POST /api/ai/script
 * Generates a CEFR-calibrated ~1-minute spoken shadowing script (`docs/03_ARCHITECTURE.md §5.2`).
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
  const mode = parsed.data.provider ?? getDefaultAiProviderMode();
  const configured = getConfiguredAiProviders();
  const userPrompt = buildShadowingScriptUserPrompt({ topic, cefrLevel, accent });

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

  let rawResult: { text: string; provider: string } | null = null;
  let lastError: unknown = null;

  for (const engine of order) {
    try {
      rawResult =
        engine === "gemini"
          ? await generateWithGemini(userPrompt)
          : await generateWithGroq(userPrompt);
      break;
    } catch (err) {
      lastError = err;
      if (order.length > 1 && (isQuotaOrRateLimitError(err) || err instanceof AiConfigError)) {
        continue;
      }
      break;
    }
  }

  if (!rawResult) {
    if (lastError instanceof AiQuotaError) {
      return NextResponse.json(
        { error: "AI rate limit or quota reached. Please try again shortly." },
        { status: 429 },
      );
    }
    const message =
      lastError instanceof Error ? lastError.message : "Could not generate shadowing script.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  try {
    const validated = shadowingScriptResponseSchema.parse(parseJsonLoose(rawResult.text));
    const wordCount = countSpokenWords(validated.script);
    const targetWordBudget = SHADOWING_CEFR_WORD_BUDGETS[cefrLevel];
    const estimatedSeconds = Math.max(20, Math.round((wordCount / targetWordBudget) * 60));

    return NextResponse.json({
      title: validated.title,
      script: validated.script,
      wordCount,
      targetWordBudget,
      estimatedSeconds,
      provider: rawResult.provider,
    });
  } catch {
    return NextResponse.json(
      { error: "AI returned an invalid script format. Please try generating again." },
      { status: 502 },
    );
  }
}
