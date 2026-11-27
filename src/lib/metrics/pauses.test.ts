import { describe, expect, it } from "vitest";
import { calculatePauseMetrics, fusePausesWithWordTimings } from "./pauses";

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

  it("fuses word timestamps with VAD: catches noisy-room pauses, drops false dips, and trims leading/trailing noise", () => {
    // User stayed quiet for 3s at start and 5s at end while fan hummed (raw = 18s, speech = 3.0..13.0 = 10s).
    const words = [
      { w: "Hello", start: 3.0, end: 3.4 },
      { w: "everyone", start: 3.45, end: 4.0 },
      // 1.4s pause masked by room noise (VAD missed it!)
      { w: "today", start: 5.4, end: 5.9 },
      { w: "I", start: 5.95, end: 6.1 },
      { w: "practiced", start: 6.15, end: 6.8 },
      // 0.6s short pause
      { w: "speaking", start: 7.4, end: 8.1 },
      { w: "smoothly", start: 8.2, end: 13.0 }, // artificially stretched word (4.8s)
    ];

    const vadPauses = [
      // False-positive dip inside "everyone" (normal 0.55s word) -> should be discarded
      { start: 3.6, end: 3.9 },
      // Real 1.3s VAD silence hidden inside the stretched "smoothly" word -> should be recovered
      { start: 9.2, end: 10.5 },
    ];

    const fused = fusePausesWithWordTimings(vadPauses, words, 18.0);
    expect(fused.source).toBe("word_vad_fused");
    expect(fused.trimmedDurationSec).toBe(10);
    expect(fused.pauses).toEqual([
      { start: 4, end: 5.4 },
      { start: 6.8, end: 7.4 },
      { start: 9.2, end: 10.5 },
    ]);

    const metrics = calculatePauseMetrics(fused.pauses, fused.trimmedDurationSec, 1000);
    expect(metrics.totalPauses).toBe(3);
    expect(metrics.longPauses).toBe(2);
    expect(metrics.longPausesPerMin).toBe(12); // 2 long pauses in 10s
  });

  it("falls back cleanly to client VAD when word timestamps are unavailable", () => {
    const vadPauses = [{ start: 2.0, end: 3.2 }];
    const fused = fusePausesWithWordTimings(vadPauses, undefined, 24.5);
    expect(fused.source).toBe("vad");
    expect(fused.trimmedDurationSec).toBe(24.5);
    expect(fused.pauses).toEqual([{ start: 2, end: 3.2 }]);
  });
});
