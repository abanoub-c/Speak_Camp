import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCampCompletionSummary, getUserCamps } from "@/features/camps/queries";
import { getTodayPracticeSummaries } from "@/features/evaluation/queries";
import { getTodayLessonSummary } from "@/features/lessons/queries";
import { getCurrentUserData } from "@/features/profile/queries";
import { CurrentCampCard } from "@/features/today/components/CurrentCampCard";
import { LevelProgressStrip } from "@/features/today/components/LevelProgressStrip";
import { QuickStartGrid } from "@/features/today/components/QuickStartGrid";
import { QuoteCard } from "@/features/today/components/QuoteCard";
import { StreakCard } from "@/features/today/components/StreakCard";
import { TodayLessonCard } from "@/features/today/components/TodayLessonCard";
import { TodayTasksCard } from "@/features/today/components/TodayTasksCard";
import { resolveDailyQuotes } from "@/features/today/lib/quotes";
import {
  generateTodayTasks,
  getWeekPracticeStrip,
  selectCurrentCamp,
} from "@/features/today/lib/tasks";
import { getQuotes } from "@/features/today/queries";
import { getLocalToday } from "@/lib/date/tz";

export const metadata: Metadata = {
  title: "Today",
};

export default async function TodayPage() {
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect("/login");
  }

  const { profile, stats } = userData;
  const localToday = getLocalToday(profile.timezone);

  const [camps, dbQuotes, todaySessionsRaw, todayLessonSummary] = await Promise.all([
    getUserCamps(profile.timezone),
    getQuotes(),
    getTodayPracticeSummaries(localToday),
    getTodayLessonSummary(localToday),
  ]);

  const campExerciseSessions = todaySessionsRaw.filter(
    (s): s is { campId: string | null; exerciseType: "shadowing" | "repeat_talk"; durationSeconds: number } =>
      s.exerciseType === "shadowing" || s.exerciseType === "repeat_talk",
  );

  const { quotes, initialIndex } = resolveDailyQuotes(dbQuotes, localToday);
  const campSelection = selectCurrentCamp(camps);
  const featuredCamp =
    campSelection.activeCamp ?? campSelection.upcomingCamp ?? campSelection.pausedCamp;
  const featuredCompletion = featuredCamp
    ? await getCampCompletionSummary(featuredCamp, localToday)
    : null;
  const todayTasks = generateTodayTasks(camps, localToday, campExerciseSessions);
  const weekDays = getWeekPracticeStrip(
    localToday,
    stats.current_streak,
    stats.last_practice_date,
  );

  return (
    <div className="space-y-6">
      {/* Row 1: Streak hero (5/12) + Daily quote (7/12) — practice only, no charts */}
      <section
        aria-label="Daily overview"
        className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch"
      >
        <div className="lg:col-span-5">
          <StreakCard
            currentStreak={stats.current_streak}
            longestStreak={stats.longest_streak}
            totalPracticeDays={stats.total_practice_days}
            lastPracticeDate={stats.last_practice_date}
            localToday={localToday}
            streakMinMinutes={profile.streak_min_minutes}
            streakFreezes={stats.streak_freezes}
            weekDays={weekDays}
          />
        </div>
        <div className="lg:col-span-7">
          <QuoteCard quotes={quotes} initialIndex={initialIndex} />
        </div>
      </section>

      {/* Row 2: Current camp with circular ProgressRing (or empty state CTA) */}
      <CurrentCampCard
        selection={campSelection}
        localToday={localToday}
        todayDoneCount={todayTasks.doneCount}
        todayTotalCount={todayTasks.totalCount}
        completedDateKeys={featuredCompletion?.completedDateKeys ?? []}
      />

      {/* Row 2b: Today's Daily Lesson (practice only, lazy generation, no charts) */}
      <TodayLessonCard summary={todayLessonSummary} />

      {/* Row 3: Today's practice checklist (from active camps) */}
      <TodayTasksCard result={todayTasks} />

      {/* Row 4: Quick start free practice buttons */}
      <QuickStartGrid
        lessonTitle={todayLessonSummary.lesson?.title ?? null}
        learnedCount={todayLessonSummary.learnedCount}
      />

      {/* Row 5: Small points & level progress strip */}
      <LevelProgressStrip
        level={stats.level}
        lifetimePoints={stats.lifetime_points}
        pointsBalance={stats.points_balance}
      />
    </div>
  );
}
