"use client";

import * as React from "react";
import {
  Pause,
  Play,
  Repeat,
  Repeat1,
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
import { cn } from "@/lib/utils";
import type { AiClipRecord } from "@/types/domain";

export interface AiClipPlayerProps {
  clip: AiClipRecord;
  onPlayingChange?: (isPlaying: boolean) => void;
  onLoopComplete?: () => void;
  className?: string;
}

/**
 * Dedicated AI 1-minute shadowing audio player with live word & sentence highlighting,
 * click-any-word seeking, speed controls (0.5x–1.25x), A-B loop, and sentence repeat.
 */
export function AiClipPlayer({
  clip,
  onPlayingChange,
  onLoopComplete,
  className,
}: AiClipPlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [duration, setDuration] = React.useState(Math.max(1, clip.duration_seconds));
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

  // Reset playback state when switching clips
  React.useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(Math.max(1, clip.duration_seconds));
    const nextRate =
      clip.audio_path.endsWith(".mp3") && clip.speed >= 0.5 && clip.speed <= 1.25 ? clip.speed : 1;
    setPlaybackRate(nextRate);
    setLoopA(null);
    setLoopB(null);
    setLoopActive(false);
  }, [clip.id, clip.duration_seconds, clip.audio_path, clip.speed]);

  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate]);

  // Smooth 60fps progress + tight A-B loop enforcement while playing
  React.useEffect(() => {
    if (!isPlaying) return;
    let rafId: number;
    const tick = () => {
      const el = audioRef.current;
      if (el) {
        const t = el.currentTime;
        setCurrentTime(t);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
        const { a, b, active } = loopRef.current;
        if (active && a !== null && b !== null && b > a + 0.25 && t >= b) {
          el.currentTime = a;
          setCurrentTime(a);
          onLoopCompleteRef.current?.();
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const resolvedDuration =
    Number.isFinite(duration) && duration > 0 ? duration : Math.max(1, clip.duration_seconds);

  const timings = React.useMemo(() => {
    if (clip.word_timings.length > 0) return clip.word_timings;
    return buildAiClipWordTimings(clip.script, resolvedDuration);
  }, [clip.word_timings, clip.script, resolvedDuration]);

  const sentenceGroups = React.useMemo(() => groupTimingsBySentence(timings), [timings]);
  const activeWordIdx = React.useMemo(
    () => (currentTime > 0.02 || isPlaying ? findActiveWordIndex(timings, currentTime) : -1),
    [timings, currentTime, isPlaying],
  );
  const activeSentenceIdx =
    activeWordIdx >= 0 ? timings[activeWordIdx]?.sentenceIndex ?? -1 : -1;

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  }

  function seekTo(seconds: number, autoPlay = false) {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(resolvedDuration, seconds));
    el.currentTime = clamped;
    setCurrentTime(clamped);
    if (autoPlay && el.paused) {
      void el.play();
    }
  }

  function handleLoopSentence(start: number, end: number) {
    setLoopA(start);
    setLoopB(end);
    setLoopActive(true);
    seekTo(start, true);
  }

  function handleSetA() {
    const nextA = Math.round(currentTime * 10) / 10;
    setLoopA(nextA);
    if (loopB !== null && loopB <= nextA) {
      setLoopB(null);
      setLoopActive(false);
    }
  }

  function handleSetB() {
    const nextB = Math.round(currentTime * 10) / 10;
    const effectiveA = loopA ?? Math.max(0, nextB - 4);
    if (nextB <= effectiveA + 0.25) return;
    setLoopA(effectiveA);
    setLoopB(nextB);
    setLoopActive(true);
    seekTo(effectiveA, true);
  }

  function clearLoop() {
    setLoopA(null);
    setLoopB(null);
    setLoopActive(false);
  }

  const progressPct = Math.min(100, Math.max(0, (currentTime / resolvedDuration) * 100));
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
              onClick={() => seekTo(currentTime - 5)}
              aria-label="Rewind 5 seconds"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              -5s
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => seekTo(currentTime + 5)}
              aria-label="Forward 5 seconds"
            >
              +5s
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex min-w-[180px] flex-1 items-center gap-3">
            <Volume2 className="hidden h-4 w-4 shrink-0 text-text-faint sm:block" aria-hidden="true" />
            <span className="font-mono text-[12px] text-text-muted tabular-nums">
              {formatClockTime(currentTime)}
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
                  className="relative h-full rounded-full bg-primary"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={resolvedDuration}
                step={0.05}
                value={Math.min(currentTime, resolvedDuration)}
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

        {/* Speed + A-B Loop row */}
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
      </Card>

      {/* Highlighted Synchronized Transcript */}
      <Card className="p-5 sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-text">Synchronized Script</h2>
            <p className="text-[12px] text-text-muted">
              Click any word to jump there, or click the loop icon to repeat a single sentence.
            </p>
          </div>
          {loopActive && loopA !== null && loopB !== null && (
            <Badge variant="green" className="font-mono text-[11px]">
              Looping {formatClockTime(loopA)} → {formatClockTime(loopB)}
            </Badge>
          )}
        </div>

        <div className="space-y-2.5">
          {sentenceGroups.map((group) => {
            const isActiveSentence = group.sentenceIndex === activeSentenceIdx;
            return (
              <div
                key={group.sentenceIndex}
                className={cn(
                  "group flex items-start justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors",
                  isActiveSentence
                    ? "border-primary/40 bg-primary-soft/45"
                    : "border-transparent bg-bg-subtle/60 hover:border-border",
                )}
              >
                <p className="flex-1 text-[16px] leading-[1.8] text-text">
                  {group.words.map((word) => {
                    const isActiveWord = word.globalIndex === activeWordIdx;
                    return (
                      <React.Fragment key={word.globalIndex}>
                        <button
                          type="button"
                          onClick={() => seekTo(word.start, true)}
                          className={cn(
                            "inline rounded px-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-focus",
                            isActiveWord
                              ? "bg-primary font-semibold text-primary-fg"
                              : isActiveSentence
                                ? "text-text hover:bg-surface-2"
                                : "text-text-muted hover:text-text",
                          )}
                        >
                          {word.w}
                        </button>{" "}
                      </React.Fragment>
                    );
                  })}
                </p>

                <button
                  type="button"
                  onClick={() => handleLoopSentence(group.start, group.end)}
                  aria-label={`Loop sentence ${group.sentenceIndex + 1}`}
                  title="Loop this sentence"
                  className="mt-1 shrink-0 rounded-[var(--radius-sm)] p-1.5 text-text-faint transition-colors hover:bg-surface hover:text-accent"
                >
                  <Repeat1 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
