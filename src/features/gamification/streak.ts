import { diffCalendarDays } from "@/lib/date/camp-days";

/**
 * Streak milestones from `docs/01_PRD.md §3.11`.
 */
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 365] as const;
export type StreakMilestone = (typeof STREAK_MILESTONES)[number];

/**
 * Bonus points awarded when reaching a streak milestone (`docs/01_PRD.md §3.11 & §3.12`).
 * PRD specifies 7/30/100 -> +50 / +200 / +500; intermediate milestones bridge the climb cleanly.
 */
export const STREAK_MILESTONE_POINTS: Record<StreakMilestone, number> = {
  3: 25,
  7: 50,
  14: 100,
  30: 200,
  50: 300,
  100: 500,
  365: 1000,
};

export function isStreakMilestone(streakDays: number): streakDays is StreakMilestone {
  return (STREAK_MILESTONES as readonly number[]).includes(streakDays);
}

export function getStreakMilestoneBonus(streakDays: number): number {
  if (!isStreakMilestone(streakDays)) return 0;
  return STREAK_MILESTONE_POINTS[streakDays];
}

export function getNextStreakMilestone(currentStreak: number): {
  target: StreakMilestone;
  daysRemaining: number;
  bonusPoints: number;
} | null {
  const safe = Math.max(0, Math.floor(currentStreak));
  for (const milestone of STREAK_MILESTONES) {
    if (milestone > safe) {
      return {
        target: milestone,
        daysRemaining: milestone - safe,
        bonusPoints: STREAK_MILESTONE_POINTS[milestone],
      };
    }
  }
  return null;
}

export interface StreakUpdateInput {
  lastPracticeDate: string | null;
  localDate: string;
  currentStreak: number;
  longestStreak: number;
  totalPracticeDays: number;
  streakFreezes: number;
  todayPracticeSeconds: number;
  streakMinMinutes: number;
}

export interface StreakUpdateResult {
  currentStreak: number;
  longestStreak: number;
  totalPracticeDays: number;
  lastPracticeDate: string | null;
  streakFreezes: number;
  streakIncremented: boolean;
  freezesConsumed: number;
  milestoneReached: StreakMilestone | null;
  qualifiedToday: boolean;
  todayMinutes: number;
}

/**
 * Pure mirror of SQL `public.refresh_streak(user_id, local_date)`.
 * Evaluates timezone-local daily qualification, consecutive days, automatic Streak Freeze
 * protection for missed gap days, and milestone triggers.
 */
export function evaluateStreakUpdate(input: StreakUpdateInput): StreakUpdateResult {
  const minMinutes = Math.max(1, Math.floor(input.streakMinMinutes || 5));
  const todaySeconds = Math.max(0, Math.floor(input.todayPracticeSeconds || 0));
  const todayMinutes = Math.round((todaySeconds / 60) * 100) / 100;

  if (todaySeconds < minMinutes * 60) {
    return {
      currentStreak: input.currentStreak,
      longestStreak: input.longestStreak,
      totalPracticeDays: input.totalPracticeDays,
      lastPracticeDate: input.lastPracticeDate,
      streakFreezes: input.streakFreezes,
      streakIncremented: false,
      freezesConsumed: 0,
      milestoneReached: null,
      qualifiedToday: false,
      todayMinutes,
    };
  }

  // Already counted for this local day (or an older backdated session)
  if (input.lastPracticeDate && input.lastPracticeDate >= input.localDate) {
    return {
      currentStreak: input.currentStreak,
      longestStreak: input.longestStreak,
      totalPracticeDays: input.totalPracticeDays,
      lastPracticeDate: input.lastPracticeDate,
      streakFreezes: input.streakFreezes,
      streakIncremented: false,
      freezesConsumed: 0,
      milestoneReached: null,
      qualifiedToday: true,
      todayMinutes,
    };
  }

  let newStreak: number;
  let freezesConsumed = 0;
  let newFreezes = Math.max(0, input.streakFreezes);

  if (!input.lastPracticeDate) {
    newStreak = 1;
  } else {
    const gap = diffCalendarDays(input.lastPracticeDate, input.localDate);
    if (gap === 1) {
      newStreak = Math.max(0, input.currentStreak) + 1;
    } else if (gap > 1 && input.currentStreak > 0 && newFreezes >= gap - 1) {
      freezesConsumed = gap - 1;
      newFreezes -= freezesConsumed;
      newStreak = input.currentStreak + 1;
    } else {
      newStreak = 1;
    }
  }

  const longestStreak = Math.max(input.longestStreak, newStreak);
  const totalPracticeDays = input.totalPracticeDays + 1;
  const milestoneReached = isStreakMilestone(newStreak) ? newStreak : null;

  return {
    currentStreak: newStreak,
    longestStreak,
    totalPracticeDays,
    lastPracticeDate: input.localDate,
    streakFreezes: newFreezes,
    streakIncremented: true,
    freezesConsumed,
    milestoneReached,
    qualifiedToday: true,
    todayMinutes,
  };
}

export type StreakVisualState =
  | "active"
  | "at_risk"
  | "freeze_protected"
  | "broken"
  | "new";

export interface StreakDisplayInfo {
  state: StreakVisualState;
  effectiveStreak: number;
  missedDays: number;
  canFreezeSave: boolean;
}

/**
 * Resolves live display state for `<StreakCard>` based on `lastPracticeDate` vs `localToday`.
 * Never shows a stale broken streak as active — distinguishes between on-fire, at-risk today,
 * freeze-protected gap, and ready-to-restart.
 */
export function getStreakDisplayInfo(input: {
  currentStreak: number;
  lastPracticeDate: string | null;
  localToday: string;
  streakFreezes: number;
}): StreakDisplayInfo {
  const streak = Math.max(0, input.currentStreak);
  const freezes = Math.max(0, input.streakFreezes);

  if (!input.lastPracticeDate || streak === 0) {
    return {
      state: "new",
      effectiveStreak: 0,
      missedDays: 0,
      canFreezeSave: false,
    };
  }

  const gap = diffCalendarDays(input.lastPracticeDate, input.localToday);

  if (gap <= 0) {
    return {
      state: "active",
      effectiveStreak: streak,
      missedDays: 0,
      canFreezeSave: false,
    };
  }

  if (gap === 1) {
    return {
      state: "at_risk",
      effectiveStreak: streak,
      missedDays: 0,
      canFreezeSave: freezes >= 1,
    };
  }

  const missedDays = gap - 1;
  if (freezes >= missedDays) {
    return {
      state: "freeze_protected",
      effectiveStreak: streak,
      missedDays,
      canFreezeSave: true,
    };
  }

  return {
    state: "broken",
    effectiveStreak: 0,
    missedDays,
    canFreezeSave: false,
  };
}
