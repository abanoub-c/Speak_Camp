"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type ProgressRingSize = "sm" | "md" | "lg" | number;

const SIZE_MAP: Record<"sm" | "md" | "lg", { px: number; stroke: number; pctClass: string; subClass: string }> = {
  sm: { px: 68, stroke: 7, pctClass: "text-[16px]", subClass: "text-[10px]" },
  md: { px: 120, stroke: 10, pctClass: "text-[28px]", subClass: "text-[11px]" },
  lg: { px: 168, stroke: 13, pctClass: "text-[38px]", subClass: "text-[12px]" },
};

export interface ProgressRingProps {
  /** Completion percentage from 0 to 100. */
  value: number;
  size?: ProgressRingSize;
  stroke?: number;
  /** CSS color token (e.g. "var(--accent)", "var(--primary)"). */
  color?: string;
  /** Primary center label; defaults to `${Math.round(clamped)}%`. */
  label?: string;
  /** Secondary center label (e.g. "Day 9 / 30"). */
  sublabel?: string;
  ariaLabel?: string;
  className?: string;
}

export function ProgressRing({
  value,
  size = "md",
  stroke,
  color = "var(--accent)",
  label,
  sublabel,
  ariaLabel,
  className,
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const preset =
    typeof size === "number"
      ? {
          px: size,
          stroke: stroke ?? (size >= 140 ? 13 : size >= 96 ? 10 : 7),
          pctClass: size >= 140 ? "text-[36px]" : size >= 96 ? "text-[26px]" : "text-[16px]",
          subClass: size >= 140 ? "text-[12px]" : "text-[10px]",
        }
      : { ...SIZE_MAP[size], stroke: stroke ?? SIZE_MAP[size].stroke };

  const radius = (preset.px - preset.stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);

  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const displayOffset = mounted ? targetOffset : circumference;
  const primaryText = label ?? `${Math.round(clamped)}%`;

  return (
    <div
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: preset.px, height: preset.px }}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel ?? `${primaryText}${sublabel ? ` — ${sublabel}` : ""}`}
    >
      <svg
        width={preset.px}
        height={preset.px}
        viewBox={`0 0 ${preset.px} ${preset.px}`}
        className="block -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={preset.px / 2}
          cy={preset.px / 2}
          r={radius}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth={preset.stroke}
        />
        <circle
          cx={preset.px / 2}
          cy={preset.px / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={preset.stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={displayOffset}
          style={{
            transition: "stroke-dashoffset var(--duration-slow) var(--ease-out)",
          }}
        />
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
        <span className={cn("font-num font-bold leading-none text-text", preset.pctClass)}>
          {primaryText}
        </span>
        {sublabel && preset.px >= 96 && (
          <span className={cn("mt-1 font-medium leading-tight text-text-muted", preset.subClass)}>
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}
