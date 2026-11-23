"use client";

import * as React from "react";
import { Headphones, Minus, Plus, Repeat, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { CEFR_LEVELS, type CefrLevel } from "@/types/domain";
import {
  REPEAT_TALK_CATEGORIES,
  REPEAT_TALK_PATTERN_PRESETS,
  REPEAT_TALK_PREP_CHOICES,
  REPEAT_TALK_TOPIC_MODE_OPTIONS,
  SHADOWING_CATEGORIES,
  SHADOWING_DAILY_MINUTES_PRESETS,
  SHADOWING_SOURCE_OPTIONS,
} from "../../constants";
import type { CampWizardDraft } from "./types";

const CEFR_VAR_MAP: Record<CefrLevel, string> = {
  A1: "var(--cefr-a1)",
  A2: "var(--cefr-a2)",
  B1: "var(--cefr-b1)",
  B2: "var(--cefr-b2)",
  C1: "var(--cefr-c1)",
  C2: "var(--cefr-c2)",
};

function patternsEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export interface StepExerciseSettingsProps {
  draft: CampWizardDraft;
  onChange: (patch: Partial<CampWizardDraft>) => void;
  settingsError?: string;
}

export function StepExerciseSettings({
  draft,
  onChange,
  settingsError,
}: StepExerciseSettingsProps) {
  const isPresetPattern = REPEAT_TALK_PATTERN_PRESETS.some((p) =>
    patternsEqual(p.pattern, draft.repeatTalk.pattern),
  );
  const [customMode, setCustomMode] = React.useState(!isPresetPattern);

  function updateShadowing(patch: Partial<CampWizardDraft["shadowing"]>) {
    onChange({ shadowing: { ...draft.shadowing, ...patch } });
  }

  function updateRepeatTalk(patch: Partial<CampWizardDraft["repeatTalk"]>) {
    onChange({ repeatTalk: { ...draft.repeatTalk, ...patch } });
  }

  function toggleShadowingLevel(level: CefrLevel) {
    const exists = draft.shadowing.levels.includes(level);
    if (exists) {
      if (draft.shadowing.levels.length === 1) return;
      updateShadowing({ levels: draft.shadowing.levels.filter((l) => l !== level) });
    } else {
      updateShadowing({ levels: [...draft.shadowing.levels, level] });
    }
  }

  function toggleShadowingCategory(cat: string) {
    const exists = draft.shadowing.categories.includes(cat);
    updateShadowing({
      categories: exists
        ? draft.shadowing.categories.filter((c) => c !== cat)
        : [...draft.shadowing.categories, cat],
    });
  }

  function toggleRepeatCategory(cat: string) {
    const exists = draft.repeatTalk.categoryIds.includes(cat);
    if (exists) {
      if (draft.repeatTalk.categoryIds.length === 1) return;
      updateRepeatTalk({ categoryIds: draft.repeatTalk.categoryIds.filter((c) => c !== cat) });
    } else {
      updateRepeatTalk({ categoryIds: [...draft.repeatTalk.categoryIds, cat] });
    }
  }

  function updatePatternRound(index: number, value: number) {
    const clamped = Math.max(0.5, Math.min(15, Math.round(value * 2) / 2));
    const next = draft.repeatTalk.pattern.slice();
    next[index] = clamped;
    updateRepeatTalk({ pattern: next });
  }

  function addPatternRound() {
    if (draft.repeatTalk.pattern.length >= 6) return;
    const last = draft.repeatTalk.pattern[draft.repeatTalk.pattern.length - 1] ?? 1;
    updateRepeatTalk({ pattern: [...draft.repeatTalk.pattern, Math.max(0.5, last - 0.5)] });
  }

  function removePatternRound(index: number) {
    if (draft.repeatTalk.pattern.length <= 2) return;
    updateRepeatTalk({ pattern: draft.repeatTalk.pattern.filter((_, i) => i !== index) });
  }

  const repeatTalkTotalMin = draft.repeatTalk.pattern.reduce((s, n) => s + n, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[22px] font-semibold leading-7 text-text">Configure exercise settings</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          Tailor daily minutes, levels, patterns, and topics to match your goals.
        </p>
      </div>

      {/* Shadowing settings */}
      {draft.enableShadowing && (
        <section
          aria-label="Shadowing settings"
          className="space-y-5 rounded-[var(--radius-lg)] border border-border bg-bg-subtle/60 p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)]"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--m-shadow) 16%, transparent)",
                  color: "var(--m-shadow)",
                }}
              >
                <Headphones className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[16px] font-semibold text-text">Shadowing</h3>
                <p className="text-[12px] text-text-muted">Daily imitation & prosody target</p>
              </div>
            </div>
            <Badge className="font-num">{draft.shadowing.dailyMinutes} min / day</Badge>
          </div>

          {/* Daily minutes */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="shadowing-minutes-slider">Daily target minutes</Label>
              <span className="font-num text-[14px] font-semibold text-text">
                {draft.shadowing.dailyMinutes} min
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SHADOWING_DAILY_MINUTES_PRESETS.map((min) => (
                <button
                  key={min}
                  type="button"
                  aria-pressed={draft.shadowing.dailyMinutes === min}
                  onClick={() => updateShadowing({ dailyMinutes: min })}
                  className={cn(
                    "font-num h-8 rounded-[var(--radius-sm)] border px-3 text-[12px] font-semibold transition-colors",
                    draft.shadowing.dailyMinutes === min
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface text-text-muted hover:text-text",
                  )}
                >
                  {min}m
                </button>
              ))}
            </div>
            <Slider
              id="shadowing-minutes-slider"
              min={5}
              max={90}
              step={5}
              value={draft.shadowing.dailyMinutes}
              onChange={(e) => updateShadowing({ dailyMinutes: Number(e.target.value) })}
              aria-label="Shadowing daily minutes"
            />
          </div>

          {/* CEFR levels */}
          <div className="space-y-2">
            <Label>Target CEFR level(s)</Label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Shadowing CEFR levels">
              {CEFR_LEVELS.map((level) => {
                const selected = draft.shadowing.levels.includes(level);
                const token = CEFR_VAR_MAP[level];
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleShadowingLevel(level)}
                    className={cn(
                      "h-9 min-w-[48px] rounded-[var(--radius-sm)] border px-3 text-[13px] font-semibold transition-all",
                      selected ? "border-transparent" : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                    style={
                      selected
                        ? {
                            backgroundColor: `color-mix(in srgb, ${token} 18%, transparent)`,
                            color: token,
                            borderColor: token,
                          }
                        : undefined
                    }
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Source */}
          <div className="space-y-2">
            <Label>Audio / video source</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {SHADOWING_SOURCE_OPTIONS.map((opt) => {
                const selected = draft.shadowing.source === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateShadowing({ source: opt.value })}
                    className={cn(
                      "rounded-[var(--radius-sm)] border p-3 text-left transition-colors",
                      selected
                        ? "border-primary bg-primary-soft/60 text-text"
                        : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                  >
                    <p className="text-[13px] font-semibold text-text">{opt.label}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-text-muted">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Categories */}
          <div className="space-y-2">
            <Label>Categories (optional)</Label>
            <div className="flex flex-wrap gap-1.5">
              {SHADOWING_CATEGORIES.map((cat) => {
                const selected = draft.shadowing.categories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleShadowingCategory(cat)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                      selected
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Repetitions per clip */}
          <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
            <div>
              <Label>Repetitions per clip</Label>
              <p className="text-[12px] text-text-muted">How many loops per video or AI clip</p>
            </div>
            <div className="inline-flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Decrease repetitions"
                disabled={draft.shadowing.repetitionsPerClip <= 1}
                onClick={() =>
                  updateShadowing({
                    repetitionsPerClip: Math.max(1, draft.shadowing.repetitionsPerClip - 1),
                  })
                }
              >
                <Minus className="h-4 w-4" />
              </Button>
              <span className="font-num w-8 text-center text-[16px] font-bold text-text">
                {draft.shadowing.repetitionsPerClip}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Increase repetitions"
                disabled={draft.shadowing.repetitionsPerClip >= 10}
                onClick={() =>
                  updateShadowing({
                    repetitionsPerClip: Math.min(10, draft.shadowing.repetitionsPerClip + 1),
                  })
                }
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Repeat Talk settings */}
      {draft.enableRepeatTalk && (
        <section
          aria-label="Repeat Talk settings"
          className="space-y-5 rounded-[var(--radius-lg)] border border-border bg-bg-subtle/60 p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)]"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--m-wpm) 16%, transparent)",
                  color: "var(--m-wpm)",
                }}
              >
                <Repeat className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[16px] font-semibold text-text">Repeat Talk</h3>
                <p className="text-[12px] text-text-muted">Decreasing-time fluency rounds</p>
              </div>
            </div>
            <Badge className="font-num">
              {draft.repeatTalk.pattern.join("/")} · {repeatTalkTotalMin}m
            </Badge>
          </div>

          {/* Round pattern */}
          <div className="space-y-2.5">
            <Label>Round pattern (minutes)</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {REPEAT_TALK_PATTERN_PRESETS.map((preset) => {
                const selected = !customMode && patternsEqual(draft.repeatTalk.pattern, preset.pattern);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setCustomMode(false);
                      updateRepeatTalk({ pattern: [...preset.pattern] });
                    }}
                    className={cn(
                      "rounded-[var(--radius-sm)] border p-3 text-left transition-colors",
                      selected
                        ? "border-primary bg-primary-soft/60"
                        : "border-border bg-surface hover:border-text-faint",
                    )}
                  >
                    <p className="font-num text-[14px] font-bold text-text">{preset.label}</p>
                    <p className="mt-0.5 text-[12px] text-text-muted">{preset.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setCustomMode((v) => !v)}
                className="text-[13px] font-semibold text-primary hover:underline"
              >
                {customMode ? "Hide custom round builder" : "Customize round durations…"}
              </button>
            </div>

            {customMode && (
              <div className="space-y-2.5 rounded-[var(--radius-sm)] border border-border bg-surface p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-text-muted">
                    Rounds ({draft.repeatTalk.pattern.length} / 6) · Total {repeatTalkTotalMin} min
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={draft.repeatTalk.pattern.length >= 6}
                    onClick={addPatternRound}
                    iconLeft={<Plus className="h-3.5 w-3.5" />}
                  >
                    Add round
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {draft.repeatTalk.pattern.map((minutes, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-surface-2 px-2 py-1"
                    >
                      <span className="text-[11px] font-semibold text-text-faint">
                        R{index + 1}
                      </span>
                      <Input
                        type="number"
                        step={0.5}
                        min={0.5}
                        max={15}
                        value={minutes}
                        onChange={(e) => {
                          const val = Number.parseFloat(e.target.value);
                          if (!Number.isNaN(val)) updatePatternRound(index, val);
                        }}
                        className="font-num h-7 w-16 px-2 text-center text-[13px]"
                        aria-label={`Round ${index + 1} minutes`}
                      />
                      <span className="text-[11px] text-text-muted">m</span>
                      {draft.repeatTalk.pattern.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removePatternRound(index)}
                          aria-label={`Remove round ${index + 1}`}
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

          {/* Categories */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Topic categories</Label>
              <span className="font-num text-[12px] text-text-muted">
                {draft.repeatTalk.categoryIds.length} selected
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REPEAT_TALK_CATEGORIES.map((cat) => {
                const selected = draft.repeatTalk.categoryIds.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleRepeatCategory(cat)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                      selected
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sessions per day & Prep time */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Sessions per day</Label>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((count) => (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={draft.repeatTalk.sessionsPerDay === count}
                    onClick={() => updateRepeatTalk({ sessionsPerDay: count })}
                    className={cn(
                      "font-num h-9 flex-1 rounded-[var(--radius-sm)] border text-[13px] font-semibold transition-colors",
                      draft.repeatTalk.sessionsPerDay === count
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                  >
                    {count}×
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Prep timer before Round 1</Label>
              <div className="flex gap-1.5">
                {REPEAT_TALK_PREP_CHOICES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={draft.repeatTalk.prepSeconds === opt.value}
                    onClick={() => updateRepeatTalk({ prepSeconds: opt.value })}
                    className={cn(
                      "h-9 flex-1 rounded-[var(--radius-sm)] border px-2 text-[12px] font-semibold transition-colors",
                      draft.repeatTalk.prepSeconds === opt.value
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                  >
                    {opt.value === 0 ? "0s" : `${opt.value}s`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Topic mode */}
          <div className="space-y-2">
            <Label>Topic selection mode</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {REPEAT_TALK_TOPIC_MODE_OPTIONS.map((opt) => {
                const selected = draft.repeatTalk.topicMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateRepeatTalk({ topicMode: opt.value })}
                    className={cn(
                      "rounded-[var(--radius-sm)] border p-3 text-left transition-colors",
                      selected
                        ? "border-primary bg-primary-soft/60"
                        : "border-border bg-surface hover:border-text-faint",
                    )}
                  >
                    <p className="text-[13px] font-semibold text-text">{opt.label}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-text-muted">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {settingsError && <p className="text-[13px] text-danger">{settingsError}</p>}
    </div>
  );
}
