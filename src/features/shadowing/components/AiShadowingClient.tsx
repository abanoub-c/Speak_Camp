"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  FileEdit,
  Gauge,
  Globe,
  Headphones,
  Loader2,
  Sparkles,
  Square,
  Tent,
  Trash2,
  Volume2,
} from "lucide-react";
import { ShadowTimer } from "@/components/practice/ShadowTimer";
import { Badge, LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { countSpokenWords } from "@/lib/metrics/tokens";
import { cn } from "@/lib/utils";
import { useShadowTimerStore } from "@/stores/shadow-timer-store";
import {
  CEFR_LEVELS,
  SHADOWING_ACCENTS,
  type AiClipRecord,
  type CefrLevel,
  type ShadowingAccent,
  type TtsEnginePreference,
} from "@/types/domain";
import { deleteAiClipAction } from "../actions";
import {
  AI_TOPIC_PRESETS,
  AI_VOICE_CATALOG,
  SHADOWING_ACCENT_META,
  SHADOWING_CEFR_WORD_BUDGETS,
  SHADOWING_WPM_MAX,
  SHADOWING_WPM_MIN,
  SHADOWING_WPM_PRESETS,
  SHADOWING_WPM_STEP,
} from "../constants";
import { formatClockTime } from "../lib/youtube";
import type { AiShadowingPageData } from "../queries";
import { AiClipPlayer } from "./AiClipPlayer";
import { ShadowingFinishDialog } from "./ShadowingFinishDialog";
import { ShadowingRecorderPanel } from "./ShadowingRecorderPanel";

export interface AiShadowingClientProps {
  initialData: AiShadowingPageData;
  initialClipId?: string;
}

export function AiShadowingClient({ initialData, initialClipId }: AiShadowingClientProps) {
  const [clips, setClips] = React.useState<AiClipRecord[]>(initialData.clips);
  const [selectedClipId, setSelectedClipId] = React.useState<string | null>(() => {
    if (initialClipId && initialData.clips.some((c) => c.id === initialClipId)) {
      return initialClipId;
    }
    return initialData.clips[0]?.id ?? null;
  });

  const [quotaUsed, setQuotaUsed] = React.useState(initialData.dailyQuotaUsed);
  const [shopCredits, setShopCredits] = React.useState(initialData.shopAiCredits);
  const quotaLimit = initialData.dailyQuotaLimit;
  const hasTtsProvider = initialData.aiProviders.deepgram || initialData.aiProviders.gemini;
  const hasBothTtsEngines = initialData.aiProviders.deepgram && initialData.aiProviders.gemini;
  const quotaRemaining = Math.max(0, quotaLimit - quotaUsed);
  const totalAvailableGenerations = quotaRemaining + shopCredits;

  const [campId, setCampId] = React.useState<string>(initialData.linkedCamp?.id ?? "");

  // Generator controls
  const [topic, setTopic] = React.useState("Job interviews: introducing yourself with confidence");
  const [cefrLevel, setCefrLevel] = React.useState<CefrLevel>(initialData.userCefrLevel);
  const [targetWpm, setTargetWpm] = React.useState<number>(
    SHADOWING_CEFR_WORD_BUDGETS[initialData.userCefrLevel],
  );
  const [accent, setAccent] = React.useState<ShadowingAccent>("US");
  const [voice, setVoice] = React.useState<string>("Sulafat");
  const [ttsEngine, setTtsEngine] = React.useState<TtsEnginePreference>("auto");

  // Script review / generation state
  const [draftScript, setDraftScript] = React.useState("");
  const [draftTitle, setDraftTitle] = React.useState("");
  const [showScriptEditor, setShowScriptEditor] = React.useState(false);
  const [generatingStage, setGeneratingStage] = React.useState<
    "idle" | "script" | "tts"
  >("idle");
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [clipFilterLevel, setClipFilterLevel] = React.useState<"ALL" | CefrLevel>("ALL");
  const [finishOpen, setFinishOpen] = React.useState(false);
  const [hasEvaluatedRecording, setHasEvaluatedRecording] = React.useState(false);

  // Voice audition preview state (client blob cache + single reusable audio element)
  const [previewState, setPreviewState] = React.useState<{
    voiceId: string;
    status: "loading" | "playing";
  } | null>(null);
  const previewAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const previewAbortRef = React.useRef<AbortController | null>(null);
  const previewCacheRef = React.useRef<Map<string, string>>(new Map());
  const previewSeqRef = React.useRef(0);

  const { start, pause, incrementReps } = useShadowTimerStore();

  const stopVoicePreview = React.useCallback(() => {
    previewSeqRef.current += 1;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    const audio = previewAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore if audio metadata is not loaded yet.
      }
    }
    setPreviewState(null);
  }, []);

  React.useEffect(() => {
    const cache = previewCacheRef.current;
    return () => {
      previewAbortRef.current?.abort();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = "";
        previewAudioRef.current = null;
      }
      for (const objectUrl of cache.values()) {
        URL.revokeObjectURL(objectUrl);
      }
      cache.clear();
    };
  }, []);

  const handleSelectVoice = React.useCallback(
    async (nextVoiceId: string) => {
      const wasSameAndPlaying =
        voice === nextVoiceId &&
        previewState?.voiceId === nextVoiceId &&
        previewState.status === "playing";

      setVoice(nextVoiceId);

      // Clicking the voice that is currently playing stops the preview cleanly.
      if (wasSameAndPlaying) {
        stopVoicePreview();
        return;
      }

      if (!hasTtsProvider) {
        return;
      }

      stopVoicePreview();
      const seq = previewSeqRef.current;
      const cacheKey = `${nextVoiceId}:${accent}:${ttsEngine}`;

      let audio = previewAudioRef.current;
      if (!audio) {
        audio = new Audio();
        audio.preload = "auto";
        previewAudioRef.current = audio;
      }

      const startPlayback = async (objectUrl: string) => {
        if (seq !== previewSeqRef.current || !previewAudioRef.current) return;
        const player = previewAudioRef.current;
        player.src = objectUrl;
        player.onended = () => {
          if (seq === previewSeqRef.current) {
            setPreviewState(null);
          }
        };
        player.onerror = () => {
          if (seq === previewSeqRef.current) {
            setPreviewState(null);
          }
        };
        setPreviewState({ voiceId: nextVoiceId, status: "playing" });
        try {
          await player.play();
        } catch {
          if (seq === previewSeqRef.current) {
            setPreviewState(null);
          }
        }
      };

      const cachedUrl = previewCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        await startPlayback(cachedUrl);
        return;
      }

      const controller = new AbortController();
      previewAbortRef.current = controller;
      setPreviewState({ voiceId: nextVoiceId, status: "loading" });

      try {
        const res = await fetch(
          `/api/ai/tts/preview?voice=${encodeURIComponent(nextVoiceId)}&accent=${encodeURIComponent(accent)}&engine=${encodeURIComponent(ttsEngine)}`,
          { signal: controller.signal },
        );

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          if (seq === previewSeqRef.current) {
            setPreviewState(null);
            toast.error(errBody.error ?? "Could not play voice preview.");
          }
          return;
        }

        const audioBlob = await res.blob();
        if (seq !== previewSeqRef.current) return;

        const objectUrl = URL.createObjectURL(audioBlob);
        previewCacheRef.current.set(cacheKey, objectUrl);
        await startPlayback(objectUrl);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (seq === previewSeqRef.current) {
          setPreviewState(null);
          toast.error("Network error while loading voice preview.");
        }
      }
    },
    [accent, hasTtsProvider, previewState, stopVoicePreview, ttsEngine, voice],
  );

  const activeCamp = React.useMemo(
    () => initialData.activeCamps.find((c) => c.id === campId) ?? null,
    [initialData.activeCamps, campId],
  );
  const dailyTarget =
    activeCamp?.shadowingSettings?.dailyMinutes ?? initialData.dailyTargetMinutes;

  const activeClip = React.useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId],
  );

  const filteredClips = React.useMemo(
    () =>
      clipFilterLevel === "ALL"
        ? clips
        : clips.filter((c) => c.cefr_level === clipFilterLevel),
    [clips, clipFilterLevel],
  );

  function handlePlayingChange(playing: boolean) {
    if (playing) {
      stopVoicePreview();
    }
    const autoStart = useShadowTimerStore.getState().autoStartWithPlayback;
    if (!autoStart) return;
    if (playing) {
      start();
    } else {
      pause();
    }
  }

  async function requestScript(): Promise<{ title: string; script: string } | null> {
    if (!topic.trim()) {
      toast.error("Enter a topic first.");
      return null;
    }

    setGeneratingStage("script");
    try {
      const res = await fetch("/api/ai/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topic.trim(),
          cefrLevel,
          accent,
          targetWpm,
        }),
      });
      const json = (await res.json()) as {
        title?: string;
        script?: string;
        wordCount?: number;
        error?: string;
      };
      if (!res.ok || !json.script) {
        toast.error(json.error ?? "Could not generate script.");
        return null;
      }

      const nextTitle = json.title?.trim() || topic.trim();
      setDraftTitle(nextTitle);
      setDraftScript(json.script);
      return { title: nextTitle, script: json.script };
    } catch {
      toast.error("Network error while generating script.");
      return null;
    } finally {
      setGeneratingStage("idle");
    }
  }

  async function synthesizeVoice(scriptText: string, clipTopic: string) {
    stopVoicePreview();
    if (totalAvailableGenerations <= 0) {
      toast.error(
        `Daily free quota (${quotaLimit}/day) reached. Grab extra AI Voice Credits in the Shop!`,
      );
      return;
    }

    setGeneratingStage("tts");
    try {
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: clipTopic.slice(0, 200),
          cefrLevel,
          accent,
          voice,
          speed: 1.0,
          targetWpm,
          ttsEngine,
          script: scriptText.trim(),
        }),
      });
      const json = (await res.json()) as {
        clip?: AiClipRecord;
        actualWpm?: number;
        wordCount?: number;
        quota?: {
          used: number;
          limit: number;
          usedShopCredit?: boolean;
          shopCreditsRemaining?: number | null;
        };
        error?: string;
      };

      if (!res.ok || !json.clip) {
        toast.error(json.error ?? "Could not synthesize voice.");
        return;
      }

      setClips((prev) => [json.clip!, ...prev]);
      setSelectedClipId(json.clip.id);
      setHasEvaluatedRecording(false);
      if (json.quota) {
        setQuotaUsed(json.quota.used);
        if (typeof json.quota.shopCreditsRemaining === "number") {
          setShopCredits(json.quota.shopCreditsRemaining);
        }
      } else {
        setQuotaUsed((u) => u + 1);
      }
      setShowScriptEditor(false);
      const durLabel = formatClockTime(json.clip.duration_seconds);
      const wpmLabel = json.actualWpm ? ` · ~${json.actualWpm} WPM` : "";
      toast.success(
        json.quota?.usedShopCredit
          ? `Clip ready (${durLabel}${wpmLabel})! Used 1 Shop AI credit.`
          : `1-minute clip ready (${durLabel}${wpmLabel})!`,
      );
    } catch {
      toast.error("Network error while generating AI voice.");
    } finally {
      setGeneratingStage("idle");
    }
  }

  async function handleOneClickGenerate(event: React.FormEvent) {
    event.preventDefault();
    if (totalAvailableGenerations <= 0) {
      toast.error(`You've used all ${quotaLimit} free generations today. Visit the Shop for +5 AI credits!`);
      return;
    }
    const drafted = await requestScript();
    if (!drafted) return;
    await synthesizeVoice(drafted.script, drafted.title);
  }

  async function handleDraftOnly() {
    const drafted = await requestScript();
    if (drafted) {
      setShowScriptEditor(true);
      toast.success("Script drafted — review or edit it, then click Synthesize Voice.");
    }
  }

  async function handleDeleteClip(clipId: string) {
    setDeletingId(clipId);
    const res = await deleteAiClipAction(clipId);
    setDeletingId(null);
    if (!res.success) {
      toast.error(res.error ?? "Could not delete clip.");
      return;
    }
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== clipId);
      if (selectedClipId === clipId) {
        setSelectedClipId(next[0]?.id ?? null);
      }
      return next;
    });
    toast.success("AI clip deleted.");
  }

  const isBusy = generatingStage !== "idle";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href={campId ? `/shadowing?camp=${encodeURIComponent(campId)}` : "/shadowing"}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Shadowing library
          </Link>
          <h1 className="font-display mt-1.5 text-[28px] font-bold leading-tight text-text sm:text-[30px]">
            AI 1-Minute Voice
          </h1>
          <p className="mt-1 text-[14px] text-text-muted">
            Generate a CEFR-level 1-minute script &amp; natural AI audio on any topic, then shadow
            with live word highlighting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant={quotaRemaining > 0 ? "ember" : "warning"} className="gap-1.5 px-3 py-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {quotaRemaining} / {quotaLimit} free clips left today
          </Badge>

          {shopCredits > 0 ? (
            <Badge variant="green" className="gap-1.5 px-3 py-1.5 font-num">
              +{shopCredits} Shop credit{shopCredits === 1 ? "" : "s"}
            </Badge>
          ) : quotaRemaining === 0 ? (
            <Link
              href="/shop?tab=ai_credit"
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-soft px-3 py-1.5 text-[12px] font-semibold text-primary hover:opacity-90"
            >
              Get +5 AI credits in Shop
            </Link>
          ) : null}

          {initialData.activeCamps.length > 0 && (
            <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-1.5">
              <Tent className="h-4 w-4 text-primary" aria-hidden="true" />
              <select
                value={campId}
                onChange={(e) => setCampId(e.target.value)}
                aria-label="Camp linked to AI shadowing"
                className="bg-transparent text-[13px] font-medium text-text focus:outline-none"
              >
                <option value="">Free practice</option>
                {initialData.activeCamps.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Schema pending warning */}
      {initialData.schemaPending && (
        <Card className="border-warning/40 bg-warning/10 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <p className="text-[13px] text-text">
              Run <code className="font-mono">supabase/migrations/0006_shadowing.sql</code> in
              Supabase SQL Editor to enable saving AI clips and tracking daily TTS quota.
            </p>
          </div>
        </Card>
      )}

      {/* Missing TTS key warning */}
      {!hasTtsProvider && (
        <Card className="border-warning/40 bg-warning/10 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <p className="text-[13px] text-text">
              Add <code className="font-mono">DEEPGRAM_API_KEY</code> (recommended, Aura-2 fast MP3)
              or <code className="font-mono">GEMINI_API_KEY</code> in{" "}
              <code className="font-mono">.env.local</code> to enable AI voice synthesis.
            </p>
          </div>
        </Card>
      )}

      {/* Generator Card */}
      <Card className="p-5 sm:p-6">
        <form onSubmit={(e) => void handleOneClickGenerate(e)} className="space-y-5">
          {/* Topic + Presets */}
          <div className="space-y-2">
            <Label htmlFor="ai-topic">What do you want to shadow today?</Label>
            <Input
              id="ai-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Job interviews, Ordering at a restaurant, Explaining a tech bug…"
              maxLength={200}
              required
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {AI_TOPIC_PRESETS.map((preset) => (
                <button
                  key={preset.topic}
                  type="button"
                  onClick={() => setTopic(preset.topic)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[12px] transition-colors",
                    topic === preset.topic
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  {preset.topic.split(":")[0]}
                </button>
              ))}
            </div>
          </div>

          {/* CEFR Level + Accent + Target Speaking Pace (WPM) */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              <Label>CEFR Level (vocabulary &amp; grammar complexity)</Label>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {CEFR_LEVELS.map((lvl) => {
                  const active = cefrLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        setCefrLevel(lvl);
                        setTargetWpm(SHADOWING_CEFR_WORD_BUDGETS[lvl]);
                      }}
                      className={cn(
                        "flex flex-col items-center rounded-[var(--radius-sm)] border px-2 py-2 text-center transition-colors",
                        active
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                      )}
                    >
                      <span className="text-[13px] font-bold">{lvl}</span>
                      <span className="font-mono text-[10px] opacity-80">
                        {SHADOWING_CEFR_WORD_BUDGETS[lvl]} wpm
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 lg:col-span-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-target-wpm" className="flex items-center gap-1.5">
                  <Gauge className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Target speed (for ~1:00 clip)
                </Label>
                <span className="font-mono rounded-[var(--radius-sm)] bg-primary-soft px-2 py-0.5 text-[12px] font-semibold text-primary tabular-nums">
                  {targetWpm} WPM
                </span>
              </div>
              <input
                id="ai-target-wpm"
                type="range"
                min={SHADOWING_WPM_MIN}
                max={SHADOWING_WPM_MAX}
                step={SHADOWING_WPM_STEP}
                value={targetWpm}
                onChange={(e) => setTargetWpm(Number(e.target.value))}
                aria-label="Target speaking speed in words per minute"
                className="h-2 w-full cursor-pointer accent-[var(--primary)]"
              />
              <div className="flex flex-wrap gap-1">
                {SHADOWING_WPM_PRESETS.map((preset) => {
                  const active = targetWpm === preset.wpm;
                  return (
                    <button
                      key={preset.wpm}
                      type="button"
                      title={preset.hint}
                      onClick={() => setTargetWpm(preset.wpm)}
                      className={cn(
                        "font-mono rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                        active
                          ? "border-primary bg-primary-soft font-semibold text-primary"
                          : "border-border bg-bg-subtle text-text-muted hover:bg-surface-2 hover:text-text",
                      )}
                    >
                      {preset.label} · {preset.wpm}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 lg:col-span-3">
              <Label htmlFor="ai-accent">Accent style</Label>
              <select
                id="ai-accent"
                value={accent}
                onChange={(e) => {
                  stopVoicePreview();
                  setAccent(e.target.value as ShadowingAccent);
                }}
                className="flex h-11 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 text-[14px] text-text focus-visible:outline-2 focus-visible:outline-focus"
              >
                {SHADOWING_ACCENTS.map((acc) => (
                  <option key={acc} value={acc}>
                    {SHADOWING_ACCENT_META[acc].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Voice picker + optional Voice Engine selector */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Label>Voice ({AI_VOICE_CATALOG.length} natural studio voices)</Label>
                <span className="text-[12px] text-text-muted">
                  Click any voice to hear a crystal-clear 24 kHz sample
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasBothTtsEngines && (
                  <div
                    className="inline-flex items-center rounded-[var(--radius-sm)] border border-border bg-bg-subtle p-0.5 text-[11px]"
                    role="group"
                    aria-label="Voice synthesis engine"
                  >
                    {(
                      [
                        { id: "auto", label: "Auto" },
                        { id: "gemini", label: "Studio Natural" },
                        { id: "deepgram", label: "Fast Crisp" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          stopVoicePreview();
                          setTtsEngine(opt.id);
                        }}
                        className={cn(
                          "rounded-[var(--radius-sm)] px-2 py-1 font-medium transition-colors",
                          ttsEngine === opt.id
                            ? "bg-primary text-primary-fg shadow-sm"
                            : "text-text-muted hover:text-text",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {previewState && (
                  <button
                    type="button"
                    onClick={stopVoicePreview}
                    aria-label="Stop voice preview"
                    className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:opacity-90"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                    {previewState.status === "loading" ? "Cancel preview" : "Stop preview"}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {AI_VOICE_CATALOG.map((v) => {
                const active = voice === v.id;
                const isLoadingPreview =
                  previewState?.voiceId === v.id && previewState.status === "loading";
                const isPlayingPreview =
                  previewState?.voiceId === v.id && previewState.status === "playing";
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${v.label} (${v.gender}) voice — ${v.tone}. ${
                      isPlayingPreview
                        ? "Playing sample, click to stop"
                        : isLoadingPreview
                          ? "Loading voice sample"
                          : "Click to select and hear sample"
                    }`}
                    title={v.description}
                    onClick={() => void handleSelectVoice(v.id)}
                    className={cn(
                      "flex flex-col items-start gap-0.5 rounded-[var(--radius-md)] border p-2.5 text-left transition-colors",
                      active
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-bg-subtle hover:bg-surface-2",
                    )}
                  >
                    <span
                      className={cn(
                        "flex w-full items-center justify-between gap-1.5 text-[13px] font-semibold",
                        active ? "text-primary" : "text-text",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        {isLoadingPreview ? (
                          <Loader2
                            className="h-3.5 w-3.5 motion-safe:animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Volume2
                            className={cn(
                              "h-3.5 w-3.5",
                              isPlayingPreview && "motion-safe:animate-pulse",
                            )}
                            aria-hidden="true"
                          />
                        )}
                        {v.label}
                      </span>
                      {isPlayingPreview ? (
                        <span
                          aria-hidden="true"
                          className="inline-flex h-3 items-end gap-0.5"
                        >
                          <span className="h-1.5 w-0.5 rounded-full bg-primary motion-safe:animate-pulse" />
                          <span className="h-3 w-0.5 rounded-full bg-primary motion-safe:animate-pulse [animation-delay:150ms]" />
                          <span className="h-2 w-0.5 rounded-full bg-primary motion-safe:animate-pulse [animation-delay:300ms]" />
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium uppercase tracking-wide text-text-faint">
                          {v.gender === "female" ? "F" : "M"}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-text-muted">
                      {isLoadingPreview
                        ? "Loading sample…"
                        : isPlayingPreview
                          ? "Playing sample…"
                          : v.tone}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Script Review Step */}
          {showScriptEditor && (
            <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-script-editor">Edit script before generating voice</Label>
                <span className="font-mono text-[11px] text-text-muted">
                  {draftScript.trim().split(/\s+/).filter(Boolean).length} words
                </span>
              </div>
              <Textarea
                id="ai-script-editor"
                rows={5}
                value={draftScript}
                onChange={(e) => setDraftScript(e.target.value)}
                maxLength={4000}
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowScriptEditor(false)}
                >
                  Hide editor
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    isBusy ||
                    totalAvailableGenerations <= 0 ||
                    !hasTtsProvider ||
                    draftScript.trim().length < 20
                  }
                  onClick={() => void synthesizeVoice(draftScript, draftTitle || topic)}
                >
                  {generatingStage === "tts" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Synthesizing voice…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Synthesize voice (1 credit)
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-[12px] text-text-muted">
              Generates ~<span className="font-mono font-semibold text-text">{targetWpm} words</span>{" "}
              spoken at ~<span className="font-mono font-semibold text-text">{targetWpm} WPM</span>{" "}
              (~1:00) and saves privately to <span className="font-medium text-text">My AI Clips</span>.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isBusy}
                onClick={() => void handleDraftOnly()}
              >
                {generatingStage === "script" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileEdit className="h-4 w-4" aria-hidden="true" />
                )}
                Draft script first
              </Button>
              <Button
                type="submit"
                size="md"
                disabled={isBusy || totalAvailableGenerations <= 0 || !hasTtsProvider}
              >
                {generatingStage === "script" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Writing {cefrLevel} script…
                  </>
                ) : generatingStage === "tts" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Generating {voice} voice…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Generate 1-min clip
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {/* Active AI Clip Shadowing Workspace */}
      {activeClip && (() => {
        const activeWordCount = countSpokenWords(activeClip.script);
        const activeActualWpm =
          activeClip.duration_seconds > 0 && activeWordCount > 0
            ? Math.round((activeWordCount / activeClip.duration_seconds) * 60)
            : null;
        return (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <LevelBadge level={activeClip.cefr_level} />
              <Badge variant="default" className="gap-1">
                <Volume2 className="h-3 w-3" aria-hidden="true" />
                {activeClip.voice}
              </Badge>
              <Badge variant="default" className="gap-1">
                <Globe className="h-3 w-3" aria-hidden="true" />
                {activeClip.accent}
              </Badge>
              {activeActualWpm !== null && (
                <Badge variant="ember" className="gap-1 font-mono text-[11px]">
                  <Gauge className="h-3 w-3" aria-hidden="true" />
                  {activeActualWpm} WPM · {activeWordCount}w
                </Badge>
              )}
              <h2 className="text-[20px] font-bold text-text">{activeClip.topic}</h2>
            </div>
          </div>

          <ShadowTimer
            sourceKey={`ai:${activeClip.id}`}
            topic={`AI Clip: ${activeClip.topic}`}
            aiClipId={activeClip.id}
            campId={campId || null}
            todayBaseSeconds={initialData.todayShadowingSeconds}
            dailyTargetMinutes={dailyTarget}
            onFinishClick={() => setFinishOpen(true)}
          />

          <AiClipPlayer
            clip={activeClip}
            onPlayingChange={handlePlayingChange}
            onLoopComplete={incrementReps}
          />

          <ShadowingRecorderPanel
            topic={`AI Clip: ${activeClip.topic}`}
            aiClipId={activeClip.id}
            campId={campId || null}
            hasReferenceTranscript={true}
            aiProviders={initialData.aiProviders}
            onRecordingEvaluated={() => setHasEvaluatedRecording(true)}
          />

          <ShadowingFinishDialog
            open={finishOpen}
            onOpenChange={setFinishOpen}
            topic={`AI Clip: ${activeClip.topic}`}
            aiClipId={activeClip.id}
            campId={campId || null}
            hasEvaluatedRecording={hasEvaluatedRecording}
          />
        </section>
        );
      })()}

      {/* My AI Clips Library */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[18px] font-semibold text-text">
            <Headphones className="h-5 w-5 text-primary" aria-hidden="true" />
            My AI Clips ({clips.length})
          </h2>

          {clips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {(["ALL", ...CEFR_LEVELS] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setClipFilterLevel(lvl)}
                  className={cn(
                    "rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px] font-medium transition-colors",
                    clipFilterLevel === lvl
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-bg-subtle text-text-muted hover:text-text",
                  )}
                >
                  {lvl === "ALL" ? "All" : lvl}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredClips.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredClips.map((clip) => {
              const isSelected = clip.id === selectedClipId;
              const clipWords = countSpokenWords(clip.script);
              const clipWpm =
                clip.duration_seconds > 0 && clipWords > 0
                  ? Math.round((clipWords / clip.duration_seconds) * 60)
                  : null;
              return (
                <Card
                  key={clip.id}
                  className={cn(
                    "flex flex-col justify-between gap-3 p-4 transition-colors",
                    isSelected
                      ? "border-primary bg-primary-soft/20"
                      : "hover:border-text-faint hover:bg-surface-2/40",
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <LevelBadge level={clip.cefr_level} />
                        <Badge variant="default" className="text-[11px]">
                          {clip.voice} · {clip.accent}
                        </Badge>
                      </div>
                      <span className="font-mono inline-flex items-center gap-1 text-[11px] text-text-faint">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatClockTime(clip.duration_seconds)}
                        {clipWpm ? ` · ${clipWpm} wpm` : ""}
                      </span>
                    </div>
                    <h3 className="line-clamp-2 text-[15px] font-semibold text-text">
                      {clip.topic}
                    </h3>
                    <p className="line-clamp-2 text-[12px] text-text-muted">{clip.script}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? "primary" : "secondary"}
                      onClick={() => {
                        setSelectedClipId(clip.id);
                        setHasEvaluatedRecording(false);
                      }}
                    >
                      {isSelected ? "Active in player" : "Shadow clip"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={deletingId === clip.id}
                      aria-label={`Delete ${clip.topic}`}
                      onClick={() => void handleDeleteClip(clip.id)}
                      className="h-8 w-8 p-0 text-text-faint hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="p-8 text-center">
            <p className="text-[15px] font-semibold text-text">
              {clips.length === 0 ? "No AI clips generated yet" : "No clips at this CEFR level"}
            </p>
            <p className="mt-1 text-[13px] text-text-muted">
              Pick a topic above (like &ldquo;Job interviews&rdquo;) and click{" "}
              <span className="font-medium text-text">Generate 1-min clip</span> to create your
              first custom voice track.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
