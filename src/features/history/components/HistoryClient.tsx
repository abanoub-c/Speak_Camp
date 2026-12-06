"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Filter,
  Headphones,
  History as HistoryIcon,
  Lightbulb,
  Loader2,
  Mic,
  Play,
  Repeat,
  Search,
  Tent,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ProgressRing } from "@/components/charts/ProgressRing";
import { AudioPlayer } from "@/components/practice/AudioPlayer";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CAMP_COLOR_MAP } from "@/features/camps/constants";
import { deleteSessionAction } from "@/features/evaluation/actions";
import { getSessionSignedAudioAction, type SignedSessionAudioItem } from "@/features/history/actions";
import type {
  HistoryFilters,
  HistoryPageData,
  HistorySessionItem,
} from "@/features/history/queries";
import { formatDateRangeLabel } from "@/lib/date/camp-days";
import { formatRelativeTime } from "@/lib/date/tz";
import type { SessionExerciseType } from "@/types/domain";

export interface HistoryClientProps {
  data: HistoryPageData;
  filters: HistoryFilters;
}

const EXERCISE_META: Record<
  SessionExerciseType,
  { label: string; icon: React.ComponentType<{ className?: string }>; colorVar: string }
> = {
  shadowing: { label: "Shadowing", icon: Headphones, colorVar: "var(--m-shadow)" },
  repeat_talk: { label: "Repeat Talk", icon: Repeat, colorVar: "var(--m-wpm)" },
  free_talk: { label: "Free Talk", icon: Mic, colorVar: "var(--primary)" },
  read_aloud: { label: "Read Aloud", icon: BookOpen, colorVar: "var(--accent)" },
  lesson: { label: "Daily Lesson", icon: Lightbulb, colorVar: "var(--m-grammar)" },
};

const RANGE_OPTIONS: Array<{ value: "all" | "7d" | "30d" | "90d"; label: string }> = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}

function buildFilterUrl(next: HistoryFilters): string {
  const params = new URLSearchParams();
  if (next.campId) params.set("camp", next.campId);
  if (next.exerciseType && next.exerciseType !== "all") params.set("type", next.exerciseType);
  if (next.categoryId) params.set("category", next.categoryId);
  if (next.range && next.range !== "all") params.set("range", next.range);
  if (next.from) params.set("from", next.from);
  if (next.to) params.set("to", next.to);
  if (next.query?.trim()) params.set("q", next.query.trim());
  if (next.page && next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `/history?${qs}` : "/history";
}

export function HistoryClient({ data, filters }: HistoryClientProps) {
  const router = useRouter();
  const [searchValue, setSearchValue] = React.useState(filters.query ?? "");
  const [exporting, setExporting] = React.useState(false);

  // Expanded inline audio/transcript state per session
  const [expandedSessionId, setExpandedSessionId] = React.useState<string | null>(null);
  const [loadingAudioFor, setLoadingAudioFor] = React.useState<string | null>(null);
  const [audioBySession, setAudioBySession] = React.useState<
    Record<string, SignedSessionAudioItem[]>
  >({});

  // Delete session dialog state
  const [deleteTarget, setDeleteTarget] = React.useState<HistorySessionItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    setSearchValue(filters.query ?? "");
  }, [filters.query]);

  const hasActiveFilters = Boolean(
    filters.campId ||
      (filters.exerciseType && filters.exerciseType !== "all") ||
      filters.categoryId ||
      (filters.range && filters.range !== "all") ||
      filters.from ||
      filters.to ||
      filters.query?.trim(),
  );

  function applyFilters(patch: Partial<HistoryFilters>) {
    const merged: HistoryFilters = {
      ...filters,
      ...patch,
      page: patch.page ?? 1,
    };
    router.push(buildFilterUrl(merged));
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    applyFilters({ query: searchValue.trim() || undefined });
  }

  function handleResetFilters() {
    setSearchValue("");
    router.push("/history");
  }

  async function handleToggleExpand(session: HistorySessionItem) {
    if (expandedSessionId === session.id) {
      setExpandedSessionId(null);
      return;
    }

    setExpandedSessionId(session.id);
    if (session.recordingsCount > 0 && !audioBySession[session.id]) {
      setLoadingAudioFor(session.id);
      const res = await getSessionSignedAudioAction(session.id);
      setLoadingAudioFor(null);
      if (res.ok) {
        setAudioBySession((prev) => ({ ...prev, [session.id]: res.recordings }));
      } else {
        toast.error(res.error);
      }
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteSessionAction(deleteTarget.id);
    setDeleting(false);

    if (!res.success) {
      toast.error(res.error ?? "Could not delete session.");
      return;
    }

    toast.success("Session and audio recording deleted.");
    setDeleteTarget(null);
    if (expandedSessionId === deleteTarget.id) {
      setExpandedSessionId(null);
    }
    router.refresh();
  }

  async function handleExportArchive() {
    setExporting(true);
    try {
      const res = await fetch("/api/account/export", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(body.error ?? "Could not export archive.");
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? "speakcamp-export.json";

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Speaking archive downloaded as JSON.");
    } catch {
      toast.error("Network error while exporting archive.");
    } finally {
      setExporting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(data.totalCount / data.pageSize));

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-[30px] font-bold leading-9 text-text">History</h1>
          <p className="text-[14px] text-text-muted">
            Every camp, speaking session, recording, and transcript saved forever.{" "}
            <span className="font-num font-semibold text-text">{data.totalSessionsAllTime}</span>{" "}
            sessions ·{" "}
            <span className="font-num font-semibold text-text">{data.totalMinutesAllTime}</span>{" "}
            total min.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          loading={exporting}
          onClick={() => void handleExportArchive()}
          iconLeft={<Download className="h-4 w-4" />}
        >
          Export JSON
        </Button>
      </div>

      <Tabs defaultValue="sessions" className="space-y-5">
        <TabsList>
          <TabsTrigger value="sessions">
            Sessions ({data.totalCount})
          </TabsTrigger>
          <TabsTrigger value="camps">
            Camps ({data.camps.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Filterable Sessions Archive */}
        <TabsContent value="sessions" className="space-y-5">
          {/* Filter bar */}
          <Card className="p-4 sm:p-5">
            <div className="space-y-3.5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <form onSubmit={handleSearchSubmit} className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                    placeholder="Search topic or session notes…"
                    aria-label="Search sessions by topic or notes"
                    className="pl-9 pr-20"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    className="absolute right-1.5 top-1/2 h-7 -translate-y-1/2 px-2.5 text-[12px]"
                  >
                    Search
                  </Button>
                </form>

                {/* Quick date range pills */}
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range">
                  {RANGE_OPTIONS.map((opt) => {
                    const active =
                      !filters.from && !filters.to && (filters.range ?? "all") === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          applyFilters({
                            range: opt.value,
                            from: undefined,
                            to: undefined,
                          })
                        }
                        className={`rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? "border-primary/50 bg-primary-soft text-primary"
                            : "border-border bg-surface-2 text-text-muted hover:text-text"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {/* Exercise type select */}
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    Exercise
                  </span>
                  <select
                    aria-label="Filter by exercise type"
                    value={filters.exerciseType ?? "all"}
                    onChange={(e) =>
                      applyFilters({
                        exerciseType: e.target.value as SessionExerciseType | "all",
                      })
                    }
                    className="h-9 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 text-[13px] text-text focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    <option value="all">All exercises</option>
                    <option value="shadowing">Shadowing</option>
                    <option value="repeat_talk">Repeat Talk</option>
                    <option value="free_talk">Free Talk</option>
                    <option value="read_aloud">Read Aloud</option>
                  </select>
                </label>

                {/* Camp select */}
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    Camp
                  </span>
                  <select
                    aria-label="Filter by camp"
                    value={filters.campId ?? ""}
                    onChange={(e) => applyFilters({ campId: e.target.value || undefined })}
                    className="h-9 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 text-[13px] text-text focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    <option value="">All camps</option>
                    {data.camps.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Category select */}
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    Category
                  </span>
                  <select
                    aria-label="Filter by Repeat Talk category"
                    value={filters.categoryId ?? ""}
                    onChange={(e) => applyFilters({ categoryId: e.target.value || undefined })}
                    className="h-9 w-full rounded-[var(--radius-sm)] border border-border bg-surface-2 px-3 text-[13px] text-text focus:outline-none focus:ring-2 focus:ring-focus"
                  >
                    <option value="">All categories</option>
                    {data.categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Custom date from */}
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    From date
                  </span>
                  <Input
                    type="date"
                    aria-label="Filter from date"
                    value={filters.from ?? ""}
                    onChange={(e) =>
                      applyFilters({
                        from: e.target.value || undefined,
                        range: "all",
                      })
                    }
                    className="h-9 text-[13px]"
                  />
                </label>

                {/* Custom date to */}
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text-faint">
                    To date
                  </span>
                  <Input
                    type="date"
                    aria-label="Filter to date"
                    value={filters.to ?? ""}
                    onChange={(e) =>
                      applyFilters({
                        to: e.target.value || undefined,
                        range: "all",
                      })
                    }
                    className="h-9 text-[13px]"
                  />
                </label>
              </div>

              {hasActiveFilters && (
                <div className="flex items-center justify-between border-t border-border pt-3 text-[12px] text-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Showing <strong className="font-num text-text">{data.totalCount}</strong>{" "}
                    matching session{data.totalCount === 1 ? "" : "s"}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetFilters}
                    iconLeft={<X className="h-3.5 w-3.5" />}
                  >
                    Clear filters
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Session list or empty state */}
          {data.sessions.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-text-muted">
                <HistoryIcon className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold text-text">
                  {hasActiveFilters ? "No sessions match these filters" : "No speaking history yet"}
                </h2>
                <p className="max-w-[440px] text-[13px] text-text-muted">
                  {hasActiveFilters
                    ? "Try widening your date range or clearing a filter to see more sessions."
                    : "Complete a Shadowing, Repeat Talk, or Free Talk session and it will be archived here forever."}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {hasActiveFilters ? (
                  <Button type="button" variant="secondary" onClick={handleResetFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <>
                    <Button asChild>
                      <Link href="/repeat-talk">Start Repeat Talk</Link>
                    </Button>
                    <Button asChild variant="secondary">
                      <Link href="/shadowing">Open Shadowing</Link>
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {data.sessions.map((session) => {
                const exMeta = EXERCISE_META[session.exerciseType] ?? EXERCISE_META.free_talk;
                const ExIcon = exMeta.icon;
                const isExpanded = expandedSessionId === session.id;
                const signedItems = audioBySession[session.id];
                const isLoadingAudio = loadingAudioFor === session.id;

                return (
                  <Card key={session.id} className="overflow-hidden p-0">
                    <div className="flex flex-col gap-4 p-4 sm:p-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                            style={{
                              backgroundColor: `color-mix(in srgb, ${exMeta.colorVar} 16%, transparent)`,
                              color: exMeta.colorVar,
                            }}
                          >
                            <ExIcon className="h-5 w-5" aria-hidden="true" />
                          </span>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/sessions/${session.id}`}
                                className="truncate text-[16px] font-semibold text-text transition-colors hover:text-primary"
                              >
                                {session.topic}
                              </Link>
                              <Badge>{exMeta.label}</Badge>
                              {session.pattern && session.pattern.length > 0 && (
                                <Badge className="font-num">{session.pattern.join("/")}</Badge>
                              )}
                              {session.status !== "done" && (
                                <Badge
                                  variant={session.status === "failed" ? "danger" : "warning"}
                                >
                                  {session.status}
                                </Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                {session.formattedDate} ({formatRelativeTime(session.startedAt)})
                              </span>
                              <span className="inline-flex items-center gap-1 font-num">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {formatDuration(session.durationSeconds)}
                              </span>
                              {session.campId && session.campName && (
                                <Link
                                  href={`/camps/${session.campId}`}
                                  className="inline-flex items-center gap-1 text-text-muted hover:text-primary"
                                >
                                  <span>{session.campEmoji ?? "⛺"}</span>
                                  <span>{session.campName}</span>
                                </Link>
                              )}
                              {session.categoryName && (
                                <span className="text-text-faint">· {session.categoryName}</span>
                              )}
                              {session.pointsAwarded > 0 && (
                                <span className="font-num font-medium text-accent">
                                  +{session.pointsAwarded} pts
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                          {session.recordingsCount > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => void handleToggleExpand(session)}
                              aria-expanded={isExpanded}
                              iconLeft={
                                isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <Play className="h-3.5 w-3.5" />
                                )
                              }
                            >
                              {isExpanded ? "Hide audio" : `Replay (${session.recordingsCount})`}
                            </Button>
                          )}

                          <Button asChild size="sm" variant="outline">
                            <Link href={`/sessions/${session.id}`}>
                              Report
                              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete session ${session.topic}`}
                            onClick={() => setDeleteTarget(session)}
                            className="text-text-muted hover:text-danger"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      {/* Metric summary chips */}
                      <div className="flex flex-wrap items-center gap-2">
                        {session.wpm !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--m-wpm)" }}
                              aria-hidden="true"
                            />
                            <span className="font-num font-semibold text-text">
                              {session.wpm} WPM
                            </span>
                          </span>
                        )}
                        {session.longPausesPerMin !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--m-pauses)" }}
                              aria-hidden="true"
                            />
                            <span className="font-num font-semibold text-text">
                              {session.longPausesPerMin} pauses/min
                            </span>
                          </span>
                        )}
                        {session.fillersPerMin !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--m-fillers)" }}
                              aria-hidden="true"
                            />
                            <span className="font-num font-semibold text-text">
                              {session.fillersPerMin} fillers/min
                            </span>
                          </span>
                        )}
                        {session.grammarScore !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--m-grammar)" }}
                              aria-hidden="true"
                            />
                            <span className="font-num font-semibold text-text">
                              Grammar {Math.round(session.grammarScore)}
                            </span>
                          </span>
                        )}
                        {session.pronScore !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--m-pron)" }}
                              aria-hidden="true"
                            />
                            <span className="font-num font-semibold text-text">
                              Pron {Math.round(session.pronScore)}
                            </span>
                          </span>
                        )}
                        {session.rtWpmGain !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-accent/30 bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent">
                            <span className="font-num">
                              {session.rtWpmGain >= 0 ? "+" : ""}
                              {session.rtWpmGain}% RT gain
                            </span>
                          </span>
                        )}
                        {session.shadowAccuracy !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span className="font-num font-semibold text-accent">
                              {Math.round(session.shadowAccuracy)}% accuracy
                            </span>
                          </span>
                        )}
                        {session.comfortScore !== null && (
                          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-2.5 py-1 text-[12px]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--m-comfort)" }}
                              aria-hidden="true"
                            />
                            <span className="font-num font-semibold text-text">
                              Comfort {session.comfortScore}/5
                            </span>
                          </span>
                        )}
                      </div>

                      {/* First transcript preview when collapsed */}
                      {!isExpanded && session.recordings[0]?.transcriptSnippet && (
                        <p className="line-clamp-2 text-[13px] italic text-text-muted">
                          &ldquo;{session.recordings[0].transcriptSnippet}&rdquo;
                        </p>
                      )}
                    </div>

                    {/* Expanded inline audio playback & transcripts */}
                    {isExpanded && (
                      <div className="space-y-4 border-t border-border bg-bg-subtle/60 p-4 sm:p-5">
                        {isLoadingAudio ? (
                          <div className="flex items-center gap-2 text-[13px] text-text-muted">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                            Loading secure audio playback…
                          </div>
                        ) : signedItems && signedItems.length > 0 ? (
                          signedItems.map((rec) => (
                            <div key={rec.recordingId} className="space-y-2">
                              {signedItems.length > 1 && (
                                <p className="text-[12px] font-semibold uppercase tracking-wide text-text-faint">
                                  Round {rec.roundIndex + 1} · {formatDuration(rec.durationSeconds)}
                                </p>
                              )}
                              {rec.signedUrl ? (
                                <AudioPlayer
                                  src={rec.signedUrl}
                                  durationHintSec={rec.durationSeconds}
                                />
                              ) : (
                                <p className="text-[12px] text-text-muted">
                                  Audio file unavailable for this recording.
                                </p>
                              )}
                              {rec.transcript && (
                                <p className="rounded-[var(--radius-sm)] border border-border bg-surface p-3 text-[13px] leading-relaxed text-text-muted">
                                  {rec.transcript}
                                </p>
                              )}
                            </div>
                          ))
                        ) : (
                          <p className="text-[13px] text-text-muted">
                            No recordings attached to this session.
                          </p>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <p className="text-[13px] text-text-muted">
                    Page <span className="font-num font-semibold text-text">{data.page}</span> of{" "}
                    <span className="font-num font-semibold text-text">{totalPages}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={data.page <= 1}
                      onClick={() => applyFilters({ page: data.page - 1 })}
                      iconLeft={<ChevronLeft className="h-4 w-4" />}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={!data.hasMore}
                      onClick={() => applyFilters({ page: data.page + 1 })}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: All & Past Camps */}
        <TabsContent value="camps" className="space-y-4">
          {data.camps.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-text-muted">
                <Tent className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold text-text">No camps created yet</h2>
                <p className="max-w-[420px] text-[13px] text-text-muted">
                  Create your first speaking camp to organize daily practice and track before/after
                  growth.
                </p>
              </div>
              <Button asChild>
                <Link href="/camps/new">Create your first camp</Link>
              </Button>
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {data.camps.map((camp) => {
                const colorMeta = CAMP_COLOR_MAP[camp.color];
                return (
                  <Card key={camp.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                    <div className="flex justify-center sm:justify-start">
                      <ProgressRing
                        value={camp.completionPercent}
                        size="md"
                        color={colorMeta.cssVar}
                        sublabel={camp.ringSublabel}
                        ariaLabel={`${camp.name} ${camp.completionPercent}% complete`}
                      />
                    </div>
                    <CardContent className="min-w-0 flex-1 space-y-2.5 p-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[20px]" aria-hidden="true">
                          {camp.emoji}
                        </span>
                        <h3 className="truncate text-[17px] font-semibold text-text">
                          {camp.name}
                        </h3>
                        <StatusBadge status={camp.effectiveStatus} />
                      </div>
                      <p className="text-[13px] text-text-muted">
                        {formatDateRangeLabel(camp.startDate, camp.endDate)} ·{" "}
                        <span className="font-num">{camp.completedDaysCount}</span>/
                        <span className="font-num">{camp.totalPracticeDays}</span> days done
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button asChild size="sm" variant="secondary">
                          <Link href={`/camps/${camp.id}`}>
                            {camp.effectiveStatus === "completed"
                              ? "View completion summary"
                              : "Open camp"}
                            <ChevronDown className="h-3.5 w-3.5 -rotate-90" aria-hidden="true" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => applyFilters({ campId: camp.id })}
                        >
                          Filter sessions
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Delete confirmation dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete practice session?</DialogTitle>
            <DialogDescription>
              This permanently removes &ldquo;{deleteTarget?.topic}&rdquo; along with its audio
              recordings and transcript. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
              iconLeft={<Trash2 className="h-4 w-4" />}
            >
              Delete session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
