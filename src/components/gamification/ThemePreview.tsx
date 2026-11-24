import * as React from "react";
import { Flame } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ThemeKey } from "@/types/domain";

export interface ThemePreviewProps {
  themeKey: ThemeKey;
  className?: string;
  compact?: boolean;
}

/**
 * Token-driven mini live app preview rendered inside `data-theme={themeKey}`.
 * Zero hard-coded hex colors: swaps automatically using CSS variables from `tokens.css`.
 */
export function ThemePreview({ themeKey, className, compact = false }: ThemePreviewProps) {
  return (
    <div
      data-theme={themeKey}
      aria-hidden="true"
      className={cn(
        "relative overflow-hidden rounded-[var(--radius-md)] border border-border bg-bg text-text select-none",
        compact ? "h-28 p-2.5" : "h-36 p-3",
        className,
      )}
    >
      <div className="flex h-full gap-2.5">
        {/* Mini sidebar */}
        <div className="flex w-9 shrink-0 flex-col items-center justify-between rounded-[var(--radius-sm)] border border-border bg-bg-subtle py-2">
          <div className="h-3.5 w-3.5 rounded-full bg-primary" />
          <div className="flex flex-col gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-primary/85" />
            <span className="h-1.5 w-4 rounded-full bg-ring-track" />
            <span className="h-1.5 w-4 rounded-full bg-ring-track" />
          </div>
          <span className="h-2.5 w-2.5 rounded-full bg-accent/70" />
        </div>

        {/* Mini main surface */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {/* Mini topbar */}
          <div className="flex items-center justify-between">
            <div className="h-2 w-20 rounded-full bg-text/80" />
            <div className="flex items-center gap-1">
              <span className="h-3.5 w-8 rounded-full border border-border bg-surface" />
              <span className="h-3.5 w-3.5 rounded-full bg-accent" />
            </div>
          </div>

          {/* Mini Streak + Quote hero row */}
          <div className="grid flex-1 grid-cols-12 gap-2">
            <div
              className="col-span-5 flex flex-col justify-between rounded-[var(--radius-sm)] border border-border bg-surface p-2"
              style={{ backgroundImage: "var(--hero-glow)" }}
            >
              <div className="flex items-center gap-1">
                <Flame className="h-3 w-3 text-primary" strokeWidth={2} />
                <span className="font-num text-[14px] font-bold leading-none text-primary">12</span>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 w-10 rounded-full bg-text-muted/60" />
                <div className="h-1 w-8 rounded-full bg-text-faint/60" />
              </div>
            </div>

            <div className="col-span-7 flex flex-col justify-between rounded-[var(--radius-sm)] border border-border bg-surface p-2">
              <div className="space-y-1">
                <div className="h-1.5 w-4/5 rounded-full bg-text/75" />
                <div className="h-1.5 w-3/5 rounded-full bg-text-muted/60" />
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-accent" />
                  <span className="h-1.5 w-10 rounded-full bg-accent/75" />
                </div>
                <span className="rounded-[4px] bg-primary px-1.5 py-0.5 text-[8px] font-bold text-primary-fg">
                  Start
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
