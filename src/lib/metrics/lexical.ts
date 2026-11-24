import { extractSpokenWords, normalizeWord } from "./tokens";

export const DEFAULT_MATTR_WINDOW = 50;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Moving-Average Type-Token Ratio (MATTR) per `docs/04_METRICS.md §3`:
 * - Window = 50 spoken words (fallback to simple TTR if < 50 words).
 * - Returned as percentage 0–100.
 */
export function calculateMattr(
  wordsOrTranscript: readonly string[] | string,
  windowSize = DEFAULT_MATTR_WINDOW,
): number {
  const words =
    typeof wordsOrTranscript === "string"
      ? extractSpokenWords(wordsOrTranscript)
      : wordsOrTranscript.map(normalizeWord).filter(Boolean);

  if (words.length === 0) return 0;

  const safeWindow = Math.max(1, Math.floor(windowSize));

  if (words.length <= safeWindow) {
    const unique = new Set(words).size;
    return round1((unique / words.length) * 100);
  }

  // Sliding window frequency map for O(N) exact MATTR.
  const counts = new Map<string, number>();
  let uniqueInWindow = 0;

  for (let i = 0; i < safeWindow; i++) {
    const w = words[i]!;
    const prev = counts.get(w) ?? 0;
    if (prev === 0) uniqueInWindow += 1;
    counts.set(w, prev + 1);
  }

  let ttrSum = uniqueInWindow / safeWindow;
  const windowCount = words.length - safeWindow + 1;

  for (let i = safeWindow; i < words.length; i++) {
    const outgoing = words[i - safeWindow]!;
    const outCount = (counts.get(outgoing) ?? 1) - 1;
    if (outCount <= 0) {
      counts.delete(outgoing);
      uniqueInWindow -= 1;
    } else {
      counts.set(outgoing, outCount);
    }

    const incoming = words[i]!;
    const inPrev = counts.get(incoming) ?? 0;
    if (inPrev === 0) uniqueInWindow += 1;
    counts.set(incoming, inPrev + 1);

    ttrSum += uniqueInWindow / safeWindow;
  }

  return round1((ttrSum / windowCount) * 100);
}
