"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Download,
  Send,
  Share,
  Smartphone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRelativeTime } from "@/lib/date/tz";
import { useNotificationsStore } from "@/stores/notifications-store";
import { usePwaStore } from "@/stores/pwa-store";
import type { PushSubscriptionSummary } from "@/types/domain";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function summarizeUserAgent(ua: string): string {
  if (!ua) return "Browser device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

export interface PushOptInCardProps {
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  initialSubscriptions: PushSubscriptionSummary[];
  onTestNotificationCreated?: () => void;
}

export function PushOptInCard({
  webPushConfigured,
  vapidPublicKey,
  initialSubscriptions,
  onTestNotificationCreated,
}: PushOptInCardProps) {
  const [subscriptions, setSubscriptions] =
    React.useState<PushSubscriptionSummary[]>(initialSubscriptions);
  const [supported, setSupported] = React.useState(false);
  const [permission, setPermission] = React.useState<NotificationPermission>("default");
  const [currentEndpoint, setCurrentEndpoint] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [sendingTest, setSendingTest] = React.useState(false);

  const incrementUnread = useNotificationsStore((s) => s.incrementUnread);
  const deferredPrompt = usePwaStore((s) => s.deferredPrompt);
  const isInstalled = usePwaStore((s) => s.isInstalled);
  const isIosSafari = usePwaStore((s) => s.isIosSafari);
  const promptInstall = usePwaStore((s) => s.promptInstall);
  const [installingPwa, setInstallingPwa] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const isSupported =
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
    setSupported(isSupported);

    if (!isSupported) return;
    setPermission(window.Notification.permission);

    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) {
          setCurrentEndpoint(sub.endpoint);
        }
      })
      .catch(() => {
        // Ignore if service worker isn't active yet
      });
  }, []);

  const isThisDeviceSubscribed = Boolean(
    currentEndpoint && subscriptions.some((s) => s.endpoint === currentEndpoint),
  );

  async function refreshSubscriptionsFromApi() {
    try {
      const res = await fetch("/api/push/subscribe", { method: "GET" });
      if (!res.ok) return;
      const json = (await res.json()) as { subscriptions?: PushSubscriptionSummary[] };
      if (Array.isArray(json.subscriptions)) {
        setSubscriptions(json.subscriptions);
      }
    } catch {
      // Ignore refresh error
    }
  }

  async function handleEnablePush() {
    if (!supported) {
      toast.error("This browser does not support Web Push notifications.");
      return;
    }
    if (!webPushConfigured || !vapidPublicKey) {
      toast.error("Web Push VAPID keys are not configured on the server yet.");
      return;
    }

    setBusy(true);
    try {
      const nextPermission = await window.Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission !== "granted") {
        toast.error(
          nextPermission === "denied"
            ? "Notifications are blocked in your browser settings. Allow notifications for this site to enable push."
            : "Notification permission was not granted.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const jsonSub = subscription.toJSON();
      if (!jsonSub.endpoint || !jsonSub.keys?.p256dh || !jsonSub.keys?.auth) {
        throw new Error("Browser returned an incomplete push subscription.");
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: jsonSub.endpoint,
          keys: {
            p256dh: jsonSub.keys.p256dh,
            auth: jsonSub.keys.auth,
          },
          userAgent: navigator.userAgent,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || "Could not save push subscription.");
      }

      setCurrentEndpoint(jsonSub.endpoint);
      await refreshSubscriptionsFromApi();
      toast.success("Web Push enabled on this device!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not enable push notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableDevice(endpointToRemove: string) {
    setBusy(true);
    try {
      if (endpointToRemove === currentEndpoint && "serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub && sub.endpoint === endpointToRemove) {
          await sub.unsubscribe().catch(() => undefined);
        }
        setCurrentEndpoint(null);
      }

      const res = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: endpointToRemove }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || "Could not remove push subscription.");
      }

      setSubscriptions((prev) => prev.filter((item) => item.endpoint !== endpointToRemove));
      toast.success("Push notifications disabled for that device.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disable push notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTest() {
    setSendingTest(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        push?: { attempted: number; delivered: number; failed: number };
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not send test notification.");
      }

      incrementUnread(1);
      onTestNotificationCreated?.();

      if (data.push && data.push.delivered > 0) {
        toast.success(
          `Test notification sent to your inbox and ${data.push.delivered} device${data.push.delivered === 1 ? "" : "s"}!`,
        );
      } else if (subscriptions.length === 0) {
        toast.success("Test notification added to your in-app inbox. Enable Web Push to also receive OS alerts.");
      } else {
        toast.success("Test notification added to your inbox.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send test notification.");
    } finally {
      setSendingTest(false);
    }
  }

  async function handleInstallPwa() {
    setInstallingPwa(true);
    const outcome = await promptInstall();
    setInstallingPwa(false);
    if (outcome === "accepted") {
      toast.success("SpeakCamp installed on this device!");
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Web Push Opt-In */}
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <BellRing className="h-5 w-5 text-primary" strokeWidth={1.75} aria-hidden="true" />
              Web Push Notifications
            </CardTitle>
            <CardDescription>
              Receive timely speaking reminders and streak alerts even when SpeakCamp is closed.
            </CardDescription>
          </div>
          {isThisDeviceSubscribed ? (
            <Badge variant="green">Active</Badge>
          ) : permission === "denied" ? (
            <Badge variant="danger">Blocked</Badge>
          ) : (
            <Badge variant="default">Off</Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {!webPushConfigured && (
            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-warning/30 bg-warning-soft/50 p-3 text-[13px] text-text">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                Server VAPID keys are not configured yet. Add{" "}
                <code className="font-mono text-[12px]">NEXT_PUBLIC_VAPID_PUBLIC_KEY</code> and{" "}
                <code className="font-mono text-[12px]">VAPID_PRIVATE_KEY</code> in{" "}
                <code className="font-mono text-[12px]">.env.local</code> to deliver native push alerts.
              </p>
            </div>
          )}

          {!supported && (
            <p className="text-[13px] text-text-muted">
              This browser doesn&apos;t support Web Push. On iOS, install SpeakCamp to your Home
              Screen first to enable Safari push alerts.
            </p>
          )}

          {supported && permission === "denied" && (
            <p className="text-[13px] text-danger">
              Notifications are blocked in your browser site settings. Re-enable permission in the
              address bar lock icon, then reload this page.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {isThisDeviceSubscribed && currentEndpoint ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDisableDevice(currentEndpoint)}
                loading={busy}
                className="gap-2"
              >
                <BellOff className="h-4 w-4" aria-hidden="true" />
                Disable on this device
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleEnablePush}
                loading={busy}
                disabled={!supported || !webPushConfigured || permission === "denied"}
                className="gap-2"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                Enable Web Push
              </Button>
            )}

            <Button
              type="button"
              variant="secondary"
              onClick={handleSendTest}
              loading={sendingTest}
              className="gap-2"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Send test notification
            </Button>
          </div>

          {subscriptions.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                Connected devices ({subscriptions.length})
              </p>
              <div className="space-y-2">
                {subscriptions.map((sub) => {
                  const isCurrent = sub.endpoint === currentEndpoint;
                  return (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-text">
                            {summarizeUserAgent(sub.user_agent)}
                          </span>
                          {isCurrent && <Badge variant="ember">This device</Badge>}
                        </div>
                        <p className="text-[11px] text-text-muted">
                          {sub.last_used_at
                            ? `Last delivered ${formatRelativeTime(sub.last_used_at)}`
                            : `Subscribed ${formatRelativeTime(sub.created_at)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDisableDevice(sub.endpoint)}
                        disabled={busy}
                        aria-label="Remove device subscription"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Installable PWA Status */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden="true" />
            Install SpeakCamp App
          </CardTitle>
          <CardDescription>
            Launch SpeakCamp full-screen from your desktop or mobile home screen.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {isInstalled ? (
            <div className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-accent/30 bg-accent-soft/50 p-3 text-[13px] text-text">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
              <span>SpeakCamp is installed and running in standalone app mode.</span>
            </div>
          ) : deferredPrompt ? (
            <div className="space-y-3">
              <p className="text-[13px] text-text-muted">
                Install SpeakCamp as a lightweight PWA for instant startup, offline shell support,
                and reliable push reminders.
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={handleInstallPwa}
                loading={installingPwa}
                className="gap-2"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install SpeakCamp
              </Button>
            </div>
          ) : isIosSafari ? (
            <div className="rounded-[var(--radius-md)] border border-border bg-surface-2 p-3 text-[13px] text-text-muted">
              <p className="flex flex-wrap items-center gap-1">
                <span>On iPhone/iPad: tap</span>
                <Share className="inline h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <strong className="text-text">Share</strong>
                <span>then choose</span>
                <strong className="text-text">Add to Home Screen</strong>.
              </p>
            </div>
          ) : (
            <p className="text-[13px] text-text-muted">
              Use your browser&apos;s address bar install icon (Chrome / Edge) or Share → Add to
              Home Screen (iOS Safari) to install SpeakCamp as an app.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
