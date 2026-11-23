"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Clock, Compass, Globe, Sparkles, User } from "lucide-react";
import { toast } from "sonner";
import { LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  detectBrowserTimezone,
  formatLocalFullDate,
  getLocalGreeting,
  getSupportedTimezones,
} from "@/lib/date/tz";
import {
  CEFR_LEVEL_META,
  CEFR_LEVELS,
  DAILY_GOAL_OPTIONS,
  type CefrLevel,
} from "@/types/domain";
import { completeOnboarding } from "../actions";
import { onboardingSchema } from "../schemas";

export interface OnboardingWizardProps {
  initialName: string;
  initialLevel?: CefrLevel;
  initialDailyGoal?: number;
  initialTimezone?: string;
  initialReminderTime?: string;
}

const GOAL_META: Record<(typeof DAILY_GOAL_OPTIONS)[number], { title: string; subtitle: string }> = {
  5: { title: "5 min", subtitle: "Quick daily spark" },
  10: { title: "10 min", subtitle: "Steady warm-up" },
  15: { title: "15 min", subtitle: "Recommended habit" },
  20: { title: "20 min", subtitle: "Focused builder" },
  30: { title: "30 min", subtitle: "Intensive camp" },
};

const STEPS = [
  { id: 1, title: "Your name", icon: User },
  { id: 2, title: "English level", icon: Compass },
  { id: 3, title: "Daily goal", icon: Clock },
  { id: 4, title: "Timezone & reminder", icon: Globe },
] as const;

export function OnboardingWizard({
  initialName,
  initialLevel = "B1",
  initialDailyGoal = 15,
  initialTimezone = "UTC",
  initialReminderTime = "20:00",
}: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = React.useState(1);
  const [displayName, setDisplayName] = React.useState(initialName);
  const [cefrLevel, setCefrLevel] = React.useState<CefrLevel>(initialLevel);
  const [dailyGoalMinutes, setDailyGoalMinutes] = React.useState<number>(initialDailyGoal);
  const [timezone, setTimezone] = React.useState<string>(initialTimezone);
  const [reminderTime, setReminderTime] = React.useState<string>(initialReminderTime);
  const [timezones, setTimezones] = React.useState<string[]>([initialTimezone || "UTC"]);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    const supported = getSupportedTimezones();
    setTimezones(supported);
    if (!initialTimezone || initialTimezone === "UTC") {
      setTimezone(detectBrowserTimezone());
    }
  }, [initialTimezone]);

  const previewGreeting = React.useMemo(
    () => getLocalGreeting(timezone, displayName),
    [timezone, displayName],
  );
  const previewDate = React.useMemo(() => formatLocalFullDate(timezone), [timezone]);

  function handleNext() {
    setError(null);
    if (step === 1 && !displayName.trim()) {
      setError("Please enter your name so we can greet you properly.");
      return;
    }
    if (step < 4) {
      setStep((s) => s + 1);
    }
  }

  function handleBack() {
    setError(null);
    setStep((s) => Math.max(1, s - 1));
  }

  async function handleFinish(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = onboardingSchema.safeParse({
      displayName,
      cefrLevel,
      dailyGoalMinutes,
      timezone,
      reminderTime,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please review your answers.");
      return;
    }

    setSubmitting(true);
    const result = await completeOnboarding({
      displayName: parsed.data.displayName,
      cefrLevel: parsed.data.cefrLevel,
      dailyGoalMinutes: parsed.data.dailyGoalMinutes,
      timezone: parsed.data.timezone,
      reminderTime: parsed.data.reminderTime,
    });

    if (!result.ok) {
      setError(result.error);
      setSubmitting(false);
      return;
    }

    toast.success("You're all set! Welcome to SpeakCamp.");
    router.push(result.data.redirectTo);
    router.refresh();
  }

  return (
    <Card variant="hero" className="w-full max-w-[620px]">
      {/* Step indicator */}
      <div className="mb-6 space-y-3">
        <div className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
          <span>
            Step {step} of {STEPS.length}
          </span>
          <span className="text-primary">{STEPS[step - 1]?.title ?? ""}</span>
        </div>

        <div className="grid grid-cols-4 gap-2" aria-label="Onboarding progress">
          {STEPS.map((s) => {
            const active = s.id === step;
            const completed = s.id < step;
            return (
              <div
                key={s.id}
                className={cn(
                  "h-1.5 rounded-full transition-colors duration-200",
                  completed && "bg-accent",
                  active && "bg-primary",
                  !active && !completed && "bg-ring-track",
                )}
              />
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-[var(--radius-sm)] border border-danger/35 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleFinish}>
        {step === 1 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-[26px] font-bold leading-tight text-text">
                What should we call you?
              </h1>
              <p className="text-[14px] text-text-muted">
                We&apos;ll use this for your daily greeting and camp progress.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="onboarding-name">Display name</Label>
              <Input
                id="onboarding-name"
                type="text"
                autoFocus
                autoComplete="name"
                placeholder="e.g. Abanob"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleNext();
                  }
                }}
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-[26px] font-bold leading-tight text-text">
                What&apos;s your current English level?
              </h1>
              <p className="text-[14px] text-text-muted">
                Pick the closest fit — you can change this anytime in Profile.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="CEFR level">
              {CEFR_LEVELS.map((lvl) => {
                const meta = CEFR_LEVEL_META[lvl];
                const selected = cefrLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setCefrLevel(lvl)}
                    className={cn(
                      "flex flex-col items-start gap-1.5 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors duration-150 cursor-pointer",
                      selected
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-surface-2 hover:border-text-faint",
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <LevelBadge level={lvl} />
                        <span className="text-[14px] font-semibold text-text">{meta.label}</span>
                      </div>
                      {selected && (
                        <Check className="h-4 w-4 text-primary" strokeWidth={2.25} aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-[12px] leading-4 text-text-muted">{meta.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-[26px] font-bold leading-tight text-text">
                Set your daily practice goal
              </h1>
              <p className="text-[14px] text-text-muted">
                Small, consistent speaking sessions beat rare marathons.
              </p>
            </div>

            <div
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              role="radiogroup"
              aria-label="Daily goal minutes"
            >
              {DAILY_GOAL_OPTIONS.map((minutes) => {
                const meta = GOAL_META[minutes];
                const selected = dailyGoalMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDailyGoalMinutes(minutes)}
                    className={cn(
                      "flex flex-col items-start gap-1 rounded-[var(--radius-md)] border p-4 text-left transition-colors duration-150 cursor-pointer",
                      selected
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-surface-2 hover:border-text-faint",
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-num text-[24px] font-bold leading-none text-text">
                        {meta.title}
                      </span>
                      {selected && (
                        <Check className="h-4 w-4 text-primary" strokeWidth={2.25} aria-hidden="true" />
                      )}
                    </div>
                    <span className="text-[12px] text-text-muted">{meta.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-[26px] font-bold leading-tight text-text">
                Timezone &amp; daily reminder
              </h1>
              <p className="text-[14px] text-text-muted">
                Streaks, camp days, and greetings always follow your local clock.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="onboarding-timezone">Timezone</Label>
                  <button
                    type="button"
                    onClick={() => setTimezone(detectBrowserTimezone())}
                    className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    Auto-detect
                  </button>
                </div>
                <Select
                  id="onboarding-timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {!timezones.includes(timezone) && <option value={timezone}>{timezone}</option>}
                  {timezones.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onboarding-reminder">Daily reminder time (optional)</Label>
                <Input
                  id="onboarding-reminder"
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                />
                <p className="text-[12px] text-text-muted">
                  We&apos;ll use this when daily reminders are enabled.
                </p>
              </div>

              <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                  Live top bar preview
                </p>
                <p className="mt-1.5 text-[17px] font-bold text-text">{previewGreeting}</p>
                <p className="text-[13px] text-text-muted">{previewDate}</p>
              </div>
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              onClick={handleBack}
              iconLeft={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} />}
            >
              Back
            </Button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleNext}
              className="min-w-[140px]"
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              iconLeft={<Sparkles className="h-4 w-4" strokeWidth={1.75} />}
            >
              Enter SpeakCamp
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
