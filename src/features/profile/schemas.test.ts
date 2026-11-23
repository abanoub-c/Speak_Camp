import { describe, expect, it } from "vitest";
import { DEFAULT_FILLER_WORDS } from "@/types/domain";
import {
  formatTimeForInput,
  normalizeTimeForDb,
  onboardingSchema,
  updateProfileSchema,
} from "./schemas";

describe("features/profile/schemas", () => {
  it("validates onboarding payload", () => {
    const res = onboardingSchema.safeParse({
      displayName: " Abanob ",
      cefrLevel: "B1",
      dailyGoalMinutes: 15,
      timezone: "Africa/Cairo",
      reminderTime: "20:00",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.displayName).toBe("Abanob");
      expect(res.data.reminderTime).toBe("20:00");
    }
  });

  it("rejects invalid timezone and out-of-range goal in onboarding", () => {
    expect(
      onboardingSchema.safeParse({
        displayName: "Abanob",
        cefrLevel: "B1",
        dailyGoalMinutes: 2,
        timezone: "Africa/Cairo",
        reminderTime: "",
      }).success,
    ).toBe(false);

    expect(
      onboardingSchema.safeParse({
        displayName: "Abanob",
        cefrLevel: "B1",
        dailyGoalMinutes: 15,
        timezone: "Invalid/Zone",
        reminderTime: "",
      }).success,
    ).toBe(false);
  });

  it("deduplicates filler words case-insensitively and enforces pause bounds", () => {
    const res = updateProfileSchema.safeParse({
      displayName: "Abanob",
      cefrLevel: "B2",
      dailyGoalMinutes: 20,
      timezone: "UTC",
      reminderTime: "",
      theme: "midnight",
      fillerWords: ["um", "UM", "like", "you know", "Like"],
      longPauseMs: 1200,
      streakMinMinutes: 5,
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.fillerWords).toEqual(["um", "like", "you know"]);
      expect(res.data.reminderTime).toBeNull();
    }

    expect(
      updateProfileSchema.safeParse({
        displayName: "Abanob",
        cefrLevel: "B2",
        dailyGoalMinutes: 20,
        timezone: "UTC",
        reminderTime: null,
        theme: "daybreak",
        fillerWords: [...DEFAULT_FILLER_WORDS],
        longPauseMs: 500,
        streakMinMinutes: 5,
      }).success,
    ).toBe(false);
  });

  it("normalizes reminder times between DB and HTML time input", () => {
    expect(normalizeTimeForDb("20:30")).toBe("20:30:00");
    expect(normalizeTimeForDb("20:30:00")).toBe("20:30:00");
    expect(normalizeTimeForDb("")).toBeNull();
    expect(formatTimeForInput("20:30:00")).toBe("20:30");
    expect(formatTimeForInput(null)).toBe("");
  });
});
