"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Check, Lock, Palette, Save, Sliders, Store, UserCog } from "lucide-react";
import { toast } from "sonner";
import { SKIN_CATALOG } from "@/features/gamification/shop";
import { LevelBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  detectBrowserTimezone,
  formatLocalFullDate,
  getLocalGreeting,
  getSupportedTimezones,
} from "@/lib/date/tz";
import { cn } from "@/lib/utils";
import {
  CEFR_LEVEL_META,
  CEFR_LEVELS,
  DAILY_GOAL_OPTIONS,
  FREE_THEMES,
  LONG_PAUSE_MAX_MS,
  LONG_PAUSE_MIN_MS,
  type CefrLevel,
  type Profile,
  type ThemeKey,
} from "@/types/domain";
import { updateProfile } from "../actions";
import { formatTimeForInput, updateProfileSchema } from "../schemas";
import { FillerWordsEditor } from "./FillerWordsEditor";

export interface ProfileFormProps {
  profile: Profile;
  ownedThemes?: readonly ThemeKey[];
}

export function ProfileForm({ profile, ownedThemes = FREE_THEMES }: ProfileFormProps) {
  const router = useRouter();
  const { setTheme } = useTheme();

  const ownedSet = React.useMemo(() => new Set<ThemeKey>([...FREE_THEMES, ...ownedThemes]), [ownedThemes]);
  const initialTheme: ThemeKey = ownedSet.has(profile.theme) ? profile.theme : "midnight";

  const [displayName, setDisplayName] = React.useState(profile.display_name);
  const [cefrLevel, setCefrLevel] = React.useState<CefrLevel>(profile.cefr_level);
  const [dailyGoalMinutes, setDailyGoalMinutes] = React.useState<number>(
    profile.daily_goal_minutes,
  );
  const [timezone, setTimezone] = React.useState(profile.timezone);
  const [reminderTime, setReminderTime] = React.useState(formatTimeForInput(profile.reminder_time));
  const [selectedTheme, setSelectedTheme] = React.useState<ThemeKey>(initialTheme);
  const [fillerWords, setFillerWords] = React.useState<string[]>(profile.filler_words);
  const [longPauseMs, setLongPauseMs] = React.useState<number>(profile.long_pause_ms);
  const [streakMinMinutes, setStreakMinMinutes] = React.useState<number>(
    profile.streak_min_minutes,
  );

  const [timezones, setTimezones] = React.useState<string[]>([profile.timezone]);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setTimezones(getSupportedTimezones());
  }, []);

  const previewGreeting = React.useMemo(
    () => getLocalGreeting(timezone, displayName),
    [timezone, displayName],
  );
  const previewDate = React.useMemo(() => formatLocalFullDate(timezone), [timezone]);

  function handleSelectTheme(nextTheme: ThemeKey) {
    if (!ownedSet.has(nextTheme)) return;
    setSelectedTheme(nextTheme);
    setTheme(nextTheme);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = updateProfileSchema.safeParse({
      displayName,
      cefrLevel,
      dailyGoalMinutes,
      timezone,
      reminderTime,
      theme: selectedTheme,
      fillerWords,
      longPauseMs,
      streakMinMinutes,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Please check your profile settings.";
      setError(msg);
      toast.error(msg);
      return;
    }

    setSaving(true);
    const result = await updateProfile({
      displayName: parsed.data.displayName,
      cefrLevel: parsed.data.cefrLevel,
      dailyGoalMinutes: parsed.data.dailyGoalMinutes,
      timezone: parsed.data.timezone,
      reminderTime: parsed.data.reminderTime,
      theme: parsed.data.theme,
      fillerWords: parsed.data.fillerWords,
      longPauseMs: parsed.data.longPauseMs,
      streakMinMinutes: parsed.data.streakMinMinutes,
    });
    setSaving(false);

    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return;
    }

    setFillerWords(parsed.data.fillerWords);
    toast.success("Profile settings saved.");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {error && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-danger/35 bg-danger-soft px-4 py-3 text-[13px] text-danger"
        >
          {error}
        </div>
      )}

      {/* General & Timezone */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
            General &amp; Time
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">Display name</Label>
              <Input
                id="profile-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-cefr">Current English level</Label>
              <div className="flex items-center gap-2.5">
                <Select
                  id="profile-cefr"
                  value={cefrLevel}
                  onChange={(e) => setCefrLevel(e.target.value as CefrLevel)}
                >
                  {CEFR_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl} — {CEFR_LEVEL_META[lvl].label}
                    </option>
                  ))}
                </Select>
                <LevelBadge level={cefrLevel} />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-daily-goal">Daily practice goal (minutes)</Label>
            <div className="flex flex-wrap items-center gap-2">
              {DAILY_GOAL_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDailyGoalMinutes(mins)}
                  className={cn(
                    "h-9 rounded-[var(--radius-sm)] border px-3.5 font-num text-[14px] font-semibold transition-colors cursor-pointer",
                    dailyGoalMinutes === mins
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface-2 text-text-muted hover:text-text",
                  )}
                >
                  {mins}m
                </button>
              ))}
              <Input
                id="profile-daily-goal"
                type="number"
                min={5}
                max={240}
                value={dailyGoalMinutes}
                onChange={(e) => setDailyGoalMinutes(Number(e.target.value) || 5)}
                className="w-24 font-num"
                aria-label="Custom daily goal minutes"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="profile-timezone">Timezone</Label>
                <button
                  type="button"
                  onClick={() => setTimezone(detectBrowserTimezone())}
                  className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
                >
                  Detect my timezone
                </button>
              </div>
              <Select
                id="profile-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              >
                {!timezones.includes(timezone) && <option value={timezone}>{timezone}</option>}
                {timezones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="profile-reminder">Daily reminder time</Label>
                <Link
                  href="/notifications?tab=preferences"
                  className="text-[12px] font-medium text-primary hover:underline"
                >
                  Push &amp; quiet hours →
                </Link>
              </div>
              <Input
                id="profile-reminder"
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-bg-subtle px-4 py-3 text-[13px]">
            <span className="text-text-faint">Local preview: </span>
            <span className="font-semibold text-text">{previewGreeting}</span>
            <span className="text-text-muted"> · {previewDate}</span>
          </div>
        </CardContent>
      </Card>

      {/* Theme Skin */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
            Appearance &amp; Theme Skins
          </CardTitle>
          <Link
            href="/shop?tab=themes"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline"
          >
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
            Theme Shop
          </Link>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Theme">
            {SKIN_CATALOG.map((skin) => {
              const owned = ownedSet.has(skin.key);
              const selected = selectedTheme === skin.key;
              return (
                <button
                  key={skin.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={!owned}
                  onClick={() => handleSelectTheme(skin.key)}
                  className={cn(
                    "flex flex-col gap-3 rounded-[var(--radius-md)] border p-4 text-left transition-colors",
                    owned ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                    selected
                      ? "border-primary bg-primary-soft"
                      : "border-border bg-surface-2 hover:border-text-faint",
                  )}
                >
                  {/* Token-driven live mini preview */}
                  <div
                    data-theme={skin.key}
                    className="flex h-16 w-full items-center gap-2.5 rounded-[var(--radius-sm)] border border-border bg-bg p-3"
                  >
                    <div className="grid h-9 w-9 place-items-center rounded-[var(--radius-sm)] border border-border bg-surface">
                      <span className="h-3 w-3 rounded-full bg-primary" />
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <div className="h-2.5 w-24 rounded-full bg-text/80" />
                      <div className="flex gap-1.5">
                        <span className="h-2 w-12 rounded-full bg-accent" />
                        <span className="h-2 w-8 rounded-full bg-primary" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-text">{skin.name}</p>
                      <p className="truncate text-[12px] text-text-muted">{skin.subtitle}</p>
                    </div>
                    {selected ? (
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-primary-fg">
                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                      </span>
                    ) : !owned ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 font-num text-[11px] font-semibold text-text-muted">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        {skin.defaultPrice}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] text-text-faint">
            Unlock Forest, Ocean, Sakura, Neon Night, and Desert Sun with earned points in the{" "}
            <Link href="/shop?tab=themes" className="font-semibold text-primary hover:underline">
              Shop
            </Link>
            .
          </p>
        </CardContent>
      </Card>

      {/* Evaluation & Streak Preferences */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
            Evaluation &amp; Streak Settings
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="profile-long-pause">Long-pause threshold</Label>
              <span className="font-num text-[15px] font-bold text-primary">
                {longPauseMs.toLocaleString()} ms ({(longPauseMs / 1000).toFixed(1)} s)
              </span>
            </div>
            <Slider
              id="profile-long-pause"
              min={LONG_PAUSE_MIN_MS}
              max={LONG_PAUSE_MAX_MS}
              step={100}
              value={longPauseMs}
              onChange={(e) => setLongPauseMs(Number(e.target.value))}
            />
            <div className="flex justify-between text-[11px] text-text-faint">
              <span>{LONG_PAUSE_MIN_MS} ms (strict)</span>
              <span>1000 ms (default)</span>
              <span>{LONG_PAUSE_MAX_MS} ms (relaxed)</span>
            </div>
            <p className="text-[12px] text-text-muted">
              Internal silences at or above this duration are counted as long pauses.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-streak-min">Minimum daily minutes to count a streak</Label>
            <div className="flex items-center gap-3">
              <Input
                id="profile-streak-min"
                type="number"
                min={1}
                max={60}
                value={streakMinMinutes}
                onChange={(e) => setStreakMinMinutes(Number(e.target.value) || 1)}
                className="w-24 font-num"
              />
              <span className="text-[13px] text-text-muted">minutes / day (default 5 min)</span>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Tracked filler words</Label>
            <FillerWordsEditor value={fillerWords} onChange={setFillerWords} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={saving}
          iconLeft={<Save className="h-4 w-4" strokeWidth={1.75} />}
        >
          Save changes
        </Button>
      </div>
    </form>
  );
}
