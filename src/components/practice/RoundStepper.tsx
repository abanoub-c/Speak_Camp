"use client";

import * as React from "react";
import { ArrowRight, Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Formats a duration in minutes (including decimals like 1.5) as `M:SS` (e.g. `4:00`, `1:30`).
 */
export function formatPatternMinutes(minutes: number): string {
  const totalSec = Math.max(1, Math.round(minutes * 60));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export interface RoundStepperProps {
  /** Pattern of round durations in minutes, e.g. `[4, 3, 2]` or `[2, 1.5, 1]`. */
  pattern: readonly number[];
  /** Zero-based index of the currently active round. */
  currentRoundIndex: number;
  /** Zero-based indices of completed rounds. */
  completedRounds?: readonly number[];
  /** Optional per-round WPM badges once background analysis completes. */
  roundWpms?: Readonly<Record<number, number | null | undefined>>;
  /** Optional click handler (e.g., on results page to switch rounds). */
  onSelectRound?: (roundIndex: number) => void;
  className?: string;
}

export function RoundStepper({
  pattern,
  currentRoundIndex,
  completedRounds = [],
  roundWpms,
  onSelectRound,
  className,
}: RoundStepperProps) {
  const completedSet = React.useMemo(() => new Set(completedRounds), [completedRounds]);

  return (
    <nav aria-label="Speaking rounds" className={cn("flex flex-wrap items-center justify-center gap-1.5 sm:gap-2", className)}>
      {pattern.map((minutes, idx) => {
        const isCompleted = completedSet.has(idx);
        const isCurrent = idx === currentRoundIndex;
        const wpm = roundWpms?.[idx];
        const label = formatPatternMinutes(minutes);
        const interactive = Boolean(onSelectRound);

        const content = (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
              R{idx + 1}
            </span>
            <span className="font-mono text-[13px] font-bold tabular-nums">{label}</span>
            {isCompleted && (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {typeof wpm === "number" && wpm > 0 && (
                  <span className="font-num text-[11px] font-semibold">{Math.round(wpm)}</span>
                )}
              </span>
            )}
          </>
        );

        const pillClass = cn(
          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-all",
          isCurrent
            ? "border-primary bg-primary-soft text-primary shadow-sm"
            : isCompleted
              ? "border-accent/40 bg-accent-soft text-accent"
              : "border-border bg-surface text-text-muted",
          interactive && "cursor-pointer hover:border-primary/70",
        );

        return (
          <React.Fragment key={`${idx}-${minutes}`}>
            {interactive ? (
              <button
                type="button"
                onClick={() => onSelectRound?.(idx)}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Round ${idx + 1}, ${label}${isCompleted ? ", completed" : isCurrent ? ", current" : ""}`}
                className={pillClass}
              >
                {content}
              </button>
            ) : (
              <div
                aria-current={isCurrent ? "step" : undefined}
                className={pillClass}
              >
                {content}
              </div>
            )}

            {idx < pattern.length - 1 && (
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 text-text-faint"
                aria-hidden="true"
              />
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
