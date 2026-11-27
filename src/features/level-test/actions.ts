"use server";

import { revalidatePath } from "next/cache";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { CefrLevel, LevelTestMode } from "@/types/domain";
import { buildItemsForFormAndMode, selectNextLevelTestForm } from "./content/forms";
import { createLevelTestSchema, uuidSchema } from "./schemas";

export interface ActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

/**
 * Starts a new Level Test (`full` 5-part verified or `quick` 3-part check),
 * automatically rotating across curated test forms A–D so retakes are always unseen.
 */
export async function createLevelTestAction(
  mode: LevelTestMode = "full",
): Promise<ActionResult<{ testId: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = createLevelTestSchema.safeParse({ mode });
  if (!parsed.success) {
    return { ok: false, error: "Invalid test mode." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Please sign in to take the Level Test." };
  }

  const [{ data: profile }, { data: recentTests }] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    supabase
      .from("level_tests")
      .select("form_id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const localDate = getLocalToday(profile?.timezone || "UTC");
  const recentFormIds = (recentTests ?? []).map((r) => r.form_id);
  const selectedForm = selectNextLevelTestForm(recentFormIds);
  const specs = buildItemsForFormAndMode(selectedForm, parsed.data.mode);

  const { data: created, error: createError } = await supabase
    .from("level_tests")
    .insert({
      user_id: user.id,
      mode: parsed.data.mode,
      form_id: selectedForm.id,
      status: "in_progress",
      current_part_index: 0,
      local_date: localDate,
    })
    .select("id")
    .single();

  if (createError || !created) {
    return {
      ok: false,
      error: createError?.message ?? "Could not start the Level Test.",
    };
  }

  const itemRows = specs.map((spec) => ({
    test_id: created.id,
    user_id: user.id,
    part_key: spec.partKey,
    part_order: spec.partOrder,
    item_index: spec.itemIndex,
    target_cefr: spec.targetCefr,
    prompt_payload: spec.payload as unknown as Json,
    status: "pending",
  }));

  const { error: itemsError } = await supabase.from("level_test_items").insert(itemRows);
  if (itemsError) {
    await supabase.from("level_tests").delete().eq("id", created.id).eq("user_id", user.id);
    return {
      ok: false,
      error: `Failed to initialize test questions: ${itemsError.message}`,
    };
  }

  revalidatePath("/level-test");
  return { ok: true, data: { testId: created.id } };
}

/**
 * Marks an in-progress Level Test as abandoned so the user can start fresh cleanly.
 */
export async function abandonLevelTestAction(testId: string): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };
  const parsedId = uuidSchema.safeParse(testId);
  if (!parsedId.success) return { ok: false, error: "Invalid test ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Unauthorized." };

  const { error } = await supabase
    .from("level_tests")
    .update({ status: "abandoned" })
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .in("status", ["in_progress", "scoring"]);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/level-test");
  return { ok: true };
}

/**
 * Applies a completed Level Test's CEFR level directly to `profiles.cefr_level`
 * (and refreshes verified metadata) on explicit user confirmation.
 */
export async function applyLevelToProfileAction(
  testId: string,
): Promise<ActionResult<{ cefrLevel: CefrLevel }>> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };
  const parsedId = uuidSchema.safeParse(testId);
  if (!parsedId.success) return { ok: false, error: "Invalid test ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Unauthorized." };

  const { data: test, error: lookupError } = await supabase
    .from("level_tests")
    .select("id, status, cefr_level, overall_score, completed_at")
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();

  if (lookupError || !test || test.status !== "completed" || !test.cefr_level) {
    return { ok: false, error: "Completed Level Test not found." };
  }

  const cefrLevel = test.cefr_level as CefrLevel;

  const [{ error: profileErr }, { error: testErr }] = await Promise.all([
    supabase
      .from("profiles")
      .update({
        cefr_level: cefrLevel,
        verified_cefr_level: cefrLevel,
        verified_cefr_score: test.overall_score,
        verified_cefr_at: test.completed_at ?? new Date().toISOString(),
      })
      .eq("id", user.id),
    supabase
      .from("level_tests")
      .update({ applied_to_profile: true })
      .eq("id", test.id)
      .eq("user_id", user.id),
  ]);

  if (profileErr || testErr) {
    return { ok: false, error: profileErr?.message ?? testErr?.message ?? "Update failed." };
  }

  revalidatePath("/level-test");
  revalidatePath(`/level-test/${test.id}`);
  revalidatePath("/profile");
  revalidatePath("/today");
  revalidatePath("/progress");

  return { ok: true, data: { cefrLevel } };
}
