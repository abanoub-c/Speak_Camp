import type { AiClipWordTiming, TranscriptCue, WordTiming } from "@/types/domain";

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

function computeWordWeight(word: string, isLastInSegment: boolean): number {
  const alphaLen = word.replace(/[^a-zA-Z0-9]/g, "").length;
  let weight = Math.max(2, alphaLen) + 1.5;

  // Add brief prosodic pause weights for punctuation
  if (/[.!?]["']?$/.test(word)) {
    weight += 4.5;
  } else if (/[,;:—–]["']?$/.test(word)) {
    weight += 2.2;
  } else if (isLastInSegment) {
    weight += 3.0;
  }
  return weight;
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
      tokens.push({
        w: word,
        sentenceIndex,
        weight: computeWordWeight(word, wordIdx === words.length - 1),
      });
    });
  });

  const totalWeight = tokens.reduce((sum, t) => sum + t.weight, 0);
  if (totalWeight <= 0) return [];

  const duration = Math.max(1, totalDurationSec);
  // Leave slight lead-in margin matching natural TTS speech onset.
  const leadIn = Math.min(0.2, duration * 0.01);
  const effectiveSpan = Math.max(0.5, duration - leadIn);

  let cursor = leadIn;
  return tokens.map((token, idx) => {
    const slice = (token.weight / totalWeight) * effectiveSpan;
    const start = Math.round(cursor * 1000) / 1000;
    cursor += slice;
    const end =
      idx === tokens.length - 1
        ? Math.round(duration * 1000) / 1000
        : Math.round(cursor * 1000) / 1000;

    return {
      w: token.w,
      start,
      end: Math.max(start + 0.04, end),
      sentenceIndex: token.sentenceIndex,
    };
  });
}

/**
 * Converts YouTube / pasted `TranscriptCue[]` into flat `AiClipWordTiming[]` and
 * `SentenceTimingGroup[]` so video shadowing shares the exact same smooth word-level
 * karaoke bar and sentence-looping UX as AI 1-Minute Voice.
 *
 * Uses exact `cue.words` timestamps when present (e.g. from YouTube json3 ASR captions),
 * and falls back to smooth character/punctuation-weighted timings within `[cue.start, cue.end]`.
 */
export function buildWordTimingsFromCues(cues: readonly TranscriptCue[]): {
  timings: AiClipWordTiming[];
  groups: SentenceTimingGroup[];
} {
  if (cues.length === 0) {
    return { timings: [], groups: [] };
  }

  const timings: AiClipWordTiming[] = [];

  cues.forEach((cue, cueIndex) => {
    const cueStart = Math.max(0, Number.isFinite(cue.start) ? cue.start : 0);
    const cueEnd = Math.max(cueStart + 0.25, Number.isFinite(cue.end) ? cue.end : cueStart + 2);

    const validCueWords = (cue.words ?? []).filter(
      (item) =>
        typeof item.w === "string" &&
        item.w.trim().length > 0 &&
        Number.isFinite(item.start) &&
        Number.isFinite(item.end),
    );

    if (validCueWords.length > 0) {
      let prevStart = cueStart;
      for (let i = 0; i < validCueWords.length; i++) {
        const item = validCueWords[i]!;
        const start = Math.round(Math.max(prevStart, item.start) * 1000) / 1000;
        const nextWordStart =
          i + 1 < validCueWords.length ? validCueWords[i + 1]!.start : cueEnd;
        const rawEnd = item.end > start ? item.end : Math.max(start + 0.05, nextWordStart);
        const end = Math.round(Math.max(start + 0.04, Math.min(cueEnd, rawEnd)) * 1000) / 1000;
        prevStart = start;
        timings.push({
          w: item.w.trim(),
          start,
          end,
          sentenceIndex: cueIndex,
        });
      }
      return;
    }

    const words = cue.text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    const weights = words.map((w, idx) => computeWordWeight(w, idx === words.length - 1));
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    const span = Math.max(0.2, cueEnd - cueStart);

    let cursor = cueStart;
    words.forEach((word, idx) => {
      const slice = (weights[idx]! / totalWeight) * span;
      const start = Math.round(cursor * 1000) / 1000;
      cursor += slice;
      const end =
        idx === words.length - 1
          ? Math.round(cueEnd * 1000) / 1000
          : Math.round(cursor * 1000) / 1000;

      timings.push({
        w: word,
        start,
        end: Math.max(start + 0.04, end),
        sentenceIndex: cueIndex,
      });
    });
  });

  // Guarantee global monotonicity across cue boundaries
  for (let i = 1; i < timings.length; i++) {
    const prev = timings[i - 1]!;
    const curr = timings[i]!;
    if (curr.start < prev.start) {
      curr.start = prev.start;
    }
    if (curr.end < curr.start + 0.04) {
      curr.end = Math.round((curr.start + 0.04) * 1000) / 1000;
    }
  }

  return {
    timings,
    groups: groupTimingsBySentence(timings),
  };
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
  return word
    .toLowerCase()
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/[^a-z0-9']/g, "");
}

function stripApostrophes(word: string): string {
  return word.replace(/'/g, "");
}

function wordSimilarityScore(scriptNorm: string, sttNorm: string): number {
  if (!scriptNorm || !sttNorm) return -2;
  if (scriptNorm === sttNorm) return 4;
  if (stripApostrophes(scriptNorm) === stripApostrophes(sttNorm)) return 3.5;

  // Handle common contraction stem matches (e.g. "don't" <-> "don" / "do", "we're" <-> "we")
  if (
    scriptNorm.length >= 3 &&
    sttNorm.length >= 3 &&
    (scriptNorm.startsWith(sttNorm) || sttNorm.startsWith(scriptNorm))
  ) {
    const minLen = Math.min(scriptNorm.length, sttNorm.length);
    const maxLen = Math.max(scriptNorm.length, sttNorm.length);
    if (minLen / maxLen >= 0.6) {
      return 2.5;
    }
  }

  return -1.5;
}

/**
 * Aligns the exact punctuated shadowing script against real STT word timestamps
 * (e.g., from Deepgram Nova-3) using Dynamic Programming (Needleman-Wunsch) global
 * monotonic sequence alignment so contractions, hyphenated words, numbers, and repeated
 * short words never drift or skip ahead.
 * Falls back cleanly to `buildAiClipWordTimings` if alignment coverage is < 45%.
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

  const n = scriptTokens.length;
  const m = validStt.length;
  const GAP_PENALTY = -1;

  // Flat typed arrays keep DP (< 1ms for 250x250) fast & allocation-light.
  const cols = m + 1;
  const score = new Float32Array((n + 1) * cols);
  // Traceback directions: 1 = diag (match/sub), 2 = up (skip script word), 3 = left (skip stt word)
  const trace = new Uint8Array((n + 1) * cols);

  for (let i = 1; i <= n; i++) {
    score[i * cols] = i * GAP_PENALTY;
    trace[i * cols] = 2;
  }
  for (let j = 1; j <= m; j++) {
    score[j] = j * GAP_PENALTY;
    trace[j] = 3;
  }

  for (let i = 1; i <= n; i++) {
    const sNorm = scriptTokens[i - 1]!.norm;
    const rowOff = i * cols;
    const prevRowOff = (i - 1) * cols;

    for (let j = 1; j <= m; j++) {
      const diagScore = score[prevRowOff + (j - 1)]! + wordSimilarityScore(sNorm, validStt[j - 1]!.norm);
      const upScore = score[prevRowOff + j]! + GAP_PENALTY;
      const leftScore = score[rowOff + (j - 1)]! + GAP_PENALTY;

      if (diagScore >= upScore && diagScore >= leftScore) {
        score[rowOff + j] = diagScore;
        trace[rowOff + j] = 1;
      } else if (upScore >= leftScore) {
        score[rowOff + j] = upScore;
        trace[rowOff + j] = 2;
      } else {
        score[rowOff + j] = leftScore;
        trace[rowOff + j] = 3;
      }
    }
  }

  const matched: Array<{ start: number; end: number } | null> = new Array(n).fill(null);
  let matchedCount = 0;
  let i = n;
  let j = m;

  while (i > 0 && j > 0) {
    const dir = trace[i * cols + j];
    if (dir === 1) {
      const sim = wordSimilarityScore(scriptTokens[i - 1]!.norm, validStt[j - 1]!.norm);
      if (sim > 0) {
        matched[i - 1] = {
          start: validStt[j - 1]!.start,
          end: validStt[j - 1]!.end,
        };
        matchedCount += 1;
      }
      i -= 1;
      j -= 1;
    } else if (dir === 2) {
      i -= 1;
    } else {
      j -= 1;
    }
  }

  const lastSttEnd = validStt[validStt.length - 1]!.end;
  const resolvedDuration =
    Math.round(
      Math.max(
        1,
        lastSttEnd + 0.2,
        fallbackDurationSec > 0 ? Math.min(fallbackDurationSec, lastSttEnd + 1.5) : 0,
      ) * 100,
    ) / 100;

  if (matchedCount / Math.max(1, n) < 0.45) {
    return {
      timings: buildAiClipWordTimings(script, resolvedDuration),
      durationSeconds: resolvedDuration,
      exact: false,
    };
  }

  // Build strictly monotonic timings, interpolating any unmatched words cleanly between anchors.
  const timings: AiClipWordTiming[] = [];
  for (let idx = 0; idx < n; idx++) {
    const token = scriptTokens[idx]!;
    const direct = matched[idx];
    const prevEnd = idx > 0 ? timings[idx - 1]!.end : 0;

    if (direct) {
      const start = Math.round(Math.max(prevEnd, direct.start) * 1000) / 1000;
      const end = Math.round(Math.max(start + 0.04, direct.end) * 1000) / 1000;
      timings.push({ w: token.w, start, end, sentenceIndex: token.sentenceIndex });
      continue;
    }

    let nextIdx = idx + 1;
    while (nextIdx < n && !matched[nextIdx]) {
      nextIdx += 1;
    }
    const anchorStart = nextIdx < n ? matched[nextIdx]!.start : resolvedDuration;
    const gapCount = nextIdx - idx;
    const availableSpan = Math.max(0.05 * gapCount, anchorStart - prevEnd);
    const slice = availableSpan / gapCount;
    const start = Math.round(prevEnd * 1000) / 1000;
    const end = Math.round(Math.max(start + 0.04, prevEnd + slice) * 1000) / 1000;
    timings.push({ w: token.w, start, end, sentenceIndex: token.sentenceIndex });
  }

  return {
    timings,
    durationSeconds: Math.max(resolvedDuration, timings[timings.length - 1]?.end ?? resolvedDuration),
    exact: true,
  };
}

/**
 * Finds the currently spoken word index for live synchronized transcript highlighting.
 *
 * Uses O(log n) monotonic binary search and holds the most recently spoken word across
 * natural inter-word / inter-sentence silent gaps so the highlight NEVER glitches back to word 0.
 * Includes a tiny 30ms visual lead-in so word transitions feel crisp on consonant onset.
 */
export function findActiveWordIndex(
  timings: readonly AiClipWordTiming[],
  currentTimeSec: number,
): number {
  const len = timings.length;
  if (len === 0 || !Number.isFinite(currentTimeSec)) return -1;

  // Tiny 30ms lead-in compensates for display paint latency so highlight lands right on speech onset.
  const t = currentTimeSec + 0.03;

  const first = timings[0]!;
  if (t < first.start) {
    // Hold word 0 once playback has started and is within the brief initial lead-in
    return currentTimeSec > 0.02 ? 0 : -1;
  }

  const last = timings[len - 1]!;
  if (t >= last.start) {
    return len - 1;
  }

  // Binary search for the rightmost word with `word.start <= t`
  let lo = 0;
  let hi = len - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (timings[mid]!.start <= t) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // `hi` is the exact active word (if `t < timings[hi].end`) or the last spoken word
  // right before a silent pause/gap — holding cleanly without ever snapping back to 0.
  return Math.max(0, Math.min(len - 1, hi));
}
