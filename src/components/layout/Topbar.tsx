"use client";

import * as React from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { PointsChip } from "@/components/gamification/PointsChip";
import { LevelChip } from "@/components/gamification/LevelChip";

function getGreetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function Topbar() {
  const [timeText, setTimeText] = React.useState<{ greeting: string; date: string }>({
    greeting: "Welcome back",
    date: "SpeakCamp",
  });

  React.useEffect(() => {
    const now = new Date();
    const greeting = `${getGreetingForHour(now.getHours())}, Camper`;
    const date = new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(now);
    setTimeText({ greeting, date });
  }, []);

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
        <PointsChip balance={0} className="hidden sm:inline-flex" />
        <LevelChip level={1} progress={0} />

        <Link
          href="/notifications"
          aria-label="Notifications"
          className="relative grid h-9 w-9 place-items-center rounded-full border border-border bg-surface text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          <span
            aria-hidden="true"
            className="absolute right-2 top-1.5 h-2 w-2 rounded-full border-2 border-surface bg-primary"
          />
        </Link>

        <Link
          href="/profile"
          aria-label="Profile"
          className="grid h-9 w-9 place-items-center rounded-full bg-avatar-gradient text-[14px] font-bold text-text transition-opacity duration-150 hover:opacity-90"
        >
          C
        </Link>
      </div>
    </header>
  );
}
