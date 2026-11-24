import Link from "next/link";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Coins,
  History,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CampCompletionReport } from "@/features/camps/lib/completion-summary";

export interface CampCompletionSummaryProps {
  campId: string;
  campName: string;
  completedDaysCount: number;
  totalPracticeDays: number;
  completionPercent: number;
  sessionCount: number;
  totalPracticeMinutes: number;
  report: CampCompletionReport;
}

export function CampCompletionSummary({
  campId,
  campName,
  completedDaysCount,
  totalPracticeDays,
  completionPercent,
  sessionCount,
  totalPracticeMinutes,
  report,
}: CampCompletionSummaryProps) {
  return (
    <Card variant="hero" className="overflow-hidden border-accent/35 p-0">
      <div className="border-b border-border bg-accent-soft/40 px-5 py-4 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/20 text-accent">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[20px] font-bold text-text">
                  Camp Completed — Before &amp; After Summary
                </h2>
                <Badge variant="green" className="font-num">
                  <Coins className="h-3 w-3" aria-hidden="true" />
                  +200 pts bonus
                </Badge>
              </div>
              <p className="text-[13px] text-text-muted">
                Comparing your opening days vs. closing days across {campName}.
              </p>
            </div>
          </div>

          <Button asChild size="sm" variant="secondary">
            <Link href={`/history?camp=${campId}`}>
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Browse camp sessions
            </Link>
          </Button>
        </div>
      </div>

      <CardContent className="space-y-6 p-5 sm:p-7">
        {/* Completion KPI strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
              Completion
            </p>
            <p className="font-num mt-1 text-[26px] font-bold text-accent">{completionPercent}%</p>
            <p className="text-[12px] text-text-muted">
              <span className="font-num">{completedDaysCount}</span> /{" "}
              <span className="font-num">{totalPracticeDays}</span> days
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
              Practice time
            </p>
            <p className="font-num mt-1 text-[26px] font-bold text-text">
              {totalPracticeMinutes}
              <span className="ml-1 text-[13px] font-medium text-text-muted">min</span>
            </p>
            <p className="text-[12px] text-text-muted">
              <span className="font-num">{sessionCount}</span> session
              {sessionCount === 1 ? "" : "s"} logged
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
              Metrics improved
            </p>
            <p className="font-num mt-1 text-[26px] font-bold text-primary">
              {report.improvedCount}
              <span className="ml-1 text-[13px] font-medium text-text-muted">
                / {report.comparisons.length}
              </span>
            </p>
            <p className="text-[12px] text-text-muted">First 3 vs. last 3 days</p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
              Goals achieved
            </p>
            <p className="font-num mt-1 text-[26px] font-bold text-text">
              {report.goalsAchievedCount}
              <span className="ml-1 text-[13px] font-medium text-text-muted">
                / {report.goalsWithTargetCount}
              </span>
            </p>
            <p className="text-[12px] text-text-muted">
              {report.goalsWithTargetCount > 0 ? "Target goals hit" : "No numeric targets set"}
            </p>
          </div>
        </div>

        {/* Before vs. After metric comparison cards (strict max 3 per row) */}
        {report.comparisons.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle/60 p-5 text-center">
            <p className="text-[14px] font-medium text-text">No metric data recorded in this camp</p>
            <p className="mt-1 text-[13px] text-text-muted">
              Record evaluated sessions inside your next camp to unlock Before vs. After growth
              comparisons.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <CardHeader className="p-0">
              <div>
                <CardTitle overline>Before vs. After comparison</CardTitle>
                <CardDescription className="mt-1">
                  Average of your opening practiced days compared with your closing days.
                </CardDescription>
              </div>
            </CardHeader>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {report.comparisons.map((item) => {
                const isGood = item.improved === true;
                const isDecline = item.improved === false;

                return (
                  <div
                    key={item.metricKey}
                    className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-text">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        {item.label}
                      </span>

                      {item.goalAchieved && (
                        <Badge variant="green" className="shrink-0 text-[11px]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Goal hit
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-bg-subtle/80 px-3 py-2.5">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-text-faint">
                          First {item.beforeDaysCount}d
                        </p>
                        <p className="font-num text-[20px] font-bold text-text-muted">
                          {item.beforeAvg}
                          <span className="ml-1 text-[11px] font-normal">{item.unit}</span>
                        </p>
                      </div>

                      <ArrowRight className="h-4 w-4 shrink-0 text-text-faint" aria-hidden="true" />

                      <div className="text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-text-faint">
                          Last {item.afterDaysCount}d
                        </p>
                        <p className="font-num text-[22px] font-bold text-text">
                          {item.afterAvg}
                          <span className="ml-1 text-[11px] font-normal text-text-muted">
                            {item.unit}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      {item.singleDay ? (
                        <span className="text-text-faint">1 practiced day recorded</span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 font-num font-semibold ${
                            isGood
                              ? "text-accent"
                              : isDecline
                                ? "text-danger"
                                : "text-text-muted"
                          }`}
                        >
                          {item.delta > 0 ? (
                            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : item.delta < 0 ? (
                            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {item.delta > 0 ? "+" : ""}
                          {item.delta} {item.unit}
                          {item.deltaPercent !== null && (
                            <span className="text-[11px] opacity-85">
                              ({item.deltaPercent > 0 ? "+" : ""}
                              {item.deltaPercent}%)
                            </span>
                          )}
                        </span>
                      )}

                      {item.goalTarget !== null && item.goalDirection && (
                        <span className="inline-flex items-center gap-1 font-num text-[11px] text-text-faint">
                          <Award className="h-3 w-3" aria-hidden="true" />
                          Goal {item.goalDirection === "gte" ? "≥" : "≤"} {item.goalTarget}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
