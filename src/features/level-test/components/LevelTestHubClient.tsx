"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  GraduationCap,
  History,
  Loader2,
  Mic,
  Play,
  Sparkles,
  Trash2,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  abandonLevelTestAction,
  createLevelTestAction,
} from "@/features/level-test/actions";
import { LEVEL_TEST_PARTS_META } from "@/features/level-test/content/forms";
import type { LevelTestHubData } from "@/features/level-test/queries";
import { resolveCefrPlacement } from "@/lib/metrics/cefr-scoring";
import { cn } from "@/lib/utils";
import { CEFR_LEVEL_META, type LevelTestMode, type LevelTestPartKey } from "@/types/domain";
import { CefrSpectrumBar } from "./CefrSpectrumBar";

interface LevelTestHubClientProps {
  data: LevelTestHubData;
}

const ALL_PART_KEYS: LevelTestPartKey[] = [
  "read_aloud",
  "listen_repeat",
  "quick_fire",
  "long_turn",
  "listen_summarize",
];

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function LevelTestHubClient({ data }: LevelTestHubClientProps) {
  const router = useRouter();
  const [startingMode, setStartingMode] = React.useState<LevelTestMode | null>(null);
  const [abandoning, setAbandoning] = React.useState(false);

  const { latestCompleted, previousCompleted, inProgressTest, history } = data;

  const latestPlacement =
    latestCompleted && latestCompleted.overall_score !== null
      ? resolveCefrPlacement(latestCompleted.overall_score)
      : null;

  const latestDelta =
    latestCompleted?.overall_score != null && previousCompleted?.overall_score != null
      ? Math.round((latestCompleted.overall_score - previousCompleted.overall_score) * 10) / 10
      : null;

  async function handleStart(mode: LevelTestMode) {
    if (startingMode) return;
    setStartingMode(mode);
    const res = await createLevelTestAction(mode);
    if (!res.ok || !res.data?.testId) {
      toast.error(res.error ?? "Could not start Level Test.");
      setStartingMode(null);
      return;
    }
    router.push(`/level-test/session/${res.data.testId}`);
  }

  async function handleAbandon() {
    if (!inProgressTest || abandoning) return;
    setAbandoning(true);
    const res = await abandonLevelTestAction(inProgressTest.test.id);
    if (!res.ok) {
      toast.error(res.error ?? "Could not discard unfinished test.");
      setAbandoning(false);
      return;
    }
    toast.success("Discarded unfinished test.");
    setAbandoning(false);
    router.refresh();
  }

  const trendData = React.useMemo(() => {
    return [...history]
      .reverse()
      .filter((t) => t.overall_score !== null)
      .map((t, i) => ({
        index: i + 1,
        date: formatShortDate(t.completed_at ?? t.created_at),
        score: Math.round(t.overall_score ?? 0),
        cefr: t.cefr_sub_level ?? t.cefr_level ?? "",
        mode: t.mode === "full" ? "Full" : "Quick",
      }));
  }, [history]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-primary">
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            CEFR Speaking Verification
          </div>
          <h1 className="font-display text-[30px] font-bold leading-9 text-text">
            English Level Test
          </h1>
          <p className="text-[14.5px] text-text-muted">
            Benchmark your spoken English against international CEFR, IELTS, TOEFL, and GSE
            standards with real measured metrics.
          </p>
        </div>

        <Button
          size="lg"
          disabled={startingMode !== null}
          onClick={() => void handleStart("full")}
        >
          {startingMode === "full" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
          {latestCompleted ? "Retake Full Test" : "Take Full Level Test"}
        </Button>
      </div>

      {/* Resumable In-Progress Banner */}
      {inProgressTest && (
        <Card className="border-warning/40 bg-warning-soft/50 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Badge variant="warning">
                  In Progress
                </Badge>
                <span className="text-[14px] font-semibold text-text">
                  You have an unfinished{" "}
                  {inProgressTest.test.mode === "full" ? "Full Level Test" : "Quick Check"} (
                  {inProgressTest.completedItems} of {inProgressTest.totalItems} items saved)
                </span>
              </div>
              <p className="text-[13px] text-text-muted">
                Pick up right where you left off — your recorded answers are already saved.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={abandoning}
                onClick={() => void handleAbandon()}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Discard
              </Button>
              <Button size="sm" asChild>
                <Link href={`/level-test/session/${inProgressTest.test.id}`}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Resume Test
                </Link>
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Hero Card — Latest Verified Level OR First-Time Invitation */}
      {latestCompleted && latestPlacement ? (
        <Card variant="hero" className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div
                className={cn(
                  "grid h-20 w-20 place-items-center rounded-[var(--radius-lg)] font-display text-[34px] font-bold",
                  CEFR_LEVEL_META[latestPlacement.cefrLevel].badgeClass,
                )}
              >
                {latestPlacement.cefrLevel}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                    {latestCompleted.mode === "full" ? "Latest Verified Level" : "Latest Quick Check"}
                  </span>
                  <span className="text-[12px] text-text-faint">·</span>
                  <span className="text-[12px] text-text-muted">
                    {formatShortDate(latestCompleted.completed_at ?? latestCompleted.created_at)}
                  </span>
                  {latestDelta !== null && latestDelta !== 0 && (
                    <Badge
                      variant={latestDelta > 0 ? "green" : "warning"}
                      className="text-[11.5px] font-semibold"
                    >
                      {latestDelta > 0 ? `↑ +${latestDelta}` : `↓ ${latestDelta}`} pts vs previous
                    </Badge>
                  )}
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-[44px] font-bold leading-none text-text tabular-nums">
                    {Math.round(latestPlacement.score)}
                    <span className="text-[20px] font-medium text-text-muted"> / 100</span>
                  </span>
                  <span className="text-[17px] font-semibold text-text">
                    {CEFR_LEVEL_META[latestPlacement.cefrLevel].label} ({latestPlacement.subLevel})
                  </span>
                </div>
              </div>
            </div>

            <Button variant="secondary" asChild>
              <Link href={`/level-test/${latestCompleted.id}`}>
                View Full Report
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <CefrSpectrumBar placement={latestPlacement} />

          {latestCompleted.equivalents && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4 text-[13px] text-text-muted">
              <span className="font-semibold text-text">World Equivalents:</span>
              <span>
                IELTS Speaking{" "}
                <strong className="font-display text-text">
                  ~{latestCompleted.equivalents.ielts.toFixed(1)}
                </strong>
              </span>
              <span>
                TOEFL iBT{" "}
                <strong className="font-display text-text">
                  ~{latestCompleted.equivalents.toefl}/30
                </strong>
              </span>
              <span>
                Pearson GSE{" "}
                <strong className="font-display text-text">
                  ~{latestCompleted.equivalents.gse}/90
                </strong>
              </span>
              <span>
                Cambridge{" "}
                <strong className="font-display text-text">
                  ~{latestCompleted.equivalents.cambridge}
                </strong>
              </span>
            </div>
          )}
        </Card>
      ) : (
        <Card variant="hero" className="p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-[12px] font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Stop guessing your CEFR level
              </div>
              <h2 className="font-display text-[26px] sm:text-[30px] font-bold leading-tight text-text">
                Discover your exact English speaking level — down to the point
              </h2>
              <p className="text-[15px] leading-relaxed text-text-muted">
                Take a 5-part speaking assessment modeled after IELTS, TOEFL, and Versant. Get a
                verified CEFR band (<strong className="text-text">A1–C2</strong>), a real{" "}
                <strong className="text-text">0–100 score</strong> showing how close you are to the
                next level, and a side-by-side breakdown of your WPM, pauses, grammar,
                pronunciation, vocabulary, and listening comprehension.
              </p>
            </div>
            <div className="rounded-[var(--radius-lg)] border border-border bg-surface-2/80 p-4 text-center min-w-[160px]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                Current Profile
              </div>
              <div className="mt-1 font-display text-[32px] font-bold text-text">
                {data.profileCefrLevel}
              </div>
              <div className="text-[12px] text-text-muted">Self-selected</div>
            </div>
          </div>
        </Card>
      )}

      {/* Test Mode Selection + 5-Part Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Choose Mode (5/12) */}
        <div className="space-y-4 lg:col-span-5">
          <h2 className="font-display text-[19px] font-bold text-text">Choose Your Test Mode</h2>

          <Card className="border-primary/40 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h3 className="font-display text-[17px] font-bold text-text">
                    Full Verified Level Test
                  </h3>
                </div>
                <p className="text-[13.5px] text-text-muted">
                  All 5 complementary spoken tasks for maximum CEFR accuracy, full 6-skill profile,
                  verified badge, and +50 points.
                </p>
              </div>
              <Badge className="shrink-0 bg-primary-soft text-primary border-primary/30">
                Recommended
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-text-muted">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" /> ~7–8 minutes
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> 5 parts · 10
                spoken items
              </span>
            </div>
            <Button
              className="w-full"
              size="lg"
              disabled={startingMode !== null}
              onClick={() => void handleStart("full")}
            >
              {startingMode === "full" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
              Start Full Verified Test
            </Button>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-accent" aria-hidden="true" />
                <h3 className="font-display text-[17px] font-bold text-text">Quick Level Check</h3>
              </div>
              <p className="text-[13.5px] text-text-muted">
                A faster 3-part check (Read Aloud + Listen &amp; Repeat + 90s Long Turn) ideal for
                mid-camp progress checks.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-text-muted">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" /> ~3–4 minutes
              </span>
              <span>3 core parts · +20 points</span>
            </div>
            <Button
              variant="secondary"
              className="w-full"
              size="md"
              disabled={startingMode !== null}
              onClick={() => void handleStart("quick")}
            >
              {startingMode === "quick" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="h-4 w-4" aria-hidden="true" />
              )}
              Start Quick Check
            </Button>
          </Card>
        </div>

        {/* Right: What's Inside the 5-Part Battery (7/12) */}
        <Card className="p-5 sm:p-6 space-y-4 lg:col-span-7">
          <div className="space-y-1">
            <h2 className="font-display text-[19px] font-bold text-text">
              How Your Speaking Level Is Tested
            </h2>
            <p className="text-[13.5px] text-text-muted">
              Each task isolates a distinct speaking dimension so your score reflects true real-world
              proficiency — rotating automatically across 4 unseen test forms.
            </p>
          </div>

          <div className="space-y-2.5">
            {ALL_PART_KEYS.map((pk, idx) => {
              const meta = LEVEL_TEST_PARTS_META[pk];
              return (
                <div
                  key={pk}
                  className="flex items-start gap-3.5 rounded-[var(--radius-md)] border border-border bg-surface-2/50 p-3.5"
                >
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-soft font-display text-[13px] font-bold text-primary">
                    {idx + 1}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14.5px] font-semibold text-text">
                        {meta.shortTitle}
                      </span>
                      <span className="font-mono text-[11.5px] text-text-faint">
                        {meta.estimatedLabel}
                      </span>
                    </div>
                    <p className="text-[13px] text-text-muted">{meta.subtitle}</p>
                    <p className="text-[12px] font-medium text-accent">
                      Measures: {meta.skillTested}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Level Progression Over Time + Past Tests */}
      {history.length > 0 && (
        <div className="space-y-6">
          {trendData.length >= 2 && (
            <Card className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-accent" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-[18px] font-bold text-text">
                    Level Score Progression
                  </h2>
                  <p className="text-[13px] text-text-muted">
                    Track your SpeakCamp Speaking Index (0–100) across CEFR milestones over time.
                  </p>
                </div>
              </div>

              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="levelTrendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: "var(--text-faint)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 20, 40, 60, 80, 93, 100]}
                      tick={{ fill: "var(--text-faint)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={40}
                      stroke="var(--cefr-b1)"
                      strokeDasharray="3 3"
                      strokeOpacity={0.5}
                      label={{ value: "B1", fill: "var(--cefr-b1)", fontSize: 10, position: "right" }}
                    />
                    <ReferenceLine
                      y={60}
                      stroke="var(--cefr-b2)"
                      strokeDasharray="3 3"
                      strokeOpacity={0.5}
                      label={{ value: "B2", fill: "var(--cefr-b2)", fontSize: 10, position: "right" }}
                    />
                    <ReferenceLine
                      y={80}
                      stroke="var(--cefr-c1)"
                      strokeDasharray="3 3"
                      strokeOpacity={0.6}
                      label={{ value: "C1", fill: "var(--cefr-c1)", fontSize: 10, position: "right" }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: "12px",
                        color: "var(--text)",
                        fontSize: "12.5px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      name="Speaking Index"
                      stroke="var(--primary)"
                      strokeWidth={2.5}
                      fill="url(#levelTrendFill)"
                      dot={{ r: 4, fill: "var(--primary)", strokeWidth: 0 }}
                      activeDot={{ r: 6 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-text-muted" aria-hidden="true" />
              <h2 className="font-display text-[18px] font-bold text-text">Past Level Tests</h2>
            </div>

            <div className="divide-y divide-border">
              {history.map((item, idx) => {
                const prev = history[idx + 1];
                const delta =
                  item.overall_score != null && prev?.overall_score != null
                    ? Math.round((item.overall_score - prev.overall_score) * 10) / 10
                    : null;
                const level = item.cefr_level ?? "B1";

                return (
                  <Link
                    key={item.id}
                    href={`/level-test/${item.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5 transition-colors hover:bg-surface-2/40 -mx-2 px-2 rounded-[var(--radius-sm)]"
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className={cn(
                          "grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-sm)] font-display text-[15px] font-bold",
                          CEFR_LEVEL_META[level].badgeClass,
                        )}
                      >
                        {item.cefr_sub_level ?? level}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-[16px] font-bold text-text tabular-nums">
                            {Math.round(item.overall_score ?? 0)} / 100
                          </span>
                          <Badge variant="default" className="text-[11px]">
                            {item.mode === "full" ? "Full Verified" : "Quick Check"}
                          </Badge>
                          {delta !== null && delta !== 0 && (
                            <span
                              className={cn(
                                "text-[12px] font-semibold",
                                delta > 0 ? "text-accent" : "text-warning",
                              )}
                            >
                              {delta > 0 ? `↑ +${delta}` : `↓ ${delta}`}
                            </span>
                          )}
                        </div>
                        <div className="text-[12.5px] text-text-muted">
                          {formatShortDate(item.completed_at ?? item.created_at)}
                          {item.band_progress_pct != null && item.cefr_level
                            ? ` · ${item.band_progress_pct}% through ${item.cefr_level}`
                            : ""}
                          {item.equivalents ? ` · IELTS ~${item.equivalents.ielts.toFixed(1)}` : ""}
                        </div>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-primary">
                      View report
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
