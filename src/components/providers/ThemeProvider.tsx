"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

export const AVAILABLE_THEMES = ["midnight", "daybreak"] as const;
export type AppTheme = (typeof AVAILABLE_THEMES)[number];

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
