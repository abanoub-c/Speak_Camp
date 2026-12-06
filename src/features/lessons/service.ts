import type { SupabaseClient } from "@supabase/supabase-js";
import {
  awardLessonCompletePoints,
  awardLessonLearnedPoints,
} from "@/features/gamification/engine";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/types/database";
import type {
  AiFocusCheckItem,
  FocusCheckExample,
  GamificationRewardSummary,
  LessonReviewStatus,
} from "@/types/domain";
import { applyFocusCheckToReview } from "./lib/graduation";
import { addCalendarDays } from "./lib/srs";
import type { ActiveFocusTargetWithLesson } from "./queries";

export interface CompleteLessonResult {
  score: number;
  nextReviewDate: string;
  gamification: GamificationRewardSummary | null;
}

/**
 * Finalizes a Daily Lesson:
 * 1. Computes average score from lesson attempts and marks `lessons.status = 'completed'`.
 * 2. Creates or refreshes the `lesson_reviews` entry scheduled for tomorrow (`localToday + 1`).
 * 3. Clears `pinned_next` if this lesson came from a pinned mistake pattern.
 * 4. Logs a `practice_sessions` row (`exercise_type = 'lesson'`) so minutes count toward streak.
 * 5. Awards +10 pts (`lesson_complete`, idempotent per lesson) + refreshes streak.
 */
export async function completeLessonAndScheduleReview(
  supabase: SupabaseClient<Database>,
  input: {
    userId: string;
    lessonId: string;
    localToday: string;
    durationSeconds: number;
  },
): Promise<CompleteLessonResult | null> {
  const { data: lesson } = await supabase
    .from("lessons")
    .select("*")
    .eq("id", input.lessonId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (!lesson) return null;

  const { data: attempts } = await supabase
    .from("lesson_attempts")
    .select("score, passed")
    .eq("lesson_id", lesson.id)
    .eq("user_id", input.userId);

  const scored = (attempts ?? []).filter((a) => typeof a.score === "number");
  const avgScore =
    scored.length > 0
      ? Math.round(scored.reduce((acc, a) => acc + (a.score ?? 0), 0) / scored.length)
      : 85;

  const nowIso = new Date().toISOString();
  const safeDuration = Math.max(60, Math.min(3600, Math.round(input.durationSeconds)));
  const wasAlreadyCompleted = lesson.status === "completed";

  await supabase
    .from("lessons")
    .update({
      status: "completed",
      completed_at: lesson.completed_at ?? nowIso,
      started_at: lesson.started_at ?? nowIso,
      duration_seconds: Math.max(lesson.duration_seconds, safeDuration),
      score: avgScore,
    })
    .eq("id", lesson.id)
    .eq("user_id", input.userId);

  // Clear pinned_next on linked mistake once completed
  if (lesson.mistake_id) {
    await supabase
      .from("mistakes")
      .update({ pinned_next: false, last_practiced_at: nowIso })
      .eq("id", lesson.mistake_id)
      .eq("user_id", input.userId);
  }

  // Extract before_recording_id from lesson content if present
  const contentObj =
    lesson.content && typeof lesson.content === "object" && !Array.isArray(lesson.content)
      ? (lesson.content as Record<string, unknown>)
      : null;
  const noticeObj =
    contentObj?.notice && typeof contentObj.notice === "object" && !Array.isArray(contentObj.notice)
      ? (contentObj.notice as Record<string, unknown>)
      : null;
  const beforeRecordingId =
    typeof noticeObj?.recordingId === "string" ? noticeObj.recordingId : null;

  const nextReviewDate = addCalendarDays(input.localToday, 1);

  const { data: existingReview } = await supabase
    .from("lesson_reviews")
    .select("id")
    .eq("lesson_id", lesson.id)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (!existingReview) {
    await supabase.from("lesson_reviews").insert({
      user_id: input.userId,
      lesson_id: lesson.id,
      mistake_id: lesson.mistake_id,
      target_key: lesson.target_key,
      title: lesson.title,
      kind: lesson.kind,
      step: 0,
      due_date: nextReviewDate,
      status: "learning",
      before_recording_id: beforeRecordingId,
    });
  }

  // Record a practice_sessions row once so lesson minutes count toward streak & daily totals
  let sessionIdForStreak: string | null = null;
  if (!wasAlreadyCompleted) {
    const { data: ps } = await supabase
      .from("practice_sessions")
      .insert({
        user_id: input.userId,
        exercise_type: "lesson",
        topic: lesson.title,
        started_at: lesson.started_at ?? nowIso,
        ended_at: nowIso,
        duration_seconds: safeDuration,
        local_date: input.localToday,
        status: "done",
      })
      .select("id")
      .single();
    sessionIdForStreak = ps?.id ?? null;
  }

  // Award +10 pts for lesson completion (idempotent per lesson)
  const lessonReward = await awardLessonCompletePoints(input.userId, lesson.id, lesson.title);

  // Refresh streak so lesson minutes count toward the user's daily streak without double-awarding session_complete
  if (sessionIdForStreak) {
    try {
      const admin = createAdminClient();
      const { data: streakData } = await admin.rpc("refresh_streak", {
        p_user_id: input.userId,
        p_local_date: input.localToday,
      });
      if (lessonReward && Array.isArray(streakData) && streakData.length > 0) {
        const s = streakData[0] as {
          current_streak: number;
          longest_streak: number;
          total_practice_days: number;
          streak_incremented: boolean;
          freezes_consumed: number;
          milestone_reached: number | null;
          qualified_today: boolean;
        };
        lessonReward.streak = {
          currentStreak: s.current_streak,
          longestStreak: s.longest_streak,
          totalPracticeDays: s.total_practice_days,
          streakIncremented: s.streak_incremented,
          freezesConsumed: s.freezes_consumed,
          milestoneReached: s.milestone_reached,
          qualifiedToday: s.qualified_today,
        };
      }
    } catch {
      // Non-fatal
    }
  }

  return {
    score: avgScore,
    nextReviewDate,
    gamification: lessonReward,
  };
}

/**
 * Persists focusCheck results from a normal Repeat Talk / Free Talk recording and advances
 * free-speech graduation ("Learned" after 3 different local days of clean use -> +30 pts).
 */
export async function persistFocusChecksAndGraduate(
  supabase: SupabaseClient<Database>,
  input: {
    userId: string;
    recordingId: string;
    sessionId: string;
    localDate: string;
    activeTargets: readonly ActiveFocusTargetWithLesson[];
    focusCheck: readonly AiFocusCheckItem[] | undefined;
  },
): Promise<{ newlyLearnedRewards: GamificationRewardSummary[] }> {
  const newlyLearnedRewards: GamificationRewardSummary[] = [];
  if (!input.focusCheck || input.focusCheck.length === 0 || input.activeTargets.length === 0) {
    return { newlyLearnedRewards };
  }

  const targetByKey = new Map(input.activeTargets.map((t) => [t.targetKey, t]));
  const nowIso = new Date().toISOString();

  for (const item of input.focusCheck) {
    const target = targetByKey.get(item.targetKey);
    if (!target) continue;

    const correctUses = item.correctUses.length;
    const errors = item.errors.length;
    if (correctUses === 0 && errors === 0) continue;

    const examples: FocusCheckExample[] = [
      ...item.correctUses.slice(0, 4).map((u) => ({
        text: u.text.slice(0, 260),
        correct: true,
      })),
      ...item.errors.slice(0, 4).map((e) => ({
        text: e.original.slice(0, 260),
        correct: false,
        correction: e.correction.slice(0, 260),
      })),
    ];

    await supabase.from("lesson_focus_checks").upsert(
      {
        user_id: input.userId,
        lesson_id: target.lessonId,
        recording_id: input.recordingId,
        session_id: input.sessionId,
        target_key: target.targetKey,
        local_date: input.localDate,
        correct_uses: correctUses,
        errors,
        examples: examples as unknown as Json,
      },
      { onConflict: "lesson_id,recording_id" },
    );

    // Advance review graduation if a lesson_reviews row exists for this lesson
    const { data: review } = await supabase
      .from("lesson_reviews")
      .select(
        "id, mistake_id, title, status, step, due_date, good_use_dates, relapse_count, learned_at, after_recording_id",
      )
      .eq("lesson_id", target.lessonId)
      .eq("user_id", input.userId)
      .maybeSingle();

    if (!review) continue;

    const transition = applyFocusCheckToReview(
      {
        status: review.status as LessonReviewStatus,
        step: review.step,
        due_date: review.due_date,
        good_use_dates: Array.isArray(review.good_use_dates) ? review.good_use_dates : [],
        relapse_count: review.relapse_count,
        learned_at: review.learned_at,
        after_recording_id: review.after_recording_id,
      },
      { correctUses, errors },
      input.localDate,
      input.recordingId,
      nowIso,
    );

    if (transition.changed) {
      await supabase
        .from("lesson_reviews")
        .update({
          status: transition.nextStatus,
          step: transition.nextStep,
          due_date: transition.nextDueDate,
          good_use_dates: transition.goodUseDates,
          relapse_count: transition.relapseCount,
          learned_at: transition.learnedAt,
          after_recording_id: transition.afterRecordingId,
        })
        .eq("id", review.id)
        .eq("user_id", input.userId);
    }

    if (transition.newlyLearned) {
      if (review.mistake_id) {
        await supabase
          .from("mistakes")
          .update({ status: "mastered", mastered_at: nowIso })
          .eq("id", review.mistake_id)
          .eq("user_id", input.userId);
      }

      const reward = await awardLessonLearnedPoints(input.userId, review.id, review.title);
      if (reward) {
        newlyLearnedRewards.push(reward);
      }
    } else if (transition.relapsed && review.mistake_id) {
      await supabase
        .from("mistakes")
        .update({ status: "practicing", mastered_at: null })
        .eq("id", review.mistake_id)
        .eq("user_id", input.userId);
    }
  }

  return { newlyLearnedRewards };
}
