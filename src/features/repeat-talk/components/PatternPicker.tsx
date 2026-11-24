"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REPEAT_TALK_PATTERN_PRESETS } from "@/features/camps/constants";
import { cn } from "@/lib/utils";
import {
  clampCustomRoundMinutes,
  findMatchingPatternPreset,
  getPatternTotalMinutes,
  patternsEqual,
} from "../lib/patterns";

export interface PatternPickerProps {
  value: number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

export function PatternPicker({
  value,
  onChange,
  disabled = false,
  compact = false,
  className,
}: PatternPickerProps) {
  const isPreset = Boolean(findMatchingPatternPreset(value));
  const [customOpen, setCustomOpen] = React.useState(!isPreset);

  const totalMinutes = getPatternTotalMinutes(value);

  function updateRound(index: number, raw: number) {
    const next = value.slice();
    next[index] = clampCustomRoundMinutes(raw);
    onChange(next);
  }

  function addRound() {
    if (value.length >= 6) return;
    const last = value[value.length - 1] ?? 1;
    onChange([...value, Math.max(0.5, clampCustomRoundMinutes(last - 0.5))]);
  }

  function removeRound(index: number) {
    if (value.length <= 2) return;
    onChange(value.filter((_, i) => i !== index));
  }

  return (
    <div className={cn("space-y-2.5", className)}>
      <div
        className={cn(
          "grid gap-2",
          compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4",
        )}
      >
        {REPEAT_TALK_PATTERN_PRESETS.map((preset) => {
          const selected = !customOpen && patternsEqual(value, preset.pattern);
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => {
                setCustomOpen(false);
                onChange([...preset.pattern]);
              }}
              className={cn(
                "rounded-[var(--radius-md)] border p-3 text-left transition-colors disabled:opacity-50",
                selected
                  ? "border-primary bg-primary-soft/60"
                  : "border-border bg-bg-subtle hover:border-text-faint",
              )}
            >
              <p className="font-num text-[15px] font-bold text-text">{preset.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-text-muted">{preset.description}</p>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setCustomOpen((v) => !v)}
          className="text-[12px] font-semibold text-primary hover:underline disabled:opacity-50"
        >
          {customOpen ? "Hide custom pattern builder" : "Custom round durations…"}
        </button>
        <span className="font-num text-[12px] text-text-muted">
          {value.length} rounds · {totalMinutes} min total
        </span>
      </div>

      {customOpen && (
        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-text-muted">
              Custom rounds (2–6 rounds, 0.5–15 min each)
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled || value.length >= 6}
              onClick={addRound}
              iconLeft={<Plus className="h-3.5 w-3.5" />}
            >
              Add round
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {value.map((minutes, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 py-1.5"
              >
                <span className="text-[11px] font-semibold text-text-faint">R{idx + 1}</span>
                <Input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={15}
                  disabled={disabled}
                  value={minutes}
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    if (!Number.isNaN(parsed)) updateRound(idx, parsed);
                  }}
                  aria-label={`Round ${idx + 1} duration in minutes`}
                  className="font-num h-7 w-16 px-2 text-center text-[13px]"
                />
                <span className="text-[11px] text-text-muted">m</span>
                {value.length > 2 && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeRound(idx)}
                    aria-label={`Remove round ${idx + 1}`}
                    className="p-0.5 text-text-faint hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
