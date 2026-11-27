"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Heatmap } from "@/components/charts/Heatmap";
import type { MetricChartRange } from "@/components/charts/MetricChart";
import { Button } from "@/components/ui/button";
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
import { METRIC_DEFINITIONS } from "@/features/camps/constants";
import { cn } from "@/lib/utils";
import {
  getMetricChartConfig,
  PROGRESS_DEFAULT_METRICS,
} from "../lib/series";
import type { ProgressPageData } from "../queries";
import { CurrentCampProgressCard } from "./CurrentCampProgressCard";
import { GoalsPanel } from "./GoalsPanel";
import { ProgressKpiRow } from "./ProgressKpiRow";

export interface ProgressClientProps {
  data: ProgressPageData;
}

const GLOBAL_RANGE_OPTIONS: ReadonlyArray<{ key: MetricChartRange; label: string }> = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "camp", label: "Camp" },
  { key: "all", label: "All" },
];

const DEFAULT_KEYS = new Set(PROGRESS_DEFAULT_METRICS.map((m) => m.metricKey));
const EXTENDED_METRIC_KEYS = METRIC_DEFINITIONS.filter((m) => !DEFAULT_KEYS.has(m.key)).map(
  (m) => m.key,
);

/**
 * Interactive Progress dashboard (`docs/01_PRD.md §3.4`, `docs/02_DESIGN_SYSTEM.md §7.2`,
 * `GEMINI.md §7`): KPI row, Current camp ring + timeline + switcher, 9 interactive charts
 * strictly max 3 per row, Goals panel, and yearly Activity Heatmap.
 */
export function ProgressClient({ data }: ProgressClientProps) {
  const [selectedCampId, setSelectedCampId] = React.useState<string | null>(data.defaultCampId);
  const [globalRange, setGlobalRange] = React.useState<MetricChartRange>("30d");
  const [chartRanges, setChartRanges] = React.useState<Record<string, MetricChartRange>>({});
  const [showExtended, setShowExtended] = React.useState(false);

  const selectedCamp = React.useMemo(
    () => data.camps.find((c) => c.id === selectedCampId) ?? data.camps[0] ?? null,
    [data.camps, selectedCampId],
  );

  const availableRanges: readonly MetricChartRange[] = React.useMemo(
    () => (selectedCamp ? ["7d", "30d", "camp", "all"] : ["7d", "30d", "all"]),
    [selectedCamp],
  );

  const handleGlobalRangeChange = (next: MetricChartRange) => {
    setGlobalRange(next);
    // Reset per-chart overrides so every chart follows the newly clicked global range.
    setChartRanges({});
  };

  const handleChartRangeChange = (metricKey: string, next: MetricChartRange) => {
    setChartRanges((prev) => ({ ...prev, [metricKey]: next }));
  };

  // Map metric_key -> numeric goal target for the currently selected camp.
  const goalByMetric = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const g of selectedCamp?.goals ?? []) {
      if (g.target !== null) {
        map.set(g.metric_key, g.target);
      }
    }
    return map;
  }, [selectedCamp]);

  // Extended metrics that either have recorded observations or are tracked by the selected camp.
  const activeExtendedConfigs = React.useMemo(() => {
    const trackedInCamp = new Set((selectedCamp?.goals ?? []).map((g) => g.metric_key));
    return EXTENDED_METRIC_KEYS.filter(
      (key) => trackedInCamp.has(key) || (data.observationsByMetric[key]?.length ?? 0) > 0,
    ).map((key) => getMetricChartConfig(key));
  }, [data.observationsByMetric, selectedCamp]);

  const campDateRange = selectedCamp
    ? { start: selectedCamp.startDate, end: selectedCamp.endDate }
    : null;

  return (
    <div className="space-y-6">
      {/* Page Header + Global Range Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight text-text sm:text-[30px]">
            Progress
          </h1>
          <p className="mt-1 text-[14px] text-text-muted">
            Interactive speaking trends, camp milestones, and daily consistency.
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-[var(--radius-md)] border border-border bg-surface p-1"
          role="group"
          aria-label="Global chart date range"
        >
          {GLOBAL_RANGE_OPTIONS.map((opt) => {
            const disabled = opt.key === "camp" && !selectedCamp;
            const active = globalRange === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => handleGlobalRangeChange(opt.key)}
                className={cn(
                  "rounded-[9px] px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  active
                    ? "bg-surface-2 text-text shadow-xs"
                    : "text-text-muted hover:text-text",
                  disabled && "cursor-not-allowed opacity-40",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. Single-Number KPI Row */}
      <ProgressKpiRow kpis={data.kpis} />

      {/* 2. Current Camp Progress Ring + Horizontal Timeline + Camp Switcher */}
      <CurrentCampProgressCard
        camps={data.camps}
        selectedCamp={selectedCamp}
        onSelectCamp={(campId) => setSelectedCampId(campId)}
      />

      {/* 3. Metrics Grid — STRICT MAX 3 PER ROW (GEMINI.md §7 & Design System §5) */}
      <section aria-label="Speaking metric charts" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Metrics
          </h2>
          {selectedCamp && goalByMetric.size > 0 && (
            <span className="text-[12px] text-text-faint">
              Goal lines reflect {selectedCamp.emoji} {selectedCamp.name}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {PROGRESS_DEFAULT_METRICS.map((cfg) => {
            const range = chartRanges[cfg.metricKey] ?? globalRange;
            const observations = data.observationsByMetric[cfg.metricKey] ?? [];
            const goalValue = goalByMetric.get(cfg.metricKey) ?? null;

            return (
              <MetricChart
                key={cfg.metricKey}
                metricKey={cfg.metricKey}
                title={cfg.title}
                unit={cfg.unit}
                colorVar={cfg.colorVar}
                better={cfg.better}
                description={cfg.description}
                observations={observations}
                aggregation={cfg.aggregation}
                variant={cfg.variant}
                goalValue={goalValue}
                referenceDate={data.localToday}
                activeCampId={selectedCamp?.id ?? null}
                campDateRange={campDateRange}
                range={range}
                onRangeChange={(next) => handleChartRangeChange(cfg.metricKey, next)}
                availableRanges={availableRanges}
                emptyMessage={cfg.emptyMessage}
              />
            );
          })}
        </div>

        {/* Optional Extended CAF Metrics Drawer (still max 3 per row) */}
        {activeExtendedConfigs.length > 0 && (
          <div className="pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowExtended((prev) => !prev)}
              aria-expanded={showExtended}
            >
              {showExtended ? (
                <>
                  Hide extended metrics ({activeExtendedConfigs.length})
                  <ChevronUp className="ml-1.5 h-4 w-4" aria-hidden="true" />
                </>
              ) : (
                <>
                  Show extended metrics ({activeExtendedConfigs.length})
                  <ChevronDown className="ml-1.5 h-4 w-4" aria-hidden="true" />
                </>
              )}
            </Button>

            {showExtended && (
              <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {activeExtendedConfigs.map((cfg) => {
                  const range = chartRanges[cfg.metricKey] ?? globalRange;
                  const observations = data.observationsByMetric[cfg.metricKey] ?? [];
                  const goalValue = goalByMetric.get(cfg.metricKey) ?? null;

                  return (
                    <MetricChart
                      key={cfg.metricKey}
                      metricKey={cfg.metricKey}
                      title={cfg.title}
                      unit={cfg.unit}
                      colorVar={cfg.colorVar}
                      better={cfg.better}
                      description={cfg.description}
                      observations={observations}
                      aggregation={cfg.aggregation}
                      variant={cfg.variant}
                      goalValue={goalValue}
                      referenceDate={data.localToday}
                      activeCampId={selectedCamp?.id ?? null}
                      campDateRange={campDateRange}
                      range={range}
                      onRangeChange={(next) => handleChartRangeChange(cfg.metricKey, next)}
                      availableRanges={availableRanges}
                      emptyMessage={cfg.emptyMessage}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Goals Panel */}
      <GoalsPanel
        campId={selectedCamp?.id ?? null}
        campName={selectedCamp?.name ?? null}
        goals={selectedCamp?.goals ?? []}
        observationsByMetric={data.observationsByMetric}
        range={globalRange}
        localToday={data.localToday}
      />

      {/* 5. Yearly Activity Heatmap */}
      <Heatmap
        dailyTotals={data.heatmapDailyTotals}
        localToday={data.localToday}
        dailyGoalMinutes={data.dailyGoalMinutes}
      />
    </div>
  );
}
