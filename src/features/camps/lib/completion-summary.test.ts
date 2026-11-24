import { describe, expect, it } from "vitest";
import type { SessionMetricObservation } from "@/features/progress/lib/series";
import type { CampGoal } from "@/types/domain";
import { buildCampCompletionReport } from "./completion-summary";

function obs(date: string, value: number): SessionMetricObservation {
  return {
    date,
    value,
    sessionId: `sess-${date}`,
    sessionLabel: "Repeat Talk",
    exerciseType: "repeat_talk",
    campId: "camp-1",
  };
}

describe("buildCampCompletionReport", () => {
  it("compares first 3 days vs last 3 days with direction-aware improvement", () => {
    const observationsByMetric: Record<string, SessionMetricObservation[]> = {
      wpm: [
        obs("2026-10-01", 100),
        obs("2026-10-02", 105),
        obs("2026-10-03", 110),
        obs("2026-10-10", 120),
        obs("2026-10-18", 130),
        obs("2026-10-19", 135),
        obs("2026-10-20", 140),
      ],
      fillers_per_min: [
        obs("2026-10-01", 6.0),
        obs("2026-10-02", 5.5),
        obs("2026-10-03", 5.0),
        obs("2026-10-10", 3.5),
        obs("2026-10-18", 2.5),
        obs("2026-10-19", 2.0),
        obs("2026-10-20", 1.5),
      ],
    };

    const goals: CampGoal[] = [
      {
        id: "g1",
        camp_id: "camp-1",
        metric_key: "wpm",
        target: 130,
        direction: "gte",
        achieved_at: null,
      },
      {
        id: "g2",
        camp_id: "camp-1",
        metric_key: "fillers_per_min",
        target: 2.5,
        direction: "lte",
        achieved_at: null,
      },
    ];

    const report = buildCampCompletionReport(observationsByMetric, goals);
    expect(report.comparisons).toHaveLength(2);
    expect(report.improvedCount).toBe(2);
    expect(report.goalsWithTargetCount).toBe(2);
    expect(report.goalsAchievedCount).toBe(2);

    const wpm = report.comparisons[0]!;
    expect(wpm.beforeAvg).toBe(105);
    expect(wpm.afterAvg).toBe(135);
    expect(wpm.beforeDaysCount).toBe(3);
    expect(wpm.afterDaysCount).toBe(3);
    expect(wpm.delta).toBe(30);
    expect(wpm.improved).toBe(true);
    expect(wpm.goalAchieved).toBe(true);

    const fillers = report.comparisons[1]!;
    expect(fillers.beforeAvg).toBe(5.5);
    expect(fillers.afterAvg).toBe(2);
    expect(fillers.delta).toBe(-3.5);
    expect(fillers.improved).toBe(true); // lower is better
    expect(fillers.goalAchieved).toBe(true);
  });

  it("uses non-overlapping split when camp has fewer than 6 practiced days", () => {
    const observationsByMetric: Record<string, SessionMetricObservation[]> = {
      wpm: [
        obs("2026-10-01", 100),
        obs("2026-10-02", 104),
        obs("2026-10-03", 112),
        obs("2026-10-04", 120),
      ],
    };

    const report = buildCampCompletionReport(observationsByMetric, []);
    const wpm = report.comparisons[0]!;
    expect(wpm.beforeDaysCount).toBe(2);
    expect(wpm.afterDaysCount).toBe(2);
    expect(wpm.beforeAvg).toBe(102);
    expect(wpm.afterAvg).toBe(116);
    expect(wpm.improved).toBe(true);
  });

  it("handles a single practiced day without fabricating a delta", () => {
    const report = buildCampCompletionReport(
      { wpm: [obs("2026-10-01", 118)] },
      [],
    );
    const wpm = report.comparisons[0]!;
    expect(wpm.singleDay).toBe(true);
    expect(wpm.beforeAvg).toBe(118);
    expect(wpm.afterAvg).toBe(118);
    expect(wpm.deltaPercent).toBeNull();
    expect(wpm.improved).toBeNull();
  });
});
