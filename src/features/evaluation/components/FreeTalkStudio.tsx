"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  Shuffle,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { Recorder } from "@/components/practice/Recorder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import type { ConfiguredAiProviders } from "@/lib/ai/models";
import {
  deletePendingRecording,
  flushPendingRecordings,
  type PendingRecordingItem,
} from "@/lib/audio/idb-queue";
import { getAudioFileExtension } from "@/lib/audio/recorder";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";
import { useRecorderStore, type CapturedRecording } from "@/stores/recorder-store";
import type { AiProviderMode, GamificationRewardSummary } from "@/types/domain";
import { AiProviderSelector } from "./AiProviderSelector";

const FREE_TALK_PROMPTS = [
  "Describe a highlight from your week and why it stood out.",
  "Talk about a skill you want to master in the next six months.",
  "Describe a memorable trip or place you would love to visit.",
  "Walk through your ideal morning routine from waking up to starting work.",
  "Explain a favorite movie, book, or podcast to a friend in 60 seconds.",
  "What is one habit that has improved your daily life recently?",
] as const;

const DURATION_OPTIONS = [
  { label: "1 min", seconds: 60 },
  { label: "2 min", seconds: 120 },
  { label: "Open", seconds: undefined },
] as const;

type PipelineUiStage = "idle" | "uploading" | "transcribing" | "analyzing" | "done" | "error";

export interface RecentSessionItem {
  id: string;
  topic: string;
  localDate: string;
  durationSeconds: number;
  status: string;
}

export interface ActiveCampOption {
  id: string;
  name: string;
  emoji: string;
}

export interface FreeTalkStudioProps {
  configuredProviders: ConfiguredAiProviders;
  activeCamps: ActiveCampOption[];
  recentSessions: RecentSessionItem[];
  initialCampId?: string;
}

export function FreeTalkStudio({
  configuredProviders,
  activeCamps,
  recentSessions,
  initialCampId,
}: FreeTalkStudioProps) {
  const router = useRouter();
  const captured = useRecorderStore((s) => s.captured);
  const resetRecorder = useRecorderStore((s) => s.reset);

  const [topic, setTopic] = React.useState<string>(FREE_TALK_PROMPTS[0]);
  const [targetSeconds, setTargetSeconds] = React.useState<number | undefined>(60);
  const [campId, setCampId] = React.useState<string>(initialCampId ?? "");
  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(
    configuredProviders.defaultMode,
  );
  const [stage, setStage] = React.useState<PipelineUiStage>("idle");
  const [stageError, setStageError] = React.useState<string | null>(null);
  const [uploadedSessionId, setUploadedSessionId] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      resetRecorder();
    };
  }, [resetRecorder]);

  function pickRandomPrompt() {
    const others = FREE_TALK_PROMPTS.filter((p) => p !== topic);
    const next = others[Math.floor(Math.random() * others.length)] ?? FREE_TALK_PROMPTS[0];
    setTopic(next);
  }

  async function uploadAndAnalyze(
    audioBlob: Blob,
    mimeType: string,
    durationSeconds: number,
    trimmedDurationSeconds: number,
    pauses: Array<{ start: number; end: number }>,
    pendingLocalId: string | null,
    metaOverride?: { topic?: string; campId?: string; targetSeconds?: number },
  ) {
    setStage("uploading");
    setStageError(null);

    try {
      const ext = getAudioFileExtension(mimeType);
      const formData = new FormData();
      formData.append("audio", audioBlob, `free-talk.${ext}`);
      formData.append(
        "metadata",
        JSON.stringify({
          campId: (metaOverride?.campId ?? campId) || null,
          exerciseType: "free_talk",
          topic: (metaOverride?.topic ?? topic).trim() || "1-Minute Free Talk",
          roundIndex: 0,
          targetSeconds: metaOverride?.targetSeconds ?? targetSeconds ?? null,
          durationSeconds,
          trimmedDurationSeconds,
          pauses,
        }),
      );

      const uploadRes = await fetch("/api/recordings/upload", {
        method: "POST",
        body: formData,
      });

      const uploadJson = (await uploadRes.json()) as {
        sessionId?: string;
        recordingId?: string;
        error?: string;
      };

      if (!uploadRes.ok || !uploadJson.recordingId || !uploadJson.sessionId) {
        throw new Error(uploadJson.error ?? "Failed to upload recording.");
      }

      const { sessionId, recordingId } = uploadJson;
      setUploadedSessionId(sessionId);

      // Remove local IndexedDB backup once safely stored on Supabase Storage (Architecture §5.1).
      if (pendingLocalId) {
        await deletePendingRecording(pendingLocalId);
      }

      // Trigger server-side staged analysis + poll status alongside it.
      setStage("transcribing");
      let pollingActive = true;
      const pollTimer = window.setInterval(async () => {
        if (!pollingActive) return;
        try {
          const pollRes = await fetch(`/api/analyze/${recordingId}`, { cache: "no-store" });
          if (!pollRes.ok) return;
          const pollData = (await pollRes.json()) as { status?: string };
          if (pollData.status === "analyzing") setStage("analyzing");
          else if (pollData.status === "transcribing") setStage("transcribing");
        } catch {
          // ignore transient poll errors
        }
      }, 1200);

      try {
        const analyzeRes = await fetch(`/api/analyze/${recordingId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: providerMode }),
        });

        const analyzeJson = (await analyzeRes.json()) as {
          error?: string;
          code?: string;
          gamification?: GamificationRewardSummary | null;
        };

        if (!analyzeRes.ok) {
          // Audio is already saved in Supabase! Let the user jump to the session page or retry.
          setStage("error");
          setStageError(analyzeJson.error ?? "AI evaluation failed.");
          toast.error(analyzeJson.error ?? "Evaluation failed — your audio is safely saved.");
          return;
        }

        setStage("done");
        if (analyzeJson.gamification) {
          useCelebrationStore.getState().triggerReward(analyzeJson.gamification);
        } else {
          toast.success("Evaluation ready!");
        }
        resetRecorder();
        router.refresh();
        router.push(`/sessions/${sessionId}`);
      } finally {
        pollingActive = false;
        window.clearInterval(pollTimer);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      setStage("error");
      setStageError(message);
      toast.error(message);
    }
  }

  async function handleSubmitCaptured(rec: CapturedRecording) {
    await uploadAndAnalyze(
      rec.blob,
      rec.mimeType,
      rec.durationSeconds,
      rec.trimmedDurationSeconds,
      rec.pauses,
      rec.pendingLocalId,
    );
  }

  async function handleRecoverPending(items: PendingRecordingItem[]) {
    if (items.length === 0) return;
    toast.info(`Syncing ${items.length} offline recording${items.length === 1 ? "" : "s"}…`);

    const result = await flushPendingRecordings(async (item) => {
      await uploadAndAnalyze(
        item.blob,
        item.mimeType,
        item.durationSeconds,
        item.trimmedDurationSeconds,
        item.pauses,
        item.id,
        {
          topic: item.topic,
          campId: item.campId,
          targetSeconds: item.targetSeconds,
        },
      );
    });

    if (result.uploadedIds.length > 0) {
      toast.success(`Synced ${result.uploadedIds.length} offline recording(s).`);
    }
  }

  const isBusy = stage === "uploading" || stage === "transcribing" || stage === "analyzing";
  const hasAnyProvider = configuredProviders.gemini || configuredProviders.groq;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="ember">Speaking Lab · Phase 4</Badge>
          <h1 className="font-display mt-2 text-[28px] font-bold leading-tight text-text sm:text-[32px]">
            Free Talk & Instant Evaluation
          </h1>
          <p className="mt-1 max-w-2xl text-[14px] text-text-muted">
            Record 1 minute of natural English speech to see your verbatim transcript with filler,
            pause, and grammar highlights plus full CAF metrics.
          </p>
        </div>

        <AiProviderSelector
          value={providerMode}
          onChange={setProviderMode}
          configured={configuredProviders}
          disabled={isBusy}
        />
      </div>

      {/* Warning if neither Gemini nor Groq API key is configured */}
      {!hasAnyProvider && (
        <Card className="flex items-start gap-3 border-warning/40 bg-warning-soft/50 p-4 text-[13px]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-text">Add an AI API key to run live evaluation</p>
            <p className="text-text-muted">
              Set <code className="font-mono text-text">GEMINI_API_KEY</code> and/or{" "}
              <code className="font-mono text-text">GROQ_API_KEY</code> in{" "}
              <code className="font-mono text-text">.env.local</code> and restart the dev server.
              You can still record and upload audio — it will stay saved so you can evaluate it
              anytime.
            </p>
          </div>
        </Card>
      )}

      {/* Setup controls: topic, duration, optional camp */}
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="free-talk-topic" className="text-[13px] font-semibold text-text">
            Speaking prompt or topic
          </label>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={pickRandomPrompt}
            disabled={isBusy}
            iconLeft={<Shuffle className="h-3.5 w-3.5" />}
          >
            Random prompt
          </Button>
        </div>

        <Input
          id="free-talk-topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="What would you like to talk about for 1 minute?"
          maxLength={300}
          disabled={isBusy}
        />

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-text-muted">Target length:</span>
            {DURATION_OPTIONS.map((opt) => {
              const selected = targetSeconds === opt.seconds;
              return (
                <button
                  key={opt.label}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setTargetSeconds(opt.seconds)}
                  className={cn(
                    "rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px] font-semibold transition-colors",
                    selected
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-bg-subtle text-text-muted hover:text-text",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {activeCamps.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="free-talk-camp" className="text-[12px] font-semibold text-text-muted">
                Link camp:
              </label>
              <select
                id="free-talk-camp"
                value={campId}
                onChange={(e) => setCampId(e.target.value)}
                disabled={isBusy}
                className="h-8 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 text-[12px] font-medium text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                <option value="">Free practice (no camp)</option>
                {activeCamps.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </Card>

      {/* Live Recorder */}
      <Recorder
        targetSeconds={targetSeconds}
        exerciseType="free_talk"
        topic={topic}
        campId={campId || undefined}
        onRecoverPending={(items) => void handleRecoverPending(items)}
        disabled={isBusy}
      />

      {/* Submit & staged progress bar */}
      {captured && !isBusy && (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-primary/35 bg-surface p-5">
          <div className="space-y-0.5">
            <p className="text-[15px] font-semibold text-text">Ready to evaluate your speaking</p>
            <p className="text-[13px] text-text-muted">
              Uploads privately, transcribes verbatim, and scores fluency, pauses, fillers, grammar,
              pronunciation, and structure.
            </p>
          </div>
          <Button
            type="button"
            size="lg"
            onClick={() => void handleSubmitCaptured(captured)}
            iconLeft={<Sparkles className="h-4 w-4" />}
          >
            Evaluate recording
          </Button>
        </Card>
      )}

      {/* Live staged pipeline card */}
      {isBusy && (
        <Card className="space-y-4 border-primary/40 bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
            <div>
              <p className="text-[15px] font-semibold text-text">
                {stage === "uploading" && "Uploading recording securely…"}
                {stage === "transcribing" && "Transcribing verbatim speech…"}
                {stage === "analyzing" && "Analyzing grammar, fillers, pauses & CAF metrics…"}
              </p>
              <p className="text-[12px] text-text-muted">
                Provider mode: {providerMode.toUpperCase()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { key: "uploading", label: "Uploading", icon: UploadCloud },
                { key: "transcribing", label: "Transcribing", icon: Mic },
                { key: "analyzing", label: "Analyzing", icon: Sparkles },
                { key: "done", label: "Done", icon: CheckCircle2 },
              ] as const
            ).map((step, idx) => {
              const order = { uploading: 0, transcribing: 1, analyzing: 2, done: 3 };
              const currentIdx = order[stage];
              const completed = idx < currentIdx;
              const active = idx === currentIdx;
              return (
                <div
                  key={step.key}
                  className={cn(
                    "flex items-center gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-[12px] font-semibold",
                    completed
                      ? "border-accent/40 bg-accent-soft text-accent"
                      : active
                        ? "border-primary/50 bg-primary-soft text-primary"
                        : "border-border bg-bg-subtle text-text-faint",
                  )}
                >
                  {completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : active ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-current opacity-40" aria-hidden="true" />
                  )}
                  <span className="truncate">{step.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Stage error with direct jump to saved session if upload already succeeded */}
      {stage === "error" && stageError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-danger/40 bg-danger-soft/50 p-4 text-[13px]">
          <div className="flex items-start gap-2.5 text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{stageError}</span>
          </div>
          {uploadedSessionId && (
            <Button asChild size="sm" variant="secondary">
              <Link href={`/sessions/${uploadedSessionId}`}>
                Open saved session
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </Card>
      )}

      {/* Recent evaluated sessions */}
      {recentSessions.length > 0 && (
        <section aria-label="Recent recordings" className="space-y-3">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Recent sessions
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentSessions.map((item) => (
              <Link
                key={item.id}
                href={`/sessions/${item.id}`}
                className="group flex flex-col justify-between rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="line-clamp-2 text-[14px] font-semibold text-text group-hover:text-primary">
                    {item.topic || "Free Talk Session"}
                  </p>
                  <Badge variant={item.status === "done" ? "green" : item.status === "failed" ? "danger" : "warning"}>
                    {item.status}
                  </Badge>
                </div>
                <div className="mt-3 flex items-center justify-between text-[12px] text-text-faint">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.localDate} · {item.durationSeconds}s
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
