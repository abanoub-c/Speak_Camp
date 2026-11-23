"use client";

import * as React from "react";
import { Flame } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { WeekPracticeDay } from "../lib/tasks";

export interface StreakCardProps {
  currentStreak: number;
  longestStreak: number;
  totalPracticeDays: number;
  lastPracticeDate: string | null;
  localToday: string;
  streakMinMinutes: number;
  weekDays: readonly WeekPracticeDay[];
  className?: string;
}

function useCountUp(target: number, durationMs = 550): number {
  const [value, setValue] = React.useState(target);

  React.useEffect(() => {
    if (target <= 0) {
      setValue(0);
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setValue(target);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    function tick(now: number) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [target, durationMs]);

  return value;
}

export function StreakCard({
  currentStreak,
  longestStreak,
  totalPracticeDays,
  lastPracticeDate,
  localToday,
  streakMinMinutes,
  weekDays,
  className,
}: StreakCardProps) {
  const practicedToday = lastPracticeDate === localToday;
  const isAtRisk = currentStreak > 0 && !practicedToday;
  const isActiveFire = currentStreak > 0 && practicedToday;

  const animatedStreak = useCountUp(currentStreak);
  const animatedTotalDays = useCountUp(totalPracticeDays);

  let statusLabel: string;
  let statusVariant: "ember" | "warning" | "default";
  if (isActiveFire) {
    statusLabel = "On fire";
    statusVariant = "ember";
  } else if (isAtRisk) {
    statusLabel = "Practice today";
    statusVariant = "warning";
  } else {
    statusLabel = "Ready to start";
    statusVariant = "default";
  }

  let coachSubtext: string;
  if (isActiveFire) {
    coachSubtext = "You showed up today — your campfire stays bright.";
  } else if (isAtRisk) {
    coachSubtext = `Practice today before midnight to make it ${currentStreak + 1}.`;
  } else if (totalPracticeDays > 0) {
    coachSubtext = "Welcome back — let's restart the fire today.";
  } else {
    coachSubtext = `Speak for ${streakMinMinutes} minutes today to start Day 1.`;
  }

  return (
    <Card
      variant="hero"
      aria-label="Speaking streak"
      className={cn("flex h-full flex-col justify-between p-6", className)}
    >
      <div>
        {/* Card overline + status chip */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Your streak
          </h2>
          <Badge variant={statusVariant}>
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            {statusLabel}
          </Badge>
        </div>

        {/* Dominant Hero Streak Number */}
        <div className="mt-4 flex items-end gap-3.5">
          <div
            className={cn(
              "flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-md)] sm:h-16 sm:w-16",
              isActiveFire
                ? "bg-primary-soft text-primary"
                : isAtRisk
                  ? "bg-warning-soft text-warning"
                  : "bg-surface-2 text-text-faint",
            )}
            aria-hidden="true"
          >
            <Flame
              className={cn(
                "h-9 w-9 sm:h-11 sm:w-11",
                isActiveFire && "animate-campfire fill-current",
              )}
              strokeWidth={1.75}
            />
          </div>

          <div
            className={cn(
              "font-num text-[76px] font-bold leading-[0.88] tracking-[-0.03em] sm:text-[96px]",
              currentStreak > 0 ? "text-primary" : "text-text",
            )}
          >
            {animatedStreak}
          </div>
        </div>

        <p className="mt-2.5 text-[18px] font-semibold leading-snug text-text">
          {currentStreak === 1 ? "day streak" : "day streak"}
        </p>
        <p className="mt-0.5 text-[13px] text-text-muted">{coachSubtext}</p>

        {/* 7-day week bar */}
        <div
          className="mt-5 grid grid-cols-7 gap-1.5"
          aria-label="This week's speaking days"
          role="list"
        >
          {weekDays.map((day) => (
            <div
              key={day.dateKey}
              role="listitem"
              aria-label={`${day.dateKey}${day.practiced ? " practiced" : day.isToday ? " today" : ""}`}
              className="flex flex-col items-center gap-1"
            >
              <span
                className={cn(
                  "block h-2 w-full rounded-[4px] transition-colors",
                  day.practiced
                    ? "bg-primary"
                    : day.isToday
                      ? "border border-primary/70 bg-primary-soft"
                      : "bg-ring-track",
                )}
              />
              <span
                className={cn(
                  "text-[11px] font-medium",
                  day.isToday ? "font-bold text-primary" : "text-text-faint",
                )}
              >
                {day.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Total practice days + longest streak inside the SAME card */}
      <div className="mt-5 border-t border-border pt-4">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
          <div>
            <div className="font-num text-[32px] font-bold leading-none text-text sm:text-[36px]">
              {animatedTotalDays}
            </div>
            <div className="mt-1 text-[13px] font-medium text-text-muted">
              total practice days
            </div>
          </div>

          <div>
            <div className="font-num text-[26px] font-bold leading-none text-text-muted sm:text-[30px]">
              {longestStreak}
            </div>
            <div className="mt-1 text-[13px] font-medium text-text-muted">
              longest streak
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
