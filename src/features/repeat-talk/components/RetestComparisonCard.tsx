"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, GitCompare } from "lucide-react";
import { Badge, DeltaBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  compareRepeatTalkSessions,
  type SessionComparisonInput,
} from "@/lib/metrics/repeat-talk";
import { cn } from "@/lib/utils";

export interface RetestAttemptMeta {
  id: string;
  label: string;
  dateLabel: string;
  topic: string;
  metrics: SessionComparisonInput;
}

export interface RetestComparisonCardProps {
  current: RetestAttemptMeta;
  baseline: RetestAttemptMeta;
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  className?: string;
}

function formatMetricCell(val: number | null, unit: string): string {
  if (val === null) return "—";
  if (unit === "WPM" || unit === "/ 100") return `${Math.round(val)} ${unit}`.trim();
  return `${val.toFixed(1)} ${unit}`.trim();
}

export function RetestComparisonCard({
  current,
  baseline,
  title = "Side-by-side Retest comparison",
  subtitle,
  headerAction,
  className,
}: RetestComparisonCardProps) {
  const rows = React.useMemo(
    () => compareRepeatTalkSessions(current.metrics, baseline.metrics),
    [current.metrics, baseline.metrics],
  );

  const visibleRows = rows.filter(
    (r) => r.baselineValue !== null || r.currentValue !== null,
  );

  if (visibleRows.length === 0) return null;

  const improvedCount = visibleRows.filter((r) => r.improved === true).length;

  return (
    <Card className={cn("overflow-hidden p-0", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <GitCompare className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-text">{title}</h2>
            {improvedCount > 0 && (
              <Badge variant="green" className="font-num">
                {improvedCount} improved
              </Badge>
            )}
          </div>
          <p className="text-[12px] text-text-muted">
            {subtitle ??
              `Comparing ${baseline.dateLabel} against ${current.dateLabel}.`}
          </p>
        </div>
        {headerAction}
      </div>

      {/* Attempt headers */}
      <div className="grid grid-cols-1 gap-2 border-b border-border bg-bg-subtle/60 px-5 py-3 text-[12px] sm:grid-cols-2 sm:px-6">
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border bg-surface px-3 py-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-text-faint">
              Baseline · {baseline.dateLabel}
            </p>
            <p className="truncate font-medium text-text">{baseline.topic}</p>
          </div>
          <Link
            href={`/sessions/${baseline.id}`}
            className="shrink-0 text-[11px] font-semibold text-primary hover:underline"
          >
            Open
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-primary/40 bg-primary-soft/25 px-3 py-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
              Retest · {current.dateLabel}
            </p>
            <p className="truncate font-medium text-text">{current.topic}</p>
          </div>
          <Link
            href={`/sessions/${current.id}`}
            className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline"
          >
            Open
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-bg-subtle/40 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-faint">
              <th scope="col" className="px-5 py-2.5 sm:px-6">
                Metric
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                {baseline.label}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                {current.label}
              </th>
              <th scope="col" className="px-5 py-2.5 text-right sm:px-6">
                Change
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibleRows.map((row) => {
              const usePct =
                row.metricKey === "wpm" ||
                row.metricKey === "long_pauses_per_min" ||
                row.metricKey === "fillers_per_min";
              const deltaValue =
                usePct && row.deltaPct !== null ? row.deltaPct : row.deltaAbs;
              const deltaSuffix = usePct && row.deltaPct !== null ? "%" : row.unit === "%" ? " pts" : "";

              return (
                <tr key={row.metricKey} className="hover:bg-surface-2/40">
                  <th scope="row" className="px-5 py-3 font-medium text-text sm:px-6">
                    {row.label}
                  </th>
                  <td className="font-num px-4 py-3 text-right text-text-muted">
                    {formatMetricCell(row.baselineValue, row.unit)}
                  </td>
                  <td className="font-num px-4 py-3 text-right font-bold text-text">
                    {formatMetricCell(row.currentValue, row.unit)}
                  </td>
                  <td className="px-5 py-3 text-right sm:px-6">
                    {deltaValue !== null && deltaValue !== 0 ? (
                      <DeltaBadge
                        value={deltaValue}
                        better={row.better}
                        suffix={deltaSuffix}
                      />
                    ) : (
                      <span className="text-[12px] text-text-faint">No change</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
