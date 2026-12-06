"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Cpu,
  Lightbulb,
  Loader2,
  Mic,
  Pin,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  Sparkles,
  Tent,
  Trash2,
  Wrench,
} from "lucide-react";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { ComfortPicker } from "@/components/practice/ComfortPicker";
import { ResultsTable, type ResultsTableRound } from "@/components/practice/ResultsTable";
import { TranscriptView } from "@/components/practice/TranscriptView";
import { Badge, DeltaBadge, LevelBadge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/sonner";
import { deleteSessionAction, updateSessionNotesAction } from "@/features/evaluation/actions";
import type { SessionResultsBundle } from "@/features/evaluation/queries";
import { pinPatternAsNextAction } from "@/features/lessons/actions";
import { TodayFocusResult } from "@/features/lessons/components/TodayFocusResult";
import { addMistakeTargetAction } from "@/features/mistakes/actions";
import { normalizeMistakeIdentity } from "@/features/mistakes/lib/extract";
import {
  createRepeatTalkSessionAction,
  finalizeRepeatTalkSessionAction,
} from "@/features/repeat-talk/actions";
import { RetestComparisonCard } from "@/features/repeat-talk/components/RetestComparisonCard";
import { formatPatternSlash } from "@/features/repeat-talk/lib/patterns";
import type { SessionComparisonInput } from "@/lib/metrics/repeat-talk";
import { cn } from "@/lib/utils";
import type { AiProviderMode, RecordingStatus, SessionExerciseType } from "@/types/domain";
import { AiProviderSelector } from "./AiProviderSelector";

const EXERCISE_LABELS: Record<SessionExerciseType, string> = {
  free_talk: "Free Talk",
  repeat_talk: "Repeat Talk",
  shadowing: "Shadowing",
  read_aloud: "Read Aloud",
  lesson: "Daily Lesson",
};

const PIPELINE_STAGES: Array<{ key: RecordingStatus; label: string }> = [
  { key: "uploaded", label: "Uploaded" },
  { key: "transcribing", label: "Transcribing" },
  { key: "analyzing", label: "Analyzing" },
  { key: "done", label: "Done" },
];

function getStageIndex(status: RecordingStatus): number {
  if (status === "done") return 3;
  if (status === "analyzing") return 2;
  if (status === "transcribing") return 1;
  return 0;
}

function formatDurationBadge(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export interface SessionResultsClientProps {
  bundle: SessionResultsBundle;
  formattedDate: string;
}

export function SessionResultsClient({ bundle, formattedDate }: SessionResultsClientProps) {
  const router = useRouter();
  const {
    session,
    recordings,
    metrics,
    camp,
    category,
    retestBaseline,
    aiProviders,
    userLongPauseMs,
    userFillerWords,
    mistakeIdByKey,
  } = bundle;

  const isRepeatTalk = session.exercise_type === "repeat_talk";
  const isShadowing = session.exercise_type === "shadowing";
  const shadowingBackHref = session.video_id
    ? `/shadowing/video/${session.video_id}`
    : session.ai_clip_id
      ? `/shadowing/ai?clip=${session.ai_clip_id}`
      : "/shadowing";
  const [activeRoundIdx, setActiveRoundIdx] = React.useState(
    isRepeatTalk && recordings.length > 1 ? recordings.length - 1 : 0,
  );
  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(aiProviders.defaultMode);
  const [retrying, setRetrying] = React.useState(false);
  const [recomputingRt, setRecomputingRt] = React.useState(false);
  const [launchingRetest, setLaunchingRetest] = React.useState(false);
  const [showExtended, setShowExtended] = React.useState(false);
  const [notes, setNotes] = React.useState(session.notes);
  const [savingNotes, setSavingNotes] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [trackedMistakes, setTrackedMistakes] = React.useState(mistakeIdByKey);
  const [addingMistakeKey, setAddingMistakeKey] = React.useState<string | null>(null);
  const [pinnedKeys, setPinnedKeys] = React.useState<Record<string, boolean>>({});
  const [showOtherPatterns, setShowOtherPatterns] = React.useState(
    bundle.focusChecks.length === 0,
  );

  const recording = recordings[activeRoundIdx] ?? recordings[0] ?? null;

  const [liveStatus, setLiveStatus] = React.useState<RecordingStatus>(
    recording?.status ?? "done",
  );
  const [liveError, setLiveError] = React.useState<string | null>(
    recording?.error_message ?? null,
  );

  React.useEffect(() => {
    setLiveStatus(recording?.status ?? "done");
    setLiveError(recording?.error_message ?? null);
  }, [recording?.id, recording?.status, recording?.error_message]);

  const isProcessing =
    liveStatus === "uploading" ||
    liveStatus === "uploaded" ||
    liveStatus === "transcribing" ||
    liveStatus === "analyzing" ||
    liveStatus === "processing";

  // Poll staged status while server evaluation is running.
  React.useEffect(() => {
    if (!recording || !isProcessing) return;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/analyze/${recording.id}`, { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status?: RecordingStatus;
          errorMessage?: string | null;
        };
        if (data.status && !cancelled) {
          setLiveStatus(data.status);
          setLiveError(data.errorMessage ?? null);
          if (data.status === "done" || data.status === "failed") {
            router.refresh();
          }
        }
      } catch {
        // ignore transient polling failure
      }
    }, 1800);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isProcessing, recording, router]);

  async function handleRunAnalysis(modeOverride?: AiProviderMode) {
    if (!recording) return;
    const chosenMode = modeOverride ?? providerMode;
    setRetrying(true);
    setLiveStatus("transcribing");
    setLiveError(null);

    try {
      const res = await fetch(`/api/analyze/${recording.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: chosenMode }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setLiveStatus("failed");
        setLiveError(json.error ?? "Evaluation failed.");
        toast.error(json.error ?? "Evaluation failed.");
      } else {
        setLiveStatus("done");
        toast.success("Evaluation complete!");
        router.refresh();
      }
    } catch {
      setLiveStatus("failed");
      setLiveError("Network error while contacting the evaluation server.");
      toast.error("Network error during evaluation.");
    } finally {
      setRetrying(false);
    }
  }

  async function handleSaveNotes() {
    setSavingNotes(true);
    const res = await updateSessionNotesAction({ sessionId: session.id, notes });
    setSavingNotes(false);
    if (!res.success) {
      toast.error(res.error ?? "Could not save notes.");
      return;
    }
    toast.success("Session notes saved.");
  }

  async function handleDeleteSession() {
    setDeleting(true);
    const res = await deleteSessionAction(session.id);
    setDeleting(false);
    if (!res.success) {
      toast.error(res.error ?? "Could not delete session.");
      return;
    }
    toast.success("Session and audio deleted.");
    router.push(isRepeatTalk && category ? `/repeat-talk/${category.id}` : "/today");
  }

  async function handleRetestThisTopic() {
    setLaunchingRetest(true);
    const res = await createRepeatTalkSessionAction({
      categoryId: session.category_id,
      topic: session.topic || "Repeat Talk Session",
      pattern:
        Array.isArray(session.pattern) && session.pattern.length >= 2
          ? session.pattern
          : [4, 3, 2],
      prepSeconds: 30,
      campId: session.camp_id,
      retestOfSessionId: session.id,
    });

    if (!res.success || !res.data) {
      setLaunchingRetest(false);
      toast.error(res.error ?? "Could not start retest session.");
      return;
    }

    router.push(
      `/repeat-talk/session/${res.data.sessionId}?prep=${res.data.prepSeconds}&provider=${providerMode}`,
    );
  }

  async function handleMakeNextLesson(m: {
    type: "grammar" | "pronunciation" | "filler" | "pause" | "structure" | "vocabulary";
    key: string;
    title: string;
    original: string;
    correction: string;
  }) {
    const identity = normalizeMistakeIdentity(m.type, m.key, m.title);
    setAddingMistakeKey(identity.key);
    try {
      let mistakeId = trackedMistakes[identity.key]?.id;
      if (!mistakeId) {
        const created = await addMistakeTargetAction({
          type: m.type,
          key: identity.key,
          title: identity.title,
          explanation: "",
          original: m.original,
          correction: m.correction,
          context: "",
          recordingId: recording?.id ?? null,
        });
        if (!created.success || !created.data) {
          toast.error(created.error ?? "Could not save this pattern.");
          return;
        }
        mistakeId = created.data.mistakeId;
        setTrackedMistakes((prev) => ({
          ...prev,
          [identity.key]: { id: mistakeId!, status: "open" },
        }));
      }

      const pinned = await pinPatternAsNextAction(mistakeId);
      if (!pinned.ok) {
        toast.error(pinned.error ?? "Could not pin as next lesson.");
        return;
      }
      setPinnedKeys((prev) => ({ ...prev, [identity.key]: true }));
      toast.success(`"${identity.title}" is set as your next Daily Lesson.`);
    } finally {
      setAddingMistakeKey(null);
    }
  }

  async function handleRecomputeRepeatTalkSummary() {
    setRecomputingRt(true);
    const res = await finalizeRepeatTalkSessionAction({
      sessionId: session.id,
      provider: providerMode,
    });
    setRecomputingRt(false);
    if (!res.success) {
      toast.error(res.error ?? "Could not calculate Repeat Talk gains.");
      return;
    }
    toast.success("Repeat Talk gains updated!");
    router.refresh();
  }

  // Per-recording metric maps for ResultsTable + session-level RT metrics
  const { metricsByRecId, sessionMetricsMap } = React.useMemo(() => {
    const byRec = new Map<string, Map<string, number>>();
    const sessMap = new Map<string, number>();
    for (const m of metrics) {
      if (m.recording_id) {
        const map = byRec.get(m.recording_id) ?? new Map<string, number>();
        map.set(m.metric_key, m.value);
        byRec.set(m.recording_id, map);
      } else {
        sessMap.set(m.metric_key, m.value);
      }
    }
    return { metricsByRecId: byRec, sessionMetricsMap: sessMap };
  }, [metrics]);

  const resultsTableRounds = React.useMemo<ResultsTableRound[]>(() => {
    return recordings.map((rec) => {
      const m = metricsByRecId.get(rec.id);
      return {
        roundIndex: rec.round_index,
        targetSeconds: rec.target_seconds,
        durationSeconds: rec.duration_seconds,
        status: rec.status,
        wordCount: rec.analysis?.meta.wordCount ?? null,
        wpm: m?.get("wpm") ?? null,
        longPausesPerMin: m?.get("long_pauses_per_min") ?? null,
        fillersPerMin: m?.get("fillers_per_min") ?? null,
        grammarScore: m?.get("grammar_score") ?? null,
        pronScore: m?.get("pron_score") ?? null,
        structureScore: m?.get("structure_score") ?? null,
        articulationRate: m?.get("articulation_rate") ?? null,
        mlr: m?.get("mlr") ?? null,
      };
    });
  }, [metricsByRecId, recordings]);

  const currentSessionComparison = React.useMemo<SessionComparisonInput>(() => {
    const lastRound = resultsTableRounds[resultsTableRounds.length - 1];
    const avgOf = (vals: Array<number | null>): number | null => {
      const nums = vals.filter((v): v is number => v !== null);
      if (nums.length === 0) return null;
      return Math.round((nums.reduce((s, v) => s + v, 0) / nums.length) * 10) / 10;
    };
    return {
      wpm: lastRound?.wpm ?? avgOf(resultsTableRounds.map((r) => r.wpm)),
      longPausesPerMin:
        lastRound?.longPausesPerMin ?? avgOf(resultsTableRounds.map((r) => r.longPausesPerMin)),
      fillersPerMin:
        lastRound?.fillersPerMin ?? avgOf(resultsTableRounds.map((r) => r.fillersPerMin)),
      grammarScore: avgOf(resultsTableRounds.map((r) => r.grammarScore)),
      pronScore: avgOf(resultsTableRounds.map((r) => r.pronScore)),
      structureScore: avgOf(resultsTableRounds.map((r) => r.structureScore)),
      comfort: session.comfort_score ?? sessionMetricsMap.get("comfort") ?? null,
      rtWpmGain: sessionMetricsMap.get("rt_wpm_gain") ?? null,
    };
  }, [resultsTableRounds, session.comfort_score, sessionMetricsMap]);

  const rtWpmGain = sessionMetricsMap.get("rt_wpm_gain") ?? null;
  const rtPauseReduction = sessionMetricsMap.get("rt_pause_reduction") ?? null;
  const rtFillerReduction = sessionMetricsMap.get("rt_filler_reduction") ?? null;
  const rtContentRetention = sessionMetricsMap.get("rt_content_retention") ?? null;
  const lastRecording = recordings[recordings.length - 1] ?? null;
  const contentRetentionDetail = lastRecording?.analysis?.contentRetention ?? null;
  const allRoundsDone =
    recordings.length >= 2 && recordings.every((r) => r.status === "done");
  const hasRtMetrics =
    rtWpmGain !== null ||
    rtPauseReduction !== null ||
    rtFillerReduction !== null ||
    rtContentRetention !== null;

  // Extract metric map for the selected recording (falling back to session-level metrics).
  const metricMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const m of metrics) {
      if (recording && m.recording_id === recording.id) {
        map.set(m.metric_key, m.value);
      } else if (m.recording_id === null && !map.has(m.metric_key)) {
        map.set(m.metric_key, m.value);
      }
    }
    return map;
  }, [metrics, recording]);

  const analysis = recording?.analysis ?? null;

  const coreCards = [
    {
      key: "wpm",
      label: "Words per minute",
      value: metricMap.get("wpm") ?? 0,
      unit: "WPM",
      token: "var(--m-wpm)",
      hint: "Fluent target band: 120–160 WPM (excluding fillers).",
    },
    {
      key: "long_pauses_per_min",
      label: "Long pauses",
      value: metricMap.get("long_pauses_per_min") ?? 0,
      unit: "/ min",
      sub: `${metricMap.get("long_pauses") ?? 0} total (≥ ${(userLongPauseMs / 1000).toFixed(1)}s)`,
      token: "var(--m-pauses)",
      hint: "Internal silences longer than your long-pause threshold per minute.",
    },
    {
      key: "fillers_per_min",
      label: "Filler words",
      value: metricMap.get("fillers_per_min") ?? 0,
      unit: "/ min",
      sub: `${metricMap.get("fillers") ?? 0} total (${metricMap.get("filler_ratio") ?? 0}% ratio)`,
      token: "var(--m-fillers)",
      hint: "Hesitations and contextual filler words per minute.",
    },
    {
      key: "grammar_score",
      label: "Grammar",
      value: metricMap.get("grammar_score") ?? 0,
      unit: "/ 100",
      sub: `${metricMap.get("grammar_errors") ?? 0} error${(metricMap.get("grammar_errors") ?? 0) === 1 ? "" : "s"}`,
      token: "var(--m-grammar)",
      hint: "Accuracy score computed from grammar errors per 100 spoken words.",
    },
    {
      key: "pron_score",
      label: "Pronunciation",
      value: metricMap.get("pron_score") ?? 0,
      unit: "/ 100",
      sub: analysis?.pronunciation.estimate
        ? "AI Estimate"
        : analysis?.pronunciation.scripted
          ? "Azure Phoneme · Scripted"
          : "Azure Phoneme",
      token: "var(--m-pron)",
      hint: analysis?.pronunciation.estimate
        ? "Estimated pronunciation clarity, fluency, and prosody (add Azure Speech key for phoneme-level scoring)."
        : `Azure Speech phoneme assessment — Accuracy ${analysis?.pronunciation.pronAccuracy ?? 0}, Fluency ${analysis?.pronunciation.pronFluency ?? 0}, Prosody ${analysis?.pronunciation.pronProsody ?? 0}${analysis?.pronunciation.pronCompleteness !== undefined ? `, Completeness ${analysis.pronunciation.pronCompleteness}` : ""}.`,
    },
    {
      key: "structure_score",
      label: "Sentence structure",
      value: metricMap.get("structure_score") ?? 0,
      unit: "/ 100",
      sub: `Avg ${metricMap.get("avg_sentence_length") ?? 0} words / sentence`,
      token: "var(--m-structure)",
      hint: "Sentence variety, completeness, and conversational length balance.",
    },
  ];

  const extendedStats = [
    { label: "Articulation rate", value: `${metricMap.get("articulation_rate") ?? 0} WPM` },
    { label: "Phonation ratio", value: `${metricMap.get("phonation_ratio") ?? 0}%` },
    { label: "Mean length of run", value: `${metricMap.get("mlr") ?? 0} words` },
    { label: "Mean pause duration", value: `${metricMap.get("mean_pause_ms") ?? 0} ms` },
    { label: "Pause time ratio", value: `${metricMap.get("pause_time_ratio") ?? 0}%` },
    { label: "Self-corrections", value: `${metricMap.get("repairs_per_min") ?? 0} / min` },
    { label: "Lexical diversity (MATTR)", value: `${metricMap.get("lexical_diversity") ?? 0}%` },
    { label: "B2+ vocabulary", value: `${metricMap.get("vocab_level") ?? 0}%` },
    { label: "Words per clause", value: `${metricMap.get("words_per_clause") ?? 0}` },
    { label: "Complex sentences", value: `${metricMap.get("complex_sentence_ratio") ?? 0}%` },
    { label: "Error-free clauses", value: `${metricMap.get("error_free_clause_ratio") ?? 0}%` },
    { label: "Coherence", value: `${metricMap.get("coherence_score") ?? 0} / 100` },
    { label: "Linking words used", value: `${metricMap.get("linkers_count") ?? 0}` },
    { label: "Spoken words", value: `${analysis?.meta.wordCount ?? 0}` },
  ];

  const stageIdx = getStageIndex(liveStatus);

  return (
    <div className="space-y-6">
      {/* Top breadcrumb & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={
            isShadowing
              ? shadowingBackHref
              : isRepeatTalk && category
                ? `/repeat-talk/${category.id}`
                : isRepeatTalk
                  ? "/repeat-talk"
                  : "/today"
          }
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {isShadowing
            ? "Back to Shadowing"
            : isRepeatTalk && category
              ? `Back to ${category.name}`
              : isRepeatTalk
                ? "Back to Repeat Talk"
                : "Back to Today"}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isShadowing ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={shadowingBackHref} className="inline-flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Shadow again
              </Link>
            </Button>
          ) : isRepeatTalk ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={launchingRetest}
              onClick={() => void handleRetestThisTopic()}
              iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Retest this topic
            </Button>
          ) : (
            <Button asChild variant="secondary" size="sm">
              <Link href="/practice/free-talk" className="inline-flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                New Free Talk
              </Link>
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDeleteDialogOpen(true)}
            aria-label="Delete session"
            className="text-text-muted hover:text-danger"
            iconLeft={<Trash2 className="h-3.5 w-3.5" />}
          >
            Delete
          </Button>
        </div>
      </div>

      {/* Session header */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="ember">
                {isRepeatTalk && Array.isArray(session.pattern) && session.pattern.length > 0
                  ? `Repeat Talk · ${formatPatternSlash(session.pattern)}`
                  : EXERCISE_LABELS[session.exercise_type]}
              </Badge>
              {category && (
                <Link href={`/repeat-talk/${category.id}`}>
                  <Badge variant="info" className="cursor-pointer hover:opacity-90">
                    <span aria-hidden="true">{category.icon}</span>
                    {category.name}
                  </Badge>
                </Link>
              )}
              {camp && (
                <Link href={`/camps/${camp.id}`}>
                  <Badge variant="green" className="cursor-pointer hover:opacity-90">
                    <Tent className="h-3 w-3" aria-hidden="true" />
                    {camp.emoji} {camp.name}
                  </Badge>
                </Link>
              )}
              {session.points_awarded > 0 && (
                <Badge variant="warning" className="font-num">
                  <Coins className="h-3 w-3" aria-hidden="true" />+{session.points_awarded} pts
                </Badge>
              )}
              {analysis?.ai.vocabulary.cefrEstimate && (
                <LevelBadge level={analysis.ai.vocabulary.cefrEstimate} />
              )}
            </div>

            <h1 className="font-display text-[24px] font-bold leading-tight text-text sm:text-[30px]">
              {session.topic || (isRepeatTalk ? "Repeat Talk Session" : "Free Talk Session")}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-text-faint" aria-hidden="true" />
                {formattedDate} · {formatDurationBadge(session.duration_seconds)}
                {recordings.length > 1 && ` · ${recordings.length} rounds`}
              </span>
              {analysis?.meta && (
                <span className="inline-flex items-center gap-1.5 text-[12px] text-text-faint">
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  STT: {analysis.meta.sttProvider} · LLM: {analysis.meta.analysisProvider}
                  {analysis.meta.fallbackUsed && " (auto-switched)"}
                </span>
              )}
            </div>
          </div>

          {/* Multi-round switcher */}
          {recordings.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {recordings.map((rec, idx) => (
                <Button
                  key={rec.id}
                  type="button"
                  size="sm"
                  variant={idx === activeRoundIdx ? "primary" : "secondary"}
                  onClick={() => setActiveRoundIdx(idx)}
                >
                  Round {idx + 1}
                </Button>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Daily Lesson Focus Check (shown at top when today's focus or active reviews were spotted) */}
      <TodayFocusResult items={bundle.focusChecks} />

      {/* Repeat Talk Session-Level Fluency Gains + Round-by-Round ResultsTable */}
      {isRepeatTalk && recordings.length >= 2 && (
        <section aria-label="Repeat Talk fluency gains" className="space-y-4">
          {hasRtMetrics ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4 sm:p-5">
                <p className="text-[12px] font-semibold text-text-muted">Fluency gain (WPM)</p>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="font-num text-[30px] font-bold leading-none text-text">
                    {rtWpmGain !== null ? `${rtWpmGain > 0 ? "+" : ""}${rtWpmGain}%` : "—"}
                  </span>
                  {rtWpmGain !== null && rtWpmGain !== 0 && (
                    <DeltaBadge value={rtWpmGain} better="up" />
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-text-faint">
                  Round 1 → Round {recordings.length} speed change
                </p>
              </Card>

              <Card className="p-4 sm:p-5">
                <p className="text-[12px] font-semibold text-text-muted">Pause reduction</p>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="font-num text-[30px] font-bold leading-none text-text">
                    {rtPauseReduction !== null
                      ? `${rtPauseReduction > 0 ? "+" : ""}${rtPauseReduction}%`
                      : "—"}
                  </span>
                  {rtPauseReduction !== null && rtPauseReduction !== 0 && (
                    <DeltaBadge value={rtPauseReduction} better="up" />
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-text-faint">
                  Long pauses / min drop across rounds
                </p>
              </Card>

              <Card className="p-4 sm:p-5">
                <p className="text-[12px] font-semibold text-text-muted">Filler reduction</p>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="font-num text-[30px] font-bold leading-none text-text">
                    {rtFillerReduction !== null
                      ? `${rtFillerReduction > 0 ? "+" : ""}${rtFillerReduction}%`
                      : "—"}
                  </span>
                  {rtFillerReduction !== null && rtFillerReduction !== 0 && (
                    <DeltaBadge value={rtFillerReduction} better="up" />
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-text-faint">
                  Fillers / min drop across rounds
                </p>
              </Card>

              <Card className="p-4 sm:p-5">
                <p className="text-[12px] font-semibold text-text-muted">Content retention</p>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="font-num text-[30px] font-bold leading-none text-text">
                    {rtContentRetention !== null ? `${Math.round(rtContentRetention)}%` : "—"}
                  </span>
                  <Badge variant={rtContentRetention !== null && rtContentRetention >= 75 ? "green" : "default"}>
                    Ideas kept
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] text-text-faint">
                  Round 1 ideas kept in final round
                </p>
              </Card>
            </div>
          ) : allRoundsDone ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-primary/30 p-4">
              <div className="flex items-center gap-2.5 text-[13px] text-text-muted">
                <Repeat className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>All rounds are analyzed — compute your 4/3/2 fluency gains &amp; content retention.</span>
              </div>
              <Button
                type="button"
                size="sm"
                loading={recomputingRt}
                onClick={() => void handleRecomputeRepeatTalkSummary()}
                iconLeft={<Sparkles className="h-3.5 w-3.5" />}
              >
                Compute RT gains
              </Button>
            </Card>
          ) : null}

          {contentRetentionDetail && (
            <Card className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-text">Content retention breakdown</h2>
                <Badge variant="default" className="font-num">
                  {Math.round(contentRetentionDetail.retentionScore)}% retained
                </Badge>
              </div>
              {contentRetentionDetail.summary && (
                <p className="text-[13px] text-text-muted">{contentRetentionDetail.summary}</p>
              )}
              {(contentRetentionDetail.retainedIdeas.length > 0 ||
                contentRetentionDetail.droppedIdeas.length > 0) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {contentRetentionDetail.retainedIdeas.length > 0 && (
                    <div className="space-y-1.5 rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft/30 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                        Ideas retained ({contentRetentionDetail.retainedIdeas.length})
                      </p>
                      <ul className="space-y-1 text-[12px] text-text">
                        {contentRetentionDetail.retainedIdeas.map((idea, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                            <span>{idea}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {contentRetentionDetail.droppedIdeas.length > 0 && (
                    <div className="space-y-1.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        Ideas condensed / omitted ({contentRetentionDetail.droppedIdeas.length})
                      </p>
                      <ul className="space-y-1 text-[12px] text-text-muted">
                        {contentRetentionDetail.droppedIdeas.map((idea, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-text-faint" />
                            <span>{idea}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          <ResultsTable
            rounds={resultsTableRounds}
            activeRoundIdx={activeRoundIdx}
            onSelectRound={setActiveRoundIdx}
          />
        </section>
      )}

      {/* Side-by-side Retest Comparison (when this session is a Retest of a prior attempt) */}
      {retestBaseline && (
        <RetestComparisonCard
          current={{
            id: session.id,
            label: "This attempt",
            dateLabel: formattedDate,
            topic: session.topic,
            metrics: currentSessionComparison,
          }}
          baseline={{
            id: retestBaseline.id,
            label: "Previous attempt",
            dateLabel: retestBaseline.formattedDate,
            topic: retestBaseline.topic,
            metrics: retestBaseline.metrics,
          }}
        />
      )}

      {/* Shadowing summary & alignment metrics */}
      {isShadowing && (
        <Card className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[17px] font-semibold text-text">Shadowing Summary</h2>
              <p className="text-[13px] text-text-muted">
                Active shadowing time, repetition loops, and transcript alignment accuracy.
              </p>
            </div>
            {session.difficulty !== null && (
              <Badge variant="info">Difficulty: {session.difficulty} / 5</Badge>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                Shadowing time
              </p>
              <p className="font-num mt-1 text-[24px] font-bold text-text">
                {formatDurationBadge(session.duration_seconds)}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                Loops / reps
              </p>
              <p className="font-num mt-1 text-[24px] font-bold text-text">
                {sessionMetricsMap.get("shadow_reps") ?? 0}
              </p>
            </div>
            {analysis?.shadowing && (
              <>
                <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                    Word accuracy
                  </p>
                  <p className="font-num mt-1 text-[24px] font-bold text-accent">
                    {analysis.shadowing.shadowAccuracy}%
                  </p>
                  <p className="text-[11px] text-text-muted">
                    {analysis.shadowing.matches} / {analysis.shadowing.referenceWordCount} matched
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                    Completeness
                  </p>
                  <p className="font-num mt-1 text-[24px] font-bold text-info">
                    {analysis.shadowing.shadowCompleteness}%
                  </p>
                  <p className="text-[11px] text-text-muted">
                    {analysis.shadowing.deletions} skipped · {analysis.shadowing.substitutions} sub
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                    Pace match
                  </p>
                  <p className="font-num mt-1 text-[24px] font-bold text-primary">
                    {analysis.shadowing.shadowPaceMatch !== null
                      ? `${analysis.shadowing.shadowPaceMatch}%`
                      : "—"}
                  </p>
                  {analysis.shadowing.referenceWpm !== null && (
                    <p className="text-[11px] text-text-muted">
                      Model: {analysis.shadowing.referenceWpm} WPM
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Signed-URL audio playback */}
      {recording?.signed_audio_url && (
        <AudioPlayer
          src={recording.signed_audio_url}
          durationHintSec={recording.duration_seconds}
        />
      )}

      {/* Staged evaluation progress banner while processing */}
      {recording && isProcessing && (
        <Card className="space-y-4 border-primary/30 bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
            <div>
              <h2 className="text-[16px] font-semibold text-text">Evaluating your speaking…</h2>
              <p className="text-[13px] text-text-muted">
                Usually takes 5–15 seconds. You can stay on this page — it refreshes automatically.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {PIPELINE_STAGES.map((stage, idx) => {
              const completed = idx < stageIdx;
              const current = idx === stageIdx;
              return (
                <div
                  key={stage.key}
                  className={cn(
                    "flex items-center gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-[12px] font-semibold",
                    completed
                      ? "border-accent/40 bg-accent-soft text-accent"
                      : current
                        ? "border-primary/50 bg-primary-soft text-primary"
                        : "border-border bg-bg-subtle text-text-faint",
                  )}
                >
                  {completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : current ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-current opacity-40" aria-hidden="true" />
                  )}
                  <span className="truncate">{stage.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Failed evaluation card with provider switcher (Gemini <-> Groq) & one-click retry */}
      {recording && liveStatus === "failed" && (
        <Card className="space-y-4 border-danger/40 bg-surface p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-[16px] font-semibold text-text">Evaluation could not finish</h2>
              <p className="text-[13px] text-text-muted">
                {liveError || "An AI provider error occurred. Your audio recording is safely stored."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <AiProviderSelector
              value={providerMode}
              onChange={setProviderMode}
              configured={aiProviders}
              disabled={retrying}
            />
            <Button
              type="button"
              onClick={() => void handleRunAnalysis()}
              loading={retrying}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Retry evaluation
            </Button>
          </div>
        </Card>
      )}

      {/* Completed evaluation results */}
      {recording && liveStatus === "done" && (
        <>
          {/* Core CAF metrics (max 3 per row on desktop per Design System) */}
          <section aria-label="Core speaking metrics" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                Core evaluation metrics
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <AiProviderSelector
                  value={providerMode}
                  onChange={setProviderMode}
                  configured={aiProviders}
                  compact
                  disabled={retrying}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  loading={retrying}
                  onClick={() => void handleRunAnalysis()}
                  iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  Re-analyze
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {coreCards.map((card) => (
                <Card key={card.key} className="flex flex-col justify-between p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-text-muted">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: card.token }}
                        aria-hidden="true"
                      />
                      {card.label}
                    </span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={`About ${card.label}`}
                          className="text-[12px] text-text-faint hover:text-text"
                        >
                          ⓘ
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>{card.hint}</TooltipContent>
                    </Tooltip>
                  </div>

                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-num text-[38px] font-bold leading-none text-text">
                      {card.value}
                    </span>
                    <span className="text-[13px] font-semibold text-text-muted">{card.unit}</span>
                  </div>

                  {card.sub && (
                    <p className="mt-2 text-[12px] font-medium text-text-faint">{card.sub}</p>
                  )}
                </Card>
              ))}
            </div>
          </section>

          {/* Extended CAF metrics drawer */}
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => setShowExtended((v) => !v)}
              aria-expanded={showExtended}
              className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-surface-2/60 sm:px-6"
            >
              <div>
                <h2 className="text-[15px] font-semibold text-text">
                  Extended CAF & fluency metrics ({extendedStats.length})
                </h2>
                <p className="text-[12px] text-text-muted">
                  Articulation rate, phonation ratio, mean length of run, MATTR lexical diversity,
                  coherence, and more.
                </p>
              </div>
              {showExtended ? (
                <ChevronUp className="h-5 w-5 text-text-muted" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-5 w-5 text-text-muted" aria-hidden="true" />
              )}
            </button>

            {showExtended && (
              <div className="grid grid-cols-2 gap-3 border-t border-border bg-bg-subtle/50 p-5 sm:grid-cols-3 lg:grid-cols-4 sm:p-6">
                {extendedStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[var(--radius-sm)] border border-border bg-surface p-3"
                  >
                    <p className="text-[11px] font-medium text-text-muted">{stat.label}</p>
                    <p className="font-num mt-1 text-[18px] font-bold text-text">{stat.value}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Verbatim transcript with interactive highlight layers */}
          <TranscriptView
            transcript={recording.transcript ?? ""}
            pauses={recording.pauses}
            words={recording.words}
            longPauseMs={userLongPauseMs}
            durationSec={recording.duration_seconds}
            userFillerWords={userFillerWords}
            aiFillers={analysis?.ai.fillers ?? []}
            grammarErrors={analysis?.ai.grammarErrors ?? []}
            mispronouncedWords={analysis?.pronunciation.mispronouncedWords ?? []}
            repairs={analysis?.ai.repairs ?? []}
          />

          {/* AI Coach Feedback + Detected Mistakes */}
          {analysis && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <Card className="space-y-4 p-5 sm:p-6 lg:col-span-7">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h2 className="text-[17px] font-semibold text-text">AI coach feedback</h2>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2 rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft/40 p-4">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-accent">
                      What went well
                    </p>
                    <ul className="space-y-1.5 text-[13px] text-text">
                      {(analysis.ai.feedback.strengths.length > 0
                        ? analysis.ai.feedback.strengths
                        : ["You showed up and completed a speaking recording!"]
                      ).map((item, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2 rounded-[var(--radius-md)] border border-warning/25 bg-warning-soft/40 p-4">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-warning">
                      Focus next time
                    </p>
                    <ul className="space-y-1.5 text-[13px] text-text">
                      {(analysis.ai.feedback.improvements.length > 0
                        ? analysis.ai.feedback.improvements
                        : ["Keep building flow with another 1-minute sprint."]
                      ).map((item, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {analysis.ai.feedback.tip && (
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle px-4 py-3 text-[13px]">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                      <span className="font-semibold text-text">Next-session micro-tip: </span>
                      <span className="text-text-muted">{analysis.ai.feedback.tip}</span>
                    </div>
                  </div>
                )}

                {analysis.ai.coherence.comment && (
                  <p className="text-[13px] text-text-muted">
                    <span className="font-semibold text-text">Coherence note: </span>
                    {analysis.ai.coherence.comment}
                  </p>
                )}
              </Card>

              <Card className="space-y-4 p-5 sm:p-6 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wrench className="h-5 w-5 text-m-grammar" aria-hidden="true" />
                    <h2 className="text-[17px] font-semibold text-text">Other patterns noticed</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="default">{analysis.ai.mistakes.length}</Badge>
                    <Link
                      href="/learn"
                      className="text-[12px] font-semibold text-primary hover:underline"
                    >
                      Daily Lesson
                    </Link>
                    {analysis.ai.mistakes.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowOtherPatterns((v) => !v)}
                        aria-expanded={showOtherPatterns}
                      >
                        {showOtherPatterns ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>

                {analysis.ai.mistakes.length > 0 ? (
                  showOtherPatterns ? (
                    <ul className="space-y-2.5">
                      {analysis.ai.mistakes.map((m, idx) => {
                        const identity = normalizeMistakeIdentity(m.type, m.key, m.title);
                        const isBusy = addingMistakeKey === identity.key;
                        const isPinned = Boolean(pinnedKeys[identity.key]);

                        return (
                          <li
                            key={`${m.key}-${idx}`}
                            className="space-y-2 rounded-[var(--radius-sm)] border border-border bg-bg-subtle p-3 text-[13px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-text">{identity.title}</span>
                              <Badge variant="default">{m.type}</Badge>
                            </div>
                            {m.original && m.correction && (
                              <p className="text-[12px] text-text-muted">
                                <span className="text-danger line-through">{m.original}</span>{" "}
                                <span aria-hidden="true">→</span>{" "}
                                <span className="font-medium text-accent">{m.correction}</span>
                              </p>
                            )}
                            <div className="flex items-center justify-end pt-0.5">
                              {isPinned ? (
                                <Badge variant="info">Pinned as next lesson</Badge>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  loading={isBusy}
                                  onClick={() => void handleMakeNextLesson(m)}
                                  iconLeft={<Pin className="h-3.5 w-3.5" />}
                                >
                                  Make this my next lesson
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-[13px] text-text-muted">
                      {analysis.ai.mistakes.length} pattern
                      {analysis.ai.mistakes.length === 1 ? "" : "s"} logged quietly in the background
                      for your Daily Lesson queue. Expand to inspect or pin one next.
                    </p>
                  )
                ) : (
                  <p className="rounded-[var(--radius-md)] border border-dashed border-border p-4 text-[13px] text-text-muted">
                    Clean speaking! No major recurring mistake patterns were flagged in this clip.
                  </p>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* Comfort self-rating picker */}
      <ComfortPicker sessionId={session.id} initialValue={session.comfort_score} />

      {/* Session notes */}
      <Card className="space-y-3 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-text">Personal notes</h2>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={savingNotes}
            onClick={() => void handleSaveNotes()}
            iconLeft={<Save className="h-3.5 w-3.5" />}
          >
            Save notes
          </Button>
        </div>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Jot down phrases you want to reuse, tricky pronunciations, or how this round felt…"
          rows={3}
          maxLength={2000}
        />
      </Card>

      {/* Delete confirmation modal */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this recording & session?</DialogTitle>
            <DialogDescription>
              This permanently deletes the audio recording from private storage along with its
              transcript and metric results. This cannot be undone.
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
              onClick={() => void handleDeleteSession()}
            >
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
