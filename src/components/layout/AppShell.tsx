"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { AVAILABLE_THEMES, type AppTheme } from "@/components/providers/ThemeProvider";
import { GamificationCelebrationHost } from "@/components/gamification/GamificationCelebrationHost";
import { InstallPromptBanner } from "@/components/pwa/InstallPromptBanner";
import type { ShellUser } from "@/types/domain";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { BottomNav } from "./BottomNav";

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
      <Sidebar collapsed={collapsed} onToggleCollapse={() => setCollapsed((prev) => !prev)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-24 pt-6 sm:px-8 sm:pb-16 sm:pt-7">
          <InstallPromptBanner />
          {children}
        </main>
      </div>
      <BottomNav />
      <GamificationCelebrationHost celebrationStyle={user?.equippedCelebration ?? null} />
    </div>
  );
}
