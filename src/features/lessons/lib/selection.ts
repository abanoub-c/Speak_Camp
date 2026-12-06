import { CEFR_LEVELS, type CefrLevel, type LessonKind, type LessonSource } from "@/types/domain";
import { pickGrowthLesson, type RecentMetricAverages } from "./growth";
import type { QualifiedPattern } from "./patterns";

const RECENCY_TAU_DAYS = 14;
const COOLDOWN_DAYS = 3;
const RELAPSE_BOOST = 1.5;

function cefrIdx(level: CefrLevel): number {
  const idx = CEFR_LEVELS.indexOf(level);
  return idx === -1 ? 2 : idx;
}

/**
 * Readiness weight (0.4 – 1.0) inspired by Pienemann's Teachability Hypothesis:
 * avoid prioritizing advanced syntactic structures (conditionals, complex clauses) for A1 learners.
 */
export function getPatternReadinessWeight(key: string, userCefr: CefrLevel): number {
  const idx = cefrIdx(userCefr);
  const clean = key.toLowerCase();
  if (clean === "grammar:conditionals" || clean === "structure:sentence_variety") {
    return idx >= 2 ? 1.0 : 0.45; // B1+
  }
  if (clean === "grammar:collocation" || clean === "grammar:verb_form") {
    return idx >= 1 ? 1.0 : 0.6; // A2+
  }
  return 1.0;
}

export function mapMistakeTypeToLessonKind(type: string): LessonKind {
  if (type === "pronunciation") return "pronunciation";
  if (type === "filler" || type === "pause") return "fluency";
  if (type === "vocabulary") return "chunk";
  return "grammar_rule";
}

export interface ScoredFixPattern {
  pattern: QualifiedPattern;
  priorityScore: number;
  isRelapsed: boolean;
  inCooldown: boolean;
}

export interface RecentLessonSummary {
  localDate: string;
  source: LessonSource;
  targetKey: string;
  status: string;
}

export interface SelectTodayLessonInput {
  userCefr: CefrLevel;
  localToday: string;
  patterns: readonly QualifiedPattern[];
  recentLessons: readonly RecentLessonSummary[];
  relapsedTargetKeys: ReadonlySet<string>;
  learnedTargetKeys: ReadonlySet<string>;
  metricAverages: RecentMetricAverages;
  recentTotalWords?: number;
}

export interface SelectedLessonChoice {
  source: LessonSource;
  kind: LessonKind;
  targetKey: string;
  title: string;
  mistakeId: string | null;
  growthKey: string | null;
  reasonSummary: string;
  priorityScore: number;
  upcomingFixQueue: ScoredFixPattern[];
}

function diffCalendarDays(aIso: string, bIso: string): number {
  const a = Date.parse(`${aIso}T00:00:00Z`);
  const b = Date.parse(`${bIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((a - b) / (24 * 60 * 60 * 1000));
}

/**
 * Pure daily lesson selector (Phase 12 plan §5):
 * - priority = impact × frequency × readiness × recency × relapseBoost
 * - pinned_next always wins
 * - 3-day cooldown on recently taught targets (unless pinned or relapsed)
 * - ~70% fix / ~30% growth cadence (after 2 consecutive fix lessons → 1 growth lesson, or when no fix qualifies)
 */
export function selectTodayLesson(input: SelectTodayLessonInput): SelectedLessonChoice {
  const recentWindowKeys = new Set<string>();
  for (const lesson of input.recentLessons) {
    const gap = diffCalendarDays(input.localToday, lesson.localDate);
    if (gap >= 0 && gap <= COOLDOWN_DAYS) {
      recentWindowKeys.add(lesson.targetKey);
    }
  }

  // Normalized word denominator (default 600 words ~ 5 minutes of speech)
  const wordHundreds = Math.max(1, (input.recentTotalWords ?? 600) / 100);

  const qualified = input.patterns.filter((p) => p.qualified);
  const scored: ScoredFixPattern[] = qualified
    .map((pattern) => {
      const isRelapsed = input.relapsedTargetKeys.has(pattern.mistake.key);
      const inCooldown = recentWindowKeys.has(pattern.mistake.key) && !pattern.mistake.pinned_next && !isRelapsed;
      const freqRate = Math.min(10, Math.max(0.5, pattern.occurrences / wordHundreds));
      const readiness = getPatternReadinessWeight(pattern.mistake.key, input.userCefr);
      const recency = Math.exp(-pattern.daysSinceLastSeen / RECENCY_TAU_DAYS);
      const boost = isRelapsed ? RELAPSE_BOOST : 1.0;
      const raw = pattern.impact * freqRate * readiness * recency * boost;
      return {
        pattern,
        priorityScore: Math.round(raw * 100) / 100,
        isRelapsed,
        inCooldown,
      };
    })
    .sort((a, b) => {
      if (a.pattern.mistake.pinned_next !== b.pattern.mistake.pinned_next) {
        return a.pattern.mistake.pinned_next ? -1 : 1;
      }
      if (a.inCooldown !== b.inCooldown) {
        return a.inCooldown ? 1 : -1;
      }
      return b.priorityScore - a.priorityScore;
    });

  const eligibleFix = scored.filter((s) => !s.inCooldown);
  const pinnedWinner = eligibleFix.find((s) => s.pattern.mistake.pinned_next);

  // Check 70/30 cadence: last 2 non-skipped lessons were both 'fix'
  const lastTwoNonSkipped = input.recentLessons
    .filter((l) => l.status !== "skipped" && l.localDate < input.localToday)
    .sort((a, b) => (a.localDate < b.localDate ? 1 : -1))
    .slice(0, 2);

  const dueForGrowth =
    lastTwoNonSkipped.length === 2 && lastTwoNonSkipped.every((l) => l.source === "fix");

  const hasRelapsedFix = eligibleFix.some((s) => s.isRelapsed);

  // 1. Pinned fix always wins
  if (pinnedWinner) {
    return buildFixChoice(pinnedWinner, scored, "Pinned as your next lesson");
  }

  // 2. Choose growth if due on 70/30 cadence (unless a relapsed mistake needs urgent attention) OR no eligible fix exists
  if ((!hasRelapsedFix && dueForGrowth) || eligibleFix.length === 0) {
    const allRecentTargetKeys = new Set(input.recentLessons.slice(0, 10).map((l) => l.targetKey));
    const growth = pickGrowthLesson({
      userCefr: input.userCefr,
      averages: input.metricAverages,
      recentTargetKeys: allRecentTargetKeys,
      learnedTargetKeys: input.learnedTargetKeys,
    });

    return {
      source: "growth",
      kind: growth.item.kind,
      targetKey: growth.item.key,
      title: growth.item.title,
      mistakeId: null,
      growthKey: growth.item.key,
      reasonSummary: growth.reasonSummary,
      priorityScore: 0,
      upcomingFixQueue: eligibleFix.slice(0, 3),
    };
  }

  // 3. Otherwise pick top-ranked fix pattern
  const winner = eligibleFix[0]!;
  const sessionsLabel =
    winner.pattern.distinctSessions === 1
      ? "1 session"
      : `${winner.pattern.distinctSessions} sessions`;
  const reason = winner.isRelapsed
    ? `Came back recently — seen ${winner.pattern.occurrences}× across ${sessionsLabel}`
    : `Seen ${winner.pattern.occurrences}× across ${sessionsLabel}`;

  return buildFixChoice(winner, scored, reason);
}

function buildFixChoice(
  winner: ScoredFixPattern,
  allScored: ScoredFixPattern[],
  reasonSummary: string,
): SelectedLessonChoice {
  return {
    source: "fix",
    kind: mapMistakeTypeToLessonKind(winner.pattern.mistake.type),
    targetKey: winner.pattern.mistake.key,
    title: winner.pattern.mistake.title,
    mistakeId: winner.pattern.mistake.id,
    growthKey: null,
    reasonSummary,
    priorityScore: winner.priorityScore,
    upcomingFixQueue: allScored
      .filter((s) => s.pattern.mistake.id !== winner.pattern.mistake.id && !s.inCooldown)
      .slice(0, 3),
  };
}
