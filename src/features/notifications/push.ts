import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export interface WebPushPayload {
  title: string;
  body: string;
  link?: string;
  tag?: string;
  notificationId?: string;
}

export interface SendPushSummary {
  configured: boolean;
  attempted: number;
  delivered: number;
  pruned: number;
  failed: number;
}

let vapidInitialized = false;

export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function isWebPushConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return Boolean(publicKey && privateKey && subject);
}

function ensureVapidConfigured(): boolean {
  if (!isWebPushConfigured()) return false;
  if (!vapidInitialized) {
    setVapidDetails(
      process.env.VAPID_SUBJECT!.trim(),
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
      process.env.VAPID_PRIVATE_KEY!.trim(),
    );
    vapidInitialized = true;
  }
  return true;
}

/**
 * Sends a Web Push notification to all active browser subscriptions for a user.
 * Automatically removes expired/unsubscribed endpoints (HTTP 404 or 410).
 */
export async function sendPushToUser(
  userId: string,
  payload: WebPushPayload,
): Promise<SendPushSummary> {
  if (!ensureVapidConfigured()) {
    return { configured: false, attempted: 0, delivered: 0, pruned: 0, failed: 0 };
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { configured: true, attempted: 0, delivered: 0, pruned: 0, failed: 0 };
  }

  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (error || !subs || subs.length === 0) {
    return { configured: true, attempted: 0, delivered: 0, pruned: 0, failed: 0 };
  }

  const bodyJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    link: payload.link || "/today",
    tag: payload.tag || "speakcamp-notification",
    notificationId: payload.notificationId ?? null,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
  });

  let delivered = 0;
  let pruned = 0;
  let failed = 0;
  const deliveredIds: string[] = [];
  const staleIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyJson,
          { TTL: 60 * 60 * 12 },
        );
        delivered += 1;
        deliveredIds.push(sub.id);
      } catch (err) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          pruned += 1;
          staleIds.push(sub.id);
        } else {
          failed += 1;
        }
      }
    }),
  );

  if (deliveredIds.length > 0) {
    await admin
      .from("push_subscriptions")
      .update({ last_used_at: new Date().toISOString() })
      .in("id", deliveredIds);
  }

  if (staleIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", staleIds);
  }

  return {
    configured: true,
    attempted: subs.length,
    delivered,
    pruned,
    failed,
  };
}
