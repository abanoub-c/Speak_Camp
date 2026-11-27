"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Eye,
  EyeOff,
  ExternalLink,
  History,
  Lightbulb,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { Recorder } from "@/components/practice/Recorder";
import { WordPronunciationCoach } from "@/components/practice/WordPronunciationCoach";
import { extractTargetWordFromMistake } from "@/lib/ai/pronunciation-guide";
import { Badge, LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { AiProviderSelector } from "@/features/evaluation/components/AiProviderSelector";
import {
  deleteMistakeAction,
  generateMistakeDrillPackAction,
} from "@/features/mistakes/actions";
import { MISTAKE_TYPE_META } from "@/features/mistakes/constants";
import {
  getMasteryProgress,
  REQUIRED_CLEAN_SESSIONS,
  REQUIRED_CONSECUTIVE_DRILL_PASSES,
} from "@/features/mistakes/lib/mastery";
import type { MistakeDetailBundle } from "@/features/mistakes/queries";
import { deletePendingRecording } from "@/lib/audio/idb-queue";
import { getAudioFileExtension } from "@/lib/audio/recorder";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";
import { useRecorderStore, type CapturedRecording } from "@/stores/recorder-store";
import type {
  AiProviderMode,
  DrillAttemptRecord,
  DrillItem,
  DrillItemKind,
  GamificationRewardSummary,
  MistakeDrillPack,
  MistakeExampleItem,
  MistakeStatus,
} from "@/types/domain";

const DRILL_KIND_META: Record<
  DrillItemKind,
  { label: string; badgeVariant: "info" | "ember" | "green"; helper: string }
> = {
  say_sentence: {
    label: "Say aloud",
    badgeVariant: "info",
    helper: "Read the target sentence naturally to lock in the right rhythm and form.",
  },
  transform: {
    label: "Transform & speak",
    badgeVariant: "ember",
    helper: "Fix or upgrade the sentence in your head and speak the corrected version aloud.",
  },
  mini_talk: {
    label: "Mini-talk",
    badgeVariant: "green",
    helper: "Speak spontaneously for 20–30 seconds while deliberately applying this rule.",
  },
};

const STATUS_BADGE: Record<
  MistakeStatus,
  { label: string; variant: "warning" | "ember" | "green" }
> = {
  open: { label: "Open", variant: "warning" },
  practicing: { label: "Practicing", variant: "ember" },
  mastered: { label: "Mastered", variant: "green" },
};

interface ItemEvaluationFeedback {
  attempt: DrillAttemptRecord;
  improvedSentence: string;
}

export interface MistakeDrillClientProps {
  bundle: MistakeDetailBundle;
}

export function MistakeDrillClient({ bundle }: MistakeDrillClientProps) {
  const router = useRouter();
  const triggerReward = useCelebrationStore((s) => s.triggerReward);
  const resetRecorder = useRecorderStore((s) => s.reset);

  const { mistake: initialMistake, occurrences, aiProviders, userCefrLevel, nextMistake } = bundle;
  const typeMeta = MISTAKE_TYPE_META[initialMistake.type];

  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(aiProviders.defaultMode);
  const [itemCount, setItemCount] = React.useState<number>(6);
  const [explanation, setExplanation] = React.useState<string>(initialMistake.explanation);
  const [examples, setExamples] = React.useState<MistakeExampleItem[]>(initialMistake.examples);
  const [drillPack, setDrillPack] = React.useState<MistakeDrillPack | null>(
    initialMistake.drill_pack,
  );
  const [generatingPack, setGeneratingPack] = React.useState<boolean>(false);
  const [packError, setPackError] = React.useState<string | null>(null);

  // Live mastery state updated immediately after each spoken drill attempt
  const [status, setStatus] = React.useState<MistakeStatus>(initialMistake.status);
  const [consecutivePasses, setConsecutivePasses] = React.useState<number>(
    initialMistake.consecutive_drill_passes,
  );
  const [cleanSessions, setCleanSessions] = React.useState<number>(
    initialMistake.clean_sessions_since_practice,
  );
  const [masteredAt, setMasteredAt] = React.useState<string | null>(initialMistake.mastered_at);

  // Interactive drill session state
  const [activeIndex, setActiveIndex] = React.useState<number>(0);
  const [showHint, setShowHint] = React.useState<boolean>(false);
  const [capturedRecording, setCapturedRecording] = React.useState<CapturedRecording | null>(null);
  const [submittingAttempt, setSubmittingAttempt] = React.useState<boolean>(false);
  const [resultsByItemId, setResultsByItemId] = React.useState<
    Record<string, ItemEvaluationFeedback>
  >({});
  const [attempts, setAttempts] = React.useState<DrillAttemptRecord[]>(bundle.attempts);
  const [showHistory, setShowHistory] = React.useState<boolean>(bundle.attempts.length > 0);

  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState<boolean>(false);
  const [deleting, setDeleting] = React.useState<boolean>(false);

  const hasAutoGeneratedRef = React.useRef<boolean>(false);

  const items: DrillItem[] = drillPack?.items ?? [];
  const activeItem: DrillItem | null = items[activeIndex] ?? null;
  const activeFeedback = activeItem ? resultsByItemId[activeItem.id] ?? null : null;

  const mastery = getMasteryProgress({
    status,
    consecutive_drill_passes: consecutivePasses,
    clean_sessions_since_practice: cleanSessions,
    mastered_at: masteredAt,
  });

  const completedInSessionCount = items.filter((item) => Boolean(resultsByItemId[item.id])).length;
  const passedInSessionCount = items.filter((item) => resultsByItemId[item.id]?.attempt.passed).length;
  const allItemsAttempted = items.length > 0 && completedInSessionCount >= items.length;

  const handleGeneratePack = React.useCallback(
    async (forceRefresh: boolean, countOverride?: number) => {
      setGeneratingPack(true);
      setPackError(null);
      const res = await generateMistakeDrillPackAction({
        mistakeId: initialMistake.id,
        forceRefresh,
        itemCount: countOverride ?? itemCount,
        provider: providerMode,
      });
      setGeneratingPack(false);

      if (!res.success || !res.data) {
        const msg = res.error ?? "Could not generate coaching & drill items.";
        setPackError(msg);
        if (forceRefresh) {
          toast.error(msg);
        }
        return;
      }

      setExplanation(res.data.explanation);
      setExamples(res.data.examples);
      setDrillPack(res.data.drillPack);
      if (forceRefresh) {
        setActiveIndex(0);
        setResultsByItemId({});
        setCapturedRecording(null);
        setShowHint(false);
        resetRecorder();
        toast.success(`Generated ${res.data.drillPack.items.length} fresh spoken drills!`);
      }
    },
    [initialMistake.id, itemCount, providerMode, resetRecorder],
  );

  // Auto-generate coaching & 5–10 drill items on first visit if not cached yet.
  React.useEffect(() => {
    if (hasAutoGeneratedRef.current) return;
    const needsPack = !drillPack || drillPack.items.length < 5 || !explanation || examples.length < 3;
    if (needsPack && (aiProviders.gemini || aiProviders.groq)) {
      hasAutoGeneratedRef.current = true;
      void handleGeneratePack(false);
    }
  }, [aiProviders.gemini, aiProviders.groq, drillPack, examples.length, explanation, handleGeneratePack]);

  // Reset recorder whenever the user switches drill items or leaves the page.
  React.useEffect(() => {
    return () => {
      resetRecorder();
    };
  }, [resetRecorder]);

  function selectDrillItem(idx: number) {
    if (idx < 0 || idx >= items.length) return;
    setActiveIndex(idx);
    setShowHint(false);
    setCapturedRecording(null);
    resetRecorder();
  }

  async function handleSubmitSpokenAttempt() {
    if (!activeItem || !capturedRecording) return;
    setSubmittingAttempt(true);

    try {
      const ext = getAudioFileExtension(capturedRecording.mimeType);
      const formData = new FormData();
      formData.append(
        "audio",
        new File([capturedRecording.blob], `drill.${ext}`, {
          type: capturedRecording.mimeType,
        }),
      );
      formData.append(
        "metadata",
        JSON.stringify({
          itemKind: activeItem.kind,
          itemPrompt: activeItem.prompt,
          instruction: activeItem.instruction,
          targetAnswer: activeItem.targetAnswer,
          durationSeconds: Math.max(
            0.5,
            capturedRecording.trimmedDurationSeconds || capturedRecording.durationSeconds,
          ),
          pauses: capturedRecording.pauses,
          provider: providerMode,
        }),
      );

      const response = await fetch(`/api/mistakes/${initialMistake.id}/evaluate-drill`, {
        method: "POST",
        body: formData,
      });

      const json = (await response.json()) as {
        error?: string;
        attempt?: DrillAttemptRecord;
        improvedSentence?: string;
        mastery?: {
          status: MistakeStatus;
          consecutiveDrillPasses: number;
          cleanSessionsSincePractice: number;
          masteredAt: string | null;
          newlyMastered: boolean;
        };
        gamification?: GamificationRewardSummary | null;
      };

      if (!response.ok || !json.attempt || !json.mastery) {
        toast.error(json.error ?? "Could not evaluate your spoken drill.");
        return;
      }

      if (capturedRecording.pendingLocalId) {
        await deletePendingRecording(capturedRecording.pendingLocalId).catch(() => undefined);
      }

      const prevStatus = status;
      setResultsByItemId((prev) => ({
        ...prev,
        [activeItem.id]: {
          attempt: json.attempt!,
          improvedSentence: json.improvedSentence ?? activeItem.targetAnswer,
        },
      }));
      setAttempts((prev) => [json.attempt!, ...prev]);
      setStatus(json.mastery.status);
      setConsecutivePasses(json.mastery.consecutiveDrillPasses);
      setCleanSessions(json.mastery.cleanSessionsSincePractice);
      setMasteredAt(json.mastery.masteredAt);
      setCapturedRecording(null);
      resetRecorder();

      if (json.mastery.newlyMastered) {
        toast.success(`Mastered "${initialMistake.title}"! +30 points earned!`);
        if (json.gamification) {
          triggerReward(json.gamification);
        }
      } else if (json.attempt.passed) {
        if (prevStatus === "open" && json.mastery.status === "practicing") {
          toast.success("Passed! Status moved to Practicing.");
        } else {
          toast.success(`Passed (${json.attempt.score ?? 100}/100)!`);
        }
      } else {
        toast.info("Almost there — check the feedback and try once more.");
      }

      router.refresh();
    } catch {
      toast.error("Network error while evaluating your drill attempt.");
    } finally {
      setSubmittingAttempt(false);
    }
  }

  async function handleDeleteMistake() {
    setDeleting(true);
    const res = await deleteMistakeAction(initialMistake.id);
    setDeleting(false);
    if (!res.success) {
      toast.error(res.error ?? "Could not delete mistake target.");
      return;
    }
    toast.success("Removed from Fix Your Mistakes.");
    router.push("/fix-mistakes");
  }

  const statusMeta = STATUS_BADGE[status];
  const pronunciationCoachWord = React.useMemo(() => {
    if (initialMistake.type !== "pronunciation") return null;
    return extractTargetWordFromMistake({
      key: initialMistake.key,
      title: initialMistake.title,
      occurrences,
    });
  }, [initialMistake.key, initialMistake.title, initialMistake.type, occurrences]);

  return (
    <div className="space-y-6">
      {/* Top breadcrumb & controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/fix-mistakes"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Fix Mistakes
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <AiProviderSelector
            value={providerMode}
            onChange={setProviderMode}
            configured={aiProviders}
            compact
            disabled={generatingPack || submittingAttempt}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={generatingPack}
            onClick={() => void handleGeneratePack(true)}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Fresh drills
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDeleteDialogOpen(true)}
            aria-label="Delete mistake target"
            className="text-text-muted hover:text-danger"
            iconLeft={<Trash2 className="h-3.5 w-3.5" />}
          >
            Remove
          </Button>
        </div>
      </div>

      {/* Hero header & dual Mastery Tracker (PRD §3.9) */}
      <Card
        className={cn(
          "space-y-5 p-5 sm:p-6",
          status === "mastered" && "border-accent/40",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: `color-mix(in srgb, ${typeMeta.token} 15%, transparent)`,
                  color: typeMeta.token,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: typeMeta.token }}
                  aria-hidden="true"
                />
                {typeMeta.label}
              </span>

              <Badge variant={statusMeta.variant}>
                {status === "mastered" && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                {statusMeta.label}
              </Badge>

              <LevelBadge level={userCefrLevel} />

              <span className="font-num text-[12px] text-text-muted">
                Seen {initialMistake.occurrences}× ·{" "}
                {formatDistanceToNow(new Date(initialMistake.last_seen_at), { addSuffix: true })}
              </span>
            </div>

            <h1 className="font-display text-[24px] font-bold leading-tight text-text sm:text-[30px]">
              {initialMistake.title}
            </h1>
          </div>

          <Badge
            variant={status === "mastered" ? "green" : "warning"}
            className="font-num px-3 py-1 text-[12px]"
          >
            {status === "mastered" ? (
              <>
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                Mastered · +30 pts earned
              </>
            ) : (
              <>
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                +30 pts on mastery
              </>
            )}
          </Badge>
        </div>

        {/* Two-part Mastery Progress bar */}
        <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-semibold text-text">1. Spoken drill streak</span>
              <span
                className={cn(
                  "font-num font-bold",
                  mastery.drillComplete ? "text-accent" : "text-text-muted",
                )}
              >
                {Math.min(mastery.drillPasses, REQUIRED_CONSECUTIVE_DRILL_PASSES)} /{" "}
                {REQUIRED_CONSECUTIVE_DRILL_PASSES} consecutive passes
              </span>
            </div>
            <div className="flex items-center gap-2">
              {Array.from({ length: REQUIRED_CONSECUTIVE_DRILL_PASSES }).map((_, idx) => {
                const filled = idx < mastery.drillPasses;
                return (
                  <div
                    key={idx}
                    className={cn(
                      "flex h-7 flex-1 items-center justify-center rounded-[var(--radius-sm)] border text-[11px] font-semibold transition-colors",
                      filled
                        ? "border-accent/40 bg-accent-soft text-accent"
                        : "border-border bg-surface text-text-faint",
                    )}
                  >
                    {filled ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : `Pass ${idx + 1}`}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-semibold text-text">2. Clean speaking sessions</span>
              <span
                className={cn(
                  "font-num font-bold",
                  mastery.cleanComplete ? "text-accent" : "text-text-muted",
                )}
              >
                {Math.min(mastery.cleanSessions, REQUIRED_CLEAN_SESSIONS)} /{" "}
                {REQUIRED_CLEAN_SESSIONS} without recurrence
              </span>
            </div>
            <div className="flex items-center gap-2">
              {Array.from({ length: REQUIRED_CLEAN_SESSIONS }).map((_, idx) => {
                const filled = idx < mastery.cleanSessions;
                return (
                  <div
                    key={idx}
                    className={cn(
                      "flex h-7 flex-1 items-center justify-center rounded-[var(--radius-sm)] border text-[11px] font-semibold transition-colors",
                      filled
                        ? "border-accent/40 bg-accent-soft text-accent"
                        : "border-border bg-surface text-text-faint",
                    )}
                  >
                    {filled ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : `Session ${idx + 1}`}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Pronunciation Word Coach: native audio, 0.7x slow mode, IPA, mouth tip & YouGlish */}
      {pronunciationCoachWord && (
        <WordPronunciationCoach
          word={pronunciationCoachWord}
          issue={occurrences[0]?.context || initialMistake.title}
        />
      )}

      {/* Learn & Review: Explanation + 3 Correct Examples (left) & User's Past Errors (right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="space-y-4 p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="text-[17px] font-semibold text-text">How to fix it &amp; 3 examples</h2>
          </div>

          {generatingPack && !explanation ? (
            <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4 text-[13px] text-text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
              Building your personalized rule guide and spoken examples…
            </div>
          ) : explanation ? (
            <p className="text-[14px] leading-relaxed text-text-muted">{explanation}</p>
          ) : (
            <p className="text-[13px] text-text-muted">
              Click &ldquo;Fresh drills&rdquo; above to generate a tailored explanation and 3 spoken
              examples.
            </p>
          )}

          {examples.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
                3 Correct Examples
              </p>
              <ul className="space-y-2.5">
                {examples.slice(0, 3).map((ex, idx) => (
                  <li
                    key={idx}
                    className="rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft/25 p-3.5"
                  >
                    <p className="text-[14px] font-semibold text-text">
                      <span className="font-num mr-2 text-[12px] text-accent">{idx + 1}.</span>
                      &ldquo;{ex.sentence}&rdquo;
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
                      {ex.highlight && (
                        <span className="rounded bg-surface px-2 py-0.5 font-semibold text-accent">
                          {ex.highlight}
                        </span>
                      )}
                      {ex.note && <span>{ex.note}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        {/* User's Past Real Errors */}
        <Card className="space-y-4 p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-warning" aria-hidden="true" />
              <h2 className="text-[17px] font-semibold text-text">Your past errors</h2>
            </div>
            <Badge variant="default" className="font-num">
              {occurrences.length}
            </Badge>
          </div>

          {occurrences.length > 0 ? (
            <ul className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
              {occurrences.map((occ) => (
                <li
                  key={occ.id}
                  className="space-y-1.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5 text-[13px]"
                >
                  {occ.original && (
                    <p className="text-danger">
                      <span className="mr-1.5 text-[11px] font-semibold uppercase text-text-faint">
                        Said:
                      </span>
                      <span className="line-through">{occ.original}</span>
                    </p>
                  )}
                  {occ.correction && (
                    <p className="font-medium text-accent">
                      <span className="mr-1.5 text-[11px] font-semibold uppercase text-text-faint">
                        Fix:
                      </span>
                      {occ.correction}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-text-faint">
                    <span>
                      {formatDistanceToNow(new Date(occ.created_at), { addSuffix: true })}
                    </span>
                    {occ.session_id && (
                      <Link
                        href={`/sessions/${occ.session_id}`}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        {occ.session_topic ? occ.session_topic.slice(0, 26) : "Open session"}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-[var(--radius-md)] border border-dashed border-border p-5 text-[13px] text-text-muted">
              No recorded sentences logged yet for this target. As you speak in Free Talk, Repeat
              Talk, or Shadowing, real examples will appear right here automatically.
            </div>
          )}
        </Card>
      </div>

      {/* Interactive Spoken Drill Studio (5–10 AI-generated items) */}
      <Card className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-[18px] font-bold text-text">Spoken Practice Drill</h2>
            </div>
            <p className="text-[13px] text-text-muted">
              Speak each item aloud — our AI coach transcribes and evaluates your target pattern
              live.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[12px] text-text-faint">Items:</span>
            {[6, 8, 10].map((n) => (
              <button
                key={n}
                type="button"
                disabled={generatingPack}
                onClick={() => {
                  setItemCount(n);
                  void handleGeneratePack(true, n);
                }}
                className={cn(
                  "font-num rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px] font-semibold transition-colors",
                  (items.length === n || (items.length === 0 && itemCount === n))
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-bg-subtle text-text-muted hover:text-text",
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* Error banner if generation failed */}
        {packError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-danger/40 bg-danger-soft/30 p-4 text-[13px]">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span className="text-text">{packError}</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleGeneratePack(true)}
            >
              Retry
            </Button>
          </div>
        )}

        {generatingPack && items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle py-12 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-[15px] font-semibold text-text">
                Generating {itemCount} personalized spoken drills…
              </p>
              <p className="text-[12px] text-text-muted">
                Tailored to your {userCefrLevel} level and past speaking examples.
              </p>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-dashed border-border py-10 text-center">
            <p className="text-[14px] text-text-muted">
              Ready to create 6 targeted spoken practice items for &ldquo;{initialMistake.title}&rdquo;.
            </p>
            <Button
              type="button"
              onClick={() => void handleGeneratePack(true)}
              loading={generatingPack}
              iconLeft={<Sparkles className="h-4 w-4" />}
            >
              Generate spoken drills
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Drill Stepper */}
            <div
              role="tablist"
              aria-label="Drill items"
              className="flex flex-wrap items-center gap-2"
            >
              {items.map((item, idx) => {
                const res = resultsByItemId[item.id];
                const isCurrent = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    onClick={() => selectDrillItem(idx)}
                    className={cn(
                      "font-num inline-flex h-9 min-w-[40px] items-center justify-center gap-1 rounded-[var(--radius-sm)] border px-2.5 text-[13px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                      isCurrent
                        ? "border-primary bg-primary text-primary-fg"
                        : res?.attempt.passed
                          ? "border-accent/40 bg-accent-soft text-accent"
                          : res && !res.attempt.passed
                            ? "border-warning/40 bg-warning-soft text-warning"
                            : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    {res?.attempt.passed ? (
                      <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                    ) : null}
                    <span>{idx + 1}</span>
                  </button>
                );
              })}

              <span className="font-num ml-auto text-[12px] font-medium text-text-muted">
                {passedInSessionCount} / {items.length} passed this round
              </span>
            </div>

            {/* Active Drill Item Card */}
            {activeItem && (
              <div className="space-y-5 rounded-[var(--radius-lg)] border border-border bg-bg-subtle p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={DRILL_KIND_META[activeItem.kind].badgeVariant}>
                      {DRILL_KIND_META[activeItem.kind].label}
                    </Badge>
                    <span className="font-num text-[12px] font-semibold text-text-faint">
                      Item {activeIndex + 1} of {items.length}
                    </span>
                    {activeItem.kind === "mini_talk" && (
                      <Badge variant="default" className="font-num">
                        ~{activeItem.targetSeconds ?? 25}s
                      </Badge>
                    )}
                  </div>

                  {activeItem.hint && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowHint((v) => !v)}
                      iconLeft={
                        showHint ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )
                      }
                    >
                      {showHint ? "Hide hint" : "Show hint"}
                    </Button>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[13px] font-medium text-text-muted">
                    {activeItem.instruction}
                  </p>
                  <div className="rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5">
                    <p className="text-[18px] font-semibold leading-snug text-text sm:text-[21px]">
                      {activeItem.prompt}
                    </p>
                  </div>
                </div>

                {showHint && activeItem.hint && (
                  <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-warning/30 bg-warning-soft/30 px-3.5 py-2.5 text-[13px] text-text">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                    <span>{activeItem.hint}</span>
                  </div>
                )}

                {/* Audio Recorder */}
                <div className="space-y-3">
                  <Recorder
                    key={activeItem.id}
                    compact
                    exerciseType="read_aloud"
                    topic={`Drill: ${initialMistake.title}`}
                    targetSeconds={
                      activeItem.kind === "mini_talk" ? activeItem.targetSeconds ?? 25 : undefined
                    }
                    autoStopAtTarget={activeItem.kind === "mini_talk"}
                    disabled={submittingAttempt}
                    onRecordingComplete={(rec) => setCapturedRecording(rec)}
                  />

                  {capturedRecording && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-primary/35 bg-primary-soft/25 p-3.5">
                      <p className="text-[13px] font-medium text-text">
                        Recording ready ({capturedRecording.durationSeconds.toFixed(1)}s). Send to AI
                        coach for evaluation!
                      </p>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        loading={submittingAttempt}
                        onClick={() => void handleSubmitSpokenAttempt()}
                        iconLeft={<Send className="h-4 w-4" />}
                      >
                        Evaluate my answer
                      </Button>
                    </div>
                  )}
                </div>

                {/* Live AI Evaluation Feedback */}
                {activeFeedback && (
                  <div
                    className={cn(
                      "space-y-3 rounded-[var(--radius-md)] border p-4 sm:p-5",
                      activeFeedback.attempt.passed
                        ? "border-accent/40 bg-accent-soft/25"
                        : "border-warning/40 bg-warning-soft/25",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {activeFeedback.attempt.passed ? (
                          <CheckCircle2 className="h-5 w-5 text-accent" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-5 w-5 text-warning" aria-hidden="true" />
                        )}
                        <span className="text-[15px] font-bold text-text">
                          {activeFeedback.attempt.passed ? "Great job — Passed!" : "Not quite yet — Try again"}
                        </span>
                      </div>
                      {activeFeedback.attempt.score !== null && (
                        <Badge
                          variant={activeFeedback.attempt.passed ? "green" : "warning"}
                          className="font-num"
                        >
                          {activeFeedback.attempt.score} / 100
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-1.5 text-[13px]">
                      <p className="text-text-muted">
                        <span className="font-semibold text-text">You said: </span>
                        &ldquo;{activeFeedback.attempt.transcript || "(no speech detected)"}&rdquo;
                      </p>
                      <p className="text-text">{activeFeedback.attempt.feedback}</p>
                      {activeFeedback.improvedSentence && (
                        <p className="text-text-muted">
                          <span className="font-semibold text-accent">Model phrasing: </span>
                          &ldquo;{activeFeedback.improvedSentence}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setCapturedRecording(null);
                          resetRecorder();
                        }}
                        iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
                      >
                        Retry item
                      </Button>
                      {activeIndex < items.length - 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => selectDrillItem(activeIndex + 1)}
                        >
                          Next item
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Round Completion Banner */}
            {allItemsAttempted && (
              <div className="space-y-3 rounded-[var(--radius-lg)] border border-accent/40 bg-accent-soft/20 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-display text-[19px] font-bold text-text">
                      Drill round complete — {passedInSessionCount} / {items.length} passed!
                    </h3>
                    <p className="text-[13px] text-text-muted">
                      {status === "mastered"
                        ? "You've mastered this habit and earned +30 points. Keep speaking with confidence!"
                        : mastery.drillComplete
                          ? `Your 3/3 spoken drill streak is locked in! Speak cleanly in ${Math.max(1, REQUIRED_CLEAN_SESSIONS - mastery.cleanSessions)} more real session${REQUIRED_CLEAN_SESSIONS - mastery.cleanSessions === 1 ? "" : "s"} without this mistake to master it (+30 pts).`
                          : "Keep practicing to hit 3 consecutive passed drill items, then prove it across 3 clean sessions."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleGeneratePack(true)}
                      loading={generatingPack}
                      iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                    >
                      Another round
                    </Button>
                    {nextMistake ? (
                      <Button asChild variant="primary" size="sm">
                        <Link
                          href={`/fix-mistakes/${nextMistake.id}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          Next: {nextMistake.title.slice(0, 24)}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild variant="primary" size="sm">
                        <Link href="/practice/free-talk" className="inline-flex items-center gap-1.5">
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                          Test in Free Talk
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Past Drill Attempts History */}
      <Card className="overflow-hidden">
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          aria-expanded={showHistory}
          className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-surface-2/60 sm:px-6"
        >
          <div>
            <h2 className="text-[15px] font-semibold text-text">
              Spoken drill history ({attempts.length})
            </h2>
            <p className="text-[12px] text-text-muted">
              Replay your previous drill recordings, transcripts, and AI feedback.
            </p>
          </div>
          {showHistory ? (
            <ChevronUp className="h-5 w-5 text-text-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-5 w-5 text-text-muted" aria-hidden="true" />
          )}
        </button>

        {showHistory && (
          <div className="space-y-3 border-t border-border bg-bg-subtle/40 p-5 sm:p-6">
            {attempts.length === 0 ? (
              <p className="text-[13px] text-text-muted">
                No drill attempts recorded yet. Speak your first item above!
              </p>
            ) : (
              attempts.map((att) => (
                <div
                  key={att.id}
                  className="space-y-2.5 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={att.passed ? "green" : "warning"}>
                        {att.passed ? "Passed" : "Needs retry"}
                      </Badge>
                      {att.score !== null && (
                        <span className="font-num text-[12px] font-bold text-text">
                          {att.score}/100
                        </span>
                      )}
                      <Badge variant="default">
                        {DRILL_KIND_META[att.item_kind]?.label ?? att.item_kind}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-text-faint">
                      {formatDistanceToNow(new Date(att.created_at), { addSuffix: true })}
                    </span>
                  </div>

                  <p className="text-[13px] font-semibold text-text">{att.item_prompt}</p>
                  <p className="text-[13px] text-text-muted">
                    <span className="font-medium text-text">Transcript: </span>
                    &ldquo;{att.transcript || "(empty)"}&rdquo;
                  </p>
                  {att.feedback && (
                    <p className="text-[12px] text-text-muted">{att.feedback}</p>
                  )}

                  {att.signed_audio_url && (
                    <AudioPlayer src={att.signed_audio_url} label="Drill attempt playback" />
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </Card>

      {/* Delete confirmation modal */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove &ldquo;{initialMistake.title}&rdquo;?</DialogTitle>
            <DialogDescription>
              This deletes this mistake group, its logged occurrences, and all drill attempt
              recordings. Your original practice sessions will remain untouched.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleting}
              onClick={() => void handleDeleteMistake()}
            >
              Remove target
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
