import { describe, expect, it } from "vitest";
import type { MistakeRecord } from "@/types/domain";
import { computeMistakePriorityScore, rankAndFilterMistakes } from "./ranking";

const NOW = Date.parse("2026-11-24T12:00:00.000Z");

function makeMistake(overrides: Partial<MistakeRecord>): MistakeRecord {
  return {
    id: overrides.id ?? "m-1",
    user_id: "u-1",
    type: overrides.type ?? "grammar",
    key: overrides.key ?? "grammar:subject_verb_agreement",
    title: overrides.title ?? "Subject–verb agreement",
    explanation: overrides.explanation ?? "",
    examples: [],
    drill_pack: null,
    occurrences: overrides.occurrences ?? 3,
    impact: overrides.impact ?? 2,
    archived_at: overrides.archived_at ?? null,
    pinned_next: overrides.pinned_next ?? false,
    last_seen_at: overrides.last_seen_at ?? "2026-11-24T10:00:00.000Z",
    status: overrides.status ?? "open",
    consecutive_drill_passes: overrides.consecutive_drill_passes ?? 0,
    clean_sessions_since_practice: overrides.clean_sessions_since_practice ?? 0,
    last_practiced_at: null,
    mastered_at: overrides.mastered_at ?? null,
    created_at: "2026-11-01T10:00:00.000Z",
    updated_at: "2026-11-24T10:00:00.000Z",
  };
}

describe("computeMistakePriorityScore", () => {
  it("rewards both higher frequency and more recent sightings", () => {
    const recentHigh = computeMistakePriorityScore(6, "2026-11-24T12:00:00.000Z", NOW);
    const oldHigh = computeMistakePriorityScore(6, "2026-10-25T12:00:00.000Z", NOW);
    const recentLow = computeMistakePriorityScore(2, "2026-11-24T12:00:00.000Z", NOW);

    expect(recentHigh).toBeGreaterThan(recentLow);
    expect(recentHigh).toBeGreaterThan(oldHigh);
    expect(recentLow).toBeGreaterThan(oldHigh); // 2 * 1.0 > 6 * exp(-30/14) (~0.70)
  });
});

describe("rankAndFilterMistakes", () => {
  it("sorts active mistakes by frequency x recency and pushes mastered after active in 'all'", () => {
    const items = [
      makeMistake({
        id: "stale",
        title: "Stale mistake",
        occurrences: 4,
        last_seen_at: "2026-10-20T12:00:00.000Z",
        status: "open",
      }),
      makeMistake({
        id: "mastered",
        title: "Mastered mistake",
        occurrences: 10,
        last_seen_at: "2026-11-24T11:00:00.000Z",
        status: "mastered",
      }),
      makeMistake({
        id: "urgent",
        title: "Urgent mistake",
        occurrences: 5,
        last_seen_at: "2026-11-24T11:00:00.000Z",
        status: "practicing",
      }),
    ];

    const active = rankAndFilterMistakes(items, { statusFilter: "active", nowMs: NOW });
    expect(active.map((r) => r.item.id)).toEqual(["urgent", "stale"]);
    expect(active[0]?.priorityTier).toBe("high");

    const all = rankAndFilterMistakes(items, { statusFilter: "all", nowMs: NOW });
    expect(all.map((r) => r.item.id)).toEqual(["urgent", "stale", "mastered"]);
  });

  it("filters by type and search query", () => {
    const items = [
      makeMistake({
        id: "g1",
        type: "grammar",
        key: "grammar:subject_verb_agreement",
        title: "Subject–verb agreement",
      }),
      makeMistake({
        id: "f1",
        type: "filler",
        key: "filler:like",
        title: "Overusing 'like'",
      }),
    ];

    const fillers = rankAndFilterMistakes(items, { typeFilter: "filler", nowMs: NOW });
    expect(fillers.map((r) => r.item.id)).toEqual(["f1"]);

    const searched = rankAndFilterMistakes(items, { search: "subject", nowMs: NOW });
    expect(searched.map((r) => r.item.id)).toEqual(["g1"]);
  });
});
