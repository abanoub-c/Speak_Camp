"use server";

import { revalidatePath } from "next/cache";
import { awardGamificationForSession } from "@/features/gamification/engine";
import { evaluateContentRetentionWithFallback } from "@/lib/ai/providers/content-retention";
import { getLocalToday } from "@/lib/date/tz";
import {
  calculateRepeatTalkMetrics,
  toRepeatTalkMetricEntries,
} from "@/lib/metrics/repeat-talk";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type {
  CategoryRecord,
  CampColorKey,
  CefrLevel,
  GamificationRewardSummary,
  StoredRecordingAnalysis,
  TopicRecord,
} from "@/types/domain";
import {
  createCategorySchema,
  createRepeatTalkSessionSchema,
  createTopicSchema,
  finalizeRepeatTalkSessionSchema,
  updateRepeatTalkTopicSchema,
  uuidParamSchema,
  type CreateCategoryInput,
  type CreateRepeatTalkSessionInput,
  type CreateTopicInput,
} from "./schemas";

export interface RepeatTalkActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
}

export async function createCustomCategoryAction(
  input: CreateCategoryInput,
): Promise<RepeatTalkActionResult<CategoryRecord>> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = createCategorySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid category details." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Please sign in first." };

  const { data, error } = await supabase
    .from("categories")
    .insert({
      user_id: user.id,
      exercise_type: "repeat_talk",
      name: parsed.data.name,
      icon: parsed.data.icon,
      color: parsed.data.color,
      is_custom: true,
      sort_order: 100,
    })
    .select("*")
    .single();

  if (error || !data) {
    const duplicate = error?.code === "23505";
    return {
      success: false,
      error: duplicate
        ? "You already have a custom category with that name."
        : (error?.message ?? "Could not create category."),
    };
  }

  revalidatePath("/repeat-talk");
  return {
    success: true,
    data: {
      id: data.id,
      user_id: data.user_id,
      exercise_type: data.exercise_type as CategoryRecord["exercise_type"],
      name: data.name,
      icon: data.icon,
      color: data.color as CampColorKey,
      is_custom: data.is_custom,
      sort_order: data.sort_order,
      created_at: data.created_at,
      updated_at: data.updated_at,
    },
  };
}

export async function deleteCustomCategoryAction(
  categoryId: string,
): Promise<RepeatTalkActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsedId = uuidParamSchema.safeParse(categoryId);
  if (!parsedId.success) return { success: false, error: "Invalid category ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .eq("is_custom", true);

  if (error) return { success: false, error: error.message };

  revalidatePath("/repeat-talk");
  return { success: true };
}

export async function createCustomTopicAction(
  input: CreateTopicInput,
): Promise<RepeatTalkActionResult<TopicRecord>> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = createTopicSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid topic prompt." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Please sign in first." };

  const { data, error } = await supabase
    .from("topics")
    .insert({
      category_id: parsed.data.categoryId,
      user_id: user.id,
      prompt: parsed.data.prompt,
      cefr_level: parsed.data.cefrLevel,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Could not add custom topic." };
  }

  revalidatePath("/repeat-talk");
  revalidatePath(`/repeat-talk/${parsed.data.categoryId}`);
  return {
    success: true,
    data: {
      id: data.id,
      category_id: data.category_id,
      user_id: data.user_id,
      prompt: data.prompt,
      cefr_level: data.cefr_level as CefrLevel,
      created_at: data.created_at,
      updated_at: data.updated_at,
    },
  };
}

export async function deleteCustomTopicAction(
  topicId: string,
  categoryId?: string,
): Promise<RepeatTalkActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsedId = uuidParamSchema.safeParse(topicId);
  if (!parsedId.success) return { success: false, error: "Invalid topic ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { error } = await supabase
    .from("topics")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) return { success: false, error: error.message };

  revalidatePath("/repeat-talk");
  if (categoryId) revalidatePath(`/repeat-talk/${categoryId}`);
  return { success: true };
}

/**
 * Creates a new `practice_sessions` row (`exercise_type = 'repeat_talk'`, `status = 'in_progress'`)
 * so the user enters the full-focus Repeat Talk session mode with resumable persistence.
 */
export async function createRepeatTalkSessionAction(
  input: CreateRepeatTalkSessionInput,
): Promise<RepeatTalkActionResult<{ sessionId: string; prepSeconds: number }>> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = createRepeatTalkSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid session configuration." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Please sign in first." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();

  const localDate = getLocalToday(profile?.timezone || "UTC");

  const { data: session, error } = await supabase
    .from("practice_sessions")
    .insert({
      user_id: user.id,
      camp_id: parsed.data.campId ?? null,
      category_id: parsed.data.categoryId ?? null,
      retest_of_session_id: parsed.data.retestOfSessionId ?? null,
      exercise_type: "repeat_talk",
      topic: parsed.data.topic,
      pattern: parsed.data.pattern,
      duration_seconds: 0,
      local_date: localDate,
      status: "in_progress",
    })
    .select("id")
    .single();

  if (error || !session) {
    return { success: false, error: error?.message ?? "Could not start Repeat Talk session." };
  }

  return {
    success: true,
    data: {
      sessionId: session.id,
      prepSeconds: parsed.data.prepSeconds,
    },
  };
}

/**
 * Lets the user adjust or shuffle the topic during pre-Round-1 setup inside Focus Mode.
 */
export async function updateRepeatTalkTopicAction(input: {
  sessionId: string;
  topic: string;
}): Promise<RepeatTalkActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = updateRepeatTalkTopicSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid topic." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { error } = await supabase
    .from("practice_sessions")
    .update({ topic: parsed.data.topic })
    .eq("id", parsed.data.sessionId)
    .eq("user_id", user.id);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

/**
 * Finalizes a Repeat Talk session once its rounds are evaluated:
 * 1. Computes & persists session-level RT metrics (`rt_wpm_gain`, `rt_pause_reduction`,
 *    `rt_filler_reduction`, `rt_content_retention` via AI with heuristic fallback).
 * 2. Stores `contentRetention` detail on the final round's analysis JSON.
 * 3. Marks `practice_sessions.status = 'done'` (linking to active camp tasks) and updates `user_stats` once.
 */
export async function finalizeRepeatTalkSessionAction(input: {
  sessionId: string;
  provider?: "auto" | "gemini" | "groq";
}): Promise<
  RepeatTalkActionResult<{
    sessionId: string;
    gamification: GamificationRewardSummary | null;
  }>
> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const parsed = finalizeRepeatTalkSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid session ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Unauthorized." };

  const { data: session, error: sessionErr } = await supabase
    .from("practice_sessions")
    .select("*")
    .eq("id", parsed.data.sessionId)
    .eq("user_id", user.id)
    .eq("exercise_type", "repeat_talk")
    .maybeSingle();

  if (sessionErr || !session) {
    return { success: false, error: "Repeat Talk session not found." };
  }

  const [{ data: recordings }, { data: metricRows }] = await Promise.all([
    supabase
      .from("recordings")
      .select("*")
      .eq("session_id", session.id)
      .eq("user_id", user.id)
      .order("round_index", { ascending: true }),
    supabase
      .from("metric_results")
      .select("recording_id, metric_key, value")
      .eq("session_id", session.id)
      .eq("user_id", user.id),
  ]);

  const doneRecordings = (recordings ?? []).filter((r) => r.status === "done");
  if (doneRecordings.length === 0) {
    return { success: false, error: "No evaluated recordings found for this session yet." };
  }

  const metricsByRec = new Map<string, Map<string, number>>();
  for (const m of metricRows ?? []) {
    if (!m.recording_id) continue;
    const map = metricsByRec.get(m.recording_id) ?? new Map<string, number>();
    map.set(m.metric_key, Number(m.value));
    metricsByRec.set(m.recording_id, map);
  }

  if (doneRecordings.length >= 2) {
    const firstRec = doneRecordings[0]!;
    const lastRec = doneRecordings[doneRecordings.length - 1]!;
    const firstMap = metricsByRec.get(firstRec.id) ?? new Map<string, number>();
    const lastMap = metricsByRec.get(lastRec.id) ?? new Map<string, number>();

    const firstAnalysis =
      firstRec.analysis && typeof firstRec.analysis === "object"
        ? (firstRec.analysis as unknown as StoredRecordingAnalysis)
        : null;
    const lastAnalysis =
      lastRec.analysis && typeof lastRec.analysis === "object"
        ? (lastRec.analysis as unknown as StoredRecordingAnalysis)
        : null;

    const retentionDetail = await evaluateContentRetentionWithFallback(
      {
        topic: session.topic,
        round1Ideas: firstAnalysis?.ai.contentIdeas ?? [],
        round1Transcript: firstRec.transcript ?? "",
        lastRoundTranscript: lastRec.transcript ?? "",
        roundCount: doneRecordings.length,
      },
      parsed.data.provider ?? "auto",
    );

    const rtMetrics = calculateRepeatTalkMetrics(
      {
        wpm: firstMap.get("wpm") ?? 0,
        longPausesPerMin: firstMap.get("long_pauses_per_min") ?? 0,
        fillersPerMin: firstMap.get("fillers_per_min") ?? 0,
        transcript: firstRec.transcript,
        contentIdeas: firstAnalysis?.ai.contentIdeas ?? [],
      },
      {
        wpm: lastMap.get("wpm") ?? 0,
        longPausesPerMin: lastMap.get("long_pauses_per_min") ?? 0,
        fillersPerMin: lastMap.get("fillers_per_min") ?? 0,
        transcript: lastRec.transcript,
        contentIdeas: lastAnalysis?.ai.contentIdeas ?? [],
      },
      retentionDetail.retentionScore,
    );

    const rtKeys = [
      "rt_wpm_gain",
      "rt_pause_reduction",
      "rt_filler_reduction",
      "rt_content_retention",
    ];

    // Idempotently replace session-level Repeat Talk metrics (`recording_id is null`)
    await supabase
      .from("metric_results")
      .delete()
      .eq("session_id", session.id)
      .is("recording_id", null)
      .in("metric_key", rtKeys);

    const rtRows = toRepeatTalkMetricEntries(rtMetrics).map((entry) => ({
      recording_id: null,
      session_id: session.id,
      user_id: user.id,
      camp_id: session.camp_id,
      metric_key: entry.metric_key,
      value: entry.value,
      local_date: session.local_date,
      exercise_type: "repeat_talk",
    }));

    await supabase.from("metric_results").insert(rtRows);

    // Persist content retention breakdown on final round's analysis JSON (zero schema change)
    if (lastAnalysis) {
      const enrichedAnalysis: StoredRecordingAnalysis = {
        ...lastAnalysis,
        contentRetention: retentionDetail,
      };
      await supabase
        .from("recordings")
        .update({ analysis: enrichedAnalysis as unknown as Json })
        .eq("id", lastRec.id)
        .eq("user_id", user.id);
    }
  }

  const totalDuration = Math.max(
    1,
    Math.round((recordings ?? []).reduce((sum, r) => sum + Number(r.duration_seconds || 0), 0)),
  );
  const wasAlreadyDone = session.status === "done";

  await supabase
    .from("practice_sessions")
    .update({
      duration_seconds: totalDuration,
      ended_at: session.ended_at ?? new Date().toISOString(),
      status: "done",
    })
    .eq("id", session.id)
    .eq("user_id", user.id);

  if (!wasAlreadyDone) {
    try {
      const admin = createAdminClient();
      const { data: currentStats } = await admin
        .from("user_stats")
        .select("total_sessions, total_practice_seconds")
        .eq("user_id", user.id)
        .maybeSingle();

      if (currentStats) {
        await admin
          .from("user_stats")
          .update({
            total_sessions: currentStats.total_sessions + 1,
            total_practice_seconds: currentStats.total_practice_seconds + totalDuration,
          })
          .eq("user_id", user.id);
      }
    } catch {
      // Non-fatal if service role key is unavailable
    }
  }

  const gamification = await awardGamificationForSession({
    userId: user.id,
    sessionId: session.id,
    localDate: session.local_date,
    durationSeconds: totalDuration,
    campId: session.camp_id,
    exerciseType: "repeat_talk",
  });

  revalidatePath("/", "layout");
  revalidatePath("/today");
  revalidatePath("/camps");
  if (session.camp_id) revalidatePath(`/camps/${session.camp_id}`);
  revalidatePath("/repeat-talk");
  if (session.category_id) revalidatePath(`/repeat-talk/${session.category_id}`);
  revalidatePath(`/sessions/${session.id}`);
  revalidatePath("/progress");

  return { success: true, data: { sessionId: session.id, gamification } };
}
