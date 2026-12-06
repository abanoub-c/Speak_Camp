import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { mapMistakeRow } from "@/features/mistakes/queries";
import { getConfiguredAiProviders, type ConfiguredAiProviders } from "@/lib/ai/models";
import type { AnalysisFocusTarget } from "@/lib/ai/prompts/analysis";
import { getLocalToday } from "@/lib/date/tz";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  CefrLevel,
  DrillItem,
  LessonAttemptRecord,
  LessonAttemptStep,
  LessonContent,
  LessonKind,
  LessonRecord,
  LessonReviewRecord,
  LessonReviewStatus,
  LessonSource,
  LessonStatus,
} from "@/types/domain";
import { buildFallbackLessonContent } from "@/lib/ai/providers/daily-lesson";
import {
  evaluatePatterns,
  isLegacyWordPronunciationKey,
  type OccurrenceSessionStats,
  type QualifiedPattern,
} from "./lib/patterns";
import { selectTodayLesson, type ScoredFixPattern } from "./lib/selection";
import { pickDueReviews } from "./lib/srs";
import { lessonContentSchema, lessonIdSchema } from "./schemas";

type LessonRow = Database["public"]["Tables"]["lessons"]["Row"];
type LessonReviewRow = Database["public"]["Tables"]["lesson_reviews"]["Row"];
type LessonAttemptRow = Database["public"]["Tables"]["lesson_attempts"]["Row"];
type FocusCheckRow = Database["public"]["Tables"]["lesson_focus_checks"]["Row"];

function isMissingLessonTableError(message: string | undefined): boolean {
  if (!message) return false;
  return /relation .*lessons.* does not exist|could not find the table.*lessons/i.test(message);
}

export function mapLessonRow(row: LessonRow): LessonRecord {
  const parsed = lessonContentSchema.safeParse(row.content);
  const content: LessonContent = parsed.success
    ? {
        ...parsed.data,
        practice: parsed.data.practice.map((item, idx) => ({
          ...item,
          id: item.id || `p-${idx + 1}`,
        })),
      }
    : buildFallbackLessonContent({
        source: row.source as LessonSource,
        kind: row.kind as LessonKind,
        targetKey: row.target_key,
        title: row.title,
        cefrLevel: "B1",
        reasonSummary: "",
        pastOccurrences: [],
        recentTranscriptSnippets: [],
      });

  return {
    id: row.id,
    user_id: row.user_id,
    local_date: row.local_date,
    source: row.source as LessonSource,
    mistake_id: row.mistake_id,
    growth_key: row.growth_key,
    target_key: row.target_key,
    kind: row.kind as LessonKind,
    title: row.title,
    content,
    provider: row.provider,
    status: row.status as LessonStatus,
    carried_from_date: row.carried_from_date,
    started_at: row.started_at,
    completed_at: row.completed_at,
    duration_seconds: row.duration_seconds,
    score: row.score,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function mapLessonReviewRow(row: LessonReviewRow): LessonReviewRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    lesson_id: row.lesson_id,
    mistake_id: row.mistake_id,
    target_key: row.target_key,
    title: row.title,
    kind: row.kind as LessonKind,
    step: row.step,
    due_date: row.due_date,
    last_reviewed_at: row.last_reviewed_at,
    lapses: row.lapses,
    status: row.status as LessonReviewStatus,
    good_use_dates: Array.isArray(row.good_use_dates) ? row.good_use_dates : [],
    relapse_count: row.relapse_count,
    learned_at: row.learned_at,
    before_recording_id: row.before_recording_id,
    after_recording_id: row.after_recording_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapAttemptRow(row: LessonAttemptRow, signedUrl: string | null): LessonAttemptRecord {
  return {
    id: row.id,
    lesson_id: row.lesson_id,
    user_id: row.user_id,
    review_id: row.review_id,
    step: row.step as LessonAttemptStep,
    item_id: row.item_id,
    item_prompt: row.item_prompt,
    audio_path: row.audio_path,
    transcript: row.transcript,
    passed: row.passed,
    score: row.score,
    feedback: row.feedback,
    improved_sentence: row.improved_sentence,
    created_at: row.created_at,
    signed_audio_url: signedUrl,
  };
}

export async function loadUserPatternStats(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{
  patterns: QualifiedPattern[];
  hasLegacyPronunciationRows: boolean;
}> {
  const [{ data: mistakeRows }, { data: occRows }] = await Promise.all([
    supabase
      .from("mistakes")
      .select("*")
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false })
      .limit(250),
    supabase
      .from("mistake_occurrences")
      .select("mistake_id, recording_id, session_id, original, correction, context, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const mappedMistakes = (mistakeRows ?? []).map(mapMistakeRow);
  const statsMap = new Map<string, OccurrenceSessionStats>();
  const sessionsByMistake = new Map<string, Set<string>>();

  for (const occ of occRows ?? []) {
    let entry = statsMap.get(occ.mistake_id);
    if (!entry) {
      entry = {
        totalOccurrences: 0,
        distinctSessions: 0,
        latestRecordingId: occ.recording_id,
        latestOriginal: occ.original,
        latestCorrection: occ.correction,
        latestContext: occ.context,
      };
      statsMap.set(occ.mistake_id, entry);
    }
    entry.totalOccurrences += 1;

    let sessionSet = sessionsByMistake.get(occ.mistake_id);
    if (!sessionSet) {
      sessionSet = new Set<string>();
      sessionsByMistake.set(occ.mistake_id, sessionSet);
    }
    const sessionToken = occ.session_id ?? occ.recording_id ?? occ.created_at.slice(0, 10);
    if (sessionToken) {
      sessionSet.add(sessionToken);
    }
    entry.distinctSessions = sessionSet.size;
  }

  const patterns = evaluatePatterns(mappedMistakes, statsMap);
  const hasLegacyPronunciationRows = mappedMistakes.some(
    (m) => !m.archived_at && isLegacyWordPronunciationKey(m.key),
  );

  return { patterns, hasLegacyPronunciationRows };
}

export interface TodayLessonSummary {
  lesson: LessonRecord | null;
  dueReviewCount: number;
  learnedCount: number;
  localToday: string;
  migrationMissing: boolean;
}

/**
 * Fast read-only query for Today page (never invokes AI during SSR so LCP stays < 2s).
 */
export const getTodayLessonSummary = cache(
  async (localToday: string): Promise<TodayLessonSummary> => {
    if (!isSupabaseConfigured()) {
      return {
        lesson: null,
        dueReviewCount: 0,
        learnedCount: 0,
        localToday,
        migrationMissing: false,
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return {
        lesson: null,
        dueReviewCount: 0,
        learnedCount: 0,
        localToday,
        migrationMissing: false,
      };
    }

    const [{ data: lessonRow, error: lessonErr }, { data: reviewRows }] = await Promise.all([
      supabase
        .from("lessons")
        .select("*")
        .eq("user_id", user.id)
        .eq("local_date", localToday)
        .maybeSingle(),
      supabase
        .from("lesson_reviews")
        .select("id, status, due_date, target_key")
        .eq("user_id", user.id)
        .limit(200),
    ]);

    if (lessonErr) {
      return {
        lesson: null,
        dueReviewCount: 0,
        learnedCount: 0,
        localToday,
        migrationMissing: isMissingLessonTableError(lessonErr.message),
      };
    }

    const mappedLesson = lessonRow ? mapLessonRow(lessonRow) : null;
    const reviews = reviewRows ?? [];
    const dueReviewCount = pickDueReviews(
      reviews.map((r) => ({
        id: r.id,
        status: r.status as LessonReviewStatus,
        due_date: r.due_date,
        target_key: r.target_key,
      })),
      localToday,
      mappedLesson?.target_key ?? null,
      10,
    ).length;
    const learnedCount = reviews.filter((r) => r.status === "learned").length;

    return {
      lesson: mappedLesson,
      dueReviewCount,
      learnedCount,
      localToday,
      migrationMissing: false,
    };
  },
);

export interface LearnedReviewItem extends LessonReviewRecord {
  beforeAudioUrl: string | null;
  afterAudioUrl: string | null;
}

export interface LearnHubData {
  localToday: string;
  todayLesson: LessonRecord | null;
  completedLessonsCount: number;
  dueReviews: LessonReviewRecord[];
  learningReviews: LessonReviewRecord[];
  learnedReviews: LearnedReviewItem[];
  upcomingPatterns: ScoredFixPattern[];
  qualifiedPatternCount: number;
  totalPatternCount: number;
  needsPatternRebuild: boolean;
  migrationMissing: boolean;
}

export const getLearnHubData = cache(async (): Promise<LearnHubData> => {
  if (!isSupabaseConfigured()) {
    return {
      localToday: getLocalToday("UTC"),
      todayLesson: null,
      completedLessonsCount: 0,
      dueReviews: [],
      learningReviews: [],
      learnedReviews: [],
      upcomingPatterns: [],
      qualifiedPatternCount: 0,
      totalPatternCount: 0,
      needsPatternRebuild: false,
      migrationMissing: false,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      localToday: getLocalToday("UTC"),
      todayLesson: null,
      completedLessonsCount: 0,
      dueReviews: [],
      learningReviews: [],
      learnedReviews: [],
      upcomingPatterns: [],
      qualifiedPatternCount: 0,
      totalPatternCount: 0,
      needsPatternRebuild: false,
      migrationMissing: false,
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, cefr_level")
    .eq("id", user.id)
    .maybeSingle();

  const tz = profile?.timezone || "UTC";
  const userCefr = (profile?.cefr_level as CefrLevel) || "B1";
  const localToday = getLocalToday(tz);

  const [
    { data: todayRow, error: lessonsErr },
    { data: recentLessonRows },
    { data: reviewRows },
    { count: completedCount },
    patternBundle,
  ] = await Promise.all([
    supabase
      .from("lessons")
      .select("*")
      .eq("user_id", user.id)
      .eq("local_date", localToday)
      .maybeSingle(),
    supabase
      .from("lessons")
      .select("local_date, source, target_key, status")
      .eq("user_id", user.id)
      .order("local_date", { ascending: false })
      .limit(14),
    supabase
      .from("lesson_reviews")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase
      .from("lessons")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "completed"),
    loadUserPatternStats(supabase, user.id),
  ]);

  if (lessonsErr) {
    return {
      localToday,
      todayLesson: null,
      completedLessonsCount: 0,
      dueReviews: [],
      learningReviews: [],
      learnedReviews: [],
      upcomingPatterns: [],
      qualifiedPatternCount: 0,
      totalPatternCount: patternBundle.patterns.length,
      needsPatternRebuild: patternBundle.hasLegacyPronunciationRows,
      migrationMissing: isMissingLessonTableError(lessonsErr.message),
    };
  }

  const todayLesson = todayRow ? mapLessonRow(todayRow) : null;
  const reviews = (reviewRows ?? []).map(mapLessonReviewRow);
  const dueReviews = pickDueReviews(reviews, localToday, todayLesson?.target_key ?? null, 5);
  const learningReviews = reviews.filter((r) => r.status === "learning" || r.status === "relapsed");
  const learnedRaw = reviews.filter((r) => r.status === "learned");

  // Sign before/after audio clips for the Learned list (up to 12 most recent)
  const recIds = new Set<string>();
  for (const r of learnedRaw.slice(0, 12)) {
    if (r.before_recording_id) recIds.add(r.before_recording_id);
    if (r.after_recording_id) recIds.add(r.after_recording_id);
  }

  const signedByRecId = new Map<string, string>();
  if (recIds.size > 0) {
    const { data: recs } = await supabase
      .from("recordings")
      .select("id, audio_path")
      .eq("user_id", user.id)
      .in("id", Array.from(recIds));

    await Promise.all(
      (recs ?? []).map(async (rec) => {
        if (!rec.audio_path) return;
        const { data: signed } = await supabase.storage
          .from("recordings")
          .createSignedUrl(rec.audio_path, 3600);
        if (signed?.signedUrl) {
          signedByRecId.set(rec.id, signed.signedUrl);
        }
      }),
    );
  }

  const learnedReviews: LearnedReviewItem[] = learnedRaw.map((r) => ({
    ...r,
    beforeAudioUrl: r.before_recording_id ? (signedByRecId.get(r.before_recording_id) ?? null) : null,
    afterAudioUrl: r.after_recording_id ? (signedByRecId.get(r.after_recording_id) ?? null) : null,
  }));

  const relapsedKeys = new Set(reviews.filter((r) => r.status === "relapsed").map((r) => r.target_key));
  const learnedKeys = new Set(learnedRaw.map((r) => r.target_key));

  const previewSelection = selectTodayLesson({
    userCefr,
    localToday,
    patterns: patternBundle.patterns,
    recentLessons: (recentLessonRows ?? []).map((l) => ({
      localDate: l.local_date,
      source: l.source as LessonSource,
      targetKey: l.target_key,
      status: l.status,
    })),
    relapsedTargetKeys: relapsedKeys,
    learnedTargetKeys: learnedKeys,
    metricAverages: {},
  });

  // Build "Coming up next" list (exclude today's active fix if already selected)
  const upcomingPatterns = previewSelection.upcomingFixQueue
    .filter((item) => item.pattern.mistake.key !== todayLesson?.target_key)
    .slice(0, 3);

  return {
    localToday,
    todayLesson,
    completedLessonsCount: completedCount ?? 0,
    dueReviews,
    learningReviews,
    learnedReviews,
    upcomingPatterns,
    qualifiedPatternCount: patternBundle.patterns.filter((p) => p.qualified).length,
    totalPatternCount: patternBundle.patterns.length,
    needsPatternRebuild: patternBundle.hasLegacyPronunciationRows,
    migrationMissing: false,
  };
});

export interface InterleavedReviewItem {
  reviewId: string;
  targetKey: string;
  title: string;
  kind: LessonKind;
  item: DrillItem;
}

export interface LessonRunnerBundle {
  lesson: LessonRecord;
  noticeAudioUrl: string | null;
  dueReviewItems: InterleavedReviewItem[];
  attempts: LessonAttemptRecord[];
  configuredProviders: ConfiguredAiProviders;
  longPauseMs: number;
  userCefr: CefrLevel;
}

export const getLessonRunnerData = cache(
  async (lessonId: string): Promise<LessonRunnerBundle | null> => {
    if (!isSupabaseConfigured()) return null;
    if (!lessonIdSchema.safeParse(lessonId).success) return null;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const [{ data: lessonRow }, { data: profile }, { data: attemptRows }, { data: reviewRows }] =
      await Promise.all([
        supabase
          .from("lessons")
          .select("*")
          .eq("id", lessonId)
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("profiles")
          .select("timezone, cefr_level, long_pause_ms")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("lesson_attempts")
          .select("*")
          .eq("lesson_id", lessonId)
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(60),
        supabase
          .from("lesson_reviews")
          .select("*")
          .eq("user_id", user.id)
          .in("status", ["learning", "relapsed"])
          .limit(50),
      ]);

    if (!lessonRow) return null;

    const lesson = mapLessonRow(lessonRow);
    const localToday = getLocalToday(profile?.timezone || "UTC");

    // Sign notice recording clip if present
    let noticeAudioUrl: string | null = null;
    if (lesson.content.notice.recordingId) {
      const { data: rec } = await supabase
        .from("recordings")
        .select("audio_path")
        .eq("id", lesson.content.notice.recordingId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (rec?.audio_path) {
        const { data: signed } = await supabase.storage
          .from("recordings")
          .createSignedUrl(rec.audio_path, 3600);
        noticeAudioUrl = signed?.signedUrl ?? null;
      }
    }

    // Pick up to 2 due reviews and load one practice item from each original lesson for interleaving
    const dueReviews = pickDueReviews(
      (reviewRows ?? []).map(mapLessonReviewRow),
      localToday,
      lesson.target_key,
      2,
    );

    const dueReviewItems: InterleavedReviewItem[] = [];
    if (dueReviews.length > 0) {
      const { data: revLessons } = await supabase
        .from("lessons")
        .select("id, content, title, kind, target_key")
        .eq("user_id", user.id)
        .in(
          "id",
          dueReviews.map((r) => r.lesson_id),
        );

      const lessonById = new Map((revLessons ?? []).map((l) => [l.id, l]));
      for (const rev of dueReviews) {
        const orig = lessonById.get(rev.lesson_id);
        const parsed = orig ? lessonContentSchema.safeParse(orig.content) : null;
        const firstTransform =
          parsed?.success
            ? parsed.data.practice.find((p) => p.kind === "transform") ?? parsed.data.practice[0]
            : null;
        const drillItem: DrillItem = firstTransform
          ? { ...firstTransform, id: `rev-${rev.id}` }
          : {
              id: `rev-${rev.id}`,
              kind: "say_sentence",
              instruction: `Quick review (${rev.title}): say a clean sentence using this skill.`,
              prompt: `Use "${rev.title}" naturally in one clear spoken sentence.`,
              hint: "Recall what you learned in this earlier lesson.",
              targetAnswer: "",
              targetSeconds: 20,
            };

        dueReviewItems.push({
          reviewId: rev.id,
          targetKey: rev.target_key,
          title: rev.title,
          kind: rev.kind,
          item: drillItem,
        });
      }
    }

    // Sign attempt audio URLs
    const attempts = await Promise.all(
      (attemptRows ?? []).map(async (row) => {
        let url: string | null = null;
        if (row.audio_path) {
          const { data: signed } = await supabase.storage
            .from("recordings")
            .createSignedUrl(row.audio_path, 3600);
          url = signed?.signedUrl ?? null;
        }
        return mapAttemptRow(row, url);
      }),
    );

    return {
      lesson,
      noticeAudioUrl,
      dueReviewItems,
      attempts,
      configuredProviders: getConfiguredAiProviders(),
      longPauseMs: profile?.long_pause_ms ?? 1000,
      userCefr: (profile?.cefr_level as CefrLevel) || "B1",
    };
  },
);

export interface PatternsLibraryData {
  patterns: QualifiedPattern[];
  hasLegacyPronunciationRows: boolean;
  analyzedRecordingCount: number;
}

export const getPatternsLibraryData = cache(async (): Promise<PatternsLibraryData> => {
  if (!isSupabaseConfigured()) {
    return { patterns: [], hasLegacyPronunciationRows: false, analyzedRecordingCount: 0 };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { patterns: [], hasLegacyPronunciationRows: false, analyzedRecordingCount: 0 };
  }

  const [bundle, { count: recCount }] = await Promise.all([
    loadUserPatternStats(supabase, user.id),
    supabase
      .from("recordings")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "done"),
  ]);

  return {
    patterns: bundle.patterns,
    hasLegacyPronunciationRows: bundle.hasLegacyPronunciationRows,
    analyzedRecordingCount: recCount ?? 0,
  };
});

export interface ActiveFocusTargetWithLesson extends AnalysisFocusTarget {
  lessonId: string;
  reviewId: string | null;
  title: string;
  isTodayLesson: boolean;
}

/**
 * Loads up to 3 active focus targets for normal Repeat Talk / Free Talk evaluation:
 * today's lesson + up to 2 learning/relapsed reviews.
 */
export async function getActiveFocusTargets(
  supabase: SupabaseClient<Database>,
  userId: string,
  localDate: string,
): Promise<ActiveFocusTargetWithLesson[]> {
  try {
    const [{ data: todayRow }, { data: reviewRows }] = await Promise.all([
      supabase
        .from("lessons")
        .select("id, target_key, title, content, status")
        .eq("user_id", userId)
        .eq("local_date", localDate)
        .neq("status", "skipped")
        .maybeSingle(),
      supabase
        .from("lesson_reviews")
        .select("id, lesson_id, target_key, title, status, due_date")
        .eq("user_id", userId)
        .in("status", ["learning", "relapsed"])
        .order("updated_at", { ascending: false })
        .limit(6),
    ]);

    const targets: ActiveFocusTargetWithLesson[] = [];
    const seenKeys = new Set<string>();

    if (todayRow) {
      const parsed = lessonContentSchema.safeParse(todayRow.content);
      const focus = parsed.success ? parsed.data.focus : null;
      const matchingReview = (reviewRows ?? []).find((r) => r.lesson_id === todayRow.id);
      targets.push({
        lessonId: todayRow.id,
        reviewId: matchingReview?.id ?? null,
        targetKey: todayRow.target_key,
        title: todayRow.title,
        label: focus?.label || todayRow.title,
        targetForms: focus?.targetForms ?? [],
        avoidForms: focus?.avoidForms ?? [],
        isTodayLesson: true,
      });
      seenKeys.add(todayRow.target_key);
    }

    const extraReviews = (reviewRows ?? []).filter((r) => !seenKeys.has(r.target_key)).slice(0, 2);
    if (extraReviews.length > 0) {
      const { data: revLessons } = await supabase
        .from("lessons")
        .select("id, content")
        .eq("user_id", userId)
        .in(
          "id",
          extraReviews.map((r) => r.lesson_id),
        );
      const contentByLessonId = new Map((revLessons ?? []).map((l) => [l.id, l.content]));

      for (const rev of extraReviews) {
        if (targets.length >= 3) break;
        const parsed = lessonContentSchema.safeParse(contentByLessonId.get(rev.lesson_id));
        const focus = parsed.success ? parsed.data.focus : null;
        targets.push({
          lessonId: rev.lesson_id,
          reviewId: rev.id,
          targetKey: rev.target_key,
          title: rev.title,
          label: focus?.label || rev.title,
          targetForms: focus?.targetForms ?? [],
          avoidForms: focus?.avoidForms ?? [],
          isTodayLesson: false,
        });
      }
    }

    return targets;
  } catch {
    return [];
  }
}

export interface SessionFocusCheckDisplay {
  id: string;
  lessonId: string;
  targetKey: string;
  title: string;
  label: string;
  correctUses: number;
  errors: number;
  examples: Array<{ text: string; correct: boolean; correction?: string }>;
  goodUseDaysCount: number;
  status: LessonReviewStatus | null;
}

/**
 * Loads aggregated focus-check results for a completed practice session (shown at top of Session Results).
 */
export async function getSessionFocusChecks(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<SessionFocusCheckDisplay[]> {
  try {
    const { data: rows } = await supabase
      .from("lesson_focus_checks")
      .select("*")
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    if (!rows || rows.length === 0) return [];

    const lessonIds = Array.from(new Set(rows.map((r) => r.lesson_id)));
    const [{ data: lessonRows }, { data: reviewRows }] = await Promise.all([
      supabase
        .from("lessons")
        .select("id, title, content")
        .eq("user_id", userId)
        .in("id", lessonIds),
      supabase
        .from("lesson_reviews")
        .select("lesson_id, good_use_dates, status")
        .eq("user_id", userId)
        .in("lesson_id", lessonIds),
    ]);

    const lessonMap = new Map((lessonRows ?? []).map((l) => [l.id, l]));
    const reviewMap = new Map((reviewRows ?? []).map((r) => [r.lesson_id, r]));

    // Aggregate across multiple rounds of the same session per lessonId
    const byLesson = new Map<string, SessionFocusCheckDisplay>();
    for (const row of rows as FocusCheckRow[]) {
      const lesson = lessonMap.get(row.lesson_id);
      const review = reviewMap.get(row.lesson_id);
      const parsed = lesson ? lessonContentSchema.safeParse(lesson.content) : null;
      const examples = Array.isArray(row.examples)
        ? (row.examples as Array<{ text: string; correct: boolean; correction?: string }>)
        : [];

      const existing = byLesson.get(row.lesson_id);
      if (existing) {
        existing.correctUses += row.correct_uses;
        existing.errors += row.errors;
        existing.examples.push(...examples);
      } else {
        byLesson.set(row.lesson_id, {
          id: row.id,
          lessonId: row.lesson_id,
          targetKey: row.target_key,
          title: lesson?.title ?? row.target_key,
          label: parsed?.success ? parsed.data.focus.label : (lesson?.title ?? row.target_key),
          correctUses: row.correct_uses,
          errors: row.errors,
          examples: [...examples],
          goodUseDaysCount: Array.isArray(review?.good_use_dates) ? review.good_use_dates.length : 0,
          status: (review?.status as LessonReviewStatus | undefined) ?? null,
        });
      }
    }

    return Array.from(byLesson.values());
  } catch {
    return [];
  }
}
