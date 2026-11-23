import { describe, expect, it } from "vitest";
import {
  formatLocalFullDate,
  formatLocalShortDate,
  formatLocalTime,
  formatRelativeTime,
  getGreetingByHour,
  getLocalGreeting,
  getLocalHour,
  getLocalToday,
  getSupportedTimezones,
  isValidTimezone,
  resolveTimezone,
} from "./tz";

describe("lib/date/tz", () => {
  describe("timezone validation", () => {
    it("accepts valid IANA timezones and rejects invalid strings", () => {
      expect(isValidTimezone("UTC")).toBe(true);
      expect(isValidTimezone("Africa/Cairo")).toBe(true);
      expect(isValidTimezone("America/New_York")).toBe(true);
      expect(isValidTimezone("Asia/Tokyo")).toBe(true);

      expect(isValidTimezone("")).toBe(false);
      expect(isValidTimezone("Mars/Olympus")).toBe(false);
    });

    it("falls back to UTC when timezone is missing or invalid", () => {
      expect(resolveTimezone(undefined)).toBe("UTC");
      expect(resolveTimezone(null)).toBe("UTC");
      expect(resolveTimezone("Not/A_Zone")).toBe("UTC");
      expect(resolveTimezone(" Africa/Cairo ")).toBe("Africa/Cairo");
    });
  });

  describe("getLocalToday", () => {
    it("respects UTC midnight boundaries across timezones", () => {
      // 2026-11-23 at 23:30 UTC:
      // - America/New_York (UTC-5): 2026-11-23 18:30
      // - Africa/Cairo (UTC+2): 2026-11-24 01:30
      // - Asia/Tokyo (UTC+9): 2026-11-24 08:30
      const instant = new Date("2026-11-23T23:30:00.000Z");

      expect(getLocalToday("UTC", instant)).toBe("2026-11-23");
      expect(getLocalToday("America/New_York", instant)).toBe("2026-11-23");
      expect(getLocalToday("Africa/Cairo", instant)).toBe("2026-11-24");
      expect(getLocalToday("Asia/Tokyo", instant)).toBe("2026-11-24");
    });

    it("handles Daylight Saving Time offsets correctly", () => {
      // Summer in New York (EDT, UTC-4): 2026-07-01T03:30:00Z -> 2026-06-30 23:30 EDT
      const summer = new Date("2026-07-01T03:30:00.000Z");
      expect(getLocalToday("America/New_York", summer)).toBe("2026-06-30");
      expect(getLocalHour("America/New_York", summer)).toBe(23);
    });
  });

  describe("greetings", () => {
    it("maps hours to morning, afternoon, and evening at exact boundaries", () => {
      expect(getGreetingByHour(0)).toBe("Good morning");
      expect(getGreetingByHour(6)).toBe("Good morning");
      expect(getGreetingByHour(11)).toBe("Good morning");
      expect(getGreetingByHour(12)).toBe("Good afternoon");
      expect(getGreetingByHour(17)).toBe("Good afternoon");
      expect(getGreetingByHour(18)).toBe("Good evening");
      expect(getGreetingByHour(23)).toBe("Good evening");
    });

    it("formats personalized greetings using user timezone and fallback name", () => {
      const instant = new Date("2026-11-23T20:00:00.000Z"); // 22:00 Cairo, 15:00 NY, 05:00 Tokyo (+1 day)

      expect(getLocalGreeting("Africa/Cairo", "Abanob", instant)).toBe("Good evening, Abanob");
      expect(getLocalGreeting("America/New_York", "Abanob", instant)).toBe("Good afternoon, Abanob");
      expect(getLocalGreeting("Asia/Tokyo", "Abanob", instant)).toBe("Good morning, Abanob");
      expect(getLocalGreeting("UTC", "", instant)).toBe("Good evening, Camper");
    });
  });

  describe("date & time formatters", () => {
    it("formats full local date matching PRD style", () => {
      const instant = new Date("2026-11-23T20:00:00.000Z");
      expect(formatLocalFullDate("Africa/Cairo", instant)).toBe("Monday, 23 November 2026");
      expect(formatLocalFullDate("Asia/Tokyo", instant)).toBe("Tuesday, 24 November 2026");
    });

    it("formats short date and local time", () => {
      const instant = new Date("2026-11-23T06:40:00.000Z");
      expect(formatLocalShortDate(instant, "Africa/Cairo")).toBe("23 Nov");
      expect(formatLocalShortDate(instant, "Africa/Cairo", true)).toBe("23 Nov 2026");
      expect(formatLocalTime(instant, "Africa/Cairo")).toBe("08:40");
    });

    it("formats relative times cleanly", () => {
      const now = new Date("2026-11-23T20:00:00.000Z");
      expect(formatRelativeTime(new Date("2026-11-23T19:59:40.000Z"), now)).toBe("just now");
      expect(formatRelativeTime(new Date("2026-11-23T18:00:00.000Z"), now)).toBe("2 hours ago");
      expect(formatRelativeTime(new Date("2026-11-22T15:00:00.000Z"), now)).toBe("yesterday");
    });

    it("returns a non-empty list of supported timezones containing UTC", () => {
      const zones = getSupportedTimezones();
      expect(zones.length).toBeGreaterThan(20);
      expect(zones).toContain("UTC");
    });
  });
});
