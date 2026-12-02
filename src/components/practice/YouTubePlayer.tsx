"use client";

import * as React from "react";
import {
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SHADOWING_PLAYBACK_RATES } from "@/features/shadowing/constants";
import { formatClockTime } from "@/features/shadowing/lib/youtube";
import { cn } from "@/lib/utils";
import type { TranscriptCue } from "@/types/domain";

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube IFrame API requires a browser environment."));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube IFrame API failed to initialize."));
      }
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("Could not load YouTube IFrame API script."));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export interface YouTubeLoopState {
  a: number | null;
  b: number | null;
  active: boolean;
}

export interface YouTubePlayerHandle {
  seekTo: (seconds: number, autoPlay?: boolean) => void;
  play: () => void;
  pause: () => void;
  setLoopRange: (start: number, end: number, autoPlay?: boolean) => void;
  clearLoop: () => void;
}

export interface YouTubePlayerProps {
  youtubeId: string;
  activeCue?: TranscriptCue | null;
  onTimeUpdate?: (seconds: number) => void;
  onPlayingChange?: (isPlaying: boolean) => void;
  onDurationReady?: (durationSeconds: number) => void;
  onLoopComplete?: () => void;
  onLoopChange?: (loop: YouTubeLoopState) => void;
  className?: string;
}

export const YouTubePlayer = React.forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(
  function YouTubePlayer(
    {
      youtubeId,
      activeCue = null,
      onTimeUpdate,
      onPlayingChange,
      onDurationReady,
      onLoopComplete,
      onLoopChange,
      className,
    },
    ref,
  ) {
    const mountRef = React.useRef<HTMLDivElement | null>(null);
    const playerRef = React.useRef<YTPlayerInstance | null>(null);
    const progressBarRef = React.useRef<HTMLDivElement | null>(null);
    const scrubberInputRef = React.useRef<HTMLInputElement | null>(null);

    const [ready, setReady] = React.useState(false);
    const [loadError, setLoadError] = React.useState<string | null>(null);
    const [isPlaying, setIsPlaying] = React.useState(false);
    const [displayTime, setDisplayTime] = React.useState(0);
    const [duration, setDuration] = React.useState(0);
    const [playbackRate, setPlaybackRate] = React.useState<number>(1);
    const [loopA, setLoopA] = React.useState<number | null>(null);
    const [loopB, setLoopB] = React.useState<number | null>(null);
    const [loopActive, setLoopActive] = React.useState(false);

    // High-precision playback clock refs for buttery-smooth 60fps karaoke & tight A-B looping
    const smoothTimeRef = React.useRef(0);
    const anchorYtTimeRef = React.useRef(0);
    const anchorPerfMsRef = React.useRef(0);
    const lastLoopSeekMsRef = React.useRef(0);
    const playbackRateRef = React.useRef(1);
    playbackRateRef.current = playbackRate;

    const loopRef = React.useRef<YouTubeLoopState>({ a: loopA, b: loopB, active: loopActive });
    loopRef.current = { a: loopA, b: loopB, active: loopActive };

    const callbacksRef = React.useRef({
      onTimeUpdate,
      onPlayingChange,
      onDurationReady,
      onLoopComplete,
      onLoopChange,
    });
    callbacksRef.current = {
      onTimeUpdate,
      onPlayingChange,
      onDurationReady,
      onLoopComplete,
      onLoopChange,
    };

    // Notify parent whenever loop range / active state changes
    React.useEffect(() => {
      callbacksRef.current.onLoopChange?.({ a: loopA, b: loopB, active: loopActive });
    }, [loopA, loopB, loopActive]);

    const syncScrubberDom = React.useCallback((timeSec: number, durSec: number) => {
      if (durSec <= 0) return;
      const pct = Math.min(100, Math.max(0, (timeSec / durSec) * 100));
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${pct}%`;
      }
      if (scrubberInputRef.current) {
        scrubberInputRef.current.value = String(Math.min(timeSec, durSec));
      }
    }, []);

    React.useEffect(() => {
      let disposed = false;
      setReady(false);
      setLoadError(null);

      loadYouTubeIframeApi()
        .then((YT) => {
          if (disposed || !mountRef.current) return;
          mountRef.current.innerHTML = "";
          const innerDiv = document.createElement("div");
          innerDiv.className = "h-full w-full";
          mountRef.current.appendChild(innerDiv);

          const instance = new YT.Player(innerDiv, {
            videoId: youtubeId,
            width: "100%",
            height: "100%",
            playerVars: {
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              enablejsapi: 1,
            },
            events: {
              onReady: (event) => {
                if (disposed) return;
                setReady(true);
                const dur = event.target.getDuration();
                if (Number.isFinite(dur) && dur > 0) {
                  setDuration(dur);
                  callbacksRef.current.onDurationReady?.(dur);
                }
              },
              onStateChange: (event) => {
                if (disposed) return;
                const playing = event.data === YT.PlayerState.PLAYING;
                if (playing) {
                  try {
                    const t = event.target.getCurrentTime();
                    if (Number.isFinite(t)) {
                      anchorYtTimeRef.current = t;
                      anchorPerfMsRef.current = performance.now();
                      smoothTimeRef.current = t;
                    }
                  } catch {
                    // ignore
                  }
                }
                setIsPlaying(playing);
                callbacksRef.current.onPlayingChange?.(playing);
                if (event.data === YT.PlayerState.ENDED) {
                  const { a, b, active } = loopRef.current;
                  if (active && a !== null && b !== null) {
                    event.target.seekTo(a, true);
                    event.target.playVideo();
                    callbacksRef.current.onLoopComplete?.();
                    return;
                  }
                  callbacksRef.current.onLoopComplete?.();
                }
              },
            },
          });

          playerRef.current = instance;
        })
        .catch((err) => {
          if (!disposed) {
            setLoadError(
              err instanceof Error ? err.message : "Could not load YouTube player.",
            );
          }
        });

      return () => {
        disposed = true;
        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch {
            // ignore teardown error
          }
          playerRef.current = null;
        }
      };
    }, [youtubeId]);

    // Smooth 60fps interpolated clock while playing (re-anchored to YT player every ~200ms)
    // plus low-rate sync when paused so seeking inside the YouTube iframe still updates transcript.
    React.useEffect(() => {
      if (!ready) return;

      if (!isPlaying) {
        const pausedInterval = window.setInterval(() => {
          const player = playerRef.current;
          if (!player) return;
          try {
            const t = player.getCurrentTime();
            const dur = player.getDuration();
            if (Number.isFinite(dur) && dur > 0 && Math.abs(dur - duration) > 0.5) {
              setDuration(dur);
              callbacksRef.current.onDurationReady?.(dur);
            }
            if (Number.isFinite(t) && Math.abs(t - smoothTimeRef.current) > 0.1) {
              smoothTimeRef.current = t;
              anchorYtTimeRef.current = t;
              anchorPerfMsRef.current = performance.now();
              setDisplayTime(t);
              syncScrubberDom(t, dur > 0 ? dur : duration);
              callbacksRef.current.onTimeUpdate?.(t);
            }
          } catch {
            // ignore
          }
        }, 300);

        return () => window.clearInterval(pausedInterval);
      }

      let rafId: number;
      let lastAnchorPollMs = 0;
      let lastWholeSec = -1;

      const tick = (now: number) => {
        const player = playerRef.current;
        if (player) {
          // Re-anchor against actual YouTube player time every ~180ms
          if (now - lastAnchorPollMs >= 180) {
            lastAnchorPollMs = now;
            try {
              const ytTime = player.getCurrentTime();
              if (Number.isFinite(ytTime)) {
                // Smooth drift correction if close; snap immediately on manual seek
                const predicted =
                  anchorYtTimeRef.current +
                  ((now - anchorPerfMsRef.current) / 1000) * playbackRateRef.current;
                const drift = Math.abs(ytTime - predicted);
                if (drift > 0.35 || anchorPerfMsRef.current === 0) {
                  anchorYtTimeRef.current = ytTime;
                } else {
                  anchorYtTimeRef.current = predicted * 0.35 + ytTime * 0.65;
                }
                anchorPerfMsRef.current = now;
              }
              const dur = player.getDuration();
              if (Number.isFinite(dur) && dur > 0 && Math.abs(dur - duration) > 0.5) {
                setDuration(dur);
                callbacksRef.current.onDurationReady?.(dur);
              }
            } catch {
              // ignore
            }
          }

          let t =
            anchorPerfMsRef.current > 0
              ? anchorYtTimeRef.current +
                ((now - anchorPerfMsRef.current) / 1000) * playbackRateRef.current
              : smoothTimeRef.current;
          if (duration > 0) {
            t = Math.min(duration, Math.max(0, t));
          }

          // Tight A-B loop enforcement with 300ms seek cooldown so YT buffering never double-fires
          const { a, b, active } = loopRef.current;
          if (
            active &&
            a !== null &&
            b !== null &&
            b > a + 0.25 &&
            t >= b &&
            now - lastLoopSeekMsRef.current > 300
          ) {
            lastLoopSeekMsRef.current = now;
            player.seekTo(a, true);
            anchorYtTimeRef.current = a;
            anchorPerfMsRef.current = now;
            t = a;
            callbacksRef.current.onLoopComplete?.();
          }

          smoothTimeRef.current = t;
          syncScrubberDom(t, duration);
          callbacksRef.current.onTimeUpdate?.(t);

          const wholeSec = Math.floor(t);
          if (wholeSec !== lastWholeSec) {
            lastWholeSec = wholeSec;
            setDisplayTime(t);
          }
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [ready, isPlaying, duration, syncScrubberDom]);

    const applySeek = React.useCallback(
      (seconds: number, autoPlay: boolean) => {
        const player = playerRef.current;
        if (!player) return;
        const clamped = Math.max(0, duration > 0 ? Math.min(duration, seconds) : seconds);
        player.seekTo(clamped, true);
        smoothTimeRef.current = clamped;
        anchorYtTimeRef.current = clamped;
        anchorPerfMsRef.current = performance.now();
        setDisplayTime(clamped);
        syncScrubberDom(clamped, duration);
        callbacksRef.current.onTimeUpdate?.(clamped);
        if (autoPlay) {
          player.playVideo();
        }
      },
      [duration, syncScrubberDom],
    );

    React.useImperativeHandle(
      ref,
      () => ({
        seekTo(seconds: number, autoPlay = true) {
          applySeek(seconds, autoPlay);
        },
        play() {
          playerRef.current?.playVideo();
        },
        pause() {
          playerRef.current?.pauseVideo();
        },
        setLoopRange(start: number, end: number, autoPlay = true) {
          const safeStart = Math.max(0, start);
          const safeEnd = Math.max(safeStart + 0.35, end);
          setLoopA(safeStart);
          setLoopB(safeEnd);
          setLoopActive(true);
          lastLoopSeekMsRef.current = performance.now();
          applySeek(safeStart, autoPlay);
        },
        clearLoop() {
          setLoopA(null);
          setLoopB(null);
          setLoopActive(false);
        },
      }),
      [applySeek],
    );

    function handleTogglePlay() {
      const player = playerRef.current;
      if (!player) return;
      if (isPlaying) {
        player.pauseVideo();
      } else {
        player.playVideo();
      }
    }

    function handleSkip(deltaSec: number) {
      applySeek(smoothTimeRef.current + deltaSec, false);
    }

    function handleRateChange(rate: number) {
      setPlaybackRate(rate);
      playerRef.current?.setPlaybackRate(rate);
    }

    function handleSetA() {
      const nextA = Math.round(smoothTimeRef.current * 10) / 10;
      setLoopA(nextA);
      if (loopB !== null && loopB <= nextA) {
        setLoopB(null);
        setLoopActive(false);
      }
    }

    function handleSetB() {
      const nextB = Math.round(smoothTimeRef.current * 10) / 10;
      const effectiveA = loopA ?? Math.max(0, nextB - 5);
      if (nextB <= effectiveA + 0.3) return;
      setLoopA(effectiveA);
      setLoopB(nextB);
      setLoopActive(true);
      lastLoopSeekMsRef.current = performance.now();
      applySeek(effectiveA, true);
    }

    function handleRepeatSentence() {
      if (!activeCue) return;
      setLoopA(activeCue.start);
      setLoopB(activeCue.end);
      setLoopActive(true);
      lastLoopSeekMsRef.current = performance.now();
      applySeek(activeCue.start, true);
    }

    function handleClearLoop() {
      setLoopA(null);
      setLoopB(null);
      setLoopActive(false);
    }

    const effectiveDuration = Math.max(1, duration);
    const initialProgressPct =
      duration > 0 ? Math.min(100, Math.max(0, (displayTime / effectiveDuration) * 100)) : 0;
    const loopAPct =
      duration > 0 && loopA !== null
        ? Math.min(100, Math.max(0, (loopA / effectiveDuration) * 100))
        : null;
    const loopBPct =
      duration > 0 && loopB !== null
        ? Math.min(100, Math.max(0, (loopB / effectiveDuration) * 100))
        : null;

    return (
      <div className={cn("space-y-3", className)}>
        {/* 16:9 YouTube IFrame Container */}
        <div className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-lg)] border border-border bg-bg-subtle shadow-card">
          <div ref={mountRef} className="h-full w-full" />
          {loadError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface p-6 text-center">
              <p className="text-[15px] font-semibold text-danger">YouTube player unavailable</p>
              <p className="mt-1 text-[13px] text-text-muted">{loadError}</p>
            </div>
          )}
        </div>

        {/* Shadowing Playback Controls Bar */}
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-3.5 shadow-card">
          {/* Transport + Scrubber Bar (matching AI 1-Minute Voice player) */}
          <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={!ready}
                onClick={handleTogglePlay}
                aria-label={isPlaying ? "Pause video" : "Play video"}
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                {isPlaying ? "Pause" : "Play"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!ready}
                onClick={() => handleSkip(-5)}
                aria-label="Rewind 5 seconds"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                -5s
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!ready}
                onClick={() => handleSkip(5)}
                aria-label="Forward 5 seconds"
              >
                +5s
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="flex min-w-[160px] flex-1 items-center gap-2.5">
              <span className="font-mono text-[12px] text-text-muted tabular-nums">
                {formatClockTime(displayTime)}
              </span>

              <div className="relative flex flex-1 items-center">
                <div className="pointer-events-none relative h-2 w-full overflow-hidden rounded-full bg-ring-track">
                  {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
                    <div
                      className="absolute inset-y-0 bg-accent/40"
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
                  max={effectiveDuration}
                  step={0.1}
                  disabled={!ready || duration <= 0}
                  defaultValue={Math.min(displayTime, effectiveDuration)}
                  onChange={(e) => applySeek(Number(e.target.value), false)}
                  aria-label="Seek video timeline"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                />
              </div>

              <span className="font-mono text-[12px] text-text-faint tabular-nums">
                {duration > 0 ? formatClockTime(duration) : "--:--"}
              </span>
            </div>
          </div>

          {/* A-B Loop & Speed row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-medium text-text-muted">A–B Loop:</span>
              <Button
                type="button"
                size="sm"
                variant={loopA !== null ? "secondary" : "outline"}
                disabled={!ready}
                onClick={handleSetA}
              >
                Set A{loopA !== null ? ` (${formatClockTime(loopA)})` : ""}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={loopB !== null ? "secondary" : "outline"}
                disabled={!ready}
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
                    {loopActive ? "Looping" : "Loop paused"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleClearLoop}
                    aria-label="Clear A-B loop"
                    className="h-8 w-8 p-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </>
              )}

              {activeCue && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!ready}
                  onClick={handleRepeatSentence}
                >
                  <Repeat1 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Loop line
                </Button>
              )}

              {loopActive && loopA !== null && loopB !== null && (
                <Badge variant="green" className="font-mono text-[11px]">
                  {formatClockTime(loopA)} → {formatClockTime(loopB)}
                </Badge>
              )}
            </div>

            {/* Speed selector */}
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Playback speed">
              {SHADOWING_PLAYBACK_RATES.map((rate) => {
                const active = playbackRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    disabled={!ready}
                    onClick={() => handleRateChange(rate)}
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
      </div>
    );
  },
);
