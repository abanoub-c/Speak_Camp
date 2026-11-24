"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { updateThemePreference } from "@/features/profile/actions";

export interface ThemeToggleProps {
  collapsed?: boolean;
  className?: string;
}

export function ThemeToggle({ collapsed = false, className }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const current = mounted ? (theme ?? "midnight") : "midnight";
  const isLight = current === "daybreak" || current === "sakura" || current === "desert-sun";
  const nextTheme = isLight ? "midnight" : "daybreak";
  const label = isLight ? "Quick: Midnight" : "Quick: Daybreak";

  function handleToggle() {
    setTheme(nextTheme);
    void updateThemePreference(nextTheme);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={`Switch theme to ${nextTheme}`}
      title={label}
      className={cn(
        "flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium text-text-muted transition-colors duration-150 hover:bg-surface hover:text-text cursor-pointer",
        collapsed && "justify-center px-0",
        className,
      )}
    >
      {!isLight ? (
        <Sun className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      )}
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
}
