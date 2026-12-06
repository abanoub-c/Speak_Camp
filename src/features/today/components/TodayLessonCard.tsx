"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ensureTodayLessonAction } from "@/features/lessons/actions";
import type { TodayLessonSummary } from "@/features/lessons/queries";
import type { LessonRecord } from "@/types/domain";

export interface TodayLessonCardProps {
  summary: TodayLessonSummary;
}

export function TodayLessonCard({ summary }: TodayLessonCardProps) {
  const [lesson, setLesson] = React.useState<LessonRecord | null>(summary.lesson);
  const [loading, setLoading] = React.useState(!summary.lesson && !summary.migrationMissing);
  const startedRef = React.useRef(false);

  React.useEffect(() => {
    if (startedRef.current || summary.lesson || summary.migrationMissing) return;
    startedRef.current = true;

    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await ensureTodayLessonAction();
        if (!cancelled && res.ok && res.data) {
          setLesson(res.data);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [summary.lesson, summary.migrationMissing]);

  if (summary.migrationMissing) {
    return null;
  }

  return (
    <section aria-label="Today's Daily Lesson">
      <Card className="border-primary/25 bg-surface">
        <CardContent className="p-5 sm:p-6">
          {loading ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Preparing today&apos;s lesson…
                </div>
                <Skeleton className="h-6 w-64" />
                <Skeleton className="h-4 w-48" />
              </div>
              <Skeleton className="h-10 w-36 rounded-xl" />
            </div>
          ) : lesson ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-primary">
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                    Today&apos;s Lesson
                  </span>
                  <Badge variant={lesson.source === "fix" ? "warning" : "green"}>
                    {lesson.source === "fix" ? "From your mistakes" : "New skill"}
                  </Badge>
                  <Badge variant="default" className="gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    ~6 min
                  </Badge>
                  {summary.dueReviewCount > 0 && (
                    <Badge variant="info">
                      +{Math.min(2, summary.dueReviewCount)} review
                      {summary.dueReviewCount > 1 ? "s" : ""} due
                    </Badge>
                  )}
                  {lesson.status === "completed" && (
                    <Badge variant="green" className="gap-1">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Done
                    </Badge>
                  )}
                </div>

                <h2 className="truncate font-display text-lg font-bold text-text sm:text-xl">
                  {lesson.title}
                </h2>
                {lesson.content.reasonSummary && (
                  <p className="truncate text-xs text-text-muted">
                    {lesson.content.reasonSummary}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button asChild variant="ghost" size="sm">
                  <Link href="/learn">
                    All lessons
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant={lesson.status === "completed" ? "secondary" : "primary"}
                  size="md"
                >
                  <Link href={`/learn/lesson/${lesson.id}`}>
                    {lesson.status === "completed" ? (
                      <>
                        <RotateCcw className="h-4 w-4" />
                        Review
                      </>
                    ) : lesson.status === "in_progress" ? (
                      <>
                        <Play className="h-4 w-4" />
                        Continue
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Start
                      </>
                    )}
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
                  Today&apos;s Lesson
                </p>
                <p className="text-sm text-text-muted">
                  Open Daily Lesson to practice one focused skill for ~6 minutes.
                </p>
              </div>
              <Button asChild variant="primary" size="md">
                <Link href="/learn">
                  Open Daily Lesson
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
