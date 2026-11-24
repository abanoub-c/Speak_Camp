"use client";

import * as React from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight, Info } from "lucide-react";
import { DeltaBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type MetricChartVariant = "area" | "bar" | "scale";
export type MetricChartRange = "7d" | "30d" | "camp" | "all";

export interface MetricChartPoint {
  date: string;
  label: string;
  value: number;
  sessionId?: string;
  sessionLabel?: string;
  campId?: string | null;
}

export interface MetricChartProps {
  metricKey: string;
  title: string;
  unit: string;
  /** CSS variable name, e.g. `--m-wpm` (resolved via getComputedStyle so themes apply automatically). */
  colorVar: string;
  better: "up" | "down";
  description: string;
  data: readonly MetricChartPoint[];
  variant?: MetricChartVariant;
  goalValue?: number | null;
  /** Optional controlled range, or local toggle when omitted. */
  range?: MetricChartRange;
  onRangeChange?: (range: MetricChartRange) => void;
  availableRanges?: readonly MetricChartRange[];
  showRangeToggle?: boolean;
  emptyMessage?: string;
  className?: string;
}

const RANGE_LABELS: Record<MetricChartRange, string> = {
  "7d": "7D",
  "30d": "30D",
  camp: "Camp",
  all: "All",
};

function filterByRange(
  points: readonly MetricChartPoint[],
  range: MetricChartRange,
): MetricChartPoint[] {
  if (range === "all" || range === "camp" || points.length === 0) {
    return [...points];
  }
  const days = range === "7d" ? 7 : 30;
  const latestDateStr = points[points.length - 1]?.date;
  if (!latestDateStr) return [...points];
  const latestMs = Date.parse(`${latestDateStr}T00:00:00Z`);
  if (Number.isNaN(latestMs)) return [...points];
  const cutoffMs = latestMs - (days - 1) * 24 * 60 * 60 * 1000;
  return points.filter((p) => {
    const ms = Date.parse(`${p.date}T00:00:00Z`);
    return Number.isNaN(ms) ? true : ms >= cutoffMs;
  });
}

function resolveCssToken(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const key = varName.startsWith("--") ? varName : `--${varName}`;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(key).trim();
  return raw || fallback;
}

function formatHeadlineValue(value: number, unit: string): string {
  if (unit === "WPM" || unit === "/ 100" || unit === "min") {
    return String(Math.round(value));
  }
  return (Math.round(value * 10) / 10).toString();
}

interface CustomTooltipPayloadItem {
  payload?: MetricChartPoint;
  value?: number;
}

interface CustomChartTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  unit: string;
  accentColor: string;
}

function CustomChartTooltip({ active, payload, unit, accentColor }: CustomChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-surface p-3 shadow-modal">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
        {point.label}
      </p>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: accentColor }}
          aria-hidden="true"
        />
        <span className="font-num text-[18px] font-bold text-text">
          {formatHeadlineValue(point.value, unit)}
        </span>
        {unit && <span className="text-[12px] text-text-muted">{unit}</span>}
      </div>
      {point.sessionLabel && (
        <p className="mt-1 max-w-[200px] truncate text-[12px] text-text-muted">
          {point.sessionLabel}
        </p>
      )}
      {point.sessionId && (
        <Link
          href={`/sessions/${point.sessionId}`}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
        >
          Open session
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

/**
 * Shared Recharts interactive chart component (`docs/02_DESIGN_SYSTEM.md §6.2`).
 * Reads all colors from CSS custom properties so shop skins apply automatically.
 */
export function MetricChart({
  metricKey,
  title,
  unit,
  colorVar,
  better,
  description,
  data,
  variant = "area",
  goalValue = null,
  range: controlledRange,
  onRangeChange,
  availableRanges = ["7d", "30d", "all"],
  showRangeToggle = true,
  emptyMessage,
  className,
}: MetricChartProps) {
  const [internalRange, setInternalRange] = React.useState<MetricChartRange>("all");
  const activeRange = controlledRange ?? internalRange;

  const setRange = (next: MetricChartRange) => {
    if (onRangeChange) onRangeChange(next);
    else setInternalRange(next);
  };

  // Resolve CSS tokens live and re-resolve whenever `data-theme` changes.
  const [tokens, setTokens] = React.useState({
    metric: "currentColor",
    grid: "currentColor",
    axis: "currentColor",
    accent: "currentColor",
    surface: "transparent",
  });

  React.useEffect(() => {
    const syncTokens = () => {
      setTokens({
        metric: resolveCssToken(colorVar, "currentColor"),
        grid: resolveCssToken("--border", "currentColor"),
        axis: resolveCssToken("--text-faint", "currentColor"),
        accent: resolveCssToken("--accent", "currentColor"),
        surface: resolveCssToken("--surface", "transparent"),
      });
    };

    syncTokens();

    const observer = new MutationObserver(syncTokens);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });
    return () => observer.disconnect();
  }, [colorVar]);

  const filtered = React.useMemo(() => filterByRange(data, activeRange), [data, activeRange]);
  const gradientId = React.useId().replace(/:/g, "");

  const latestPoint = filtered[filtered.length - 1] ?? null;
  const firstPoint = filtered[0] ?? null;

  const deltaPct = React.useMemo(() => {
    if (!firstPoint || !latestPoint || filtered.length < 2) return null;
    if (Math.abs(firstPoint.value) < 0.001) {
      if (Math.abs(latestPoint.value) < 0.001) return null;
      return latestPoint.value > 0 ? 100 : -100;
    }
    const pct = Math.round(((latestPoint.value - firstPoint.value) / Math.abs(firstPoint.value)) * 100);
    return pct === 0 ? null : pct;
  }, [filtered.length, firstPoint, latestPoint]);

  const personalBest = React.useMemo(() => {
    if (filtered.length < 2) return null;
    let best = filtered[0]!;
    for (const pt of filtered) {
      if (better === "up" ? pt.value > best.value : pt.value < best.value) {
        best = pt;
      }
    }
    return best;
  }, [filtered, better]);

  return (
    <Card className={cn("flex flex-col justify-between p-5", className)}>
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: `var(${colorVar})` }}
              aria-hidden="true"
            />
            <h3 className="truncate text-[14px] font-semibold text-text">{title}</h3>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={`About ${title}`}
                  className="text-text-faint transition-colors hover:text-text"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-[240px]">{description}</TooltipContent>
            </Tooltip>
          </div>

          {showRangeToggle && availableRanges.length > 1 && (
            <div
              className="inline-flex shrink-0 items-center rounded-[var(--radius-sm)] border border-border bg-bg-subtle p-0.5"
              role="group"
              aria-label={`${title} date range`}
            >
              {availableRanges.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  aria-pressed={activeRange === r}
                  className={cn(
                    "rounded-[6px] px-2 py-0.5 text-[11px] font-semibold transition-colors",
                    activeRange === r
                      ? "bg-surface text-text shadow-xs"
                      : "text-text-faint hover:text-text-muted",
                  )}
                >
                  {RANGE_LABELS[r]}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className="font-num text-[32px] font-bold leading-none text-text">
              {latestPoint ? formatHeadlineValue(latestPoint.value, unit) : "—"}
            </span>
            {unit && <span className="text-[12px] font-medium text-text-muted">{unit}</span>}
          </div>

          <div className="flex items-center gap-2">
            {deltaPct !== null && <DeltaBadge value={deltaPct} better={better} />}
            {personalBest && (
              <span className="font-num text-[11px] font-medium text-text-faint">
                ★ PB {formatHeadlineValue(personalBest.value, unit)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Chart body — min height 220px mobile / 260px desktop (Design System §5) */}
      <div className="mt-4 h-[220px] w-full sm:h-[260px]" data-metric-chart={metricKey}>
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-border bg-bg-subtle/40 px-4 text-center">
            <svg
              viewBox="0 0 240 64"
              className="mb-2 h-14 w-48 opacity-40"
              aria-hidden="true"
            >
              <path
                d="M8 50 Q 60 44, 105 32 T 232 16"
                fill="none"
                stroke={`var(${colorVar})`}
                strokeWidth="2.5"
                strokeDasharray="5 5"
                strokeLinecap="round"
              />
            </svg>
            <p className="text-[13px] font-medium text-text-muted">
              {emptyMessage ?? `Practice to see your ${title.toLowerCase()} trend`}
            </p>
          </div>
        ) : variant === "bar" ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={filtered} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke={tokens.grid} strokeDasharray="3 3" vertical={false} opacity={0.55} />
              <XAxis
                dataKey="label"
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <RechartsTooltip
                content={<CustomChartTooltip unit={unit} accentColor={tokens.metric} />}
                cursor={{ fill: tokens.grid, opacity: 0.2 }}
              />
              {goalValue !== null && (
                <ReferenceLine
                  y={goalValue}
                  stroke={tokens.accent}
                  strokeDasharray="4 4"
                  label={{
                    value: `Goal ${goalValue}`,
                    position: "insideTopRight",
                    fill: tokens.accent,
                    fontSize: 11,
                  }}
                />
              )}
              <Bar dataKey="value" fill={tokens.metric} radius={[6, 6, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={filtered} margin={{ top: 12, right: 10, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id={`grad-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={tokens.metric} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={tokens.metric} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={tokens.grid} strokeDasharray="3 3" vertical={false} opacity={0.55} />
              <XAxis
                dataKey="label"
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={variant === "scale" ? [1, 5] : ["auto", "auto"]}
                ticks={variant === "scale" ? [1, 2, 3, 4, 5] : undefined}
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <RechartsTooltip
                content={<CustomChartTooltip unit={unit} accentColor={tokens.metric} />}
              />
              {goalValue !== null && (
                <ReferenceLine
                  y={goalValue}
                  stroke={tokens.accent}
                  strokeDasharray="4 4"
                  label={{
                    value: `Goal ${goalValue}`,
                    position: "insideTopRight",
                    fill: tokens.accent,
                    fontSize: 11,
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="value"
                stroke={tokens.metric}
                strokeWidth={2}
                fill={`url(#grad-${gradientId})`}
                dot={{ r: 3.5, fill: tokens.surface, stroke: tokens.metric, strokeWidth: 2 }}
                activeDot={{ r: 5.5, fill: tokens.metric, stroke: tokens.surface, strokeWidth: 2 }}
              />
              {personalBest && (
                <ReferenceDot
                  x={personalBest.label}
                  y={personalBest.value}
                  r={5}
                  fill={tokens.accent}
                  stroke={tokens.surface}
                  strokeWidth={2}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
