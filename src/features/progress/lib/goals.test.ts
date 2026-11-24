import { describe, expect, it } from "vitest";
import { evaluateGoalProgress } from "./goals";

describe("evaluateGoalProgress", () => {
  it("handles tracking-only metrics without numeric target", () => {
    const res = evaluateGoalProgress({
      currentValue: 120,
      target: null,
      direction: "gte",
    });
    expect(res.status).toBe("tracking_only");
    expect(res.progressPercent).toBe(100);
    expect(res.isAchieved).toBe(false);
  });

  it("handles missing data", () => {
    const res = evaluateGoalProgress({
      currentValue: null,
      target: 130,
      direction: "gte",
    });
    expect(res.status).toBe("no_data");
    expect(res.progressPercent).toBe(0);
  });

  it("marks gte goals as achieved, on_track, or behind accurately", () => {
    expect(
      evaluateGoalProgress({ currentValue: 132, target: 130, direction: "gte" }),
    ).toMatchObject({ status: "achieved", progressPercent: 100, isAchieved: true });

    // 118 / 130 = 91% -> on_track
    expect(
      evaluateGoalProgress({ currentValue: 118, target: 130, direction: "gte" }),
    ).toMatchObject({ status: "on_track", progressPercent: 91, isAchieved: false });

    // 90 / 130 = 69%, trending up (+12%) -> on_track
    expect(
      evaluateGoalProgress({ currentValue: 90, target: 130, direction: "gte", deltaPct: 12 }),
    ).toMatchObject({ status: "on_track", progressPercent: 69 });

    // 70 / 130 = 54% -> behind
    expect(
      evaluateGoalProgress({ currentValue: 70, target: 130, direction: "gte", deltaPct: -4 }),
    ).toMatchObject({ status: "behind", progressPercent: 54 });
  });

  it("marks lte goals (fillers, pauses) accurately including target === 0", () => {
    // 1.9 <= 2.0 -> achieved
    expect(
      evaluateGoalProgress({ currentValue: 1.9, target: 2, direction: "lte" }),
    ).toMatchObject({ status: "achieved", progressPercent: 100, isAchieved: true });

    // 3.1 > 2.0 -> 2/3.1 = 65%, no upward trend -> behind
    expect(
      evaluateGoalProgress({ currentValue: 3.1, target: 2, direction: "lte", deltaPct: 5 }),
    ).toMatchObject({ status: "behind", progressPercent: 65 });

    // 3.1 > 2.0 -> 65%, trending down (-18%) -> on_track
    expect(
      evaluateGoalProgress({ currentValue: 3.1, target: 2, direction: "lte", deltaPct: -18 }),
    ).toMatchObject({ status: "on_track", progressPercent: 65 });

    // target === 0 edge case
    expect(
      evaluateGoalProgress({ currentValue: 0, target: 0, direction: "lte" }),
    ).toMatchObject({ status: "achieved", progressPercent: 100 });
    expect(
      evaluateGoalProgress({ currentValue: 3, target: 0, direction: "lte" }),
    ).toMatchObject({ status: "behind", progressPercent: 25 });
  });
});
