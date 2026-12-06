"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  Lightbulb,
  Loader2,
  Mic,
  Repeat,
  RotateCcw,
  Sparkles,
  Target,
  Volume2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { Recorder } from "@/components/practice/Recorder";
import { WordPronunciationCoach } from "@/components/practice/WordPronunciationCoach";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AiProviderSelector } from "@/features/evaluation/components/AiProviderSelector";
import { completeLessonAction } from "@/features/lessons/actions";
import type { InterleavedReviewItem, LessonRunnerBundle } from "@/features/lessons/queries";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";
import type { CapturedRecording } from "@/stores/recorder-store";
import type {
  AiProviderMode,
  DrillItem,
  LessonAttemptRecord,
  LessonAttemptStep,
} from "@/types/domain";
import { LessonStepper } from "./LessonStepper";

interface PracticeDeckEntry {
  key: string;
  isReview: boolean;
  reviewId?: string;
  reviewTitle?: string;
  item: DrillItem;
}

function buildInterleavedPracticeDeck(
  practice: readonly DrillItem[],
  reviews: readonly InterleavedReviewItem[],
): PracticeDeckEntry[] {
  const base: PracticeDeckEntry[] = practice.map((item, idx) => ({
    key: item.id || `p-${idx + 1}`,
    isReview: false,
    item,
  }));

  if (reviews.length === 0) return base;

  const deck: PracticeDeckEntry[] = [...base];
  // Insert up to 2 due review checks at natural interleaved positions (after item 2 and item 4)
  const insertIndices = [2, 5];
  reviews.slice(0, 2).forEach((rev, i) => {
    const entry: PracticeDeckEntry = {
      key: `review-${rev.reviewId}`,
      isReview: true,
      reviewId: rev.reviewId,
      reviewTitle: rev.title,
      item: rev.item,
    };
    const pos = Math.min(deck.length, insertIndices[i] ?? deck.length);
    deck.splice(pos, 0, entry);
  });

  return deck;
}

function extractHighlightWords(examples: ReadonlyArray<{ highlight: string }>): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const ex of examples) {
    const tokens = ex.highlight
      .replace(/[^a-zA-Z'\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    for (const w of tokens) {
      const lower = w.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        words.push(w);
      }
      if (words.length >= 6) return words;
    }
  }
  return words;
}

export interface LessonRunnerProps {
  bundle: LessonRunnerBundle;
}

export function LessonRunner({ bundle }: LessonRunnerProps) {
  const { lesson, noticeAudioUrl, dueReviewItems, configuredProviders } = bundle;
  const content = lesson.content;
  const triggerReward = useCelebrationStore((s) => s.triggerReward);

  const startedAtRef = React.useRef<number>(Date.now());
  const [stepIndex, setStepIndex] = React.useState<number>(lesson.status === "completed" ? 5 : 0);
  const [completedSteps, setCompletedSteps] = React.useState<Set<number>>(() => {
    const initial = new Set<number>();
    if (lesson.status === "completed") {
      [0, 1, 2, 3, 4].forEach((n) => initial.add(n));
    }
    return initial;
  });

  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(
    configuredProviders.defaultMode,
  );
  const [attempts, setAttempts] = React.useState<LessonAttemptRecord[]>(bundle.attempts);
  const [evaluating, setEvaluating] = React.useState(false);

  // Step 2 (Try) state
  const [showTryHint, setShowTryHint] = React.useState(false);
  const [tryRevealed, setTryRevealed] = React.useState(() =>
    bundle.attempts.some((a) => a.step === "try"),
  );

  // Step 3 (Learn) pronunciation word coach state
  const [coachWord, setCoachWord] = React.useState<string | null>(null);
  const coachWords = React.useMemo(
    () => (lesson.kind === "pronunciation" ? extractHighlightWords(content.learn.examples) : []),
    [lesson.kind, content.learn.examples],
  );

  // Step 4 (Practice + interleaved reviews) state
  const deck = React.useMemo(
    () => buildInterleavedPracticeDeck(content.practice, dueReviewItems),
    [content.practice, dueReviewItems],
  );
  const [deckIndex, setDeckIndex] = React.useState(0);
  const [showItemHint, setShowItemHint] = React.useState(false);

  // Step 5 (Use it) state
  const [showModelIdea, setShowModelIdea] = React.useState(false);

  // Completion state
  const [finishing, setFinishing] = React.useState(false);
  const [completionInfo, setCompletionInfo] = React.useState<{
    score: number;
    nextReviewDate: string;
    pointsAwarded: number;
  } | null>(() =>
    lesson.status === "completed"
      ? {
          score: lesson.score ?? 85,
          nextReviewDate: "tomorrow",
          pointsAwarded: 10,
        }
      : null,
  );

  const markStepDone = (idx: number) => {
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  };

  const getLatestAttemptFor = (step: LessonAttemptStep, itemId: string) =>
    attempts.find((a) => a.step === step && a.item_id === itemId) ?? null;

  async function submitSpokenAttempt(
    recording: CapturedRecording,
    params: {
      step: LessonAttemptStep;
      itemId: string;
      itemPrompt: string;
      instruction: string;
      targetAnswer: string;
      reviewId?: string;
    },
  ) {
    setEvaluating(true);
    try {
      const formData = new FormData();
      const file = new File([recording.blob], `attempt.webm`, {
        type: recording.mimeType || "audio/webm",
      });
      formData.append("audio", file);
      formData.append(
        "metadata",
        JSON.stringify({
          step: params.step,
          itemId: params.itemId,
          itemPrompt: params.itemPrompt,
          instruction: params.instruction,
          targetAnswer: params.targetAnswer,
          reviewId: params.reviewId ?? null,
          durationSeconds: Math.max(0.5, recording.durationSeconds),
          pauses: recording.pauses,
          aiProvider: providerMode,
        }),
      );

      const res = await fetch(`/api/lessons/${lesson.id}/attempt`, {
        method: "POST",
        body: formData,
      });

      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        attempt?: LessonAttemptRecord;
        reviewSchedule?: { nextDueDate: string; intervalDays: number } | null;
      };

      if (!res.ok || !body.attempt) {
        toast.error(body.error ?? "Could not evaluate your recording.");
        return;
      }

      setAttempts((prev) => [body.attempt!, ...prev]);

      if (params.step === "try") {
        setTryRevealed(true);
        markStepDone(1);
      } else if (params.step === "use") {
        markStepDone(4);
      }

      if (body.reviewSchedule) {
        toast.success(
          body.attempt.passed
            ? `Review passed — next check in ${body.reviewSchedule.intervalDays}d`
            : "Review scheduled again soon for reinforcement",
        );
      } else if (body.attempt.passed) {
        toast.success(`Nice work! Score ${body.attempt.score ?? 85}/100`);
      } else {
        toast.info("Good try — check the feedback and try once more if you like.");
      }
    } catch {
      toast.error("Network error while evaluating your recording.");
    } finally {
      setEvaluating(false);
    }
  }

  async function handleFinishLesson() {
    setFinishing(true);
    try {
      const elapsedSec = Math.max(60, Math.round((Date.now() - startedAtRef.current) / 1000));
      const res = await completeLessonAction({
        lessonId: lesson.id,
        durationSeconds: elapsedSec,
      });

      if (!res.ok || !res.data) {
        toast.error(res.error ?? "Could not complete lesson.");
        return;
      }

      markStepDone(4);
      if (res.data.gamification) {
        triggerReward(res.data.gamification);
      }
      setCompletionInfo({
        score: res.data.score,
        nextReviewDate: res.data.nextReviewDate,
        pointsAwarded: res.data.gamification?.totalPointsAwarded ?? 10,
      });
      setStepIndex(5);
      toast.success("Daily Lesson complete! +10 pts");
    } finally {
      setFinishing(false);
    }
  }

  const latestTryAttempt = getLatestAttemptFor("try", "try-1");
  const currentDeckEntry = deck[deckIndex];
  const latestPracticeAttempt = currentDeckEntry
    ? getLatestAttemptFor(currentDeckEntry.isReview ? "review" : "practice", currentDeckEntry.item.id)
    : null;
  const latestUseAttempt = getLatestAttemptFor("use", "use-1");

  const practicedDeckCount = deck.filter((entry) =>
    attempts.some(
      (a) => a.step === (entry.isReview ? "review" : "practice") && a.item_id === entry.item.id,
    ),
  ).length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-16">
      {/* Focus Header */}
      <header className="flex flex-col gap-4 border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link href="/learn">
              <ArrowLeft className="h-4 w-4" />
              Back to Daily Lesson
            </Link>
          </Button>
          <div className="flex items-center gap-2">
            <Badge variant={lesson.source === "fix" ? "warning" : "green"}>
              {lesson.source === "fix" ? "From your mistakes" : "New skill"}
            </Badge>
            {(configuredProviders.gemini || configuredProviders.groq) && (
              <AiProviderSelector
                value={providerMode}
                onChange={setProviderMode}
                configured={configuredProviders}
              />
            )}
          </div>
        </div>

        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text sm:text-3xl">
            {lesson.title}
          </h1>
          {content.reasonSummary && (
            <p className="text-sm text-text-muted">{content.reasonSummary}</p>
          )}
        </div>

        {stepIndex < 5 && (
          <LessonStepper
            currentStep={stepIndex}
            completedSteps={completedSteps}
            onSelectStep={(idx) => setStepIndex(idx)}
          />
        )}
      </header>

      {/* STEP 1: NOTICE */}
      {stepIndex === 0 && (
        <Card className="border-border bg-surface">
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <Lightbulb className="h-4 w-4" />
              Step 1 of 5 · Notice the gap
            </div>
            <CardTitle className="font-display text-xl">
              {lesson.source === "fix"
                ? "Here is a real sentence from your speaking"
                : "Here is a sentence we can upgrade today"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-warning/30 bg-warning/10 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-warning">
                {lesson.source === "fix" ? "What you said" : "Before upgrade"}
              </p>
              <p className="mt-2 text-lg font-medium leading-relaxed text-text">
                “{content.notice.yourSentence}”
              </p>
              {content.notice.contextNote && (
                <p className="mt-2 text-sm text-text-muted">{content.notice.contextNote}</p>
              )}
            </div>

            {noticeAudioUrl && (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
                  Listen to your clip
                </p>
                <AudioPlayer src={noticeAudioUrl} label="Your recorded sentence" />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-sm text-text-muted">
                Take a moment to spot what you would change, then try saying it aloud.
              </p>
              <Button
                variant="primary"
                size="lg"
                onClick={() => {
                  markStepDone(0);
                  setStepIndex(1);
                }}
              >
                Try fixing it yourself
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 2: TRY IT YOURSELF */}
      {stepIndex === 1 && (
        <Card className="border-border bg-surface">
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <Mic className="h-4 w-4" />
              Step 2 of 5 · Try first
            </div>
            <CardTitle className="font-display text-xl">{content.tryIt.instruction}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-border bg-surface-2 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
                Sentence to fix / upgrade
              </p>
              <p className="mt-1.5 text-lg font-medium text-text">“{content.notice.yourSentence}”</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowTryHint((v) => !v)}
                >
                  {showTryHint ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {showTryHint ? "Hide hint" : "Need a hint?"}
                </Button>
                {!tryRevealed && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setTryRevealed(true);
                      markStepDone(1);
                    }}
                  >
                    Reveal model answer
                  </Button>
                )}
              </div>

              {showTryHint && (
                <p className="mt-2 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
                  Hint: {content.tryIt.hint}
                </p>
              )}
            </div>

            <Recorder
              compact
              targetSeconds={20}
              exerciseType="lesson"
              topic={lesson.title}
              disabled={evaluating}
              onRecordingComplete={(rec) =>
                void submitSpokenAttempt(rec, {
                  step: "try",
                  itemId: "try-1",
                  itemPrompt: content.notice.yourSentence,
                  instruction: content.tryIt.instruction,
                  targetAnswer: content.notice.correction,
                })
              }
            />

            {evaluating && (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 p-4 text-sm text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Listening and checking your fix…
              </div>
            )}

            {latestTryAttempt && (
              <AttemptFeedbackCard attempt={latestTryAttempt} />
            )}

            {tryRevealed && (
              <div className="rounded-xl border border-accent/30 bg-accent-soft p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Clean spoken model
                </p>
                <p className="mt-1 text-base font-medium text-text">“{content.notice.correction}”</p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button variant="ghost" onClick={() => setStepIndex(0)}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                variant="primary"
                size="lg"
                onClick={() => {
                  markStepDone(1);
                  setStepIndex(2);
                }}
              >
                See the rule
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 3: LEARN */}
      {stepIndex === 2 && (
        <Card className="border-border bg-surface">
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
              <BookOpen className="h-4 w-4" />
              Step 3 of 5 · Learn one crisp takeaway
            </div>
            <CardTitle className="font-display text-xl">{lesson.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-accent/30 bg-accent-soft p-5">
              <p className="text-base leading-relaxed text-text">{content.learn.rule}</p>
              {content.learn.chunk && (
                <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  {content.learn.chunk}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                3 natural spoken examples
              </h2>
              {content.learn.examples.map((ex, idx) => (
                <div
                  key={`${ex.sentence}-${idx}`}
                  className="rounded-xl border border-border bg-surface-2 p-4"
                >
                  <p className="text-base font-medium text-text">“{ex.sentence}”</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-text-muted">
                    {ex.highlight && (
                      <span className="rounded-md bg-primary-soft px-2 py-0.5 font-semibold text-primary">
                        {ex.highlight}
                      </span>
                    )}
                    <span>{ex.note}</span>
                  </div>
                </div>
              ))}
            </div>

            {lesson.kind === "pronunciation" && coachWords.length > 0 && (
              <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  <Volume2 className="h-4 w-4 text-info" />
                  Tap a word to hear native pronunciation & mouth position
                </div>
                <div className="flex flex-wrap gap-2">
                  {coachWords.map((w) => (
                    <Button
                      key={w}
                      type="button"
                      variant={coachWord === w ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => setCoachWord((cur) => (cur === w ? null : w))}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {w}
                    </Button>
                  ))}
                </div>
                {coachWord && (
                  <WordPronunciationCoach
                    word={coachWord}
                    onClose={() => setCoachWord(null)}
                  />
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button variant="ghost" onClick={() => setStepIndex(1)}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                variant="primary"
                size="lg"
                onClick={() => {
                  markStepDone(2);
                  setStepIndex(3);
                }}
              >
                Start practice ({deck.length} items)
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 4: PRACTICE (+ INTERLEAVED REVIEWS) */}
      {stepIndex === 3 && currentDeckEntry && (
        <Card className="border-border bg-surface">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                <Repeat className="h-4 w-4" />
                Step 4 of 5 · Spoken practice ({deckIndex + 1} / {deck.length})
              </div>
              <Badge variant={currentDeckEntry.isReview ? "info" : "default"}>
                {currentDeckEntry.isReview
                  ? `Quick review · ${currentDeckEntry.reviewTitle}`
                  : currentDeckEntry.item.kind === "transform"
                    ? "Fix / upgrade"
                    : "Say aloud"}
              </Badge>
            </div>
            <CardTitle className="font-display text-xl">
              {currentDeckEntry.item.instruction}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Progress pills */}
            <div className="flex items-center gap-1.5" aria-label="Practice item progress">
              {deck.map((entry, idx) => {
                const done = attempts.some(
                  (a) =>
                    a.step === (entry.isReview ? "review" : "practice") &&
                    a.item_id === entry.item.id,
                );
                return (
                  <button
                    key={entry.key}
                    type="button"
                    aria-label={`Item ${idx + 1}`}
                    onClick={() => {
                      setDeckIndex(idx);
                      setShowItemHint(false);
                    }}
                    className={cn(
                      "h-2 flex-1 rounded-full transition-colors",
                      idx === deckIndex
                        ? "bg-primary"
                        : done
                          ? "bg-accent"
                          : entry.isReview
                            ? "bg-info/40"
                            : "bg-ring-track",
                    )}
                  />
                );
              })}
            </div>

            <div className="rounded-xl border border-border bg-surface-2 p-5">
              <p className="text-lg font-medium leading-relaxed text-text">
                “{currentDeckEntry.item.prompt}”
              </p>
              {currentDeckEntry.item.hint && (
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowItemHint((v) => !v)}
                  >
                    {showItemHint ? "Hide hint" : "Show hint"}
                  </Button>
                  {showItemHint && (
                    <p className="mt-2 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm text-info">
                      {currentDeckEntry.item.hint}
                    </p>
                  )}
                </div>
              )}
            </div>

            <Recorder
              key={currentDeckEntry.key}
              compact
              targetSeconds={currentDeckEntry.item.targetSeconds ?? 18}
              exerciseType="lesson"
              topic={currentDeckEntry.reviewTitle ?? lesson.title}
              disabled={evaluating}
              onRecordingComplete={(rec) =>
                void submitSpokenAttempt(rec, {
                  step: currentDeckEntry.isReview ? "review" : "practice",
                  itemId: currentDeckEntry.item.id,
                  itemPrompt: currentDeckEntry.item.prompt,
                  instruction: currentDeckEntry.item.instruction,
                  targetAnswer: currentDeckEntry.item.targetAnswer,
                  reviewId: currentDeckEntry.reviewId,
                })
              }
            />

            {evaluating && (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 p-4 text-sm text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Evaluating your spoken sentence…
              </div>
            )}

            {latestPracticeAttempt && <AttemptFeedbackCard attempt={latestPracticeAttempt} />}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button
                variant="ghost"
                onClick={() => {
                  if (deckIndex > 0) {
                    setDeckIndex((i) => i - 1);
                    setShowItemHint(false);
                  } else {
                    setStepIndex(2);
                  }
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                {deckIndex > 0 ? "Previous item" : "Back to Learn"}
              </Button>

              <div className="flex items-center gap-2">
                <span className="text-xs text-text-muted">
                  {practicedDeckCount}/{deck.length} spoken
                </span>
                {deckIndex < deck.length - 1 ? (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setDeckIndex((i) => i + 1);
                      setShowItemHint(false);
                    }}
                  >
                    Next item
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => {
                      markStepDone(3);
                      setStepIndex(4);
                    }}
                  >
                    Final step: Use it (60s)
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 5: USE IT IN FREE SPEECH */}
      {stepIndex === 4 && (
        <Card className="border-border bg-surface">
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
              <Target className="h-4 w-4" />
              Step 5 of 5 · Use it in free speech (~{content.useIt.targetSeconds}s)
            </div>
            <CardTitle className="font-display text-xl">Put it into real speaking</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-primary/30 bg-primary-soft p-5">
              <p className="text-base font-medium leading-relaxed text-text">
                {content.useIt.prompt}
              </p>
              {content.useIt.modelIdea && (
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowModelIdea((v) => !v)}
                  >
                    {showModelIdea ? "Hide idea starter" : "Need an idea starter?"}
                  </Button>
                  {showModelIdea && (
                    <p className="mt-1.5 text-sm text-text-muted">{content.useIt.modelIdea}</p>
                  )}
                </div>
              )}
            </div>

            <Recorder
              targetSeconds={content.useIt.targetSeconds}
              exerciseType="lesson"
              topic={lesson.title}
              disabled={evaluating}
              onRecordingComplete={(rec) =>
                void submitSpokenAttempt(rec, {
                  step: "use",
                  itemId: "use-1",
                  itemPrompt: content.useIt.prompt,
                  instruction: `Speak freely for ~${content.useIt.targetSeconds}s using today's target naturally.`,
                  targetAnswer: content.useIt.modelIdea,
                })
              }
            />

            {evaluating && (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 p-4 text-sm text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Analyzing your 60-second response…
              </div>
            )}

            {latestUseAttempt && <AttemptFeedbackCard attempt={latestUseAttempt} />}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button variant="ghost" onClick={() => setStepIndex(3)}>
                <ArrowLeft className="h-4 w-4" />
                Back to Practice
              </Button>
              <Button
                variant="primary"
                size="lg"
                disabled={finishing || evaluating}
                onClick={() => void handleFinishLesson()}
              >
                {finishing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Completing…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Finish lesson (+10 pts)
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* DONE SCREEN */}
      {stepIndex === 5 && completionInfo && (
        <Card className="border-accent/40 bg-surface">
          <CardContent className="space-y-6 p-6 text-center sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-bold text-text">Daily Lesson Complete!</h2>
              <p className="text-sm text-text-muted">{lesson.title}</p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-surface-2 p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-text-muted">Score</p>
                <p className="mt-1 font-display text-3xl font-bold tabular-nums text-text">
                  {completionInfo.score}%
                </p>
              </div>
              <div className="rounded-xl border border-primary/30 bg-primary-soft p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-primary">Reward</p>
                <p className="mt-1 flex items-center justify-center gap-1.5 font-display text-3xl font-bold tabular-nums text-primary">
                  <Coins className="h-5 w-5" />+{completionInfo.pointsAwarded}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface-2 p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
                  Next review
                </p>
                <p className="mt-1 font-display text-lg font-bold text-text">
                  {completionInfo.nextReviewDate}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-accent/30 bg-accent-soft p-4 text-left">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
                <Target className="h-4 w-4" />
                Today&apos;s focus is now active
              </div>
              <p className="mt-1 text-sm font-medium text-text">{content.focus.label}</p>
              <p className="mt-1 text-xs text-text-muted">
                SpeakCamp will quietly check this inside your Repeat Talk and Free Talk sessions.
                Use it cleanly on 3 different days and it moves to your Learned list (+30 pts).
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button asChild variant="primary" size="lg">
                <Link href="/repeat-talk">
                  <Repeat className="h-4 w-4" />
                  Practice in Repeat Talk
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg">
                <Link href="/learn">Back to Daily Lesson</Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setStepIndex(0)}
              >
                <RotateCcw className="h-4 w-4" />
                Review steps
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function AttemptFeedbackCard({ attempt }: { attempt: LessonAttemptRecord }) {
  return (
    <div
      className={cn(
        "space-y-3 rounded-xl border p-4",
        attempt.passed ? "border-accent/40 bg-accent-soft" : "border-warning/40 bg-warning/10",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {attempt.passed ? (
            <CheckCircle2 className="h-4 w-4 text-accent" />
          ) : (
            <XCircle className="h-4 w-4 text-warning" />
          )}
          <span className={attempt.passed ? "text-accent" : "text-warning"}>
            {attempt.passed ? "Passed" : "Almost there — try again or continue"}
          </span>
        </div>
        {attempt.score !== null && (
          <Badge variant={attempt.passed ? "green" : "warning"}>{attempt.score}/100</Badge>
        )}
      </div>

      {attempt.transcript && (
        <p className="text-sm text-text">
          <span className="font-medium text-text-muted">You said: </span>“{attempt.transcript}”
        </p>
      )}

      {attempt.feedback && <p className="text-sm text-text-muted">{attempt.feedback}</p>}

      {attempt.improved_sentence && (
        <p className="text-sm text-text">
          <span className="font-medium text-accent">Natural model: </span>
          {attempt.improved_sentence}
        </p>
      )}

      {attempt.signed_audio_url && (
        <AudioPlayer src={attempt.signed_audio_url} label="Your spoken attempt" />
      )}
    </div>
  );
}
