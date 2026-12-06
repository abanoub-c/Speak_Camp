import type { LessonReviewRecord } from "@/types/domain";

/**
 * Expanding spaced-retrieval intervals in days (Cepeda et al. 2008; Kim & Webb 2022).
 */
export const SRS_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

export function addCalendarDays(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  const dt = new Date(Date.UTC(year, month, day + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface NextReviewSchedule {
  nextStep: number;
  intervalDays: number;
  nextDueDate: string;
  lapsesDelta: number;
}

/**
 * Pure expanding-interval scheduler:
 * - Pass: advance step (capped at max interval 30d) and schedule `localToday + interval`.
 * - Fail: step back 1 level (min 0 → 1 day), increment `lapses`.
 */
export function scheduleNextReview(
  currentStep: number,
  passed: boolean,
  localToday: string,
): NextReviewSchedule {
  const maxStep = SRS_INTERVAL_DAYS.length - 1;
  const safeCurrent = Math.max(0, Math.min(maxStep, Math.floor(currentStep)));

  if (passed) {
    const nextStep = Math.min(maxStep, safeCurrent + 1);
    const intervalDays = SRS_INTERVAL_DAYS[safeCurrent] ?? 1;
    return {
      nextStep,
      intervalDays,
      nextDueDate: addCalendarDays(localToday, intervalDays),
      lapsesDelta: 0,
    };
  }

  const nextStep = Math.max(0, safeCurrent - 1);
  const intervalDays = SRS_INTERVAL_DAYS[nextStep] ?? 1;
  return {
    nextStep,
    intervalDays,
    nextDueDate: addCalendarDays(localToday, intervalDays),
    lapsesDelta: 1,
  };
}

/**
 * Picks up to `max` due review items to interleave inside today's lesson Practice step.
 * Relapsed reviews come first, followed by the earliest overdue dates.
 */
export function pickDueReviews<T extends Pick<LessonReviewRecord, "id" | "status" | "due_date" | "target_key">>(
  reviews: readonly T[],
  localToday: string,
  excludeTargetKey?: string | null,
  max: number = 2,
): T[] {
  return reviews
    .filter(
      (r) =>
        (r.status === "learning" || r.status === "relapsed") &&
        r.due_date <= localToday &&
        (!excludeTargetKey || r.target_key !== excludeTargetKey),
    )
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === "relapsed" ? -1 : 1;
      }
      return a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0;
    })
    .slice(0, Math.max(0, max));
}
