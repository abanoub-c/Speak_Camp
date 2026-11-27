"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import type { MetricChartRange } from "@/components/charts/MetricChart";
import { Skeleton } from "@/components/ui/skeleton";

const MetricChart = dynamic(
  () => import("@/components/charts/MetricChart").then((m) => m.MetricChart),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-8 w-24" />
        <Skeleton className="mt-4 h-[210px] w-full rounded-[var(--radius-md)]" />
      </div>
    ),
  },
);
import {
  getMetricChartConfig,
  type SessionMetricObservation,
} from "@/features/progress/lib/series";
import { cn } from "@/lib/utils";
import type { CampExerciseType, CampGoal } from "@/types/domain";

export interface CampChartsSectionProps {
  campId: string;
  campName: string;
  startDate: string;
  endDate: string;
  localToday: string;
  goals: readonly CampGoal[];
  exerciseTypes: readonly CampExerciseType[];
  observationsByMetric: Readonly<Record<string, SessionMetricObservation[]>>;
  sessionCount: number;
}

const CAMP_RANGES: ReadonlyArray<{ key: MetricChartRange; label: string }> = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "all", label: "All camp" },
];

const CHART_AVAILABLE_RANGES: readonly MetricChartRange[] = ["7d", "30d", "all"];

/**
 * Camp-scoped interactive `<MetricChart>` grid (`docs/05_ROADMAP.md` Phase 7 & `docs/01_PRD.md §3.5`).
 * Always renders maximum 3 charts per row.
 */
export function CampChartsSection({
  campId,
  campName,
  startDate,
  endDate,
  localToday,
  goals,
  exerciseTypes,
  observationsByMetric,
  sessionCount,
}: CampChartsSectionProps) {
  const [sectionRange, setSectionRange] = React.useState<MetricChartRange>("all");
  const [chartRanges, setChartRanges] = React.useState<Record<string, MetricChartRange>>({});

  const metricKeys = React.useMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const pushUnique = (key: string) => {
      if (!seen.has(key)) {
        seen.add(key);
        ordered.push(key);
      }
    };

    if (goals.length > 0) {
      for (const g of goals) {
        pushUnique(g.metric_key);
      }
    } else {
      // Fallback core set tailored to the camp's configured exercises
      const defaults = [
        "wpm",
        "long_pauses_per_min",
        "fillers_per_min",
        "comfort",
        "grammar_score",
        "pron_score",
      ];
      for (const k of defaults) pushUnique(k);
      if (exerciseTypes.includes("shadowing")) pushUnique("shadow_minutes");
      if (exerciseTypes.includes("repeat_talk")) pushUnique("rt_wpm_gain");
    }

    return ordered;
  }, [goals, exerciseTypes]);

  const goalByMetric = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const g of goals) {
      if (g.target !== null) {
        map.set(g.metric_key, g.target);
      }
    }
    return map;
  }, [goals]);

  const handleSectionRangeChange = (next: MetricChartRange) => {
    setSectionRange(next);
    setChartRanges({});
  };

  return (
    <section aria-label={`${campName} metric charts`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Camp metric trends
          </h2>
          <p className="mt-0.5 text-[13px] text-text-faint">
            {sessionCount === 0
              ? `Complete sessions linked to ${campName} to chart your progress.`
              : `Scoped exclusively to ${sessionCount} completed ${sessionCount === 1 ? "session" : "sessions"} in ${campName}.`}
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-[var(--radius-md)] border border-border bg-surface p-1"
          role="group"
          aria-label="Camp chart date range"
        >
          {CAMP_RANGES.map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={sectionRange === opt.key}
              onClick={() => handleSectionRangeChange(opt.key)}
              className={cn(
                "rounded-[9px] px-2.5 py-1 text-[12px] font-semibold transition-colors",
                sectionRange === opt.key
                  ? "bg-surface-2 text-text shadow-xs"
                  : "text-text-muted hover:text-text",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Strict max 3 charts per row */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {metricKeys.map((key) => {
          const cfg = getMetricChartConfig(key);
          const observations = observationsByMetric[key] ?? [];
          const range = chartRanges[key] ?? sectionRange;

          return (
            <MetricChart
              key={key}
              metricKey={cfg.metricKey}
              title={cfg.title}
              unit={cfg.unit}
              colorVar={cfg.colorVar}
              better={cfg.better}
              description={cfg.description}
              observations={observations}
              aggregation={cfg.aggregation}
              variant={cfg.variant}
              goalValue={goalByMetric.get(key) ?? null}
              referenceDate={localToday}
              activeCampId={campId}
              campDateRange={{ start: startDate, end: endDate }}
              range={range}
              onRangeChange={(next) =>
                setChartRanges((prev) => ({
                  ...prev,
                  [key]: next,
                }))
              }
              availableRanges={CHART_AVAILABLE_RANGES}
              emptyMessage={cfg.emptyMessage}
            />
          );
        })}
      </div>
    </section>
  );
}
