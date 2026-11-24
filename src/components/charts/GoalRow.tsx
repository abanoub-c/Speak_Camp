import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { formatGoalTarget } from "@/features/camps/constants";
import {
  evaluateGoalProgress,
  type GoalProgressStatus,
} from "@/features/progress/lib/goals";
import { formatMetricValue } from "@/features/progress/lib/series";
import { cn } from "@/lib/utils";
import type { GoalDirection } from "@/types/domain";

export interface GoalRowProps {
  label: string;
  unit: string;
  /** CSS color expression (e.g. `var(--m-wpm)`). */
  color: string;
  direction: GoalDirection;
  target: number | null;
  currentValue: number | null;
  achievedAt?: string | null;
  deltaPct?: number | null;
  className?: string;
}

const STATUS_BADGE_VARIANT: Record<GoalProgressStatus, BadgeProps["variant"]> = {
  achieved: "green",
  on_track: "info",
  behind: "ember",
  no_data: "default",
  tracking_only: "default",
};

/**
 * Reusable metric goal progress row (`docs/02_DESIGN_SYSTEM.md §6.2`):
 * metric dot, name, token-colored progress bar, current → target, and status chip.
 */
export function GoalRow({
  label,
  unit,
  color,
  direction,
  target,
  currentValue,
  achievedAt = null,
  deltaPct = null,
  className,
}: GoalRowProps) {
  const result = evaluateGoalProgress({
    currentValue,
    target,
    direction,
    achievedAt,
    deltaPct,
  });

  const formattedCurrent =
    currentValue !== null ? formatMetricValue(currentValue, unit) : "—";
  const formattedTarget = formatGoalTarget(direction, target, unit);

  return (
    <div
      className={cn(
        "grid grid-cols-1 items-center gap-3 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(160px,210px)_1fr_auto_auto] sm:gap-4",
        className,
      )}
    >
      {/* Metric dot + label */}
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <span className="truncate text-[14px] font-semibold text-text">{label}</span>
      </div>

      {/* Progress bar */}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-ring-track"
        role="progressbar"
        aria-valuenow={result.progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${label} goal progress: ${result.progressPercent}%`}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${result.progressPercent}%`,
            backgroundColor: color,
          }}
        />
      </div>

      {/* Current → Target */}
      <div className="font-num flex items-baseline justify-between gap-2 text-[13px] text-text-muted sm:justify-end sm:min-w-[148px]">
        <span>
          <strong className="font-semibold text-text">{formattedCurrent}</strong>
          <span className="mx-1.5 text-text-faint" aria-hidden="true">
            →
          </span>
          <span>{formattedTarget}</span>
        </span>
      </div>

      {/* Status chip */}
      <div className="flex sm:justify-end sm:min-w-[104px]">
        <Badge variant={STATUS_BADGE_VARIANT[result.status]}>
          {result.isAchieved && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
          {result.label}
        </Badge>
      </div>
    </div>
  );
}
