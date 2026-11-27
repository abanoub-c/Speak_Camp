"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { playCountdownChime } from "@/components/practice/Countdown";
import { Recorder } from "@/components/practice/Recorder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { LEVEL_TEST_PARTS_META } from "@/features/level-test/content/forms";
import type { LevelTestSessionData } from "@/features/level-test/queries";
import { deletePendingRecording } from "@/lib/audio/idb-queue";
import { cn } from "@/lib/utils";
import { useRecorderStore, type CapturedRecording } from "@/stores/recorder-store";
import type { LevelTestItemRecord, LevelTestPartKey } from "@/types/domain";

interface LevelTestRunnerProps {
  data: LevelTestSessionData;
}

type RunnerScreen = "ready" | "item" | "finalizing";

type ItemBgStatus = "pending" | "uploading" | "uploaded" | "evaluating" | "done" | "skipped" | "failed";

function formatSec(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

export function LevelTestRunner({ data }: LevelTestRunnerProps) {
  const router = useRouter();
  const { test, items } = data;

  // Determine first incomplete item index (supports seamless resume!)
  const firstPendingIndex = React.useMemo(() => {
    const idx = items.findIndex((i) => i.status === "pending" || i.status === "failed");
    return idx === -1 ? items.length : idx;
  }, [items]);

  const isResuming = firstPendingIndex > 0 && firstPendingIndex < items.length;
  const allAlreadyRecorded = firstPendingIndex >= items.length;

  const [screen, setScreen] = React.useState<RunnerScreen>(
    allAlreadyRecorded ? "finalizing" : isResuming ? "item" : "ready",
  );
  const [currentIndex, setCurrentIndex] = React.useState<number>(
    Math.min(firstPendingIndex, Math.max(0, items.length - 1)),
  );

  // Live background status map for every item
  const [itemStatuses, setItemStatuses] = React.useState<Record<string, ItemBgStatus>>(() => {
    const map: Record<string, ItemBgStatus> = {};
    for (const item of items) {
      if (item.status === "done") map[item.id] = "done";
      else if (item.status === "skipped") map[item.id] = "skipped";
      else if (item.status === "uploaded" || item.status === "transcribing" || item.status === "analyzing") {
        map[item.id] = "uploaded";
      } else if (item.status === "failed") map[item.id] = "failed";
      else map[item.id] = "pending";
    }
    return map;
  });

  // Track in-flight background promises so Finalize can cleanly await them
  const pendingEvalPromisesRef = React.useRef<Map<string, Promise<void>>>(new Map());

  // Current item local UI state
  const currentItem: LevelTestItemRecord | undefined = items[currentIndex];
  const [capturedForCurrent, setCapturedForCurrent] = React.useState<CapturedRecording | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [scratchpad, setScratchpad] = React.useState("");

  // Prompt audio playback state (Parts 2, 3, 5)
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [audioLoading, setAudioLoading] = React.useState(false);
  const [audioPlaying, setAudioPlaying] = React.useState(false);
  const [playCount, setPlayCount] = React.useState(0);
  const [audioError, setAudioError] = React.useState<string | null>(null);

  // Prep countdown state
  const [prepRemaining, setPrepRemaining] = React.useState<number>(0);
  const [prepActive, setPrepActive] = React.useState(false);
  const [readyToRecord, setReadyToRecord] = React.useState(false);

  // Finalizing state
  const [finalizingError, setFinalizingError] = React.useState<string | null>(null);
  const [finalizingStage, setFinalizingStage] = React.useState<string>(
    "Finishing background speech evaluations…",
  );
  const finalizeStartedRef = React.useRef(false);

  // Distinct parts present in this test (5 for Full, 3 for Quick)
  const distinctParts = React.useMemo(() => {
    const seen = new Set<LevelTestPartKey>();
    const list: LevelTestPartKey[] = [];
    for (const item of items) {
      if (!seen.has(item.part_key)) {
        seen.add(item.part_key);
        list.push(item.part_key);
      }
    }
    return list;
  }, [items]);

  // Reset per-item controls whenever `currentIndex` changes
  React.useEffect(() => {
    if (!currentItem) return;
    useRecorderStore.getState().reset();
    setCapturedForCurrent(null);
    setScratchpad("");
    setPlayCount(0);
    setAudioPlaying(false);
    setAudioLoading(false);
    setAudioError(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const hasAudioPrompt = Boolean(currentItem.prompt_payload.audioKey && currentItem.prompt_payload.audioScript);
    const prepSec = currentItem.prompt_payload.prepSeconds ?? 0;

    if (hasAudioPrompt) {
      // Wait for user to play the prompt audio first (then auto-start prep or recording)
      setPrepRemaining(prepSec);
      setPrepActive(false);
      setReadyToRecord(false);
    } else if (prepSec > 0) {
      setPrepRemaining(prepSec);
      setPrepActive(true);
      setReadyToRecord(false);
    } else {
      setPrepRemaining(0);
      setPrepActive(false);
      setReadyToRecord(true);
    }
  }, [currentItem, screen]);

  // Prep countdown ticker
  React.useEffect(() => {
    if (!prepActive || prepRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setPrepRemaining((prev) => {
        if (prev <= 1) {
          setPrepActive(false);
          setReadyToRecord(true);
          playCountdownChime("start");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [prepActive, prepRemaining]);

  // Cleanup audio on unmount
  React.useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      useRecorderStore.getState().reset();
    };
  }, []);

  const handleAudioFinished = React.useCallback(() => {
    setAudioPlaying(false);
    setPlayCount((c) => c + 1);
    const prepSec = currentItem?.prompt_payload.prepSeconds ?? 0;
    if (prepSec > 0 && !readyToRecord) {
      setPrepRemaining(prepSec);
      setPrepActive(true);
    } else {
      setReadyToRecord(true);
      playCountdownChime("start");
    }
  }, [currentItem?.prompt_payload.prepSeconds, readyToRecord]);

  const speakWithBrowserFallback = React.useCallback(
    (script: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setAudioError("Audio playback is unavailable in this browser. Read the prompt and respond.");
        setReadyToRecord(true);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(script);
        utter.lang = "en-US";
        utter.rate = 0.96;
        utter.onstart = () => {
          setAudioLoading(false);
          setAudioPlaying(true);
        };
        utter.onend = () => {
          handleAudioFinished();
        };
        utter.onerror = () => {
          setAudioLoading(false);
          setAudioPlaying(false);
          setReadyToRecord(true);
        };
        window.speechSynthesis.speak(utter);
      } catch {
        setAudioLoading(false);
        setReadyToRecord(true);
      }
    },
    [handleAudioFinished],
  );

  const handlePlayPromptAudio = React.useCallback(async () => {
    if (!currentItem?.prompt_payload.audioKey || !currentItem.prompt_payload.audioScript) return;
    const maxPlays = (currentItem.prompt_payload.maxReplays ?? 1) + 1;
    if (playCount >= maxPlays) return;

    setAudioError(null);
    setAudioLoading(true);

    const url = `/api/level-test/prompt-audio?formId=${encodeURIComponent(
      test.form_id,
    )}&key=${encodeURIComponent(currentItem.prompt_payload.audioKey)}`;

    try {
      const res = await fetch(url);
      if (!res.ok) {
        // Fallback to browser SpeechSynthesis cleanly if TTS provider isn't configured
        speakWithBrowserFallback(currentItem.prompt_payload.audioScript);
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);

      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(objUrl);
      audioRef.current = audio;

      audio.onended = () => {
        URL.revokeObjectURL(objUrl);
        handleAudioFinished();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(objUrl);
        speakWithBrowserFallback(currentItem.prompt_payload.audioScript ?? "");
      };

      setAudioLoading(false);
      setAudioPlaying(true);
      await audio.play();
    } catch {
      speakWithBrowserFallback(currentItem.prompt_payload.audioScript);
    }
  }, [currentItem, playCount, test.form_id, handleAudioFinished, speakWithBrowserFallback]);

  const triggerBackgroundEvaluation = React.useCallback(
    (itemId: string) => {
      setItemStatuses((prev) => ({ ...prev, [itemId]: "evaluating" }));
      const promise = (async () => {
        try {
          const res = await fetch(`/api/level-test/${test.id}/items/${itemId}/evaluate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          });
          if (!res.ok) {
            setItemStatuses((prev) => ({ ...prev, [itemId]: "failed" }));
            return;
          }
          setItemStatuses((prev) => ({ ...prev, [itemId]: "done" }));
        } catch {
          setItemStatuses((prev) => ({ ...prev, [itemId]: "failed" }));
        } finally {
          pendingEvalPromisesRef.current.delete(itemId);
        }
      })();
      pendingEvalPromisesRef.current.set(itemId, promise);
    },
    [test.id],
  );

  const advanceToNext = React.useCallback(() => {
    if (currentIndex + 1 < items.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setScreen("finalizing");
    }
  }, [currentIndex, items.length]);

  const handleSubmitCurrent = React.useCallback(async () => {
    if (!currentItem || !capturedForCurrent || isSubmitting) return;
    setIsSubmitting(true);
    setItemStatuses((prev) => ({ ...prev, [currentItem.id]: "uploading" }));

    try {
      const formData = new FormData();
      const ext = capturedForCurrent.mimeType.includes("mp4") ? "m4a" : "webm";
      formData.append(
        "audio",
        new File([capturedForCurrent.blob], `item-${currentItem.id}.${ext}`, {
          type: capturedForCurrent.mimeType,
        }),
      );
      formData.append(
        "metadata",
        JSON.stringify({
          durationSeconds: Math.max(
            0.5,
            capturedForCurrent.trimmedDurationSeconds || capturedForCurrent.durationSeconds || 1,
          ),
          pauses: capturedForCurrent.pauses,
        }),
      );

      const uploadRes = await fetch(
        `/api/level-test/${test.id}/items/${currentItem.id}/upload`,
        {
          method: "POST",
          body: formData,
        },
      );

      if (!uploadRes.ok) {
        const body = (await uploadRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Could not upload your recording.");
      }

      if (capturedForCurrent.pendingLocalId) {
        void deletePendingRecording(capturedForCurrent.pendingLocalId).catch(() => undefined);
      }

      setItemStatuses((prev) => ({ ...prev, [currentItem.id]: "uploaded" }));
      // Kick off evaluation asynchronously so the user moves to the next question with zero waiting!
      triggerBackgroundEvaluation(currentItem.id);
      advanceToNext();
    } catch (err) {
      setItemStatuses((prev) => ({ ...prev, [currentItem.id]: "failed" }));
      toast.error(err instanceof Error ? err.message : "Upload failed. Please retry.");
    } finally {
      setIsSubmitting(false);
    }
  }, [currentItem, capturedForCurrent, isSubmitting, test.id, triggerBackgroundEvaluation, advanceToNext]);

  const handleSkipItem = React.useCallback(async () => {
    if (!currentItem || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await fetch(`/api/level-test/${test.id}/items/${currentItem.id}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skip: true }),
      });
      setItemStatuses((prev) => ({ ...prev, [currentItem.id]: "skipped" }));
      advanceToNext();
    } catch {
      toast.error("Could not skip item.");
    } finally {
      setIsSubmitting(false);
    }
  }, [currentItem, isSubmitting, test.id, advanceToNext]);

  const runFinalization = React.useCallback(async () => {
    setFinalizingError(null);
    setFinalizingStage("Finishing remaining speech evaluations…");

    // Await any in-flight background item evaluations first
    const inFlight = Array.from(pendingEvalPromisesRef.current.values());
    if (inFlight.length > 0) {
      await Promise.allSettled(inFlight);
    }

    setFinalizingStage("Calculating CEFR level, world benchmarks & coaching roadmap…");

    try {
      const res = await fetch(`/api/level-test/${test.id}/finalize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error || "Could not finalize your Level Test.");
      }

      toast.success("Your Verified Speaking Level Report is ready!");
      router.replace(`/level-test/${test.id}`);
      router.refresh();
    } catch (err) {
      setFinalizingError(
        err instanceof Error ? err.message : "Something went wrong while calculating your level.",
      );
    }
  }, [test.id, router]);

  React.useEffect(() => {
    if (screen === "finalizing" && !finalizeStartedRef.current) {
      finalizeStartedRef.current = true;
      void runFinalization();
    }
  }, [screen, runFinalization]);

  const scoredCount = Object.values(itemStatuses).filter(
    (s) => s === "done" || s === "skipped",
  ).length;
  const completedRecordingCount = Object.values(itemStatuses).filter((s) =>
    ["uploaded", "evaluating", "done", "skipped"].includes(s),
  ).length;
  const progressPct = items.length > 0 ? Math.round((completedRecordingCount / items.length) * 100) : 0;

  // ============================================================================
  // SCREEN 1 — Pre-Flight Ready / Audio Check
  // ============================================================================
  if (screen === "ready") {
    return (
      <div className="flex flex-1 flex-col justify-between gap-6 py-2">
        <div className="flex items-center justify-between">
          <Link
            href="/level-test"
            className="inline-flex items-center gap-2 text-[14px] font-medium text-text-muted hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Level Test
          </Link>
          <Badge variant="default">
            {test.mode === "full" ? "Full Verified Test · 5 Parts" : "Quick Check · 3 Parts"}
          </Badge>
        </div>

        <Card variant="hero" className="p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-[12px] font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              CEFR Speaking Proficiency Assessment
            </div>
            <h1 className="font-display text-[28px] sm:text-[34px] font-bold leading-tight text-text">
              Before we start, check your space
            </h1>
            <p className="max-w-2xl text-[15px] text-text-muted">
              Find a quiet spot and wear headphones if you have them. Each part uploads and scores
              in the background as you go, so your verified level and world benchmarks appear right
              after the final task.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {distinctParts.map((pk, idx) => {
              const meta = LEVEL_TEST_PARTS_META[pk];
              return (
                <div
                  key={pk}
                  className="rounded-[var(--radius-md)] border border-border bg-surface-2/70 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[12px] font-semibold text-primary">
                    <span>Part {idx + 1}</span>
                    <span className="text-text-faint">{meta.estimatedLabel}</span>
                  </div>
                  <div className="text-[15px] font-semibold text-text">{meta.shortTitle}</div>
                  <p className="text-[12.5px] leading-relaxed text-text-muted">
                    {meta.skillTested}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-accent-soft text-accent">
                <Headphones className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[14px] font-semibold text-text">Quick audio check</div>
                <div className="text-[12.5px] text-text-muted">
                  Confirm you can hear a chime before starting the listening parts.
                </div>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                playCountdownChime("finish");
                toast.success("Audio chime played! Ready to go.");
              }}
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Test sound
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <Button variant="ghost" asChild>
              <Link href="/level-test">Cancel</Link>
            </Button>
            <Button size="xl" onClick={() => setScreen("item")}>
              <Mic className="h-5 w-5" aria-hidden="true" />
              Begin Level Test
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // ============================================================================
  // SCREEN 3 — Finalizing & Computing CEFR Benchmarks
  // ============================================================================
  if (screen === "finalizing") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-10">
        <Card variant="hero" className="w-full max-w-xl p-6 sm:p-8 space-y-6 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary-soft text-primary">
            {finalizingError ? (
              <AlertCircle className="h-8 w-8 text-danger" aria-hidden="true" />
            ) : (
              <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-[26px] font-bold text-text">
              {finalizingError ? "Almost there — let's retry scoring" : "Scoring your English level"}
            </h1>
            <p className="text-[14px] text-text-muted">
              {finalizingError ?? finalizingStage}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
            {distinctParts.map((pk, idx) => {
              const partItems = items.filter((i) => i.part_key === pk);
              const allDone = partItems.every(
                (i) => itemStatuses[i.id] === "done" || itemStatuses[i.id] === "skipped",
              );
              const meta = LEVEL_TEST_PARTS_META[pk];
              return (
                <div
                  key={pk}
                  className="flex items-center justify-between rounded-[var(--radius-md)] border border-border bg-surface-2/60 px-3.5 py-2.5 text-[13px]"
                >
                  <span className="font-medium text-text">
                    {idx + 1}. {meta.shortTitle}
                  </span>
                  {allDone ? (
                    <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>

          {finalizingError && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button variant="secondary" asChild>
                <Link href="/level-test">Back to Hub</Link>
              </Button>
              <Button
                onClick={() => {
                  void runFinalization();
                }}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Retry Final Calculation
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // ============================================================================
  // SCREEN 2 — Active Item Focus View
  // ============================================================================
  if (!currentItem) return null;

  const partMeta = LEVEL_TEST_PARTS_META[currentItem.part_key];
  const prompt = currentItem.prompt_payload;
  const hasAudioPrompt = Boolean(prompt.audioKey && prompt.audioScript);
  const maxPlays = (prompt.maxReplays ?? 1) + 1;
  const replaysLeft = Math.max(0, maxPlays - playCount);
  const hidePromptText = Boolean(prompt.hideTextDuringAudio);

  return (
    <div className="flex flex-1 flex-col gap-5 py-1">
      {/* Top Focus Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/level-test"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Save &amp; exit
        </Link>

        <div className="flex items-center gap-2">
          <Badge variant="default" className="font-mono text-[12px]">
            Item {currentIndex + 1} / {items.length}
          </Badge>
          {scoredCount > 0 && (
            <Badge variant="green" className="hidden sm:inline-flex gap-1">
              <Check className="h-3 w-3" aria-hidden="true" />
              Scored {scoredCount}/{items.length}
            </Badge>
          )}
        </div>
      </div>

      {/* Part Stepper & Overall Progress */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {distinctParts.map((pk, idx) => {
            const partItems = items.filter((i) => i.part_key === pk);
            const isCurrent = pk === currentItem.part_key;
            const isDone = partItems.every((i) =>
              ["uploaded", "evaluating", "done", "skipped"].includes(itemStatuses[i.id] ?? "pending"),
            );
            return (
              <div
                key={pk}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors",
                  isCurrent
                    ? "border-primary bg-primary-soft text-primary"
                    : isDone
                      ? "border-accent/40 bg-accent-soft text-accent"
                      : "border-border bg-surface text-text-muted",
                )}
              >
                {isDone && !isCurrent ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <span>{idx + 1}</span>
                )}
                <span>{LEVEL_TEST_PARTS_META[pk].shortTitle}</span>
              </div>
            );
          })}
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-ring-track">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${Math.max(4, progressPct)}%` }}
          />
        </div>
      </div>

      {/* Main Prompt Card */}
      <Card className="p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-primary">
              {partMeta.title}
            </div>
            <h2 className="font-display text-[22px] sm:text-[24px] font-bold text-text">
              {prompt.title}
            </h2>
            <p className="text-[14px] text-text-muted">{prompt.instruction}</p>
          </div>
          <Badge variant="default" className="shrink-0 gap-1 font-mono text-[12px]">
            <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Target {formatSec(prompt.recordSeconds)}
          </Badge>
        </div>

        {/* Prompt Audio Player (Parts 2, 3, 5) */}
        {hasAudioPrompt && (
          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  disabled={audioLoading || audioPlaying || replaysLeft <= 0}
                  onClick={() => void handlePlayPromptAudio()}
                >
                  {audioLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : audioPlaying ? (
                    <Volume2 className="h-4 w-4 animate-pulse" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  {audioLoading
                    ? "Loading audio…"
                    : audioPlaying
                      ? "Listening…"
                      : playCount === 0
                        ? "Play Audio Prompt"
                        : `Replay (${replaysLeft} left)`}
                </Button>
                <div className="text-[13px] text-text-muted">
                  {playCount === 0
                    ? "Press play and listen carefully."
                    : replaysLeft > 0
                      ? "Audio finished. You may replay once or start speaking."
                      : "All listens used — record your response below."}
                </div>
              </div>
            </div>
            {audioError && <p className="text-[13px] text-warning">{audioError}</p>}
          </div>
        )}

        {/* Visible Text / Passage / Cue Card */}
        {(!hidePromptText || currentItem.part_key === "listen_summarize") && (
          <div className="rounded-[var(--radius-md)] border border-border bg-surface-2/60 p-4 sm:p-5 space-y-3">
            <p className="whitespace-pre-line text-[16px] sm:text-[17px] leading-[1.7] font-medium text-text">
              {prompt.promptText}
            </p>
            {prompt.bulletPoints && prompt.bulletPoints.length > 0 && (
              <ul className="space-y-2 pt-1 text-[14.5px] text-text-muted">
                {prompt.bulletPoints.map((bullet, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft font-display text-[11px] font-bold text-primary">
                      {i + 1}
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Optional Scratchpad Notes for Part 4 Long Turn */}
        {currentItem.part_key === "long_turn" && (
          <div className="space-y-1.5">
            <label
              htmlFor="level-test-scratchpad"
              className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-faint"
            >
              Optional Prep Notes (not scored)
            </label>
            <Textarea
              id="level-test-scratchpad"
              value={scratchpad}
              onChange={(e) => setScratchpad(e.target.value)}
              placeholder="Jot down 3–4 quick keywords while preparing…"
              rows={2}
              className="resize-none bg-bg-subtle text-[14px]"
            />
          </div>
        )}

        {/* Prep Countdown Banner */}
        {prepActive && prepRemaining > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-warning/40 bg-warning-soft px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[22px] font-bold text-warning">
                {formatSec(prepRemaining)}
              </span>
              <span className="text-[14px] font-medium text-text">
                Preparation time — organize your answer, then start speaking.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setPrepActive(false);
                setPrepRemaining(0);
                setReadyToRecord(true);
              }}
            >
              Skip prep &amp; record now
            </Button>
          </div>
        )}

        {/* Recorder Area */}
        <div className="space-y-3">
          {!readyToRecord && hasAudioPrompt && playCount === 0 && (
            <div className="rounded-[var(--radius-md)] border border-dashed border-border bg-bg-subtle/60 p-4 text-center text-[13.5px] text-text-muted">
              Play the audio prompt above to unlock the microphone.
            </div>
          )}

          <Recorder
            key={currentItem.id}
            targetSeconds={prompt.recordSeconds}
            autoStopAtTarget
            exerciseType={currentItem.part_key === "read_aloud" ? "read_aloud" : "free_talk"}
            topic={`Level Test: ${prompt.title}`}
            disabled={(!readyToRecord && hasAudioPrompt && playCount === 0) || isSubmitting}
            onRecordingComplete={(rec) => {
              setPrepActive(false);
              setReadyToRecord(true);
              setCapturedForCurrent(rec);
            }}
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isSubmitting}
            onClick={() => void handleSkipItem()}
            className="text-text-muted hover:text-text"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            Skip this item
          </Button>

          <Button
            type="button"
            size="lg"
            disabled={!capturedForCurrent || isSubmitting}
            onClick={() => void handleSubmitCurrent()}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving recording…
              </>
            ) : currentIndex + 1 < items.length ? (
              <>
                Save &amp; Continue
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            ) : (
              <>
                Finish &amp; See My Level
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </Card>
    </div>
  );
}
