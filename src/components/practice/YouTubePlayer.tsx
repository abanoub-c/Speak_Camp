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
      className,
    },
    ref,
  ) {
    const mountRef = React.useRef<HTMLDivElement | null>(null);
    const playerRef = React.useRef<YTPlayerInstance | null>(null);

    const [ready, setReady] = React.useState(false);
    const [loadError, setLoadError] = React.useState<string | null>(null);
    const [isPlaying, setIsPlaying] = React.useState(false);
    const [currentTime, setCurrentTime] = React.useState(0);
    const [duration, setDuration] = React.useState(0);
    const [playbackRate, setPlaybackRate] = React.useState<number>(1);
    const [loopA, setLoopA] = React.useState<number | null>(null);
    const [loopB, setLoopB] = React.useState<number | null>(null);
    const [loopActive, setLoopActive] = React.useState(false);

    // Keep latest callbacks & loop state in refs for the polling timer
    const loopRef = React.useRef({ a: loopA, b: loopB, active: loopActive });
    loopRef.current = { a: loopA, b: loopB, active: loopActive };

    const callbacksRef = React.useRef({
      onTimeUpdate,
      onPlayingChange,
      onDurationReady,
      onLoopComplete,
    });
    callbacksRef.current = {
      onTimeUpdate,
      onPlayingChange,
      onDurationReady,
      onLoopComplete,
    };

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
                setIsPlaying(playing);
                callbacksRef.current.onPlayingChange?.(playing);
                if (event.data === YT.PlayerState.ENDED) {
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

    // 150ms polling loop for smooth transcript sync & A-B looping
    React.useEffect(() => {
      if (!ready) return;
      const interval = window.setInterval(() => {
        const player = playerRef.current;
        if (!player) return;
        let t = 0;
        try {
          t = player.getCurrentTime();
        } catch {
          return;
        }
        if (!Number.isFinite(t)) return;

        setCurrentTime(t);
        callbacksRef.current.onTimeUpdate?.(t);

        const { a, b, active } = loopRef.current;
        if (active && a !== null && b !== null && b > a + 0.3 && t >= b) {
          player.seekTo(a, true);
          callbacksRef.current.onLoopComplete?.();
        }
      }, 150);

      return () => window.clearInterval(interval);
    }, [ready]);

    React.useImperativeHandle(
      ref,
      () => ({
        seekTo(seconds: number, autoPlay = true) {
          const player = playerRef.current;
          if (!player) return;
          const clamped = Math.max(0, seconds);
          player.seekTo(clamped, true);
          setCurrentTime(clamped);
          callbacksRef.current.onTimeUpdate?.(clamped);
          if (autoPlay) {
            player.playVideo();
          }
        },
        play() {
          playerRef.current?.playVideo();
        },
        pause() {
          playerRef.current?.pauseVideo();
        },
        setLoopRange(start: number, end: number, autoPlay = true) {
          const safeStart = Math.max(0, start);
          const safeEnd = Math.max(safeStart + 0.5, end);
          setLoopA(safeStart);
          setLoopB(safeEnd);
          setLoopActive(true);
          const player = playerRef.current;
          if (player) {
            player.seekTo(safeStart, true);
            if (autoPlay) player.playVideo();
          }
        },
        clearLoop() {
          setLoopA(null);
          setLoopB(null);
          setLoopActive(false);
        },
      }),
      [],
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
      const player = playerRef.current;
      if (!player) return;
      const next = Math.max(0, Math.min(duration || 99999, currentTime + deltaSec));
      player.seekTo(next, true);
      setCurrentTime(next);
      callbacksRef.current.onTimeUpdate?.(next);
    }

    function handleRateChange(rate: number) {
      setPlaybackRate(rate);
      playerRef.current?.setPlaybackRate(rate);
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
      const effectiveA = loopA ?? Math.max(0, nextB - 5);
      if (nextB <= effectiveA + 0.3) return;
      setLoopA(effectiveA);
      setLoopB(nextB);
      setLoopActive(true);
      playerRef.current?.seekTo(effectiveA, true);
    }

    function handleRepeatSentence() {
      if (!activeCue) return;
      setLoopA(activeCue.start);
      setLoopB(activeCue.end);
      setLoopActive(true);
      playerRef.current?.seekTo(activeCue.start, true);
      playerRef.current?.playVideo();
    }

    function handleClearLoop() {
      setLoopA(null);
      setLoopB(null);
      setLoopActive(false);
    }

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
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Transport + Skip */}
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
              <span className="font-mono ml-1 text-[12px] text-text-muted tabular-nums">
                {formatClockTime(currentTime)}
                {duration > 0 ? ` / ${formatClockTime(duration)}` : ""}
              </span>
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

          {/* A-B Loop & Sentence Repeat row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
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
            </div>

            {activeCue && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!ready}
                  onClick={handleRepeatSentence}
                >
                  <Repeat1 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Loop active line
                </Button>
                {loopActive && loopA !== null && loopB !== null && (
                  <Badge variant="green" className="font-mono text-[11px]">
                    {formatClockTime(loopA)} → {formatClockTime(loopB)}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
);
