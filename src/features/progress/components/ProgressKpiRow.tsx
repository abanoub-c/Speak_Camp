"use client";

import * as React from "react";
import { Award, Clock, Mic, Tent } from "lucide-react";
import { StatNumber } from "@/components/charts/StatNumber";
import { Card } from "@/components/ui/card";
import type { ProgressKpis } from "../queries";

export interface ProgressKpiRowProps {
  kpis: ProgressKpis;
}

/**
 * 4-tile KPI row (`docs/01_PRD.md §3.4`, `docs/02_DESIGN_SYSTEM.md §7.2`, `GEMINI.md §7`).
 * Camps completed is ALWAYS a single number (never `0/4` or `0/N`).
 */
export function ProgressKpiRow({ kpis }: ProgressKpiRowProps) {
  return (
    <section
      aria-label="Speaking progress highlights"
      className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6"
    >
      <Card padding="compact" className="sm:p-6">
        <StatNumber
          value={kpis.campsCompleted}
          label="Camps completed"
          icon={
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
              <Tent className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          }
        />
      </Card>

      <Card padding="compact" className="sm:p-6">
        <StatNumber
          value={kpis.practiceMinutes}
          label="Practice minutes"
          icon={
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-accent-soft text-accent">
              <Clock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          }
        />
      </Card>

      <Card padding="compact" className="sm:p-6">
        <StatNumber
          value={kpis.totalSessions}
          label="Sessions"
          icon={
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-info-soft text-info">
              <Mic className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          }
        />
      </Card>

      <Card padding="compact" className="sm:p-6">
        <StatNumber
          value={kpis.level}
          label={`Level · ${kpis.levelTitle}`}
          icon={
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-warning-soft text-warning">
              <Award className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          }
        />
      </Card>
    </section>
  );
}
