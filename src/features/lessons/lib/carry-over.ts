import type { LessonStatus } from "@/types/domain";
import { addCalendarDays } from "./srs";

export interface CarryOverCandidate {
  local_date: string;
  status: LessonStatus;
  carried_from_date: string | null;
}

/**
 * Unfinished lessons (ready or in_progress) from yesterday carry over ONCE to today.
 * If it was already carried over once (`carried_from_date !== null`), we pick a fresh lesson instead.
 */
export function shouldCarryOverLesson(
  previousLesson: CarryOverCandidate | null | undefined,
  localToday: string,
): boolean {
  if (!previousLesson) return false;
  if (previousLesson.status !== "ready" && previousLesson.status !== "in_progress") {
    return false;
  }
  if (previousLesson.carried_from_date !== null) {
    return false;
  }
  const yesterday = addCalendarDays(localToday, -1);
  return previousLesson.local_date === yesterday;
}
