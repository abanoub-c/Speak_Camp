"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Mic,
  Target,
} from "lucide-react";
import { Recorder } from "@/components/practice/Recorder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/sonner";
import { AiProviderSelector } from "@/features/evaluation/components/AiProviderSelector";
import type { ConfiguredAiProviders } from "@/lib/ai/models";
import { deletePendingRecording } from "@/lib/audio/idb-queue";
import type { CapturedRecording } from "@/stores/recorder-store";
import type { AiProviderMode, ShadowingEvaluationSummary } from "@/types/domain";
import { useShadowTimerStore } from "@/stores/shadow-timer-store";

export interface ShadowingRecorderPanelProps {
  topic: string;
  videoId?: string | null;
  aiClipId?: string | null;
  campId?: string | null;
  hasReferenceTranscript: boolean;
  aiProviders: ConfiguredAiProviders;
  onRecordingEvaluated?: (sessionId: string) => void;
}

interface InlineShadowEvalResult {
  sessionId: string;
  recordingId: string;
  wpm: number;
  pronScore: number;
  shadowing: ShadowingEvaluationSummary | null;
}

export function ShadowingRecorderPanel({
  topic,
  videoId = null,
  aiClipId = null,
  campId = null,
  hasReferenceTranscript,
  aiProviders,
  onRecordingEvaluated,
}: ShadowingRecorderPanelProps) {
  const [expanded, setExpanded] = React.useState(false);
  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(aiProviders.defaultMode);
  const [stage, setStage] = React.useState<
    "idle" | "uploading" | "transcribing" | "analyzing" | "done" | "failed"
  >("idle");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<InlineShadowEvalResult | null>(null);

  const { sessionId, setSessionId } = useShadowTimerStore();

  async function handleRecordingComplete(payload: CapturedRecording) {
    setStage("uploading");
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("audio", payload.blob, "shadowing-recording");
      formData.append(
        "metadata",
        JSON.stringify({
          sessionId: sessionId ?? undefined,
          campId: campId || undefined,
          videoId: videoId || undefined,
          aiClipId: aiClipId || undefined,
          exerciseType: "shadowing",
          topic,
          roundIndex: 0,
          durationSeconds: Math.max(0.5, payload.durationSeconds),
          trimmedDurationSeconds: Math.max(0.5, payload.trimmedDurationSeconds),
          pauses: payload.pauses,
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

      // Link the shadowing timer store to the created/existing session
      if (!sessionId) {
        setSessionId(uploadJson.sessionId);
      }

      if (payload.pendingLocalId) {
        await deletePendingRecording(payload.pendingLocalId).catch(() => undefined);
      }

      setStage("transcribing");

      const analyzeRes = await fetch(`/api/analyze/${uploadJson.recordingId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerMode }),
      });

      const analyzeJson = (await analyzeRes.json()) as {
        error?: string;
        metrics?: { wpm?: number; pronScore?: number };
        shadowing?: ShadowingEvaluationSummary | null;
      };

      if (!analyzeRes.ok) {
        throw new Error(analyzeJson.error ?? "Evaluation failed.");
      }

      setStage("done");
      setResult({
        sessionId: uploadJson.sessionId,
        recordingId: uploadJson.recordingId,
        wpm: Math.round(analyzeJson.metrics?.wpm ?? 0),
        pronScore: Math.round(analyzeJson.metrics?.pronScore ?? 0),
        shadowing: analyzeJson.shadowing ?? null,
      });
      onRecordingEvaluated?.(uploadJson.sessionId);
      toast.success("Shadowing recording evaluated!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not evaluate shadowing recording.";
      setStage("failed");
      setErrorMessage(msg);
      toast.error(msg);
    }
  }

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60 sm:px-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
            <Mic className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-text">
                Record while shadowing (optional)
              </span>
              {hasReferenceTranscript ? (
                <Badge variant="green" className="text-[11px]">
                  Accuracy · Completeness · Pace Match
                </Badge>
              ) : (
                <Badge variant="default" className="text-[11px]">
                  Pronunciation &amp; Fluency
                </Badge>
              )}
            </div>
            <p className="text-[12px] text-text-muted">
              {hasReferenceTranscript
                ? "Compare your shadowed voice word-for-word against the reference transcript."
                : "Add a transcript to unlock word accuracy & completeness scoring."}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] text-text-muted">
              Tip: Use headphones while shadowing so your mic captures your voice cleanly.
            </p>
            <AiProviderSelector
              value={providerMode}
              onChange={setProviderMode}
              configured={aiProviders}
            />
          </div>

          <Recorder
            sessionId={sessionId ?? undefined}
            exerciseType="shadowing"
            topic={topic}
            disabled={stage === "uploading" || stage === "transcribing" || stage === "analyzing"}
            onRecordingComplete={handleRecordingComplete}
          />

          {(stage === "uploading" || stage === "transcribing" || stage === "analyzing") && (
            <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-bg-subtle px-3.5 py-2.5 text-[13px] text-text">
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
              <span>
                {stage === "uploading"
                  ? "Uploading your shadowing audio…"
                  : "Transcribing & scoring shadowing alignment…"}
              </span>
            </div>
          )}

          {stage === "failed" && errorMessage && (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-danger/40 bg-danger/10 p-3 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {result && (
            <div className="space-y-3 rounded-[var(--radius-md)] border border-accent/35 bg-accent-soft/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-text">
                  <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                  Shadowing Evaluation Ready
                </div>
                <Button asChild size="sm" variant="primary">
                  <Link href={`/sessions/${result.sessionId}`}>
                    Open full results
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {result.shadowing ? (
                  <>
                    <div className="rounded-[var(--radius-sm)] border border-border bg-surface p-2.5">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                        Word Accuracy
                      </p>
                      <p className="font-num mt-0.5 text-[22px] font-bold text-accent">
                        {result.shadowing.shadowAccuracy}%
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-sm)] border border-border bg-surface p-2.5">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                        Completeness
                      </p>
                      <p className="font-num mt-0.5 text-[22px] font-bold text-info">
                        {result.shadowing.shadowCompleteness}%
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-sm)] border border-border bg-surface p-2.5">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                        Pace Match
                      </p>
                      <p className="font-num mt-0.5 text-[22px] font-bold text-primary">
                        {result.shadowing.shadowPaceMatch !== null
                          ? `${result.shadowing.shadowPaceMatch}%`
                          : `${result.wpm} WPM`}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 rounded-[var(--radius-sm)] border border-border bg-surface p-2.5 sm:col-span-3">
                    <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-text-faint">
                      <Target className="h-3.5 w-3.5" aria-hidden="true" />
                      Speaking Rate
                    </p>
                    <p className="font-num mt-0.5 text-[22px] font-bold text-text">
                      {result.wpm} WPM
                    </p>
                  </div>
                )}

                <div className="rounded-[var(--radius-sm)] border border-border bg-surface p-2.5">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-text-faint">
                    Pronunciation
                  </p>
                  <p className="font-num mt-0.5 text-[22px] font-bold text-text">
                    {result.pronScore} / 100
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
