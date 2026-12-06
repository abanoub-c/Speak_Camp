"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Layers,
  Lightbulb,
  Loader2,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ensureTodayLessonAction,
  pinPatternAsNextAction,
  rebuildPatternsAction,
  skipTodayLessonAction,
} from "@/features/lessons/actions";
import { REQUIRED_GOOD_USE_DAYS } from "@/features/lessons/lib/graduation";
import { getImpactLabel } from "@/features/lessons/lib/impact";
import { SRS_INTERVAL_DAYS } from "@/features/lessons/lib/srs";
import type { LearnHubData, LearnedReviewItem } from "@/features/lessons/queries";
import type { LessonRecord } from "@/types/domain";

export interface LearnHubClientProps {
  initialData: LearnHubData;
}

export function LearnHubClient({ initialData }: LearnHubClientProps) {
  const router = useRouter();
  const [todayLesson, setTodayLesson] = React.useState<LessonRecord | null>(
    initialData.todayLesson,
  );
  const [loadingLesson, setLoadingLesson] = React.useState(
    !initialData.todayLesson && !initialData.migrationMissing,
  );
  const [swapping, setSwapping] = React.useState(false);
  const [rebuilding, setRebuilding] = React.useState(false);
  const [pinningId, setPinningId] = React.useState<string | null>(null);
  const [expandedLearnedId, setExpandedLearnedId] = React.useState<string | null>(null);

  const initStartedRef = React.useRef(false);

  React.useEffect(() => {
    if (initStartedRef.current || initialData.migrationMissing) return;
    initStartedRef.current = true;

    async function bootstrap() {
      // One-time pattern cleanup if legacy per-word pronunciation rows exist
      if (initialData.needsPatternRebuild) {
        setRebuilding(true);
        try {
          const rebuilt = await rebuildPatternsAction();
          if (rebuilt.ok && rebuilt.data && rebuilt.data.archivedLegacy > 0) {
            toast.success(
              `Cleaned up ${rebuilt.data.archivedLegacy} old word cards into focused sound patterns.`,
            );
          }
        } finally {
          setRebuilding(false);
        }
      }

      if (!initialData.todayLesson) {
        setLoadingLesson(true);
        try {
          const res = await ensureTodayLessonAction();
          if (res.ok && res.data) {
            setTodayLesson(res.data);
          } else if (res.error) {
            toast.error(res.error);
          }
        } finally {
          setLoadingLesson(false);
        }
      }
    }

    void bootstrap();
  }, [initialData.migrationMissing, initialData.needsPatternRebuild, initialData.todayLesson]);

  async function handleSwapLesson() {
    setSwapping(true);
    try {
      const res = await skipTodayLessonAction();
      if (res.ok && res.data) {
        setTodayLesson(res.data);
        toast.success("Picked a fresh lesson for today.");
        router.refresh();
      } else {
        toast.error(res.error ?? "Could not swap today's lesson.");
      }
    } finally {
      setSwapping(false);
    }
  }

  async function handlePinPattern(mistakeId: string, title: string) {
    setPinningId(mistakeId);
    try {
      const res = await pinPatternAsNextAction(mistakeId);
      if (res.ok) {
        toast.success(`"${title}" is pinned as your next lesson.`);
        router.refresh();
      } else {
        toast.error(res.error ?? "Could not pin pattern.");
      }
    } finally {
      setPinningId(null);
    }
  }

  if (initialData.migrationMissing) {
    return (
      <Card className="border-warning/40 bg-surface">
        <CardContent className="flex flex-col items-start gap-3 p-6">
          <div className="flex items-center gap-2 text-warning">
            <AlertTriangle className="h-5 w-5" />
            <h2 className="font-display text-lg font-semibold">Database update needed</h2>
          </div>
          <p className="text-sm text-text-muted">
            Run <code className="rounded bg-surface-2 px-1.5 py-0.5 text-text">supabase/migrations/0013_daily_lessons.sql</code>{" "}
            in your Supabase SQL Editor to enable Daily Lessons, spaced reviews, and free-speech focus tracking.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            One focused skill every day
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-text">
            Daily Lesson
          </h1>
          <p className="text-sm text-text-muted">
            Picked from your real speaking patterns and growth signals — then reinforced until it sticks in free speech.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {rebuilding && (
            <Badge variant="info" className="gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Cleaning up patterns…
            </Badge>
          )}
          <Button asChild variant="secondary" size="sm">
            <Link href="/learn/patterns">
              <Layers className="h-4 w-4" />
              All patterns ({initialData.qualifiedPatternCount})
            </Link>
          </Button>
        </div>
      </header>

      {/* HERO: TODAY'S LESSON */}
      <Card variant="hero" className="border-primary/30">
        <CardContent className="p-6 sm:p-7">
          {loadingLesson ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Preparing today&apos;s personalized 6-minute lesson…
              </div>
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-12 w-44 rounded-xl" />
            </div>
          ) : todayLesson ? (
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={todayLesson.source === "fix" ? "warning" : "green"}>
                    {todayLesson.source === "fix" ? "From your mistakes" : "New skill"}
                  </Badge>
                  <Badge variant="default" className="gap-1">
                    <Clock className="h-3 w-3" />
                    ~6 min
                  </Badge>
                  {todayLesson.carried_from_date && todayLesson.status !== "completed" && (
                    <Badge variant="info">Carried from yesterday</Badge>
                  )}
                  {todayLesson.status === "completed" && (
                    <Badge variant="green" className="gap-1">
                      <CheckCircle2 className="h-3 w-3" />
                      Completed today
                    </Badge>
                  )}
                </div>

                <h2 className="font-display text-2xl font-bold text-text sm:text-3xl">
                  {todayLesson.title}
                </h2>

                {todayLesson.content.reasonSummary && (
                  <p className="text-sm text-text-muted">{todayLesson.content.reasonSummary}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Lightbulb className="h-3.5 w-3.5 text-primary" />
                    Notice → Try → Learn → Practice → 60s Free Talk
                  </span>
                  {initialData.dueReviews.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-info/15 px-2.5 py-0.5 font-medium text-info">
                      +{Math.min(2, initialData.dueReviews.length)} quick review
                      {initialData.dueReviews.length > 1 ? "s" : ""} mixed in
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 sm:flex-col sm:items-end">
                <Button asChild variant="primary" size="xl" className="w-full sm:w-auto">
                  <Link href={`/learn/lesson/${todayLesson.id}`}>
                    {todayLesson.status === "completed" ? (
                      <>
                        <RotateCcw className="h-4 w-4" />
                        Review lesson
                      </>
                    ) : todayLesson.status === "in_progress" ? (
                      <>
                        <Play className="h-4 w-4" />
                        Continue lesson
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Start today&apos;s lesson
                      </>
                    )}
                  </Link>
                </Button>

                {todayLesson.status !== "completed" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={swapping}
                    onClick={() => void handleSwapLesson()}
                  >
                    {swapping ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Swap topic
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-text-muted">Could not load today&apos;s lesson yet.</p>
              <Button
                variant="primary"
                onClick={async () => {
                  setLoadingLesson(true);
                  const res = await ensureTodayLessonAction();
                  if (res.ok && res.data) setTodayLesson(res.data);
                  setLoadingLesson(false);
                }}
              >
                Generate today&apos;s lesson
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ACTIVE REVIEW QUEUE */}
      {initialData.learningReviews.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div>
              <CardTitle className="font-display text-lg">
                In progress &amp; spaced review ({initialData.learningReviews.length})
              </CardTitle>
              <p className="mt-0.5 text-xs text-text-muted">
                Due checks automatically mix into Step 4 of your daily lesson. Use cleanly in free speech on {REQUIRED_GOOD_USE_DAYS} different days to graduate to Learned.
              </p>
            </div>
            {initialData.dueReviews.length > 0 && (
              <Badge variant="info">{initialData.dueReviews.length} due today</Badge>
            )}
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {initialData.learningReviews.slice(0, 6).map((rev) => {
              const isDue = rev.due_date <= initialData.localToday;
              const intervalDays = SRS_INTERVAL_DAYS[Math.min(rev.step, SRS_INTERVAL_DAYS.length - 1)] ?? 1;
              return (
                <div
                  key={rev.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-text">{rev.title}</p>
                      {rev.status === "relapsed" && (
                        <Badge variant="warning">Came back</Badge>
                      )}
                    </div>
                    <p className="text-xs text-text-muted">
                      Free speech: {rev.good_use_dates.length}/{REQUIRED_GOOD_USE_DAYS} days ·{" "}
                      {isDue ? "Due today" : `Next check ${rev.due_date} (${intervalDays}d)`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1" aria-label={`${rev.good_use_dates.length} of ${REQUIRED_GOOD_USE_DAYS} clean days`}>
                    {[0, 1, 2].map((dot) => (
                      <span
                        key={dot}
                        className={
                          dot < rev.good_use_dates.length
                            ? "h-2.5 w-2.5 rounded-full bg-accent"
                            : "h-2.5 w-2.5 rounded-full bg-ring-track"
                        }
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* MY LEARNED LIST */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Award className="h-5 w-5 text-accent" />
              My Learned list ({initialData.learnedReviews.length})
            </CardTitle>
            <Badge variant="green">+30 pts each</Badge>
          </div>
          <p className="text-xs text-text-muted">
            Skills you have proven in real, unscripted speaking across 3 different days.
          </p>
        </CardHeader>
        <CardContent>
          {initialData.learnedReviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface-2/60 p-6 text-center">
              <Sparkles className="mx-auto h-7 w-7 text-accent/70" />
              <p className="mt-2 text-sm font-medium text-text">Your Learned list starts here</p>
              <p className="mt-1 text-xs text-text-muted">
                Complete today&apos;s lesson, then use the skill cleanly in Repeat Talk or Free Talk on 3 different days.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {initialData.learnedReviews.map((item) => (
                <LearnedItemRow
                  key={item.id}
                  item={item}
                  expanded={expandedLearnedId === item.id}
                  onToggle={() =>
                    setExpandedLearnedId((cur) => (cur === item.id ? null : item.id))
                  }
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* COMING UP NEXT */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="font-display text-lg">Coming up next</CardTitle>
            <p className="mt-0.5 text-xs text-text-muted">
              Your highest-impact recurring patterns waiting in the queue (one-time slips are filtered out automatically).
            </p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/learn/patterns">
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {initialData.upcomingPatterns.length === 0 ? (
            <p className="text-sm text-text-muted">
              No recurring mistake patterns queued right now — SpeakCamp will keep feeding you high-value growth phrases as you practice.
            </p>
          ) : (
            <div className="space-y-2.5">
              {initialData.upcomingPatterns.map((entry, idx) => (
                <div
                  key={entry.pattern.mistake.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-xs font-bold text-text-muted">
                        #{idx + 1}
                      </span>
                      <p className="text-sm font-semibold text-text">
                        {entry.pattern.mistake.title}
                      </p>
                      <Badge
                        variant={
                          entry.pattern.impact === 3
                            ? "danger"
                            : entry.pattern.impact === 2
                              ? "warning"
                              : "default"
                        }
                      >
                        {getImpactLabel(entry.pattern.impact)}
                      </Badge>
                      {entry.pattern.mistake.pinned_next && (
                        <Badge variant="info">Pinned next</Badge>
                      )}
                    </div>
                    <p className="text-xs text-text-muted">
                      Seen {entry.pattern.occurrences}× across {entry.pattern.distinctSessions}{" "}
                      session{entry.pattern.distinctSessions === 1 ? "" : "s"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {!entry.pattern.mistake.pinned_next && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={pinningId === entry.pattern.mistake.id}
                        onClick={() =>
                          void handlePinPattern(
                            entry.pattern.mistake.id,
                            entry.pattern.mistake.title,
                          )
                        }
                      >
                        <Pin className="h-3.5 w-3.5" />
                        Make next
                      </Button>
                    )}
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`/learn/patterns/${entry.pattern.mistake.id}`}>
                        Extra practice
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LearnedItemRow({
  item,
  expanded,
  onToggle,
}: {
  item: LearnedReviewItem;
  expanded: boolean;
  onToggle: () => void;
}) {
  const hasAudio = Boolean(item.beforeAudioUrl || item.afterAudioUrl);

  return (
    <div className="rounded-xl border border-accent/25 bg-surface-2 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
          <div>
            <p className="text-sm font-semibold text-text">{item.title}</p>
            <p className="text-xs text-text-muted">
              Proven across {item.good_use_dates.length} days
              {item.learned_at ? ` · Learned ${item.learned_at.slice(0, 10)}` : ""}
            </p>
          </div>
        </div>
        {hasAudio && (
          <Button type="button" variant="ghost" size="sm" onClick={onToggle}>
            <Volume2 className="h-3.5 w-3.5" />
            {expanded ? "Hide audio" : "Before & after"}
          </Button>
        )}
      </div>

      {expanded && hasAudio && (
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
          {item.beforeAudioUrl && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-warning">Before (original clip)</p>
              <AudioPlayer src={item.beforeAudioUrl} label="Before audio" />
            </div>
          )}
          {item.afterAudioUrl && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-accent">After (clean free speech)</p>
              <AudioPlayer src={item.afterAudioUrl} label="After audio" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
