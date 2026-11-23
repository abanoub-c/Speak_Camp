import * as React from "react";
import Link from "next/link";
import { ArrowRight, Coins, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  getLevelProgressPercent,
  getLevelTitle,
  pointsForNextLevel,
  totalPointsToReachLevel,
} from "@/types/domain";

export interface LevelProgressStripProps {
  level: number;
  lifetimePoints: number;
  pointsBalance: number;
}

export function LevelProgressStrip({
  level,
  lifetimePoints,
  pointsBalance,
}: LevelProgressStripProps) {
  const title = getLevelTitle(level);
  const progressPct = getLevelProgressPercent(lifetimePoints, level);
  const basePoints = totalPointsToReachLevel(level);
  const spanPoints = pointsForNextLevel(level);
  const earnedInLevel = Math.max(0, lifetimePoints - basePoints);
  const remainingToNext = Math.max(0, spanPoints - earnedInLevel);

  return (
    <Card
      padding="compact"
      aria-label="Level and points progress"
      className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
            <span className="font-semibold text-text">
              Level <span className="font-num">{level}</span> · {title}
            </span>
            <span className="font-num text-[12px] text-text-muted">
              {remainingToNext} pts to Level {level + 1}
            </span>
          </div>

          <div
            className="h-2 w-full overflow-hidden rounded-full bg-ring-track"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Level ${level} progress: ${progressPct}%`}
          >
            <div
              className="h-full rounded-full bg-accent transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-4 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
        <div className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-text">
          <Coins className="h-4 w-4 text-warning" aria-hidden="true" />
          <span className="font-num">{pointsBalance}</span>
          <span className="text-[12px] font-medium text-text-muted">pts</span>
        </div>

        <Link
          href="/shop"
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
        >
          Shop
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}
