"use server";

import { revalidatePath } from "next/cache";
import { AiConfigError, AiQuotaError, getDefaultAiProviderMode } from "@/lib/ai/models";
import { generateMistakeDrillPackWithFallback } from "@/lib/ai/providers/mistake-drill";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { CefrLevel, MistakeDrillPack, MistakeExampleItem, MistakeType } from "@/types/domain";
import { STARTER_MISTAKE_PRESETS } from "./constants";
import { normalizeMistakeIdentity } from "./lib/extract";
import { syncMistakesFromPastRecordings } from "./persist";
import {
  addMistakeInputSchema,
  generateDrillPackRequestSchema,
  mistakeIdSchema,
  type AddMistakeInput,
  type GenerateDrillPackRequest,
} from "./schemas";

export interface MistakeActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

/**
 * Generates (or refreshes) the AI explanation, 3 correct examples, and 5–10 targeted spoken
 * drill items for a mistake, caching them on the `mistakes` row for instant subsequent loads.
 */
export async function generateMistakeDrillPackAction(
  input: GenerateDrillPackRequest,
): Promise<
  MistakeActionResult<{
    explanation: string;
    examples: MistakeExampleItem[];
    drillPack: MistakeDrillPack;
  }>
> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = generateDrillPackRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid drill request.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "Please sign in first." };
  }

  const [{ data: mistake }, { data: occurrences }, { data: profile }] = await Promise.all([
    supabase
      .from("mistakes")
      .select("id, type, key, title, explanation, examples, drill_pack")
      .eq("id", parsed.data.mistakeId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("mistake_occurrences")
      .select("original, correction, context")
      .eq("mistake_id", parsed.data.mistakeId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("profiles")
      .select("cefr_level")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (!mistake) {
    return { success: false, error: "Mistake not found." };
  }

  const cefrLevel = ((profile?.cefr_level as CefrLevel) || "B1") as CefrLevel;
  const mode = parsed.data.provider ?? getDefaultAiProviderMode();

  // Return cached pack immediately unless forceRefresh requested
  if (
    !parsed.data.forceRefresh &&
    mistake.drill_pack &&
    typeof mistake.drill_pack === "object" &&
    !Array.isArray(mistake.drill_pack)
  ) {
    const cached = mistake.drill_pack as unknown as MistakeDrillPack;
    if (Array.isArray(cached.items) && cached.items.length >= 5) {
      const existingExamples = Array.isArray(mistake.examples)
        ? (mistake.examples as unknown as MistakeExampleItem[])
        : [];
      if (mistake.explanation && existingExamples.length >= 3) {
        return {
          success: true,
          data: {
            explanation: mistake.explanation,
            examples: existingExamples,
            drillPack: cached,
          },
        };
      }
    }
  }

  try {
    const generated = await generateMistakeDrillPackWithFallback(
      {
        mistakeType: mistake.type as MistakeType,
        mistakeKey: mistake.key,
        mistakeTitle: mistake.title,
        existingExplanation: mistake.explanation || undefined,
        cefrLevel,
        itemCount: parsed.data.itemCount,
        pastOccurrences: (occurrences ?? []).map((o) => ({
          original: o.original,
          correction: o.correction,
          context: o.context,
        })),
      },
      mode,
    );

    const drillPack: MistakeDrillPack = {
      generatedAt: new Date().toISOString(),
      cefrLevel,
      provider: generated.provider,
      items: generated.items,
    };

    const { error: updateErr } = await supabase
      .from("mistakes")
      .update({
        explanation: generated.explanation,
        examples: generated.examples as unknown as Json,
        drill_pack: drillPack as unknown as Json,
      })
      .eq("id", mistake.id)
      .eq("user_id", user.id);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    revalidatePath("/learn");
    revalidatePath("/learn/patterns");
    revalidatePath(`/learn/patterns/${mistake.id}`);

    return {
      success: true,
      data: {
        explanation: generated.explanation,
        examples: generated.examples,
        drillPack,
      },
    };
  } catch (err) {
    if (err instanceof AiConfigError) {
      return { success: false, error: err.message, code: "AI_CONFIG_MISSING" };
    }
    if (err instanceof AiQuotaError) {
      return {
        success: false,
        error: `${err.provider.toUpperCase()} quota or rate limit reached. Switch providers (Gemini ↔ Groq) and retry.`,
        code: "AI_QUOTA_EXCEEDED",
      };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : "Could not generate drill items.",
    };
  }
}

/**
 * Adds a mistake target (from a session result card, curated preset, or custom user input).
 * Idempotently groups into an existing mistake if the normalized key already exists.
 */
export async function addMistakeTargetAction(
  input: AddMistakeInput,
): Promise<MistakeActionResult<{ mistakeId: string; created: boolean }>> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = addMistakeInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid mistake details.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "Please sign in first." };
  }

  const identity = normalizeMistakeIdentity(
    parsed.data.type,
    parsed.data.key || parsed.data.title,
    parsed.data.title,
  );
  const preset = STARTER_MISTAKE_PRESETS.find((p) => p.key === identity.key);
  const nowIso = new Date().toISOString();

  const { data: existing, error: lookupError } = await supabase
    .from("mistakes")
    .select("id, occurrences, explanation, examples")
    .eq("user_id", user.id)
    .eq("key", identity.key)
    .maybeSingle();

  if (lookupError) {
    return { success: false, error: lookupError.message };
  }

  let mistakeId: string;
  let created = false;

  if (existing) {
    mistakeId = existing.id;
    const hasSample = Boolean(parsed.data.original || parsed.data.correction);
    await supabase
      .from("mistakes")
      .update({
        occurrences: existing.occurrences + (hasSample ? 1 : 0),
        last_seen_at: nowIso,
        explanation: existing.explanation || parsed.data.explanation || preset?.explanation || "",
        examples:
          Array.isArray(existing.examples) && existing.examples.length > 0
            ? existing.examples
            : ((preset?.examples ?? []) as unknown as Json),
      })
      .eq("id", existing.id)
      .eq("user_id", user.id);
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("mistakes")
      .insert({
        user_id: user.id,
        type: parsed.data.type,
        key: identity.key,
        title: parsed.data.title || identity.title,
        explanation: parsed.data.explanation || preset?.explanation || "",
        examples: (preset?.examples ?? []) as unknown as Json,
        occurrences: 1,
        last_seen_at: nowIso,
        status: "open",
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      return { success: false, error: insertError?.message ?? "Could not create mistake target." };
    }
    mistakeId = inserted.id;
    created = true;
  }

  if (parsed.data.original || parsed.data.correction) {
    await supabase.from("mistake_occurrences").insert({
      mistake_id: mistakeId,
      user_id: user.id,
      recording_id: parsed.data.recordingId ?? null,
      original: parsed.data.original,
      correction: parsed.data.correction,
      context: parsed.data.context,
    });
  }

  revalidatePath("/learn");
  revalidatePath("/learn/patterns");
  revalidatePath(`/learn/patterns/${mistakeId}`);
  revalidatePath("/today");

  return { success: true, data: { mistakeId, created } };
}

/**
 * Backfills recurring mistakes from the user's already-analyzed recordings.
 */
export async function syncPastSessionsMistakesAction(): Promise<
  MistakeActionResult<{ recordingsScanned: number; mistakesFound: number }>
> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "Please sign in first." };
  }

  try {
    const result = await syncMistakesFromPastRecordings(supabase, user.id);
    revalidatePath("/learn");
  revalidatePath("/learn/patterns");
    revalidatePath("/today");
    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Could not sync past sessions.",
    };
  }
}

/**
 * Deletes a mistake along with its occurrences, drill attempts, and stored drill audio files.
 */
export async function deleteMistakeAction(mistakeId: string): Promise<MistakeActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = mistakeIdSchema.safeParse(mistakeId);
  if (!parsed.success) {
    return { success: false, error: "Invalid mistake ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: "Please sign in first." };
  }

  const { data: attempts } = await supabase
    .from("drill_attempts")
    .select("audio_path")
    .eq("mistake_id", parsed.data)
    .eq("user_id", user.id);

  const audioPaths = (attempts ?? [])
    .map((a) => a.audio_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

  if (audioPaths.length > 0) {
    await supabase.storage.from("recordings").remove(audioPaths).catch(() => undefined);
  }

  const { error } = await supabase
    .from("mistakes")
    .delete()
    .eq("id", parsed.data)
    .eq("user_id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/learn");
  revalidatePath("/learn/patterns");
  revalidatePath("/today");
  return { success: true };
}
