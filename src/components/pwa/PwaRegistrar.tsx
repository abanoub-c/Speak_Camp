"use client";

import * as React from "react";
import {
  readPwaBannerDismissed,
  usePwaStore,
  type BeforeInstallPromptEvent,
} from "@/stores/pwa-store";

export function PwaRegistrar() {
  const setDeferredPrompt = usePwaStore((s) => s.setDeferredPrompt);
  const setIsInstalled = usePwaStore((s) => s.setIsInstalled);
  const setIsIosSafari = usePwaStore((s) => s.setIsIosSafari);
  const setSwRegistered = usePwaStore((s) => s.setSwRegistered);
  const dismissBanner = usePwaStore((s) => s.dismissBanner);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    if (readPwaBannerDismissed()) {
      dismissBanner();
    }

    const standaloneMatch = window.matchMedia?.("(display-mode: standalone)").matches;
    const iosStandalone =
      "standalone" in window.navigator &&
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);

    if (standaloneMatch || iosStandalone) {
      setIsInstalled(true);
    }

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    if (isIos && isSafari && !iosStandalone) {
      setIsIosSafari(true);
    }

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => {
          setSwRegistered(true);
        })
        .catch(() => {
          // Non-fatal in unsupported/private browsing modes
        });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [dismissBanner, setDeferredPrompt, setIsInstalled, setIsIosSafari, setSwRegistered]);

  return null;
}
