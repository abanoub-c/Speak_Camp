import type { MistakeStatus } from "@/types/domain";

/**
 * Mastery criteria from PRD §3.9:
 * "Status: open -> practicing -> mastered (mastered after 3 consecutive successful
 * drill attempts AND no recurrence in the next 3 sessions). Mastering awards points (+30)."
 */
export const REQUIRED_CONSECUTIVE_DRILL_PASSES = 3;
export const REQUIRED_CLEAN_SESSIONS = 3;

export interface MistakeMasterySnapshot {
  status: MistakeStatus;
  consecutive_drill_passes: number;
  clean_sessions_since_practice: number;
  mastered_at: string | null;
}

export interface MasteryTransitionResult {
  nextStatus: MistakeStatus;
  consecutiveDrillPasses: number;
  cleanSessionsSincePractice: number;
  masteredAt: string | null;
  newlyMastered: boolean;
  reopened: boolean;
}

/**
 * Pure state transition after a learner completes a spoken drill item.
 */
export function applyDrillAttemptToMastery(
  current: MistakeMasterySnapshot,
  passed: boolean,
  nowIso: string = new Date().toISOString(),
): MasteryTransitionResult {
  const nextConsecutive = passed ? current.consecutive_drill_passes + 1 : 0;
  const cleanSessions = current.clean_sessions_since_practice;

  // Reviewing an already-mastered mistake keeps its mastered state intact
  if (current.status === "mastered") {
    return {
      nextStatus: "mastered",
      consecutiveDrillPasses: nextConsecutive,
      cleanSessionsSincePractice: cleanSessions,
      masteredAt: current.mastered_at ?? nowIso,
      newlyMastered: false,
      reopened: false,
    };
  }

  const meetsMastery =
    nextConsecutive >= REQUIRED_CONSECUTIVE_DRILL_PASSES &&
    cleanSessions >= REQUIRED_CLEAN_SESSIONS;

  if (meetsMastery) {
    return {
      nextStatus: "mastered",
      consecutiveDrillPasses: nextConsecutive,
      cleanSessionsSincePractice: cleanSessions,
      masteredAt: nowIso,
      newlyMastered: true,
      reopened: false,
    };
  }

  return {
    nextStatus: "practicing",
    consecutiveDrillPasses: nextConsecutive,
    cleanSessionsSincePractice: cleanSessions,
    masteredAt: null,
    newlyMastered: false,
    reopened: false,
  };
}

/**
 * Pure state transition after a full speaking session finishes evaluation.
 * - If the mistake recurred in this session: resets `clean_sessions_since_practice` to 0
 *   (and reopens a `mastered` mistake to `practicing` so the learner can reinforce it).
 * - If the mistake did NOT recur and status is `practicing`: increments `clean_sessions_since_practice`
 *   and promotes to `mastered` once both mastery requirements (>= 3 passes & >= 3 clean sessions) hold.
 */
export function applySessionOutcomeToMastery(
  current: MistakeMasterySnapshot,
  recurredInSession: boolean,
  nowIso: string = new Date().toISOString(),
): MasteryTransitionResult {
  if (recurredInSession) {
    if (current.status === "mastered") {
      return {
        nextStatus: "practicing",
        consecutiveDrillPasses: 0,
        cleanSessionsSincePractice: 0,
        masteredAt: null,
        newlyMastered: false,
        reopened: true,
      };
    }

    return {
      nextStatus: current.status,
      consecutiveDrillPasses: current.consecutive_drill_passes,
      cleanSessionsSincePractice: 0,
      masteredAt: null,
      newlyMastered: false,
      reopened: false,
    };
  }

  // Did not recur in this completed session
  if (current.status !== "practicing") {
    return {
      nextStatus: current.status,
      consecutiveDrillPasses: current.consecutive_drill_passes,
      cleanSessionsSincePractice: current.clean_sessions_since_practice,
      masteredAt: current.mastered_at,
      newlyMastered: false,
      reopened: false,
    };
  }

  const nextCleanSessions = current.clean_sessions_since_practice + 1;
  const meetsMastery =
    current.consecutive_drill_passes >= REQUIRED_CONSECUTIVE_DRILL_PASSES &&
    nextCleanSessions >= REQUIRED_CLEAN_SESSIONS;

  if (meetsMastery) {
    return {
      nextStatus: "mastered",
      consecutiveDrillPasses: current.consecutive_drill_passes,
      cleanSessionsSincePractice: nextCleanSessions,
      masteredAt: nowIso,
      newlyMastered: true,
      reopened: false,
    };
  }

  return {
    nextStatus: "practicing",
    consecutiveDrillPasses: current.consecutive_drill_passes,
    cleanSessionsSincePractice: nextCleanSessions,
    masteredAt: null,
    newlyMastered: false,
    reopened: false,
  };
}

export interface MasteryProgressSummary {
  drillPasses: number;
  drillTarget: number;
  drillComplete: boolean;
  cleanSessions: number;
  cleanTarget: number;
  cleanComplete: boolean;
  overallPercent: number;
}

export function getMasteryProgress(snapshot: MistakeMasterySnapshot): MasteryProgressSummary {
  if (snapshot.status === "mastered") {
    return {
      drillPasses: Math.max(snapshot.consecutive_drill_passes, REQUIRED_CONSECUTIVE_DRILL_PASSES),
      drillTarget: REQUIRED_CONSECUTIVE_DRILL_PASSES,
      drillComplete: true,
      cleanSessions: Math.max(snapshot.clean_sessions_since_practice, REQUIRED_CLEAN_SESSIONS),
      cleanTarget: REQUIRED_CLEAN_SESSIONS,
      cleanComplete: true,
      overallPercent: 100,
    };
  }

  const drillCapped = Math.min(snapshot.consecutive_drill_passes, REQUIRED_CONSECUTIVE_DRILL_PASSES);
  const cleanCapped = Math.min(snapshot.clean_sessions_since_practice, REQUIRED_CLEAN_SESSIONS);
  const totalSteps = REQUIRED_CONSECUTIVE_DRILL_PASSES + REQUIRED_CLEAN_SESSIONS;

  return {
    drillPasses: snapshot.consecutive_drill_passes,
    drillTarget: REQUIRED_CONSECUTIVE_DRILL_PASSES,
    drillComplete: drillCapped >= REQUIRED_CONSECUTIVE_DRILL_PASSES,
    cleanSessions: snapshot.clean_sessions_since_practice,
    cleanTarget: REQUIRED_CLEAN_SESSIONS,
    cleanComplete: cleanCapped >= REQUIRED_CLEAN_SESSIONS,
    overallPercent: Math.round(((drillCapped + cleanCapped) / totalSteps) * 100),
  };
}
