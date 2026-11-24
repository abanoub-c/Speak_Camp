import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Headphones,
  Play,
  Repeat,
  Target,
} from "lucide-react";
import { DayGrid } from "@/components/charts/DayGrid";
import { GoalRow } from "@/components/charts/GoalRow";
import { ProgressRing } from "@/components/charts/ProgressRing";
import { Badge, LevelBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUserData } from "@/features/profile/queries";
import { formatTimeForInput } from "@/features/profile/schemas";
import { CampChartsSection } from "@/features/camps/components/CampChartsSection";
import { CampCompletionSummary } from "@/features/camps/components/CampCompletionSummary";
import { CampDetailActions } from "@/features/camps/components/CampDetailActions";
import { buildCampCompletionReport } from "@/features/camps/lib/completion-summary";
import {
  CAMP_COLOR_MAP,
  getMetricDefinition,
  REPEAT_TALK_TOPIC_MODE_OPTIONS,
  SHADOWING_SOURCE_OPTIONS,
} from "@/features/camps/constants";
import { getCampById, getCampCompletionSummary } from "@/features/camps/queries";
import {
  buildMetricChartSeries,
  computePeriodDelta,
  getMetricChartConfig,
} from "@/features/progress/lib/series";
import { getCampProgressAnalytics } from "@/features/progress/queries";
import {
  buildCampDayGrid,
  formatDateRangeLabel,
  formatWeekdaysSummary,
  getCampDayProgress,
} from "@/lib/date/camp-days";
import { getLocalToday } from "@/lib/date/tz";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ campId: string }>;
}): Promise<Metadata> {
  const { campId } = await params;
  const userData = await getCurrentUserData();
  if (!userData) return { title: "Camp" };
  const camp = await getCampById(campId, userData.profile.timezone);
  return { title: camp ? camp.name : "Camp not found" };
}

export default async function CampDetailPage({
  params,
}: {
  params: Promise<{ campId: string }>;
}) {
  const { campId } = await params;
  const userData = await getCurrentUserData();
  if (!userData) {
    redirect(`/login?next=/camps/${campId}`);
  }

  const timezone = userData.profile.timezone;
  const camp = await getCampById(campId, timezone);
  if (!camp) {
    notFound();
  }

  const localToday = getLocalToday(timezone);
  const [completion, analytics] = await Promise.all([
    getCampCompletionSummary(camp, localToday),
    getCampProgressAnalytics(camp.id, userData.profile.id, localToday),
  ]);
  const progress = getCampDayProgress(camp, localToday, completion.completedDateKeys);
  const dayCells = buildCampDayGrid(camp, localToday, completion.completionMap);
  const colorMeta = CAMP_COLOR_MAP[camp.color];
  const reminderLabel = formatTimeForInput(camp.reminder_time);
  const completionReport =
    camp.effective_status === "completed"
      ? buildCampCompletionReport(analytics.observationsByMetric, camp.goals)
      : null;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div>
        <Link
          href="/camps"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All camps
        </Link>
      </div>

      {/* Header card with ProgressRing + Actions */}
      <Card className="overflow-hidden p-0">
        <div
          className="h-2 w-full"
          style={{ backgroundColor: colorMeta.cssVar }}
          aria-hidden="true"
        />
        <div className="flex flex-col gap-6 p-5 sm:p-7 md:flex-row md:items-center">
          <div className="flex justify-center md:justify-start">
            <ProgressRing
              value={progress.completionPercent}
              size="lg"
              color={colorMeta.cssVar}
              sublabel={progress.ringSublabel}
              ariaLabel={`${camp.name} completion ${progress.completionPercent}% — ${progress.dayLabel}`}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[28px] leading-none" aria-hidden="true">
                  {camp.emoji}
                </span>
                <h1 className="text-[26px] font-bold leading-tight text-text sm:text-[30px]">
                  {camp.name}
                </h1>
                <StatusBadge status={camp.effective_status} />
              </div>

              {camp.description && (
                <p className="max-w-[680px] text-[14px] text-text-muted">{camp.description}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge className="font-num">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {formatDateRangeLabel(camp.start_date, camp.end_date)}
              </Badge>
              <Badge className="font-num">{progress.dayLabel}</Badge>
              {camp.effective_status === "active" && progress.practiceDaysRemaining > 0 && (
                <Badge className="font-num">{progress.practiceDaysRemaining} days left</Badge>
              )}
              <Badge>{formatWeekdaysSummary(camp.practice_weekdays)}</Badge>
              {reminderLabel && (
                <Badge className="font-num">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {reminderLabel}
                </Badge>
              )}
            </div>

            <div className="pt-1">
              <CampDetailActions
                campId={camp.id}
                campName={camp.name}
                effectiveStatus={camp.effective_status}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Completion Summary with Before/After Comparison (for completed camps) */}
      {camp.effective_status === "completed" && completionReport && (
        <CampCompletionSummary
          campId={camp.id}
          campName={camp.name}
          completedDaysCount={progress.completedDaysCount}
          totalPracticeDays={progress.totalPracticeDays}
          completionPercent={progress.completionPercent}
          sessionCount={analytics.sessionCount}
          totalPracticeMinutes={analytics.totalPracticeMinutes}
          report={completionReport}
        />
      )}

      {/* Today's scheduled camp tasks (for active camps) */}
      {camp.effective_status === "active" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle overline>Today in this camp</CardTitle>
              <CardDescription className="mt-1">
                {progress.isPracticeDayToday
                  ? "Scheduled speaking exercises for today."
                  : "Today is a scheduled rest day — recharge or practice freely."}
              </CardDescription>
            </div>
            <Badge variant={progress.isPracticeDayToday ? "green" : "default"}>
              {progress.isPracticeDayToday ? "Practice day" : "Rest day"}
            </Badge>
          </CardHeader>
          {progress.isPracticeDayToday && (
            <CardContent className="divide-y divide-border">
              {camp.exercises.map((ex) => {
                if (ex.exercise_type === "shadowing") {
                  const isDone = completion.todayShadowingMinutes >= ex.settings.dailyMinutes;
                  return (
                    <div
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)]"
                          style={{
                            backgroundColor:
                              "color-mix(in srgb, var(--m-shadow) 16%, transparent)",
                            color: "var(--m-shadow)",
                          }}
                        >
                          <Headphones className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-[15px] font-semibold text-text">
                              Shadowing ·{" "}
                              <span className="font-num">{ex.settings.dailyMinutes} min</span>
                            </p>
                            {isDone && (
                              <Badge variant="green">
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                Done
                              </Badge>
                            )}
                          </div>
                          <p className="text-[13px] text-text-muted">
                            Levels: {ex.settings.levels.join(", ")} ·{" "}
                            {ex.settings.repetitionsPerClip}× per clip
                          </p>
                        </div>
                      </div>
                      <Button asChild size="sm" variant={isDone ? "secondary" : "primary"}>
                        <Link href={`/shadowing?camp=${camp.id}`}>
                          {isDone ? "Practice again" : "Start"}
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  );
                }

                const rtDone = completion.todayRepeatTalkSessions >= ex.settings.sessionsPerDay;
                return (
                  <div
                    key={ex.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)]"
                        style={{
                          backgroundColor: "color-mix(in srgb, var(--m-wpm) 16%, transparent)",
                          color: "var(--m-wpm)",
                        }}
                      >
                        <Repeat className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-[15px] font-semibold text-text">
                            Repeat Talk ·{" "}
                            <span className="font-num">{ex.settings.pattern.join(" / ")}</span>
                          </p>
                          {rtDone && (
                            <Badge variant="green">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Done ({completion.todayRepeatTalkSessions}/{ex.settings.sessionsPerDay})
                            </Badge>
                          )}
                        </div>
                        <p className="text-[13px] text-text-muted">
                          {ex.settings.sessionsPerDay} session
                          {ex.settings.sessionsPerDay === 1 ? "" : "s"} ·{" "}
                          {ex.settings.categoryIds.slice(0, 3).join(", ")}
                          {ex.settings.categoryIds.length > 3
                            ? ` +${ex.settings.categoryIds.length - 3}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <Button asChild size="sm" variant={rtDone ? "secondary" : "primary"}>
                      <Link href={`/repeat-talk?camp=${camp.id}`}>
                        {rtDone ? "Practice again" : "Start"}
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          )}
        </Card>
      )}

      {/* Day Grid */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle overline>Camp calendar</CardTitle>
            <CardDescription className="mt-1">
              <span className="font-num font-semibold text-text">{progress.completedDaysCount}</span>{" "}
              of{" "}
              <span className="font-num font-semibold text-text">
                {progress.totalPracticeDays}
              </span>{" "}
              practice days completed
              {progress.calendarDaysSpan !== progress.totalPracticeDays &&
                ` (${progress.calendarDaysSpan} calendar days including rest days)`}
              .
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <DayGrid cells={dayCells} />
        </CardContent>
      </Card>

      {/* Settings & Goals 2-column grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Exercise settings */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle overline>Exercises & settings</CardTitle>
              <CardDescription className="mt-1">
                Daily speaking configuration for this camp.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {camp.exercises.map((ex) => {
              if (ex.exercise_type === "shadowing") {
                const sourceLabel =
                  SHADOWING_SOURCE_OPTIONS.find((s) => s.value === ex.settings.source)?.label ??
                  ex.settings.source;
                return (
                  <div
                    key={ex.id}
                    className="space-y-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle/60 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-text">
                        <Headphones className="h-4 w-4 text-m-shadow" aria-hidden="true" />
                        Shadowing
                      </span>
                      <Badge className="font-num">{ex.settings.dailyMinutes} min / day</Badge>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                      <div>
                        <dt className="text-text-faint">Source</dt>
                        <dd className="font-medium text-text">{sourceLabel}</dd>
                      </div>
                      <div>
                        <dt className="text-text-faint">Repetitions / clip</dt>
                        <dd className="font-num font-medium text-text">
                          {ex.settings.repetitionsPerClip}×
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ex.settings.levels.map((lvl) => (
                        <LevelBadge key={lvl} level={lvl} />
                      ))}
                      {ex.settings.categories.map((cat) => (
                        <Badge key={cat}>{cat}</Badge>
                      ))}
                    </div>
                  </div>
                );
              }

              const topicModeLabel =
                REPEAT_TALK_TOPIC_MODE_OPTIONS.find((t) => t.value === ex.settings.topicMode)
                  ?.label ?? ex.settings.topicMode;
              const totalMin = ex.settings.pattern.reduce((s, n) => s + n, 0);

              return (
                <div
                  key={ex.id}
                  className="space-y-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle/60 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-text">
                      <Repeat className="h-4 w-4 text-m-wpm" aria-hidden="true" />
                      Repeat Talk
                    </span>
                    <Badge className="font-num">
                      {ex.settings.pattern.join(" / ")} ({totalMin}m)
                    </Badge>
                  </div>
                  <dl className="grid grid-cols-3 gap-3 text-[13px]">
                    <div>
                      <dt className="text-text-faint">Sessions/day</dt>
                      <dd className="font-num font-medium text-text">
                        {ex.settings.sessionsPerDay}×
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-faint">Prep timer</dt>
                      <dd className="font-num font-medium text-text">
                        {ex.settings.prepSeconds}s
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-faint">Topic mode</dt>
                      <dd className="font-medium text-text">{topicModeLabel}</dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-1.5">
                    {ex.settings.categoryIds.map((cat) => (
                      <Badge key={cat}>{cat}</Badge>
                    ))}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Tracked metrics & goals */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle overline>Tracked metrics & goals</CardTitle>
              <CardDescription className="mt-1">
                Goals update automatically as you complete sessions in this camp.
              </CardDescription>
            </div>
            <Badge className="font-num">
              <Target className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {camp.goals.length} tracked
            </Badge>
          </CardHeader>
          <CardContent>
            {camp.goals.length === 0 ? (
              <p className="text-[14px] text-text-muted">
                No metrics configured yet. Edit this camp to choose metrics and goals to track.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {camp.goals.map((goal) => {
                  const def = getMetricDefinition(goal.metric_key);
                  const cfg = getMetricChartConfig(goal.metric_key);
                  const obs = analytics.observationsByMetric[goal.metric_key] ?? [];
                  const series = buildMetricChartSeries(obs, cfg.aggregation, "all");
                  const latestPoint = series[series.length - 1] ?? null;
                  const deltaPct = computePeriodDelta(series);

                  return (
                    <GoalRow
                      key={goal.id}
                      label={def?.label ?? cfg.title}
                      unit={def?.unit ?? cfg.unit}
                      color={def?.cssVar ?? `var(${cfg.colorVar})`}
                      direction={goal.direction}
                      target={goal.target}
                      currentValue={latestPoint ? latestPoint.value : null}
                      achievedAt={goal.achieved_at}
                      deltaPct={deltaPct}
                    />
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Per-camp interactive MetricChart grid (strict max 3 per row) */}
      <CampChartsSection
        campId={camp.id}
        campName={camp.name}
        startDate={camp.start_date}
        endDate={camp.end_date}
        localToday={localToday}
        goals={camp.goals}
        exerciseTypes={camp.exercises.map((e) => e.exercise_type)}
        observationsByMetric={analytics.observationsByMetric}
        sessionCount={analytics.sessionCount}
      />
    </div>
  );
}
