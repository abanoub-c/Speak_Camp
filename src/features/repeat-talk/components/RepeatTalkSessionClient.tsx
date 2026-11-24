"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Captions,
  CheckCircle2,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Shuffle,
  SkipForward,
  Sparkles,
  Square,
  Tent,
  Volume2,
  X,
} from "lucide-react";
import { Countdown, playCountdownChime } from "@/components/practice/Countdown";
import { RoundStepper, formatPatternMinutes } from "@/components/practice/RoundStepper";
import { Badge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { AiProviderSelector } from "@/features/evaluation/components/AiProviderSelector";
import { deletePendingRecording, savePendingRecording } from "@/lib/audio/idb-queue";
import {
  createLiveAudioCapture,
  getAudioFileExtension,
  listAudioInputDevices,
  normalizeAudioMimeType,
  type AudioInputDevice,
  type LiveAudioCapture,
} from "@/lib/audio/recorder";
import { analyzeAudioBlobWithVad } from "@/lib/audio/vad";
import { cn } from "@/lib/utils";
import type { AiProviderMode, PauseSegment } from "@/types/domain";
import { useCelebrationStore } from "@/stores/celebration-store";
import { finalizeRepeatTalkSessionAction, updateRepeatTalkTopicAction } from "../actions";
import {
  createLiveCaptionsController,
  isLiveCaptionsSupported,
  type LiveCaptionsController,
} from "../lib/live-captions";
import { formatPatternSlash, patternMinutesToSeconds } from "../lib/patterns";
import type { FocusSessionBundle } from "../queries";

const MIC_STORAGE_KEY = "speakcamp_mic_device_id";

type FocusPhase = "setup" | "prep" | "recording" | "finalizing_round" | "break" | "processing";

type RoundUploadStage =
  | "pending"
  | "uploading"
  | "transcribing"
  | "analyzing"
  | "done"
  | "failed";

interface LocalRoundArtifact {
  roundIndex: number;
  targetSeconds: number;
  blob: Blob;
  mimeType: string;
  durationSeconds: number;
  trimmedDurationSeconds: number;
  pauses: PauseSegment[];
  pendingLocalId: string | null;
}

interface RoundJobState {
  roundIndex: number;
  targetSeconds: number;
  recordingId: string | null;
  stage: RoundUploadStage;
  wpm: number | null;
  durationSeconds: number | null;
  error: string | null;
  artifact?: LocalRoundArtifact;
}

export interface RepeatTalkSessionClientProps {
  bundle: FocusSessionBundle;
  initialPrepSeconds: number;
  initialProviderMode?: AiProviderMode;
}

export function RepeatTalkSessionClient({
  bundle,
  initialPrepSeconds,
  initialProviderMode,
}: RepeatTalkSessionClientProps) {
  const router = useRouter();
  const { session, category, categoryTopics, camp, aiProviders, retestBaseline } = bundle;

  const pattern = React.useMemo(
    () => (Array.isArray(session.pattern) && session.pattern.length >= 2 ? session.pattern : [4, 3, 2]),
    [session.pattern],
  );

  // Build initial round jobs from any already-uploaded recordings (resumable after refresh!)
  const initialJobs = React.useMemo<RoundJobState[]>(() => {
    const recByRound = new Map(bundle.recordings.map((r) => [r.round_index, r]));
    return pattern.map((mins, idx) => {
      const existing = recByRound.get(idx);
      const targetSeconds = patternMinutesToSeconds(mins);
      if (!existing) {
        return {
          roundIndex: idx,
          targetSeconds,
          recordingId: null,
          stage: "pending",
          wpm: null,
          durationSeconds: null,
          error: null,
        };
      }
      const mappedStage: RoundUploadStage =
        existing.status === "done"
          ? "done"
          : existing.status === "failed"
            ? "failed"
            : existing.status === "analyzing"
              ? "analyzing"
              : "transcribing";
      const existingWordCount = existing.analysis?.meta.wordCount ?? 0;
      const existingDur = existing.analysis?.meta.trimmedDurationSec ?? existing.duration_seconds;
      const estWpm =
        existing.status === "done" && existingWordCount > 0 && existingDur > 0
          ? Math.round((existingWordCount / existingDur) * 60)
          : null;

      return {
        roundIndex: idx,
        targetSeconds: existing.target_seconds ?? targetSeconds,
        recordingId: existing.id,
        stage: mappedStage,
        wpm: estWpm,
        durationSeconds: existing.duration_seconds,
        error: existing.error_message,
      };
    });
  }, [bundle.recordings, pattern]);

  // Determine starting phase & round index if resuming a partially completed session
  const firstPendingIdx = initialJobs.findIndex((j) => j.stage === "pending");
  const initialPhase: FocusPhase =
    firstPendingIdx === -1
      ? "processing"
      : firstPendingIdx === 0
        ? "setup"
        : "break";

  const [phase, setPhase] = React.useState<FocusPhase>(initialPhase);
  const [currentRoundIdx, setCurrentRoundIdx] = React.useState<number>(
    firstPendingIdx === -1 ? pattern.length - 1 : firstPendingIdx,
  );
  const [jobs, setJobs] = React.useState<RoundJobState[]>(initialJobs);

  const [topic, setTopic] = React.useState(session.topic);
  const [prepSeconds, setPrepSeconds] = React.useState(initialPrepSeconds);
  const [prepRemaining, setPrepRemaining] = React.useState(initialPrepSeconds);
  const [scratchpad, setScratchpad] = React.useState("");

  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(
    initialProviderMode ?? aiProviders.defaultMode,
  );
  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [captionsSupported, setCaptionsSupported] = React.useState(false);
  const [captionsEnabled, setCaptionsEnabled] = React.useState(true);
  const [liveFinalText, setLiveFinalText] = React.useState("");
  const [liveInterimText, setLiveInterimText] = React.useState("");

  // Mic state
  const [devices, setDevices] = React.useState<AudioInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = React.useState("");
  const [rawMode, setRawMode] = React.useState(false);
  const [micError, setMicError] = React.useState<string | null>(null);
  const [noSoundWarning, setNoSoundWarning] = React.useState(false);
  const [inputLevel, setInputLevel] = React.useState(0);

  // Active recording clock
  const [isPaused, setIsPaused] = React.useState(false);
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [exitDialogOpen, setExitDialogOpen] = React.useState(false);
  const [finalizingSession, setFinalizingSession] = React.useState(false);
  const [finalizeError, setFinalizeError] = React.useState<string | null>(null);

  // Refs for live audio capture & loops
  const captureRef = React.useRef<LiveAudioCapture | null>(null);
  const captionsRef = React.useRef<LiveCaptionsController | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const rmsHistoryRef = React.useRef<number[]>([]);
  const peakRmsRef = React.useRef<number>(0);
  const framePeakRef = React.useRef<number>(0);
  const rafRef = React.useRef<number | null>(null);
  const rmsIntervalRef = React.useRef<number | null>(null);
  const timerIntervalRef = React.useRef<number | null>(null);
  const accumulatedMsRef = React.useRef<number>(0);
  const segmentStartRef = React.useRef<number>(0);
  const warned10sRef = React.useRef<boolean>(false);
  const autoStoppedRef = React.useRef<boolean>(false);
  const activeRoundRef = React.useRef<number>(currentRoundIdx);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const waveformBufferRef = React.useRef<Float32Array<ArrayBuffer>>(
    new Float32Array(new ArrayBuffer(1024 * 4)),
  );
  const barHistoryRef = React.useRef<number[]>([]);
  const finalizedTriggeredRef = React.useRef<boolean>(false);
  // Serializes AI analysis calls across rounds so concurrent bursts don't hit free-tier RPM/TPM limits.
  const analysisQueueRef = React.useRef<Promise<void>>(Promise.resolve());

  React.useEffect(() => {
    setCaptionsSupported(isLiveCaptionsSupported());
    void listAudioInputDevices().then(setDevices);
    try {
      const saved = window.localStorage.getItem(MIC_STORAGE_KEY);
      if (saved) setSelectedDeviceId(saved);
    } catch {
      // ignore
    }
  }, []);

  const stopLiveLoops = React.useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (rmsIntervalRef.current !== null) {
      window.clearInterval(rmsIntervalRef.current);
      rmsIntervalRef.current = null;
    }
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  // Cleanup mic & captions on unmount
  React.useEffect(() => {
    return () => {
      stopLiveLoops();
      captionsRef.current?.stop();
      const capture = captureRef.current;
      if (capture) {
        if (capture.mediaRecorder.state !== "inactive") {
          try {
            capture.mediaRecorder.stop();
          } catch {
            // ignore
          }
        }
        capture.cleanup();
        captureRef.current = null;
      }
    };
  }, [stopLiveLoops]);

  const drawWaveform = React.useCallback((rmsLevel: number, active: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const cssWidth = canvas.clientWidth || 480;
    const cssHeight = canvas.clientHeight || 80;
    if (
      canvas.width !== Math.round(cssWidth * dpr) ||
      canvas.height !== Math.round(cssHeight * dpr)
    ) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const styles = getComputedStyle(canvas);
    const primaryColor = styles.getPropertyValue("--primary").trim() || "currentColor";
    const borderColor = styles.getPropertyValue("--border").trim() || "currentColor";
    const mutedColor = styles.getPropertyValue("--text-faint").trim() || "currentColor";

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cssHeight / 2);
    ctx.lineTo(cssWidth, cssHeight / 2);
    ctx.stroke();

    const barWidth = 4;
    const barGap = 3;
    const maxBars = Math.max(16, Math.floor(cssWidth / (barWidth + barGap)));

    if (active) {
      const normalized =
        rmsLevel > 0.0005 ? Math.min(1, Math.pow(Math.min(1, rmsLevel * 10), 0.62)) : 0;
      barHistoryRef.current.push(normalized);
      if (barHistoryRef.current.length > maxBars) {
        barHistoryRef.current.shift();
      }
    }

    const bars = barHistoryRef.current;
    const startX = cssWidth - bars.length * (barWidth + barGap);
    for (let i = 0; i < bars.length; i++) {
      const amp = bars[i] ?? 0;
      const barH = Math.max(4, amp * (cssHeight - 12));
      const x = startX + i * (barWidth + barGap);
      const y = (cssHeight - barH) / 2;
      ctx.fillStyle = active ? primaryColor : mutedColor;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 2);
      ctx.fill();
    }

    ctx.restore();
  }, []);

  const updateJob = React.useCallback(
    (roundIndex: number, patch: Partial<RoundJobState>) => {
      setJobs((prev) =>
        prev.map((j) => (j.roundIndex === roundIndex ? { ...j, ...patch } : j)),
      );
    },
    [],
  );

  // Background upload + staged AI evaluation for a single completed round
  const runRoundUploadAndAnalyze = React.useCallback(
    async (
      roundIndex: number,
      artifact: LocalRoundArtifact | undefined,
      existingRecordingId: string | null,
      modeOverride?: AiProviderMode,
    ) => {
      const chosenMode = modeOverride ?? providerMode;
      let recordingId = existingRecordingId;

      try {
        if (!recordingId) {
          if (!artifact) {
            throw new Error("Audio artifact is missing for retry.");
          }
          updateJob(roundIndex, { stage: "uploading", error: null, artifact });

          const ext = getAudioFileExtension(artifact.mimeType);
          const formData = new FormData();
          formData.append("audio", artifact.blob, `repeat-talk-r${roundIndex + 1}.${ext}`);
          formData.append(
            "metadata",
            JSON.stringify({
              sessionId: session.id,
              campId: session.camp_id,
              categoryId: session.category_id,
              pattern,
              exerciseType: "repeat_talk",
              topic,
              roundIndex,
              targetSeconds: artifact.targetSeconds,
              durationSeconds: artifact.durationSeconds,
              trimmedDurationSeconds: artifact.trimmedDurationSeconds,
              pauses: artifact.pauses,
            }),
          );

          const uploadRes = await fetch("/api/recordings/upload", {
            method: "POST",
            body: formData,
          });
          const uploadJson = (await uploadRes.json()) as {
            recordingId?: string;
            error?: string;
          };

          if (!uploadRes.ok || !uploadJson.recordingId) {
            throw new Error(uploadJson.error ?? "Upload failed.");
          }

          recordingId = uploadJson.recordingId;
          updateJob(roundIndex, {
            recordingId,
            stage: "transcribing",
            durationSeconds: artifact.durationSeconds,
          });

          if (artifact.pendingLocalId) {
            await deletePendingRecording(artifact.pendingLocalId);
          }
        } else {
          updateJob(roundIndex, { stage: "transcribing", error: null });
        }

        const targetRecordingId = recordingId;

        // Queue server-side AI evaluation one round at a time to avoid rate-limit bursts.
        const queuedTask = analysisQueueRef.current
          .catch(() => undefined)
          .then(async () => {
            updateJob(roundIndex, { stage: "transcribing", error: null });

            let polling = true;
            const pollTimer = window.setInterval(async () => {
              if (!polling || !targetRecordingId) return;
              try {
                const pollRes = await fetch(`/api/analyze/${targetRecordingId}`, {
                  cache: "no-store",
                });
                if (!pollRes.ok) return;
                const pollData = (await pollRes.json()) as { status?: string };
                if (pollData.status === "analyzing") {
                  updateJob(roundIndex, { stage: "analyzing" });
                }
              } catch {
                // ignore transient poll error
              }
            }, 1400);

            try {
              const analyzeRes = await fetch(`/api/analyze/${targetRecordingId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ provider: chosenMode }),
              });
              const analyzeJson = (await analyzeRes.json()) as {
                error?: string;
                metrics?: { wpm?: number };
              };

              if (!analyzeRes.ok) {
                throw new Error(analyzeJson.error ?? "AI evaluation failed.");
              }

              updateJob(roundIndex, {
                stage: "done",
                wpm:
                  typeof analyzeJson.metrics?.wpm === "number"
                    ? Math.round(analyzeJson.metrics.wpm)
                    : null,
                error: null,
              });
            } catch (err) {
              const msg = err instanceof Error ? err.message : "Round evaluation failed.";
              updateJob(roundIndex, { stage: "failed", error: msg });
            } finally {
              polling = false;
              window.clearInterval(pollTimer);
              // Brief breather between rounds to stay comfortably under RPM/TPM limits.
              await new Promise((r) => window.setTimeout(r, 600));
            }
          });

        analysisQueueRef.current = queuedTask;
        await queuedTask;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Round evaluation failed.";
        updateJob(roundIndex, { stage: "failed", error: msg });
      }
    },
    [pattern, providerMode, session.camp_id, session.category_id, session.id, topic, updateJob],
  );

  // Stop the active recording round
  const stopCurrentRound = React.useCallback(() => {
    const capture = captureRef.current;
    if (!capture || capture.mediaRecorder.state === "inactive") return;

    stopLiveLoops();
    captionsRef.current?.stop();
    if (capture.mediaRecorder.state === "recording") {
      accumulatedMsRef.current += performance.now() - segmentStartRef.current;
      setElapsedMs(accumulatedMsRef.current);
    }
    setInputLevel(0);
    setIsPaused(false);
    setPhase("finalizing_round");
    if (soundEnabled) playCountdownChime("finish");

    try {
      capture.mediaRecorder.requestData();
    } catch {
      // ignore
    }
    capture.mediaRecorder.stop();
  }, [soundEnabled, stopLiveLoops]);

  const startLiveLoops = React.useCallback(
    (capture: LiveAudioCapture, targetSeconds: number) => {
      stopLiveLoops();
      segmentStartRef.current = performance.now();

      rmsIntervalRef.current = window.setInterval(() => {
        const rms = capture.getWaveformSamples(waveformBufferRef.current);
        rmsHistoryRef.current.push(rms);
        if (rms > peakRmsRef.current) peakRmsRef.current = rms;
        if (rms > framePeakRef.current) framePeakRef.current = rms;
      }, 20);

      timerIntervalRef.current = window.setInterval(() => {
        const nowElapsed = accumulatedMsRef.current + (performance.now() - segmentStartRef.current);
        setElapsedMs(nowElapsed);

        if (nowElapsed >= 2500 && (peakRmsRef.current < 0.0005 || capture.isTrackMuted())) {
          setNoSoundWarning(true);
        } else if (peakRmsRef.current >= 0.001) {
          setNoSoundWarning(false);
        }

        const remainingSec = targetSeconds - nowElapsed / 1000;
        if (remainingSec <= 10 && remainingSec > 0 && !warned10sRef.current) {
          warned10sRef.current = true;
          if (soundEnabled) playCountdownChime("warning");
        }

        if (nowElapsed >= targetSeconds * 1000 && !autoStoppedRef.current) {
          autoStoppedRef.current = true;
          stopCurrentRound();
        }
      }, 100);

      let frameSkip = 0;
      const renderFrame = () => {
        const rms = capture.getWaveformSamples(waveformBufferRef.current);
        if (rms > peakRmsRef.current) peakRmsRef.current = rms;
        if (rms > framePeakRef.current) framePeakRef.current = rms;

        const scaled = Math.min(1, Math.pow(Math.min(1, rms * 10), 0.65));
        setInputLevel(scaled);
        frameSkip = (frameSkip + 1) % 3;
        if (frameSkip === 0) {
          drawWaveform(framePeakRef.current, true);
          framePeakRef.current = 0;
        }
        rafRef.current = requestAnimationFrame(renderFrame);
      };
      rafRef.current = requestAnimationFrame(renderFrame);
    },
    [drawWaveform, soundEnabled, stopCurrentRound, stopLiveLoops],
  );

  // Start recording for a given round index
  const startRound = React.useCallback(
    async (roundIdx: number) => {
      const targetSeconds = patternMinutesToSeconds(pattern[roundIdx] ?? 2);
      activeRoundRef.current = roundIdx;
      setCurrentRoundIdx(roundIdx);
      setMicError(null);
      setNoSoundWarning(false);
      setIsPaused(false);
      setElapsedMs(0);
      setLiveFinalText("");
      setLiveInterimText("");
      accumulatedMsRef.current = 0;
      peakRmsRef.current = 0;
      framePeakRef.current = 0;
      warned10sRef.current = false;
      autoStoppedRef.current = false;
      chunksRef.current = [];
      rmsHistoryRef.current = [];
      barHistoryRef.current = [];

      // Persist updated topic if user changed it before Round 1
      if (roundIdx === 0 && topic.trim() !== session.topic.trim() && topic.trim().length > 0) {
        void updateRepeatTalkTopicAction({ sessionId: session.id, topic: topic.trim() });
      }

      try {
        const capture = await createLiveAudioCapture({
          deviceId: selectedDeviceId || undefined,
          rawMode,
        });
        captureRef.current = capture;
        void listAudioInputDevices().then(setDevices);

        capture.mediaRecorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };

        capture.mediaRecorder.onstop = async () => {
          const durationSeconds = Math.max(0.5, Math.round(accumulatedMsRef.current) / 1000);
          const playbackMime = capture.mimeType || "audio/webm";
          const uploadMime = normalizeAudioMimeType(playbackMime);
          const blob = new Blob(chunksRef.current, { type: playbackMime });
          capture.cleanup();
          captureRef.current = null;

          const vad = await analyzeAudioBlobWithVad(
            blob,
            rmsHistoryRef.current,
            durationSeconds,
          );
          const trimmedDurationSeconds =
            vad.trimmedDurationSec > 0 ? vad.trimmedDurationSec : durationSeconds;

          const pendingItem = await savePendingRecording({
            sessionId: session.id,
            campId: session.camp_id ?? undefined,
            exerciseType: "repeat_talk",
            topic,
            roundIndex: roundIdx,
            targetSeconds,
            blob,
            mimeType: uploadMime,
            durationSeconds,
            trimmedDurationSeconds,
            pauses: vad.pauses,
          });

          const artifact: LocalRoundArtifact = {
            roundIndex: roundIdx,
            targetSeconds,
            blob,
            mimeType: uploadMime,
            durationSeconds,
            trimmedDurationSeconds,
            pauses: vad.pauses,
            pendingLocalId: pendingItem.id,
          };

          // Kick off background upload + AI evaluation immediately!
          void runRoundUploadAndAnalyze(roundIdx, artifact, null);

          const isLastRound = roundIdx >= pattern.length - 1;
          if (isLastRound) {
            setPhase("processing");
          } else {
            setCurrentRoundIdx(roundIdx + 1);
            setPhase("break");
          }
        };

        capture.mediaRecorder.onerror = () => {
          stopLiveLoops();
          captionsRef.current?.stop();
          capture.cleanup();
          captureRef.current = null;
          setMicError("Recording was interrupted unexpectedly. Please try again.");
          setPhase(roundIdx === 0 ? "setup" : "break");
        };

        capture.mediaRecorder.start(250);
        setPhase("recording");
        if (soundEnabled) playCountdownChime("start");
        startLiveLoops(capture, targetSeconds);

        if (captionsEnabled && captionsSupported) {
          const ctrl = createLiveCaptionsController(({ finalText, interimText }) => {
            setLiveFinalText(finalText);
            setLiveInterimText(interimText);
          });
          captionsRef.current = ctrl;
          ctrl.start();
        }
      } catch (err) {
        const domName = err instanceof DOMException ? err.name : "";
        if (domName === "NotAllowedError" || domName === "PermissionDeniedError") {
          setMicError(
            "Microphone access was blocked. Allow microphone permission in your browser bar and try again.",
          );
        } else {
          setMicError(
            err instanceof Error
              ? err.message
              : "Could not access your microphone. Please check permissions.",
          );
        }
      }
    },
    [
      captionsEnabled,
      captionsSupported,
      pattern,
      rawMode,
      runRoundUploadAndAnalyze,
      selectedDeviceId,
      session.camp_id,
      session.id,
      session.topic,
      soundEnabled,
      startLiveLoops,
      stopLiveLoops,
      topic,
    ],
  );

  // Prep timer countdown effect
  React.useEffect(() => {
    if (phase !== "prep") return;
    if (prepRemaining <= 0) {
      void startRound(0);
      return;
    }
    const id = window.setInterval(() => {
      setPrepRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, prepRemaining, startRound]);

  // Pause & Resume active recording
  function handlePauseToggle() {
    const capture = captureRef.current;
    if (!capture) return;
    const targetSec = patternMinutesToSeconds(pattern[activeRoundRef.current] ?? 2);

    if (capture.mediaRecorder.state === "recording") {
      stopLiveLoops();
      captionsRef.current?.stop();
      accumulatedMsRef.current += performance.now() - segmentStartRef.current;
      setElapsedMs(accumulatedMsRef.current);
      setInputLevel(0);
      capture.mediaRecorder.pause();
      setIsPaused(true);
    } else if (capture.mediaRecorder.state === "paused") {
      capture.mediaRecorder.resume();
      setIsPaused(false);
      startLiveLoops(capture, targetSec);
      if (captionsEnabled && captionsSupported) {
        const ctrl = createLiveCaptionsController(({ finalText, interimText }) => {
          setLiveFinalText(finalText);
          setLiveInterimText(interimText);
        });
        captionsRef.current = ctrl;
        ctrl.start();
      }
    }
  }

  // Finalize session automatically once all recorded rounds in "processing" phase are done
  const recordedJobs = jobs.filter((j) => j.stage !== "pending");
  const allRecordedDone =
    recordedJobs.length > 0 && recordedJobs.every((j) => j.stage === "done");

  const runFinalize = React.useCallback(async () => {
    setFinalizingSession(true);
    setFinalizeError(null);
    const res = await finalizeRepeatTalkSessionAction({
      sessionId: session.id,
      provider: providerMode,
    });
    if (!res.success) {
      setFinalizingSession(false);
      setFinalizeError(res.error ?? "Could not finalize Repeat Talk metrics.");
      return;
    }
    if (res.data?.gamification) {
      useCelebrationStore.getState().triggerReward(res.data.gamification);
    } else {
      toast.success("Repeat Talk session complete!");
    }
    router.refresh();
    router.push(`/sessions/${session.id}`);
  }, [providerMode, router, session.id]);

  React.useEffect(() => {
    if (phase === "processing" && allRecordedDone && !finalizedTriggeredRef.current) {
      finalizedTriggeredRef.current = true;
      void runFinalize();
    }
  }, [allRecordedDone, phase, runFinalize]);

  function handleBeginSession() {
    if (!topic.trim()) {
      toast.error("Please enter a speaking topic first.");
      return;
    }
    if (prepSeconds > 0) {
      setPrepRemaining(prepSeconds);
      setPhase("prep");
    } else {
      void startRound(0);
    }
  }

  function handleShuffleTopic() {
    if (categoryTopics.length === 0) return;
    const others = categoryTopics.filter((t) => t.prompt !== topic);
    const next = others[Math.floor(Math.random() * others.length)] ?? categoryTopics[0];
    if (next) setTopic(next.prompt);
  }

  function handleSelectMic(deviceId: string) {
    setSelectedDeviceId(deviceId);
    try {
      if (deviceId) window.localStorage.setItem(MIC_STORAGE_KEY, deviceId);
      else window.localStorage.removeItem(MIC_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  const completedRoundIndices = jobs
    .filter((j) => j.stage !== "pending")
    .map((j) => j.roundIndex);
  const roundWpms: Record<number, number | null> = {};
  for (const j of jobs) {
    roundWpms[j.roundIndex] = j.wpm;
  }

  const currentTargetSeconds = patternMinutesToSeconds(pattern[currentRoundIdx] ?? 2);
  const remainingRoundSeconds = Math.max(0, currentTargetSeconds - elapsedMs / 1000);
  const previousRoundIdx = Math.max(0, currentRoundIdx - 1);
  const previousJob = jobs[previousRoundIdx];
  const levelPercent = Math.round(Math.min(1, inputLevel) * 100);

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Minimal calm focus header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="ember" className="font-num">
            Repeat Talk · {formatPatternSlash(pattern)}
          </Badge>
          {category && (
            <Badge variant="default">
              <span aria-hidden="true">{category.icon}</span>
              {category.name}
            </Badge>
          )}
          {camp && (
            <Badge variant="green">
              <Tent className="h-3 w-3" aria-hidden="true" />
              {camp.emoji} {camp.name}
            </Badge>
          )}
          {retestBaseline && (
            <Badge variant="info">
              Retest{retestBaseline.wpm ? ` · Beat ${retestBaseline.wpm} WPM` : ""}
            </Badge>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setExitDialogOpen(true)}
          iconLeft={<X className="h-4 w-4" />}
        >
          Exit focus
        </Button>
      </header>

      {/* Round Stepper (always visible) */}
      <RoundStepper
        pattern={pattern}
        currentRoundIndex={
          phase === "processing" ? pattern.length : currentRoundIdx
        }
        completedRounds={completedRoundIndices}
        roundWpms={roundWpms}
      />

      {/* Topic Display Banner */}
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface px-5 py-4 text-center shadow-card">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
          Your Topic
        </p>
        <h1 className="font-display mt-1 text-[20px] font-bold leading-snug text-text sm:text-[24px]">
          {topic}
        </h1>
      </div>

      {/* ================================================================= */}
      {/* PHASE 0: SETUP (before Round 1)                                   */}
      {/* ================================================================= */}
      {phase === "setup" && (
        <Card className="mx-auto w-full max-w-[680px] space-y-5 p-5 sm:p-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="focus-topic-input" className="text-[13px] font-semibold text-text">
                Confirm or tweak your topic before Round 1
              </label>
              {categoryTopics.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleShuffleTopic}
                  iconLeft={<Shuffle className="h-3.5 w-3.5" />}
                >
                  Shuffle
                </Button>
              )}
            </div>
            <Input
              id="focus-topic-input"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={300}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="focus-mic-select" className="text-[12px] font-semibold text-text-muted">
                Microphone
              </label>
              <select
                id="focus-mic-select"
                value={selectedDeviceId}
                onChange={(e) => handleSelectMic(e.target.value)}
                className="h-9 w-full rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 text-[13px] text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                <option value="">System default microphone</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="text-[12px] font-semibold text-text-muted">Prep timer</span>
              <div className="flex gap-1.5">
                {[0, 30, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={prepSeconds === sec}
                    onClick={() => setPrepSeconds(sec)}
                    className={cn(
                      "h-9 flex-1 rounded-[var(--radius-sm)] border text-[12px] font-semibold transition-colors",
                      prepSeconds === sec
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-bg-subtle text-text-muted hover:text-text",
                    )}
                  >
                    {sec === 0 ? "No prep" : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle/60 px-3.5 py-2.5 text-[12px]">
            <label className="inline-flex cursor-pointer items-center gap-2 text-text-muted">
              <input
                type="checkbox"
                checked={captionsEnabled && captionsSupported}
                disabled={!captionsSupported}
                onChange={(e) => setCaptionsEnabled(e.target.checked)}
                className="accent-primary"
              />
              <Captions className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Live captions preview{" "}
                {!captionsSupported && "(not supported in this browser)"}
              </span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-text-muted">
              <input
                type="checkbox"
                checked={rawMode}
                onChange={(e) => setRawMode(e.target.checked)}
                className="accent-primary"
              />
              <span>Raw mic (off noise filter)</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <AiProviderSelector
              value={providerMode}
              onChange={setProviderMode}
              configured={aiProviders}
              compact
            />
            <Button
              type="button"
              size="xl"
              onClick={handleBeginSession}
              iconLeft={<Mic className="h-5 w-5" />}
            >
              {prepSeconds > 0
                ? `Start ${prepSeconds}s Prep`
                : `Start Round 1 (${formatPatternMinutes(pattern[0] ?? 4)})`}
            </Button>
          </div>

          {micError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-md)] border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{micError}</span>
            </div>
          )}
        </Card>
      )}

      {/* ================================================================= */}
      {/* PHASE 1: PREP TIMER                                               */}
      {/* ================================================================= */}
      {phase === "prep" && (
        <Card className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-6 p-6 text-center sm:p-8">
          <div className="space-y-1">
            <Badge variant="warning">Prep Time</Badge>
            <p className="text-[14px] text-text-muted">
              Organize 3–4 key ideas in your head before Round 1 begins.
            </p>
          </div>

          <Countdown
            remainingSeconds={prepRemaining}
            totalSeconds={Math.max(1, prepSeconds)}
            label="Get ready"
            size="md"
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((v) => !v)}
          />

          <div className="w-full space-y-1.5 text-left">
            <label htmlFor="prep-scratchpad" className="text-[12px] font-semibold text-text-muted">
              Optional quick bullet notes (stays visible while speaking)
            </label>
            <Textarea
              id="prep-scratchpad"
              value={scratchpad}
              onChange={(e) => setScratchpad(e.target.value)}
              placeholder="• Setting / context&#10;• Main story or 2–3 reasons&#10;• Takeaway or conclusion"
              rows={3}
            />
          </div>

          <Button
            type="button"
            size="lg"
            onClick={() => void startRound(0)}
            iconLeft={<SkipForward className="h-4 w-4" />}
          >
            Skip prep &amp; start Round 1 ({formatPatternMinutes(pattern[0] ?? 4)})
          </Button>
        </Card>
      )}

      {/* ================================================================= */}
      {/* PHASE 2: ACTIVE RECORDING ROUND                                   */}
      {/* ================================================================= */}
      {(phase === "recording" || phase === "finalizing_round") && (
        <Card className="mx-auto flex w-full max-w-[740px] flex-col items-center gap-6 p-6 sm:p-8">
          <Countdown
            remainingSeconds={remainingRoundSeconds}
            totalSeconds={currentTargetSeconds}
            label={`Round ${currentRoundIdx + 1} of ${pattern.length}`}
            paused={isPaused}
            size="lg"
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((v) => !v)}
          />

          {/* Live waveform & input meter */}
          <div className="w-full rounded-[var(--radius-md)] border border-border bg-bg-subtle px-3.5 py-2.5">
            <canvas
              ref={canvasRef}
              className="block h-20 w-full"
              aria-label="Live audio waveform"
            />
            <div className="mt-2 flex items-center gap-2.5">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ring-track">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-75",
                    levelPercent > 82 ? "bg-warning" : "bg-accent",
                  )}
                  style={{
                    width: `${!isPaused && levelPercent > 0 ? Math.max(4, levelPercent) : 0}%`,
                  }}
                />
              </div>
              <span className="w-9 text-right font-mono text-[11px] text-text-faint tabular-nums">
                {!isPaused ? `${levelPercent}%` : "0%"}
              </span>
            </div>
          </div>

          {noSoundWarning && (
            <div
              role="status"
              className="flex w-full items-start gap-2 rounded-[var(--radius-md)] border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-[13px] text-warning"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                No microphone signal detected. Check your mic mute switch or device settings.
              </span>
            </div>
          )}

          {/* Optional scratchpad reminder */}
          {scratchpad.trim() && (
            <div className="w-full rounded-[var(--radius-md)] border border-border bg-bg-subtle/60 px-4 py-3 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                Your prep notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-[13px] text-text-muted">{scratchpad}</p>
            </div>
          )}

          {/* Faint Live Captions Preview (Web Speech API where supported) */}
          {captionsEnabled && captionsSupported && (
            <div
              className="w-full rounded-[var(--radius-md)] border border-border/70 bg-bg-subtle/40 px-4 py-3 text-left"
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-text-faint">
                <span className="inline-flex items-center gap-1.5">
                  <Captions className="h-3.5 w-3.5" aria-hidden="true" />
                  Live captions preview
                </span>
                <span>Verbatim transcript computed after round</span>
              </div>
              <p className="mt-1.5 min-h-[40px] text-[14px] leading-relaxed text-text-muted/85">
                {liveFinalText || liveInterimText ? (
                  <>
                    <span>{liveFinalText}</span>
                    {liveInterimText && (
                      <span className="text-text-faint"> {liveInterimText}</span>
                    )}
                  </>
                ) : (
                  <span className="italic text-text-faint">Start speaking…</span>
                )}
              </p>
            </div>
          )}

          {/* Round Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {phase === "finalizing_round" ? (
              <Button type="button" size="lg" loading disabled>
                Saving Round {currentRoundIdx + 1}…
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={handlePauseToggle}
                  iconLeft={
                    isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />
                  }
                >
                  {isPaused ? "Resume" : "Pause"}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="lg"
                  onClick={stopCurrentRound}
                  iconLeft={<Square className="h-4 w-4 fill-current" />}
                >
                  Stop round
                </Button>
              </>
            )}
          </div>
        </Card>
      )}

      {/* ================================================================= */}
      {/* PHASE 3: BREAK SCREEN (between rounds)                            */}
      {/* ================================================================= */}
      {phase === "break" && (
        <Card className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-6 p-6 text-center sm:p-8">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <Badge variant="green">Round {previousRoundIdx + 1} Done</Badge>
            <h2 className="font-display text-[24px] font-bold leading-tight text-text sm:text-[28px]">
              {previousJob?.wpm
                ? `Round ${previousRoundIdx + 1} done — ${previousJob.wpm} WPM!`
                : `Round ${previousRoundIdx + 1} saved!`}
            </h2>
            <p className="mx-auto max-w-md text-[15px] text-text-muted">
              Take a deep breath. Now say the same ideas again—smoother and faster—in{" "}
              <strong className="font-num text-text">
                {formatPatternMinutes(pattern[currentRoundIdx] ?? 2)}
              </strong>
              !
            </p>
          </div>

          {/* Background evaluation status pill */}
          {previousJob && (
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-bg-subtle px-4 py-1.5 text-[12px] text-text-muted">
              {previousJob.stage === "done" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>
                    Round {previousRoundIdx + 1} analyzed ({previousJob.wpm ?? "—"} WPM)
                  </span>
                </>
              ) : previousJob.stage === "failed" ? (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                  <span className="text-danger">
                    Round {previousRoundIdx + 1} evaluation paused (you can retry at the end)
                  </span>
                </>
              ) : (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                  <span>
                    Analyzing Round {previousRoundIdx + 1} in the background ({previousJob.stage}…)
                  </span>
                </>
              )}
            </div>
          )}

          {micError && (
            <div
              role="alert"
              className="flex w-full items-start gap-2 rounded-[var(--radius-md)] border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-left text-[13px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{micError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Button
              type="button"
              size="xl"
              onClick={() => void startRound(currentRoundIdx)}
              iconLeft={<Mic className="h-5 w-5" />}
            >
              Start Round {currentRoundIdx + 1} ({formatPatternMinutes(pattern[currentRoundIdx] ?? 2)})
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setPhase("processing")}
            className="text-[12px] font-medium text-text-faint underline-offset-4 hover:text-text-muted hover:underline"
          >
            Finish session early with {completedRoundIndices.length} round
            {completedRoundIndices.length === 1 ? "" : "s"}
          </button>
        </Card>
      )}

      {/* ================================================================= */}
      {/* PHASE 4: PROCESSING ALL ROUNDS & COMPUTING RT METRICS             */}
      {/* ================================================================= */}
      {phase === "processing" && (
        <Card className="mx-auto w-full max-w-[680px] space-y-5 p-6 sm:p-8">
          <div className="flex items-center gap-3">
            {finalizingSession || !allRecordedDone ? (
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <Sparkles className="h-6 w-6 text-accent" aria-hidden="true" />
            )}
            <div>
              <h2 className="font-display text-[20px] font-bold text-text">
                {finalizingSession
                  ? "Calculating your Repeat Talk fluency gains…"
                  : allRecordedDone
                    ? "All rounds evaluated!"
                    : "Evaluating your Repeat Talk rounds…"}
              </h2>
              <p className="text-[13px] text-text-muted">
                Transcribing verbatim speech, scoring CAF metrics, and measuring fluency gain &amp;
                content retention across rounds.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {recordedJobs.map((job) => (
              <div
                key={job.roundIndex}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3.5"
              >
                <div className="flex items-center gap-3">
                  {job.stage === "done" ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                  ) : job.stage === "failed" ? (
                    <AlertCircle className="h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
                  ) : (
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-[14px] font-semibold text-text">
                      Round {job.roundIndex + 1}{" "}
                      <span className="font-mono text-[12px] font-normal text-text-muted">
                        ({formatPatternMinutes(job.targetSeconds / 60)})
                      </span>
                    </p>
                    <p className="text-[12px] text-text-muted">
                      {job.stage === "uploading" && "Uploading recording…"}
                      {job.stage === "transcribing" && "Transcribing verbatim speech…"}
                      {job.stage === "analyzing" && "Analyzing grammar, pauses & fillers…"}
                      {job.stage === "done" &&
                        `Complete${job.wpm ? ` · ${job.wpm} WPM` : ""}`}
                      {job.stage === "failed" && (job.error || "Evaluation failed")}
                    </p>
                  </div>
                </div>

                {job.stage === "failed" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void runRoundUploadAndAnalyze(
                        job.roundIndex,
                        job.artifact,
                        job.recordingId,
                        providerMode,
                      )
                    }
                    iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    Retry
                  </Button>
                )}
              </div>
            ))}
          </div>

          {recordedJobs.some((j) => j.stage === "failed") && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <AiProviderSelector
                value={providerMode}
                onChange={setProviderMode}
                configured={aiProviders}
                compact
              />
              <div className="flex flex-wrap items-center gap-2">
                {recordedJobs.filter((j) => j.stage === "failed").length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const failed = recordedJobs.filter((j) => j.stage === "failed");
                      for (const job of failed) {
                        void runRoundUploadAndAnalyze(
                          job.roundIndex,
                          job.artifact,
                          job.recordingId,
                          providerMode,
                        );
                      }
                    }}
                    iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    Retry all failed
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => router.push(`/sessions/${session.id}`)}
                >
                  Open session anyway
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {finalizeError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-danger/30 bg-danger-soft px-4 py-3 text-[13px] text-danger">
              <span>{finalizeError}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void runFinalize()}
              >
                Retry summary
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Exit Confirmation Dialog */}
      <Dialog open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave Repeat Talk focus mode?</DialogTitle>
            <DialogDescription>
              {completedRoundIndices.length > 0
                ? "Your completed rounds are already saved. You can come back to this URL to resume, or open your partial results."
                : "No rounds have been recorded yet. You can return to Repeat Talk categories anytime."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setExitDialogOpen(false)}
            >
              Keep practicing
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                stopLiveLoops();
                captionsRef.current?.stop();
                captureRef.current?.cleanup();
                router.push(category ? `/repeat-talk/${category.id}` : "/repeat-talk");
              }}
            >
              Exit focus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
