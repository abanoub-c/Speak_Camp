"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  History,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Tent,
} from "lucide-react";
import { ShadowTimer } from "@/components/practice/ShadowTimer";
import {
  YouTubePlayer,
  type YouTubeLoopState,
  type YouTubePlayerHandle,
} from "@/components/practice/YouTubePlayer";
import { Badge, LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { useShadowTimerStore } from "@/stores/shadow-timer-store";
import type { TranscriptCue } from "@/types/domain";
import { fetchVideoTranscriptAction, updateVideoTranscriptAction } from "../actions";
import {
  buildWordTimingsFromCues,
  findActiveWordIndex,
} from "../lib/word-timings";
import {
  formatClockTime,
  formatTranscriptForEditor,
  parseTranscriptText,
} from "../lib/youtube";
import type { ShadowingVideoPageData } from "../queries";
import { ShadowingFinishDialog } from "./ShadowingFinishDialog";
import { ShadowingRecorderPanel } from "./ShadowingRecorderPanel";
import { SynchronizedTranscript } from "./SynchronizedTranscript";

export interface VideoShadowingClientProps {
  initialData: ShadowingVideoPageData;
}

export function VideoShadowingClient({ initialData }: VideoShadowingClientProps) {
  const { video, isOwner, activeCamps, aiProviders, recentSessions } = initialData;

  const playerRef = React.useRef<YouTubePlayerHandle | null>(null);

  const [campId, setCampId] = React.useState<string>(initialData.linkedCamp?.id ?? "");
  const [cues, setCues] = React.useState<TranscriptCue[]>(video.transcript);
  const [activeWordIdx, setActiveWordIdx] = React.useState(-1);
  const [loopState, setLoopState] = React.useState<YouTubeLoopState>({
    a: null,
    b: null,
    active: false,
  });
  const [videoDuration, setVideoDuration] = React.useState(video.duration_seconds);
  const [autoScroll, setAutoScroll] = React.useState(true);
  const [editingTranscript, setEditingTranscript] = React.useState(false);
  const [transcriptDraft, setTranscriptDraft] = React.useState(() =>
    formatTranscriptForEditor(video.transcript),
  );
  const [savingTranscript, setSavingTranscript] = React.useState(false);
  const [fetchingTranscript, setFetchingTranscript] = React.useState(false);
  const [finishOpen, setFinishOpen] = React.useState(false);
  const [hasEvaluatedRecording, setHasEvaluatedRecording] = React.useState(false);

  const { start, pause, incrementReps } = useShadowTimerStore();

  const activeCamp = React.useMemo(
    () => activeCamps.find((c) => c.id === campId) ?? null,
    [activeCamps, campId],
  );
  const dailyTarget =
    activeCamp?.shadowingSettings?.dailyMinutes ?? initialData.dailyTargetMinutes;

  const { timings, groups } = React.useMemo(() => buildWordTimingsFromCues(cues), [cues]);
  const timingsRef = React.useRef(timings);
  timingsRef.current = timings;

  const activeSentenceIdx =
    activeWordIdx >= 0 ? timings[activeWordIdx]?.sentenceIndex ?? -1 : -1;
  const activeCue = activeSentenceIdx >= 0 ? cues[activeSentenceIdx] ?? null : null;

  // High-frequency callback from YouTubePlayer: only triggers React render when the active word changes!
  const handleTimeUpdate = React.useCallback((seconds: number) => {
    const list = timingsRef.current;
    if (list.length === 0) return;
    const nextIdx = seconds > 0.02 ? findActiveWordIndex(list, seconds) : -1;
    setActiveWordIdx((prev) => (prev === nextIdx ? prev : nextIdx));
  }, []);

  const handleWordClick = React.useCallback((startSec: number) => {
    playerRef.current?.seekTo(startSec, true);
  }, []);

  const handleLoopSentence = React.useCallback((startSec: number, endSec: number) => {
    playerRef.current?.setLoopRange(startSec, endSec, true);
  }, []);

  const handleClearLoop = React.useCallback(() => {
    playerRef.current?.clearLoop();
  }, []);

  function handlePlayingChange(playing: boolean) {
    const autoStart = useShadowTimerStore.getState().autoStartWithPlayback;
    if (!autoStart) return;
    if (playing) {
      start();
    } else {
      pause();
    }
  }

  async function handleSaveTranscript() {
    setSavingTranscript(true);
    const res = await updateVideoTranscriptAction({
      videoId: video.id,
      transcriptRaw: transcriptDraft,
      durationSeconds: Math.round(videoDuration),
    });
    setSavingTranscript(false);

    if (!res.success) {
      toast.error(res.error ?? "Could not save transcript.");
      return;
    }

    const parsed = parseTranscriptText(transcriptDraft, Math.round(videoDuration));
    setCues(parsed);
    setActiveWordIdx(-1);
    setEditingTranscript(false);
    toast.success(`Transcript updated (${parsed.length} synced lines).`);
  }

  async function handleAutoFetchTranscript() {
    setFetchingTranscript(true);
    const res = await fetchVideoTranscriptAction(video.id);
    setFetchingTranscript(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not auto-fetch YouTube captions.");
      return;
    }

    setCues(res.data.cues);
    setTranscriptDraft(formatTranscriptForEditor(res.data.cues));
    setActiveWordIdx(-1);
    if (res.data.durationSeconds > 0) {
      setVideoDuration(res.data.durationSeconds);
    }
    setEditingTranscript(false);
    toast.success(
      `Loaded ${res.data.cues.length} synced lines from YouTube (${
        res.data.source === "manual" ? "manual captions" : "auto-captions"
      })!`,
    );
  }

  return (
    <div className="space-y-5">
      {/* Top breadcrumb + title */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <Link
            href={campId ? `/shadowing?camp=${encodeURIComponent(campId)}` : "/shadowing"}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Shadowing library
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <LevelBadge level={video.cefr_level} />
            <Badge variant="default">{video.category}</Badge>
            <Badge variant="default" className="gap-1">
              <Globe className="h-3 w-3" aria-hidden="true" />
              {video.accent}
            </Badge>
            {video.channel && (
              <span className="text-[13px] text-text-muted">· {video.channel}</span>
            )}
          </div>
          <h1 className="font-display text-[24px] font-bold leading-tight text-text sm:text-[28px]">
            {video.title}
          </h1>
        </div>

        {activeCamps.length > 0 && (
          <div className="flex items-center gap-2 self-start rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2">
            <Tent className="h-4 w-4 text-primary" aria-hidden="true" />
            <select
              value={campId}
              onChange={(e) => setCampId(e.target.value)}
              aria-label="Camp linked to shadowing session"
              className="bg-transparent text-[13px] font-medium text-text focus:outline-none"
            >
              <option value="">Free practice</option>
              {activeCamps.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Sticky Shadowing Timer */}
      <ShadowTimer
        sourceKey={`video:${video.id}`}
        topic={video.title}
        videoId={video.id}
        campId={campId || null}
        todayBaseSeconds={initialData.todayShadowingSeconds}
        dailyTargetMinutes={dailyTarget}
        onFinishClick={() => setFinishOpen(true)}
      />

      {/* Design System §7.4: 2-column desktop (7/12 video left, 5/12 synchronized transcript right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: YouTube Player + Optional Mic Recorder */}
        <div className="space-y-5 lg:col-span-7">
          <YouTubePlayer
            ref={playerRef}
            youtubeId={video.youtube_id}
            activeCue={activeCue}
            onTimeUpdate={handleTimeUpdate}
            onPlayingChange={handlePlayingChange}
            onDurationReady={(d) => {
              if (d > 0) setVideoDuration(d);
            }}
            onLoopComplete={incrementReps}
            onLoopChange={setLoopState}
          />

          <ShadowingRecorderPanel
            topic={video.title}
            videoId={video.id}
            campId={campId || null}
            hasReferenceTranscript={cues.length > 0}
            aiProviders={aiProviders}
            onRecordingEvaluated={() => setHasEvaluatedRecording(true)}
          />

          {recentSessions.length > 0 && (
            <Card className="p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-text">
                <History className="h-4 w-4 text-text-muted" aria-hidden="true" />
                Recent shadowing on this video
              </h2>
              <div className="mt-3 divide-y divide-border">
                {recentSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-text-muted">{sess.localDate}</span>
                      <Badge variant="default" className="gap-1 font-mono text-[11px]">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatClockTime(sess.durationSeconds)}
                      </Badge>
                      {sess.comfortScore && (
                        <span className="text-[12px] text-text-muted">
                          Comfort {sess.comfortScore}/5
                        </span>
                      )}
                    </div>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/sessions/${sess.id}`}>
                        {sess.hasRecording ? "View evaluation" : "Session details"}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right column: Interactive Synchronized Transcript Bar (same UX as AI 1-Min Voice) */}
        <div className="lg:col-span-5">
          <Card className="flex h-full max-h-[700px] flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="text-[15px] font-semibold text-text">Synchronized Transcript</h2>
                {cues.length > 0 && (
                  <Badge variant="default" className="font-num text-[11px]">
                    {cues.length}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {cues.length > 0 && !editingTranscript && (
                  <label className="mr-1 inline-flex cursor-pointer items-center gap-1 text-[11px] text-text-muted">
                    <input
                      type="checkbox"
                      checked={autoScroll}
                      onChange={(e) => setAutoScroll(e.target.checked)}
                      className="h-3 w-3 accent-[var(--primary)]"
                    />
                    Sync
                  </label>
                )}
                {cues.length > 0 && !editingTranscript && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={fetchingTranscript}
                    onClick={() => void handleAutoFetchTranscript()}
                    title="Re-fetch captions from YouTube"
                    aria-label="Re-fetch captions from YouTube"
                  >
                    {fetchingTranscript ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </Button>
                )}
                {isOwner && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (!editingTranscript) {
                        setTranscriptDraft(formatTranscriptForEditor(cues));
                      }
                      setEditingTranscript((v) => !v);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    {editingTranscript ? "Cancel" : cues.length > 0 ? "Edit" : "Paste"}
                  </Button>
                )}
              </div>
            </div>

            {editingTranscript ? (
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] text-text-muted">
                    Paste YouTube transcript lines, SRT/VTT captions,{" "}
                    <code className="font-mono">[00:12]</code> timestamps, or plain sentences.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={fetchingTranscript}
                    onClick={() => void handleAutoFetchTranscript()}
                  >
                    {fetchingTranscript ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    )}
                    Auto-fetch from YouTube
                  </Button>
                </div>
                <Textarea
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                  rows={14}
                  className="flex-1 font-mono text-[12px]"
                  placeholder="[00:00] Welcome back to our channel..."
                />
                <Button
                  type="button"
                  disabled={savingTranscript}
                  onClick={() => void handleSaveTranscript()}
                >
                  {savingTranscript ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4" aria-hidden="true" />
                  )}
                  Save transcript
                </Button>
              </div>
            ) : groups.length > 0 ? (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-bg-subtle/40 px-4 py-1.5 text-[11px] text-text-muted">
                  <span>Click any word to jump · Click loop icon to repeat a line</span>
                  {loopState.active && loopState.a !== null && loopState.b !== null && (
                    <Badge variant="green" className="font-mono text-[10px]">
                      Loop {formatClockTime(loopState.a)} → {formatClockTime(loopState.b)}
                    </Badge>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto p-3">
                  <SynchronizedTranscript
                    groups={groups}
                    activeWordIdx={activeWordIdx}
                    activeSentenceIdx={activeSentenceIdx}
                    loopRange={loopState}
                    showTimestamps
                    compact
                    autoScroll={autoScroll}
                    onWordClick={handleWordClick}
                    onLoopSentence={handleLoopSentence}
                    onClearLoop={handleClearLoop}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <FileText className="h-8 w-8 text-text-faint" aria-hidden="true" />
                <p className="mt-3 text-[15px] font-semibold text-text">No transcript loaded yet</p>
                <p className="mt-1 max-w-xs text-[12px] text-text-muted">
                  Fetch this video&apos;s YouTube captions automatically to unlock live word
                  highlighting, click-any-word seeking, and one-click sentence looping.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={fetchingTranscript}
                    onClick={() => void handleAutoFetchTranscript()}
                  >
                    {fetchingTranscript ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Fetching captions…
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Auto-fetch YouTube transcript
                      </>
                    )}
                  </Button>
                  {isOwner && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditingTranscript(true)}
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Paste manually
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <ShadowingFinishDialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        topic={video.title}
        videoId={video.id}
        campId={campId || null}
        hasEvaluatedRecording={hasEvaluatedRecording}
      />
    </div>
  );
}
