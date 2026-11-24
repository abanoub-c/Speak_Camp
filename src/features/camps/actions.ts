"use server";

import { revalidatePath } from "next/cache";
import { completeCampAndAwardBonus } from "@/features/gamification/engine";
import {
  calculateEndDateFromDays,
  countPracticeDays,
  getInitialCampStatus,
} from "@/lib/date/camp-days";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { normalizeTimeForDb } from "@/features/profile/schemas";
import type { Json } from "@/types/database";
import type { CampStatus, GamificationRewardSummary } from "@/types/domain";
import {
  campIdSchema,
  createCampSchema,
  updateCampSchema,
  type CreateCampInput,
  type UpdateCampInput,
} from "./schemas";

export type CampActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function getAuthenticatedUserWithTz() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, user: null, timezone: "UTC" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();

  return {
    supabase,
    user,
    timezone: profile?.timezone ?? "UTC",
  };
}

export async function createCamp(
  rawInput: CreateCampInput,
): Promise<CampActionResult<{ campId: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = createCampSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your camp settings." };
  }

  const { supabase, user, timezone } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in to create a camp." };
  }

  const data = parsed.data;
  const practiceDays = countPracticeDays(data.startDate, data.endDate, data.practiceWeekdays);
  if (practiceDays < 1 || practiceDays > 365) {
    return {
      ok: false,
      error: "Selected date range and weekdays must include between 1 and 365 practice days.",
    };
  }

  const localToday = getLocalToday(timezone);
  const initialStatus = getInitialCampStatus(data.startDate, data.endDate, localToday);

  const { data: insertedCamp, error: campError } = await supabase
    .from("camps")
    .insert({
      user_id: user.id,
      name: data.name,
      emoji: data.emoji,
      color: data.color,
      description: data.description,
      start_date: data.startDate,
      end_date: data.endDate,
      num_days: practiceDays,
      practice_weekdays: data.practiceWeekdays,
      reminder_time: normalizeTimeForDb(data.reminderTime),
      status: initialStatus,
      completed_at: initialStatus === "completed" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();

  if (campError || !insertedCamp) {
    return { ok: false, error: campError?.message ?? "Could not create camp." };
  }

  const exerciseRows = data.exercises.map((exercise, index) => ({
    camp_id: insertedCamp.id,
    user_id: user.id,
    exercise_type: exercise.exerciseType,
    settings: exercise.settings as unknown as Json,
    sort_order: index,
  }));

  const { error: exError } = await supabase.from("camp_exercises").insert(exerciseRows);
  if (exError) {
    await supabase.from("camps").delete().eq("id", insertedCamp.id).eq("user_id", user.id);
    return { ok: false, error: exError.message || "Could not save camp exercises." };
  }

  if (data.goals.length > 0) {
    const goalRows = data.goals.map((goal) => ({
      camp_id: insertedCamp.id,
      user_id: user.id,
      metric_key: goal.metricKey,
      target: goal.target,
      direction: goal.direction,
    }));

    const { error: goalError } = await supabase.from("camp_goals").insert(goalRows);
    if (goalError) {
      await supabase.from("camps").delete().eq("id", insertedCamp.id).eq("user_id", user.id);
      return { ok: false, error: goalError.message || "Could not save camp goals." };
    }
  }

  revalidatePath("/camps");
  revalidatePath("/today");
  return { ok: true, data: { campId: insertedCamp.id } };
}

export async function updateCamp(
  campId: string,
  rawInput: UpdateCampInput,
): Promise<CampActionResult<{ campId: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!campIdSchema.safeParse(campId).success) {
    return { ok: false, error: "Invalid camp ID." };
  }

  const parsed = updateCampSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your camp settings." };
  }

  const { supabase, user, timezone } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in to update a camp." };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("camps")
    .select("id, status, camp_goals(metric_key, achieved_at)")
    .eq("id", campId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false, error: "Camp not found." };
  }

  const data = parsed.data;
  const practiceDays = countPracticeDays(data.startDate, data.endDate, data.practiceWeekdays);
  if (practiceDays < 1 || practiceDays > 365) {
    return {
      ok: false,
      error: "Selected date range and weekdays must include between 1 and 365 practice days.",
    };
  }

  const localToday = getLocalToday(timezone);
  const nextStatus =
    existing.status === "paused" ||
    existing.status === "abandoned" ||
    existing.status === "draft"
      ? existing.status
      : getInitialCampStatus(data.startDate, data.endDate, localToday);

  const { error: updateError } = await supabase
    .from("camps")
    .update({
      name: data.name,
      emoji: data.emoji,
      color: data.color,
      description: data.description,
      start_date: data.startDate,
      end_date: data.endDate,
      num_days: practiceDays,
      practice_weekdays: data.practiceWeekdays,
      reminder_time: normalizeTimeForDb(data.reminderTime),
      status: nextStatus,
      completed_at: nextStatus === "completed" ? new Date().toISOString() : null,
    })
    .eq("id", campId)
    .eq("user_id", user.id);

  if (updateError) {
    return { ok: false, error: updateError.message || "Could not update camp." };
  }

  const { error: deleteExError } = await supabase
    .from("camp_exercises")
    .delete()
    .eq("camp_id", campId)
    .eq("user_id", user.id);

  if (deleteExError) {
    return { ok: false, error: deleteExError.message || "Could not update camp exercises." };
  }

  const exerciseRows = data.exercises.map((exercise, index) => ({
    camp_id: campId,
    user_id: user.id,
    exercise_type: exercise.exerciseType,
    settings: exercise.settings as unknown as Json,
    sort_order: index,
  }));

  const { error: insertExError } = await supabase.from("camp_exercises").insert(exerciseRows);
  if (insertExError) {
    return { ok: false, error: insertExError.message || "Could not save camp exercises." };
  }

  const achievedByMetric = new Map<string, string | null>();
  for (const g of existing.camp_goals ?? []) {
    achievedByMetric.set(g.metric_key, g.achieved_at);
  }

  const { error: deleteGoalError } = await supabase
    .from("camp_goals")
    .delete()
    .eq("camp_id", campId)
    .eq("user_id", user.id);

  if (deleteGoalError) {
    return { ok: false, error: deleteGoalError.message || "Could not update camp goals." };
  }

  if (data.goals.length > 0) {
    const goalRows = data.goals.map((goal) => ({
      camp_id: campId,
      user_id: user.id,
      metric_key: goal.metricKey,
      target: goal.target,
      direction: goal.direction,
      achieved_at: achievedByMetric.get(goal.metricKey) ?? null,
    }));

    const { error: insertGoalError } = await supabase.from("camp_goals").insert(goalRows);
    if (insertGoalError) {
      return { ok: false, error: insertGoalError.message || "Could not save camp goals." };
    }
  }

  revalidatePath("/camps");
  revalidatePath(`/camps/${campId}`);
  revalidatePath("/today");
  return { ok: true, data: { campId } };
}

export async function togglePauseCamp(
  campId: string,
): Promise<CampActionResult<{ status: CampStatus }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!campIdSchema.safeParse(campId).success) {
    return { ok: false, error: "Invalid camp ID." };
  }

  const { supabase, user, timezone } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { data: camp, error: fetchError } = await supabase
    .from("camps")
    .select("id, status, start_date, end_date")
    .eq("id", campId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError || !camp) {
    return { ok: false, error: "Camp not found." };
  }

  if (camp.status === "completed" || camp.status === "abandoned") {
    return { ok: false, error: "Finished camps cannot be paused or resumed." };
  }

  const localToday = getLocalToday(timezone);
  const nextStatus: CampStatus =
    camp.status === "paused"
      ? getInitialCampStatus(camp.start_date, camp.end_date, localToday)
      : "paused";

  const { error: updateError } = await supabase
    .from("camps")
    .update({ status: nextStatus })
    .eq("id", campId)
    .eq("user_id", user.id);

  if (updateError) {
    return { ok: false, error: updateError.message || "Could not update camp status." };
  }

  revalidatePath("/camps");
  revalidatePath(`/camps/${campId}`);
  revalidatePath("/today");
  return { ok: true, data: { status: nextStatus } };
}

export async function endCampEarly(
  campId: string,
): Promise<CampActionResult<{ status: CampStatus }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!campIdSchema.safeParse(campId).success) {
    return { ok: false, error: "Invalid camp ID." };
  }

  const { supabase, user } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { error } = await supabase
    .from("camps")
    .update({
      status: "abandoned",
      completed_at: new Date().toISOString(),
    })
    .eq("id", campId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message || "Could not end camp early." };
  }

  revalidatePath("/camps");
  revalidatePath(`/camps/${campId}`);
  revalidatePath("/today");
  return { ok: true, data: { status: "abandoned" } };
}

export async function completeCampAction(
  campId: string,
): Promise<CampActionResult<{ status: CampStatus; gamification: GamificationRewardSummary | null }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!campIdSchema.safeParse(campId).success) {
    return { ok: false, error: "Invalid camp ID." };
  }

  const { supabase, user } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { data: camp } = await supabase
    .from("camps")
    .select("id, name, status")
    .eq("id", campId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!camp) {
    return { ok: false, error: "Camp not found." };
  }

  if (camp.status === "completed") {
    return { ok: true, data: { status: "completed", gamification: null } };
  }

  const gamification = await completeCampAndAwardBonus(user.id, camp.id, camp.name);

  revalidatePath("/", "layout");
  revalidatePath("/camps");
  revalidatePath(`/camps/${campId}`);
  revalidatePath("/today");
  revalidatePath("/progress");
  return { ok: true, data: { status: "completed", gamification } };
}

export async function duplicateCamp(
  campId: string,
): Promise<CampActionResult<{ campId: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!campIdSchema.safeParse(campId).success) {
    return { ok: false, error: "Invalid camp ID." };
  }

  const { supabase, user, timezone } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { data: source, error: fetchError } = await supabase
    .from("camps")
    .select("*, camp_exercises(*), camp_goals(*)")
    .eq("id", campId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError || !source) {
    return { ok: false, error: "Camp not found." };
  }

  const localToday = getLocalToday(timezone);
  const startDate = localToday;
  const endDate = calculateEndDateFromDays(
    startDate,
    source.num_days,
    source.practice_weekdays,
  );
  const suffix = " (Copy)";
  const baseName = source.name.trim();
  const copyName =
    baseName.length + suffix.length <= 80
      ? `${baseName}${suffix}`
      : `${baseName.slice(0, 80 - suffix.length).trim()}${suffix}`;

  const { data: insertedCamp, error: campError } = await supabase
    .from("camps")
    .insert({
      user_id: user.id,
      name: copyName,
      emoji: source.emoji,
      color: source.color,
      description: source.description,
      start_date: startDate,
      end_date: endDate,
      num_days: source.num_days,
      practice_weekdays: source.practice_weekdays,
      reminder_time: source.reminder_time,
      status: "active",
      completed_at: null,
    })
    .select("id")
    .single();

  if (campError || !insertedCamp) {
    return { ok: false, error: campError?.message ?? "Could not duplicate camp." };
  }

  const sourceExercises = source.camp_exercises ?? [];
  if (sourceExercises.length > 0) {
    const { error: exError } = await supabase.from("camp_exercises").insert(
      sourceExercises.map((ex) => ({
        camp_id: insertedCamp.id,
        user_id: user.id,
        exercise_type: ex.exercise_type,
        settings: ex.settings,
        sort_order: ex.sort_order,
      })),
    );
    if (exError) {
      await supabase.from("camps").delete().eq("id", insertedCamp.id).eq("user_id", user.id);
      return { ok: false, error: exError.message || "Could not duplicate exercises." };
    }
  }

  const sourceGoals = source.camp_goals ?? [];
  if (sourceGoals.length > 0) {
    const { error: goalError } = await supabase.from("camp_goals").insert(
      sourceGoals.map((goal) => ({
        camp_id: insertedCamp.id,
        user_id: user.id,
        metric_key: goal.metric_key,
        target: goal.target,
        direction: goal.direction,
        achieved_at: null,
      })),
    );
    if (goalError) {
      await supabase.from("camps").delete().eq("id", insertedCamp.id).eq("user_id", user.id);
      return { ok: false, error: goalError.message || "Could not duplicate goals." };
    }
  }

  revalidatePath("/camps");
  revalidatePath("/today");
  return { ok: true, data: { campId: insertedCamp.id } };
}

export async function deleteCamp(campId: string): Promise<CampActionResult<undefined>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  if (!campIdSchema.safeParse(campId).success) {
    return { ok: false, error: "Invalid camp ID." };
  }

  const { supabase, user } = await getAuthenticatedUserWithTz();
  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const { error } = await supabase
    .from("camps")
    .delete()
    .eq("id", campId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message || "Could not delete camp." };
  }

  revalidatePath("/camps");
  revalidatePath("/today");
  return { ok: true, data: undefined };
}
