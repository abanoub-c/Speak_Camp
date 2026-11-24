import type { PauseSegment } from "@/types/domain";
import { LONG_PAUSE_DEFAULT_MS } from "@/types/domain";

export const MIN_INTERNAL_PAUSE_MS = 250;

export interface PauseMetrics {
  /** Number of internal pauses >= 250 ms. */
  totalPauses: number;
  /** Number of internal pauses >= `longPauseMs` (default 1000 ms). */
  longPauses: number;
  /** Long pauses per minute of trimmed duration (chart default). */
  longPausesPerMin: number;
  /** Mean duration (ms) across all internal pauses >= 250 ms. */
  meanPauseMs: number;
  /** Sum of internal pause durations (seconds). */
  totalPauseSec: number;
  /** Percentage of trimmed duration spent in pauses (`Σ pauses / duration * 100`). */
  pauseTimeRatio: number;
  /** Active speaking duration (`trimmedDurationSec - totalPauseSec`). */
  speakingTimeSec: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getInternalPauses(
  pauses: readonly PauseSegment[],
  minPauseMs = MIN_INTERNAL_PAUSE_MS,
): PauseSegment[] {
  const minSec = minPauseMs / 1000;
  return pauses.filter((p) => Number.isFinite(p.start) && Number.isFinite(p.end) && p.end - p.start >= minSec);
}

/**
 * Computes long pauses, long pauses/min, mean pause duration, pause time ratio,
 * and active speaking time per `docs/04_METRICS.md §2 & §3`.
 */
export function calculatePauseMetrics(
  pauses: readonly PauseSegment[],
  trimmedDurationSec: number,
  longPauseMs = LONG_PAUSE_DEFAULT_MS,
): PauseMetrics {
  const validPauses = getInternalPauses(pauses, MIN_INTERNAL_PAUSE_MS);
  const longPauseSec = Math.max(MIN_INTERNAL_PAUSE_MS, longPauseMs) / 1000;

  let totalPauseSec = 0;
  let longPauses = 0;

  for (const pause of validPauses) {
    const dur = Math.max(0, pause.end - pause.start);
    totalPauseSec += dur;
    if (dur >= longPauseSec - 1e-6) {
      longPauses += 1;
    }
  }

  const safeDuration = Math.max(0, trimmedDurationSec);
  const clampedPauseSec = Math.min(safeDuration, totalPauseSec);
  const speakingTimeSec = Math.max(0, safeDuration - clampedPauseSec);

  const durationMin = safeDuration / 60;
  const longPausesPerMin = durationMin > 0 ? round2(longPauses / durationMin) : 0;
  const meanPauseMs = validPauses.length > 0 ? Math.round((totalPauseSec / validPauses.length) * 1000) : 0;
  const pauseTimeRatio =
    safeDuration > 0 ? round1(Math.min(100, (clampedPauseSec / safeDuration) * 100)) : 0;

  return {
    totalPauses: validPauses.length,
    longPauses,
    longPausesPerMin,
    meanPauseMs,
    totalPauseSec: round2(clampedPauseSec),
    pauseTimeRatio,
    speakingTimeSec: round2(speakingTimeSec),
  };
}
