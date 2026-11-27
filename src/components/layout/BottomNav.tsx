"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Headphones,
  LineChart,
  Tent,
  MoreHorizontal,
  Repeat,
  Wrench,
  GraduationCap,
  History,
  Store,
  User,
  Bell,
  Palette,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useNotificationsStore } from "@/stores/notifications-store";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { isNavActive } from "./nav-config";
import { ThemeToggle } from "./ThemeToggle";

const IS_DEV = process.env.NODE_ENV !== "production";

export function BottomNav() {
  const pathname = usePathname();
  const [practiceOpen, setPracticeOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const unreadCount = useNotificationsStore((s) => s.unreadCount) ?? 0;

  const practiceActive =
    isNavActive(pathname, "/shadowing") ||
    isNavActive(pathname, "/repeat-talk") ||
    isNavActive(pathname, "/fix-mistakes") ||
    isNavActive(pathname, "/level-test");

  const moreActive =
    isNavActive(pathname, "/history") ||
    isNavActive(pathname, "/shop") ||
    isNavActive(pathname, "/profile") ||
    isNavActive(pathname, "/notifications") ||
    isNavActive(pathname, "/design");

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-border bg-bg-subtle px-1 sm:hidden"
    >
      <Link
        href="/today"
        aria-current={isNavActive(pathname, "/today") ? "page" : undefined}
        className={cn(
          "flex flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[11px] font-medium transition-colors",
          isNavActive(pathname, "/today") ? "text-primary" : "text-text-muted",
        )}
      >
        <Home className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>Today</span>
      </Link>

      {/* Practice sheet trigger */}
      <Sheet open={practiceOpen} onOpenChange={setPracticeOpen}>
        <SheetTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer",
              practiceActive ? "text-primary" : "text-text-muted",
            )}
          >
            <Headphones className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>Practice</span>
          </button>
        </SheetTrigger>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>Start practicing</SheetTitle>
            <SheetDescription>Jump straight into speaking practice.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-2 pt-2">
            <Link
              href="/shadowing"
              onClick={() => setPracticeOpen(false)}
              className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3.5 text-text"
            >
              <Headphones className="h-5 w-5 text-m-shadow" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <div className="text-[14px] font-semibold">Shadowing</div>
                <div className="text-[12px] text-text-muted">Videos A1–C2 &amp; AI 1-minute voice</div>
              </div>
            </Link>
            <Link
              href="/repeat-talk"
              onClick={() => setPracticeOpen(false)}
              className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3.5 text-text"
            >
              <Repeat className="h-5 w-5 text-m-wpm" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <div className="text-[14px] font-semibold">Repeat Talk</div>
                <div className="text-[12px] text-text-muted">4/3/2 fluency rounds by category</div>
              </div>
            </Link>
            <Link
              href="/fix-mistakes"
              onClick={() => setPracticeOpen(false)}
              className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3.5 text-text"
            >
              <Wrench className="h-5 w-5 text-m-grammar" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <div className="text-[14px] font-semibold">Fix Mistakes</div>
                <div className="text-[12px] text-text-muted">Drill your recurring speaking errors</div>
              </div>
            </Link>
            <Link
              href="/level-test"
              onClick={() => setPracticeOpen(false)}
              className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3.5 text-text"
            >
              <GraduationCap className="h-5 w-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <div className="text-[14px] font-semibold">Level Test</div>
                <div className="text-[12px] text-text-muted">Verify your CEFR level &amp; world benchmarks</div>
              </div>
            </Link>
          </div>
        </SheetContent>
      </Sheet>

      <Link
        href="/progress"
        aria-current={isNavActive(pathname, "/progress") ? "page" : undefined}
        className={cn(
          "flex flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[11px] font-medium transition-colors",
          isNavActive(pathname, "/progress") ? "text-primary" : "text-text-muted",
        )}
      >
        <LineChart className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>Progress</span>
      </Link>

      <Link
        href="/camps"
        aria-current={isNavActive(pathname, "/camps") ? "page" : undefined}
        className={cn(
          "flex flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[11px] font-medium transition-colors",
          isNavActive(pathname, "/camps") ? "text-primary" : "text-text-muted",
        )}
      >
        <Tent className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>Camps</span>
      </Link>

      {/* More sheet trigger */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer",
              moreActive ? "text-primary" : "text-text-muted",
            )}
          >
            <span className="relative">
              <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-primary"
                />
              )}
            </span>
            <span>More</span>
          </button>
        </SheetTrigger>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>More</SheetTitle>
            <SheetDescription>Explore your history, shop, profile, and theme.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-1.5 pt-2">
            {[
              { href: "/history", label: "History", icon: History },
              { href: "/shop", label: "Shop", icon: Store },
              { href: "/notifications", label: "Notifications", icon: Bell },
              { href: "/profile", label: "Profile & Settings", icon: User },
              ...(IS_DEV ? [{ href: "/design", label: "Design System", icon: Palette }] : []),
            ].map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium",
                  isNavActive(pathname, href)
                    ? "bg-primary-soft text-primary"
                    : "text-text hover:bg-surface-2",
                )}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {href === "/notifications" && unreadCount > 0 && (
                  <span className="rounded-full bg-primary px-2 py-0.5 font-display text-[11px] font-bold text-primary-fg">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
            ))}
            <div className="mt-2 border-t border-border pt-2">
              <ThemeToggle />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
