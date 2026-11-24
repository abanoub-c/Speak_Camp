"use client";

import { create } from "zustand";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

interface PwaState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIosSafari: boolean;
  swRegistered: boolean;
  dismissed: boolean;
  setDeferredPrompt: (event: BeforeInstallPromptEvent | null) => void;
  setIsInstalled: (installed: boolean) => void;
  setIsIosSafari: (ios: boolean) => void;
  setSwRegistered: (registered: boolean) => void;
  dismissBanner: () => void;
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

const DISMISS_STORAGE_KEY = "speakcamp_pwa_install_dismissed_v1";

export const usePwaStore = create<PwaState>((set, get) => ({
  deferredPrompt: null,
  isInstalled: false,
  isIosSafari: false,
  swRegistered: false,
  dismissed: false,
  setDeferredPrompt: (event) => set({ deferredPrompt: event }),
  setIsInstalled: (installed) => set({ isInstalled: installed }),
  setIsIosSafari: (ios) => set({ isIosSafari: ios }),
  setSwRegistered: (registered) => set({ swRegistered: registered }),
  dismissBanner: () => {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      // ignore storage quota errors
    }
    set({ dismissed: true });
  },
  promptInstall: async () => {
    const promptEvent = get().deferredPrompt;
    if (!promptEvent) return "unavailable";
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      set({
        deferredPrompt: null,
        isInstalled: choice.outcome === "accepted" ? true : get().isInstalled,
      });
      return choice.outcome;
    } catch {
      return "unavailable";
    }
  },
}));

export function readPwaBannerDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
