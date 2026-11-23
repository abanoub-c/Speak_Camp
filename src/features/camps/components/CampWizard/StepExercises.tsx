"use client";

import * as React from "react";
import { Check, Headphones, Repeat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { UPCOMING_EXERCISES } from "../../constants";
import type { CampWizardDraft } from "./types";

export interface StepExercisesProps {
  draft: CampWizardDraft;
  onChange: (patch: Partial<CampWizardDraft>) => void;
  exerciseError?: string;
}

export function StepExercises({ draft, onChange, exerciseError }: StepExercisesProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[22px] font-semibold leading-7 text-text">Choose your exercises</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          Pick one or both core speaking exercises. You will customize each one in the next step.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Shadowing */}
        <button
          type="button"
          aria-pressed={draft.enableShadowing}
          onClick={() => onChange({ enableShadowing: !draft.enableShadowing })}
          className={cn(
            "group relative flex flex-col rounded-[var(--radius-lg)] border p-5 text-left transition-all duration-150",
            draft.enableShadowing
              ? "border-primary bg-primary-soft/50"
              : "border-border bg-surface-2/40 hover:border-text-faint",
          )}
        >
          <div className="flex w-full items-start justify-between gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)]"
              style={{
                backgroundColor: "color-mix(in srgb, var(--m-shadow) 16%, transparent)",
                color: "var(--m-shadow)",
              }}
            >
              <Headphones className="h-5 w-5" aria-hidden="true" />
            </div>
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border transition-colors",
                draft.enableShadowing
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-border bg-surface text-transparent",
              )}
              aria-hidden="true"
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </span>
          </div>

          <h3 className="mt-4 text-[17px] font-semibold text-text">Shadowing</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
            Speak along with CEFR-graded YouTube videos or AI-generated 1-minute voices to build
            rhythm, intonation, and natural pronunciation.
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            <Badge>Pronunciation</Badge>
            <Badge>Rhythm</Badge>
          </div>
        </button>

        {/* Repeat Talk */}
        <button
          type="button"
          aria-pressed={draft.enableRepeatTalk}
          onClick={() => onChange({ enableRepeatTalk: !draft.enableRepeatTalk })}
          className={cn(
            "group relative flex flex-col rounded-[var(--radius-lg)] border p-5 text-left transition-all duration-150",
            draft.enableRepeatTalk
              ? "border-primary bg-primary-soft/50"
              : "border-border bg-surface-2/40 hover:border-text-faint",
          )}
        >
          <div className="flex w-full items-start justify-between gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)]"
              style={{
                backgroundColor: "color-mix(in srgb, var(--m-wpm) 16%, transparent)",
                color: "var(--m-wpm)",
              }}
            >
              <Repeat className="h-5 w-5" aria-hidden="true" />
            </div>
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border transition-colors",
                draft.enableRepeatTalk
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-border bg-surface text-transparent",
              )}
              aria-hidden="true"
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </span>
          </div>

          <h3 className="mt-4 text-[17px] font-semibold text-text">Repeat Talk (4/3/2)</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
            Speak on the same topic across shrinking timed rounds (e.g., 4 → 3 → 2 min) to push
            fluency, cut pauses, and lower filler words.
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            <Badge>Fluency (WPM)</Badge>
            <Badge>Fewer pauses</Badge>
          </div>
        </button>
      </div>

      {exerciseError && <p className="text-[13px] text-danger">{exerciseError}</p>}

      {/* Extensible upcoming exercise slots */}
      <div className="space-y-3 border-t border-border pt-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-faint">
          More exercise types (coming soon)
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {UPCOMING_EXERCISES.map((item) => (
            <div
              key={item.key}
              className="rounded-[var(--radius-md)] border border-dashed border-border bg-bg-subtle/60 p-3.5 opacity-70"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-text">{item.name}</span>
                <Badge className="h-5 px-2 text-[10px]">Soon</Badge>
              </div>
              <p className="mt-1 text-[12px] text-text-muted">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
