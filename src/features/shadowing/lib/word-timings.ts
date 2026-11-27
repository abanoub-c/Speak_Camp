import type { AiClipWordTiming, WordTiming } from "@/types/domain";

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

function normalizeAlignWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9']/g, "");
}

/**
 * Aligns the exact punctuated shadowing script against real STT word timestamps
 * (e.g., from Deepgram Nova-3) so karaoke highlighting and sentence-repeat loops
 * stay millisecond-accurate instead of drifting with character-length heuristics.
 * Falls back cleanly to `buildAiClipWordTimings` if alignment coverage is < 50%.
 */
export function alignScriptWithSttWords(
  script: string,
  sttWords: readonly WordTiming[] | null | undefined,
  fallbackDurationSec: number,
): { timings: AiClipWordTiming[]; durationSeconds: number; exact: boolean } {
  const sentences = splitScriptIntoSentences(script);
  if (sentences.length === 0) {
    return { timings: [], durationSeconds: Math.max(1, fallbackDurationSec), exact: false };
  }

  const validStt = (sttWords ?? [])
    .filter(
      (w) =>
        typeof w.w === "string" &&
        w.w.trim().length > 0 &&
        Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        w.end >= w.start,
    )
    .map((w) => ({
      norm: normalizeAlignWord(w.w),
      start: w.start,
      end: w.end,
    }))
    .filter((w) => w.norm.length > 0);

  if (validStt.length === 0) {
    const safeDur = Math.max(1, Math.round(fallbackDurationSec * 100) / 100);
    return {
      timings: buildAiClipWordTimings(script, safeDur),
      durationSeconds: safeDur,
      exact: false,
    };
  }

  const scriptTokens: Array<{ w: string; norm: string; sentenceIndex: number }> = [];
  sentences.forEach((sentence, sentenceIndex) => {
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      scriptTokens.push({ w: word, norm: normalizeAlignWord(word), sentenceIndex });
    }
  });

  // Monotonic greedy alignment with bounded lookahead (handles punctuation/contractions cleanly)
  const matched: Array<{ start: number; end: number } | null> = new Array(scriptTokens.length).fill(
    null,
  );
  let sttCursor = 0;
  let matchedCount = 0;

  for (let i = 0; i < scriptTokens.length; i++) {
    const targetNorm = scriptTokens[i]!.norm;
    if (!targetNorm) continue;

    const maxLook = Math.min(validStt.length - 1, sttCursor + 5);
    let found = -1;
    for (let j = sttCursor; j <= maxLook; j++) {
      const candidate = validStt[j]!;
      if (
        candidate.norm === targetNorm ||
        (targetNorm.length >= 4 &&
          candidate.norm.length >= 4 &&
          (candidate.norm.startsWith(targetNorm) || targetNorm.startsWith(candidate.norm)))
      ) {
        found = j;
        break;
      }
    }

    if (found !== -1) {
      matched[i] = { start: validStt[found]!.start, end: validStt[found]!.end };
      sttCursor = found + 1;
      matchedCount += 1;
    }
  }

  const lastSttEnd = validStt[validStt.length - 1]!.end;
  const resolvedDuration =
    Math.round(Math.max(1, lastSttEnd + 0.2, fallbackDurationSec > 0 ? Math.min(fallbackDurationSec, lastSttEnd + 1.5) : 0) * 100) /
    100;

  // Require >= 50% token match to consider alignment trustworthy
  if (matchedCount / Math.max(1, scriptTokens.length) < 0.5) {
    return {
      timings: buildAiClipWordTimings(script, resolvedDuration),
      durationSeconds: resolvedDuration,
      exact: false,
    };
  }

  // Interpolate any unmatched script tokens smoothly between neighboring anchors
  const timings: AiClipWordTiming[] = [];
  for (let i = 0; i < scriptTokens.length; i++) {
    const token = scriptTokens[i]!;
    const direct = matched[i];
    if (direct) {
      const start = Math.round(direct.start * 100) / 100;
      const end = Math.round(Math.max(start + 0.05, direct.end) * 100) / 100;
      timings.push({ w: token.w, start, end, sentenceIndex: token.sentenceIndex });
      continue;
    }

    // Find previous and next anchored bounds
    const prevEnd = i > 0 ? timings[i - 1]!.end : 0;
    let nextIdx = i + 1;
    while (nextIdx < scriptTokens.length && !matched[nextIdx]) {
      nextIdx += 1;
    }
    const nextStart = nextIdx < scriptTokens.length ? matched[nextIdx]!.start : resolvedDuration;
    const gapCount = nextIdx - i;
    const span = Math.max(0.06 * gapCount, nextStart - prevEnd);
    const slice = span / gapCount;
    const start = Math.round(prevEnd * 100) / 100;
    const end = Math.round(Math.max(start + 0.05, prevEnd + slice) * 100) / 100;
    timings.push({ w: token.w, start, end, sentenceIndex: token.sentenceIndex });
  }

  return {
    timings,
    durationSeconds: resolvedDuration,
    exact: true,
  };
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
