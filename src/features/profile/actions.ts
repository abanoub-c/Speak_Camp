"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getThemeSlug, isFreeTheme } from "@/features/gamification/shop";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ONBOARDED_COOKIE_NAME, ONBOARDED_COOKIE_OPTIONS } from "@/lib/supabase/onboarded-cookie";
import { createClient } from "@/lib/supabase/server";
import type { ThemeKey } from "@/types/domain";
import {
  normalizeTimeForDb,
  onboardingSchema,
  updateProfileSchema,
  updateThemeSchema,
  type OnboardingInput,
  type UpdateProfileInput,
} from "./schemas";

export type ProfileActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function completeOnboarding(
  rawInput: OnboardingInput,
): Promise<ProfileActionResult<{ redirectTo: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = onboardingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your onboarding details." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in to complete onboarding." };
  }

  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      display_name: parsed.data.displayName,
      cefr_level: parsed.data.cefrLevel,
      daily_goal_minutes: parsed.data.dailyGoalMinutes,
      timezone: parsed.data.timezone,
      reminder_time: normalizeTimeForDb(parsed.data.reminderTime),
      onboarded: true,
    },
    { onConflict: "id" },
  );

  if (error) {
    return { ok: false, error: error.message || "Could not save your profile." };
  }

  const cookieStore = await cookies();
  cookieStore.set(ONBOARDED_COOKIE_NAME, user.id, ONBOARDED_COOKIE_OPTIONS);

  revalidatePath("/", "layout");
  return { ok: true, data: { redirectTo: "/today" } };
}

export async function updateProfile(
  rawInput: UpdateProfileInput,
): Promise<ProfileActionResult<{ savedAt: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = updateProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please review your settings." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in to update your profile." };
  }

  // Ensure non-free shop skins are owned before saving
  if (!isFreeTheme(parsed.data.theme)) {
    const slug = getThemeSlug(parsed.data.theme);
    const { data: ownedTheme } = await supabase
      .from("user_inventory")
      .select("id, shop_items!inner(slug)")
      .eq("user_id", user.id)
      .eq("shop_items.slug", slug)
      .gt("quantity", 0)
      .maybeSingle();

    if (!ownedTheme) {
      return { ok: false, error: "Unlock this theme in the Shop before equipping it." };
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName,
      cefr_level: parsed.data.cefrLevel,
      daily_goal_minutes: parsed.data.dailyGoalMinutes,
      timezone: parsed.data.timezone,
      reminder_time: normalizeTimeForDb(parsed.data.reminderTime),
      theme: parsed.data.theme,
      filler_words: parsed.data.fillerWords,
      long_pause_ms: parsed.data.longPauseMs,
      streak_min_minutes: parsed.data.streakMinMinutes,
    })
    .eq("id", user.id);

  if (error) {
    return { ok: false, error: error.message || "Could not update profile." };
  }

  revalidatePath("/", "layout");
  revalidatePath("/profile");
  return { ok: true, data: { savedAt: new Date().toISOString() } };
}

export async function updateThemePreference(
  theme: ThemeKey,
): Promise<ProfileActionResult<undefined>> {
  if (!isSupabaseConfigured()) {
    return { ok: true, data: undefined };
  }

  const parsed = updateThemeSchema.safeParse({ theme });
  if (!parsed.success) {
    return { ok: false, error: "Unsupported theme." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: true, data: undefined };
  }

  if (!isFreeTheme(parsed.data.theme)) {
    const slug = getThemeSlug(parsed.data.theme);
    const { data: ownedTheme } = await supabase
      .from("user_inventory")
      .select("id, shop_items!inner(slug)")
      .eq("user_id", user.id)
      .eq("shop_items.slug", slug)
      .gt("quantity", 0)
      .maybeSingle();

    if (!ownedTheme) {
      return { ok: false, error: "Unlock this skin in the Shop first." };
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ theme: parsed.data.theme })
    .eq("id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/", "layout");
  revalidatePath("/shop");
  return { ok: true, data: undefined };
}
