"use client";

import * as React from "react";
import { Globe2, Info } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { WorldStandardEquivalents } from "@/lib/metrics/cefr-scoring";
import { CEFR_LEVEL_META } from "@/types/domain";

export interface WorldEquivalentsGridProps {
  equivalents: WorldStandardEquivalents;
  overallScore: number;
}

export function WorldEquivalentsGrid({
  equivalents,
  overallScore,
}: WorldEquivalentsGridProps) {
  const cefrMeta = CEFR_LEVEL_META[equivalents.cefr];

  const tiles = [
    {
      name: "CEFR",
      value: equivalents.cefrSubLevel,
      sub: cefrMeta.label,
      scale: "A1 – C2",
      accentVar: `var(--cefr-${equivalents.cefr.toLowerCase()})`,
    },
    {
      name: "IELTS Speaking",
      value: equivalents.ielts.toFixed(1),
      sub: "Estimated band",
      scale: "1.0 – 9.0",
      accentVar: "var(--m-wpm)",
    },
    {
      name: "TOEFL iBT",
      value: `${equivalents.toefl}`,
      sub: "Speaking section",
      scale: "0 – 30",
      accentVar: "var(--m-pron)",
    },
    {
      name: "Pearson GSE",
      value: `${equivalents.gse}`,
      sub: "Global Scale of English",
      scale: "10 – 90",
      accentVar: "var(--m-grammar)",
    },
    {
      name: "Cambridge Scale",
      value: `${equivalents.cambridge}`,
      sub: "Speaking benchmark",
      scale: "80 – 230",
      accentVar: "var(--m-lexical)",
    },
  ];

  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe2 className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="font-display text-[18px] font-bold text-text">
            Compared to World English Standards
          </h2>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted hover:text-text cursor-pointer"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              About equivalences
            </button>
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-xs text-[12px] leading-relaxed">
            Mapped from your SpeakCamp Speaking Index ({Math.round(overallScore)}/100) using
            published CEFR alignment tables for IELTS, TOEFL iBT, Pearson GSE, and Cambridge.
            Informational estimate only — not an official certified exam.
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((tile) => (
          <div
            key={tile.name}
            className="rounded-[var(--radius-md)] border border-border bg-surface-2/60 p-3.5 space-y-1"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-text-muted">
                {tile.name}
              </span>
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: tile.accentVar }}
                aria-hidden="true"
              />
            </div>
            <div className="font-display text-[28px] font-bold leading-tight text-text tabular-nums">
              {tile.value}
            </div>
            <div className="flex items-center justify-between text-[11px] text-text-faint">
              <span className="truncate">{tile.sub}</span>
              <span className="font-mono shrink-0">{tile.scale}</span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
