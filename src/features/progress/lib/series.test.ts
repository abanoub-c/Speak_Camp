import { describe, expect, it } from "vitest";
import {
  buildMetricChartSeries,
  computePeriodDelta,
  filterItemsByRange,
  findPersonalBest,
  formatMetricValue,
  getMetricChartConfig,
  PROGRESS_DEFAULT_METRICS,
  type SessionMetricObservation,
} from "./series";

const SAMPLE_OBS: SessionMetricObservation[] = [
  {
    date: "2026-11-01",
    value: 100,
    sessionId: "s1",
    sessionLabel: "Repeat Talk · Travel",
    exerciseType: "repeat_talk",
    campId: "camp-1",
    createdAt: "2026-11-01T09:00:00Z",
  },
  {
    date: "2026-11-18",
    value: 112,
    sessionId: "s2",
    sessionLabel: "Free Talk",
    exerciseType: "free_talk",
    campId: null,
    createdAt: "2026-11-18T08:00:00Z",
  },
  {
    date: "2026-11-18",
    value: 124,
    sessionId: "s3",
    sessionLabel: "Repeat Talk · Work",
    exerciseType: "repeat_talk",
    campId: "camp-1",
    createdAt: "2026-11-18T18:00:00Z",
  },
  {
    date: "2026-11-23",
    value: 132,
    sessionId: "s4",
    sessionLabel: "Repeat Talk · Hobbies",
    exerciseType: "repeat_talk",
    campId: "camp-1",
    createdAt: "2026-11-23T19:00:00Z",
  },
];

describe("PROGRESS_DEFAULT_METRICS & getMetricChartConfig", () => {
  it("defines exactly 9 default charts with valid variants and aggregation modes", () => {
    expect(PROGRESS_DEFAULT_METRICS).toHaveLength(9);
    const keys = PROGRESS_DEFAULT_METRICS.map((m) => m.metricKey);
    expect(keys).toEqual([
      "wpm",
      "long_pauses_per_min",
      "fillers_per_min",
      "comfort",
      "grammar_score",
      "pron_score",
      "structure_score",
      "shadow_minutes",
      "rt_wpm_gain",
    ]);

    expect(getMetricChartConfig("comfort").variant).toBe("scale");
    expect(getMetricChartConfig("shadow_minutes").variant).toBe("bar");
    expect(getMetricChartConfig("shadow_minutes").aggregation).toBe("sum");
  });

  it("resolves extended metrics from METRIC_DEFINITIONS cleanly", () => {
    const cfg = getMetricChartConfig("lexical_diversity");
    expect(cfg.title).toBe("Lexical diversity (MATTR)");
    expect(cfg.colorVar).toBe("--m-lexical");
    expect(cfg.better).toBe("up");
    expect(cfg.variant).toBe("area");
  });
});

describe("buildMetricChartSeries", () => {
  it("aggregates same-day sessions by average for rate/score metrics", () => {
    const series = buildMetricChartSeries(SAMPLE_OBS, "avg", "all");
    expect(series).toHaveLength(3);
    expect(series[1]).toMatchObject({
      date: "2026-11-18",
      value: 118,
      sessionId: "s3",
      sessionCount: 2,
    });
    expect(series[1]?.sessionLabel).toContain("(+1 more)");
  });

  it("aggregates same-day sessions by sum for minute/count metrics", () => {
    const shadowObs: SessionMetricObservation[] = [
      {
        date: "2026-11-23",
        value: 8.5,
        sessionId: "sh1",
        sessionLabel: "Shadowing · Video A",
        exerciseType: "shadowing",
        campId: "camp-1",
        createdAt: "2026-11-23T08:00:00Z",
      },
      {
        date: "2026-11-23",
        value: 7.5,
        sessionId: "sh2",
        sessionLabel: "Shadowing · AI Clip",
        exerciseType: "shadowing",
        campId: "camp-1",
        createdAt: "2026-11-23T20:00:00Z",
      },
    ];
    const series = buildMetricChartSeries(shadowObs, "sum", "all");
    expect(series).toHaveLength(1);
    expect(series[0]?.value).toBe(16);
    expect(series[0]?.sessionId).toBe("sh2");
  });

  it("filters by activeCampId BEFORE daily aggregation so non-camp sessions never leak", () => {
    const campSeries = buildMetricChartSeries(SAMPLE_OBS, "avg", "camp", {
      activeCampId: "camp-1",
    });
    const nov18 = campSeries.find((p) => p.date === "2026-11-18");
    // Only s3 (124 WPM) belongs to camp-1; s2 (112 WPM) is excluded before averaging.
    expect(nov18?.value).toBe(124);
    expect(nov18?.sessionCount).toBe(1);
  });

  it("filters 7d and 30d anchored to referenceDate (localToday)", () => {
    const last7 = buildMetricChartSeries(SAMPLE_OBS, "avg", "7d", {
      referenceDate: "2026-11-23",
    });
    // 7d inclusive: 2026-11-17 .. 2026-11-23 -> includes Nov 18 and Nov 23, excludes Nov 01
    expect(last7.map((p) => p.date)).toEqual(["2026-11-18", "2026-11-23"]);

    const last30 = buildMetricChartSeries(SAMPLE_OBS, "avg", "30d", {
      referenceDate: "2026-11-23",
    });
    expect(last30.map((p) => p.date)).toEqual(["2026-11-01", "2026-11-18", "2026-11-23"]);

    const stale = filterItemsByRange(SAMPLE_OBS, "7d", { referenceDate: "2026-12-20" });
    expect(stale).toHaveLength(0);
  });
});

describe("computePeriodDelta", () => {
  it("returns null for fewer than 2 points or zero change", () => {
    expect(computePeriodDelta([])).toBeNull();
    expect(computePeriodDelta([{ value: 120 }])).toBeNull();
    expect(computePeriodDelta([{ value: 100 }, { value: 100 }])).toBeNull();
  });

  it("compares second-half average vs first-half average", () => {
    // First half avg = (100 + 100)/2 = 100; second half avg = (120 + 140)/2 = 130 -> +30%
    expect(
      computePeriodDelta([{ value: 100 }, { value: 100 }, { value: 120 }, { value: 140 }]),
    ).toBe(30);

    // Lowering fillers from 4.0 to 2.0 -> -50%
    expect(computePeriodDelta([{ value: 4 }, { value: 2 }])).toBe(-50);
  });

  it("handles zero baseline gracefully", () => {
    expect(computePeriodDelta([{ value: 0 }, { value: 5 }])).toBe(100);
    expect(computePeriodDelta([{ value: 0 }, { value: 0 }])).toBeNull();
  });
});

describe("findPersonalBest", () => {
  it("finds highest value when better='up' and favors latest on ties", () => {
    const pts = [
      { date: "2026-11-01", value: 110 },
      { date: "2026-11-02", value: 135 },
      { date: "2026-11-03", value: 135 },
    ];
    expect(findPersonalBest(pts, "up")?.date).toBe("2026-11-03");
  });

  it("finds lowest value when better='down'", () => {
    const pts = [
      { date: "2026-11-01", value: 4.2 },
      { date: "2026-11-02", value: 1.4 },
      { date: "2026-11-03", value: 2.1 },
    ];
    expect(findPersonalBest(pts, "down")?.date).toBe("2026-11-02");
  });

  it("returns null for fewer than 2 points", () => {
    expect(findPersonalBest([{ date: "2026-11-01", value: 100 }], "up")).toBeNull();
  });
});

describe("formatMetricValue", () => {
  it("formats units consistently", () => {
    expect(formatMetricValue(124.6, "WPM")).toBe("125");
    expect(formatMetricValue(3.14, "/ min")).toBe("3.1");
    expect(formatMetricValue(4.25, "/ 5")).toBe("4.3");
    expect(formatMetricValue(4.5, "min")).toBe("4.5");
    expect(formatMetricValue(15.2, "min")).toBe("15");
  });
});
