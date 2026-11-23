import { describe, expect, it } from "vitest";
import type { CampWithDetails } from "@/types/domain";
import {
  generateTodayTasks,
  getWeekPracticeStrip,
  selectCurrentCamp,
} from "./tasks";

function makeCamp(overrides: Partial<CampWithDetails> = {}): CampWithDetails {
  return {
    id: "camp-1",
    user_id: "user-1",
    name: "Fluency Sprint",
    emoji: "⛺",
    color: "ember",
    description: "",
    start_date: "2026-11-15",
    end_date: "2026-12-14",
    num_days: 30,
    practice_weekdays: [0, 1, 2, 3, 4, 5, 6],
    reminder_time: "19:00:00",
    status: "active",
    effective_status: "active",
    completed_at: null,
    created_at: "2026-11-15T08:00:00Z",
    updated_at: "2026-11-15T08:00:00Z",
    exercises: [
      {
        id: "ex-1",
        camp_id: "camp-1",
        exercise_type: "shadowing",
        sort_order: 0,
        settings: {
          dailyMinutes: 15,
          levels: ["A2", "B1"],
          categories: ["Daily life", "Travel"],
          source: "both",
          repetitionsPerClip: 3,
        },
      },
      {
        id: "ex-2",
        camp_id: "camp-1",
        exercise_type: "repeat_talk",
        sort_order: 1,
        settings: {
          pattern: [4, 3, 2],
          categoryIds: ["Travel", "Daily Routine", "Food"],
          sessionsPerDay: 1,
          topicMode: "random",
          prepSeconds: 30,
        },
      },
    ],
    goals: [],
    ...overrides,
  };
}

describe("today tasks generator", () => {
  it("selects the most recent active camp by start_date", () => {
    const older = makeCamp({ id: "older", start_date: "2026-11-01" });
    const newer = makeCamp({ id: "newer", start_date: "2026-11-20" });
    const scheduled = makeCamp({
      id: "future",
      start_date: "2026-12-01",
      status: "scheduled",
      effective_status: "scheduled",
    });

    const selection = selectCurrentCamp([older, scheduled, newer]);
    expect(selection.activeCamp?.id).toBe("newer");
    expect(selection.upcomingCamp?.id).toBe("future");
  });

  it("generates Shadowing and Repeat Talk tasks for an active camp on a practice day", () => {
    const camp = makeCamp();
    const res = generateTodayTasks([camp], "2026-11-24");

    expect(res.totalCount).toBe(2);
    expect(res.doneCount).toBe(0);
    expect(res.targetMinutes).toBe(24); // 15 + (4+3+2)
    expect(res.isRestDay).toBe(false);
    expect(res.tasks[0]?.title).toBe("Shadowing · 15 min");
    expect(res.tasks[1]?.title).toBe("Repeat Talk · 4 / 3 / 2");
  });

  it("marks tasks done when todaySessions meet targets", () => {
    const camp = makeCamp();
    const res = generateTodayTasks([camp], "2026-11-24", [
      { campId: "camp-1", exerciseType: "shadowing", durationSeconds: 960 },
      { campId: "camp-1", exerciseType: "repeat_talk", durationSeconds: 540 },
    ]);

    expect(res.doneCount).toBe(2);
    expect(res.tasks.every((t) => t.done)).toBe(true);
    expect(res.completedMinutes).toBe(24);
  });

  it("detects a rest day when today's weekday is excluded", () => {
    // 2026-11-27 is Friday (weekday 5)
    const camp = makeCamp({ practice_weekdays: [0, 1, 2, 3, 4, 6] });
    const res = generateTodayTasks([camp], "2026-11-27");

    expect(res.activeCampCount).toBe(1);
    expect(res.totalCount).toBe(0);
    expect(res.isRestDay).toBe(true);
  });

  it("computes the Monday–Sunday week strip inside StreakCard", () => {
    // 2026-11-25 is Wednesday (Mon=23, Tue=24, Wed=25)
    const strip = getWeekPracticeStrip("2026-11-25", 3, "2026-11-25");
    expect(strip).toHaveLength(7);
    expect(strip[0]?.dateKey).toBe("2026-11-23"); // Mon
    expect(strip[0]?.practiced).toBe(true);
    expect(strip[1]?.practiced).toBe(true);
    expect(strip[2]?.practiced).toBe(true);
    expect(strip[2]?.isToday).toBe(true);
    expect(strip[3]?.isFuture).toBe(true);
    expect(strip[3]?.practiced).toBe(false);
  });
});
