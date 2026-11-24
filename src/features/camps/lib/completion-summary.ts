import { getMetricDefinition } from "@/features/camps/constants";
import {
  buildMetricChartSeries,
  getMetricChartConfig,
  type SessionMetricObservation,
} from "@/features/progress/lib/series";
import type { CampGoal, GoalDirection } from "@/types/domain";

export interface CampMetricBeforeAfter {
  metricKey: string;
  label: string;
  unit: string;
  color: string;
  better: "up" | "down";
  beforeAvg: number;
  afterAvg: number;
  beforeDaysCount: number;
  afterDaysCount: number;
  beforeDateRange: string;
  afterDateRange: string;
  delta: number;
  deltaPercent: number | null;
  improved: boolean | null;
  singleDay: boolean;
  goalTarget: number | null;
  goalDirection: GoalDirection | null;
  goalAchieved: boolean;
}

export interface CampCompletionReport {
  comparisons: CampMetricBeforeAfter[];
  improvedCount: number;
  goalsWithTargetCount: number;
  goalsAchievedCount: number;
}

const DEFAULT_SUMMARY_ORDER = [
  "wpm",
  "long_pauses_per_min",
  "fillers_per_min",
  "comfort",
  "grammar_score",
  "pron_score",
  "structure_score",
  "shadow_minutes",
  "rt_wpm_gain",
] as const;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatWindowLabel(dates: string[]): string {
  if (dates.length === 0) return "";
  if (dates.length === 1) return dates[0]!;
  return `${dates[0]} – ${dates[dates.length - 1]}`;
}

/**
 * Computes Before vs. After comparisons for a completed camp (`docs/01_PRD.md §3.5`):
 * compares the first 3 practiced days vs. the last 3 practiced days for every tracked
 * or recorded metric (using a clean non-overlapping split when fewer than 6 days exist).
 */
export function buildCampCompletionReport(
  observationsByMetric: Record<string, SessionMetricObservation[]>,
  goals: readonly CampGoal[],
): CampCompletionReport {
  const goalByKey = new Map<string, CampGoal>();
  for (const goal of goals) {
    goalByKey.set(goal.metric_key, goal);
  }

  // Order metrics: camp goals first, then standard core metrics that have data
  const orderedKeys: string[] = [];
  const seen = new Set<string>();

  for (const goal of goals) {
    if (!seen.has(goal.metric_key)) {
      orderedKeys.push(goal.metric_key);
      seen.add(goal.metric_key);
    }
  }
  for (const key of DEFAULT_SUMMARY_ORDER) {
    if (!seen.has(key) && (observationsByMetric[key]?.length ?? 0) > 0) {
      orderedKeys.push(key);
      seen.add(key);
    }
  }

  const comparisons: CampMetricBeforeAfter[] = [];

  for (const metricKey of orderedKeys) {
    const obs = observationsByMetric[metricKey] ?? [];
    if (obs.length === 0) continue;

    const def = getMetricDefinition(metricKey);
    const cfg = getMetricChartConfig(metricKey);
    const series = buildMetricChartSeries(obs, cfg.aggregation, "all");
    if (series.length === 0) continue;

    let beforeSlice = series;
    let afterSlice = series;
    let singleDay = false;

    if (series.length >= 6) {
      beforeSlice = series.slice(0, 3);
      afterSlice = series.slice(-3);
    } else if (series.length >= 2) {
      const windowSize = Math.floor(series.length / 2);
      beforeSlice = series.slice(0, windowSize);
      afterSlice = series.slice(-windowSize);
    } else {
      singleDay = true;
    }

    const beforeAvg = round1(
      beforeSlice.reduce((sum, pt) => sum + pt.value, 0) / beforeSlice.length,
    );
    const afterAvg = round1(
      afterSlice.reduce((sum, pt) => sum + pt.value, 0) / afterSlice.length,
    );

    const delta = round1(afterAvg - beforeAvg);
    const deltaPercent =
      !singleDay && Math.abs(beforeAvg) > 0.0001
        ? round1(((afterAvg - beforeAvg) / Math.abs(beforeAvg)) * 100)
        : null;

    let improved: boolean | null = null;
    if (!singleDay && Math.abs(delta) >= 0.05) {
      improved = cfg.better === "up" ? delta > 0 : delta < 0;
    }

    const goal = goalByKey.get(metricKey);
    const goalTarget = goal?.target ?? null;
    const goalDirection = goal?.direction ?? null;
    const goalAchieved = Boolean(
      goal?.achieved_at ||
        (goalTarget !== null &&
          goalDirection !== null &&
          (goalDirection === "gte" ? afterAvg >= goalTarget : afterAvg <= goalTarget)),
    );

    comparisons.push({
      metricKey,
      label: def?.label ?? cfg.title,
      unit: def?.unit ?? cfg.unit,
      color: def?.cssVar ?? `var(${cfg.colorVar})`,
      better: cfg.better,
      beforeAvg,
      afterAvg,
      beforeDaysCount: beforeSlice.length,
      afterDaysCount: afterSlice.length,
      beforeDateRange: formatWindowLabel(beforeSlice.map((p) => p.label)),
      afterDateRange: formatWindowLabel(afterSlice.map((p) => p.label)),
      delta,
      deltaPercent,
      improved,
      singleDay,
      goalTarget,
      goalDirection,
      goalAchieved,
    });
  }

  const goalsWithTarget = goals.filter((g) => g.target !== null);
  const achievedKeys = new Set(comparisons.filter((c) => c.goalAchieved).map((c) => c.metricKey));
  for (const g of goalsWithTarget) {
    if (g.achieved_at) achievedKeys.add(g.metric_key);
  }

  return {
    comparisons,
    improvedCount: comparisons.filter((c) => c.improved === true).length,
    goalsWithTargetCount: goalsWithTarget.length,
    goalsAchievedCount: goalsWithTarget.filter((g) => achievedKeys.has(g.metric_key)).length,
  };
}
