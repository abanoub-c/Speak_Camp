"use client";

import * as React from "react";
import { DeltaBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface StatNumberProps {
  value: number;
  label: string;
  sublabel?: string;
  unit?: string;
  icon?: React.ReactNode;
  delta?: number | null;
  deltaBetter?: "up" | "down";
  animate?: boolean;
  className?: string;
  valueClassName?: string;
}

/**
 * Big hero stat number with count-up animation respecting `prefers-reduced-motion`
 * (`docs/02_DESIGN_SYSTEM.md §4 & §6.2`).
 */
export function StatNumber({
  value,
  label,
  sublabel,
  unit,
  icon,
  delta = null,
  deltaBetter = "up",
  animate = true,
  className,
  valueClassName,
}: StatNumberProps) {
  const safeTarget = Number.isFinite(value) ? Math.round(value) : 0;
  const [displayValue, setDisplayValue] = React.useState(safeTarget);

  React.useEffect(() => {
    if (!animate || safeTarget <= 0 || typeof window === "undefined") {
      setDisplayValue(safeTarget);
      return;
    }

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setDisplayValue(safeTarget);
      return;
    }

    let rafId = 0;
    const duration = 600;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(Math.round(safeTarget * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    setDisplayValue(0);
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [safeTarget, animate]);

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {icon && <div className="mb-1 text-text-muted">{icon}</div>}
      <div className="flex flex-wrap items-baseline gap-2">
        <span
          className={cn(
            "font-num text-[38px] font-bold leading-none tracking-tight text-text sm:text-[44px]",
            valueClassName,
          )}
        >
          {displayValue.toLocaleString()}
        </span>
        {unit && <span className="text-[14px] font-medium text-text-muted">{unit}</span>}
        {delta !== null && <DeltaBadge value={delta} better={deltaBetter} />}
      </div>
      <p className="text-[13px] font-medium text-text-muted">{label}</p>
      {sublabel && <p className="text-[12px] text-text-faint">{sublabel}</p>}
    </div>
  );
}
