import type { PauseSegment, WordTiming } from "@/types/domain";
import { LONG_PAUSE_DEFAULT_MS } from "@/types/domain";

export const MIN_INTERNAL_PAUSE_MS = 250;
const STRETCHED_WORD_MIN_SEC = 1.2;
const RECOVERABLE_VAD_PAUSE_SEC = 0.5;
const PAUSE_MERGE_TOLERANCE_SEC = 0.05;

export interface FusedPauseTimeline {
  /** Authoritative internal pauses (>= 250 ms) reconciled from word timestamps and client VAD. */
  pauses: PauseSegment[];
  /** Speech span duration (seconds) trimmed of leading/trailing silence and ambient noise. */
  trimmedDurationSec: number;
  /** Whether word-level timestamps participated in pause & duration refinement. */
  source: "word_vad_fused" | "vad";
}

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

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function getInternalPauses(
  pauses: readonly PauseSegment[],
  minPauseMs = MIN_INTERNAL_PAUSE_MS,
): PauseSegment[] {
  const minSec = minPauseMs / 1000;
  return pauses.filter((p) => Number.isFinite(p.start) && Number.isFinite(p.end) && p.end - p.start >= minSec);
}

/**
 * Fuses STT word-level timestamps (Deepgram Nova-3 / Whisper) with client-side RMS VAD pauses:
 * 1. Anchors `trimmedDurationSec` to `[firstWord.start, lastWord.end]` so leading/trailing silence
 *    or ambient fan noise never artificially deflates WPM or per-minute rates.
 * 2. Extracts every internal word gap >= 250 ms (catches pauses masked by room noise/breathing).
 * 3. Discards false-positive VAD dips that fall strictly inside normal spoken words.
 * 4. Recovers genuine client VAD silences (>= 500 ms) when an ASR model stretches a single
 *    word's end timestamp across a real pause (> 1.2 s).
 * Falls back cleanly to client VAD when word timestamps are unavailable.
 */
export function fusePausesWithWordTimings(
  vadPauses: readonly PauseSegment[],
  words: readonly WordTiming[] | null | undefined,
  rawDurationSec: number,
  minPauseMs = MIN_INTERNAL_PAUSE_MS,
): FusedPauseTimeline {
  const safeRawDuration = Math.max(0, Number.isFinite(rawDurationSec) ? rawDurationSec : 0);
  const validVadPauses = getInternalPauses(vadPauses, minPauseMs);

  const timedWords = (words ?? [])
    .filter(
      (w) =>
        typeof w.w === "string" &&
        w.w.trim().length > 0 &&
        Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        w.start >= 0 &&
        w.end >= w.start,
    )
    .slice()
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (timedWords.length < 2) {
    return {
      pauses: validVadPauses.map((p) => ({ start: round3(p.start), end: round3(p.end) })),
      trimmedDurationSec: round3(safeRawDuration),
      source: "vad",
    };
  }

  const firstStart = timedWords[0]!.start;
  let lastEnd = timedWords[0]!.end;
  for (const w of timedWords) {
    if (w.end > lastEnd) lastEnd = w.end;
  }

  const wordSpanSec = Math.max(0, lastEnd - firstStart);
  const minPlausibleSpan = timedWords.length >= 6 ? 0.5 : 0.1;
  let trimmedDurationSec = safeRawDuration;
  if (wordSpanSec >= minPlausibleSpan) {
    trimmedDurationSec =
      safeRawDuration > 0 ? Math.min(safeRawDuration, wordSpanSec) : wordSpanSec;
  }

  const minSec = minPauseMs / 1000;
  const candidates: PauseSegment[] = [];

  // 1. Word-gap pauses between consecutive spoken tokens.
  let runningEnd = timedWords[0]!.end;
  for (let i = 1; i < timedWords.length; i++) {
    const curr = timedWords[i]!;
    const gap = curr.start - runningEnd;
    if (gap >= minSec - 1e-6) {
      candidates.push({
        start: round3(runningEnd),
        end: round3(curr.start),
      });
    }
    if (curr.end > runningEnd) {
      runningEnd = curr.end;
    }
  }

  // 2. Recover client VAD pauses (>= 500 ms) hidden inside an abnormally stretched word boundary
  //    (common in Whisper timestamps), while rejecting false dips inside normal speech.
  for (const vad of validVadPauses) {
    const vadStart = Math.max(firstStart, vad.start);
    const vadEnd = Math.min(lastEnd, vad.end);
    if (vadEnd - vadStart < RECOVERABLE_VAD_PAUSE_SEC) continue;

    // Skip if already covered by a word-gap pause.
    const overlapsWordGap = candidates.some(
      (g) => vadStart < g.end + PAUSE_MERGE_TOLERANCE_SEC && vadEnd > g.start - PAUSE_MERGE_TOLERANCE_SEC,
    );
    if (overlapsWordGap) continue;

    const enclosingStretchedWord = timedWords.find(
      (w) =>
        w.end - w.start >= STRETCHED_WORD_MIN_SEC &&
        vadStart >= w.start + 0.15 &&
        vadEnd <= w.end + 0.05,
    );
    if (enclosingStretchedWord) {
      candidates.push({
        start: round3(vadStart),
        end: round3(vadEnd),
      });
    }
  }

  // 3. Sort & merge adjacent/overlapping intervals within 50 ms.
  candidates.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: PauseSegment[] = [];
  for (const seg of candidates) {
    const prev = merged[merged.length - 1];
    if (prev && seg.start <= prev.end + PAUSE_MERGE_TOLERANCE_SEC) {
      prev.end = round3(Math.max(prev.end, seg.end));
    } else {
      merged.push({ start: seg.start, end: seg.end });
    }
  }

  return {
    pauses: getInternalPauses(merged, minPauseMs),
    trimmedDurationSec: round3(trimmedDurationSec),
    source: "word_vad_fused",
  };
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
