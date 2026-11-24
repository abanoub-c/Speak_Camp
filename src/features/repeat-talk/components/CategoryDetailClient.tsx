"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Headphones,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Shuffle,
  Tent,
  Trash2,
} from "lucide-react";
import { MetricChart } from "@/components/charts/MetricChart";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { Badge, DeltaBadge, LevelBadge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { CAMP_COLOR_MAP, REPEAT_TALK_PREP_CHOICES } from "@/features/camps/constants";
import { AiProviderSelector } from "@/features/evaluation/components/AiProviderSelector";
import { cn } from "@/lib/utils";
import {
  CEFR_LEVELS,
  type AiProviderMode,
  type CefrLevel,
  type RepeatTalkPrepSeconds,
  type TopicRecord,
} from "@/types/domain";
import {
  createCustomTopicAction,
  createRepeatTalkSessionAction,
  deleteCustomCategoryAction,
  deleteCustomTopicAction,
} from "../actions";
import { formatPatternSlash } from "../lib/patterns";
import type { CategoryDetailData, CategoryHistorySession } from "../queries";
import { PatternPicker } from "./PatternPicker";
import { RetestComparisonCard } from "./RetestComparisonCard";

function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function toComparisonAttempt(s: CategoryHistorySession, label: string) {
  return {
    id: s.id,
    label,
    dateLabel: s.formattedDate,
    topic: s.topic,
    metrics: {
      wpm: s.wpm,
      longPausesPerMin: s.longPausesPerMin,
      fillersPerMin: s.fillersPerMin,
      grammarScore: s.grammarScore,
      pronScore: s.pronScore,
      structureScore: s.structureScore,
      comfort: s.comfortScore,
      rtWpmGain: s.rtWpmGain,
    },
  };
}

export interface CategoryDetailClientProps {
  data: CategoryDetailData;
}

export function CategoryDetailClient({ data }: CategoryDetailClientProps) {
  const router = useRouter();
  const { category, sessions, activeCamps, aiProviders, userCefrLevel, charts } = data;
  const colorCss = CAMP_COLOR_MAP[category.color]?.cssVar ?? "var(--primary)";

  const [topics, setTopics] = React.useState<TopicRecord[]>(data.topics);
  const [expandedSessionId, setExpandedSessionId] = React.useState<string | null>(
    sessions[0]?.id ?? null,
  );

  // Comparison selectors (default: latest vs its retest baseline or previous attempt)
  const latestSession = sessions[0] ?? null;
  const defaultBaselineId = React.useMemo(() => {
    if (!latestSession) return "";
    if (
      latestSession.retestOfSessionId &&
      sessions.some((s) => s.id === latestSession.retestOfSessionId)
    ) {
      return latestSession.retestOfSessionId;
    }
    return sessions[1]?.id ?? "";
  }, [latestSession, sessions]);

  const [compareCurrentId, setCompareCurrentId] = React.useState<string>(latestSession?.id ?? "");
  const [compareBaselineId, setCompareBaselineId] = React.useState<string>(defaultBaselineId);

  const compareCurrent = sessions.find((s) => s.id === compareCurrentId) ?? sessions[0] ?? null;
  const compareBaseline =
    sessions.find((s) => s.id === compareBaselineId && s.id !== compareCurrent?.id) ??
    sessions.find((s) => s.id !== compareCurrent?.id) ??
    null;

  // Launch / Retest Dialog state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [retestBaseline, setRetestBaseline] = React.useState<CategoryHistorySession | null>(null);
  const [retestTopicChoice, setRetestTopicChoice] = React.useState<"same" | "new">("same");
  const [topicInput, setTopicInput] = React.useState<string>(topics[0]?.prompt ?? "");
  const [pattern, setPattern] = React.useState<number[]>([4, 3, 2]);
  const [prepSeconds, setPrepSeconds] = React.useState<RepeatTalkPrepSeconds>(30);
  const [campId, setCampId] = React.useState<string>("");
  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(aiProviders.defaultMode);
  const [launching, setLaunching] = React.useState(false);

  // Add custom topic inline state
  const [addingTopic, setAddingTopic] = React.useState(false);
  const [newTopicPrompt, setNewTopicPrompt] = React.useState("");
  const [newTopicLevel, setNewTopicLevel] = React.useState<CefrLevel>(userCefrLevel);
  const [savingTopic, setSavingTopic] = React.useState(false);

  // Delete custom category dialog
  const [deleteCatOpen, setDeleteCatOpen] = React.useState(false);
  const [deletingCat, setDeletingCat] = React.useState(false);

  function openNewSessionDialog(presetTopic?: string) {
    setRetestBaseline(null);
    setRetestTopicChoice("new");
    setTopicInput(presetTopic ?? topics[0]?.prompt ?? "");
    setPattern([4, 3, 2]);
    setDialogOpen(true);
  }

  function openRetestDialog(baseline: CategoryHistorySession) {
    setRetestBaseline(baseline);
    setRetestTopicChoice("same");
    setTopicInput(baseline.topic);
    setPattern(baseline.pattern.length >= 2 ? [...baseline.pattern] : [4, 3, 2]);
    setCampId(baseline.campId ?? "");
    setDialogOpen(true);
  }

  function pickRandomTopicForModal() {
    if (topics.length === 0) return;
    const pool = topics.filter((t) => t.prompt !== topicInput);
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? topics[0];
    if (chosen) setTopicInput(chosen.prompt);
  }

  async function handleLaunchSession() {
    const finalTopic =
      retestBaseline && retestTopicChoice === "same"
        ? retestBaseline.topic
        : topicInput.trim();

    if (!finalTopic) {
      toast.error("Please choose or enter a topic.");
      return;
    }

    setLaunching(true);
    const res = await createRepeatTalkSessionAction({
      categoryId: category.id,
      topic: finalTopic,
      pattern,
      prepSeconds,
      campId: campId || null,
      retestOfSessionId: retestBaseline?.id ?? null,
    });

    if (!res.success || !res.data) {
      setLaunching(false);
      toast.error(res.error ?? "Could not start Repeat Talk session.");
      return;
    }

    router.push(
      `/repeat-talk/session/${res.data.sessionId}?prep=${res.data.prepSeconds}&provider=${providerMode}`,
    );
  }

  async function handleAddTopic(e: React.FormEvent) {
    e.preventDefault();
    if (newTopicPrompt.trim().length < 3) {
      toast.error("Prompt must be at least 3 characters.");
      return;
    }
    setSavingTopic(true);
    const res = await createCustomTopicAction({
      categoryId: category.id,
      prompt: newTopicPrompt.trim(),
      cefrLevel: newTopicLevel,
    });
    setSavingTopic(false);
    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not add topic.");
      return;
    }
    setTopics((prev) => [...prev, res.data!]);
    setNewTopicPrompt("");
    setAddingTopic(false);
    toast.success("Custom topic added!");
  }

  async function handleDeleteTopic(topicId: string) {
    const res = await deleteCustomTopicAction(topicId, category.id);
    if (!res.success) {
      toast.error(res.error ?? "Could not delete topic.");
      return;
    }
    setTopics((prev) => prev.filter((t) => t.id !== topicId));
    toast.success("Topic removed.");
  }

  async function handleDeleteCategory() {
    setDeletingCat(true);
    const res = await deleteCustomCategoryAction(category.id);
    setDeletingCat(false);
    if (!res.success) {
      toast.error(res.error ?? "Could not delete category.");
      return;
    }
    toast.success(`Deleted "${category.name}".`);
    router.push("/repeat-talk");
  }

  const bestWpm = React.useMemo(() => {
    const wpms = sessions.map((s) => s.wpm).filter((v): v is number => v !== null);
    return wpms.length > 0 ? Math.round(Math.max(...wpms)) : null;
  }, [sessions]);

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/repeat-talk"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted transition-colors hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All Repeat Talk categories
        </Link>

        {category.is_custom && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDeleteCatOpen(true)}
            className="text-text-muted hover:text-danger"
            iconLeft={<Trash2 className="h-3.5 w-3.5" />}
          >
            Delete category
          </Button>
        )}
      </div>

      {/* Category Hero Header */}
      <Card className="overflow-hidden p-0">
        <div className="h-2 w-full" style={{ backgroundColor: colorCss }} aria-hidden="true" />
        <div className="flex flex-wrap items-center justify-between gap-5 p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-lg)] text-[28px]"
              style={{ backgroundColor: `color-mix(in srgb, ${colorCss} 16%, transparent)` }}
              aria-hidden="true"
            >
              {category.icon}
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[26px] font-bold leading-tight text-text sm:text-[30px]">
                  {category.name}
                </h1>
                {category.is_custom && <Badge variant="default">Custom</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
                <span className="font-num font-semibold text-text">{sessions.length}</span>{" "}
                completed attempt{sessions.length === 1 ? "" : "s"}
                <span aria-hidden="true">·</span>
                <span className="font-num font-semibold text-text">{topics.length}</span> prompts
                {bestWpm !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Best{" "}
                      <strong className="font-num text-accent">{bestWpm} WPM</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {latestSession && (
              <Button
                type="button"
                size="lg"
                onClick={() => openRetestDialog(latestSession)}
                iconLeft={<RotateCcw className="h-4 w-4" />}
              >
                Retest myself
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              variant={latestSession ? "secondary" : "primary"}
              onClick={() => openNewSessionDialog()}
              iconLeft={<Play className="h-4 w-4 fill-current" />}
            >
              New session
            </Button>
          </div>
        </div>
      </Card>

      {/* Side-by-Side Retest Comparison (when ≥ 2 attempts exist) */}
      {compareCurrent && compareBaseline && (
        <RetestComparisonCard
          current={toComparisonAttempt(compareCurrent, "Selected attempt")}
          baseline={toComparisonAttempt(compareBaseline, "Baseline attempt")}
          subtitle="Pick any two attempts in this category to compare fluency, pauses, fillers, and accuracy side by side."
          headerAction={
            sessions.length > 2 ? (
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <select
                  aria-label="Baseline attempt"
                  value={compareBaseline.id}
                  onChange={(e) => setCompareBaselineId(e.target.value)}
                  className="h-8 max-w-[180px] rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2 text-[12px] text-text"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.id === compareCurrent.id}>
                      Base: {s.formattedDate} ({s.wpm ? `${Math.round(s.wpm)} WPM` : "—"})
                    </option>
                  ))}
                </select>
                <span className="text-text-faint">vs</span>
                <select
                  aria-label="Comparison attempt"
                  value={compareCurrent.id}
                  onChange={(e) => setCompareCurrentId(e.target.value)}
                  className="h-8 max-w-[180px] rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2 text-[12px] text-text"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.id === compareBaseline.id}>
                      Curr: {s.formattedDate} ({s.wpm ? `${Math.round(s.wpm)} WPM` : "—"})
                    </option>
                  ))}
                </select>
              </div>
            ) : undefined
          }
        />
      )}

      {/* Category Trend Charts — STRICT MAX 3 PER ROW (Design System §5 & GEMINI.md §7) */}
      <section aria-label="Category progress charts" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            {category.name} metric trends
          </h2>
          <span className="text-[12px] text-text-faint">
            Interactive charts scoped to {category.name}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          <MetricChart
            metricKey="wpm"
            title="Words per minute"
            unit="WPM"
            colorVar="--m-wpm"
            better="up"
            description="Final-round speaking speed excluding fillers (fluent band: 120–160 WPM)."
            data={charts.wpm}
            variant="area"
          />
          <MetricChart
            metricKey="long_pauses_per_min"
            title="Long pauses / min"
            unit="/ min"
            colorVar="--m-pauses"
            better="down"
            description="Internal pauses exceeding your threshold per minute."
            data={charts.longPausesPerMin}
            variant="area"
          />
          <MetricChart
            metricKey="fillers_per_min"
            title="Filler words / min"
            unit="/ min"
            colorVar="--m-fillers"
            better="down"
            description="Hesitations and contextual filler words per minute."
            data={charts.fillersPerMin}
            variant="area"
          />
          <MetricChart
            metricKey="rt_wpm_gain"
            title="Repeat Talk fluency gain"
            unit="%"
            colorVar="--m-lexical"
            better="up"
            description="Percentage WPM speedup from Round 1 to the final round."
            data={charts.rtWpmGain}
            variant="bar"
          />
          <MetricChart
            metricKey="grammar_score"
            title="Grammar"
            unit="/ 100"
            colorVar="--m-grammar"
            better="up"
            description="Average accuracy score across rounds in each session."
            data={charts.grammarScore}
            variant="area"
          />
          <MetricChart
            metricKey="comfort"
            title="Comfort score"
            unit="/ 5"
            colorVar="--m-comfort"
            better="up"
            description="Self-rated speaking comfort (1–5) after each session."
            data={charts.comfort}
            variant="scale"
          />
        </div>
      </section>

      {/* Past Attempts History List with Inline Signed-URL Audio Playback */}
      <section aria-label="Category session history" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Past attempts ({sessions.length})
          </h2>
          {sessions.length > 0 && (
            <span className="text-[12px] text-text-faint">
              Expand any attempt to listen to each round&apos;s audio
            </span>
          )}
        </div>

        {sessions.length === 0 ? (
          <Card className="space-y-4 p-8 text-center">
            <Repeat className="mx-auto h-8 w-8 text-text-faint" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-[16px] font-semibold text-text">
                No {category.name} sessions yet
              </h3>
              <p className="mx-auto max-w-md text-[13px] text-text-muted">
                Complete your first Repeat Talk session in {category.name} to unlock audio history,
                trend charts, and side-by-side Retest comparisons.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => openNewSessionDialog()}
              iconLeft={<Play className="h-4 w-4 fill-current" />}
            >
              Start first {category.name} session
            </Button>
          </Card>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => {
              const isExpanded = expandedSessionId === s.id;
              return (
                <Card key={s.id} className="overflow-hidden p-0">
                  <div className="flex flex-wrap items-start justify-between gap-4 p-4 sm:p-5">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="ember" className="font-num">
                          {formatPatternSlash(s.pattern)}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-[12px] text-text-muted">
                          <Clock className="h-3.5 w-3.5 text-text-faint" aria-hidden="true" />
                          {s.formattedDate} · {formatDurationShort(s.durationSeconds)}
                        </span>
                        {s.campLabel && (
                          <Badge variant="green">
                            <Tent className="h-3 w-3" aria-hidden="true" />
                            {s.campLabel}
                          </Badge>
                        )}
                        {s.retestOfSessionId && <Badge variant="info">Retest</Badge>}
                      </div>

                      <h3 className="text-[15px] font-semibold text-text">{s.topic}</h3>

                      {/* Key Metric Chips */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[12px]">
                        {s.wpm !== null && (
                          <span className="font-num rounded-[var(--radius-sm)] bg-surface-2 px-2.5 py-1 font-semibold text-text">
                            {Math.round(s.wpm)} WPM
                          </span>
                        )}
                        {s.longPausesPerMin !== null && (
                          <span className="font-num rounded-[var(--radius-sm)] bg-surface-2 px-2.5 py-1 text-text-muted">
                            {s.longPausesPerMin.toFixed(1)} pauses/min
                          </span>
                        )}
                        {s.fillersPerMin !== null && (
                          <span className="font-num rounded-[var(--radius-sm)] bg-surface-2 px-2.5 py-1 text-text-muted">
                            {s.fillersPerMin.toFixed(1)} fillers/min
                          </span>
                        )}
                        {s.rtWpmGain !== null && s.rtWpmGain !== 0 && (
                          <DeltaBadge value={s.rtWpmGain} better="up" />
                        )}
                        {s.rtContentRetention !== null && (
                          <span className="font-num rounded-[var(--radius-sm)] bg-surface-2 px-2.5 py-1 text-text-muted">
                            {Math.round(s.rtContentRetention)}% retained
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => openRetestDialog(s)}
                        iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
                      >
                        Retest
                      </Button>
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/sessions/${s.id}`}>
                          Results
                          <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setExpandedSessionId(isExpanded ? null : s.id)}
                        aria-expanded={isExpanded}
                        aria-label={isExpanded ? "Hide round audio" : "Listen to round audio"}
                        iconLeft={<Headphones className="h-3.5 w-3.5" />}
                      >
                        Audio ({s.recordings.length})
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* Expandable per-round audio playback */}
                  {isExpanded && (
                    <div className="space-y-3 border-t border-border bg-bg-subtle/60 p-4 sm:p-5">
                      {s.recordings.length === 0 ? (
                        <p className="text-[13px] text-text-muted">
                          No audio recordings available for this session.
                        </p>
                      ) : (
                        s.recordings.map((rec, idx) => (
                          <div key={rec.id} className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                              <span className="font-semibold text-text">
                                Round {idx + 1}
                                {rec.wpm !== null && (
                                  <span className="font-num ml-2 text-primary">
                                    {Math.round(rec.wpm)} WPM
                                  </span>
                                )}
                              </span>
                              <span className="text-text-faint">
                                {rec.longPausesPerMin !== null
                                  ? `${rec.longPausesPerMin.toFixed(1)} pauses/min`
                                  : ""}
                                {rec.fillersPerMin !== null
                                  ? ` · ${rec.fillersPerMin.toFixed(1)} fillers/min`
                                  : ""}
                              </span>
                            </div>
                            {rec.signedAudioUrl ? (
                              <AudioPlayer
                                src={rec.signedAudioUrl}
                                durationHintSec={rec.durationSeconds}
                                label={`Round ${idx + 1} recording`}
                                className="border-border bg-surface shadow-none"
                              />
                            ) : (
                              <p className="text-[12px] text-text-faint">
                                Audio playback URL unavailable.
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Category Topics Manager */}
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-text">
              Prompts in {category.name} ({topics.length})
            </h2>
            <p className="text-[12px] text-text-muted">
              Click any prompt to launch a fresh Repeat Talk session or add your own custom prompts.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setAddingTopic((v) => !v)}
            iconLeft={<Plus className="h-3.5 w-3.5" />}
          >
            {addingTopic ? "Cancel" : "Add custom topic"}
          </Button>
        </div>

        {addingTopic && (
          <form
            onSubmit={(e) => void handleAddTopic(e)}
            className="space-y-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="cat-new-topic">Custom speaking prompt</Label>
              <Input
                id="cat-new-topic"
                value={newTopicPrompt}
                onChange={(e) => setNewTopicPrompt(e.target.value)}
                placeholder="Write a speaking prompt for this category…"
                maxLength={300}
                autoFocus
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] text-text-muted">CEFR:</span>
                {CEFR_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setNewTopicLevel(lvl)}
                    className={cn(
                      "rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold",
                      newTopicLevel === lvl
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface text-text-muted",
                    )}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
              <Button type="submit" size="sm" loading={savingTopic}>
                Save prompt
              </Button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {topics.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-bg-subtle/50 px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-text">{t.prompt}</p>
                <div className="mt-1 flex items-center gap-2">
                  <LevelBadge level={t.cefr_level} className="h-5 px-2 text-[10px]" />
                  {t.user_id && <span className="text-[11px] text-text-faint">Custom</span>}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => openNewSessionDialog(t.prompt)}
                  aria-label={`Practice prompt: ${t.prompt}`}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                {t.user_id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteTopic(t.id)}
                    aria-label="Delete custom prompt"
                    className="rounded p-1.5 text-text-faint hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Start Session / Retest Myself Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>
              {retestBaseline ? `Retest yourself · ${category.name}` : `Start ${category.name} session`}
            </DialogTitle>
            <DialogDescription>
              {retestBaseline
                ? `Your new attempt will be compared side by side against your ${retestBaseline.formattedDate} attempt${retestBaseline.wpm ? ` (${Math.round(retestBaseline.wpm)} WPM)` : ""}.`
                : "Configure your Repeat Talk round pattern, topic, and prep timer."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {retestBaseline && (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Retest topic option">
                <button
                  type="button"
                  aria-pressed={retestTopicChoice === "same"}
                  onClick={() => {
                    setRetestTopicChoice("same");
                    setTopicInput(retestBaseline.topic);
                  }}
                  className={cn(
                    "rounded-[var(--radius-md)] border p-3 text-left transition-colors",
                    retestTopicChoice === "same"
                      ? "border-primary bg-primary-soft/50"
                      : "border-border bg-bg-subtle",
                  )}
                >
                  <p className="text-[13px] font-semibold text-text">Same topic</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-text-muted">
                    {retestBaseline.topic}
                  </p>
                </button>
                <button
                  type="button"
                  aria-pressed={retestTopicChoice === "new"}
                  onClick={() => {
                    setRetestTopicChoice("new");
                    if (topics[0]) setTopicInput(topics[0].prompt);
                  }}
                  className={cn(
                    "rounded-[var(--radius-md)] border p-3 text-left transition-colors",
                    retestTopicChoice === "new"
                      ? "border-primary bg-primary-soft/50"
                      : "border-border bg-bg-subtle",
                  )}
                >
                  <p className="text-[13px] font-semibold text-text">New topic</p>
                  <p className="mt-0.5 text-[11px] text-text-muted">
                    Pick a fresh prompt or write your own
                  </p>
                </button>
              </div>
            )}

            {(!retestBaseline || retestTopicChoice === "new") && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="modal-topic-input">Speaking topic</Label>
                  {topics.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={pickRandomTopicForModal}
                      iconLeft={<Shuffle className="h-3.5 w-3.5" />}
                    >
                      Random
                    </Button>
                  )}
                </div>
                <Input
                  id="modal-topic-input"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  maxLength={300}
                  placeholder="Enter a speaking prompt…"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Round pattern</Label>
              <PatternPicker value={pattern} onChange={setPattern} compact disabled={launching} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Prep timer</Label>
                <div className="flex gap-1.5">
                  {REPEAT_TALK_PREP_CHOICES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPrepSeconds(opt.value)}
                      className={cn(
                        "h-8 flex-1 rounded-[var(--radius-sm)] border text-[12px] font-semibold",
                        prepSeconds === opt.value
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-bg-subtle text-text-muted",
                      )}
                    >
                      {opt.value === 0 ? "0s" : `${opt.value}s`}
                    </button>
                  ))}
                </div>
              </div>

              {activeCamps.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="modal-camp-select">Link camp</Label>
                  <select
                    id="modal-camp-select"
                    value={campId}
                    onChange={(e) => setCampId(e.target.value)}
                    className="h-8 w-full rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 text-[12px] text-text"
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

            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="text-[12px] text-text-muted">AI evaluation</span>
              <AiProviderSelector
                value={providerMode}
                onChange={setProviderMode}
                configured={aiProviders}
                compact
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialogOpen(false)}
              disabled={launching}
            >
              Cancel
            </Button>
            <Button
              type="button"
              loading={launching}
              onClick={() => void handleLaunchSession()}
              iconLeft={<Play className="h-4 w-4 fill-current" />}
            >
              {retestBaseline ? "Start Retest" : "Start Session"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Custom Category Confirmation */}
      <Dialog open={deleteCatOpen} onOpenChange={setDeleteCatOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete custom category &ldquo;{category.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              Custom topics inside this category will be deleted. Your past session recordings and
              metrics remain safely saved in your history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteCatOpen(false)}
              disabled={deletingCat}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deletingCat}
              onClick={() => void handleDeleteCategory()}
            >
              Delete category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
