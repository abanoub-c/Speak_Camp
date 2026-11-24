import { describe, expect, it } from "vitest";
import {
  applyDrillAttemptToMastery,
  applySessionOutcomeToMastery,
  getMasteryProgress,
  type MistakeMasterySnapshot,
} from "./mastery";

describe("mistake mastery state machine (PRD §3.9)", () => {
  const T = "2026-11-24T18:00:00.000Z";

  it("moves open -> practicing on drill attempt and tracks 3 consecutive passes", () => {
    let state: MistakeMasterySnapshot = {
      status: "open",
      consecutive_drill_passes: 0,
      clean_sessions_since_practice: 0,
      mastered_at: null,
    };

    const r1 = applyDrillAttemptToMastery(state, true, T);
    expect(r1.nextStatus).toBe("practicing");
    expect(r1.consecutiveDrillPasses).toBe(1);
    expect(r1.newlyMastered).toBe(false);

    const r2 = applyDrillAttemptToMastery(
      {
        status: r1.nextStatus,
        consecutive_drill_passes: r1.consecutiveDrillPasses,
        clean_sessions_since_practice: r1.cleanSessionsSincePractice,
        mastered_at: r1.masteredAt,
      },
      false,
      T,
    );
    expect(r2.consecutiveDrillPasses).toBe(0);
    expect(r2.nextStatus).toBe("practicing");

    // 3 consecutive passes, still needs 3 clean sessions
    state = {
      status: "practicing",
      consecutive_drill_passes: 2,
      clean_sessions_since_practice: 0,
      mastered_at: null,
    };
    const r3 = applyDrillAttemptToMastery(state, true, T);
    expect(r3.consecutiveDrillPasses).toBe(3);
    expect(r3.nextStatus).toBe("practicing");
    expect(r3.newlyMastered).toBe(false);
  });

  it("promotes practicing -> mastered after 3 consecutive drill passes AND 3 clean sessions", () => {
    let snap: MistakeMasterySnapshot = {
      status: "practicing",
      consecutive_drill_passes: 3,
      clean_sessions_since_practice: 0,
      mastered_at: null,
    };

    const s1 = applySessionOutcomeToMastery(snap, false, T);
    expect(s1.cleanSessionsSincePractice).toBe(1);
    expect(s1.nextStatus).toBe("practicing");

    snap = {
      status: s1.nextStatus,
      consecutive_drill_passes: s1.consecutiveDrillPasses,
      clean_sessions_since_practice: s1.cleanSessionsSincePractice,
      mastered_at: s1.masteredAt,
    };
    const s2 = applySessionOutcomeToMastery(snap, false, T);
    expect(s2.cleanSessionsSincePractice).toBe(2);
    expect(s2.newlyMastered).toBe(false);

    snap = {
      status: s2.nextStatus,
      consecutive_drill_passes: s2.consecutiveDrillPasses,
      clean_sessions_since_practice: s2.cleanSessionsSincePractice,
      mastered_at: s2.masteredAt,
    };
    const s3 = applySessionOutcomeToMastery(snap, false, T);
    expect(s3.cleanSessionsSincePractice).toBe(3);
    expect(s3.nextStatus).toBe("mastered");
    expect(s3.newlyMastered).toBe(true);
    expect(s3.masteredAt).toBe(T);
  });

  it("also promotes immediately on the 3rd consecutive drill pass when 3 clean sessions are already met", () => {
    const res = applyDrillAttemptToMastery(
      {
        status: "practicing",
        consecutive_drill_passes: 2,
        clean_sessions_since_practice: 3,
        mastered_at: null,
      },
      true,
      T,
    );
    expect(res.nextStatus).toBe("mastered");
    expect(res.newlyMastered).toBe(true);
  });

  it("resets clean session count and reopens mastered mistakes if they recur in a session", () => {
    const res = applySessionOutcomeToMastery(
      {
        status: "mastered",
        consecutive_drill_passes: 4,
        clean_sessions_since_practice: 3,
        mastered_at: "2026-11-20T00:00:00.000Z",
      },
      true,
      T,
    );
    expect(res.nextStatus).toBe("practicing");
    expect(res.reopened).toBe(true);
    expect(res.cleanSessionsSincePractice).toBe(0);
    expect(res.consecutiveDrillPasses).toBe(0);
    expect(res.masteredAt).toBeNull();
  });

  it("computes readable mastery progress percentages", () => {
    expect(
      getMasteryProgress({
        status: "practicing",
        consecutive_drill_passes: 3,
        clean_sessions_since_practice: 0,
        mastered_at: null,
      }).overallPercent,
    ).toBe(50);

    expect(
      getMasteryProgress({
        status: "mastered",
        consecutive_drill_passes: 3,
        clean_sessions_since_practice: 3,
        mastered_at: T,
      }).overallPercent,
    ).toBe(100);
  });
});
