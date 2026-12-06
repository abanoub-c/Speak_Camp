"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LessonStepItem {
  id: string;
  label: string;
}

export const LESSON_STEPS: readonly LessonStepItem[] = [
  { id: "notice", label: "Notice" },
  { id: "try", label: "Try" },
  { id: "learn", label: "Learn" },
  { id: "practice", label: "Practice" },
  { id: "use", label: "Use it" },
] as const;

export interface LessonStepperProps {
  currentStep: number;
  completedSteps: ReadonlySet<number>;
  onSelectStep?: (stepIndex: number) => void;
  className?: string;
}

export function LessonStepper({
  currentStep,
  completedSteps,
  onSelectStep,
  className,
}: LessonStepperProps) {
  return (
    <nav aria-label="Lesson progress" className={cn("w-full", className)}>
      <ol className="flex flex-wrap items-center gap-2">
        {LESSON_STEPS.map((step, index) => {
          const isCurrent = index === currentStep;
          const isCompleted = completedSteps.has(index);
          const isClickable = Boolean(onSelectStep) && (isCompleted || index <= currentStep + 1);

          return (
            <li key={step.id} className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onSelectStep?.(index)}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  isCurrent &&
                    "border-primary bg-primary-soft text-primary",
                  !isCurrent &&
                    isCompleted &&
                    "border-accent/40 bg-accent-soft text-accent hover:border-accent",
                  !isCurrent &&
                    !isCompleted &&
                    "border-border bg-surface text-text-muted",
                  !isClickable && "cursor-default opacity-70",
                )}
              >
                <span
                  className={cn(
                    "flex h-4 w-4 items-center justify-center rounded-full text-[11px] font-bold tabular-nums",
                    isCurrent && "bg-primary text-primary-fg",
                    !isCurrent && isCompleted && "bg-accent text-primary-fg",
                    !isCurrent && !isCompleted && "bg-surface-2 text-text-muted",
                  )}
                >
                  {isCompleted && !isCurrent ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                <span>{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
