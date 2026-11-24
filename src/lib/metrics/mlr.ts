import type { PauseSegment, WordTiming } from "@/types/domain";
import { getInternalPauses, MIN_INTERNAL_PAUSE_MS } from "./pauses";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Mean Length of Run (MLR): mean number of spoken words between internal pauses >= 250 ms
 * (docs/04_METRICS.md §3).
 *
 * When word-level timestamps are available (e.g. Groq Whisper verbose_json / Deepgram),
 * words are grouped into runs separated by gaps >= 250 ms or VAD pauses.
 * Otherwise, distributes spoken words evenly across `internalPauses.length + 1` speech runs.
 */
export function calculateMeanLengthOfRun(
  wordCount: number,
  pauses: readonly PauseSegment[],
  words?: readonly WordTiming[] | null,
): number {
  if (wordCount <= 0) return 0;

  const internalPauses = getInternalPauses(pauses, MIN_INTERNAL_PAUSE_MS);

  if (words && words.length > 0) {
    const sorted = words
      .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.w.trim().length > 0)
      .slice()
      .sort((a, b) => a.start - b.start);

    if (sorted.length > 0) {
      const runs: number[] = [];
      let currentRun = 1;
      const minGapSec = MIN_INTERNAL_PAUSE_MS / 1000;

      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1]!;
        const curr = sorted[i]!;
        const wordGap = curr.start - prev.end;
        const hasVadPauseBetween = internalPauses.some(
          (p) => p.start >= prev.start && p.end <= curr.end + 0.05,
        );

        if (wordGap >= minGapSec || hasVadPauseBetween) {
          runs.push(currentRun);
          currentRun = 1;
        } else {
          currentRun += 1;
        }
      }
      runs.push(currentRun);

      const avg = runs.reduce((sum, r) => sum + r, 0) / runs.length;
      return round2(avg);
    }
  }

  const runCount = internalPauses.length + 1;
  return round2(wordCount / runCount);
}
