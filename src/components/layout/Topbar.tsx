"use client";

import * as React from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { PointsChip } from "@/components/gamification/PointsChip";
import { LevelChip } from "@/components/gamification/LevelChip";
import { getAvatarFrameClass } from "@/features/gamification/shop";
import { formatLocalFullDate, getLocalGreeting } from "@/lib/date/tz";
import { cn } from "@/lib/utils";
import { useCelebrationStore } from "@/stores/celebration-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import { getInitials, type ShellUser } from "@/types/domain";

export interface TopbarProps {
  user?: ShellUser | null;
}

export function Topbar({ user }: TopbarProps) {
  const timezone = user?.timezone ?? "UTC";
  const displayName = user?.displayName ?? "Camper";
  const liveStats = useCelebrationStore((s) => s.liveStats);
  const syncLiveStats = useCelebrationStore((s) => s.syncLiveStats);
  const storeUnreadCount = useNotificationsStore((s) => s.unreadCount);
  const setUnreadCount = useNotificationsStore((s) => s.setUnreadCount);

  // Sync live stats only when the server layout delivers new primitive stat values
  const serverBalance = user?.pointsBalance;
  const serverLifetime = user?.lifetimePoints;
  const serverLevel = user?.level;
  const serverUnread = user?.unreadNotificationsCount;

  React.useEffect(() => {
    if (serverUnread !== undefined) {
      setUnreadCount(serverUnread);
    }
  }, [serverUnread, setUnreadCount]);

  React.useEffect(() => {
    if (
      serverBalance === undefined ||
      serverLifetime === undefined ||
      serverLevel === undefined
    ) {
      return;
    }
    const prev = useCelebrationStore.getState().liveStats;
    if (!prev || serverLifetime >= prev.lifetimePoints) {
      syncLiveStats({
        pointsBalance: serverBalance,
        lifetimePoints: serverLifetime,
        level: serverLevel,
      });
    }
  }, [serverBalance, serverLifetime, serverLevel, syncLiveStats]);

  const displayedBalance = liveStats?.pointsBalance ?? user?.pointsBalance ?? 0;
  const displayedLevel = liveStats?.level ?? user?.level ?? 1;
  const displayedLevelProgress = liveStats?.levelProgress ?? user?.levelProgress ?? 0;
  const displayedLevelTitle = liveStats?.levelTitle ?? user?.levelTitle ?? "Camper";

  const [timeText, setTimeText] = React.useState<{ greeting: string; date: string }>(() => {
    const now = new Date();
    return {
      greeting: getLocalGreeting(timezone, displayName, now),
      date: formatLocalFullDate(timezone, now),
    };
  });

  React.useEffect(() => {
    function refreshClock() {
      const now = new Date();
      setTimeText({
        greeting: getLocalGreeting(timezone, displayName, now),
        date: formatLocalFullDate(timezone, now),
      });
    }

    refreshClock();
    const timer = window.setInterval(refreshClock, 60_000);
    return () => window.clearInterval(timer);
  }, [timezone, displayName]);

  const initials = getInitials(displayName, user?.email);
  const displayedUnread = storeUnreadCount ?? user?.unreadNotificationsCount ?? 0;
  const unreadLabel = displayedUnread > 99 ? "99+" : String(displayedUnread);

  return (
    <header
      className="sticky top-0 z-20 flex h-14 sm:h-16 items-center justify-between gap-3 border-b border-border px-4 sm:px-8 backdrop-blur-md"
      style={{ backgroundColor: "color-mix(in srgb, var(--bg) 85%, transparent)" }}
    >
      <div className="min-w-0">
        <p className="truncate text-[16px] sm:text-[18px] font-bold leading-tight text-text">
          {timeText.greeting}
        </p>
        <p className="truncate text-[12px] sm:text-[13px] text-text-muted">{timeText.date}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <PointsChip
          balance={displayedBalance}
          doubleActive={Boolean(user?.doublePointsUntil)}
          className="hidden sm:inline-flex"
        />
        <LevelChip
          level={displayedLevel}
          progress={displayedLevelProgress}
          title={displayedLevelTitle}
        />

        <Link
          href="/notifications"
          aria-label={
            displayedUnread > 0
              ? `Notifications (${displayedUnread} unread)`
              : "Notifications"
          }
          className="relative grid h-9 w-9 place-items-center rounded-full border border-border bg-surface text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          {displayedUnread > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 font-display text-[10px] font-bold leading-none text-primary-fg ring-2 ring-bg"
            >
              {unreadLabel}
            </span>
          )}
        </Link>

        <Link
          href="/profile"
          aria-label={`Profile (${displayName})`}
          className={cn(
            "grid h-9 w-9 overflow-hidden place-items-center rounded-full bg-avatar-gradient text-[13px] font-bold text-text transition-opacity duration-150 hover:opacity-90",
            getAvatarFrameClass(user?.equippedAvatarFrame),
          )}
        >
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl}
              alt={displayName}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span>{initials}</span>
          )}
        </Link>
      </div>
    </header>
  );
}
