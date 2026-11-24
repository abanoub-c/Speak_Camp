"use client";

import * as React from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateKeyShort, type CampDayCell, type CampDayState } from "@/lib/date/camp-days";
import { cn } from "@/lib/utils";

export interface CampProgressLineProps {
  cells: readonly CampDayCell[];
  startDate: string;
  endDate: string;
  className?: string;
}

const SEGMENT_META: Record<
  CampDayState,
  { label: string; segmentClass: string; swatchClass: string }
> = {
  done: {
    label: "Done",
    segmentClass: "bg-accent",
    swatchClass: "bg-accent",
  },
  partial: {
    label: "Partial",
    segmentClass: "bg-warning",
    swatchClass: "bg-warning",
  },
  missed: {
    label: "Missed",
    segmentClass: "bg-danger/45",
    swatchClass: "bg-danger/55",
  },
  today: {
    label: "Today",
    segmentClass: "bg-primary/40 ring-1 ring-primary",
    swatchClass: "bg-primary",
  },
  rest: {
    label: "Rest day",
    segmentClass: "border border-dashed border-border bg-bg-subtle",
    swatchClass: "border border-dashed border-border bg-bg-subtle",
  },
  future: {
    label: "Upcoming",
    segmentClass: "bg-ring-track",
    swatchClass: "bg-ring-track",
  },
};

/**
 * Horizontal camp timeline with per-day status segments and a "TODAY" marker pin
 * (`docs/02_DESIGN_SYSTEM.md §6.2` & `docs/mockups/app-preview.html`).
 */
export function CampProgressLine({
  cells,
  startDate,
  endDate,
  className,
}: CampProgressLineProps) {
  const hasRestDays = cells.some((c) => c.state === "rest");
  const todayIndex = cells.findIndex((c) => c.isToday);
  const needsScroll = cells.length > 45;

  const startLabel = formatDateKeyShort(startDate);
  const endLabel = formatDateKeyShort(endDate);

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className={cn("w-full", needsScroll && "overflow-x-auto pb-1")}>
        <div
          className="relative pt-7"
          style={needsScroll ? { minWidth: `${cells.length * 10}px` } : undefined}
        >
          {/* "TODAY" marker pin positioned over today's day segment */}
          {todayIndex >= 0 && cells.length > 0 && (
            <div
              className="pointer-events-none absolute top-0 flex flex-col items-center"
              style={{
                left: `${((todayIndex + 0.5) / cells.length) * 100}%`,
                transform: "translateX(-50%)",
              }}
              aria-hidden="true"
            >
              <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.06em] text-primary">
                Today
              </span>
              <span className="mt-0.5 h-5 w-[2px] rounded-full bg-primary" />
            </div>
          )}

          {/* Track of day segments */}
          <TooltipProvider delayDuration={100}>
            <div
              className="flex items-center gap-[3px] sm:gap-1"
              role="list"
              aria-label="Camp daily timeline"
            >
              {cells.map((cell) => {
                const meta = SEGMENT_META[cell.state];
                const title = cell.isPracticeDay
                  ? `Day ${cell.practiceDayNumber}`
                  : "Rest day";
                const dateText = formatDateKeyShort(cell.dateKey, true);

                return (
                  <Tooltip key={cell.dateKey}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        role="listitem"
                        aria-label={`${title}, ${dateText} — ${meta.label}${cell.isToday ? " (Today)" : ""}`}
                        className={cn(
                          "h-3.5 min-w-[4px] flex-1 rounded-[4px] transition-transform duration-150 hover:scale-y-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                          meta.segmentClass,
                          cell.isToday && cell.state !== "today" && "ring-2 ring-primary/80",
                        )}
                      />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-center">
                      <p className="font-semibold text-text">
                        {title} · {dateText}
                      </p>
                      <p className="text-[12px] text-text-muted">
                        {meta.label}
                        {cell.isToday ? " · Today" : ""}
                      </p>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </TooltipProvider>
        </div>
      </div>

      {/* Start and end date labels */}
      <div className="font-num flex items-center justify-between text-[12px] text-text-muted">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-[12px] text-text-muted">
        {(["done", "partial", "missed", "future"] as const).map((state) => (
          <span key={state} className="inline-flex items-center gap-1.5">
            <span
              className={cn("h-2.5 w-2.5 rounded-[3px]", SEGMENT_META[state].swatchClass)}
              aria-hidden="true"
            />
            {SEGMENT_META[state].label}
          </span>
        ))}
        {hasRestDays && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn("h-2.5 w-2.5 rounded-[3px]", SEGMENT_META.rest.swatchClass)}
              aria-hidden="true"
            />
            {SEGMENT_META.rest.label}
          </span>
        )}
      </div>
    </div>
  );
}
