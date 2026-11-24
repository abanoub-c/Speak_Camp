import * as React from "react";
import Link from "next/link";
import { ArrowRight, Plus, Target } from "lucide-react";
import { ProgressRing } from "@/components/charts/ProgressRing";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  CAMP_COLOR_MAP,
  formatGoalTarget,
  getMetricDefinition,
} from "@/features/camps/constants";
import { formatDateKeyShort, getCampDayProgress } from "@/lib/date/camp-days";
import type { CampWithDetails } from "@/types/domain";
import type { CurrentCampSelection } from "../lib/tasks";

export interface CurrentCampCardProps {
  selection: CurrentCampSelection;
  localToday: string;
  todayDoneCount: number;
  todayTotalCount: number;
  completedDateKeys?: readonly string[];
}

export function CurrentCampCard({
  selection,
  localToday,
  todayDoneCount,
  todayTotalCount,
  completedDateKeys = [],
}: CurrentCampCardProps) {
  const featuredCamp: CampWithDetails | null =
    selection.activeCamp ?? selection.upcomingCamp ?? selection.pausedCamp;

  if (!featuredCamp) {
    return (
      <Card className="flex flex-col items-center gap-5 p-6 text-center sm:flex-row sm:text-left">
        <div
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[var(--radius-lg)] border border-border bg-bg-subtle"
          aria-hidden="true"
        >
          <svg width="56" height="44" viewBox="0 0 120 88" fill="none">
            <circle cx="94" cy="20" r="8" stroke="var(--warning)" strokeWidth="2.5" opacity="0.75" />
            <path
              d="M14 72L60 22L106 72H14Z"
              fill="var(--primary-soft)"
              stroke="var(--primary)"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M46 72L60 47L74 72H46Z"
              fill="var(--surface)"
              stroke="var(--accent)"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Current camp
          </p>
          <h2 className="text-[20px] font-bold text-text">No active camp yet</h2>
          <p className="text-[14px] text-text-muted">
            Create a focused 14-day or 30-day speaking camp to get a daily checklist and track your
            fluency goals — or jump right into free practice below.
          </p>
        </div>

        <Button asChild size="lg" className="shrink-0">
          <Link href="/camps/new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create your first camp
          </Link>
        </Button>
      </Card>
    );
  }

  const colorMeta = CAMP_COLOR_MAP[featuredCamp.color];
  const progress = getCampDayProgress(featuredCamp, localToday, completedDateKeys);
  const exerciseNames = featuredCamp.exercises
    .map((e) => (e.exercise_type === "shadowing" ? "Shadowing" : "Repeat Talk"))
    .join(" · ");

  const firstTargetGoal = featuredCamp.goals.find((g) => g.target !== null);
  const goalDef = firstTargetGoal ? getMetricDefinition(firstTargetGoal.metric_key) : undefined;
  const goalText =
    firstTargetGoal && goalDef
      ? `${goalDef.shortLabel} ${formatGoalTarget(
          firstTargetGoal.direction,
          firstTargetGoal.target,
          goalDef.unit,
        )} by ${formatDateKeyShort(featuredCamp.end_date)}`
      : null;

  const overlineLabel =
    featuredCamp.effective_status === "active"
      ? "Current camp"
      : featuredCamp.effective_status === "scheduled"
        ? "Upcoming camp"
        : "Paused camp";

  return (
    <Card className="flex flex-col gap-6 p-6 md:flex-row md:items-center">
      <div className="flex justify-center md:justify-start">
        <ProgressRing
          value={progress.completionPercent}
          size={136}
          color={colorMeta.cssVar}
          sublabel={progress.ringSublabel}
          ariaLabel={`${featuredCamp.name} progress ${progress.completionPercent}% — ${progress.dayLabel}`}
        />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
          {overlineLabel}
        </p>

        <h2 className="flex items-center gap-2 text-[22px] font-bold leading-tight text-text">
          <span aria-hidden="true">{featuredCamp.emoji}</span>
          <span className="truncate">{featuredCamp.name}</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <StatusBadge status={featuredCamp.effective_status} />
          <Badge className="font-num">{progress.dayLabel}</Badge>
          {featuredCamp.effective_status === "active" && progress.practiceDaysRemaining > 0 && (
            <Badge className="font-num">{progress.practiceDaysRemaining} days left</Badge>
          )}
          {exerciseNames && <Badge>{exerciseNames}</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[14px] text-text-muted">
          {featuredCamp.effective_status === "active" && todayTotalCount > 0 && (
            <span>
              Today:{" "}
              <strong className="font-num font-semibold text-text">
                {todayDoneCount} of {todayTotalCount}
              </strong>{" "}
              tasks done
            </span>
          )}
          {featuredCamp.effective_status === "active" &&
            todayTotalCount === 0 &&
            progress.isRestDayToday && <span>Scheduled rest day today</span>}
          {goalText && (
            <span className="inline-flex items-center gap-1.5">
              {featuredCamp.effective_status === "active" && <span aria-hidden="true">·</span>}
              <Target className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>Goal: {goalText}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 md:self-center">
        <Button asChild variant="secondary">
          <Link href={`/camps/${featuredCamp.id}`}>
            Open camp
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </Card>
  );
}
