/**
 * Word tokenization helpers matching `docs/04_METRICS.md §1`:
 * - Tokenize on whitespace/punctuation.
 * - Contractions (e.g. "don't", "I'm", "we've") count as 1 word.
 * - Strict vocal hesitation fillers (um, uh, er, ah, hmm) are excluded from `wordCount`
 *   and counted separately under filler metrics.
 */

export const STRICT_HESITATION_FILLERS = new Set([
  "um",
  "umm",
  "uh",
  "uhh",
  "er",
  "err",
  "ah",
  "ahh",
  "hmm",
  "hm",
  "erm",
]);

export interface TokenSpan {
  /** Raw token text as it appeared in the transcript. */
  raw: string;
  /** Lowercased normalized word (inner apostrophes/hyphens kept). */
  normalized: string;
  /** 0-based token index in the tokenized stream. */
  index: number;
  /** Character start offset in the original transcript string. */
  charStart: number;
  /** Character end offset (exclusive) in the original transcript string. */
  charEnd: number;
  /** True if this token is a strict hesitation vocalization (um/uh/er/ah/hmm). */
  isHesitation: boolean;
}

const WORD_REGEX = /[A-Za-z0-9]+(?:['’`-][A-Za-z0-9]+)*/g;

export function normalizeWord(token: string): string {
  return token
    .replace(/’/g, "'")
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
}

export function tokenizeTranscript(transcript: string): TokenSpan[] {
  if (!transcript) return [];
  const spans: TokenSpan[] = [];
  let match: RegExpExecArray | null;
  WORD_REGEX.lastIndex = 0;

  while ((match = WORD_REGEX.exec(transcript)) !== null) {
    const raw = match[0];
    const normalized = normalizeWord(raw);
    if (!normalized) continue;
    spans.push({
      raw,
      normalized,
      index: spans.length,
      charStart: match.index,
      charEnd: match.index + raw.length,
      isHesitation: STRICT_HESITATION_FILLERS.has(normalized),
    });
  }

  return spans;
}

/**
 * Returns non-hesitation spoken words (used for WPM, lexical diversity, errors/100w).
 */
export function extractSpokenWords(transcript: string): string[] {
  return tokenizeTranscript(transcript)
    .filter((t) => !t.isHesitation)
    .map((t) => t.normalized);
}

export function countSpokenWords(transcript: string): number {
  return extractSpokenWords(transcript).length;
}
