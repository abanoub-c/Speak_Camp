import { describe, expect, it } from "vitest";
import { buildHeatmapCalendar, getHeatmapIntensityLevel } from "./heatmap";

describe("getHeatmapIntensityLevel", () => {
  it("buckets daily minutes relative to dailyGoalMinutes", () => {
    expect(getHeatmapIntensityLevel(0, 15)).toBe(0);
    expect(getHeatmapIntensityLevel(4, 15)).toBe(1);
    expect(getHeatmapIntensityLevel(10, 15)).toBe(2);
    expect(getHeatmapIntensityLevel(15, 15)).toBe(3);
    expect(getHeatmapIntensityLevel(30, 15)).toBe(4);
  });
});

describe("buildHeatmapCalendar", () => {
  it("builds 52 Monday-to-Sunday columns ending in the week of localToday", () => {
    // 2026-11-24 is a Tuesday (rowIndex 1).
    const calendar = buildHeatmapCalendar({
      dailyTotals: {
        "2026-11-23": { minutes: 18, sessions: 2 },
        "2026-11-24": { minutes: 35, sessions: 3 },
        "2026-11-25": { minutes: 20, sessions: 1 }, // future — must be ignored
      },
      localToday: "2026-11-24",
      dailyGoalMinutes: 15,
      numWeeks: 52,
    });

    expect(calendar.weeks).toHaveLength(52);
    expect(calendar.weeks.every((col) => col.length === 7)).toBe(true);

    const lastWeek = calendar.weeks[51]!;
    expect(lastWeek[0]?.dateKey).toBe("2026-11-23"); // Monday
    expect(lastWeek[1]?.dateKey).toBe("2026-11-24"); // Tuesday (today)
    expect(lastWeek[1]?.isToday).toBe(true);
    expect(lastWeek[1]?.level).toBe(4);
    expect(lastWeek[2]?.isFuture).toBe(true);
    expect(lastWeek[2]?.level).toBe(0);

    // Future day excluded from summary totals
    expect(calendar.activeDays).toBe(2);
    expect(calendar.totalMinutes).toBe(53);
    expect(calendar.totalSessions).toBe(5);
    expect(calendar.monthLabels.length).toBeGreaterThanOrEqual(11);
  });
});
