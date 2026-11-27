"use client";

import * as React from "react";
import { CEFR_BAND_DEFINITIONS, type CefrBandPlacement } from "@/lib/metrics/cefr-scoring";
import { cn } from "@/lib/utils";
import type { CefrLevel } from "@/types/domain";

const CEFR_COLOR_VAR: Record<CefrLevel, string> = {
  A1: "var(--cefr-a1)",
  A2: "var(--cefr-a2)",
  B1: "var(--cefr-b1)",
  B2: "var(--cefr-b2)",
  C1: "var(--cefr-c1)",
  C2: "var(--cefr-c2)",
};

export interface CefrSpectrumBarProps {
  placement: CefrBandPlacement;
  compact?: boolean;
  className?: string;
}

export function CefrSpectrumBar({ placement, compact = false, className }: CefrSpectrumBarProps) {
  const clampedScore = Math.max(0, Math.min(100, placement.score));
  const activeColor = CEFR_COLOR_VAR[placement.cefrLevel];

  return (
    <div className={cn("space-y-3", className)}>
      {/* Continuous 0–100 CEFR spectrum ruler */}
      <div className="relative pt-8 pb-1">
        {/* Floating score marker pin */}
        <div
          className="absolute top-0 -translate-x-1/2 transition-[left] duration-500 ease-out"
          style={{ left: `${Math.max(3, Math.min(97, clampedScore))}%` }}
        >
          <div
            className="flex items-center gap-1 rounded-full px-2.5 py-0.5 font-display text-[12px] font-bold shadow-sm"
            style={{
              backgroundColor: activeColor,
              color: "var(--bg)",
            }}
          >
            <span>{Math.round(clampedScore)}</span>
            <span className="opacity-80 text-[10px]">/100</span>
          </div>
          <div
            className="mx-auto h-2 w-0.5"
            style={{ backgroundColor: activeColor }}
            aria-hidden="true"
          />
        </div>

        {/* 6 proportional CEFR segments */}
        <div
          className="flex h-3.5 w-full overflow-hidden rounded-full bg-ring-track p-0.5 gap-0.5"
          role="img"
          aria-label={`Speaking score ${placement.score} out of 100, placed at ${placement.subLevel}`}
        >
          {CEFR_BAND_DEFINITIONS.map((band) => {
            const width =
              band.nextBandStart !== null
                ? band.nextBandStart - band.minScore
                : 100 - band.minScore;
            const isCurrent = band.level === placement.cefrLevel;
            const isPassed = clampedScore >= (band.nextBandStart ?? 100);
            const bandColor = CEFR_COLOR_VAR[band.level];

            return (
              <div
                key={band.level}
                className="relative h-full overflow-hidden rounded-full"
                style={{
                  width: `${width}%`,
                  backgroundColor: `color-mix(in srgb, ${bandColor} ${
                    isPassed ? "75%" : isCurrent ? "28%" : "16%"
                  }, transparent)`,
                }}
              >
                {isCurrent && (
                  <div
                    className="h-full rounded-full transition-[width] duration-500 ease-out"
                    style={{
                      width: `${placement.bandProgressPct}%`,
                      backgroundColor: bandColor,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Band labels aligned with segment widths */}
        <div className="mt-2 flex w-full text-[11px] font-semibold">
          {CEFR_BAND_DEFINITIONS.map((band) => {
            const width =
              band.nextBandStart !== null
                ? band.nextBandStart - band.minScore
                : 100 - band.minScore;
            const isCurrent = band.level === placement.cefrLevel;
            return (
              <div
                key={band.level}
                style={{
                  width: `${width}%`,
                  color: isCurrent ? CEFR_COLOR_VAR[band.level] : undefined,
                }}
                className={cn(
                  "flex flex-col items-center leading-tight",
                  !isCurrent && "text-text-faint",
                )}
              >
                <span className={cn("font-display", isCurrent && "text-[12.5px] font-bold")}>
                  {band.level}
                </span>
                {!compact && (
                  <span className="hidden sm:inline text-[10px] font-mono opacity-75">
                    {band.minScore}–{band.maxScore}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Exact within-band progress callout ("70% through B2 · 6 points away from C1") */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle/80 px-3.5 py-2.5 text-[13px]">
        <div className="flex items-center gap-2 text-text">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: activeColor }}
            aria-hidden="true"
          />
          <span>
            <strong className="font-display font-bold">{placement.bandProgressPct}%</strong> through{" "}
            <strong className="font-semibold">{placement.cefrLevel}</strong>{" "}
            <span className="text-text-muted">
              ({placement.tierLabel} {placement.cefrLevel} · {placement.subLevel})
            </span>
          </span>
        </div>

        {placement.nextCefrLevel ? (
          <span className="font-medium text-primary">
            {placement.pointsToNextLevel} pts away from{" "}
            <strong className="font-display font-bold">{placement.nextCefrLevel}</strong>
          </span>
        ) : (
          <span className="font-semibold text-accent">Top CEFR Mastery Band</span>
        )}
      </div>
    </div>
  );
}
