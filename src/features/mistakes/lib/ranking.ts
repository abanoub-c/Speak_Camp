import type { MistakeRecord, MistakeStatus, MistakeType } from "@/types/domain";

/**
 * Exponential decay half-life (~10 days, tau = 14 days) for recency weighting.
 * Priority = occurrences * exp(-daysSinceLastSeen / 14) (PRD §3.9: frequency × recency).
 */
const RECENCY_DECAY_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function computeMistakePriorityScore(
  occurrences: number,
  lastSeenAt: string,
  nowMs: number = Date.now(),
): number {
  const safeOccurrences = Math.max(0, occurrences);
  if (safeOccurrences === 0) return 0;

  const lastSeenMs = Date.parse(lastSeenAt);
  const daysSince = Number.isFinite(lastSeenMs)
    ? Math.max(0, (nowMs - lastSeenMs) / MS_PER_DAY)
    : RECENCY_DECAY_DAYS;

  const recencyWeight = Math.exp(-daysSince / RECENCY_DECAY_DAYS);
  const raw = safeOccurrences * recencyWeight;
  return Math.round(raw * 100) / 100;
}

export function getPriorityTier(
  priorityScore: number,
  status: MistakeStatus,
): "high" | "medium" | "low" {
  if (status === "mastered") return "low";
  if (priorityScore >= 2.5) return "high";
  if (priorityScore >= 1.1) return "medium";
  return "low";
}

export type MistakeStatusFilter = "active" | "open" | "practicing" | "mastered" | "all";
export type MistakeTypeFilter = "all" | MistakeType;

export interface RankFilterOptions {
  statusFilter?: MistakeStatusFilter;
  typeFilter?: MistakeTypeFilter;
  search?: string;
  nowMs?: number;
}

export interface RankedMistake<T extends MistakeRecord = MistakeRecord> {
  item: T;
  priorityScore: number;
  priorityTier: "high" | "medium" | "low";
}

const STATUS_GROUP_ORDER: Record<MistakeStatus, number> = {
  open: 0,
  practicing: 0,
  mastered: 1,
};

/**
 * Ranks mistakes by frequency × recency, keeping active (`open`/`practicing`) items
 * ahead of `mastered` items when viewing "all", and applies type/status/search filters.
 */
export function rankAndFilterMistakes<T extends MistakeRecord>(
  mistakes: readonly T[],
  options: RankFilterOptions = {},
): RankedMistake<T>[] {
  const statusFilter = options.statusFilter ?? "active";
  const typeFilter = options.typeFilter ?? "all";
  const search = options.search?.trim().toLowerCase() ?? "";
  const nowMs = options.nowMs ?? Date.now();

  const filtered = mistakes.filter((m) => {
    if (statusFilter === "active" && m.status === "mastered") return false;
    if (
      statusFilter !== "active" &&
      statusFilter !== "all" &&
      m.status !== statusFilter
    ) {
      return false;
    }

    if (typeFilter !== "all" && m.type !== typeFilter) {
      return false;
    }

    if (search.length > 0) {
      const haystack = `${m.title} ${m.explanation} ${m.key} ${m.type}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });

  return filtered
    .map((item) => {
      const priorityScore = computeMistakePriorityScore(item.occurrences, item.last_seen_at, nowMs);
      return {
        item,
        priorityScore,
        priorityTier: getPriorityTier(priorityScore, item.status),
      };
    })
    .sort((a, b) => {
      const groupDiff = STATUS_GROUP_ORDER[a.item.status] - STATUS_GROUP_ORDER[b.item.status];
      if (groupDiff !== 0) return groupDiff;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return Date.parse(b.item.last_seen_at) - Date.parse(a.item.last_seen_at);
    });
}
