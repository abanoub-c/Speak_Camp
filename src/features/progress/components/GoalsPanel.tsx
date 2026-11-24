"use client";

import * as React from "react";
import Link from "next/link";
import { Settings2, Target } from "lucide-react";
import { GoalRow } from "@/components/charts/GoalRow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMetricDefinition } from "@/features/camps/constants";
import type { CampGoal } from "@/types/domain";
import {
  buildMetricChartSeries,
  computePeriodDelta,
  getMetricChartConfig,
  type MetricChartRange,
  type SessionMetricObservation,
} from "../lib/series";

export interface GoalsPanelProps {
  campId: string | null;
  campName: string | null;
  goals: readonly CampGoal[];
  observationsByMetric: Readonly<Record<string, SessionMetricObservation[]>>;
  range: MetricChartRange;
  localToday: string;
}

/**
 * Goals panel showing each tracked camp metric's current value, target, progress bar,
 * and status (`Achieved` / `On track` / `Behind`).
 */
export function GoalsPanel({
  campId,
  campName,
  goals,
  observationsByMetric,
  range,
  localToday,
}: GoalsPanelProps) {
  return (
    <Card aria-label="Metric goals">
      <CardHeader className="flex-wrap gap-3">
        <div>
          <CardTitle overline>
            Goals{campName ? ` · ${campName}` : ""}
          </CardTitle>
          <CardDescription className="mt-1">
            {goals.length > 0
              ? "Live status comparing your latest results against each camp target."
              : "Set numeric metric targets in your camp to track goal progress automatically."}
          </CardDescription>
        </div>

        <div className="flex items-center gap-2">
          {goals.length > 0 && (
            <Badge className="font-num">
              <Target className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {goals.length} {goals.length === 1 ? "metric" : "metrics"}
            </Badge>
          )}
          {campId && (
            <Button asChild size="sm" variant="secondary" iconLeft={<Settings2 className="h-3.5 w-3.5" />}>
              <Link href={`/camps/${campId}/edit`}>Edit goals</Link>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {!campId ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-[var(--radius-md)] border border-dashed border-border bg-bg-subtle/50 p-4 sm:flex-row sm:items-center">
            <p className="text-[14px] text-text-muted">
              Create a camp to define WPM, filler, pause, grammar, and comfort goals.
            </p>
            <Button asChild size="sm">
              <Link href="/camps/new">Create camp</Link>
            </Button>
          </div>
        ) : goals.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-[var(--radius-md)] border border-dashed border-border bg-bg-subtle/50 p-4 sm:flex-row sm:items-center">
            <p className="text-[14px] text-text-muted">
              No metric goals are configured for {campName} yet.
            </p>
            <Button asChild size="sm" variant="secondary">
              <Link href={`/camps/${campId}/edit`}>Configure goals</Link>
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {goals.map((goal) => {
              const def = getMetricDefinition(goal.metric_key);
              const cfg = getMetricChartConfig(goal.metric_key);
              const obs = observationsByMetric[goal.metric_key] ?? [];

              // Prefer camp-scoped series if range is "camp", else active range
              const effectiveRange: MetricChartRange = range === "camp" ? "camp" : range;
              const series = buildMetricChartSeries(obs, cfg.aggregation, effectiveRange, {
                referenceDate: localToday,
                activeCampId: campId,
              });
              // Fallback to all-camp observations if the selected 7D/30D window has no sessions yet
              const fallbackSeries =
                series.length > 0
                  ? series
                  : buildMetricChartSeries(obs, cfg.aggregation, "camp", {
                      referenceDate: localToday,
                      activeCampId: campId,
                    });

              const latestPoint = fallbackSeries[fallbackSeries.length - 1] ?? null;
              const deltaPct = computePeriodDelta(fallbackSeries);

              return (
                <GoalRow
                  key={goal.id}
                  label={def?.label ?? cfg.title}
                  unit={def?.unit ?? cfg.unit}
                  color={def?.cssVar ?? `var(${cfg.colorVar})`}
                  direction={goal.direction}
                  target={goal.target}
                  currentValue={latestPoint ? latestPoint.value : null}
                  achievedAt={goal.achieved_at}
                  deltaPct={deltaPct}
                />
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
