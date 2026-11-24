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
import { ArrowUpRight, Info, Star } from "lucide-react";
import { DeltaBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  buildMetricChartSeries,
  computePeriodDelta,
  filterItemsByRange,
  findPersonalBest,
  formatMetricValue,
  type MetricAggregation,
  type MetricChartPoint,
  type MetricChartRange,
  type MetricChartVariant,
  type SessionMetricObservation,
} from "@/features/progress/lib/series";
import { cn } from "@/lib/utils";

export type { MetricChartPoint, MetricChartRange, MetricChartVariant };

export interface MetricChartProps {
  metricKey: string;
  title: string;
  unit: string;
  /** CSS variable name, e.g. `--m-wpm` (resolved via getComputedStyle so themes apply automatically). */
  colorVar: string;
  better: "up" | "down";
  description: string;
  /** Pre-built chart points (e.g. Repeat Talk category view). */
  data?: readonly MetricChartPoint[];
  /** Raw session-level observations (filtered by range/camp BEFORE daily aggregation). */
  observations?: readonly SessionMetricObservation[];
  aggregation?: MetricAggregation;
  variant?: MetricChartVariant;
  goalValue?: number | null;
  goalLabel?: string;
  /** User's local today (`YYYY-MM-DD`) used to anchor 7D / 30D filters accurately. */
  referenceDate?: string;
  /** Active camp ID used when `range === "camp"`. */
  activeCampId?: string | null;
  /** Optional camp date range fallback when filtering by `camp`. */
  campDateRange?: { start: string; end: string } | null;
  /** Optional controlled range, or local toggle when omitted. */
  range?: MetricChartRange;
  defaultRange?: MetricChartRange;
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

function resolveCssToken(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const key = varName.startsWith("--") ? varName : `--${varName}`;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(key).trim();
  return raw || fallback;
}

function computeYDomain(
  points: readonly MetricChartPoint[],
  variant: MetricChartVariant,
  goalValue: number | null,
): [number, number] | ["auto", "auto"] {
  if (variant === "scale") return [1, 5];
  if (points.length === 0) return ["auto", "auto"];

  const values = points.map((p) => p.value);
  if (goalValue !== null && Number.isFinite(goalValue)) {
    values.push(goalValue);
  }

  let lo = Math.min(...values);
  const hi = Math.max(...values);

  if (variant === "bar") {
    lo = Math.min(0, lo);
    const pad = Math.max(2, (hi - lo) * 0.18);
    return [lo, Math.ceil(hi + pad)];
  }

  const span = hi - lo;
  const pad = span > 0 ? span * 0.16 : Math.max(1, Math.abs(hi) * 0.15);
  const allNonNegative = lo >= 0;
  const nextLo = allNonNegative ? Math.max(0, lo - pad) : lo - pad;
  const nextHi = hi + pad;

  const roundBound = (v: number) => (hi < 10 ? Math.round(v * 10) / 10 : Math.round(v));
  return [roundBound(nextLo), roundBound(nextHi)];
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
  personalBestDate?: string | null;
}

function CustomChartTooltip({
  active,
  payload,
  unit,
  accentColor,
  personalBestDate,
}: CustomChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const isPb = Boolean(personalBestDate && point.date === personalBestDate);

  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-surface p-3 shadow-modal">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
          {point.label}
        </p>
        {isPb && (
          <span className="inline-flex items-center gap-0.5 rounded-[6px] bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold text-warning">
            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
            Best
          </span>
        )}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: accentColor }}
          aria-hidden="true"
        />
        <span className="font-num text-[18px] font-bold text-text">
          {formatMetricValue(point.value, unit)}
        </span>
        {unit && <span className="text-[12px] text-text-muted">{unit}</span>}
      </div>
      {point.sessionLabel && (
        <p className="mt-1 max-w-[220px] truncate text-[12px] text-text-muted">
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

interface StarMarkerShapeProps {
  cx?: number;
  cy?: number;
  fill: string;
  stroke: string;
  yOffset?: number;
}

function renderStarMarker({
  cx,
  cy,
  fill,
  stroke,
  yOffset = 0,
}: StarMarkerShapeProps): React.ReactElement<SVGElement> {
  if (
    typeof cx !== "number" ||
    typeof cy !== "number" ||
    !Number.isFinite(cx) ||
    !Number.isFinite(cy)
  ) {
    return <g />;
  }
  const y = cy + yOffset;
  const outerR = 7.5;
  const innerR = 3.4;
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(y + r * Math.sin(angle)).toFixed(2)}`);
  }
  return (
    <polygon
      points={pts.join(" ")}
      fill={fill}
      stroke={stroke}
      strokeWidth={1.5}
      strokeLinejoin="round"
    />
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
  observations,
  aggregation = "avg",
  variant = "area",
  goalValue = null,
  goalLabel,
  referenceDate,
  activeCampId = null,
  campDateRange = null,
  range: controlledRange,
  defaultRange = "all",
  onRangeChange,
  availableRanges = ["7d", "30d", "all"],
  showRangeToggle = true,
  emptyMessage,
  className,
}: MetricChartProps) {
  const [internalRange, setInternalRange] = React.useState<MetricChartRange>(defaultRange);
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
    warning: "currentColor",
    muted: "currentColor",
    surface: "transparent",
  });

  React.useEffect(() => {
    const syncTokens = () => {
      setTokens({
        metric: resolveCssToken(colorVar, "currentColor"),
        grid: resolveCssToken("--border", "currentColor"),
        axis: resolveCssToken("--text-faint", "currentColor"),
        accent: resolveCssToken("--accent", "currentColor"),
        warning: resolveCssToken("--warning", "currentColor"),
        muted: resolveCssToken("--text-muted", "currentColor"),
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

  const filtered = React.useMemo(() => {
    const filterOpts = { referenceDate, activeCampId, campDateRange };
    if (observations) {
      return buildMetricChartSeries(observations, aggregation, activeRange, filterOpts);
    }
    return filterItemsByRange(data ?? [], activeRange, filterOpts);
  }, [observations, aggregation, data, activeRange, referenceDate, activeCampId, campDateRange]);

  const gradientId = React.useId().replace(/:/g, "");

  const latestPoint = filtered[filtered.length - 1] ?? null;
  const deltaPct = React.useMemo(() => computePeriodDelta(filtered), [filtered]);
  const personalBest = React.useMemo(
    () => findPersonalBest(filtered, better),
    [filtered, better],
  );
  const yDomain = React.useMemo(
    () => computeYDomain(filtered, variant, goalValue),
    [filtered, variant, goalValue],
  );

  const resolvedGoalLabel =
    goalLabel ?? (goalValue !== null ? `Goal ${formatMetricValue(goalValue, unit)}` : undefined);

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
                  className="shrink-0 text-text-faint transition-colors hover:text-text"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-[260px] leading-relaxed">
                {description}
              </TooltipContent>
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
                    "rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold transition-colors",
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
            <span className="font-num text-[34px] font-bold leading-none text-text">
              {latestPoint ? formatMetricValue(latestPoint.value, unit) : "—"}
            </span>
            {unit && <span className="text-[12px] font-medium text-text-muted">{unit}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {deltaPct !== null && <DeltaBadge value={deltaPct} better={better} />}
            {personalBest && (
              <span
                className="font-num inline-flex items-center gap-1 text-[11px] font-semibold text-warning"
                title={`Personal best on ${personalBest.label}`}
              >
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                PB {formatMetricValue(personalBest.value, unit)}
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
            <BarChart data={filtered} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid
                stroke={tokens.grid}
                strokeDasharray="3 3"
                vertical={false}
                opacity={0.55}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={yDomain}
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <RechartsTooltip
                wrapperStyle={{ pointerEvents: "auto" }}
                content={
                  <CustomChartTooltip
                    unit={unit}
                    accentColor={tokens.metric}
                    personalBestDate={personalBest?.date}
                  />
                }
                cursor={{ fill: tokens.grid, opacity: 0.2 }}
              />
              {goalValue !== null && (
                <ReferenceLine
                  y={goalValue}
                  stroke={tokens.muted}
                  strokeDasharray="5 5"
                  strokeOpacity={0.8}
                  label={{
                    value: resolvedGoalLabel,
                    position: "insideTopRight",
                    fill: tokens.muted,
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
              )}
              <Bar dataKey="value" fill={tokens.metric} radius={[6, 6, 0, 0]} maxBarSize={36} />
              {personalBest && (
                <ReferenceDot
                  x={personalBest.label}
                  y={personalBest.value}
                  shape={(dotProps) =>
                    renderStarMarker({
                      cx: dotProps.cx,
                      cy: dotProps.cy,
                      fill: tokens.warning,
                      stroke: tokens.surface,
                      yOffset: -10,
                    })
                  }
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={filtered} margin={{ top: 18, right: 10, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id={`grad-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={tokens.metric} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={tokens.metric} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                stroke={tokens.grid}
                strokeDasharray="3 3"
                vertical={false}
                opacity={0.55}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={yDomain}
                ticks={variant === "scale" ? [1, 2, 3, 4, 5] : undefined}
                tick={{ fill: tokens.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <RechartsTooltip
                wrapperStyle={{ pointerEvents: "auto" }}
                content={
                  <CustomChartTooltip
                    unit={unit}
                    accentColor={tokens.metric}
                    personalBestDate={personalBest?.date}
                  />
                }
              />
              {goalValue !== null && (
                <ReferenceLine
                  y={goalValue}
                  stroke={tokens.muted}
                  strokeDasharray="5 5"
                  strokeOpacity={0.8}
                  label={{
                    value: resolvedGoalLabel,
                    position: "insideTopRight",
                    fill: tokens.muted,
                    fontSize: 11,
                    fontWeight: 600,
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
                  shape={(dotProps) =>
                    renderStarMarker({
                      cx: dotProps.cx,
                      cy: dotProps.cy,
                      fill: tokens.warning,
                      stroke: tokens.surface,
                      yOffset: -11,
                    })
                  }
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
