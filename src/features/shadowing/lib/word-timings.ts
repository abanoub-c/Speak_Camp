import type { AiClipWordTiming } from "@/types/domain";

export interface SentenceTimingGroup {
  sentenceIndex: number;
  start: number;
  end: number;
  text: string;
  words: Array<AiClipWordTiming & { globalIndex: number }>;
}

/**
 * Splits a shadowing script into clean spoken sentences while preserving punctuation.
 */
export function splitScriptIntoSentences(script: string): string[] {
  const cleaned = script.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Estimates word-level timestamps distributed proportionally across the exact audio duration,
 * weighted by syllable/character length plus natural pauses after commas and sentence endings.
 */
export function buildAiClipWordTimings(
  script: string,
  totalDurationSec: number,
): AiClipWordTiming[] {
  const sentences = splitScriptIntoSentences(script);
  if (sentences.length === 0) return [];

  const tokens: Array<{ w: string; sentenceIndex: number; weight: number }> = [];

  sentences.forEach((sentence, sentenceIndex) => {
    const words = sentence.split(/\s+/).filter(Boolean);
    words.forEach((word, wordIdx) => {
      const alphaLen = word.replace(/[^a-zA-Z0-9]/g, "").length;
      let weight = Math.max(2, alphaLen) + 1.5;

      // Add brief prosodic pause weights for punctuation
      if (/[.!?]["']?$/.test(word)) {
        weight += 4.5;
      } else if (/[,;:—–]["']?$/.test(word)) {
        weight += 2.2;
      } else if (wordIdx === words.length - 1) {
        weight += 3.0;
      }

      tokens.push({ w: word, sentenceIndex, weight });
    });
  });

  const totalWeight = tokens.reduce((sum, t) => sum + t.weight, 0);
  if (totalWeight <= 0) return [];

  const duration = Math.max(1, totalDurationSec);
  // Leave slight lead-in/tail breathing margin matching natural TTS speech onset.
  const leadIn = Math.min(0.25, duration * 0.01);
  const effectiveSpan = Math.max(0.5, duration - leadIn);

  let cursor = leadIn;
  return tokens.map((token, idx) => {
    const slice = (token.weight / totalWeight) * effectiveSpan;
    const start = Math.round(cursor * 100) / 100;
    cursor += slice;
    const end =
      idx === tokens.length - 1
        ? Math.round(duration * 100) / 100
        : Math.round(cursor * 100) / 100;

    return {
      w: token.w,
      start,
      end: Math.max(start + 0.05, end),
      sentenceIndex: token.sentenceIndex,
    };
  });
}

/**
 * Groups flat word timings by sentence for sentence-level highlighting and Repeat Sentence looping.
 */
export function groupTimingsBySentence(
  timings: readonly AiClipWordTiming[],
): SentenceTimingGroup[] {
  const groups = new Map<number, SentenceTimingGroup>();

  timings.forEach((word, globalIndex) => {
    const existing = groups.get(word.sentenceIndex);
    if (!existing) {
      groups.set(word.sentenceIndex, {
        sentenceIndex: word.sentenceIndex,
        start: word.start,
        end: word.end,
        text: word.w,
        words: [{ ...word, globalIndex }],
      });
    } else {
      existing.end = Math.max(existing.end, word.end);
      existing.text = `${existing.text} ${word.w}`;
      existing.words.push({ ...word, globalIndex });
    }
  });

  return Array.from(groups.values()).sort((a, b) => a.sentenceIndex - b.sentenceIndex);
}

/**
 * Finds the currently spoken word index for live synchronized transcript highlighting.
 */
export function findActiveWordIndex(
  timings: readonly AiClipWordTiming[],
  currentTimeSec: number,
): number {
  if (timings.length === 0) return -1;
  for (let i = 0; i < timings.length; i++) {
    const item = timings[i]!;
    if (currentTimeSec >= item.start && currentTimeSec < item.end) {
      return i;
    }
  }
  if (currentTimeSec >= timings[timings.length - 1]!.end) {
    return timings.length - 1;
  }
  return 0;
}
