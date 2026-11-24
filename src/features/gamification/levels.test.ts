import { describe, expect, it } from "vitest";
import {
  calculateLevelFromLifetimePoints,
  getLevelProgressPercent,
  getLevelSummary,
  getLevelTitle,
  pointsForNextLevel,
  totalPointsToReachLevel,
} from "./levels";

describe("features/gamification/levels", () => {
  it("computes exact PRD §3.12 level curve 100 + 50 * (L - 1)", () => {
    expect(pointsForNextLevel(1)).toBe(100);
    expect(pointsForNextLevel(2)).toBe(150);
    expect(pointsForNextLevel(3)).toBe(200);
    expect(pointsForNextLevel(4)).toBe(250);

    expect(totalPointsToReachLevel(1)).toBe(0);
    expect(totalPointsToReachLevel(2)).toBe(100);
    expect(totalPointsToReachLevel(3)).toBe(250);
    expect(totalPointsToReachLevel(4)).toBe(450);
  });

  it("maps lifetime points to level boundaries accurately", () => {
    expect(calculateLevelFromLifetimePoints(0)).toBe(1);
    expect(calculateLevelFromLifetimePoints(99)).toBe(1);
    expect(calculateLevelFromLifetimePoints(100)).toBe(2);
    expect(calculateLevelFromLifetimePoints(249)).toBe(2);
    expect(calculateLevelFromLifetimePoints(250)).toBe(3);
    expect(calculateLevelFromLifetimePoints(450)).toBe(4);
    expect(calculateLevelFromLifetimePoints(-50)).toBe(1);
  });

  it("resolves all camp-themed rank titles", () => {
    expect(getLevelTitle(1)).toBe("Camper");
    expect(getLevelTitle(4)).toBe("Camper");
    expect(getLevelTitle(5)).toBe("Scout");
    expect(getLevelTitle(9)).toBe("Scout");
    expect(getLevelTitle(10)).toBe("Trailblazer");
    expect(getLevelTitle(15)).toBe("Ranger");
    expect(getLevelTitle(20)).toBe("Guide");
    expect(getLevelTitle(29)).toBe("Guide");
    expect(getLevelTitle(30)).toBe("Summit Master");
    expect(getLevelTitle(45)).toBe("Summit Master");
  });

  it("builds accurate level summary and tier transition flags", () => {
    const summary = getLevelSummary(175); // Level 2: 75/150 pts
    expect(summary.level).toBe(2);
    expect(summary.title).toBe("Camper");
    expect(summary.pointsIntoLevel).toBe(75);
    expect(summary.pointsForThisLevel).toBe(150);
    expect(summary.pointsRemaining).toBe(75);
    expect(summary.progressPercent).toBe(50);
    expect(summary.nextLevel).toBe(3);
    expect(summary.nextTierChanges).toBe(false);

    // Level 4 -> Level 5 changes from Camper to Scout
    const tierEdge = getLevelSummary(totalPointsToReachLevel(4) + 10);
    expect(tierEdge.level).toBe(4);
    expect(tierEdge.title).toBe("Camper");
    expect(tierEdge.nextTitle).toBe("Scout");
    expect(tierEdge.nextTierChanges).toBe(true);
    expect(getLevelProgressPercent(175, 2)).toBe(50);
  });
});
