"use client";

import * as React from "react";
import { Repeat1 } from "lucide-react";
import type { SentenceTimingGroup } from "@/features/shadowing/lib/word-timings";
import { formatClockTime } from "@/features/shadowing/lib/youtube";
import { cn } from "@/lib/utils";

export interface ActiveLoopRange {
  a: number | null;
  b: number | null;
  active: boolean;
}

export interface SynchronizedTranscriptProps {
  groups: readonly SentenceTimingGroup[];
  activeWordIdx: number;
  activeSentenceIdx: number;
  loopRange?: ActiveLoopRange;
  showTimestamps?: boolean;
  autoScroll?: boolean;
  compact?: boolean;
  onWordClick: (startSec: number) => void;
  onLoopSentence: (startSec: number, endSec: number) => void;
  onClearLoop?: () => void;
  className?: string;
}

interface PillRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SentenceRowProps {
  group: SentenceTimingGroup;
  isActiveSentence: boolean;
  activeWordIdx: number;
  isLoopingThisSentence: boolean;
  showTimestamps: boolean;
  compact: boolean;
  autoScroll: boolean;
  onWordClick: (startSec: number) => void;
  onToggleLoop: (group: SentenceTimingGroup, currentlyLooping: boolean) => void;
}

const SentenceRow = React.memo(function SentenceRow({
  group,
  isActiveSentence,
  activeWordIdx,
  isLoopingThisSentence,
  showTimestamps,
  compact,
  autoScroll,
  onWordClick,
  onToggleLoop,
}: SentenceRowProps) {
  const rowRef = React.useRef<HTMLDivElement | null>(null);
  const wordsContainerRef = React.useRef<HTMLParagraphElement | null>(null);
  const wordRefs = React.useRef<Map<number, HTMLButtonElement>>(new Map());
  const prevRectRef = React.useRef<PillRect | null>(null);

  const [pillRect, setPillRect] = React.useState<PillRect | null>(null);
  const [animatePill, setAnimatePill] = React.useState(false);

  const measureActiveWord = React.useCallback(
    (allowAnimate: boolean) => {
      if (!isActiveSentence || activeWordIdx < 0) {
        prevRectRef.current = null;
        setPillRect(null);
        setAnimatePill(false);
        return;
      }

      const btn = wordRefs.current.get(activeWordIdx);
      if (!btn) {
        prevRectRef.current = null;
        setPillRect(null);
        return;
      }

      const next: PillRect = {
        left: btn.offsetLeft,
        top: btn.offsetTop,
        width: btn.offsetWidth,
        height: btn.offsetHeight,
      };

      const prev = prevRectRef.current;
      // Snap cleanly on initial sentence entry (avoid flying in from 0,0) or resize;
      // glide smoothly on same-line and wrapped-line word transitions inside this sentence.
      const shouldAnimate = Boolean(allowAnimate && prev !== null);
      prevRectRef.current = next;
      setAnimatePill(shouldAnimate);
      setPillRect(next);
    },
    [isActiveSentence, activeWordIdx],
  );

  React.useLayoutEffect(() => {
    measureActiveWord(true);
  }, [measureActiveWord]);

  // Re-measure cleanly on container width changes (responsive resize / sidebar toggle)
  React.useEffect(() => {
    const container = wordsContainerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      measureActiveWord(false);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [measureActiveWord]);

  // Gently keep active sentence visible when auto-scroll is enabled
  React.useEffect(() => {
    if (!autoScroll || !isActiveSentence || !rowRef.current) return;
    rowRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [autoScroll, isActiveSentence]);

  return (
    <div
      ref={rowRef}
      className={cn(
        "group flex items-start justify-between gap-2.5 rounded-[var(--radius-md)] border transition-colors duration-150",
        compact ? "px-3 py-2" : "px-3.5 py-2.5",
        isLoopingThisSentence
          ? "border-accent/60 bg-accent-soft/35"
          : isActiveSentence
            ? "border-primary/45 bg-primary-soft/45"
            : "border-transparent bg-bg-subtle/60 hover:border-border hover:bg-surface-2/60",
      )}
    >
      {showTimestamps && (
        <button
          type="button"
          onClick={() => onWordClick(group.start)}
          aria-label={`Jump to ${formatClockTime(group.start)}`}
          className={cn(
            "font-mono mt-1 shrink-0 rounded px-1 py-0.5 text-[11px] tabular-nums transition-colors hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-focus",
            isActiveSentence ? "font-semibold text-primary" : "text-text-faint",
          )}
        >
          {formatClockTime(group.start)}
        </button>
      )}

      <p
        ref={wordsContainerRef}
        className={cn(
          "relative flex-1 select-none",
          compact ? "text-[14px] leading-[1.85]" : "text-[16px] leading-[1.95]",
        )}
      >
        {/* GPU-accelerated sliding highlight pill (zero font-weight reflow jitter) */}
        {isActiveSentence && pillRect && (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute left-0 top-0 z-0 rounded-[6px] bg-primary shadow-sm will-change-transform motion-reduce:transition-none",
              animatePill
                ? "transition-[transform,width,height] duration-150 ease-out"
                : "transition-none",
            )}
            style={{
              transform: `translate3d(${pillRect.left}px, ${pillRect.top}px, 0)`,
              width: `${pillRect.width}px`,
              height: `${pillRect.height}px`,
            }}
          />
        )}

        {group.words.map((word) => {
          const isActiveWord = isActiveSentence && word.globalIndex === activeWordIdx;
          const isSpoken = activeWordIdx >= 0 && word.globalIndex < activeWordIdx;
          return (
            <React.Fragment key={word.globalIndex}>
              <button
                ref={(node) => {
                  if (node) {
                    wordRefs.current.set(word.globalIndex, node);
                  } else {
                    wordRefs.current.delete(word.globalIndex);
                  }
                }}
                type="button"
                onClick={() => onWordClick(word.start)}
                className={cn(
                  // Consistent font-medium across all states prevents horizontal reflow/jiggle!
                  "relative z-10 inline-block rounded-[6px] px-1 py-0.5 font-medium transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-focus",
                  isActiveWord
                    ? "text-primary-fg"
                    : isActiveSentence
                      ? isSpoken
                        ? "text-text hover:bg-surface/60"
                        : "text-text/80 hover:bg-surface/60"
                      : isSpoken
                        ? "text-text/75 hover:bg-surface-2 hover:text-text"
                        : "text-text-muted hover:bg-surface-2 hover:text-text",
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
        aria-pressed={isLoopingThisSentence}
        onClick={() => onToggleLoop(group, isLoopingThisSentence)}
        aria-label={
          isLoopingThisSentence
            ? `Stop looping line ${group.sentenceIndex + 1}`
            : `Loop line ${group.sentenceIndex + 1}`
        }
        title={isLoopingThisSentence ? "Stop looping this line" : "Loop this line"}
        className={cn(
          "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border transition-colors focus-visible:outline-2 focus-visible:outline-focus",
          isLoopingThisSentence
            ? "border-accent bg-accent text-primary-fg shadow-sm"
            : "border-transparent text-text-faint hover:border-border hover:bg-surface hover:text-accent",
        )}
      >
        <Repeat1 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
});

/**
 * Shared synchronized karaoke transcript bar used by both AI 1-Minute Voice
 * and YouTube Video Shadowing. Provides glitch-free sliding word highlights,
 * click-any-word seeking, and always-visible per-sentence loop toggles.
 */
export function SynchronizedTranscript({
  groups,
  activeWordIdx,
  activeSentenceIdx,
  loopRange,
  showTimestamps = false,
  autoScroll = false,
  compact = false,
  onWordClick,
  onLoopSentence,
  onClearLoop,
  className,
}: SynchronizedTranscriptProps) {
  const handleToggleLoop = React.useCallback(
    (group: SentenceTimingGroup, currentlyLooping: boolean) => {
      if (currentlyLooping && onClearLoop) {
        onClearLoop();
        return;
      }
      onLoopSentence(group.start, group.end);
    },
    [onClearLoop, onLoopSentence],
  );

  return (
    <div className={cn(compact ? "space-y-1.5" : "space-y-2.5", className)}>
      {groups.map((group) => {
        const isActiveSentence = group.sentenceIndex === activeSentenceIdx;
        const isLoopingThisSentence = Boolean(
          loopRange?.active &&
            loopRange.a !== null &&
            loopRange.b !== null &&
            Math.abs(loopRange.a - group.start) <= 0.2 &&
            Math.abs(loopRange.b - group.end) <= 0.25,
        );

        return (
          <SentenceRow
            key={group.sentenceIndex}
            group={group}
            isActiveSentence={isActiveSentence}
            activeWordIdx={isActiveSentence ? activeWordIdx : -1}
            isLoopingThisSentence={isLoopingThisSentence}
            showTimestamps={showTimestamps}
            compact={compact}
            autoScroll={autoScroll}
            onWordClick={onWordClick}
            onToggleLoop={handleToggleLoop}
          />
        );
      })}
    </div>
  );
}
