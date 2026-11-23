"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { countPracticeDays } from "@/lib/date/camp-days";
import { cn } from "@/lib/utils";
import type { CampWithDetails, CefrLevel } from "@/types/domain";
import { createCamp, updateCamp } from "../../actions";
import { createCampSchema, repeatTalkSettingsSchema, shadowingSettingsSchema } from "../../schemas";
import { CampWizardSummary } from "./CampWizardSummary";
import { StepBasics } from "./StepBasics";
import { StepDuration } from "./StepDuration";
import { StepExerciseSettings } from "./StepExerciseSettings";
import { StepExercises } from "./StepExercises";
import { StepMetricsGoals } from "./StepMetricsGoals";
import {
  campToWizardDraft,
  createInitialWizardDraft,
  wizardDraftToPayload,
  type CampWizardDraft,
} from "./types";

const STEPS = [
  { id: 1, title: "Basics" },
  { id: 2, title: "Duration" },
  { id: 3, title: "Exercises" },
  { id: 4, title: "Settings" },
  { id: 5, title: "Metrics & Goals" },
] as const;

export interface CampWizardProps {
  mode: "create" | "edit";
  localToday: string;
  defaultCefrLevel: CefrLevel;
  defaultReminderTime: string | null;
  existingCamp?: CampWithDetails;
}

export function CampWizard({
  mode,
  localToday,
  defaultCefrLevel,
  defaultReminderTime,
  existingCamp,
}: CampWizardProps) {
  const router = useRouter();
  const [step, setStep] = React.useState(1);
  const [stepError, setStepError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [draft, setDraft] = React.useState<CampWizardDraft>(() =>
    mode === "edit" && existingCamp
      ? campToWizardDraft(existingCamp, defaultCefrLevel)
      : createInitialWizardDraft({
          localToday,
          defaultCefrLevel,
          defaultReminderTime,
        }),
  );

  function updateDraft(patch: Partial<CampWizardDraft>) {
    setStepError(null);
    setDraft((prev) => ({ ...prev, ...patch }));
  }

  function validateStep(currentStep: number): string | null {
    if (currentStep === 1) {
      if (draft.name.trim().length < 2) {
        return "Give your camp a name (at least 2 characters).";
      }
      if (draft.name.trim().length > 80) {
        return "Camp name must be 80 characters or fewer.";
      }
      return null;
    }

    if (currentStep === 2) {
      if (draft.endDate < draft.startDate) {
        return "End date must be on or after the start date.";
      }
      if (draft.practiceWeekdays.length === 0) {
        return "Select at least one practice weekday.";
      }
      const practiceDays = countPracticeDays(
        draft.startDate,
        draft.endDate,
        draft.practiceWeekdays,
      );
      if (practiceDays < 1 || practiceDays > 365) {
        return "Schedule must include between 1 and 365 practice days.";
      }
      return null;
    }

    if (currentStep === 3) {
      if (!draft.enableShadowing && !draft.enableRepeatTalk) {
        return "Choose at least one exercise for your camp.";
      }
      return null;
    }

    if (currentStep === 4) {
      if (draft.enableShadowing) {
        const res = shadowingSettingsSchema.safeParse(draft.shadowing);
        if (!res.success) {
          return res.error.issues[0]?.message ?? "Check your Shadowing settings.";
        }
      }
      if (draft.enableRepeatTalk) {
        const res = repeatTalkSettingsSchema.safeParse(draft.repeatTalk);
        if (!res.success) {
          return res.error.issues[0]?.message ?? "Check your Repeat Talk settings.";
        }
      }
      return null;
    }

    if (currentStep === 5) {
      const payload = wizardDraftToPayload(draft);
      const parsed = createCampSchema.safeParse(payload);
      if (!parsed.success) {
        return parsed.error.issues[0]?.message ?? "Check your metric goals.";
      }
      return null;
    }

    return null;
  }

  function handleNext() {
    const err = validateStep(step);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);
    setStep((s) => Math.min(STEPS.length, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleBack() {
    setStepError(null);
    setStep((s) => Math.max(1, s - 1));
  }

  function handleJumpToStep(targetStep: number) {
    if (targetStep === step) return;
    if (targetStep < step) {
      setStepError(null);
      setStep(targetStep);
      return;
    }
    // Validate all intermediate steps when jumping forward
    for (let s = step; s < targetStep; s++) {
      const err = validateStep(s);
      if (err) {
        setStep(s);
        setStepError(err);
        return;
      }
    }
    setStepError(null);
    setStep(targetStep);
  }

  async function handleSubmit() {
    const err = validateStep(5);
    if (err) {
      setStepError(err);
      return;
    }

    setSubmitting(true);
    setStepError(null);

    try {
      const payload = wizardDraftToPayload(draft);
      const result =
        mode === "edit" && existingCamp
          ? await updateCamp(existingCamp.id, payload)
          : await createCamp(payload);

      if (!result.ok) {
        setStepError(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(mode === "edit" ? "Camp updated!" : "Camp created — ready to practice!");
      router.push(`/camps/${result.data.campId}`);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  const backHref = mode === "edit" && existingCamp ? `/camps/${existingCamp.id}` : "/camps";

  return (
    <div className="mx-auto max-w-[1120px] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {mode === "edit" ? "Back to camp" : "Back to camps"}
          </Link>
          <h1 className="mt-1 text-[28px] font-bold leading-tight text-text sm:text-[30px]">
            {mode === "edit" ? `Edit ${existingCamp?.name ?? "camp"}` : "Create a new camp"}
          </h1>
        </div>
        <span className="font-num text-[13px] font-semibold text-text-muted">
          Step {step} of {STEPS.length}
        </span>
      </div>

      {/* Step Indicator */}
      <nav aria-label="Camp wizard steps">
        <ol className="grid grid-cols-5 gap-2">
          {STEPS.map((item) => {
            const isCurrent = item.id === step;
            const isCompleted = item.id < step;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleJumpToStep(item.id)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 text-left transition-colors sm:px-3",
                    isCurrent
                      ? "border-primary bg-primary-soft/60 text-text"
                      : isCompleted
                        ? "border-accent/40 bg-accent-soft/40 text-text hover:border-accent"
                        : "border-border bg-surface text-text-muted hover:text-text",
                  )}
                >
                  <span
                    className={cn(
                      "font-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
                      isCurrent
                        ? "bg-primary text-primary-fg"
                        : isCompleted
                          ? "bg-accent text-primary-fg"
                          : "bg-surface-2 text-text-muted",
                    )}
                  >
                    {isCompleted ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : item.id}
                  </span>
                  <span className="hidden truncate text-[13px] font-semibold sm:inline">
                    {item.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Main 2-column layout: 720px wizard card + sticky Live Summary sidebar */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,720px)_minmax(280px,1fr)] lg:items-start">
        <Card className="p-5 sm:p-7">
          {step === 1 && (
            <StepBasics
              draft={draft}
              onChange={updateDraft}
              nameError={stepError ?? undefined}
            />
          )}
          {step === 2 && (
            <StepDuration
              draft={draft}
              localToday={localToday}
              onChange={updateDraft}
              scheduleError={stepError ?? undefined}
            />
          )}
          {step === 3 && (
            <StepExercises
              draft={draft}
              onChange={updateDraft}
              exerciseError={stepError ?? undefined}
            />
          )}
          {step === 4 && (
            <StepExerciseSettings
              draft={draft}
              onChange={updateDraft}
              settingsError={stepError ?? undefined}
            />
          )}
          {step === 5 && (
            <StepMetricsGoals
              draft={draft}
              onChange={updateDraft}
              goalsError={stepError ?? undefined}
            />
          )}

          {/* Footer navigation */}
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5">
            {step > 1 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={handleBack}
                disabled={submitting}
                iconLeft={<ArrowLeft className="h-4 w-4" />}
              >
                Back
              </Button>
            ) : (
              <Button type="button" variant="ghost" asChild>
                <Link href={backHref}>Cancel</Link>
              </Button>
            )}

            {step < STEPS.length ? (
              <Button type="button" onClick={handleNext}>
                Next: {STEPS[step]?.title}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                loading={submitting}
                onClick={handleSubmit}
                iconLeft={<Sparkles className="h-4 w-4" />}
              >
                {mode === "edit" ? "Save camp changes" : "Create camp"}
              </Button>
            )}
          </div>
        </Card>

        <aside className="lg:sticky lg:top-24">
          <CampWizardSummary draft={draft} localToday={localToday} />
        </aside>
      </div>
    </div>
  );
}
