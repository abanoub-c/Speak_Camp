"use client";

import * as React from "react";
import {
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SHADOWING_PLAYBACK_RATES } from "@/features/shadowing/constants";
import {
  buildAiClipWordTimings,
  findActiveWordIndex,
  groupTimingsBySentence,
} from "@/features/shadowing/lib/word-timings";
import { formatClockTime } from "@/features/shadowing/lib/youtube";
import { countSpokenWords } from "@/lib/metrics/tokens";
import { cn } from "@/lib/utils";
import type { AiClipRecord } from "@/types/domain";
import { SynchronizedTranscript } from "./SynchronizedTranscript";

export interface AiClipPlayerProps {
  clip: AiClipRecord;
  onPlayingChange?: (isPlaying: boolean) => void;
  onLoopComplete?: () => void;
  className?: string;
}

/**
 * Dedicated AI 1-minute shadowing audio player with buttery-smooth sliding word highlighting,
 * click-any-word seeking, speed controls (0.5x–1.25x) with live effective WPM display,
 * A-B loop, and per-sentence repeat toggle.
 */
export function AiClipPlayer({
  clip,
  onPlayingChange,
  onLoopComplete,
  className,
}: AiClipPlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const progressBarRef = React.useRef<HTMLDivElement | null>(null);
  const scrubberInputRef = React.useRef<HTMLInputElement | null>(null);
  const currentTimeRef = React.useRef<number>(0);

  const [isPlaying, setIsPlaying] = React.useState(false);
  const [displayTime, setDisplayTime] = React.useState(0);
  const [duration, setDuration] = React.useState(Math.max(1, clip.duration_seconds));
  const [activeWordIdx, setActiveWordIdx] = React.useState(-1);

  // Newly generated WAV clips are already synthesized natively at the chosen WPM;
  // only legacy MP3 clips with a non-1.0 stored speed default to that playback rate.
  const initialRate =
    clip.audio_path.endsWith(".mp3") && clip.speed >= 0.5 && clip.speed <= 1.25 ? clip.speed : 1;
  const [playbackRate, setPlaybackRate] = React.useState<number>(initialRate);
  const [loopA, setLoopA] = React.useState<number | null>(null);
  const [loopB, setLoopB] = React.useState<number | null>(null);
  const [loopActive, setLoopActive] = React.useState(false);

  const loopRef = React.useRef({ a: loopA, b: loopB, active: loopActive });
  loopRef.current = { a: loopA, b: loopB, active: loopActive };

  const onLoopCompleteRef = React.useRef(onLoopComplete);
  onLoopCompleteRef.current = onLoopComplete;

  const resolvedDuration =
    Number.isFinite(duration) && duration > 0 ? duration : Math.max(1, clip.duration_seconds);

  const timings = React.useMemo(() => {
    if (clip.word_timings.length > 0) return clip.word_timings;
    return buildAiClipWordTimings(clip.script, resolvedDuration);
  }, [clip.word_timings, clip.script, resolvedDuration]);

  const timingsRef = React.useRef(timings);
  timingsRef.current = timings;

  const sentenceGroups = React.useMemo(() => groupTimingsBySentence(timings), [timings]);
  const wordCount = React.useMemo(() => countSpokenWords(clip.script), [clip.script]);
  const baseWpm = React.useMemo(
    () => (resolvedDuration > 0 && wordCount > 0 ? Math.round((wordCount / resolvedDuration) * 60) : 0),
    [resolvedDuration, wordCount],
  );
  const effectiveWpm = Math.round(baseWpm * playbackRate);

  const syncVisualProgress = React.useCallback(
    (timeSec: number, durSec: number) => {
      const safeDur = Math.max(1, durSec);
      const pct = Math.min(100, Math.max(0, (timeSec / safeDur) * 100));
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${pct}%`;
      }
      if (scrubberInputRef.current) {
        scrubberInputRef.current.value = String(Math.min(timeSec, safeDur));
      }
    },
    [],
  );

  // Reset playback state when switching clips
  React.useEffect(() => {
    setIsPlaying(false);
    currentTimeRef.current = 0;
    setDisplayTime(0);
    setActiveWordIdx(-1);
    const nextDur = Math.max(1, clip.duration_seconds);
    setDuration(nextDur);
    syncVisualProgress(0, nextDur);
    const nextRate =
      clip.audio_path.endsWith(".mp3") && clip.speed >= 0.5 && clip.speed <= 1.25 ? clip.speed : 1;
    setPlaybackRate(nextRate);
    setLoopA(null);
    setLoopB(null);
    setLoopActive(false);
  }, [clip.id, clip.duration_seconds, clip.audio_path, clip.speed, syncVisualProgress]);

  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate]);

  // Smooth 60fps progress bar DOM updates + zero-waste React updates (only on word or 0.1s clock change)
  React.useEffect(() => {
    if (!isPlaying) return;
    let rafId: number;
    let lastClockStamp = -1;

    const tick = () => {
      const el = audioRef.current;
      if (el) {
        let t = el.currentTime;
        const elDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : resolvedDuration;
        if (Number.isFinite(el.duration) && el.duration > 0 && Math.abs(el.duration - duration) > 0.25) {
          setDuration(el.duration);
        }

        const { a, b, active } = loopRef.current;
        if (active && a !== null && b !== null && b > a + 0.25 && t >= b) {
          el.currentTime = a;
          t = a;
          onLoopCompleteRef.current?.();
        }

        currentTimeRef.current = t;
        syncVisualProgress(t, elDur);

        // Update word highlight immediately when word index transitions
        const nextWordIdx = findActiveWordIndex(timingsRef.current, t);
        setActiveWordIdx((prev) => (prev === nextWordIdx ? prev : nextWordIdx));

        // Update MM:SS display clock only when the integer second changes
        const wholeSec = Math.floor(t);
        if (wholeSec !== lastClockStamp) {
          lastClockStamp = wholeSec;
          setDisplayTime(t);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, resolvedDuration, duration, syncVisualProgress]);

  const activeSentenceIdx =
    activeWordIdx >= 0 ? timings[activeWordIdx]?.sentenceIndex ?? -1 : -1;

  const seekTo = React.useCallback(
    (seconds: number, autoPlay = false) => {
      const el = audioRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(resolvedDuration, seconds));
      el.currentTime = clamped;
      currentTimeRef.current = clamped;
      setDisplayTime(clamped);
      syncVisualProgress(clamped, resolvedDuration);
      const nextWordIdx =
        clamped > 0.02 || autoPlay ? findActiveWordIndex(timingsRef.current, clamped) : -1;
      setActiveWordIdx(nextWordIdx);
      if (autoPlay && el.paused) {
        void el.play();
      }
    },
    [resolvedDuration, syncVisualProgress],
  );

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  }

  const handleLoopSentence = React.useCallback(
    (start: number, end: number) => {
      setLoopA(start);
      setLoopB(end);
      setLoopActive(true);
      seekTo(start, true);
    },
    [seekTo],
  );

  const clearLoop = React.useCallback(() => {
    setLoopA(null);
    setLoopB(null);
    setLoopActive(false);
  }, []);

  function handleSetA() {
    const nextA = Math.round(currentTimeRef.current * 10) / 10;
    setLoopA(nextA);
    if (loopB !== null && loopB <= nextA) {
      setLoopB(null);
      setLoopActive(false);
    }
  }

  function handleSetB() {
    const nextB = Math.round(currentTimeRef.current * 10) / 10;
    const effectiveA = loopA ?? Math.max(0, nextB - 4);
    if (nextB <= effectiveA + 0.25) return;
    setLoopA(effectiveA);
    setLoopB(nextB);
    setLoopActive(true);
    seekTo(effectiveA, true);
  }

  const initialProgressPct = Math.min(100, Math.max(0, (displayTime / resolvedDuration) * 100));
  const loopAPct =
    loopA !== null ? Math.min(100, Math.max(0, (loopA / resolvedDuration) * 100)) : null;
  const loopBPct =
    loopB !== null ? Math.min(100, Math.max(0, (loopB / resolvedDuration) * 100)) : null;

  return (
    <div className={cn("space-y-4", className)}>
      {/* Audio Transport & Controls Card */}
      <Card className="space-y-4 p-4 sm:p-5">
        {clip.signed_audio_url ? (
          <audio
            ref={audioRef}
            src={clip.signed_audio_url}
            preload="metadata"
            onPlay={() => {
              setIsPlaying(true);
              onPlayingChange?.(true);
            }}
            onPause={() => {
              setIsPlaying(false);
              onPlayingChange?.(false);
            }}
            onEnded={() => {
              const { a, b, active } = loopRef.current;
              if (active && a !== null && b !== null && audioRef.current) {
                audioRef.current.currentTime = a;
                void audioRef.current.play();
                onLoopCompleteRef.current?.();
                return;
              }
              setIsPlaying(false);
              onPlayingChange?.(false);
              onLoopCompleteRef.current?.();
            }}
            onLoadedMetadata={(e) => {
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                setDuration(e.currentTarget.duration);
              }
            }}
          />
        ) : (
          <p className="text-[13px] text-danger">
            Audio URL expired. Refresh the page to reload playback.
          </p>
        )}

        {/* Scrubber Row */}
        <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="md"
              disabled={!clip.signed_audio_url}
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause AI voice" : "Play AI voice"}
              className="h-11 w-11 shrink-0 rounded-full p-0"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Play className="ml-0.5 h-5 w-5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => seekTo(currentTimeRef.current - 5)}
              aria-label="Rewind 5 seconds"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              -5s
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => seekTo(currentTimeRef.current + 5)}
              aria-label="Forward 5 seconds"
            >
              +5s
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex min-w-[180px] flex-1 items-center gap-3">
            <Volume2 className="hidden h-4 w-4 shrink-0 text-text-faint sm:block" aria-hidden="true" />
            <span className="font-mono text-[12px] text-text-muted tabular-nums">
              {formatClockTime(displayTime)}
            </span>

            <div className="relative flex flex-1 items-center">
              <div className="pointer-events-none relative h-2 w-full overflow-hidden rounded-full bg-ring-track">
                {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
                  <div
                    className="absolute inset-y-0 bg-accent/35"
                    style={{ left: `${loopAPct}%`, width: `${loopBPct - loopAPct}%` }}
                  />
                )}
                <div
                  ref={progressBarRef}
                  className="relative h-full rounded-full bg-primary"
                  style={{ width: `${initialProgressPct}%` }}
                />
              </div>
              <input
                ref={scrubberInputRef}
                type="range"
                min={0}
                max={resolvedDuration}
                step={0.05}
                defaultValue={Math.min(displayTime, resolvedDuration)}
                onChange={(e) => seekTo(Number(e.target.value), false)}
                aria-label="Seek AI voice clip"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>

            <span className="font-mono text-[12px] text-text-faint tabular-nums">
              {formatClockTime(resolvedDuration)}
            </span>
          </div>
        </div>

        {/* Speed + Live WPM + A-B Loop row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">A–B Loop:</span>
            <Button
              type="button"
              size="sm"
              variant={loopA !== null ? "secondary" : "outline"}
              onClick={handleSetA}
            >
              Set A{loopA !== null ? ` (${formatClockTime(loopA)})` : ""}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={loopB !== null ? "secondary" : "outline"}
              onClick={handleSetB}
            >
              Set B{loopB !== null ? ` (${formatClockTime(loopB)})` : ""}
            </Button>
            {loopA !== null && loopB !== null && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={loopActive ? "primary" : "secondary"}
                  onClick={() => setLoopActive((v) => !v)}
                >
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                  {loopActive ? "Looping" : "Paused"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={clearLoop}
                  aria-label="Clear loop"
                  className="h-8 w-8 p-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {effectiveWpm > 0 && (
              <Badge variant="default" className="font-mono text-[11px]">
                {effectiveWpm} WPM
              </Badge>
            )}
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Playback speed">
              {SHADOWING_PLAYBACK_RATES.map((rate) => {
                const active = playbackRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={cn(
                      "font-mono rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] font-medium transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* Highlighted Synchronized Transcript */}
      <Card className="p-5 sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-text">Synchronized Script</h2>
            <p className="text-[12px] text-text-muted">
              Click any word to jump there, or click the loop icon on any sentence to repeat it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {wordCount > 0 && (
              <Badge variant="default" className="font-mono text-[11px]">
                {wordCount} words · {formatClockTime(resolvedDuration)}
              </Badge>
            )}
            {loopActive && loopA !== null && loopB !== null && (
              <Badge variant="green" className="font-mono text-[11px]">
                Looping {formatClockTime(loopA)} → {formatClockTime(loopB)}
              </Badge>
            )}
          </div>
        </div>

        <SynchronizedTranscript
          groups={sentenceGroups}
          activeWordIdx={activeWordIdx}
          activeSentenceIdx={activeSentenceIdx}
          loopRange={{ a: loopA, b: loopB, active: loopActive }}
          onWordClick={(startSec) => seekTo(startSec, true)}
          onLoopSentence={handleLoopSentence}
          onClearLoop={clearLoop}
        />
      </Card>
    </div>
  );
}
