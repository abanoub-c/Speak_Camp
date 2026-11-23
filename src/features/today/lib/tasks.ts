import {
  addCalendarDays,
  getWeekdayOfDateKey,
  normalizePracticeWeekdays,
} from "@/lib/date/camp-days";
import type { CampExerciseType, CampWithDetails } from "@/types/domain";

export interface TodaySessionSummary {
  campId: string | null;
  exerciseType: CampExerciseType;
  durationSeconds: number;
}

export interface TodayTask {
  id: string;
  campId: string;
  campName: string;
  campEmoji: string;
  exerciseType: CampExerciseType;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  completedMinutes: number;
  done: boolean;
  href: string;
}

export interface TodayTasksResult {
  tasks: TodayTask[];
  doneCount: number;
  totalCount: number;
  completedMinutes: number;
  targetMinutes: number;
  activeCampCount: number;
  isRestDay: boolean;
}

export interface CurrentCampSelection {
  activeCamp: CampWithDetails | null;
  upcomingCamp: CampWithDetails | null;
  pausedCamp: CampWithDetails | null;
}

export interface WeekPracticeDay {
  dateKey: string;
  label: string;
  practiced: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const MONDAY_FIRST_LABELS = ["M", "T", "W", "T", "F", "S", "S"] as const;

/**
 * Picks the most recent active camp for the Current Camp card (PRD §3.3 & §3.4).
 * Also identifies the nearest scheduled or paused camp when no active camp exists.
 */
export function selectCurrentCamp(camps: readonly CampWithDetails[]): CurrentCampSelection {
  const activeCamps = camps
    .filter((c) => c.effective_status === "active")
    .sort((a, b) => {
      const startDiff = b.start_date.localeCompare(a.start_date);
      if (startDiff !== 0) return startDiff;
      return b.created_at.localeCompare(a.created_at);
    });

  const scheduledCamps = camps
    .filter((c) => c.effective_status === "scheduled")
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const pausedCamps = camps
    .filter((c) => c.effective_status === "paused")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return {
    activeCamp: activeCamps[0] ?? null,
    upcomingCamp: scheduledCamps[0] ?? null,
    pausedCamp: pausedCamps[0] ?? null,
  };
}

/**
 * Generates today's practice checklist from all active camps whose practice_weekdays
 * include `localToday` (Architecture §5.4).
 */
export function generateTodayTasks(
  camps: readonly CampWithDetails[],
  localToday: string,
  todaySessions: readonly TodaySessionSummary[] = [],
): TodayTasksResult {
  const activeCamps = camps.filter((c) => c.effective_status === "active");
  const todayWeekday = getWeekdayOfDateKey(localToday);

  const tasks: TodayTask[] = [];
  let campsScheduledToday = 0;

  for (const camp of activeCamps) {
    const withinDates = localToday >= camp.start_date && localToday <= camp.end_date;
    const weekdays = normalizePracticeWeekdays(camp.practice_weekdays);
    const isPracticeDay = withinDates && weekdays.includes(todayWeekday);

    if (!isPracticeDay) continue;
    campsScheduledToday += 1;

    const sortedExercises = camp.exercises.slice().sort((a, b) => a.sort_order - b.sort_order);

    for (const exercise of sortedExercises) {
      if (exercise.exercise_type === "shadowing") {
        const targetMin = exercise.settings.dailyMinutes;
        const matchingSeconds = todaySessions
          .filter((s) => s.campId === camp.id && s.exerciseType === "shadowing")
          .reduce((sum, s) => sum + Math.max(0, s.durationSeconds), 0);
        const completedMinutes = Math.round(matchingSeconds / 60);
        const done = completedMinutes >= targetMin;

        const levelsText = exercise.settings.levels.join(", ");
        const catsText =
          exercise.settings.categories.length > 0
            ? exercise.settings.categories.slice(0, 2).join(", ")
            : "Any category";

        tasks.push({
          id: `${camp.id}:shadowing`,
          campId: camp.id,
          campName: camp.name,
          campEmoji: camp.emoji,
          exerciseType: "shadowing",
          title: `Shadowing · ${targetMin} min`,
          subtitle: `${levelsText} · ${catsText}`,
          estimatedMinutes: targetMin,
          completedMinutes: Math.min(targetMin, completedMinutes),
          done,
          href: `/shadowing?camp=${camp.id}`,
        });
      } else if (exercise.exercise_type === "repeat_talk") {
        const patternMinutes = exercise.settings.pattern.reduce((sum, m) => sum + m, 0);
        const sessionsTarget = exercise.settings.sessionsPerDay;
        const estimatedMinutes = Math.round(patternMinutes * sessionsTarget);

        const matchingSessions = todaySessions.filter(
          (s) => s.campId === camp.id && s.exerciseType === "repeat_talk",
        );
        const done = matchingSessions.length >= sessionsTarget;
        const completedMinutes = Math.round(
          matchingSessions.reduce((sum, s) => sum + Math.max(0, s.durationSeconds), 0) / 60,
        );

        const patternText = exercise.settings.pattern.join(" / ");
        const catsText = exercise.settings.categoryIds.slice(0, 2).join(", ");
        const extraCats =
          exercise.settings.categoryIds.length > 2
            ? ` +${exercise.settings.categoryIds.length - 2}`
            : "";

        tasks.push({
          id: `${camp.id}:repeat_talk`,
          campId: camp.id,
          campName: camp.name,
          campEmoji: camp.emoji,
          exerciseType: "repeat_talk",
          title: `Repeat Talk · ${patternText}`,
          subtitle: `${sessionsTarget} session${sessionsTarget === 1 ? "" : "s"} · ${catsText}${extraCats}`,
          estimatedMinutes,
          completedMinutes: done ? estimatedMinutes : Math.min(estimatedMinutes, completedMinutes),
          done,
          href: `/repeat-talk?camp=${camp.id}`,
        });
      }
    }
  }

  const doneCount = tasks.filter((t) => t.done).length;
  const targetMinutes = tasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);
  const completedMinutes = tasks.reduce((sum, t) => sum + t.completedMinutes, 0);

  return {
    tasks,
    doneCount,
    totalCount: tasks.length,
    completedMinutes,
    targetMinutes,
    activeCampCount: activeCamps.length,
    isRestDay: activeCamps.length > 0 && campsScheduledToday === 0,
  };
}

/**
 * Builds the 7-day Monday..Sunday indicator strip inside <StreakCard>
 * from the user's local today, current streak length, and last practice date.
 */
export function getWeekPracticeStrip(
  localToday: string,
  currentStreak: number,
  lastPracticeDate: string | null,
): WeekPracticeDay[] {
  const weekday = getWeekdayOfDateKey(localToday); // 0=Sun..6=Sat
  const daysSinceMonday = (weekday + 6) % 7;
  const mondayKey = addCalendarDays(localToday, -daysSinceMonday);

  const streakStart =
    currentStreak > 0 && lastPracticeDate
      ? addCalendarDays(lastPracticeDate, -(currentStreak - 1))
      : null;

  return MONDAY_FIRST_LABELS.map((label, idx) => {
    const dateKey = addCalendarDays(mondayKey, idx);
    const practiced = Boolean(
      streakStart &&
        lastPracticeDate &&
        dateKey >= streakStart &&
        dateKey <= lastPracticeDate &&
        dateKey <= localToday,
    );
    return {
      dateKey,
      label,
      practiced,
      isToday: dateKey === localToday,
      isFuture: dateKey > localToday,
    };
  });
}
