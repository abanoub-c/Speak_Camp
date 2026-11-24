import { toZonedTime } from "date-fns-tz";
import { resolveTimezone } from "@/lib/date/tz";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import type { NotificationPrefs, NotificationType } from "@/types/domain";
import { sendPushToUser, type SendPushSummary } from "./push";
import {
  isNotificationTypeEnabled,
  normalizeNotificationPrefs,
  shouldSendPushForNotification,
} from "./rules";

export interface DeliverNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  dedupeKey?: string | null;
  metadata?: Record<string, unknown>;
  /** Optional pre-loaded prefs & timezone to avoid redundant DB lookups in batch cron loops. */
  prefs?: NotificationPrefs;
  timezone?: string;
  bypassQuietHours?: boolean;
  now?: Date;
}

export interface DeliverNotificationResult {
  created: boolean;
  skippedReason?: "disabled_by_user" | "duplicate" | "db_unavailable" | "insert_error";
  notificationId?: string;
  push?: SendPushSummary;
}

/**
 * Server-only helper that records an in-app notification (idempotently when `dedupeKey` is
 * supplied) and dispatches Web Push to the user's subscribed devices if outside quiet hours.
 */
export async function createAndDeliverNotification(
  input: DeliverNotificationInput,
): Promise<DeliverNotificationResult> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { created: false, skippedReason: "db_unavailable" };
  }

  let prefs = input.prefs;
  let timezone = input.timezone;

  if (!prefs || !timezone) {
    const { data: profile } = await admin
      .from("profiles")
      .select("notification_prefs, timezone")
      .eq("id", input.userId)
      .maybeSingle();

    prefs = prefs ?? normalizeNotificationPrefs(profile?.notification_prefs);
    timezone = resolveTimezone(timezone ?? profile?.timezone);
  } else {
    timezone = resolveTimezone(timezone);
  }

  if (!isNotificationTypeEnabled(input.type, prefs)) {
    return { created: false, skippedReason: "disabled_by_user" };
  }

  // Dedupe check before insert so re-runs are cleanly idempotent
  if (input.dedupeKey) {
    const { data: existing } = await admin
      .from("notifications")
      .select("id")
      .eq("user_id", input.userId)
      .eq("dedupe_key", input.dedupeKey)
      .maybeSingle();

    if (existing) {
      return { created: false, skippedReason: "duplicate", notificationId: existing.id };
    }
  }

  const link = input.link && input.link.startsWith("/") ? input.link : "/today";

  const { data: inserted, error } = await admin
    .from("notifications")
    .insert({
      user_id: input.userId,
      type: input.type,
      title: input.title.trim().slice(0, 160),
      body: input.body.trim().slice(0, 600),
      link: link.slice(0, 300),
      metadata: (input.metadata ?? {}) as Json,
      dedupe_key: input.dedupeKey ?? null,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    // Handle unique-index race gracefully
    if (error?.code === "23505") {
      return { created: false, skippedReason: "duplicate" };
    }
    return { created: false, skippedReason: "insert_error" };
  }

  const now = input.now ?? new Date();
  const zoned = toZonedTime(now, timezone);
  const canPush = shouldSendPushForNotification(
    input.type,
    prefs,
    zoned.getHours(),
    zoned.getMinutes(),
    { bypassQuietHours: input.bypassQuietHours },
  );

  let push: SendPushSummary | undefined;
  if (canPush) {
    push = await sendPushToUser(input.userId, {
      title: input.title.trim().slice(0, 160),
      body: input.body.trim().slice(0, 300),
      link,
      tag: input.dedupeKey ?? `speakcamp-${input.type}`,
      notificationId: inserted.id,
    });
  }

  return {
    created: true,
    notificationId: inserted.id,
    push,
  };
}
