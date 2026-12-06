import type { MistakeRecord, PatternImpact } from "@/types/domain";
import { getPatternImpact } from "./impact";

/**
 * Research-backed noise filters (Corder 1967 errors vs. slips; Phase 12 plan §4 & §5):
 * - A pattern qualifies as a real recurring habit once seen >= 3 times across >= 2 distinct sessions.
 * - Patterns unseen for > 30 days are auto-archived out of active selection (kept in History).
 */
export const MIN_PATTERN_OCCURRENCES = 3;
export const MIN_PATTERN_SESSIONS = 2;
export const STALE_ARCHIVE_DAYS = 30;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface OccurrenceSessionStats {
  totalOccurrences: number;
  distinctSessions: number;
  latestRecordingId: string | null;
  latestOriginal: string;
  latestCorrection: string;
  latestContext: string;
}

export interface QualifiedPattern {
  mistake: MistakeRecord;
  occurrences: number;
  distinctSessions: number;
  impact: PatternImpact;
  daysSinceLastSeen: number;
  isStale: boolean;
  isArchived: boolean;
  isSlip: boolean;
  qualified: boolean;
  latestRecordingId: string | null;
  latestOriginal: string;
  latestCorrection: string;
  latestContext: string;
}

export function computeDaysSince(isoDate: string, nowMs: number = Date.now()): number {
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return STALE_ARCHIVE_DAYS;
  return Math.max(0, (nowMs - parsed) / MS_PER_DAY);
}

export function isPatternStale(lastSeenAt: string, nowMs: number = Date.now()): boolean {
  return computeDaysSince(lastSeenAt, nowMs) > STALE_ARCHIVE_DAYS;
}

/**
 * Detects legacy pre-Phase-12 per-word pronunciation keys (e.g. `pronunciation:thought`)
 * that should be soft-archived after rebuilding sound patterns.
 */
const CANONICAL_PRONUNCIATION_KEYS = new Set<string>([
  "pronunciation:word_stress",
  "pronunciation:sound_v_b",
  "pronunciation:sound_r_l",
  "pronunciation:sound_p_b",
  "pronunciation:short_long_vowel",
  "pronunciation:consonant_cluster",
  "pronunciation:final_consonant",
  "pronunciation:sound_th",
  "pronunciation:word_clarity",
]);

export function isLegacyWordPronunciationKey(key: string): boolean {
  const clean = key.trim().toLowerCase();
  return clean.startsWith("pronunciation:") && !CANONICAL_PRONUNCIATION_KEYS.has(clean);
}

/**
 * Evaluates raw mistake rows + per-mistake occurrence session stats into clean pattern objects,
 * applying the slip filter (>= 3 occurrences across >= 2 distinct sessions) and 30-day staleness rule.
 */
export function evaluatePatterns(
  mistakes: readonly MistakeRecord[],
  statsByMistakeId: ReadonlyMap<string, OccurrenceSessionStats>,
  nowMs: number = Date.now(),
): QualifiedPattern[] {
  return mistakes.map((mistake) => {
    const stats = statsByMistakeId.get(mistake.id);
    const occurrences = Math.max(mistake.occurrences, stats?.totalOccurrences ?? 0);
    // If legacy rows have no session_id populated yet, estimate >= 2 sessions when occurrences >= 3
    const distinctSessions = stats?.distinctSessions ?? (occurrences >= MIN_PATTERN_OCCURRENCES ? 1 : 0);
    const daysSinceLastSeen = computeDaysSince(mistake.last_seen_at, nowMs);
    const isStale = daysSinceLastSeen > STALE_ARCHIVE_DAYS;
    const isArchived = Boolean(mistake.archived_at) || isStale;
    const isSlip =
      !mistake.pinned_next &&
      (occurrences < MIN_PATTERN_OCCURRENCES || distinctSessions < MIN_PATTERN_SESSIONS);
    const impact = mistake.impact ?? getPatternImpact(mistake.key);
    const qualified = !isArchived && mistake.status !== "mastered" && !isSlip;

    return {
      mistake,
      occurrences,
      distinctSessions,
      impact,
      daysSinceLastSeen,
      isStale,
      isArchived,
      isSlip,
      qualified,
      latestRecordingId: stats?.latestRecordingId ?? null,
      latestOriginal: stats?.latestOriginal ?? "",
      latestCorrection: stats?.latestCorrection ?? "",
      latestContext: stats?.latestContext ?? "",
    };
  });
}
