import { describe, expect, it } from "vitest";
import type { MistakeRecord } from "@/types/domain";
import { shouldCarryOverLesson } from "./carry-over";
import { applyFocusCheckToReview } from "./graduation";
import { detectGrowthSignals, pickGrowthLesson } from "./growth";
import { evaluatePatterns, isLegacyWordPronunciationKey, type OccurrenceSessionStats } from "./patterns";
import { selectTodayLesson } from "./selection";
import { addCalendarDays, pickDueReviews, scheduleNextReview } from "./srs";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");

function makeMistake(overrides: Partial<MistakeRecord>): MistakeRecord {
  return {
    id: overrides.id ?? "m-1",
    user_id: "u-1",
    type: overrides.type ?? "grammar",
    key: overrides.key ?? "grammar:subject_verb_agreement",
    title: overrides.title ?? "Subject–verb agreement",
    explanation: "",
    examples: [],
    drill_pack: null,
    occurrences: overrides.occurrences ?? 4,
    impact: overrides.impact ?? 2,
    archived_at: overrides.archived_at ?? null,
    pinned_next: overrides.pinned_next ?? false,
    last_seen_at: overrides.last_seen_at ?? "2026-12-05T12:00:00.000Z",
    status: overrides.status ?? "open",
    consecutive_drill_passes: 0,
    clean_sessions_since_practice: 0,
    last_practiced_at: null,
    mastered_at: null,
    created_at: "2026-11-20T10:00:00.000Z",
    updated_at: "2026-12-05T12:00:00.000Z",
  };
}

describe("patterns qualification & slip filter", () => {
  it("filters out one-time slips and 30-day stale patterns, while allowing pinned patterns", () => {
    const mistakes = [
      makeMistake({ id: "qual", key: "grammar:verb_tense", occurrences: 4, impact: 3 }),
      makeMistake({ id: "slip-count", key: "grammar:articles", occurrences: 2 }),
      makeMistake({ id: "slip-1sess", key: "grammar:prepositions", occurrences: 5 }),
      makeMistake({
        id: "stale",
        key: "filler:like",
        occurrences: 8,
        last_seen_at: "2026-10-15T12:00:00.000Z",
      }),
      makeMistake({ id: "pinned", key: "grammar:plurals", occurrences: 1, pinned_next: true }),
    ];

    const stats = new Map<string, OccurrenceSessionStats>([
      ["qual", { totalOccurrences: 4, distinctSessions: 2, latestRecordingId: "r1", latestOriginal: "a", latestCorrection: "b", latestContext: "" }],
      ["slip-count", { totalOccurrences: 2, distinctSessions: 2, latestRecordingId: "r1", latestOriginal: "a", latestCorrection: "b", latestContext: "" }],
      ["slip-1sess", { totalOccurrences: 5, distinctSessions: 1, latestRecordingId: "r1", latestOriginal: "a", latestCorrection: "b", latestContext: "" }],
      ["stale", { totalOccurrences: 8, distinctSessions: 4, latestRecordingId: "r1", latestOriginal: "a", latestCorrection: "b", latestContext: "" }],
      ["pinned", { totalOccurrences: 1, distinctSessions: 1, latestRecordingId: "r1", latestOriginal: "a", latestCorrection: "b", latestContext: "" }],
    ]);

    const evaluated = evaluatePatterns(mistakes, stats, NOW);
    const qualifiedIds = evaluated.filter((p) => p.qualified).map((p) => p.mistake.id);

    expect(qualifiedIds).toEqual(["qual", "pinned"]);
    expect(evaluated.find((p) => p.mistake.id === "slip-1sess")?.isSlip).toBe(true);
    expect(evaluated.find((p) => p.mistake.id === "stale")?.isStale).toBe(true);
    expect(isLegacyWordPronunciationKey("pronunciation:thought")).toBe(true);
    expect(isLegacyWordPronunciationKey("pronunciation:sound_th")).toBe(false);
  });
});

describe("growth signals & CEFR readiness", () => {
  it("selects pause chunks when long pauses are high and avoids already-learned keys", () => {
    const signals = detectGrowthSignals({
      longPausesPerMinAvg: 4.5,
      linkersCountAvg: 5,
      complexSentenceRatioAvg: 0.4,
    });
    expect(signals[0]?.signal).toBe("pauses");

    const picked = pickGrowthLesson({
      userCefr: "B1",
      averages: { longPausesPerMinAvg: 4.5 },
      recentTargetKeys: new Set(),
      learnedTargetKeys: new Set(["growth:pause_let_me_think"]),
    });
    expect(picked.item.signal).toBe("pauses");
    expect(picked.item.key).not.toBe("growth:pause_let_me_think");
  });
});

describe("selectTodayLesson", () => {
  it("picks highest impact × frequency × readiness × recency fix, enforces 3-day cooldown, and applies 70/30 growth cadence", () => {
    const highImpact = makeMistake({ id: "m-tense", key: "grammar:verb_tense", title: "Verb tense", impact: 3, occurrences: 5 });
    const lowImpact = makeMistake({ id: "m-th", key: "pronunciation:sound_th", title: "/th/ sounds", impact: 1, occurrences: 6 });

    const stats = new Map<string, OccurrenceSessionStats>([
      ["m-tense", { totalOccurrences: 5, distinctSessions: 3, latestRecordingId: "r1", latestOriginal: "I go yesterday", latestCorrection: "I went yesterday", latestContext: "" }],
      ["m-th", { totalOccurrences: 6, distinctSessions: 3, latestRecordingId: "r2", latestOriginal: "think", latestCorrection: "think", latestContext: "" }],
    ]);
    const patterns = evaluatePatterns([highImpact, lowImpact], stats, NOW);

    // Day 1: high-impact tense beats low-impact /th/
    const pick1 = selectTodayLesson({
      userCefr: "B1",
      localToday: "2026-12-06",
      patterns,
      recentLessons: [],
      relapsedTargetKeys: new Set(),
      learnedTargetKeys: new Set(),
      metricAverages: { linkersCountAvg: 1.5 },
    });
    expect(pick1.source).toBe("fix");
    expect(pick1.targetKey).toBe("grammar:verb_tense");

    // After 2 consecutive fix lessons -> 30% growth cadence triggers
    const pickGrowth = selectTodayLesson({
      userCefr: "B1",
      localToday: "2026-12-06",
      patterns,
      recentLessons: [
        { localDate: "2026-12-05", source: "fix", targetKey: "grammar:articles", status: "completed" },
        { localDate: "2026-12-04", source: "fix", targetKey: "grammar:prepositions", status: "completed" },
      ],
      relapsedTargetKeys: new Set(),
      learnedTargetKeys: new Set(),
      metricAverages: { linkersCountAvg: 1.0 },
    });
    expect(pickGrowth.source).toBe("growth");

    // Cooldown skips verb_tense taught 1 day ago and picks next eligible pattern
    const pickCooldown = selectTodayLesson({
      userCefr: "B1",
      localToday: "2026-12-06",
      patterns,
      recentLessons: [
        { localDate: "2026-12-05", source: "fix", targetKey: "grammar:verb_tense", status: "completed" },
      ],
      relapsedTargetKeys: new Set(),
      learnedTargetKeys: new Set(),
      metricAverages: {},
    });
    expect(pickCooldown.targetKey).toBe("pronunciation:sound_th");

    // Empty patterns -> gracefully selects a growth lesson
    const pickEmpty = selectTodayLesson({
      userCefr: "A2",
      localToday: "2026-12-06",
      patterns: [],
      recentLessons: [],
      relapsedTargetKeys: new Set(),
      learnedTargetKeys: new Set(),
      metricAverages: {},
    });
    expect(pickEmpty.source).toBe("growth");
  });

  it("lets pinned_next override growth cadence and cooldown", () => {
    const pinned = makeMistake({ id: "m-pin", key: "grammar:articles", title: "Articles", pinned_next: true, occurrences: 1 });
    const patterns = evaluatePatterns(
      [pinned],
      new Map([["m-pin", { totalOccurrences: 1, distinctSessions: 1, latestRecordingId: null, latestOriginal: "", latestCorrection: "", latestContext: "" }]]),
      NOW,
    );

    const pick = selectTodayLesson({
      userCefr: "B1",
      localToday: "2026-12-06",
      patterns,
      recentLessons: [
        { localDate: "2026-12-05", source: "fix", targetKey: "grammar:verb_tense", status: "completed" },
        { localDate: "2026-12-04", source: "fix", targetKey: "grammar:prepositions", status: "completed" },
      ],
      relapsedTargetKeys: new Set(),
      learnedTargetKeys: new Set(),
      metricAverages: {},
    });

    expect(pick.source).toBe("fix");
    expect(pick.mistakeId).toBe("m-pin");
  });
});

describe("SRS expanding intervals & due picker", () => {
  it("expands on pass (1, 3, 7, 14, 30) and steps back on fail", () => {
    expect(addCalendarDays("2026-12-06", 1)).toBe("2026-12-07");
    expect(scheduleNextReview(0, true, "2026-12-06")).toEqual({
      nextStep: 1,
      intervalDays: 1,
      nextDueDate: "2026-12-07",
      lapsesDelta: 0,
    });
    expect(scheduleNextReview(2, true, "2026-12-06")).toEqual({
      nextStep: 3,
      intervalDays: 7,
      nextDueDate: "2026-12-13",
      lapsesDelta: 0,
    });
    expect(scheduleNextReview(2, false, "2026-12-06")).toEqual({
      nextStep: 1,
      intervalDays: 3,
      nextDueDate: "2026-12-09",
      lapsesDelta: 1,
    });
  });

  it("picks up to 2 due reviews with relapsed items prioritized", () => {
    const due = pickDueReviews(
      [
        { id: "r1", status: "learning", due_date: "2026-12-05", target_key: "a" },
        { id: "r2", status: "relapsed", due_date: "2026-12-06", target_key: "b" },
        { id: "r3", status: "learning", due_date: "2026-12-04", target_key: "c" },
        { id: "r4", status: "learning", due_date: "2026-12-10", target_key: "d" },
      ],
      "2026-12-06",
      "c",
      2,
    );
    expect(due.map((r) => r.id)).toEqual(["r2", "r1"]);
  });
});

describe("free-speech graduation & relapse", () => {
  it("graduates after 3 distinct local days of clean use and relapses on >= 2 errors after learned", () => {
    const base = {
      status: "learning" as const,
      step: 1,
      due_date: "2026-12-07",
      good_use_dates: ["2026-12-01", "2026-12-03"],
      relapse_count: 0,
      learned_at: null,
      after_recording_id: null,
    };

    // Same day again -> doesn't graduate yet
    const sameDay = applyFocusCheckToReview(base, { correctUses: 2, errors: 0 }, "2026-12-03", "rec-2");
    expect(sameDay.newlyLearned).toBe(false);
    expect(sameDay.goodUseDates).toHaveLength(2);

    // 3rd distinct day -> graduates!
    const grad = applyFocusCheckToReview(base, { correctUses: 3, errors: 0 }, "2026-12-06", "rec-3");
    expect(grad.newlyLearned).toBe(true);
    expect(grad.nextStatus).toBe("learned");
    expect(grad.afterRecordingId).toBe("rec-3");

    // 2 errors later -> relapses back into review
    const rel = applyFocusCheckToReview(
      {
        status: "learned",
        step: 3,
        due_date: "2026-12-20",
        good_use_dates: grad.goodUseDates,
        relapse_count: 0,
        learned_at: grad.learnedAt,
        after_recording_id: "rec-3",
      },
      { correctUses: 0, errors: 2 },
      "2026-12-15",
      "rec-4",
    );
    expect(rel.relapsed).toBe(true);
    expect(rel.nextStatus).toBe("relapsed");
    expect(rel.nextStep).toBe(0);
    expect(rel.nextDueDate).toBe("2026-12-15");
  });
});

describe("carry-over rule", () => {
  it("carries over an unfinished lesson from yesterday once, never twice", () => {
    expect(
      shouldCarryOverLesson(
        { local_date: "2026-12-05", status: "ready", carried_from_date: null },
        "2026-12-06",
      ),
    ).toBe(true);
    expect(
      shouldCarryOverLesson(
        { local_date: "2026-12-05", status: "in_progress", carried_from_date: "2026-12-04" },
        "2026-12-06",
      ),
    ).toBe(false);
    expect(
      shouldCarryOverLesson(
        { local_date: "2026-12-05", status: "completed", carried_from_date: null },
        "2026-12-06",
      ),
    ).toBe(false);
  });
});
