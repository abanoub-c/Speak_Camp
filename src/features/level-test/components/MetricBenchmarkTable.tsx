"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Target, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { BenchmarkStatus, MetricBenchmarkRow } from "@/lib/metrics/cefr-scoring";
import { cn } from "@/lib/utils";
import { CEFR_LEVEL_META, type CefrLevel } from "@/types/domain";

export interface MetricBenchmarkTableProps {
  rows: readonly MetricBenchmarkRow[];
  cefrLevel: CefrLevel;
  nextCefrLevel: Exclude<CefrLevel, "A1"> | null;
}

function getStatusMeta(status: BenchmarkStatus, currentLevel: CefrLevel, nextLevel: string | null) {
  switch (status) {
    case "exceeds_next":
      return {
        label: nextLevel ? `Exceeds ${nextLevel}` : "Mastery",
        className: "bg-accent-soft text-accent border-accent/30",
        icon: CheckCircle2,
      };
    case "approaching_next":
      return {
        label: nextLevel ? `Close to ${nextLevel}` : "Strong",
        className: "bg-info-soft text-info border-info/30",
        icon: TrendingUp,
      };
    case "meets_current":
      return {
        label: `Meets ${currentLevel}`,
        className: "bg-surface-2 text-text border-border",
        icon: CheckCircle2,
      };
    case "below_current":
      return {
        label: "Priority gap",
        className: "bg-warning-soft text-warning border-warning/30",
        icon: Target,
      };
  }
}

export function MetricBenchmarkTable({
  rows,
  cefrLevel,
  nextCefrLevel,
}: MetricBenchmarkTableProps) {
  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="font-display text-[19px] font-bold text-text">
          Your Real Metrics vs. Standard CEFR Benchmarks
        </h2>
        <p className="text-[13.5px] text-text-muted">
          Every speaking metric measured during your test compared directly against international{" "}
          {cefrLevel}
          {nextCefrLevel ? ` and ${nextCefrLevel}` : ""} benchmarks.
        </p>
      </div>

      <div className="overflow-x-auto -mx-2 px-2">
        <table className="w-full min-w-[640px] border-collapse text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-border text-[11.5px] font-semibold uppercase tracking-[0.06em] text-text-faint">
              <th className="py-2.5 pr-4">Metric</th>
              <th className="py-2.5 px-3">Your Value</th>
              <th className="py-2.5 px-3">Level Achieved</th>
              <th className="py-2.5 px-3">{cefrLevel} Standard</th>
              {nextCefrLevel && <th className="py-2.5 px-3">{nextCefrLevel} Target</th>}
              <th className="py-2.5 pl-3 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map((row) => {
              const statusMeta = getStatusMeta(row.status, cefrLevel, nextCefrLevel);
              const StatusIcon = statusMeta.icon;
              const cefrBadgeClass = CEFR_LEVEL_META[row.achievedCefr].badgeClass;

              return (
                <tr key={row.metricKey} className="hover:bg-surface-2/40 transition-colors">
                  <td className="py-3 pr-4 font-medium text-text">
                    <div className="flex items-center gap-1.5">
                      <span>{row.label}</span>
                      <span
                        className="text-text-faint"
                        title={row.direction === "gte" ? "Higher is better" : "Lower is better"}
                      >
                        {row.direction === "gte" ? (
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ArrowDown className="h-3 w-3" aria-hidden="true" />
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3 font-display font-bold text-text tabular-nums">
                    {row.userValue}{" "}
                    <span className="text-[12px] font-normal text-text-muted">{row.unit}</span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 font-display text-[11.5px] font-bold",
                        cefrBadgeClass,
                      )}
                    >
                      {row.achievedCefr}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono text-[12.5px] text-text-muted">
                    {row.currentBandTargetLabel}
                  </td>
                  {nextCefrLevel && (
                    <td className="py-3 px-3 font-mono text-[12.5px] text-text">
                      {row.nextBandTargetLabel ?? "—"}
                    </td>
                  )}
                  <td className="py-3 pl-3 text-right">
                    <Badge
                      variant="default"
                      className={cn("inline-flex items-center gap-1 border text-[11.5px]", statusMeta.className)}
                    >
                      <StatusIcon className="h-3 w-3" aria-hidden="true" />
                      {statusMeta.label}
                    </Badge>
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
