"use client";

import * as React from "react";
import { AlertTriangle, Check, Info, Pause, Repeat2, Volume2, VolumeX, X } from "lucide-react";
import { WordPronunciationCoach } from "@/components/practice/WordPronunciationCoach";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { calculateFillerMetrics } from "@/lib/metrics/fillers";
import { cn } from "@/lib/utils";
import type {
  FillerOccurrence,
  GrammarErrorItem,
  MispronouncedWord,
  PauseSegment,
  RepairItem,
  WordTiming,
} from "@/types/domain";

export type HighlightLayer = "fillers" | "pauses" | "grammar" | "pronunciation" | "repairs";

export interface TranscriptViewProps {
  transcript: string;
  pauses?: readonly PauseSegment[];
  words?: readonly WordTiming[] | null;
  longPauseMs?: number;
  durationSec?: number;
  userFillerWords?: readonly string[];
  aiFillers?: readonly FillerOccurrence[];
  grammarErrors?: readonly GrammarErrorItem[];
  mispronouncedWords?: readonly MispronouncedWord[];
  repairs?: readonly RepairItem[];
  className?: string;
}

interface InlineSpan {
  start: number;
  end: number;
  kind: "grammar" | "filler" | "pronunciation" | "repair";
  grammar?: GrammarErrorItem;
  pronunciation?: MispronouncedWord;
  repair?: RepairItem;
}

interface PauseMarker {
  charOffset: number;
  durationSec: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findNonOverlappingSubstring(
  text: string,
  needle: string,
  taken: Array<{ start: number; end: number }>,
): { start: number; end: number } | null {
  const clean = needle.trim();
  if (!clean) return null;

  const lowerText = text.toLowerCase();
  const lowerNeedle = clean.toLowerCase();
  let searchFrom = 0;

  while (searchFrom < lowerText.length) {
    const idx = lowerText.indexOf(lowerNeedle, searchFrom);
    if (idx === -1) return null;
    const end = idx + lowerNeedle.length;
    const overlaps = taken.some((r) => idx < r.end && end > r.start);
    if (!overlaps) {
      return { start: idx, end };
    }
    searchFrom = idx + 1;
  }

  return null;
}

function computePauseMarkers(
  transcript: string,
  pauses: readonly PauseSegment[],
  longPauseMs: number,
  durationSec: number,
  words?: readonly WordTiming[] | null,
): PauseMarker[] {
  const longSec = longPauseMs / 1000;
  const longPauses = pauses.filter((p) => p.end - p.start >= longSec - 1e-6);
  if (longPauses.length === 0 || !transcript.trim()) return [];

  // Map each long pause to the nearest word boundary character offset.
  const spaceOffsets: number[] = [];
  for (let i = 0; i < transcript.length; i++) {
    if (transcript[i] === " ") spaceOffsets.push(i);
  }

  const totalDur =
    durationSec > 0
      ? durationSec
      : Math.max(
          ...pauses.map((p) => p.end),
          ...(words?.map((w) => w.end) ?? [1]),
        );

  const markers: PauseMarker[] = [];

  for (const pause of longPauses) {
    const pauseDur = Math.round((pause.end - pause.start) * 10) / 10;
    let ratio = totalDur > 0 ? Math.max(0.02, Math.min(0.98, pause.start / totalDur)) : 0.5;

    // If word timestamps exist, place accurately after the last word spoken before pause.start.
    if (words && words.length > 0) {
      let wordsBefore = 0;
      for (const w of words) {
        if (w.end <= pause.start + 0.1) {
          wordsBefore += 1;
        }
      }
      ratio = Math.max(0.02, Math.min(0.98, wordsBefore / words.length));
    }

    const approxChar = Math.round(transcript.length * ratio);
    let bestOffset = approxChar;
    if (spaceOffsets.length > 0) {
      bestOffset = spaceOffsets.reduce((best, curr) =>
        Math.abs(curr - approxChar) < Math.abs(best - approxChar) ? curr : best,
      );
    }

    markers.push({ charOffset: bestOffset, durationSec: pauseDur });
  }

  return markers.sort((a, b) => a.charOffset - b.charOffset);
}

export function TranscriptView({
  transcript,
  pauses = [],
  words = null,
  longPauseMs = 1000,
  durationSec = 0,
  userFillerWords,
  aiFillers = [],
  grammarErrors = [],
  mispronouncedWords = [],
  repairs = [],
  className,
}: TranscriptViewProps) {
  const [activeLayers, setActiveLayers] = React.useState<Record<HighlightLayer, boolean>>({
    fillers: true,
    pauses: true,
    grammar: true,
    pronunciation: true,
    repairs: true,
  });

  const [selectedGrammar, setSelectedGrammar] = React.useState<GrammarErrorItem | null>(null);
  const [selectedPronunciation, setSelectedPronunciation] =
    React.useState<MispronouncedWord | null>(null);

  const fillerAnalysis = React.useMemo(
    () =>
      calculateFillerMetrics({
        transcript,
        durationSec: durationSec || 60,
        wordCount: Math.max(1, transcript.trim().split(/\s+/).length),
        userFillerWords,
        aiFillers,
      }),
    [transcript, durationSec, userFillerWords, aiFillers],
  );

  const pauseMarkers = React.useMemo(
    () => computePauseMarkers(transcript, pauses, longPauseMs, durationSec, words),
    [transcript, pauses, longPauseMs, durationSec, words],
  );

  // Build non-overlapping inline spans ordered by priority: grammar > repairs > pronunciation > fillers.
  const spans = React.useMemo(() => {
    const collected: InlineSpan[] = [];
    const taken: Array<{ start: number; end: number }> = [];

    if (activeLayers.grammar) {
      for (const err of grammarErrors) {
        const match = findNonOverlappingSubstring(transcript, err.original, taken);
        if (match) {
          taken.push(match);
          collected.push({ ...match, kind: "grammar", grammar: err });
        }
      }
    }

    if (activeLayers.repairs) {
      for (const repair of repairs) {
        const match = findNonOverlappingSubstring(transcript, repair.text, taken);
        if (match) {
          taken.push(match);
          collected.push({ ...match, kind: "repair", repair });
        }
      }
    }

    if (activeLayers.pronunciation) {
      for (const pron of mispronouncedWords) {
        const regex = new RegExp(`\\b${escapeRegExp(pron.word.trim())}\\b`, "i");
        const m = regex.exec(transcript);
        if (m && m.index !== undefined) {
          const range = { start: m.index, end: m.index + m[0].length };
          const overlaps = taken.some((r) => range.start < r.end && range.end > r.start);
          if (!overlaps) {
            taken.push(range);
            collected.push({ ...range, kind: "pronunciation", pronunciation: pron });
          }
        }
      }
    }

    if (activeLayers.fillers) {
      for (const fm of fillerAnalysis.matches) {
        const range = { start: fm.charStart, end: fm.charEnd };
        const overlaps = taken.some((r) => range.start < r.end && range.end > r.start);
        if (!overlaps) {
          taken.push(range);
          collected.push({ ...range, kind: "filler" });
        }
      }
    }

    return collected.sort((a, b) => a.start - b.start);
  }, [
    activeLayers,
    fillerAnalysis.matches,
    grammarErrors,
    mispronouncedWords,
    repairs,
    transcript,
  ]);

  function toggleLayer(layer: HighlightLayer) {
    setActiveLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  }

  const legendItems: Array<{
    key: HighlightLayer;
    label: string;
    count: number;
    token: string;
    icon: React.ReactNode;
  }> = [
    {
      key: "fillers",
      label: "Fillers",
      count: fillerAnalysis.matches.length,
      token: "var(--m-fillers)",
      icon: <Info className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      key: "pauses",
      label: "Long pauses",
      count: pauseMarkers.length,
      token: "var(--m-pauses)",
      icon: <Pause className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      key: "grammar",
      label: "Grammar",
      count: grammarErrors.length,
      token: "var(--danger)",
      icon: <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      key: "pronunciation",
      label: "Pronunciation",
      count: mispronouncedWords.length,
      token: "var(--m-pron)",
      icon: <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      key: "repairs",
      label: "Self-corrections",
      count: repairs.length,
      token: "var(--text-muted)",
      icon: <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  // Render transcript nodes interleaving spans and inline pause markers.
  const renderedNodes = React.useMemo(() => {
    if (!transcript.trim()) return [];

    const nodes: React.ReactNode[] = [];
    const activePauses = activeLayers.pauses ? pauseMarkers : [];
    let pauseIdx = 0;
    let cursor = 0;

    function pushPlainWithPauses(start: number, end: number) {
      let pos = start;
      while (pauseIdx < activePauses.length && activePauses[pauseIdx]!.charOffset <= end) {
        const pm = activePauses[pauseIdx]!;
        if (pm.charOffset > pos) {
          nodes.push(
            <React.Fragment key={`txt-${pos}-${pm.charOffset}`}>
              {transcript.slice(pos, pm.charOffset)}
            </React.Fragment>,
          );
          pos = pm.charOffset;
        }
        nodes.push(
          <span
            key={`pause-${pauseIdx}-${pm.charOffset}`}
            className="mx-1 inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 align-baseline font-mono text-[11px] font-semibold"
            style={{
              backgroundColor: "color-mix(in srgb, var(--m-pauses) 16%, transparent)",
              color: "var(--m-pauses)",
            }}
            title={`Long pause (${pm.durationSec.toFixed(1)}s)`}
          >
            ⏸ {pm.durationSec.toFixed(1)}s
          </span>,
        );
        pauseIdx += 1;
      }

      if (pos < end) {
        nodes.push(
          <React.Fragment key={`txt-${pos}-${end}`}>{transcript.slice(pos, end)}</React.Fragment>,
        );
      }
    }

    for (const span of spans) {
      if (span.start > cursor) {
        pushPlainWithPauses(cursor, span.start);
      }

      const segmentText = transcript.slice(span.start, span.end);

      if (span.kind === "filler") {
        nodes.push(
          <mark
            key={`filler-${span.start}`}
            className="rounded-[4px] px-1 py-0.5 font-medium"
            style={{
              backgroundColor: "color-mix(in srgb, var(--m-fillers) 22%, transparent)",
              color: "var(--m-fillers)",
            }}
            title="Filler word"
          >
            {segmentText}
          </mark>,
        );
      } else if (span.kind === "grammar" && span.grammar) {
        const err = span.grammar;
        const isActive = selectedGrammar === err;
        nodes.push(
          <button
            key={`grammar-${span.start}`}
            type="button"
            onClick={() => {
              setSelectedPronunciation(null);
              setSelectedGrammar(isActive ? null : err);
            }}
            className={cn(
              "inline cursor-pointer rounded-[4px] px-0.5 text-left font-medium underline decoration-danger decoration-wavy decoration-2 underline-offset-4 transition-colors focus-visible:outline-2 focus-visible:outline-focus",
              isActive ? "bg-danger-soft text-danger" : "hover:bg-danger-soft/70",
            )}
            title={`Grammar (${err.category}): ${err.correction}`}
          >
            {segmentText}
          </button>,
        );
      } else if (span.kind === "pronunciation" && span.pronunciation) {
        const pron = span.pronunciation;
        const isActive = selectedPronunciation === pron;
        nodes.push(
          <button
            key={`pron-${span.start}`}
            type="button"
            onClick={() => {
              setSelectedGrammar(null);
              setSelectedPronunciation(isActive ? null : pron);
            }}
            className={cn(
              "inline-flex cursor-pointer items-baseline gap-1 rounded-[4px] px-1 font-medium text-danger transition-colors focus-visible:outline-2 focus-visible:outline-focus",
              isActive
                ? "bg-danger text-primary-fg ring-2 ring-m-pron/50"
                : "bg-danger-soft hover:bg-danger/25",
            )}
            title={
              pron.issue
                ? `Click to hear "${pron.word}" (${pron.accuracy}%): ${pron.issue}`
                : `Click to hear how to pronounce "${pron.word}" (${pron.accuracy}%)`
            }
          >
            <Volume2 className="h-3 w-3 self-center shrink-0 opacity-85" aria-hidden="true" />
            <span>{segmentText}</span>
            <span className="font-mono text-[10px] opacity-85">{pron.accuracy}%</span>
          </button>,
        );
      } else if (span.kind === "repair" && span.repair) {
        nodes.push(
          <span
            key={`repair-${span.start}`}
            className="text-text-faint line-through decoration-text-muted/70"
            title={`Self-correction (${span.repair.kind.replace("_", " ")})`}
          >
            {segmentText}
          </span>,
        );
      }

      cursor = span.end;
    }

    if (cursor < transcript.length) {
      pushPlainWithPauses(cursor, transcript.length);
    }

    return nodes;
  }, [activeLayers.pauses, pauseMarkers, selectedGrammar, selectedPronunciation, spans, transcript]);

  return (
    <Card className={cn("p-5 sm:p-6", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-text">Verbatim transcript</h2>
          <p className="mt-0.5 text-[13px] text-text-muted">
            Toggle highlight layers below. Click any underlined grammar phrase or highlighted
            pronunciation word to hear and practice how to say it right.
          </p>
        </div>
      </div>

      {/* Interactive legend toggles */}
      <div
        role="group"
        aria-label="Transcript highlight layers"
        className="mt-4 flex flex-wrap gap-2"
      >
        {legendItems.map((item) => {
          const enabled = activeLayers[item.key];
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={enabled}
              onClick={() => toggleLayer(item.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[12px] font-semibold transition-all focus-visible:outline-2 focus-visible:outline-focus",
                enabled
                  ? "border-transparent shadow-card"
                  : "border-border bg-bg-subtle text-text-faint opacity-70 hover:opacity-100",
              )}
              style={
                enabled
                  ? {
                      backgroundColor: `color-mix(in srgb, ${item.token} 15%, transparent)`,
                      color: item.token,
                    }
                  : undefined
              }
            >
              {item.icon}
              <span>{item.label}</span>
              <span className="font-num rounded-full bg-bg/40 px-1.5 py-0.5 text-[11px] leading-none">
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Transcript body */}
      <div className="mt-4 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4 sm:p-5">
        {transcript.trim() ? (
          <p className="text-[16px] leading-[1.9] text-text">{renderedNodes}</p>
        ) : (
          <p className="text-[14px] italic text-text-muted">
            No intelligible speech was transcribed in this recording.
          </p>
        )}
      </div>

      {/* Grammar correction detail card when an underlined span is clicked */}
      {selectedGrammar && (
        <div
          role="region"
          aria-label="Grammar correction detail"
          className="mt-4 rounded-[var(--radius-md)] border border-danger/30 bg-surface-2 p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5">
              <Badge variant="danger">{selectedGrammar.category}</Badge>
              <div className="flex flex-wrap items-center gap-2 text-[14px]">
                <span className="text-danger line-through">{selectedGrammar.original}</span>
                <span className="text-text-faint" aria-hidden="true">
                  →
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {selectedGrammar.correction}
                </span>
              </div>
              <p className="text-[13px] text-text-muted">{selectedGrammar.explanation}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedGrammar(null)}
              aria-label="Close grammar correction"
              className="rounded-[var(--radius-sm)] p-1 text-text-faint hover:bg-surface hover:text-text"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive Pronunciation Word Coach when any mispronounced word is selected */}
      {selectedPronunciation && (
        <WordPronunciationCoach
          key={selectedPronunciation.word}
          word={selectedPronunciation.word}
          accuracy={selectedPronunciation.accuracy}
          issue={selectedPronunciation.issue}
          onClose={() => setSelectedPronunciation(null)}
          className="mt-4"
        />
      )}

      {/* Clickable Pronunciation Practice strip (covers every flagged word, including skipped shadowing words) */}
      {mispronouncedWords.length > 0 && activeLayers.pronunciation && (
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
              Words to practice pronouncing ({mispronouncedWords.length})
            </p>
            <span className="text-[12px] text-text-faint">
              Tap a word to hear native / slow audio &amp; phonetic spelling
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {mispronouncedWords.map((item, idx) => {
              const isSelected = selectedPronunciation?.word === item.word;
              return (
                <button
                  key={`${item.word}-${idx}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedGrammar(null);
                    setSelectedPronunciation(isSelected ? null : item);
                  }}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-all focus-visible:outline-2 focus-visible:outline-focus",
                    isSelected
                      ? "border-m-pron bg-m-pron/15 text-text shadow-card"
                      : "border-danger/30 bg-danger-soft/60 text-danger hover:border-m-pron/60 hover:bg-surface-2 hover:text-text",
                  )}
                >
                  <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.word}</span>
                  <span className="font-mono text-[11px] opacity-80">{item.accuracy}%</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Grammar errors summary list (accessible alternative to clicking inline spans) */}
      {grammarErrors.length > 0 && activeLayers.grammar && (
        <div className="mt-4 space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            Grammar notes ({grammarErrors.length})
          </p>
          <ul className="space-y-2">
            {grammarErrors.map((err, idx) => (
              <li
                key={`${err.original}-${idx}`}
                className="flex flex-col gap-1 rounded-[var(--radius-sm)] border border-border bg-bg-subtle/70 px-3 py-2.5 text-[13px] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-danger line-through">{err.original}</span>
                    <span className="text-text-faint">→</span>
                    <span className="font-semibold text-accent">{err.correction}</span>
                  </div>
                  <p className="text-[12px] text-text-muted">{err.explanation}</p>
                </div>
                <Badge variant="default" className="self-start sm:self-center">
                  {err.category}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
