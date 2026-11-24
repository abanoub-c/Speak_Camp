"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/sonner";
import { updateSessionComfortAction } from "@/features/evaluation/actions";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";

const COMFORT_OPTIONS = [
  { value: 1, emoji: "😣", label: "Very tense" },
  { value: 2, emoji: "😕", label: "A bit tense" },
  { value: 3, emoji: "😐", label: "Neutral" },
  { value: 4, emoji: "🙂", label: "Comfortable" },
  { value: 5, emoji: "😄", label: "Super confident" },
] as const;

export interface ComfortPickerProps {
  sessionId: string;
  initialValue: number | null;
  onChange?: (score: number) => void;
  className?: string;
}

export function ComfortPicker({
  sessionId,
  initialValue,
  onChange,
  className,
}: ComfortPickerProps) {
  const [selected, setSelected] = React.useState<number | null>(initialValue);
  const [saving, setSaving] = React.useState(false);

  async function handleSelect(score: number) {
    const previous = selected;
    setSelected(score);
    setSaving(true);

    const result = await updateSessionComfortAction({ sessionId, comfortScore: score });
    setSaving(false);

    if (!result.success) {
      setSelected(previous);
      toast.error(result.error ?? "Could not save your comfort score.");
      return;
    }

    onChange?.(score);
    toast.success(`Comfort score saved (${score} / 5).`);
    if (result.gamification) {
      useCelebrationStore.getState().triggerReward(result.gamification);
    }
  }

  return (
    <Card className={cn("p-5 sm:p-6", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-semibold text-text">How comfortable did you feel?</h2>
          <p className="mt-0.5 text-[13px] text-text-muted">
            Self-check tracked on your Progress page alongside fluency metrics.
          </p>
        </div>
        {selected !== null && (
          <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {selected} / 5{saving ? " · Saving…" : ""}
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Speaking comfort score from 1 to 5"
        className="mt-4 grid grid-cols-5 gap-2 sm:gap-3"
      >
        {COMFORT_OPTIONS.map((option) => {
          const isSelected = selected === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${option.value} out of 5: ${option.label}`}
              disabled={saving}
              onClick={() => void handleSelect(option.value)}
              className={cn(
                "flex flex-col items-center justify-center gap-1.5 rounded-[var(--radius-md)] border px-2 py-3 text-center transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                isSelected
                  ? "border-primary bg-primary-soft shadow-card"
                  : "border-border bg-bg-subtle hover:border-text-faint hover:bg-surface-2",
              )}
            >
              <span className="text-[28px] leading-none sm:text-[32px]" aria-hidden="true">
                {option.emoji}
              </span>
              <span
                className={cn(
                  "font-num text-[12px] font-bold",
                  isSelected ? "text-primary" : "text-text",
                )}
              >
                {option.value}
              </span>
              <span className="hidden text-[11px] font-medium leading-tight text-text-muted sm:block">
                {option.label}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
