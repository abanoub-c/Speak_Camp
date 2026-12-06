import { cache } from "react";
import { getConfiguredAiProviders, type ConfiguredAiProviders } from "@/lib/ai/models";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  CefrLevel,
  DrillAttemptRecord,
  DrillItemKind,
  MistakeDrillPack,
  MistakeExampleItem,
  MistakeListItem,
  MistakeOccurrenceRecord,
  MistakeRecord,
  MistakeStatus,
  MistakeType,
} from "@/types/domain";
import { computeMistakePriorityScore, getPriorityTier } from "./lib/ranking";
import { mistakeIdSchema } from "./schemas";

type MistakeRow = Database["public"]["Tables"]["mistakes"]["Row"];
type OccurrenceRow = Database["public"]["Tables"]["mistake_occurrences"]["Row"];
type DrillAttemptRow = Database["public"]["Tables"]["drill_attempts"]["Row"];

function parseExamples(raw: unknown): MistakeExampleItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      sentence: typeof item.sentence === "string" ? item.sentence : "",
      highlight: typeof item.highlight === "string" ? item.highlight : "",
      note: typeof item.note === "string" ? item.note : "",
    }))
    .filter((ex) => ex.sentence.length > 0);
}

function parseDrillPack(raw: unknown): MistakeDrillPack | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items) || obj.items.length === 0) return null;
  return raw as unknown as MistakeDrillPack;
}

export function mapMistakeRow(row: MistakeRow): MistakeRecord {
  const rawImpact = Number(row.impact);
  const impact: 1 | 2 | 3 = rawImpact === 1 || rawImpact === 3 ? rawImpact : 2;
  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type as MistakeType,
    key: row.key,
    title: row.title,
    explanation: row.explanation,
    examples: parseExamples(row.examples),
    drill_pack: parseDrillPack(row.drill_pack),
    occurrences: row.occurrences,
    impact,
    archived_at: row.archived_at ?? null,
    pinned_next: Boolean(row.pinned_next),
    last_seen_at: row.last_seen_at,
    status: row.status as MistakeStatus,
    consecutive_drill_passes: row.consecutive_drill_passes,
    clean_sessions_since_practice: row.clean_sessions_since_practice,
    last_practiced_at: row.last_practiced_at,
    mastered_at: row.mastered_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapAttemptRow(row: DrillAttemptRow, signedUrl: string | null): DrillAttemptRecord {
  return {
    id: row.id,
    mistake_id: row.mistake_id,
    user_id: row.user_id,
    item_kind: row.item_kind as DrillItemKind,
    item_prompt: row.item_prompt,
    target_answer: row.target_answer,
    audio_path: row.audio_path,
    transcript: row.transcript,
    passed: row.passed,
    score: row.score,
    feedback: row.feedback,
    created_at: row.created_at,
    signed_audio_url: signedUrl,
  };
}

export interface FixMistakesHubData {
  mistakes: MistakeListItem[];
  analyzedRecordingCount: number;
  migrationMissing: boolean;
}

/**
 * Loads all user mistakes with latest occurrence preview, attempt count, and priority score.
 */
export const getFixMistakesHubData = cache(async (): Promise<FixMistakesHubData> => {
  if (!isSupabaseConfigured()) {
    return { mistakes: [], analyzedRecordingCount: 0, migrationMissing: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { mistakes: [], analyzedRecordingCount: 0, migrationMissing: false };
  }

  const [{ data: mistakeRows, error: mistakesError }, { count: analyzedCount }] = await Promise.all([
    supabase
      .from("mistakes")
      .select("*")
      .eq("user_id", user.id)
      .order("last_seen_at", { ascending: false })
      .limit(200),
    supabase
      .from("recordings")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "done"),
  ]);

  if (mistakesError) {
    const missing = /relation .*mistakes.* does not exist|could not find the table/i.test(
      mistakesError.message,
    );
    return {
      mistakes: [],
      analyzedRecordingCount: analyzedCount ?? 0,
      migrationMissing: missing,
    };
  }

  const rows = mistakeRows ?? [];
  if (rows.length === 0) {
    return {
      mistakes: [],
      analyzedRecordingCount: analyzedCount ?? 0,
      migrationMissing: false,
    };
  }

  const mistakeIds = rows.map((r) => r.id);
  const [{ data: occRows }, { data: attemptRows }] = await Promise.all([
    supabase
      .from("mistake_occurrences")
      .select("mistake_id, original, correction, context, created_at")
      .eq("user_id", user.id)
      .in("mistake_id", mistakeIds)
      .order("created_at", { ascending: false })
      .limit(400),
    supabase
      .from("drill_attempts")
      .select("mistake_id")
      .eq("user_id", user.id)
      .in("mistake_id", mistakeIds)
      .limit(1000),
  ]);

  const latestOccByMistake = new Map<
    string,
    { original: string; correction: string; context: string }
  >();
  for (const occ of occRows ?? []) {
    if (!latestOccByMistake.has(occ.mistake_id)) {
      latestOccByMistake.set(occ.mistake_id, {
        original: occ.original,
        correction: occ.correction,
        context: occ.context,
      });
    }
  }

  const attemptCountByMistake = new Map<string, number>();
  for (const att of attemptRows ?? []) {
    attemptCountByMistake.set(att.mistake_id, (attemptCountByMistake.get(att.mistake_id) ?? 0) + 1);
  }

  const nowMs = Date.now();
  const mistakes: MistakeListItem[] = rows.map((row) => {
    const mapped = mapMistakeRow(row);
    const priorityScore = computeMistakePriorityScore(
      mapped.occurrences,
      mapped.last_seen_at,
      nowMs,
    );
    return {
      ...mapped,
      priorityScore,
      priorityTier: getPriorityTier(priorityScore, mapped.status),
      latestOccurrence: latestOccByMistake.get(mapped.id) ?? null,
      drillAttemptCount: attemptCountByMistake.get(mapped.id) ?? 0,
    };
  });

  return {
    mistakes,
    analyzedRecordingCount: analyzedCount ?? 0,
    migrationMissing: false,
  };
});

export interface MistakeDetailBundle {
  mistake: MistakeRecord;
  occurrences: MistakeOccurrenceRecord[];
  attempts: DrillAttemptRecord[];
  userCefrLevel: CefrLevel;
  userLongPauseMs: number;
  aiProviders: ConfiguredAiProviders;
  nextMistake: { id: string; title: string } | null;
}

/**
 * Loads one mistake, its real past occurrences (with source session links),
 * recent drill attempts (with 1-hour signed audio URLs), and AI provider availability.
 */
export const getMistakeDetail = cache(
  async (mistakeId: string): Promise<MistakeDetailBundle | null> => {
    if (!isSupabaseConfigured()) return null;
    const parsed = mistakeIdSchema.safeParse(mistakeId);
    if (!parsed.success) return null;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: row, error } = await supabase
      .from("mistakes")
      .select("*")
      .eq("id", parsed.data)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error || !row) return null;

    const [{ data: occRows }, { data: attemptRows }, { data: profile }, { data: siblingRows }] =
      await Promise.all([
        supabase
          .from("mistake_occurrences")
          .select("*")
          .eq("mistake_id", row.id)
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("drill_attempts")
          .select("*")
          .eq("mistake_id", row.id)
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(25),
        supabase
          .from("profiles")
          .select("cefr_level, long_pause_ms")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("mistakes")
          .select("id, title, occurrences, last_seen_at, status")
          .eq("user_id", user.id)
          .neq("id", row.id)
          .neq("status", "mastered")
          .limit(20),
      ]);

    // Resolve session links for occurrences that came from recordings
    const recIds = Array.from(
      new Set(
        (occRows ?? [])
          .map((o) => o.recording_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );

    const recToSessionMap = new Map<string, { sessionId: string; topic: string }>();
    if (recIds.length > 0) {
      const { data: recRows } = await supabase
        .from("recordings")
        .select("id, session_id, practice_sessions!inner(topic)")
        .eq("user_id", user.id)
        .in("id", recIds);

      for (const r of recRows ?? []) {
        const sess = r.practice_sessions as unknown as { topic?: string } | null;
        recToSessionMap.set(r.id, {
          sessionId: r.session_id,
          topic: sess?.topic ?? "Practice Session",
        });
      }
    }

    const occurrences: MistakeOccurrenceRecord[] = (occRows ?? []).map((occ: OccurrenceRow) => {
      const linked = occ.recording_id ? recToSessionMap.get(occ.recording_id) : undefined;
      return {
        id: occ.id,
        mistake_id: occ.mistake_id,
        user_id: occ.user_id,
        recording_id: occ.recording_id,
        session_id: linked?.sessionId ?? null,
        session_topic: linked?.topic ?? null,
        original: occ.original,
        correction: occ.correction,
        context: occ.context,
        created_at: occ.created_at,
      };
    });

    const attempts = await Promise.all(
      (attemptRows ?? []).map(async (att) => {
        let signedUrl: string | null = null;
        if (att.audio_path) {
          const { data: signed } = await supabase.storage
            .from("recordings")
            .createSignedUrl(att.audio_path, 3600);
          signedUrl = signed?.signedUrl ?? null;
        }
        return mapAttemptRow(att, signedUrl);
      }),
    );

    // Pick next highest-priority open/practicing mistake for seamless flow after drilling
    let nextMistake: { id: string; title: string } | null = null;
    if (siblingRows && siblingRows.length > 0) {
      const nowMs = Date.now();
      const sorted = [...siblingRows].sort(
        (a, b) =>
          computeMistakePriorityScore(b.occurrences, b.last_seen_at, nowMs) -
          computeMistakePriorityScore(a.occurrences, a.last_seen_at, nowMs),
      );
      nextMistake = { id: sorted[0]!.id, title: sorted[0]!.title };
    }

    return {
      mistake: mapMistakeRow(row),
      occurrences,
      attempts,
      userCefrLevel: (profile?.cefr_level as CefrLevel) || "B1",
      userLongPauseMs: profile?.long_pause_ms ?? 1000,
      aiProviders: getConfiguredAiProviders(),
      nextMistake,
    };
  },
);

/**
 * Lightweight summary for Today page's Quick Start card (no charts!).
 */
export const getTopActiveMistakeSummary = cache(
  async (): Promise<{ activeCount: number; topMistake: { id: string; title: string } | null }> => {
    if (!isSupabaseConfigured()) return { activeCount: 0, topMistake: null };

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { activeCount: 0, topMistake: null };

    const { data, error } = await supabase
      .from("mistakes")
      .select("id, title, occurrences, last_seen_at")
      .eq("user_id", user.id)
      .neq("status", "mastered")
      .limit(50);

    if (error || !data || data.length === 0) {
      return { activeCount: 0, topMistake: null };
    }

    const nowMs = Date.now();
    const sorted = [...data].sort(
      (a, b) =>
        computeMistakePriorityScore(b.occurrences, b.last_seen_at, nowMs) -
        computeMistakePriorityScore(a.occurrences, a.last_seen_at, nowMs),
    );

    return {
      activeCount: data.length,
      topMistake: { id: sorted[0]!.id, title: sorted[0]!.title },
    };
  },
);

/**
 * Maps canonical mistake keys to IDs for a user so SessionResultsClient can link directly to drills.
 */
export const getUserMistakeIdByKeyMap = cache(
  async (): Promise<Record<string, { id: string; status: MistakeStatus }>> => {
    if (!isSupabaseConfigured()) return {};

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return {};

    const { data, error } = await supabase
      .from("mistakes")
      .select("id, key, status")
      .eq("user_id", user.id)
      .limit(200);

    if (error || !data) return {};

    const map: Record<string, { id: string; status: MistakeStatus }> = {};
    for (const row of data) {
      map[row.key] = { id: row.id, status: row.status as MistakeStatus };
    }
    return map;
  },
);
