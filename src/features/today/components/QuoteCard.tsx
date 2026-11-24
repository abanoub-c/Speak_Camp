"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Mic, RefreshCw, Sparkles } from "lucide-react";
import { Recorder } from "@/components/practice/Recorder";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { deletePendingRecording } from "@/lib/audio/idb-queue";
import { getAudioFileExtension } from "@/lib/audio/recorder";
import { cn } from "@/lib/utils";
import { useRecorderStore } from "@/stores/recorder-store";
import type { Quote } from "@/types/domain";
import { getNextQuoteIndex } from "../lib/quotes";

export interface QuoteCardProps {
  quotes: readonly Quote[];
  initialIndex: number;
  className?: string;
}

export function QuoteCard({ quotes, initialIndex, className }: QuoteCardProps) {
  const router = useRouter();
  const captured = useRecorderStore((s) => s.captured);
  const resetRecorder = useRecorderStore((s) => s.reset);

  const [index, setIndex] = React.useState(initialIndex);
  const [readAloudOpen, setReadAloudOpen] = React.useState(false);
  const [evaluating, setEvaluating] = React.useState(false);

  const currentQuote = quotes[index] ??
    quotes[0] ?? {
      id: "default",
      text: "The more you speak, the less you fear speaking.",
      author: "SpeakCamp",
    };

  function handleNextQuote() {
    setIndex((prev) => getNextQuoteIndex(prev, quotes.length));
  }

  function handleOpenChange(open: boolean) {
    setReadAloudOpen(open);
    if (!open) {
      resetRecorder();
    }
  }

  async function handleEvaluateReadAloud() {
    if (!captured) return;
    setEvaluating(true);
    try {
      const ext = getAudioFileExtension(captured.mimeType);
      const formData = new FormData();
      formData.append("audio", captured.blob, `read-aloud.${ext}`);
      formData.append(
        "metadata",
        JSON.stringify({
          exerciseType: "read_aloud",
          topic: `Read aloud: ${currentQuote.text.slice(0, 140)}`,
          roundIndex: 0,
          durationSeconds: captured.durationSeconds,
          trimmedDurationSeconds: captured.trimmedDurationSeconds,
          pauses: captured.pauses,
        }),
      );

      const uploadRes = await fetch("/api/recordings/upload", {
        method: "POST",
        body: formData,
      });
      const uploadJson = (await uploadRes.json()) as {
        sessionId?: string;
        recordingId?: string;
        error?: string;
      };
      if (!uploadRes.ok || !uploadJson.recordingId || !uploadJson.sessionId) {
        throw new Error(uploadJson.error ?? "Upload failed.");
      }

      if (captured.pendingLocalId) {
        await deletePendingRecording(captured.pendingLocalId);
      }

      const analyzeRes = await fetch(`/api/analyze/${uploadJson.recordingId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "auto" }),
      });

      if (!analyzeRes.ok) {
        const errJson = (await analyzeRes.json()) as { error?: string };
        toast.error(errJson.error ?? "Evaluation failed — opening saved session.");
      } else {
        toast.success("Read-aloud evaluation ready!");
      }

      setReadAloudOpen(false);
      resetRecorder();
      router.push(`/sessions/${uploadJson.sessionId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not evaluate recording.");
    } finally {
      setEvaluating(false);
    }
  }

  return (
    <>
      <Card
        aria-label="Daily quote"
        className={cn(
          "flex h-full flex-col justify-between rounded-[var(--radius-xl)] p-6",
          className,
        )}
      >
        <div>
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Quote of the day
          </h2>

          <div className="mt-5">
            <span
              className="font-display block text-[64px] font-bold leading-[0.65] text-primary select-none"
              aria-hidden="true"
            >
              &ldquo;
            </span>
            <blockquote className="mt-3 text-[21px] font-medium italic leading-[1.42] tracking-[-0.01em] text-text sm:text-[25px]">
              {currentQuote.text}
            </blockquote>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
          <p className="text-[14px] font-medium text-text-muted">— {currentQuote.author}</p>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleNextQuote}
              disabled={quotes.length <= 1}
              iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
            >
              New
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleOpenChange(true)}
              iconLeft={<Mic className="h-3.5 w-3.5 text-primary" />}
            >
              Read it aloud
            </Button>
          </div>
        </div>
      </Card>

      <Dialog open={readAloudOpen} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mic className="h-5 w-5 text-primary" aria-hidden="true" />
              Warm-up: Read it aloud
            </DialogTitle>
            <DialogDescription>
              Read this quote aloud naturally, then run a quick pronunciation & fluency check.
            </DialogDescription>
          </DialogHeader>

          <div className="my-1 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
            <p className="text-[18px] font-medium italic leading-relaxed text-text">
              &ldquo;{currentQuote.text}&rdquo;
            </p>
            <p className="mt-1.5 text-[12px] text-text-muted">— {currentQuote.author}</p>
          </div>

          <Recorder
            compact
            exerciseType="read_aloud"
            topic={`Read aloud: ${currentQuote.text.slice(0, 120)}`}
            disabled={evaluating}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={handleNextQuote}
              disabled={evaluating}
              iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Another quote
            </Button>
            {captured ? (
              <Button
                type="button"
                loading={evaluating}
                onClick={() => void handleEvaluateReadAloud()}
                iconLeft={<Sparkles className="h-4 w-4" />}
              >
                Check speaking
              </Button>
            ) : (
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Done warming up
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
