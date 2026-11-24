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
  Repeat1,
  Save,
  Tent,
} from "lucide-react";
import { ShadowTimer } from "@/components/practice/ShadowTimer";
import { YouTubePlayer, type YouTubePlayerHandle } from "@/components/practice/YouTubePlayer";
import { Badge, LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useShadowTimerStore } from "@/stores/shadow-timer-store";
import type { TranscriptCue } from "@/types/domain";
import { updateVideoTranscriptAction } from "../actions";
import {
  findActiveCueIndex,
  formatClockTime,
  formatTranscriptForEditor,
  parseTranscriptText,
} from "../lib/youtube";
import type { ShadowingVideoPageData } from "../queries";
import { ShadowingFinishDialog } from "./ShadowingFinishDialog";
import { ShadowingRecorderPanel } from "./ShadowingRecorderPanel";

export interface VideoShadowingClientProps {
  initialData: ShadowingVideoPageData;
}

export function VideoShadowingClient({ initialData }: VideoShadowingClientProps) {
  const { video, isOwner, activeCamps, aiProviders, recentSessions } = initialData;

  const playerRef = React.useRef<YouTubePlayerHandle | null>(null);
  const activeCueElRef = React.useRef<HTMLButtonElement | null>(null);

  const [campId, setCampId] = React.useState<string>(initialData.linkedCamp?.id ?? "");
  const [cues, setCues] = React.useState<TranscriptCue[]>(video.transcript);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [videoDuration, setVideoDuration] = React.useState(video.duration_seconds);
  const [autoScroll, setAutoScroll] = React.useState(true);
  const [editingTranscript, setEditingTranscript] = React.useState(false);
  const [transcriptDraft, setTranscriptDraft] = React.useState(() =>
    formatTranscriptForEditor(video.transcript),
  );
  const [savingTranscript, setSavingTranscript] = React.useState(false);
  const [finishOpen, setFinishOpen] = React.useState(false);
  const [hasEvaluatedRecording, setHasEvaluatedRecording] = React.useState(false);

  const { start, pause, incrementReps } = useShadowTimerStore();

  const activeCamp = React.useMemo(
    () => activeCamps.find((c) => c.id === campId) ?? null,
    [activeCamps, campId],
  );
  const dailyTarget =
    activeCamp?.shadowingSettings?.dailyMinutes ?? initialData.dailyTargetMinutes;

  const activeCueIndex = React.useMemo(
    () => findActiveCueIndex(cues, currentTime),
    [cues, currentTime],
  );
  const activeCue = activeCueIndex >= 0 ? cues[activeCueIndex] ?? null : null;

  // Auto-scroll active transcript cue into view when enabled
  React.useEffect(() => {
    if (!autoScroll || !activeCueElRef.current) return;
    activeCueElRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeCueIndex, autoScroll]);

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
    setEditingTranscript(false);
    toast.success(`Transcript updated (${parsed.length} synced lines).`);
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

      {/* Design System §7.4: 2-column desktop (8/12 video left, 4/12 transcript right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: YouTube Player + Optional Mic Recorder */}
        <div className="space-y-5 lg:col-span-8">
          <YouTubePlayer
            ref={playerRef}
            youtubeId={video.youtube_id}
            activeCue={activeCue}
            onTimeUpdate={setCurrentTime}
            onPlayingChange={handlePlayingChange}
            onDurationReady={(d) => {
              if (d > 0) setVideoDuration(d);
            }}
            onLoopComplete={incrementReps}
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

        {/* Right column: Synced Transcript Panel */}
        <div className="lg:col-span-4">
          <Card className="flex h-full max-h-[680px] flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="text-[15px] font-semibold text-text">Transcript</h2>
                {cues.length > 0 && (
                  <Badge variant="default" className="font-num text-[11px]">
                    {cues.length}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                {cues.length > 0 && !editingTranscript && (
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-text-muted">
                    <input
                      type="checkbox"
                      checked={autoScroll}
                      onChange={(e) => setAutoScroll(e.target.checked)}
                      className="h-3 w-3 accent-[var(--primary)]"
                    />
                    Sync
                  </label>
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
                    {editingTranscript ? "Cancel" : cues.length > 0 ? "Edit" : "Add"}
                  </Button>
                )}
              </div>
            </div>

            {editingTranscript ? (
              <div className="flex flex-1 flex-col gap-3 p-4">
                <p className="text-[12px] text-text-muted">
                  Paste YouTube transcript lines, SRT/VTT captions, <code className="font-mono">[00:12]</code>{" "}
                  timestamps, or plain text sentences.
                </p>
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
            ) : cues.length > 0 ? (
              <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
                {cues.map((cue, idx) => {
                  const isActive = idx === activeCueIndex;
                  return (
                    <div
                      key={`${cue.start}-${idx}`}
                      className={cn(
                        "group flex items-start gap-2 rounded-[var(--radius-md)] border p-2.5 transition-colors",
                        isActive
                          ? "border-primary/50 bg-primary-soft"
                          : "border-transparent bg-bg-subtle/60 hover:border-border hover:bg-surface-2",
                      )}
                    >
                      <button
                        ref={isActive ? activeCueElRef : null}
                        type="button"
                        onClick={() => playerRef.current?.seekTo(cue.start, true)}
                        className="flex flex-1 items-start gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        <span
                          className={cn(
                            "font-mono mt-0.5 shrink-0 text-[11px] tabular-nums",
                            isActive ? "font-semibold text-primary" : "text-text-faint",
                          )}
                        >
                          {formatClockTime(cue.start)}
                        </span>
                        <span
                          className={cn(
                            "text-[14px] leading-relaxed",
                            isActive ? "font-medium text-text" : "text-text-muted",
                          )}
                        >
                          {cue.text}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => playerRef.current?.setLoopRange(cue.start, cue.end, true)}
                        aria-label={`Loop line starting at ${formatClockTime(cue.start)}`}
                        title="Loop this line"
                        className="mt-0.5 shrink-0 rounded p-1 text-text-faint opacity-0 transition-opacity hover:bg-surface hover:text-accent group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <Repeat1 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <FileText className="h-8 w-8 text-text-faint" aria-hidden="true" />
                <p className="mt-3 text-[14px] font-semibold text-text">No transcript yet</p>
                <p className="mt-1 text-[12px] text-text-muted">
                  You can shadow by ear right away, or paste the video&apos;s transcript to unlock
                  click-to-seek lines, sentence looping, and word accuracy scoring.
                </p>
                {isOwner && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-4"
                    onClick={() => setEditingTranscript(true)}
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Paste transcript
                  </Button>
                )}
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
