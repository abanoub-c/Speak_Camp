"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Headphones,
  Loader2,
  Mic,
  Repeat,
  ShieldCheck,
  Sparkles,
  Tent,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { TranscriptView } from "@/components/practice/TranscriptView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  applyLevelToProfileAction,
  createLevelTestAction,
} from "@/features/level-test/actions";
import { LEVEL_TEST_PARTS_META } from "@/features/level-test/content/forms";
import type { LevelTestReportData } from "@/features/level-test/queries";
import {
  resolveCefrPlacement,
  type LevelTestSkillKey,
  type SkillPillarScore,
} from "@/lib/metrics/cefr-scoring";
import { cn } from "@/lib/utils";
import { CEFR_LEVEL_META, type LevelTestPartKey } from "@/types/domain";
import { CefrSpectrumBar } from "./CefrSpectrumBar";
import { MetricBenchmarkTable } from "./MetricBenchmarkTable";
import { SkillRadarChart } from "./SkillRadarChart";
import { WorldEquivalentsGrid } from "./WorldEquivalentsGrid";

interface LevelTestReportClientProps {
  data: LevelTestReportData;
}

const SKILL_ORDER: LevelTestSkillKey[] = [
  "fluency",
  "pronunciation",
  "grammar",
  "vocabulary",
  "coherence",
  "listening",
];

const SKILL_ACCENT_VAR: Record<LevelTestSkillKey, string> = {
  fluency: "var(--m-wpm)",
  pronunciation: "var(--m-pron)",
  grammar: "var(--m-grammar)",
  vocabulary: "var(--m-lexical)",
  coherence: "var(--m-structure)",
  listening: "var(--info)",
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function LevelTestReportClient({ data }: LevelTestReportClientProps) {
  const router = useRouter();
  const { test, previousTest, items, profileCefrLevel, userFillerWords } = data;
  const [applying, setApplying] = React.useState(false);
  const [applied, setApplied] = React.useState(
    test.applied_to_profile || profileCefrLevel === test.cefr_level,
  );
  const [retaking, setRetaking] = React.useState(false);

  const overallScore = test.overall_score ?? 0;
  const placement = resolveCefrPlacement(overallScore);
  const cefrMeta = CEFR_LEVEL_META[placement.cefrLevel];

  const scoreDelta =
    previousTest?.overall_score != null
      ? Math.round((overallScore - previousTest.overall_score) * 10) / 10
      : null;

  const skillList: SkillPillarScore[] = React.useMemo(() => {
    if (!test.skill_scores) return [];
    return SKILL_ORDER.map((k) => test.skill_scores?.[k]).filter(
      (s): s is SkillPillarScore => Boolean(s),
    );
  }, [test.skill_scores]);

  // Distinct parts with recorded items for the Evidence Inspector
  const partGroups = React.useMemo(() => {
    const map = new Map<LevelTestPartKey, typeof items>();
    for (const item of items) {
      const existing = map.get(item.part_key) ?? [];
      existing.push(item);
      map.set(item.part_key, existing);
    }
    return Array.from(map.entries());
  }, [items]);

  async function handleApplyToProfile() {
    if (applying) return;
    setApplying(true);
    const res = await applyLevelToProfileAction(test.id);
    setApplying(false);
    if (!res.ok) {
      toast.error(res.error ?? "Could not update profile level.");
      return;
    }
    setApplied(true);
    toast.success(`Profile level updated to ${placement.cefrLevel}!`);
    router.refresh();
  }

  async function handleRetake() {
    if (retaking) return;
    setRetaking(true);
    const res = await createLevelTestAction(test.mode);
    if (!res.ok || !res.data?.testId) {
      toast.error(res.error ?? "Could not start retake.");
      setRetaking(false);
      return;
    }
    router.push(`/level-test/session/${res.data.testId}`);
  }

  const coach = test.coach_summary;

  return (
    <div className="space-y-6">
      {/* Top breadcrumb bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/level-test"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-text-muted hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All Level Tests
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">
            {test.mode === "full" ? "Full Verified Test" : "Quick Level Check"}
          </Badge>
          <span className="text-[13px] text-text-muted">
            {formatDate(test.completed_at ?? test.created_at)}
          </span>
          {test.points_awarded > 0 && (
            <Badge className="bg-primary-soft text-primary border-primary/30">
              +{test.points_awarded} pts earned
            </Badge>
          )}
        </div>
      </div>

      {/* 1. HERO RESULT CARD */}
      <Card variant="hero" className="p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex flex-wrap items-center gap-5">
            <div
              className={cn(
                "grid h-24 w-24 shrink-0 place-items-center rounded-[var(--radius-xl)] font-display text-[42px] font-bold tracking-tight",
                cefrMeta.badgeClass,
              )}
            >
              {placement.cefrLevel}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-primary">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  {test.mode === "full" ? "Verified Speaking Level" : "Quick Speaking Estimate"}
                </span>
                {scoreDelta !== null && scoreDelta !== 0 && (
                  <Badge
                    variant={scoreDelta > 0 ? "green" : "warning"}
                    className="text-[12px] font-semibold"
                  >
                    {scoreDelta > 0 ? `↑ +${scoreDelta}` : `↓ ${scoreDelta}`} pts since previous test
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-display text-[52px] sm:text-[60px] font-bold leading-none text-text tabular-nums">
                  {Math.round(placement.score)}
                </span>
                <span className="font-display text-[22px] font-semibold text-text-muted">
                  / 100
                </span>
                <span className="text-[20px] font-bold text-text">
                  {cefrMeta.label} ·{" "}
                  <span className="text-primary">{placement.subLevel}</span>
                </span>
              </div>

              <p className="max-w-xl text-[14px] text-text-muted">{cefrMeta.description}</p>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant={applied ? "secondary" : "primary"}
              disabled={applying || applied}
              onClick={() => void handleApplyToProfile()}
            >
              {applying ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              {applied
                ? `Profile set to ${placement.cefrLevel}`
                : `Apply ${placement.cefrLevel} to Profile`}
            </Button>

            <Button variant="outline" disabled={retaking} onClick={() => void handleRetake()}>
              {retaking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
              Retake Test
            </Button>
          </div>
        </div>

        <CefrSpectrumBar placement={placement} />

        {/* Weakest-Link Guardrail Callout */}
        {coach?.guardrailApplied && coach.bottleneckSkillKey && (
          <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-warning/40 bg-warning-soft/60 p-4 text-[13.5px]">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-semibold text-text">
                CEFR Balance Guardrail Applied (Weighted average: {Math.round(coach.rawWeightedScore)}/100)
              </div>
              <p className="text-text-muted">
                Like official CEFR exams, your overall level is anchored by your lowest core pillar
                so you know exactly what to raise next for the fastest level jump.
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* 2. WORLD STANDARDS COMPARISON */}
      {test.equivalents && (
        <WorldEquivalentsGrid equivalents={test.equivalents} overallScore={overallScore} />
      )}

      {/* 3. 6-SKILL PROFILE — RADAR + MAX 3 PER ROW PILLAR CARDS */}
      {skillList.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <SkillRadarChart
                skills={skillList}
                cefrLevel={placement.cefrLevel}
                nextCefrLevel={placement.nextCefrLevel}
              />
            </div>

            {/* Coach Summary right next to Radar on desktop */}
            <Card className="p-5 sm:p-6 space-y-5 lg:col-span-7 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h2 className="font-display text-[18px] font-bold text-text">
                    Your Roadmap to {placement.nextCefrLevel ?? "C2 Mastery"}
                  </h2>
                </div>

                {coach?.headline && (
                  <p className="text-[15px] font-medium leading-relaxed text-text">
                    {coach.headline}
                  </p>
                )}

                {coach?.strengths && coach.strengths.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-accent">
                      Key Strengths
                    </div>
                    <ul className="space-y-1.5 text-[13.5px] text-text-muted">
                      {coach.strengths.map((s, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {coach?.bottlenecks && coach.bottlenecks.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-warning">
                      Biggest Lever for Next Level
                    </div>
                    <ul className="space-y-1.5 text-[13.5px] text-text-muted">
                      {coach.bottlenecks.map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                            aria-hidden="true"
                          />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {coach?.nextLevelPlan && coach.nextLevelPlan.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-primary">
                      Action Plan
                    </div>
                    <ol className="space-y-1.5 text-[13.5px] text-text-muted">
                      {coach.nextLevelPlan.map((step, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft font-display text-[11px] font-bold text-primary">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              {/* Action CTAs linking straight into SpeakCamp practice loop */}
              <div className="flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
                <Button size="sm" asChild>
                  <Link href="/camps/new">
                    <Tent className="h-4 w-4" aria-hidden="true" />
                    Start a {placement.nextCefrLevel ?? "C2"} Camp
                  </Link>
                </Button>
                <Button size="sm" variant="secondary" asChild>
                  <Link href="/fix-mistakes">
                    <Wrench className="h-4 w-4" aria-hidden="true" />
                    Fix Detected Mistakes
                  </Link>
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link href="/shadowing">
                    <Headphones className="h-4 w-4" aria-hidden="true" />
                    Shadowing
                  </Link>
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link href="/repeat-talk">
                    <Repeat className="h-4 w-4" aria-hidden="true" />
                    Repeat Talk
                  </Link>
                </Button>
              </div>
            </Card>
          </div>

          {/* 6 Skill Pillar Cards — STRICTLY MAX 3 PER ROW (GEMINI.md §7) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {skillList.map((skill) => {
              const accentVar = SKILL_ACCENT_VAR[skill.key];
              const badgeCls = CEFR_LEVEL_META[skill.cefrLevel].badgeClass;

              return (
                <Card
                  key={skill.key}
                  className={cn(
                    "p-5 space-y-3",
                    skill.isBottleneck && "border-warning/50",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: accentVar }}
                        aria-hidden="true"
                      />
                      <h3 className="text-[15px] font-semibold text-text">{skill.label}</h3>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-display text-[12px] font-bold",
                        badgeCls,
                      )}
                    >
                      {skill.subLevel}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between">
                    <div className="font-display text-[34px] font-bold leading-none text-text tabular-nums">
                      {Math.round(skill.score)}
                      <span className="text-[14px] font-normal text-text-muted"> / 100</span>
                    </div>
                    <span className="text-[12px] text-text-faint">
                      Weight {Math.round(skill.weight * 100)}%
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-ring-track">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: `${Math.max(4, Math.min(100, skill.score))}%`,
                        backgroundColor: accentVar,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[12px] text-text-muted">
                    <span>
                      {skill.bandProgressPct}% through {skill.cefrLevel}
                    </span>
                    {skill.isBottleneck ? (
                      <span className="font-semibold text-warning">Key bottleneck</span>
                    ) : skill.nextCefrLevel ? (
                      <span>
                        {skill.pointsToNextLevel} pts to {skill.nextCefrLevel}
                      </span>
                    ) : (
                      <span className="font-semibold text-accent">C2 Mastery</span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. STANDARD METRIC BENCHMARKS TABLE */}
      {test.metric_benchmarks && test.metric_benchmarks.length > 0 && (
        <MetricBenchmarkTable
          rows={test.metric_benchmarks}
          cefrLevel={placement.cefrLevel}
          nextCefrLevel={placement.nextCefrLevel}
        />
      )}

      {/* 5. PER-PART EVIDENCE INSPECTOR (Audio + Annotated Transcripts) */}
      {partGroups.length > 0 && (
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="font-display text-[19px] font-bold text-text">
                Part-by-Part Recordings &amp; Transcripts
              </h2>
            </div>
            <p className="text-[13.5px] text-text-muted">
              Listen back to your answers and inspect highlighted fillers, long pauses, grammar
              corrections, and word accuracy from every stage.
            </p>
          </div>

          <Tabs defaultValue={partGroups[0]![0]}>
            <TabsList className="flex flex-wrap h-auto gap-1 bg-surface-2 p-1">
              {partGroups.map(([pk]) => (
                <TabsTrigger key={pk} value={pk} className="text-[13px]">
                  {LEVEL_TEST_PARTS_META[pk].shortTitle}
                </TabsTrigger>
              ))}
            </TabsList>

            {partGroups.map(([pk, partItems]) => (
              <TabsContent key={pk} value={pk} className="space-y-4 pt-3">
                {partItems.map((item) => {
                  const ai = item.analysis?.ai;
                  const pron = item.analysis?.pronunciation;
                  const alignment = item.analysis?.alignment;
                  const rubric = item.analysis?.taskRubric;

                  return (
                    <div
                      key={item.id}
                      className="rounded-[var(--radius-md)] border border-border bg-bg-subtle/70 p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] font-semibold text-text">
                              {item.prompt_payload.title}
                            </span>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 font-display text-[11px] font-bold",
                                CEFR_LEVEL_META[item.target_cefr].badgeClass,
                              )}
                            >
                              Target {item.target_cefr}
                            </span>
                          </div>
                          {item.prompt_payload.referenceText ? (
                            <p className="text-[13px] text-text-muted">
                              <strong className="text-text">Reference:</strong>{" "}
                              {item.prompt_payload.referenceText}
                            </p>
                          ) : (
                            <p className="text-[13px] text-text-muted">
                              {item.prompt_payload.promptText}
                            </p>
                          )}
                        </div>

                        {item.item_score !== null && (
                          <Badge className="font-display text-[13px] font-bold bg-primary-soft text-primary border-primary/30">
                            Score {Math.round(item.item_score)}/100
                          </Badge>
                        )}
                      </div>

                      {item.status === "skipped" ? (
                        <p className="text-[13px] italic text-text-faint">
                          This item was skipped during the test.
                        </p>
                      ) : (
                        <>
                          {item.signed_audio_url && (
                            <AudioPlayer
                              src={item.signed_audio_url}
                              durationHintSec={item.duration_seconds}
                              label={item.prompt_payload.title}
                            />
                          )}

                          {/* Quick metric pills for this item */}
                          <div className="flex flex-wrap gap-2 text-[12px]">
                            {alignment && (
                              <>
                                <Badge variant="default">
                                  Word accuracy: {Math.round(alignment.wordAccuracy)}%
                                </Badge>
                                <Badge variant="default">
                                  Completeness: {Math.round(alignment.completeness)}%
                                </Badge>
                              </>
                            )}
                            {pron && (
                              <Badge variant="default">
                                Pronunciation: {Math.round(pron.pronScore)}/100
                                {pron.estimate ? " (est.)" : " (Azure)"}
                              </Badge>
                            )}
                            {item.metrics?.wpm != null && (
                              <Badge variant="default">
                                Speed: {Math.round(item.metrics.wpm)} WPM
                              </Badge>
                            )}
                            {rubric?.contentRetentionScore != null && (
                              <Badge variant="default">
                                Key ideas captured: {Math.round(rubric.contentRetentionScore)}%
                              </Badge>
                            )}
                          </div>

                          {rubric?.comment && (
                            <p className="rounded-[var(--radius-sm)] bg-surface-2/60 px-3.5 py-2.5 text-[13px] text-text-muted">
                              <strong className="text-text">Examiner note:</strong> {rubric.comment}
                            </p>
                          )}

                          {item.transcript && (
                            <TranscriptView
                              transcript={item.transcript}
                              pauses={item.pauses}
                              words={item.words}
                              durationSec={item.duration_seconds}
                              userFillerWords={userFillerWords}
                              aiFillers={ai?.fillers}
                              grammarErrors={ai?.grammarErrors}
                              mispronouncedWords={pron?.mispronouncedWords}
                              repairs={ai?.repairs}
                            />
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </TabsContent>
            ))}
          </Tabs>
        </Card>
      )}
    </div>
  );
}
