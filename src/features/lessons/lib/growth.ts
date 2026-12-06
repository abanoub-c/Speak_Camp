import { CEFR_LEVELS, type CefrLevel } from "@/types/domain";
import {
  GROWTH_CATALOG,
  type GrowthCatalogItem,
  type GrowthSignalType,
} from "../content/growth-catalog";

export interface RecentMetricAverages {
  linkersCountAvg?: number | null;
  complexSentenceRatioAvg?: number | null;
  longPausesPerMinAvg?: number | null;
  fillersPerMinAvg?: number | null;
  vocabLevelAvg?: number | null;
}

export interface DetectedGrowthSignal {
  signal: GrowthSignalType;
  severity: number;
  reason: string;
}

function cefrRank(level: CefrLevel): number {
  const idx = CEFR_LEVELS.indexOf(level);
  return idx === -1 ? 2 : idx;
}

/**
 * Checks whether a growth lesson fits the learner's current CEFR readiness window
 * (Pienemann's Teachability Hypothesis: target at or just above current level).
 */
export function isGrowthItemReadyForCefr(item: GrowthCatalogItem, userCefr: CefrLevel): boolean {
  const userIdx = cefrRank(userCefr);
  const minIdx = cefrRank(item.minCefr);
  const maxIdx = cefrRank(item.maxCefr);
  return userIdx >= minIdx && userIdx <= maxIdx + 1;
}

/**
 * Detects learner "avoidance" & fluency growth opportunities from recent 14-day metric averages.
 */
export function detectGrowthSignals(averages: RecentMetricAverages): DetectedGrowthSignal[] {
  const signals: DetectedGrowthSignal[] = [];

  if (typeof averages.longPausesPerMinAvg === "number" && averages.longPausesPerMinAvg >= 2.5) {
    signals.push({
      signal: "pauses",
      severity: Math.min(3, averages.longPausesPerMinAvg / 2),
      reason: `Long pauses averaged ${averages.longPausesPerMinAvg.toFixed(1)}/min recently`,
    });
  }

  if (typeof averages.fillersPerMinAvg === "number" && averages.fillersPerMinAvg >= 2.5) {
    signals.push({
      signal: "fillers",
      severity: Math.min(3, averages.fillersPerMinAvg / 2),
      reason: `Filler words averaged ${averages.fillersPerMinAvg.toFixed(1)}/min recently`,
    });
  }

  if (typeof averages.linkersCountAvg === "number" && averages.linkersCountAvg < 3) {
    signals.push({
      signal: "linkers",
      severity: Math.min(3, (3.5 - averages.linkersCountAvg) * 0.9),
      reason: `You averaged ${averages.linkersCountAvg.toFixed(1)} linking words per clip`,
    });
  }

  if (
    typeof averages.complexSentenceRatioAvg === "number" &&
    averages.complexSentenceRatioAvg < 0.28
  ) {
    signals.push({
      signal: "structure",
      severity: Math.min(3, (0.35 - averages.complexSentenceRatioAvg) * 6),
      reason: "Adding complex clauses will lift sentence variety",
    });
  }

  if (typeof averages.vocabLevelAvg === "number" && averages.vocabLevelAvg < 18) {
    signals.push({
      signal: "vocab",
      severity: Math.min(2.5, (20 - averages.vocabLevelAvg) / 8),
      reason: "Natural collocations will boost vocabulary range",
    });
  }

  // Default balanced priority when a brand-new user has no metric history yet
  if (signals.length === 0) {
    signals.push(
      { signal: "pauses", severity: 1.4, reason: "Fluency chunks reduce hesitation from day one" },
      { signal: "linkers", severity: 1.3, reason: "Linking phrases make ideas flow naturally" },
      { signal: "vocab", severity: 1.2, reason: "High-frequency spoken chunks boost confidence" },
      { signal: "structure", severity: 1.1, reason: "Sentence frames build spoken variety" },
    );
  }

  return signals.sort((a, b) => b.severity - a.severity);
}

export interface PickGrowthLessonInput {
  userCefr: CefrLevel;
  averages: RecentMetricAverages;
  recentTargetKeys: ReadonlySet<string>;
  learnedTargetKeys: ReadonlySet<string>;
}

export interface PickedGrowthLesson {
  item: GrowthCatalogItem;
  reasonSummary: string;
}

/**
 * Picks the best next growth lesson matched to the learner's metric signals and CEFR readiness,
 * avoiding already-learned or recently taught items.
 */
export function pickGrowthLesson(input: PickGrowthLessonInput): PickedGrowthLesson {
  const signals = detectGrowthSignals(input.averages);
  const readyCatalog = GROWTH_CATALOG.filter((item) =>
    isGrowthItemReadyForCefr(item, input.userCefr),
  );
  const pool = readyCatalog.length > 0 ? readyCatalog : [...GROWTH_CATALOG];

  // Try matching highest-priority signal first, excluding learned & recent
  for (const sig of signals) {
    const candidate = pool.find(
      (item) =>
        item.signal === sig.signal &&
        !input.learnedTargetKeys.has(item.key) &&
        !input.recentTargetKeys.has(item.key),
    );
    if (candidate) {
      return { item: candidate, reasonSummary: sig.reason };
    }
  }

  // Fallback: any unlearned, non-recent ready item
  const anyFresh = pool.find(
    (item) => !input.learnedTargetKeys.has(item.key) && !input.recentTargetKeys.has(item.key),
  );
  if (anyFresh) {
    return {
      item: anyFresh,
      reasonSummary: `New ${input.userCefr} speaking skill to expand your range`,
    };
  }

  // Last resort: first non-recent item (or catalog[0])
  const nonRecent = pool.find((item) => !input.recentTargetKeys.has(item.key)) ?? pool[0]!;
  return {
    item: nonRecent,
    reasonSummary: "Fresh speaking phrase to practice today",
  };
}
