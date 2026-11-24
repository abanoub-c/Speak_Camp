"use client";

import * as React from "react";
import { Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PLAYBACK_RATES = [0.75, 1, 1.25] as const;

export interface AudioPlayerProps {
  src: string;
  durationHintSec?: number;
  label?: string;
  className?: string;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AudioPlayer({
  src,
  durationHintSec = 0,
  label = "Recording playback",
  className,
}: AudioPlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(durationHintSec);
  const [rateIndex, setRateIndex] = React.useState(1); // 1x default

  const rate = PLAYBACK_RATES[rateIndex] ?? 1;

  // Reset state whenever src changes.
  React.useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(durationHintSec);
  }, [src, durationHintSec]);

  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = rate;
  }, [rate]);

  // Smooth 60fps scrubber updates while playing (WebM timeupdate only fires ~4x/sec).
  React.useEffect(() => {
    if (!isPlaying) return;
    let rafId: number;
    const tick = () => {
      const el = audioRef.current;
      if (el) {
        setCurrentTime(el.currentTime);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        } else if (el.currentTime > duration) {
          setDuration(el.currentTime);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, duration]);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  }

  function handleSeek(event: React.ChangeEvent<HTMLInputElement>) {
    const el = audioRef.current;
    if (!el) return;
    const next = Number(event.target.value);
    el.currentTime = next;
    setCurrentTime(next);
  }

  function handleRestart() {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
  }

  function cycleRate() {
    setRateIndex((prev) => (prev + 1) % PLAYBACK_RATES.length);
  }

  const resolvedDuration =
    Number.isFinite(duration) && duration > 0 ? duration : Math.max(durationHintSec, 0.1);
  const clampedCurrent = Math.min(currentTime, resolvedDuration);
  const progressPct = Math.min(100, Math.max(0, (clampedCurrent / resolvedDuration) * 100));

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-3.5 shadow-card sm:flex-nowrap sm:px-4",
        className,
      )}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(resolvedDuration);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          // Chrome MediaRecorder WebM blobs report Infinity duration — keep durationHintSec!
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          } else if (durationHintSec > 0) {
            setDuration(durationHintSec);
          }
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
      />

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          onClick={togglePlay}
          aria-label={isPlaying ? "Pause recording" : "Play recording"}
          className="h-9 w-9 shrink-0 rounded-full p-0"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="ml-0.5 h-4 w-4" aria-hidden="true" />
          )}
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={handleRestart}
          aria-label="Restart recording"
          className="h-8 w-8 shrink-0 p-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex min-w-[180px] flex-1 items-center gap-3">
        <Volume2 className="hidden h-4 w-4 shrink-0 text-text-faint sm:block" aria-hidden="true" />
        <span className="font-mono text-[12px] text-text-muted tabular-nums">
          {formatTime(clampedCurrent)}
        </span>

        <div className="relative flex flex-1 items-center">
          <div className="pointer-events-none h-1.5 w-full overflow-hidden rounded-full bg-ring-track">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={resolvedDuration}
            step={0.05}
            value={clampedCurrent}
            onChange={handleSeek}
            aria-label={label}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        <span className="font-mono text-[12px] text-text-faint tabular-nums">
          {formatTime(resolvedDuration)}
        </span>
      </div>

      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={cycleRate}
        aria-label={`Playback speed ${rate}x`}
        className="font-mono h-8 min-w-[56px] px-2 text-[12px]"
      >
        {rate}×
      </Button>
    </div>
  );
}
