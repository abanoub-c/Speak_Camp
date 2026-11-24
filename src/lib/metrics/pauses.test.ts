import { describe, expect, it } from "vitest";
import { calculatePauseMetrics } from "./pauses";

describe("lib/metrics/pauses", () => {
  it("computes long pauses, long pauses/min, mean pause ms, and pause ratio", () => {
    const pauses = [
      { start: 1.0, end: 1.1 }, // 100 ms (< 250 ms, ignored)
      { start: 5.0, end: 5.5 }, // 500 ms (internal pause, not long)
      { start: 15.0, end: 16.2 }, // 1200 ms (long pause)
      { start: 30.0, end: 31.8 }, // 1800 ms (long pause)
    ];

    const res = calculatePauseMetrics(pauses, 60, 1000);
    expect(res.totalPauses).toBe(3);
    expect(res.longPauses).toBe(2);
    expect(res.longPausesPerMin).toBe(2);
    expect(res.totalPauseSec).toBe(3.5);
    expect(res.meanPauseMs).toBe(1167);
    expect(res.pauseTimeRatio).toBe(5.8);
    expect(res.speakingTimeSec).toBe(56.5);
  });

  it("respects custom user long_pause_ms threshold", () => {
    const pauses = [
      { start: 2.0, end: 2.8 }, // 800 ms
      { start: 10.0, end: 11.6 }, // 1600 ms
    ];

    expect(calculatePauseMetrics(pauses, 30, 700).longPauses).toBe(2);
    expect(calculatePauseMetrics(pauses, 30, 1500).longPauses).toBe(1);
    expect(calculatePauseMetrics(pauses, 30, 2000).longPauses).toBe(0);
  });

  it("handles zero pauses and zero duration safely", () => {
    const res = calculatePauseMetrics([], 0, 1000);
    expect(res).toEqual({
      totalPauses: 0,
      longPauses: 0,
      longPausesPerMin: 0,
      meanPauseMs: 0,
      totalPauseSec: 0,
      pauseTimeRatio: 0,
      speakingTimeSec: 0,
    });
  });
});
