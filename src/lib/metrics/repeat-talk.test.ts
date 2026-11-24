import { describe, expect, it } from "vitest";
import {
  calculateRateReduction,
  calculateRepeatTalkMetrics,
  calculateRtWpmGain,
  compareRepeatTalkSessions,
  estimateContentRetentionFallback,
  toRepeatTalkMetricEntries,
} from "./repeat-talk";

describe("Repeat Talk metrics (4/3/2)", () => {
  it("computes rt_wpm_gain accurately", () => {
    expect(calculateRtWpmGain(100, 125)).toBe(25);
    expect(calculateRtWpmGain(120, 108)).toBe(-10);
    expect(calculateRtWpmGain(0, 110)).toBe(0);
  });

  it("computes pause and filler rate reductions with zero edge cases", () => {
    expect(calculateRateReduction(4, 2)).toBe(50);
    expect(calculateRateReduction(2, 3)).toBe(-50);
    expect(calculateRateReduction(0, 0)).toBe(0);
    expect(calculateRateReduction(0, 1.5)).toBe(-100);
  });

  it("estimates content retention fallback from Round 1 ideas vs final transcript", () => {
    const score = estimateContentRetentionFallback(
      [
        "Visited Kyoto temples during cherry blossom season",
        "Tried ramen and matcha desserts at street markets",
        "Missed the bullet train to Osaka",
      ],
      "I visited Kyoto temples...",
      "Last spring I saw Kyoto temples with cherry blossoms and ate amazing ramen and matcha desserts at the markets.",
    );
    expect(score).toBe(66.7);
  });

  it("falls back to transcript content-word overlap when ideas are empty", () => {
    const score = estimateContentRetentionFallback(
      [],
      "Morning coffee helps focus during remote engineering work.",
      "Morning coffee always helps my focus for remote engineering tasks.",
    );
    expect(score).toBeGreaterThanOrEqual(70);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("aggregates all 4 Repeat Talk metrics and exports long-format entries", () => {
    const metrics = calculateRepeatTalkMetrics(
      { wpm: 100, longPausesPerMin: 5, fillersPerMin: 4, transcript: "hello world" },
      { wpm: 130, longPausesPerMin: 2.5, fillersPerMin: 2, transcript: "hello world" },
      88.4,
    );

    expect(metrics).toEqual({
      rtWpmGain: 30,
      rtPauseReduction: 50,
      rtFillerReduction: 50,
      rtContentRetention: 88.4,
    });

    expect(toRepeatTalkMetricEntries(metrics)).toEqual([
      { metric_key: "rt_wpm_gain", value: 30 },
      { metric_key: "rt_pause_reduction", value: 50 },
      { metric_key: "rt_filler_reduction", value: 50 },
      { metric_key: "rt_content_retention", value: 88.4 },
    ]);
  });

  it("compares two sessions side by side with direction-aware improvement flags", () => {
    const rows = compareRepeatTalkSessions(
      {
        wpm: 132,
        longPausesPerMin: 1.5,
        fillersPerMin: 1.8,
        grammarScore: 88,
        pronScore: 84,
        structureScore: 80,
        comfort: 4,
        rtWpmGain: 22,
      },
      {
        wpm: 110,
        longPausesPerMin: 3.0,
        fillersPerMin: 3.6,
        grammarScore: 80,
        pronScore: 86,
        structureScore: 80,
        comfort: 3,
        rtWpmGain: 15,
      },
    );

    const wpm = rows.find((r) => r.metricKey === "wpm")!;
    expect(wpm.deltaAbs).toBe(22);
    expect(wpm.deltaPct).toBe(20);
    expect(wpm.improved).toBe(true);

    const pauses = rows.find((r) => r.metricKey === "long_pauses_per_min")!;
    expect(pauses.deltaAbs).toBe(-1.5);
    expect(pauses.improved).toBe(true);

    const pron = rows.find((r) => r.metricKey === "pron_score")!;
    expect(pron.deltaAbs).toBe(-2);
    expect(pron.improved).toBe(false);

    const structure = rows.find((r) => r.metricKey === "structure_score")!;
    expect(structure.deltaAbs).toBe(0);
    expect(structure.improved).toBeNull();
  });
});
