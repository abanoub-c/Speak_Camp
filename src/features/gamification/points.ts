import { getMetricDefinition } from "@/features/camps/constants";
import type { CampGoal, PointsLedgerReason } from "@/types/domain";
import { getStreakMilestoneBonus } from "./streak";

/**
 * Official SpeakCamp points table (`docs/01_PRD.md §3.12`).
 */
export const POINTS_RULES = {
  SESSION_COMPLETE: 10,
  PER_PRACTICE_MINUTE: 1,
  DAILY_MINUTE_POINTS_CAP: 60,
  CAMP_TASKS_ALL_DONE: 25,
  GOAL_HIT: 15,
  PERSONAL_BEST: 20,
  CAMP_COMPLETE: 200,
  MISTAKE_MASTERED: 30,
  LESSON_COMPLETE: 10,
  LESSON_LEARNED: 30,
  LEVEL_TEST_FULL: 50,
  LEVEL_TEST_QUICK: 20,
} as const;

export const POINTS_REASON_LABELS: Record<PointsLedgerReason, string> = {
  session_complete: "Completed session",
  practice_minutes: "Practice minutes",
  camp_tasks_done: "All today's camp tasks done",
  goal_hit: "Metric goal achieved",
  personal_best: "New personal best",
  streak_milestone: "Streak milestone bonus",
  camp_complete: "Camp completed",
  mistake_mastered: "Mistake mastered",
  level_test_complete: "Completed speaking level test",
  lesson_complete: "Completed daily lesson",
  lesson_learned: "Lesson learned in free speech",
  purchase: "Shop purchase",
  double_points_bonus: "Double Points bonus",
  adjustment: "Points adjustment",
};

/**
 * Core speaking metrics eligible for automatic Personal Best (+20 pts) rewards.
 */
export const PERSONAL_BEST_METRIC_KEYS = [
  "wpm",
  "long_pauses_per_min",
  "fillers_per_min",
  "comfort",
  "grammar_score",
  "pron_score",
  "structure_score",
  "rt_wpm_gain",
  "shadow_accuracy",
] as const;

/**
 * Calculates how many practice-minute points to award for a session while enforcing
 * the 60 points/day cap (`docs/01_PRD.md §3.12`).
 */
export function calculatePracticeMinutePoints(
  sessionDurationSeconds: number,
  minutesAlreadyAwardedToday: number,
  dailyCap: number = POINTS_RULES.DAILY_MINUTE_POINTS_CAP,
): number {
  const safeCap = Math.max(0, Math.floor(dailyCap));
  const used = Math.max(0, Math.floor(minutesAlreadyAwardedToday));
  const remaining = Math.max(0, safeCap - used);
  if (remaining === 0) return 0;

  const sessionMinutes = Math.floor(Math.max(0, sessionDurationSeconds) / 60);
  return Math.min(sessionMinutes * POINTS_RULES.PER_PRACTICE_MINUTE, remaining);
}

export interface MetricObservationForPb {
  metricKey: string;
  value: number;
}

export interface PersonalBestHit {
  metricKey: string;
  label: string;
  newValue: number;
  previousBest: number;
}

/**
 * Detects metrics where the current session strictly beats the user's prior personal best,
 * respecting each metric's direction (`higher` vs `lower` is better).
 * Requires at least one prior baseline value so a user's very first session doesn't spam PBs.
 */
export function detectNewPersonalBests(
  sessionMetrics: readonly MetricObservationForPb[],
  priorBestByMetric: Readonly<Record<string, number>>,
): PersonalBestHit[] {
  const allowed = new Set<string>(PERSONAL_BEST_METRIC_KEYS);
  const bestInSession = new Map<string, number>();

  for (const item of sessionMetrics) {
    if (!allowed.has(item.metricKey) || !Number.isFinite(item.value)) continue;
    const meta = getMetricDefinition(item.metricKey);
    if (!meta) continue;

    const current = bestInSession.get(item.metricKey);
    if (current === undefined) {
      bestInSession.set(item.metricKey, item.value);
    } else if (meta.direction === "gte" ? item.value > current : item.value < current) {
      bestInSession.set(item.metricKey, item.value);
    }
  }

  const hits: PersonalBestHit[] = [];

  for (const [metricKey, newValue] of bestInSession.entries()) {
    const prior = priorBestByMetric[metricKey];
    if (prior === undefined || !Number.isFinite(prior)) continue;

    const meta = getMetricDefinition(metricKey);
    if (!meta) continue;

    // Require a meaningful margin (> 0.01) to avoid floating-point noise
    const improved =
      meta.direction === "gte" ? newValue > prior + 0.01 : newValue < prior - 0.01;

    if (improved) {
      hits.push({
        metricKey,
        label: meta.label,
        newValue: Math.round(newValue * 100) / 100,
        previousBest: Math.round(prior * 100) / 100,
      });
    }
  }

  return hits;
}

export interface NewlyAchievedGoal {
  goalId: string;
  campId: string;
  metricKey: string;
  label: string;
  target: number;
  achievedValue: number;
}

/**
 * Checks unachieved camp goals against the latest metric values from a session.
 */
export function detectNewlyAchievedGoals(
  goals: readonly CampGoal[],
  sessionMetricValues: Readonly<Record<string, number>>,
): NewlyAchievedGoal[] {
  const achieved: NewlyAchievedGoal[] = [];

  for (const goal of goals) {
    if (goal.achieved_at !== null || goal.target === null) continue;
    const val = sessionMetricValues[goal.metric_key];
    if (val === undefined || !Number.isFinite(val)) continue;

    const met = goal.direction === "gte" ? val >= goal.target : val <= goal.target;
    if (met) {
      const meta = getMetricDefinition(goal.metric_key);
      achieved.push({
        goalId: goal.id,
        campId: goal.camp_id,
        metricKey: goal.metric_key,
        label: meta?.label ?? goal.metric_key,
        target: goal.target,
        achievedValue: Math.round(val * 100) / 100,
      });
    }
  }

  return achieved;
}

export { getStreakMilestoneBonus };
