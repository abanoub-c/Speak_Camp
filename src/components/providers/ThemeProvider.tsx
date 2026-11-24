"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { ALL_THEMES, type ThemeKey } from "@/types/domain";

export const AVAILABLE_THEMES = ALL_THEMES;
export type AppTheme = ThemeKey;

interface ThemeProviderProps {
  children: React.ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="data-theme"
      defaultTheme="midnight"
      themes={[...AVAILABLE_THEMES]}
      enableSystem={false}
      disableTransitionOnChange={false}
    >
      {children}
    </NextThemesProvider>
  );
}
