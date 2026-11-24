"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useShadowTimerStore } from "@/stores/shadow-timer-store";
import { useCelebrationStore } from "@/stores/celebration-store";
import { completeShadowingSessionAction } from "../actions";
import { SHADOWING_DIFFICULTY_OPTIONS } from "../constants";
import { formatClockTime } from "../lib/youtube";

const COMFORT_OPTIONS = [
  { value: 1, emoji: "😣", label: "Tense" },
  { value: 2, emoji: "😕", label: "Tricky" },
  { value: 3, emoji: "😐", label: "Okay" },
  { value: 4, emoji: "🙂", label: "Smooth" },
  { value: 5, emoji: "😄", label: "Flowing" },
] as const;

export interface ShadowingFinishDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  topic: string;
  videoId?: string | null;
  aiClipId?: string | null;
  campId?: string | null;
  hasEvaluatedRecording?: boolean;
}

export function ShadowingFinishDialog({
  open,
  onOpenChange,
  topic,
  videoId = null,
  aiClipId = null,
  campId = null,
  hasEvaluatedRecording = false,
}: ShadowingFinishDialogProps) {
  const router = useRouter();
  const { sessionId, elapsedSeconds, reps, pause, markSaved } = useShadowTimerStore();

  const [comfortScore, setComfortScore] = React.useState<number | null>(4);
  const [difficulty, setDifficulty] = React.useState<number | null>(3);
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      pause();
    }
  }, [open, pause]);

  async function handleSave(navigateToResults: boolean) {
    setSaving(true);
    const res = await completeShadowingSessionAction({
      sessionId,
      campId,
      videoId,
      aiClipId,
      topic,
      durationSeconds: Math.max(1, elapsedSeconds),
      reps,
      comfortScore,
      difficulty,
      notes,
    });
    setSaving(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not save shadowing session.");
      return;
    }

    markSaved(res.data.sessionId, res.data.durationSeconds);
    if (res.data.gamification) {
      useCelebrationStore.getState().triggerReward(res.data.gamification);
    } else {
      toast.success("Shadowing session saved!");
    }
    onOpenChange(false);

    if (navigateToResults) {
      router.refresh();
      router.push(`/sessions/${res.data.sessionId}`);
    } else {
      router.refresh();
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-accent" aria-hidden="true" />
            Finish Shadowing Session
          </DialogTitle>
          <DialogDescription>
            Log your comfort, perceived difficulty, and quick takeaways for{" "}
            <span className="font-medium text-text">{topic}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Summary strip */}
          <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle px-3.5 py-2.5 text-[13px]">
            <span className="text-text-muted">Time shadowed:</span>
            <Badge variant="ember" className="font-mono">
              {formatClockTime(Math.max(1, elapsedSeconds))}
            </Badge>
            {reps > 0 && (
              <>
                <span className="text-text-faint">·</span>
                <span className="text-text-muted">Loops:</span>
                <Badge variant="default" className="font-num">
                  {reps}
                </Badge>
              </>
            )}
          </div>

          {/* Comfort score 1-5 */}
          <div className="space-y-2">
            <Label>How comfortable did you feel?</Label>
            <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Comfort score">
              {COMFORT_OPTIONS.map((opt) => {
                const active = comfortScore === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setComfortScore(opt.value)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-[var(--radius-md)] border px-2 py-2.5 transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    <span className="text-[24px] leading-none" aria-hidden="true">
                      {opt.emoji}
                    </span>
                    <span className="font-num text-[11px] font-bold">{opt.value}</span>
                    <span className="text-[10px]">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Perceived difficulty 1-5 */}
          <div className="space-y-2">
            <Label>Perceived difficulty</Label>
            <div
              className="grid grid-cols-5 gap-1.5"
              role="radiogroup"
              aria-label="Perceived difficulty"
            >
              {SHADOWING_DIFFICULTY_OPTIONS.map((opt) => {
                const active = difficulty === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDifficulty(opt.value)}
                    className={cn(
                      "flex flex-col items-center gap-0.5 rounded-[var(--radius-sm)] border px-1.5 py-2 text-center transition-colors",
                      active
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                    )}
                  >
                    <span className="font-num text-[13px] font-bold">{opt.value}</span>
                    <span className="text-[10px] leading-tight">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional notes */}
          <div className="space-y-1.5">
            <Label htmlFor="shadow-notes">Notes (optional)</Label>
            <Textarea
              id="shadow-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tricky sounds, linked phrases, or expressions to review…"
              maxLength={2000}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Keep practicing
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={hasEvaluatedRecording ? "secondary" : "primary"}
              disabled={saving}
              onClick={() => void handleSave(false)}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Save &amp; stay
            </Button>
            <Button
              type="button"
              variant={hasEvaluatedRecording ? "primary" : "secondary"}
              disabled={saving}
              onClick={() => void handleSave(true)}
            >
              Save &amp; view results
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
