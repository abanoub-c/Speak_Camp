function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Words per minute: `wordCount / (trimmedDurationSec / 60)` (docs/04_METRICS.md §2).
 */
export function calculateWpm(wordCount: number, trimmedDurationSec: number): number {
  if (wordCount <= 0 || trimmedDurationSec <= 0) return 0;
  return round1(wordCount / (trimmedDurationSec / 60));
}

/**
 * Articulation rate: `wordCount / (speakingTimeSec / 60)` — speed excluding pauses (docs/04_METRICS.md §3).
 */
export function calculateArticulationRate(wordCount: number, speakingTimeSec: number): number {
  if (wordCount <= 0 || speakingTimeSec <= 0) return 0;
  return round1(wordCount / (speakingTimeSec / 60));
}

/**
 * Phonation time ratio: `speakingTimeSec / durationSec * 100` (docs/04_METRICS.md §3).
 */
export function calculatePhonationRatio(speakingTimeSec: number, durationSec: number): number {
  if (speakingTimeSec <= 0 || durationSec <= 0) return 0;
  const pct = (speakingTimeSec / durationSec) * 100;
  return round1(Math.max(0, Math.min(100, pct)));
}
