import type { SupabaseClient } from "@supabase/supabase-js";
import { awardMistakeMasteredPoints } from "@/features/gamification/engine";
import { calculatePauseMetrics } from "@/lib/metrics";
import type { Database, Json } from "@/types/database";
import {
  DEFAULT_FILLER_WORDS,
  LONG_PAUSE_DEFAULT_MS,
  type GamificationRewardSummary,
  type MistakeStatus,
  type PauseSegment,
  type StoredRecordingAnalysis,
} from "@/types/domain";
import { STARTER_MISTAKE_PRESETS } from "./constants";
import { extractMistakesFromRecording, type GroupedRecordingMistake } from "./lib/extract";
import { applySessionOutcomeToMastery } from "./lib/mastery";

export interface RecordMistakesInput {
  recordingId: string;
  sessionId?: string | null;
  userId: string;
  transcript: string;
  durationSeconds: number;
  analysis: StoredRecordingAnalysis;
  pauses?: readonly PauseSegment[];
  longPauseMs?: number;
  userFillerWords?: readonly string[];
  seenAtIso?: string;
}

/**
 * Idempotently extracts and persists recurring mistakes & occurrences for one recording.
 * Safe to re-run when a recording is re-analyzed: replaces prior occurrences for `recordingId`.
 */
export async function recordMistakesForRecording(
  supabase: SupabaseClient<Database>,
  input: RecordMistakesInput,
): Promise<string[]> {
  const seenAt = input.seenAtIso ?? new Date().toISOString();
  const longPauseMs = input.longPauseMs ?? LONG_PAUSE_DEFAULT_MS;
  const pauseStats = calculatePauseMetrics(
    input.pauses ?? [],
    Math.max(1, input.durationSeconds),
    longPauseMs,
  );

  const grouped = extractMistakesFromRecording({
    analysis: input.analysis,
    transcript: input.transcript,
    durationSeconds: input.durationSeconds,
    longPausesCount: pauseStats.longPauses,
    longPausesPerMin: pauseStats.longPausesPerMin,
    longPauseMs,
    userFillerWords: input.userFillerWords ?? DEFAULT_FILLER_WORDS,
  });

  // Remove previous occurrences linked to this recording so re-analysis never double-counts.
  const { data: priorOccurrences } = await supabase
    .from("mistake_occurrences")
    .select("id, mistake_id")
    .eq("recording_id", input.recordingId)
    .eq("user_id", input.userId);

  const affectedMistakeIds = new Set<string>();
  if (priorOccurrences && priorOccurrences.length > 0) {
    for (const occ of priorOccurrences) {
      affectedMistakeIds.add(occ.mistake_id);
    }
    await supabase
      .from("mistake_occurrences")
      .delete()
      .eq("recording_id", input.recordingId)
      .eq("user_id", input.userId);
  }

  const presetByKey = new Map(STARTER_MISTAKE_PRESETS.map((p) => [p.key, p]));
  const extractedKeys: string[] = [];

  for (const item of grouped) {
    extractedKeys.push(item.key);
    const mistakeId = await upsertGroupedMistake(
      supabase,
      input.userId,
      input.recordingId,
      input.sessionId ?? null,
      item,
      seenAt,
      presetByKey.get(item.key),
    );
    if (mistakeId) {
      affectedMistakeIds.add(mistakeId);
    }
  }

  // Recompute exact occurrence counts for touched mistakes from mistake_occurrences (minimum 1 if manual)
  for (const mistakeId of affectedMistakeIds) {
    const { count } = await supabase
      .from("mistake_occurrences")
      .select("id", { count: "exact", head: true })
      .eq("mistake_id", mistakeId)
      .eq("user_id", input.userId);

    if (typeof count === "number") {
      await supabase
        .from("mistakes")
        .update({ occurrences: count })
        .eq("id", mistakeId)
        .eq("user_id", input.userId);
    }
  }

  return extractedKeys;
}

async function upsertGroupedMistake(
  supabase: SupabaseClient<Database>,
  userId: string,
  recordingId: string,
  sessionId: string | null,
  item: GroupedRecordingMistake,
  seenAt: string,
  preset?: (typeof STARTER_MISTAKE_PRESETS)[number],
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("mistakes")
    .select(
      "id, explanation, examples, last_seen_at, status, impact, archived_at, consecutive_drill_passes, clean_sessions_since_practice, mastered_at",
    )
    .eq("user_id", userId)
    .eq("key", item.key)
    .maybeSingle();

  let mistakeId: string;

  if (existing) {
    mistakeId = existing.id;
    const isNewerSighting = Date.parse(seenAt) >= Date.parse(existing.last_seen_at);
    const patch: Database["public"]["Tables"]["mistakes"]["Update"] = {};

    if (isNewerSighting) {
      patch.last_seen_at = seenAt;
    }
    if (existing.impact !== item.impact) {
      patch.impact = item.impact;
    }
    if (existing.archived_at && isNewerSighting) {
      // Un-archive if pattern recurs in a fresh recording
      patch.archived_at = null;
    }
    if (!existing.explanation && (item.explanation || preset?.explanation)) {
      patch.explanation = item.explanation || preset?.explanation || "";
    }
    if (
      Array.isArray(existing.examples) &&
      existing.examples.length === 0 &&
      preset?.examples
    ) {
      patch.examples = preset.examples as unknown as Json;
    }

    if (Object.keys(patch).length > 0) {
      await supabase
        .from("mistakes")
        .update(patch)
        .eq("id", existing.id)
        .eq("user_id", userId);
    }
  } else {
    const { data: inserted, error } = await supabase
      .from("mistakes")
      .insert({
        user_id: userId,
        type: item.type,
        key: item.key,
        title: item.title,
        explanation: item.explanation || preset?.explanation || "",
        examples: (preset?.examples ?? []) as unknown as Json,
        occurrences: Math.max(1, item.occurrences.length),
        impact: item.impact,
        last_seen_at: seenAt,
        status: "open",
      })
      .select("id")
      .single();

    if (error || !inserted) {
      return null;
    }
    mistakeId = inserted.id;
  }

  if (item.occurrences.length > 0) {
    const rows = item.occurrences.map((occ) => ({
      mistake_id: mistakeId,
      user_id: userId,
      recording_id: recordingId,
      session_id: sessionId,
      original: occ.original.slice(0, 1000),
      correction: occ.correction.slice(0, 1000),
      context: occ.context.slice(0, 1000),
      created_at: seenAt,
    }));

    await supabase.from("mistake_occurrences").insert(rows);
  }

  return mistakeId;
}

/**
 * Reconciles mastery status across all the user's active/mastered mistakes when a full
 * speaking session completes:
 * - Mistakes that recurred in ANY recording of this session reset `clean_sessions_since_practice` to 0
 *   (and reopen `mastered` mistakes to `practicing`).
 * - Mistakes in `practicing` that did NOT recur increment `clean_sessions_since_practice` and
 *   promote to `mastered` (+30 pts) once both >= 3 consecutive drill passes AND >= 3 clean sessions hold.
 */
export async function reconcileMistakeCleanSessions(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<{ newlyMasteredRewards: GamificationRewardSummary[] }> {
  const { data: sessionRecordings } = await supabase
    .from("recordings")
    .select("id")
    .eq("session_id", sessionId)
    .eq("user_id", userId);

  const recordingIds = (sessionRecordings ?? []).map((r) => r.id);
  if (recordingIds.length === 0) {
    return { newlyMasteredRewards: [] };
  }

  const [{ data: sessionOccurrences }, { data: trackedMistakes }] = await Promise.all([
    supabase
      .from("mistake_occurrences")
      .select("mistake_id")
      .eq("user_id", userId)
      .in("recording_id", recordingIds),
    supabase
      .from("mistakes")
      .select(
        "id, title, status, consecutive_drill_passes, clean_sessions_since_practice, mastered_at, last_practiced_at",
      )
      .eq("user_id", userId)
      .in("status", ["practicing", "mastered"]),
  ]);

  if (!trackedMistakes || trackedMistakes.length === 0) {
    return { newlyMasteredRewards: [] };
  }

  const recurredMistakeIds = new Set((sessionOccurrences ?? []).map((o) => o.mistake_id));
  const nowIso = new Date().toISOString();
  const newlyMasteredRewards: GamificationRewardSummary[] = [];

  for (const m of trackedMistakes) {
    const recurred = recurredMistakeIds.has(m.id);
    const transition = applySessionOutcomeToMastery(
      {
        status: m.status as MistakeStatus,
        consecutive_drill_passes: m.consecutive_drill_passes,
        clean_sessions_since_practice: m.clean_sessions_since_practice,
        mastered_at: m.mastered_at,
      },
      recurred,
      nowIso,
    );

    const changed =
      transition.nextStatus !== m.status ||
      transition.consecutiveDrillPasses !== m.consecutive_drill_passes ||
      transition.cleanSessionsSincePractice !== m.clean_sessions_since_practice ||
      transition.masteredAt !== m.mastered_at;

    if (changed) {
      await supabase
        .from("mistakes")
        .update({
          status: transition.nextStatus,
          consecutive_drill_passes: transition.consecutiveDrillPasses,
          clean_sessions_since_practice: transition.cleanSessionsSincePractice,
          mastered_at: transition.masteredAt,
        })
        .eq("id", m.id)
        .eq("user_id", userId);
    }

    if (transition.newlyMastered) {
      const reward = await awardMistakeMasteredPoints(userId, m.id, m.title);
      if (reward) {
        newlyMasteredRewards.push(reward);
      }
    }
  }

  return { newlyMasteredRewards };
}

/**
 * Idempotently scans the user's already-analyzed recordings (e.g. from Phases 4–8)
 * and extracts/groups their recurring mistakes into `mistakes` and `mistake_occurrences`.
 */
export async function syncMistakesFromPastRecordings(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ recordingsScanned: number; mistakesFound: number }> {
  const [{ data: profile }, { data: recordings }] = await Promise.all([
    supabase
      .from("profiles")
      .select("long_pause_ms, filler_words")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("recordings")
      .select("id, session_id, transcript, duration_seconds, pauses, analysis, created_at")
      .eq("user_id", userId)
      .eq("status", "done")
      .not("analysis", "is", null)
      .order("created_at", { ascending: true })
      .limit(120),
  ]);

  const longPauseMs = profile?.long_pause_ms ?? LONG_PAUSE_DEFAULT_MS;
  const userFillerWords =
    profile?.filler_words && profile.filler_words.length > 0
      ? profile.filler_words
      : [...DEFAULT_FILLER_WORDS];

  let recordingsScanned = 0;
  const uniqueKeys = new Set<string>();

  for (const rec of recordings ?? []) {
    if (!rec.analysis || typeof rec.analysis !== "object") continue;
    const storedAnalysis = rec.analysis as unknown as StoredRecordingAnalysis;
    if (!storedAnalysis.ai) continue;

    const pauses = Array.isArray(rec.pauses) ? (rec.pauses as unknown as PauseSegment[]) : [];
    const keys = await recordMistakesForRecording(supabase, {
      recordingId: rec.id,
      sessionId: rec.session_id,
      userId,
      transcript: rec.transcript ?? "",
      durationSeconds: Number(rec.duration_seconds) || 1,
      analysis: storedAnalysis,
      pauses,
      longPauseMs,
      userFillerWords,
      seenAtIso: rec.created_at,
    });
    recordingsScanned += 1;
    for (const k of keys) uniqueKeys.add(k);
  }

  return {
    recordingsScanned,
    mistakesFound: uniqueKeys.size,
  };
}
