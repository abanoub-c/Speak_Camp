"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Headphones, Repeat, Target } from "lucide-react";
import { ProgressRing } from "@/components/charts/ProgressRing";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  formatDateRangeLabel,
  formatWeekdaysSummary,
  getCampDayProgress,
} from "@/lib/date/camp-days";
import type { CampWithDetails } from "@/types/domain";
import { CAMP_COLOR_MAP } from "../constants";

export interface CampCardProps {
  camp: CampWithDetails;
  localToday: string;
}

export function CampCard({ camp, localToday }: CampCardProps) {
  const colorMeta = CAMP_COLOR_MAP[camp.color];
  const progress = getCampDayProgress(camp, localToday);
  const targetGoalsCount = camp.goals.filter((g) => g.target !== null).length;

  return (
    <Link
      href={`/camps/${camp.id}`}
      className="group block rounded-[var(--radius-lg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <Card className="relative h-full overflow-hidden p-0 transition-all duration-150 group-hover:border-primary/60 group-hover:-translate-y-0.5">
        <div
          className="h-1.5 w-full"
          style={{ backgroundColor: colorMeta.cssVar }}
          aria-hidden="true"
        />
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex items-center justify-between gap-4 sm:block">
            <ProgressRing
              value={progress.completionPercent}
              size={104}
              color={colorMeta.cssVar}
              sublabel={progress.ringSublabel}
              ariaLabel={`${camp.name} completion ${progress.completionPercent}% — ${progress.dayLabel}`}
            />
            <div className="sm:hidden">
              <StatusBadge status={camp.effective_status} />
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="text-[22px] leading-none" aria-hidden="true">
                  {camp.emoji}
                </span>
                <h3 className="truncate text-[18px] font-bold text-text group-hover:text-primary transition-colors">
                  {camp.name}
                </h3>
              </div>
              <div className="hidden shrink-0 sm:block">
                <StatusBadge status={camp.effective_status} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {formatDateRangeLabel(camp.start_date, camp.end_date)}
              </span>
              <span>·</span>
              <span className="font-num font-medium text-text">{progress.dayLabel}</span>
              {camp.effective_status === "active" && progress.practiceDaysRemaining > 0 && (
                <>
                  <span>·</span>
                  <span className="font-num">{progress.practiceDaysRemaining} days left</span>
                </>
              )}
            </div>

            {camp.description && (
              <p className="line-clamp-1 text-[13px] text-text-muted">{camp.description}</p>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {camp.exercises.map((ex) =>
                ex.exercise_type === "shadowing" ? (
                  <Badge key={ex.id} className="font-num">
                    <Headphones className="h-3 w-3 text-m-shadow" aria-hidden="true" />
                    Shadowing · {ex.settings.dailyMinutes}m
                  </Badge>
                ) : (
                  <Badge key={ex.id} className="font-num">
                    <Repeat className="h-3 w-3 text-m-wpm" aria-hidden="true" />
                    Repeat Talk · {ex.settings.pattern.join("/")}
                  </Badge>
                ),
              )}

              {camp.goals.length > 0 && (
                <Badge className="font-num">
                  <Target className="h-3 w-3 text-accent" aria-hidden="true" />
                  {targetGoalsCount > 0
                    ? `${targetGoalsCount} goal${targetGoalsCount === 1 ? "" : "s"}`
                    : `${camp.goals.length} metric${camp.goals.length === 1 ? "" : "s"}`}
                </Badge>
              )}

              {camp.practice_weekdays.length < 7 && (
                <Badge>{formatWeekdaysSummary(camp.practice_weekdays)}</Badge>
              )}
            </div>

            <div className="flex items-center justify-end pt-1 text-[13px] font-semibold text-primary">
              <span className="inline-flex items-center gap-1">
                Open camp
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
