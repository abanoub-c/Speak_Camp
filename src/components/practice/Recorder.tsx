"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  listPendingRecordings,
  savePendingRecording,
  type PendingRecordingItem,
} from "@/lib/audio/idb-queue";
import {
  createLiveAudioCapture,
  normalizeAudioMimeType,
  type LiveAudioCapture,
} from "@/lib/audio/recorder";
import { analyzeAudioBlobWithVad } from "@/lib/audio/vad";
import { cn } from "@/lib/utils";
import { useRecorderStore, type CapturedRecording } from "@/stores/recorder-store";
import type { SessionExerciseType } from "@/types/domain";

export interface RecorderProps {
  /** Target recording duration in seconds (optional; e.g. 60 for 1-minute free talk). */
  targetSeconds?: number;
  /** Whether recording stops automatically when targetSeconds is reached. */
  autoStopAtTarget?: boolean;
  /** Metadata used when persisting offline backup into IndexedDB. */
  exerciseType?: SessionExerciseType;
  topic?: string;
  campId?: string;
  sessionId?: string;
  roundIndex?: number;
  /** Called right after audio is stopped, VAD-processed, and backed up to IndexedDB. */
  onRecordingComplete?: (recording: CapturedRecording) => void;
  /** Optional handler to recover & upload unsent offline recordings stored in IndexedDB. */
  onRecoverPending?: (items: PendingRecordingItem[]) => void;
  /** Compact variant for modal dialogs (e.g. QuoteCard Read it aloud). */
  compact?: boolean;
  disabled?: boolean;
  className?: string;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function Recorder({
  targetSeconds,
  autoStopAtTarget = false,
  exerciseType = "free_talk",
  topic = "",
  campId,
  sessionId,
  roundIndex = 0,
  onRecordingComplete,
  onRecoverPending,
  compact = false,
  disabled = false,
  className,
}: RecorderProps) {
  const status = useRecorderStore((s) => s.status);
  const permission = useRecorderStore((s) => s.permission);
  const elapsedMs = useRecorderStore((s) => s.elapsedMs);
  const inputLevel = useRecorderStore((s) => s.inputLevel);
  const captured = useRecorderStore((s) => s.captured);
  const pendingCount = useRecorderStore((s) => s.pendingCount);
  const error = useRecorderStore((s) => s.error);

  const setStatus = useRecorderStore((s) => s.setStatus);
  const setPermission = useRecorderStore((s) => s.setPermission);
  const setElapsedMs = useRecorderStore((s) => s.setElapsedMs);
  const setInputLevel = useRecorderStore((s) => s.setInputLevel);
  const setMimeType = useRecorderStore((s) => s.setMimeType);
  const setCaptured = useRecorderStore((s) => s.setCaptured);
  const setPendingCount = useRecorderStore((s) => s.setPendingCount);
  const setError = useRecorderStore((s) => s.setError);
  const reset = useRecorderStore((s) => s.reset);

  const captureRef = React.useRef<LiveAudioCapture | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const rmsHistoryRef = React.useRef<number[]>([]);
  const rafRef = React.useRef<number | null>(null);
  const rmsIntervalRef = React.useRef<number | null>(null);
  const timerIntervalRef = React.useRef<number | null>(null);
  const accumulatedMsRef = React.useRef<number>(0);
  const segmentStartRef = React.useRef<number>(0);
  const autoStoppedRef = React.useRef<boolean>(false);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const waveformBufferRef = React.useRef<Float32Array<ArrayBuffer>>(
    new Float32Array(new ArrayBuffer(1024 * 4)),
  );
  const barHistoryRef = React.useRef<number[]>([]);

  const refreshPendingCount = React.useCallback(async () => {
    const items = await listPendingRecordings();
    setPendingCount(items.length);
  }, [setPendingCount]);

  React.useEffect(() => {
    void refreshPendingCount();
  }, [refreshPendingCount]);

  const stopLoops = React.useCallback(() => {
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

  // Clean up mic stream and animation loops on unmount.
  React.useEffect(() => {
    return () => {
      stopLoops();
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
  }, [stopLoops]);

  const drawWaveform = React.useCallback(
    (level: number, active: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const cssWidth = canvas.clientWidth || 320;
      const cssHeight = canvas.clientHeight || (compact ? 64 : 96);
      if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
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

      // Center guide line
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, cssHeight / 2);
      ctx.lineTo(cssWidth, cssHeight / 2);
      ctx.stroke();

      const barWidth = 4;
      const barGap = 3;
      const maxBars = Math.max(12, Math.floor(cssWidth / (barWidth + barGap)));

      if (active) {
        const normalized = Math.min(1, Math.pow(Math.min(1, level * 4.5), 0.72));
        barHistoryRef.current.push(normalized);
        if (barHistoryRef.current.length > maxBars) {
          barHistoryRef.current.shift();
        }
      }

      const bars = barHistoryRef.current;
      const startX = cssWidth - bars.length * (barWidth + barGap);

      for (let i = 0; i < bars.length; i++) {
        const amp = bars[i] ?? 0;
        const barH = Math.max(4, amp * (cssHeight - 14));
        const x = startX + i * (barWidth + barGap);
        const y = (cssHeight - barH) / 2;
        ctx.fillStyle = active ? primaryColor : mutedColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 2);
        ctx.fill();
      }

      ctx.restore();
    },
    [compact],
  );

  // Draw idle baseline once mounted.
  React.useEffect(() => {
    if (status === "idle") {
      barHistoryRef.current = [];
      drawWaveform(0, false);
    }
  }, [status, drawWaveform]);

  const stopRecording = React.useCallback(() => {
    const capture = captureRef.current;
    if (!capture || capture.mediaRecorder.state === "inactive") return;

    stopLoops();
    if (capture.mediaRecorder.state === "recording") {
      accumulatedMsRef.current += performance.now() - segmentStartRef.current;
      setElapsedMs(accumulatedMsRef.current);
    }
    setStatus("finalizing");
    setInputLevel(0);
    capture.mediaRecorder.stop();
  }, [setElapsedMs, setInputLevel, setStatus, stopLoops]);

  const startLiveLoops = React.useCallback(
    (capture: LiveAudioCapture) => {
      stopLoops();
      segmentStartRef.current = performance.now();

      // 20 ms RMS sampling for VAD fallback (docs/04_METRICS.md §1)
      rmsIntervalRef.current = window.setInterval(() => {
        const rms = capture.getWaveformSamples(waveformBufferRef.current);
        rmsHistoryRef.current.push(rms);
      }, 20);

      // Elapsed clock update
      timerIntervalRef.current = window.setInterval(() => {
        const nowElapsed = accumulatedMsRef.current + (performance.now() - segmentStartRef.current);
        setElapsedMs(nowElapsed);

        if (
          autoStopAtTarget &&
          targetSeconds &&
          targetSeconds > 0 &&
          nowElapsed >= targetSeconds * 1000 &&
          !autoStoppedRef.current
        ) {
          autoStoppedRef.current = true;
          stopRecording();
        }
      }, 100);

      // Visual waveform animation
      let frameSkip = 0;
      const renderFrame = () => {
        const rms = capture.getWaveformSamples(waveformBufferRef.current);
        const scaledLevel = Math.min(1, rms * 4.2);
        setInputLevel(scaledLevel);
        frameSkip = (frameSkip + 1) % 3;
        if (frameSkip === 0) {
          drawWaveform(rms, true);
        }
        rafRef.current = requestAnimationFrame(renderFrame);
      };
      rafRef.current = requestAnimationFrame(renderFrame);
    },
    [
      autoStopAtTarget,
      drawWaveform,
      setElapsedMs,
      setInputLevel,
      stopLoops,
      stopRecording,
      targetSeconds,
    ],
  );

  const startRecording = React.useCallback(async () => {
    if (disabled) return;
    setError(null);
    setCaptured(null);
    setElapsedMs(0);
    accumulatedMsRef.current = 0;
    autoStoppedRef.current = false;
    chunksRef.current = [];
    rmsHistoryRef.current = [];
    barHistoryRef.current = [];
    setStatus("requesting_mic");

    try {
      const capture = await createLiveAudioCapture();
      captureRef.current = capture;
      setPermission("granted");
      setMimeType(capture.mimeType);

      capture.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      capture.mediaRecorder.onstop = async () => {
        const durationSeconds = Math.max(0.1, Math.round(accumulatedMsRef.current) / 1000);
        const normalizedMime = normalizeAudioMimeType(capture.mimeType);
        const blob = new Blob(chunksRef.current, { type: normalizedMime });
        capture.cleanup();
        captureRef.current = null;

        try {
          const vad = await analyzeAudioBlobWithVad(
            blob,
            rmsHistoryRef.current,
            durationSeconds,
          );
          const trimmedDurationSeconds =
            vad.trimmedDurationSec > 0 ? vad.trimmedDurationSec : durationSeconds;
          const speakingTimeSeconds =
            vad.speakingTimeSec > 0 ? vad.speakingTimeSec : trimmedDurationSeconds;

          const pendingItem = await savePendingRecording({
            sessionId,
            campId,
            exerciseType,
            topic,
            roundIndex,
            targetSeconds,
            blob,
            mimeType: normalizedMime,
            durationSeconds,
            trimmedDurationSeconds,
            pauses: vad.pauses,
          });
          await refreshPendingCount();

          const audioUrl = URL.createObjectURL(blob);
          const result: CapturedRecording = {
            blob,
            audioUrl,
            mimeType: normalizedMime,
            durationSeconds,
            trimmedDurationSeconds,
            speakingTimeSeconds,
            pauses: vad.pauses,
            pendingLocalId: pendingItem.id,
          };

          setCaptured(result);
          setStatus("stopped");
          onRecordingComplete?.(result);
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Failed to finalize audio recording.";
          setError(msg);
        }
      };

      capture.mediaRecorder.onerror = () => {
        stopLoops();
        capture.cleanup();
        captureRef.current = null;
        setError("Recording interrupted unexpectedly. Please try again.");
      };

      capture.mediaRecorder.start(250);
      setStatus("recording");
      startLiveLoops(capture);
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : "";
      if (domName === "NotAllowedError" || domName === "PermissionDeniedError") {
        setPermission("denied");
        setError(
          "Microphone access was blocked. Allow microphone permission in your browser bar and try again.",
        );
      } else if (domName === "NotFoundError") {
        setError("No microphone was detected on this device. Connect a mic and try again.");
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not access your microphone. Please check browser permissions.",
        );
      }
    }
  }, [
    campId,
    disabled,
    exerciseType,
    onRecordingComplete,
    refreshPendingCount,
    roundIndex,
    sessionId,
    setCaptured,
    setElapsedMs,
    setError,
    setMimeType,
    setPermission,
    setStatus,
    startLiveLoops,
    stopLoops,
    targetSeconds,
    topic,
  ]);

  const pauseRecording = React.useCallback(() => {
    const capture = captureRef.current;
    if (!capture || capture.mediaRecorder.state !== "recording") return;
    stopLoops();
    accumulatedMsRef.current += performance.now() - segmentStartRef.current;
    setElapsedMs(accumulatedMsRef.current);
    setInputLevel(0);
    capture.mediaRecorder.pause();
    setStatus("paused");
  }, [setElapsedMs, setInputLevel, setStatus, stopLoops]);

  const resumeRecording = React.useCallback(() => {
    const capture = captureRef.current;
    if (!capture || capture.mediaRecorder.state !== "paused") return;
    capture.mediaRecorder.resume();
    setStatus("recording");
    startLiveLoops(capture);
  }, [setStatus, startLiveLoops]);

  const handleRetake = React.useCallback(() => {
    reset();
  }, [reset]);

  const handleRecoverClick = React.useCallback(async () => {
    const items = await listPendingRecordings();
    if (items.length > 0) {
      onRecoverPending?.(items);
    }
  }, [onRecoverPending]);

  const targetMs = targetSeconds && targetSeconds > 0 ? targetSeconds * 1000 : null;
  const progressPct = targetMs ? Math.min(100, Math.round((elapsedMs / targetMs) * 100)) : null;
  const isRecording = status === "recording";
  const isPaused = status === "paused";
  const isActive = isRecording || isPaused;

  const levelPercent = Math.round(Math.min(1, inputLevel) * 100);

  return (
    <Card
      className={cn(
        "space-y-4 border-border bg-surface",
        compact ? "p-4" : "p-5 sm:p-6",
        className,
      )}
    >
      {/* Top status & mono clock */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "inline-flex h-2.5 w-2.5 rounded-full",
              isRecording
                ? "bg-danger animate-pulse"
                : isPaused
                  ? "bg-warning"
                  : status === "stopped"
                    ? "bg-accent"
                    : "bg-text-faint",
            )}
            aria-hidden="true"
          />
          <span className="text-[13px] font-semibold text-text">
            {status === "idle" && "Ready to record"}
            {status === "requesting_mic" && "Requesting microphone…"}
            {status === "recording" && "Recording live"}
            {status === "paused" && "Paused"}
            {status === "finalizing" && "Detecting pauses & saving locally…"}
            {status === "stopped" && "Recording saved locally"}
            {status === "error" && "Microphone issue"}
          </span>
          {permission === "granted" && status !== "error" && (
            <Badge variant="default" className="hidden sm:inline-flex">
              Mic ready
            </Badge>
          )}
        </div>

        <div className="flex items-baseline gap-2">
          <span
            className={cn(
              "font-mono font-bold tabular-nums text-text",
              compact ? "text-[24px] leading-none" : "text-[34px] leading-none",
            )}
            aria-live="off"
          >
            {formatClock(elapsedMs)}
          </span>
          {targetMs !== null && (
            <span className="font-mono text-[13px] text-text-muted tabular-nums">
              / {formatClock(targetMs)}
            </span>
          )}
        </div>
      </div>

      {/* Optional target duration bar */}
      {progressPct !== null && (
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-ring-track"
          role="progressbar"
          aria-label="Recording target progress"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={cn(
              "h-full rounded-full transition-all duration-150",
              progressPct >= 100 ? "bg-accent" : "bg-primary",
            )}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Waveform canvas */}
      <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle px-3 py-2">
        <canvas
          ref={canvasRef}
          className={cn("block w-full", compact ? "h-16" : "h-24")}
          aria-label="Live audio waveform"
        />

        {/* Input level meter */}
        <div className="mt-2 flex items-center gap-2.5">
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-ring-track"
            aria-label={`Microphone input level ${levelPercent}%`}
          >
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-75",
                levelPercent > 82 ? "bg-warning" : "bg-accent",
              )}
              style={{ width: `${isRecording ? Math.max(4, levelPercent) : 0}%` }}
            />
          </div>
          <span className="w-10 text-right font-mono text-[11px] text-text-faint tabular-nums">
            {isRecording ? `${levelPercent}%` : "0%"}
          </span>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Captured summary + local playback preview */}
      {status === "stopped" && captured && (
        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-accent/30 bg-accent-soft/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-accent">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Captured {captured.durationSeconds.toFixed(1)}s · {captured.pauses.length} pause
              {captured.pauses.length === 1 ? "" : "s"} detected
            </span>
            <span className="text-[12px] text-text-muted">Backed up offline</span>
          </div>
          <audio
            controls
            src={captured.audioUrl}
            className="h-9 w-full"
            aria-label="Recorded audio preview"
          />
        </div>
      )}

      {/* Pending offline recovery notice */}
      {pendingCount > 0 && onRecoverPending && status === "idle" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-[13px]">
          <span className="inline-flex items-center gap-2 text-warning">
            <CloudUpload className="h-4 w-4 shrink-0" aria-hidden="true" />
            {pendingCount} unsent offline recording{pendingCount === 1 ? "" : "s"} saved locally
          </span>
          <Button type="button" size="sm" variant="secondary" onClick={handleRecoverClick}>
            Retry upload
          </Button>
        </div>
      )}

      {/* Primary controls */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        {(status === "idle" || status === "error") && (
          <Button
            type="button"
            size={compact ? "md" : "xl"}
            disabled={disabled}
            onClick={() => void startRecording()}
            iconLeft={<Mic className="h-5 w-5" />}
          >
            Start recording
          </Button>
        )}

        {status === "requesting_mic" && (
          <Button type="button" size={compact ? "md" : "xl"} loading disabled>
            Connecting mic…
          </Button>
        )}

        {isActive && (
          <>
            {isRecording ? (
              <Button
                type="button"
                variant="secondary"
                size={compact ? "md" : "lg"}
                onClick={pauseRecording}
                iconLeft={<Pause className="h-4 w-4" />}
              >
                Pause
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size={compact ? "md" : "lg"}
                onClick={resumeRecording}
                iconLeft={<Play className="h-4 w-4" />}
              >
                Resume
              </Button>
            )}

            <Button
              type="button"
              variant="danger"
              size={compact ? "md" : "lg"}
              onClick={stopRecording}
              iconLeft={<Square className="h-4 w-4 fill-current" />}
            >
              Stop & finish
            </Button>
          </>
        )}

        {status === "finalizing" && (
          <Button type="button" size={compact ? "md" : "lg"} loading disabled>
            Finalizing audio…
          </Button>
        )}

        {status === "stopped" && (
          <Button
            type="button"
            variant="secondary"
            size={compact ? "sm" : "md"}
            disabled={disabled}
            onClick={handleRetake}
            iconLeft={<RotateCcw className="h-4 w-4" />}
          >
            Record again
          </Button>
        )}
      </div>
    </Card>
  );
}
