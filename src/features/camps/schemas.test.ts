import { describe, expect, it } from "vitest";
import {
  campGoalInputSchema,
  createCampSchema,
  repeatTalkSettingsSchema,
  shadowingSettingsSchema,
} from "./schemas";

function buildValidCampInput() {
  return {
    name: "Fluency Sprint",
    emoji: "⛺",
    color: "ember" as const,
    description: "30 days of steady shadowing and 4/3/2 rounds.",
    startDate: "2026-11-23",
    endDate: "2026-12-22",
    numDays: 30,
    practiceWeekdays: [0, 1, 2, 3, 4, 5, 6],
    reminderTime: "19:30",
    exercises: [
      {
        exerciseType: "shadowing" as const,
        settings: {
          dailyMinutes: 15,
          levels: ["A2" as const, "B1" as const],
          categories: ["Daily life", "Travel"],
          source: "both" as const,
          repetitionsPerClip: 3,
        },
      },
      {
        exerciseType: "repeat_talk" as const,
        settings: {
          pattern: [4, 3, 2],
          categoryIds: ["Travel", "Daily Routine"],
          sessionsPerDay: 1,
          topicMode: "random" as const,
          prepSeconds: 30 as const,
        },
      },
    ],
    goals: [
      { metricKey: "wpm" as const, target: 130, direction: "gte" as const },
      { metricKey: "fillers_per_min" as const, target: 2, direction: "lte" as const },
      { metricKey: "comfort" as const, target: null, direction: "gte" as const },
    ],
  };
}

describe("camps Zod schemas", () => {
  it("accepts a complete valid 30-day camp payload", () => {
    const parsed = createCampSchema.safeParse(buildValidCampInput());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Fluency Sprint");
      expect(parsed.data.exercises).toHaveLength(2);
      expect(parsed.data.goals).toHaveLength(3);
    }
  });

  it("rejects endDate earlier than startDate", () => {
    const input = buildValidCampInput();
    input.endDate = "2026-11-20";
    const parsed = createCampSchema.safeParse(input);
    expect(parsed.success).toBe(false);
  });

  it("rejects invalid calendar dates like 2026-02-30", () => {
    const input = buildValidCampInput();
    input.startDate = "2026-02-30";
    const parsed = createCampSchema.safeParse(input);
    expect(parsed.success).toBe(false);
  });

  it("requires at least one exercise and rejects duplicate exercise types", () => {
    const empty = buildValidCampInput();
    empty.exercises = [];
    expect(createCampSchema.safeParse(empty).success).toBe(false);

    const dup = buildValidCampInput();
    dup.exercises = [dup.exercises[0]!, dup.exercises[0]!];
    expect(createCampSchema.safeParse(dup).success).toBe(false);
  });

  it("deduplicates and sorts practiceWeekdays", () => {
    const input = buildValidCampInput();
    input.practiceWeekdays = [5, 1, 3, 1];
    const parsed = createCampSchema.safeParse(input);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.practiceWeekdays).toEqual([1, 3, 5]);
    }
  });

  it("validates shadowingSettingsSchema bounds", () => {
    expect(
      shadowingSettingsSchema.safeParse({
        dailyMinutes: 2,
        levels: ["B1"],
        categories: [],
        source: "library",
        repetitionsPerClip: 2,
      }).success,
    ).toBe(false);

    expect(
      shadowingSettingsSchema.safeParse({
        dailyMinutes: 20,
        levels: [],
        categories: ["Tech"],
        source: "ai",
        repetitionsPerClip: 3,
      }).success,
    ).toBe(false);
  });

  it("validates repeatTalkSettingsSchema custom patterns", () => {
    expect(
      repeatTalkSettingsSchema.safeParse({
        pattern: [2, 1.5, 1],
        categoryIds: ["Job Interview"],
        sessionsPerDay: 2,
        topicMode: "weekly",
        prepSeconds: 60,
      }).success,
    ).toBe(true);

    // Too few rounds
    expect(
      repeatTalkSettingsSchema.safeParse({
        pattern: [4],
        categoryIds: ["Travel"],
        sessionsPerDay: 1,
        topicMode: "random",
        prepSeconds: 0,
      }).success,
    ).toBe(false);
  });

  it("enforces metric target ranges while allowing null target (track only)", () => {
    expect(
      campGoalInputSchema.safeParse({
        metricKey: "comfort",
        target: null,
        direction: "gte",
      }).success,
    ).toBe(true);

    expect(
      campGoalInputSchema.safeParse({
        metricKey: "comfort",
        target: 6,
        direction: "gte",
      }).success,
    ).toBe(false);

    expect(
      campGoalInputSchema.safeParse({
        metricKey: "wpm",
        target: 145,
        direction: "gte",
      }).success,
    ).toBe(true);
  });
});
