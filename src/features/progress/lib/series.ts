import { getMetricDefinition } from "@/features/camps/constants";
import { addCalendarDays, formatDateKeyShort } from "@/lib/date/camp-days";
import type { SessionExerciseType } from "@/types/domain";

export type MetricChartVariant = "area" | "bar" | "scale";
export type MetricChartRange = "7d" | "30d" | "camp" | "all";
export type MetricAggregation = "avg" | "sum";

export interface MetricChartPoint {
  date: string;
  label: string;
  value: number;
  sessionId?: string;
  sessionLabel?: string;
  sessionCount?: number;
  campId?: string | null;
}

export interface SessionMetricObservation {
  date: string;
  value: number;
  sessionId: string;
  sessionLabel: string;
  exerciseType: SessionExerciseType;
  campId: string | null;
  createdAt?: string;
}

export interface ProgressMetricConfig {
  metricKey: string;
  title: string;
  unit: string;
  /** CSS custom property name, e.g. `--m-wpm`. */
  colorVar: string;
  better: "up" | "down";
  variant: MetricChartVariant;
  aggregation: MetricAggregation;
  description: string;
  emptyMessage: string;
}

export interface RangeFilterOptions {
  referenceDate?: string;
  activeCampId?: string | null;
  campDateRange?: { start: string; end: string } | null;
}

/**
 * The 9 default interactive charts on the Progress page (`docs/01_PRD.md §3.4`,
 * `docs/05_ROADMAP.md Phase 7`, `docs/02_DESIGN_SYSTEM.md §7.2`).
 * Always rendered in a grid with maximum 3 charts per row.
 */
export const PROGRESS_DEFAULT_METRICS: readonly ProgressMetricConfig[] = [
  {
    metricKey: "wpm",
    title: "Words per minute",
    unit: "WPM",
    colorVar: "--m-wpm",
    better: "up",
    variant: "area",
    aggregation: "avg",
    description:
      "Spoken words per minute excluding fillers (fluent conversation target band: 120–160 WPM).",
    emptyMessage: "Practice to see your WPM trend",
  },
  {
    metricKey: "long_pauses_per_min",
    title: "Long pauses / min",
    unit: "/ min",
    colorVar: "--m-pauses",
    better: "down",
    variant: "area",
    aggregation: "avg",
    description:
      "Internal pauses longer than your threshold per minute of speaking. Lower is smoother.",
    emptyMessage: "Practice to track your long pauses",
  },
  {
    metricKey: "fillers_per_min",
    title: "Filler words / min",
    unit: "/ min",
    colorVar: "--m-fillers",
    better: "down",
    variant: "area",
    aggregation: "avg",
    description:
      "Hesitations and contextual filler words (um, uh, like, you know…) per minute. Lower is cleaner.",
    emptyMessage: "Practice to track your filler words",
  },
  {
    metricKey: "comfort",
    title: "Comfort score",
    unit: "/ 5",
    colorVar: "--m-comfort",
    better: "up",
    variant: "scale",
    aggregation: "avg",
    description: "Self-rated speaking comfort from 1 (very tense) to 5 (very relaxed) after sessions.",
    emptyMessage: "Rate your comfort after a session to see this trend",
  },
  {
    metricKey: "grammar_score",
    title: "Grammar",
    unit: "/ 100",
    colorVar: "--m-grammar",
    better: "up",
    variant: "area",
    aggregation: "avg",
    description: "Accuracy score (0–100) calculated from grammar errors per 100 spoken words.",
    emptyMessage: "Complete an evaluated session to see grammar trends",
  },
  {
    metricKey: "pron_score",
    title: "Pronunciation",
    unit: "/ 100",
    colorVar: "--m-pron",
    better: "up",
    variant: "area",
    aggregation: "avg",
    description: "Pronunciation clarity, accuracy, fluency, and prosody score (0–100).",
    emptyMessage: "Complete an evaluated session to see pronunciation trends",
  },
  {
    metricKey: "structure_score",
    title: "Sentence structure",
    unit: "/ 100",
    colorVar: "--m-structure",
    better: "up",
    variant: "area",
    aggregation: "avg",
    description:
      "Sentence variety (simple/compound/complex), completeness, and clause length appropriateness (0–100).",
    emptyMessage: "Complete an evaluated session to see structure trends",
  },
  {
    metricKey: "shadow_minutes",
    title: "Shadowing minutes / day",
    unit: "min",
    colorVar: "--m-shadow",
    better: "up",
    variant: "bar",
    aggregation: "sum",
    description: "Total active minutes spent shadowing videos or AI voice clips each practice day.",
    emptyMessage: "Shadow a video or AI clip to see daily minutes",
  },
  {
    metricKey: "rt_wpm_gain",
    title: "Repeat Talk fluency gain",
    unit: "%",
    colorVar: "--m-lexical",
    better: "up",
    variant: "area",
    aggregation: "avg",
    description:
      "Percentage WPM speedup from Round 1 to the final round in Repeat Talk (4/3/2) sessions.",
    emptyMessage: "Complete a Repeat Talk session to see fluency gain",
  },
] as const;

const DEFAULT_METRIC_MAP = new Map<string, ProgressMetricConfig>(
  PROGRESS_DEFAULT_METRICS.map((m) => [m.metricKey, m]),
);

const SUM_METRIC_KEYS = new Set(["shadow_minutes", "shadow_reps", "long_pauses", "fillers"]);

function extractCssVarName(cssVar: string): string {
  const match = /var\((--[a-z0-9-]+)\)/i.exec(cssVar.trim());
  if (match?.[1]) return match[1];
  return cssVar.startsWith("--") ? cssVar : "--accent";
}

/**
 * Resolves chart configuration for any core or extended metric key.
 */
export function getMetricChartConfig(metricKey: string): ProgressMetricConfig {
  const existing = DEFAULT_METRIC_MAP.get(metricKey);
  if (existing) return existing;

  const def = getMetricDefinition(metricKey);
  if (def) {
    return {
      metricKey: def.key,
      title: def.label,
      unit: def.unit,
      colorVar: extractCssVarName(def.cssVar),
      better: def.direction === "lte" ? "down" : "up",
      variant: def.key === "comfort" ? "scale" : SUM_METRIC_KEYS.has(def.key) ? "bar" : "area",
      aggregation: SUM_METRIC_KEYS.has(def.key) ? "sum" : "avg",
      description: def.description,
      emptyMessage: `Practice to see your ${def.label.toLowerCase()} trend`,
    };
  }

  return {
    metricKey,
    title: metricKey.replace(/_/g, " "),
    unit: "",
    colorVar: "--accent",
    better: "up",
    variant: "area",
    aggregation: SUM_METRIC_KEYS.has(metricKey) ? "sum" : "avg",
    description: "Tracked speaking metric.",
    emptyMessage: "Practice to see this metric trend",
  };
}

function roundForDisplay(value: number, aggregation: MetricAggregation): number {
  if (!Number.isFinite(value)) return 0;
  return aggregation === "sum"
    ? Math.round(value * 10) / 10
    : Math.round(value * 10) / 10;
}

/**
 * Formats a headline or tooltip metric value cleanly with appropriate precision.
 */
export function formatMetricValue(value: number, unit: string): string {
  if (!Number.isFinite(value)) return "—";
  if (unit === "WPM" || unit === "/ 100" || unit === "%" || unit === "words") {
    return String(Math.round(value));
  }
  if (unit === "min") {
    if (value >= 10 || Math.abs(value - Math.round(value)) < 0.05) {
      return String(Math.round(value));
    }
    return (Math.round(value * 10) / 10).toString();
  }
  return (Math.round(value * 10) / 10).toString();
}

/**
 * Filters dated items (either pre-built `MetricChartPoint[]` or raw `SessionMetricObservation[]`)
 * by `7d`, `30d`, `camp`, or `all`.
 */
export function filterItemsByRange<T extends { date: string; campId?: string | null }>(
  items: readonly T[],
  range: MetricChartRange,
  options?: RangeFilterOptions,
): T[] {
  if (items.length === 0) return [];

  if (range === "all") {
    return [...items];
  }

  if (range === "camp") {
    if (options?.activeCampId) {
      return items.filter((item) => item.campId === options.activeCampId);
    }
    if (options?.campDateRange) {
      const { start, end } = options.campDateRange;
      return items.filter((item) => item.date >= start && item.date <= end);
    }
    return [...items];
  }

  const days = range === "7d" ? 7 : 30;
  const anchor = options?.referenceDate ?? items[items.length - 1]?.date;
  if (!anchor) return [...items];

  try {
    const cutoff = addCalendarDays(anchor, -(days - 1));
    return items.filter((item) => item.date >= cutoff && item.date <= anchor);
  } catch {
    return [...items];
  }
}

/**
 * Filters raw session-level metric observations by range/camp BEFORE daily aggregation
 * (`docs/04_METRICS.md §7`: daily average for scores/rates, daily sum for minutes/counts).
 */
export function buildMetricChartSeries(
  observations: readonly SessionMetricObservation[],
  aggregation: MetricAggregation,
  range: MetricChartRange = "all",
  options?: RangeFilterOptions,
): MetricChartPoint[] {
  const scoped = filterItemsByRange(observations, range, options);
  if (scoped.length === 0) return [];

  const byDate = new Map<string, SessionMetricObservation[]>();
  for (const obs of scoped) {
    const list = byDate.get(obs.date) ?? [];
    list.push(obs);
    byDate.set(obs.date, list);
  }

  const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));

  return sortedDates.map((date) => {
    const list = byDate.get(date)!;
    const sortedList = list.slice().sort((a, b) => {
      if (a.createdAt && b.createdAt) {
        return a.createdAt.localeCompare(b.createdAt);
      }
      return 0;
    });

    const total = sortedList.reduce((sum, item) => sum + item.value, 0);
    const aggregated = aggregation === "sum" ? total : total / sortedList.length;
    const latest = sortedList[sortedList.length - 1]!;

    let label = date;
    try {
      label = formatDateKeyShort(date);
    } catch {
      label = date;
    }

    const sessionLabel =
      sortedList.length > 1
        ? `${latest.sessionLabel} (+${sortedList.length - 1} more)`
        : latest.sessionLabel;

    return {
      date,
      label,
      value: roundForDisplay(aggregated, aggregation),
      sessionId: latest.sessionId,
      sessionLabel,
      sessionCount: sortedList.length,
      campId: latest.campId,
    };
  });
}

/**
 * Computes percentage change comparing the second half average against the first half average
 * across the visible period (matches `docs/02_DESIGN_SYSTEM.md §6.2` and `app-preview.html`).
 * Returns `null` when fewer than 2 points exist or change rounds to 0%.
 */
export function computePeriodDelta(points: readonly Pick<MetricChartPoint, "value">[]): number | null {
  if (points.length < 2) return null;

  const half = Math.max(1, Math.floor(points.length / 2));
  const firstSlice = points.slice(0, half);
  const secondSlice = points.slice(-half);

  const prevAvg = firstSlice.reduce((sum, p) => sum + p.value, 0) / firstSlice.length;
  const currAvg = secondSlice.reduce((sum, p) => sum + p.value, 0) / secondSlice.length;

  if (Math.abs(prevAvg) < 0.001) {
    if (Math.abs(currAvg) < 0.001) return null;
    return currAvg > 0 ? 100 : -100;
  }

  const pct = Math.round(((currAvg - prevAvg) / Math.abs(prevAvg)) * 100);
  return pct === 0 ? null : pct;
}

/**
 * Finds the personal best point respecting the metric's direction (`up` or `down`).
 * On ties, favors the most recent achievement. Returns `null` when fewer than 2 points exist.
 */
export function findPersonalBest<T extends Pick<MetricChartPoint, "value">>(
  points: readonly T[],
  better: "up" | "down",
): T | null {
  if (points.length < 2) return null;
  let best = points[0]!;
  for (let i = 1; i < points.length; i++) {
    const candidate = points[i]!;
    if (better === "up" ? candidate.value >= best.value : candidate.value <= best.value) {
      best = candidate;
    }
  }
  return best;
}
