"use client";

import * as React from "react";
import { Check, ExternalLink, FileText, Loader2, Search, Youtube } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { SHADOWING_CATEGORIES } from "@/features/camps/constants";
import { cn } from "@/lib/utils";
import {
  CEFR_LEVELS,
  SHADOWING_ACCENTS,
  type CefrLevel,
  type ShadowingAccent,
  type TranscriptCue,
  type VideoRecord,
} from "@/types/domain";
import { addVideoAction, lookupYouTubeMetadataAction } from "../actions";
import { SHADOWING_ACCENT_META } from "../constants";
import {
  extractYouTubeId,
  formatClockTime,
  formatTranscriptForEditor,
  parseTranscriptText,
} from "../lib/youtube";

export interface AddVideoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCefrLevel: CefrLevel;
  onVideoAdded: (video: VideoRecord) => void;
}

export function AddVideoDialog({
  open,
  onOpenChange,
  defaultCefrLevel,
  onVideoAdded,
}: AddVideoDialogProps) {
  const [urlOrId, setUrlOrId] = React.useState("");
  const [lookingUp, setLookingUp] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [channel, setChannel] = React.useState("");
  const [thumbnailUrl, setThumbnailUrl] = React.useState("");
  const [durationMinutes, setDurationMinutes] = React.useState("");
  const [durationSecondsPart, setDurationSecondsPart] = React.useState("");
  const [cefrLevel, setCefrLevel] = React.useState<CefrLevel>(defaultCefrLevel);
  const [category, setCategory] = React.useState<(typeof SHADOWING_CATEGORIES)[number]>("Daily life");
  const [accent, setAccent] = React.useState<ShadowingAccent>("US");
  const [transcriptRaw, setTranscriptRaw] = React.useState("");
  const [autoFetchedCues, setAutoFetchedCues] = React.useState<TranscriptCue[] | null>(null);
  const [transcriptSource, setTranscriptSource] = React.useState<"manual" | "auto" | "none">("none");
  const [transcriptEditedManually, setTranscriptEditedManually] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [fetchedId, setFetchedId] = React.useState<string | null>(null);

  const detectedYoutubeId = React.useMemo(() => extractYouTubeId(urlOrId), [urlOrId]);

  const totalDurationSeconds = React.useMemo(() => {
    const mins = Math.max(0, Number.parseInt(durationMinutes || "0", 10) || 0);
    const secs = Math.max(0, Math.min(59, Number.parseInt(durationSecondsPart || "0", 10) || 0));
    return mins * 60 + secs;
  }, [durationMinutes, durationSecondsPart]);

  const parsedCueCount = React.useMemo(() => {
    if (!transcriptEditedManually && autoFetchedCues && autoFetchedCues.length > 0) {
      return autoFetchedCues.length;
    }
    if (!transcriptRaw.trim()) return 0;
    return parseTranscriptText(transcriptRaw, totalDurationSeconds).length;
  }, [transcriptRaw, totalDurationSeconds, autoFetchedCues, transcriptEditedManually]);

  function resetForm() {
    setUrlOrId("");
    setTitle("");
    setChannel("");
    setThumbnailUrl("");
    setDurationMinutes("");
    setDurationSecondsPart("");
    setCefrLevel(defaultCefrLevel);
    setCategory("Daily life");
    setAccent("US");
    setTranscriptRaw("");
    setAutoFetchedCues(null);
    setTranscriptSource("none");
    setTranscriptEditedManually(false);
    setFetchedId(null);
  }

  async function handleLookup(targetUrl?: string) {
    const candidate = (targetUrl ?? urlOrId).trim();
    if (!candidate) return;
    setLookingUp(true);
    const res = await lookupYouTubeMetadataAction(candidate);
    setLookingUp(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not fetch YouTube metadata.");
      return;
    }

    setFetchedId(res.data.youtubeId);
    setTitle(res.data.title || title);
    setChannel(res.data.channel || channel);
    setThumbnailUrl(res.data.thumbnailUrl);

    if (res.data.durationSeconds > 0) {
      const m = Math.floor(res.data.durationSeconds / 60);
      const s = res.data.durationSeconds % 60;
      setDurationMinutes(String(m));
      setDurationSecondsPart(String(s).padStart(2, "0"));
    }

    if (res.data.transcriptCues.length > 0) {
      setAutoFetchedCues(res.data.transcriptCues);
      setTranscriptSource(res.data.transcriptSource);
      setTranscriptRaw(formatTranscriptForEditor(res.data.transcriptCues));
      setTranscriptEditedManually(false);
      toast.success(
        `Loaded video details + ${res.data.transcriptCues.length} synced transcript lines from YouTube!`,
      );
    } else {
      setAutoFetchedCues(null);
      setTranscriptSource("none");
      toast.success("Video details loaded from YouTube (no captions found — you can paste a transcript below).");
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!detectedYoutubeId) {
      toast.error("Paste a valid YouTube video URL first.");
      return;
    }
    if (!title.trim()) {
      toast.error("Please enter or fetch the video title.");
      return;
    }

    setSaving(true);
    const res = await addVideoAction({
      urlOrId,
      title: title.trim(),
      channel: channel.trim(),
      thumbnailUrl,
      durationSeconds: totalDurationSeconds,
      cefrLevel,
      category,
      accent,
      transcriptRaw,
      transcriptCues:
        !transcriptEditedManually && autoFetchedCues && autoFetchedCues.length > 0
          ? autoFetchedCues
          : undefined,
    });
    setSaving(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not add video.");
      return;
    }

    toast.success("Video added to your Shadowing library!");
    onVideoAdded(res.data);
    resetForm();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Youtube className="h-5 w-5 text-primary" aria-hidden="true" />
            Add a YouTube Video
          </DialogTitle>
          <DialogDescription>
            Paste any YouTube URL to fetch its title and thumbnail via oEmbed. Videos stream
            directly through the official YouTube player.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* URL + Auto-fetch */}
          <div className="space-y-1.5">
            <Label htmlFor="yt-url">YouTube URL or Video ID</Label>
            <div className="flex gap-2">
              <Input
                id="yt-url"
                value={urlOrId}
                onChange={(e) => {
                  const next = e.target.value;
                  setUrlOrId(next);
                  const id = extractYouTubeId(next);
                  if (id && id !== fetchedId && next.includes("http")) {
                    void handleLookup(next);
                  }
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                required
              />
              <Button
                type="button"
                variant="secondary"
                disabled={!detectedYoutubeId || lookingUp}
                onClick={() => void handleLookup()}
                className="shrink-0"
              >
                {lookingUp ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                Fetch
              </Button>
            </div>
          </div>

          {/* Preview card once fetched or valid ID */}
          {detectedYoutubeId && (
            <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={thumbnailUrl || `https://i.ytimg.com/vi/${detectedYoutubeId}/hqdefault.jpg`}
                alt={title || "YouTube preview"}
                referrerPolicy="no-referrer"
                className="h-16 w-28 shrink-0 rounded-[var(--radius-sm)] object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-text">
                  {title || "Click Fetch or enter a title below"}
                </p>
                <p className="truncate text-[12px] text-text-muted">
                  {channel || `YouTube ID: ${detectedYoutubeId}`}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  {totalDurationSeconds > 0 && (
                    <Badge variant="default" className="font-mono text-[11px]">
                      {formatClockTime(totalDurationSeconds)}
                    </Badge>
                  )}
                  <a
                    href={`https://www.youtube.com/watch?v=${detectedYoutubeId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-info hover:underline"
                  >
                    Open on YouTube
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Title + Channel */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="yt-title">Title</Label>
              <Input
                id="yt-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Everyday Small Talk at a Café"
                maxLength={200}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="yt-channel">Channel (optional)</Label>
              <Input
                id="yt-channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="Creator or channel name"
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Duration (optional)</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder="Min"
                  aria-label="Duration minutes"
                />
                <span className="font-mono text-text-muted">:</span>
                <Input
                  type="number"
                  min={0}
                  max={59}
                  value={durationSecondsPart}
                  onChange={(e) => setDurationSecondsPart(e.target.value)}
                  placeholder="Sec"
                  aria-label="Duration seconds"
                />
              </div>
            </div>
          </div>

          {/* CEFR Level */}
          <div className="space-y-1.5">
            <Label>CEFR Level</Label>
            <div className="grid grid-cols-6 gap-1.5">
              {CEFR_LEVELS.map((lvl) => {
                const active = cefrLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setCefrLevel(lvl)}
                    className={cn(
                      "rounded-[var(--radius-sm)] border px-2 py-2 text-[13px] font-semibold transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category + Accent */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="yt-category">Category</Label>
              <select
                id="yt-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as (typeof SHADOWING_CATEGORIES)[number])
                }
                className="flex h-10 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 text-[14px] text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                {SHADOWING_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="yt-accent">Accent</Label>
              <select
                id="yt-accent"
                value={accent}
                onChange={(e) => setAccent(e.target.value as ShadowingAccent)}
                className="flex h-10 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 text-[14px] text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                {SHADOWING_ACCENTS.map((acc) => (
                  <option key={acc} value={acc}>
                    {SHADOWING_ACCENT_META[acc].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Transcript (auto-fetched from YouTube captions when available, or paste manually) */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="yt-transcript" className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
                Transcript (auto-fetched from YouTube or paste manually)
              </Label>
              {parsedCueCount > 0 && (
                <Badge variant="green" className="gap-1 text-[11px]">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  {!transcriptEditedManually && transcriptSource !== "none"
                    ? `Auto-fetched · ${parsedCueCount} synced lines`
                    : `${parsedCueCount} ${parsedCueCount === 1 ? "line" : "lines"}`}
                </Badge>
              )}
            </div>
            <Textarea
              id="yt-transcript"
              rows={4}
              value={transcriptRaw}
              onChange={(e) => {
                setTranscriptRaw(e.target.value);
                setTranscriptEditedManually(true);
              }}
              placeholder={`Captions load automatically on Fetch, or paste YouTube transcript, SRT/VTT, [00:12] lines, or plain sentences…`}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !detectedYoutubeId}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Adding…
                </>
              ) : (
                "Add to library"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
