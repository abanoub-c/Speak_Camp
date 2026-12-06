"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Dumbbell,
  Loader2,
  Pin,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  dismissPatternAction,
  pinPatternAsNextAction,
  rebuildPatternsAction,
  restorePatternAction,
} from "@/features/lessons/actions";
import { getImpactLabel } from "@/features/lessons/lib/impact";
import type { PatternsLibraryData } from "@/features/lessons/queries";
import { MISTAKE_TYPE_LIST, MISTAKE_TYPE_META } from "@/features/mistakes/constants";
import type { MistakeType } from "@/types/domain";

export interface PatternsLibraryClientProps {
  data: PatternsLibraryData;
}

export function PatternsLibraryClient({ data }: PatternsLibraryClientProps) {
  const router = useRouter();
  const [showSlipsAndArchived, setShowSlipsAndArchived] = React.useState(false);
  const [typeFilter, setTypeFilter] = React.useState<"all" | MistakeType>("all");
  const [search, setSearch] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [rebuilding, setRebuilding] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.patterns
      .filter((p) => {
        if (!showSlipsAndArchived && (!p.qualified || p.isArchived)) return false;
        if (typeFilter !== "all" && p.mistake.type !== typeFilter) return false;
        if (q) {
          const hay = `${p.mistake.title} ${p.mistake.key} ${p.latestOriginal}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.mistake.pinned_next !== b.mistake.pinned_next) {
          return a.mistake.pinned_next ? -1 : 1;
        }
        if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
        if (b.impact !== a.impact) return b.impact - a.impact;
        return b.occurrences - a.occurrences;
      });
  }, [data.patterns, showSlipsAndArchived, typeFilter, search]);

  const qualifiedCount = data.patterns.filter((p) => p.qualified).length;
  const hiddenCount = data.patterns.length - qualifiedCount;

  async function handleRebuild() {
    setRebuilding(true);
    try {
      const res = await rebuildPatternsAction();
      if (res.ok && res.data) {
        toast.success(
          `Rebuilt patterns across ${res.data.recordingsScanned} recordings (${res.data.archivedLegacy} old word cards archived).`,
        );
        router.refresh();
      } else {
        toast.error(res.error ?? "Could not rebuild patterns.");
      }
    } finally {
      setRebuilding(false);
    }
  }

  async function handlePin(id: string, title: string) {
    setBusyId(id);
    try {
      const res = await pinPatternAsNextAction(id);
      if (res.ok) {
        toast.success(`"${title}" will be your next Daily Lesson.`);
        router.refresh();
      } else {
        toast.error(res.error ?? "Could not pin pattern.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismiss(id: string) {
    setBusyId(id);
    try {
      const res = await dismissPatternAction(id);
      if (res.ok) {
        toast.success("Dismissed from active lessons.");
        router.refresh();
      } else {
        toast.error(res.error ?? "Could not dismiss pattern.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(id: string) {
    setBusyId(id);
    try {
      const res = await restorePatternAction(id);
      if (res.ok) {
        toast.success("Pattern restored.");
        router.refresh();
      } else {
        toast.error(res.error ?? "Could not restore pattern.");
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link href="/learn">
              <ArrowLeft className="h-4 w-4" />
              Back to Daily Lesson
            </Link>
          </Button>
          <h1 className="font-display text-3xl font-bold tracking-tight text-text">
            Detected Patterns
          </h1>
          <p className="text-sm text-text-muted">
            Only patterns seen 3+ times across 2+ sessions qualify for lessons. One-time slips and 30-day stale items stay tucked away.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={rebuilding}
          onClick={() => void handleRebuild()}
        >
          {rebuilding ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Rebuild patterns
        </Button>
      </header>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patterns…"
              className="pl-9"
              aria-label="Search patterns"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-text-muted">
            <Switch
              checked={showSlipsAndArchived}
              onCheckedChange={setShowSlipsAndArchived}
              aria-label="Show slips and archived patterns"
            />
            <span>Show slips &amp; archived ({hiddenCount})</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={typeFilter === "all" ? "primary" : "secondary"}
            onClick={() => setTypeFilter("all")}
          >
            All
          </Button>
          {MISTAKE_TYPE_LIST.map((t) => (
            <Button
              key={t}
              type="button"
              size="sm"
              variant={typeFilter === t ? "primary" : "secondary"}
              onClick={() => setTypeFilter(t)}
            >
              {MISTAKE_TYPE_META[t].shortLabel}
            </Button>
          ))}
        </div>
      </div>

      {/* Pattern Cards */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-base font-semibold text-text">No matching patterns</p>
            <p className="mt-1 text-sm text-text-muted">
              {qualifiedCount === 0 && !showSlipsAndArchived
                ? "You have no recurring mistakes yet (great job!). Toggle 'Show slips & archived' to inspect one-time slips."
                : "Try clearing your search or switching category filters."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => (
            <Card key={p.mistake.id} className={p.isArchived ? "opacity-75" : undefined}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-text">
                      {p.mistake.title}
                    </h2>
                    <Badge
                      variant={
                        p.impact === 3 ? "danger" : p.impact === 2 ? "warning" : "default"
                      }
                    >
                      {getImpactLabel(p.impact)}
                    </Badge>
                    <Badge variant="default">
                      {MISTAKE_TYPE_META[p.mistake.type].shortLabel}
                    </Badge>
                    {p.mistake.pinned_next && <Badge variant="info">Pinned next</Badge>}
                    {p.isSlip && !p.isArchived && <Badge variant="default">Slip (&lt;3×)</Badge>}
                    {p.isArchived && <Badge variant="default">Archived</Badge>}
                    {p.mistake.status === "mastered" && <Badge variant="green">Learned</Badge>}
                  </div>

                  <p className="text-xs text-text-muted">
                    Seen {p.occurrences}× across {p.distinctSessions} session
                    {p.distinctSessions === 1 ? "" : "s"} · Last seen{" "}
                    {p.mistake.last_seen_at.slice(0, 10)}
                  </p>

                  {p.latestOriginal && (
                    <p className="truncate text-xs text-text-muted">
                      Latest: “{p.latestOriginal}”
                      {p.latestCorrection ? ` → ${p.latestCorrection}` : ""}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!p.isArchived ? (
                    <>
                      {!p.mistake.pinned_next && p.mistake.status !== "mastered" && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busyId === p.mistake.id}
                          onClick={() => void handlePin(p.mistake.id, p.mistake.title)}
                        >
                          <Pin className="h-3.5 w-3.5" />
                          Make next lesson
                        </Button>
                      )}
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/learn/patterns/${p.mistake.id}`}>
                          <Dumbbell className="h-3.5 w-3.5" />
                          Extra practice
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busyId === p.mistake.id}
                        onClick={() => void handleDismiss(p.mistake.id)}
                        aria-label={`Dismiss ${p.mistake.title}`}
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Not a mistake
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyId === p.mistake.id}
                      onClick={() => void handleRestore(p.mistake.id)}
                    >
                      <ArchiveRestore className="h-3.5 w-3.5" />
                      Restore
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
