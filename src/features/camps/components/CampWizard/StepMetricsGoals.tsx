"use client";

import * as React from "react";
import { Check, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  METRIC_DEFINITIONS,
  type MetricDefinition,
  type TrackableMetricKey,
} from "../../constants";
import type { CampWizardDraft, WizardGoalDraft } from "./types";

export interface StepMetricsGoalsProps {
  draft: CampWizardDraft;
  onChange: (patch: Partial<CampWizardDraft>) => void;
  goalsError?: string;
}

export function StepMetricsGoals({ draft, onChange, goalsError }: StepMetricsGoalsProps) {
  const [showExtended, setShowExtended] = React.useState(() =>
    METRIC_DEFINITIONS.some(
      (m) => m.group === "extended" && draft.goals[m.key]?.enabled,
    ),
  );

  const coreMetrics = METRIC_DEFINITIONS.filter((m) => m.group === "core");
  const extendedMetrics = METRIC_DEFINITIONS.filter((m) => {
    if (m.group !== "extended") return false;
    if (m.exerciseAffinity === "shadowing" && !draft.enableShadowing) return false;
    if (m.exerciseAffinity === "repeat_talk" && !draft.enableRepeatTalk) return false;
    return true;
  });

  function updateGoal(key: TrackableMetricKey, patch: Partial<WizardGoalDraft>) {
    onChange({
      goals: {
        ...draft.goals,
        [key]: {
          ...draft.goals[key],
          ...patch,
        },
      },
    });
  }

  function applyRecommendedGoals() {
    const next = { ...draft.goals };
    for (const def of METRIC_DEFINITIONS) {
      if (def.group === "core") {
        next[def.key] = {
          metricKey: def.key,
          enabled: true,
          target: String(def.defaultTarget),
          direction: def.direction,
        };
      } else if (def.key === "shadow_minutes" && draft.enableShadowing) {
        next[def.key] = {
          metricKey: def.key,
          enabled: true,
          target: String(draft.shadowing.dailyMinutes),
          direction: def.direction,
        };
      } else if (def.key === "rt_wpm_gain" && draft.enableRepeatTalk) {
        next[def.key] = {
          metricKey: def.key,
          enabled: true,
          target: String(def.defaultTarget),
          direction: def.direction,
        };
      }
    }
    onChange({ goals: next });
  }

  function renderMetricRow(def: MetricDefinition) {
    const state = draft.goals[def.key];
    const dirSymbol = def.direction === "gte" ? "≥" : "≤";

    return (
      <div
        key={def.key}
        className={cn(
          "flex flex-col gap-3 rounded-[var(--radius-md)] border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between",
          state.enabled
            ? "border-border bg-surface-2/50"
            : "border-border/60 bg-surface opacity-75 hover:opacity-100",
        )}
      >
        <div className="flex min-w-0 items-start gap-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={state.enabled}
            aria-label={`Track ${def.label}`}
            onClick={() => updateGoal(def.key, { enabled: !state.enabled })}
            className={cn(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors",
              state.enabled
                ? "border-accent bg-accent text-primary-fg"
                : "border-border bg-surface text-transparent",
            )}
          >
            <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: def.cssVar }}
                aria-hidden="true"
              />
              <span className="text-[14px] font-semibold text-text">{def.label}</span>
            </div>
            <p className="mt-0.5 text-[12px] leading-snug text-text-muted">{def.description}</p>
          </div>
        </div>

        {state.enabled && (
          <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0">
            <span
              className="font-num inline-flex h-9 items-center rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 text-[13px] font-semibold text-text-muted"
              title={def.direction === "gte" ? "Higher is better" : "Lower is better"}
            >
              {dirSymbol}
            </span>
            <Input
              type="number"
              min={def.min}
              max={def.max}
              step={def.step}
              placeholder="Optional"
              value={state.target}
              onChange={(e) => updateGoal(def.key, { target: e.target.value })}
              className="font-num h-9 w-24 text-right"
              aria-label={`Target for ${def.label} (${def.unit})`}
            />
            <span className="w-12 text-[12px] font-medium text-text-muted">{def.unit}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold leading-7 text-text">
            Pick metrics & optional goals
          </h2>
          <p className="mt-1 text-[14px] text-text-muted">
            Check the metrics you want to watch during this camp. Leave a target blank to track
            without a goal.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={applyRecommendedGoals}
          iconLeft={<Sparkles className="h-3.5 w-3.5 text-primary" />}
        >
          Fill recommended targets
        </Button>
      </div>

      {/* Core metrics */}
      <div className="space-y-2.5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-faint">
          Core speaking metrics
        </p>
        <div className="space-y-2">{coreMetrics.map(renderMetricRow)}</div>
      </div>

      {/* Extended metrics */}
      <div className="space-y-2.5 border-t border-border pt-4">
        <button
          type="button"
          onClick={() => setShowExtended((v) => !v)}
          className="flex w-full items-center justify-between text-left"
          aria-expanded={showExtended}
        >
          <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-faint">
            Extended & exercise metrics ({extendedMetrics.length})
          </span>
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-text-muted">
            {showExtended ? "Hide" : "Show"}
            {showExtended ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {showExtended && (
          <div className="space-y-2 pt-1">{extendedMetrics.map(renderMetricRow)}</div>
        )}
      </div>

      {goalsError && <p className="text-[13px] text-danger">{goalsError}</p>}
    </div>
  );
}
