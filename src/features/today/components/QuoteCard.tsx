"use client";

import * as React from "react";
import { Mic, RefreshCw, Sparkles } from "lucide-react";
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
import { cn } from "@/lib/utils";
import type { Quote } from "@/types/domain";
import { getNextQuoteIndex } from "../lib/quotes";

export interface QuoteCardProps {
  quotes: readonly Quote[];
  initialIndex: number;
  className?: string;
}

export function QuoteCard({ quotes, initialIndex, className }: QuoteCardProps) {
  const [index, setIndex] = React.useState(initialIndex);
  const [readAloudOpen, setReadAloudOpen] = React.useState(false);

  const currentQuote = quotes[index] ??
    quotes[0] ?? {
      id: "default",
      text: "The more you speak, the less you fear speaking.",
      author: "SpeakCamp",
    };

  function handleNextQuote() {
    setIndex((prev) => getNextQuoteIndex(prev, quotes.length));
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
              onClick={() => setReadAloudOpen(true)}
              iconLeft={<Mic className="h-3.5 w-3.5 text-primary" />}
            >
              Read it aloud
            </Button>
          </div>
        </div>
      </Card>

      <Dialog open={readAloudOpen} onOpenChange={setReadAloudOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mic className="h-5 w-5 text-primary" aria-hidden="true" />
              Warm-up: Read it aloud
            </DialogTitle>
            <DialogDescription>
              Read this sentence out loud twice — once slowly for clear pronunciation, then again at
              a smooth, natural pace.
            </DialogDescription>
          </DialogHeader>

          <div className="my-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-5">
            <p className="text-[20px] font-medium italic leading-relaxed text-text">
              &ldquo;{currentQuote.text}&rdquo;
            </p>
            <p className="mt-2 text-[13px] text-text-muted">— {currentQuote.author}</p>
          </div>

          <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-dashed border-border bg-surface-2/50 px-3 py-2 text-[12px] text-text-muted">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Live mic recording and instant pronunciation check will activate here in Phase 4.
            </span>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={handleNextQuote}
              iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Try another quote
            </Button>
            <Button type="button" onClick={() => setReadAloudOpen(false)}>
              Done warming up
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
