"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Headphones,
  Plus,
  Search,
  Sparkles,
  Tent,
  Youtube,
} from "lucide-react";
import { VideoCard } from "@/components/practice/VideoCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { SHADOWING_CATEGORIES } from "@/features/camps/constants";
import { cn } from "@/lib/utils";
import {
  CEFR_LEVELS,
  CEFR_LEVEL_META,
  type CefrLevel,
  type VideoRecord,
} from "@/types/domain";
import { deleteVideoAction } from "../actions";
import type { ShadowingLibraryData, VideoWithPracticeMeta } from "../queries";
import { AddVideoDialog } from "./AddVideoDialog";

export interface ShadowingLibraryClientProps {
  initialData: ShadowingLibraryData;
}

export function ShadowingLibraryClient({ initialData }: ShadowingLibraryClientProps) {
  const [videos, setVideos] = React.useState<VideoWithPracticeMeta[]>(initialData.videos);
  const [selectedLevel, setSelectedLevel] = React.useState<"ALL" | CefrLevel>("ALL");
  const [selectedCategory, setSelectedCategory] = React.useState<string>("All");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [showPracticedOnly, setShowPracticedOnly] = React.useState(false);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const [campId, setCampId] = React.useState<string>(initialData.linkedCamp?.id ?? "");
  const activeCamp = React.useMemo(
    () => initialData.activeCamps.find((c) => c.id === campId) ?? null,
    [initialData.activeCamps, campId],
  );

  const todayMinutes = Math.round(initialData.todayShadowingSeconds / 60);
  const dailyTarget =
    activeCamp?.shadowingSettings?.dailyMinutes ?? initialData.dailyTargetMinutes;
  const targetPct = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyTarget)) * 100));

  const levelCounts = React.useMemo(() => {
    const counts: Record<string, number> = { ALL: videos.length };
    for (const lvl of CEFR_LEVELS) counts[lvl] = 0;
    for (const v of videos) {
      counts[v.cefr_level] = (counts[v.cefr_level] ?? 0) + 1;
    }
    return counts;
  }, [videos]);

  const filteredVideos = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      if (selectedLevel !== "ALL" && v.cefr_level !== selectedLevel) return false;
      if (selectedCategory !== "All" && v.category !== selectedCategory) return false;
      if (showPracticedOnly && !v.practiced) return false;
      if (q) {
        const hay = `${v.title} ${v.channel} ${v.category} ${v.accent} ${v.cefr_level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [videos, selectedLevel, selectedCategory, showPracticedOnly, searchQuery]);

  function handleVideoAdded(video: VideoRecord) {
    setVideos((prev) => [
      {
        ...video,
        practiced: false,
        practiceCount: 0,
        lastPracticedDate: null,
        totalShadowSeconds: 0,
      },
      ...prev,
    ]);
  }

  async function handleDeleteVideo(videoId: string) {
    setDeletingId(videoId);
    const res = await deleteVideoAction(videoId);
    setDeletingId(null);
    if (!res.success) {
      toast.error(res.error ?? "Could not remove video.");
      return;
    }
    setVideos((prev) => prev.filter((v) => v.id !== videoId));
    toast.success("Video removed from your library.");
  }

  const aiStudioHref = campId
    ? `/shadowing/ai?camp=${encodeURIComponent(campId)}`
    : "/shadowing/ai";

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-primary">
            Listen · Mimic · Flow
          </p>
          <h1 className="font-display mt-1 text-[30px] font-bold leading-tight text-text">
            Shadowing
          </h1>
          <p className="mt-1 text-[14px] text-text-muted">
            Shadow real YouTube videos by CEFR level or generate a custom 1-minute AI voice script.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="secondary" size="md">
            <Link href={aiStudioHref}>
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              AI 1-Min Voice
              {initialData.aiClipsCount > 0 && (
                <Badge variant="default" className="ml-1 text-[11px]">
                  {initialData.aiClipsCount}
                </Badge>
              )}
            </Link>
          </Button>
          <Button type="button" size="md" onClick={() => setAddDialogOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add video
          </Button>
        </div>
      </div>

      {/* Schema pending warning (only shown before 0006_shadowing.sql is run) */}
      {initialData.schemaPending && (
        <Card className="border-warning/40 bg-warning/10 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div className="text-[13px] text-text">
              <p className="font-semibold">Database migration required</p>
              <p className="mt-0.5 text-text-muted">
                Run <code className="font-mono text-text">supabase/migrations/0006_shadowing.sql</code>{" "}
                in your Supabase SQL Editor to create the <code className="font-mono">videos</code>,{" "}
                <code className="font-mono">ai_clips</code>, <code className="font-mono">ai_usage</code>{" "}
                tables and private <code className="font-mono">ai-audio</code> bucket.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Today's Shadowing Progress + Camp Link Strip */}
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-num text-[20px] font-bold text-text">
                {todayMinutes} / {dailyTarget} min
              </span>
              <span className="text-[13px] text-text-muted">shadowed today</span>
              {todayMinutes >= dailyTarget && (
                <Badge variant="green">Daily target hit!</Badge>
              )}
            </div>
            <div className="mt-1.5 h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-ring-track">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${targetPct}%` }}
              />
            </div>
          </div>
        </div>

        {initialData.activeCamps.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Tent className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <label htmlFor="shadowing-camp-select" className="text-[12px] font-medium text-text-muted">
              Count toward camp:
            </label>
            <select
              id="shadowing-camp-select"
              value={campId}
              onChange={(e) => setCampId(e.target.value)}
              className="h-9 rounded-[var(--radius-sm)] border border-border bg-surface-2 px-2.5 text-[13px] text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              <option value="">Free practice (no camp)</option>
              {initialData.activeCamps.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                  {c.shadowingSettings ? ` (${c.shadowingSettings.dailyMinutes} min/day)` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </Card>

      {/* AI 1-Minute Voice Banner */}
      <Card className="relative overflow-hidden border-primary/25 bg-surface p-5">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              "radial-gradient(80% 120% at 100% 0%, var(--primary-soft), transparent 65%)",
          }}
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="ember" className="gap-1">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                AI 1-Minute Voice
              </Badge>
              <span className="text-[12px] text-text-muted">3 free generations / day</span>
            </div>
            <h2 className="text-[18px] font-semibold text-text">
              Generate a 1-minute shadowing clip on any topic
            </h2>
            <p className="max-w-2xl text-[13px] text-text-muted">
              Pick a topic (like &ldquo;Job interviews&rdquo;), choose your CEFR level and voice, and
              shadow along with live word-highlighted transcripts and A-B looping.
            </p>
          </div>
          <Button asChild size="lg" className="shrink-0">
            <Link href={aiStudioHref}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Open AI Voice Studio
            </Link>
          </Button>
        </div>
      </Card>

      {/* CEFR Level Tabs */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Filter videos by CEFR level"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedLevel === "ALL"}
            onClick={() => setSelectedLevel("ALL")}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border px-3.5 py-2 text-[13px] font-semibold transition-colors",
              selectedLevel === "ALL"
                ? "border-primary bg-primary-soft text-primary"
                : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
            )}
          >
            All levels
            <span className="font-num text-[11px] opacity-80">{levelCounts.ALL}</span>
          </button>

          {CEFR_LEVELS.map((lvl) => {
            const active = selectedLevel === lvl;
            const meta = CEFR_LEVEL_META[lvl];
            return (
              <button
                key={lvl}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedLevel(lvl)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border px-3.5 py-2 text-[13px] font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
                )}
              >
                <span className={cn("rounded px-1.5 py-0.5 text-[11px]", meta.badgeClass)}>
                  {lvl}
                </span>
                <span className="hidden md:inline">{meta.label}</span>
                <span className="font-num text-[11px] opacity-75">{levelCounts[lvl] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {/* Category pills + search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", ...SHADOWING_CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                    active
                      ? "border-accent/50 bg-accent-soft text-accent"
                      : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64 sm:flex-none">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, channel, accent…"
                aria-label="Search shadowing videos"
                className="pl-9"
              />
            </div>

            <Button
              type="button"
              variant={showPracticedOnly ? "primary" : "secondary"}
              size="sm"
              onClick={() => setShowPracticedOnly((v) => !v)}
              className="shrink-0"
            >
              Practiced
            </Button>
          </div>
        </div>
      </div>

      {/* Video Grid or Empty State */}
      {filteredVideos.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredVideos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              campId={campId || null}
              onDelete={(id) => void handleDeleteVideo(id)}
              deleting={deletingId === video.id}
            />
          ))}
        </div>
      ) : videos.length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Headphones className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-[18px] font-semibold text-text">
            Your video shadowing library is ready
          </h2>
          <p className="mt-1.5 max-w-md text-[14px] text-text-muted">
            Paste any English YouTube video link (interviews, TED talks, vlogs, podcasts) to shadow
            with speed control, A-B looping, and a synced transcript — or generate an instant AI
            1-minute clip.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" size="lg" onClick={() => setAddDialogOpen(true)}>
              <Youtube className="h-4 w-4" aria-hidden="true" />
              Add your first YouTube video
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link href={aiStudioHref}>
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                Generate AI 1-min clip
              </Link>
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-[16px] font-semibold text-text">No videos match these filters</p>
          <p className="mt-1 text-[13px] text-text-muted">
            Try switching CEFR levels, clearing search, or adding a new video for{" "}
            {selectedLevel === "ALL" ? "your level" : selectedLevel}.
          </p>
          <div className="mt-4 flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSelectedLevel("ALL");
                setSelectedCategory("All");
                setSearchQuery("");
                setShowPracticedOnly(false);
              }}
            >
              Reset filters
            </Button>
            <Button type="button" size="sm" onClick={() => setAddDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add video
            </Button>
          </div>
        </Card>
      )}

      <AddVideoDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        defaultCefrLevel={
          selectedLevel === "ALL" ? initialData.userCefrLevel : selectedLevel
        }
        onVideoAdded={handleVideoAdded}
      />
    </div>
  );
}
