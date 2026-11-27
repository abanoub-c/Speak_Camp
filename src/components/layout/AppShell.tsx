"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { AVAILABLE_THEMES, type AppTheme } from "@/components/providers/ThemeProvider";
import { InstallPromptBanner } from "@/components/pwa/InstallPromptBanner";
import type { ShellUser } from "@/types/domain";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { BottomNav } from "./BottomNav";

const GamificationCelebrationHost = dynamic(
  () =>
    import("@/components/gamification/GamificationCelebrationHost").then(
      (m) => m.GamificationCelebrationHost,
    ),
  { ssr: false },
);

export interface AppShellProps {
  children: React.ReactNode;
  user?: ShellUser | null;
}

export function AppShell({ children, user }: AppShellProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const { setTheme } = useTheme();
  const syncedThemeRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const profileTheme = user?.theme;
    if (
      profileTheme &&
      syncedThemeRef.current !== profileTheme &&
      (AVAILABLE_THEMES as readonly string[]).includes(profileTheme)
    ) {
      syncedThemeRef.current = profileTheme;
      setTheme(profileTheme as AppTheme);
    }
  }, [user?.theme, setTheme]);

  return (
    <div className="flex min-h-screen bg-bg text-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-md)] focus:bg-primary focus:px-4 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-primary-fg focus:shadow-modal"
      >
        Skip to main content
      </a>
      <Sidebar collapsed={collapsed} onToggleCollapse={() => setCollapsed((prev) => !prev)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-24 pt-6 focus:outline-none sm:px-8 sm:pb-16 sm:pt-7"
        >
          <InstallPromptBanner />
          {children}
        </main>
      </div>
      <BottomNav />
      <GamificationCelebrationHost celebrationStyle={user?.equippedCelebration ?? null} />
    </div>
  );
}
