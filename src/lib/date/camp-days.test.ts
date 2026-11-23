import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  buildCampDayGrid,
  calculateEndDateFromDays,
  countPracticeDays,
  formatDateRangeLabel,
  formatWeekdaysSummary,
  getCampDayProgress,
  getWeekdayOfDateKey,
  resolveCampStatus,
} from "./camp-days";

describe("camp-days date engine", () => {
  it("computes endDate from startDate + numDays for all 7 days", () => {
    expect(calculateEndDateFromDays("2026-11-23", 30, [0, 1, 2, 3, 4, 5, 6])).toBe("2026-12-22");
    expect(calculateEndDateFromDays("2026-11-23", 1, [0, 1, 2, 3, 4, 5, 6])).toBe("2026-11-23");
  });

  it("handles leap year transitions cleanly", () => {
    // 2028 is a leap year (Feb has 29 days)
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(calculateEndDateFromDays("2028-02-28", 3, [0, 1, 2, 3, 4, 5, 6])).toBe("2028-03-01");
  });

  it("extends endDate when skipping weekdays (e.g. skip Fridays)", () => {
    // 2026-11-23 is Monday (1)
    expect(getWeekdayOfDateKey("2026-11-23")).toBe(1);
    const skipFridays = [0, 1, 2, 3, 4, 6];
    // Mon(1), Tue(2), Wed(3), Thu(4), [skip Fri], Sat(5) -> 5th practice day is Nov 28
    expect(calculateEndDateFromDays("2026-11-23", 5, skipFridays)).toBe("2026-11-28");
    // 30 practice days skipping Fridays -> 5 weeks = 35 calendar days, ending Sun Dec 27
    const end = calculateEndDateFromDays("2026-11-23", 30, skipFridays);
    expect(countPracticeDays("2026-11-23", end, skipFridays)).toBe(30);
    expect(end).toBe("2026-12-27");
  });

  it("counts practice days accurately for weekday-only schedules", () => {
    const weekdaysOnly = [1, 2, 3, 4, 5];
    // Mon Nov 23 -> Sun Nov 29 = 5 weekdays
    expect(countPracticeDays("2026-11-23", "2026-11-29", weekdaysOnly)).toBe(5);
    // Mon Nov 23 -> Mon Nov 30 = 6 weekdays
    expect(countPracticeDays("2026-11-23", "2026-11-30", weekdaysOnly)).toBe(6);
    // Inverted range returns 0
    expect(countPracticeDays("2026-11-29", "2026-11-23", weekdaysOnly)).toBe(0);
  });

  it("resolves effective camp status by date while respecting manual statuses", () => {
    expect(resolveCampStatus("active", "2026-11-25", "2026-12-24", "2026-11-23")).toBe("scheduled");
    expect(resolveCampStatus("scheduled", "2026-11-23", "2026-12-22", "2026-11-23")).toBe("active");
    expect(resolveCampStatus("active", "2026-11-01", "2026-11-20", "2026-11-23")).toBe("completed");
    expect(resolveCampStatus("paused", "2026-11-01", "2026-12-01", "2026-11-23")).toBe("paused");
    expect(resolveCampStatus("abandoned", "2026-11-01", "2026-12-01", "2026-11-23")).toBe("abandoned");
  });

  it("calculates Day X of N, remaining days, and completion percent", () => {
    const camp = {
      start_date: "2026-11-15",
      end_date: "2026-12-14",
      num_days: 30,
      practice_weekdays: [0, 1, 2, 3, 4, 5, 6],
      status: "active" as const,
    };

    const progress = getCampDayProgress(camp, "2026-11-23", [
      "2026-11-15",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
    ]);

    expect(progress.currentDay).toBe(9);
    expect(progress.totalPracticeDays).toBe(30);
    expect(progress.practiceDaysRemaining).toBe(21);
    expect(progress.dayLabel).toBe("Day 9 of 30");
    expect(progress.ringSublabel).toBe("Day 9 / 30");
    expect(progress.completionPercent).toBe(30);
    expect(progress.isPracticeDayToday).toBe(true);
  });

  it("handles scheduled camps before start_date", () => {
    const camp = {
      start_date: "2026-11-26",
      end_date: "2026-12-25",
      num_days: 30,
      practice_weekdays: [0, 1, 2, 3, 4, 5, 6],
      status: "scheduled" as const,
    };

    const progress = getCampDayProgress(camp, "2026-11-23");
    expect(progress.effectiveStatus).toBe("scheduled");
    expect(progress.startsInDays).toBe(3);
    expect(progress.dayLabel).toBe("Starts in 3 days");
    expect(progress.ringSublabel).toBe("In 3d");
    expect(progress.currentDay).toBe(0);
  });

  it("builds a DayGrid marking done, partial, missed, today, rest, and future days", () => {
    // 2026-11-23 (Mon) to 2026-11-29 (Sun), skipping Friday (5)
    const camp = {
      start_date: "2026-11-23",
      end_date: "2026-11-29",
      num_days: 6,
      practice_weekdays: [0, 1, 2, 3, 4, 6],
      status: "active" as const,
    };

    const grid = buildCampDayGrid(camp, "2026-11-26", {
      "2026-11-23": "done",
      "2026-11-24": "partial",
    });

    expect(grid).toHaveLength(7);
    expect(grid.map((c) => c.state)).toEqual([
      "done", // Mon 23
      "partial", // Tue 24
      "missed", // Wed 25
      "today", // Thu 26
      "rest", // Fri 27
      "future", // Sat 28
      "future", // Sun 29
    ]);
    expect(grid[4]?.practiceDayNumber).toBeNull();
    expect(grid[5]?.practiceDayNumber).toBe(5);
  });

  it("formats date ranges and weekday summaries", () => {
    expect(formatDateRangeLabel("2026-11-23", "2026-12-22")).toBe("23 Nov – 22 Dec 2026");
    expect(formatDateRangeLabel("2026-12-20", "2027-01-18")).toBe("20 Dec 2026 – 18 Jan 2027");
    expect(formatWeekdaysSummary([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(formatWeekdaysSummary([1, 2, 3, 4, 5])).toBe("Weekdays (Mon–Fri)");
    expect(formatWeekdaysSummary([0, 1, 2, 3, 4, 6])).toBe("Skip Fridays");
    expect(formatWeekdaysSummary([1, 3, 5])).toBe("Mon, Wed, Fri");
  });
});
