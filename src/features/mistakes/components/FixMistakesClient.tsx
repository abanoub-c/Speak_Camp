"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Flame,
  Mic,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import {
  addMistakeTargetAction,
  syncPastSessionsMistakesAction,
} from "@/features/mistakes/actions";
import {
  MISTAKE_TYPE_LIST,
  MISTAKE_TYPE_META,
  STARTER_MISTAKE_PRESETS,
  type StarterMistakePreset,
} from "@/features/mistakes/constants";
import { getMasteryProgress } from "@/features/mistakes/lib/mastery";
import {
  rankAndFilterMistakes,
  type MistakeStatusFilter,
  type MistakeTypeFilter,
} from "@/features/mistakes/lib/ranking";
import { cn } from "@/lib/utils";
import type { MistakeListItem, MistakeStatus, MistakeType } from "@/types/domain";

export interface FixMistakesClientProps {
  initialMistakes: MistakeListItem[];
  analyzedRecordingCount: number;
  migrationMissing: boolean;
}

const STATUS_BADGE_MAP: Record<
  MistakeStatus,
  { label: string; variant: "default" | "ember" | "green" | "warning" }
> = {
  open: { label: "Open", variant: "warning" },
  practicing: { label: "Practicing", variant: "ember" },
  mastered: { label: "Mastered", variant: "green" },
};

function formatLastSeen(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "Recently";
  try {
    return formatDistanceToNow(new Date(parsed), { addSuffix: true });
  } catch {
    return "Recently";
  }
}

export function FixMistakesClient({
  initialMistakes,
  analyzedRecordingCount,
  migrationMissing,
}: FixMistakesClientProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = React.useState<MistakeStatusFilter>("active");
  const [typeFilter, setTypeFilter] = React.useState<MistakeTypeFilter>("all");
  const [search, setSearch] = React.useState("");
  const [syncing, setSyncing] = React.useState(false);

  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [addingPresetKey, setAddingPresetKey] = React.useState<string | null>(null);
  const [customType, setCustomType] = React.useState<MistakeType>("grammar");
  const [customTitle, setCustomTitle] = React.useState("");
  const [customOriginal, setCustomOriginal] = React.useState("");
  const [customCorrection, setCustomCorrection] = React.useState("");
  const [creatingCustom, setCreatingCustom] = React.useState(false);

  const stats = React.useMemo(() => {
    let open = 0;
    let practicing = 0;
    let mastered = 0;
    let totalOccurrences = 0;

    for (const m of initialMistakes) {
      if (m.status === "open") open += 1;
      else if (m.status === "practicing") practicing += 1;
      else if (m.status === "mastered") mastered += 1;
      totalOccurrences += m.occurrences;
    }

    return {
      active: open + practicing,
      open,
      practicing,
      mastered,
      totalOccurrences,
    };
  }, [initialMistakes]);

  const countsByType = React.useMemo(() => {
    const map: Record<MistakeType, number> = {
      grammar: 0,
      pronunciation: 0,
      filler: 0,
      pause: 0,
      structure: 0,
      vocabulary: 0,
    };
    const pool = initialMistakes.filter((m) => {
      if (statusFilter === "active") return m.status !== "mastered";
      if (statusFilter === "all") return true;
      return m.status === statusFilter;
    });
    for (const m of pool) {
      map[m.type] = (map[m.type] ?? 0) + 1;
    }
    return map;
  }, [initialMistakes, statusFilter]);

  const ranked = React.useMemo(
    () =>
      rankAndFilterMistakes(initialMistakes, {
        statusFilter,
        typeFilter,
        search,
      }),
    [initialMistakes, search, statusFilter, typeFilter],
  );

  async function handleSyncHistory() {
    setSyncing(true);
    const res = await syncPastSessionsMistakesAction();
    setSyncing(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not sync past sessions.");
      return;
    }

    if (res.data.recordingsScanned === 0) {
      toast.info("No analyzed recordings found yet. Record a session to spot recurring habits!");
    } else if (res.data.mistakesFound === 0) {
      toast.success(
        `Scanned ${res.data.recordingsScanned} recording${res.data.recordingsScanned === 1 ? "" : "s"} — clean speaking, no recurring issues flagged!`,
      );
    } else {
      toast.success(
        `Synced ${res.data.mistakesFound} mistake pattern${res.data.mistakesFound === 1 ? "" : "s"} from ${res.data.recordingsScanned} recording${res.data.recordingsScanned === 1 ? "" : "s"}.`,
      );
    }
    router.refresh();
  }

  async function handleQuickAddPreset(preset: StarterMistakePreset, navigateAfter = false) {
    setAddingPresetKey(preset.key);
    const res = await addMistakeTargetAction({
      type: preset.type,
      key: preset.key,
      title: preset.title,
      explanation: preset.explanation,
      original: preset.sampleOriginal,
      correction: preset.sampleCorrection,
      context: "",
    });
    setAddingPresetKey(null);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not add target.");
      return;
    }

    toast.success(`"${preset.title}" is ready to drill!`);
    setAddDialogOpen(false);
    if (navigateAfter) {
      router.push(`/fix-mistakes/${res.data.mistakeId}`);
    } else {
      router.refresh();
    }
  }

  async function handleCreateCustom(e: React.FormEvent) {
    e.preventDefault();
    if (customTitle.trim().length < 2) {
      toast.error("Give this target a short title (at least 2 characters).");
      return;
    }

    setCreatingCustom(true);
    const res = await addMistakeTargetAction({
      type: customType,
      title: customTitle.trim(),
      explanation: "",
      original: customOriginal.trim(),
      correction: customCorrection.trim(),
      context: "",
    });
    setCreatingCustom(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not add custom target.");
      return;
    }

    toast.success(`Added "${customTitle.trim()}" to Fix Your Mistakes.`);
    setCustomTitle("");
    setCustomOriginal("");
    setCustomCorrection("");
    setAddDialogOpen(false);
    router.push(`/fix-mistakes/${res.data.mistakeId}`);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)]"
              style={{
                backgroundColor: "color-mix(in srgb, var(--m-grammar) 16%, transparent)",
                color: "var(--m-grammar)",
              }}
              aria-hidden="true"
            >
              <Wrench className="h-5 w-5" />
            </span>
            <h1 className="font-display text-[26px] font-bold leading-tight text-text sm:text-[30px]">
              Fix Your Mistakes
            </h1>
          </div>
          <p className="text-[14px] text-text-muted">
            Recurring patterns ranked by frequency × recency. Drill one habit at a time and master it
            for <span className="font-semibold text-primary">+30 pts</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {analyzedRecordingCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              loading={syncing}
              onClick={() => void handleSyncHistory()}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Sync past sessions
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => setAddDialogOpen(true)}
            iconLeft={<Plus className="h-4 w-4" />}
          >
            Add target
          </Button>
        </div>
      </div>

      {/* Migration banner if SQL hasn't been applied yet */}
      {migrationMissing && (
        <Card className="border-warning/40 bg-warning-soft/30 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div className="space-y-1 text-[13px]">
              <p className="font-semibold text-text">Phase 9 database migration needed</p>
              <p className="text-text-muted">
                Run <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px]">supabase/migrations/0008_fix_mistakes.sql</code>{" "}
                in your Supabase SQL Editor to enable Fix Your Mistakes persistence and spoken drills.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Summary KPI strip */}
      <section aria-label="Mistake mastery overview" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Card className="p-4 sm:p-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            Needs work
          </p>
          <p className="font-num mt-1.5 text-[32px] font-bold leading-none text-text">
            {stats.active}
          </p>
          <p className="mt-1.5 text-[12px] text-text-faint">
            {stats.open} open · {stats.practicing} practicing
          </p>
        </Card>

        <Card className="p-4 sm:p-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            In practice
          </p>
          <p className="font-num mt-1.5 text-[32px] font-bold leading-none text-primary">
            {stats.practicing}
          </p>
          <p className="mt-1.5 text-[12px] text-text-faint">Actively drilling now</p>
        </Card>

        <Card className="p-4 sm:p-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            Mastered
          </p>
          <p className="font-num mt-1.5 text-[32px] font-bold leading-none text-accent">
            {stats.mastered}
          </p>
          <p className="mt-1.5 text-[12px] text-text-faint">+30 pts per mastery</p>
        </Card>

        <Card className="p-4 sm:p-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
            Total sightings
          </p>
          <p className="font-num mt-1.5 text-[32px] font-bold leading-none text-text">
            {stats.totalOccurrences}
          </p>
          <p className="mt-1.5 text-[12px] text-text-faint">Grouped across sessions</p>
        </Card>
      </section>

      {/* Filters bar */}
      {initialMistakes.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as MistakeStatusFilter)}
            >
              <TabsList>
                <TabsTrigger value="active">Needs work ({stats.active})</TabsTrigger>
                <TabsTrigger value="practicing">Practicing ({stats.practicing})</TabsTrigger>
                <TabsTrigger value="mastered">Mastered ({stats.mastered})</TabsTrigger>
                <TabsTrigger value="all">All ({initialMistakes.length})</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="relative w-full sm:max-w-[260px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search mistakes…"
                aria-label="Search mistakes"
                className="pl-9"
              />
            </div>
          </div>

          {/* Type filter pills */}
          <div
            role="group"
            aria-label="Filter by mistake type"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setTypeFilter("all")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                typeFilter === "all"
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              All types
            </button>

            {MISTAKE_TYPE_LIST.map((typeKey) => {
              const meta = MISTAKE_TYPE_META[typeKey];
              const count = countsByType[typeKey] ?? 0;
              const active = typeFilter === typeKey;

              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setTypeFilter(typeKey)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                    active
                      ? "border-primary bg-primary-soft text-text"
                      : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: meta.token }}
                    aria-hidden="true"
                  />
                  <span>{meta.shortLabel}</span>
                  <span className="font-num text-[11px] opacity-75">({count})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Ranked mistakes list OR empty state */}
      {initialMistakes.length === 0 ? (
        <Card className="space-y-6 p-6 sm:p-8">
          <div className="mx-auto max-w-xl space-y-3 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Sparkles className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="font-display text-[22px] font-bold text-text">
              Your mistake radar is ready
            </h2>
            <p className="text-[14px] text-text-muted">
              Every speaking recording automatically groups grammar, pronunciation, filler, and
              pause patterns here.{" "}
              {analyzedRecordingCount > 0
                ? `You already have ${analyzedRecordingCount} analyzed recording${analyzedRecordingCount === 1 ? "" : "s"} — sync them now or pick a common habit below.`
                : "Record a speaking session or pick a common speaking habit below to start your first drill."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {analyzedRecordingCount > 0 && (
                <Button
                  type="button"
                  size="lg"
                  loading={syncing}
                  onClick={() => void handleSyncHistory()}
                  iconLeft={<RefreshCw className="h-4 w-4" />}
                >
                  Sync from {analyzedRecordingCount} past recording
                  {analyzedRecordingCount === 1 ? "" : "s"}
                </Button>
              )}
              <Button asChild variant={analyzedRecordingCount > 0 ? "secondary" : "primary"} size="lg">
                <Link href="/practice/free-talk" className="inline-flex items-center gap-2">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  Record 1-min Free Talk
                </Link>
              </Button>
            </div>
          </div>

          <div className="border-t border-border pt-6">
            <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              Or start with a popular speaking drill
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {STARTER_MISTAKE_PRESETS.slice(0, 3).map((preset) => {
                const meta = MISTAKE_TYPE_META[preset.type];
                return (
                  <div
                    key={preset.key}
                    className="flex flex-col justify-between rounded-[var(--radius-md)] border border-border bg-bg-subtle p-4"
                  >
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.token }}
                          aria-hidden="true"
                        />
                        {meta.label}
                      </span>
                      <p className="text-[15px] font-semibold text-text">{preset.title}</p>
                      <p className="line-clamp-2 text-[12px] text-text-muted">
                        {preset.explanation}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={addingPresetKey === preset.key}
                      onClick={() => void handleQuickAddPreset(preset, true)}
                      className="mt-4 w-full"
                    >
                      Add &amp; start drill
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      ) : ranked.length === 0 ? (
        <Card className="space-y-3 p-8 text-center">
          <p className="text-[16px] font-semibold text-text">No mistakes match these filters</p>
          <p className="text-[13px] text-text-muted">
            Try switching to &ldquo;All&rdquo; or clearing your search and type filter.
          </p>
          <div className="pt-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setStatusFilter("all");
                setTypeFilter("all");
                setSearch("");
              }}
            >
              Reset filters
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {ranked.map(({ item, priorityTier }, index) => {
            const typeMeta = MISTAKE_TYPE_META[item.type];
            const statusMeta = STATUS_BADGE_MAP[item.status];
            const mastery = getMasteryProgress(item);

            return (
              <Card
                key={item.id}
                className={cn(
                  "p-5 transition-colors hover:border-primary/50",
                  item.status === "mastered" && "border-accent/30",
                )}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    {/* Badges row */}
                    <div className="flex flex-wrap items-center gap-2">
                      {item.status !== "mastered" && (
                        <span className="font-num text-[12px] font-bold text-text-faint">
                          #{index + 1}
                        </span>
                      )}
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${typeMeta.token} 15%, transparent)`,
                          color: typeMeta.token,
                        }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: typeMeta.token }}
                          aria-hidden="true"
                        />
                        {typeMeta.label}
                      </span>

                      <Badge variant={statusMeta.variant}>
                        {item.status === "mastered" && (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        )}
                        {statusMeta.label}
                      </Badge>

                      {item.status !== "mastered" && priorityTier === "high" && (
                        <Badge variant="danger">
                          <Flame className="h-3 w-3" aria-hidden="true" />
                          High priority
                        </Badge>
                      )}

                      <span className="font-num text-[12px] font-medium text-text-muted">
                        Seen {item.occurrences}× · {formatLastSeen(item.last_seen_at)}
                      </span>
                    </div>

                    {/* Title & latest real error */}
                    <div>
                      <h2 className="text-[17px] font-bold text-text">{item.title}</h2>
                      {item.latestOccurrence &&
                      (item.latestOccurrence.original || item.latestOccurrence.correction) ? (
                        <p className="mt-1 text-[13px] text-text-muted">
                          {item.latestOccurrence.original && (
                            <span className="text-danger line-through">
                              {item.latestOccurrence.original}
                            </span>
                          )}
                          {item.latestOccurrence.original && item.latestOccurrence.correction && (
                            <span className="mx-1.5 text-text-faint" aria-hidden="true">
                              →
                            </span>
                          )}
                          {item.latestOccurrence.correction && (
                            <span className="font-medium text-accent">
                              {item.latestOccurrence.correction}
                            </span>
                          )}
                        </p>
                      ) : item.explanation ? (
                        <p className="mt-1 line-clamp-1 text-[13px] text-text-muted">
                          {item.explanation}
                        </p>
                      ) : null}
                    </div>

                    {/* Mastery progress strip */}
                    {(item.status === "practicing" || item.status === "mastered") && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-[12px]">
                        <div className="flex items-center gap-2">
                          <div
                            className="h-1.5 w-24 overflow-hidden rounded-full bg-ring-track"
                            aria-hidden="true"
                          >
                            <div
                              className="h-full rounded-full bg-accent transition-all"
                              style={{ width: `${mastery.overallPercent}%` }}
                            />
                          </div>
                          <span className="font-num font-semibold text-text">
                            {mastery.overallPercent}%
                          </span>
                        </div>

                        <span
                          className={cn(
                            "font-num",
                            mastery.drillComplete ? "font-semibold text-accent" : "text-text-muted",
                          )}
                        >
                          Drills: {Math.min(mastery.drillPasses, mastery.drillTarget)}/
                          {mastery.drillTarget}
                          {mastery.drillComplete ? " ✓" : ""}
                        </span>

                        <span
                          className={cn(
                            "font-num",
                            mastery.cleanComplete ? "font-semibold text-accent" : "text-text-muted",
                          )}
                        >
                          Clean sessions: {Math.min(mastery.cleanSessions, mastery.cleanTarget)}/
                          {mastery.cleanTarget}
                          {mastery.cleanComplete ? " ✓" : ""}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* CTA */}
                  <div className="flex shrink-0 items-center gap-2">
                    {item.status === "mastered" ? (
                      <Button asChild variant="secondary" size="md">
                        <Link
                          href={`/fix-mistakes/${item.id}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Award className="h-4 w-4 text-accent" aria-hidden="true" />
                          Review drill
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild variant="primary" size="md">
                        <Link
                          href={`/fix-mistakes/${item.id}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          {item.status === "practicing" ? "Continue drill" : "Start drill"}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Target Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add a speaking mistake to drill</DialogTitle>
            <DialogDescription>
              Choose a common speaking pattern below or create your own custom target.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                Quick presets
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {STARTER_MISTAKE_PRESETS.map((preset) => {
                  const meta = MISTAKE_TYPE_META[preset.type];
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      disabled={addingPresetKey !== null}
                      onClick={() => void handleQuickAddPreset(preset, true)}
                      className="flex flex-col items-start rounded-[var(--radius-md)] border border-border bg-bg-subtle p-3 text-left transition-colors hover:border-primary hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-text-muted">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.token }}
                          aria-hidden="true"
                        />
                        {meta.shortLabel}
                      </span>
                      <span className="mt-1 text-[13px] font-semibold text-text">
                        {preset.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={(e) => void handleCreateCustom(e)} className="space-y-3 border-t border-border pt-4">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                Or create a custom target
              </p>

              <div className="flex flex-wrap gap-1.5">
                {MISTAKE_TYPE_LIST.map((t) => {
                  const meta = MISTAKE_TYPE_META[t];
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setCustomType(t)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[12px] font-semibold transition-colors",
                        customType === t
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-text-muted hover:text-text",
                      )}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="custom-mistake-title" className="text-[13px] font-medium text-text">
                  What do you want to fix?
                </label>
                <Input
                  id="custom-mistake-title"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Using 'in' vs 'on' for dates, or pronouncing 'comfortable'"
                  maxLength={140}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="custom-mistake-orig" className="text-[12px] font-medium text-text-muted">
                    Example of what you said (optional)
                  </label>
                  <Textarea
                    id="custom-mistake-orig"
                    value={customOriginal}
                    onChange={(e) => setCustomOriginal(e.target.value)}
                    placeholder="e.g. I will meet you in Monday."
                    rows={2}
                    maxLength={500}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="custom-mistake-corr" className="text-[12px] font-medium text-text-muted">
                    Target correction (optional)
                  </label>
                  <Textarea
                    id="custom-mistake-corr"
                    value={customCorrection}
                    onChange={(e) => setCustomCorrection(e.target.value)}
                    placeholder="e.g. I will meet you on Monday."
                    rows={2}
                    maxLength={500}
                  />
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setAddDialogOpen(false)}
                  disabled={creatingCustom}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={creatingCustom}>
                  Add &amp; start drill
                </Button>
              </DialogFooter>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
