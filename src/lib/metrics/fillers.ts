import { DEFAULT_FILLER_WORDS, type FillerOccurrence } from "@/types/domain";
import { normalizeWord, tokenizeTranscript } from "./tokens";

/**
 * Ambiguous words from `docs/04_METRICS.md §2`:
 * counted ONLY when the AI classifies them as fillers in context.
 */
export const AMBIGUOUS_FILLER_WORDS = new Set([
  "like",
  "so",
  "well",
  "right",
  "actually",
  "okay",
  "ok",
]);

export interface ResolvedFillerMatch {
  word: string;
  tokenIndex: number;
  tokenLength: number;
  charStart: number;
  charEnd: number;
  source: "lexicon" | "ai";
}

export interface FillerMetrics {
  /** Total contextual filler count. */
  fillers: number;
  /** Fillers per minute of trimmed duration (chart default). */
  fillersPerMin: number;
  /** `fillers / (wordCount + fillers) * 100` (%). */
  fillerRatio: number;
  /** Matched filler spans for transcript highlighting. */
  matches: ResolvedFillerMatch[];
}

export interface CalculateFillerInput {
  transcript: string;
  durationSec: number;
  wordCount: number;
  userFillerWords?: readonly string[];
  aiFillers?: readonly FillerOccurrence[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function normalizePhrase(phrase: string): string[] {
  return phrase
    .trim()
    .split(/\s+/)
    .map(normalizeWord)
    .filter(Boolean);
}

/**
 * Counts fillers by combining:
 * 1. Unambiguous fillers from the user's configured list (e.g. um, uh, er, ah, hmm, you know, I mean, basically, literally, kind of, sort of).
 * 2. Ambiguous fillers (like, so, well, right, actually, okay) ONLY when the AI classified them as fillers in context.
 */
export function calculateFillerMetrics(input: CalculateFillerInput): FillerMetrics {
  const { transcript, durationSec, wordCount } = input;
  const tokens = tokenizeTranscript(transcript);
  if (tokens.length === 0) {
    return { fillers: 0, fillersPerMin: 0, fillerRatio: 0, matches: [] };
  }

  const configuredList =
    input.userFillerWords && input.userFillerWords.length > 0
      ? input.userFillerWords
      : DEFAULT_FILLER_WORDS;

  const allowedPhrases = configuredList.map(normalizePhrase).filter((p) => p.length > 0);
  const unambiguousPhrases = allowedPhrases.filter(
    (parts) => !(parts.length === 1 && AMBIGUOUS_FILLER_WORDS.has(parts[0]!)),
  );
  // Sort longest multi-word phrases first ("you know", "kind of") to avoid partial overlaps.
  unambiguousPhrases.sort((a, b) => b.length - a.length);

  const allowedKeySet = new Set(allowedPhrases.map((p) => p.join(" ")));
  const occupiedIndices = new Set<number>();
  const matches: ResolvedFillerMatch[] = [];

  // 1. Scan unambiguous fillers directly from tokens.
  for (let i = 0; i < tokens.length; i++) {
    if (occupiedIndices.has(i)) continue;

    for (const phrase of unambiguousPhrases) {
      if (i + phrase.length > tokens.length) continue;
      let matched = true;
      for (let j = 0; j < phrase.length; j++) {
        if (occupiedIndices.has(i + j) || tokens[i + j]!.normalized !== phrase[j]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        for (let j = 0; j < phrase.length; j++) {
          occupiedIndices.add(i + j);
        }
        const first = tokens[i]!;
        const last = tokens[i + phrase.length - 1]!;
        matches.push({
          word: phrase.join(" "),
          tokenIndex: i,
          tokenLength: phrase.length,
          charStart: first.charStart,
          charEnd: last.charEnd,
          source: "lexicon",
        });
        break;
      }
    }
  }

  // 2. Merge AI-classified contextual fillers (especially ambiguous words like "like", "so", "well").
  for (const aiFiller of input.aiFillers ?? []) {
    const parts = normalizePhrase(aiFiller.word);
    if (parts.length === 0) continue;
    const key = parts.join(" ");

    // Respect user's filler list for ambiguous words; allow strict hesitations regardless.
    const isAmbiguous = parts.length === 1 && AMBIGUOUS_FILLER_WORDS.has(parts[0]!);
    if (isAmbiguous && !allowedKeySet.has(key)) {
      continue;
    }

    // Search near aiFiller.index first (LLMs occasionally drift by 1-3 token offsets).
    const hintIdx = Number.isFinite(aiFiller.index) ? Math.max(0, Math.round(aiFiller.index)) : 0;
    let foundIdx = -1;
    const searchOffsets = [0, -1, 1, -2, 2, -3, 3, -4, 4];

    for (const offset of searchOffsets) {
      const candidate = hintIdx + offset;
      if (candidate < 0 || candidate + parts.length > tokens.length) continue;
      let ok = true;
      for (let j = 0; j < parts.length; j++) {
        if (occupiedIndices.has(candidate + j) || tokens[candidate + j]!.normalized !== parts[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        foundIdx = candidate;
        break;
      }
    }

    if (foundIdx === -1) {
      // Fallback: find the first unoccupied exact match in the transcript.
      for (let i = 0; i <= tokens.length - parts.length; i++) {
        let ok = true;
        for (let j = 0; j < parts.length; j++) {
          if (occupiedIndices.has(i + j) || tokens[i + j]!.normalized !== parts[j]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          foundIdx = i;
          break;
        }
      }
    }

    if (foundIdx !== -1) {
      for (let j = 0; j < parts.length; j++) {
        occupiedIndices.add(foundIdx + j);
      }
      const first = tokens[foundIdx]!;
      const last = tokens[foundIdx + parts.length - 1]!;
      matches.push({
        word: key,
        tokenIndex: foundIdx,
        tokenLength: parts.length,
        charStart: first.charStart,
        charEnd: last.charEnd,
        source: "ai",
      });
    }
  }

  matches.sort((a, b) => a.charStart - b.charStart);

  const fillers = matches.length;
  const durationMin = durationSec > 0 ? durationSec / 60 : 0;
  const fillersPerMin = durationMin > 0 ? round2(fillers / durationMin) : 0;
  const denominator = wordCount + fillers;
  const fillerRatio = denominator > 0 ? round1((fillers / denominator) * 100) : 0;

  return {
    fillers,
    fillersPerMin,
    fillerRatio,
    matches,
  };
}
