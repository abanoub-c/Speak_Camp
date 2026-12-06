import { getMetricDefinition } from "@/features/camps/constants";
import { createAndDeliverNotification } from "@/features/notifications/service";
import { generateTodayTasks } from "@/features/today/lib/tasks";
import { normalizePracticeWeekdays, resolveCampStatus } from "@/lib/date/camp-days";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CampGoal,
  CampStatus,
  CampWithDetails,
  GamificationRewardSummary,
  GoalDirection,
  PointsLedgerReason,
  RewardBreakdownItem,
  SessionExerciseType,
} from "@/types/domain";
import { getLevelTitle } from "./levels";
import {
  calculatePracticeMinutePoints,
  detectNewPersonalBests,
  detectNewlyAchievedGoals,
  PERSONAL_BEST_METRIC_KEYS,
  POINTS_REASON_LABELS,
  POINTS_RULES,
} from "./points";
import { getStreakMilestoneBonus } from "./streak";

interface AwardRpcRow {
  awarded_amount: number;
  new_balance: number;
  new_lifetime_points: number;
  previous_level: number;
  new_level: number;
  leveled_up: boolean;
  double_points_applied: boolean;
  duplicate_skipped: boolean;
}

interface RefreshStreakRpcRow {
  current_streak: number;
  longest_streak: number;
  total_practice_days: number;
  last_practice_date: string | null;
  streak_freezes: number;
  streak_incremented: boolean;
  freezes_consumed: number;
  milestone_reached: number | null;
  qualified_today: boolean;
  today_minutes: number;
}

export interface AwardSessionGamificationInput {
  userId: string;
  sessionId: string;
  localDate: string;
  durationSeconds: number;
  campId: string | null;
  exerciseType: SessionExerciseType;
  /** Optional explicit extra duration delta for shadowing sessions that grow via 15s autosave. */
  isAutosaveTick?: boolean;
}

/**
 * Server-only orchestrator called whenever a speaking session finishes (or updates via Shadowing
 * timer / Comfort check). Atomically updates streak, awards idempotent points across all PRD §3.12
 * rules (session complete, practice minutes capped 60/day, all today's camp tasks, goal hits,
 * personal bests, streak milestones, camp completion), and returns a reward summary for UI toasts
 * and `<LevelUpModal>`.
 */
export async function awardGamificationForSession(
  input: AwardSessionGamificationInput,
): Promise<GamificationRewardSummary | null> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    // Gracefully skip if service role key is missing in local unit-test/dev setup.
    return null;
  }

  const breakdown: RewardBreakdownItem[] = [];
  let totalPointsAwarded = 0;
  let initialLevel: number | null = null;
  let latestLevel = 1;
  let latestBalance = 0;
  let latestLifetime = 0;
  let doublePointsActive = false;

  async function grant(
    amount: number,
    reason: PointsLedgerReason,
    label: string,
    refId: string | null,
    idempotencyKey: string,
  ): Promise<number> {
    if (amount <= 0) return 0;
    const { data, error } = await admin.rpc("award_points", {
      p_user_id: input.userId,
      p_amount: amount,
      p_reason: reason,
      p_ref_id: refId ?? undefined,
      p_idempotency_key: idempotencyKey,
      p_apply_double_points: true,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      return 0;
    }

    const row = data[0] as unknown as AwardRpcRow;
    if (initialLevel === null) {
      initialLevel = row.previous_level;
    }
    latestLevel = row.new_level;
    latestBalance = row.new_balance;
    latestLifetime = row.new_lifetime_points;
    if (row.double_points_applied) {
      doublePointsActive = true;
    }

    if (!row.duplicate_skipped && row.awarded_amount > 0) {
      totalPointsAwarded += row.awarded_amount;
      breakdown.push({
        reason,
        label,
        amount: row.awarded_amount,
        doubled: row.double_points_applied,
      });
      return row.awarded_amount;
    }

    return 0;
  }

  // Read baseline stats so we always have accurate fallback balance/level even if 0 new pts awarded.
  const { data: baselineStats } = await admin
    .from("user_stats")
    .select("points_balance, lifetime_points, level, current_streak, longest_streak, total_practice_days")
    .eq("user_id", input.userId)
    .maybeSingle();

  if (baselineStats) {
    initialLevel = baselineStats.level;
    latestLevel = baselineStats.level;
    latestBalance = baselineStats.points_balance;
    latestLifetime = baselineStats.lifetime_points;
  }

  // 1. Refresh timezone-aware streak (checks >= streak_min_minutes today & auto-consumes freezes)
  const streakSummary: GamificationRewardSummary["streak"] = {
    currentStreak: baselineStats?.current_streak ?? 0,
    longestStreak: baselineStats?.longest_streak ?? 0,
    totalPracticeDays: baselineStats?.total_practice_days ?? 0,
    streakIncremented: false,
    freezesConsumed: 0,
    milestoneReached: null,
    qualifiedToday: false,
  };

  const { data: streakData } = await admin.rpc("refresh_streak", {
    p_user_id: input.userId,
    p_local_date: input.localDate,
  });

  if (Array.isArray(streakData) && streakData.length > 0) {
    const s = streakData[0] as unknown as RefreshStreakRpcRow;
    streakSummary.currentStreak = s.current_streak;
    streakSummary.longestStreak = s.longest_streak;
    streakSummary.totalPracticeDays = s.total_practice_days;
    streakSummary.streakIncremented = s.streak_incremented;
    streakSummary.freezesConsumed = s.freezes_consumed;
    streakSummary.milestoneReached = s.milestone_reached;
    streakSummary.qualifiedToday = s.qualified_today;

    if (s.streak_incremented && s.milestone_reached) {
      const milestonePts = getStreakMilestoneBonus(s.milestone_reached);
      if (milestonePts > 0) {
        const awarded = await grant(
          milestonePts,
          "streak_milestone",
          `${s.milestone_reached}-day streak milestone`,
          null,
          `streak-milestone:${s.milestone_reached}:${input.localDate}`,
        );
        if (awarded > 0) {
          await createAndDeliverNotification({
            userId: input.userId,
            type: "streak_milestone",
            title: `${s.milestone_reached}-day streak milestone! 🔥`,
            body: `Incredible consistency! You earned +${awarded} bonus points for reaching ${s.milestone_reached} consecutive days.`,
            link: "/today",
            dedupeKey: `streak_milestone:${s.milestone_reached}:${input.localDate}`,
          }).catch(() => undefined);
        }
      }
    }
  }

  // 2. Session completion bonus (+10 pts, once per session)
  await grant(
    POINTS_RULES.SESSION_COMPLETE,
    "session_complete",
    POINTS_REASON_LABELS.session_complete,
    input.sessionId,
    `session-complete:${input.sessionId}`,
  );

  // 3. Practice minute points (+1/min, capped at 60/day across all sessions on localDate)
  const { data: todayDoneSessions } = await admin
    .from("practice_sessions")
    .select("id, camp_id, exercise_type, duration_seconds")
    .eq("user_id", input.userId)
    .eq("local_date", input.localDate)
    .eq("status", "done");

  const totalTodaySeconds = (todayDoneSessions ?? []).reduce(
    (sum, s) => sum + Math.max(0, s.duration_seconds),
    0,
  );

  // Count how many practice-minute base points have already been awarded today via idempotency keys.
  const { data: todayMinuteRows } = await admin
    .from("points_ledger")
    .select("amount, metadata")
    .eq("user_id", input.userId)
    .eq("reason", "practice_minutes")
    .like("idempotency_key", `practice-mins:${input.localDate}:%`);

  const alreadyAwardedBaseMins = (todayMinuteRows ?? []).reduce((sum, row) => {
    const meta = row.metadata as Record<string, unknown> | null;
    const base =
      meta && typeof meta.base_amount === "number" ? meta.base_amount : Math.max(0, row.amount);
    return sum + base;
  }, 0);

  const totalEarnedTodayMins = Math.min(
    POINTS_RULES.DAILY_MINUTE_POINTS_CAP,
    Math.floor(totalTodaySeconds / 60),
  );
  const deltaMinsToAward = Math.max(0, totalEarnedTodayMins - alreadyAwardedBaseMins);
  const safeMinutePts = calculatePracticeMinutePoints(
    deltaMinsToAward * 60,
    alreadyAwardedBaseMins,
  );

  if (safeMinutePts > 0) {
    await grant(
      safeMinutePts,
      "practice_minutes",
      `${safeMinutePts} practice minute${safeMinutePts === 1 ? "" : "s"}`,
      input.sessionId,
      `practice-mins:${input.localDate}:${alreadyAwardedBaseMins + safeMinutePts}`,
    );
  }

  // 4. Check active camps -> "All of today's camp tasks done" (+25 pts) + goal hits (+15 pts)
  const { data: rawCamps } = await admin
    .from("camps")
    .select("*, camp_exercises(*), camp_goals(*)")
    .eq("user_id", input.userId)
    .in("status", ["active", "scheduled"]);

  const mappedCamps: CampWithDetails[] = (rawCamps ?? []).map((row) => {
    const storedStatus = row.status as CampStatus;
    const effectiveStatus = resolveCampStatus(
      storedStatus,
      row.start_date,
      row.end_date,
      input.localDate,
    );

    const exercises = (row.camp_exercises ?? [])
      .map((ex) => {
        if (ex.exercise_type === "shadowing") {
          return {
            id: ex.id,
            camp_id: ex.camp_id,
            exercise_type: "shadowing" as const,
            settings: ex.settings as unknown as {
              dailyMinutes: number;
              levels: ("A1" | "A2" | "B1" | "B2" | "C1" | "C2")[];
              categories: string[];
              source: "library" | "ai" | "both";
              repetitionsPerClip: number;
            },
            sort_order: ex.sort_order,
          };
        }
        if (ex.exercise_type === "repeat_talk") {
          return {
            id: ex.id,
            camp_id: ex.camp_id,
            exercise_type: "repeat_talk" as const,
            settings: ex.settings as unknown as {
              pattern: number[];
              categoryIds: string[];
              sessionsPerDay: number;
              topicMode: "random" | "pick" | "weekly";
              prepSeconds: 0 | 30 | 60;
            },
            sort_order: ex.sort_order,
          };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const goals: CampGoal[] = (row.camp_goals ?? []).map((g) => ({
      id: g.id,
      camp_id: g.camp_id,
      metric_key: g.metric_key,
      target: g.target !== null && g.target !== undefined ? Number(g.target) : null,
      direction: (g.direction === "lte" ? "lte" : "gte") as GoalDirection,
      achieved_at: g.achieved_at,
    }));

    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      emoji: row.emoji,
      color: row.color as CampWithDetails["color"],
      description: row.description,
      start_date: row.start_date,
      end_date: row.end_date,
      num_days: row.num_days,
      practice_weekdays: normalizePracticeWeekdays(row.practice_weekdays),
      reminder_time: row.reminder_time,
      status: storedStatus,
      effective_status: effectiveStatus,
      completed_at: row.completed_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      exercises,
      goals,
    };
  });

  if (mappedCamps.length > 0) {
    const campExerciseSessions = (todayDoneSessions ?? [])
      .filter((s) => s.exercise_type === "shadowing" || s.exercise_type === "repeat_talk")
      .map((s) => ({
        campId: s.camp_id,
        exerciseType: s.exercise_type as "shadowing" | "repeat_talk",
        durationSeconds: s.duration_seconds,
      }));

    const todayTasks = generateTodayTasks(mappedCamps, input.localDate, campExerciseSessions);
    if (todayTasks.totalCount > 0 && todayTasks.doneCount >= todayTasks.totalCount) {
      await grant(
        POINTS_RULES.CAMP_TASKS_ALL_DONE,
        "camp_tasks_done",
        POINTS_REASON_LABELS.camp_tasks_done,
        input.campId,
        `camp-tasks-done:${input.localDate}`,
      );
    }
  }

  // 5. Evaluate session metrics for newly achieved Camp Goals (+15) & Personal Bests (+20)
  if (!input.isAutosaveTick) {
    const { data: sessionMetricsRaw } = await admin
      .from("metric_results")
      .select("metric_key, value")
      .eq("user_id", input.userId)
      .eq("session_id", input.sessionId);

    const sessionMetrics = (sessionMetricsRaw ?? []).map((m) => ({
      metricKey: m.metric_key,
      value: Number(m.value),
    }));

    if (sessionMetrics.length > 0) {
      // Collapse session metrics (best per metric key in this session)
      const sessionMetricMap: Record<string, number> = {};
      for (const m of sessionMetrics) {
        const meta = getMetricDefinition(m.metricKey);
        const existing = sessionMetricMap[m.metricKey];
        if (existing === undefined) {
          sessionMetricMap[m.metricKey] = m.value;
        } else if (meta?.direction === "lte" ? m.value < existing : m.value > existing) {
          sessionMetricMap[m.metricKey] = m.value;
        }
      }

      // 5a. Newly achieved camp goals on active camps (scoped to linked camp or all active camps)
      const relevantCamps = input.campId
        ? mappedCamps.filter((c) => c.id === input.campId)
        : mappedCamps.filter((c) => c.effective_status === "active");

      const candidateGoals = relevantCamps.flatMap((c) => c.goals);
      const newlyAchieved = detectNewlyAchievedGoals(candidateGoals, sessionMetricMap);

      for (const hit of newlyAchieved) {
        await admin
          .from("camp_goals")
          .update({ achieved_at: new Date().toISOString() })
          .eq("id", hit.goalId)
          .eq("user_id", input.userId)
          .is("achieved_at", null);

        const awarded = await grant(
          POINTS_RULES.GOAL_HIT,
          "goal_hit",
          `Goal hit: ${hit.label}`,
          hit.goalId,
          `goal-hit:${hit.goalId}`,
        );
        if (awarded > 0) {
          await createAndDeliverNotification({
            userId: input.userId,
            type: "goal_achieved",
            title: `Goal achieved: ${hit.label} 🎯`,
            body: `You hit your camp target and earned +${awarded} points. Keep the momentum going!`,
            link: input.campId ? `/camps/${input.campId}` : "/progress",
            dedupeKey: `goal_achieved:${hit.goalId}`,
          }).catch(() => undefined);
        }
      }

      // 5b. Personal Bests across core metrics (compare against all prior sessions)
      const pbKeysInSession = Array.from(
        new Set(
          sessionMetrics
            .map((m) => m.metricKey)
            .filter((k) => (PERSONAL_BEST_METRIC_KEYS as readonly string[]).includes(k)),
        ),
      );

      if (pbKeysInSession.length > 0) {
        const { data: priorRows } = await admin
          .from("metric_results")
          .select("metric_key, value")
          .eq("user_id", input.userId)
          .neq("session_id", input.sessionId)
          .in("metric_key", pbKeysInSession)
          .limit(3000);

        const priorBestByMetric: Record<string, number> = {};
        for (const row of priorRows ?? []) {
          const val = Number(row.value);
          if (!Number.isFinite(val)) continue;
          const meta = getMetricDefinition(row.metric_key);
          const current = priorBestByMetric[row.metric_key];
          if (current === undefined) {
            priorBestByMetric[row.metric_key] = val;
          } else if (meta?.direction === "lte" ? val < current : val > current) {
            priorBestByMetric[row.metric_key] = val;
          }
        }

        const pbHits = detectNewPersonalBests(sessionMetrics, priorBestByMetric);
        for (const pb of pbHits) {
          const awarded = await grant(
            POINTS_RULES.PERSONAL_BEST,
            "personal_best",
            `New PB: ${pb.label}`,
            input.sessionId,
            `pb:${input.sessionId}:${pb.metricKey}`,
          );
          if (awarded > 0) {
            await createAndDeliverNotification({
              userId: input.userId,
              type: "personal_best",
              title: `New personal best: ${pb.label} ⭐`,
              body: `You set a new record of ${pb.newValue} on ${pb.label} (+${awarded} pts).`,
              link: `/sessions/${input.sessionId}`,
              dedupeKey: `personal_best:${input.sessionId}:${pb.metricKey}`,
            }).catch(() => undefined);
          }
        }
      }
    }
  }

  // 6. Auto-complete any camps whose end_date has passed and award +200 pts once
  for (const camp of mappedCamps) {
    if (camp.status !== "completed" && camp.effective_status === "completed") {
      const completedBonus = await awardCampCompletionBonusInternal(admin, input.userId, camp.id, camp.name);
      if (completedBonus && completedBonus.awardedAmount > 0) {
        totalPointsAwarded += completedBonus.awardedAmount;
        latestBalance = completedBonus.newBalance;
        latestLifetime = completedBonus.newLifetimePoints;
        latestLevel = completedBonus.newLevel;
        if (completedBonus.doublePointsApplied) {
          doublePointsActive = true;
        }
        breakdown.push({
          reason: "camp_complete",
          label: `Camp completed: ${camp.name}`,
          amount: completedBonus.awardedAmount,
          doubled: completedBonus.doublePointsApplied,
        });
      }
    }
  }

  // 7. Update practice_sessions.points_awarded with cumulative points earned for this session
  if (totalPointsAwarded > 0) {
    const { data: sessionRow } = await admin
      .from("practice_sessions")
      .select("points_awarded")
      .eq("id", input.sessionId)
      .eq("user_id", input.userId)
      .maybeSingle();

    const prevPoints = sessionRow?.points_awarded ?? 0;
    await admin
      .from("practice_sessions")
      .update({ points_awarded: prevPoints + totalPointsAwarded })
      .eq("id", input.sessionId)
      .eq("user_id", input.userId);
  }

  const prevLevel = initialLevel ?? latestLevel;

  if (latestLevel > prevLevel) {
    const newTitle = getLevelTitle(latestLevel);
    await createAndDeliverNotification({
      userId: input.userId,
      type: "level_up",
      title: `Level ${latestLevel} unlocked — ${newTitle}!`,
      body: `You climbed from Level ${prevLevel} to Level ${latestLevel}. Visit the Shop to spend your points!`,
      link: "/shop",
      dedupeKey: `level_up:${latestLevel}`,
    }).catch(() => undefined);
  }

  return {
    totalPointsAwarded,
    breakdown,
    newBalance: latestBalance,
    newLifetimePoints: latestLifetime,
    previousLevel: prevLevel,
    newLevel: latestLevel,
    newLevelTitle: getLevelTitle(latestLevel),
    leveledUp: latestLevel > prevLevel,
    doublePointsActive,
    streak: streakSummary,
  };
}

async function awardCampCompletionBonusInternal(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  campId: string,
  campName: string,
): Promise<{
  awardedAmount: number;
  newBalance: number;
  newLifetimePoints: number;
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
  doublePointsApplied: boolean;
} | null> {
  // Atomically mark camp completed only once
  const { data: updated } = await admin
    .from("camps")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
    })
    .eq("id", campId)
    .eq("user_id", userId)
    .neq("status", "completed")
    .select("id")
    .maybeSingle();

  if (!updated) {
    return null;
  }

  // Increment user_stats.camps_completed
  const { data: stats } = await admin
    .from("user_stats")
    .select("camps_completed")
    .eq("user_id", userId)
    .maybeSingle();

  if (stats) {
    await admin
      .from("user_stats")
      .update({ camps_completed: stats.camps_completed + 1 })
      .eq("user_id", userId);
  }

  const { data: awardData } = await admin.rpc("award_points", {
    p_user_id: userId,
    p_amount: POINTS_RULES.CAMP_COMPLETE,
    p_reason: "camp_complete",
    p_ref_id: campId,
    p_idempotency_key: `camp-complete:${campId}`,
    p_apply_double_points: true,
  });

  if (!Array.isArray(awardData) || awardData.length === 0) {
    return null;
  }

  const row = awardData[0] as unknown as AwardRpcRow;
  const awardedAmount = row.duplicate_skipped ? 0 : row.awarded_amount;

  await createAndDeliverNotification({
    userId,
    type: "camp_completed",
    title: `Camp completed: ${campName} 🏆`,
    body:
      awardedAmount > 0
        ? `Congratulations! You finished ${campName} and earned +${awardedAmount} bonus points.`
        : `Congratulations on completing ${campName}! Review your results on the camp page.`,
    link: `/camps/${campId}`,
    dedupeKey: `camp_completed:${campId}`,
  }).catch(() => undefined);

  if (row.leveled_up) {
    const newTitle = getLevelTitle(row.new_level);
    await createAndDeliverNotification({
      userId,
      type: "level_up",
      title: `Level ${row.new_level} unlocked — ${newTitle}!`,
      body: `Completing ${campName} pushed you to Level ${row.new_level}!`,
      link: "/shop",
      dedupeKey: `level_up:${row.new_level}`,
    }).catch(() => undefined);
  }

  return {
    awardedAmount,
    newBalance: row.new_balance,
    newLifetimePoints: row.new_lifetime_points,
    previousLevel: row.previous_level,
    newLevel: row.new_level,
    leveledUp: row.leveled_up,
    doublePointsApplied: row.double_points_applied,
  };
}

/**
 * Marks a camp as completed (either naturally after end_date or explicitly completed by user),
 * increments `user_stats.camps_completed`, and awards the +200 camp completion bonus once.
 */
export async function completeCampAndAwardBonus(
  userId: string,
  campId: string,
  campName: string,
): Promise<GamificationRewardSummary | null> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }

  const res = await awardCampCompletionBonusInternal(admin, userId, campId, campName);
  if (!res) return null;

  const { data: stats } = await admin
    .from("user_stats")
    .select("current_streak, longest_streak, total_practice_days")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    totalPointsAwarded: res.awardedAmount,
    breakdown:
      res.awardedAmount > 0
        ? [
            {
              reason: "camp_complete",
              label: `Completed camp: ${campName}`,
              amount: res.awardedAmount,
              doubled: res.doublePointsApplied,
            },
          ]
        : [],
    newBalance: res.newBalance,
    newLifetimePoints: res.newLifetimePoints,
    previousLevel: res.previousLevel,
    newLevel: res.newLevel,
    newLevelTitle: getLevelTitle(res.newLevel),
    leveledUp: res.leveledUp,
    doublePointsActive: res.doublePointsApplied,
    streak: {
      currentStreak: stats?.current_streak ?? 0,
      longestStreak: stats?.longest_streak ?? 0,
      totalPracticeDays: stats?.total_practice_days ?? 0,
      streakIncremented: false,
      freezesConsumed: 0,
      milestoneReached: null,
      qualifiedToday: false,
    },
  };
}

/**
 * Awards +30 points (doubled if Double Points 24h is active) idempotently when a learner
 * masters a recurring mistake (`open -> practicing -> mastered`, PRD §3.9 & §3.12).
 */
export async function awardMistakeMasteredPoints(
  userId: string,
  mistakeId: string,
  mistakeTitle: string,
): Promise<GamificationRewardSummary | null> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }

  const { data: awardData, error } = await admin.rpc("award_points", {
    p_user_id: userId,
    p_amount: POINTS_RULES.MISTAKE_MASTERED,
    p_reason: "mistake_mastered",
    p_ref_id: mistakeId,
    p_idempotency_key: `mistake-mastered:${mistakeId}`,
    p_apply_double_points: true,
  });

  if (error || !Array.isArray(awardData) || awardData.length === 0) {
    return null;
  }

  const row = awardData[0] as unknown as AwardRpcRow;
  const awarded = row.duplicate_skipped ? 0 : row.awarded_amount;

  const { data: stats } = await admin
    .from("user_stats")
    .select("current_streak, longest_streak, total_practice_days")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    totalPointsAwarded: awarded,
    breakdown:
      awarded > 0
        ? [
            {
              reason: "mistake_mastered",
              label: `Mastered: ${mistakeTitle}`,
              amount: awarded,
              doubled: row.double_points_applied,
            },
          ]
        : [],
    newBalance: row.new_balance,
    newLifetimePoints: row.new_lifetime_points,
    previousLevel: row.previous_level,
    newLevel: row.new_level,
    newLevelTitle: getLevelTitle(row.new_level),
    leveledUp: row.leveled_up,
    doublePointsActive: row.double_points_applied,
    streak: {
      currentStreak: stats?.current_streak ?? 0,
      longestStreak: stats?.longest_streak ?? 0,
      totalPracticeDays: stats?.total_practice_days ?? 0,
      streakIncremented: false,
      freezesConsumed: 0,
      milestoneReached: null,
      qualifiedToday: false,
    },
  };
}

/**
 * Awards +10 points (doubled if Double Points 24h is active) idempotently when a learner
 * completes their Daily Lesson (Phase 12).
 */
export async function awardLessonCompletePoints(
  userId: string,
  lessonId: string,
  lessonTitle: string,
): Promise<GamificationRewardSummary | null> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }

  const { data: awardData, error } = await admin.rpc("award_points", {
    p_user_id: userId,
    p_amount: POINTS_RULES.LESSON_COMPLETE,
    p_reason: "lesson_complete",
    p_ref_id: lessonId,
    p_idempotency_key: `lesson-complete:${lessonId}`,
    p_apply_double_points: true,
  });

  if (error || !Array.isArray(awardData) || awardData.length === 0) {
    return null;
  }

  const row = awardData[0] as unknown as AwardRpcRow;
  const awarded = row.duplicate_skipped ? 0 : row.awarded_amount;

  const { data: stats } = await admin
    .from("user_stats")
    .select("current_streak, longest_streak, total_practice_days")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    totalPointsAwarded: awarded,
    breakdown:
      awarded > 0
        ? [
            {
              reason: "lesson_complete",
              label: `Daily Lesson: ${lessonTitle}`,
              amount: awarded,
              doubled: row.double_points_applied,
            },
          ]
        : [],
    newBalance: row.new_balance,
    newLifetimePoints: row.new_lifetime_points,
    previousLevel: row.previous_level,
    newLevel: row.new_level,
    newLevelTitle: getLevelTitle(row.new_level),
    leveledUp: row.leveled_up,
    doublePointsActive: row.double_points_applied,
    streak: {
      currentStreak: stats?.current_streak ?? 0,
      longestStreak: stats?.longest_streak ?? 0,
      totalPracticeDays: stats?.total_practice_days ?? 0,
      streakIncremented: false,
      freezesConsumed: 0,
      milestoneReached: null,
      qualifiedToday: false,
    },
  };
}

/**
 * Awards +30 points (doubled if Double Points 24h is active) idempotently when a lesson target
 * graduates to "Learned" after 3 distinct days of clean use in free speech (Phase 12).
 */
export async function awardLessonLearnedPoints(
  userId: string,
  reviewId: string,
  lessonTitle: string,
): Promise<GamificationRewardSummary | null> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }

  const { data: awardData, error } = await admin.rpc("award_points", {
    p_user_id: userId,
    p_amount: POINTS_RULES.LESSON_LEARNED,
    p_reason: "lesson_learned",
    p_ref_id: reviewId,
    p_idempotency_key: `lesson-learned:${reviewId}`,
    p_apply_double_points: true,
  });

  if (error || !Array.isArray(awardData) || awardData.length === 0) {
    return null;
  }

  const row = awardData[0] as unknown as AwardRpcRow;
  const awarded = row.duplicate_skipped ? 0 : row.awarded_amount;

  const { data: stats } = await admin
    .from("user_stats")
    .select("current_streak, longest_streak, total_practice_days")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    totalPointsAwarded: awarded,
    breakdown:
      awarded > 0
        ? [
            {
              reason: "lesson_learned",
              label: `Learned: ${lessonTitle}`,
              amount: awarded,
              doubled: row.double_points_applied,
            },
          ]
        : [],
    newBalance: row.new_balance,
    newLifetimePoints: row.new_lifetime_points,
    previousLevel: row.previous_level,
    newLevel: row.new_level,
    newLevelTitle: getLevelTitle(row.new_level),
    leveledUp: row.leveled_up,
    doublePointsActive: row.double_points_applied,
    streak: {
      currentStreak: stats?.current_streak ?? 0,
      longestStreak: stats?.longest_streak ?? 0,
      totalPracticeDays: stats?.total_practice_days ?? 0,
      streakIncremented: false,
      freezesConsumed: 0,
      milestoneReached: null,
      qualifiedToday: false,
    },
  };
}

/**
 * Atomically consumes 1 Shop AI credit (e.g. `ai-voice-credits-5`) when the daily free quota is exhausted.
 */
export async function consumeShopAiCredit(
  userId: string,
  itemSlug: "ai-voice-credits-5" | "deep-feedback-report" | "ai-topic-pack",
): Promise<{ consumed: boolean; remaining: number }> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("consume_inventory_credit", {
      p_user_id: userId,
      p_item_slug: itemSlug,
      p_amount: 1,
    });
    if (error || !Array.isArray(data) || data.length === 0) {
      return { consumed: false, remaining: 0 };
    }
    const row = data[0] as { consumed: boolean; remaining_quantity: number };
    return { consumed: Boolean(row.consumed), remaining: Number(row.remaining_quantity ?? 0) };
  } catch {
    return { consumed: false, remaining: 0 };
  }
}
