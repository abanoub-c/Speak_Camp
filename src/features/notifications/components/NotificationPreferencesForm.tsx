"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Clock, Moon, Save, Sliders } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatTimeForInput } from "@/features/profile/schemas";
import type { NotificationPrefs } from "@/types/domain";
import { updateNotificationPreferences } from "../actions";
import { parseTimeToMinutes } from "../rules";
import { notificationPrefsInputSchema } from "../schemas";

interface CategoryRow {
  key: keyof Pick<
    NotificationPrefs,
    | "daily_reminder"
    | "streak_at_risk"
    | "camp_events"
    | "goal_achieved"
    | "level_up"
    | "personal_best"
    | "weekly_summary"
  >;
  title: string;
  description: string;
}

const CATEGORY_ROWS: CategoryRow[] = [
  {
    key: "daily_reminder",
    title: "Daily practice reminder",
    description: "A friendly nudge at your chosen local reminder time if you haven't hit your daily goal.",
  },
  {
    key: "streak_at_risk",
    title: "Streak at risk",
    description: "Alert 2 hours before local midnight (22:00) when your active streak still needs practice.",
  },
  {
    key: "camp_events",
    title: "Camp milestones & reminders",
    description: "Camp starts tomorrow, 3 days remaining countdown, and camp completion bonus.",
  },
  {
    key: "goal_achieved",
    title: "Goal achieved",
    description: "Celebrate right when you hit a camp metric target.",
  },
  {
    key: "level_up",
    title: "Level up",
    description: "Get notified when your lifetime points unlock a new camper rank.",
  },
  {
    key: "personal_best",
    title: "New personal bests",
    description: "Alerts whenever you set a new record on WPM, pauses, fillers, grammar, or pronunciation.",
  },
  {
    key: "weekly_summary",
    title: "Weekly practice summary",
    description: "Every Sunday evening recap of your sessions, total speaking minutes, and average WPM.",
  },
];

export interface NotificationPreferencesFormProps {
  initialPrefs: NotificationPrefs;
  initialReminderTime: string | null;
  timezone: string;
}

export function NotificationPreferencesForm({
  initialPrefs,
  initialReminderTime,
  timezone,
}: NotificationPreferencesFormProps) {
  const router = useRouter();
  const [prefs, setPrefs] = React.useState<NotificationPrefs>(initialPrefs);
  const [reminderTime, setReminderTime] = React.useState(formatTimeForInput(initialReminderTime));
  const [quietEnabled, setQuietEnabled] = React.useState(
    Boolean(initialPrefs.quiet_hours_start && initialPrefs.quiet_hours_end),
  );
  const [quietStart, setQuietStart] = React.useState(initialPrefs.quiet_hours_start ?? "22:30");
  const [quietEnd, setQuietEnd] = React.useState(initialPrefs.quiet_hours_end ?? "07:30");
  const [saving, setSaving] = React.useState(false);

  const isOvernightQuiet = React.useMemo(() => {
    const s = parseTimeToMinutes(quietStart);
    const e = parseTimeToMinutes(quietEnd);
    return s !== null && e !== null && s > e;
  }, [quietStart, quietEnd]);

  function toggleCategory(key: CategoryRow["key"], nextVal: boolean) {
    setPrefs((prev) => ({ ...prev, [key]: nextVal }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const payload = {
      daily_reminder: prefs.daily_reminder,
      streak_at_risk: prefs.streak_at_risk,
      camp_events: prefs.camp_events,
      goal_achieved: prefs.goal_achieved,
      level_up: prefs.level_up,
      personal_best: prefs.personal_best,
      weekly_summary: prefs.weekly_summary,
      quiet_hours_enabled: quietEnabled,
      quiet_hours_start: quietEnabled ? quietStart : null,
      quiet_hours_end: quietEnabled ? quietEnd : null,
      reminder_time: reminderTime || null,
    };

    const validated = notificationPrefsInputSchema.safeParse(payload);
    if (!validated.success) {
      toast.error(validated.error.issues[0]?.message ?? "Please check your notification settings.");
      return;
    }

    setSaving(true);
    const result = await updateNotificationPreferences(payload);
    setSaving(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setPrefs(result.data.prefs);
    toast.success("Notification preferences saved.");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Daily Reminder Time & Quiet Hours */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-info" strokeWidth={1.75} aria-hidden="true" />
              Schedule &amp; Quiet Hours
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-1.5">
              <span>Evaluated in your timezone:</span>
              <Badge variant="default">{timezone}</Badge>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="notif-reminder-time">Daily reminder time</Label>
              <Input
                id="notif-reminder-time"
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                disabled={!prefs.daily_reminder}
              />
              <p className="text-[12px] text-text-muted">
                Leave blank to default to 19:00 local time. Active camps with their own reminder
                time also trigger reminders.
              </p>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold text-text">
                    <Moon className="h-4 w-4 text-m-pauses" aria-hidden="true" />
                    <span>Quiet hours</span>
                  </div>
                  <p className="text-[12px] text-text-muted">
                    Pause Web Push alerts while you sleep or focus. In-app inbox still records them.
                  </p>
                </div>
                <Switch
                  aria-label="Enable quiet hours"
                  checked={quietEnabled}
                  onCheckedChange={setQuietEnabled}
                />
              </div>

              {quietEnabled && (
                <div className="space-y-2.5 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="quiet-start">From</Label>
                      <Input
                        id="quiet-start"
                        type="time"
                        value={quietStart}
                        onChange={(e) => setQuietStart(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="quiet-end">Until</Label>
                      <Input
                        id="quiet-end"
                        type="time"
                        value={quietEnd}
                        onChange={(e) => setQuietEnd(e.target.value)}
                      />
                    </div>
                  </div>
                  <p className="text-[12px] text-text-muted">
                    {isOvernightQuiet
                      ? `Overnight window: ${quietStart} until ${quietEnd} the next morning (${timezone}).`
                      : `Daily window: ${quietStart} to ${quietEnd} (${timezone}).`}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Notification Categories */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
              Notification Types
            </CardTitle>
            <CardDescription>
              Choose exactly which reminders and celebrations SpeakCamp sends you.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {CATEGORY_ROWS.map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[14px] font-medium text-text">{row.title}</p>
                  <p className="text-[12px] text-text-muted">{row.description}</p>
                </div>
                <Switch
                  aria-label={row.title}
                  checked={prefs[row.key]}
                  onCheckedChange={(checked) => toggleCategory(row.key, checked)}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={saving} className="gap-2">
          <Save className="h-4 w-4" aria-hidden="true" />
          Save preferences
        </Button>
      </div>
    </form>
  );
}
