"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  FolderPlus,
  History,
  Play,
  Plus,
  Repeat,
  Search,
  Shuffle,
  Sparkles,
  Tent,
  Trash2,
} from "lucide-react";
import { Badge, DeltaBadge, LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import {
  CAMP_COLOR_MAP,
  REPEAT_TALK_PREP_CHOICES,
} from "@/features/camps/constants";
import { AiProviderSelector } from "@/features/evaluation/components/AiProviderSelector";
import { cn } from "@/lib/utils";
import {
  CEFR_LEVELS,
  type AiProviderMode,
  type CategoryRecord,
  type CefrLevel,
  type RepeatTalkPrepSeconds,
  type TopicRecord,
} from "@/types/domain";
import {
  createCustomTopicAction,
  createRepeatTalkSessionAction,
  deleteCustomTopicAction,
} from "../actions";
import { formatPatternSlash } from "../lib/patterns";
import type {
  RepeatTalkCategorySummary,
  RepeatTalkHomeData,
} from "../queries";
import { CreateCategoryDialog } from "./CreateCategoryDialog";
import { PatternPicker } from "./PatternPicker";

export interface RepeatTalkHomeClientProps {
  initialData: RepeatTalkHomeData;
}

function matchesCampCategory(
  category: RepeatTalkCategorySummary,
  campCategoryIds: readonly string[],
): boolean {
  const lowerName = category.name.toLowerCase();
  return campCategoryIds.some(
    (idOrName) => idOrName === category.id || idOrName.toLowerCase() === lowerName,
  );
}

export function RepeatTalkHomeClient({ initialData }: RepeatTalkHomeClientProps) {
  const router = useRouter();
  const { activeCamps, linkedCamp, aiProviders, userCefrLevel } = initialData;

  const [categories, setCategories] = React.useState<RepeatTalkCategorySummary[]>(
    initialData.categories,
  );
  const [searchQuery, setSearchQuery] = React.useState("");
  const [filterTab, setFilterTab] = React.useState<"all" | "builtin" | "custom">("all");
  const [createCategoryOpen, setCreateCategoryOpen] = React.useState(false);

  // Camp-aware initial defaults
  const campSettings = linkedCamp?.repeatTalkSettings ?? null;
  const [campId, setCampId] = React.useState<string>(linkedCamp?.id ?? "");
  const [pattern, setPattern] = React.useState<number[]>(
    campSettings?.pattern && campSettings.pattern.length >= 2 ? campSettings.pattern : [4, 3, 2],
  );
  const [prepSeconds, setPrepSeconds] = React.useState<RepeatTalkPrepSeconds>(
    campSettings?.prepSeconds ?? 30,
  );
  const [providerMode, setProviderMode] = React.useState<AiProviderMode>(aiProviders.defaultMode);

  // Pick initial active category: prefer first category matching linked camp, else Travel or first category.
  const initialSelectedCategoryId = React.useMemo(() => {
    if (campSettings && campSettings.categoryIds.length > 0) {
      const campMatch = initialData.categories.find((c) =>
        matchesCampCategory(c, campSettings.categoryIds),
      );
      if (campMatch) return campMatch.id;
    }
    const travel = initialData.categories.find((c) => c.name === "Travel");
    return travel?.id ?? initialData.categories[0]?.id ?? "";
  }, [campSettings, initialData.categories]);

  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>(
    initialSelectedCategoryId,
  );

  const selectedCategory = React.useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? categories[0] ?? null,
    [categories, selectedCategoryId],
  );

  const [topicText, setTopicText] = React.useState<string>(
    selectedCategory?.topics[0]?.prompt ?? "",
  );
  const [launching, setLaunching] = React.useState(false);

  // Inline custom topic form state
  const [addingTopic, setAddingTopic] = React.useState(false);
  const [newTopicPrompt, setNewTopicPrompt] = React.useState("");
  const [newTopicLevel, setNewTopicLevel] = React.useState<CefrLevel>(userCefrLevel);
  const [savingTopic, setSavingTopic] = React.useState(false);

  // When switching category tab, auto-populate first topic prompt of that category.
  function handleSelectCategory(cat: RepeatTalkCategorySummary) {
    setSelectedCategoryId(cat.id);
    setAddingTopic(false);
    setTopicText(cat.topics[0]?.prompt ?? "");
  }

  // When user picks a camp from the dropdown, prefill that camp's Repeat Talk settings.
  function handleCampChange(nextCampId: string) {
    setCampId(nextCampId);
    const chosen = activeCamps.find((c) => c.id === nextCampId);
    if (chosen?.repeatTalkSettings) {
      setPattern([...chosen.repeatTalkSettings.pattern]);
      setPrepSeconds(chosen.repeatTalkSettings.prepSeconds);
      const matchingCat = categories.find((cat) =>
        matchesCampCategory(cat, chosen.repeatTalkSettings!.categoryIds),
      );
      if (matchingCat) {
        handleSelectCategory(matchingCat);
      }
    }
  }

  function handleRandomTopic() {
    if (!selectedCategory || selectedCategory.topics.length === 0) return;
    const pool = selectedCategory.topics.filter((t) => t.prompt !== topicText);
    const pick =
      pool.length > 0
        ? pool[Math.floor(Math.random() * pool.length)]
        : selectedCategory.topics[0];
    if (pick) setTopicText(pick.prompt);
  }

  async function handleStartSession(overrideTopic?: string) {
    const finalTopic = (overrideTopic ?? topicText).trim();
    if (!finalTopic) {
      toast.error("Choose a topic or write your own prompt to start.");
      return;
    }

    setLaunching(true);
    const res = await createRepeatTalkSessionAction({
      categoryId: selectedCategory?.id ?? null,
      topic: finalTopic,
      pattern,
      prepSeconds,
      campId: campId || null,
      retestOfSessionId: null,
    });

    if (!res.success || !res.data) {
      setLaunching(false);
      toast.error(res.error ?? "Could not launch session.");
      return;
    }

    const params = new URLSearchParams({
      prep: String(res.data.prepSeconds),
      provider: providerMode,
    });
    router.push(`/repeat-talk/session/${res.data.sessionId}?${params.toString()}`);
  }

  function handleCategoryCreated(created: CategoryRecord) {
    const summary: RepeatTalkCategorySummary = {
      ...created,
      topics: [],
      sessionCount: 0,
      latestWpm: null,
      latestGain: null,
      lastPracticedDate: null,
    };
    setCategories((prev) => [...prev, summary]);
    setSelectedCategoryId(created.id);
    setTopicText("");
    setAddingTopic(true);
  }

  async function handleAddTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCategory) return;
    if (newTopicPrompt.trim().length < 3) {
      toast.error("Topic prompt must be at least 3 characters.");
      return;
    }

    setSavingTopic(true);
    const res = await createCustomTopicAction({
      categoryId: selectedCategory.id,
      prompt: newTopicPrompt.trim(),
      cefrLevel: newTopicLevel,
    });
    setSavingTopic(false);

    if (!res.success || !res.data) {
      toast.error(res.error ?? "Could not add custom topic.");
      return;
    }

    const added: TopicRecord = res.data;
    setCategories((prev) =>
      prev.map((c) =>
        c.id === selectedCategory.id ? { ...c, topics: [...c.topics, added] } : c,
      ),
    );
    setTopicText(added.prompt);
    setNewTopicPrompt("");
    setAddingTopic(false);
    toast.success("Custom topic saved!");
  }

  async function handleDeleteTopic(topicId: string) {
    if (!selectedCategory) return;
    const res = await deleteCustomTopicAction(topicId, selectedCategory.id);
    if (!res.success) {
      toast.error(res.error ?? "Could not delete topic.");
      return;
    }
    setCategories((prev) =>
      prev.map((c) =>
        c.id === selectedCategory.id
          ? { ...c, topics: c.topics.filter((t) => t.id !== topicId) }
          : c,
      ),
    );
    toast.success("Custom topic deleted.");
  }

  const filteredCategories = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories.filter((c) => {
      if (filterTab === "builtin" && c.is_custom) return false;
      if (filterTab === "custom" && !c.is_custom) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.topics.some((t) => t.prompt.toLowerCase().includes(q))
      );
    });
  }, [categories, filterTab, searchQuery]);

  const activeCampObj = activeCamps.find((c) => c.id === campId) ?? null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="info">
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            Nation&apos;s 4/3/2 Fluency Technique
          </Badge>
          <h1 className="font-display mt-2 text-[28px] font-bold leading-tight text-text sm:text-[32px]">
            Repeat Talk
          </h1>
          <p className="mt-1 max-w-2xl text-[14px] text-text-muted">
            Speak about the same topic across shrinking time rounds to build automaticity, reduce
            pauses and fillers, and boost speaking speed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AiProviderSelector
            value={providerMode}
            onChange={setProviderMode}
            configured={aiProviders}
            compact
            disabled={launching}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setCreateCategoryOpen(true)}
            iconLeft={<FolderPlus className="h-4 w-4" />}
          >
            New category
          </Button>
        </div>
      </div>

      {/* Linked Camp Mission Banner (when opened from Today or Camp Detail) */}
      {activeCampObj && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-accent/40 bg-accent-soft/35 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-surface text-[20px]">
              {activeCampObj.emoji}
            </span>
            <div>
              <p className="text-[13px] font-semibold text-text">
                Linked to camp: {activeCampObj.name}
              </p>
              <p className="text-[12px] text-text-muted">
                Completing this Repeat Talk session will automatically mark today&apos;s camp task
                done.
                {activeCampObj.repeatTalkSettings
                  ? ` Camp target: ${formatPatternSlash(activeCampObj.repeatTalkSettings.pattern)}.`
                  : ""}
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="secondary">
            <Link href={`/camps/${activeCampObj.id}`}>
              <Tent className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              View camp
            </Link>
          </Button>
        </Card>
      )}

      {/* Session Configuration Card: Pattern + Prep + Camp link */}
      <Card className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-text">1. Choose round pattern</h2>
          <Badge variant="ember" className="font-num">
            {formatPatternSlash(pattern)}
          </Badge>
        </div>

        <PatternPicker value={pattern} onChange={setPattern} disabled={launching} />

        <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Prep timer before Round 1</Label>
            <div className="flex gap-1.5" role="group" aria-label="Prep timer duration">
              {REPEAT_TALK_PREP_CHOICES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={launching}
                  aria-pressed={prepSeconds === opt.value}
                  onClick={() => setPrepSeconds(opt.value)}
                  className={cn(
                    "h-9 flex-1 rounded-[var(--radius-sm)] border px-2 text-[12px] font-semibold transition-colors",
                    prepSeconds === opt.value
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-bg-subtle text-text-muted hover:text-text",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="rt-camp-select">Link to active camp</Label>
            <select
              id="rt-camp-select"
              value={campId}
              onChange={(e) => handleCampChange(e.target.value)}
              disabled={launching}
              className="h-9 w-full rounded-[var(--radius-sm)] border border-border bg-bg-subtle px-3 text-[13px] font-medium text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              <option value="">Free practice (no camp linked)</option>
              {activeCamps.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {/* Category Tabs + Active Category Topic Panel (2-column on desktop) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Category Tabs List (5/12) */}
        <section aria-label="Repeat Talk categories" className="space-y-3 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-text">
              2. Categories ({filteredCategories.length})
            </h2>
            <div className="inline-flex rounded-[var(--radius-sm)] border border-border bg-bg-subtle p-0.5 text-[11px] font-semibold">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "builtin", label: "Built-in" },
                  { id: "custom", label: "Custom" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  aria-pressed={filterTab === tab.id}
                  className={cn(
                    "rounded-[6px] px-2.5 py-1 transition-colors",
                    filterTab === tab.id
                      ? "bg-surface text-text shadow-xs"
                      : "text-text-faint hover:text-text-muted",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-faint"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search categories or topics…"
              className="pl-9"
              aria-label="Search Repeat Talk categories"
            />
          </div>

          {filteredCategories.length === 0 ? (
            <Card className="space-y-3 p-6 text-center">
              <p className="text-[14px] font-medium text-text-muted">
                {filterTab === "custom"
                  ? "You haven't created any custom categories yet."
                  : "No matching categories found."}
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setCreateCategoryOpen(true)}
                iconLeft={<FolderPlus className="h-4 w-4" />}
              >
                Create custom category
              </Button>
            </Card>
          ) : (
            <div
              role="tablist"
              aria-label="Repeat Talk topic categories"
              className="grid max-h-[540px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-1"
            >
              {filteredCategories.map((cat) => {
                const isSelected = selectedCategory?.id === cat.id;
                const colorCss = CAMP_COLOR_MAP[cat.color]?.cssVar ?? "var(--primary)";
                const isCampCategory = Boolean(
                  activeCampObj?.repeatTalkSettings &&
                    matchesCampCategory(cat, activeCampObj.repeatTalkSettings.categoryIds),
                );

                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectCategory(cat)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] border p-3 text-left transition-all",
                      isSelected
                        ? "border-primary bg-primary-soft/45 shadow-xs"
                        : "border-border bg-surface hover:border-text-faint hover:bg-surface-2/60",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[19px]"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${colorCss} 16%, transparent)`,
                        }}
                        aria-hidden="true"
                      >
                        {cat.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[14px] font-semibold text-text">
                            {cat.name}
                          </span>
                          {cat.is_custom && (
                            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-text-muted">
                              Custom
                            </span>
                          )}
                          {isCampCategory && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-accent"
                              title="Included in linked camp"
                            />
                          )}
                        </div>
                        <p className="text-[12px] text-text-muted">
                          {cat.topics.length} topic{cat.topics.length === 1 ? "" : "s"} ·{" "}
                          {cat.sessionCount} session{cat.sessionCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {cat.latestWpm !== null && (
                        <span className="font-num text-[12px] font-bold text-text">
                          {cat.latestWpm} WPM
                        </span>
                      )}
                      {cat.latestGain !== null && cat.latestGain !== 0 && (
                        <DeltaBadge value={cat.latestGain} better="up" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Selected Category Topic Picker & Quick Launch (7/12) */}
        <section aria-label="Selected category topics" className="space-y-4 lg:col-span-7">
          {selectedCategory ? (
            <Card className="space-y-5 p-5 sm:p-6">
              {/* Category Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] text-[24px]"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${CAMP_COLOR_MAP[selectedCategory.color]?.cssVar ?? "var(--primary)"} 16%, transparent)`,
                    }}
                    aria-hidden="true"
                  >
                    {selectedCategory.icon}
                  </span>
                  <div>
                    <h2 className="font-display text-[20px] font-bold text-text">
                      {selectedCategory.name}
                    </h2>
                    <p className="text-[12px] text-text-muted">
                      {selectedCategory.topics.length} prompts · {selectedCategory.sessionCount}{" "}
                      completed attempt{selectedCategory.sessionCount === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>

                <Button asChild variant="secondary" size="sm">
                  <Link href={`/repeat-talk/${selectedCategory.id}`}>
                    <History className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    History &amp; Retest
                    <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              {/* Chosen / Custom Topic Input + Start CTA */}
              <div className="space-y-3 rounded-[var(--radius-md)] border border-primary/30 bg-bg-subtle/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="selected-topic-input">3. Selected speaking topic</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={selectedCategory.topics.length === 0 || launching}
                    onClick={handleRandomTopic}
                    iconLeft={<Shuffle className="h-3.5 w-3.5" />}
                  >
                    Random prompt
                  </Button>
                </div>

                <Input
                  id="selected-topic-input"
                  value={topicText}
                  onChange={(e) => setTopicText(e.target.value)}
                  placeholder="Pick a prompt below or write your own topic…"
                  maxLength={300}
                  disabled={launching}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[12px] text-text-muted">
                    Pattern:{" "}
                    <strong className="font-num text-text">{formatPatternSlash(pattern)}</strong> ·
                    Prep: <strong className="font-num text-text">{prepSeconds}s</strong>
                  </span>
                  <Button
                    type="button"
                    size="lg"
                    loading={launching}
                    onClick={() => void handleStartSession()}
                    iconLeft={<Play className="h-4 w-4 fill-current" />}
                  >
                    Start Repeat Talk
                  </Button>
                </div>
              </div>

              {/* Topic List + Add Custom Topic */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                    Prompts in {selectedCategory.name}
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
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
                      <Label htmlFor="new-topic-prompt">Your custom topic prompt</Label>
                      <Input
                        id="new-topic-prompt"
                        value={newTopicPrompt}
                        onChange={(e) => setNewTopicPrompt(e.target.value)}
                        placeholder="Write a clear 1-sentence speaking prompt…"
                        maxLength={300}
                        autoFocus
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12px] text-text-muted">Level:</span>
                        {CEFR_LEVELS.map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setNewTopicLevel(lvl)}
                            className={cn(
                              "rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold transition-colors",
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
                        Save topic
                      </Button>
                    </div>
                  </form>
                )}

                {selectedCategory.topics.length === 0 ? (
                  <div className="rounded-[var(--radius-md)] border border-dashed border-border p-6 text-center">
                    <Sparkles className="mx-auto h-6 w-6 text-text-faint" aria-hidden="true" />
                    <p className="mt-2 text-[13px] text-text-muted">
                      No saved prompts in this category yet. Add your first custom topic or type one
                      above to start immediately.
                    </p>
                  </div>
                ) : (
                  <ul className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                    {selectedCategory.topics.map((topic) => {
                      const active = topicText.trim() === topic.prompt.trim();
                      const isUserOwned = topic.user_id !== null;
                      return (
                        <li
                          key={topic.id}
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors",
                            active
                              ? "border-primary bg-primary-soft/40"
                              : "border-border bg-bg-subtle/50 hover:border-text-faint",
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setTopicText(topic.prompt)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="text-[13px] font-medium text-text">{topic.prompt}</p>
                            <div className="mt-1 flex items-center gap-2">
                              <LevelBadge level={topic.cefr_level} className="h-5 px-2 text-[10px]" />
                              {isUserOwned && (
                                <span className="text-[11px] text-text-faint">Custom</span>
                              )}
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={active ? "primary" : "ghost"}
                              disabled={launching}
                              onClick={() => {
                                setTopicText(topic.prompt);
                                void handleStartSession(topic.prompt);
                              }}
                              aria-label={`Start Repeat Talk on: ${topic.prompt}`}
                            >
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            {isUserOwned && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteTopic(topic.id)}
                                aria-label="Delete custom topic"
                                className="rounded p-1.5 text-text-faint hover:bg-danger-soft hover:text-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          ) : (
            <Card className="p-8 text-center">
              <p className="text-[14px] text-text-muted">
                Select or create a category to choose a speaking topic.
              </p>
            </Card>
          )}
        </section>
      </div>

      <CreateCategoryDialog
        open={createCategoryOpen}
        onOpenChange={setCreateCategoryOpen}
        onCreated={handleCategoryCreated}
      />
    </div>
  );
}
