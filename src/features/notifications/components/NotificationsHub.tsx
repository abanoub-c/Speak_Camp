"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  Check,
  CheckCheck,
  Flame,
  Sliders,
  Sparkles,
  Star,
  Target,
  Tent,
  Trash2,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatRelativeTime } from "@/lib/date/tz";
import { cn } from "@/lib/utils";
import { useNotificationsStore } from "@/stores/notifications-store";
import type {
  NotificationPrefs,
  NotificationRecord,
  NotificationType,
  PushSubscriptionSummary,
} from "@/types/domain";
import {
  clearReadNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "../actions";
import { NotificationPreferencesForm } from "./NotificationPreferencesForm";
import { PushOptInCard } from "./PushOptInCard";

interface NotificationTypeVisual {
  icon: LucideIcon;
  badgeLabel: string;
  iconContainerClass: string;
}

const TYPE_VISUALS: Record<NotificationType, NotificationTypeVisual> = {
  daily_reminder: {
    icon: Bell,
    badgeLabel: "Reminder",
    iconContainerClass: "bg-primary-soft text-primary",
  },
  streak_at_risk: {
    icon: Flame,
    badgeLabel: "Streak at risk",
    iconContainerClass: "bg-danger-soft text-danger",
  },
  streak_milestone: {
    icon: Flame,
    badgeLabel: "Streak milestone",
    iconContainerClass: "bg-primary-soft text-primary",
  },
  camp_starts_tomorrow: {
    icon: Tent,
    badgeLabel: "Camp",
    iconContainerClass: "bg-info-soft text-info",
  },
  camp_ends_soon: {
    icon: Tent,
    badgeLabel: "Camp",
    iconContainerClass: "bg-warning-soft text-warning",
  },
  camp_completed: {
    icon: Trophy,
    badgeLabel: "Camp complete",
    iconContainerClass: "bg-accent-soft text-accent",
  },
  goal_achieved: {
    icon: Target,
    badgeLabel: "Goal hit",
    iconContainerClass: "bg-accent-soft text-accent",
  },
  level_up: {
    icon: Sparkles,
    badgeLabel: "Level up",
    iconContainerClass: "bg-warning-soft text-warning",
  },
  personal_best: {
    icon: Star,
    badgeLabel: "Personal best",
    iconContainerClass: "bg-primary-soft text-primary",
  },
  weekly_summary: {
    icon: BarChart3,
    badgeLabel: "Weekly recap",
    iconContainerClass: "bg-info-soft text-info",
  },
  test: {
    icon: Bell,
    badgeLabel: "Test",
    iconContainerClass: "bg-surface-2 text-text-muted",
  },
};

export interface NotificationsHubProps {
  initialTab?: "inbox" | "preferences";
  initialNotifications: NotificationRecord[];
  initialUnreadCount: number;
  initialSubscriptions: PushSubscriptionSummary[];
  initialPrefs: NotificationPrefs;
  initialReminderTime: string | null;
  timezone: string;
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  migrationMissing: boolean;
}

export function NotificationsHub({
  initialTab = "inbox",
  initialNotifications,
  initialUnreadCount,
  initialSubscriptions,
  initialPrefs,
  initialReminderTime,
  timezone,
  webPushConfigured,
  vapidPublicKey,
  migrationMissing,
}: NotificationsHubProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = React.useState<"inbox" | "preferences">(initialTab);
  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const [items, setItems] = React.useState<NotificationRecord[]>(initialNotifications);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const setUnreadCount = useNotificationsStore((s) => s.setUnreadCount);

  React.useEffect(() => {
    setItems(initialNotifications);
    setUnreadCount(initialUnreadCount);
  }, [initialNotifications, initialUnreadCount, setUnreadCount]);

  const unreadItems = React.useMemo(() => items.filter((n) => !n.read_at), [items]);
  const readCount = items.length - unreadItems.length;
  const visibleItems = filter === "unread" ? unreadItems : items;

  async function handleToggleRead(notification: NotificationRecord) {
    const nextRead = !notification.read_at;
    setBusyId(notification.id);
    const result = await markNotificationRead(notification.id, nextRead);
    setBusyId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems((prev) => {
      const updated = prev.map((n) =>
        n.id === notification.id ? { ...n, read_at: result.data.readAt } : n,
      );
      setUnreadCount(updated.filter((n) => !n.read_at).length);
      return updated;
    });
  }

  async function handleOpenLink(notification: NotificationRecord) {
    if (!notification.read_at) {
      const nowIso = new Date().toISOString();
      setItems((prev) => {
        const updated = prev.map((n) =>
          n.id === notification.id ? { ...n, read_at: nowIso } : n,
        );
        setUnreadCount(updated.filter((n) => !n.read_at).length);
        return updated;
      });
      void markNotificationRead(notification.id, true);
    }
  }

  async function handleMarkAllRead() {
    if (unreadItems.length === 0) return;
    setBulkBusy(true);
    const result = await markAllNotificationsRead();
    setBulkBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? result.data.markedAt })));
    setUnreadCount(0);
    toast.success("All notifications marked as read.");
  }

  async function handleDelete(notification: NotificationRecord) {
    setBusyId(notification.id);
    const result = await deleteNotification(notification.id);
    setBusyId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems((prev) => {
      const updated = prev.filter((n) => n.id !== notification.id);
      setUnreadCount(updated.filter((n) => !n.read_at).length);
      return updated;
    });
  }

  async function handleClearRead() {
    if (readCount === 0) return;
    setBulkBusy(true);
    const result = await clearReadNotifications();
    setBulkBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems((prev) => prev.filter((n) => !n.read_at));
    toast.success("Cleared read notifications.");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-[30px] font-bold leading-9 text-text">
            Notifications
          </h1>
          <p className="text-[14px] text-text-muted">
            Stay on top of daily reminders, streaks, camp events, and personal bests.
          </p>
        </div>
        {unreadItems.length > 0 && (
          <Badge variant="ember">{unreadItems.length} unread</Badge>
        )}
      </div>

      {migrationMissing && (
        <div className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-warning/40 bg-warning-soft/40 p-4 text-[13px] text-text">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Database migration needed</p>
            <p className="text-text-muted">
              Run{" "}
              <code className="font-mono text-[12px] text-text">
                supabase/migrations/0009_notifications_push.sql
              </code>{" "}
              in your Supabase SQL Editor to enable notification storage and Web Push subscriptions.
            </p>
          </div>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val === "preferences" ? "preferences" : "inbox")}
      >
        <TabsList>
          <TabsTrigger value="inbox" className="gap-2">
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>Inbox</span>
            {unreadItems.length > 0 && (
              <span className="rounded-full bg-primary px-1.5 py-0.5 font-display text-[10px] font-bold leading-none text-primary-fg">
                {unreadItems.length > 99 ? "99+" : unreadItems.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="preferences" className="gap-2">
            <Sliders className="h-4 w-4" aria-hidden="true" />
            <span>Preferences &amp; Push</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="inbox" className="mt-5 space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                  filter === "all"
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface text-text-muted hover:text-text",
                )}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("unread")}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                  filter === "unread"
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface text-text-muted hover:text-text",
                )}
              >
                Unread ({unreadItems.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {unreadItems.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleMarkAllRead}
                  loading={bulkBusy}
                  className="gap-1.5"
                >
                  <CheckCheck className="h-4 w-4" aria-hidden="true" />
                  Mark all read
                </Button>
              )}
              {readCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearRead}
                  disabled={bulkBusy}
                  className="gap-1.5 text-text-muted hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Clear read
                </Button>
              )}
            </div>
          </div>

          {/* Notification list */}
          {visibleItems.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                <div className="grid h-14 w-14 place-items-center rounded-full bg-surface-2 text-text-muted">
                  <Bell className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-[17px] font-semibold text-text">
                    {filter === "unread" ? "You're all caught up" : "No notifications yet"}
                  </h2>
                  <p className="max-w-md text-[13px] text-text-muted">
                    {filter === "unread"
                      ? "Every notification has been read. Switch to All to review recent updates."
                      : "Daily practice reminders, streak milestones, camp updates, and personal bests will appear here."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {filter === "unread" ? (
                    <Button type="button" variant="secondary" size="sm" onClick={() => setFilter("all")}>
                      Show all notifications
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveTab("preferences")}
                    >
                      Configure reminders &amp; Web Push
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {visibleItems.map((item) => {
                const visual = TYPE_VISUALS[item.type] ?? TYPE_VISUALS.daily_reminder;
                const Icon = visual.icon;
                const isUnread = !item.read_at;
                const isBusy = busyId === item.id;

                return (
                  <div
                    key={item.id}
                    className={cn(
                      "flex flex-col gap-3 rounded-[var(--radius-lg)] border p-4 transition-colors sm:flex-row sm:items-start sm:justify-between",
                      isUnread
                        ? "border-primary/35 bg-surface shadow-[var(--card-shadow)]"
                        : "border-border bg-surface/65",
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <div
                        className={cn(
                          "mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-md)]",
                          visual.iconContainerClass,
                        )}
                      >
                        <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isUnread && (
                            <span
                              aria-label="Unread"
                              className="h-2 w-2 shrink-0 rounded-full bg-primary"
                            />
                          )}
                          <h3 className="text-[15px] font-semibold text-text">{item.title}</h3>
                          <Badge variant="default">{visual.badgeLabel}</Badge>
                        </div>
                        {item.body && (
                          <p className="text-[13px] leading-relaxed text-text-muted">{item.body}</p>
                        )}
                        <p className="text-[12px] text-text-faint">
                          {formatRelativeTime(item.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5 sm:pt-0.5">
                      {item.link && (
                        <Button
                          asChild
                          size="sm"
                          variant={isUnread ? "secondary" : "ghost"}
                          className="gap-1"
                        >
                          <Link href={item.link} onClick={() => handleOpenLink(item)}>
                            <span>Open</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleRead(item)}
                        disabled={isBusy}
                        title={isUnread ? "Mark as read" : "Mark as unread"}
                        aria-label={isUnread ? "Mark as read" : "Mark as unread"}
                        className="grid h-8 w-8 place-items-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface-2 hover:text-text cursor-pointer"
                      >
                        <Check
                          className={cn("h-4 w-4", isUnread ? "text-primary" : "text-text-faint")}
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        disabled={isBusy}
                        title="Delete notification"
                        aria-label="Delete notification"
                        className="grid h-8 w-8 place-items-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface-2 hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="preferences" className="mt-5 space-y-5">
          <PushOptInCard
            webPushConfigured={webPushConfigured}
            vapidPublicKey={vapidPublicKey}
            initialSubscriptions={initialSubscriptions}
            onTestNotificationCreated={() => router.refresh()}
          />
          <NotificationPreferencesForm
            initialPrefs={initialPrefs}
            initialReminderTime={initialReminderTime}
            timezone={timezone}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
