import type { GoalDirection } from "@/types/domain";

export type GoalProgressStatus =
  | "achieved"
  | "on_track"
  | "behind"
  | "no_data"
  | "tracking_only";

export interface EvaluateGoalInput {
  currentValue: number | null;
  target: number | null;
  direction: GoalDirection;
  achievedAt?: string | null;
  /** Optional signed percentage trend over the period. */
  deltaPct?: number | null;
}

export interface GoalProgressResult {
  status: GoalProgressStatus;
  /** 0..100 fill percentage for the goal progress bar. */
  progressPercent: number;
  isAchieved: boolean;
  label: string;
}

const STATUS_LABELS: Record<GoalProgressStatus, string> = {
  achieved: "Achieved",
  on_track: "On track",
  behind: "Behind",
  no_data: "No data yet",
  tracking_only: "Tracking",
};

/**
 * Evaluates a camp metric goal's progress percentage and status chip
 * (`Achieved` / `On track` / `Behind` / `No data yet` / `Tracking`).
 */
export function evaluateGoalProgress(input: EvaluateGoalInput): GoalProgressResult {
  const { currentValue, target, direction, achievedAt = null, deltaPct = null } = input;

  if (target === null) {
    return {
      status: "tracking_only",
      progressPercent: currentValue !== null ? 100 : 0,
      isAchieved: false,
      label: STATUS_LABELS.tracking_only,
    };
  }

  if (currentValue === null || !Number.isFinite(currentValue)) {
    const alreadyAchieved = Boolean(achievedAt);
    return {
      status: alreadyAchieved ? "achieved" : "no_data",
      progressPercent: alreadyAchieved ? 100 : 0,
      isAchieved: alreadyAchieved,
      label: alreadyAchieved ? STATUS_LABELS.achieved : STATUS_LABELS.no_data,
    };
  }

  const meetsTarget = direction === "gte" ? currentValue >= target : currentValue <= target;
  if (meetsTarget || Boolean(achievedAt)) {
    return {
      status: "achieved",
      progressPercent: 100,
      isAchieved: true,
      label: STATUS_LABELS.achieved,
    };
  }

  let progressPercent = 0;
  if (direction === "gte") {
    if (target <= 0) {
      progressPercent = 99;
    } else {
      progressPercent = Math.max(0, Math.min(99, Math.round((currentValue / target) * 100)));
    }
  } else {
    // Lower-is-better (`lte`): currentValue > target here.
    if (target <= 0) {
      progressPercent = Math.max(
        0,
        Math.min(99, Math.round((1 / (1 + Math.max(0, currentValue))) * 100)),
      );
    } else {
      progressPercent = Math.max(0, Math.min(99, Math.round((target / currentValue) * 100)));
    }
  }

  const trendingRightWay =
    deltaPct !== null && (direction === "gte" ? deltaPct > 0 : deltaPct < 0);

  const status: GoalProgressStatus =
    progressPercent >= 80 || (progressPercent >= 60 && trendingRightWay)
      ? "on_track"
      : "behind";

  return {
    status,
    progressPercent,
    isAchieved: false,
    label: STATUS_LABELS[status],
  };
}
