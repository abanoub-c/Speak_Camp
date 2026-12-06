import type { LessonReviewStatus } from "@/types/domain";

/**
 * Free-speech graduation rules (Phase 12 plan §5 & §8):
 * - A lesson becomes "Learned" once used correctly (correctUses >= 1 && errors === 0)
 *   in spontaneous speech on 3 different local calendar days.
 * - If a Learned pattern shows up with >= 2 errors again, it moves to "relapsed" and re-enters review.
 */
export const REQUIRED_GOOD_USE_DAYS = 3;
export const RELAPSE_ERROR_THRESHOLD = 2;

export interface ReviewGraduationSnapshot {
  status: LessonReviewStatus;
  step: number;
  due_date: string;
  good_use_dates: string[];
  relapse_count: number;
  learned_at: string | null;
  after_recording_id: string | null;
}

export interface FocusCheckSignal {
  correctUses: number;
  errors: number;
}

export interface GraduationTransitionResult {
  nextStatus: LessonReviewStatus;
  nextStep: number;
  nextDueDate: string;
  goodUseDates: string[];
  relapseCount: number;
  learnedAt: string | null;
  afterRecordingId: string | null;
  newlyLearned: boolean;
  relapsed: boolean;
  changed: boolean;
}

export function applyFocusCheckToReview(
  current: ReviewGraduationSnapshot,
  check: FocusCheckSignal,
  localDate: string,
  recordingId: string,
  nowIso: string = new Date().toISOString(),
): GraduationTransitionResult {
  const uniqueDates = new Set(current.good_use_dates);
  const hadGoodCleanUse = check.correctUses >= 1 && check.errors === 0;

  if (current.status === "learned") {
    if (check.errors > 0) {
      const nextRelapseCount = current.relapse_count + check.errors;
      if (nextRelapseCount >= RELAPSE_ERROR_THRESHOLD) {
        return {
          nextStatus: "relapsed",
          nextStep: 0,
          nextDueDate: localDate,
          goodUseDates: Array.from(uniqueDates).sort(),
          relapseCount: nextRelapseCount,
          learnedAt: current.learned_at,
          afterRecordingId: current.after_recording_id,
          newlyLearned: false,
          relapsed: true,
          changed: true,
        };
      }
      return {
        nextStatus: "learned",
        nextStep: current.step,
        nextDueDate: current.due_date,
        goodUseDates: Array.from(uniqueDates).sort(),
        relapseCount: nextRelapseCount,
        learnedAt: current.learned_at,
        afterRecordingId: current.after_recording_id,
        newlyLearned: false,
        relapsed: false,
        changed: nextRelapseCount !== current.relapse_count,
      };
    }

    // Update latest clean recording proof if they used it well again
    if (hadGoodCleanUse) {
      return {
        nextStatus: "learned",
        nextStep: current.step,
        nextDueDate: current.due_date,
        goodUseDates: Array.from(uniqueDates).sort(),
        relapseCount: 0,
        learnedAt: current.learned_at,
        afterRecordingId: recordingId,
        newlyLearned: false,
        relapsed: false,
        changed: current.relapse_count !== 0 || current.after_recording_id !== recordingId,
      };
    }

    return {
      nextStatus: current.status,
      nextStep: current.step,
      nextDueDate: current.due_date,
      goodUseDates: Array.from(uniqueDates).sort(),
      relapseCount: current.relapse_count,
      learnedAt: current.learned_at,
      afterRecordingId: current.after_recording_id,
      newlyLearned: false,
      relapsed: false,
      changed: false,
    };
  }

  // Learning or relapsed state
  if (hadGoodCleanUse) {
    const beforeSize = uniqueDates.size;
    uniqueDates.add(localDate);
    const sortedDates = Array.from(uniqueDates).sort();
    const graduates = sortedDates.length >= REQUIRED_GOOD_USE_DAYS;

    return {
      nextStatus: graduates ? "learned" : "learning",
      nextStep: current.step,
      nextDueDate: current.due_date,
      goodUseDates: sortedDates,
      relapseCount: 0,
      learnedAt: graduates ? nowIso : null,
      afterRecordingId: recordingId,
      newlyLearned: graduates,
      relapsed: false,
      changed:
        graduates ||
        sortedDates.length !== beforeSize ||
        current.status !== "learning" ||
        current.after_recording_id !== recordingId,
    };
  }

  return {
    nextStatus: current.status,
    nextStep: current.step,
    nextDueDate: current.due_date,
    goodUseDates: Array.from(uniqueDates).sort(),
    relapseCount: current.relapse_count,
    learnedAt: current.learned_at,
    afterRecordingId: current.after_recording_id,
    newlyLearned: false,
    relapsed: false,
    changed: false,
  };
}
