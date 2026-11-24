"use server";

import { revalidatePath } from "next/cache";
import { awardGamificationForSession } from "@/features/gamification/engine";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { GamificationRewardSummary, SessionExerciseType } from "@/types/domain";
import { sessionIdSchema, updateComfortSchema, updateNotesSchema } from "./schemas";

export interface EvaluationActionResult {
  success: boolean;
  error?: string;
  gamification?: GamificationRewardSummary | null;
}

/**
 * Persists the user's 1–5 Comfort Score on `practice_sessions` AND syncs `comfort`
 * into `metric_results` so Progress charts & Camp goals reflect it immediately.
 */
export async function updateSessionComfortAction(input: {
  sessionId: string;
  comfortScore: number;
}): Promise<EvaluationActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = updateComfortSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid comfort score." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Please sign in to save your comfort rating." };
  }

  const { data: session, error: lookupError } = await supabase
    .from("practice_sessions")
    .select("id, camp_id, local_date, exercise_type, duration_seconds, status")
    .eq("id", parsed.data.sessionId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (lookupError || !session) {
    return { success: false, error: "Session not found." };
  }

  const { error: updateError } = await supabase
    .from("practice_sessions")
    .update({ comfort_score: parsed.data.comfortScore })
    .eq("id", session.id)
    .eq("user_id", user.id);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  // Upsert session-level `comfort` metric (recording_id is null for session-level affect metrics).
  await supabase
    .from("metric_results")
    .delete()
    .eq("session_id", session.id)
    .eq("metric_key", "comfort")
    .is("recording_id", null);

  const { error: metricError } = await supabase.from("metric_results").insert({
    recording_id: null,
    session_id: session.id,
    user_id: user.id,
    camp_id: session.camp_id,
    metric_key: "comfort",
    value: parsed.data.comfortScore,
    local_date: session.local_date,
    exercise_type: session.exercise_type,
  });

  if (metricError) {
    return { success: false, error: metricError.message };
  }

  let gamification: GamificationRewardSummary | null = null;
  if (session.status === "done") {
    gamification = await awardGamificationForSession({
      userId: user.id,
      sessionId: session.id,
      localDate: session.local_date,
      durationSeconds: Math.max(1, session.duration_seconds),
      campId: session.camp_id,
      exerciseType: session.exercise_type as SessionExerciseType,
    });
  }

  revalidatePath("/", "layout");
  revalidatePath(`/sessions/${session.id}`);
  revalidatePath("/progress");
  revalidatePath("/today");
  return { success: true, gamification };
}

/**
 * Updates optional reflection notes on a practice session.
 */
export async function updateSessionNotesAction(input: {
  sessionId: string;
  notes: string;
}): Promise<EvaluationActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = updateNotesSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid notes." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Unauthorized." };
  }

  const { error } = await supabase
    .from("practice_sessions")
    .update({ notes: parsed.data.notes })
    .eq("id", parsed.data.sessionId)
    .eq("user_id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath(`/sessions/${parsed.data.sessionId}`);
  return { success: true };
}

/**
 * Deletes a session, all its recordings from private Storage, and its DB rows (PRD §4 privacy).
 */
export async function deleteSessionAction(sessionId: string): Promise<EvaluationActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsedId = sessionIdSchema.safeParse(sessionId);
  if (!parsedId.success) {
    return { success: false, error: "Invalid session ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Unauthorized." };
  }

  const { data: recordings } = await supabase
    .from("recordings")
    .select("audio_path")
    .eq("session_id", parsedId.data)
    .eq("user_id", user.id);

  const paths = (recordings ?? []).map((r) => r.audio_path).filter(Boolean);
  if (paths.length > 0) {
    await supabase.storage.from("recordings").remove(paths).catch(() => undefined);
  }

  const { error } = await supabase
    .from("practice_sessions")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/today");
  revalidatePath("/history");
  revalidatePath("/progress");
  return { success: true };
}
