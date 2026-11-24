import { describe, expect, it } from "vitest";
import {
  evaluateStreakUpdate,
  getNextStreakMilestone,
  getStreakDisplayInfo,
  getStreakMilestoneBonus,
} from "./streak";

describe("features/gamification/streak", () => {
  it("does not increment streak before reaching streakMinMinutes threshold", () => {
    const res = evaluateStreakUpdate({
      lastPracticeDate: "2026-11-23",
      localDate: "2026-11-24",
      currentStreak: 4,
      longestStreak: 10,
      totalPracticeDays: 20,
      streakFreezes: 1,
      todayPracticeSeconds: 240, // 4 min < 5 min minimum
      streakMinMinutes: 5,
    });

    expect(res.qualifiedToday).toBe(false);
    expect(res.streakIncremented).toBe(false);
    expect(res.currentStreak).toBe(4);
    expect(res.totalPracticeDays).toBe(20);
  });

  it("increments streak on consecutive local day and triggers milestones", () => {
    const res = evaluateStreakUpdate({
      lastPracticeDate: "2026-11-23",
      localDate: "2026-11-24",
      currentStreak: 6,
      longestStreak: 6,
      totalPracticeDays: 12,
      streakFreezes: 0,
      todayPracticeSeconds: 300, // exactly 5 min
      streakMinMinutes: 5,
    });

    expect(res.qualifiedToday).toBe(true);
    expect(res.streakIncremented).toBe(true);
    expect(res.currentStreak).toBe(7);
    expect(res.longestStreak).toBe(7);
    expect(res.totalPracticeDays).toBe(13);
    expect(res.milestoneReached).toBe(7);
    expect(getStreakMilestoneBonus(7)).toBe(50);
    expect(getStreakMilestoneBonus(30)).toBe(200);
    expect(getStreakMilestoneBonus(100)).toBe(500);
  });

  it("is idempotent when called multiple times on the same local date", () => {
    const res = evaluateStreakUpdate({
      lastPracticeDate: "2026-11-24",
      localDate: "2026-11-24",
      currentStreak: 7,
      longestStreak: 7,
      totalPracticeDays: 13,
      streakFreezes: 1,
      todayPracticeSeconds: 900,
      streakMinMinutes: 5,
    });

    expect(res.qualifiedToday).toBe(true);
    expect(res.streakIncremented).toBe(false);
    expect(res.currentStreak).toBe(7);
    expect(res.totalPracticeDays).toBe(13);
    expect(res.milestoneReached).toBeNull();
  });

  it("auto-consumes Streak Freeze when user misses a day and owns freezes", () => {
    // Last practiced Nov 22, missed Nov 23 (1 missed day), practicing Nov 24
    const res = evaluateStreakUpdate({
      lastPracticeDate: "2026-11-22",
      localDate: "2026-11-24",
      currentStreak: 13,
      longestStreak: 13,
      totalPracticeDays: 40,
      streakFreezes: 2,
      todayPracticeSeconds: 360,
      streakMinMinutes: 5,
    });

    expect(res.streakIncremented).toBe(true);
    expect(res.freezesConsumed).toBe(1);
    expect(res.streakFreezes).toBe(1);
    expect(res.currentStreak).toBe(14);
    expect(res.milestoneReached).toBe(14);
    expect(res.totalPracticeDays).toBe(41);
  });

  it("resets streak to 1 when missed gap exceeds available freezes", () => {
    // Missed 2 days (Nov 22 & Nov 23), only 1 freeze available
    const res = evaluateStreakUpdate({
      lastPracticeDate: "2026-11-21",
      localDate: "2026-11-24",
      currentStreak: 10,
      longestStreak: 15,
      totalPracticeDays: 30,
      streakFreezes: 1,
      todayPracticeSeconds: 420,
      streakMinMinutes: 5,
    });

    expect(res.streakIncremented).toBe(true);
    expect(res.freezesConsumed).toBe(0);
    expect(res.streakFreezes).toBe(1); // unspent since gap wasn't coverable
    expect(res.currentStreak).toBe(1);
    expect(res.longestStreak).toBe(15);
    expect(res.totalPracticeDays).toBe(31);
  });

  it("resolves display states and next milestone accurately", () => {
    expect(
      getStreakDisplayInfo({
        currentStreak: 5,
        lastPracticeDate: "2026-11-24",
        localToday: "2026-11-24",
        streakFreezes: 0,
      }).state,
    ).toBe("active");

    expect(
      getStreakDisplayInfo({
        currentStreak: 5,
        lastPracticeDate: "2026-11-23",
        localToday: "2026-11-24",
        streakFreezes: 1,
      }),
    ).toMatchObject({ state: "at_risk", effectiveStreak: 5, canFreezeSave: true });

    expect(
      getStreakDisplayInfo({
        currentStreak: 5,
        lastPracticeDate: "2026-11-22",
        localToday: "2026-11-24",
        streakFreezes: 1,
      }),
    ).toMatchObject({ state: "freeze_protected", effectiveStreak: 5, missedDays: 1 });

    expect(
      getStreakDisplayInfo({
        currentStreak: 5,
        lastPracticeDate: "2026-11-22",
        localToday: "2026-11-24",
        streakFreezes: 0,
      }),
    ).toMatchObject({ state: "broken", effectiveStreak: 0, missedDays: 1 });

    expect(getNextStreakMilestone(7)).toEqual({
      target: 14,
      daysRemaining: 7,
      bonusPoints: 100,
    });
    expect(getNextStreakMilestone(365)).toBeNull();
  });
});
