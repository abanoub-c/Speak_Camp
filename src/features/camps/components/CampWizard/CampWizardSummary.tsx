"use client";

import * as React from "react";
import { Calendar, Clock, Headphones, Repeat, Target } from "lucide-react";
import { Badge, LevelBadge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  formatDateRangeLabel,
  formatWeekdaysSummary,
  getInitialCampStatus,
} from "@/lib/date/camp-days";
import {
  CAMP_COLOR_MAP,
  formatGoalTarget,
  METRIC_DEFINITION_MAP,
  type TrackableMetricKey,
} from "../../constants";
import type { CampWizardDraft } from "./types";

export interface CampWizardSummaryProps {
  draft: CampWizardDraft;
  localToday: string;
}

export function CampWizardSummary({ draft, localToday }: CampWizardSummaryProps) {
  const colorMeta = CAMP_COLOR_MAP[draft.color];
  const previewStatus = getInitialCampStatus(draft.startDate, draft.endDate, localToday);
  const enabledGoals = Object.values(draft.goals).filter((g) => g.enabled);
  const targetGoalsCount = enabledGoals.filter((g) => g.target.trim() !== "").length;
  const repeatTalkMinutes = draft.repeatTalk.pattern.reduce((sum, n) => sum + n, 0);

  return (
    <Card className="overflow-hidden p-0">
      <div
        className="h-2 w-full"
        style={{ backgroundColor: colorMeta.cssVar }}
        aria-hidden="true"
      />
      <div className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[22px]"
              style={{
                backgroundColor: `color-mix(in srgb, ${colorMeta.cssVar} 16%, transparent)`,
              }}
              aria-hidden="true"
            >
              {draft.emoji}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
                Live summary
              </p>
              <h3 className="truncate text-[17px] font-bold text-text">
                {draft.name.trim() || "Untitled Camp"}
              </h3>
            </div>
          </div>
          <StatusBadge status={previewStatus} />
        </div>

        {draft.description.trim() && (
          <p className="line-clamp-2 text-[13px] text-text-muted">{draft.description.trim()}</p>
        )}

        <div className="space-y-2 border-t border-border pt-4 text-[13px]">
          <div className="flex items-center gap-2 text-text">
            <Calendar className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <span className="font-medium">
              {formatDateRangeLabel(draft.startDate, draft.endDate)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pl-6">
            <Badge className="font-num">{draft.numDays} practice days</Badge>
            <Badge>{formatWeekdaysSummary(draft.practiceWeekdays)}</Badge>
          </div>
          {draft.reminderTime && (
            <div className="flex items-center gap-2 text-text-muted">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Reminder at {draft.reminderTime}</span>
            </div>
          )}
        </div>

        <div className="space-y-2.5 border-t border-border pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
            Exercises
          </p>
          {!draft.enableShadowing && !draft.enableRepeatTalk && (
            <p className="text-[13px] text-danger">No exercises selected yet.</p>
          )}
          {draft.enableShadowing && (
            <div className="rounded-[var(--radius-sm)] border border-border bg-surface-2/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-text">
                  <Headphones className="h-4 w-4 text-m-shadow" aria-hidden="true" />
                  Shadowing
                </span>
                <span className="font-num text-[12px] font-semibold text-text-muted">
                  {draft.shadowing.dailyMinutes} min/day
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {draft.shadowing.levels.map((lvl) => (
                  <LevelBadge key={lvl} level={lvl} className="h-5 px-2 text-[11px]" />
                ))}
              </div>
            </div>
          )}
          {draft.enableRepeatTalk && (
            <div className="rounded-[var(--radius-sm)] border border-border bg-surface-2/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-text">
                  <Repeat className="h-4 w-4 text-m-wpm" aria-hidden="true" />
                  Repeat Talk
                </span>
                <span className="font-num text-[12px] font-semibold text-text-muted">
                  {draft.repeatTalk.pattern.join("/")} ({repeatTalkMinutes}m)
                </span>
              </div>
              <p className="mt-1 text-[12px] text-text-muted">
                {draft.repeatTalk.sessionsPerDay}×/day ·{" "}
                {draft.repeatTalk.categoryIds.length} categor
                {draft.repeatTalk.categoryIds.length === 1 ? "y" : "ies"}
              </p>
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Metrics & Goals
            </p>
            <span className="font-num text-[12px] text-text-muted">
              {enabledGoals.length} tracked · {targetGoalsCount} goals
            </span>
          </div>

          {enabledGoals.length === 0 ? (
            <p className="text-[13px] text-text-muted">No metrics selected yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {enabledGoals.slice(0, 6).map((goal) => {
                const def = METRIC_DEFINITION_MAP[goal.metricKey as TrackableMetricKey];
                const parsedNum = goal.target.trim() === "" ? null : Number(goal.target);
                const validNum =
                  parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null;
                return (
                  <li
                    key={goal.metricKey}
                    className="flex items-center justify-between gap-2 text-[12px]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-text">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: def.cssVar }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{def.shortLabel}</span>
                    </span>
                    <span className="font-num shrink-0 font-medium text-text-muted">
                      {formatGoalTarget(goal.direction, validNum, def.unit)}
                    </span>
                  </li>
                );
              })}
              {enabledGoals.length > 6 && (
                <li className="text-[12px] text-text-faint">
                  +{enabledGoals.length - 6} more metrics
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
