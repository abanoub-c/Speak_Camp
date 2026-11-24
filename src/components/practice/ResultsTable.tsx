"use client";

import * as React from "react";
import { DeltaBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatPatternMinutes } from "./RoundStepper";

export interface ResultsTableRound {
  roundIndex: number;
  targetSeconds: number | null;
  durationSeconds: number;
  status: string;
  wordCount: number | null;
  wpm: number | null;
  longPausesPerMin: number | null;
  fillersPerMin: number | null;
  grammarScore: number | null;
  pronScore: number | null;
  structureScore: number | null;
  articulationRate: number | null;
  mlr: number | null;
}

export interface ResultsTableProps {
  rounds: readonly ResultsTableRound[];
  activeRoundIdx?: number;
  onSelectRound?: (roundIndex: number) => void;
  className?: string;
}

interface MetricRowSpec {
  key: keyof ResultsTableRound;
  label: string;
  unit: string;
  token?: string;
  better?: "up" | "down";
  deltaMode?: "pct" | "abs";
  format?: (val: number) => string;
}

const METRIC_ROWS: readonly MetricRowSpec[] = [
  {
    key: "wpm",
    label: "Words per minute",
    unit: "WPM",
    token: "var(--m-wpm)",
    better: "up",
    deltaMode: "pct",
    format: (v) => `${Math.round(v)}`,
  },
  {
    key: "longPausesPerMin",
    label: "Long pauses / min",
    unit: "/ min",
    token: "var(--m-pauses)",
    better: "down",
    deltaMode: "pct",
    format: (v) => v.toFixed(1),
  },
  {
    key: "fillersPerMin",
    label: "Fillers / min",
    unit: "/ min",
    token: "var(--m-fillers)",
    better: "down",
    deltaMode: "pct",
    format: (v) => v.toFixed(1),
  },
  {
    key: "grammarScore",
    label: "Grammar",
    unit: "/ 100",
    token: "var(--m-grammar)",
    better: "up",
    deltaMode: "abs",
    format: (v) => `${Math.round(v)}`,
  },
  {
    key: "pronScore",
    label: "Pronunciation",
    unit: "/ 100",
    token: "var(--m-pron)",
    better: "up",
    deltaMode: "abs",
    format: (v) => `${Math.round(v)}`,
  },
  {
    key: "structureScore",
    label: "Sentence structure",
    unit: "/ 100",
    token: "var(--m-structure)",
    better: "up",
    deltaMode: "abs",
    format: (v) => `${Math.round(v)}`,
  },
  {
    key: "articulationRate",
    label: "Articulation rate",
    unit: "WPM",
    better: "up",
    deltaMode: "pct",
    format: (v) => `${Math.round(v)}`,
  },
  {
    key: "mlr",
    label: "Mean length of run",
    unit: "words",
    better: "up",
    deltaMode: "pct",
    format: (v) => v.toFixed(1),
  },
  {
    key: "wordCount",
    label: "Spoken words",
    unit: "words",
    format: (v) => `${Math.round(v)}`,
  },
  {
    key: "durationSeconds",
    label: "Speaking duration",
    unit: "",
    format: (v) => {
      const safe = Math.max(0, Math.round(v));
      const m = Math.floor(safe / 60);
      const s = safe % 60;
      return `${m}:${String(s).padStart(2, "0")}`;
    },
  },
];

function computeRoundDelta(
  firstVal: number | null,
  lastVal: number | null,
  mode: "pct" | "abs",
): { value: number; suffix: string } | null {
  if (firstVal === null || lastVal === null) return null;
  if (mode === "abs") {
    const diff = Math.round((lastVal - firstVal) * 10) / 10;
    if (diff === 0) return null;
    return { value: diff, suffix: " pts" };
  }
  if (firstVal === 0) {
    if (lastVal === 0) return null;
    return { value: 100, suffix: "%" };
  }
  const pct = Math.round(((lastVal - firstVal) / Math.abs(firstVal)) * 100);
  if (pct === 0) return null;
  return { value: pct, suffix: "%" };
}

export function ResultsTable({
  rounds,
  activeRoundIdx,
  onSelectRound,
  className,
}: ResultsTableProps) {
  if (rounds.length === 0) return null;

  const firstRound = rounds[0]!;
  const lastRound = rounds[rounds.length - 1]!;
  const showDeltaCol = rounds.length >= 2;

  return (
    <Card className={cn("overflow-hidden p-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-[16px] font-semibold text-text">Round-by-round breakdown</h2>
          <p className="text-[12px] text-text-muted">
            Compare fluency, pauses, fillers, and accuracy across every Repeat Talk round.
          </p>
        </div>
        {onSelectRound && (
          <span className="text-[12px] text-text-faint">Click a round column to inspect its transcript</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-bg-subtle/70">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-bg-subtle px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted sm:px-6"
              >
                Metric
              </th>
              {rounds.map((round, idx) => {
                const isSelected = activeRoundIdx === idx;
                const targetLabel = round.targetSeconds
                  ? formatPatternMinutes(round.targetSeconds / 60)
                  : null;
                return (
                  <th
                    key={round.roundIndex}
                    scope="col"
                    className={cn(
                      "px-4 py-3 text-right text-[12px] font-semibold transition-colors",
                      isSelected ? "bg-primary-soft/50 text-primary" : "text-text",
                    )}
                  >
                    {onSelectRound ? (
                      <button
                        type="button"
                        onClick={() => onSelectRound(idx)}
                        className="inline-flex flex-col items-end hover:text-primary"
                      >
                        <span>Round {idx + 1}</span>
                        {targetLabel && (
                          <span className="font-mono text-[11px] font-normal text-text-muted">
                            {targetLabel}
                          </span>
                        )}
                      </button>
                    ) : (
                      <div className="inline-flex flex-col items-end">
                        <span>Round {idx + 1}</span>
                        {targetLabel && (
                          <span className="font-mono text-[11px] font-normal text-text-muted">
                            {targetLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </th>
                );
              })}
              {showDeltaCol && (
                <th
                  scope="col"
                  className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted sm:px-6"
                >
                  R1 → R{rounds.length}
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {METRIC_ROWS.map((row) => {
              const firstRaw = firstRound[row.key];
              const lastRaw = lastRound[row.key];
              const firstNum = typeof firstRaw === "number" ? firstRaw : null;
              const lastNum = typeof lastRaw === "number" ? lastRaw : null;
              const delta =
                showDeltaCol && row.better && row.deltaMode
                  ? computeRoundDelta(firstNum, lastNum, row.deltaMode)
                  : null;

              return (
                <tr key={row.key} className="transition-colors hover:bg-surface-2/40">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-surface px-5 py-3 font-medium text-text sm:px-6"
                  >
                    <span className="inline-flex items-center gap-2">
                      {row.token && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: row.token }}
                          aria-hidden="true"
                        />
                      )}
                      <span>{row.label}</span>
                    </span>
                  </th>

                  {rounds.map((round, idx) => {
                    const raw = round[row.key];
                    const num = typeof raw === "number" ? raw : null;
                    const isSelected = activeRoundIdx === idx;
                    return (
                      <td
                        key={round.roundIndex}
                        className={cn(
                          "font-num px-4 py-3 text-right font-semibold text-text",
                          isSelected && "bg-primary-soft/20",
                        )}
                      >
                        {num !== null ? (
                          <span>
                            {row.format ? row.format(num) : num}
                            {row.unit && (
                              <span className="ml-1 font-sans text-[11px] font-normal text-text-faint">
                                {row.unit}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-text-faint">—</span>
                        )}
                      </td>
                    );
                  })}

                  {showDeltaCol && (
                    <td className="px-5 py-3 text-right sm:px-6">
                      {delta && row.better ? (
                        <DeltaBadge
                          value={delta.value}
                          better={row.better}
                          suffix={delta.suffix}
                        />
                      ) : (
                        <span className="text-[12px] text-text-faint">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
