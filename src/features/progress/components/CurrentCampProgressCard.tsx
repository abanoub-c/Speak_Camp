"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Plus, Tent } from "lucide-react";
import { CampProgressLine } from "@/components/charts/CampProgressLine";
import { ProgressRing } from "@/components/charts/ProgressRing";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { CAMP_COLOR_MAP } from "@/features/camps/constants";
import type { ProgressCampSummary } from "../queries";

export interface CurrentCampProgressCardProps {
  camps: readonly ProgressCampSummary[];
  selectedCamp: ProgressCampSummary | null;
  onSelectCamp: (campId: string) => void;
}

/**
 * Current camp section on Progress (`docs/01_PRD.md §3.4`, `GEMINI.md §7`):
 * Circular `<ProgressRing>` + horizontal `<CampProgressLine>` + camp switcher. No chapters.
 */
export function CurrentCampProgressCard({
  camps,
  selectedCamp,
  onSelectCamp,
}: CurrentCampProgressCardProps) {
  if (!selectedCamp) {
    return (
      <Card className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
            <Tent className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              Current camp
            </p>
            <h2 className="text-[18px] font-semibold text-text">Start your first speaking camp</h2>
            <p className="max-w-[520px] text-[14px] text-text-muted">
              Create a time-boxed camp to track daily progress rings, timeline milestones, and
              custom metric goals right here.
            </p>
          </div>
        </div>
        <Button asChild iconLeft={<Plus className="h-4 w-4" />}>
          <Link href="/camps/new">Create camp</Link>
        </Button>
      </Card>
    );
  }

  const colorMeta = CAMP_COLOR_MAP[selectedCamp.color];

  return (
    <Card aria-label="Current camp progress" className="flex flex-col gap-6 md:flex-row md:items-center md:gap-8">
      {/* Circular ProgressRing (same ring component as Today page) */}
      <div className="flex justify-center md:justify-start">
        <ProgressRing
          value={selectedCamp.progress.completionPercent}
          size="lg"
          color={colorMeta.cssVar}
          sublabel={selectedCamp.progress.ringSublabel}
          ariaLabel={`${selectedCamp.name} completion ${selectedCamp.progress.completionPercent}% — ${selectedCamp.progress.dayLabel}`}
        />
      </div>

      {/* Right column: header + camp switcher + horizontal progress line */}
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              Current camp
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[22px] leading-none" aria-hidden="true">
                {selectedCamp.emoji}
              </span>
              <h2 className="truncate text-[20px] font-bold text-text sm:text-[22px]">
                {selectedCamp.name}
              </h2>
              <StatusBadge status={selectedCamp.effectiveStatus} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
              <Badge className="font-num">{selectedCamp.progress.dayLabel}</Badge>
              {selectedCamp.effectiveStatus === "active" &&
                selectedCamp.progress.practiceDaysRemaining > 0 && (
                  <Badge className="font-num">
                    {selectedCamp.progress.practiceDaysRemaining} days left
                  </Badge>
                )}
              <Badge className="font-num">
                {selectedCamp.progress.completedDaysCount} /{" "}
                {selectedCamp.progress.totalPracticeDays} days done
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {camps.length > 1 && (
              <div className="min-w-[180px]">
                <Select
                  aria-label="Switch camp"
                  value={selectedCamp.id}
                  onChange={(e) => onSelectCamp(e.target.value)}
                  className="h-9 text-[13px]"
                >
                  {camps.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name} ({c.effectiveStatus})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <Button asChild size="sm" variant="secondary">
              <Link href={`/camps/${selectedCamp.id}`}>
                Open camp
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        <CampProgressLine
          cells={selectedCamp.dayCells}
          startDate={selectedCamp.startDate}
          endDate={selectedCamp.endDate}
        />
      </div>
    </Card>
  );
}
