import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface LevelChipProps {
  level: number;
  /** Progress to next level from 0 to 100 */
  progress: number;
  title?: string;
  className?: string;
}

export function LevelChip({ level, progress, title = "Camper", className }: LevelChipProps) {
  const clamped = Math.max(0, Math.min(100, progress));
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <Link
      href="/profile"
      title={`Level ${level} (${title}) — ${clamped}% to Level ${level + 1}`}
      aria-label={`Level ${level} ${title}, ${clamped} percent to next level`}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface pl-2 pr-3 text-[14px] font-semibold text-text transition-colors duration-150 hover:bg-surface-2",
        className,
      )}
    >
      <svg width="22" height="22" viewBox="0 0 36 36" aria-hidden="true">
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth="4"
        />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="4"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 18 18)"
        />
      </svg>
      <span className="font-num">Lv {level}</span>
    </Link>
  );
}
