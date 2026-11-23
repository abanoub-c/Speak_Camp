"use client";

import * as React from "react";
import { Check, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateKeyShort, type CampDayCell, type CampDayState } from "@/lib/date/camp-days";
import { cn } from "@/lib/utils";

export interface DayGridProps {
  cells: readonly CampDayCell[];
  className?: string;
}

const STATE_META: Record<
  CampDayState,
  { label: string; cellClass: string; swatchClass: string }
> = {
  done: {
    label: "Completed",
    cellClass: "bg-accent text-primary-fg border-accent",
    swatchClass: "bg-accent",
  },
  partial: {
    label: "Partial",
    cellClass: "bg-warning-soft text-warning border-warning/50",
    swatchClass: "bg-warning",
  },
  missed: {
    label: "Missed",
    cellClass: "bg-danger-soft text-danger border-danger/35",
    swatchClass: "bg-danger/60",
  },
  today: {
    label: "Today",
    cellClass: "bg-primary-soft text-primary border-2 border-primary font-bold",
    swatchClass: "bg-primary",
  },
  rest: {
    label: "Rest day",
    cellClass: "bg-bg-subtle text-text-faint border-border/60 border-dashed",
    swatchClass: "bg-bg-subtle border border-dashed border-border",
  },
  future: {
    label: "Upcoming",
    cellClass: "bg-ring-track/60 text-text-muted border-border/70",
    swatchClass: "bg-ring-track",
  },
};

export function DayGrid({ cells, className }: DayGridProps) {
  const hasRestDays = cells.some((c) => c.state === "rest");

  return (
    <div className={cn("space-y-4", className)}>
      <TooltipProvider delayDuration={120}>
        <div
          className="grid grid-cols-7 gap-2 sm:grid-cols-10 md:grid-cols-12 lg:grid-cols-15"
          role="list"
          aria-label="Camp day-by-day schedule"
        >
          {cells.map((cell) => {
            const meta = STATE_META[cell.state];
            const title = cell.isPracticeDay
              ? `Day ${cell.practiceDayNumber}`
              : "Rest day";
            const dateLabel = formatDateKeyShort(cell.dateKey, true);

            return (
              <Tooltip key={cell.dateKey}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    role="listitem"
                    aria-label={`${title}, ${dateLabel} — ${meta.label}`}
                    className={cn(
                      "font-num relative flex h-10 w-full flex-col items-center justify-center rounded-[var(--radius-sm)] border text-[12px] font-semibold transition-transform duration-150 hover:scale-[1.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                      meta.cellClass,
                    )}
                  >
                    {cell.state === "done" ? (
                      <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                    ) : cell.state === "rest" ? (
                      <Minus className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                    ) : (
                      <span>{cell.practiceDayNumber ?? cell.calendarIndex}</span>
                    )}
                    {cell.isToday && (
                      <span
                        className="absolute -bottom-1 h-1.5 w-1.5 rounded-full bg-primary"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-center">
                  <p className="font-semibold text-text">
                    {title} · {dateLabel}
                  </p>
                  <p className="text-[12px] text-text-muted">{meta.label}</p>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </TooltipProvider>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-text-muted">
        {(["done", "partial", "missed", "today", "future"] as const).map((state) => (
          <span key={state} className="inline-flex items-center gap-1.5">
            <span
              className={cn("h-2.5 w-2.5 rounded-[3px]", STATE_META[state].swatchClass)}
              aria-hidden="true"
            />
            {STATE_META[state].label}
          </span>
        ))}
        {hasRestDays && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn("h-2.5 w-2.5 rounded-[3px]", STATE_META.rest.swatchClass)}
              aria-hidden="true"
            />
            {STATE_META.rest.label}
          </span>
        )}
      </div>
    </div>
  );
}
