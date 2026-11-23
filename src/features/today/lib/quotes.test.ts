import { describe, expect, it } from "vitest";
import {
  FALLBACK_QUOTES,
  getNextQuoteIndex,
  pickDailyQuoteIndex,
  resolveDailyQuotes,
} from "./quotes";

describe("daily quote rotation", () => {
  it("returns deterministic index for the same local date and rotates across consecutive days", () => {
    const day1 = pickDailyQuoteIndex("2026-11-23", 24);
    const day1Again = pickDailyQuoteIndex("2026-11-23", 24);
    const day2 = pickDailyQuoteIndex("2026-11-24", 24);

    expect(day1).toBe(day1Again);
    expect(day2).toBe((day1 + 1) % 24);
  });

  it("handles dates before the epoch anchor cleanly without negative indices", () => {
    const idx = pickDailyQuoteIndex("2025-12-31", 10);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(10);
  });

  it("cycles cleanly on manual refresh", () => {
    expect(getNextQuoteIndex(0, 5)).toBe(1);
    expect(getNextQuoteIndex(4, 5)).toBe(0);
    expect(getNextQuoteIndex(0, 1)).toBe(0);
  });

  it("falls back to built-in quotes when DB returns an empty list", () => {
    const res = resolveDailyQuotes([], "2026-11-24");
    expect(res.quotes).toBe(FALLBACK_QUOTES);
    expect(res.quotes[res.initialIndex]).toBeDefined();
  });
});
