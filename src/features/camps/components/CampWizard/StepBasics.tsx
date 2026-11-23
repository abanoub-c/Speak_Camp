"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CAMP_COLORS, CAMP_EMOJIS } from "../../constants";
import type { CampWizardDraft } from "./types";

const NAME_SUGGESTIONS = [
  "Fluency Sprint",
  "30-Day Shadowing Camp",
  "Zero Fillers Challenge",
  "Job Interview Prep",
] as const;

export interface StepBasicsProps {
  draft: CampWizardDraft;
  onChange: (patch: Partial<CampWizardDraft>) => void;
  nameError?: string;
}

export function StepBasics({ draft, onChange, nameError }: StepBasicsProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[22px] font-semibold leading-7 text-text">Name your camp</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          Give this speaking sprint a clear identity and intention.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="camp-name">Camp name</Label>
        <Input
          id="camp-name"
          value={draft.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="e.g. Fluency Sprint"
          maxLength={80}
          autoFocus
          aria-invalid={Boolean(nameError)}
        />
        {nameError && <p className="text-[13px] text-danger">{nameError}</p>}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {NAME_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onChange({ name: suggestion })}
              className="rounded-full border border-border bg-surface-2 px-2.5 py-1 text-[12px] font-medium text-text-muted transition-colors hover:border-primary/50 hover:text-text"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        <Label>Camp icon</Label>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-12" role="group" aria-label="Camp emoji">
          {CAMP_EMOJIS.map((emoji) => {
            const selected = draft.emoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                aria-pressed={selected}
                aria-label={`Select emoji ${emoji}`}
                onClick={() => onChange({ emoji })}
                className={cn(
                  "flex h-11 items-center justify-center rounded-[var(--radius-sm)] border text-[20px] transition-all duration-150",
                  selected
                    ? "border-primary bg-primary-soft scale-[1.04]"
                    : "border-border bg-surface-2 hover:border-text-faint",
                )}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <Label>Accent color</Label>
        <div className="flex flex-wrap gap-2.5" role="group" aria-label="Camp cover color">
          {CAMP_COLORS.map((color) => {
            const selected = draft.color === color.key;
            return (
              <button
                key={color.key}
                type="button"
                aria-pressed={selected}
                aria-label={`${color.label} accent color`}
                onClick={() => onChange({ color: color.key })}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors duration-150",
                  selected
                    ? "border-text bg-surface-2 text-text"
                    : "border-border bg-surface text-text-muted hover:border-text-faint hover:text-text",
                )}
              >
                <span
                  className="flex h-4 w-4 items-center justify-center rounded-full"
                  style={{ backgroundColor: color.cssVar }}
                  aria-hidden="true"
                >
                  {selected && <Check className="h-2.5 w-2.5 text-bg stroke-[3]" />}
                </span>
                {color.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="camp-description">Intention / notes (optional)</Label>
          <span className="font-num text-[12px] text-text-faint">
            {draft.description.length} / 300
          </span>
        </div>
        <Textarea
          id="camp-description"
          value={draft.description}
          onChange={(e) => onChange({ description: e.target.value.slice(0, 300) })}
          placeholder="What do you want to feel or achieve by the end of this camp?"
          maxLength={300}
          rows={3}
        />
      </div>
    </div>
  );
}
