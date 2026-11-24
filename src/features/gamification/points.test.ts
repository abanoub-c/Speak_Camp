import { describe, expect, it } from "vitest";
import type { CampGoal } from "@/types/domain";
import {
  calculatePracticeMinutePoints,
  detectNewPersonalBests,
  detectNewlyAchievedGoals,
} from "./points";

describe("features/gamification/points", () => {
  it("caps daily practice-minute points at 60/day", () => {
    expect(calculatePracticeMinutePoints(600, 0)).toBe(10); // 10 min
    expect(calculatePracticeMinutePoints(90, 0)).toBe(1); // floors partial minute
    expect(calculatePracticeMinutePoints(1200, 55)).toBe(5); // capped at 60
    expect(calculatePracticeMinutePoints(600, 60)).toBe(0); // cap already reached
  });

  it("detects direction-aware personal bests only when beating a prior baseline", () => {
    const hits = detectNewPersonalBests(
      [
        { metricKey: "wpm", value: 142 }, // higher is better -> beats 135
        { metricKey: "fillers_per_min", value: 1.5 }, // lower is better -> beats 2.2
        { metricKey: "grammar_score", value: 80 }, // worse than 88 -> not PB
        { metricKey: "pron_score", value: 91 }, // no prior baseline -> not PB
      ],
      {
        wpm: 135,
        fillers_per_min: 2.2,
        grammar_score: 88,
      },
    );

    expect(hits.map((h) => h.metricKey)).toEqual(["wpm", "fillers_per_min"]);
    expect(hits[0]).toMatchObject({ metricKey: "wpm", newValue: 142, previousBest: 135 });
    expect(hits[1]).toMatchObject({
      metricKey: "fillers_per_min",
      newValue: 1.5,
      previousBest: 2.2,
    });
  });

  it("detects newly achieved camp goals while skipping already-achieved or null-target goals", () => {
    const goals: CampGoal[] = [
      { id: "g1", camp_id: "c1", metric_key: "wpm", target: 130, direction: "gte", achieved_at: null },
      {
        id: "g2",
        camp_id: "c1",
        metric_key: "fillers_per_min",
        target: 2,
        direction: "lte",
        achieved_at: null,
      },
      {
        id: "g3",
        camp_id: "c1",
        metric_key: "grammar_score",
        target: 85,
        direction: "gte",
        achieved_at: "2026-11-20T00:00:00Z", // already achieved
      },
      {
        id: "g4",
        camp_id: "c1",
        metric_key: "pron_score",
        target: null, // tracking only
        direction: "gte",
        achieved_at: null,
      },
    ];

    const achieved = detectNewlyAchievedGoals(goals, {
      wpm: 134,
      fillers_per_min: 2.4, // misses <= 2
      grammar_score: 92,
      pron_score: 90,
    });

    expect(achieved).toHaveLength(1);
    expect(achieved[0]).toMatchObject({ goalId: "g1", metricKey: "wpm", achievedValue: 134 });
  });
});
