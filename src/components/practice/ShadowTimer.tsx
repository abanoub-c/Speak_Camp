"use client";

import * as React from "react";
import { Check, CheckCircle2, Cloud, Pause, Play, Repeat, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { autosaveShadowingProgressAction } from "@/features/shadowing/actions";
import { formatClockTime } from "@/features/shadowing/lib/youtube";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";
import { useShadowTimerStore } from "@/stores/shadow-timer-store";

const AUTOSAVE_INTERVAL_SECONDS = 15;

export interface ShadowTimerProps {
  sourceKey: string;
  topic: string;
  videoId?: string | null;
  aiClipId?: string | null;
  campId?: string | null;
  todayBaseSeconds: number;
  dailyTargetMinutes: number;
  onFinishClick: () => void;
  className?: string;
}

/**
 * Sticky shadowing timer chip (`docs/02_DESIGN_SYSTEM.md §6.3 & §7.4`).
 * - Autosaves every 15 seconds of active practice to `practice_sessions` + `metric_results`.
 * - Flushes unsaved seconds on tab hide / page leave via `navigator.sendBeacon`.
 * - Shows today's total shadowing minutes vs camp/daily target.
 */
export function ShadowTimer({
  sourceKey,
  topic,
  videoId = null,
  aiClipId = null,
  campId = null,
  todayBaseSeconds,
  dailyTargetMinutes,
  onFinishClick,
  className,
}: ShadowTimerProps) {
  const {
    sessionId,
    elapsedSeconds,
    lastSavedSeconds,
    reps,
    isRunning,
    autoStartWithPlayback,
    saving,
    initSource,
    toggle,
    reset,
    tick,
    setAutoStartWithPlayback,
    setSaving,
    markSaved,
  } = useShadowTimerStore();

  const savingInFlightRef = React.useRef(false);

  // Initialize or switch source cleanly
  React.useEffect(() => {
    initSource(sourceKey);
  }, [sourceKey, initSource]);

  // 1-second tick loop while running
  React.useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      tick();
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, tick]);

  const flushAutosave = React.useCallback(
    async (force = false) => {
      const state = useShadowTimerStore.getState();
      const unsavedDelta = state.elapsedSeconds - state.lastSavedSeconds;
      if (state.elapsedSeconds < 5) return;
      if (!force && unsavedDelta < AUTOSAVE_INTERVAL_SECONDS) return;
      if (savingInFlightRef.current) return;

      savingInFlightRef.current = true;
      setSaving(true);
      try {
        const res = await autosaveShadowingProgressAction({
          sessionId: state.sessionId,
          campId,
          videoId,
          aiClipId,
          topic,
          durationSeconds: state.elapsedSeconds,
          reps: state.reps,
        });
        if (res.success && res.data) {
          markSaved(res.data.sessionId, res.data.durationSeconds);
          const g = res.data.gamification;
          if (g) {
            if (g.leveledUp) {
              useCelebrationStore.getState().triggerReward(g);
            } else {
              useCelebrationStore.getState().syncLiveStats({
                pointsBalance: g.newBalance,
                lifetimePoints: g.newLifetimePoints,
                level: g.newLevel,
              });
            }
          }
        } else {
          setSaving(false);
        }
      } catch {
        setSaving(false);
      } finally {
        savingInFlightRef.current = false;
      }
    },
    [aiClipId, campId, markSaved, setSaving, topic, videoId],
  );

  // Automatic 15-second save whenever elapsedSeconds crosses next 15s delta
  React.useEffect(() => {
    if (elapsedSeconds - lastSavedSeconds >= AUTOSAVE_INTERVAL_SECONDS) {
      void flushAutosave(false);
    }
  }, [elapsedSeconds, lastSavedSeconds, flushAutosave]);

  // Best-effort beacon flush when the user hides the tab or leaves the page
  React.useEffect(() => {
    function sendLeaveBeacon() {
      const state = useShadowTimerStore.getState();
      if (state.elapsedSeconds < 5 || state.elapsedSeconds <= state.lastSavedSeconds) {
        return;
      }
      const payload = JSON.stringify({
        sessionId: state.sessionId,
        campId,
        videoId,
        aiClipId,
        topic,
        durationSeconds: state.elapsedSeconds,
        reps: state.reps,
      });
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(
          "/api/shadowing/autosave",
          new Blob([payload], { type: "application/json" }),
        );
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        sendLeaveBeacon();
      }
    }

    window.addEventListener("pagehide", sendLeaveBeacon);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      sendLeaveBeacon();
      window.removeEventListener("pagehide", sendLeaveBeacon);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [aiClipId, campId, topic, videoId]);

  const totalTodaySeconds = todayBaseSeconds + elapsedSeconds;
  const totalTodayMinutes = Math.floor(totalTodaySeconds / 60);
  const targetHit = totalTodayMinutes >= dailyTargetMinutes;

  function handleReset() {
    if (elapsedSeconds > 0 && elapsedSeconds > lastSavedSeconds) {
      void flushAutosave(true);
    }
    reset();
    toast.message("Shadowing timer reset.");
  }

  return (
    <div
      className={cn(
        "sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-border bg-surface/95 px-4 py-2.5 shadow-card backdrop-blur-md",
        className,
      )}
    >
      {/* Left: Play / Pause / Reset + Mono Timer */}
      <div className="flex items-center gap-2.5">
        <Button
          type="button"
          size="sm"
          variant={isRunning ? "secondary" : "primary"}
          onClick={toggle}
          aria-label={isRunning ? "Pause shadowing timer" : "Start shadowing timer"}
          className="h-9 w-9 shrink-0 rounded-full p-0"
        >
          {isRunning ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="ml-0.5 h-4 w-4" aria-hidden="true" />
          )}
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={handleReset}
          disabled={elapsedSeconds === 0}
          aria-label="Reset shadowing timer"
          className="h-8 w-8 shrink-0 p-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>

        <div className="flex items-baseline gap-2">
          <span
            className={cn(
              "font-mono text-[22px] font-bold leading-none tabular-nums",
              isRunning ? "text-primary" : "text-text",
            )}
          >
            {formatClockTime(elapsedSeconds)}
          </span>
          {reps > 0 && (
            <Badge variant="default" className="gap-1 text-[11px]">
              <Repeat className="h-3 w-3" aria-hidden="true" />
              {reps} {reps === 1 ? "loop" : "loops"}
            </Badge>
          )}
        </div>
      </div>

      {/* Middle: Today's total vs target + Autosave indicator */}
      <div className="flex flex-wrap items-center gap-3 text-[12px]">
        <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-bg-subtle px-2.5 py-1">
          <span className="text-text-muted">Today:</span>
          <span
            className={cn(
              "font-num font-bold",
              targetHit ? "text-accent" : "text-text",
            )}
          >
            {totalTodayMinutes} / {dailyTargetMinutes} min
          </span>
          {targetHit && <CheckCircle2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />}
        </div>

        <label className="hidden cursor-pointer items-center gap-1.5 text-text-muted sm:inline-flex">
          <input
            type="checkbox"
            checked={autoStartWithPlayback}
            onChange={(e) => setAutoStartWithPlayback(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--primary)]"
          />
          <span>Auto-start</span>
        </label>

        <span
          className="hidden items-center gap-1 text-text-faint md:inline-flex"
          aria-live="polite"
        >
          {saving ? (
            <>
              <Cloud className="h-3.5 w-3.5 animate-pulse text-info" aria-hidden="true" />
              Saving…
            </>
          ) : sessionId && lastSavedSeconds > 0 ? (
            <>
              <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Saved {formatClockTime(lastSavedSeconds)}
            </>
          ) : (
            <span>Autosaves every 15s</span>
          )}
        </span>
      </div>

      {/* Right: Finish & Rate */}
      <Button
        type="button"
        size="sm"
        variant={elapsedSeconds >= 10 ? "primary" : "secondary"}
        onClick={onFinishClick}
      >
        Finish &amp; rate
      </Button>
    </div>
  );
}
