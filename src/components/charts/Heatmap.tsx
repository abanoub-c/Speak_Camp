"use client";

import * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  buildHeatmapCalendar,
  type DailyPracticeTotal,
} from "@/features/progress/lib/heatmap";
import { cn } from "@/lib/utils";

export interface HeatmapProps {
  dailyTotals: Readonly<Record<string, DailyPracticeTotal>>;
  localToday: string;
  dailyGoalMinutes: number;
  numWeeks?: number;
  className?: string;
}

const WEEKDAY_LABELS: Array<{ row: number; label: string }> = [
  { row: 0, label: "Mon" },
  { row: 2, label: "Wed" },
  { row: 4, label: "Fri" },
];

const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4, React.CSSProperties> = {
  0: { backgroundColor: "var(--ring-track)", opacity: 0.65 },
  1: { backgroundColor: "color-mix(in srgb, var(--accent) 28%, var(--ring-track))" },
  2: { backgroundColor: "color-mix(in srgb, var(--accent) 52%, var(--ring-track))" },
  3: { backgroundColor: "color-mix(in srgb, var(--accent) 78%, var(--ring-track))" },
  4: { backgroundColor: "var(--accent)" },
};

function formatHoursAndMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) return `${safe} min`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/**
 * GitHub-style yearly practice calendar using SpeakCamp design tokens
 * (`docs/02_DESIGN_SYSTEM.md §6.2`).
 */
export function Heatmap({
  dailyTotals,
  localToday,
  dailyGoalMinutes,
  numWeeks = 52,
  className,
}: HeatmapProps) {
  const calendar = React.useMemo(
    () =>
      buildHeatmapCalendar({
        dailyTotals,
        localToday,
        dailyGoalMinutes,
        numWeeks,
      }),
    [dailyTotals, localToday, dailyGoalMinutes, numWeeks],
  );

  const monthByWeek = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const item of calendar.monthLabels) {
      map.set(item.weekIndex, item.label);
    }
    return map;
  }, [calendar.monthLabels]);

  return (
    <Card className={className}>
      <CardHeader className="flex-wrap gap-3">
        <div>
          <CardTitle overline>Practice activity</CardTitle>
          <CardDescription className="mt-1">
            <span className="font-num font-semibold text-text">{calendar.activeDays}</span> active{" "}
            {calendar.activeDays === 1 ? "day" : "days"} ·{" "}
            <span className="font-num font-semibold text-text">
              {formatHoursAndMinutes(calendar.totalMinutes)}
            </span>{" "}
            across{" "}
            <span className="font-num font-semibold text-text">{calendar.totalSessions}</span>{" "}
            {calendar.totalSessions === 1 ? "session" : "sessions"} in the last {numWeeks} weeks.
          </CardDescription>
        </div>

        <div
          className="flex items-center gap-1.5 text-[11px] text-text-faint"
          aria-label="Practice intensity legend"
        >
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="h-3 w-3 rounded-[3px]"
              style={LEVEL_STYLES[lvl]}
              aria-hidden="true"
            />
          ))}
          <span>More</span>
        </div>
      </CardHeader>

      <CardContent>
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex min-w-max gap-2">
            {/* Weekday axis labels */}
            <div className="flex flex-col pt-5 text-[10px] font-medium text-text-faint" aria-hidden="true">
              {Array.from({ length: 7 }).map((_, rowIdx) => {
                const found = WEEKDAY_LABELS.find((w) => w.row === rowIdx);
                return (
                  <span key={rowIdx} className="flex h-[15px] items-center leading-none">
                    {found ? found.label : ""}
                  </span>
                );
              })}
            </div>

            {/* Week columns */}
            <TooltipProvider delayDuration={80}>
              <div
                className="flex gap-[3px]"
                role="grid"
                aria-label="Yearly speaking practice heatmap"
              >
                {calendar.weeks.map((week, wIdx) => {
                  const monthLabel = monthByWeek.get(wIdx);
                  return (
                    <div key={wIdx} className="flex flex-col gap-[3px]" role="row">
                      <span className="h-4 text-[10px] font-medium leading-4 text-text-faint">
                        {monthLabel ?? ""}
                      </span>
                      {week.map((day) => {
                        if (day.isFuture) {
                          return (
                            <span
                              key={day.dateKey}
                              className="h-3 w-3 rounded-[3px] bg-transparent"
                              aria-hidden="true"
                            />
                          );
                        }

                        const summary =
                          day.minutes > 0 || day.sessions > 0
                            ? `${day.minutes} min · ${day.sessions} ${day.sessions === 1 ? "session" : "sessions"}`
                            : "No practice";

                        return (
                          <Tooltip key={day.dateKey}>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                role="gridcell"
                                aria-label={`${day.formattedDate}: ${summary}`}
                                style={LEVEL_STYLES[day.level]}
                                className={cn(
                                  "h-3 w-3 rounded-[3px] transition-transform duration-150 hover:scale-125 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus",
                                  day.isToday && "ring-1 ring-primary ring-offset-1 ring-offset-surface",
                                )}
                              />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="text-center">
                              <p className="font-semibold text-text">{day.formattedDate}</p>
                              <p className="font-num text-[12px] text-text-muted">{summary}</p>
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </TooltipProvider>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
