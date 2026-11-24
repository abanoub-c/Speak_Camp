"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Clock, FileText, Globe, Play, Trash2 } from "lucide-react";
import { Badge, LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatClockTime, getYouTubeThumbnailUrl } from "@/features/shadowing/lib/youtube";
import type { VideoWithPracticeMeta } from "@/features/shadowing/queries";
import { cn } from "@/lib/utils";

export interface VideoCardProps {
  video: VideoWithPracticeMeta;
  campId?: string | null;
  onDelete?: (videoId: string) => void;
  deleting?: boolean;
  className?: string;
}

export function VideoCard({
  video,
  campId,
  onDelete,
  deleting = false,
  className,
}: VideoCardProps) {
  const href = campId
    ? `/shadowing/video/${video.id}?camp=${encodeURIComponent(campId)}`
    : `/shadowing/video/${video.id}`;
  const thumbSrc = video.thumbnail_url || getYouTubeThumbnailUrl(video.youtube_id);
  const hasTranscript = video.transcript.length > 0;

  return (
    <Card
      className={cn(
        "group relative flex flex-col overflow-hidden transition-all duration-150 hover:border-text-faint hover:bg-surface-2/40",
        className,
      )}
    >
      <Link
        href={href}
        className="relative block aspect-video w-full overflow-hidden bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbSrc}
          alt={video.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Subtle play hover scrim */}
        <div className="absolute inset-0 flex items-center justify-center bg-bg/0 transition-colors duration-150 group-hover:bg-bg/35">
          <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-primary text-primary-fg opacity-0 shadow-modal transition-all duration-150 group-hover:scale-100 group-hover:opacity-100">
            <Play className="ml-0.5 h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        {/* Top-left CEFR + Practiced chips */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <LevelBadge level={video.cefr_level} className="backdrop-blur-md" />
          {video.practiced && (
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-accent px-2 py-0.5 text-[11px] font-semibold text-bg shadow-sm">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Practiced
            </span>
          )}
        </div>

        {/* Bottom-right duration chip */}
        {video.duration_seconds > 0 && (
          <span className="font-mono absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-bg/85 px-2 py-0.5 text-[11px] font-medium text-text tabular-nums backdrop-blur-sm">
            <Clock className="h-3 w-3 text-text-muted" aria-hidden="true" />
            {formatClockTime(video.duration_seconds)}
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <Link
            href={href}
            className="line-clamp-2 text-[15px] font-semibold leading-snug text-text transition-colors hover:text-primary"
          >
            {video.title}
          </Link>
          {video.channel && (
            <p className="truncate text-[12px] text-text-muted">{video.channel}</p>
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="default" className="text-[11px]">
              {video.category}
            </Badge>
            <Badge variant="default" className="gap-1 text-[11px]">
              <Globe className="h-3 w-3" aria-hidden="true" />
              {video.accent}
            </Badge>
            {hasTranscript && (
              <Badge variant="green" className="gap-1 text-[11px]">
                <FileText className="h-3 w-3" aria-hidden="true" />
                Script
              </Badge>
            )}
          </div>

          {video.user_id !== null && onDelete && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={deleting}
              aria-label={`Remove ${video.title} from library`}
              onClick={() => onDelete(video.id)}
              className="h-7 w-7 p-0 text-text-faint hover:text-danger"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
