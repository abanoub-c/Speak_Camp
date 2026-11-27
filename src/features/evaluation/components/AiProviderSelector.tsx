"use client";

import * as React from "react";
import { Cpu } from "lucide-react";
import type { ConfiguredAiProviders } from "@/lib/ai/models";
import { cn } from "@/lib/utils";
import type { AiProviderMode } from "@/types/domain";

export interface AiProviderSelectorProps {
  value: AiProviderMode;
  onChange: (mode: AiProviderMode) => void;
  configured: ConfiguredAiProviders;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

export function AiProviderSelector({
  value,
  onChange,
  configured,
  disabled = false,
  compact = false,
  className,
}: AiProviderSelectorProps) {
  const options: Array<{
    mode: AiProviderMode;
    label: string;
    hint: string;
    available: boolean;
  }> = [
    {
      mode: "auto",
      label: "Auto",
      hint: configured.deepgram
        ? "Deepgram Nova-3 STT + Gemini/Groq auto-failover"
        : "Auto-switches on quota",
      available: configured.gemini || configured.groq,
    },
    {
      mode: "gemini",
      label: "Gemini",
      hint: configured.gemini ? "Ready" : "Key missing",
      available: configured.gemini,
    },
    {
      mode: "groq",
      label: "Groq",
      hint: configured.groq ? "Whisper + Llama 70B" : "Key missing",
      available: configured.groq,
    },
  ];

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-text-muted">
        <Cpu className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        AI Engine:
      </span>
      <div
        role="radiogroup"
        aria-label="Choose AI evaluation provider"
        className="inline-flex rounded-[var(--radius-md)] border border-border bg-bg-subtle p-1"
      >
        {options.map((opt) => {
          const selected = value === opt.mode;
          return (
            <button
              key={opt.mode}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(opt.mode)}
              title={opt.hint}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] font-semibold transition-all focus-visible:outline-2 focus-visible:outline-focus",
                compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1 text-[12px]",
                selected
                  ? "bg-primary text-primary-fg shadow-card"
                  : "text-text-muted hover:text-text",
                !opt.available && !selected && "opacity-55",
              )}
            >
              <span>{opt.label}</span>
              {opt.mode !== "auto" && (
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    opt.available
                      ? selected
                        ? "bg-primary-fg"
                        : "bg-accent"
                      : "bg-text-faint",
                  )}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
      {value === "auto" && (configured.deepgram || configured.azure) && (
        <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
          {[configured.deepgram ? "Nova-3 STT" : null, configured.azure ? "Azure Phonemes" : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
    </div>
  );
}
