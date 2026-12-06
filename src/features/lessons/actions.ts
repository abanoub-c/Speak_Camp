"use server";

import { revalidatePath } from "next/cache";
import { syncMistakesFromPastRecordings } from "@/features/mistakes/persist";
import { mistakeIdSchema } from "@/features/mistakes/schemas";
import { getDefaultAiProviderMode } from "@/lib/ai/models";
import { generateDailyLessonWithFallback } from "@/lib/ai/providers/daily-lesson";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";
import type {
  CefrLevel,
  GamificationRewardSummary,
  LessonRecord,
  LessonSource,
  LessonStatus,
} from "@/types/domain";
import { getGrowthCatalogItem } from "./content/growth-catalog";
import { shouldCarryOverLesson } from "./lib/carry-over";
import type { RecentMetricAverages } from "./lib/growth";
import { getPatternImpact } from "./lib/impact";
import { isLegacyWordPronunciationKey } from "./lib/patterns";
import { selectTodayLesson } from "./lib/selection";
import { addCalendarDays } from "./lib/srs";
import { loadUserPatternStats, mapLessonRow } from "./queries";
import { completeLessonInputSchema } from "./schemas";
import { completeLessonAndScheduleReview } from "./service";

export interface LessonActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

async function loadRecentMetricAverages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  localToday: string,
): Promise<RecentMetricAverages> {
  const fromDate = addCalendarDays(localToday, -14);
  const { data: rows } = await supabase
    .from("metric_results")
    .select("metric_key, value")
    .eq("user_id", userId)
    .gte("local_date", fromDate)
    .in("metric_key", [
      "linkers_count",
      "complex_sentence_ratio",
      "long_pauses_per_min",
      "fillers_per_min",
      "vocab_level",
    ])
    .limit(400);

  const buckets = new Map<string, number[]>();
  for (const r of rows ?? []) {
    const val = Number(r.value);
    if (!Number.isFinite(val)) continue;
    const arr = buckets.get(r.metric_key) ?? [];
    arr.push(val);
    buckets.set(r.metric_key, arr);
  }

  const avg = (key: string): number | null => {
    const arr = buckets.get(key);
    if (!arr || arr.length === 0) return null;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  };

  return {
    linkersCountAvg: avg("linkers_count"),
    complexSentenceRatioAvg: avg("complex_sentence_ratio"),
    longPausesPerMinAvg: avg("long_pauses_per_min"),
    fillersPerMinAvg: avg("fillers_per_min"),
    vocabLevelAvg: avg("vocab_level"),
  };
}

async function generateAndStoreLessonForDate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  userCefr: CefrLevel,
  localToday: string,
  options?: { excludeTargetKeys?: readonly string[]; forceReplaceToday?: boolean },
): Promise<LessonRecord | null> {
  const [
    patternBundle,
    { data: recentLessonRows },
    { data: reviewRows },
    metricAverages,
    { data: recentRecs },
  ] = await Promise.all([
    loadUserPatternStats(supabase, userId),
    supabase
      .from("lessons")
      .select("local_date, source, target_key, status")
      .eq("user_id", userId)
      .order("local_date", { ascending: false })
      .limit(14),
    supabase
      .from("lesson_reviews")
      .select("target_key, status")
      .eq("user_id", userId)
      .limit(200),
    loadRecentMetricAverages(supabase, userId, localToday),
    supabase
      .from("recordings")
      .select("id, transcript")
      .eq("user_id", userId)
      .eq("status", "done")
      .not("transcript", "is", null)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const excluded = new Set(options?.excludeTargetKeys ?? []);
  const filteredPatterns = patternBundle.patterns.filter((p) => !excluded.has(p.mistake.key));

  const recentLessons = [
    ...(recentLessonRows ?? []).map((l) => ({
      localDate: l.local_date,
      source: l.source as LessonSource,
      targetKey: l.target_key,
      status: l.status,
    })),
    ...Array.from(excluded).map((key) => ({
      localDate: localToday,
      source: "fix" as LessonSource,
      targetKey: key,
      status: "skipped",
    })),
  ];

  const relapsedKeys = new Set(
    (reviewRows ?? []).filter((r) => r.status === "relapsed").map((r) => r.target_key),
  );
  const learnedKeys = new Set(
    (reviewRows ?? []).filter((r) => r.status === "learned").map((r) => r.target_key),
  );

  const selection = selectTodayLesson({
    userCefr,
    localToday,
    patterns: filteredPatterns,
    recentLessons,
    relapsedTargetKeys: relapsedKeys,
    learnedTargetKeys: learnedKeys,
    metricAverages,
  });

  // Load real past occurrences if this is a fix lesson
  let pastOccurrences: Array<{
    recordingId: string | null;
    original: string;
    correction: string;
    context?: string;
  }> = [];
  let existingExplanation: string | undefined;

  if (selection.mistakeId) {
    const [{ data: occs }, { data: mistakeRow }] = await Promise.all([
      supabase
        .from("mistake_occurrences")
        .select("recording_id, original, correction, context")
        .eq("mistake_id", selection.mistakeId)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("mistakes")
        .select("explanation")
        .eq("id", selection.mistakeId)
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    pastOccurrences = (occs ?? []).map((o) => ({
      recordingId: o.recording_id,
      original: o.original,
      correction: o.correction,
      context: o.context,
    }));
    existingExplanation = mistakeRow?.explanation || undefined;
  }

  const growthItem = selection.growthKey ? getGrowthCatalogItem(selection.growthKey) : undefined;
  if (growthItem && !existingExplanation) {
    existingExplanation = growthItem.rule;
  }

  const recentSnippets = (recentRecs ?? [])
    .filter((r) => typeof r.transcript === "string" && r.transcript.trim().length > 20)
    .map((r) => ({ recordingId: r.id, text: (r.transcript ?? "").trim() }));

  const generated = await generateDailyLessonWithFallback(
    {
      source: selection.source,
      kind: selection.kind,
      targetKey: selection.targetKey,
      title: selection.title,
      cefrLevel: userCefr,
      reasonSummary: selection.reasonSummary,
      existingExplanation,
      chunkHint: growthItem?.chunk ?? null,
      pastOccurrences,
      recentTranscriptSnippets: recentSnippets,
    },
    getDefaultAiProviderMode(),
  );

  if (options?.forceReplaceToday) {
    const { data: updated, error } = await supabase
      .from("lessons")
      .update({
        source: selection.source,
        mistake_id: selection.mistakeId,
        growth_key: selection.growthKey,
        target_key: selection.targetKey,
        kind: selection.kind,
        title: selection.title,
        content: generated.content as unknown as Json,
        provider: generated.provider,
        status: "ready",
        carried_from_date: null,
        started_at: null,
        completed_at: null,
        score: null,
      })
      .eq("user_id", userId)
      .eq("local_date", localToday)
      .select("*")
      .single();

    if (error || !updated) return null;
    return mapLessonRow(updated);
  }

  const { data: inserted, error } = await supabase
    .from("lessons")
    .insert({
      user_id: userId,
      local_date: localToday,
      source: selection.source,
      mistake_id: selection.mistakeId,
      growth_key: selection.growthKey,
      target_key: selection.targetKey,
      kind: selection.kind,
      title: selection.title,
      content: generated.content as unknown as Json,
      provider: generated.provider,
      status: "ready",
    })
    .select("*")
    .single();

  if (error || !inserted) {
    // Handle concurrent request race via unique (user_id, local_date)
    const { data: raced } = await supabase
      .from("lessons")
      .select("*")
      .eq("user_id", userId)
      .eq("local_date", localToday)
      .maybeSingle();
    return raced ? mapLessonRow(raced) : null;
  }

  return mapLessonRow(inserted);
}

/**
 * Idempotently returns today's Daily Lesson, creating or carrying over yesterday's unfinished lesson (once).
 * Called lazily from TodayLessonCard / LearnHubClient so SSR never blocks on AI generation.
 */
export async function ensureTodayLessonAction(): Promise<LessonActionResult<LessonRecord>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Please sign in first." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, cefr_level")
    .eq("id", user.id)
    .maybeSingle();

  const localToday = getLocalToday(profile?.timezone || "UTC");
  const userCefr = (profile?.cefr_level as CefrLevel) || "B1";

  // 1. Check if today's lesson already exists
  const { data: existingToday, error: fetchErr } = await supabase
    .from("lessons")
    .select("*")
    .eq("user_id", user.id)
    .eq("local_date", localToday)
    .maybeSingle();

  if (fetchErr) {
    return { ok: false, error: fetchErr.message };
  }
  if (existingToday) {
    return { ok: true, data: mapLessonRow(existingToday) };
  }

  // 2. Check 1-day carry-over rule for yesterday's unfinished lesson
  const yesterday = addCalendarDays(localToday, -1);
  const { data: yesterdayRow } = await supabase
    .from("lessons")
    .select("*")
    .eq("user_id", user.id)
    .eq("local_date", yesterday)
    .maybeSingle();

  if (
    yesterdayRow &&
    shouldCarryOverLesson(
      {
        local_date: yesterdayRow.local_date,
        status: yesterdayRow.status as LessonStatus,
        carried_from_date: yesterdayRow.carried_from_date,
      },
      localToday,
    )
  ) {
    const { data: carried, error: carryErr } = await supabase
      .from("lessons")
      .insert({
        user_id: user.id,
        local_date: localToday,
        source: yesterdayRow.source,
        mistake_id: yesterdayRow.mistake_id,
        growth_key: yesterdayRow.growth_key,
        target_key: yesterdayRow.target_key,
        kind: yesterdayRow.kind,
        title: yesterdayRow.title,
        content: yesterdayRow.content,
        provider: yesterdayRow.provider,
        status: "ready",
        carried_from_date: yesterdayRow.local_date,
      })
      .select("*")
      .single();

    if (!carryErr && carried) {
      revalidatePath("/today");
      revalidatePath("/learn");
      return { ok: true, data: mapLessonRow(carried) };
    }
  }

  // 3. Otherwise select & generate a fresh lesson for today
  const created = await generateAndStoreLessonForDate(supabase, user.id, userCefr, localToday);
  if (!created) {
    return { ok: false, error: "Could not prepare today's lesson." };
  }

  revalidatePath("/today");
  revalidatePath("/learn");
  return { ok: true, data: created };
}

/**
 * Skips today's lesson and immediately picks a fresh alternative for today.
 */
export async function skipTodayLessonAction(): Promise<LessonActionResult<LessonRecord>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, cefr_level")
    .eq("id", user.id)
    .maybeSingle();

  const localToday = getLocalToday(profile?.timezone || "UTC");
  const userCefr = (profile?.cefr_level as CefrLevel) || "B1";

  const { data: current } = await supabase
    .from("lessons")
    .select("target_key, status")
    .eq("user_id", user.id)
    .eq("local_date", localToday)
    .maybeSingle();

  if (current?.status === "completed") {
    return { ok: false, error: "Today's lesson is already completed." };
  }

  const next = await generateAndStoreLessonForDate(supabase, user.id, userCefr, localToday, {
    excludeTargetKeys: current ? [current.target_key] : [],
    forceReplaceToday: Boolean(current),
  });

  if (!next) {
    return { ok: false, error: "Could not generate an alternative lesson." };
  }

  revalidatePath("/today");
  revalidatePath("/learn");
  return { ok: true, data: next };
}

export async function completeLessonAction(input: {
  lessonId: string;
  durationSeconds: number;
}): Promise<
  LessonActionResult<{
    score: number;
    nextReviewDate: string;
    gamification: GamificationRewardSummary | null;
  }>
> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const parsed = completeLessonInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid lesson payload." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();

  const localToday = getLocalToday(profile?.timezone || "UTC");
  const result = await completeLessonAndScheduleReview(supabase, {
    userId: user.id,
    lessonId: parsed.data.lessonId,
    localToday,
    durationSeconds: parsed.data.durationSeconds,
  });

  if (!result) {
    return { ok: false, error: "Lesson not found." };
  }

  revalidatePath("/today");
  revalidatePath("/learn");
  revalidatePath(`/learn/lesson/${parsed.data.lessonId}`);
  return { ok: true, data: result };
}

/**
 * Pins a specific pattern so it becomes the learner's next Daily Lesson.
 */
export async function pinPatternAsNextAction(mistakeId: string): Promise<LessonActionResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };
  const parsedId = mistakeIdSchema.safeParse(mistakeId);
  if (!parsedId.success) return { ok: false, error: "Invalid pattern ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  // Clear existing pins first
  await supabase
    .from("mistakes")
    .update({ pinned_next: false })
    .eq("user_id", user.id)
    .eq("pinned_next", true);

  const { error } = await supabase
    .from("mistakes")
    .update({ pinned_next: true, archived_at: null })
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/learn");
  revalidatePath("/learn/patterns");
  return { ok: true };
}

/**
 * Soft-archives a pattern ("Not a mistake" / dismiss from active queue). Nothing is hard-deleted.
 */
export async function dismissPatternAction(mistakeId: string): Promise<LessonActionResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };
  const parsedId = mistakeIdSchema.safeParse(mistakeId);
  if (!parsedId.success) return { ok: false, error: "Invalid pattern ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const { error } = await supabase
    .from("mistakes")
    .update({ archived_at: new Date().toISOString(), pinned_next: false })
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/learn");
  revalidatePath("/learn/patterns");
  return { ok: true };
}

export async function restorePatternAction(mistakeId: string): Promise<LessonActionResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };
  const parsedId = mistakeIdSchema.safeParse(mistakeId);
  if (!parsedId.success) return { ok: false, error: "Invalid pattern ID." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const { error } = await supabase
    .from("mistakes")
    .update({ archived_at: null })
    .eq("id", parsedId.data)
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/learn");
  revalidatePath("/learn/patterns");
  return { ok: true };
}

/**
 * One-time cleanup action (Phase 12 §4.4):
 * - Re-scans past recordings with the new sound-grouped & deduped extractor.
 * - Updates impact weights across all patterns.
 * - Soft-archives legacy per-word `pronunciation:<word>` rows that have no drill attempts.
 */
export async function rebuildPatternsAction(): Promise<
  LessonActionResult<{ recordingsScanned: number; patternsCount: number; archivedLegacy: number }>
> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Supabase is not configured." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const synced = await syncMistakesFromPastRecordings(supabase, user.id);

  const [{ data: allMistakes }, { data: drillRows }] = await Promise.all([
    supabase
      .from("mistakes")
      .select("id, key, impact, archived_at")
      .eq("user_id", user.id)
      .limit(300),
    supabase.from("drill_attempts").select("mistake_id").eq("user_id", user.id).limit(1000),
  ]);

  const drilledIds = new Set((drillRows ?? []).map((d) => d.mistake_id));
  const nowIso = new Date().toISOString();
  let archivedLegacy = 0;

  for (const m of allMistakes ?? []) {
    const patch: Database["public"]["Tables"]["mistakes"]["Update"] = {};
    const expectedImpact = getPatternImpact(m.key);
    if (m.impact !== expectedImpact) {
      patch.impact = expectedImpact;
    }

    if (!m.archived_at && isLegacyWordPronunciationKey(m.key) && !drilledIds.has(m.id)) {
      patch.archived_at = nowIso;
      archivedLegacy += 1;
    }

    if (Object.keys(patch).length > 0) {
      await supabase.from("mistakes").update(patch).eq("id", m.id).eq("user_id", user.id);
    }
  }

  revalidatePath("/learn");
  revalidatePath("/learn/patterns");
  revalidatePath("/today");

  return {
    ok: true,
    data: {
      recordingsScanned: synced.recordingsScanned,
      patternsCount: synced.mistakesFound,
      archivedLegacy,
    },
  };
}
