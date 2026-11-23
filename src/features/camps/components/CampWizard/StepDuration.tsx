"use client";

import * as React from "react";
import { Calendar, Clock, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  calculateEndDateFromDays,
  countPracticeDays,
  diffCalendarDays,
  formatDateRangeLabel,
  formatWeekdaysSummary,
  getInitialCampStatus,
} from "@/lib/date/camp-days";
import { cn } from "@/lib/utils";
import { DURATION_PRESETS, WEEKDAY_LABELS } from "../../constants";
import type { CampWizardDraft } from "./types";

export interface StepDurationProps {
  draft: CampWizardDraft;
  localToday: string;
  onChange: (patch: Partial<CampWizardDraft>) => void;
  scheduleError?: string;
}

export function StepDuration({ draft, localToday, onChange, scheduleError }: StepDurationProps) {
  const calendarSpan = Math.max(1, diffCalendarDays(draft.startDate, draft.endDate) + 1);
  const previewStatus = getInitialCampStatus(draft.startDate, draft.endDate, localToday);

  function handleNumDaysChange(rawDays: number) {
    const safeDays = Math.max(1, Math.min(365, Math.floor(rawDays || 1)));
    const nextEnd = calculateEndDateFromDays(draft.startDate, safeDays, draft.practiceWeekdays);
    onChange({ numDays: safeDays, endDate: nextEnd });
  }

  function handleStartDateChange(nextStart: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextStart)) return;
    const nextEnd = calculateEndDateFromDays(nextStart, draft.numDays, draft.practiceWeekdays);
    onChange({ startDate: nextStart, endDate: nextEnd });
  }

  function handleEndDateChange(nextEnd: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextEnd)) return;
    if (nextEnd < draft.startDate) {
      onChange({ endDate: nextEnd });
      return;
    }
    const nextDays = Math.max(
      1,
      Math.min(365, countPracticeDays(draft.startDate, nextEnd, draft.practiceWeekdays)),
    );
    onChange({ endDate: nextEnd, numDays: nextDays });
  }

  function handleWeekdaysUpdate(nextWeekdays: number[]) {
    if (nextWeekdays.length === 0) return;
    const sorted = Array.from(new Set(nextWeekdays)).sort((a, b) => a - b);
    const nextEnd = calculateEndDateFromDays(draft.startDate, draft.numDays, sorted);
    onChange({ practiceWeekdays: sorted, endDate: nextEnd });
  }

  function toggleWeekday(day: number) {
    const exists = draft.practiceWeekdays.includes(day);
    if (exists) {
      if (draft.practiceWeekdays.length === 1) return; // keep at least 1 weekday
      handleWeekdaysUpdate(draft.practiceWeekdays.filter((d) => d !== day));
    } else {
      handleWeekdaysUpdate([...draft.practiceWeekdays, day]);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[22px] font-semibold leading-7 text-text">Set duration & schedule</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          Choose a practice length or pick exact dates — both stay automatically in sync.
        </p>
      </div>

      {/* Quick duration presets + custom numeric days */}
      <div className="space-y-3">
        <Label htmlFor="camp-num-days">Practice days</Label>
        <div className="flex flex-wrap gap-2">
          {DURATION_PRESETS.map((days) => {
            const active = draft.numDays === days;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={active}
                onClick={() => handleNumDaysChange(days)}
                className={cn(
                  "font-num h-9 rounded-[var(--radius-sm)] border px-3.5 text-[13px] font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface-2 text-text-muted hover:text-text",
                )}
              >
                {days} days
              </button>
            );
          })}
          <div className="flex items-center gap-2">
            <Input
              id="camp-num-days"
              type="number"
              min={1}
              max={365}
              value={draft.numDays}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                if (!Number.isNaN(parsed)) {
                  handleNumDaysChange(parsed);
                }
              }}
              className="font-num h-9 w-24 text-center"
              aria-label="Custom number of practice days"
            />
          </div>
        </div>
      </div>

      {/* Start & End Date */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="camp-start-date">Start date</Label>
          <Input
            id="camp-start-date"
            type="date"
            value={draft.startDate}
            onChange={(e) => handleStartDateChange(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="camp-end-date">End date</Label>
          <Input
            id="camp-end-date"
            type="date"
            min={draft.startDate}
            value={draft.endDate}
            onChange={(e) => handleEndDateChange(e.target.value)}
          />
        </div>
      </div>

      {/* Practice weekdays */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Practice weekdays</Label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleWeekdaysUpdate([0, 1, 2, 3, 4, 5, 6])}
              className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-text-muted hover:text-text"
            >
              Every day
            </button>
            <button
              type="button"
              onClick={() => handleWeekdaysUpdate([1, 2, 3, 4, 5])}
              className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-text-muted hover:text-text"
            >
              Weekdays
            </button>
            <button
              type="button"
              onClick={() => handleWeekdaysUpdate([0, 1, 2, 3, 4, 6])}
              className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-text-muted hover:text-text"
            >
              Skip Fridays
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2" role="group" aria-label="Practice weekdays">
          {WEEKDAY_LABELS.map((wd) => {
            const active = draft.practiceWeekdays.includes(wd.value);
            return (
              <button
                key={wd.value}
                type="button"
                aria-pressed={active}
                onClick={() => toggleWeekday(wd.value)}
                className={cn(
                  "flex h-11 flex-col items-center justify-center rounded-[var(--radius-sm)] border text-[13px] font-semibold transition-colors",
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border bg-surface-2 text-text-faint hover:text-text-muted",
                )}
              >
                {wd.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reminder time */}
      <div className="space-y-2">
        <Label htmlFor="camp-reminder-time" className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
          Daily camp reminder (optional)
        </Label>
        <div className="flex items-center gap-3">
          <Input
            id="camp-reminder-time"
            type="time"
            value={draft.reminderTime}
            onChange={(e) => onChange({ reminderTime: e.target.value })}
            className="w-40"
          />
          {draft.reminderTime && (
            <button
              type="button"
              onClick={() => onChange({ reminderTime: "" })}
              className="text-[13px] font-medium text-text-muted hover:text-text"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Live schedule readout */}
      <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <Calendar className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="font-semibold text-text">
            {formatDateRangeLabel(draft.startDate, draft.endDate)}
          </span>
          <Badge variant={previewStatus === "active" ? "green" : "info"}>
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {previewStatus === "active"
              ? "Starts immediately (Active)"
              : previewStatus === "scheduled"
                ? "Scheduled for future start"
                : "Past date range"}
          </Badge>
        </div>
        <p className="mt-1.5 text-[13px] text-text-muted">
          <span className="font-num font-semibold text-text">{draft.numDays}</span> practice days (
          {formatWeekdaysSummary(draft.practiceWeekdays)})
          {calendarSpan !== draft.numDays && (
            <>
              {" "}
              across <span className="font-num font-semibold text-text">{calendarSpan}</span>{" "}
              calendar days
            </>
          )}
          .
        </p>
      </div>

      {scheduleError && <p className="text-[13px] text-danger">{scheduleError}</p>}
    </div>
  );
}
