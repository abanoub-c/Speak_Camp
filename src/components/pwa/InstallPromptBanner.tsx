"use client";

import * as React from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePwaStore } from "@/stores/pwa-store";

export function InstallPromptBanner() {
  const deferredPrompt = usePwaStore((s) => s.deferredPrompt);
  const isInstalled = usePwaStore((s) => s.isInstalled);
  const isIosSafari = usePwaStore((s) => s.isIosSafari);
  const dismissed = usePwaStore((s) => s.dismissed);
  const dismissBanner = usePwaStore((s) => s.dismissBanner);
  const promptInstall = usePwaStore((s) => s.promptInstall);
  const [installing, setInstalling] = React.useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  if (!deferredPrompt && !isIosSafari) {
    return null;
  }

  async function handleInstall() {
    setInstalling(true);
    const outcome = await promptInstall();
    setInstalling(false);
    if (outcome === "accepted") {
      toast.success("SpeakCamp installed! Open it anytime from your home screen.");
    }
  }

  return (
    <div
      role="region"
      aria-label="Install SpeakCamp app"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-primary/30 bg-surface px-4 py-3 shadow-[var(--card-shadow)]"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-md)] bg-primary-soft text-primary">
          <Smartphone className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-text">Install SpeakCamp</p>
          {deferredPrompt ? (
            <p className="text-[12px] text-text-muted">
              Add to your home screen for one-tap speaking practice and native reminders.
            </p>
          ) : (
            <p className="flex flex-wrap items-center gap-1 text-[12px] text-text-muted">
              <span>Tap</span>
              <Share className="inline h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Share, then &ldquo;Add to Home Screen&rdquo; for the full app experience.</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {deferredPrompt && (
          <Button
            type="button"
            size="sm"
            onClick={handleInstall}
            loading={installing}
            className="gap-1.5"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Install
          </Button>
        )}
        <button
          type="button"
          onClick={dismissBanner}
          aria-label="Dismiss install banner"
          className="grid h-8 w-8 place-items-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface-2 hover:text-text cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
