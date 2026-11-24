"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Plays a gentle synthesized Web Audio chime (no external audio asset required).
 * Silently no-ops if Web Audio API is unavailable or blocked.
 */
export function playCountdownChime(kind: "start" | "warning" | "finish"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === "start") {
      playTone(587.33, 0, 0.14, 0.08);
      playTone(880, 0.12, 0.2, 0.09);
    } else if (kind === "warning") {
      playTone(660, 0, 0.12, 0.07);
    } else {
      playTone(523.25, 0, 0.15, 0.09);
      playTone(659.25, 0.13, 0.15, 0.09);
      playTone(783.99, 0.26, 0.28, 0.1);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 800);
  } catch {
    // Ignore audio context restrictions
  }
}

function formatCountdownClock(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export interface CountdownProps {
  remainingSeconds: number;
  totalSeconds: number;
  /** Optional subtitle shown under digits (e.g. "Round 1 of 3" or "Prep time"). */
  label?: string;
  /** Shows a subtle "Paused" badge inside the ring. */
  paused?: boolean;
  /** Visual size preset. */
  size?: "md" | "lg";
  /** Optional sound toggle button displayed beneath the ring. */
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  className?: string;
}

export function Countdown({
  remainingSeconds,
  totalSeconds,
  label,
  paused = false,
  size = "lg",
  soundEnabled,
  onToggleSound,
  className,
}: CountdownProps) {
  const safeTotal = Math.max(1, totalSeconds);
  const safeRemaining = Math.max(0, Math.min(safeTotal, remainingSeconds));
  const ratio = safeRemaining / safeTotal;

  const isDanger = safeRemaining <= 10;
  const isWarning = !isDanger && safeRemaining <= 30 && safeTotal > 30;

  const ringColor = isDanger
    ? "var(--danger)"
    : isWarning
      ? "var(--warning)"
      : "var(--primary)";

  const px = size === "lg" ? 248 : 188;
  const stroke = size === "lg" ? 10 : 8;
  const radius = (px - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className={cn("flex flex-col items-center gap-3", className)}>
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: px, height: px }}
        role="timer"
        aria-label={`${label ? `${label}: ` : ""}${formatCountdownClock(safeRemaining)} remaining`}
      >
        <svg
          width={px}
          height={px}
          viewBox={`0 0 ${px} ${px}`}
          className="-rotate-90"
          aria-hidden="true"
        >
          {/* Track */}
          <circle
            cx={px / 2}
            cy={px / 2}
            r={radius}
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth={stroke}
          />
          {/* Draining progress ring */}
          <circle
            cx={px / 2}
            cy={px / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset,stroke] duration-200 ease-linear motion-reduce:transition-none"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={cn(
              "font-mono font-bold tracking-tight tabular-nums transition-colors motion-reduce:transition-none",
              size === "lg" ? "text-[54px] leading-none sm:text-[64px]" : "text-[40px] leading-none",
              isDanger ? "text-danger" : isWarning ? "text-warning" : "text-text",
            )}
          >
            {formatCountdownClock(safeRemaining)}
          </span>

          {paused ? (
            <span className="mt-2 rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-warning">
              Paused
            </span>
          ) : label ? (
            <span className="mt-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
              {label}
            </span>
          ) : null}
        </div>
      </div>

      {typeof soundEnabled === "boolean" && onToggleSound && (
        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? "Mute timer chimes" : "Enable timer chimes"}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-medium text-text-muted transition-colors hover:border-text-faint hover:text-text"
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-text-faint" aria-hidden="true" />
          )}
          {soundEnabled ? "Timer chimes on" : "Timer chimes muted"}
        </button>
      )}
    </div>
  );
}
