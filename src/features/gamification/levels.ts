import {
  getLevelProgressPercent,
  getLevelTitle,
  pointsForNextLevel,
  totalPointsToReachLevel,
} from "@/types/domain";

export {
  getLevelProgressPercent,
  getLevelTitle,
  pointsForNextLevel,
  totalPointsToReachLevel,
};

export interface LevelTierInfo {
  minLevel: number;
  maxLevel: number | null;
  title: string;
  tagline: string;
}

/**
 * Camp-themed level rank tiers from `docs/01_PRD.md §3.12`.
 */
export const LEVEL_TIERS: readonly LevelTierInfo[] = [
  { minLevel: 1, maxLevel: 4, title: "Camper", tagline: "Building the daily campfire habit" },
  { minLevel: 5, maxLevel: 9, title: "Scout", tagline: "Finding your speaking rhythm" },
  { minLevel: 10, maxLevel: 14, title: "Trailblazer", tagline: "Confident cadence on every trail" },
  { minLevel: 15, maxLevel: 19, title: "Ranger", tagline: "Sharp accuracy under pressure" },
  { minLevel: 20, maxLevel: 29, title: "Guide", tagline: "Natural fluency and poise" },
  { minLevel: 30, maxLevel: null, title: "Summit Master", tagline: "Mastery at the speaking summit" },
] as const;

/**
 * Computes the user's level from `lifetime_points` matching SQL `calculate_level_from_points`:
 * points needed for level L -> L+1 = 100 + 50 * (L - 1).
 */
export function calculateLevelFromLifetimePoints(lifetimePoints: number): number {
  let remaining = Math.max(0, Math.floor(lifetimePoints));
  let level = 1;
  while (true) {
    const needed = pointsForNextLevel(level);
    if (remaining < needed) break;
    remaining -= needed;
    level += 1;
  }
  return level;
}

export interface LevelSummary {
  level: number;
  title: string;
  tagline: string;
  lifetimePoints: number;
  pointsIntoLevel: number;
  pointsForThisLevel: number;
  pointsRemaining: number;
  progressPercent: number;
  nextLevel: number;
  nextTitle: string;
  nextTierChanges: boolean;
}

export function getLevelTier(level: number): LevelTierInfo {
  const safe = Math.max(1, Math.floor(level));
  for (let i = LEVEL_TIERS.length - 1; i >= 0; i--) {
    const tier = LEVEL_TIERS[i]!;
    if (safe >= tier.minLevel) return tier;
  }
  return LEVEL_TIERS[0]!;
}

/**
 * Builds complete display metrics for the user's current level and progress toward the next level.
 */
export function getLevelSummary(lifetimePoints: number): LevelSummary {
  const safePoints = Math.max(0, Math.floor(lifetimePoints));
  const level = calculateLevelFromLifetimePoints(safePoints);
  const tier = getLevelTier(level);
  const nextLevel = level + 1;
  const nextTier = getLevelTier(nextLevel);
  const basePoints = totalPointsToReachLevel(level);
  const pointsForThisLevel = pointsForNextLevel(level);
  const pointsIntoLevel = Math.max(0, safePoints - basePoints);
  const pointsRemaining = Math.max(0, pointsForThisLevel - pointsIntoLevel);
  const progressPercent = getLevelProgressPercent(safePoints, level);

  return {
    level,
    title: tier.title,
    tagline: tier.tagline,
    lifetimePoints: safePoints,
    pointsIntoLevel,
    pointsForThisLevel,
    pointsRemaining,
    progressPercent,
    nextLevel,
    nextTitle: nextTier.title,
    nextTierChanges: nextTier.title !== tier.title,
  };
}
